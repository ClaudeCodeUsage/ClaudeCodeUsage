import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { buildProjectHistory } from '../projectHistory';
import { NEUTRAL_CODEX_PROJECT_KEY } from '../providers/codex/codexIdentity';
import type { CodexFileAggregate } from '../providers/codex/codexIndex';
import type { AntigravityFileAggregate } from '../providers/antigravity/antigravityIndex';
import { createEmptyAntigravityIndex } from '../providers/antigravity/antigravityIndex';
import { resolveAntigravityProjects } from '../providers/antigravity/antigravityProjects';
import type { AntigravityProviderSnapshot } from '../providers/antigravity/antigravityUsage';
import { codexFixtureIdentityKey as key, snapshotFixture } from './codexFixtures';

const options = { timeZone: 'UTC', asOfDay: '2026-07-20' };
const all = { startDayKey: null, endDayKey: options.asOfDay };
const projectKey = key('project');
const tokens = { inputTotal: 2, outputTotal: 0 };
const structural = { patchCalls: 0, toolCalls: 0, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 0 };
function codexFile(day: string, model: string, id: string): CodexFileAggregate {
  return {
    total: tokens, byDay: { [day]: tokens }, byModel: { [model]: tokens }, byEffort: {}, structural,
    session: { projectKey, sessionKey: key(id), role: 'root', projectName: 'sample', sessionTitle: 'private' },
    period: { timeZone: 'UTC', indexedThrough: 1, days: {
      [day]: { total: tokens, byModel: { [model]: tokens }, byEffort: {}, structural },
    } },
  };
}

function codex(...files: CodexFileAggregate[]) {
  const snapshot = snapshotFixture();
  snapshot.files = files;
  snapshot.currentManifestVerified = true;
  snapshot.coverage.complete = true;
  return { projectKey, snapshot };
}

function agFile(id: string, utcHour: string): AntigravityFileAggregate {
  const models = { shared: tokens };
  return {
    projectKey, projectCatalogRevision: key('catalog'), fileKey: key(id), sessionKey: key('same-name'),
    shortId: 'short', role: 'root', size: 3, byteOffset: 3, mtimeMs: 1, ino: 1, maxStepIndex: 1,
    seenStepCount: 1, hadTruncation: false, firstTimestamp: 0, lastTimestamp: 0, turns: 1,
    checkpoints: 0, subagentCalls: 0, total: tokens, models, efforts: {}, qualityFlags: {},
    utcHours: { [utcHour]: { tokens, turns: 1, checkpoints: 0, models } },
  };
}

function inferred(...files: AntigravityFileAggregate[]) {
  const index = createEmptyAntigravityIndex('private-salt');
  for (const file of files) index.files[file.fileKey] = file;
  const projectLabels = resolveAntigravityProjects(index, {
    revision: key('catalog'), roots: [{ key: projectKey, path: '/repo/sample' }],
  });
  const snapshot: AntigravityProviderSnapshot = { provider: 'antigravity', index, projectLabels, limits: [], limit: null };
  return { projectKey, snapshot };
}

test('three explicit sources share civil days, never model firsts, session identities or project names', () => {
  const other = codexFile('2023-08-01', 'wrong', 'other');
  other.session.projectKey = key('another/sample');
  const recent = codexFile('2026-07-20', 'shared', 'same');
  const before = codexFile('2026-07-19', 'old', 'same');
  const result = buildProjectHistory({
    ...options,
    claude: { complete: true, projectPath: '/repo/sample', records: [{
      timestamp: '2026-07-19T15:00:00Z', _sessionId: key('same'), _projectPath: '/repo/sample',
      message: { model: 'shared', usage: { input_tokens: 0, output_tokens: 2 } },
    }] },
    codex: codex(other, recent, before, recent),
    antigravity: inferred(agFile('same', '2026-07-20T16'), agFile('cli', '2026-07-20T17')),
  });
  assert.equal(result.activeDays, 2);
  assert.equal(result.firstDay, '2026-07-19');
  assert.deepEqual(result.sources.map(row => [row.provider, row.activeDays, row.coverage]), [
    ['claude', 1, 'indexed'], ['codex', 2, 'indexed'], ['antigravity', 1, 'indexed'],
  ]);
  const selected = result.select({ startDayKey: '2026-07-20', endDayKey: '2026-07-20' });
  assert.equal(selected.activeDays, 1);
  assert.deepEqual(selected.days[0].providers, [
    { provider: 'codex', attribution: 'indexed-project', firstSeen: false,
      models: ['shared'], firstModels: ['shared'], sessionCount: 1 },
    { provider: 'antigravity', attribution: 'inferred', firstSeen: true,
      models: ['shared'], firstModels: ['shared'], sessionCount: 2 },
  ]);
  const ids: string[] = [];
  selected.visitSessions('2026-07-20', 'antigravity', id => ids.push(id));
  assert.deepEqual(ids, [key('same'), key('cli')].sort());
  assert.doesNotMatch(JSON.stringify([result, selected]), /[a-f0-9]{64}|private|sample|wrong|\/repo/);
});

test('Codex reads canonical files past every display cap and filters neutral and malformed project selectors', () => {
  const old = codexFile('2020-02-29', 'old', 'old-session');
  const source = codex(...Array.from({ length: 1001 }, (_, i) => codexFile('2026-07-20', 'new', String(i))), old);
  const result = buildProjectHistory({ ...options, codex: source });
  assert.equal(result.firstDay, '2020-02-29');
  assert.equal(result.select(all).days[1].providers[0].sessionCount, 1001);
  for (const invalid of [NEUTRAL_CODEX_PROJECT_KEY, 'sample', '']) {
    const file = codexFile('2020-02-29', 'bad', 'thread');
    file.session.projectKey = invalid;
    const rejected = buildProjectHistory({ ...options, codex: { ...codex(file), projectKey: invalid } });
    assert.equal(rejected.activeDays, null);
    assert.deepEqual(rejected.sources[0].issues, ['unresolved-project']);
  }
});

