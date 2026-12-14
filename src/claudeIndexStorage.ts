import { createHmac, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises';
import * as path from 'node:path';

import {
  ClaudeUsageFileContribution,
  ClaudeUsageIndex,
  IndexedRecord,
  hydrateClaudeUsageIndex,
  setObservedClaudeCwd,
  type ClaudeUsageIndexDiagnostics,
  stableFileId,
} from './claudeIncrementalIndex';
import { scanUsageManifest, UsageFileFingerprint, UsageManifest } from './claudeUsageFiles';
import type { ClaudeWorkerRefreshInput, ClaudeWorkerRuntimeHints } from './claudeWorkerProtocol';
import {
  AnalysisAcc,
  AnalysisStructuralEvent,
  analysisWindowCutoffMs,
  ClaudeDataLoader,
  normalizeClaudeEffort,
  normalizeClaudeInferenceGeo,
  normalizeClaudeSpeed,
  tagClaudeSessionEvidence,
} from './dataLoader';
import { sweepOrphanedStorageArtifacts } from './storageCleanup';
import { ClaudeCompactEvent, ClaudeSessionCostState, ClaudeUsageRecord } from './types';

export const CLAUDE_INDEX_SCHEMA_VERSION = 1;
const MAX_CLAUDE_INDEX_BYTES = 128 * 1024 * 1024;
const CWD_HEAD_PROBE_BYTES = 16 * 1024;
const TITLE_TAIL_PROBE_BYTES = 32 * 1024;
const TITLE_TAIL_MAX_FILES = 60;
const AGENT_TASK_HEAD_PROBE_BYTES = 8 * 1024;
const AGENT_TASK_MAX_FILES = 60;

export interface ClaudePersistedUsageEntry {
  o: number;
  t: string;
  v?: string;
  m?: string;
  mid?: string;
  rid?: string;
  err?: true;
  in: number;
  out: number;
  cc?: number;
  cr?: number;
  c5?: number;
  c1?: number;
  cu?: 1;
  th?: number;
  sp?: string;
  geo?: string;
  ef?: string;
  adv?: string;
  td?: number;
  ac?: 1;
  gb?: string;
  sk?: string;
  pl?: string;
}

export interface ClaudePersistedPromptMarker {
  o: number;
  t: string;
  gb?: string;
}

export interface ClaudePersistedFileV1 {
  size: number;
  mtimeMs: number;
  dev?: number;
  ino?: number;
  offset: number;
  tailSignature: string;
  acceptedValidEof: boolean;
  firstTimestampMs: number;
  agentType?: string;
  workflowName?: string;
  costState?: ClaudeSessionCostState;
  compacts?: ClaudeCompactEvent[];
  pendingAfterCompact?: true;
  usage: ClaudePersistedUsageEntry[];
  prompts: ClaudePersistedPromptMarker[];
  analysis: {
    cat: AnalysisAcc['cat'];
    tools: AnalysisAcc['tools'];
    toolIdToName: AnalysisAcc['toolIdToName'];
    seenUuids?: string[];
    cutoffMs: number;
    thinkingBySession: AnalysisAcc['thinkingBySession'];
    thinkingByDay: AnalysisAcc['thinkingByDay'];
    skillUses: AnalysisAcc['skillUses'];
    skillPreambleCounts: number[];
    skillByToolId: AnalysisAcc['skillByToolId'];
    frameworkOverhead: AnalysisAcc['frameworkOverhead'];
    observedInputEstimatedTokens: number;
    userAuthoredEstimatedTokens: number;
    toolResultEstimatedTokens: number;
    structuralEvents?: AnalysisStructuralEvent[];
  } | null;
  analysisAllUuids?: string[];
  analysisRangeComplete: boolean;
  analysisFirstTimestampMs?: number;
  analysisLastTimestampMs?: number;
  analysisOldestIncludedTimestampMs?: number;
  analysisHasUnboundedTimestamp: boolean;
}

export interface ClaudePersistedIndexV1 {
  schemaVersion: 1;
  salt: string;
  timeZone: string;
  analyzeContent: boolean;
  windowDays: number;
  analysisCutoffMs: number;
  files: Record<string, ClaudePersistedFileV1>;
}

/** Deterministic, path-free filename for the Claude derived index. */
export function claudeIndexStoragePath(
  storageDirectory: string,
  dataDirectory: string,
  salt: string,
): string {
  const fingerprint = createHmac('sha256', salt)
    .update(JSON.stringify(['claude-index-source-v1', path.resolve(dataDirectory)]))
    .digest('hex');
  return path.join(storageDirectory, `claude-index-v1-${fingerprint}.json`);
}

/** Exact extension-owned filenames eligible for local data inventory and clearing. */
export function claudeIndexCanonicalName(name: string): string | null {
  const match =
    /^(claude-index-v1(?:-[a-f0-9]{64})?)(?:\.json(?:\.tmp-\d+-[a-f0-9-]{36})?)$/.exec(
      name,
    );
  return match ? `${match[1]}.json` : null;
}

export function claudeFileStorageKey(filePath: string, salt: string): string {
  return createHmac('sha256', salt)
    .update(JSON.stringify(['claude-file-v1', path.resolve(filePath)]))
    .digest('hex');
}

function sanitizeLabel(value: unknown, maxLen = 120): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > maxLen || /[\x00-\x1f\x7f]/.test(trimmed)) return undefined;
  return trimmed;
}

