import { randomUUID } from 'node:crypto';
import {
  mkdir,
  lstat,
  open,
  readdir,
  readFile,
  rename,
  rm,
  rmdir,
  unlink,
} from 'node:fs/promises';
import * as path from 'node:path';
import { sweepOrphanedStorageArtifacts } from '../../storageCleanup';

const DEFAULT_RETRY_DELAY_MS = 50;
const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_STALE_MS = 30 * 60_000;
const DEFAULT_EMPTY_DIR_STALE_MS = 2_000;

interface CodexIndexLeaseOwner {
  pid: number;
  token: string;
  createdAt: number;
}

interface CodexIndexLeaseObservation {
  legacyFile?: boolean;
  emptyDir?: boolean;
  owner?: CodexIndexLeaseOwner;
  ownerFile?: string;
  stale: boolean;
}

export interface CodexIndexLease {
  release(): Promise<void>;
}

export interface CodexIndexLeaseOptions {
  now?: () => number;
  shouldCancel?: () => boolean;
  retryDelayMs?: number;
  timeoutMs?: number;
  staleMs?: number;
  sleep?: (milliseconds: number) => Promise<void>;
  isProcessAlive?: (pid: number) => boolean;
}

export class CodexIndexLeaseBusyError extends Error {
  readonly code = 'busy';

  constructor() {
    super('Another Codex usage refresh is already running');
    this.name = 'CodexIndexLeaseBusyError';
  }
}

export class CodexIndexLeaseCancelledError extends Error {
  readonly code = 'cancelled';

  constructor() {
    super('Codex indexing was cancelled');
    this.name = 'CodexIndexLeaseCancelledError';
  }
}

function isErrorCode(error: unknown, code: string): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    'code' in error &&
    (error as NodeJS.ErrnoException).code === code
  );
}

function isPublishConflict(error: unknown): boolean {
  return (
    isErrorCode(error, 'EEXIST') ||
    isErrorCode(error, 'ENOTEMPTY') ||
    isErrorCode(error, 'EISDIR') ||
    isErrorCode(error, 'ENOTDIR')
  );
}

function parseOwner(value: string): CodexIndexLeaseOwner | undefined {
  try {
    const parsed = JSON.parse(value) as Partial<CodexIndexLeaseOwner>;
    if (
      Number.isInteger(parsed.pid) &&
      (parsed.pid ?? 0) > 0 &&
      typeof parsed.token === 'string' &&
      parsed.token.length > 0 &&
      typeof parsed.createdAt === 'number' &&
      Number.isFinite(parsed.createdAt)
    ) {
      return parsed as CodexIndexLeaseOwner;
    }
  } catch {
    // A malformed owner is treated as busy rather than deleting unknown data.
  }
  return undefined;
}

function processIsAlive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch (error) {
    return !isErrorCode(error, 'ESRCH');
  }
}

async function delay(milliseconds: number): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve, milliseconds));
}

