import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, readFile, rm, stat, unlink, utimes, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import { ClaudeDataLoader } from '../dataLoader';
import {
  claudeUsageDashboardSnapshot,
  commitInPlaceClaudeIndex,
  createClaudeUsageIndex,
  rollbackInPlaceClaudeIndex,
  updateClaudeUsageIndex,
} from '../claudeIncrementalIndex';
import {
  appendClaudeIndexDelta,
  claudeIndexCanonicalName,
  claudeIndexDeltaPath,
  claudeIndexStoragePath,
  loadClaudeIndex,
  restoreClaudeIndexFromDisk,
  saveClaudeIndexAtomic,
  serializeClaudeIndexV1,
} from '../claudeIndexStorage';
import { refreshManifestForPaths, scanUsageManifest, UsageFileSystem } from '../claudeUsageFiles';
import { ClaudeIndexClient, ClaudeWorkerLike } from '../claudeIndexClient';
import { ClaudeWorkerMessage, ClaudeWorkerRequest } from '../claudeWorkerProtocol';
import { sweepOrphanedStorageArtifacts } from '../storageCleanup';

function usageRow(
  id: string,
  timestamp: string,
  inputTokens: number,
  outputTokens: number,
  opts: {
    uuid?: string;
    requestId?: string;
    toolId?: string;
    toolName?: string;
    text?: string;
  } = {},
): string {
  const content: unknown[] = [{ type: 'text', text: opts.text ?? `reply ${id}` }];
  if (opts.toolId) {
    content.push({ type: 'tool_use', id: opts.toolId, name: opts.toolName ?? 'Read', input: { path: 'a.ts' } });
  }
  return JSON.stringify({
    type: 'assistant',
    uuid: opts.uuid ?? `uuid-${id}`,
    timestamp,
    cwd: '/tmp/perf-proj',
    gitBranch: 'main',
    version: '2.1.12',
    ...(opts.requestId !== undefined ? (opts.requestId ? { requestId: opts.requestId } : {}) : { requestId: `req-${id}` }),
    message: {
      id: `msg-${id}`,
      role: 'assistant',
      model: 'claude-opus-4-6',
      content,
      usage: {
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        cache_creation_input_tokens: 100,
        cache_read_input_tokens: 500,
      },
    },
  });
}

test('a new session starting with file-history-snapshot does not trigger a full-corpus rebuild when its first timestamp arrives', async (t) => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-12-14T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-order-shift-'));
  t.after(() => {
    Date.now = previousNow;
    return rm(root, { recursive: true, force: true });
  });
  const project = path.join(root, 'projects', '-tmp-perf-proj');
  await mkdir(project, { recursive: true });

  for (let i = 0; i < 25; i++) {
    const ts = new Date(Date.parse('2026-12-10T00:00:00.000Z') + i * 60_000).toISOString();
    await writeFile(
      path.join(project, `hist-${String(i).padStart(2, '0')}.jsonl`),
      usageRow(`hist-${i}`, ts, 100, 20) + '\n',
      'utf8',
    );
  }
  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { analyzeContent: true, windowDays: 30 });
  assert.equal(cold.diagnostics.bodyReads, 25);

  // Claude Code creates a new session file whose first line has no top-level timestamp.
  const fresh = path.join(project, 'fresh-session.jsonl');
  await writeFile(
    fresh,
    JSON.stringify({ type: 'file-history-snapshot', messageId: 'snap-1', snapshot: { timestamp: '2026-12-14T11:59:00.000Z' } }) + '\n',
    'utf8',
  );
  const afterSnapshot = await updateClaudeUsageIndex(cold.index, root, { analyzeContent: true, windowDays: 30 });
  assert.equal(afterSnapshot.diagnostics.bodyReads, 1);

  // Next watcher tick: the first timestamped assistant message lands.
  await appendFile(fresh, usageRow('fresh-1', '2026-12-14T11:59:30.000Z', 250, 80) + '\n', 'utf8');
  const afterFirstTurn = await updateClaudeUsageIndex(afterSnapshot.index, root, { analyzeContent: true, windowDays: 30 });
  const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true, windowDays: 30 });

  assert.equal(
    afterFirstTurn.diagnostics.bodyReads,
    1,
    `expected 1 body read for fresh session, got ${afterFirstTurn.diagnostics.bodyReads}`,
  );
  assert.deepEqual(afterFirstTurn.contentAnalysis, full.contentAnalysis);
  assert.equal(afterFirstTurn.index.aggregates.allTime.totalInputTokens, 25 * 100 + 250);
});

