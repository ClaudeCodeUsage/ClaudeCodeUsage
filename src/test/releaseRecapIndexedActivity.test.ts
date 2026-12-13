import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createClaudeUsageIndex, updateClaudeUsageIndex } from '../claudeIncrementalIndex';
import { collectClaudeRuntimeHints, restoreClaudeIndexFromDisk, serializeClaudeIndexV1 } from '../claudeIndexStorage';
import { scanUsageManifest } from '../claudeUsageFiles';
import { calculateVersionRange } from '../releaseRecap/range';
import { projectActivity } from '../releaseRecap/story';
import { makePreview } from '../releaseRecap/share';
import { releaseCopy } from '../releaseRecap/copy';
import { createEmptyAntigravityIndex } from '../providers/antigravity/antigravityIndex';
import type { AntigravityProviderSnapshot } from '../providers/antigravity/antigravityUsage';
import { NEUTRAL_CODEX_PROJECT_KEY } from '../providers/codex/codexIdentity';
import { selectProjects, indexedActivity, type RecapIndexes } from '../releaseRecap/indexedActivity';
import { codexFixtureIdentityKey as key, snapshotFixture } from './codexFixtures';

async function selectActivity(indexes: RecapIndexes, root: string, zone: string, now: number,
  pick: Parameters<typeof selectProjects>[1]) {
  const projects = await selectProjects(indexes, pick);
  return projects && indexedActivity(indexes, root, zone, now, projects);
}

const root = '/work/Example';
const now = Date.parse('2026-07-20T23:30:00Z');
const unexpected = async () => assert.fail('unavailable or ambiguous projects cannot be selected');

function antigravity(...names: string[]): AntigravityProviderSnapshot {
  const index = createEmptyAntigravityIndex('fixture');
  const projectLabels = new Map<string, { key: string; name: string }>();
  const tokens = { inputTotal: 2, outputTotal: 0 };
  const models = { example: tokens };
  names.forEach((name, i) => {
    const fileKey = key('file-' + i);
    const projectKey = key('project-' + i);
    projectLabels.set(fileKey, { key: projectKey, name });
    index.files[fileKey] = {
      projectKey, fileKey, sessionKey: key('session-' + i), shortId: 'short', role: 'root',
      size: 3, byteOffset: 3, mtimeMs: 1, ino: 1, maxStepIndex: 1, seenStepCount: 1,
      hadTruncation: false, firstTimestamp: 0, lastTimestamp: 0, turns: 1, checkpoints: 0,
      subagentCalls: 0, total: tokens, models, efforts: {}, qualityFlags: {},
      utcHours: { '2026-07-20T12': { tokens, turns: 1, checkpoints: 0, models } },
    };
  });
  return { provider: 'antigravity', index, projectLabels, limit: null, limits: [] };
}

test('Claude narrows the normalized index group to the exact root, using the configured cutoff day', async () => {
  const claude = createClaudeUsageIndex();
  claude.visibleKeysByProject.set(root.toLowerCase(), new Set(['hit', 'case', 'future', 'missing']));
  for (const [id, path, timestamp] of [
    ['hit', root, '2026-07-20T16:00:00Z'],
    ['case', root.toLowerCase(), '2026-07-18T16:00:00Z'],
    ['future', root, '2026-07-21T16:00:00Z'],
  ]) {
    claude.visibleRecords.set(id, {
      _projectPath: path, _sessionId: 'private-id', timestamp,
      message: { model: 'example', usage: { input_tokens: 1, output_tokens: 0 } },
      get _promptText(): string { throw new Error('unexpected prompt read'); },
    });
  }
  claude.visibleRecords.set('unrelated', {
    get _projectPath(): string { throw new Error('unexpected corpus scan'); },
    timestamp: '', message: { model: 'other', usage: { input_tokens: 1, output_tokens: 0 } },
  });
  const result = await selectActivity({ claude }, root, 'Asia/Shanghai', now, unexpected);
  assert.ok(result);
  assert.equal(result.asOfDay, '2026-07-21');
  assert.equal(result.firstDay, result.asOfDay);
  assert.equal(result.activeDays, 1);
  assert.deepEqual(result.sources[0].issues, ['index-incomplete']);
  assert.doesNotMatch(JSON.stringify(result), /private-id|work|Example/);
  const mismatch = await selectActivity({ claude }, root.toUpperCase(), 'UTC', now, unexpected);
  assert.deepEqual(mismatch?.sources, []);
});

