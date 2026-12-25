import { after, test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  appendFile,
  mkdir,
  mkdtemp,
  readFile,
  rename,
  rm,
  stat,
  truncate,
  unlink,
  writeFile,
} from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  claudeUsageDashboardSnapshot,
  createClaudeUsageIndex,
  updateClaudeUsageIndex,
} from '../claudeIncrementalIndex';
import { UsageManifest } from '../claudeUsageFiles';
import { ClaudeDataLoader } from '../dataLoader';
import { I18n } from '../i18n';
import { ClaudeUsageRecord } from '../types';
import { evaluateAchievements } from '../achievements';
import { claudeTailAchievementCrossings } from '../achievementEvidence';

test('achievement evidence keeps all indexed sessions beyond the Sessions tab cap', () => {
  const index = createClaudeUsageIndex();
  const when = new Date('2026-08-01T00:00:00Z');
  for (let i = 0; i < 1_001; i++) {
    index.sessionRows.set(`session-${i}`, {
      sessionId: `session-${i}`, projectName: 'fixture', projectPath: '/fixture',
      startTime: when, endTime: when, peakContextTokens: 0,
      data: { totalOutputTokens: 1, modelBreakdown: {
        'claude-fable-5': { inputTokens: 0, outputTokens: 1,
          cacheCreationTokens: 0, cacheReadTokens: 0 },
      } },
    } as any);
  }
  const snapshot = claudeUsageDashboardSnapshot(index, {
    now: new Date('2026-10-01T00:00:00Z'),
  });
  assert.equal(snapshot.sessions.length, 1_000);
  assert.equal(snapshot.achievementSessionEvidence.outputSessions, 1_001);
  assert.equal(snapshot.achievementSessionEvidence.fableOutputSessions, 1_001);
  assert.equal(snapshot.achievementSessionEvidence.fableMixedFamilySession, false);
  assert.equal('achievementSessions' in snapshot, false,
    'the gallery should receive counts, not uncapped session IDs and paths');
});

const roots: string[] = [];

const originWindow = {
  after: Date.parse('2026-08-21T08:02:00Z'),
  through: Date.parse('2026-08-21T08:03:00Z'),
};

async function originFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-origin-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture');
  await mkdir(project, { recursive: true });
  const file = path.join(project, 'session.jsonl');
  await writeFile(file, usageLine('baseline', 600_000_000, 1) + '\n');
  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });
  return { root, project, file, cold };
}

test('Claude usage origin proves accepted recent tail tokens without another read', async () => {
  const { root, file, cold } = await originFixture();
  const tail = usageLine('new', 6_000_000_000, 7, { timestamp: '2026-08-21T08:02:30Z' }) + '\n';
  await appendFile(file, tail);
  const result = await updateClaudeUsageIndex(cold.index, root, {
    analyzeContent: false, achievementUsageWindow: originWindow,
  });
  assert.deepEqual(result.achievementUsageDelta, {
    provider: 'claude', after: originWindow.after, through: originWindow.through,
    processed: 6_000_000_012, output: 7, cacheRead: 3, cacheCreation: 2,
    families: { sonnet: 6_000_000_012, opus: 0, haiku: 0, fable: 0 },
  });
  assert.equal(result.diagnostics.bodyReads, 1);
  assert.equal(result.diagnostics.bytesRead, Buffer.byteLength(tail));
  assert.equal('achievementUsageDelta' in result.index, false, 'provenance must not be an index field');
  assert.equal(cold.index.aggregates.allTime.totalInputTokens, 600_000_000);
  const rules = (index: typeof cold.index) => {
    const totals = index.aggregates.allTime;
    const volume = totals.totalInputTokens + totals.totalOutputTokens +
      totals.totalCacheCreationTokens + totals.totalCacheReadTokens;
    return evaluateAchievements({ claudeTokens: volume, codexTokens: 0, activeDays: 0,
      claudeFamilies: ['sonnet'], claudeFamilyTokens: { sonnet: volume },
      codex: { modelCount: 0, efforts: [], familyRootCounts: { astra: 0, sol: 0, luna: 0 } } });
  };
  const crossings = claudeTailAchievementCrossings(rules(cold.index), rules(result.index), result.achievementUsageDelta);
  assert.ok(crossings.includes('sonnet-main-silver'));
  assert.equal(crossings.includes('sonnet-main-gold'), false);
  await assertMatchesFull(root, result.records);
  const unchanged = await updateClaudeUsageIndex(result.index, root, {
    analyzeContent: false, achievementUsageWindow: originWindow,
  });
  assert.equal(unchanged.achievementUsageDelta, undefined);
  assert.equal(unchanged.diagnostics.bodyReads, 0);
});

test('Claude usage origin isolates new tokens from mixed historical tails and imported files', async () => {
  const { root, project, file, cold } = await originFixture();
  await appendFile(file, [
    usageLine('historical', 9_000_000_000, 9),
    usageLine('new', 100, 10, { timestamp: '2026-08-21T08:02:30Z' }),
    usageLine('future', 9_000_000_000, 9, { timestamp: '2026-08-21T08:04:00Z' }),
  ].join('\n') + '\n');
  await writeFile(path.join(project, 'imported.jsonl'),
    usageLine('import', 9_000_000_000, 9, { timestamp: '2026-08-21T08:02:30Z' }) + '\n');
  const result = await updateClaudeUsageIndex(cold.index, root, {
    analyzeContent: false, achievementUsageWindow: originWindow,
  });
  assert.equal(result.achievementUsageDelta?.processed, 115,
    'a current timestamp in a newly discovered file does not prove live creation');
  assert.equal(result.diagnostics.bodyReads, 2);
  await assertMatchesFull(root, result.records);
});

test('Claude usage origin cannot turn duplicate or identity remapping into new volume', async () => {
  const { root, file, cold } = await originFixture();
  await appendFile(file, usageLine('baseline', 6_000_000_000, 7,
    { timestamp: '2026-08-21T08:02:30Z' }) + '\n');
  const duplicate = await updateClaudeUsageIndex(cold.index, root, {
    analyzeContent: false, achievementUsageWindow: originWindow,
  });
  assert.equal(duplicate.achievementUsageDelta, undefined);
  // Re-keying an existing request-less message must not resemble a new record.
  await appendFile(file, usageLine('ambiguous', 100, 10, { requestId: null }) + '\n');
  const baseline = await updateClaudeUsageIndex(duplicate.index, root, { analyzeContent: false });
  await appendFile(file, usageLine('ambiguous', 200, 20,
    { timestamp: '2026-08-21T08:02:30Z', requestId: 'new-request' }) + '\n');
  const remapped = await updateClaudeUsageIndex(baseline.index, root, {
    analyzeContent: false, achievementUsageWindow: originWindow,
  });
  assert.equal(remapped.achievementUsageDelta, undefined);
  await assertMatchesFull(root, remapped.records);
});

test('Claude usage origin requires a valid caller window and an established complete tail', async () => {
  for (const mode of ['cold', 'absent', 'reverse', 'fractional', 'incomplete', 'replace'] as const) {
    const { root, file, cold } = await originFixture();
    const tail = usageLine('new', 100, 10, { timestamp: '2026-08-21T08:02:30Z' }) + '\n';
    let previous = cold.index;
    if (mode === 'cold') previous = createClaudeUsageIndex();
    if (mode === 'incomplete') {
      await appendFile(file, '{"type":');
      previous = (await updateClaudeUsageIndex(previous, root, { analyzeContent: false })).index;
      await appendFile(file, '"ignored"}\n');
    }
    if (mode === 'replace') await writeFile(file, tail);
    else await appendFile(file, tail);
    const window = mode === 'absent' ? undefined : mode === 'reverse'
      ? { after: originWindow.through, through: originWindow.after }
      : mode === 'fractional' ? { ...originWindow, after: originWindow.after + 0.5 } : originWindow;
    const result = await updateClaudeUsageIndex(previous, root, {
      analyzeContent: false, achievementUsageWindow: window,
    });
    assert.equal(result.achievementUsageDelta, undefined, mode);
  }
});

test('Claude usage origin survives analysis-only full parsing but excludes the replaced source', async () => {
  const { root, project, file, cold } = await originFixture();
  const other = path.join(project, 'other.jsonl');
  await writeFile(other, usageLine('other-baseline', 10, 1) + '\n');
  const baseline = await updateClaudeUsageIndex(cold.index, root, { analyzeContent: true });
  await appendFile(file, usageLine('live', 100, 10, { timestamp: '2026-08-21T08:02:30Z' }) + '\n');
  await writeFile(other, usageLine('replaced', 9_000_000, 9,
    { timestamp: '2026-08-21T08:02:30Z' }) + '\n');
  const result = await updateClaudeUsageIndex(baseline.index, root, {
    analyzeContent: true, achievementUsageWindow: originWindow,
  });
  assert.equal(result.achievementUsageDelta?.processed, 115);
  await assertMatchesFull(root, result.records);
});

test('Claude usage origin keeps four families distinct and rejects invalid or zero vectors', async () => {
  const { root, file, cold } = await originFixture();
  const lines = [
    usageLine('sonnet', 10, 1, { model: 'claude-sonnet-5-5' }),
    usageLine('opus', 20, 2, { model: 'claude-opus-5-5' }),
    usageLine('haiku', 30, 3, { model: 'claude-haiku-4-5' }),
    usageLine('fable', 40, 4, { model: 'claude-fable-5' }),
    usageLine('unknown', 50, 5, { model: 'future-model' }),
    usageLine('negative', -10, 1), usageLine('fractional', 0.5, 1),
    usageLine('unsafe', Number.MAX_SAFE_INTEGER, 1), usageLine('zero', 0, 0),
  ].map((line) => {
    const value = JSON.parse(line);
    value.timestamp = '2026-08-21T08:02:30Z';
    if (value.message.id === 'message-zero') {
      value.message.usage.cache_creation_input_tokens = 0;
      value.message.usage.cache_read_input_tokens = 0;
    }
    return JSON.stringify(value);
  });
  await appendFile(file, lines.join('\n') + '\n');
  const result = await updateClaudeUsageIndex(cold.index, root, {
    analyzeContent: false, achievementUsageWindow: originWindow,
  });
  assert.equal(result.achievementUsageDelta?.processed, 190);
  assert.deepEqual(result.achievementUsageDelta?.families, { sonnet: 16, opus: 27, haiku: 38, fable: 49 });
  assert.equal(result.achievementUsageDelta?.output, 15);
  assert.equal(result.achievementUsageDelta?.cacheRead, 15);
  assert.ok(JSON.stringify(result.achievementUsageDelta).length < 300);
});

test('Claude usage origin rejects timezone retirement and a partial current tail', async () => {
  const savedZone = I18n.getTimezone();
  try {
    I18n.setTimezone('UTC');
    const { root, file, cold } = await originFixture();
    await appendFile(file, usageLine('live', 100, 10, { timestamp: '2026-08-21T08:02:30Z' }) + '\n');
    I18n.setTimezone('Asia/Hong_Kong');
    const retired = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: false, achievementUsageWindow: originWindow,
    });
    assert.equal(retired.achievementUsageDelta, undefined);
    await appendFile(file, usageLine('live-next', 100, 10,
      { timestamp: '2026-08-21T08:02:30Z' }) + '\n{"unfinished":');
    const partial = await updateClaudeUsageIndex(retired.index, root, {
      analyzeContent: false, achievementUsageWindow: originWindow,
    });
    assert.equal(partial.achievementUsageDelta, undefined);
  } finally { I18n.setTimezone(savedZone); }
});

test('Claude usage origin captures its observation window before asynchronous parsing', async () => {
  const { root, file, cold } = await originFixture();
  await appendFile(file, usageLine('live', 100, 10, { timestamp: '2026-08-21T08:02:30Z' }) + '\n');
  const mutableWindow = { ...originWindow };
  const result = await updateClaudeUsageIndex(cold.index, root, {
    analyzeContent: false, achievementUsageWindow: mutableWindow,
    beforeBodyReads: async () => { mutableWindow.after = originWindow.through; },
  });
  assert.equal(result.achievementUsageDelta?.processed, 115);
  assert.equal(result.achievementUsageDelta?.after, originWindow.after);
});

test('Claude cache creation is a deduplicated native tail component, never historical or replayed', async () => {
  const { root, file, cold } = await originFixture();
  const line = (id: string, cacheCreation: number, timestamp: string) => {
    const record = JSON.parse(usageLine(id, 100, 1, { timestamp }));
    record.message.usage.cache_creation_input_tokens = cacheCreation;
    return JSON.stringify(record);
  };
  const tail = [line('live-cache', 10_000_000, '2026-08-21T08:02:30Z'),
    line('history-cache', 999_000_000, '2026-08-20T08:02:30Z')].join('\n') + '\n';
  await appendFile(file, tail);
  const result = await updateClaudeUsageIndex(cold.index, root, { analyzeContent: false, achievementUsageWindow: originWindow });
  assert.equal((result.achievementUsageDelta as any)?.cacheCreation, 10_000_000);
  assert.equal(result.achievementUsageDelta?.processed, 10_000_104, 'native cache creation counted once');
  assert.equal(result.diagnostics.bodyReads, 1); assert.equal(result.diagnostics.bytesRead, Buffer.byteLength(tail));
  assert.equal('achievementUsageDelta' in result.index, false);
  await appendFile(file, line('live-cache', 10_000_000, '2026-08-21T08:02:30Z') + '\n');
  const replay = await updateClaudeUsageIndex(result.index, root, { analyzeContent: false, achievementUsageWindow: originWindow });
  assert.equal(replay.achievementUsageDelta, undefined);
  const warm = await updateClaudeUsageIndex(replay.index, root, { analyzeContent: false, achievementUsageWindow: originWindow });
  assert.equal(warm.diagnostics.bodyReads, 0); assert.equal(warm.achievementUsageDelta, undefined);
});

after(async () => {
  await Promise.all(roots.map((root) => rm(root, { recursive: true, force: true })));
});

function usageLine(
  id: string,
  input: number,
  output: number,
  options: {
    timestamp?: string;
    requestId?: string | null;
    messageId?: string;
    cwd?: string;
    branch?: string;
    model?: string;
  } = {},
): string {
  const value: Record<string, unknown> = {
    type: 'assistant',
    timestamp: options.timestamp ?? '2026-08-21T08:01:00.000Z',
    cwd: options.cwd ?? '/fixture/project-a',
    gitBranch: options.branch ?? 'main',
    message: {
      id: options.messageId ?? `message-${id}`,
      model: options.model ?? 'claude-sonnet-4-5',
      content: [{ type: 'text', text: `answer-${id}` }],
      usage: {
        input_tokens: input,
        output_tokens: output,
        cache_creation_input_tokens: 2,
        cache_read_input_tokens: 3,
      },
    },
  };
  if (options.requestId !== null) {
    value.requestId = options.requestId ?? `request-${id}`;
  }
  return JSON.stringify(value);
}

