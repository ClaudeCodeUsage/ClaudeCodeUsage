import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { ClaudeDataLoader } from '../dataLoader';
import { calculateCostBreakdown, getExactModelPricing, getModelPricing, setCustomModelPricing, setPricingBackend } from '../pricing';

// Official Standard rates checked 2026-09-30. Never infer exact coverage for
// a new dated ID merely because it contains the same model-family keyword.
const openAiRates = [
  { id: 'gpt-6.1-sol', input: 2, output: 10, write: 2.5, read: 0.1 },
  { id: 'gpt-6-sol', input: 2, output: 10, write: 2.5, read: 0.2 },
  { id: 'gpt-6-luna', input: 0.1, output: 0.5, write: 0.125, read: 0.01 },
];

test('pricing helpers tolerate non-string runtime model values without coercing private content', () => {
  const originalWarn = console.warn;
  let warnings = 0;
  console.warn = () => { warnings += 1; };
  try {
    for (const value of [42, {}, [], true, null, '<unknown>']) {
      assert.equal(getModelPricing(value as unknown as string), null);
      assert.equal(getExactModelPricing(value as unknown as string), null);
    }
    assert.equal(warnings, 0);
  } finally {
    console.warn = originalWarn;
  }
});

test('current GPT-6 Sol/Luna and GPT-6.1 Sol exact IDs use official Standard rates', () => {
  setPricingBackend('anthropic');
  for (const rate of openAiRates) {
    for (const id of [rate.id, `openai/${rate.id}`]) {
      const exact = getExactModelPricing(id);
      assert.ok(exact, id);
      assert.equal(exact.input_cost_per_token, rate.input / 1_000_000, id);
      assert.equal(exact.output_cost_per_token, rate.output / 1_000_000, id);
      assert.equal(exact.cache_creation_input_token_cost, rate.write / 1_000_000, id);
      assert.equal(exact.cache_read_input_token_cost, rate.read / 1_000_000, id);
    }
  }
});

test('GPT-6.1 Sol cache reads do not change historical GPT-6 Sol pricing', () => {
  const tokens = { input_tokens: 1_000_000, output_tokens: 1_000_000, cache_read_input_tokens: 1_000_000 };
  const current = calculateCostBreakdown(tokens, 'gpt-6.1-sol');
  const previous = calculateCostBreakdown(tokens, 'gpt-6-sol');
  assert.deepEqual(current, { input: 2, output: 10, cacheWrite: 0, cacheRead: 0.1 });
  assert.deepEqual(previous, { input: 2, output: 10, cacheWrite: 0, cacheRead: 0.2 });
});

test('Sonnet 5.5 has dedicated Standard and TTL-specific cache prices', () => {
  for (const id of ['claude-sonnet-5-5', 'sonnet-5-5', 'claude-sonnet-5-5[1m]', 'anthropic/claude-sonnet-5-5']) {
    const pricing = getExactModelPricing(id);
    assert.ok(pricing, id);
    assert.deepEqual(pricing, {
      input_cost_per_token: 2 / 1_000_000,
      output_cost_per_token: 10 / 1_000_000,
      cache_creation_input_token_cost: 2.5 / 1_000_000,
      cache_creation_1h_input_token_cost: 4 / 1_000_000,
      cache_read_input_token_cost: 0.1 / 1_000_000,
    });
  }
});

test('Sonnet 5.5 uses the explicit Bedrock regional premium', () => {
  setPricingBackend('aws-bedrock-in-region');
  try {
    for (const id of ['claude-sonnet-5-5', 'us.anthropic.claude-sonnet-5-5-v1:0']) {
      const pricing = getExactModelPricing(id);
      assert.ok(pricing, id);
      assert.equal(pricing.input_cost_per_token, 2.2 / 1_000_000, id);
      assert.equal(pricing.output_cost_per_token, 11 / 1_000_000, id);
      assert.equal(pricing.cache_creation_input_token_cost, 2.75 / 1_000_000, id);
      assert.equal(pricing.cache_creation_1h_input_token_cost, 4.4 / 1_000_000, id);
      assert.equal(pricing.cache_read_input_token_cost, 0.11 / 1_000_000, id);
    }
  } finally {
    setPricingBackend('anthropic');
  }
});

