// Seed test for the project's test suite (see issue #25).
//
// Approach: Node's built-in test runner (`node:test` + `node:assert`) against
// the *compiled* output — zero new runtime/dev dependencies. Tests live in
// `src/test/` so `tsc` (rootDir: src) emits them to `out/test/`, then the
// `test` script runs `node --test out/test/*.test.js` — a shell-expanded glob,
// so it works on Node 20 too (node's own glob support only landed in 21).
//
// Only pure, dependency-free modules belong here — anything importing the
// `vscode` API needs the heavier @vscode/test-electron harness instead. This
// one file is intentionally a single illustrative example; follow the same
// pattern to cover aggregation, quota-window handling, and i18n next.

import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import * as https from 'node:https';

import {
  calculateCostFromTokens,
  calculateCostBreakdown,
  classifyClaudeLogModel,
  fetchLatestPricing,
  getModelPricing,
  getExactModelPricing,
  getStrictModelPricing,
  getPricingRevision,
  setCustomModelPricing,
  setPricingBackend,
} from '../pricing';
import { priceAntigravityModelTokens } from '../providers/antigravity/antigravityUsage';

test('calculateCostFromTokens prices a known model from its per-token rates', () => {
  // Opus current tier: $5 / $25 / $6.25 / $0.50 per million in/out/write/read.
  const cost = calculateCostFromTokens(
    {
      input_tokens: 1_000_000,
      output_tokens: 1_000_000,
      cache_creation_input_tokens: 1_000_000,
      cache_read_input_tokens: 1_000_000,
    },
    'claude-opus-4-8'
  );

  // 5 + 25 + 6.25 + 0.5 = 36.75. Use a tolerance — per-token rates are floats.
  assert.ok(Math.abs(cost - 36.75) < 1e-9, `expected ~36.75, got ${cost}`);
});

test('cache-write pricing bills 1-hour writes at 2x input, 5-minute at 1.25x', () => {
  // Opus current tier: base input $5/MTok, so a 5m write is $6.25/MTok and a
  // 1h write is $10/MTok. Split 1M tokens evenly across the two TTLs.
  const breakdown = calculateCostBreakdown(
    {
      input_tokens: 0,
      output_tokens: 0,
      cache_creation_input_tokens: 1_000_000,
      cache_read_input_tokens: 0,
      cache_creation: {
        ephemeral_1h_input_tokens: 500_000,
        ephemeral_5m_input_tokens: 500_000,
      },
    },
    'claude-opus-4-8'
  );
  // 0.5M * 10 + 0.5M * 6.25 = 5 + 3.125 = 8.125 (vs 6.25 if lumped at 5m).
  assert.ok(Math.abs(breakdown.cacheWrite - 8.125) < 1e-9, `expected ~8.125, got ${breakdown.cacheWrite}`);
});

test('cache-write pricing falls back to the 5-minute rate when no TTL split is present', () => {
  // Backward-compatible: a record with only the flat cache_creation_input_tokens
  // (older logs / proxies) is billed entirely at the 5-minute rate.
  const breakdown = calculateCostBreakdown(
    {
      input_tokens: 0,
      output_tokens: 0,
      cache_creation_input_tokens: 1_000_000,
      cache_read_input_tokens: 0,
    },
    'claude-opus-4-8'
  );
  assert.ok(Math.abs(breakdown.cacheWrite - 6.25) < 1e-9, `expected ~6.25, got ${breakdown.cacheWrite}`);
});

test('getModelPricing resolves Opus 5 from the exact table, long-context variant included', () => {
  for (const model of ['claude-opus-5', 'claude-opus-5[1m]']) {
    const pricing = getModelPricing(model);
    assert.ok(pricing, `expected pricing for ${model}, got null`);
    assert.equal(pricing!.input_cost_per_token, 5 / 1_000_000, model);
    assert.equal(pricing!.output_cost_per_token, 25 / 1_000_000, model);
  }
});

test('getModelPricing falls back to the right family for an unknown snapshot', () => {
  // An unreleased Opus snapshot isn't in the exact table; it should still
  // resolve to the current Opus tier ($5/MTok input) rather than a wrong rate.
  const pricing = getModelPricing('claude-opus-4-9-20990101');
  assert.ok(pricing, 'expected a fallback pricing object, got null');
  assert.equal(pricing!.input_cost_per_token, 5 / 1_000_000);
});