test('malformed optional model labels cannot poison a complete index or retain arbitrary objects', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-bad-model-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture');
  await mkdir(project, { recursive: true });
  const models = [42, { privatePayload: 'synthetic-private-body'.repeat(8_000) },
    ['claude-opus-5-5'], '__proto__', 'constructor', 'toString', 'x'.repeat(10_000)];
  const bad = models.map((model, id) => {
    const row = JSON.parse(usageLine(`bad-${id}`, 100, 10));
    row.message.model = model;
    return JSON.stringify(row);
  });
  const file = path.join(project, 'session.jsonl');
  await writeFile(file, [...Array.from({ length: 500 }, (_, id) => usageLine(`good-${id}`, 100, 10)), ...bad].join('\n') + '\n');
  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { analyzeContent: false });
  assert.equal(cold.diagnostics.filesFailed, 0);
  assert.equal(cold.records.length, 500 + models.length);
  assert.equal(cold.index.aggregates.allTime.totalInputTokens, (500 + models.length) * 100);
  assert.equal(cold.index.aggregates.allTime.modelBreakdown['<unknown>'].inputTokens, models.length * 100);
  assert.equal(cold.index.aggregates.allTime.modelBreakdown['<unknown>'].cost, 0, 'malformed labels have no invented price');
  assert.equal(JSON.stringify(cold.records).includes('synthetic-private-body'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(cold.index.aggregates.allTime.modelBreakdown, '__proto__'), false);
  const unchanged = await updateClaudeUsageIndex(cold.index, root, { analyzeContent: false });
  assert.equal(unchanged.diagnostics.bodyReads, 0, 'bad secondary metadata must not cause a full retry');
  await appendFile(file, usageLine('tail', 123, 12) + '\n');
  const appended = await updateClaudeUsageIndex(unchanged.index, root, { analyzeContent: false });
  assert.equal(appended.index.aggregates.allTime.totalInputTokens, cold.index.aggregates.allTime.totalInputTokens + 123);
  assert.equal(cold.index.aggregates.allTime.totalInputTokens, (500 + models.length) * 100);
  await assertMatchesFull(root, appended.records);
});

test('model-label churn copies each aggregate bucket once per transaction, not once per record', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-model-churn-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture');
  await mkdir(project, { recursive: true });
  const lines = Array.from({ length: 600 }, (_, id) => {
    const row = JSON.parse(usageLine(`churn-${id}`, 10, 1));
    row.message.model = `future-model-churn-${id}`;
    return JSON.stringify(row);
  });
  const file = path.join(project, 'session.jsonl');
  await writeFile(file, lines.join('\n') + '\n');
  const originalEntries = Object.entries;
  const originalWarn = console.warn;
  let multiModelEnumerations = 0;
  Object.entries = ((value: object) => {
    const entries = originalEntries(value);
    if (entries.length > 1 && entries[0][0].startsWith('future-model-churn-')) multiModelEnumerations += 1;
    return entries;
  }) as typeof Object.entries;
  console.warn = () => undefined;
  try {
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { analyzeContent: false });
    assert.ok(multiModelEnumerations < 50, `unexpected repeated model-map copies: ${multiModelEnumerations}`);
    assert.equal(Object.keys(cold.index.aggregates.allTime.modelBreakdown).length, 600);
    const previous = JSON.stringify(cold.index.aggregates);
    for (const buckets of Object.values(cold.index.aggregates)) {
      if (buckets instanceof Map) for (const bucket of buckets.values()) deepFreeze(bucket);
    }
    deepFreeze(cold.index.aggregates.allTime);
    await appendFile(file, usageLine('churn-tail', 9, 1) + '\n');
    const appended = await updateClaudeUsageIndex(cold.index, root, { analyzeContent: false });
    assert.equal(appended.index.aggregates.allTime.totalInputTokens, 6009);
    assert.equal(JSON.stringify(cold.index.aggregates), previous, 'copy-on-write still preserves the old snapshot');
    await assertMatchesFull(root, appended.records);
  } finally {
    Object.entries = originalEntries;
    console.warn = originalWarn;
  }
});

test('usage records retain numeric evidence but not assistant response bodies', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-compact-usage-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-compact');
  await mkdir(project, { recursive: true });
  const source = JSON.parse(usageLine('large-response', 12, 4)) as Record<string, any>;
  source.message.content = [{ type: 'text', text: 'synthetic-only-'.repeat(17_000) }];
  source.message.usage.cache_creation = {
    ephemeral_1h_input_tokens: 2,
    ephemeral_5m_input_tokens: 0,
  };
  source.costUSD = 1.25;
  await writeFile(path.join(project, 'session-compact.jsonl'), `${JSON.stringify(source)}\n`, 'utf8');

  const incremental = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: true,
  });
  const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });
  for (const record of [incremental.records[0], full.records[0]]) {
    assert.equal(record.message.usage.input_tokens, 12);
    assert.equal(record.message.usage.output_tokens, 4);
    assert.deepEqual(record.message.usage, source.message.usage);
    assert.equal(record.message.model, 'claude-sonnet-4-5');
    assert.equal(record.message.id, 'message-large-response');
    assert.equal(record.requestId, 'request-large-response');
    assert.equal(record.costUSD, 1.25);
    assert.equal('content' in record.message, false);
    assert.equal(JSON.stringify(record).includes('synthetic-only-'), false);
  }
});

function promptLine(text: string, timestamp = '2026-08-21T08:00:00.000Z'): string {
  return JSON.stringify({
    type: 'user',
    uuid: `prompt-${text}`,
    timestamp,
    cwd: '/fixture/project-a',
    gitBranch: 'main',
    message: { role: 'user', content: text },
  });
}

function analysisTextLine(
  uuid: string,
  text: string,
  timestamp?: string,
  role: 'assistant' | 'user' = 'assistant',
): string {
  return JSON.stringify({
    type: role,
    uuid,
    ...(timestamp ? { timestamp } : {}),
    message: {
      role,
      content: role === 'assistant' ? [{ type: 'text', text }] : text,
    },
  });
}

function analysisBlocksLine(
  uuid: string,
  role: 'assistant' | 'user',
  content: Record<string, unknown>[],
  timestamp: string,
): string {
  return JSON.stringify({
    type: role,
    uuid,
    timestamp,
    message: { role, content },
  });
}

function skillInvocationLines(
  prefix: string,
  count: number,
  timestamp: string,
): string[] {
  const uses = Array.from({ length: count }, (_value, index) => ({
    type: 'tool_use',
    id: `${prefix}-tool-${index}`,
    name: 'Skill',
    input: { skill: `${prefix}-skill-${index}` },
  }));
  const results = uses.map((use) => ({
    type: 'tool_result',
    tool_use_id: use.id,
    content: `skill preamble payload ${use.id}`,
  }));
  return [
    JSON.stringify({
      type: 'assistant',
      uuid: `${prefix}-uses`,
      timestamp,
      message: { role: 'assistant', content: uses },
    }),
    JSON.stringify({
      type: 'user',
      uuid: `${prefix}-results`,
      timestamp,
      message: { role: 'user', content: results },
    }),
  ];
}

async function fixture(): Promise<{ root: string; first: string; second: string }> {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-production-index-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-project');
  await mkdir(project, { recursive: true });
  const first = path.join(project, 'session-first.jsonl');
  const second = path.join(project, 'session-second.jsonl');
  await writeFile(first, [
    JSON.stringify({ type: 'custom-title', customTitle: 'First title' }),
    promptLine('first prompt'),
    usageLine('first', 10, 4),
    '',
  ].join('\n'), 'utf8');
  await writeFile(second, `${usageLine('second', 20, 8, {
    cwd: '/fixture/project-b',
    branch: 'feature',
  })}\n`, 'utf8');
  return { root, first, second };
}

async function manifestInOrder(files: readonly string[]): Promise<UsageManifest> {
  const entries = new Map();
  for (const [discoveryIndex, file] of files.entries()) {
    const fileStat = await stat(file);
    entries.set(file, {
      path: file,
      size: fileStat.size,
      mtimeMs: fileStat.mtimeMs,
      discoveryIndex,
      dev: fileStat.dev > 0 && fileStat.ino > 0 ? fileStat.dev : undefined,
      ino: fileStat.dev > 0 && fileStat.ino > 0 ? fileStat.ino : undefined,
    });
  }
  return { entries, scannedAtMs: Date.now(), scanDurationMs: 0 };
}

function deepFreeze(value: unknown, seen = new Set<object>()): void {
  if (!value || typeof value !== 'object' || seen.has(value as object)) return;
  seen.add(value as object);
  if (value instanceof Map) {
    for (const [key, item] of value) {
      deepFreeze(key, seen);
      deepFreeze(item, seen);
    }
  } else if (value instanceof Set) {
    for (const item of value) deepFreeze(item, seen);
  } else {
    for (const key of Reflect.ownKeys(value)) {
      deepFreeze((value as Record<PropertyKey, unknown>)[key], seen);
    }
  }
  Object.freeze(value);
}

function normalized(records: readonly ClaudeUsageRecord[]): unknown[] {
  return records
    .map((record) => JSON.parse(JSON.stringify(record)) as ClaudeUsageRecord)
    .sort((left, right) => {
      const leftKey = `${left.timestamp}\0${left._sessionId ?? ''}\0${left._isUserPrompt ? 1 : 0}\0${left.message.id ?? ''}\0${left.requestId ?? ''}`;
      const rightKey = `${right.timestamp}\0${right._sessionId ?? ''}\0${right._isUserPrompt ? 1 : 0}\0${right.message.id ?? ''}\0${right.requestId ?? ''}`;
      return leftKey.localeCompare(rightKey);
    });
}

function stableValue(value: unknown): unknown {
  return JSON.parse(JSON.stringify(value, (_key, item) =>
    typeof item === 'number' ? Math.round(item * 1e12) / 1e12 : item,
  ));
}

async function assertMatchesFull(root: string, records: ClaudeUsageRecord[]): Promise<void> {
  const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: false });
  assert.equal(full.diagnostics.filesFailed, 0);
  assert.deepEqual(normalized(records), normalized(full.records));
  const actual = ClaudeDataLoader.calculateUsageData(records);
  const expected = ClaudeDataLoader.calculateUsageData(full.records);
  assert.equal(actual.totalInputTokens, expected.totalInputTokens);
  assert.equal(actual.totalOutputTokens, expected.totalOutputTokens);
  assert.equal(actual.totalCacheCreationTokens, expected.totalCacheCreationTokens);
  assert.equal(actual.totalCacheReadTokens, expected.totalCacheReadTokens);
  assert.equal(actual.messageCount, expected.messageCount);
  assert.ok(Math.abs(actual.totalCost - expected.totalCost) < 1e-12);
  assert.deepEqual(Object.keys(actual.modelBreakdown), Object.keys(expected.modelBreakdown));
}

test('cold production index preserves the established full-loader record semantics', async () => {
  const { root } = await fixture();
  const result = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });

  assert.equal(result.diagnostics.filesFailed, 0);
  assert.equal(result.diagnostics.bodyReads, 2);
  await assertMatchesFull(root, result.records);
});

test('content analysis is materialized from per-file contributions without a second body scan', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  try {
    const { root, first } = await fixture();
    await appendFile(first, [
      JSON.stringify({
        type: 'assistant',
        uuid: 'tool-use-line',
        timestamp: '2026-08-21T08:02:00.000Z',
        message: {
          role: 'assistant',
          content: [{ type: 'tool_use', id: 'tool-1', name: 'Read', input: { file_path: '/tmp/a' } }],
        },
      }),
      JSON.stringify({
        type: 'user',
        uuid: 'tool-result-line',
        timestamp: '2026-08-21T08:03:00.000Z',
        message: {
          role: 'user',
          content: [{ type: 'tool_result', tool_use_id: 'tool-1', content: 'fixture result' }],
        },
      }),
      '',
    ].join('\n'), 'utf8');

    const incremental = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });

    assert.equal(incremental.diagnostics.bodyReads, 2);
    assert.deepEqual(incremental.contentAnalysis, full.contentAnalysis);

    const tail = `${promptLine('content tail', '2026-08-21T10:00:00.000Z')}\n`;
    await appendFile(first, tail, 'utf8');
    const warm = await updateClaudeUsageIndex(incremental.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });
    const warmFull = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.equal(warm.diagnostics.bodyReads, 1);
    assert.deepEqual(warm.contentAnalysis, warmFull.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('cross-file tool results retain global tool and Skill preamble attribution', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-cross-file-tools-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-cross-file-tools');
  await mkdir(project, { recursive: true });
  const usesFile = path.join(project, 'uses.jsonl');
  const resultsFile = path.join(project, 'results.jsonl');
  try {
    await writeFile(usesFile, `${analysisBlocksLine(
      'cross-file-tool-uses',
      'assistant',
      [
        { type: 'tool_use', id: 'cross-file-read', name: 'Read', input: { file_path: '/tmp/a' } },
        { type: 'tool_use', id: 'cross-file-skill', name: 'Skill', input: { skill: 'audit-skill' } },
      ],
      '2026-09-10T09:00:00.000Z',
    )}\n`, 'utf8');
    await writeFile(resultsFile, `${analysisBlocksLine(
      'cross-file-tool-results',
      'user',
      [
        { type: 'tool_result', tool_use_id: 'cross-file-read', content: 'read payload across files' },
        { type: 'tool_result', tool_use_id: 'cross-file-skill', content: 'skill preamble across files' },
        { type: 'tool_result', tool_use_id: 'late-cross-file-read', content: 'result before its file-order use exists' },
        { type: 'tool_result', tool_use_id: 'late-cross-file-skill', content: 'preamble before its file-order Skill exists' },
      ],
      '2026-09-10T10:00:00.000Z',
    )}\n`, 'utf8');

    const incremental = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.deepEqual(incremental.contentAnalysis, full.contentAnalysis);
    assert.equal(
      incremental.contentAnalysis?.toolResultBreakdown.find((slice) => slice.key === 'Read')?.count,
      1,
    );
    assert.ok((incremental.contentAnalysis?.skillUses[0]?.estTokens ?? 0) > 0);
    assert.equal(
      incremental.contentAnalysis?.frameworkOverhead?.components
        .find((component) => component.kind === 'skill-preamble')?.count,
      1,
    );

    await appendFile(usesFile, `${analysisBlocksLine(
      'late-cross-file-uses',
      'assistant',
      [
        { type: 'tool_use', id: 'late-cross-file-read', name: 'Grep', input: { pattern: 'x' } },
        { type: 'tool_use', id: 'late-cross-file-skill', name: 'Skill', input: { skill: 'late-audit-skill' } },
      ],
      '2026-09-10T09:01:00.000Z',
    )}\n`, 'utf8');
    const warm = await updateClaudeUsageIndex(incremental.index, root);
    const warmFull = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });
    assert.equal(warm.diagnostics.bodyReads, 1);
    assert.deepEqual(warm.contentAnalysis, warmFull.contentAnalysis);
    assert.equal(
      warm.contentAnalysis?.toolResultBreakdown.find((slice) => slice.key === 'Grep')?.count,
      1,
    );
    assert.ok((warm.contentAnalysis?.skillUses[1]?.estTokens ?? 0) > 0);
  } finally {
    Date.now = previousNow;
  }
});