test('in-file streaming duplicate chunks collapse to the winning candidate in memory and on disk', async (t) => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-12-14T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-prededup-'));
  t.after(() => {
    Date.now = previousNow;
    return rm(root, { recursive: true, force: true });
  });
  const project = path.join(root, 'projects', '-tmp-perf-proj');
  await mkdir(project, { recursive: true });

  const file = path.join(project, 'stream.jsonl');
  await writeFile(
    file,
    [
      usageRow('turn-1', '2026-12-14T10:00:00.000Z', 10, 5, { uuid: 'u1a' }),
      usageRow('turn-1', '2026-12-14T10:00:01.000Z', 10, 40, { uuid: 'u1b' }),
      usageRow('turn-1', '2026-12-14T10:00:02.000Z', 10, 220, { uuid: 'u1c' }),
    ].join('\n') + '\n',
    'utf8',
  );

  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { analyzeContent: true });
  const contrib = [...cold.index.files.values()][0];
  assert.equal(contrib.usage.size, 1, 'same-file streaming chunks collapse to 1 entry in file.usage');
  assert.equal(cold.index.aggregates.allTime.totalOutputTokens, 220);

  // Append an even larger final chunk for the exact same (msg-turn-1, req-turn-1).
  await appendFile(file, usageRow('turn-1', '2026-12-14T10:00:03.000Z', 10, 500, { uuid: 'u1d' }) + '\n', 'utf8');
  const warm = await updateClaudeUsageIndex(cold.index, root, { analyzeContent: true });
  const warmContrib = [...warm.index.files.values()][0];
  assert.equal(warmContrib.usage.size, 1);
  assert.equal(warm.index.aggregates.allTime.totalOutputTokens, 500);

  const serialized = serializeClaudeIndexV1(warm.index, 's'.repeat(64));
  const persistedFile = Object.values(serialized.files)[0];
  assert.equal(persistedFile.usage.length, 1);
  assert.equal(persistedFile.usage[0].out, 500);
});

