import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { mkdir, mkdtemp, readFile, rename, rm, stat, symlink, utimes, writeFile } from 'node:fs/promises';
import os = require('node:os');
import * as path from 'node:path';
import { AntigravityProvider } from '../providers/antigravity/antigravityProvider';
import {
  antigravityIndexCanonicalName,
  antigravityIndexStoragePath,
} from '../providers/antigravity/antigravityIndexStorage';
import {
  ANTIGRAVITY_ROOT_EXPECTED,
  ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS,
  serializeTranscriptLines,
} from './antigravityFixtures';

test('AntigravityProvider indexes in worker thread, persists atomic snapshot, and reloads cleanly', async (t) => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'ccu-ag-provider-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));

  const brain = path.join(tmp, 'brain');
  const convDir = path.join(brain, 'conv-worker-1', '.system_generated', 'logs');
  await mkdir(convDir, { recursive: true });
  await writeFile(
    path.join(convDir, 'transcript.jsonl'),
    serializeTranscriptLines(ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS),
    'utf8',
  );

  const indexPath = path.join(tmp, 'storage', 'antigravity-index-v1.json');
  const provider = new AntigravityProvider({
    enabled: true,
    dataDirectory: brain,
    indexPath,
    salt: 'provider-worker-salt',
  });

  try {
    assert.equal(await provider.isAvailable(), true);
    const first = await provider.refresh({ profile: 'foreground' });
    assert.equal(first.outcome, 'success');
    assert.equal(first.snapshot.index.coverage.totalFiles, 1);
    assert.equal(first.snapshot.index.coverage.complete, true);

    const files = Object.values(first.snapshot.index.files);
    assert.equal(files.length, 1);
    assert.equal(files[0].total.inputTotal, ANTIGRAVITY_ROOT_EXPECTED.inputTotal);
    assert.equal(files[0].total.outputTotal, ANTIGRAVITY_ROOT_EXPECTED.outputTotal);

    // Reload from persisted index without touching worker
    const reader = new AntigravityProvider({
      enabled: true,
      dataDirectory: brain,
      indexPath,
      salt: 'provider-worker-salt',
    });
    const reloaded = await reader.loadPersistedSnapshot();
    assert.ok(reloaded);
    assert.equal(reloaded.index.coverage.indexedFiles, 1);
    await reader.dispose();
  } finally {
    await provider.dispose();
  }
});

test('AntigravityProvider returns unavailable when disabled', async () => {
  const provider = new AntigravityProvider({
    enabled: false,
    dataDirectory: '/nonexistent/antigravity/brain',
    indexPath: '/nonexistent/index.json',
    salt: 'disabled-salt',
  });
  try {
    assert.equal(await provider.isAvailable(), false);
    const result = await provider.refresh();
    assert.equal(result.outcome, 'unavailable');
    assert.equal(result.snapshot.index.coverage.totalFiles, 0);
  } finally {
    await provider.dispose();
  }
});

test('antigravityIndexCanonicalName matches unsalted, salted, and tmp index files for cleanup', () => {
  const saltedPath = antigravityIndexStoragePath('/tmp/storage', ['/tmp/brain-a'], 'salt-1');
  const saltedName = path.basename(saltedPath);
  assert.equal(antigravityIndexCanonicalName(saltedName), saltedName);
  assert.equal(antigravityIndexCanonicalName('antigravity-index-v1.json'), 'antigravity-index-v1.json');
  assert.equal(
    antigravityIndexCanonicalName(`${saltedName}.tmp-1234-12345678-1234-4234-8234-1234567890ab`),
    saltedName,
  );
  assert.equal(antigravityIndexCanonicalName('codex-index-v1.json'), null);
  assert.equal(antigravityIndexCanonicalName('unrelated.json'), null);
});

