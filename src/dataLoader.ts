import * as fs from 'fs';
import { readFile } from 'node:fs/promises';
import * as os from 'os';
import * as path from 'path';
// Removed tinyglobby dependency - using native fs instead
// Removed zod dependency - using native validation instead
import { calculateCostBreakdown, calculateCostBreakdownDetailed, getModelRatesPerMillion } from './pricing';
import { addClaudeReferenceUsage, claudeReferenceUsage, hasKnownClaudeCacheCreationShape, normalizeClaudeNativeUsage } from './claudeReferenceUsage';
import { detachedPromptPrefix, isRetryDuplicatePrompt } from './promptDedup';
import {
  dayKeyInZone,
  formatHourLabel,
  hourKeyInZone,
  monthKeyInZone,
  rollingDayKeysFromDayKey,
} from './dateKeys';
import { getTimezone } from './timeZoneState';
import { dayKeyInRange, type CivilDayRange } from './globalTimeRange';
import { DayUsage } from './heatmap';
import { ShareInput, ShareRange, rangeLabel as shareRangeLabel } from './shareCard';
import {
  scanUsageManifest,
  sortUsageFilesByEarliestTimestamp,
  UsageManifest,
} from './claudeUsageFiles';
import { LoadUsageDiagnostics } from './refreshDiagnostics';
import { ownRecordValue, setRecordValue } from './ownRecord';
import { classifyPromptTextOrigin } from './promptOrigin';
import {
  AttributionEntry,
  AttributionScope,
  BranchUsage,
  ClaudeCompactEvent,
  ClaudeCostlyMessageCause,
  ClaudeEffortUsage,
  ClaudeSessionCostState,
  ClaudeSessionSubagentSummary,
  ClaudeUsageRecord,
  CostlyMessage,
  ContentAnalysis,
  ContextWindowInfo,
  FrameworkOverheadKind,
  ContentSlice,
  ProjectGroup,
  ProjectUsage,
  SessionData,
  SessionUsage,
  SkillUse,
  ThinkingShare,
  UsageAttribution,
  UsageData,
  WorkflowUsage,
} from './types';

const ALLOWED_EFFORT_TIERS = new Set(['low', 'medium', 'high', 'xhigh', 'max', 'ultra']);
const ALLOWED_SPEED_MODES = new Set(['standard', 'fast']);
const ALLOWED_INFERENCE_GEO = new Set(['global', 'us', 'eu', 'not_available']);

export function normalizeClaudeEffort(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  return ALLOWED_EFFORT_TIERS.has(normalized) ? normalized : undefined;
}

export function normalizeClaudeSpeed(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  return ALLOWED_SPEED_MODES.has(normalized) ? normalized : undefined;
}

export function normalizeClaudeInferenceGeo(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const normalized = value.trim().toLowerCase();
  return ALLOWED_INFERENCE_GEO.has(normalized) ? normalized : undefined;
}

export function extractClaudeThinkingTokens(usage: unknown): number | undefined {
  if (!usage || typeof usage !== 'object' || Array.isArray(usage)) return undefined;
  const details = (usage as { output_tokens_details?: unknown }).output_tokens_details;
  if (!details || typeof details !== 'object' || Array.isArray(details)) return undefined;
  const raw = (details as { thinking_tokens?: unknown }).thinking_tokens;
  return typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 0 ? raw : undefined;
}

function nonNegativeFiniteNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

export function parseClaudeCostState(parsed: Record<string, unknown>): ClaudeSessionCostState | null {
  if (parsed.type !== 'cost-state') return null;
  const apiDuration = nonNegativeFiniteNumber(parsed.totalAPIDuration) ?? 0;
  const apiNoRetries = nonNegativeFiniteNumber(parsed.totalAPIDurationWithoutRetries);
  const toolDuration = nonNegativeFiniteNumber(parsed.totalToolDuration) ?? 0;
  const linesAdded = nonNegativeFiniteNumber(parsed.totalLinesAdded) ?? 0;
  const linesRemoved = nonNegativeFiniteNumber(parsed.totalLinesRemoved) ?? 0;
  const totalDuration = nonNegativeFiniteNumber(parsed.totalDuration);
  const totalCostUSD = nonNegativeFiniteNumber(parsed.totalCostUSD);
  if (
    apiDuration === 0 &&
    toolDuration === 0 &&
    linesAdded === 0 &&
    linesRemoved === 0 &&
    totalCostUSD === undefined
  ) {
    return null;
  }
  return {
    totalAPIDuration: apiDuration,
    ...(apiNoRetries !== undefined ? { totalAPIDurationWithoutRetries: apiNoRetries } : {}),
    totalToolDuration: toolDuration,
    totalLinesAdded: linesAdded,
    totalLinesRemoved: linesRemoved,
    ...(totalDuration !== undefined ? { totalDuration } : {}),
    ...(totalCostUSD !== undefined ? { totalCostUSD } : {}),
  };
}

export function parseClaudeCompactBoundary(parsed: Record<string, unknown>): ClaudeCompactEvent | null {
  if (parsed.type !== 'system' || parsed.subtype !== 'compact_boundary') return null;
  const meta = parsed.compactMetadata;
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;
  const m = meta as Record<string, unknown>;
  const timestamp = typeof parsed.timestamp === 'string' ? parsed.timestamp : '';
  const trigger = typeof m.trigger === 'string' && m.trigger.length <= 40 ? m.trigger : undefined;
  const preTokens = nonNegativeFiniteNumber(m.preTokens);
  const postTokens = nonNegativeFiniteNumber(m.postTokens);
  const droppedTokens = nonNegativeFiniteNumber(m.cumulativeDroppedTokens) ??
    (preTokens !== undefined && postTokens !== undefined && preTokens >= postTokens
      ? preTokens - postTokens
      : undefined);
  const durationMs = nonNegativeFiniteNumber(m.durationMs);
  return {
    timestamp,
    ...(trigger ? { trigger } : {}),
    ...(preTokens !== undefined ? { preTokens } : {}),
    ...(postTokens !== undefined ? { postTokens } : {}),
    ...(droppedTokens !== undefined ? { droppedTokens } : {}),
    ...(durationMs !== undefined ? { durationMs } : {}),
  };
}

export function mergeSessionCostStates(states: readonly ClaudeSessionCostState[]): ClaudeSessionCostState | undefined {
  if (states.length === 0) return undefined;
  let totalAPIDuration = 0;
  let totalAPIDurationWithoutRetries = 0;
  let hasApiNoRetries = false;
  let totalToolDuration = 0;
  let totalLinesAdded = 0;
  let totalLinesRemoved = 0;
  let totalDuration = 0;
  let hasTotalDuration = false;
  let totalCostUSD = 0;
  let hasCostUSD = false;
  for (const state of states) {
    totalAPIDuration += state.totalAPIDuration;
    if (state.totalAPIDurationWithoutRetries !== undefined) {
      totalAPIDurationWithoutRetries += state.totalAPIDurationWithoutRetries;
      hasApiNoRetries = true;
    }
    totalToolDuration += state.totalToolDuration;
    totalLinesAdded += state.totalLinesAdded;
    totalLinesRemoved += state.totalLinesRemoved;
    if (state.totalDuration !== undefined) {
      totalDuration += state.totalDuration;
      hasTotalDuration = true;
    }
    if (state.totalCostUSD !== undefined) {
      totalCostUSD += state.totalCostUSD;
      hasCostUSD = true;
    }
  }
  return {
    totalAPIDuration,
    ...(hasApiNoRetries ? { totalAPIDurationWithoutRetries } : {}),
    totalToolDuration,
    totalLinesAdded,
    totalLinesRemoved,
    ...(hasTotalDuration ? { totalDuration } : {}),
    ...(hasCostUSD ? { totalCostUSD } : {}),
  };
}

export interface ClaudeSessionTelemetrySummary {
  costState?: ClaudeSessionCostState;
  compactCount?: number;
  compactDroppedTokens?: number;
}

const sessionTelemetryByRecords = new WeakMap<
  readonly ClaudeUsageRecord[],
  Map<string, ClaudeSessionTelemetrySummary>
>();

export function registerClaudeRecordTelemetry(
  records: readonly ClaudeUsageRecord[],
  telemetryBySession: Map<string, ClaudeSessionTelemetrySummary>,
): void {
  if (telemetryBySession.size > 0) {
    sessionTelemetryByRecords.set(records, telemetryBySession);
  }
}

export function getClaudeRecordTelemetry(
  records: readonly ClaudeUsageRecord[],
): Map<string, ClaudeSessionTelemetrySummary> | undefined {
  return sessionTelemetryByRecords.get(records);
}

/** In-memory provenance only; never accept this flag from JSONL metadata. */
type ClaudeSessionEvidenceRecord = ClaudeUsageRecord & { _unownedAgentSession?: true };
export type ClaudeSessionUsage = SessionUsage & { _unownedAgentSession?: true };

/** Flat agent files have no path-proven parent. Keep their usage/session rows,
 * but do not treat their basename as evidence of an independent conversation.
 * Record sessionId/isSidechain metadata is not an established ownership contract
 * here; nested agents retain the existing parent-directory contract. No I/O. */
export function tagClaudeSessionEvidence(record: ClaudeUsageRecord, filePath: string): void {
  const tagged = record as ClaudeSessionEvidenceRecord;
  if (/(?:^|[\\/])projects[\\/][^\\/]+[\\/]agent-[^\\/]+\.jsonl$/.test(filePath)) {
    tagged._unownedAgentSession = true;
  } else {
    delete tagged._unownedAgentSession;
  }
}

function hasBillableTokens(data: UsageData): boolean {
  return data.totalInputTokens + data.totalOutputTokens +
    data.totalCacheReadTokens + data.totalCacheCreationTokens > 0;
}

/** One-pass bounds; spreading an unbounded history exceeds V8's argument limit. */
export function recordTimestampBounds(
  records: Iterable<Pick<ClaudeUsageRecord, 'timestamp'>>,
  ignoreInvalid = true,
): { first: number; last: number } {
  let first = Infinity;
  let last = -Infinity;
  for (const record of records) {
    const timestamp = Date.parse(record.timestamp);
    if (!Number.isFinite(timestamp)) {
      if (!ignoreInvalid) return { first: NaN, last: NaN };
      continue;
    }
    if (timestamp < first) first = timestamp;
    if (timestamp > last) last = timestamp;
  }
  return first === Infinity ? { first: 0, last: 0 } : { first, last };
}

// Constants
const CLAUDE_CONFIG_DIR_ENV = 'CLAUDE_CONFIG_DIR';
const CLAUDE_PROJECTS_DIR_NAME = 'projects';
const DEFAULT_CLAUDE_CODE_PATH = '.claude';
const USER_HOME_DIR = os.homedir();

// XDG config directory
const XDG_CONFIG_DIR = process.env.XDG_CONFIG_HOME || path.join(USER_HOME_DIR, '.config');
const DEFAULT_CLAUDE_CONFIG_PATH = path.join(XDG_CONFIG_DIR, 'claude');

// Identify usage records by structural shape only.
//
// Previously we dropped any record whose secondary fields had an unexpected
// type (e.g. `model` is null, `requestId` is a number). That cost us records
// from proxies and from new Claude Code features (xhigh / ultracode /
// workflow) that occasionally write atypical field types. Now we accept any
// record that has the minimum it takes to count tokens — timestamp + the
// numeric token fields — and downstream code is responsible for coercing the
// optional fields safely.
//
// The companion function `validationDropReason` lets the loader log *why* a
// record was rejected so users can spot format drift without us guessing.
export function validateUsageRecord(data: any): data is ClaudeUsageRecord {
  if (!data || typeof data !== 'object') return false;
  if (typeof data.timestamp !== 'string') return false;
  if (!data.message || typeof data.message !== 'object') return false;
  if (!data.message.usage || typeof data.message.usage !== 'object') return false;
  const usage = data.message.usage;
  // We require both token fields to be numbers — they are the whole point of
  // the record. Anything else is best-effort: a missing model, a null
  // requestId, an isApiErrorMessage that's "true" (string) — they get
  // accepted now, and the aggregators treat the value as 0/undefined.
  if (typeof usage.input_tokens !== 'number') return false;
  if (typeof usage.output_tokens !== 'number') return false;
  return true;
}

/** Optional model metadata must not retain arbitrary objects or collide with
 * object-map prototypes. Keep valid numeric usage, with no invented price for
 * malformed labels. Absent/null labels retain the established skip behavior. */
function usageModelName(value: unknown): string | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  if (typeof value !== 'string' || value.length > 256 || /[\x00-\x1f\x7f]/.test(value) ||
      Object.prototype.hasOwnProperty.call(Object.prototype, value)) return '<unknown>';
  return value;
}

/** Keep only usage evidence after content analysis has inspected the raw line.
 * A usage-bearing assistant row may contain a very large response/tool body;
 * retaining the parsed row would pin that body in every dashboard snapshot. */
export function compactUsageRecord(data: ClaudeUsageRecord): ClaudeUsageRecord {
  const sourceUsage = normalizeClaudeNativeUsage(data.message.usage);
  const model = usageModelName(data.message.model);
  const thinkingTokens = extractClaudeThinkingTokens(sourceUsage);
  const speed = normalizeClaudeSpeed(sourceUsage.speed);
  const inferenceGeo = normalizeClaudeInferenceGeo(sourceUsage.inference_geo);
  const rawAny = data as unknown as Record<string, unknown>;
  const effort = normalizeClaudeEffort(rawAny.perTurnEffort ?? rawAny.effort ?? data._effort);
  const advisorModel = usageModelName(rawAny.advisorModel ?? data._advisorModel);
  const thinkingDurationMs = nonNegativeFiniteNumber(rawAny.thinkingDurationMs ?? data._thinkingDurationMs);
  const afterCompact = data._afterCompact === true ? true : undefined;
  const usage: ClaudeUsageRecord['message']['usage'] = {
    input_tokens: sourceUsage.input_tokens,
    output_tokens: sourceUsage.output_tokens,
    ...(sourceUsage.cache_creation_input_tokens !== undefined
      ? { cache_creation_input_tokens: sourceUsage.cache_creation_input_tokens } : {}),
    ...(sourceUsage.cache_read_input_tokens !== undefined
      ? { cache_read_input_tokens: sourceUsage.cache_read_input_tokens } : {}),
    ...(sourceUsage.cache_creation !== undefined ? {
      cache_creation: {
        // Keep only a bounded numeric rejection marker, not unknown fields or
        // their bodies. Pricing still sees exactly the original known counts.
        ...(!hasKnownClaudeCacheCreationShape(sourceUsage.cache_creation)
          ? { _unsupportedTTLShape: 1 } : {}),
        ...(sourceUsage.cache_creation?.ephemeral_1h_input_tokens !== undefined
          ? { ephemeral_1h_input_tokens: sourceUsage.cache_creation.ephemeral_1h_input_tokens } : {}),
        ...(sourceUsage.cache_creation?.ephemeral_5m_input_tokens !== undefined
          ? { ephemeral_5m_input_tokens: sourceUsage.cache_creation.ephemeral_5m_input_tokens } : {}),
      },
    } : {}),
    ...(thinkingTokens !== undefined
      ? { output_tokens_details: { thinking_tokens: thinkingTokens } } : {}),
    ...(speed !== undefined ? { speed } : {}),
    ...(inferenceGeo !== undefined ? { inference_geo: inferenceGeo } : {}),
  };
  return {
    timestamp: data.timestamp,
    ...(data.version !== undefined ? { version: data.version } : {}),
    message: {
      usage,
      ...(model !== undefined ? { model } : {}),
      ...(data.message.id !== undefined ? { id: data.message.id } : {}),
    },
    ...(data.costUSD !== undefined ? { costUSD: data.costUSD } : {}),
    ...(data.requestId !== undefined ? { requestId: data.requestId } : {}),
    ...(data.isApiErrorMessage !== undefined ? { isApiErrorMessage: data.isApiErrorMessage } : {}),
    ...(effort !== undefined ? { _effort: effort } : {}),
    ...(advisorModel !== undefined ? { _advisorModel: advisorModel } : {}),
    ...(thinkingDurationMs !== undefined ? { _thinkingDurationMs: thinkingDurationMs } : {}),
    ...(afterCompact ? { _afterCompact: true } : {}),
  };
}

function validationDropReason(data: any): string {
  if (!data || typeof data !== 'object') return 'not-an-object';
  if (typeof data.timestamp !== 'string') return 'timestamp-missing-or-non-string';
  if (!data.message || typeof data.message !== 'object') return 'message-missing';
  if (!data.message.usage || typeof data.message.usage !== 'object') return 'usage-missing';
  if (typeof data.message.usage.input_tokens !== 'number') return 'input_tokens-not-a-number';
  if (typeof data.message.usage.output_tokens !== 'number') return 'output_tokens-not-a-number';
  return 'other';
}

// --- Content-consumption analysis helpers ---
// These estimate which conversation content uses tokens. Token figures are
// derived from character counts, so they are approximate; the relative shares
// between categories are the dependable signal.

export interface AnalysisBucket {
  tokens: number;
  chars: number;
  count: number;
}

/** Numeric-only structural summaries retained by the incremental Claude index.
 * They are sufficient to replay the legacy accumulator's cross-file tool
 * mappings without keeping tool-result bodies or tool arguments. */
export type AnalysisStructuralEvent =
  | {
      kind: 'tool-use';
      toolId: string;
      toolName: string;
      skillUse?: SkillUse;
    }
  | {
      kind: 'tool-result';
      toolId: string;
      tokens: number;
      chars: number;
      count: number;
    }
  | {
      kind: 'command';
      skillUse: SkillUse;
    };

export interface AnalysisAcc {
  cat: Record<string, AnalysisBucket>;
  tools: Record<string, AnalysisBucket>;
  toolIdToName: Record<string, string>;
  seenUuids: Set<string>;
  cutoffMs: number;
  prompts: { cwd: string; text: string; observedAtEpochMs: number }[];
  // Estimated thinking vs. total assistant-output tokens, per session and per
  // local day ("YYYY-MM-DD") — feeds the thinking-share column / Today line.
  thinkingBySession: Record<string, ThinkingShare>;
  thinkingByDay: Record<string, ThinkingShare>;
  // Skill / slash-command invocations (capped) + tool_use_id → skillUses index
  // so the matching tool result's size can be attributed to the skill.
  skillUses: SkillUse[];
  // Per-skill count of matching tool-result blocks. Per-file incremental
  // contributions retain this alongside every local skill candidate so the
  // global 5,000-use cap can be applied before skill-preamble overhead is
  // materialized, exactly like the one-accumulator full loader.
  skillPreambleCounts: number[];
  skillByToolId: Record<string, number>;
  frameworkOverhead: Partial<Record<FrameworkOverheadKind, { tokens: number; count: number }>>;
  observedInputEstimatedTokens: number;
  userAuthoredEstimatedTokens: number;
  toolResultEstimatedTokens: number;
  /** Present only for per-file incremental contributions. The legacy full
   * loader does not pay this retention cost. */
  structuralEvents?: AnalysisStructuralEvent[];
}

