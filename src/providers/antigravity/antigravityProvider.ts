import { isDeepStrictEqual } from 'node:util';
import { isAntigravityAvailable, resolveAntigravityRoots } from './antigravityDiscovery';
import {
  AntigravityFileAggregate,
  AntigravityIndexProgress,
  AntigravityIndexV1,
  AntigravityTimeBucket,
  createEmptyAntigravityIndex,
} from './antigravityIndex';
import {
  AntigravityIndexClient,
  AntigravityWorkerError,
} from './antigravityIndexClient';
import { loadAntigravityIndex } from './antigravityIndexStorage';
import {
  AntigravityProviderResult,
  AntigravityProviderSnapshot,
} from './antigravityUsage';
import { safeAntigravityIndexErrorCode } from './antigravityWorkerProtocol';
import { readAntigravityProjects, resolveAntigravityProjects } from './antigravityProjects';
import type { AntigravityProjectCatalog } from './antigravityProjectMatch';
import { ProviderLimitSnapshot, ProviderTokenCounts } from '../providerTypes';

export interface AntigravityProviderOptions {
  enabled: boolean;
  dataDirectory?: string;
  inferProjects?: boolean;
  indexPath: string;
  salt: string;
  quotaEnabled?: boolean;
  quotaCliPath?: string;
}

export interface AntigravityIndexClientLike {
  refresh(
    input: {
      roots: string[];
      projectCatalog?: AntigravityProjectCatalog;
      indexPath: string;
      salt: string;
      profile?: 'background' | 'foreground';
    },
    onProgress?: (progress: AntigravityIndexProgress) => void,
  ): Promise<{
    index: AntigravityIndexV1;
    indexChanged: boolean;
    bodyReads: number;
    failedFiles: number;
    metadataMs: number;
    parseMs: number;
  }>;
  cancel?(): void;
  whenIdle?(): Promise<void>;
  dispose(): void | Promise<void>;
}

export type AntigravityQuotaFetcher = (options: {
  manual: boolean;
  cliPath?: string;
}) => Promise<{
  limits: ProviderLimitSnapshot[];
  primary: ProviderLimitSnapshot | null;
  errorCode?: string;
}>;

export type AntigravitySharedQuotaResult = {
  limits: ProviderLimitSnapshot[];
  primary: ProviderLimitSnapshot | null;
  errorCode?: string;
};

export interface AntigravityQuotaSharingHooks {
  adoptSharedQuota?: () => Promise<AntigravitySharedQuotaResult | null>;
  coordinateQuotaFetch?: (
    runLeader: () => Promise<AntigravitySharedQuotaResult | null>,
  ) => Promise<{
    role: 'leader' | 'follower';
    adopted: boolean;
    result: AntigravitySharedQuotaResult | null;
  }>;
  onQuotaFetched?: (limits: ProviderLimitSnapshot[]) => Promise<void>;
}

interface AntigravityRefreshOptions {
  profile?: 'background' | 'foreground';
  /** Recalibration leaves the existing quota observation untouched. */
  localOnly?: boolean;
  quotaEnabled?: boolean;
  quotaCliPath?: string;
  quotaSharing?: AntigravityQuotaSharingHooks;
}

function sameProviderTokens(a: ProviderTokenCounts, b: ProviderTokenCounts): boolean {
  return (
    a.inputTotal === b.inputTotal &&
    (a.cachedInput ?? 0) === (b.cachedInput ?? 0) &&
    a.outputTotal === b.outputTotal &&
    (a.reasoningOutput ?? 0) === (b.reasoningOutput ?? 0) &&
    a.sourceTotal === b.sourceTotal
  );
}

function sameTokenMap(
  a: Record<string, ProviderTokenCounts>,
  b: Record<string, ProviderTokenCounts>,
): boolean {
  if (a === b) return true;
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !sameProviderTokens(a[key], b[key])) {
      return false;
    }
  }
  return true;
}

function sameTimeBucket(a: AntigravityTimeBucket, b: AntigravityTimeBucket): boolean {
  if (a === b) return true;
  return (
    a.turns === b.turns &&
    a.checkpoints === b.checkpoints &&
    sameProviderTokens(a.tokens, b.tokens) &&
    sameTokenMap(a.models, b.models)
  );
}

