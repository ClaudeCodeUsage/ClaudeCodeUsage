import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import type { ClaudeUsageRecord } from '../types';
import { buildProjectHistory } from '../projectHistory';

const projectPath = '/work/one/sample';
const options = { timeZone: 'Asia/Shanghai', asOfDay: '2026-12-12' };
const all = { startDayKey: null, endDayKey: options.asOfDay };
const oneDay = (day: string) => ({ startDayKey: day, endDayKey: day });

function usage(timestamp: string, session: string, model = 'model-a'): ClaudeUsageRecord {
  return {
    timestamp,
    _sessionId: session,
    _projectPath: projectPath,
    _projectName: 'sample',
    _sessionTitle: 'sensitive-title',
    message: { model, usage: { input_tokens: 1, output_tokens: 0 } },
  };
}

function history(records: ClaudeUsageRecord[], complete = true) {
  return buildProjectHistory({ ...options, claude: { projectPath, records, complete } });
}

test('retained project history predates the matrix and recent-session caps', () => {
  const recent = Array.from({ length: 1_002 }, (_, i) => usage('2026-12-12T03:00:00Z', 'recent-' + i));
  const old = usage('2024-02-28T16:00:00Z', 'old-private-id');
  const rows = [...recent, old, old];
  const result = history(rows);
  assert.equal(result.firstDay, '2024-02-29');
  assert.equal(result.lastDay, '2026-12-12');
  assert.equal(result.activeDays, 2);
  const selected = result.select(oneDay('2024-02-29'));
  assert.equal(selected.activeDays, 1);
  assert.deepEqual(selected.days, [{
    day: '2024-02-29',
    providers: [{
      provider: 'claude', attribution: 'runtime-directory', firstSeen: true,
      models: ['model-a'], firstModels: ['model-a'], sessionCount: 1,
    }],
  }]);
  const ids: string[] = [];
  selected.visitSessions('2024-02-29', 'claude', id => ids.push(id));
  selected.visitSessions('2026-12-12', 'claude', id => ids.push(id));
  selected.visitSessions('2024-02-29', 'codex', id => ids.push(id));
  assert.deepEqual(ids, ['old-private-id']);
  const full = result.select(all);
  assert.equal(full.days[1].providers[0].sessionCount, recent.length);
  assert.deepEqual(full.days, history(rows.reverse()).select(all).days);
  assert.doesNotMatch(JSON.stringify([result, full]), /sensitive-title|old-private-id|recent-|\/work|sample/);
});

test('calendar selection preserves first observations and distinct models of a cross-day session', () => {
  const before = usage('2026-05-01T15:59:59Z', 'thread');
  const after = usage('2026-05-01T16:00:00Z', 'thread', 'model-b');
  const also = usage('2026-05-01T16:01:00Z', 'thread');
  const result = history([after, before, also, after]);
  const selected = result.select(oneDay('2026-05-02'));
  assert.equal(result.firstDay, '2026-05-01');
  assert.equal(selected.firstDay, '2026-05-02');
  assert.equal(selected.lastDay, '2026-05-02');
  assert.deepEqual(selected.days[0].providers[0], {
    provider: 'claude', attribution: 'runtime-directory', firstSeen: false,
    models: ['model-a', 'model-b'], firstModels: ['model-b'], sessionCount: 1,
  });
  const found: string[] = [];
  for (const day of ['2026-05-01', '2026-05-02']) {
    result.select(all).visitSessions(day, 'claude', id => found.push(id));
  }
  assert.deepEqual(found, ['thread', 'thread']);
  assert.equal(result.select(oneDay('2026-05-03')).activeDays, null);
  assert.throws(() => result.select(oneDay('2026-02-29')), RangeError);
  assert.throws(() => result.select({ startDayKey: '2026-03-02', endDayKey: '2026-03-01' }), RangeError);
  assert.throws(() => result.select({ ...all, endDayKey: 'invalid' }), RangeError);
});

