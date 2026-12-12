import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, readdir, rm, utimes, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import {
  claudeIndexCanonicalName,
  claudeIndexStoragePath,
  loadClaudeIndex,
  restoreClaudeIndexFromDisk,
  saveClaudeIndexAtomic,
  serializeClaudeIndexV1,
} from '../claudeIndexStorage';
import { ClaudeIndexClient } from '../claudeIndexClient';
import {
  claudeUsageDashboardSnapshot,
  createClaudeUsageIndex,
  updateClaudeUsageIndex,
} from '../claudeIncrementalIndex';
import { scanUsageManifest } from '../claudeUsageFiles';
import { sweepOrphanedStorageArtifacts } from '../storageCleanup';

test('Claude persisted index restores with zero body reads and leaks zero paths, prompts, or titles', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-persist-'));
  try {
    const dataDir = path.join(root, 'claude-home');
    const storageDir = path.join(root, 'global-storage');
    const projectDir = path.join(dataDir, 'projects', '-Users-secret-owner-my-repo');
    await mkdir(projectDir, { recursive: true });
    await mkdir(storageDir, { recursive: true });

    const sessionId = '22222222-2222-2222-2222-222222222222';
    const filePath = path.join(projectDir, `${sessionId}.jsonl`);
    const lines = [
      {
        type: 'user',
        timestamp: '2026-11-30T08:00:00.000Z',
        cwd: '/Users/secret-owner/work/my-repo',
        gitBranch: 'feat/perf',
        message: { role: 'user', content: 'SUPER_SECRET_USER_PROMPT_CANARY_TEXT' },
      },
      {
        type: 'assistant',
        timestamp: '2026-11-30T08:01:00.000Z',
        cwd: '/Users/secret-owner/work/my-repo',
        gitBranch: 'feat/perf',
        requestId: 'req-c1',
        effort: 'max',
        advisorModel: 'claude-opus-5-5',
        message: {
          id: 'msg-c1',
          model: 'claude-sonnet-5-5',
          content: [{ type: 'text', text: 'Assistant answer' }],
          usage: {
            input_tokens: 1_200,
            output_tokens: 3_400,
            cache_creation_input_tokens: 8_000,
            cache_read_input_tokens: 40_000,
            cache_creation: { ephemeral_5m_input_tokens: 8_000, ephemeral_1h_input_tokens: 0 },
            output_tokens_details: { thinking_tokens: 1_100 },
          },
        },
      },
      {
        type: 'custom-title',
        timestamp: '2026-11-30T08:02:00.000Z',
        customTitle: 'SECRET_SESSION_TITLE_CANARY',
      },
      {
        type: 'cost-state',
        sessionId,
        totalAPIDuration: 21_000,
        totalToolDuration: 4_500,
        totalLinesAdded: 42,
        totalLinesRemoved: 7,
      },
    ];
    await writeFile(filePath, lines.map((l) => JSON.stringify(l)).join('\n') + '\n', 'utf8');

    const salt = 'test-claude-salt-v1';
    const indexPath = claudeIndexStoragePath(storageDir, dataDir, salt);
    assert.equal(claudeIndexCanonicalName(path.basename(indexPath)), path.basename(indexPath));
    assert.equal(
      claudeIndexCanonicalName('claude-index-v1.json.tmp-123-123e4567-e89b-12d3-a456-426614174000'),
      'claude-index-v1.json',
    );
    assert.equal(claudeIndexCanonicalName('unrelated.json'), null);

    const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), dataDir, {
      analyzeContent: true,
      windowDays: 30,
    });
    const coldSnapshot = claudeUsageDashboardSnapshot(cold.index, { projectGroupingMode: 'flat' });
    const serialized = serializeClaudeIndexV1(cold.index, salt);
    const jsonText = JSON.stringify(serialized);

    assert.doesNotMatch(jsonText, /SUPER_SECRET_USER_PROMPT_CANARY_TEXT/);
    assert.doesNotMatch(jsonText, /SECRET_SESSION_TITLE_CANARY/);
    assert.doesNotMatch(jsonText, /\/Users\/secret-owner/);
    assert.doesNotMatch(jsonText, /claude-home/);

    await saveClaudeIndexAtomic(indexPath, serialized);
    const diskLoaded = await loadClaudeIndex(indexPath);
    assert.ok(diskLoaded);

    const manifest = await scanUsageManifest([dataDir]);
    const restored = await restoreClaudeIndexFromDisk(diskLoaded, manifest, salt, {
      probeMetadata: true,
    });
    assert.equal(restored.matchedFiles, 1);

    const warm = await updateClaudeUsageIndex(restored.index, dataDir, {
      analyzeContent: true,
      windowDays: 30,
      manifest,
    });
    assert.equal(warm.diagnostics.bodyReads, 0);
    assert.equal(warm.diagnostics.aggregateMutations, 0);

    const warmSnapshot = claudeUsageDashboardSnapshot(warm.index, { projectGroupingMode: 'flat' });
    assert.deepEqual(warmSnapshot.allTime, coldSnapshot.allTime);
    assert.deepEqual(warmSnapshot.sessions[0]?.costState, coldSnapshot.sessions[0]?.costState);
    assert.equal(warmSnapshot.sessions[0]?.title, 'SECRET_SESSION_TITLE_CANARY');
    assert.equal(warmSnapshot.projects[0]?.groupPath, '/Users/secret-owner/work/my-repo');

    // Verify stale dead-PID temp cleanup.
    const orphanTmp = `${indexPath}.tmp-999999-123e4567-e89b-12d3-a456-426614174000`;
    await writeFile(orphanTmp, 'partial', 'utf8');
    const oldTime = new Date(Date.now() - 10 * 60_000);
    await utimes(orphanTmp, oldTime, oldTime);
    const sweep = await sweepOrphanedStorageArtifacts(storageDir, {
      throttleMs: 0,
      minAgeMs: 60_000,
      isProcessAlive: () => false,
    });
    assert.equal(sweep.removedFiles, 1);
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});