function sameBucketMap(
  a: Record<string, AntigravityTimeBucket> | undefined,
  b: Record<string, AntigravityTimeBucket> | undefined,
): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || !sameTimeBucket(a[key], b[key])) {
      return false;
    }
  }
  return true;
}

function sameNumberMap(a: Record<string, number>, b: Record<string, number>): boolean {
  if (a === b) return true;
  const aKeys = Object.keys(a);
  if (aKeys.length !== Object.keys(b).length) return false;
  for (const key of aKeys) {
    if (!Object.prototype.hasOwnProperty.call(b, key) || a[key] !== b[key]) {
      return false;
    }
  }
  return true;
}

function sameAntigravityFileAggregate(
  a: AntigravityFileAggregate,
  b: AntigravityFileAggregate,
): boolean {
  if (a === b) return true;
  return (
    a.fileKey === b.fileKey &&
    a.sessionKey === b.sessionKey &&
    a.shortId === b.shortId &&
    a.role === b.role &&
    a.size === b.size &&
    a.mtimeMs === b.mtimeMs &&
    a.ino === b.ino &&
    a.byteOffset === b.byteOffset &&
    a.maxStepIndex === b.maxStepIndex &&
    a.seenStepCount === b.seenStepCount &&
    a.hadTruncation === b.hadTruncation &&
    a.firstTimestamp === b.firstTimestamp &&
    a.lastTimestamp === b.lastTimestamp &&
    a.turns === b.turns &&
    a.checkpoints === b.checkpoints &&
    a.subagentCalls === b.subagentCalls &&
    a.projectKey === b.projectKey &&
    a.projectCatalogRevision === b.projectCatalogRevision &&
    sameProviderTokens(a.total, b.total) &&
    sameTokenMap(a.models, b.models) &&
    sameTokenMap(a.efforts, b.efforts) &&
    sameBucketMap(a.utcHours, b.utcHours) &&
    sameBucketMap(a.utcDays, b.utcDays) &&
    sameNumberMap(a.qualityFlags, b.qualityFlags)
  );
}

function sameAntigravityIndex(a: AntigravityIndexV1, b: AntigravityIndexV1): boolean {
  if (a === b) return true;
  if (
    a.schemaVersion !== b.schemaVersion ||
    a.salt !== b.salt ||
    a.coverage.totalFiles !== b.coverage.totalFiles ||
    a.coverage.complete !== b.coverage.complete ||
    a.coverage.failedFiles !== b.coverage.failedFiles ||
    a.coverage.indexedFiles !== b.coverage.indexedFiles ||
    a.coverage.totalBytes !== b.coverage.totalBytes ||
    a.coverage.indexedBytes !== b.coverage.indexedBytes
  ) {
    return false;
  }
  const aKeys = Object.keys(a.files);
  if (aKeys.length !== Object.keys(b.files).length) return false;
  for (const key of aKeys) {
    if (
      !Object.prototype.hasOwnProperty.call(b.files, key) ||
      !sameAntigravityFileAggregate(a.files[key], b.files[key])
    ) {
      return false;
    }
  }
  return true;
}

export class AntigravityProvider {
  private lastSnapshot: AntigravityProviderSnapshot | null = null;
  private lastProjectCatalogRevision: string | undefined;
  private lastLimits: ProviderLimitSnapshot[] = [];
  private lastPrimaryLimit: ProviderLimitSnapshot | null = null;
  private lastQuotaErrorCode: string | undefined;
  private lastPersistedQuotaObservedAt: number | undefined;

  constructor(
    private readonly options: AntigravityProviderOptions,
    private readonly indexClient: AntigravityIndexClientLike = new AntigravityIndexClient(),
    private quotaFetcher?: AntigravityQuotaFetcher,
  ) {}

  get indexPath(): string {
    return this.options.indexPath;
  }

  setQuotaFetcher(fetcher: AntigravityQuotaFetcher | undefined): void {
    this.quotaFetcher = fetcher;
  }

  getLastSnapshot(): AntigravityProviderSnapshot | null {
    return this.lastSnapshot;
  }

  async isAvailable(): Promise<boolean> {
    if (!this.options.enabled) return false;
    return isAntigravityAvailable(this.options.dataDirectory);
  }

  private projectCatalog() {
    if (this.options.inferProjects === false || this.options.dataDirectory?.trim()) return undefined;
    return readAntigravityProjects(this.options.salt);
  }