test('registered local folders resolve only in matching Antigravity snapshots and never persist as text', async (t) => {
  const home = await mkdtemp(path.join(os.tmpdir(), 'ccu-ag-folders-'));
  t.after(() => rm(home, { recursive: true, force: true }));
  t.mock.method(os, 'homedir', () => home);
  const configs = path.join(home, '.gemini', 'config', 'projects');
  const dir = path.join(home, '.gemini', 'antigravity', 'brain', 'fixture', '.system_generated', 'logs');
  await mkdir(configs, { recursive: true });
  await mkdir(dir, { recursive: true });
  const root = path.join(home, 'Dev', 'Atlas team');
  const resource = (folder: string) => ({ folderUri: pathToFileURL(folder).href });
  const writeConfig = async (other: string) => writeFile(path.join(configs, 'fixture.json'), JSON.stringify({
    id: 'fixture', name: 'private-title',
    projectResources: { resources: [resource(home), { gitFolder: resource(root) }, resource(other)] },
  }));
  await writeConfig(path.join(home, 'Other'));
  const fake = path.join(home, 'external.json');
  await writeFile(fake, JSON.stringify({ id: 'shadow', projectResources: { resources: [resource(path.join(root, 'src'))] } }));
  await symlink(fake, path.join(configs, 'shadow.json'));
  await writeFile(path.join(dir, 'transcript.jsonl'), serializeTranscriptLines([
    { ...ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS[1], tool_calls: [
      { name: 'read_file', args: { Path: JSON.stringify(path.join(root, 'src', 'private.ts')) } },
    ] },
  ]));
  const indexPath = path.join(home, 'storage', 'antigravity-index-v1.json');
  const options = { enabled: true, indexPath, salt: 'provider-worker-salt' };
  const provider = new AntigravityProvider(options);
  const reader = new AntigravityProvider(options);
  t.after(async () => { await provider.dispose(); await reader.dispose(); });
  const initial = await provider.refresh({ profile: 'foreground' });
  assert.equal(initial.outcome, 'success');
  const labels = (snapshot: unknown) => [...((snapshot as { projectLabels?: Map<string, { name: string }> })
    ?.projectLabels?.values() ?? [])].map(value => value.name);
  assert.deepEqual(labels(initial.snapshot), ['Atlas team']);
  assert.deepEqual(labels(await reader.loadPersistedSnapshot()), ['Atlas team']);
  assert.deepEqual(labels((await reader.adoptPersistedSnapshot())?.snapshot), ['Atlas team']);
  const raw = await readFile(indexPath, 'utf8');
  assert.doesNotMatch(raw, /private|Atlas|other|folderUri|tool_calls/i);
  assert.ok(!raw.includes(home));
  await writeConfig(path.join(root, 'src'));
  assert.deepEqual(labels(await reader.loadPersistedSnapshot()), []);
  assert.equal(await reader.adoptPersistedSnapshot(), null);
  assert.deepEqual(labels((await reader.refresh()).snapshot), ['src']);
  const disabled = { ...options, inferProjects: false };
  const off = new AntigravityProvider(disabled);
  const custom = new AntigravityProvider({ ...options, dataDirectory: path.join(home, '.gemini', 'antigravity', 'brain') });
  t.after(async () => { await off.dispose(); await custom.dispose(); });
  assert.deepEqual(labels(await off.loadPersistedSnapshot()), []);
  assert.deepEqual(labels(await custom.loadPersistedSnapshot()), []);
  const hidden = path.join(home, '.restricted');
  await writeFile(path.join(configs, 'fixture.json'), JSON.stringify({
    id: 'fixture', projectResources: { resources: [resource(path.dirname(root)), resource(hidden)] },
  }));
  await writeFile(path.join(dir, 'transcript.jsonl'), serializeTranscriptLines([
    { ...ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS[1], tool_calls: [
      { name: 'read_file', args: { Path: path.join(root, 'other.ts') } },
      { name: 'read_file', args: { Path: path.join(hidden, 'index.ts') } },
    ] },
  ]));
  assert.deepEqual(labels((await reader.refresh()).snapshot), []);
});

