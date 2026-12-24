import { AnnualSession, type AnnualContext } from './annualReview/session';
import { decodeValidatedPngBase64 } from './annualReview/export';
import { projectChartProjection, ProjectChartScale } from './projectChartProjection';
import * as vscode from 'vscode';
import { ClaudeDataLoader } from './dataLoader';
import type { ClaudeUsageRecord } from './types';
import {achievementHistoryDates,achievementHistoryCatalogSignature,antigravityAchievementHistoryEvidence,
  antigravityAchievementSessionHistory,claudeAchievementHistoryEvidence,
  claudeAchievementSessionHistory,type AchievementHistoryDate} from './achievementHistoryDates';
import type { ClaudeAchievementUsageDelta } from './claudeIncrementalIndex';
import { I18n, achievementCopyFor } from './i18n';
import {type QuotaPaceAdapterSnapshot} from './quotaPaceAdapters';
import {API_ACHIEVEMENT_DEFINITIONS,isAchievementMoneyId,type AchievementMoneyFacts,type AchievementMoneyId} from './achievementMoneyCatalog';
import {cumulativeCrossings} from './achievementMoneyOrigin';
import {antigravityAchievementMoneyScopes,type AchievementMoneyScopes} from './achievementMoneyScopes';
import { achievementRuleVersion, isRollingSevenDayAchievement } from './achievementRuleVersions';
import {antigravityAchievementFamily, type AntigravityModelFamily} from './achievementModels';
import {
  ACHIEVEMENT_DEFINITIONS,
  ACHIEVEMENT_SERIES,
  CALIBRATED_ACHIEVEMENT_IDS,
  migrateCalibratedAchievementGrants,
  achievementActiveDayKeys,
  AchievementGroup,
  AchievementId,
  AchievementResult,
  ClaudeSessionAchievementEvidence,
  CodexAchievementSignals,
  claudeAchievementFamily,
  codexModelFamily,
  evaluateAchievements,
  fableAchievementSignals,
  longestActiveDayStreak,
  notifiableAchievementIds,
  newlyUnlockedPluginAchievements,
} from './achievements';
import { achievementCalendarSignals, antigravityAchievementDayEvidence, claudeAchievementDayEvidence, AchievementDayEvidence,
  CalendarPeakEvidence, calendarPeakContext, parseCalendarPeakEvidence,
  readCalendarPeakEvidence, updateCalendarPeakEvidence } from './achievementCalendar';
import { getPricingBackend, getPricingLastFetched, getPricingRevision } from './pricing';
import {
  SETTINGS,
  SettingsStore,
  SettingProvider,
  SettingView,
} from './settings';
import { buildResumeCommand, isUsableCwd, isValidSessionId, isUnderDir } from './sessionResume';
import {
  buildApiHeatmapArtifact,
  normalizeApiHeatmapConfig,
  type ApiHeatmapArtifact,
  type ApiHeatmapConfig,
  type ApiHeatmapOptions,
} from './apiHeatmap';
import { buildApiHeatmapDaily } from './apiHeatmapDaily';
import {
  CombinedHeatmapRange,
  normalizeCombinedHeatmapRange,
  sanitizeCombinedHeatmapTitle,
} from './combinedHeatmap';
import {
  normalizeCombinedHeatmapAccent,
  normalizeCombinedHeatmapIntensityMode,
  normalizeCombinedHeatmapPalette,
} from './combinedHeatmapSvg';
import { DEFAULT_SECTIONS, ShareSections, buildShareCardData, shareCardFilename } from './shareCard';
import { renderShareCardSvg, ShareCardTheme } from './shareCardSvg';
import { AchievementSharePreview, highestEarnedAchievements, renderAchievementShareSvg, selectShareAchievements } from './achievementShare';
import { achievementTitleWithoutRank } from './achievementTitles';
import { ACHIEVEMENT_IMAGE_FILES } from './achievementIcons';
import { ACHIEVEMENT_GALLERY, achievementGalleryKey, achievementStatisticsDestination } from './achievementGallery';
import { AchievementOverviewSelection, AchievementUnreadBatch, selectUnreadAchievementBatch } from './achievementOverview';
import { achievementEvidenceDomain, AchievementEvidenceDomain, AchievementEvidenceState, AchievementEvidenceStates,
  AchievementNoticeBaseline, copyClaudeUsageDelta, codexTailAchievementCrossings, claudeTailAchievementCrossings } from './achievementEvidence';
import { CodexAchievementUsageWindow, CodexAchievementUsageDelta, copyCodexUsageWindow,
  copyCodexUsageDelta } from './providers/codex/codexAchievementOrigin';
import { ACHIEVEMENT_RECORD_FILE, AchievementAuxiliaryProof, AchievementRecordRepository, AchievementRecordStore } from './achievementRecordStore';
import {
  AchievementActivity,
  AchievementFeature,
  emptyAchievementActivity,
  isAchievementSettingKey,
  migrateAchievementActivityV1,
  parseAchievementActivity,
  recordAchievementFeature,
  recordAchievementSettingChange,
} from './achievementActivity';
import {
  collectAntigravityOutputHours,
  collectClaudeOutputHours,
  collectCodexOutputHours,
  HourEvidence,
  longestOutputHourStreak,
  nightOutputPeak,
  parseHourEvidence,
  updateHourEvidence,
} from './achievementHours';
import {
  SharingCommandIntentLedger,
} from './sharingCommandIntent';
import { parseConversation, readConversationTail, type ParsedConversation } from './conversationLog';
import { isSessionSort, sanitizeSessionDrilldown } from './sessionDrilldown';
import { renderConversationViewer } from './conversationViewerHtml';
import { claudeDiagnosticsCopyFor } from './claudeUiCopy';
import type { ClaudeCredentialStatus } from './claudeApiClient';
import type { ClaudeFiveHourBurnEstimate } from './claudeQuotaBurn';
import {
  normalizeQuotaWindows,
} from './quotaWindows';
import {
  claudeWeeklyEquivalentUsage,
  equivalentCostBreakdownFromProviderTokens,
  EquivalentCostBreakdown,
  summarizeEquivalentCostBreakdowns,
  WeeklyQuotaObservation,
  WeeklyValuePoint,
} from './weeklyValue';
import {
  defaultDashboardProvider,
} from './codexView';
import {
  CodexScopedInsights,
  emptyCodexScopedInsights,
} from './providers/codex/codexInsights';
import {
  CodexDailyUsageView,
  CodexMetricTotals,
  CodexHourlyUsageView,
  CodexUsageScopeView,
  CodexUsageView,
} from './providers/codex/codexUsage';
import {
  AntigravityDailyUsageView,
  AntigravityHourlyUsageView,
  AntigravityMetricTotals,
  AntigravityProviderSnapshot,
  AntigravityScopeView,
  AntigravityUsageView,
  buildAntigravityMonthDailyView,
} from './providers/antigravity/antigravityUsage';
import { AntigravityIndexProgress, AntigravityIndexV1 } from './providers/antigravity/antigravityIndex';
import {
  ProjectUsageMatrixSnapshot,
} from './projectUsageMatrix';
import * as os from 'os';
import * as path from 'path';
import { createHash, randomBytes } from 'crypto';
import {
  AdviceEffectivenessProvider,
  AdviceEffectivenessProviderState,
  AdviceEffectivenessProviderStates,
  PreparedAdviceSnapshot,
  prepareAdviceSnapshot,
} from './adviceEffectiveness/integration';
import type { PreparedAiInvocation } from './adviceEffectiveness/preparedRequest';
import { previewAiInvocation } from './adviceEffectiveness/preparedRequest';
import type {
  StructuredAdviceRequestResult,
} from './adviceEffectiveness/remoteAdvice';
import type { StructuredAdviceReferences } from './adviceEffectiveness/structuredOutput';
import { createAdviceContract } from './adviceEffectiveness/contract';
import type { PreparedOptimizerResult } from './optimizerRequest';
import {
  AdviceLocalState,
  AdviceLocalStateStorage,
  StoredComparablePair,
  appendAdviceComparisonResult,
  appendStoredComparablePair,
  createClearedAdviceLocalState,
  createClosedAdviceLocalState,
  loadAndMigrateAdviceLocalState,
  adviceRecommendationSnoozedUntil,
  ADVICE_SNOOZE_DURATION_MS,
  ADVICE_LOCAL_STATE_KEY,
  resumeAdviceRecommendation,
  saveAdviceLocalState,
  snoozeAdviceRecommendation,
  upsertAdviceLocalFeedback,
} from './adviceEffectiveness/versionedPersistence';
import {
  CODEX_COMPARISON_MEASUREMENT_PROFILE_VERSION,
  CODEX_LOCAL_RECOMMENDATION_VERSION,
  CodexComparableTaskProjection,
  buildAppliedComparablePairs,
  isComparableCodexRecommendationId,
} from './adviceEffectiveness/comparisonProduction';
import { buildAdviceComparisonResultEnvelope } from './adviceEffectiveness/comparisonResult';
import {
  AttributionScope,
  BranchUsage,
  ClaudeSessionCostState,
  CostlyMessage,
  ClaudeApiUsageResponse,
  ContentAnalysis,
  ProjectGroup,
  SessionData,
  SessionUsage,
  UsageAttribution,
  UsageData,
  WorkflowUsage,
} from './types';
import {
  dayKeyInZone,
  resolveTimeZone,
} from './dateKeys';
import {
  LocalDataAction,
  LocalDataActionResult,
  LocalDataClientAction,
  LocalDataClientSummary,
  LocalDataInventory,
  approximateJsonBytes,
  finiteTimestampRange,
  isLocalDataAction,
} from './localDataControls';

import { isWorkspaceTab, resolveDashboardRoute, type WorkspaceTab } from './dashboardNavigation';
import { normalizeGlobalTimeRange, resolveGlobalTimeRange, type GlobalTimeRange } from './globalTimeRange';
import { projectClaudeRange, projectCodexRange, projectAntigravityRange, projectComparison, type RangeSection } from './timeRangeProjection';
import { buildUsageExport, type UsageExportDataset, type UsageExportFormat } from './usageExport';
import { MAX_SETTINGS_IMPORT_BYTES } from './settingsPortability';
import { constants as fsConstants } from 'node:fs';
import { open, writeFile } from 'node:fs/promises';
import { isDeepStrictEqual } from 'node:util';
import * as htmlShell from './webview/htmlShell';
import {
  buildWebviewLocalResourceRoots,
  canShowCompare as canShowCompareProviders,
  computeDashboardLivePatch,
  isDashboardTabAllowed as isDashboardTabAllowedForProvider,
  normalizeCurrentProvider as normalizeDashboardProvider,
  readInlineFallbackAssets,
  renewBootstrapDocumentId,
} from './webview/routing';
import {
  ClaudeAchievementSnapshot,
  CodexRenderProgress,
  DashboardLivePatch,
  OPTIMIZER_FEEDBACK_RECOMMENDATION_ID,
  PendingDashboardLivePatch,
  ProjectMatrixUiCopy,
  SharingTemplate,
  WebviewBudgetSummary,
  WebviewHost,
  WebviewUiStateMirror,
  claudeHourlyDisplayDto,
  shareCardConfig,
} from './webview/types';
import { combinedHeatmapUiCopy } from './webview/sharingCopy';
import * as achievementsPanel from './webview/panels/achievementsPanel';
import * as antigravityPanels from './webview/panels/antigravityPanels';
import * as chartsPanel from './webview/panels/charts';
import * as comparePanel from './webview/panels/comparePanel';
import * as insightsPanel from './webview/panels/insightsPanel';
import * as overviewPanel from './webview/panels/overviewPanel';
import * as sessionsPanel from './webview/panels/sessionsPanel';
import * as settingsPanel from './webview/panels/settingsPanel';
import { buildProjectHistory, projectHistorySteps } from './projectHistory';
import { projectCatalog, projectHandle, sanitizeHistoryState, type HistoryState } from './projectHistory/catalog';
import { projectHistorySource } from './providers/codex/codexUsage';
import { renderHistoryPicker, renderProjectHistory } from './webview/panels/projectHistoryPanel';
import * as workspacesPanel from './webview/panels/workspacesPanel';

export type { ClaudeAchievementSnapshot, SharingTemplate } from './webview/types';

export class UsageWebviewProvider {
  private panel: vscode.WebviewPanel | undefined;
  private webviewClientReady = false;
  private annualReview?: AnnualSession;
  private annualClientReady = false;
  private pendingAnnualClose?: string;
  private readonly revokedAnnualSources = new Set<SettingProvider>();
  private annualAntigravityPending = false;
  private dashboardDocumentId = randomBytes(24).toString('hex');
  private achievementUnreadPacket?: { id: string; documentId: string; generation: number;
    provider: 'claude' | 'codex' | 'antigravity' | 'compare'; batch: AchievementUnreadBatch };
  private dashboardLivePatchRevision = 0;
  private pendingDashboardLivePatch: PendingDashboardLivePatch | undefined;
  private scheduledDashboardLivePatch: PendingDashboardLivePatch | undefined;
  private dashboardLivePatchSendScheduled = false;
  private lastShellStructureKey: string | undefined;
  private lastComparePatchKey: string | undefined;
  private lastCompareUsageHtml: string | undefined;
  private lastCompareMetaKey: string | undefined;
  private lastClaudeSharingSignature: string | undefined;
  private lastCodexSharingSignature: string | undefined;
  private lastAntigravitySharingSignature: string | undefined;
  private readonly deliveredPanelPatchKeys = new Map<string, string>();
  private hydratedTabs = new Set<string>();
  private pendingUpdateWhileHidden = false;
  private uiStateMirror: WebviewUiStateMirror | undefined;
  private budgetSpendSummary: WebviewBudgetSummary | undefined;
  requestedActiveTab: string | undefined;
  compareSnapshotRenderKey: string | undefined;
  compareSnapshotUpdatedAt = 0;
  private currentSessionData: SessionData | null = null;
  private todayData: UsageData | null = null;
  private rolling30DayData: UsageData | null = null;
  private allTimeData: UsageData | null = null;
  private dailyDataForRolling30Days: { date: string; data: UsageData }[] = [];
  private dailyDataForAllTime: { date: string; data: UsageData }[] = [];
  private dailyDataForEveryDay: { date: string; data: UsageData }[] = [];
  private hourlyDataForToday: { hour: string; data: UsageData }[] = [];
  private hourlyDataForRolling30DaysByDay: Record<
    string,
    { hour: string; data: UsageData }[]
  > = {};
  private isLoading: boolean = false;
  private error: string | null = null;
  private dataDirectory: string | null = null;
  private currentTab: string = 'overview';
  private globalTimeRange: GlobalTimeRange = 'today';
  private workspaceTab: WorkspaceTab = 'projects';
  private projectChartSelection: Partial<Record<SettingProvider, string[]>> = {};
  private projectHistoryScope = randomBytes(24).toString('hex');
  private projectHistoryState?: HistoryState;
  private historyRequest = 0;
  private historyCache?: {
    refs: unknown[]; catalog: ReturnType<typeof projectCatalog>;
    key?: string; history?: ReturnType<typeof buildProjectHistory>;
  };
  private projectChartHandles?: Map<string, string>;
  projectChartCache?: WeakMap<ProjectUsageMatrixSnapshot, Map<string, ReturnType<typeof projectChartProjection>>>;
  private projectChartHandleScopes?: Partial<Record<SettingProvider,string>>;
  private projectChartEpochs: Partial<Record<SettingProvider,string>> = {};
  private currentProvider: 'claude' | 'codex' | 'antigravity' | 'compare' = 'claude';
  private sharingTemplate: SharingTemplate = 'combinedHeatmap';
  private sharingWorkspaceRequested = false;
  private readonly sharingCommandIntents = new SharingCommandIntentLedger();
  private codexView: CodexUsageView | null = null;
  private antigravityView: AntigravityUsageView | null = null;
  private antigravitySnapshot: AntigravityProviderSnapshot | null = null;
  private antigravityLoading = false;
  private antigravityProgress: AntigravityIndexProgress | null = null;
  private antigravityWeeklyQuotaHistory: WeeklyQuotaObservation[] = [];
  private codexAchievementSignals: CodexAchievementSignals = {
    modelCount: 0, efforts: [], familyRootCounts: { astra: 0, sol: 0, luna: 0 },
  };
  private achievementGrants = new Set<AchievementId>();
  private achievementLegacyRuleGrants: AchievementId[] = [];
  private pendingAchievementGrants = new Set<AchievementId>();
  private achievementPersistenceEpoch = 0;
  private usageAchievementEvidenceEpoch = 0;
  private achievementNoticePreferenceEpoch = 0;
  private codexUsageObservationEpoch = 0;
  private claudeUsageObservationEpoch = 0;
  private acceptedClaudeAchievement?: ClaudeAchievementSnapshot;
  private claudeAchievementObservedThrough?: number;
  private claudeAchievementObservation?: {
    handle: { readonly window?: { readonly after: number; readonly through: number } };
    before: AchievementResult[]; generation?: number; sequence?: number;
    beforeMoney?: AchievementMoneyScopes;
    through: number; timeZone: string; guard: () => boolean;
  };
  // References to accepted materialized inputs, not another index or paused UI.
  private acceptedCodexAchievement?: { view: CodexUsageView; signals: CodexAchievementSignals };
  private codexAchievementObservedThrough?: number;
  private codexAchievementObservation?: {
    handle: { readonly window?: CodexAchievementUsageWindow };
    before: AchievementResult[]; generation?: number; sequence?: number;
    beforeMoney?: AchievementMoneyScopes;
    through: number; timeZone: string; guard: () => boolean;
  };
  private usageAchievementReceipts = new Map<AchievementId, {
    ids: AchievementId[]; generation: number; sequence: number;
    recordedDay: string; timeZone: string; guard: () => boolean;
    referencePricebooks?: Partial<Record<AchievementMoneyId,string>>;
  }>();
  private queuedUsageAchievementIds = new Set<AchievementId>();
  private revokedAchievementEvidence = new Set<SettingProvider>();
  private readonly achievementNoticeBaseline = new AchievementNoticeBaseline();
  private achievementEvidenceStates?: AchievementEvidenceStates;
  // Display-only positive proofs from independently validated provider calendars.
  // Keep the combined notice latch closed until the complete domain recovers.
  private achievementCalendarLowerBounds = new Set<AchievementId>();
  achievementHistoryAnnotations:Readonly<Partial<Record<AchievementId,AchievementHistoryDate>>> = {};
  private achievementHistoryCache?: {claude:AchievementDayEvidence;codex:CodexAchievementSignals['historyDayEvidence'];
    antigravity:AntigravityIndexV1 | undefined;
    days:UsageWebviewProvider['dailyDataForEveryDay'];sessions?:ReturnType<typeof claudeAchievementSessionHistory>;
    zone:string;day:string;enabled:string;catalog:string;backend:string};
  private calibratedSessionHistory?: WeakMap<ClaudeUsageRecord[],{zone:string;days:ReturnType<typeof claudeAchievementSessionHistory>}>;
  private achievementCalibrationPending=false;
  private achievementCalibrationFailed=false;
  private achievementCalibrationCommitting=false;
  private achievementCalibrationGuard?:()=>boolean;
  private achievementCalibrationCompleted=false;
  private achievementCalibrationPartial=false;
  achievementOverviewSelection?: AchievementOverviewSelection;
  achievementOverviewProvider?: 'claude' | 'codex' | 'antigravity' | 'compare';
  achievementOverviewPinsSignature?: string;
  private clearingAchievements = false;
  private achievementWrite: Promise<unknown> = Promise.resolve();
  private achievementRecordRepository?: AchievementRecordRepository;
  private achievementRecordState?: AchievementRecordStore;
  private achievementRecordLoading = false;
  private achievementRecordLoadFailed = false;
  // 29 safe setting keys + four feature enums; repeated bootstrap clicks coalesce.
  private pendingAchievementRecordActions = new Map<string, () => void>();
  private achievementActivity: AchievementActivity = emptyAchievementActivity();
  private pendingAchievementActivity?: AchievementActivity;
  private achievementActivityWrite: Promise<unknown> = Promise.resolve();
  private achievementHourEvidence: HourEvidence = { schemaVersion: 3, maxStreak: 0 };
  private achievementHourWrite: Promise<unknown> = Promise.resolve();
  private achievementHourCache?: {
    records: ClaudeUsageRecord[];
    codex: CodexUsageView | null;
    antigravityIndex: AntigravityIndexV1 | undefined;
    timeZone: string;
    asOfUtcHour: number;
    streak: number;
    nightPeak: boolean;
  };
  private achievementFableCache?: {
    allTimeData: UsageData | null;
    days: { date: string; data: UsageData }[];
    sessions: SessionUsage[];
    evidence?: ClaudeSessionAchievementEvidence;
    value: ReturnType<typeof fableAchievementSignals>;
  };
  private achievementCalendarTimeZone?: string;
  private achievementCalendarPeak?: CalendarPeakEvidence;
  private achievementCalendarWrite: Promise<unknown> = Promise.resolve();
  private achievementAntigravityTotalsCache?: {
    index: AntigravityIndexV1;
    tokens: number;
    outputTokens: number;
    cachedInputTokens: number;
    outputSessions: number;
    subagentCalls: number;
    familyTokens: Record<AntigravityModelFamily, number>;
    familyOutputTokens: Record<AntigravityModelFamily, number>;
  };
  private achievementAntigravityMoneyCache?: {
    index: AntigravityIndexV1;
    timeZone: string;
    asOfDay: string;
    value: ReturnType<typeof antigravityAchievementMoneyScopes>;
  };
  private achievementCalendarCache?: {
    days: { date: string; data: UsageData }[];
    codexEvidence: CodexAchievementSignals['dayEvidence'];
    antigravityIndex: AntigravityIndexV1 | undefined;
    antigravityUsageComplete: boolean;
    timeZone: string;
    asOfDay: string;
    claudeComplete: boolean;
    codexComplete: boolean;
    codexDatesUsable: boolean;
    currentCodexPeriods: boolean;
    antigravityComplete: boolean;
    claudeEnabled: boolean;
    codexEnabled: boolean;
    antigravityEnabled: boolean;
    claudeProof: AchievementDayEvidence;
    codexProof: AchievementDayEvidence;
    antigravityProof: AchievementDayEvidence;
    value: ReturnType<typeof achievementCalendarSignals>;
  };
  private pendingAchievementNotice = new Set<AchievementId>();
  // At most six public plugin-rule IDs; saved-action provenance, not an event log.
  private observedPluginAchievementIds = new Set<AchievementId>();
  private silentAchievementRechecks = new Set<AchievementId>();
  private lastAchievementNoticeAt = 0;
  private achievementWindowFocused = false;
  private achievementNoticeWrite: Promise<unknown> = Promise.resolve();
  private achievementNoticeInFlight?: { id: string; generation: number; sequence: number; ids: AchievementId[] };
  private achievementShareSelection: AchievementId[] | undefined;
  private readonly acceptedAchievementPreview = new AchievementSharePreview();
  private achievementExportPending = false;
  private codexInsights: CodexScopedInsights = emptyCodexScopedInsights();
  private providerAvailability = {
    claude: false,
    codex: false,
    codexData: false,
    antigravity: false,
    antigravityData: false,
  };
  private codexLoading = false;
  private codexProgress: CodexRenderProgress | null = null;
  private providerSelectionInitialized = false;
  configuredDateTimeFormatter?: {
    configuredTimeZone: string;
    formatter: Intl.DateTimeFormat;
  };
  private allRecords: any[] = [];
  private sessionBreakdown: SessionUsage[] = [];
  private achievementSessionEvidence?: ClaudeSessionAchievementEvidence;
  private claudeAchievementMoney?: AchievementMoneyScopes;
  private achievementMoneyFacts: AchievementMoneyFacts = {};
  private projectBreakdown: ProjectGroup[] = [];
  private claudeProjectUsageMatrix: ProjectUsageMatrixSnapshot | null = null;
  private contentAnalysis: ContentAnalysis | null = null;
  private branchBreakdown: BranchUsage[] = [];
  private workflowBreakdown: WorkflowUsage[] = [];
  private costliestMessages: CostlyMessage[] = [];
  private analysisCache?: {
    at: number;
    records: readonly unknown[];
    timeZone: string;
    pricingRevision: number;
    ttl: ReturnType<typeof ClaudeDataLoader.estimateCacheTtl>;
    churn: ReturnType<typeof ClaudeDataLoader.estimateCacheChurnCost>;
    byModel: ReturnType<typeof ClaudeDataLoader.cacheStatsByModel>;
    rightsizing: ReturnType<typeof ClaudeDataLoader.modelRightsizing>;
    health: ReturnType<typeof ClaudeDataLoader.sessionHealth>;
    hours: ReturnType<typeof ClaudeDataLoader.activeHours>;
    skillRoi: ReturnType<typeof ClaudeDataLoader.skillRoi>;
  };
  // One reusable conversation-viewer panel: each "view" click re-reads the file
  // and refreshes this panel rather than piling up new tabs.
  private conversationPanel?: vscode.WebviewPanel;
  // Reuse expensive local previews only while their data and display context
  // remain unchanged. Config is retained independently from a generated SVG.
  private shareCardPreviewCache?: {
    records: any[]; day: string; timeZone: string; locale: string; themeKind?: number; svg: string;
    configKey: string; previewId: string; currency: string;
  };
  // One entry per provider/tab: never a history of HTML snapshots. All data
  // references and display/time context must agree before reusing a panel.
  private readonly dataPanelCache = new Map<string, { refs: unknown[]; displayKey: string; html: string }>();
  // Attribution is day-sensitive, not minute-sensitive like Today's countdowns.
  // Retain one numeric result, while labels and quota presentation remain live.
  todayAttributionCache?: {
    records: any[]; analysis: ContentAnalysis | null; day: string; timeZone: string;
    pricing: unknown; backend: string; attribution: UsageAttribution;
  };
  weeklyUsageCache?: { records: any[]; pricing: unknown; backend: string; usage: ReturnType<typeof claudeWeeklyEquivalentUsage> };
  private readonly refreshStates: Partial<Record<SettingProvider, { failed: boolean; lastSuccessfulAt?: number }>> = {};
  claudeHeatmapPreviewCache?: {
    dailyRows: { date: string; data: UsageData }[];
    day: string;
    timeZone: string;
    locale: string;
    svg: string;
  };
  private apiHeatmapRevision = 0;
  private apiHeatmapRequestSequence = 0;
  private apiHeatmapExportPending = false;
  private apiHeatmapPricingPending = false;
  private acceptedApiHeatmapPreview?: {
    id: string; documentId: string;
    sources: readonly unknown[];
    artifact: ApiHeatmapArtifact & { title: string; range: CombinedHeatmapRange; endDateISO: string; hasData: boolean };
  };
  private claudeDailyUsageCache?: {
    dailyRows: { date: string; data: UsageData }[];
    timeZone: string;
    daily: ReturnType<typeof ClaudeDataLoader.getDailyUsageMap>;
  };
  private lastShareCardConfig?: {
    range: string;
    scope: string;
    sections: Record<string, boolean>;
    fullNumbers: boolean;
    theme: string;
  };
  private readonly localDataClientActionRequests = new Map<
    string,
    { resolve: (ok: boolean) => void; timeout: NodeJS.Timeout; resetsUiState: boolean }
  >();
  // Real quota utilisation (pushed asynchronously) for the workflow quota
  // guard banner; dismissal lasts for the lifetime of this window.
  private usageLimits: ClaudeApiUsageResponse | null = null;
  private claudeFiveHourBurn: ClaudeFiveHourBurnEstimate | null = null;
  private claudeCredentialStatus: ClaudeCredentialStatus | null = null;
  private claudeQuotaPaceSnapshot: QuotaPaceAdapterSnapshot | null = null;
  private lastWeeklyQuotaPaceHtml: string | undefined;
  private claudeWeeklyQuotaHistory: WeeklyQuotaObservation[] = [];
  quotaWarnDismissed: boolean = false;
  // Extension-host hooks make the optimizer use the same prepare -> preview ->
  // explicit send boundary as advice, without exposing keys to the webview.
  public onPrepareOptimizerInvocation?: (
    draft: string,
    options: { resolve: boolean; distil: boolean; aesthetic: boolean },
    sourceRevision: string,
    consentGeneration: number,
  ) => Promise<{ prepared?: PreparedAiInvocation; error?: string }>;
  public onSendOptimizerInvocation?: (
    prepared: PreparedAiInvocation,
    expectedSourceRevision: string,
    expectedConsentGeneration: number,
  ) => Promise<PreparedOptimizerResult>;
  /** Extension-host hooks keep API configuration and keys out of the webview. */
  public onPrepareAdviceInvocation?: (
    snapshot: PreparedAdviceSnapshot,
    sourceRevision: string,
    consentGeneration: number,
  ) => PreparedAiInvocation;
  public onSendAdviceInvocation?: (
    prepared: PreparedAiInvocation,
    references: StructuredAdviceReferences,
    expectedSourceRevision: string,
    expectedConsentGeneration: number,
  ) => Promise<StructuredAdviceRequestResult>;
  public onAiSurfaceClosed?: () => void;
  public onAdviceDataCleared?: () => Promise<void>;
  public onAdviceConsentWithdrawn?: () => Promise<void>;
  public onRequestLocalDataInventory?: (
    client: LocalDataClientSummary,
  ) => Promise<LocalDataInventory>;
  public onRunLocalDataAction?: (
    action: LocalDataAction,
    quotaScopeToken?: string,
  ) => Promise<LocalDataActionResult>;
  public onExportClaudeHeatmap?: () => void | Promise<void>;
  public onPublishClaudeHeatmap?: () => void | Promise<void>;
  public onLocalDataClientReady?: () => void;
  // Shared settings store + a callback to let extension.ts re-apply config when
  // the user edits a setting in the dashboard's ⚙ Settings tab. Both are set by
  // extension.ts right after construction.
  public settings?: SettingsStore;
  public onSettingsChanged?: (key?: string) => void;
  // Last Usage Optimizer interaction (draft + lens choices + result). Persisted
  // here so an auto-refresh re-render of the webview doesn't wipe a result the
  // user is still reading — renderOptimizerCard restores it from this.
  private optimizerState: {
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
    /** Random opaque run ID; never derived from the draft or model output. */
    adviceId?: string;
  } | null = null;
  private preparedOptimizerRequests = new Map<
    string,
    {
      prepared: PreparedAiInvocation;
      draft: string;
      sourceRevision: string;
      consentGeneration: number;
    }
  >();
  private optimizerConsentGeneration = 0;
  /**
   * Experimental v2.3.1 state. Raw prompt samples never enter rendered HTML:
   * they stay in the provider state until one explicit sealed-snapshot request.
   */
  private adviceEffectivenessStates: AdviceEffectivenessProviderStates = {};
  private preparedAdviceSnapshots = new Map<
    string,
    {
      provider: AdviceEffectivenessProvider;
      snapshot: PreparedAdviceSnapshot;
      invocation: PreparedAiInvocation;
      sourceRevision: string;
      consentGeneration: number;
      references: StructuredAdviceReferences;
    }
  >();
  private adviceConsentGeneration = 0;
  private adviceConsentWritesPending = 0;
  private adviceLocalState: AdviceLocalState = createClosedAdviceLocalState();
  private adviceLocalStateStatus: 'loading' | 'ready' | 'degraded' = 'loading';
  private adviceLocalStateGeneration = 0;
  private adviceLocalStateWrite: Promise<void> = Promise.resolve();
  private adviceComparisonProductionRevision = '';

  constructor(private context: vscode.ExtensionContext, private readonly codexFolderKey?: (folder: string) => string) {
    // Real hosts always supply globalStorageUri. Pathless unit fixtures keep
    // their legacy Memento test seam; a real filesystem failure never falls back.
    if (typeof context.globalStorageUri?.fsPath === 'string') {
      this.achievementRecordRepository = new AchievementRecordRepository(
        path.join(context.globalStorageUri.fsPath, ACHIEVEMENT_RECORD_FILE));
    }
    const allowed = new Set<string>(ACHIEVEMENT_DEFINITIONS.map((entry) => entry.id));
    const stored = context.globalState?.get<unknown>('ccu.achievements.grants.v5');
    const oldSource = Array.isArray(stored) ? stored : context.globalState?.get<unknown>('ccu.achievements.grants.v4')
      ?? context.globalState?.get<unknown>('ccu.achievements.grants.v3');
    const legacyRuleRecordInput = Array.isArray(oldSource) ? oldSource.filter((id): id is AchievementId =>
      typeof id === 'string' && allowed.has(id) && achievementRuleVersion(id) === 2) : [];
    if (Array.isArray(stored)) {
      this.achievementGrants = new Set(stored.filter((id): id is AchievementId =>
        typeof id === 'string' && allowed.has(id),
      ));
    } else {
      const v4 = context.globalState?.get<unknown>('ccu.achievements.grants.v4');
      const previous = Array.isArray(v4) ? v4
        : context.globalState?.get<unknown>('ccu.achievements.grants.v3');
      if (Array.isArray(previous)) {
        // Earlier candidates could retain structural awards from conflicting
        // Codex session copies or hourly maxima without a complete UTC proof.
        // Re-evaluate only source-sensitive awards; unrelated earned IDs stay.
        const recheck = new Set<AchievementId>([
          'active-day-streak', 'active-day-streak-silver', 'active-day-streak-gold',
          'active-days-bronze', 'active-days-silver', 'active-days-gold',
          'streak-machine', 'model-rainbow', 'night-output-peak',
          'output-hours-bronze', 'output-hours-silver', 'output-hours-gold',
          'weekly-volume-bronze', 'weekly-volume-silver', 'weekly-volume-gold',
          ...(Array.isArray(v4) ? [] : ['safe-feature-explorer'] as AchievementId[]),
          ...ACHIEVEMENT_DEFINITIONS.filter((entry) => entry.group === 'codex').map((entry) => entry.id),
        ]);
        this.achievementGrants = new Set(previous.filter((id): id is AchievementId =>
          typeof id === 'string' && allowed.has(id) && !recheck.has(id as AchievementId),
        ));
        const migrated = [...this.achievementGrants].sort();
        this.achievementWrite = Promise.resolve().then(async () => {
          await context.globalState.update('ccu.achievements.grants.v5', migrated);
          await context.globalState.update('ccu.achievements.grants.v4', undefined);
          await context.globalState.update('ccu.achievements.grants.v3', undefined);
        }).catch(() => undefined);
      }
    }
    if (context.globalState && context.globalState.get<boolean>('ccu.achievements.structuralAudit.v1') !== true) {
      // Earlier local candidates could grant Codex structure awards before
      // identity reconciliation completed. Re-evaluate those once, preserving
      // unrelated Claude and local-action awards.
      this.achievementGrants = new Set([...this.achievementGrants].filter((id) => {
        const definition = ACHIEVEMENT_DEFINITIONS.find((entry) => entry.id === id);
        return definition?.group !== 'codex' && !id.startsWith('model-rainbow');
      }));
      const retained = [...this.achievementGrants].sort();
      this.achievementWrite = this.achievementWrite.catch(() => undefined).then(async () => {
        await context.globalState.update('ccu.achievements.grants.v5', retained);
        await context.globalState.update('ccu.achievements.structuralAudit.v1', true);
      });
    }
    const currentActivity = context.globalState?.get<unknown>('ccu.achievements.activity.v2');
    if (context.globalState && context.globalState.get<boolean>('ccu.achievements.tokenAudit.v1') !== true) {
      // Candidate model/effort awards formerly measured root counts. Preserve
      // unrelated milestones, but require real Token proof for changed rules.
      this.achievementGrants = new Set([...this.achievementGrants].filter((id) =>
        !/^(astra-regular|sol-regular|luna-regular|effort-|model-rainbow)/.test(id)));
      const retained = [...this.achievementGrants].sort();
      this.achievementWrite = this.achievementWrite.catch(() => undefined).then(async () => {
        await context.globalState.update('ccu.achievements.grants.v5', retained);
        await context.globalState.update('ccu.achievements.tokenAudit.v1', true);
      });
    }
    if (context.globalState && context.globalState.get<boolean>('ccu.achievements.bucketAudit.v1') !== true) {
      // Earlier candidates checked model-volume buckets, but structural
      // awards could still use malformed buckets from an otherwise valid lineage.
      const recheck = new Set([
        'agent-team', 'same-root-models', 'agent-conductor', 'root-portfolio',
        'agent-participation', 'model-relay-roots',
      ].flatMap((series) => ACHIEVEMENT_SERIES[series]));
      this.achievementGrants = new Set([...this.achievementGrants].filter((id) => !recheck.has(id)));
      const retained = [...this.achievementGrants].sort();
      this.achievementWrite = this.achievementWrite.catch(() => undefined).then(async () => {
        await context.globalState.update('ccu.achievements.grants.v5', retained);
        await context.globalState.update('ccu.achievements.bucketAudit.v1', true);
      });
    }
    if (currentActivity !== undefined) {
      this.achievementActivity = parseAchievementActivity(currentActivity);
    } else {
      const previousActivity = context.globalState?.get<unknown>('ccu.achievements.activity.v1');
      if (previousActivity !== undefined) {
        this.achievementActivity = migrateAchievementActivityV1(previousActivity);
        const migrated = this.achievementActivity;
        this.achievementActivityWrite = Promise.resolve().then(async () => {
          const migrate = async () => {
            await context.globalState.update('ccu.achievements.activity.v2', migrated);
            await context.globalState.update('ccu.achievements.activity.v1', undefined);
          };
          if (this.achievementRecordRepository) await this.achievementRecordRepository.migrateLegacyActivity(migrate);
          else await migrate();
        }).catch(error => {
          if (this.achievementRecordRepository) throw error;
        });
      }
    }
    this.achievementHourEvidence = parseHourEvidence(
      context.globalState?.get<unknown>('ccu.achievements.hours.v3'),
    );
    this.achievementCalendarPeak = parseCalendarPeakEvidence(
      context.globalState?.get<unknown>('ccu.achievements.calendarPeak.v1'));
    if (context.globalState?.get<unknown>('ccu.achievements.hours.v2') !== undefined) {
      this.achievementHourWrite = Promise.resolve().then(() =>
        context.globalState.update('ccu.achievements.hours.v2', undefined)).catch(() => undefined);
    }
    if (context.globalState && context.globalState.get<boolean>('ccu.achievements.manifestAudit.v1') !== true) {
      // Cached rolling hours once bypassed the current-manifest fence. These
      // source-sensitive grants and retained maxima must be proved again once.
      const recheck = new Set<AchievementId>([
        ...ACHIEVEMENT_SERIES['output-hours'], 'night-output-peak',
      ]);
      this.achievementGrants = new Set([...this.achievementGrants].filter((id) => !recheck.has(id)));
      this.achievementHourEvidence = { schemaVersion: 3, maxStreak: 0 };
      const retained = [...this.achievementGrants].sort();
      const hourBarrier = this.achievementHourWrite;
      this.achievementWrite = this.achievementWrite.catch(() => undefined).then(async () => {
        await hourBarrier.catch(() => undefined);
        await context.globalState.update('ccu.achievements.grants.v5', retained);
        await context.globalState.update('ccu.achievements.hours.v3', { schemaVersion: 3, maxStreak: 0 });
        await context.globalState.update('ccu.achievements.manifestAudit.v1', true);
      });
      this.achievementHourWrite = this.achievementWrite;
    }
    if (context.globalState && context.globalState.get<boolean>('ccu.achievements.calendarAudit.v1') !== true) {
      // Candidate calendar awards could previously use legacy display dates.
      // Recheck only those rules; Token, hour and local-action grants survive.
      const recheck = new Set<AchievementId>([
        ...['weekly-volume', 'active-days', 'active-day-streak', 'fable-days']
          .flatMap((series) => ACHIEVEMENT_SERIES[series]), 'streak-machine',
      ]);
      this.achievementGrants = new Set([...this.achievementGrants].filter((id) => !recheck.has(id)));
      const retained = [...this.achievementGrants].sort();
      this.achievementWrite = this.achievementWrite.catch(() => undefined).then(async () => {
        await context.globalState.update('ccu.achievements.grants.v5', retained);
        await context.globalState.update('ccu.achievements.calendarAudit.v1', true);
      });
    }
    if (context.globalState && context.globalState.get<boolean>('ccu.achievements.calibrationAudit.v1') !== true) {
      // Retained volume IDs prove the former threshold, not a higher new tier.
      // Changed calendar conditions need a fresh proof; unrelated awards stay.
      const pending = context.globalState.get<unknown>('ccu.achievements.calibrationPending.v1');
      // Journal the remapped IDs before replacing grants. If completion fails
      // after grants save, replay this target rather than interpreting new IDs
      // against old thresholds a second time.
      const resumed = pending !== null && typeof pending === 'object' && !Array.isArray(pending) &&
        (pending as { schemaVersion?: unknown }).schemaVersion === 1 &&
        Array.isArray((pending as { grants?: unknown }).grants)
        ? (pending as { grants: unknown[] }).grants.filter((id): id is AchievementId =>
          typeof id === 'string' && allowed.has(id)) : undefined;
      this.achievementGrants = new Set(resumed ?? migrateCalibratedAchievementGrants([...this.achievementGrants]));
      this.silentAchievementRechecks = new Set(CALIBRATED_ACHIEVEMENT_IDS);
      const retained = [...this.achievementGrants].sort();
      this.achievementWrite = this.achievementWrite.catch(() => undefined).then(async () => {
        await context.globalState.update('ccu.achievements.calibrationPending.v1', { schemaVersion: 1, grants: retained });
        await context.globalState.update('ccu.achievements.grants.v5', retained);
        await context.globalState.update('ccu.achievements.calibrationAudit.v1', true);
        await context.globalState.update('ccu.achievements.calibrationPending.v1', undefined);
      });
    }
    // Startup may remain idle after a storage failure. Observe both terminal
    // queues without replacing their rejected promises or completing a marker.
    // Hold changed legacy identities for the canonical archive, but do not
    // paint their old qualification as a current joint-rule achievement.
    this.achievementLegacyRuleGrants = [...new Set([...legacyRuleRecordInput,
      ...[...this.achievementGrants].filter(id => achievementRuleVersion(id) === 2)])];
    this.achievementGrants = new Set([...this.achievementGrants].filter(id => achievementRuleVersion(id) !== 2));
    void this.achievementWrite.catch(() => undefined);
    void this.achievementActivityWrite.catch(() => undefined);
    void this.achievementHourWrite.catch(() => undefined);
    const storage = this.adviceStateStorage();
    if (!storage) {
      this.adviceLocalStateStatus = 'degraded';
      return;
    }
    void loadAndMigrateAdviceLocalState(storage).then((loaded) => {
      this.adviceLocalState = loaded.value;
      this.adviceLocalStateStatus = loaded.ok ? 'ready' : 'degraded';
      this.scheduleAdviceComparisonProduction();
      if (this.panel) {
        this.updateWebview();
      }
    }).catch(() => {
      this.adviceLocalState = createClosedAdviceLocalState();
      this.adviceLocalStateStatus = 'degraded';
      if (this.panel) {
        this.updateWebview();
      }
    });
  }

  /** Read a moved/core setting through the shared store, with a fallback. */
  private setting<T>(key: string, fallback: T): T {
    return this.settings ? this.settings.get<T>(key) : fallback;
  }

  private host(): WebviewHost {
    return this as unknown as WebviewHost;
  }

  escapeHtml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  private adviceStateStorage(): AdviceLocalStateStorage | undefined {
    const state = (this.context as Partial<vscode.ExtensionContext>).globalState;
    if (!state || typeof state.get !== 'function' || typeof state.update !== 'function') {
      return undefined;
    }
    return state;
  }

  private adviceExperimentEnabled(): boolean {
    return this.setting<boolean>('advice.effectiveness.enabled', false);
  }

  /**
   * Serialize every persisted advice mutation through one writer. The mutation
   * is derived from the latest committed state only when its turn starts, so a
   * delayed consent, feedback, comparison, or clear write cannot resurrect an
   * older snapshot over a newer user decision.
   */
  private enqueueAdviceLocalStateWrite(
    mutate: (current: AdviceLocalState) => AdviceLocalState | undefined,
  ): Promise<
    | { ok: true; changed: boolean; value: AdviceLocalState }
    | { ok: false }
  > {
    const operation = this.adviceLocalStateWrite.then(async () => {
      const storage = this.adviceStateStorage();
      if (!storage || this.adviceLocalStateStatus !== 'ready') {
        return { ok: false as const };
      }
      let next: AdviceLocalState | undefined;
      try {
        next = mutate(this.adviceLocalState);
      } catch {
        return { ok: false as const };
      }
      if (!next) {
        return { ok: true as const, changed: false, value: this.adviceLocalState };
      }
      const saved = await saveAdviceLocalState(storage, next);
      if (!saved.ok) {
        this.adviceLocalStateStatus = 'degraded';
        return { ok: false as const };
      }
      this.adviceLocalState = saved.value;
      return { ok: true as const, changed: true, value: saved.value };
    });
    this.adviceLocalStateWrite = operation.then(
      () => undefined,
      () => undefined,
    );
    return operation;
  }

  private adviceProviderState(value: unknown): AdviceEffectivenessProviderState | undefined {
    if (!this.adviceExperimentEnabled() || (value !== 'claude' && value !== 'codex')) {
      return undefined;
    }
    return this.adviceEffectivenessStates[value];
  }

  private postAdviceMessage(message: Record<string, unknown>): void {
    void this.panel?.webview.postMessage(message);
  }

  private clearPreparedAdviceSnapshots(provider?: AdviceEffectivenessProvider): void {
    if (!provider) {
      this.preparedAdviceSnapshots.clear();
      return;
    }
    for (const [snapshotId, value] of this.preparedAdviceSnapshots) {
      if (value.provider === provider) {
        this.preparedAdviceSnapshots.delete(snapshotId);
      }
    }
  }

  /**
   * Only the extension host can decide whether a sealed preview is still
   * authorized. The webview receives opaque IDs for the currently valid
   * previews and must discard any captured DOM content that is not listed.
   */
  private activeAdviceSnapshotIds(): Partial<Record<AdviceEffectivenessProvider, string>> {
    const active: Partial<Record<AdviceEffectivenessProvider, string>> = {};
    const ambiguous = new Set<AdviceEffectivenessProvider>();
    if (
      this.adviceLocalStateStatus !== 'ready' ||
      this.adviceConsentWritesPending > 0 ||
      this.adviceLocalState.aggregateConsent !== 'explicit'
    ) {
      return active;
    }
    for (const [snapshotId, stored] of this.preparedAdviceSnapshots) {
      const providerState = this.adviceProviderState(stored.provider);
      if (
        !providerState ||
        stored.provider !== providerState.provider ||
        stored.sourceRevision !== this.adviceSourceRevision(providerState) ||
        stored.consentGeneration !== this.adviceConsentGeneration ||
        (stored.snapshot.preview.promptSampleCount > 0 &&
          this.adviceLocalState.promptSampleConsent !== 'explicit')
      ) {
        continue;
      }
      // More than one valid snapshot for one provider violates the sealing
      // invariant. Fail closed instead of choosing one by insertion order.
      if (ambiguous.has(stored.provider)) {
        continue;
      }
      if (active[stored.provider] !== undefined) {
        delete active[stored.provider];
        ambiguous.add(stored.provider);
        continue;
      }
      active[stored.provider] = snapshotId;
    }
    return active;
  }

  /** Opaque content revision; no path/session/title is retained or exposed. */
  private adviceSourceRevision(state: AdviceEffectivenessProviderState): string {
    const safeShape = {
      provider: state.provider,
      aggregate: state.aggregate,
      observations: state.contract.observations.map((item) => ({
        id: item.id,
        metric: item.metric,
        value: item.value,
        unit: item.unit,
        method: item.method,
        sourceId: item.sourceId,
      })),
      evidence: state.contract.evidence.map((item) => ({
        id: item.id,
        observationIds: item.observationIds,
        strength: item.strength,
      })),
      sourceQuality: state.contract.provenance.sources.map((source) => ({
        id: source.id,
        confidence: source.confidence,
        qualityFlags: source.qualityFlags,
        window: source.window,
      })),
      // Prompt text remains host-only. Its digest merely invalidates a preview
      // if the separately consented sample set changes before send.
      promptSampleDigest: createHash('sha256')
        // JSON preserves both array boundaries and embedded control characters.
        // A delimiter alone is ambiguous because prompt text may contain it.
        .update(JSON.stringify(state.promptSamples.map((sample) => sample.text)), 'utf8')
        .digest('hex'),
      userContextDigest: createHash('sha256')
        // JSON preserves lone surrogates. Hashing the raw UTF-8 bytes would
        // replace them with U+FFFD and could seal two different request bodies
        // under the same revision.
        .update(JSON.stringify(state.userContext ?? ''), 'utf8')
        .digest('hex'),
    };
    return `advice-${createHash('sha256')
      .update(JSON.stringify(safeShape), 'utf8')
      .digest('hex')}`;
  }

  private async handleAdviceConsentMessage(message: Record<string, unknown>): Promise<void> {
    const providerState = this.adviceProviderState(message.provider);
    const aggregateConsent = message.aggregateConsent;
    const promptSampleConsent = message.promptSampleConsent;
    const stateGeneration = this.adviceLocalStateGeneration;
    if (
      !providerState ||
      providerState.provider !== 'claude' ||
      !providerState.remotePreviewEligible ||
      !providerState.aggregate ||
      (aggregateConsent !== 'explicit' && aggregateConsent !== 'not-granted') ||
      (promptSampleConsent !== 'explicit' && promptSampleConsent !== 'not-granted') ||
      (promptSampleConsent === 'explicit' && aggregateConsent !== 'explicit') ||
      (promptSampleConsent === 'explicit' &&
        providerState.promptSamples.length === 0 &&
        !providerState.userContext?.trim()) ||
      this.adviceLocalStateStatus !== 'ready' ||
      !this.adviceStateStorage()
    ) {
      this.postAdviceMessage({ command: 'adviceConsentResult', ok: false, provider: message.provider });
      return;
    }
    const withdrawn =
      (this.adviceLocalState.aggregateConsent === 'explicit' && aggregateConsent === 'not-granted') ||
      (this.adviceLocalState.promptSampleConsent === 'explicit' && promptSampleConsent === 'not-granted');
    // Revocation takes effect on receipt, not after a potentially slow disk write.
    // A counter also covers overlapping consent changes in the shared writer queue.
    this.adviceConsentWritesPending += 1;
    this.adviceConsentGeneration += 1;
    this.clearPreparedAdviceSnapshots(providerState.provider);
    const cancellation = withdrawn
      ? Promise.resolve().then(() => this.onAdviceConsentWithdrawn?.()).then(() => true, () => false)
      : Promise.resolve(true);
    try {
      const saved = await this.enqueueAdviceLocalStateWrite((current) => {
        if (stateGeneration !== this.adviceLocalStateGeneration) return undefined;
        return {
          ...current,
          featureMode: 'enabled',
          aggregateConsent,
          promptSampleConsent,
        };
      });
      const cancelled = await cancellation;
      if (!cancelled) this.adviceLocalStateStatus = 'degraded';
      if (!saved.ok || !saved.changed || !cancelled) {
        this.postAdviceMessage({ command: 'adviceConsentResult', ok: false, provider: message.provider });
        return;
      }
      this.postAdviceMessage({
        command: 'adviceConsentResult',
        ok: true,
        provider: providerState.provider,
        aggregateConsent: saved.value.aggregateConsent,
        promptSampleConsent: saved.value.promptSampleConsent,
      });
    } finally {
      this.adviceConsentWritesPending -= 1;
    }
  }

  private handlePrepareAdviceSnapshotMessage(message: Record<string, unknown>): void {
    const providerState = this.adviceProviderState(message.provider);
    if (!providerState) {
      this.postAdviceMessage({ command: 'adviceSnapshotResult', ok: false, provider: message.provider });
      return;
    }
    const aggregate = message.aggregateConsent;
    const promptSamples = message.promptSampleConsent;
    if (
      (aggregate !== 'explicit' && aggregate !== 'not-granted') ||
      (promptSamples !== 'explicit' && promptSamples !== 'not-granted') ||
      this.adviceLocalStateStatus !== 'ready' ||
      this.adviceConsentWritesPending > 0 ||
      aggregate !== this.adviceLocalState.aggregateConsent ||
      (promptSamples === 'explicit' && this.adviceLocalState.promptSampleConsent !== 'explicit')
    ) {
      this.postAdviceMessage({ command: 'adviceSnapshotResult', ok: false, provider: providerState.provider });
      return;
    }
    const result = prepareAdviceSnapshot(providerState, {
      aggregate,
      promptSamples,
    });
    if (!result.ok) {
      this.postAdviceMessage({
        command: 'adviceSnapshotResult',
        ok: false,
        provider: providerState.provider,
        reason: result.reason,
      });
      return;
    }
    let invocation: PreparedAiInvocation;
    const sourceRevision = this.adviceSourceRevision(providerState);
    try {
      if (!this.onPrepareAdviceInvocation) {
        throw new Error('AI preparation is unavailable');
      }
      invocation = this.onPrepareAdviceInvocation(
        result.value,
        sourceRevision,
        this.adviceConsentGeneration,
      );
    } catch {
      this.postAdviceMessage({
        command: 'adviceSnapshotResult',
        ok: false,
        provider: providerState.provider,
        reason: 'invalid-endpoint',
      });
      return;
    }
    const preview = previewAiInvocation(invocation);
    this.clearPreparedAdviceSnapshots(providerState.provider);
    const snapshotId = `snapshot-${randomBytes(12).toString('hex')}`;
    this.preparedAdviceSnapshots.set(snapshotId, {
      provider: providerState.provider,
      snapshot: result.value,
      invocation,
      sourceRevision,
      consentGeneration: this.adviceConsentGeneration,
      references: {
        observationIds: providerState.contract.observations.map((item) => item.id),
        evidenceIds: providerState.contract.evidence.map((item) => item.id),
      },
    });
    this.postAdviceMessage({
      command: 'adviceSnapshotResult',
      ok: true,
      snapshotId,
      provider: providerState.provider,
      endpoint: preview.endpoint,
      apiFormat: preview.apiFormat,
      model: preview.model,
      contentType: preview.contentType,
      dataMode: preview.dataMode,
      promptSampleCount: result.value.preview.promptSampleCount,
      utf8Bytes: preview.utf8Bytes,
      sha256: preview.sha256,
      body: preview.body,
    });
  }

  private async handleSendAdviceSnapshotMessage(message: Record<string, unknown>): Promise<void> {
    const snapshotId = message.snapshotId;
    const providerState = this.adviceProviderState(message.provider);
    const stored = typeof snapshotId === 'string'
      ? this.preparedAdviceSnapshots.get(snapshotId)
      : undefined;
    if (
      !providerState ||
      !stored ||
      this.adviceLocalStateStatus !== 'ready' ||
      this.adviceConsentWritesPending > 0 ||
      this.adviceLocalState.aggregateConsent !== 'explicit' ||
      stored.provider !== providerState.provider ||
      stored.sourceRevision !== this.adviceSourceRevision(providerState) ||
      stored.consentGeneration !== this.adviceConsentGeneration ||
      !this.onSendAdviceInvocation
    ) {
      this.postAdviceMessage({
        command: 'adviceSendResult',
        ok: false,
        provider: message.provider,
        reason: 'stale-preview',
      });
      return;
    }
    const result = await this.onSendAdviceInvocation(
      stored.invocation,
      stored.references,
      stored.sourceRevision,
      stored.consentGeneration,
    );
    if (
      this.preparedAdviceSnapshots.get(snapshotId as string) !== stored ||
      stored.sourceRevision !== this.adviceSourceRevision(providerState) ||
      stored.consentGeneration !== this.adviceConsentGeneration
    ) {
      this.postAdviceMessage({
        command: 'adviceSendResult',
        ok: false,
        provider: providerState.provider,
        reason: 'stale-preview',
      });
      return;
    }
    if (!result.ok) {
      this.postAdviceMessage({
        command: 'adviceSendResult',
        ok: false,
        provider: providerState.provider,
        reason: result.code,
      });
      return;
    }
    const next = createAdviceContract({
      adviceId: providerState.contract.adviceId,
      observations: providerState.contract.observations,
      evidence: providerState.contract.evidence,
      recommendations: result.value.recommendations,
      privacy: {
        dataMode: stored.invocation.dataMode === 'aggregates-with-prompt-samples'
          ? 'aggregates-with-prompt-samples'
          : stored.invocation.dataMode === 'aggregates-with-personalization'
            ? 'aggregates-with-personalization'
            : 'aggregates-only',
        promptSampleConsent: stored.invocation.dataMode === 'aggregates-only'
          ? 'not-granted'
          : 'explicit',
        promptSampleCount: stored.snapshot.prepared.promptSampleCount,
        feedbackStorage: 'local-only',
      },
      provenance: {
        ...providerState.contract.provenance,
        generatedBy: { kind: 'remote-model' },
        generatedAt: new Date().toISOString(),
      },
    });
    if (!next.ok) {
      this.postAdviceMessage({
        command: 'adviceSendResult',
        ok: false,
        provider: providerState.provider,
        reason: 'invalid-schema',
      });
      return;
    }
    providerState.contract = next.value;
    this.preparedAdviceSnapshots.delete(snapshotId as string);
    this.postAdviceMessage({
      command: 'adviceSendResult',
      ok: true,
      provider: providerState.provider,
      recommendationCount: next.value.recommendations.length,
    });
    this.updateWebview();
  }

  public async clearAdviceLocalData(): Promise<boolean> {
    const storage = this.adviceStateStorage();
    if (!storage) {
      return false;
    }
    // The command-palette path has no browser click that can synchronously
    // revoke a preview. Cancel browser-side digest validation before the first
    // durable-storage await, then perform the host-side invalidation below.
    this.postAdviceMessage({ command: 'advicePreviewsInvalidated' });
    this.adviceLocalStateGeneration += 1;
    this.adviceConsentGeneration += 1;
    this.clearPreparedAdviceSnapshots();
    this.adviceComparisonProductionRevision = '';
    const write = this.adviceLocalStateWrite.then(async () => {
      const cleared = createClearedAdviceLocalState();
      try {
        // Removing the current key is the user-visible privacy guarantee. The
        // in-memory enabled/closed surface remains usable until reload, while a
        // later mutation must queue after this removal before recreating state.
        await storage.update(ADVICE_LOCAL_STATE_KEY, undefined);
        this.adviceLocalState = cleared;
        this.adviceLocalStateStatus = 'ready';
        return { ok: true };
      } catch {
        return { ok: false };
      }
    });
    this.adviceLocalStateWrite = write.then(() => undefined, () => undefined);
    const cancelled = Promise.resolve(this.onAdviceDataCleared?.()).catch(() => undefined);
    const saved = await write;
    await cancelled;
    if (!saved.ok) {
      return false;
    }
    this.updateWebview();
    return true;
  }

  public adviceLocalDataInventorySummary(): {
    approximateBytes: number | null;
    itemCount: number;
    oldestAt: number | null;
    newestAt: number | null;
  } {
    const state = this.adviceLocalState;
    const timestamps = [
      ...state.feedback.flatMap((item) => [item.updatedAtEpochMs, item.appliedAtEpochMs]),
      ...state.suppression.flatMap((item) => [item.updatedAtEpochMs, item.snoozedUntilEpochMs]),
      ...state.comparablePairs.map((item) => item.recordedAtEpochMs),
      ...state.comparisonResults.map((item) => item.recordedAtEpochMs),
    ];
    const range = finiteTimestampRange(timestamps);
    return {
      approximateBytes: approximateJsonBytes(state),
      itemCount:
        state.feedback.length +
        state.suppression.length +
        state.comparablePairs.length +
        state.comparisonResults.length,
      ...range,
    };
  }

  public requestLocalDataInventoryRefresh(): void {
    if (this.panel && this.panel.visible !== false) {
      void this.panel.webview.postMessage({ command: 'requestLocalDataInventoryClient' });
    }
  }

  private settleLocalDataClientAction(requestId: string, ok: boolean): void {
    const pending = this.localDataClientActionRequests.get(requestId);
    if (!pending) return;
    clearTimeout(pending.timeout);
    this.localDataClientActionRequests.delete(requestId);
    pending.resolve(ok);
  }

  /**
   * Apply Webview-owned deletion with an acknowledgement. Host-side success is
   * not reported until the live panel confirms its exact allowlists ran.
   */
  public requestClientLocalDataAction(action: LocalDataClientAction): Promise<boolean> {
    const resetsUiState = action === 'reset-ui-state' || action === 'clear-all-client-state';
    if (resetsUiState) {
      this.closeAnnualReview();
      this.clearProjectChartRuntime(true);
      this.uiStateMirror = undefined;
    }
    const panel = this.panel;
    if (!panel || panel.visible === false) return Promise.resolve(false);
    const requestId = randomBytes(12).toString('hex');
    return new Promise<boolean>((resolve) => {
      const timeout = setTimeout(
        () => this.settleLocalDataClientAction(requestId, false),
        2_000,
      );
      this.localDataClientActionRequests.set(requestId, { resolve, timeout, resetsUiState });
      void Promise.resolve(panel.webview.postMessage({
        command: 'localDataClientAction',
        action,
        requestId,
      })).then((delivered) => {
        if (!delivered) this.settleLocalDataClientAction(requestId, false);
      }).catch(() => this.settleLocalDataClientAction(requestId, false));
    });
  }

  public clearSharingRuntimeState(): void {
    this.closeAnnualReview();
    this.invalidateSharingCaches();
    this.lastShareCardConfig = undefined;
    this.achievementShareSelection = undefined;
    this.acceptedAchievementPreview.clear();
    this.sharingTemplate = 'combinedHeatmap';
    this.sharingWorkspaceRequested = false;
    // Reset clears any live command without rewinding its sequence. A later
    // command therefore cannot collide with a command already seen by this
    // provider's Webview.
    this.sharingCommandIntents.clearPending();
  }

  /** Pricing or display changes invalidate derived previews but not the user's
   * chosen share-card range, scope, sections, or theme. */
  public invalidateShareCardPreview(options?: {pricingChanged?:boolean}): void {
    if (options?.pricingChanged === true) this.apiHeatmapPricingPending = true;
    this.invalidateSharingCaches();
  }

  private invalidateSharingCaches(): void {
    this.apiHeatmapRevision += 1;
    this.retireApiHeatmapPreview();
    this.shareCardPreviewCache = undefined;
    this.claudeHeatmapPreviewCache = undefined;
    this.claudeDailyUsageCache = undefined;
    this.dataPanelCache.clear();
    this.todayAttributionCache = undefined;
  }

  private retireApiHeatmapPreview(notify = true): void {
    const accepted = this.acceptedApiHeatmapPreview;
    this.acceptedApiHeatmapPreview = undefined;
    if (notify && accepted && this.panel) {
      try { void Promise.resolve(this.panel.webview.postMessage({
        command: 'combinedHeatmapPreviewRetired', documentId: this.dashboardDocumentId,
      })).catch(() => undefined); } catch { /* Retired panel. */ }
    }
  }

  private async handleClearAdviceLocalDataMessage(): Promise<void> {
    const ok = await this.clearAdviceLocalData();
    this.postAdviceMessage({ command: 'adviceClearResult', ok });
  }

  private async handleAdviceFeedbackMessage(message: Record<string, unknown>): Promise<void> {
    const optimizerTarget =
      message.provider === 'optimizer' &&
      this.setting<boolean>('advice.optimizer.enabled', false) &&
      typeof this.optimizerState?.adviceId === 'string' &&
      this.optimizerState.adviceId === message.adviceId &&
      message.recommendationId === OPTIMIZER_FEEDBACK_RECOMMENDATION_ID &&
      typeof this.optimizerState.prompt === 'string' &&
      this.optimizerState.prompt.length > 0;
    const providerState = optimizerTarget
      ? undefined
      : this.adviceProviderState(message.provider);
    const stateGeneration = this.adviceLocalStateGeneration;
    const adviceId = message.adviceId;
    const recommendationId = message.recommendationId;
    const kind = message.kind;
    const recommendation = providerState?.contract.recommendations.find(
      (candidate) => candidate.id === recommendationId,
    );
    const targetAdviceId = optimizerTarget
      ? this.optimizerState!.adviceId as string
      : providerState?.contract.adviceId;
    const targetRecommendationId = optimizerTarget
      ? OPTIMIZER_FEEDBACK_RECOMMENDATION_ID
      : recommendation?.id;
    const responseIdentity =
      typeof targetAdviceId === 'string' &&
      typeof targetRecommendationId === 'string' &&
      targetAdviceId === adviceId &&
      targetRecommendationId === recommendationId
        ? { adviceId: targetAdviceId, recommendationId: targetRecommendationId }
        : {};
    if (
      (!optimizerTarget && !providerState) ||
      targetAdviceId !== adviceId ||
      targetRecommendationId !== recommendationId ||
      (kind !== 'helpful' && kind !== 'not-helpful' && kind !== 'applied') ||
      this.adviceLocalStateStatus !== 'ready' ||
      !this.adviceStateStorage()
    ) {
      this.postAdviceMessage({
        command: 'adviceFeedbackResult',
        ok: false,
        provider: message.provider,
        ...responseIdentity,
      });
      return;
    }
    const updatedAtEpochMs = Date.now();
    let mutationAccepted = true;
    const saved = await this.enqueueAdviceLocalStateWrite((current) => {
      if (stateGeneration !== this.adviceLocalStateGeneration) return undefined;
      const changed = upsertAdviceLocalFeedback(current, {
        adviceId: targetAdviceId as string,
        recommendationId: targetRecommendationId as string,
        kind,
        updatedAtEpochMs,
      });
      if (!changed.ok) {
        mutationAccepted = false;
        return undefined;
      }
      const changedFeedback = changed.value.feedback.find(
        (item) => item.adviceId === adviceId && item.recommendationId === recommendationId,
      );
      return kind === 'applied' && changedFeedback?.applied !== 'applied'
        ? {
            ...changed.value,
            featureMode: 'enabled' as const,
            comparablePairs: changed.value.comparablePairs.filter(
              (pair) => pair.adviceId !== adviceId || pair.recommendationId !== recommendationId,
            ),
            comparisonResults: changed.value.comparisonResults.filter(
              (result) => result.recommendationId !== recommendationId,
            ),
          }
        : { ...changed.value, featureMode: 'enabled' as const };
    });
    if (!saved.ok) {
      this.postAdviceMessage({
        command: 'adviceFeedbackResult',
        ok: false,
        provider: message.provider,
        ...responseIdentity,
      });
      return;
    }
    if (!saved.changed || !mutationAccepted) {
      this.postAdviceMessage({
        command: 'adviceFeedbackResult',
        ok: false,
        provider: message.provider,
        ...responseIdentity,
      });
      return;
    }
    if (kind === 'applied' && !optimizerTarget) {
      this.adviceComparisonProductionRevision = '';
      this.scheduleAdviceComparisonProduction();
    }
    const feedback = saved.value.feedback.find(
      (item) => item.adviceId === adviceId && item.recommendationId === recommendationId,
    );
    this.postAdviceMessage({
      command: 'adviceFeedbackResult',
      ok: true,
      provider: message.provider,
      adviceId,
      recommendationId,
      rating: feedback?.rating ?? 'unrated',
      applied: feedback?.applied ?? 'not-applied',
    });
    if (!optimizerTarget) this.recordAchievementFeature('localAdviceFeedback');
  }

  private async handleAdviceSnoozeMessage(message: Record<string, unknown>): Promise<void> {
    const optimizerTarget =
      message.provider === 'optimizer' &&
      this.setting<boolean>('advice.optimizer.enabled', false) &&
      typeof this.optimizerState?.adviceId === 'string' &&
      this.optimizerState.adviceId === message.adviceId &&
      message.recommendationId === OPTIMIZER_FEEDBACK_RECOMMENDATION_ID;
    const providerState = optimizerTarget ? undefined : this.adviceProviderState(message.provider);
    const adviceId = message.adviceId;
    const recommendationId = message.recommendationId;
    const targetAdviceId = optimizerTarget ? this.optimizerState!.adviceId : providerState?.contract.adviceId;
    const targetRecommendationId = optimizerTarget
      ? OPTIMIZER_FEEDBACK_RECOMMENDATION_ID
      : providerState?.contract.recommendations.find((item) => item.id === recommendationId)?.id;
    const valid =
      (optimizerTarget || Boolean(providerState)) &&
      typeof adviceId === 'string' &&
      typeof recommendationId === 'string' &&
      targetAdviceId === adviceId &&
      targetRecommendationId === recommendationId &&
      this.adviceLocalStateStatus === 'ready' &&
      Boolean(this.adviceStateStorage());
    const response = { command: 'adviceSnoozeResult', provider: message.provider, adviceId, recommendationId };
    if (!valid) {
      this.postAdviceMessage({ ...response, ok: false });
      return;
    }
    const stateGeneration = this.adviceLocalStateGeneration;
    const now = Date.now();
    const resume = message.mode === 'resume';
    let mutationAccepted = true;
    const saved = await this.enqueueAdviceLocalStateWrite((current) => {
      if (stateGeneration !== this.adviceLocalStateGeneration) return undefined;
      const changed = resume
        ? resumeAdviceRecommendation(current, {
            provider: optimizerTarget ? 'optimizer' : message.provider as 'claude' | 'codex',
            surface: optimizerTarget ? 'optimizer' : 'advice',
            recommendationId: targetRecommendationId as string,
          })
        : snoozeAdviceRecommendation(current, {
            provider: optimizerTarget ? 'optimizer' : message.provider as 'claude' | 'codex',
            surface: optimizerTarget ? 'optimizer' : 'advice',
            recommendationId: targetRecommendationId as string,
            updatedAtEpochMs: now,
            snoozedUntilEpochMs: now + ADVICE_SNOOZE_DURATION_MS,
          });
      if (!changed.ok) {
        mutationAccepted = false;
        return undefined;
      }
      return { ...changed.value, featureMode: 'enabled' as const };
    });
    if (!saved.ok || !saved.changed || !mutationAccepted) {
      this.postAdviceMessage({ ...response, ok: false });
      return;
    }
    const until = adviceRecommendationSnoozedUntil(saved.value, {
      provider: optimizerTarget ? 'optimizer' : message.provider as 'claude' | 'codex',
      surface: optimizerTarget ? 'optimizer' : 'advice',
      recommendationId: targetRecommendationId as string,
      nowEpochMs: now,
    });
    this.postAdviceMessage({ ...response, ok: true, snoozedUntilEpochMs: until });
    this.updateWebview();
  }

  private async handlePrepareOptimizerMessage(message: Record<string, unknown>): Promise<void> {
    if (!this.setting<boolean>('advice.optimizer.enabled', false)) {
      this.discardPreparedOptimizer();
      this.postAdviceMessage({ command: 'optimizePreviewResult', ok: false, error: I18n.t.popup.adviceEffectiveness.strictOutputRejected });
      return;
    }
    const draft = typeof message.draft === 'string' ? message.draft : '';
    const options = {
      resolve: message.resolve === true,
      distil: message.distil === true,
      aesthetic: message.aesthetic === true,
    };
    // An explicit rerun is an active user decision: it re-opens the stable
    // optimizer recommendation scope without changing its independent feedback.
    if (this.adviceLocalStateStatus === 'ready' && this.adviceStateStorage()) {
      await this.enqueueAdviceLocalStateWrite((current) => {
        const resumed = resumeAdviceRecommendation(current, {
          provider: 'optimizer',
          surface: 'optimizer',
          recommendationId: OPTIMIZER_FEEDBACK_RECOMMENDATION_ID,
        });
        return resumed.ok ? resumed.value : undefined;
      });
    }
    this.optimizerConsentGeneration += 1;
    this.preparedOptimizerRequests.clear();
    const sourceRevision = `optimizer-${createHash('sha256')
      .update(JSON.stringify({ draft, options }), 'utf8')
      .digest('hex')}`;
    const consentGeneration = this.optimizerConsentGeneration;
    const baseState = { draft, ...options };
    if (!this.onPrepareOptimizerInvocation) {
      this.optimizerState = { ...baseState, error: 'Optimizer is not available.' };
      this.postAdviceMessage({ command: 'optimizePreviewResult', ok: false, error: 'Optimizer is not available.' });
      return;
    }
    const result = await this.onPrepareOptimizerInvocation(
      draft,
      options,
      sourceRevision,
      consentGeneration,
    );
    if (consentGeneration !== this.optimizerConsentGeneration) {
      this.postAdviceMessage({ command: 'optimizePreviewResult', ok: false, error: I18n.t.popup.adviceEffectiveness.strictOutputRejected });
      return;
    }
    if (!result.prepared) {
      this.optimizerState = { ...baseState, error: result.error ?? '' };
      this.postAdviceMessage({ command: 'optimizePreviewResult', ok: false, error: result.error ?? '' });
      return;
    }
    const preview = previewAiInvocation(result.prepared);
    const snapshotId = `optimizer-${randomBytes(12).toString('hex')}`;
    this.preparedOptimizerRequests.set(snapshotId, {
      prepared: result.prepared,
      draft,
      sourceRevision,
      consentGeneration,
    });
    this.optimizerState = {
      ...baseState,
      snapshotId,
      previewBody: preview.body,
      previewSha256: preview.sha256,
      previewBytes: preview.utf8Bytes,
      previewEndpoint: preview.endpoint,
      previewApiFormat: preview.apiFormat,
      previewModel: preview.model,
    };
    this.postAdviceMessage({
      command: 'optimizePreviewResult',
      ok: true,
      endpoint: preview.endpoint,
      apiFormat: preview.apiFormat,
      model: preview.model,
      snapshotId,
      contentType: preview.contentType,
      dataMode: preview.dataMode,
      body: preview.body,
      sha256: preview.sha256,
      utf8Bytes: preview.utf8Bytes,
    });
  }

  private async handleSendOptimizerMessage(message: Record<string, unknown>): Promise<void> {
    if (!this.setting<boolean>('advice.optimizer.enabled', false)) {
      this.discardPreparedOptimizer();
      this.postAdviceMessage({ command: 'optimizeResult', error: I18n.t.popup.adviceEffectiveness.strictOutputRejected });
      return;
    }
    const snapshotId = typeof message.snapshotId === 'string' ? message.snapshotId : '';
    const stored = this.preparedOptimizerRequests.get(snapshotId);
    if (
      !stored ||
      !this.onSendOptimizerInvocation ||
      stored.consentGeneration !== this.optimizerConsentGeneration ||
      message.draft !== stored.draft
    ) {
      this.postAdviceMessage({ command: 'optimizeResult', error: I18n.t.popup.adviceEffectiveness.strictOutputRejected });
      return;
    }
    const result = await this.onSendOptimizerInvocation(
      stored.prepared,
      stored.sourceRevision,
      stored.consentGeneration,
    );
    if (
      this.preparedOptimizerRequests.get(snapshotId) !== stored ||
      stored.consentGeneration !== this.optimizerConsentGeneration
    ) {
      this.postAdviceMessage({ command: 'optimizeResult', error: I18n.t.popup.adviceEffectiveness.strictOutputRejected });
      return;
    }
    this.preparedOptimizerRequests.delete(snapshotId);
    if (!result.ok) {
      const error = I18n.t.popup.adviceEffectiveness.strictOutputRejected;
      this.optimizerState = this.optimizerState
        ? { ...this.optimizerState, error }
        : null;
      this.postAdviceMessage({ command: 'optimizeResult', error });
      return;
    }
    this.optimizerState = this.optimizerState
      ? {
          draft: this.optimizerState.draft,
          resolve: this.optimizerState.resolve,
          distil: this.optimizerState.distil,
          aesthetic: this.optimizerState.aesthetic,
          prompt: result.value.prompt,
          settings: result.value.settings,
          adviceId: `advice-optimizer-${randomBytes(12).toString('hex')}`,
        }
      : null;
    this.postAdviceMessage({
      command: 'optimizeResult',
      ...result.value,
      adviceId: this.optimizerState?.adviceId,
      recommendationId: OPTIMIZER_FEEDBACK_RECOMMENDATION_ID,
    });
  }

  private discardPreparedOptimizer(): void {
    this.optimizerConsentGeneration += 1;
    this.preparedOptimizerRequests.clear();
    if (this.optimizerState) {
      const { draft, resolve, distil, aesthetic } = this.optimizerState;
      this.optimizerState = { draft, resolve, distil, aesthetic };
    }
  }

  private sanitizeUiStateMirror(raw: unknown): WebviewUiStateMirror | undefined {
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
    const input = raw as Record<string, unknown>;
    if (input.provider !== undefined && input.provider !== this.currentProvider) return undefined;
    const state: WebviewUiStateMirror = {};
    if (input.provider === this.currentProvider) state.provider = this.currentProvider;
    if (this.isDashboardTabAllowed(input.activeTab)) {
      state.activeTab = this.currentProvider === 'compare' ? 'all' : resolveDashboardRoute(input.activeTab)?.tab;
    }
    const timeRange = (this.currentProvider !== 'compare' ? resolveDashboardRoute(input.activeTab)?.timeRange : undefined) ??
      normalizeGlobalTimeRange(input.timeRange);
    if (timeRange) state.timeRange = timeRange;
    const workspaceTab = resolveDashboardRoute(input.activeTab)?.subTab ??
      (isWorkspaceTab(input.workspaceTab) ? input.workspaceTab : undefined);
    if (workspaceTab) state.workspaceTab = workspaceTab;
    if (input.sessionFilters && typeof input.sessionFilters === 'object' && !Array.isArray(input.sessionFilters)) {
      const filters = input.sessionFilters as Record<string, unknown>;
      const selected: NonNullable<WebviewUiStateMirror['sessionFilters']> = {};
      if (filters.mode === 'all' || filters.mode === 'current') selected.mode = filters.mode;
      if (filters.role === 'all' || filters.role === 'root' || filters.role === 'subagent') selected.role = filters.role;
      if (filters.signal === 'all' || filters.signal === 'subagent' || filters.signal === 'compact') selected.signal = filters.signal;
      if (
        typeof filters.model === 'string' &&
        /^(?:all|sonnet|opus|haiku|(?:(?:anthropic|openai|google)\/)?(?:claude|gpt|gemini|agy|o[134])[-.][a-z0-9._:+-]{1,120})$/.test(filters.model)
      ) {
        selected.model = filters.model;
      }
      if (typeof filters.compact === 'boolean') selected.compact = filters.compact;
      if (typeof filters.hasSubagents === 'boolean') selected.hasSubagents = filters.hasSubagents;
      if (isSessionSort(filters.sort)) selected.sort = filters.sort;
      if (Object.keys(selected).length) state.sessionFilters = selected;
    }
    if (input.sessionDrilldown && typeof input.sessionDrilldown === 'object' && !Array.isArray(input.sessionDrilldown)) {
      const filtersByProvider = input.sessionDrilldown as Record<string, unknown>;
      const accepted: NonNullable<WebviewUiStateMirror['sessionDrilldown']> = {};
      for (const provider of ['claude', 'codex', 'antigravity'] as const) {
        const filters = sanitizeSessionDrilldown(filtersByProvider[provider]);
        if (Object.keys(filters).length > 0) accepted[provider] = filters;
      }
      if (Object.keys(accepted).length > 0) state.sessionDrilldown = accepted;
    }
    if (Array.isArray(input.openDetails)) {
      state.openDetails = input.openDetails.slice(0, 64).filter(
        (item): item is string =>
          typeof item === 'string' &&
          /^(?:overview:claude:quota|project-history-coverage|costly-\d{1,6}|project-(?:filter|basis)-(?:claude|codex|antigravity)|(?:achievement|codex-insight):[a-z][a-z0-9-]{0,63}|analysis:(?:claude:tools|(?:codex|antigravity):(?:behavior|models))|diagnostics:(?:claude|codex|antigravity):(?:models|roles|method:[a-z-]{1,24}))$/.test(item),
      );
    }
    if (input.scrollPositions && typeof input.scrollPositions === 'object' && !Array.isArray(input.scrollPositions)) {
      const positions: Record<string, number> = {};
      for (const [key, value] of Object.entries(input.scrollPositions)) {
        const match = /^(claude|codex|antigravity|compare):([a-z]{1,24})$/.exec(key);
        if (
          match && isDashboardTabAllowedForProvider(match[1] as typeof this.currentProvider, match[2], true) &&
          typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1_000_000
        ) {
          positions[key] = value;
        }
      }
      state.scrollPositions = positions;
    }
    if (
      typeof input.selectedMetric === 'string' &&
      /^(?:cost|inputTokens|outputTokens|cacheCreation|cacheRead|messages)$/.test(input.selectedMetric)
    ) {
      state.selectedMetric = input.selectedMetric;
      if (
        typeof input.selectedMetricChart === 'string' &&
        /^(?:claude|codex|antigravity):(?:chart:(?:dailyChart|allTimeChart|codexTodayHourlyChart|antigravityTodayHourlyChart|(?:(?:codex|antigravity)-)?(?:daily|hourly)-chart-\d{4}-\d{2}(?:-\d{2})?)|(?:claude|codex|antigravity):(?:today|month|all|overview|workspaces|insights|page):chart:\d{1,3})$/.test(input.selectedMetricChart)
      ) {
        state.selectedMetricChart = input.selectedMetricChart;
      }
    }
    return Object.keys(state).length ? state : undefined;
  }

  show(tab?: string, provider?: SettingProvider): void {
    if (tab) this.closeAnnualReview();
    this.achievementOverviewSelection = undefined;
    if (tab) {
      const previousTab = this.currentTab;
      const previousProvider = this.currentProvider;
      if (provider && this.providerAvailability[provider]) {
        this.achievementUnreadPacket = undefined;
        this.providerSelectionInitialized = true;
        this.currentProvider = provider;
      }
      if (tab === 'settings' && this.currentProvider === 'compare') {
        this.currentProvider = defaultDashboardProvider(
          this.providerAvailability.claude,
          this.providerAvailability.codex,
          this.providerAvailability.antigravity,
        );
      }
      if (this.isDashboardTabAllowed(tab)) {
        const selectionChanged = this.applyDashboardRoute(tab);
        if (selectionChanged || this.currentTab !== previousTab ||
            this.currentProvider !== previousProvider || !this.webviewClientReady) {
          this.requestedActiveTab = this.currentTab;
          this.lastShellStructureKey = undefined;
        }
      }
    }
    if (this.panel) {
      if (this.panel.visible === false && tab) this.pendingUpdateWhileHidden = true;
      this.panel.reveal();
      if (this.panel.visible !== false) {
        this.updateWebview();
      }
      return;
    }

    this.panel = vscode.window.createWebviewPanel('claudeCodeUsage', I18n.t.popup.title, vscode.ViewColumn.One, {
      enableScripts: true,
      retainContextWhenHidden: false,
      ...(this.context?.extensionPath ? { localResourceRoots: buildWebviewLocalResourceRoots(this.context.extensionPath) } : {}),
    });

    this.panel.onDidChangeViewState?.((event) => {
      if (!this.panel || event.webviewPanel !== this.panel) return;
      if (event.webviewPanel.visible === false) {
        this.annualClientReady = false;
        this.annualReview?.retire();
        this.activeConversationDrawer = undefined;
        this.webviewClientReady = false;
        this.pendingDashboardLivePatch = undefined;
        this.scheduledDashboardLivePatch = undefined;
        this.achievementNoticeInFlight = undefined;
        this.hydratedTabs.clear();
        return;
      }
      if (event.webviewPanel.visible === true && (this.pendingUpdateWhileHidden || this.lastHtml === '')) {
        this.updateWebview();
      }
    });

    this.panel.onDidDispose(() => {
      this.pendingAnnualClose = undefined;
      this.annualClientReady = false;
      this.annualReview?.retire();
      this.annualReview = undefined;
      this.activeConversationDrawer = undefined;
      this.clearProjectChartRuntime();
      this.panel = undefined;
      this.dashboardDocumentId = randomBytes(24).toString('hex');
      this.achievementUnreadPacket = undefined;
      this.webviewClientReady = false;
      this.pendingDashboardLivePatch = undefined;
      this.scheduledDashboardLivePatch = undefined;
      this.lastShellStructureKey = undefined;
      this.lastComparePatchKey = undefined;
      this.lastCompareUsageHtml = undefined;
      this.lastCompareMetaKey = undefined;
      this.deliveredPanelPatchKeys.clear();
      this.hydratedTabs.clear();
      this.pendingUpdateWhileHidden = false;
      this.uiStateMirror = undefined;
      this.requestedActiveTab = undefined;
      this.dataPanelCache.clear();
      this.weeklyUsageCache = undefined;
      this.analysisCache = undefined;
      this.invalidateSharingCaches();
      for (const requestId of [...this.localDataClientActionRequests.keys()]) {
        this.settleLocalDataClientAction(requestId, false);
      }
      this.clearPreparedAdviceSnapshots();
      this.pendingAchievementNotice.clear();
      this.achievementNoticeInFlight = undefined;
      this.acceptedAchievementPreview.clear();
      this.discardPreparedOptimizer();
      this.onAiSurfaceClosed?.();
      // Force a fresh render into the next panel (the lastHtml guard must not
      // suppress the first paint after the panel was closed and reopened).
      this.lastHtml = '';
    });

    this.panel.webview.onDidReceiveMessage(async (message) => {
      switch (message.command) {
        case 'projectChartFilter':
          this.handleProjectChartFilter(message);
          break;
        case 'refresh':
          this.achievementOverviewSelection = undefined;
          vscode.commands.executeCommand('claudeCodeUsage.refresh');
          break;
        case 'recalibrateAchievements':
          if(message.documentId===this.dashboardDocumentId&&this.setting<boolean>('enableAchievements',true)){
            await vscode.commands.executeCommand('claudeCodeUsage.recalibrateAchievements');
          }
          break;
        case 'openSettings':
          vscode.commands.executeCommand('claudeCodeUsage.openSettings');
          break;
        case 'refreshPricing':
          vscode.commands.executeCommand('claudeCodeUsage.refreshPricing');
          break;
        case 'refreshClaudeQuota':
          vscode.commands.executeCommand('claudeCodeUsage.refreshQuota');
          break;
        case 'getAdvice':
          vscode.commands.executeCommand('claudeCodeUsage.getAdvice');
          break;
        case 'updateAdviceConsent':
          await this.handleAdviceConsentMessage(message as Record<string, unknown>);
          break;
        case 'prepareAdviceSnapshot':
          this.handlePrepareAdviceSnapshotMessage(message as Record<string, unknown>);
          break;
        case 'sendAdviceSnapshot':
          await this.handleSendAdviceSnapshotMessage(message as Record<string, unknown>);
          break;
        case 'discardAdviceSnapshot': {
          const provider = message.provider;
          if (provider === 'claude' || provider === 'codex') {
            this.clearPreparedAdviceSnapshots(provider);
          }
          break;
        }
        case 'recordAdviceFeedback':
          await this.handleAdviceFeedbackMessage(message as Record<string, unknown>);
          break;
        case 'snoozeAdvice':
          await this.handleAdviceSnoozeMessage(message as Record<string, unknown>);
          break;
        case 'clearAdviceLocalData': {
          const confirmLabel = I18n.t.popup.adviceEffectiveness.clearLocalData;
          const choice = await vscode.window.showWarningMessage(
            I18n.t.popup.adviceEffectiveness.clearLocalDataConfirm,
            { modal: true },
            confirmLabel,
          );
          if (choice !== confirmLabel) {
            this.postAdviceMessage({ command: 'adviceClearResult', ok: false, cancelled: true });
            break;
          }
          await this.handleClearAdviceLocalDataMessage();
          break;
        }
        case 'annualReviewOpen':
          if (message.documentId === this.dashboardDocumentId && this.panel?.visible &&
              this.annualClientReady && !this.annualReview) {
            this.annualReview = new AnnualSession();
            this.syncAnnualReview();
          }
          break;
        case 'annualReviewClose':
        case 'annualReviewYear':
        case 'annualReviewPreview':
        case 'annualReviewLeavePreview':
        case 'annualReviewSave':
        case 'annualReviewCopyMarkdown':
        case 'annualReviewOpenRate':
        case 'annualReviewRefresh':
          await this.handleAnnualReview(message);
          break;
        case 'openReleaseRecap':
          void vscode.commands.executeCommand('claudeCodeUsage.releaseRecap');
          break;
        case 'localDataClientReady': {
          // Empty and recovery shells have no active provider tab.
          if (message.documentId === this.dashboardDocumentId && this.panel?.visible) {
            this.annualClientReady = true;
            if (this.pendingAnnualClose) {
              void this.panel.webview.postMessage({ command: 'annualReviewClosed',
                openingId: this.pendingAnnualClose, documentId: this.dashboardDocumentId });
              this.pendingAnnualClose = undefined;
            }
            this.annualReview?.retire();
            this.syncAnnualReview();
          }
          // Restoring a tab does not send tabChanged or count a new feature use.
          // Accept only the current provider's actual panels, never a provider switch.
          if (this.panel?.visible === false || message.documentId !== this.dashboardDocumentId ||
              message.provider !== this.currentProvider || !this.isDashboardTabAllowed(message.activeTab)) break;
          const rangeChanged = this.applyDashboardRoute(message.activeTab, message.timeRange, message.workspaceTab);
          const needsHydration = this.currentProvider !== 'compare' && (message.needsHydration === true || rangeChanged);
          if (needsHydration) this.hydratedTabs.delete(this.currentTab);
          else this.hydratedTabs.add(this.currentTab);
          this.requestedActiveTab = undefined;
          this.webviewClientReady = true;
          this.onLocalDataClientReady?.();
          this.dispatchAchievementNotice();
          if (rangeChanged) this.updateWebview({ forceHydrateTab: true, rangeOnly: true });
          else if (needsHydration) this.hydrateActiveTabPatch();
          break;
        }
        case 'hydrateTabPanel': {
          if (
            message.documentId !== this.dashboardDocumentId ||
            this.currentProvider === 'compare' ||
            !this.isDashboardTabAllowed(message.tab)
          ) break;
          if (this.applyDashboardRoute(message.tab, message.timeRange, message.workspaceTab)) {
            this.updateWebview({ forceHydrateTab: true });
          } else {
            this.hydrateActiveTabPatch();
          }
          break;
        }
        case 'syncUiState': {
          if (message.documentId !== this.dashboardDocumentId ||
              [...this.localDataClientActionRequests.values()].some(pending => pending.resetsUiState)) break;
          const sanitized = this.sanitizeUiStateMirror(message.state);
          if (sanitized) {
            this.uiStateMirror = sanitized;
          }
          break;
        }
        case 'achievementNoticeAck':
          await this.acknowledgeAchievementNotice(message.noticeId);
          break;
        case 'achievementSummaryAck':
          await this.acknowledgeAchievementSummary(message as Record<string, unknown>);
          break;
        case 'setAchievementPinned':
          await this.handleAchievementPinMessage(message as Record<string, unknown>);
          break;
        case 'editAchievementShowcase':
          await this.handleAchievementShowcaseMessage(message as Record<string, unknown>);
          break;
        case 'dashboardDataPatchAck': {
          const pending = this.pendingDashboardLivePatch;
          if (
            pending &&
            Number.isSafeInteger(message.revision) &&
            message.revision === pending.revision
          ) {
            if (message.ok === true) {
              this.pendingDashboardLivePatch = undefined;
              if (pending.panelId) {
                if (pending.invalidateOtherTabs) {
                  this.hydratedTabs.clear();
                  this.deliveredPanelPatchKeys.clear();
                }
                this.hydratedTabs.add(pending.panelId);
                if (pending.signature !== undefined) {
                  this.deliveredPanelPatchKeys.set(pending.panelId, pending.signature);
                }
              }
              this.dispatchAchievementNotice();
            } else {
              this.replaceDocumentAfterPatchFailure(pending);
            }
          }
          break;
        }
        case 'sharingTemplateCommandAck': {
          if (Number.isSafeInteger(message.revision)) {
            this.sharingCommandIntents.acknowledge(message.revision);
          }
          break;
        }
        case 'requestLocalDataInventory': {
          const summary = message.clientSummary as Partial<LocalDataClientSummary> | undefined;
          const clientSummary: LocalDataClientSummary = {
            uiPreferenceKeys: Number.isInteger(summary?.uiPreferenceKeys) &&
              Number(summary?.uiPreferenceKeys) >= 0
              ? Number(summary?.uiPreferenceKeys)
              : 0,
            webviewStateFields: Number.isInteger(summary?.webviewStateFields) &&
              Number(summary?.webviewStateFields) >= 0
              ? Number(summary?.webviewStateFields)
              : 0,
            sharingPreferenceKeys: Number.isInteger(summary?.sharingPreferenceKeys) &&
              Number(summary?.sharingPreferenceKeys) >= 0
              ? Number(summary?.sharingPreferenceKeys)
              : 0,
          };
          try {
            const inventory = await this.onRequestLocalDataInventory?.(clientSummary);
            this.panel?.webview.postMessage({
              command: 'localDataInventoryResult',
              ok: inventory !== undefined,
              inventory,
            });
          } catch {
            this.panel?.webview.postMessage({
              command: 'localDataInventoryResult',
              ok: false,
            });
          }
          break;
        }
        case 'runLocalDataAction': {
          if (!isLocalDataAction(message.action) || !this.onRunLocalDataAction) {
            this.panel?.webview.postMessage({
              command: 'localDataActionResult',
              result: { ok: false, message: 'Unsupported local-data action.' },
            });
            break;
          }
          const token = typeof message.quotaScopeToken === 'string'
            ? message.quotaScopeToken
            : undefined;
          try {
            const result = await this.onRunLocalDataAction(message.action, token);
            this.panel?.webview.postMessage({
              command: 'localDataActionResult',
              result,
            });
          } catch {
            this.panel?.webview.postMessage({
              command: 'localDataActionResult',
              result: { ok: false, message: 'The local-data action could not be completed.' },
            });
          }
          break;
        }
        case 'localDataClientActionAck': {
          if (typeof message.requestId === 'string') {
            this.settleLocalDataClientAction(
              message.requestId,
              message.ok === true,
            );
          }
          break;
        }
        case 'exportHeatmap':
          await this.onExportClaudeHeatmap?.();
          break;
        case 'publishHeatmap':
          await this.onPublishClaudeHeatmap?.();
          break;
        case 'sharingTemplateChanged':
          if (
            message.template === 'combinedHeatmap' ||
            message.template === 'claudeShareCard' ||
            message.template === 'claudeHeatmap' ||
            (message.template === 'achievements' && this.setting<boolean>('enableAchievements', true))
          ) {
            if (this.sharingTemplate !== message.template) {
              this.sharingTemplate = message.template;
              this.updateWebview();
            }
          }
          break;
        case 'restoreAchievementShare':
        case 'previewAchievementShare': {
          const requestId = message.requestId;
          if (!Number.isSafeInteger(requestId) || requestId < 1 ||
              typeof message.clientId !== 'string' || !/^[a-z0-9-]{1,64}$/.test(message.clientId)) break;
          if (!this.setting<boolean>('enableAchievements', true) || !this.setting<boolean>('enableShareCard', true)) {
            this.acceptedAchievementPreview.clear();
            this.panel?.webview.postMessage({ command: 'achievementShareResult', requestId,
              clientId: message.clientId, ids: [], svg: '', error: true });
            break;
          }
          const requested = Array.isArray(message.ids)
            ? message.ids.slice(0, 9).filter((id: unknown): id is string => typeof id === 'string') : [];
          try {
            this.achievementShareSelection = selectShareAchievements(this.earnedAchievements(), requested);
            const accepted = (message.command === 'restoreAchievementShare'
              ? this.acceptedAchievementPreview.read(this.achievementShareSelection, I18n.getLocale()) : undefined) ??
              this.acceptedAchievementPreview.accept(this.achievementShareSelection,
                this.achievementShareSvg(this.achievementShareSelection), I18n.getLocale());
            this.panel?.webview.postMessage({ command: 'achievementShareResult', requestId,
              clientId: message.clientId, ids: this.achievementShareSelection, ...accepted });
            if (accepted.svg && message.command === 'previewAchievementShare') {
              this.recordAchievementFeature('achievementSharePreview');
            }
          } catch {
            this.acceptedAchievementPreview.clear();
            this.panel?.webview.postMessage({ command: 'achievementShareResult', requestId,
              clientId: message.clientId, ids: [], svg: '', error: true });
          }
          break;
        }
        case 'exportAchievementShare': {
          if (this.achievementExportPending) break;
          const reply = (result: { ok: boolean; stale?: boolean; cancelled?: boolean }): void => {
            this.panel?.webview.postMessage({ command: 'achievementShareExportResult', previewId: message.previewId, ...result });
          };
          if (!this.setting<boolean>('enableAchievements', true) || !this.setting<boolean>('enableShareCard', true)) {
            reply({ ok: false, stale: true });
            break;
          }
          const requested = Array.isArray(message.ids)
            ? message.ids.slice(0, 9).filter((id: unknown): id is string => typeof id === 'string') : [];
          // Freeze the accepted bytes before awaiting the dialog. A new level,
          // language change or later preview must not alter the file being saved.
          const svg = this.acceptedAchievementPreview.capture(message.previewId, requested, I18n.getLocale());
          if (!svg) {
            reply({ ok: false, stale: true });
            break;
          }
          this.achievementExportPending = true;
          try {
            const uri = await vscode.window.showSaveDialog({
              defaultUri: vscode.Uri.file(path.join(os.homedir(), 'claude-code-usage-achievements.svg')),
              filters: { 'SVG image': ['svg'] },
              saveLabel: combinedHeatmapUiCopy(I18n.getLocale()).exportSvg.replace('…', ''),
            });
            if (uri) {
              await vscode.workspace.fs.writeFile(uri, Buffer.from(svg, 'utf8'));
              const savedBytes = await vscode.workspace.fs.readFile(uri);
              // Verify against the captured immutable SVG, not any later preview
              // or the mutable buffer handed to a filesystem provider.
              if (!Buffer.from(savedBytes).equals(Buffer.from(svg, 'utf8'))) {
                throw new Error('achievement-share:readback-mismatch');
              }
              this.recordAchievementFeature('localShareExport');
              reply({ ok: true });
            } else { reply({ ok: false, cancelled: true }); }
          } catch {
            reply({ ok: false, stale: false });
          } finally {
            this.achievementExportPending = false;
          }
          break;
        }
        case 'retireCombinedHeatmapPreview': {
          if (message.documentId !== this.dashboardDocumentId || !Number.isSafeInteger(message.requestId) ||
              message.requestId <= this.apiHeatmapRequestSequence) break;
          this.apiHeatmapRequestSequence = message.requestId;
          this.retireApiHeatmapPreview(false);
          break;
        }
        case 'previewCombinedHeatmap': {
          if (!this.panel || message.documentId !== this.dashboardDocumentId ||
              !Number.isSafeInteger(message.requestId) || message.requestId <= this.apiHeatmapRequestSequence ||
              !(this.setting<boolean>('enableShareCard', true) || this.sharingWorkspaceRequested)) break;
          this.apiHeatmapRequestSequence = message.requestId;
          this.retireApiHeatmapPreview(false);
          try {
            const artifact = this.buildCombinedHeatmapArtifact(
              message.range,
              message.title,
              message.palette,
              message.customAccent,
              message.intensityMode,
              message.provider, message.metric, message.showAmounts, message.presentation,
              message.showAttribution,
            );
            const accepted = this.acceptApiHeatmapArtifact(artifact);
            this.panel.webview.postMessage({
              command: 'combinedHeatmapResult',
              documentId: this.dashboardDocumentId, requestId: message.requestId, previewId: accepted.id,
              svg: artifact.svg,
              markdown: artifact.markdown,
              filename: artifact.filename,
              hasData: artifact.hasData,
            });
          } catch {
            this.panel.webview.postMessage({
              command: 'combinedHeatmapResult',
              documentId: this.dashboardDocumentId, requestId: message.requestId,
              failed: true,
            });
          }
          break;
        }
        case 'exportCombinedHeatmap': {
          const copy = combinedHeatmapUiCopy(I18n.getLocale());
          const accepted = this.acceptedApiHeatmapForMessage(message);
          const reply = (result: {ok:boolean;stale?:boolean;cancelled?:boolean}) => {
            try { void Promise.resolve(this.panel?.webview.postMessage({command:'combinedHeatmapExportResult',
              previewId:message.previewId,documentId:message.documentId,...result})).catch(() => undefined); } catch { /* Retired panel. */ }
          };
          if (!accepted || this.apiHeatmapExportPending) { reply({ok:false,stale:true}); break; }
          if (!accepted.artifact.hasData) { reply({ok:false}); break; }
          this.apiHeatmapExportPending = true;
          try {
            const uri = await vscode.window.showSaveDialog({
              defaultUri: vscode.Uri.file(path.join(os.homedir(), accepted.artifact.filename)),
              filters: { 'SVG image': ['svg'] }, saveLabel: copy.exportSvg.replace('…', ''),
            });
            if (!uri) { reply({ok:false,cancelled:true}); break; }
            if (this.acceptedApiHeatmapForMessage(message) !== accepted) { reply({ok:false,stale:true}); break; }
            const expectedBytes = Buffer.from(accepted.artifact.svg, 'utf8');
            await vscode.workspace.fs.writeFile(uri, expectedBytes);
            const savedBytes = await vscode.workspace.fs.readFile(uri);
            if (!expectedBytes.equals(Buffer.from(savedBytes))) { reply({ok:false}); break; }
            if (this.acceptedApiHeatmapForMessage(message) !== accepted) { reply({ok:false,stale:true}); break; }
            this.recordAchievementFeature('localShareExport');
            reply({ok:true});
          } catch { reply({ok:false}); }
          finally { this.apiHeatmapExportPending = false; }
          break;
        }
        case 'exportCombinedHeatmapPng': {
          const copy = combinedHeatmapUiCopy(I18n.getLocale());
          const accepted = this.acceptedApiHeatmapForMessage(message);
          const reply = (result: {ok:boolean;stale?:boolean;cancelled?:boolean}) => {
            try { void Promise.resolve(this.panel?.webview.postMessage({command:'combinedHeatmapExportResult',
              previewId:message.previewId,documentId:message.documentId,...result})).catch(() => undefined); } catch { /* Retired panel. */ }
          };
          if (!accepted || this.apiHeatmapExportPending) { reply({ok:false,stale:true}); break; }
          if (!accepted.artifact.hasData) { reply({ok:false}); break; }
          const expectedBytes = decodeValidatedPngBase64(message.pngBase64);
          if (!expectedBytes) { reply({ok:false}); break; }
          this.apiHeatmapExportPending = true;
          try {
            const pngFilename = accepted.artifact.filename.replace(/\.svg$/i, '.png');
            const uri = await vscode.window.showSaveDialog({
              defaultUri: vscode.Uri.file(path.join(os.homedir(), pngFilename)),
              filters: { 'PNG image': ['png'] }, saveLabel: copy.exportPng.replace('…', ''),
            });
            if (!uri) { reply({ok:false,cancelled:true}); break; }
            if (uri.scheme !== 'file' || !/\.png$/i.test(uri.path)) { reply({ok:false}); break; }
            if (this.acceptedApiHeatmapForMessage(message) !== accepted) { reply({ok:false,stale:true}); break; }
            await vscode.workspace.fs.writeFile(uri, expectedBytes);
            const savedBytes = await vscode.workspace.fs.readFile(uri);
            if (!expectedBytes.equals(Buffer.from(savedBytes))) { reply({ok:false}); break; }
            if (this.acceptedApiHeatmapForMessage(message) !== accepted) { reply({ok:false,stale:true}); break; }
            this.recordAchievementFeature('localShareExport');
            reply({ok:true});
          } catch { reply({ok:false}); }
          finally { this.apiHeatmapExportPending = false; }
          break;
        }
        case 'copyCombinedHeatmapMarkdown': {
          const accepted = this.acceptedApiHeatmapForMessage(message);
          if (!accepted) {
            this.panel?.webview.postMessage({command:'combinedHeatmapMarkdownCopied',ok:false,stale:true,
              documentId:message.documentId,previewId:message.previewId});
            break;
          }
          try {
            await vscode.env.clipboard.writeText(accepted.artifact.markdown);
            this.panel?.webview.postMessage({command:'combinedHeatmapMarkdownCopied',ok:true,
              documentId:message.documentId,previewId:message.previewId});
          } catch {
            this.panel?.webview.postMessage({
              command:'combinedHeatmapMarkdownCopied',ok:false,
              documentId:message.documentId,previewId:message.previewId,
            });
          }
          break;
        }
        case 'buildShareCard': {
          // Retire the old export even when the replacement cannot be built.
          this.shareCardPreviewCache = undefined;
          this.dataPanelCache.clear();
          if (this.panel && this.allRecords && this.allRecords.length > 0) {
            try {
              const cfg = shareCardConfig(message);
              const { range, scope, sections, theme } = cfg;
              const svg = this.buildShareCardSvgFor(range, scope, sections as Partial<ShareSections>, {
                fullNumbers: cfg.fullNumbers,
                theme,
              });
              // Remember it so a re-render restores the preview + picks.
              this.shareCardPreviewCache = {
                records: this.allRecords,
                day: dayKeyInZone(new Date(), I18n.getTimezone()),
                timeZone: I18n.getTimezone(),
                locale: I18n.getLocale(),
                themeKind: vscode.window.activeColorTheme?.kind,
                svg,
                configKey: JSON.stringify(cfg),
                previewId: randomBytes(12).toString('hex'),
                currency: JSON.stringify(I18n.getCurrencyDisplay()),
              };
              this.lastShareCardConfig = cfg;
              this.panel.webview.postMessage({ command: 'shareCardResult', svg, previewId: this.shareCardPreviewCache.previewId, configKey: this.shareCardPreviewCache.configKey, requestId: message.requestId });
            } catch (e) {
              this.panel.webview.postMessage({ command: 'shareCardResult', error: I18n.sharingWorkspace.cardBuildFailed, requestId: message.requestId });
            }
          } else {
            this.panel?.webview.postMessage({ command: 'shareCardResult', error: I18n.sharingWorkspace.noClaudeData, requestId: message.requestId });
          }
          break;
        }
        case 'exportShareCard': {
          // Local export uses only already-indexed usage and the chosen config.
          if (!this.allRecords || this.allRecords.length === 0) {
            vscode.window.showWarningMessage(I18n.t.popup.noDataMessage);
            break;
          }
          const cfg = shareCardConfig(message);
          const preview = this.shareCardPreviewCache;
          if (!preview || message.previewId !== preview.previewId || JSON.stringify(cfg) !== preview.configKey) {
            this.panel?.webview.postMessage({ command: 'shareCardExportResult', ok: false, error: I18n.dashboardFeedback.previewDirty });
            break;
          }
          const { range } = cfg;
          // Freeze the artifact before awaiting the dialog. Later refreshes or
          // edits cannot alter what the user explicitly chose to export.
          const svg = preview.svg;
          const defaultName = shareCardFilename(range).replace(/\.png$/, '.svg');
          let uri: vscode.Uri | undefined;
          try {
            uri = await vscode.window.showSaveDialog({
              defaultUri: vscode.Uri.file(path.join(os.homedir(), defaultName)),
              filters: { SVG: ['svg'] },
              saveLabel: combinedHeatmapUiCopy(I18n.getLocale()).exportSvg.replace('…', ''),
            });
            if (!uri) break;
            await vscode.workspace.fs.writeFile(uri, Buffer.from(svg, 'utf8'));
          } catch {
            void vscode.window.showErrorMessage(I18n.apiHeatmap.failed);
            break;
          }
          this.recordAchievementFeature('localShareExport');
          const open = I18n.sharingWorkspace.openFile;
          if (await vscode.window.showInformationMessage(I18n.apiHeatmap.saved, open) === open) {
            try {
              await vscode.commands.executeCommand('vscode.open', uri);
            } catch {
              void vscode.window.showErrorMessage(I18n.sharingWorkspace.openFailed);
            }
          }
          break;
        }
        case 'setDashboardAutoRefresh':
          if (this.settingsTransferInProgress) break;
          // Persist the in-dashboard toggle so it survives reload. Lives in the
          // dashboard-managed store now (no longer in VS Code Settings).
          await this.settings?.set('dashboardAutoRefresh', !!message.value);
          break;
        case 'openTab': {
          if (message.documentId !== undefined && message.documentId !== this.dashboardDocumentId) break;
          if (typeof message.tab === 'string') this.show(message.tab);
          break;
        }
        case 'setProjectHistory':
          await this.changeProjectHistory(message);
          break;
        case 'setTimeRange': {
          if (message.documentId !== this.dashboardDocumentId) break;
          const range = normalizeGlobalTimeRange(message.timeRange);
          if (!range || !this.selectTimeRange(range)) break;
          this.updateWebview({ forceHydrateTab: true, rangeOnly: true });
          break;
        }
        case 'setWorkspaceTab': {
          if (message.documentId !== this.dashboardDocumentId || this.currentTab !== 'workspaces' ||
              this.currentProvider !== 'claude' || !isWorkspaceTab(message.workspaceTab) ||
              this.workspaceTab === message.workspaceTab) break;
          this.workspaceTab = message.workspaceTab;
          this.uiStateMirror = { ...this.uiStateMirror, workspaceTab: this.workspaceTab };
          this.updateWebview({ forceHydrateTab: true });
          break;
        }
        case 'tabChanged': {
          if (message.documentId !== this.dashboardDocumentId || !this.isDashboardTabAllowed(message.tab)) break;
          const previousTab = this.currentTab;
          const selectionChanged = this.applyDashboardRoute(message.tab, message.timeRange, message.workspaceTab);
          if (previousTab !== this.currentTab) this.achievementUnreadPacket = undefined;
          const enteringAchievements = this.currentTab === 'achievements' && previousTab !== 'achievements';
          if (enteringAchievements) {
            this.achievementOverviewSelection = undefined;
          }
          if (enteringAchievements && this.setting<boolean>('enableAchievements', true)) {
            this.recordAchievementFeature('achievementGalleryViewed');
          }
          const needsHydration = this.currentProvider !== 'compare' && (
            message.needsHydration === true ||
            !this.hydratedTabs.has(this.currentTab) ||
            this.scheduledDashboardLivePatch?.invalidateOtherTabs ||
            this.pendingDashboardLivePatch?.invalidateOtherTabs
          );
          if (enteringAchievements || selectionChanged) {
            this.updateWebview({ forceHydrateTab: true, hydration: false });
          } else if (this.currentProvider !== 'compare') {
            // Even hydrated tabs may have stale data when a refresh changed
            // only fields that were absent from the then-active panel.
            this.updateWebview({ forceHydrateTab: needsHydration === true, hydration: true });
          }
          break;
        }
        case 'providerChanged': {
          const requested = String(message.provider ?? '');
          const allowed =
            (requested === 'claude' &&
              (this.providerAvailability.claude || message.tab === 'settings')) ||
            (requested === 'codex' && this.providerAvailability.codex) ||
            (requested === 'antigravity' && this.providerAvailability.antigravity) ||
            (requested === 'compare' && this.canShowCompare());
          if (allowed) {
            this.achievementUnreadPacket = undefined;
            this.currentProvider = requested as 'claude' | 'codex' | 'antigravity' | 'compare';
            const destination = requested === 'compare' ? 'all'
              : this.isDashboardTabAllowed(message.tab) ? message.tab
              : this.currentTab === 'all' ? 'overview' : this.currentTab;
            this.applyDashboardRoute(this.isDashboardTabAllowed(destination) ? destination : 'overview',
              message.timeRange, message.workspaceTab);
            this.requestedActiveTab = this.currentTab;
            this.updateWebview();
          }
          break;
        }
        case 'resumeSession': {
          // Resume a past session via the official extension, or a terminal fallback.
          const sessionId = message.sessionId;
          if (!isValidSessionId(sessionId)) {
            vscode.window.showWarningMessage(I18n.t.popup.resumeInvalid);
            break;
          }
          const rawCwd = typeof message.cwd === 'string' ? message.cwd : '';
          const cwd = isUsableCwd(rawCwd) ? rawCwd : undefined;
          // The official in-tab view only opens sessions from this project; others
          // go via terminal. A session whose log had no cwd carries the dash-
          // encoded folder name (e.g. "-Users-ozn-dev-ccp"), so match that too.
          const ws = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath;
          const sameProject = !!ws && (isUnderDir(rawCwd, ws) || rawCwd === ws.replace(/[/\\]/g, '-'));
          const official = vscode.extensions.getExtension('anthropic.claude-code');
          if (official && sameProject) {
            try {
              if (!official.isActive) { await official.activate(); }
              await vscode.commands.executeCommand('claude-vscode.editor.open', sessionId);
              break;
            } catch {
              // Fall back to the terminal if the command shape changed.
            }
          }
          const term = vscode.window.createTerminal({ name: 'Claude Resume', cwd });
          term.show();
          term.sendText(buildResumeCommand(sessionId) as string);
          break;
        }
        case 'deleteSession': {
          // Delete a session's log (modal confirm, routed to OS trash).
          const sessionId = message.sessionId;
          if (!isValidSessionId(sessionId)) {
            vscode.window.showWarningMessage(I18n.t.popup.resumeInvalid);
            break;
          }
          const name = String(message.title || sessionId);
          const yes = I18n.t.popup.deleteSessionYes;
          const pick = await vscode.window.showWarningMessage(
            I18n.t.popup.deleteSessionConfirm.replace('{name}', name),
            { modal: true, detail: I18n.t.popup.deleteSessionDetail },
            yes
          );
          if (pick !== yes) { break; }
          const { ClaudeDataLoader } = await import('./dataLoader');
          const targets = await ClaudeDataLoader.findSessionFiles(sessionId, this.dataDirectory);
          let deleted = 0;
          for (const f of targets) {
            try {
              await vscode.workspace.fs.delete(vscode.Uri.file(f), { recursive: true, useTrash: true });
              deleted++;
            } catch { /* skip what we can't remove */ }
          }
          // Always force a fresh reload so the row drops — whether files were
          // removed now or it was already gone (stale row from an earlier
          // delete). refresh -> refreshData(true) re-reads disk regardless of
          // mtimes, so the session disappears either way.
          vscode.commands.executeCommand('claudeCodeUsage.refresh');
          if (deleted > 0) {
            vscode.window.showInformationMessage(I18n.t.popup.deleteSessionDone.replace('{name}', name));
          } else {
            vscode.window.showWarningMessage(I18n.t.popup.deleteSessionNotFound);
          }
          break;
        }
        case 'openConversationDrawer':
          await this.openConversationDrawer(message);
          break;
        case 'closeConversationDrawer':
          if (this.activeConversationDrawer?.documentId === message.documentId &&
              this.activeConversationDrawer?.requestId === message.requestId) {
            this.activeConversationDrawer = undefined;
          }
          break;
        case 'viewConversation': {
          // Read-only: read the session .jsonl, parse it, open a viewer panel.
          const sessionId = message.sessionId;
          if (!isValidSessionId(sessionId)) {
            vscode.window.showWarningMessage(I18n.t.popup.resumeInvalid);
            break;
          }
          await this.openConversationViewer(sessionId, String(message.title || sessionId));
          break;
        }
        case 'updateSetting':
          if (this.settingsTransferInProgress) break;
          if (this.settings && typeof message.key === 'string') {
            const trackSetting = isAchievementSettingKey(message.key);
            const previous = trackSetting ? this.settings.get(message.key) : undefined;
            try {
              await this.settings.set(message.key, message.value);
            } catch (error) {
              if (this.panel) {
                void this.panel.webview.postMessage({
                  command: 'settingValidationError',
                  key: message.key,
                  message: error instanceof Error ? error.message : String(error),
                });
              }
              break;
            }
            if (message.key === 'customModelPricing' && this.panel) {
              void this.panel.webview.postMessage({
                command: 'settingValidationError',
                key: message.key,
                message: '',
              });
            }
            if ((message.key === 'enableAchievements' || message.key === 'enableShareCard') &&
                this.settings.get(message.key) === false) this.acceptedAchievementPreview.clear();
            if (trackSetting) {
              this.recordAchievementSettingChange(message.key,
                previous !== this.settings.get(message.key));
            }
            if (
              message.key === 'enableShareCard' &&
              this.settings.get<boolean>('enableShareCard') === false
            ) {
              this.sharingWorkspaceRequested = false;
            }
            // Re-apply config. Pass the key so status-bar-only toggles skip the
            // dashboard reload (which flickers); globalState changes don't fire
            // onDidChangeConfiguration, so this callback is the only signal.
            this.onSettingsChanged?.(message.key);
          }
          break;
        case 'resetSetting':
          if (this.settingsTransferInProgress) break;
          if (this.settings && typeof message.key === 'string') {
            await this.settings.reset(message.key);
            // Repaint this control without refreshing provider sources.
            if (message.key === 'enableSidebarCompanion' || message.key === 'statusBarHoverQuickActions' ||
                message.key === 'statusBarHoverMultiProvider') {
              this.onSettingsChanged?.(message.key);
              this.updateWebview();
            } else {
              this.onSettingsChanged?.();
            }
          }
          break;
        case 'resetAllSettings':
          if (this.settingsTransferInProgress) break;
          if (this.settings) {
            const requested = Array.isArray(message.keys)
              ? new Set(message.keys.filter((key: unknown) => typeof key === 'string'))
              : null;
            for (const d of SETTINGS) {
              // Ordinary preference reset never destroys a credential, even
              // if an old/malformed client includes its key in the request.
              if (d.secret || d.storage === 'secret') continue;
              if (requested && !requested.has(d.key)) {
                continue;
              }
              await this.settings.reset(d.key);
            }
            this.onSettingsChanged?.();
          }
          break;
        case 'dismissQuotaWarn':
          this.quotaWarnDismissed = true;
          this.updateWebview();
          break;
        case 'optimizePrompt': {
          if (!this.panel) {
            break;
          }
          await this.handlePrepareOptimizerMessage(message as Record<string, unknown>);
          break;
        }
        case 'sendOptimizerRequest': {
          await this.handleSendOptimizerMessage(message as Record<string, unknown>);
          break;
        }
        case 'discardOptimizerRequest': {
          this.discardPreparedOptimizer();
          break;
        }
        case 'getAttribution': {
          // Recompute the attribution panel for a new scope (Day / Week /
          // Month / one session / one project) and push the rendered HTML.
          if (this.panel && message.scope) {
            const attr = ClaudeDataLoader.getUsageAttribution(
              this.allRecords,
              this.contentAnalysis,
              message.scope as AttributionScope,
              new Date(),
              this.getTimeRangeBounds(),
            );
            this.panel.webview.postMessage({
              command: 'attributionResponse',
              html: this.renderAttributionPanel(attr),
            });
          }
          break;
        }
        case 'getDailyData': {
          const monthString = typeof message.month === 'string' ? message.month : '';
          const requestedProvider = message.provider === 'codex' ||
            message.provider === 'antigravity' ||
            message.provider === 'claude'
            ? message.provider
            : '';
          // Claude's materialized all-time month rows use YYYY-MM-01, while
          // Codex and Antigravity rows use YYYY-MM. Keep the response key unchanged
          // so the matching detail row can consume it after the host round-trip.
          const validMonth = requestedProvider === 'claude'
            ? /^\d{4}-\d{2}(?:-01)?$/.test(monthString)
            : /^\d{4}-\d{2}$/.test(monthString);
          if (!validMonth || !this.panel || requestedProvider !== this.currentProvider) {
            break;
          }
          if (requestedProvider === 'codex') {
            const dailyRows = (this.codexView?.allTimeDaily ?? [])
              .filter((row) => row.day.startsWith(monthString + '-'))
              .sort((left, right) => left.day.localeCompare(right.day));
            await this.panel.webview.postMessage({
              command: 'dailyDataResponse',
              provider: 'codex',
              month: monthString,
              html: this.renderCodexMonthDailyDetail(monthString, dailyRows),
            });
            break;
          }
          if (requestedProvider === 'antigravity') {
            const detail = this.antigravitySnapshot
              ? buildAntigravityMonthDailyView(
                  this.antigravitySnapshot,
                  monthString,
                  I18n.getTimezone(),
                )
              : { month: monthString, days: [], hourlyByDay: Object.create(null) };
            await this.panel.webview.postMessage({
              command: 'dailyDataResponse',
              provider: 'antigravity',
              month: monthString,
              html: this.renderAntigravityMonthDailyDetail(
                monthString,
                detail.days,
                detail.hourlyByDay,
              ),
            });
            break;
          }
          const monthKey = monthString.slice(0, 7);
          const dailyData = this.dailyDataForEveryDay
            .filter((row) => row.date.startsWith(`${monthKey}-`))
            .sort((left, right) => left.date.localeCompare(right.date));
          await this.panel.webview.postMessage({
            command: 'dailyDataResponse',
            provider: 'claude',
            month: monthString,
            data: dailyData,
          });
          break;
        }
        case 'exportUsageData': {
          const dataset = message.dataset;
          const format = message.format;
          if (
            (dataset === 'daily' || dataset === 'sessions' || dataset === 'projects' || dataset === 'compare') &&
            (format === 'csv' || format === 'json')
          ) {
            await this.exportUsageDataInteractive(dataset, format);
          }
          break;
        }
        case 'exportSettingsJson': {
          await this.transferSettings('export');
          break;
        }
        case 'importSettingsJson': {
          await this.transferSettings('import');
          break;
        }
        case 'shareSettingsSetup': {
          await this.shareSettingsSetup();
          break;
        }
        case 'openExtensionRate': {
          this.openExtensionRatePage();
          break;
        }
      }
    });

    this.updateWebview();
  }

  public showAnnualReview(): void {
    this.annualReview?.retire();
    this.annualReview = new AnnualSession();
    if (this.panel?.visible === false) this.pendingUpdateWhileHidden = true;
    this.show();
    this.syncAnnualReview();
  }

  private annualAchievementHighlights(): import('./annualReview/types').AnnualAchievementBadge[] {
    if (!this.setting<boolean>('enableAchievements', true) || this.achievementGrants.size === 0) return [];
    const earned = new Set(this.achievementGrants);
    for (const ids of Object.values(ACHIEVEMENT_SERIES)) {
      const highest = [...ids].reverse().find((id) => earned.has(id));
      for (const id of ids) if (id !== highest) earned.delete(id);
    }
    const copy = achievementCopyFor(I18n.getLocale());
    const pinSet = new Set(this.achievementRecordState?.pins ?? []);
    const seriesList = Object.entries(ACHIEVEMENT_SERIES);
    const orderedIds = ACHIEVEMENT_DEFINITIONS.map((def) => def.id).filter((id) => earned.has(id));
    const ranked = orderedIds.map((id, order) => {
      const seriesEntry = seriesList.find(([, ids]) => ids.includes(id));
      const tierIndex = seriesEntry ? seriesEntry[1].indexOf(id) : 2;
      const rank = seriesEntry ? copy.levels[tierIndex] : copy.milestone;
      const pinned = pinSet.has(id) || (seriesEntry ? pinSet.has(seriesEntry[0]) : false);
      const title = achievementTitleWithoutRank(copy.titles[id] ?? id, rank);
      return {
        id,
        title,
        rank,
        tierIndex,
        isMoney: isAchievementMoneyId(id),
        pinned,
        order,
      };
    });
    ranked.sort((a, b) =>
      Number(b.pinned) - Number(a.pinned) ||
      b.tierIndex - a.tierIndex ||
      a.order - b.order,
    );
    return ranked.slice(0, 12).map(({ order: _order, ...badge }) => badge);
  }

  private annualContext(): AnnualContext {
    const themeKind = vscode.window.activeColorTheme?.kind;
    const isLight = themeKind === vscode.ColorThemeKind.Light || themeKind === vscode.ColorThemeKind.HighContrastLight;
    const achievements = this.annualAchievementHighlights();
    return {
      documentId: this.dashboardDocumentId, revision: this.apiHeatmapRevision,
      sources: {
        now: Date.now(), timeZone: resolveTimeZone(I18n.getTimezone()), availability: this.providerAvailability,
        claudeDays: this.dailyDataForEveryDay,
        claudeTimeZone: this.revokedAnnualSources.has('claude') ? undefined : this.achievementCalendarTimeZone,
        claudeComplete: !this.isLoading && !this.error && !this.apiHeatmapPricingPending && !this.refreshStates.claude?.failed,
        claudeStats: this.revokedAnnualSources.has('claude') ? undefined : {
          sessions: this.sessionBreakdown.length,
          projects: this.projectBreakdown.length,
          branches: this.branchBreakdown.length,
        },
        codex: this.revokedAnnualSources.has('codex') ? null : this.codexView,
        codexLoading: this.codexLoading || !!this.refreshStates.codex?.failed,
        codexProgress: this.codexProgress ? {
          scannedFiles: this.codexProgress.scannedFiles,
          totalFiles: this.codexProgress.totalFiles,
        } : null,
        antigravity: this.annualAntigravityPending || this.revokedAnnualSources.has('antigravity')
          ? null : this.antigravityView,
        antigravityLoading: this.antigravityLoading || !!this.refreshStates.antigravity?.failed,
        antigravityProgress: this.antigravityProgress ? {
          indexedFiles: this.antigravityProgress.processedFiles,
          totalFiles: this.antigravityProgress.totalFiles,
        } : null,
        currencyCode: I18n.getCurrencyDisplay().code,
        milestonesCount: this.achievementGrants.size,
        ...(achievements.length ? { achievements } : {}),
        defaultTheme: isLight ? 'editorial' : 'telemetry',
      },
    };
  }

  private syncAnnualReview(): void {
    const session = this.annualReview;
    if (!session || !this.panel?.visible || !this.annualClientReady) return;
    const context = this.annualContext();
    if (!session.current(context)) void this.panel.webview.postMessage(session.present(context));
  }

  /** A normal refresh can reuse a displayed snapshot. A change of source cannot. */
  public invalidateAnnualSource(provider: SettingProvider, notify = true): void {
    this.revokedAnnualSources.add(provider);
    if (provider === 'antigravity') this.annualAntigravityPending = false;
    if (!this.annualReview) return;
    this.closeAnnualReview();
    if (notify && this.panel?.visible) void vscode.window.showInformationMessage(I18n.annualReview.sourceChanged);
  }

  private closeAnnualReview(): void {
    if (!this.annualReview) return;
    const { openingId } = this.annualReview;
    this.annualReview.retire();
    this.annualReview = undefined;
    if (!this.panel?.visible || !this.annualClientReady) this.pendingAnnualClose = openingId;
    else void this.panel.webview.postMessage({ command: 'annualReviewClosed', documentId: this.dashboardDocumentId, openingId });
  }

  private async handleAnnualReview(message: Record<string, unknown>): Promise<void> {
    const session = this.annualReview;
    if (!session || !this.panel?.visible || !this.annualClientReady ||
        message.documentId !== this.dashboardDocumentId) return;
    if (message.command === 'annualReviewClose' && message.openingId === session.openingId) {
      return this.closeAnnualReview();
    }
    if (message.command === 'annualReviewYear') {
      if (session.select(message)) this.syncAnnualReview();
      return;
    }
    if (!session.matches(message)) return;
    const current = () => this.annualReview === session && this.panel?.visible === true && this.annualClientReady &&
      session.matches(message) && session.current(this.annualContext());
    if (message.command === 'annualReviewClose') {
      this.closeAnnualReview();
    } else if (!current()) {
      this.syncAnnualReview();
    } else if (message.command === 'annualReviewPreview') {
      const accepted = session.accept(message);
      if (accepted) void this.panel.webview.postMessage(accepted);
    } else if (message.command === 'annualReviewLeavePreview') {
      session.output.clear();
    } else if (message.command === 'annualReviewCopyMarkdown') {
      const md = session.output.markdownFor(message, current);
      let ok = false;
      const stale = md === null;
      if (md !== null) {
        try {
          await vscode.env.clipboard.writeText(md);
          ok = true;
        } catch {
          ok = false;
        }
      }
      if (current()) {
        void this.panel?.webview.postMessage({
          command: 'annualReviewCopied',
          documentId: this.dashboardDocumentId,
          year: message.year,
          viewId: message.viewId,
          previewId: message.previewId,
          ok,
          ...(stale ? { stale: true } : {}),
        });
      }
    } else if (message.command === 'annualReviewOpenRate') {
      this.openExtensionRatePage();
    } else if (message.command === 'annualReviewRefresh') {
      void vscode.commands.executeCommand('claudeCodeUsage.refresh');
      this.syncAnnualReview();
    } else if (message.command === 'annualReviewSave') {
      const result = await session.output.save<vscode.Uri>(message, current, {
        choose: (filename, format) => vscode.window.showSaveDialog({
          defaultUri: vscode.Uri.file(path.join(os.homedir(), filename)),
          filters: format === 'png' ? { PNG: ['png'] } : { SVG: ['svg'] },
          saveLabel: format === 'png' ? I18n.annualReview.savePng : I18n.annualReview.save,
        }),
        write: (uri, bytes) => vscode.workspace.fs.writeFile(uri, bytes),
        read: uri => vscode.workspace.fs.readFile(uri),
      });
      if (current()) {
        void this.panel?.webview.postMessage({ command: 'annualReviewResult', documentId: this.dashboardDocumentId,
          year: message.year, viewId: message.viewId, previewId: message.previewId, result });
      } else if (this.annualReview === session && this.panel?.visible && this.annualClientReady &&
          message.documentId === this.dashboardDocumentId) {
        this.syncAnnualReview();
        // A passive refresh may replace the preview while the picker is open.
        // Report its outcome separately, without transferring the old permission.
        const feedback = session.feedback(message.year, result);
        if (feedback) void this.panel.webview.postMessage(feedback);
      }
    }
  }

  /** Compatibility commands enter the same preview-first workspace instead of
   * bypassing it with an immediate picker or network flow. */
  public showSharingWorkspace(template: SharingTemplate): void {
    this.closeAnnualReview();
    if (!this.allRecords || this.allRecords.length === 0) {
      void vscode.window.showWarningMessage(I18n.t.popup.noDataMessage);
      return;
    }
    this.sharingTemplate = template;
    this.sharingWorkspaceRequested = true;
    this.sharingCommandIntents.issue(template);
    this.currentProvider = this.canShowCompare()
      ? 'compare'
      : defaultDashboardProvider(
          this.providerAvailability.claude,
          this.providerAvailability.codex,
          this.providerAvailability.antigravity,
        );
    if (this.currentProvider === 'compare') this.currentTab = 'all';
    else {
      this.currentTab = 'overview';
      this.selectTimeRange('all');
    }
    this.requestedActiveTab = this.currentTab;
    this.show();
  }

  private claudeSharingSignature(
    dailyRows: { date: string; data: UsageData }[],
    allTime: UsageData | null,
    recordCount: number,
  ): string {
    const hash = createHash('sha256');
    hash.update(String(recordCount));
    if (allTime) {
      hash.update(`|${allTime.totalCost}|${allTime.totalInputTokens}|${allTime.totalOutputTokens}|${allTime.totalCacheReadTokens}|${allTime.totalCacheCreationTokens}`);
    }
    for (const row of dailyRows) {
      const d = row.data;
      hash.update(`;${row.date}:${d.totalCost}:${d.totalInputTokens}:${d.totalOutputTokens}:${d.totalCacheReadTokens}:${d.totalCacheCreationTokens}`);
    }
    return hash.digest('hex');
  }

  private codexSharingSignature(view: CodexUsageView | null): string {
    if (!view) return 'none';
    const hash = createHash('sha256');
    hash.update(`${view.periodCoverage?.timeZone ?? ''}|${view.coverage?.indexedFiles ?? 0}/${view.coverage?.totalFiles ?? 0}|${view.allTime?.total?.processed ?? 0}`);
    for (const row of view.daily ?? []) {
      hash.update(`;${row.day}:${row.total?.processed ?? 0}:${row.apiEquivalent?.equivalentUsd ?? 0}:${row.apiEquivalent?.pricedTokens ?? 0}`);
    }
    return hash.digest('hex');
  }

  private antigravitySharingSignature(view: AntigravityUsageView | null): string {
    if (!view) return 'none';
    const hash = createHash('sha256');
    hash.update(`${view.timeZone ?? ''}|${view.coverage?.indexedFiles ?? 0}/${view.coverage?.totalFiles ?? 0}|${view.allTime?.totals?.processed ?? 0}`);
    for (const row of view.dailyForHeatmap ?? []) {
      hash.update(`;${row.day}:${row.totals?.processed ?? 0}:${row.apiEquivalent?.equivalentUsd ?? 0}:${row.apiEquivalent?.pricedTokens ?? 0}`);
    }
    return hash.digest('hex');
  }

  private renderCompareWeeklyPanels(): string {
    return (this.providerAvailability.claude || this.allTimeData ? this.renderWeeklyValuePanel('claude') : '') +
      (this.providerAvailability.codexData || this.codexView ? this.renderWeeklyValuePanel('codex') : '') +
      (this.providerAvailability.antigravityData || this.antigravityView ? this.renderWeeklyValuePanel('antigravity') : '');
  }

  private compareMetaSignature(
    adviceSnapshotIds: ReturnType<UsageWebviewProvider['activeAdviceSnapshotIds']>,
    weeklyPanels: string,
  ): string {
    return createHash('sha256').update(JSON.stringify([
      this.setting<boolean>('enableShareCard', true) || this.sharingWorkspaceRequested,
      this.sharingTemplate,
      this.sharingWorkspaceRequested,
      this.providerAvailability,
      this.setting<boolean>('enableAchievements', true),
      I18n.getLocale(),
      I18n.getTimezone(),
      I18n.getCurrencyDisplay(),
      getPricingBackend(),
      getPricingRevision(),
      adviceSnapshotIds,
      weeklyPanels,
    ]), 'utf8').digest('hex');
  }

  /** Drop every source-owned artifact before a replacement source is verified. */
  clearClaudeSource(): void {
    this.lastClaudeSharingSignature = undefined;
    this.invalidateAnnualSource('claude');
    this.clearProjectChartRuntime(true, 'claude');
    this.invalidateAchievementEvidence('claude');
    this.achievementNoticeBaseline.reset();
    this.usageLimits = null;
    this.updateQuotaPace(null);
    this.claudeWeeklyQuotaHistory = [];
    this.invalidatePreparedAiRequests();
    this.weeklyUsageCache = undefined;
    this.invalidateSharingCaches();
    this.updateData(null, null, null, null, [], [], [], undefined, null, []);
  }

  updateData(
    sessionData: SessionData | null,
    todayData: UsageData | null,
    rolling30DayData: UsageData | null,
    allTimeData: UsageData | null,
    dailyDataForRolling30Days: { date: string; data: UsageData }[] = [],
    dailyDataForAllTime: { date: string; data: UsageData }[] = [],
    hourlyDataForToday: { hour: string; data: UsageData }[] = [],
    error?: string,
    dataDirectory?: string | null,
    allRecords?: any[],
    sessionBreakdown: SessionUsage[] = [],
    projectBreakdown: ProjectGroup[] = [],
    contentAnalysis: ContentAnalysis | null = null,
    branchBreakdown: BranchUsage[] = [],
    workflowBreakdown: WorkflowUsage[] = [],
    costliestMessages: CostlyMessage[] = [],
    hourlyDataForRolling30DaysByDay: Record<
      string,
      { hour: string; data: UsageData }[]
    > = {},
    projectUsageMatrix: ProjectUsageMatrixSnapshot | null = null,
    dailyDataForEveryDay: { date: string; data: UsageData }[] = [],
    achievementSessionEvidence?: ClaudeSessionAchievementEvidence,
    achievementTimeZone?: string,
    achievementMoney?: AchievementMoneyScopes,
  ): void {
    if ((this.dataDirectory && this.dataDirectory !== (dataDirectory || null)) || error || (achievementTimeZone && this.achievementCalendarTimeZone && achievementTimeZone !== this.achievementCalendarTimeZone)) this.clearProjectChartRuntime(true, 'claude');
    if (achievementTimeZone && this.achievementCalendarTimeZone &&
        achievementTimeZone !== this.achievementCalendarTimeZone) this.achievementNoticeBaseline.reset();
    if (error) this.invalidateAchievementEvidence('claude');
    else if (this.revokedAchievementEvidence.delete('claude')) this.achievementHourCache = undefined;
    this.currentSessionData = sessionData;
    this.todayData = todayData;
    this.rolling30DayData = rolling30DayData;
    this.allTimeData = allTimeData;
    this.dailyDataForRolling30Days = dailyDataForRolling30Days;
    this.dailyDataForAllTime = dailyDataForAllTime;
    const nextClaudeSharingSig = this.claudeSharingSignature(
      dailyDataForEveryDay,
      allTimeData,
      allRecords ? allRecords.length : this.allRecords.length,
    );
    const claudeSharingChanged = nextClaudeSharingSig !== this.lastClaudeSharingSignature;
    this.lastClaudeSharingSignature = nextClaudeSharingSig;
    if (this.dailyDataForEveryDay !== dailyDataForEveryDay && claudeSharingChanged) {
      this.invalidateSharingCaches();
    }
    if (!error && achievementTimeZone) this.revokedAnnualSources.delete('claude');
    this.dailyDataForEveryDay = dailyDataForEveryDay;
    // This transport is supplied only after the canonical loader has accepted
    // the materialized snapshot under its source/pricing generation guard.
    if (!error) this.apiHeatmapPricingPending = false;
    this.hourlyDataForToday = hourlyDataForToday;
    this.hourlyDataForRolling30DaysByDay = hourlyDataForRolling30DaysByDay;
    this.error = error || null;
    this.dataDirectory = dataDirectory || null;
    this.isLoading = false;
    if (allRecords) {
      if (this.allRecords !== allRecords) {
        this.analysisCache = undefined;
        this.weeklyUsageCache = undefined;
        if (claudeSharingChanged) this.invalidateSharingCaches();
      }
      this.allRecords = allRecords;
    }
    this.sessionBreakdown = sessionBreakdown;
    this.achievementSessionEvidence = achievementSessionEvidence;
    this.claudeAchievementMoney = achievementMoney;
    this.achievementCalendarTimeZone = achievementTimeZone;
    this.projectBreakdown = projectBreakdown;
    this.claudeProjectUsageMatrix = projectUsageMatrix;
    if (this.contentAnalysis !== contentAnalysis) this.todayAttributionCache = undefined;
    this.contentAnalysis = contentAnalysis;
    this.branchBreakdown = branchBreakdown;
    this.workflowBreakdown = workflowBreakdown;
    this.costliestMessages = costliestMessages;
    this.providerAvailability.claude = Boolean(
      sessionData || todayData || rolling30DayData || allTimeData,
    );

    if (this.panel) {
      this.updateWebview();
    }
  }

  private canShowCompare(): boolean {
    return canShowCompareProviders(this.providerAvailability);
  }

  private normalizeCurrentProvider(): void {
    this.currentProvider = normalizeDashboardProvider(
      this.currentProvider,
      this.providerAvailability,
      this.providerSelectionInitialized,
    );
    this.providerSelectionInitialized = true;
  }

  updateProviderData(
    codexView: CodexUsageView | null,
    insights: CodexScopedInsights,
    providerAvailability: {
      claude: boolean;
      codex: boolean;
      codexData?: boolean;
      codexLoading?: boolean;
      codexProgress?: CodexRenderProgress | null;
      antigravity?: boolean;
      antigravityData?: boolean;
    },
    codexAchievementSignals?: CodexAchievementSignals,
    awardEvidenceCurrent = true,
    options?: { deferRender?: boolean },
  ): void {
    if (this.codexView && (!codexView || !providerAvailability.codex ||
        (this.codexView.currentManifestVerified === true && !awardEvidenceCurrent) ||
        this.codexView.periodCoverage.timeZone !== codexView.periodCoverage.timeZone)) this.clearProjectChartRuntime(true, 'codex');
    if (!providerAvailability.codex) this.invalidateAchievementEvidence('codex');
    if ((this.codexView && !codexView) ||
        (codexView && this.codexView &&
          codexView.periodCoverage.timeZone !== this.codexView.periodCoverage.timeZone) ||
        !this.setting<boolean>('enableAchievements', true)) this.achievementNoticeBaseline.reset();
    if (!awardEvidenceCurrent) this.invalidateAchievementEvidence('codex');
    else if (codexView?.currentManifestVerified === true && this.revokedAchievementEvidence.delete('codex')) {
      this.achievementHourCache = undefined;
    }
    const nextCodexSharingSig = this.codexSharingSignature(codexView);
    if (this.codexView?.daily !== codexView?.daily && nextCodexSharingSig !== this.lastCodexSharingSignature) {
      this.invalidateSharingCaches();
    }
    this.lastCodexSharingSignature = nextCodexSharingSig;
    if (codexView?.currentManifestVerified && codexView !== this.codexView) this.revokedAnnualSources.delete('codex');
    this.codexView = codexView;
    this.codexAchievementSignals = codexAchievementSignals ?? {
      modelCount: 0, efforts: [], familyRootCounts: { astra: 0, sol: 0, luna: 0 },
    };
    this.codexInsights = codexView ? insights : emptyCodexScopedInsights();
    this.codexLoading = providerAvailability.codexLoading ?? false;
    this.codexProgress = providerAvailability.codexProgress ?? null;
    this.providerAvailability = {
      claude: providerAvailability.claude,
      codex: providerAvailability.codex,
      codexData: providerAvailability.codexData ?? providerAvailability.codex,
      antigravity: providerAvailability.antigravity ?? this.providerAvailability.antigravity,
      antigravityData: providerAvailability.antigravityData ?? this.providerAvailability.antigravityData,
    };
    this.scheduleAdviceComparisonProduction();
    this.normalizeCurrentProvider();
    if (this.panel && !options?.deferRender) {
      this.updateWebview();
    }
  }

  updateAntigravityData(
    antigravityView: AntigravityUsageView | null,
    providerAvailability: {
      antigravity: boolean;
      antigravityData?: boolean;
      antigravityLoading?: boolean;
      antigravityProgress?: AntigravityIndexProgress | null;
    },
    snapshot: AntigravityProviderSnapshot | null = null,
    evidenceTrusted = true,
  ): void {
    const prevIndex = this.antigravitySnapshot?.index;
    const nextAgSharingSig = this.antigravitySharingSignature(antigravityView);
    if (this.antigravityView?.dailyForHeatmap !== antigravityView?.dailyForHeatmap &&
        nextAgSharingSig !== this.lastAntigravitySharingSignature) {
      this.invalidateSharingCaches();
    }
    this.lastAntigravitySharingSignature = nextAgSharingSig;
    // The dashboard may show a restored checkpoint before its first verification.
    // A later refresh can still use the last verified days from the same index.
    if (snapshot?.index !== prevIndex || this.annualAntigravityPending) {
      this.annualAntigravityPending = !!snapshot && !evidenceTrusted;
      if (snapshot && evidenceTrusted) this.revokedAnnualSources.delete('antigravity');
    }
    this.antigravityView = antigravityView;
    if (prevIndex && (!snapshot || !providerAvailability.antigravity ||
        prevIndex.salt !== snapshot.index.salt || (this.antigravitySnapshot?.projectLabels && !snapshot.projectLabels))) {
      this.clearProjectChartRuntime(true, 'antigravity');
    }
    this.antigravitySnapshot = snapshot;
    this.antigravityLoading = providerAvailability.antigravityLoading ?? false;
    this.antigravityProgress = providerAvailability.antigravityProgress ?? null;
    this.providerAvailability = {
      ...this.providerAvailability,
      antigravity: providerAvailability.antigravity,
      antigravityData: providerAvailability.antigravityData ?? Boolean(antigravityView && antigravityView.allTime.totals.processed > 0),
    };
    if (!evidenceTrusted) {
      this.invalidateAchievementEvidence('antigravity');
    } else if (snapshot?.index) {
      this.revokedAchievementEvidence.delete('antigravity');
    }
    if (prevIndex !== snapshot?.index) {
      this.achievementHourCache = undefined;
      this.achievementCalendarCache = undefined;
      this.achievementHistoryCache = undefined;
    }
    this.normalizeCurrentProvider();
    if (this.currentProvider === 'antigravity' && !this.isDashboardTabAllowed(this.currentTab)) {
      this.currentTab = 'overview';
    }
    if (this.panel) {
      this.updateWebview();
    }
  }

  updateAntigravityProgress(progress: AntigravityIndexProgress): void {
    this.antigravityProgress = progress;
    if (this.panel && this.currentProvider === 'antigravity') {
      if (this.panel.visible === false) {
        this.pendingUpdateWhileHidden = true;
        return;
      }
      void this.panel.webview.postMessage({
        command: 'antigravityIndexProgress',
        text: this.antigravityProgressText(progress),
      });
    }
  }

  updateAntigravityWeeklyQuotaHistory(history: WeeklyQuotaObservation[]): void {
    const changed = JSON.stringify(history) !== JSON.stringify(this.antigravityWeeklyQuotaHistory);
    if (!changed) return;
    this.antigravityWeeklyQuotaHistory = history.map((item) => ({ ...item }));
    if (this.panel && !this.isLoading && this.setting<boolean>('dashboardAutoRefresh', true)) {
      this.updateWebview();
    }
  }

  updateCodexProgress(progress: CodexRenderProgress): void {
    this.codexProgress = progress;
    if (this.panel && this.currentProvider === 'codex') {
      if (this.panel.visible === false) {
        this.pendingUpdateWhileHidden = true;
        return;
      }
      void this.panel.webview.postMessage({
        command: 'codexIndexProgress',
        text: this.codexProgressText(progress),
      });
    }
  }

  /** Non-rendering revocation: stale display data is useful but is not new award proof. */
  invalidateAchievementEvidence(provider: SettingProvider): void {
    if (provider === 'claude') {
      this.calibratedSessionHistory=undefined;this.achievementHistoryCache=undefined;this.achievementHistoryAnnotations={};
      this.claudeUsageObservationEpoch += 1;
      this.claudeAchievementObservation = undefined;
      this.claudeAchievementObservedThrough = undefined;
      this.acceptedClaudeAchievement = undefined;
    }
    if (provider === 'codex') {
      this.codexUsageObservationEpoch += 1;
      this.codexAchievementObservation = undefined;
      this.codexAchievementObservedThrough = undefined;
      this.acceptedCodexAchievement = undefined;
    }
    // A failed provider must not erase another provider's independently proven
    // receipt waiting for durable storage. Its own guard has already retired.
    for (const [id, receipt] of this.usageAchievementReceipts) {
      if (!receipt.guard()) this.usageAchievementReceipts.delete(id);
    }
    if (this.revokedAchievementEvidence.has(provider)) return;
    this.revokedAchievementEvidence.add(provider);
    this.achievementNoticeBaseline.reset(provider === 'claude'
      ? ['claude-usage', 'claude-calendar', 'combined-usage', 'combined-calendar', 'hours']
      : provider === 'antigravity'
        ? ['antigravity-usage', 'antigravity-calendar', 'combined-usage', 'combined-calendar', 'hours']
        : ['codex-lineage', 'codex-tokens', 'codex-calendar', 'combined-usage', 'combined-calendar', 'hours']);
    this.usageAchievementEvidenceEpoch += 1;
    for (const id of this.pendingAchievementGrants) {
      if (!this.isPluginAchievement(id)) this.pendingAchievementGrants.delete(id);
    }
    for (const id of this.pendingAchievementNotice) {
      if (!this.isPluginAchievement(id)) this.pendingAchievementNotice.delete(id);
    }
    this.achievementHourCache = undefined;
    this.achievementCalendarCache = undefined;
    this.achievementFableCache = undefined;
  }

  updateRefreshState(provider: SettingProvider, state: { failed: boolean; lastSuccessfulAt?: number }): void {
    if (state.failed) this.invalidateAchievementEvidence(provider);
    const previous = this.refreshStates[provider];
    if (previous?.failed === state.failed && previous?.lastSuccessfulAt === state.lastSuccessfulAt) return;
    this.refreshStates[provider] = { ...state };
    this.syncAnnualReview();
    if (this.panel?.visible === false) {
      this.pendingUpdateWhileHidden = true;
      return;
    }
    if (this.panel) void this.panel.webview.postMessage({
      command: 'dashboardRefreshState', provider, text: this.refreshStateText(provider),
    });
  }

  private refreshStateText(provider: SettingProvider): string {
    return overviewPanel.refreshStateText.call(this.host(), provider);
  }

  renderRefreshState(): string {
    return overviewPanel.renderRefreshState.call(this.host());
  }

  /**
   * Receive privacy-reviewed provider contracts from the extension host. This
   * deliberately does not trigger a render: syncProviderUi immediately follows
   * it with updateProviderData, so one data refresh still produces one paint.
   */
  updateAdviceEffectivenessData(states: AdviceEffectivenessProviderStates): void {
    for (const provider of ['claude', 'codex'] as const) {
      const previous = this.adviceEffectivenessStates[provider];
      const next = states[provider];
      if (!previous || !next) {
        this.clearPreparedAdviceSnapshots(provider);
        continue;
      }
      const unchanged =
        this.adviceSourceRevision(previous) === this.adviceSourceRevision(next);
      if (!unchanged) {
        this.clearPreparedAdviceSnapshots(provider);
        continue;
      }
      // Keep a strictly parsed remote recommendation across ordinary refreshes
      // of the same materialized source revision. Evidence remains host-owned.
      if (previous.contract.provenance.generatedBy.kind === 'remote-model') {
        next.contract = previous.contract;
      }
    }
    this.adviceEffectivenessStates = states;
  }

  invalidatePreparedAiRequests(): void {
    this.adviceConsentGeneration += 1;
    this.clearPreparedAdviceSnapshots();
    this.discardPreparedOptimizer();
  }

  setLoading(loading: boolean): void {
    this.isLoading = loading;
    if (this.panel) {
      this.updateWebview();
    }
  }

  setClaudeQuotaMeta(
    fiveHourBurn?: ClaudeFiveHourBurnEstimate | null,
    credentialStatus?: ClaudeCredentialStatus | null,
  ): void {
    if (fiveHourBurn !== undefined) this.claudeFiveHourBurn = fiveHourBurn;
    if (credentialStatus !== undefined) this.claudeCredentialStatus = credentialStatus;
  }

  /** Receive quota utilisation (decoupled from local data; see extension.ts). */
  updateQuota(
    usageLimits: ClaudeApiUsageResponse | null,
    fiveHourBurn?: ClaudeFiveHourBurnEstimate | null,
    credentialStatus?: ClaudeCredentialStatus | null,
  ): void {
    const hasMeta = fiveHourBurn !== undefined || credentialStatus !== undefined;
    if (!usageLimits && !hasMeta) {
      return;
    }
    const nextLimits = usageLimits ?? (hasMeta ? null : this.usageLimits);
    const nextBurn = fiveHourBurn !== undefined ? fiveHourBurn : this.claudeFiveHourBurn;
    const nextCred = credentialStatus !== undefined ? credentialStatus : this.claudeCredentialStatus;
    const changed =
      JSON.stringify(nextLimits) !== JSON.stringify(this.usageLimits) ||
      JSON.stringify(nextBurn) !== JSON.stringify(this.claudeFiveHourBurn) ||
      JSON.stringify(nextCred) !== JSON.stringify(this.claudeCredentialStatus);
    if (!changed) return;
    this.usageLimits = nextLimits;
    this.claudeFiveHourBurn = nextBurn;
    this.claudeCredentialStatus = nextCred;
    // Re-render only on change so the cheap quota poll doesn't redraw the
    // dashboard (and reset scroll position) every tick.
    if (changed && this.panel && !this.isLoading && this.setting<boolean>('dashboardAutoRefresh', true)) {
      this.updateWebview();
    }
  }

  /** Existing refresh callbacks only: this patch can withdraw stale forecasts
   * even while dashboard auto-refresh is paused. No timer, fetch or persistence.
   */
  updateQuotaPace(snapshot: QuotaPaceAdapterSnapshot | null, usage?: ClaudeApiUsageResponse | null): void {
    const enabled = this.setting<boolean>('showWeeklyQuotaPace', false) === true &&
      this.setting<boolean>('usageLimitTracking', true) === true;
    this.claudeQuotaPaceSnapshot = enabled ? snapshot : null;
    if (!enabled && this.lastWeeklyQuotaPaceHtml === undefined) return;
    if (enabled && usage !== undefined) this.usageLimits = usage;
    if (this.panel?.visible === false) {
      this.pendingUpdateWhileHidden = true;
      return;
    }
    const html = this.currentProvider === 'compare' ? '' : this.renderWeeklyQuotaPace(this.currentProvider);
    if (html === this.lastWeeklyQuotaPaceHtml) return;
    this.lastWeeklyQuotaPaceHtml = html;
    if (this.panel) void Promise.resolve(this.panel.webview.postMessage({
      command: 'weeklyQuotaPace', documentId: this.dashboardDocumentId,
      provider: this.currentProvider, html,
    })).catch(() => undefined);
  }

  private renderWeeklyQuotaPace(provider: SettingProvider): string {
    return overviewPanel.renderWeeklyQuotaPace.call(this.host(), provider);
  }

  /** Sanitized weekly quota observations, persisted per Claude profile by the
   * extension host. No OAuth data or account identity enters the webview. */
  updateWeeklyQuotaHistory(history: WeeklyQuotaObservation[]): void {
    const changed = JSON.stringify(history) !== JSON.stringify(this.claudeWeeklyQuotaHistory);
    if (!changed) return;
    this.claudeWeeklyQuotaHistory = history.map((item) => ({ ...item }));
    if (changed && this.panel && !this.isLoading && this.setting<boolean>('dashboardAutoRefresh', true)) {
      this.updateWebview();
    }
  }

  private lastRenderedQuotaBanner?: { provider: SettingProvider; html: string };
  private lastRenderedTabPanel?: { provider: SettingProvider; tab: string; html: string };

  /** Quota-guard banner: warns before starting a workflow run on a nearly
   * exhausted 5-hour window. Threshold via workflowQuotaWarnPercent (0 = off);
   * dismissible per window-session. Status bar stays untouched. */
  setBudgetSummary(summary: WebviewBudgetSummary): void {
    if (isDeepStrictEqual(this.budgetSpendSummary, summary)) return;
    this.budgetSpendSummary = summary;
    this.dataPanelCache?.clear();
    if (this.panel && this.panel.visible !== false && this.currentTab === 'overview') {
      this.updateWebview();
    }
  }

  renderBudgetProgressCard(): string {
    return overviewPanel.renderBudgetProgressCard.call(this.host());
  }

  public async exportUsageDataInteractive(
    dataset: UsageExportDataset,
    format: UsageExportFormat,
  ): Promise<void> {
    const nav = I18n.t.dashboardNavigation;
    let activeProvider = this.currentProvider;
    if (activeProvider === 'compare' && dataset !== 'compare') {
      const providers = I18n.t.providers;
      const choices = [
        { label: providers.claude, value: 'claude' as const },
        { label: providers.codexBeta, value: 'codex' as const },
        { label: providers.antigravityBeta, value: 'antigravity' as const },
      ].filter(({ value }) => this.providerAvailability[value]);
      if (!choices.length) {
        void vscode.window.showInformationMessage(nav.exportEmpty);
        return;
      }
      const choice = await vscode.window.showQuickPick(choices);
      if (!choice) return;
      activeProvider = choice.value;
    }
    if (dataset !== 'compare' && activeProvider === 'claude' && (this.error || !this.providerAvailability.claude)) {
      void vscode.window.showInformationMessage(nav.exportEmpty);
      return;
    }
    const tz = I18n.getTimezone();
    const range = this.globalTimeRange ?? 'today';
    const now = Date.now();

    let payload;
    if (dataset === 'compare') {
      const daily = this.dailyDataForEveryDay.length
        ? this.dailyDataForEveryDay
        : this.dailyDataForRolling30Days;
      const compareProjections = projectComparison(range, tz, {
        claude: this.providerAvailability.claude || this.allTimeData
          ? {
              daily,
              allTime: daily.length ? undefined : this.allTimeData,
              records: this.allRecords,
              sessions: this.sessionBreakdown,
              timeZone: this.achievementCalendarTimeZone,
            }
          : undefined,
        codex: this.codexView,
        antigravity: this.antigravityView,
      }, now);
      payload = buildUsageExport({
        dataset: 'compare',
        format,
        provider: 'compare',
        range,
        timeZone: tz,
        now,
        compareProjections,
      });
    } else if (activeProvider === 'codex') {
      const projected = this.getCodexRange(
        dataset === 'sessions' ? 'sessions' : dataset === 'projects' ? 'workspaces' : 'overview',
        'export',
      );
      payload = buildUsageExport({
        dataset,
        format,
        provider: 'codex',
        range,
        timeZone: tz,
        now,
        dailyRows: (projected?.daily ?? []).map((row) => ({
          date: row.day,
          provider: 'codex',
          estimatedUsd: row.apiEquivalent.pricedTokens > 0 ? row.apiEquivalent.equivalentUsd : null,
          freshTokens: row.total.fresh,
          outputTokens: row.total.output,
          cacheReadTokens: row.total.cachedInput,
          cacheWriteTokens: null,
          totalTokens: row.total.processed,
          messagesOrTurns: null,
          threads: row.threads,
        })),
        sessionRows: (projected?.sessions ?? []).map((s) => ({
          provider: 'codex',
          projectName: s.projectName ?? I18n.t.providers.codex.unidentifiedProject,
          models: s.models,
          lastActiveIso: s.observedAt > 0 ? new Date(s.observedAt).toISOString() : '',
          durationMs: s.durationMs,
          estimatedUsd: s.apiEquivalent && s.apiEquivalent.pricedTokens > 0 ? s.apiEquivalent.equivalentUsd : null,
          totalTokens: s.total.processed,
          cacheHitRatePct: s.total.input > 0 ? Math.min(100, (s.total.cachedInput / s.total.input) * 100) : null,
        })),
        projectRows: (projected?.projects ?? []).map((p) => {
          const projectCost = summarizeEquivalentCostBreakdowns(
            p.scope.models.map(({ key, totals }) =>
              equivalentCostBreakdownFromProviderTokens(key, {
                inputTotal: totals.input,
                cachedInput: totals.cachedInput,
                outputTotal: totals.output,
                reasoningOutput: totals.reasoning,
              }),
            ),
            p.scope.total.processed,
          );
          return {
            provider: 'codex',
            projectName: p.name ?? I18n.t.providers.codex.unidentifiedProject,
            sessions: p.threadCount,
            estimatedUsd: projectCost.pricedTokens > 0 ? projectCost.equivalentUsd : null,
            freshTokens: p.scope.total.fresh,
            outputTokens: p.scope.total.output,
            cacheReadTokens: p.scope.total.cachedInput,
            totalTokens: p.scope.total.processed,
          };
        }),
      });
    } else if (activeProvider === 'antigravity') {
      const projected = this.getAntigravityRange(
        dataset === 'sessions' ? 'sessions' : dataset === 'projects' ? 'workspaces' : 'overview',
        'export',
      );
      payload = buildUsageExport({
        dataset,
        format,
        provider: 'antigravity',
        range,
        timeZone: tz,
        now,
        dailyRows: (projected?.daily ?? []).map((row) => ({
          date: row.day,
          provider: 'antigravity',
          estimatedUsd: row.apiEquivalent.pricedTokens > 0 ? row.apiEquivalent.equivalentUsd : null,
          freshTokens: row.totals.fresh,
          outputTokens: row.totals.output,
          cacheReadTokens: row.totals.cachedInput,
          cacheWriteTokens: null,
          totalTokens: row.totals.processed,
          messagesOrTurns: row.totals.turns,
        })),
        sessionRows: (projected?.sessions ?? []).map((s) => ({
          provider: 'antigravity',
          projectName: antigravityPanels.antigravityProjectLabel(s.projectName),
          models: s.models,
          lastActiveIso: s.lastTimestamp > 0 ? new Date(s.lastTimestamp).toISOString() : '',
          durationMs: s.durationMs,
          estimatedUsd: s.apiEquivalent.pricedTokens > 0 ? s.apiEquivalent.equivalentUsd : null,
          totalTokens: s.totals.processed,
          cacheHitRatePct: s.totals.input > 0 ? Math.min(100, s.cacheHitRate * 100) : null,
        })),
        projectRows: (projected?.projects ?? []).map((p) => ({
          provider: 'antigravity',
          projectName: antigravityPanels.antigravityProjectLabel(p.attributed ? p.name : undefined),
          sessions: p.sessions,
          estimatedUsd: p.apiEquivalent.pricedTokens > 0 ? p.apiEquivalent.equivalentUsd : null,
          freshTokens: p.totals.fresh,
          outputTokens: p.totals.output,
          cacheReadTokens: p.totals.cachedInput,
          totalTokens: p.totals.processed,
        })),
      });
    } else {
      const projected = this.getClaudeRange(
        dataset === 'sessions' ? 'sessions' : dataset === 'projects' ? 'workspaces' : 'overview',
        'export',
      );
      payload = buildUsageExport({
        dataset,
        format,
        provider: 'claude',
        range,
        timeZone: tz,
        now,
        dailyRows: projected.daily.map((row) => ({
          date: row.date,
          provider: 'claude',
          estimatedUsd: row.data.totalCost,
          freshTokens: row.data.totalInputTokens + row.data.totalOutputTokens,
          outputTokens: row.data.totalOutputTokens,
          cacheReadTokens: row.data.totalCacheReadTokens,
          cacheWriteTokens: row.data.totalCacheCreationTokens,
          totalTokens:
            row.data.totalInputTokens +
            row.data.totalOutputTokens +
            row.data.totalCacheCreationTokens +
            row.data.totalCacheReadTokens,
          messagesOrTurns: row.data.messageCount,
        })),
        sessionRows: projected.sessions.map((s) => {
          const denom =
            s.data.totalInputTokens + s.data.totalCacheCreationTokens + s.data.totalCacheReadTokens;
          return {
            provider: 'claude',
            projectName: s.projectName,
            models: Object.keys(s.data.modelBreakdown),
            lastActiveIso: s.endTime.toISOString(),
            durationMs: Math.max(0, s.endTime.getTime() - s.startTime.getTime()),
            estimatedUsd: s.data.totalCost,
            totalTokens:
              s.data.totalInputTokens +
              s.data.totalOutputTokens +
              s.data.totalCacheCreationTokens +
              s.data.totalCacheReadTokens,
            cacheHitRatePct: denom > 0 ? (s.data.totalCacheReadTokens / denom) * 100 : null,
          };
        }),
        projectRows: projected.projects.map((g) => ({
          provider: 'claude',
          projectName: g.groupName,
          sessions: g.sessionCount,
          estimatedUsd: g.data.totalCost,
          freshTokens: g.data.totalInputTokens + g.data.totalOutputTokens,
          outputTokens: g.data.totalOutputTokens,
          cacheReadTokens: g.data.totalCacheReadTokens,
          totalTokens:
            g.data.totalInputTokens +
            g.data.totalOutputTokens +
            g.data.totalCacheCreationTokens +
            g.data.totalCacheReadTokens,
        })),
      });
    }

    if (payload.rowCount === 0) {
      void vscode.window.showInformationMessage(nav.exportEmpty);
      return;
    }
    const baseDir = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath ?? os.homedir();
    const targetUri = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(path.join(baseDir, payload.filename)),
      filters: format === 'csv' ? { CSV: ['csv'] } : { JSON: ['json'] },
    });
    if (!targetUri) return;
    try {
      await vscode.workspace.fs.writeFile(targetUri, Buffer.from(payload.content, 'utf8'));
    } catch (error) {
      void vscode.window.showErrorMessage(
        `${I18n.t.statusBar.error}: ${error instanceof Error ? error.message : String(error)}`,
      );
      return;
    }
    const doneText = nav.exportDone
      .replace('{rows}', I18n.formatNumber(payload.rowCount))
      .replace('{file}', path.basename(targetUri.fsPath));
    void vscode.window.showInformationMessage(doneText);
  }

  private postPortabilityStatus(text: string, isError = false, imported = false): void {
    void this.panel?.webview.postMessage({
      command: 'settingsPortabilityStatus',
      text,
      isError,
      imported,
    });
  }

  private settingsTransferInProgress = false;

  private async readPreferencesFile(filePath: string): Promise<string> {
    const file = await open(filePath, fsConstants.O_RDONLY |
      (fsConstants.O_NOFOLLOW ?? 0) | (fsConstants.O_NONBLOCK ?? 0));
    try {
      const stat = await file.stat();
      if (!stat.isFile() || stat.size > MAX_SETTINGS_IMPORT_BYTES) {
        throw new Error('Invalid settings backup file');
      }
      // Check bytes as well as the initial size, in case the file grows during the read.
      const buffer = Buffer.alloc(MAX_SETTINGS_IMPORT_BYTES + 1);
      let length = 0;
      while (length < buffer.length) {
        const { bytesRead } = await file.read(buffer, length, buffer.length - length);
        if (!bytesRead) break;
        length += bytesRead;
      }
      if (length > MAX_SETTINGS_IMPORT_BYTES) throw new Error('Settings backup exceeds size limit');
      return new TextDecoder('utf-8', { fatal: true }).decode(buffer.subarray(0, length));
    } finally {
      await file.close();
    }
  }

  private openExtensionRatePage(): void {
    const isVsCode = vscode.env.uriScheme === 'vscode' || vscode.env.uriScheme === 'vscode-insiders';
    const target = isVsCode
      ? 'https://marketplace.visualstudio.com/items?itemName=growthjack.claude-code-usage&ssr=false#review-details'
      : 'https://open-vsx.org/extension/GrowthJack/claude-code-usage/reviews';
    void vscode.env.openExternal(vscode.Uri.parse(target));
  }

  private async shareSettingsSetup(): Promise<void> {
    const store = this.settings;
    if (!store) return;
    const ux = I18n.t.settingsUx;
    try {
      const exported = store.exportPreferences();
      const snippet = [
        '# Claude Code Usage — Setup',
        'VS Code Marketplace: https://marketplace.visualstudio.com/items?itemName=growthjack.claude-code-usage',
        'Open VSX (Cursor / Windsurf / Antigravity): https://open-vsx.org/extension/GrowthJack/claude-code-usage',
        'GitHub: https://github.com/ClaudeCodeUsage/ClaudeCodeUsage',
        '',
        '```json',
        exported.trim(),
        '```',
      ].join('\n');
      await vscode.env.clipboard.writeText(snippet);
      this.postPortabilityStatus(ux.shareSetupDone);
      void vscode.window.showInformationMessage(ux.shareSetupDone);
    } catch {
      this.postPortabilityStatus(ux.exportSettingsFailed, true);
    }
  }

  private async transferSettings(direction: 'import' | 'export'): Promise<void> {
    const store = this.settings;
    if (!store || this.settingsTransferInProgress) return;
    this.settingsTransferInProgress = true;
    const ux = I18n.t.settingsUx;
    const filters = { JSON: ['json'] };
    let applying = false;
    try {
      const uri = direction === 'export'
        ? await vscode.window.showSaveDialog({
            filters, saveLabel: ux.exportSettings,
            defaultUri: vscode.Uri.file(path.join(os.homedir(), 'claude-code-usage-settings.json')),
          })
        : (await vscode.window.showOpenDialog({ filters, openLabel: ux.importSettings, canSelectMany: false }))?.[0];
      if (!uri) return;
      if (uri.scheme !== 'file' || path.extname(uri.fsPath).toLowerCase() !== '.json') {
        throw new Error('Expected local JSON');
      }
      if (direction === 'export') {
        await writeFile(uri.fsPath, store.exportPreferences(), { flag: 'wx', mode: 0o600 });
        this.postPortabilityStatus(ux.exportSettingsDone);
        void vscode.window.showInformationMessage(ux.exportSettingsDone);
        return;
      }

      const backup = await this.readPreferencesFile(uri.fsPath);
      const count = await store.importPreferences(backup, async (changes, excluded) => {
        const detail = excluded > 0 ? ux.importSettingsSkippedNote.replace('{skipped}', String(excluded)) : undefined;
        if (!changes) {
          this.postPortabilityStatus(detail ? ux.importSettingsNoChanges + ' ' + detail : ux.importSettingsNoChanges);
          return false;
        }
        const apply = I18n.t.dashboardNavigation.apply;
        const prompt = ux.importSettingsConfirm.replace('{count}', String(changes));
        const choice = await vscode.window.showWarningMessage(prompt, { modal: true, detail }, apply);
        applying = choice === apply;
        return applying;
      });
      if (count === 0) return;
      const done = ux.importSettingsDone.replace('{count}', String(count));
      this.postPortabilityStatus(done, false, true);
      void vscode.window.showInformationMessage(done);
    } catch {
      // Never expose paths or raw backend messages in a webview or notification.
      const failure = direction === 'export' ? ux.exportSettingsFailed
        : applying ? ux.importSettingsFailed : ux.importSettingsInvalid;
      this.postPortabilityStatus(failure, true);
      void vscode.window.showErrorMessage(failure);
    } finally {
      this.settingsTransferInProgress = false;
      if (applying) {
        // Re-read effective settings even after a rollback or storage failure.
        if (!store.get<boolean>('enableAchievements') || !store.get<boolean>('enableShareCard')) {
          this.acceptedAchievementPreview.clear();
        }
        if (!store.get<boolean>('enableShareCard')) this.sharingWorkspaceRequested = false;
        this.dataPanelCache.clear();
        this.onSettingsChanged?.();
      }
    }
  }

  private renderQuotaBanner(provider: SettingProvider = 'claude'): string {
    const html = overviewPanel.renderQuotaBanner.call(this.host(), provider);
    this.lastRenderedQuotaBanner = { provider, html };
    return html;
  }

  // Last HTML pushed to the webview. Assigning panel.webview.html triggers a
  // full reload (re-parse + re-run the inline script + reset scroll), which is
  // the heaviest recurring cost during active sessions. Skip it when the render
  // is byte-identical — nothing visible would change anyway.
  private lastHtml: string = '';

  private dashboardLivePatchFor(html: string): DashboardLivePatch | undefined {
    return computeDashboardLivePatch(
      html,
      this.currentProvider,
      this.currentTab,
      claudeHourlyDisplayDto(this.hourlyDataForRolling30DaysByDay),
      this.activeAdviceSnapshotIds(),
    );
  }

  private computeShellStructureKey(): string | undefined {
    return htmlShell.computeShellStructureKey.call(this.host());
  }

  private renderDashboardTabContent(provider: SettingProvider, tab: string): string {
    const html = htmlShell.renderDashboardTabContent.call(this.host(), provider, tab);
    this.lastRenderedTabPanel = { provider, tab, html };
    return html;
  }

  private claudeHoursForTab(
    provider: 'claude' | 'codex' | 'antigravity' | 'compare',
    tab: string,
  ): ReturnType<typeof claudeHourlyDisplayDto> {
    if (provider === 'claude' && tab === 'overview' && this.globalTimeRange !== 'today') {
      return claudeHourlyDisplayDto(this.hourlyDataForRolling30DaysByDay);
    }
    return {};
  }

  private getTimeRangeBounds() {
    return resolveGlobalTimeRange(this.globalTimeRange ?? 'today', I18n.getTimezone());
  }

  private getClaudeRange(section: RangeSection, purpose: 'dashboard' | 'export' = 'dashboard') {
    return projectClaudeRange({
      daily: this.dailyDataForEveryDay.length ? this.dailyDataForEveryDay : this.dailyDataForRolling30Days,
      allTime: this.allTimeData,
      timeZone: this.achievementCalendarTimeZone,
      records: this.allRecords,
      hours: {
        ...this.hourlyDataForRolling30DaysByDay,
        [dayKeyInZone(new Date(Date.now()), I18n.getTimezone())]: this.hourlyDataForToday,
      },
      sessions: this.sessionBreakdown,
      projects: this.projectBreakdown,
      branches: this.branchBreakdown,
      workflows: this.workflowBreakdown,
      groupingMode: this.setting<'git' | 'flat' | 'folder'>('projectGroupingMode', 'git'),
    }, this.getTimeRangeBounds(), I18n.getTimezone(), section, purpose);
  }

  getCodexRange(section: RangeSection, purpose: 'dashboard' | 'export' = 'dashboard') {
    return this.codexView ? projectCodexRange(this.codexView, this.getTimeRangeBounds(), section, purpose) : undefined;
  }

  getAntigravityRange(section: RangeSection, purpose: 'dashboard' | 'export' = 'dashboard') {
    return this.antigravityView
      ? projectAntigravityRange(this.antigravityView, this.getTimeRangeBounds(), section, purpose)
      : undefined;
  }

  renderSelectedRangeOverview(provider: SettingProvider): string {
    return overviewPanel.renderMonthData.call(this.host(), provider, true);
  }

  private selectTimeRange(range: GlobalTimeRange): boolean {
    if (isDeepStrictEqual(this.globalTimeRange, range)) return false;
    this.globalTimeRange = range;
    this.uiStateMirror = { ...this.uiStateMirror, timeRange: range };
    return true;
  }

  private applyDashboardRoute(tab: string, timeRange?: unknown, workspaceTab?: unknown): boolean {
    const route = resolveDashboardRoute(tab);
    this.currentTab = this.currentProvider === 'compare' ? 'all' : route?.tab ?? 'overview';
    const range = (this.currentProvider !== 'compare' ? route?.timeRange : undefined) ??
      normalizeGlobalTimeRange(timeRange);
    const changedRange = range ? this.selectTimeRange(range) : false;
    const nextWorkspaceTab = route?.subTab ?? (isWorkspaceTab(workspaceTab) ? workspaceTab : this.workspaceTab);
    const next = this.currentProvider === 'claude' ? nextWorkspaceTab : 'projects';
    const changedWorkspace = next !== this.workspaceTab;
    this.workspaceTab = next;
    return changedRange || changedWorkspace;
  }

  private normalizeActiveTabForProvider(provider: SettingProvider): string {
    if (!this.isDashboardTabAllowed(this.currentTab)) this.currentTab = 'overview';
    this.applyDashboardRoute(this.currentTab);
    if (this.currentTab === 'insights' && !htmlShell.isContentTabEnabled(this.host(), provider)) {
      this.currentTab = 'overview';
    }
    return this.currentTab;
  }

  private replaceDocumentAfterPatchFailure(pending: PendingDashboardLivePatch): void {
    if (!this.panel || this.pendingDashboardLivePatch?.revision !== pending.revision) return;
    this.pendingDashboardLivePatch = undefined;
    this.scheduledDashboardLivePatch = undefined;
    this.webviewClientReady = false;
    this.achievementNoticeInFlight = undefined;
    this.lastHtml = '';
    this.updateWebview();
  }

  private scheduleDashboardLivePatch(pending: PendingDashboardLivePatch): void {
    this.scheduledDashboardLivePatch = pending;
    if (this.dashboardLivePatchSendScheduled) return;
    this.dashboardLivePatchSendScheduled = true;
    queueMicrotask(() => {
      this.dashboardLivePatchSendScheduled = false;
      const latest = this.scheduledDashboardLivePatch;
      this.scheduledDashboardLivePatch = undefined;
      if (
        !latest ||
        !this.panel ||
        this.panel.visible === false ||
        !this.webviewClientReady ||
        latest.revision !== this.dashboardLivePatchRevision
      ) {
        return;
      }
      const panel = this.panel;
      this.pendingDashboardLivePatch = latest;
      const payload: Record<string, unknown> = {
        command: 'dashboardDataPatch',
        documentId: this.dashboardDocumentId,
        provider: latest.provider,
        tab: latest.tab,
        revision: latest.revision,
        html: latest.panelHtml,
        claudeLast30HoursByDay: latest.claudeLast30HoursByDay,
        adviceSnapshotIds: latest.adviceSnapshotIds,
      };
      if (latest.mode) {
        payload.mode = latest.mode;
      }
      if (latest.panelId) {
        payload.panelId = latest.panelId;
      }
      if (latest.quotaBannerHtml !== undefined) {
        payload.quotaBannerHtml = latest.quotaBannerHtml;
      }
      if (latest.invalidateOtherTabs !== undefined) {
        payload.invalidateOtherTabs = latest.invalidateOtherTabs;
      }
      if (latest.hydration !== undefined) {
        payload.hydration = latest.hydration;
      }
      try {
        void Promise.resolve(panel.webview.postMessage(payload)).then((delivered) => {
          if (delivered === false) this.replaceDocumentAfterPatchFailure(latest);
        }, () => this.replaceDocumentAfterPatchFailure(latest));
      } catch {
        this.replaceDocumentAfterPatchFailure(latest);
      }
    });
  }

  private hydrateActiveTabPatch(): void {
    if (
      !this.panel ||
      this.panel.visible === false ||
      !this.webviewClientReady ||
      this.currentProvider === 'compare'
    ) {
      return;
    }
    this.updateWebview({ forceHydrateTab: true, hydration: true });
  }

  private activePanelPatchSignature(
    provider: SettingProvider,
    tab: string,
    panelHtml: string,
    quotaBannerHtml: string,
    adviceSnapshotIds: ReturnType<UsageWebviewProvider['activeAdviceSnapshotIds']>,
    hours: ReturnType<typeof claudeHourlyDisplayDto>,
  ): string {
    return createHash('sha256')
      .update(JSON.stringify([provider, tab, quotaBannerHtml, adviceSnapshotIds, hours]))
      .update(panelHtml)
      .digest('hex');
  }

  private updateWebview(options?: { forceHydrateTab?: boolean; hydration?: boolean; rangeOnly?: boolean }): void {
    if (!this.panel) return;
    if (this.panel.visible === false) {
      this.pendingUpdateWhileHidden = true;
      return;
    }
    this.pendingUpdateWhileHidden = false;
    this.syncAnnualReview();

    const shellKey = this.computeShellStructureKey();
    if (
      this.webviewClientReady &&
      shellKey !== undefined &&
      shellKey === this.lastShellStructureKey
    ) {
      if (this.currentProvider === 'compare') {
        const adviceSnapshotIds = this.activeAdviceSnapshotIds();
        const usageHtml = this.renderCompareUsage();
        if (options?.rangeOnly && this.scheduledDashboardLivePatch?.mode !== 'full') {
          this.lastCompareUsageHtml = usageHtml;
          this.scheduleDashboardLivePatch({
            mode: 'compare-range', provider: 'compare', tab: 'all',
            panelHtml: usageHtml,
            structureKey: shellKey, claudeLast30HoursByDay: {}, adviceSnapshotIds: {},
            revision: ++this.dashboardLivePatchRevision,
          });
          return;
        }
        const weeklyPanels = this.renderCompareWeeklyPanels();
        const compareMetaKey = this.compareMetaSignature(adviceSnapshotIds, weeklyPanels);
        if (
          !options?.forceHydrateTab &&
          this.scheduledDashboardLivePatch?.mode !== 'full' &&
          this.lastCompareMetaKey !== undefined &&
          compareMetaKey === this.lastCompareMetaKey
        ) {
          if (usageHtml === this.lastCompareUsageHtml) {
            return;
          }
          this.lastCompareUsageHtml = usageHtml;
          this.lastHtml = '';
          this.scheduleDashboardLivePatch({
            mode: 'compare-range',
            provider: 'compare',
            tab: 'all',
            panelHtml: usageHtml,
            structureKey: shellKey,
            claudeLast30HoursByDay: {},
            adviceSnapshotIds,
            revision: ++this.dashboardLivePatchRevision,
          });
          return;
        }
        const panelHtml = comparePanel.renderCodexCompare.call(this.host(), usageHtml, weeklyPanels);
        const patchKey = `compare|all|${panelHtml}|${JSON.stringify(adviceSnapshotIds)}`;
        this.lastCompareMetaKey = compareMetaKey;
        if (!options?.forceHydrateTab && patchKey === this.lastComparePatchKey) return;
        this.lastComparePatchKey = patchKey;
        this.lastCompareUsageHtml = usageHtml;
        this.lastHtml = '';
        const pending: PendingDashboardLivePatch = {
          mode: 'full',
          provider: 'compare',
          tab: 'all',
          panelHtml,
          structureKey: shellKey,
          claudeLast30HoursByDay: {},
          adviceSnapshotIds,
          revision: ++this.dashboardLivePatchRevision,
        };
        this.scheduleDashboardLivePatch(pending);
        return;
      }

      const provider: SettingProvider = this.currentProvider;
      const activeTab = this.normalizeActiveTabForProvider(provider);
      const panelHtml = this.renderDashboardTabContent(provider, activeTab);
      const quotaBannerHtml = this.renderQuotaBanner(provider);
      const adviceSnapshotIds = this.activeAdviceSnapshotIds();
      const claudeLast30HoursByDay = this.claudeHoursForTab(provider, activeTab);
      const patchKey = this.activePanelPatchSignature(provider, activeTab, panelHtml, quotaBannerHtml,
        adviceSnapshotIds, claudeLast30HoursByDay);
      const queued = this.scheduledDashboardLivePatch ?? this.pendingDashboardLivePatch;
      const previousKey = queued?.panelId === activeTab
        ? queued.signature
        : this.deliveredPanelPatchKeys.get(activeTab);
      if (!options?.forceHydrateTab && patchKey === previousKey) return;
      const isHydration = options?.hydration === true;
      this.lastHtml = '';
      // Hydration can overtake a pending live refresh while scrolling. The
      // newer payload must still invalidate panels rendered before that refresh.
      const invalidateOtherTabs = !isHydration ||
        this.scheduledDashboardLivePatch?.invalidateOtherTabs === true ||
        this.pendingDashboardLivePatch?.invalidateOtherTabs === true;
      const pending: PendingDashboardLivePatch = {
        mode: 'active-panel',
        signature: patchKey,
        panelId: activeTab,
        quotaBannerHtml,
        invalidateOtherTabs,
        hydration: isHydration,
        provider,
        tab: activeTab,
        panelHtml,
        structureKey: shellKey,
        claudeLast30HoursByDay,
        adviceSnapshotIds,
        revision: ++this.dashboardLivePatchRevision,
      };
      this.scheduleDashboardLivePatch(pending);
      return;
    }

    this.lastRenderedTabPanel = undefined;
    this.lastRenderedQuotaBanner = undefined;
    let html = this.getWebviewContent();
    if (html === this.lastHtml) {
      return;
    }
    this.pendingDashboardLivePatch = undefined;
    this.scheduledDashboardLivePatch = undefined;
    this.webviewClientReady = false;
    this.achievementNoticeInFlight = undefined;
    html = this.renewDashboardDocument(html);
    this.lastHtml = html;
    const nextShellKey = this.computeShellStructureKey();
    this.lastShellStructureKey = nextShellKey;
    const adviceSnapshotIds = this.activeAdviceSnapshotIds();
    this.lastComparePatchKey = undefined;
    if (nextShellKey === undefined || this.currentProvider !== 'compare') {
      this.lastCompareUsageHtml = undefined;
      this.lastCompareMetaKey = undefined;
    }
    this.deliveredPanelPatchKeys.clear();
    if (nextShellKey === undefined) {
      this.hydratedTabs.clear();
    } else if (this.currentProvider === 'compare') {
      this.hydratedTabs = new Set(['all']);
      const patch = this.dashboardLivePatchFor(html);
      this.lastComparePatchKey = patch
        ? `compare|all|${patch.panelHtml}|${JSON.stringify(adviceSnapshotIds)}`
        : undefined;
    } else {
      const provider: SettingProvider = this.currentProvider;
      const activeTab = this.currentTab;
      this.hydratedTabs = new Set([activeTab]);
      const renderedTab = this.lastRenderedTabPanel as
        | { provider: SettingProvider; tab: string; html: string }
        | undefined;
      const renderedBanner = this.lastRenderedQuotaBanner as
        | { provider: SettingProvider; html: string }
        | undefined;
      const panelHtml =
        renderedTab?.provider === provider && renderedTab?.tab === activeTab
          ? renderedTab.html
          : '';
      const quotaBannerHtml =
        renderedBanner?.provider === provider ? renderedBanner.html : '';
      this.deliveredPanelPatchKeys.set(activeTab, this.activePanelPatchSignature(
        provider, activeTab, panelHtml, quotaBannerHtml, adviceSnapshotIds,
        this.claudeHoursForTab(provider, activeTab),
      ));
    }
    this.panel.webview.html = html;
  }

  /** One runtime document identity; unchanged patches retain it, replacements retire it. */
  private renewDashboardDocument(html: string): string {
    this.annualClientReady = false;
    this.annualReview?.retire();
    this.activeConversationDrawer = undefined;
    this.dashboardDocumentId = randomBytes(24).toString('hex');
    this.apiHeatmapRequestSequence = 0;
    if (this.acceptedApiHeatmapPreview) this.acceptedApiHeatmapPreview.documentId = this.dashboardDocumentId;
    if (this.achievementUnreadPacket) this.achievementUnreadPacket = {
      ...this.achievementUnreadPacket, documentId: this.dashboardDocumentId,
    };
    return renewBootstrapDocumentId(html, this.dashboardDocumentId);
  }

  private isDashboardTabAllowed(tab: unknown): tab is string {
    return isDashboardTabAllowedForProvider(this.currentProvider, tab, this.setting<boolean>('enableAchievements', true));
  }

  private getWebviewContent(): string {
    // Data/privacy controls must remain reachable even when neither provider
    // has logs yet or a refresh is in progress.
    if (this.currentTab === 'settings' && this.currentProvider !== 'compare') {
      return this.getMainContent();
    }
    if (
      this.isLoading &&
      !(this.currentProvider === 'codex' && this.codexView) &&
      !(this.currentProvider === 'antigravity' && this.antigravityView)
    ) {
      return this.getLoadingContent();
    }

    if (this.error && !this.providerAvailability.codex && !this.providerAvailability.antigravity) {
      return this.getErrorContent();
    }

    if (
      !this.currentSessionData &&
      !this.todayData &&
      !this.rolling30DayData &&
      !this.providerAvailability.codex &&
      !this.providerAvailability.antigravity
    ) {
      return this.getNoDataContent();
    }

    return this.getMainContent();
  }

  private getLoadingContent(): string {
    return htmlShell.getLoadingContent.call(this.host());
  }

  private getErrorContent(): string {
    return htmlShell.getErrorContent.call(this.host());
  }

  private getNoDataContent(): string {
    return htmlShell.getNoDataContent.call(this.host());
  }

  renderProviderTabs(): string {
    return htmlShell.renderProviderTabs.call(this.host());
  }

  private apiHeatmapConfigFor(
    rangeInput: unknown,
    titleInput: unknown,
    paletteInput: unknown = 'academicViolet',
    customAccentInput: unknown = '#4f2f87',
    intensityModeInput: unknown = 'quantile',
    providerInput: unknown = 'both', metricInput: unknown = 'tokens', showAmountsInput: unknown = false,
    presentationInput: unknown = 'standard',
    showAttributionInput: unknown = true,
  ): ApiHeatmapConfig {
    const copy = combinedHeatmapUiCopy(I18n.getLocale());
    const fallbackTitle = providerInput === 'all' ? copy.allProvidersTitle : copy.defaultTitle;
    const title = sanitizeCombinedHeatmapTitle(titleInput, fallbackTitle);
    const timeZone = resolveTimeZone(I18n.getTimezone());
    const endDateISO = dayKeyInZone(new Date(), timeZone);
    const options: ApiHeatmapOptions = {
      endDateISO, title, range: normalizeCombinedHeatmapRange(rangeInput), timezone: timeZone,
      locale: I18n.getLocale(), currency: I18n.getCurrencyDisplay().code,
      palette: normalizeCombinedHeatmapPalette(paletteInput),
      customAccent: normalizeCombinedHeatmapAccent(customAccentInput),
      intensityMode: normalizeCombinedHeatmapIntensityMode(intensityModeInput),
      provider: providerInput === 'claude' ||
        providerInput === 'codex' ||
        providerInput === 'antigravity' ||
        providerInput === 'all'
        ? providerInput
        : 'both',
      metric: metricInput === 'apiEquivalent' ? 'apiEquivalent' : 'tokens', showAmounts: showAmountsInput === true,
      presentation: presentationInput === 'compact' ? 'compact' : 'standard',
      showAttribution: showAttributionInput !== false,
      claudeBackend: getPricingBackend(), dataRevision: this.apiHeatmapRevision,
      pricingRevision: (getPricingLastFetched()?.time ?? 0) + getPricingRevision(),
    };
    return normalizeApiHeatmapConfig(options);
  }

  private buildCombinedHeatmapArtifact(
    rangeInput: unknown, titleInput: unknown, paletteInput: unknown = 'academicViolet',
    customAccentInput: unknown = '#4f2f87', intensityModeInput: unknown = 'quantile',
    providerInput: unknown = 'both', metricInput: unknown = 'tokens', showAmountsInput: unknown = false,
    presentationInput: unknown = 'standard',
    showAttributionInput: unknown = true,
  ): ApiHeatmapArtifact & {title:string;range:CombinedHeatmapRange;endDateISO:string;hasData:boolean} {
    const config = this.apiHeatmapConfigFor(rangeInput,titleInput,paletteInput,customAccentInput,intensityModeInput,
      providerInput,metricInput,showAmountsInput,presentationInput,showAttributionInput);
    if (config.metric === 'apiEquivalent' && this.apiHeatmapPricingPending) throw new Error('Pricing refresh pending');
    if (((config.provider === 'claude' || config.provider === 'both' || config.provider === 'all') &&
          this.achievementCalendarTimeZone !== undefined &&
          resolveTimeZone(this.achievementCalendarTimeZone) !== config.timezone) ||
        ((config.provider === 'codex' || config.provider === 'both' || config.provider === 'all') &&
          this.codexView &&
          this.codexView.periodCoverage.timeZone !== config.timezone)) throw new Error('Stale daily timezone');
    const daily = buildApiHeatmapDaily(
      this.dailyDataForEveryDay,
      this.codexView?.daily ?? [],
      config,
      undefined,
      this.antigravityView?.dailyForHeatmap ?? [],
    );
    if (config.metric === 'apiEquivalent') {
      const claudeComplete = this.providerAvailability.claude && !this.error;
      const codexComplete = this.codexView?.currentManifestVerified === true &&
        this.codexView.periodCoverage.allTime?.complete === true &&
        this.codexView.periodCoverage.asOfDay === config.endDateISO;
      const antigravityComplete = this.antigravityView?.coverage.complete === true;
      for (const day of Object.values(daily)) {
        if (day.claude) (day as {claude:typeof day.claude}).claude = {...day.claude,sourceComplete:claudeComplete};
        if (day.codex) (day as {codex:typeof day.codex}).codex = {...day.codex,sourceComplete:codexComplete};
        if (day.antigravity) (day as {antigravity:typeof day.antigravity}).antigravity = {...day.antigravity,sourceComplete:antigravityComplete};
      }
    }
    const artifact = buildApiHeatmapArtifact(daily,config);
    const hasData = Object.values(daily).some(day => Object.values(day).some(row =>
      row && (row.tokens > 0 || config.metric === 'apiEquivalent' &&
        (row.pricingStatus !== 'empty' || row.sourceComplete === false))));
    return {...artifact,title:config.title,range:config.range,endDateISO:config.endDateISO,hasData};
  }

  private acceptApiHeatmapArtifact(artifact: ReturnType<UsageWebviewProvider['buildCombinedHeatmapArtifact']>) {
    const previous = this.acceptedApiHeatmapPreview;
    if (previous?.artifact.cacheKey === artifact.cacheKey && previous.documentId === this.dashboardDocumentId) return previous;
    const accepted = {id:randomBytes(24).toString('hex'),documentId:this.dashboardDocumentId,artifact,
      sources:[this.dailyDataForEveryDay,this.codexView?.daily,this.antigravityView?.dailyForHeatmap]};
    this.acceptedApiHeatmapPreview = accepted;
    return accepted;
  }

  private acceptedApiHeatmapForMessage(message: Record<string,unknown>) {
    const accepted = this.acceptedApiHeatmapPreview;
    if (!accepted || !this.panel || this.panel.visible !== true || !this.webviewClientReady ||
        !(this.setting<boolean>('enableShareCard',true) || this.sharingWorkspaceRequested) || message.documentId !== this.dashboardDocumentId ||
        accepted.documentId !== this.dashboardDocumentId || message.previewId !== accepted.id ||
        accepted.sources[0] !== this.dailyDataForEveryDay ||
        accepted.sources[1] !== this.codexView?.daily ||
        accepted.sources[2] !== this.antigravityView?.dailyForHeatmap) return;
    const config = this.apiHeatmapConfigFor(message.range,message.title,message.palette,message.customAccent,
      message.intensityMode,message.provider,message.metric,message.showAmounts,message.presentation,message.showAttribution);
    return JSON.stringify(config) === JSON.stringify(accepted.artifact.config) ? accepted : undefined;
  }

  renderSharingWorkspace(): string {
    return comparePanel.renderSharingWorkspace.call(this.host());
  }

  renderSharingPresentationPlaceholder(
    template: SharingTemplate,
    title: string,
    description: string,
  ): string {
    return comparePanel.renderSharingPresentationPlaceholder.call(this.host(), template, title, description);
  }

  private renderCompareUsage(): string {
    return comparePanel.renderCompareUsage.call(this.host());
  }

  private renderCodexCompare(): string {
    const usageHtml = this.renderCompareUsage();
    const weeklyPanels = this.renderCompareWeeklyPanels();
    const html = comparePanel.renderCodexCompare.call(this.host(), usageHtml, weeklyPanels);
    // Use the exact fragments sent in the full panel as the next patch baseline.
    this.lastCompareUsageHtml = usageHtml;
    this.lastCompareMetaKey = this.compareMetaSignature(this.activeAdviceSnapshotIds(), weeklyPanels);
    return html;
  }

  getAlternateProviderContent(): string {
    return htmlShell.getAlternateProviderContent.call(this.host());
  }

  private getMainContent(): string {
    return htmlShell.getMainContent.call(this.host());
  }

  cachedDataPanel(name: string, provider: SettingProvider, render: () => string): string {
    if (name === 'settings') {
      const refs: unknown[] = [this.settings, getPricingRevision()];
      const displayKey = JSON.stringify([
        'settings',
        provider,
        I18n.getLocale(),
        I18n.getTimezone(),
        I18n.getCurrencyDisplay(),
        vscode.window.activeColorTheme?.kind,
        this.settings?.snapshot?.().map((s) => [s.key, s.value, s.visible !== false, Boolean(s.configured)]),
      ]);
      const key = provider + ':' + name;
      const previous = this.dataPanelCache.get(key);
      if (
        previous?.displayKey === displayKey &&
        refs.length === previous.refs.length &&
        refs.every((ref, index) => ref === previous.refs[index])
      ) {
        return previous.html;
      }
      const html = render();
      this.dataPanelCache.set(key, { refs, displayKey, html });
      return html;
    }

    const now = new Date(Date.now());
    if (name === 'achievements') {
      const refs: unknown[] = [
        this.allTimeData,
        this.dailyDataForEveryDay,
        this.sessionBreakdown,
        this.allRecords,
        this.codexView,
        this.codexAchievementSignals,
        this.acceptedCodexAchievement,
        this.antigravityView,
        this.antigravitySnapshot,
        this.achievementRecordState,
        this.achievementActivity,
        this.achievementHourEvidence,
        this.acceptedClaudeAchievement,
        this.claudeAchievementMoney,
        this.calibratedSessionHistory,
        this.refreshStates.claude,
        this.refreshStates.codex,
        this.refreshStates.antigravity,
        getPricingLastFetched(),
        getPricingRevision(),
      ];
      const claudeNeedsLoad = this.isLoading && !this.allTimeData;
      const codexNeedsLoad = this.codexLoading && !(
        this.codexView?.currentManifestVerified === true &&
        this.codexView.coverage.complete &&
        this.codexView.periodCoverage.allTime.complete
      );
      const antigravityNeedsLoad = this.antigravityLoading && !(
        this.antigravityView?.coverage.complete &&
        this.antigravitySnapshot &&
        !this.revokedAchievementEvidence.has('antigravity')
      );
      const displayKey = JSON.stringify([
        'achievements',
        provider,
        I18n.getLocale(),
        I18n.getTimezone(),
        I18n.getCurrencyDisplay(),
        I18n.formatNumber(1234567.89),
        getPricingBackend(),
        getPricingRevision(),
        vscode.window.activeColorTheme?.kind,
        dayKeyInZone(now, I18n.getTimezone()),
        Math.floor(now.getTime() / 3_600_000),
        this.providerAvailability,
        claudeNeedsLoad, codexNeedsLoad, antigravityNeedsLoad,
        this.settings?.snapshot?.().map((s) => [s.key, s.value]),
        [...this.achievementGrants].sort(),
        this.achievementLegacyRuleGrants,
        this.achievementRecordLoading,
        this.achievementRecordLoadFailed,
        this.clearingAchievements,
        Boolean(this.achievementRecordRepository),
        this.achievementCalibrationPending,
        this.achievementCalibrationFailed,
        this.achievementCalibrationCompleted,
        this.achievementCalibrationPartial,
        this.achievementUnreadPacket?.id ?? null,
        [...this.revokedAchievementEvidence].sort(),
        Boolean(this.panel?.webview?.asWebviewUri && this.context?.extensionPath),
        this.dashboardDocumentId,
      ]);
      const key = provider + ':' + name;
      const previous = this.dataPanelCache.get(key);
      if (
        previous?.displayKey === displayKey &&
        refs.length === previous.refs.length &&
        refs.every((ref, index) => ref === previous.refs[index])
      ) {
        return previous.html;
      }
      const html = render();
      this.dataPanelCache.set(key, { refs, displayKey, html });
      return html;
    }

    const refs: unknown[] = provider === 'codex'
      ? [this.codexView, this.codexInsights,
          this.codexView ? this.codexLoading && Boolean(this.codexProgress) : this.codexLoading]
      : provider === 'antigravity'
        ? [this.antigravityView, this.antigravitySnapshot,
            this.antigravityView ? this.antigravityLoading && Boolean(this.antigravityProgress) : this.antigravityLoading,
            this.antigravityWeeklyQuotaHistory]
        : [this.currentSessionData, this.todayData, this.rolling30DayData, this.allTimeData,
            this.dailyDataForRolling30Days, this.dailyDataForAllTime, this.dailyDataForEveryDay,
            this.hourlyDataForToday, this.hourlyDataForRolling30DaysByDay, this.allRecords,
            this.sessionBreakdown, this.projectBreakdown, this.claudeProjectUsageMatrix,
            this.contentAnalysis, this.branchBreakdown, this.workflowBreakdown, this.costliestMessages,
            this.usageLimits, this.claudeWeeklyQuotaHistory];
    if (name === 'projects') {
      refs.push(this.projectHistoryScope, this.projectHistoryState);
      if (this.projectHistoryState) refs.push(...this.historyInputs().refs);
    }
    if (provider === 'claude' && name === 'today') {
      refs.push(this.claudeFiveHourBurn, this.claudeCredentialStatus, this.claudeQuotaPaceSnapshot);
    }
    refs.push(getPricingLastFetched(), getPricingRevision());
    if (name === 'content') {
      if (provider === 'codex') {
        // A retained display view can adopt new non-enumerable range readers.
        refs.push(this.codexView?.readUsageRange);
        if (this.setting('showUsageThroughput', false) || this.setting('showUsageChange', false)) {
          refs.push(this.codexView?.diagnosticDays, this.codexView?.diagnosticDaysEnding);
        }
      }
      refs.push(this.optimizerState, this.adviceEffectivenessStates.claude,
        this.adviceEffectivenessStates.codex, this.adviceLocalState, this.adviceLocalStateStatus);
    }
    const claudeActiveResets = normalizeQuotaWindows(this.usageLimits).map((w) => Date.parse(w.resetsAt) > now.getTime());
    const codexActiveResets = this.codexView?.limits.map((w) => Boolean(w.resetsAt && w.resetsAt > now.getTime()));
    const agActiveResets = this.antigravityView?.limits.flatMap((limit) =>
      limit.windows.map((w) => Boolean(w.resetsAt && w.resetsAt > now.getTime())),
    );
    const displayKey = JSON.stringify([
      this.globalTimeRange, this.workspaceTab,
      I18n.getLocale(), I18n.getTimezone(), I18n.getCurrencyDisplay(),
      I18n.formatNumber(1234567.89), I18n.getDecimalPlaces(), getPricingBackend(), getPricingRevision(),
      vscode.window.activeColorTheme?.kind,
      dayKeyInZone(now, I18n.getTimezone()),
      // Only Today contains a minute-sensitive quota countdown. Do not make
      // an ordinary minute tick re-render unrelated hidden history panels.
      Math.floor(now.getTime() / (name === 'today' ? 60_000 : 3_600_000)),
      // Quota reset expiry must not wait for an ordinary data mutation.
      claudeActiveResets,
      codexActiveResets,
      agActiveResets,
      provider === 'codex'
        ? (this.codexProgress ? [this.codexProgress.phase ?? null, this.codexProgress.workState?.status ?? null] : null)
        : provider === 'antigravity'
          ? Boolean(this.antigravityProgress)
          : null,
      this.settings?.snapshot?.().map((s) => [s.key, s.value]),
      this.providerAvailability, this.sharingTemplate, this.sharingWorkspaceRequested,
      this.lastShareCardConfig,
      name === 'content' ? [
        this.adviceExperimentEnabled(),
        this.achievementCalendarTimeZone,
        this.revokedAchievementEvidence.has('claude'),
        this.adviceLocalState.suppression.map((item) => item.snoozedUntilEpochMs > now.getTime()),
      ] : null,
      name === 'projects' ? [this.projectChartSelection?.[provider] ?? null, this.projectChartEpochs?.[provider] ?? ''] : null,
    ]);
    const key = provider + ':' + name;
    const previous = this.dataPanelCache.get(key);
    if (previous?.displayKey === displayKey && refs.length === previous.refs.length &&
      refs.every((ref, index) => ref === previous.refs[index])) return previous.html;
    const html = render();
    this.dataPanelCache.set(key, { refs, displayKey, html });
    return html;
  }

  private codexAchievementVolume(): { processed: number; lowerBound: boolean } {
    const view = this.acceptedCodexAchievement?.view ?? this.codexView;
    if (this.revokedAchievementEvidence.has('codex') ||
        view?.currentManifestVerified !== true || !view.coverage.complete) {
      return { processed: 0, lowerBound: this.providerAvailability.codex };
    }
    const visible = view.allTime.total.processed;
    if (!Number.isSafeInteger(visible) || visible < 0) return { processed: 0, lowerBound: this.providerAvailability.codex };
    if (view.coverage.identity.complete) return { processed: visible, lowerBound: false };
    const bound = (this.acceptedCodexAchievement?.signals ?? this.codexAchievementSignals).processedLowerBound;
    return Number.isSafeInteger(bound) && bound !== undefined && bound >= 0 && bound <= visible
      ? { processed: bound, lowerBound: true }
      : { processed: 0, lowerBound: this.providerAvailability.codex };
  }

  async beginClaudeAchievementObservation(current: () => boolean, sourceCurrent:()=>boolean=current): Promise<{
    readonly window?: { readonly after: number; readonly through: number };
  } | undefined> {
    const epoch = this.achievementPersistenceEpoch, evidenceEpoch = this.claudeUsageObservationEpoch;
    const timeZone = resolveTimeZone(I18n.getTimezone());
    const enabled = this.setting<boolean>('enableAchievements', true);
    const guard = () => sourceCurrent() && epoch === this.achievementPersistenceEpoch &&
      evidenceEpoch === this.claudeUsageObservationEpoch && resolveTimeZone(I18n.getTimezone()) === timeZone &&
      !this.clearingAchievements && this.setting<boolean>('enableAchievements', true);
    const admit=()=>current()&&guard();
    this.claudeAchievementObservation = undefined;
    if (!enabled || !admit()) {
      this.claudeAchievementObservedThrough = undefined;
      if (!enabled) this.usageAchievementReceipts.clear();
      return undefined;
    }
    this.ensureAchievementRecords();
    await this.achievementWrite.catch(() => undefined);
    if (!admit()) return undefined;
    let state: AchievementRecordStore | undefined;
    try {
      if (this.achievementRecordRepository && this.achievementRecordState) {
        state = await this.achievementRecordRepository.initialize([], admit);
        if (!admit() || state.generation !== this.achievementRecordState.generation) return undefined;
        this.achievementRecordState = state;
        this.achievementGrants = new Set(state.records.map(row => row.id));
      }
    } catch { /* Provenance failure never blocks ordinary usage refresh. */ }
    if (!admit()) return undefined;
    let through = Date.now();
    const after = this.claudeAchievementObservedThrough;
    if (
      state &&
      this.acceptedClaudeAchievement &&
      !this.revokedAchievementEvidence.has('claude') &&
      through === after
    ) {
      await new Promise((resolve) => setTimeout(resolve, 1));
      if (!admit()) return undefined;
      through = Date.now();
    }
    const before = this.achievementResults();
    const window = state && this.acceptedClaudeAchievement && !this.revokedAchievementEvidence.has('claude') &&
      after !== undefined && Number.isSafeInteger(after) && after >= 0 &&
      Number.isSafeInteger(through) && through <= 8.64e15 && through > after
      ? Object.freeze({ after, through }) : undefined;
    const handle = Object.freeze({ window });
    this.claudeAchievementObservation = { handle, before, beforeMoney:this.achievementMoneyFacts.claude, generation: state?.generation,
      sequence: state?.sequence, through, timeZone, guard };
    this.queueUsageAchievementReceipts();
    return handle;
  }

  /** Only the host can hand off a successfully committed index; UI delivery is
   * optional. Aggregate growth alone does not establish new activity. */
  acceptClaudeAchievementSnapshot(snapshot: ClaudeAchievementSnapshot,
    handle: { readonly window?: { readonly after: number; readonly through: number } } | undefined,
    rawDelta?: ClaudeAchievementUsageDelta): void {
    const observation = this.claudeAchievementObservation;
    if (!observation || observation.handle !== handle || !observation.guard()) return;
    this.claudeAchievementObservation = undefined;
    this.acceptedClaudeAchievement = snapshot;
    this.revokedAchievementEvidence.delete('claude');
    const after = this.achievementResults();
    const window = handle?.window;
    const delta = copyClaudeUsageDelta(rawDelta,window);
    const ids = delta ? claudeTailAchievementCrossings(observation.before, after, delta) : [];
    this.claudeAchievementObservedThrough = observation.through;
    if (ids.length && observation.generation !== undefined && observation.sequence !== undefined) {
      const receipt = { ids, generation: observation.generation, sequence: observation.sequence,
        recordedDay: dayKeyInZone(new Date(), observation.timeZone), timeZone: observation.timeZone,
        guard: observation.guard };
      for (const id of ids) if (!this.usageAchievementReceipts.has(id)) this.usageAchievementReceipts.set(id, receipt);
    }
    if (delta) this.retainCumulativeMoneyReceipt(
      cumulativeCrossings(observation.beforeMoney,this.achievementMoneyFacts.claude,delta.money),
      observation,this.achievementMoneyFacts.claude);
    this.queueUsageAchievementReceipts();
  }

  /** Read the canonical receipt fence before the producer's observation window.
   * This does not render, read logs, or add a watcher/timer. Failed receipt reads
   * withhold live provenance, but never prevent the ordinary usage refresh. */
  async beginCodexAchievementObservation(current: () => boolean, sourceCurrent:()=>boolean=current): Promise<{
    readonly window?: CodexAchievementUsageWindow;
    readonly needsManifestVerification: boolean;
  } | undefined> {
    const epoch = this.achievementPersistenceEpoch, evidenceEpoch = this.codexUsageObservationEpoch;
    const timeZone = resolveTimeZone(I18n.getTimezone());
    const enabled = this.setting<boolean>('enableAchievements', true);
    const guard = () => sourceCurrent() && epoch === this.achievementPersistenceEpoch &&
      evidenceEpoch === this.codexUsageObservationEpoch && resolveTimeZone(I18n.getTimezone()) === timeZone &&
      !this.clearingAchievements &&
      this.setting<boolean>('enableAchievements', true);
    const admit=()=>current()&&guard();
    this.codexAchievementObservation = undefined;
    if (!enabled || !admit()) {
      this.codexAchievementObservedThrough = undefined;
      if (!enabled) this.usageAchievementReceipts.clear();
      return undefined;
    }
    this.ensureAchievementRecords();
    await this.achievementWrite.catch(() => undefined);
    if (!admit()) return undefined;
    let state: AchievementRecordStore | undefined;
    try {
      if (this.achievementRecordRepository && this.achievementRecordState) {
        state = await this.achievementRecordRepository.initialize([], admit);
        if (!admit() || state.generation !== this.achievementRecordState.generation) return undefined;
        this.achievementRecordState = state;
        this.achievementGrants = new Set(state.records.map(row => row.id));
      }
    } catch { /* Ordinary refresh continues, with no live origin. */ }
    if (!admit()) return undefined;
    let through = Date.now();
    const accepted = this.acceptedCodexAchievement?.view;
    const currentProof = accepted?.currentManifestVerified === true && !this.revokedAchievementEvidence.has('codex') &&
      accepted.periodCoverage.timeZone === timeZone;
    if (state && currentProof && through === this.codexAchievementObservedThrough) {
      await new Promise((resolve) => setTimeout(resolve, 1));
      if (!admit()) return undefined;
      through = Date.now();
    }
    const before = this.achievementResults();
    const window = state && currentProof
      ? copyCodexUsageWindow({ after: this.codexAchievementObservedThrough, through }) : undefined;
    // An adopted checkpoint cannot supply the local witnesses for a missing
    // or still-migrating baseline. Keep the last accepted proof across later
    // display-only adoptions once the local pass has completed.
    const handle = Object.freeze({ window: window ? Object.freeze(window) : undefined,
      needsManifestVerification: !currentProof || !accepted.coverage.complete ||
        !accepted.coverage.identity.complete || !accepted.periodCoverage.allTime.complete ||
        (accepted.outputHourProof?.backfillableFiles ?? 0) > 0 });
    this.codexAchievementObservation = { handle, before, beforeMoney:this.achievementMoneyFacts.codex, generation: state?.generation,
      sequence: state?.sequence, through, timeZone, guard };
    this.queueUsageAchievementReceipts();
    return handle;
  }

  /** Accepted host snapshot handoff is independent of dashboard delivery. */
  acceptCodexAchievementSnapshot(view: CodexUsageView | null, signals: CodexAchievementSignals,
    handle: { readonly window?: CodexAchievementUsageWindow } | undefined,
    rawDelta?: CodexAchievementUsageDelta): void {
    const observation = this.codexAchievementObservation;
    if (!observation || observation.handle !== handle || !observation.guard() ||
        view?.currentManifestVerified !== true ||
        resolveTimeZone(I18n.getTimezone()) !== observation.timeZone) return;
    this.codexAchievementObservation = undefined;
    this.acceptedCodexAchievement = { view, signals };
    this.revokedAchievementEvidence.delete('codex');
    const after = this.achievementResults();
    const delta = copyCodexUsageDelta(rawDelta, handle?.window);
    const ids = delta ? codexTailAchievementCrossings(observation.before, after, delta) : [];
    this.codexAchievementObservedThrough = observation.through;
    if (ids.length && observation.generation !== undefined && observation.sequence !== undefined) {
      const receipt = { ids, generation: observation.generation, sequence: observation.sequence,
        recordedDay: dayKeyInZone(new Date(), observation.timeZone), timeZone: observation.timeZone,
        guard: observation.guard };
      for (const id of ids) if (!this.usageAchievementReceipts.has(id)) this.usageAchievementReceipts.set(id, receipt);
    }
    if (delta) this.retainCumulativeMoneyReceipt(
      cumulativeCrossings(observation.beforeMoney,this.achievementMoneyFacts.codex,delta.money),
      observation,this.achievementMoneyFacts.codex);
    this.queueUsageAchievementReceipts();
  }

  /** Keep money and Token receipts independent. Source/price retirement may
   * withdraw money proof without discarding another sound numeric receipt.
   */
  private retainCumulativeMoneyReceipt(ids: readonly AchievementMoneyId[],
    observation: {generation?:number;sequence?:number;timeZone:string;guard:()=>boolean},
    scope: AchievementMoneyScopes | undefined): void {
    if (!ids.length || observation.generation === undefined || observation.sequence === undefined ||
        !scope?.pricebookVersion || !scope.backend) return;
    const provider=scope.provider,backend=scope.backend,basis=scope.pricebookVersion;
    if (provider !== 'claude' && provider !== 'codex') return;
    const sourceGuard=observation.guard;
    const referencePricebooks = Object.freeze(Object.fromEntries(ids.map(id=>[id,basis]))) as Partial<Record<AchievementMoneyId,string>>;
    const guard = () => sourceGuard() && !this.revokedAchievementEvidence.has(provider) && ids.every(id=>{
      const current=this.achievementMoneyFacts[provider],value=current?.cumulative;
      const rule=API_ACHIEVEMENT_DEFINITIONS.find(row=>row.id===id);
      return current?.provider === provider && current.backend === backend && current.pricebookVersion === basis &&
        value?.provider === provider && value.backend === backend && value.pricebookVersion === basis &&
        typeof value.microUsd === 'number' && Number.isSafeInteger(value.microUsd) &&
        !!rule && rule.scope === 'cumulative' && value.microUsd >= rule.target &&
        ['complete','partial'].includes(value.status) && current.coverage.cumulative.status === value.status;
    });
    const receipt = {ids:[...ids],generation:observation.generation,sequence:observation.sequence,
      recordedDay:dayKeyInZone(new Date(),observation.timeZone),timeZone:observation.timeZone,guard,referencePricebooks};
    for (const id of ids) if (!this.usageAchievementReceipts.has(id)) this.usageAchievementReceipts.set(id,receipt);
  }

  private queueUsageAchievementReceipts(): void {
    // A local calibration may discover real, producer-proven activity. Stage it
    // during the operation, but never consume its live date as historical data.
    if(this.achievementCalibrationPending&&!this.achievementCalibrationCommitting)return;
    for (const receipt of new Set(this.usageAchievementReceipts.values())) {
      const releaseRetired = () => {
        if (receipt.guard()) return;
        for (const id of receipt.ids) {
          if (this.usageAchievementReceipts.get(id) === receipt) this.usageAchievementReceipts.delete(id);
        }
      };
      releaseRetired();
      const ids = receipt.ids.filter(id => this.usageAchievementReceipts.get(id) === receipt &&
        !this.queuedUsageAchievementIds.has(id));
      if (!ids.length) continue;
      for (const id of ids) this.queuedUsageAchievementIds.add(id);
      const guard = () => receipt.guard() && ids.every(id => this.usageAchievementReceipts.get(id) === receipt);
      const visible = this.panel?.visible === true;
      this.achievementWrite = this.achievementWrite.catch(() => undefined).then(async () => {
        try {
          if (!guard() || !this.achievementRecordRepository) return;
          const references = receipt.referencePricebooks ? Object.fromEntries(ids.filter(isAchievementMoneyId)
            .map(id=>[id,receipt.referencePricebooks![id]])) as Partial<Record<AchievementMoneyId,string>> : undefined;
          const saved = await this.achievementRecordRepository.recordUsage(receipt.generation, receipt.sequence,
            ids, { recordedDay: receipt.recordedDay, timeZone: receipt.timeZone,
              ...(references ? {referencePricebooks:references} : {}) }, guard);
          if (!guard()) return;
          this.achievementRecordState = saved.store;
          this.achievementGrants = new Set(saved.store.records.map(row => row.id));
          for (const id of ids) this.usageAchievementReceipts.delete(id);
          if (visible && this.panel?.visible) for (const id of notifiableAchievementIds(saved.added.map(row => row.id))) {
            if (!this.silentAchievementRechecks.has(id)) this.pendingAchievementNotice.add(id);
          }
        } catch (error) {
          if ((error as Error)?.message === 'achievement-record:generation') {
            this.clearingAchievements = true; this.usageAchievementReceipts.clear();
          }
          // Save failure retains bounded proof, but never grants optimistically.
        } finally {
          releaseRetired();
          for (const id of ids) this.queuedUsageAchievementIds.delete(id);
          // Independent local receipt writes form one source-update batch.
          // Wait for its other queued writes, not for any new timer or network.
          if (this.queuedUsageAchievementIds.size === 0) this.dispatchAchievementNotice();
        }
      });
    }
  }

  /** Opt-out/source disposal fences old proof even if OFF→ON is rapid. */
  retireAchievementUsageObservations(): void {
    this.calibratedSessionHistory=undefined;
    this.achievementHistoryCache=undefined;
    this.achievementHistoryAnnotations={};
    this.usageAchievementEvidenceEpoch += 1;
    this.claudeUsageObservationEpoch += 1;
    this.claudeAchievementObservation = undefined;
    this.claudeAchievementObservedThrough = undefined;
    this.acceptedClaudeAchievement = undefined;
    this.codexUsageObservationEpoch += 1;
    this.codexAchievementObservation = undefined;
    this.codexAchievementObservedThrough = undefined;
    this.usageAchievementReceipts.clear();
    this.acceptedCodexAchievement = undefined;
    this.achievementHourCache = undefined;
    this.achievementCalendarCache = undefined;
  }

  private ensureAchievementRecords(): boolean {
    const repository = this.achievementRecordRepository;
    if (!repository || this.achievementRecordState) return true;
    if (this.achievementRecordLoading || this.achievementRecordLoadFailed) return false;
    const epoch = this.achievementPersistenceEpoch;
    const canWrite = () => epoch === this.achievementPersistenceEpoch && !this.clearingAchievements &&
      this.setting<boolean>('enableAchievements', true);
    const migrations = this.achievementWrite;
    const activityMigration = this.achievementActivityWrite;
    this.achievementRecordLoading = true;
    this.achievementWrite = migrations.then(async () => {
      await activityMigration;
      if (!canWrite()) return;
      for (const audit of ['structural', 'token', 'bucket', 'manifest', 'calendar', 'calibration']) {
        if (this.context.globalState.get<boolean>(`ccu.achievements.${audit}Audit.v1`) !== true) {
          throw new Error('achievement-record:migration-pending');
        }
      }
      const saved = await repository.initialize([...new Set([...this.achievementGrants,...this.achievementLegacyRuleGrants])], canWrite, {
        activity: this.achievementActivity, hours: this.achievementHourEvidence,
        calendarPeak: this.achievementCalendarPeak ?? null,
      });
      if (!canWrite()) return;
      this.achievementRecordState = saved;
      this.achievementGrants = new Set(saved.records.map(row => row.id));
      this.achievementLegacyRuleGrants = [];
      this.achievementActivity = saved.auxiliary.activity;
      this.achievementHourEvidence = saved.auxiliary.hours;
      this.achievementCalendarPeak = saved.auxiliary.calendarPeak ?? undefined;
      this.achievementHourCache = undefined;
      this.achievementNoticeBaseline.reset();
      this.achievementRecordLoading = false;
      const actions = [...this.pendingAchievementRecordActions.values()];
      this.pendingAchievementRecordActions.clear();
      for (const action of actions) action();
      this.achievementResults();
      if (this.panel?.visible && this.webviewClientReady) this.updateWebview();
    }).catch(() => {
      if (canWrite()) {
        this.achievementRecordLoadFailed = true;
        if (this.panel?.visible && this.webviewClientReady) {
          try {this.updateWebview();} catch { /* UI failure cannot revive record authority. */ }
        }
      }
    }).finally(() => {
      this.achievementRecordLoading = false;
      this.pendingAchievementRecordActions.clear();
    });
    return false;
  }

  private async saveAchievementDerivedState<K extends keyof AchievementAuxiliaryProof>(key: K,
    value: AchievementAuxiliaryProof[K], epoch: number): Promise<{
      current: AchievementAuxiliaryProof; previous: AchievementAuxiliaryProof; added: AchievementId[];
    } | undefined> {
    const canWrite = () => epoch === this.achievementPersistenceEpoch && !this.clearingAchievements &&
      this.setting<boolean>('enableAchievements', true);
    if (!canWrite()) throw new Error('achievement-record:cancelled');
    const repository = this.achievementRecordRepository;
    if (repository) {
      if (!this.achievementRecordState) {
        this.ensureAchievementRecords();
        await this.achievementWrite;
      }
      if (!this.achievementRecordState || !canWrite()) throw new Error('achievement-record:cancelled');
      try {
        const timeZone = resolveTimeZone(I18n.getTimezone());
        const result = key === 'activity'
          ? await repository.recordActivity(this.achievementRecordState.generation, value as AchievementActivity,
            { recordedDay: dayKeyInZone(new Date(), timeZone), timeZone }, canWrite)
          : await repository.updateAuxiliary(this.achievementRecordState.generation, key, value, canWrite);
        if (!canWrite()) throw new Error('achievement-record:cancelled');
        this.achievementRecordState = result.store;
        return { current: result.store.auxiliary, previous: result.previous,
          added: result.added.map(row => row.id) };
      } catch (error) {
        if ((error as Error)?.message === 'achievement-record:generation') this.clearingAchievements = true;
        throw error;
      }
    } else {
      const legacyKeys = { activity: 'ccu.achievements.activity.v2', hours: 'ccu.achievements.hours.v3',
        calendarPeak: 'ccu.achievements.calendarPeak.v1' };
      await this.context.globalState.update(legacyKeys[key], value);
    }
  }

  /** Explicit recalibration uses the current accepted source, never edits log or receipt dates. */
  setAchievementCalibrationState(pending:boolean,failed=false):void{
    this.achievementCalibrationPending=pending;
    this.achievementCalibrationFailed=failed;
    if(pending){this.achievementOverviewSelection=undefined;this.achievementCalibrationCompleted=false;this.achievementCalibrationPartial=false;}
    if(!pending)this.queueUsageAchievementReceipts();
    void this.panel?.webview.postMessage({command:'achievementCalibrationState',
      documentId:this.dashboardDocumentId,pending,failed,
      text:achievementsPanel.achievementCalibrationStatus(this.host())});
  }
  async recalibrateAchievementsFromCurrentData(current:()=>boolean=()=>true):Promise<boolean|'partial'>{
    if(!current())throw new Error('achievement-calibration:retired');
    if(!this.setting<boolean>('enableAchievements',true)||this.clearingAchievements)throw new Error('achievement-calibration:disabled');
    this.ensureAchievementRecords();
    await this.achievementWrite;
    if(!current())throw new Error('achievement-calibration:retired');
    if(this.achievementRecordLoadFailed||(this.achievementRecordRepository&&!this.achievementRecordState)){
      throw new Error('achievement-calibration:records');
    }
    const epoch=this.achievementPersistenceEpoch;
    const evidenceEpoch=this.usageAchievementEvidenceEpoch;
    const zone=resolveTimeZone(I18n.getTimezone());
    const records=this.acceptedClaudeAchievement?.records??this.allRecords;
    // This explicit operation alone may reduce the uncapped materialized Claude
    // sessions. Ordinary warm rendering never re-aggregates the record corpus.
    const previousHistory=this.calibratedSessionHistory;
    const eligibleRows=this.acceptedClaudeAchievement?.sessionHistoryEligibility?.();
    if(!this.revokedAchievementEvidence.has('claude')&&this.acceptedClaudeAchievement?.allTime&&eligibleRows){
      const eligible=new Set([...eligibleRows].filter(row=>!row._unownedAgentSession&&
        (row.data.messageCount>0||row.data.totalCost>0)).map(row=>row.sessionId));
      this.calibratedSessionHistory=new WeakMap([[records,{zone,days:claudeAchievementSessionHistory(records,zone,Date.now(),eligible)}]]);
    }
    this.achievementHistoryCache=undefined;
    this.achievementCalibrationCommitting=true;
    this.achievementCalibrationGuard=current;
    let committed=false;
    try{
      this.queueUsageAchievementReceipts();
      await this.achievementWrite;
      // Native activity receipts are independent facts; UI cancellation must
      // not erase them. Historical reconciliation still requires a live guard.
      if(!current())throw new Error('achievement-calibration:retired');
      const previousGrants=new Set(this.achievementGrants);
      const expected=this.achievementResults().filter(row=>row.unlocked).map(row=>row.id);
      await this.achievementWrite;
      const additions=expected.filter(id=>!previousGrants.has(id));
      committed=additions.some(id=>this.achievementGrants.has(id));
      const complete=expected.every(id=>this.achievementGrants.has(id));
      const sourceLive=epoch===this.achievementPersistenceEpoch&&evidenceEpoch===this.usageAchievementEvidenceEpoch&&
        zone===resolveTimeZone(I18n.getTimezone())&&this.setting<boolean>('enableAchievements',true)&&!this.clearingAchievements;
      if(!sourceLive){
        if(!committed)throw new Error('achievement-calibration:retired');
        // Storage already committed under a valid guard. A later source/clear
        // event retires current proof, not the historical fact of that commit.
        this.achievementCalibrationPartial=true;this.achievementCalibrationCompleted=false;
        this.calibratedSessionHistory=undefined;this.achievementHistoryCache=undefined;
        return 'partial';
      }
      if(!committed&&(!current()||epoch!==this.achievementPersistenceEpoch||evidenceEpoch!==this.usageAchievementEvidenceEpoch||
        zone!==resolveTimeZone(I18n.getTimezone())||!this.setting<boolean>('enableAchievements',true)||this.clearingAchievements||
        this.achievementRecordLoadFailed||expected.some(id=>!this.achievementGrants.has(id)))){
        throw new Error('achievement-calibration:retired');
      }
      // Only a successfully committed history reconciliation establishes the next quiet baseline.
      if(epoch===this.achievementPersistenceEpoch&&evidenceEpoch===this.usageAchievementEvidenceEpoch)this.achievementNoticeBaseline.reset();
      this.achievementCalibrationPartial=!complete;
      this.achievementCalibrationCompleted=complete;
    }catch(error){
      this.calibratedSessionHistory=epoch===this.achievementPersistenceEpoch&&evidenceEpoch===this.usageAchievementEvidenceEpoch?
        previousHistory:undefined;
      this.achievementHistoryCache=undefined;throw error;
    }finally{this.achievementCalibrationCommitting=false;this.achievementCalibrationGuard=undefined;}
    this.lastHtml='';
    if(this.panel)this.updateWebview();
    return this.achievementCalibrationPartial?'partial':true;
  }
  private achievementResults(): AchievementResult[] {
    if (this.clearingAchievements || !this.setting<boolean>('enableAchievements', true)) {
      this.claudeAchievementObservedThrough = undefined;
      this.claudeAchievementObservation = undefined;
      this.codexAchievementObservedThrough = undefined;
      this.codexAchievementObservation = undefined;
      this.usageAchievementReceipts.clear();
      this.achievementOverviewSelection = undefined;
      this.achievementNoticeBaseline.reset();
      this.achievementEvidenceStates = undefined;
      this.achievementCalendarLowerBounds.clear();
      this.achievementHistoryCache=undefined;this.achievementHistoryAnnotations={};this.calibratedSessionHistory=undefined;
      this.observedPluginAchievementIds.clear();
      this.pendingAchievementRecordActions.clear();
      this.achievementNoticeInFlight = undefined;
      this.achievementUnreadPacket = undefined;
      return [];
    }
    if (!this.ensureAchievementRecords()) return [];
    const codexView = this.acceptedCodexAchievement?.view ?? this.codexView;
    const codexSignals = this.acceptedCodexAchievement?.signals ?? this.codexAchievementSignals;
    const availability = { ...this.providerAvailability,
      claude: this.acceptedClaudeAchievement ? this.acceptedClaudeAchievement.allTime !== null : this.providerAvailability.claude,
      codex: this.acceptedCodexAchievement ? true : this.providerAvailability.codex };
    const agIndex = this.revokedAchievementEvidence.has('antigravity') ? undefined : this.antigravitySnapshot?.index;
    const agView = this.revokedAchievementEvidence.has('antigravity') ? null : this.antigravityView;
    const agUsageComplete = Boolean(agIndex && agView?.coverage.complete === true);
    let antigravityTokens = 0;
    let antigravityOutputTokens = 0;
    let antigravityCachedInputTokens = 0;
    let antigravityOutputSessions = 0;
    let antigravitySubagentCalls = 0;
    const antigravityFamilyTokens: Record<AntigravityModelFamily, number> = {
      'gemini-pro': 0, 'gemini-neon': 0, 'gemini-flash': 0,
    };
    const antigravityFamilyOutputTokens: Record<AntigravityModelFamily, number> = {
      'gemini-pro': 0, 'gemini-neon': 0, 'gemini-flash': 0,
    };
    if (agUsageComplete && agIndex) {
      let cachedTotals = this.achievementAntigravityTotalsCache;
      if (!cachedTotals || cachedTotals.index !== agIndex) {
        let tokens = 0;
        let outputTokens = 0;
        let cachedInputTokens = 0;
        let outputSessions = 0;
        let subagentCalls = 0;
        const familyTokens: Record<AntigravityModelFamily, number> = {
          'gemini-pro': 0, 'gemini-neon': 0, 'gemini-flash': 0,
        };
        const familyOutputTokens: Record<AntigravityModelFamily, number> = {
          'gemini-pro': 0, 'gemini-neon': 0, 'gemini-flash': 0,
        };
        for (const file of Object.values(agIndex.files)) {
          const input = Math.max(0, file.total.inputTotal ?? 0);
          const output = Math.max(0, file.total.outputTotal ?? 0);
          const cached = Math.max(0, file.total.cachedInput ?? 0);
          tokens += input + output;
          outputTokens += output;
          cachedInputTokens += cached;
          if (output > 0) outputSessions += 1;
          subagentCalls += Math.max(0, file.subagentCalls ?? 0);
          for (const [model, counts] of Object.entries(file.models)) {
            const mUsed = Math.max(0, counts.inputTotal ?? 0) + Math.max(0, counts.outputTotal ?? 0);
            if (!Number.isFinite(mUsed) || mUsed <= 0) continue;
            const family = antigravityAchievementFamily(model);
            if (family) {
              familyTokens[family] += mUsed;
              familyOutputTokens[family] += Math.max(0, counts.outputTotal ?? 0);
            }
          }
        }
        cachedTotals = {
          index: agIndex, tokens, outputTokens, cachedInputTokens, outputSessions,
          subagentCalls, familyTokens, familyOutputTokens,
        };
        this.achievementAntigravityTotalsCache = cachedTotals;
      }
      antigravityTokens = cachedTotals.tokens;
      antigravityOutputTokens = cachedTotals.outputTokens;
      antigravityCachedInputTokens = cachedTotals.cachedInputTokens;
      antigravityOutputSessions = cachedTotals.outputSessions;
      antigravitySubagentCalls = cachedTotals.subagentCalls;
      Object.assign(antigravityFamilyTokens, cachedTotals.familyTokens);
      Object.assign(antigravityFamilyOutputTokens, cachedTotals.familyOutputTokens);
    }
    const hours = this.achievementHourSignals();
    const claude = this.revokedAchievementEvidence.has('claude') ? null
      : this.acceptedClaudeAchievement ? this.acceptedClaudeAchievement.allTime : this.allTimeData;
    const claudeDays = this.acceptedClaudeAchievement?.days ?? this.dailyDataForEveryDay;
    const claudeSessions = this.acceptedClaudeAchievement?.sessions ?? this.sessionBreakdown;
    const claudeSessionEvidence = this.acceptedClaudeAchievement?.sessionEvidence ?? this.achievementSessionEvidence;
    const claudeTimeZone = this.acceptedClaudeAchievement?.timeZone ?? this.achievementCalendarTimeZone;
    const claudeTokens = claude
      ? claude.totalInputTokens + claude.totalOutputTokens +
        claude.totalCacheCreationTokens + claude.totalCacheReadTokens
      : 0;
    const claudeFamilies = new Set<string>();
    const claudeFamilyTokens: Record<'sonnet' | 'opus' | 'haiku', number> = {
      sonnet: 0, opus: 0, haiku: 0,
    };
    const claudeFamilyOutputTokens = {sonnet:0,opus:0,haiku:0};
    for (const [model, row] of Object.entries(claude?.modelBreakdown ?? {})) {
      const used = row.inputTokens + row.outputTokens +
        row.cacheCreationTokens + row.cacheReadTokens;
      if (!Number.isFinite(used) || used <= 0) continue;
      const family = claudeAchievementFamily(model);
      if (family && family !== 'fable') {
        claudeFamilies.add(family);
        claudeFamilyTokens[family] += used;
        if (Number.isSafeInteger(row.outputTokens) && row.outputTokens >= 0) claudeFamilyOutputTokens[family] += row.outputTokens;
      }
    }
    // Discover all identities first. Then independently verified lineages may
    // prove positive milestones without treating ambiguous display totals as
    // evidence. Complete means whole-census coverage; positive dated subsets
    // remain separately witnessed lower bounds, never complete-empty history.
    const codexIndexTrusted = !this.revokedAchievementEvidence.has('codex') &&
      codexView?.currentManifestVerified === true && !!codexView.coverage.complete;
    const codexVolumeTrusted = !this.revokedAchievementEvidence.has('codex') &&
      codexView?.currentManifestVerified === true &&
      !!codexView.coverage.complete &&
      !!codexView.coverage.identity.complete;
    // The empty preference means the system zone, not missing proof metadata.
    const timeZone = resolveTimeZone(I18n.getTimezone());
    const asOfDay = dayKeyInZone(new Date(), timeZone);
    const dayEvidence = codexSignals.dayEvidence;
    const claudeComplete = !availability.claude || (!!claude && claudeTimeZone === timeZone);
    const codexComplete = !availability.codex ||
      (codexVolumeTrusted && codexView?.periodCoverage.allTime.complete === true &&
        codexView.periodCoverage.timeZone === timeZone &&
        dayEvidence?.complete === true && dayEvidence.timeZone === timeZone);
    const codexDatesUsable = codexIndexTrusted && dayEvidence?.timeZone === timeZone &&
      (codexComplete || (dayEvidence.scope === 'verified-subset' && typeof dayEvidence.sourceRevision === 'string'));
    const currentCodexPeriods = availability.codex && codexDatesUsable && codexVolumeTrusted &&
      codexView?.periodCoverage.allTime.complete === true && codexView.periodCoverage.timeZone === timeZone;
    const calendarCache = this.achievementCalendarCache;
    const reusableCalendar = calendarCache && calendarCache.days === claudeDays &&
      calendarCache.codexEvidence === dayEvidence &&
      calendarCache.currentCodexPeriods === currentCodexPeriods &&
      calendarCache.antigravityIndex === agIndex &&
      calendarCache.antigravityUsageComplete === agUsageComplete &&
      calendarCache.timeZone === timeZone &&
      calendarCache.asOfDay === asOfDay && calendarCache.claudeComplete === claudeComplete &&
      calendarCache.codexComplete === codexComplete &&
      calendarCache.codexDatesUsable === codexDatesUsable &&
      calendarCache.claudeEnabled === availability.claude &&
      calendarCache.codexEnabled === availability.codex &&
      calendarCache.antigravityEnabled === availability.antigravity;
    const claudeProof: AchievementDayEvidence = reusableCalendar ? calendarCache.claudeProof
      : availability.claude
        ? claudeAchievementDayEvidence(claudeDays, timeZone, claudeComplete)
        : { complete: true, days: [], timeZone };
    const codexProof: AchievementDayEvidence = reusableCalendar ? calendarCache.codexProof
      : currentCodexPeriods ? dayEvidence!
      : availability.codex
        ? { complete: codexComplete, days: codexDatesUsable ? dayEvidence!.days : [], timeZone,
          ...(codexDatesUsable && !codexComplete ? {scope:'verified-subset' as const} : {}) }
        : { complete: true, days: [], timeZone };
    const antigravityProof: AchievementDayEvidence = reusableCalendar ? calendarCache.antigravityProof
      : availability.antigravity
        ? antigravityAchievementDayEvidence(agIndex, timeZone, agUsageComplete)
        : { complete: true, days: [], timeZone };
    const agCalendarComplete = !availability.antigravity || antigravityProof.complete;
    const calendar = reusableCalendar ? calendarCache.value
      : achievementCalendarSignals({ claude: claudeProof, codex: codexProof, antigravity: antigravityProof, asOfDay });
    this.achievementCalendarCache = {
      days: claudeDays, codexEvidence: dayEvidence, antigravityIndex: agIndex, antigravityUsageComplete: agUsageComplete, timeZone, asOfDay,
      claudeComplete, codexComplete, codexDatesUsable, currentCodexPeriods, antigravityComplete: agCalendarComplete, value: calendar,
      claudeProof, codexProof, antigravityProof,
      claudeEnabled: availability.claude, codexEnabled: availability.codex, antigravityEnabled: availability.antigravity,
    };
    const peakContext = calendarPeakContext(timeZone,
      availability.claude, availability.codex, availability.antigravity);
    const peakComplete = calendar.peakEvidenceComplete === true;
    const retainedPeak = readCalendarPeakEvidence(this.achievementCalendarPeak, peakContext, peakComplete);
    const calendarFacts = { ...calendar, peakFourWeekAverage: Math.max(calendar.peakFourWeekAverage, retainedPeak) };
    const peak = calendar.peakFourWeekAverage;
    if (!this.achievementCalibrationPending && peakComplete && peak > retainedPeak && this.context.globalState) {
      const epoch = this.achievementPersistenceEpoch;
      const evidenceEpoch = this.usageAchievementEvidenceEpoch;
      this.achievementCalendarWrite = this.achievementCalendarWrite.catch(() => undefined).then(async () => {
        if (epoch !== this.achievementPersistenceEpoch || evidenceEpoch !== this.usageAchievementEvidenceEpoch ||
            !this.setting<boolean>('enableAchievements', true)) return;
        // Recheck context at execution time: a queued old-zone snapshot cannot
        // overwrite a maximum after a settings/provider change.
        const current = calendarPeakContext(resolveTimeZone(I18n.getTimezone()),
          this.acceptedClaudeAchievement ? this.acceptedClaudeAchievement.allTime !== null : this.providerAvailability.claude,
          this.acceptedCodexAchievement ? true : this.providerAvailability.codex,
          this.providerAvailability.antigravity);
        if (JSON.stringify(current) !== JSON.stringify(peakContext)) return;
        const next = updateCalendarPeakEvidence(this.achievementCalendarPeak, peakContext, peak, true);
        if (next === this.achievementCalendarPeak) return;
        const saved = await this.saveAchievementDerivedState('calendarPeak', next ?? null, epoch);
        if (epoch === this.achievementPersistenceEpoch) this.achievementCalendarPeak = saved
          ? saved.current.calendarPeak ?? undefined : next;
      });
      // Failed writes are not optimistic proof and remain retryable next render.
      void this.achievementCalendarWrite.catch(() => undefined);
    }
    // Older activity/weekly rules use the same canonical, current-zone proof.
    // Display fallbacks (including legacy UTC rows) are never award evidence.
    const currentRows = (proof: AchievementDayEvidence) => proof.complete || proof.scope === 'verified-subset'
      ? proof.days.filter((row) => row.day <= asOfDay).map(({ day, processed }) => ({ day, processed })) : [];
    const claudeDayRows = calendar.claudeEvidenceComplete ? currentRows(claudeProof) : [];
    const codexDayRows = calendar.codexEvidenceUsable ? currentRows(codexProof) : [];
    const antigravityDayRows = calendar.antigravityEvidenceComplete ? currentRows(antigravityProof) : [];
    const active = achievementActiveDayKeys(claudeDayRows, codexDayRows, calendar.codexEvidenceUsable === true,
      antigravityDayRows, calendar.antigravityEvidenceComplete === true);
    const weekCoverageComplete = calendar.peakEvidenceComplete === true;
    const positiveCalendarProof = (availability.claude && calendar.claudeEvidenceComplete === true) ||
      (availability.codex && calendar.codexEvidenceUsable === true) ||
      (availability.antigravity && calendar.antigravityEvidenceComplete === true);
    const codexSubsetTrusted = codexIndexTrusted &&
      (codexVolumeTrusted || codexSignals.verifiedSubset === true);
    const tokenEvidence = codexSubsetTrusted && codexSignals.tokenEvidence?.complete
      ? codexSignals.tokenEvidence : undefined;
    const fableCache = this.achievementFableCache;
    const fable = fableCache && fableCache.allTimeData === claude &&
      fableCache.days === claudeDays &&
      fableCache.sessions === claudeSessions &&
      fableCache.evidence === claudeSessionEvidence
      ? fableCache.value
      : fableAchievementSignals({
        allTimeModels: claude?.modelBreakdown ?? {},
        days: claude ? claudeDays : [],
        sessions: claude ? claudeSessions : [],
        sessionEvidence: claude ? claudeSessionEvidence : undefined,
      });
    if (!fableCache || fableCache.allTimeData !== claude ||
        fableCache.days !== claudeDays ||
        fableCache.sessions !== claudeSessions ||
        fableCache.evidence !== claudeSessionEvidence) {
      this.achievementFableCache = {
        allTimeData: claude, days: claudeDays,
        sessions: claudeSessions, evidence: claudeSessionEvidence, value: fable,
      };
    }
    const state = (provider: SettingProvider, complete: boolean): AchievementEvidenceState =>
      this.revokedAchievementEvidence.has(provider) ? 'stale' : complete ? 'ready' : 'pending';
    const hasProvider = availability.claude || availability.codex || availability.antigravity;
    const combinedStale = (availability.claude && this.revokedAchievementEvidence.has('claude')) ||
      (availability.codex && this.revokedAchievementEvidence.has('codex')) ||
      (availability.antigravity && this.revokedAchievementEvidence.has('antigravity'));
    const hourMigrationSettled = (!availability.codex ||
      codexView?.outputHourProof?.complete === true ||
      codexView?.outputHourProof?.backfillableFiles === 0) &&
      (!availability.antigravity || agUsageComplete);
    this.achievementEvidenceStates = {
      'claude-usage': state('claude', !!claude),
      'codex-lineage': state('codex', codexSubsetTrusted),
      'codex-tokens': state('codex', tokenEvidence?.complete === true),
      'claude-calendar': state('claude', claudeComplete),
      'codex-calendar': state('codex', codexComplete),
      'antigravity-usage': state('antigravity', agUsageComplete),
      'antigravity-calendar': state('antigravity', agCalendarComplete),
      'combined-usage': combinedStale ? 'stale' : (claude || codexSubsetTrusted ||
        this.codexAchievementVolume().processed > 0 || agUsageComplete) ? 'ready' : 'pending',
      'combined-calendar': combinedStale ? 'stale' : hasProvider && claudeComplete && codexComplete && agCalendarComplete ? 'ready' : 'pending',
      hours: combinedStale ? 'stale' : hasProvider && claudeComplete && hourMigrationSettled ? 'ready' : 'pending',
      plugin: 'ready',
    };
    const notifyDomains = this.achievementCalibrationPending ? new Set<AchievementEvidenceDomain>() :
      this.achievementNoticeBaseline.accept(this.achievementEvidenceStates);
    let agMoney: ReturnType<typeof antigravityAchievementMoneyScopes> | undefined;
    if (agUsageComplete && agIndex) {
      const cachedMoney = this.achievementAntigravityMoneyCache;
      if (cachedMoney && cachedMoney.index === agIndex && cachedMoney.timeZone === timeZone && cachedMoney.asOfDay === asOfDay) {
        agMoney = cachedMoney.value;
      } else {
        agMoney = antigravityAchievementMoneyScopes({ index: agIndex, complete: true, timeZone, asOfDay, backend: 'google' });
        this.achievementAntigravityMoneyCache = { index: agIndex, timeZone, asOfDay, value: agMoney };
      }
    }
    this.achievementMoneyFacts = {
      claude:claude ? (this.acceptedClaudeAchievement ? this.acceptedClaudeAchievement.money : this.claudeAchievementMoney) : undefined,
      codex:codexSubsetTrusted ? codexSignals.money : undefined,
      antigravity: agMoney,
    };
    const historyProof=codexSubsetTrusted?codexSignals.historyDayEvidence:undefined;
    const sessionHistory=this.calibratedSessionHistory?.get(this.acceptedClaudeAchievement?.records??this.allRecords);
    const historySessions=sessionHistory?.zone===timeZone?sessionHistory.days:undefined;
    const backend=(this.achievementMoneyFacts.claude?.backend??getPricingBackend())==='aws-bedrock-in-region'?'aws-bedrock-in-region':'anthropic';
    const enabled=Number(!!claude)+':'+Number(availability.codex)+':'+Number(availability.antigravity);
    const catalog=achievementHistoryCatalogSignature(),hc=this.achievementHistoryCache;
    if(!hc||hc.claude!==claudeProof||hc.codex!==historyProof||hc.antigravity!==agIndex||hc.days!==claudeDays||hc.sessions!==historySessions||
      hc.zone!==timeZone||hc.day!==asOfDay||hc.enabled!==enabled||hc.catalog!==catalog||hc.backend!==backend){
      const agHistorySessions = agUsageComplete && agIndex ? antigravityAchievementSessionHistory(agIndex, timeZone) : undefined;
      this.achievementHistoryAnnotations=achievementHistoryDates({timeZone,asOfDay,
        enabled:{claude:!!claude,codex:availability.codex,antigravity:availability.antigravity},
        claude:claudeAchievementHistoryEvidence(claudeProof,claudeDays,backend),
        codex:historyProof??{complete:!availability.codex,days:[],timeZone},
        antigravity:agUsageComplete && agIndex
          ? antigravityAchievementHistoryEvidence(agIndex, antigravityProof)
          : {complete:!availability.antigravity,days:[],timeZone},
        ...(historySessions?{claudeSessions:historySessions}:{}),
        ...(agHistorySessions?{antigravitySessions:agHistorySessions}:{})});
      this.achievementHistoryCache={claude:claudeProof,codex:historyProof,antigravity:agIndex,days:claudeDays,sessions:historySessions,
        zone:timeZone,day:asOfDay,enabled,catalog,backend};
    }
    const results = evaluateAchievements({
      money:this.achievementMoneyFacts,
      claudeTokens,
      claudeOutputTokens: claude?.totalOutputTokens ?? 0,
      claudeCacheReadTokens: claude?.totalCacheReadTokens ?? 0,
      claudeCacheCreationTokens: claude?.totalCacheCreationTokens ?? 0,
      claudeOutputSessions: fable.allOutputSessions,
      claudeHighCacheSessions: claude ? claudeSessionEvidence?.highCacheHitSessions ?? 0 : 0,
      claudeSubagentWorkflowSessions: claude ? claudeSessionEvidence?.subagentWorkflowSessions ?? 0 : 0,
      claudeEffortQualifiedTiers: claude ? claudeSessionEvidence?.claudeEffortQualifiedTiers ?? 0 : 0,
      claudeSkillWorkflowSessions: claude ? claudeSessionEvidence?.skillWorkflowSessions ?? 0 : 0,
      codexTokens: this.codexAchievementVolume().processed,
      codexOutputTokens: tokenEvidence?.output ?? 0,
      codexCachedInputTokens: tokenEvidence?.cachedInput ?? 0,
      calendar: calendarFacts,
      activeDays: active.size,
      longestStreak: longestActiveDayStreak(active),
      claudeFamilies: [...claudeFamilies],
      claudeFamilyTokens,
      claudeFamilyOutputTokens,
      fable: { ...fable, activeDays: claudeProof.complete ? fable.activeDays : 0 },
      weeklyPeakProcessed: calendar.rollingSevenDayPeak,
      outputHourStreak: Math.max(hours.streak, this.achievementHourEvidence.maxStreak),
      nightOutputPeak: hours.nightPeak,
      activity: this.achievementActivity,
      codex: codexSubsetTrusted ? codexSignals : {
        modelCount: 0, efforts: [], familyRootCounts: { astra: 0, sol: 0, luna: 0 },
      },
      antigravityTokens,
      antigravityOutputTokens,
      antigravityCachedInputTokens,
      antigravityOutputSessions,
      antigravitySubagentCalls,
      antigravityFamilyTokens,
      antigravityFamilyOutputTokens,
    });
    this.achievementCalendarLowerBounds = new Set(results.filter(result => !weekCoverageComplete &&
      positiveCalendarProof && result.progress > 0 &&
      (/^(active-days-|active-day-streak|active-weeks-|weekly-volume-|weekly-average-|dual-provider-days-|tri-provider-days-)/.test(result.id) ||
        result.id === 'streak-machine' || result.id === 'three-family-day' ||
        result.id === 'dual-provider-day' || result.id === 'tri-provider-day' ||
        (!calendar.codexEvidenceComplete && /^(astra|sol|luna)-days-/.test(result.id)) ||
        (!calendar.antigravityEvidenceComplete && /^antigravity-gemini-(pro|neon|flash)-days-/.test(result.id)))).map(result => result.id));
    const newlyEarned = results.filter((result) =>
      result.unlocked && !this.achievementGrants.has(result.id) &&
      !this.pendingAchievementGrants.has(result.id),
    );
    // Calibration silences the first reconciliation, not future levels for
    // the entire Extension Host lifetime. Retire only a ready, quiet domain's
    // usage rechecks; explicit local-action provenance is handled separately.
    for (const result of this.achievementCalibrationPending ? [] : results) {
      const domain = achievementEvidenceDomain(result);
      if (domain !== 'plugin' && this.achievementEvidenceStates[domain] === 'ready' && !notifyDomains.has(domain)) {
        this.silentAchievementRechecks.delete(result.id);
      }
    }
    // Each proof domain establishes its own quiet history baseline. A pending
    // calendar/hour migration cannot silence independently verified Tokens.
    if ((!this.achievementCalibrationPending || this.achievementCalibrationCommitting) && newlyEarned.length > 0 && this.context.globalState) {
      const ids = newlyEarned.map((result) => result.id);
      const moneyProvider = (id: AchievementId): 'claude' | 'codex' | 'antigravity' =>
        id.startsWith('claude-') ? 'claude' : id.startsWith('antigravity-') ? 'antigravity' : 'codex';
      const referencePricebooks = new Map(ids.filter(isAchievementMoneyId).map(id=>[id,
        this.achievementMoneyFacts[moneyProvider(id)]?.pricebookVersion]));
      const moneyStillEligible = (id: AchievementId): boolean => {
        if (!isAchievementMoneyId(id)) return true;
        const proof=this.achievementMoneyFacts[moneyProvider(id)];
        const rule=API_ACHIEVEMENT_DEFINITIONS.find(row=>row.id===id)!;
        const value=rule.scope==='cumulative' ? proof?.cumulative?.microUsd : proof?.[rule.scope];
        return !!proof && proof.pricebookVersion===referencePricebooks.get(id) && typeof value==='number' &&
          Number.isSafeInteger(value) && value>=rule.target && ['complete','partial'].includes(proof.coverage[rule.scope].status);
      };
      // Imported plugin ledgers are history too. Only a committed action that
      // actually crosses a catalog target can enable a plugin notice.
      const noticeIds = newlyEarned.filter(result => !this.achievementCalibrationPending && (result.group === 'plugin'
        ? this.observedPluginAchievementIds.has(result.id)
        : notifyDomains.has(achievementEvidenceDomain(result))))
        .map(result => result.id);
      const epoch = this.achievementPersistenceEpoch;
      const evidenceEpoch = this.usageAchievementEvidenceEpoch;
      const wasVisible = this.panel?.visible === true;
      for (const id of ids) this.pendingAchievementGrants.add(id);
      this.achievementWrite = this.achievementWrite.catch(() => undefined).then(async () => {
        try {
          if ((this.achievementCalibrationGuard&&!this.achievementCalibrationGuard())||epoch !== this.achievementPersistenceEpoch ||
              !this.setting<boolean>('enableAchievements', true)) return;
          const validIds = ids.filter(id => (this.isPluginAchievement(id) ||
            evidenceEpoch === this.usageAchievementEvidenceEpoch) && moneyStillEligible(id));
          if (validIds.length === 0) return;
          // Snapshot confirmed awards here, not before an earlier queued save
          // may fail. Failed saves remain eligible on the next normal update.
          let newlySavedIds = validIds;
          if (this.achievementRecordRepository && this.achievementRecordState) {
            const timeZone = resolveTimeZone(I18n.getTimezone());
            const recordedDay = dayKeyInZone(new Date(), timeZone);
            const append = await this.achievementRecordRepository.append(this.achievementRecordState.generation,
              validIds.map(id => {
                const local = this.isPluginAchievement(id) && this.observedPluginAchievementIds.has(id);
                // A ready domain alone cannot prove new source activity rather
                // than late historical reconciliation. Keep usage quiet until
                // producer-origin evidence is wired, instead of inventing a date.
                return { id, origin: local ? 'activity' as const : 'history' as const,
                  ...(isAchievementMoneyId(id) ? {referencePricebook:referencePricebooks.get(id)} : {}),
                  recordedDay: local ? recordedDay : null, timeZone: local ? timeZone : null };
              }), () => (!this.achievementCalibrationGuard||this.achievementCalibrationGuard())&&epoch === this.achievementPersistenceEpoch && !this.clearingAchievements &&
                this.setting<boolean>('enableAchievements', true) &&
                validIds.every(id => (this.isPluginAchievement(id) || evidenceEpoch === this.usageAchievementEvidenceEpoch) && moneyStillEligible(id)));
            this.achievementRecordState = append.store;
            this.achievementGrants = new Set(append.store.records.map(row => row.id));
            newlySavedIds = append.added.filter(row => row.unread).map(row => row.id);
          } else {
            const grants = [...new Set([...this.achievementGrants, ...validIds])].sort();
            await this.context.globalState.update('ccu.achievements.grants.v5', grants);
          }
          if (epoch !== this.achievementPersistenceEpoch) return;
          const confirmedIds = validIds.filter(id => this.isPluginAchievement(id) ||
            evidenceEpoch === this.usageAchievementEvidenceEpoch);
          for (const id of confirmedIds) {
            this.achievementGrants.add(id);
            this.observedPluginAchievementIds.delete(id);
          }
          if (wasVisible && this.panel?.visible &&
              Date.now() - this.lastAchievementNoticeAt > 300_000) {
            for (const id of notifiableAchievementIds(noticeIds)) {
              if (newlySavedIds.includes(id) && confirmedIds.includes(id) && !this.silentAchievementRechecks.has(id)) this.pendingAchievementNotice.add(id);
            }
          }
          this.dispatchAchievementNotice();
        } catch (error) {
          // No optimistic grant or notice survives a failed durable write.
          if(!this.achievementCalibrationPending)this.achievementNoticeBaseline.reset();
          if ((error as Error)?.message === 'achievement-record:generation') {
            this.clearingAchievements = true;
            this.pendingAchievementNotice.clear();
          }
        } finally {
          if (epoch === this.achievementPersistenceEpoch) {
            for (const id of ids) {
              if (this.isPluginAchievement(id) || evidenceEpoch === this.usageAchievementEvidenceEpoch) {
                this.pendingAchievementGrants.delete(id);
              }
            }
          }
        }
      });
    }
    return results;
  }

  private dispatchAchievementNotice(): void {
    if(this.achievementCalibrationPending)return;
    if (this.clearingAchievements || !this.setting<boolean>('enableAchievements', true) ||
        !this.setting<boolean>('showAchievementNotices', true) ||
        !this.panel?.visible || !this.achievementWindowFocused) {
      this.pendingAchievementNotice.clear();
      if (!this.setting<boolean>('enableAchievements', true)) this.observedPluginAchievementIds.clear();
      return;
    }
    if (!this.webviewClientReady || this.pendingAchievementNotice.size === 0) return;
    const attemptedAt = Date.now();
    if (attemptedAt - this.lastAchievementNoticeAt <= 300_000) {
      this.pendingAchievementNotice.clear();
      return;
    }
    const candidates = [...this.pendingAchievementNotice];
    const ids = highestEarnedAchievements(candidates.map((id) => ({
      id, group: 'combined' as const, progress: 1, target: 1, unlocked: true,
    }))).map((result) => result.id);
    this.pendingAchievementNotice.clear();
    if (this.achievementRecordRepository) {
      const repository = this.achievementRecordRepository;
      const state = this.achievementRecordState;
      const panel = this.panel;
      if (!state) return;
      const epoch = this.achievementPersistenceEpoch;
      const noticeEpoch = this.achievementNoticePreferenceEpoch;
      const canWrite = () => epoch === this.achievementPersistenceEpoch && !this.clearingAchievements &&
        noticeEpoch === this.achievementNoticePreferenceEpoch && this.setting<boolean>('showAchievementNotices', true) &&
        this.setting<boolean>('enableAchievements', true) && this.achievementWindowFocused &&
        this.panel === panel && panel.visible && this.webviewClientReady;
      this.achievementNoticeWrite = this.achievementNoticeWrite.catch(() => undefined).then(async () => {
        const reserved = await repository.reserveNotice(state.generation, candidates, Date.now(), canWrite);
        if (!canWrite()) return;
        this.achievementRecordState = reserved.store;
        this.lastAchievementNoticeAt = reserved.store.lastNoticeAt;
        if (!reserved.records.length) return;
        const actualIds = reserved.records.map(row => row.id);
        const packet = { id: randomBytes(24).toString('hex'), generation: reserved.store.generation,
          sequence: reserved.store.sequence, ids: actualIds };
        this.achievementNoticeInFlight = packet;
        void Promise.resolve(panel.webview.postMessage(this.achievementNoticeMessage(actualIds, packet.id)))
          .then(delivered => {
            if (!delivered && this.achievementNoticeInFlight === packet) this.achievementNoticeInFlight = undefined;
          }).catch(() => {
            if (this.achievementNoticeInFlight === packet) this.achievementNoticeInFlight = undefined;
          });
      }).catch(() => {
        // Lost delivery remains unread and consumes its reserved cooldown.
        this.achievementNoticeInFlight = undefined;
      });
      return;
    }
    // Reserve the disturbance budget before sending. Slow or rejected delivery
    // must not let another saved batch emit an immediate second notice.
    this.lastAchievementNoticeAt = attemptedAt;
    try {
      void Promise.resolve(this.panel.webview.postMessage(this.achievementNoticeMessage(ids))).catch(() => undefined);
    } catch {
      // Best-effort UI feedback, including synchronous host disposal errors:
      // never undo a saved award, retry noisily, or escape into a ready handler.
    }
  }

  private achievementNoticeMessage(batch: AchievementId[], noticeId?: string): Record<string, unknown> {
    const ids = highestEarnedAchievements(batch.map(id => ({ id, group: 'combined' as const,
      progress: 1, target: 1, unlocked: true }))).map(row => row.id);
    const copy = achievementCopyFor(I18n.getLocale());
    return { command: 'achievementUnlockNotice', noticeId,
      text: ids.length === 1 ? copy.unlockedNotice.replace('{name}', copy.titles[ids[0]])
        : copy.unlockedBatch.replace('{count}', I18n.formatNumber(ids.length)),
      iconFile: ids.length === 1 ? ACHIEVEMENT_IMAGE_FILES[ids[0]] : undefined,
      iconSrc: ids.length === 1 ? this.achievementWebviewIconSrc(ids[0]) : undefined };
  }

  /** Withdraw delivery only; awards, unread receipts and producer proof survive. */
  retireAchievementNotices(): void {
    this.achievementNoticePreferenceEpoch += 1;
    this.pendingAchievementNotice.clear();
    this.achievementNoticeInFlight = undefined;
    if (this.panel && this.webviewClientReady) {
      try { void Promise.resolve(this.panel.webview.postMessage({ command: 'achievementNoticeDismiss' })).catch(() => undefined); }
      catch { /* Records stay unread if the panel was disposed. */ }
    }
  }

  /** Existing native focus ownership, without another listener or polling loop. */
  setAchievementWindowFocused(focused: boolean): void {
    const returning = focused && !this.achievementWindowFocused;
    this.achievementWindowFocused = focused;
    if (!focused) {
      this.achievementUnreadPacket = undefined;
      this.pendingAchievementNotice.clear();
      this.achievementNoticeInFlight = undefined;
      if (this.panel && this.webviewClientReady) {
        try { void Promise.resolve(this.panel.webview.postMessage({ command: 'achievementNoticeDismiss' })).catch(() => undefined); }
        catch { /* Disposed panel; records remain unread. */ }
      }
    }
    if (returning && this.currentTab === 'achievements' && this.panel?.visible && this.webviewClientReady &&
        this.setting<boolean>('enableAchievements', true)) this.updateWebview();
  }

  private achievementGroupOrComboVisible(idOrKey: string, group: AchievementGroup): boolean {
    if ((group === 'claude' || group === 'codex' || group === 'antigravity') && !this.providerAvailability[group]) {
      return false;
    }
    const enabledCount = Number(this.providerAvailability.claude) +
      Number(this.providerAvailability.codex) +
      Number(this.providerAvailability.antigravity);
    if (idOrKey.startsWith('dual-provider-') && enabledCount < 2) return false;
    if (idOrKey.startsWith('tri-provider-') && enabledCount < 3) return false;
    return true;
  }

  private achievementRecordVisible(id: AchievementId): boolean {
    const rule = ACHIEVEMENT_DEFINITIONS.find(row => row.id === id);
    return !!rule && this.achievementGroupOrComboVisible(id, rule.group);
  }

  unreadAchievementPacket(visibleIds: string[]): NonNullable<UsageWebviewProvider['achievementUnreadPacket']> | undefined {
    const state = this.achievementRecordState;
    if (!state || this.clearingAchievements || !this.setting<boolean>('enableAchievements', true)) {
      this.achievementUnreadPacket = undefined; return undefined;
    }
    const old = this.achievementUnreadPacket;
    const sameContext = old && old.generation === state.generation && old.provider === this.currentProvider &&
      old.documentId === this.dashboardDocumentId;
    const batch = selectUnreadAchievementBatch(state.records, visibleIds, sameContext ? old.batch : undefined);
    if (!batch.records.length) { this.achievementUnreadPacket = undefined; return undefined; }
    const sameGroup = sameContext && batch.sequence === old.batch.sequence &&
      batch.records.length === old.batch.records.length && batch.records.every((row, index) =>
        row.id === old.batch.records[index].id && row.seq === old.batch.records[index].seq);
    if (sameGroup) { old.batch = batch; return old; }
    return this.achievementUnreadPacket = { id: randomBytes(24).toString('hex'), documentId: this.dashboardDocumentId,
      generation: state.generation, provider: this.currentProvider, batch };
  }

  private async acknowledgeAchievementSummary(message: Record<string, unknown>): Promise<void> {
    const packet = this.achievementUnreadPacket, repository = this.achievementRecordRepository, panel = this.panel;
    if (!packet || !repository || message.summaryId !== packet.id || message.documentId !== packet.documentId) return;
    const epoch = this.achievementPersistenceEpoch;
    const canWrite = () => epoch === this.achievementPersistenceEpoch && !this.clearingAchievements &&
      this.setting<boolean>('enableAchievements', true) && this.currentTab === 'achievements' &&
      this.currentProvider === packet.provider && this.dashboardDocumentId === packet.documentId &&
      this.achievementUnreadPacket === packet && this.achievementWindowFocused && this.webviewClientReady &&
      !!panel && this.panel === panel && panel.visible &&
      this.achievementRecordState?.generation === packet.generation &&
      packet.batch.records.every(row => this.achievementRecordVisible(row.id));
    if (!canWrite()) return;
    const operation = this.achievementWrite.catch(() => undefined).then(async () => {
      if (!canWrite()) return;
      try {
        const saved = await repository.acknowledgeRecords(packet.generation, packet.batch.sequence,
          packet.batch.records.map(row => row.id), canWrite);
        if (!canWrite()) return;
        this.achievementRecordState = saved;
        this.achievementGrants = new Set(saved.records.map(row => row.id));
      } catch {
        if (canWrite()) {
          try { await panel!.webview.postMessage({ command: 'achievementSummaryResult', summaryId: packet.id,
            documentId: packet.documentId, ok: false }); } catch { /* Unread state remains unchanged. */ }
        }
        return;
      }
      this.achievementUnreadPacket = undefined;
      try { this.updateWebview(); } catch { /* Durable receipt succeeded; later refresh hydrates it. */ }
    });
    this.achievementWrite = operation;
    await operation;
  }

  private async acknowledgeAchievementNotice(id: unknown): Promise<void> {
    const packet = this.achievementNoticeInFlight;
    const repository = this.achievementRecordRepository;
    if (!packet || !repository || id !== packet.id) return;
    const epoch = this.achievementPersistenceEpoch;
    const noticeEpoch = this.achievementNoticePreferenceEpoch;
    const canWrite = () => epoch === this.achievementPersistenceEpoch && !this.clearingAchievements &&
      noticeEpoch === this.achievementNoticePreferenceEpoch && this.setting<boolean>('showAchievementNotices', true) &&
      this.setting<boolean>('enableAchievements', true) && this.achievementWindowFocused &&
      this.panel?.visible === true && this.webviewClientReady && this.achievementNoticeInFlight === packet;
    try {
      const saved = await repository.acknowledgeRecords(packet.generation, packet.sequence, packet.ids, canWrite);
      if (canWrite()) this.achievementRecordState = saved;
    } catch { /* Failed/stale confirmation leaves unread records intact. */ }
    finally { if (this.achievementNoticeInFlight === packet) this.achievementNoticeInFlight = undefined; }
  }

  private async handleAchievementPinMessage(message: Record<string, unknown>): Promise<void> {
    const repository = this.achievementRecordRepository, state = this.achievementRecordState;
    const { key, selected, generation } = message;
    if (!repository || !state || message.documentId !== this.dashboardDocumentId ||
        typeof key !== 'string' || typeof selected !== 'boolean') return;
    const replyFailure = () => {
      try { void Promise.resolve(this.panel?.webview.postMessage({command:'achievementPinResult',key,ok:false,reason:'failed',
        documentId:this.dashboardDocumentId})).catch(() => undefined); } catch { /* Retired panel. */ }
    };
    if (generation !== state.generation) { replyFailure(); return; }
    const ids = ACHIEVEMENT_SERIES[key] ?? [key];
    const rule = ACHIEVEMENT_DEFINITIONS.find(row => row.id === ids[0]);
    if (!rule) return;
    // Disabled sources cannot acquire a pin, but their saved preferences remain removable.
    const sourceAllowed = () => !selected || this.achievementGroupOrComboVisible(key, rule.group);
    if (!sourceAllowed()) { replyFailure(); return; }
    if (selected && !state.records.some(row => ids.includes(row.id))) { replyFailure(); return; }
    const epoch = this.achievementPersistenceEpoch, panel = this.panel;
    const canWrite = () => epoch === this.achievementPersistenceEpoch && !this.clearingAchievements &&
      this.setting<boolean>('enableAchievements', true) && !!panel && this.panel === panel &&
      panel.visible && this.webviewClientReady && this.achievementWindowFocused && sourceAllowed() &&
      this.dashboardDocumentId === message.documentId;
    if (!canWrite()) { replyFailure(); return; }
    let reason: 'limit' | 'failed' | 'old-writer' | undefined;
    const operation = this.achievementWrite.catch(() => undefined).then(async () => {
      try {
        const saved = await repository.setPinned(generation as number, key, selected, canWrite);
        if (!canWrite()) return;
        this.achievementRecordState = saved;
        this.achievementGrants = new Set(saved.records.map(row => row.id));
      } catch (error) {
        reason = (error as Error)?.message === 'achievement-record:pin-limit' ? 'limit' :
          (error as Error)?.message === 'achievement-record:old-writer' ? 'old-writer' : 'failed';
      }
      if (!reason && canWrite()) {
        try { this.updateWebview(); } catch { /* Saved state remains valid; refresh can hydrate it later. */ }
      }
    });
    this.achievementWrite = operation;
    await operation;
    if (this.panel === panel && message.documentId === this.dashboardDocumentId) {
      try { await panel!.webview.postMessage({ command: 'achievementPinResult', key, ok: !reason && canWrite(), reason:reason ?? (canWrite() ? undefined : 'failed'),
        documentId: this.dashboardDocumentId }); }
      catch { /* No successful save was claimed. */ }
    }
  }

  /** Mode/reorder are revision-bound whole-list intents; single pins merge separately. */
  private async handleAchievementShowcaseMessage(message: Record<string, unknown>): Promise<void> {
    const repository = this.achievementRecordRepository, state = this.achievementRecordState;
    const { action, generation, revision } = message;
    if (!repository || !state || message.documentId !== this.dashboardDocumentId ||
        !Number.isSafeInteger(revision) || (revision as number) < 0 ||
        (action !== 'mode' && action !== 'reorder')) return;
    const replyFailure = () => {
      try { void Promise.resolve(this.panel?.webview.postMessage({command:'achievementShowcaseResult',ok:false,reason:'failed',
        documentId:this.dashboardDocumentId})).catch(() => undefined); } catch { /* Retired panel. */ }
    };
    if (generation !== state.generation) { replyFailure(); return; }
    if (action === 'mode' && message.mode !== 'automatic' && message.mode !== 'manual') return;
    if (action === 'reorder' && (!Array.isArray(message.keys) || message.keys.length > 6 ||
        !message.keys.every(key => typeof key === 'string' && achievementGalleryKey(key) !== undefined))) return;
    const epoch = this.achievementPersistenceEpoch, panel = this.panel;
    const canWrite = () => epoch === this.achievementPersistenceEpoch && !this.clearingAchievements &&
      this.setting<boolean>('enableAchievements', true) && !!panel && this.panel === panel && panel.visible &&
      this.webviewClientReady && this.achievementWindowFocused && message.documentId === this.dashboardDocumentId;
    if (!canWrite()) { replyFailure(); return; }
    let reason: 'failed' | 'old-writer' | undefined;
    const operation = this.achievementWrite.catch(() => undefined).then(async () => {
      try {
        const saved = action === 'mode'
          ? await repository.setShowcaseMode(generation as number, message.mode as 'automatic' | 'manual', revision as number, canWrite)
          : await repository.reorderPinned(generation as number, message.keys as string[], revision as number, canWrite);
        if (!canWrite()) return;
        this.achievementRecordState = saved;
        this.achievementGrants = new Set(saved.records.map(row => row.id));
        this.updateWebview();
      } catch (error) {
        reason = (error as Error)?.message === 'achievement-record:old-writer' ? 'old-writer' : 'failed';
        // A stale reorder must not be retried automatically against a peer's new list.
        if ((error as Error)?.message === 'achievement-record:pin-stale' && canWrite()) {
          try { this.achievementRecordState = await repository.initialize([], canWrite); this.updateWebview(); } catch { /* Retry remains explicit. */ }
        }
      }
    });
    this.achievementWrite = operation;
    await operation;
    if (this.panel===panel && message.documentId===this.dashboardDocumentId) try { await panel!.webview.postMessage({ command: 'achievementShowcaseResult', ok: !reason && canWrite(), reason:reason ?? (canWrite() ? undefined : 'failed'),
      documentId: this.dashboardDocumentId }); } catch { /* No optimistic save. */ }
  }

  /** Clear-all waits for any earlier award write before deleting its record. */
  async clearAchievementGrants(options?: { holdUntilReload?: boolean }): Promise<void> {
    let cleared = false;
    this.clearingAchievements = true;
    this.achievementOverviewSelection = undefined;
    this.achievementPersistenceEpoch += 1;
    this.claudeAchievementObservation = undefined;
    this.claudeAchievementObservedThrough = undefined;
    this.acceptedClaudeAchievement = undefined;
    this.codexAchievementObservation = undefined;
    this.codexAchievementObservedThrough = undefined;
    this.acceptedCodexAchievement = undefined;
    this.usageAchievementReceipts.clear();
    this.achievementUnreadPacket = undefined;
    this.achievementNoticeInFlight = undefined;
    this.achievementNoticeBaseline.reset();
    this.pendingAchievementNotice.clear();
    this.pendingAchievementGrants.clear();
    this.observedPluginAchievementIds.clear();
    this.acceptedAchievementPreview.clear();
    this.pendingAchievementActivity = undefined;
    this.pendingAchievementRecordActions.clear();
    try {
      await this.achievementWrite.catch(() => undefined);
      await this.achievementActivityWrite.catch(() => undefined);
      await this.achievementHourWrite.catch(() => undefined);
      await this.achievementCalendarWrite.catch(() => undefined);
      const resetRelatedState = async () => {
        const deletions = await Promise.allSettled([
          this.context.globalState.update('ccu.achievements.grants.v1', undefined),
          this.context.globalState.update('ccu.achievements.grants.v2', undefined),
          this.context.globalState.update('ccu.achievements.grants.v3', undefined),
          this.context.globalState.update('ccu.achievements.grants.v4', undefined),
          this.context.globalState.update('ccu.achievements.grants.v5', undefined),
          this.context.globalState.update('ccu.achievements.structuralAudit.v1', undefined),
          this.context.globalState.update('ccu.achievements.tokenAudit.v1', undefined),
          this.context.globalState.update('ccu.achievements.bucketAudit.v1', undefined),
          this.context.globalState.update('ccu.achievements.manifestAudit.v1', undefined),
          this.context.globalState.update('ccu.achievements.calendarAudit.v1', undefined),
          this.context.globalState.update('ccu.achievements.calibrationAudit.v1', undefined),
          this.context.globalState.update('ccu.achievements.calibrationPending.v1', undefined),
          this.context.globalState.update('ccu.achievements.calendarPeak.v1', undefined),
          this.context.globalState.update('ccu.achievements.activity.v1', undefined),
          this.context.globalState.update('ccu.achievements.activity.v2', undefined),
          this.context.globalState.update('ccu.achievements.hours.v1', undefined),
          this.context.globalState.update('ccu.achievements.hours.v2', undefined),
          this.context.globalState.update('ccu.achievements.hours.v3', undefined),
        ]);
        // A failed delete must not reopen event recording while sibling deletes
        // are still in flight and could erase a newly saved action.
        const failure = deletions.find((result) => result.status === 'rejected');
        if (failure?.status === 'rejected') throw failure.reason;
      };
      if (this.achievementRecordRepository) {
        this.achievementRecordState = await this.achievementRecordRepository.clear(resetRelatedState);
        this.achievementRecordLoadFailed = false;
      } else { await resetRelatedState(); }
      this.achievementGrants.clear();
      this.achievementActivity = emptyAchievementActivity();
      this.achievementHourEvidence = { schemaVersion: 3, maxStreak: 0 };
      this.achievementHourCache = undefined;
      this.achievementCalendarPeak = undefined;
      cleared = true;
    } finally {
      this.pendingAchievementNotice.clear();
      // Partial deletion must stay fail-closed: stale memory must not restore
      // deleted activity. A successful explicit retry (or reload) reconciles it.
      this.clearingAchievements = !cleared || options?.holdUntilReload === true;
    }
  }

  private achievementHourSignals(): { streak: number; nightPeak: boolean } {
    // Match indexed projections and Intl's explicit zone contract: '' is the
    // user's system-zone preference, not a usable proof/formatter zone.
    const timeZone = resolveTimeZone(I18n.getTimezone());
    const asOfUtcHour = Math.floor(Date.now() / 3_600_000);
    const cached = this.achievementHourCache;
    const records = this.acceptedClaudeAchievement?.records ?? this.allRecords;
    const codex = this.acceptedCodexAchievement?.view ?? this.codexView;
    const agIndex = this.revokedAchievementEvidence.has('antigravity') ? undefined : this.antigravitySnapshot?.index;
    const agView = this.revokedAchievementEvidence.has('antigravity') ? null : this.antigravityView;
    if (cached && cached.records === records && cached.codex === codex &&
        cached.antigravityIndex === agIndex &&
        cached.timeZone === timeZone && cached.asOfUtcHour === asOfUtcHour) return cached;
    const claudeHours = this.revokedAchievementEvidence.has('claude')
      ? [] : collectClaudeOutputHours(records);
    const codexRows = Object.fromEntries(Object.entries(codex?.last30DaysHourlyByDay ?? {})
      .map(([day, rows]) => [day, rows.map((row) => ({ hour: row.hour, output: row.total.output }))]));
    const manifestVerified = !this.revokedAchievementEvidence.has('codex') &&
      codex?.currentManifestVerified === true;
    const codexHourlyComplete = manifestVerified && !!codex?.hourlyCoverage.complete &&
      codex.hourlyCoverage.timeZone === timeZone &&
      !!codex.periodCoverage.last30Days.complete &&
      !!codex.coverage.identity.complete;
    const historicalProof = codex?.outputHourProof;
    const codexHours = manifestVerified && historicalProof?.complete
      ? historicalProof.hours
      : collectCodexOutputHours(codexRows, timeZone, codexHourlyComplete);
    const agHoursComplete = Boolean(agIndex && agView?.coverage.complete === true);
    const agHours = collectAntigravityOutputHours(agIndex, agHoursComplete, Date.now());
    const combined = [...new Set([...claudeHours, ...codexHours, ...agHours])];
    const streak = longestOutputHourStreak(combined);
    // Compare equal observation windows; a single old token-heavy task cannot
    // dominate because the portrait counts output-positive hours, not tokens.
    const cutoff = Math.floor(Date.now() / 3_600_000) - 30 * 24;
    const nightPeak = (!(this.acceptedClaudeAchievement?.allTime || this.providerAvailability.claude) || !this.revokedAchievementEvidence.has('claude')) &&
      (!(this.acceptedCodexAchievement || this.providerAvailability.codex) || codexHourlyComplete ||
      (manifestVerified && historicalProof?.complete === true)) &&
      (!this.providerAvailability.antigravity || agHoursComplete) &&
      nightOutputPeak(combined.filter((hour) => hour >= cutoff), timeZone);
    this.achievementHourCache = { records, codex, antigravityIndex: agIndex, timeZone, asOfUtcHour, streak, nightPeak };
    const next = updateHourEvidence(this.achievementHourEvidence, streak);
    if (!this.achievementCalibrationPending && next !== this.achievementHourEvidence) {
      const epoch = this.achievementPersistenceEpoch;
      const evidenceEpoch = this.usageAchievementEvidenceEpoch;
      this.achievementHourWrite = this.achievementHourWrite.catch(() => undefined)
        .then(async () => {
          if (epoch !== this.achievementPersistenceEpoch || evidenceEpoch !== this.usageAchievementEvidenceEpoch) return;
          if (!this.setting<boolean>('enableAchievements', true)) {
            this.achievementHourCache = undefined;
            return;
          }
          const retained = updateHourEvidence(this.achievementHourEvidence, next.maxStreak);
          if (retained === this.achievementHourEvidence) return;
          const saved = await this.saveAchievementDerivedState('hours', retained, epoch);
          if (epoch !== this.achievementPersistenceEpoch) return;
          this.achievementHourEvidence = saved?.current.hours ?? retained;
        });
      // Skipped or failed writes must leave unchanged source proof retryable.
      void this.achievementHourWrite.catch(() => {
        if (epoch === this.achievementPersistenceEpoch) this.achievementHourCache = undefined;
      });
    }
    return { streak, nightPeak };
  }

  private persistAchievementActivity(next: AchievementActivity): void {
    if (this.clearingAchievements || !this.setting<boolean>('enableAchievements', true) ||
        next === (this.pendingAchievementActivity ?? this.achievementActivity)) return;
    const epoch = this.achievementPersistenceEpoch;
    this.pendingAchievementActivity = next;
    this.achievementActivityWrite = this.achievementActivityWrite
      .catch(() => undefined)
      .then(async () => {
        try {
          if (epoch !== this.achievementPersistenceEpoch ||
              !this.setting<boolean>('enableAchievements', true)) return;
          const saved = await this.saveAchievementDerivedState('activity', next, epoch);
          if (epoch !== this.achievementPersistenceEpoch) return;
          const previous = saved?.previous.activity ?? this.achievementActivity;
          this.achievementActivity = saved?.current.activity ?? next;
          if (!this.setting<boolean>('enableAchievements', true)) return;
          const newlyObserved = saved ? [] : newlyUnlockedPluginAchievements(previous, this.achievementActivity);
          for (const id of newlyObserved) {
            if (this.achievementGrants.has(id)) continue;
            this.observedPluginAchievementIds.add(id);
            this.silentAchievementRechecks.delete(id);
          }
          if (saved && this.achievementRecordState) {
            this.achievementGrants = new Set(this.achievementRecordState.records.map(row => row.id));
            if (this.panel?.visible && Date.now() - this.lastAchievementNoticeAt > 300_000) {
              for (const id of notifiableAchievementIds(saved.added)) this.pendingAchievementNotice.add(id);
            }
          }
          // Persist independently of presentation. Hidden/closed panels do not
          // delay an already successful local action until a future render.
          this.achievementResults();
          if (this.panel?.visible && this.webviewClientReady) {
            this.updateWebview();
          }
          // A replacement retires client readiness. Keep the new batch queued
          // for its ready ACK instead of consuming it against the old document.
          this.dispatchAchievementNotice();
        } catch {
          // Keep actions out of evaluation until their ledger is saved.
        } finally {
          if (epoch === this.achievementPersistenceEpoch &&
              this.pendingAchievementActivity === next) this.pendingAchievementActivity = undefined;
        }
      });
  }

  private deferAchievementRecordAction(key: string, action: () => void): boolean {
    if (!this.achievementRecordRepository || this.achievementRecordState) return false;
    if (this.clearingAchievements || this.achievementRecordLoadFailed || !this.setting<boolean>('enableAchievements', true)) return true;
    this.pendingAchievementRecordActions.set(key, action);
    this.ensureAchievementRecords();
    return true;
  }

  private recordAchievementSettingChange(key: string, changed: boolean): void {
    if (!changed || !isAchievementSettingKey(key)) return;
    if (this.deferAchievementRecordAction('setting:' + key, () => this.recordAchievementSettingChange(key, changed))) return;
    this.persistAchievementActivity(
      recordAchievementSettingChange(this.pendingAchievementActivity ?? this.achievementActivity, key, changed));
  }

  private isPluginAchievement(id: AchievementId): boolean {
    return ACHIEVEMENT_DEFINITIONS.some(rule => rule.id === id && rule.group === 'plugin');
  }

  private recordAchievementFeature(feature: AchievementFeature): void {
    if (!['achievementGalleryViewed', 'achievementSharePreview', 'localShareExport', 'localAdviceFeedback'].includes(feature)) return;
    if (this.deferAchievementRecordAction('feature:' + feature, () => this.recordAchievementFeature(feature))) return;
    this.persistAchievementActivity(recordAchievementFeature(
      this.pendingAchievementActivity ?? this.achievementActivity, feature));
  }

  achievementStatisticsSectionsMap(): Record<string, 'models' | 'tokens'> {
    const map: Record<string, 'models' | 'tokens'> = {};
    for (const entry of ACHIEVEMENT_GALLERY) {
      const section = this.achievementStatisticsSection(entry.key);
      if (section) {
        map[entry.key] = section;
      }
    }
    return map;
  }

  private achievementStatisticsSection(key: string): 'models' | 'tokens' | undefined {
    const provider = this.currentProvider;
    const destination = achievementStatisticsDestination(key, provider);
    if (!destination || (provider !== 'claude' && provider !== 'codex') ||
        !this.providerAvailability[provider] || this.revokedAchievementEvidence.has(provider)) return undefined;
    if (provider === 'claude') {
      const data = this.allTimeData;
      if (!data || !(data.totalInputTokens + data.totalOutputTokens +
          data.totalCacheCreationTokens + data.totalCacheReadTokens > 0)) return undefined;
      if (destination.section === 'models' && !Object.keys(data.modelBreakdown).some(model =>
          claudeAchievementFamily(model) === destination.family)) return undefined;
    } else {
      const data = this.codexView?.allTime;
      if (!data || !(data.total.processed > 0)) return undefined;
      if (destination.section === 'models' && !data.models.some(row =>
          codexModelFamily(row.key) === destination.family)) return undefined;
    }
    return destination.section;
  }

  renderAchievementEffortStatistics(tierInput: number): string {
    return achievementsPanel.renderAchievementEffortStatistics.call(this.host(), tierInput);
  }

  private achievementWebviewIconSrc(id: AchievementId): string {
    return achievementsPanel.achievementWebviewIconSrc.call(this.host(), id);
  }

  renderAchievementData(): string {
    return achievementsPanel.renderAchievementData.call(this.host());
  }

  /** One common disclosure; historical books keep their exact award association. */
  renderAchievementMoneyReferences(): string {
    return achievementsPanel.renderAchievementMoneyReferences.call(this.host());
  }

  private retainedCalendarAchievement(id:AchievementId):boolean {
    return isRollingSevenDayAchievement(id)&&this.achievementGrants.has(id)&&
      this.achievementRecordState?.records.find(row=>row.id===id)?.ruleVersion!==3;
  }

  private earnedAchievements(): AchievementResult[] {
    return this.achievementResults().map((result) => ({
      ...result,
      unlocked: result.unlocked || this.achievementGrants.has(result.id),
    }));
  }

  private achievementShareSvg(ids: readonly string[] | undefined): string {
    const copy = achievementCopyFor(I18n.getLocale());
    const selected = selectShareAchievements(this.earnedAchievements(), ids);
    if (selected.length === 0) return '';
    return renderAchievementShareSvg({
      selected,
      retainedCalendarIds:selected.filter(id=>this.retainedCalendarAchievement(id)),
      titles: copy.titles,
      heading: copy.shareTitle,
      subtitle: copy.intro,
      groups: copy.groups,
      levels: copy.levels,
      milestone: copy.milestone,
      footer: copy.heading,
      locale: I18n.getLocale(),
    });
  }

  renderAchievementSharePresentation(selected: SharingTemplate): string {
    return achievementsPanel.renderAchievementSharePresentation.call(this.host(), selected);
  }

  /**
   * The ⚙ Settings tab: every setting, grouped, editable in place. Core
   * settings (language / dataDirectory) still write to VS Code config; secrets
   * go to SecretStorage and the rest use the dashboard-managed store. Setting
   * labels/help are English (technical); group headers + chrome are localised.
   */
  renderSettingsPanel(provider: SettingProvider): string {
    return settingsPanel.renderSettingsPanel.call(this.host(), provider);
  }


  /** One row in the settings panel: label + help + the right input control. The
   * label / help follow the plugin language (I18n.settingText), falling back to
   * the catalog English for the English UI. */
  renderQuotaFormatSettingRow(it: SettingView): string {
    return settingsPanel.renderQuotaFormatSettingRow.call(this.host(), it);
  }

  renderSettingRow(it: SettingView): string {
    return settingsPanel.renderSettingRow.call(this.host(), it);
  }

  antigravityAsCodexTotals(totals: AntigravityMetricTotals): CodexMetricTotals {
    return antigravityPanels.antigravityAsCodexTotals.call(this.host(), totals);
  }

  antigravityCostHelp(cost: EquivalentCostBreakdown): string {
    return antigravityPanels.antigravityCostHelp.call(this.host(), cost);
  }

  antigravityCostLabel(cost: EquivalentCostBreakdown, processedTokens: number): string {
    return antigravityPanels.antigravityCostLabel.call(this.host(), cost, processedTokens);
  }

  private antigravityProgressText(progress: AntigravityIndexProgress): string {
    return antigravityPanels.antigravityProgressText.call(this.host(), progress);
  }

  renderAntigravityEmptyState(): string {
    return antigravityPanels.renderAntigravityEmptyState.call(this.host());
  }

  renderAntigravityScopeSummary(scope: AntigravityScopeView): string {
    return antigravityPanels.renderAntigravityScopeSummary.call(this.host(), scope);
  }

  renderAntigravityHourlyChart(rows: AntigravityHourlyUsageView[]): string {
    return antigravityPanels.renderAntigravityHourlyChart.call(this.host(), rows);
  }

  renderAntigravityHourlyBreakdown(
    rows: AntigravityHourlyUsageView[],
    partial: boolean,
    day?: string,
  ): string {
    return antigravityPanels.renderAntigravityHourlyBreakdown.call(this.host(), rows, partial, day);
  }

  renderAntigravityTodayData(): string {
    return antigravityPanels.renderAntigravityTodayData.call(this.host());
  }

  renderAntigravityDailyTable(
    rows: AntigravityDailyUsageView[],
    hourlyByDay: Record<string, AntigravityHourlyUsageView[]>,
    detailIdPrefix: 'codex-hourly-detail-' | 'codex-alltime-hourly-detail-',
    partial: boolean,
  ): string {
    return antigravityPanels.renderAntigravityDailyTable.call(this.host(), rows, hourlyByDay, detailIdPrefix, partial);
  }

  renderAntigravityMonthData(selectedRange = false): string {
    return antigravityPanels.renderAntigravityMonthData.call(this.host(), selectedRange);
  }

  private renderAntigravityMonthDailyDetail(
    month: string,
    rows: AntigravityDailyUsageView[],
    hourlyByDay: Record<string, AntigravityHourlyUsageView[]>,
  ): string {
    return antigravityPanels.renderAntigravityMonthDailyDetail.call(this.host(), month, rows, hourlyByDay);
  }

  renderAntigravityAllTimeData(): string {
    return antigravityPanels.renderAntigravityAllTimeData.call(this.host());
  }

  renderAntigravitySessionData(): string {
    return antigravityPanels.renderAntigravitySessionData.call(this.host());
  }

  renderAntigravityProjectData(): string {
    return antigravityPanels.renderAntigravityProjectData.call(this.host());
  }

  renderTodayData(provider: SettingProvider = 'claude'): string {
    return overviewPanel.renderTodayData.call(this.host(), provider);
  }

  renderClaudeQuotaCard(): string {
    return overviewPanel.renderClaudeQuotaCard.call(this.host());
  }

  renderCodexTodayHourly(view: CodexUsageView): string {
    return overviewPanel.renderCodexTodayHourly.call(this.host(), view);
  }

  renderCodexHourlyBreakdown(
    rows: CodexHourlyUsageView[],
    coverage: {
      indexedFiles: number;
      totalFiles: number;
      complete: boolean;
    },
    day?: string,
  ): string {
    return overviewPanel.renderCodexHourlyBreakdown.call(this.host(), rows, coverage, day);
  }

  /** Opt-in (showEfficiency) efficiency chips appended to a usage summary:
   * cost per message (exact: cost ÷ messages) and realised cache savings
   * (cacheRead tokens × the input−cacheRead price gap, per model). Off by
   * default — not everyone wants cost-efficiency framing. */
  renderEfficiencyChipItems(data: UsageData): string[] {
    return overviewPanel.renderEfficiencyChipItems.call(this.host(), data);
  }

  renderEfficiencyChips(data: UsageData): string {
    return overviewPanel.renderEfficiencyChips.call(this.host(), data);
  }

  renderClaudeNativeTelemetry(data: UsageData, leadingPills: string[] = []): string {
    return overviewPanel.renderClaudeNativeTelemetry.call(this.host(), data, leadingPills);
  }

  renderCodexIndexedSubtotal(indexedSubtotal?: boolean): string {
    return overviewPanel.renderCodexIndexedSubtotal.call(this.host(), indexedSubtotal);
  }

  renderCodexEmptyState(): string {
    return overviewPanel.renderCodexEmptyState.call(this.host());
  }

  renderCodexProgressText(progress: CodexRenderProgress): string {
    return overviewPanel.renderCodexProgressText.call(this.host(), progress);
  }

  private codexProgressText(progress: CodexRenderProgress): string {
    return overviewPanel.codexProgressText.call(this.host(), progress);
  }

  renderUsageData(
    data: UsageData | null,
    provider: SettingProvider = 'claude',
    codexScope: CodexUsageScopeView | null = null,
  ): string {
    return overviewPanel.renderUsageData.call(this.host(), data, provider, codexScope);
  }

  renderMonthData(provider: SettingProvider = 'claude'): string {
    return overviewPanel.renderMonthData.call(this.host(), provider);
  }

  private renderCodexMonthDailyDetail(
    month: string,
    rows: CodexDailyUsageView[],
  ): string {
    return overviewPanel.renderCodexMonthDailyDetail.call(this.host(), month, rows);
  }

  renderAllTimeData(provider: SettingProvider = 'claude'): string {
    return overviewPanel.renderAllTimeData.call(this.host(), provider);
  }

  weeklyValuePoints(provider: SettingProvider): WeeklyValuePoint[] {
    return overviewPanel.weeklyValuePoints.call(this.host(), provider);
  }

  /** Shared reset-aligned allowance-value renderer for Claude and Codex. The
   * chart deliberately reuses the dashboard's existing stacked-bar classes:
   * blue is observed use, green is the inferred unused share. */
  renderWeeklyValuePanel(provider: SettingProvider): string {
    return overviewPanel.renderWeeklyValuePanel.call(this.host(), provider);
  }

  /** Claude's legacy Share Card remains a provider-truthful presentation inside
   * the one sharing workspace. Its complete preview precedes every control. */
  renderShareCardPanel(selected: SharingTemplate): string {
    return comparePanel.renderShareCardPanel.call(this.host(), selected);
  }

  renderClaudeHeatmapPresentation(selected: SharingTemplate): string {
    return comparePanel.renderClaudeHeatmapPresentation.call(this.host(), selected);
  }

  /** The Compare and Claude heatmaps consume the same per-day projection.
   * Share it across Webview renders; a changed record array is invalidated by
   * updateData, and the timezone remains part of the cache identity. */
  getClaudeDailyUsageMap(timeZone: string): ReturnType<typeof ClaudeDataLoader.getDailyUsageMap> {
    const cached = this.claudeDailyUsageCache;
    if (cached?.dailyRows === this.dailyDataForEveryDay && cached.timeZone === timeZone) {
      return cached.daily;
    }
    const daily = Object.fromEntries(this.dailyDataForEveryDay.map(({ date, data }) => [
      date,
      {
        tokens: data.totalInputTokens + data.totalOutputTokens +
          data.totalCacheCreationTokens + data.totalCacheReadTokens,
        cost: data.totalCost,
        // The unified sharing surfaces currently render token activity only.
        // Do not invent a distinct-session count from message aggregates.
        sessions: 0,
      },
    ]));
    this.claudeDailyUsageCache = {
      dailyRows: this.dailyDataForEveryDay,
      timeZone,
      daily,
    };
    return daily;
  }

  /** Build the share-card SVG from already-indexed local usage. Shared by the
   * preview (postMessage back) and local export paths. */
  private buildShareCardSvgFor(
    range: string,
    scope: string,
    sections: Partial<ShareSections>,
    opts: { avatarDataUri?: string; username?: string; fullNumbers?: boolean; theme?: ShareCardTheme } = {}
  ): string {
    const input = ClaudeDataLoader.buildShareInput(this.allRecords, range, scope);
    const merged: ShareSections = { ...DEFAULT_SECTIONS, ...sections };
    const kind = vscode.window.activeColorTheme?.kind;
    const isDark = kind === vscode.ColorThemeKind.Dark || kind === vscode.ColorThemeKind.HighContrast;
    // Landscape only for now (other sizes need per-size tuning — a later patch).
    return renderShareCardSvg(buildShareCardData(input, merged), {
      ...opts,
      isDark,
      lang: I18n.getLocale(),
      formatCurrency: (amountUsd) => I18n.formatCurrency(amountUsd),
    });
  }

  renderSessionData(provider: SettingProvider = 'claude'): string {
    return sessionsPanel.renderSessionData.call(this.host(), provider);
  }

  renderClaudeSessionTelemetryDetail(
    session: SessionUsage,
    dc: ReturnType<typeof claudeDiagnosticsCopyFor>,
  ): string {
    return sessionsPanel.renderClaudeSessionTelemetryDetail.call(this.host(), session, dc);
  }

  formatAdviceSnoozeDate(value: number): string {
    return insightsPanel.formatAdviceSnoozeDate.call(this.host(), value);
  }

  /** Reading-friendly date/time: "Today HH:MM", "Yesterday HH:MM", "MM-DD HH:MM" or "YYYY-MM-DD". */
  formatDateTime(date: Date, now: Date = new Date()): string {
    return sessionsPanel.formatDateTime.call(this.host(), date, now);
  }

  configuredDateTimeParts(date: Date): { dayKey: string; hm: string } {
    return sessionsPanel.configuredDateTimeParts.call(this.host(), date);
  }

  /** USD per-1M-token rate, trimmed of trailing zeros for compact display. */
  formatRate(n: number): string {
    return sessionsPanel.formatRate.call(this.host(), n);
  }

  /** data-sort-* attributes for the token/cost columns shared by both tables. */
  usageSortAttrs(d: UsageData): string {
    return sessionsPanel.usageSortAttrs.call(this.host(), d);
  }

  /** Open a read-only viewer for a past conversation. Reads the session's
   * .jsonl fresh, parses it, and (re)uses a single viewer panel — nothing is
   * loaded back into any model context (that's the whole point vs. resume).
   * Reads on every click, so an ongoing session shows its latest turns. */
  private async openConversationViewer(sessionId: string, title: string): Promise<void> {
    const parsed = await this.readSessionConversation(sessionId, this.dataDirectory, 2500);
    if (!parsed) {
      vscode.window.showWarningMessage(I18n.t.popup.deleteSessionNotFound);
      return;
    }
    // Cap by ROUNDS (prompts), not raw turns — a single prompt can be followed
    // by dozens of tool turns, so a raw-turn cap starves the prompt list. Keep
    // the last 10 rounds (all rendered flat + all in the nav), with a raw-turn
    // safety ceiling so a pathological round can't bloat the DOM.
    const panelTitle = (parsed.title || title || sessionId).slice(0, 60);
    const html = renderConversationViewer(parsed, { sessionId, timezone: I18n.getTimezone() });
    // Reuse the single viewer panel (refresh it) if it's still open; else make one.
    if (this.conversationPanel) {
      this.conversationPanel.title = panelTitle;
      this.conversationPanel.webview.html = html;
      this.conversationPanel.reveal(vscode.ViewColumn.Active, false);
    } else {
      const panel = vscode.window.createWebviewPanel(
        'ccuConversation',
        panelTitle,
        { viewColumn: vscode.ViewColumn.Active, preserveFocus: false },
        { enableScripts: false, retainContextWhenHidden: false }
      );
      panel.onDidDispose(() => {
        this.conversationPanel = undefined;
      });
      panel.webview.html = html;
      this.conversationPanel = panel;
    }
  }

  private async readSessionConversation(
    sessionId: string, dataDirectory: string | null, maxTurns: number,
  ): Promise<ParsedConversation | undefined> {
    const files = await ClaudeDataLoader.findSessionFiles(sessionId, dataDirectory);
    const main = files.find((file) => path.basename(file).toLowerCase() === sessionId.toLowerCase() + '.jsonl') ?? files[0];
    if (!main) return undefined;
    try {
      const options = { maxRounds: 10, maxTurns, maxCharsPerTurn: 4000 };
      const local = await readConversationTail(main, options);
      if (local) return local;
      const text = Buffer.from(await vscode.workspace.fs.readFile(vscode.Uri.file(main))).toString('utf8');
      return parseConversation(text, options);
    } catch {
      return undefined;
    }
  }

  private activeConversationDrawer?: { documentId: string; requestId: number };

  private async openConversationDrawer(message: Record<string, unknown>): Promise<void> {
    const panel = this.panel;
    const { documentId, requestId, sessionId } = message;
    if (!panel || panel.visible === false || documentId !== this.dashboardDocumentId ||
        this.currentProvider !== 'claude' || this.currentTab !== 'sessions' ||
        !this.setting<boolean>('showConversationViewer', true) || !isValidSessionId(sessionId) ||
        typeof requestId !== 'number' || !Number.isSafeInteger(requestId) || requestId < 1 ||
        (this.activeConversationDrawer?.documentId === documentId &&
          this.activeConversationDrawer.requestId >= requestId)) return;
    if (!this.getClaudeRange('sessions').sessions.some((session) => session.sessionId === sessionId)) return;

    const request = { documentId: this.dashboardDocumentId, requestId };
    const dataDirectory = this.dataDirectory;
    this.activeConversationDrawer = request;
    let parsed: ParsedConversation | undefined;
    try {
      parsed = await this.readSessionConversation(sessionId, dataDirectory, 500);
    } catch {
      // A local log can disappear or become unreadable between listing and reading.
    }
    if (this.activeConversationDrawer !== request || this.panel !== panel ||
        (panel as vscode.WebviewPanel).visible === false || this.dashboardDocumentId !== request.documentId ||
        this.currentProvider !== 'claude' || this.currentTab !== 'sessions' ||
        this.dataDirectory !== dataDirectory || !this.setting<boolean>('showConversationViewer', true)) return;

    const result = parsed ? { turns: parsed.turns } : { error: true };
    await panel.webview.postMessage({ command: 'conversationDrawerData', ...request, ...result });
  }

  formatDuration(start: Date, end: Date): string {
    return sessionsPanel.formatDuration.call(this.host(), start, end);
  }

  /** Same formatting as formatDuration but from a raw millisecond span. */
  formatDurationMs(ms: number): string {
    return sessionsPanel.formatDurationMs.call(this.host(), ms);
  }

  /** A table cell showing the project's friendly name with its full path beneath. */
  renderProjectCell(name: string, fullPath: string, extraHtml: string = '', titleActionHtml: string = ''): string {
    return workspacesPanel.renderProjectCell.call(this.host(), name, fullPath, extraHtml, titleActionHtml);
  }

  renderProjectTelemetryLine(costState?: ClaudeSessionCostState): string {
    return workspacesPanel.renderProjectTelemetryLine.call(this.host(), costState);
  }

  /** A project directory line with a small copy-to-clipboard icon. */
  projectPathLine(fullPath: string, indent: number = 0): string {
    return workspacesPanel.projectPathLine.call(this.host(), fullPath, indent);
  }

  projectMatrixCoverageLabel(
    coverage: ProjectUsageMatrixSnapshot['coverage'],
    copy: ProjectMatrixUiCopy,
  ): string {
    return workspacesPanel.projectMatrixCoverageLabel.call(this.host(), coverage, copy);
  }

  private clearProjectHistory(): void {
    this.historyRequest++;
    this.projectHistoryState = undefined;
    this.projectHistoryScope = randomBytes(24).toString('hex');
    this.historyCache = undefined;
    for (const key of ['claude', 'codex', 'antigravity']) this.dataPanelCache?.delete(key + ':projects');
  }

  private historyInputs() {
    const roots = (vscode.workspace?.workspaceFolders ?? []).filter(folder => folder.uri.scheme === 'file')
      .map(folder => folder.uri.fsPath);
    const available = this.providerAvailability;
    const codex = available.codex && this.codexView ? projectHistorySource(this.codexView) : undefined;
    const antigravity = available.antigravity ? this.antigravitySnapshot : undefined;
    const records = available.claude ? this.allRecords : undefined;
    const incomplete = (provider: SettingProvider) => Boolean(this.refreshStates[provider]?.failed ||
      this.revokedAchievementEvidence.has(provider));
    const refs = [this.projectHistoryScope, JSON.stringify(roots), records, records?.length, codex, antigravity,
      this.error, incomplete('claude'), incomplete('codex'), incomplete('antigravity')];
    return { refs, input: { scope: this.projectHistoryScope, roots, records: records ?? [], codexFolderKey: this.codexFolderKey,
      claudeComplete: !this.error && !incomplete('claude'),
      codex: codex && incomplete('codex') ? { ...codex, currentManifestVerified: false } : codex,
      antigravity: antigravity && incomplete('antigravity') ? { ...antigravity, index: { ...antigravity.index,
        coverage: { ...antigravity.index.coverage, complete: false } } } : antigravity } };
  }

  // Lazy, panel-local. A date, expansion or page change reuses the same index.
  private historyCatalog() {
    const { refs, input } = this.historyInputs();
    const cached = this.historyCache;
    if (cached && refs.every((ref, i) => cached.refs[i] === ref)) return cached;
    this.historyCache = { refs, catalog: projectCatalog(input) };
    return this.historyCache;
  }

  private async chooseHistoryProject(workspaceOnly: boolean): Promise<HistoryState | undefined> {
    const { catalog } = this.historyCatalog();
    const roots = catalog.projects.filter(item => item.workspace);
    const choices = workspaceOnly && roots.length ? roots : catalog.projects;
    const copy = I18n.t.projectHistory;
    if (!choices.length) {
      void vscode.window.showInformationMessage(copy.noProject);
      return;
    }
    if (workspaceOnly && roots.length === 1) return { project: roots[0].handle };
    const picked = await vscode.window.showQuickPick(choices.map(choice => ({
      label: choice.name, handle: choice.handle,
      description: [choice.workspace ? copy.workspace : '', choice.providers.join(', '), choice.handle.slice(-6)]
        .filter(Boolean).join(' · '),
      detail: catalog.resolve({ project: choice.handle })?.claude?.projectPath ??
        (choice.workspace ? this.workspaceHistoryPath(choice.handle) : undefined),
    })), { title: copy.title, placeHolder: copy.pick, matchOnDetail: true });
    if (picked) return { project: picked.handle };
  }

  private workspaceHistoryPath(handle: string) {
    return vscode.workspace.workspaceFolders?.find(folder => folder.uri.scheme === 'file' &&
      projectHandle(this.projectHistoryScope, 'claude', folder.uri.fsPath) === handle)?.uri.fsPath;
  }

  private historyContext(state: HistoryState) {
    const timeZone = I18n.getTimezone();
    const asOfDay = dayKeyInZone(new Date(Date.now()), timeZone);
    return { timeZone, asOfDay, key: JSON.stringify([state.project, state.codex, timeZone, asOfDay]) };
  }

  // On an explicit open, yield between batches. Never publish a cancelled
  // result or put a retired snapshot back into the cache after a refresh.
  private async prepareHistory(state: HistoryState, current: () => boolean) {
    const cache = this.historyCatalog();
    const binding = cache.catalog.resolve(state);
    if (!binding || !current()) return false;
    const { timeZone, asOfDay, key } = this.historyContext(state);
    if (cache.key === key) return true;
    const steps = projectHistorySteps({ ...binding, timeZone, asOfDay });
    let result = steps.next();
    while (!result.done) {
      await new Promise<void>(resolve => setImmediate(resolve));
      if (!current() || this.historyCatalog() !== cache) return false;
      result = steps.next();
    }
    cache.history = result.value;
    cache.key = key;
    return true;
  }

  async showProjectHistory(): Promise<void> {
    const request = ++this.historyRequest;
    const state = await this.chooseHistoryProject(true);
    const current = () => request === this.historyRequest;
    if (!state || !current() || !await this.prepareHistory(state, current) || !current()) return;
    if (this.currentProvider === 'compare') {
      const { claude, codex, antigravity } = this.providerAvailability;
      this.currentProvider = defaultDashboardProvider(claude, codex, antigravity);
    }
    this.projectHistoryState = state;
    this.requestedActiveTab = 'workspaces';
    this.lastShellStructureKey = undefined;
    this.show('projects');
  }

  private async changeProjectHistory(message: Record<string, unknown>): Promise<void> {
    const current = () => this.panel && this.panel.visible !== false && message.documentId === this.dashboardDocumentId &&
      message.provider === this.currentProvider && this.currentTab === 'workspaces' && this.workspaceTab === 'projects';
    if (!current()) return;
    const request = ++this.historyRequest;
    const previous = this.projectHistoryState;
    let state: HistoryState | undefined;
    if (message.action === 'pick') state = await this.chooseHistoryProject(false);
    else if (message.action === 'codex' && previous) {
      const { catalog } = this.historyCatalog();
      const copy = I18n.t.projectHistory;
      const item = await vscode.window.showQuickPick([
        { label: copy.automatic, handle: undefined, description: '' },
        ...catalog.codexChoices.map(row => ({ label: row.name, handle: row.handle, description: row.handle.slice(-6) })),
      ], { title: copy.chooseCodex });
      if (item) state = { project: previous.project, codex: item.handle };
    } else if (message.state !== null) {
      state = sanitizeHistoryState(message.state);
      // Only a native picker can explicitly bind an unrelated repository.
      if (state?.codex && (state.project !== previous?.project || state.codex !== previous.codex)) return;
    }
    const pending = () => Boolean(current()) && request === this.historyRequest && this.projectHistoryState === previous;
    if (!pending()) return;
    if (state ? !await this.prepareHistory(state, pending) : message.state !== null || message.action) return;
    if (!pending()) return;
    this.projectHistoryState = state;
    if (!state) {
      this.historyCache = undefined;
      for (const key of ['claude', 'codex', 'antigravity']) this.dataPanelCache.delete(key + ':projects');
    }
    this.updateWebview({ forceHydrateTab: true, hydration: true });
  }

  private renderHistory(): string {
    const state = this.projectHistoryState;
    if (!state) return '';
    const cache = this.historyCatalog();
    const { timeZone, asOfDay, key } = this.historyContext(state);
    if (cache.key !== key) {
      const binding = cache.catalog.resolve(state);
      cache.history = binding && buildProjectHistory({ ...binding, timeZone, asOfDay });
      cache.key = key;
    }
    return renderProjectHistory(cache.catalog, state, this.getTimeRangeBounds(), timeZone, asOfDay, cache.history);
  }

  private clearProjectChartRuntime(retire = false, provider?: SettingProvider): void {
    this.clearProjectHistory();
    if (!this.projectChartEpochs) this.projectChartEpochs = {};
    if (retire) for (const key of provider ? [provider] : ['claude','codex'] as const) this.projectChartEpochs[key] = randomBytes(12).toString('hex');
    if (provider) {
      if (this.projectChartSelection) delete this.projectChartSelection[provider];
      for (const key of this.projectChartHandles?.keys() ?? []) if (key.startsWith(provider + '|')) this.projectChartHandles!.delete(key);
    } else { this.projectChartSelection = {}; this.projectChartHandles?.clear(); this.projectChartHandles = undefined; }
    this.projectChartCache = undefined;
    if (provider) { if (this.projectChartHandleScopes) delete this.projectChartHandleScopes[provider]; this.dataPanelCache?.delete(provider + ':projects'); }
    else { this.projectChartHandleScopes = undefined; this.dataPanelCache?.delete('claude:projects'); this.dataPanelCache?.delete('codex:projects'); }
  }

  projectChartHandle(provider: string, key: string): string {
    return createHash('sha256').update(String(vscode.env?.machineId ?? 'test-host') + '|project-filter-v1|' + provider + '|' + key).digest('hex').slice(0,32);
  }

  private handleProjectChartFilter(message: any): void {
          if (message.documentId !== this.dashboardDocumentId || message.provider !== this.currentProvider ||
              !['claude','codex'].includes(message.provider) || message.scope !== this.projectChartHandleScopes?.[message.provider as SettingProvider] ||
              !Array.isArray(message.handles) || message.handles.length > 200 ||
              message.handles.some((h: unknown) => typeof h !== 'string' || h.length > 64)) return;
          const provider = message.provider as SettingProvider;
          const source = provider === 'codex' ? this.codexView?.projectUsageMatrix : this.claudeProjectUsageMatrix;
          const keys = [...new Set(source?.points.map(p => p.projectKey) ?? [])];
          const handles = new Set(message.handles);
          const selected = keys.filter(key => handles.has(this.projectChartHandles?.get(provider + '|' + key)));
          if (selected.length !== handles.size) return;
          this.projectChartSelection[provider] = message.all === true ? undefined : selected;
          this.dataPanelCache?.delete(provider + ':projects');
          this.updateWebview();
  }

  projectChartProjection(snapshot: ProjectUsageMatrixSnapshot, range: 30 | 90, scale: ProjectChartScale = 'day') {
    return workspacesPanel.projectChartProjection.call(this.host(), snapshot, range, scale);
  }

  renderProjectMatrixHeatmap(snapshot: ProjectUsageMatrixSnapshot, range: 30 | 90,
    copy: ProjectMatrixUiCopy, scale: ProjectChartScale = 'day'): string {
    return workspacesPanel.renderProjectMatrixHeatmap.call(this.host(), snapshot, range, copy, scale);
  }

  renderProjectMatrixTrend(snapshot: ProjectUsageMatrixSnapshot, range: 30 | 90,
    copy: ProjectMatrixUiCopy, scale: ProjectChartScale = 'day'): string {
    return workspacesPanel.renderProjectMatrixTrend.call(this.host(), snapshot, range, copy, scale);
  }

  renderProjectUsageMatrix(provider: SettingProvider): string {
    return workspacesPanel.renderProjectUsageMatrix.call(this.host(), provider);
  }

  renderProjectData(provider: SettingProvider = 'claude'): string {
    return renderHistoryPicker() + this.renderHistory() +
      workspacesPanel.renderProjectData.call(this.host(), provider);
  }

  renderBranchData(): string {
    return workspacesPanel.renderBranchData.call(this.host());
  }

  /**
   * "Usage tracking" card for the Today tab: today's notable usage
   * characteristics (≥5% only), in the same horizontal-bar style as the
   * content analysis. Only exact, cost-weighted shares are shown — the
   * text-length thinking estimate is deliberately excluded here (it lives on
   * the Sessions tab, clearly marked as an estimate). Hidden on light days.
   */
  renderTodayInsights(provider: SettingProvider = 'claude'): string {
    return workspacesPanel.renderTodayInsights.call(this.host(), provider);
  }

  getTodayAttribution(): UsageAttribution {
    return workspacesPanel.getTodayAttribution.call(this.host());
  }

  /** Cache hit rate of input-side tokens: cacheRead / (input + cacheWrite + cacheRead). */
  cacheHitRate(d: UsageData): number | null {
    return workspacesPanel.cacheHitRate.call(this.host(), d);
  }

  formatPercent(value: number | null): string {
    return workspacesPanel.formatPercent.call(this.host(), value);
  }

  /** Compact model label: "claude-sonnet-4-5-20250929[1m]" → "sonnet-4-5". */
  shortModelName(model: string): string {
    return workspacesPanel.shortModelName.call(this.host(), model);
  }

  /** Distinct models in a usage aggregate, most expensive first, shortened. */
  modelList(d: UsageData): { short: string; full: string } {
    return workspacesPanel.modelList.call(this.host(), d);
  }

  /**
   * "Workflows" tab: one row per dynamic-workflow run (ultracode dispatch),
   * expandable to its per-agent breakdown. The cache hit rate is the headline
   * diagnostic — it tells whether the provider reuses the prompt cache across
   * a workflow's agents (see the hint line / V2.1-WORKFLOW-SPEC §Phase 2).
   */
  renderWorkflowData(now: Date = new Date()): string {
    return workspacesPanel.renderWorkflowData.call(this.host(), now);
  }

  /** Sum two UsageData (run sub-agents + main-session orchestration), merging
   * the per-model breakdowns. Used for the Workflows headline row (Phase 7c). */
  mergeUsage(a: UsageData, b?: UsageData): UsageData {
    return workspacesPanel.mergeUsage.call(this.host(), a, b);
  }

  /** Inner panel of the usage-attribution section: disclaimer, the
   * characteristic lines (independent signals, not a breakdown) and the
   * Skills / Subagents / Plugins / Models tables. Re-rendered per scope. */
  private renderAttributionPanel(attr: UsageAttribution): string {
    return insightsPanel.renderAttributionPanel.call(this.host(), attr);
  }

  /** Usage-attribution section for the Content tab: scope selector (Day /
   * Week / Month / one session / one project) + the panel, default Week. */
  renderAttributionSection(): string {
    return insightsPanel.renderAttributionSection.call(this.host());
  }

  renderAttributionSectionData(): string {
    return insightsPanel.renderAttributionSectionData.call(this.host());
  }

  private codexComparisonModelFamily(model: string): 'opus' | 'sonnet' | 'haiku' | 'fable' | 'other' {
    const value = model.toLowerCase();
    if (value.includes('opus')) return 'opus';
    if (value.includes('sonnet')) return 'sonnet';
    if (value.includes('haiku')) return 'haiku';
    if (value.includes('fable')) return 'fable';
    return 'other';
  }

  private codexComparisonEffort(
    effort: string,
  ): 'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra' | 'unknown' {
    const value = effort.toLowerCase();
    return value === 'low' || value === 'medium' || value === 'high' || value === 'xhigh' ||
      value === 'max' || value === 'ultra'
      ? value
      : 'unknown';
  }

  /**
   * Project the existing bounded Codex view into numeric task aggregates. The
   * rootTaskViewKey is used transiently only to join already-materialized child
   * rows; it has no destination in the returned or persisted representation.
   */
  private codexComparableTaskProjections(): CodexComparableTaskProjection[] {
    const view = this.codexView;
    if (!view) return [];
    interface Group {
      hasRoot: boolean;
      observedAtEpochMs: number;
      processed: number;
      fresh: number;
      childFresh: number;
      approvalReviewerFresh: number;
      patchCalls: number;
      toolCalls: number;
      postPatchToolCalls: number;
      taskCompleteCount: number;
      modelFamilies: Set<'opus' | 'sonnet' | 'haiku' | 'fable' | 'other'>;
      efforts: Set<'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra' | 'unknown'>;
    }
    const groups = new Map<string, Group>();
    for (const thread of view.recentThreads.slice(0, 1_000)) {
      const current = groups.get(thread.rootTaskViewKey) ?? {
        hasRoot: false,
        observedAtEpochMs: 0,
        processed: 0,
        fresh: 0,
        childFresh: 0,
        approvalReviewerFresh: 0,
        patchCalls: 0,
        toolCalls: 0,
        postPatchToolCalls: 0,
        taskCompleteCount: 0,
        modelFamilies: new Set<'opus' | 'sonnet' | 'haiku' | 'fable' | 'other'>(),
        efforts: new Set<'low' | 'medium' | 'high' | 'xhigh' | 'max' | 'ultra' | 'unknown'>(),
      };
      current.hasRoot ||= thread.role === 'root';
      current.observedAtEpochMs = Math.max(current.observedAtEpochMs, thread.observedAt);
      current.processed += Math.max(0, thread.total.processed);
      current.fresh += Math.max(0, thread.total.fresh);
      if (thread.role === 'subagent') current.childFresh += Math.max(0, thread.total.fresh);
      if (thread.role === 'approval-reviewer') {
        current.approvalReviewerFresh += Math.max(0, thread.total.fresh);
      }
      current.patchCalls += Math.max(0, thread.structural.patchCalls);
      current.toolCalls += Math.max(0, thread.structural.toolCalls);
      current.postPatchToolCalls += Math.max(0, thread.structural.postPatchToolCalls);
      current.taskCompleteCount += Math.max(0, thread.structural.taskCompleteCount);
      for (const model of thread.models) {
        current.modelFamilies.add(this.codexComparisonModelFamily(model));
      }
      for (const effort of thread.efforts) {
        current.efforts.add(this.codexComparisonEffort(effort));
      }
      groups.set(thread.rootTaskViewKey, current);
    }
    const qualityFlags = view.qualityFlags.map((item) => item.flag);
    return [...groups.values()]
      .filter((group) => group.hasRoot)
      .map((group) => ({
        observedAtEpochMs: group.observedAtEpochMs,
        total: { processed: group.processed, fresh: group.fresh },
        structural: {
          patchCalls: group.patchCalls,
          toolCalls: group.toolCalls,
          postPatchToolCalls: group.postPatchToolCalls,
          taskCompleteCount: group.taskCompleteCount,
        },
        childFreshShare: group.fresh > 0 ? group.childFresh / group.fresh : 0,
        approvalReviewerFreshShare:
          group.fresh > 0 ? group.approvalReviewerFresh / group.fresh : 0,
        modelFamilies: [...group.modelFamilies].sort(),
        efforts: [...group.efforts].sort(),
        coverage: {
          complete: view.coverage.complete,
          identityComplete: view.coverage.identity.complete,
          qualityFlags: [...qualityFlags],
        },
      }))
      .sort((left, right) => left.observedAtEpochMs - right.observedAtEpochMs);
  }

  private adviceComparablePairSampleKey(pair: StoredComparablePair): string {
    return JSON.stringify({
      recommendationId: pair.recommendationId,
      recommendationVersion: pair.recommendationVersion,
      context: pair.context,
      metric: pair.metric,
      quality: pair.quality,
      evidence: pair.evidence,
      recordedAtEpochMs: pair.recordedAtEpochMs,
    });
  }

  private adviceComparablePairCohortKey(pair: StoredComparablePair): string {
    return JSON.stringify({
      context: pair.context,
      metric: {
        name: pair.metric.name,
        unit: pair.metric.unit,
        direction: pair.metric.direction,
      },
    });
  }

  /** Pure state projection used by the production writer and focused tests. */
  private materializeAdviceComparisonState(
    _now: number = Date.now(),
    baseState: AdviceLocalState = this.adviceLocalState,
  ): AdviceLocalState {
    const providerState = this.adviceEffectivenessStates.codex;
    if (
      !this.adviceExperimentEnabled() ||
      !providerState ||
      !this.codexView ||
      this.adviceLocalStateStatus !== 'ready'
    ) {
      return baseState;
    }
    const tasks = this.codexComparableTaskProjections();
    let next = baseState;
    for (const recommendation of providerState.contract.recommendations) {
      if (!isComparableCodexRecommendationId(recommendation.id)) continue;
      const applied = [...next.feedback]
        .filter(
          (item) =>
            item.applied === 'applied' &&
            item.recommendationId === recommendation.id &&
            item.adviceId.startsWith('advice-codex-'),
        )
        .sort(
          (left, right) =>
            (right.appliedAtEpochMs ?? right.updatedAtEpochMs) -
              (left.appliedAtEpochMs ?? left.updatedAtEpochMs) ||
            right.adviceId.localeCompare(left.adviceId),
        )[0];
      if (!applied) continue;
      const built = buildAppliedComparablePairs({
        adviceId: applied.adviceId,
        recommendationId: recommendation.id,
        recommendationVersion: CODEX_LOCAL_RECOMMENDATION_VERSION,
        appliedAtEpochMs: applied.appliedAtEpochMs ?? applied.updatedAtEpochMs,
        tasks,
      });
      if (!built.ok) continue;
      const existingSamples = new Set(
        next.comparablePairs.map((pair) => this.adviceComparablePairSampleKey(pair)),
      );
      for (const pair of built.pairs) {
        const sampleKey = this.adviceComparablePairSampleKey(pair);
        if (existingSamples.has(sampleKey)) continue;
        const appended = appendStoredComparablePair(next, pair);
        if (!appended.ok) continue;
        next = appended.value;
        existingSamples.add(sampleKey);
      }

      const criterion = recommendation.successCriteria.find(
        (item) =>
          item.target.kind === 'relative-change' &&
          item.direction === 'decrease' &&
          item.qualityGuardrail.rubricId === 'task-quality-rubric-v1',
      );
      if (!criterion) continue;
      const lineage = next.comparablePairs.filter(
        (pair) =>
          pair.context.provider === 'codex' &&
          pair.recommendationId === recommendation.id &&
          pair.recommendationVersion === CODEX_LOCAL_RECOMMENDATION_VERSION &&
          pair.context.measurementProfileVersion === CODEX_COMPARISON_MEASUREMENT_PROFILE_VERSION,
      );
      const cohorts = new Map<string, StoredComparablePair[]>();
      for (const pair of lineage) {
        const key = this.adviceComparablePairCohortKey(pair);
        const cohort = cohorts.get(key) ?? [];
        cohort.push(pair);
        cohorts.set(key, cohort);
      }
      for (const pairs of cohorts.values()) {
        const first = pairs[0];
        const frozen = buildAdviceComparisonResultEnvelope({
          provider: 'codex',
          recommendationId: recommendation.id,
          recommendationVersion: CODEX_LOCAL_RECOMMENDATION_VERSION,
          measurementProfileVersion: CODEX_COMPARISON_MEASUREMENT_PROFILE_VERSION,
          cohort: {
            scope: first.context.scope,
            taskKind: first.context.taskKind,
            complexityBand: first.context.complexityBand,
            modelFamily: first.context.modelFamily,
            effort: first.context.effort,
            metricDefinitionVersion: first.context.metricDefinitionVersion,
            qualityRubricId: first.context.qualityRubricId,
            metric: {
              name: first.metric.name,
              unit: first.metric.unit,
              direction: first.metric.direction,
            },
          },
          guardrail: {
            minComparablePairs: criterion.minimumComparableTasks,
            minRelativeImprovement: criterion.target.value,
            minAfterQualityScore: criterion.qualityGuardrail.minimumScore,
            maxMeanQualityRegression: criterion.qualityGuardrail.maximumRegression,
            allowedQualityFlags: [],
            qualityRubricId: criterion.qualityGuardrail.rubricId,
          },
          pairs,
          recordedAtEpochMs: Math.max(...pairs.map((pair) => pair.recordedAtEpochMs)),
        });
        if (
          !frozen.ok ||
          next.comparisonResults.some(
            (result) => result.comparisonId === frozen.value.comparisonId,
          )
        ) {
          continue;
        }
        const appended = appendAdviceComparisonResult(next, frozen.value);
        if (appended.ok) next = appended.value;
      }
    }
    return next;
  }

  private currentAdviceComparisonProductionRevision(): string {
    const view = this.codexView;
    const safe = {
      enabled: this.adviceExperimentEnabled(),
      stateStatus: this.adviceLocalStateStatus,
      applied: this.adviceLocalState.feedback
        .filter((item) => item.applied === 'applied')
        .map((item) => ({
          adviceId: item.adviceId,
          recommendationId: item.recommendationId,
          appliedAtEpochMs: item.appliedAtEpochMs ?? item.updatedAtEpochMs,
        })),
      comparablePairCount: this.adviceLocalState.comparablePairs.length,
      comparisonResultCount: this.adviceLocalState.comparisonResults.length,
      codex: view
        ? {
            indexedFiles: view.coverage.indexedFiles,
            indexedBytes: view.coverage.indexedBytes,
            complete: view.coverage.complete,
            identityComplete: view.coverage.identity.complete,
            totalThreadCount: view.totalThreadCount,
            lastActiveAt: view.lastTaskIdentity?.lastActiveAt ?? 0,
            lastTaskTotal: view.lastTask?.total,
            lastTaskStructural: view.lastTask?.structural,
            qualityFlags: view.qualityFlags,
          }
        : null,
    };
    return createHash('sha256').update(JSON.stringify(safe), 'utf8').digest('hex');
  }

  private scheduleAdviceComparisonProduction(): void {
    if (
      !this.adviceExperimentEnabled() ||
      this.adviceLocalStateStatus !== 'ready' ||
      !this.codexView ||
      !this.adviceStateStorage()
    ) {
      return;
    }
    const revision = this.currentAdviceComparisonProductionRevision();
    if (revision === this.adviceComparisonProductionRevision) return;
    this.adviceComparisonProductionRevision = revision;
    void this.enqueueAdviceLocalStateWrite((current) => {
      const next = this.materializeAdviceComparisonState(Date.now(), current);
      if (
        next.comparablePairs.length === current.comparablePairs.length &&
        next.comparisonResults.length === current.comparisonResults.length
      ) {
        return undefined;
      }
      return next;
    })
      .then((saved) => {
        if (!saved.ok) {
          if (this.adviceComparisonProductionRevision === revision) {
            this.adviceComparisonProductionRevision = '';
          }
          return;
        }
        this.adviceComparisonProductionRevision =
          this.currentAdviceComparisonProductionRevision();
        if (saved.changed && this.panel) this.updateWebview();
      })
      .catch(() => {
        if (this.adviceComparisonProductionRevision === revision) {
          this.adviceComparisonProductionRevision = '';
        }
      });
  }

  adviceComparison(
    state: AdviceEffectivenessProviderState,
    recommendationId: string | undefined,
  ): {
    status:
      | 'evidence-insufficient'
      | 'quality-guardrail-failed'
      | 'improved'
      | 'no-demonstrated-improvement';
    comparablePairs: number;
    minimumComparablePairs: number;
  } {
    const minimumComparablePairs = state.contract.recommendations
      .find((item) => item.id === recommendationId)
      ?.successCriteria[0]?.minimumComparableTasks ?? 5;
    if (!recommendationId) {
      return { status: 'evidence-insufficient', comparablePairs: 0, minimumComparablePairs };
    }
    const recommendationVersion = state.provider === 'codex' &&
      isComparableCodexRecommendationId(recommendationId)
      ? CODEX_LOCAL_RECOMMENDATION_VERSION
      : undefined;
    const frozen = this.adviceLocalState.comparisonResults
      .filter(
        (item) =>
          item.provider === state.provider &&
          item.recommendationId === recommendationId &&
          (!recommendationVersion || item.recommendationVersion === recommendationVersion),
      )
      .sort(
        (left, right) =>
          right.sample.pairCount - left.sample.pairCount ||
          right.recordedAtEpochMs - left.recordedAtEpochMs ||
          right.comparisonId.localeCompare(left.comparisonId),
      )[0];
    if (frozen) {
      return {
        status: frozen.result.status,
        comparablePairs: frozen.sample.pairCount,
        minimumComparablePairs: frozen.guardrail.minComparablePairs,
      };
    }
    const comparablePairs = this.adviceLocalState.comparablePairs.filter(
      (pair) =>
        pair.context.provider === state.provider &&
        pair.recommendationId === recommendationId &&
        (!recommendationVersion || pair.recommendationVersion === recommendationVersion),
    ).length;
    return { status: 'evidence-insufficient', comparablePairs, minimumComparablePairs };
  }

  /**
   * Hidden v2.3.1 candidate surface. It extends the existing Advice /
   * Recommendations cards instead of creating a third experience. Machine
   * summaries and prompt samples are intentionally never rendered here.
   */
  renderAdviceEffectivenessBody(provider: AdviceEffectivenessProvider): string {
    return insightsPanel.renderAdviceEffectivenessBody.call(this.host(), provider);
  }

  /**
   * Prominent "AI advice" card at the top of the Content tab (Phase 9a). The
   * advice button used to live in the content-analysis header; this gives it a
   * proper home with a one-line explanation of what gets sent.
   */
  renderAdviceCard(): string {
    return insightsPanel.renderAdviceCard.call(this.host());
  }

  /**
   * Usage Optimizer card (Phase 9c). Default OFF — until the user opts in via
   * settings it shows only a description + an "enable" button. When enabled it
   * exposes a textarea + toggles; preparation and explicit sending run through
   * the same sealed-request hooks as advice. The result skeleton is baked
   * in (hidden) so the webview JS only fills text — no labels passed to JS.
   */
  renderOptimizerCard(): string {
    return insightsPanel.renderOptimizerCard.call(this.host());
  }

  /**
   * "Content" tab: an estimated breakdown of which conversation content consumes
   * tokens (your prompts vs. tool results vs. assistant output), to help spot
   * habits worth optimising. Token figures are estimated from text length.
   */
  /** Opt-in (showEfficiency) "top 10 costliest messages" panel for the Content
   * tab. Ranks single assistant turns by cost; each row expands (native
   * <details>) to the prompt that triggered it, its token breakdown, model and
   * skill — so an expensive turn can be understood, in the same spirit as the
   * AI advice and optimizer cards that live alongside it. */
  /** Opt-in (showInsights) "Experimental insights" section on the Content tab.
   * Our own heuristic estimates from the local logs — labelled as estimates,
   * off by default, no prompts. First card: the cache-churn bill. Styled to the
   * plugin's existing card language (theme vars), with a small "estimate" tag
   * as the honest signature. */
  getAnalysis(): NonNullable<UsageWebviewProvider['analysisCache']> {
    const timeZone = I18n.getTimezone();
    const pricingRevision = getPricingRevision();
    const now = Date.now();
    if (!this.analysisCache || this.analysisCache.records !== this.allRecords ||
        this.analysisCache.timeZone !== timeZone || this.analysisCache.pricingRevision !== pricingRevision ||
        now - this.analysisCache.at > 7 * 24 * 60 * 60 * 1000) {
      this.analysisCache = {
        at: now,
        records: this.allRecords,
        timeZone,
        pricingRevision,
        ttl: ClaudeDataLoader.estimateCacheTtl(this.allRecords),
        churn: ClaudeDataLoader.estimateCacheChurnCost(this.allRecords, 30),
        byModel: ClaudeDataLoader.cacheStatsByModel(this.allRecords, 30),
        rightsizing: ClaudeDataLoader.modelRightsizing(this.allRecords, 30),
        health: ClaudeDataLoader.sessionHealth(this.allRecords, 30),
        hours: ClaudeDataLoader.activeHours(this.allRecords, 30, timeZone),
        skillRoi: ClaudeDataLoader.skillRoi(this.allRecords, 30),
      };
    }
    return this.analysisCache;
  }

  renderInsights(): string {
    return insightsPanel.renderInsights.call(this.host());
  }

  canMergeCacheWarmthIntoInsights(): boolean {
    return insightsPanel.canMergeCacheWarmthIntoInsights.call(this.host());
  }

  /** "cache warmth" insight: an estimate of how long the prompt cache stays
   * warm while idle, measured from the user's own turns. Aggregate only. */
  renderCacheWarmth(): string {
    return insightsPanel.renderCacheWarmth.call(this.host());
  }

  renderCostliestMessages(): string {
    return insightsPanel.renderCostliestMessages.call(this.host());
  }

  usageDiagnosticsRenderCache?: Partial<Record<SettingProvider, {
    source: unknown; diagnosticSource: unknown; diagnosticEndSource: unknown; key: string; html: string;
  }>>;

  /** Default-off, numeric-only diagnostics in the existing Content panel. The
   * lazy provider source and calendar projection are untouched while disabled. */
  renderUsageDiagnostics(provider: SettingProvider): string {
    return insightsPanel.renderUsageDiagnostics.call(this.host(), provider);
  }

  renderContentData(provider: SettingProvider = 'claude'): string {
    return insightsPanel.renderContentData.call(this.host(), provider);
  }

  /**
   * Static stacked-bar chart breaking each period into input / cache-read /
   * cache-write / output tokens — a finer view than the single-metric chart.
   */
  renderCompositionChart(
    items: { label: string; data: UsageData | CodexMetricTotals; key?: string }[],
    provider: SettingProvider = 'claude',
    drilldown: 'month' | 'codex-hour' | 'none' = items.some((item) => item.key)
      ? 'month'
      : 'none',
  ): string {
    return chartsPanel.renderCompositionChart.call(this.host(), items, provider, drilldown);
  }

  renderDailyChart(
    provider: SettingProvider = 'claude',
    claudeRows: { date: string; data: UsageData }[] = this.dailyDataForRolling30Days,
    claudeInteractiveDays?: ReadonlySet<string>,
  ): string {
    return chartsPanel.renderDailyChart.call(this.host(), provider, claudeRows, claudeInteractiveDays);
  }

  renderAllTimeChart(provider: SettingProvider = 'claude'): string {
    return chartsPanel.renderAllTimeChart.call(this.host(), provider);
  }

  /**
   * Daily / monthly time-series chart. Default (cost) metric renders each bar
   * as a stacked cost-composition (input / output / cache-write / cache-read,
   * same colours as the summary's Cost Composition). A Y-axis and two dashed
   * reference lines give scale; the metric switcher re-renders bars in place
   * (stacked for cost, single-colour for token/message metrics).
   *
   * Bars carry the cost breakdown as data attributes so updateMainChart can
   * rebuild the stack on the client without another round-trip. Drill-down is
   * preserved by making the cost segments pointer-events:none so clicks reach
   * the parent .chart-bar.clickable.
   */
  /** Stacked cost segments for one bar (input / cache-read / cache-write /
   * output), heights proportional to each component's share of the bar's
   * cost. Order + colours match renderCompositionChart. Shared by the daily /
   * monthly and today-hourly cost charts. */
  costStackHtml(data: UsageData, barHeight: number): string {
    return chartsPanel.costStackHtml.call(this.host(), data, barHeight);
  }

  codexCostStackHtml(cost: EquivalentCostBreakdown, barHeight: number): string {
    return chartsPanel.codexCostStackHtml.call(this.host(), cost, barHeight);
  }

  codexCostHelp(cost: EquivalentCostBreakdown): string {
    return chartsPanel.codexCostHelp.call(this.host(), cost);
  }

  codexCostLabel(cost: EquivalentCostBreakdown, processedTokens: number): string {
    return chartsPanel.codexCostLabel.call(this.host(), cost, processedTokens);
  }

  renderMainCostChart(
    sortedData: Array<{
      date: string;
      data: UsageData | {
        total: CodexMetricTotals;
        apiEquivalent: EquivalentCostBreakdown;
        threads: number;
      };
    }>,
    monthly = false,
    provider: SettingProvider = 'claude',
    claudeInteractiveDays?: ReadonlySet<string>,
  ): string {
    return chartsPanel.renderMainCostChart.call(this.host(), sortedData, monthly, provider, claudeInteractiveDays);
  }

  /**
   * Today's hourly chart. Unlike the other charts it has a Y-axis, two dashed
   * reference lines and a value label on top of every non-zero bar, so figures
   * stay readable without filling quiet hours with repeated zeroes.
   */
  renderCodexHourlyChart(rows: CodexHourlyUsageView[]): string {
    return chartsPanel.renderCodexHourlyChart.call(this.host(), rows);
  }

  renderHourlyChart(
    hourlyRows: { hour: string; data: UsageData }[] = this.hourlyDataForToday,
  ): string {
    return chartsPanel.renderHourlyChart.call(this.host(), hourlyRows);
  }

  getShortDate(dateString: string, monthly = false): string {
    return chartsPanel.getShortDate.call(this.host(), dateString, monthly);
  }

  formatDate(dateString: string, monthly = false): string {
    return chartsPanel.formatDate.call(this.host(), dateString, monthly);
  }





  getStyles(): string {
    return readInlineFallbackAssets(this.context?.extensionPath).cssText;
  }

  getScript(): string {
    return readInlineFallbackAssets(this.context?.extensionPath).jsText;
  }

  dispose(): void {
    this.analysisCache = undefined;
    this.retireAchievementUsageObservations();
    this.todayAttributionCache = undefined;
    if (this.panel) {
      this.panel.dispose();
    }
  }
}
