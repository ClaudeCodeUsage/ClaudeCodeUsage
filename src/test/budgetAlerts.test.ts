import { test } from 'node:test';
import * as assert from 'node:assert/strict';

import { computeBudgetProgress, evaluatePendingAlerts, summarizeBudgetSpend } from '../budgetAlerts';
import { resolveTimeZone } from '../dateKeys';
import { I18n } from '../i18n';
import type { WebviewHost } from '../webview/types';

function loadBudgetModules() {
  const loader = require('node:module');
  const original = loader._load;
  const vscode = { window: { showWarningMessage: async () => undefined } };
  loader._load = function (name: string, ...args: unknown[]): unknown {
    return name === 'vscode' ? vscode : original.call(this, name, ...args);
  };
  try {
    return {
      extension: require('../extension') as typeof import('../extension'),
      overview: require('../webview/panels/overviewPanel') as typeof import('../webview/panels/overviewPanel'),
    };
  } finally {
    loader._load = original;
  }
}

const { extension: { ClaudeCodeUsageExtension }, overview: { renderBudgetProgressCard, renderRefreshState } } =
  loadBudgetModules();

function budgetHost() {
  const config = {
    timezone: 'Asia/Hong_Kong', statusBarProvider: 'claude', dashboardAutoRefresh: true,
    dailyBudgetUsd: 10, monthlyBudgetUsd: 100, budgetAlertNotifications: true,
    codexEnabled: true, antigravityEnabled: true, usageLimitTracking: true,
  };
  const delivered: Array<{ dailySpentUsd: number; monthlySpentUsd: number }> = [];
  const host = Object.create(ClaudeCodeUsageExtension.prototype);
  host.getConfiguration = () => config;
  host.windowActivity = { focused: true };
  host.cache = { records: [] };
  host.firedBudgetQuotaAlerts = new Set<string>();
  host.statusBar = { setProvider() {} };
  host.buildAdviceEffectivenessProviderStates = () => ({});
  host.providerRefreshStates = { codex: { failed: false }, antigravity: { failed: false } };
  host.webviewProvider = {
    updateAdviceEffectivenessData() {}, updateProviderData() {},
    setBudgetSummary: (summary: typeof delivered[number]) => delivered.push(summary),
  };
  return { host, config, delivered };
}

test('budget rollover uses dated rows through today, preserving the new alert cycle until actual usage', (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2026-11-30T16:01:00Z'));
  const { host, config, delivered } = budgetHost();
  t.mock.method(I18n, 'getTimezone', () => config.timezone);
  const dailyForAllTime = [
    { date: '2026-11-30', data: { totalCost: 15 } },
    { date: '2026-12-02', data: { totalCost: 85 } },
  ];
  host.claudeRenderSnapshot = { today: { totalCost: 15 }, dailyForAllTime };
  const equivalent = (day: string, equivalentUsd: number) => ({ day, apiEquivalent: { pricedTokens: 10, equivalentUsd } });
  host.codexView = { allTimeDaily: [equivalent('2026-12-01', 1), equivalent('2026-12-02', 100)] };
  host.antigravityView = { dailyForHeatmap: [equivalent('2026-12-01', 2), equivalent('2026-12-02', 100)] };
  host.syncNativeUsageViews(config);
  assert.equal(delivered[0].dailySpentUsd, 3);
  assert.equal(delivered[0].monthlySpentUsd, 3);
  assert.equal(host.firedBudgetQuotaAlerts.size, 0);

  const html = renderBudgetProgressCard.call({
    ...host, todayData: host.claudeRenderSnapshot.today, dailyDataForEveryDay: dailyForAllTime,
    escapeHtml: (text: string) => text,
    setting: (key: keyof typeof config, fallback: unknown) => config[key] ?? fallback,
  });
  assert.deepEqual([...html.matchAll(/aria-valuenow="(\d+)"/g)].map((m) => m[1]), ['30', '3']);

  dailyForAllTime.push({ date: '2026-12-01', data: { totalCost: 7 } });
  host.syncNativeUsageViews(config);
  assert.equal(delivered[1].dailySpentUsd, 10);
  assert.ok(host.firedBudgetQuotaAlerts.has('daily-budget:2026-12-01:100'));
});