test('append calibration updates one canonical response instead of summing its snapshots', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-calibration-dedup-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-calibration-dedup');
  await mkdir(project, { recursive: true });
  const file = path.join(project, 'session.jsonl');
  try {
    await writeFile(file, `${usageLine('calibration-first', 10, 4, {
      timestamp: '2026-09-10T09:00:00.000Z',
      messageId: 'calibration-message',
      requestId: 'calibration-request',
    })}\n`, 'utf8');
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);

    await appendFile(file, `${usageLine('calibration-final', 20, 8, {
      timestamp: '2026-09-10T09:01:00.000Z',
      messageId: 'calibration-message',
      requestId: 'calibration-request',
    })}\n`, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.equal(warm.diagnostics.bodyReads, 1);
    assert.deepEqual(warm.contentAnalysis?.calibration, {
      realOutputTokens: 8,
      realInputSideTokens: 22,
    });
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('calibration follows missing request IDs, a cross-file winner, and cutoff expiry', async () => {
  const previousNow = Date.now;
  let now = Date.parse('2026-09-10T12:00:00.000Z');
  Date.now = () => now;
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-calibration-global-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-calibration-global');
  await mkdir(project, { recursive: true });
  const earlier = path.join(project, 'earlier.jsonl');
  const later = path.join(project, 'later.jsonl');
  try {
    await writeFile(earlier, `${usageLine('missing-request', 10, 2, {
      timestamp: '2026-09-09T12:00:30.000Z',
      messageId: 'calibration-global-message',
      requestId: null,
    })}\n`, 'utf8');
    await writeFile(later, `${usageLine('known-request', 20, 4, {
      timestamp: '2026-09-09T12:00:40.000Z',
      messageId: 'calibration-global-message',
      requestId: 'calibration-global-request',
    })}\n`, 'utf8');
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { windowDays: 1 });
    assert.deepEqual(cold.contentAnalysis?.calibration, {
      realOutputTokens: 4,
      realInputSideTokens: 22,
    });

    await appendFile(earlier, `${usageLine('cross-file-winner', 30, 6, {
      timestamp: '2026-09-09T12:00:50.000Z',
      messageId: 'calibration-global-message',
      requestId: 'calibration-global-request',
    })}\n`, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root, { windowDays: 1 });
    const warmFull = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 1,
    });
    assert.equal(warm.diagnostics.bodyReads, 1);
    assert.deepEqual(warm.contentAnalysis?.calibration, {
      realOutputTokens: 6,
      realInputSideTokens: 32,
    });
    assert.deepEqual(warm.contentAnalysis, warmFull.contentAnalysis);

    now = Date.parse('2026-09-10T12:01:00.000Z');
    const expired = await updateClaudeUsageIndex(warm.index, root, { windowDays: 1 });
    const expiredFull = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 1,
    });
    assert.equal(expired.contentAnalysis?.calibration, undefined);
    assert.deepEqual(expired.contentAnalysis, expiredFull.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('a newly started session file does not rebuild the established corpus', async (t) => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-new-file-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-new-file');
  await mkdir(project, { recursive: true });
  const files: string[] = [];
  try {
    for (let index = 0; index < 64; index += 1) {
      const file = path.join(project, `session-${String(index).padStart(3, '0')}.jsonl`);
      files.push(file);
      await writeFile(file, `${analysisTextLine(
        `new-file-seed-${index}`,
        `seed ${index}`,
        new Date(Date.parse('2026-09-09T00:00:00.000Z') + index * 1_000).toISOString(),
      )}
`, 'utf8');
    }
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);
    assert.equal(cold.diagnostics.bodyReads, 64);

    // Every new session starts its own transcript while other sessions append.
    await appendFile(files[7], `${analysisTextLine(
      'new-file-tail-a', 'tail a', '2026-09-09T00:10:00.000Z',
    )}
`, 'utf8');
    await appendFile(files[40], `${analysisTextLine(
      'new-file-tail-b', 'tail b', '2026-09-09T00:11:00.000Z',
    )}
`, 'utf8');
    await writeFile(path.join(project, 'session-new.jsonl'), `${analysisTextLine(
      'new-file-fresh', 'fresh session', '2026-09-09T00:12:00.000Z',
    )}
`, 'utf8');

    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    // File identity is (dev, inode), and NTFS reuses file record numbers: a file
    // created here can land on the identity of one the fixture already indexed,
    // which reads as a move and legitimately forces the full rebuild. That is a
    // property of the filesystem, not of this path, so skip rather than assert
    // a number the run cannot deliver. The correctness check below still holds.
    if (warm.diagnostics.changed.move > 0) {
      t.skip('the filesystem reused a file identity, so this refresh is a move, not an addition');
      return;
    }

    assert.equal(warm.diagnostics.bodyReads, 3);
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('the exact analysis cutoff reads a boundary file only when an event expires', async () => {
  const previousNow = Date.now;
  let now = Date.parse('2026-09-10T12:05:00.000Z');
  Date.now = () => now;
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-window-step-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-window-step');
  await mkdir(project, { recursive: true });
  try {
    // A session that was busy 30 days ago at this time of day: events every few
    // minutes right at the edge of the window.
    const boundary = path.join(project, 'session-boundary.jsonl');
    const lines: string[] = [];
    for (let minute = 10; minute < 60; minute += 5) {
      lines.push(analysisTextLine(
        `boundary-${minute}`, `edge ${minute}`, `2026-08-11T12:${String(minute).padStart(2, '0')}:00.000Z`,
      ));
    }
    await writeFile(boundary, `${lines.join('\n')}\n`, 'utf8');
    const active = path.join(project, 'session-active.jsonl');
    await writeFile(active, `${analysisTextLine('active', 'recent', '2026-09-10T12:00:00.000Z')}\n`, 'utf8');

    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { windowDays: 30 });
    assert.equal(cold.index.analysisCutoffMs, Date.parse('2026-08-11T12:05:00.000Z'));

    // Moving the exact cutoff between admitted-event frontiers requires no
    // body read. Equality still admits the event; one millisecond later it
    // expires immediately rather than lingering until the next whole hour.
    let previous = cold;
    for (const [time, expectedReads, expectedCount] of [
      ['12:09:59.999', 0, 11],
      ['12:10:00.000', 0, 11],
      ['12:10:00.001', 1, 10],
      ['12:10:30.000', 0, 10],
      ['12:15:00.001', 1, 9],
    ] as const) {
      now = Date.parse(`2026-09-10T${time}Z`);
      const warm = await updateClaudeUsageIndex(previous.index, root, { windowDays: 30 });
      const full = await ClaudeDataLoader.loadUsageRecords(root, {
        analyzeContent: true,
        windowDays: 30,
      });
      assert.equal(warm.diagnostics.bodyReads, expectedReads);
      assert.equal(warm.index.analysisCutoffMs, now - 30 * 24 * 60 * 60 * 1000);
      assert.equal(
        warm.contentAnalysis?.categories.find((slice) => slice.key === 'assistantText')?.count,
        expectedCount,
      );
      assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
      previous = warm;
    }

    // Once all boundary events are outside the exact window, metadata alone
    // expires the entire contribution; the full loader still agrees.
    now = Date.parse('2026-09-10T13:00:00.000Z');
    const stepped = await updateClaudeUsageIndex(previous.index, root, { windowDays: 30 });
    const steppedFull = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.equal(stepped.index.analysisCutoffMs, Date.parse('2026-08-11T13:00:00.000Z'));
    assert.equal(stepped.diagnostics.bodyReads, 0);
    assert.deepEqual(stepped.contentAnalysis, steppedFull.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('the window drifting past an old event keeps the refresh incremental', async (t) => {
  const previousNow = Date.now;
  let now = Date.parse('2026-09-10T12:00:00.000Z');
  Date.now = () => now;
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-window-drift-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-window-drift');
  await mkdir(project, { recursive: true });
  const files: string[] = [];
  try {
    // One file holds an event that is about to fall out of the window, the rest
    // are an established corpus that nothing touches.
    for (let index = 0; index < 32; index += 1) {
      const file = path.join(project, `session-${String(index).padStart(3, '0')}.jsonl`);
      files.push(file);
      await writeFile(file, `${analysisTextLine(
        `drift-seed-${index}`,
        `seed ${index}`,
        new Date(Date.parse('2026-09-10T00:00:00.000Z') + index * 1_000).toISOString(),
      )}
`, 'utf8');
    }
    // Only this file holds an event old enough to leave the window when the
    // clock moves below; every other file stays entirely inside it.
    await appendFile(files[3], `${analysisTextLine(
      'drift-expiring', 'about to expire', '2026-09-09T13:00:00.000Z',
    )}
`, 'utf8');

    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { windowDays: 1 });
    assert.equal(cold.diagnostics.bodyReads, 32);

    // The clock moves past the oldest event of files[3]: it now needs a body
    // read to recompute its aggregate ('cutoff'), while another session simply
    // appends. Before this path existed, that pair forced every body to be
    // re-read — the ordinary case on a long history, where the window is always
    // drifting past something.
    now = Date.parse('2026-09-10T14:00:00.000Z');
    await appendFile(files[20], `${analysisTextLine(
      'drift-tail', 'tail', '2026-09-10T13:55:00.000Z',
    )}
`, 'utf8');

    const warm = await updateClaudeUsageIndex(cold.index, root, { windowDays: 1 });
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 1,
    });

    if (warm.diagnostics.changed.move > 0) {
      t.skip('the filesystem reused a file identity, so this refresh is a move, not an addition');
      return;
    }

    assert.ok(
      warm.diagnostics.bodyReads < 32,
      `window drift re-read the whole corpus: ${warm.diagnostics.bodyReads} bodies`,
    );
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('a file already outside the window keeps its empty contribution as the window drifts', async () => {
  const previousNow = Date.now;
  let now = Date.parse('2026-09-10T12:00:00.000Z');
  Date.now = () => now;
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-window-expired-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-window-expired');
  await mkdir(project, { recursive: true });
  try {
    // Every event of this file is older than the window: its analysis
    // contribution is empty from the first refresh on.
    const expired = path.join(project, 'session-expired.jsonl');
    await writeFile(expired, `${analysisTextLine(
      'expired-seed', 'long gone', '2026-08-01T08:00:00.000Z',
    )}
`, 'utf8');
    const active = path.join(project, 'session-active.jsonl');
    await writeFile(active, `${analysisTextLine(
      'active-seed', 'recent', '2026-09-10T11:00:00.000Z',
    )}
`, 'utf8');

    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { windowDays: 30 });
    const expiredOf = (index: typeof cold.index) =>
      [...index.files.values()].find((file) => file.path === expired);
    const coldExpired = expiredOf(cold.index);
    assert.ok(coldExpired?.analysis);

    // The window moves on by a minute on every refresh while another session
    // appends. The expired file stays empty; handing it fresh collections each
    // time made it read as a changed payload and kept the append fast path off
    // for good on any history older than the window.
    let previous = cold;
    for (let step = 1; step <= 3; step += 1) {
      now += 60_000;
      await appendFile(active, `${analysisTextLine(
        `active-tail-${step}`, `tail ${step}`, new Date(now - 1_000).toISOString(),
      )}
`, 'utf8');
      const warm = await updateClaudeUsageIndex(previous.index, root, { windowDays: 30 });
      const full = await ClaudeDataLoader.loadUsageRecords(root, {
        analyzeContent: true,
        windowDays: 30,
      });
      assert.equal(warm.diagnostics.bodyReads, 1);
      assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
      const warmExpired = expiredOf(warm.index);
      assert.ok(warmExpired?.analysis);
      assert.equal(warmExpired.analysis.seenUuids, coldExpired.analysis.seenUuids);
      assert.equal(warmExpired.analysis.cat, coldExpired.analysis.cat);
      previous = warm;
    }
  } finally {
    Date.now = previousNow;
  }
});

test('a file that is appended to while losing an event to the window stays incremental', async (t) => {
  const previousNow = Date.now;
  let now = Date.parse('2026-09-10T12:00:00.000Z');
  Date.now = () => now;
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-window-append-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-window-append');
  await mkdir(project, { recursive: true });
  const files: string[] = [];
  try {
    for (let index = 0; index < 8; index += 1) {
      const file = path.join(project, `session-${String(index).padStart(3, '0')}.jsonl`);
      files.push(file);
      await writeFile(file, `${analysisTextLine(
        `window-append-seed-${index}`,
        `seed ${index}`,
        new Date(Date.parse('2026-09-10T00:00:00.000Z') + index * 1_000).toISOString(),
      )}
`, 'utf8');
    }
    // This file alone holds an event old enough to leave the window below.
    await appendFile(files[2], `${analysisTextLine(
      'window-append-expiring', 'about to expire', '2026-09-09T13:00:00.000Z',
    )}
`, 'utf8');

    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { windowDays: 1 });
    assert.equal(cold.diagnostics.bodyReads, 8);

    // The same file is appended to in the refresh where its oldest event leaves
    // the window. Its stored aggregate still counts the expired event, so the
    // tail cannot simply be added to it and the file is re-read in full — but
    // the body only grew, and re-reading one file is no reason to re-read all eight.
    now = Date.parse('2026-09-10T14:00:00.000Z');
    await appendFile(files[2], `${analysisTextLine(
      'window-append-tail', 'tail', '2026-09-10T13:55:00.000Z',
    )}
`, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root, { windowDays: 1 });
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 1,
    });
    assert.ok(
      warm.diagnostics.bodyReads < 8,
      `an appended file losing an event re-read the whole corpus: ${warm.diagnostics.bodyReads} bodies, ` +
      `changed=${JSON.stringify(warm.diagnostics.changed)}`,
    );
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('mixed window rebuild and append give a new UUID to the earliest file', async () => {
  const previousNow = Date.now;
  let now = Date.parse('2026-09-10T12:00:00.000Z');
  Date.now = () => now;
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-mixed-window-owner-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-mixed-window-owner');
  await mkdir(project, { recursive: true });
  try {
    const earlier = path.join(project, 'earlier.jsonl');
    const later = path.join(project, 'later.jsonl');
    await writeFile(earlier, `${analysisTextLine(
      'mixed-earlier-seed', 'early seed', '2026-09-10T00:00:00.000Z',
    )}\n`, 'utf8');
    await writeFile(later, [
      analysisTextLine('mixed-later-seed', 'later seed', '2026-09-10T00:01:00.000Z'),
      analysisTextLine('mixed-expiring', 'expires', '2026-09-09T13:00:00.000Z'),
    ].join('\n') + '\n', 'utf8');
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { windowDays: 1 });

    now = Date.parse('2026-09-10T14:00:00.000Z');
    await appendFile(earlier, `${analysisTextLine(
      'mixed-shared-uuid', 'earlier owner', '2026-09-10T13:55:00.000Z',
    )}\n`, 'utf8');
    await appendFile(later, `${analysisTextLine(
      'mixed-shared-uuid', 'later should not own', '2026-09-10T13:56:00.000Z',
    )}\n`, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root, { windowDays: 1 });
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 1,
    });
    assert.equal(warm.diagnostics.bodyReads, 2);
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('same-file expiry plus an earlier UUID preemption falls back to ordered analysis', async () => {
  const previousNow = Date.now;
  let now = Date.parse('2026-09-10T12:00:00.000Z');
  Date.now = () => now;
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-same-file-uuid-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-same-file-uuid');
  await mkdir(project, { recursive: true });
  try {
    const earlier = path.join(project, 'earlier.jsonl');
    const later = path.join(project, 'later.jsonl');
    await writeFile(earlier, [
      analysisTextLine('earlier-seed', 'early seed', '2026-09-10T00:00:00.000Z'),
      analysisTextLine('earlier-expiring', 'expires', '2026-09-09T13:00:00.000Z'),
    ].join('\n') + '\n', 'utf8');
    await writeFile(later, `${analysisTextLine(
      'shared-window-uuid', 'later owner', '2026-09-10T00:01:00.000Z',
    )}\n`, 'utf8');
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { windowDays: 1 });

    now = Date.parse('2026-09-10T14:00:00.000Z');
    await appendFile(earlier, `${analysisTextLine(
      'shared-window-uuid', 'earlier owner', '2026-09-10T13:55:00.000Z',
    )}\n`, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root, { windowDays: 1 });
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 1,
    });
    assert.equal(warm.diagnostics.bodyReads, 3);
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('a new file carrying an already-owned UUID falls back to the full rebuild', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-new-file-owned-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-new-file-owned');
  await mkdir(project, { recursive: true });
  try {
    const established = path.join(project, 'session-established.jsonl');
    await writeFile(established, `${analysisTextLine(
      'shared-owned-uuid', 'established content', '2026-09-09T10:00:00.000Z',
    )}
`, 'utf8');
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);

    // Earlier by timestamp, so the full loader hands ownership to the new file.
    await writeFile(path.join(project, 'session-earlier.jsonl'), `${analysisTextLine(
      'shared-owned-uuid', 'a different body for the same uuid', '2026-09-09T09:00:00.000Z',
    )}
`, 'utf8');

    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('concurrent appends to several files stay incremental instead of forcing a full rebuild', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-multi-append-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-multi-append');
  await mkdir(project, { recursive: true });
  const files: string[] = [];
  try {
    for (let index = 0; index < 64; index += 1) {
      const file = path.join(project, `session-${String(index).padStart(3, '0')}.jsonl`);
      files.push(file);
      await writeFile(file, `${usageLine(`multi-append-${index}`, index + 1, 1, {
        timestamp: new Date(Date.parse('2026-09-09T00:00:00.000Z') + index * 1_000).toISOString(),
      })}
`, 'utf8');
    }
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);
    assert.equal(cold.diagnostics.bodyReads, 64);

    // Three sessions writing at once is the ordinary case for a machine running
    // several agents, not an edge case.
    const appended = [files[10], files[30], files[63]];
    let offset = 0;
    let appendedBytes = 0;
    for (const file of appended) {
      offset += 1;
      const tail = `${usageLine(`multi-append-tail-${offset}`, 9, 3, {
        timestamp: new Date(Date.parse('2026-09-09T00:10:00.000Z') + offset * 1_000).toISOString(),
      })}
`;
      appendedBytes += Buffer.byteLength(tail);
      await appendFile(file, tail, 'utf8');
    }

    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.equal(warm.diagnostics.bodyReads, appended.length);
    assert.equal(warm.diagnostics.bytesRead, appendedBytes);
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('a 645-session corpus reads only seven live tails and one new session', async (t) => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-many-sessions-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-many-sessions');
  await mkdir(project, { recursive: true });
  const files: string[] = [];
  try {
    const start = Date.parse('2026-09-09T00:00:00.000Z');
    for (let index = 0; index < 645; index += 1) {
      const file = path.join(project, `session-${String(index).padStart(3, '0')}.jsonl`);
      files.push(file);
      await writeFile(file, `${usageLine(`many-seed-${index}`, 10, 1, {
        timestamp: new Date(start + index * 1_000).toISOString(),
      })}\n`, 'utf8');
    }
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);
    assert.equal(cold.diagnostics.bodyReads, 645);

    let expectedBytesRead = 0;
    for (const [offset, index] of [7, 91, 183, 275, 367, 459, 644].entries()) {
      const tail = `${usageLine(`many-tail-${index}`, 20, 2, {
        timestamp: new Date(start + (1_800 + offset) * 1_000).toISOString(),
      })}\n`;
      expectedBytesRead += Buffer.byteLength(tail);
      await appendFile(files[index], tail, 'utf8');
    }
    const newFile = `${usageLine('many-new', 30, 3, {
      timestamp: '2026-09-09T00:31:00.000Z',
    })}\n`;
    // A new file is read once to establish canonical source order and once to
    // parse its body. Both reads remain bounded to the new file, never history.
    expectedBytesRead += 2 * Buffer.byteLength(newFile);
    await writeFile(path.join(project, 'session-new.jsonl'), newFile, 'utf8');

    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
    await assertMatchesFull(root, warm.records);
    // Some filesystems reuse a removed file identity, legitimately turning a
    // new session into a move/rebuild. Correctness still holds; only the
    // bounded-read assertion becomes inapplicable.
    if (warm.diagnostics.changed.move > 0) {
      t.skip('the filesystem reused a file identity, so this refresh is a move');
      return;
    }
    assert.equal(warm.diagnostics.filesDiscovered, 646);
    assert.equal(warm.diagnostics.bodyReads, 8);
    assert.equal(warm.diagnostics.linesParsed, 8);
    assert.equal(warm.diagnostics.bytesRead, expectedBytesRead);
  } finally {
    Date.now = previousNow;
  }
});

test('default content analysis does not revisit historical file contributions after a small append', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-scale-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-scale');
  await mkdir(project, { recursive: true });
  const files: string[] = [];
  try {
    for (let index = 0; index < 256; index += 1) {
      const file = path.join(project, `session-${String(index).padStart(3, '0')}.jsonl`);
      files.push(file);
      await writeFile(file, `${usageLine(`content-scale-${index}`, index + 1, 1, {
        timestamp: new Date(Date.parse('2026-09-09T00:00:00.000Z') + index * 1_000).toISOString(),
      })}\n`, 'utf8');
    }
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);
    assert.equal(cold.diagnostics.bodyReads, 256);

    let historicalContributionReads = 0;
    let historicalOrderReads = 0;
    for (const file of cold.index.files.values()) {
      if (file.path === files[files.length - 1] || !file.analysis) continue;
      const categories = file.analysis.cat;
      const firstTimestampMs = file.firstTimestampMs;
      Object.defineProperty(file.analysis, 'cat', {
        configurable: true,
        get: () => {
          historicalContributionReads += 1;
          return categories;
        },
      });
      Object.defineProperty(file, 'firstTimestampMs', {
        configurable: true,
        get: () => {
          historicalOrderReads += 1;
          return firstTimestampMs;
        },
      });
    }

    const tail = `${usageLine('content-scale-tail', 9, 3, {
      timestamp: '2026-09-09T00:10:00.000Z',
    })}\n`;
    await appendFile(files[files.length - 1], tail, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.equal(warm.diagnostics.bodyReads, 1);
    assert.equal(warm.diagnostics.bytesRead, Buffer.byteLength(tail));
    assert.equal(historicalContributionReads, 0);
    assert.equal(historicalOrderReads, 0);
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('content analysis expires a completed boundary file after configured-zone midnight without source reads', async () => {
  const previousNow = Date.now;
  const previousTimeZone = I18n.getTimezone();
  let now = Date.parse('2026-09-10T15:59:30.000Z');
  Date.now = () => now;
  I18n.setTimezone('Asia/Hong_Kong');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-expiry-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-expiry');
  await mkdir(project, { recursive: true });
  try {
    await writeFile(
      path.join(project, 'boundary.jsonl'),
      `${usageLine('content-boundary', 40, 4, { timestamp: '2026-08-11T16:00:00.000Z' })}\n`,
      'utf8',
    );
    await writeFile(
      path.join(project, 'active.jsonl'),
      `${usageLine('content-active', 20, 2, { timestamp: '2026-09-10T15:00:00.000Z' })}\n`,
      'utf8',
    );
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.equal(
      cold.contentAnalysis?.categories.find((slice) => slice.key === 'assistantText')?.count,
      2,
    );

    now = Date.parse('2026-09-10T16:00:30.000Z');
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });

    assert.equal(warm.diagnostics.bodyReads, 0);
    assert.deepEqual(warm.diagnostics.changed, {
      append: 0,
      rebuild: 0,
      move: 0,
      delete: 0,
    });
    assert.ok(warm.index.analysisCutoffMs > cold.index.analysisCutoffMs);
    assert.equal(
      warm.contentAnalysis?.categories.find((slice) => slice.key === 'assistantText')?.count,
      1,
    );
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
    I18n.setTimezone(previousTimeZone);
  }
});

test('completed malformed content lines do not poison unchanged cutoff rebases', async () => {
  const previousNow = Date.now;
  const previousTimeZone = I18n.getTimezone();
  let now = Date.parse('2026-09-10T15:59:30.000Z');
  Date.now = () => now;
  I18n.setTimezone('Asia/Hong_Kong');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-malformed-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-malformed');
  await mkdir(project, { recursive: true });
  try {
    const file = path.join(project, 'malformed.jsonl');
    await writeFile(file, [
      usageLine('content-malformed-active', 20, 2, {
        timestamp: '2026-09-10T15:00:00.000Z',
      }),
      '{malformed-json',
      '',
    ].join('\n'), 'utf8');
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);

    now = Date.parse('2026-09-10T16:00:30.000Z');
    const warm = await updateClaudeUsageIndex(cold.index, root);

    assert.equal(warm.diagnostics.bodyReads, 0);
    assert.equal(warm.diagnostics.changed.rebuild, 0);
    assert.deepEqual(warm.contentAnalysis, cold.contentAnalysis);

    const unchanged = await updateClaudeUsageIndex(warm.index, root);
    assert.equal(unchanged.diagnostics.bodyReads, 0);
    assert.deepEqual(unchanged.contentAnalysis, cold.contentAnalysis);
  } finally {
    Date.now = previousNow;
    I18n.setTimezone(previousTimeZone);
  }
});

test('cross-file content UUID clones keep the legacy first-owner deduplication', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  try {
    const { root, first, second } = await fixture();
    const cloned = JSON.stringify({
      type: 'assistant',
      uuid: 'cross-file-content-clone',
      timestamp: '2026-08-21T08:04:00.000Z',
      message: { role: 'assistant', content: [{ type: 'text', text: 'count this once' }] },
    });
    await appendFile(first, `${cloned}\n`, 'utf8');
    await appendFile(second, `${cloned}\n`, 'utf8');

    const incremental = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
    });
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.deepEqual(incremental.contentAnalysis, full.contentAnalysis);

    await unlink(first);
    const fallback = await updateClaudeUsageIndex(incremental.index, root, {
      analyzeContent: true,
    });
    const fallbackFull = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });
    assert.equal(fallback.diagnostics.bodyReads, 1, 'only the surviving twin is re-read');
    assert.deepEqual(fallback.contentAnalysis, fallbackFull.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('content analysis ages out records later on the same configured-zone day', async () => {
  const previousNow = Date.now;
  const previousTimeZone = I18n.getTimezone();
  let now = Date.parse('2026-09-10T12:00:00.000Z');
  Date.now = () => now;
  I18n.setTimezone('UTC');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-same-day-expiry-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-same-day-expiry');
  await mkdir(project, { recursive: true });
  try {
    await writeFile(
      path.join(project, 'boundary.jsonl'),
      `${usageLine('same-day-boundary', 40, 4, { timestamp: '2026-08-11T12:00:30.000Z' })}\n`,
      'utf8',
    );
    await writeFile(
      path.join(project, 'active.jsonl'),
      `${usageLine('same-day-active', 20, 2, { timestamp: '2026-09-10T11:00:00.000Z' })}\n`,
      'utf8',
    );
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.equal(
      cold.contentAnalysis?.categories.find((slice) => slice.key === 'assistantText')?.count,
      2,
    );

    now = Date.parse('2026-09-10T12:01:00.000Z');
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });

    assert.equal(warm.diagnostics.bodyReads, 0);
    assert.equal(
      warm.contentAnalysis?.categories.find((slice) => slice.key === 'assistantText')?.count,
      1,
    );
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
    I18n.setTimezone(previousTimeZone);
  }
});

