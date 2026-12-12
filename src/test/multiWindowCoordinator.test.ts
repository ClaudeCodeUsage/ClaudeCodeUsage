import { test, type TestContext } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs';
import * as fsp from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { Worker } from 'node:worker_threads';

import { ClaudeIndexClient } from '../claudeIndexClient';
import {
  MultiWindowCoordinator,
  isAuthoritativeRefreshTrigger,
  isFingerprintFresh,
  readFileFingerprint,
} from '../multiWindowCoordinator';
import {
  CodexIndexLeaseBusyError,
  CodexIndexLeaseCancelledError,
  acquireCodexIndexLease,
} from '../providers/codex/codexIndexLease';
import { CodexIndexClient } from '../providers/codex/codexIndexClient';
import { CodexProvider } from '../providers/codex/codexProvider';
import { createEmptyCodexIndex, saveCodexIndexAtomic } from '../providers/codex/codexIndex';
import { AntigravityIndexClient } from '../providers/antigravity/antigravityIndexClient';
import { AntigravityProvider } from '../providers/antigravity/antigravityProvider';
import { createEmptyAntigravityIndex } from '../providers/antigravity/antigravityIndex';
import { saveAntigravityIndexAtomic } from '../providers/antigravity/antigravityIndexStorage';
import {
  QuotaObservationRepository,
  antigravityQuotaCapturesFromLimits,
  createEmptyQuotaObservationStore,
  latestAntigravityQuotaLimits,
} from '../quotaObservationStore';
import { ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS, serializeTranscriptLines } from './antigravityFixtures';
import { ClaudeQuotaPaceSource } from '../quotaPaceSource';
import { sweepOrphanedStorageArtifacts } from '../storageCleanup';
import { ResourceOwnershipRegistry } from '../resourceOwnership';
import type { ClaudeApiUsageResponse } from '../types';
import type { ProviderLimitSnapshot } from '../providers/providerTypes';

function loadExtensionModule(): typeof import('../extension') {
  const moduleLoader = require('node:module') as {
    _load: (request: string, parent: unknown, isMain: boolean) => unknown;
  };
  const originalLoad = moduleLoader._load;
  const vscodeStub: any = new Proxy(function () {}, {
    get: (_target, property) => {
      if (property === 'then' || property === 'workspaceFolders') return undefined;
      return vscodeStub;
    },
    apply: () => vscodeStub,
    construct: () => vscodeStub,
  });
  moduleLoader._load = function (request, parent, isMain): unknown {
    if (request === 'vscode') return vscodeStub;
    return Reflect.apply(originalLoad, this, [request, parent, isMain]);
  };
  try {
    return require('../extension') as typeof import('../extension');
  } finally {
    moduleLoader._load = originalLoad;
  }
}

const { ClaudeCodeUsageExtension } = loadExtensionModule();
const { ClaudeApiClient } = require('../claudeApiClient') as typeof import('../claudeApiClient');

async function makeTempDir(t: TestContext, prefix: string): Promise<string> {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), prefix));
  t.after(async () => {
    await fsp.rm(dir, { recursive: true, force: true });
  });
  return dir;
}

test('readFileFingerprint rejects missing files and symlinks and isFingerprintFresh enforces freshness window', async (t) => {
  const dir = await makeTempDir(t, 'ccu-mw-fp-');
  const filePath = path.join(dir, 'index.json');
  const linkPath = path.join(dir, 'link.json');

  assert.equal(await readFileFingerprint(filePath), null);
  await fsp.writeFile(filePath, '{"ok":true}', 'utf8');
  await fsp.symlink(filePath, linkPath);

  const fp = await readFileFingerprint(filePath);
  assert.ok(fp);
  assert.match(fp.fingerprint, /^\d+:\d+:\d+:\d+(?:\.\d+)?$/);
  assert.equal(await readFileFingerprint(linkPath), null, 'symlinks must never be fingerprinted');

  assert.equal(isFingerprintFresh(fp, fp.mtimeMs + 1_000, 15_000), true);
  assert.equal(isFingerprintFresh(fp, fp.mtimeMs + 16_000, 15_000), false);
  assert.equal(isFingerprintFresh(fp, fp.mtimeMs - 10_000, 15_000), false);
  assert.equal(isAuthoritativeRefreshTrigger('manual'), true);
  assert.equal(isAuthoritativeRefreshTrigger('calibration'), true);
  assert.equal(isAuthoritativeRefreshTrigger('poll'), false);
  assert.equal(isAuthoritativeRefreshTrigger('startup'), false);
});

