import { test, type TestContext } from 'node:test';
import * as assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, readFile, rename, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { ClaudeIndexClient } from '../claudeIndexClient';
import { createClaudeUsageIndex, updateClaudeUsageIndex, type ClaudeUsageIndex } from '../claudeIncrementalIndex';
import { collectClaudeRuntimeHints, restoreClaudeIndexFromDisk, serializeClaudeIndexV1 } from '../claudeIndexStorage';
import { scanUsageManifest } from '../claudeUsageFiles';

const first = '/private-canary/alpha/app';
const second = '/private-canary/beta/app';
const salt = 'test-salt';

function usage(id: string, cwd?: string) {
  return JSON.stringify({
    type: 'assistant', timestamp: '2026-11-01T01:23:45.000Z', cwd, _observedCwd: 'forged',
    message: { id, model: 'claude-sonnet-4-5', usage: { input_tokens: 2, output_tokens: 4 } },
  }) + '\n';
}

async function fixture(t: TestContext) {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-timeline-cwd-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const folder = path.join(root, 'projects', '-shared');
  await mkdir(folder, { recursive: true });
  const file = path.join(folder, 'main.jsonl');
  await writeFile(file, usage('a', first) + usage('b', first) + usage('c') + usage('d', second) +
    usage('e', '  ') + usage('f', second) +
    JSON.stringify({ type: 'custom-title', customTitle: 'synthetic title' }) + '\n');
  return { root, file };
}

function evidence(index: ClaudeUsageIndex) {
  return Object.fromEntries([...index.visibleRecords.values()].map(row => [row.message.id, row._observedCwd]));
}

const expected = { a: first, b: first, c: undefined, d: second, e: undefined, f: second };

test('only observed usage cwd survives title updates and file moves, apart from shared dashboard hints', async t => {
  const { root, file } = await fixture(t);
  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { analyzeContent: false });
  assert.deepEqual(evidence(cold.index), expected);
  assert.doesNotMatch(JSON.stringify(cold.records), /_observedCwd/);
  await rename(file, path.join(path.dirname(file), 'moved.jsonl'));
  const moved = await updateClaudeUsageIndex(cold.index, root, { analyzeContent: false });
  assert.equal(moved.diagnostics.bodyReads, 0);
  assert.deepEqual(evidence(moved.index), expected);
  const persisted = serializeClaudeIndexV1(moved.index, salt);
  assert.doesNotMatch(JSON.stringify(persisted), /observedCwd|private-canary/);
  const manifest = await scanUsageManifest([root]);
  const restored = await restoreClaudeIndexFromDisk(persisted, manifest, salt);
  assert.ok([...restored.index.visibleRecords.values()].every(row => row._projectPath === first));
  assert.ok(Object.values(evidence(restored.index)).every(cwd => cwd === undefined));
  const shared = await restoreClaudeIndexFromDisk(persisted, manifest, salt, {
    runtimeHints: collectClaudeRuntimeHints(restored.index.files.values()),
  });
  assert.ok(Object.values(evidence(shared.index)).every(cwd => cwd === undefined));
});

test('only fresh rows carry per-offset cwd through a real Claude worker, including a disk prefix and new tail', async t => {
  const { root, file } = await fixture(t);
  await writeFile(path.join(path.dirname(file), 'other.jsonl'), usage('g', second));
  const client = new ClaudeIndexClient();
  t.after(() => client.dispose());
  const indexPath = path.join(root, 'worker-index.json');
  const refresh = async () => {
    const result = await client.refreshUnderLease({
      dataDirectory: root, indexPath, salt, analyzeContent: false, windowDays: 30,
      timeZone: 'UTC', pricingBackend: 'anthropic',
    });
    const { index } = await restoreClaudeIndexFromDisk(result.persistedIndex, await scanUsageManifest([root]), salt,
      { probeMetadata: false, runtimeHints: result.runtimeHints });
    return { index, diagnostics: result.diagnostics };
  };
  const cold = await refresh();
  assert.deepEqual(evidence(cold.index), { ...expected, g: second });
  assert.equal(new Set([...cold.index.visibleRecords.values()].map(row => row._projectPath)).size, 1);
  assert.doesNotMatch(await readFile(indexPath, 'utf8'), /observedCwd|private-canary/);
  const warm = await refresh();
  assert.equal(warm.diagnostics.bodyReads, 0);
  assert.ok(Object.values(evidence(warm.index)).every(cwd => cwd === undefined));
  await appendFile(file, usage('h', second));
  const tail = await updateClaudeUsageIndex(warm.index, root, { analyzeContent: false });
  assert.equal(evidence(tail.index).h, second);
  assert.equal(evidence(tail.index).a, undefined);
  assert.equal(evidence(warm.index).h, undefined);
  const roundTrip = await restoreClaudeIndexFromDisk(
    serializeClaudeIndexV1(tail.index, salt), await scanUsageManifest([root]), salt,
    { runtimeHints: collectClaudeRuntimeHints(tail.index.files.values()) },
  );
  const { h, ...prior } = evidence(roundTrip.index);
  assert.equal(h, second);
  assert.ok(Object.values(prior).every(cwd => cwd === undefined));
});
