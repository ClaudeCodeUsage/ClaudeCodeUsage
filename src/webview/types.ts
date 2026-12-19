import type { SessionDrilldown, SessionSort } from '../sessionDrilldown';
import type { GlobalTimeRange, CivilDayRange } from '../timeRangeProjection';
import type { projectClaudeRange, projectCodexRange, projectAntigravityRange, RangeSection } from '../timeRangeProjection';
import type { WorkspaceTab } from '../dashboardNavigation';
import type * as vscode from 'vscode';
import type { AdviceEffectivenessProvider, AdviceEffectivenessProviderState, AdviceEffectivenessProviderStates } from '../adviceEffectiveness/integration';
import type { AdviceLocalState } from '../adviceEffectiveness/versionedPersistence';
import type { AchievementActivity } from '../achievementActivity';
import type { AchievementEvidenceStates } from '../achievementEvidence';
import type { AchievementHistoryDate } from '../achievementHistoryDates';
import type { AchievementMoneyFacts } from '../achievementMoneyCatalog';
import type { AchievementMoneyScopes } from '../achievementMoneyScopes';
import type { AchievementOverviewSelection, AchievementUnreadBatch } from '../achievementOverview';
import type { AchievementRecordStore } from '../achievementRecordStore';
import type { AchievementSharePreview } from '../achievementShare';
import type {
  AchievementGroup,
  AchievementId,
  AchievementResult,
  ClaudeSessionAchievementEvidence,
  CodexAchievementSignals,
} from '../achievements';
import type { ApiHeatmapArtifact } from '../apiHeatmap';
import type {
  BackgroundWorkPausedReason,
  BackgroundWorkReason,
  BackgroundWorkStatus,
} from '../backgroundWorkState';
import type { ClaudeCredentialStatus } from '../claudeApiClient';
import type { ClaudeFiveHourBurnEstimate } from '../claudeQuotaBurn';
import type { CombinedHeatmapRange } from '../combinedHeatmap';
import type { ClaudeDataLoader } from '../dataLoader';
import { formatHourLabel } from '../dateKeys';
import type { ProjectChartScale, projectChartProjection } from '../projectChartProjection';
import type { ProjectUsageMatrixSnapshot } from '../projectUsageMatrix';
import type { AntigravityIndexProgress } from '../providers/antigravity/antigravityIndex';
import type {
  AntigravityDailyUsageView,
  AntigravityHourlyUsageView,
  AntigravityMetricTotals,
  AntigravityProviderSnapshot,
  AntigravityScopeView,
  AntigravityUsageView,
} from '../providers/antigravity/antigravityUsage';
import type { CodexScopedInsights } from '../providers/codex/codexInsights';
import type {
  CodexDailyUsageView,
  CodexHourlyUsageView,
  CodexMetricTotals,
  CodexUsageScopeView,
  CodexUsageView,
} from '../providers/codex/codexUsage';
import type { QuotaPaceAdapterSnapshot } from '../quotaPaceAdapters';
import type { SettingProvider, SettingsStore, SettingView } from '../settings';
import { DEFAULT_SECTIONS, type ShareSections } from '../shareCard';
import type { ShareCardTheme } from '../shareCardSvg';
import type { SharingCommandIntentLedger, SharingTemplate } from '../sharingCommandIntent';
import type {
  BranchUsage,
  ClaudeApiUsageResponse,
  ClaudeSessionCostState,
  ClaudeUsageRecord,
  ContentAnalysis,
  CostlyMessage,
  ProjectGroup,
  SessionData,
  SessionUsage,
  UsageAttribution,
  UsageData,
  WorkflowUsage,
} from '../types';
import type { EquivalentCostBreakdown, WeeklyQuotaObservation, WeeklyValuePoint } from '../weeklyValue';

export type { SharingTemplate } from '../sharingCommandIntent';

