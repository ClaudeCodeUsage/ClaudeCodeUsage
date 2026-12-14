import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  ACHIEVEMENT_V2_RECORD_FILE,
  AchievementRecordRepository,
} from '../achievementRecordStore';
import {
  appendClaudeIndexDelta,
  claudeIndexStoragePath,
  loadClaudeIndex,
  seedClaudeBaseHeader,
} from '../claudeIndexStorage';
import { ClaudeIndexClient } from '../claudeIndexClient';
import { createClaudeUsageIndex, updateClaudeUsageIndex } from '../claudeIncrementalIndex';
import { getTimezone } from '../timeZoneState';
import { immutableCodexAchievementFiles } from '../codexAchievementRevision';
import { acquireCodexIndexLease } from '../providers/codex/codexIndexLease';
import { CodexIndexClient, CodexWorkerLike } from '../providers/codex/codexIndexClient';
import { CodexWorkerRequest } from '../providers/codex/codexWorkerProtocol';
import {
  CodexFileAggregate,
  createEmptyCodexIndex,
  loadCodexIndex,
  saveCodexIndexAtomic,
  updateCodexIndex,
} from '../providers/codex/codexIndex';
import {
  CodexManifest,
  CodexPersistedManifest,
  diffCodexManifest,
} from '../providers/codex/codexManifest';
import {
  AntigravityIndexClient,
  AntigravityWorkerLike,
} from '../providers/antigravity/antigravityIndexClient';
import { AntigravityWorkerMessage, AntigravityWorkerRequest } from '../providers/antigravity/antigravityWorkerProtocol';
import {
  createEmptyAntigravityIndex,
  updateAntigravityIndex,
} from '../providers/antigravity/antigravityIndex';
import { scanAntigravityManifest } from '../providers/antigravity/antigravityDiscovery';
import { AntigravityProvider } from '../providers/antigravity/antigravityProvider';
import {
  antigravityQuotaCapturesFromLimits,
  QuotaObservationRepository,
} from '../quotaObservationStore';
import { ProviderLimitSnapshot } from '../providers/providerTypes';

test('seedClaudeBaseHeader allows host live delta append after worker saves base snapshot', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-seed-header-'));
  const dataDir = path.join(root, 'claude');
  const storageDir = path.join(root, 'storage');
  const projDir = path.join(dataDir, 'projects', '-workspace-seed');
  t.after(() => rm(root, { recursive: true, force: true }));
  await mkdir(projDir, { recursive: true });
  await mkdir(storageDir, { recursive: true });

  const file = path.join(projDir, 'session-1.jsonl');
  await writeFile(
    file,
    `${JSON.stringify({
      type: 'assistant',
      timestamp: '2026-12-10T10:00:00.000Z',
      requestId: 'req-1',
      message: { id: 'msg-1', model: 'claude-sonnet-4-6', usage: { input_tokens: 100, output_tokens: 20 } },
    })}\n`,
    'utf8',
  );

  const salt = 'seed-header-salt';
  const indexPath = claudeIndexStoragePath(storageDir, dataDir, salt);
  const client = new ClaudeIndexClient();
  t.after(() => client.dispose());

  // Worker saves the base snapshot in its own V8 isolate; host baseHeaderCache is cold.
  const workerResult = await client.refreshUnderLease({
    dataDirectory: dataDir,
    indexPath,
    salt,
    analyzeContent: false,
    windowDays: 30,
    timeZone: getTimezone(),
    pricingBackend: 'anthropic',
  });
  assert.ok(workerResult.persistedIndex.baseId, 'worker must stamp baseId on persistedIndex');
  await seedClaudeBaseHeader(indexPath, workerResult.persistedIndex);

  await writeFile(
    file,
    [
      JSON.stringify({
        type: 'assistant',
        timestamp: '2026-12-10T10:00:00.000Z',
        requestId: 'req-1',
        message: { id: 'msg-1', model: 'claude-sonnet-4-6', usage: { input_tokens: 100, output_tokens: 20 } },
      }),
      JSON.stringify({
        type: 'assistant',
        timestamp: '2026-12-10T10:01:00.000Z',
        requestId: 'req-2',
        message: { id: 'msg-2', model: 'claude-sonnet-4-6', usage: { input_tokens: 50, output_tokens: 10 } },
      }),
    ].join('\n') + '\n',
    'utf8',
  );

  const updated = await updateClaudeUsageIndex(createClaudeUsageIndex(), dataDir, {
    analyzeContent: false,
    windowDays: 30,
    mutateInPlace: true,
  });
  const status = await appendClaudeIndexDelta(indexPath, updated.index, salt, {
    upsertedPaths: [file],
    removedPaths: [],
  });
  assert.equal(status, 'appended', 'seeded host header cache should allow immediate delta append');

  const reloaded = await loadClaudeIndex(indexPath);
  assert.ok(reloaded);
  const entry = Object.values(reloaded.files)[0];
  assert.equal(entry.usage.length, 2);
});