test('a new transcript does not re-tag the files discovered after it', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-discovery-rank-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-discovery-rank');
  await mkdir(project, { recursive: true });
  try {
    const established: string[] = [];
    for (let index = 0; index < 12; index += 1) {
      const file = path.join(project, `session-${String(index).padStart(2, '0')}.jsonl`);
      established.push(file);
      const minute = String(index).padStart(2, '0');
      await writeFile(file, [
        usageLine(`rank-${index}-a`, 10 + index, 2, { timestamp: `2026-09-10T08:${minute}:00.000Z` }),
        usageLine(`rank-${index}-b`, 20 + index, 3, { timestamp: `2026-09-10T09:${minute}:00.000Z` }),
        analysisTextLine(`rank-uuid-${index}`, `text ${index}`, `2026-09-10T09:${minute}:30.000Z`),
        '',
      ].join('\n'), 'utf8');
    }
    // The new transcript lands in the middle of discovery order and ties with
    // the file it pushes right: same first timestamp and the same message, so
    // only discovery order decides which copy is counted.
    const inserted = path.join(project, 'session-04-inserted.jsonl');
    await writeFile(inserted, [
      usageLine('rank-4-a', 14, 2, { timestamp: '2026-09-10T08:04:00.000Z' }),
      usageLine('rank-inserted', 7, 1, { timestamp: '2026-09-10T10:00:00.000Z' }),
      '',
    ].join('\n'), 'utf8');

    const coldManifest = await manifestInOrder(established);
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { manifest: coldManifest });

    const withInserted = [...established.slice(0, 4), inserted, ...established.slice(4)];
    const warmManifest = await manifestInOrder(withInserted);
    const warm = await updateClaudeUsageIndex(cold.index, root, { manifest: warmManifest });
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      manifest: warmManifest,
    });

    assert.equal(warm.diagnostics.bodyReads, 1);
    // Re-tagging the eight later files removed and re-added all 16 of their
    // records (32+ mutations); now only the new file's own records move.
    assert.ok(
      warm.diagnostics.aggregateMutations <= 4,
      `later files were re-tagged: ${warm.diagnostics.aggregateMutations} mutations`,
    );
    // The tie is real: the full loader counts the shared message for the new
    // file, which comes first in discovery order.
    const sharedOwners = full.records
      .filter((record) => record.message.id === 'message-rank-4-a')
      .map((record) => record._sessionId);
    assert.deepEqual(sharedOwners, ['session-04-inserted']);
    assert.deepEqual(normalized(warm.records), normalized(full.records));
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);

    // Known files changing their relative order falls back to manifest
    // positions and still matches the full loader.
    const reordered = [...withInserted];
    [reordered[1], reordered[2]] = [reordered[2], reordered[1]];
    const reorderedManifest = await manifestInOrder(reordered);
    const swapped = await updateClaudeUsageIndex(warm.index, root, { manifest: reorderedManifest });
    const swappedFull = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      manifest: reorderedManifest,
    });
    assert.deepEqual(normalized(swapped.records), normalized(swappedFull.records));
    assert.deepEqual(swapped.contentAnalysis, swappedFull.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('a newly discovered earlier file takes global content UUID ownership', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-new-owner-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-new-owner');
  await mkdir(project, { recursive: true });
  try {
    await writeFile(
      path.join(project, 'later.jsonl'),
      `${analysisTextLine('shared-new-owner', 'later owner', '2026-09-10T10:00:00.000Z')}\n`,
      'utf8',
    );
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);

    await writeFile(
      path.join(project, 'earlier.jsonl'),
      `${analysisTextLine('shared-new-owner', 'earlier owner has different content', '2026-09-10T09:00:00.000Z')}\n`,
      'utf8',
    );
    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('rebuilding an earlier file can preempt a later content UUID owner', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-rebuild-owner-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-rebuild-owner');
  await mkdir(project, { recursive: true });
  const earlier = path.join(project, 'earlier.jsonl');
  try {
    await writeFile(
      earlier,
      `${analysisTextLine('early-original', 'original early content', '2026-09-10T09:00:00.000Z')}\n`,
      'utf8',
    );
    await writeFile(
      path.join(project, 'later.jsonl'),
      `${analysisTextLine('shared-rebuild-owner', 'later owner', '2026-09-10T10:00:00.000Z')}\n`,
      'utf8',
    );
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);

    await writeFile(
      earlier,
      `${analysisTextLine('shared-rebuild-owner', 'rebuilt earlier owner has different content', '2026-09-10T09:00:00.000Z')}\n`,
      'utf8',
    );
    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('concurrent appends resolve new content UUID owners in full-scan file order', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-concurrent-owner-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-concurrent-owner');
  await mkdir(project, { recursive: true });
  const discoveredFirstButLater = path.join(project, 'a-later.jsonl');
  const discoveredLaterButEarlier = path.join(project, 'z-earlier.jsonl');
  try {
    await writeFile(
      discoveredFirstButLater,
      `${analysisTextLine('late-seed', 'late seed', '2026-09-10T10:00:00.000Z')}\n`,
      'utf8',
    );
    await writeFile(
      discoveredLaterButEarlier,
      `${analysisTextLine('early-seed', 'early seed', '2026-09-10T09:00:00.000Z')}\n`,
      'utf8',
    );
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);

    await Promise.all([
      appendFile(
        discoveredFirstButLater,
        `${analysisTextLine('shared-concurrent-owner', 'discovery-order owner', '2026-09-10T10:01:00.000Z')}\n`,
        'utf8',
      ),
      appendFile(
        discoveredLaterButEarlier,
        `${analysisTextLine('shared-concurrent-owner', 'full-scan-order owner has different content', '2026-09-10T09:01:00.000Z')}\n`,
        'utf8',
      ),
    ]);
    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('an earlier-file append falls back when its UUID preempts a later owner', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-append-owner-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-append-owner');
  await mkdir(project, { recursive: true });
  const earlier = path.join(project, 'earlier.jsonl');
  try {
    await writeFile(
      earlier,
      `${analysisTextLine('append-owner-seed', 'early seed', '2026-09-10T09:00:00.000Z')}\n`,
      'utf8',
    );
    await writeFile(
      path.join(project, 'later.jsonl'),
      `${analysisTextLine('shared-append-owner', 'later owner', '2026-09-10T10:00:00.000Z')}\n`,
      'utf8',
    );
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);

    await appendFile(
      earlier,
      `${analysisTextLine('shared-append-owner', 'appended earlier owner has different content', '2026-09-10T09:01:00.000Z')}\n`,
      'utf8',
    );
    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.equal(warm.diagnostics.bodyReads, 3);
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('an append that gives a zero-timestamp file its first timestamp reorders prompt samples', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-first-timestamp-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-first-timestamp');
  await mkdir(project, { recursive: true });
  const undated = path.join(project, 'a-undated.jsonl');
  try {
    await writeFile(
      undated,
      `${analysisTextLine('undated-prompt', 'undated original prompt', undefined, 'user')}\n`,
      'utf8',
    );
    await writeFile(
      path.join(project, 'b-dated.jsonl'),
      `${analysisTextLine('dated-prompt', 'dated prompt', '2026-09-10T09:00:00.000Z', 'user')}\n`,
      'utf8',
    );
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);

    await appendFile(
      undated,
      `${analysisTextLine('newly-dated-prompt', 'newly dated prompt', '2026-09-10T10:00:00.000Z', 'user')}\n`,
      'utf8',
    );
    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
    assert.deepEqual(
      warm.contentAnalysis?.recentPrompts.map((prompt) => prompt.text),
      ['dated prompt', 'undated original prompt', 'newly dated prompt'],
    );
  } finally {
    Date.now = previousNow;
  }
});

test('a timestamp beyond a 1 MiB timestamp-less prefix retains legacy discovery order', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-large-prefix-order-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-large-prefix-order');
  await mkdir(project, { recursive: true });
  try {
    const largePrefix = `${JSON.stringify({ payload: 'x'.repeat(1024 * 1024 + 32) })}\n`;
    await writeFile(path.join(project, 'discovered-first.jsonl'), [
      largePrefix.trimEnd(),
      analysisTextLine(
        'large-prefix-prompt',
        'prompt from timestamp-limited file',
        '2026-09-10T11:00:00.000Z',
        'user',
      ),
      '',
    ].join('\n'), 'utf8');
    await writeFile(path.join(project, 'discovered-second.jsonl'), `${analysisTextLine(
      'ordinary-prompt',
      'prompt from ordinary file',
      '2026-09-10T10:00:00.000Z',
      'user',
    )}\n`, 'utf8');

    const incremental = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.deepEqual(incremental.contentAnalysis, full.contentAnalysis);
    assert.deepEqual(
      incremental.contentAnalysis?.recentPrompts.map((prompt) => prompt.text),
      ['prompt from timestamp-limited file', 'prompt from ordinary file'],
    );
  } finally {
    Date.now = previousNow;
  }
});

test('changed discoveryIndex ties rebuild canonical content ownership and order', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-discovery-tie-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-discovery-tie');
  await mkdir(project, { recursive: true });
  const first = path.join(project, 'first.jsonl');
  const second = path.join(project, 'second.jsonl');
  try {
    await writeFile(first, `${analysisTextLine(
      'discovery-tie-owner',
      'first discovery owner',
      '2026-09-10T09:00:00.000Z',
    )}\n`, 'utf8');
    await writeFile(second, `${analysisTextLine(
      'discovery-tie-owner',
      'second discovery owner with different content',
      '2026-09-10T09:00:00.000Z',
    )}\n`, 'utf8');
    const coldManifest = await manifestInOrder([first, second]);
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      manifest: coldManifest,
    });

    const swappedManifest = await manifestInOrder([second, first]);
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      manifest: swappedManifest,
    });
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      manifest: swappedManifest,
    });

    assert.equal(warm.diagnostics.bodyReads, 2);
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