test('Antigravity local-only refresh retains observed limits without calling the CLI or quota sharing hooks', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-ag-quota-local-'));
  const dir = path.join(root, 'fixture', '.system_generated', 'logs');
  const limit = { provider: 'antigravity' as const, observedAt: Date.now(), source: 'cli-usage' as const,
    confidence: 'last-observed' as const, windows: [{ usedPercent: 15 }] };
  const calls: string[] = [];
  const provider = new AntigravityProvider({
    enabled: true, dataDirectory: root, indexPath: path.join(root, 'index.json'),
    salt: 'synthetic-ag-quota', quotaEnabled: true,
  }, undefined, async () => { calls.push('cli'); return { limits: [limit], primary: limit }; });
  t.after(async () => { await provider.dispose(); await rm(root, { recursive: true, force: true }); });
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'transcript.jsonl'), serializeTranscriptLines(ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS));
  assert.equal((await provider.refresh()).snapshot.limit, limit);
  const options = {
    localOnly: true,
    quotaSharing: {
      adoptSharedQuota: async () => { calls.push('adopt'); return null; },
      onQuotaFetched: async () => { calls.push('persist'); },
    },
  };
  const local = await provider.refresh({ ...options, quotaEnabled: false });
  assert.equal(local.outcome, 'success');
  assert.deepEqual(local.snapshot.limits, [limit]);
  assert.equal(local.snapshot.limit, limit);
  assert.equal((await provider.adoptPersistedSnapshot(options))?.snapshot.limit, limit);
  assert.deepEqual(calls, ['cli']);
  assert.equal((await provider.refresh({ quotaEnabled: false })).snapshot.limit, null);
});

test('AntigravityProvider stabilizes empty limits reference when quota is disabled and preserves unchanged snapshot references', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-ag-stable-limits-'));
  const dir = path.join(root, 'conv-stable', '.system_generated', 'logs');
  const limit = {
    provider: 'antigravity' as const,
    observedAt: Date.now(),
    source: 'cli-usage' as const,
    confidence: 'last-observed' as const,
    windows: [{ usedPercent: 20 }],
  };
  const provider = new AntigravityProvider(
    {
      enabled: true,
      dataDirectory: root,
      indexPath: path.join(root, 'storage', 'index.json'),
      salt: 'synthetic-stable-salt',
      quotaEnabled: false,
    },
    undefined,
    async () => ({ limits: [limit], primary: limit }),
  );
  t.after(async () => {
    await provider.dispose();
    await rm(root, { recursive: true, force: true });
  });

  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, 'transcript.jsonl'), serializeTranscriptLines(ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS));

  const first = await provider.refresh({ profile: 'foreground', quotaEnabled: false });
  const second = await provider.refresh({ profile: 'background', quotaEnabled: false });
  assert.equal(first.outcome, 'success');
  assert.equal(second.outcome, 'success');
  assert.equal(second.snapshot.index, first.snapshot.index);
  assert.equal(second.snapshot.projectLabels, first.snapshot.projectLabels);
  assert.equal(second.snapshot.limits, first.snapshot.limits);
  assert.equal(second.snapshot.limit, first.snapshot.limit);

  // Toggling quota enabled -> disabled -> disabled produces a new empty array once, then stabilizes.
  const enabled = await provider.refresh({ profile: 'background', quotaEnabled: true });
  assert.deepEqual(enabled.snapshot.limits, [limit]);
  const disabledOnce = await provider.refresh({ profile: 'background', quotaEnabled: false });
  assert.deepEqual(disabledOnce.snapshot.limits, []);
  assert.notEqual(disabledOnce.snapshot.limits, enabled.snapshot.limits);
  const disabledTwice = await provider.refresh({ profile: 'background', quotaEnabled: false });
  assert.equal(disabledTwice.snapshot.limits, disabledOnce.snapshot.limits);
  assert.equal(disabledTwice.snapshot.index, disabledOnce.snapshot.index);
});