test('AchievementRecordRepository.initialize fast-paths unchanged disk files without acquiring lease', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-ach-fastpath-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, ACHIEVEMENT_V2_RECORD_FILE);
  const repo = new AchievementRecordRepository(file);

  const initial = await repo.initialize([]);
  assert.equal(initial.schemaVersion, 2);

  // Hold the shared legacy lease externally: an unchanged fast-path read must
  // return immediately without blocking on or failing against the lease.
  const lease = await acquireCodexIndexLease(path.join(root, 'achievements-v1.json'));
  try {
    const fast = await repo.initialize([]);
    assert.deepEqual(fast, initial);
    assert.notEqual(fast, initial, 'cached store must return a defensive clone');
  } finally {
    await lease.release();
  }

  // External mutation via another repository invalidates the lstat identity cache.
  const peer = new AchievementRecordRepository(file);
  const mutated = await peer.append(initial.generation, [
    { id: 'sonnet-main', origin: 'history', recordedDay: null, timeZone: null },
  ]);
  const refreshed = await repo.initialize([]);
  assert.equal(refreshed.records.length, mutated.store.records.length);
  assert.equal(refreshed.records[0]?.id, 'sonnet-main');
});

test('QuotaObservationRepository Antigravity clear preserves Claude scope labels and no-op append skips lease', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-quota-ponytail-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const file = path.join(root, 'quota-observations-v2.json');
  const now = 1_780_000_000_000;
  const repo = new QuotaObservationRepository(file, 'quota-salt', () => now);

  const agLimit: ProviderLimitSnapshot = {
    provider: 'antigravity',
    limitId: 'gemini',
    limitName: 'Gemini Pro',
    observedAt: now - 60_000,
    source: 'cli-usage',
    confidence: 'last-observed',
    windows: [{ label: 'weekly', usedPercent: 25, windowMinutes: 10_080, resetsAt: now + 86_400_000 }],
  };
  const agCaptures = antigravityQuotaCapturesFromLimits([agLimit], 'refresh');

  await repo.append(
    [
      {
        provider: 'claude',
        periodType: 'seven-day',
        observedAt: now - 120_000,
        resetAt: now + 86_400_000,
        usedFraction: 0.4,
        stableIdentitySignal: 'claude-acct-1',
        accountAttribution: 'verified-local-signal',
        sourceWindowId: 'seven_day_opus',
        source: 'claude-official-api',
        confidence: 'high',
        captureReason: 'refresh',
      },
      ...agCaptures,
    ],
    { scopeLabels: ['seven_day_opus'] },
  );

  // Warm identical no-op append must skip the filesystem lease completely.
  const lease = await acquireCodexIndexLease(file);
  try {
    const repeated = await repo.append(agCaptures);
    assert.equal(repeated.observations.length, 2);
  } finally {
    await lease.release();
  }

  // Clearing only Antigravity observations must keep Claude's shared scope labels
  // and refresh the read-only snapshot returned by loadIfChanged().
  await repo.clear({ provider: 'antigravity' });
  assert.deepEqual(await repo.loadScopeLabels(), ['seven_day_opus']);
  const afterClear = await repo.loadIfChanged();
  assert.equal(afterClear.observations.length, 1);
  assert.equal(afterClear.observations[0]?.provider, 'claude');
});

test('AntigravityIndexClient auto-terminates idle worker and rejects active refresh on unexpected exit', async () => {
  let spawned = 0;
  let terminated = 0;
  let lastEmitter: EventEmitter | null = null;
  let mode: 'reply' | 'exit' = 'reply';

  const factory = (): AntigravityWorkerLike => {
    spawned += 1;
    const emitter = new EventEmitter();
    lastEmitter = emitter;
    const worker: AntigravityWorkerLike = {
      postMessage(request: AntigravityWorkerRequest) {
        if (request.type !== 'refresh') return;
        setImmediate(() => {
          if (mode === 'exit') {
            emitter.emit('exit', 1);
            return;
          }
          const msg: AntigravityWorkerMessage = {
            type: 'result',
            requestId: request.requestId,
            result: {
              index: createEmptyAntigravityIndex(request.salt),
              indexChanged: false,
              bodyReads: 0,
              failedFiles: 0,
              metadataMs: 0,
              parseMs: 0,
            },
          };
          emitter.emit('message', msg);
        });
      },
      on(event: 'message' | 'error' | 'exit', listener: any) {
        emitter.on(event, listener);
        return this;
      },
      terminate() {
        terminated += 1;
        return Promise.resolve(0);
      },
    };
    return worker;
  };

  const client = new AntigravityIndexClient(factory, { idleTimeoutMs: 30 });
  try {
    const input = { roots: ['/tmp/unused'], indexPath: '', salt: 'ag-idle' };
    await client.refresh(input);
    assert.equal(spawned, 1);
    assert.equal(terminated, 0);

    await new Promise((resolve) => setTimeout(resolve, 75));
    assert.equal(terminated, 1, 'idle Antigravity worker should auto-terminate');

    mode = 'exit';
    await assert.rejects(client.refresh(input), { code: 'worker-failed' });
    assert.equal(spawned, 2);
    assert.ok(lastEmitter);
  } finally {
    await client.dispose();
  }
});