export interface CodexRenderProgress {
  scannedFiles: number;
  totalFiles: number;
  indexedBytes: number;
  totalBytes: number;
  reason?: BackgroundWorkReason;
  workState?: {
    status: BackgroundWorkStatus;
    pausedReason: BackgroundWorkPausedReason | null;
    nextEligibleAt: number | null;
  };
  phase?: 'main' | 'period' | 'hourly';
}

export interface ShareCardConfig {
  range: string;
  scope: string;
  theme: ShareCardTheme;
  fullNumbers: boolean;
  sections: Record<string, boolean>;
}

export function shareCardConfig(value: Record<string, unknown>): ShareCardConfig {
  const range =
    typeof value.range === 'string' && /^(last30|week|month|year|today|month:\d{4}-\d{2})$/.test(value.range)
      ? value.range
      : 'last30';
  const scope = typeof value.scope === 'string' && value.scope.length <= 4096 ? value.scope : 'all';
  const theme = ['claudeClassic', 'claudeCream', 'auroraDark', 'auto'].includes(String(value.theme))
    ? (value.theme as ShareCardTheme)
    : 'claudeClassic';
  const input = value.sections && typeof value.sections === 'object' ? (value.sections as Record<string, unknown>) : {};
  const sections = Object.fromEntries(
    Object.entries(DEFAULT_SECTIONS)
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([key, fallback]) => [key, typeof input[key] === 'boolean' ? input[key] : fallback]),
  );
  return { range, scope, theme, fullNumbers: value.fullNumbers === true, sections };
}

export const OPTIMIZER_FEEDBACK_RECOMMENDATION_ID = 'recommendation-optimizer-result-v1';
export const LIVE_PATCH_PANEL_START = '<!-- ccu-live-panel:start -->';
export const LIVE_PATCH_PANEL_END = '<!-- ccu-live-panel:end -->';
export const BOOTSTRAP_SCRIPT_START = '<script type="application/json" id="ccu-bootstrap">';
export const BOOTSTRAP_SCRIPT_END = '</script>';

export function emptyDisplayUsageData(): UsageData {
  return {
    totalInputTokens: 0,
    totalOutputTokens: 0,
    totalCacheCreationTokens: 0,
    totalCacheReadTokens: 0,
    totalCost: 0,
    costBreakdown: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 },
    messageCount: 0,
    modelBreakdown: {},
  };
}

export function emptyCodexHourlyDisplayRow(hour: string): CodexHourlyUsageView {
  const total: CodexMetricTotals = {
    processed: 0,
    fresh: 0,
    input: 0,
    cachedInput: 0,
    output: 0,
    reasoning: 0,
  };
  return {
    hour,
    label: formatHourLabel(hour),
    total,
    apiEquivalent: {
      equivalentUsd: 0,
      freshInputUsd: 0,
      cachedInputUsd: 0,
      outputUsd: 0,
      pricedTokens: 0,
      totalTokens: 0,
      pricingCoverage: 0,
    },
    threads: 0,
  };
}

export function claudeHourlyDisplayDto(
  rowsByDay: Record<string, { hour: string; data: UsageData }[]>,
): Record<string, Array<{ hour: string; data: Omit<UsageData, 'modelBreakdown'> }>> {
  const projected: Record<
    string,
    Array<{ hour: string; data: Omit<UsageData, 'modelBreakdown'> }>
  > = {};
  for (const [day, rows] of Object.entries(rowsByDay)) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) continue;
    projected[day] = rows.flatMap(({ hour, data }) => {
      if (!/^(?:[01]\d|2[0-3]):00$/.test(hour)) return [];
      return [
        {
          hour,
          data: {
            totalInputTokens: data.totalInputTokens,
            totalOutputTokens: data.totalOutputTokens,
            totalCacheCreationTokens: data.totalCacheCreationTokens,
            totalCacheReadTokens: data.totalCacheReadTokens,
            totalCost: data.totalCost,
            costBreakdown: { ...data.costBreakdown },
            messageCount: data.messageCount,
          },
        },
      ];
    });
  }
  return projected;
}