test('new known models emit no pricing warnings across repeated render passes', () => {
  const originalWarn = console.warn;
  let warnings = 0;
  console.warn = () => { warnings += 1; };
  try {
    for (let index = 0; index < 10_000; index += 1) {
      for (const id of [...openAiRates.map(rate => rate.id), 'claude-sonnet-5-5']) {
        getModelPricing(id);
        getExactModelPricing(id);
      }
    }
    assert.equal(warnings, 0);
    assert.equal(getExactModelPricing('gpt-6.1-sol-20990101'), null);
    assert.equal(getExactModelPricing('claude-sonnet-5-5-20990101'), null);
  } finally {
    console.warn = originalWarn;
  }
});

test('known GPT-6 Sol/Luna and GPT-6.1 Sol report a verified 1.05M context', () => {
  for (const rate of openAiRates) {
    const context = ClaudeDataLoader.getCurrentContextInfo([{
      timestamp: new Date().toISOString(),
      message: { model: rate.id, usage: { input_tokens: 100, output_tokens: 10 } },
    }]);
    assert.ok(context, rate.id);
    assert.equal(context.windowTokens, 1_050_000, rate.id);
    assert.equal(context.estimated, false, rate.id);
  }
});

test('object-prototype labels cannot masquerade as known or exact pricing', () => {
  const originalWarn = console.warn;
  console.warn = () => {};
  try {
    for (const label of ['__proto__', 'constructor', 'toString', 'valueOf', 'hasOwnProperty']) {
      assert.equal(getExactModelPricing(label), null, label);
      const fallback = getModelPricing(label);
      assert.ok(fallback);
      assert.equal(typeof fallback.input_cost_per_token, 'number', label);
      assert.equal(fallback.input_cost_per_token, 3 / 1_000_000, label);
    }
  } finally {
    console.warn = originalWarn;
  }
});

test('other providers use verified standard or retained reference rates', () => {
  const cases = [
    ['claude-fable-5-2', 8, 40, 0.2],
    ['claude-mythos-5-2', 8, 40, 0.2],
    ['claude-sonnet-5', 2, 10, 0.2],
    ['anthropic/claude-sonnet-5', 2, 10, 0.2],
    ['anthropic/claude-fable-5-2', 8, 40, 0.2],
    ['anthropic/claude-haiku-5-5', 0.10, 0.50, 0.01],
    ['claude-haiku-5-5', 0.10, 0.50, 0.01],
    ['gemini-3.1-flash-lite', 0.25, 1.5, 0.025],
    ['deepseek-flash', 0.30, 1.20, 0.006],
    ['deepseek-v4-pro', 1.32, 3.96, 0.044],
    ['kimi-k3.1-pro', 2, 10, 0.20],
    ['glm-5.4', 1.40, 4.40, 0.26],
    ['minimax-m2.7', 0.30, 1.20, 0.06],
    ['mimo-v2.6-pro', 0.435, 0.87, 0.0036],
    ['qwen3.8-flash', 0.113, 0.382, 0.014],
    ['step-5', 1, 2.70, 0.10],
    ['hy3', 0.0825, 0.33, 0.02063],
  ] as const;
  for (const [model, input, output, cached] of cases) {
    const rate = getExactModelPricing(model);
    assert.ok(rate, model);
    assert.equal(rate.input_cost_per_token, input / 1_000_000, model);
    assert.equal(rate.output_cost_per_token, output / 1_000_000, model);
    assert.equal(rate.cache_read_input_token_cost, cached / 1_000_000, model);
  }
  assert.equal(getExactModelPricing('claude-haiku-5-5-unverified'), null);
});


