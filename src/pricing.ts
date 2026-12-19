// Price calculation by model.
//
// This extension primarily tracks Claude Code, but Claude Code can be pointed at
// other providers via a proxy, so pricing for common US / Chinese models is also
// included as a convenience.

import * as https from 'https';

import { ModelPricing } from './types';
import { parseCustomModelPricing } from './customModelPricing';

export { parseCustomModelPricing, type CustomModelPriceEntry } from './customModelPricing';

export type PricingBackend = 'anthropic' | 'aws-bedrock-in-region';

let pricingBackend: PricingBackend = 'anthropic';
let pricingRevision = 0;

/** Select the price table used for Claude model cost calculations. */
export function setPricingBackend(backend: PricingBackend): void {
  const next = backend === 'aws-bedrock-in-region' ? backend : 'anthropic';
  if (next !== pricingBackend) {
    pricingBackend = next;
    pricingRevision += 1;
  }
}

/** Return the currently selected Claude pricing backend. */
export function getPricingBackend(): PricingBackend {
  return pricingBackend;
}

/** Monotonic counter for backend, LiteLLM, custom and scheduled rate changes. */
export function getPricingRevision(): number {
  const now = Date.now();
  const next = referenceRateStarts.find(start => start > now);
  if (next !== nextReferenceRateStart) {
    nextReferenceRateStart = next;
    pricingRevision += 1;
  }
  return pricingRevision;
}

export interface TokenUsage {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number;
  cache_read_input_tokens?: number;
  // Optional TTL split of cache_creation_input_tokens, as Claude Code writes
  // it. When present, the 1-hour portion is billed at 2x base input and the
  // 5-minute portion at 1.25x; when absent, the whole total uses the 5-minute
  // rate (see cacheCreationCost).
  cache_creation?: {
    ephemeral_1h_input_tokens?: number;
    ephemeral_5m_input_tokens?: number;
  };
  output_tokens_details?: {
    thinking_tokens?: number;
  };
  speed?: string;
  inference_geo?: string;
}

/**
 * Split cache-creation cost and token counts between 1-hour (2x base input)
 * and 5-minute (1.25x base input) writes when the usage record carries them.
 */
export function cacheCreationCostSplit(
  tokens: TokenUsage,
  pricing: ModelPricing,
): { cost5m: number; cost1h: number; tokens5m: number; tokens1h: number } {
  const fiveMRate = pricing.cache_creation_input_token_cost;
  const split = tokens.cache_creation;
  const oneH = Math.max(0, split?.ephemeral_1h_input_tokens || 0);
  const fiveMExplicit = split?.ephemeral_5m_input_tokens;
  // Total is the max of the flat field and the split's sum, so a record that
  // carries only one of the two shapes is still priced fully.
  const total = Math.max(
    tokens.cache_creation_input_tokens || 0,
    oneH + Math.max(0, fiveMExplicit || 0),
  );
  if (total <= 0) {
    return { cost5m: 0, cost1h: 0, tokens5m: 0, tokens1h: 0 };
  }
  const tokens5m = fiveMExplicit != null ? Math.max(0, fiveMExplicit) : Math.max(0, total - oneH);
  const tokens1h = Math.max(0, oneH);
  if (fiveMRate == null) {
    return { cost5m: 0, cost1h: 0, tokens5m, tokens1h };
  }
  const oneHRate = pricing.cache_creation_1h_input_token_cost ?? fiveMRate;
  return {
    cost5m: tokens5m * fiveMRate,
    cost1h: tokens1h * oneHRate,
    tokens5m,
    tokens1h,
  };
}

/**
 * Cost of the cache-write (cache_creation) tokens, splitting the 1-hour and
 * 5-minute TTL portions when the usage record carries them
 * (usage.cache_creation.ephemeral_1h/5m). Claude bills a 1-hour write at 2x
 * base input versus the 5-minute write's 1.25x, so lumping both at the 5-minute
 * rate under-counts any 1-hour writes. Falls back to the 5-minute rate for the
 * whole total when the split (or the 1-hour rate) is unavailable — matching
 * Claude Code's default 5-minute writes and every older/proxy log.
 */
function cacheCreationCost(tokens: TokenUsage, pricing: ModelPricing): number {
  const { cost5m, cost1h } = cacheCreationCostSplit(tokens, pricing);
  return cost5m + cost1h;
}

/**
 * Multiplier for Anthropic Fast Mode (2x) and US/EU regional inference (1.1x)
 * on direct Anthropic inference. Returns 1 when not applicable.
 */
export function claudePricingMultiplier(tokens: TokenUsage, modelName?: string): number {
  if (pricingBackend !== 'anthropic') return 1;
  if (modelName && !/claude|sonnet|opus|haiku|fable|mythos/i.test(modelName)) {
    return 1;
  }
  let mult = 1;
  if (tokens.speed === 'fast') {
    mult *= 2;
  }
  if (tokens.inference_geo === 'us' || tokens.inference_geo === 'eu') {
    mult *= 1.1;
  }
  return mult;
}

const MILL = 1_000_000;

// =====================================================================
// Anthropic / Claude pricing
// Verified 2026-05-21 — https://platform.claude.com/docs/en/about-claude/pricing
//
// Cache pricing follows Anthropic's standard multipliers vs base input price,
// except where a model-specific rate below says otherwise:
//   - 5-minute cache write : 1.25x base input  (what Claude Code writes by default)
//   - 1-hour cache write   : 2.00x base input  (used when a 1h TTL is requested)
//   - cache read (hit)     : 0.10x base input
// `cache_creation_input_token_cost` below is the 5-minute write rate;
// `cache_creation_1h_input_token_cost` is the 1-hour write rate. When a log
// record carries the TTL split (usage.cache_creation.ephemeral_1h/5m), each
// portion is billed at its own rate; otherwise the whole cache-write total
// falls back to the 5-minute rate (what Claude Code writes by default).
// =====================================================================

// Fable 5.2 / Mythos 5.2 — frontier tier ($8 / $40), verified 2026-11-30.
// Standard direct API rates: https://platform.claude.com/docs/en/about-claude/pricing
const FABLE_5_2: ModelPricing = {
  input_cost_per_token: 8 / MILL,
  output_cost_per_token: 40 / MILL,
  cache_creation_input_token_cost: 10 / MILL,
  cache_creation_1h_input_token_cost: 16 / MILL,
  cache_read_input_token_cost: 0.2 / MILL,
};

// Fable 5.1 / Mythos 5.1 — frontier tier ($10 / $50), verified 2026-09-06.
// Cache reads are the model-specific exception: 0.025x input ($0.25/MTok).
// https://platform.claude.com/docs/en/models/fable-5-1/overview
const FABLE_5_1: ModelPricing = {
  input_cost_per_token: 10 / MILL,
  output_cost_per_token: 50 / MILL,
  cache_creation_input_token_cost: 12.5 / MILL,
  cache_creation_1h_input_token_cost: 20 / MILL,
  cache_read_input_token_cost: 0.25 / MILL,
};

// Fable 5 / Mythos 5 — frontier tier ($10 / $50), verified 2026-06-09
// https://platform.claude.com/docs/en/about-claude/pricing
const FABLE_5: ModelPricing = {
  input_cost_per_token: 10 / MILL,
  output_cost_per_token: 50 / MILL,
  cache_creation_input_token_cost: 12.5 / MILL,
  cache_creation_1h_input_token_cost: 20 / MILL,
  cache_read_input_token_cost: 1 / MILL,
};

// Opus 4.5 / 4.6 / 4.7 / 4.8 — current Opus tier ($5 / $25)
const OPUS_CURRENT: ModelPricing = {
  input_cost_per_token: 5 / MILL,
  output_cost_per_token: 25 / MILL,
  cache_creation_input_token_cost: 6.25 / MILL,
  cache_creation_1h_input_token_cost: 10 / MILL,
  cache_read_input_token_cost: 0.5 / MILL,
};

// Opus 5.5 — verified 2026-09-30 against the official pricing table.
// https://platform.claude.com/docs/en/about-claude/pricing
// Cache reads are 0.05x input, not the older Opus tier's 0.1x.
const OPUS_55: ModelPricing = {
  input_cost_per_token: 4 / MILL,
  output_cost_per_token: 20 / MILL,
  cache_creation_input_token_cost: 5 / MILL,
  cache_creation_1h_input_token_cost: 8 / MILL,
  cache_read_input_token_cost: 0.2 / MILL,
};

// Opus 4 / 4.1 — legacy Opus tier ($15 / $75)
const OPUS_LEGACY: ModelPricing = {
  input_cost_per_token: 15 / MILL,
  output_cost_per_token: 75 / MILL,
  cache_creation_input_token_cost: 18.75 / MILL,
  cache_creation_1h_input_token_cost: 30 / MILL,
  cache_read_input_token_cost: 1.5 / MILL,
};

// Sonnet 3.5 / 4 / 4.5 / 4.6 — Sonnet tier ($3 / $15, <=200K context)
const SONNET: ModelPricing = {
  input_cost_per_token: 3 / MILL,
  output_cost_per_token: 15 / MILL,
  cache_creation_input_token_cost: 3.75 / MILL,
  cache_creation_1h_input_token_cost: 6 / MILL,
  cache_read_input_token_cost: 0.3 / MILL,
};