test('a shared project binding is authoritative even when an older folder group disagrees', async () => {
  const second = '/other/Example';
  const row = {
    _projectPath: second, timestamp: '2026-07-18T12:00:00Z', _sessionId: 'private',
    message: { model: 'example', usage: { input_tokens: 1, output_tokens: 0 } },
    get _promptText(): string { throw new Error('must not copy rows'); },
  };
  const binding = {
    projectPath: second, records: [row], complete: false,
    onObservation: () => assert.fail('credits must not register session navigation'),
  };
  const selected: RecapIndexes = { claude: { forRoot: folder => folder === second ? binding : undefined } };
  const exact = await indexedActivity(selected, second, 'UTC', now, []);
  assert.equal(exact?.activeDays, 1);
  assert.equal(exact?.sources[0].coverage, 'partial');
  assert.equal((await indexedActivity(selected, root, 'UTC', now, []))?.activeDays, null);
  const wrong: RecapIndexes = { claude: { forRoot: () => binding } };
  assert.equal(await indexedActivity(wrong, root, 'UTC', now, []), undefined);
  assert.doesNotMatch(JSON.stringify(exact), /private|Example/);
});

test('positive Claude usage survives missing model and session without inventing either', async () => {
  const claude = createClaudeUsageIndex();
  const rows = [
    ['2026-07-19T15:59:59Z', 'linked', 2],
    ['2026-07-19T16:00:00Z', undefined, 1],
    ['2026-07-19T16:01:00Z', 'unknown', 1],
    ['2026-07-17T16:00:00Z', 'zero', 0],
  ] as const;
  claude.visibleKeysByProject.set(root.toLowerCase(), new Set(rows.map(([date]) => date)));
  for (const [timestamp, _sessionId, input_tokens] of rows) {
    claude.visibleRecords.set(timestamp, {
      _projectPath: root, _sessionId, timestamp,
      message: { usage: { input_tokens, output_tokens: 0 } },
      get _promptText(): string { throw new Error('unexpected prompt read'); },
      get _sessionTitle(): string { throw new Error('unexpected title read'); },
    });
  }
  const history = await indexedActivity({ claude }, root, 'Asia/Shanghai', now, []);
  assert.ok(history);
  const selected = history.select({ startDayKey: null, endDayKey: history.asOfDay });
  assert.equal(selected.activeDays, 2);
  assert.equal(selected.sources[0].coverage, 'partial');
  assert.deepEqual(selected.sources[0].issues, ['index-incomplete', 'missing-session', 'unknown-model']);
  assert.deepEqual(selected.days.map(({ day, providers: [p] }) => [day, p.models, p.sessionCount]), [
    ['2026-07-19', [], 1], ['2026-07-20', [], null],
  ]);
});