test('Fable 5.1 uses its reduced cache-read rate without changing Fable 5 history', () => {
  for (const model of ['claude-fable-5-1', 'claude-mythos-5-1', 'claude-fable-5-1[1m]']) {
    const pricing = getModelPricing(model);
    assert.ok(pricing, `expected pricing for ${model}, got null`);
    assert.equal(pricing!.input_cost_per_token, 10 / 1_000_000, model);
    assert.equal(pricing!.output_cost_per_token, 50 / 1_000_000, model);
    assert.equal(pricing!.cache_creation_input_token_cost, 12.5 / 1_000_000, model);
    assert.equal(pricing!.cache_creation_1h_input_token_cost, 20 / 1_000_000, model);
    assert.equal(pricing!.cache_read_input_token_cost, 0.25 / 1_000_000, model);
  }

  assert.equal(
    getModelPricing('claude-fable-5')!.cache_read_input_token_cost,
    1 / 1_000_000,
    'historical Fable 5 cache reads keep their original price',
  );
});

test('GPT-6 Astra uses official Standard short-context rates', () => {
  for (const model of ['gpt-6-astra', 'openai/gpt-6-astra']) {
    const pricing = getModelPricing(model);
    assert.ok(pricing, `expected pricing for ${model}, got null`);
    assert.equal(pricing!.input_cost_per_token, 10 / 1_000_000, model);
    assert.equal(pricing!.output_cost_per_token, 50 / 1_000_000, model);
    assert.equal(pricing!.cache_creation_input_token_cost, 12.5 / 1_000_000, model);
    assert.equal(pricing!.cache_read_input_token_cost, 1 / 1_000_000, model);
  }
});

test('AWS Bedrock mode prices Claude 5 models with in-region rates', () => {
  setPricingBackend('aws-bedrock-in-region');
  try {
    for (const model of [
      'claude-sonnet-5',
      'us.anthropic.claude-sonnet-5-v1:0',
      'claude-sonnet-5[1m]',
    ]) {
      const pricing = getModelPricing(model);
      assert.ok(pricing, `expected Bedrock pricing for ${model}, got null`);
      assert.equal(pricing!.input_cost_per_token, 3.3 / 1_000_000, model);
      assert.equal(pricing!.output_cost_per_token, 16.5 / 1_000_000, model);
      assert.equal(pricing!.cache_creation_input_token_cost, 4.125 / 1_000_000, model);
      assert.equal(pricing!.cache_creation_1h_input_token_cost, 6.6 / 1_000_000, model);
      assert.equal(pricing!.cache_read_input_token_cost, 0.33 / 1_000_000, model);
    }

    const cost = calculateCostFromTokens(
      {
        input_tokens: 1_000_000,
        output_tokens: 1_000_000,
        cache_creation_input_tokens: 1_000_000,
        cache_read_input_tokens: 1_000_000,
      },
      'claude-sonnet-5',
    );
    assert.ok(Math.abs(cost - 24.255) < 1e-9, `expected ~24.255, got ${cost}`);
  } finally {
    setPricingBackend('anthropic');
  }
});

test('AWS Bedrock mode prices Claude Opus 4.5-4.8 with in-region rates', () => {
  setPricingBackend('aws-bedrock-in-region');
  try {
    for (const model of [
      'claude-opus-4-8',
      'claude-opus-4-7',
      'claude-opus-4-6',
      'claude-opus-4-5-20251101',
      'us.anthropic.claude-opus-4-8-v1:0',
    ]) {
      const pricing = getModelPricing(model);
      assert.ok(pricing, `expected Bedrock pricing for ${model}, got null`);
      assert.equal(pricing!.input_cost_per_token, 5.5 / 1_000_000, model);
      assert.equal(pricing!.output_cost_per_token, 27.5 / 1_000_000, model);
      assert.equal(pricing!.cache_creation_input_token_cost, 6.875 / 1_000_000, model);
      assert.equal(pricing!.cache_creation_1h_input_token_cost, 11 / 1_000_000, model);
      assert.equal(pricing!.cache_read_input_token_cost, 0.55 / 1_000_000, model);
    }
  } finally {
    setPricingBackend('anthropic');
  }
});