function sanitizeModelLabel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > 256 || /[\x00-\x1f\x7f]/.test(trimmed)) return undefined;
  return trimmed;
}

function sanitizeUsageEntry(entry: IndexedRecord): ClaudePersistedUsageEntry {
  const rec = entry.record;
  const u = rec.message.usage;
  const model = sanitizeModelLabel(rec.message.model);
  const version = sanitizeLabel(rec.version, 64);
  const messageId = sanitizeLabel(rec.message.id, 160);
  const requestId = sanitizeLabel(rec.requestId, 160);
  const speed = normalizeClaudeSpeed(u.speed);
  const geo = normalizeClaudeInferenceGeo(u.inference_geo);
  const effort = normalizeClaudeEffort(rec._effort);
  const advisor = sanitizeModelLabel(rec._advisorModel);
  const gitBranch = sanitizeLabel(rec._gitBranch, 120);
  const skill = sanitizeLabel(rec._skill, 120);
  const plugin = sanitizeLabel(rec._plugin, 120);
  const cc = u.cache_creation;
  const unsupported =
    cc && '_unsupportedTTLShape' in cc && (cc as { _unsupportedTTLShape?: number })._unsupportedTTLShape === 1
      ? (1 as const)
      : undefined;
  return {
    o: entry.endOffset,
    t: rec.timestamp,
    ...(version ? { v: version } : {}),
    ...(model ? { m: model } : {}),
    ...(messageId ? { mid: messageId } : {}),
    ...(requestId ? { rid: requestId } : {}),
    ...(rec.isApiErrorMessage === true ? { err: true as const } : {}),
    in: u.input_tokens,
    out: u.output_tokens,
    ...(u.cache_creation_input_tokens !== undefined ? { cc: u.cache_creation_input_tokens } : {}),
    ...(u.cache_read_input_tokens !== undefined ? { cr: u.cache_read_input_tokens } : {}),
    ...(cc?.ephemeral_5m_input_tokens !== undefined ? { c5: cc.ephemeral_5m_input_tokens } : {}),
    ...(cc?.ephemeral_1h_input_tokens !== undefined ? { c1: cc.ephemeral_1h_input_tokens } : {}),
    ...(unsupported ? { cu: unsupported } : {}),
    ...(u.output_tokens_details?.thinking_tokens !== undefined
      ? { th: u.output_tokens_details.thinking_tokens }
      : {}),
    ...(speed ? { sp: speed } : {}),
    ...(geo ? { geo } : {}),
    ...(effort ? { ef: effort } : {}),
    ...(advisor ? { adv: advisor } : {}),
    ...(typeof rec._thinkingDurationMs === 'number' && Number.isFinite(rec._thinkingDurationMs)
      ? { td: rec._thinkingDurationMs }
      : {}),
    ...(rec._afterCompact ? { ac: 1 as const } : {}),
    ...(gitBranch ? { gb: gitBranch } : {}),
    ...(skill ? { sk: skill } : {}),
    ...(plugin ? { pl: plugin } : {}),
  };
}

