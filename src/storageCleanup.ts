import { lstat, readdir, readFile, rm, rmdir, unlink } from 'node:fs/promises';
import * as path from 'node:path';

const DEFAULT_MIN_AGE_MS = 5 * 60_000;
const DEFAULT_THROTTLE_MS = 10 * 60_000;
const QUARANTINE_MIN_AGE_MS = 30 * 24 * 60 * 60_000;
const QUARANTINE_PATTERN = /^codex-index-v1(?:-[a-f0-9]{64})?\.corrupt-(\d+)-\d+\.json$/;
const DEFAULT_PENDING_LOCK_STALE_MS = 30 * 60_000;

const PID_TEMP_PATTERNS: readonly RegExp[] = [
  /^codex-index-v1(?:-[a-f0-9]+)?\.json\.tmp-(\d+)-[a-f0-9-]+$/,
  /^antigravity-index-v1(?:-[a-f0-9]+)?\.json\.tmp-(\d+)-[a-f0-9-]+$/,
  /^claude-index-v1(?:-[a-f0-9]+)?\.json(?:\.delta)?\.tmp-(\d+)-[a-f0-9-]+$/,
  /^\.(?:quota-observations-v2|quota-scope-labels-v1)\.json\.(\d+)\.[a-f0-9]{12}\.tmp$/,
];
const LOCK_PENDING_PATTERN = /^.*\.lock\.pending-[a-f0-9-]+$/;
const COORDINATION_LOCK_PATTERN =
  /^(?:(?:claude|codex|antigravity)-index-v1(?:-[a-f0-9]+)?|quota-observations-v2)\.json(?:\.agy)?\.coord\.lock$/;

const lastSweepByDirectory = new Map<string, number>();

export interface StorageCleanupOptions {
  now?: number;
  minAgeMs?: number;
  throttleMs?: number;
  isProcessAlive?: (pid: number) => boolean;
}

export interface StorageCleanupResult {
  removedFiles: number;
  removedDirs: number;
}

function defaultIsProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return (error as NodeJS.ErrnoException)?.code !== 'ESRCH';
  }
}

function matchedTempPid(name: string): number | undefined {
  for (const pattern of PID_TEMP_PATTERNS) {
    const match = pattern.exec(name);
    if (!match) continue;
    const pid = Number(match[1]);
    if (Number.isInteger(pid) && pid > 0) return pid;
  }
  return undefined;
}

async function isPendingLockDirReapable(
  dirPath: string,
  now: number,
  isProcessAlive: (pid: number) => boolean,
): Promise<boolean> {
  let entries;
  try {
    entries = await readdir(dirPath, { withFileTypes: true });
  } catch {
    return false;
  }
  if (entries.length === 0) return true;
  for (const entry of entries) {
    if (!entry.isFile()) return false;
    try {
      const parsed = JSON.parse(await readFile(path.join(dirPath, entry.name), 'utf8')) as {
        pid?: unknown;
        createdAt?: unknown;
      };
      if (!Number.isInteger(parsed.pid) || (parsed.pid as number) <= 0) return false;
      const alive = isProcessAlive(parsed.pid as number);
      const stale = typeof parsed.createdAt === 'number' &&
        Number.isFinite(parsed.createdAt) &&
        now - parsed.createdAt >= DEFAULT_PENDING_LOCK_STALE_MS;
      if (alive && !stale) return false;
    } catch {
      return false;
    }
  }
  return true;
}

/** Only unlink the observed dead owner's unique token, never a replacement. */
async function reapDeadCoordinationLock(
  lockPath: string,
  isProcessAlive: (pid: number) => boolean,
): Promise<boolean> {
  try {
    const [owner, ...others] = await readdir(lockPath, { withFileTypes: true });
    if (!owner) {
      await rmdir(lockPath);
      return true;
    }
    if (!owner.isFile() || others.length !== 0 || !/^[a-f0-9-]{36}$/.test(owner.name)) return false;
    const ownerPath = path.join(lockPath, owner.name);
    const record = JSON.parse(await readFile(ownerPath, 'utf8')) as { pid: number; token: string };
    if (record.token !== owner.name || !Number.isInteger(record.pid) ||
        record.pid <= 0 || isProcessAlive(record.pid)) return false;
    await unlink(ownerPath);
    await rmdir(lockPath);
    return true;
  } catch {
    return false;
  }
}

/**
 * Best-effort throttled sweep of extension-owned orphaned temp files and aborted
 * `.lock.pending-*` directories and dead coordination leases. Never touches
 * symlinks, live-PID temp files, recent (< minAgeMs) artifacts, or unknown files.
 */
export async function sweepOrphanedStorageArtifacts(
  directory: string,
  options: StorageCleanupOptions = {},
): Promise<StorageCleanupResult> {
  const now = options.now ?? Date.now();
  const minAgeMs = Math.max(0, Math.floor(options.minAgeMs ?? DEFAULT_MIN_AGE_MS));
  const throttleMs = Math.max(0, Math.floor(options.throttleMs ?? DEFAULT_THROTTLE_MS));
  const isProcessAlive = options.isProcessAlive ?? defaultIsProcessAlive;
  const resolved = path.resolve(directory);

  if (throttleMs > 0) {
    const previous = lastSweepByDirectory.get(resolved);
    if (previous !== undefined && now >= previous && now - previous < throttleMs) {
      return { removedFiles: 0, removedDirs: 0 };
    }
    lastSweepByDirectory.set(resolved, now);
  }

  let names: string[];
  try {
    names = await readdir(resolved);
  } catch {
    return { removedFiles: 0, removedDirs: 0 };
  }

  let removedFiles = 0;
  let removedDirs = 0;

  for (const name of names) {
    const pid = matchedTempPid(name);
    const isPendingLock = pid === undefined && LOCK_PENDING_PATTERN.test(name);
    const isCoordinationLock = COORDINATION_LOCK_PATTERN.test(name);
    const quarantine = QUARANTINE_PATTERN.exec(name);
    if (pid === undefined && !isPendingLock && !isCoordinationLock && !quarantine) continue;

    const fullPath = path.join(resolved, name);
    let info;
    try {
      info = await lstat(fullPath);
    } catch {
      continue;
    }
    if (info.isSymbolicLink()) continue;
    const ageMs = now - info.mtimeMs;
    if (!Number.isFinite(ageMs) || ageMs < minAgeMs) continue;

    if (pid !== undefined || quarantine) {
      if (!info.isFile() || (pid !== undefined && isProcessAlive(pid)) ||
          (quarantine && now - Math.max(info.mtimeMs, Number(quarantine[1])) <= QUARANTINE_MIN_AGE_MS)) continue;
      try {
        await unlink(fullPath);
        removedFiles += 1;
      } catch {
        // Best-effort cleanup only.
      }
      continue;
    }

    if (isCoordinationLock) {
      if (info.isDirectory() && await reapDeadCoordinationLock(fullPath, isProcessAlive)) {
        removedDirs += 1;
      }
      continue;
    }

    if (info.isFile()) {
      try {
        await unlink(fullPath);
        removedFiles += 1;
      } catch {
        // Best-effort cleanup only.
      }
      continue;
    }

    if (info.isDirectory() && await isPendingLockDirReapable(fullPath, now, isProcessAlive)) {
      try {
        await rm(fullPath, { recursive: true, force: true });
        removedDirs += 1;
      } catch {
        // Best-effort cleanup only.
      }
    }
  }

  return { removedFiles, removedDirs };
}
