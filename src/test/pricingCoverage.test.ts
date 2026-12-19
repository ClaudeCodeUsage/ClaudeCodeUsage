import { createHash } from 'node:crypto';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { getBuiltInModelIds, getExactModelPricing, getStrictModelPricing, setCustomModelPricing } from '../pricing';
import { getAchievementMoneyPricebook, priceAchievementModelBucket, type AchievementMoneyBackend } from '../achievementMoney';
import { isPublishedAchievementReferencePricebook } from '../achievementReferenceBooks';
import type { UsageProvider } from '../providers/providerTypes';

// Explicit dashboard-only IDs. Compare the entire gap so a new omission, a
// removed ID or an exemption that has since gained coverage all fail the test.
const dashboardOnly: Record<AchievementMoneyBackend, string[]> = {
  // Retained for historical API cost estimates, outside the December Codex book.
  openai: [
    'gpt-5.3-codex', 'gpt-5.2-codex', 'gpt-5.2', 'gpt-5.1-codex',
    'gpt-5.1-codex-max', 'gpt-5.1-codex-mini', 'gpt-5.1', 'gpt-5-codex', 'codex-mini-latest',
  ],
  // The December Antigravity reference covers a subset of Gemini text models.
  google: ['gemini-3.7-flash', 'gemini-3.1-flash-lite', 'gemini-2.0-flash'],
  anthropic: [],
  'aws-bedrock-in-region': [],
};
const providers: Record<AchievementMoneyBackend, UsageProvider> = {
  anthropic: 'claude', 'aws-bedrock-in-region': 'claude', openai: 'codex', google: 'antigravity',
};

// Only these native IDs intentionally resolve to another canonical model.
const canonicalAliases = new Map([
  ['claude-mythos-5', 'claude-fable-5'],
  ['claude-mythos-5-1', 'claude-fable-5-1'],
  ['claude-mythos-5-2', 'claude-fable-5-2'],
  ['claude-opus-4-5-20251101', 'claude-opus-4-5'],
  ['claude-opus-4-1-20250805', 'claude-opus-4-1'],
  ['claude-sonnet-4-5-20250929', 'claude-sonnet-4-5'],
  ['claude-haiku-4-5-20251001', 'claude-haiku-4-5'],
]);

// Freeze published decimal rates, aliases and rounding together. Key order
// is irrelevant. Add a new entry for a reviewed book and retain prior IDs.
const fingerprints: Readonly<Record<string, string>> = {
  'api-reference-2026-11-anthropic-v1': '29bc8d9ee982336cb7528c4f3ed526698172c0f16e37a36a994d877a64bb8d9a',
  'api-reference-2026-11-aws-bedrock-in-region-v1': 'eb4898adeed863c3220448874f90bf23f2cf117037cbe2d270059ecbd03a4be2',
  'api-reference-2026-12-openai-v1': '41f1d7b42443dd2dc30121ef319b9de62a27227e12de1ba2a856c6bfec524da9',
  'api-reference-2026-11-google-v1': '934a34b0b1ffb66cc732385e13be3ece750138223f95f796621724d93e3f2737',
  'api-reference-2026-12-google-v1': 'c41ecc15a36375d78b3c73decb7893632ff21e1ec581923e2eb6bcde1d45af97',
};

for (const backend of Object.keys(providers) as AchievementMoneyBackend[]) {
  const provider = providers[backend];
  test(`${backend} reference covers built-in native IDs and aliases or explicitly records the gap`, () => {
    const ids = getBuiltInModelIds()[backend];
    const book = getAchievementMoneyPricebook(backend);
    assert.equal(book.backend, backend);
    assert.ok(ids.length > 0);
    const missing: string[] = [];
    for (const model of ids) {
      assert.ok(getExactModelPricing(model), model);
      if (backend === 'google') {
        assert.ok(getExactModelPricing(`google/${model}`), `google/${model}`);
        assert.equal(getStrictModelPricing(`google/${model}`)?.source, 'builtin', `google/${model}`);
      }
      // Exercise every supported component. Alias recognition alone does not
      // establish that the selected backend has a usable rate for that ID.
      const result = priceAchievementModelBucket(provider === 'claude'
        ? { provider, model, usage: { input_tokens: 1, output_tokens: 1, cache_read_input_tokens: 1,
          cache_creation: { ephemeral_5m_input_tokens: 1, ephemeral_1h_input_tokens: 1 } } }
        : { provider, model, tokens: { inputTotal: 2, cachedInput: 1, outputTotal: 1, reasoningOutput: 0 } }, backend);
      if (result.reason === 'unknown-model') {
        missing.push(model);
        continue;
      }
      assert.equal(result.reason, null, `${model} lacks a complete ${backend} rate`);
      assert.equal(result.pricedTokens, result.totalTokens, model);
      const vendor = provider === 'claude' ? 'anthropic' : backend;
      const base = model.startsWith(`${vendor}/`) ? model.slice(vendor.length + 1) : model;
      const canonical = canonicalAliases.get(base) ?? base;
      assert.equal(result.canonicalModel, canonical, model);
      assert.equal(book.aliases[canonical], canonical, model);
      assert.equal(book.aliases[`${vendor}/${canonical}`], canonical, model);
    }
    assert.deepEqual(missing.sort(), [...dashboardOnly[backend]].sort(),
      `Review ${backend} coverage and version the reference before adding rates or aliases`);
  });
  test(`${backend} cannot silently redefine an issued achievement pricebook`, () => {
    const book = getAchievementMoneyPricebook(backend);
    const canonical = JSON.stringify(book, (_, value) => value && typeof value === 'object'
      ? Object.fromEntries(Object.keys(value).sort().map(key => [key, value[key]])) : value);
    assert.equal(createHash('sha256').update(canonical).digest('hex'), fingerprints[book.version],
      `Review ${book.version}. Changed rates or aliases require a new reference version.`);
  });
  test(`${backend} current reference is registered for its own provider only`, () => {
    const { version, referenceDate } = getAchievementMoneyPricebook(backend);
    assert.ok(version.startsWith(`api-reference-${referenceDate.slice(0, 7)}-${backend}-v`), version);
    for (const owner of new Set(Object.values(providers))) {
      assert.equal(isPublishedAchievementReferencePricebook(owner, version), owner === provider, version);
    }
  });
}

test('a custom dashboard model cannot expand built-in or achievement coverage', t => {
  const model = 'gpt-custom-local';
  const ids = getBuiltInModelIds();
  t.after(() => { setCustomModelPricing(''); });
  assert.ok(setCustomModelPricing(JSON.stringify({ [model]: { input: 2, output: 8 } })).ok);
  assert.equal(getStrictModelPricing(model)?.source, 'custom');
  assert.deepEqual(getBuiltInModelIds(), ids);
  assert.equal(getExactModelPricing(model), null);
  assert.equal(priceAchievementModelBucket({ provider: 'codex', model,
    tokens: { inputTotal: 1, outputTotal: 1, cachedInput: 0, reasoningOutput: 0 } }, 'openai').reason, 'unknown-model');
});