test('two concurrent windows on one persisted index spawn only 1 leader worker and the follower adopts from disk', async (t) => {
  const dir = await makeTempDir(t, 'ccu-mw-dual-');
  const indexPath = path.join(dir, 'claude-index-v1-abc.json');
  const winA = new MultiWindowCoordinator();
  const winB = new MultiWindowCoordinator();

  let workerSpawns = 0;
  let adoptCount = 0;
  const runWindow = (coord: MultiWindowCoordinator) =>
    coord.coordinateIndexRefresh<{ value: number }>({
      indexPath,
      authoritative: false,
      freshnessMs: 15_000,
      followerWaitMs: 5_000,
      retryDelayMs: 10,
      tryAdopt: async () => {
        adoptCount += 1;
        const raw = await fsp.readFile(indexPath, 'utf8');
        return JSON.parse(raw) as { value: number };
      },
      runLeader: async () => {
        workerSpawns += 1;
        await new Promise((resolve) => setTimeout(resolve, 60));
        await fsp.writeFile(indexPath, JSON.stringify({ value: 42 }), 'utf8');
        return { result: { value: 42 }, verified: true, savedToDisk: true };
      },
    });

  const [resA, resB] = await Promise.all([runWindow(winA), runWindow(winB)]);

  assert.equal(workerSpawns, 1, 'exactly 1 worker should run across 2 concurrent windows');
  assert.equal(adoptCount, 1, 'follower must adopt the freshly persisted index');
  assert.deepEqual([resA.result.value, resB.result.value], [42, 42]);
  assert.equal(Number(resA.adopted) + Number(resB.adopted), 1);
  assert.deepEqual(
    (await fsp.readdir(dir)).sort(),
    ['claude-index-v1-abc.json'],
    'transient coord lease directory must be cleaned up after completion',
  );
});

test('a quota success published before lease acquisition is adopted without another fetch', async (t) => {
  const dir = await makeTempDir(t, 'ccu-mw-quota-ready-');
  const coordinator = new MultiWindowCoordinator();
  let leaderRuns = 0;
  const result = await coordinator.coordinateQuotaFetch({
    leaseTargetPath: path.join(dir, 'quota-observations-v2.json.coord'),
    authoritative: false,
    tryAdoptShared: async () => 'peer-success',
    runLeader: async () => {
      leaderRuns += 1;
      return 'unexpected duplicate';
    },
  });
  assert.equal(result.result, 'peer-success');
  assert.equal(result.adopted, true);
  assert.equal(leaderRuns, 0);
});

test('a timed-out follower cannot start an unleased index scan or quota fetch', async (t) => {
  const dir = await makeTempDir(t, 'ccu-mw-busy-');
  const indexPath = path.join(dir, 'codex-index-v1-busy.json');
  const leaseTargetPath = path.join(dir, 'quota-observations-v2.json.coord');
  const leases = await Promise.all([acquireCodexIndexLease(`${indexPath}.coord`), acquireCodexIndexLease(leaseTargetPath)]);
  t.after(() => Promise.all(leases.map((lease) => lease.release())));
  const coordinator = new MultiWindowCoordinator();
  const neverLead = async (): Promise<never> => assert.fail('peer still holds its lease');

  await assert.rejects(coordinator.coordinateIndexRefresh({
    indexPath,
    authoritative: false,
    followerWaitMs: 0,
    tryAdopt: async () => null,
    runLeader: neverLead,
  }), CodexIndexLeaseBusyError);
  const quota = await coordinator.coordinateQuotaFetch({
    leaseTargetPath,
    authoritative: false,
    followerWaitMs: 0,
    tryAdoptShared: async () => null,
    runLeader: neverLead,
  });
  assert.equal(quota.result, null);
});

