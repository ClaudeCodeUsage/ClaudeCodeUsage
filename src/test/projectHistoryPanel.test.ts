import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { I18n } from '../i18n';
import { projectCatalog, projectHandle } from '../projectHistory/catalog';
import { renderProjectHistory } from '../webview/panels/projectHistoryPanel';
import { buildCodexUsageView, adoptCodexDiagnosticSource, projectHistorySource } from '../providers/codex/codexUsage';
import { snapshotFixture } from './codexFixtures';

const scope = 'only-this-panel';
const path = '/demo/<img src=x>';
const project = projectHandle(scope, 'claude', path);
const asOfDay = '2026-05-09';
const timeZone = 'UTC';
const all = { startDayKey: null, endDayKey: asOfDay };
const records = ['2024-02-29','2026-05-03','2026-05-08','2026-05-09'].map(day => ({
  timestamp: day + 'T12:00:00Z', _projectPath: path, _sessionId: 'secret-id', _sessionTitle: 'private title',
  message: { usage: { input_tokens: 5, output_tokens: 1 }, model: day === '2026-05-08' ? 'beta' : 'alpha' },
}));
const catalog = projectCatalog({ scope, records, roots: [path], claudeComplete: false });

test('history details show milestones, preserve coverage, and authorize no transcript action', () => {
  I18n.setLanguage('zh-CN');
  const render = (showAll = false, day = '2026-05-08') => renderProjectHistory(
    catalog, { project, day, showAll }, all, timeZone, asOfDay);
  const html = render();
  assert.match(html, /项目成长史/);
  assert.match(html, /部分记录/);
  assert.match(html, /2024-02-29/);
  assert.match(html, /beta/);
  assert.match(html, /data-drawer-history/);
  assert.doesNotMatch(html, /secret-id|<img|private title|\/demo|data-session-id/);
  assert.doesNotMatch(html, /data-history-day="2026-05-03"/);
  assert.match(render(true), /data-history-day="2026-05-03"/);
  const empty = renderProjectHistory(catalog, { project }, { startDayKey: '2026-05-04', endDayKey: '2026-05-04' }, timeZone, asOfDay);
  assert.match(empty, /2024-02-29/);
  assert.doesNotMatch(empty, /data-history-day=|data-drawer-history/);
  assert.match(empty, /data-history-all/);
  const stale = renderProjectHistory(catalog, { project: projectHandle('old', 'claude', path) }, all, timeZone, asOfDay);
  assert.doesNotMatch(stale, /data-history-day=|private|2024-02-29/);
});

test('long histories page all indexed days and keep the expanded date in view', () => {
  const records2 = Array.from({ length: 125 }, (_, i) => ({
    ...records[0], timestamp: new Date(Date.UTC(2025, 0, i + 1, 12)).toISOString(),
  }));
  const many = projectCatalog({ scope, records: records2, roots: [path], claudeComplete: true });
  const page = (page: number, day?: string) => renderProjectHistory(
    many, { project, showAll: true, page, day }, all, timeZone, asOfDay);
  assert.equal(page(0).match(/data-history-day=/g)?.length, 60);
  assert.match(page(0), /data-history-page="1"/);
  assert.equal(page(2).match(/data-history-day=/g)?.length, 5);
  const last = records2[124].timestamp.slice(0, 10);
  assert.match(page(0, last), /data-drawer-history/);
  const state = page(0, last).match(/data-history-state="([^"]*)"/)![1];
  assert.equal(JSON.parse(state.replace(/&quot;/g, '"')).page, 2);
  assert.match(page(0, last), /data-history-page="1"/);
});

test('refresh clamps a stale session page and explains why hint-only rows do not appear', () => {
  I18n.setLanguage('zh-CN');
  const mixed = projectCatalog({ scope, records: [...records, { ...records[1], _projectDirEncoded: 'hidden-hint' }],
    roots: [path], claudeComplete: true });
  const html = renderProjectHistory(mixed, { project, day: asOfDay, offset: 75 }, all, timeZone, asOfDay);
  assert.match(html, /仅有目录提示的记录未计入/);
  assert.match(html, /data-drawer-history/);
  assert.doesNotMatch(html, /data-history-offset=|hidden-hint|secret-id|&quot;offset&quot;/);
});

test('retaining an equal Codex view adopts canonical project files without serializing the snapshot', () => {
  const snapshot = snapshotFixture();
  const view = buildCodexUsageView(snapshot);
  assert.equal(projectHistorySource(view)?.files, snapshot.files);
  const replacement = snapshotFixture();
  adoptCodexDiagnosticSource(view, buildCodexUsageView(replacement));
  assert.equal(projectHistorySource(view)?.files, replacement.files);
  assert.equal(projectHistorySource({ ...view }), undefined);
});
