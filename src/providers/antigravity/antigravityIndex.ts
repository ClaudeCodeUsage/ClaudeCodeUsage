import { ProviderThreadRole, ProviderTokenCounts } from '../providerTypes';
import { AntigravityProjectCatalog, isProjectDigest, mergeProjectKey } from './antigravityProjectMatch';
import { AntigravityDiscoveredFile, AntigravityManifest } from './antigravityDiscovery';
import { parseAntigravityBytes, readAntigravityByteRange } from './antigravityParser';
import {
  addProviderTokens,
  AntigravityFileParseResult,
  cloneProviderTokens,
  emptyProviderTokens,
} from './antigravitySchema';

export const ANTIGRAVITY_BACKGROUND_MAX_BYTES = 16 * 1024 * 1024;
export const ANTIGRAVITY_BACKGROUND_MAX_FILES = 24;
export const ANTIGRAVITY_FOREGROUND_MAX_BYTES = 64 * 1024 * 1024;
export const ANTIGRAVITY_FOREGROUND_MAX_FILES = 256;
export const ANTIGRAVITY_BACKFILL_MAX_BYTES = 128 * 1024 * 1024;
export const ANTIGRAVITY_BACKFILL_MAX_FILES = 1024;
const MAX_UTC_HOURS_PER_FILE = 720;

export class AntigravityIndexCancelledError extends Error {
  constructor() {
    super('Antigravity indexing was cancelled');
    this.name = 'AntigravityIndexCancelledError';
  }
}

export interface AntigravityTimeBucket {
  tokens: ProviderTokenCounts;
  turns: number;
  checkpoints: number;
  models: Record<string, ProviderTokenCounts>;
}

export interface AntigravityFileAggregate {
  projectKey?: string | null;
  projectCatalogRevision?: string;
  fileKey: string;
  sessionKey: string;
  shortId: string;
  role: ProviderThreadRole;
  size: number;
  mtimeMs: number;
  ino: number;
  byteOffset: number;
  maxStepIndex: number;
  seenStepCount: number;
  hadTruncation: boolean;
  firstTimestamp: number;
  lastTimestamp: number;
  turns: number;
  checkpoints: number;
  subagentCalls: number;
  total: ProviderTokenCounts;
  models: Record<string, ProviderTokenCounts>;
  efforts: Record<string, ProviderTokenCounts>;
  utcHours: Record<string, AntigravityTimeBucket>;
  utcDays?: Record<string, AntigravityTimeBucket>;
  qualityFlags: Record<string, number>;
}

export interface AntigravityIndexCoverage {
  totalFiles: number;
  indexedFiles: number;
  failedFiles: number;
  complete: boolean;
  totalBytes: number;
  indexedBytes: number;
}

export interface AntigravityIndexV1 {
  schemaVersion: 1;
  salt: string;
  files: Record<string, AntigravityFileAggregate>;
  coverage: AntigravityIndexCoverage;
}

export interface AntigravityIndexProgress {
  phase: 'scanning' | 'indexing';
  processedFiles: number;
  totalFiles: number;
  indexedBytes: number;
  totalBytes: number;
}

export interface AntigravityIndexUpdateOptions {
  projectCatalog?: AntigravityProjectCatalog;
  maxBytes?: number;
  maxFiles?: number;
  /** Continue this manifest after yielding. Omit for a single, resumable batch. */
  yieldBetweenBatches?: () => Promise<void>;
  shouldCancel?: () => boolean;
  onProgress?: (progress: AntigravityIndexProgress) => void;
}

export interface AntigravityIndexUpdateResult {
  index: AntigravityIndexV1;
  indexChanged: boolean;
  bodyReads: number;
  failedFiles: number;
}

export function createEmptyAntigravityIndex(salt: string): AntigravityIndexV1 {
  return {
    schemaVersion: 1,
    salt,
    files: {},
    coverage: {
      totalFiles: 0,
      indexedFiles: 0,
      failedFiles: 0,
      complete: true,
      totalBytes: 0,
      indexedBytes: 0,
    },
  };
}

function emptyBucket(): AntigravityTimeBucket {
  return {
    tokens: emptyProviderTokens(),
    turns: 0,
    checkpoints: 0,
    models: {},
  };
}

function cloneBucketMap(source: Record<string, AntigravityTimeBucket>): Record<string, AntigravityTimeBucket> {
  const out: Record<string, AntigravityTimeBucket> = {};
  for (const [k, v] of Object.entries(source)) {
    const models: Record<string, ProviderTokenCounts> = {};
    for (const [m, t] of Object.entries(v.models)) {
      models[m] = cloneProviderTokens(t);
    }
    out[k] = {
      tokens: cloneProviderTokens(v.tokens),
      turns: v.turns,
      checkpoints: v.checkpoints,
      models,
    };
  }
  return out;
}

