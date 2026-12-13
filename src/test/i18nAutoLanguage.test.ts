import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { I18n } from '../i18n';

test('auto language follows the editor locale for every supported family', () => {
  const previous = I18n.getCurrentLanguage();
  try {
    for (const [editorLocale, expected] of [
      ['de-CH', 'de-DE'],
      ['pt-BR', 'pt-BR'],
      ['zh-HK', 'zh-TW'],
      ['zh-CN', 'zh-CN'],
      ['ja-JP', 'ja'],
      ['ko-KR', 'ko'],
      ['id-ID', 'id'],
      ['tr', 'tr'],
      ['tr-TR', 'tr'],
      ['tr_TR.UTF-8', 'tr'],
      ['fr', 'fr'],
      ['fr-CA', 'fr'],
      ['fr_FR.UTF-8', 'fr'],
      ['en-US', 'en'],
    ] as const) {
      I18n.setLanguage('auto', editorLocale);
      assert.equal(I18n.getCurrentLanguage(), expected, editorLocale);
    }
  } finally {
    I18n.setLanguage(previous);
  }
});

test('Turkish is selectable and keeps localized copy and Intl formatting', () => {
  const previous = I18n.getCurrentLanguage();
  try {
    I18n.setLanguage('auto', 'tr-TR');
    const copy = I18n.t;
    I18n.setLanguage('tr', 'de-DE');
    assert.strictEqual(I18n.t, copy);
    assert.equal(I18n.getLanguageName(), 'Türkçe (Turkish)');
    assert.equal(I18n.t.popup.inputTokens, 'Giriş belirteçleri');
    assert.equal(I18n.t.providers.codex.cachedInput, 'Önbelleğe alınmış giriş');
    assert.equal(I18n.t.providers.antigravity.efforts, 'Akıl yürütme düzeyi');
    assert.equal(I18n.sharingWorkspace.eyebrow, 'Paylaş');
    assert.equal(I18n.settingText('language').label, 'Arayüz dili');
    assert.equal(new Intl.NumberFormat(I18n.getLocale()).format(1234.5), '1.234,5');
  } finally {
    I18n.setLanguage(previous);
  }
});

test('manual French selection matches the regional editor locale', () => {
  const previous = I18n.getCurrentLanguage();
  try {
    I18n.setLanguage('auto', 'fr-CA');
    const copy = I18n.t;
    I18n.setLanguage('fr', 'en-US');
    assert.strictEqual(I18n.t, copy);
    assert.equal(I18n.getLanguageName(), 'Français (French)');
    assert.equal(I18n.t.popup.inputTokens, 'Tokens d’entrée');
    assert.equal(I18n.t.providers.codex.cachedInput, 'Entrée en cache');
    assert.equal(I18n.t.providers.antigravity.efforts, 'Effort de raisonnement');
    assert.equal(I18n.settingText('language').label, 'Langue d’affichage');
  } finally {
    I18n.setLanguage(previous);
  }
});

test('unsupported and tampered locales cannot select inherited properties', () => {
  const previous = I18n.getCurrentLanguage();
  try {
    for (const tag of ['tricky', 'tr<script>', '__proto__', 'constructor', 'toString']) {
      I18n.setLanguage('auto', tag);
      assert.equal(I18n.getCurrentLanguage(), 'en', tag);
      I18n.setLanguage(tag as ReturnType<typeof I18n.getCurrentLanguage>);
      assert.equal(I18n.getCurrentLanguage(), 'en', tag);
      assert.equal(I18n.t.popup.today, 'Today', tag);
    }
  } finally {
    I18n.setLanguage(previous);
  }
});