test('AWS Bedrock mode prices Claude Sonnet 4.5 and 4.6 with in-region rates', () => {
  setPricingBackend('aws-bedrock-in-region');
  try {
    for (const model of [
      'claude-sonnet-4-6',
      'claude-sonnet-4-5-20250929',
      'claude-sonnet-4-5',
      'us.anthropic.claude-sonnet-4-6-v1:0',
      'us.anthropic.claude-sonnet-4-5-20250929-v1:0',
      'claude-sonnet-4.5',
      'claude_sonnet_4_5',
    ]) {
      const pricing = getModelPricing(model);
      assert.ok(pricing, `expected Bedrock pricing for ${model}, got null`);
      assert.equal(pricing!.input_cost_per_token, 3.3 / 1_000_000, model);
      assert.equal(pricing!.output_cost_per_token, 16.5 / 1_000_000, model);
      assert.equal(pricing!.cache_creation_input_token_cost, 4.125 / 1_000_000, model);
      assert.equal(pricing!.cache_creation_1h_input_token_cost, 6.6 / 1_000_000, model);
      assert.equal(pricing!.cache_read_input_token_cost, 0.33 / 1_000_000, model);
    }

    const cost = calculateCostFromTokens(
      {
        input_tokens: 1_000_000,
        output_tokens: 1_000_000,
        cache_creation_input_tokens: 1_000_000,
        cache_read_input_tokens: 1_000_000,
      },
      'claude-sonnet-4-5-20250929',
    );
    assert.ok(Math.abs(cost - 24.255) < 1e-9, `expected ~24.255, got ${cost}`);
  } finally {
    setPricingBackend('anthropic');
  }
});

test('Claude Sonnet 4.5 switches between direct and Bedrock rates for the same model id', () => {
  const model = 'claude-sonnet-4-5-20250929';

  setPricingBackend('anthropic');
  const direct = getModelPricing(model);
  assert.ok(direct);
  assert.equal(direct.input_cost_per_token, 3 / 1_000_000);
  assert.equal(direct.output_cost_per_token, 15 / 1_000_000);

  setPricingBackend('aws-bedrock-in-region');
  try {
    const bedrock = getModelPricing(model);
    assert.ok(bedrock);
    assert.equal(bedrock.input_cost_per_token, 3.3 / 1_000_000);
    assert.equal(bedrock.output_cost_per_token, 16.5 / 1_000_000);
  } finally {
    setPricingBackend('anthropic');
  }
});

test('an unknown model is reported once, not once per priced record', () => {
  const warnings: unknown[][] = [];
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => { warnings.push(args); };
  try {
    for (let index = 0; index < 3; index += 1) {
      assert.ok(getModelPricing('claude-opus-99-test-once'));
      assert.ok(getModelPricing('unlabelled-model-test-once'));
    }
  } finally {
    console.warn = originalWarn;
  }
  assert.deepEqual(warnings, [
    ['Unknown model: claude-opus-99-test-once, using Opus (current tier) pricing as fallback'],
    ['Unknown model: unlabelled-model-test-once, using Sonnet pricing as fallback'],
  ]);
});

test('Nov 2026 models (GPT-6.2, GPT-6.1 Terra, GPT-5.4 mini/nano, Fable 5.2, Haiku 5.5, Gemini 3.6 Flash) resolve exact rates', () => {
  for (const [model, input, output, cached, write] of [
    ['gpt-6.2-astra', 8, 40, 0.4, 10],
    ['openai/gpt-6.2-astra', 8, 40, 0.4, 10],
    ['gpt-6.2-sol', 2, 10, 0.1, 2.5],
    ['gpt-6.1-terra', 1, 5, 0.05, 1.25],
    ['gpt-5.4-mini', 0.75, 4.5, 0.075, 0.75],
    ['gpt-5.4-nano', 0.2, 1.25, 0.02, 0.2],
    ['gemini-3.6-flash', 0.75, 3.75, 0.075, 0.75],
  ] as const) {
    const p = getModelPricing(model, '2026-11-30T00:00:00Z');
    assert.ok(p, `expected pricing for ${model}`);
    assert.equal(p!.input_cost_per_token, input / 1_000_000, model);
    assert.equal(p!.output_cost_per_token, output / 1_000_000, model);
    assert.equal(p!.cache_read_input_token_cost, cached / 1_000_000, model);
    assert.equal(p!.cache_creation_input_token_cost, write / 1_000_000, model);
  }
  const fable52 = getModelPricing('claude-fable-5-2');
  assert.equal(fable52?.input_cost_per_token, 8 / 1_000_000);
  assert.equal(fable52?.output_cost_per_token, 40 / 1_000_000);
  assert.equal(fable52?.cache_read_input_token_cost, 0.2 / 1_000_000);
  const haiku55 = getModelPricing('claude-haiku-5-5');
  assert.equal(haiku55?.input_cost_per_token, 0.1 / 1_000_000);
  assert.equal(haiku55?.output_cost_per_token, 0.5 / 1_000_000);

  setPricingBackend('aws-bedrock-in-region');
  try {
    const brFable = getModelPricing('us.anthropic.claude-fable-5-2-v1:0');
    assert.equal(brFable?.input_cost_per_token, 8.8 / 1_000_000);
    const brHaiku = getModelPricing('claude-haiku-5-5');
    assert.equal(brHaiku?.input_cost_per_token, 0.11 / 1_000_000);
  } finally {
    setPricingBackend('anthropic');
  }
});