for (const scenario of [
  { name: 'rewrite plus insertion cannot hide a tied ownership reorder', mutation: 'rewrite',
    tied: true, swapped: true, reads: 4 },
  { name: 'safe insertion beside a rewrite stays bounded', mutation: 'rewrite',
    tied: true, swapped: false, reads: 2 },
  { name: 'discovery reorder with distinct timestamps stays bounded', mutation: 'rewrite',
    tied: false, swapped: true, reads: 2 },
  { name: 'deletion and insertion preserve surviving canonical order', mutation: 'delete',
    tied: false, swapped: true, reads: 1 },
  { name: 'reused deletion identity conservatively replays surviving files', mutation: 'delete',
    tied: false, swapped: true, reads: 3, reuseIdentity: true },
  { name: 'deletion and insertion cannot hide a tied ownership reorder', mutation: 'delete',
    tied: true, swapped: true, reads: 3 },
  { name: 'concurrent appends cannot hide a tied ownership reorder', mutation: 'append',
    tied: true, swapped: true, reads: 3 },
] as const) {
  test(`canonical source order: ${scenario.name}`, async () => {
    const previousNow = Date.now;
    Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
    try {
      const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-surviving-order-'));
      roots.push(root);
      const project = path.join(root, 'projects', '-fixture');
      await mkdir(project, { recursive: true });
      const [a, b, c, d] = ['a', 'b', 'c', 'd'].map((name) => path.join(project, `${name}.jsonl`));
      const timestamp = (hour: string) => `2026-09-10T${hour}:00:00.000Z`;
      await writeFile(a, analysisTextLine('A', 'aaa', timestamp('08')) + '\n');
      await writeFile(b, analysisTextLine('X', 'B'.repeat(40), timestamp('09')) + '\n');
      await writeFile(c, analysisTextLine('X', 'C'.repeat(400),
        timestamp(scenario.tied ? '09' : '10')) + '\n');
      const coldManifest = await manifestInOrder([a, b, c]);
      const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
        manifest: coldManifest,
      });
      const coldFull = await ClaudeDataLoader.loadUsageRecords(root, { manifest: coldManifest });
      assert.deepEqual(cold.contentAnalysis, coldFull.contentAnalysis);
      const priorFiles = structuredClone(cold.index.files);
      const priorAnalysis = structuredClone(cold.contentAnalysis);
      const priorRecords = normalized(cold.records);
      deepFreeze(cold.index);
      deepFreeze(cold.contentAnalysis);

      if (scenario.mutation === 'append') {
        await appendFile(b, analysisTextLine('B-tail', 'appended B', timestamp('11')) + '\n');
        await appendFile(c, analysisTextLine('C-tail', 'appended C', timestamp('11')) + '\n');
      } else {
        // Create D while A still exists: otherwise Linux may recycle A's inode
        // and accidentally turn the independent-insertion control into a move.
        await writeFile(d, analysisTextLine('D', 'ddd', timestamp('10')) + '\n');
        if (scenario.mutation === 'delete') await unlink(a);
        else await writeFile(a, analysisTextLine('A', 'rewritten longer text', timestamp('08')) + '\n');
      }
      // Exercise discovery order explicitly, independent of filesystem enumeration.
      // Different timestamps still take precedence over a B/C discovery swap.
      const ordered = scenario.swapped ? [c, b] : [b, c];
      if (scenario.mutation !== 'delete') ordered.unshift(a);
      if (scenario.mutation !== 'append') {
        if (scenario.swapped) ordered.push(d);
        else ordered.splice(1, 0, d);
      }
      let manifest = await manifestInOrder(ordered);
      if ('reuseIdentity' in scenario && scenario.reuseIdentity) {
        // Exercise inode reuse explicitly on every filesystem, not by chance.
        const oldIdentity = coldManifest.entries.get(a)!;
        const inserted = manifest.entries.get(d)!;
        const entries = new Map(manifest.entries);
        entries.set(d, { ...inserted, dev: oldIdentity.dev, ino: oldIdentity.ino });
        manifest = { ...manifest, entries };
      }
      const warm = await updateClaudeUsageIndex(cold.index, root, { manifest });
      const full = await ClaudeDataLoader.loadUsageRecords(root, { manifest });
      assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
      assert.deepEqual(normalized(warm.records), normalized(full.records));
      assert.equal(warm.diagnostics.bodyReads, scenario.reads);
      assert.deepEqual([...warm.index.files.values()]
        .filter((file) => file.analysis?.seenUuids.has('X')).map((file) => file.path),
      [scenario.tied && scenario.swapped ? c : b]);

      const followUp = await updateClaudeUsageIndex(warm.index, root, { manifest });
      assert.equal(followUp.diagnostics.bodyReads, 0);
      assert.deepEqual(followUp.contentAnalysis, full.contentAnalysis);
      assert.deepEqual(normalized(followUp.records), normalized(full.records));
      assert.deepEqual(cold.index.files, priorFiles);
      assert.deepEqual(cold.contentAnalysis, priorAnalysis);
      assert.deepEqual(normalized(cold.records), priorRecords);
    } finally {
      Date.now = previousNow;
    }
  });
}