test('a timezone switch does not consume budget alerts with daily rows from the previous zone', (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-07T12:00:00Z'));
  const { host, config, delivered } = budgetHost();
  const day = '2026-12-07';
  const row = { day, apiEquivalent: { pricedTokens: 10, equivalentUsd: 9 } };
  host.cache.claudeIndex = { timeZone: 'UTC' };
  host.claudeRenderSnapshot = { dailyForAllTime: [{ date: day, data: { totalCost: 9 } }] };
  host.codexView = { periodCoverage: { timeZone: 'UTC' }, allTimeDaily: [row] };
  host.antigravityView = { timeZone: 'UTC', dailyForHeatmap: [row] };
  host.syncNativeUsageViews(config);
  assert.equal(host.firedBudgetQuotaAlerts.size, 0);
  host.cache.claudeIndex.timeZone = config.timezone;
  host.syncNativeUsageViews(config);
  assert.equal(delivered[delivered.length - 1].dailySpentUsd, 9);
  assert.ok(host.firedBudgetQuotaAlerts.has('daily-budget:2026-12-07:80'));
});

test('paused dashboard keeps budget alerts live but only delivers budgets on explicit refresh', (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-07T12:00:00Z'));
  const { host, config, delivered } = budgetHost();
  config.dashboardAutoRefresh = false;
  host.claudeRenderSnapshot = {
    today: { totalCost: 9 }, dailyForAllTime: [{ date: '2026-12-07', data: { totalCost: 9 } }],
  };
  host.syncProviderUi('watch');
  host.syncNativeUsageViews(config);
  assert.ok(host.firedBudgetQuotaAlerts.has('daily-budget:2026-12-07:80'));
  assert.equal(delivered.length, 0);
  host.syncProviderUi('manual');
  assert.equal(delivered.length, 1);
  assert.equal(delivered[0].dailySpentUsd, 9);
});

test('disabled budgets neither read spend rows nor refresh the dashboard, including quota-only alerts', () => {
  const { host, config, delivered } = budgetHost();
  config.dailyBudgetUsd = config.monthlyBudgetUsd = 0;
  host.claudeRenderSnapshot = { get dailyForAllTime() { return assert.fail('read disabled budget'); } };
  config.budgetAlertNotifications = false;
  host.syncNativeUsageViews(config);
  config.budgetAlertNotifications = true;
  host.getClaudeFiveHourBurn = () => ({
    status: 'projected-hit', usedPercent: 90, resetAt: Date.now() + 3_600_000, projectedSecondsToCap: 600,
  });
  host.syncNativeUsageViews(config);
  assert.equal(host.firedBudgetQuotaAlerts.size, 1);
  assert.equal(delivered.length, 0);
});

test('cold Claude worker receives the configured budget timezone even when the system zone differs', async (t) => {
  const { host, config } = budgetHost();
  const { ClaudeDataLoader } = require('../dataLoader');
  const { ClaudeWorkerError } = require('../claudeIndexClient');
  const files = require('../claudeUsageFiles');
  t.mock.method(ClaudeDataLoader, 'findClaudeDataDirectory', async () => '/synthetic');
  t.mock.method(files, 'scanUsageManifest', async () => ({ entries: new Map() }));
  config.timezone = resolveTimeZone('') === 'UTC' ? 'Asia/Hong_Kong' : 'UTC';
  host.cache = { records: [], manifest: null, dataDirectory: null };
  host.context = { globalStorageUri: { fsPath: '/synthetic' } };
  host.claudeSalt = 'test-salt';
  host.statusBar.setLoading = () => {};
  host.refreshGate = { complete: () => null };
  host.resourceOwnership = { register: () => ({ active: false }) };
  host.getMultiWindowCoordinator = () => ({
    coordinateIndexRefresh: (options: { runLeader(): Promise<unknown> }) => options.runLeader(),
  });
  let workerZone: string | undefined;
  host.claudeIndexClient = {
    refreshUnderLease(input: { timeZone: string }) {
      workerZone = input.timeZone;
      throw new ClaudeWorkerError('cancelled', 'stop before file reads');
    },
  };
  await host.runRefresh({ trigger: 'poll', forceReload: false, localOnly: true });
  assert.equal(workerZone, config.timezone);
});