test('external proxy/gateway models suppress noisy unknown-model warnings and classify cleanly', () => {
  const warnings: unknown[][] = [];
  const originalWarn = console.warn;
  console.warn = (...args: unknown[]) => { warnings.push(args); };
  try {
    const glm = getModelPricing('glm-5.3-flash');
    const ds = getModelPricing('deepseek-flash');
    assert.ok(glm && ds);
    assert.equal(glm.input_cost_per_token, 0.15 / 1_000_000);
    assert.equal(ds.input_cost_per_token, 0.30 / 1_000_000);
    assert.equal(getModelPricing('glm-5.3-flash-unlisted')?.input_cost_per_token, 0.2 / 1_000_000);
  } finally {
    console.warn = originalWarn;
  }
  assert.deepEqual(warnings, []);

  assert.equal(classifyClaudeLogModel('claude-opus-4-6'), 'anthropic');
  assert.equal(classifyClaudeLogModel('deepseek-chat'), 'external-exact');
  assert.equal(classifyClaudeLogModel('glm-5.3-flash'), 'external-exact');
  assert.equal(classifyClaudeLogModel('glm-5.3-flash-unlisted'), 'external-estimated');
  assert.equal(classifyClaudeLogModel('mystery-custom-1'), 'fallback');
});

test('exact estimates cover new GPT models and retired Codex models', () => {
  const cases = [
    ['gpt-6.3-astra', 8, 40, 0.4],
    ['gpt-6.2-astra', 8, 40, 0.4],
    ['gpt-6.2-sol', 2, 10, 0.1],
    ['gpt-6.1-terra', 1, 5, 0.05],
    ['gpt-5.4-mini', 0.75, 4.5, 0.075],
    ['gpt-5.4-nano', 0.2, 1.25, 0.02],
    ['gpt-5.3-codex', 1.75, 14, 0.175],
    ['gpt-5.2-codex', 1.75, 14, 0.175],
    ['gpt-5.2', 1.75, 14, 0.175],
    ['gpt-5.1-codex', 1.25, 10, 0.125],
    ['gpt-5.1-codex-max', 1.25, 10, 0.125],
    ['gpt-5.1-codex-mini', 0.25, 2, 0.025],
    ['gpt-5.1', 1.25, 10, 0.125],
    ['gpt-5-codex', 1.25, 10, 0.125],
    ['codex-mini-latest', 1.5, 6, 0.375],
  ] as const;
  for (const [model, input, output, cached] of cases) {
    for (const id of [model, `openai/${model}`]) {
      const rate = getExactModelPricing(id);
      assert.ok(rate, id);
      assert.equal(classifyClaudeLogModel(id), 'external-exact', id);
      assert.equal(rate.input_cost_per_token, input / 1_000_000, id);
      assert.equal(rate.output_cost_per_token, output / 1_000_000, id);
      assert.equal(rate.cache_read_input_token_cost, cached / 1_000_000, id);
    }
  }
  assert.equal(getExactModelPricing('gpt-6.2-sol-unverified'), null);
});

