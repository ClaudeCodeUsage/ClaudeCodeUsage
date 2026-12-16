import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import { CODEX_PARSER_SCHEMA_VERSION, parseCodexLine, createCodexParserState } from '../providers/codex/codexParser';
import { pseudonymousIdentityKey } from '../providers/codex/codexIdentity';
import { classifyCodexSessionDuplicates } from '../providers/codex/codexDedup';
import {
  CodexFileAggregate,
  CodexFileContribution,
  CodexIndexV3,
  createEmptyCodexIndex,
  updateCodexIndex,
} from '../providers/codex/codexIndex';
import { scanCodexManifest } from '../providers/codex/codexManifest';
import {
  verifiedCodexAchievementFilesWithCoverage,
} from '../codexAchievementProof';
import {
  codexAchievementCalendarProjection,
  codexAchievementTokenEvidence,
} from '../achievementCalendar';
import { codexCollaborationEvidence } from '../achievementCollaboration';
import { codexAchievementMoneyScopes } from '../achievementMoneyScopes';
import { CODEX_PERIOD_LINEAGE_VERSION } from '../providers/codex/codexPeriodIndex';

const SALT = 'paginated-test-salt';
const pseudo = (raw: string) => pseudonymousIdentityKey(SALT, raw);

function baseAggregate(
  sessionKey: string,
  overrides?: Partial<CodexFileAggregate> & {
    pagination?: CodexFileAggregate['session']['pagination'];
    parentSessionKey?: string;
    role?: 'root' | 'subagent' | 'approval-reviewer';
    startedAt?: number;
    endedAt?: number;
    periodDays?: CodexFileAggregate['period'];
    witness?: CodexFileAggregate['achievementPeriodWitness'];
  },
): CodexFileAggregate {
  const inputTotal = overrides?.total?.inputTotal ?? 100;
  const outputTotal = overrides?.total?.outputTotal ?? 20;
  const cachedInput = overrides?.total?.cachedInput ?? 30;
  const total = overrides?.total ?? { inputTotal, cachedInput, outputTotal };
  return {
    total,
    byDay: overrides?.byDay ?? {},
    byModel: overrides?.byModel ?? {
      'gpt-5.6-sol': { inputTotal, cachedInput, outputTotal },
    },
    byEffort: overrides?.byEffort ?? {
      high: { inputTotal, cachedInput, outputTotal },
    },
    session: {
      sessionKey,
      role: overrides?.role ?? 'root',
      ...(overrides?.parentSessionKey ? { parentSessionKey: overrides.parentSessionKey } : {}),
      ...(overrides?.pagination ? { pagination: overrides.pagination } : {}),
      ...(overrides?.startedAt !== undefined ? { startedAt: overrides.startedAt } : {}),
      ...(overrides?.endedAt !== undefined ? { endedAt: overrides.endedAt } : {}),
    },
    structural: overrides?.structural ?? {
      patchCalls: 1,
      toolCalls: 2,
      postPatchToolCalls: 1,
      compactCount: 0,
      taskCompleteCount: 1,
    },
    ...(overrides?.periodDays ? { period: overrides.periodDays } : {}),
    ...(overrides?.witness ? { achievementPeriodWitness: overrides.witness } : {}),
  };
}

function makeContribution(
  fileKey: string,
  sessionKey: string,
  sourceArea: 'sessions' | 'archive',
  aggregate: CodexFileAggregate,
): CodexFileContribution {
  return {
    fileKey,
    sourceArea,
    size: 200,
    mtimeMs: 10,
    offset: 200,
    discardingOversizedLine: false,
    parserState: {
      schemaVersion: CODEX_PARSER_SCHEMA_VERSION,
      fileKey,
      sessionKey,
      ...(aggregate.session.parentSessionKey ? { parentSessionKey: aggregate.session.parentSessionKey } : {}),
      ...(aggregate.session.pagination ? { pagination: aggregate.session.pagination } : {}),
      role: aggregate.session.role,
      qualityFlags: [],
    },
    aggregate,
    qualityFlags: [],
    identityChecked: true,
    paginationChecked: true,
  };
}

