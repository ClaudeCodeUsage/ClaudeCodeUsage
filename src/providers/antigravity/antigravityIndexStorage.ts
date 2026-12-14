import { createHmac, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises';
import * as path from 'node:path';
import { AntigravityIndexV1 } from './antigravityIndex';
import { isProjectDigest } from './antigravityProjectMatch';
import { sweepOrphanedStorageArtifacts } from '../../storageCleanup';

const MAX_ANTIGRAVITY_INDEX_BYTES = 128 * 1024 * 1024;

/** Derive a deterministic, path-free filename for the Antigravity derived index. */
export function antigravityIndexStoragePath(
  storageDirectory: string,
  roots: readonly string[],
  salt: string,
): string {
  const fingerprint = createHmac('sha256', salt)
    .update(JSON.stringify(['antigravity-index-source-v1', ...roots.map((r) => path.resolve(r))]))
    .digest('hex');
  return path.join(storageDirectory, `antigravity-index-v1-${fingerprint}.json`);
}

/** Exact extension-owned filenames eligible for local data inventory and clearing. */
export function antigravityIndexCanonicalName(name: string): string | null {
  const match =
    /^(antigravity-index-v1(?:-[a-f0-9]{64})?)(?:\.json(?:\.tmp-\d+-[a-f0-9-]{36})?)$/.exec(
      name,
    );
  return match ? `${match[1]}.json` : null;
}

export function validateAntigravityIndex(raw: unknown): AntigravityIndexV1 | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Record<string, unknown>;
  if (candidate.schemaVersion !== 1 || typeof candidate.salt !== 'string') return null;
  if (!candidate.files || typeof candidate.files !== 'object' || Array.isArray(candidate.files)) {
    return null;
  }
  if (!candidate.coverage || typeof candidate.coverage !== 'object' || Array.isArray(candidate.coverage)) {
    return null;
  }
  const files: AntigravityIndexV1['files'] = Object.create(null);
  for (const [key, value] of Object.entries(candidate.files as Record<string, unknown>)) {
    if (!/^[a-f0-9]{64}$/.test(key)) return null;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const agg = value as Record<string, unknown>;
    if (
      agg.fileKey !== key ||
      (agg.projectCatalogRevision !== undefined && !isProjectDigest(agg.projectCatalogRevision)) ||
      (agg.projectKey !== undefined && (!agg.projectCatalogRevision ||
        (agg.projectKey !== null && !isProjectDigest(agg.projectKey)))) ||
      typeof agg.sessionKey !== 'string' ||
      typeof agg.size !== 'number' ||
      typeof agg.mtimeMs !== 'number' ||
      typeof agg.ino !== 'number' ||
      typeof agg.byteOffset !== 'number' ||
      !agg.total ||
      typeof agg.total !== 'object' ||
      Array.isArray(agg.total) ||
      !agg.models ||
      typeof agg.models !== 'object' ||
      Array.isArray(agg.models) ||
      !agg.efforts ||
      typeof agg.efforts !== 'object' ||
      Array.isArray(agg.efforts) ||
      !agg.qualityFlags ||
      typeof agg.qualityFlags !== 'object' ||
      Array.isArray(agg.qualityFlags) ||
      !agg.utcHours ||
      typeof agg.utcHours !== 'object' ||
      Array.isArray(agg.utcHours)
    ) {
      return null;
    }
    files[key] = value as AntigravityIndexV1['files'][string];
  }
  return {
    schemaVersion: 1,
    salt: candidate.salt,
    files,
    coverage: candidate.coverage as AntigravityIndexV1['coverage'],
  };
}

export async function loadAntigravityIndex(indexPath: string): Promise<AntigravityIndexV1 | null> {
  try {
    const stat = await lstat(indexPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_ANTIGRAVITY_INDEX_BYTES) {
      return null;
    }
    const handle = await open(indexPath, 'r');
    let parsed: unknown;
    try {
      const opened = await handle.stat();
      if (
        !opened.isFile() ||
        opened.dev !== stat.dev ||
        opened.ino !== stat.ino ||
        opened.size > MAX_ANTIGRAVITY_INDEX_BYTES
      ) {
        return null;
      }
      parsed = JSON.parse(await handle.readFile('utf8'));
    } finally {
      await handle.close();
    }
    return validateAntigravityIndex(parsed);
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    return null;
  }
}

export async function saveAntigravityIndexAtomic(
  indexPath: string,
  index: AntigravityIndexV1,
): Promise<void> {
  const dir = path.dirname(indexPath);
  await mkdir(dir, { recursive: true });
  const tmpPath = `${indexPath}.tmp-${process.pid}-${randomUUID()}`;
  const payload = JSON.stringify(index);
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  let renamed = false;
  try {
    handle = await open(tmpPath, 'wx', 0o600);
    await handle.writeFile(payload, 'utf8');
    await handle.sync();
    await handle.close();
    handle = undefined;
    await rename(tmpPath, indexPath);
    renamed = true;
  } finally {
    await handle?.close().catch(() => undefined);
    if (!renamed) {
      await unlink(tmpPath).catch(() => undefined);
    }
  }
  void sweepOrphanedStorageArtifacts(dir).catch(() => undefined);
}