// Sonnet 5 standard direct API rates.
const SONNET_5: ModelPricing = {
  ...priced(2, 10, 0.20, 2.5),
  cache_creation_1h_input_token_cost: 4 / MILL,
};

// Sonnet 5.5 after the 2026-10-07 cache-read price cut.
// https://platform.claude.com/docs/en/about-claude/pricing
const SONNET_55: ModelPricing = {
  input_cost_per_token: 2 / MILL,
  output_cost_per_token: 10 / MILL,
  cache_creation_input_token_cost: 2.5 / MILL,
  cache_creation_1h_input_token_cost: 4 / MILL,
  cache_read_input_token_cost: 0.1 / MILL,
};

// Haiku 5.5 — verified 2026-11-30 (<=100K standard tier: $0.10 / $0.50).
const HAIKU_55: ModelPricing = {
  input_cost_per_token: 0.1 / MILL,
  output_cost_per_token: 0.5 / MILL,
  cache_creation_input_token_cost: 0.125 / MILL,
  cache_creation_1h_input_token_cost: 0.2 / MILL,
  cache_read_input_token_cost: 0.01 / MILL,
};

// Haiku 4.5 ($1 / $5)
const HAIKU_45: ModelPricing = {
  input_cost_per_token: 1 / MILL,
  output_cost_per_token: 5 / MILL,
  cache_creation_input_token_cost: 1.25 / MILL,
  cache_creation_1h_input_token_cost: 2 / MILL,
  cache_read_input_token_cost: 0.1 / MILL,
};

// Haiku 3.5 ($0.80 / $4) — retired, kept for historical logs
const HAIKU_35: ModelPricing = {
  input_cost_per_token: 0.8 / MILL,
  output_cost_per_token: 4 / MILL,
  cache_creation_input_token_cost: 1.0 / MILL,
  cache_creation_1h_input_token_cost: 1.6 / MILL,
  cache_read_input_token_cost: 0.08 / MILL,
};

// AWS Bedrock in-region, on-demand pricing (USD per 1M tokens).
//
// The Bedrock table also publishes batch prices. Claude Code's normal
// pay-as-you-go inference is not batch inference, so only the standard input /
// output rates and the cache rates are used here.
const BEDROCK_FABLE_5_2: ModelPricing = {
  input_cost_per_token: 8.8 / MILL,
  output_cost_per_token: 44 / MILL,
  cache_creation_input_token_cost: 11 / MILL,
  cache_creation_1h_input_token_cost: 17.6 / MILL,
  cache_read_input_token_cost: 0.22 / MILL,
};

const BEDROCK_OPUS_5: ModelPricing = {
  input_cost_per_token: 5.5 / MILL,
  output_cost_per_token: 27.5 / MILL,
  cache_creation_input_token_cost: 6.875 / MILL,
  cache_creation_1h_input_token_cost: 11 / MILL,
  cache_read_input_token_cost: 0.55 / MILL,
};

// Standard Opus 5.5 rates with Bedrock's documented 10% regional premium.
// https://platform.claude.com/docs/en/about-claude/pricing#cloud-platform-pricing
const BEDROCK_OPUS_55: ModelPricing = {
  input_cost_per_token: 4.4 / MILL,
  output_cost_per_token: 22 / MILL,
  cache_creation_input_token_cost: 5.5 / MILL,
  cache_creation_1h_input_token_cost: 8.8 / MILL,
  cache_read_input_token_cost: 0.22 / MILL,
};

// AWS Bedrock Claude Sonnet 4.5 / 4.6 in-region, on-demand pricing.
const BEDROCK_SONNET_45_PLUS: ModelPricing = {
  input_cost_per_token: 3.3 / MILL,
  output_cost_per_token: 16.5 / MILL,
  cache_creation_input_token_cost: 4.125 / MILL,
  cache_creation_1h_input_token_cost: 6.6 / MILL,
  cache_read_input_token_cost: 0.33 / MILL,
};

// Sonnet 5's $2/$10 launch promotion ended on 2026-08-31. The standard
// in-region rates now match the Sonnet 4.5/4.6 tier.
const BEDROCK_SONNET_5: ModelPricing = {
  input_cost_per_token: 3.3 / MILL,
  output_cost_per_token: 16.5 / MILL,
  cache_creation_input_token_cost: 4.125 / MILL,
  cache_creation_1h_input_token_cost: 6.6 / MILL,
  cache_read_input_token_cost: 0.33 / MILL,
};

// Sonnet 5.5 standard prices with the documented 10% regional premium.
const BEDROCK_SONNET_55: ModelPricing = {
  input_cost_per_token: 2.2 / MILL,
  output_cost_per_token: 11 / MILL,
  cache_creation_input_token_cost: 2.75 / MILL,
  cache_creation_1h_input_token_cost: 4.4 / MILL,
  cache_read_input_token_cost: 0.11 / MILL,
};

const BEDROCK_HAIKU_55: ModelPricing = {
  input_cost_per_token: 0.11 / MILL,
  output_cost_per_token: 0.55 / MILL,
  cache_creation_input_token_cost: 0.1375 / MILL,
  cache_creation_1h_input_token_cost: 0.22 / MILL,
  cache_read_input_token_cost: 0.011 / MILL,
};

const BEDROCK_HAIKU_45: ModelPricing = {
  input_cost_per_token: 1.1 / MILL,
  output_cost_per_token: 5.5 / MILL,
  cache_creation_input_token_cost: 1.375 / MILL,
  cache_creation_1h_input_token_cost: 2.2 / MILL,
  cache_read_input_token_cost: 0.11 / MILL,
};

/**
 * Resolve the user-supplied Claude model label to an AWS Bedrock model family.
 *
 * Claude Code may log a short model name (`claude-sonnet-5`) even when the
 * request was routed through Bedrock. Bedrock itself may expose a regional
 * inference-profile prefix such as `us.anthropic.`. In the explicit Bedrock
 * mode both forms must use the same in-region table.
 */
function getBedrockPricing(modelName: string): ModelPricing | null {
  const name = modelName
    .toLowerCase()
    .replace(/\[[^\]]*\]\s*$/, '')
    .replace(/^(?:(?:global|us|eu|apac|in)\.)?anthropic[./]/, '')
    // Some integrations display the version separator as "." or "_", while
    // Claude Code's native IDs use "-". Treat those labels as the same
    // Bedrock model family so pricing is not silently reduced to Anthropic's
    // generic Sonnet fallback.
    .replace(/[._]/g, '-')
    .replace(/\s+/g, '-');

  if (/(?:^|-)(?:fable|mythos)-5-2(?:-|$)/.test(name)) {
    return BEDROCK_FABLE_5_2;
  }
  if (/(?:^|-)opus-5-5(?:-|$)/.test(name)) {
    return BEDROCK_OPUS_55;
  }
  if (name.includes('claude-opus-5') || name.includes('opus-5')) {
    return BEDROCK_OPUS_5;
  }
  if (
    name.includes('claude-opus-4-8') ||
    name.includes('claude-opus-4-7') ||
    name.includes('claude-opus-4-6') ||
    name.includes('claude-opus-4-5') ||
    name.includes('opus-4-8') ||
    name.includes('opus-4-7') ||
    name.includes('opus-4-6') ||
    name.includes('opus-4-5')
  ) {
    return BEDROCK_OPUS_5;
  }
  if (/(?:^|-)sonnet-5-5(?:-|$)/.test(name)) {
    return BEDROCK_SONNET_55;
  }
  if (name.includes('claude-sonnet-5') || name.includes('sonnet-5')) {
    return BEDROCK_SONNET_5;
  }
  if (name.includes('claude-sonnet-4-6') || name.includes('claude-sonnet-4-5')) {
    return BEDROCK_SONNET_45_PLUS;
  }
  if (/(?:^|-)haiku-5-5(?:-|$)/.test(name)) {
    return BEDROCK_HAIKU_55;
  }
  if (name.includes('claude-haiku-4-5') || name.includes('haiku-4-5') || name.includes('haiku-4.5')) {
    return BEDROCK_HAIKU_45;
  }
  return null;
}

/**
 * Build pricing for non-Anthropic providers, which usually only publish an
 * input price, an output price, and an optional discounted "cached input" price.
 * @param inputPerM       Input price per 1M tokens (USD)
 * @param outputPerM      Output price per 1M tokens (USD)
 * @param cachedInputPerM Cached/'cache hit' input price per 1M tokens (USD).
 *                        Defaults to 10% of the input price when omitted.
 * @param cacheWritePerM  Cache-write price per 1M tokens (USD). Most providers
 *                        do not expose a separate write rate, so it defaults to
 *                        the ordinary input price.
 */