  async loadPersistedSnapshot(): Promise<AntigravityProviderSnapshot | null> {
    if (!this.options.enabled) return null;
    const loaded = await loadAntigravityIndex(this.options.indexPath);
    if (!loaded || loaded.salt !== this.options.salt) return null;
    const catalog = await this.projectCatalog();
    this.lastProjectCatalogRevision = catalog?.revision;
    const snapshot: AntigravityProviderSnapshot = {
      provider: 'antigravity',
      index: loaded,
      projectLabels: resolveAntigravityProjects(loaded, catalog),
      limits: this.lastLimits,
      limit: this.lastPrimaryLimit,
      ...(this.lastQuotaErrorCode ? { quotaErrorCode: this.lastQuotaErrorCode } : {}),
    };
    this.lastSnapshot = snapshot;
    return snapshot;
  }

  private async resolveQuota(options: AntigravityRefreshOptions): Promise<void> {
    if (options.localOnly) return;
    const quotaEnabled = options.quotaEnabled ?? this.options.quotaEnabled ?? false;
    if (!quotaEnabled) {
      if (this.lastLimits.length > 0) this.lastLimits = [];
      this.lastPrimaryLimit = null;
      this.lastQuotaErrorCode = undefined;
      return;
    }
    if (!this.quotaFetcher) {
      return;
    }
    const manual = options.profile === 'foreground';
    const sharing = options.quotaSharing;

    const applyResult = (quotaResult: AntigravitySharedQuotaResult | null): void => {
      if (!quotaResult) return;
      if (quotaResult.limits.length > 0) {
        if (!isDeepStrictEqual(this.lastLimits, quotaResult.limits)) {
          this.lastLimits = quotaResult.limits;
        }
        if (!isDeepStrictEqual(this.lastPrimaryLimit, quotaResult.primary)) {
          this.lastPrimaryLimit = quotaResult.primary;
        }
        this.lastQuotaErrorCode = quotaResult.errorCode;
      } else if (quotaResult.errorCode) {
        this.lastQuotaErrorCode = quotaResult.errorCode;
      }
    };

    const runCliAndPersist = async (): Promise<AntigravitySharedQuotaResult> => {
      const quotaResult = await this.quotaFetcher!({
        manual,
        cliPath: options.quotaCliPath ?? this.options.quotaCliPath,
      });
      if (quotaResult.limits.length > 0 && !quotaResult.errorCode && sharing?.onQuotaFetched) {
        const observedAt = quotaResult.limits.reduce((max, item) => Math.max(max, item.observedAt), 0);
        if (observedAt !== this.lastPersistedQuotaObservedAt) {
          try {
            await sharing.onQuotaFetched(quotaResult.limits);
            this.lastPersistedQuotaObservedAt = observedAt;
          } catch {
            // Quota history persistence is best effort.
          }
        }
      }
      return quotaResult;
    };

    try {
      if (!manual && sharing?.adoptSharedQuota) {
        const adopted = await sharing.adoptSharedQuota().catch(() => null);
        if (adopted && adopted.limits.length > 0) {
          applyResult(adopted);
          return;
        }
      }
      if (sharing?.coordinateQuotaFetch) {
        const coordinated = await sharing.coordinateQuotaFetch(runCliAndPersist);
        applyResult(coordinated.result);
        return;
      }
      const fetched = await runCliAndPersist();
      applyResult(fetched);
    } catch {
      this.lastQuotaErrorCode = 'quota-fetch-failed';
    }
  }

