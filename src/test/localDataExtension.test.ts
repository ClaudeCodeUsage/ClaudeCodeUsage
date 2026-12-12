import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import Module = require('node:module');

import { createEmptyQuotaObservationStore } from '../quotaObservationStore';
import { ACHIEVEMENT_RECORD_FILE, ACHIEVEMENT_LEGACY_RECORD_FILE, loadAchievementRecords } from '../achievementRecordStore';

type ExtensionModule = typeof import('../extension');

function loadExtensionModule(): ExtensionModule {
  const originalLoad = (Module as any)._load;
  const vscodeStub: any = new Proxy(function () {}, {
    get: (_target, property) => property === 'then' ? undefined : vscodeStub,
    apply: () => vscodeStub,
    construct: () => vscodeStub,
  });
  (Module as any)._load = function(request: string, parent: unknown, isMain: boolean) {
    if (request === 'vscode') return vscodeStub;
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    return require('../extension') as ExtensionModule;
  } finally {
    (Module as any)._load = originalLoad;
  }
}

const { ClaudeCodeUsageExtension } = loadExtensionModule();

test('namespaced inventory and clearing cover exact families without deleting another source', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-scoped-clear-'));
  const a = `codex-index-v1-${'a'.repeat(64)}.json`;
  const b = `codex-index-v1-${'b'.repeat(64)}.json`;
  const extension = Object.create(ClaudeCodeUsageExtension.prototype) as any;
  extension.context = { globalStorageUri: { fsPath: root } };
  const names = [a, b, `${a}.tmp-200-123e4567-e89b-12d3-a456-426614174000`,
    a.replace('.json', '.corrupt-100-200.json'), `${a}.bak`, `${b}.lock`,
    `codex-index-v1-${'z'.repeat(64)}.json`, 'source.jsonl'];
  try {
    await Promise.all(names.map(name => writeFile(path.join(root, name), 'preserve', 'utf8')));
    assert.equal((await extension.derivedFileFamilyNames(path.join(root, a), 'codex-index')).length, 3);
    assert.equal((await extension.localFileFamilyInventory(path.join(root, a), 'codex-index')).itemCount, 4);
    assert.deepEqual(await extension.codexDerivedIndexPaths(), [a, b].map(name => path.join(root, name)));
    await extension.removeDerivedFileFamilyWithLease(path.join(root, a), 'codex-index');
    assert.equal((await extension.derivedFileFamilyNames(path.join(root, a), 'codex-index')).length, 0);
    for (const name of [b, `${a}.bak`, `${b}.lock`, names[6], 'source.jsonl']) {
      assert.equal(await readFile(path.join(root, name), 'utf8'), 'preserve');
    }
  } finally { await rm(root, { recursive: true, force: true }); }
});

function memoryGlobalState(initial: Record<string, unknown>) {
  const state = new Map(Object.entries(initial));
  return {
    get<T>(key: string, fallback?: T): T | undefined {
      return (state.has(key) ? state.get(key) : fallback) as T | undefined;
    },
    async update(key: string, value: unknown): Promise<void> {
      if (value === undefined) state.delete(key);
      else state.set(key, value);
    },
    keys(): readonly string[] {
      return [...state.keys()];
    },
    state,
  };
}