test('Antigravity tail read falls back to full scan when file is truncated mid-read, and provider keeps quota errorCode', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-ag-tail-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const logDir = path.join(root, 'conv-1', '.system_generated', 'logs');
  await mkdir(logDir, { recursive: true });
  const transcript = path.join(logDir, 'transcript.jsonl');

  const row1 = JSON.stringify({
    step_index: 1,
    timestamp: '2026-12-10T10:00:00.000Z',
    role: 'user',
    text: 'hello',
  });
  const row2 = JSON.stringify({
    step_index: 2,
    timestamp: '2026-12-10T10:00:05.000Z',
    role: 'assistant',
    model: 'gemini-3-pro',
    usage: { input_tokens: 120, output_tokens: 40 },
  });
  const initialBody = `${row1}\n${row2}\n`;
  await writeFile(transcript, initialBody, 'utf8');

  const salt = 'ag-tail-salt';
  const manifest1 = await scanAntigravityManifest([root], salt);
  const first = await updateAntigravityIndex(createEmptyAntigravityIndex(salt), manifest1);
  const key = manifest1.files[0]!.fileKey;
  assert.equal(first.index.files[key]!.byteOffset, Buffer.byteLength(initialBody));

  // Simulate manifest showing growth while file on disk was truncated before tail read.
  const staleManifest = {
    ...manifest1,
    files: [{ ...manifest1.files[0]!, size: Buffer.byteLength(initialBody) + 64, mtimeMs: manifest1.files[0]!.mtimeMs + 1000 }],
  };
  const shorterBody = `${row1}\n`;
  await writeFile(transcript, shorterBody, 'utf8');

  const second = await updateAntigravityIndex(first.index, staleManifest);
  assert.ok(second.index.files[key]!.byteOffset <= second.index.files[key]!.size);
  assert.equal(second.index.files[key]!.size, Buffer.byteLength(shorterBody));

  // AntigravityProvider preserves quotaErrorCode alongside cached limits and skips redundant persists.
  const cachedLimit: ProviderLimitSnapshot = {
    provider: 'antigravity',
    limitId: 'gemini',
    limitName: 'Gemini Pro',
    observedAt: 1_780_000_000_000,
    source: 'cli-usage',
    confidence: 'last-observed',
    windows: [{ label: 'weekly', usedPercent: 30, windowMinutes: 10_080 }],
  };
  let persistCalls = 0;
  let fetchStep = 0;
  const provider = new AntigravityProvider(
    {
      enabled: true,
      dataDirectory: root,
      indexPath: path.join(root, 'ag-index.json'),
      salt,
      quotaEnabled: true,
    },
    undefined,
    async () => {
      fetchStep += 1;
      if (fetchStep <= 2) {
        return { limits: [cachedLimit], primary: cachedLimit };
      }
      return { limits: [cachedLimit], primary: cachedLimit, errorCode: 'cli-timeout' };
    },
  );
  t.after(() => provider.dispose());

  const sharing = { onQuotaFetched: async () => { persistCalls += 1; } };
  const r1 = await provider.refresh({ quotaSharing: sharing });
  const r2 = await provider.refresh({ quotaSharing: sharing });
  const r3 = await provider.refresh({ quotaSharing: sharing });
  assert.equal(persistCalls, 1, 'same observedAt cooldown hit and error fallback must not re-persist');
  assert.equal(r1.snapshot.quotaErrorCode, undefined);
  assert.equal(r2.snapshot.quotaErrorCode, undefined);
  assert.equal(r3.snapshot.quotaErrorCode, 'cli-timeout');
  assert.equal(r3.snapshot.limits.length, 1);
});