// cutoffMs: ignore log lines older than this (0 = no cutoff).
export function newAnalysisAcc(cutoffMs: number, captureStructuralEvents = false): AnalysisAcc {
  return {
    cat: {},
    tools: {},
    toolIdToName: {},
    seenUuids: new Set<string>(),
    cutoffMs,
    prompts: [],
    thinkingBySession: {},
    thinkingByDay: {},
    skillUses: [],
    skillPreambleCounts: [],
    skillByToolId: {},
    frameworkOverhead: {},
    observedInputEstimatedTokens: 0,
    userAuthoredEstimatedTokens: 0,
    toolResultEstimatedTokens: 0,
    ...(captureStructuralEvents ? { structuralEvents: [] } : {}),
  };
}

/**
 * Exact rolling content-analysis cutoff shared by the full loader and the
 * incremental index. Keep millisecond precision: rounding could retain expired
 * content, prompt samples and calibration contributions. The full loader also
 * reuses this single captured cutoff for analysis and calibration, so a clock
 * advance during parsing cannot give them different windows.
 */
export function analysisWindowCutoffMs(nowMs: number, windowDays: number): number {
  return nowMs - windowDays * 24 * 60 * 60 * 1000;
}

const MAX_SKILL_USES = 5000;

// Session-management slash commands: invoking them says nothing about what
// the usage was for, but the at-or-after attribution rule would credit them
// with everything that follows. Real skills (from the Skill tool) and
// substantive commands like /code-review are never filtered.
const TRIVIAL_COMMANDS = new Set([
  '/model', '/clear', '/compact', '/help', '/config', '/status', '/cost',
  '/doctor', '/login', '/logout', '/exit', '/resume', '/usage',
  '/usage-credits', '/extra-usage', '/context', '/memory', '/goal',
  '/todos', '/release-notes', '/fast', '/effort', '/permissions', '/hooks',
  '/mcp', '/agents', '/export', '/rewind', '/init', '/add-dir', '/ide',
]);

// "YYYY-MM-DD" key for a log line's timestamp, in the user's configured
// timezone (empty = system zone), so day/month bucketing is consistent
// (see dateKeys.ts). '' when unparsable.
function localDayKey(timestamp: unknown): string {
  if (typeof timestamp !== 'string') {
    return '';
  }
  return dayKeyInZone(new Date(timestamp), getTimezone());
}

// Collect an actual user prompt (capped + truncated) for the AI-advice feature.
function collectPrompt(
  acc: AnalysisAcc,
  cwd: string,
  text: string,
  observedAtEpochMs: number,
): void {
  const trimmed = text.trim();
  if (trimmed.length < 4) {
    return;
  }
  // The caller has already applied classifyPromptTextOrigin. Do not repeat a
  // looser tag heuristic here: unknown custom elements may be user-authored
  // Web Component examples and must remain eligible for explicit opt-in.
  acc.prompts.push({
    cwd,
    text: detachedPromptPrefix(trimmed, 2500),
    observedAtEpochMs: Number.isFinite(observedAtEpochMs) ? observedAtEpochMs : 0,
  });
  if (acc.prompts.length > 600) {
    acc.prompts.shift();
  }
}

// Detect a slash-command echo (<command-name>/foo</command-name>…) and record
// it as a skill use; the echo block's size approximates the injected prompt.
function collectCommandUse(acc: AnalysisAcc, text: string, sessionId: string, timestamp: unknown): void {
  if (acc.skillUses.length >= MAX_SKILL_USES || !text.startsWith('<command-name>')) {
    return;
  }
  const m = text.match(/^<command-name>([^<]{1,80})<\/command-name>/);
  if (!m) {
    return;
  }
  const name = detachedPromptPrefix(m[1].trim(), 80);
  if (TRIVIAL_COMMANDS.has(name.toLowerCase())) {
    return;
  }
  const ts = typeof timestamp === 'string' ? Date.parse(timestamp) : NaN;
  const use: SkillUse = {
    name,
    sessionId,
    day: localDayKey(timestamp),
    ts: isNaN(ts) ? 0 : ts,
    estTokens: estimateTokens(text),
  };
  acc.skillUses.push(use);
  acc.skillPreambleCounts.push(0);
  acc.structuralEvents?.push({ kind: 'command', skillUse: { ...use } });
}

// Rough token estimate from text length (CJK characters are denser than ASCII).
function estimateTokens(text: string): number {
  const len = text.length;
  if (len === 0) {
    return 0;
  }
  if (len > 200000) {
    return Math.round(len / 4);
  }
  let cjk = 0;
  for (let i = 0; i < len; i++) {
    const code = text.charCodeAt(i);
    if (code >= 0x3000 && code <= 0x9fff) {
      cjk++;
    }
  }
  return Math.round(cjk / 1.5 + (len - cjk) / 4);
}

// Flatten a content value (string, or array of blocks) to plain text.
function blockText(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    let text = '';
    for (const block of content) {
      if (typeof block === 'string') {
        text += block;
      } else if (block && typeof block === 'object' && typeof (block as { text?: unknown }).text === 'string') {
        text += (block as { text: string }).text;
      }
    }
    return text;
  }
  return '';
}

function addToBucket(
  map: Record<string, AnalysisBucket>,
  key: string,
  text: string,
  precomputedTokens?: number,
): void {
  if (!text) {
    return;
  }
  if (!ownRecordValue(map, key)) {
    setRecordValue(map, key, { tokens: 0, chars: 0, count: 0 });
  }
  map[key].tokens += precomputedTokens ?? estimateTokens(text);
  map[key].chars += text.length;
  map[key].count += 1;
}

function addFrameworkOverhead(
  acc: AnalysisAcc,
  kind: FrameworkOverheadKind,
  tokens: number,
): void {
  if (!Number.isFinite(tokens) || tokens < 0) {
    return;
  }
  const current = acc.frameworkOverhead[kind] || { tokens: 0, count: 0 };
  current.tokens += tokens;
  current.count += 1;
  acc.frameworkOverhead[kind] = current;
}

function trackPromptTextOrigin(
  parsed: any,
  acc: AnalysisAcc,
  text: string,
  isSubagentFile: boolean,
): { origin: 'user-authored' | FrameworkOverheadKind; tokens: number } {
  const origin = classifyPromptTextOrigin({
    text,
    isMeta: parsed.isMeta === true,
    isSidechain: parsed.isSidechain === true,
    isSubagentFile,
  });
  const tokens = estimateTokens(text);
  acc.observedInputEstimatedTokens += tokens;
  if (origin === 'user-authored') {
    acc.userAuthoredEstimatedTokens += tokens;
  } else {
    addFrameworkOverhead(acc, origin, tokens);
  }
  return { origin, tokens };
}

// Accumulate one raw log line into the content analysis.
// isSubagentFile: lines from sub-agent / workflow logs still count toward the
// token-consumption buckets, but their "user" lines are agent-framework task
// dispatches — never harvest them as prompt samples for the AI-advice feature.
// sessionId: parent session of the source file (for the thinking-share maps).
export function analyzeLine(parsed: any, acc: AnalysisAcc, isSubagentFile = false, sessionId = ''): void {
  if (!parsed || typeof parsed !== 'object') {
    return;
  }
  // Scope the analysis to a recent window so it reflects current habits.
  if (acc.cutoffMs > 0) {
    const ts = typeof parsed.timestamp === 'string' ? Date.parse(parsed.timestamp) : NaN;
    if (!isNaN(ts) && ts < acc.cutoffMs) {
      return;
    }
  }
  const uuid = typeof parsed.uuid === 'string' ? parsed.uuid : null;
  if (uuid) {
    if (acc.seenUuids.has(uuid)) {
      return;
    }
    acc.seenUuids.add(uuid);
  }

  const message = parsed.message;
  if (!message || typeof message !== 'object') {
    return;
  }
  const role = message.role || parsed.type;
  const content = message.content;
  const cwd = typeof parsed.cwd === 'string' ? parsed.cwd : '';

  if (role === 'assistant') {
    // Thinking share: estimated thinking tokens vs. all assistant output
    // (text + thinking + tool-call JSON), per session and per local day.
    const trackThinking = (thinkingTokens: number, totalTokens: number, hidden = false): void => {
      if (totalTokens <= 0) {
        return;
      }
      const add = (map: Record<string, ThinkingShare>, key: string): void => {
        if (!key) {
          return;
        }
        if (!ownRecordValue(map, key)) {
          setRecordValue(map, key, { thinking: 0, assistantTotal: 0 });
        }
        map[key].thinking += thinkingTokens;
        map[key].assistantTotal += totalTokens;
        if (hidden) {
          map[key].hiddenThinking = true;
        }
      };
      add(acc.thinkingBySession, sessionId);
      add(acc.thinkingByDay, localDayKey(parsed.timestamp));
    };
    if (Array.isArray(content)) {
      let thinkingTokens = 0;
      let totalTokens = 0;
      let hiddenThinking = false;
      for (const block of content) {
        if (!block || typeof block !== 'object') {
          continue;
        }
        if (block.type === 'text' && typeof block.text === 'string') {
          const est = estimateTokens(block.text);
          addToBucket(acc.cat, 'assistantText', block.text, est);
          totalTokens += est;
        } else if (block.type === 'thinking' && typeof block.thinking === 'string') {
          const est = estimateTokens(block.thinking);
          addToBucket(acc.cat, 'assistantThinking', block.thinking, est);
          thinkingTokens += est;
          totalTokens += est;
          // Thinking happened but the raw text isn't exposed (Fable 5 / Opus 4.8
          // omit it, leaving "" + an encrypted signature). Flag it so the UI can
          // say "hidden" instead of an untrue 0%.
          if (est === 0 && typeof (block as { signature?: unknown }).signature === 'string') {
            hiddenThinking = true;
          }
        } else if (block.type === 'tool_use') {
          let structuralSkillUse: SkillUse | undefined;
          if (typeof block.id === 'string' && typeof block.name === 'string') {
            setRecordValue(acc.toolIdToName, block.id, block.name);
            // Skill invocations: remember the tool_use_id so the matching
            // tool result's size can be attributed to the skill.
            const skillName = (block.input as { skill?: unknown } | undefined)?.skill;
            if (block.name === 'Skill' && typeof skillName === 'string' && acc.skillUses.length < MAX_SKILL_USES) {
              setRecordValue(acc.skillByToolId, block.id, acc.skillUses.length);
              const skillTs = typeof parsed.timestamp === 'string' ? Date.parse(parsed.timestamp) : NaN;
              structuralSkillUse = {
                name: skillName,
                sessionId,
                day: localDayKey(parsed.timestamp),
                ts: isNaN(skillTs) ? 0 : skillTs,
                estTokens: 0,
              };
              acc.skillUses.push(structuralSkillUse);
              acc.skillPreambleCounts.push(0);
            }
            acc.structuralEvents?.push({
              kind: 'tool-use',
              toolId: block.id,
              toolName: block.name,
              ...(structuralSkillUse ? { skillUse: { ...structuralSkillUse } } : {}),
            });
          }
          const inputJson = JSON.stringify(block.input || {});
          const est = estimateTokens(inputJson);
          addToBucket(acc.cat, 'toolCalls', inputJson, est);
          totalTokens += est;
        }
      }
      trackThinking(thinkingTokens, totalTokens, hiddenThinking);
    } else if (typeof content === 'string') {
      const est = estimateTokens(content);
      addToBucket(acc.cat, 'assistantText', content, est);
      trackThinking(0, est);
    }
  } else if (role === 'user') {
    // Prompt samples must be genuine top-level user messages: nothing from
    // sub-agent logs, meta lines (command echoes) or sidechain dispatches.
    const allowPromptSample = !isSubagentFile && !parsed.isMeta && !parsed.isSidechain;
    if (typeof content === 'string') {
      const { origin, tokens } = trackPromptTextOrigin(parsed, acc, content, isSubagentFile);
      // Keep the legacy content-category shape stable for the current UI and
      // calibration path. The separate numeric overlay above is the only
      // source for framework-vs-user advice evidence.
      addToBucket(acc.cat, 'userPrompts', content, tokens);
      collectCommandUse(acc, content, sessionId, parsed.timestamp);
      if (allowPromptSample && origin === 'user-authored') {
        collectPrompt(acc, cwd, content, Date.parse(parsed.timestamp));
      }
    } else if (Array.isArray(content)) {
      for (const block of content) {
        if (!block || typeof block !== 'object') {
          continue;
        }
        if (block.type === 'tool_result') {
          const text = blockText(block.content);
          const toolResultTokens = estimateTokens(text);
          acc.structuralEvents?.push({
            kind: 'tool-result',
            toolId: String(block.tool_use_id),
            tokens: toolResultTokens,
            chars: text.length,
            count: text ? 1 : 0,
          });
          acc.toolResultEstimatedTokens += toolResultTokens;
          acc.observedInputEstimatedTokens += toolResultTokens + 8;
          addToBucket(acc.cat, 'toolResults', text, toolResultTokens);
          addToBucket(acc.tools, ownRecordValue(acc.toolIdToName, block.tool_use_id) || 'unknown', text, toolResultTokens);
          // Count only a fixed structural envelope proxy here; the tool-result
          // body remains in its ordinary consumption bucket and is never
          // mistaken for user-authored prose.
          addFrameworkOverhead(acc, 'tool-result-envelope', 8);
          // The injected skill prompt comes back as the Skill tool's result —
          // its size is the best available estimate of the skill's footprint.
          const skillIdx = ownRecordValue(acc.skillByToolId, block.tool_use_id);
          if (skillIdx !== undefined && acc.skillUses[skillIdx]) {
            acc.skillUses[skillIdx].estTokens += toolResultTokens;
            acc.skillPreambleCounts[skillIdx] = (acc.skillPreambleCounts[skillIdx] ?? 0) + 1;
            addFrameworkOverhead(acc, 'skill-preamble', toolResultTokens);
          }
        } else if (block.type === 'text' && typeof block.text === 'string') {
          const { origin, tokens } = trackPromptTextOrigin(parsed, acc, block.text, isSubagentFile);
          addToBucket(acc.cat, 'userPrompts', block.text, tokens);
          collectCommandUse(acc, block.text, sessionId, parsed.timestamp);
          if (allowPromptSample && origin === 'user-authored') {
            collectPrompt(acc, cwd, block.text, Date.parse(parsed.timestamp));
          }
        }
      }
    }
  }
}

export function finalizeAnalysis(acc: AnalysisAcc): ContentAnalysis {
  const toSlices = (map: Record<string, AnalysisBucket>): ContentSlice[] =>
    Object.keys(map)
      .map((key) => ({ key, estimatedTokens: map[key].tokens, charCount: map[key].chars, count: map[key].count }))
      .sort((a, b) => b.estimatedTokens - a.estimatedTokens);

  const categories = toSlices(acc.cat);
  const frameworkComponents = (Object.entries(acc.frameworkOverhead) as Array<
    [FrameworkOverheadKind, { tokens: number; count: number }]
  >)
    .map(([kind, value]) => ({ kind, estimatedTokens: value.tokens, count: value.count }))
    .sort((a, b) => a.kind.localeCompare(b.kind));
  return {
    categories,
    toolResultBreakdown: toSlices(acc.tools),
    totalEstimatedTokens: categories.reduce((sum, c) => sum + c.estimatedTokens, 0),
    recentPrompts: acc.prompts.slice(-300),
    frameworkOverhead: {
      frameworkEstimatedTokens: frameworkComponents.reduce(
        (sum, component) => sum + component.estimatedTokens,
        0,
      ),
      observedInputEstimatedTokens: acc.observedInputEstimatedTokens,
      userAuthoredEstimatedTokens: acc.userAuthoredEstimatedTokens,
      toolResultEstimatedTokens: acc.toolResultEstimatedTokens,
      classifiedEvents: frameworkComponents.reduce((sum, component) => sum + component.count, 0),
      components: frameworkComponents,
    },
    thinkingBySession: acc.thinkingBySession,
    thinkingByDay: acc.thinkingByDay,
    skillUses: acc.skillUses,
  };
}

/** Merge one already-parsed file's content-analysis contribution. The maps
 * used only while parsing a stream (toolIdToName / skillByToolId) deliberately
 * stay file-local; the user-visible buckets, prompts, thinking and skill uses
 * are additive and retain the same global caps as the legacy full scan. */
export function mergeAnalysisAcc(target: AnalysisAcc, source: AnalysisAcc): void {
  const mergeBuckets = (
    into: Record<string, AnalysisBucket>,
    from: Record<string, AnalysisBucket>,
  ): void => {
    for (const [key, value] of Object.entries(from)) {
      const bucket = ownRecordValue(into, key) ?? { tokens: 0, chars: 0, count: 0 };
      bucket.tokens += value.tokens;
      bucket.chars += value.chars;
      bucket.count += value.count;
      setRecordValue(into, key, bucket);
    }
  };
  mergeBuckets(target.cat, source.cat);
  mergeBuckets(target.tools, source.tools);
  for (const uuid of source.seenUuids) target.seenUuids.add(uuid);
  for (const prompt of source.prompts) {
    target.prompts.push(prompt);
    if (target.prompts.length > 600) target.prompts.shift();
  }
  const mergeThinking = (
    into: Record<string, ThinkingShare>,
    from: Record<string, ThinkingShare>,
  ): void => {
    for (const [key, value] of Object.entries(from)) {
      const current = ownRecordValue(into, key) ?? { thinking: 0, assistantTotal: 0 };
      current.thinking += value.thinking;
      current.assistantTotal += value.assistantTotal;
      if (value.hiddenThinking) current.hiddenThinking = true;
      setRecordValue(into, key, current);
    }
  };
  mergeThinking(target.thinkingBySession, source.thinkingBySession);
  mergeThinking(target.thinkingByDay, source.thinkingByDay);
  for (const [index, use] of source.skillUses.entries()) {
    if (target.skillUses.length >= MAX_SKILL_USES) break;
    target.skillUses.push({ ...use });
    const preambleCount = source.skillPreambleCounts[index] ?? 0;
    target.skillPreambleCounts.push(preambleCount);
    if (preambleCount > 0) {
      const current = target.frameworkOverhead['skill-preamble'] ?? { tokens: 0, count: 0 };
      current.tokens += use.estTokens;
      current.count += preambleCount;
      target.frameworkOverhead['skill-preamble'] = current;
    }
  }
  for (const [kind, value] of Object.entries(source.frameworkOverhead) as Array<
    [FrameworkOverheadKind, { tokens: number; count: number }]
  >) {
    // Skill preambles follow the same global cap as their Skill invocation.
    // They were accumulated locally while parsing so matching tool results can
    // still be associated, then are reconstructed above only for retained uses.
    if (kind === 'skill-preamble') continue;
    const current = target.frameworkOverhead[kind] ?? { tokens: 0, count: 0 };
    current.tokens += value.tokens;
    current.count += value.count;
    target.frameworkOverhead[kind] = current;
  }
  target.observedInputEstimatedTokens += source.observedInputEstimatedTokens;
  target.userAuthoredEstimatedTokens += source.userAuthoredEstimatedTokens;
  target.toolResultEstimatedTokens += source.toolResultEstimatedTokens;
}

