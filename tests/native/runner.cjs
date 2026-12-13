'use strict';

// Real installed Code Extension Development/Test Host diagnostic. No mocks,
// credentials, ordinary profiles or final-VSIX/visual/F5 claims. The small
// staging wrapper captures only this host's real production instance.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));
async function bounded(work, milliseconds, reason) {
  let timer;
  try { return await Promise.race([work, new Promise((_, reject) => {
    timer = setTimeout(() => reject(new Error('native-test-runner:' + reason)), milliseconds);
  })]); } finally { clearTimeout(timer); }
}
async function waitForPanelReady(view, milliseconds = 15_000) {
  const panel = view.panel;
  assert.ok(panel, 'dashboard panel created');
  const deadline = performance.now() + milliseconds;
  for (;;) {
    if (view.panel !== panel) throw new Error('native-test-runner:panel-replaced');
    if (view.webviewClientReady === true) return;
    if (performance.now() >= deadline) throw new Error('native-test-runner:panel-ready-timeout');
    await delay(25);
  }
}
async function disposePanelAndWait(view, milliseconds = 10_000) {
  const panel = view.panel;
  assert.equal(typeof panel?.onDidDispose, 'function', 'real panel disposal event available');
  let subscription;
  const disposed = new Promise(resolve => { subscription = panel.onDidDispose(resolve); });
  try {
    panel.dispose();
    await bounded(disposed, milliseconds, 'panel-dispose-timeout');
    assert.equal(view.panel, undefined);
  } finally { subscription?.dispose(); }
}
function assertNativePanelCachesCleared(view) {
  assert.equal(view.dataPanelCache.size, 0);
  assert.equal(view.pendingAchievementNotice.size, 0);
  // AchievementSharePreview owns one optional current artifact, not a Map.
  // Inspect only its known test-observable empty state, never serialize bytes.
  assert.equal(typeof view.acceptedAchievementPreview?.read, 'function');
  assert.equal(view.acceptedAchievementPreview.current, undefined);
}
function createRefreshIoProbe() {
  const counts = {
    claude: { records: 0, bodyReads: 0, unknownBodyReads: 0, bytesRead: 0, unknownBytesRead: 0 },
    codex: { records: 0, bodyReads: 0, unknownBodyReads: 0 },
  };
  const add = (summary, key, unknownKey, raw) => {
    const value = raw === undefined || raw === 'unknown' ? NaN : Number(raw);
    if (!Number.isSafeInteger(value) || value < 0 || !Number.isSafeInteger(summary[key] + value)) {
      summary[unknownKey]++;
    } else summary[key] += value;
  };
  return Object.freeze({
    observe(line) {
      // Never retain raw output, paths, labels, errors or arbitrary objects.
      if (typeof line !== 'string' || line.length > 4096) return;
      if (/^refresh: trigger=(startup|poll|credentials|watch|focus|workspace|settings|pricing|manual) /.test(line)) {
        counts.claude.records++;
        add(counts.claude, 'bodyReads', 'unknownBodyReads', /incremental\(bodies=(unknown|[0-9]+) /.exec(line)?.[1]);
        add(counts.claude, 'bytesRead', 'unknownBytesRead', /io\(bytes=(unknown|[0-9]+) /.exec(line)?.[1]);
      } else if (/^codex-index trigger=(startup|poll|credentials|watch|focus|workspace|settings|pricing|manual) /.test(line)) {
        counts.codex.records++;
        add(counts.codex, 'bodyReads', 'unknownBodyReads', / bodyReads=(unknown|[0-9]+) /.exec(line)?.[1]);
      }
    },
    snapshot: () => ({ claude: { ...counts.claude }, codex: { ...counts.codex } }),
  });
}
function assertZeroBodyWarmRefreshes(io, minimum) {
  for (const provider of ['claude', 'codex']) {
    assert.ok(io[provider].records >= minimum, 'observed warm refreshes');
    assert.equal(io[provider].unknownBodyReads, 0, 'known warm I/O');
    assert.equal(io[provider].bodyReads, 0, 'zero warm body reads');
  }
  assert.equal(io.claude.unknownBytesRead, 0, 'known warm I/O');
  assert.equal(io.claude.bytesRead, 0, 'zero warm body bytes');
}
function settingMatches(api, key, expected) {
  return api.context.globalState.get('ccu.setting.' + key) === expected &&
    api.instance.settings.get(key) === expected && api.instance.getConfiguration()[key] === expected;
}
async function waitForSettingReadback(api, key, expected, timeoutMs = 5000) {
  const { createReadbackStability } = require(path.basename(__filename) === 'native-runner.cjs'
    ? './native-soak.cjs' : './soak.cjs');
  const probe = createReadbackStability(), start = performance.now();
  while (performance.now() - start < timeoutMs) {
    if (probe.observe(Math.floor(performance.now() - start), settingMatches(api, key, expected))) {
      return probe.snapshot();
    }
    await delay(25);
  }
  throw new Error('native-test-runner:setting-readback-timeout');
}
// A newly launched background window can briefly receive focus. Blurring
// cancels a running Codex read. Start the sample after that transition, and
// never retry a missing observation or discard any I/O from the measured run.
async function waitForStableFocus(window, activity, stableMs = 1000, timeoutMs = 5000) {
  const start = performance.now();
  let last, since;
  while (performance.now() - start < timeoutMs) {
    const focused = window.state.focused;
    if (typeof focused !== 'boolean' || focused !== activity.focused) {
      since = undefined;
    } else if (since === undefined || last !== focused) {
      since = performance.now();
    } else if (performance.now() - since >= stableMs) {
      return;
    }
    last = focused;
    await delay(25);
  }
  throw new Error('native-test-runner:focus-stability-timeout');
}
async function settle(instance) {
  await bounded(instance.initializationWrites, 60_000, 'initialization-timeout');
  const deadline = Date.now() + 60_000;
  while (instance.refreshGate.active || instance.codexRefreshGate?.active || instance.codexRefreshDrain ||
      instance.activeCodexRefreshes.size ||
      instance.codexCheckpointHydration || instance.pendingResourceStops.size ||
      instance.codexProviderRetirements.size) {
    if (Date.now() >= deadline) throw new Error('native-test-runner:settle-timeout');
    await delay(25);
  }
  if (instance.initializationWriteFailure) throw new Error('native-test-runner:initialization-write');
  if (instance.codexProviderRetirementFailure) throw new Error('native-test-runner:provider-retirement');
  await bounded(instance.codexBackgroundStateWrite, 60_000, 'background-write-timeout');
}
async function run() {
  const vscode = require('vscode');
  const plan = JSON.parse(await fs.readFile(path.join(__dirname, 'native-plan.json'), 'utf8'));
  let background;
  try { background = await fs.readFile(path.join(__dirname, 'native-background-options.json'), 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (background !== undefined) {
    assert.ok(background.length <= 128, 'bounded own background options');
    return require('./native-background.cjs').run(plan, JSON.parse(background));
  }
  let soak;
  try { soak = await fs.readFile(path.join(__dirname, 'native-soak-options.json'), 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (soak !== undefined) {
    assert.ok(soak.length <= 128, 'bounded own soak options');
    return require('./native-soak.cjs').run(plan, JSON.parse(soak));
  }
  const manifest = JSON.parse(await fs.readFile(path.join(plan.root, 'native-stage-manifest.json'), 'utf8'));
  const samples = [], assertions = [], readbacks = [], started = Date.now();
  let api, stage = 'activation', failureStage, stopCompleted = false, warmIo = null, outputAppend;
  const sample = phase => {
    const owned = api.instance.resourceOwnership.snapshotForTests(), memory = process.memoryUsage();
    samples.push({ phase, rssBytes: memory.rss, heapUsedBytes: memory.heapUsed, externalBytes: memory.external,
      arrayBufferBytes: memory.arrayBuffers, ownedActive: owned.activeCount, ownedByKind: owned.byKind,
      panelOpen: !!api.instance.webviewProvider.panel,
      clientReadyObserved: api.instance.webviewProvider.webviewClientReady === true });
    assert.ok(memory.rss < 2 * 1024 ** 3, 'native sampled host RSS budget');
    assert.equal(owned.byKind.network, 0, 'no extension-owned quota or advice network');
    assert.equal(owned.byKind.watcher, 0, 'watchers disabled in this small native diagnostic');
  };
  try {
    const extension = vscode.extensions.getExtension('GrowthJack.claude-code-usage');
    assert.ok(extension, 'isolated development extension found');
    api = await bounded(extension.activate(), 60_000, 'activation-timeout');
    assert.equal(api.plan.root, plan.root);
    assert.ok(Object.values(api.isolation).every(value => value === true));
    assert.equal(api.instance.getConfiguration().usageLimitTracking, false);
    assert.equal(api.instance.settings.get('advice.apiKey'), '');
    assertions.push('real Test-mode context and synthetic sources guarded before activation');
    stage = 'cold-refresh';
    await api.instance.refreshData(false, 'manual');
    await settle(api.instance);
    assert.equal(api.instance.cache.dataDirectory, plan.directories.claudeHome);
    assert.ok(api.instance.cache.manifest);
    assert.equal(api.instance.codexSnapshotHome, plan.directories.codexHome);
    assert.equal(api.instance.codexHasData, true);
    sample('cold-ready');
    assertions.push('real production Claude and Codex indexes loaded the six synthetic files');
    stage = 'focus-stability';
    await waitForStableFocus(vscode.window, api.instance.windowActivity);
    await settle(api.instance);
    stage = 'warm-refresh';
    const ioProbe = createRefreshIoProbe();
    outputAppend = api.instance.outputChannel.appendLine;
    api.instance.outputChannel.appendLine = line => {
      ioProbe.observe(line); outputAppend.call(api.instance.outputChannel, line);
    };
    // Explicit own-host refresh avoids mistaking a blurred-window poll no-op
    // for an actual warm refresh in this background diagnostic.
    for (let i = 0; i < 20; i++) { await api.instance.refreshData(false, 'manual'); await settle(api.instance); }
    api.instance.outputChannel.appendLine = outputAppend;
    outputAppend = undefined;
    warmIo = ioProbe.snapshot();
    assertZeroBodyWarmRefreshes(warmIo, 20);
    sample('twenty-warm-refreshes');
    assertions.push('twenty actual host refreshes observe known zero Claude/Codex body reads and Claude body bytes, without owned network or watcher');
    stage = 'project-history-command';
    const view = api.instance.webviewProvider;
    await bounded(vscode.commands.executeCommand('claudeCodeUsage.showProjectHistory'), 15_000, 'history-command');
    await waitForPanelReady(view);
    assert.equal(view.currentTab, 'workspaces');
    assert.equal(view.workspaceTab, 'projects');
    assert.match(view.panel.webview.html, /data-project-history/);
    const history = view.historyCache?.history;
    assert.ok(history && history.activeDays === 1);
    assert.deepEqual(history.sources.map(row => row.provider), ['claude', 'codex']);
    const selected = history.select({ startDayKey: null, endDayKey: history.asOfDay });
    assert.equal(selected.sessionsOn(history.firstDay).total, 6);
    sample('project-history-ready');
    await disposePanelAndWait(view);
    assert.equal(view.historyCache, undefined);
    assert.equal(view.projectHistoryState, undefined);
    assertNativePanelCachesCleared(view);
    assertions.push('project history command opened the local workspace and matched six synthetic sessions on one day');
    stage = 'panel-lifecycle';
    for (let cycle = 1; cycle <= 20; cycle++) {
      view.show('achievements');
      assert.ok(view.panel, 'actual panel created');
      assert.ok(view.panel.webview.html.length > 0, 'actual webview HTML set');
      if (cycle === 1) {
        stage = 'panel-client-ready';
        await waitForPanelReady(view);
        assertions.push('first dashboard client acknowledged the current panel document');
      } else {
        await delay(100);
      }
      sample('panel-open-' + cycle);
      // Direct synthetic artifact seed exercises lifecycle retirement only.
      // It is not an earned selection, user share consent, preview UI or export.
      view.acceptedAchievementPreview.accept(['astra-regular'], '<svg>synthetic-test-only</svg>', 'en');
      stage = 'panel-lifecycle-dispose';
      await disposePanelAndWait(view);
      assertNativePanelCachesCleared(view);
      stage = 'panel-lifecycle';
    }
    assertions.push('twenty actual WebviewPanel disposal events clear map/set caches and directly seeded synthetic preview artifacts, not share-consent/export acceptance');
    // Keep the production write → immediate notification sequence. Host events
    // may temporarily replay an older memento after the notification. Observe
    // convergence between toggles without retrying a write or dispatch.
    const toggle = async (key, enabled, phase) => {
      stage = phase + '-write';
      await api.instance.settings.set(key, enabled);
      stage = phase + '-dispatch';
      assert.ok(settingMatches(api, key, enabled), 'immediate setting readback');
      api.instance.onSettingsChangedFromPanel(key);
      stage = phase + '-settle';
      await settle(api.instance);
      stage = phase + '-readback';
      readbacks.push(await waitForSettingReadback(api, key, enabled));
      stage = phase + '-verify';
    };
    const originalProvider = api.instance.codexProvider;
    for (const enabled of [false, true]) {
      await toggle('enableAchievements', enabled, enabled ? 'achievements-on' : 'achievements-off');
      assert.equal(api.instance.codexProvider, originalProvider);
      assert.equal(api.instance.getConfiguration().enableAchievements, enabled);
      sample(enabled ? 'achievements-on' : 'achievements-off');
    }
    assertions.push('real own-state achievement OFF/ON preserves the provider instance');
    stage = 'analysis-provider-retirement';
    for (let cycle = 0; cycle < 20; cycle++) {
      const enabled = cycle % 2 !== 0, priorProvider = api.instance.codexProvider;
      const phase = 'analysis-toggle-' + (cycle + 1);
      await toggle('enableContentAnalysis', enabled, phase);
      assert.notEqual(api.instance.codexProvider, priorProvider);
      assert.equal(api.instance.codexProviderRetirements.size, 0);
      assert.equal(api.instance.getConfiguration().enableContentAnalysis, enabled);
      stage = phase + '-refresh';
      await api.instance.refreshData(false, 'manual');
      await settle(api.instance);
      assert.ok(settingMatches(api, 'enableContentAnalysis', enabled), 'post-refresh setting readback');
      sample('content-analysis-toggle-' + (cycle + 1));
    }
    assertions.push('twenty actual own-state content-analysis toggles await old provider retirement before refreshing the replacement');
  } catch (error) {
    failureStage = stage;
    // Fixed phase only in report. Do not serialize arbitrary errors, stacks,
    // user paths or private instance/context objects.
    console.error('CCU isolated native diagnostic failed at ' + stage);
  } finally {
    if (api) {
      if (outputAppend) api.instance.outputChannel.appendLine = outputAppend;
      stage = 'dispose';
      try {
        await bounded(api.stop(), 60_000, 'dispose-timeout');
        assert.equal(api.instance.resourceOwnership.snapshotForTests().activeCount, 0);
        assert.equal(api.instance.webviewProvider.panel, undefined);
        stopCompleted = true;
      } catch { failureStage ??= stage; }
    }
    const report = {
      kind: 'actual-native-development-host-api-diagnostic-not-final-install-f5',
      sourceHead: manifest.sourceHead, stagedRuntimeVersion: manifest.packageVersion,
      vscodeVersion: vscode.version, platform: process.platform,
      outcome: failureStage ? 'fail' : 'pass', failureStage: failureStage ?? null,
      assertions, samples, readbacks, warmIo, stopCompleted, elapsedMs: Date.now() - started,
      heapLeakConclusionEstablished: false, pixelVisualAcceptancePassed: false, finalInstallF5Passed: false,
      limits: { sampledHostRssBytes: 2 * 1024 ** 3, panelCycles: 20, warmRefreshes: 20, contentAnalysisToggles: 20 },
    };
    await fs.writeFile(path.join(plan.root, 'native-result.json'), JSON.stringify(report, null, 2) + '\n', { flag: 'wx' });
  }
  if (failureStage) throw new Error('native-test-runner:failed-' + failureStage);
}
module.exports = { run, waitForStableFocus, waitForSettingReadback, waitForPanelReady, disposePanelAndWait, assertNativePanelCachesCleared, settle,
  createRefreshIoProbe, assertZeroBodyWarmRefreshes };
