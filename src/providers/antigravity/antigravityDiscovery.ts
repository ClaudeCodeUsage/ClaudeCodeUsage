import { createHmac } from 'node:crypto';
import { lstat, readdir, realpath } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { mapWithConcurrency } from '../../claudeUsageFiles';

export interface AntigravityDiscoveredFile {
  /** Pseudonymous HMAC file key persisted in index (never contains fs paths). */
  fileKey: string;
  /** Pseudonymous HMAC session key persisted in index. */
  sessionKey: string;
  /** Short non-identifying display suffix derived from sessionKey. */
  shortId: string;
  /** Runtime-only absolute path to transcript.jsonl (never persisted). */
  fsPath: string;
  size: number;
  mtimeMs: number;
  ino: number;
  dev: number;
}

export interface AntigravityManifest {
  roots: string[];
  files: AntigravityDiscoveredFile[];
  persistable: Record<string, true>;
}

const TRANSCRIPT_RELATIVE_SEGMENTS = ['.system_generated', 'logs', 'transcript.jsonl'] as const;

function expandHome(rawPath: string, homeDir: string): string {
  if (rawPath === '~') return homeDir;
  if (rawPath.startsWith('~/') || rawPath.startsWith('~\\')) {
    return path.join(homeDir, rawPath.slice(2));
  }
  return rawPath;
}

/**
 * Resolve allowed Antigravity brain directories.
 * Explicit custom directory overrides defaults; otherwise probes standard
 * Antigravity App/IDE (`~/.gemini/antigravity/brain`) and CLI (`~/.gemini/antigravity-cli/brain`) roots.
 */
export function resolveAntigravityRoots(
  customDirectory?: string,
  homeDir = os.homedir(),
): string[] {
  const trimmed = typeof customDirectory === 'string' ? customDirectory.trim() : '';
  if (trimmed) {
    return [path.resolve(expandHome(trimmed, homeDir))];
  }
  const candidates = [
    path.join(homeDir, '.gemini', 'antigravity', 'brain'),
    path.join(homeDir, '.gemini', 'antigravity-cli', 'brain'),
  ];
  const unique: string[] = [];
  for (const candidate of candidates) {
    const resolved = path.resolve(candidate);
    if (!unique.includes(resolved)) unique.push(resolved);
  }
  return unique;
}

function isInsideRoot(candidateReal: string, rootReal: string): boolean {
  const rel = path.relative(rootReal, candidateReal);
  return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
}

function hmacKey(salt: string, parts: readonly string[]): string {
  return createHmac('sha256', salt).update(JSON.stringify(parts)).digest('hex');
}

/**
 * Discover readable Antigravity `transcript.jsonl` files under allowed roots,
 * rejecting symlinks that escape the root directory.
 */
export async function scanAntigravityManifest(
  roots: readonly string[],
  salt: string,
): Promise<AntigravityManifest> {
  const files: AntigravityDiscoveredFile[] = [];
  const persistable: Record<string, true> = Object.create(null);
  const seenRealPaths = new Set<string>();

  for (const root of roots) {
    let rootReal: string;
    try {
      const rootStat = await lstat(root);
      if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) continue;
      rootReal = await realpath(root);
    } catch {
      continue;
    }

    let entries;
    try {
      entries = await readdir(rootReal, { withFileTypes: true });
    } catch {
      continue;
    }

    const candidates = entries.filter(
      (entry) => entry.isDirectory() && !entry.isSymbolicLink() && !entry.name.startsWith('.'),
    );
    const probed = await mapWithConcurrency(candidates, 8, async (entry) => {
      const convDir = path.join(rootReal, entry.name);
      const transcriptPath = path.join(convDir, ...TRANSCRIPT_RELATIVE_SEGMENTS);
      try {
        const fileStat = await lstat(transcriptPath);
        if (!fileStat.isFile() || fileStat.isSymbolicLink()) return null;
        const fileReal = await realpath(transcriptPath);
        if (!isInsideRoot(fileReal, rootReal)) return null;
        return { name: entry.name, fileReal, fileStat };
      } catch {
        // Missing or unreadable transcript directory/file is skipped gracefully.
        return null;
      }
    });

    for (const item of probed) {
      if (!item || seenRealPaths.has(item.fileReal)) continue;
      seenRealPaths.add(item.fileReal);

      const sessionKey = hmacKey(salt, ['antigravity-session-v1', item.name]);
      const fileKey = hmacKey(salt, ['antigravity-file-v1', rootReal, item.name]);
      persistable[fileKey] = true;
      files.push({
        fileKey,
        sessionKey,
        shortId: sessionKey.slice(0, 8),
        fsPath: item.fileReal,
        size: item.fileStat.size,
        mtimeMs: item.fileStat.mtimeMs,
        ino: item.fileStat.ino,
        dev: item.fileStat.dev,
      });
    }
  }

  files.sort((left, right) => right.mtimeMs - left.mtimeMs || left.fileKey.localeCompare(right.fileKey));
  return { roots: [...roots], files, persistable };
}

/** Fast metadata-only availability probe without parsing any JSONL bodies. */
export async function isAntigravityAvailable(
  customDirectory?: string,
  homeDir = os.homedir(),
): Promise<boolean> {
  const roots = resolveAntigravityRoots(customDirectory, homeDir);
  for (const root of roots) {
    try {
      const rootStat = await lstat(root);
      if (!rootStat.isDirectory() || rootStat.isSymbolicLink()) continue;
      const entries = await readdir(root, { withFileTypes: true });
      for (const entry of entries) {
        if (!entry.isDirectory() || entry.isSymbolicLink() || entry.name.startsWith('.')) continue;
        const transcriptPath = path.join(root, entry.name, ...TRANSCRIPT_RELATIVE_SEGMENTS);
        try {
          const stat = await lstat(transcriptPath);
          if (stat.isFile() && !stat.isSymbolicLink()) {
            return true;
          }
        } catch {
          // Continue checking remaining directories.
        }
      }
    } catch {
      // Root missing or unreadable.
    }
  }
  return false;
}
