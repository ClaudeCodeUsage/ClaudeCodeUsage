import type { AchievementMoneyArtifactCopy } from '../achievementMoneyCopy';
import type { AchievementRollingCopy } from '../achievementRollingCopy';
import type { ApiHeatmapCopy } from '../apiHeatmapCopy';
import type { ClaudeDiagnosticsCopy, ClaudeQuotaCopy } from '../claudeUiCopy';
import type { UsageDiagnosticsCopy } from '../usageDiagnosticsCopy';
import type { CombinedHeatmapUiCopy, LocalDataUiCopy, ProjectMatrixUiCopy } from '../webview/types';
import type { SupportedLanguage } from '../types';
import type { CodexViewCopy } from '../codexView';
import type { AntigravityViewCopy } from '../antigravityView';
import type { AchievementId } from '../achievements';

export const SUPPORTED_LANGUAGES: readonly SupportedLanguage[] = [
  'en',
  'de-DE',
  'zh-TW',
  'zh-CN',
  'ja',
  'ko',
  'pt-BR',
  'id',
  'tr',
  'fr',
] as const;

export const SHARE_BADGE_IDS: readonly string[] = [
  'context-marathoner',
  'cache-saver',
  'token-sprinter',
  'workflow-pilot',
  'steady-builder',
] as const;

export interface AchievementCopy {
  tab: string;
  heading: string;
  intro: string;
  evidenceTitle: string;
  evidenceLoading: string;
  evidenceSource: string;
  evidenceCalendar: string;
  evidenceLineage: string;
  evidenceHours: string;
  evidenceMoney: string;
  evidenceEffort: string;
  evidenceStale: string;
  lowerBoundNote: string;
  lowerBoundDetails: string;
  codexPaginatedNote: string;
  antigravityEvidenceNote: string;
  earned: string;
  locked: string;
  nextTarget: string;
  nextStage: string;
  myBadges: string;
  nextGoals: string;
  galleryTitle: string;
  viewBadge: string;
  recentAwards: string;
  recordHistory: string;
  recordedDay: string;
  historicalAward: string;
  pinBadge: string;
  unpinBadge: string;
  pinLimit: string;
  pinFailed: string;
  hiddenPins: string;
  unreadAwards: string;
  unreadGroup: string;
  readGroup: string;
  readFailed: string;
  seriesCount: string;
  levelCount: string;
  shownCount: string;
  filterLabel: string;
  filterAll: string;
  filterNext: string;
  filterEarned: string;
  filterEmpty: string;
  settingsTitle: string;
  allLevels: string;
  complete: string;
  shareTitle: string;
  shareIntro: string;
  shareChoose: string;
  shareEmpty: string;
  shareSelect: string;
  shareLimit: string;
  sharePending: string;
  shareStale: string;
  shareFailed: string;
  shareExportFailed: string;
  shareSaved: string;
  shareCancelled: string;
  shareSaving: string;
  shareSelectionChanged: string;
  shareBack: string;
  unlockedNotice: string;
  unlockedBatch: string;
  upgradeOn: string;
  upgradeOff: string;
  openAchievements: string;
  disableAchievements: string;
  disableFailed: string;
  groups: { claude: string; codex: string; antigravity: string; combined: string; plugin: string };
  levels: readonly [string, string, string, string, string];
  milestone: string;
  streakTheme: string;
  sharedDaysTheme: string;
  triSharedDaysTheme: string;
  featureJourney: string;
  journeySteps: readonly [string, string, string];
  stepRecorded: string;
  stepUnrecorded: string;
  viewCurrentModels: string;
  viewCurrentTokens: string;
  backToBadge: string;
  units: {
    outputTokens: string;
    cacheReadTokens: string;
    cacheCreationTokens: string;
    encounter: string;
    models: string;
    roots: string;
    childSessions: string;
    subagentCalls: string;
    efforts: string;
    days: string;
    sessions: string;
    outputSessions: string;
    hours: string;
    tokens: string;
    agents: string;
    agentRoots: string;
    streak: string;
    families: string;
    threeFamilyDay: string;
    /** All seven family-day series, including Fable, share this qualification. */
    qualifiedDays: string;
    sharedDays: string;
    weeks: string;
    weeklyAverage: string;
    codexCachedTokens: string;
    settings: string;
    features: string;
    exports: string;
    feedback: string;
    nightPeak: string;
    relay: string;
    highCacheSessions: string;
    subagentWorkflows: string;
    claudeEffortTiers: string;
    skillSessions: string;
  };
  titles: Record<AchievementId, string>;
}

