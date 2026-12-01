import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { parseCustomModelPricing } from '../pricing';
import {
  pricingEditorRowsFromJson,
  pricingEditorRowsToJson,
  renderStatusTemplatePreview,
} from '../webview/settingsUxModel';

test('sample quota and usage previews use the real status formatters', () => {
  assert.equal(renderStatusTemplatePreview('claude', '{5h.pct} · {5h.eta} · {wk.reset}'), '68% · 36m · 2.5d');
  assert.equal(renderStatusTemplatePreview('claude', '{5h_eta:units} {{remaining}}'), '36m {remaining}');
  assert.equal(renderStatusTemplatePreview('claude', ''), '5h 68% · wk 22%');
  assert.equal(renderStatusTemplatePreview('codex', 'In {input} / Out {output} / {cacheHitRate}%'), 'In 125k / Out 8k / 72%');
  for (const invalid of ['{5h.unknown}', '{wk.eta}', '{5h.pct', 'label }']) {
    assert.equal(renderStatusTemplatePreview('claude', invalid), undefined);
  }
  assert.equal(renderStatusTemplatePreview('codex', '{cost}'), undefined);
});

test('the pricing table round-trips representations, optional fields, and unknown metadata', () => {
  const original = {
    'gateway/*': 0,
    'gateway/model@service[2]+': { input: 1, output: 2.5, cacheRead: 0, metadata: '模型 <&\"中' },
    'gateway/blocked': ' IGNORE ',
  };
  const rows = pricingEditorRowsFromJson(JSON.stringify(original));
  assert.ok(rows);
  assert.deepEqual(rows.map((row) => row.mode), ['free', 'rates', 'ignore']);
  const roundtrip = pricingEditorRowsToJson(rows);
  assert.ok(roundtrip);
  assert.deepEqual(JSON.parse(roundtrip), original);
  assert.ok(parseCustomModelPricing(roundtrip).ok);

  rows[1].rates.cacheWrite = 3;
  const edited = pricingEditorRowsToJson(rows);
  assert.ok(edited);
  assert.deepEqual(JSON.parse(edited), {
    ...original,
    'gateway/model@service[2]+': { ...original['gateway/model@service[2]+'], cacheWrite: 3 },
  });
});

test('invalid raw drafts, invalid rates and duplicate edits fail closed', () => {
  for (const raw of ['{"incomplete":', '{"模型":0}', '{"<script>":0}', '{"m":{"input":-1,"output":0}}']) {
    assert.equal(pricingEditorRowsFromJson(raw), undefined);
  }
  assert.equal(pricingEditorRowsToJson([
    { model: 'm', mode: 'free', rates: {} },
    { model: 'm', mode: 'ignore', rates: {} },
  ]), undefined);
  assert.equal(pricingEditorRowsToJson([{ model: 'm', mode: 'rates', rates: { input: NaN, output: 0 } }]), undefined);
  assert.deepEqual(pricingEditorRowsFromJson(' '), []);
});
