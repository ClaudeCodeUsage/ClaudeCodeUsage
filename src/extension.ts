/// <reference lib="es2021.weakref" />
import * as fs from 'fs';
import * as https from 'https';
import * as path from 'path';
import * as os from 'os';
import { createHash, randomBytes } from 'crypto';
import { isDeepStrictEqual } from 'util';
import { renderHeatmapSvg } from './heatmapSvg';
import * as vscode from 'vscode';
import { TimelineFeature } from './nativeTimeline/feature';
import { sameAntigravityHistory, sameCodexHistory } from './nativeTimeline/indexed';
import { ReleaseRecapCommand } from './releaseRecap/command';
import { ClaudeDataLoader, registerClaudeRecordTelemetry } from './dataLoader';
import {
  ClaudeUsageIndex,
  claudeUsageDashboardSnapshot,
  collectClaudeIndexTelemetry,
  commitInPlaceClaudeIndex,
  createClaudeUsageIndex,
  rollbackInPlaceClaudeIndex,
  updateClaudeUsageIndex,
} from './claudeIncrementalIndex';
import { ClaudeIndexClient, ClaudeWorkerError } from './claudeIndexClient';
import {
  appendClaudeIndexDelta,
  claudeIndexCanonicalName,
  adoptClaudeIndex,
  claudeIndexStoragePath,
  restoreClaudeIndexFromDisk,
  saveClaudeIndexAtomic,
  seedClaudeBaseHeader,
  serializeClaudeIndexV1,
} from './claudeIndexStorage';
import {
  isAuthoritativeRefreshTrigger,
  MultiWindowCoordinator,
  readFileFingerprint,
} from './multiWindowCoordinator';
import { StatusBarManager } from './statusBar';
import { CompanionViewProvider, type CompanionSnapshot, type CompanionProviderId, type CompanionProviderSnapshot } from './companionView';
import { enabledNativeProviders, nativeUsageSummaries } from './nativeUsageSummary';
import { UsageWebviewProvider } from './webview';
import { localDataUiCopy } from './webview/sharingCopy';
import { AchievementCalibrationSingleFlight, AchievementCalibrationResult, AchievementCalibrationCommitResult, shouldFetchQuotaForRefresh } from './achievementCalibration';
import { codexAchievementHistoryEvidence } from './achievementHistoryDates';
import { achievementCopyFor, achievementRecordStatusCopyFor, artifactLocale, ACHIEVEMENT_RECORD_INVENTORY_COPY, I18n } from './i18n';
import { ACHIEVEMENT_RECORD_FILE, ACHIEVEMENT_LEGACY_RECORD_FILE, AchievementRecordStore, achievementRecordAuxiliaryName, loadAchievementRecords } from './achievementRecordStore';
import { dayKeyInZone, resolveTimeZone } from './dateKeys';
import {
  GITHUB_HEATMAP_DESTINATION_KEY,
  GITHUB_PUBLIC_REPO_SCOPE,
  completeSuccessfulGitHubPublish,
  createGitHubPublishPlan,
  githubPublishConfirmationDetail,
  parseGitHubHeatmapDestination,
  probePublicGitHubPublishTarget,
  publishPublicGitHubFile,
} from './githubHeatmapPublish';
import {
  fetchLatestPricing,
  getPricingRevision,
  setCustomModelPricing,
  setPricingBackend,
} from './pricing';
import type { UsageProvider } from './providers/providerTypes';
import { AntigravityProvider, type AntigravityQuotaSharingHooks } from './providers/antigravity/antigravityProvider';
import { AntigravityQuotaFetcherService } from './providers/antigravity/antigravityQuota';
import { AntigravityIndexProgress } from './providers/antigravity/antigravityIndex';
import {
  antigravityIndexCanonicalName,
  antigravityIndexStoragePath,
} from './providers/antigravity/antigravityIndexStorage';
import { resolveAntigravityRoots } from './providers/antigravity/antigravityDiscovery';
import {
  AntigravityProviderSnapshot,
  AntigravityUsageView,
  buildAntigravityUsageView,
} from './providers/antigravity/antigravityUsage';
import { ClaudeApiClient, type ClaudeCredentialStatus } from './claudeApiClient';
import {
  appendClaudeFiveHourSample,
  computeClaudeFiveHourBurn,
  type ClaudeFiveHourBurnEstimate,
  type ClaudeFiveHourSample,
} from './claudeQuotaBurn';
import {
  buildOptimizerSystemPrompt,
} from './advisor';
import { ClaudeApiUsageResponse, ClaudeUsageRecord, ContentAnalysis, ExtensionConfig } from './types';
import type { ClaudeUsageIndexUpdateResult } from './claudeIncrementalIndex';
import {
  KNOWN_CONFIGURATION_SETTING_KEYS,
  OWNED_SETTING_GLOBAL_STATE_KEYS,
  REGISTERED_CONFIGURATION_SETTING_KEYS,
  SettingsLocalDataClearError,
  SettingsStore,
} from './settings';
import { evaluatePendingAlerts, summarizeBudgetSpend, type BudgetQuotaWindowInput } from './budgetAlerts';
import { liveQuotaWindows, normalizeQuotaWindows } from './quotaWindows';
import { codexQuotaWindowLabel, visibleCodexQuotaWindows } from './codexStatus';
import { visibleAntigravityQuotaWindows } from './antigravityStatus';
import type { UsageExportDataset, UsageExportFormat } from './usageExport';
import { ClaudeQuotaPaceSource, projectCodexQuotaPaceSource } from './quotaPaceSource';
import type { QuotaPaceAdapterSnapshot } from './quotaPaceAdapters';
import {codexAchievementEffortStatistics} from './achievementEffortStatistics';
import {
  WeeklyQuotaObservation,
} from './weeklyValue';
import {
  antigravityQuotaCapturesFromLimits,
  antigravityWeeklyObservations,
  claudeQuotaCapturesFromUsage,
  claudeQuotaScopeLabels,
  codexQuotaCapturesFromWeeklyObservations,
  createEmptyQuotaObservationStore,
  fingerprintForStableIdentity,
  latestAntigravityQuotaLimits,
  latestClaudeQuotaUsage,
  loadQuotaObservationStore,
  mergeQuotaCaptures,
  QUOTA_OBSERVATION_FILE,
  QUOTA_SCOPE_LABEL_FILE,
  QuotaCapture,
  QuotaObservationRepository,
  QuotaObservationScopedClearBlockedError,
  QuotaObservationStoreV2,
  quotaStoreWeeklyObservations,
} from './quotaObservationStore';
import {
  diffUsageManifests,
  refreshManifestForPaths,
  scanUsageManifest,
  UsageManifest,
} from './claudeUsageFiles';
import {
  ClaudeRefreshRecovery,
  commitRefreshSnapshot,
  codexRefreshProfileForTrigger,
  pollIntervalMs,
  quotaFailureBackoffMs,
  QuietDebounce,
  RefreshRequest,
  RefreshSingleFlight,
  RefreshTrigger,
  reportColdRefreshFailure,
  shouldCommitUsageLoad,
  shouldReloadUsage,
  watcherFailureBackoffMs,
  WindowActivityGate,
} from './refreshPolicy';
import {
  ClaudeFailureDiagnosticBudget,
  ClaudeRefreshStage,
  claudeRefreshFailureReason,
  formatCodexIndexDiagnostic,
  formatRefreshDiagnostic,
  RefreshDiagnostic,
} from './refreshDiagnostics';
import {
  CodexProvider,
  CodexProviderSnapshot,
} from './providers/codex/codexProvider';
import {
  CodexIndexProgress,
  createEmptyCodexIndex,
  saveCodexIndexAtomic,
} from './providers/codex/codexIndex';
import {
  acquireCodexIndexLease,
  CodexIndexLeaseBusyError,
  CodexIndexLeaseCancelledError,
} from './providers/codex/codexIndexLease';
import { weeklyQuotaObservationsFromCodexHistory } from './providers/codex/codexQuotaHistory';
import { resolveCodexHome, scanCodexManifest } from './providers/codex/codexManifest';
import { codexIndexStoragePath, codexIndexCanonicalName, readOwnedLegacyCodexIndex } from './providers/codex/codexIndexStorage';
import { pseudonymousIdentityKey } from './providers/codex/codexIdentity';
import { adoptCodexDiagnosticSource, buildCodexUsageView, CodexUsageView } from './providers/codex/codexUsage';
import { codexModelSignals, CodexAchievementSignals } from './achievements';
import {codexAchievementMoneyScopes} from './achievementMoneyScopes';
import { codexAchievementCalendarProjection, codexAchievementTokenEvidence } from './achievementCalendar';
import { codexAchievementProofRevision } from './codexAchievementRevision';
import {
  buildScopedCodexInsights,
  CodexScopedInsights,
  emptyCodexScopedInsights,
} from './providers/codex/codexInsights';
import {
  announcementForUpgrade,
  formatReleaseAnnouncementDetail,
  formatReleaseAnnouncementModalTitle,
  latestAnnouncementVersion,
  ReleaseAnnouncementCatalog,
} from './releaseAnnouncements';
import {
  adaptClaudeAdvice,
  adaptCodexLocalAdvice,
} from './adviceEffectiveness/adapters';
import {
  AdviceEffectivenessProviderStates,
  selectAdvicePromptSamples,
} from './adviceEffectiveness/integration';
import { buildAdviceAggregateSnapshot } from './adviceEffectiveness/payload';
import {
  prepareStructuredAdviceInvocation,
  requestStructuredAdvice,
} from './adviceEffectiveness/remoteAdvice';
import {
  prepareOptimizerInvocation,
  requestPreparedOptimizer,
} from './optimizerRequest';
import {
  BackgroundWorkReason,
  BackgroundWorkState,
  beginBackgroundWork,
  createBackgroundWorkState,
  interruptBackgroundWork,
  recordBackgroundWorkFailure,
  recordBackgroundWorkProgress,
  restoreBackgroundWorkState,
} from './backgroundWorkState';
import {
  ResourceLease,
  ResourceOwnershipRegistry,
  ResourceStopCondition,
} from './resourceOwnership';
import {
  LOCAL_DATA_ACTION_TARGETS,
  LOCAL_DATA_GLOBAL_STATE_KEYS,
  LOCAL_DATA_GLOBAL_STATE_PREFIXES,
  LOCAL_DATA_PENDING_CLIENT_RESET_KEY,
  LOCAL_DATA_SOURCE_EXCLUSIONS,
  LEGACY_ADVICE_LOCAL_STATE_KEYS,
  LocalDataAction,
  LocalDataActionResult,
  LocalDataClientAction,
  LocalDataClientResetTombstone,
  LocalDataClientSummary,
  LocalDataInventory,
  LocalDataInventoryRow,
  LocalDataQuotaScopeOption,
  ResolvedQuotaScope,
  approximateJsonBytes,
  finiteTimestampRange,
  groupQuotaAccountEpochs,
  localDataActionTitle,
} from './localDataControls';

interface LocalizedReleaseAnnouncement {
  version: string;
  body: () => string;
  summary?: () => string;
}

interface ProviderRefreshState {
  failed: boolean;
  lastSuccessfulAt?: number;
}

interface CodexDashboardProgress {
  scannedFiles: number;
  totalFiles: number;
  indexedBytes: number;
  totalBytes: number;
  reason: BackgroundWorkReason;
  phase: 'main' | 'period' | 'hourly';
  workState: Pick<BackgroundWorkState, 'status' | 'pausedReason' | 'nextEligibleAt'>;
}

interface ActiveNetworkOperation {
  readonly lease: ResourceLease;
  /** Resolves only after the request promise has reached its own terminal path. */
  readonly settled: Promise<void>;
}

interface QuotaObservationRuntime {
  repository: QuotaObservationRepository;
  store: QuotaObservationStoreV2;
  salt: string;
}

interface WatcherRecoveryState {
  timer: NodeJS.Timeout | undefined;
  timerLease: ResourceLease | undefined;
  failureStreak: number;
  lastFailureAt: number;
}

type WatcherProvider = 'claude' | 'codex' | 'antigravity' | 'credentials';
type WatcherStopCondition = Extract<
  ResourceStopCondition,
  | 'settled'
  | 'cancelled'
  | 'window-blur'
  | 'feature-disabled'
  | 'extension-dispose'
  | 'settings-change'
  | 'profile-change'
>;

function createWatcherRecoveryState(): WatcherRecoveryState {
  return {
    timer: undefined,
    timerLease: undefined,
    failureStreak: 0,
    lastFailureAt: 0,
  };
}

interface CodexRefreshDiagnosticContext {
  watcherEvents: number;
  coalescedTriggers: number;
}

const QUOTA_FINGERPRINT_SALT_KEY = 'ccu.quota.fingerprintSalt.v1';
const QUOTA_P5_MIGRATION_KEY = 'ccu.quota.migratedCodexIndex.v2';
const LEGACY_QUOTA_PREFIX = 'ccu.usageLimits.';
const LEGACY_WEEKLY_PREFIX = 'ccu.weeklyQuotaHistory.v1.';
const LOCAL_DATA_QUOTA_SCOPE_TTL_MS = 5 * 60_000;
const WATCHER_FAILURE_STREAK_RESET_MS = 5 * 60_000;
const LOCAL_DATA_EXACT_GLOBAL_STATE_KEYS = [
  ...new Set([
    ...LOCAL_DATA_GLOBAL_STATE_KEYS,
    ...OWNED_SETTING_GLOBAL_STATE_KEYS,
  ]),
] as const;

class QuotaObservationScopedMigrationBlockedError extends Error {
  constructor() {
    super('quota-observation-clear:scoped-clear-blocked-by-unresolved-migration');
    this.name = 'QuotaObservationScopedMigrationBlockedError';
  }
}

function legacyProfileSuffix(credentialsPath: string): string {
  return createHash('sha256').update(credentialsPath).digest('hex').slice(0, 16);
}

function objectRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

function legacyWeeklyCaptures(
  value: unknown,
  identitySignal: string,
): QuotaCapture[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((entry) => {
    const item = objectRecord(entry);
    if (
      !item ||
      item.provider !== 'claude' ||
      typeof item.observedAt !== 'number' ||
      !Number.isFinite(item.observedAt) ||
      typeof item.resetAt !== 'number' ||
      !Number.isFinite(item.resetAt) ||
      typeof item.usedPercent !== 'number' ||
      !Number.isFinite(item.usedPercent)
    ) return [];
    return [{
      provider: 'claude' as const,
      stableIdentitySignal: identitySignal,
      accountAttribution: 'profile-continuity' as const,
      observedAt: item.observedAt,
      periodType: 'seven-day' as const,
      usedFraction: Math.max(0, Math.min(1, item.usedPercent / 100)),
      resetAt: item.resetAt,
      source: 'claude-official-api' as const,
      confidence: 'low' as const,
      captureReason: 'migration' as const,
      flags: ['account-ambiguous' as const],
    }];
  });
}

/** Load and transactionally migrate quota facts before any provider refresh
 * starts. Legacy values are removed only after the schema-2 file is durable. */
export async function initializeQuotaObservationRuntime(
  context: vscode.ExtensionContext,
  settings: SettingsStore,
): Promise<QuotaObservationRuntime> {
  let salt = context.globalState.get<string>(QUOTA_FINGERPRINT_SALT_KEY);
  if (!salt) {
    salt = randomBytes(32).toString('hex');
    await context.globalState.update(QUOTA_FINGERPRINT_SALT_KEY, salt);
  }
  const repository = new QuotaObservationRepository(
    path.join(context.globalStorageUri.fsPath, QUOTA_OBSERVATION_FILE),
    salt,
  );
  let store = await repository.load();
  if (store.observations.length > 0) {
    // Only acquire the file lease and re-read from disk when compaction would actually drop rows.
    const preview = mergeQuotaCaptures(store, [], { salt, now: Date.now() });
    if (preview.observations.length < store.observations.length) {
      try {
        store = await repository.compactIfNeeded();
      } catch {
        // Compaction is opportunistic; never block startup if lease is busy.
      }
    }
  }
  const migrationCaptures: QuotaCapture[] = [];
  const removableLegacyKeys: string[] = [];
  let codexLegacyMigrationReady = context.globalState.get<boolean>(
    QUOTA_P5_MIGRATION_KEY,
  ) === true;
  const profileClient = new ClaudeApiClient(
    null,
    settings.get<string>('dataDirectory'),
    salt,
  );
  const currentCredentialsPath = profileClient.getCredentialsPath();
  const currentSuffix = legacyProfileSuffix(currentCredentialsPath);
  const keys = typeof context.globalState.keys === 'function'
    ? context.globalState.keys()
    : [];
  for (const key of keys) {
    if (key.startsWith(LEGACY_QUOTA_PREFIX)) {
      const suffix = key.slice(LEGACY_QUOTA_PREFIX.length);
      const saved = objectRecord(context.globalState.get<unknown>(key));
      const data = saved ? saved.data as ClaudeApiUsageResponse | undefined : undefined;
      const ts = saved?.ts;
      if (data && typeof ts === 'number' && Number.isFinite(ts) && ts > 0) {
        const identitySignal = suffix === currentSuffix
          ? `profile-path-v1|${currentCredentialsPath}`
          : `legacy-profile-v1|${suffix}`;
        const additions = claudeQuotaCapturesFromUsage(
          data,
          identitySignal,
          'profile-continuity',
          ts,
          'migration',
        );
        if (additions.length > 0) {
          migrationCaptures.push(...additions.map((item) => ({
            ...item,
            confidence: 'low' as const,
            flags: [...(item.flags ?? []), 'account-ambiguous' as const],
          })));
          removableLegacyKeys.push(key);
        }
      }
      continue;
    }
    if (key.startsWith(LEGACY_WEEKLY_PREFIX)) {
      const suffix = key.slice(LEGACY_WEEKLY_PREFIX.length);
      const identitySignal = suffix === currentSuffix
        ? `profile-path-v1|${currentCredentialsPath}`
        : `legacy-profile-v1|${suffix}`;
      const additions = legacyWeeklyCaptures(
        context.globalState.get<unknown>(key),
        identitySignal,
      );
      if (additions.length > 0) {
        migrationCaptures.push(...additions);
        removableLegacyKeys.push(key);
      }
    }
  }

  if (!codexLegacyMigrationReady) {
    try {
      const codexSalt = context.globalState.get<string>('ccu.codex.machineSalt');
      const legacyPath = path.join(context.globalStorageUri.fsPath, 'codex-index-v1.json');
      const home = resolveCodexHome(settings.get<string>('codex.dataDirectory') ?? '', process.env, os.homedir());
      const manifest = codexSalt ? await scanCodexManifest(home, codexSalt) : null;
      const lease = manifest ? await acquireCodexIndexLease(legacyPath) : null;
      let index;
      try {
        index = manifest ? await readOwnedLegacyCodexIndex(legacyPath, manifest,
          resolveTimeZone(settings.get<string>('timezone'))) : null;
      } finally { await lease?.release(); }
      const legacyHistory = [
        ...(index?.quotaHistory ?? []),
        ...Object.values(index?.files ?? {}).flatMap((file) => file.quotaHistory ?? []),
      ];
      migrationCaptures.push(...codexQuotaCapturesFromWeeklyObservations(
        weeklyQuotaObservationsFromCodexHistory(legacyHistory),
        'migration',
      ));
      codexLegacyMigrationReady = true;
      // Set only after the P2 append below succeeds.
    } catch {
      // A corrupt/absent P1 cannot block activation or destroy its only copy.
    }
  }

  if (migrationCaptures.length > 0) {
    store = await repository.append(migrationCaptures);
  }
  for (const key of removableLegacyKeys) {
    await context.globalState.update(key, undefined);
  }
  if (
    codexLegacyMigrationReady &&
    !context.globalState.get<boolean>(QUOTA_P5_MIGRATION_KEY)
  ) {
    await context.globalState.update(QUOTA_P5_MIGRATION_KEY, true);
  }
  return { repository, store, salt };
}

// Full-version entries only: an installed patch must never inherit stale notes
// from an older major/minor release.
const WHATS_NEW: ReleaseAnnouncementCatalog<LocalizedReleaseAnnouncement> = {
  '2.3.0': {
    version: '2.3.0',
    body: () => I18n.t.releaseAnnouncement.v230,
  },
  '2.3.1': {
    version: '2.3.1',
    body: () => I18n.t.releaseAnnouncement.v231,
  },
  '2.3.2': {
    version: '2.3.2',
    body: () => I18n.t.releaseAnnouncement.v232,
  },
  '2.5.0': {
    version: '2.5.0',
    body: () => achievementCopyFor(I18n.getLocale()).upgradeOn,
  },
  '2.5.2': {
    version: '2.5.2',
    body: () => I18n.t.releaseAnnouncement.v252,
  },
  '2.6.0': {
    version: '2.6.0',
    summary: () => I18n.t.releaseAnnouncement.v260Summary,
    body: () => I18n.t.releaseAnnouncement.v260,
  },
  '2.6.1': {
    version: '2.6.1',
    summary: () => I18n.t.releaseAnnouncement.v261Summary,
    body: () => I18n.t.releaseAnnouncement.v261,
  },
  '2.6.2': {
    version: '2.6.2',
    summary: () => I18n.t.releaseAnnouncement.v262Summary,
    body: () => I18n.t.releaseAnnouncement.v262,
  },
};

const EMPTY_CODEX_ACHIEVEMENT_SIGNALS: CodexAchievementSignals = Object.freeze({
  modelCount: 0,
  efforts: [],
  familyRootCounts: Object.freeze({ astra: 0, sol: 0, luna: 0 }),
});

interface AchievementCalibrationRefresh {
  current(): boolean;
  /** Actual source/lifecycle authority, independent of the progress Cancel token. */
  sourceCurrent?(): boolean;
  accepted: boolean;
}

export class ClaudeCodeUsageExtension {
  private static readonly CODEX_BACKGROUND_WORK_STATE_KEY =
    'ccu.codex.backgroundWork.v1';
  // Reopen completed v1 background work once so existing indexes can acquire
  // the bounded historical output-hour proof required by achievements.
  private static readonly CODEX_BACKGROUND_MEASUREMENT_VERSION = 2;
  private static readonly CODEX_FIRST_BACKFILL_BLUR_DEADLINE_MS = 10_000;
  private statusBar: StatusBarManager;
  private webviewProvider: UsageWebviewProvider;
  private readonly companionView: CompanionViewProvider;
  private apiClient: ClaudeApiClient;
  private settings: SettingsStore;
  private refreshTimer: NodeJS.Timeout | undefined;
  private refreshTimerLease: ResourceLease | undefined;
  private fileWatcher: fs.FSWatcher | undefined;
  private fileWatcherLease: ResourceLease | undefined;
  private claudeWatcherRecovery = createWatcherRecoveryState();
  private codexWatchers: fs.FSWatcher[] = [];
  private readonly codexWatcherLeases = new Map<fs.FSWatcher, ResourceLease>();
  private codexWatcherRecovery = createWatcherRecoveryState();
  private credentialsWatcherRecovery = createWatcherRecoveryState();
  private readonly debounceTimerLeases = new Map<NodeJS.Timeout, ResourceLease>();
  private readonly codexWatchDebounce = this.createOwnedRefreshDebounce('codex');
  private codexWatchedHome: string | null = null;
  private readonly watchDebounce = this.createOwnedRefreshDebounce('claude');
  private readonly refreshGate = new RefreshSingleFlight();
  private claudeRefreshDrain: Promise<void> | null = null;
  private readonly achievementCalibration = new AchievementCalibrationSingleFlight();
  private achievementCalibrationPending: Promise<void> | undefined;
  private achievementCalibrationGeneration = 0;
  private providerUiSyncFailureReported = false;
  private claudeFailureDiagnosticBudget: ClaudeFailureDiagnosticBudget | undefined;
  private claudeRefreshRecovery: ClaudeRefreshRecovery | undefined;
  private readonly codexRefreshGate = new RefreshSingleFlight();
  private codexRefreshDrain: Promise<void> | null = null;
  private codexRefreshSuspensionDepth = 0;
  private readonly windowActivity =
    new WindowActivityGate(vscode.window.state.focused);
  private watcherEventsSinceRefresh = 0;
  private coalescedTriggersSinceRefresh = 0;
  private credentialsWatcherMissingFilenameEventsSinceRefresh = 0;
  private codexWatcherEventsSinceRefresh = 0;
  private codexCoalescedTriggersSinceRefresh = 0;
  private codexWatchDebouncePending = false;
  private watchedDir: string | null = null;
  // Watches ~/.claude/.credentials.json so an account switch is reflected
  // promptly instead of after a full quota TTL (#45).
  private credsWatcher: fs.FSWatcher | undefined;
  private credsWatcherLease: ResourceLease | undefined;
  private credsDebounceTimer: NodeJS.Timeout | undefined;
  private credsDebounceTimerLease: ResourceLease | undefined;
  private lastCredentialsStatSignature: string | undefined;
  private cache: {
    records: any[];
    contentAnalysis: ContentAnalysis | null;
    claudeIndex: ClaudeUsageIndex;
    manifest: UsageManifest | null;
    lastUpdate: Date;
    dataDirectory: string | null;
    usageLimits: ClaudeApiUsageResponse | null;
    usageLimitsLastUpdate: Date;
    usageLimitsBackoffUntil: Date;
    usageLimitsFailStreak: number;
    // Shown from another window's success: display only, never pace input.
    usageLimitsShared: boolean;
  } = {
    records: [],
    contentAnalysis: null,
    claudeIndex: createClaudeUsageIndex(),
    manifest: null,
    lastUpdate: new Date(0),
    dataDirectory: null,
    usageLimits: null,
    usageLimitsLastUpdate: new Date(0),
    usageLimitsBackoffUntil: new Date(0),
    usageLimitsFailStreak: 0,
    usageLimitsShared: false
  };

  private outputChannel: vscode.OutputChannel;
  // Epoch ms of the last observed .jsonl change. It only tunes quota-cache TTL;
  // local polling always follows the configured refreshInterval.
  private lastActivityAt: number = 0;
  // Generation token for the self-rescheduling refresh timer. Bumped each time
  // startAutoRefresh runs so any older timer chain (e.g. left mid-flight by a
  // config change) stops instead of running concurrently with the new one.
  private refreshGen: number = 0;
  // One-shot cold-start retry for the quota fetch: when a window opens on a
  // flaky network and the very first /usage fetch fails, try once more shortly
  // after so the indicator appears without waiting for the next regular tick.
  private quotaColdRetryDone: boolean = false;
  private quotaColdRetryTimer: NodeJS.Timeout | undefined;
  private quotaColdRetryTimerLease: ResourceLease | undefined;
  private claudeProfileGeneration: number = 0;
  private antigravityViewCache?: {
    view: AntigravityUsageView;
    snapshot: AntigravityProviderSnapshot;
    timeZone: string;
    pricingRevision: number;
    day: string;
  };
  private claudeAchievementSteadyKey?: {
    index: ClaudeUsageIndex;
    records: ClaudeUsageRecord[];
    timeZone: string;
    day: string;
    calibrationGen: number;
    indexGen: number;
    source: string | undefined;
    pricingBackend: string;
  };
  private claudeFiveHourSamples: ClaudeFiveHourSample[] = [];
  private quotaObservationGeneration: number = 0;
  private clearingQuotaHistory: boolean = false;
  private claudeWeeklyQuotaHistory: WeeklyQuotaObservation[] = [];
  private readonly quotaObservationRepository: QuotaObservationRepository;
  private quotaObservationStore!: QuotaObservationStoreV2;
  private quotaObservationVersion = 0;
  private quotaObservationRevisionCache = '0:0';
  private readonly quotaFingerprintSalt: string;
  private activeClaudeQuotaFingerprint: string | undefined;
  private readonly claudeQuotaPaceSource = new ClaudeQuotaPaceSource();
  private readonly antigravityQuotaFetcher = new AntigravityQuotaFetcherService();
  private activePricingBackend: ExtensionConfig['pricingBackend'] = 'anthropic';
  private codexProvider: CodexProvider;
  private readonly codexSalt: string;
  private codexView: CodexUsageView | null = null;
  private codexAchievementSignals: CodexAchievementSignals = EMPTY_CODEX_ACHIEVEMENT_SIGNALS;
  private codexAchievementRevision?: string;
  private codexAchievementMoneyRevision?: string;
  private codexInsights: CodexScopedInsights = emptyCodexScopedInsights();
  private codexAvailable = false;
  private codexHasData = false;
  private codexRefreshing = false;
  private codexCompressionRuntimeWarned = false;
  private codexProgress: CodexIndexProgress | null = null;
  private codexProgressLastRenderedAt = 0;
  /** In-memory source ownership only; never written as a raw path. */
  private codexSnapshotHome?: string;
  private codexSkipPersistedHydration = false;
  private claudeSalt?: string;
  private claudeIndexClient?: ClaudeIndexClient;
  private multiWindowCoordinator?: MultiWindowCoordinator;
  private claudeIndexSaveChain: Promise<void> = Promise.resolve();
  private claudeIndexLastSaveAt?: number;
  private pendingClaudeIndexSave?: {
    path: string;
    salt: string;
    fingerprint: string | undefined;
    current: () => boolean;
    upsertedPaths: Set<string>;
    removedPaths: Set<string>;
    needsFullSave: boolean;
  };
  private watchedChangedPaths?: Set<string>;
  private watchedNeedsFullScan = false;
  private claudeIndexSaveTimer?: NodeJS.Timeout;
  private claudeIndexFlush?: Promise<void>;
  private claudeForceNextReload = false;
  private claudeDashboardHydrated = false;
  private nativeTimeline?: TimelineFeature;
  // The accepted view owns its snapshot. A timeline may borrow it without
  // extending its lifetime or adopting an unaccepted provider refresh.
  private codexPublication?: WeakRef<CodexProviderSnapshot>;
  private projectClaudeReady = false;
  private claudeRenderSnapshot?: ReturnType<typeof claudeUsageDashboardSnapshot>;
  private claudeUsageSource?: string;
  private codexDashboardHydrated = false;
  private codexStartupPending = false;
  private antigravityStartupPending = false;
  private providerRefreshStates: Record<UsageProvider, ProviderRefreshState> = {
    claude: { failed: false },
    codex: { failed: false },
    antigravity: { failed: false },
  };
  private deliveredRefreshStates: Partial<Record<UsageProvider, ProviderRefreshState>> = {};
  private antigravityProvider?: AntigravityProvider;
  private annualAntigravityHome?: string;
  private readonly antigravitySalt: string;
  private antigravitySnapshot: AntigravityProviderSnapshot | null = null;
  private antigravitySnapshotVerified = false;
  private antigravityDashboardHydrated = false;
  private antigravityView: AntigravityUsageView | null = null;
  private antigravityAvailable = false;
  private antigravityHasData = false;
  private antigravityRefreshing = false;
  private antigravityProgress: AntigravityIndexProgress | null = null;
  private antigravityRefreshSuspensionDepth = 0;
  private antigravityWatchers: fs.FSWatcher[] = [];
  private readonly antigravityWatcherLeases = new Map<fs.FSWatcher, ResourceLease>();
  private antigravityWatcherRecovery = createWatcherRecoveryState();
  private antigravityWatcherGeneration = 0;
  private readonly antigravityWatchDebounce = this.createOwnedRefreshDebounce('antigravity');
  private antigravityWatchedRootsKey: string | null = null;
  private readonly activeAntigravityRefreshes = new Set<Promise<void>>();
  private antigravityRefreshInFlight: Promise<void> | null = null;
  private activePricingRevision?: number;
  private codexCheckpointHydration: Promise<void> | null = null;
  private codexCheckpointHydrationLastAttemptAt = 0;
  private codexBackgroundState: BackgroundWorkState;
  private readonly resourceOwnership = new ResourceOwnershipRegistry();
  private codexBackfillLease: ResourceLease | undefined;
  private codexWorkerLease: ResourceLease | undefined;
  private codexFirstBackfillActive = false;
  private codexFirstBackfillBlurTimer: NodeJS.Timeout | undefined;
  private codexFirstBackfillBlurTimerLease: ResourceLease | undefined;
  private codexWorkerCancellationRequested = false;
  private readonly activeAdviceNetworks = new Map<
    AbortController,
    ActiveNetworkOperation & { surface: 'advice' | 'optimizer' }
  >();
  private readonly activeQuotaNetworks = new Map<AbortController, ActiveNetworkOperation>();
  private readonly codexProviderRetirements = new Set<Promise<void>>();
  private codexProviderRetirementFailure: unknown = null;
  private readonly activeCodexRefreshes = new Set<Promise<void>>();
  private readonly pendingResourceStops = new Set<Promise<void>>();
  private resourceStopFailure: unknown = null;
  private codexBackgroundStateWrite: Promise<void> = Promise.resolve();
  private initializationWrites: Promise<void> = Promise.resolve();
  private initializationWriteFailure: unknown = null;
  private readonly firedBudgetQuotaAlerts = new Set<string>();
  private pendingReleaseAnnouncementVersion?: string;
  private localDataActionWrite: Promise<void> = Promise.resolve();
  private pendingClientResetReplay: Promise<void> = Promise.resolve();
  private pendingClientResetRevision = 0;
  private clearingAllLocalData = false;
  private localDataClearedRequiresReload = false;
  private readonly localDataQuotaScopes = new Map<
    string,
    {
      scope: ResolvedQuotaScope;
      label: string;
      createdAt: number;
      revision: string;
    }
  >();
  private configurationGeneration = 0;
  /** Source/pricing invalidation is separate from presentation settings. */
  private claudeIndexGeneration = 0;
  /** Pending discovery must not retire callbacks on the installed watcher. */
  private fileWatcherSetupGeneration = 0;
  private fileWatcherGeneration = 0;
  private codexWatcherGeneration = 0;
  private credentialsWatcherGeneration = 0;
  private disposed = false;
  private disposal: Promise<void> | null = null;

  constructor(
    private context: vscode.ExtensionContext,
    settings?: SettingsStore,
    quotaRuntime?: QuotaObservationRuntime,
  ) {
    console.log('Claude Code Usage Extension: Constructor called');
    this.outputChannel = vscode.window.createOutputChannel('Claude Code Usage');
    context.subscriptions.push(this.outputChannel);
    this.statusBar = new StatusBarManager();
    this.settings = settings ?? new SettingsStore(context);
    const backgroundRestore = restoreBackgroundWorkState(
      context.globalState.get<unknown>(
        ClaudeCodeUsageExtension.CODEX_BACKGROUND_WORK_STATE_KEY,
      ),
      {
        measurementVersion:
          ClaudeCodeUsageExtension.CODEX_BACKGROUND_MEASUREMENT_VERSION,
        reason: 'history-backfill',
        now: Date.now(),
      },
    );
    this.codexBackgroundState = backgroundRestore.state;
    if (this.codexBackgroundState.status === 'running') {
      this.codexBackgroundState = interruptBackgroundWork(
        this.codexBackgroundState,
        { now: Date.now() },
      );
    }
    if (
      backgroundRestore.disposition !== 'valid' ||
      backgroundRestore.state.status === 'running'
    ) {
      this.queueInitializationWrite(() => this.saveCodexBackgroundState());
    }
    this.webviewProvider = new UsageWebviewProvider(context, folder => pseudonymousIdentityKey(this.codexSalt, folder));
    this.webviewProvider.setAchievementWindowFocused(this.windowActivity.focused);
    const existingQuotaSalt = context.globalState.get<string>(
      'ccu.quota.fingerprintSalt.v1',
    );
    this.quotaFingerprintSalt = quotaRuntime?.salt ??
      existingQuotaSalt ?? randomBytes(32).toString('hex');
    if (!existingQuotaSalt && !quotaRuntime) {
      this.queueInitializationWrite(() => context.globalState.update(
        'ccu.quota.fingerprintSalt.v1',
        this.quotaFingerprintSalt,
      ));
    }
    this.quotaObservationRepository = quotaRuntime?.repository ??
      new QuotaObservationRepository(
        path.join(context.globalStorageUri.fsPath, QUOTA_OBSERVATION_FILE),
        this.quotaFingerprintSalt,
      );
    this.setQuotaObservationStore(
      quotaRuntime?.store ?? createEmptyQuotaObservationStore(),
    );
    this.apiClient = new ClaudeApiClient(
      this.outputChannel,
      this.settings.get<string>('dataDirectory'),
      this.quotaFingerprintSalt,
    );
    this.activeClaudeQuotaFingerprint = fingerprintForStableIdentity(
      this.quotaFingerprintSalt,
      'claude',
      this.claudeProfileContinuitySignal(),
    );
    const existingCodexSalt = context.globalState.get<string>('ccu.codex.machineSalt');
    this.codexSalt = existingCodexSalt ?? randomBytes(32).toString('hex');
    if (!existingCodexSalt) {
      this.queueInitializationWrite(() =>
        context.globalState.update('ccu.codex.machineSalt', this.codexSalt),
      );
    }
    this.codexProvider = this.createCodexProvider(this.getConfiguration());
    const existingAgSalt = context.globalState.get<string>('ccu.antigravity.machineSalt');
    this.antigravitySalt = existingAgSalt ?? randomBytes(32).toString('hex');
    if (!existingAgSalt) {
      this.queueInitializationWrite(() =>
        context.globalState.update('ccu.antigravity.machineSalt', this.antigravitySalt),
      );
    }
    this.antigravityProvider = this.createAntigravityProvider(this.getConfiguration());
    const existingClaudeSalt = context.globalState.get<string>('ccu.claude.machineSalt');
    this.claudeSalt = existingClaudeSalt ?? randomBytes(32).toString('hex');
    if (!existingClaudeSalt) {
      this.queueInitializationWrite(() =>
        context.globalState.update('ccu.claude.machineSalt', this.claudeSalt),
      );
    }
    if (context.globalStorageUri?.fsPath) {
      this.claudeIndexClient = new ClaudeIndexClient();
    }
    // Migrate any pre-2.1 settings.json values for the keys that have moved out
    // of the VS Code Settings UI into the dashboard-managed store. Runs once.
    this.queueInitializationWrite(() => this.settings.migrateOnce());
    // V2.2: convert the old pauseDashboardRefresh to the positive
    // dashboardAutoRefresh (inverted). Runs once.
    this.queueInitializationWrite(() => this.settings.migrateDashboardAutoRefresh());
    // Rename showOpusWeekly -> showScopedWeekly (the API stopped naming Opus).
    // Runs once.
    this.queueInitializationWrite(() => this.settings.migrateScopedWeekly());
    // Collapse the early 2.3.2 free-form currency/rate pair into one preset.
    this.queueInitializationWrite(() => this.settings.migrateCurrencyPreset());
    // Usage Optimizer (Phase 9c): the webview posts a draft prompt; we run it
    // through the same model backend as the advice feature and post back a
    // tightened prompt + a settings recommendation. Consent gate lives here.
    this.webviewProvider.onPrepareOptimizerInvocation = (
      draft,
      options,
      sourceRevision,
      consentGeneration,
    ) => this.prepareOptimizerRequest(
      draft,
      options,
      sourceRevision,
      consentGeneration,
    );
    this.webviewProvider.onSendOptimizerInvocation = (
      prepared,
      expectedSourceRevision,
      expectedConsentGeneration,
    ) => {
      const config = this.getConfiguration(true);
      return this.runAdviceNetwork((signal) =>
        requestPreparedOptimizer(prepared, {
          apiKey: config.adviceApiKey,
          expectedSourceRevision,
          expectedConsentGeneration,
          signal,
        }),
        'optimizer',
      );
    };
    this.webviewProvider.onAiSurfaceClosed = () => {
      void this.cancelAdviceNetworks('cancelled');
    };
    this.webviewProvider.onAdviceDataCleared = () =>
      this.cancelAdviceNetworks('cancelled');
    this.webviewProvider.onAdviceConsentWithdrawn = () =>
      this.cancelAdviceNetworks('cancelled', 'advice');
    this.webviewProvider.onPrepareAdviceInvocation = (
      snapshot,
      sourceRevision,
      consentGeneration,
    ) => {
      const config = this.getConfiguration();
      return prepareStructuredAdviceInvocation(snapshot.prepared, {
        apiFormat: config.adviceApiFormat,
        apiUrl: config.adviceApiUrl,
        model: config.adviceModel,
        reasoningEffort: config.adviceReasoningEffort,
        sourceRevision,
        consentGeneration,
        createdAtEpochMs: Date.now(),
      });
    };
    this.webviewProvider.onSendAdviceInvocation = (
      prepared,
      references,
      expectedSourceRevision,
      expectedConsentGeneration,
    ) => {
      const config = this.getConfiguration(true);
      return this.runAdviceNetwork((signal) =>
        requestStructuredAdvice(prepared, references, {
          apiKey: config.adviceApiKey,
          expectedSourceRevision,
          expectedConsentGeneration,
          signal,
        }),
      );
    };
    // Share the settings store with the dashboard's ⚙ Settings panel, and have
    // it tell us when the user changes a setting there so we re-apply config
    // (globalState changes don't fire onDidChangeConfiguration).
    this.webviewProvider.settings = this.settings;
    this.webviewProvider.onSettingsChanged = (key) => this.onSettingsChangedFromPanel(key);
    this.webviewProvider.onRequestLocalDataInventory = (client) =>
      this.buildLocalDataInventory(client);
    this.webviewProvider.onRunLocalDataAction = (action, quotaScopeToken) =>
      this.runLocalDataActionInteractive(action, quotaScopeToken);
    this.webviewProvider.onExportClaudeHeatmap = () => this.exportHeatmap();
    this.webviewProvider.onPublishClaudeHeatmap = () => this.publishHeatmapToGitHub();
    this.webviewProvider.onLocalDataClientReady = () => {
      void this.replayPendingClientReset();
    };

    this.companionView = new CompanionViewProvider(context.extensionUri, () => this.getCompanionSnapshot(), {
      switchProvider: (provider) => this.switchStatusBarProvider(provider),
      openDashboard: () => this.webviewProvider.show(),
      openSettings: () => this.webviewProvider.show('settings'),
      refresh: () => this.refreshData(true, 'manual'),
      refreshQuotas: () => this.refreshAllQuotas(),
    });
    if (typeof vscode.window.registerWebviewViewProvider === 'function') {
      this.context.subscriptions.push(
        vscode.window.registerWebviewViewProvider(CompanionViewProvider.viewType, this.companionView),
      );
    }

    this.setupCommands();
    this.loadConfiguration();
    this.refreshQuotaObservationViews();
    if (this.windowActivity.focused) {
      this.startAutoRefresh();
      const startupGeneration = this.configurationGeneration;
      void this.refreshData(false, 'startup').then(() => {
        if (
          this.disposed ||
          startupGeneration !== this.configurationGeneration
        ) {
          return;
        }
        void this.startFileWatching();
        this.startCodexWatching();
        this.startAntigravityWatching();
      });
      this.startCredentialsWatching();
    }
    this.startWindowFocusRefresh();
    this.maybeAnnounceWhatsNew();
    console.log('Claude Code Usage Extension: Initialization complete');
  }

