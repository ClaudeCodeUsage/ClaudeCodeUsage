import { createHmac } from 'node:crypto';
import { constants } from 'node:fs';
import { lstat, open, opendir } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { AntigravityIndexV1 } from './antigravityIndex';
import type { AntigravityProjectCatalog } from './antigravityProjectMatch';

const MAX_FILES = 256;
const MAX_BYTES = 4 * 1024 * 1024;
const MAX_FOLDERS = 512;

// Do not access a referenced directory. A project URI supplies a lexical boundary only.
function folderPath(value: unknown, home: string): string | undefined {
  if (typeof value !== 'string' || value.length > 8192 || !/^file:\/\/\/[^/]/i.test(value)) return;
  try {
    const url = new URL(value);
    if (url.host || url.search || url.hash || /[\\\x00-\x1f]/.test(value)) return;
    if (/(?:^|\/)\.{1,2}(?:\/|$)/.test(decodeURIComponent(value))) return;
    const folder = path.normalize(fileURLToPath(url));
    if (/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/.test(folder)) return;
    if (process.platform === 'win32' ? !/^[a-z]:\\/i.test(folder) : folder.includes('\\')) return;
    const root = path.resolve(folder);
    const name = path.basename(root);
    const relative = path.relative(root, home);
    if (!name || (!path.isAbsolute(relative) && relative !== '..' && !relative.startsWith('..' + path.sep))) return;
    return root;
  } catch {
    return;
  }
}

let cachedAntigravityProjects: {
  salt: string;
  dirMtimeMs: number;
  signature: string;
  catalog: AntigravityProjectCatalog | undefined;
} | undefined;

/** Only local project descriptions for the default IDE/CLI profile. No title or account fields. */
export async function readAntigravityProjects(salt: string): Promise<AntigravityProjectCatalog | undefined> {
  const home = os.homedir();
  const paths = new Map<string, string>();
  let directory = home;
  let files = 0;
  let bytes = 0;
  try {
    let dirMtimeMs = 0;
    for (const segment of ['.gemini', 'config', 'projects']) {
      directory = path.join(directory, segment);
      const st = await lstat(directory);
      if (!st.isDirectory()) return;
      dirMtimeMs = st.mtimeMs;
    }
    const candidates: Array<{ name: string; file: string; stat: Awaited<ReturnType<typeof lstat>> }> = [];
    for await (const entry of await opendir(directory)) {
      if (++files > MAX_FILES) return;
      if (!entry.isFile() || !/^[a-z0-9_-]{1,128}\.json$/i.test(entry.name)) continue;
      const file = path.join(directory, entry.name);
      const stat = await lstat(file);
      if (!stat.isFile() || stat.size > MAX_BYTES - bytes) return;
      bytes += stat.size;
      candidates.push({ name: entry.name, file, stat });
    }
    candidates.sort((a, b) => a.name.localeCompare(b.name));
    const signature = candidates
      .map((c) => `${c.name}:${c.stat.dev}:${c.stat.ino}:${c.stat.size}:${c.stat.mtimeMs}`)
      .join('|');
    if (
      cachedAntigravityProjects &&
      cachedAntigravityProjects.salt === salt &&
      cachedAntigravityProjects.dirMtimeMs === dirMtimeMs &&
      cachedAntigravityProjects.signature === signature
    ) {
      return cachedAntigravityProjects.catalog;
    }
    for (const { name, file, stat } of candidates) {
      const handle = await open(file, constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
      let text: string;
      try {
        const opened = await handle.stat();
        if (!opened.isFile() || stat.dev !== opened.dev || stat.ino !== opened.ino || stat.size !== opened.size) return;
        const buffer = Buffer.alloc(stat.size + 1);
        const { bytesRead } = await handle.read(buffer, 0, buffer.length, 0);
        if (bytesRead !== stat.size) return;
        text = buffer.toString('utf8', 0, bytesRead);
      } finally {
        await handle.close();
      }
      const project = JSON.parse(text);
      if (project?.id !== name.slice(0, -5)) continue;
      const resources = project.projectResources?.resources;
      if (!Array.isArray(resources)) continue;
      for (const resource of resources) {
        const folder = folderPath(resource?.gitFolder?.folderUri ?? resource?.folderUri, home);
        if (!folder) continue;
        const id = process.platform === 'win32' ? folder.toLowerCase() : folder;
        paths.set(id, folder);
        if (paths.size > MAX_FOLDERS) return;
      }
    }
    if (!paths.size) {
      cachedAntigravityProjects = { salt, dirMtimeMs, signature, catalog: undefined };
      return;
    }
    const digest = (parts: string[]) => createHmac('sha256', salt).update(JSON.stringify(parts)).digest('hex');
    const roots = [...paths.keys()].sort().map(id => ({
      path: paths.get(id)!, key: digest(['antigravity-folder-v1', id]),
    })).sort((a, b) => b.path.length - a.path.length);
    const catalog = { roots, revision: digest(['antigravity-folders-v1', ...roots.map(root => root.key)]) };
    cachedAntigravityProjects = { salt, dirMtimeMs, signature, catalog };
    return catalog;
  } catch {
    // Unknown or incomplete catalog: don't infer a unique match from a partial listing.
    return;
  }
}

export function resolveAntigravityProjects(index: AntigravityIndexV1, catalog?: AntigravityProjectCatalog) {
  if (!catalog) return undefined;
  const names = new Map<string, string>();
  // A private folder still has a boundary. Dropping it could falsely attribute
  // its files to a parent or make a multi-folder session appear unambiguous.
  const reserved = new Set(catalog.roots.map(root => path.basename(root.path)));
  const used = new Set<string>();
  for (const { path: folder, key } of catalog.roots) {
    const name = path.basename(folder);
    if (name.startsWith('.') || name.length > 120 || name !== name.trim() || name === path.basename(os.homedir())) continue;
    let label = name;
    if (used.has(label)) {
      let number = 2;
      do { label = name + ' (' + number++ + ')'; } while (reserved.has(label) || used.has(label));
    }
    used.add(label);
    names.set(key, label);
  }
  const labels = new Map<string, { key: string; name: string }>();
  for (const file of Object.values(index.files)) {
    if (file.projectCatalogRevision !== catalog.revision || !file.projectKey || file.qualityFlags['stale-file']) continue;
    const name = names.get(file.projectKey);
    if (name) labels.set(file.fileKey, { key: file.projectKey, name });
  }
  return labels;
}