test('CodexIndexClient rejects on unexpected worker exit without hanging', async () => {
  class ExitingWorker extends EventEmitter implements CodexWorkerLike {
    postMessage(request: CodexWorkerRequest): void {
      if (request.type === 'refresh') {
        setImmediate(() => this.emit('exit', 1));
      }
    }
    terminate(): Promise<number> {
      return Promise.resolve(0);
    }
  }

  const client = new CodexIndexClient(() => new ExitingWorker());
  try {
    await assert.rejects(
      client.refresh({
        codexHome: '/tmp/unused',
        indexPath: '/tmp/unused/index.json',
        salt: 'codex-exit-salt',
        timeZone: 'UTC',
      }),
      { code: 'worker-failed' },
    );
  } finally {
    await client.dispose();
  }
});

test('Codex moved+truncated manifest detection, symlink index guard, and incremental frozen files', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-codex-ponytail-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  const prevManifest: CodexPersistedManifest = {
    oldKey: { fileKey: 'oldKey', sourceArea: 'sessions', size: 500, mtimeMs: 1000, dev: 1, ino: 42 },
  };
  const nextManifest: CodexPersistedManifest = {
    newKey: { fileKey: 'newKey', sourceArea: 'archive', size: 120, mtimeMs: 2000, dev: 1, ino: 42 },
  };
  const diff = diffCodexManifest(prevManifest, nextManifest);
  assert.deepEqual(diff.moved, [{ fromKey: 'oldKey', toKey: 'newKey' }]);
  assert.deepEqual(diff.truncated, ['newKey']);

  // Verify loadCodexIndex rejects symlinks without following or quarantining them.
  const target = path.join(root, 'real-codex-index.json');
  const link = path.join(root, 'link-codex-index.json');
  await saveCodexIndexAtomic(target, createEmptyCodexIndex('UTC'));
  await symlink(target, link);
  await assert.rejects(loadCodexIndex(link, 'UTC'), /non-regular/i);

  // Verify updateCodexIndex self-heals contribution.offset > entry.size.
  const logFile = path.join(root, 'session.jsonl');
  const line = `${JSON.stringify({
    timestamp: '2026-12-10T10:00:00.000Z',
    type: 'event_msg',
    payload: {
      type: 'token_count',
      info: {
        last_token_usage: { input_tokens: 20, cached_input_tokens: 0, output_tokens: 5, reasoning_output_tokens: 0, total_tokens: 25 },
      },
    },
  })}\n`;
  await writeFile(logFile, line, 'utf8');
  const actualSize = Buffer.byteLength(line);
  const manifest: CodexManifest = {
    files: [
      {
        fileKey: 'file-a',
        absolutePath: logFile,
        nonPersisted: true,
        sourceArea: 'sessions',
        size: actualSize,
        mtimeMs: 2000,
        dev: 1,
        ino: 99,
      },
    ],
    persistable: {
      'file-a': {
        fileKey: 'file-a',
        sourceArea: 'sessions',
        size: actualSize,
        mtimeMs: 2000,
        dev: 1,
        ino: 99,
      },
    },
  };
  const base = await updateCodexIndex(createEmptyCodexIndex('UTC'), manifest, {
    salt: 'self-heal-salt',
    timeZone: 'UTC',
    asOfDay: '2026-12-10',
  });
  // Artificially set offset past entry.size while keeping manifest metadata equal.
  base.index.files['file-a']!.offset = actualSize + 100;
  const healed = await updateCodexIndex(base.index, manifest, {
    salt: 'self-heal-salt',
    timeZone: 'UTC',
    asOfDay: '2026-12-10',
  });
  assert.equal(healed.index.files['file-a']!.offset, actualSize);

  // Verify immutableCodexAchievementFiles reuses unchanged frozen file references.
  const makeAgg = (key: string, input: number): CodexFileAggregate => ({
    session: { sessionKey: key, role: 'root', startedAt: 1000, endedAt: 2000 },
    total: { inputTotal: input, cachedInput: 0, outputTotal: 10, reasoningOutput: 0 },
    byModel: {},
    byEffort: {},
    byDay: {},
    structural: { patchCalls: 0, toolCalls: 0, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 0 },
  });
  const firstFrozen = immutableCodexAchievementFiles([makeAgg('s1', 100), makeAgg('s2', 200)]);
  const secondFrozen = immutableCodexAchievementFiles(
    [makeAgg('s1', 100), makeAgg('s2', 350)],
    firstFrozen,
  );
  assert.equal(secondFrozen[0], firstFrozen[0], 'unchanged frozen file should be reused by reference');
  assert.notEqual(secondFrozen[1], firstFrozen[1]);
  assert.equal(secondFrozen[1].total.inputTotal, 350);
});
