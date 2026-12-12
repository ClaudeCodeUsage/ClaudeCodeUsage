'use strict';

// Synthetic renderer benchmark only: no provider logs, UI, network or credentials.
// Compile first: npm run compile && node tests/perf/measure-dashboard-reuse.cjs
const assert = require('node:assert/strict');
const { performance } = require('node:perf_hooks');
const { readFileSync } = require('node:fs');
const path = require('node:path');
const { renderHarness } = require('../ui/support/render-harness.cjs');
const { UsageWebviewProvider } = require('../../out/webview.js');
const { CODEX_WEBVIEW_NOW } = require('../../out/test/codexWebviewFixtures.js');
const prototype = UsageWebviewProvider.prototype;
const originalUpdate = prototype.updateData;
const originalNow = Date.now;
const methods = ['renderTodayData', 'renderMonthData', 'renderAllTimeData',
  'renderSessionData', 'renderProjectData', 'renderBranchData', 'renderWorkflowData',
  'renderContentData', 'renderAchievementData', 'renderSettingsPanel'];
const originalMethods = new Map(methods.map((name) => [name, prototype[name]]));
const calls = Object.fromEntries(methods.map((name) => [name, 0]));
let provider;
const records = Array.from({ length: 50_000 }, (_, i) => ({
  type: 'assistant', timestamp: new Date(CODEX_WEBVIEW_NOW - i * 60_000).toISOString(),
  _sessionId: 'synthetic-session-' + i % 100, requestId: 'synthetic-request-' + i,
  message: { id: 'synthetic-message-' + i, model: 'claude-opus-5-5',
    usage: { input_tokens: 200, output_tokens: 40, cache_read_input_tokens: 400 } },
}));
prototype.updateData = function (...args) {
  args[9] = records;
  provider = this;
  return originalUpdate.apply(this, args);
};
for (const [name, original] of originalMethods) {
  prototype[name] = function (...args) { calls[name]++; return original.apply(this, args); };
}
function measured(fn) {
  const start = performance.now();
  const html = fn();
  return { ms: +(performance.now() - start).toFixed(2), bytes: Buffer.byteLength(html) };
}