function cloneTokenMap(source: Record<string, ProviderTokenCounts>): Record<string, ProviderTokenCounts> {
  const out: Record<string, ProviderTokenCounts> = {};
  for (const [k, v] of Object.entries(source)) {
    out[k] = cloneProviderTokens(v);
  }
  return out;
}

function withoutProject(
  { projectKey, projectCatalogRevision, ...usage }: AntigravityFileAggregate,
): AntigravityFileAggregate {
  return usage;
}

function markStale(prev: AntigravityFileAggregate): AntigravityFileAggregate {
  const stale = cloneAggregate(prev);
  stale.qualityFlags['stale-file'] = 1;
  return stale;
}

function cloneAggregate(prev: AntigravityFileAggregate): AntigravityFileAggregate {
  return {
    ...prev,
    total: cloneProviderTokens(prev.total),
    models: cloneTokenMap(prev.models),
    efforts: cloneTokenMap(prev.efforts),
    utcHours: cloneBucketMap(prev.utcHours),
    ...(prev.utcDays ? { utcDays: cloneBucketMap(prev.utcDays) } : {}),
    qualityFlags: { ...prev.qualityFlags },
  };
}

function addTokenMap(
  target: Record<string, ProviderTokenCounts>,
  key: string,
  delta: ProviderTokenCounts,
): void {
  const existing = target[key] ?? (target[key] = emptyProviderTokens());
  addProviderTokens(existing, delta);
}

function utcHourKey(timestampMs: number): string {
  return new Date(timestampMs).toISOString().slice(0, 13);
}

function utcDayKey(timestampMs: number): string {
  return new Date(timestampMs).toISOString().slice(0, 10);
}

function addStepIntoBucket(
  bucket: AntigravityTimeBucket,
  tokens: ProviderTokenCounts,
  kind: 'planner' | 'checkpoint',
  model: string,
): void {
  addProviderTokens(bucket.tokens, tokens);
  if (kind === 'checkpoint') {
    bucket.checkpoints += 1;
  } else {
    bucket.turns += 1;
  }
  addTokenMap(bucket.models, model, tokens);
}

function applyParsedSteps(
  agg: AntigravityFileAggregate,
  parsed: AntigravityFileParseResult,
): void {
  for (const [flag, count] of Object.entries(parsed.qualityFlags)) {
    agg.qualityFlags[flag] = (agg.qualityFlags[flag] ?? 0) + count;
  }

  if (parsed.projectSteps) {
    for (const key of parsed.projectSteps.values()) {
      if (key !== undefined) agg.projectKey = mergeProjectKey(agg.projectKey, key);
    }
  }
  for (const step of parsed.steps.values()) {
    addProviderTokens(agg.total, step.tokens);
    if (step.kind === 'checkpoint') {
      agg.checkpoints += 1;
    } else {
      agg.turns += 1;
    }
    agg.subagentCalls += step.subagentInvocations;
    agg.seenStepCount += 1;

    if (agg.firstTimestamp === 0 || step.timestamp < agg.firstTimestamp) {
      agg.firstTimestamp = step.timestamp;
    }
    if (step.timestamp > agg.lastTimestamp) {
      agg.lastTimestamp = step.timestamp;
    }

    addTokenMap(agg.models, step.model, step.tokens);
    if (step.effort) {
      addTokenMap(agg.efforts, step.effort, step.tokens);
    }

    const hourKey = utcHourKey(step.timestamp);
    if (agg.utcDays) {
      const dayKey = utcDayKey(step.timestamp);
      const dayBucket = agg.utcDays[dayKey] ?? (agg.utcDays[dayKey] = emptyBucket());
      addStepIntoBucket(dayBucket, step.tokens, step.kind, step.model);
    } else if (
      Object.prototype.hasOwnProperty.call(agg.utcHours, hourKey) ||
      Object.keys(agg.utcHours).length < MAX_UTC_HOURS_PER_FILE
    ) {
      const hourBucket = agg.utcHours[hourKey] ?? (agg.utcHours[hourKey] = emptyBucket());
      addStepIntoBucket(hourBucket, step.tokens, step.kind, step.model);
    } else {
      // Spill to day-level granularity only if a single file spans > 720 distinct hours.
      const dayBuckets: Record<string, AntigravityTimeBucket> = Object.create(null);
      for (const [hKey, hBucket] of Object.entries(agg.utcHours)) {
        const dKey = hKey.slice(0, 10);
        const target = dayBuckets[dKey] ?? (dayBuckets[dKey] = emptyBucket());
        addProviderTokens(target.tokens, hBucket.tokens);
        target.turns += hBucket.turns;
        target.checkpoints += hBucket.checkpoints;
        for (const [m, t] of Object.entries(hBucket.models)) {
          addTokenMap(target.models, m, t);
        }
      }
      agg.utcHours = Object.create(null);
      agg.utcDays = dayBuckets;
      const dayKey = utcDayKey(step.timestamp);
      const dayBucket = agg.utcDays[dayKey] ?? (agg.utcDays[dayKey] = emptyBucket());
      addStepIntoBucket(dayBucket, step.tokens, step.kind, step.model);
    }
  }
}

