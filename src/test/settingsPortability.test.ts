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

test('serializePortableSettings excludes secrets, hidden settings, and machine paths', () => {
  const snapshot = makeSnapshot({
    dataDirectory: '/Users/fixture/.claude',
    'codex.dataDirectory': '/Users/fixture/.codex',
    'antigravity.dataDirectory': '/Users/fixture/.gemini/antigravity',
    'antigravity.quota.cliPath': '/usr/local/bin/agy',
    dailyBudgetUsd: 25,
    displayCurrency: 'CNY',
  });
  const exported = JSON.parse(serializePortableSettings(snapshot, '2026-12-07T00:00:00Z')) as {
    format: string;
    schemaVersion: number;
    settings: Record<string, unknown>;
  };
  assert.equal(exported.format, 'claude-code-usage-settings');
  assert.equal(exported.schemaVersion, 1);
  assert.equal(exported.settings.dailyBudgetUsd, 25);
  assert.equal(exported.settings.displayCurrency, 'CNY');
  assert.equal('advice.apiKey' in exported.settings, false);
  for (const excluded of EXCLUDED_PORTABLE_SETTING_KEYS) {
    assert.equal(excluded in exported.settings, false, `must exclude ${excluded}`);
  }
});

test('parsePortableSettingsImport validates payloads, isolates invalid entries, and protects excluded keys', () => {
  const current = makeSnapshot({ dailyBudgetUsd: 10, compactNumbers: false });
  const incoming = JSON.stringify({
    format: 'claude-code-usage-settings',
    schemaVersion: 1,
    settings: {
      dailyBudgetUsd: 50,
      monthlyBudgetUsd: 300,
      compactNumbers: false, // unchanged
      'advice.apiKey': 'sk-secret-must-never-apply',
      dataDirectory: '/tmp/evil-path',
      'codex.statusBarUsageFormat': 'CX {invalid}',
      customModelPricing: '{not-valid-json',
      unknownLegacyKey: 123,
    },
  });

  const result = parsePortableSettingsImport(incoming, current);
  assert.equal(result.ok, true);
  if (!result.ok) return;
  assert.deepEqual(result.changes, [
    { key: 'dailyBudgetUsd', from: 10, to: 50 },
    { key: 'monthlyBudgetUsd', from: 0, to: 300 },
  ]);
  assert.equal(result.unchangedCount, 1);
  assert.deepEqual(result.excludedKeys.sort(), ['advice.apiKey', 'dataDirectory']);
  assert.deepEqual(result.invalidKeys.sort(), ['codex.statusBarUsageFormat', 'customModelPricing']);
  assert.deepEqual(result.skippedKeys, ['unknownLegacyKey']);
});

test('parsePortableSettingsImport rejects oversized, malformed, and unsupported backup payloads', () => {
  const current = makeSnapshot();
  assert.deepEqual(parsePortableSettingsImport('x'.repeat(MAX_SETTINGS_IMPORT_BYTES + 1), current), {
    ok: false,
    errorCode: 'too-large',
  });
  assert.deepEqual(parsePortableSettingsImport('{bad-json', current), {
    ok: false,
    errorCode: 'invalid-json',
  });
  assert.deepEqual(parsePortableSettingsImport('{"format":"other","schemaVersion":1,"settings":{}}', current), {
    ok: false,
    errorCode: 'invalid-format',
  });
  assert.deepEqual(
    parsePortableSettingsImport('{"format":"claude-code-usage-settings","schemaVersion":99,"settings":{}}', current),
    { ok: false, errorCode: 'unsupported-version' },
  );
});

test('backups keep advice destinations, private text and local permissions on the original machine', () => {
  const sensitive = {
    'advice.apiUrl': 'https://example.invalid?token=private',
    'advice.userContext': 'project /srv/private',
    'advice.model': 'private-deployment',
    'antigravity.quota.enabled': true,
    enableSessionActions: true,
    showCostliestMessages: true,
  };
  const backup = serializePortableSettings(makeSnapshot(sensitive));
  for (const key of Object.keys(sensitive)) assert.ok(!(key in JSON.parse(backup).settings), key);
  const result = parsePortableSettingsImport(JSON.stringify({
    ...JSON.parse(backup), settings: { ...sensitive, dailyBudgetUsd: 20 },
  }), makeSnapshot());
  assert.ok(result.ok);
  assert.deepEqual(result.changes.map(c => c.key), ['dailyBudgetUsd']);
  assert.deepEqual(result.excludedKeys.sort(), Object.keys(sensitive).sort());
});
