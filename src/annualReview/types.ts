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

export type AnnualCardTheme = 'telemetry' | 'editorial' | 'aurora';
export type AnnualCardLayout = 'portrait' | 'engineering' | 'github' | 'anonymous';
export type AnnualArchetypeKey =
  | 'multiToolNavigator'
  | 'cacheArchitect'
  | 'deepReasoner'
  | 'steadyBuilder'
  | 'sprintFinisher'
  | 'firstStep';

export interface AnnualAchievementBadge {
  readonly id: string;
  readonly title: string;
  readonly rank: string;
  readonly tierIndex: number;
  readonly isMoney: boolean;
  readonly pinned: boolean;
}

export interface AnnualCardOptions {
  theme: AnnualCardTheme;
  layout: AnnualCardLayout;
  showEstimate: boolean;
  showToolsAndModels: boolean;
  showRecords: boolean;
  showWeekdayCadence: boolean;
  showWorkflowDepth: boolean;
  showPeakMonths: boolean;
  showMilestones: boolean;
  showAchievements: boolean;
  showAttribution: boolean;
  selectedAchievementIds?: readonly string[];
  includedProviders?: readonly UsageProvider[];
  customTitle?: string;
}

export interface AnnualClaudeSupplement {
  readonly sessions?: number;
  readonly projects?: number;
  readonly branches?: number;
}

export interface AnnualCodexSupplement {
  readonly threads?: number;
  readonly childThreads?: number;
  readonly models?: readonly { readonly key: string; readonly processed: number }[];
  readonly efforts?: readonly { readonly key: string; readonly processed: number }[];
  readonly h1Family?: string;
  readonly h2Family?: string;
  readonly toolCalls?: number;
  readonly taskCompletes?: number;
}

export interface AnnualAntigravitySupplement {
  readonly sessions?: number;
  readonly subagentSessions?: number;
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
  /** Optional display currency code (local reference conversion only). */
  currencyCode?: string;
  /** Optional numeric-only Claude counts when all retained days belong to the selected year. */
  claudeSupplement?: AnnualClaudeSupplement;
  /** Optional Codex model/effort/structural slices from already-indexed aggregates. */
  codexSupplement?: AnnualCodexSupplement;
  /** Optional numeric-only Antigravity session counts from already-indexed aggregates. */
  antigravitySupplement?: AnnualAntigravitySupplement;
  /** Optional count of locally earned achievement milestones. */
  milestonesCount?: number;
  /** Optional ranked unlocked high-value achievements (titles pre-localized by host). */
  achievements?: readonly AnnualAchievementBadge[];
  /** Optional provider rebuild status for display in modal header. */
  rebuildStatus?: readonly { readonly provider: UsageProvider; readonly scanned?: number; readonly total?: number }[];
  /** Optional initial theme preference derived from active IDE theme. */
  defaultTheme?: AnnualCardTheme;
}

export interface AnnualProviderProfile {
  readonly provider: UsageProvider;
  readonly activeDays: number;
  readonly processedTokens: number;
  readonly inputTokens: number;
  readonly cachedTokens: number;
  readonly freshTokens: number;
  readonly outputTokens: number;
  readonly cacheHitRate: number | null;
  readonly estimateUSD: number | null;
  readonly pricing: ApiHeatmapPricingStatus;
  readonly sharePercent: number;
  readonly sessions: number | null;
}

export interface AnnualModelShift {
  readonly provider: UsageProvider;
  readonly firstHalf: string;
  readonly secondHalf: string;
}

export interface AnnualModelRosterEntry {
  readonly provider: UsageProvider;
  readonly models: readonly { readonly label: string; readonly sharePercent: number }[];
}

export interface AnnualEffortSlice {
  readonly key: string;
  readonly sharePercent: number;
}

export interface AnnualHeatmapCell {
  readonly week: number;
  readonly dayOfWeek: number;
  readonly level: 0 | 1 | 2 | 3 | 4;
}

export interface AnnualPeakDay {
  readonly day: string;
  readonly tokens: number;
}

export interface AnnualProfile {
  readonly year: number;
  readonly yearToDate: boolean;
  readonly throughDay: string;
  readonly coverage: 'complete' | 'partial';
  readonly currencyCode: string;
  readonly activeDays: number;
  readonly activeMonths: number;
  readonly longestStreak: number;
  readonly multiToolDays: number | null;
  readonly monthlyActiveDays: readonly number[];
  readonly peakMonths: readonly number[];
  readonly peakMonthDays: number;
  /** Active civil-day counts ordered Monday (0) through Sunday (6). */
  readonly weekdayActiveDays: readonly [number, number, number, number, number, number, number];
  readonly weekdaySharePercent: number;
  readonly weekendSharePercent: number;
  /** 0 = Monday .. 6 = Sunday. */
  readonly topWeekday: number;
  readonly peakDay: AnnualPeakDay | null;
  readonly avgTokensPerActiveDay: number;
  readonly totalSessions: number | null;
  readonly heatmapWeeks: number;
  readonly heatmapCells: readonly AnnualHeatmapCell[];
  readonly totalProcessedTokens: number;
  readonly totalInputTokens: number;
  readonly totalCachedTokens: number;
  readonly totalFreshTokens: number;
  readonly totalOutputTokens: number;
  readonly overallCacheHitRate: number | null;
  readonly totalEstimateUSD: number | null;
  readonly estimateCoverage: 'complete' | 'partial' | 'unpriced';
  readonly providers: readonly AnnualProviderProfile[];
  readonly modelShifts: readonly AnnualModelShift[];
  readonly topModels: readonly { readonly provider: UsageProvider; readonly label: string }[];
  readonly modelRoster: readonly AnnualModelRosterEntry[];
  readonly codexEfforts: readonly AnnualEffortSlice[];
  readonly codexThreads: number | null;
  readonly codexChildThreads: number | null;
  readonly codexSubagentShare: number | null;
  readonly codexReasoningShare: number | null;
  readonly codexToolCalls: number;
  readonly codexTaskCompletes: number;
  readonly antigravityTurns: number;
  readonly antigravityCheckpoints: number;
  readonly claudeMessages: number;
  readonly workspaceCount: number;
  readonly branchCount: number;
  readonly milestonesCount: number;
  readonly achievements: readonly AnnualAchievementBadge[];
  readonly archetype: AnnualArchetypeKey;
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
