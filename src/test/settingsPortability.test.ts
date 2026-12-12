import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import Module = require('node:module');

const originalLoad = (Module as unknown as { _load: Function })._load;
(Module as unknown as { _load: Function })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === 'vscode') {
    return {
      env: { language: 'en' },
      workspace: { getConfiguration: () => ({ get: (_k: string, d: unknown) => d }) },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

import { SETTINGS, type SettingView } from '../settings';
import {
  EXCLUDED_PORTABLE_SETTING_KEYS,
  MAX_SETTINGS_IMPORT_BYTES,
  parsePortableSettingsImport,
  serializePortableSettings,
} from '../settingsPortability';

function makeSnapshot(overrides: Record<string, unknown> = {}): SettingView[] {
  return SETTINGS.map((def) =>
    def.storage === 'secret'
      ? { ...def, value: '', configured: true }
      : { ...def, value: (def.key in overrides ? overrides[def.key] : def.default) as boolean | number | string },
  );
}

const localSettings = {
  'antigravity.quota.enabled': true,
  'antigravity.inferProjects': false,
  usageLimitTracking: false,
  showCostliestMessages: true,
  enableSessionActions: true,
  'advice.apiFormat': 'anthropic',
};

const newSettings = {
  dailyBudgetUsd: 25,
  monthlyBudgetUsd: 300,
  budgetAlertNotifications: true,
  enableSidebarCompanion: true,
  statusBarHoverQuickActions: true,
  statusBarHoverMultiProvider: true,
};

const privateText = {
  'advice.apiUrl': 'https://example.invalid?token=private',
  'advice.userContext': 'project /srv/private',
  'advice.model': 'private-deployment',
  'codex.statusBarUsageFormat': 'CX {input}',
  statusBarQuotaFormat: '{5h.used}',
  customModelPricing: '{"example":0}',
};

test('exports only validated v1 preferences and round-trips the new numeric and boolean options', () => {
  const snapshot = makeSnapshot({
    ...newSettings, ...localSettings, ...privateText, displayCurrency: 'CNY',
    dataDirectory: '/synthetic/private', decimalPlaces: -1, timezone: 'Invalid/Zone',
  });
  const raw = serializePortableSettings(snapshot);
  const backup = JSON.parse(raw);
  assert.deepEqual(Object.keys(backup).sort(), ['preferences', 'schemaVersion']);
  assert.equal(backup.schemaVersion, 1);
  assert.equal(backup.preferences.displayCurrency, 'CNY');
  for (const [key, value] of Object.entries(newSettings)) assert.equal(backup.preferences[key], value, key);
  for (const item of snapshot) {
    if (item.type === 'string' || item.visible === false || EXCLUDED_PORTABLE_SETTING_KEYS.has(item.key)) {
      assert.equal(item.key in backup.preferences, false, item.key);
    }
  }
  for (const key of [...Object.keys(localSettings), 'decimalPlaces', 'timezone']) {
    assert.equal(key in backup.preferences, false, key);
  }
  const result = parsePortableSettingsImport(raw, makeSnapshot());
  assert.ok(result.ok);
  assert.deepEqual(Object.fromEntries(result.changes.map(({ key, to }) => [key, to])),
    { ...newSettings, displayCurrency: 'CNY' });
});

test('accepts original v1 and legacy candidate backups but never transfers local permissions or text', () => {
  for (const [backup, skipped] of [
    [{ schemaVersion: 1, preferences: { ...localSettings, dailyBudgetUsd: 50 } }, localSettings],
    [{ format: 'claude-code-usage-settings', schemaVersion: 1, exportedAt: '2026-12-01T00:00:00Z',
       settings: { ...localSettings, ...privateText, dailyBudgetUsd: 50 } }, { ...localSettings, ...privateText }],
  ] as const) {
    const result = parsePortableSettingsImport(JSON.stringify(backup), makeSnapshot({ dailyBudgetUsd: 10 }));
    assert.ok(result.ok);
    assert.deepEqual(result.changes, [{ key: 'dailyBudgetUsd', from: 10, to: 50 }]);
    assert.deepEqual(result.excludedKeys.sort(), Object.keys(skipped).sort());
  }
});

test('rejects the complete import on malformed, unsupported, unknown or invalid values in either envelope', () => {
  const current = makeSnapshot();
  for (const raw of [
    '{bad-json', 'null', '[]', '{"format":"other","schemaVersion":1,"settings":{}}',
    '{"schemaVersion":1,"preferences":{},"settings":{}}',
    '{"schemaVersion":1,"preferences":{"customModelPricing":""}}',
    '{"schemaVersion":1,"preferences":{"advice.apiUrl":"https://example.invalid"}}',
    '{"schemaVersion":1,"preferences":{},"extra":true}',
    '{"schemaVersion":2,"preferences":{}}',
  ]) assert.equal(parsePortableSettingsImport(raw, current).ok, false, raw);
  for (const [key, value] of [
    ['__proto__', {}], ['advice.apiKey', 'private'], ['dataDirectory', '/private'], ['showHeatmap', false],
    ['decimalPlaces', -1], ['displayCurrency', 'bad'], ['timezone', 'Invalid/Zone'], ['showCost', 'true'],
    ['unknown', 1], ['antigravity.quota.enabled', 'yes'], ['advice.apiFormat', 'invalid'],
  ] as const) {
    const rows = { dailyBudgetUsd: 50, [key]: value };
    for (const backup of [
      { schemaVersion: 1, preferences: rows },
      { format: 'claude-code-usage-settings', schemaVersion: 1, settings: rows },
    ]) assert.equal(parsePortableSettingsImport(JSON.stringify(backup), current).ok, false, key);
  }
  assert.equal(MAX_SETTINGS_IMPORT_BYTES, 64 * 1024);
  const atLimit = '{"schemaVersion":1,"preferences":{}}'.padEnd(MAX_SETTINGS_IMPORT_BYTES);
  assert.equal(parsePortableSettingsImport(atLimit, current).ok, true);
  assert.equal(parsePortableSettingsImport(atLimit + ' ', current).ok, false);
});
