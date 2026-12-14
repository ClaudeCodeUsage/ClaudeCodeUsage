import { createHmac, randomUUID } from 'node:crypto';
import { lstat, mkdir, open, rename, unlink } from 'node:fs/promises';
import * as path from 'node:path';
import { promisify } from 'node:util';
import { gunzip, gzip } from 'node:zlib';

import {
  ClaudeUsageFileContribution,
  ClaudeUsageIndex,
  IndexedRecord,
  hydrateClaudeUsageIndex,
  inFileUsageKey,
  internClaudeLabel,
  isBetterCandidate,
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
import { touchIndexFreshness } from './multiWindowCoordinator';
import { sweepOrphanedStorageArtifacts } from './storageCleanup';
import { ClaudeCompactEvent, ClaudeSessionCostState, ClaudeUsageRecord } from './types';

const gzipAsync = promisify(gzip);
const gunzipAsync = promisify(gunzip);

export const CLAUDE_INDEX_SCHEMA_VERSION = 1;
const MAX_CLAUDE_INDEX_BYTES = 128 * 1024 * 1024;
const MAX_CLAUDE_INDEX_DECOMPRESSED_BYTES = 256 * 1024 * 1024;
const MAX_CLAUDE_DELTA_READ_BYTES = 16 * 1024 * 1024;
const DEFAULT_MAX_DELTA_BYTES = 2 * 1024 * 1024;
const DEFAULT_MAX_DELTA_FILES = 32;
const CWD_HEAD_PROBE_BYTES = 16 * 1024;
const TITLE_TAIL_PROBE_BYTES = 32 * 1024;
const TITLE_TAIL_MAX_FILES = 60;
const AGENT_TASK_HEAD_PROBE_BYTES = 8 * 1024;
const AGENT_TASK_MAX_FILES = 60;

interface CachedBaseHeader {
  baseId: string;
  salt: string;
  timeZone: string;
  analyzeContent: boolean;
  windowDays: number;
}

const MAX_BASE_HEADER_CACHE = 32;
const baseHeaderCache = new Map<string, CachedBaseHeader>();

function baseHeaderCacheKey(indexPath: string, ino: number, size: number): string {
  return `${path.resolve(indexPath)}\0${ino}\0${size}`;
}

function rememberBaseHeader(
  indexPath: string,
  ino: number,
  size: number,
  header: CachedBaseHeader,
): void {
  const key = baseHeaderCacheKey(indexPath, ino, size);
  baseHeaderCache.delete(key);
  baseHeaderCache.set(key, header);
  if (baseHeaderCache.size > MAX_BASE_HEADER_CACHE) {
    const oldest = baseHeaderCache.keys().next().value;
    if (oldest !== undefined) baseHeaderCache.delete(oldest);
  }
}

/**
 * Seed the host-thread base header cache after a worker thread loaded or saved
 * the base snapshot under the shared index lease, avoiding a cold-miss base
 * rewrite on the first live delta flush.
 */
export async function seedClaudeBaseHeader(
  indexPath: string,
  persisted: Pick<ClaudePersistedIndexV1, 'baseId' | 'salt' | 'timeZone' | 'analyzeContent' | 'windowDays'>,
): Promise<void> {
  if (!persisted.baseId) return;
  try {
    const stat = await lstat(indexPath);
    if (!stat.isFile() || stat.isSymbolicLink()) return;
    rememberBaseHeader(indexPath, stat.ino, stat.size, {
      baseId: persisted.baseId,
      salt: persisted.salt,
      timeZone: persisted.timeZone,
      analyzeContent: persisted.analyzeContent,
      windowDays: persisted.windowDays,
    });
  } catch {
    // Missing or unreadable base snapshot simply falls back to a full base write.
  }
}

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
    toolIdToName?: AnalysisAcc['toolIdToName'];
    seenUuids?: string[];
    cutoffMs: number;
    thinkingBySession: AnalysisAcc['thinkingBySession'];
    thinkingByDay: AnalysisAcc['thinkingByDay'];
    skillUses: AnalysisAcc['skillUses'];
    skillPreambleCounts: number[];
    skillByToolId?: AnalysisAcc['skillByToolId'];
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
  baseId?: string;
  salt: string;
  timeZone: string;
  analyzeContent: boolean;
  windowDays: number;
  analysisCutoffMs: number;
  files: Record<string, ClaudePersistedFileV1>;
}