  private queueInitializationWrite(
    operation: () => PromiseLike<void>,
  ): void {
    const run = this.initializationWrites
      .catch(() => undefined)
      .then(async () => {
        if (this.disposed || this.localDataClearedRequiresReload) return;
        await operation();
      });
    this.initializationWrites = run.catch((error) => {
      this.initializationWriteFailure ??= error;
    });
  }

  private async drainInitializationWritesForClear(): Promise<void> {
    await this.initializationWrites;
    // An initialization failure is non-fatal for normal activation, but a
    // destructive clear cannot claim a verified postcondition while an owned
    // initialization write failed or remains unknown.
    if (this.initializationWriteFailure !== null) {
      throw new Error('initialization-write-barrier-failed');
    }
  }

  /** After an upgrade, show a single "what's new" notification pointing at the
   * dashboard — so users discover new features (including opt-in, default-off
   * ones they'd never find otherwise). Shown once per version; skipped on a
   * fresh install (no nagging new users). */
  private maybeAnnounceWhatsNew(): void {
    const current = (this.context.extension?.packageJSON?.version as string) || '';
    const last = this.context.globalState.get<string>('ccu.lastSeenVersion');
    if (!current || this.pendingReleaseAnnouncementVersion === current) {
      return;
    }
    this.pendingReleaseAnnouncementVersion = current;
    const announcement = announcementForUpgrade(
      current,
      last,
      this.getConfiguration().releaseAnnouncements,
      WHATS_NEW,
    );
    this.queueInitializationWrite(async () => {
      await this.context.globalState.update('ccu.lastSeenVersion', current);
      // Persist first: a failed store must not turn reload into repeated toasts.
      if (!this.disposed && !this.clearingAllLocalData && !this.localDataClearedRequiresReload && announcement) {
        this.showWhatsNew(announcement.version);
      }
    });
  }

  /** Show the what's-new toast for one exact release, if it is catalogued. */
  private showWhatsNew(version: string): void {
    const announcement = WHATS_NEW[version];
    if (!announcement) {
      return;
    }
    if (version === '2.5.0' && this.getConfiguration().enableAchievements !== false) {
      const copy = achievementCopyFor(I18n.getLocale());
      void Promise.resolve(vscode.window.showInformationMessage(
        `Claude Code Usage ${version}: ${copy.upgradeOn}`, copy.openAchievements, copy.disableAchievements,
      )).then((pick) => {
        if (this.disposed || this.clearingAllLocalData || this.localDataClearedRequiresReload) return;
        if (pick === copy.openAchievements && this.getConfiguration().enableAchievements !== false) {
          this.webviewProvider.show('achievements');
        } else if (pick === copy.disableAchievements) {
          // The clear-all barrier owns this write too; a delayed click cannot
          // resurrect settings after local data was cleared.
          this.queueInitializationWrite(async () => {
            if (this.clearingAllLocalData) return;
            try {
              await this.settings.set('enableAchievements', false);
              if (!this.disposed && !this.localDataClearedRequiresReload) {
                this.onSettingsChangedFromPanel('enableAchievements');
              }
            } catch {
              if (!this.disposed && !this.localDataClearedRequiresReload) {
                void vscode.window.showErrorMessage(copy.disableFailed);
              }
            }
          });
        }
      }).catch(() => undefined);
      return;
    }
    if (announcement.summary) {
      const viewDetails = I18n.t.releaseAnnouncement.viewDetails;
      const openDashboard = I18n.t.dashboardNavigation.alertOpenDashboard;
      const openAnnual = version === '2.6.2' ? I18n.annualReview.title : undefined;
      const summary = announcement.summary();
      const toastActions = openAnnual
        ? [openAnnual, viewDetails, openDashboard]
        : [viewDetails, openDashboard];
      const modalActions = openAnnual
        ? [openAnnual, openDashboard]
        : [openDashboard];
      void Promise.resolve(
        vscode.window.showInformationMessage(
          `Claude Code Usage ${version}: ${summary}`,
          ...toastActions,
        ),
      ).then((pick) => {
        if (this.disposed || this.clearingAllLocalData || this.localDataClearedRequiresReload) return;
        if (openAnnual && pick === openAnnual) {
          void vscode.commands.executeCommand('claudeCodeUsage.annualReview');
        } else if (pick === openDashboard) {
          void vscode.commands.executeCommand('claudeCodeUsage.showDetails');
        } else if (pick === viewDetails) {
          const modalTitle = formatReleaseAnnouncementModalTitle(
            I18n.t.releaseAnnouncement.modalTitle,
            version,
          );
          const detail = formatReleaseAnnouncementDetail(announcement.body());
          void Promise.resolve(
            vscode.window.showInformationMessage(
              modalTitle,
              { modal: true, detail },
              ...modalActions,
            ),
          ).then((modalPick) => {
            if (this.disposed || this.clearingAllLocalData || this.localDataClearedRequiresReload) return;
            if (openAnnual && modalPick === openAnnual) {
              void vscode.commands.executeCommand('claudeCodeUsage.annualReview');
            } else if (modalPick === openDashboard) {
              void vscode.commands.executeCommand('claudeCodeUsage.showDetails');
            }
          }).catch(() => undefined);
        }
      }).catch(() => undefined);
      return;
    }
    const open = I18n.t.popup.title; // "Show details" entry point label
    const body = version === '2.5.0' ? achievementCopyFor(I18n.getLocale()).upgradeOff : announcement.body();
    void Promise.resolve(
      vscode.window.showInformationMessage(`Claude Code Usage ${version}: ${body}`, open),
    ).then((pick) => {
      if (this.disposed || this.clearingAllLocalData || this.localDataClearedRequiresReload) return;
      if (pick === open) {
        void vscode.commands.executeCommand('claudeCodeUsage.showDetails');
      }
    }).catch(() => undefined);
  }

  /** Force-show the newest what's-new entry, ignoring the once-per-version
   * guard — for re-reading the announcement or testing it during development
   * (a fresh F5 install otherwise just sets the baseline and shows nothing). */
  private previewWhatsNew(): void {
    const latest = latestAnnouncementVersion(WHATS_NEW);
    if (latest) {
      this.showWhatsNew(latest);
    } else {
      void vscode.window.showInformationMessage('No what’s-new entry yet.');
    }
  }

  // Commands read the publication accepted by this window. A provider can already
  // have a newer, in-flight result when a user opens a project or exports a recap.
  private publishedProjectIndexes(config: ExtensionConfig) {
    const states = this.providerRefreshStates;
    return {
      claude: this.projectClaudeReady && !states.claude.failed && this.cache.dataDirectory &&
        this.claudeUsageSource === this.claudeUsageSourceKey(config.dataDirectory)
        ? this.cache.claudeIndex : undefined,
      codex: config.codexEnabled && !states.codex.failed && !this.codexRefreshSuspensionDepth &&
        this.codexSnapshotHome === this.codexHome(config) && !this.codexSkipPersistedHydration
        ? this.codexPublication?.deref() : undefined,
      antigravity: config.antigravityEnabled !== false && config.antigravityInferProjects !== false &&
        !config.antigravityDataDirectory?.trim() && !states.antigravity.failed && !this.antigravityRefreshSuspensionDepth &&
        this.antigravitySnapshotVerified ? this.antigravitySnapshot ?? undefined : undefined,
    };
  }

  private toggleNativeTimeline(): boolean {
    if (this.disposed || this.clearingAllLocalData || this.localDataClearedRequiresReload) return false;
    this.nativeTimeline ??= new TimelineFeature(vscode, () => {
      const config = this.getConfiguration();
      const timeZone = resolveTimeZone(config.timezone);
      const { claude, codex, antigravity } = this.publishedProjectIndexes(config);
      const records = claude?.visibleRecords;
      return {
        timeZone, asOfDay: dayKeyInZone(new Date(), timeZone),
        claude: records ? { [Symbol.iterator]: () => records.values() } : undefined,
        codex: codex ? { salt: this.codexSalt, snapshot: codex } : undefined,
        antigravity: antigravity ? { salt: this.antigravitySalt, snapshot: antigravity } : undefined,
      };
    });
    return this.nativeTimeline.toggle();
  }

  private readonly releaseRecap = new ReleaseRecapCommand(vscode, () => {
    if (this.disposed || this.clearingAllLocalData || this.localDataClearedRequiresReload) return;
    return {
      generation: this.configurationGeneration,
      indexes: this.publishedProjectIndexes(this.getConfiguration()),
    };
  });

  private setupCommands(): void {
    const commands = [
      vscode.commands.registerCommand('claudeCodeUsage.toggleNativeTimeline', () => this.toggleNativeTimeline()),
      vscode.commands.registerCommand('claudeCodeUsage.recalibrateAchievements', () =>
        this.recalibrateAchievements()),
      vscode.commands.registerCommand('claudeCodeUsage.refresh', () => {
        // Manual refresh always updates the dashboard even when
        // dashboardAutoRefresh is off.
        void this.refreshData(true, 'manual');
      }),
      vscode.commands.registerCommand('claudeCodeUsage.showProjectHistory', () =>
        this.webviewProvider.showProjectHistory()),
      vscode.commands.registerCommand('claudeCodeUsage.showDetails', (provider?: unknown) => {
        if (provider === 'claude' || provider === 'codex' || provider === 'antigravity') {
          this.webviewProvider.show('overview', provider);
        } else {
          this.webviewProvider.show();
        }
      }),
      vscode.commands.registerCommand('claudeCodeUsage.openSettings', () => {
        this.webviewProvider.show('settings');
      }),
      vscode.commands.registerCommand('claudeCodeUsage.refreshPricing', () => {
        this.refreshPricing();
      }),
      vscode.commands.registerCommand('claudeCodeUsage.switchStatusBarProvider', (provider?: unknown) =>
        this.switchStatusBarProvider(provider)),
      vscode.commands.registerCommand('claudeCodeUsage.refreshAllQuotas', () =>
        this.refreshAllQuotas()),
      vscode.commands.registerCommand('claudeCodeUsage.openDashboardSettings', () =>
        this.webviewProvider.show('settings')),
      vscode.commands.registerCommand('claudeCodeUsage.refreshQuota', () => {
        void this.refreshClaudeQuotaManually();
      }),
      vscode.commands.registerCommand('claudeCodeUsage.getAdvice', () => {
        this.getAdvice();
      }),
      vscode.commands.registerCommand('claudeCodeUsage.showLogs', () => {
        this.outputChannel.show();
      }),
      vscode.commands.registerCommand('claudeCodeUsage.exportHeatmap', () => {
        this.webviewProvider.showSharingWorkspace('claudeHeatmap');
      }),
      vscode.commands.registerCommand('claudeCodeUsage.publishHeatmapToGitHub', () => {
        this.webviewProvider.showSharingWorkspace('claudeHeatmap');
      }),
      vscode.commands.registerCommand('claudeCodeUsage.exportShareCard', () => {
        this.webviewProvider.showSharingWorkspace('claudeShareCard');
      }),
      vscode.commands.registerCommand('claudeCodeUsage.releaseRecap', () => this.releaseRecap.open()),
      vscode.commands.registerCommand('claudeCodeUsage.annualReview', () => {
        this.webviewProvider.showAnnualReview();
      }),
      vscode.commands.registerCommand('claudeCodeUsage.exportUsageData', () => {
        void this.exportUsageDataCommand();
      }),
      vscode.commands.registerCommand('claudeCodeUsage.previewWhatsNew', () => {
        this.previewWhatsNew();
      }),
      vscode.commands.registerCommand('claudeCodeUsage.manageLocalData', async () => {
        const copy = localDataUiCopy(I18n.getLocale());
        const picked = await vscode.window.showQuickPick<
          vscode.QuickPickItem & { action: LocalDataAction }
        >([
          { label: copy.rebuildClaudeIndex, action: 'rebuild-claude-index' },
          { label: copy.rebuildIndex, action: 'rebuild-codex-index' },
          { label: copy.rebuildAntigravityIndex, action: 'rebuild-antigravity-index' },
          { label: copy.clearQuota, action: 'clear-quota-history' },
          { label: copy.clearAdvice, action: 'clear-advice-data' },
          { label: copy.resetUi, action: 'reset-ui-state' },
          { label: copy.resetSharing, action: 'reset-sharing-preferences' },
          { label: copy.clearByok, action: 'clear-byok-secret' },
          { label: copy.clearAll, action: 'clear-all-derived-data' },
        ], {
          title: copy.title,
          placeHolder: copy.intro,
        });
        if (!picked) return;
        if (picked.action === 'clear-quota-history') {
          await this.clearQuotaHistoryFromCommandPalette();
          return;
        }
        await this.runLocalDataActionInteractive(picked.action);
      }),
      vscode.commands.registerCommand('claudeCodeUsage.rebuildClaudeIndex', () => {
        void this.runLocalDataActionInteractive('rebuild-claude-index');
      }),
      vscode.commands.registerCommand('claudeCodeUsage.rebuildCodexIndex', () => {
        void this.runLocalDataActionInteractive('rebuild-codex-index');
      }),
      vscode.commands.registerCommand('claudeCodeUsage.rebuildAntigravityIndex', () => {
        void this.runLocalDataActionInteractive('rebuild-antigravity-index');
      }),
      vscode.commands.registerCommand('claudeCodeUsage.clearQuotaHistory', () => {
        void this.clearQuotaHistoryFromCommandPalette();
      }),
      vscode.commands.registerCommand('claudeCodeUsage.clearAdviceData', () => {
        void this.runLocalDataActionInteractive('clear-advice-data');
      }),
      vscode.commands.registerCommand('claudeCodeUsage.resetUiState', () => {
        this.webviewProvider.show('settings');
        void this.runLocalDataActionInteractive('reset-ui-state');
      }),
      vscode.commands.registerCommand('claudeCodeUsage.resetSharingPreferences', () => {
        this.webviewProvider.show('settings');
        void this.runLocalDataActionInteractive('reset-sharing-preferences');
      }),
      vscode.commands.registerCommand('claudeCodeUsage.clearByokSecret', () => {
        void this.runLocalDataActionInteractive('clear-byok-secret');
      }),
      vscode.commands.registerCommand('claudeCodeUsage.clearAllDerivedData', () => {
        this.webviewProvider.show('settings');
        void this.runLocalDataActionInteractive('clear-all-derived-data');
      })
    ];

    commands.forEach(command => this.context.subscriptions.push(command));
  }

  private async switchStatusBarProvider(requested?: unknown): Promise<void> {
    if (this.disposed || this.clearingAllLocalData || this.localDataClearedRequiresReload) return;
    const config = this.getConfiguration();
    const providers = enabledNativeProviders(config);
    const selected = requested === undefined
      ? providers[(providers.indexOf(this.currentStatusBarProvider(config)) + 1) % providers.length]
      : providers.find((provider) => provider === requested);
    if (!selected || selected === config.statusBarProvider) return;

    await this.settings.set('statusBarProvider', selected);
    this.onSettingsChangedFromPanel('statusBarProvider');
  }

  private async refreshAllQuotas(): Promise<void> {
    if (this.disposed || this.clearingAllLocalData || this.localDataClearedRequiresReload) return;
    const config = this.getConfiguration();
    const refreshes: Promise<void>[] = [];
    if (config.usageLimitTracking) refreshes.push(this.refreshClaudeQuotaManually());
    // Codex quota is last observed in local logs. The ordinary local refresh is
    // its synchronization path and needs no credential or remote request.
    if (config.codexEnabled) refreshes.push(this.refreshCodexData('manual'));
    if (config.antigravityEnabled !== false && config.antigravityQuotaEnabled === true) {
      refreshes.push(this.refreshAntigravityData('manual'));
    }
    await Promise.all(refreshes);
  }

  /** One owner holds progress and quiet mode across duplicate command invocations. */
  private recalibrateAchievements(): Promise<void> {
    if (this.achievementCalibrationPending) return this.achievementCalibrationPending;
    const webview = this.webviewProvider;
    const pending = Promise.resolve().then(async () => {
      let result: AchievementCalibrationResult = 'failed';
      try {
        if (this.getConfiguration().enableAchievements === false) {
          result = 'disabled';
          void vscode.window.showInformationMessage(achievementRecordStatusCopyFor(I18n.getLocale()).disabled);
          return;
        }
        result = await vscode.window.withProgress({
          location: vscode.ProgressLocation.Notification,
          title: I18n.achievementManagement.recalibrating,
          cancellable: true,
        }, async (_progress, token) => {
          if (this.getConfiguration().enableAchievements === false) return 'disabled' as const;
          if (token.isCancellationRequested || this.disposed || this.clearingAllLocalData ||
              this.localDataClearedRequiresReload) return 'cancelled' as const;
          webview.setAchievementCalibrationState(true);
          return this.achievementCalibration.run({
            enabled: () => this.getConfiguration().enableAchievements !== false,
            cancelled: () => token.isCancellationRequested || this.disposed ||
              this.clearingAllLocalData || this.localDataClearedRequiresReload,
            generation: () => `${this.configurationGeneration}:${this.achievementCalibrationGeneration}`,
            refreshLocal: current => this.refreshLocalForAchievementCalibration(current),
            // Preserve completed/partial results; a late cancellation cannot
            // erase work already saved, and completion need not add new awards.
            recalibrate: (current): Promise<AchievementCalibrationCommitResult> => webview.recalibrateAchievementsFromCurrentData(current),
          });
        });
        if (result === 'recalibrated') {
          void vscode.window.showInformationMessage(I18n.achievementManagement.recalibrated);
        } else if (result === 'partial') {
          void vscode.window.showWarningMessage(I18n.achievementManagement.recalibratedPartial);
        } else if (result === 'failed') {
          void vscode.window.showErrorMessage(I18n.achievementManagement.recalibrationFailed);
        }
      } catch {
        void vscode.window.showErrorMessage(I18n.achievementManagement.recalibrationFailed);
      } finally {
        // The panel may optimistically mark its button busy before dispatch.
        // Even a disabled/cancelled preflight must acknowledge completion.
        webview.setAchievementCalibrationState(false, result === 'failed');
      }
    }).finally(() => {
      if (this.achievementCalibrationPending === pending) this.achievementCalibrationPending = undefined;
    });
    this.achievementCalibrationPending = pending;
    return pending;
  }

  private async refreshLocalForAchievementCalibration(current: () => boolean): Promise<void> {
    // Wait for already-owned production work, never coalesce a local-only
    // request into an ordinary request (which may legitimately fetch quota).
    // A permanently busy source fails explicitly instead of adding a retry loop.
    for (let attempt = 0; attempt < 4; attempt++) {
      if (!current()) return;
      const drains = [this.claudeRefreshDrain, this.codexRefreshDrain, this.antigravityRefreshInFlight].filter(
        (value): value is Promise<void> => !!value);
      if (!drains.length) break;
      await Promise.all(drains);
    }
    if (!current()) return;
    if (this.claudeRefreshDrain || this.codexRefreshDrain || this.codexRefreshSuspensionDepth > 0 ||
        this.antigravityRefreshInFlight || this.antigravityRefreshSuspensionDepth > 0) {
      throw new Error('achievement-calibration:refresh-busy');
    }
    const config = this.getConfiguration(), provider = this.codexProvider;
    const antigravity = this.antigravityProvider;
    const generation = this.configurationGeneration;
    const indexGeneration = this.claudeIndexGeneration;
    const achievementGeneration = this.achievementCalibrationGeneration;
    const sourceCurrent = () => !this.disposed && !this.clearingAllLocalData && !this.localDataClearedRequiresReload &&
      this.getConfiguration().enableAchievements !== false && achievementGeneration === this.achievementCalibrationGeneration &&
      generation === this.configurationGeneration && indexGeneration === this.claudeIndexGeneration &&
      provider === this.codexProvider && antigravity === this.antigravityProvider;
    const ownsSources = () => current() && sourceCurrent();
    const claudeDirectory = await ClaudeDataLoader.findClaudeDataDirectory(config.dataDirectory || undefined);
    if (!ownsSources()) throw new Error('achievement-calibration:source-retired');
    const codexAvailable = config.codexEnabled ? await provider.isAvailable() : false;
    if (!ownsSources()) throw new Error('achievement-calibration:source-retired');
    const antigravityEnabled = config.antigravityEnabled !== false;
    const antigravityAvailable = antigravityEnabled && antigravity && await antigravity.isAvailable();
    if (!ownsSources()) throw new Error('achievement-calibration:source-retired');
    // An absent, never-loaded provider is optional. A previously verified or
    // explicitly configured source disappearing is a real failure.
    if (antigravityEnabled && !antigravityAvailable && (this.antigravityView || config.antigravityDataDirectory)) {
      this.recordRefreshState('antigravity', true, 'manual');
      throw new Error('achievement-calibration:source-unavailable');
    }
    if ((!claudeDirectory && (this.cache.manifest !== null || !!config.dataDirectory)) ||
        (config.codexEnabled && !codexAvailable && (!!this.codexView || !!config.codexDataDirectory))) {
      throw new Error('achievement-calibration:source-unavailable');
    }
    if (!claudeDirectory && !codexAvailable && !antigravityAvailable) throw new Error('achievement-calibration:no-source');

    if (claudeDirectory) {
      // No await between admission and starting the owned local pass.
      if (this.claudeRefreshDrain) throw new Error('achievement-calibration:refresh-busy');
      const request = this.refreshGate.request(false, 'manual');
      if (!request) throw new Error('achievement-calibration:refresh-busy');
      const calibration = { current: ownsSources, sourceCurrent, accepted: false };
      await this.startClaudeRefresh({ ...request, localOnly: true, calibration });
      if (!ownsSources()) throw new Error('achievement-calibration:source-retired');
      if (!calibration.accepted || this.providerRefreshStates.claude.failed) {
        throw new Error('achievement-calibration:claude-refresh-failed');
      }
    }
    if (codexAvailable) {
      const calibration = { current: ownsSources, sourceCurrent, accepted: false };
      await this.refreshCodexData('manual', calibration);
      if (!ownsSources()) throw new Error('achievement-calibration:source-retired');
      if (!calibration.accepted || this.providerRefreshStates.codex.failed ||
          this.codexView?.currentManifestVerified !== true || this.codexView.coverage.complete !== true) {
        throw new Error('achievement-calibration:codex-refresh-failed');
      }
    }
    if (antigravityAvailable) {
      const calibration = { current: ownsSources, accepted: false };
      await this.refreshAntigravityData('manual', calibration);
      if (!ownsSources()) throw new Error('achievement-calibration:source-retired');
      if (!calibration.accepted) throw new Error('achievement-calibration:antigravity-refresh-failed');
    }
  }

  private async derivedFileFamilyNames(
    filePath: string,
    family: 'claude-index' | 'codex-index' | 'antigravity-index' | 'quota-observations' | 'achievement-records',
  ): Promise<string[]> {
    const directory = path.dirname(filePath);
    const canonical = path.basename(filePath);
    let names: string[];
    try {
      names = await fs.promises.readdir(directory);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
    return names.filter((name) => {
      if (family === 'achievement-records') {
        return name === ACHIEVEMENT_RECORD_FILE || name === ACHIEVEMENT_LEGACY_RECORD_FILE ||
          achievementRecordAuxiliaryName(name);
      }
      if (name === canonical) return true;
      if (family === 'claude-index') {
        return claudeIndexCanonicalName(name) !== null;
      }
      if (family === 'codex-index') {
        return codexIndexCanonicalName(name) === canonical;
      }
      if (family === 'antigravity-index') {
        return antigravityIndexCanonicalName(name) !== null;
      }
      return /^quota-observations-v2\.json\.quarantine-\d+-[a-f0-9]{8}$/.test(name) ||
        /^\.quota-observations-v2\.json\.\d+\.[a-f0-9]{12}\.tmp$/.test(name) ||
        name === QUOTA_SCOPE_LABEL_FILE ||
        /^\.quota-scope-labels-v1\.json\.\d+\.[a-f0-9]{12}\.tmp$/.test(name);
    });
  }

  private async localFileFamilyInventory(
    filePath: string,
    family: 'claude-index' | 'codex-index' | 'antigravity-index' | 'quota-observations' | 'achievement-records',
  ): Promise<{
    approximateBytes: number | null;
    itemCount: number;
    oldestAt: number | null;
    newestAt: number | null;
  }> {
    try {
      const names = family === 'codex-index'
        ? (await fs.promises.readdir(path.dirname(filePath))).filter(name => codexIndexCanonicalName(name) !== null)
        : family === 'antigravity-index'
          ? (await fs.promises.readdir(path.dirname(filePath))).filter(name => antigravityIndexCanonicalName(name) !== null)
          : family === 'claude-index'
            ? (await fs.promises.readdir(path.dirname(filePath))).filter(name => claudeIndexCanonicalName(name) !== null)
            : await this.derivedFileFamilyNames(filePath, family);
      const stats = await Promise.all(names.map((name) =>
        fs.promises.lstat(path.join(path.dirname(filePath), name)),
      ));
      const files = stats.filter((stat) => stat.isFile() || stat.isSymbolicLink());
      if (files.length === 0) {
        return { approximateBytes: 0, itemCount: 0, oldestAt: null, newestAt: null };
      }
      const range = finiteTimestampRange(files.flatMap((stat) => [
        stat.birthtimeMs > 0 ? stat.birthtimeMs : stat.ctimeMs,
        stat.mtimeMs,
      ]));
      return {
        approximateBytes: files.reduce((sum, stat) => sum + stat.size, 0),
        itemCount: files.length,
        ...range,
      };
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.outputChannel.appendLine('local-data inventory: one derived file is unreadable');
      }
      return { approximateBytes: null, itemCount: 0, oldestAt: null, newestAt: null };
    }
  }

  private async removeDerivedFileFamily(
    filePath: string,
    family: 'claude-index' | 'codex-index' | 'antigravity-index' | 'quota-observations',
  ): Promise<void> {
    const directory = path.dirname(filePath);
    const names = await this.derivedFileFamilyNames(filePath, family);
    for (const name of names) {
      // `name` came from an exact allowlisted family matcher in this one
      // directory. unlink never follows a symlink target.
      await fs.promises.unlink(path.join(directory, name)).catch((error) => {
        if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      });
    }
  }

  private async removeDerivedFileFamilyWithLease(
    filePath: string,
    family: 'codex-index' | 'quota-observations',
    emptyTimeZone?: string,
  ): Promise<void> {
    const lease = await acquireCodexIndexLease(filePath);
    try {
      await this.removeDerivedFileFamily(filePath, family);
      if (emptyTimeZone) await saveCodexIndexAtomic(filePath, createEmptyCodexIndex(emptyTimeZone));
    } finally {
      await lease.release();
    }
  }

