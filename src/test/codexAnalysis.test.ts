import * as assert from 'node:assert/strict';
import Module = require('node:module');
import { test } from 'node:test';
import { I18n } from '../i18n';
import { resolveTimeZone } from '../dateKeys';
import { adoptCodexDiagnosticSource, buildCodexUsageView, CodexUsageScopeView, CodexUsageView } from '../providers/codex/codexUsage';
import { CODEX_WEBVIEW_NOW, codexWebviewFixture } from './codexWebviewFixtures';

function dashboard(settings: Record<string, boolean> = {}) {
  const load = (Module as any)._load;
  (Module as any)._load = function (name: string, ...args: any[]) {
    return name === 'vscode' ? { window: {}, workspace: { workspaceFolders: [] } } : load.call(this, name, ...args);
  };
  try {
    const { UsageWebviewProvider } = require('../webview');
    const provider = new UsageWebviewProvider({});
    const view = buildCodexUsageView(codexWebviewFixture(), CODEX_WEBVIEW_NOW);
    view.periodCoverage.timeZone = resolveTimeZone(I18n.getTimezone());
    provider.codexView = view;
    provider.currentProvider = 'codex';
    provider.currentTab = 'insights';
    provider.globalTimeRange = { kind: 'custom', startDate: '2026-07-17', endDate: '2026-07-18' };
    provider.settings = {
      get: (key: string) => settings[key] ?? (key === 'codex.optimization.enabled'),
      snapshot: () => Object.entries(settings).map(([key, value]) => ({ key, value })),
    };
    return { view, render: (): string => provider.renderDashboardTabContent('codex', 'insights') };
  } finally {
    (Module as any)._load = load;
  }
}

function rangeReader(label: string, cacheInputComplete = true): NonNullable<CodexUsageView['readUsageRange']> {
  const total = { input: 12000, output: 1000, processed: 13000, cachedInput: 0, fresh: 13000, reasoning: 200 };
  const scope: CodexUsageScopeView = {
    total, cacheInputComplete, cacheShare: 0, durationMs: 1000, rootTasks: 3, threads: 4,
    childThreads: 0, childProcessedShare: 0, childFreshShare: 0, approvalReviewerThreads: 1, approvalReviewerFreshShare: 0.3,
    models: [{ key: label, totals: total }], efforts: [{ key: 'high', totals: total }],
    structural: { patchCalls: 1, toolCalls: 8, postPatchToolCalls: 7, compactCount: 1, taskCompleteCount: 1 },
    periodCoverage: { migratedFiles: 1, totalFiles: 1, migratedBytes: 1, totalBytes: 1, complete: true },
  };
  return () => ({ scope, daily: [], hourly: [], projects: [], sessions: [], partial: false });
}

test('missing Codex cache evidence keeps tool counts but suppresses fresh-token advice', () => {
  const { view, render } = dashboard();
  adoptCodexDiagnosticSource(view, { ...view, readUsageRange: rangeReader('uncertain', false) });
  const html = render();
  assert.match(html, /codex-insight:post-patch-tool-intensity/);
  assert.doesNotMatch(html, /codex-insight:(cache-context|approval-reviewer-share|effort-comparison)/);
  assert.doesNotMatch(html, /class="action-card"/);
});

test('Codex range and diagnostic readers invalidate both levels of analysis caching on an equal display view', () => {
  const { view, render } = dashboard({ showUsageChange: true });
  const days = (last: number) => [
    { day: '2026-07-17', output: 100, processed: 100, models: { model: 100 }, coverage: 'complete' as const },
    { day: '2026-07-18', output: last, processed: last, models: { model: last }, coverage: 'complete' as const },
  ];
  let reads = 0;
  const first = { ...view, readUsageRange: rangeReader('first-model'), diagnosticDaysEnding: () => { reads++; return days(123); } };
  adoptCodexDiagnosticSource(view, first);
  const html = render();
  assert.match(html, /first-model/);
  assert.match(html, /\+23/);
  assert.match(html, /codex-insight:cache-context/);
  assert.equal(render(), html);
  assert.equal(reads, 1);
  const changed = { ...first, readUsageRange: rangeReader('second-model') };
  adoptCodexDiagnosticSource(view, changed);
  assert.match(render(), /second-model/);
  assert.equal(reads, 1);
  adoptCodexDiagnosticSource(view, { ...changed, diagnosticDaysEnding: () => days(142) });
  assert.match(render(), /\+42/);
  adoptCodexDiagnosticSource(view, { ...changed, diagnosticDaysEnding: undefined, diagnosticDays: () => days(168) });
  assert.match(render(), /\+68/);
  adoptCodexDiagnosticSource(view, { ...changed, diagnosticDaysEnding: undefined, diagnosticDays: () => days(181) });
  assert.match(render(), /\+81/);
});

test('Codex diagnostics stay available without optimization or empty advice cards', () => {
  const settings = { 'codex.optimization.enabled': false, showUsageChange: true, 'advice.effectiveness.enabled': false };
  const { view, render } = dashboard(settings);
  adoptCodexDiagnosticSource(view, { ...view, readUsageRange: rangeReader('model') });
  const html = render();
  assert.match(html, /data-usage-diagnostics="codex"/);
  assert.doesNotMatch(html, /analysis:codex:behavior|codex-insight:|class="action-card"/);
  settings.showUsageChange = false;
  assert.equal(render(), '');
  settings['codex.optimization.enabled'] = true;
  assert.doesNotMatch(render(), /class="action-card"/);
  settings['advice.effectiveness.enabled'] = true;
  assert.match(render(), /class="action-card"[\s\S]*advice-effectiveness-codex/);
});

test('Codex role badges use the same total uncached tokens as the behavior breakdown', () => {
  const { view, render } = dashboard();
  const range = rangeReader('model')(() => true, null, 'insights');
  // The remaining 30% belongs to root sessions. Neither badge may omit the other role.
  Object.assign(range.scope, { threads: 7, childThreads: 3, childFreshShare: 0.4, approvalReviewerFreshShare: 0.3 });
  adoptCodexDiagnosticSource(view, { ...view, readUsageRange: () => range });
  const html = render();
  const badges = Object.fromEntries(Array.from(
    html.matchAll(/data-persist="codex-insight:([a-z-]+)".*?data-codex-insight-badge>([^<]+)/g),
    ([, kind, badge]) => [kind, badge],
  ));
  assert.match(badges['multi-agent-share'], /^40%/);
  assert.match(badges['approval-reviewer-share'], /^30%/);
});