test('mutateInPlace reuses large index maps without copying while preserving exact aggregates, deltas, and analysis', async (t) => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-12-14T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-inplace-'));
  t.after(() => {
    Date.now = previousNow;
    return rm(root, { recursive: true, force: true });
  });
  const project = path.join(root, 'projects', '-tmp-perf-proj');
  await mkdir(project, { recursive: true });

  const fileA = path.join(project, 'a.jsonl');
  const fileB = path.join(project, 'b.jsonl');
  await writeFile(fileA, usageRow('a1', '2026-12-12T10:00:00.000Z', 100, 20, { toolId: 't1', toolName: 'Bash' }) + '\n', 'utf8');
  await writeFile(fileB, usageRow('b1', '2026-12-14T10:00:00.000Z', 200, 40) + '\n', 'utf8');

  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { analyzeContent: true, windowDays: 30 });
  const refVisible = cold.index.visibleRecords;
  const refCandidates = cold.index.candidatesByMessage;
  const refCanonical = cold.index.canonicalByIdentity;

  // Clone via disk round-trip so we can compare mutateInPlace vs immutable side-by-side.
  const manifest = await scanUsageManifest([root]);
  const immutableBase = (await restoreClaudeIndexFromDisk(
    serializeClaudeIndexV1(cold.index, 'k'.repeat(64)),
    manifest,
    'k'.repeat(64),
    { probeMetadata: false },
  )).index;

  await appendFile(
    fileB,
    usageRow('b2', '2026-12-14T11:00:00.000Z', 300, 90, { toolId: 't2', toolName: 'Edit' }) + '\n' +
      JSON.stringify({
        type: 'user',
        uuid: 'uuid-tr-2',
        timestamp: '2026-12-14T11:00:01.000Z',
        cwd: '/tmp/perf-proj',
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 't2', content: 'edited ok' }] },
      }) + '\n',
    'utf8',
  );

  const window = { after: Date.parse('2026-12-14T10:30:00.000Z'), through: Date.parse('2026-12-14T12:00:00.000Z') };
  const inPlace = await updateClaudeUsageIndex(cold.index, root, {
    analyzeContent: true,
    windowDays: 30,
    mutateInPlace: true,
    achievementUsageWindow: window,
  });
  const immutable = await updateClaudeUsageIndex(immutableBase, root, {
    analyzeContent: true,
    windowDays: 30,
    achievementUsageWindow: window,
  });

  // Large maps were reused in place rather than cloned.
  assert.equal(inPlace.index.visibleRecords, refVisible);
  assert.equal(inPlace.index.candidatesByMessage, refCandidates);
  assert.equal(inPlace.index.canonicalByIdentity, refCanonical);

  // Outputs are bit-for-bit equivalent to immutable path.
  assert.deepEqual(inPlace.index.aggregates.allTime, immutable.index.aggregates.allTime);
  assert.deepEqual(inPlace.contentAnalysis, immutable.contentAnalysis);
  assert.deepEqual(inPlace.achievementUsageDelta, immutable.achievementUsageDelta);
  assert.deepEqual(
    claudeUsageDashboardSnapshot(inPlace.index, { projectGroupingMode: 'flat', achievementMoneyBackend: 'anthropic' }).allTime,
    claudeUsageDashboardSnapshot(immutable.index, { projectGroupingMode: 'flat', achievementMoneyBackend: 'anthropic' }).allTime,
  );
  assert.deepEqual(inPlace.persistedChanges?.upsertedPaths, [fileB]);
  assert.deepEqual(inPlace.persistedChanges?.removedPaths, []);
  commitInPlaceClaudeIndex(cold.index);

  // Rolling back an uncommitted mutateInPlace update restores shared maps so a retry re-reads cleanly.
  await appendFile(fileB, usageRow('b3', '2026-12-14T11:30:00.000Z', 400, 120) + '\n', 'utf8');
  const beforeSize = inPlace.index.visibleRecords.size;
  const aborted = await updateClaudeUsageIndex(inPlace.index, root, {
    analyzeContent: true,
    windowDays: 30,
    mutateInPlace: true,
  });
  assert.equal(aborted.diagnostics.bodyReads, 1);
  assert.equal(inPlace.index.visibleRecords.size, beforeSize + 1);
  rollbackInPlaceClaudeIndex(inPlace.index);
  assert.equal(inPlace.index.visibleRecords.size, beforeSize);

  const retried = await updateClaudeUsageIndex(inPlace.index, root, {
    analyzeContent: true,
    windowDays: 30,
    mutateInPlace: true,
  });
  assert.equal(retried.diagnostics.bodyReads, 1);
  assert.equal(retried.index.visibleRecords.size, beforeSize + 1);
  assert.equal(retried.index.aggregates.allTime.totalInputTokens, 100 + 200 + 300 + 400);
  commitInPlaceClaudeIndex(inPlace.index);
});