export interface AchievementManagementCopy {
  expandAll: string;
  collapseAll: string;
  recalibrate: string;
  recalibrating: string;
  recalibrated: string;
  recalibratedPartial: string;
  recalibrationFailed: string;
  currentValue: string;
  verifiedDay: string;
  firstRecorded: string;
  unknownDay: string;
  dateNote: string;
  sharedConditions: string;
  dateUnavailable: string;
}

export interface AchievementAppearanceCopy {
  sizeLabel: string;
  small: string;
  medium: string;
  large: string;
  editShowcase: string;
  automatic: string;
  manual: string;
  selectedCount: string;
  moveUp: string;
  moveDown: string;
  legacyRules: string;
  legacyPins: string;
  recalibratedHint: string;
  oldWriterReload: string;
  cancelEdit: string;
}

export interface DashboardFeedbackTranslations {
  noLocalUsage: string;
  noLocalUsageHint: string;
  refreshFailed: string;
  lastSuccess: string;
  waiting: string;
  paused: string;
  stalled: string;
  logsComplete: string;
  previewDirty: string;
  resetPreservesKey: string;
  destination: string;
  protocol: string;
  model: string;
  invalidEndpoint: string;
}

export interface ProviderTranslations {
  claude: string;
  codexBeta: string;
  antigravityBeta: string;
  compare: string;
  codex: CodexViewCopy;
  antigravity: AntigravityViewCopy;
}

export interface AnnualReviewCopy {
  readonly rebuilding: string;
  readonly removed: string;
  readonly sourceChanged: string;
  readonly cancelled: string;
  readonly busy: string;
  readonly explore: string;
  readonly backToRhythm: string;
  readonly observedDates: string;
  readonly includePeaks: string;
  readonly peakMonths: string;
  readonly oneDay: string;
  readonly allMonths: string;
  readonly title: string;
  readonly tagline: string;
  readonly year: string;
  readonly through: string;
  readonly yearToDate: string;
  readonly partial: string;
  readonly local: string;
  readonly empty: string;
  readonly failed: string;
  readonly retry: string;
  readonly close: string;
  readonly next: string;
  readonly previous: string;
  readonly preview: string;
  readonly save: string;
  readonly saving: string;
  readonly saved: string;
  readonly saveFailed: string;
  readonly stale: string;
  readonly privacy: string;
  readonly opening: string;
  readonly activeDays: string;
  readonly activeMonths: string;
  readonly tools: string;
  readonly rhythm: string;
  readonly change: string;
  readonly firstHalf: string;
  readonly secondHalf: string;
  readonly byDays: string;
  readonly sameDay: string;
  readonly sameDayHint: string;
  readonly union: string;
  readonly progress: string;
  readonly tokensProcessed: string;
  readonly cacheHit: string;
  readonly cacheShort: string;
  readonly cacheEfficiency: string;
  readonly cachedInput: string;
  readonly freshInput: string;
  readonly outputTokens: string;
  readonly apiEquivalentEst: string;
  readonly apiEquivalentShort: string;
  readonly estimateNotBilled: string;
  readonly partialPricing: string;
  readonly bestStreak: string;
  readonly sameDayShort: string;
  readonly toolSplit: string;
  readonly tokenComposition: string;
  readonly modelJourney: string;
  readonly topModels: string;
  readonly workflowDepth: string;
  readonly subagentShare: string;
  readonly cadenceHighlights: string;
  readonly activityHeatmap: string;
  readonly heatmapLess: string;
  readonly heatmapMore: string;
  readonly milestones: string;
  readonly localBadge: string;
  readonly noSpendBadge: string;
  readonly localShort: string;
  readonly creditLine: string;
  readonly engineeringTitle: string;
  readonly engineeringTagline: string;
  readonly archetypeMultiTool: string;
  readonly archetypeCacheArchitect: string;
  readonly archetypeDeepReasoner: string;
  readonly archetypeSteadyBuilder: string;
  readonly archetypeSprintFinisher: string;
  readonly archetypeFirstStep: string;
  readonly themeLabel: string;
  readonly themeTelemetry: string;
  readonly themeEditorial: string;
  readonly themeAurora: string;
  readonly layoutLabel: string;
  readonly layoutPortrait: string;
  readonly layoutEngineering: string;
  readonly layoutGithub: string;
  readonly layoutAnonymous: string;
  readonly showEstimate: string;
  readonly showToolsAndModels: string;
  readonly showRecords: string;
  readonly showWeekdayCadence: string;
  readonly showWorkflowDepth: string;
  readonly showMilestones: string;
  readonly showAttribution: string;
  readonly providerScorecard: string;
  readonly sessionsLabel: string;
  readonly dailyAvg: string;
  readonly peakDay: string;
  readonly weekdayPattern: string;
  readonly weekdayShort: string;
  readonly weekendShort: string;
  readonly toolCallsLabel: string;
  readonly tasksLabel: string;
  readonly turnsLabel: string;
  readonly checkpointsLabel: string;
  readonly reposLabel: string;
  readonly branchesLabel: string;
  readonly estShort: string;
  readonly daysShort: string;
  readonly savePng: string;
  readonly copyPng: string;
  readonly copyMarkdown: string;
  readonly copied: string;
  readonly copyFailed: string;
  readonly partialRetentionHint: string;
  readonly ratePrompt: string;
  readonly rateLink: string;
  readonly showAchievements: string;
  readonly chooseAchievements: string;
  readonly providersLabel: string;
  readonly customTitleLabel: string;
  readonly customTitlePlaceholder: string;
  readonly zoomFit: string;
  readonly zoomActual: string;
  readonly tokensShort: string;
  readonly refreshNow: string;
}