test('ClaudeIndexClient executes cold and warm refreshes in background worker thread', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-worker-'));
  const client = new ClaudeIndexClient();
  try {
    const dataDir = path.join(root, 'claude-home');
    const storageDir = path.join(root, 'global-storage');
    const projectDir = path.join(dataDir, 'projects', '-tmp-worker-proj');
    await mkdir(projectDir, { recursive: true });
    await mkdir(storageDir, { recursive: true });

    const filePath = path.join(projectDir, '33333333-3333-3333-3333-333333333333.jsonl');
    await writeFile(
      filePath,
      JSON.stringify({
        type: 'assistant',
        timestamp: '2026-11-30T09:00:00.000Z',
        requestId: 'req-w1',
        message: {
          id: 'msg-w1',
          model: 'claude-opus-5-5',
          usage: { input_tokens: 500, output_tokens: 1_500 },
        },
      }) + '\n',
      'utf8',
    );

    const salt = 'worker-salt';
    const indexPath = claudeIndexStoragePath(storageDir, dataDir, salt);
    const coldRes = await client.refresh({
      dataDirectory: dataDir,
      indexPath,
      salt,
      analyzeContent: false,
      windowDays: 30,
      timeZone: 'UTC',
      pricingBackend: 'anthropic',
    });
    assert.equal(coldRes.matchedFromDisk, 0);
    assert.equal(coldRes.savedToDisk, true);
    assert.equal(coldRes.diagnostics.bodyReads, 1);
    const diskBytes = await readFile(indexPath, 'utf8');
    assert.ok(diskBytes.length > 0);

    // Second client should hydrate cleanly from disk with zero JSONL body reads.
    const client2 = new ClaudeIndexClient();
    try {
      const warmRes = await client2.refresh({
        dataDirectory: dataDir,
        indexPath,
        salt,
        analyzeContent: false,
        windowDays: 30,
        timeZone: 'UTC',
        pricingBackend: 'anthropic',
      });
      assert.equal(warmRes.matchedFromDisk, 1);
      assert.equal(warmRes.diagnostics.bodyReads, 0);
    } finally {
      await client2.dispose();
    }
  } finally {
    await client.dispose();
    await rm(root, { recursive: true, force: true });
  }
});


test('archived Claude UUID arrays are omitted and restored without changing usage', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-archived-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const project = path.join(root, 'projects', 'archive-test');
  await mkdir(project, { recursive: true });
  const day = 24 * 60 * 60_000;
  const now = Date.now();
  const rows = [
    { uuid: 'archived', age: 40 },
    { uuid: 'recent', age: 10 },
    { uuid: 'active-file', age: 40 },
    { uuid: 'edge', age: 35 },
  ];
  for (const { uuid, age } of rows) {
    const file = path.join(project, uuid + '.jsonl');
    const date = new Date(now - age * day);
    await writeFile(file, JSON.stringify({
      type: 'assistant', timestamp: date.toISOString(), uuid, sessionId: uuid, requestId: uuid,
      message: { id: uuid, model: 'claude-sonnet-4-5', usage: { input_tokens: 10, output_tokens: 2 } },
    }) + '\n');
    await utimes(file, date, uuid === 'active-file' || uuid === 'edge' ? new Date(now) : date);
  }
  for (const analyzeContent of [false, true]) {
    const updated = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { analyzeContent });
    const disk = serializeClaudeIndexV1(updated.index, 'archive-test-salt');
    assert.equal(Object.values(disk.files).filter(file => file.analysisAllUuids === undefined).length, 1);
    const archived = Object.values(disk.files).find(file => file.analysisAllUuids === undefined);
    assert.equal(archived?.analysis?.seenUuids, undefined);
    const restored = await restoreClaudeIndexFromDisk(disk, await scanUsageManifest([root]), disk.salt);
    const files = [...restored.index.files.values()];
    assert.equal(files.find(file => file.path.endsWith('/archived.jsonl'))?.analysisAllUuids.size, 0);
    assert.equal(files.find(file => file.path.endsWith('/recent.jsonl'))?.analysisAllUuids.size, 1);
    assert.equal(restored.index.aggregates.allTime.totalInputTokens, updated.index.aggregates.allTime.totalInputTokens);
  }
});

test('quarantine cleanup removes only owned artifacts aged over 30 days', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-corrupt-cleanup-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const day = 24 * 60 * 60_000;
  const now = Date.now();
  const old = new Date(now - 31 * day);
  const quarantined = (time: number) => 'codex-index-v1.corrupt-' + time + '-123.json';
  const expired = quarantined(old.getTime());
  const kept = [quarantined(now - 29 * day), quarantined(now - 30 * day),
    'codex-index-v1.json', 'unrelated.corrupt-' + old.getTime() + '-123.json'];
  for (const name of [expired, ...kept]) {
    const file = path.join(root, name);
    await writeFile(file, 'fixture');
    await utimes(file, old, old);
  }
  assert.deepEqual(await sweepOrphanedStorageArtifacts(root, { now, minAgeMs: 0 }), {
    removedFiles: 1, removedDirs: 0,
  });
  assert.deepEqual((await readdir(root)).sort(), kept.sort());
});
