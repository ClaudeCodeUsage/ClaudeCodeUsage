import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { snapshotFixture } from './codexFixtures';
import { pseudonymousIdentityKey } from '../providers/codex/codexIdentity';
import { createEmptyAntigravityIndex } from '../providers/antigravity/antigravityIndex';
import { buildProjectHistory } from '../projectHistory';
import { projectCatalog, projectHandle, sanitizeHistoryState } from '../projectHistory/catalog';
import { SourceDays, timeline } from '../projectHistory/timeline';

const folder = '/sandbox/one/sample';
const scope = 'document-one';
const salt = 'machine-codex';
const options = { timeZone: 'UTC', asOfDay: '2026-07-20' };
const all = { startDayKey: null, endDayKey: options.asOfDay };
function usage(_projectPath: string, _sessionId: string, day: string, model = 'model-a') {
  return { _projectPath, _sessionId, timestamp: day + 'T12:00:00Z',
    message: { model, usage: { input_tokens: 1, output_tokens: 1 } } };
}

test('the catalog binds only verified directory identities and preserves standalone repository keys', () => {
  const codex = snapshotFixture();
  const cwdKey = pseudonymousIdentityKey(salt, folder);
  codex.files[0].session.projectKey = cwdKey;
  const repoKey = codex.files[1].session.projectKey!;
  codex.files[1].session.projectName = 'sample';
  const index = createEmptyAntigravityIndex('machine-ag');
  const agKey = createHmac('sha256', index.salt).update(JSON.stringify(['antigravity-folder-v1', folder])).digest('hex');
  const antigravity = { index, projectLabels: new Map([['file', { name: 'sample', key: agKey }]]) };
  const source = { scope, roots: [folder, '/sandbox/unindexed'], codex, codexFolderKey: (path: string) => pseudonymousIdentityKey(salt, path), antigravity,
    records: [usage(folder, 'private-id', '2026-04-01'), usage('/sandbox/two/sample', 'second', '2026-02-01')],
    claudeComplete: true };
  const catalog = projectCatalog(source);
  const project = projectHandle(scope, 'claude', folder);
  const item = catalog.resolve({ project });
  assert.equal(item?.claude?.projectPath, folder);
  assert.equal(item?.codex?.projectKey, cwdKey);
  assert.equal(item?.antigravity?.projectKey, agKey);
  assert.equal(catalog.resolve({ project: projectHandle(scope, 'codex', cwdKey) })?.claude?.projectPath, folder);
  assert.equal(catalog.resolve({ project: projectHandle(scope, 'antigravity', agKey) })?.claude?.projectPath, folder);
  const repo = projectHandle(scope, 'codex', repoKey);
  assert.equal(catalog.resolve({ project: repo })?.claude, undefined);
  assert.equal(catalog.resolve({ project, codex: repo })?.codex?.projectKey, repoKey);
  assert.equal(catalog.resolve({ project, codex: project }), undefined);
  const other = projectHandle(scope, 'claude', '/sandbox/two/sample');
  assert.equal(catalog.resolve({ project: other })?.codex, undefined);
  assert.equal(catalog.resolve({ project: other })?.antigravity, undefined);
  assert.equal(catalog.resolve({ project: projectHandle('stale', 'claude', folder) }), undefined);
  assert.equal(projectCatalog({ ...source, codex: null }).resolve({ project, codex: repo }), undefined);
  assert.equal(catalog.projects.filter(p => p.workspace).length, 2);
  assert.doesNotMatch(JSON.stringify(catalog.projects), /sandbox|machine-|private-id|[0-9a-f]{64}/);
});

test('selection restores only bounded handles, valid dates and page offsets', () => {
  const project = projectHandle(scope, 'claude', folder);
  const state = { project, day: '2026-07-20', offset: 25 };
  assert.deepEqual(sanitizeHistoryState({ ...state, title: 'private', path: folder }), state);
  assert.deepEqual(sanitizeHistoryState({ project, day: '2026-02-29', offset: -3 }), { project });
  assert.equal(sanitizeHistoryState({ project: folder }), undefined);
  assert.equal(sanitizeHistoryState({ project, codex: 'raw-name' }), undefined);
  assert.equal(sanitizeHistoryState(null), undefined);
});