/** Strict whitelist serialization: NEVER writes raw file paths, cwd, prompt bodies, or titles. */
export function serializeClaudeIndexV1(
  index: ClaudeUsageIndex,
  salt: string,
): ClaudePersistedIndexV1 {
  const files: Record<string, ClaudePersistedFileV1> = Object.create(null);
  const archiveCutoff = analysisWindowCutoffMs(Date.now(), 35);
  for (const file of index.files.values()) {
    const lastActivity = file.analysisLastTimestampMs;
    const archived = lastActivity !== undefined && !file.analysisHasUnboundedTimestamp &&
      lastActivity < Math.min(archiveCutoff, file.analysis?.cutoffMs ?? Infinity) &&
      file.fingerprint.mtimeMs < archiveCutoff && !file.analysis?.seenUuids.size;
    const fileKey = claudeFileStorageKey(file.path, salt);
    const firstUsage = file.usage.values().next().value as IndexedRecord | undefined;
    const agentType = sanitizeLabel(firstUsage?.record._agentType, 80);
    const workflowName = sanitizeLabel(firstUsage?.record._workflowName, 120);
    files[fileKey] = {
      size: file.fingerprint.size,
      mtimeMs: file.fingerprint.mtimeMs,
      ...(file.fingerprint.dev !== undefined ? { dev: file.fingerprint.dev } : {}),
      ...(file.fingerprint.ino !== undefined ? { ino: file.fingerprint.ino } : {}),
      offset: file.offset,
      tailSignature: file.tailSignature,
      acceptedValidEof: file.acceptedValidEof,
      firstTimestampMs: file.firstTimestampMs,
      ...(agentType ? { agentType } : {}),
      ...(workflowName ? { workflowName } : {}),
      ...(file.costState ? { costState: { ...file.costState } } : {}),
      ...(file.compacts && file.compacts.length > 0
        ? { compacts: file.compacts.map((c) => ({ ...c })) }
        : {}),
      ...(file.pendingAfterCompact ? { pendingAfterCompact: true as const } : {}),
      usage: [...file.usage.values()].map(sanitizeUsageEntry),
      prompts: [...file.prompts.values()].map((entry) => {
        const gb = sanitizeLabel(entry.record._gitBranch, 120);
        return {
          o: entry.endOffset,
          t: entry.record.timestamp,
          ...(gb ? { gb } : {}),
        };
      }),
      analysis: file.analysis
        ? {
            cat: Object.fromEntries(
              Object.entries(file.analysis.cat).map(([k, v]) => [k, { ...v }]),
            ),
            tools: Object.fromEntries(
              Object.entries(file.analysis.tools).map(([k, v]) => [k, { ...v }]),
            ),
            toolIdToName: { ...file.analysis.toolIdToName },
            ...(archived ? {} : { seenUuids: [...file.analysis.seenUuids] }),
            cutoffMs: file.analysis.cutoffMs,
            thinkingBySession: Object.fromEntries(
              Object.entries(file.analysis.thinkingBySession).map(([k, v]) => [k, { ...v }]),
            ),
            thinkingByDay: Object.fromEntries(
              Object.entries(file.analysis.thinkingByDay).map(([k, v]) => [k, { ...v }]),
            ),
            skillUses: file.analysis.skillUses.map((s) => ({ ...s })),
            skillPreambleCounts: [...file.analysis.skillPreambleCounts],
            skillByToolId: { ...file.analysis.skillByToolId },
            frameworkOverhead: Object.fromEntries(
              Object.entries(file.analysis.frameworkOverhead).map(([k, v]) => [k, { ...v }]),
            ),
            observedInputEstimatedTokens: file.analysis.observedInputEstimatedTokens,
            userAuthoredEstimatedTokens: file.analysis.userAuthoredEstimatedTokens,
            toolResultEstimatedTokens: file.analysis.toolResultEstimatedTokens,
            ...(file.analysis.structuralEvents
              ? {
                  structuralEvents: file.analysis.structuralEvents.map((ev) =>
                    ev.kind === 'tool-use'
                      ? { ...ev, ...(ev.skillUse ? { skillUse: { ...ev.skillUse } } : {}) }
                      : ev.kind === 'command'
                        ? { ...ev, skillUse: { ...ev.skillUse } }
                        : { ...ev },
                  ),
                }
              : {}),
          }
        : null,
      ...(archived ? {} : { analysisAllUuids: [...file.analysisAllUuids] }),
      analysisRangeComplete: file.analysisRangeComplete,
      ...(file.analysisFirstTimestampMs !== undefined
        ? { analysisFirstTimestampMs: file.analysisFirstTimestampMs }
        : {}),
      ...(file.analysisLastTimestampMs !== undefined
        ? { analysisLastTimestampMs: file.analysisLastTimestampMs }
        : {}),
      ...(file.analysisOldestIncludedTimestampMs !== undefined
        ? { analysisOldestIncludedTimestampMs: file.analysisOldestIncludedTimestampMs }
        : {}),
      analysisHasUnboundedTimestamp: file.analysisHasUnboundedTimestamp,
    };
  }
  return {
    schemaVersion: CLAUDE_INDEX_SCHEMA_VERSION,
    salt,
    timeZone: index.timeZone,
    analyzeContent: index.analyzeContent,
    windowDays: index.windowDays,
    analysisCutoffMs: index.analysisCutoffMs,
    files,
  };
}

