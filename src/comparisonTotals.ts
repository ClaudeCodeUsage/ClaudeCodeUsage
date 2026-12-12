import type { ComparisonProjection } from './timeRangeProjection';

/** Keep monetary estimates provider-specific. Missing measurements cannot count as zero. */
export function comparisonTotals(projections: readonly ComparisonProjection[]) {
  const days = new Set<string>();
  let sessions: number | undefined = 0;
  let freshTokens = 0;
  let cacheReadTokens = 0;
  let cacheWriteTokens: number | undefined = 0;
  let denominator = 0;
  for (const p of projections) {
    for (const { day } of p.daily) days.add(day);
    sessions = sessions !== undefined && p.sessions !== undefined ? sessions + p.sessions : undefined;
    freshTokens += p.freshTokens;
    cacheReadTokens += p.cacheReadTokens;
    cacheWriteTokens = cacheWriteTokens !== undefined && p.cacheWriteTokens !== undefined
      ? cacheWriteTokens + p.cacheWriteTokens : undefined;
    denominator += p.cacheDenominatorTokens;
  }
  return {
    provider: 'total' as const,
    activeDays: days.size,
    sessions,
    freshTokens,
    cacheReadTokens,
    cacheWriteTokens,
    cacheHitRate: denominator > 0 && projections.every(p => !p.cacheDenominatorTokens || p.cacheHitRate !== undefined)
      ? Math.min(1, cacheReadTokens / denominator) : undefined,
    estimatedUsd: undefined,
    partial: projections.some(p => p.partial),
  };
}