test('computeBudgetProgress classifies normal, warn (>=80%), and exceeded (>=100%) levels', () => {
  assert.deepEqual(
    computeBudgetProgress({
      dailyBudgetUsd: 0,
      monthlyBudgetUsd: 0,
      dailySpentUsd: 12,
      monthlySpentUsd: 40,
      includesEstimatedEquivalent: false,
    }),
    [],
  );

  const items = computeBudgetProgress({
    dailyBudgetUsd: 10,
    monthlyBudgetUsd: 100,
    dailySpentUsd: 11.5,
    monthlySpentUsd: 80,
    includesEstimatedEquivalent: true,
  });
  assert.equal(items.length, 2);
  assert.equal(items[0].kind, 'daily');
  assert.equal(items[0].level, 'exceeded');
  assert.equal(items[0].includesEstimatedEquivalent, true);
  assert.equal(items[1].kind, 'monthly');
  assert.equal(items[1].level, 'warn');
  assert.equal(items[1].percent, 80);

  const normal = computeBudgetProgress({
    dailyBudgetUsd: 20,
    monthlyBudgetUsd: 0,
    dailySpentUsd: 15.9,
    monthlySpentUsd: 0,
    includesEstimatedEquivalent: false,
  });
  assert.equal(normal[0].level, 'normal');
});

test('evaluatePendingAlerts suppresses all alerts unless notifications are enabled', () => {
  const fired = new Set<string>();
  const alerts = evaluatePendingAlerts(
    {
      dailyBudgetUsd: 10,
      monthlyBudgetUsd: 100,
      notificationsEnabled: false,
      dailySpentUsd: 20,
      monthlySpentUsd: 120,
      dayKey: '2026-12-07',
      monthKey: '2026-12',
      now: Date.UTC(2026, 11, 7, 10),
      quotaWindows: [
        { provider: 'claude', windowKey: '5h', windowLabel: '5h', usedPercent: 98, resetsAt: Date.UTC(2026, 11, 7, 12) },
      ],
    },
    fired,
  );
  assert.deepEqual(alerts, []);
  assert.equal(fired.size, 0);
});

test('evaluatePendingAlerts deduplicates 80->100 jump and quota thresholds per reset cycle', () => {
  const now = Date.UTC(2026, 11, 7, 10, 0, 0);
  const resetA = now + 90 * 60_000;
  const fired = new Set<string>();

  const first = evaluatePendingAlerts(
    {
      dailyBudgetUsd: 10,
      monthlyBudgetUsd: 200,
      notificationsEnabled: true,
      dailySpentUsd: 11, // directly >=100% skips separate 80% spam
      monthlySpentUsd: 170, // 85% warn
      dayKey: '2026-12-07',
      monthKey: '2026-12',
      now,
      quotaWindows: [
        { provider: 'claude', windowKey: '5h', windowLabel: '5h', usedPercent: 85, resetsAt: resetA },
        // Expired window must not alert
        { provider: 'codex', windowKey: 'wk', windowLabel: 'weekly', usedPercent: 99, resetsAt: now - 1000 },
      ],
      claudeFiveHourBurn: {
        status: 'projected-hit',
        usedPercent: 85,
        resetAt: resetA,
        remainingWindowMs: 90 * 60_000,
        projectedSecondsToCap: 25 * 60,
        basis: 'recent-window',
        sampleCount: 3,
      },
    },
    fired,
  );

  assert.deepEqual(
    first.map((e) => e.kind),
    ['daily-budget', 'monthly-budget', 'quota-window', 'quota-eta'],
  );
  assert.equal(first[0].severity, 'critical');
  assert.equal(first[3].etaText, '0.4h');

  // Same window at 88% fires nothing new
  const repeat = evaluatePendingAlerts(
    {
      dailyBudgetUsd: 10,
      monthlyBudgetUsd: 200,
      notificationsEnabled: true,
      dailySpentUsd: 12,
      monthlySpentUsd: 175,
      dayKey: '2026-12-07',
      monthKey: '2026-12',
      now: now + 60_000,
      quotaWindows: [
        { provider: 'claude', windowKey: '5h', windowLabel: '5h', usedPercent: 88, resetsAt: resetA },
      ],
    },
    fired,
  );
  assert.deepEqual(repeat, []);

  // Crossing 95% fires once, then next reset cycle re-arms cleanly
  const crossed95 = evaluatePendingAlerts(
    {
      dailyBudgetUsd: 10,
      monthlyBudgetUsd: 200,
      notificationsEnabled: true,
      dailySpentUsd: 12,
      monthlySpentUsd: 175,
      dayKey: '2026-12-07',
      monthKey: '2026-12',
      now: now + 120_000,
      quotaWindows: [
        { provider: 'claude', windowKey: '5h', windowLabel: '5h', usedPercent: 96, resetsAt: resetA },
      ],
    },
    fired,
  );
  assert.equal(crossed95.length, 1);
  assert.equal(crossed95[0].severity, 'critical');

  const nextReset = evaluatePendingAlerts(
    {
      dailyBudgetUsd: 10,
      monthlyBudgetUsd: 200,
      notificationsEnabled: true,
      dailySpentUsd: 1,
      monthlySpentUsd: 175,
      dayKey: '2026-12-08',
      monthKey: '2026-12',
      now: resetA + 60_000,
      quotaWindows: [
        { provider: 'claude', windowKey: '5h', windowLabel: '5h', usedPercent: 82, resetsAt: resetA + 5 * 3600_000 },
      ],
    },
    fired,
  );
  assert.equal(nextReset.length, 1);
  assert.equal(nextReset[0].kind, 'quota-window');
});

