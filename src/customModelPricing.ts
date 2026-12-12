import type { ModelPricing } from './types';

const MILL = 1_000_000;

export interface CustomModelPriceEntry {
  input: number;
  output: number;
  cacheRead?: number;
  cacheWrite?: number;
}

const MAX_CUSTOM_PRICING_LENGTH = 16_384;
const MAX_CUSTOM_PRICING_MODELS = 64;
const MAX_CUSTOM_USD_PER_MTOK = 10_000;
const CUSTOM_MODEL_KEY_PATTERN = /^(?:\*|[a-z0-9][a-z0-9._:/@+\[\]-]{0,126}\*?)$/i;
const FORBIDDEN_KEYS = new Set(['__proto__', 'constructor', 'prototype']);
const ZERO_MODEL_PRICING: ModelPricing = Object.freeze({
  input_cost_per_token: 0,
  output_cost_per_token: 0,
  cache_read_input_token_cost: 0,
  cache_creation_input_token_cost: 0,
});

function validRatePerMillion(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= MAX_CUSTOM_USD_PER_MTOK;
}

/**
 * Validate and convert a user-supplied JSON map of USD-per-1M-token rates.
 * Supports exact model keys, trailing prefix wildcards (e.g. `gateway/*`, `*`),
 * and zero/ignore shorthands (`0` or `"ignore"`) to suppress gateway/proxy billing.
 * Rejects prototype-polluting keys, oversized payloads, and invalid numbers.
 */
export function parseCustomModelPricing(
  raw: string,
): { ok: true; overrides: Record<string, ModelPricing>; count: number } | { ok: false; error: string } {
  const trimmed = typeof raw === 'string' ? raw.trim() : '';
  if (!trimmed) {
    return { ok: true, overrides: Object.create(null), count: 0 };
  }
  if (trimmed.length > MAX_CUSTOM_PRICING_LENGTH) {
    return { ok: false, error: `Custom pricing exceeds ${MAX_CUSTOM_PRICING_LENGTH} characters.` };
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    return { ok: false, error: 'Custom pricing must be valid JSON.' };
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    return { ok: false, error: 'Custom pricing must be a JSON object keyed by model ID.' };
  }
  const overrides: Record<string, ModelPricing> = Object.create(null);
  let count = 0;
  for (const rawKey of Object.keys(parsed)) {
    const key = rawKey.trim();
    if (!key || FORBIDDEN_KEYS.has(key) || !CUSTOM_MODEL_KEY_PATTERN.test(key)) {
      return { ok: false, error: `Invalid custom model key: ${rawKey.slice(0, 48)}` };
    }
    if (count >= MAX_CUSTOM_PRICING_MODELS) {
      return { ok: false, error: `Custom pricing supports at most ${MAX_CUSTOM_PRICING_MODELS} models.` };
    }
    const entry = (parsed as Record<string, unknown>)[rawKey];
    if (entry === 0 || (typeof entry === 'string' && entry.trim().toLowerCase() === 'ignore')) {
      overrides[key] = { ...ZERO_MODEL_PRICING };
      count += 1;
      continue;
    }
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) {
      return {
        ok: false,
        error: `Entry for ${key} must be a rate object ({input, output, ...}), 0, or "ignore".`,
      };
    }
    const record = entry as Record<string, unknown>;
    if (!validRatePerMillion(record.input) || !validRatePerMillion(record.output)) {
      return { ok: false, error: `Entry for ${key} requires finite non-negative input and output rates (USD/1M).` };
    }
    if (record.cacheRead !== undefined && !validRatePerMillion(record.cacheRead)) {
      return { ok: false, error: `Invalid cacheRead rate for ${key}.` };
    }
    if (record.cacheWrite !== undefined && !validRatePerMillion(record.cacheWrite)) {
      return { ok: false, error: `Invalid cacheWrite rate for ${key}.` };
    }
    const pricing: ModelPricing = {
      input_cost_per_token: record.input / MILL,
      output_cost_per_token: record.output / MILL,
      cache_read_input_token_cost: (record.cacheRead ?? 0) / MILL,
    };
    if (record.cacheWrite !== undefined) {
      pricing.cache_creation_input_token_cost = record.cacheWrite / MILL;
    }
    overrides[key] = pricing;
    count += 1;
  }
  return { ok: true, overrides, count };
}