export interface SharingWorkspaceTranslations {
  eyebrow: string;
  panelTitle: string;
  description: string;
  privacyBadge: string;
  presentationLabel: string;
  combinedPresentation: string;
  combinedPresentationDescription: string;
  claudeCardPresentation: string;
  claudeCardPresentationDescription: string;
  claudeHeatmapPresentation: string;
  claudeHeatmapPresentationDescription: string;
  combinedUnavailable: string;
  rangeRollingGroup: string;
  rangeSpecificMonthGroup: string;
  last7: string;
  thisMonth: string;
  last12Months: string;
  todayHourly: string;
  lastMonthSuffix: string;
  scopeLabel: string;
  scopeAllGroup: string;
  overall: string;
  byProject: string;
  bySession: string;
  themeLabel: string;
  claudeClassic: string;
  claudeCream: string;
  auroraDark: string;
  autoTheme: string;
  cardContentsLabel: string;
  totalTokens: string;
  estimatedCost: string;
  cacheHitRate: string;
  topModel: string;
  sessionCount: string;
  tokenMix: string;
  dailyPulse: string;
  badge: string;
  messageCount: string;
  projectName: string;
  fullNumbers: string;
  fullNumbersHelp: string;
  previewPending: string;
  generating: string;
  cardBuildFailed: string;
  openFile: string;
  openFailed: string;
  publishGitHub: string;
  publishPreferenceSaveWarning: string;
  claudeHeatmapDisclaimer: string;
  noClaudeData: string;
}

export interface WeeklyValueCopy {
  title: string;
  period: string;
  periodDetails: string;
  currentPeriod: string;
  currentPeriodShort: string;
  resetsAt: string;
  usedValue: string;
  fullValue: string;
  unusedValue: string;
  reset: string;
  utilization: string;
  confidence: string;
  pricingCoverage: string;
  current: string;
  high: string;
  medium: string;
  low: string;
  usageOnly: string;
  noData: string;
  calendarFallback: string;
  boundaryApproximate: string;
}