function priced(
  inputPerM: number,
  outputPerM: number,
  cachedInputPerM?: number,
  cacheWritePerM?: number,
): ModelPricing {
  return {
    input_cost_per_token: inputPerM / MILL,
    output_cost_per_token: outputPerM / MILL,
    cache_creation_input_token_cost:
      (cacheWritePerM != null ? cacheWritePerM : inputPerM) / MILL,
    cache_read_input_token_cost: (cachedInputPerM != null ? cachedInputPerM : inputPerM * 0.1) / MILL,
  };
}

// GPT-6.3 Astra Standard, short context, verified 2026-12-12.
// The 30-minute write rate applies only to explicit cache writes in proxy
// logs. Codex records cached reads as a subset of input.
// https://developers.openai.com/api/docs/models/gpt-6.3-astra
const GPT_63_ASTRA = priced(8, 40, 0.4, 10);

// GPT-6 Astra Standard, short-context rates. Inputs above 272K receive a
// request-wide long-context uplift, but the Codex aggregate index cannot prove
// that per-request threshold, so the existing API-equivalent view deliberately
// excludes it as an unavailable request-level surcharge.
// https://developers.openai.com/api/docs/models/gpt-6-astra
const GPT_62_ASTRA = priced(8, 40, 0.4, 10);
const GPT_62_SOL = priced(2, 10, 0.1, 2.5);
const GPT_61_TERRA = priced(1, 5, 0.05, 1.25);
const GPT_6_ASTRA = priced(10, 50, 1, 12.5);

// Standard short-context prices verified 2026-09-30. Keep Sol generations
// separate: GPT-6.1 Sol cached input is 5% of base, GPT-6 Sol is 10%.
// https://developers.openai.com/api/docs/models/gpt-6.1-sol
// https://developers.openai.com/api/docs/models/gpt-6-sol
// https://developers.openai.com/api/docs/models/gpt-6-luna
// As for Astra, aggregate data cannot prove request-level long-context,
// Fast/Batch/Flex or regional surcharges; these are not invented here.
const GPT_61_SOL = priced(2, 10, 0.1, 2.5);
const GPT_6_SOL = priced(2, 10, 0.2, 2.5);
const GPT_6_LUNA = priced(0.1, 0.5, 0.01, 0.125);

// =====================================================================
// Non-Claude reference pricing (USD per 1M tokens)
// Last checked 2026-05. OpenAI / Gemini / DeepSeek from vendor docs; Chinese
// models converted from published RMB prices at ~7.2 RMB/USD and are approximate
// — treat these as estimates and re-verify before relying on them.
// =====================================================================
const GEMINI_36_FLASH_STANDARD = priced(1.50, 7.50, 0.15);
const GEMINI_37_FLASH_STANDARD = priced(1.50, 7.50, 0.15);
const GEMINI_38_FLASH_STANDARD = priced(1.50, 7.50, 0.15);
const GEMINI_4_CARBON_STANDARD = priced(4, 20, 0.20);
const GEMINI_4_ARGON_STANDARD = priced(4, 20, 0.20);

const DEEPSEEK_FLASH_REFERENCE = priced(0.30, 1.20, 0.006);
const DEEPSEEK_PRO_REFERENCE = priced(1.32, 3.96, 0.044);

const OPENAI_PRICING: Record<string, ModelPricing> = {
  // --- OpenAI --- https://developers.openai.com/api/docs/pricing
  'gpt-6.3-astra': GPT_63_ASTRA,
  'openai/gpt-6.3-astra': GPT_63_ASTRA,
  'gpt-6.2-astra': GPT_62_ASTRA,
  'openai/gpt-6.2-astra': GPT_62_ASTRA,
  'gpt-6.2-sol': GPT_62_SOL,
  'openai/gpt-6.2-sol': GPT_62_SOL,
  'gpt-6.1-terra': GPT_61_TERRA,
  'openai/gpt-6.1-terra': GPT_61_TERRA,
  'gpt-6-astra': GPT_6_ASTRA,
  // Common proxy-qualified spelling; the official API model id remains the
  // unprefixed `gpt-6-astra` above.
  'openai/gpt-6-astra': GPT_6_ASTRA,
  'gpt-6.1-sol': GPT_61_SOL,
  'openai/gpt-6.1-sol': GPT_61_SOL,
  'gpt-6-sol': GPT_6_SOL,
  'openai/gpt-6-sol': GPT_6_SOL,
  'gpt-6-luna': GPT_6_LUNA,
  'openai/gpt-6-luna': GPT_6_LUNA,
  // GPT-5.6 Codex tiers — verified 2026-08-22 against the official model
  // catalog. These exact entries are also used by the weekly API-equivalent
  // value audit; unknown Codex model labels are intentionally not inferred.
  'gpt-5.6-sol': priced(5, 30, 0.5),
  'gpt-5.6-terra': priced(2, 12, 0.2),
  'gpt-5.6-luna': priced(0.2, 1.2, 0.02),
  'gpt-5.5': priced(5, 30, 0.5),
  'gpt-5.4': priced(2.5, 15, 0.25),
  'gpt-5.4-mini': priced(0.75, 4.5, 0.075),
  'openai/gpt-5.4-mini': priced(0.75, 4.5, 0.075),
  'gpt-5.4-nano': priced(0.2, 1.25, 0.02),
  'openai/gpt-5.4-nano': priced(0.2, 1.25, 0.02),
  // Standard text rates, including published rates retained for retired Codex IDs.
  'gpt-5.3-codex': priced(1.75, 14, 0.175),
  'gpt-5.2-codex': priced(1.75, 14, 0.175),
  'gpt-5.2': priced(1.75, 14, 0.175),
  'gpt-5.1-codex': priced(1.25, 10, 0.125),
  'gpt-5.1-codex-max': priced(1.25, 10, 0.125),
  'gpt-5.1-codex-mini': priced(0.25, 2, 0.025),
  'gpt-5.1': priced(1.25, 10, 0.125),
  'gpt-5-codex': priced(1.25, 10, 0.125),
  'codex-mini-latest': priced(1.5, 6, 0.375),
  'gpt-5': priced(1.25, 10, 0.125),
  'gpt-5-mini': priced(0.25, 2, 0.025),
  'gpt-5-nano': priced(0.05, 0.4, 0.005),
  'gpt-4.1': priced(2, 8, 0.5),
  'gpt-4.1-mini': priced(0.4, 1.6, 0.1),
  'gpt-4.1-nano': priced(0.1, 0.4, 0.025),
  'gpt-4o': priced(2.5, 10, 1.25),
  'gpt-4o-mini': priced(0.15, 0.6, 0.075),
  'o3': priced(2, 8, 0.5),
  'o4-mini': priced(1.1, 4.4, 0.275),
};

const GOOGLE_PRICING: Record<string, ModelPricing> = {
  // --- Google Gemini --- https://ai.google.dev/gemini-api/docs/pricing
  // Gemini 4 models use standard list rates (Carbon/Argon intro promo $2/$10/$0.10 through 2026-11-30;
  // standard $4/$20/$0.20 from 2026-12-01) with 95% implicit context caching discount.
  'gemini-4-carbon': GEMINI_4_CARBON_STANDARD,
  'gemini-4-argon': GEMINI_4_ARGON_STANDARD,
  'gemini-4-neon': priced(3, 15, 0.15),
  'gemini-4-hydrogen': priced(1.5, 7.5, 0.075),
  // Gemini Helium — released 2026-12-18, Standard list rates ($1.50 / $7.50 / $0.075 per 1M;
  // output includes thinking). https://aistudio.google.com/docs/pricing#gemini-helium
  // https://antigravity.google/docs/models/
  'gemini-helium': priced(1.5, 7.5, 0.075),
  'gemini-3.8-flash': GEMINI_38_FLASH_STANDARD,
  'gemini-3.7-flash': GEMINI_37_FLASH_STANDARD,
  'gemini-3.6-flash': GEMINI_36_FLASH_STANDARD,
  'gemini-3.1-flash-lite': priced(0.25, 1.50, 0.025),
  // <=200K context tier
  'gemini-3.1-pro-preview': priced(2, 12, 0.2),
  'gemini-3.1-pro': priced(2, 12, 0.2),
  'gemini-2.5-pro': priced(1.25, 10, 0.125),
  'gemini-2.5-flash': priced(0.3, 2.5, 0.03),
  'gemini-2.5-flash-lite': priced(0.1, 0.4, 0.01),
  'gemini-2.0-flash': priced(0.1, 0.4, 0.025),
};

