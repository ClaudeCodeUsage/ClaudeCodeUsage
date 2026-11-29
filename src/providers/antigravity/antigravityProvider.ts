import { isAntigravityAvailable, resolveAntigravityRoots } from './antigravityDiscovery';
import {
  AntigravityIndexProgress,
  AntigravityIndexV1,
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
import { ProviderLimitSnapshot } from '../providerTypes';

export interface AntigravityProviderOptions {
  enabled: boolean;
  dataDirectory?: string;
  indexPath: string;
  salt: string;
  quotaEnabled?: boolean;
  quotaCliPath?: string;
}

export interface AntigravityIndexClientLike {
  refresh(
    input: {
      roots: string[];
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

export class AntigravityProvider {
  private lastSnapshot: AntigravityProviderSnapshot | null = null;
  private lastLimits: ProviderLimitSnapshot[] = [];
  private lastPrimaryLimit: ProviderLimitSnapshot | null = null;
  private lastQuotaErrorCode: string | undefined;

  constructor(
    private readonly options: AntigravityProviderOptions,
    private readonly indexClient: AntigravityIndexClientLike = new AntigravityIndexClient(),
    private quotaFetcher?: AntigravityQuotaFetcher,
  ) {}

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

  async loadPersistedSnapshot(): Promise<AntigravityProviderSnapshot | null> {
    if (!this.options.enabled) return null;
    const loaded = await loadAntigravityIndex(this.options.indexPath);
    if (!loaded || loaded.salt !== this.options.salt) return null;
    const snapshot: AntigravityProviderSnapshot = {
      provider: 'antigravity',
      index: loaded,
      limits: this.lastLimits,
      limit: this.lastPrimaryLimit,
      ...(this.lastQuotaErrorCode ? { quotaErrorCode: this.lastQuotaErrorCode } : {}),
    };
    this.lastSnapshot = snapshot;
    return snapshot;
  }

  async refresh(options: {
    profile?: 'background' | 'foreground';
    onProgress?: (progress: AntigravityIndexProgress) => void;
    quotaEnabled?: boolean;
    quotaCliPath?: string;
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
      const result = await this.indexClient.refresh(
        {
          roots,
          indexPath: this.options.indexPath,
          salt: this.options.salt,
          profile: options.profile ?? 'background',
        },
        (progress) => {
          lastProgress = progress;
          options.onProgress?.(progress);
        },
      );

      const quotaEnabled = options.quotaEnabled ?? this.options.quotaEnabled ?? false;
      if (quotaEnabled && this.quotaFetcher) {
        try {
          const quotaResult = await this.quotaFetcher({
            manual: options.profile === 'foreground',
            cliPath: options.quotaCliPath ?? this.options.quotaCliPath,
          });
          if (quotaResult.limits.length > 0) {
            this.lastLimits = quotaResult.limits;
            this.lastPrimaryLimit = quotaResult.primary;
            this.lastQuotaErrorCode = undefined;
          } else if (quotaResult.errorCode) {
            this.lastQuotaErrorCode = quotaResult.errorCode;
          }
        } catch {
          this.lastQuotaErrorCode = 'quota-fetch-failed';
        }
      } else if (!quotaEnabled) {
        this.lastLimits = [];
        this.lastPrimaryLimit = null;
        this.lastQuotaErrorCode = undefined;
      }

      const snapshot: AntigravityProviderSnapshot = {
        provider: 'antigravity',
        index: result.index,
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
