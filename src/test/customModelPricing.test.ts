import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  calculateCostFromTokens,
  getCustomModelPricingCount,
  getModelPricing,
  getPricingRevision,
  getStrictModelPricing,
  parseCustomModelPricing,
  setCustomModelPricing,
} from '../pricing';

test('parseCustomModelPricing accepts empty string and valid overrides', () => {
  const empty = parseCustomModelPricing('   ');
  assert.equal(empty.ok, true);
  if (empty.ok) {
    assert.equal(empty.count, 0);
  }

  const parsed = parseCustomModelPricing(
    JSON.stringify({
      'gemini-4-neon': { input: 2.5, output: 15, cacheRead: 0.25 },
      'custom/model-a': { input: 1, output: 4 },
    }),
  );
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.count, 2);
    assert.equal(parsed.overrides['gemini-4-neon'].input_cost_per_token, 2.5 / 1_000_000);
    assert.equal(parsed.overrides['gemini-4-neon'].output_cost_per_token, 15 / 1_000_000);
    assert.equal(parsed.overrides['gemini-4-neon'].cache_read_input_token_cost, 0.25 / 1_000_000);
    assert.equal(parsed.overrides['custom/model-a'].cache_read_input_token_cost, 0);
  }
});

test('parseCustomModelPricing rejects invalid JSON, prototype pollution, and invalid numbers', () => {
  assert.equal(parseCustomModelPricing('{bad json').ok, false);
  assert.equal(parseCustomModelPricing('[]').ok, false);
  assert.equal(parseCustomModelPricing('{"__proto__":{"input":1,"output":2}}').ok, false);
  assert.equal(parseCustomModelPricing('{"constructor":{"input":1,"output":2}}').ok, false);
  assert.equal(parseCustomModelPricing('{"m":{"input":-1,"output":2}}').ok, false);
  assert.equal(parseCustomModelPricing('{"m":{"input":1,"output":999999}}').ok, false);
  assert.equal(parseCustomModelPricing('{"m":{"input":1}}').ok, false);
  assert.equal(parseCustomModelPricing('x'.repeat(20_000)).ok, false);

  const tooMany: Record<string, { input: number; output: number }> = {};
  for (let i = 0; i < 65; i += 1) {
    tooMany[`model-${i}`] = { input: 1, output: 2 };
  }
  assert.equal(parseCustomModelPricing(JSON.stringify(tooMany)).ok, false);
});

test('setCustomModelPricing bumps revision, overrides strict pricing, and leaves unverified models null', () => {
  const previousRevision = getPricingRevision();
  try {
    // Truly unknown preview model must stay unpriced by default (no family fallback)
    assert.equal(getStrictModelPricing('gemini-99-unverified-high', 'gemini-99-unverified'), null);
    assert.equal(getStrictModelPricing('checkpoint', 'checkpoint'), null);
    // Known public Gemini 4 / 3.1 / 2.5 models resolve from builtin official rates
    for (const [raw, base, expectedInput] of [
      ['gemini-2.5-pro', 'gemini-2.5-pro', 1.25 / 1_000_000],
      ['gemini-4-neon-xhigh', 'gemini-4-neon', 3 / 1_000_000],
      ['gemini-4-hydrogen-tiered-high', 'gemini-4-hydrogen', 1.5 / 1_000_000],
      ['gemini-4-carbon-high', 'gemini-4-carbon', 4 / 1_000_000],
      ['gemini-4-argon-high', 'gemini-4-argon', 4 / 1_000_000],
      ['gemini-3.1-pro-preview', 'gemini-3.1-pro-preview', 2 / 1_000_000],
    ] as const) {
      const resolved = getStrictModelPricing(raw, base);
      assert.equal(resolved?.source, 'builtin', raw);
      assert.equal(resolved?.pricing.input_cost_per_token, expectedInput, raw);
    }

    const applied = setCustomModelPricing(
      JSON.stringify({ 'gemini-4-neon': { input: 2.5, output: 12, cacheRead: 0.3 } }),
    );
    assert.equal(applied.ok, true);
    assert.equal(getCustomModelPricingCount(), 1);
    assert.ok(getPricingRevision() > previousRevision);

    const matchedByBase = getStrictModelPricing('gemini-4-neon-xhigh', 'gemini-4-neon');
    assert.equal(matchedByBase?.source, 'custom');
    assert.equal(matchedByBase?.pricing.input_cost_per_token, 2.5 / 1_000_000);

    // Also takes precedence in getModelPricing when exact key matches
    const claudePath = getModelPricing('gemini-4-neon');
    assert.equal(claudePath?.output_cost_per_token, 12 / 1_000_000);
  } finally {
    setCustomModelPricing('');
    assert.equal(getCustomModelPricingCount(), 0);
  }
});

test('Issue #151: customModelPricing supports 0/"ignore" shorthand and prefix wildcards for gateway models', () => {
  try {
    // Reject non-zero scalars, invalid strings, and mid-string wildcards
    assert.equal(parseCustomModelPricing('{"gateway/*":5}').ok, false);
    assert.equal(parseCustomModelPricing('{"gateway/*":"skip"}').ok, false);
    assert.equal(parseCustomModelPricing('{"gate*way":{ "input": 1, "output": 2 }}').ok, false);

    const applied = setCustomModelPricing(
      JSON.stringify({
        'gateway/*': 0,
        'gateway/special*': { input: 0.4, output: 1.6, cacheRead: 0.04 },
        'deepseek-chat': 'ignore',
        'claude-sonnet-4-5': 'IGNORE',
      }),
    );
    assert.deepEqual(applied, { ok: true, count: 4 });

    const sampleTokens = {
      input_tokens: 1_000_000,
      output_tokens: 200_000,
      cache_read_input_tokens: 500_000,
      cache_creation_input_tokens: 100_000,
    };
    // Gateway wildcard ignores proxied models; longer prefix wildcard takes precedence
    assert.equal(calculateCostFromTokens(sampleTokens, 'gateway/qwen-max'), 0);
    assert.ok(calculateCostFromTokens(sampleTokens, 'gateway/special-v2') > 0);
    // Built-in DeepSeek and Claude aliases can be zeroed out explicitly
    assert.equal(calculateCostFromTokens(sampleTokens, 'deepseek-chat'), 0);
    assert.equal(calculateCostFromTokens(sampleTokens, 'claude-sonnet-4-5'), 0);
    assert.equal(getStrictModelPricing('gateway/anything', 'gateway/anything')?.source, 'custom');
    assert.equal(getStrictModelPricing('gateway/anything', 'gateway/anything')?.pricing.input_cost_per_token, 0);
  } finally {
    setCustomModelPricing('');
  }
});