function buildAggregateFromFullParse(
  file: AntigravityDiscoveredFile,
  parsed: AntigravityFileParseResult,
  actualSize: number,
  actualMtimeMs: number,
  actualIno: number,
): AntigravityFileAggregate {
  const agg: AntigravityFileAggregate = {
    fileKey: file.fileKey,
    sessionKey: file.sessionKey,
    shortId: file.shortId,
    role: parsed.role,
    size: actualSize,
    mtimeMs: actualMtimeMs,
    ino: actualIno,
    byteOffset: parsed.byteOffset,
    maxStepIndex: parsed.maxStepIndex,
    seenStepCount: 0,
    hadTruncation: parsed.truncatedTrailingLine,
    firstTimestamp: 0,
    lastTimestamp: 0,
    turns: 0,
    checkpoints: 0,
    subagentCalls: 0,
    total: emptyProviderTokens(),
    models: {},
    efforts: {},
    utcHours: {},
    qualityFlags: {},
  };
  applyParsedSteps(agg, parsed);
  return agg;
}

function canSafelyMergeTail(
  prev: AntigravityFileAggregate,
  tail: AntigravityFileParseResult,
): boolean {
  if (tail.hadDuplicateStepIndex) return false;
  if (tail.projectSteps) {
    for (const index of tail.projectSteps.keys()) {
      if (index <= prev.maxStepIndex) return false;
    }
  }
  for (const stepIndex of tail.steps.keys()) {
    if (stepIndex <= prev.maxStepIndex) {
      return false;
    }
  }
  return true;
}

/**
 * Incrementally update the Antigravity per-file aggregate index from a discovered manifest.
 * - Unchanged files with a current project catalog perform zero body reads.
 * - Appended files read only the unread byte tail, falling back to a single-file
 *   full rescan if a duplicate `step_index` revises an earlier step.
 */