  private async codexDerivedIndexPaths(): Promise<string[]> {
    const directory = this.context.globalStorageUri.fsPath;
    try {
      const names = await fs.promises.readdir(directory);
      return [...new Set(names.map(codexIndexCanonicalName).filter((name): name is string => name !== null))]
        .sort().map(name => path.join(directory, name));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }

  private async claudeDerivedIndexPaths(): Promise<string[]> {
    const directory = this.context.globalStorageUri.fsPath;
    try {
      const names = await fs.promises.readdir(directory);
      return [...new Set(names.map(claudeIndexCanonicalName).filter((name): name is string => name !== null))]
        .sort().map(name => path.join(directory, name));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }

  private async antigravityDerivedIndexPaths(): Promise<string[]> {
    const directory = this.context.globalStorageUri.fsPath;
    try {
      const names = await fs.promises.readdir(directory);
      return [...new Set(names.map(antigravityIndexCanonicalName).filter((name): name is string => name !== null))]
        .sort().map(name => path.join(directory, name));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return [];
      throw error;
    }
  }

  private extensionGlobalStateKeys(): readonly string[] {
    const keys = this.context.globalState.keys;
    return typeof keys === 'function' ? keys.call(this.context.globalState) : [];
  }

  private globalStateAggregate(keys: readonly string[]): {
    approximateBytes: number | null;
    itemCount: number;
  } {
    let bytes = 0;
    let knownBytes = true;
    for (const key of keys) {
      const valueBytes = approximateJsonBytes(this.context.globalState.get<unknown>(key));
      if (valueBytes === null) knownBytes = false;
      else bytes += valueBytes;
    }
    return {
      approximateBytes: knownBytes ? bytes : null,
      itemCount: keys.length,
    };
  }

  private buildQuotaScopeOptions(): LocalDataQuotaScopeOption[] {
    this.localDataQuotaScopes.clear();
    const locale = I18n.getLocale();
    const zh = locale === 'zh-CN';
    const observations = this.quotaObservationStore.observations;
    const revision = this.quotaObservationRevision();
    const createdAt = Date.now();
    const result: LocalDataQuotaScopeOption[] = [];
    const add = (
      label: string,
      scope: ResolvedQuotaScope,
      itemCount: number,
      oldestAt: number | null,
      newestAt: number | null,
      provider: UsageProvider | 'all',
    ): void => {
      const token = randomBytes(18).toString('hex');
      this.localDataQuotaScopes.set(token, {
        scope,
        label,
        createdAt,
        revision,
      });
      result.push({ token, label, provider, itemCount, oldestAt, newestAt });
    };
    const allRange = finiteTimestampRange(observations.map((item) => item.observedAt));
    add(
      zh ? `全部额度观测（${observations.length} 项）` : `All quota observations (${observations.length})`,
      {},
      observations.length,
      allRange.oldestAt,
      allRange.newestAt,
      'all',
    );
    for (const provider of ['claude', 'codex', 'antigravity'] as const) {
      const selected = observations.filter((item) => item.provider === provider);
      if (selected.length === 0) continue;
      const range = finiteTimestampRange(selected.map((item) => item.observedAt));
      const label = provider === 'claude' ? 'Claude' : provider === 'antigravity' ? 'Antigravity' : 'Codex';
      add(
        zh
          ? `${label} 全部观测（${selected.length} 项）`
          : `${label} observations (${selected.length})`,
        { provider },
        selected.length,
        range.oldestAt,
        range.newestAt,
        provider,
      );
    }
    const epochNumber = new Map<UsageProvider, number>([['claude', 0], ['codex', 0], ['antigravity', 0]]);
    for (const epoch of groupQuotaAccountEpochs(this.quotaObservationStore)) {
      const index = (epochNumber.get(epoch.provider) ?? 0) + 1;
      epochNumber.set(epoch.provider, index);
      const providerLabel = epoch.provider === 'claude'
        ? 'Claude'
        : epoch.provider === 'antigravity'
          ? 'Antigravity'
          : 'Codex';
      add(
        zh
          ? `${providerLabel} 本地匿名账号周期 ${index}（${epoch.itemCount} 项）`
          : `${providerLabel} local anonymous account epoch ${index} (${epoch.itemCount})`,
        {
          provider: epoch.provider,
          accountFingerprint: epoch.accountFingerprint,
        },
        epoch.itemCount,
        epoch.oldestAt,
        epoch.newestAt,
        epoch.provider,
      );
    }
    return result;
  }

  private quotaObservationRevision(): string {
    return this.quotaObservationRevisionCache;
  }

  private setQuotaObservationStore(store: QuotaObservationStoreV2): void {
    if (
      this.quotaObservationStore === store ||
      isDeepStrictEqual(this.quotaObservationStore, store)
    ) return;
    this.quotaObservationStore = store;
    this.quotaObservationVersion += 1;
    this.quotaObservationRevisionCache = `${this.quotaObservationVersion}:${store.observations.length}`;
  }

  private async buildLocalDataInventory(
    client: LocalDataClientSummary,
  ): Promise<LocalDataInventory> {
    const zh = I18n.getLocale() === 'zh-CN';
    const local = (english: string, chinese: string): string =>
      zh ? chinese : english;
    const indexPath = path.join(this.context.globalStorageUri.fsPath, 'codex-index-v1.json');
    const agIndexTarget = path.join(this.context.globalStorageUri.fsPath, 'antigravity-index-v1.json');
    const clIndexTarget = path.join(this.context.globalStorageUri.fsPath, 'claude-index-v1.json');
    const quotaPath = path.join(this.context.globalStorageUri.fsPath, QUOTA_OBSERVATION_FILE);
    const achievementPath = path.join(this.context.globalStorageUri.fsPath, ACHIEVEMENT_RECORD_FILE);
    const [indexFile, agIndexFile, clIndexFile, quotaFile, achievementFile, achievementRecords] = await Promise.all([
      this.localFileFamilyInventory(indexPath, 'codex-index'),
      this.localFileFamilyInventory(agIndexTarget, 'antigravity-index'),
      this.localFileFamilyInventory(clIndexTarget, 'claude-index'),
      this.localFileFamilyInventory(quotaPath, 'quota-observations'),
      this.localFileFamilyInventory(achievementPath, 'achievement-records'),
      loadAchievementRecords(achievementPath).then(async current => {
        // v2 is authoritative. Count its archive once, not again through v1.
        // Before adoption, only the bounded canonical v1 is a migration input.
        if (current) return current.schemaVersion === 2 ? current : null;
        const legacy = await loadAchievementRecords(path.join(
          this.context.globalStorageUri.fsPath, ACHIEVEMENT_LEGACY_RECORD_FILE));
        return legacy && legacy.schemaVersion !== 1 ? null : legacy;
      }).catch(() => null),
    ]);
    const achievementCopy = ACHIEVEMENT_RECORD_INVENTORY_COPY[artifactLocale(I18n.getLocale())];
    const stateKeys = this.extensionGlobalStateKeys();
    const legacyQuotaKeys = stateKeys.filter((key) =>
      key.startsWith(LEGACY_QUOTA_PREFIX) || key.startsWith(LEGACY_WEEKLY_PREFIX),
    );
    const sharingSettingKeys = new Set([
      'ccu.setting.showHeatmap',
      'ccu.setting.enableShareCard',
    ]);
    const ownedSettingKeys = new Set(OWNED_SETTING_GLOBAL_STATE_KEYS);
    const preferenceKeys = stateKeys.filter((key) =>
      (ownedSettingKeys.has(key) &&
        !sharingSettingKeys.has(key) &&
        key !== 'ccu.setting.advice.apiKey') ||
      [
        'ccu.lastSeenVersion',
        'ccu.codex.backgroundWork.v1',
        'ccu.migrated.dashboardAutoRefresh',
        'ccu.migrated.showScopedWeekly',
        'ccu.migrated.adviceDefaultFormat.v2.4.1',
        LOCAL_DATA_PENDING_CLIENT_RESET_KEY,
        'ccu.quota.migratedCodexIndex.v2',
        'ccu.settingsMigrated.v1',
      ].includes(key),
    );
    const saltKeys = stateKeys.filter((key) =>
      key === QUOTA_FINGERPRINT_SALT_KEY ||
      key === 'ccu.claude.machineSalt' ||
      key === 'ccu.codex.machineSalt' ||
      key === 'ccu.antigravity.machineSalt',
    );
    const sharingKeys = stateKeys.filter((key) =>
      key === GITHUB_HEATMAP_DESTINATION_KEY ||
      key === 'ccu.heatmapRepo' ||
      key === 'ccu.heatmapPath' ||
      sharingSettingKeys.has(key),
    );
    const adviceSummary = this.webviewProvider.adviceLocalDataInventorySummary();
    const quotaRange = finiteTimestampRange(
      this.quotaObservationStore.observations.map((item) => item.observedAt),
    );
    const byokConfigured = this.settings.snapshot().some((item) =>
      item.key === 'advice.apiKey' && item.configured === true,
    );
    const rows: LocalDataInventoryRow[] = [
      {
        id: 'R1',
        category: local('R1 · Claude provider-owned source logs', 'R1 · Claude 自有源日志'),
        locationClass: local('Claude Code data directory (read-only source)', 'Claude Code 数据目录（只读源）'),
        schema: 'provider-owned JSONL',
        approximateBytes: null,
        itemCount: null,
        oldestAt: null,
        newestAt: null,
        networkInteraction: local('None by default; exact preview only for separately consented advice', '默认无；仅另行同意的建议会发送精确预览内容'),
        clearability: local('Never touched by these controls; opt-in Session Actions is separate', '这些控制绝不触碰；另行启用的会话操作相互独立'),
      },
      {
        id: 'R2',
        category: local('R2 · Codex provider-owned source logs', 'R2 · Codex 自有源日志'),
        locationClass: local('Codex home sessions/archives (read-only source)', 'Codex home 会话/归档（只读源）'),
        schema: 'provider-owned JSONL',
        approximateBytes: null,
        itemCount: null,
        oldestAt: null,
        newestAt: null,
        networkInteraction: local('None', '无'),
        clearability: local('Never cleared by this extension', '插件绝不清除'),
      },
      {
        id: 'R3',
        category: local('R3 · Antigravity provider-owned source logs', 'R3 · Antigravity 自有源日志'),
        locationClass: local('Antigravity brain transcript logs (read-only source)', 'Antigravity brain 会话日志（只读源）'),
        schema: 'provider-owned JSONL',
        approximateBytes: null,
        itemCount: null,
        oldestAt: null,
        newestAt: null,
        networkInteraction: local('None', '无'),
        clearability: local('Never cleared by this extension', '插件绝不清除'),
      },
      {
        id: 'P1',
        category: local('P1 · Codex incremental index', 'P1 · Codex 增量索引'),
        locationClass: local('Extension global storage / codex index', '插件全局存储 / Codex 索引'),
        schema: 'internal schema 3',
        ...indexFile,
        networkInteraction: local('None', '无'),
        clearability: local('Clear and rebuild from R2', '清除后从 R2 重建'),
      },
      {
        id: 'P1b',
        category: local('P1b · Antigravity incremental index', 'P1b · Antigravity 增量索引'),
        locationClass: local('Extension global storage / antigravity index', '插件全局存储 / Antigravity 索引'),
        schema: 'internal schema 1',
        ...agIndexFile,
        networkInteraction: local('None', '无'),
        clearability: local('Clear and rebuild from R3', '清除后从 R3 重建'),
      },
      {
        id: 'P1c',
        category: local('P1c · Claude incremental index', 'P1c · Claude 增量索引'),
        locationClass: local('Extension global storage / claude index', '插件全局存储 / Claude 索引'),
        schema: 'internal schema 1',
        ...clIndexFile,
        networkInteraction: local('None', '无'),
        clearability: local('Clear and rebuild from R1', '清除后从 R1 重建'),
      },
      {
        id: 'P2',
        category: local('P2 · Quota observation history', 'P2 · 额度观测历史'),
        locationClass: local('Extension global storage / quota observations', '插件全局存储 / 额度观测'),
        schema: 'schema 2',
        approximateBytes: quotaFile.approximateBytes,
        itemCount: this.quotaObservationStore.observations.length,
        ...quotaRange,
        networkInteraction: local('Claude official quota request; Codex local structured events', 'Claude 官方额度请求；Codex 本地结构化事件'),
        clearability: local('Clear by provider, anonymous account epoch, or all', '按供应商、匿名账号 epoch 或全部清除'),
      },
      {
        id: 'P3-P4',
        category: local('P3/P4 · Legacy quota migration inputs', 'P3/P4 · 旧版额度迁移输入'),
        locationClass: local('Extension globalState (legacy, migration-only)', '插件 globalState（旧版，仅迁移）'),
        schema: 'legacy',
        ...this.globalStateAggregate(legacyQuotaKeys),
        oldestAt: null,
        newestAt: null,
        networkInteraction: local('None', '无'),
        clearability: local('Imported transactionally, then removed; included in clear-all', '事务导入后删除；纳入清除全部'),
      },
      {
        id: 'P5',
        category: local('P5 · Codex legacy quota migration input', 'P5 · Codex 旧额度迁移输入'),
        locationClass: local('Embedded in the P1 Codex index (migration-only)', '嵌入 P1 Codex 索引（仅迁移）'),
        schema: 'legacy quotaHistory + exact migration marker',
        approximateBytes: null,
        itemCount: this.context.globalState.get<boolean>(QUOTA_P5_MIGRATION_KEY) === true
          ? 0
          : null,
        oldestAt: null,
        newestAt: null,
        networkInteraction: local('None', '无'),
        clearability: local('Migrated once into P2; P1 rebuild never deletes migrated P2 history', '一次性迁入 P2；重建 P1 不删除已迁移的 P2 历史'),
      },
      {
        id: 'P6',
        category: local('P6 · Extension preferences and migration state', 'P6 · 插件偏好与迁移状态'),
        locationClass: local('VS Code configuration + extension globalState', 'VS Code 配置 + 插件 globalState'),
        schema: 'typed settings + versioned flags',
        ...this.globalStateAggregate(preferenceKeys),
        oldestAt: null,
        newestAt: null,
        networkInteraction: local('VS Code Settings Sync may apply to configuration', '配置可能参与 VS Code Settings Sync'),
        clearability: local('Reset settings or clear all extension-derived data', '重置设置或清除全部插件派生数据'),
      },
      {
        id: 'P7',
        category: local('P7 · Machine-local pseudonymization material', 'P7 · 本机匿名化材料'),
        locationClass: local('Extension globalState', '插件 globalState'),
        schema: 'random salts / HMAC v1',
        approximateBytes: null,
        itemCount: saltKeys.length,
        oldestAt: null,
        newestAt: null,
        networkInteraction: local('Never', '永不'),
        clearability: local('Included in clear-all; invalidates prior local fingerprints', '纳入清除全部；旧本机 fingerprint 随即失效'),
      },
      {
        id: 'P8',
        category: local('P8 · BYOK advice credential', 'P8 · BYOK 建议凭证'),
        locationClass: 'VS Code SecretStorage',
        schema: 'host SecretStorage',
        approximateBytes: null,
        itemCount: byokConfigured ? 1 : 0,
        oldestAt: null,
        newestAt: null,
        networkInteraction: local('Only to the configured endpoint after explicit Send', '仅在明确点击发送后用于所配置端点'),
        clearability: local('Clear BYOK secret or clear all; value is never inventoried', '清除 BYOK 密钥或清除全部；清单绝不读取值'),
      },
      {
        id: 'P9',
        category: local('P9 · Advice-effectiveness ledger', 'P9 · 建议效果台账'),
        locationClass: local('Extension globalState', '插件 globalState'),
        schema: 'schema 3',
        ...adviceSummary,
        networkInteraction: local('Only exact previewed payload after explicit Send', '仅在明确点击发送后发送精确预览载荷'),
        clearability: local('Clear Advice Data', '清除建议数据'),
      },
      {
        id: 'P10',
        category: local('P10 · Dashboard UI preferences', 'P10 · 仪表板界面偏好'),
        locationClass: local('Webview state + allowlisted localStorage keys', 'Webview 状态 + 白名单 localStorage 键'),
        schema: 'ephemeral UI state',
        approximateBytes: null,
        itemCount: client.uiPreferenceKeys + client.webviewStateFields,
        oldestAt: null,
        newestAt: null,
        networkInteraction: local('Never', '永不'),
        clearability: local('Reset UI State', '重置界面状态'),
      },
      {
        id: 'P11',
        category: local('P11 · Heatmap/share preferences', 'P11 · 热力图/分享偏好'),
        locationClass: local('Webview localStorage + extension globalState', 'Webview localStorage + 插件 globalState'),
        schema: 'bounded title/range/privacy + destination strings',
        approximateBytes: this.globalStateAggregate(sharingKeys).approximateBytes,
        itemCount: sharingKeys.length + client.sharingPreferenceKeys,
        oldestAt: null,
        newestAt: null,
        networkInteraction: local('Local export: none; GitHub publish: explicit confirmed action only', '本地导出：无；GitHub 发布：仅明确确认的动作'),
        clearability: local('Reset Sharing Preferences', '重置分享偏好'),
      },
      {
        id: 'P12', category: 'P12 · ' + achievementCopy.category,
        locationClass: 'VS Code globalStorage', schema: `${achievementRecords?.schemaVersion ?? 2} · ≤64 KiB`,
        approximateBytes: achievementFile.approximateBytes,
        itemCount: achievementRecords === null ? null :
          (achievementRecords?.records.length ?? 0) + (achievementRecords?.legacyRecords?.length ?? 0),
        oldestAt: null, newestAt: null,
        networkInteraction: achievementCopy.network, clearability: achievementCopy.clear,
      },
    ];
    return {
      schemaVersion: 1,
      generatedAt: Date.now(),
      rows,
      quotaScopes: this.buildQuotaScopeOptions(),
      exclusions: zh
        ? [
            'Claude 自有源日志',
            'Codex 自有源日志',
            'Antigravity 自有源日志',
            '供应商自有 OAuth 凭证与 cookie',
            '外部账号额度与订阅状态',
          ]
        : [...LOCAL_DATA_SOURCE_EXCLUSIONS],
    };
  }

  private async clearQuotaHistoryFromCommandPalette(): Promise<void> {
    const inventory = await this.buildLocalDataInventory({
      uiPreferenceKeys: 0,
      webviewStateFields: 0,
      sharingPreferenceKeys: 0,
    });
    const picked = await vscode.window.showQuickPick(
      inventory.quotaScopes.map((scope) => ({
        label: scope.label,
        description: `${scope.itemCount} observations`,
        token: scope.token,
      })),
      { placeHolder: 'Select the exact quota-history scope to clear' },
    );
    if (!picked) return;
    await this.runLocalDataActionInteractive('clear-quota-history', picked.token);
  }

  private serializeLocalDataAction<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.localDataActionWrite.then(operation, operation);
    this.localDataActionWrite = result.then(() => undefined, () => undefined);
    return result;
  }

  /**
   * Prevent a deliberate P2 clear from being undone by one-shot legacy
   * migration on the next activation. Account-specific Claude legacy inputs
   * cannot be mapped safely from their old path suffix, so they are only
   * removed for a provider-wide/all clear; such inputs normally disappeared
   * immediately after their original durable migration.
   */
  private async clearLegacyQuotaMigrationInputs(
    scope: ResolvedQuotaScope,
  ): Promise<void> {
    const broadScope = scope.accountFingerprint === undefined;
    const clearsClaude = scope.provider === undefined || scope.provider === 'claude';
    const clearsCodex = scope.provider === undefined || scope.provider === 'codex';
    if (broadScope && clearsClaude) {
      const legacyKeys = this.extensionGlobalStateKeys().filter((key) =>
        key.startsWith(LEGACY_QUOTA_PREFIX) ||
        key.startsWith(LEGACY_WEEKLY_PREFIX),
      );
      for (const key of legacyKeys) {
        await this.context.globalState.update(key, undefined);
      }
    }
    if (broadScope && clearsCodex) {
      // A clear is the user's decision to discard legacy P5 quota history too.
      // Keep the marker so a surviving P1 cannot repopulate P2 later.
      await this.context.globalState.update(QUOTA_P5_MIGRATION_KEY, true);
    }
  }

  private assertScopedQuotaMigrationIsResolved(scope: ResolvedQuotaScope): void {
    if (scope.accountFingerprint === undefined) return;
    if (scope.provider === 'claude') {
      const unresolved = this.extensionGlobalStateKeys().some((key) =>
        key.startsWith(LEGACY_QUOTA_PREFIX) ||
        key.startsWith(LEGACY_WEEKLY_PREFIX),
      );
      if (unresolved) throw new QuotaObservationScopedMigrationBlockedError();
    }
    if (
      scope.provider === 'codex' &&
      this.context.globalState.get<boolean>(QUOTA_P5_MIGRATION_KEY) !== true
    ) {
      throw new QuotaObservationScopedMigrationBlockedError();
    }
  }

  private async resetSharingPreferencesHost(): Promise<void> {
    this.releaseRecap?.dispose();
    await this.settings.resetSharingOwnedData();
    await this.context.globalState.update(GITHUB_HEATMAP_DESTINATION_KEY, undefined);
    await this.context.globalState.update('ccu.heatmapRepo', undefined);
    await this.context.globalState.update('ccu.heatmapPath', undefined);
    this.webviewProvider.clearSharingRuntimeState();
  }

  private pendingClientReset(): LocalDataClientResetTombstone | undefined {
    const value = this.context.globalState.get<unknown>(
      LOCAL_DATA_PENDING_CLIENT_RESET_KEY,
    );
    if (value === 'reset-ui-state' ||
      value === 'reset-sharing-preferences' ||
      value === 'clear-all-client-state') {
      return { schemaVersion: 1, revision: 0, action: value };
    }
    if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
    const candidate = value as Partial<LocalDataClientResetTombstone>;
    if (
      candidate.schemaVersion !== 1 ||
      !Number.isSafeInteger(candidate.revision) ||
      Number(candidate.revision) < 1 ||
      (candidate.action !== 'reset-ui-state' &&
        candidate.action !== 'reset-sharing-preferences' &&
        candidate.action !== 'clear-all-client-state')
    ) {
      return undefined;
    }
    this.pendingClientResetRevision = Math.max(
      this.pendingClientResetRevision ?? 0,
      Number(candidate.revision),
    );
    return candidate as LocalDataClientResetTombstone;
  }

  private nextPendingClientReset(action: LocalDataClientAction): LocalDataClientResetTombstone {
    const current = this.pendingClientReset();
    const revision = Math.max(
      this.pendingClientResetRevision ?? 0,
      current?.revision ?? 0,
    ) + 1;
    this.pendingClientResetRevision = revision;
    return { schemaVersion: 1, revision, action };
  }

  private async clearPendingClientReset(
    acknowledged: LocalDataClientResetTombstone,
  ): Promise<void> {
    const current = this.pendingClientReset();
    if (
      !current ||
      current.revision !== acknowledged.revision ||
      current.action !== acknowledged.action
    ) {
      return;
    }
    await this.context.globalState.update(
      LOCAL_DATA_PENDING_CLIENT_RESET_KEY,
      undefined,
    );
  }

  private replayPendingClientReset(): Promise<void> {
    const run = this.pendingClientResetReplay
      .catch(() => undefined)
      .then(() => this.serializeLocalDataAction(async () => {
        const pending = this.pendingClientReset();
        if (!pending) return;
        if (await this.webviewProvider.requestClientLocalDataAction(pending.action)) {
          await this.clearPendingClientReset(pending);
        }
      }));
    this.pendingClientResetReplay = run;
    return run;
  }

  private async runLocalDataActionInteractive(
    action: LocalDataAction,
    quotaScopeToken?: string,
  ): Promise<LocalDataActionResult> {
    return this.serializeLocalDataAction(async () => {
      const locale = I18n.getLocale();
      const zh = locale === 'zh-CN';
      let quotaSelection: {
        scope: ResolvedQuotaScope;
        label: string;
        createdAt: number;
        revision: string;
        token: string;
      } | undefined;
      if (action === 'clear-quota-history') {
        const selected = quotaScopeToken
          ? this.localDataQuotaScopes.get(quotaScopeToken)
          : undefined;
        if (
          !selected ||
          Date.now() - selected.createdAt > LOCAL_DATA_QUOTA_SCOPE_TTL_MS ||
          selected.revision !== this.quotaObservationRevision()
        ) {
          return {
            ok: false,
            message: zh ? '额度历史范围已过期，请刷新清单后重试。' : 'The quota-history scope expired. Refresh the inventory and try again.',
          };
        }
        quotaSelection = { ...selected, token: quotaScopeToken as string };
      }
      const title = localDataActionTitle(action, locale);
      const targets = LOCAL_DATA_ACTION_TARGETS[action].map((target) => `• ${target}`);
      if (quotaSelection) targets.unshift(`• ${quotaSelection.label}`);
      const preflightNotes: string[] = [];
      if (action === 'clear-all-derived-data') {
        targets.push(...LOCAL_DATA_EXACT_GLOBAL_STATE_KEYS.map((key) =>
          `• globalState/${key}`,
        ));
        targets.push(...REGISTERED_CONFIGURATION_SETTING_KEYS.map((key) =>
          `• configuration/claudeCodeUsage.${key}`,
        ));
        const discoveredMigrationKeys = this.extensionGlobalStateKeys().filter((key) =>
          LOCAL_DATA_GLOBAL_STATE_PREFIXES.some((prefix) => key.startsWith(prefix)),
        );
        targets.push(...discoveredMigrationKeys.map((key) => `• globalState/${key}`));
        const registered = new Set(REGISTERED_CONFIGURATION_SETTING_KEYS);
        const inspectedOnly = KNOWN_CONFIGURATION_SETTING_KEYS.filter((key) =>
          !registered.has(key),
        );
        preflightNotes.push(
          zh
            ? `仅预检（若存在则在任何删除前停止）：${inspectedOnly.map((key) => `claudeCodeUsage.${key}`).join(', ')}`
            : `Preflight only (if present, stop before any deletion): ${inspectedOnly.map((key) => `claudeCodeUsage.${key}`).join(', ')}`,
        );
      }
      const exclusions = LOCAL_DATA_SOURCE_EXCLUSIONS.map((target) => `• ${target}`);
      const proceed = zh ? '继续' : 'Continue';
      const detail = [
        zh ? '精确目标：' : 'Exact targets:',
        ...targets,
        ...(preflightNotes.length > 0 ? ['', ...preflightNotes] : []),
        '',
        zh ? '始终排除：' : 'Always excluded:',
        ...exclusions,
      ].join('\n');
      const picked = await vscode.window.showWarningMessage(
        title,
        { modal: true, detail },
        proceed,
      );
      if (picked !== proceed) {
        return {
          ok: false,
          cancelled: true,
          message: zh ? '已取消；未更改任何本地数据。' : 'Cancelled; no local data was changed.',
        };
      }
      if (quotaSelection) {
        const current = this.localDataQuotaScopes.get(quotaSelection.token);
        this.localDataQuotaScopes.delete(quotaSelection.token);
        if (
          current !== undefined &&
          (
            current.createdAt !== quotaSelection.createdAt ||
            current.revision !== quotaSelection.revision ||
            Date.now() - current.createdAt > LOCAL_DATA_QUOTA_SCOPE_TTL_MS ||
            current.revision !== this.quotaObservationRevision()
          )
        ) {
          return {
            ok: false,
            message: zh ? '额度历史在确认期间发生变化，请刷新清单后重试。' : 'Quota history changed while confirming. Refresh the inventory and try again.',
          };
        }
        if (!current) {
          return {
            ok: false,
            message: zh ? '额度历史范围已使用或过期，请刷新后重试。' : 'The quota-history scope was already used or expired. Refresh and try again.',
          };
        }
      }
      let result: LocalDataActionResult;
      try {
        result = await this.executeLocalDataAction(action, quotaSelection?.scope);
      } catch (error) {
        if (error instanceof SettingsLocalDataClearError) {
          result = {
            ok: false,
            message: zh
              ? '检测到当前清单无法通过 VS Code API 安全删除的旧版 settings.json 项；尚未删除任何设置或密钥，请先手动移除这些旧项后重试。'
              : 'Legacy settings.json entries cannot be removed safely through the current VS Code API. No setting or secret was deleted; remove those legacy entries manually, then retry.',
          };
        } else if (
          error instanceof QuotaObservationScopedClearBlockedError ||
          error instanceof QuotaObservationScopedMigrationBlockedError
        ) {
          result = {
            ok: false,
            message: zh
              ? '所选按账号/供应商范围无法与隔离或待迁移的额度数据安全对应；尚未做范围删除。请选择“全部额度观测”并再次明确确认。'
              : 'The selected account/provider scope cannot be mapped safely while quarantined or pending-migration quota data exists. Nothing was scope-cleared; choose All quota observations and confirm again.',
          };
        } else {
          result = {
            ok: false,
            message: zh ? '操作未完成；源日志和账号数据均未更改。' : 'The action did not complete; source logs and account data were not changed.',
          };
        }
      }
      if (result.clientAction) {
        const tombstone = this.nextPendingClientReset(result.clientAction);
        let tombstoneStored = false;
        try {
          await this.context.globalState.update(
            LOCAL_DATA_PENDING_CLIENT_RESET_KEY,
            tombstone,
          );
          tombstoneStored = true;
        } catch {
          // Still attempt the live client clear. A successful verified ACK is
          // sufficient even when the recovery tombstone could not be written.
        }
        const clientResetOk = await this.webviewProvider.requestClientLocalDataAction(
          result.clientAction,
        );
        if (clientResetOk && tombstoneStored) {
          try {
            await this.clearPendingClientReset(tombstone);
          } catch {
            // A stale tombstone only replays the same exact idempotent reset.
          }
        }
        result = clientResetOk
          ? { ...result, clientAction: undefined }
          : {
              ok: false,
              message: zh
                ? tombstoneStored
                  ? '宿主数据已处理，但 Webview 未确认本地状态重置；已记录待处理重置，下次打开面板会自动重试。'
                  : '宿主数据已处理，但 Webview 未确认本地状态重置，且无法写入重试标记；请保持面板打开后重试。'
                : tombstoneStored
                  ? 'Host data was handled, but the Webview did not confirm its local reset. A pending reset was recorded and will retry when the panel next opens.'
                  : 'Host data was handled, but the Webview did not confirm its local reset and a retry marker could not be stored. Keep the panel open and retry.',
            };
      }
      if (result.ok) {
        this.webviewProvider.requestLocalDataInventoryRefresh();
      }
      if (!this.webviewProvider) return result;
      void vscode.window.showInformationMessage(result.message);
      return result;
    });
  }

  private async executeLocalDataAction(
    action: LocalDataAction,
    quotaScope: ResolvedQuotaScope | undefined,
  ): Promise<LocalDataActionResult> {
    const zh = I18n.getLocale() === 'zh-CN';
    switch (action) {
      case 'rebuild-claude-index':
        await this.clearClaudeDerivedIndex(true);
        return { ok: true, message: zh ? 'Claude 派生索引已安全重建。' : 'The Claude derived index was safely rebuilt.' };
      case 'rebuild-codex-index':
        await this.clearCodexDerivedIndex(true);
        return { ok: true, message: zh ? 'Codex 派生索引已安全重建。' : 'The Codex derived index was safely rebuilt.' };
      case 'rebuild-antigravity-index':
        await this.clearAntigravityDerivedIndex(true);
        return { ok: true, message: zh ? 'Antigravity 派生索引已安全重建。' : 'The Antigravity derived index was safely rebuilt.' };
      case 'clear-quota-history': {
        this.clearingQuotaHistory = true;
        try {
          this.stopQuotaColdRetry('settings-change');
          await this.cancelQuotaNetworks('cancelled');
          this.assertScopedQuotaMigrationIsResolved(quotaScope ?? {});
          this.setQuotaObservationStore(await this.quotaObservationRepository.clear(quotaScope ?? {}));
          await this.clearLegacyQuotaMigrationInputs(quotaScope ?? {});
          this.refreshQuotaObservationViews();
          return { ok: true, message: zh ? '所选额度观测历史已清除；官方额度未受影响。' : 'The selected quota observations were cleared; provider quotas were not changed.' };
        } finally {
          this.clearingQuotaHistory = false;
        }
      }
      case 'clear-advice-data': {
        const cleared = await this.webviewProvider.clearAdviceLocalData();
        if (!cleared) throw new Error('advice-clear-failed');
        for (const key of LEGACY_ADVICE_LOCAL_STATE_KEYS) {
          await this.context.globalState.update(key, undefined);
        }
        return { ok: true, message: zh ? '本地建议台账已清除。' : 'The local advice ledger was cleared.' };
      }
      case 'reset-ui-state':
        this.nativeTimeline?.reset();
        return {
          ok: true,
          message: zh ? '仪表板界面状态已重置。' : 'Dashboard UI state was reset.',
          clientAction: 'reset-ui-state',
        };
      case 'reset-sharing-preferences':
        await this.resetSharingPreferencesHost();
        return {
          ok: true,
          message: zh ? '分享偏好和目标字符串已重置。' : 'Sharing preferences and destination strings were reset.',
          clientAction: 'reset-sharing-preferences',
        };
      case 'clear-byok-secret':
        this.webviewProvider.invalidatePreparedAiRequests();
        await this.cancelAdviceNetworks('cancelled');
        await this.settings.clearByokOwnedData();
        return { ok: true, message: zh ? 'BYOK 建议密钥已从 SecretStorage 清除。' : 'The BYOK advice secret was cleared from SecretStorage.' };
      case 'clear-all-derived-data':
        return this.clearAllExtensionDerivedData();
    }
  }

  private clearPendingClaudeIndexSave(): void {
    clearTimeout(this.claudeIndexSaveTimer);
    this.claudeIndexSaveTimer = undefined;
    this.pendingClaudeIndexSave = undefined;
  }

  private writeClaudeIndex(
    indexPath: string,
    index: ClaudeUsageIndex,
    salt: string,
    current: () => boolean,
    delta?: {
      upsertedPaths: readonly string[];
      removedPaths: readonly string[];
      needsFullSave?: boolean;
    },
  ): Promise<boolean> {
    const save = (this.claudeIndexSaveChain ?? Promise.resolve()).then(async () => {
      if (!current()) return false;
      if (delta && !delta.needsFullSave) {
        const status = await appendClaudeIndexDelta(indexPath, index, salt, {
          upsertedPaths: delta.upsertedPaths,
          removedPaths: delta.removedPaths,
        });
        if (status === 'appended') {
          if (current()) this.claudeIndexLastSaveAt = Date.now();
          return true;
        }
      }
      await saveClaudeIndexAtomic(indexPath, serializeClaudeIndexV1(index, salt));
      if (current()) this.claudeIndexLastSaveAt = Date.now();
      return true;
    }).catch(() => false);
    this.claudeIndexSaveChain = save.then(() => undefined);
    return save;
  }

  private scheduleClaudeIndexSave(minDelay = 0): void {
    if (this.disposed || this.claudeIndexSaveTimer || this.claudeIndexFlush) return;
    const due = (this.claudeIndexLastSaveAt ?? 0) + 30_000;
    this.claudeIndexSaveTimer = setTimeout(() => {
      this.claudeIndexSaveTimer = undefined;
      void this.flushClaudeIndexSave();
    }, Math.max(minDelay, due - Date.now()));
    this.claudeIndexSaveTimer.unref();
  }

  private async flushClaudeIndexSave(): Promise<void> {
    clearTimeout(this.claudeIndexSaveTimer);
    this.claudeIndexSaveTimer = undefined;
    while (this.claudeIndexFlush) await this.claudeIndexFlush;
    const pending = this.pendingClaudeIndexSave;
    if (!pending || !pending.current()) return;
    const current = () => this.pendingClaudeIndexSave === pending && pending.current();
    const flush = this.getMultiWindowCoordinator().coordinateIndexRefresh({
      indexPath: pending.path,
      authoritative: true,
      shouldCancel: () => !current(),
      tryAdopt: async () => null,
      runLeader: async () => {
        const disk = await readFileFingerprint(pending.path);
        // A peer that has published since this snapshot was accepted owns the
        // fresher disk state. Do not overwrite it with this delayed write.
        const superseded = disk?.fingerprint !== pending.fingerprint;
        const savedToDisk = !superseded &&
          await this.writeClaudeIndex(pending.path, this.cache.claudeIndex, pending.salt, current, {
            upsertedPaths: [...pending.upsertedPaths],
            removedPaths: [...pending.removedPaths],
            needsFullSave: pending.needsFullSave,
          });
        if (current() && (superseded || savedToDisk)) this.clearPendingClaudeIndexSave();
        return { result: undefined, verified: savedToDisk, savedToDisk };
      },
    }).then(() => undefined).catch(() => undefined);
    this.claudeIndexFlush = flush;
    await flush;
    this.claudeIndexFlush = undefined;
    if (this.pendingClaudeIndexSave) {
      this.scheduleClaudeIndexSave(this.pendingClaudeIndexSave === pending ? 30_000 : 0);
    }
  }

  private async clearClaudeDerivedIndex(rebuild: boolean): Promise<void> {
    this.projectClaudeReady = false;
    this.nativeTimeline?.refresh();
    this.releaseRecap?.dispose();
    this.webviewProvider?.invalidateAnnualSource?.('claude', false);
    this.claudeIndexGeneration = (this.claudeIndexGeneration ?? 0) + 1;
    this.clearPendingClaudeIndexSave();
    this.claudeIndexClient?.cancel();
    if (this.claudeIndexClient) {
      await this.claudeIndexClient.whenIdle();
    }
    await this.claudeIndexSaveChain?.catch(() => undefined);
    if (this.context?.globalStorageUri?.fsPath) {
      for (const indexPath of await this.claudeDerivedIndexPaths()) {
        await this.removeDerivedFileFamily(indexPath, 'claude-index');
      }
      await this.removeDerivedFileFamily(
        path.join(this.context.globalStorageUri.fsPath, 'claude-index-v1.json'),
        'claude-index',
      );
    }
    this.claudeForceNextReload = true;
    this.clearClaudeUsageSource();
    if (rebuild && !this.disposed && this.windowActivity.focused) {
      await this.refreshData(true, 'manual');
    }
  }

  private async clearAntigravityDerivedIndex(rebuild: boolean): Promise<void> {
    this.releaseRecap?.dispose();
    this.webviewProvider?.invalidateAnnualSource?.('antigravity', false);
    const generation = ++this.configurationGeneration;
    this.antigravityRefreshSuspensionDepth = (this.antigravityRefreshSuspensionDepth ?? 0) + 1;
    this.nativeTimeline?.refresh();
    try {
      this.stopAntigravityWatching('settings-change');
      const retiring = this.antigravityProvider;
      if (retiring) {
        retiring.cancel();
        await retiring.whenIdle();
        await retiring.dispose();
      }
      while ((this.activeAntigravityRefreshes?.size ?? 0) > 0) {
        await Promise.allSettled([...this.activeAntigravityRefreshes]);
      }
      if (this.context?.globalStorageUri?.fsPath && this.antigravitySalt) {
        const indexPath = this.antigravityIndexPath(this.getConfiguration());
        await this.removeDerivedFileFamily(indexPath, 'antigravity-index');
      }
      this.antigravitySnapshot = null;
      this.antigravitySnapshotVerified = false;
      this.antigravityDashboardHydrated = false;
      this.antigravityStartupPending = false;
      this.antigravityView = null;
      this.antigravityHasData = false;
      this.antigravityRefreshing = false;
      this.antigravityProgress = null;
      if (retiring || this.antigravitySalt) {
        this.antigravityProvider = this.createAntigravityProvider(this.getConfiguration());
      }
      this.syncProviderUiSafely();
    } finally {
      this.antigravityRefreshSuspensionDepth -= 1;
    }
    if (
      rebuild &&
      !this.disposed &&
      generation === this.configurationGeneration &&
      this.windowActivity.focused &&
      this.getConfiguration().antigravityEnabled !== false
    ) {
      await this.refreshAntigravityData('manual');
      if (!this.disposed && generation === this.configurationGeneration) {
        this.startAntigravityWatching();
      }
    }
  }

  private async clearCodexDerivedIndex(rebuild: boolean): Promise<void> {
    this.releaseRecap?.dispose();
    this.webviewProvider?.invalidateAnnualSource?.('codex', false);
    const generation = ++this.configurationGeneration;
    this.codexRefreshSuspensionDepth += 1;
    this.codexPublication = undefined;
    this.nativeTimeline?.refresh();
    try {
      this.stopCodexWatching('settings-change');
      this.codexWorkerCancellationRequested = true;
      await this.waitForCodexProviderRetirements();
      const retiring = this.codexProvider;
      await this.cancelCodexProviderAndWait(retiring);
      while ((this.activeCodexRefreshes?.size ?? 0) > 0) {
        await Promise.allSettled([...this.activeCodexRefreshes]);
      }
      await retiring.dispose();
      await this.releaseCodexOwnership('settings-change');
      const indexPath = retiring.indexPath ?? path.join(this.context.globalStorageUri.fsPath, 'codex-index-v1.json');
      await this.removeDerivedFileFamilyWithLease(indexPath, 'codex-index',
        !this.clearingAllLocalData && /codex-index-v1-[a-f0-9]{64}\.json$/.test(indexPath)
          ? resolveTimeZone(this.getConfiguration().timezone) : undefined);
      this.codexView = null;
      this.codexInsights = emptyCodexScopedInsights();
      this.codexHasData = false;
      this.codexRefreshing = false;
      this.codexProgress = null;
      this.codexBackgroundState = createBackgroundWorkState({
        measurementVersion: ClaudeCodeUsageExtension.CODEX_BACKGROUND_MEASUREMENT_VERSION,
        reason: 'first-index',
        now: Date.now(),
      });
      await this.saveCodexBackgroundState();
      this.codexProvider = this.createCodexProvider(this.getConfiguration());
      this.syncProviderUi();
    } finally {
      this.codexRefreshSuspensionDepth -= 1;
    }
    if (
      rebuild &&
      !this.disposed &&
      generation === this.configurationGeneration &&
      this.windowActivity.focused &&
      this.getConfiguration().codexEnabled
    ) {
      await this.refreshCodexData('manual');
      if (!this.disposed && generation === this.configurationGeneration) {
        this.startCodexWatching();
      }
    }
  }

  private async clearAllExtensionDerivedData(): Promise<LocalDataActionResult> {
    this.releaseRecap?.dispose();
    const zh = I18n.getLocale() === 'zh-CN';
    this.settings.preflightResetAllOwnedData();
    this.clearingAllLocalData = true;
    // The in-memory fingerprint salt and repositories deliberately stay
    // immutable. Fail closed after any clear-all attempt until a reload creates
    // fresh runtime objects from the now-empty stores.
    this.localDataClearedRequiresReload = true;
    this.clearPendingClaudeIndexSave();
    this.nativeTimeline?.dispose();
    this.codexPublication = undefined;
    try {
      await this.drainInitializationWritesForClear();
      this.stopQuotaColdRetry('settings-change');
      this.stopAutoRefresh('settings-change');
      this.stopFileWatching('settings-change');
      this.stopCredentialsWatching('settings-change');
      await Promise.all([
        this.cancelAdviceNetworks('cancelled'),
        this.cancelQuotaNetworks('cancelled'),
      ]);
      await this.settings.resetAllOwnedData();
      await this.webviewProvider.clearAchievementGrants({ holdUntilReload: true });
      await this.clearCodexDerivedIndex(false);
      await this.clearAntigravityDerivedIndex(false);
      if (this.claudeIndexClient) {
        this.claudeIndexClient.cancel();
        await this.claudeIndexClient.whenIdle();
        await this.claudeIndexClient.dispose();
        this.claudeIndexClient = undefined;
      }
      await this.claudeIndexSaveChain?.catch(() => undefined);
      for (const indexPath of await this.codexDerivedIndexPaths()) {
        await this.removeDerivedFileFamilyWithLease(indexPath, 'codex-index');
      }
      for (const indexPath of await this.claudeDerivedIndexPaths()) {
        await this.removeDerivedFileFamily(indexPath, 'claude-index');
      }
      await this.removeDerivedFileFamily(
        path.join(this.context.globalStorageUri.fsPath, 'claude-index-v1.json'),
        'claude-index',
      );
      for (const indexPath of await this.antigravityDerivedIndexPaths()) {
        await this.removeDerivedFileFamily(indexPath, 'antigravity-index');
      }
      if ((await this.antigravityDerivedIndexPaths()).length === 0) {
        await this.removeDerivedFileFamily(
          path.join(this.context.globalStorageUri.fsPath, 'antigravity-index-v1.json'),
          'antigravity-index',
        );
      }
      this.setQuotaObservationStore(await this.quotaObservationRepository.clear({}));
      await this.webviewProvider.clearAdviceLocalData();
      this.webviewProvider.clearSharingRuntimeState();
      const keys = this.extensionGlobalStateKeys().filter((key) =>
        LOCAL_DATA_EXACT_GLOBAL_STATE_KEYS.includes(key as typeof LOCAL_DATA_EXACT_GLOBAL_STATE_KEYS[number]) ||
        LOCAL_DATA_GLOBAL_STATE_PREFIXES.some((prefix) => key.startsWith(prefix)) ||
        LEGACY_ADVICE_LOCAL_STATE_KEYS.includes(key),
      );
      for (const key of keys) {
        await this.context.globalState.update(key, undefined);
      }
      await this.verifyClearAllPostcondition();
      this.setQuotaObservationStore(createEmptyQuotaObservationStore());
      this.claudeWeeklyQuotaHistory = [];
      this.cache.usageLimits = null;
      this.cache.usageLimitsLastUpdate = new Date(0);
      this.cache.records = [];
      this.cache.contentAnalysis = null;
      this.cache.claudeIndex = createClaudeUsageIndex();
      this.codexView = null;
      this.codexInsights = emptyCodexScopedInsights();
      this.codexHasData = false;
      this.refreshQuotaObservationViews();
      this.syncProviderUi();
      return {
        ok: true,
        message: zh
          ? '插件派生数据已按清单清除；Claude/Codex/Antigravity 源日志和账号凭证未更改。请重载窗口以重新初始化。'
          : 'Extension-derived data was cleared as listed; Claude/Codex/Antigravity source logs and provider credentials were unchanged. Reload the window to reinitialize.',
        clientAction: 'clear-all-client-state',
      };
    } finally {
      this.clearingAllLocalData = false;
    }
  }

  private async verifyClearAllPostcondition(): Promise<void> {
    const residualState = this.extensionGlobalStateKeys().filter((key) =>
      LOCAL_DATA_EXACT_GLOBAL_STATE_KEYS.includes(key as typeof LOCAL_DATA_EXACT_GLOBAL_STATE_KEYS[number]) ||
      LOCAL_DATA_GLOBAL_STATE_PREFIXES.some((prefix) => key.startsWith(prefix)) ||
      LEGACY_ADVICE_LOCAL_STATE_KEYS.includes(key),
    );
    if (residualState.length > 0) {
      throw new Error('local-data-clear:global-state-postcondition-failed');
    }
    if ((await this.codexDerivedIndexPaths()).length > 0) {
      throw new Error('local-data-clear:codex-index-postcondition-failed');
    }
    if ((await this.claudeDerivedIndexPaths()).length > 0) {
      throw new Error('local-data-clear:claude-index-postcondition-failed');
    }
    if ((await this.antigravityDerivedIndexPaths()).length > 0) {
      throw new Error('local-data-clear:antigravity-index-postcondition-failed');
    }
    const quotaPath = path.join(
      this.context.globalStorageUri.fsPath,
      QUOTA_OBSERVATION_FILE,
    );
    const quotaNames = await this.derivedFileFamilyNames(
      quotaPath,
      'quota-observations',
    );
    if (quotaNames.some((name) => name !== QUOTA_OBSERVATION_FILE)) {
      throw new Error('local-data-clear:quota-auxiliary-postcondition-failed');
    }
    const quota = await loadQuotaObservationStore(quotaPath);
    if (quota.disposition !== 'valid' || quota.store.observations.length > 0) {
      throw new Error('local-data-clear:quota-postcondition-failed');
    }
    const achievementPath = path.join(this.context.globalStorageUri.fsPath, ACHIEVEMENT_RECORD_FILE);
    const legacyPath = path.join(this.context.globalStorageUri.fsPath, ACHIEVEMENT_LEGACY_RECORD_FILE);
    // Read both fences under the same lease used by old and current writers.
    const lease = await acquireCodexIndexLease(legacyPath, { timeoutMs: 5_000 });
    try {
      const [record, legacy, recordNames] = await Promise.all([
        loadAchievementRecords(achievementPath),
        loadAchievementRecords(legacyPath),
        this.derivedFileFamilyNames(achievementPath, 'achievement-records'),
      ]);
      const emptyRecord = (store: AchievementRecordStore): boolean =>
        store.records.length === 0 && store.pins.length === 0 && store.lastNoticeAt === 0 &&
        store.auxiliary.activity.features.length === 0 && store.auxiliary.activity.settingKeys.length === 0 &&
        store.auxiliary.hours.maxStreak === 0 && store.auxiliary.calendarPeak === null;
      if (!record || record.schemaVersion !== 2 || record.generation <= 1 || !emptyRecord(record) ||
          record.legacyRecords!.length > 0 || !legacy || legacy.schemaVersion !== 1 ||
          legacy.generation <= 1 || !emptyRecord(legacy) ||
          !isDeepStrictEqual(record.legacyBoundary, {
            generation: legacy.generation, sequence: legacy.sequence,
            signature: createHash('sha256').update(JSON.stringify(legacy)).digest('hex'),
          }) || recordNames.some(name => name !== ACHIEVEMENT_RECORD_FILE && name !== ACHIEVEMENT_LEGACY_RECORD_FILE)) {
        throw new Error('local-data-clear:achievement-postcondition-failed');
      }
    } finally { await lease.release(); }
  }

  private async refreshPricing(): Promise<void> {
    try {
      const result = await fetchLatestPricing();
      this.invalidateClaudeUsagePricingCache();
      this.webviewProvider.invalidateShareCardPreview({pricingChanged:true});
      vscode.window.showInformationMessage(`${I18n.t.popup.pricingUpdated} (${result.updated})`);
      // Force a full recompute so the new prices take effect.
      void this.refreshData(true, 'pricing');
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      vscode.window.showErrorMessage(`${I18n.t.popup.pricingUpdateFailed}: ${message}`);
    }
  }

  private recordFiveHourBurnSample(usage: ClaudeApiUsageResponse | null, observedAt: number): void {
    const win = normalizeQuotaWindows(usage).find((w) => w.kind === 'session');
    if (!win || !win.resetsAt) return;
    const resetAt = Date.parse(win.resetsAt);
    if (!Number.isFinite(resetAt) || resetAt <= observedAt) return;
    this.claudeFiveHourSamples ??= [];
    this.claudeFiveHourSamples = appendClaudeFiveHourSample(this.claudeFiveHourSamples, {
      observedAt,
      usedPercent: win.utilization,
      resetAt,
    });
  }

  private getClaudeFiveHourBurn(): ClaudeFiveHourBurnEstimate | null {
    const win = normalizeQuotaWindows(this.cache.usageLimits ?? null).find((w) => w.kind === 'session');
    return computeClaudeFiveHourBurn({
      current: win,
      history: this.claudeFiveHourSamples ?? [],
      now: Date.now(),
    });
  }

  private getClaudeCredentialStatus(): ClaudeCredentialStatus | null {
    return typeof this.apiClient?.getCredentialStatus === 'function'
      ? this.apiClient.getCredentialStatus()
      : null;
  }

  private async refreshClaudeQuotaManually(): Promise<void> {
    if (this.disposed || this.localDataClearedRequiresReload) return;
    const config = this.getConfiguration();
    const limits = await this.maybeFetchUsageLimits(config, { force: true });
    if (this.disposed || this.localDataClearedRequiresReload) return;
    const pace = this.getClaudeQuotaPaceSnapshot();
    const burn = this.getClaudeFiveHourBurn();
    const credStatus = this.getClaudeCredentialStatus();
    this.statusBar.setClaudeQuotaMeta?.(burn, credStatus);
    this.statusBar.updateQuota(limits, pace);
    this.webviewProvider.setClaudeQuotaMeta?.(burn, credStatus);
    this.webviewProvider.updateQuota(limits);
    this.webviewProvider.updateQuotaPace?.(pace, this.cache.usageLimits ?? null);
    this.syncNativeUsageViews(this.getConfiguration(), true);
  }

  /** Export the token heatmap as a GitHub-profile-ready SVG (a "contribution
   * graph" of the trailing year, Claude orange). Offers to copy the Markdown
   * embed snippet. */
  private async exportHeatmap(): Promise<void> {
    const records = this.cache.records;
    if (!records || records.length === 0) {
      vscode.window.showWarningMessage(I18n.t.popup.noDataMessage);
      return;
    }
    const timeZone = I18n.getTimezone();
    const daily = ClaudeDataLoader.getDailyUsageMap(records, timeZone);
    const svg = renderHeatmapSvg(daily, {
      endDateISO: dayKeyInZone(new Date(), timeZone),
      locale: I18n.getLocale(),
    });
    const uri = await vscode.window.showSaveDialog({
      defaultUri: vscode.Uri.file(path.join(os.homedir(), 'claude-code-heatmap.svg')),
      filters: { 'SVG image': ['svg'] },
      saveLabel: 'Export heatmap',
    });
    if (!uri) {
      return;
    }
    try {
      await vscode.workspace.fs.writeFile(uri, Buffer.from(svg, 'utf8'));
    } catch (e) {
      vscode.window.showErrorMessage(`Heatmap export failed: ${(e as Error).message}`);
      return;
    }
    const copy = 'Copy Markdown embed';
    const pick = await vscode.window.showInformationMessage('Token heatmap exported.', copy);
    if (pick === copy) {
      await vscode.env.clipboard.writeText(`![Claude Code token heatmap](${path.basename(uri.fsPath)})`);
    }
  }

  /** Minimal GitHub REST call over https (the codebase avoids fetch for
   * older-runtime safety). Returns the status + raw body. */
  private githubApi(
    method: string,
    apiPath: string,
    token: string,
    body?: unknown
  ): Promise<{ status: number; body: string }> {
    return new Promise((resolve, reject) => {
      const data = body ? JSON.stringify(body) : undefined;
      const req = https.request(
        {
          hostname: 'api.github.com',
          path: apiPath,
          method,
          headers: {
            Authorization: `Bearer ${token}`,
            Accept: 'application/vnd.github+json',
            'User-Agent': 'ClaudeCodeUsage-VSCode',
            'X-GitHub-Api-Version': '2022-11-28',
            ...(data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}),
          },
          timeout: 20000,
        },
        (res) => {
          let b = '';
          res.on('data', (c) => (b += c));
          res.on('end', () => resolve({ status: res.statusCode || 0, body: b }));
        }
      );
      req.on('error', reject);
      req.on('timeout', () => req.destroy(new Error('GitHub request timed out')));
      if (data) {
        req.write(data);
      }
      req.end();
    });
  }

