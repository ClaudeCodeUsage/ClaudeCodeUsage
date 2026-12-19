import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  dayKeyInRange,
  normalizeGlobalTimeRange,
  resolveGlobalTimeRange,
  sliceDailyPoints,
  projectClaudeRange,
  projectCodexRange,
  projectAntigravityRange,
  projectComparison,
} from '../timeRangeProjection';

import { comparisonTotals } from '../comparisonTotals';
import { ClaudeDataLoader } from '../dataLoader';
import { dayKeyInZone, hourKeyInZone } from '../dateKeys';
import { I18n } from '../i18n';
import { setCustomModelPricing } from '../pricing';
import { buildCodexUsageView } from '../providers/codex/codexUsage';
import { createEmptyAntigravityIndex, type AntigravityFileAggregate } from '../providers/antigravity/antigravityIndex';
import { buildAntigravityUsageView } from '../providers/antigravity/antigravityUsage';
import type { ClaudeUsageRecord } from '../types';
import { resolveDashboardRoute } from '../dashboardNavigation';
import { codexWebviewFixture } from './codexWebviewFixtures';
import { codexFixtureIdentityKey } from './codexFixtures';

const now = Date.parse('2026-03-08T19:00:00Z');

test('validates canonical, ordered civil dates without shifting the end day', () => {
  for (const input of ['today', '7d', '30d', 'all']) assert.equal(normalizeGlobalTimeRange(input), input);
  for (const [startDate, endDate] of [
    ['', '2026-01-01'], ['2026-2-01', '2026-02-01'], ['2026-02-29', '2026-03-01'],
    ['2026-04-31', '2026-05-01'], ['2026-03-10', '2026-03-09'],
    ['2026-03-10T00:00:00Z', '2026-03-10'],
  ]) {
    assert.equal(normalizeGlobalTimeRange({ kind: 'custom', startDate, endDate }), null);
  }
  const leapDay = { kind: 'custom' as const, startDate: '2024-02-29', endDate: '2024-02-29' };
  assert.deepEqual(normalizeGlobalTimeRange(leapDay), leapDay);
  assert.deepEqual(normalizeGlobalTimeRange('2024-02-29~2024-02-29'), leapDay);
  assert.equal(normalizeGlobalTimeRange('2024-02-29~2024-02-29~2024-03-01'), null);
  for (const timeZone of ['UTC', 'America/Los_Angeles', 'Asia/Hong_Kong']) {
    assert.deepEqual(resolveGlobalTimeRange(leapDay, timeZone, now), {
      startDayKey: '2024-02-29', endDayKey: '2024-02-29',
    });
  }
});

test('presets use inclusive civil dates across DST and both sides of UTC', () => {
  const cases = [
    ['UTC', '2026-03-08', '2026-03-02', '2026-02-07'],
    ['America/Los_Angeles', '2026-03-08', '2026-03-02', '2026-02-07'],
    ['Asia/Hong_Kong', '2026-03-09', '2026-03-03', '2026-02-08'],
  ] as const;
  for (const [zone, endDayKey, sevenDayStart, monthStart] of cases) {
    assert.deepEqual(resolveGlobalTimeRange('today', zone, now), { startDayKey: endDayKey, endDayKey });
    assert.deepEqual(resolveGlobalTimeRange('7d', zone, now), { startDayKey: sevenDayStart, endDayKey });
    assert.deepEqual(resolveGlobalTimeRange('30d', zone, now), { startDayKey: monthStart, endDayKey });
    assert.deepEqual(resolveGlobalTimeRange('all', zone, now), { startDayKey: null, endDayKey });
  }
  const midnight = Date.parse('2026-03-08T04:00:00Z');
  assert.equal(resolveGlobalTimeRange('today', 'America/Los_Angeles', midnight).endDayKey, '2026-03-07');
  assert.equal(resolveGlobalTimeRange('today', 'UTC', midnight).endDayKey, '2026-03-08');
});

test('selects both civil endpoints without mutating or densifying indexed rows', () => {
  const rows = Object.freeze(['2026-03-01', '2026-03-02', '2026-03-08', '2026-03-09']);
  const bounds = resolveGlobalTimeRange('7d', 'UTC', now);
  assert.equal(dayKeyInRange('', bounds), false);
  assert.deepEqual(sliceDailyPoints(rows, bounds, (day) => day), ['2026-03-02', '2026-03-08']);
  assert.deepEqual(rows, ['2026-03-01', '2026-03-02', '2026-03-08', '2026-03-09']);
});