test('rejects name, path prefix, case and encoded matches, future dates and non-usage markers', () => {
  const row = usage('2024-01-01T12:00:00Z', 'other');
  const ignored = [
    ...['/work/two/sample', projectPath + '-copy', projectPath + '/nested',
      '/work/One/sample', '-work-one-sample', undefined].map(_projectPath => ({ ...row, _projectPath })),
    { ...row, _isUserPrompt: true }, { ...row, isApiErrorMessage: true },
    usage(row.timestamp, 'synthetic', '<synthetic>'),
    usage('2026-12-12T16:00:00Z', 'future'),
    { ...row, message: { model: 'zero', usage: { input_tokens: 0, output_tokens: 0 } } },
  ];
  const empty = history(ignored);
  assert.equal(empty.activeDays, null);
  assert.equal(empty.firstDay, null);
  assert.equal(empty.lastDay, null);
  assert.deepEqual(empty.select(all).days, []);
  assert.equal(buildProjectHistory(options).activeDays, null);
  for (const invalid of ['sample', '-work-one-sample', '', '/work/../sample']) {
    const bad = buildProjectHistory({ ...options, claude: {
      projectPath: invalid, records: [{ ...row, _projectPath: invalid }], complete: true,
    } });
    assert.equal(bad.activeDays, null);
    assert.deepEqual(bad.sources[0].issues, ['unresolved-project']);
  }
});

test('keeps dated evidence from partial indexes without fabricating sessions or unsafe model labels', () => {
  const entry = usage('2026-01-01T12:00:00Z', 'secret', '/private/model');
  const row = {
    ...entry, _sessionId: undefined,
    message: { ...entry.message, usage: { input_tokens: 0, output_tokens: 0,
      cache_creation: { ephemeral_5m_input_tokens: 2, ephemeral_1h_input_tokens: 0 } } },
  };
  Object.defineProperty(row, '_promptText', { get() { throw new Error('unexpected body access'); } });
  Object.defineProperty(row, '_sessionTitle', { get() { throw new Error('unexpected title access'); } });
  const result = history([
    row, usage('not-a-date', 'bad'),
    { ...usage('2026-01-03T11:00:00Z', 'bad'), message: {
      model: 'bad', usage: { input_tokens: NaN, output_tokens: 1 },
    } },
  ], false);
  assert.deepEqual(result.sources[0].issues,
    ['index-incomplete', 'invalid-day', 'invalid-usage', 'missing-session', 'unknown-model']);
  assert.equal(result.sources[0].coverage, 'partial');
  assert.equal(result.activeDays, 1);
  const event = result.select(all).days[0].providers[0];
  assert.equal(event.sessionCount, null);
  assert.deepEqual(event.models, []);
  assert.deepEqual(event.firstModels, []);
  assert.doesNotMatch(JSON.stringify(event), /private|secret/);
});

test('Claude records without a model still establish activity and mark the missing detail', () => {
  const row = usage('2026-05-01T12:00:00Z', 'known');
  delete row.message.model;
  const result = history([row]);
  assert.equal(result.firstDay, '2026-05-01');
  assert.deepEqual(result.sources[0].issues, ['unknown-model']);
  assert.deepEqual(result.select(all).sessionsOn('2026-05-01').rows[0].models, []);
});

test('selected model spans count civil days and cannot relabel an old model as new', () => {
  const a = usage('2026-01-01T12:00:00Z', 'first');
  const b = usage('2026-01-09T12:00:00Z', 'second');
  const c = usage('2026-01-09T12:30:00Z', 'third', 'model-b');
  const result = history([c, a, b, b], false);
  assert.deepEqual(result.sources[0].models, [
    { model: 'model-a', firstDay: '2026-01-01', lastDay: '2026-01-09', activeDays: 2 },
    { model: 'model-b', firstDay: '2026-01-09', lastDay: '2026-01-09', activeDays: 1 },
  ]);
  const selected = result.select(oneDay('2026-01-09'));
  assert.equal(selected.sources[0].coverage, 'partial');
  assert.equal(selected.sources[0].models[0].activeDays, 1);
  assert.deepEqual(selected.days[0].providers[0].firstModels, ['model-b']);
  const empty = result.select(oneDay('2026-01-02'));
  assert.equal(empty.sources[0].activeDays, null);
  assert.deepEqual(empty.sources[0].models, []);
});

test('a nonexistent calendar date must not normalize to another active day', () => {
  const result = history([usage('2026-02-29T00:00:00Z', 'invalid')]);
  assert.equal(result.activeDays, null);
  assert.deepEqual(result.sources[0].issues, ['invalid-day']);
});
