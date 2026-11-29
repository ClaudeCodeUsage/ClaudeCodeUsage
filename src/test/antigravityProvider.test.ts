import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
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