export interface AdviceEffectivenessTranslations {
  title: string;
  description: string;
  candidateNotice: string;
  spineLabel: string;
  observation: string;
  evidence: string;
  recommendation: string;
  action: string;
  result: string;
  source: string;
  limitations: string;
  proxyMetric: string;
  longSessionSignal: string;
  largeContextSignal: string;
  frameworkOverheadSignal: string;
  clearBoundaryRecommendation: string;
  clearBoundaryAction: string;
  codexLocalRecommendation: string;
  noEvidenceAdvice: string;
  codexPreviewUnavailable: string;
  elapsedTimeProxy: string;
  qualityGuardrailPending: string;
  payloadTitle: string;
  payloadDescription: string;
  aggregatesOnly: string;
  aggregatesWithPersonalization: string;
  aggregatesWithPromptSamples: string;
  payloadBytes: string;
  promptSamplesIncluded: string;
  previewPayload: string;
  noNetworkTransport: string;
  sendPreparedRequest: string;
  sendingPreparedRequest: string;
  sentPreparedRequest: string;
  aggregateConsentLabel: string;
  aggregateConsentHelp: string;
  promptConsentLabel: string;
  promptConsentHelp: string;
  promptWindowHelp: string;
  feedbackTitle: string;
  helpful: string;
  notHelpful: string;
  applied: string;
  snooze: string;
  resume: string;
  snoozedUntil: string;
  feedbackLocalOnly: string;
  feedbackSaveFailed: string;
  comparisonTitle: string;
  comparablePairs: string;
  minimumComparablePairs: string;
  insufficientEvidence: string;
  qualityGuardrailFailed: string;
  improved: string;
  noDemonstratedImprovement: string;
  clearLocalData: string;
  clearLocalDataConfirm: string;
  strictOutputRejected: string;
}

