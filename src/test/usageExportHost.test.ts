import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { constants as fsConstants } from 'node:fs';
import { I18n } from '../i18n';
import { buildCodexUsageView } from '../providers/codex/codexUsage';
import { CODEX_WEBVIEW_NOW, codexWebviewFixture } from './codexWebviewFixtures';
import { MAX_SETTINGS_IMPORT_BYTES } from '../settingsPortability';

const saved: string[] = [];
const settingsFiles = {
  open: async (_path: string, _flags: number): Promise<ReturnType<typeof fakeFile>> => {
    throw new Error('no synthetic file selected');
  },
  writeFile: async (_path: string, _data: string, _options: unknown) => {},
};

function fakeFile(bytes: Buffer, size = bytes.length, regular = true) {
  let read = 0;
  let closed = false;
  return {
    stat: async () => ({ size, isFile: () => regular }),
    read: async (buffer: Buffer, offset: number, length: number) => {
      const bytesRead = bytes.copy(buffer, offset, read, read + Math.min(128, length));
      read += bytesRead;
      return { bytesRead };
    },
    close: async () => { closed = true; },
    get bytesRead() { return read; },
    get closed() { return closed; },
  };
}
const vscode = {
  env: { language: 'en' },
  Uri: { file: (fsPath: string) => ({ scheme: 'file', fsPath }) },
  window: {
    showQuickPick: async (items: { value: string }[]) => items.find(item => item.value === 'codex'),
    showSaveDialog: async () => ({ scheme: 'file', fsPath: '/synthetic/backup.json' }),
    showOpenDialog: async () => [{ scheme: 'file', fsPath: '/synthetic/backup.json' }],
    showWarningMessage: async (..._args: unknown[]) => I18n.t.dashboardNavigation.apply,
    showInformationMessage: async () => undefined,
    showErrorMessage: async () => undefined,
  },
  workspace: {
    getConfiguration: () => ({ get: (_key: string, value: unknown) => value }),
    fs: {
      writeFile: async (_: unknown, data: Buffer) => { saved.push(data.toString()); },
    },
  },
};

