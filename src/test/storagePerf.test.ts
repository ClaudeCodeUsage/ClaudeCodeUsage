import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  mkdir,
  mkdtemp,
  readFile,
  rm,
  symlink,
  utimes,
  writeFile,
} from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  compactQuotaObservations,
  createEmptyQuotaObservationStore,
  loadQuotaObservationStore,
  mergeQuotaCaptures,
  QuotaObservationRepository,
  saveQuotaObservationStoreAtomic,
  type QuotaObservationV2,
} from '../quotaObservationStore';
import { sweepOrphanedStorageArtifacts } from '../storageCleanup';
import {
  createEmptyCodexIndex,
  loadCodexIndex,
  saveCodexIndexAtomic,
  updateCodexIndex,
} from '../providers/codex/codexIndex';
import { scanCodexManifest } from '../providers/codex/codexManifest';

const HOUR = 60 * 60 * 1000;
const NOW = Date.UTC(2026, 10, 30, 12, 0, 0);
const ACCT_ID = 'acct_0123456789abcdef0123456789abcdef';
const WIN_ID = 'win_0123456789abcdef0123456789abcdef';
const WIN_DENSE = 'win_fedcba9876543210fedcba9876543210';

function obs(
  observedAt: number,
  usedFraction: number,
  overrides: Partial<QuotaObservationV2> = {},
): QuotaObservationV2 {
  return {
    schemaVersion: 2,
    provider: 'claude',
    accountFingerprint: ACCT_ID,
    accountAttribution: 'verified-local-signal',
    observedAt,
    periodType: 'five-hour',
    usedFraction,
    remainingFraction: Math.max(0, 1 - usedFraction),
    resetAt: NOW + 5 * HOUR,
    source: 'claude-official-api',
    windowId: WIN_ID,
    providerWindowFingerprint: null,
    confidence: 'high',
    captureReason: 'refresh',
    flags: [],
    ...overrides,
  };
}

test('compactQuotaObservations coalesces redundant steady-state refresh plateaus and caps per window', () => {
  // 200 identical 25% refresh observations with tiny 2-second resetAt jitter -> collapses to first + last (2 rows)
  const plateau = Array.from({ length: 200 }, (_, i) =>
    obs(NOW - (200 - i) * 60_000, 0.251, { resetAt: NOW + 5 * HOUR + (i % 3) * 1000 }),
  );
  const boundary = obs(NOW - 30_000, 0.251, { captureReason: 'reset-at-change', resetAt: NOW + 10 * HOUR });
  const flagged = obs(NOW - 20_000, 0.251, { flags: ['approximate-boundary'] });
  // 150 distinct 1%-step changes in a second window -> capped at 128 plain refresh + any mandatory rows
  const stepSeries = Array.from({ length: 150 }, (_, i) =>
    obs(NOW - (150 - i) * 30_000, (i % 100) / 100, {
      windowId: WIN_DENSE,
      observedAt: NOW - (150 - i) * 30_000,
    }),
  );

  const compacted = compactQuotaObservations([...plateau, boundary, flagged, ...stepSeries], {
    maxRefreshPerWindow: 128,
  });

  const win123 = compacted.filter((r) => r.windowId === WIN_ID);
  assert.equal(win123.length, 4);
  assert.equal(win123[0].observedAt, plateau[0].observedAt);
  assert.equal(win123[1].observedAt, plateau[199].observedAt);
  assert.equal(win123[2].captureReason, 'reset-at-change');
  assert.deepEqual(win123[3].flags, ['approximate-boundary']);

  const winDense = compacted.filter((r) => r.windowId === WIN_DENSE);
  assert.equal(winDense.length, 128);
  assert.equal(winDense[0].observedAt, stepSeries[0].observedAt);
  assert.equal(winDense[winDense.length - 1].observedAt, stepSeries[149].observedAt);
});

