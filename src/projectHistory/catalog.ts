import { createHmac } from 'node:crypto';
import { NEUTRAL_CODEX_PROJECT_KEY, parsePseudonymousIdentityKey } from '../providers/codex/codexIdentity';
import { sanitizeCodexMetadataLabel } from '../providers/codex/codexMetadataLabel';
import { isProjectDigest } from '../providers/antigravity/antigravityProjectMatch';
import type { UsageProvider } from '../providers/providerTypes';
import type { ClaudeUsageRecord } from '../types';
import type { ProjectHistoryInput } from './index';
import type { AntigravitySource, CodexSource } from './indexedSources';
import { isDay, SESSION_PAGE_SIZE } from './timeline';

export interface HistoryState {
  project: string;
  codex?: string;
  day?: string;
  page?: number;
  offset?: number;
  showAll?: boolean;
}

function isHandle(value: unknown): value is string {
  return typeof value === 'string' && /^h-[0-9a-f]{32}$/.test(value);
}

export function sanitizeHistoryState(value: unknown): HistoryState | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const { project, codex, day, page, offset, showAll } = value as Partial<HistoryState>;
  if (!isHandle(project) || (codex !== undefined && !isHandle(codex))) return;
  const state: HistoryState = { project };
  if (codex) state.codex = codex;
  if (page && Number.isSafeInteger(page) && page > 0) state.page = page;
  if (showAll === true) state.showAll = true;
  if (day && isDay(day)) {
    state.day = day;
    if (offset && Number.isSafeInteger(offset) && offset > 0 && offset % SESSION_PAGE_SIZE === 0) state.offset = offset;
  }
  return state;
}

export function projectHandle(scope: string, provider: UsageProvider, key: string): string {
  return 'h-' + createHmac('sha256', scope).update(JSON.stringify([provider, key])).digest('hex').slice(0, 32);
}

export interface CatalogInput {
  scope: string;
  roots: readonly string[];
  records: readonly ClaudeUsageRecord[];
  claudeComplete: boolean;
  codexFolderKey?: (folder: string) => string;
  codex?: CodexSource['snapshot'] | null;
  antigravity?: AntigravitySource['snapshot'] | null;
}

type Binding = Omit<ProjectHistoryInput, 'timeZone' | 'asOfDay'>;

export interface ProjectChoice {
  handle: string;
  name: string;
  workspace: boolean;
  providers: UsageProvider[];
}

/** Resolve exact local folder keys only. A repository-keyed Codex project needs explicit selection. */
export function projectCatalog(input: CatalogInput) {
  const { scope, roots, records, codex, antigravity } = input;
  const directories = new Set(roots);
  const paths = new Map<string, ClaudeUsageRecord[]>();
  for (const record of records) {
    const path = record._observedCwd ?? record._projectPath;
    if (path && /^(?:\/|[a-z]:[\\/])/i.test(path)) {
      const rows = paths.get(path);
      if (rows) rows.push(record);
      else paths.set(path, [record]);
      directories.add(path);
    }
  }
  const codexNames = new Map<string, string>();
  const agNames = new Map<string, string>();
  for (const { session } of codex?.files ?? []) {
    const key = parsePseudonymousIdentityKey(session.projectKey);
    if (key && key !== NEUTRAL_CODEX_PROJECT_KEY && !codexNames.has(key)) {
      codexNames.set(key, sanitizeCodexMetadataLabel(session.projectName ?? session.projectDirectoryName) ?? 'Codex');
    }
  }
  for (const { key, name } of antigravity?.projectLabels?.values() ?? []) {
    if (isProjectDigest(key)) agNames.set(key, name);
  }
  // A folder key must identify exactly one directory, independent of enumeration order.
  const owners = new Map<string, string | null>();
  const folderKeys = new Map<string, string>();
  if (codex && input.codexFolderKey) for (const folder of directories) {
    if (folder !== folder.trim()) continue;
    const key = input.codexFolderKey(folder);
    if (!codexNames.has(key)) continue;
    owners.set(key, owners.has(key) ? null : folder);
    folderKeys.set(folder, key);
  }
  const projects: ProjectChoice[] = [];
  const bindings = new Map<string, Binding>();
  const choices = new Map<string, ProjectChoice>();
  const codexChoices: { handle: string; name: string }[] = [];
  const codexByHandle = new Map<string, string>();
  for (const [key, name] of codexNames) {
    // A repository selection cannot override another folder's verified ownership.
    if (owners.has(key)) continue;
    const handle = projectHandle(scope, 'codex', key);
    codexChoices.push({ handle, name });
    codexByHandle.set(handle, key);
  }

  function add(handle: string, name: string, workspace: boolean, binding: Binding) {
    const providers = Object.keys(binding) as UsageProvider[];
    const choice = { handle, name, workspace, providers };
    projects.push(choice);
    const aliases = [handle];
    if (binding.codex) aliases.push(projectHandle(scope, 'codex', binding.codex.projectKey));
    if (binding.antigravity) aliases.push(projectHandle(scope, 'antigravity', binding.antigravity.projectKey));
    for (const alias of aliases) {
      choices.set(alias, choice);
      bindings.set(alias, binding);
    }
  }

  for (const folder of directories) {
    const binding: Binding = {};
    const rows = paths.get(folder);
    if (rows) binding.claude = { projectPath: folder, records: rows, complete: input.claudeComplete };
    const folderKey = folderKeys.get(folder);
    if (codex && folderKey && owners.get(folderKey) === folder) {
      binding.codex = { projectKey: folderKey, snapshot: codex };
      codexNames.delete(folderKey);
    }
    if (antigravity && agNames.size) {
      const id = process.platform === 'win32' ? folder.toLowerCase() : folder;
      const projectKey = createHmac('sha256', antigravity.index.salt)
        .update(JSON.stringify(['antigravity-folder-v1', id])).digest('hex');
      if (agNames.delete(projectKey)) binding.antigravity = { projectKey, snapshot: antigravity };
    }
    const name = folder.split(/[\\/]/).filter(Boolean).pop() ?? '—';
    add(projectHandle(scope, 'claude', folder), name, roots.includes(folder), binding);
  }
  if (codex) for (const [projectKey, name] of codexNames) {
    add(projectHandle(scope, 'codex', projectKey), name, false, { codex: { projectKey, snapshot: codex } });
  }
  if (antigravity) for (const [projectKey, name] of agNames) {
    add(projectHandle(scope, 'antigravity', projectKey), name, false, { antigravity: { projectKey, snapshot: antigravity } });
  }
  return {
    projects, codexChoices,
    sessionHandle: (provider: UsageProvider, id: string) => projectHandle(scope, provider, JSON.stringify(['session', id])),
    choice: (handle: string) => choices.get(handle),
    resolve(state: HistoryState): Binding | undefined {
      const binding = bindings.get(state.project);
      if (!binding || !state.codex) return binding;
      const projectKey = codexByHandle.get(state.codex);
      if (projectKey && codex) return { ...binding, codex: { projectKey, snapshot: codex } };
    },
  };
}