const NON_CLAUDE_PRICING: Record<string, ModelPricing> = {
  ...OPENAI_PRICING,
  ...GOOGLE_PRICING,

  // --- DeepSeek --- https://api-docs.deepseek.com/quick_start/pricing/
  // Legacy chat/reasoner references are retained for past logs. The current
  // models use published peak rates as a single reference because aggregates
  // do not identify the billing window or the applicable holiday calendar.
  'deepseek-chat': priced(0.435, 0.87, 0.003625),
  'deepseek-reasoner': priced(0.435, 0.87, 0.003625),
  'deepseek-v4-pro': DEEPSEEK_PRO_REFERENCE,
  'deepseek-v4-pro-0813': DEEPSEEK_PRO_REFERENCE,
  'deepseek-flash': DEEPSEEK_FLASH_REFERENCE,
  'deepseek-v4.1-flash': DEEPSEEK_FLASH_REFERENCE,
  'deepseek-v4.1-flash-1017': DEEPSEEK_FLASH_REFERENCE,
  'deepseek-v4-flash-vision-exp': DEEPSEEK_FLASH_REFERENCE,
  'deepseek-v4-flash': DEEPSEEK_FLASH_REFERENCE,
  'deepseek-v4-flash-0731': priced(0.14, 0.28, 0.0028),

  // --- Moonshot / Kimi --- https://platform.kimi.ai/docs/pricing/chat
  'kimi-k3.1-pro': priced(2, 10, 0.20, 2),
  'kimi-k3.1-pro-highspeed': priced(4, 20, 0.20, 4),
  'kimi-k3': priced(3, 15, 0.30, 3),
  'kimi-k2.7-code': priced(0.95, 4.0, 0.19),
  'kimi-k2-6': priced(0.95, 4.0, 0.16),
  'kimi-k2-5': priced(0.6, 2.5),
  'kimi-k2': priced(0.6, 2.5),
  'moonshot-v1-128k': priced(0.6, 2.5),

  // --- Zhipu GLM ---
  // GLM-5.x models use official USD pricing from z.ai (the global API channel);
  // older models are approximate, converted from published RMB pricing at ~7.2 RMB/USD.
  // https://docs.z.ai/guides/overview/pricing
  'glm-5.4': priced(1.40, 4.40, 0.26),
  'glm-5.3': priced(1.40, 4.40, 0.26),
  'glm-5.3-flash': priced(0.15, 0.50, 0.03),
  'glm-5.3-flashx': priced(0.37, 1.25, 0.075),
  'glm-5.2': priced(1.40, 4.40, 0.26),
  'glm-5.1': priced(1.40, 4.40, 0.26),
  'glm-5': priced(1, 3.2, 0.20),
  'glm-4.7': priced(0.6, 2.2, 0.11),
  'glm-4.6': priced(0.6, 2.2, 0.11),
  'glm-4.5': priced(0.6, 2.2),
  'glm-4.5-air': priced(0.2, 1.1),

  // --- MiniMax --- https://platform.minimax.io/subscribe/token-plan
  // M3 uses the published standard price after the permanent reduction (≤512K).
  'minimax-m3': priced(0.30, 1.20, 0.06),
  'minimax-m2.7': priced(0.30, 1.20, 0.06, 0.375),
  'minimax-m2.7-highspeed': priced(0.60, 2.40, 0.06, 0.375),

  // --- Xiaomi MiMo --- https://mimo.mi.com/docs/price
  'mimo-v2.6-pro': priced(0.435, 0.87, 0.0036),
  'mimo-v2.6-pro-ultraspeed': priced(4.35, 8.7, 0.036),
  'mimo-v2.6-flash': priced(0.14, 0.28, 0.0028),
  'mimo-v2.5': priced(0.14, 0.28, 0.0028),
  'mimo-v2.5-pro': priced(0.435, 0.87, 0.0036),

  // --- Alibaba Qwen ---
  // Published USD Global deployment rates, using the shortest prompt tier.
  // https://www.alibabacloud.com/help/en/model-studio/model-pricing
  'qwen3.8-flash': priced(0.113, 0.382, 0.014, 0.177),
  'qwen3.7-flash': priced(0.028, 0.110, 0.0056),
  'qwen3.7-plus': priced(0.276, 1.101, 0.0552),
  'qwen3.6-flash': priced(0.165, 0.99, 0.033),
  'qwen3.6-plus': priced(0.276, 1.651, 0.0552),
  // Qwen 3.5 models use international region USD pricing;
  // older models are approximate, converted from RMB (DashScope, <=32K tier).
  'qwen3.5-flash': priced(0.10, 0.40),
  'qwen3.5-plus': priced(0.40, 2.40),
  'qwen-max': priced(0.35, 1.39),
  'qwen-plus': priced(0.11, 0.67),
  'qwen-turbo': priced(0.042, 0.083),
  'qwen-long': priced(0.069, 0.278),

  // --- Tencent Hy3 --- via OpenRouter (global API channel)
  'hy4': priced(0.834, 2.501, 0.042),
  'hy3': priced(0.0825, 0.33, 0.02063),
  'hy3-preview': priced(0.063, 0.21, 0.029),

  // --- StepFun / 阶跃星辰 --- global USD pricing via OpenRouter
  'step-5': priced(1, 2.70, 0.10),
  'step-5-preview': priced(1, 2.70, 0.10),
  'step-3.7-flash': priced(0.20, 1.15, 0.04),
  'step-3.5-flash': priced(0.10, 0.30, 0.02),
};

// Exact model-id -> pricing map. Both dated snapshots and short aliases are listed
// so direct lookups stay fast; anything not listed is resolved by getModelPricing()'s
// family-aware fallback below.
const CLAUDE_PRICING: Record<string, ModelPricing> = {
  // Claude Fable 5.2 / Mythos 5.2 (2026-11)
  'claude-fable-5-2': FABLE_5_2,
  'claude-mythos-5-2': FABLE_5_2,
  'anthropic/claude-fable-5-2': FABLE_5_2,
  'anthropic/claude-mythos-5-2': FABLE_5_2,

  // Claude Fable 5.1 / Mythos 5.1 (2026-09) — reduced cache-read rate.
  'claude-fable-5-1': FABLE_5_1,
  'claude-mythos-5-1': FABLE_5_1,

  // Claude Fable 5 / Mythos 5 (2026-06) — frontier tier
  'claude-fable-5': FABLE_5,
  'claude-mythos-5': FABLE_5,

  // Claude Opus 5 — same current-Opus tier rate, verified 2026-07-28.
  'claude-opus-5': OPUS_CURRENT,

  // Claude Opus 5.5 has its own lower rates; do not alias it to Opus 5.
  'claude-opus-5-5': OPUS_55,
  'anthropic/claude-opus-5-5': OPUS_55,

  // Claude Opus 4.8 / 4.7 / 4.6 — current Opus tier rate, verified 2026-06-09
  // against the official pricing page ($5 / $25 / $6.25 / $0.5 per MTok).
  'claude-opus-4-8': OPUS_CURRENT,
  'claude-opus-4-7': OPUS_CURRENT,
  'claude-opus-4-6': OPUS_CURRENT,

  // Claude Opus 4.5 (2025-11)
  'claude-opus-4-5-20251101': OPUS_CURRENT,
  'claude-opus-4-5': OPUS_CURRENT,

  // Claude Opus 4.1 (2025-08-05)
  'claude-opus-4-1-20250805': OPUS_LEGACY,
  'claude-opus-4-1': OPUS_LEGACY,

  // Claude Opus 4 (2025-05-14)
  'claude-opus-4-20250514': OPUS_LEGACY,

  // The introductory $2/$10 rate became the direct API standard.
  'claude-sonnet-5': SONNET_5,
  'anthropic/claude-sonnet-5': SONNET_5,

  // Sonnet 5.5 is a dedicated rate, not a generic Sonnet fallback.
  'claude-sonnet-5-5': SONNET_55,
  'anthropic/claude-sonnet-5-5': SONNET_55,

  // Claude Sonnet 4.6
  'claude-sonnet-4-6': SONNET,

  // Claude Sonnet 4.5 (2025-09-29)
  'claude-sonnet-4-5-20250929': SONNET,
  'claude-sonnet-4-5': SONNET,

  // Claude Sonnet 4 (2025-05-14)
  'claude-sonnet-4-20250514': SONNET,

  // Claude Sonnet 3.5 (2024-10-22)
  'claude-3-5-sonnet-20241022': SONNET,

  // Claude Haiku 5.5 (2026-11)
  'claude-haiku-5-5': HAIKU_55,
  'anthropic/claude-haiku-5-5': HAIKU_55,

  // Claude Haiku 4.5 (2025-10)
  'claude-haiku-4-5-20251001': HAIKU_45,
  'claude-haiku-4-5': HAIKU_45,

  // Claude Haiku 3.5 (2024-10-22) — retired
  'claude-3-5-haiku-20241022': HAIKU_35,
};

const MODEL_PRICING: Record<string, ModelPricing> = {
  ...CLAUDE_PRICING,
  ...NON_CLAUDE_PRICING,
};

/** Native text model IDs and explicit aliases only. Return fresh lists so
 * callers cannot mutate rates or mix in runtime overrides and proxy vendors. */
export function getBuiltInModelIds() {
  const anthropic = Object.keys(CLAUDE_PRICING);
  return {
    anthropic,
    'aws-bedrock-in-region': anthropic.filter(id => getBedrockPricing(id) !== null),
    openai: Object.keys(OPENAI_PRICING),
    google: Object.keys(GOOGLE_PRICING),
  };
}

// Runtime pricing overrides fetched on demand from LiteLLM's public pricing
// dataset (see fetchLatestPricing). These take precedence over the built-in
// table, letting users pull fresh prices without waiting for an extension update.
interface CustomModelWildcardRule {
  prefix: string;
  pricing: ModelPricing;
}

