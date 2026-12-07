import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { I18n, SUPPORTED_LANGUAGES } from '../i18n';
import type { WebviewHost } from '../webview/types';

const optInSettings = [
  ['statusBarHoverQuickActions', 'statusBar'],
  ['statusBarHoverMultiProvider', 'statusBar'],
  ['enableSidebarCompanion', 'features'],
] as const;

function loadSettings(): typeof import('../settings') {
  const loader = require('node:module');
  const original = loader._load;
  loader._load = function (name: string, ...args: unknown[]): unknown {
    return name === 'vscode' ? {} : original.call(this, name, ...args);
  };
  try {
    return require('../settings');
  } finally {
    loader._load = original;
  }
}

test('native UX preferences default off and can only be opted into with true', async () => {
  const { SETTINGS, SettingsStore, settingAppliesToProvider } = loadSettings();
  const state = new Map<string, unknown>();
  const store = new SettingsStore({
    globalState: {
      get: (key: string, fallback?: unknown) => state.get(key) ?? fallback,
      update: async (key: string, value: unknown) => {
        if (value === undefined) state.delete(key);
        else state.set(key, value);
      },
    },
  } as unknown as import('vscode').ExtensionContext);

  for (const [key, group] of optInSettings) {
    const definition = SETTINGS.find((entry) => entry.key === key);
    assert.ok(definition, key);
    assert.equal(definition.type, 'boolean', key);
    assert.equal(definition.storage, 'state', key);
    assert.equal(definition.default, false, key);
    assert.equal(definition.group, group, key);
    assert.notEqual(definition.visible, false, key);
    for (const provider of ['claude', 'codex', 'antigravity'] as const) {
      assert.ok(settingAppliesToProvider(definition, provider), `${key} · ${provider}`);
    }
    assert.equal(store.get(key), false, key);
    state.set(`ccu.setting.${key}`, 'true');
    assert.equal(store.get(key), false, key);
    await store.set(key, 'false');
    assert.equal(state.get(`ccu.setting.${key}`), false, key);
    await store.set(key, true);
    assert.equal(store.get(key), true, key);
    await store.reset(key);
    assert.equal(store.get(key), false, key);
  }
});

test('the shared settings panel groups and localizes opt-ins for all providers', () => {
  const { SETTINGS } = loadSettings();
  const { renderSettingsPanel, renderSettingRow } = require('../webview/panels/settingsPanel') as
    typeof import('../webview/panels/settingsPanel');
  const definitions = SETTINGS.filter((entry) => optInSettings.some(([key]) => key === entry.key));
  const escapeHtml = (value: string) => value.replace(/[<>&"]/g, (ch) =>
    ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;' })[ch] ?? ch,
  );
  const host = {
    escapeHtml,
    settings: { snapshot: () => definitions.map((entry) => ({ ...entry, value: entry.default })) },
    renderSettingRow,
  } as unknown as WebviewHost;
  const previous = I18n.getCurrentLanguage();
  try {
    for (const locale of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(locale);
      for (const provider of ['claude', 'codex', 'antigravity'] as const) {
        const html = renderSettingsPanel.call(host, provider);
        const groups = html.split(/<div class="settings-group"[^>]*>/).slice(1);
        for (const [key, group] of optInSettings) {
          const copy = I18n.settingText(key);
          assert.ok(typeof copy.label === 'string' && copy.label.trim(), `${locale} · ${key} label`);
          assert.ok(typeof copy.help === 'string' && copy.help.trim(), `${locale} · ${key} help`);
          const heading = group === 'statusBar' ? I18n.t.popup.settingsGroupStatusBar
            : I18n.t.popup.settingsGroupFeatures;
          const section = groups.find((item) => item.startsWith(`<h3>${escapeHtml(heading)}</h3>`));
          assert.ok(section?.includes(`<label for="set_${key}">${escapeHtml(copy.label)}</label>`));
          assert.ok(section?.includes(`id="set_${key}" aria-describedby="set_${key}_help"`));
          assert.ok(section?.includes(`id="set_${key}_help">${escapeHtml(copy.help)}`));
          assert.match(html, new RegExp(`data-reset-keys="[^"]*&quot;${key}&quot;`));
        }
      }
    }
  } finally {
    I18n.setLanguage(previous);
  }
});

test('the companion uses a gated manifest view and native contributions are translated', () => {
  const root = resolve(__dirname, '../..');
  const readJson = (name: string) => JSON.parse(readFileSync(resolve(root, name), 'utf8'));
  const { contributes, version, dependencies } = readJson('package.json');
  assert.equal(version, '2.1.1');
  assert.deepEqual(Object.keys(dependencies ?? {}), []);
  const [container] = contributes.viewsContainers.activitybar;
  assert.match(container.id, /^[a-z0-9_-]+$/i);
  assert.equal(container.when, 'claudeCodeUsage.companionEnabled');
  assert.equal(container.icon, 'assets/sidebar-icon.svg');
  const [view] = contributes.views[container.id];
  assert.equal(view.when, container.when);
  assert.equal(view.type, 'webview');
  assert.equal(view.id, 'claudeCodeUsage.companionView');
  const titles = [container.title, view.name];
  for (const id of ['switchStatusBarProvider', 'refreshAllQuotas', 'openDashboardSettings', 'exportUsageData']) {
    const command = contributes.commands.find(
      (entry: {command: string}) => entry.command === `claudeCodeUsage.${id}`,
    );
    assert.ok(command, id);
    titles.push(command.title);
  }
  for (const locale of SUPPORTED_LANGUAGES) {
    const suffix = locale === 'en' ? '' : locale === 'de-DE' ? '.de' : `.${locale.toLowerCase()}`;
    const messages = readJson(`package.nls${suffix}.json`);
    for (const title of titles) {
      assert.match(title, /^%[^%]+%$/);
      assert.ok(messages[title.slice(1, -1)]?.trim(), `${locale} · ${title}`);
    }
  }
});