export interface Translations {
  statusBar: {
    loading: string;
    noData: string;
    notRunning: string;
    error: string;
    refreshFailed: string;
    currentSession: string;
    refreshQuota: string;
    coreTokens: string;
    quotaRemaining: string;
    fiveHourEta: string;
  };
  nativeTimeline: {
    short: string;
    source: string;
    open: string;
    root: string;
    inferred: string;
    partial: string;
    observation: string;
    session: string;
    sessionsCount: string;
    summary: string;
    back: string;
    unavailable: string;
    models: string;
    input: string;
    claudeInput: string;
    output: string;
    time: string;
    toolsKey: string;
    sessionHint: string;
    expired: string;
    enabled: string;
    disabled: string;
    unsupported: string;
  };
  sessionUx: {
    search: string;
    sort: string;
    recent: string;
    costHigh: string;
    costLow: string;
    tokensHigh: string;
    tokensLow: string;
    cacheMisses: string;
    hasSubagents: string;
    resultCount: string;
    clearAll: string;
    removeFilter: string;
    openSessions: string;
    heatmapKeyboard: string;
  };
  projectHistory: {
    title: string;
    open: string;
    close: string;
    pick: string;
    workspace: string;
    earliest: string;
    latest: string;
    active: string;
    first: string;
    newModel: string;
    partial: string;
    inferred: string;
    allDays: string;
    milestones: string;
    allDates: string;
    unavailable: string;
    chooseCodex: string;
    automatic: string;
    session: string;
    view: string;
    dated: string;
    previous: string;
    next: string;
    noSessions: string;
    overlap: string;
    noProject: string;
    oneSession: string;
    sessions: string;
    recent: string;
    go: string;
    gap: string;
    unknownCount: string;
    linked: string;
    hint: string;
    noActivity: string;
    inRange: string;
  };
  sessionDrawer: {
    close: string;
    openInNewTab: string;
    searchTurns: string;
    loading: string;
    unavailable: string;
    claudeOnly: string;
    slowTurn: string;
    cacheBreak: string;
    turnMatches: string;
    nextMatch: string;
    user: string;
    assistant: string;
    thinking: string;
    toolUse: string;
    toolResult: string;
  };
  settingsUx: {
    search: string;
    clearSearch: string;
    onlyModified: string;
    modified: string;
    resultCount: string;
    noMatches: string;
    reset: string;
    samplePreview: string;
    placeholders: string;
    invalidTemplate: string;
    pricingEditor: string;
    modelRule: string;
    mode: string;
    customRates: string;
    free: string;
    ignore: string;
    addModelRule: string;
    deleteModelRule: string;
    invalidPricing: string;
    invalidPricingRows: string;
    inputRate: string;
    outputRate: string;
    cacheReadRate: string;
    cacheWriteRate: string;
    exportSettings: string;
    importSettings: string;
    exportSettingsDone: string;
    importSettingsConfirm: string;
    importSettingsDone: string;
    importSettingsNoChanges: string;
    importSettingsInvalid: string;
    importSettingsFailed: string;
    exportSettingsFailed: string;
    importSettingsSkippedNote: string;
    shareSetup: string;
    shareSetupDone: string;
  };
  dashboardNavigation: {
    overview: string;
    workspaces: string;
    insights: string;
    timeRange: string;
    sevenDays: string;
    thirtyDays: string;
    custom: string;
    startDate: string;
    endDate: string;
    apply: string;
    cancel: string;
    missingDates: string;
    invalidRange: string;
    noRangeData: string;
    compareActiveDays: string;
    compareFreshTokens: string;
    compareTopModels: string;
    compareCostNote: string;
    compareTotal: string;
    compareCacheHitRate: string;
    compareAvgCostPerSession: string;
    exportByDay: string;
    exportAllSessionsInRange: string;
    exportCsv: string;
    exportJson: string;
    exportDone: string;
    exportEmpty: string;
    budgetTitle: string;
    budgetDaily: string;
    budgetMonthly: string;
    budgetExceeded: string;
    budgetWarning: string;
    budgetEstimateNote: string;
    alertOpenDashboard: string;
    alertDailyBudget: string;
    alertMonthlyBudget: string;
    alertQuotaHigh: string;
    alertQuotaEta: string;
  };
  companion: {
    openDashboard: string;
    quotaAndPace: string;
    recentSession: string;
    noData: string;
  };
  releaseAnnouncement: {
    viewDetails: string;
    modalTitle: string;
    v230: string;
    v231: string;
    v232: string;
    v252: string;
    v262Summary: string;
    v262: string;
    v261Summary: string;
    v261: string;
    v260Summary: string;
    v260: string;
  };
  providers: ProviderTranslations;
  weeklyValue: WeeklyValueCopy;
  popup: {
    title: string;
    currentSession: string;
    today: string;
    thisMonth: string;
    allTime: string;
    workspaceToday: string;
    refresh: string;
    autoRefresh: string;
    settings: string;
    settingsTab: string;
    settingsIntro: string;
    secretMigrationFailed: string;
    secretMigrationWorkspace: string;
    settingsResetAll: string;
    settingsGroupGeneral: string;
    settingsGroupProviders: string;
    settingsGroupFeatures: string;
    settingsGroupStatusBar: string;
    quotaFormatBuiltIn: string;
    quotaFormatFiveHour: string;
    quotaFormatWeekly: string;
    quotaFormatCustom: string;
    quotaFormatShortHelp: string;
    settingsGroupData: string;
    settingsGroupAdvice: string;
    adviceEffectiveness: AdviceEffectivenessTranslations;
    totalTokens: string;
    inputTokens: string;
    outputTokens: string;
    cacheCreation: string;
    cacheRead: string;
    cost: string;
    messages: string;
    modelBreakdown: string;
    dailyBreakdown: string;
    monthlyBreakdown: string;
    hourlyBreakdown: string;
    sessions: string;
    sessionBreakdown: string;
    project: string;
    startTime: string;
    duration: string;
    activeDuration: string;
    activeDurationHelp: string;
    hour: string;
    projects: string;
    projectBreakdown: string;
    fullPath: string;
    peakContext: string;
    tokenComposition: string;
    lastActive: string;
    pricing: string;
    refreshPricing: string;
    pricingUpdated: string;
    pricingUpdateFailed: string;
    sortHint: string;
    quota: string;
    quotaWindow: string;
    quotaLimit: string;
    quota5h: string;
    quotaWeekly: string;
    quotaAllModels: string;
    quotaScoped: string;
    quotaCredits: string;
    quotaHint: string;
    contextWindow: string;
    contextHint: string;
    contextHintCompact: string;
    contextLeft: string;
    contentAnalysis: string;
    estimatedNote: string;
    calibratedNote: string;
    calibratedTokens: string;
    thinkingTokensCalibrated: string;
    byTool: string;
    catUserPrompts: string;
    catAssistantText: string;
    catAssistantThinking: string;
    catToolCalls: string;
    catToolResults: string;
    estTokens: string;
    share: string;
    resets: string;
    cacheHitRate: string;
    last30days: string;
    branches: string;
    branchBreakdown: string;
    branch: string;
    workflows: string;
    workflowBreakdown: string;
    workflowName: string;
    model: string;
    agents: string;
    agent: string;
    workflowsLast30Days: string;
    workflowLast30DaysCostShare: string;
    workflowCacheHint: string;
    adhocBadge: string;
    workflowModeBadge: string;
    workflowModeHint: string;
    workflowNativeHint: string;
    orchestration: string;
    commonTaskPrefix: string;
    thinkingShare: string;
    effortHint: string;
    thinkingHidden: string;
    thinkingHiddenShort: string;
    quotaWarnBanner: string;
    dismiss: string;
    attribution: string;
    attrDisclaimer: string;
    attrLargeContext: string;
    attrLargeContextShort: string;
    attrLargeContextHint: string;
    attrLongSessions: string;
    attrLongSessionsShort: string;
    attrLongSessionsHint: string;
    attrSubagentHeavy: string;
    attrSubagentHeavyShort: string;
    attrSubagentHeavyHint: string;
    attrWorkflows: string;
    attrWorkflowsShort: string;
    attrWorkflowsHint: string;
    attrSkillChar: string;
    attrSkillCharHint: string;
    attrPluginChar: string;
    attrPluginCharHint: string;
    attrSkills: string;
    attrSubagents: string;
    attrPlugins: string;
    attrModels: string;
    attrShare: string;
    count: string;
    scopeDay: string;
    scopeWeek: string;
    scopeMonth: string;
    attrTodayPointer: string;
    sessionTitle: string;
    sessionActions: string;
    copySessionId: string;
    copyPath: string;
    resumeSession: string;
    viewConversation: string;
    resumeInvalid: string;
    sessionFilterCurrent: string;
    sessionFilterAll: string;
    sessionRangeToday: string;
    sessionRange7d: string;
    sessionRange30d: string;
    sessionModelAll: string;
    deleteSession: string;
    deleteSessionConfirm: string;
    deleteSessionDetail: string;
    deleteSessionYes: string;
    deleteSessionNotFound: string;
    deleteSessionDone: string;
    getAdvice: string;
    adviceCardTitle: string;
    adviceCardDesc: string;
    optimizerTitle: string;
    optimizerDesc: string;
    optimizerConsent: string;
    optimizerEnableBtn: string;
    optimizerPlaceholder: string;
    optimizerRun: string;
    optimizerRunning: string;
    optimizerCopy: string;
    optimizerCopied: string;
    optimizerResolve: string;
    optimizerResolveHint: string;
    optimizerDistil: string;
    optimizerDistilHint: string;
    optimizerAesthetic: string;
    optimizerAestheticHint: string;
    optimizerPromptHeading: string;
    optimizerSettingsHeading: string;
    optimizerHowto: string;
    experimentalBadge: string;
    adviceNeedsKey: string;
    adviceGenerating: string;
    adviceFailed: string;
    adviceScopeOverall: string;
    adviceScopePrompt: string;
    adviceDemoButton: string;
    adviceDemoNotice: string;
    costComposition: string;
    date: string;
    yesterday: string;
    dataDirectory: string;
    noDataMessage: string;
    errorMessage: string;
  };
  settings: {
    title: string;
    refreshInterval: string;
    dataDirectory: string;
    language: string;
    decimalPlaces: string;
  };
}

