import type { AnnualInput, IndexedDays } from '../annualReview/types';
import type { AntigravityDailyUsageView } from '../providers/antigravity/antigravityUsage';
import type { CodexDailyUsageView } from '../providers/codex/codexUsage';
import type { UsageData } from '../types';

export const period: AnnualInput = { year: 2024, timeZone: 'UTC', now: Date.parse('2025-01-01T00:00:00Z') };

export function indexed<Row>(days: Row[], verifiedTimeZone: string | null = 'UTC',
  coverage: 'complete' | 'partial' = 'complete'): IndexedDays<Row> {
  return { days, verifiedTimeZone, coverage };
}

export function claude(date: string, model = 'claude-sonnet-4', units = 1) {
  const part = { inputTokens: units, outputTokens: 2 * units, cacheCreationTokens: 3 * units,
    cacheReadTokens: 4 * units, cost: units, count: 1 };
  const data: UsageData = {
    totalInputTokens: units, totalOutputTokens: 2 * units,
    totalCacheCreationTokens: 3 * units, totalCacheReadTokens: 4 * units,
    totalCost: units, messageCount: 1, modelBreakdown: { [model]: part },
    costBreakdown: { input: units, output: 0, cacheWrite: 0, cacheRead: 0 },
  };
  return { date, data };
}

function equivalent(totalTokens: number, pricedTokens: number, equivalentUsd: number) {
  return { totalTokens, pricedTokens, equivalentUsd, freshInputUsd: equivalentUsd,
    cachedInputUsd: 0, outputUsd: 0, pricingCoverage: totalTokens ? pricedTokens / totalTokens : 0 };
}

export function codex(day: string, priced = 10, usd = 2): CodexDailyUsageView {
  return { day, total: { processed: 10, input: 7, output: 3, cachedInput: 6, reasoning: 2, fresh: 4 },
    threads: 1, childThreads: 0, approvalReviewerThreads: 0, apiEquivalent: equivalent(10, priced, usd) };
}

export function antigravity(day: string, model = 'gemini-test'): AntigravityDailyUsageView {
  return { day, totals: { processed: 9, input: 8, cachedInput: 5, output: 1, fresh: 4, turns: 1, checkpoints: 0 },
    models: { [model]: { inputTotal: 8, cachedInput: 5, outputTotal: 1 } }, apiEquivalent: equivalent(9, 0, 0) };
}