test('Claude live cwd and restored directory hints stay inferred and never leak into exports', async t => {
  const dir = await mkdtemp(join(tmpdir(), 'ccu-recap-claude-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const folder = join(dir, 'projects', '-work-Example');
  await mkdir(folder, { recursive: true });
  const other = '/elsewhere/Example';
  const rows = [root, other].map((cwd, i) => JSON.stringify({
    type: 'assistant', cwd, timestamp: `2026-07-${18 + i}T12:00:00Z`, requestId: 'request-' + i,
    message: { id: 'message-' + i, usage: { input_tokens: 1, output_tokens: 0 } },
  }));
  await writeFile(join(folder, 'private-session.jsonl'), rows.join('\n') + '\n');
  const manifest = await scanUsageManifest([dir]);
  const { index } = await updateClaudeUsageIndex(createClaudeUsageIndex(), dir, {
    analyzeContent: false, windowDays: 30, manifest,
  });
  const persisted = serializeClaudeIndexV1(index, 'fixture');
  const runtimeHints = collectClaudeRuntimeHints(index.files.values());
  assert.deepEqual(runtimeHints.cwdByEncodedDir, [['-work-Example', root]]);
  const restored = await restoreClaudeIndexFromDisk(persisted, manifest, 'fixture', { probeMetadata: false, runtimeHints });
  const unbound = await restoreClaudeIndexFromDisk(persisted, manifest, 'fixture', { probeMetadata: false });
  assert.equal((await indexedActivity({ claude: unbound.index }, root, 'UTC', now, []))?.activeDays, null);
  const range = calculateVersionRange(
    { kind: 'annotated', timeMs: Date.parse('2026-07-17T12:00:00Z') }, { kind: 'annotated', timeMs: now },
    { startOnly: 0, endOnlyMs: [now] }, 'UTC');
  const copy = releaseCopy('en');
  // A shared encoded directory restores the first folder as a display hint.
  // The second record still belongs exclusively to its own observed cwd.
  for (const claude of [index, restored.index]) {
    const second = await indexedActivity({ claude }, other, 'UTC', now, []);
    assert.equal(second?.firstDay, '2026-07-19');
    assert.equal(second?.activeDays, 1);
    const activity = projectActivity(range, await indexedActivity({ claude }, root, 'UTC', now, []));
    assert.equal(activity.activeDays, 1);
    assert.equal(activity.partial, true);
    const preview = makePreview(range, activity, copy);
    assert.ok(preview);
    for (const text of [preview.markdown, preview.svg]) {
      assert.ok(text.includes('Claude Code (' + copy.inferred + ')'));
      assert.doesNotMatch(text, /Example|private-session|request-|message-|2026-07|elsewhere/);
    }
  }
  // A replacement must remove the alternate membership without mutating
  // the previous generation held by an open recap.
  assert.equal(restored.index.visibleKeysByAlternateCwd.get(other)?.size, 1);
  await writeFile(join(folder, 'private-session.jsonl'), rows[0] + '\n');
  const replaced = await updateClaudeUsageIndex(restored.index, dir, {
    analyzeContent: false, windowDays: 30, manifest: await scanUsageManifest([dir]),
  });
  assert.equal(replaced.index.visibleKeysByAlternateCwd.has(other), false);
  assert.equal(restored.index.visibleKeysByAlternateCwd.get(other)?.size, 1);
  assert.equal((await indexedActivity({ claude: replaced.index }, other, 'UTC', now, []))?.activeDays, null);
});

test('each indexed tool requires explicit selection even on identical names and shares sparse days', async () => {
  const codex = snapshotFixture();
  const ag = antigravity('ClaudeCodeUsage');
  const calls: string[] = [];
  const result = await selectActivity({ codex, antigravity: ag }, '/work/ClaudeCodeUsage', 'UTC', now,
    async (provider, labels) => {
      calls.push(provider);
      assert.deepEqual(labels, provider === 'codex' ? ['ClaudeCodeUsage', 'TianGong'] : ['ClaudeCodeUsage']);
      return labels.indexOf('ClaudeCodeUsage');
    });
  assert.deepEqual(calls, ['codex', 'antigravity']);
  assert.ok(result);
  assert.equal(result.activeDays, 2);
  assert.deepEqual(result.sources.map(source => [source.provider, source.activeDays, source.attribution]), [
    ['codex', 2, 'indexed-project'], ['antigravity', 1, 'inferred'],
  ]);
  assert.doesNotMatch(JSON.stringify(result), /[a-f0-9]{64}|ClaudeCodeUsage|TianGong|仪表板/);
});

test('skipping a provider is independent of cancellation and no evidence remains unknown', async () => {
  const indexes = { codex: snapshotFixture(), antigravity: antigravity('Alpha') };
  const selected = await selectActivity(indexes, root, 'UTC', now,
    async (provider, labels) => provider === 'codex' ? labels.indexOf('TianGong') : -1);
  assert.equal(selected?.firstDay, '2026-06-01');
  assert.equal(selected?.activeDays, 1);
  assert.deepEqual(selected?.sources.map(source => source.provider), ['codex']);
  const skipped = await selectActivity(indexes, root, 'UTC', now, async () => -1);
  assert.equal(skipped?.activeDays, null);
  assert.deepEqual(skipped?.sources, []);
  assert.equal((await selectActivity({}, root, 'UTC', now, unexpected))?.activeDays, null);
  assert.equal(await selectActivity(indexes, root, 'UTC', now,
    async provider => provider === 'codex' ? 0 : undefined), undefined);
  for (const invalid of [undefined, -2, 0.5, 22]) {
    assert.equal(await selectActivity(indexes, root, 'UTC', now, async provider => {
      assert.equal(provider, 'codex');
      return invalid;
    }), undefined);
  }
});

test('unsafe names, neutral identities, conflicting mappings and duplicate labels never reach the picker', async () => {
  const codex = snapshotFixture();
  const [file] = codex.files;
  const candidates = [
    ['a', 'Alpha'], ['b', 'alpha'], ['c', 'Beta'], ['c', 'Gamma'],
    ['d', '/private/user'], ['e', 'user@example.com'], ['f', key('secret')],
    ['g', 'thread-12345678-1234-1234-1234-123456789abc'], ['h', 'project\u202etest'],
    ['i', 'build-0123456789abcdef'], ['j', 'unknown'], ['k', 'abcdef1'],
    ['l', '9VWgNYdg3opPVz2MPvqk2aab'], ['m', 'secret_0ac012a'],
  ].map(([id, projectName]) => [key(id), projectName]);
  candidates.push([NEUTRAL_CODEX_PROJECT_KEY, 'Neutral'], ['raw-id', 'Other']);
  codex.files = candidates.map(([projectKey, projectName]) => ({
    ...file, session: { ...file.session, projectKey, projectName },
  }));
  const ag = antigravity('Repo', 'Repo (2)', 'Duplicate', 'Duplicate', 'Stale', 'Conflict', 'C:\\private\\repo');
  ag.index.files[key('file-4')].qualityFlags['stale-file'] = 1;
  ag.index.files[key('file-5')].projectKey = null;
  const result = await selectActivity({ codex, antigravity: ag }, root, 'UTC', now, unexpected);
  assert.deepEqual(result?.sources, []);
  ag.projectLabels = undefined;
  assert.equal((await selectActivity({ antigravity: ag }, root, 'UTC', now, unexpected))?.activeDays, null);
});

test('Codex can use a safe directory name and never substitutes the title or exposes keys', async () => {
  const codex = snapshotFixture();
  const [file] = codex.files;
  codex.files = [{ ...file, session: {
    ...file.session, projectName: undefined, projectDirectoryName: '示例_1',
    get sessionTitle(): string { throw new Error('unexpected title read'); },
  } }];
  const result = await selectActivity({ codex }, root, 'UTC', now, async (_, labels) => {
    assert.deepEqual(labels, ['示例_1']);
    return 0;
  });
  assert.equal(result?.activeDays, 1);
  assert.equal(result?.sources[0].coverage, 'partial');
  assert.doesNotMatch(JSON.stringify(result), /[a-f0-9]{64}|示例_1/);
});

test('a cancelled scan stops within a large Claude history and publishes no partial result', async () => {
  const claude = createClaudeUsageIndex();
  const keys = new Set(Array.from({ length: 10000 }, (_, i) => String(i)));
  claude.visibleKeysByProject.set(root.toLowerCase(), keys);
  let current = true, reads = 0;
  const record = {
    _projectPath: root, timestamp: '2026-07-19T16:01:00Z',
    get message() {
      if (++reads === 1) setImmediate(() => { current = false; });
      return { usage: { input_tokens: 1, output_tokens: 0 } };
    },
  };
  for (const id of keys) claude.visibleRecords.set(id, record);
  const result = await indexedActivity({ claude }, root, 'UTC', now, [], () => current);
  assert.equal(result, undefined);
  assert.ok(reads > 0 && reads < keys.size);
  const before = reads;
  assert.equal(await indexedActivity({ claude }, root, 'UTC', now, [], () => false), undefined);
  assert.equal(reads, before);
  assert.equal((await indexedActivity({ claude }, root, 'UTC', now, []))?.activeDays, 1);
  assert.equal(reads, before + keys.size);
});

test('large project selection and binding rechecks yield even when most keys are unusable', async () => {
  const codex = snapshotFixture();
  const [file] = codex.files;
  const selection = await selectProjects({ codex }, async () => 0);
  assert.ok(selection);
  let reads = 0;
  const neutral = { ...file, session: {
    ...file.session,
    get projectKey() { reads++; return NEUTRAL_CODEX_PROJECT_KEY; },
  } };
  codex.files = [file, ...Array(10000).fill(neutral)];
  for (const choose of [true, false]) {
    reads = 0;
    let current = true;
    setImmediate(() => { current = false; });
    if (choose) assert.equal(await selectProjects({ codex }, unexpected, () => current), undefined);
    else assert.equal(await indexedActivity({ codex }, root, 'UTC', now, selection, () => current), undefined);
    assert.ok(reads > 0 && reads < 10000);
  }
});