test('GPT-6.3 Astra uses Standard short-context rates and respects proxy rules separately', () => {
  const model = 'gpt-6.3-astra';
  const qualified = `openai/${model}`;
  const standard = {
    input_cost_per_token: 8 / 1_000_000,
    output_cost_per_token: 40 / 1_000_000,
    cache_read_input_token_cost: 0.4 / 1_000_000,
    cache_creation_input_token_cost: 10 / 1_000_000,
  };
  for (const id of [model, qualified]) {
    assert.deepEqual(getModelPricing(id), standard);
    assert.deepEqual(getStrictModelPricing(id), { pricing: standard, source: 'builtin' });
  }
  try {
    setCustomModelPricing('{"openai/*":"ignore","gpt-6.3-astra":{"input":3,"output":9}}');
    assert.equal(getModelPricing(model)?.input_cost_per_token, 3 / 1_000_000);
    assert.equal(getModelPricing(qualified)?.input_cost_per_token, 0);
    assert.deepEqual(getExactModelPricing(model), standard);
    assert.deepEqual(getExactModelPricing(qualified), standard);
  } finally {
    setCustomModelPricing('');
  }
});

test('exact estimates reject inherited, wrong-provider and malformed model labels', () => {
  for (const id of [
    '__proto__', 'constructor', 'openai/toString', 'openai/claude-opus-5-5',
    'openai/gemini-4-carbon', 'another-provider/gpt-6.2-sol',
    'gpt-6.2-sol-unverified', 'openai/gpt-6.2-sol\n', '<unknown>',
  ]) {
    assert.equal(getExactModelPricing(id), null, JSON.stringify(id));
  }
});

test('qualified OpenAI gateway rules take precedence over bare model aliases', () => {
  const model = 'openai/gpt-5.4';
  try {
    setCustomModelPricing('{"openai/*":"ignore","gpt-5.4":{"input":7,"output":9}}');
    assert.equal(getModelPricing(model)?.input_cost_per_token, 0);
    assert.equal(getStrictModelPricing(model)?.pricing.input_cost_per_token, 0);
    assert.equal(getModelPricing('gpt-5.4')?.input_cost_per_token, 7 / 1_000_000);
    setCustomModelPricing('{"gpt-5.4":{"input":7,"output":9}}');
    assert.equal(getModelPricing(model)?.input_cost_per_token, 7 / 1_000_000);
    assert.equal(getStrictModelPricing(model)?.pricing.input_cost_per_token, 7 / 1_000_000);
  } finally {
    setCustomModelPricing('');
  }
});

test('a current rate transition invalidates pricing caches once and keeps dated costs stable', (t) => {
  const model = 'gemini-3.8-flash';
  const recorded = '2026-12-31T23:59:59Z';
  let now = Date.parse(recorded);
  t.mock.method(Date, 'now', () => now);
  const before = getPricingRevision();
  assert.equal(getStrictModelPricing(model)?.pricing.input_cost_per_token, 0.75 / 1_000_000);
  now += 1000;
  assert.equal(getStrictModelPricing(model)?.pricing.input_cost_per_token, 1.5 / 1_000_000);
  const after = getPricingRevision();
  assert.ok(after > before);
  assert.equal(getModelPricing(model, recorded)?.input_cost_per_token, 0.75 / 1_000_000);
  assert.equal(getPricingRevision(), after);
});

async function loadMockRuntimePricing(
  t: { mock: { method: Function } },
  catalog: Record<string, Record<string, number>>,
): Promise<void> {
  const body = JSON.stringify(catalog);
  const mock = t.mock.method(https, 'get', (_url: unknown, _opts: unknown, cb: (res: unknown) => void) => {
    const req = Object.assign(new EventEmitter(), { destroy() {} });
    const res = Object.assign(new EventEmitter(), {
      statusCode: 200,
      headers: {},
      setEncoding() {},
      destroy() {},
    });
    queueMicrotask(() => {
      cb(res);
      res.emit('data', body);
      res.emit('end');
    });
    return req;
  });
  try {
    await fetchLatestPricing();
  } finally {
    mock.mock.restore();
  }
}