export function validateClaudePersistedIndex(raw: unknown): ClaudePersistedIndexV1 | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Record<string, unknown>;
  if (
    candidate.schemaVersion !== CLAUDE_INDEX_SCHEMA_VERSION ||
    typeof candidate.salt !== 'string' ||
    typeof candidate.timeZone !== 'string' ||
    typeof candidate.analyzeContent !== 'boolean' ||
    typeof candidate.windowDays !== 'number' ||
    typeof candidate.analysisCutoffMs !== 'number' ||
    !candidate.files ||
    typeof candidate.files !== 'object' ||
    Array.isArray(candidate.files)
  ) {
    return null;
  }
  const files: Record<string, ClaudePersistedFileV1> = Object.create(null);
  for (const [key, value] of Object.entries(candidate.files as Record<string, unknown>)) {
    if (!/^[a-f0-9]{64}$/.test(key)) return null;
    if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
    const item = value as Record<string, unknown>;
    if (
      typeof item.size !== 'number' ||
      typeof item.mtimeMs !== 'number' ||
      typeof item.offset !== 'number' ||
      typeof item.tailSignature !== 'string' ||
      typeof item.acceptedValidEof !== 'boolean' ||
      typeof item.firstTimestampMs !== 'number' ||
      !Array.isArray(item.usage) ||
      !Array.isArray(item.prompts) ||
      (item.analysisAllUuids !== undefined && !Array.isArray(item.analysisAllUuids))
    ) {
      return null;
    }
    files[key] = value as ClaudePersistedFileV1;
  }
  return {
    schemaVersion: CLAUDE_INDEX_SCHEMA_VERSION,
    salt: candidate.salt,
    timeZone: candidate.timeZone,
    analyzeContent: candidate.analyzeContent,
    windowDays: candidate.windowDays,
    analysisCutoffMs: candidate.analysisCutoffMs,
    files,
  };
}

export async function loadClaudeIndex(indexPath: string): Promise<ClaudePersistedIndexV1 | null> {
  try {
    const stat = await lstat(indexPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_CLAUDE_INDEX_BYTES) {
      return null;
    }
    const handle = await open(indexPath, 'r');
    let parsed: unknown;
    try {
      const opened = await handle.stat();
      if (!opened.isFile() || opened.ino !== stat.ino || opened.size > MAX_CLAUDE_INDEX_BYTES) {
        return null;
      }
      parsed = JSON.parse(await handle.readFile('utf8'));
    } finally {
      await handle.close();
    }
    return validateClaudePersistedIndex(parsed);
  } catch (error) {
    if (error instanceof SyntaxError || (error as NodeJS.ErrnoException).code === 'ENOENT') {
      return null;
    }
    return null;
  }
}

export async function saveClaudeIndexAtomic(
  indexPath: string,
  index: ClaudePersistedIndexV1,
): Promise<void> {
  const dir = path.dirname(indexPath);
  await mkdir(dir, { recursive: true });
  const tmpPath = `${indexPath}.tmp-${process.pid}-${randomUUID()}`;
  const payload = JSON.stringify(index);
  const handle = await open(tmpPath, 'w', 0o600);
  try {
    await handle.writeFile(payload, 'utf8');
    await handle.sync();
  } catch (error) {
    await handle.close().catch(() => undefined);
    await unlink(tmpPath).catch(() => undefined);
    throw error;
  }
  await handle.close();
  await rename(tmpPath, indexPath);
  void sweepOrphanedStorageArtifacts(dir).catch(() => undefined);
}

async function readHeadSlice(filePath: string, maxBytes: number): Promise<string> {
  const handle = await open(filePath, 'r');
  try {
    const buffer = Buffer.allocUnsafe(maxBytes);
    const result = await handle.read(buffer, 0, maxBytes, 0);
    return buffer.subarray(0, result.bytesRead).toString('utf8');
  } finally {
    await handle.close();
  }
}

async function readTailSlice(filePath: string, size: number, maxBytes: number): Promise<{ text: string; startOffset: number }> {
  const startOffset = Math.max(0, size - maxBytes);
  const length = Math.max(0, size - startOffset);
  if (length === 0) return { text: '', startOffset: 0 };
  const handle = await open(filePath, 'r');
  try {
    const buffer = Buffer.allocUnsafe(length);
    const result = await handle.read(buffer, 0, length, startOffset);
    return { text: buffer.subarray(0, result.bytesRead).toString('utf8'), startOffset };
  } finally {
    await handle.close();
  }
}

async function probeProjectCwd(filePath: string): Promise<string | undefined> {
  try {
    const text = await readHeadSlice(filePath, CWD_HEAD_PROBE_BYTES);
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line) as { cwd?: unknown };
        if (typeof parsed.cwd === 'string' && parsed.cwd.trim()) {
          return parsed.cwd.trim();
        }
      } catch {
        // Tail line of head slice may be truncated.
      }
    }
  } catch {
    // Best-effort runtime probe only.
  }
  return undefined;
}