(async () => {
  try {
    await renderHarness({ provider: 'claude', autoRefresh: false });
    // Browser screenshot fixtures inline PNGs so they need no resource server.
    // A real extension uses asWebviewUri instead; measure that installed path.
    provider.context.extensionPath = process.cwd();
    provider.panel = { webview: {
      cspSource: 'vscode-resource://synthetic',
      asWebviewUri: uri => ({ toString: () => 'vscode-resource://synthetic/' + path.basename(uri.fsPath) }),
    } };
    Date.now = () => CODEX_WEBVIEW_NOW;
    provider.dataPanelCache.clear();
    provider.weeklyUsageCache = undefined;
    for (const name of methods) calls[name] = 0;
    const cold = measured(() => provider.getMainContent());
    const coldCalls = { ...calls };
    const hiddenMethods = methods.filter((name) => name !== 'renderTodayData');
    for (const hidden of hiddenMethods) {
      assert.equal(coldCalls[hidden], 0, `cold Today render must not invoke hidden ${hidden}`);
    }
    assert.equal(coldCalls.renderTodayData, 1);
    const warm = Array.from({ length: 10 }, () => measured(() => provider.getMainContent()));
    assert.deepEqual(calls, coldCalls, 'unchanged data panels must not render again');
    Date.now = () => CODEX_WEBVIEW_NOW + 60_000;
    const minute = measured(() => provider.getMainContent());
    for (const hidden of hiddenMethods) {
      assert.equal(calls[hidden], 0, `minute tick on Today must not invoke hidden ${hidden}`);
    }
    Date.now = () => CODEX_WEBVIEW_NOW + 3_600_000;
    const nextHour = measured(() => provider.getMainContent());
    for (const hidden of hiddenMethods) {
      assert.equal(calls[hidden], 0, `hour rollover on Today must not invoke hidden ${hidden}`);
    }
    provider.currentTab = 'all';
    const allCold = measured(() => provider.getMainContent());
    assert.equal(calls.renderAllTimeData, 1, 'activating All Time renders it once');
    const initialWeeklyCache = provider.weeklyUsageCache;
    const allWarm = measured(() => provider.getMainContent());
    assert.equal(calls.renderAllTimeData, 1, 'unchanged All Time reuses panel cache');
    Date.now = () => CODEX_WEBVIEW_NOW + 7_200_000;
    const allNextHour = measured(() => provider.getMainContent());
    assert.equal(provider.weeklyUsageCache, initialWeeklyCache,
      'time rollover must reuse unchanged record-derived weekly input');
    assert.equal(calls.renderAllTimeData, 2);
    const median = (values) => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
    const medianMs = median(warm.map((row) => row.ms));

    provider.currentTab = 'today';
    const messages = [];
    const originalGetMainContent = provider.getMainContent;
    let shellBuilds = 0;
    provider.getMainContent = function () {
      shellBuilds++;
      return originalGetMainContent.call(this);
    };
    provider.panel.visible = true;
    let documentWrites = 0;
    let initialHtmlBytes = 0;
    Object.defineProperty(provider.panel.webview, 'html', {
      set: (html) => { documentWrites++; initialHtmlBytes = Buffer.byteLength(html); },
    });
    provider.panel.webview.postMessage = async (message) => { messages.push(message); return true; };
    provider.updateWebview();
    assert.equal(documentWrites, 1);
    provider.webviewClientReady = true;
    const beforePatchCalls = { ...calls };
    const patchSamples = [];
    for (let i = 0; i < 15; i++) {
      const start = performance.now();
      provider.todayData = { ...provider.todayData, totalCost: provider.todayData.totalCost + 0.37 };
      provider.updateWebview();
      await new Promise((resolve) => setImmediate(resolve));
      patchSamples.push(performance.now() - start);
      const patch = messages.at(-1);
      assert.equal(messages.length, i + 1);
      assert.equal(patch.command, 'dashboardDataPatch');
      assert.equal(patch.mode, 'active-panel');
      assert.equal(patch.panelId, 'overview');
      provider.pendingDashboardLivePatch = undefined;
    }
    assert.equal(shellBuilds, 1, 'live refreshes must bypass the shell');
    assert.equal(documentWrites, 1);
    for (const hidden of hiddenMethods) {
      assert.equal(calls[hidden], beforePatchCalls[hidden], `Today patches must not invoke hidden ${hidden}`);
    }
    provider.panel.visible = false;
    for (let i = 0; i < 3; i++) provider.updateWebview();
    assert.equal(documentWrites, 1);
    assert.equal(messages.length, 15);
    assert.equal(provider.pendingUpdateWhileHidden, true);
    const medianTodayPatchPayloadBytes = median(messages.map((message) => Buffer.byteLength(JSON.stringify(message))));
    const baseline = process.argv[2] ? JSON.parse(readFileSync(path.resolve(process.argv[2]), 'utf8')) : undefined;
    const beforeBytes = baseline?.webview.medianTodayPatchPayloadBytes;
    const webview = {
      initialHtmlBytes, todayPatchCount: messages.length,
      medianTodayRefreshMs: +median(patchSamples).toFixed(3), medianTodayPatchPayloadBytes,
      hiddenPatchCount: 0, hiddenHtmlWrites: 0,
      ...(beforeBytes ? {
        baselineCommit: baseline.commit, baselinePatchBytes: beforeBytes,
        patchBytesSaved: beforeBytes - medianTodayPatchPayloadBytes,
        patchReductionPercent: +((1 - medianTodayPatchPayloadBytes / beforeBytes) * 100).toFixed(2),
      } : {}),
    };
    process.stdout.write(JSON.stringify({
      kind: 'synthetic-host-renderer-not-installed-VSIX-or-native-scroll-FPS',
      assetMode: 'extension-resource-uri',
      records: records.length, cold, warmMedianMs: medianMs, warm, minute, nextHour,
      allCold, allWarm, allNextHour, webview,
      dataPanelCalls: calls, cacheEntries: provider.dataPanelCache.size,
      peakSampledRssBytes: process.memoryUsage().rss,
    }, null, 2) + '\n');
  } finally {
    Date.now = originalNow;
    prototype.updateData = originalUpdate;
    for (const [name, original] of originalMethods) prototype[name] = original;
  }
})().catch((error) => { process.stderr.write(error.stack + '\n'); process.exitCode = 1; });
