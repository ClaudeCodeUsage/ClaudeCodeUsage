import { test, type TestContext } from 'node:test';
import * as assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { scanAntigravityManifest } from '../providers/antigravity/antigravityDiscovery';
import { ANTIGRAVITY_BACKGROUND_MAX_FILES, createEmptyAntigravityIndex, updateAntigravityIndex } from '../providers/antigravity/antigravityIndex';
import { AntigravityIndexClient } from '../providers/antigravity/antigravityIndexClient';
import { runAntigravityWorkerRefresh } from '../providers/antigravity/antigravityIndexWorker';
import { saveAntigravityIndexAtomic, validateAntigravityIndex } from '../providers/antigravity/antigravityIndexStorage';
import { parseAntigravityBytes } from '../providers/antigravity/antigravityParser';

const parent = { path: path.resolve('fictional-workspace'), key: 'a'.repeat(64) };
const nested = { path: path.join(parent.path, 'nested-folder'), key: 'b'.repeat(64) };
const projectCatalog = { roots: [nested, parent], revision: 'c'.repeat(64) };
const first = path.join(parent.path, 'secret-file.ts');
const second = path.join(nested.path, 'another-secret.ts');
const salt = 'test-salt-project';

function row(step_index: number, file: unknown, name = 'read_file') {
  return {
    type: 'PLANNER_RESPONSE', step_index, created_at: '2026-11-29T08:46:15Z',
    model: 'gemini-2.5-pro', input_tokens: 5,
    tool_calls: [{ name, args: { Path: file } }],
  };
}

const line = (value: unknown) => JSON.stringify(value) + '\n';

async function fixture(t: TestContext, count = 1) {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'ccu-ag-match-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const root = path.join(tmp, 'brain');
  const paths: string[] = [];
  for (let i = 0; i < count; i++) {
    const logs = path.join(root, 'raw-conversation-' + i, '.system_generated', 'logs');
    await mkdir(logs, { recursive: true });
    paths.push(path.join(logs, 'transcript.jsonl'));
    await writeFile(paths[i], line(row(1, JSON.stringify(second))));
  }
  return { roots: [root], indexPath: path.join(tmp, 'index.json'), paths };
}

test('Antigravity accepts only explicit file calls with safe paths under a registered folder', () => {
  const match = (value: unknown) =>
    parseAntigravityBytes(Buffer.from(line(value)), { projectCatalog }).projectSteps?.get(1);
  assert.equal(match(row(1, first)), parent.key);
  assert.equal(match(row(1, second, 'edit_file')), nested.key);
  assert.equal(match(row(1, JSON.stringify(second), 'write_file')), nested.key);
  assert.equal(match(row(1, parent.path + '//nested-folder/file.ts')), nested.key);
  assert.equal(match(row(1, nested.path)), undefined);
  const both = row(1, first);
  both.tool_calls.push(...row(1, second).tool_calls);
  assert.equal(match(both), null);
  assert.equal(match(row(1, first, 'run_command')), undefined);
  assert.equal(match({ ...row(1, first), type: 'CHECKPOINT' }), undefined);
  assert.equal(match({ ...row(1, first), type: 'USER_INPUT' }), undefined);
  assert.equal(match({ ...row(1, null), content: first }), undefined);
  for (const file of [
    null, {}, '"broken', JSON.stringify(JSON.stringify(first)), 'secret-file.ts', 'file://' + first,
    parent.path + '-other/file', parent.path + '/nested-folder/../file', first + '\0', first + '\n',
  ]) assert.equal(match(row(1, file)), undefined);
  assert.equal(parseAntigravityBytes(Buffer.from(line(row(1, first)))).projectSteps?.get(1), undefined);
});