test('manual and calibration triggers are authoritative and never skip via follower reuse', async (t) => {
  const dir = await makeTempDir(t, 'ccu-mw-auth-');
  const indexPath = path.join(dir, 'claude-index-v1-auth.json');
  await fsp.writeFile(indexPath, JSON.stringify({ value: 1 }), 'utf8');

  const winB = new MultiWindowCoordinator();
  let leaderCalls = 0;
  let adoptCalls = 0;

  for (const trigger of ['manual', 'calibration'] as const) {
    const out = await winB.coordinateIndexRefresh({
      indexPath,
      authoritative: isAuthoritativeRefreshTrigger(trigger),
      freshnessMs: 60_000,
      tryAdopt: async () => {
        adoptCalls += 1;
        return { value: 1 };
      },
      runLeader: async () => {
        leaderCalls += 1;
        await fsp.writeFile(indexPath, JSON.stringify({ value: leaderCalls + 10 }), 'utf8');
        return { result: { value: leaderCalls + 10 }, verified: true, savedToDisk: true };
      },
    });
    assert.equal(out.role, 'leader');
    assert.equal(out.adopted, false);
  }
  assert.equal(leaderCalls, 2);
  assert.equal(adoptCalls, 0);
});

test('stale or dead leader coord lease is recovered immediately without blocking', async (t) => {
  const dir = await makeTempDir(t, 'ccu-mw-stale-');
  const indexPath = path.join(dir, 'codex-index-v1-stale.json');
  const lockPath = `${indexPath}.coord.lock`;
  await fsp.mkdir(lockPath, { recursive: true });
  await fsp.writeFile(
    path.join(lockPath, 'dead-token'),
    JSON.stringify({ pid: 999999, token: 'dead-token', createdAt: 1_000 }),
    'utf8',
  );

  const coord = new MultiWindowCoordinator();
  let ranLeader = false;
  const res = await coord.coordinateIndexRefresh({
    indexPath,
    authoritative: false,
    isProcessAlive: (pid) => pid === process.pid,
    tryAdopt: async () => null,
    runLeader: async () => {
      ranLeader = true;
      await fsp.writeFile(indexPath, JSON.stringify({ ok: true }), 'utf8');
      return { result: { ok: true }, verified: true, savedToDisk: true };
    },
  });
  assert.equal(ranLeader, true);
  assert.equal(res.role, 'leader');
  assert.equal(fs.existsSync(lockPath), false);
});

test('storage cleanup reaps abandoned published coordination leases and preserves live ones', async (t) => {
  const dir = await makeTempDir(t, 'ccu-mw-orphans-');
  const token = '929dd915-3c09-4aad-a36b-b10354b107ee';
  const paths = [
    path.join(dir, 'claude-index-v1-abcd.json.coord.lock'),
    path.join(dir, 'quota-observations-v2.json.agy.coord.lock'),
  ];
  await Promise.all(paths.map(async (lockPath, index) => {
    await fsp.mkdir(lockPath);
    await fsp.writeFile(path.join(lockPath, token), JSON.stringify({
      pid: index + 101, token, createdAt: Date.now() - 60_000,
    }));
  }));
  const result = await sweepOrphanedStorageArtifacts(dir, {
    minAgeMs: 0,
    throttleMs: 0,
    now: Date.now() + 50,
    isProcessAlive: (pid) => pid === 102,
  });
  assert.equal(result.removedDirs, 1);
  assert.equal(fs.existsSync(paths[0]), false);
  assert.equal(fs.existsSync(paths[1]), true);
});

test('cancelled follower exits cleanly without spawning a leader worker', async (t) => {
  const dir = await makeTempDir(t, 'ccu-mw-cancel-');
  const indexPath = path.join(dir, 'antigravity-index-v1-cancel.json');
  const held = await acquireCodexIndexLease(`${indexPath}.coord`);
  try {
    let cancelled = false;
    let leaderRuns = 0;
    const coord = new MultiWindowCoordinator();
    setTimeout(() => {
      cancelled = true;
    }, 30);
    await assert.rejects(
      coord.coordinateIndexRefresh({
        indexPath,
        authoritative: false,
        followerWaitMs: 5_000,
        retryDelayMs: 10,
        shouldCancel: () => cancelled,
        tryAdopt: async () => null,
        runLeader: async () => {
          leaderRuns += 1;
          return { result: 'nope', verified: true };
        },
      }),
      CodexIndexLeaseCancelledError,
    );
    assert.equal(leaderRuns, 0);
  } finally {
    await held.release();
  }
});