test('parseCodexLine extracts and pseudonymizes paginated history metadata without bumping schemaVersion', () => {
  const state = createCodexParserState('seg-1');
  assert.equal(state.schemaVersion, CODEX_PARSER_SCHEMA_VERSION);
  const line = JSON.stringify({
    timestamp: '2026-10-01T10:00:00.000Z',
    type: 'session_meta',
    payload: {
      id: 'thread-abc',
      cwd: '/workspace/demo',
      history_mode: 'paginated',
      history_base: {
        thread_id: 'thread-abc',
        end_ordinal_exclusive: 120,
        end_byte_offset: 65432,
      },
    },
  });
  const parsed = parseCodexLine(line, state, pseudo);
  assert.equal(parsed.state.schemaVersion, CODEX_PARSER_SCHEMA_VERSION);
  assert.equal(parsed.state.sessionKey, pseudo('thread-abc'));
  assert.deepEqual(parsed.state.pagination, {
    mode: 'paginated',
    baseThreadKey: pseudo('thread-abc'),
    endOrdinalExclusive: 120,
    endByteOffset: 65432,
  });
  assert.doesNotMatch(JSON.stringify(parsed.state), /thread-abc/);
});

test('classifyCodexSessionDuplicates resolves valid paginated chain + segment archive copy with zero ambiguity', () => {
  const sessionKey = pseudo('thread-chain');
  const head = makeContribution('seg-head', sessionKey, 'sessions', baseAggregate(sessionKey));
  const headArchiveCopy = makeContribution('seg-head-arch', sessionKey, 'archive', baseAggregate(sessionKey));
  const seg1 = makeContribution('seg-1', sessionKey, 'sessions', baseAggregate(sessionKey, {
    pagination: { mode: 'paginated', baseThreadKey: sessionKey, endOrdinalExclusive: 50, endByteOffset: 10000 },
  }));
  const seg2 = makeContribution('seg-2', sessionKey, 'sessions', baseAggregate(sessionKey, {
    pagination: { mode: 'paginated', baseThreadKey: sessionKey, endOrdinalExclusive: 110, endByteOffset: 24000 },
  }));

  const dedup = classifyCodexSessionDuplicates({
    [head.fileKey]: head,
    [headArchiveCopy.fileKey]: headArchiveCopy,
    [seg1.fileKey]: seg1,
    [seg2.fileKey]: seg2,
  });

  assert.equal(dedup.ambiguousSessionGroups, 0);
  assert.equal(dedup.paginatedSessionGroups, 1);
  assert.deepEqual([...dedup.exactDuplicateFileKeys], ['seg-head-arch']);
  assert.deepEqual([...dedup.canonicalFileKeys].sort(), ['seg-1', 'seg-2', 'seg-head']);
});

test('classifyCodexSessionDuplicates keeps malformed, non-monotonic, and conflicting multi-file groups ambiguous', () => {
  const sessionKey = pseudo('thread-bad');
  const head = makeContribution('head', sessionKey, 'sessions', baseAggregate(sessionKey));
  const nonMonotonic = makeContribution('seg1', sessionKey, 'sessions', baseAggregate(sessionKey, {
    pagination: { mode: 'paginated', baseThreadKey: sessionKey, endOrdinalExclusive: 50, endByteOffset: 1000 },
  }));
  const overlappingOffset = makeContribution('seg2', sessionKey, 'sessions', baseAggregate(sessionKey, {
    pagination: { mode: 'paginated', baseThreadKey: sessionKey, endOrdinalExclusive: 80, endByteOffset: 1000 },
  }));
  const wrongBase = makeContribution('seg3', sessionKey, 'sessions', baseAggregate(sessionKey, {
    pagination: { mode: 'paginated', baseThreadKey: pseudo('other'), endOrdinalExclusive: 90, endByteOffset: 2000 },
  }));
  const nonPaginatedDup = makeContribution('head2', sessionKey, 'sessions', baseAggregate(sessionKey, {
    total: { inputTotal: 999, outputTotal: 10 },
    byModel: { 'gpt-5.6-sol': { inputTotal: 999, outputTotal: 10 } },
    byEffort: { high: { inputTotal: 999, outputTotal: 10 } },
  }));

  const badCases: Readonly<Record<string, CodexFileContribution>>[] = [
    { head, seg1: nonMonotonic, seg2: overlappingOffset },
    { head, seg3: wrongBase },
    { head, head2: nonPaginatedDup },
  ];
  for (const bad of badCases) {
    const dedup = classifyCodexSessionDuplicates(bad);
    assert.equal(dedup.ambiguousSessionGroups, 1);
    assert.equal(dedup.paginatedSessionGroups, 0);
    assert.equal(dedup.ambiguousSessionKeys.has(sessionKey), true);
  }
});