test('Codex retains only dated subtotals, skips structural days and does not spread file-level models', () => {
  const file = codexFile('2026-07-01', 'project-wide', 'session');
  file.total = { inputTotal: 3, outputTotal: 0 };
  file.period!.days['2026-07-01'].byModel = {};
  file.period!.days['2026-07-02'] = {
    total: { inputTotal: 0, outputTotal: 0 }, byModel: {}, byEffort: {}, structural: { ...structural, toolCalls: 1 },
  };
  const source = codex(file);
  source.snapshot.coverage.period.allTime.complete = false;
  const history = buildProjectHistory({ ...options, codex: source });
  assert.equal(history.activeDays, 1);
  assert.deepEqual(history.select(all).days[0].providers[0].models, []);
  assert.deepEqual(history.sources[0].issues, ['index-incomplete', 'partial-period', 'unknown-model']);
});

test('Codex rejects stale or inflated periods and only recovers dated byDay evidence in UTC', () => {
  for (const state of ['missing', 'wrong-zone', 'inflated', 'lineage']) {
    const file = codexFile('2026-07-01', 'wrong', 'session');
    if (state === 'missing') delete file.period;
    if (state === 'wrong-zone') file.period!.timeZone = 'Asia/Shanghai';
    if (state === 'lineage') file.period!.lineageVersion = 99;
    if (state === 'inflated') file.period!.days['2026-07-01'].total = { inputTotal: 7, outputTotal: 0 };
    const source = codex(file);
    source.snapshot.currentManifestVerified = false;
    const utc = buildProjectHistory({ ...options, codex: source });
    assert.equal(utc.firstDay, '2026-07-01');
    assert.deepEqual(utc.sources[0].issues, ['index-incomplete', 'partial-period', 'unknown-model']);
    assert.deepEqual(utc.select(all).days[0].providers[0].models, []);
    const local = buildProjectHistory({ ...options, timeZone: 'Asia/Tokyo', codex: source });
    assert.equal(local.activeDays, null);
    assert.ok(local.sources[0].issues.includes('partial-period'));
  }
});

test('Antigravity requires active labels, rejects stale and conflicting evidence, and flags truncation', () => {
  const stale = agFile('stale', '2026-07-01T12');
  const conflict = agFile('conflict', '2026-07-02T12');
  const valid = agFile('accepted', '2026-07-03T16');
  valid.hadTruncation = true;
  const source = inferred(stale, conflict, valid);
  stale.qualityFlags['stale-file'] = 1;
  conflict.projectKey = null;
  const history = buildProjectHistory({ ...options, timeZone: 'Asia/Shanghai', antigravity: source });
  assert.equal(history.firstDay, '2026-07-04');
  assert.equal(history.activeDays, 1);
  assert.equal(history.sources[0].attribution, 'inferred');
  assert.ok(history.sources[0].issues.includes('index-incomplete'));
  source.snapshot.projectLabels = undefined;
  const disabled = buildProjectHistory({ ...options, antigravity: source });
  assert.equal(disabled.activeDays, null);
  assert.deepEqual(disabled.sources[0].issues, ['unresolved-project']);
});

test('Antigravity never guesses local dates for ambiguous hours or compressed UTC days', () => {
  const hour = agFile('fractional', '2026-07-01T18');
  const compressed = agFile('days', '2026-07-02T01');
  compressed.utcDays = { '2026-07-02': Object.values(compressed.utcHours)[0] };
  compressed.utcHours = {};
  const source = inferred(hour, compressed);
  const utc = buildProjectHistory({ ...options, antigravity: source });
  assert.equal(utc.activeDays, 2);
  const local = buildProjectHistory({ ...options, timeZone: 'Asia/Kolkata', antigravity: source });
  assert.equal(local.activeDays, null);
  assert.deepEqual(local.sources[0].issues, ['ambiguous-day']);
  assert.equal(local.sources[0].coverage, 'partial');
});

test('inconsistent fallback or hour totals cannot create an earlier project event', () => {
  const file = codexFile('2026-07-01', 'stale', 'session');
  delete file.period;
  file.byDay['2021-02-10'] = tokens;
  const ag = agFile('other', '2022-12-31T10');
  ag.total = { inputTotal: 0, outputTotal: 0 };
  const result = buildProjectHistory({ ...options, codex: codex(file), antigravity: inferred(ag) });
  assert.equal(result.firstDay, null);
  for (const source of result.sources) assert.ok(source.issues.includes('invalid-usage'));
});

test('Antigravity preserves a known subtotal when usable buckets do not cover the file', () => {
  const file = agFile('partial', '2026-07-12T14');
  file.total = { inputTotal: 3, outputTotal: 1 };
  file.qualityFlags['invalid-event-timestamp'] = 1;
  const history = buildProjectHistory({ ...options, antigravity: inferred(file) });
  assert.equal(history.activeDays, 1);
  assert.deepEqual(history.sources[0].issues, ['index-incomplete', 'partial-period']);
});

test('missing Antigravity model detail stays unknown and never erases an observed day', () => {
  const file = agFile('checkpoint', '2026-07-14T14');
  Reflect.deleteProperty(Object.values(file.utcHours)[0], 'models');
  const history = buildProjectHistory({ ...options, antigravity: inferred(file) });
  assert.equal(history.activeDays, 1);
  assert.deepEqual(history.sources[0].issues, ['unknown-model']);
  assert.deepEqual(history.select(all).days[0].providers[0].models, []);
});
