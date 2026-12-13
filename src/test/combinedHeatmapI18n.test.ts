import * as fs from 'node:fs';
import * as path from 'node:path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  I18n,
  SHARING_WORKSPACE_TRANSLATIONS,
  SharingWorkspaceTranslations,
} from '../i18n';
import { SupportedLanguage } from '../types';
import { combinedHeatmapUiCopy } from '../webview/sharingCopy';

const LOCALES: SupportedLanguage[] = ['en', 'de-DE', 'zh-TW', 'zh-CN', 'ja', 'ko', 'pt-BR', 'id', 'tr', 'fr'];
const WEBVIEW_TYPES_SOURCE = fs.readFileSync(
  path.join(__dirname, '..', '..', 'src', 'webview', 'types.ts'),
  'utf8',
);
function combinedCopyFields(): string[] {
  const start = WEBVIEW_TYPES_SOURCE.indexOf('interface CombinedHeatmapUiCopy {');
  const end = WEBVIEW_TYPES_SOURCE.indexOf('\n}', start);
  assert.ok(start >= 0 && end > start, 'CombinedHeatmapUiCopy interface must exist');
  const fields = [...WEBVIEW_TYPES_SOURCE.slice(start, end).matchAll(/^\s+(\w+): string;$/gm)]
    .map((match) => match[1]);
  assert.equal(fields.length, 41, 'the combined presentation copy contract changed; update locale coverage');
  return fields;
}

test('every locale retains complete combined-presentation copy', () => {
  const fields = combinedCopyFields().sort();
  for (const locale of LOCALES) {
    const copy = combinedHeatmapUiCopy(locale);
    assert.deepEqual(Object.keys(copy).sort(), fields, locale);
    for (const [field, translation] of Object.entries(copy)) {
      assert.ok(translation.trim().length > 0, locale + ':' + field);
    }
  }
});

test('every locale owns complete active sharing-workspace copy', () => {
  const englishFields = Object.keys(
    SHARING_WORKSPACE_TRANSLATIONS.en,
  ) as (keyof SharingWorkspaceTranslations)[];
  assert.ok(englishFields.length >= 40, 'the unified sharing workspace copy contract is unexpectedly small');

  for (const locale of LOCALES) {
    const copy = SHARING_WORKSPACE_TRANSLATIONS[locale];
    assert.deepEqual(
      Object.keys(copy).sort(),
      [...englishFields].sort(),
      `${locale}: sharing copy fields`,
    );
    for (const field of englishFields) {
      assert.ok(copy[field].trim().length > 0, `${locale}:${field}`);
    }
  }
});

test('I18n exposes the selected locale sharing-workspace copy without fallback', () => {
  for (const locale of LOCALES) {
    I18n.setLanguage(locale);
    assert.strictEqual(I18n.sharingWorkspace, SHARING_WORKSPACE_TRANSLATIONS[locale]);
  }
});
