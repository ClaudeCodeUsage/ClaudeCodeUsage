// Localization coverage for the quota strings. A missing locale here fails
// silently at runtime (settingText returns {} and the settings panel quietly
// falls back to English), so the gap is only ever visible in a test.
//
// settings.ts imports vscode and so cannot be loaded under plain node:test.
// The catalog keys are therefore read out of its source text, which keeps this
// a repository-invariant check rather than a behaviour test of SettingsStore.

import * as fs from 'fs';
import * as path from 'path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { I18n } from '../i18n';
import { SupportedLanguage } from '../types';

// Every UI locale the repository policy requires.
const LOCALES: SupportedLanguage[] = ['en', 'de-DE', 'zh-TW', 'zh-CN', 'ja', 'ko', 'pt-BR', 'id'];
// English lives in the settings catalog itself, not the per-locale override table.
const TRANSLATED = LOCALES.filter((l) => l !== 'en');

/** Setting keys declared in the SETTINGS catalog, read from source. */
function catalogKeys(): string[] {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'settings.ts'), 'utf8');
  const catalog = src.slice(src.indexOf('export const SETTINGS'), src.indexOf('export class SettingsStore'));
  const keys = [...catalog.matchAll(/^\s{4}key: '([^']+)',$/gm)].map((m) => m[1]);
  assert.ok(keys.length > 20, `expected to parse the settings catalog, got ${keys.length} keys`);
  return keys;
}

function withLanguage<T>(lang: SupportedLanguage, fn: () => T): T {
  const previous = I18n.getCurrentLanguage();
  I18n.setLanguage(lang);
  try {
    return fn();
  } finally {
    I18n.setLanguage(previous);
  }
}

test('the quota tooltip strings exist in every UI locale', () => {
  for (const lang of LOCALES) {
    withLanguage(lang, () => {
      const t = I18n.t.popup;
      for (const key of ['quota5h', 'quotaWeekly', 'quotaAllModels', 'quotaScoped', 'quotaCredits'] as const) {
        assert.equal(typeof t[key], 'string', `${lang}: popup.${key} must be a string`);
        assert.ok(t[key].length > 0, `${lang}: popup.${key} must not be empty`);
      }
    });
  }
});

test('showScopedWeekly is translated in every non-English locale', () => {
  for (const lang of TRANSLATED) {
    withLanguage(lang, () => {
      const text = I18n.settingText('showScopedWeekly');
      assert.ok(text.label, `${lang}: showScopedWeekly needs a label`);
      assert.ok(text.help, `${lang}: showScopedWeekly needs help text`);
    });
  }
});

test('weekly API-equivalent value copy names periods without treating a future reset as the week name', () => {
  for (const lang of LOCALES) {
    withLanguage(lang, () => {
      const copy = I18n.t.weeklyValue;
      assert.match(copy.calendarFallback, /UTC/, lang);
      for (const key of [
        'period',
        'currentPeriod',
        'currentPeriodShort',
        'resetsAt',
        'calendarFallback',
        'boundaryApproximate',
      ] as const) {
        assert.equal(typeof copy[key], 'string', `${lang}: weeklyValue.${key} must be a string`);
        assert.ok(copy[key].length > 0, `${lang}: weeklyValue.${key} must not be empty`);
      }
    });
  }
});

test('weekly API-equivalent value panel is a shared default-on feature setting', () => {
  const src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'settings.ts'), 'utf8');
  const match = src.match(/\{\s*key: 'showWeeklyEquivalentValue',[\s\S]*?\n\s*\},/);
  assert.ok(match, 'showWeeklyEquivalentValue must be declared in the settings catalog');
  assert.match(match[0], /type: 'boolean'/);
  assert.match(match[0], /default: true/);
  assert.match(match[0], /storage: 'state'/);
  assert.match(match[0], /group: 'features'/);
  assert.match(match[0], /providers: \['claude', 'codex', 'antigravity'\]/);
});

test('showWeeklyEquivalentValue is translated in every non-English locale', () => {
  for (const lang of TRANSLATED) {
    withLanguage(lang, () => {
      const text = I18n.settingText('showWeeklyEquivalentValue');
      assert.ok(text.label, `${lang}: showWeeklyEquivalentValue needs a label`);
      assert.ok(text.help, `${lang}: showWeeklyEquivalentValue needs help text`);
    });
  }
});

test('the retired showOpusWeekly key is gone from the catalog and the locales', () => {
  // Its stored value still migrates (SettingsStore.migrateScopedWeekly); what
  // must not survive is a second, dead entry in the settings panel.
  assert.equal(catalogKeys().includes('showOpusWeekly'), false);
  for (const lang of TRANSLATED) {
    withLanguage(lang, () => {
      assert.deepEqual(I18n.settingText('showOpusWeekly'), {}, `${lang}: showOpusWeekly should be untranslated`);
    });
  }
});

test('every settings-catalog key has a label in every non-English locale', () => {
  // The invariant the quota rename could have broken repo-wide: renaming a key
  // without touching SETTINGS_I18N leaves that row silently English.
  const keys = catalogKeys();
  const missing: string[] = [];
  for (const lang of TRANSLATED) {
    withLanguage(lang, () => {
      for (const key of keys) {
        if (!I18n.settingText(key).label) {
          missing.push(`${lang}:${key}`);
        }
      }
    });
  }
  assert.deepEqual(missing, [], `untranslated setting labels: ${missing.join(', ')}`);
});

test('BYOK privacy copy points every locale to SecretStorage, not plaintext settings', () => {
  for (const lang of LOCALES) {
    withLanguage(lang, () => {
      const text = lang === 'en'
        ? (() => {
            const src = fs.readFileSync(path.join(__dirname, '..', '..', 'src', 'settings.ts'), 'utf8');
            const match = src.match(/key: 'advice\.apiKey',[\s\S]*?help: '([^']+)'/);
            return { help: match?.[1] ?? '' };
          })()
        : I18n.settingText('advice.apiKey');
      assert.match(text.help ?? '', /SecretStorage/, `${lang}: BYOK help must name SecretStorage`);
      assert.doesNotMatch(
        I18n.t.popup.adviceDemoNotice,
        /claudeCodeUsage\.advice\.apiKey/,
        `${lang}: demo must not direct users to the retired plaintext setting`,
      );
      assert.ok(I18n.t.popup.secretMigrationFailed.length > 20, `${lang}: needs migration failure copy`);
      assert.ok(I18n.t.popup.secretMigrationWorkspace.length > 20, `${lang}: needs workspace migration copy`);
      assert.doesNotMatch(
        I18n.t.popup.secretMigrationFailed + I18n.t.popup.secretMigrationWorkspace,
        /\$\{|apiKey\}|\.message/,
        `${lang}: failure copy must be fixed and never interpolate a provider error`,
      );
    });
  }
});