test('per-file skill retention preserves the full loader global skill cap semantics', async () => {
  const previousNow = Date.now;
  let now = Date.parse('2026-09-10T12:00:00.000Z');
  Date.now = () => now;
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-skill-cap-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-skill-cap');
  await mkdir(project, { recursive: true });
  try {
    await writeFile(
      path.join(project, 'first.jsonl'),
      `${skillInvocationLines('first', 5_000, '2026-08-11T12:00:30.000Z').join('\n')}\n`,
      'utf8',
    );
    await writeFile(
      path.join(project, 'second.jsonl'),
      `${skillInvocationLines('second', 1, '2026-09-10T10:00:00.000Z').join('\n')}\n`,
      'utf8',
    );

    const incremental = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.equal(incremental.contentAnalysis?.skillUses.length, 5_000);
    assert.equal(
      incremental.contentAnalysis?.frameworkOverhead?.components
        .find((component) => component.kind === 'skill-preamble')?.count,
      5_000,
    );
    assert.deepEqual(incremental.contentAnalysis, full.contentAnalysis);

    now = Date.parse('2026-09-10T12:01:00.000Z');
    const aged = await updateClaudeUsageIndex(incremental.index, root);
    const agedFull = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.equal(aged.diagnostics.bodyReads, 0);
    assert.deepEqual(aged.contentAnalysis?.skillUses.map((use) => use.name), ['second-skill-0']);
    assert.equal(
      aged.contentAnalysis?.frameworkOverhead?.components
        .find((component) => component.kind === 'skill-preamble')?.count,
      1,
    );
    assert.deepEqual(aged.contentAnalysis, agedFull.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('an earlier-file append displaces the exact global 5000th Skill and preamble', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-skill-displacement-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-skill-displacement');
  await mkdir(project, { recursive: true });
  const earlier = path.join(project, 'earlier.jsonl');
  try {
    await writeFile(
      earlier,
      `${skillInvocationLines('earlier-seed', 1, '2026-09-10T09:00:00.000Z').join('\n')}\n`,
      'utf8',
    );
    await writeFile(
      path.join(project, 'later.jsonl'),
      `${skillInvocationLines('later', 5_000, '2026-09-10T10:00:00.000Z').join('\n')}\n`,
      'utf8',
    );
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);
    assert.equal(cold.contentAnalysis?.skillUses[4_999]?.name, 'later-skill-4998');

    await appendFile(
      earlier,
      `${skillInvocationLines('earlier-tail', 1, '2026-09-10T09:01:00.000Z').join('\n')}\n`,
      'utf8',
    );
    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.equal(warm.diagnostics.bodyReads, 1);
    assert.equal(warm.contentAnalysis?.skillUses.length, 5_000);
    assert.equal(warm.contentAnalysis?.skillUses[4_999]?.name, 'later-skill-4997');
    assert.equal(
      warm.contentAnalysis?.frameworkOverhead?.components
        .find((component) => component.kind === 'skill-preamble')?.count,
      5_000,
    );
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('current context reads timestamps once and keeps the first tied main session in the workspace', () => {
  const index = createClaudeUsageIndex();
  const now = Date.now();
  let reads = 0;
  for (const [id, age, tokens] of [
    ['first', 2, 10], ['older', 3, 20], ['tie', 2, 30], ['agent', 1, 40], ['outside', 0, 50],
  ] as const) {
    index.latestContextBySession.set(id, {
      get timestamp() { reads++; return new Date(now - age).toISOString(); },
      _agentId: id === 'agent' ? 'child' : undefined,
      message: { usage: { input_tokens: tokens, output_tokens: 1 } },
    });
    if (id !== 'outside') index.sessionWorkspaceKeys.set(id, new Set(['path:/fixture']));
  }
  const { context } = claudeUsageDashboardSnapshot(index, { workspacePath: '/fixture' });
  assert.equal(context?.contextTokens, 10);
  assert.equal(reads, 3);
});

test('materialized dashboard rows match every legacy full-record aggregation', async () => {
  const { root } = await fixture();
  const loaded = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });
  const snapshot = claudeUsageDashboardSnapshot(loaded.index, {
    workspacePath: '/fixture/project-a',
    projectGroupingMode: 'git',
  });
  const records = loaded.records;

  assert.deepEqual(stableValue(snapshot.today), stableValue(ClaudeDataLoader.getTodayData(records)));
  assert.deepEqual(stableValue(snapshot.month), stableValue(ClaudeDataLoader.getThisMonthData(records)));
  assert.deepEqual(stableValue(snapshot.allTime), stableValue(ClaudeDataLoader.getAllTimeData(records)));
  assert.deepEqual(stableValue(snapshot.dailyForMonth), stableValue(ClaudeDataLoader.getDailyDataForMonth(records)));
  assert.deepEqual(stableValue(snapshot.monthlyForAllTime), stableValue(ClaudeDataLoader.getDailyDataForAllTime(records)));
  assert.deepEqual(stableValue(snapshot.hourlyForToday), stableValue(ClaudeDataLoader.getHourlyDataForToday(records)));
  assert.deepEqual(stableValue(snapshot.sessions), stableValue(ClaudeDataLoader.getSessionBreakdown(records)));
  assert.deepEqual(
    stableValue(snapshot.projects),
    stableValue(ClaudeDataLoader.getProjectBreakdown(records, undefined, 'git')),
  );
  assert.deepEqual(stableValue(snapshot.branches), stableValue(ClaudeDataLoader.getBranchBreakdown(records)));
  assert.deepEqual(stableValue(snapshot.workflows), stableValue(ClaudeDataLoader.getWorkflowBreakdown(records)));
  assert.deepEqual(stableValue(snapshot.costliestMessages), stableValue(ClaudeDataLoader.getCostliestMessages(records)));
  assert.deepEqual(
    stableValue(snapshot.workspaceToday),
    stableValue(ClaudeDataLoader.getTodayData(ClaudeDataLoader.filterByWorkspace(records, '/fixture/project-a'))),
  );
  assert.deepEqual(
    stableValue(snapshot.session),
    stableValue(ClaudeDataLoader.getCurrentSessionData(records, '/fixture/project-a')),
  );
  assert.deepEqual(
    stableValue(snapshot.context),
    stableValue(ClaudeDataLoader.getCurrentContextInfo(records, '/fixture/project-a')),
  );
});

test('the dashboard middle scope is a rolling 30-day window across month boundaries', async () => {
  const previousTimeZone = I18n.getTimezone();
  I18n.setTimezone('UTC');
  try {
    const { root, first } = await fixture();
    await appendFile(first, [
      usageLine('rolling-boundary', 30, 12, {
        timestamp: '2026-08-04T09:00:00.000Z',
      }),
      usageLine('rolling-outside', 40, 16, {
        timestamp: '2026-08-03T09:00:00.000Z',
      }),
      '',
    ].join('\n'), 'utf8');
    const loaded = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: false,
    });
    const snapshot = claudeUsageDashboardSnapshot(loaded.index, {
      now: new Date('2026-09-02T12:00:00.000Z'),
    });

    assert.equal(snapshot.month.messageCount, 0);
    assert.equal(snapshot.last30Days.messageCount, 1);
    assert.equal(snapshot.last30Days.totalInputTokens, 60);
    assert.equal(snapshot.last30Days.totalOutputTokens, 24);
    assert.deepEqual(
      snapshot.dailyForLast30Days.map((row) => row.date),
      ['2026-08-21', '2026-08-04'],
    );
  } finally {
    I18n.setTimezone(previousTimeZone);
  }
});

test('Today and rolling 30 days share the configured local-day map across DST', async () => {
  const previousTimeZone = I18n.getTimezone();
  I18n.setTimezone('America/Los_Angeles');
  try {
    const { root, first, second } = await fixture();
    await writeFile(first, [
      usageLine('dst-today', 10, 1, { timestamp: '2026-11-02T08:30:00.000Z' }),
      usageLine('dst-transition-day', 20, 2, { timestamp: '2026-11-01T07:30:00.000Z' }),
      usageLine('rolling-first-day', 30, 3, { timestamp: '2026-10-04T07:30:00.000Z' }),
      usageLine('rolling-outside', 40, 4, { timestamp: '2026-10-04T06:30:00.000Z' }),
      '',
    ].join('\n'), 'utf8');
    await unlink(second);

    const loaded = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: false,
    });
    const bodyReads = loaded.diagnostics.bodyReads;
    const snapshot = claudeUsageDashboardSnapshot(loaded.index, {
      now: new Date('2026-11-02T12:00:00.000Z'),
    });

    assert.deepEqual(
      snapshot.dailyForLast30Days.map((row) => row.date),
      ['2026-11-02', '2026-11-01', '2026-10-04'],
    );
    assert.equal(snapshot.today.totalInputTokens, 10);
    assert.equal(snapshot.last30Days.totalInputTokens, 60);
    assert.equal(snapshot.allTime.totalInputTokens, 100);
    assert.deepEqual(
      stableValue(snapshot.dailyForLast30Days.find((row) => row.date === '2026-11-02')?.data),
      stableValue(snapshot.today),
    );
    for (const field of [
      'messageCount',
      'totalInputTokens',
      'totalOutputTokens',
      'totalCacheCreationTokens',
      'totalCacheReadTokens',
      'totalCost',
    ] as const) {
      assert.ok(snapshot.today[field] <= snapshot.last30Days[field], `${field}: Today <= 30 days`);
      assert.ok(snapshot.last30Days[field] <= snapshot.allTime[field], `${field}: 30 days <= all time`);
    }
    assert.equal(loaded.diagnostics.bodyReads, bodyReads, 'snapshot materialization performs no extra reads');
  } finally {
    I18n.setTimezone(previousTimeZone);
  }
});

test('Claude project-day aggregates stay incremental and feed the 90-day matrix without body rereads', async () => {
  const previousTimeZone = I18n.getTimezone();
  const previousNow = Date.now;
  I18n.setTimezone('UTC');
  Date.now = () => Date.parse('2026-08-22T12:00:00.000Z');
  try {
    const { root, first } = await fixture();
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: false,
    });
    const initial = claudeUsageDashboardSnapshot(cold.index, {
      now: new Date('2026-08-21T12:00:00.000Z'),
    });
    assert.deepEqual(
      initial.projectUsageMatrix.points.map((point) => ({
        name: point.projectName,
        day: point.day,
        tokens: point.tokens,
      })),
      [
        { name: 'project-a', day: '2026-08-21', tokens: 19 },
        { name: 'project-b', day: '2026-08-21', tokens: 33 },
      ],
    );

    const unchanged = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: false,
    });
    const warmSnapshot = claudeUsageDashboardSnapshot(unchanged.index, {
      now: new Date('2026-08-21T12:00:00.000Z'),
    });
    assert.equal(unchanged.diagnostics.bodyReads, 0);
    assert.deepEqual(warmSnapshot.projectUsageMatrix, initial.projectUsageMatrix);

    await appendFile(first, `${usageLine('matrix-append', 7, 1, {
      timestamp: '2026-08-22T09:00:00.000Z',
    })}\n`, 'utf8');
    const appended = await updateClaudeUsageIndex(unchanged.index, root, {
      analyzeContent: false,
    });
    const appendedSnapshot = claudeUsageDashboardSnapshot(appended.index, {
      now: new Date('2026-08-22T12:00:00.000Z'),
    });
    assert.equal(appended.diagnostics.bodyReads, 1);
    assert.deepEqual(
      appendedSnapshot.projectUsageMatrix.points
        .filter((point) => point.projectName === 'project-a')
        .map((point) => ({ day: point.day, tokens: point.tokens })),
      [
        { day: '2026-08-21', tokens: 19 },
        { day: '2026-08-22', tokens: 13 },
      ],
    );
  } finally {
    Date.now = previousNow;
    I18n.setTimezone(previousTimeZone);
  }
});

test('advice window is opt-in and comes only from materialized day and session aggregates', async () => {
  const { root, first } = await fixture();
  await writeFile(
    path.join(path.dirname(first), 'session-old.jsonl'),
    `${usageLine('old-advice', 999, 99, { timestamp: '2026-06-01T08:00:00.000Z' })}\n`,
    'utf8',
  );
  const loaded = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });
  const ordinary = claudeUsageDashboardSnapshot(loaded.index, {
    now: new Date('2026-08-22T12:00:00.000Z'),
  });
  assert.equal(ordinary.adviceWindow, undefined);

  const candidate = claudeUsageDashboardSnapshot(loaded.index, {
    now: new Date('2026-08-22T12:00:00.000Z'),
    adviceWindowDays: 30,
  });
  assert.equal(candidate.adviceWindow?.aggregate.messageCount, 1);
  assert.equal(candidate.adviceWindow?.aggregate.totalInputTokens, 30);
  assert.equal(candidate.adviceWindow?.totalSessions, 2);
  assert.equal(candidate.adviceWindow?.longSessionCount, 0);
  assert.equal(candidate.adviceWindow?.largeContextSessionCount, 0);
  assert.equal(loaded.diagnostics.bodyReads, 3, 'snapshot materialization performs no extra reads');
});

test('configured timezone rebuckets Claude Today and hours from the in-memory index without body reads', async () => {
  const previousTimeZone = I18n.getTimezone();
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-07-21T00:15:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-timezone-index-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-timezone');
  await mkdir(project, { recursive: true });
  const file = path.join(project, 'timezone.jsonl');
  await writeFile(file, `${usageLine('timezone', 10, 2, {
    timestamp: '2026-07-20T23:30:00.000Z',
  })}\n`, 'utf8');

  try {
    I18n.setTimezone('UTC');
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: false,
    });
    const utc = claudeUsageDashboardSnapshot(cold.index, {
      now: new Date('2026-07-21T00:15:00.000Z'),
    });
    assert.equal(utc.today.totalInputTokens, 0);
    assert.deepEqual(utc.hourlyForToday, []);

    I18n.setTimezone('Asia/Hong_Kong');
    const shifted = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: false,
    });
    const hongKong = claudeUsageDashboardSnapshot(shifted.index, {
      now: new Date('2026-07-21T00:15:00.000Z'),
    });

    assert.equal(shifted.diagnostics.bodyReads, 0);
    assert.equal(hongKong.today.totalInputTokens, 10);
    assert.deepEqual(
      hongKong.projectUsageMatrix.points.map((point) => point.day),
      ['2026-07-21'],
    );
    assert.deepEqual(hongKong.hourlyForToday.map(({ hour }) => hour), ['07:00']);
    assert.deepEqual(
      hongKong.hourlyForLast30DaysByDay['2026-07-21'].map(({ hour }) => hour),
      ['07:00'],
    );
    assert.deepEqual(
      ClaudeDataLoader.getHourlyDataForDate(shifted.records, '2026-07-21')
        .map(({ hour }) => hour),
      ['07:00'],
    );
  } finally {
    Date.now = previousNow;
    I18n.setTimezone(previousTimeZone);
  }
});

test('re-enabling analysis after a disabled DST-zone change cannot publish stale day buckets', async () => {
  const previousNow = Date.now;
  const previousTimeZone = I18n.getTimezone();
  Date.now = () => Date.parse('2026-11-02T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-disabled-timezone-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-disabled-timezone');
  await mkdir(project, { recursive: true });
  const file = path.join(project, 'timezone.jsonl');
  try {
    await writeFile(file, [
      JSON.stringify({
        type: 'assistant',
        uuid: 'dst-thinking',
        timestamp: '2026-11-01T06:30:00.000Z',
        message: {
          role: 'assistant',
          content: [{ type: 'thinking', thinking: 'thinking before the DST fallback' }],
        },
      }),
      ...skillInvocationLines('dst-skill', 1, '2026-11-01T06:31:00.000Z'),
      '',
    ].join('\n'), 'utf8');

    I18n.setTimezone('UTC');
    const enabled = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
    });
    assert.deepEqual(Object.keys(enabled.contentAnalysis?.thinkingByDay ?? {}), ['2026-11-01']);

    I18n.setTimezone('America/Los_Angeles');
    const disabled = await updateClaudeUsageIndex(enabled.index, root, {
      analyzeContent: false,
    });
    assert.equal(disabled.diagnostics.bodyReads, 0);
    assert.equal(disabled.contentAnalysis, null);

    const pendingLine = analysisTextLine(
      'dst-pending-output',
      'output completed after analysis is re-enabled',
      '2026-11-02T07:00:00.000Z',
    );
    const splitAt = pendingLine.length - 3;
    await appendFile(file, pendingLine.slice(0, splitAt), 'utf8');
    const disabledWithPendingTail = await updateClaudeUsageIndex(disabled.index, root, {
      analyzeContent: false,
    });
    assert.equal(disabledWithPendingTail.contentAnalysis, null);

    const reenabled = await updateClaudeUsageIndex(disabledWithPendingTail.index, root, {
      analyzeContent: true,
    });

    assert.equal(reenabled.diagnostics.bodyReads, 1);
    assert.deepEqual(Object.keys(reenabled.contentAnalysis?.thinkingByDay ?? {}), ['2026-10-31']);
    assert.deepEqual(reenabled.contentAnalysis?.skillUses.map((use) => use.day), ['2026-10-31']);
    assert.equal(
      reenabled.contentAnalysis?.totalEstimatedTokens,
      enabled.contentAnalysis?.totalEstimatedTokens,
      'the incomplete append must stay behind the safe cursor during re-enable',
    );

    await appendFile(file, `${pendingLine.slice(splitAt)}\n`, 'utf8');
    const completed = await updateClaudeUsageIndex(reenabled.index, root, {
      analyzeContent: true,
    });
    const fullAfterCompletion = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
    });
    assert.deepEqual(completed.contentAnalysis, fullAfterCompletion.contentAnalysis);
  } finally {
    Date.now = previousNow;
    I18n.setTimezone(previousTimeZone);
  }
});