test('QuotaObservationRepository.compactIfNeeded shrinks bloated legacy file safely under lease', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ccu-quota-compact-'));
  try {
    const filePath = path.join(dir, 'quota-observations-v2.json');
    const bloated = {
      schemaVersion: 2 as const,
      fingerprintAlgorithm: 'hmac-sha256-v1' as const,
      observations: Array.from({ length: 80 }, (_, i) =>
        obs(NOW - (80 - i) * 60_000, 0.42),
      ),
    };
    await saveQuotaObservationStoreAtomic(filePath, bloated);
    const repo = new QuotaObservationRepository(filePath, 'salt-test', () => NOW);
    const compacted = await repo.compactIfNeeded();
    assert.equal(compacted.observations.length, 2);
    const reloaded = await loadQuotaObservationStore(filePath, { now: NOW });
    assert.equal(reloaded.store.observations.length, 2);

    // mergeQuotaCaptures also stays idempotent and retains boundary rows
    const merged = mergeQuotaCaptures(createEmptyQuotaObservationStore(), [], { salt: 'salt-test', now: NOW });
    assert.equal(merged.observations.length, 0);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('sweepOrphanedStorageArtifacts removes only old dead-PID extension temps and aborted lock dirs', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'ccu-sweep-'));
  try {
    const oldMs = NOW - 10 * 60_000;
    const oldDate = new Date(oldMs);
    const freshDate = new Date(NOW - 10_000);

    const deadTmp = path.join(dir, 'codex-index-v1-abcd.json.tmp-999999-11111111-1111-1111-1111-111111111111');
    const deadAgTmp = path.join(dir, 'antigravity-index-v1.json.tmp-999999-22222222');
    const deadQuotaTmp = path.join(dir, '.quota-observations-v2.json.999999.aabbccddeeff.tmp');
    const liveTmp = path.join(dir, `codex-index-v1.json.tmp-${process.pid}-33333333`);
    const freshDeadTmp = path.join(dir, 'codex-index-v1.json.tmp-999999-44444444');
    const unrelatedTmp = path.join(dir, 'user-notes.json.tmp-999999-55555555');
    const staleLockDir = path.join(dir, 'codex-index-v1.json.lock.pending-aaaa');
    const liveLockDir = path.join(dir, 'codex-index-v1.json.lock.pending-bbbb');
    const realTarget = path.join(dir, 'keep.txt');
    const linkTmp = path.join(dir, 'codex-index-v1.json.tmp-999999-66666666');

    for (const p of [deadTmp, deadAgTmp, deadQuotaTmp, liveTmp, freshDeadTmp, unrelatedTmp, realTarget]) {
      await writeFile(p, 'x');
    }
    await mkdir(staleLockDir);
    await writeFile(path.join(staleLockDir, 'tok'), JSON.stringify({ pid: 999999, token: 'tok', createdAt: oldMs }));
    await mkdir(liveLockDir);
    await writeFile(path.join(liveLockDir, 'tok2'), JSON.stringify({ pid: process.pid, token: 'tok2', createdAt: NOW - 6 * 60_000 }));
    await symlink(realTarget, linkTmp);

    for (const p of [deadTmp, deadAgTmp, deadQuotaTmp, liveTmp, unrelatedTmp, staleLockDir, liveLockDir]) {
      await utimes(p, oldDate, oldDate);
    }
    await utimes(freshDeadTmp, freshDate, freshDate);

    const res = await sweepOrphanedStorageArtifacts(dir, {
      now: NOW,
      minAgeMs: 5 * 60_000,
      throttleMs: 0,
      isProcessAlive: (pid) => pid === process.pid,
    });
    assert.equal(res.removedFiles, 3);
    assert.equal(res.removedDirs, 1);

    const remaining = new Set(await (await import('node:fs/promises')).readdir(dir));
    assert.equal(remaining.has(path.basename(deadTmp)), false);
    assert.equal(remaining.has(path.basename(deadAgTmp)), false);
    assert.equal(remaining.has(path.basename(deadQuotaTmp)), false);
    assert.equal(remaining.has(path.basename(staleLockDir)), false);
    assert.equal(remaining.has(path.basename(liveTmp)), true);
    assert.equal(remaining.has(path.basename(freshDeadTmp)), true);
    assert.equal(remaining.has(path.basename(unrelatedTmp)), true);
    assert.equal(remaining.has(path.basename(liveLockDir)), true);
    assert.equal(remaining.has(path.basename(linkTmp)), true);
    assert.equal(remaining.has(path.basename(realTarget)), true);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('saveCodexIndexAtomic slims duplicate limit and empty non-rolling today while preserving warm no-op', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-codex-slim-'));
  try {
    const sessions = path.join(root, 'sessions');
    await mkdir(sessions, { recursive: true });
    const logPath = path.join(sessions, 'rollout-1.jsonl');
    await writeFile(
      logPath,
      [
        JSON.stringify({ type: 'session_meta', payload: { id: 'r1', cwd: '/proj' } }),
        JSON.stringify({
          type: 'event_msg',
          timestamp: '2025-01-01T12:00:00.000Z',
          payload: {
            type: 'token_count',
            info: {
              total_token_usage: {
                input_tokens: 10,
                cached_input_tokens: 0,
                output_tokens: 5,
                reasoning_output_tokens: 0,
                total_tokens: 15,
              },
              last_token_usage: {
                input_tokens: 10,
                cached_input_tokens: 0,
                output_tokens: 5,
                reasoning_output_tokens: 0,
                total_tokens: 15,
              },
            },
          },
        }),
      ].join('\n') + '\n',
    );

    const manifest = await scanCodexManifest(root, 'salt');
    const entry = manifest.files[0];
    const sharedLimit = {
      provider: 'codex' as const,
      source: 'local-log' as const,
      confidence: 'exact' as const,
      observedAt: NOW,
      limitId: 'codex',
      windows: [{ label: '5h', usedPercent: 10, resetsAt: NOW + HOUR }],
    };
    const distinctLimit = {
      provider: 'codex' as const,
      source: 'local-log' as const,
      confidence: 'exact' as const,
      observedAt: NOW - 1000,
      limitId: 'other',
      windows: [{ label: '5h', usedPercent: 5, resetsAt: NOW + HOUR }],
    };

    const settled = await updateCodexIndex(createEmptyCodexIndex('UTC'), manifest, {
      salt: 'salt',
      timeZone: 'UTC',
      now: () => NOW,
    });
    const index = settled.index;
    const fc = index.files[entry.fileKey];
    fc.aggregate.today ??= {
      day: '2026-11-30',
      timeZone: 'UTC',
      indexedThrough: entry.size,
      hours: {},
      windowDays: 30,
      days: {},
    };
    fc.limit = sharedLimit;
    fc.limits = { primary: sharedLimit };
    index.quotaHistory = [{ provider: 'codex', seriesKey: 'codex', observedAt: NOW, resetAt: NOW + HOUR, usedPercent: 10 }];

    const indexPath = path.join(root, 'codex-index-v1.json');
    await saveCodexIndexAtomic(indexPath, index);
    const raw = JSON.parse(await readFile(indexPath, 'utf8'));
    assert.equal('limit' in raw.files[entry.fileKey], false, 'duplicate limit omitted on disk');
    assert.equal('today' in raw.files[entry.fileKey].aggregate, false, 'empty non-rolling today omitted on disk');
    // Caller's in-memory object stays unmutated
    assert.ok(index.files[entry.fileKey].limit);

    const reloaded = await loadCodexIndex(indexPath, 'UTC');
    assert.deepEqual(reloaded.files[entry.fileKey].limit, sharedLimit, 'limit reconstructed from limits.primary on load');
    const warm = await updateCodexIndex(reloaded, manifest, { salt: 'salt', timeZone: 'UTC', now: () => NOW });
    assert.equal(warm.indexChanged, false, 'reloaded slim index remains warm no-op');
    assert.equal(warm.bodyReads, 0, 'reloaded slim index performs zero body reads on warm refresh');

    // Distinct limit stays persisted verbatim
    index.files[entry.fileKey].limit = distinctLimit;
    await saveCodexIndexAtomic(indexPath, index);
    const rawDistinct = JSON.parse(await readFile(indexPath, 'utf8'));
    assert.deepEqual(rawDistinct.files[entry.fileKey].limit, distinctLimit);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