async function probeSessionTitles(
  filePath: string,
  size: number,
): Promise<{ aiTitle?: { text: string; endOffset: number }; customTitle?: { text: string; endOffset: number } }> {
  try {
    const { text, startOffset } = await readTailSlice(filePath, size, TITLE_TAIL_PROBE_BYTES);
    const lines = text.split('\n');
    let aiTitle: { text: string; endOffset: number } | undefined;
    let customTitle: { text: string; endOffset: number } | undefined;
    let offset = startOffset;
    for (let i = 0; i < lines.length; i += 1) {
      const line = lines[i];
      const endOffset = offset + Buffer.byteLength(line, 'utf8');
      offset = endOffset + 1;
      // First line of mid-file tail slice might be partial.
      if (startOffset > 0 && i === 0) continue;
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line) as {
          type?: unknown;
          aiTitle?: unknown;
          customTitle?: unknown;
          summary?: unknown;
        };
        if (parsed.type === 'ai-title' && typeof parsed.aiTitle === 'string') {
          aiTitle = { text: parsed.aiTitle, endOffset };
        } else if (parsed.type === 'custom-title' && typeof parsed.customTitle === 'string') {
          customTitle = { text: parsed.customTitle, endOffset };
        } else if (parsed.type === 'summary' && typeof parsed.summary === 'string') {
          aiTitle = { text: parsed.summary, endOffset };
        }
      } catch {
        // Ignore truncated or partial lines.
      }
    }
    return { aiTitle, customTitle };
  } catch {
    return {};
  }
}

async function probeAgentTask(filePath: string): Promise<string | undefined> {
  try {
    const text = await readHeadSlice(filePath, AGENT_TASK_HEAD_PROBE_BYTES);
    for (const line of text.split('\n')) {
      if (!line.trim()) continue;
      try {
        const parsed = JSON.parse(line) as { type?: unknown; message?: { role?: unknown; content?: unknown } };
        const role = parsed.message?.role ?? parsed.type;
        if (role !== 'user') continue;
        const content = parsed.message?.content;
        const raw = typeof content === 'string'
          ? content
          : Array.isArray(content)
            ? content
                .filter((b): b is { type: 'text'; text: string } =>
                  Boolean(b) && typeof b === 'object' &&
                  (b as { type?: unknown }).type === 'text' &&
                  typeof (b as { text?: unknown }).text === 'string')
                .map((b) => b.text)
                .join(' ')
            : '';
        const cleaned = raw.replace(/\s+/g, ' ').trim();
        if (cleaned) return cleaned.slice(0, 200);
      } catch {
        // Ignore partial line.
      }
    }
  } catch {
    // Best-effort only.
  }
  return undefined;
}

function sameSavedFingerprint(entry: UsageFileFingerprint, saved: ClaudePersistedFileV1): boolean {
  if (entry.size !== saved.size || entry.mtimeMs !== saved.mtimeMs) return false;
  const identityComparable =
    (entry.dev ?? 0) > 0 &&
    (entry.ino ?? 0) > 0 &&
    (saved.dev ?? 0) > 0 &&
    (saved.ino ?? 0) > 0;
  return !identityComparable || (entry.dev === saved.dev && entry.ino === saved.ino);
}

/** Compare persisted identities without opening a usage log. */
export function claudeIndexMatchesManifest(
  persisted: ClaudePersistedIndexV1,
  entries: Iterable<UsageFileFingerprint>,
): boolean {
  let count = 0;
  for (const entry of entries) {
    const saved = persisted.files[claudeFileStorageKey(entry.path, persisted.salt)];
    if (!saved || !sameSavedFingerprint(entry, saved)) return false;
    count++;
  }
  return count === Object.keys(persisted.files).length;
}

export async function adoptClaudeIndex(
  input: Pick<ClaudeWorkerRefreshInput, 'indexPath' | 'salt' | 'timeZone' | 'analyzeContent' | 'windowDays' | 'dataDirectory'>,
  manifest?: UsageManifest,
) {
  const persistedIndex = await loadClaudeIndex(input.indexPath);
  if (!persistedIndex || persistedIndex.salt !== input.salt || persistedIndex.timeZone !== input.timeZone ||
      persistedIndex.analyzeContent !== input.analyzeContent || persistedIndex.windowDays !== input.windowDays) return null;
  manifest ??= await scanUsageManifest([input.dataDirectory]);
  if (!claudeIndexMatchesManifest(persistedIndex, manifest.entries.values())) return null;
  const { index, matchedFiles } = await restoreClaudeIndexFromDisk(persistedIndex, manifest, input.salt);
  if (matchedFiles !== manifest.entries.size) return null;
  const diagnostics: ClaudeUsageIndexDiagnostics = {
    filesDiscovered: matchedFiles,
    filesFailed: 0,
    bytesRead: 0,
    linesParsed: 0,
    bodyReads: 0,
    aggregateMutations: 0,
    readParseMs: 0,
    changed: { append: 0, rebuild: 0, move: 0, delete: 0 },
  };
  return { index, persistedIndex, manifest, matchedFiles, diagnostics };
}