test('CodexProvider and AntigravityProvider adopt freshly persisted snapshots across peer windows with 0 extra workers', async (t) => {
  const dir = await makeTempDir(t, 'ccu-mw-providers-');

  // 1. CodexProvider dual-window adoption
  const codexHome = path.join(dir, 'codex-home');
  await fsp.mkdir(path.join(codexHome, 'sessions'), { recursive: true });
  const codexIndexPath = path.join(dir, 'codex-index-v1-peer.json');
  const completeCodexIndex = createEmptyCodexIndex('UTC');
  completeCodexIndex.coverage.complete = true;
  completeCodexIndex.coverage.identity.complete = true;
  completeCodexIndex.coverage.period.last7Days.complete = true;
  completeCodexIndex.coverage.period.last30Days.complete = true;
  completeCodexIndex.coverage.period.allTime.complete = true;

  let codexWorkerCalls = 0;
  const makeCodexProvider = () =>
    new CodexProvider(
      {
        enabled: true,
        codexHome,
        indexPath: codexIndexPath,
        salt: 'codex-salt',
        timeZone: 'UTC',
        profile: 'background',
      },
      () => ({
        refresh: async () => {
          codexWorkerCalls += 1;
          await new Promise((r) => setTimeout(r, 40));
          await saveCodexIndexAtomic(codexIndexPath, completeCodexIndex);
          return {
            index: completeCodexIndex,
            indexChanged: true,
            bodyReads: 1,
            failedFiles: 0,
            metadataMs: 1,
            parseMs: 1,
            migration: { pending: false },
          } as any;
        },
        dispose: async () => undefined,
      }),
    );

  const codexWinA = makeCodexProvider();
  const codexWinB = makeCodexProvider();
  const coordA = new MultiWindowCoordinator();
  const coordB = new MultiWindowCoordinator();
  t.after(async () => {
    await codexWinA.dispose();
    await codexWinB.dispose();
  });

  const runCodex = (coord: MultiWindowCoordinator, provider: CodexProvider) =>
    coord.coordinateIndexRefresh({
      indexPath: provider.indexPath,
      authoritative: false,
      retryDelayMs: 10,
      tryAdopt: () => provider.adoptPersistedSnapshot(),
      runLeader: async () => ({
        result: await provider.refresh('background'),
        verified: true,
        savedToDisk: true,
      }),
    });

  const [cResA, cResB] = await Promise.all([
    runCodex(coordA, codexWinA),
    runCodex(coordB, codexWinB),
  ]);
  assert.equal(codexWorkerCalls, 1, 'dual Codex windows must spawn only 1 worker');
  assert.equal(Number(cResA.adopted) + Number(cResB.adopted), 1);
  const followerCodex = cResA.adopted ? cResA.result : cResB.result;
  assert.equal(followerCodex.outcome, 'success');
  assert.equal(followerCodex.snapshot.currentManifestVerified, false);

  // 2. AntigravityProvider dual-window index + quota adoption
  const agIndexPath = path.join(dir, 'antigravity-index-v1-peer.json');
  const quotaStorePath = path.join(dir, 'quota-observations-v2.json');
  const agSalt = 'ag-salt';
  const quotaSalt = 'quota-salt';
  const agIndex = createEmptyAntigravityIndex(agSalt);
  agIndex.coverage.complete = true;
  const now = Date.now();
  const agLimits: ProviderLimitSnapshot[] = [
    {
      provider: 'antigravity',
      limitId: 'gemini-models',
      limitName: 'Gemini Models',
      observedAt: now,
      source: 'cli-usage',
      windows: [
        { label: '5h', usedPercent: 25, windowMinutes: 300, resetsAt: now + 3 * 3_600_000 },
        { label: 'weekly', usedPercent: 40, windowMinutes: 10_080, resetsAt: now + 5 * 86_400_000 },
      ],
      confidence: 'last-observed',
    },
  ];
  let agWorkerCalls = 0;
  let agCliCalls = 0;

  const makeAgWindow = () => {
    const repo = new QuotaObservationRepository(quotaStorePath, quotaSalt);
    const coord = new MultiWindowCoordinator();
    const provider = new AntigravityProvider(
      { enabled: true, indexPath: agIndexPath, salt: agSalt, quotaEnabled: true },
      {
        refresh: async () => {
          agWorkerCalls += 1;
          await new Promise((r) => setTimeout(r, 40));
          await saveAntigravityIndexAtomic(agIndexPath, agIndex);
          return { index: agIndex, indexChanged: true, bodyReads: 1, failedFiles: 0, metadataMs: 1, parseMs: 1 };
        },
        dispose: async () => undefined,
      },
      async () => {
        agCliCalls += 1;
        await new Promise((r) => setTimeout(r, 30));
        return { limits: agLimits, primary: agLimits[0] };
      },
    );
    const adoptSharedQuota = async () => {
      const store = await repo.loadIfChanged();
      const shared = latestAntigravityQuotaLimits(store, quotaSalt);
      if (!shared || Date.now() - shared.observedAt >= 5 * 60_000) return null;
      return { limits: shared.limits, primary: shared.primary };
    };
    const quotaSharing = {
      adoptSharedQuota,
      onQuotaFetched: async (limits: ProviderLimitSnapshot[]) => {
        await repo.append(antigravityQuotaCapturesFromLimits(limits, 'refresh'));
      },
      coordinateQuotaFetch: <T,>(runLeader: () => Promise<T | null>) =>
        coord.coordinateQuotaFetch<T>({
          leaseTargetPath: `${repo.storagePath}.agy.coord`,
          authoritative: false,
          retryDelayMs: 10,
          tryAdoptShared: adoptSharedQuota as () => Promise<T | null>,
          runLeader,
        }),
    };
    return {
      provider,
      run: () =>
        coord.coordinateIndexRefresh({
          indexPath: provider.indexPath,
          authoritative: false,
          retryDelayMs: 10,
          tryAdopt: () => provider.adoptPersistedSnapshot({ profile: 'background', quotaEnabled: true, quotaSharing }),
          runLeader: async () => ({
            result: await provider.refresh({ profile: 'background', quotaEnabled: true, quotaSharing }),
            verified: true,
            savedToDisk: true,
          }),
        }),
    };
  };

  const agWinA = makeAgWindow();
  const agWinB = makeAgWindow();
  t.after(async () => {
    await agWinA.provider.dispose();
    await agWinB.provider.dispose();
  });

  const [agResA, agResB] = await Promise.all([agWinA.run(), agWinB.run()]);
  assert.equal(agWorkerCalls, 1, 'dual Antigravity windows must spawn only 1 index worker');
  assert.equal(agCliCalls, 1, 'dual Antigravity windows must invoke agy CLI only once');
  assert.equal(agResA.result.snapshot.limits.length, 1);
  assert.equal(agResB.result.snapshot.limits.length, 1);
  assert.deepEqual(
    agResB.result.snapshot.limits[0].windows.map((w) => [w.label, w.usedPercent]),
    [['5h', 25], ['weekly', 40]],
  );
});

