import * as assert from 'node:assert/strict';
import Module = require('node:module');
import { test } from 'node:test';
import { createCodexLocalizedFormatters, formatLocalizedBytes, formatLocalizedDuration, formatLocalizedRelativeTime } from '../codexFormat';
import { getModelPricing, setCustomModelPricing, setPricingBackend } from '../pricing';
import { renderSessionDrawerTrigger } from '../webview/panels/sessionDrawer';
import { sessionDrilldownKey } from '../webview/sessionDrilldownMarkup';
import type { WebviewHost } from '../webview/types';

test('pricing lookup cache stays exact across custom overrides, backend switches, and dated models', () => {
  try {
    setPricingBackend('anthropic');
    setCustomModelPricing('');

    const baseline = getModelPricing('claude-sonnet-4-5');
    assert.deepEqual(getModelPricing('claude-sonnet-4-5'), baseline);

    // Custom override must immediately invalidate cached lookups.
    setCustomModelPricing(JSON.stringify({ 'claude-sonnet-4-5': { input: 99, output: 199 } }));
    const overridden = getModelPricing('claude-sonnet-4-5');
    assert.ok(overridden);
    assert.equal(overridden.input_cost_per_token, 99 / 1_000_000);
    assert.equal(overridden.output_cost_per_token, 199 / 1_000_000);

    setCustomModelPricing('');
    assert.deepEqual(getModelPricing('claude-sonnet-4-5'), baseline);

    // Dated reference pricing must still vary by usageTimestamp when cached.
    const before = getModelPricing('claude-sonnet-5-5', '2026-01-01T00:00:00.000Z');
    const after = getModelPricing('claude-sonnet-5-5', '2026-12-01T00:00:00.000Z');
    assert.ok(before && after);
    assert.deepEqual(getModelPricing('claude-sonnet-5-5', '2026-01-01T00:00:00.000Z'), before);
    assert.deepEqual(getModelPricing('claude-sonnet-5-5', '2026-12-01T00:00:00.000Z'), after);
  } finally {
    setCustomModelPricing('');
    setPricingBackend('anthropic');
  }
});

test('timezone setting exposes lazy labels and groups with matching counts', () => {
  const loader = Module as unknown as { _load: (name: string, ...args: unknown[]) => unknown };
  const originalLoad = loader._load;
  loader._load = (name: string, ...args: unknown[]) => (name === 'vscode' ? {} : originalLoad.call(loader, name, ...args));
  let SETTINGS: typeof import('../settings').SETTINGS;
  try {
    ({ SETTINGS } = require('../settings'));
  } finally {
    loader._load = originalLoad;
  }
  const tz = SETTINGS.find((def) => def.key === 'timezone');
  assert.ok(tz);
  assert.ok(Array.isArray(tz.enumValues) && tz.enumValues.length > 50);
  assert.equal(tz.enumLabels?.length, tz.enumValues.length);
  assert.equal(tz.enumLabels?.[0], 'System default');
  assert.ok(Array.isArray(tz.enumGroups) && tz.enumGroups.length === 3);
  const groupedCount = tz.enumGroups.reduce((sum, g) => sum + g.values.length, 0);
  assert.equal(groupedCount, tz.enumValues.length);
  // Second access hits the cached arrays cleanly.
  assert.equal(tz.enumLabels, tz.enumLabels);
  assert.equal(tz.enumGroups, tz.enumGroups);
});

test('cached codexFormat helpers and sessionDrilldownKey stay deterministic across repeated calls', () => {
  const en = createCodexLocalizedFormatters('en', 'UTC');
  const zh = createCodexLocalizedFormatters('zh-CN', 'Asia/Shanghai');
  const ts = Date.UTC(2026, 11, 18, 8, 30, 0);
  assert.equal(en.formatDateTime(ts), en.formatDateTime(ts));
  assert.equal(zh.formatDateTime(ts), zh.formatDateTime(ts));
  assert.equal(formatLocalizedDuration(90 * 60_000, 'en'), formatLocalizedDuration(90 * 60_000, 'en'));
  assert.equal(formatLocalizedBytes(1_536, 'en'), formatLocalizedBytes(1_536, 'en'));
  assert.equal(formatLocalizedRelativeTime(ts - 120_000, ts, 'en'), formatLocalizedRelativeTime(ts - 120_000, ts, 'en'));

  const k1 = sessionDrilldownKey('model', 'Claude-Opus-4-8');
  const k2 = sessionDrilldownKey('model', 'claude-opus-4-8');
  assert.equal(k1, k2);
  assert.equal(sessionDrilldownKey('date', '2026-12-18'), '2026-12-18');
});

test('renderSessionDrawerTrigger omits duplicate summary JSON when omitSummary is set', () => {
  const host = {
    escapeHtml: (s: string) => s.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;'),
    formatDurationMs: (ms: number) => `${ms}ms`,
  } as unknown as WebviewHost;
  const session = {
    sessionId: 'sess-123',
    projectName: 'demo',
    projectPath: '/demo',
    firstMessage: 'hello',
    startTime: new Date('2026-12-18T00:00:00Z'),
    endTime: new Date('2026-12-18T00:05:00Z'),
    peakContextTokens: 1000,
    data: {
      totalInputTokens: 100,
      totalOutputTokens: 50,
      totalCacheCreationTokens: 20,
      totalCacheReadTokens: 800,
      totalCost: 0.12,
      costBreakdown: { input: 0.01, output: 0.05, cacheWrite: 0.01, cacheRead: 0.05 },
      messageCount: 2,
      modelBreakdown: {},
    },
  };
  const fullHtml = renderSessionDrawerTrigger(host, { provider: 'claude', session, title: 'Demo', text: 'Demo' });
  const iconHtml = renderSessionDrawerTrigger(host, { provider: 'claude', session, title: 'Demo', icon: true, omitSummary: true });
  assert.match(fullHtml, /data-drawer-summary="/);
  assert.doesNotMatch(iconHtml, /data-drawer-summary="/);
  assert.match(iconHtml, /data-action="openSessionDrawer"/);
  assert.match(iconHtml, /data-drawer-key="sess-123"/);
});