const timings = ['2026-03-08T02:00:00Z', '2026-03-08T19:00:00Z'];
const tokens = { inputTotal: 80, outputTotal: 20, cachedInput: 30 };

function providerFixtures(timeZone: string) {
  const claudeRecords: ClaudeUsageRecord[] = timings.map((timestamp) => ({
    timestamp,
    _sessionId: 'claude-range-session',
    _projectName: 'Demo',
    _projectPath: '/demo',
    _gitBranch: 'range',
    message: {
      model: 'claude-sonnet-4-5', usage: {
        input_tokens: 50, output_tokens: 20, cache_creation_input_tokens: 10, cache_read_input_tokens: 30,
      },
    },
  }));
  const codexSnapshot = codexWebviewFixture();
  const codexFile = codexSnapshot.files[0];
  const structural = { patchCalls: 0, toolCalls: 0, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 0 };
  const codexModel = 'gpt-5.6-sol';
  const codexDays = Object.fromEntries(
    timings.map((time) => dayKeyInZone(new Date(time), timeZone)).map((day, index, days) => {
      const repeated = days[0] === days[1];
      const sliceTokens = repeated ? { inputTotal: 160, outputTotal: 40, cachedInput: 60 } : tokens;
      return [day, { total: sliceTokens, byModel: { [codexModel]: sliceTokens }, byEffort: {}, structural,
        firstObservedAt: Date.parse(timings[repeated ? 0 : index]), lastObservedAt: Date.parse(timings[index]) }];
    }),
  );
  codexFile.total = { inputTotal: 160, outputTotal: 40, cachedInput: 60 };
  codexFile.byModel = { [codexModel]: codexFile.total };
  codexFile.period = { timeZone, indexedThrough: 1, days: codexDays };
  codexFile.today = undefined;
  codexSnapshot.files = [codexFile];
  codexSnapshot.coverage.period.timeZone = timeZone;
  codexSnapshot.coverage.period.asOfDay = dayKeyInZone(new Date(now), timeZone);
  const codex = buildCodexUsageView(codexSnapshot, now);

  const antigravityIndex = createEmptyAntigravityIndex('range-fixture');
  const antigravityModel = 'gemini-2.5-pro';
  const file: AntigravityFileAggregate = {
    fileKey: 'file-1', sessionKey: 'session-1', shortId: 'session-1', role: 'root', size: 1, mtimeMs: 1,
    ino: 1, byteOffset: 1, maxStepIndex: 1, seenStepCount: 2, hadTruncation: false,
    firstTimestamp: Date.parse(timings[0]), lastTimestamp: Date.parse(timings[1]), turns: 2, checkpoints: 0,
    subagentCalls: 0, total: { inputTotal: 160, outputTotal: 40, cachedInput: 60 },
    models: { [antigravityModel]: { inputTotal: 160, outputTotal: 40, cachedInput: 60 } },
    efforts: {}, qualityFlags: {},
    utcHours: Object.fromEntries(timings.map((time) => [
      time.slice(0, 13), { tokens, turns: 1, checkpoints: 0, models: { [antigravityModel]: tokens } },
    ])),
  };
  antigravityIndex.files[file.fileKey] = file;
  const antigravity = buildAntigravityUsageView({ provider: 'antigravity', index: antigravityIndex, limits: [], limit: null },
    { timeZone, now });
  return { claude: { daily: [], records: claudeRecords }, codex, antigravity, codexSnapshot, antigravityIndex };
}