test('Gemini Helium uses official Standard rates and strict AG pricing supports google/ native aliases', () => {
  const expected = {
    input_cost_per_token: 1.5 / 1_000_000,
    output_cost_per_token: 7.5 / 1_000_000,
    cache_creation_input_token_cost: 1.5 / 1_000_000,
    cache_read_input_token_cost: 0.075 / 1_000_000,
  };
  for (const id of ['gemini-helium', 'google/gemini-helium']) {
    assert.deepEqual(getModelPricing(id), expected, id);
    assert.deepEqual(getExactModelPricing(id), expected, id);
    assert.deepEqual(getStrictModelPricing(id), { pricing: expected, source: 'builtin' }, id);
    assert.equal(classifyClaudeLogModel(id), 'external-exact', id);
  }
  for (const nativeGemini of [
    'gemini-4-carbon',
    'gemini-4-argon',
    'gemini-4-neon',
    'gemini-4-hydrogen',
    'gemini-3.8-flash',
    'gemini-3.7-flash',
    'gemini-3.6-flash',
    'gemini-3.1-flash-lite',
    'gemini-3.1-pro-preview',
    'gemini-3.1-pro',
    'gemini-2.5-pro',
    'gemini-2.5-flash',
    'gemini-2.5-flash-lite',
    'gemini-2.0-flash',
  ]) {
    const bare = getStrictModelPricing(nativeGemini);
    const prefixed = getStrictModelPricing(`google/${nativeGemini}`);
    assert.ok(bare, nativeGemini);
    assert.equal(bare!.source, 'builtin', nativeGemini);
    assert.deepEqual(prefixed, bare, `google/${nativeGemini}`);
    assert.deepEqual(getExactModelPricing(`google/${nativeGemini}`), getExactModelPricing(nativeGemini), nativeGemini);
  }
  for (const unknown of [
    'gemini-helium-preview',
    'google/gemini-helium-preview',
    'gemini-helium-custom',
    'google/gemini-unknown',
    'google/claude-opus-5-5',
    'google/gpt-6-sol',
    'google/toString',
    'google/__proto__',
    'google/google/gemini-helium',
    'proxy/gemini-helium',
    'google/gemini-helium\nfoo',
  ]) {
    assert.equal(getStrictModelPricing(unknown), null, JSON.stringify(unknown));
    assert.equal(getExactModelPricing(unknown), null, JSON.stringify(unknown));
  }
  assert.equal(getExactModelPricing('google/gemini-helium\n'), null);
});