test('30-day cutoff expiry on one boundary file updates content analysis without revisiting untouched historical files', async (t) => {
  const previousNow = Date.now;
  let now = Date.parse('2026-12-14T12:00:00.000Z');
  Date.now = () => now;
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-cutoff-inc-'));
  t.after(() => {
    Date.now = previousNow;
    return rm(root, { recursive: true, force: true });
  });
  const project = path.join(root, 'projects', '-tmp-perf-proj');
  await mkdir(project, { recursive: true });

  const boundary = path.join(project, 'boundary.jsonl');
  await writeFile(
    boundary,
    [
      usageRow('b-exp', '2026-11-14T12:00:10.000Z', 100, 25, { toolId: 'tb1', toolName: 'Read' }),
      JSON.stringify({
        type: 'user',
        uuid: 'uuid-tb1-res',
        timestamp: '2026-11-14T12:00:11.000Z',
        cwd: '/tmp/perf-proj',
        message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: 'tb1', content: 'old file read' }] },
      }),
      usageRow('b-keep', '2026-11-14T12:30:00.000Z', 150, 35),
    ].join('\n') + '\n',
    'utf8',
  );
  const recentFiles: string[] = [];
  for (let i = 0; i < 20; i++) {
    const f = path.join(project, `recent-${String(i).padStart(2, '0')}.jsonl`);
    recentFiles.push(f);
    await writeFile(
      f,
      usageRow(`r-${i}`, new Date(Date.parse('2026-12-10T00:00:00.000Z') + i * 60_000).toISOString(), 80, 15) + '\n',
      'utf8',
    );
  }

  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { analyzeContent: true, windowDays: 30 });
  let untouchedCatReads = 0;
  for (const file of cold.index.files.values()) {
    if (file.path === boundary || !file.analysis) continue;
    const cat = file.analysis.cat;
    Object.defineProperty(file.analysis, 'cat', {
      configurable: true,
      get: () => {
        untouchedCatReads += 1;
        return cat;
      },
    });
  }

  // Advance clock past b-exp (2026-11-14T12:00:10Z) + tb1-res while keeping b-keep.
  now = Date.parse('2026-12-14T12:01:00.000Z');
  const warm = await updateClaudeUsageIndex(cold.index, root, {
    analyzeContent: true,
    windowDays: 30,
    mutateInPlace: true,
  });
  const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: true, windowDays: 30 });

  assert.equal(warm.diagnostics.bodyReads, 1);
  assert.equal(untouchedCatReads, 0, 'cutoff expiry on one boundary file must not rescan untouched files');
  assert.deepEqual(warm.contentAnalysis, full.contentAnalysis);
});