test('nested Claude subagent logs feed Today and rolling 30 days exactly once', async () => {
  const previousTimeZone = I18n.getTimezone();
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-subagent-index-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-subagent');
  const subagents = path.join(project, 'session-root', 'subagents');
  await mkdir(subagents, { recursive: true });
  await writeFile(
    path.join(project, 'session-root.jsonl'),
    `${usageLine('root', 10, 2, { timestamp: '2026-08-21T08:00:00.000Z' })}\n`,
    'utf8',
  );
  const subagentFile = path.join(subagents, 'agent-review.jsonl');
  await writeFile(
    subagentFile,
    `${usageLine('subagent', 20, 4, { timestamp: '2026-08-21T09:00:00.000Z' })}\n`,
    'utf8',
  );

  try {
    I18n.setTimezone('UTC');
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: false,
    });
    const first = claudeUsageDashboardSnapshot(cold.index, {
      now: new Date('2026-08-21T12:00:00.000Z'),
    });

    assert.equal(cold.diagnostics.bodyReads, 2);
    assert.equal(cold.records.filter((record) => record._agentId === 'agent-review').length, 1);
    assert.equal(first.today.totalInputTokens, 30);
    assert.equal(first.last30Days.totalInputTokens, 30);
    assert.equal(first.allTime.totalInputTokens, 30);
    assert.equal(first.sessions.reduce((sum, session) => sum + session.data.totalInputTokens, 0), 30);

    const unchanged = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: false,
    });
    const unchangedSnapshot = claudeUsageDashboardSnapshot(unchanged.index, {
      now: new Date('2026-08-21T12:00:00.000Z'),
    });
    assert.equal(unchanged.diagnostics.bodyReads, 0);
    assert.equal(unchangedSnapshot.today.totalInputTokens, 30);

    await appendFile(
      subagentFile,
      `${usageLine('subagent-tail', 7, 1, { timestamp: '2026-08-21T10:00:00.000Z' })}\n`,
      'utf8',
    );
    const appended = await updateClaudeUsageIndex(unchanged.index, root, {
      analyzeContent: false,
    });
    const appendedSnapshot = claudeUsageDashboardSnapshot(appended.index, {
      now: new Date('2026-08-21T12:00:00.000Z'),
    });
    assert.equal(appended.diagnostics.bodyReads, 1);
    assert.equal(appendedSnapshot.today.totalInputTokens, 37);
    assert.equal(appendedSnapshot.last30Days.totalInputTokens, 37);
    assert.equal(appendedSnapshot.allTime.totalInputTokens, 37);
  } finally {
    I18n.setTimezone(previousTimeZone);
  }
});

test('hourly materialization is limited to the recent 30-day window while day and month stay all-time', async () => {
  const previousTimeZone = I18n.getTimezone();
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-hour-window-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-hour-window');
  await mkdir(project, { recursive: true });
  const now = Date.now();
  const oldTimestamp = new Date(now - 45 * 24 * 60 * 60 * 1000).toISOString();
  const recentTimestamp = new Date(now - 5 * 24 * 60 * 60 * 1000).toISOString();
  await writeFile(path.join(project, 'window.jsonl'), [
    usageLine('old', 10, 1, { timestamp: oldTimestamp }),
    usageLine('recent', 20, 2, { timestamp: recentTimestamp }),
    '',
  ].join('\n'), 'utf8');
  try {
    I18n.setTimezone('UTC');
    const loaded = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: false,
    });
    assert.equal(loaded.index.aggregates.byDay.size, 2);
    assert.equal(loaded.index.aggregates.byMonth.size >= 1, true);
    assert.equal([...loaded.index.aggregates.byLocalHour.keys()].some((key) => key.startsWith(oldTimestamp.slice(0, 10))), false);
    assert.equal([...loaded.index.aggregates.byLocalHour.keys()].some((key) => key.startsWith(recentTimestamp.slice(0, 10))), true);
  } finally {
    I18n.setTimezone(previousTimeZone);
  }
});

test('append reads only the verified tail and preserves exact totals', async () => {
  const { root, first } = await fixture();
  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });
  const tail = `${promptLine('appended prompt', '2026-08-21T09:00:00.000Z')}\n${usageLine('append', 7, 5, {
    timestamp: '2026-08-21T09:01:00.000Z',
  })}\n`;
  await appendFile(first, tail, 'utf8');

  const warm = await updateClaudeUsageIndex(cold.index, root, { analyzeContent: false });

  assert.equal(warm.diagnostics.bodyReads, 1);
  assert.equal(warm.diagnostics.bytesRead, Buffer.byteLength(tail));
  assert.equal(warm.diagnostics.linesParsed, 2);
  assert.ok(warm.diagnostics.aggregateMutations <= 8);
  assert.deepEqual(warm.diagnostics.changed, {
    append: 1,
    rebuild: 0,
    move: 0,
    delete: 0,
  });
  await assertMatchesFull(root, warm.records);
});

test('an early append performs UUID ownership lookups by touched UUID, not later-file count', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-content-uuid-lookup-scale-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-content-uuid-lookup-scale');
  await mkdir(project, { recursive: true });
  const files: string[] = [];
  try {
    for (let index = 0; index < 128; index += 1) {
      const file = path.join(project, `session-${String(index).padStart(3, '0')}.jsonl`);
      files.push(file);
      await writeFile(file, `${analysisTextLine(
        `uuid-lookup-${index}`,
        `content ${index}`,
        new Date(Date.parse('2026-09-10T08:00:00.000Z') + index * 1_000).toISOString(),
      )}\n`, 'utf8');
    }
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);
    let laterFileUuidSetReads = 0;
    for (const file of cold.index.files.values()) {
      if (file.path === files[0]) continue;
      const uuids = file.analysisAllUuids;
      Object.defineProperty(file, 'analysisAllUuids', {
        configurable: true,
        get: () => {
          laterFileUuidSetReads += 1;
          return uuids;
        },
      });
    }

    const tail = `${analysisTextLine(
      'uuid-lookup-new-tail',
      'new early-file content',
      '2026-09-10T08:05:00.000Z',
    )}\n`;
    await appendFile(files[0], tail, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root);
    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true });

    assert.equal(warm.diagnostics.bodyReads, 1);
    assert.equal(warm.diagnostics.bytesRead, Buffer.byteLength(tail));
    assert.equal(laterFileUuidSetReads, 0);
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('a successful append publishes a new snapshot without mutating the prior one', async () => {
  const { root, first } = await fixture();
  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });
  const priorRecords = normalized(cold.records);
  const priorVisibleRecords = normalized([...cold.index.visibleRecords.values()]);
  await appendFile(first, `${JSON.stringify({
    type: 'custom-title',
    customTitle: 'Updated title',
  })}\n`, 'utf8');

  const warm = await updateClaudeUsageIndex(cold.index, root, { analyzeContent: false });

  assert.deepEqual(normalized(cold.records), priorRecords);
  assert.deepEqual(normalized([...cold.index.visibleRecords.values()]), priorVisibleRecords);
  assert.ok(warm.records.some((record) => record._sessionTitle === 'Updated title'));
});

test('content-analysis publication is deeply immutable across a successful append', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  const { root, first } = await fixture();
  try {
    await appendFile(first, `${skillInvocationLines(
      'immutable',
      1,
      '2026-09-10T09:00:00.000Z',
    ).join('\n')}\n`, 'utf8');
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root);
    const priorAnalysis = stableValue(cold.contentAnalysis);
    const priorFileAnalysis = [...cold.index.files.values()].map((file) => ({
      path: file.path,
      analysis: stableValue(file.analysis && {
        cat: file.analysis.cat,
        tools: file.analysis.tools,
        prompts: file.analysis.prompts,
        thinkingBySession: file.analysis.thinkingBySession,
        thinkingByDay: file.analysis.thinkingByDay,
        skillUses: file.analysis.skillUses,
        skillPreambleCounts: file.analysis.skillPreambleCounts,
        frameworkOverhead: file.analysis.frameworkOverhead,
      }),
      uuids: [...file.analysisAllUuids],
    }));
    deepFreeze(cold.contentAnalysis);
    for (const file of cold.index.files.values()) {
      deepFreeze(file.analysis);
      deepFreeze(file.analysisAllUuids);
    }

    await appendFile(first, `${analysisTextLine(
      'immutable-tail',
      'immutable tail content',
      '2026-09-10T09:01:00.000Z',
    )}\n`, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root);

    assert.notEqual(warm.contentAnalysis, cold.contentAnalysis);
    assert.deepEqual(stableValue(cold.contentAnalysis), priorAnalysis);
    assert.deepEqual(
      [...cold.index.files.values()].map((file) => ({
        path: file.path,
        analysis: stableValue(file.analysis && {
          cat: file.analysis.cat,
          tools: file.analysis.tools,
          prompts: file.analysis.prompts,
          thinkingBySession: file.analysis.thinkingBySession,
          thinkingByDay: file.analysis.thinkingByDay,
          skillUses: file.analysis.skillUses,
          skillPreambleCounts: file.analysis.skillPreambleCounts,
          frameworkOverhead: file.analysis.frameworkOverhead,
        }),
        uuids: [...file.analysisAllUuids],
      })),
      priorFileAnalysis,
    );
  } finally {
    Date.now = previousNow;
  }
});

test('incomplete JSON tails stay invisible until the JSON and newline are durable', async () => {
  const { root, first } = await fixture();
  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });
  const complete = usageLine('partial', 9, 6);
  const splitAt = complete.length - 12;
  await appendFile(first, complete.slice(0, splitAt), 'utf8');

  const pending = await updateClaudeUsageIndex(cold.index, root, { analyzeContent: false });
  assert.equal(pending.diagnostics.linesParsed, 0);
  assert.deepEqual(normalized(pending.records), normalized(cold.records));

  await appendFile(first, `${complete.slice(splitAt)}\n`, 'utf8');
  const completed = await updateClaudeUsageIndex(pending.index, root, {
    analyzeContent: false,
  });
  assert.equal(completed.diagnostics.linesParsed, 1);
  await assertMatchesFull(root, completed.records);
});

test('valid JSON at EOF without a newline matches the legacy full scan', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-valid-eof-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-valid-eof');
  await mkdir(project, { recursive: true });
  const file = path.join(project, 'session.jsonl');
  await writeFile(file, usageLine('valid-eof', 17, 5), 'utf8');

  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });
  assert.equal(cold.diagnostics.linesParsed, 1);
  await assertMatchesFull(root, cold.records);

  const unchanged = await updateClaudeUsageIndex(cold.index, root, {
    analyzeContent: false,
  });
  assert.equal(unchanged.diagnostics.bodyReads, 0);
  await assertMatchesFull(root, unchanged.records);

  await appendFile(file, `\n${usageLine('second-valid-eof', 19, 7)}`, 'utf8');
  const appended = await updateClaudeUsageIndex(unchanged.index, root, {
    analyzeContent: false,
  });
  assert.equal(appended.diagnostics.bodyReads, 1);
  assert.equal(appended.diagnostics.linesParsed, 1);
  await assertMatchesFull(root, appended.records);
});

test('request-id cardinality changes re-resolve only the affected message identity', async () => {
  const { root, first } = await fixture();
  await appendFile(first, [
    usageLine('missing', 30, 3, { messageId: 'shared-message', requestId: null }),
    usageLine('known', 20, 2, { messageId: 'shared-message', requestId: 'request-one' }),
    '',
  ].join('\n'), 'utf8');
  let current = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });
  await assertMatchesFull(root, current.records);

  const secondRequest = `${usageLine('second-request', 11, 1, {
    messageId: 'shared-message',
    requestId: 'request-two',
  })}\n`;
  await appendFile(first, secondRequest, 'utf8');
  current = await updateClaudeUsageIndex(current.index, root, { analyzeContent: false });

  assert.equal(current.diagnostics.bodyReads, 1);
  assert.ok(current.diagnostics.aggregateMutations <= 6);
  await assertMatchesFull(root, current.records);
});

test('truncate, atomic replacement, move, and delete update only affected files', async () => {
  const { root, first, second } = await fixture();
  let current = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });

  await writeFile(first, `${usageLine('truncated', 3, 1)}\n`, 'utf8');
  current = await updateClaudeUsageIndex(current.index, root, { analyzeContent: false });
  assert.equal(current.diagnostics.bodyReads, 1);
  assert.deepEqual(current.diagnostics.changed, { append: 0, rebuild: 1, move: 0, delete: 0 });
  await assertMatchesFull(root, current.records);

  const replacement = `${first}.replacement`;
  await writeFile(replacement, `${usageLine('replacement', 13, 2)}\n`, 'utf8');
  await rename(replacement, first);
  current = await updateClaudeUsageIndex(current.index, root, { analyzeContent: false });
  assert.equal(current.diagnostics.bodyReads, 1);
  assert.deepEqual(current.diagnostics.changed, { append: 0, rebuild: 1, move: 0, delete: 0 });
  await assertMatchesFull(root, current.records);

  const movedDir = path.join(root, 'projects', '-fixture-moved');
  await mkdir(movedDir, { recursive: true });
  const moved = path.join(movedDir, path.basename(first));
  await rename(first, moved);
  current = await updateClaudeUsageIndex(current.index, root, { analyzeContent: false });
  assert.equal(current.diagnostics.bodyReads, 0);
  assert.deepEqual(current.diagnostics.changed, { append: 0, rebuild: 0, move: 1, delete: 0 });
  await assertMatchesFull(root, current.records);

  await unlink(second);
  current = await updateClaudeUsageIndex(current.index, root, { analyzeContent: false });
  assert.equal(current.diagnostics.bodyReads, 0);
  assert.deepEqual(current.diagnostics.changed, { append: 0, rebuild: 0, move: 0, delete: 1 });
  await assertMatchesFull(root, current.records);
});

test('a truncated transcript re-reads only that file, not the whole history', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  try {
    const { root, first } = await fixture();
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });

    const content = await readFile(first, 'utf8');
    const lines = content.trim().split('\n');
    await writeFile(first, `${lines.slice(0, 2).join('\n')}\n`, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });

    assert.equal(warm.diagnostics.changed.rebuild, 1);
    assert.equal(warm.diagnostics.bodyReads, 1, 'only the truncated file is re-read');
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
    await assertMatchesFull(root, warm.records);
  } finally {
    Date.now = previousNow;
  }
});

test('a mid-file rewrite re-reads only the rewritten file', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  try {
    const { root, first } = await fixture();
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });

    await writeFile(first, [
      JSON.stringify({ type: 'custom-title', customTitle: 'Edited title' }),
      promptLine('first prompt'),
      usageLine('first-edited', 99, 9),
      '',
    ].join('\n'), 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });

    assert.equal(warm.diagnostics.changed.rebuild, 1);
    assert.equal(warm.diagnostics.bodyReads, 1, 'only the rewritten file is re-read');
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
    await assertMatchesFull(root, warm.records);
  } finally {
    Date.now = previousNow;
  }
});

test('a rewrite that moves the first event falls back to a full ordered rebuild', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  try {
    const { root, first } = await fixture();
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });

    // Dropping the prompt line moves the file's first timestamped event from
    // 08:00 to 08:01, behind nothing here but past its established position.
    await writeFile(first, `${usageLine('first', 10, 4)}\n`, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });

    // The fallback escalated every surviving file to a rebuild plan. (The
    // bodyReads total is 1 bounded probe + 2 fallback reads, but pin the
    // escalation itself, not the probe's implementation detail.)
    assert.equal(warm.diagnostics.changed.rebuild, 2, 'the order shift forces a full rebuild');
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
    await assertMatchesFull(root, warm.records);
  } finally {
    Date.now = previousNow;
  }
});

test('a rewrite claiming a uuid owned by a later file falls back to a full rebuild', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  try {
    const { root, first, second } = await fixture();
    await appendFile(second, `${promptLine('shared late', '2026-08-21T09:00:00.000Z')}\n`, 'utf8');
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });

    await writeFile(first, [
      JSON.stringify({ type: 'custom-title', customTitle: 'Edited title' }),
      promptLine('first prompt'),
      promptLine('shared late', '2026-08-21T08:30:00.000Z'),
      usageLine('first', 10, 4),
      '',
    ].join('\n'), 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });

    assert.equal(warm.diagnostics.changed.rebuild, 2, 'the ownership conflict forces a full rebuild');
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
    await assertMatchesFull(root, warm.records);
  } finally {
    Date.now = previousNow;
  }
});