test('Antigravity usage pricing handles real Helium/Gemini suffixes, unknowns, and custom > runtime > builtin precedence', async (t) => {
  const tokens = { inputTotal: 2_000_000, cachedInput: 1_000_000, outputTotal: 1_000_000 };
  t.after(async () => {
    setCustomModelPricing('');
    await loadMockRuntimePricing(t, { 'synthetic-pricing-reset': { input_cost_per_token: 0 } });
  });

  // Builtin pricing across all real Antigravity suffix forms and google/ prefix.
  for (const label of [
    'gemini-helium',
    'gemini-helium-low',
    'gemini-helium-medium',
    'gemini-helium-high',
    'gemini-helium-xhigh',
    'gemini-helium-tiered',
    'gemini-helium-tiered-high',
    'google/gemini-helium',
    'google/gemini-helium-tiered-xhigh',
  ]) {
    const priced = priceAntigravityModelTokens(label, tokens);
    assert.equal(priced.priced, true, label);
    assert.equal(priced.source, 'builtin', label);
    // 1M fresh * $1.50 + 1M cached * $0.075 + 1M output * $7.50 = $9.075
    assert.ok(Math.abs(priced.breakdown.equivalentUsd - 9.075) < 1e-9, `${label}: ${priced.breakdown.equivalentUsd}`);
    assert.equal(priced.breakdown.pricedTokens, 3_000_000, label);
  }

  // Existing native Gemini model with google/ prefix and effort suffix.
  const neonPrefixed = priceAntigravityModelTokens('google/gemini-4-neon-xhigh', tokens);
  assert.equal(neonPrefixed.priced, true);
  assert.equal(neonPrefixed.source, 'builtin');
  // 1M * $3 + 1M * $0.15 + 1M * $15 = $18.15
  assert.ok(Math.abs(neonPrefixed.breakdown.equivalentUsd - 18.15) < 1e-9);

  // Unknown models stay unpriced with total tokens preserved.
  for (const unknown of [
    'gemini-helium-preview-high',
    'google/gemini-helium-custom-xhigh',
    'gemini-unknown-high',
    'google/gpt-6-sol',
  ]) {
    const unpriced = priceAntigravityModelTokens(unknown, tokens);
    assert.equal(unpriced.priced, false, unknown);
    assert.equal(unpriced.source, 'unpriced', unknown);
    assert.equal(unpriced.breakdown.equivalentUsd, 0, unknown);
    assert.equal(unpriced.breakdown.totalTokens, 3_000_000, unknown);
  }

  // Runtime override beats builtin for bare and google/-prefixed suffixed models.
  await loadMockRuntimePricing(t, {
    'gemini-helium': {
      input_cost_per_token: 2 / 1_000_000,
      output_cost_per_token: 10 / 1_000_000,
      cache_read_input_token_cost: 0.1 / 1_000_000,
    },
    'google/gemini-helium': {
      input_cost_per_token: 2.5 / 1_000_000,
      output_cost_per_token: 12 / 1_000_000,
      cache_read_input_token_cost: 0.12 / 1_000_000,
    },
  });
  const bareRuntime = priceAntigravityModelTokens('gemini-helium-xhigh', tokens);
  assert.equal(bareRuntime.source, 'runtime');
  assert.ok(Math.abs(bareRuntime.breakdown.equivalentUsd - 12.1) < 1e-9);
  const prefixedRuntime = priceAntigravityModelTokens('google/gemini-helium-tiered-high', tokens);
  assert.equal(prefixedRuntime.source, 'runtime');
  assert.ok(Math.abs(prefixedRuntime.breakdown.equivalentUsd - 14.62) < 1e-9);

  // Custom override beats runtime; unrelated provider wildcard does not match google/.
  setCustomModelPricing(JSON.stringify({ 'openai/*': 'ignore' }));
  assert.equal(priceAntigravityModelTokens('google/gemini-helium-high', tokens).source, 'runtime');

  setCustomModelPricing(JSON.stringify({ 'gemini-helium': { input: 4, output: 20, cacheRead: 0.2 } }));
  for (const label of ['gemini-helium-high', 'google/gemini-helium-tiered-xhigh']) {
    const custom = priceAntigravityModelTokens(label, tokens);
    assert.equal(custom.source, 'custom', label);
    assert.ok(Math.abs(custom.breakdown.equivalentUsd - 24.2) < 1e-9, label);
  }

  setCustomModelPricing(JSON.stringify({
    'google/*': 'ignore',
    'gemini-helium': { input: 4, output: 20, cacheRead: 0.2 },
  }));
  const ignored = priceAntigravityModelTokens('google/gemini-helium-xhigh', tokens);
  assert.equal(ignored.source, 'custom');
  assert.equal(ignored.breakdown.equivalentUsd, 0);
  const bareCustom = priceAntigravityModelTokens('gemini-helium-xhigh', tokens);
  assert.equal(bareCustom.source, 'custom');
  assert.ok(Math.abs(bareCustom.breakdown.equivalentUsd - 24.2) < 1e-9);
});

test('current price caching after LiteLLM fetch does not override historical dated Sonnet 5.5 rates', async (t) => {
  t.after(async () => {
    await loadMockRuntimePricing(t, { 'synthetic-pricing-reset': { input_cost_per_token: 0 } });
  });

  await loadMockRuntimePricing(t, {
    'claude-sonnet-5-5': {
      input_cost_per_token: 2 / 1_000_000,
      output_cost_per_token: 10 / 1_000_000,
      cache_creation_input_token_cost: 2.5 / 1_000_000,
      cache_creation_1h_input_token_cost: 4 / 1_000_000,
      cache_read_input_token_cost: 0.1 / 1_000_000,
    },
  });

  const oct1 = '2026-10-01T00:00:00Z';
  assert.equal(getModelPricing('claude-sonnet-5-5', oct1)?.cache_read_input_token_cost, 0.2 / 1_000_000);
  assert.equal(getModelPricing('claude-sonnet-5-5')?.cache_read_input_token_cost, 0.1 / 1_000_000);
  assert.equal(getModelPricing('claude-sonnet-5-5', oct1)?.cache_read_input_token_cost, 0.2 / 1_000_000);
  assert.equal(getModelPricing('claude-sonnet-5-5')?.cache_read_input_token_cost, 0.1 / 1_000_000);
});