  /**
   * Publish one aggregate SVG to a verified public repository. v2.3.1 no
   * longer requests the broad `repo` scope: private targets fail closed and
   * retain the local SVG + Markdown path. A second modal names the exact
   * owner/repo/branch/path and create-vs-overwrite action before any PUT.
   */
  private async publishHeatmapToGitHub(): Promise<void> {
    const records = this.cache.records;
    if (!records || records.length === 0) {
      vscode.window.showWarningMessage(I18n.t.popup.noDataMessage);
      return;
    }

    const proceed = 'Continue with public-only access';
    const ok = await vscode.window.showWarningMessage(
      'Publish the token heatmap to a public GitHub repository?',
      {
        modal: true,
        detail:
          'VS Code will request the narrower public_repo permission. Private repositories are intentionally unsupported; use local SVG export there. The plugin will read repository metadata and then show the exact public repository, branch, path, create/overwrite action, and payload size before writing.',
      },
      proceed
    );
    if (ok !== proceed) {
      return;
    }

    let session: vscode.AuthenticationSession | undefined;
    try {
      session = await vscode.authentication.getSession(
        'github',
        [GITHUB_PUBLIC_REPO_SCOPE],
        { createIfNone: true },
      );
    } catch {
      vscode.window.showErrorMessage('GitHub sign-in was cancelled.');
      return;
    }
    if (!session) {
      return;
    }
    const token = session.accessToken;
    const login = session.account.label.split(/\s/)[0];
    const storedDestination = parseGitHubHeatmapDestination(
      this.context.globalState.get<unknown>(GITHUB_HEATMAP_DESTINATION_KEY),
    );

    const repo = await vscode.window.showInputBox({
      prompt: 'Public target repository (owner/name). Private repositories use local SVG export.',
      value: storedDestination?.repository ||
        this.context.globalState.get<string>('ccu.heatmapRepo') ||
        `${login}/${login}`,
      validateInput: (value) => {
        try {
          createGitHubPublishPlan(value, 'heatmap.svg');
          return undefined;
        } catch (error) {
          return error instanceof Error ? error.message : 'Use the form owner/name';
        }
      },
    });
    if (!repo) {
      return;
    }
    const filePath =
      (await vscode.window.showInputBox({
        prompt: 'File path in the repo',
        value: storedDestination?.filePath ||
          this.context.globalState.get<string>('ccu.heatmapPath') ||
          'claude-code-heatmap.svg',
      })) || '';
    if (!filePath) {
      return;
    }
    let plan;
    try {
      plan = createGitHubPublishPlan(repo, filePath);
    } catch (error) {
      vscode.window.showErrorMessage(error instanceof Error ? error.message : String(error));
      return;
    }
    const timeZone = I18n.getTimezone();
    const svg = renderHeatmapSvg(
      ClaudeDataLoader.getDailyUsageMap(records, timeZone),
      { endDateISO: dayKeyInZone(new Date(), timeZone), locale: I18n.getLocale() },
    );
    const contentB64 = Buffer.from(svg, 'utf8').toString('base64');
    const request = (
      method: 'GET' | 'PUT',
      apiPath: string,
      body?: unknown,
    ) => this.githubApi(method, apiPath, token, body);

    let preview;
    try {
      preview = await probePublicGitHubPublishTarget(plan, request);
    } catch (error) {
      vscode.window.showErrorMessage(`Heatmap publish unavailable: ${error instanceof Error ? error.message : String(error)}`);
      return;
    }

    const exactProceed = preview.action === 'update'
      ? 'Overwrite exactly this file'
      : 'Create exactly this file';
    const exact = await vscode.window.showWarningMessage(
      'Confirm the exact GitHub write',
      {
        modal: true,
        detail: githubPublishConfirmationDetail(preview, Buffer.byteLength(svg, 'utf8')),
      },
      exactProceed,
    );
    if (exact !== exactProceed) {
      return;
    }

    try {
      await vscode.window.withProgress(
        { location: vscode.ProgressLocation.Notification, title: 'Publishing heatmap to GitHub…' },
        () => publishPublicGitHubFile(preview, contentB64, request),
      );
    } catch (e) {
      vscode.window.showErrorMessage(`Heatmap publish failed: ${(e as Error).message}`);
      return;
    }

    const view = 'View on GitHub';
    const completion = await completeSuccessfulGitHubPublish(preview, {
      persistDestination: async (key, destination) => {
        await this.context.globalState.update(key, destination);
      },
      showSuccess: async () => {
        const pick = await vscode.window.showInformationMessage(
          `Heatmap published to ${preview.owner}/${preview.repository} on ${preview.branch} at ${preview.filePath}.`,
          view,
        );
        return pick === view;
      },
      showPersistenceWarning: async () => {
        await vscode.window.showWarningMessage(
          I18n.sharingWorkspace.publishPreferenceSaveWarning,
        );
      },
    });
    if (completion.openBrowser) {
      void vscode.env.openExternal(vscode.Uri.parse(preview.browserUrl));
    }
  }

  private async getAdvice(): Promise<void> {
    // The legacy command now enters the one evidence/preview/send surface. It
    // never constructs or sends an alternate free-form summary.
    this.webviewProvider.show('content');
    if (!this.settings.get<boolean>('advice.effectiveness.enabled')) {
      const picked = await vscode.window.showInformationMessage(
        I18n.t.popup.adviceEffectiveness.description,
        I18n.t.popup.settings,
      );
      if (picked === I18n.t.popup.settings) {
        vscode.commands.executeCommand('claudeCodeUsage.openSettings');
      }
    }
  }

  /**
   * Usage Optimizer round-trip (Phase 9c). Takes the user's rough draft and the
   * three optional lenses, asks the configured model to return a tightened
   * paste-ready prompt plus a settings recommendation, and parses the two
   * sections out. ONLY the pasted draft enters the sealed preview — no
   * filesystem access. A separate Send click is the sole authorization for the
   * prepared bytes to leave the machine.
   */
  /** Distinct models the user actually uses — Claude reduced to family names
   * (haiku/sonnet/opus/fable), third-party models kept as-is — so the optimizer
   * recommends from real options instead of guessing a (possibly stale) name. */
  private usedModelNames(): string[] {
    const family = (m: string): string => {
      const s = m.toLowerCase();
      if (/fable|mythos/.test(s)) {
        return 'fable';
      }
      if (/opus/.test(s)) {
        return 'opus';
      }
      if (/sonnet/.test(s)) {
        return 'sonnet';
      }
      if (/haiku/.test(s)) {
        return 'haiku';
      }
      return m;
    };
    const seen = new Set<string>();
    const out: string[] = [];
    for (const r of this.cache.records) {
      const m = r?.message?.model;
      if (!m || typeof m !== 'string') {
        continue;
      }
      const f = family(m);
      if (!seen.has(f)) {
        seen.add(f);
        out.push(f);
      }
    }
    return out.slice(0, 8);
  }