test('projects the same civil window for Claude, Codex and Antigravity in all presets and custom ranges', () => {
  for (const timeZone of ['UTC', 'America/Los_Angeles', 'Asia/Hong_Kong']) {
    const { claude, codex, antigravity, codexSnapshot, antigravityIndex } = providerFixtures(timeZone);
    const snapshotsBefore = structuredClone({ codexSnapshot, antigravityIndex });
    const today = resolveGlobalTimeRange('today', timeZone, now).endDayKey;
    const custom = { kind: 'custom' as const, startDate: today, endDate: today };
    for (const range of ['today', '7d', '30d', 'all', custom] as const) {
      const rows = projectComparison(range, timeZone, { claude, codex, antigravity }, now);
      const expectedEvents = (range === 'today' || range === custom) && timeZone !== 'UTC' ? 1 : 2;
      assert.deepEqual(rows.map(({ provider }) => provider), ['claude', 'codex', 'antigravity']);
      assert.deepEqual(rows.map(({ freshTokens }) => freshTokens), [70, 70, 70].map((v) => v * expectedEvents));
      assert.deepEqual(rows.map(({ cacheReadTokens }) => cacheReadTokens), [30, 30, 30].map((v) => v * expectedEvents));
      assert.deepEqual(rows.map(({ cacheWriteTokens }) => cacheWriteTokens), [10 * expectedEvents, undefined, undefined]);
      assert.deepEqual(rows.map(({ sessions }) => sessions), [1, 1, 1]);
      assert.deepEqual(rows.map(({ models }) => models[0].freshTokens), [70, 70, 70].map((v) => v * expectedEvents));
      assert.ok(rows.every(({ daily, activeDays }) => activeDays === daily.length));
      assert.ok(rows.every(({ daily }) => daily.every(({ day }) => dayKeyInRange(day, resolveGlobalTimeRange(range, timeZone, now)))));
    }
    assert.deepEqual({ codexSnapshot, antigravityIndex }, snapshotsBefore);
  }
});

test('scopes the workspace/session totals of a session spanning two civil dates', () => {
  const timeZone = 'Asia/Hong_Kong';
  const { claude, codex, antigravity } = providerFixtures(timeZone);
  const bounds = resolveGlobalTimeRange('today', timeZone, now);
  const claudeSessions = projectClaudeRange(claude, bounds, timeZone, 'sessions');
  assert.equal(claudeSessions.sessions[0].data.totalInputTokens, 50);
  assert.equal(claudeSessions.hourly[0].hour, hourKeyInZone(new Date(timings[1]), timeZone) + ':00');
  const workspaces = projectClaudeRange({ ...claude, groupingMode: 'flat' }, bounds, timeZone, 'workspaces');
  assert.equal(workspaces.projects[0].data.totalInputTokens, 50);
  assert.equal(workspaces.branches[0].data.totalInputTokens, 50);

  const codexSessions = projectCodexRange(codex, bounds, 'sessions');
  assert.equal(codexSessions.sessions[0].total.input, 80);
  assert.equal(projectCodexRange(codex, bounds, 'workspaces').projects[0].scope.total.input, 80);
  const antigravitySessions = projectAntigravityRange(antigravity, bounds, 'sessions');
  assert.equal(antigravitySessions.sessions[0].totals.input, 80);
  assert.equal(projectAntigravityRange(antigravity, bounds, 'workspaces').projects[0].totals.input, 80);
});

test('Claude exports include older sessions and projects beyond the dashboard caps in the selected range', () => {
  const zone = 'Asia/Hong_Kong';
  const { claude } = providerFixtures(zone);
  const records = Array.from({ length: 1001 }, (_, i) => ({
    ...claude.records[1], _sessionId: 'session-' + i, _projectPath: '/demo/repo-' + (i % 61),
  }));
  // One session also has usage on the preceding civil day.
  records.push({ ...records[0], timestamp: timings[0] });
  const source = {
    records, groupingMode: 'flat' as const,
    daily: projectClaudeRange({ records, daily: [] }, resolveGlobalTimeRange('all', zone, now), zone).daily,
    sessions: ClaudeDataLoader.getSessionBreakdown(records, undefined, zone),
    projects: ClaudeDataLoader.getProjectBreakdown(records, 60, 'flat', []),
  };
  for (const range of ['all', 'today'] as const) {
    const bounds = resolveGlobalTimeRange(range, zone, now);
    const expected = (range === 'today' ? 1001 : 1002) * 50;
    const sessions = projectClaudeRange(source, bounds, zone, 'sessions', 'export').sessions;
    const projects = projectClaudeRange(source, bounds, zone, 'workspaces', 'export').projects;
    assert.equal(new Set(sessions.map(row => row.sessionId)).size, 1001, range);
    assert.equal(new Set(projects.map(row => row.groupName)).size, 61, range);
    assert.equal(sessions.reduce((sum, row) => sum + row.data.totalInputTokens, 0), expected);
    assert.equal(projects.reduce((sum, row) => sum + row.data.totalInputTokens, 0), expected);
    assert.equal(projectClaudeRange(source, bounds, zone, 'sessions').sessions.length, 1000);
    assert.equal(projectClaudeRange(source, bounds, zone, 'workspaces').projects.length, 60);
  }
});