test('Claude index persists gzipped compact base snapshot, reads legacy plain JSON, and replays incremental deltas safely', async (t) => {
  const previousNow = Date.now;
  Date.now = () => Date.parse('2026-12-14T12:00:00.000Z');
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-delta-'));
  t.after(() => {
    Date.now = previousNow;
    return rm(root, { recursive: true, force: true });
  });
  const dataDir = path.join(root, 'claude-home');
  const storageDir = path.join(root, 'storage');
  const project = path.join(dataDir, 'projects', '-Users-secret-owner-delta-proj');
  await mkdir(project, { recursive: true });
  await mkdir(storageDir, { recursive: true });

  const fileA = path.join(project, 'a.jsonl');
  const fileB = path.join(project, 'b.jsonl');
  await writeFile(
    fileA,
    usageRow('a1', '2026-12-14T09:00:00.000Z', 100, 20, {
      toolId: 't-a1',
      toolName: 'Read',
      text: 'SECRET_ASSISTANT_CANARY_DELTA',
    }) + '\n' +
      JSON.stringify({
        type: 'user',
        uuid: 'uuid-prompt-secret',
        timestamp: '2026-12-14T09:00:01.000Z',
        cwd: '/Users/secret-owner/delta-proj',
        message: { role: 'user', content: 'SECRET_PROMPT_CANARY_DELTA' },
      }) + '\n',
    'utf8',
  );
  await writeFile(fileB, usageRow('b1', '2026-12-14T09:05:00.000Z', 200, 40) + '\n', 'utf8');

  const salt = 'delta-test-salt';
  const indexPath = claudeIndexStoragePath(storageDir, dataDir, salt);
  const deltaPath = claudeIndexDeltaPath(indexPath);

  // Verify canonical naming and orphan temp cleanup recognition for .delta files.
  assert.equal(claudeIndexCanonicalName(path.basename(deltaPath)), path.basename(indexPath));
  assert.equal(
    claudeIndexCanonicalName(`${path.basename(deltaPath)}.tmp-999-123e4567-e89b-12d3-a456-426614174000`),
    path.basename(indexPath),
  );
  const orphanDeltaTmp = `${deltaPath}.tmp-999999-123e4567-e89b-12d3-a456-426614174000`;
  await writeFile(orphanDeltaTmp, 'partial', 'utf8');
  const oldTime = new Date(Date.now() - 10 * 60_000);
  await utimes(orphanDeltaTmp, oldTime, oldTime);
  const sweep = await sweepOrphanedStorageArtifacts(storageDir, {
    throttleMs: 0,
    minAgeMs: 60_000,
    isProcessAlive: () => false,
  });
  assert.equal(sweep.removedFiles, 1);

  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), dataDir, {
    analyzeContent: true,
    windowDays: 30,
  });
  const serialized = serializeClaudeIndexV1(cold.index, salt);

  // Compact serialization omits redundant toolIdToName and deduplicates analysisAllUuids against seenUuids.
  const firstSerialized = Object.values(serialized.files)[0];
  assert.equal(firstSerialized.analysis?.toolIdToName, undefined);
  assert.deepEqual(firstSerialized.analysisAllUuids, []);

  // 1) Legacy plain UTF-8 JSON remains readable by loadClaudeIndex.
  await writeFile(indexPath, JSON.stringify(serialized), 'utf8');
  const legacyLoaded = await loadClaudeIndex(indexPath);
  assert.ok(legacyLoaded);
  assert.equal(Object.keys(legacyLoaded.files).length, 2);

  // 2) saveClaudeIndexAtomic writes gzip magic bytes (0x1f 0x8b) and stays compact.
  await saveClaudeIndexAtomic(indexPath, serialized);
  const baseRaw = await readFile(indexPath);
  assert.equal(baseRaw[0], 0x1f);
  assert.equal(baseRaw[1], 0x8b);
  const baseStatBefore = await stat(indexPath);

  // 3) Append to fileB and delete fileA -> appendClaudeIndexDelta writes ONLY delta without rewriting base!
  await appendFile(fileB, usageRow('b2', '2026-12-14T10:00:00.000Z', 350, 75) + '\n', 'utf8');
  await unlink(fileA);
  const warm = await updateClaudeUsageIndex(cold.index, dataDir, {
    analyzeContent: true,
    windowDays: 30,
    mutateInPlace: true,
  });
  assert.ok(warm.persistedChanges);
  const deltaStatus = await appendClaudeIndexDelta(indexPath, warm.index, salt, warm.persistedChanges);
  assert.equal(deltaStatus, 'appended');

  const baseStatAfter = await stat(indexPath);
  assert.equal(baseStatAfter.ino, baseStatBefore.ino, 'base snapshot was not rewritten during delta append');
  assert.equal(baseStatAfter.size, baseStatBefore.size);

  // Verify privacy canary zero-leak in .delta file.
  const deltaText = await readFile(deltaPath, 'utf8');
  assert.doesNotMatch(deltaText, /SECRET_PROMPT_CANARY_DELTA/);
  assert.doesNotMatch(deltaText, /SECRET_ASSISTANT_CANARY_DELTA/);
  assert.doesNotMatch(deltaText, /secret-owner/);
  assert.doesNotMatch(deltaText, /delta-proj/);

  // Simulate crash mid-write by appending a truncated line to .delta.
  await appendFile(deltaPath, '{"schemaVersion":1,"baseId":"trunc', 'utf8');

  // loadClaudeIndex replays valid delta lines, ignores truncated tail, and matches full index.
  const replayed = await loadClaudeIndex(indexPath);
  assert.ok(replayed);
  assert.equal(Object.keys(replayed.files).length, 1);
  const manifest = await scanUsageManifest([dataDir]);
  const restored = await restoreClaudeIndexFromDisk(replayed, manifest, salt, { probeMetadata: false });
  assert.equal(restored.matchedFiles, 1);
  assert.equal(restored.index.aggregates.allTime.totalInputTokens, 200 + 350);
  assert.equal(restored.index.aggregates.allTime.totalOutputTokens, 40 + 75);
  assert.deepEqual(restored.index.contentAnalysis, warm.contentAnalysis);

  // 4) Compaction threshold returns 'needs-compaction' and saveClaudeIndexAtomic clears .delta.
  const overLimit = await appendClaudeIndexDelta(
    indexPath,
    warm.index,
    salt,
    warm.persistedChanges,
    { maxDeltaBytes: 10 },
  );
  assert.equal(overLimit, 'needs-compaction');
  await saveClaudeIndexAtomic(indexPath, serializeClaudeIndexV1(warm.index, salt));
  await assert.rejects(() => stat(deltaPath), { code: 'ENOENT' });
});