test('session pages are exact for a date, provider and project, even outside the recent list', () => {
  const day = '2026-07-20';
  const records = Array.from({length: 26}, (_,i) => usage(folder, 'private-' + i.toString().padStart(2,'0'), day));
  records.push(usage(folder, 'private-25', day, 'model-b'), usage(folder, 'private-25', '2024-01-01', 'old'),
    usage('/another/sample', 'private-25', '2020-01-01', 'unrelated'));
  const history = buildProjectHistory({ ...options, claude: { projectPath: folder, complete: true, records } });
  const selection = history.select(all);
  const first = selection.sessionsOn(day);
  const second = selection.sessionsOn(day, 25);
  assert.equal(first.rows.length, 25);
  assert.equal(second.total, 26);
  assert.deepEqual(second.rows, [{ provider: 'claude', ordinal: 26, models: ['model-a','model-b'],
    firstDay: '2024-01-01', lastDay: day, activeDays: 2, inputTokens: 2, outputTokens: 2 }]);
  assert.doesNotMatch(JSON.stringify([first,second]), /private-|sandbox|unrelated/);
  assert.equal(history.select({startDayKey:day,endDayKey:day}).sessionsOn('2024-01-01').rows.length, 0);
  assert.equal(history.select({startDayKey:day,endDayKey:day}).sessionsOn(day,25).rows[0].activeDays, 1);
  assert.equal(selection.sessionsOn(day, -1).rows.length, 0);
  const key = (provider: string, id: string) => projectHandle('panel', 'claude', provider + id);
  const earlier = selection.sessionsOn('2024-01-01', 0, key).rows[0];
  const later = selection.sessionsOn(day, 25, key).rows[0];
  assert.equal(earlier.handle, later.handle);
  assert.match(earlier.handle!, /^h-[a-f0-9]{32}$/);
  assert.notEqual(earlier.handle, selection.sessionsOn(day, 0, key).rows[0].handle);
});

test('conflicting folder keys never choose by insertion order or override another verified folder', () => {
  const codex = snapshotFixture();
  const key = codex.files[0].session.projectKey!;
  const alias = projectHandle(scope, 'codex', key);
  const other = '/sandbox/two/sample';
  const project = projectHandle(scope, 'claude', other);
  const source = { scope, roots: [folder, other], codex, claudeComplete: true,
    records: [usage(folder, 'first', '2026-04-01'), usage(other, 'second', '2026-04-03')] };
  for (const roots of [source.roots, [other, folder]]) {
    const conflict = projectCatalog({ ...source, roots, codexFolderKey: () => key });
    assert.equal(conflict.resolve({ project: alias })?.claude?.projectPath, undefined);
    assert.equal(conflict.resolve({ project })?.codex, undefined);
  }
  const bound = projectCatalog({ ...source, codexFolderKey: p => p === folder ? key : 'unavailable' });
  assert.equal(bound.resolve({ project, codex: alias }), undefined);
  assert.equal(bound.codexChoices.some(item => item.handle === alias), false);
  assert.deepEqual([...bound.resolve({ project })!.claude!.records], [source.records[1]]);
});

test('paging and host visits reuse a sorted day without rescanning unrelated days for each session', () => {
  const index = new SourceDays('claude', options.asOfDay);
  const day = '2026-07-19';
  for (let n = 99; n >= 0; --n) index.observe(day, 's' + n, ['model'], 1, 1);
  for (let n = 1; n < 1000; ++n) {
    index.observe(new Date(Date.UTC(2023, 0, n)).toISOString().slice(0, 10), 's1', ['model'], 1, 1);
  }
  const history = timeline('UTC', options.asOfDay, [index]);
  const selected = history.select(all);
  const sessions = index.days.get(day)!.sessions;
  const keys = sessions.keys.bind(sessions);
  const get = index.days.get.bind(index.days);
  let sorts = 0, reads = 0;
  sessions.keys = () => { sorts++; return keys(); };
  index.days.get = key => { reads++; return get(key); };
  assert.equal(selected.sessionsOn(day).rows[1].activeDays, 1000);
  assert.equal(selected.sessionsOn(day, 75).rows[0].ordinal, 76);
  const ids: string[] = [];
  selected.visitSessions(day, 'claude', id => ids.push(id));
  assert.equal(ids.length, 100);
  assert.deepEqual(ids, [...ids].sort());
  assert.ok(sorts <= 1 && reads < 10, `sorts=${sorts}, reads=${reads}`);
  assert.equal(history.select({ startDayKey: day, endDayKey: day }).sessionsOn(day).rows[1].activeDays, 1);
});

test('Claude rejects timestamps without a reliable instant and handles repeated daylight-saving hours', () => {
  const records = ['2025-11-02T01:05:00-04:00', '2025-11-02T01:05:00-05:00',
    '2025-11-03T00:30:00', '2025-11-04', '2025-11-05T24:00:00Z'].map(timestamp =>
    ({ ...usage(folder, 'cross', ''), timestamp }));
  const seen: number[] = [];
  const history = buildProjectHistory({ ...options, timeZone: 'America/New_York',
    claude: { projectPath: folder, records, complete: true, onObservation: (_d, _s, ms) => seen.push(ms) } });
  assert.deepEqual(seen, records.slice(0, 2).map(r => Date.parse(r.timestamp)));
  assert.equal(history.activeDays, 1);
  assert.deepEqual(history.sources[0].issues, ['invalid-day']);
  assert.equal(history.select(all).sessionsOn('2025-11-02').rows[0].inputTokens, 2);
});