export async function updateAntigravityIndex(
  previous: AntigravityIndexV1,
  manifest: AntigravityManifest,
  options: AntigravityIndexUpdateOptions = {},
): Promise<AntigravityIndexUpdateResult> {
  const projectCatalog = options.projectCatalog?.roots.length && isProjectDigest(options.projectCatalog.revision)
    ? options.projectCatalog : undefined;
  const shouldCancel = options.shouldCancel ?? (() => false);
  const maxBytes = options.maxBytes ?? ANTIGRAVITY_BACKFILL_MAX_BYTES;
  const maxFiles = options.maxFiles ?? ANTIGRAVITY_BACKFILL_MAX_FILES;

  const nextFiles: Record<string, AntigravityFileAggregate> = {};
  let indexedBytes = 0;
  const setNextFile = (fileKey: string, aggregate: AntigravityFileAggregate): void => {
    const existing = nextFiles[fileKey];
    if (existing) indexedBytes -= existing.size;
    nextFiles[fileKey] = aggregate;
    indexedBytes += aggregate.size;
  };
  let indexChanged = false;
  let bodyReads = 0;
  let failedFiles = 0;
  let budgetBytesUsed = 0;
  let budgetFilesUsed = 0;
  let incompleteDueToBudget = false;

  const totalFiles = manifest.files.length;
  const totalBytes = manifest.files.reduce((sum, f) => sum + f.size, 0);

  for (const oldKey of Object.keys(previous.files)) {
    if (!Object.prototype.hasOwnProperty.call(manifest.persistable, oldKey)) {
      indexChanged = true;
    }
  }

  for (let i = 0; i < manifest.files.length; i += 1) {
    if (shouldCancel()) {
      throw new AntigravityIndexCancelledError();
    }
    const file = manifest.files[i];
    const cached = Object.prototype.hasOwnProperty.call(previous.files, file.fileKey)
      ? previous.files[file.fileKey]
      : undefined;

    // Never associate cached evidence with a different set of folders. Disabling
    // attribution strips both digests without forcing a transcript read.
    const prev = cached?.projectCatalogRevision && cached.projectCatalogRevision !== projectCatalog?.revision
      ? withoutProject(cached) : cached;
    if (prev !== cached) indexChanged = true;
    const sameCatalog = prev?.projectCatalogRevision === projectCatalog?.revision;
    const unchanged = prev && prev.size === file.size && prev.mtimeMs === file.mtimeMs && prev.ino === file.ino;
    if (unchanged && sameCatalog) {
      setNextFile(file.fileKey, prev);
      continue;
    }

    const canAppendTail = Boolean(
      prev &&
      sameCatalog &&
      file.ino === prev.ino &&
      file.size > prev.byteOffset &&
      prev.byteOffset > 0 &&
      !prev.hadTruncation,
    );
    const estimatedBytes = canAppendTail ? file.size - prev!.byteOffset : file.size;

    if (
      budgetFilesUsed > 0 &&
      (budgetFilesUsed >= maxFiles || budgetBytesUsed + estimatedBytes > maxBytes)
    ) {
      if (!options.yieldBetweenBatches) {
        incompleteDueToBudget = true;
        if (prev) setNextFile(file.fileKey, unchanged ? prev : markStale(prev));
        continue;
      }
      // Stay on the same file so newer writes cannot starve the oldest logs.
      await options.yieldBetweenBatches();
      if (shouldCancel()) throw new AntigravityIndexCancelledError();
      budgetFilesUsed = 0;
      budgetBytesUsed = 0;
    }

    try {
      let updated: AntigravityFileAggregate | null = null;
      if (canAppendTail && prev) {
        const tailRead = await readAntigravityByteRange(file.fsPath, prev.byteOffset);
        bodyReads += 1;
        budgetBytesUsed += tailRead.buffer.length;
        if (tailRead.ino === prev.ino && tailRead.size >= prev.byteOffset) {
          const tailParsed = parseAntigravityBytes(tailRead.buffer, {
            projectCatalog,
            initialState: {
              sawUserInput: prev.role === 'root',
              sawSystemHeader: prev.role === 'subagent',
              seenAnyLine: true,
            },
          });
          if (canSafelyMergeTail(prev, tailParsed)) {
            const merged = cloneAggregate(prev);
            merged.size = tailRead.size;
            merged.mtimeMs = tailRead.mtimeMs;
            merged.ino = tailRead.ino;
            merged.byteOffset = prev.byteOffset + tailParsed.byteOffset;
            merged.hadTruncation = tailParsed.truncatedTrailingLine;
            if (tailParsed.maxStepIndex > merged.maxStepIndex) {
              merged.maxStepIndex = tailParsed.maxStepIndex;
            }
            if (tailParsed.sawUserInput) {
              merged.role = 'root';
            } else if (merged.role === 'unknown' && tailParsed.sawSystemHeader) {
              merged.role = 'subagent';
            }
            delete merged.qualityFlags['stale-file'];
            applyParsedSteps(merged, tailParsed);
            updated = merged;
          }
        }
      }

      if (!updated) {
        const fullRead = await readAntigravityByteRange(file.fsPath, 0);
        bodyReads += 1;
        budgetBytesUsed += fullRead.buffer.length;
        const parsed = parseAntigravityBytes(fullRead.buffer, { projectCatalog });
        updated = buildAggregateFromFullParse(
          file,
          parsed,
          fullRead.size,
          fullRead.mtimeMs,
          fullRead.ino,
        );
        if (projectCatalog) updated.projectCatalogRevision = projectCatalog.revision;
      }

      setNextFile(file.fileKey, updated);
      indexChanged = true;
      budgetFilesUsed += 1;
    } catch {
      failedFiles += 1;
      if (prev) setNextFile(file.fileKey, unchanged ? prev : markStale(prev));
    }

    if (options.onProgress && (i === manifest.files.length - 1 || i % 10 === 0)) {
      options.onProgress({
        phase: 'indexing',
        processedFiles: i + 1,
        totalFiles,
        indexedBytes,
        totalBytes,
      });
    }
  }

  const indexedFiles = Object.keys(nextFiles).length;
  const complete = !incompleteDueToBudget && failedFiles === 0 && indexedFiles === totalFiles;

  const index: AntigravityIndexV1 = {
    schemaVersion: 1,
    salt: previous.salt,
    files: nextFiles,
    coverage: {
      totalFiles,
      indexedFiles,
      failedFiles,
      complete,
      totalBytes,
      indexedBytes,
    },
  };

  if (
    previous.coverage.totalFiles !== index.coverage.totalFiles ||
    previous.coverage.indexedFiles !== index.coverage.indexedFiles ||
    previous.coverage.complete !== index.coverage.complete ||
    previous.coverage.failedFiles !== index.coverage.failedFiles
  ) {
    indexChanged = true;
  }

  return { index, indexChanged, bodyReads, failedFiles };
}