let runtimePricingOverrides: Record<string, ModelPricing> = Object.create(null);
let customModelPricingOverrides: Record<string, ModelPricing> = Object.create(null);
let customModelPricingWildcards: CustomModelWildcardRule[] = [];
let customModelPricingCount = 0;
let customModelPricingRaw = '';
let lastPricingFetch: { time: number; count: number } | null = null;
let activePricingFetch: Promise<{ updated: number }> | null = null;

function buildCustomWildcards(overrides: Record<string, ModelPricing>): CustomModelWildcardRule[] {
  const rules: CustomModelWildcardRule[] = [];
  for (const [key, pricing] of Object.entries(overrides)) {
    if (!key.endsWith('*')) continue;
    rules.push({
      prefix: key.slice(0, -1).toLowerCase(),
      pricing,
    });
  }
  rules.sort((a, b) => b.prefix.length - a.prefix.length);
  return rules;
}

function resolveCustomModelPricing(candidates: readonly string[]): ModelPricing | null {
  for (const candidate of candidates) {
    if (Object.prototype.hasOwnProperty.call(customModelPricingOverrides, candidate)) {
      return customModelPricingOverrides[candidate];
    }
  }
  if (customModelPricingWildcards.length > 0) {
    for (const candidate of candidates) {
      const normalized = candidate.trim().toLowerCase();
      if (!normalized) continue;
      for (const rule of customModelPricingWildcards) {
        if (normalized.startsWith(rule.prefix)) {
          return rule.pricing;
        }
      }
    }
  }
  return null;
}

/** Apply validated user custom model rates; invalid JSON fails closed to empty. */
export function setCustomModelPricing(
  raw: string,
): { ok: true; count: number } | { ok: false; error: string } {
  const normalized = typeof raw === 'string' ? raw.trim() : '';
  const result = parseCustomModelPricing(normalized);
  if (!result.ok) {
    if (customModelPricingCount > 0 || customModelPricingRaw !== '') {
      customModelPricingOverrides = Object.create(null);
      customModelPricingWildcards = [];
      customModelPricingCount = 0;
      customModelPricingRaw = '';
      pricingRevision += 1;
    }
    return result;
  }
  if (normalized !== customModelPricingRaw || result.count !== customModelPricingCount) {
    customModelPricingOverrides = result.overrides;
    customModelPricingWildcards = buildCustomWildcards(result.overrides);
    customModelPricingCount = result.count;
    customModelPricingRaw = normalized;
    pricingRevision += 1;
  }
  return { ok: true, count: result.count };
}

/** Number of currently active custom model pricing entries. */
export function getCustomModelPricingCount(): number {
  return customModelPricingCount;
}

/**
 * Resolve pricing for an unknown model id by detecting its family.
 *
 * Vendors ship new dated snapshots frequently, so a hardcoded table always lags.
 * Rather than charging every unknown model the wrong rate, map by family to a
 * sensible current model of that family.
 *
 * @returns pricing + a human-readable family label, or null if no family matched
 */
function inferPricingByFamily(modelName: string): { pricing: ModelPricing; family: string; external?: boolean } | null {
  const name = modelName.toLowerCase();

  // --- Anthropic / Claude ---
  if (name.includes('fable') || name.includes('mythos')) {
    if (/\b(?:fable|mythos)[._ -]+5[._ -]+2(?:\b|[._ -])/.test(name)) {
      return { pricing: FABLE_5_2, family: 'Fable 5.2 (frontier tier)', external: false };
    }
    if (/\b(?:fable|mythos)[._ -]+5[._ -]+1(?:\b|[._ -])/.test(name)) {
      return { pricing: FABLE_5_1, family: 'Fable 5.1 (frontier tier)', external: false };
    }
    return { pricing: FABLE_5, family: 'Fable 5 (frontier tier)', external: false };
  }
  if (name.includes('haiku')) {
    if (/\bhaiku[._ -]+5[._ -]+5(?:\b|[._ -])/.test(name)) {
      return { pricing: HAIKU_55, family: 'Haiku 5.5', external: false };
    }
    if (name.includes('haiku-3') || name.includes('-3-5-haiku') || name.includes('-3-haiku')) {
      return { pricing: HAIKU_35, family: 'Haiku 3.5', external: false };
    }
    return { pricing: HAIKU_45, family: 'Haiku 4.5', external: false };
  }
  if (name.includes('opus')) {
    if (/\bopus[._ -]+5[._ -]+5(?:\b|[._ -])/.test(name)) {
      return { pricing: OPUS_55, family: 'Opus 5.5', external: false };
    }
    // Legacy Opus (4 / 4.1) is always in the exact map, so an unknown opus is
    // almost certainly a new-tier model.
    return { pricing: OPUS_CURRENT, family: 'Opus (current tier)', external: false };
  }
  if (name.includes('sonnet')) {
    if (/\bsonnet[._ -]+5[._ -]+5(?:\b|[._ -])/.test(name)) {
      return { pricing: SONNET_55, family: 'Sonnet 5.5', external: false };
    }
    return { pricing: SONNET, family: 'Sonnet', external: false };
  }

  // --- Other providers ---
  if (/\bgpt-6\.2-astra(?:\b|-)/.test(name)) {
    return { pricing: GPT_62_ASTRA, family: 'OpenAI GPT-6.2 Astra', external: true };
  }
  if (/\bgpt-6\.2-sol(?:\b|-)/.test(name)) {
    return { pricing: GPT_62_SOL, family: 'OpenAI GPT-6.2 Sol', external: true };
  }
  if (/\bgpt-6\.1-terra(?:\b|-)/.test(name)) {
    return { pricing: GPT_61_TERRA, family: 'OpenAI GPT-6.1 Terra', external: true };
  }
  if (name.includes('gpt-6-astra')) {
    return { pricing: GPT_6_ASTRA, family: 'OpenAI GPT-6 Astra', external: true };
  }
  if (/\bgpt-6\.1-sol(?:\b|-)/.test(name)) {
    return { pricing: GPT_61_SOL, family: 'OpenAI GPT-6.1 Sol', external: true };
  }
  if (/\bgpt-6-sol(?:\b|-)/.test(name)) {
    return { pricing: GPT_6_SOL, family: 'OpenAI GPT-6 Sol', external: true };
  }
  if (/\bgpt-6-luna(?:\b|-)/.test(name)) {
    return { pricing: GPT_6_LUNA, family: 'OpenAI GPT-6 Luna', external: true };
  }
  if (name.includes('gpt') || /(^|[^a-z])o[1-9]([^a-z]|$)/.test(name)) {
    return { pricing: NON_CLAUDE_PRICING['gpt-5'], family: 'OpenAI GPT', external: true };
  }
  if (name.includes('gemini')) {
    return { pricing: NON_CLAUDE_PRICING['gemini-2.5-flash'], family: 'Google Gemini', external: true };
  }
  if (name.includes('deepseek')) {
    if (name.includes('flash')) {
      return { pricing: NON_CLAUDE_PRICING['deepseek-v4-flash'], family: 'DeepSeek Flash', external: true };
    }
    return { pricing: NON_CLAUDE_PRICING['deepseek-chat'], family: 'DeepSeek', external: true };
  }
  if (name.includes('minimax')) {
    return { pricing: NON_CLAUDE_PRICING['minimax-m3'], family: 'MiniMax', external: true };
  }
  if (name.includes('mimo')) {
    return { pricing: NON_CLAUDE_PRICING['mimo-v2.5-pro'], family: 'Xiaomi MiMo', external: true };
  }
  if (name.includes('kimi') || name.includes('moonshot')) {
    return { pricing: NON_CLAUDE_PRICING['kimi-k2-6'], family: 'Moonshot Kimi', external: true };
  }
  if (name.includes('glm')) {
    if (name.includes('flash') || name.includes('air')) {
      return { pricing: NON_CLAUDE_PRICING['glm-4.5-air'], family: 'Zhipu GLM Air/Flash', external: true };
    }
    if (name.includes('glm-5') || name.includes('5.')) {
      return { pricing: NON_CLAUDE_PRICING['glm-5.2'], family: 'Zhipu GLM-5', external: true };
    }
    return { pricing: NON_CLAUDE_PRICING['glm-4.6'], family: 'Zhipu GLM', external: true };
  }
  if (name.includes('qwen') || name.includes('tongyi')) {
    return { pricing: NON_CLAUDE_PRICING['qwen-plus'], family: 'Alibaba Qwen', external: true };
  }
  if (name.includes('hy3')) {
    return { pricing: NON_CLAUDE_PRICING['hy3-preview'], family: 'Tencent Hy3', external: true };
  }
  if (name.startsWith('step-') || name.includes('/step-')) {
    return { pricing: NON_CLAUDE_PRICING['step-3.7-flash'], family: 'StepFun', external: true };
  }

  return null;
}

interface RatePeriod {
  startsAt: number;
  endsBefore: number | null;
  price: ModelPricing;
}