export function finalizeAnalysisWithCalibration(
  acc: AnalysisAcc,
  records: readonly ClaudeUsageRecord[],
  cutoffMs: number,
): ContentAnalysis {
  const contentAnalysis = finalizeAnalysis(acc);
  let realOutputTokens = 0;
  let realInputSideTokens = 0;
  for (const record of records) {
    if (record._isUserPrompt) continue;
    const timestamp = Date.parse(record.timestamp);
    if (isNaN(timestamp) || timestamp < cutoffMs) continue;
    const usage = record.message.usage;
    realOutputTokens += usage.output_tokens || 0;
    realInputSideTokens += (usage.input_tokens || 0) +
      (usage.cache_creation_input_tokens || 0);
  }
  if (realOutputTokens > 0 || realInputSideTokens > 0) {
    contentAnalysis.calibration = { realOutputTokens, realInputSideTokens };
  }
  return contentAnalysis;
}

export class ClaudeDataLoader {
  static getClaudePaths(): string[] {
    const paths: string[] = [];
    const normalizedPaths = new Set<string>();

    // Check environment variable first (supports comma-separated paths)
    const envPaths = (process.env[CLAUDE_CONFIG_DIR_ENV] ?? '').trim();
    if (envPaths !== '') {
      const envPathList = envPaths
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p !== '');
      for (const envPath of envPathList) {
        const normalizedPath = path.resolve(envPath);
        if (fs.existsSync(normalizedPath) && fs.statSync(normalizedPath).isDirectory()) {
          const projectsPath = path.join(normalizedPath, CLAUDE_PROJECTS_DIR_NAME);
          if (fs.existsSync(projectsPath) && fs.statSync(projectsPath).isDirectory()) {
            if (!normalizedPaths.has(normalizedPath)) {
              normalizedPaths.add(normalizedPath);
              paths.push(normalizedPath);
            }
          }
        }
      }
    }

    // Add default paths if they exist
    const defaultPaths = [DEFAULT_CLAUDE_CONFIG_PATH, path.join(USER_HOME_DIR, DEFAULT_CLAUDE_CODE_PATH)];

    for (const defaultPath of defaultPaths) {
      const normalizedPath = path.resolve(defaultPath);
      if (fs.existsSync(normalizedPath) && fs.statSync(normalizedPath).isDirectory()) {
        const projectsPath = path.join(normalizedPath, CLAUDE_PROJECTS_DIR_NAME);
        if (fs.existsSync(projectsPath) && fs.statSync(projectsPath).isDirectory()) {
          if (!normalizedPaths.has(normalizedPath)) {
            normalizedPaths.add(normalizedPath);
            paths.push(normalizedPath);
          }
        }
      }
    }

