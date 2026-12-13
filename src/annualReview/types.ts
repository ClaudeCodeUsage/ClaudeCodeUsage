import type { ModelChange } from './modelChange';
import type { ApiHeatmapPricingStatus } from '../apiHeatmap';
import type { ClaudeApiHeatmapDailyRow } from '../apiHeatmapDaily';
import type { AntigravityDailyUsageView } from '../providers/antigravity/antigravityUsage';
import type { CodexDailyUsageView } from '../providers/codex/codexUsage';
import type { UsageProvider } from '../providers/providerTypes';

/** Host-only input. Supply null when civil-day attribution is unverified
 * (e.g. Codex UTC fallback or ambiguous Antigravity calendar buckets).
 * Index coverage describes retained local sources, never account history. */
export interface IndexedDays<Row> {
  verifiedTimeZone: string | null;
  coverage: 'complete' | 'partial';
  days: readonly Row[];
}

export interface AnnualInput {
  year: number;
  now: number;
  timeZone: string;
  /** Materialized dailyForAllTime, not the monthly dashboard series. */
  claude?: IndexedDays<ClaudeApiHeatmapDailyRow>;
  /** All-time daily series, not the truncated share series. */
  codex?: IndexedDays<CodexDailyUsageView>;
  antigravity?: IndexedDays<AntigravityDailyUsageView>;
}

export interface ProviderYear {
  coverage: 'complete' | 'partial' | 'unverified';
  observedDays: number;
  activeDays: number | null;
  processedTokens: number | null;
  estimateKind: 'claudeEstimate' | 'apiEquivalent';
  pricing: ApiHeatmapPricingStatus;
  estimateUSD: number | null;
  pricedTokens: number | null;
  unpricedTokens: number | null;
}

export interface AnnualReview {
  year: number;
  yearToDate: boolean;
  throughDay: string;
  timeZone: string;
  coverage: 'complete' | 'partial' | 'unavailable';
  providers: Partial<Record<UsageProvider, ProviderYear>>;
  activeDays: number | null;
  multiToolDays: number | null;
  modelChanges: ModelChange[];
  months: { month: number; activeDays: number }[];
  /** Private month drill-down only. Each positive civil day appears once.
   * Tool counts are lower bounds when source coverage is partial. */
  activeDatesByMonth: Partial<Record<number, { day: string; tools: number }[]>>;
}