export interface ShareCardArtifactTranslations {
  subtitle: string;
  totalTokens: string;
  spent: string;
  sessionsUnit: string;
  estCost: string;
  cacheHit: string;
  topModel: string;
  sessions: string;
  messages: string;
  workflows: string;
  peakCtx: string;
  tokenMix: string;
  input: string;
  output: string;
  cacheWrite: string;
  cacheRead: string;
  daily: string;
  hourly: string;
  peak: string;
  madeWith: string;
  today: string;
  last7: string;
  last30: string;
  thisMonth: string;
  last12Months: string;
}

export interface HeatmapArtifactTranslations {
  tokens: string;
  sessions: string;
  usage: string;
  inClaudeCode: string;
  no: string;
  on: string;
  less: string;
  more: string;
  madeWith: string;
  combinedTitle: string;
  combined: string;
  processedTokens: string;
  combinedFooter: string;
}

export interface ApiHeatmapUiTranslations {
  presentationLabel: string;
  presentationStandard: string;
  presentationCompact: string;
  compactDisclosure: string;
  providerLabel: string;
  bothProviders: string;
  metricLabel: string;
  amountMetric: string;
  showAmounts: string;
  amountDisclosure: string;
  stale: string;
  failed: string;
  saved: string;
  cancelled: string;
  titleDisclosure: string;
}