export async function observeLease(
  lockPath: string,
  now: number,
  staleMs: number,
  isProcessAlive: (pid: number) => boolean,
): Promise<CodexIndexLeaseObservation | undefined> {
  let lockInfo;
  try {
    lockInfo = await lstat(lockPath);
  } catch (error) {
    if (isErrorCode(error, 'ENOENT')) {
      return undefined;
    }
    throw error;
  }
  if (lockInfo.isSymbolicLink()) {
    return { stale: false };
  }
  if (!lockInfo.isDirectory()) {
    if (!lockInfo.isFile()) {
      return { stale: false };
    }
    let owner: CodexIndexLeaseOwner | undefined;
    try {
      owner = parseOwner(await readFile(lockPath, 'utf8'));
    } catch (error) {
      if (isErrorCode(error, 'ENOENT')) {
        return undefined;
      }
      throw error;
    }
    if (!owner) {
      return { stale: false };
    }
    return {
      legacyFile: true,
      owner,
      ownerFile: lockPath,
      stale: (
        now - owner.createdAt >= staleMs ||
        !isProcessAlive(owner.pid)
      ),
    };
  }

  let entries;
  try {
    entries = await readdir(lockPath, { withFileTypes: true });
  } catch (error) {
    if (isErrorCode(error, 'ENOENT')) {
      return undefined;
    }
    if (isErrorCode(error, 'ENOTDIR')) {
      // The path changed between lstat() and readdir(); fail closed for this
      // attempt and let the next retry observe one coherent lease shape.
      return { stale: false };
    }
    throw error;
  }

  if (entries.length === 0) {
    // Live directory leases are published atomically via rename() with their
    // owner file already inside. An empty lock directory can only remain after
    // an interrupted release (for example, exit or transient Windows EBUSY
    // between unlink and rmdir); treat it as stale once past the grace window.
    const emptyStaleMs = Math.min(staleMs, DEFAULT_EMPTY_DIR_STALE_MS);
    return {
      emptyDir: true,
      stale: now - lockInfo.mtimeMs >= emptyStaleMs,
    };
  }

  const candidates: Array<{
    owner: CodexIndexLeaseOwner;
    ownerFile: string;
  }> = [];
  for (const entry of entries) {
    if (!entry.isFile()) {
      continue;
    }
    const ownerFile = path.join(lockPath, entry.name);
    let owner: CodexIndexLeaseOwner | undefined;
    try {
      owner = parseOwner(await readFile(ownerFile, 'utf8'));
    } catch (error) {
      if (isErrorCode(error, 'ENOENT')) {
        continue;
      }
      throw error;
    }
    if (owner?.token === entry.name) {
      candidates.push({ owner, ownerFile });
    }
  }

  // A valid directory lease has exactly one token-named owner file. Unknown
  // or partially modified directories stay busy rather than being destroyed.
  if (candidates.length !== 1 || entries.length !== 1) {
    return { stale: false };
  }
  const candidate = candidates[0];
  return {
    ...candidate,
    stale: (
      now - candidate.owner.createdAt >= staleMs ||
      !isProcessAlive(candidate.owner.pid)
    ),
  };
}

export async function reapObservedLease(
  lockPath: string,
  observed: CodexIndexLeaseObservation,
): Promise<boolean> {
  if (!observed.stale) {
    return false;
  }
  if (observed.emptyDir) {
    try {
      // rmdir() atomically refuses if any entry appeared inside lockPath.
      await rmdir(lockPath);
      return true;
    } catch (error) {
      if (isErrorCode(error, 'ENOENT')) {
        return true;
      }
      if (
        isErrorCode(error, 'ENOTEMPTY') ||
        isErrorCode(error, 'EEXIST') ||
        isErrorCode(error, 'EBUSY') ||
        isErrorCode(error, 'EPERM')
      ) {
        return false;
      }
      throw error;
    }
  }
  if (!observed.ownerFile) {
    return false;
  }
  try {
    // The token is part of the pathname, so a delayed reaper can only remove
    // the owner it observed. A replacement lease has a different UUID file.
    await unlink(observed.ownerFile);
  } catch (error) {
    if (
      isErrorCode(error, 'ENOENT') ||
      (
        observed.legacyFile &&
        (isErrorCode(error, 'EISDIR') || isErrorCode(error, 'EPERM'))
      )
    ) {
      return false;
    }
    throw error;
  }
  try {
    await rmdir(lockPath);
  } catch (error) {
    if (
      isErrorCode(error, 'ENOENT') ||
      isErrorCode(error, 'ENOTEMPTY') ||
      isErrorCode(error, 'EEXIST')
    ) {
      return true;
    }
    throw error;
  }
  return true;
}