    return paths;
  }

  static async findClaudeDataDirectory(customPath?: string): Promise<string | null> {
    if (customPath) {
      const projectsPath = path.join(customPath, CLAUDE_PROJECTS_DIR_NAME);
      if (fs.existsSync(projectsPath) && fs.statSync(projectsPath).isDirectory()) {
        return customPath;
      }
      return null;
    }

    const claudePaths = this.getClaudePaths();
    return claudePaths.length > 0 ? claudePaths[0] : null;
  }

  /** Locate the .jsonl log file(s) and sub-agent dir for a session id. */
  static async findSessionFiles(sessionId: string, dataDirectory?: string | null): Promise<string[]> {
    if (!sessionId || /[\\/]/.test(sessionId) || sessionId === 'unknown') { return []; }
    const roots = new Set<string>(this.getClaudePaths());
    if (dataDirectory) { roots.add(dataDirectory); }
    const fileName = sessionId + '.jsonl';
    const matches: string[] = [];
    const walk = async (dir: string): Promise<void> => {
      let entries;
      try {
        entries = await fs.promises.readdir(dir, { withFileTypes: true });
      } catch {
        return;
      }
      for (const e of entries) {
        const full = path.join(dir, e.name);
        if (e.isDirectory()) {
          if (e.name === sessionId) {
            matches.push(full); // session's sub-agent container — remove whole
          } else {
            await walk(full);
          }
        } else if (e.isFile() && e.name === fileName) {
          matches.push(full);
        }
      }
    };
    for (const root of roots) {
      const projectsDir = path.join(root, CLAUDE_PROJECTS_DIR_NAME);
      if (fs.existsSync(projectsDir)) {
        await walk(projectsDir);
      }
    }
    return matches;
  }

  static async loadUsageRecords(
    dataDirectory?: string,
    options?: {
      analyzeContent?: boolean;
      windowDays?: number;
      log?: (line: string) => void;
      manifest?: UsageManifest;
    }
  ): Promise<{
    records: ClaudeUsageRecord[];
    contentAnalysis: ContentAnalysis | null;
    diagnostics: LoadUsageDiagnostics;
  }> {
    const analyzeContent = options?.analyzeContent !== false; // default true
    // How many days back the content analysis (and its prompt sample) looks.
    // Configurable via advice.promptWindowDays; defaults to 30.
    const windowDays = Math.min(365, Math.max(1, Math.round(options?.windowDays ?? 30)));
    const analysisCutoffMs = analysisWindowCutoffMs(Date.now(), windowDays);
    const log = options?.log;
    const readParseStarted = performance.now();
    let filesDiscovered = 0;
    let filesFailed = 0;
    let bytesRead = 0;
    let linesParsed = 0;
    const diagnostics = (): LoadUsageDiagnostics => ({
      filesDiscovered,
      filesFailed,
      bytesRead,
      linesParsed,
      readParseMs: performance.now() - readParseStarted,
    });
    try {
      const claudePaths = dataDirectory ? [dataDirectory] : this.getClaudePaths();
      const manifest = options?.manifest ?? await scanUsageManifest(claudePaths);
      filesDiscovered = manifest.entries.size;
      const sorted = await sortUsageFilesByEarliestTimestamp([...manifest.entries.values()]);
      bytesRead += sorted.bytesRead;
      const sortedFiles = sorted.files;
      // Usage identities are resolved after every file has been read. Claude
      // normally writes both messageId and requestId, but some transcript rows
      // omit requestId. Waiting until the full load is known lets a missing ID
      // join the sole request for that message without merging genuinely
      // distinct requests that happen to reuse a messageId.
      const usageRecordIndexes: number[] = [];
      const requestIdsByMessage = new Map<string, Set<string>>();
      let records: ClaudeUsageRecord[] = [];
      // sessionId → conversation title. Current Claude Code writes
      // `custom-title` (user-set) and `ai-title` (auto) lines; older versions
      // wrote `summary`. A custom title always wins over an AI one.
      const aiTitleBySession: Record<string, string> = Object.create(null);
      const customTitleBySession: Record<string, string> = Object.create(null);
      const fileCostStatesBySession = new Map<string, ClaudeSessionCostState[]>();
      const compactStatsBySession = new Map<string, { count: number; droppedTokens: number }>();
      // Content analysis (last `windowDays` days, default 30) is optional —
      // skipped when the user disables it via claudeCodeUsage.enableContentAnalysis.
      const analysis = analyzeContent ? newAnalysisAcc(analysisCutoffMs) : null;
      // Per-refresh caches for sub-agent attribution lookups: agent type from
      // agent-*.meta.json (keyed by meta path) and workflow display name from
      // the session's workflows/scripts dir (keyed by workflow id).
      const agentTypeCache = new Map<string, string>();
      const workflowNameCache = new Map<string, string>();
      let fileIndex = 0;
      // Diagnostic counters so the "Show Diagnostic Logs" command can explain
      // how many records were seen / rejected / deduped without speculation.
      const stats = {
        files: sortedFiles.length,
        linesScanned: 0,
        parseErrors: 0,
        rejected: {} as Record<string, number>,
        replacedByDedup: 0,
        skippedByDedup: 0,
        kept: 0,
        userPrompts: 0,
        // model name → { count, totalTokens }. totalTokens lets us tell whether
        // records exist but are all zeros (proxy-placeholder only).
        // Diagnostic detail is optional and bounded, independently of the
        // number/length of labels in source logs. Never retain arbitrary paths
        // or prototype properties as model names for the output channel.
        models: new Map<string, { count: number; tokens: number }>(),
        otherModels: { count: 0, tokens: 0 },
      };

      for (const file of sortedFiles) {
        try {
          const content = await readFile(file, 'utf-8');
          bytesRead += Buffer.byteLength(content, 'utf8');
          const lines = content
            .trim()
            .split('\n')
            .filter((line) => line.trim() !== '');

          // Each .jsonl file is one Claude Code conversation/session.
          const sessionInfo = this.parseSessionInfo(file);
          // Sub-agent / workflow logs: count their usage, but never harvest
          // user prompts from them (their "user" lines are agent-framework
          // task dispatches, not something the user typed).
          const isSubagentFile = /[\\/]subagents[\\/]/.test(file);
          // Sub-agent attribution, derived from the file path — NOT from cwd:
          // worktree-isolated agents have a cwd pointing at a temporary git
          // worktree (see docs/V2.1-WORKFLOW-SPEC.md §2.2).
          let agentInfo: {
            agentId: string;
            agentType: string;
            workflowId?: string;
            workflowName?: string;
            task?: string;
          } | null = null;
          if (isSubagentFile) {
            const agentId = path.basename(file, '.jsonl');
            const agentType = await this.readAgentType(file, agentTypeCache);
            const wfMatch = file.match(/[\\/]subagents[\\/]workflows[\\/](wf_[^\\/]+)[\\/]/);
            if (wfMatch) {
              const workflowId = wfMatch[1];
              const workflowName = await this.resolveWorkflowName(file, workflowId, workflowNameCache);
              agentInfo = { agentId, agentType, workflowId, workflowName };
            } else {
              agentInfo = { agentId, agentType };
            }
          }

          // Per-session (per-file) map of prompt digest → last-counted epoch ms,
          // to drop API-error retry re-logs of the same prompt from the Messages
          // count (see promptDedup.ts).
          const recentPrompts = new Map<string, number>();
          let latestFileCostState: ClaudeSessionCostState | null = null;
          let pendingAfterCompact = false;
          for (const line of lines) {
            linesParsed += 1;
            stats.linesScanned += 1;
            try {
              const parsed = JSON.parse(line) as unknown;

              // Feed every line into the content analysis (not only usage records).
              if (analysis) {
                analyzeLine(parsed, analysis, isSubagentFile, sessionInfo.sessionId);
              }

              // Conversation title lines. Keep the last seen of each kind —
              // titles get refreshed as the chat evolves.
              const lineAny = parsed as Record<string, unknown>;
              if (lineAny.type === 'ai-title' && typeof lineAny.aiTitle === 'string') {
                aiTitleBySession[sessionInfo.sessionId] = lineAny.aiTitle;
              } else if (lineAny.type === 'custom-title' && typeof lineAny.customTitle === 'string') {
                customTitleBySession[sessionInfo.sessionId] = lineAny.customTitle;
              } else if (lineAny.type === 'summary' && typeof lineAny.summary === 'string') {
                // Legacy location (older Claude Code versions).
                aiTitleBySession[sessionInfo.sessionId] = lineAny.summary;
              }

              const costState = parseClaudeCostState(lineAny);
              if (costState) {
                latestFileCostState = costState;
              }
              const compactEvent = parseClaudeCompactBoundary(lineAny);
              if (compactEvent) {
                pendingAfterCompact = true;
                const prev = compactStatsBySession.get(sessionInfo.sessionId) ?? { count: 0, droppedTokens: 0 };
                prev.count += 1;
                prev.droppedTokens += compactEvent.droppedTokens ?? 0;
                compactStatsBySession.set(sessionInfo.sessionId, prev);
              }

              // A sub-agent log's first user message is the task that was
              // dispatched to the agent — capture it (truncated) as the
              // agent's display label for the Workflows drill-down.
              if (agentInfo && agentInfo.task === undefined) {
                const role =
                  (lineAny.message as { role?: unknown } | undefined)?.role ?? lineAny.type;
                if (role === 'user') {
                  const content = (lineAny.message as { content?: unknown } | undefined)?.content;
                  const text =
                    typeof content === 'string'
                      ? content
                      : Array.isArray(content)
                        ? content
                            .filter(
                              (b: { type?: unknown; text?: unknown }) =>
                                b?.type === 'text' && typeof b.text === 'string'
                            )
                            .map((b: { text: string }) => b.text)
                            .join(' ')
                        : '';
                  const trimmed = text.replace(/\s+/g, ' ').trim();
                  if (trimmed.length > 0) {
                    agentInfo.task = detachedPromptPrefix(trimmed, 200);
                  }
                }
              }

              // Genuine user prompts become synthetic zero-usage records so
              // "Messages" counts what the user actually typed (not API
              // calls). Excludes meta lines (command output), sidechain
              // dispatches and anything inside sub-agent logs.
              if (
                !isSubagentFile &&
                (lineAny.type === 'user' || (lineAny.message as { role?: unknown } | undefined)?.role === 'user') &&
                !lineAny.isMeta &&
                !lineAny.isSidechain &&
                typeof lineAny.timestamp === 'string'
              ) {
                const content = (lineAny.message as { content?: unknown } | undefined)?.content;
                const text =
                  typeof content === 'string'
                    ? content
                    : Array.isArray(content)
                      ? content
                          .filter((b: { type?: unknown; text?: unknown }) => b?.type === 'text' && typeof b.text === 'string')
                          .map((b: { text: string }) => b.text)
                          .join('')
                      : '';
                if (text.trim().length > 0 && !this.isSyntheticUserText(text)) {
                  // Skip API-error retry re-logs: the same prompt re-appearing
                  // within a short window is one message, not several.
                  if (isRetryDuplicatePrompt(text.trim(), Date.parse(lineAny.timestamp), recentPrompts)) {
                    continue;
                  }
                  const prompt: ClaudeUsageRecord = {
                    timestamp: lineAny.timestamp,
                    message: { usage: { input_tokens: 0, output_tokens: 0 } },
                    _isUserPrompt: true,
                    // Kept generous so the "costliest messages" panel can show
                    // the whole triggering prompt (scrollable); giant pastes are
                    // capped so a few huge prompts can't bloat memory.
                    _promptText: detachedPromptPrefix(text.trim(), 4000),
                    _sessionId: sessionInfo.sessionId,
                    _projectDirEncoded: sessionInfo.projectPath,
                  };
                  tagClaudeSessionEvidence(prompt, file);
                  const pcwd = lineAny.cwd;
                  if (typeof pcwd === 'string' && pcwd.trim() !== '') {
                    prompt._projectPath = pcwd;
                    prompt._projectName = this.lastPathSegment(pcwd);
                  } else {
                    prompt._projectPath = sessionInfo.projectPath;
                    prompt._projectName = sessionInfo.projectName;
                  }
                  const pBranch = lineAny.gitBranch;
                  prompt._gitBranch = typeof pBranch === 'string' && pBranch.trim() !== '' ? pBranch : undefined;
                  records.push(prompt);
                  stats.userPrompts += 1;
                  continue;
                }
              }

              if (!validateUsageRecord(parsed)) {
                const reason = validationDropReason(parsed);
                stats.rejected[reason] = (stats.rejected[reason] || 0) + 1;
                continue;
              }

              const data = parsed;

              // Tag the record with the session/project it came from.
              // Prefer the real working directory (`cwd`) recorded in the log line
              // over the lossy, dash-encoded folder name when it is available.
              const record = compactUsageRecord(data as ClaudeUsageRecord);
              if (pendingAfterCompact) {
                record._afterCompact = true;
                pendingAfterCompact = false;
              }
              record._sessionId = sessionInfo.sessionId;
              tagClaudeSessionEvidence(record, file);
              record._projectDirEncoded = sessionInfo.projectPath;
              const cwd = (parsed as { cwd?: unknown }).cwd;
              if (typeof cwd === 'string' && cwd.trim() !== '') {
                record._projectPath = cwd;
                record._projectName = this.lastPathSegment(cwd);
              } else {
                record._projectPath = sessionInfo.projectPath;
                record._projectName = sessionInfo.projectName;
              }
              const gitBranch = (parsed as { gitBranch?: unknown }).gitBranch;
              record._gitBranch = typeof gitBranch === 'string' && gitBranch.trim() !== '' ? gitBranch : undefined;
              // Authoritative skill/plugin attribution: Claude Code ≥2.1 stamps
              // these on the assistant usage line itself (far better than the
              // <command-name> heuristic). See ARCHITECTURE "Log-format facts".
              const attrSkill = (parsed as { attributionSkill?: unknown }).attributionSkill;
              const attrPlugin = (parsed as { attributionPlugin?: unknown }).attributionPlugin;
              record._skill = typeof attrSkill === 'string' && attrSkill.trim() !== '' ? attrSkill : undefined;
              record._plugin = typeof attrPlugin === 'string' && attrPlugin.trim() !== '' ? attrPlugin : undefined;
              if (agentInfo) {
                record._agentId = agentInfo.agentId;
                record._agentType = agentInfo.agentType;
                record._workflowId = agentInfo.workflowId;
                record._workflowName = agentInfo.workflowName;
                record._agentTask = agentInfo.task;
              }

              records.push(record);
              usageRecordIndexes.push(records.length - 1);
              const messageId = record.message?.id;
              const requestId = record.requestId;
              if (messageId && requestId) {
                const messageKey = String(messageId);
                let requestIds = requestIdsByMessage.get(messageKey);
                if (!requestIds) {
                  requestIds = new Set<string>();
                  requestIdsByMessage.set(messageKey, requestIds);
                }
                requestIds.add(String(requestId));
              }
            } catch {
              stats.parseErrors += 1;
              // Count once in the anonymous load summary. Error objects and
              // raw lines can expose source data; per-line console RPCs can
              // also exhaust workbench/native resources on corrupt history.
            }
          }
          if (latestFileCostState) {
            const list = fileCostStatesBySession.get(sessionInfo.sessionId) ?? [];
            list.push(latestFileCostState);
            fileCostStatesBySession.set(sessionInfo.sessionId, list);
          }
        } catch {
          filesFailed += 1;
        }

        // Yield to the event loop every so often so a large history does not
        // block the extension host (keeps VS Code and Claude Code responsive).
        if (++fileIndex % 25 === 0) {
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }

      // One Claude response can appear as separate thinking and text rows,
      // monotonic partial/final snapshots, or a cross-file transcript clone.
      // Keep the largest complete token vector for each resolved response
      // identity. This is the established issue #18 behavior; the post-pass
      // only makes requestId omission within one message order-independent.
      const processedHashes = new Map<string, number>();
      const removedUsageIndexes = new Set<number>();
      for (const recordIndex of usageRecordIndexes) {
        const record = records[recordIndex];
        const uniqueHash = this.createUniqueHash(record, requestIdsByMessage);
        if (!uniqueHash) {
          continue;
        }
        const existingIndex = processedHashes.get(uniqueHash);
        if (existingIndex === undefined) {
          processedHashes.set(uniqueHash, recordIndex);
          continue;
        }
        if (this.tokenSum(record) > this.tokenSum(records[existingIndex])) {
          records[existingIndex] = record;
          stats.replacedByDedup += 1;
        } else {
          stats.skippedByDedup += 1;
        }
        removedUsageIndexes.add(recordIndex);
      }
      if (removedUsageIndexes.size > 0) {
        records = records.filter((_record, index) => !removedUsageIndexes.has(index));
      }
      stats.kept = usageRecordIndexes.length - removedUsageIndexes.size;
      for (const record of records) {
        if (record._isUserPrompt) {
          continue;
        }
        if (log) {
          const model = record.message?.model;
          const modelName = typeof model === 'string' && model.length <= 160 &&
            /^[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)?$/i.test(model)
            ? model : null;
          let detail = modelName ? stats.models.get(modelName) : undefined;
          if (!detail && modelName && stats.models.size < 12) {
            detail = { count: 0, tokens: 0 };
            stats.models.set(modelName, detail);
          }
          const bucket = detail ?? stats.otherModels;
          bucket.count += 1;
          bucket.tokens += this.tokenSum(record);
        }
      }

      // Attach harvested conversation titles (custom beats AI). A post-pass
      // because a session's title lines and its usage records can sit in
      // different files (sub-agent logs share the parent session's id).
      for (const record of records) {
        if (!record._sessionId) {
          continue;
        }
        const title = customTitleBySession[record._sessionId] || aiTitleBySession[record._sessionId];
        if (title) {
          record._sessionTitle = title;
        }
      }

      if (log) {
        const rejectedSummary = Object.entries(stats.rejected)
          .map(([reason, count]) => `${reason}=${count}`)
          .join(', ') || 'none';
        // List models sorted by kept-record count desc, with each entry's
        // total token sum. If a model shows up with N records but 0 tokens
        // it means every record for that model was a proxy zero-placeholder
        // and the real values were never written — that's the missing-Flash
        // story.
        const fmt = (n: number): string =>
          n >= 1e6 ? `${(n / 1e6).toFixed(1)}M`
          : n >= 1e3 ? `${(n / 1e3).toFixed(1)}K`
          : `${n}`;
        const modelsSummary = [...stats.models]
          .sort(([, a], [, b]) => b.count - a.count)
          .map(([name, m]) => `${name}=${m.count}/${fmt(m.tokens)}`)
          .join(', ') || 'none';
        log(
          `loader: ${stats.files} files, ${stats.linesScanned} lines | ` +
            `kept=${stats.kept}, user-prompts=${stats.userPrompts}, ` +
            `dedup-replaced=${stats.replacedByDedup}, ` +
            `dedup-skipped=${stats.skippedByDedup}, parse-errors=${stats.parseErrors}, files-failed=${filesFailed} | ` +
            `rejected: ${rejectedSummary}`
        );
        log(`loader: models seen: ${modelsSummary}; other-models=${stats.otherModels.count}/${fmt(stats.otherModels.tokens)}`);
      }
      const contentAnalysis = analysis ? finalizeAnalysis(analysis) : null;
      if (contentAnalysis) {
        // Calibration anchors (Phase 8): exact billed token totals over the
        // analysis window (same cutoff the analyzer used), so the text-length
        // category estimates can be scaled to billing reality.
        const calibrationCutoff = analysisCutoffMs;
        let realOutputTokens = 0;
        let realInputSideTokens = 0;
        for (const r of records) {
          if (r._isUserPrompt) {
            continue;
          }
          const t = Date.parse(r.timestamp);
          if (isNaN(t) || t < calibrationCutoff) {
            continue;
          }
          const u = r.message.usage;
          realOutputTokens += u.output_tokens || 0;
          realInputSideTokens += (u.input_tokens || 0) + (u.cache_creation_input_tokens || 0);
        }
        if (realOutputTokens > 0 || realInputSideTokens > 0) {
          contentAnalysis.calibration = { realOutputTokens, realInputSideTokens };
        }
      }
      if (fileCostStatesBySession.size > 0 || compactStatsBySession.size > 0) {
        const telemetryBySession = new Map<string, ClaudeSessionTelemetrySummary>();
        for (const sessionId of new Set([...fileCostStatesBySession.keys(), ...compactStatsBySession.keys()])) {
          const mergedCostState = mergeSessionCostStates(fileCostStatesBySession.get(sessionId) ?? []);
          const compact = compactStatsBySession.get(sessionId);
          telemetryBySession.set(sessionId, {
            ...(mergedCostState ? { costState: mergedCostState } : {}),
            ...(compact && compact.count > 0 ? { compactCount: compact.count, compactDroppedTokens: compact.droppedTokens } : {}),
          });
        }
        registerClaudeRecordTelemetry(records, telemetryBySession);
      }
      return { records, contentAnalysis, diagnostics: diagnostics() };
    } catch {
      filesFailed = Math.max(filesFailed, 1);
      log?.(`loader: failed, files-failed=${filesFailed}, lines=${linesParsed}`);
      return { records: [], contentAnalysis: null, diagnostics: diagnostics() };
    }
  }

  private static createUniqueHash(
    data: any,
    requestIdsByMessage?: ReadonlyMap<string, ReadonlySet<string>>,
  ): string | null {
    const messageId = data.message?.id;
    let requestId = data.requestId;

    if (!messageId && !requestId) {
      return null;
    }

    if (messageId && !requestId) {
      const knownRequestIds = requestIdsByMessage?.get(String(messageId));
      if (knownRequestIds?.size === 1) {
        requestId = knownRequestIds.values().next().value;
      }
    }

    return `${messageId || 'no-msg'}-${requestId || 'no-req'}`;
  }

  /** Total tokens recorded on a usage record, across all four buckets. Used
   * to decide which of two records sharing the same uniqueHash to keep
   * (issue #18 — proxy writes placeholder then real values). */
  private static tokenSum(r: any): number {
    const u = r?.message?.usage || {};
    return (u.input_tokens || 0) + (u.output_tokens || 0)
      + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
  }

  /**
   * Derive session + project info from a usage log file path.
   * Claude Code stores logs as: <claudeDir>/projects/<encoded-cwd>/<session-id>.jsonl
   * The encoded-cwd folder is the working directory with path separators replaced by '-'.
   */
  static parseSessionInfo(filePath: string): { sessionId: string; projectName: string; projectPath: string } {
    // Layouts under ~/.claude/projects/:
    //   <proj-encoded>/<session-id>.jsonl                                 (main conversation)
    //   <proj-encoded>/<session-id>/subagents/workflows/<wf>/agent-*.jsonl (workflow sub-agents)
    // Walk up from the 'projects' directory so sub-agent files resolve to
    // their parent session and real project — the old basename-only logic
    // attributed them to a 'wf_xxx' pseudo-project with an 'agent-xxx'
    // session id, fragmenting Sessions/Projects aggregation.
    const parts = filePath.split(/[\\/]/);
    const projIdx = parts.lastIndexOf(CLAUDE_PROJECTS_DIR_NAME);
    let projectPath: string;
    let sessionId = path.basename(filePath, '.jsonl');
    if (projIdx >= 0 && projIdx + 1 < parts.length - 1) {
      projectPath = parts[projIdx + 1];
      if (projIdx + 2 < parts.length - 1) {
        // File is nested below a session directory: the session is that
        // directory's name, not the (agent-xxx / journal) file name.
        sessionId = parts[projIdx + 2];
      }
    } else {
      projectPath = path.basename(path.dirname(filePath));
    }
    // Use the last meaningful segment of the encoded path as a friendly project name.
    const segments = projectPath.split('-').filter((s) => s.length > 0);
    const projectName = segments.length > 0 ? segments[segments.length - 1] : projectPath || 'unknown';
    return { sessionId, projectName, projectPath };
  }

  /** True if a `user` line's text carries one of the reviewed Claude Code
   * framework markers. Unknown XML/custom elements remain user-authored.
   *
   * Keep this public for the existing compatibility tests and callers; the
   * classifier itself remains the single source of marker semantics. */
  static isSyntheticUserText(text: string): boolean {
    return classifyPromptTextOrigin({ text }) !== 'user-authored';
  }

  /** Last segment of a path, handling both '/' and '\\' separators. */
  static lastPathSegment(p: string): string {
    const parts = p.split(/[\\/]/).filter((s) => s.length > 0);
    return parts.length > 0 ? parts[parts.length - 1] : p;
  }

  /**
   * Context-window size for a single request: every token on the input side
   * (fresh input + cache reads + cache writes). Mirrors what Claude Code's
   * /context command summarises.
   */
  private static recordContextTokens(record: ClaudeUsageRecord): number {
    const usage = record.message.usage;
    return (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0);
  }

  static calculateUsageData(records: ClaudeUsageRecord[]): UsageData {
    const data: UsageData = {
      totalInputTokens: 0,
      totalOutputTokens: 0,
      totalCacheCreationTokens: 0,
      totalCacheReadTokens: 0,
      totalCost: 0,
      costBreakdown: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 },
      messageCount: 0,
      modelBreakdown: {},
    };
    let totalThinkingTokens = 0;
    let thinkingCost = 0;
    let exactThinkingRecords = 0;
    let tokens5m = 0;
    let tokens1h = 0;
    let cost5m = 0;
    let cost1h = 0;
    let hasExplicitCacheSplit = false;
    const effortBreakdown: Record<string, ClaudeEffortUsage> = {};
    const advisorInvocations: Record<string, number> = {};
    let fastModeTurns = 0;
    let regionalGeoTurns = 0;

    for (const record of records) {
      // Synthetic user-prompt markers: count towards Messages and nothing else.
      // "Messages" therefore means messages the user typed, not API calls.
      if (record._isUserPrompt) {
        data.messageCount++;
        continue;
      }
      // Only count records with usage and model (typically assistant type)
      const model = usageModelName(record.message.model);
      if (!record.message.usage || !model) {
        continue;
      }

      const usage = normalizeClaudeNativeUsage(record.message.usage);
      // Skip error records and invalid records
      if (model === '<synthetic>' || record.isApiErrorMessage) {
        continue;
      }

      // Skip records where all tokens are 0
      const tokenSum = usage.input_tokens + usage.output_tokens + (usage.cache_creation_input_tokens || 0) + (usage.cache_read_input_tokens || 0);
      if (tokenSum === 0) {
        continue;
      }

      // Cost split by token type; the total is the sum of the four components.
      const costParts = calculateCostBreakdownDetailed(usage, model, record.timestamp);
      const calculatedCost = costParts.input + costParts.output + costParts.cacheWrite + costParts.cacheRead;

      data.totalInputTokens += usage.input_tokens;
      data.totalOutputTokens += usage.output_tokens;
      data.totalCacheCreationTokens += usage.cache_creation_input_tokens || 0;
      data.totalCacheReadTokens += usage.cache_read_input_tokens || 0;
      data.totalCost += calculatedCost;
      data.costBreakdown.input += costParts.input;
      data.costBreakdown.output += costParts.output;
      data.costBreakdown.cacheWrite += costParts.cacheWrite;
      data.costBreakdown.cacheRead += costParts.cacheRead;
      // messageCount intentionally NOT incremented here — it counts the
      // synthetic user-prompt markers above, i.e. messages the user typed.

      const explicitThinking = extractClaudeThinkingTokens(usage);
      if (explicitThinking !== undefined) {
        exactThinkingRecords += 1;
        totalThinkingTokens += costParts.thinkingTokens;
        thinkingCost += costParts.thinking;
      }
      if (usage.cache_creation?.ephemeral_1h_input_tokens !== undefined ||
          usage.cache_creation?.ephemeral_5m_input_tokens !== undefined) {
        hasExplicitCacheSplit = true;
        tokens5m += costParts.tokens5m;
        tokens1h += costParts.tokens1h;
        cost5m += costParts.cacheWrite5m;
        cost1h += costParts.cacheWrite1h;
      }

      const effort = normalizeClaudeEffort(record._effort);
      if (effort) {
        const eff = effortBreakdown[effort] ?? (effortBreakdown[effort] = {
          inputTokens: 0,
          outputTokens: 0,
          thinkingTokens: 0,
          cacheCreationTokens: 0,
          cacheReadTokens: 0,
          cost: 0,
          count: 0,
        });
        eff.inputTokens += usage.input_tokens;
        eff.outputTokens += usage.output_tokens;
        eff.thinkingTokens += costParts.thinkingTokens;
        eff.cacheCreationTokens += usage.cache_creation_input_tokens || 0;
        eff.cacheReadTokens += usage.cache_read_input_tokens || 0;
        eff.cost += calculatedCost;
        eff.count += 1;
      }
      const advisor = usageModelName(record._advisorModel);
      if (advisor) {
        advisorInvocations[advisor] = (advisorInvocations[advisor] || 0) + 1;
      }
      if (usage.speed === 'fast') {
        fastModeTurns += 1;
      }
      if (usage.inference_geo === 'us' || usage.inference_geo === 'eu') {
        regionalGeoTurns += 1;
      }

      if (!data.modelBreakdown[model]) {
        data.modelBreakdown[model] = {
          inputTokens: 0,
          outputTokens: 0,
          cacheCreationTokens: 0,
          cacheReadTokens: 0,
          cost: 0,
          count: 0,
        };
      }

      const modelData = data.modelBreakdown[model];
      modelData.inputTokens += usage.input_tokens;
      modelData.outputTokens += usage.output_tokens;
      modelData.cacheCreationTokens += usage.cache_creation_input_tokens || 0;
      modelData.cacheReadTokens += usage.cache_read_input_tokens || 0;
      modelData.cost += calculatedCost;
      modelData.count++;
      const reference = claudeReferenceUsage(usage);
      if (reference) {
        modelData.referenceUsage = addClaudeReferenceUsage(modelData.referenceUsage, reference);
      }
    }

    if (exactThinkingRecords > 0) {
      data.exactThinkingRecords = exactThinkingRecords;
      data.totalThinkingTokens = totalThinkingTokens;
      data.thinkingCost = thinkingCost;
    }
    if (hasExplicitCacheSplit && (tokens5m > 0 || tokens1h > 0)) {
      data.cacheWriteSplit = { tokens5m, tokens1h, cost5m, cost1h };
    }
    if (Object.keys(effortBreakdown).length > 0) {
      data.effortBreakdown = effortBreakdown;
    }
    if (Object.keys(advisorInvocations).length > 0) {
      data.advisorInvocations = advisorInvocations;
    }
    if (fastModeTurns > 0) {
      data.fastModeTurns = fastModeTurns;
    }
    if (regionalGeoTurns > 0) {
      data.regionalGeoTurns = regionalGeoTurns;
    }

    return data;
  }

  /**
   * The "current session" shown next to today's cost in the status bar — the
   * single most-recently-active conversation (one `.jsonl` / `_sessionId`),
   * scoped to the current workspace when one is given.
   *
   * Previously this aggregated *all* records from the last 5 hours across every
   * project, so every VS Code window showed the same number regardless of which
   * workspace it was. Now each window reflects its own workspace's current
   * conversation. Returns null if there's been no activity in the last 5 hours
   * (so a stale session doesn't masquerade as "current").
   *
   * @param workspacePath optional current workspace folder; records whose cwd
   *   sits under it are preferred. Falls back to all records if the workspace
   *   has no matching records (e.g. a brand-new folder).
   */
  /** Records belonging to the given workspace folder.
   *
   * Primary match: the session's home project directory (`_projectDirEncoded`,
   * derived from where the .jsonl lives = where the session was started)
   * equals the workspace folder encoded the same way Claude Code does
   * (`D:\Jiaming\My_Proj` → `d--Jiaming-My-Proj`). This attributes the WHOLE
   * conversation to its workspace even though per-record `cwd` wanders as
   * work moves between folders mid-session (observed: one session split
   * 10/71 across two cwds, fragmenting the per-project figure).
   *
   * Secondary match: the record's cwd sits under the folder — catches
   * sessions started elsewhere that did work inside this workspace.
   *
   * Returns all records when no workspace is given. */
  static filterByWorkspace(records: ClaudeUsageRecord[], workspacePath?: string): ClaudeUsageRecord[] {
    if (!workspacePath) {
      return records;
    }
    const norm = (p: string): string => (p || '').replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
    const wp = norm(workspacePath);
    const encoded = workspacePath.replace(/[^a-zA-Z0-9]/g, '-').toLowerCase();
    return records.filter((r) => {
      if ((r._projectDirEncoded || '').toLowerCase() === encoded) {
        return true;
      }
      const p = norm(r._projectPath || '');
      return p.startsWith(wp) || p === encoded;
    });
  }

  static getCurrentSessionData(records: ClaudeUsageRecord[], workspacePath?: string): SessionData | null {
    if (records.length === 0) {
      return null;
    }

    let pool = records;
    if (workspacePath) {
      const scoped = this.filterByWorkspace(records, workspacePath);
      if (scoped.length > 0) {
        pool = scoped;
      }
    }

    // The most recent record identifies the current session.
    let latest = pool[0];
    for (const r of pool) {
      if (new Date(r.timestamp).getTime() > new Date(latest.timestamp).getTime()) {
        latest = r;
      }
    }

    // Recency guard: if the latest activity is older than the 5-hour window,
    // there is no "current" session to show.
    if (Date.now() - new Date(latest.timestamp).getTime() > 5 * 60 * 60 * 1000) {
      return null;
    }

    const sessionId = latest._sessionId;
    const sessionRecords = pool.filter((r) => r._sessionId === sessionId);
    if (sessionRecords.length === 0) {
      return null;
    }

    const usageData = this.calculateUsageData(sessionRecords);
    const times = recordTimestampBounds(sessionRecords, false);
    return {
      ...usageData,
      sessionStart: new Date(times.first),
      sessionEnd: new Date(times.last),
    };
  }

  /**
   * Context-window fill of the current conversation — the input-side token
   * count of the session's most recent request vs the model's window size.
   * Mirrors what Claude Code's /context shows, estimated from the logs: after
   * /clear or a compaction the figure only corrects on the next message.
   * Same workspace scoping and 5-hour recency rule as getCurrentSessionData.
   * (Merged from PR #31, @ScherbakovAl.)
   */
  static getCurrentContextInfo(
    records: ClaudeUsageRecord[],
    workspacePath?: string,
    windowOverride: number = 0
  ): ContextWindowInfo | null {
    let pool = records;
    if (workspacePath) {
      const scoped = this.filterByWorkspace(records, workspacePath);
      if (scoped.length > 0) {
        pool = scoped;
      }
    }
    // Main thread only: sub-agent / workflow records carry _agentId / _workflowId
    // and would otherwise hijack "current context" with a sub-agent's own (often
    // smaller) window while a workflow runs. Fall back to the full pool only if
    // there are no main-thread records at all.
    const mainThread = pool.filter((r) => !r._agentId && !r._workflowId);
    const base = mainThread.length > 0 ? mainThread : pool;
    // Only real assistant requests carry context information — synthetic
    // user-prompt markers and API-error records have zero usage.
    let latest: ClaudeUsageRecord | undefined;
    let latestTime = 0;
    for (const record of base) {
      if (this.recordContextTokens(record) <= 0) continue;
      const time = Date.parse(record.timestamp);
      if (!latest || time > latestTime) {
        latest = record;
        latestTime = time;
      }
    }
    if (!latest) return null;
    // Show the most-recent session's context on startup too (opening a window
    // in the morning shouldn't blank it). Hide only once it is genuinely stale.
    if (Date.now() - latestTime > 24 * 60 * 60 * 1000) {
      return null;
    }

    const model = latest.message.model || '';
    const usage = latest.message.usage;
    const win = this.contextWindowFor(model, windowOverride);
    return {
      contextTokens: this.recordContextTokens(latest),
      windowTokens: win.tokens,
      estimated: win.estimated,
      model,
      inputTokens: usage.input_tokens || 0,
      cacheReadTokens: usage.cache_read_input_tokens || 0,
      cacheCreationTokens: usage.cache_creation_input_tokens || 0,
    };
  }

  /** Model context-window size in tokens, plus whether it's a guess. Current
   * Claude (Opus 4.6+, Opus 5+, Sonnet 4.6+, Sonnet 5+, Fable/Mythos 5) is 1M;
   * verified GPT-6 Astra/Sol/Luna and GPT-6.1 Sol are 1.05M;
   * Haiku and older Claude are 200K; a "[1m]" suffix
   * forces 1M (the marker pricing.ts strips). A user override (>0) wins
   * outright and is treated as exact. Unrecognised / proxied models fall back
   * to 200K and are flagged
   * `estimated` so the UI can mark the percentage as approximate.
   * Sonnet 5 (`claude-sonnet-5`) verified 2026-07-01 —
   * https://platform.claude.com/docs/en/about-claude/models/whats-new-sonnet-5
   * ("1M tokens is both the default and the maximum; there is no smaller
   * context variant"). Opus 5 (`claude-opus-5`) verified 2026-07-28 —
   * https://platform.claude.com/docs/en/about-claude/models/overview */
  private static contextWindowFor(
    model: string,
    override: number = 0
  ): { tokens: number; estimated: boolean } {
    if (override && override > 0) {
      return { tokens: override, estimated: false };
    }
    const m = (model || '').toLowerCase();
    if (/\[1m\]/.test(m)) {
      return { tokens: 1_000_000, estimated: false };
    }
    if (/fable|mythos/.test(m)) {
      return { tokens: 1_000_000, estimated: false };
    }
    // Opus 4.6+ and Sonnet 4.6+ are 1M; earlier 4.x and 3.x are 200K.
    if (/opus-4-(?:[6-9]|\d\d)\b/.test(m) || /sonnet-4-(?:[6-9]|\d\d)\b/.test(m)) {
      return { tokens: 1_000_000, estimated: false };
    }
    // Opus 5.x+ / Sonnet 5.x+ (e.g. "claude-opus-5") have no "-4-" segment to
    // match above, so check the major version directly.
    if (/(?:opus|sonnet)-(?:[5-9]|\d\d)(?:-|\b)/.test(m)) {
      return { tokens: 1_000_000, estimated: false };
    }
    if (/haiku/.test(m) || /opus|sonnet/.test(m)) {
      return { tokens: 200_000, estimated: false };
    }
    if (/^(?:openai\/)?gpt-(?:6-(?:astra|sol|luna)|6\.1-sol)$/.test(m)) {
      return { tokens: 1_050_000, estimated: false };
    }
    if (/deepseek/.test(m)) {
      return { tokens: 128_000, estimated: false };
    }
    // Unknown / proxied model — conservative default, flagged as a guess.
    return { tokens: 200_000, estimated: true };
  }

  static getTodayData(records: ClaudeUsageRecord[]): UsageData {
    const tz = getTimezone();
    const today = dayKeyInZone(new Date(), tz);
    const todayRecords = records.filter((record) =>
      dayKeyInZone(new Date(record.timestamp), tz) === today
    );

    return this.calculateUsageData(todayRecords);
  }

  /** Per-day usage keyed by 'YYYY-MM-DD' (in the configured timezone) for the
   * heatmap: tokens (all four token types), cost, and distinct sessions.
   * Skips synthetic / API-error records, mirroring the dashboard totals. */
  static getDailyUsageMap(records: ClaudeUsageRecord[], tz: string): Record<string, DayUsage> {
    const daily: Record<string, DayUsage> = {};
    const sessionsByDay: Record<string, Set<string>> = {};
    for (const r of records) {
      const u = r.message.usage;
      const model = r.message.model;
      if (!u || !model || model === '<synthetic>' || r.isApiErrorMessage) {
        continue;
      }
      const tokens =
        u.input_tokens + u.output_tokens + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
      if (tokens <= 0) {
        continue;
      }
      const key = dayKeyInZone(new Date(r.timestamp), tz);
      if (!key) {
        continue;
      }
      const cb = calculateCostBreakdown(u, model, r.timestamp);
      const d = daily[key] ?? (daily[key] = { tokens: 0, cost: 0, sessions: 0 });
      d.tokens += tokens;
      d.cost += cb.input + cb.output + cb.cacheWrite + cb.cacheRead;
      if (r._sessionId) {
        (sessionsByDay[key] ?? (sessionsByDay[key] = new Set())).add(r._sessionId);
      }
    }
    for (const key of Object.keys(daily)) {
      daily[key].sessions = sessionsByDay[key]?.size ?? 0;
    }
    return daily;
  }

  static getThisMonthData(records: ClaudeUsageRecord[]): UsageData {
    const tz = getTimezone();
    const thisMonth = monthKeyInZone(new Date(), tz);
    const monthRecords = records.filter(
      (record) => monthKeyInZone(new Date(record.timestamp), tz) === thisMonth
    );

    return this.calculateUsageData(monthRecords);
  }

  static getDailyDataForMonth(records: ClaudeUsageRecord[]): { date: string; data: UsageData }[] {
    const tz = getTimezone();
    const thisMonth = monthKeyInZone(new Date(), tz);

    // Group records by their calendar day in the configured timezone, keeping
    // only days that belong to the current month in that same zone (so a record
    // just after local midnight on the 1st isn't filed under the previous
    // month's last day).
    const recordsByDate: Record<string, ClaudeUsageRecord[]> = {};

    records.forEach((record) => {
      const dateKey = dayKeyInZone(new Date(record.timestamp), tz);
      if (!dateKey || dateKey.slice(0, 7) !== thisMonth) {
        return;
      }
      if (!recordsByDate[dateKey]) {
        recordsByDate[dateKey] = [];
      }
      recordsByDate[dateKey].push(record);
    });

    // Calculate usage data for each day and sort by date (newest first)
    const dailyData = Object.entries(recordsByDate)
      .map(([date, dayRecords]) => ({
        date,
        data: this.calculateUsageData(dayRecords),
      }))
      .sort((a, b) => b.date.localeCompare(a.date));

    return dailyData;
  }

  static getAllTimeData(records: ClaudeUsageRecord[]): UsageData {
    return this.calculateUsageData(records);
  }

  /** The costliest individual assistant turns (single billed responses), each
   * with the user prompt that triggered it and the skill/plugin/model in play.
   * Walks each session in timestamp order to attach the preceding prompt; keeps
   * only the top `limit` by cost (bounded insertion, no full-array sort). */
  static getCostliestMessages(records: ClaudeUsageRecord[], limit: number = 10): CostlyMessage[] {
    const bySession: Record<string, ClaudeUsageRecord[]> = Object.create(null);
    for (const r of records) {
      const sid = r._sessionId || 'unknown';
      (bySession[sid] ?? (bySession[sid] = [])).push(r);
    }

    const top: CostlyMessage[] = [];
    const consider = (m: CostlyMessage): void => {
      if (top.length < limit) {
        top.push(m);
        top.sort((a, b) => b.cost - a.cost);
      } else if (m.cost > top[top.length - 1].cost) {
        top[top.length - 1] = m;
        top.sort((a, b) => b.cost - a.cost);
      }
    };

    for (const sid of Object.keys(bySession)) {
      const recs = bySession[sid]
        .slice()
        .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
      let lastPrompt: string | undefined;
      let prevTurnMs: number | undefined; // previous billable turn's timestamp
      let prevModel: string | undefined; // previous billable turn's model
      for (const r of recs) {
        if (r._isUserPrompt) {
          if (r._promptText) {
            lastPrompt = r._promptText;
          }
          continue;
        }
        const u = r.message.usage;
        const model = r.message.model;
        if (!u || !model || model === '<synthetic>' || r.isApiErrorMessage) {
          continue;
        }
        const cb = calculateCostBreakdownDetailed(u, model, r.timestamp);
        const cost = cb.input + cb.output + cb.cacheWrite + cb.cacheRead;
        const nowMs = Date.parse(r.timestamp);
        const gapMs = prevTurnMs !== undefined && !isNaN(nowMs) ? nowMs - prevTurnMs : undefined;
        const priorModel = prevModel;
        if (!isNaN(nowMs)) {
          prevTurnMs = nowMs;
        }
        prevModel = model;
        if (cost <= 0) {
          continue;
        }
        const cacheCreationTokens = u.cache_creation_input_tokens || 0;
        const cacheReadTokens = u.cache_read_input_tokens || 0;
        const inputSide = u.input_tokens + cacheCreationTokens + cacheReadTokens;
        const hitRate = inputSide > 0 ? cacheReadTokens / inputSide : 0;
        const causes: ClaudeCostlyMessageCause[] = [];
        if (hitRate < 0.2 && priorModel && priorModel !== model) causes.push('model-switch-flush');
        else if (hitRate < 0.2 && gapMs !== undefined && gapMs > 5 * 60_000) causes.push('cold-cache-idle');
        if (r._afterCompact) causes.push('post-compact-rebuild');
        if (cb.cacheWrite1h >= cost * 0.25 && cb.tokens1h > 0) causes.push('cache-1h-write');
        if (cb.thinkingTokens > 0 && cb.thinking >= cost * 0.25) causes.push('heavy-thinking');
        if (r._effort === 'max' || r._effort === 'xhigh') causes.push('high-effort');
        if (u.speed === 'fast') causes.push('fast-mode');
        if (cb.output >= cost * 0.35 && u.output_tokens >= 3000) causes.push('large-output');
        const hasSplit = u.cache_creation?.ephemeral_1h_input_tokens !== undefined ||
          u.cache_creation?.ephemeral_5m_input_tokens !== undefined;
        consider({
          timestamp: r.timestamp,
          cost,
          gapMs,
          prevModel: priorModel,
          inputTokens: u.input_tokens,
          outputTokens: u.output_tokens,
          cacheCreationTokens,
          cacheReadTokens,
          costInput: cb.input,
          costOutput: cb.output,
          costCacheWrite: cb.cacheWrite,
          costCacheRead: cb.cacheRead,
          ...(hasSplit ? {
            cacheCreation1hTokens: cb.tokens1h,
            cacheCreation5mTokens: cb.tokens5m,
            costCacheWrite1h: cb.cacheWrite1h,
            costCacheWrite5m: cb.cacheWrite5m,
          } : {}),
          ...(cb.thinkingTokens > 0 ? {
            thinkingTokens: cb.thinkingTokens,
            costThinking: cb.thinking,
          } : {}),
          ...(r._effort ? { effort: r._effort } : {}),
          ...(u.speed && u.speed !== 'standard' ? { speed: u.speed } : {}),
          ...(u.inference_geo && (u.inference_geo === 'us' || u.inference_geo === 'eu') ? { inferenceGeo: u.inference_geo } : {}),
          ...(r._advisorModel ? { advisorModel: r._advisorModel } : {}),
          ...(r._afterCompact ? { afterCompact: true } : {}),
          ...(causes.length > 0 ? { causes } : {}),
          model,
          skill: r._skill,
          plugin: r._plugin,
          prompt: lastPrompt,
          projectName: r._projectName || '',
          sessionId: sid,
        });
      }
    }
    return top.sort((a, b) => b.cost - a.cost);
  }

  /** Estimate how long the prompt cache stays warm while idle, inferred from the
   * user's own turns (the TTL is platform-side and may be dynamic, so we measure
   * it rather than assume "5 min"). Method: for consecutive SAME-model turns
   * where a cache already existed, a turn that mostly READS cache = still warm;
   * one that only WRITES cache (0 reads) = went cold. The boundary between the
   * longest warm gap and the shortest cold gap ≈ the TTL. Returns null when there
   * aren't enough clean samples. */
  static estimateCacheTtl(
    records: ClaudeUsageRecord[]
  ): { estimateMin: number; coldFromMin: number; sampleN: number } | null {
    // Bucket same-model consecutive turns by idle gap and measure the hit rate
    // per bucket. The cache is warm while the hit rate stays high; the bucket
    // where it drops marks the TTL. (A big new context is a rare miss at small
    // gaps — it doesn't move the small buckets, which stay ~100%.)
    const edges = [0, 1, 2, 5, 10, 15, 30, 60, 120, 240, Infinity]; // minutes
    const warm = new Array(edges.length - 1).fill(0);
    const cold = new Array(edges.length - 1).fill(0);

    const bySession: Record<string, ClaudeUsageRecord[]> = Object.create(null);
    for (const r of records) {
      const sid = r._sessionId || 'unknown';
      (bySession[sid] ?? (bySession[sid] = [])).push(r);
    }
    for (const sid of Object.keys(bySession)) {
      const recs = bySession[sid]
        .filter((r) => {
          const u = r.message.usage;
          const m = r.message.model;
          return u && m && m !== '<synthetic>' && !r.isApiErrorMessage;
        })
        .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
      for (let i = 1; i < recs.length; i++) {
        const prev = recs[i - 1];
        const cur = recs[i];
        if (prev.message.model !== cur.message.model) {
          continue; // model switch flushes the cache — not an idle-TTL sample
        }
        const pu = prev.message.usage;
        if ((pu.cache_creation_input_tokens || 0) + (pu.cache_read_input_tokens || 0) < 1000) {
          continue; // no meaningful cache existed to keep warm
        }
        const gapMin = (Date.parse(cur.timestamp) - Date.parse(prev.timestamp)) / 60000;
        if (!(gapMin >= 0)) {
          continue;
        }
        let bi = edges.findIndex((_, idx) => idx < edges.length - 1 && gapMin >= edges[idx] && gapMin < edges[idx + 1]);
        if (bi < 0) {
          bi = edges.length - 2;
        }
        const cu = cur.message.usage;
        if ((cu.cache_read_input_tokens || 0) > 0) {
          warm[bi]++; // read the cache → warm
        } else if ((cu.cache_creation_input_tokens || 0) > 0) {
          cold[bi]++; // had to rewrite → cold
        }
      }
    }

    // Walk buckets ascending; the cache is warm while hit rate stays ≥ 85% in
    // buckets with enough samples. The first qualifying drop marks the TTL.
    let warmUpTo = 0;
    let coldFrom = Infinity;
    let total = 0;
    for (let i = 0; i < edges.length - 1; i++) {
      const n = warm[i] + cold[i];
      total += n;
      if (n < 8) {
        continue;
      }
      const hit = warm[i] / n;
      if (hit >= 0.85) {
        warmUpTo = edges[i + 1] === Infinity ? edges[i] : edges[i + 1];
      } else if (coldFrom === Infinity) {
        coldFrom = edges[i];
      }
    }
    if (total < 40 || coldFrom === Infinity || warmUpTo === 0) {
      return null; // not a clean enough boundary to claim a number
    }
    return { estimateMin: warmUpTo, coldFromMin: coldFrom, sampleN: total };
  }

  /** "Cache-churn bill" (缓存损耗账单): estimate the $ spent RE-writing cache that
   * a warm cache would have served cheaply, split by the two AVOIDABLE causes —
   * a model switch (per-model cache flushed) and an idle gap past the cache TTL.
   * A turn counts only if the previous same-session turn had a real cache AND
   * this turn had to rewrite it (read≈0, write>0), so a genuine big-new-context
   * (which still reads the reused prefix) isn't blamed. Waste per turn ≈
   * cacheCreationTokens × (writeRate − readRate). NOTE for the caller: a switch
   * can still be net-worth-it if the other model is cheaper per token — this is
   * the churn cost, not a "never switch" verdict. `ttlMin` defaults to 60
   * (the measured warm window). Returns null when there isn't enough signal. */
  static estimateCacheChurnCost(
    records: ClaudeUsageRecord[],
    windowDays = 30,
    ttlMin = 60
  ): { wastedUsd: number; switchUsd: number; idleUsd: number; switchCount: number; idleCount: number } | null {
    const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;
    const bySession: Record<string, ClaudeUsageRecord[]> = Object.create(null);
    for (const r of records) {
      if (new Date(r.timestamp).getTime() < cutoff) {
        continue;
      }
      const sid = r._sessionId || 'unknown';
      (bySession[sid] ?? (bySession[sid] = [])).push(r);
    }

    let switchUsd = 0;
    let idleUsd = 0;
    let switchCount = 0;
    let idleCount = 0;
    let considered = 0;
    for (const sid of Object.keys(bySession)) {
      const recs = bySession[sid]
        .filter((r) => {
          const u = r.message.usage;
          const m = r.message.model;
          return u && m && m !== '<synthetic>' && !r.isApiErrorMessage;
        })
        .sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
      for (let i = 1; i < recs.length; i++) {
        const prev = recs[i - 1];
        const cur = recs[i];
        const pu = prev.message.usage;
        const cu = cur.message.usage;
        const model = cur.message.model as string;
        const prevCache = (pu.cache_creation_input_tokens || 0) + (pu.cache_read_input_tokens || 0);
        const write = cu.cache_creation_input_tokens || 0;
        const read = cu.cache_read_input_tokens || 0;
        // A rewrite of a cache that existed just before, with ~no reads = churn.
        if (prevCache < 1000 || write <= 0 || read > write * 0.1) {
          continue;
        }
        const switched = prev.message.model !== model;
        const gapMin = (Date.parse(cur.timestamp) - Date.parse(prev.timestamp)) / 60000;
        const idled = gapMin > ttlMin;
        if (!switched && !idled) {
          continue; // rewrite for some other reason — don't blame churn
        }
        const rates = getModelRatesPerMillion(model);
        if (!rates) {
          continue;
        }
        const waste = (write * Math.max(0, rates.cacheWrite - rates.cacheRead)) / 1_000_000;
        considered++;
        // Attribute to model switch first (it's the harder flush), else idle.
        if (switched) {
          switchUsd += waste;
          switchCount++;
        } else {
          idleUsd += waste;
          idleCount++;
        }
      }
    }
    if (considered < 3) {
      return null;
    }
    return { wastedUsd: switchUsd + idleUsd, switchUsd, idleUsd, switchCount, idleCount };
  }

  /** Per-MODEL cache stats over a window. Primary metric is `ttlMin` — how long
   * that model's cache stays warm (the idle gap at which reads stop and rewrites
   * begin), measured the same way as estimateCacheTtl but grouped by model. This
   * is the durable, cross-user-comparable signal: how long each model/provider's
   * cache actually lives (and it drifts over time, so it's worth tracking). We
   * also carry `hitRate` (read ÷ input-side) and `tokens` (volume) as secondary.
   * The serving provider isn't logged, so `provider` is the family's nominal
   * vendor; a true cross-provider verdict needs pooled data — see
   * dataContribution.ts. `ttlMin` is null when a model lacks enough idle-gap
   * samples to claim a boundary. Sorted by token volume, top 8. */
  static cacheStatsByModel(
    records: ClaudeUsageRecord[],
    windowDays = 30
  ): { model: string; provider: string; ttlMin: number | null; hitRate: number; tokens: number; turns: number }[] {
    const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;
    const edges = [0, 1, 2, 5, 10, 15, 30, 60, 120, 240, Infinity]; // minutes
    type Stat = {
      read: number; inputSide: number; total: number; turns: number;
      warm: number[]; cold: number[];
    };
    const agg: Record<string, Stat> = Object.create(null);
    const ensure = (m: string): Stat =>
      agg[m] ?? (agg[m] = {
        read: 0, inputSide: 0, total: 0, turns: 0,
        warm: new Array(edges.length - 1).fill(0),
        cold: new Array(edges.length - 1).fill(0),
      });

    // Volume + hit-rate aggregate, and collect per-session series for TTL.
    const bySession: Record<string, ClaudeUsageRecord[]> = Object.create(null);
    for (const r of records) {
      const u = r.message.usage;
      const m = r.message.model;
      if (!u || !m || m === '<synthetic>' || r.isApiErrorMessage) {
        continue;
      }
      if (new Date(r.timestamp).getTime() < cutoff) {
        continue;
      }
      const read = u.cache_read_input_tokens || 0;
      const write = u.cache_creation_input_tokens || 0;
      const inputSide = u.input_tokens + write + read;
      const total = inputSide + u.output_tokens;
      if (total <= 0) {
        continue;
      }
      const a = ensure(m);
      a.read += read;
      a.inputSide += inputSide;
      a.total += total;
      a.turns += 1;
      const sid = r._sessionId || 'unknown';
      (bySession[sid] ?? (bySession[sid] = [])).push(r);
    }

    // TTL buckets: same-model consecutive turns, bucketed by idle gap; warm if
    // the next turn read the cache, cold if it had to rewrite it.
    for (const sid of Object.keys(bySession)) {
      const recs = bySession[sid].sort((a, b) => Date.parse(a.timestamp) - Date.parse(b.timestamp));
      for (let i = 1; i < recs.length; i++) {
        const prev = recs[i - 1];
        const cur = recs[i];
        if (prev.message.model !== cur.message.model) {
          continue; // model switch flushes the cache — not an idle-TTL sample
        }
        const pu = prev.message.usage;
        if ((pu.cache_creation_input_tokens || 0) + (pu.cache_read_input_tokens || 0) < 1000) {
          continue;
        }
        const gapMin = (Date.parse(cur.timestamp) - Date.parse(prev.timestamp)) / 60000;
        if (!(gapMin >= 0)) {
          continue;
        }
        let bi = edges.findIndex((_, idx) => idx < edges.length - 1 && gapMin >= edges[idx] && gapMin < edges[idx + 1]);
        if (bi < 0) {
          bi = edges.length - 2;
        }
        const cu = cur.message.usage;
        const a = ensure(cur.message.model as string);
        if ((cu.cache_read_input_tokens || 0) > 0) {
          a.warm[bi]++;
        } else if ((cu.cache_creation_input_tokens || 0) > 0) {
          a.cold[bi]++;
        }
      }
    }

    const ttlOf = (warm: number[], cold: number[]): number | null => {
      let warmUpTo = 0;
      let total = 0;
      for (let i = 0; i < edges.length - 1; i++) {
        const n = warm[i] + cold[i];
        total += n;
        if (n < 5) {
          continue;
        }
        if (warm[i] / n >= 0.85) {
          warmUpTo = edges[i + 1] === Infinity ? edges[i] : edges[i + 1];
        }
      }
      return total >= 20 && warmUpTo > 0 ? warmUpTo : null;
    };

    return Object.entries(agg)
      .filter(([, a]) => a.turns >= 3 && a.inputSide > 0)
      .map(([model, a]) => ({
        model,
        provider: ClaudeDataLoader.providerOf(model),
        ttlMin: ttlOf(a.warm, a.cold),
        hitRate: a.read / a.inputSide,
        tokens: a.total,
        turns: a.turns,
      }))
      .sort((x, y) => y.tokens - x.tokens)
      .slice(0, 8);
  }

  /** Estimated hands-on ("active") time per session, in ms. Sums the gaps
   * between consecutive turns of a session, but caps each gap at `idleCapMin`
   * (default 90) so a long break doesn't count as work. The cap is generous on
   * purpose: much real work — reading the answer, reviewing a diff, thinking —
   * never writes to the log, so a small cap badly under-counts. This is closer
   * to time actually spent than the first→last wall-clock span (which the
   * Duration column shows). Keyed by sessionId. */
  static activeDurationBySession(
    records: ClaudeUsageRecord[],
    idleCapMin = 90
  ): Record<string, number> {
    const capMs = idleCapMin * 60000;
    const bySession: Record<string, ClaudeUsageRecord[]> = Object.create(null);
    for (const r of records) {
      const sid = r._sessionId || 'unknown';
      (bySession[sid] ?? (bySession[sid] = [])).push(r);
    }
    const out: Record<string, number> = {};
    for (const sid of Object.keys(bySession)) {
      const ts = bySession[sid]
        .map((r) => Date.parse(r.timestamp))
        .filter((n) => !isNaN(n))
        .sort((a, b) => a - b);
      let active = 0;
      for (let i = 1; i < ts.length; i++) {
        const gap = ts[i] - ts[i - 1];
        if (gap > 0) {
          active += Math.min(gap, capMs);
        }
      }
      setRecordValue(out, sid, active);
    }
    return out;
  }

  /** "Model right-sizing" (C5): the compute premium spent running a PREMIUM model
   * (output ≥ $20/M — Opus / Fable tier) on LIGHTWEIGHT turns (small output, the
   * signature of a simple task: a translation, a format, a quick edit / answer).
   * For each such turn we compare its input+output cost at its own rates vs. a
   * cheap reference model (Haiku 4.5), and sum the difference — that's roughly
   * what routing simple tasks to a cheaper model would reclaim. We deliberately
   * compare COMPUTE cost only (input+output), not cache: cache read is cheap on
   * both, and rewriting it is the SWITCH cost, which we surface separately
   * (`switchCostPer`) so the caller can warn that per-turn flip-flopping between
   * models flushes the cache — you realise the saving by BATCHING simple tasks
   * on the cheap model, not by switching back and forth. Returns null when
   * there isn't enough signal. */
  static modelRightsizing(
    records: ClaudeUsageRecord[],
    windowDays = 30
  ): { grossUsd: number; count: number; topModel: string; topUsd: number; switchCostPer: number } | null {
    const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;
    const cheap =
      getModelRatesPerMillion('claude-haiku-4-5') || { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.1 };
    let grossUsd = 0;
    let count = 0;
    let cacheReadSum = 0;
    const perModel: Record<string, number> = Object.create(null);
    for (const r of records) {
      const u = r.message.usage;
      const m = r.message.model;
      if (!u || !m || m === '<synthetic>' || r.isApiErrorMessage) {
        continue;
      }
      if (new Date(r.timestamp).getTime() < cutoff) {
        continue;
      }
      const rates = getModelRatesPerMillion(m);
      if (!rates || rates.output < 20) {
        continue; // only premium (Opus / Fable tier) models
      }
      const out = u.output_tokens || 0;
      if (out < 20 || out > 800) {
        continue; // lightweight turns only: small output = simple task
      }
      const inp = u.input_tokens || 0;
      const curCost = (inp * rates.input + out * rates.output) / 1_000_000;
      const cheapCost = (inp * cheap.input + out * cheap.output) / 1_000_000;
      const saving = curCost - cheapCost;
      if (saving <= 0) {
        continue;
      }
      grossUsd += saving;
      perModel[m] = (perModel[m] || 0) + saving;
      cacheReadSum += u.cache_read_input_tokens || 0;
      count++;
    }
    if (count < 5 || grossUsd < 0.5) {
      return null;
    }
    const [topModel, topUsd] = Object.entries(perModel).sort((a, b) => b[1] - a[1])[0];
    // Per-switch churn ballpark: rewriting an average cached context on the cheap
    // model. This is the cost to WEIGH the saving against (don't flip per turn).
    const avgCache = cacheReadSum / count;
    const switchCostPer = (avgCache * cheap.cacheWrite) / 1_000_000;
    return { grossUsd, count, topModel, topUsd, switchCostPer };
  }

  /** "Big one-shot turns" (session-health / checkpoint signal): how much of your
   * output came from a few very large single responses. A turn that emits
   * `jumboOut`+ output tokens (default 4000) is a big one-shot generation with no
   * human checkpoint in the middle — harder and costlier to review, and a wrong
   * direction is caught late. This surfaces the habit so the user can decide to
   * checkpoint more. Not a verdict — a big generation is sometimes exactly right.
   * Returns null when there isn't enough signal to bother. */
  static sessionHealth(
    records: ClaudeUsageRecord[],
    windowDays = 30,
    jumboOut = 4000
  ): { jumboSharePct: number; jumboCount: number; jumboTokens: number; biggestOut: number; totalOutput: number } | null {
    const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;
    let totalOutput = 0;
    let jumboTokens = 0;
    let jumboCount = 0;
    let biggestOut = 0;
    for (const r of records) {
      const u = r.message.usage;
      const m = r.message.model;
      if (!u || !m || m === '<synthetic>' || r.isApiErrorMessage) {
        continue;
      }
      if (new Date(r.timestamp).getTime() < cutoff) {
        continue;
      }
      const out = u.output_tokens || 0;
      if (out <= 0) {
        continue;
      }
      totalOutput += out;
      if (out > biggestOut) {
        biggestOut = out;
      }
      if (out >= jumboOut) {
        jumboTokens += out;
        jumboCount++;
      }
    }
    if (totalOutput <= 0 || jumboCount < 5) {
      return null;
    }
    const jumboSharePct = (jumboTokens / totalOutput) * 100;
    if (jumboSharePct < 15) {
      return null; // not concentrated enough to be worth a nudge
    }
    return { jumboSharePct, jumboCount, jumboTokens, biggestOut, totalOutput };
  }

  /** Activity by hour-of-day over a window, in the given timezone. Weight is the
   * non-cache work of each turn (input + output tokens), so it reflects when you
   * actually drive work, not idle cache reads. Returns the 24-hour profile plus
   * the busiest contiguous 4-hour window (wraps past midnight) and its share, so
   * the card can say "you do X% of your work between 21:00–01:00". Null when
   * there's too little to bother. */
  static activeHours(
    records: ClaudeUsageRecord[],
    windowDays = 30,
    timeZone?: string
  ): { hours: number[]; peakStart: number; peakShare: number; total: number } | null {
    const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;
    const hours = new Array(24).fill(0);
    let total = 0;
    const fmt = timeZone
      ? new Intl.DateTimeFormat('en-US', { hour: '2-digit', hour12: false, timeZone })
      : null;
    for (const r of records) {
      const u = r.message.usage;
      const m = r.message.model;
      if (!u || !m || m === '<synthetic>' || r.isApiErrorMessage) {
        continue;
      }
      const d = new Date(r.timestamp);
      if (isNaN(d.getTime()) || d.getTime() < cutoff) {
        continue;
      }
      let h: number;
      if (fmt) {
        const part = fmt.formatToParts(d).find((p) => p.type === 'hour');
        h = (part ? parseInt(part.value, 10) : d.getHours()) % 24;
      } else {
        h = d.getHours();
      }
      const w = (u.output_tokens || 0) + (u.input_tokens || 0);
      hours[h] += w;
      total += w;
    }
    if (total <= 0) {
      return null;
    }
    // Busiest contiguous 4-hour window (wrapping around midnight).
    let peakStart = 0;
    let peakSum = -1;
    for (let s = 0; s < 24; s++) {
      let sum = 0;
      for (let k = 0; k < 4; k++) {
        sum += hours[(s + k) % 24];
      }
      if (sum > peakSum) {
        peakSum = sum;
        peakStart = s;
      }
    }
    return { hours, peakStart, peakShare: (peakSum / total) * 100, total };
  }

  /** "Skill ROI": per skill / plugin, the cost you spend while it's active and
   * the output it produces, over a window. Uses the authoritative attribution
   * Claude Code ≥2.1 stamps on usage lines (`_skill` / `_plugin`) — not the
   * heuristic — so it only covers turns where a skill was actually tagged. The
   * ROI angle is `outPerUsd` (output tokens per $): a lean skill returns lots of
   * output per dollar; an expensive one burns context for little. Cost is
   * attributed to the active skill, and output tokens aren't "value", so it's a
   * proxy, not a verdict. Sorted by cost, top 8. Null when too little is tagged. */
  static skillRoi(
    records: ClaudeUsageRecord[],
    windowDays = 30
  ): { name: string; kind: 'skill' | 'plugin'; costUsd: number; outputTokens: number; turns: number; outPerUsd: number }[] | null {
    const cutoff = Date.now() - windowDays * 24 * 60 * 60 * 1000;
    const agg: Record<string, { kind: 'skill' | 'plugin'; costUsd: number; outputTokens: number; turns: number }> = Object.create(null);
    let tagged = 0;
    for (const r of records) {
      const u = r.message.usage;
      const m = r.message.model;
      if (!u || !m || m === '<synthetic>' || r.isApiErrorMessage) {
        continue;
      }
      if (new Date(r.timestamp).getTime() < cutoff) {
        continue;
      }
      const name = r._skill || r._plugin;
      if (!name) {
        continue;
      }
      const kind: 'skill' | 'plugin' = r._skill ? 'skill' : 'plugin';
      const cb = calculateCostBreakdown(u, m, r.timestamp);
      const cost = cb.input + cb.output + cb.cacheWrite + cb.cacheRead;
      const a = agg[name] ?? (agg[name] = { kind, costUsd: 0, outputTokens: 0, turns: 0 });
      a.costUsd += cost;
      a.outputTokens += u.output_tokens || 0;
      a.turns += 1;
      tagged++;
    }
    if (tagged < 10) {
      return null;
    }
    return Object.entries(agg)
      .filter(([, a]) => a.turns >= 3 && a.costUsd > 0.05)
      .map(([name, a]) => ({
        name,
        kind: a.kind,
        costUsd: a.costUsd,
        outputTokens: a.outputTokens,
        turns: a.turns,
        outPerUsd: a.outputTokens / a.costUsd,
      }))
      .sort((x, y) => y.costUsd - x.costUsd)
      .slice(0, 8);
  }

  /** Nominal vendor of a model id (the logs don't record the serving endpoint). */
  private static providerOf(model: string): string {
    const s = model.toLowerCase();
    if (/opus|sonnet|haiku|fable|mythos|claude/.test(s)) return 'Anthropic';
    if (/deepseek/.test(s)) return 'DeepSeek';
    if (/gpt|openai|o1|o3|o4/.test(s)) return 'OpenAI';
    if (/gemini/.test(s)) return 'Google';
    if (/glm|zhipu/.test(s)) return 'Zhipu';
    if (/qwen/.test(s)) return 'Qwen';
    if (/kimi|moonshot/.test(s)) return 'Moonshot';
    return 'Other';
  }

  /** Assemble the aggregate inputs for a share card. `range` is a preset
   * (today / week / month / year) or `month:YYYY-MM` for a specific calendar
   * month. `scope` narrows to one project (`project:<path>`) or session
   * (`session:<id>`); default all. Everything is bucketed in the configured
   * timezone so it matches the dashboard. Aggregate numbers only — no records. */
  static buildShareInput(
    records: ClaudeUsageRecord[],
    range: ShareRange,
    scope: string = 'all',
    now: Date = new Date(),
  ): ShareInput {
    const tz = getTimezone();

    // Scope filter first (project path or session id).
    let scoped = records;
    let projectName: string | undefined;
    if (scope.startsWith('project:')) {
      const path = scope.slice('project:'.length);
      scoped = records.filter((r) => r._projectPath === path || r._projectDirEncoded === path);
      projectName = scoped.find((r) => r._projectName)?._projectName;
    } else if (scope.startsWith('session:')) {
      const sid = scope.slice('session:'.length);
      scoped = records.filter((r) => r._sessionId === sid);
    }

    // Range filter.
    let inRange: ClaudeUsageRecord[];
    if (range === 'today') {
      const todayKey = dayKeyInZone(now, tz);
      inRange = scoped.filter((r) => dayKeyInZone(new Date(r.timestamp), tz) === todayKey);
    } else if (range === 'week' || range === 'last30' || range === 'year') {
      const dayCount = range === 'week' ? 7 : range === 'last30' ? 30 : 365;
      const dayKeys = new Set(rollingDayKeysFromDayKey(dayKeyInZone(now, tz), dayCount));
      inRange = scoped.filter((r) => dayKeys.has(dayKeyInZone(new Date(r.timestamp), tz)));
    } else if (range.startsWith('month:')) {
      const monthKey = range.slice('month:'.length); // 'YYYY-MM'
      inRange = scoped.filter((r) => monthKeyInZone(new Date(r.timestamp), tz) === monthKey);
    } else {
      const monthKey = monthKeyInZone(now, tz);
      inRange = scoped.filter((r) => monthKeyInZone(new Date(r.timestamp), tz) === monthKey);
    }

    const rangeData = this.calculateUsageData(inRange);

    // Rhythm: hourly for a single day (so "today" isn't one lonely bar), else
    // per-day token totals, oldest → newest (+ parallel date/hour labels).
    let daily: number[];
    let dailyDates: string[];
    if (range === 'today') {
      const hourFmt = new Intl.DateTimeFormat('en-US', {
        timeZone: tz || undefined,
        hour: '2-digit',
        hour12: false,
      });
      const hours = new Array(24).fill(0);
      for (const r of inRange) {
        const u = r.message.usage;
        const model = r.message.model;
        if (!u || !model || model === '<synthetic>' || r.isApiErrorMessage) {
          continue;
        }
        const tokens =
          u.input_tokens + u.output_tokens + (u.cache_creation_input_tokens || 0) + (u.cache_read_input_tokens || 0);
        if (tokens <= 0) {
          continue;
        }
        const h = parseInt(hourFmt.format(new Date(r.timestamp)), 10) % 24;
        hours[h] += tokens;
      }
      daily = hours;
      dailyDates = hours.map((_, h) => String(h).padStart(2, '0') + ':00');
    } else {
      const dayMap = this.getDailyUsageMap(inRange, tz);
      dailyDates = Object.keys(dayMap).sort();
      daily = dailyDates.map((k) => dayMap[k].tokens);
    }

    // Distinct billable sessions in range (mirrors the getDailyUsageMap filter).
    const sessions = new Set<string>();
    for (const r of inRange) {
      const u = r.message.usage;
      const model = r.message.model;
      if (!u || !model || model === '<synthetic>' || r.isApiErrorMessage || !r._sessionId) {
        continue;
      }
      sessions.add(r._sessionId);
    }

    // Top model by total tokens (reduced to a family/name at export time).
    let topModel: string | undefined;
    let best = -1;
    for (const [m, mb] of Object.entries(rangeData.modelBreakdown)) {
      const t = mb.inputTokens + mb.outputTokens + mb.cacheCreationTokens + mb.cacheReadTokens;
      if (t > best) {
        best = t;
        topModel = m;
      }
    }

    return {
      range,
      rangeData,
      daily,
      dailyDates,
      sessionCount: sessions.size,
      topModel,
      projectName,
      rangeLabel: shareRangeLabel(range),
    };
  }

  /**
   * Group records by their source session (.jsonl file) and aggregate usage per session.
   * Returns sessions with billable usage, sorted by most recent activity first.
   * @param records All loaded usage records
   * @param limit Maximum number of sessions to return. Default 1000 — a DOM-safety
   *   cap, not a "recent" window: the Sessions tab shows all of a normal user's
   *   sessions and narrows them with client-side time / project / model filters.
   */
  static getSessionBreakdown(
    records: ClaudeUsageRecord[], limit: number = 1000, timeZone: string = getTimezone(),
    includeTokenOnly = false,
  ): ClaudeSessionUsage[] {
    const telemetryBySession = getClaudeRecordTelemetry(records);
    // Internal grouping tables have no inherited keys. Public rows/snapshots
    // still use their existing ordinary-object shape.
    const recordsBySession: Record<string, ClaudeUsageRecord[]> = Object.create(null);

    for (const record of records) {
      const sessionId = record._sessionId || 'unknown';
      if (!recordsBySession[sessionId]) {
        recordsBySession[sessionId] = [];
      }
      recordsBySession[sessionId].push(record);
    }

    const sessions: ClaudeSessionUsage[] = Object.entries(recordsBySession).map(([sessionId, sessionRecords]) => {
      const timestamps = recordTimestampBounds(sessionRecords);
      const startTime = new Date(timestamps.first);
      const endTime = new Date(timestamps.last);
      const first = sessionRecords[0];
      const peakContextTokens = sessionRecords.reduce((peak, r) => Math.max(peak, this.recordContextTokens(r)), 0);

      const title = sessionRecords.find((r) => r._sessionTitle)?._sessionTitle;
      const telemetry = telemetryBySession?.get(sessionId);

      // Build parent-child subagent breakdown only when nested agent logs exist.
      const subagentBuckets = new Map<string, ClaudeUsageRecord[]>();
      const mainRecords: ClaudeUsageRecord[] = [];
      const branches = new Set<string>();
      const firstDay = dayKeyInZone(startTime, timeZone);
      const oneDay = firstDay === dayKeyInZone(endTime, timeZone);
      const activeDays = new Set(firstDay ? [firstDay] : []);
      for (const r of sessionRecords) {
        const branch = r._gitBranch?.trim();
        if (branch) branches.add(branch);
        if (!oneDay) {
          const day = dayKeyInZone(new Date(r.timestamp), timeZone);
          if (day) activeDays.add(day);
        }
        if (r._agentId) {
          let list = subagentBuckets.get(r._agentId);
          if (!list) {
            list = [];
            subagentBuckets.set(r._agentId, list);
          }
          list.push(r);
        } else {
          mainRecords.push(r);
        }
      }
      let mainData: UsageData | undefined;
      let subagents: ClaudeSessionSubagentSummary[] | undefined;
      if (subagentBuckets.size > 0) {
        mainData = this.calculateUsageData(mainRecords);
        subagents = [...subagentBuckets.entries()]
          .map(([agentId, agentRecords]): ClaudeSessionSubagentSummary => {
            const bounds = recordTimestampBounds(agentRecords);
            const firstAgent = agentRecords[0];
            return {
              agentId,
              agentType: firstAgent._agentType || 'unknown',
              ...(firstAgent._workflowId ? { workflowId: firstAgent._workflowId } : {}),
              ...(firstAgent._workflowName ? { workflowName: firstAgent._workflowName } : {}),
              ...(agentRecords.find((r) => r._agentTask)?._agentTask
                ? { task: agentRecords.find((r) => r._agentTask)!._agentTask }
                : {}),
              startTime: new Date(bounds.first),
              endTime: new Date(bounds.last),
              data: this.calculateUsageData(agentRecords),
            };
          })
          .filter((a) => a.data.totalCost > 0 || a.data.totalOutputTokens > 0 || a.data.totalInputTokens > 0)
          .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());
        if (subagents.length === 0) {
          subagents = undefined;
          mainData = undefined;
        }
      }

      return {
        sessionId,
        title,
        projectName: first._projectName || 'unknown',
        projectPath: first._projectPath || '',
        startTime,
        endTime,
        data: this.calculateUsageData(sessionRecords),
        peakContextTokens,
        ...(branches.size ? { branches: [...branches].sort() } : {}),
        ...(activeDays.size ? { dayMembership: [...activeDays].sort() } : {}),
        ...(mainData ? { mainData } : {}),
        ...(subagents ? { subagents } : {}),
        ...(telemetry?.costState ? { costState: telemetry.costState } : {}),
        ...(telemetry?.compactCount ? { compactCount: telemetry.compactCount } : {}),
        ...(telemetry?.compactDroppedTokens ? { compactDroppedTokens: telemetry.compactDroppedTokens } : {}),
        ...(sessionRecords.some((r) => !!(r._skill || r._plugin || r._workflowName)) || subagents?.some((a) => !!a.workflowName)
          ? { hasSkillOrWorkflow: true }
          : {}),
        ...(sessionRecords.some((r) => (r as ClaudeSessionEvidenceRecord)._unownedAgentSession)
          ? { _unownedAgentSession: true as const } : {}),
      };
    });

    return sessions
      // messageCount now means user-typed prompts; keep sessions that have
      // real spend even if no prompt landed in the window (e.g. continuations).
      .filter((s) => s.data.messageCount > 0 || s.data.totalCost > 0 || (includeTokenOnly && hasBillableTokens(s.data)))
      .sort((a, b) => b.endTime.getTime() - a.endTime.getTime())
      .slice(0, limit);
  }

  /** Agent type from the sibling agent-*.meta.json ("unknown" when absent). */
  static async readAgentType(jsonlPath: string, cache: Map<string, string>): Promise<string> {
    const metaPath = jsonlPath.replace(/\.jsonl$/i, '.meta.json');
    const cached = cache.get(metaPath);
    if (cached !== undefined) {
      return cached;
    }
    let agentType = 'unknown';
    try {
      const parsed = JSON.parse(await readFile(metaPath, 'utf-8')) as { agentType?: unknown };
      if (typeof parsed.agentType === 'string' && parsed.agentType.trim() !== '') {
        agentType = parsed.agentType.trim();
      }
    } catch {
      // Missing or malformed meta file — journal.jsonl has none, for example.
    }
    cache.set(metaPath, agentType);
    return agentType;
  }

  /**
   * Human-readable workflow name, derived from the generated script file
   * `<session-dir>/workflows/scripts/<name>-wf_<id>.js`. Falls back to the
   * workflow id when no script matches (the wf_*.json shape is not a stable
   * API, so the script filename is the dependable source).
   */
  static async resolveWorkflowName(
    agentFilePath: string,
    workflowId: string,
    cache: Map<string, string>
  ): Promise<string> {
    const cached = cache.get(workflowId);
    if (cached !== undefined) {
      return cached;
    }
    let name = workflowId;
    const m = agentFilePath.match(/^(.*)[\\/]subagents[\\/]workflows[\\/]/);
    if (m) {
      const scriptsDir = path.join(m[1], 'workflows', 'scripts');
      try {
        const entries = await fs.promises.readdir(scriptsDir);
        const suffix = `-${workflowId}.js`;
        const hit = entries.find((e) => e.endsWith(suffix));
        if (hit) {
          name = hit.slice(0, -suffix.length);
        }
      } catch {
        // No scripts directory — keep the id.
      }
    }
    cache.set(workflowId, name);
    return name;
  }

  /**
   * Group sub-agent records into multi-agent runs and aggregate usage per
   * run, with a per-agent breakdown for drill-down. Covers both true
   * dynamic-workflow runs (wf_<id>) and ad-hoc batches — ≥2 generic
   * Task-tool agents in one session without a wf_ dir (what ultracode
   * produces when the dynamic-workflow feature isn't engaged, e.g. with
   * proxy/DeepSeek routing). Sorted by most recent activity first.
   * @param records All loaded usage records
   * @param limit Maximum number of runs to return (default 50)
   */
  static getWorkflowBreakdown(records: ClaudeUsageRecord[], limit: number = 50): WorkflowUsage[] {
    const recordsByWorkflow: Record<string, ClaudeUsageRecord[]> = Object.create(null);
    const adHocAgentsBySession: Record<string, Set<string>> = Object.create(null);
    for (const record of records) {
      if (!record._workflowId) {
        // Generic sub-agent records become ad-hoc batches, one per session.
        if (record._agentId) {
          const sessionId = record._sessionId || 'unknown';
          const batchId = 'adhoc:' + sessionId;
          if (!recordsByWorkflow[batchId]) {
            recordsByWorkflow[batchId] = [];
            adHocAgentsBySession[batchId] = new Set<string>();
          }
          recordsByWorkflow[batchId].push(record);
          adHocAgentsBySession[batchId].add(record._agentId);
        }
        continue;
      }
      if (!recordsByWorkflow[record._workflowId]) {
        recordsByWorkflow[record._workflowId] = [];
      }
      recordsByWorkflow[record._workflowId].push(record);
    }
    // A single stray agent is not a batch — drop those pseudo-groups.
    for (const [batchId, agentIds] of Object.entries(adHocAgentsBySession)) {
      if (agentIds.size < 2) {
        delete recordsByWorkflow[batchId];
      }
    }

    const timeRange = (rs: ClaudeUsageRecord[]): { start: Date; end: Date } => {
      const timestamps = recordTimestampBounds(rs);
      return {
        start: new Date(timestamps.first),
        end: new Date(timestamps.last),
      };
    };

    const workflows: WorkflowUsage[] = Object.entries(recordsByWorkflow).map(([workflowId, wfRecords]) => {
      const recordsByAgent: Record<string, ClaudeUsageRecord[]> = Object.create(null);
      for (const r of wfRecords) {
        const agentId = r._agentId || 'unknown';
        if (!recordsByAgent[agentId]) {
          recordsByAgent[agentId] = [];
        }
        recordsByAgent[agentId].push(r);
      }
      const agents = Object.entries(recordsByAgent)
        .map(([agentId, agentRecords]) => {
          const range = timeRange(agentRecords);
          return {
            agentId,
            task: agentRecords.find((r) => r._agentTask)?._agentTask,
            data: this.calculateUsageData(agentRecords),
            startTime: range.start,
            endTime: range.end,
          };
        })
        .sort((a, b) => a.startTime.getTime() - b.startTime.getTime());

      const first = wfRecords[0];
      const range = timeRange(wfRecords);
      const isAdHoc = workflowId.startsWith('adhoc:');
      // Ad-hoc batches have no script-derived name; the session title is the
      // best available description of what the run was for.
      const name = isAdHoc
        ? first._sessionTitle || (first._sessionId || workflowId).slice(0, 8)
        : first._workflowName || workflowId;
      return {
        workflowId,
        name,
        isAdHoc: isAdHoc || undefined,
        sessionId: first._sessionId || 'unknown',
        projectPath: first._projectPath || '',
        projectName: first._projectName || 'unknown',
        startTime: range.start,
        endTime: range.end,
        agentCount: agents.length,
        data: this.calculateUsageData(wfRecords),
        agents,
      };
    });

    // Phase 7c — main-session orchestration cost. For each run, find the
    // session's *main-thread* records (not under subagents/) that fall inside
    // the run's time window. This surfaces the expensive native-Claude
    // orchestration that lives in the main session, not the agent files.
    // To avoid double-counting when two runs of the same session overlap, a
    // record is attributed only if exactly one run's window contains it.
    const mainBySession: Record<string, ClaudeUsageRecord[]> = Object.create(null);
    for (const r of records) {
      if (r._agentId || r._workflowId || r._isUserPrompt) {
        continue;
      }
      const sid = r._sessionId || 'unknown';
      (mainBySession[sid] ||= []).push(r);
    }
    const windowsBySession: Record<string, { start: number; end: number }[]> = Object.create(null);
    for (const wf of workflows) {
      (windowsBySession[wf.sessionId] ||= []).push({
        start: wf.startTime.getTime(),
        end: wf.endTime.getTime(),
      });
    }
    // Real runs are a focused burst (minutes to ~1 h). An ad-hoc "batch" that
    // groups a session's agents across days would otherwise claim *all* the
    // session's main-thread work as orchestration — meaningless. Cap the window.
    const MAX_ORCH_WINDOW_MS = 3 * 60 * 60 * 1000;
    for (const wf of workflows) {
      const mains = mainBySession[wf.sessionId];
      if (!mains || mains.length === 0) {
        continue;
      }
      const windows = windowsBySession[wf.sessionId];
      const start = wf.startTime.getTime();
      const end = wf.endTime.getTime();
      if (end - start > MAX_ORCH_WINDOW_MS) {
        continue;
      }
      const orchestrationRecords = mains.filter((r) => {
        const t = new Date(r.timestamp).getTime();
        if (isNaN(t) || t < start || t > end) {
          return false;
        }
        // Drop if another run of this session also contains t (ambiguous).
        const containing = windows.filter((w) => t >= w.start && t <= w.end).length;
        return containing === 1;
      });
      if (orchestrationRecords.length > 0) {
        const orch = this.calculateUsageData(orchestrationRecords);
        if (orch.totalCost > 0) {
          wf.orchestration = orch;
        }
      }
    }

    return workflows.sort((a, b) => b.endTime.getTime() - a.endTime.getTime()).slice(0, limit);
  }

  /** Estimated cost of one record, with the same skip rules calculateUsageData
   * applies (synthetic markers, error records, zero-token placeholders → 0). */
  private static recordCost(record: ClaudeUsageRecord): number {
    if (record._isUserPrompt || !record.message.usage || !record.message.model) {
      return 0;
    }
    if (record.message.model === '<synthetic>' || record.isApiErrorMessage) {
      return 0;
    }
    if (this.tokenSum(record) === 0) {
      return 0;
    }
    const parts = calculateCostBreakdown(record.message.usage, record.message.model, record.timestamp);
    return parts.input + parts.output + parts.cacheWrite + parts.cacheRead;
  }

  /**
   * "What's contributing to your usage?" — modelled on the official /usage
   * screen, but covering every model/provider in the logs and five scopes
   * (day / week / month / one session / one project). Characteristics are
   * independent signals weighted by estimated cost, NOT a breakdown; the
   * skills/plugins tables are weighted by estimated tokens (text length).
   */
  static getUsageAttribution(
    records: ClaudeUsageRecord[],
    analysis: ContentAnalysis | null,
    scope: AttributionScope,
    now: Date = new Date(),
    dateRange?: CivilDayRange,
  ): UsageAttribution {
    const timeZone = getTimezone();
    const configuredToday = dateRange?.endDayKey ?? dayKeyInZone(now, timeZone);
    const scopeDayKeys =
      scope.kind === 'day' ? new Set([configuredToday])
      : scope.kind === 'week' ? new Set(rollingDayKeysFromDayKey(configuredToday, 7))
      : scope.kind === 'month' ? new Set(rollingDayKeysFromDayKey(configuredToday, 30))
      : undefined;
    const normScope = scope.projectPath ? this.normalizePath(scope.projectPath) : '';

    const scoped = records.filter((r) => {
      if (r._isUserPrompt) return false;
      if (scope.kind === 'session' && r._sessionId !== scope.sessionId) return false;
      if (scope.kind === 'project' && !this.normalizePath(r._projectPath || '').startsWith(normScope)) return false;
      const day = dayKeyInZone(new Date(r.timestamp), timeZone);
      if (!day || (dateRange && !dayKeyInRange(day, dateRange))) return false;
      if (scope.kind === 'session' || scope.kind === 'project') return true;
      return scopeDayKeys?.has(day) ?? true;
    });

    // Skill / plugin activation points. A skill's usage share is the weight
    // of all scoped records in the same session at or after its (earliest)
    // invocation — the official /usage methodology ("usage that came from
    // this skill"); shares overlap by design. Plugins use the earliest
    // invocation among their skills, so a plugin never double-counts itself.
    type SkillStart = { key: string; ts: number; isPlugin: boolean };
    const startsBySession: Record<string, SkillStart[]> = Object.create(null);
    const skillMeta: Record<string, { count: number; estTokens: number }> = Object.create(null);
    const pluginMeta: Record<string, { count: number; estTokens: number }> = Object.create(null);
    const skillW: Record<string, number> = Object.create(null);
    const pluginW: Record<string, number> = Object.create(null);
    if (analysis && analysis.skillUses.length > 0) {
      const skillDay = (use: ContentAnalysis['skillUses'][number]): string =>
        use.ts > 0 && Number.isFinite(use.ts) ? dayKeyInZone(new Date(use.ts), timeZone) : use.day;
      let uses = dateRange ? analysis.skillUses.filter((use) => dayKeyInRange(skillDay(use), dateRange))
        : analysis.skillUses;
      if (scope.kind === 'session') {
        uses = uses.filter((u) => u.sessionId === scope.sessionId);
      } else if (scope.kind === 'project') {
        const sessionIds = new Set(scoped.map((r) => r._sessionId));
        uses = uses.filter((u) => sessionIds.has(u.sessionId));
      } else if (scopeDayKeys) {
        uses = uses.filter((u) => scopeDayKeys.has(skillDay(u)));
      }
      // key → session → earliest invocation ts (skills and plugins separately)
      const skillEarliest: Record<string, Record<string, number>> = Object.create(null);
      const pluginEarliest: Record<string, Record<string, number>> = Object.create(null);
      const note = (
        key: string,
        u: SkillUse,
        meta: Record<string, { count: number; estTokens: number }>,
        earliest: Record<string, Record<string, number>>
      ): void => {
        if (!meta[key]) {
          meta[key] = { count: 0, estTokens: 0 };
        }
        meta[key].count += 1;
        meta[key].estTokens += u.estTokens;
        if (!earliest[key]) {
          earliest[key] = Object.create(null);
        }
        const prev = earliest[key][u.sessionId];
        if (prev === undefined || u.ts < prev) {
          earliest[key][u.sessionId] = u.ts;
        }
      };
      for (const u of uses) {
        note(u.name, u, skillMeta, skillEarliest);
        const colon = u.name.indexOf(':');
        if (colon > 0) {
          note(u.name.slice(0, colon), u, pluginMeta, pluginEarliest);
        }
      }
      const pushStarts = (earliest: Record<string, Record<string, number>>, isPlugin: boolean): void => {
        for (const [key, sessions] of Object.entries(earliest)) {
          for (const [sessionId, ts] of Object.entries(sessions)) {
            if (!startsBySession[sessionId]) {
              startsBySession[sessionId] = [];
            }
            startsBySession[sessionId].push({ key, ts, isPlugin });
          }
        }
      };
      pushStarts(skillEarliest, false);
      pushStarts(pluginEarliest, true);
    }

    // One pass: total weight, characteristic weights, per-session aggregates
    // (for the long-session / subagent-heavy signals), the model split and
    // the skill/plugin activation weights.
    let totalCost = 0;
    let totalTokens = 0;
    let largeContextW = 0;
    let workflowW = 0;
    const bySession: Record<string, { weight: number; subagentWeight: number; hours: Set<number> }> = Object.create(null);
    const byAgentType: Record<string, { weight: number; count: number }> = Object.create(null);
    const byModel: Record<string, { weight: number; count: number }> = Object.create(null);
    // Authoritative skill/plugin attribution from the log fields (Phase 7a):
    // exact cost-weight + token-sum of the lines Claude Code stamped. Preferred
    // over the <command-name> heuristic whenever any record carries the fields.
    const skillExactW: Record<string, { weight: number; count: number; tokens: number }> = Object.create(null);
    const pluginExactW: Record<string, { weight: number; count: number; tokens: number }> = Object.create(null);
    for (const r of scoped) {
      const w = this.recordCost(r);
      if (w <= 0) {
        continue;
      }
      totalCost += w;
      totalTokens += this.tokenSum(r);
      if (r._skill) {
        if (!skillExactW[r._skill]) {
          skillExactW[r._skill] = { weight: 0, count: 0, tokens: 0 };
        }
        skillExactW[r._skill].weight += w;
        skillExactW[r._skill].count += 1;
        skillExactW[r._skill].tokens += this.tokenSum(r);
      }
      if (r._plugin) {
        if (!pluginExactW[r._plugin]) {
          pluginExactW[r._plugin] = { weight: 0, count: 0, tokens: 0 };
        }
        pluginExactW[r._plugin].weight += w;
        pluginExactW[r._plugin].count += 1;
        pluginExactW[r._plugin].tokens += this.tokenSum(r);
      }
      if (this.recordContextTokens(r) > 150_000) {
        largeContextW += w;
      }
      if (r._workflowId) {
        workflowW += w;
      }
      const sessionId = r._sessionId || 'unknown';
      if (!bySession[sessionId]) {
        bySession[sessionId] = { weight: 0, subagentWeight: 0, hours: new Set<number>() };
      }
      const sess = bySession[sessionId];
      sess.weight += w;
      if (r._agentId) {
        sess.subagentWeight += w;
        const agentType = r._agentType || 'unknown';
        if (!byAgentType[agentType]) {
          byAgentType[agentType] = { weight: 0, count: 0 };
        }
        byAgentType[agentType].weight += w;
        byAgentType[agentType].count += 1;
      }
      const t = Date.parse(r.timestamp);
      if (!isNaN(t)) {
        sess.hours.add(Math.floor(t / 3_600_000));
        // Usage at or after a skill/plugin invocation counts toward it.
        const starts = startsBySession[sessionId];
        if (starts) {
          for (const start of starts) {
            if (t >= start.ts) {
              const target = start.isPlugin ? pluginW : skillW;
              target[start.key] = (target[start.key] || 0) + w;
            }
          }
        }
      }
      const model = r.message.model as string;
      if (!byModel[model]) {
        byModel[model] = { weight: 0, count: 0 };
      }
      byModel[model].weight += w;
      byModel[model].count += 1;
    }

    let longSessionW = 0;
    let subagentHeavyW = 0;
    for (const sess of Object.values(bySession)) {
      if (sess.hours.size >= 8) {
        longSessionW += sess.weight;
      }
      if (sess.subagentWeight > sess.weight * 0.5) {
        subagentHeavyW += sess.weight;
      }
    }

    const shareOfCost = (w: number): number => (totalCost > 0 ? w / totalCost : 0);
    const toEntries = (map: Record<string, { weight: number; count: number }>): AttributionEntry[] =>
      Object.entries(map)
        .map(([key, v]) => ({ key, share: shareOfCost(v.weight), count: v.count }))
        .sort((a, b) => b.share - a.share);

    // Skills / plugins: prefer the authoritative log-field attribution (exact
    // cost-weight of the stamped lines); fall back to the <command-name> +
    // at/after-invocation heuristic only when no record carried the fields
    // (older Claude Code logs). Picking one source per scope avoids double count.
    const exactEntries = (
      map: Record<string, { weight: number; count: number; tokens: number }>
    ): AttributionEntry[] =>
      Object.entries(map)
        .map(([key, m]) => ({ key, share: shareOfCost(m.weight), count: m.count, estTokens: m.tokens }))
        .sort((a, b) => b.share - a.share || b.count - a.count);
    const heuristicEntries = (
      weights: Record<string, number>,
      meta: Record<string, { count: number; estTokens: number }>
    ): AttributionEntry[] =>
      Object.entries(meta)
        .map(([key, m]) => ({ key, share: shareOfCost(weights[key] || 0), count: m.count, estTokens: m.estTokens }))
        .sort((a, b) => b.share - a.share || b.count - a.count);
    const skills =
      Object.keys(skillExactW).length > 0 ? exactEntries(skillExactW) : heuristicEntries(skillW, skillMeta);
    const plugins =
      Object.keys(pluginExactW).length > 0 ? exactEntries(pluginExactW) : heuristicEntries(pluginW, pluginMeta);

    return {
      totalCost,
      totalTokens,
      characteristics: {
        largeContext: shareOfCost(largeContextW),
        longSessions: shareOfCost(longSessionW),
        subagentHeavy: shareOfCost(subagentHeavyW),
        workflows: shareOfCost(workflowW),
      },
      skills,
      subagents: toEntries(byAgentType),
      plugins,
      models: toEntries(byModel),
    };
  }

  /** Normalise a path for case-insensitive comparison and grouping. */
  static normalizePath(p: string): string {
    return p.replace(/\\/g, '/').replace(/\/+$/, '').toLowerCase();
  }

  /** Number of leading path segments shared by every segment list. */
  static commonPrefixLength(lists: string[][]): number {
    if (lists.length === 0) {
      return 0;
    }
    const first = lists[0];
    let len = 0;
    for (let i = 0; i < first.length; i++) {
      if (lists.every((l) => i < l.length && l[i] === first[i])) {
        len++;
      } else {
        break;
      }
    }
    return len;
  }

  /** Original-casing display path for a group, derived from a child's path. */
  static deriveGroupDisplayPath(childOriginalPath: string, groupKey: string): string {
    const groupSegCount = groupKey.split('/').filter((s) => s.length > 0).length;
    const sep = childOriginalPath.includes('\\') ? '\\' : '/';
    const originalSegments = childOriginalPath.split(/[\\/]/).filter((s) => s.length > 0);
    return originalSegments.slice(0, groupSegCount).join(sep);
  }

  private static gitRootCache = new Map<string, string | null>();
  private static gitRootCacheExpiresAt = 0;

  /** Shared bounded TTL cache for git-root discovery across refresh ticks. */
  static sharedGitRootCache(now = Date.now()): Map<string, string | null> {
    if (now >= this.gitRootCacheExpiresAt || this.gitRootCache.size > 2048) {
      this.gitRootCache.clear();
      this.gitRootCacheExpiresAt = now + 5 * 60_000;
    }
    return this.gitRootCache;
  }

  /** Resolve the enclosing git repository root for a path, or null. Walks up the tree. */
  static resolveGitRoot(startPath: string, cache: Map<string, string | null>): string | null {
    const visited: string[] = [];
    let dir = startPath;
    for (let i = 0; i < 80; i++) {
      if (cache.has(dir)) {
        const cached = cache.get(dir) ?? null;
        for (const v of visited) {
          cache.set(v, cached);
        }
        return cached;
      }
      visited.push(dir);
      let isRepo = false;
      try {
        isRepo = fs.existsSync(path.join(dir, '.git'));
      } catch {
        isRepo = false;
      }
      if (isRepo) {
        for (const v of visited) {
          cache.set(v, dir);
        }
        return dir;
      }
      const parent = path.dirname(dir);
      if (!parent || parent === dir) {
        break;
      }
      dir = parent;
    }
    for (const v of visited) {
      cache.set(v, null);
    }
    return null;
  }

  /**
   * Group records by project (working directory), then group those projects by
   * their enclosing git repository — or, when a project is not inside a repo, by
   * its top-level project folder. Paths that differ only in case are merged.
   * @param records All loaded usage records
   * @param limit Maximum number of project groups to return (default 60)
   */
  static getProjectBreakdown(
    records: ClaudeUsageRecord[],
    limit: number = 60,
    mode: 'git' | 'folder' | 'flat' = 'git',
    knownGroups?: readonly ProjectGroup[],
  ): ProjectGroup[] {
    // 1. Group records per project, merging paths that differ only in case.
    const recordsByKey: Record<string, ClaudeUsageRecord[]> = Object.create(null);
    const displayPathByKey: Record<string, string> = Object.create(null);

    for (const record of records) {
      const rawPath = record._projectPath || record._projectName || 'unknown';
      const key = this.normalizePath(rawPath);
      if (!recordsByKey[key]) {
        recordsByKey[key] = [];
        displayPathByKey[key] = rawPath;
      }
      recordsByKey[key].push(record);
    }

    const keys = Object.keys(recordsByKey);
    if (keys.length === 0) {
      return [];
    }

    // 2. Common root — the grouping fallback for projects not inside a git repo.
    const segmentLists = keys.map((k) => k.split('/').filter((s) => s.length > 0));
    const commonRootLen = this.commonPrefixLength(segmentLists);

    // 3. Build a project per key and assign it to a group (git repo, else folder).
    const groups: Record<
      string,
      { records: ClaudeUsageRecord[]; children: ProjectUsage[]; displayPath: string; isGitRepo: boolean }
    > = Object.create(null);
    const gitCache = ClaudeDataLoader.sharedGitRootCache();
    const knownByProject = knownGroups && new Map(knownGroups.flatMap((group) =>
      group.children.map((project) => [this.normalizePath(project.projectPath), group] as const)));

    keys.forEach((key, idx) => {
      const projectRecords = recordsByKey[key];
      const originalPath = displayPathByKey[key];
      const segments = segmentLists[idx];

      let groupKey: string;
      let groupDisplayPath: string;
      let isGitRepo = false;

      const known = knownByProject?.get(key);
      if (known) {
        groupKey = this.normalizePath(known.groupPath);
        groupDisplayPath = known.groupPath;
        isGitRepo = known.isGitRepo;
      } else if (mode === 'flat') {
        // Every working directory is its own group.
        groupKey = segments.join('/');
        groupDisplayPath = originalPath;
      } else {
        let gitRoot: string | null = null;
        if (mode === 'git' && !knownByProject) {
          gitRoot = this.resolveGitRoot(originalPath, gitCache);
        }
        if (gitRoot) {
          groupKey = this.normalizePath(gitRoot);
          groupDisplayPath = gitRoot;
          isGitRepo = true;
        } else {
          // No git repo (or 'folder' mode): top-level project folder heuristic.
          const groupLen = commonRootLen === 0 ? segments.length : Math.min(segments.length, commonRootLen + 1);
          groupKey = segments.slice(0, groupLen).join('/');
          groupDisplayPath = this.deriveGroupDisplayPath(originalPath, groupKey);
        }
      }

      const timestamps = recordTimestampBounds(projectRecords);
      const first = projectRecords[0];
      const sessionIds = new Set(projectRecords.map((r) => r._sessionId || 'unknown'));
      const telemetryBySession = getClaudeRecordTelemetry(records);
      const projCostStates = telemetryBySession
        ? [...sessionIds]
            .map((sid) => telemetryBySession.get(sid)?.costState)
            .filter((s): s is ClaudeSessionCostState => Boolean(s))
        : [];
      const projCostState = mergeSessionCostStates(projCostStates);
      const project: ProjectUsage = {
        projectName: first._projectName || 'unknown',
        projectPath: displayPathByKey[key],
        sessionCount: sessionIds.size,
        firstSeen: new Date(timestamps.first),
        lastSeen: new Date(timestamps.last),
        data: this.calculateUsageData(projectRecords),
        ...(projCostState ? { costState: projCostState } : {}),
      };

      if (!groups[groupKey]) {
        groups[groupKey] = { records: [], children: [], displayPath: groupDisplayPath, isGitRepo };
      }
      for (const record of projectRecords) groups[groupKey].records.push(record);
      groups[groupKey].children.push(project);
    });

    // 4. Aggregate each group.
    const telemetryBySessionForGroup = getClaudeRecordTelemetry(records);
    const result: ProjectGroup[] = Object.values(groups).map((g) => {
      const timestamps = recordTimestampBounds(g.records);
      const sessionIds = new Set(g.records.map((r) => r._sessionId || 'unknown'));
      const sessionCount = sessionIds.size;
      const children = g.children.sort((a, b) => b.lastSeen.getTime() - a.lastSeen.getTime());
      const pathSegments = g.displayPath.split(/[\\/]/).filter((s) => s.length > 0);
      const groupName = pathSegments.length > 0 ? pathSegments[pathSegments.length - 1] : g.displayPath;
      const groupCostState = telemetryBySessionForGroup
        ? mergeSessionCostStates(
            [...sessionIds]
              .map((sid) => telemetryBySessionForGroup.get(sid)?.costState)
              .filter((s): s is ClaudeSessionCostState => Boolean(s)),
          )
        : undefined;

      return {
        groupName,
        groupPath: g.displayPath,
        isGitRepo: g.isGitRepo,
        projectCount: children.length,
        sessionCount,
        firstSeen: new Date(timestamps.first),
        lastSeen: new Date(timestamps.last),
        data: children.length === 1 ? children[0].data : this.calculateUsageData(g.records),
        ...(groupCostState ? { costState: groupCostState } : {}),
        children,
      };
    });

    return result
      .filter((g) => g.data.messageCount > 0 || (knownGroups && hasBillableTokens(g.data)))
      .sort((a, b) => b.lastSeen.getTime() - a.lastSeen.getTime())
      .slice(0, limit);
  }

  /**
   * Group records by git branch (within each project) and aggregate usage.
   * Returns branches with billable usage, sorted by cost descending.
   * @param records All loaded usage records
   * @param limit Maximum number of branches to return (default 60)
   */
  static getBranchBreakdown(records: ClaudeUsageRecord[], limit = 60, includeBillableOnly = false): BranchUsage[] {
    const byKey: Record<string, ClaudeUsageRecord[]> = {};
    for (const record of records) {
      const branch = record._gitBranch && record._gitBranch.trim() !== '' ? record._gitBranch : '-';
      const key = (record._projectName || 'unknown') + '\u0000' + branch;
      if (!byKey[key]) {
        byKey[key] = [];
      }
      byKey[key].push(record);
    }

    const result: BranchUsage[] = Object.values(byKey).map((recs) => {
      const first = recs[0];
      const branch = first._gitBranch && first._gitBranch.trim() !== '' ? first._gitBranch : '-';
      const timestamps = recordTimestampBounds(recs);
      return {
        branch,
        projectName: first._projectName || 'unknown',
        projectPath: first._projectPath || '',
        sessionCount: new Set(recs.map((r) => r._sessionId || 'unknown')).size,
        lastSeen: new Date(timestamps.last),
        data: this.calculateUsageData(recs),
      };
    });

    return result
      .filter((b) => b.data.messageCount > 0 || (includeBillableOnly && hasBillableTokens(b.data)))
      .sort((a, b) => b.data.totalCost - a.data.totalCost)
      .slice(0, limit);
  }

  /**
   * Newest modification time (ms) across all usage log files. Used to skip
   * pointless reloads when nothing has changed since the last load.
   */
  static async getLatestModifiedTime(dataDirectory?: string): Promise<number> {
    try {
      const roots = dataDirectory ? [dataDirectory] : this.getClaudePaths();
      const manifest = await scanUsageManifest(roots);
      let latest = 0;
      for (const entry of manifest.entries.values()) {
        latest = Math.max(latest, entry.mtimeMs);
      }
      return latest;
    } catch {
      return 0;
    }
  }

  static getDailyDataForSpecificMonth(records: ClaudeUsageRecord[], monthDateString: string): { date: string; data: UsageData }[] {
    // monthDateString is a "YYYY-MM-..." key already produced in the configured
    // zone (see getDailyDataForAllTime), so take its month directly and bucket
    // by day in the same zone — no local/UTC boundary mismatch.
    const tz = getTimezone();
    const targetMonth = monthDateString.slice(0, 7);

    // Group records by date
    const recordsByDate: Record<string, ClaudeUsageRecord[]> = {};

    records.forEach((record) => {
      const dateKey = dayKeyInZone(new Date(record.timestamp), tz);
      if (!dateKey || dateKey.slice(0, 7) !== targetMonth) {
        return;
      }
      if (!recordsByDate[dateKey]) {
        recordsByDate[dateKey] = [];
      }
      recordsByDate[dateKey].push(record);
    });

    // Convert to array and sort by date
    return Object.keys(recordsByDate)
      .sort()
      .map((dateKey) => ({
        date: dateKey,
        data: this.calculateUsageData(recordsByDate[dateKey]),
      }));
  }

  static getDailyDataForAllTime(records: ClaudeUsageRecord[]): { date: string; data: UsageData }[] {
    // Group all records by month (in the configured timezone) for all-time view
    const tz = getTimezone();
    const recordsByMonth: Record<string, ClaudeUsageRecord[]> = {};

    records.forEach((record) => {
      const monthKey = monthKeyInZone(new Date(record.timestamp), tz); // YYYY-MM
      if (!monthKey) {
        return;
      }
      if (!recordsByMonth[monthKey]) {
        recordsByMonth[monthKey] = [];
      }
      recordsByMonth[monthKey].push(record);
    });

    // Calculate usage data for each month and sort by month (newest first)
    const monthlyData = Object.entries(recordsByMonth)
      .map(([month, monthRecords]) => ({
        date: month + '-01', // Set to first day of month for date sorting
        data: this.calculateUsageData(monthRecords),
      }))
      .sort((a, b) => b.date.localeCompare(a.date));

    return monthlyData;
  }

  static getHourlyDataForToday(records: ClaudeUsageRecord[]): { hour: string; data: UsageData }[] {
    const tz = getTimezone();
    const today = dayKeyInZone(new Date(), tz);
    const todayRecords = records.filter((record) =>
      dayKeyInZone(new Date(record.timestamp), tz) === today
    );

    // Group records by hour
    const recordsByHour: Record<string, ClaudeUsageRecord[]> = {};

    todayRecords.forEach((record) => {
      const recordDate = new Date(record.timestamp);
      const hourKey = formatHourLabel(hourKeyInZone(recordDate, tz));
      if (!hourKey) {
        return;
      }

      if (!recordsByHour[hourKey]) {
        recordsByHour[hourKey] = [];
      }
      recordsByHour[hourKey].push(record);
    });

    // Calculate usage data for each hour and sort by hour
    const hourlyData = Object.entries(recordsByHour)
      .map(([hour, hourRecords]) => ({
        hour,
        data: this.calculateUsageData(hourRecords),
      }))
      .sort((a, b) => a.hour.localeCompare(b.hour));

    return hourlyData;
  }

  static getHourlyDataForDate(records: ClaudeUsageRecord[], dateString: string): { hour: string; data: UsageData }[] {
    const tz = getTimezone();
    const dateRecords = records.filter((record) =>
      dayKeyInZone(new Date(record.timestamp), tz) === dateString
    );

    // Group records by hour
    const recordsByHour: Record<string, ClaudeUsageRecord[]> = {};

    dateRecords.forEach((record) => {
      const recordDate = new Date(record.timestamp);
      const hourKey = formatHourLabel(hourKeyInZone(recordDate, tz));
      if (!hourKey) {
        return;
      }

      if (!recordsByHour[hourKey]) {
        recordsByHour[hourKey] = [];
      }
      recordsByHour[hourKey].push(record);
    });

    // Calculate usage data for each hour and sort by hour
    const hourlyData = Object.entries(recordsByHour)
      .map(([hour, hourRecords]) => ({
        hour,
        data: this.calculateUsageData(hourRecords),
      }))
      .sort((a, b) => a.hour.localeCompare(b.hour));

    return hourlyData;
  }
}