// Start is inclusive, end is exclusive. A null end represents an open rate.
// Date-only announcements are estimated at UTC midnight. See the rate
// history table and publication links in ARCHITECTURE.md.
const SONNET_55_LAUNCH = Date.parse('2026-09-28');
const SONNET_55_PRICE_CUT = Date.parse('2026-10-07');
const GEMINI_4_LIST_RATE_START = Date.parse('2026-12-01');
const GEMINI_FLASH_LIST_RATE_START = Date.parse('2027-01-01');
const GEMINI_FLASH_INTRODUCTORY = priced(0.75, 3.75, 0.075);
const GEMINI_4_INTRODUCTORY = priced(2, 10, 0.10);

const DATED_REFERENCE_RATES = new Map<ModelPricing, readonly RatePeriod[]>([
  [SONNET_55, [
    { startsAt: SONNET_55_LAUNCH, endsBefore: SONNET_55_PRICE_CUT,
      price: { ...SONNET_55, cache_read_input_token_cost: 0.20 / MILL } },
    { startsAt: SONNET_55_PRICE_CUT, endsBefore: null, price: SONNET_55 },
  ]],
  [BEDROCK_SONNET_55, [
    { startsAt: SONNET_55_LAUNCH, endsBefore: SONNET_55_PRICE_CUT,
      price: { ...BEDROCK_SONNET_55, cache_read_input_token_cost: 0.22 / MILL } },
    { startsAt: SONNET_55_PRICE_CUT, endsBefore: null, price: BEDROCK_SONNET_55 },
  ]],
  [GEMINI_4_CARBON_STANDARD, [
    { startsAt: Date.parse('2026-11-10'), endsBefore: GEMINI_4_LIST_RATE_START, price: GEMINI_4_INTRODUCTORY },
    { startsAt: GEMINI_4_LIST_RATE_START, endsBefore: null, price: GEMINI_4_CARBON_STANDARD },
  ]],
  [GEMINI_4_ARGON_STANDARD, [
    { startsAt: Date.parse('2026-10-13'), endsBefore: GEMINI_4_LIST_RATE_START, price: GEMINI_4_INTRODUCTORY },
    { startsAt: GEMINI_4_LIST_RATE_START, endsBefore: null, price: GEMINI_4_ARGON_STANDARD },
  ]],
  [GEMINI_36_FLASH_STANDARD, [
    { startsAt: Date.parse('2026-07-21'), endsBefore: GEMINI_FLASH_LIST_RATE_START, price: GEMINI_FLASH_INTRODUCTORY },
    { startsAt: GEMINI_FLASH_LIST_RATE_START, endsBefore: null, price: GEMINI_36_FLASH_STANDARD },
  ]],
  [GEMINI_37_FLASH_STANDARD, [
    { startsAt: Date.parse('2026-08-13'), endsBefore: GEMINI_FLASH_LIST_RATE_START, price: GEMINI_FLASH_INTRODUCTORY },
    { startsAt: GEMINI_FLASH_LIST_RATE_START, endsBefore: null, price: GEMINI_37_FLASH_STANDARD },
  ]],
  [GEMINI_38_FLASH_STANDARD, [
    { startsAt: Date.parse('2026-09-02'), endsBefore: GEMINI_FLASH_LIST_RATE_START, price: GEMINI_FLASH_INTRODUCTORY },
    { startsAt: GEMINI_FLASH_LIST_RATE_START, endsBefore: null, price: GEMINI_38_FLASH_STANDARD },
  ]],
]);

// Current API-equivalent estimates can change while a window stays open.
// Track the next UTC rate boundary independently of the display timezone.
const referenceRateStarts = [...new Set([...DATED_REFERENCE_RATES.values()]
  .flatMap(periods => periods.map(period => period.startsAt)))].sort((a, b) => a - b);
let nextReferenceRateStart = referenceRateStarts.find(start => start > Date.now());

function priceInPeriod(periods: readonly RatePeriod[], time: number): ModelPricing | undefined {
  return periods.find(({ startsAt, endsBefore }) =>
    time >= startsAt && (endsBefore === null || time < endsBefore),
  )?.price;
}

function referencePriceAt(rate: ModelPricing, usageTimestamp?: string): ModelPricing {
  const periods = DATED_REFERENCE_RATES.get(rate);
  if (!periods) return rate;
  const usageTime = usageTimestamp === undefined ? NaN : Date.parse(usageTimestamp);
  return priceInPeriod(periods, usageTime) ?? priceInPeriod(periods, Date.now()) ?? rate;
}

/**
 * Classify a model ID recorded in Claude Code logs so the UI can distinguish
 * native Anthropic models from external/gateway/proxy models and fallbacks.
 */
export function classifyClaudeLogModel(
  modelName: string | undefined,
): 'anthropic' | 'external-exact' | 'external-estimated' | 'fallback' {
  if (typeof modelName !== 'string' || !modelName.trim() || modelName === '<unknown>') {
    return 'fallback';
  }
  const base = modelName.replace(/\[[^\]]*\]\s*$/, '').trim();
  if (!base) return 'fallback';
  if (/claude|sonnet|opus|haiku|fable|mythos/i.test(base)) {
    return 'anthropic';
  }
  const variations = [
    base,
    ...openAiModelAliases(base),
    ...googleModelAliases(base),
    `anthropic/${base}`,
    `claude-3-5-${base}`,
    `claude-3-${base}`,
    `claude-${base}`,
  ];
  if (resolveCustomModelPricing(variations)) {
    return 'external-exact';
  }
  for (const v of variations) {
    if (
      Object.prototype.hasOwnProperty.call(runtimePricingOverrides, v) ||
      Object.prototype.hasOwnProperty.call(NON_CLAUDE_PRICING, v)
    ) {
      return 'external-exact';
    }
  }
  if (inferPricingByFamily(base)?.external) {
    return 'external-estimated';
  }
  return 'fallback';
}

/**
 * Get pricing information for a model
 * @param modelName Model name
 * @returns Pricing information, or null if not found
 */
export function getModelPricing(modelName: string | undefined, usageTimestamp?: string): ModelPricing | null {
  return resolveModelPricing(modelName, true, true, usageTimestamp);
}

/** Current floating estimate coverage: explicit runtime/built-in/family rates
 * qualify, but the generic default has no model attribution. No diagnostics,
 * network or price update, and missing component fields remain missing.
 */
export function getCurrentEstimatePricing(modelName: string | undefined): ModelPricing | null {
  return resolveModelPricing(modelName, false, false);
}

let resolvedPricingCacheRevision = -1;
const resolvedPricingCache = new Map<string, { pricing: ModelPricing | null; dated: boolean }>();
const MAX_RESOLVED_PRICING_CACHE = 512;

function resolveModelPricing(modelName: string | undefined, genericDefault: boolean,
  diagnostics: boolean, usageTimestamp?: string): ModelPricing | null {
  if (typeof modelName !== 'string' || !modelName || modelName === '<unknown>') {
    return null;
  }

  if (resolvedPricingCacheRevision !== pricingRevision) {
    resolvedPricingCache.clear();
    resolvedPricingCacheRevision = pricingRevision;
  }

  const cacheKey = `${genericDefault ? 1 : 0}:${diagnostics ? 1 : 0}:${modelName}`;
  const cached = resolvedPricingCache.get(cacheKey);
  if (cached && (!cached.dated || usageTimestamp === undefined)) {
    return cached.pricing;
  }

  // Strip a trailing bracket suffix like "[1m]" (long-context variant marker
  // used in Claude Code model settings, e.g. "claude-fable-5[1m]"). 1M-context
  // variants are billed at standard per-token rates, so the base model's
  // pricing applies.
  const strippedName = modelName.replace(/\[[^\]]*\]\s*$/, '');

  const storeCache = (pricing: ModelPricing | null, dated: boolean): ModelPricing | null => {
    if (!dated || usageTimestamp === undefined) {
      if (resolvedPricingCache.size >= MAX_RESOLVED_PRICING_CACHE) {
        resolvedPricingCache.clear();
      }
      resolvedPricingCache.set(cacheKey, { pricing, dated });
    }
    return pricing;
  };

  // Try different variation matches (similar to ccusage logic)
  const variations = [strippedName, `anthropic/${strippedName}`, `claude-3-5-${strippedName}`, `claude-3-${strippedName}`, `claude-${strippedName}`];

  // Match the original gateway rules before trying the unqualified model alias.
  const aliases = [...openAiModelAliases(strippedName), ...googleModelAliases(strippedName)];
  const customOverride = resolveCustomModelPricing(variations) ?? resolveCustomModelPricing(aliases);
  if (customOverride) {
    return storeCache(customOverride, false);
  }
  variations.push(...aliases);

  // A Bedrock route cannot be inferred reliably from the model label alone:
  // Claude Code commonly records just "claude-sonnet-5". When the user
  // explicitly selects Bedrock, its known Claude rates must therefore take
  // precedence over both the generic Anthropic table and LiteLLM overrides.
  if (pricingBackend === 'aws-bedrock-in-region') {
    const bedrockPricing = getBedrockPricing(strippedName);
    if (bedrockPricing) {
      const dated = DATED_REFERENCE_RATES.has(bedrockPricing);
      return storeCache(referencePriceAt(bedrockPricing, usageTimestamp), dated);
    }
  }

  const builtinId = variations.find((id) => Object.prototype.hasOwnProperty.call(MODEL_PRICING, id));
  const builtin = builtinId === undefined ? undefined : MODEL_PRICING[builtinId];

  // A freshly downloaded price cannot establish what an earlier request cost.
  // Use the published series for dated records when the model has one.
  const periods = builtin === undefined ? undefined : DATED_REFERENCE_RATES.get(builtin);
  if (periods && usageTimestamp !== undefined) {
    const dated = priceInPeriod(periods, Date.parse(usageTimestamp));
    if (dated) return dated;
  }
  for (const variation of variations) {
    if (runtimePricingOverrides[variation]) {
      return storeCache(runtimePricingOverrides[variation], periods !== undefined);
    }
  }
  if (builtin) {
    return storeCache(referencePriceAt(builtin), periods !== undefined);
  }

  // Family-aware fallback for unrecognised (typically newer) snapshots.
  const inferred = inferPricingByFamily(strippedName);
  if (inferred) {
    if (diagnostics && !inferred.external) warnUnknownModelOnce(strippedName, inferred.family);
    const dated = DATED_REFERENCE_RATES.has(inferred.pricing);
    return storeCache(referencePriceAt(inferred.pricing, usageTimestamp), dated);
  }

  // Truly unknown model (no family keyword) — fall back to Sonnet, the most common default.
  if (!genericDefault) return storeCache(null, false);
  if (diagnostics) warnUnknownModelOnce(strippedName, 'Sonnet');
  return storeCache(SONNET, false);
}