test('updateCodexIndex header-backfills legacy ambiguous paginated sessions without rescanning clean files', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-codex-paginated-'));
  try {
    const sessionsDir = path.join(root, 'sessions', '2026', '10', '01');
    await mkdir(sessionsDir, { recursive: true });
    const headFile = path.join(sessionsDir, 'rollout-1-thread.jsonl');
    const contFile = path.join(sessionsDir, 'thread_seg1.jsonl');
    const singleFile = path.join(sessionsDir, 'rollout-2-single.jsonl');

    await writeFile(headFile, [
      JSON.stringify({ timestamp: '2026-10-01T08:00:00.000Z', type: 'session_meta', payload: { id: 'pag-thread' } }),
      JSON.stringify({
        timestamp: '2026-10-01T08:01:00.000Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: { input_tokens: 1000, cached_input_tokens: 200, output_tokens: 100, reasoning_output_tokens: 20, total_tokens: 1100 },
            last_token_usage: { input_tokens: 1000, cached_input_tokens: 200, output_tokens: 100, reasoning_output_tokens: 20, total_tokens: 1100 },
          },
        },
      }),
      '',
    ].join('\n'), 'utf8');

    await writeFile(contFile, [
      JSON.stringify({
        timestamp: '2026-10-01T09:00:00.000Z',
        type: 'session_meta',
        payload: {
          id: 'pag-thread',
          history_mode: 'paginated',
          history_base: { thread_id: 'pag-thread', end_ordinal_exclusive: 10, end_byte_offset: 500 },
        },
      }),
      JSON.stringify({
        timestamp: '2026-10-01T09:01:00.000Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: { input_tokens: 1500, cached_input_tokens: 300, output_tokens: 250, reasoning_output_tokens: 50, total_tokens: 1750 },
            last_token_usage: { input_tokens: 500, cached_input_tokens: 100, output_tokens: 150, reasoning_output_tokens: 30, total_tokens: 650 },
          },
        },
      }),
      '',
    ].join('\n'), 'utf8');

    await writeFile(singleFile, [
      JSON.stringify({ timestamp: '2026-10-01T07:00:00.000Z', type: 'session_meta', payload: { id: 'solo-thread' } }),
      JSON.stringify({
        timestamp: '2026-10-01T07:01:00.000Z',
        type: 'event_msg',
        payload: {
          type: 'token_count',
          info: {
            total_token_usage: { input_tokens: 300, cached_input_tokens: 0, output_tokens: 50, reasoning_output_tokens: 0, total_tokens: 350 },
            last_token_usage: { input_tokens: 300, cached_input_tokens: 0, output_tokens: 50, reasoning_output_tokens: 0, total_tokens: 350 },
          },
        },
      }),
      '',
    ].join('\n'), 'utf8');

    const manifest = await scanCodexManifest(root, SALT);
    const cold = await updateCodexIndex(createEmptyCodexIndex('UTC'), manifest, {
      salt: SALT,
      timeZone: 'UTC',
      asOfDay: '2026-10-02',
    });
    assert.equal(cold.index.coverage.identity.complete, true);
    assert.equal(cold.index.coverage.identity.ambiguousSessionGroups, 0);
    assert.equal(cold.index.coverage.identity.paginatedSessionGroups, 1);
    assert.equal(cold.index.aggregate.total.inputTotal, 1800);
    assert.equal(cold.index.aggregate.total.outputTotal, 300);

    // Simulate a legacy v2.5.2 index where identityChecked is true but pagination fields are absent.
    const legacy = JSON.parse(JSON.stringify(cold.index)) as typeof cold.index;
    for (const c of Object.values(legacy.files)) {
      delete c.paginationChecked;
      delete c.parserState.pagination;
      delete c.aggregate.session.pagination;
    }

    const headEntry = manifest.files.find(f => f.absolutePath === headFile)!;
    const contEntry = manifest.files.find(f => f.absolutePath === contFile)!;
    const soloEntry = manifest.files.find(f => f.absolutePath === singleFile)!;

    let readCalls = 0;
    const migrated = await updateCodexIndex(legacy, manifest, {
      salt: SALT,
      timeZone: 'UTC',
      asOfDay: '2026-10-02',
      onProgress: () => { readCalls += 1; },
    });
    assert.equal(migrated.bodyReads, 2, 'only the 2 ambiguous paginated segments should be header-scanned, not solo file');
    assert.equal(migrated.index.files[soloEntry.fileKey].paginationChecked, undefined);
    assert.equal(migrated.index.files[headEntry.fileKey].paginationChecked, true);
    assert.equal(migrated.index.files[contEntry.fileKey].paginationChecked, true);
    assert.equal(migrated.index.coverage.identity.complete, true);
    assert.equal(migrated.index.coverage.identity.ambiguousSessionGroups, 0);
    assert.equal(migrated.index.coverage.identity.paginatedSessionGroups, 1);
    assert.equal(migrated.index.aggregate.total.inputTotal, 1800);

    // Subsequent refresh is a complete warm no-op (0 body reads).
    const warm = await updateCodexIndex(migrated.index, manifest, {
      salt: SALT,
      timeZone: 'UTC',
      asOfDay: '2026-10-02',
    });
    assert.equal(warm.bodyReads, 0);
    assert.equal(warm.indexChanged, false);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('paginated chains merge for token, calendar, money, and subagent collaboration proofs and fail closed on conflicts', () => {
  const rootKey = pseudo('root-pag');
  const childKey = pseudo('sub-pag');
  const periodFor = (day: string, input: number, cached: number, output: number, through: number, prefix: number): CodexFileAggregate['period'] => ({
    timeZone: 'UTC',
    indexedThrough: through,
    lineageVersion: CODEX_PERIOD_LINEAGE_VERSION,
    lineagePrefixEvents: prefix,
    days: {
      [day]: {
        total: { inputTotal: input, cachedInput: cached, outputTotal: output },
        byModel: { 'gpt-5.6-sol': { inputTotal: input, cachedInput: cached, outputTotal: output } },
        byEffort: { high: { inputTotal: input, cachedInput: cached, outputTotal: output } },
        structural: { patchCalls: 1, toolCalls: 1, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 1 },
      },
    },
  });

  const head = baseAggregate(rootKey, {
    total: { inputTotal: 1_000_000, cachedInput: 200_000, outputTotal: 10_000 },
    byModel: { 'gpt-5.6-sol': { inputTotal: 1_000_000, cachedInput: 200_000, outputTotal: 10_000 } },
    byEffort: { high: { inputTotal: 1_000_000, cachedInput: 200_000, outputTotal: 10_000 } },
    startedAt: 1000,
    endedAt: 2000,
    periodDays: periodFor('2026-10-01', 1_000_000, 200_000, 10_000, 400, 1),
    witness: { size: 400, offset: 400, expectedPrefixEvents: 1, timeZone: 'UTC' },
  });
  const seg1 = baseAggregate(rootKey, {
    pagination: { mode: 'paginated', baseThreadKey: rootKey, endOrdinalExclusive: 20, endByteOffset: 400 },
    total: { inputTotal: 2_000_000, cachedInput: 500_000, outputTotal: 20_000 },
    byModel: { 'gpt-5.6-sol': { inputTotal: 2_000_000, cachedInput: 500_000, outputTotal: 20_000 } },
    byEffort: { high: { inputTotal: 2_000_000, cachedInput: 500_000, outputTotal: 20_000 } },
    startedAt: 2000,
    endedAt: 3000,
    periodDays: periodFor('2026-10-02', 2_000_000, 500_000, 20_000, 600, 2),
    witness: { size: 600, offset: 600, expectedPrefixEvents: 2, timeZone: 'UTC' },
  });
  const child = baseAggregate(childKey, {
    role: 'subagent',
    parentSessionKey: rootKey,
    total: { inputTotal: 500_000, cachedInput: 100_000, outputTotal: 8_000 },
    byModel: { 'gpt-5.6-sol': { inputTotal: 500_000, cachedInput: 100_000, outputTotal: 8_000 } },
    byEffort: { high: { inputTotal: 500_000, cachedInput: 100_000, outputTotal: 8_000 } },
    startedAt: 2500,
    endedAt: 2900,
    periodDays: periodFor('2026-10-02', 500_000, 100_000, 8_000, 300, 1),
    witness: { size: 300, offset: 300, expectedPrefixEvents: 1, timeZone: 'UTC' },
  });

  const files = [head, seg1, child];
  const verified = verifiedCodexAchievementFilesWithCoverage(files);
  assert.equal(verified.files.length, 2);
  assert.equal(verified.coveredInputCount, 3);

  const tokens = codexAchievementTokenEvidence(files, true);
  assert.equal(tokens.complete, true);
  assert.equal(tokens.lowerBound, undefined);
  assert.equal(tokens.output, 38_000);
  assert.equal(tokens.cachedInput, 800_000);

  const cal = codexAchievementCalendarProjection(files, 'UTC', true, true);
  assert.equal(cal.evidence.complete, true);
  assert.equal(cal.evidence.days.length, 2);

  const collab = codexCollaborationEvidence(files);
  assert.equal(collab.qualifiedSubagentCount, 1);
  assert.equal(collab.rainbowFamilies.sol.processed, 3_538_000);

  const money = codexAchievementMoneyScopes({
    backend: 'openai',
    asOfDay: '2026-10-10',
    files,
    complete: true,
    dayEvidence: cal.evidence,
  });
  assert.equal(money.coverage.cumulative.status, 'complete');
  assert.equal(money.coverage.verifiedFiles, 3);
  assert.equal(money.coverage.excludedFiles, 0);

  // Conflicting duplicate on root still withholds both root and descendant child.
  const corruptSeg = baseAggregate(rootKey, {
    total: { inputTotal: 111, outputTotal: 11 },
    byModel: { 'gpt-5.6-sol': { inputTotal: 111, outputTotal: 11 } },
    byEffort: { high: { inputTotal: 111, outputTotal: 11 } },
  });
  assert.equal(verifiedCodexAchievementFilesWithCoverage([head, corruptSeg, child]).files.length, 0);
});