function loadProvider() {
  const loader = require('node:module');
  const original = loader._load;
  loader._load = function (name: string, ...args: unknown[]) {
    if (name === 'node:fs/promises' && /[\\/]webview\.[jt]s$/.test((args[0] as NodeModule)?.filename)) return settingsFiles;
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
    acceptedAchievementPreview: new Map([['preview', 'accepted']]), sharingWorkspaceRequested: true,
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

function settingsHost() {
  const provider = host();
  const { SettingsStore } = require('../settings');
  const values = new Map<string, unknown>();
  provider.settings = new SettingsStore({ globalState: {
    get: (key: string, fallback: unknown) => values.get(key) ?? fallback,
    update: async (key: string, value: unknown) => {
      if (value === undefined) values.delete(key);
      else values.set(key, value);
    },
  } });
  return { provider, values };
}

test('settings export creates a private local JSON file exclusively and never uses a workspace provider', async t => {
  const { provider } = settingsHost();
  const write = t.mock.method(settingsFiles, 'writeFile');
  const status = t.mock.method(provider, 'postPortabilityStatus', () => {});
  await provider.transferSettings('export');
  assert.equal(write.mock.callCount(), 1);
  const [target, raw, options] = write.mock.calls[0].arguments;
  assert.match(target, /\.json$/);
  assert.deepEqual(options, { flag: 'wx', mode: 0o600 });
  assert.equal(JSON.parse(raw).schemaVersion, 1);
  assert.equal(JSON.parse(raw).preferences.dailyBudgetUsd, 0);
  assert.deepEqual(saved, []);
  write.mock.mockImplementation(async () => { throw new Error('/synthetic/private'); });
  await provider.transferSettings('export');
  assert.deepEqual(status.mock.calls.at(-1)?.arguments, [I18n.t.settingsUx.exportSettingsFailed, true]);
  const pick = t.mock.method(vscode.window, 'showSaveDialog', async () => ({ scheme: 'remote', fsPath: '/tmp/a.json' }));
  await provider.transferSettings('export');
  pick.mock.mockImplementation(async () => ({ scheme: 'file', fsPath: '/tmp/a.txt' }));
  await provider.transferSettings('export');
  assert.equal(write.mock.callCount(), 2);
});

test('imports reject remote paths, invalid files, malformed UTF-8 and growth beyond 64 KiB before confirmation', async t => {
  const { provider } = settingsHost();
  const status = t.mock.method(provider, 'postPortabilityStatus', () => {});
  const open = t.mock.method(settingsFiles, 'open');
  const prompt = t.mock.method(vscode.window, 'showWarningMessage');
  const pick = t.mock.method(vscode.window, 'showOpenDialog', async () => [{ scheme: 'remote', fsPath: '/test.json' }]);
  await provider.transferSettings('import');
  pick.mock.mockImplementation(async () => [{ scheme: 'file', fsPath: '/test.log' }]);
  await provider.transferSettings('import');
  assert.equal(open.mock.callCount(), 0);
  pick.mock.restore();
  const oversized = fakeFile(Buffer.from('{}'), MAX_SETTINGS_IMPORT_BYTES + 1);
  const directory = fakeFile(Buffer.from('{}'), 2, false);
  const growing = fakeFile(Buffer.alloc(MAX_SETTINGS_IMPORT_BYTES + 200, 32), 10);
  const badEncoding = fakeFile(Buffer.from([0xff, 0xfe]));
  for (const file of [oversized, directory, growing, badEncoding]) {
    open.mock.mockImplementation(async () => file);
    await provider.transferSettings('import');
    assert.equal(file.closed, true);
    assert.deepEqual(status.mock.calls.at(-1)?.arguments, [I18n.t.settingsUx.importSettingsInvalid, true]);
  }
  assert.equal(open.mock.calls[0].arguments[1], fsConstants.O_RDONLY |
    (fsConstants.O_NOFOLLOW ?? 0) | (fsConstants.O_NONBLOCK ?? 0));
  assert.equal(oversized.bytesRead, 0);
  assert.equal(directory.bytesRead, 0);
  assert.equal(growing.bytesRead, MAX_SETTINGS_IMPORT_BYTES + 1);
  assert.equal(prompt.mock.callCount(), 0);
});

test('one confirmed import suppresses overlapping transfers and retires disabled sharing previews', async t => {
  const { provider, values } = settingsHost();
  const file = fakeFile(Buffer.from(JSON.stringify({
    schemaVersion: 1, preferences: { enableShareCard: false, 'antigravity.quota.enabled': true, dailyBudgetUsd: 8 },
  })));
  const open = t.mock.method(settingsFiles, 'open', async () => file);
  const save = t.mock.method(vscode.window, 'showSaveDialog');
  const status = t.mock.method(provider, 'postPortabilityStatus', () => {});
  t.mock.method(vscode.window, 'showWarningMessage', async (_text: string, options: any) => {
    assert.equal(file.closed, true);
    assert.equal(options.modal, true);
    assert.equal(options.detail, I18n.t.settingsUx.importSettingsSkippedNote.replace('{skipped}', '1'));
    assert.equal(values.size, 0);
    await provider.transferSettings('export');
    await provider.transferSettings('import');
    return I18n.t.dashboardNavigation.apply;
  });
  await provider.transferSettings('import');
  assert.equal(save.mock.callCount(), 0);
  assert.equal(open.mock.callCount(), 1);
  assert.equal(provider.settingsTransferInProgress, false);
  assert.deepEqual([...values], [['ccu.setting.enableShareCard', false], ['ccu.setting.dailyBudgetUsd', 8]]);
  assert.equal(provider.acceptedAchievementPreview.size, 0);
  assert.equal(provider.sharingWorkspaceRequested, false);
  assert.equal(status.mock.calls.at(-1)?.arguments[2], true);
});

test('cancelled and permission-only imports neither write preferences nor retire a preview', async t => {
  const { provider, values } = settingsHost();
  const file = (preferences: object) => fakeFile(Buffer.from(JSON.stringify({ schemaVersion: 1, preferences })));
  const open = t.mock.method(settingsFiles, 'open', async () => file({ enableShareCard: false }));
  const confirm = t.mock.method(vscode.window, 'showWarningMessage', async () => undefined);
  const status = t.mock.method(provider, 'postPortabilityStatus', () => {});
  await provider.transferSettings('import');
  assert.equal(status.mock.callCount(), 0);
  open.mock.mockImplementation(async () => file({ usageLimitTracking: false }));
  await provider.transferSettings('import');
  assert.equal(confirm.mock.callCount(), 1);
  assert.equal(status.mock.calls[0].arguments[0], I18n.t.settingsUx.importSettingsNoChanges +
    ' ' + I18n.t.settingsUx.importSettingsSkippedNote.replace('{skipped}', '1'));
  assert.equal(values.size, 0);
  assert.equal(provider.acceptedAchievementPreview.size, 1);
  assert.equal(provider.settingsTransferInProgress, false);
});

test('a failed import restores existing values and clears newly created overrides', async t => {
  const { provider, values } = settingsHost();
  values.set('ccu.setting.dailyBudgetUsd', 11);
  const set = provider.settings.set.bind(provider.settings);
  t.mock.method(provider.settings, 'set', async (key: string, value: unknown) => {
    if (key === 'compactNumbers') throw new Error('write failed');
    await set(key, value);
  });
  const file = fakeFile(Buffer.from(JSON.stringify({
    format: 'claude-code-usage-settings', schemaVersion: 1,
    settings: { dailyBudgetUsd: 18, monthlyBudgetUsd: 100, compactNumbers: true },
  })));
  t.mock.method(settingsFiles, 'open', async () => file);
  const status = t.mock.method(provider, 'postPortabilityStatus', () => {});
  await provider.transferSettings('import');
  assert.deepEqual([...values], [['ccu.setting.dailyBudgetUsd', 11]]);
  assert.deepEqual(status.mock.calls.at(-1)?.arguments, [I18n.t.settingsUx.importSettingsFailed, true]);
});

test('Antigravity reports label inferred folders consistently and omit internal keys', async () => {
  const provider = host();
  provider.currentProvider = 'antigravity';
  const totals = { fresh: 3, output: 2, cachedInput: 1, input: 2, processed: 4 };
  const row = { projectKey: 'secret-key', totals, apiEquivalent: { pricedTokens: 0 } };
  provider.getAntigravityRange = () => ({
    sessions: ['Atlas', 'a'.repeat(120)].map(projectName => ({
      ...row, projectName, models: [], durationMs: 4, lastTimestamp: 0,
    })),
    projects: [{ ...row, attributed: true, name: 'Atlas', sessions: 1 }],
  });
  for (const dataset of ['sessions', 'projects']) {
    await provider.exportUsageDataInteractive(dataset, 'json');
    const content = saved[saved.length - 1];
    assert.match(JSON.parse(content).rows[0].project_name, /Atlas.*inferred/i);
    if (dataset === 'sessions') assert.match(JSON.parse(content).rows[1].project_name, /inferred/i);
    assert.ok(!content.includes('secret-key'));
  }
});