// Pricing is resolved per usage record, so a model missing from the table was
// reported once for every record carrying it: ~90k console lines on one full
// index build, and the console write cost more than the lookup. The fallback is
// deterministic, so one line per model says everything the repeats did.
const warnedUnknownModels = new Set<string>();
const UNKNOWN_MODEL_WARNING_LIMIT = 128;
const DIAGNOSTIC_MODEL_NAME_LIMIT = 160;
let unknownModelWarningLimitReported = false;

function warnUnknownModelOnce(modelName: string, family: string): void {
  // Accept only bounded model-shaped labels for diagnostics. Arbitrary log
  // values, absolute paths, control characters and huge strings must not be
  // retained by the dedup set or forwarded to the workbench renderer.
  const diagnosticName = modelName.length <= DIAGNOSTIC_MODEL_NAME_LIMIT &&
    /^[a-z0-9][a-z0-9._-]*(?:\/[a-z0-9][a-z0-9._-]*)?$/i.test(modelName)
    ? modelName : '[unrecognized label]';
  if (warnedUnknownModels.has(diagnosticName)) return;
  // No eviction or timer: rotating new names must not re-arm the warning
  // flood. Both stored keys and total console messages have a lifetime bound.
  if (warnedUnknownModels.size >= UNKNOWN_MODEL_WARNING_LIMIT) {
    if (!unknownModelWarningLimitReported) {
      unknownModelWarningLimitReported = true;
      console.warn('Further unknown-model warnings suppressed (128-model session limit). Pricing fallbacks remain active.');
    }
    return;
  }
  warnedUnknownModels.add(diagnosticName);
  console.warn(`Unknown model: ${diagnosticName}, using ${family} pricing as fallback`);
}

function openAiModelAliases(model: string): string[] {
  const prefix = 'openai/';
  return /^openai\/(?:gpt-|codex-|o[0-9])/.test(model) ? [model.slice(prefix.length)] : [];
}

function googleModelAliases(model: string): string[] {
  const prefix = 'google/';
  return /^google\/gemini-/.test(model) ? [model.slice(prefix.length)] : [];
}

/**
 * Resolve only a model id explicitly present in the built-in table.
 *
 * The regular dashboard deliberately has family fallbacks for newly released
 * models. An allowance-value audit cannot use those fallbacks: silently pricing
 * an unknown Codex label as a different GPT model would create a plausible but
 * unauditable dollar figure. Runtime LiteLLM overrides are also excluded so a
 * historical trend is recalculated against one reviewable built-in rate table.
 */
export function getExactModelPricing(modelName: string | undefined): ModelPricing | null {
  if (typeof modelName !== 'string' || !modelName || modelName === '<unknown>') {
    return null;
  }
  const base = modelName.replace(/\[[^\]]*\]\s*$/, '');
  if (pricingBackend === 'aws-bedrock-in-region') {
    const bedrockPricing = getBedrockPricing(base);
    if (bedrockPricing) {
      return referencePriceAt(bedrockPricing);
    }
  }
  const variations = [
    base,
    ...openAiModelAliases(base),
    ...googleModelAliases(base),
    `anthropic/${base}`,
    `claude-3-5-${base}`,
    `claude-3-${base}`,
    `claude-${base}`,
  ];
  for (const variation of variations) {
    if (Object.prototype.hasOwnProperty.call(MODEL_PRICING, variation)) {
      return referencePriceAt(MODEL_PRICING[variation]);
    }
  }
  return null;
}

/** Codex dashboard estimates use configured overrides and the built-in reference. */
export function getCodexEstimatePricing(model: string): ModelPricing | null {
  if (model === 'unknown' || model === '<unknown>') return null;
  return resolveCustomModelPricing([model]) ??
    resolveCustomModelPricing(openAiModelAliases(model)) ??
    getExactModelPricing(model);
}

/**
 * Strict exact-model pricing lookup for Antigravity API-equivalent estimates.
 * Checks custom overrides -> LiteLLM runtime overrides -> built-in exact table,
 * without ever falling back to fuzzy family guesses so unverified models stay Unpriced.
 */
export function getStrictModelPricing(
  rawModel: string | undefined,
  baseModel?: string | undefined,
): { pricing: ModelPricing; source: 'custom' | 'runtime' | 'builtin' } | null {
  if (typeof rawModel !== 'string' || !rawModel || rawModel === '<unknown>' || rawModel === 'checkpoint') {
    return null;
  }
  const candidates: string[] = [];
  const aliases: string[] = [];
  const pushCandidate = (name: string | undefined): void => {
    if (!name) return;
    const stripped = name.replace(/\[[^\]]*\]\s*$/, '').trim();
    if (!stripped) return;
    for (const alias of [...openAiModelAliases(stripped), ...googleModelAliases(stripped)]) {
      if (!aliases.includes(alias)) aliases.push(alias);
    }
    const variants = stripped.includes('/')
      ? [stripped]
      : [stripped, `google/${stripped}`, `anthropic/${stripped}`, `openai/${stripped}`];
    for (const variant of variants) {
      if (!candidates.includes(variant)) candidates.push(variant);
    }
  };
  pushCandidate(rawModel);
  if (baseModel && baseModel !== rawModel) {
    pushCandidate(baseModel);
  }
  const customOverride = resolveCustomModelPricing(candidates) ?? resolveCustomModelPricing(aliases);
  if (customOverride) {
    return { pricing: customOverride, source: 'custom' };
  }
  candidates.push(...aliases);
  for (const candidate of candidates) {
    if (Object.prototype.hasOwnProperty.call(runtimePricingOverrides, candidate)) {
      return { pricing: runtimePricingOverrides[candidate], source: 'runtime' };
    }
  }
  for (const candidate of candidates) {
    if (Object.prototype.hasOwnProperty.call(MODEL_PRICING, candidate)) {
      return { pricing: referencePriceAt(MODEL_PRICING[candidate]), source: 'builtin' };
    }
  }
  return null;
}

/**
 * Calculate cost from given token usage and pricing
 * @param tokens Token usage
 * @param pricing Pricing information
 * @returns Total cost (USD)
 */
export function calculateCostFromPricing(
  tokens: TokenUsage,
  pricing: ModelPricing,
  modelName?: string,
): number {
  const mult = claudePricingMultiplier(tokens, modelName);
  let cost = 0;

  // Input tokens cost
  if (pricing.input_cost_per_token != null) {
    cost += tokens.input_tokens * pricing.input_cost_per_token;
  }

  // Output tokens cost
  if (pricing.output_cost_per_token != null) {
    cost += tokens.output_tokens * pricing.output_cost_per_token;
  }

  // Cache creation tokens cost (splits 1-hour vs 5-minute writes when known)
  cost += cacheCreationCost(tokens, pricing);

  // Cache read tokens cost
  if (tokens.cache_read_input_tokens != null && pricing.cache_read_input_token_cost != null) {
    cost += tokens.cache_read_input_tokens * pricing.cache_read_input_token_cost;
  }

  return cost * mult;
}

/**
 * Calculate total cost of model usage
 * @param tokens Token usage
 * @param modelName Model name
 * @returns Total cost (USD), returns 0 if pricing not found
 */
export function calculateCostFromTokens(tokens: TokenUsage, modelName: string | undefined, usageTimestamp?: string): number {
  const pricing = getModelPricing(modelName, usageTimestamp);

  if (!pricing) {
    return 0;
  }

  return calculateCostFromPricing(tokens, pricing, modelName);
}

/**
 * Break a model's cost down by token type (input / output / cache write / cache read).
 * The four components sum to the same total as calculateCostFromTokens.
 */