test('Claude keeps the applicable Sonnet cache-read rate on either side of the price cut', () => {
  const cases = [
    { backend: 'anthropic', model: 'claude-sonnet-5-5', before: 0.20, after: 0.10 },
    { backend: 'aws-bedrock-in-region', model: 'us.anthropic.claude-sonnet-5-5-v1:0', before: 0.22, after: 0.11 },
  ] as const;
  try {
    for (const { backend, model, before, after } of cases) {
      setPricingBackend(backend);
      const message = { model, usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000_000 } };
      const records = [
        { timestamp: '2026-10-07T02:59:59.999+03:00', message },
        { timestamp: '2026-10-07T03:00:00.000+03:00', message },
      ];
      const days = ClaudeDataLoader.getDailyUsageMap(records, 'UTC');
      assert.equal(days['2026-10-06'].cost, before, model);
      assert.equal(days['2026-10-07'].cost, after, model);
      assert.equal(ClaudeDataLoader.calculateUsageData(records).totalCost, before + after, model);
      assert.equal(ClaudeDataLoader.getDailyUsageMap(records, 'Europe/Istanbul')['2026-10-07'].cost, before + after);
      assert.equal(ClaudeDataLoader.calculateUsageData([{ timestamp: 'invalid', message }]).totalCost, after);
    }
  } finally {
    setPricingBackend('anthropic');
  }
});

test('dated detailed pricing keeps native TTL splits, thinking and fast regional multipliers', () => {
  const message = {
    model: 'claude-sonnet-5-5',
    usage: {
      input_tokens: 0, output_tokens: 1_000_000, cache_read_input_tokens: 1_000_000,
      cache_creation_input_tokens: 2_000_000,
      cache_creation: { ephemeral_5m_input_tokens: 1_000_000, ephemeral_1h_input_tokens: 1_000_000 },
      output_tokens_details: { thinking_tokens: 500_000 },
      speed: 'fast', inference_geo: 'eu',
    },
  };
  const records = ['2026-10-07T00:00:00Z', '2026-10-06T23:59:59Z'].map(timestamp => ({ timestamp, message }));
  const [before, after] = ClaudeDataLoader.getCostliestMessages(records);
  assert.equal(before.timestamp, records[1].timestamp);
  assert.equal(before.costCacheRead, 0.2 * 2.2);
  assert.equal(after.costCacheRead, 0.1 * 2.2);
  assert.equal(before.costCacheWrite5m, 2.5 * 2.2);
  assert.equal(before.costCacheWrite1h, 4 * 2.2);
  assert.equal(before.costThinking, 5 * 2.2);
  const data = ClaudeDataLoader.calculateUsageData(records);
  assert.ok(Math.abs(data.totalCost - before.cost - after.cost) < 1e-9);
  assert.equal(data.thinkingCost, 2 * before.costThinking);
});

test('dated prices leave explicit custom overrides in control', () => {
  setCustomModelPricing('{"claude-sonnet-5-5":{"input":2,"output":10,"cacheRead":0.40}}');
  try {
    const message = { model: 'claude-sonnet-5-5', usage: { input_tokens: 0, output_tokens: 0, cache_read_input_tokens: 1_000_000 } };
    assert.equal(ClaudeDataLoader.calculateUsageData([{ timestamp: '2026-10-06T12:00:00Z', message }]).totalCost, 0.40);
  } finally {
    setCustomModelPricing('');
  }
});

test('Gemini Flash applies one consistent Standard tier at a time', () => {
  for (const model of ['gemini-3.6-flash', 'gemini-3.7-flash', 'gemini-3.8-flash']) {
    const message = { model, usage: { input_tokens: 1_000_000, output_tokens: 1_000_000, cache_read_input_tokens: 1_000_000 } };
    const [before, after] = ['2026-12-31T23:59:59Z', '2027-01-01T00:00:00Z'].map(timestamp =>
      ClaudeDataLoader.calculateUsageData([{ timestamp, message }]).costBreakdown,
    );
    assert.deepEqual(before, { input: 0.75, output: 3.75, cacheWrite: 0, cacheRead: 0.075 });
    assert.deepEqual(after, { input: 1.50, output: 7.50, cacheWrite: 0, cacheRead: 0.15 });
  }
});


test('Gemini Carbon and Argon preserve introductory rates until the dated transition', () => {
  for (const model of ['gemini-4-carbon', 'gemini-4-argon']) {
    assert.equal(getModelPricing(model, '2026-11-30T23:59:59Z')?.input_cost_per_token, 2 / 1_000_000);
    assert.equal(getModelPricing(model, '2026-12-01T00:00:00Z')?.input_cost_per_token, 4 / 1_000_000);
    assert.equal(getModelPricing(model, '2028-01-01T00:00:00Z')?.input_cost_per_token, 4 / 1_000_000);
  }
});
