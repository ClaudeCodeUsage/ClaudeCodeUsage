import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { ANTIGRAVITY_COPY_EN } from '../antigravityView';
import { CODEX_COPY_EN } from '../codexView';
import { I18n, SUPPORTED_LANGUAGES } from '../i18n';

test('analysis hints keep model-independent states and localized API pricing coverage', () => {
  const previous = I18n.getCurrentLanguage();
  try {
    for (const language of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(language);
      const { popup, providers } = I18n.t;
      assert.doesNotMatch(popup.thinkingHidden, /Fable|Opus/i, language);
      assert.doesNotMatch(popup.calibratedNote, /analysis\.calibrate/, language);
      assert.ok(popup.workflowNativeHint.includes(popup.sessions), language);
      for (const provider of [providers.codex, providers.antigravity]) {
        assert.match(provider.apiEquivalentCostHelp, /API/, language);
        assert.deepEqual(provider.apiEquivalentCostHelp.match(/\{[^}]+\}/g), ['{coverage}'], language);
      }
    }
    I18n.setLanguage('en');
    const { codex, antigravity } = I18n.t.providers;
    assert.equal(antigravity.apiEquivalentCostHelp, ANTIGRAVITY_COPY_EN.apiEquivalentCostHelp);
    for (const key of ['apiEquivalentCostHelp', 'postPatchToolCallsPerPatchCall', 'structuralProxy', 'observedSessionDuration'] as const) {
      assert.equal(codex[key], CODEX_COPY_EN[key], key);
    }
  } finally {
    I18n.setLanguage(previous);
  }
});
