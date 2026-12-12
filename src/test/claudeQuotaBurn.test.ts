import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import Module = require('node:module');
import * as path from 'node:path';
import * as os from 'node:os';
import * as fs from 'node:fs/promises';

const originalLoad = (Module as unknown as { _load: Function })._load;
(Module as unknown as { _load: Function })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === 'vscode') {
    return {
      env: { language: 'en', machineId: 'test-machine', clipboard: { writeText: async () => undefined } },
      workspace: { workspaceFolders: [], getConfiguration: () => ({ get: (_k: string, d: unknown) => d }) },
      window: { activeColorTheme: { kind: 2 } },
      ColorThemeKind: { Light: 1, Dark: 2, HighContrast: 3 },
      Uri: { file: (p: string) => ({ fsPath: p, path: p, toString: () => `file://${p}` }) },
      EventEmitter: class { event = () => ({ dispose: () => {} }); fire() {} dispose() {} },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

import { appendClaudeFiveHourSample, computeClaudeFiveHourBurn } from '../claudeQuotaBurn';
import { ClaudeApiClient } from '../claudeApiClient';
import { I18n } from '../i18n';
import { claudeQuotaCopyFor } from '../claudeUiCopy';
import { UsageWebviewProvider } from '../webview';
import type { QuotaWindow } from '../quotaWindows';
import type { ClaudeApiUsageResponse, UsageData } from '../types';

test('computeClaudeFiveHourBurn projects hit-wall from recent 5–60 min slope and ignores expired/cross-window samples', () => {
  const now = Date.parse('2026-12-01T12:00:00.000Z');
  const resetAt = now + 2 * 60 * 60 * 1000;
  const win: QuotaWindow = {
    kind: 'session',
    utilization: 60,
    decimals: 0,
    resetsAt: new Date(resetAt).toISOString(),
    isActive: true,
  };
  let samples = appendClaudeFiveHourSample([], {
    observedAt: now - 30 * 60 * 1000,
    usedPercent: 30,
    resetAt,
  });
  // Unrelated window resetAt should be ignored when appending
  samples = appendClaudeFiveHourSample(samples, {
    observedAt: now - 20 * 60 * 1000,
    usedPercent: 40,
    resetAt: resetAt + 1000,
  });

  const est = computeClaudeFiveHourBurn({ current: win, history: samples, now });
  assert.ok(est);
  assert.equal(est.status, 'projected-hit');
  assert.equal(est.basis, 'recent-window');
  assert.ok(est.burnRatePerHour && Math.abs(est.burnRatePerHour - 60) < 0.1);
  // 40% left at 60%/hr = 40 minutes = 2400 seconds
  assert.equal(est.projectedSecondsToCap, 2400);

  // Slow recent rate -> projected-safe
  const safeEst = computeClaudeFiveHourBurn({
    current: { ...win, utilization: 25 },
    history: [{ observedAt: now - 60 * 60 * 1000, usedPercent: 15, resetAt }],
    now,
  });
  assert.ok(safeEst);
  assert.equal(safeEst.status, 'projected-safe');
  assert.equal(safeEst.basis, 'recent-window');

  // Window-average fallback when >= 15m elapsed and >= 5% used with no recent sample
  const avgEst = computeClaudeFiveHourBurn({
    current: { ...win, utilization: 60 },
    history: [],
    now,
  });
  assert.ok(avgEst);
  assert.equal(avgEst.basis, 'window-average');

  // Exhausted
  const exh = computeClaudeFiveHourBurn({ current: { ...win, utilization: 100 }, history: [], now });
  assert.equal(exh?.status, 'exhausted');

  // Idle & expired
  const idle = computeClaudeFiveHourBurn({ current: { ...win, utilization: 0 }, history: [], now });
  assert.equal(idle?.status, 'idle');
  assert.equal(
    computeClaudeFiveHourBurn({ current: { ...win, resetsAt: new Date(now - 1000).toISOString() }, now }),
    null,
  );
});

test('ClaudeApiClient.getCredentialStatus reports sanitized credential status without secrets', async () => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'ccu-cred-status-'));
  try {
    const emptyClient = new ClaudeApiClient(null, dir);
    const s1 = emptyClient.getCredentialStatus();
    assert.equal(s1.source, 'none');
    assert.equal(s1.hasToken, false);
    assert.equal(s1.lastFetchAt, null);

    await fs.writeFile(
      path.join(dir, '.credentials.json'),
      JSON.stringify({ claudeAiOauth: { accessToken: 'secret-token', expiresAt: Date.now() + 3_600_000 } }),
    );
    const fileClient = new ClaudeApiClient(null, dir, 'test-salt');
    await fileClient.currentQuotaIdentitySignal();
    const s2 = fileClient.getCredentialStatus();
    assert.equal(s2.source, 'file');
    assert.equal(s2.hasToken, true);
    assert.equal(JSON.stringify(s2).includes('secret-token'), false);
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test('Today quota card renders layered 5h burn countdown, scoped caps, Extra Usage, and Refresh button in zh-CN', () => {
  const prevLang = I18n.getCurrentLanguage();
  try {
    I18n.setLanguage('zh-CN');
    const q = claudeQuotaCopyFor('zh-CN');
    const now = Date.now();
    const provider = new UsageWebviewProvider({
      extensionUri: { fsPath: path.resolve(__dirname, '../..') },
    } as never);
    const limits: ClaudeApiUsageResponse = {
      five_hour: { utilization: 62, resets_at: new Date(now + 2 * 3_600_000).toISOString() },
      seven_day: { utilization: 28, resets_at: new Date(now + 4 * 24 * 3_600_000).toISOString() },
      limits: [
        { kind: 'session', percent: 62, resets_at: new Date(now + 2 * 3_600_000).toISOString(), is_active: true },
        { kind: 'weekly_all', percent: 28, resets_at: new Date(now + 4 * 24 * 3_600_000).toISOString(), is_active: false },
        {
          kind: 'weekly_scoped',
          percent: 45,
          resets_at: new Date(now + 4 * 24 * 3_600_000).toISOString(),
          is_active: true,
          scope: { model: { display_name: 'Opus' } },
        },
      ],
      extra_usage: { is_enabled: true, monthly_limit: 10000, used_credits: 1234, currency: 'USD' },
    };
    const burn = computeClaudeFiveHourBurn({
      current: {
        kind: 'session',
        utilization: 62,
        decimals: 0,
        resetsAt: new Date(now + 2 * 3_600_000).toISOString(),
        isActive: true,
      },
      history: [{
        observedAt: now - 30 * 60_000,
        usedPercent: 32,
        resetAt: now + 2 * 3_600_000,
      }],
      now,
    });
    provider.updateQuota(limits, burn, {
      source: 'keychain',
      hasToken: true,
      lastFetchAt: now,
      rateLimitedUntil: 0,
      lastError: 'none',
    });
    (provider as unknown as { todayData: UsageData }).todayData = {
      totalInputTokens: 100,
      totalOutputTokens: 200,
      totalCacheCreationTokens: 0,
      totalCacheReadTokens: 0,
      totalCost: 0.5,
      costBreakdown: { input: 0.1, output: 0.4, cacheWrite: 0, cacheRead: 0 },
      messageCount: 1,
      modelBreakdown: {},
    };
    const html = (provider as unknown as { renderTodayData: (p: 'claude') => string }).renderTodayData('claude');
    const totals = html.indexOf('class="summary-grid"');
    assert.ok(totals !== -1 && html.indexOf('data-claude-quota-card') > totals);
    const disclosure = html.match(/<details[^>]*data-claude-quota-card[^>]*>/)?.[0];
    assert.ok(disclosure && disclosure.includes('data-persist="overview:claude:quota"'));
    assert.doesNotMatch(disclosure, /\sopen\b/);
    assert.ok(html.includes('claude-quota-burn quota-burn-warn'));
    assert.ok(html.includes('data-refresh-claude-quota'));
    assert.ok(html.includes(q.cardTitle));
    assert.ok(html.includes(q.fiveHourLayer));
    assert.ok(html.includes(q.sevenDayLayer));
    assert.ok(html.includes(q.scopedLayer));
    assert.ok(html.includes(q.extraUsageLayer));
    assert.ok(html.includes(q.credSourceKeychain));
    assert.ok(html.includes(q.keychainHint));
    assert.ok(html.includes('Opus'));
    assert.ok(html.includes('$12.34'));
  } finally {
    I18n.setLanguage(prevLang);
  }
});

test('Claude quota keeps cooldown hints and manual refresh without a snapshot and respects tracking off', () => {
  const provider = new UsageWebviewProvider({
    extensionUri: { fsPath: path.resolve(__dirname, '../..') },
  } as never);
  assert.equal(provider.renderClaudeQuotaCard(), '');
  provider.updateQuota(null, null, {
    source: 'keychain', hasToken: true, lastFetchAt: null,
    rateLimitedUntil: Date.now() + 60_000, lastError: 'rate-limited',
  });
  const html = provider.renderClaudeQuotaCard();
  assert.match(html, /<\/summary>.*data-refresh-claude-quota.*claude-quota-hint quota-burn-warn.*<\/details>/);
  (provider as unknown as { settings: { get: (key: string, fallback?: unknown) => unknown } }).settings = {
    get: (key, fallback) => key === 'usageLimitTracking' ? false : fallback,
  };
  assert.equal(provider.renderClaudeQuotaCard(), '');
});

test('Today quota card uses compact non-alert layout and deduplicates 7d layers when weekly pace is active', () => {
  const prevLang = I18n.getCurrentLanguage();
  try {
    I18n.setLanguage('zh-CN');
    const q = claudeQuotaCopyFor('zh-CN');
    const weekStart = Date.parse('2026-10-01T00:00:00.000Z');
    const weekMs = 7 * 24 * 60 * 60_000;
    const now = weekStart + weekMs / 4;
    const oldNow = Date.now;
    Date.now = () => now;
    try {
      const provider = new UsageWebviewProvider({
        extensionUri: { fsPath: path.resolve(__dirname, '../..') },
      } as never);
      (provider as unknown as {
        settings: { get: (k: string, d?: unknown) => unknown };
      }).settings = {
        get: (k: string, d?: unknown) =>
          k === 'showWeeklyQuotaPace' ? true : k === 'usageLimitTracking' ? true : d,
      };
      const limits: ClaudeApiUsageResponse = {
        five_hour: { utilization: 18, resets_at: new Date(now + 4 * 3_600_000).toISOString() },
        seven_day: { utilization: 29, resets_at: new Date(weekStart + weekMs).toISOString() },
        limits: [
          { kind: 'session', percent: 18, resets_at: new Date(now + 4 * 3_600_000).toISOString(), is_active: true },
          { kind: 'weekly_all', percent: 29, resets_at: new Date(weekStart + weekMs).toISOString(), is_active: false },
          {
            kind: 'weekly_scoped',
            percent: 40,
            resets_at: new Date(weekStart + weekMs).toISOString(),
            is_active: false,
            scope: { model: { display_name: 'Opus' } },
          },
        ],
        extra_usage: { is_enabled: false, monthly_limit: 0, used_credits: 0, currency: 'USD' },
      };
      provider.updateQuota(limits, null, {
        source: 'file',
        hasToken: true,
        lastFetchAt: now,
        rateLimitedUntil: 0,
        lastError: 'none',
      });
      provider.updateQuotaPace({
        observedAt: now,
        source: 'observed',
        accountWindowTrust: 'trusted',
        windows: [
          { slot: 1, kind: 'weekly_all', periodMs: weekMs, usedPercent: 29, resetAt: weekStart + weekMs },
          { slot: 2, kind: 'weekly_scoped', periodMs: weekMs, usedPercent: 40, resetAt: weekStart + weekMs },
        ],
      } as never);
      (provider as unknown as { todayData: UsageData }).todayData = {
        totalInputTokens: 100,
        totalOutputTokens: 200,
        totalCacheCreationTokens: 0,
        totalCacheReadTokens: 0,
        totalCost: 0.5,
        costBreakdown: { input: 0.1, output: 0.4, cacheWrite: 0, cacheRead: 0 },
        messageCount: 1,
        modelBreakdown: {},
      };
      const html = (provider as unknown as { renderTodayData: (p: 'claude') => string }).renderTodayData('claude');
      assert.ok(html.includes('claude-quota-compact'));
      assert.ok(html.includes('data-pace-dedup="true"'));
      assert.ok(html.includes('data-claude-quota-layer="weekly_all" hidden'));
      assert.ok(html.includes('data-claude-quota-layer="weekly_scoped" hidden'));
      assert.ok(html.includes('claude-quota-extra-inline'));
      assert.ok(html.includes(q.weeklyPaceMergedNote));
      assert.ok(!html.includes('data-claude-quota-layer="extra"'));
    } finally {
      Date.now = oldNow;
    }
  } finally {
    I18n.setLanguage(prevLang);
  }
});