export interface ShareBadgeEntry {
  title: string;
  line: string;
}

export interface AchievementRecordInventoryTranslations {
  category: string;
  network: string;
  clear: string;
}

export interface AchievementEvidenceHintTranslations {
  calendar: string;
  lineage: string;
  money: string;
  index: string;
  stale: string;
}

export interface AchievementRecordStatusTranslations {
  loading: string;
  unavailable: string;
  changed: string;
  disabled: string;
}

export interface WeeklyQuotaPaceTranslations {
  title: string;
  used: string;
  reference: string;
  forecast: string;
  sample: string;
  hint: string;
  unavailable: string;
  observed: string;
}

export interface AchievementEffortTranslations {
  title: string;
  processed: string;
  output: string;
  tasks: string;
  money: string;
  coverage: string;
  joint: string;
  criteria: string;
  unpriced: string;
  empty: string;
  note: string;
}

export interface ProjectChartControlTranslations {
  readonly scale: string;
  readonly area: string;
  readonly reset: string;
  readonly day: string;
  readonly week: string;
  readonly month: string;
  readonly filter: string;
  readonly all: string;
  readonly none: string;
  readonly unknown: string;
  readonly empty: string;
  readonly bounded: string;
  readonly legend: string;
  readonly subtotal: string;
}

export interface VisualizationCopyTranslations {
  readonly evidenceDetails: string;
  readonly observedChange: string;
  readonly expired: string;
  readonly stale: string;
  readonly compactOutputHours: string;
  readonly compactWeeks: string;
  readonly compactConditions: string;
  readonly compactFeatures: string;
  readonly compactSettings: string;
  readonly completed: string;
}

interface SettingTranslation {
  label: string;
  help: string;
  options?: Record<string, string>;
}

export interface LocaleBundle {
  readonly locale: SupportedLanguage;
  readonly translations: Translations;
  readonly achievementCopy: AchievementCopy;
  readonly achievementManagement: AchievementManagementCopy;
  readonly achievementAppearance: AchievementAppearanceCopy;
  readonly achievementEvidenceHint: AchievementEvidenceHintTranslations;
  readonly achievementRecordStatus: AchievementRecordStatusTranslations;
  readonly achievementRecordInventory: AchievementRecordInventoryTranslations;
  readonly achievementEffort: AchievementEffortTranslations;
  readonly dashboardFeedback: DashboardFeedbackTranslations;
  readonly annualReview: AnnualReviewCopy;
  readonly sharingWorkspace: SharingWorkspaceTranslations;
  readonly shareCardArtifact: ShareCardArtifactTranslations;
  readonly heatmapArtifact: HeatmapArtifactTranslations;
  readonly shareBadges: Record<string, ShareBadgeEntry>;
  readonly settingsI18n: Record<string, SettingTranslation> &
    Record<
      | 'statusBarProvider'
      | 'statusBarMultiMetric'
      | 'statusBarHoverQuickActions'
      | 'statusBarHoverMultiProvider'
      | 'enableSidebarCompanion'
      | 'dailyBudgetUsd'
      | 'monthlyBudgetUsd'
      | 'budgetAlertNotifications',
      SettingTranslation
    >;
  readonly weeklyQuotaPace: WeeklyQuotaPaceTranslations;
  readonly apiHeatmapUi: ApiHeatmapUiTranslations;
  readonly codexCompressionRuntimeUnsupported: string;
  readonly projectChartControls: ProjectChartControlTranslations;
  readonly visualization: VisualizationCopyTranslations;
  readonly claudeDiagnostics: ClaudeDiagnosticsCopy;
  readonly claudeQuota: ClaudeQuotaCopy;
  readonly apiHeatmapArtifact: ApiHeatmapCopy;
  readonly usageDiagnostics: UsageDiagnosticsCopy;
  readonly achievementMoney: AchievementMoneyArtifactCopy;
  readonly achievementRolling: AchievementRollingCopy;
  readonly combinedHeatmap: CombinedHeatmapUiCopy;
  readonly projectMatrix: ProjectMatrixUiCopy;
  readonly localData: LocalDataUiCopy;
}
