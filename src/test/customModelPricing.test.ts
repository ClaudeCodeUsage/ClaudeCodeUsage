import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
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

test('setCustomModelPricing bumps revision, overrides strict pricing, and leaves unpriced models null', () => {
  const previousRevision = getPricingRevision();
  try {
    // Unknown preview model must stay unpriced by default (no family fallback)
    assert.equal(getStrictModelPricing('gemini-4-neon-xhigh', 'gemini-4-neon'), null);
    assert.equal(getStrictModelPricing('checkpoint', 'checkpoint'), null);
    // Known public model resolves from builtin
    const known = getStrictModelPricing('gemini-2.5-pro', 'gemini-2.5-pro');
    assert.equal(known?.source, 'builtin');

    const applied = setCustomModelPricing(
      JSON.stringify({ 'gemini-4-neon': { input: 3, output: 12, cacheRead: 0.3 } }),
    );
    assert.equal(applied.ok, true);
    assert.equal(getCustomModelPricingCount(), 1);
    assert.ok(getPricingRevision() > previousRevision);

    const matchedByBase = getStrictModelPricing('gemini-4-neon-xhigh', 'gemini-4-neon');
    assert.equal(matchedByBase?.source, 'custom');
    assert.equal(matchedByBase?.pricing.input_cost_per_token, 3 / 1_000_000);

    // Also takes precedence in getModelPricing when exact key matches
    const claudePath = getModelPricing('gemini-4-neon');
    assert.equal(claudePath?.output_cost_per_token, 12 / 1_000_000);
  } finally {
    setCustomModelPricing('');
    assert.equal(getCustomModelPricingCount(), 0);
  }
});
