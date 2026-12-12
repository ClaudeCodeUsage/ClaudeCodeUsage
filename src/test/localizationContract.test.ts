import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { Script } from 'node:vm';
import { ACHIEVEMENT_COPY, I18n, SHARING_WORKSPACE_TRANSLATIONS } from '../i18n';
import type { SupportedLanguage } from '../types';

const root = resolve(__dirname, '../..');
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const languageOptions: string[] = manifest.contributes.configuration.properties['claudeCodeUsage.language'].enum;
const locales = Object.keys(ACHIEVEMENT_COPY).sort() as SupportedLanguage[];
const { renderHarness } = require(resolve(root, 'tests/ui/support/render-harness.cjs')) as {
  renderHarness(options: { locale: SupportedLanguage; theme: string; provider: string }): Promise<string>;
};

test('manifest, translation catalogs and localized README navigation agree', () => {
  assert.deepEqual([...languageOptions].sort(), ['auto', ...locales].sort());
  assert.deepEqual(Object.keys(SHARING_WORKSPACE_TRANSLATIONS).sort(), locales);
  const mainReadme = readFileSync(resolve(root, 'README.md'), 'utf8');
  for (const locale of locales) {
    const file = `README-${locale}.md`;
    assert.ok(mainReadme.includes(`](${file})`), file);
    const readme = readFileSync(resolve(root, file), 'utf8');
    assert.match(readme, /^# .+/m, file);
  }
});

for (const locale of locales) {
  test(`${locale}: provider dashboard renders localized navigation and a valid document language`, async () => {
    const previous = I18n.getCurrentLanguage();
    const previousTimezone = I18n.getTimezone();
    try {
      I18n.setLanguage('auto', locale);
      assert.equal(I18n.getCurrentLanguage(), locale);
      for (const provider of ['claude', 'codex', 'compare']) {
        const html = await renderHarness({ locale, theme: 'dark', provider });
        assert.ok(html.includes(`<html lang="${locale}">`), provider);
        assert.ok(html.includes(I18n.t.popup.settingsTab), provider);
        assert.ok(html.includes(SHARING_WORKSPACE_TRANSLATIONS[locale].eyebrow), provider);
        assert.doesNotMatch(html, />\s*(?:undefined|null)\s*</u);
        for (const [, attrs, script] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
          if (attrs.includes('type="application/json"')) {
            assert.doesNotThrow(() => JSON.parse(script), `${locale}: ${provider} bootstrap`);
            continue;
          }
          assert.doesNotThrow(() => new Script(script), `${locale}: ${provider} client script`);
        }
      }
    } finally {
      I18n.setLanguage(previous);
      I18n.setTimezone(previousTimezone);
    }
  });
}
