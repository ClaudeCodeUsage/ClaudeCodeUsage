import { ProviderThreadRole, ProviderTokenCounts } from '../providerTypes';

export const ANTIGRAVITY_QUALITY_FLAGS = [
  'checkpoint-without-model',
  'error-step-tokens',
  'duplicate-step-index',
  'invalid-json',
  'invalid-event-timestamp',
  'invalid-token-count',
  'oversized-jsonl-line',
  'truncated-jsonl',
  'stale-file',
  'index-backfill-incomplete',
] as const;

export type AntigravityQualityFlag = (typeof ANTIGRAVITY_QUALITY_FLAGS)[number];

export type AntigravityModelEffort = 'low' | 'medium' | 'high' | 'xhigh' | 'max';

export interface AntigravityModelIdentity {
  /** Full normalized model identifier, e.g. `gemini-4-neon-xhigh` or `checkpoint`. */
  model: string;
  /** Model identifier with trailing effort suffix stripped, e.g. `gemini-4-neon`. */
  baseModel: string;
  effort?: AntigravityModelEffort;
}

const EFFORT_SUFFIX_RE = /^(.*)-(xhigh|high|medium|low|max)$/i;
const TIERED_SUFFIX_RE = /^(.*)-tiered$/i;
const UNSAFE_MODEL_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

/**
 * Split optional Antigravity effort/tiered suffixes (e.g. `gemini-4-neon-xhigh`,
 * `gemini-4-hydrogen-tiered-high`) into `{ model, baseModel, effort }` without
 * losing the exact displayed model ID.
 */
export function parseAntigravityModelEffort(rawModel: unknown): AntigravityModelIdentity {
  if (typeof rawModel !== 'string') {
    return { model: 'unknown', baseModel: 'unknown' };
  }
  const trimmed = rawModel.trim();
  if (!trimmed || trimmed === '<unknown>' || UNSAFE_MODEL_KEYS.has(trimmed)) {
    return { model: 'unknown', baseModel: 'unknown' };
  }
  const match = EFFORT_SUFFIX_RE.exec(trimmed);
  if (match && match[1]) {
    const tieredMatch = TIERED_SUFFIX_RE.exec(match[1]);
    return {
      model: trimmed,
      baseModel: tieredMatch && tieredMatch[1] ? tieredMatch[1] : match[1],
      effort: match[2].toLowerCase() as AntigravityModelEffort,
    };
  }
  const tieredMatch = TIERED_SUFFIX_RE.exec(trimmed);
  return {
    model: trimmed,
    baseModel: tieredMatch && tieredMatch[1] ? tieredMatch[1] : trimmed,
  };
}

export function emptyProviderTokens(): ProviderTokenCounts {
  return {
    inputTotal: 0,
    cachedInput: 0,
    outputTotal: 0,
  };
}

export function cloneProviderTokens(tokens: ProviderTokenCounts): ProviderTokenCounts {
  return {
    inputTotal: finiteNonNegativeInt(tokens.inputTotal),
    cachedInput: finiteNonNegativeInt(tokens.cachedInput ?? 0),
    outputTotal: finiteNonNegativeInt(tokens.outputTotal),
  };
}

export function addProviderTokens(
  target: ProviderTokenCounts,
  delta: ProviderTokenCounts,
): ProviderTokenCounts {
  target.inputTotal = finiteNonNegativeInt(target.inputTotal) + finiteNonNegativeInt(delta.inputTotal);
  target.cachedInput = finiteNonNegativeInt(target.cachedInput ?? 0) + finiteNonNegativeInt(delta.cachedInput ?? 0);
  target.outputTotal = finiteNonNegativeInt(target.outputTotal) + finiteNonNegativeInt(delta.outputTotal);
  return target;
}

export function finiteNonNegativeInt(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < 0) {
    return 0;
  }
  return Math.floor(value);
}

export function isValidTokenCount(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= Number.MAX_SAFE_INTEGER;
}

export interface AntigravityParsedStep {
  stepIndex: number;
  timestamp: number;
  kind: 'planner' | 'checkpoint';
  status: string;
  model: string;
  baseModel: string;
  effort?: AntigravityModelEffort;
  tokens: ProviderTokenCounts;
  subagentInvocations: number;
  qualityFlags: AntigravityQualityFlag[];
}

export interface AntigravityFileParseResult {
  role: ProviderThreadRole;
  sawUserInput: boolean;
  sawSystemHeader: boolean;
  steps: Map<number, AntigravityParsedStep>;
  /** Separate from usage. File calls may have no token counters. */
  projectSteps?: Map<number, string | null | undefined>;
  maxStepIndex: number;
  hadDuplicateStepIndex: boolean;
  byteOffset: number;
  truncatedTrailingLine: boolean;
  qualityFlags: Record<string, number>;
}