test('Claude exports keep tokens from zero-priced continuations with no new prompt in range', () => {
  const zone = 'Asia/Hong_Kong';
  const { claude } = providerFixtures(zone);
  try {
    setCustomModelPricing('{"export-fixture":0}');
    for (const record of claude.records) record.message.model = 'export-fixture';
    const bounds = resolveGlobalTimeRange('today', zone, now);
    const exported = projectClaudeRange(claude, bounds, zone, 'sessions', 'export');
    assert.equal(exported.data.totalCost, 0);
    assert.equal(exported.sessions.length, 1);
    assert.equal(exported.sessions[0].data.totalInputTokens, 50);
  } finally {
    setCustomModelPricing('');
  }
});

test('Codex session export includes all matching threads without expanding dashboard rows', () => {
  const zone = 'Asia/Hong_Kong';
  const { codexSnapshot } = providerFixtures(zone);
  const template = codexSnapshot.files[0];
  codexSnapshot.files = Array.from({ length: 1001 }, (_, i) => ({
    ...template, session: { ...template.session, sessionKey: codexFixtureIdentityKey('range-' + i) },
  }));
  const view = buildCodexUsageView(codexSnapshot, now);
  for (const range of ['all', 'today'] as const) {
    const bounds = resolveGlobalTimeRange(range, zone, now);
    const exported = projectCodexRange(view, bounds, 'sessions', 'export');
    assert.equal(new Set(exported.sessions.map(row => row.sessionKey)).size, 1001, range);
    const expected = (range === 'today' ? 80 : 160) * 1001;
    assert.equal(exported.sessions.reduce((sum, row) => sum + row.total.input, 0), expected);
    assert.equal(projectCodexRange(view, bounds, 'sessions').sessions.length, 1000);
  }
});

test('Antigravity session export includes all matching sessions without expanding dashboard rows', () => {
  const zone = 'Asia/Hong_Kong';
  const { antigravityIndex } = providerFixtures(zone);
  const template = antigravityIndex.files['file-1'];
  antigravityIndex.files = {};
  for (let i = 0; i < 1001; i += 1) {
    const fileKey = `file-${String(i).padStart(4, '0')}`;
    antigravityIndex.files[fileKey] = {
      ...template,
      fileKey,
      sessionKey: `session-${String(i).padStart(4, '0')}`,
      shortId: `s${String(i).padStart(4, '0')}`,
      lastTimestamp: template.lastTimestamp - i * 1_000,
    };
  }
  const view = buildAntigravityUsageView(
    { provider: 'antigravity', index: antigravityIndex, limits: [], limit: null },
    { timeZone: zone, now },
  );
  assert.equal(view.sessions.length, 1000);
  for (const range of ['all', 'today'] as const) {
    const bounds = resolveGlobalTimeRange(range, zone, now);
    const exported = projectAntigravityRange(view, bounds, 'sessions', 'export');
    assert.equal(new Set(exported.sessions.map(row => row.sessionKey)).size, 1001, range);
    const expected = (range === 'today' ? 80 : 160) * 1001;
    assert.equal(exported.sessions.reduce((sum, row) => sum + row.totals.input, 0), expected);
    assert.equal(projectAntigravityRange(view, bounds, 'sessions').sessions.length, 1000);
  }
});

test('does not relabel legacy UTC-only Codex buckets or unassignable Antigravity bins as configured days', () => {
  const timeZone = 'Asia/Hong_Kong';
  const { codexSnapshot, antigravityIndex } = providerFixtures(timeZone);
  delete codexSnapshot.files[0].period;
  const codex = buildCodexUsageView(codexSnapshot, now);
  const bounds = resolveGlobalTimeRange('today', timeZone, now);
  const scoped = projectCodexRange(codex, bounds);
  assert.equal(scoped.scope.total.fresh, 0);
  assert.equal(scoped.partial, true);

  const file = Object.values(antigravityIndex.files)[0];
  file.utcDays = { '2026-03-08': Object.values(file.utcHours)[0] };
  file.utcHours = {};
  const antigravity = buildAntigravityUsageView({ provider: 'antigravity', index: antigravityIndex, limits: [], limit: null },
    { timeZone, now });
  const ag = projectAntigravityRange(antigravity, bounds);
  assert.equal(ag.scope.totals.fresh, 0);
  assert.equal(ag.partial, true);
});