/** Rehydrate a runtime ClaudeUsageIndex from a validated disk snapshot and live manifest. */
export async function restoreClaudeIndexFromDisk(
  persisted: ClaudePersistedIndexV1,
  manifest: UsageManifest,
  salt: string,
  options: {
    probeMetadata?: boolean;
    runtimeHints?: {
      cwdByEncodedDir?: Iterable<[string, string]>;
      observedCwdByPath?: ClaudeWorkerRuntimeHints['observedCwdByPath'];
      titlesByPath?: Iterable<[
        string,
        { aiTitle?: { text: string; endOffset: number }; customTitle?: { text: string; endOffset: number } },
      ]>;
      taskByPath?: Iterable<[string, string]>;
    };
  } = {},
): Promise<{ index: ClaudeUsageIndex; matchedFiles: number }> {
  const matched: Array<{ entry: UsageFileFingerprint; saved: ClaudePersistedFileV1 }> = [];
  const matchedManifestEntries = new Map<string, UsageFileFingerprint>();
  for (const entry of manifest.entries.values()) {
    const saved = persisted.files[claudeFileStorageKey(entry.path, salt)];
    if (!saved || !sameSavedFingerprint(entry, saved)) continue;
    matched.push({ entry, saved });
    matchedManifestEntries.set(entry.path, entry);
  }

  // Bounded runtime-only probes to recover cwd and recent titles without persisting them.
  const cwdByEncodedDir = new Map<string, string>(options.runtimeHints?.cwdByEncodedDir);
  const titlesByPath = new Map<string, { aiTitle?: { text: string; endOffset: number }; customTitle?: { text: string; endOffset: number } }>(
    options.runtimeHints?.titlesByPath,
  );
  const taskByPath = new Map<string, string>(options.runtimeHints?.taskByPath);
  if (options.probeMetadata !== false && !options.runtimeHints && matched.length > 0) {
    const newestByProjectDir = new Map<string, UsageFileFingerprint>();
    const mainRecent: UsageFileFingerprint[] = [];
    const subRecent: UsageFileFingerprint[] = [];
    for (const { entry } of matched) {
      const info = ClaudeDataLoader.parseSessionInfo(entry.path);
      const isSub = /[\\/]subagents[\\/]/.test(entry.path);
      const currentNewest = newestByProjectDir.get(info.projectPath);
      if (!currentNewest || (!isSub && entry.mtimeMs >= currentNewest.mtimeMs)) {
        newestByProjectDir.set(info.projectPath, entry);
      }
      if (isSub) subRecent.push(entry);
      else mainRecent.push(entry);
    }
    await Promise.all(
      [...newestByProjectDir.entries()].map(async ([encodedDir, entry]) => {
        const cwd = await probeProjectCwd(entry.path);
        if (cwd) cwdByEncodedDir.set(encodedDir, cwd);
      }),
    );
    mainRecent.sort((a, b) => b.mtimeMs - a.mtimeMs);
    await Promise.all(
      mainRecent.slice(0, TITLE_TAIL_MAX_FILES).map(async (entry) => {
        const titles = await probeSessionTitles(entry.path, entry.size);
        if (titles.aiTitle || titles.customTitle) titlesByPath.set(entry.path, titles);
      }),
    );
    subRecent.sort((a, b) => b.mtimeMs - a.mtimeMs);
    await Promise.all(
      subRecent.slice(0, AGENT_TASK_MAX_FILES).map(async (entry) => {
        const task = await probeAgentTask(entry.path);
        if (task) taskByPath.set(entry.path, task);
      }),
    );
  }

  const contributions: ClaudeUsageFileContribution[] = [];
  for (const { entry, saved } of matched) {
    const fileId = stableFileId(entry);
    const sessionInfo = ClaudeDataLoader.parseSessionInfo(entry.path);
    const isSubagentFile = /[\\/]subagents[\\/]/.test(entry.path);
    const wfMatch = isSubagentFile
      ? entry.path.match(/[\\/]subagents[\\/]workflows[\\/](wf_[^\\/]+)[\\/]/)
      : null;
    const agentId = isSubagentFile ? path.basename(entry.path, '.jsonl') : undefined;
    const runtimeProjectPath = cwdByEncodedDir.get(sessionInfo.projectPath) ?? sessionInfo.projectPath;
    const runtimeProjectName = cwdByEncodedDir.has(sessionInfo.projectPath)
      ? ClaudeDataLoader.lastPathSegment(runtimeProjectPath)
      : sessionInfo.projectName;

    // Only the same worker result carries changes at exact usage offsets. No
    // folder-wide fallback: a restored prefix remains unverified on append.
    const observedCwdChanges = options.runtimeHints?.observedCwdByPath?.get(entry.path);
    let changeIndex = 0;
    let observedCwd: string | undefined;
    const usageMap = new Map<string, IndexedRecord>();
    for (const u of saved.usage) {
      const cacheCreation =
        u.c5 !== undefined || u.c1 !== undefined || u.cu === 1
          ? ({
              ...(u.cu === 1 ? { _unsupportedTTLShape: 1 } : {}),
              ...(u.c1 !== undefined ? { ephemeral_1h_input_tokens: u.c1 } : {}),
              ...(u.c5 !== undefined ? { ephemeral_5m_input_tokens: u.c5 } : {}),
            } as NonNullable<ClaudeUsageRecord['message']['usage']['cache_creation']>)
          : undefined;
      const record: ClaudeUsageRecord = {
        timestamp: u.t,
        ...(u.v ? { version: u.v } : {}),
        message: {
          usage: {
            input_tokens: u.in,
            output_tokens: u.out,
            ...(u.cc !== undefined ? { cache_creation_input_tokens: u.cc } : {}),
            ...(u.cr !== undefined ? { cache_read_input_tokens: u.cr } : {}),
            ...(cacheCreation ? { cache_creation: cacheCreation } : {}),
            ...(u.th !== undefined ? { output_tokens_details: { thinking_tokens: u.th } } : {}),
            ...(u.sp ? { speed: u.sp } : {}),
            ...(u.geo ? { inference_geo: u.geo } : {}),
          },
          ...(u.m ? { model: u.m } : {}),
          ...(u.mid ? { id: u.mid } : {}),
        },
        ...(u.rid ? { requestId: u.rid } : {}),
        ...(u.err ? { isApiErrorMessage: true } : {}),
        ...(u.ef ? { _effort: u.ef } : {}),
        ...(u.adv ? { _advisorModel: u.adv } : {}),
        ...(u.td !== undefined ? { _thinkingDurationMs: u.td } : {}),
        ...(u.ac === 1 ? { _afterCompact: true } : {}),
        _sessionId: sessionInfo.sessionId,
        _projectDirEncoded: sessionInfo.projectPath,
        _projectPath: runtimeProjectPath,
        _projectName: runtimeProjectName,
        ...(u.gb ? { _gitBranch: u.gb } : {}),
        ...(u.sk ? { _skill: u.sk } : {}),
        ...(u.pl ? { _plugin: u.pl } : {}),
        ...(isSubagentFile && agentId
          ? {
              _agentId: agentId,
              _agentType: saved.agentType ?? 'unknown',
              ...(wfMatch ? { _workflowId: wfMatch[1], _workflowName: saved.workflowName ?? wfMatch[1] } : {}),
              ...(taskByPath.has(entry.path) ? { _agentTask: taskByPath.get(entry.path) } : {}),
            }
          : {}),
      };
      tagClaudeSessionEvidence(record, entry.path);
      if (observedCwdChanges?.[changeIndex]?.[0] === u.o) {
        observedCwd = observedCwdChanges[changeIndex++][1];
      }
      setObservedClaudeCwd(record, observedCwd);
      const localKey = `${fileId}:${u.o}:usage`;
      usageMap.set(localKey, {
        localKey,
        fileId,
        endOffset: u.o,
        fileTimestampMs: saved.firstTimestampMs,
        discoveryIndex: entry.discoveryIndex,
        record,
      });
    }

    const promptMap = new Map<string, IndexedRecord>();
    for (const p of saved.prompts) {
      const record: ClaudeUsageRecord = {
        timestamp: p.t,
        message: { usage: { input_tokens: 0, output_tokens: 0 } },
        _isUserPrompt: true,
        _sessionId: sessionInfo.sessionId,
        _projectDirEncoded: sessionInfo.projectPath,
        _projectPath: runtimeProjectPath,
        _projectName: runtimeProjectName,
        ...(p.gb ? { _gitBranch: p.gb } : {}),
      };
      tagClaudeSessionEvidence(record, entry.path);
      const localKey = `${fileId}:${p.o}:prompt`;
      promptMap.set(localKey, {
        localKey,
        fileId,
        endOffset: p.o,
        fileTimestampMs: saved.firstTimestampMs,
        discoveryIndex: entry.discoveryIndex,
        record,
      });
    }

    const titles = titlesByPath.get(entry.path);
    contributions.push({
      fileId,
      path: entry.path,
      fingerprint: entry,
      offset: saved.offset,
      tailSignature: saved.tailSignature,
      acceptedValidEof: saved.acceptedValidEof,
      firstTimestampMs: saved.firstTimestampMs,
      recentPrompts: new Map(),
      usage: usageMap,
      ...(observedCwdChanges ? { observedCwdChanges } : {}),
      prompts: promptMap,
      ...(titles?.aiTitle ? { aiTitle: titles.aiTitle } : {}),
      ...(titles?.customTitle ? { customTitle: titles.customTitle } : {}),
      ...(taskByPath.has(entry.path) ? { agentTask: taskByPath.get(entry.path) } : {}),
      ...(saved.costState ? { costState: { ...saved.costState } } : {}),
      ...(saved.compacts ? { compacts: saved.compacts.map((c) => ({ ...c })) } : {}),
      ...(saved.pendingAfterCompact ? { pendingAfterCompact: true } : {}),
      analysis: saved.analysis
        ? {
            cat: saved.analysis.cat,
            tools: saved.analysis.tools,
            toolIdToName: saved.analysis.toolIdToName,
            seenUuids: new Set(saved.analysis.seenUuids ?? []),
            cutoffMs: saved.analysis.cutoffMs,
            prompts: [],
            thinkingBySession: saved.analysis.thinkingBySession,
            thinkingByDay: saved.analysis.thinkingByDay,
            skillUses: saved.analysis.skillUses,
            skillPreambleCounts: saved.analysis.skillPreambleCounts,
            skillByToolId: saved.analysis.skillByToolId,
            frameworkOverhead: saved.analysis.frameworkOverhead,
            observedInputEstimatedTokens: saved.analysis.observedInputEstimatedTokens,
            userAuthoredEstimatedTokens: saved.analysis.userAuthoredEstimatedTokens,
            toolResultEstimatedTokens: saved.analysis.toolResultEstimatedTokens,
            ...(saved.analysis.structuralEvents
              ? { structuralEvents: saved.analysis.structuralEvents }
              : {}),
          }
        : null,
      analysisAllUuids: new Set(saved.analysisAllUuids ?? []),
      analysisRangeComplete: saved.analysisRangeComplete,
      ...(saved.analysisFirstTimestampMs !== undefined
        ? { analysisFirstTimestampMs: saved.analysisFirstTimestampMs }
        : {}),
      ...(saved.analysisLastTimestampMs !== undefined
        ? { analysisLastTimestampMs: saved.analysisLastTimestampMs }
        : {}),
      ...(saved.analysisOldestIncludedTimestampMs !== undefined
        ? { analysisOldestIncludedTimestampMs: saved.analysisOldestIncludedTimestampMs }
        : {}),
      analysisHasUnboundedTimestamp: saved.analysisHasUnboundedTimestamp,
    });
  }

  const index = hydrateClaudeUsageIndex(contributions, {
    timeZone: persisted.timeZone,
    analyzeContent: persisted.analyzeContent,
    windowDays: persisted.windowDays,
    analysisCutoffMs: persisted.analysisCutoffMs,
    manifestEntries: matchedManifestEntries,
  });
  return { index, matchedFiles: matched.length };
}