test('two concurrent windows calling maybeFetchUsageLimits send only 1 OAuth request and follower sets usageLimitsShared=true', async (t) => {
  const dir = await makeTempDir(t, 'ccu-mw-claude-quota-');
  const profileDir = path.join(dir, 'profile');
  const storageDir = path.join(dir, 'storage');
  await fsp.mkdir(profileDir, { recursive: true });
  await fsp.mkdir(storageDir, { recursive: true });
  await fsp.writeFile(
    path.join(profileDir, '.credentials.json'),
    JSON.stringify({
      claudeAiOauth: {
        accessToken: 'fixture-access-concurrent',
        refreshToken: 'fixture-refresh-concurrent',
        expiresAt: Date.now() + 86_400_000,
      },
    }),
    'utf8',
  );
  const storeFile = path.join(storageDir, 'quota-observations-v2.json');
  const salt = 'mw-claude-quota-salt';
  let totalHttpRequests = 0;

  const payload: ClaudeApiUsageResponse = {
    limits: [
      { kind: 'session', group: 'session', percent: 44, resets_at: new Date(Date.now() + 3 * 3_600_000).toISOString(), scope: null, is_active: false },
      { kind: 'weekly_all', group: 'weekly', percent: 18, resets_at: new Date(Date.now() + 72 * 3_600_000).toISOString(), scope: null, is_active: true },
    ],
  };

  const makeWindow = () => {
    const client = new ClaudeApiClient(null, profileDir, salt) as any;
    client.callUsageApi = async () => {
      totalHttpRequests += 1;
      await new Promise((resolve) => setTimeout(resolve, 60));
      return { status: 200, body: JSON.stringify(payload) };
    };
    const ext = Object.create(ClaudeCodeUsageExtension.prototype) as any;
    Object.assign(ext, {
      disposed: false,
      apiClient: client,
      claudeProfileGeneration: 0,
      quotaFingerprintSalt: salt,
      quotaObservationRepository: new QuotaObservationRepository(storeFile, salt),
      quotaObservationStore: createEmptyQuotaObservationStore(),
      claudeWeeklyQuotaHistory: [],
      claudeQuotaPaceSource: new ClaudeQuotaPaceSource(),
      resourceOwnership: new ResourceOwnershipRegistry(),
      activeQuotaNetworks: new Map(),
      codexView: null,
      cache: {
        usageLimits: null,
        usageLimitsShared: false,
        usageLimitsLastUpdate: new Date(0),
        usageLimitsBackoffUntil: new Date(0),
        usageLimitsFailStreak: 0,
      },
      settings: { get: () => true },
      outputChannel: { appendLine: () => undefined },
      webviewProvider: { updateWeeklyQuotaHistory: () => undefined },
      isActive: () => false,
    });
    return ext;
  };

  const win1 = makeWindow();
  const win2 = makeWindow();
  const [r1, r2] = await Promise.all([
    win1.maybeFetchUsageLimits({ usageLimitTracking: true }),
    win2.maybeFetchUsageLimits({ usageLimitTracking: true }),
  ]);

  assert.ok(r1);
  assert.ok(r2);
  assert.equal(totalHttpRequests, 1, 'concurrent windows must issue exactly 1 OAuth quota fetch');
  assert.equal(
    Number(win1.cache.usageLimitsShared === true) + Number(win2.cache.usageLimitsShared === true),
    1,
    'exactly one window must adopt as follower with usageLimitsShared = true',
  );
  assert.deepEqual(
    (await fsp.readdir(storageDir)).sort(),
    ['quota-observations-v2.json'],
    'no lingering coord lock directories after concurrent quota refresh',
  );
});

