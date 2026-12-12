import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { I18n } from '../i18n';
import { buildCodexUsageView } from '../providers/codex/codexUsage';
import { CODEX_WEBVIEW_NOW, codexWebviewFixture } from './codexWebviewFixtures';
import { MAX_SETTINGS_IMPORT_BYTES } from '../settingsPortability';

const saved: string[] = [];
const vscode = {
  env: { language: 'en' },
  Uri: { file: (fsPath: string) => ({ fsPath }) },
  window: {
    showQuickPick: async (items: { value: string }[]) => items.find(item => item.value === 'codex'),
    showSaveDialog: async ({ defaultUri }: any) => defaultUri,
    showOpenDialog: async () => [{ fsPath: '/synthetic/backup.json' }],
    showInformationMessage: async () => undefined,
    showErrorMessage: async () => undefined,
  },
  workspace: {
    getConfiguration: () => ({ get: () => undefined }),
    fs: {
      writeFile: async (_: unknown, data: Buffer) => { saved.push(data.toString()); },
      stat: async () => ({ size: MAX_SETTINGS_IMPORT_BYTES + 1 }),
      readFile: async () => Buffer.from('{}'),
    },
  },
};

function loadProvider() {
  const loader = require('node:module');
  const original = loader._load;
  loader._load = function (name: string, ...args: unknown[]) {
    return name === 'vscode' ? vscode : original.call(this, name, ...args);
  };
  try {
    return (require('../webview') as typeof import('../webview')).UsageWebviewProvider;
  } finally {
    loader._load = original;
  }
}
const Provider = loadProvider();
function host() {
  saved.length = 0;
  I18n.setTimezone('Asia/Hong_Kong');
  return Object.assign(Object.create(Provider.prototype), {
    currentProvider: 'compare', dataPanelCache: new Map(),
    globalTimeRange: { kind: 'custom', startDate: '2026-07-20', endDate: '2026-07-20' },
    providerAvailability: { claude: false, codex: true, codexData: true },
    dailyDataForEveryDay: [], dailyDataForRolling30Days: [],
    codexView: buildCodexUsageView(codexWebviewFixture(), CODEX_WEBVIEW_NOW),
  });
}

test('a provider export from Compare follows the selected provider and keeps the dashboard in place', async () => {
  const provider = host();
  await provider.exportUsageDataInteractive('daily', 'json');
  const payload = JSON.parse(saved[0]);
  assert.equal(payload.dataset, 'daily');
  assert.equal(payload.provider, 'codex');
  assert.equal(payload.rows.length, 1);
  assert.ok(payload.rows[0].threads > 0);
  assert.equal(payload.rows[0].messages_or_turns, null);
  assert.equal(provider.currentProvider, 'compare');
  await provider.exportUsageDataInteractive('sessions', 'csv');
  assert.match(saved[1], /^provider,session_number,project_name/);
  await provider.exportUsageDataInteractive('compare', 'json');
  assert.equal(JSON.parse(saved[2]).dataset, 'compare');
});

test('cancelling provider selection or encountering stale Claude data never writes a report', async t => {
  const provider = host();
  t.mock.method(vscode.window, 'showQuickPick', async () => undefined);
  await provider.exportUsageDataInteractive('sessions', 'csv');
  assert.deepEqual(saved, []);
  provider.currentProvider = 'claude';
  provider.error = 'source unavailable';
  provider.getClaudeRange = () => assert.fail('must not project stale records');
  await provider.exportUsageDataInteractive('sessions', 'json');
  assert.deepEqual(saved, []);
});

test('oversized settings files are rejected before allocating the file contents', async t => {
  const provider = host();
  provider.settings = { snapshot: () => [] };
  const read = t.mock.method(vscode.workspace.fs, 'readFile');
  const status = t.mock.method(provider, 'postPortabilityStatus', () => {});
  await provider.handleImportSettingsJson();
  assert.equal(read.mock.callCount(), 0);
  assert.equal(status.mock.calls[0].arguments[1], true);
});

test('a failed import restores existing values and clears newly created overrides', async t => {
  const provider = host();
  const { SettingsStore } = require('../settings');
  const values = new Map([['ccu.setting.dailyBudgetUsd', 11]]);
  provider.settings = new SettingsStore({ globalState: {
    get: (key: string, fallback: unknown) => values.get(key) ?? fallback,
    update: async (key: string, value: number | undefined) => {
      if (key === 'ccu.setting.compactNumbers') throw new Error('write failed');
      if (value === undefined) values.delete(key);
      else values.set(key, value);
    },
  } });
  const file = Buffer.from(JSON.stringify({
    format: 'claude-code-usage-settings', schemaVersion: 1,
    settings: { dailyBudgetUsd: 18, monthlyBudgetUsd: 100, compactNumbers: true },
  }));
  t.mock.method(vscode.workspace.fs, 'stat', async () => ({ size: file.length }));
  t.mock.method(vscode.workspace.fs, 'readFile', async () => file);
  t.mock.method(vscode.window, 'showInformationMessage', async () => I18n.t.dashboardNavigation.apply);
  const status = t.mock.method(provider, 'postPortabilityStatus', () => {});
  await provider.handleImportSettingsJson();
  assert.deepEqual([...values], [['ccu.setting.dailyBudgetUsd', 11]]);
  assert.equal(status.mock.calls[0].arguments[1], true);
});