test('real-world chained paginated rollouts and rewound branches reconcile across pageKey with zero ambiguity', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-codex-chained-pag-'));
  try {
    const sessions = path.join(root, 'sessions');
    await mkdir(sessions, { recursive: true });
    const rootUuid = '01a21619-1c1d-7063-bb49-e0100ef838e4';
    const page1Uuid = '01a2165b-2a25-7501-bacb-8338ed481903';
    const page2Uuid = '01a2165b-3428-7ac2-bf91-8259adeb57ab';
    const rewoundPageUuid = '01a2165b-9999-7ac2-bf91-8259adeb57ff';

    const seg0Path = path.join(sessions, `rollout-2026-11-26T12-24-34-${rootUuid}.jsonl`);
    const seg1Path = path.join(sessions, `rollout-2026-11-26T13-36-43-${rootUuid}_${page1Uuid}.jsonl`);
    const seg2Path = path.join(sessions, `rollout-2026-11-26T13-36-45-${rootUuid}_${page2Uuid}.jsonl`);
    const rewoundPath = path.join(sessions, `rollout-2026-11-26T13-30-00-${rootUuid}_${rewoundPageUuid}.jsonl`);

    const tokLine = (ts: string, input: number, cached: number, output: number) => JSON.stringify({
      type: 'event_msg',
      timestamp: ts,
      payload: {
        type: 'token_count',
        info: {
          total_token_usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output, reasoning_output_tokens: 0, total_tokens: input + output },
          last_token_usage: { input_tokens: input, cached_input_tokens: cached, output_tokens: output, reasoning_output_tokens: 0, total_tokens: input + output },
        },
      },
    });
    const ctxLine = (ts: string) => JSON.stringify({
      type: 'turn_context',
      timestamp: ts,
      payload: { model: 'gpt-6.2-sol', effort: 'high' },
    });

    await writeFile(seg0Path, [
      JSON.stringify({ type: 'session_meta', payload: { id: rootUuid, cwd: '/proj', history_mode: 'paginated' } }),
      ctxLine('2026-11-26T04:24:35.000Z'),
      tokLine('2026-11-26T04:25:00.000Z', 1_000_000, 200_000, 10_000),
    ].join('\n') + '\n');

    await writeFile(seg1Path, [
      JSON.stringify({
        type: 'session_meta',
        payload: {
          id: rootUuid,
          cwd: '/proj',
          history_mode: 'paginated',
          history_base: { thread_id: rootUuid, end_ordinal_exclusive: 23, end_byte_offset: 159_752 },
        },
      }),
      ctxLine('2026-11-26T05:36:44.000Z'),
      tokLine('2026-11-26T05:36:45.000Z', 2_000_000, 400_000, 20_000),
    ].join('\n') + '\n');

    // Note: seg2 points to page1Uuid (not rootUuid) and has end_byte_offset < seg1.end_byte_offset
    await writeFile(seg2Path, [
      JSON.stringify({
        type: 'session_meta',
        payload: {
          id: rootUuid,
          cwd: '/proj',
          history_mode: 'paginated',
          history_base: { thread_id: page1Uuid, end_ordinal_exclusive: 27, end_byte_offset: 12_593 },
        },
      }),
      ctxLine('2026-11-26T05:36:46.000Z'),
      tokLine('2026-11-26T05:36:47.000Z', 3_000_000, 600_000, 30_000),
    ].join('\n') + '\n');

    // Rewound branch with history_mode: 'paginated' and no history_base, distinct filename page UUID
    await writeFile(rewoundPath, [
      JSON.stringify({
        type: 'session_meta',
        payload: { id: rootUuid, cwd: '/proj', history_mode: 'paginated' },
      }),
      ctxLine('2026-11-26T05:30:01.000Z'),
      tokLine('2026-11-26T05:30:02.000Z', 500_000, 100_000, 5_000),
    ].join('\n') + '\n');

    const manifest = await scanCodexManifest(root, SALT);
    const fresh = await updateCodexIndex(createEmptyCodexIndex('UTC'), manifest, {
      salt: SALT,
      timeZone: 'UTC',
      now: () => Date.parse('2026-11-30T12:00:00Z'),
    });
    assert.equal(fresh.index.coverage.identity.ambiguousSessionGroups, 0);
    assert.equal(fresh.index.coverage.identity.paginatedSessionGroups, 1);

    // Simulate upgrade from legacy index lacking paginationChecked & pageKey
    const legacy = JSON.parse(JSON.stringify(fresh.index)) as CodexIndexV3;
    for (const fc of Object.values(legacy.files)) {
      delete fc.paginationChecked;
      delete fc.parserState.pagination;
      delete fc.aggregate.session.pagination;
    }
    const upgraded = await updateCodexIndex(legacy, manifest, {
      salt: SALT,
      timeZone: 'UTC',
      now: () => Date.parse('2026-11-30T12:00:00Z'),
    });
    assert.equal(upgraded.index.coverage.identity.ambiguousSessionGroups, 0);
    assert.equal(upgraded.index.coverage.identity.paginatedSessionGroups, 1);

    const warm = await updateCodexIndex(upgraded.index, manifest, {
      salt: SALT,
      timeZone: 'UTC',
      now: () => Date.parse('2026-11-30T12:00:00Z'),
    });
    assert.equal(warm.indexChanged, false);
    assert.equal(warm.bodyReads, 0);

    const aggregates = Object.values(upgraded.index.files).map((f) => f.aggregate);
    const verified = verifiedCodexAchievementFilesWithCoverage(aggregates);
    assert.equal(verified.files.length, 1);
    assert.equal(verified.coveredInputCount, 4);
    assert.equal(verified.files[0].total.inputTotal, 6_500_000);
    assert.equal(verified.files[0].total.outputTotal, 65_000);

    // Two distinct files with the exact same pageKey but conflicting totals stay ambiguous
    const dupPageKey = pseudo(page1Uuid);
    const conflictA = makeContribution('conflict-a', pseudo(rootUuid), 'sessions', baseAggregate(pseudo(rootUuid), {
      pagination: { mode: 'paginated', pageKey: dupPageKey },
      total: { inputTotal: 100, outputTotal: 10 },
      byModel: { 'gpt-6.2-sol': { inputTotal: 100, outputTotal: 10 } },
    }));
    const conflictB = makeContribution('conflict-b', pseudo(rootUuid), 'sessions', baseAggregate(pseudo(rootUuid), {
      pagination: { mode: 'paginated', pageKey: dupPageKey },
      total: { inputTotal: 200, outputTotal: 20 },
      byModel: { 'gpt-6.2-sol': { inputTotal: 200, outputTotal: 20 } },
    }));
    const conflictDedup = classifyCodexSessionDuplicates({
      [conflictA.fileKey]: conflictA,
      [conflictB.fileKey]: conflictB,
    });
    assert.equal(conflictDedup.ambiguousSessionGroups, 1);
    assert.equal(conflictDedup.paginatedSessionGroups, 0);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