test('concurrent ClaudeIndexClient instances spawn only 1 background Worker and adopt the shared disk index', async (t) => {
  const dir = await makeTempDir(t, 'ccu-coord-claude-worker-');
  const claudeDir = path.join(dir, 'claude-data', 'projects', 'demo');
  const storageDir = path.join(dir, 'global-storage');
  await fsp.mkdir(claudeDir, { recursive: true });
  await fsp.mkdir(storageDir, { recursive: true });
  const entry = JSON.stringify({
    type: 'assistant',
    timestamp: '2026-07-20T10:00:00.000Z',
    sessionId: 'sess-dual-1',
    cwd: '/tmp/demo',
    message: {
      id: 'msg-1',
      model: 'claude-sonnet-4-5',
      usage: { input_tokens: 1000, output_tokens: 200, cache_creation_input_tokens: 0, cache_read_input_tokens: 500 },
    },
  });
  await fsp.writeFile(path.join(claudeDir, 'sess-dual-1.jsonl'), `${entry}\n`, 'utf8');

  let workerSpawns = 0;
  const workerScript = path.join(__dirname, '..', 'claudeIndexWorker.js');
  const factory = () => {
    workerSpawns += 1;
    return new Worker(workerScript);
  };
  const clientA = new ClaudeIndexClient(factory);
  const clientB = new ClaudeIndexClient(factory);
  t.after(async () => {
    await Promise.all([clientA.dispose(), clientB.dispose()]);
  });

  const input = {
    dataDirectory: path.join(dir, 'claude-data'),
    indexPath: path.join(storageDir, 'claude-index-v1.json'),
    salt: 'dual-window-test-salt',
    analyzeContent: false,
    windowDays: 30,
    timeZone: 'UTC',
    pricingBackend: 'anthropic' as const,
  };
  const [resA, resB] = await Promise.all([clientA.refresh(input), clientB.refresh(input)]);
  assert.ok(resA);
  assert.ok(resB);
  assert.equal(workerSpawns, 1, 'concurrent ClaudeIndexClient refreshes must spawn only 1 worker');
  assert.equal(Object.keys(resA.persistedIndex.files).length, 1);
  assert.equal(Object.keys(resB.persistedIndex.files).length, 1);
  assert.equal(Number(resA.savedToDisk) + Number(resB.savedToDisk), 1);
  const follower = resA.savedToDisk ? resB : resA;
  assert.equal(follower.diagnostics.bodyReads, 0);
  assert.equal(follower.manifestEntries.length, 1);
  assert.equal(follower.runtimeHints.cwdByEncodedDir[0]?.[1], '/tmp/demo');
  t.diagnostic('Claude: 2 independent windows, 1 Worker launched, 0 follower body reads');
  assert.deepEqual(
    (await fsp.readdir(storageDir)).sort(),
    ['claude-index-v1.json'],
    'no lingering coord locks in globalStorage after dual ClaudeIndexClient refresh',
  );
});