test('AntigravityProvider rejects stale snapshot reuse when peer window updates disk index for a replaced file with new inode and date buckets', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-ag-multiwin-ino-'));
  const dir = path.join(root, 'brain', 'conv-replaced', '.system_generated', 'logs');
  const transcriptPath = path.join(dir, 'transcript.jsonl');
  const indexPath = path.join(root, 'storage', 'shared-index.json');
  const options = {
    enabled: true,
    dataDirectory: path.join(root, 'brain'),
    indexPath,
    salt: 'synthetic-multiwin-salt',
    quotaEnabled: false,
  };
  const windowA = new AntigravityProvider(options);
  const windowB = new AntigravityProvider(options);
  t.after(async () => {
    await windowA.dispose();
    await windowB.dispose();
    await rm(root, { recursive: true, force: true });
  });

  await mkdir(dir, { recursive: true });
  const makeTranscript = (iso: string) =>
    serializeTranscriptLines([
      {
        step_index: 0,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        status: 'DONE',
        created_at: iso,
        content: '[synthetic prompt]',
      },
      {
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        created_at: iso,
        model: 'gemini-2.5-pro',
        input_tokens: 1_000,
        cache_read_tokens: 200,
        output_tokens: 100,
      },
    ]);

  const day1Content = makeTranscript('2026-07-01T10:00:00Z');
  const day2Content = makeTranscript('2026-07-02T10:00:00Z');
  assert.equal(Buffer.byteLength(day1Content), Buffer.byteLength(day2Content));

  await writeFile(transcriptPath, day1Content, 'utf8');
  const fixedMtime = new Date('2026-07-02T12:00:00Z');
  await utimes(transcriptPath, fixedMtime, fixedMtime);
  const firstStat = await stat(transcriptPath);

  // Window A indexes day 1.
  const snapA1 = await windowA.refresh({ profile: 'foreground' });
  assert.equal(snapA1.outcome, 'success');
  const fileA1 = Object.values(snapA1.snapshot.index.files)[0];
  assert.deepEqual(Object.keys(fileA1.utcHours), ['2026-07-01T10']);

  // Replace transcript atomically with same byte size, same mtime, same token totals,
  // but a new inode and a new date bucket (day 2).
  const replacementPath = `${transcriptPath}.replacement`;
  await writeFile(replacementPath, day2Content, 'utf8');
  await utimes(replacementPath, fixedMtime, fixedMtime);
  await rename(replacementPath, transcriptPath);
  const secondStat = await stat(transcriptPath);
  assert.equal(secondStat.size, firstStat.size);
  assert.equal(secondStat.mtimeMs, firstStat.mtimeMs);
  assert.notEqual(secondStat.ino, firstStat.ino);

  // Window B indexes day 2 and updates the shared disk index.
  const snapB = await windowB.refresh({ profile: 'foreground' });
  assert.equal(snapB.outcome, 'success');
  const fileB = Object.values(snapB.snapshot.index.files)[0];
  assert.deepEqual(Object.keys(fileB.utcHours), ['2026-07-02T10']);
  assert.equal(fileB.ino, secondStat.ino);

  // Window A refreshes: its worker reads the already-updated disk index (indexChanged=false).
  // Window A must NOT reuse its stale day-1 snapshot with the old inode.
  const snapA2 = await windowA.refresh({ profile: 'background' });
  assert.equal(snapA2.outcome, 'success');
  assert.equal(snapA2.indexChanged, false);
  assert.notEqual(snapA2.snapshot.index, snapA1.snapshot.index);
  const fileA2 = Object.values(snapA2.snapshot.index.files)[0];
  assert.equal(fileA2.ino, secondStat.ino);
  assert.deepEqual(Object.keys(fileA2.utcHours), ['2026-07-02T10']);

  // Next refresh in Window A with identical proven source preserves the fast path.
  const snapA3 = await windowA.refresh({ profile: 'background' });
  assert.equal(snapA3.outcome, 'success');
  assert.equal(snapA3.snapshot.index, snapA2.snapshot.index);
  assert.equal(snapA3.snapshot.projectLabels, snapA2.snapshot.projectLabels);
  assert.equal(snapA3.snapshot.limits, snapA2.snapshot.limits);

  // Adopting the unchanged persisted snapshot preserves the same stable references,
  // while expecting the stale day-1 index is rejected.
  assert.equal(await windowA.adoptPersistedSnapshot({ quotaEnabled: false }, snapA1.snapshot.index), null);
  const adopted = await windowA.adoptPersistedSnapshot({ quotaEnabled: false }, snapA2.snapshot.index);
  assert.ok(adopted);
  assert.equal(adopted.snapshot.index, snapA2.snapshot.index);
  assert.equal(adopted.snapshot.projectLabels, snapA2.snapshot.projectLabels);
  assert.equal(adopted.snapshot.limits, snapA2.snapshot.limits);
});