test('a rewrite that drops an owned uuid re-reads the twin that also carries it', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  try {
    const { root, first, second } = await fixture();
    await appendFile(first, `${promptLine('duplicated prompt', '2026-08-21T08:02:00.000Z')}\n`, 'utf8');
    await appendFile(second, `${promptLine('duplicated prompt', '2026-08-21T09:02:00.000Z')}\n`, 'utf8');
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });

    // The rewrite drops the duplicated line from the earlier file, so the
    // later twin takes over the uuid — and only it is re-read alongside.
    await writeFile(first, [
      JSON.stringify({ type: 'custom-title', customTitle: 'First title' }),
      promptLine('first prompt'),
      usageLine('first', 10, 4),
      '',
    ].join('\n'), 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });

    assert.equal(warm.diagnostics.bodyReads, 2, 'the rewritten file and the twin, nothing else');
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
    await assertMatchesFull(root, warm.records);
  } finally {
    Date.now = previousNow;
  }
});

test('rewriting an owner while appending its claimant replays that claimant', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  try {
    const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-rewrite-append-owner-'));
    roots.push(root);
    const project = path.join(root, 'projects', '-fixture-rewrite-append-owner');
    await mkdir(project, { recursive: true });
    const owner = path.join(project, 'session-owner.jsonl');
    const claimant = path.join(project, 'session-claimant.jsonl');
    const bystander = path.join(project, 'session-bystander.jsonl');
    await writeFile(owner, [
      promptLine('shared prompt', '2026-08-21T08:00:00.000Z'),
      usageLine('owner', 10, 4, { timestamp: '2026-08-21T08:01:00.000Z' }),
      '',
    ].join('\n'), 'utf8');
    await writeFile(claimant, [
      promptLine('shared prompt', '2026-08-21T09:00:00.000Z'),
      usageLine('claimant', 20, 8, { timestamp: '2026-08-21T09:01:00.000Z' }),
      '',
    ].join('\n'), 'utf8');
    await writeFile(bystander, `${usageLine('bystander', 4, 1, { timestamp: '2026-08-21T11:00:00.000Z' })}\n`, 'utf8');

    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });
    deepFreeze(cold.index);
    deepFreeze(cold.contentAnalysis);

    // Same first timestamp, so the order probe has nothing to say. The shared
    // uuid leaves the owner and has to be replayed from the claimant's prefix.
    await writeFile(owner, `${usageLine('owner-kept', 10, 4, { timestamp: '2026-08-21T08:00:00.000Z' })}\n`, 'utf8');
    await appendFile(claimant, `${usageLine('claimant-tail', 3, 1, { timestamp: '2026-08-21T09:02:00.000Z' })}\n`, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });

    assert.equal(warm.diagnostics.bodyReads, 2, 'the rewritten owner and the appended claimant');
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
    await assertMatchesFull(root, warm.records);

    const followUp = await updateClaudeUsageIndex(warm.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.equal(followUp.diagnostics.bodyReads, 0, 'the restored owner stays restored');
    const followFull = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(followUp.contentAnalysis, followFull.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

for (const mutation of ['rewrite', 'truncate', 'delete'] as const) {
  test(`ownership replay preserves changed source order after owner ${mutation}`, async () => {
    const previousNow = Date.now;
    Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
    try {
      const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-owner-order-'));
      roots.push(root);
      const project = path.join(root, 'projects', '-fixture');
      await mkdir(project, { recursive: true });
      const owner = path.join(project, 'a.jsonl');
      const claimant = path.join(project, 'b.jsonl');
      const later = path.join(project, 'c.jsonl');
      const header = `${JSON.stringify({ type: 'custom-title', customTitle: 'Before' })}\n`;
      await writeFile(owner, header + analysisTextLine('X', 'shared X') + '\n');
      await writeFile(claimant, [
        analysisTextLine('X', 'shared X'),
        analysisTextLine('Y', 'B'.repeat(40)),
        '',
      ].join('\n'));
      await writeFile(later, [
        analysisTextLine('Y', 'C'.repeat(400), '2026-08-21T09:00:00.000Z'),
        usageLine('later', 100, 20, { timestamp: '2026-08-21T09:01:00.000Z' }),
        '',
      ].join('\n'));
      const options = { analyzeContent: true, windowDays: 30 };
      const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, options);
      const coldFull = await ClaudeDataLoader.loadUsageRecords(root, options);
      assert.deepEqual(cold.contentAnalysis, coldFull.contentAnalysis);
      await assertMatchesFull(root, cold.records);
      const priorAnalysis = structuredClone(cold.contentAnalysis);
      const priorRecords = normalized(cold.records);
      const priorOwners = [...cold.index.files.values()].map((file) =>
        [file.path, [...(file.analysis?.seenUuids ?? [])]]);
      deepFreeze(cold.index);
      deepFreeze(cold.contentAnalysis);

      if (mutation === 'delete') await unlink(owner);
      else if (mutation === 'truncate') await truncate(owner, Buffer.byteLength(header));
      else await writeFile(owner, `${JSON.stringify({ type: 'custom-title', customTitle: 'After' })}\n`);
      // Restoring X promotes B's append to an ownership rebuild. Its first
      // dated event also moves B behind C, which must now own Y.
      await appendFile(claimant,
        analysisTextLine('Z', 'appended', '2026-08-21T11:00:00.000Z') + '\n');
      const warm = await updateClaudeUsageIndex(cold.index, root, options);
      const full = await ClaudeDataLoader.loadUsageRecords(root, options);
      assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
      await assertMatchesFull(root, warm.records);
      assert.deepEqual([...warm.index.files.values()]
        .filter((file) => file.analysis?.seenUuids.has('Y'))
        .map((file) => file.path), [later]);

      const followUp = await updateClaudeUsageIndex(warm.index, root, options);
      assert.equal(followUp.diagnostics.bodyReads, 0);
      assert.deepEqual(followUp.contentAnalysis, full.contentAnalysis);
      await assertMatchesFull(root, followUp.records);
      assert.deepEqual(cold.contentAnalysis, priorAnalysis);
      assert.deepEqual(normalized(cold.records), priorRecords);
      assert.deepEqual([...cold.index.files.values()].map((file) =>
        [file.path, [...(file.analysis?.seenUuids ?? [])]]), priorOwners);
    } finally {
      Date.now = previousNow;
    }
  });
}

test('a deleted transcript is dropped without re-reading the remaining history', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  try {
    const { root, second } = await fixture();
    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });

    await unlink(second);
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });

    // rebuild === 0 also pins the #123 contract this path leans on: a plain
    // delete produces no metadata retags and no canonical-order change, so
    // nothing escalates to replaceWithFullAnalysisPlans.
    assert.deepEqual(warm.diagnostics.changed, { append: 0, rebuild: 0, move: 0, delete: 1 });
    assert.equal(warm.diagnostics.bodyReads, 0, 'the surviving file is not re-read');
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
    await assertMatchesFull(root, warm.records);
  } finally {
    Date.now = previousNow;
  }
});

test('deleting the owner of a duplicated uuid re-reads only the surviving twin', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  try {
    const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-delete-ownership-'));
    roots.push(root);
    const project = path.join(root, 'projects', '-fixture-project');
    await mkdir(project, { recursive: true });
    const owner = path.join(project, 'session-owner.jsonl');
    const twin = path.join(project, 'session-twin.jsonl');
    const shared = promptLine('shared prompt', '2026-08-21T08:00:00.000Z');
    await writeFile(owner, [
      shared,
      usageLine('owner', 10, 4, { timestamp: '2026-08-21T08:01:00.000Z' }),
      '',
    ].join('\n'), 'utf8');
    await writeFile(twin, [
      shared,
      usageLine('twin', 20, 8, { timestamp: '2026-08-21T09:01:00.000Z' }),
      '',
    ].join('\n'), 'utf8');

    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });
    await unlink(owner);
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });

    assert.equal(warm.diagnostics.changed.delete, 1);
    assert.equal(warm.diagnostics.bodyReads, 1, 'only the twin carrying the shared uuid is re-read');
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
    await assertMatchesFull(root, warm.records);
  } finally {
    Date.now = previousNow;
  }
});

test('deleting an owner while appending its claimant replays that claimant', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  try {
    const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-delete-append-owner-'));
    roots.push(root);
    const project = path.join(root, 'projects', '-fixture-delete-append-owner');
    await mkdir(project, { recursive: true });
    const owner = path.join(project, 'session-owner.jsonl');
    const claimant = path.join(project, 'session-claimant.jsonl');
    const bystander = path.join(project, 'session-bystander.jsonl');
    await writeFile(owner, [
      promptLine('shared prompt', '2026-08-21T08:00:00.000Z'),
      usageLine('owner', 10, 4, { timestamp: '2026-08-21T08:01:00.000Z' }),
      '',
    ].join('\n'), 'utf8');
    await writeFile(claimant, [
      promptLine('shared prompt', '2026-08-21T09:00:00.000Z'),
      usageLine('claimant', 20, 8, { timestamp: '2026-08-21T09:01:00.000Z' }),
      '',
    ].join('\n'), 'utf8');
    await writeFile(bystander, `${usageLine('bystander', 4, 1, { timestamp: '2026-08-21T11:00:00.000Z' })}\n`, 'utf8');

    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });
    deepFreeze(cold.index);
    deepFreeze(cold.contentAnalysis);

    await unlink(owner);
    await appendFile(claimant, `${usageLine('claimant-tail', 3, 1, { timestamp: '2026-08-21T09:02:00.000Z' })}\n`, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });

    assert.equal(warm.diagnostics.bodyReads, 1, 'only the appended claimant is re-read');
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
    await assertMatchesFull(root, warm.records);

    const followUp = await updateClaudeUsageIndex(warm.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.equal(followUp.diagnostics.bodyReads, 0, 'the restored owner stays restored');
    const followFull = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(followUp.contentAnalysis, followFull.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('an unrelated deletion does not hide an earlier append preempting a later owner', async () => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-09-10T12:00:00.000Z');
  try {
    const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-delete-preempt-'));
    roots.push(root);
    const project = path.join(root, 'projects', '-fixture-delete-preempt');
    await mkdir(project, { recursive: true });
    const unrelated = path.join(project, 'session-a.jsonl');
    const earlier = path.join(project, 'session-b.jsonl');
    const laterOwner = path.join(project, 'session-c.jsonl');
    await writeFile(unrelated, `${usageLine('unrelated', 1, 1, { timestamp: '2026-08-21T07:00:00.000Z' })}\n`, 'utf8');
    await writeFile(earlier, `${usageLine('earlier', 5, 1, { timestamp: '2026-08-21T08:00:00.000Z' })}\n`, 'utf8');
    await writeFile(laterOwner, [
      promptLine('preempted prompt', '2026-08-21T10:00:00.000Z'),
      usageLine('later', 7, 1, { timestamp: '2026-08-21T10:01:00.000Z' }),
      '',
    ].join('\n'), 'utf8');

    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
      analyzeContent: true,
      windowDays: 30,
    });
    deepFreeze(cold.index);
    deepFreeze(cold.contentAnalysis);

    await unlink(unrelated);
    await appendFile(earlier, `${promptLine('preempted prompt', '2026-08-21T08:30:00.000Z')}\n`, 'utf8');
    const warm = await updateClaudeUsageIndex(cold.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });

    // The probe reads the appended tail, then the fallback re-reads both
    // survivors. The count is not the contract; agreement with the full loader is.
    assert.ok(warm.diagnostics.bodyReads > 0 && warm.diagnostics.bodyReads <= 3);
    const full = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
    await assertMatchesFull(root, warm.records);

    const followUp = await updateClaudeUsageIndex(warm.index, root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.equal(followUp.diagnostics.bodyReads, 0);
    const followFull = await ClaudeDataLoader.loadUsageRecords(root, {
      analyzeContent: true,
      windowDays: 30,
    });
    assert.deepEqual(followUp.contentAnalysis, followFull.contentAnalysis);
  } finally {
    Date.now = previousNow;
  }
});

test('a failed body read keeps the previous index and visible snapshot atomic', async () => {
  const { root, first } = await fixture();
  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });
  await appendFile(first, `${usageLine('unreadable', 50, 5)}\n`, 'utf8');

  const failed = await updateClaudeUsageIndex(cold.index, root, {
    analyzeContent: false,
    beforeBodyReads: async () => unlink(first),
  });

  assert.equal(failed.index, cold.index);
  assert.deepEqual(normalized(failed.records), normalized(cold.records));
  assert.equal(failed.diagnostics.filesFailed, 1);
});

test('a later read failure rolls back an already parsed plan without deep mutation', async () => {
  const { root, first, second } = await fixture();
  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });
  const priorRecords = normalized(cold.records);
  const priorAllTime = stableValue(cold.index.aggregates.allTime);
  const priorFiles = [...cold.index.files.values()].map((file) => ({
    path: file.path,
    size: file.fingerprint.size,
    usage: normalized([...file.usage.values()].map((entry) => entry.record)),
  }));
  for (const bucket of cold.index.aggregates.byDay.values()) deepFreeze(bucket);
  for (const file of cold.index.files.values()) {
    deepFreeze(file.usage);
    deepFreeze(file.prompts);
  }

  await appendFile(first, `${usageLine('rollback-first', 50, 5)}\n`, 'utf8');
  await appendFile(second, `${usageLine('rollback-second', 60, 6)}\n`, 'utf8');
  const failed = await updateClaudeUsageIndex(cold.index, root, {
    analyzeContent: false,
    beforeBodyReads: async () => unlink(second),
  });

  assert.equal(failed.index, cold.index);
  assert.equal(failed.diagnostics.bodyReads, 2, 'the first plan parsed before the second failed');
  assert.deepEqual(normalized(failed.records), priorRecords);
  assert.deepEqual(stableValue(cold.index.aggregates.allTime), priorAllTime);
  assert.deepEqual(
    [...cold.index.files.values()].map((file) => ({
      path: file.path,
      size: file.fingerprint.size,
      usage: normalized([...file.usage.values()].map((entry) => entry.record)),
    })),
    priorFiles,
  );
});

test('one append in a 100-file corpus bounds I/O, parsing, and aggregate work', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-production-scale-'));
  roots.push(root);
  const project = path.join(root, 'projects', '-fixture-scale');
  await mkdir(project, { recursive: true });
  const files: string[] = [];
  for (let index = 0; index < 100; index += 1) {
    const file = path.join(project, `session-${index}.jsonl`);
    files.push(file);
    await writeFile(file, `${usageLine(`cold-${index}`, index + 1, 1)}\n`, 'utf8');
  }
  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, {
    analyzeContent: false,
  });
  const tail = `${usageLine('only-change', 5, 2)}\n`;
  await appendFile(files[42], tail, 'utf8');

  const warm = await updateClaudeUsageIndex(cold.index, root, { analyzeContent: false });

  assert.equal(warm.diagnostics.bodyReads, 1);
  assert.equal(warm.diagnostics.bytesRead, Buffer.byteLength(tail));
  assert.equal(warm.diagnostics.linesParsed, 1);
  assert.ok(warm.diagnostics.aggregateMutations <= 4);
  await assertMatchesFull(root, warm.records);
});