export interface ClaudeIndexDeltaChanges {
  upsertedPaths: readonly string[];
  removedPaths: readonly string[];
  removedKeys?: readonly string[];
}

export interface AppendClaudeIndexDeltaOptions {
  maxDeltaBytes?: number;
  maxChangedFiles?: number;
}

interface ClaudePersistedDeltaRecordV1 {
  schemaVersion: 1;
  baseId: string;
  salt: string;
  timeZone: string;
  analyzeContent: boolean;
  windowDays: number;
  analysisCutoffMs: number;
  upserts?: Record<string, ClaudePersistedFileV1>;
  deletes?: string[];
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

export function claudeIndexDeltaPath(indexPath: string): string {
  return `${indexPath}.delta`;
}

/** Exact extension-owned filenames eligible for local data inventory and clearing. */
export function claudeIndexCanonicalName(name: string): string | null {
  const match =
    /^(claude-index-v1(?:-[a-f0-9]{64})?)(?:\.json(?:\.delta)?(?:\.tmp-\d+-[a-f0-9-]{36})?)$/.exec(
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

/** Strict whitelist serialization for one file: NEVER writes raw paths, cwd, prompts, or titles. */
export function serializeClaudeFileV1(
  file: ClaudeUsageFileContribution,
  archiveCutoff: number = analysisWindowCutoffMs(Date.now(), 35),
): ClaudePersistedFileV1 {
  const lastActivity = file.analysisLastTimestampMs;
  const archived = lastActivity !== undefined && !file.analysisHasUnboundedTimestamp &&
    lastActivity < Math.min(archiveCutoff, file.analysis?.cutoffMs ?? Infinity) &&
    file.fingerprint.mtimeMs < archiveCutoff && !file.analysis?.seenUuids.size;
  const firstUsage = file.usage.values().next().value as IndexedRecord | undefined;
  const agentType = sanitizeLabel(firstUsage?.record._agentType, 80);
  const workflowName = sanitizeLabel(firstUsage?.record._workflowName, 120);
  let analysisAllUuids: string[] | undefined;
  if (!archived) {
    if (file.analysis) {
      // Avoid duplicating every owned UUID that is already persisted in seenUuids;
      // restoreClaudeIndexFromDisk unions seenUuids back into analysisAllUuids.
      const extraUuids: string[] = [];
      for (const uuid of file.analysisAllUuids) {
        if (!file.analysis.seenUuids.has(uuid)) extraUuids.push(uuid);
      }
      analysisAllUuids = extraUuids;
    } else {
      analysisAllUuids = [...file.analysisAllUuids];
    }
  }
  return {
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
    ...(analysisAllUuids !== undefined ? { analysisAllUuids } : {}),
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

/** Strict whitelist serialization: NEVER writes raw file paths, cwd, prompt bodies, or titles. */
export function serializeClaudeIndexV1(
  index: ClaudeUsageIndex,
  salt: string,
): ClaudePersistedIndexV1 {
  const files: Record<string, ClaudePersistedFileV1> = Object.create(null);
  const archiveCutoff = analysisWindowCutoffMs(Date.now(), 35);
  for (const file of index.files.values()) {
    const fileKey = claudeFileStorageKey(file.path, salt);
    files[fileKey] = serializeClaudeFileV1(file, archiveCutoff);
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

function validateClaudePersistedFile(value: unknown): ClaudePersistedFileV1 | null {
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
    (item.analysis !== null && (typeof item.analysis !== 'object' || Array.isArray(item.analysis))) ||
    (item.analysisAllUuids !== undefined && !Array.isArray(item.analysisAllUuids))
  ) {
    return null;
  }
  return value as ClaudePersistedFileV1;
}

export function validateClaudePersistedIndex(raw: unknown): ClaudePersistedIndexV1 | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const candidate = raw as Record<string, unknown>;
  if (
    candidate.schemaVersion !== CLAUDE_INDEX_SCHEMA_VERSION ||
    (candidate.baseId !== undefined && typeof candidate.baseId !== 'string') ||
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
    const validFile = validateClaudePersistedFile(value);
    if (!validFile) return null;
    files[key] = validFile;
  }
  return {
    schemaVersion: CLAUDE_INDEX_SCHEMA_VERSION,
    ...(typeof candidate.baseId === 'string' ? { baseId: candidate.baseId } : {}),
    salt: candidate.salt,
    timeZone: candidate.timeZone,
    analyzeContent: candidate.analyzeContent,
    windowDays: candidate.windowDays,
    analysisCutoffMs: candidate.analysisCutoffMs,
    files,
  };
}

function applyDeltaLines(base: ClaudePersistedIndexV1, deltaText: string): void {
  if (!base.baseId) return;
  const lines = deltaText.split('\n');
  for (const line of lines) {
    if (!line.trim()) continue;
    let parsed: unknown;
    try {
      parsed = JSON.parse(line);
    } catch {
      // A truncated final line after an abrupt crash stops replay without invalidating earlier durable lines.
      break;
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) break;
    const candidate = parsed as Record<string, unknown>;
    if (
      candidate.schemaVersion !== CLAUDE_INDEX_SCHEMA_VERSION ||
      candidate.baseId !== base.baseId ||
      candidate.salt !== base.salt ||
      candidate.timeZone !== base.timeZone ||
      candidate.analyzeContent !== base.analyzeContent ||
      candidate.windowDays !== base.windowDays ||
      typeof candidate.analysisCutoffMs !== 'number'
    ) {
      // Stale delta from an older base generation (or incompatible metadata) is ignored safely.
      continue;
    }
    const deletes: string[] = [];
    if (candidate.deletes !== undefined) {
      if (!Array.isArray(candidate.deletes)) break;
      let validDeletes = true;
      for (const key of candidate.deletes) {
        if (typeof key !== 'string' || !/^[a-f0-9]{64}$/.test(key)) {
          validDeletes = false;
          break;
        }
        deletes.push(key);
      }
      if (!validDeletes) break;
    }
    const upserts: Array<[string, ClaudePersistedFileV1]> = [];
    if (candidate.upserts !== undefined) {
      if (!candidate.upserts || typeof candidate.upserts !== 'object' || Array.isArray(candidate.upserts)) {
        break;
      }
      let validUpserts = true;
      for (const [key, value] of Object.entries(candidate.upserts as Record<string, unknown>)) {
        if (!/^[a-f0-9]{64}$/.test(key)) {
          validUpserts = false;
          break;
        }
        const validFile = validateClaudePersistedFile(value);
        if (!validFile) {
          validUpserts = false;
          break;
        }
        upserts.push([key, validFile]);
      }
      if (!validUpserts) break;
    }
    base.analysisCutoffMs = candidate.analysisCutoffMs;
    for (const key of deletes) delete base.files[key];
    for (const [key, file] of upserts) base.files[key] = file;
  }
}

async function replayDeltaIfPresent(
  indexPath: string,
  base: ClaudePersistedIndexV1,
): Promise<void> {
  if (!base.baseId) return;
  const deltaPath = claudeIndexDeltaPath(indexPath);
  try {
    const stat = await lstat(deltaPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size === 0 || stat.size > MAX_CLAUDE_DELTA_READ_BYTES) {
      return;
    }
    const handle = await open(deltaPath, 'r');
    let text = '';
    try {
      const opened = await handle.stat();
      if (!opened.isFile() || opened.ino !== stat.ino || opened.size > MAX_CLAUDE_DELTA_READ_BYTES) {
        return;
      }
      text = await handle.readFile('utf8');
    } finally {
      await handle.close();
    }
    applyDeltaLines(base, text);
  } catch {
    // Missing or unreadable sibling delta is non-fatal; base snapshot still loads cleanly.
  }
}

export async function loadClaudeIndex(indexPath: string): Promise<ClaudePersistedIndexV1 | null> {
  try {
    const stat = await lstat(indexPath);
    if (!stat.isFile() || stat.isSymbolicLink() || stat.size > MAX_CLAUDE_INDEX_BYTES) {
      return null;
    }
    const handle = await open(indexPath, 'r');
    let rawBytes: Buffer;
    let openedIno = stat.ino;
    let openedSize = stat.size;
    try {
      const opened = await handle.stat();
      if (!opened.isFile() || opened.ino !== stat.ino || opened.size > MAX_CLAUDE_INDEX_BYTES) {
        return null;
      }
      openedIno = opened.ino;
      openedSize = opened.size;
      rawBytes = await handle.readFile();
    } finally {
      await handle.close();
    }
    const isGzip = rawBytes.length >= 2 && rawBytes[0] === 0x1f && rawBytes[1] === 0x8b;
    const jsonBytes = isGzip
      ? await gunzipAsync(rawBytes, { maxOutputLength: MAX_CLAUDE_INDEX_DECOMPRESSED_BYTES })
      : rawBytes;
    const parsed: unknown = JSON.parse(jsonBytes.toString('utf8'));
    const validated = validateClaudePersistedIndex(parsed);
    if (!validated) return null;
    if (validated.baseId) {
      rememberBaseHeader(indexPath, openedIno, openedSize, {
        baseId: validated.baseId,
        salt: validated.salt,
        timeZone: validated.timeZone,
        analyzeContent: validated.analyzeContent,
        windowDays: validated.windowDays,
      });
      await replayDeltaIfPresent(indexPath, validated);
    }
    return validated;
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
  const baseId = index.baseId ?? randomUUID();
  const stamped: ClaudePersistedIndexV1 = index.baseId ? index : { ...index, baseId };
  const tmpPath = `${indexPath}.tmp-${process.pid}-${randomUUID()}`;
  const jsonBytes = Buffer.from(JSON.stringify(stamped), 'utf8');
  const compressed = await gzipAsync(jsonBytes, { level: 1 });
  let handle: Awaited<ReturnType<typeof open>> | undefined;
  let writtenIno = 0;
  let writtenSize = compressed.length;
  let renamed = false;
  try {
    handle = await open(tmpPath, 'wx', 0o600);
    await handle.writeFile(compressed);
    await handle.sync();
    const info = await handle.stat();
    writtenIno = info.ino;
    writtenSize = info.size;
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
  rememberBaseHeader(indexPath, writtenIno, writtenSize, {
    baseId,
    salt: stamped.salt,
    timeZone: stamped.timeZone,
    analyzeContent: stamped.analyzeContent,
    windowDays: stamped.windowDays,
  });
  await unlink(claudeIndexDeltaPath(indexPath)).catch(() => undefined);
  void sweepOrphanedStorageArtifacts(dir).catch(() => undefined);
}

/**
 * Append only changed file entries to the sibling `.delta` log instead of
 * rewriting the full base snapshot. Returns `'needs-compaction'` whenever the
 * base snapshot is absent, incompatible, or the delta log would exceed bounds.
 */
export async function appendClaudeIndexDelta(
  indexPath: string,
  index: ClaudeUsageIndex,
  salt: string,
  changes: ClaudeIndexDeltaChanges,
  options: AppendClaudeIndexDeltaOptions = {},
): Promise<'appended' | 'needs-compaction'> {
  const maxDeltaBytes = options.maxDeltaBytes ?? DEFAULT_MAX_DELTA_BYTES;
  const maxChangedFiles = options.maxChangedFiles ?? DEFAULT_MAX_DELTA_FILES;
  const totalChanged =
    changes.upsertedPaths.length +
    changes.removedPaths.length +
    (changes.removedKeys?.length ?? 0);
  if (totalChanged === 0) {
    await touchIndexFreshness(indexPath, Date.now());
    return 'appended';
  }
  if (totalChanged > maxChangedFiles) return 'needs-compaction';

  let baseStat;
  try {
    baseStat = await lstat(indexPath);
  } catch {
    return 'needs-compaction';
  }
  if (!baseStat.isFile() || baseStat.isSymbolicLink()) return 'needs-compaction';
  const header = baseHeaderCache.get(baseHeaderCacheKey(indexPath, baseStat.ino, baseStat.size));
  if (
    !header ||
    header.salt !== salt ||
    header.timeZone !== index.timeZone ||
    header.analyzeContent !== index.analyzeContent ||
    header.windowDays !== index.windowDays
  ) {
    return 'needs-compaction';
  }

  const deltaPath = claudeIndexDeltaPath(indexPath);
  let existingDeltaSize = 0;
  try {
    const deltaStat = await lstat(deltaPath);
    if (!deltaStat.isFile() || deltaStat.isSymbolicLink()) return 'needs-compaction';
    existingDeltaSize = deltaStat.size;
    if (existingDeltaSize >= maxDeltaBytes) return 'needs-compaction';
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') return 'needs-compaction';
  }

  const upsertedPathSet = new Set(changes.upsertedPaths);
  const upserts: Record<string, ClaudePersistedFileV1> = Object.create(null);
  let upsertCount = 0;
  if (upsertedPathSet.size > 0) {
    const archiveCutoff = analysisWindowCutoffMs(Date.now(), 35);
    for (const file of index.files.values()) {
      if (!upsertedPathSet.has(file.path)) continue;
      upserts[claudeFileStorageKey(file.path, salt)] = serializeClaudeFileV1(file, archiveCutoff);
      upsertCount += 1;
    }
  }
  const deleteKeySet = new Set<string>();
  for (const removedPath of changes.removedPaths) {
    deleteKeySet.add(claudeFileStorageKey(removedPath, salt));
  }
  for (const key of changes.removedKeys ?? []) {
    if (/^[a-f0-9]{64}$/.test(key)) deleteKeySet.add(key);
  }
  for (const key of Object.keys(upserts)) deleteKeySet.delete(key);

  if (upsertCount === 0 && deleteKeySet.size === 0) {
    await touchIndexFreshness(indexPath, Date.now());
    return 'appended';
  }

  const deltaRecord: ClaudePersistedDeltaRecordV1 = {
    schemaVersion: CLAUDE_INDEX_SCHEMA_VERSION,
    baseId: header.baseId,
    salt,
    timeZone: index.timeZone,
    analyzeContent: index.analyzeContent,
    windowDays: index.windowDays,
    analysisCutoffMs: index.analysisCutoffMs,
    ...(upsertCount > 0 ? { upserts } : {}),
    ...(deleteKeySet.size > 0 ? { deletes: [...deleteKeySet] } : {}),
  };
  const line = `${JSON.stringify(deltaRecord)}\n`;
  if (existingDeltaSize + Buffer.byteLength(line, 'utf8') > maxDeltaBytes) {
    return 'needs-compaction';
  }

  const handle = await open(deltaPath, 'a', 0o600);
  try {
    const opened = await handle.stat();
    if (!opened.isFile()) return 'needs-compaction';
    await handle.writeFile(line, 'utf8');
    await handle.sync();
  } finally {
    await handle.close();
  }
  await touchIndexFreshness(indexPath, Date.now());
  return 'appended';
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
    const runtimeProjectPath = internClaudeLabel(
      cwdByEncodedDir.get(sessionInfo.projectPath) ?? sessionInfo.projectPath,
    );
    const runtimeProjectName = internClaudeLabel(
      cwdByEncodedDir.has(sessionInfo.projectPath)
        ? ClaudeDataLoader.lastPathSegment(runtimeProjectPath)
        : sessionInfo.projectName,
    );
    const internedProjectDirEncoded = internClaudeLabel(sessionInfo.projectPath);
    const internedAgentType = isSubagentFile ? internClaudeLabel(saved.agentType ?? 'unknown') : undefined;
    const internedWorkflowId = wfMatch ? internClaudeLabel(wfMatch[1]) : undefined;
    const internedWorkflowName = wfMatch ? internClaudeLabel(saved.workflowName ?? wfMatch[1]) : undefined;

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
        ...(u.v ? { version: internClaudeLabel(u.v) } : {}),
        message: {
          usage: {
            input_tokens: u.in,
            output_tokens: u.out,
            ...(u.cc !== undefined ? { cache_creation_input_tokens: u.cc } : {}),
            ...(u.cr !== undefined ? { cache_read_input_tokens: u.cr } : {}),
            ...(cacheCreation ? { cache_creation: cacheCreation } : {}),
            ...(u.th !== undefined ? { output_tokens_details: { thinking_tokens: u.th } } : {}),
            ...(u.sp ? { speed: internClaudeLabel(u.sp) } : {}),
            ...(u.geo ? { inference_geo: internClaudeLabel(u.geo) } : {}),
          },
          ...(u.m ? { model: internClaudeLabel(u.m) } : {}),
          ...(u.mid ? { id: u.mid } : {}),
        },
        ...(u.rid ? { requestId: u.rid } : {}),
        ...(u.err ? { isApiErrorMessage: true } : {}),
        ...(u.ef ? { _effort: internClaudeLabel(u.ef) } : {}),
        ...(u.adv ? { _advisorModel: internClaudeLabel(u.adv) } : {}),
        ...(u.td !== undefined ? { _thinkingDurationMs: u.td } : {}),
        ...(u.ac === 1 ? { _afterCompact: true } : {}),
        _sessionId: sessionInfo.sessionId,
        _projectDirEncoded: internedProjectDirEncoded,
        _projectPath: runtimeProjectPath,
        _projectName: runtimeProjectName,
        ...(u.gb ? { _gitBranch: internClaudeLabel(u.gb) } : {}),
        ...(u.sk ? { _skill: internClaudeLabel(u.sk) } : {}),
        ...(u.pl ? { _plugin: internClaudeLabel(u.pl) } : {}),
        ...(isSubagentFile && agentId
          ? {
              _agentId: agentId,
              _agentType: internedAgentType ?? 'unknown',
              ...(internedWorkflowId ? { _workflowId: internedWorkflowId, _workflowName: internedWorkflowName } : {}),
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
      const candidate: IndexedRecord = {
        localKey,
        fileId,
        endOffset: u.o,
        fileTimestampMs: saved.firstTimestampMs,
        discoveryIndex: entry.discoveryIndex,
        record,
      };
      const usageKey = inFileUsageKey(record, localKey);
      const existing = usageMap.get(usageKey);
      if (!existing || isBetterCandidate(candidate, existing)) {
        usageMap.set(usageKey, candidate);
      }
    }

    const promptMap = new Map<string, IndexedRecord>();
    for (const p of saved.prompts) {
      const record: ClaudeUsageRecord = {
        timestamp: p.t,
        message: { usage: { input_tokens: 0, output_tokens: 0 } },
        _isUserPrompt: true,
        _sessionId: sessionInfo.sessionId,
        _projectDirEncoded: internedProjectDirEncoded,
        _projectPath: runtimeProjectPath,
        _projectName: runtimeProjectName,
        ...(p.gb ? { _gitBranch: internClaudeLabel(p.gb) } : {}),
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
    const restoredSeenUuids = saved.analysis ? new Set(saved.analysis.seenUuids ?? []) : undefined;
    const restoredAllUuids = new Set(saved.analysisAllUuids ?? []);
    if (restoredSeenUuids) {
      for (const uuid of restoredSeenUuids) restoredAllUuids.add(uuid);
    }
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
            toolIdToName: saved.analysis.toolIdToName ?? {},
            seenUuids: restoredSeenUuids!,
            cutoffMs: saved.analysis.cutoffMs,
            prompts: [],
            thinkingBySession: saved.analysis.thinkingBySession,
            thinkingByDay: saved.analysis.thinkingByDay,
            skillUses: saved.analysis.skillUses,
            skillPreambleCounts: saved.analysis.skillPreambleCounts,
            skillByToolId: saved.analysis.skillByToolId ?? {},
            frameworkOverhead: saved.analysis.frameworkOverhead,
            observedInputEstimatedTokens: saved.analysis.observedInputEstimatedTokens,
            userAuthoredEstimatedTokens: saved.analysis.userAuthoredEstimatedTokens,
            toolResultEstimatedTokens: saved.analysis.toolResultEstimatedTokens,
            ...(saved.analysis.structuralEvents
              ? { structuralEvents: saved.analysis.structuralEvents }
              : {}),
          }
        : null,
      analysisAllUuids: restoredAllUuids,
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