test('host inventory exposes only value-free location classes and random quota scope tokens', async () => {
  const root = path.join(os.tmpdir(), `ccu-local-inventory-${process.pid}-${Math.random().toString(16).slice(2)}`);
  await mkdir(root, { recursive: true });
  await writeFile(path.join(root, 'codex-index-v1.json'), '{"schemaVersion":3}', 'utf8');
  await writeFile(path.join(root, 'quota-observations-v2.json'), '{"schemaVersion":2}', 'utf8');
  const globalState = memoryGlobalState({
    'ccu.setting.privateCanary': '/Users/private/account/path',
    'ccu.heatmapRepo': 'private-owner/private-repo',
    'ccu.codex.machineSalt': 'machine-salt-canary',
  });
  const extension = Object.create(ClaudeCodeUsageExtension.prototype) as any;
  extension.context = {
    globalStorageUri: { fsPath: root },
    globalState,
  };
  extension.outputChannel = { appendLine: () => undefined };
  extension.localDataQuotaScopes = new Map();
  extension.quotaObservationStore = {
    schemaVersion: 2,
    fingerprintAlgorithm: 'hmac-sha256-v1',
    observations: [{
      schemaVersion: 2,
      provider: 'codex',
      accountFingerprint: 'fingerprint-private-canary',
      accountAttribution: 'unattributed',
      observedAt: Date.parse('2026-09-02T00:00:00Z'),
      periodType: 'seven-day',
      usedFraction: 0.25,
      remainingFraction: 0.75,
      resetAt: Date.parse('2026-09-07T00:00:00Z'),
      source: 'codex-local-structured-event',
      windowId: 'window-private-canary',
      providerWindowFingerprint: null,
      confidence: 'low',
      captureReason: 'refresh',
      flags: [],
    }],
  };
  extension.settings = {
    snapshot: () => [{ key: 'advice.apiKey', configured: true, value: '' }],
  };
  extension.webviewProvider = {
    adviceLocalDataInventorySummary: () => ({
      approximateBytes: 80,
      itemCount: 2,
      oldestAt: 1,
      newestAt: 2,
    }),
  };

  const inventory = await extension.buildLocalDataInventory({
    uiPreferenceKeys: 2,
    webviewStateFields: 3,
    sharingPreferenceKeys: 1,
  });
  const serialized = JSON.stringify(inventory);
  assert.equal(inventory.schemaVersion, 1);
  assert.deepEqual(inventory.rows.map((row: any) => row.id), [
    'R1', 'R2', 'R3', 'P1', 'P1b', 'P1c', 'P2', 'P3-P4', 'P5', 'P6', 'P7', 'P8', 'P9', 'P10', 'P11', 'P12',
  ]);
  assert.doesNotMatch(serialized, /Users\/private|private-owner|private-repo/);
  assert.doesNotMatch(serialized, /fingerprint-private-canary|window-private-canary|machine-salt-canary/);
  assert.doesNotMatch(serialized, new RegExp(root.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.ok(inventory.quotaScopes.length >= 2);
  assert.ok(inventory.quotaScopes.every((scope: any) => /^[a-f0-9]{36}$/.test(scope.token)));
  assert.ok(inventory.quotaScopes.every((scope: any) => !('accountFingerprint' in scope)));
  assert.equal(extension.localDataQuotaScopes.size, inventory.quotaScopes.length);
  assert.equal(inventory.rows.find((row: any) => row.id === 'P10')?.itemCount, 5);
  assert.equal(inventory.rows.find((row: any) => row.id === 'P11')?.itemCount, 2);
  assert.equal(inventory.rows.find((row: any) => row.id === 'P7')?.approximateBytes, null);
});

test('derived-file family matching accepts only exact canonical, recovery, and interrupted-write names', async () => {
  const root = path.join(os.tmpdir(), `ccu-local-family-${process.pid}-${Math.random().toString(16).slice(2)}`);
  await mkdir(root, { recursive: true });
  const names = [
    'codex-index-v1.json',
    'codex-index-v1.corrupt-100-200.json',
    'codex-index-v1.json.tmp-200-123e4567-e89b-12d3-a456-426614174000',
    'codex-index-v1.corrupt-100-200.json.bak',
    'codex-index-v1.json.lock',
    'codex-index-v1.json.lock.pending-123e4567-e89b-12d3-a456-426614174000',
    'quota-observations-v2.json',
    'quota-observations-v2.json.quarantine-100-deadbeef',
    '.quota-observations-v2.json.200.abcdef123456.tmp',
    'quota-observations-v2.json.quarantine-100-deadbeef.bak',
    'quota-observations-v2.json.lock',
    'quota-scope-labels-v1.json',
    '.quota-scope-labels-v1.json.200.abcdef123456.tmp',
    'quota-scope-labels-v1.json.bak',
    'unrelated.json',
  ];
  await Promise.all(names.map((name) => writeFile(path.join(root, name), 'fixture', 'utf8')));
  const extension = Object.create(ClaudeCodeUsageExtension.prototype) as any;

  assert.deepEqual(
    (await extension.derivedFileFamilyNames(
      path.join(root, 'codex-index-v1.json'),
      'codex-index',
    )).sort(),
    [
      'codex-index-v1.corrupt-100-200.json',
      'codex-index-v1.json',
      'codex-index-v1.json.tmp-200-123e4567-e89b-12d3-a456-426614174000',
    ].sort(),
  );
  assert.deepEqual(
    (await extension.derivedFileFamilyNames(
      path.join(root, 'quota-observations-v2.json'),
      'quota-observations',
    )).sort(),
    [
      '.quota-observations-v2.json.200.abcdef123456.tmp',
      '.quota-scope-labels-v1.json.200.abcdef123456.tmp',
      'quota-observations-v2.json',
      'quota-observations-v2.json.quarantine-100-deadbeef',
      'quota-scope-labels-v1.json',
    ].sort(),
  );
});

test('provider-wide quota clear removes only matching migration inputs and seals P5 against resurrection', async () => {
  const globalState = memoryGlobalState({
    'ccu.usageLimits.profile-a': { legacy: true },
    'ccu.weeklyQuotaHistory.v1.profile-a': [{ legacy: true }],
    'ccu.unrelated.canary': 'preserve',
  });
  const extension = Object.create(ClaudeCodeUsageExtension.prototype) as any;
  extension.context = { globalState };

  await extension.clearLegacyQuotaMigrationInputs({ provider: 'claude' });
  assert.equal(globalState.state.has('ccu.usageLimits.profile-a'), false);
  assert.equal(globalState.state.has('ccu.weeklyQuotaHistory.v1.profile-a'), false);
  assert.equal(globalState.state.has('ccu.quota.migratedCodexIndex.v2'), false);
  assert.equal(globalState.state.get('ccu.unrelated.canary'), 'preserve');

  await extension.clearLegacyQuotaMigrationInputs({
    provider: 'codex',
    accountFingerprint: 'opaque-local-fingerprint',
  });
  assert.equal(globalState.state.get('ccu.quota.migratedCodexIndex.v2'), undefined);
  await extension.clearLegacyQuotaMigrationInputs({ provider: 'codex' });
  assert.equal(globalState.state.get('ccu.quota.migratedCodexIndex.v2'), true);
  assert.equal(globalState.state.get('ccu.unrelated.canary'), 'preserve');
});

test('account-scoped quota clear refuses unresolved Claude and Codex migration inputs', () => {
  const globalState = memoryGlobalState({
    'ccu.usageLimits.profile-a': { legacy: true },
  });
  const extension = Object.create(ClaudeCodeUsageExtension.prototype) as any;
  extension.context = { globalState };

  assert.throws(
    () => extension.assertScopedQuotaMigrationIsResolved({
      provider: 'claude',
      accountFingerprint: 'opaque-claude-epoch',
    }),
    /scoped-clear-blocked-by-unresolved-migration/,
  );
  assert.throws(
    () => extension.assertScopedQuotaMigrationIsResolved({
      provider: 'codex',
      accountFingerprint: 'opaque-codex-epoch',
    }),
    /scoped-clear-blocked-by-unresolved-migration/,
  );

  globalState.state.delete('ccu.usageLimits.profile-a');
  globalState.state.set('ccu.quota.migratedCodexIndex.v2', true);
  assert.doesNotThrow(() => extension.assertScopedQuotaMigrationIsResolved({
    provider: 'claude',
    accountFingerprint: 'opaque-claude-epoch',
  }));
  assert.doesNotThrow(() => extension.assertScopedQuotaMigrationIsResolved({
    provider: 'codex',
    accountFingerprint: 'opaque-codex-epoch',
  }));
});

test('pending Webview reset tombstone survives failure and clears only after verified ACK', async () => {
  const globalState = memoryGlobalState({
    'ccu.localData.pendingClientReset.v1': 'clear-all-client-state',
  });
  const acknowledgements = [false, true];
  const extension = Object.create(ClaudeCodeUsageExtension.prototype) as any;
  extension.context = { globalState };
  extension.localDataActionWrite = Promise.resolve();
  extension.pendingClientResetReplay = Promise.resolve();
  extension.webviewProvider = {
    requestClientLocalDataAction: async (action: string) => {
      assert.equal(action, 'clear-all-client-state');
      return acknowledgements.shift() ?? false;
    },
  };

  await extension.replayPendingClientReset();
  assert.equal(
    globalState.state.get('ccu.localData.pendingClientReset.v1'),
    'clear-all-client-state',
  );
  await extension.replayPendingClientReset();
  assert.equal(globalState.state.has('ccu.localData.pendingClientReset.v1'), false);
});

test('an acknowledged reset replay cannot clear a newer tombstone revision', async () => {
  const key = 'ccu.localData.pendingClientReset.v1';
  const globalState = memoryGlobalState({
    [key]: 'clear-all-client-state',
  });
  let releaseAck!: (ok: boolean) => void;
  const ack = new Promise<boolean>((resolve) => { releaseAck = resolve; });
  const extension = Object.create(ClaudeCodeUsageExtension.prototype) as any;
  extension.context = { globalState };
  extension.localDataActionWrite = Promise.resolve();
  extension.pendingClientResetReplay = Promise.resolve();
  extension.webviewProvider = {
    requestClientLocalDataAction: async () => ack,
  };

  const replay = extension.replayPendingClientReset();
  await new Promise((resolve) => setImmediate(resolve));
  const newer = {
    schemaVersion: 1,
    revision: 2,
    action: 'reset-sharing-preferences',
  };
  await globalState.update(key, newer);
  releaseAck(true);
  await replay;

  assert.deepEqual(globalState.state.get(key), newer);
});

test('reset replay is serialized with newly requested local-data actions', async () => {
  const globalState = memoryGlobalState({
    'ccu.localData.pendingClientReset.v1': 'clear-all-client-state',
  });
  let releaseAck!: (ok: boolean) => void;
  const ack = new Promise<boolean>((resolve) => { releaseAck = resolve; });
  const extension = Object.create(ClaudeCodeUsageExtension.prototype) as any;
  extension.context = { globalState };
  extension.localDataActionWrite = Promise.resolve();
  extension.pendingClientResetReplay = Promise.resolve();
  extension.webviewProvider = {
    requestClientLocalDataAction: async () => ack,
  };

  const replay = extension.replayPendingClientReset();
  await new Promise((resolve) => setImmediate(resolve));
  let newerActionStarted = false;
  const newerAction = extension.serializeLocalDataAction(async () => {
    newerActionStarted = true;
  });
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(newerActionStarted, false);

  releaseAck(true);
  await Promise.all([replay, newerAction]);
  assert.equal(newerActionStarted, true);
});

test('clear-all uses the exact allowlist and preserves unrelated state', async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-clear-all-scoped-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const owned = ['codex-index-v1.json', `codex-index-v1-${'a'.repeat(64)}.json`,
    `codex-index-v1-${'b'.repeat(64)}.corrupt-100-200.json`,
    `codex-index-v1-${'c'.repeat(64)}.json.tmp-200-123e4567-e89b-12d3-a456-426614174000`];
  const preserved = ['source.jsonl', 'codex-index-v1.json.bak', 'unrelated.json'];
  await Promise.all([...owned, ...preserved].map(name => writeFile(path.join(root, name), 'fixture')));
  const globalState = memoryGlobalState({
    'ccu.setting.showCost': true,
    'ccu.setting.unknown-canary': 'must-survive',
    'ccu.lastSeenVersion': '2.3.0',
    'ccu.heatmapRepo': 'owner/repo',
    'ccu.adviceEffectiveness.localState': { schemaVersion: 3 },
    'ccu.achievements.grants.v1': ['active-days-7'],
    'ccu.achievements.grants.v2': ['sonnet-main'],
    'ccu.achievements.grants.v3': ['fable-volume-bronze'],
    'ccu.achievements.grants.v4': ['fable-volume-bronze'],
    'ccu.achievements.grants.v5': ['hundred-million-club'],
    'ccu.achievements.hours.v3': { schemaVersion: 3, maxStreak: 24 },
    'ccu.achievements.structuralAudit.v1': true,
    'ccu.achievements.tokenAudit.v1': true,
    'ccu.achievements.bucketAudit.v1': true,
    'ccu.achievements.manifestAudit.v1': true,
    'ccu.achievements.calendarAudit.v1': true,
    'ccu.achievements.calibrationAudit.v1': true,
    'ccu.achievements.calibrationPending.v1': { schemaVersion: 1, grants: [] },
    'ccu.achievements.calendarPeak.v1': { schemaVersion: 1, peakFourWeekAverage: 2_000_000_000 },
    'ccu.achievements.future-canary': 'must-survive',
    'ccu.achievements.activity.v2': { schemaVersion: 2, settingKeys: [], features: [] },
    'ccu.achievements.hours.v2': { schemaVersion: 2, maxStreak: 12 },
    'claudeCodeUsage.adviceEffectiveness.feedback.v1': { schemaVersion: 1 },
    'ccu.unrelated.canary': 'must-survive',
    'provider.credentials.canary': 'must-survive',
  });
  const resetSettings: string[] = [];
  const extension = Object.create(ClaudeCodeUsageExtension.prototype) as any;
  extension.context = { globalState, globalStorageUri: { fsPath: root } };
  extension.settings = {
    preflightResetAllOwnedData: () => undefined,
    resetAllOwnedData: async () => { resetSettings.push('advice.apiKey'); },
  };
  let releaseInitialization!: () => void;
  extension.initializationWrites = new Promise<void>((resolve) => {
    releaseInitialization = () => {
      globalState.state.set('ccu.codex.machineSalt', 'late-initialization-write');
      resolve();
    };
  });
  extension.initializationWriteFailure = null;
  extension.stopQuotaColdRetry = () => undefined;
  extension.stopAutoRefresh = () => undefined;
  extension.stopFileWatching = () => undefined;
  extension.stopCredentialsWatching = () => undefined;
  extension.cancelAdviceNetworks = async () => undefined;
  extension.cancelQuotaNetworks = async () => undefined;
  let codexClearCalls = 0;
  extension.clearCodexDerivedIndex = async (rebuild: boolean) => {
    assert.equal(rebuild, false);
    codexClearCalls += 1;
  };
  extension.quotaObservationRepository = {
    clear: async () => {
      const store = createEmptyQuotaObservationStore();
      await writeFile(path.join(root, 'quota-observations-v2.json'), JSON.stringify(store));
      return store;
    },
  };
  extension.quotaObservationStore = createEmptyQuotaObservationStore();
  let adviceClearCalls = 0;
  extension.webviewProvider = {
    clearAdviceLocalData: async () => { adviceClearCalls += 1; return true; },
    clearAchievementGrants: async (options: { holdUntilReload?: boolean }) => {
      assert.equal(options.holdUntilReload, true,
        'clear-all must not reopen stale achievement evidence before reload');
      await globalState.update('ccu.achievements.grants.v1', undefined);
      await globalState.update('ccu.achievements.grants.v2', undefined);
      await globalState.update('ccu.achievements.grants.v3', undefined);
      await globalState.update('ccu.achievements.grants.v4', undefined);
      await globalState.update('ccu.achievements.activity.v2', undefined);
      await globalState.update('ccu.achievements.hours.v2', undefined);
      await new (require('../achievementRecordStore').AchievementRecordRepository)(
        path.join(root, ACHIEVEMENT_RECORD_FILE)).clear();
    },
    clearSharingRuntimeState: () => undefined,
  };
  extension.claudeWeeklyQuotaHistory = [];
  extension.cache = {
    usageLimits: null,
    usageLimitsLastUpdate: new Date(0),
    records: [{ synthetic: true }],
    contentAnalysis: null,
    claudeIndex: {},
  };
  extension.codexView = null;
  extension.codexInsights = {};
  extension.codexHasData = false;
  extension.refreshQuotaObservationViews = () => undefined;
  extension.syncProviderUi = () => undefined;

  const pendingResult = extension.clearAllExtensionDerivedData();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(resetSettings.length, 0, 'clear waits for the initialization write barrier');
  releaseInitialization();
  const result = await pendingResult;

  assert.equal(result.ok, true);
  assert.equal(result.clientAction, 'clear-all-client-state');
  const current = await loadAchievementRecords(path.join(root, ACHIEVEMENT_RECORD_FILE));
  const legacy = await loadAchievementRecords(path.join(root, ACHIEVEMENT_LEGACY_RECORD_FILE));
  assert.equal(current?.schemaVersion, 2);
  assert.deepEqual(current?.records, []);
  assert.deepEqual(current?.legacyRecords, []);
  assert.equal(legacy?.schemaVersion, 1);
  assert.deepEqual(legacy?.records, []);
  assert.deepEqual(await extension.codexDerivedIndexPaths(), []);
  for (const name of preserved) assert.equal(await readFile(path.join(root, name), 'utf8'), 'fixture');
  assert.equal(codexClearCalls, 1);
  assert.equal(adviceClearCalls, 1);
  assert.ok(resetSettings.includes('advice.apiKey'));
  assert.equal(globalState.state.has('ccu.setting.showCost'), false);
  assert.equal(globalState.state.get('ccu.setting.unknown-canary'), 'must-survive');
  assert.equal(globalState.state.has('ccu.lastSeenVersion'), false);
  assert.equal(globalState.state.has('ccu.heatmapRepo'), false);
  assert.equal(globalState.state.has('ccu.adviceEffectiveness.localState'), false);
  assert.equal(globalState.state.has('ccu.achievements.grants.v1'), false);
  assert.equal(globalState.state.has('ccu.achievements.grants.v2'), false);
  assert.equal(globalState.state.has('ccu.achievements.grants.v3'), false);
  assert.equal(globalState.state.has('ccu.achievements.grants.v4'), false);
  assert.equal(globalState.state.has('ccu.achievements.activity.v2'), false);
  assert.equal(globalState.state.has('ccu.achievements.hours.v2'), false);
  for (const key of [
    'ccu.achievements.grants.v5', 'ccu.achievements.hours.v3',
    'ccu.achievements.structuralAudit.v1', 'ccu.achievements.tokenAudit.v1',
    'ccu.achievements.bucketAudit.v1',
    'ccu.achievements.manifestAudit.v1',
    'ccu.achievements.calendarAudit.v1',
    'ccu.achievements.calibrationAudit.v1',
    'ccu.achievements.calibrationPending.v1',
    'ccu.achievements.calendarPeak.v1',
  ]) assert.equal(globalState.state.has(key), false, key);
  assert.equal(globalState.state.get('ccu.achievements.future-canary'), 'must-survive');
  assert.equal(globalState.state.has('ccu.codex.machineSalt'), false);
  assert.equal(globalState.state.has('claudeCodeUsage.adviceEffectiveness.feedback.v1'), false);
  assert.equal(globalState.state.get('ccu.unrelated.canary'), 'must-survive');
  assert.equal(globalState.state.get('provider.credentials.canary'), 'must-survive');
});

test('clear-all postcondition requires the bounded empty achievement tombstone, not an absent or populated journal', async t => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-record-postcondition-'));
  t.after(() => rm(root, { recursive: true, force: true }));
  const extension = Object.create(ClaudeCodeUsageExtension.prototype) as any;
  extension.context = { globalStorageUri: { fsPath: root }, globalState: memoryGlobalState({}) };
  await writeFile(path.join(root, 'quota-observations-v2.json'), JSON.stringify(createEmptyQuotaObservationStore()));
  await assert.rejects(extension.verifyClearAllPostcondition(), /achievement/);
  const repository = new (require('../achievementRecordStore').AchievementRecordRepository)(path.join(root, ACHIEVEMENT_RECORD_FILE));
  await repository.initialize(['hundred-million-club']);
  await assert.rejects(extension.verifyClearAllPostcondition(), /achievement/);
  await repository.clear();
  await extension.verifyClearAllPostcondition();
});