export function calculateCostBreakdown(
  tokens: TokenUsage,
  modelName: string | undefined,
  usageTimestamp?: string,
): { input: number; output: number; cacheWrite: number; cacheRead: number } {
  const pricing = getModelPricing(modelName, usageTimestamp);
  if (!pricing) {
    return { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
  }
  const mult = claudePricingMultiplier(tokens, modelName);
  return {
    input: tokens.input_tokens * (pricing.input_cost_per_token || 0) * mult,
    output: tokens.output_tokens * (pricing.output_cost_per_token || 0) * mult,
    cacheWrite: cacheCreationCost(tokens, pricing) * mult,
    cacheRead: (tokens.cache_read_input_tokens || 0) * (pricing.cache_read_input_token_cost || 0) * mult,
  };
}

/**
 * Detailed cost breakdown including 5m/1h cache write split and exact thinking tokens/cost.
 */
export function calculateCostBreakdownDetailed(
  tokens: TokenUsage,
  modelName: string | undefined,
  usageTimestamp?: string,
): {
  input: number;
  output: number;
  cacheWrite: number;
  cacheWrite5m: number;
  cacheWrite1h: number;
  cacheRead: number;
  thinking: number;
  tokens5m: number;
  tokens1h: number;
  thinkingTokens: number;
} {
  const pricing = getModelPricing(modelName, usageTimestamp);
  const split = pricing
    ? cacheCreationCostSplit(tokens, pricing)
    : cacheCreationCostSplit(tokens, {});
  const rawThinking = tokens.output_tokens_details?.thinking_tokens;
  const thinkingTokens = typeof rawThinking === 'number' && Number.isFinite(rawThinking) && rawThinking > 0
    ? Math.min(rawThinking, Math.max(0, tokens.output_tokens || 0))
    : 0;
  if (!pricing) {
    return {
      input: 0,
      output: 0,
      cacheWrite: 0,
      cacheWrite5m: 0,
      cacheWrite1h: 0,
      cacheRead: 0,
      thinking: 0,
      tokens5m: split.tokens5m,
      tokens1h: split.tokens1h,
      thinkingTokens,
    };
  }
  const mult = claudePricingMultiplier(tokens, modelName);
  const cacheWrite5m = split.cost5m * mult;
  const cacheWrite1h = split.cost1h * mult;
  return {
    input: tokens.input_tokens * (pricing.input_cost_per_token || 0) * mult,
    output: tokens.output_tokens * (pricing.output_cost_per_token || 0) * mult,
    cacheWrite: cacheWrite5m + cacheWrite1h,
    cacheWrite5m,
    cacheWrite1h,
    cacheRead: (tokens.cache_read_input_tokens || 0) * (pricing.cache_read_input_token_cost || 0) * mult,
    thinking: thinkingTokens * (pricing.output_cost_per_token || 0) * mult,
    tokens5m: split.tokens5m,
    tokens1h: split.tokens1h,
    thinkingTokens,
  };
}

/**
 * Per-million-token rates for a model, intended for display in the UI so users
 * can sanity-check the figures behind a cost.
 * @returns rates in USD per 1M tokens, or null if the model is unknown
 */
export function getModelRatesPerMillion(
  modelName: string | undefined
): { input: number; output: number; cacheWrite: number; cacheRead: number } | null {
  const pricing = getModelPricing(modelName);
  if (!pricing) {
    return null;
  }
  return {
    input: (pricing.input_cost_per_token || 0) * MILL,
    output: (pricing.output_cost_per_token || 0) * MILL,
    cacheWrite: (pricing.cache_creation_input_token_cost || 0) * MILL,
    cacheRead: (pricing.cache_read_input_token_cost || 0) * MILL,
  };
}

/** Metadata about the most recent successful fetchLatestPricing() call. */
export function getPricingLastFetched(): { time: number; count: number } | null {
  return lastPricingFetch;
}

const LITELLM_PRICING_URL =
  'https://raw.githubusercontent.com/BerriAI/litellm/main/model_prices_and_context_window.json';
const MAX_PRICING_RESPONSE_BYTES = 16 * 1024 * 1024;
const MAX_PRICING_MODELS = 16_384;
const PRICING_FETCH_DEADLINE_MS = 15_000;

/** Validate and build a replacement before mutating the last good catalog. */
function parseRuntimePricing(body: string): { prices: Record<string, ModelPricing>; count: number } {
  const json: unknown = JSON.parse(body);
  if (!json || typeof json !== 'object' || Array.isArray(json)) {
    throw new Error('Invalid pricing catalog');
  }
  const prices: Record<string, ModelPricing> = Object.create(null);
  const fields = [
    'input_cost_per_token', 'output_cost_per_token',
    'cache_creation_input_token_cost', 'cache_creation_1h_input_token_cost',
    'cache_read_input_token_cost',
  ] as const;
  let entries = 0;
  let count = 0;
  for (const name in json) {
    if (!Object.prototype.hasOwnProperty.call(json, name)) continue;
    if (++entries > MAX_PRICING_MODELS) throw new Error('Pricing catalog exceeds model limit');
    if (name.length > 256 || !/^[a-z0-9][a-z0-9._:/@+\[\]-]*$/i.test(name) ||
        Object.prototype.hasOwnProperty.call(Object.prototype, name)) continue;
    const raw = (json as Record<string, unknown>)[name];
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue;
    const info = raw as Record<string, unknown>;
    if (typeof info.input_cost_per_token !== 'number') continue;
    if (fields.some(field => info[field] != null &&
        (typeof info[field] !== 'number' || !Number.isFinite(info[field]) || (info[field] as number) < 0))) continue;
    const pricing: ModelPricing = { input_cost_per_token: info.input_cost_per_token };
    for (const field of fields) {
      if (typeof info[field] === 'number') pricing[field] = info[field];
    }
    prices[name] = pricing;
    count += 1;
  }
  if (count === 0) throw new Error('Pricing catalog has no valid models');
  return { prices, count };
}

/**
 * Fetch the latest model prices from LiteLLM's public pricing dataset and apply
 * them as runtime overrides. The dataset uses the same per-token fields as
 * ModelPricing, so entries map directly. Overrides live in memory for the
 * current session only.
 * @returns the number of models updated
 */
export function fetchLatestPricing(): Promise<{ updated: number }> {
  if (activePricingFetch) return activePricingFetch;
  const pending = loadLatestPricing().finally(() => {
    if (activePricingFetch === pending) activePricingFetch = null;
  });
  activePricingFetch = pending;
  return pending;
}

function loadLatestPricing(): Promise<{ updated: number }> {
  return new Promise((resolve, reject) => {
    let settled = false;
    let body = '';
    let bytes = 0;
    let deadline: ReturnType<typeof setTimeout> | undefined;
    let request: ReturnType<typeof https.get> | undefined;
    let activeResponse: { destroy(): void } | undefined;
    const clearDeadline = (): void => {
      if (deadline !== undefined) clearTimeout(deadline);
      deadline = undefined;
    };
    const fail = (error: Error, destroy = false): void => {
      if (settled) return;
      settled = true;
      clearDeadline();
      body = '';
      reject(error);
      if (destroy) {
        activeResponse?.destroy();
        request?.destroy(error);
      }
    };
    request = https.get(LITELLM_PRICING_URL, { timeout: PRICING_FETCH_DEADLINE_MS }, (response) => {
      activeResponse = response;
      if (settled) { response.destroy(); return; }
      response.on('error', error => fail(error, true));
      response.on('aborted', () => fail(new Error('Pricing response aborted'), true));
      response.on('close', () => {
        if (!settled) fail(new Error('Pricing response ended prematurely'), true);
      });
      if (response.statusCode !== 200) {
        fail(new Error(`HTTP ${response.statusCode}`), true);
        return;
      }
      if (Number(response.headers['content-length']) > MAX_PRICING_RESPONSE_BYTES) {
        fail(new Error('Pricing response exceeds size limit'), true);
        return;
      }
      response.setEncoding('utf8');
      response.on('data', (chunk: string) => {
        if (settled) return;
        bytes += Buffer.byteLength(chunk, 'utf8');
        if (bytes > MAX_PRICING_RESPONSE_BYTES) {
          fail(new Error('Pricing response exceeds size limit'), true);
          return;
        }
        body += chunk;
      });
      response.on('end', () => {
        if (settled) return;
        try {
          const { prices, count: updated } = parseRuntimePricing(body);
          runtimePricingOverrides = prices;
          lastPricingFetch = { time: Date.now(), count: updated };
          pricingRevision += 1;
          settled = true;
          clearDeadline();
          body = '';
          resolve({ updated });
        } catch (error) {
          fail(error instanceof Error ? error : new Error('Invalid pricing catalog'), true);
        }
      });
    });
    request.on('timeout', () => {
      fail(new Error('Request timed out'), true);
    });
    request.on('error', error => fail(error, true));
    // A socket timeout is an idle timeout: trickling bytes can evade it.
    deadline = setTimeout(() => fail(new Error('Request timed out'), true), PRICING_FETCH_DEADLINE_MS);
    deadline.unref?.();
  });
}