test('keeps legacy navigation aliases independent of global date validation', () => {
  assert.deepEqual(resolveDashboardRoute('today'), { tab: 'overview', timeRange: 'today' });
  assert.deepEqual(resolveDashboardRoute('month'), { tab: 'overview', timeRange: '30d' });
  assert.deepEqual(resolveDashboardRoute('all'), { tab: 'overview', timeRange: 'all' });
  for (const subTab of ['projects', 'branches', 'workflows']) {
    assert.deepEqual(resolveDashboardRoute(subTab), { tab: 'workspaces', subTab });
  }
  assert.deepEqual(resolveDashboardRoute('content'), { tab: 'insights' });
  assert.deepEqual(resolveDashboardRoute('settings'), { tab: 'settings' });
  assert.equal(resolveDashboardRoute('prototype'), undefined);
});

test('keeps legacy attribution scopes inside the selected historical date window', () => {
  const zone = 'Asia/Hong_Kong';
  const previousZone = I18n.getTimezone();
  try {
    I18n.setTimezone(zone);
    const { claude } = providerFixtures(zone);
    const bounds = resolveGlobalTimeRange({ kind: 'custom', startDate: '2026-03-08', endDate: '2026-03-08' }, zone, now);
    const expected = projectClaudeRange(claude, bounds, zone).data.totalCost;

    for (const scope of [
      { kind: 'day' }, { kind: 'week' }, { kind: 'month' }, { kind: 'range' },
      { kind: 'session', sessionId: 'claude-range-session' },
      { kind: 'project', projectPath: '/demo' },
    ] as const) {
      const projection = ClaudeDataLoader.getUsageAttribution(claude.records, null, scope, new Date(now), bounds);
      assert.equal(projection.totalCost, expected, scope.kind);
    }
  } finally {
    I18n.setTimezone(previousZone);
  }
});

test('missing Codex cache coverage suppresses provider and combined rates', () => {
  const zone = 'Asia/Hong_Kong';
  const { codexSnapshot } = providerFixtures(zone);
  const codex = buildCodexUsageView(codexSnapshot, now);
  codex.allTime.cacheInputComplete = false;
  const projections = projectComparison('all', zone, { codex }, now);
  assert.equal(projections[0].cacheHitRate, undefined);
  assert.equal(comparisonTotals(projections).cacheHitRate, undefined);
});

test('Antigravity groups scoped usage by matched directory without mixing IDE and CLI sessions with the same ID', () => {
  const timeZone = 'Asia/Hong_Kong';
  const { antigravityIndex: index } = providerFixtures(timeZone);
  const first = index.files['file-1'];
  index.files.second = { ...first, fileKey: 'second' };
  index.files.third = { ...first, fileKey: 'third', sessionKey: 'another' };
  const snapshot = {
    provider: 'antigravity' as const, index, limits: [], limit: null,
    projectLabels: new Map([
      ['file-1', { key: 'p1', name: 'Atlas' }],
      ['third', { key: 'p1', name: 'Atlas' }],
    ]),
  };
  const view = buildAntigravityUsageView(snapshot, { timeZone, now });
  for (const [preset, input] of [['all', 160], ['today', 80]] as const) {
    const bounds = resolveGlobalTimeRange(preset, timeZone, now);
    const { projects, scope } = projectAntigravityRange(view, bounds, 'workspaces');
    assert.deepEqual(projects.map(row => [row.name, row.attributed, row.sessions, row.totals.input]),
      [['Atlas', true, 2, 2 * input], ['Unattributed', false, 1, input]]);
    assert.equal(projects.reduce((sum, row) => sum + row.turns, 0), scope.totals.turns);
    assert.equal(projects.reduce((sum, row) => sum + row.apiEquivalent.pricedTokens, 0), scope.apiEquivalent.pricedTokens);
    const { sessions } = projectAntigravityRange(view, bounds, 'sessions');
    assert.equal(sessions.filter(session => 'projectName' in session && session.projectName === 'Atlas').length, 2);
    assert.equal(scope.sessions, 3);
    assert.equal(new Set(sessions.map(s => s.sessionKey)).size, 3);
  }
});