export function inlineScriptJson(value: unknown): string {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

export interface WebviewBudgetSummary {
  dailySpentUsd: number;
  monthlySpentUsd: number;
  dailyPricing?: 'partial' | 'unpriced';
  monthlyPricing?: 'partial' | 'unpriced';
  includesEstimatedEquivalent: boolean;
}

export interface DashboardLivePatch {
  mode?: 'full' | 'active-panel' | 'compare-range';
  panelId?: string;
  quotaBannerHtml?: string;
  invalidateOtherTabs?: boolean;
  hydration?: boolean;
  provider: 'claude' | 'codex' | 'antigravity' | 'compare';
  tab: string;
  panelHtml: string;
  structureKey: string;
  claudeLast30HoursByDay: ReturnType<typeof claudeHourlyDisplayDto>;
  adviceSnapshotIds: Partial<Record<AdviceEffectivenessProvider, string>>;
}

export interface PendingDashboardLivePatch extends DashboardLivePatch {
  signature?: string;
  revision: number;
}

/** Privacy-safe UI state mirrored by the host for zero-retention reveal restore. */
export interface WebviewUiStateMirror {
  provider?: 'claude' | 'codex' | 'antigravity' | 'compare';
  activeTab?: string;
  timeRange?: GlobalTimeRange;
  workspaceTab?: WorkspaceTab;
  sessionDrilldown?: Partial<Record<SettingProvider, SessionDrilldown>>;
  sessionFilters?: {
    mode?: string;
    role?: string;
    signal?: string;
    model?: string;
    compact?: boolean;
    sort?: SessionSort;
    hasSubagents?: boolean;
  };
  openDetails?: string[];
  scrollPositions?: Record<string, number>;
  selectedMetric?: string;
  selectedMetricChart?: string;
}

export function markedContent(
  source: string,
  startMarker: string,
  endMarker: string,
): string | undefined {
  const start = source.indexOf(startMarker);
  if (start < 0) return undefined;
  const contentStart = start + startMarker.length;
  const end = source.indexOf(endMarker, contentStart);
  return end < 0 ? undefined : source.slice(contentStart, end);
}

export function replaceMarkedContent(
  source: string,
  startMarker: string,
  endMarker: string,
  replacement: string,
): string | undefined {
  const start = source.indexOf(startMarker);
  if (start < 0) return undefined;
  const contentStart = start + startMarker.length;
  const end = source.indexOf(endMarker, contentStart);
  if (end < 0) return undefined;
  return source.slice(0, contentStart) + replacement + source.slice(end);
}

export interface LocalDataUiCopy {
  title: string;
  intro: string;
  inventory: string;
  refresh: string;
  category: string;
  location: string;
  schema: string;
  sizeCount: string;
  dateRange: string;
  network: string;
  clearability: string;
  actions: string;
  rebuildClaudeIndex: string;
  rebuildIndex: string;
  rebuildAntigravityIndex: string;
  quotaScope: string;
  clearQuota: string;
  clearAdvice: string;
  resetUi: string;
  resetSharing: string;
  clearByok: string;
  clearAll: string;
  loading: string;
  unavailable: string;
  bytes: string;
  items: string;
  sourceExclusions: string;
}

export interface CombinedHeatmapUiCopy {
  eyebrow: string;
  panelTitle: string;
  description: string;
  previewLabel: string;
  privateBadge: string;
  settingsLabel: string;
  defaultTitle: string;
  allProvidersLabel: string;
  allProvidersTitle: string;
  titleLabel: string;
  rangeLabel: string;
  last30: string;
  last90: string;
  year: string;
  intensityLabel: string;
  intensityQuantile: string;
  intensityLogarithmic: string;
  intensityLinear: string;
  paletteLabel: string;
  academicViolet: string;
  claudeOrange: string;
  codexBlue: string;
  githubGreen: string;
  customPalette: string;
  customAccent: string;
  privacyToggle: string;
  privacyIncludes: string;
  privacyIncludesAll: string;
  privacyExcludes: string;
  updatePreview: string;
  exportSvg: string;
  exportPng: string;
  copyMarkdown: string;
  resetSharing: string;
  resetComplete: string;
  resetFailed: string;
  markdownLabel: string;
  noData: string;
  activityDisclaimer: string;
  combinedLabel: string;
  processedTokensLabel: string;
  svgFooterNote: string;
}

export interface ProjectMatrixUiCopy {
  title: string;
  description: string;
  rangeLabel: string;
  viewLabel: string;
  last30: string;
  last90: string;
  heatmap: string;
  trend: string;
  completeCoverage: string;
  partialCoverage: string;
  noCoverage: string;
  project: string;
  activeDays: string;
  otherProjects: string;
  showMore: string;
  showLess: string;
  matrixAria: string;
  trendAria: string;
}

/** References to already-materialized, committed Claude inputs. Never another
 * index, copied corpus or persisted provenance payload. */
export interface ClaudeAchievementSnapshot {
  allTime: UsageData | null;
  days: { date: string; data: UsageData }[];
  sessions: SessionUsage[];
  sessionEvidence: ClaudeSessionAchievementEvidence;
  /** Replayable, uncapped, canonical rows; evaluated only by explicit calibration.
   * Host-only references, never serialized or retained in an export. */
  sessionHistoryEligibility?: () => Iterable<{
    sessionId: string;
    data: { messageCount: number; totalCost: number };
    _unownedAgentSession?: true;
  }>;
  records: ClaudeUsageRecord[];
  timeZone: string;
  money?: AchievementMoneyScopes;
}

/** Typed host contract for domain panel renderers bound to `UsageWebviewProvider`. */
export interface WebviewHost {
  projectHistoryScope?: string;
  projectHistoryState?: import('../projectHistory/catalog').HistoryState;
  context: vscode.ExtensionContext;
  panel: vscode.WebviewPanel | undefined;
  dashboardDocumentId: string;
  currentProvider: 'claude' | 'codex' | 'antigravity' | 'compare';
  currentTab: string;
  globalTimeRange: GlobalTimeRange;
  workspaceTab: WorkspaceTab;
  error: string | null;
  isLoading: boolean;
  dataDirectory: string | null;
  settings?: SettingsStore;
  providerAvailability: {
    claude: boolean;
    codex: boolean;
    codexData: boolean;
    antigravity: boolean;
    antigravityData: boolean;
  };
  sharingTemplate: SharingTemplate;
  sharingWorkspaceRequested: boolean;
  sharingCommandIntents: SharingCommandIntentLedger;
  compareSnapshotRenderKey?: string;
  compareSnapshotUpdatedAt: number;
  currentSessionData: SessionData | null;
  todayData: UsageData | null;
  rolling30DayData: UsageData | null;
  allTimeData: UsageData | null;
  dailyDataForRolling30Days: { date: string; data: UsageData }[];
  dailyDataForAllTime: { date: string; data: UsageData }[];
  dailyDataForEveryDay: { date: string; data: UsageData }[];
  hourlyDataForToday: { hour: string; data: UsageData }[];
  hourlyDataForRolling30DaysByDay: Record<string, { hour: string; data: UsageData }[]>;
  allRecords: ClaudeUsageRecord[];
  sessionBreakdown: SessionUsage[];
  projectBreakdown: ProjectGroup[];
  claudeProjectUsageMatrix: ProjectUsageMatrixSnapshot | null;
  contentAnalysis: ContentAnalysis | null;
  branchBreakdown: BranchUsage[];
  workflowBreakdown: WorkflowUsage[];
  costliestMessages: CostlyMessage[];
  codexView: CodexUsageView | null;
  codexInsights: CodexScopedInsights;
  codexLoading: boolean;
  codexProgress: CodexRenderProgress | null;
  codexAchievementSignals: CodexAchievementSignals;
  acceptedCodexAchievement?: { view: CodexUsageView; signals: CodexAchievementSignals };
  revokedAchievementEvidence: Set<SettingProvider>;
  antigravityView: AntigravityUsageView | null;
  antigravitySnapshot: AntigravityProviderSnapshot | null;
  antigravityLoading: boolean;
  antigravityProgress: AntigravityIndexProgress | null;
  antigravityWeeklyQuotaHistory: WeeklyQuotaObservation[];
  usageLimits: ClaudeApiUsageResponse | null;
  claudeFiveHourBurn: ClaudeFiveHourBurnEstimate | null;
  claudeCredentialStatus: ClaudeCredentialStatus | null;
  claudeQuotaPaceSnapshot: QuotaPaceAdapterSnapshot | null;
  claudeWeeklyQuotaHistory: WeeklyQuotaObservation[];
  quotaWarnDismissed: boolean;
  refreshStates: Partial<Record<SettingProvider, { failed: boolean; lastSuccessfulAt?: number }>>;
  achievementGrants: Set<AchievementId>;
  achievementLegacyRuleGrants: AchievementId[];
  achievementRecordState?: AchievementRecordStore;
  achievementRecordLoading: boolean;
  achievementRecordLoadFailed: boolean;
  achievementEvidenceStates?: AchievementEvidenceStates;
  achievementActivity: AchievementActivity;
  achievementMoneyFacts: AchievementMoneyFacts;
  achievementCalibrationPending: boolean;
  achievementCalibrationFailed: boolean;
  achievementCalibrationCompleted: boolean;
  achievementCalibrationPartial: boolean;
  achievementOverviewSelection?: AchievementOverviewSelection;
  achievementOverviewProvider?: 'claude' | 'codex' | 'antigravity' | 'compare';
  achievementOverviewPinsSignature?: string;
  achievementShareSelection?: AchievementId[];
  acceptedAchievementPreview: AchievementSharePreview;
  achievementUnreadPacket?: {
    id: string;
    documentId: string;
    generation: number;
    provider: 'claude' | 'codex' | 'antigravity' | 'compare';
    batch: AchievementUnreadBatch;
  };
  achievementHistoryDatesCache?: {
    dates: Map<AchievementId, AchievementHistoryDate>;
    [key: string]: unknown;
  };
  projectChartSelection: Partial<Record<SettingProvider, string[]>>;
  projectChartHandles?: Map<string, string>;
  projectChartCache?: WeakMap<
    ProjectUsageMatrixSnapshot,
    Map<string, ReturnType<typeof projectChartProjection>>
  >;
  projectChartHandleScopes?: Partial<Record<SettingProvider, string>>;
  projectChartEpochs: Partial<Record<SettingProvider, string>>;
  adviceEffectivenessStates: AdviceEffectivenessProviderStates;
  adviceLocalState: AdviceLocalState;
  adviceLocalStateStatus: 'loading' | 'ready' | 'degraded';
  optimizerState: {
    draft: string;
    resolve: boolean;
    distil: boolean;
    aesthetic: boolean;
    prompt?: string;
    settings?: string;
    error?: string;
    snapshotId?: string;
    previewBody?: string;
    previewSha256?: string;
    previewBytes?: number;
    previewEndpoint?: string;
    previewApiFormat?: string;
    previewModel?: string;
    adviceId?: string;
  } | null;
  usageDiagnosticsRenderCache?: Partial<Record<SettingProvider, any>>;
  claudeHeatmapPreviewCache?: {
    dailyRows: { date: string; data: UsageData }[];
    day: string;
    timeZone: string;
    locale: string;
    svg: string;
  };
  acceptedApiHeatmapPreview?: {
    id: string;
    documentId: string;
    sources: readonly unknown[];
    artifact: ApiHeatmapArtifact & {
      title: string;
      range: CombinedHeatmapRange;
      endDateISO: string;
      hasData: boolean;
    };
  };
  lastShareCardConfig?: {
    range: string;
    scope: string;
    sections: Record<string, boolean>;
    fullNumbers: boolean;
    theme: string;
  };
  weeklyUsageCache?: {
    records: ClaudeUsageRecord[];
    pricing: unknown;
    backend: string;
    usage: ReturnType<typeof import('../weeklyValue').claudeWeeklyEquivalentUsage>;
  };
  configuredDateTimeFormatter?: {
    configuredTimeZone: string;
    formatter: Intl.DateTimeFormat;
  };
  uiStateMirror?: WebviewUiStateMirror;
  requestedActiveTab?: string;
  budgetSpendSummary?: WebviewBudgetSummary;
  setting<T>(key: string, fallback: T): T;
  escapeHtml(text: string): string;
  canShowCompare(): boolean;
  isDashboardTabAllowed(tab: unknown): tab is string;
  cachedDataPanel(name: string, provider: SettingProvider, render: () => string): string;
  getTimeRangeBounds(): CivilDayRange;
  getClaudeRange(section: RangeSection): ReturnType<typeof projectClaudeRange>;
  getCodexRange(section: RangeSection): ReturnType<typeof projectCodexRange> | undefined;
  getAntigravityRange(section: RangeSection, purpose?: 'dashboard' | 'export'): ReturnType<typeof projectAntigravityRange> | undefined;
  normalizeActiveTabForProvider(provider: SettingProvider): string;
  renderSelectedRangeOverview(provider: SettingProvider): string;
  renderDashboardTabContent(provider: SettingProvider, tab: string): string;
  computeShellStructureKey(): string | undefined;
  achievementStatisticsSectionsMap(): Record<string, 'models' | 'tokens'>;
  renderProviderTabs(): string;
  renderRefreshState(): string;
  refreshStateText(provider: SettingProvider): string;
  renderQuotaBanner(provider?: SettingProvider): string;
  renderBudgetProgressCard(): string;
  renderWeeklyQuotaPace(provider: SettingProvider): string;
  renderTodayData(provider?: SettingProvider): string;
  renderMonthData(provider?: SettingProvider): string;
  renderAllTimeData(provider?: SettingProvider): string;
  renderSessionData(provider?: SettingProvider): string;
  renderProjectData(provider?: SettingProvider): string;
  renderContentData(provider?: SettingProvider): string;
  renderBranchData(): string;
  renderWorkflowData(now?: Date): string;
  renderAchievementData(): string;
  renderSettingsPanel(provider: SettingProvider): string;
  renderQuotaFormatSettingRow(it: SettingView): string;
  renderSettingRow(it: SettingView): string;
  renderCodexCompare(): string;
  renderSharingWorkspace(): string;
  renderSharingPresentationPlaceholder(
    template: SharingTemplate,
    title: string,
    description: string,
  ): string;
  renderShareCardPanel(selected: SharingTemplate): string;
  renderClaudeHeatmapPresentation(selected: SharingTemplate): string;
  renderAchievementSharePresentation(selected: SharingTemplate): string;
  renderAchievementEffortStatistics(tierInput: number): string;
  renderAchievementMoneyReferences(): string;
  achievementWebviewIconSrc(id: AchievementId): string;
  achievementResults(): AchievementResult[];
  achievementGroupOrComboVisible(idOrKey: string, group: AchievementGroup): boolean;
  achievementRecordVisible(id: AchievementId): boolean;
  achievementStatisticsSection(key: string): 'models' | 'tokens' | undefined;
  unreadAchievementPacket(
    visibleIds: string[],
  ): NonNullable<WebviewHost['achievementUnreadPacket']> | undefined;
  retainedCalendarAchievement(id: AchievementId): boolean;
  earnedAchievements(): AchievementResult[];
  achievementShareSvg(ids: readonly string[] | undefined): string;
  ensureAchievementRecords(): boolean;
  codexAchievementVolume(): { processed: number; lowerBound: boolean };
  getAlternateProviderContent(): string;
  renderClaudeQuotaCard(): string;
  renderCodexTodayHourly(view: CodexUsageView): string;
  renderCodexHourlyBreakdown(
    rows: CodexHourlyUsageView[],
    coverage: {
      indexedFiles: number;
      totalFiles: number;
      complete: boolean;
    },
    day?: string,
    provider?: SettingProvider,
  ): string;
  renderEfficiencyChipItems(data: UsageData): string[];
  renderEfficiencyChips(data: UsageData): string;
  renderClaudeNativeTelemetry(data: UsageData, leadingPills?: string[]): string;
  renderCodexIndexedSubtotal(indexedSubtotal?: boolean): string;
  renderCodexEmptyState(): string;
  renderCodexProgressText(progress: CodexRenderProgress): string;
  codexProgressText(progress: CodexRenderProgress): string;
  renderUsageData(
    data: UsageData | null,
    provider?: SettingProvider,
    codexScope?: CodexUsageScopeView | null,
  ): string;
  renderCodexMonthDailyDetail(month: string, rows: CodexDailyUsageView[]): string;
  weeklyValuePoints(provider: SettingProvider): WeeklyValuePoint[];
  renderWeeklyValuePanel(provider: SettingProvider): string;
  getClaudeDailyUsageMap(
    timeZone: string,
  ): ReturnType<typeof ClaudeDataLoader.getDailyUsageMap>;
  buildShareCardSvgFor(
    range: string,
    scope: string,
    sections: Partial<ShareSections>,
    opts?: { avatarDataUri?: string; username?: string; fullNumbers?: boolean; theme?: ShareCardTheme },
  ): string;
  renderClaudeSessionTelemetryDetail(
    session: SessionUsage,
    dc: ReturnType<typeof import('../claudeUiCopy').claudeDiagnosticsCopyFor>,
  ): string;
  formatDateTime(date: Date, now?: Date): string;
  configuredDateTimeParts(date: Date): { dayKey: string; hm: string };
  formatRate(n: number): string;
  usageSortAttrs(d: UsageData): string;
  formatDuration(start: Date, end: Date): string;
  formatDurationMs(ms: number): string;
  renderProjectCell(name: string, fullPath: string, extraHtml?: string, titleActionHtml?: string): string;
  renderProjectTelemetryLine(costState?: ClaudeSessionCostState): string;
  projectPathLine(fullPath: string, indent?: number): string;
  projectMatrixCoverageLabel(
    coverage: ProjectUsageMatrixSnapshot['coverage'],
    copy: ProjectMatrixUiCopy,
  ): string;
  projectChartHandle(provider: string, key: string): string;
  projectChartProjection(
    snapshot: ProjectUsageMatrixSnapshot,
    range: 30 | 90,
    scale?: ProjectChartScale,
  ): ReturnType<typeof projectChartProjection>;
  renderProjectMatrixHeatmap(
    snapshot: ProjectUsageMatrixSnapshot,
    range: 30 | 90,
    copy: ProjectMatrixUiCopy,
    scale?: ProjectChartScale,
  ): string;
  renderProjectMatrixTrend(
    snapshot: ProjectUsageMatrixSnapshot,
    range: 30 | 90,
    copy: ProjectMatrixUiCopy,
    scale?: ProjectChartScale,
  ): string;
  renderProjectUsageMatrix(provider: SettingProvider): string;
  renderTodayInsights(provider?: SettingProvider): string;
  getTodayAttribution(): UsageAttribution;
  cacheHitRate(d: UsageData): number | null;
  formatPercent(value: number | null): string;
  shortModelName(model: string): string;
  modelList(d: UsageData): { short: string; full: string };
  mergeUsage(a: UsageData, b?: UsageData): UsageData;
  formatAdviceSnoozeDate(value: number): string;
  renderAttributionPanel(attr: UsageAttribution): string;
  renderAttributionSection(): string;
  renderAttributionSectionData(): string;
  renderAdviceEffectivenessBody(provider: AdviceEffectivenessProvider): string;
  renderAdviceCard(): string;
  renderOptimizerCard(): string;
  renderInsights(): string;
  canMergeCacheWarmthIntoInsights(): boolean;
  renderCacheWarmth(): string;
  renderCostliestMessages(): string;
  renderUsageDiagnostics(provider: SettingProvider): string;
  adviceExperimentEnabled(): boolean;
  adviceComparison(
    state: AdviceEffectivenessProviderState,
    recommendationId: string | undefined,
  ): {
    comparablePairs: number;
    minimumComparablePairs: number;
    status: string;
    [key: string]: unknown;
  };
  getAnalysis(): {
    at: number;
    ttl: ReturnType<typeof ClaudeDataLoader.estimateCacheTtl>;
    churn: ReturnType<typeof ClaudeDataLoader.estimateCacheChurnCost>;
    byModel: ReturnType<typeof ClaudeDataLoader.cacheStatsByModel>;
    rightsizing: ReturnType<typeof ClaudeDataLoader.modelRightsizing>;
    health: ReturnType<typeof ClaudeDataLoader.sessionHealth>;
    hours: ReturnType<typeof ClaudeDataLoader.activeHours>;
    skillRoi: ReturnType<typeof ClaudeDataLoader.skillRoi>;
  };
  renderCompositionChart(
    items: { label: string; data: UsageData | CodexMetricTotals; key?: string }[],
    provider?: SettingProvider,
    drilldown?: 'month' | 'codex-hour' | 'none',
  ): string;
  renderDailyChart(
    provider?: SettingProvider,
    claudeRows?: { date: string; data: UsageData }[],
    claudeInteractiveDays?: ReadonlySet<string>,
  ): string;
  renderAllTimeChart(provider?: SettingProvider): string;
  costStackHtml(data: UsageData, barHeight: number): string;
  codexCostStackHtml(cost: EquivalentCostBreakdown, barHeight: number): string;
  codexCostHelp(cost: EquivalentCostBreakdown): string;
  codexCostLabel(cost: EquivalentCostBreakdown, processedTokens: number): string;
  renderMainCostChart(
    sortedData: Array<{
      date: string;
      data: UsageData | {
        total: CodexMetricTotals;
        apiEquivalent: EquivalentCostBreakdown;
        threads: number;
      };
    }>,
    monthly?: boolean,
    provider?: SettingProvider,
    claudeInteractiveDays?: ReadonlySet<string>,
  ): string;
  renderCodexHourlyChart(rows: CodexHourlyUsageView[]): string;
  renderHourlyChart(hourlyData: { hour: string; data: UsageData }[]): string;
  getShortDate(dateString: string, monthly?: boolean): string;
  formatDate(dateString: string, monthly?: boolean): string;
  antigravityAsCodexTotals(totals: AntigravityMetricTotals): CodexMetricTotals;
  antigravityCostHelp(cost: EquivalentCostBreakdown): string;
  antigravityCostLabel(cost: EquivalentCostBreakdown, processedTokens: number): string;
  antigravityProgressText(progress: AntigravityIndexProgress): string;
  renderAntigravityEmptyState(): string;
  renderAntigravityScopeSummary(scope: AntigravityScopeView): string;
  renderAntigravityHourlyChart(rows: AntigravityHourlyUsageView[]): string;
  renderAntigravityHourlyBreakdown(
    rows: AntigravityHourlyUsageView[],
    partial: boolean,
    day?: string,
  ): string;
  renderAntigravityTodayData(): string;
  renderAntigravityDailyTable(
    rows: AntigravityDailyUsageView[],
    hourlyByDay: Record<string, AntigravityHourlyUsageView[]>,
    detailIdPrefix: 'codex-hourly-detail-' | 'codex-alltime-hourly-detail-',
    partial: boolean,
  ): string;
  renderAntigravityMonthData(selectedRange?: boolean): string;
  renderAntigravityMonthDailyDetail(
    month: string,
    rows: AntigravityDailyUsageView[],
    hourlyByDay?: Record<string, AntigravityHourlyUsageView[]>,
  ): string;
  renderAntigravityAllTimeData(): string;
  renderAntigravitySessionData(): string;
  renderAntigravityProjectData(): string;
  [key: string]: any;
}
