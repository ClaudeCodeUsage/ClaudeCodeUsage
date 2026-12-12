import { constants } from 'node:fs';
import { lstat, open } from 'node:fs/promises';

import {
  CodexIndexLeaseBusyError,
  CodexIndexLeaseCancelledError,
  acquireCodexIndexLease,
} from './providers/codex/codexIndexLease';

export const DEFAULT_INDEX_FRESHNESS_MS = 15_000;
export const DEFAULT_FOLLOWER_WAIT_MS = 15_000;
export const DEFAULT_INDEX_COORD_LEASE_STALE_MS = 120_000;
export const DEFAULT_QUOTA_COORD_LEASE_STALE_MS = 45_000;
export const DEFAULT_COORD_RETRY_DELAY_MS = 40;
const CLOCK_SKEW_TOLERANCE_MS = 5_000;

export interface FileFingerprint {
  fingerprint: string;
  size: number;
  mtimeMs: number;
}

export interface CoordinateIndexRefreshOptions<T> {
  indexPath: string;
  authoritative: boolean;
  freshnessMs?: number;
  followerWaitMs?: number;
  leaseStaleMs?: number;
  retryDelayMs?: number;
  shouldCancel?: () => boolean;
  now?: () => number;
  isProcessAlive?: (pid: number) => boolean;
  tryAdopt: (fingerprint: FileFingerprint) => Promise<T | null>;
  runLeader: () => Promise<{
    result: T;
    verified: boolean;
    savedToDisk?: boolean;
  }>;
}

export interface CoordinateIndexRefreshResult<T> {
  role: 'leader' | 'follower';
  adopted: boolean;
  result: T;
  fingerprint: FileFingerprint | null;
}

export interface CoordinateQuotaFetchOptions<T> {
  leaseTargetPath: string;
  authoritative: boolean;
  followerWaitMs?: number;
  leaseStaleMs?: number;
  retryDelayMs?: number;
  shouldCancel?: () => boolean;
  now?: () => number;
  isProcessAlive?: (pid: number) => boolean;
  tryAdoptShared: () => Promise<T | null>;
  runLeader: () => Promise<T | null>;
}

export interface CoordinateQuotaFetchResult<T> {
  role: 'leader' | 'follower';
  adopted: boolean;
  result: T | null;
}

/**
 * Authoritative user or calibration refreshes never skip via follower reuse.
 */
export function isAuthoritativeRefreshTrigger(trigger: string): boolean {
  return trigger === 'manual' || trigger === 'calibration';
}

/**
 * Read a symlink-safe `dev:ino:size:mtimeMs` fingerprint for a regular file.
 */
export async function readFileFingerprint(
  filePath: string,
): Promise<FileFingerprint | null> {
  try {
    const info = await lstat(filePath);
    if (!info.isFile() || info.isSymbolicLink()) {
      return null;
    }
    return {
      fingerprint: `${info.dev}:${info.ino}:${info.size}:${info.mtimeMs}`,
      size: info.size,
      mtimeMs: info.mtimeMs,
    };
  } catch {
    return null;
  }
}

export function isFingerprintFresh(
  fingerprint: FileFingerprint | null,
  nowMs: number,
  freshnessMs: number,
): fingerprint is FileFingerprint {
  if (!fingerprint || fingerprint.size <= 0 || freshnessMs <= 0) {
    return false;
  }
  const ageMs = nowMs - fingerprint.mtimeMs;
  return Number.isFinite(ageMs) && ageMs >= -CLOCK_SKEW_TOLERANCE_MS && ageMs < freshnessMs;
}

/**
 * Advance mtime on an unchanged, verified persisted index so peer windows see a
 * fresh lstat fingerprint without rewriting JSON or adding extra files.
 */
export async function touchIndexFreshness(
  indexPath: string,
  nowMs: number,
): Promise<void> {
  try {
    const info = await lstat(indexPath);
    if (!info.isFile() || info.isSymbolicLink()) {
      return;
    }
    const handle = await open(indexPath, constants.O_RDONLY | (constants.O_NOFOLLOW ?? 0));
    try {
      const current = await handle.stat();
      if (current.isFile() && current.dev === info.dev && current.ino === info.ino) {
        await handle.utimes(current.atime, new Date(nowMs));
      }
    } finally {
      await handle.close();
    }
  } catch {
    // Best-effort freshness signal only.
  }
}

/**
 * Coordinates cross-window index refreshes and quota fetches across multiple
 * VS Code Extension Host windows sharing one `globalStorage` directory.
 *
 * Uses `acquireCodexIndexLease` on sibling `.coord` targets (creating transient
 * `.coord.lock` / `.coord.lock.pending-<uuid>` directories that `storageCleanup`
 * already reaps on crash and never collide with worker `.lock` paths).
 */