test('Antigravity combines evidence across tail reads but drops superseded steps on revision', async (t) => {
  const { roots, paths } = await fixture(t);
  const scan = () => scanAntigravityManifest(roots, salt);
  const cold = await updateAntigravityIndex(createEmptyAntigravityIndex(salt), await scan(), { projectCatalog });
  const key = Object.keys(cold.index.files)[0];
  assert.equal(cold.index.files[key].projectKey, nested.key);
  await appendFile(paths[0], line(row(2, first)));
  const conflict = await updateAntigravityIndex(cold.index, await scan(), { projectCatalog });
  assert.equal(conflict.bodyReads, 1);
  assert.equal(conflict.index.files[key].projectKey, null);
  await appendFile(paths[0], line(row(3, second)));
  const still = await updateAntigravityIndex(conflict.index, await scan(), { projectCatalog });
  assert.equal(still.index.files[key].projectKey, null);
  await appendFile(paths[0], line(row(2, second)));
  const revised = await updateAntigravityIndex(still.index, await scan(), { projectCatalog });
  assert.equal(revised.bodyReads, 2);
  assert.equal(revised.index.files[key].projectKey, nested.key);
  assert.equal(revised.index.files[key].total.inputTotal, 15);
});

test('Antigravity backfills old and changed catalogs within the file budget, with warm no-ops', async (t) => {
  const { roots } = await fixture(t, 2);
  const manifest = await scanAntigravityManifest(roots, salt);
  let result = await updateAntigravityIndex(createEmptyAntigravityIndex(salt), manifest);
  for (const catalog of [projectCatalog, { roots: [parent], revision: 'd'.repeat(64) }]) {
    const options = { projectCatalog: catalog, maxFiles: 1 };
    for (const complete of [false, true]) {
      result = await updateAntigravityIndex(result.index, manifest, options);
      assert.equal(result.bodyReads, 1);
      assert.equal(result.index.coverage.complete, complete);
      const rows = Object.values(result.index.files);
      assert.deepEqual(rows.map(x => x.total.inputTotal), [5, 5]);
      assert.equal(rows[0].projectCatalogRevision, catalog.revision);
      assert.equal(rows[0].projectKey, catalog.roots[0].key);
      assert.equal(rows[1].projectKey, complete ? catalog.roots[0].key : undefined);
    }
    result = await updateAntigravityIndex(result.index, manifest, options);
    assert.equal(result.bodyReads, 0);
    assert.equal(result.indexChanged, false);
  }
  const off = await updateAntigravityIndex(result.index, manifest);
  assert.equal(off.bodyReads, 0);
  assert.equal(off.indexChanged, true);
  assert.doesNotMatch(JSON.stringify(off.index), /projectKey|projectCatalogRevision/);
});

test('Antigravity worker emits and stores only opaque project fields, and rejects invalid cached keys', async (t) => {
  const { roots, indexPath } = await fixture(t);
  const client = new AntigravityIndexClient();
  t.after(() => client.dispose());
  const input = { roots, indexPath, salt, projectCatalog };
  const progress: unknown[] = [];
  const { index } = await client.refresh(input, p => progress.push(p));
  const aggregate = Object.values(index.files)[0];
  assert.equal(aggregate.projectKey, nested.key);
  assert.equal(aggregate.projectCatalogRevision, projectCatalog.revision);
  const persisted = await readFile(indexPath, 'utf8');
  assert.doesNotMatch(persisted + JSON.stringify({ index, progress }),
    /raw-conversation|fictional-workspace|nested-folder|another-secret|read_file|tool_calls/);
  assert.equal((await client.refresh(input)).bodyReads, 0);
  for (const field of ['projectKey', 'projectCatalogRevision']) {
    const tampered = JSON.parse(persisted);
    tampered.files[aggregate.fileKey][field] = first;
    assert.equal(validateAntigravityIndex(tampered), null);
  }
});

test('Antigravity never shares pending worker results across different project catalogs', async (t) => {
  const { roots, indexPath } = await fixture(t);
  const client = new AntigravityIndexClient();
  t.after(() => client.dispose());
  const input = { roots, indexPath, salt };
  const [enabled, disabled] = await Promise.all([
    client.refresh({ ...input, projectCatalog }),
    client.refresh(input),
  ]);
  assert.equal(Object.values(enabled.index.files)[0].projectKey, nested.key);
  assert.equal(Object.values(disabled.index.files)[0].projectKey, undefined);
  assert.equal(disabled.bodyReads, 0);
});