test('dual Codex and Antigravity windows launch one real Worker per provider', async (t) => {
  const root = await makeTempDir(t, 'ccu-mw-real-workers-');
  const codexHome = path.join(root, 'codex');
  const sessions = path.join(codexHome, 'sessions');
  const brain = path.join(root, 'brain');
  const transcripts = path.join(brain, 'conversation', '.system_generated', 'logs');
  await Promise.all([
    fsp.mkdir(sessions, { recursive: true }),
    fsp.mkdir(transcripts, { recursive: true }),
  ]);
  const codexRows = [
    { type: 'session_meta', payload: { id: 'fixture-session' } },
    { type: 'turn_context', payload: { model: 'gpt-6.1-astra', effort: 'max' } },
    {
      timestamp: new Date(Date.now() - 3_600_000).toISOString(),
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: { total_token_usage: { input_tokens: 100, output_tokens: 20, total_tokens: 120 } },
      },
    },
  ];
  await Promise.all([
    fsp.writeFile(path.join(sessions, 'fixture.jsonl'), codexRows.map((row) => JSON.stringify(row)).join('\n') + '\n'),
    fsp.writeFile(path.join(transcripts, 'transcript.jsonl'), serializeTranscriptLines(ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS)),
  ]);

  let codexWorkers = 0;
  const codex = () => new CodexProvider({
    enabled: true,
    codexHome,
    indexPath: path.join(root, 'codex-index-v1-abcd.json'),
    salt: 'real-codex-fixture',
    timeZone: 'UTC',
  }, () => new CodexIndexClient(() => {
    codexWorkers += 1;
    return new Worker(path.join(__dirname, '..', 'providers', 'codex', 'codexIndexWorker.js'));
  }));
  const codexWindows = [codex(), codex()];
  t.after(() => Promise.all(codexWindows.map((provider) => provider.dispose())));
  const codexResults = await Promise.all(codexWindows.map((provider) =>
    new MultiWindowCoordinator().coordinateIndexRefresh({
      indexPath: provider.indexPath,
      authoritative: false,
      tryAdopt: () => provider.adoptPersistedSnapshot(),
      runLeader: async () => ({
        result: await provider.refresh('foreground'),
        verified: true,
        savedToDisk: true,
      }),
    }),
  ));
  assert.equal(codexWorkers, 1);
  const codexFollower = codexResults.find((result) => result.adopted);
  assert.ok(codexFollower);
  assert.equal(codexFollower.result.diagnostic?.bodyReads, 0);
  assert.equal(codexFollower.result.snapshot.total.inputTotal, 100);
  assert.equal(codexFollower.result.snapshot.total.outputTotal, 20);

  let agWorkers = 0;
  const ag = () => new AntigravityProvider({
    enabled: true,
    dataDirectory: brain,
    indexPath: path.join(root, 'antigravity-index-v1-abcd.json'),
    salt: 'real-antigravity-fixture',
  }, new AntigravityIndexClient(() => {
    agWorkers += 1;
    return new Worker(path.join(__dirname, '..', 'providers', 'antigravity', 'antigravityIndexWorker.js'));
  }));
  const agWindows = [ag(), ag()];
  t.after(() => Promise.all(agWindows.map((provider) => provider.dispose())));
  const agResults = await Promise.all(agWindows.map((provider) =>
    new MultiWindowCoordinator().coordinateIndexRefresh({
      indexPath: provider.indexPath,
      authoritative: false,
      tryAdopt: () => provider.adoptPersistedSnapshot(),
      runLeader: async () => ({
        result: await provider.refresh(),
        verified: true,
        savedToDisk: true,
      }),
    }),
  ));
  assert.equal(agWorkers, 1);
  const agFollower = agResults.find((result) => result.adopted);
  assert.ok(agFollower);
  assert.equal(agFollower.result.snapshot.index.coverage.indexedFiles, 1);
  t.diagnostic('Codex and Antigravity: 2 independent windows each, 1 Worker each, no follower Worker scans');
});
