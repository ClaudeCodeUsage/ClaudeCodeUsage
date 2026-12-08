import { test } from 'node:test';
import * as assert from 'node:assert/strict';

import { computeBudgetProgress, evaluatePendingAlerts } from '../budgetAlerts';
import type { WebviewHost } from '../webview/types';

function loadOverviewPanel(): typeof import('../webview/panels/overviewPanel') {
  const loader = require('node:module');
  const original = loader._load;
  loader._load = function (name: string, ...args: unknown[]): unknown {
    return name === 'vscode' ? {} : original.call(this, name, ...args);
  };
  try {
    return require('../webview/panels/overviewPanel');
  } finally {
    loader._load = original;
  }
}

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
  const { renderBudgetProgressCard, renderRefreshState } = loadOverviewPanel();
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
