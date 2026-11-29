import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, rm, symlink, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import {
  resolveAntigravityRoots,
  scanAntigravityManifest,
} from '../providers/antigravity/antigravityDiscovery';
import {
  createEmptyAntigravityIndex,
  updateAntigravityIndex,
} from '../providers/antigravity/antigravityIndex';
import {
  loadAntigravityIndex,
  saveAntigravityIndexAtomic,
} from '../providers/antigravity/antigravityIndexStorage';
import {
  ANTIGRAVITY_ROOT_EXPECTED,
  ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS,
  ANTIGRAVITY_SUBAGENT_TRANSCRIPT_ROWS,
  serializeTranscriptLines,
} from './antigravityFixtures';

test('antigravity index: cold scan, warm no-op (0 body reads), tail append, duplicate revision, and persistence agree', async (t) => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'ccu-ag-index-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));

  const brainRoot = path.join(tmp, 'brain');
  const convA = path.join(brainRoot, '11111111-1111-1111-1111-111111111111', '.system_generated', 'logs');
  const convB = path.join(brainRoot, '22222222-2222-2222-2222-222222222222', '.system_generated', 'logs');
  await mkdir(convA, { recursive: true });
  await mkdir(convB, { recursive: true });

  const fileA = path.join(convA, 'transcript.jsonl');
  const fileB = path.join(convB, 'transcript.jsonl');

  await writeFile(fileA, serializeTranscriptLines(ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS), 'utf8');
  await writeFile(fileB, serializeTranscriptLines(ANTIGRAVITY_SUBAGENT_TRANSCRIPT_ROWS), 'utf8');

  const salt = 'test-salt-ag';
  const roots = resolveAntigravityRoots(brainRoot);
  const manifest1 = await scanAntigravityManifest(roots, salt);
  assert.equal(manifest1.files.length, 2);

  // 1. Cold scan
  const cold = await updateAntigravityIndex(createEmptyAntigravityIndex(salt), manifest1);
  assert.equal(cold.bodyReads, 2);
  assert.equal(cold.indexChanged, true);
  assert.equal(cold.index.coverage.complete, true);

  const fileKeyA = manifest1.files.find((f) => f.fsPath.includes('11111111'))!.fileKey;
  const aggA = cold.index.files[fileKeyA];
  assert.equal(aggA.total.inputTotal, ANTIGRAVITY_ROOT_EXPECTED.inputTotal);
  assert.equal(aggA.total.cachedInput, ANTIGRAVITY_ROOT_EXPECTED.cachedInput);
  assert.equal(aggA.total.outputTotal, ANTIGRAVITY_ROOT_EXPECTED.outputTotal);
  assert.equal(aggA.role, 'root');

  // 2. Warm no-op (0 body reads)
  const manifest2 = await scanAntigravityManifest(roots, salt);
  const warm = await updateAntigravityIndex(cold.index, manifest2);
  assert.equal(warm.bodyReads, 0);
  assert.equal(warm.indexChanged, false);

  // 3. Append monotonically increasing step_index -> tail read only (still 1 body read)
  await appendFile(
    fileA,
    JSON.stringify({
      step_index: 6,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-11-29T08:49:00Z',
      model: 'gemini-2.5-pro',
      input_tokens: 1_000,
      cache_read_tokens: 4_000,
      output_tokens: 250,
    }) + '\n',
    'utf8',
  );
  const manifest3 = await scanAntigravityManifest(roots, salt);
  const appended = await updateAntigravityIndex(warm.index, manifest3);
  assert.equal(appended.bodyReads, 1);
  assert.equal(appended.index.files[fileKeyA].total.inputTotal, ANTIGRAVITY_ROOT_EXPECTED.inputTotal + 5_000);
  assert.equal(appended.index.files[fileKeyA].total.outputTotal, ANTIGRAVITY_ROOT_EXPECTED.outputTotal + 250);

  // 4. Append a duplicate step_index (revising step 6) -> falls back to single-file rescan so totals match full parse
  await appendFile(
    fileA,
    JSON.stringify({
      step_index: 6,
      source: 'MODEL',
      type: 'PLANNER_RESPONSE',
      status: 'DONE',
      created_at: '2026-11-29T08:49:05Z',
      model: 'gemini-2.5-pro',
      input_tokens: 2_000,
      cache_read_tokens: 4_000,
      output_tokens: 350,
    }) + '\n',
    'utf8',
  );
  const manifest4 = await scanAntigravityManifest(roots, salt);
  const revised = await updateAntigravityIndex(appended.index, manifest4);
  assert.equal(revised.bodyReads, 2); // 1 tail attempt detected revision + 1 full single-file rescan
  assert.equal(revised.index.files[fileKeyA].total.inputTotal, ANTIGRAVITY_ROOT_EXPECTED.inputTotal + 6_000);
  assert.equal(revised.index.files[fileKeyA].total.outputTotal, ANTIGRAVITY_ROOT_EXPECTED.outputTotal + 350);

  // 5. Persist atomically, reload, and verify cold rescan matches persisted index
  const storagePath = path.join(tmp, 'storage', 'antigravity-index-v1.json');
  await saveAntigravityIndexAtomic(storagePath, revised.index);
  const reloaded = await loadAntigravityIndex(storagePath);
  assert.ok(reloaded);
  const fullFromScratch = await updateAntigravityIndex(createEmptyAntigravityIndex(salt), manifest4);
  assert.deepEqual(reloaded.files[fileKeyA].total, fullFromScratch.index.files[fileKeyA].total);
  assert.deepEqual(reloaded.files[fileKeyA].utcHours, fullFromScratch.index.files[fileKeyA].utcHours);
});

test('scanAntigravityManifest rejects symlinks escaping brain root', async (t) => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'ccu-ag-symlink-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));

  const brainRoot = path.join(tmp, 'brain');
  const outsideFile = path.join(tmp, 'outside.jsonl');
  await writeFile(outsideFile, serializeTranscriptLines(ANTIGRAVITY_SUBAGENT_TRANSCRIPT_ROWS), 'utf8');

  const escapedLogs = path.join(brainRoot, 'conv-escape', '.system_generated', 'logs');
  await mkdir(escapedLogs, { recursive: true });
  await symlink(outsideFile, path.join(escapedLogs, 'transcript.jsonl'));

  const manifest = await scanAntigravityManifest([brainRoot], 'salt');
  assert.equal(manifest.files.length, 0);
});
