import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { appendFile, mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { createClaudeUsageIndex, updateClaudeUsageIndex } from '../claudeIncrementalIndex';
import { collectClaudeRuntimeHints, restoreClaudeIndexFromDisk, serializeClaudeIndexV1 } from '../claudeIndexStorage';
import { scanUsageManifest } from '../claudeUsageFiles';
import { buildProjectHistory } from '../projectHistory';
import { projectCatalog, projectHandle } from '../projectHistory/catalog';
import type { ClaudeUsageRecord } from '../types';

const a = '/canary/one/atlas', b = '/canary/two/atlas', salt = 'synthetic-salt';
function line(n: number, cwd?: string) {
  return JSON.stringify({ type: 'assistant', cwd, requestId: 'req' + n, timestamp: '2026-04-0' + n + 'T08:00:00Z',
    message: { id: 'msg' + n, model: 'claude-sonnet-4-5', usage: { input_tokens: n, output_tokens: 1 } } }) + '\n';
}

function timeline(records: ClaudeUsageRecord[], folder: string) {
  const scope = 'fixture';
  const catalog = projectCatalog({ scope, roots: [a, b], records, claudeComplete: true });
  const project = projectHandle(scope, 'claude', folder);
  return buildProjectHistory({ ...catalog.resolve({ project }), timeZone: 'UTC', asOfDay: '2026-07-01' });
}

test('only the exact Claude usage offset supplies a folder across worker handoff, cache restore and append', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-history-clone-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const dir = path.join(root, 'projects', '-canary-one-atlas');
  await mkdir(dir, { recursive: true });
  const file = path.join(dir, 'same-session.jsonl');
  await writeFile(file, line(1, a) + line(2, b) + line(3) + line(4, a));
  const cold = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { analyzeContent: false });
  const disk = serializeClaudeIndexV1(cold.index, salt);
  assert.doesNotMatch(JSON.stringify(disk), /canary|observedCwd/);
  const manifest = await scanUsageManifest([root]);
  const hints = collectClaudeRuntimeHints(cold.index.files.values());
  const handoff = await restoreClaudeIndexFromDisk(disk, manifest, salt, { runtimeHints: structuredClone(hints) });
  const rows = [...handoff.index.visibleRecords.values()];
  assert.deepEqual(rows.map(row => row._observedCwd), [a, b, undefined, a]);
  assert.ok(rows.every(row => !Object.keys(row).includes('_observedCwd')));
  assert.equal(timeline(rows, a).activeDays, 2);
  assert.equal(timeline(rows, b).firstDay, '2026-04-02');
  assert.deepEqual(timeline(rows, a).sources[0].issues, ['directory-hint']);
  const cache = await restoreClaudeIndexFromDisk(disk, manifest, salt, {
    runtimeHints: { cwdByEncodedDir: hints.cwdByEncodedDir },
  });
  const restored = [...cache.index.visibleRecords.values()];
  assert.equal(timeline(restored, a).activeDays, null);
  assert.deepEqual(timeline(restored, a).sources[0].issues, ['directory-hint']);
  assert.equal(timeline(restored, b).activeDays, null);
  await appendFile(file, line(5, b));
  const appended = await updateClaudeUsageIndex(cache.index, root, { analyzeContent: false });
  const after = [...appended.index.visibleRecords.values()];
  assert.equal(timeline(after, a).activeDays, null);
  assert.equal(timeline(after, b).firstDay, '2026-04-05');
  assert.doesNotMatch(JSON.stringify(serializeClaudeIndexV1(appended.index, salt)), /canary|observedCwd/);
});

test('missing session alongside a linked session leaves the day count unknown and exposes the linked subset', () => {
  const base = { timestamp: '2026-04-01T12:00:00Z', _projectPath: a,
    message: { model: 'model', usage: { input_tokens: 1, output_tokens: 1 } } };
  const history = timeline([base, { ...base, _sessionId: 'linked' }], a);
  const selected = history.select({ startDayKey: null, endDayKey: '2026-07-01' });
  assert.equal(selected.days[0].providers[0].sessionCount, null);
  assert.equal(selected.sessionsOn('2026-04-01').total, 1);
  assert.deepEqual(history.sources[0].issues, ['missing-session']);
});