  private async prepareOptimizerRequest(
    draft: string,
    options: { resolve: boolean; distil: boolean; aesthetic: boolean },
    sourceRevision: string,
    consentGeneration: number,
  ): Promise<{ prepared?: ReturnType<typeof prepareOptimizerInvocation>; error?: string }> {
    const text = (draft || '').trim();
    if (text === '') {
      return { error: I18n.t.popup.noDataMessage };
    }

    const config = this.getConfiguration(true);
    const needsKey =
      config.adviceBackend === 'api' && (!config.adviceApiKey || config.adviceApiKey.trim() === '');
    if (needsKey) {
      return { error: I18n.t.popup.adviceNeedsKey };
    }

    const language = I18n.getLanguageName();
    const systemPrompt = buildOptimizerSystemPrompt(language, options, this.usedModelNames());

    try {
      return { prepared: prepareOptimizerInvocation({
        apiFormat: config.adviceApiFormat,
        apiUrl: config.adviceApiUrl,
        model: config.adviceModel,
        reasoningEffort: config.adviceReasoningEffort,
        systemPrompt,
        draft: text,
        sourceRevision,
        consentGeneration,
        createdAtEpochMs: Date.now(),
        timeoutMs: 90_000,
      }) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      return { error: `${I18n.t.popup.adviceFailed}: ${message}` };
    }
  }

  private loadConfiguration(): void {
    const config = this.getConfiguration();
    this.activePricingBackend = config.pricingBackend;
    setPricingBackend(config.pricingBackend);
    setCustomModelPricing(config.customModelPricing ?? '');
    this.activePricingRevision = getPricingRevision();
    this.applyFormattingConfiguration(config);
    this.statusBar.setVisibility(config.showCost, config.showContext, config.usageLimitTracking, config.statusBarMetric, config.showScopedWeekly, config.quotaFiveHourOnly, config.showResetInStatusBar, config.resetCountdownFormat, config.statusBarQuotaFormat, config.showWeeklyQuotaPace, config.codexStatusBarUsageFormat);
    this.applyStatusBarHoverOptions(config);
    this.syncCompanionSetting(config);
    this.syncNativeUsageViews(config);

    // Listen for configuration changes
    vscode.workspace.onDidChangeConfiguration(e => {
      if (e.affectsConfiguration('claudeCodeUsage')) {
        void this.handleConfigurationEvent(e);
      }
    });

    // Switching the open folder in the same window can leave the quota indicator
    // blank (it does not always restart the extension host, and the inherited
    // process state — e.g. the curl spawn cwd — can go stale). Force a fresh
    // quota fetch + refresh so it reappears without needing a new window.
    vscode.workspace.onDidChangeWorkspaceFolders(() => {
      this.releaseRecap?.dispose();
      this.cache.usageLimitsLastUpdate = new Date(0);
      this.cache.usageLimitsBackoffUntil = new Date(0);
      this.cache.usageLimitsFailStreak = 0;
      this.quotaColdRetryDone = false;
      void this.refreshData(true, 'workspace');
    });
  }

  private applyFormattingConfiguration(config: ExtensionConfig): void {
    I18n.setLanguage(config.language as any, vscode.env.language);
    I18n.setDecimalPlaces(config.decimalPlaces);
    I18n.setCurrencyDisplay(config.displayCurrency);
    I18n.setTokenDecimalPlaces(config.tokenDecimalPlaces);
    I18n.setCompactNumbers(config.compactNumbers);
    I18n.setTimezone(config.timezone);
  }

  private getConfiguration(includeAdviceSecret = false): ExtensionConfig {
    // All settings flow through SettingsStore: language and dataDirectory live
    // in VS Code config, BYOK secrets live in SecretStorage, and the rest use
    // the dashboard-managed store. Defaults come from the settings catalog.
    const s = this.settings;
    return {
      refreshInterval: s.get<number>('refreshInterval'),
      dataDirectory: s.get<string>('dataDirectory'),
      pricingBackend: s.get<'anthropic' | 'aws-bedrock-in-region'>('pricingBackend'),
      codexEnabled: s.get<boolean>('codex.enabled'),
      codexDataDirectory: s.get<string>('codex.dataDirectory'),
      codexFileWatchSeconds:
        Number(s.get<string>('codex.fileWatchSeconds') ?? '30') || 0,
      codexOptimizationEnabled: s.get<boolean>('codex.optimization.enabled'),
      antigravityEnabled: s.get<boolean>('antigravity.enabled'),
      antigravityDataDirectory: s.get<string>('antigravity.dataDirectory'),
      antigravityInferProjects: s.get<boolean>('antigravity.inferProjects'),
      antigravityFileWatchSeconds:
        Number(s.get<string>('antigravity.fileWatchSeconds') ?? '30') || 0,
      antigravityStatusMetric: s.get<'cost' | 'processed' | 'fresh' | 'output'>(
        'antigravity.statusMetric',
      ),
      antigravityQuotaEnabled: s.get<boolean>('antigravity.quota.enabled'),
      antigravityQuotaCliPath: s.get<string>('antigravity.quota.cliPath'),
      customModelPricing: s.get<string>('customModelPricing'),
      statusBarProvider: s.get<ExtensionConfig['statusBarProvider']>('statusBarProvider'),
      statusBarMultiMetric: s.get<NonNullable<ExtensionConfig['statusBarMultiMetric']>>('statusBarMultiMetric'),
      codexStatusMetric: s.get<'fresh' | 'processed' | 'output'>(
        'codex.statusMetric',
      ),
      codexStatusBarUsageFormat: s.get<string>('codex.statusBarUsageFormat'),
      language: s.get<string>('language'),
      decimalPlaces: s.get<number>('decimalPlaces'),
      displayCurrency: s.get<string>('displayCurrency'),
      tokenDecimalPlaces: s.get<number>('tokenDecimalPlaces'),
      compactNumbers: s.get<boolean>('compactNumbers'),
      releaseAnnouncements: s.get<boolean>('releaseAnnouncements'),
      enableAchievements: s.get<boolean>('enableAchievements') ?? true,
      timezone: s.get<string>('timezone'),
      showCost: s.get<boolean>('showCost'),
      showContext: s.get<boolean>('showContext'),
      contextWindowOverride: s.get<number>('contextWindowOverride'),
      statusBarMetric: s.get<'cost' | 'monthly-cost' | 'tokens'>('statusBarMetric'),
      showScopedWeekly: s.get<boolean>('showScopedWeekly'),
      showWeeklyQuotaPace: s.get<boolean>('showWeeklyQuotaPace') === true,
      showResetInStatusBar: s.get<boolean>('showResetInStatusBar'),
      quotaFiveHourOnly: s.get<boolean>('quotaFiveHourOnly'),
      resetCountdownFormat: s.get<'decimal' | 'units' | 'clock'>('resetCountdownFormat'),
      statusBarQuotaFormat: s.get<string>('statusBarQuotaFormat'),
      statusBarHoverQuickActions: s.get<boolean>('statusBarHoverQuickActions') === true,
      statusBarHoverMultiProvider: s.get<boolean>('statusBarHoverMultiProvider') === true,
      enableSidebarCompanion: s.get<boolean>('enableSidebarCompanion') === true,
      dailyBudgetUsd: Math.max(0, Number(s.get<number>('dailyBudgetUsd') ?? 0) || 0),
      monthlyBudgetUsd: Math.max(0, Number(s.get<number>('monthlyBudgetUsd') ?? 0) || 0),
      budgetAlertNotifications: s.get<boolean>('budgetAlertNotifications') === true,
      usageLimitTracking: s.get<boolean>('usageLimitTracking'),
      // Local refresh, presentation and calibration never look up credentials.
      // Only explicit advice/optimizer preparation or sending opts in.
      adviceApiKey: includeAdviceSecret ? s.get<string>('advice.apiKey') : '',
      adviceApiUrl: s.get<string>('advice.apiUrl'),
      adviceModel: s.get<string>('advice.model'),
      adviceReasoningEffort: s.get<string>('advice.reasoningEffort'),
      adviceUserContext: s.get<string>('advice.userContext'),
      // Subscription backend is not shipped this version (Anthropic 403s the
      // OAuth-token direct call) — advice/optimizer are API-only. The dormant
      // subscription transport remains in advisor.ts.
      adviceBackend: 'api',
      adviceApiFormat: s.get<'anthropic' | 'openai'>('advice.apiFormat'),
      advicePromptWindowDays: s.get<number>('advice.promptWindowDays'),
      enableContentAnalysis: s.get<boolean>('enableContentAnalysis'),
      projectGroupingMode: s.get<'git' | 'folder' | 'flat'>('projectGroupingMode'),
      fileWatchSeconds: Number(s.get<string>('fileWatchSeconds') ?? '2') || 0,
      dashboardAutoRefresh: s.get<boolean>('dashboardAutoRefresh')
    };
  }

  private codexHome(config: ExtensionConfig): string {
    return resolveCodexHome(
      config.codexDataDirectory ?? '',
      process.env,
      os.homedir(),
    );
  }

  private antigravityIndexPath(config: ExtensionConfig): string {
    const roots = resolveAntigravityRoots(config.antigravityDataDirectory);
    return antigravityIndexStoragePath(
      this.context.globalStorageUri.fsPath,
      roots,
      this.antigravitySalt,
    );
  }

  private createAntigravityProvider(config: ExtensionConfig): AntigravityProvider {
    const home = config.antigravityDataDirectory?.trim() ?? '';
    if (this.annualAntigravityHome !== undefined && this.annualAntigravityHome !== home) {
      this.webviewProvider?.invalidateAnnualSource?.('antigravity');
    }
    this.annualAntigravityHome = home;
    return new AntigravityProvider(
      {
        enabled: config.antigravityEnabled !== false,
        dataDirectory: config.antigravityDataDirectory ?? '',
        inferProjects: config.antigravityInferProjects !== false,
        indexPath: this.antigravityIndexPath(config),
        salt: this.antigravitySalt,
        quotaEnabled: config.antigravityQuotaEnabled === true,
        quotaCliPath: config.antigravityQuotaCliPath ?? '',
      },
      undefined,
      this.antigravityQuotaFetcher?.fetcher,
    );
  }

  private createCodexProvider(config: ExtensionConfig): CodexProvider {
    this.selectCodexSnapshotHome(this.codexHome(config));
    return new CodexProvider({
      enabled: config.codexEnabled,
      codexHome: this.codexHome(config),
      indexPath: codexIndexStoragePath(this.context.globalStorageUri.fsPath,
        this.codexHome(config), this.codexSalt, resolveTimeZone(config.timezone)),
      legacyIndexPath: path.join(this.context.globalStorageUri.fsPath, 'codex-index-v1.json'),
      salt: this.codexSalt,
      timeZone: resolveTimeZone(config.timezone),
      allowAchievementHourProof: config.enableAchievements !== false,
    });
  }

  private selectCodexSnapshotHome(home: string): void {
    if (this.codexSnapshotHome === home) return;
    const changed = this.codexSnapshotHome !== undefined;
    this.codexSnapshotHome = home;
    if (!changed) return;
    // A shared index checkpoint is not proof that a newly selected home owns
    // it. Wait for this provider's verified refresh before adopting it.
    this.webviewProvider?.invalidateAnnualSource?.('codex');
    this.codexSkipPersistedHydration = true;
    this.statusBar.clearCodex?.();
    this.codexPublication = undefined;
    this.nativeTimeline?.refresh();
    this.codexView = null;
    this.codexInsights = emptyCodexScopedInsights();
    this.codexAchievementRevision = undefined;
    this.codexAchievementSignals = EMPTY_CODEX_ACHIEVEMENT_SIGNALS;
    this.codexHasData = false;
    this.codexAvailable = false;
    this.codexRefreshing = false;
    this.codexProgress = null;
    this.codexProgressLastRenderedAt = 0;
    this.codexDashboardHydrated = false;
    this.codexStartupPending = false;
    this.tryProviderUiUpdate(() => this.webviewProvider.invalidateAchievementEvidence?.('codex'));
    this.providerRefreshStates.codex = { failed: false };
    delete this.deliveredRefreshStates.codex;
    this.tryProviderUiUpdate(() => this.webviewProvider.updateRefreshState?.('codex', { failed: false }));
    this.codexBackgroundState = createBackgroundWorkState({
      measurementVersion: ClaudeCodeUsageExtension.CODEX_BACKGROUND_MEASUREMENT_VERSION,
      reason: 'first-index', now: Date.now(),
    });
  }

  /** A paused dashboard still accepts explicit control feedback. Ordinary
   * polling, watchers, focus and workspace events only update host state. */
  private shouldDeliverDashboard(trigger: RefreshTrigger): boolean {
    return trigger === 'manual' || trigger === 'settings' || trigger === 'pricing' ||
      this.getConfiguration().dashboardAutoRefresh !== false;
  }

  private publishRefreshState(
    provider: UsageProvider,
    trigger: RefreshTrigger,
    force = false,
  ): void {
    if (!this.shouldDeliverDashboard(trigger)) return;
    const state = this.providerRefreshStates?.[provider];
    if (!state || (!state.failed && state.lastSuccessfulAt === undefined)) return;
    const previous = this.deliveredRefreshStates?.[provider];
    if (!force && previous?.failed === state.failed &&
      previous?.lastSuccessfulAt === state.lastSuccessfulAt) return;
    // Old/narrow provider doubles need not implement this additive contract.
    if (typeof this.webviewProvider.updateRefreshState !== 'function') return;
    const anonymous: ProviderRefreshState = {
      failed: state.failed,
      ...(state.lastSuccessfulAt !== undefined ? { lastSuccessfulAt: state.lastSuccessfulAt } : {}),
    };
    this.tryProviderUiUpdate(() => {
      this.webviewProvider.updateRefreshState(provider, anonymous);
      this.deliveredRefreshStates[provider] = anonymous;
    });
  }

  private recordRefreshState(
    provider: UsageProvider,
    failed: boolean,
    trigger: RefreshTrigger,
  ): void {
    const previous = this.providerRefreshStates[provider];
    this.providerRefreshStates[provider] = failed
      ? { ...previous, failed: true }
      : { failed: false, lastSuccessfulAt: Date.now() };
    if (previous.failed !== failed) this.nativeTimeline?.refresh();
    if (failed) {
      // Revoke award authority even when automatic panel delivery is paused.
      // Numeric display data remains the last verified snapshot.
      this.tryProviderUiUpdate(() => this.webviewProvider.invalidateAchievementEvidence?.(provider));
    }
    // A direct failed retry must reach the compact in-page feedback even when
    // the same failure was already observed by an automatic attempt.
    this.publishRefreshState(provider, trigger, failed && trigger === 'manual');
  }

  private codexDashboardProgress(): CodexDashboardProgress | null {
    const live = this.codexProgress;
    const coverage = this.codexView?.coverage;
    const state = this.codexBackgroundState;
    const historyComplete = coverage?.complete &&
      coverage.period.allTime.complete && this.codexView?.hourlyCoverage.complete;
    // A completed history stays quiet while ordinary tails/new files arrive.
    // Their counters need not match the last verified snapshot: that is new
    // activity, not another history backfill. Before a historical attempt is
    // classified, complete persisted coverage must also stay quiet.
    if (historyComplete && (!live || state.status === 'complete')) return null;
    if (!live && !this.codexRefreshing && !coverage) return null;

    let phase: CodexDashboardProgress['phase'] = 'main';
    let scannedFiles = live?.scannedFiles ?? coverage?.indexedFiles ?? 0;
    let totalFiles = live?.totalFiles ?? coverage?.totalFiles ?? 0;
    let indexedBytes = live?.indexedBytes ?? coverage?.indexedBytes ?? 0;
    let totalBytes = live?.totalBytes ?? coverage?.totalBytes ?? 0;
    const period = live?.period?.allTime ?? coverage?.period.allTime;
    const hourly = live?.hourly ?? this.codexView?.hourlyCoverage;
    if (scannedFiles >= totalFiles && indexedBytes >= totalBytes) {
      if (period && !period.complete) {
        phase = 'period';
        scannedFiles = period.migratedFiles;
        totalFiles = period.totalFiles;
        indexedBytes = period.migratedBytes;
        totalBytes = period.totalBytes;
      } else if (hourly && !hourly.complete) {
        phase = 'hourly';
        scannedFiles = hourly.indexedFiles;
        totalFiles = hourly.totalFiles;
        indexedBytes = hourly.indexedBytes;
        totalBytes = hourly.totalBytes;
      }
    }
    return {
      scannedFiles, totalFiles, indexedBytes, totalBytes, phase,
      reason: phase === 'period' ? 'period-migration'
        : phase === 'hourly' ? 'hourly-history' : state.reason,
      workState: {
        status: this.codexRefreshing && state.status === 'complete' ? 'running' : state.status,
        pausedReason: state.pausedReason,
        nextEligibleAt: state.nextEligibleAt,
      },
    };
  }

  private combinedStatusBarProviders(config: ExtensionConfig): CompanionProviderId[] | undefined {
    if (!config.statusBarProvider?.includes('+')) return undefined;
    const requested = config.statusBarProvider.split('+');
    return enabledNativeProviders(config).filter(id => requested.includes(id));
  }

  private currentStatusBarProvider(config: ExtensionConfig): CompanionProviderId {
    const selected = config.statusBarProvider;
    if (selected === 'claude' || selected === 'codex' || selected === 'antigravity') return selected;
    const combined = this.combinedStatusBarProviders(config);
    if (combined) return combined[0] ?? 'claude';
    if (this.cache.records.length > 0) return 'claude';
    if (this.codexHasData) return 'codex';
    if (this.antigravityHasData) return 'antigravity';
    return 'claude';
  }

  private applyStatusBarHoverOptions(config: ExtensionConfig): void {
    this.statusBar.setHoverOptions?.({
      quickActions: config.statusBarHoverQuickActions === true,
      multiProvider: config.statusBarHoverMultiProvider === true,
    });
  }

  private syncCompanionSetting(config: ExtensionConfig): void {
    const enabled = config.enableSidebarCompanion === true;
    this.companionView?.setEnabled(enabled);
    void vscode.commands.executeCommand('setContext', 'claudeCodeUsage.companionEnabled', enabled);
  }

  private getNativeUsageSummaries(config: ExtensionConfig) {
    return nativeUsageSummaries(config, {
      claude: this.claudeRenderSnapshot,
      claudeQuota: this.cache.usageLimits ?? null,
      claudeFiveHourBurn: () => this.getClaudeFiveHourBurn(),
      codex: this.codexView,
      antigravity: this.antigravityView,
    });
  }

  private getCompanionSnapshot(): CompanionSnapshot {
    const config = this.getConfiguration();
    const providers = this.getNativeUsageSummaries(config);
    const selected = this.currentStatusBarProvider(config);
    return {
      providers,
      activeProvider: providers.some(({ id }) => id === selected) ? selected : 'claude',
    };
  }

  private syncNativeUsageViews(config: ExtensionConfig, deliverDashboard = config.dashboardAutoRefresh !== false): void {
    if (config.statusBarHoverQuickActions || config.statusBarHoverMultiProvider) {
      const names = achievementCopyFor(I18n.getLocale()).groups;
      const providers: CompanionProviderSnapshot[] = config.statusBarHoverMultiProvider
        ? this.getNativeUsageSummaries(config)
        : enabledNativeProviders(config).map((id) => ({ id }));
      this.statusBar.setMultiProviderSummary?.(providers.map((provider) => {
        const common = { provider: provider.id, name: names[provider.id] };
        const windows = provider.quotaWindows ?? [];
        return {
          ...common,
          todayCost: provider.costLabel && provider.todayCost ? `≈${provider.todayCost}` : provider.todayCost,
          coreTokens: provider.coreTokens,
          remainingQuota: windows.length
            ? windows.map(({ label, utilization }) =>
                `${label} ${Math.round(100 - Math.max(0, Math.min(100, utilization)))}%`).join(' · ')
            : undefined,
          eta: windows.find(({ eta }) => eta)?.eta,
        };
      }));
    }
    if (config.enableSidebarCompanion === true) this.companionView?.update();
    const budgetsEnabled = config.dailyBudgetUsd > 0 || config.monthlyBudgetUsd > 0;
    const notify = config.budgetAlertNotifications === true && !this.disposed && this.windowActivity.focused;
    if (!notify && !(budgetsEnabled && deliverDashboard)) return;

    const summary = summarizeBudgetSpend(config.timezone, budgetsEnabled ? {
      claude: this.claudeRenderSnapshot?.dailyForAllTime,
      claudeTimeZone: this.cache.claudeIndex?.timeZone,
      codex: config.codexEnabled ? this.codexView : null,
      antigravity: config.antigravityEnabled !== false ? this.antigravityView : null,
    } : {});
    if (budgetsEnabled && deliverDashboard) {
      this.webviewProvider.setBudgetSummary?.({
        dailySpentUsd: summary.dailySpentUsd,
        monthlySpentUsd: summary.monthlySpentUsd,
        dailyPricing: summary.dailyPricing,
        monthlyPricing: summary.monthlyPricing,
        includesEstimatedEquivalent: summary.includesEstimatedEquivalent,
      });
    }
    if (notify) this.maybeNotifyBudgetAndQuotaAlerts(config, summary);
  }

  private maybeNotifyBudgetAndQuotaAlerts(
    config: ExtensionConfig,
    summary: { dailySpentUsd: number; monthlySpentUsd: number; dayKey: string; monthKey: string },
  ): void {
    const now = Date.now();
    const { popup, providers, dashboardNavigation: nav } = I18n.t;
    const quotaWindows: BudgetQuotaWindowInput[] = [];
    if (config.usageLimitTracking) {
      for (const w of liveQuotaWindows(normalizeQuotaWindows(this.cache.usageLimits), now)) {
        if (w.kind !== 'session' && w.kind !== 'weekly_all') continue;
        const resetsAt = Date.parse(w.resetsAt);
        if (!Number.isFinite(resetsAt)) continue;
        quotaWindows.push({
          provider: 'claude',
          windowKey: w.kind === 'session' ? '5h' : 'wk',
          windowLabel: w.kind === 'session' ? popup.quota5h : popup.quotaWeekly,
          usedPercent: w.utilization,
          resetsAt,
        });
      }
      if (config.codexEnabled && this.codexView?.limit) {
        for (const w of visibleCodexQuotaWindows(this.codexView.limit, now)) {
          quotaWindows.push({
            provider: 'codex',
            windowKey: String(w.windowMinutes ?? w.label ?? 'quota'),
            windowLabel: w.windowMinutes === 300
              ? popup.quota5h
              : w.windowMinutes === 10_080
                ? popup.quotaWeekly
                : codexQuotaWindowLabel(w.windowMinutes, w.label),
            usedPercent: w.usedPercent,
            resetsAt: w.resetsAt,
          });
        }
      }
    }
    if (config.antigravityEnabled !== false && config.antigravityQuotaEnabled === true && this.antigravityView?.limits) {
      for (const limit of this.antigravityView.limits) {
        for (const w of visibleAntigravityQuotaWindows(limit.windows)) {
          quotaWindows.push({
            provider: 'antigravity',
            windowKey: `${limit.limitName ?? 'pool'}:${w.windowMinutes ?? w.label ?? 'quota'}`,
            windowLabel: limit.limitName ? `${limit.limitName} (${w.label ?? ''})`.trim() : (w.label ?? popup.quotaLimit),
            usedPercent: w.usedPercent,
            resetsAt: w.resetsAt,
          });
        }
      }
    }

    const alerts = evaluatePendingAlerts(
      {
        dailyBudgetUsd: config.dailyBudgetUsd,
        monthlyBudgetUsd: config.monthlyBudgetUsd,
        notificationsEnabled: true,
        dailySpentUsd: summary.dailySpentUsd,
        monthlySpentUsd: summary.monthlySpentUsd,
        dayKey: summary.dayKey,
        monthKey: summary.monthKey,
        now,
        resetFormat: config.resetCountdownFormat,
        quotaWindows,
        claudeFiveHourBurn: this.getClaudeFiveHourBurn(),
      },
      this.firedBudgetQuotaAlerts,
    );
    const providerTitle = {
      claude: providers.claude,
      codex: providers.codexBeta,
      antigravity: providers.antigravityBeta,
    } as const;
    for (const alert of alerts) {
      let text = '';
      if (alert.kind === 'daily-budget' && alert.spentUsd !== undefined && alert.limitUsd !== undefined) {
        text = nav.alertDailyBudget
          .replace('{percent}', String(alert.percent ?? 0))
          .replace('{spent}', I18n.formatCurrency(alert.spentUsd))
          .replace('{limit}', I18n.formatCurrency(alert.limitUsd));
      } else if (alert.kind === 'monthly-budget' && alert.spentUsd !== undefined && alert.limitUsd !== undefined) {
        text = nav.alertMonthlyBudget
          .replace('{percent}', String(alert.percent ?? 0))
          .replace('{spent}', I18n.formatCurrency(alert.spentUsd))
          .replace('{limit}', I18n.formatCurrency(alert.limitUsd));
      } else if (alert.kind === 'quota-window' && alert.provider) {
        text = nav.alertQuotaHigh
          .replace('{provider}', providerTitle[alert.provider])
          .replace('{window}', alert.windowLabel ?? '')
          .replace('{percent}', String(alert.percent ?? 0));
      } else if (alert.kind === 'quota-eta' && alert.provider && alert.etaText) {
        text = nav.alertQuotaEta
          .replace('{provider}', providerTitle[alert.provider])
          .replace('{window}', alert.windowLabel ?? '5h')
          .replace('{eta}', alert.etaText);
      }
      if (!text) continue;
      const openBtn = nav.alertOpenDashboard;
      void vscode.window.showWarningMessage(text, openBtn).then((pick) => {
        if (pick === openBtn) {
          this.webviewProvider.show();
        }
      });
    }
  }

  private async exportUsageDataCommand(): Promise<void> {
    const { popup, dashboardNavigation: nav, providers } = I18n.t;
    const datasetPick = await vscode.window.showQuickPick<
      vscode.QuickPickItem & { value: UsageExportDataset }
    >([
      { label: popup.dailyBreakdown, value: 'daily' },
      { label: popup.sessions, value: 'sessions' },
      { label: popup.projects, value: 'projects' },
      { label: providers.compare, value: 'compare' },
    ]);
    if (!datasetPick) return;
    const formatPick = await vscode.window.showQuickPick<
      vscode.QuickPickItem & { value: UsageExportFormat }
    >([
      { label: nav.exportCsv, value: 'csv' },
      { label: nav.exportJson, value: 'json' },
    ]);
    if (!formatPick) return;
    await this.webviewProvider.exportUsageDataInteractive(datasetPick.value, formatPick.value);
  }

  private syncProviderUi(
    trigger: RefreshTrigger = 'settings',
    options?: { skipDashboard?: boolean },
  ): void {
    const config = this.getConfiguration();
    if (config.showWeeklyQuotaPace === true && config.usageLimitTracking) {
      const pace = this.getClaudeQuotaPaceSnapshot();
      this.statusBar.setClaudeQuotaMeta?.(this.getClaudeFiveHourBurn(), null);
      this.statusBar.updateQuota(this.cache.usageLimits ?? null, pace);
      this.webviewProvider.updateQuotaPace?.(pace, this.cache.usageLimits ?? null);
    }
    const claudeHasData = this.cache.records.length > 0;
    // This non-rendering handoff revokes prepared handles when the verified
    // source revision or consent changes, including while the page is paused.
    this.tryProviderUiUpdate(() => this.webviewProvider.updateAdviceEffectivenessData(
      this.buildAdviceEffectivenessProviderStates(config),
    ));
    const combined = this.combinedStatusBarProviders(config);
    const selected = combined ?? [this.currentStatusBarProvider(config)];
    if (selected.includes('codex')) {
      if (this.codexView) {
        this.statusBar.updateCodex(
          this.codexView.today,
          config.codexStatusMetric,
          this.codexView.limit,
          projectCodexQuotaPaceSource({enabled: config.showWeeklyQuotaPace === true && config.usageLimitTracking,
            snapshot: this.codexView.limit}),
        );
      } else {
        this.statusBar.clearCodex?.();
      }
    }
    if (selected.includes('antigravity')) {
      if (this.antigravityView) {
        this.statusBar.updateAntigravity?.(
          this.antigravityView,
          config.antigravityStatusMetric ?? 'cost',
          this.antigravityView.limits,
          this.antigravityView.limit,
        );
      } else {
        this.statusBar.clearAntigravity?.();
      }
    }
    if (combined) {
      this.statusBar.setMultiProviderDisplay(combined, config.statusBarMultiMetric ?? 'weekly');
    } else {
      this.statusBar.setProvider(selected[0]);
    }

    // A display-only checkpoint must not consume a paused dashboard's one
    // startup delivery before the worker returns current achievement data.
    if (trigger === 'startup') {
      if (!this.codexDashboardHydrated && (this.codexRefreshing || this.codexView)) this.codexStartupPending = true;
      if (!this.antigravityDashboardHydrated && (this.antigravityRefreshing || this.antigravityView)) this.antigravityStartupPending = true;
    }
    const codexReady = this.codexView && (config.enableAchievements !== true ||
      (!this.codexRefreshing && this.codexView.currentManifestVerified && this.codexView.coverage.complete &&
       this.codexView.periodCoverage.allTime.complete));
    const antigravityReady = this.antigravityView && !this.antigravityRefreshing &&
      (config.enableAchievements !== true || (this.antigravitySnapshotVerified && this.antigravityView.coverage.complete));
    const initialHydration = Boolean((this.codexStartupPending && codexReady) ||
      (this.antigravityStartupPending && antigravityReady));
    const deliverDashboard = !options?.skipDashboard && (initialHydration || this.shouldDeliverDashboard(trigger));
    this.syncNativeUsageViews(config, deliverDashboard);
    if (!deliverDashboard) return;
    const hasAntigravityUpdate = typeof this.webviewProvider.updateAntigravityData === 'function';
    this.webviewProvider.updateProviderData(this.codexView, this.codexInsights, {
      claude: claudeHasData,
      codex: this.codexAvailable,
      codexData: this.codexHasData,
      codexLoading: this.codexRefreshing,
      codexProgress: this.codexDashboardProgress(),
    }, this.codexView ? this.codexAchievementSignals : undefined,
    !this.providerRefreshStates.codex.failed,
    hasAntigravityUpdate ? { deferRender: true } : undefined);
    if (codexReady) {
      this.codexDashboardHydrated = true;
      this.codexStartupPending = false;
    }
    if (antigravityReady) {
      this.antigravityDashboardHydrated = true;
      this.antigravityStartupPending = false;
    }
    if (hasAntigravityUpdate) this.publishAntigravityData();
    if (trigger === 'settings' || trigger === 'pricing') {
      this.publishRefreshState('claude', trigger);
      this.publishRefreshState('codex', trigger);
      this.publishRefreshState('antigravity', trigger);
    }
  }

  private publishAntigravityData(): void {
    this.webviewProvider.updateAntigravityData(
      this.antigravityView,
      {
        antigravity: this.antigravityAvailable,
        antigravityData: this.antigravityHasData,
        antigravityLoading: this.antigravityRefreshing,
        antigravityProgress: this.antigravityProgress,
      },
      this.antigravitySnapshot,
      (!this.antigravitySnapshot || this.antigravitySnapshotVerified) && !this.providerRefreshStates.antigravity.failed,
    );
  }

  private tryProviderUiUpdate(update: () => void): void {
    try {
      update();
    } catch {
      // Never forward arbitrary renderer errors or repeat a diagnostic flood.
      // Provider/index work remains authoritative even if its view is broken.
      if (!this.providerUiSyncFailureReported) {
        this.providerUiSyncFailureReported = true;
        try {
          this.outputChannel.appendLine('refresh: provider-ui-sync-failed=1; refresh remains available');
        } catch { /* The output channel may already have been disposed. */ }
      }
    }
  }

  private syncProviderUiSafely(trigger: RefreshTrigger = 'settings'): void {
    this.tryProviderUiUpdate(() => this.syncProviderUi(trigger));
  }

  /**
   * Build the default-off experimental evidence view from narrow, numeric
   * inputs already materialized by each provider index. Neither provider
   * adapter accepts records, paths, session IDs, or prompt bodies.
   */
  private buildAdviceEffectivenessProviderStates(
    config: ExtensionConfig,
  ): AdviceEffectivenessProviderStates {
    if (!this.settings.get<boolean>('advice.effectiveness.enabled')) {
      return {};
    }
    const states: AdviceEffectivenessProviderStates = {};
    const now = Date.now();
    const generatedAt = new Date(now).toISOString();
    const epochDay = Math.floor(now / 86_400_000);
    const windowDays = Math.max(1, Math.round(config.advicePromptWindowDays));

    try {
      const materialized = claudeUsageDashboardSnapshot(this.cache.claudeIndex, {
        now: new Date(now),
        adviceWindowDays: windowDays,
      });
      const adviceWindow = materialized.adviceWindow;
      if (adviceWindow && adviceWindow.aggregate.messageCount > 0) {
        const aggregate = buildAdviceAggregateSnapshot(
          adviceWindow.aggregate,
          'overall',
          windowDays,
        );
        const framework = this.cache.contentAnalysis?.frameworkOverhead;
        const adapted = adaptClaudeAdvice({
          adviceId: `advice-claude-${windowDays}d-${epochDay}`,
          generatedAt,
          locale: I18n.getLocale(),
          aggregate,
          sessionSummary: {
            scope: 'overall',
            windowDays,
            totalSessions: adviceWindow.totalSessions,
            longSessionCount: adviceWindow.longSessionCount,
            largeContextSessionCount: adviceWindow.largeContextSessionCount,
          },
          ...(framework
            ? {
                frameworkOverhead: {
                  frameworkEstimatedTokens: framework.frameworkEstimatedTokens,
                  observedInputEstimatedTokens: framework.observedInputEstimatedTokens,
                  classifiedEvents: framework.classifiedEvents,
                },
              }
            : {}),
        });
        if (adapted.ok) {
          states.claude = {
            provider: 'claude',
            contract: adapted.value.contract,
            remotePreviewEligible: adapted.value.remoteEvidenceEligible,
            aggregate: adapted.value.aggregate,
            userContext: config.adviceUserContext,
            promptSamples: selectAdvicePromptSamples(
              this.cache.contentAnalysis?.recentPrompts ?? [],
              now,
              windowDays,
            ),
          };
        }
      }
    } catch {
      // Conservative degradation: omit the experimental Claude state.
    }

    try {
      const view = this.codexView;
      if (view) {
        const behavior = view.behaviorScopes.last30Days;
        const adapted = adaptCodexLocalAdvice({
          adviceId: `advice-codex-30d-${epochDay}`,
          generatedAt,
          locale: I18n.getLocale(),
          scope: '30d',
          insights: this.codexInsights.last30Days,
          behavior: {
            childFreshShare: behavior.childFreshShare,
            approvalReviewerFreshShare: behavior.approvalReviewerFreshShare,
            highEffortFreshShare: behavior.highEffortFreshShare,
            processedToFreshRatio: behavior.processedToFreshRatio,
            cacheShare: behavior.cacheShare,
            postPatchToolCallsPerPatchCall: behavior.postPatchToolCallsPerPatchCall,
          },
          quality: {
            indexComplete: view.coverage.complete,
            identityComplete: view.coverage.identity.complete,
            periodComplete: view.periodCoverage.last30Days.complete,
            qualityFlags: view.qualityFlags.map((flag) => flag.flag),
          },
        });
        if (adapted.ok) {
          states.codex = {
            provider: 'codex',
            contract: adapted.value.contract,
            remotePreviewEligible: adapted.value.remoteEvidenceEligible,
            promptSamples: [],
          };
        }
      }
    } catch {
      // Existing Codex local recommendations remain authoritative on failure.
    }
    return states;
  }

  private codexHistoricalWorkPending(snapshot: CodexProviderSnapshot | null): boolean {
    if (!snapshot) return true;
    const coverage = snapshot.coverage;
    // Identity completeness describes ambiguous duplicate groups, not a
    // resumable cursor. Retrying cannot settle that quality warning; actual
    // migration work is represented by main, period and hourly coverage.
    return !coverage.complete ||
      !coverage.period.allTime.complete ||
      !snapshot.hourlyCoverage?.complete ||
      (this.getConfiguration().enableAchievements !== false &&
        snapshot.outputHourProof?.complete === false &&
        (snapshot.outputHourProof.backfillableFiles === undefined ||
          snapshot.outputHourProof.backfillableFiles > 0));
  }

  private codexIndexGeneration(snapshot: CodexProviderSnapshot | null): number | null {
    return snapshot?.indexGeneration ?? null;
  }

  private codexBackgroundReason(snapshot: CodexProviderSnapshot | null): BackgroundWorkReason {
    if (!snapshot || snapshot.coverage.totalFiles === 0) return 'first-index';
    if (!snapshot.coverage.complete) return 'history-backfill';
    if (!snapshot.coverage.period.allTime.complete) return 'period-migration';
    if (!snapshot.hourlyCoverage?.complete) return 'hourly-history';
    return 'history-backfill';
  }

  private codexBackgroundProgress(snapshot: CodexProviderSnapshot): BackgroundWorkState['progress'] {
    const main = snapshot.coverage;
    const period = main.period.allTime;
    const hourly = snapshot.hourlyCoverage;
    const hourProof = this.getConfiguration().enableAchievements !== false
      ? snapshot.outputHourProof : undefined;
    return {
      completedUnits: main.indexedFiles + period.migratedFiles + (hourly?.indexedFiles ?? 0) +
        (hourProof?.provenFiles ?? 0),
      totalUnits: main.totalFiles + period.totalFiles + (hourly?.totalFiles ?? 0) +
        (hourProof?.totalFiles ?? 0),
      completedBytes: main.indexedBytes + period.migratedBytes + (hourly?.indexedBytes ?? 0),
      totalBytes: main.totalBytes + period.totalBytes + (hourly?.totalBytes ?? 0),
    };
  }

  private async saveCodexBackgroundState(): Promise<void> {
    const snapshot: BackgroundWorkState = {
      ...this.codexBackgroundState,
      progress: { ...this.codexBackgroundState.progress },
    };
    const previous = this.codexBackgroundStateWrite;
    const write = previous
      .catch(() => undefined)
      .then(() => this.context.globalState.update(
        ClaudeCodeUsageExtension.CODEX_BACKGROUND_WORK_STATE_KEY,
        snapshot,
      ));
    this.codexBackgroundStateWrite = write;
    await write;
  }

  private trackResourceStop(stop: Promise<unknown>): void {
    let tracked!: Promise<void>;
    tracked = stop
      .then(() => undefined)
      .catch((error: unknown) => {
        this.resourceStopFailure ??= error;
        throw error;
      })
      .finally(() => this.pendingResourceStops.delete(tracked));
    this.pendingResourceStops.add(tracked);
    // The owning lifecycle later drains and reports the failure. Attaching a
    // handler here prevents a fire-and-forget watcher close from becoming an
    // unhandled rejection before disposal reaches that drain point.
    void tracked.catch(() => undefined);
  }

  private async drainResourceStops(): Promise<void> {
    while (this.pendingResourceStops.size > 0) {
      await Promise.allSettled([...this.pendingResourceStops]);
    }
    if (this.resourceStopFailure) {
      const failure = this.resourceStopFailure;
      this.resourceStopFailure = null;
      throw failure;
    }
  }

  private async runAdviceNetwork<T>(
    request: (signal: AbortSignal) => Promise<T>,
    surface: 'advice' | 'optimizer' = 'advice',
  ): Promise<T> {
    if (this.disposed) {
      throw new Error('Extension is disposed');
    }
    const controller = new AbortController();
    const lease = this.resourceOwnership.register({
      kind: 'network',
      capability: 'advice-personalization',
      scope: 'advice',
      creator: 'advice-runtime',
      stopConditions: [
        'settled',
        'cancelled',
        'feature-disabled',
        'extension-dispose',
        'settings-change',
      ],
      boundedException: 'none',
    });
    let markSettled!: () => void;
    const settled = new Promise<void>((resolve) => {
      markSettled = resolve;
    });
    this.activeAdviceNetworks.set(controller, { lease, settled, surface });
    try {
      return await request(controller.signal);
    } finally {
      this.activeAdviceNetworks.delete(controller);
      markSettled();
      if (lease.active) {
        await lease.stop(controller.signal.aborted ? 'cancelled' : 'settled', () => undefined);
      }
    }
  }

  private async cancelAdviceNetworks(
    condition: Extract<
      ResourceStopCondition,
      'cancelled' | 'feature-disabled' | 'extension-dispose' | 'settings-change'
    >,
    surface?: 'advice' | 'optimizer',
  ): Promise<void> {
    const active = [...this.activeAdviceNetworks.entries()]
      .filter(([, operation]) => surface === undefined || operation.surface === surface);
    await Promise.all(active.map(async ([controller, operation]) => {
      const { lease, settled } = operation;
      if (lease.active) {
        await lease.stop(condition, async () => {
          controller.abort();
          await settled;
        });
      }
      this.activeAdviceNetworks.delete(controller);
    }));
  }

  private async cancelQuotaNetworks(
    condition: Extract<
      ResourceStopCondition,
      | 'cancelled'
      | 'window-blur'
      | 'feature-disabled'
      | 'extension-dispose'
      | 'settings-change'
      | 'profile-change'
    >,
  ): Promise<void> {
    // Ownership extends to queued persistence even after transport settles.
    this.quotaObservationGeneration = (this.quotaObservationGeneration ?? 0) + 1;
    const active = [...this.activeQuotaNetworks.entries()];
    await Promise.all(active.map(async ([controller, operation]) => {
      const { lease, settled } = operation;
      if (lease.active) {
        await lease.stop(condition, async () => {
          controller.abort();
          await settled;
        });
      }
      this.activeQuotaNetworks.delete(controller);
    }));
  }

  private createOwnedRefreshDebounce(
    scope: 'claude' | 'codex' | 'antigravity',
  ): QuietDebounce {
    return new QuietDebounce(
      (callback, ms) => {
        if (this.disposed) {
          return undefined as unknown as NodeJS.Timeout;
        }
        let timer!: NodeJS.Timeout;
        timer = setTimeout(() => {
          const lease = this.debounceTimerLeases.get(timer);
          this.debounceTimerLeases.delete(timer);
          if (lease?.active) {
            this.trackResourceStop(lease.stop('settled', () => undefined));
          }
          if (!this.disposed) callback();
        }, ms);
        const lease = this.resourceOwnership.register({
          kind: 'timer',
          capability: 'refresh',
          scope,
          creator: 'refresh-coordinator',
          stopConditions: [
            'settled',
            'cancelled',
            'window-blur',
            'feature-disabled',
            'extension-dispose',
            'settings-change',
          ],
          boundedException: 'none',
        });
        this.debounceTimerLeases.set(timer, lease);
        return timer;
      },
      (timer) => {
        if (!timer) return;
        const lease = this.debounceTimerLeases.get(timer);
        this.debounceTimerLeases.delete(timer);
        if (lease?.active) {
          this.trackResourceStop(lease.stop('cancelled', () => clearTimeout(timer)));
        }
        else clearTimeout(timer);
      },
    );
  }

  private scheduleQuotaColdRetry(): void {
    if (
      this.disposed ||
      this.quotaColdRetryTimer ||
      !this.windowActivity.focused ||
      !this.getConfiguration().usageLimitTracking
    ) {
      return;
    }
    this.quotaColdRetryTimer = setTimeout(() => {
      const lease = this.quotaColdRetryTimerLease;
      this.quotaColdRetryTimer = undefined;
      this.quotaColdRetryTimerLease = undefined;
      if (lease?.active) {
        this.trackResourceStop(lease.stop('settled', () => undefined));
      }
      if (
        this.disposed ||
        !this.windowActivity.focused ||
        !this.getConfiguration().usageLimitTracking
      ) {
        return;
      }
      void this.maybeFetchUsageLimits(this.getConfiguration()).then((retry) => {
        if (retry) {
          const burn = this.getClaudeFiveHourBurn();
          const credStatus = this.getClaudeCredentialStatus();
          this.statusBar.setClaudeQuotaMeta?.(burn, credStatus);
          this.statusBar.updateQuota(retry, this.getClaudeQuotaPaceSnapshot());
          this.webviewProvider.setClaudeQuotaMeta?.(burn, credStatus);
          this.webviewProvider.updateQuota(retry);
          this.webviewProvider.updateQuotaPace?.(this.getClaudeQuotaPaceSnapshot(), this.cache.usageLimits ?? null);
          this.syncNativeUsageViews(this.getConfiguration());
        }
      });
    }, 8_000);
    this.quotaColdRetryTimerLease = this.resourceOwnership.register({
      kind: 'timer',
      capability: 'quota',
      scope: 'claude',
      creator: 'refresh-coordinator',
      stopConditions: [
        'settled',
        'window-blur',
        'feature-disabled',
        'extension-dispose',
        'settings-change',
        'profile-change',
      ],
      boundedException: 'none',
    });
  }

  private stopQuotaColdRetry(
    condition: Extract<
      ResourceStopCondition,
      | 'window-blur'
      | 'feature-disabled'
      | 'extension-dispose'
      | 'settings-change'
      | 'profile-change'
    >,
  ): void {
    const timer = this.quotaColdRetryTimer;
    const lease = this.quotaColdRetryTimerLease;
    this.quotaColdRetryTimer = undefined;
    this.quotaColdRetryTimerLease = undefined;
    if (timer) {
      if (lease?.active) {
        this.trackResourceStop(lease.stop(condition, () => clearTimeout(timer)));
      }
      else clearTimeout(timer);
    }
  }

  private takeCodexRefreshDiagnosticContext(): CodexRefreshDiagnosticContext {
    const context = {
      watcherEvents: this.codexWatcherEventsSinceRefresh ?? 0,
      coalescedTriggers: this.codexCoalescedTriggersSinceRefresh ?? 0,
    };
    this.codexWatcherEventsSinceRefresh = 0;
    this.codexCoalescedTriggersSinceRefresh = 0;
    return context;
  }

  private async refreshCodexData(trigger: RefreshTrigger, calibration?: AchievementCalibrationRefresh): Promise<void> {
    if (
      this.disposed ||
      this.localDataClearedRequiresReload ||
      this.codexRefreshSuspensionDepth > 0
    ) return;
    if (calibration && (!calibration.current() || this.codexRefreshDrain)) return;
    const request = this.codexRefreshGate.request(false, trigger);
    if (request === null) {
      this.codexCoalescedTriggersSinceRefresh += 1;
      await (this.codexRefreshDrain ?? Promise.resolve());
      return;
    }

    const drain = Promise.resolve().then(() => this.drainCodexRefreshes(request, calibration));
    this.codexRefreshDrain = drain;
    try {
      await drain;
    } finally {
      if (this.codexRefreshDrain === drain) {
        this.codexRefreshDrain = null;
      }
    }
  }

  private async drainCodexRefreshes(initial: RefreshRequest, calibration?: AchievementCalibrationRefresh): Promise<void> {
    let request: RefreshRequest | null = initial;
    try {
      while (request !== null) {
        if (
          this.disposed ||
          this.localDataClearedRequiresReload ||
          this.codexRefreshSuspensionDepth > 0
        ) break;
        await this.runScheduledCodexRefresh(request.trigger, calibration);
        calibration = undefined;
        request = this.codexRefreshGate.complete();
      }
    } finally {
      // If lifecycle work throws or disposal interrupts a queued follow-up,
      // drain the gate without starting more provider work. A later explicit
      // refresh must always be able to acquire a fresh single-flight.
      while (request !== null) {
        request = this.codexRefreshGate.complete();
      }
    }
  }

  private async runScheduledCodexRefresh(trigger: RefreshTrigger, calibration?: AchievementCalibrationRefresh): Promise<void> {
    const generation = this.configurationGeneration;
    try {
      await this.waitForCodexProviderRetirements();
    } catch {
      if (!this.disposed && !this.localDataClearedRequiresReload &&
        generation === this.configurationGeneration && this.codexRefreshSuspensionDepth === 0) {
        this.recordRefreshState('codex', true, trigger);
        this.syncProviderUiSafely(trigger);
      }
      return;
    }
    if (
      this.disposed ||
      this.localDataClearedRequiresReload ||
      this.codexRefreshSuspensionDepth > 0 ||
      generation !== this.configurationGeneration || (calibration && !calibration.current())
    ) return;
    const diagnosticContext = this.takeCodexRefreshDiagnosticContext();
    const provider = this.codexProvider;
    const operation = this.runCodexRefresh(trigger, diagnosticContext, calibration);
    this.activeCodexRefreshes.add(operation);
    try {
      await operation;
    } catch {
      if (calibration) calibration.accepted = false;
      if (this.disposed || generation !== this.configurationGeneration ||
        provider !== this.codexProvider) return;
      this.codexRefreshing = false;
      this.codexProgress = null;
      this.codexProgressLastRenderedAt = 0;
      this.recordRefreshState('codex', true, trigger);
      this.outputChannel.appendLine(
        formatCodexIndexDiagnostic({
          trigger,
          outcome: 'error',
          failureCode: 'refresh-failed',
          watcherEvents: diagnosticContext.watcherEvents,
          coalescedTriggers: diagnosticContext.coalescedTriggers,
          backfillMode: 'unknown',
          workerMode: 'unknown',
          coverageSource: 'unknown',
          indexedFiles: null,
          totalFiles: null,
          indexedBytes: null,
          totalBytes: null,
          periodMigratedBytes: null,
          periodTotalBytes: null,
          migrationPending: null,
          indexRecovery: null,
          bodyReads: null,
          failedFiles: null,
          metadataMs: null,
          parseMs: null,
          qualityFlags: { 'refresh-failed': 1 },
        }),
      );
      this.syncProviderUiSafely(trigger);
    } finally {
      this.activeCodexRefreshes.delete(operation);
    }
  }

  private async cancelCodexProviderAndWait(provider = this.codexProvider): Promise<void> {
    const lifecycleProvider = provider as CodexProvider & {
      cancelAndWait?: () => Promise<void>;
    };
    if (typeof lifecycleProvider.cancelAndWait === 'function') {
      await lifecycleProvider.cancelAndWait();
      return;
    }
    // Retains compatibility with narrow provider doubles while production
    // always uses the awaitable Codex provider lifecycle.
    provider.cancel();
  }

  private getMultiWindowCoordinator(): MultiWindowCoordinator {
    if (!this.multiWindowCoordinator) {
      this.multiWindowCoordinator = new MultiWindowCoordinator();
    }
    return this.multiWindowCoordinator;
  }

  private async runCodexRefresh(
    trigger: RefreshTrigger,
    diagnosticContext = this.takeCodexRefreshDiagnosticContext(),
    calibration?: AchievementCalibrationRefresh,
  ): Promise<void> {
    if (this.disposed) return;
    let ownedBackfillLease: ResourceLease | undefined;
    let ownedWorkerLease: ResourceLease | undefined;
    let workerStoppedSafely = false;
    let producerResultCommitted = false;
    let continueHistoricalWork = false;
    const workerMode = codexRefreshProfileForTrigger(trigger);
    const config = this.getConfiguration();
    const provider = this.codexProvider;
    const generation = this.configurationGeneration;
    const achievementGeneration = this.achievementCalibrationGeneration ?? 0;
    const home = this.codexHome(config);
    const ownsCurrentSourceBase = () => !this.disposed && !this.clearingAllLocalData &&
      !this.localDataClearedRequiresReload && provider === this.codexProvider &&
      generation === this.configurationGeneration && home === this.codexHome(this.getConfiguration()) &&
      (!calibration || ((this.achievementCalibrationGeneration ?? 0) === achievementGeneration &&
        this.getConfiguration().enableAchievements !== false && (calibration.sourceCurrent?.() ?? true)));
    const ownsCurrentSource = () => ownsCurrentSourceBase() && (!calibration || calibration.current());
    // Used only after the producer has returned, never to admit another scan.
    const ownsProducedResult = () => ownsCurrentSourceBase() &&
      (producerResultCommitted || !calibration || calibration.current());
    this.selectCodexSnapshotHome(this.codexHome(config));
    try {
      if (!config.codexEnabled) {
        await this.cancelCodexProviderAndWait(provider);
        if (!ownsCurrentSource()) return;
        if (this.codexBackfillLease?.active) {
          await this.codexBackfillLease.stop('feature-disabled', () => undefined);
          if (!ownsCurrentSource()) return;
        }
        this.codexBackfillLease = undefined;
        if (this.codexWorkerLease?.active) {
          await this.codexWorkerLease.stop('feature-disabled', () => undefined);
          if (!ownsCurrentSource()) return;
        }
        this.codexWorkerLease = undefined;
        this.codexView = null;
        this.codexInsights = emptyCodexScopedInsights();
        this.codexAvailable = false;
        this.codexHasData = false;
        this.codexRefreshing = false;
        this.codexProgress = null;
        this.codexProgressLastRenderedAt = 0;
        this.tryProviderUiUpdate(() => this.webviewProvider.invalidateAchievementEvidence?.('codex'));
        return;
      }
      const available = await provider.isAvailable();
      if (!ownsCurrentSource()) return;
      this.codexAvailable = available || Boolean(this.codexView);
      if (!available) {
        // Availability can fail transiently. Keep the last verified subtotal
        // until an explicit provider/configuration change replaces its owner.
        if (this.codexView || trigger === 'manual') this.recordRefreshState('codex', true, trigger);
        this.codexRefreshing = false;
        this.codexProgress = null;
        this.codexProgressLastRenderedAt = 0;
        return;
      }
      this.codexRefreshing = true;
      this.codexProgress = null;
      this.codexProgressLastRenderedAt = 0;
      this.syncProviderUiSafely(trigger);
      this.codexCheckpointHydrationLastAttemptAt = Date.now();
      const persisted = this.codexSkipPersistedHydration ? null : await provider.loadPersistedSnapshot();
      if (!ownsCurrentSource()) {
        return;
      }
      if (persisted) {
        if (!this.codexView) this.applyCodexSnapshot(persisted);
        if (this.codexBackgroundState.indexGeneration !== this.codexIndexGeneration(persisted) ||
          (this.codexBackgroundState.status === 'complete' && this.codexHistoricalWorkPending(persisted))) {
          this.codexBackgroundState = createBackgroundWorkState({
            measurementVersion:
              ClaudeCodeUsageExtension.CODEX_BACKGROUND_MEASUREMENT_VERSION,
            reason: this.codexBackgroundReason(persisted),
            now: Date.now(),
            progress: this.codexBackgroundProgress(persisted),
            indexGeneration: this.codexIndexGeneration(persisted),
          });
          await this.saveCodexBackgroundState();
          if (!ownsCurrentSource()) return;
        }
        this.syncProviderUiSafely(trigger);
      }
      if (!persisted && this.codexBackgroundState.status === 'complete') {
        this.codexBackgroundState = createBackgroundWorkState({
          measurementVersion:
            ClaudeCodeUsageExtension.CODEX_BACKGROUND_MEASUREMENT_VERSION,
          reason: 'first-index',
          now: Date.now(),
          indexGeneration: null,
        });
        await this.saveCodexBackgroundState();
        if (!ownsCurrentSource()) return;
      }
      const historicalPending = this.codexHistoricalWorkPending(persisted);
      let historicalAttempt = false;
      if (historicalPending) {
        const started = beginBackgroundWork(this.codexBackgroundState, {
          trigger: trigger === 'manual' ? 'manual' : 'automatic',
          now: Date.now(),
          reason: this.codexBackgroundReason(persisted),
        });
        this.codexBackgroundState = started.state;
        historicalAttempt = started.started;
        try {
          await this.saveCodexBackgroundState();
          if (!ownsCurrentSource()) return;
        } catch (error) {
          if (!ownsCurrentSource()) return;
          if (historicalAttempt && this.codexBackgroundState.status === 'running') {
            this.codexBackgroundState = interruptBackgroundWork(
              this.codexBackgroundState,
              { now: Date.now() },
            );
            await this.saveCodexBackgroundState().catch(() => undefined);
          }
          throw error;
        }
        if (historicalAttempt) {
          ownedBackfillLease = this.resourceOwnership.register({
            kind: 'backfill',
            capability: 'codex-history',
            scope: 'codex',
            creator: 'refresh-coordinator',
            stopConditions: [
              'settled',
              'completed',
              'cancelled',
              'feature-disabled',
              'extension-dispose',
              'user-pause',
              'settings-change',
            ],
            boundedException: persisted ? 'none' : 'first-codex-history',
          });
          this.codexBackfillLease = ownedBackfillLease;
          this.codexFirstBackfillActive = !persisted;
        }
      } else if (
        this.codexBackgroundState.status !== 'complete' &&
        this.codexBackgroundState.pausedReason !== 'corrupt-state' &&
        persisted
      ) {
        const fresh = createBackgroundWorkState({
          measurementVersion:
            ClaudeCodeUsageExtension.CODEX_BACKGROUND_MEASUREMENT_VERSION,
          reason: this.codexBackgroundReason(persisted),
          now: Date.now(),
          progress: this.codexBackgroundProgress(persisted),
          indexGeneration: this.codexIndexGeneration(persisted),
        });
        const running = beginBackgroundWork(fresh, {
          trigger: 'automatic',
          now: Date.now(),
        });
        if (running.started) {
          this.codexBackgroundState = recordBackgroundWorkProgress(running.state, {
            now: Date.now(),
            complete: true,
            progress: this.codexBackgroundProgress(persisted),
          });
          await this.saveCodexBackgroundState();
          if (!ownsCurrentSource()) return;
        }
      }
      // The trigger reason is visible while metadata discovery and the first
      // worker progress event are still pending.
      this.syncProviderUiSafely(trigger);
      try {
        if (!this.codexWorkerLease?.active) {
          ownedWorkerLease = this.resourceOwnership.register({
            kind: 'worker',
            capability: 'codex-index',
            scope: 'codex',
            creator: 'codex-index-client',
            stopConditions: [
              'settled',
              'cancelled',
              'feature-disabled',
              'extension-dispose',
              'settings-change',
            ],
            boundedException: 'none',
          });
          this.codexWorkerLease = ownedWorkerLease;
          this.codexWorkerCancellationRequested = false;
        }
        let achievementObservation: Awaited<ReturnType<UsageWebviewProvider['beginCodexAchievementObservation']>>;
        // No worker has started while this optional bounded receipt read waits.
        // Retirement here may release the registered-but-unused ownership.
        workerStoppedSafely = true;
        try {
          achievementObservation = await this.webviewProvider.beginCodexAchievementObservation?.(ownsCurrentSource, ownsCurrentSourceBase);
        } catch (error) {
          if (calibration) throw error;
          /* Optional achievement receipt failure never stops ordinary indexing. */
        }
        if (!ownsCurrentSource()) return;
        workerStoppedSafely = false;
        const canCoordinateCodex =
          Boolean(provider.indexPath) &&
          typeof provider.adoptPersistedSnapshot === 'function' &&
          !this.codexSkipPersistedHydration &&
          !calibration;
        const runCodexLeader = async () => {
          const leaderResult = await provider.refresh(
            workerMode,
            (progress) => { if (ownsCurrentSource()) this.onCodexIndexProgress(progress, trigger); },
            historicalAttempt,
            achievementObservation?.window,
          );
          const verified =
            (leaderResult.outcome === 'success' || leaderResult.outcome === 'partial') &&
            (leaderResult.diagnostic?.failedFiles ?? 0) === 0;
          return {
            result: leaderResult,
            verified,
            savedToDisk: (leaderResult.diagnostic?.bodyReads ?? 0) > 0,
          };
        };
        let result: Awaited<ReturnType<CodexProvider['refresh']>>;
        if (canCoordinateCodex) {
          try {
            const coordinated = await this.getMultiWindowCoordinator().coordinateIndexRefresh({
              indexPath: provider.indexPath,
              // A fresh peer checkpoint is display-only. Verify this window's
              // source once before allowing subsequent automatic adoption.
              authoritative: isAuthoritativeRefreshTrigger(trigger) ||
                achievementObservation?.needsManifestVerification === true,
              shouldCancel: () => !ownsCurrentSource(),
              tryAdopt: async () => {
                if (!ownsCurrentSource()) return null;
                return provider.adoptPersistedSnapshot(Boolean(achievementObservation));
              },
              runLeader: runCodexLeader,
            });
            result = coordinated.result;
          } catch (error) {
            if (error instanceof CodexIndexLeaseCancelledError ||
                (error instanceof CodexIndexLeaseBusyError && !isAuthoritativeRefreshTrigger(trigger))) {
              workerStoppedSafely = true;
              return;
            }
            throw error;
          }
        } else {
          result = (await runCodexLeader()).result;
        }
        workerStoppedSafely = true;
        producerResultCommitted = (result.outcome === 'success' || result.outcome === 'partial') &&
          (result.diagnostic?.failedFiles ?? 0) === 0;
        if (!ownsProducedResult()) {
          return;
        }
        if (result.diagnostic?.errorCode === 'zstd-unsupported' && !this.codexCompressionRuntimeWarned) {
          this.codexCompressionRuntimeWarned = true;
          void vscode.window.showWarningMessage(I18n.codexCompressionRuntimeUnsupported);
        }
        if (result.outcome === 'unavailable') {
          this.codexAvailable = Boolean(this.codexView);
          if (this.codexView || trigger === 'manual') this.recordRefreshState('codex', true, trigger);
          return;
        }

        // Only this host's explicit lifecycle cancellation is neutral. A
        // cancelled worker alone is not trusted. A reported failed file still
        // withdraws current evidence; the current facade's thrown/cancelled
        // response reports zero because final file diagnostics are unavailable.
        // Keep the defensive guard for richer producers. This branch preserves
        // only prior accepted proof. Do not accept its display-only snapshot,
        // timestamp a success, or issue a new achievement receipt.
        if (this.codexWorkerCancellationRequested && result.outcome === 'error' &&
            result.failureCode === 'cancelled' && result.diagnostic?.failedFiles === 0) {
          if (historicalAttempt && this.codexBackgroundState.status === 'running') {
            this.codexBackgroundState = interruptBackgroundWork(this.codexBackgroundState, {now:Date.now()});
            await this.saveCodexBackgroundState();
            if (!ownsCurrentSource()) return;
          }
          this.outputChannel.appendLine('refresh: codex-cancelled=1; prior accepted snapshot retained');
          return;
        }
        const refreshFailed = result.outcome === 'error' || (result.diagnostic?.failedFiles ?? 0) > 0;
        if (!refreshFailed || (!this.codexSkipPersistedHydration && !this.codexView && result.snapshot.coverage.totalFiles > 0)) {
          this.applyCodexSnapshot(result.snapshot, !refreshFailed);
        }
        if (!refreshFailed &&
          this.codexBackgroundState.indexGeneration !== this.codexIndexGeneration(result.snapshot)) {
          this.codexBackgroundState = createBackgroundWorkState({
            measurementVersion:
              ClaudeCodeUsageExtension.CODEX_BACKGROUND_MEASUREMENT_VERSION,
            reason: this.codexBackgroundReason(result.snapshot),
            now: Date.now(),
            progress: this.codexBackgroundProgress(result.snapshot),
            indexGeneration: this.codexIndexGeneration(result.snapshot),
          });
          await this.saveCodexBackgroundState();
          if (!ownsProducedResult()) return;
        }
        if (historicalAttempt && this.codexBackgroundState.status === 'running') {
          const complete = !this.codexHistoricalWorkPending(result.snapshot);
          if (this.codexWorkerCancellationRequested || provider !== this.codexProvider) {
            this.codexBackgroundState = interruptBackgroundWork(
              this.codexBackgroundState,
              { now: Date.now() },
            );
          } else if (refreshFailed) {
            this.codexBackgroundState = recordBackgroundWorkFailure(
              this.codexBackgroundState,
              { now: Date.now() },
            );
          } else {
            this.codexBackgroundState = recordBackgroundWorkProgress(
              this.codexBackgroundState,
              {
                now: Date.now(),
                complete,
                progress: this.codexBackgroundProgress(result.snapshot),
              },
            );
            continueHistoricalWork = this.codexBackgroundState.status === 'eligible';
          }
          await this.saveCodexBackgroundState();
          if (!ownsProducedResult()) return;
        }
        if (refreshFailed) {
          this.recordRefreshState('codex', true, trigger);
        } else if (this.codexBackgroundState.pausedReason !== 'failure-backoff' ||
          !this.codexHistoricalWorkPending(result.snapshot)) {
          // A steady metadata-only pass during failed-history cooldown returns
          // its checkpoint too. It is not evidence that the failed work resumed
          // or succeeded, and cannot clear the stale-data marker/time.
          this.recordRefreshState('codex', false, trigger);
          const accept = () => this.webviewProvider.acceptCodexAchievementSnapshot?.(
            this.codexView, this.codexAchievementSignals, achievementObservation, result.achievementUsageDelta);
          if (calibration) accept(); else this.tryProviderUiUpdate(accept);
          if (calibration) calibration.accepted = true;
        } else {
          this.recordRefreshState('codex', true, trigger);
        }
        const diagnostic = result.diagnostic;
        if (
          !historicalAttempt &&
          this.codexBackgroundState.status === 'complete' &&
          this.codexHistoricalWorkPending(result.snapshot)
        ) {
          this.codexBackgroundState = createBackgroundWorkState({
            measurementVersion:
              ClaudeCodeUsageExtension.CODEX_BACKGROUND_MEASUREMENT_VERSION,
            reason: this.codexBackgroundReason(result.snapshot),
            now: Date.now(),
            progress: this.codexBackgroundProgress(result.snapshot),
            indexGeneration: this.codexIndexGeneration(result.snapshot),
          });
          await this.saveCodexBackgroundState();
          if (!ownsProducedResult()) return;
          continueHistoricalWork = true;
        }
        this.outputChannel.appendLine(
          formatCodexIndexDiagnostic({
            trigger,
            outcome: result.outcome,
            watcherEvents: diagnosticContext.watcherEvents,
            coalescedTriggers: diagnosticContext.coalescedTriggers,
            backfillMode: historicalAttempt ? 'historical' : 'steady',
            workerMode,
            indexedFiles: result.snapshot.coverage.indexedFiles,
            totalFiles: result.snapshot.coverage.totalFiles,
            indexedBytes: result.snapshot.coverage.indexedBytes,
            totalBytes: result.snapshot.coverage.totalBytes,
            periodMigratedBytes:
              result.snapshot.coverage.period.allTime.migratedBytes,
            periodTotalBytes: result.snapshot.coverage.period.allTime.totalBytes,
            migrationPending: diagnostic?.migrationPending ?? false,
            indexRecovery: diagnostic?.indexRecovery?.reason,
            errorCode: diagnostic?.errorCode,
            bodyReads: diagnostic?.bodyReads ?? 0,
            failedFiles: diagnostic?.failedFiles ?? 0,
            metadataMs: diagnostic?.metadataMs ?? 0,
            parseMs: diagnostic?.parseMs ?? 0,
            qualityFlags: result.snapshot.qualityFlags,
          }),
        );
      } finally {
        if (ownsCurrentSource()) this.stopFirstBackfillBlurDeadline('cancelled');
        if (ownsCurrentSource() && historicalAttempt && this.codexBackgroundState.status === 'running') {
          this.codexBackgroundState =
            this.codexWorkerCancellationRequested || provider !== this.codexProvider
            ? interruptBackgroundWork(this.codexBackgroundState, { now: Date.now() })
            : recordBackgroundWorkFailure(
                this.codexBackgroundState,
                { now: Date.now() },
              );
          await this.saveCodexBackgroundState();
        }
        if (workerStoppedSafely && ownedBackfillLease?.active) {
          const condition = this.codexBackgroundState.status === 'complete'
            ? 'completed'
            : 'settled';
          await ownedBackfillLease.stop(condition, () => undefined);
        }
        if (
          workerStoppedSafely &&
          this.codexBackfillLease === ownedBackfillLease
        ) {
          this.codexBackfillLease = undefined;
        }
        if (workerStoppedSafely && ownedWorkerLease?.active) {
          await ownedWorkerLease.stop(
            this.codexWorkerCancellationRequested || provider !== this.codexProvider
              ? 'cancelled'
              : 'settled',
            () => undefined,
          );
        }
        if (workerStoppedSafely && this.codexWorkerLease === ownedWorkerLease) {
          this.codexWorkerLease = undefined;
        }
        if (ownsProducedResult() && workerStoppedSafely && ownedBackfillLease) {
          this.codexFirstBackfillActive = false;
        }
      }
    } finally {
      const willContinueHistorical =
        ownsCurrentSource() &&
        !calibration &&
        continueHistoricalWork &&
        provider === this.codexProvider &&
        this.getConfiguration().codexEnabled &&
        this.windowActivity.focused;
      if (ownsProducedResult()) {
        if (!willContinueHistorical) {
          this.codexRefreshing = false;
          this.codexProgress = null;
          this.codexProgressLastRenderedAt = 0;
        }
        this.syncProviderUiSafely(trigger);
      }
      if (willContinueHistorical) {
        // Continuing a successful user pass is automatic work, not another
        // explicit permission to deliver panels on a paused dashboard.
        const continuationTrigger = trigger === 'manual' || trigger === 'settings' || trigger === 'pricing'
          ? 'poll' : trigger;
        queueMicrotask(() => void this.refreshCodexData(continuationTrigger));
      }
    }
  }

  private onCodexIndexProgress(progress: CodexIndexProgress, trigger: RefreshTrigger = 'poll'): void {
    this.codexProgress = progress;
    this.scheduleCodexCheckpointHydration(trigger);
    if (!this.shouldDeliverDashboard(trigger)) return;
    const now = Date.now();
    if (
      this.codexProgressLastRenderedAt === 0 ||
      now - this.codexProgressLastRenderedAt >= 250
    ) {
      this.codexProgressLastRenderedAt = now;
      const rendered = this.codexDashboardProgress();
      if (rendered) this.tryProviderUiUpdate(() => this.webviewProvider.updateCodexProgress(rendered));
    }
  }

  private applyCodexSnapshot(snapshot: CodexProviderSnapshot, acceptedForAchievements = true): void {
    const config = this.getConfiguration();
    this.selectCodexSnapshotHome(this.codexHome(config));
    if (!this.codexView) this.codexAchievementRevision = undefined;
    const nextView = buildCodexUsageView(snapshot);
    const capturedObservations = snapshot.weeklyValueInputs?.observations ?? [];
    const capturedQuotaFacts = codexQuotaCapturesFromWeeklyObservations(
      capturedObservations,
    );
    const previewStore = capturedQuotaFacts.length > 0
      ? mergeQuotaCaptures(this.quotaObservationStore, capturedQuotaFacts, {
          salt: this.quotaFingerprintSalt,
          now: capturedQuotaFacts.reduce(
            (latest, item) => Math.max(latest, item.observedAt),
            Date.now(),
          ),
        })
      : this.quotaObservationStore;
    const storedCodexObservations = quotaStoreWeeklyObservations(
      previewStore,
      'codex',
    );
    if (storedCodexObservations.length > 0 && nextView.weeklyValueInputs) {
      nextView.weeklyValueInputs = {
        ...nextView.weeklyValueInputs,
        observations: storedCodexObservations,
      };
    }
    // Compare the complete render contract, not merely token totals or body
    // read counts: titles, pricing, coverage, quotas and periods also matter.
    if (!isDeepStrictEqual(this.codexView, nextView)) {
      this.codexView = nextView;
      this.codexInsights = buildScopedCodexInsights(nextView);
    }
    adoptCodexDiagnosticSource(this.codexView!, nextView);
    const previousTimeline = this.codexPublication?.deref();
    this.codexPublication = typeof WeakRef === 'function' ? new WeakRef(snapshot) : undefined;
    if (this.nativeTimeline?.hasSnapshot && !sameCodexHistory(previousTimeline, snapshot)) {
      this.nativeTimeline.refresh();
    }
    // Display equality does not imply proof equality: period lineage markers
    // and optional effort counters can change without changing any chart.
    if (config.enableAchievements === false) {
      this.codexAchievementRevision = undefined;
      this.codexAchievementMoneyRevision = undefined;
      this.codexAchievementSignals = EMPTY_CODEX_ACHIEVEMENT_SIGNALS;
    } else {
      const indexed = acceptedForAchievements && nextView.currentManifestVerified === true && nextView.coverage.complete;
      const calendarComplete = indexed && nextView.coverage.identity.complete &&
        nextView.periodCoverage.allTime.complete;
      // The provider may reuse a deeply immutable census after reconstructing
      // current witnesses and comparing every field. Revision/calendar memoize
      // only that publication; mutable snapshots still take full validation.
      const revision = codexAchievementProofRevision(snapshot.files, {
        indexed, calendarComplete, timeZone: nextView.periodCoverage.timeZone,
      });
      if (this.codexAchievementRevision !== revision) {
        this.codexAchievementSignals = codexModelSignals(snapshot.files);
        this.codexAchievementSignals.effortStatistics = indexed
          ? codexAchievementEffortStatistics(snapshot.files) : undefined;
        this.codexAchievementSignals.tokenEvidence = codexAchievementTokenEvidence(snapshot.files, indexed);
        this.codexAchievementSignals.dayEvidence = codexAchievementCalendarProjection(
          snapshot.files, nextView.periodCoverage.timeZone,
          indexed, calendarComplete,
        ).evidence;
        this.codexAchievementSignals.historyDayEvidence = indexed
          ? codexAchievementHistoryEvidence(snapshot.files, nextView.periodCoverage.timeZone, indexed, calendarComplete)
          : undefined;
        this.codexAchievementRevision = revision;
        this.codexAchievementMoneyRevision = undefined;
      }
      const moneyDay=dayKeyInZone(new Date(),nextView.periodCoverage.timeZone);
      const moneyRevision=revision+'|'+moneyDay;
      if (this.codexAchievementMoneyRevision!==moneyRevision) {
        this.codexAchievementSignals.money=codexAchievementMoneyScopes({backend:'openai',asOfDay:moneyDay,
          files:snapshot.files,complete:indexed,calendarComplete,dayEvidence:this.codexAchievementSignals.dayEvidence});
        this.codexAchievementMoneyRevision=moneyRevision;
      }
    }
    this.codexSkipPersistedHydration = false;
    this.codexAvailable = true;
    this.codexHasData = snapshot.coverage.totalFiles > 0;
    void this.recordCodexQuotaObservations(capturedObservations).catch(() => {
      // P1 remains readable when P2 is temporarily unavailable. The next
      // refresh retries the exact idempotent observation set.
    });
  }

  /** Adopt atomic checkpoints during a cold index or schema rescan. */
  private scheduleCodexCheckpointHydration(trigger: RefreshTrigger = 'poll'): void {
    const viewRebuilding = Boolean(
      this.codexView &&
      !this.codexView.coverage.complete &&
      this.codexView.coverage.indexedFiles < this.codexView.coverage.totalFiles,
    );
    if (
      this.disposed ||
      this.codexSkipPersistedHydration ||
      (this.codexView && !viewRebuilding) ||
      !this.codexRefreshing ||
      this.codexCheckpointHydration
    ) {
      return;
    }
    const now = Date.now();
    const minIntervalMs = this.codexView ? 2_000 : 1_000;
    if (
      this.codexCheckpointHydrationLastAttemptAt > 0 &&
      now - this.codexCheckpointHydrationLastAttemptAt < minIntervalMs
    ) {
      return;
    }
    this.codexCheckpointHydrationLastAttemptAt = now;
    const provider = this.codexProvider;
    const generation = this.configurationGeneration;
    const pending = provider.loadPersistedSnapshot()
      .then((snapshot) => {
        if (
          !snapshot ||
          this.disposed ||
          generation !== this.configurationGeneration ||
          this.codexSkipPersistedHydration ||
          provider !== this.codexProvider ||
          !this.codexRefreshing
        ) {
          return;
        }
        if (this.codexView) {
          const advancesRebuild =
            !this.codexView.coverage.complete &&
            (snapshot.coverage.indexedFiles > this.codexView.coverage.indexedFiles ||
              snapshot.files.length > this.codexView.allTime.threads);
          if (!advancesRebuild) return;
        }
        this.applyCodexSnapshot(snapshot);
        this.syncProviderUiSafely(trigger);
      })
      .catch(() => undefined)
      .finally(() => {
        if (this.codexCheckpointHydration === pending) {
          this.codexCheckpointHydration = null;
        }
      });
    this.codexCheckpointHydration = pending;
  }

  // Settings whose change only affects the status bar (no dashboard reload).
  private static readonly STATUS_BAR_ONLY_SETTINGS = new Set([
    // usageLimitTracking is intentionally excluded: turning it on must trigger a
    // /usage fetch (the full reload path), else the quota stays empty until the
    // next tick.
    'showCost', 'showContext', 'statusBarMetric',
    'showScopedWeekly', 'quotaFiveHourOnly', 'showResetInStatusBar', 'resetCountdownFormat',
    'statusBarQuotaFormat', 'statusBarProvider', 'statusBarMultiMetric', 'codex.statusMetric', 'codex.statusBarUsageFormat',
    'antigravity.statusMetric', 'showWeeklyQuotaPace',
    'statusBarHoverQuickActions', 'statusBarHoverMultiProvider',
  ]);

  // Presentation-only dashboard toggles must not restart watchers, recreate
  // providers, or trigger a corpus reindex.
  private static readonly DASHBOARD_ONLY_SETTINGS = new Set([
    'dashboardAutoRefresh',
    'showWeeklyEquivalentValue',
    'showProjectUsageMatrix',
    'showUsageThroughput', 'showUsageChange',
    'enableAchievements',
    'showAchievementNotices',
    'dailyBudgetUsd',
    'monthlyBudgetUsd',
    'budgetAlertNotifications',
  ]);

  // These values only reformat already-materialized USD estimates. They must
  // not restart file watchers, recreate providers, or rescan either corpus.
  private static readonly COST_DISPLAY_SETTINGS = new Set([
    'decimalPlaces', 'displayCurrency',
  ]);

  private async handleConfigurationEvent(e: vscode.ConfigurationChangeEvent): Promise<void> {
    if (this.disposed || this.clearingAllLocalData || this.localDataClearedRequiresReload) return;
    const refreshChanged = e.affectsConfiguration('claudeCodeUsage.refreshInterval');
    const watchChanged = e.affectsConfiguration('claudeCodeUsage.fileWatchSeconds');
    const otherConfigChanged = REGISTERED_CONFIGURATION_SETTING_KEYS.some(
      (key) => key !== 'refreshInterval' && key !== 'fileWatchSeconds' &&
        e.affectsConfiguration(`claudeCodeUsage.${key}`),
    );
    let mirroredUpdated = false;
    if (refreshChanged && await this.settings.syncMirroredConfigurationChange('refreshInterval')) {
      mirroredUpdated = true;
    }
    if (watchChanged && await this.settings.syncMirroredConfigurationChange('fileWatchSeconds')) {
      mirroredUpdated = true;
    }
    if (!otherConfigChanged && (refreshChanged || watchChanged)) {
      if (mirroredUpdated) {
        if (refreshChanged) this.startAutoRefresh();
        if (watchChanged) {
          this.stopFileWatching('settings-change');
          void this.startFileWatching();
        }
        this.syncProviderUi();
      }
      return;
    }
    this.onConfigurationChanged();
  }

  /** Dashboard Settings change — status-bar-only and cadence toggles apply in place, others reload. */
  private onSettingsChangedFromPanel(key?: string): void {
    if (this.disposed) return;
    if (key === 'refreshInterval') {
      this.startAutoRefresh();
      this.syncProviderUi();
      return;
    }
    if (key === 'fileWatchSeconds') {
      this.stopFileWatching('settings-change');
      void this.startFileWatching();
      this.syncProviderUi();
      return;
    }
    if (key === 'codex.fileWatchSeconds') {
      this.stopCodexWatching('settings-change');
      this.startCodexWatching();
      this.syncProviderUi();
      return;
    }
    if (key === 'antigravity.fileWatchSeconds') {
      this.stopAntigravityWatching('settings-change');
      this.startAntigravityWatching();
      this.syncProviderUi();
      return;
    }
    if (key === 'enableSidebarCompanion') {
      this.syncCompanionSetting(this.getConfiguration());
      return;
    }
    if (key === 'customModelPricing') {
      const config = this.getConfiguration();
      setCustomModelPricing(config.customModelPricing ?? '');
      this.activePricingRevision = getPricingRevision();
      this.invalidateClaudeUsagePricingCache();
      this.webviewProvider.invalidateShareCardPreview({ pricingChanged: true });
      if (this.antigravitySnapshot) {
        this.antigravityView = buildAntigravityUsageView(this.antigravitySnapshot, {
          timeZone: resolveTimeZone(config.timezone),
        });
      }
      this.syncProviderUiSafely('pricing');
      void this.refreshData(true, 'pricing');
      return;
    }
    if (key && ClaudeCodeUsageExtension.COST_DISPLAY_SETTINGS.has(key)) {
      const config = this.getConfiguration();
      this.applyFormattingConfiguration(config);
      this.webviewProvider.invalidateShareCardPreview();
      this.syncProviderUi();
      return;
    }
    if (key && ClaudeCodeUsageExtension.DASHBOARD_ONLY_SETTINGS.has(key)) {
      if (key === 'showAchievementNotices' && this.settings.get<boolean>(key) === false) {
        this.webviewProvider.retireAchievementNotices?.();
      }
      if (key === 'enableAchievements') {
        this.achievementCalibrationGeneration = (this.achievementCalibrationGeneration ?? 0) + 1;
        this.webviewProvider.retireAchievementUsageObservations?.();
        if (this.getConfiguration().enableAchievements === false) {
          this.codexAchievementRevision = undefined;
          this.codexAchievementSignals = EMPTY_CODEX_ACHIEVEMENT_SIGNALS;
        }
        this.codexProvider?.setAchievementHourProofEnabled?.(
          this.getConfiguration().enableAchievements !== false);
      }
      this.syncProviderUi();
      return;
    }
    if (key && ClaudeCodeUsageExtension.STATUS_BAR_ONLY_SETTINGS.has(key)) {
      const config = this.getConfiguration();
      this.statusBar.setVisibility(config.showCost, config.showContext, config.usageLimitTracking, config.statusBarMetric, config.showScopedWeekly, config.quotaFiveHourOnly, config.showResetInStatusBar, config.resetCountdownFormat, config.statusBarQuotaFormat, config.showWeeklyQuotaPace, config.codexStatusBarUsageFormat);
      this.applyStatusBarHoverOptions(config);
      this.statusBar.setClaudeQuotaMeta?.(this.getClaudeFiveHourBurn(), null);
      this.statusBar.updateQuota(this.cache.usageLimits ?? null, this.getClaudeQuotaPaceSnapshot());
      if (key === 'showWeeklyQuotaPace') this.webviewProvider.updateQuotaPace?.(
        this.getClaudeQuotaPaceSnapshot(),this.cache.usageLimits ?? null);
      this.syncProviderUi('settings', { skipDashboard: key !== 'showWeeklyQuotaPace' });
      return;
    }
    this.onConfigurationChanged();
  }

  private trackCodexProviderRetirement(provider: CodexProvider): Promise<void> {
    let tracked!: Promise<void>;
    tracked = Promise.resolve()
      .then(() => provider.dispose())
      .catch((error: unknown) => {
        this.codexProviderRetirementFailure ??= error;
        throw error;
      })
      .finally(() => this.codexProviderRetirements.delete(tracked));
    this.codexProviderRetirements.add(tracked);
    void tracked.catch(() => undefined);
    return tracked;
  }

  private async waitForCodexProviderRetirements(): Promise<void> {
    while (this.codexProviderRetirements.size > 0) {
      await Promise.all([...this.codexProviderRetirements]);
    }
    if (this.codexProviderRetirementFailure) {
      throw this.codexProviderRetirementFailure;
    }
  }

  private async releaseCodexOwnership(
    condition: Extract<
      ResourceStopCondition,
      'cancelled' | 'feature-disabled' | 'extension-dispose' | 'settings-change'
    >,
  ): Promise<void> {
    if (this.codexWorkerLease?.active) {
      await this.codexWorkerLease.stop(condition, () => undefined);
    }
    if (this.codexBackfillLease?.active) {
      await this.codexBackfillLease.stop(condition, () => undefined);
    }
    this.codexWorkerLease = undefined;
    this.codexBackfillLease = undefined;
  }

  private onConfigurationChanged(): void {
    this.releaseRecap?.dispose();
    if (
      this.disposed ||
      this.clearingAllLocalData ||
      this.localDataClearedRequiresReload
    ) return;
    const generation = ++this.configurationGeneration;
    // Any endpoint/model/key/consent-affecting configuration change invalidates
    // a visible preview before a later click could send it.
    this.webviewProvider.invalidatePreparedAiRequests();
    void this.cancelAdviceNetworks('settings-change');
    this.stopQuotaColdRetry('settings-change');
    void this.cancelQuotaNetworks('settings-change');
    const config = this.getConfiguration();
    const pricingBackendChanged = this.activePricingBackend !== config.pricingBackend;
    this.selectClaudeUsageSource(config.dataDirectory);
    this.selectCodexSnapshotHome(this.codexHome(config));
    this.activePricingBackend = config.pricingBackend;
    setPricingBackend(config.pricingBackend);
    if (config.customModelPricing !== undefined) {
      setCustomModelPricing(config.customModelPricing);
    }
    const customPricingChanged =
      this.activePricingRevision !== undefined && this.activePricingRevision !== getPricingRevision();
    this.activePricingRevision = getPricingRevision();
    if (pricingBackendChanged) {
      this.invalidateClaudeUsagePricingCache();
      this.webviewProvider.invalidateShareCardPreview({ pricingChanged: true });
    }
    if (customPricingChanged && !pricingBackendChanged) {
      this.invalidateClaudeUsagePricingCache();
      this.webviewProvider.invalidateShareCardPreview({ pricingChanged: true });
    }
    this.applyFormattingConfiguration(config);
    this.statusBar.setVisibility(config.showCost, config.showContext, config.usageLimitTracking, config.statusBarMetric, config.showScopedWeekly, config.quotaFiveHourOnly, config.showResetInStatusBar, config.resetCountdownFormat, config.statusBarQuotaFormat, config.showWeeklyQuotaPace, config.codexStatusBarUsageFormat);
    this.applyStatusBarHoverOptions(config);
    this.syncCompanionSetting(config);
    this.webviewProvider.updateQuotaPace?.(this.getClaudeQuotaPaceSnapshot(),this.cache.usageLimits ?? null);

    // Restart auto-refresh with new interval
    this.startAutoRefresh();

    // Apply watcher-delay changes immediately, then refresh and re-attach.
    this.stopFileWatching();
    this.stopCodexWatching();
    this.stopAntigravityWatching('settings-change');
    this.stopCredentialsWatching();
    this.selectClaudeProfile(config.dataDirectory);
    const retiringCodexProvider = this.codexProvider;
    const retiringAntigravityProvider = this.antigravityProvider;
    if (retiringAntigravityProvider) {
      retiringAntigravityProvider.cancel();
      void retiringAntigravityProvider.dispose().catch(() => undefined);
      this.antigravityProvider = this.createAntigravityProvider(config);
      this.antigravitySnapshotVerified = false;
      this.tryProviderUiUpdate(() => this.webviewProvider.invalidateAchievementEvidence?.('antigravity'));
      if (this.antigravitySnapshot?.projectLabels &&
          (config.antigravityInferProjects === false || config.antigravityDataDirectory?.trim())) {
        this.antigravitySnapshot = { ...this.antigravitySnapshot, projectLabels: undefined };
        this.antigravityView = buildAntigravityUsageView(this.antigravitySnapshot, {
          timeZone: resolveTimeZone(config.timezone),
        });
      }
    }
    if (this.codexView) {
      // A replacement provider has not verified the published display data.
      // Withdraw award proof before any asynchronous retirement or blur return.
      this.tryProviderUiUpdate(() => this.webviewProvider.invalidateAchievementEvidence?.('codex'));
      this.codexAchievementRevision = undefined;
      this.codexAchievementMoneyRevision = undefined;
      this.codexAchievementSignals = {...this.codexAchievementSignals,effortStatistics:undefined};
      const displayed = this.codexView;
      this.codexView = {
        ...displayed,
        currentManifestVerified: false,
        ...(this.codexView.outputHourProof ? {
          outputHourProof: { ...this.codexView.outputHourProof, complete: false, hours: [] },
        } : {}),
      };
      // The snapshot is still visible until its replacement arrives. Its range
      // reader is non-enumerable and is independent of revoked award evidence.
      adoptCodexDiagnosticSource(this.codexView, displayed);
      this.syncProviderUiSafely('settings');
    }
    this.codexWorkerCancellationRequested = true;
    retiringCodexProvider.cancel();
    this.trackCodexProviderRetirement(retiringCodexProvider);
    this.codexProvider = this.createCodexProvider(config);
    this.syncProviderUiSafely('settings');
    this.codexPublication = undefined;
    this.nativeTimeline?.reconfigure();
    if (!this.windowActivity.focused) {
      return;
    }
    void (async () => {
      try {
        await this.waitForCodexProviderRetirements();
        if (this.disposed || generation !== this.configurationGeneration) return;
        await this.releaseCodexOwnership('settings-change');
        await this.refreshData(true, 'settings');
        if (this.disposed || generation !== this.configurationGeneration) return;
        await this.startFileWatching();
        if (this.disposed || generation !== this.configurationGeneration) return;
        this.startCodexWatching();
        this.startAntigravityWatching();
        this.startCredentialsWatching();
      } catch {
        // A provider that cannot be terminated stays fail-closed. Disposal will
        // surface the retained failure instead of starting an unowned replacement.
      }
    })();
  }

  /**
   * Pricing is part of every cached UsageData aggregate. The incremental
   * loader normally skips unchanged JSONL files, so changing the pricing
   * backend would otherwise update only the displayed rate labels while
   * leaving totalCost/modelBreakdown.cost at the old rates.
   */
  private invalidateClaudeUsagePricingCache(): void {
    this.projectClaudeReady = false;
    this.nativeTimeline?.refresh();
    this.claudeIndexGeneration = (this.claudeIndexGeneration ?? 0) + 1;
    this.clearPendingClaudeIndexSave();
    this.claudeIndexLastSaveAt = undefined;
    this.claudeRenderSnapshot = undefined;
    if (!this.cache) return;
    this.cache.claudeIndex = createClaudeUsageIndex();
    this.cache.records = [];
    this.cache.contentAnalysis = null;
    this.cache.manifest = null;
    this.cache.dataDirectory = null;
    this.cache.lastUpdate = new Date(0);
  }

  private claudeUsageSourceKey(directory?: string): string {
    return directory ? path.resolve(directory) : '<auto>';
  }

  private selectClaudeUsageSource(directory?: string): void {
    const next = this.claudeUsageSourceKey(directory);
    const previous = this.claudeUsageSource;
    this.claudeUsageSource = next;
    if (previous !== undefined && previous !== next) this.clearClaudeUsageSource();
  }

  /** Failure recovery belongs to one source, never a previously selected home.
   * Source revocation is immediate even while dashboard delivery is paused. */
  private clearClaudeUsageSource(): void {
    this.invalidateClaudeUsagePricingCache();
    this.claudeDashboardHydrated = false;
    this.providerRefreshStates.claude = { failed: false };
    delete this.deliveredRefreshStates.claude;
    this.cache.usageLimits = null;
    this.claudeWeeklyQuotaHistory = [];
    this.claudeFiveHourSamples = [];
    this.statusBar.updateUsageData(null, null);
    this.statusBar.updateContext(null);
    this.statusBar.setClaudeQuotaMeta?.(null, null);
    this.statusBar.updateQuota(null);
    this.tryProviderUiUpdate(() => this.webviewProvider.clearClaudeSource());
    this.tryProviderUiUpdate(() => this.webviewProvider.updateRefreshState?.('claude', { failed: false }));
    this.syncProviderUiSafely('settings');
  }

  /** Keep quota credentials on the same Claude profile as this window's logs.
   * A profile switch invalidates every in-memory quota/backoff value because it
   * belongs to a different account. */
  private selectClaudeProfile(dataDirectory?: string | null): void {
    const nextClient = new ClaudeApiClient(
      this.outputChannel,
      dataDirectory,
      this.quotaFingerprintSalt,
    );
    if (nextClient.getCredentialsPath() === this.apiClient.getCredentialsPath()) {
      return;
    }
    this.stopQuotaColdRetry('profile-change');
    void this.cancelQuotaNetworks('profile-change');
    this.apiClient = nextClient;
    this.claudeProfileGeneration += 1;
    this.cache.usageLimits = null;
    this.cache.usageLimitsLastUpdate = new Date(0);
    this.cache.usageLimitsBackoffUntil = new Date(0);
    this.cache.usageLimitsFailStreak = 0;
    this.quotaColdRetryDone = false;
    this.claudeFiveHourSamples = [];
    this.statusBar.setClaudeQuotaMeta?.(null, null);
    this.statusBar.updateQuota(null);
    this.webviewProvider.setClaudeQuotaMeta?.(null, null);
    this.webviewProvider.updateQuota(null);
    this.claudeWeeklyQuotaHistory = [];
    this.activeClaudeQuotaFingerprint = fingerprintForStableIdentity(
      this.quotaFingerprintSalt,
      'claude',
      this.claudeProfileContinuitySignal(),
    );
    this.webviewProvider.updateWeeklyQuotaHistory([]);
    this.refreshQuotaObservationViews();
  }

  /**
   * Watch the Claude projects directory for new/changed jsonl lines so the
   * status bar reflects new usage within ~1.5 seconds instead of waiting for
   * the polling timer. Polling remains active while a failed watcher is
   * rearmed with bounded exponential backoff.
   */
  private watcherRecoveryState(provider: WatcherProvider): WatcherRecoveryState {
    if (provider === 'claude') {
      this.claudeWatcherRecovery ??= createWatcherRecoveryState();
      return this.claudeWatcherRecovery;
    }
    if (provider === 'codex') {
      this.codexWatcherRecovery ??= createWatcherRecoveryState();
      return this.codexWatcherRecovery;
    }
    if (provider === 'antigravity') {
      this.antigravityWatcherRecovery ??= createWatcherRecoveryState();
      return this.antigravityWatcherRecovery;
    }
    this.credentialsWatcherRecovery ??= createWatcherRecoveryState();
    return this.credentialsWatcherRecovery;
  }

  private markWatcherHealthy(provider: WatcherProvider): void {
    const state = this.watcherRecoveryState(provider);
    if (state.timer) return;
    state.failureStreak = 0;
    state.lastFailureAt = 0;
  }

  private resetWatcherRecovery(
    provider: WatcherProvider,
    condition: Exclude<WatcherStopCondition, 'settled'>,
  ): void {
    const state = this.watcherRecoveryState(provider);
    const timer = state.timer;
    const lease = state.timerLease;
    state.timer = undefined;
    state.timerLease = undefined;
    state.failureStreak = 0;
    state.lastFailureAt = 0;
    if (!timer) return;
    if (lease?.active) {
      this.trackResourceStop(lease.stop(condition, () => clearTimeout(timer)));
    } else {
      clearTimeout(timer);
    }
  }

  private scheduleWatcherRecovery(
    provider: WatcherProvider,
    error: unknown,
  ): void {
    if (
      this.disposed ||
      this.localDataClearedRequiresReload ||
      !this.windowActivity.focused ||
      (provider === 'credentials' && !this.getConfiguration().usageLimitTracking) ||
      (provider === 'antigravity' && (
        this.getConfiguration().antigravityEnabled === false ||
        !((this.getConfiguration().antigravityFileWatchSeconds ?? 30) > 0)
      ))
    ) return;
    const state = this.watcherRecoveryState(provider);
    if (state.timer) return;
    const now = Date.now();
    if (
      state.lastFailureAt <= 0 ||
      now < state.lastFailureAt ||
      now - state.lastFailureAt > WATCHER_FAILURE_STREAK_RESET_MS
    ) {
      state.failureStreak = 0;
    }
    state.failureStreak += 1;
    state.lastFailureAt = now;
    const delayMs = watcherFailureBackoffMs(state.failureStreak);
    const rawCode = (error as NodeJS.ErrnoException | undefined)?.code;
    const code = typeof rawCode === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(rawCode)
      ? rawCode
      : 'watch-error';
    const label = provider === 'claude'
      ? 'Claude'
      : provider === 'codex'
        ? 'Codex'
        : provider === 'antigravity'
          ? 'Antigravity'
          : 'Claude credentials';
    this.outputChannel.appendLine(
      `${label} file watcher stopped (${code}); retrying in ${delayMs / 1000}s; polling remains active.`,
    );

    const lease = this.resourceOwnership.register({
      kind: 'timer',
      capability: provider === 'claude'
        ? 'refresh'
        : provider === 'codex'
          ? 'codex-index'
          : provider === 'antigravity'
            ? 'antigravity-index'
            : 'quota',
      scope: provider === 'credentials' ? 'claude' : provider,
      creator: 'refresh-coordinator',
      stopConditions: [
        'settled',
        'cancelled',
        'window-blur',
        'feature-disabled',
        'extension-dispose',
        'settings-change',
        'profile-change',
      ],
      boundedException: 'none',
    });
    let timer!: NodeJS.Timeout;
    timer = setTimeout(() => {
      if (state.timer !== timer) return;
      state.timer = undefined;
      state.timerLease = undefined;
      if (lease.active) {
        this.trackResourceStop(lease.stop('settled', () => undefined));
      }
      if (
        this.disposed ||
        this.localDataClearedRequiresReload ||
        !this.windowActivity.focused ||
        (provider === 'credentials' && !this.getConfiguration().usageLimitTracking) ||
        (provider === 'antigravity' && (
          this.getConfiguration().antigravityEnabled === false ||
          !((this.getConfiguration().antigravityFileWatchSeconds ?? 30) > 0)
        ))
      ) return;
      if (provider === 'claude') {
        void this.startFileWatching(true);
      } else if (provider === 'codex') {
        this.startCodexWatching(true);
      } else if (provider === 'antigravity') {
        this.startAntigravityWatching(true);
      } else {
        this.startCredentialsWatching(true);
      }
    }, delayMs);
    state.timer = timer;
    state.timerLease = lease;
  }

  private async startFileWatching(recoveryAttempt = false): Promise<void> {
    if (this.disposed || this.localDataClearedRequiresReload) return;
    if (!recoveryAttempt) {
      this.resetWatcherRecovery('claude', 'cancelled');
    }
    const requestGeneration = ++this.fileWatcherSetupGeneration;
    const installedGeneration = this.fileWatcherGeneration;
    if (!this.windowActivity.focused) {
      this.stopFileWatching('window-blur');
      return;
    }
    const config = this.getConfiguration();
    if (!(config.fileWatchSeconds > 0)) {
      this.stopFileWatching('feature-disabled'); // "Off"
      return;
    }
    let dataDirectory: string | null;
    try {
      dataDirectory = await ClaudeDataLoader.findClaudeDataDirectory(config.dataDirectory || undefined);
    } catch (error) {
      if (
        requestGeneration === this.fileWatcherSetupGeneration &&
        installedGeneration === this.fileWatcherGeneration
      ) {
        this.scheduleWatcherRecovery('claude', error);
      }
      return;
    }
    if (
      this.disposed ||
      requestGeneration !== this.fileWatcherSetupGeneration ||
      installedGeneration !== this.fileWatcherGeneration
    ) {
      return;
    }
    if (!this.windowActivity.focused) {
      this.stopFileWatching('window-blur');
      return;
    }
    const currentConfig = this.getConfiguration();
    if (
      !(currentConfig.fileWatchSeconds > 0) ||
      currentConfig.dataDirectory !== config.dataDirectory
    ) {
      return;
    }
    if (!dataDirectory) {
      return;
    }
    const projectsDir = path.join(dataDirectory, 'projects');
    if (!fs.existsSync(projectsDir) || this.watchedDir === projectsDir) {
      return;
    }
    this.closeFileWatcher('settings-change');
    const activeGeneration = this.fileWatcherGeneration;
    try {
      const watcher = fs.watch(projectsDir, { recursive: true }, (_event, filename) => {
        if (this.disposed || activeGeneration !== this.fileWatcherGeneration) return;
        this.markWatcherHealthy('claude');
        if (!filename) {
          this.watchedNeedsFullScan = true;
          return;
        }
        const relativeName = String(filename);
        if (!relativeName.endsWith('.jsonl')) {
          return;
        }
        if (!this.watchedNeedsFullScan) {
          const watched = (this.watchedChangedPaths ??= new Set<string>());
          if (watched.size >= 64) {
            this.watchedNeedsFullScan = true;
            watched.clear();
          } else {
            watched.add(path.join(projectsDir, relativeName));
          }
        }
        // Activity remains authoritative for quota TTL only; poll cadence
        // always follows refreshInterval.
        this.lastActivityAt = Date.now();
        this.watcherEventsSinceRefresh += 1;
        const delaySeconds = this.getConfiguration().fileWatchSeconds;
        if (!(delaySeconds > 0)) {
          this.stopFileWatching('feature-disabled');
          return;
        }
        this.watchDebounce.push(delaySeconds * 1000, () => {
          void this.refreshData(false, 'watch');
        });
      });
      this.fileWatcher = watcher;
      this.watchedDir = projectsDir;
      this.fileWatcherLease = this.resourceOwnership.register({
        kind: 'watcher',
        capability: 'refresh',
        scope: 'claude',
        creator: 'extension',
        stopConditions: [
          'window-blur',
          'feature-disabled',
          'extension-dispose',
          'settings-change',
          'profile-change',
          'cancelled',
        ],
        boundedException: 'none',
      });
      watcher.on('error', (error) => {
        if (this.fileWatcher !== watcher || activeGeneration !== this.fileWatcherGeneration) return;
        this.closeFileWatcher('cancelled');
        this.scheduleWatcherRecovery('claude', error);
      });
    } catch (error) {
      this.closeFileWatcher('cancelled');
      this.scheduleWatcherRecovery('claude', error);
    }
  }

  private closeFileWatcher(
    condition: Extract<
      ResourceStopCondition,
      'cancelled' | 'window-blur' | 'feature-disabled' | 'extension-dispose' | 'settings-change' | 'profile-change'
    > = 'settings-change',
  ): void {
    this.fileWatcherSetupGeneration += 1;
    this.fileWatcherGeneration += 1;
    this.watchDebounce.clear();
    this.watchedChangedPaths?.clear();
    this.watchedNeedsFullScan = false;
    const watcher = this.fileWatcher;
    const lease = this.fileWatcherLease;
    this.fileWatcher = undefined;
    this.fileWatcherLease = undefined;
    if (watcher) {
      const close = (): void => {
        try {
          watcher.close();
        } catch {
          // Already closed.
        }
      };
      if (lease?.active) this.trackResourceStop(lease.stop(condition, close));
      else close();
    }
    this.watchedDir = null;
  }

  private stopFileWatching(
    condition: Extract<
      ResourceStopCondition,
      'cancelled' | 'window-blur' | 'feature-disabled' | 'extension-dispose' | 'settings-change' | 'profile-change'
    > = 'settings-change',
  ): void {
    this.resetWatcherRecovery('claude', condition);
    this.closeFileWatcher(condition);
  }

  private startCodexWatching(recoveryAttempt = false): void {
    if (this.disposed || this.localDataClearedRequiresReload) return;
    if (!recoveryAttempt) {
      this.resetWatcherRecovery('codex', 'cancelled');
    }
    if (!this.windowActivity.focused) {
      this.stopCodexWatching('window-blur');
      return;
    }
    const config = this.getConfiguration();
    if (!config.codexEnabled || !(config.codexFileWatchSeconds > 0)) {
      this.stopCodexWatching('feature-disabled');
      return;
    }
    const codexHome = this.codexHome(config);
    if (
      !recoveryAttempt &&
      this.codexWatchedHome === codexHome &&
      this.codexWatchers.length > 0
    ) {
      return;
    }
    this.closeCodexWatchers('settings-change');
    const activeGeneration = this.codexWatcherGeneration;
    let watchFailure: unknown;
    for (const child of ['sessions', 'archived_sessions']) {
      const directory = path.join(codexHome, child);
      if (!fs.existsSync(directory)) {
        continue;
      }
      try {
        const watcher = fs.watch(
          directory,
          { recursive: true },
          (_event, filename) => {
            if (this.disposed || activeGeneration !== this.codexWatcherGeneration) return;
            this.markWatcherHealthy('codex');
            if (!filename || !/\.jsonl(?:\.zst)?$/.test(String(filename))) {
              return;
            }
            const delaySeconds = this.getConfiguration().codexFileWatchSeconds;
            if (!(delaySeconds > 0)) {
              this.stopCodexWatching('feature-disabled');
              return;
            }
            this.codexWatcherEventsSinceRefresh += 1;
            if (this.codexWatchDebouncePending) {
              this.codexCoalescedTriggersSinceRefresh += 1;
            }
            this.codexWatchDebouncePending = true;
            this.codexWatchDebounce.push(delaySeconds * 1000, () => {
              this.codexWatchDebouncePending = false;
              void this.refreshCodexData('watch');
            });
          },
        );
        this.codexWatchers.push(watcher);
        watcher.on('error', (error) => {
          if (
            activeGeneration !== this.codexWatcherGeneration ||
            !this.codexWatchers.includes(watcher)
          ) return;
          this.closeCodexWatchers('cancelled');
          this.scheduleWatcherRecovery('codex', error);
        });
        this.codexWatcherLeases.set(watcher, this.resourceOwnership.register({
          kind: 'watcher',
          capability: 'codex-index',
          scope: 'codex',
          creator: 'extension',
          stopConditions: [
            'window-blur',
            'feature-disabled',
            'extension-dispose',
            'settings-change',
            'cancelled',
          ],
          boundedException: 'none',
        }));
      } catch (error) {
        watchFailure ??= error;
      }
    }
    this.codexWatchedHome =
      this.codexWatchers.length > 0 ? codexHome : null;
    if (watchFailure) {
      this.scheduleWatcherRecovery('codex', watchFailure);
    }
  }

  private closeCodexWatchers(
    condition: Extract<
      ResourceStopCondition,
      'cancelled' | 'window-blur' | 'feature-disabled' | 'extension-dispose' | 'settings-change'
    > = 'settings-change',
  ): void {
    this.codexWatcherGeneration += 1;
    this.codexWatchDebounce.clear();
    this.codexWatchDebouncePending = false;
    for (const watcher of this.codexWatchers) {
      const close = (): void => {
        try {
          watcher.close();
        } catch {
          // Already closed.
        }
      };
      const lease = this.codexWatcherLeases.get(watcher);
      if (lease?.active) this.trackResourceStop(lease.stop(condition, close));
      else close();
    }
    this.codexWatchers = [];
    this.codexWatcherLeases.clear();
    this.codexWatchedHome = null;
  }

  private async refreshAntigravityData(trigger: RefreshTrigger, calibration?: AchievementCalibrationRefresh): Promise<void> {
    if (
      this.disposed ||
      this.localDataClearedRequiresReload ||
      this.antigravityRefreshSuspensionDepth > 0 ||
      !this.antigravityProvider
    ) {
      return;
    }
    if (calibration && !calibration.current()) return;
    if (this.antigravityRefreshInFlight) {
      if (calibration) throw new Error('achievement-calibration:refresh-busy');
      return this.antigravityRefreshInFlight;
    }
    const generation = this.configurationGeneration;
    const provider = this.antigravityProvider;
    const config = this.getConfiguration();
    const stillCurrent = () => !this.disposed && generation === this.configurationGeneration &&
      provider === this.antigravityProvider && (!calibration || calibration.current());
    const run = (async () => {
      if (config.antigravityEnabled === false) {
        this.antigravityAvailable = false;
        this.antigravityHasData = false;
        this.antigravityRefreshing = false;
        this.antigravityProgress = null;
        this.antigravitySnapshot = null;
        this.antigravitySnapshotVerified = false;
        this.nativeTimeline?.refresh();
        this.antigravityDashboardHydrated = false;
        this.antigravityStartupPending = false;
        this.antigravityView = null;
        this.syncProviderUiSafely(trigger);
        return;
      }
      // Calibration already probed availability. Only the fresh local result
      // can supply proof, never the display checkpoint or an in-flight refresh.
      const available = calibration ? true : await provider.isAvailable();
      if (!stillCurrent()) return;
      if (!calibration) this.antigravityAvailable = available || Boolean(this.antigravityView);
      if (!available) {
        if (this.antigravityView) this.recordRefreshState('antigravity', true, trigger);
        this.antigravityRefreshing = false;
        this.antigravityProgress = null;
        this.syncProviderUiSafely(trigger);
        return;
      }
      if (!calibration && !this.antigravityView) {
        const persisted = await provider.loadPersistedSnapshot();
        if (!stillCurrent()) return;
        if (persisted && persisted.index.coverage.indexedFiles > 0) {
          this.antigravitySnapshot = persisted;
          this.antigravitySnapshotVerified = false;
          this.nativeTimeline?.refresh();
          this.antigravityView = buildAntigravityUsageView(persisted, {
            timeZone: resolveTimeZone(config.timezone),
          });
          this.antigravityHasData = true;
        }
      }
      if (!calibration) {
        this.antigravityRefreshing = true;
        this.antigravityProgress = null;
        this.syncProviderUiSafely(trigger);
      }
      try {
        const profile: 'background' | 'foreground' =
          trigger === 'manual' || trigger === 'settings' || trigger === 'pricing'
            ? 'foreground'
            : 'background';
        const authoritative =
          isAuthoritativeRefreshTrigger(trigger) || trigger === 'settings' || trigger === 'pricing';
        const quotaEnabled = !calibration && config.antigravityQuotaEnabled === true;
        const quotaGeneration = this.quotaObservationGeneration ?? 0;
        const quotaCurrent = (): boolean => stillCurrent() && !this.clearingQuotaHistory &&
          !this.localDataClearedRequiresReload &&
          quotaGeneration === (this.quotaObservationGeneration ?? 0);
        const quotaRepository = this.quotaObservationRepository;
        const quotaSalt = this.quotaFingerprintSalt;
        const antigravityQuotaFreshnessMs = 5 * 60_000;
        const adoptSharedAntigravityQuota = async () => {
          if (
            !quotaEnabled ||
            !quotaRepository ||
            !quotaSalt ||
            !quotaCurrent()
          ) {
            return null;
          }
          try {
            const store = await quotaRepository.loadIfChanged();
            if (!quotaCurrent()) return null;
            const shared = latestAntigravityQuotaLimits(store, quotaSalt);
            if (!shared || shared.limits.length === 0) return null;
            const nowMs = Date.now();
            if (nowMs - shared.observedAt >= antigravityQuotaFreshnessMs || shared.observedAt > nowMs + 5_000) {
              return null;
            }
            const expired = shared.limits.some((limit) =>
              limit.windows.some((win) => typeof win.resetsAt === 'number' && win.resetsAt <= nowMs),
            );
            if (expired) return null;
            this.setQuotaObservationStore(store);
            return { limits: shared.limits, primary: shared.primary };
          } catch {
            return null;
          }
        };
        const quotaSharing: AntigravityQuotaSharingHooks | undefined =
          quotaEnabled &&
          quotaRepository?.storagePath &&
          quotaSalt
            ? {
                adoptSharedQuota: adoptSharedAntigravityQuota,
                onQuotaFetched: (limits) => this.recordAntigravityQuotaObservations(limits, quotaCurrent),
                coordinateQuotaFetch: (runLeader) =>
                  this.getMultiWindowCoordinator().coordinateQuotaFetch({
                    leaseTargetPath: `${quotaRepository.storagePath}.agy.coord`,
                    authoritative,
                    shouldCancel: () => !quotaCurrent(),
                    tryAdoptShared: adoptSharedAntigravityQuota,
                    runLeader,
                  }),
              }
            : undefined;
        const refreshOptions = {
          profile,
          localOnly: !!calibration,
          quotaEnabled,
          quotaCliPath: config.antigravityQuotaCliPath ?? '',
          quotaSharing,
          onProgress: (progress: AntigravityIndexProgress) => {
            if (!calibration && stillCurrent()) this.antigravityProgress = progress;
          },
        };
        let result: Awaited<ReturnType<AntigravityProvider['refresh']>>;
        if (provider.indexPath && typeof provider.adoptPersistedSnapshot === 'function') {
          const coordinated = await this.getMultiWindowCoordinator().coordinateIndexRefresh({
            indexPath: provider.indexPath,
            // Establish proof locally before sharing a matching index. Keep
            // quota coordination separate from this local verification.
            authoritative: authoritative || (config.enableAchievements === true &&
              (!this.antigravitySnapshotVerified || !this.antigravitySnapshot?.index.coverage.complete ||
                this.providerRefreshStates.antigravity.failed)),
            shouldCancel: () => !stillCurrent(),
            tryAdopt: async () => {
              if (!stillCurrent()) return null;
              return provider.adoptPersistedSnapshot(refreshOptions,
                config.enableAchievements === true ? this.antigravitySnapshot?.index : undefined);
            },
            runLeader: async () => {
              if (!stillCurrent()) throw new CodexIndexLeaseCancelledError();
              const leaderResult = await provider.refresh(refreshOptions);
              return {
                result: leaderResult,
                verified: leaderResult.snapshot.index.coverage.complete && leaderResult.outcome !== 'error',
                savedToDisk: leaderResult.indexChanged,
              };
            },
          });
          result = coordinated.result;
        } else {
          result = await provider.refresh(refreshOptions);
        }
        if (!stillCurrent()) return;
        this.antigravityRefreshing = false;
        this.antigravityProgress = null;
        const coverage = result.snapshot.index.coverage;
        if (result.outcome === 'error' || (calibration && (result.outcome !== 'success' ||
            !coverage.complete || coverage.failedFiles !== 0 || coverage.totalFiles === 0))) {
          this.recordRefreshState('antigravity', true, trigger);
        } else {
          const previous = this.antigravitySnapshotVerified ? this.antigravitySnapshot : null;
          this.antigravitySnapshot = result.snapshot;
          this.antigravitySnapshotVerified = true;
          if (this.nativeTimeline?.hasSnapshot && !sameAntigravityHistory(previous, result.snapshot)) {
            this.nativeTimeline.refresh();
          }
          const agTimeZone = resolveTimeZone(this.getConfiguration().timezone);
          const agDay = dayKeyInZone(new Date(), agTimeZone);
          const agPricingRev = getPricingRevision();
          const agCached = this.antigravityViewCache;
          const reuseAgView = Boolean(
            agCached &&
            this.antigravityView === agCached.view &&
            agCached.snapshot.index === result.snapshot.index &&
            agCached.snapshot.projectLabels === result.snapshot.projectLabels &&
            agCached.snapshot.limit === result.snapshot.limit &&
            agCached.snapshot.limits === result.snapshot.limits &&
            agCached.timeZone === agTimeZone &&
            agCached.pricingRevision === agPricingRev &&
            agCached.day === agDay,
          );
          if (!reuseAgView) {
            this.antigravityView = buildAntigravityUsageView(result.snapshot, {
              timeZone: agTimeZone,
            });
            this.antigravityViewCache = {
              view: this.antigravityView,
              snapshot: result.snapshot,
              timeZone: agTimeZone,
              pricingRevision: agPricingRev,
              day: agDay,
            };
          }
          this.antigravityHasData = result.snapshot.index.coverage.totalFiles > 0;
          this.antigravityAvailable = this.antigravityHasData || available;
          if (!calibration) this.refreshQuotaObservationViews();
          this.recordRefreshState('antigravity', false, trigger);
          if (calibration) {
            this.publishAntigravityData();
            calibration.accepted = true;
          }
        }
      } catch (error) {
        if (!stillCurrent()) return;
        this.antigravityRefreshing = false;
        this.antigravityProgress = null;
        if (error instanceof CodexIndexLeaseCancelledError ||
            (error instanceof CodexIndexLeaseBusyError && trigger !== 'manual')) return;
        this.recordRefreshState('antigravity', true, trigger);
      }
      if (!calibration) this.syncProviderUiSafely(trigger);
    })();
    this.activeAntigravityRefreshes.add(run);
    this.antigravityRefreshInFlight = run;
    try {
      await run;
    } finally {
      this.activeAntigravityRefreshes.delete(run);
      if (this.antigravityRefreshInFlight === run) {
        this.antigravityRefreshInFlight = null;
      }
    }
  }

  private startAntigravityWatching(recoveryAttempt = false): void {
    if (this.disposed || this.localDataClearedRequiresReload) return;
    if (!recoveryAttempt) {
      this.resetWatcherRecovery('antigravity', 'cancelled');
    }
    if (!this.windowActivity.focused) {
      this.stopAntigravityWatching('window-blur');
      return;
    }
    if (!this.antigravityProvider) {
      return;
    }
    const config = this.getConfiguration();
    const watchSeconds = config.antigravityFileWatchSeconds ?? 30;
    if (config.antigravityEnabled === false || !(watchSeconds > 0)) {
      this.stopAntigravityWatching('feature-disabled');
      return;
    }
    const roots = resolveAntigravityRoots(config.antigravityDataDirectory);
    const rootsKey = roots.join('\0');
    if (
      !recoveryAttempt &&
      this.antigravityWatchedRootsKey === rootsKey &&
      (this.antigravityWatchers?.length ?? 0) > 0
    ) {
      return;
    }
    this.closeAntigravityWatchers('settings-change');
    const activeGeneration = this.antigravityWatcherGeneration;
    let watchFailure: unknown;
    for (const root of roots) {
      if (!fs.existsSync(root)) continue;
      try {
        const watcher = fs.watch(root, { recursive: true }, (_event, filename) => {
          if (this.disposed || activeGeneration !== this.antigravityWatcherGeneration) return;
          this.markWatcherHealthy('antigravity');
          if (!filename || !String(filename).endsWith('transcript.jsonl')) return;
          const delaySeconds = this.getConfiguration().antigravityFileWatchSeconds ?? 30;
          if (!(delaySeconds > 0)) {
            this.stopAntigravityWatching('feature-disabled');
            return;
          }
          this.antigravityWatchDebounce?.push(delaySeconds * 1000, () => {
            void this.refreshAntigravityData('watch');
          });
        });
        (this.antigravityWatchers ??= []).push(watcher);
        watcher.on('error', (error) => {
          if (
            activeGeneration !== this.antigravityWatcherGeneration ||
            !this.antigravityWatchers?.includes(watcher)
          ) return;
          this.closeAntigravityWatchers('cancelled');
          this.scheduleWatcherRecovery('antigravity', error);
        });
        this.antigravityWatcherLeases?.set(watcher, this.resourceOwnership.register({
          kind: 'watcher',
          capability: 'antigravity-index',
          scope: 'antigravity',
          creator: 'extension',
          stopConditions: [
            'window-blur',
            'feature-disabled',
            'extension-dispose',
            'settings-change',
            'cancelled',
          ],
          boundedException: 'none',
        }));
      } catch (error) {
        watchFailure ??= error;
      }
    }
    this.antigravityWatchedRootsKey =
      (this.antigravityWatchers?.length ?? 0) > 0 ? rootsKey : null;
    if (watchFailure) {
      this.scheduleWatcherRecovery('antigravity', watchFailure);
    }
  }

  private closeAntigravityWatchers(
    condition: Extract<
      ResourceStopCondition,
      'cancelled' | 'window-blur' | 'feature-disabled' | 'extension-dispose' | 'settings-change'
    > = 'settings-change',
  ): void {
    this.antigravityWatcherGeneration = (this.antigravityWatcherGeneration ?? 0) + 1;
    this.antigravityWatchDebounce?.clear();
    for (const watcher of this.antigravityWatchers ?? []) {
      const close = (): void => {
        try {
          watcher.close();
        } catch {
          // Ignore already-closed watcher.
        }
      };
      const lease = this.antigravityWatcherLeases?.get(watcher);
      if (lease?.active) this.trackResourceStop(lease.stop(condition, close));
      else close();
    }
    this.antigravityWatchers = [];
    this.antigravityWatcherLeases?.clear();
    this.antigravityWatchedRootsKey = null;
  }

  private stopAntigravityWatching(
    condition: Extract<
      ResourceStopCondition,
      'cancelled' | 'window-blur' | 'feature-disabled' | 'extension-dispose' | 'settings-change'
    > = 'settings-change',
  ): void {
    this.resetWatcherRecovery('antigravity', condition);
    this.closeAntigravityWatchers(condition);
  }

  private stopCodexWatching(
    condition: Extract<
      ResourceStopCondition,
      'cancelled' | 'window-blur' | 'feature-disabled' | 'extension-dispose' | 'settings-change'
    > = 'settings-change',
  ): void {
    this.resetWatcherRecovery('codex', condition);
    this.closeCodexWatchers(condition);
  }

  /**
   * Watch the OAuth credentials file so switching Claude accounts updates the
   * quota promptly. Without this, the quota stays on the previous account's
   * numbers for up to a full TTL (120 s) — long enough to read as "stuck on the
   * wrong account, only a window reload fixes it" (#45). On a change we drop the
   * cached quota and refetch; the api client re-reads the new token. Watches the
   * parent dir (the file is rewritten/replaced, which single-file watches miss)
   * and filters by name. macOS Keychain-stored credentials have no file to
   * watch — those still self-correct on the next refresh tick.
   */
  private startCredentialsWatching(recoveryAttempt = false): void {
    if (this.disposed || this.localDataClearedRequiresReload) return;
    if (!recoveryAttempt) {
      this.resetWatcherRecovery('credentials', 'cancelled');
    }
    if (!this.windowActivity.focused) {
      this.stopCredentialsWatching('window-blur');
      return;
    }
    if (!this.getConfiguration().usageLimitTracking) {
      this.stopCredentialsWatching('feature-disabled');
      return;
    }
    this.closeCredentialsWatcher('settings-change');
    const credsPath = this.apiClient.getCredentialsPath();
    const dir = path.dirname(credsPath);
    const name = path.basename(credsPath);
    if (!fs.existsSync(dir)) {
      if (recoveryAttempt) {
        // The profile can disappear briefly during an atomic login/profile
        // replacement. Keep the existing bounded recovery chain alive without
        // logging the private path or adding a second polling mechanism.
        this.scheduleWatcherRecovery('credentials', { code: 'ENOENT' });
      }
      return;
    }
    const readCredsStatSignature = (): string => {
      try {
        const st = fs.statSync(credsPath);
        return `${st.mtimeMs}:${st.size}`;
      } catch {
        return 'missing';
      }
    };
    this.lastCredentialsStatSignature = readCredsStatSignature();
    try {
      const activeGeneration = this.credentialsWatcherGeneration;
      const watcher = fs.watch(dir, (_event, filename) => {
        if (this.disposed || activeGeneration !== this.credentialsWatcherGeneration) return;
        this.markWatcherHealthy('credentials');
        if (!filename) {
          this.credentialsWatcherMissingFilenameEventsSinceRefresh += 1;
          const nextSig = readCredsStatSignature();
          if (nextSig === this.lastCredentialsStatSignature) {
            return;
          }
          this.lastCredentialsStatSignature = nextSig;
        } else if (String(filename) !== name) {
          return;
        } else {
          this.lastCredentialsStatSignature = readCredsStatSignature();
        }
        if (this.credsDebounceTimer) {
          const timer = this.credsDebounceTimer;
          const timerLease = this.credsDebounceTimerLease;
          this.credsDebounceTimer = undefined;
          this.credsDebounceTimerLease = undefined;
          if (timerLease?.active) {
            this.trackResourceStop(
              timerLease.stop('cancelled', () => clearTimeout(timer)),
            );
          } else {
            clearTimeout(timer);
          }
        }
        this.credsDebounceTimer = setTimeout(() => {
          const timerLease = this.credsDebounceTimerLease;
          this.credsDebounceTimer = undefined;
          this.credsDebounceTimerLease = undefined;
          if (timerLease?.active) {
            this.trackResourceStop(timerLease.stop('settled', () => undefined));
          }
          if (!this.disposed && activeGeneration === this.credentialsWatcherGeneration) {
            this.handleCredentialsChange();
          }
        }, 800);
        this.credsDebounceTimerLease = this.resourceOwnership.register({
          kind: 'timer',
          capability: 'quota',
          scope: 'claude',
          creator: 'extension',
          stopConditions: [
            'settled',
            'cancelled',
            'window-blur',
            'feature-disabled',
            'extension-dispose',
            'settings-change',
            'profile-change',
          ],
          boundedException: 'none',
        });
      });
      this.credsWatcher = watcher;
      watcher.on('error', (error) => {
        if (
          this.credsWatcher !== watcher ||
          activeGeneration !== this.credentialsWatcherGeneration
        ) return;
        this.closeCredentialsWatcher('cancelled');
        this.scheduleWatcherRecovery('credentials', error);
      });
      this.credsWatcherLease = this.resourceOwnership.register({
        kind: 'watcher',
        capability: 'quota',
        scope: 'claude',
        creator: 'extension',
        stopConditions: [
          'window-blur',
          'feature-disabled',
          'extension-dispose',
          'settings-change',
          'profile-change',
          'cancelled',
        ],
        boundedException: 'none',
      });
    } catch (error) {
      this.closeCredentialsWatcher('cancelled');
      this.scheduleWatcherRecovery('credentials', error);
    }
  }

  private handleCredentialsChange(): void {
    // The cached quota and any failure backoff belong to the previous
    // token/account. Clear both so a successful re-login retries immediately.
    this.cache.usageLimitsLastUpdate = new Date(0);
    this.cache.usageLimitsFailStreak = 0;
    this.cache.usageLimitsBackoffUntil = new Date(0);
    this.claudeProfileGeneration += 1;
    this.activeClaudeQuotaFingerprint = undefined;
    this.claudeFiveHourSamples = [];
    this.statusBar.setClaudeQuotaMeta?.(null, null);
    this.statusBar.updateQuota(this.cache.usageLimits ?? null, null);
    this.webviewProvider.setClaudeQuotaMeta?.(null, null);
    this.webviewProvider.updateQuotaPace?.(null);
    this.claudeWeeklyQuotaHistory = [];
    this.webviewProvider.updateWeeklyQuotaHistory([]);
    void this.refreshData(false, 'credentials');
  }

  private closeCredentialsWatcher(
    condition: Extract<
      ResourceStopCondition,
      | 'cancelled'
      | 'window-blur'
      | 'feature-disabled'
      | 'extension-dispose'
      | 'settings-change'
      | 'profile-change'
    > = 'settings-change',
  ): void {
    this.credentialsWatcherGeneration += 1;
    if (this.credsDebounceTimer) {
      const timer = this.credsDebounceTimer;
      const lease = this.credsDebounceTimerLease;
      this.credsDebounceTimer = undefined;
      this.credsDebounceTimerLease = undefined;
      if (lease?.active) {
        this.trackResourceStop(lease.stop(condition, () => clearTimeout(timer)));
      }
      else clearTimeout(timer);
    }
    const watcher = this.credsWatcher;
    const lease = this.credsWatcherLease;
    this.credsWatcher = undefined;
    this.credsWatcherLease = undefined;
    if (watcher) {
      const close = (): void => {
        try {
          watcher.close();
        } catch {
          // Already closed.
        }
      };
      if (lease?.active) this.trackResourceStop(lease.stop(condition, close));
      else close();
    }
  }

  private stopCredentialsWatching(
    condition: Extract<
      ResourceStopCondition,
      | 'window-blur'
      | 'feature-disabled'
      | 'extension-dispose'
      | 'settings-change'
      | 'profile-change'
    > = 'settings-change',
  ): void {
    this.resetWatcherRecovery('credentials', condition);
    this.closeCredentialsWatcher(condition);
  }

  /** True when Claude Code has written a log line in the last 60 s. */
  private isActive(): boolean {
    return Date.now() - this.lastActivityAt < 60000;
  }

  private suspendRecurringWork(): void {
    this.stopAutoRefresh('window-blur');
    this.stopQuotaColdRetry('window-blur');
    void this.cancelQuotaNetworks('window-blur');
    this.stopFileWatching('window-blur');
    this.stopCodexWatching('window-blur');
    this.stopAntigravityWatching('window-blur');
    this.stopCredentialsWatching('window-blur');
    if (this.antigravityRefreshing) {
      this.antigravityProvider?.cancel();
    }
    if (this.codexRefreshing && this.codexFirstBackfillActive) {
      this.scheduleFirstBackfillBlurDeadline();
    } else if (this.codexRefreshing) {
      this.codexWorkerCancellationRequested = true;
      void this.cancelCodexProviderAndWait();
    }
  }

  private resumeRecurringWork(): void {
    if (this.disposed || this.localDataClearedRequiresReload) return;
    this.stopFirstBackfillBlurDeadline('cancelled');
    this.startAutoRefresh();
    void this.startFileWatching();
    this.startCodexWatching();
    this.startAntigravityWatching();
    this.startCredentialsWatching();
    void this.refreshData(false, 'focus');
  }

  private handleWindowFocusChange(focused: boolean): void {
    if (this.disposed) return;
    this.webviewProvider.setAchievementWindowFocused?.(focused);
    const transition = this.windowActivity.update(focused);
    if (transition === 'suspend') {
      this.suspendRecurringWork();
    } else if (transition === 'resume') {
      this.resumeRecurringWork();
    }
  }

  private stopFirstBackfillBlurDeadline(
    condition: Extract<ResourceStopCondition, 'window-blur' | 'cancelled' | 'extension-dispose'> = 'cancelled',
  ): void {
    const timer = this.codexFirstBackfillBlurTimer;
    const lease = this.codexFirstBackfillBlurTimerLease;
    this.codexFirstBackfillBlurTimer = undefined;
    this.codexFirstBackfillBlurTimerLease = undefined;
    if (!timer) return;
    if (lease?.active) {
      this.trackResourceStop(lease.stop(condition, () => clearTimeout(timer)));
    } else {
      clearTimeout(timer);
    }
  }

  private scheduleFirstBackfillBlurDeadline(): void {
    if (
      this.disposed ||
      !this.codexRefreshing ||
      !this.codexFirstBackfillActive ||
      this.codexFirstBackfillBlurTimer
    ) return;
    const lease = this.resourceOwnership.register({
      kind: 'timer',
      capability: 'codex-history',
      scope: 'codex',
      creator: 'refresh-coordinator',
      stopConditions: ['window-blur', 'cancelled', 'extension-dispose'],
      boundedException: 'none',
    });
    const timer = setTimeout(() => {
      this.codexFirstBackfillBlurTimer = undefined;
      this.codexFirstBackfillBlurTimerLease = undefined;
      if (lease.active) {
        this.trackResourceStop(lease.stop('cancelled', () => undefined));
      }
      if (this.disposed || !this.codexRefreshing || !this.codexFirstBackfillActive) return;
      this.codexWorkerCancellationRequested = true;
      void this.cancelCodexProviderAndWait();
    }, ClaudeCodeUsageExtension.CODEX_FIRST_BACKFILL_BLUR_DEADLINE_MS);
    this.codexFirstBackfillBlurTimer = timer;
    this.codexFirstBackfillBlurTimerLease = lease;
  }

  /** Keep recurring work only in the active VS Code window. Each window owns a
   * separate Extension Host, so leaving timers and both provider watchers active
   * in every background window multiplies the same local scans. A focused window
   * catches up immediately; a background window stays idle until then. */
  private startWindowFocusRefresh(): void {
    this.context.subscriptions.push(
      vscode.window.onDidChangeWindowState((state) => {
        if (this.disposed) return;
        this.handleWindowFocusChange(state.focused);
      })
    );
  }

  private stopAutoRefresh(
    condition: Extract<
      ResourceStopCondition,
      'window-blur' | 'extension-dispose' | 'settings-change'
    > = 'settings-change',
  ): void {
    this.refreshGen += 1;
    const timer = this.refreshTimer;
    const lease = this.refreshTimerLease;
    this.refreshTimer = undefined;
    this.refreshTimerLease = undefined;
    if (timer) {
      if (lease?.active) {
        this.trackResourceStop(lease.stop(condition, () => clearTimeout(timer)));
      }
      else clearTimeout(timer);
    }
  }

  private startAutoRefresh(): void {
    if (this.disposed || this.localDataClearedRequiresReload) return;
    this.stopAutoRefresh();
    if (!this.windowActivity.focused) {
      return;
    }
    const gen = this.refreshGen;
    const tick = (): void => {
      if (this.disposed || gen !== this.refreshGen) {
        return; // superseded by a newer startAutoRefresh — stop this chain
      }
      const intervalMs = pollIntervalMs(this.getConfiguration().refreshInterval);
      this.refreshTimer = setTimeout(() => {
        const timerLease = this.refreshTimerLease;
        this.refreshTimer = undefined;
        this.refreshTimerLease = undefined;
        if (timerLease?.active) {
          this.trackResourceStop(timerLease.stop('settled', () => undefined));
        }
        if (this.disposed || gen !== this.refreshGen) return;
        this.refreshData(false, 'poll').finally(() => {
          if (!this.disposed && gen === this.refreshGen) {
            tick();
          }
        });
      }, intervalMs);
      this.refreshTimerLease = this.resourceOwnership.register({
        kind: 'timer',
        capability: 'refresh',
        scope: 'extension',
        creator: 'refresh-coordinator',
        stopConditions: [
          'settled',
          'window-blur',
          'extension-dispose',
          'settings-change',
        ],
        boundedException: 'none',
      });
    };
    tick();
  }

  /** Fetch real usage limits via OAuth, cached in memory for at most two
   * minutes. Durable history contains only schema-2 normalized observations;
   * the raw OAuth response is never retained by the extension. */
  private claudeProfileContinuitySignal(): string {
    return `profile-path-v1|${this.apiClient.getCredentialsPath()}`;
  }

  private refreshQuotaObservationViews(): void {
    this.claudeWeeklyQuotaHistory = this.activeClaudeQuotaFingerprint
      ? quotaStoreWeeklyObservations(
          this.quotaObservationStore,
          'claude',
          this.activeClaudeQuotaFingerprint,
        )
      : [];
    this.webviewProvider.updateWeeklyQuotaHistory(this.claudeWeeklyQuotaHistory);
    if (this.codexView?.weeklyValueInputs) {
      this.codexView.weeklyValueInputs = {
        ...this.codexView.weeklyValueInputs,
        observations: quotaStoreWeeklyObservations(
          this.quotaObservationStore,
          'codex',
        ),
      };
    }
    if (typeof (this.webviewProvider as unknown as { updateAntigravityWeeklyQuotaHistory?: unknown }).updateAntigravityWeeklyQuotaHistory === 'function') {
      const antigravityHistory = this.quotaObservationStore && this.quotaFingerprintSalt
        ? antigravityWeeklyObservations(this.quotaObservationStore, this.quotaFingerprintSalt)
        : [];
      this.webviewProvider.updateAntigravityWeeklyQuotaHistory(antigravityHistory);
    }
  }

  private async recordAntigravityQuotaObservations(
    limits: readonly import('./providers/providerTypes').ProviderLimitSnapshot[],
    shouldPersist: () => boolean,
  ): Promise<void> {
    if (!shouldPersist() || !this.quotaObservationRepository) return;
    const additions = antigravityQuotaCapturesFromLimits(limits, 'refresh');
    if (additions.length === 0) return;
    const store = await this.quotaObservationRepository.append(additions, { shouldPersist });
    if (!shouldPersist()) return;
    this.setQuotaObservationStore(store);
  }

  private async recordClaudeQuotaObservation(
    usage: ClaudeApiUsageResponse,
    observedAt: number,
    shouldPersist: () => boolean,
  ): Promise<void> {
    if (!shouldPersist()) return;
    const verifiedSignal = this.apiClient.getLastQuotaIdentitySignal();
    const identitySignal = verifiedSignal ?? this.claudeProfileContinuitySignal();
    const accountAttribution = verifiedSignal
      ? 'verified-local-signal' as const
      : 'profile-continuity' as const;
    const additions = claudeQuotaCapturesFromUsage(
      usage,
      identitySignal,
      accountAttribution,
      observedAt,
    );
    if (additions.length === 0) return;
    const store = await this.quotaObservationRepository.append(additions, {
      shouldPersist, scopeLabels: claudeQuotaScopeLabels(usage),
    });
    if (!shouldPersist()) return;
    this.setQuotaObservationStore(store);
    this.activeClaudeQuotaFingerprint = fingerprintForStableIdentity(
      this.quotaFingerprintSalt,
      'claude',
      identitySignal,
    );
    this.refreshQuotaObservationViews();
  }

  private async recordCodexQuotaObservations(
    observations: readonly WeeklyQuotaObservation[],
  ): Promise<void> {
    const generation = this.quotaObservationGeneration ?? 0;
    const shouldPersist = (): boolean => !this.disposed && !this.localDataClearedRequiresReload &&
      !this.clearingQuotaHistory && generation === (this.quotaObservationGeneration ?? 0);
    if (!shouldPersist()) return;
    const additions = codexQuotaCapturesFromWeeklyObservations(observations);
    if (additions.length === 0) {
      this.refreshQuotaObservationViews();
      return;
    }
    const previousStore = this.quotaObservationStore;
    const store = await this.quotaObservationRepository.append(additions, { shouldPersist });
    if (!shouldPersist()) return;
    const changed = !isDeepStrictEqual(previousStore, store);
    this.setQuotaObservationStore(store);
    if (changed) {
      this.refreshQuotaObservationViews();
      if (!this.disposed) this.syncProviderUiSafely('poll');
    }
  }

  /** Existing successful quota only. OFF performs no source/clock/storage work.
   * A zero cache time explicitly retires even a previously verified response.
   */
  private getClaudeQuotaPaceSnapshot(): QuotaPaceAdapterSnapshot | null {
    if (this.settings.get<boolean>('showWeeklyQuotaPace') !== true ||
        this.settings.get<boolean>('usageLimitTracking') !== true) return null;
    const observedAt = this.cache.usageLimitsLastUpdate.getTime();
    if (!(observedAt > 0) || !this.cache.usageLimits || this.cache.usageLimitsShared) return null;
    const signal = this.apiClient.getLastQuotaIdentitySignal();
    return this.claudeQuotaPaceSource.project({enabled: true, usage: this.cache.usageLimits,
      observedAt, verifiedAccountFingerprint: signal
        ? fingerprintForStableIdentity(this.quotaFingerprintSalt, 'claude', signal) ?? null : null});
  }

  private async maybeFetchUsageLimits(
    config: ExtensionConfig,
    options?: { force?: boolean },
  ): Promise<ClaudeApiUsageResponse | null> {
    if (
      this.disposed ||
      this.localDataClearedRequiresReload ||
      !config.usageLimitTracking || this.clearingQuotaHistory
    ) {
      return null;
    }
    const now = Date.now();
    const force = options?.force === true;
    const age = Date.now() - this.cache.usageLimitsLastUpdate.getTime();
    // Activity-aware cache: 20 s while Claude Code is actively writing (so the
    // quota keeps pace during high-consumption ultracode runs), 120 s when
    // idle (avoids hammering /usage on every file-watch tick). The /usage
    // client has its own 429 cool-down, so 20 s is safe.
    // Quota changes slowly (a coarse %), and /usage is an undocumented
    // endpoint that 429s if hit too often. Keep this well above the local
    // refresh cadence: 60 s while active, 120 s idle. Local cost still updates
    // every ~8 s via the fs watcher — only the quota number is throttled.
    const ttl = this.isActive() ? 60000 : 120000;
    // Bypass the cache when forced (e.g. macOS Keychain account switch) or when a cached window has already reset.
    if (!force && this.cache.usageLimits && age < ttl && !this.hasExpiredWindow(this.cache.usageLimits)) {
      return this.cache.usageLimits;
    }
    const profileGeneration = this.claudeProfileGeneration;
    const apiClient = this.apiClient;
    const observationGeneration = this.quotaObservationGeneration ?? 0;
    const controller = new AbortController();
    const current = (): boolean => !controller.signal.aborted && !this.disposed &&
      !this.localDataClearedRequiresReload && !this.clearingQuotaHistory &&
      observationGeneration === (this.quotaObservationGeneration ?? 0) &&
      profileGeneration === this.claudeProfileGeneration && apiClient === this.apiClient;
    const quotaNetworkLease = this.resourceOwnership.register({
      kind: 'network',
      capability: 'quota',
      scope: 'claude',
      creator: 'claude-api-client',
      stopConditions: [
        'settled',
        'cancelled',
        'window-blur',
        'feature-disabled',
        'extension-dispose',
        'settings-change',
        'profile-change',
      ],
      boundedException: 'none',
    });
    let markSettled!: () => void;
    const settled = new Promise<void>((resolve) => {
      markSettled = resolve;
    });
    this.activeQuotaNetworks.set(controller, {
      lease: quotaNetworkLease,
      settled,
    });
    const settleQuotaNetworkLease = async (): Promise<void> => {
      if (this.activeQuotaNetworks.has(controller)) {
        this.activeQuotaNetworks.delete(controller);
        markSettled();
      }
      if (quotaNetworkLease.active) {
        await quotaNetworkLease.stop(
          controller.signal.aborted ? 'cancelled' : 'settled',
          () => undefined,
        );
      }
    };
    const commitFetchedQuota = async (
      usage: ClaudeApiUsageResponse,
    ): Promise<ClaudeApiUsageResponse | null> => {
      const observedAt = Date.now();
      this.cache.usageLimits = usage;
      this.cache.usageLimitsShared = false;
      this.cache.usageLimitsLastUpdate = new Date(observedAt);
      this.cache.usageLimitsFailStreak = 0;
      // Even on success, hold off /usage for 30s — this floor also covers the
      // expired-window bypass so a just-rolled window can't trigger an immediate
      // refetch.
      this.cache.usageLimitsBackoffUntil = new Date(Date.now() + 30000);
      this.recordFiveHourBurnSample(usage, observedAt);
      await this.recordClaudeQuotaObservation(usage, observedAt, current);
      return current() ? usage : this.cache.usageLimits;
    };
    let shared: ClaudeApiUsageResponse | null = null;
    let fetched: ClaudeApiUsageResponse | null = null;
    let leaderCommitted = false;
    let leaderCommittedResult: ClaudeApiUsageResponse | null = null;
    let deferredToPeer = false;
    const quotaStoragePath = this.quotaObservationRepository?.storagePath;
    try {
      // Another window of this profile may already hold a fresher success for
      // the same account. The lookup shares this request's ownership, so a
      // blur, settings change or disposal cancels both.
      const inspectedFingerprint = !force && quotaStoragePath
        ? (await readFileFingerprint(quotaStoragePath))?.fingerprint
        : undefined;
      shared = force ? null : await this.adoptSharedQuota(ttl, controller.signal);
      // While backing off after a 429, keep the cached value without refetching.
      if (!shared && current() &&
          now >= this.cache.usageLimitsBackoffUntil.getTime()) {
        if (typeof quotaStoragePath === 'string' && quotaStoragePath.length > 0) {
          const coordinated = await this.getMultiWindowCoordinator().coordinateQuotaFetch({
            leaseTargetPath: `${quotaStoragePath}.coord`,
            authoritative: force,
            shouldCancel: () => !current(),
            tryAdoptShared: async () => {
              const fingerprint = (await readFileFingerprint(quotaStoragePath))?.fingerprint;
              return fingerprint === inspectedFingerprint ? null : this.adoptSharedQuota(ttl, controller.signal);
            },
            runLeader: async () => {
              let leaderUsage: ClaudeApiUsageResponse | null = null;
              try {
                leaderUsage = await apiClient.fetchUsageLimits(controller.signal);
              } finally {
                // Settle network ownership before persisting to disk so a
                // concurrent Clear All awaiting network cancellation never deadlocks.
                await settleQuotaNetworkLease();
              }
              fetched = leaderUsage;
              if (leaderUsage && current()) {
                leaderCommittedResult = await commitFetchedQuota(leaderUsage);
                leaderCommitted = true;
              }
              return leaderUsage;
            },
          });
          shared = coordinated.adopted ? coordinated.result : null;
          deferredToPeer = coordinated.role === 'follower';
        } else {
          fetched = await apiClient.fetchUsageLimits(controller.signal);
        }
      }
    } finally {
      await settleQuotaNetworkLease();
    }
    if (shared) {
      return current() ? shared : this.cache.usageLimits;
    }
    if (leaderCommitted) {
      return leaderCommittedResult;
    }
    if (deferredToPeer || !current() || now < this.cache.usageLimitsBackoffUntil.getTime()) {
      return this.cache.usageLimits;
    }
    if (fetched) {
      return commitFetchedQuota(fetched);
    }
    // Failed (usually a 429 or invalid/expired credentials). Exponentially back
    // off to one hour; a credentials-file change or another window's fresh
    // success clears this immediately.
    this.cache.usageLimitsFailStreak++;
    const backoffMs = quotaFailureBackoffMs(this.cache.usageLimitsFailStreak);
    this.cache.usageLimitsBackoffUntil = new Date(now + backoffMs);
    return this.cache.usageLimits;
  }

  /** Another window of this profile may already hold a fresher success for the
   * same account in the shared observation store; showing it costs no request.
   * The account must match the credentials this profile currently holds, and
   * the value keeps its original observation time, so it ages as it would in
   * the window that fetched it. */
  private async adoptSharedQuota(
    ttl: number,
    cancel: AbortSignal,
  ): Promise<ClaudeApiUsageResponse | null> {
    const profileGeneration = this.claudeProfileGeneration;
    const apiClient = this.apiClient;
    const observationGeneration = this.quotaObservationGeneration ?? 0;
    const since = this.cache.usageLimitsLastUpdate.getTime();
    const current = (): boolean => !cancel.aborted && !this.disposed &&
      !this.localDataClearedRequiresReload && !this.clearingQuotaHistory &&
      observationGeneration === (this.quotaObservationGeneration ?? 0) &&
      profileGeneration === this.claudeProfileGeneration && apiClient === this.apiClient;
    try {
      const store = await this.quotaObservationRepository.loadIfChanged();
      const now = Date.now();
      const fresh = (observedAt: number): boolean =>
        observedAt > since && observedAt <= now && now - observedAt < ttl;
      if (!current() || !store.observations.some((item) =>
        item.provider === 'claude' && fresh(item.observedAt))) return null;
      const signal = await apiClient.currentQuotaIdentitySignal();
      const sharedLabels = signal ? await this.quotaObservationRepository.loadScopeLabels() : [];
      if (!signal || !current()) return null;
      const fingerprint = fingerprintForStableIdentity(this.quotaFingerprintSalt, 'claude', signal);
      const shared = latestClaudeQuotaUsage(
        store,
        fingerprint,
        this.quotaFingerprintSalt,
        [...claudeQuotaScopeLabels(this.cache.usageLimits), ...sharedLabels],
      );
      if (!shared || !fresh(shared.observedAt) || this.hasExpiredWindow(shared.usage)) return null;
      this.setQuotaObservationStore(store);
      this.activeClaudeQuotaFingerprint = fingerprint;
      this.cache.usageLimits = shared.usage;
      this.cache.usageLimitsShared = true;
      this.cache.usageLimitsLastUpdate = new Date(shared.observedAt);
      this.cache.usageLimitsFailStreak = 0;
      this.cache.usageLimitsBackoffUntil = new Date(shared.observedAt + 30000);
      this.refreshQuotaObservationViews();
      const ts = new Date().toLocaleTimeString(undefined, { hour12: false });
      this.outputChannel.appendLine(
        `[${ts}] usage: shared from another window, observed ${Math.round((now - shared.observedAt) / 1000)}s ago`,
      );
      return shared.usage;
    } catch {
      // Sharing is only a shortcut; the window's own request path still runs.
      return null;
    }
  }

  /** True if any usage window's reset time has already passed (so the cached
   * utilisation is stale and a refetch is warranted). */
  private hasExpiredWindow(u: ClaudeApiUsageResponse): boolean {
    const now = Date.now();
    // Via the normalizer so scoped weekly caps count too: those live only in the
    // generic `limits` array, and a stale one is just as much a reason to refetch.
    return normalizeQuotaWindows(u).some((w) => {
      const t = Date.parse(w.resetsAt);
      return !isNaN(t) && t <= now;
    });
  }

  private async refreshData(
    forceReload: boolean = false,
    trigger: RefreshTrigger = 'poll'
  ): Promise<void> {
    if (this.disposed || this.localDataClearedRequiresReload) return;
    // `watch` reaches this shared path only from the Claude projects watcher.
    // Codex has its own watcher and quiet-delay setting, so refreshing it here
    // would bypass codex.fileWatchSeconds whenever Claude writes a JSONL line.
    if (trigger !== 'watch') {
      void this.refreshCodexData(trigger);
      if (this.antigravityProvider) {
        void this.refreshAntigravityData(trigger);
      }
    }
    const request = this.refreshGate.request(forceReload, trigger);
    if (request === null) {
      this.coalescedTriggersSinceRefresh += 1;
      return;
    }
    await this.startClaudeRefresh(request);
  }

  private startClaudeRefresh(request: RefreshRequest & {
    localOnly?: boolean; calibration?: AchievementCalibrationRefresh;
  }): Promise<void> {
    const operation = this.runRefresh(request);
    this.claudeRefreshDrain = operation;
    void operation.finally(() => {
      if (this.claudeRefreshDrain === operation) this.claudeRefreshDrain = null;
    }).catch(() => undefined);
    return operation;
  }

  private handleColdRefreshFailure(updateWebview: boolean, trigger: RefreshTrigger = 'poll'): void {
    this.recordRefreshState('claude', true, trigger);
    if (this.cache.manifest !== null) {
      // Preserve verified aggregates in both the host and status model. The
      // webview receives only compact anonymous failure metadata, never a
      // replacement error page or the exception that caused the failure.
      this.tryProviderUiUpdate(() => {
        const config = this.getConfiguration();
        const materialized = this.materializeClaudeDashboard(this.cache.claudeIndex, config, new Date(Date.now()));
        this.statusBar.updateUsageData(materialized.today, materialized.workspaceToday,
          I18n.t.statusBar.refreshFailed, undefined, materialized.month);
      });
      return;
    }
    reportColdRefreshFailure({
      hasLoadedManifest: this.cache.manifest !== null,
      updateWebview,
      error: I18n.t.statusBar.refreshFailed,
      onStatusError: (error) => {
        this.statusBar.updateUsageData(null, null, error);
        this.statusBar.updateContext(null);
      },
      onWebviewError: (error) => {
        this.tryProviderUiUpdate(() => this.webviewProvider.updateData(null, null, null, null, [], [], [], error, null));
      },
    });
  }

  /** Compare the complete, time-aware render contract, not token totals alone.
   * Keep only one snapshot; equivalent production polls reuse its references
   * without expiring accepted previews or rebuilding every hidden panel. */
  private materializeClaudeDashboard(index: ClaudeUsageIndex, config: ExtensionConfig, now: Date):
    ReturnType<typeof claudeUsageDashboardSnapshot> {
    const next = claudeUsageDashboardSnapshot(index, {
      achievementMoneyBackend: config.enableAchievements === false ? undefined : config.pricingBackend,
      workspacePath: vscode.workspace.workspaceFolders?.[0]?.uri.fsPath,
      projectGroupingMode: config.projectGroupingMode,
      contextWindowOverride: config.contextWindowOverride,
      now,
    });
    if (!isDeepStrictEqual(this.claudeRenderSnapshot, next)) this.claudeRenderSnapshot = next;
    return this.claudeRenderSnapshot!;
  }

  private async runRefresh(request: RefreshRequest & {
    localOnly?: boolean; calibration?: AchievementCalibrationRefresh;
  }): Promise<void> {
    const totalStarted = performance.now();
    const watcherEvents = this.watcherEventsSinceRefresh ?? 0;
    const coalescedTriggers = this.coalescedTriggersSinceRefresh ?? 0;
    const quotaWatcherMissingFilenameEvents =
      this.credentialsWatcherMissingFilenameEventsSinceRefresh ?? 0;
    this.watcherEventsSinceRefresh = 0;
    this.coalescedTriggersSinceRefresh = 0;
    this.credentialsWatcherMissingFilenameEventsSinceRefresh = 0;
    let updateWebview = request.trigger === 'manual';
    let current = () => !this.disposed;
    let indexCurrent = () => false;
    let failureStage: ClaudeRefreshStage = 'discovery';
    const observed: Partial<RefreshDiagnostic> = {};
    const recovery = this.claudeRefreshRecovery ??= new ClaudeRefreshRecovery();
    let recoveryRevision: string | undefined;
    const reportFailure = (reason: RefreshDiagnostic['failureReason']): void => {
      if (request.calibration) request.calibration.accepted = false;
      if (recoveryRevision !== undefined) recovery.fail(recoveryRevision);
      const budget = this.claudeFailureDiagnosticBudget ??= new ClaudeFailureDiagnosticBudget();
      if (!budget.accept(failureStage, reason)) return;
      this.outputChannel.appendLine(formatRefreshDiagnostic({
        trigger: request.trigger, filesDiscovered: null, filesChanged: null, filesReused: null,
        filesRemoved: null, filesFailed: null, bytesRead: null, linesParsed: null,
        bodyReads: null, aggregateMutations: null, manifestMs: null, readParseMs: null,
        aggregateRenderMs: null, ...observed,
        watcherEvents, coalescedTriggers, quotaWatcherMissingFilenameEvents,
        failureStage, failureReason: reason, totalMs: performance.now() - totalStarted,
      }));
    };
    let inPlaceBaseIndex: ClaudeUsageIndex | undefined;
    try {
      if (this.disposed || (request.calibration && !request.calibration.current())) return;
      const config = this.getConfiguration();
      this.selectClaudeUsageSource(config.dataDirectory);
      const generation = this.configurationGeneration;
      const achievementGeneration = this.achievementCalibrationGeneration ?? 0;
      const source = this.claudeUsageSource;
      let indexGeneration = this.claudeIndexGeneration ?? 0;
      const indexPersistenceCurrent = () => !this.clearingAllLocalData &&
        !this.localDataClearedRequiresReload && indexGeneration === (this.claudeIndexGeneration ?? 0) &&
        source === this.claudeUsageSourceKey(this.getConfiguration().dataDirectory) &&
        (!request.calibration || (achievementGeneration === (this.achievementCalibrationGeneration ?? 0) &&
          this.getConfiguration().enableAchievements !== false));
      const indexSourceCurrent = () => !this.disposed && indexPersistenceCurrent();
      indexCurrent = () => indexSourceCurrent() && (!request.calibration || request.calibration.current());
      current = () => indexCurrent() && generation === this.configurationGeneration;
      const snapshotNow = new Date(Date.now());
      updateWebview = this.shouldDeliverDashboard(request.trigger) ||
        (request.trigger === 'startup' && !this.claudeDashboardHydrated);

      // Account quota is independent from local JSONL. Do not let a slow OAuth
      // request delay the local usage refresh.
      if (shouldFetchQuotaForRefresh(request)) void this.maybeFetchUsageLimits(config).then((limits) => {
        if (!current()) return;
        const burn = this.getClaudeFiveHourBurn();
        const credStatus = this.getClaudeCredentialStatus();
        this.statusBar.setClaudeQuotaMeta?.(burn, credStatus);
        this.statusBar.updateQuota(limits, this.getClaudeQuotaPaceSnapshot());
        this.webviewProvider.setClaudeQuotaMeta?.(burn, credStatus);
        this.webviewProvider.updateQuota(limits);
        this.webviewProvider.updateQuotaPace?.(this.getClaudeQuotaPaceSnapshot(), this.cache.usageLimits ?? null);
        this.syncNativeUsageViews(this.getConfiguration());
        if (!limits && !this.cache.usageLimits && !this.quotaColdRetryDone) {
          this.quotaColdRetryDone = true;
          this.scheduleQuotaColdRetry();
        }
      }).catch(() => undefined);

      const timeZone = resolveTimeZone(config.timezone);
      const revisionForIndex = () => `${indexGeneration}:${config.enableContentAnalysis ? 1 : 0}:` +
        `${config.enableContentAnalysis ? config.advicePromptWindowDays : 0}:${timeZone}`;
      recoveryRevision = revisionForIndex();
      if (!recovery.admit(recoveryRevision, request.trigger)) {
        // Keep the last verified numbers and failed authority unchanged. An
        // explicit rapid retry gets feedback, but not another scan/body read.
        if (request.trigger === 'manual') this.publishRefreshState('claude', request.trigger, true);
        return;
      }

      const dataDirectory = await ClaudeDataLoader.findClaudeDataDirectory(
        config.dataDirectory || undefined
      );
      if (!current()) {
        if (!this.disposed) this.selectClaudeUsageSource(this.getConfiguration().dataDirectory);
        return;
      }
      if (!dataDirectory) {
        // Preserve discovery diagnostics and retry throttling. An optional
        // Claude home that has never existed is not a dashboard failure.
        const state = this.providerRefreshStates.claude;
        if (!config.dataDirectory && !process.env.CLAUDE_CONFIG_DIR?.trim() &&
            this.cache.manifest === null && !state.failed && state.lastSuccessfulAt === undefined) {
          this.statusBar.updateUsageData(null, null);
          this.statusBar.updateContext(null);
          if (updateWebview) this.tryProviderUiUpdate(() => this.webviewProvider.setLoading(false));
        } else {
          this.handleColdRefreshFailure(updateWebview, request.trigger);
        }
        reportFailure('source-unavailable');
        return;
      }

      const manifestStarted = performance.now();
      if (this.cache.dataDirectory !== null &&
        path.resolve(this.cache.dataDirectory) !== path.resolve(dataDirectory)) {
        this.clearClaudeUsageSource();
        indexGeneration = this.claudeIndexGeneration;
        recoveryRevision = revisionForIndex();
        recovery.admit(recoveryRevision, request.trigger);
      }
      failureStage = 'manifest';
      const watchedPaths = this.watchedChangedPaths;
      const canUseTargetedWatchManifest = request.trigger === 'watch' &&
        !request.forceReload &&
        this.cache.manifest !== null &&
        this.cache.dataDirectory === dataDirectory &&
        !this.watchedNeedsFullScan &&
        (watchedPaths?.size ?? 0) > 0;
      let manifest: UsageManifest;
      if (canUseTargetedWatchManifest && watchedPaths) {
        const batch = new Set(watchedPaths);
        watchedPaths.clear();
        try {
          manifest = await refreshManifestForPaths(this.cache.manifest!, batch);
        } catch {
          this.watchedNeedsFullScan = false;
          manifest = await scanUsageManifest([dataDirectory]);
        }
      } else {
        watchedPaths?.clear();
        this.watchedNeedsFullScan = false;
        manifest = await scanUsageManifest([dataDirectory]);
      }
      if (!current()) {
        if (!this.disposed) this.selectClaudeUsageSource(this.getConfiguration().dataDirectory);
        return;
      }
      const delta = diffUsageManifests(this.cache.manifest, manifest);
      const manifestMs = performance.now() - manifestStarted;
      Object.assign(observed, { filesDiscovered: manifest.entries.size,
        filesChanged: delta.changed.length, filesReused: delta.reused.length,
        filesRemoved: delta.removed.length, manifestMs });
      const directoryChanged = this.cache.dataDirectory !== dataDirectory;
      const needFullRefresh = shouldReloadUsage({
        forceReload: request.forceReload,
        directoryChanged,
        hasLoadedManifest: this.cache.manifest !== null,
        changedFiles: delta.changed.length,
        removedFiles: delta.removed.length,
      });

      const claudeSteadyTimeZone = this.cache.claudeIndex?.timeZone ?? timeZone;
      const claudeSteadyDay = dayKeyInZone(snapshotNow, claudeSteadyTimeZone);
      const claudeDayRolledOver =
        Boolean(this.cache.lastUpdate) &&
        this.cache.lastUpdate.getTime() > 0 &&
        dayKeyInZone(this.cache.lastUpdate, claudeSteadyTimeZone) !== claudeSteadyDay;
      const skipSteadyAchievements = Boolean(
        !needFullRefresh &&
        !request.calibration &&
        !claudeDayRolledOver &&
        this.cache.claudeIndex &&
        this.claudeAchievementSteadyKey &&
        this.claudeAchievementSteadyKey.index === this.cache.claudeIndex &&
        this.claudeAchievementSteadyKey.records === this.cache.records &&
        this.claudeAchievementSteadyKey.timeZone === claudeSteadyTimeZone &&
        this.claudeAchievementSteadyKey.day === claudeSteadyDay &&
        this.claudeAchievementSteadyKey.calibrationGen === (this.achievementCalibrationGeneration ?? 0) &&
        this.claudeAchievementSteadyKey.indexGen === (this.claudeIndexGeneration ?? 0) &&
        this.claudeAchievementSteadyKey.source === source &&
        this.claudeAchievementSteadyKey.pricingBackend === config.pricingBackend,
      );

      let achievementObservation: Awaited<ReturnType<UsageWebviewProvider['beginClaudeAchievementObservation']>>;
      if (!skipSteadyAchievements) {
        try {
          achievementObservation = await this.webviewProvider.beginClaudeAchievementObservation?.(indexCurrent, indexSourceCurrent);
        } catch (error) {
          if (request.calibration) throw error;
          /* Receipt provenance is optional; ordinary usage refresh must continue. */
        }
        if (!indexCurrent()) return;
      }
      const handoffAchievements = (materialized: ReturnType<typeof claudeUsageDashboardSnapshot>,
        records: ClaudeUsageRecord[], timeZone: string,
        proof?: ClaudeUsageIndexUpdateResult['achievementUsageDelta']) => {
        // Capture this accepted index, without building a set or consuming the
        // uncapped rows on warm refresh. Explicit calibration replays them later.
        const sessionRows = this.cache.claudeIndex.sessionRows;
        const accept = () => {
          this.webviewProvider.acceptClaudeAchievementSnapshot?.({
            allTime: records.length ? materialized.allTime : null,
            days: materialized.dailyForAllTime, sessions: materialized.sessions,
            sessionEvidence: materialized.achievementSessionEvidence, records, timeZone, money: materialized.achievementMoney,
            sessionHistoryEligibility: () => sessionRows.values(),
          }, achievementObservation, proof);
          this.claudeAchievementSteadyKey = {
            index: this.cache.claudeIndex,
            records,
            timeZone,
            day: dayKeyInZone(snapshotNow, timeZone),
            calibrationGen: this.achievementCalibrationGeneration ?? 0,
            indexGen: this.claudeIndexGeneration ?? 0,
            source,
            pricingBackend: config.pricingBackend,
          };
        };
        if (request.calibration) accept(); else this.tryProviderUiUpdate(accept);
      };

      if (!needFullRefresh) {
        if (this.pendingClaudeIndexSave && isAuthoritativeRefreshTrigger(request.trigger)) {
          await this.flushClaudeIndexSave();
          if (!current()) return;
        }
        failureStage = 'materialize';
        const materialized = this.materializeClaudeDashboard(this.cache.claudeIndex, config, snapshotNow);
        this.statusBar.updateContext(materialized.context);
        const timeZone = claudeSteadyTimeZone;
        const dayRolledOver = claudeDayRolledOver;
        if (this.cache.records.length > 0) {
          this.statusBar.updateUsageData(
            materialized.today,
            materialized.workspaceToday,
            undefined,
            undefined,
            materialized.month,
          );
          if (updateWebview) {
            this.tryProviderUiUpdate(() => {
              this.webviewProvider.updateData(
                materialized.session,
                materialized.today,
                materialized.last30Days,
                materialized.allTime,
                materialized.dailyForLast30Days,
                materialized.monthlyForAllTime,
                materialized.hourlyForToday,
                undefined,
                dataDirectory,
                this.cache.records,
                materialized.sessions,
                materialized.projects,
                this.cache.contentAnalysis,
                materialized.branches,
                materialized.workflows,
                materialized.costliestMessages,
                materialized.hourlyForLast30DaysByDay,
                materialized.projectUsageMatrix,
                materialized.dailyForAllTime,
                materialized.achievementSessionEvidence,
                timeZone,
                materialized.achievementMoney,
              );
              this.claudeDashboardHydrated = true;
            });
          }
          if (dayRolledOver) {
            this.cache.lastUpdate = new Date(snapshotNow.getTime());
            this.nativeTimeline?.refresh();
          }
        }
        this.cache.manifest = manifest;
        this.cache.dataDirectory = dataDirectory;
        handoffAchievements(materialized, this.cache.records, this.cache.claudeIndex.timeZone);
        this.recordRefreshState('claude', false, request.trigger);
        if (request.calibration) request.calibration.accepted = true;
        recovery.succeed(recoveryRevision);
        this.outputChannel.appendLine(formatRefreshDiagnostic({
          trigger: request.trigger,
          filesDiscovered: manifest.entries.size,
          filesChanged: 0,
          filesReused: delta.reused.length,
          filesRemoved: 0,
          filesFailed: 0,
          bytesRead: 0,
          linesParsed: 0,
          // No index pass occurs on this unchanged-manifest path: no source
          // bodies are opened and the existing aggregates are reused.
          bodyReads: 0,
          aggregateMutations: 0,
          watcherEvents,
          coalescedTriggers,
          quotaWatcherMissingFilenameEvents,
          manifestMs,
          readParseMs: 0,
          aggregateRenderMs: 0,
          totalMs: performance.now() - totalStarted,
        }));
        return;
      }

      // A non-null manifest, not records.length, distinguishes a cold load from
      // a successfully loaded empty corpus.
      if (this.cache.manifest === null) {
        this.statusBar.setLoading(true);
        if (updateWebview) {
          this.tryProviderUiUpdate(() => this.webviewProvider.setLoading(true));
        }
      }

      const baseIndex = directoryChanged
        ? createClaudeUsageIndex()
        : this.cache.claudeIndex;
      failureStage = 'planning';
      const storageDir = this.context?.globalStorageUri?.fsPath;
      const claudeSalt = this.claudeSalt;
      const workerIndexPath = storageDir && claudeSalt
        ? claudeIndexStoragePath(storageDir, dataDirectory, claudeSalt)
        : undefined;
      const client = this.claudeIndexClient;
      const canUseWorker = Boolean(client) &&
        (this.cache.manifest === null || baseIndex.files.size === 0 || this.claudeForceNextReload) &&
        !request.calibration;
      const forceReload = Boolean(request.forceReload || this.claudeForceNextReload);
      const loadInProcess = (): Promise<ClaudeUsageIndexUpdateResult> => {
        inPlaceBaseIndex = baseIndex;
        return updateClaudeUsageIndex(baseIndex, dataDirectory, {
          analyzeContent: config.enableContentAnalysis,
          windowDays: config.advicePromptWindowDays,
          manifest,
          mutateInPlace: true,
          beforeBodyReads: async () => {
            if (!indexCurrent()) throw new Error('achievement-calibration:source-retired');
          },
          // Explicit rebuilds remain quiet even if their underlying index happens
          // to reuse an append plan. Only an ordinary accepted observation proves live origin.
          achievementUsageWindow: request.forceReload ? undefined : achievementObservation?.window,
          onStage: (stage, counters) => {
            failureStage = stage;
            if (counters) Object.assign(observed, counters);
          },
          log: (line) => this.outputChannel.appendLine(
            `[${new Date().toLocaleTimeString(undefined, { hour12: false })}] ${line}`
          ),
        });
      };

      const runWorker = async (indexPath: string, salt: string) => {
        const workerLease = this.resourceOwnership.register({
          kind: 'worker',
          capability: 'claude-index',
          scope: 'claude',
          creator: 'claude-index-client',
          stopConditions: [
            'settled',
            'cancelled',
            'window-blur',
            'feature-disabled',
            'extension-dispose',
            'settings-change',
            'profile-change',
          ],
          boundedException: 'none',
        });
        try {
          failureStage = 'read-parse';
          const workerResult = await client!.refreshUnderLease({
            dataDirectory,
            indexPath,
            salt,
            analyzeContent: config.enableContentAnalysis,
            windowDays: config.advicePromptWindowDays,
            timeZone,
            pricingBackend: config.pricingBackend,
            customModelPricing: config.customModelPricing,
            forceReload,
            manifestEntries: [...manifest.entries.entries()],
            achievementUsageWindow: request.forceReload ? undefined : achievementObservation?.window,
          });
          if (!indexCurrent()) throw new Error('achievement-calibration:source-retired');
          await seedClaudeBaseHeader(indexPath, workerResult.persistedIndex);
          const hydrated = await restoreClaudeIndexFromDisk(
            workerResult.persistedIndex,
            manifest,
            salt,
            { probeMetadata: false, runtimeHints: workerResult.runtimeHints },
          );
          const hydratedRecords = [...hydrated.index.visibleRecords.values()];
          registerClaudeRecordTelemetry(
            hydratedRecords,
            collectClaudeIndexTelemetry(hydrated.index),
          );
          const result: ClaudeUsageIndexUpdateResult = {
            index: hydrated.index,
            records: hydratedRecords,
            contentAnalysis: hydrated.index.contentAnalysis,
            diagnostics: workerResult.diagnostics,
            ...(workerResult.achievementUsageDelta
              ? { achievementUsageDelta: workerResult.achievementUsageDelta }
              : {}),
          };
          this.outputChannel.appendLine(
            `[${new Date().toLocaleTimeString(undefined, { hour12: false })}] claude worker: disk=${workerResult.matchedFromDisk}/${manifest.entries.size}, bodies=${workerResult.diagnostics.bodyReads}, saved=${workerResult.savedToDisk}`,
          );
          return {
            result,
            verified: workerResult.diagnostics.filesFailed === 0,
            savedToDisk: workerResult.savedToDisk,
          };
        } finally {
          if (workerLease.active) {
            await workerLease.stop('settled', () => undefined);
          }
        }
      };

      let loaded: ClaudeUsageIndexUpdateResult;
      let deferredSave: typeof this.pendingClaudeIndexSave;
      try {
        if (workerIndexPath && claudeSalt && !request.calibration) {
          this.claudeForceNextReload = false;
          const authoritative = forceReload || isAuthoritativeRefreshTrigger(request.trigger);
          const live = request.trigger === 'poll' || request.trigger === 'watch' || request.trigger === 'focus';
          let dirty = false;
          let pendingDeltaUpserts = new Set<string>();
          let pendingDeltaRemovals = new Set<string>();
          let pendingNeedsFullSave = false;
          const coordinated = await this.getMultiWindowCoordinator().coordinateIndexRefresh<ClaudeUsageIndexUpdateResult>({
            indexPath: workerIndexPath,
            authoritative,
            shouldCancel: () => !indexCurrent(),
            tryAdopt: async () => {
              if (!indexCurrent()) return null;
              // Warm windows with a tiny delta do a ~1ms in-process tail append
              // instead of gunzipping and JSON-parsing the full disk index on the main thread.
              if (!forceReload && baseIndex.files.size > 0 && delta.changed.length + delta.removed.length <= 32) {
                return null;
              }
              const adopted = await adoptClaudeIndex({
                indexPath: workerIndexPath, salt: claudeSalt, timeZone, dataDirectory,
                analyzeContent: config.enableContentAnalysis, windowDays: config.advicePromptWindowDays,
              }, manifest);
              if (!adopted || !indexCurrent()) return null;
              const records = [...adopted.index.visibleRecords.values()];
              registerClaudeRecordTelemetry(records, collectClaudeIndexTelemetry(adopted.index));
              this.outputChannel.appendLine(
                `[${new Date().toLocaleTimeString(undefined, { hour12: false })}] claude worker: adopted shared disk index (${adopted.matchedFiles}/${manifest.entries.size})`,
              );
              return {
                index: adopted.index, records, contentAnalysis: adopted.index.contentAnalysis,
                diagnostics: adopted.diagnostics,
              };
            },
            runLeader: async () => {
              if (canUseWorker) {
                try {
                  const worker = await runWorker(workerIndexPath, claudeSalt);
                  if (worker.verified && indexCurrent()) {
                    this.clearPendingClaudeIndexSave();
                    this.claudeIndexLastSaveAt = Date.now();
                  }
                  return worker;
                } catch (error) {
                  if (error instanceof ClaudeWorkerError &&
                    (error.code === 'cancelled' || error.code === 'disposed')) throw error;
                  // Missing or failed worker uses the same elected leader.
                }
              }
              const result = await loadInProcess();
              const verified = result.diagnostics.filesFailed === 0 && indexCurrent() &&
                !this.clearingAllLocalData && !this.localDataClearedRequiresReload;
              const structural = result.diagnostics.changed.delete > 0 || result.diagnostics.changed.move > 0;
              const firstSave = this.claudeIndexLastSaveAt === undefined;
              const priorPending = this.pendingClaudeIndexSave?.path === workerIndexPath
                ? this.pendingClaudeIndexSave
                : undefined;
              pendingDeltaUpserts = new Set<string>(priorPending?.upsertedPaths);
              pendingDeltaRemovals = new Set<string>(priorPending?.removedPaths);
              pendingNeedsFullSave = Boolean(priorPending?.needsFullSave || firstSave || forceReload);
              if (result.persistedChanges) {
                for (const p of result.persistedChanges.upsertedPaths) {
                  pendingDeltaUpserts.add(p);
                  pendingDeltaRemovals.delete(p);
                }
                for (const p of result.persistedChanges.removedPaths) {
                  pendingDeltaRemovals.add(p);
                  pendingDeltaUpserts.delete(p);
                }
              } else {
                pendingNeedsFullSave = true;
              }
              dirty = verified && (firstSave || forceReload || structural || result.diagnostics.bodyReads > 0 ||
                pendingDeltaUpserts.size > 0 || pendingDeltaRemovals.size > 0 ||
                priorPending !== undefined);
              const savedToDisk = dirty && (firstSave || authoritative || structural || !live) &&
                await this.writeClaudeIndex(workerIndexPath, result.index, claudeSalt, indexCurrent, {
                  upsertedPaths: [...pendingDeltaUpserts],
                  removedPaths: [...pendingDeltaRemovals],
                  needsFullSave: pendingNeedsFullSave,
                });
              if (savedToDisk && indexCurrent()) {
                dirty = false;
                this.clearPendingClaudeIndexSave();
              }
              return { result, verified: verified && savedToDisk, savedToDisk };
            },
          });
          loaded = coordinated.result;
          if (coordinated.adopted && indexCurrent()) {
            this.clearPendingClaudeIndexSave();
            this.claudeIndexLastSaveAt ??= Date.now();
          }
          if (dirty) {
            deferredSave = {
              path: workerIndexPath,
              salt: claudeSalt,
              fingerprint: coordinated.fingerprint?.fingerprint,
              current: indexPersistenceCurrent,
              upsertedPaths: pendingDeltaUpserts,
              removedPaths: pendingDeltaRemovals,
              needsFullSave: pendingNeedsFullSave,
            };
          }
        } else {
          loaded = await loadInProcess();
        }
      } catch (error) {
        if (
          (error instanceof ClaudeWorkerError && (error.code === 'cancelled' || error.code === 'disposed')) ||
          error instanceof CodexIndexLeaseCancelledError ||
          (error instanceof CodexIndexLeaseBusyError && !isAuthoritativeRefreshTrigger(request.trigger))
        ) {
          return;
        }
        throw error;
      }
      Object.assign(observed, loaded.diagnostics);
      // The completed in-memory producer result is not another scan. Preserve
      // its verified native delta under source authority even after UI Cancel.
      const commitLoadedIndex = () => indexSourceCurrent() && commitRefreshSnapshot(
        manifest,
        { records: loaded.records, contentAnalysis: loaded.contentAnalysis },
        loaded.diagnostics.filesFailed,
        (nextManifest, snapshot) => {
          this.cache.records = snapshot.records;
          this.cache.contentAnalysis = snapshot.contentAnalysis;
          this.cache.claudeIndex = loaded.index;
          if (inPlaceBaseIndex) {
            commitInPlaceClaudeIndex(inPlaceBaseIndex);
            inPlaceBaseIndex = undefined;
          }
          this.cache.manifest = nextManifest;
          this.cache.dataDirectory = dataDirectory;
          this.cache.lastUpdate = new Date(snapshotNow.getTime());
          this.projectClaudeReady = true;
          this.nativeTimeline?.refresh();
          if (deferredSave) {
            this.pendingClaudeIndexSave = deferredSave;
            this.scheduleClaudeIndexSave();
          }
        }
      );
      if (!current()) {
        // A language/interval/display change revokes UI delivery, not verified
        // same-source work. The queued settings refresh can reconcile from this
        // index without repeating a cold read. Source, prices, clear-all and
        // disposal still revoke the index itself, including A -> B -> A changes.
        if (indexSourceCurrent()) {
          if (shouldCommitUsageLoad(loaded.diagnostics.filesFailed)) {
            failureStage = 'materialize';
            const materialized = this.materializeClaudeDashboard(loaded.index, config, snapshotNow);
            if (commitLoadedIndex()) {
              handoffAchievements(materialized, loaded.records, loaded.index.timeZone, loaded.achievementUsageDelta);
              if (request.calibration) {
                this.recordRefreshState('claude', false, request.trigger);
                request.calibration.accepted = true;
              }
              recovery.succeed(recoveryRevision);
            }
          } else {
            // A presentation generation cannot erase a verified same-source
            // failure or let the queued settings pass re-read it immediately.
            this.handleColdRefreshFailure(this.shouldDeliverDashboard(request.trigger), request.trigger);
            reportFailure(loaded.diagnostics.failureReason ?? 'read-failed');
          }
        }
        if (!this.disposed) this.selectClaudeUsageSource(this.getConfiguration().dataDirectory);
        return;
      }
      if (!shouldCommitUsageLoad(loaded.diagnostics.filesFailed)) {
        this.handleColdRefreshFailure(updateWebview, request.trigger);
        reportFailure(loaded.diagnostics.failureReason ?? 'read-failed');
        return;
      }

      const aggregateStarted = performance.now();
      failureStage = 'materialize';
      const records = loaded.records;
      const contentAnalysis = loaded.contentAnalysis;
      const materialized = this.materializeClaudeDashboard(loaded.index, config, snapshotNow);
      failureStage = 'commit';
      if (!commitLoadedIndex()) return;
      // Accepted-source observation is committed before either paused or live
      // presentation. Rendering failure cannot manufacture or erase its provenance.
      handoffAchievements(materialized, records, loaded.index.timeZone, loaded.achievementUsageDelta);
      failureStage = 'materialize';

      if (records.length === 0) {
        const error = 'No usage records found. Make sure Claude Code is running.';
        this.statusBar.updateUsageData(null, null, error);
        this.statusBar.updateContext(null);
        if (updateWebview) {
          this.tryProviderUiUpdate(() => {
            this.webviewProvider.updateData(null, null, null, null, [], [], [], error, dataDirectory);
            this.claudeDashboardHydrated = true;
          });
        }
      } else {
        const sessionData = materialized.session;
        const todayData = materialized.today;
        const workspaceTodayData = materialized.workspaceToday;
        const calendarMonthData = materialized.month;
        const rolling30Data = materialized.last30Days;
        const allTimeData = materialized.allTime;
        const dailyDataForRolling30 = materialized.dailyForLast30Days;
        const dailyDataForAllTime = materialized.monthlyForAllTime;
        const hourlyDataForToday = materialized.hourlyForToday;
        const hourlyDataForRolling30DaysByDay = materialized.hourlyForLast30DaysByDay;
        const sessionBreakdown = materialized.sessions;
        const projectBreakdown = materialized.projects;
        const branchBreakdown = materialized.branches;
        const workflowBreakdown = materialized.workflows;
        const costliestMessages = materialized.costliestMessages;

        // The status bar setting is explicitly "monthly cost" and therefore
        // keeps calendar-month semantics. The dashboard's middle range is the
        // more useful rolling 30-day view and receives a separate aggregate.
        this.statusBar.updateUsageData(todayData, workspaceTodayData, undefined, undefined, calendarMonthData);
        this.statusBar.updateContext(materialized.context);
        if (updateWebview) {
          this.tryProviderUiUpdate(() => {
            this.webviewProvider.updateData(sessionData, todayData, rolling30Data, allTimeData, dailyDataForRolling30, dailyDataForAllTime, hourlyDataForToday, undefined, dataDirectory, records, sessionBreakdown, projectBreakdown, contentAnalysis, branchBreakdown, workflowBreakdown, costliestMessages, hourlyDataForRolling30DaysByDay, materialized.projectUsageMatrix, materialized.dailyForAllTime, materialized.achievementSessionEvidence, loaded.index.timeZone, materialized.achievementMoney);
            this.claudeDashboardHydrated = true;
          });
        }
      }

      const aggregateRenderMs = performance.now() - aggregateStarted;
      observed.aggregateRenderMs = aggregateRenderMs;
      failureStage = 'commit';
      this.recordRefreshState('claude', false, request.trigger);
      if (request.calibration) request.calibration.accepted = true;
      recovery.succeed(recoveryRevision);
      this.outputChannel.appendLine(formatRefreshDiagnostic({
        trigger: request.trigger,
        filesDiscovered: manifest.entries.size,
        filesChanged: delta.changed.length,
        filesReused: delta.reused.length,
        filesRemoved: delta.removed.length,
        filesFailed: loaded.diagnostics.filesFailed,
        bytesRead: loaded.diagnostics.bytesRead,
        linesParsed: loaded.diagnostics.linesParsed,
        bodyReads: loaded.diagnostics.bodyReads,
        aggregateMutations: loaded.diagnostics.aggregateMutations,
        watcherEvents,
        coalescedTriggers,
        quotaWatcherMissingFilenameEvents,
        manifestMs,
        readParseMs: loaded.diagnostics.readParseMs,
        aggregateRenderMs,
        totalMs: performance.now() - totalStarted,
      }));
    } catch (error) {
      if (!current()) {
        if (indexCurrent()) {
          this.handleColdRefreshFailure(this.shouldDeliverDashboard(request.trigger), request.trigger);
          reportFailure(claudeRefreshFailureReason(error));
        }
        if (!this.disposed) this.selectClaudeUsageSource(this.getConfiguration().dataDirectory);
        return;
      }
      // Keep verified data authoritative. Report the actual failing phase,
      // not a fabricated scan/file failure, without exposing arbitrary errors.
      this.handleColdRefreshFailure(updateWebview, request.trigger);
      reportFailure(claudeRefreshFailureReason(error));
    } finally {
      if (inPlaceBaseIndex) {
        rollbackInPlaceClaudeIndex(inPlaceBaseIndex);
        inPlaceBaseIndex = undefined;
      }
      if (!this.disposed) this.syncProviderUiSafely(request.trigger);
      const next = this.refreshGate.complete();
      if (!this.disposed && next !== null) {
        queueMicrotask(() => void this.startClaudeRefresh(next));
      }
    }
  }

  dispose(): Promise<void> {
    this.releaseRecap?.dispose();
    if (this.disposal) return this.disposal;
    this.disposed = true;
    this.companionView?.dispose();
    this.nativeTimeline?.dispose();
    this.codexPublication = undefined;
    this.claudeRenderSnapshot = undefined;
    this.claudeFiveHourSamples = [];
    this.configurationGeneration += 1;
    this.disposal = (async () => {
      const failures: unknown[] = [];
      const capture = async (operation: Promise<unknown>): Promise<boolean> => {
        try {
          await operation;
          return true;
        } catch (error) {
          failures.push(error);
          return false;
        }
      };
      this.stopQuotaColdRetry('extension-dispose');
      this.stopAutoRefresh('extension-dispose');
      this.stopFirstBackfillBlurDeadline('extension-dispose');
      this.stopFileWatching('extension-dispose');
      this.stopCodexWatching('extension-dispose');
      this.stopAntigravityWatching('extension-dispose');
      this.stopCredentialsWatching('extension-dispose');
      await capture(Promise.all([
        this.cancelAdviceNetworks('extension-dispose'),
        this.cancelQuotaNetworks('extension-dispose'),
      ]));
      this.codexWorkerCancellationRequested = true;
      this.codexProvider.cancel();
      this.antigravityProvider?.cancel();
      this.claudeIndexClient?.cancel();
      const providerStopped = await capture(Promise.all([
        this.waitForCodexProviderRetirements(),
        this.codexProvider.dispose(),
        this.antigravityProvider ? this.antigravityProvider.dispose() : Promise.resolve(),
        this.claudeIndexClient ? this.claudeIndexClient.dispose() : Promise.resolve(),
      ]));
      await capture(this.flushClaudeIndexSave());
      await capture(this.claudeIndexSaveChain ?? Promise.resolve());
      while ((this.activeCodexRefreshes?.size ?? 0) > 0) {
        await Promise.allSettled([...this.activeCodexRefreshes]);
      }
      while ((this.activeAntigravityRefreshes?.size ?? 0) > 0) {
        await Promise.allSettled([...this.activeAntigravityRefreshes]);
      }
      if (providerStopped) {
        await capture(this.releaseCodexOwnership('extension-dispose'));
      }
      await capture(this.codexBackgroundStateWrite.catch((error) => {
        throw error;
      }));
      await capture(this.drainResourceStops());
      this.statusBar.dispose();
      this.webviewProvider.dispose();
      if (failures.length > 0) {
        const first = failures[0];
        throw first instanceof Error
          ? first
          : new Error('Extension resources could not be stopped safely');
      }
    })();
    return this.disposal;
  }
}

let activeExtension: ClaudeCodeUsageExtension | null = null;

export async function activate(context: vscode.ExtensionContext): Promise<void> {
  console.log('Claude Code Usage extension is now active');

  const settings = new SettingsStore(context);
  I18n.setLanguage(settings.get<string>('language') as any, vscode.env.language);
  const [secretMigrationFailure, quotaRuntime] = await Promise.all([
    settings.initializeSecretsForActivation(),
    initializeQuotaObservationRuntime(context, settings),
  ]);
  if (secretMigrationFailure) {
    const needsManualWorkspaceMigration =
      secretMigrationFailure === 'workspace-secret-requires-manual-migration';
    // Do not await the notification: the status bar and dashboard do not
    // require BYOK advice and must still activate in every Extension Host.
    void vscode.window.showWarningMessage(
      needsManualWorkspaceMigration
        ? I18n.t.popup.secretMigrationWorkspace
        : I18n.t.popup.secretMigrationFailed,
    );
  }
  const extension = new ClaudeCodeUsageExtension(
    context,
    settings,
    quotaRuntime,
  );
  activeExtension = extension;
  context.subscriptions.push({
    dispose: () => { void extension.dispose(); }
  });
}

export async function deactivate(): Promise<void> {
  console.log('Claude Code Usage extension is now deactivated');
  const extension = activeExtension;
  activeExtension = null;
  await extension?.dispose();
}
