import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { I18n, SUPPORTED_LANGUAGES } from '../i18n';
import type { WebviewHost } from '../webview/types';

function loadSettings(): typeof import('../settings') {
  const loader = require('node:module');
  const original = loader._load;
  const workspace = { getConfiguration: () => ({ get: (_key: string, fallback: unknown) => fallback }) };
  loader._load = function (name: string, ...args: unknown[]): unknown {
    return name === 'vscode' ? { workspace } : original.call(this, name, ...args);
  };
  try { return require('../settings'); } finally { loader._load = original; }
}

const { SETTINGS, SettingsStore, settingAppliesToProvider } = loadSettings();
const providers = ['claude', 'codex', 'antigravity'] as const;
const combinations = ['claude+codex', 'claude+antigravity', 'codex+antigravity', 'claude+codex+antigravity'];
const metrics = ['weekly', 'fiveHour', 'usage'];

function store(state = new Map<string, unknown>()) {
  return new SettingsStore({
    globalState: {
      get: (key: string, fallback?: unknown) => state.get(key) ?? fallback,
      update: async (key: string, value: unknown) => {
        if (value === undefined) state.delete(key);
        else state.set(key, value);
      },
    },
  } as unknown as import('vscode').ExtensionContext);
}

test('all three panels share provider choices, comparison metrics and the existing quota switch', () => {
  const index = SETTINGS.findIndex(entry => entry.key === 'statusBarProvider');
  assert.deepEqual(SETTINGS[index].enumValues, ['auto', ...providers, ...combinations]);
  assert.equal(SETTINGS[index + 1].key, 'statusBarMultiMetric');
  assert.deepEqual(SETTINGS[index + 1].enumValues, metrics);
  for (const key of ['statusBarProvider', 'statusBarMultiMetric', 'usageLimitTracking']) {
    const def = SETTINGS.find(entry => entry.key === key)!;
    for (const provider of providers) assert.ok(settingAppliesToProvider(def, provider), provider + ' ' + key);
  }
});

test('provider combinations and metrics persist through reload and backup without enabling tracking', async () => {
  const state = new Map<string, unknown>();
  const source = store(state);
  const destination = store();
  assert.equal(source.get('statusBarProvider'), 'auto');
  assert.equal(source.get('statusBarMultiMetric'), 'weekly');
  await destination.set('usageLimitTracking', false);
  for (const provider of combinations) {
    for (const metric of metrics) {
      await source.set('statusBarProvider', provider);
      await source.set('statusBarMultiMetric', metric);
      const restored = store(state);
      assert.equal(restored.get('statusBarProvider'), provider);
      assert.equal(restored.get('statusBarMultiMetric'), metric);
      const json = restored.exportPreferences();
      assert.doesNotMatch(json, /usageLimitTracking/);
      await destination.importPreferences(json);
      assert.equal(destination.get('statusBarProvider'), provider);
      assert.equal(destination.get('statusBarMultiMetric'), metric);
      assert.equal(destination.get('usageLimitTracking'), false);
    }
  }
  for (const preferences of [{ statusBarProvider: 'codex+codex' }, { statusBarMultiMetric: 'daily' }]) {
    await assert.rejects(destination.importPreferences(JSON.stringify({ schemaVersion: 1, preferences })), /invalid-settings/);
  }
  await destination.reset('statusBarProvider');
  await destination.reset('statusBarMultiMetric');
  assert.equal(destination.get('statusBarProvider'), 'auto');
  assert.equal(destination.get('statusBarMultiMetric'), 'weekly');
  assert.equal(destination.get('usageLimitTracking'), false);
});

test('every locale renders the saved combination and translated comparison choices', async () => {
  const { renderSettingRow } = require('../webview/panels/settingsPanel') as typeof import('../webview/panels/settingsPanel');
  const host = { escapeHtml: (value: string) => value } as unknown as WebviewHost;
  const saved = store();
  await saved.set('statusBarProvider', 'codex+antigravity');
  await saved.set('statusBarMultiMetric', 'fiveHour');
  const previous = I18n.getCurrentLanguage();
  try {
    for (const locale of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(locale);
      for (const key of ['statusBarProvider', 'statusBarMultiMetric']) {
        const field = saved.snapshot().find(row => row.key === key)!;
        const html = renderSettingRow.call(host, field);
        const copy = I18n.settingText(key);
        assert.ok(copy.label && html.includes(copy.label), locale);
        assert.ok(copy.help && html.includes(copy.help), locale);
        assert.ok(html.includes(`<option value="${field.value}" selected>`), locale);
        if (key === 'statusBarProvider') {
          assert.match(html, /Claude \+ Codex \+ Antigravity/);
        } else {
          assert.equal((html.match(/<option /g) ?? []).length, 3);
          if (locale !== 'en') assert.doesNotMatch(html, /Weekly quota used|5-hour quota used|Provider usage/);
        }
      }
    }
  } finally {
    I18n.setLanguage(previous);
  }
});
