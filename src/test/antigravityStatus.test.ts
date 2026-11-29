import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  antigravityQuotaWarningPercent,
  antigravityQuotaWindowLabel,
  formatAntigravityStatus,
  visibleAntigravityQuotaWindows,
} from '../antigravityStatus';
import { AntigravityScopeView } from '../providers/antigravity/antigravityUsage';
import { ProviderLimitSnapshot } from '../providers/providerTypes';

function makeScope(overrides: Partial<AntigravityScopeView> = {}): AntigravityScopeView {
  return {
    totals: {
      processed: 1_500_000,
      fresh: 300_000,
      input: 1_400_000,
      cachedInput: 1_200_000,
      output: 100_000,
      turns: 12,
      checkpoints: 1,
    },
    cacheHitRate: 1_200_000 / 1_400_000,
    sessions: 2,
    rootSessions: 1,
    subagentSessions: 1,
    apiEquivalent: {
      equivalentUsd: 1.75,
      freshInputUsd: 0.5,
      cachedInputUsd: 0.25,
      outputUsd: 1.0,
      pricedTokens: 1_500_000,
      totalTokens: 1_500_000,
      pricingCoverage: 1,
    },
    models: [],
    partial: false,
    ...overrides,
  };
}

function makeLimit(): ProviderLimitSnapshot {
  return {
    provider: 'antigravity',
    limitId: 'gemini',
    limitName: 'Gemini Models',
    observedAt: Date.parse('2026-11-29T09:00:00Z'),
    source: 'cli-usage',
    confidence: 'exact',
    windows: [
      {
        label: 'Weekly Limit Remaining',
        usedPercent: 12.4,
        windowMinutes: 10080,
        resetsAt: Date.parse('2026-12-06T07:09:57Z'),
      },
      {
        label: 'Five Hour Limit Remaining',
        usedPercent: 25.6,
        windowMinutes: 300,
        resetsAt: Date.parse('2026-11-29T12:09:57Z'),
      },
    ],
  };
}

test('formatAntigravityStatus shows cost when priced and falls back to tokens when unpriced', () => {
  const priced = formatAntigravityStatus(makeScope(), 'cost', null);
  assert.equal(priced.text, 'AG $1.75');

  const unpriced = formatAntigravityStatus(
    makeScope({
      apiEquivalent: {
        equivalentUsd: 0,
        freshInputUsd: 0,
        cachedInputUsd: 0,
        outputUsd: 0,
        pricedTokens: 0,
        totalTokens: 1_500_000,
        pricingCoverage: 0,
      },
      partial: true,
    }),
    'cost',
    null,
  );
  assert.equal(unpriced.text, 'AG ~1.5M tok');

  assert.equal(formatAntigravityStatus(makeScope(), 'fresh', null).text, 'AG 300k tok');
  assert.equal(formatAntigravityStatus(makeScope(), 'output', null).text, 'AG 100k out');
});

test('formatAntigravityStatus formats 5h and weekly quota windows and respects fiveHourOnly + showResetInBar', () => {
  const now = Date.parse('2026-11-29T09:09:57Z');
  const limit = makeLimit();

  const both = formatAntigravityStatus(makeScope(), 'processed', limit, now);
  assert.equal(both.text, 'AG 1.5M tok');
  assert.equal(both.limitText, '5h 26% · wk 12%');
  assert.equal(antigravityQuotaWarningPercent(limit), 25.6);

  const fiveHourOnly = formatAntigravityStatus(makeScope(), 'processed', limit, now, {
    quotaFiveHourOnly: true,
    showResetInBar: true,
    resetCountdownFormat: 'decimal',
  });
  assert.equal(fiveHourOnly.limitText, '5h 26% ↻3.0h');
  assert.equal(visibleAntigravityQuotaWindows(limit.windows, { quotaFiveHourOnly: true }).length, 1);
  assert.equal(antigravityQuotaWindowLabel(300, undefined), '5h');
  assert.equal(antigravityQuotaWindowLabel(10080, undefined), 'wk');
});