export function collectClaudeRuntimeHints(
  files: Iterable<{
    path: string;
    aiTitle?: { text: string; endOffset: number };
    customTitle?: { text: string; endOffset: number };
    agentTask?: string;
    usage: Map<string, { record: { _projectPath?: string } }>;
    observedCwdChanges?: ClaudeUsageFileContribution['observedCwdChanges'];
  }>,
): ClaudeWorkerRuntimeHints {
  const cwdMap = new Map<string, string>();
  const observedCwdByPath: NonNullable<ClaudeWorkerRuntimeHints['observedCwdByPath']> = new Map();
  const titleMap = new Map<
    string,
    { aiTitle?: { text: string; endOffset: number }; customTitle?: { text: string; endOffset: number } }
  >();
  const taskMap = new Map<string, string>();

  for (const file of files) {
    if (file.observedCwdChanges) observedCwdByPath.set(file.path, file.observedCwdChanges);
    const info = ClaudeDataLoader.parseSessionInfo(file.path);
    if (!cwdMap.has(info.projectPath)) {
      const firstUsage = file.usage.values().next().value;
      const projectPath = firstUsage?.record._projectPath;
      if (projectPath && projectPath !== info.projectPath) {
        cwdMap.set(info.projectPath, projectPath);
      }
    }
    if (file.aiTitle || file.customTitle) {
      titleMap.set(file.path, {
        ...(file.aiTitle ? { aiTitle: file.aiTitle } : {}),
        ...(file.customTitle ? { customTitle: file.customTitle } : {}),
      });
    }
    if (file.agentTask) {
      taskMap.set(file.path, file.agentTask);
    }
  }
  return {
    cwdByEncodedDir: [...cwdMap.entries()],
    ...(observedCwdByPath.size ? { observedCwdByPath } : {}),
    titlesByPath: [...titleMap.entries()],
    taskByPath: [...taskMap.entries()],
  };
}