  /**
   * Adopt a freshly persisted Antigravity index produced by a peer window
   * without spawning an indexing Worker, while still resolving shared quota.
   */
  async adoptPersistedSnapshot(options: AntigravityRefreshOptions = {},
    expectedIndex?: AntigravityIndexV1): Promise<AntigravityProviderResult | null> {
    if (!this.options.enabled) return null;
    const loaded = await loadAntigravityIndex(this.options.indexPath);
    if (!loaded || loaded.salt !== this.options.salt || !loaded.coverage.complete) return null;
    // JSON storage drops undefined fields and the Worker clone can change
    // dictionary prototypes. Compare one persisted contribution at a time.
    if (expectedIndex && !sameAntigravityIndex(loaded, expectedIndex)) return null;
    const catalog = await this.projectCatalog();
    if (Object.values(loaded.files).some(file => file.projectCatalogRevision !== catalog?.revision)) return null;
    await this.resolveQuota(options);
    const catalogRevision = catalog?.revision;
    const canReuseSnapshot = Boolean(
      this.lastSnapshot &&
      sameAntigravityIndex(this.lastSnapshot.index, loaded),
    );
    const stableIndex = expectedIndex ?? (canReuseSnapshot ? this.lastSnapshot!.index : loaded);
    const projectLabels =
      canReuseSnapshot && catalogRevision === this.lastProjectCatalogRevision
        ? this.lastSnapshot!.projectLabels
        : resolveAntigravityProjects(stableIndex, catalog);
    this.lastProjectCatalogRevision = catalogRevision;
    const snapshot: AntigravityProviderSnapshot = {
      provider: 'antigravity',
      index: stableIndex,
      projectLabels,
      limits: this.lastLimits,
      limit: this.lastPrimaryLimit,
      ...(this.lastQuotaErrorCode ? { quotaErrorCode: this.lastQuotaErrorCode } : {}),
    };
    this.lastSnapshot = snapshot;
    const outcome = loaded.coverage.totalFiles === 0 ? 'unavailable' : 'success';
    return { outcome, snapshot };
  }

  async refresh(options: AntigravityRefreshOptions & {
    onProgress?: (progress: AntigravityIndexProgress) => void;
  } = {}): Promise<AntigravityProviderResult> {
    if (!this.options.enabled) {
      const empty: AntigravityProviderSnapshot = {
        provider: 'antigravity',
        index: createEmptyAntigravityIndex(this.options.salt),
        limits: [],
        limit: null,
      };
      return { outcome: 'unavailable', snapshot: empty };
    }

    const roots = resolveAntigravityRoots(this.options.dataDirectory);
    let lastProgress: AntigravityIndexProgress | undefined;

    try {
      const catalog = await this.projectCatalog();
      const result = await this.indexClient.refresh(
        {
          roots,
          ...(catalog ? { projectCatalog: catalog } : {}),
          indexPath: this.options.indexPath,
          salt: this.options.salt,
          profile: options.profile ?? 'background',
        },
        (progress) => {
          lastProgress = progress;
          options.onProgress?.(progress);
        },
      );

      await this.resolveQuota(options);

      const canReuseIndex = Boolean(
        !result.indexChanged &&
        this.lastSnapshot &&
        sameAntigravityIndex(this.lastSnapshot.index, result.index),
      );
      const stableIndex = canReuseIndex ? this.lastSnapshot!.index : result.index;
      const catalogRevision = catalog?.revision;
      const projectLabels =
        canReuseIndex && catalogRevision === this.lastProjectCatalogRevision
          ? this.lastSnapshot!.projectLabels
          : resolveAntigravityProjects(stableIndex, catalog);
      this.lastProjectCatalogRevision = catalogRevision;

      const snapshot: AntigravityProviderSnapshot = {
        provider: 'antigravity',
        index: stableIndex,
        projectLabels,
        limits: this.lastLimits,
        limit: this.lastPrimaryLimit,
        ...(this.lastQuotaErrorCode ? { quotaErrorCode: this.lastQuotaErrorCode } : {}),
      };
      this.lastSnapshot = snapshot;

      const outcome =
        result.index.coverage.totalFiles === 0
          ? 'unavailable'
          : result.index.coverage.complete && result.failedFiles === 0
            ? 'success'
            : 'partial';

      return {
        outcome,
        snapshot,
        indexChanged: result.indexChanged,
        ...(lastProgress ? { progress: lastProgress } : {}),
      };
    } catch (error) {
      const code =
        error instanceof AntigravityWorkerError
          ? safeAntigravityIndexErrorCode(error.code)
          : 'refresh-failed';
      const fallbackSnapshot = this.lastSnapshot ?? {
        provider: 'antigravity',
        index: createEmptyAntigravityIndex(this.options.salt),
        limits: this.lastLimits,
        limit: this.lastPrimaryLimit,
      };
      return {
        outcome: 'error',
        failureCode: code,
        snapshot: fallbackSnapshot,
        ...(lastProgress ? { progress: lastProgress } : {}),
      };
    }
  }

  cancel(): void {
    this.indexClient.cancel?.();
  }

  async whenIdle(): Promise<void> {
    await this.indexClient.whenIdle?.();
  }

  async dispose(): Promise<void> {
    await this.indexClient.dispose();
  }
}