test('a file operation can reveal a second project independently of the step usage fields', async t => {
  const { roots, paths } = await fixture(t);
  const scan = () => scanAntigravityManifest(roots, salt);
  const refresh = async (previous = createEmptyAntigravityIndex(salt)) =>
    (await updateAntigravityIndex(previous, await scan(), { projectCatalog })).index;
  const cold = await refresh();
  const key = Object.keys(cold.files)[0];
  const extra = { ...row(2, first), input_tokens: undefined };
  await appendFile(paths[0], line(extra));
  const conflicting = await refresh(cold);
  assert.equal(conflicting.files[key].projectKey, null);
  assert.deepEqual(conflicting.files[key].total, cold.files[key].total);
  assert.equal((await refresh()).files[key].projectKey, null);
  await appendFile(paths[0], line({ ...extra, tool_calls: row(2, second).tool_calls }));
  const corrected = await refresh(conflicting);
  assert.equal(corrected.files[key].projectKey, nested.key);
  await appendFile(paths[0], line({ ...row(3, first), created_at: 'invalid' }));
  assert.equal((await refresh(corrected)).files[key].projectKey, null);
});

test('one background refresh finishes a partial Antigravity index and a later catalog change', async t => {
  const count = 2 * ANTIGRAVITY_BACKGROUND_MAX_FILES + 2;
  const { roots, indexPath } = await fixture(t, count);
  const input = { roots, indexPath, salt };
  const manifest = await scanAntigravityManifest(roots, salt);
  const partial = await updateAntigravityIndex(createEmptyAntigravityIndex(salt), manifest, { maxFiles: 1 });
  assert.equal(partial.index.coverage.complete, false);
  await saveAntigravityIndexAtomic(indexPath, partial.index);
  const client = new AntigravityIndexClient();
  t.after(() => client.dispose());

  const resumed = await client.refresh(input);
  assert.equal(resumed.index.coverage.complete, true);
  assert.equal(resumed.bodyReads, count - 1);
  const migrated = await client.refresh({ ...input, projectCatalog });
  assert.equal(migrated.index.coverage.complete, true);
  assert.equal(migrated.bodyReads, count);
  assert.equal(migrated.index.coverage.indexedFiles, count);
  for (const file of Object.values(migrated.index.files)) {
    assert.equal(file.projectKey, nested.key);
    assert.equal(file.total.inputTotal, 5);
  }
  const warm = await client.refresh({ ...input, projectCatalog });
  assert.equal(warm.bodyReads, 0);
  assert.equal(warm.indexChanged, false);
});

test('cancelling at the last Antigravity progress update preserves the previous index', async t => {
  const { roots, indexPath } = await fixture(t);
  const current = await updateAntigravityIndex(createEmptyAntigravityIndex(salt), await scanAntigravityManifest(roots, salt));
  await saveAntigravityIndexAtomic(indexPath, current.index);
  const before = await readFile(indexPath, 'utf8');
  let cancelled = false;
  const events: string[] = [];
  await runAntigravityWorkerRefresh({ type: 'refresh', requestId: 'test', roots, indexPath, salt, projectCatalog }, {
    isCancelled: () => cancelled,
    post(message) {
      if (message.type === 'progress') cancelled = true;
      events.push(message.type === 'error' ? message.error.code : message.type);
    },
  });
  assert.deepEqual(events, ['progress', 'cancelled']);
  assert.equal(await readFile(indexPath, 'utf8'), before);
});

test('Antigravity byte batches yield and skip failed files without retrying or accepting partial proof', async t => {
  const { roots } = await fixture(t, 4);
  const manifest = await scanAntigravityManifest(roots, salt);
  let yields = 0;
  const options = {
    maxBytes: 1,
    yieldBetweenBatches: async () => { yields++; },
  };
  await rm(manifest.files[1].fsPath);
  const previous = createEmptyAntigravityIndex(salt);
  const result = await updateAntigravityIndex(previous, manifest, options);
  assert.equal(result.bodyReads, 3);
  assert.equal(result.failedFiles, 1);
  assert.equal(result.index.coverage.complete, false);
  assert.equal(result.index.coverage.indexedFiles, 3);
  assert.equal(yields, 2);

  let cancelled = false;
  const cancelOptions = {
    ...options,
    shouldCancel: () => cancelled,
    yieldBetweenBatches: async () => { cancelled = true; },
  };
  const pair = { ...manifest, files: manifest.files.slice(-2) };
  await assert.rejects(updateAntigravityIndex(previous, pair, cancelOptions), { name: 'AntigravityIndexCancelledError' });
});