test('evaluatePendingAlerts bounds firedKeys cache to at most 64 entries', () => {
  const fired = new Set<string>();
  const now = Date.UTC(2026, 11, 7, 10);
  for (let i = 0; i < 80; i++) {
    evaluatePendingAlerts(
      {
        dailyBudgetUsd: 10,
        monthlyBudgetUsd: 0,
        notificationsEnabled: true,
        dailySpentUsd: 9,
        monthlySpentUsd: 0,
        dayKey: `2026-12-${String(i).padStart(2, '0')}`,
        monthKey: '2026-12',
        now,
      },
      fired,
    );
  }
  assert.ok(fired.size <= 64, `expected <= 64 dedup entries, got ${fired.size}`);
});

test('renderBudgetProgressCard clamps aria-valuenow and renderRefreshState prefixes Antigravity', () => {
  const escapeHtml = (value: string) =>
    value.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  const host = {
    escapeHtml,
    setting: <T,>(key: string, fallback: T): T =>
      key === 'dailyBudgetUsd' ? (10 as unknown as T) : key === 'monthlyBudgetUsd' ? (0 as unknown as T) : fallback,
    budgetSpendSummary: {
      dailySpentUsd: 15,
      monthlySpentUsd: 15,
      includesEstimatedEquivalent: false,
    },
    refreshStates: {
      claude: undefined,
      codex: undefined,
      antigravity: { failed: true, lastSuccessfulAt: undefined },
    },
    refreshStateText: (provider: string) => (provider === 'antigravity' ? 'Refresh failed' : ''),
  } as unknown as WebviewHost;

  const budgetHtml = renderBudgetProgressCard.call(host);
  assert.match(budgetHtml, /aria-valuenow="100"/);
  assert.match(budgetHtml, /aria-valuetext="[^"]*\(150%\)"/);

  const refreshHtml = renderRefreshState.call(host);
  assert.match(refreshHtml, /data-refresh-feedback="antigravity">Antigravity · Refresh failed<\/p>/);
});

test('unpriced Codex or Antigravity activity is distinct from a zero or fully priced budget', (t) => {
  t.mock.method(Date, 'now', () => Date.parse('2026-12-07T12:00:00Z'));
  const { host, config, delivered } = budgetHost();
  host.codexView = { allTimeDaily: [
    { day: '2026-12-07', apiEquivalent: { totalTokens: 20, pricedTokens: 0, equivalentUsd: 0 } },
  ] };
  host.antigravityView = { dailyForHeatmap: [
    { day: '2026-12-03', apiEquivalent: { totalTokens: 10, pricedTokens: 10, equivalentUsd: 3 } },
  ] };
  host.syncNativeUsageViews(config);
  const html = renderBudgetProgressCard.call({
    ...host, budgetSpendSummary: delivered[0], escapeHtml: (text: string) => text,
    setting: (key: keyof typeof config) => config[key],
  });
  assert.ok(html.includes(I18n.apiHeatmap.unpriced));
  assert.ok(html.includes(I18n.apiHeatmap.subtotal));
  assert.equal(html.match(/role="progressbar"/g)?.length, 1);
  assert.equal(host.firedBudgetQuotaAlerts.size, 0);
});

test('incomplete Codex or Antigravity index marks budget pricing as partial during rebuild', () => {
  const now = Date.parse('2026-12-07T12:00:00Z');
  const partialCodex = summarizeBudgetSpend('UTC', {
    claude: [{ date: '2026-12-07', data: { totalCost: 4 } }],
    codex: {
      allTimeDaily: [{ day: '2026-12-07', apiEquivalent: { totalTokens: 100, pricedTokens: 100, equivalentUsd: 2 } }] as any,
      last30DaysDaily: [],
      periodCoverage: { timeZone: 'UTC', last30Days: { complete: false } } as any,
      coverage: { complete: false },
    },
  }, now);
  assert.equal(partialCodex.dailyPricing, 'partial');
  assert.equal(partialCodex.monthlyPricing, 'partial');
});