export class MultiWindowCoordinator {
  private readonly lastOwnedWriteFingerprint = new Map<string, string>();
  async coordinateIndexRefresh<T>(
    options: CoordinateIndexRefreshOptions<T>,
  ): Promise<CoordinateIndexRefreshResult<T>> {
    const now = options.now ?? Date.now;
    const shouldCancel = options.shouldCancel ?? (() => false);
    const freshnessMs = options.freshnessMs ?? DEFAULT_INDEX_FRESHNESS_MS;
    let rejectedFingerprint: string | undefined;

    const ensureCurrent = (): void => {
      if (shouldCancel()) throw new CodexIndexLeaseCancelledError();
    };
    const adopt = async (): Promise<CoordinateIndexRefreshResult<T> | null> => {
      ensureCurrent();
      if (options.authoritative) return null;
      const fingerprint = await readFileFingerprint(options.indexPath);
      if (
        !isFingerprintFresh(fingerprint, now(), freshnessMs) ||
        fingerprint.fingerprint === rejectedFingerprint ||
        fingerprint.fingerprint === this.lastOwnedWriteFingerprint.get(options.indexPath)
      ) {
        return null;
      }
      const result = await options.tryAdopt(fingerprint);
      ensureCurrent();
      if (result === null) {
        rejectedFingerprint = fingerprint.fingerprint;
        return null;
      }
      return { role: 'follower', adopted: true, result, fingerprint };
    };

    const ready = await adopt();
    if (ready) return ready;

    const lease = await acquireCodexIndexLease(`${options.indexPath}.coord`, {
      timeoutMs: options.followerWaitMs ?? DEFAULT_FOLLOWER_WAIT_MS,
      staleMs: options.leaseStaleMs ?? DEFAULT_INDEX_COORD_LEASE_STALE_MS,
      retryDelayMs: options.retryDelayMs ?? DEFAULT_COORD_RETRY_DELAY_MS,
      shouldCancel,
      now,
      isProcessAlive: options.isProcessAlive,
    }).catch((error: unknown) => {
      if (error instanceof CodexIndexLeaseBusyError) return null;
      throw error;
    });
    try {
      // A peer may have published after the optimistic read, including before
      // the first lease attempt. Always recheck before starting any scan.
      const published = await adopt();
      if (published) return published;
      if (!lease) throw new CodexIndexLeaseBusyError();
      const leader = await options.runLeader();
      if (leader.verified && !shouldCancel() && !leader.savedToDisk) {
        await touchIndexFreshness(options.indexPath, now());
      }
      const fingerprint = await readFileFingerprint(options.indexPath);
      if (fingerprint) {
        this.lastOwnedWriteFingerprint.set(options.indexPath, fingerprint.fingerprint);
      }
      return { role: 'leader', adopted: false, result: leader.result, fingerprint };
    } finally {
      await lease?.release().catch(() => undefined);
    }
  }

  async coordinateQuotaFetch<T>(
    options: CoordinateQuotaFetchOptions<T>,
  ): Promise<CoordinateQuotaFetchResult<T>> {
    const shouldCancel = options.shouldCancel ?? (() => false);
    const noResult = { role: 'follower', adopted: false, result: null } as const;
    try {
      const lease = await acquireCodexIndexLease(options.leaseTargetPath, {
        timeoutMs: options.followerWaitMs ?? DEFAULT_FOLLOWER_WAIT_MS,
        staleMs: options.leaseStaleMs ?? DEFAULT_QUOTA_COORD_LEASE_STALE_MS,
        retryDelayMs: options.retryDelayMs ?? DEFAULT_COORD_RETRY_DELAY_MS,
        shouldCancel,
        now: options.now,
        isProcessAlive: options.isProcessAlive,
      }).catch((error: unknown) => {
        if (!options.authoritative && error instanceof CodexIndexLeaseBusyError) return null;
        throw error;
      });
      try {
        if (shouldCancel()) return noResult;
        if (!options.authoritative) {
          const shared = await options.tryAdoptShared();
          if (shouldCancel()) return noResult;
          if (shared !== null) return { role: 'follower', adopted: true, result: shared };
        }
        if (!lease) return noResult;
        const result = await options.runLeader();
        return { role: 'leader', adopted: false, result };
      } finally {
        await lease?.release().catch(() => undefined);
      }
    } catch (error) {
      if (error instanceof CodexIndexLeaseCancelledError) return noResult;
      throw error;
    }
  }
}