export async function acquireCodexIndexLease(
  indexPath: string,
  options: CodexIndexLeaseOptions = {},
): Promise<CodexIndexLease> {
  const lockPath = `${indexPath}.lock`;
  const now = options.now ?? Date.now;
  const shouldCancel = options.shouldCancel ?? (() => false);
  const retryDelayMs = Math.max(
    0,
    Math.floor(options.retryDelayMs ?? DEFAULT_RETRY_DELAY_MS),
  );
  const timeoutMs = Math.max(
    0,
    Math.floor(options.timeoutMs ?? DEFAULT_TIMEOUT_MS),
  );
  const staleMs = Math.max(
    1,
    Math.floor(options.staleMs ?? DEFAULT_STALE_MS),
  );
  const sleep = options.sleep ?? delay;
  const isProcessAlive = options.isProcessAlive ?? processIsAlive;
  const startedAt = now();
  await mkdir(path.dirname(indexPath), { recursive: true });
  void sweepOrphanedStorageArtifacts(path.dirname(indexPath)).catch(() => undefined);
  let transientEnoentRetries = 0;
  let transientPublishRetries = 0;

  while (true) {
    if (shouldCancel()) {
      throw new CodexIndexLeaseCancelledError();
    }
    const owner: CodexIndexLeaseOwner = {
      pid: process.pid,
      token: randomUUID(),
      createdAt: now(),
    };
    const pendingPath = `${lockPath}.pending-${owner.token}`;
    const pendingOwnerPath = path.join(pendingPath, owner.token);
    let ownerHandle: Awaited<ReturnType<typeof open>> | undefined;
    let acquired = false;
    let waitForRelease = false;
    try {
      // Build a complete, non-empty lease directory before publishing it.
      // rename() then exposes the directory atomically, so no contender can
      // observe an empty owner-creation window.
      await mkdir(pendingPath, { mode: 0o700 });
      ownerHandle = await open(pendingOwnerPath, 'wx', 0o600);
      await ownerHandle.writeFile(JSON.stringify(owner), 'utf8');
      await ownerHandle.sync();
      await ownerHandle.close();
      ownerHandle = undefined;
      await rename(pendingPath, lockPath);
      acquired = true;

      let released = false;
      let ownerRemoved = false;
      return {
        async release(): Promise<void> {
          if (released) {
            return;
          }
          if (!ownerRemoved) {
            try {
              await unlink(path.join(lockPath, owner.token));
              ownerRemoved = true;
            } catch (error) {
              if (isErrorCode(error, 'ENOENT')) {
                released = true;
                return;
              }
              throw error;
            }
          }
          for (let attempt = 0; ; attempt += 1) {
            try {
              await rmdir(lockPath);
              break;
            } catch (error) {
              if (
                isErrorCode(error, 'ENOENT') ||
                isErrorCode(error, 'ENOTEMPTY') ||
                isErrorCode(error, 'EEXIST')
              ) {
                released = true;
                return;
              }
              if (
                attempt < 2 &&
                (isErrorCode(error, 'EBUSY') || isErrorCode(error, 'EPERM'))
              ) {
                await delay(15);
                continue;
              }
              throw error;
            }
          }
          released = true;
        },
      };
    } catch (error) {
      await ownerHandle?.close().catch(() => undefined);
      const observed = await observeLease(
        lockPath,
        now(),
        staleMs,
        isProcessAlive,
      );
      if (!observed) {
        // The owner that made rename() fail can release before our follow-up
        // inspection. That is a normal retry, not an acquisition failure.
        if (
          isPublishConflict(error) ||
          (
            process.platform === 'win32' &&
            (isErrorCode(error, 'EPERM') || isErrorCode(error, 'EACCES')) &&
            transientPublishRetries < 5
          )
        ) {
          transientPublishRetries += 1;
          continue;
        }
        // Under heavy cross-window contention or concurrent directory cleanup,
        // rename() can transiently report ENOENT even though no lease exists.
        if (isErrorCode(error, 'ENOENT') && transientEnoentRetries < 3) {
          transientEnoentRetries += 1;
          await mkdir(path.dirname(indexPath), { recursive: true });
          continue;
        }
        throw error;
      }
      if (await reapObservedLease(lockPath, observed)) {
        continue;
      }
      if (now() - startedAt >= timeoutMs) {
        throw new CodexIndexLeaseBusyError();
      }
      waitForRelease = true;
    } finally {
      if (!acquired) {
        await rm(pendingPath, { recursive: true, force: true })
          .catch(() => undefined);
      }
    }
    if (waitForRelease) {
      // Poll the live holder without recreating and fsyncing a pending dir on
      // every retry; atomic rename() remains the sole mutual-exclusion gate.
      while (true) {
        await sleep(retryDelayMs);
        if (shouldCancel()) {
          throw new CodexIndexLeaseCancelledError();
        }
        const stillHeld = await observeLease(
          lockPath,
          now(),
          staleMs,
          isProcessAlive,
        );
        if (!stillHeld || (await reapObservedLease(lockPath, stillHeld))) {
          break;
        }
        if (now() - startedAt >= timeoutMs) {
          throw new CodexIndexLeaseBusyError();
        }
      }
    }
  }
}