test('refreshManifestForPaths stats only changed JSONL files and handles additions and deletions', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-targeted-manifest-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'projects', '-tmp-targeted');
  await mkdir(project, { recursive: true });

  const fileA = path.join(project, 'a.jsonl');
  const fileB = path.join(project, 'b.jsonl');
  const fileC = path.join(project, 'c.jsonl');
  await writeFile(fileA, usageRow('a1', '2026-12-14T10:00:00.000Z', 10, 5) + '\n', 'utf8');
  await writeFile(fileB, usageRow('b1', '2026-12-14T10:01:00.000Z', 20, 5) + '\n', 'utf8');

  const initial = await scanUsageManifest([root]);
  assert.equal(initial.entries.size, 2);
  const initialIndexA = initial.entries.get(fileA)!.discoveryIndex;

  await appendFile(fileA, usageRow('a2', '2026-12-14T10:02:00.000Z', 30, 5) + '\n', 'utf8');
  await unlink(fileB);
  await writeFile(fileC, usageRow('c1', '2026-12-14T10:03:00.000Z', 40, 5) + '\n', 'utf8');

  const statted: string[] = [];
  const countedIo: UsageFileSystem = {
    readdir: () => {
      throw new Error('targeted refresh must not readdir');
    },
    stat: async (p) => {
      statted.push(p);
      return stat(p);
    },
  };

  const next = await refreshManifestForPaths(
    initial,
    new Set([fileA, fileB, fileC, path.join(project, 'ignored.txt')]),
    countedIo,
  );
  assert.deepEqual(statted.sort(), [fileA, fileB, fileC].sort());
  assert.equal(next.entries.size, 2);
  assert.equal(next.entries.get(fileA)!.discoveryIndex, initialIndexA);
  assert.ok(next.entries.get(fileA)!.size > initial.entries.get(fileA)!.size);
  assert.equal(next.entries.has(fileB), false);
  assert.equal(next.entries.has(fileC), true);
});

test('ClaudeIndexClient terminates idle worker after idleTimeoutMs and respawns cleanly on next refresh', async () => {
  let spawned = 0;
  let terminated = 0;
  const factory = (): ClaudeWorkerLike => {
    spawned += 1;
    let onMessage: ((msg: ClaudeWorkerMessage) => void) | undefined;
    return {
      postMessage(request: ClaudeWorkerRequest) {
        if (request.type !== 'refresh') return;
        setImmediate(() => {
          onMessage?.({
            type: 'result',
            requestId: request.requestId,
            result: {
              persistedIndex: {
                schemaVersion: 1,
                salt: request.salt,
                timeZone: request.timeZone,
                analyzeContent: request.analyzeContent,
                windowDays: request.windowDays,
                analysisCutoffMs: 0,
                files: {},
              },
              manifestEntries: [],
              manifestScannedAtMs: Date.now(),
              manifestScanDurationMs: 0,
              runtimeHints: { cwdByEncodedDir: [], titlesByPath: [], taskByPath: [] },
              diagnostics: {
                filesDiscovered: 0,
                filesFailed: 0,
                bytesRead: 0,
                linesParsed: 0,
                readParseMs: 0,
                bodyReads: 0,
                aggregateMutations: 0,
                changed: { append: 0, rebuild: 0, move: 0, delete: 0 },
              },
              matchedFromDisk: 0,
              savedToDisk: false,
            },
          });
        });
      },
      on(event: 'message' | 'error' | 'exit', listener: any) {
        if (event === 'message') onMessage = listener;
        return this;
      },
      terminate() {
        terminated += 1;
        return Promise.resolve(0);
      },
    };
  };

  const client = new ClaudeIndexClient(factory, { idleTimeoutMs: 30 });
  try {
    const input = {
      dataDirectory: '/tmp/unused',
      indexPath: '',
      salt: 'idle-test',
      analyzeContent: false,
      windowDays: 30,
      timeZone: 'UTC',
      pricingBackend: 'anthropic' as const,
    };
    await client.refresh(input);
    assert.equal(spawned, 1);
    assert.equal(terminated, 0);

    await new Promise((resolve) => setTimeout(resolve, 75));
    assert.equal(terminated, 1, 'idle worker should be terminated automatically');

    await client.refresh(input);
    assert.equal(spawned, 2, 'subsequent refresh should respawn worker cleanly');
  } finally {
    await client.dispose();
  }
});
