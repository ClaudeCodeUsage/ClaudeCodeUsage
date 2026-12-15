import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import Module = require('node:module');
import * as vm from 'node:vm';

import { resolveDashboardRoute } from '../dashboardNavigation';
import { normalizeGlobalTimeRange } from '../globalTimeRange';
import { getDashboardRefreshClientScript } from '../dashboardRefreshClient';
import { I18n } from '../i18n';
import { setCustomModelPricing } from '../pricing';
import { buildCodexUsageView } from '../providers/codex/codexUsage';
import { emptyCodexScopedInsights } from '../providers/codex/codexInsights';
import { createEmptyAntigravityIndex } from '../providers/antigravity/antigravityIndex';
import { buildAntigravityUsageView } from '../providers/antigravity/antigravityUsage';
import { CODEX_WEBVIEW_NOW, codexWebviewFixture } from './codexWebviewFixtures';

test('Codex Overview and Models render the same custom price for a qualified alias', () => {
  const { provider, restore } = createHarness();
  const alias = 'gateway/team:vendor/model';
  const total = {
    input: 2_000_000, cachedInput: 1_000_000, output: 1_000_000,
    reasoning: 750_000, processed: 3_000_000, fresh: 2_000_000,
  };
  const scope = { ...provider.codexView.today, total, models: [{ key: alias, totals: total }] };
  const render = () => provider.renderUsageData(null, 'codex', scope) as string;
  try {
    assert.match(render(), /class="value cost">—<\/div>/);
    assert.match(render(), /class="model-metric model-cost"[^>]*>—<\/span>/);
    setCustomModelPricing(JSON.stringify({ [alias]: { input: 2, cacheRead: 0.25, output: 7 } }));
    const html = render();
    assert.ok(html.includes('<div class="value cost">' + I18n.formatCurrency(9.25) + '</div>'));
    assert.match(html, /class="model-name">gateway\/team:vendor\/model<\/span>/);
    assert.equal(
      html.match(/class="model-metric model-cost"[^>]*>([^<]+)<\/span>/)?.[1],
      I18n.formatCurrency(9.25),
    );
  } finally {
    setCustomModelPricing('');
    restore();
  }
});

interface PanelCapture {
  options: Record<string, unknown>;
  panel: {
    visible: boolean | undefined;
    webview: {
      html: string;
      cspSource: string;
      postMessage: (msg: Record<string, unknown>) => Promise<boolean>;
      onDidReceiveMessage: (fn: (msg: Record<string, unknown>) => Promise<void>) => { dispose(): void };
    };
    reveal(): void;
    onDidDispose: (fn: () => void) => { dispose(): void };
    onDidChangeViewState: (fn: (e: { webviewPanel: unknown }) => void) => { dispose(): void };
  };
  htmlWrites: string[];
  posted: Record<string, unknown>[];
  receiveMessage: (msg: Record<string, unknown>) => Promise<void>;
  fireViewState: (visible: boolean) => void;
  fireDispose: () => void;
}

let activeInitialVisible: boolean | undefined = true;
let latestPanelCapture: PanelCapture | undefined;

const vscodeStub = {
  ColorThemeKind: { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 },
  ViewColumn: { One: 1 },
  Uri: { file: (fsPath: string) => ({ fsPath }) },
  env: { language: 'en', uriScheme: 'vscode' },
  commands: { executeCommand: async () => undefined },
  extensions: { getExtension: () => undefined },
  window: {
    activeColorTheme: { kind: 1 },
    createWebviewPanel: (
      _viewType: string,
      _title: string,
      _column: unknown,
      options: Record<string, unknown>,
    ) => {
      const htmlWrites: string[] = [];
      const posted: Record<string, unknown>[] = [];
      let onMessage: (msg: Record<string, unknown>) => Promise<void> = async () => undefined;
      let onViewState: (e: { webviewPanel: unknown }) => void = () => undefined;
      let onDispose: () => void = () => undefined;
      const panel: PanelCapture['panel'] = {
        visible: activeInitialVisible,
        webview: {
          get html() {
            return htmlWrites[htmlWrites.length - 1] ?? '';
          },
          set html(value: string) {
            htmlWrites.push(value);
          },
          cspSource: 'vscode-resource://test',
          postMessage: async (msg: Record<string, unknown>) => {
            posted.push(msg);
            return true;
          },
          onDidReceiveMessage: (fn) => {
            onMessage = fn;
            return { dispose() {} };
          },
        },
        reveal() {},
        onDidDispose: (fn) => {
          onDispose = fn;
          return { dispose() {} };
        },
        onDidChangeViewState: (fn) => {
          onViewState = fn;
          return { dispose() {} };
        },
      };
      latestPanelCapture = {
        options,
        panel,
        htmlWrites,
        posted,
        receiveMessage: (msg) => onMessage(msg),
        fireViewState: (visible: boolean) => {
          panel.visible = visible;
          onViewState({ webviewPanel: panel });
        },
        fireDispose: () => onDispose(),
      };
      return panel;
    },
  },
  workspace: {
    workspaceFolders: [],
    getConfiguration: () => ({
      get: (_key: string, fallback: unknown) => fallback,
      update: async () => undefined,
    }),
  },
};

const originalModuleLoad = (Module as any)._load;
(Module as any)._load = function (request: string, parent: unknown, isMain: boolean) {
  return request === 'vscode' ? vscodeStub : originalModuleLoad.call(this, request, parent, isMain);
};
const { UsageWebviewProvider } = require('../webview') as typeof import('../webview');
const { SETTINGS } = require('../settings') as typeof import('../settings');
(Module as any)._load = originalModuleLoad;

function createHarness(options?: { initialVisible?: boolean }): {
  provider: any;
  settingsCatalog: typeof SETTINGS;
  capture: () => PanelCapture;
  restore: () => void;
} {
  activeInitialVisible = options && 'initialVisible' in options ? options.initialVisible : true;
  latestPanelCapture = undefined;

  const provider = new UsageWebviewProvider({
    globalState: { get: () => undefined, update: async () => undefined },
  } as any) as any;

  const sampleUsage = {
    totalInputTokens: 1_000,
    totalOutputTokens: 200,
    totalCacheCreationTokens: 300,
    totalCacheReadTokens: 500,
    totalCost: 0.42,
    costBreakdown: { input: 0.1, output: 0.12, cacheWrite: 0.1, cacheRead: 0.1 },
    messageCount: 3,
    modelBreakdown: {
      'claude-sonnet-4-5': {
        inputTokens: 1_000,
        outputTokens: 200,
        cacheCreationTokens: 300,
        cacheReadTokens: 500,
        cost: 0.42,
        count: 3,
      },
    },
  };
  provider.todayData = sampleUsage;
  provider.rolling30DayData = sampleUsage;
  provider.allTimeData = sampleUsage;
  provider.hourlyDataForToday = [{ hour: '12:00', data: sampleUsage }];
  provider.dailyDataForRolling30Days = [{ date: '2026-07-20', data: sampleUsage }];
  provider.dailyDataForAllTime = [{ date: '2026-07-01', data: sampleUsage }];
  provider.dailyDataForEveryDay = [{ date: '2026-07-20', data: sampleUsage }];
  provider.contentAnalysis = {
    categories: [],
    toolResultBreakdown: [],
    totalEstimatedTokens: 0,
    recentPrompts: [],
    thinkingBySession: {},
    thinkingByDay: {},
    skillUses: [],
  };
  provider.providerAvailability = {
    claude: true,
    codex: true,
    codexData: true,
    antigravity: true,
    antigravityData: true,
  };
  provider.codexView = buildCodexUsageView(codexWebviewFixture(), CODEX_WEBVIEW_NOW);
  provider.codexInsights = emptyCodexScopedInsights();
  const agSnap = {
    provider: 'antigravity' as const,
    index: createEmptyAntigravityIndex('salt'),
    limits: [],
    limit: null,
  };
  provider.antigravitySnapshot = agSnap;
  provider.antigravityView = buildAntigravityUsageView(agSnap, {
    timeZone: 'UTC',
    now: CODEX_WEBVIEW_NOW,
  });

  return {
    provider,
    settingsCatalog: SETTINGS,
    capture: () => {
      assert.ok(latestPanelCapture, 'show() must have created a WebviewPanel');
      return latestPanelCapture;
    },
    restore: () => {
      provider.panel = undefined;
      latestPanelCapture = undefined;
    },
  };
}

test('getMainContent renders only the active tab and emits lightweight ARIA-valid shells for inactive tabs', () => {
  const { provider, restore } = createHarness();
  try {
    const counts: Record<string, number> = {
      renderTodayData: 0,
      renderMonthData: 0,
      renderAllTimeData: 0,
      renderSessionData: 0,
      renderProjectData: 0,
      renderContentData: 0,
      renderAchievementData: 0,
      renderBranchData: 0,
      renderWorkflowData: 0,
      renderSettingsPanel: 0,
    };
    for (const name of Object.keys(counts)) {
      const orig = provider[name].bind(provider);
      provider[name] = (...args: unknown[]) => {
        counts[name] += 1;
        return orig(...args);
      };
    }

    provider.currentProvider = 'claude';
    provider.currentTab = 'overview';
    const html = provider.getMainContent();

    assert.equal(counts.renderTodayData, 1);
    for (const hidden of Object.keys(counts).filter((k) => k !== 'renderTodayData')) {
      assert.equal(counts[hidden], 0, `inactive panel ${hidden} must not render while Today is active`);
    }

    assert.match(html, /<div id="overview" class="tab-content active" role="tabpanel"\s+aria-labelledby="tab-overview" data-panel-hydrated="true">/);
    for (const inactive of ['sessions', 'workspaces', 'insights', 'achievements', 'settings']) {
      assert.match(
        html,
        new RegExp(
          `<div id="${inactive}" class="tab-content" role="${inactive === 'settings' ? 'region' : 'tabpanel'}"\\s+aria-labelledby="tab-${inactive}" data-panel-hydrated="false" hidden></div>`,
        ),
        `inactive tab ${inactive} must be an empty ARIA-valid placeholder shell`,
      );
    }
  } finally {
    restore();
  }
});

test('achievements, settings, and Content panels hit cache on repeat renders and invalidate on input changes', () => {
  const { provider, settingsCatalog, restore } = createHarness();
  const originalLang = I18n.getCurrentLanguage();
  const originalNow = Date.now;
  try {
    Date.now = () => CODEX_WEBVIEW_NOW;
    I18n.setLanguage('en');
    let achCalls = 0;
    let setCalls = 0;
    let warmthCalls = 0;
    let contentCalls = 0;
    const origAch = provider.renderAchievementData.bind(provider);
    const origSet = provider.renderSettingsPanel.bind(provider);
    const origWarmth = provider.renderCacheWarmth.bind(provider);
    provider.renderAchievementData = () => {
      achCalls += 1;
      return origAch();
    };
    provider.renderSettingsPanel = (p: string) => {
      setCalls += 1;
      return origSet(p);
    };
    const origContent = provider.renderContentData.bind(provider);
    provider.renderContentData = (p: string) => {
      contentCalls += 1;
      return origContent(p);
    };
    provider.renderCacheWarmth = () => {
      warmthCalls += 1;
      return origWarmth();
    };

    let settingVal = true;
    provider.settings = {
      get: (key: string) => {
        if (key === 'enableShareCard') return settingVal;
        return settingsCatalog.find((s) => s.key === key)?.default;
      },
      snapshot: () =>
        settingsCatalog.map((s) => ({
          ...s,
          value: s.key === 'enableShareCard' ? settingVal : s.default,
        })),
    };

    provider.currentProvider = 'claude';
    provider.currentTab = 'achievements';
    provider.getMainContent();
    provider.getMainContent();
    assert.equal(achCalls, 1, 'unchanged achievements tab hits cache');
    provider.achievementGrants.add('sonnet-main');
    provider.getMainContent();
    assert.equal(achCalls, 2, 'grant mutation invalidates achievements cache');
    Date.now = () => CODEX_WEBVIEW_NOW + 3_600_000;
    provider.getMainContent();
    assert.equal(achCalls, 3, 'hour rollover refreshes active achievement evidence');
    provider.achievementHourEvidence = { schemaVersion: 3, maxStreak: 7 };
    provider.getMainContent();
    assert.equal(achCalls, 4, 'newly accepted output-hour evidence refreshes the gallery in the same hour');

    provider.currentTab = 'settings';
    provider.getMainContent();
    provider.getMainContent();
    assert.equal(setCalls, 1, 'unchanged settings tab hits cache');
    settingVal = false;
    provider.getMainContent();
    assert.equal(setCalls, 2, 'setting change invalidates settings cache');

    provider.currentTab = 'content';
    provider.getMainContent();
    provider.getMainContent();
    assert.equal(warmthCalls, 1, 'static content fragments hit cache');
    assert.equal(contentCalls, 1, 'unchanged Content reuses the whole panel');
    provider.allRecords = [...provider.allRecords];
    provider.getMainContent();
    assert.equal(warmthCalls, 2, 'record replacement invalidates Content cache');
    provider.adviceLocalStateStatus = 'ready';
    provider.getMainContent();
    assert.equal(contentCalls, 3, 'a change in advice control state invalidates Content');
  } finally {
    Date.now = originalNow;
    I18n.setLanguage(originalLang);
    restore();
  }
});

test('history and analysis disclosures coexist, caches expire on refresh, errors and cleanup', async () => {
  const { provider, restore } = createHarness();
  const folders = vscodeStub.workspace.workspaceFolders as unknown[];
  folders.push({ uri: { scheme: 'file', fsPath: '/demo/Atlas' } });
  try {
    const openDetails = ['analysis:claude:tools', 'analysis:codex:models', 'analysis:codex:behavior',
      'analysis:antigravity:behavior', 'analysis:antigravity:models', 'project-history-coverage'];
    assert.deepEqual(provider.sanitizeUiStateMirror({ openDetails: [...openDetails,
      'analysis:claude:models', 'project-history-coverage:path', 'analysis:codex:unknown'] }).openDetails, openDetails);
    provider.providerAvailability = { claude: true, codex: false, antigravity: false };
    provider.globalTimeRange = 'all';
    const row = { _projectPath: '/demo/Atlas', timestamp: '2024-03-01T08:00:00Z', _sessionId: 'private-1',
      message: { model: 'one', usage: { input_tokens: 1, output_tokens: 2 } } };
    provider.allRecords = [row];
    provider.projectHistoryState = await provider.chooseHistoryProject(true);
    assert.match(provider.renderHistory(), /2024-03-01/);
    const cache = provider.historyCache;
    provider.projectHistoryState.day = '2024-03-01';
    assert.match(provider.renderHistory(), /data-drawer-history/);
    assert.equal(provider.historyCache.history, cache.history);
    provider.allRecords = [{ ...row, timestamp: '2024-03-03T08:00:00Z' }];
    assert.doesNotMatch(provider.renderHistory(), /data-history-day="2024-03-01"|data-drawer-history/);
    assert.notEqual(provider.historyCache, cache);
    provider.error = 'synthetic-private-error';
    assert.match(provider.renderHistory(), /project-history-coverage/);
    assert.doesNotMatch(provider.renderHistory(), /private-|\/demo/);
    provider.error = null;
    assert.doesNotMatch(provider.renderHistory(), /project-history-coverage/);
    provider.clearProjectChartRuntime(true, 'claude');
    assert.equal(provider.historyCache, undefined);
    assert.equal(provider.renderHistory(), '');
  } finally {
    folders.length = 0;
    restore();
  }
});

test('a large project opening yields and cannot revive a retired snapshot', async () => {
  const { provider, restore } = createHarness();
  const folders = vscodeStub.workspace.workspaceFolders as unknown[];
  folders.push({ uri: { scheme: 'file', fsPath: '/demo/Atlas' } });
  try {
    provider.providerAvailability = { claude: true, codex: false, antigravity: false };
    provider.allRecords = Array(5000).fill({ _projectPath: '/demo/Atlas', timestamp: '2024-03-01T08:00:00Z',
      message: { model: 'one', usage: { input_tokens: 1, output_tokens: 2 } } });
    const state = await provider.chooseHistoryProject(true);
    const pending = provider.prepareHistory(state, () => provider.historyCache !== undefined);
    assert.equal(provider.historyCache.history, undefined);
    provider.clearProjectChartRuntime(true, 'claude');
    assert.equal(await pending, false);
    assert.equal(provider.historyCache, undefined);
    const next = await provider.chooseHistoryProject(true);
    const stale = provider.prepareHistory(next, () => true);
    provider.allRecords = [];
    assert.equal(await stale, false);
    assert.equal(provider.historyCache.history, undefined);
    assert.equal(await provider.prepareHistory(next, () => true), true);
    assert.equal(provider.historyCache.history.activeDays, null);
  } finally {
    folders.length = 0;
    restore();
  }
});

test('history picker distinguishes same-name roots and only native selection may associate a repository', async () => {
  const { provider, capture, restore } = createHarness();
  const folders = vscodeStub.workspace.workspaceFolders as unknown[];
  const window = vscodeStub.window as any;
  const paths = ['/one/Atlas', '/two/Atlas'];
  folders.push(...paths.map(fsPath => ({ uri: { scheme: 'file', fsPath } })));
  try {
    provider.currentProvider = 'claude';
    provider.codexView = buildCodexUsageView(codexWebviewFixture(), CODEX_WEBVIEW_NOW);
    window.showQuickPick = async (choices: any[]) => {
      assert.deepEqual(choices.map(c => c.detail), paths);
      return choices[1];
    };
    await provider.showProjectHistory();
    const { project } = provider.projectHistoryState;
    assert.equal(provider.workspaceHistoryPath(project), paths[1]);
    const catalog = provider.historyCache.catalog;
    const codex = catalog.codexChoices[0].handle;
    const cap = capture();
    const message = { command: 'setProjectHistory', documentId: provider.dashboardDocumentId, provider: 'claude' };
    await cap.receiveMessage({ ...message, state: { project, codex } });
    assert.equal(provider.projectHistoryState.codex, undefined);
    window.showQuickPick = async (choices: any[]) => choices[1];
    await cap.receiveMessage({ ...message, action: 'codex' });
    assert.equal(provider.projectHistoryState.codex, codex);
    assert.equal(provider.historyCache.history.sources[0].provider, 'codex');
    window.showQuickPick = async () => { cap.fireDispose(); return { handle: codex }; };
    await cap.receiveMessage({ ...message, documentId: provider.dashboardDocumentId, action: 'codex' });
    assert.equal(provider.projectHistoryState, undefined);
  } finally {
    delete window.showQuickPick;
    folders.length = 0;
    restore();
  }
});

test('project history command opens an exact local folder, guards patches and retires handles', async () => {
  const { provider, capture, restore } = createHarness();
  const folders = vscodeStub.workspace.workspaceFolders as unknown[];
  folders.push({ uri: { scheme: 'file', fsPath: '/demo/Atlas' } },
    { uri: { scheme: 'vscode-remote', fsPath: '/other/Atlas' } });
  try {
    provider.currentProvider = 'compare';
    provider.providerAvailability = { claude: true, codex: false, antigravity: false };
    provider.globalTimeRange = { kind: 'custom', startDate: '2024-02-29', endDate: '2024-02-29' };
    provider.allRecords = ['/demo/Atlas', '/other/Atlas'].map((path, index) => ({
      _projectPath: path, _sessionId: 'private-id-' + index, timestamp: '2024-02-29T08:00:00Z',
      message: { model: 'fixture-' + index, usage: { input_tokens: 1, output_tokens: 2 } },
    }));
    await provider.showProjectHistory();
    const cap = capture();
    const documentId = provider.dashboardDocumentId;
    assert.equal(provider.currentTab, 'workspaces');
    assert.equal(provider.workspaceTab, 'projects');
    assert.equal(provider.globalTimeRange.startDate, '2024-02-29');
    assert.match(cap.panel.webview.html, /data-project-history/);
    assert.match(provider.renderProjectData(), /fixture-0/);
    assert.doesNotMatch(provider.renderProjectData(), /fixture-1|private-id-/);
    const state = provider.projectHistoryState;
    const msg = { command: 'setProjectHistory', provider: 'claude', documentId, state: { ...state, day: '2024-02-29' } };
    await cap.receiveMessage({ ...msg, documentId: 'stale' });
    await cap.receiveMessage({ ...msg, provider: 'codex' });
    await cap.receiveMessage({ ...msg, state: { project: 'h-' + '0'.repeat(32) } });
    assert.equal(provider.projectHistoryState, state);
    await cap.receiveMessage({ command: 'localDataClientReady', provider: 'claude', activeTab: 'workspaces', documentId });
    await cap.receiveMessage(msg);
    assert.equal(provider.projectHistoryState.day, '2024-02-29');
    assert.match(provider.renderProjectData(), /data-drawer-history/);
    provider.clearProjectChartRuntime(true, 'claude');
    await cap.receiveMessage(msg);
    assert.equal(provider.projectHistoryState, undefined);
    cap.fireDispose();
  } finally {
    folders.length = 0;
    restore();
  }
});

test('shell-bypass fast path patches only active panel without rebuilding full HTML document', async () => {
  const { provider, capture, restore } = createHarness({ initialVisible: true });
  try {
    provider.currentProvider = 'claude';
    provider.currentTab = 'overview';
    provider.show();
    const cap = capture();
    assert.equal(cap.options.retainContextWhenHidden, false, 'retainContextWhenHidden must be false');
    assert.equal(cap.htmlWrites.length, 1);

    await cap.receiveMessage({
      command: 'localDataClientReady',
      provider: 'claude',
      activeTab: 'today',
      documentId: provider.dashboardDocumentId,
    });
    assert.equal(provider.webviewClientReady, true);

    let fullDocBuilds = 0;
    const origGetMain = provider.getMainContent.bind(provider);
    provider.getMainContent = () => {
      fullDocBuilds += 1;
      return origGetMain();
    };

    provider.todayData = { ...provider.todayData, totalCost: 1.99 };
    provider.updateWebview();
    await new Promise<void>((resolve) => setImmediate(resolve));

    assert.equal(fullDocBuilds, 0, 'shell-bypass fast path must NOT rebuild full HTML document');
    assert.equal(cap.htmlWrites.length, 1, 'no full webview.html reassignment');
    const patches = cap.posted.filter((m) => m.command === 'dashboardDataPatch');
    assert.equal(patches.length, 1);
    assert.equal(patches[0].mode, 'active-panel');
    assert.equal(patches[0].panelId, 'overview');
    assert.equal(patches[0].invalidateOtherTabs, true);
    assert.equal(typeof patches[0].quotaBannerHtml, 'string');
    assert.doesNotMatch(String(patches[0].html), /<!DOCTYPE html>/);
    assert.doesNotMatch(String(patches[0].html), /id="tab-sessions"/);

    await cap.receiveMessage({ command: 'dashboardDataPatchAck', revision: patches[0].revision, ok: true });

    // Clicking an unhydrated tab triggers an active-panel hydration patch.
    cap.posted.length = 0;
    await cap.receiveMessage({
      command: 'tabChanged',
      tab: 'sessions',
      documentId: provider.dashboardDocumentId,
    });
    await new Promise<void>((resolve) => setImmediate(resolve));

    assert.equal(fullDocBuilds, 0, 'lazy tab hydration must bypass full document rebuild');
    const hydratePatches = cap.posted.filter((m) => m.command === 'dashboardDataPatch');
    assert.equal(hydratePatches.length, 1);
    assert.equal(hydratePatches[0].mode, 'active-panel');
    assert.equal(hydratePatches[0].panelId, 'sessions');
    assert.equal(hydratePatches[0].hydration, true);
    assert.equal(hydratePatches[0].invalidateOtherTabs, false);
  } finally {
    restore();
  }
});

test('a fast tab switch carries forward pending refresh invalidation until acknowledgement', async () => {
  const { provider, capture, restore } = createHarness();
  try {
    provider.show();
    const cap = capture();
    const documentId = provider.dashboardDocumentId;
    await cap.receiveMessage({ command: 'localDataClientReady', documentId, provider: 'claude', activeTab: 'today' });

    provider.todayData = { ...provider.todayData, totalCost: 2.5 };
    provider.updateWebview();
    await cap.receiveMessage({ command: 'tabChanged', tab: 'sessions', needsHydration: true, documentId });
    await new Promise<void>((resolve) => setImmediate(resolve));

    const patches = cap.posted.filter((m) => m.command === 'dashboardDataPatch');
    assert.equal(patches.length, 1);
    assert.equal(patches[0].panelId, 'sessions');
    assert.equal(patches[0].documentId, documentId);
    assert.equal(patches[0].hydration, true);
    assert.equal(patches[0].invalidateOtherTabs, true);
    assert.equal(provider.hydratedTabs.has('sessions'), false, 'sending HTML is not hydration confirmation');
    await cap.receiveMessage({ command: 'dashboardDataPatchAck', revision: patches[0].revision, ok: true });
    assert.deepEqual([...provider.hydratedTabs], ['sessions']);
  } finally {
    restore();
  }
});

test('revisiting a hydrated tab checks its data without replacing unchanged HTML', async () => {
  const { provider, capture, restore } = createHarness();
  try {
    const renderSessions = provider.renderSessionData.bind(provider);
    let label = 'initial-sessions';
    provider.renderSessionData = () => renderSessions('claude') + '<span>' + label + '</span>';
    provider.show();
    const cap = capture();
    const documentId = provider.dashboardDocumentId;
    await cap.receiveMessage({ command: 'localDataClientReady', documentId, provider: 'claude', activeTab: 'today' });
    const switchTo = async (tab: string) => {
      await cap.receiveMessage({ command: 'tabChanged', tab, documentId });
      await new Promise<void>((resolve) => setImmediate(resolve));
    };
    const patches = () => cap.posted.filter((m) => m.command === 'dashboardDataPatch');
    await switchTo('sessions');
    assert.equal(patches().length, 1);
    await cap.receiveMessage({ command: 'dashboardDataPatchAck', revision: patches()[0].revision, ok: true });
    await switchTo('today');
    await switchTo('sessions');
    assert.equal(patches().length, 1, 'revisiting unchanged panels sends no patches');

    await switchTo('today');
    provider.sessionBreakdown = [...provider.sessionBreakdown];
    label = 'updated-sessions';
    provider.updateWebview();
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(patches().length, 1, 'session-only changes leave Today untouched');

    await switchTo('sessions');
    assert.equal(patches().length, 2);
    assert.match(String(patches()[1].html), /updated-sessions/);
    assert.equal(patches()[1].invalidateOtherTabs, false);
  } finally {
    restore();
  }
});

test('visible === false defers live renders/patches and flushes cleanly on reveal without double-counting achievement visits', async () => {
  const { provider, capture, restore } = createHarness({ initialVisible: true });
  try {
    let achievementVisits = 0;
    provider.recordAchievementFeature = (feature: string) => {
      if (feature === 'achievementGalleryViewed') achievementVisits += 1;
    };
    provider.currentProvider = 'claude';
    provider.currentTab = 'achievements';
    provider.show();
    const cap = capture();
    assert.equal(cap.htmlWrites.length, 1);

    await cap.receiveMessage({
      command: 'localDataClientReady',
      provider: 'claude',
      activeTab: 'achievements',
      documentId: provider.dashboardDocumentId,
    });
    assert.equal(achievementVisits, 0);

    // Hide the panel: zero-retention tears down client readiness and defers updates
    cap.fireViewState(false);
    assert.equal(provider.webviewClientReady, false);
    cap.posted.length = 0;

    for (let i = 0; i < 3; i += 1) {
      provider.todayData = { ...provider.todayData, totalCost: 2 + i };
      provider.achievementGrants.add(i === 0 ? 'sonnet-main' : i === 1 ? 'opus-main' : 'haiku-main');
      provider.updateWebview();
    }
    await new Promise<void>((resolve) => setImmediate(resolve));
    assert.equal(cap.htmlWrites.length, 1, 'no HTML writes while hidden');
    assert.equal(
      cap.posted.filter((m) => m.command === 'dashboardDataPatch').length,
      0,
      'no live patches posted while hidden',
    );

    // Reveal the panel: pending update flushes once, and ready handshake does NOT double-count visits
    cap.fireViewState(true);
    assert.equal(cap.htmlWrites.length, 2, 'pending hidden updates flush once on reveal');
    await cap.receiveMessage({
      command: 'localDataClientReady',
      provider: 'claude',
      activeTab: 'achievements',
      documentId: provider.dashboardDocumentId,
    });
    assert.equal(provider.webviewClientReady, true);
    assert.equal(achievementVisits, 0, 'reveal restore must never double-count achievement visits');
  } finally {
    restore();
  }
});

test('an unchanged reveal accepts a fresh ready handshake without rewriting the shell or hydrating its live panel', async () => {
  const { provider, capture, restore } = createHarness({ initialVisible: true });
  try {
    provider.currentTab = 'achievements';
    provider.show();
    const cap = capture();
    assert.equal(cap.options.retainContextWhenHidden, false);
    const ready = {
      command: 'localDataClientReady', provider: 'claude', activeTab: 'achievements',
      documentId: provider.dashboardDocumentId, needsHydration: false,
    };
    await cap.receiveMessage(ready);
    cap.fireViewState(false);
    await cap.receiveMessage(ready);
    assert.equal(provider.webviewClientReady, false, 'a hidden DOM cannot re-arm the live patch path');
    cap.fireViewState(true);
    await cap.receiveMessage(ready);
    assert.equal(provider.webviewClientReady, true);
    assert.equal(provider.currentTab, 'achievements');
    assert.equal(cap.htmlWrites.length, 1);
    assert.equal(cap.posted.filter((m) => m.command === 'dashboardDataPatch').length, 0);

    provider.show('settings');
    assert.equal(provider.currentTab, 'settings');
    assert.equal(cap.htmlWrites.length, 2, 'an explicit host request reloads with the requested tab');
    assert.match(cap.htmlWrites[1], /"requestedActiveTab":"settings"/);
    assert.notEqual(provider.dashboardDocumentId, ready.documentId);
  } finally {
    restore();
  }
});

test('visible === undefined test mocks continue to render synchronously without deferral', () => {
  const { provider, capture, restore } = createHarness({ initialVisible: undefined });
  try {
    provider.show();
    const cap = capture();
    assert.equal(cap.panel.visible, undefined);
    assert.equal(cap.htmlWrites.length, 1);
    provider.todayData = { ...provider.todayData, totalCost: 9.99 };
    provider.updateWebview();
    assert.equal(cap.htmlWrites.length, 2);
  } finally {
    restore();
  }
});

test('syncUiState sanitizes privacy-safe fields into bootstrap mirror and clears on reset and dispose', async () => {
  const { provider, capture, restore } = createHarness({ initialVisible: true });
  try {
    provider.show();
    const cap = capture();
    await cap.receiveMessage({
      command: 'syncUiState',
      documentId: provider.dashboardDocumentId,
      state: {
        provider: 'claude',
        activeTab: 'sessions',
        timeRange: '7d',
        sessionFilters: { mode: 'current', range: '7', role: 'root', signal: 'all', model: 'sonnet', compact: true },
        openDetails: ['achievement:effort-breadth', 'overview:claude:quota', 'combined-notes', '/private/path/must-drop'],
        scrollPositions: { 'claude:sessions': 320, 'invalid/key': 999 },
        selectedMetric: 'cost',
        selectedMetricChart: 'claude:chart:dailyChart',
        rawPrompt: 'SECRET_MUST_BE_DROPPED',
      },
    });
    assert.deepEqual(provider.uiStateMirror, {
      provider: 'claude',
      activeTab: 'sessions',
      timeRange: '7d',
      sessionFilters: { mode: 'current', role: 'root', signal: 'all', model: 'sonnet', compact: true },
      openDetails: ['achievement:effort-breadth', 'overview:claude:quota'],
      scrollPositions: { 'claude:sessions': 320 },
      selectedMetric: 'cost',
      selectedMetricChart: 'claude:chart:dailyChart',
    });
    const html = provider.getMainContent();
    assert.match(html, /"uiStateMirror":\{/);
    assert.doesNotMatch(html, /SECRET_MUST_BE_DROPPED/);
    assert.doesNotMatch(html, /must-drop/);

    // Reset UI state clears mirror
    const resetPromise = provider.requestClientLocalDataAction('reset-ui-state');
    assert.equal(provider.uiStateMirror, undefined);
    const req = cap.posted.find((m) => m.command === 'localDataClientAction');
    await cap.receiveMessage({ command: 'syncUiState', documentId: provider.dashboardDocumentId, state: { activeTab: 'sessions' } });
    assert.equal(provider.uiStateMirror, undefined, 'in-flight reset blocks old UI state');
    await cap.receiveMessage({ command: 'localDataClientActionAck', requestId: req!.requestId, ok: true });
    assert.equal(await resetPromise, true);

    // Dispose also clears mirror
    await cap.receiveMessage({
      command: 'syncUiState',
      documentId: provider.dashboardDocumentId,
      state: { activeTab: 'month', sessionFilters: { model: '/synthetic/private/model' },
        selectedMetric: 'synthetic-credential', scrollPositions: { 'claude:unknown': 200 } },
    });
    assert.deepEqual(provider.uiStateMirror, { activeTab: 'overview', timeRange: '30d', scrollPositions: {} });
    cap.fireDispose();
    assert.equal(provider.uiStateMirror, undefined);
  } finally {
    restore();
  }
});

test('ccuApplyDashboardDataPatch supports active-panel mode, quota banner update, tab invalidation, and hydration revision isolation', () => {
  const script = getDashboardRefreshClientScript();
  const posted: Array<Record<string, unknown>> = [];
  const makeTabEl = (id: string, hydrated: string, html: string) => {
    const attrs: Record<string, string> = { 'data-panel-hydrated': hydrated };
    return {
      id,
      innerHTML: html,
      getAttribute: (k: string) => attrs[k] ?? null,
      setAttribute: (k: string, v: string) => {
        attrs[k] = v;
      },
    };
  };
  const todayEl = makeTabEl('overview', 'true', '<p>old-today</p>');
  const sessionsEl = makeTabEl('sessions', 'false', '');
  const bannerEl = { id: 'ccu-quota-banner', innerHTML: '<div class="quota-banner">old</div>' };
  let selectedPanel: typeof todayEl | null = null;
  const panel = {
    innerHTML: '',
    contains: (node: unknown) => node === todayEl || node === sessionsEl || node === bannerEl,
    querySelector: () => selectedPanel,
    querySelectorAll: (sel: string) => (sel.includes('.tab-content') ? [todayEl, sessionsEl] : []),
  };
  const sandbox: Record<string, any> = {
    vscode: { postMessage: (msg: Record<string, unknown>) => posted.push(msg) },
    document: {
      activeElement: null,
      getElementById: (id: string) =>
        id === 'provider-panel'
          ? panel
          : id === 'overview'
            ? todayEl
            : id === 'sessions'
              ? sessionsEl
              : id === 'ccu-quota-banner'
                ? bannerEl
                : null,
      querySelectorAll: () => [],
      addEventListener: () => undefined,
    },
    window: { scrollX: 0, scrollY: 0, addEventListener: () => undefined },
    ccuProviderName: () => 'claude',
    ccuSetRefreshButtonBusy: () => undefined,
    __claudeLast30HoursByDay: { '2026-07-20': [] },
    __ccuUiReady: true,
    __ccuDocumentId: 'current-document',
    __ccuScrollDirty: false,
    __ccuScrollSaveTimer: 0,
    setTimeout,
    clearTimeout,
  };
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  sandbox.ccuCaptureRefreshContext = () => ({ controls: [], advicePreviews: [], localScrollPositions: [], scrollY: 0 });
  const restores: { tab: string; emptyHydration: boolean }[] = [];
  sandbox.ccuRestoreDashboardUiAfterPatch = (
    context: unknown, panel: unknown, tab: string, _ids: unknown, emptyHydration: boolean,
  ) => {
    restores.push({ tab, emptyHydration });
    sandbox.ccuRestoreTransientControls(context, panel);
    sandbox.ccuRestoreRefreshPosition(context, panel, emptyHydration);
  };
  sandbox.requestAnimationFrame = (callback: () => void) => callback();
  sandbox.window.scrollTo = (_x: number, y: number) => { sandbox.window.scrollY = y; };

  // 1. Hydration patch for sessions with high revision does not block regular live patch revision 1
  assert.equal(
    sandbox.ccuApplyDashboardDataPatch({
      mode: 'active-panel',
      hydration: true,
      panelId: 'sessions',
      provider: 'claude',
      tab: 'sessions',
      revision: 900001,
      html: '<p>hydrated-sessions</p>',
      quotaBannerHtml: '<div class="quota-banner">new</div>',
      invalidateOtherTabs: false,
      claudeLast30HoursByDay: {},
    }),
    true,
  );
  assert.equal(sessionsEl.innerHTML, '<p>hydrated-sessions</p>');
  assert.equal(sessionsEl.getAttribute('data-panel-hydrated'), 'true');
  assert.equal(todayEl.innerHTML, '<p>old-today</p>', 'hydration preserves other hydrated tabs');
  assert.equal(bannerEl.innerHTML, '<div class="quota-banner">new</div>');
  assert.deepEqual(
    JSON.parse(JSON.stringify(sandbox.__claudeLast30HoursByDay)),
    { '2026-07-20': [] },
    'empty hours DTO on non-month active-panel patch preserves cached 30d hours',
  );

  // 2. Live active-panel patch on today with revision 1 succeeds and invalidates other tabs
  assert.equal(
    sandbox.ccuApplyDashboardDataPatch({
      mode: 'active-panel',
      panelId: 'overview',
      provider: 'claude',
      tab: 'overview',
      revision: 1,
      html: '<p>fresh-today</p>',
      quotaBannerHtml: '<div class="quota-banner">new</div>',
      invalidateOtherTabs: true,
      claudeLast30HoursByDay: {},
    }),
    true,
  );
  assert.equal(todayEl.innerHTML, '<p>fresh-today</p>');
  assert.equal(sessionsEl.getAttribute('data-panel-hydrated'), 'false');
  assert.equal(sessionsEl.innerHTML, '');

  // 3. Rejects script injection in quotaBannerHtml or panel html
  assert.equal(
    sandbox.ccuApplyDashboardDataPatch({
      mode: 'active-panel',
      panelId: 'overview',
      provider: 'claude',
      tab: 'overview',
      revision: 2,
      html: '<p>ok</p>',
      quotaBannerHtml: '<script>alert(1)</script>',
      claudeLast30HoursByDay: {},
    }),
    false,
  );

  selectedPanel = sessionsEl;
  sessionsEl.innerHTML = '<input id="session-filter">';
  sessionsEl.setAttribute('data-panel-hydrated', 'true');
  const live = {
    mode: 'active-panel',
    documentId: 'current-document',
    panelId: 'overview',
    provider: 'claude',
    tab: 'overview',
    revision: 3,
    html: '<p>late-today</p>',
    invalidateOtherTabs: true,
    claudeLast30HoursByDay: {},
  };
  assert.equal(sandbox.ccuApplyDashboardDataPatch(live), true);
  assert.equal(restores[restores.length - 1].tab, 'sessions', 'late live patch preserves the user-selected tab');
  assert.equal(sessionsEl.innerHTML, '<input id="session-filter">', 'keep selected content mounted until its replacement arrives');
  assert.deepEqual({ ...posted[posted.length - 2] }, {
    command: 'hydrateTabPanel', tab: 'sessions', documentId: 'current-document',
  });

  const input = {
    value: 'retained filter',
    matches: (selector: string) => selector === 'input,select,textarea',
    focus: () => { sandbox.document.activeElement = input; },
    selectionStart: 2,
    selectionEnd: 5,
    selectionDirection: 'backward',
    setSelectionRange(start: number, end: number, direction: string) {
      this.selectionStart = start;
      this.selectionEnd = end;
      this.selectionDirection = direction;
    },
  };
  const scroller = { scrollLeft: 56, scrollTop: 38 };
  const descriptor = { kind: 'id', value: 'session-filter' };
  sandbox.document.activeElement = input;
  sandbox.window.scrollY = 209;
  sandbox.ccuRefreshDescriptor = (element: unknown) => element === input ? descriptor : null;
  sandbox.ccuResolveRefreshDescriptor = (target: unknown) => target === descriptor ? input : null;
  sandbox.ccuRefreshScrollerEntries = () => [{ key: 'session-table', scroller }];
  sandbox.ccuCaptureRefreshContext = () => ({
    focus: descriptor,
    controls: [sandbox.ccuCaptureTransientControl(input, panel)],
    advicePreviews: [],
    localScrollPositions: sandbox.ccuCaptureLocalScrollPositions(panel),
    scrollY: sandbox.window.scrollY,
  });
  let sessionHtml = sessionsEl.innerHTML;
  Object.defineProperty(sessionsEl, 'innerHTML', {
    get: () => sessionHtml,
    set: (value: string) => {
      sessionHtml = value;
      input.value = '';
      input.setSelectionRange(0, 0, 'none');
      sandbox.document.activeElement = null;
      sandbox.window.scrollY = scroller.scrollLeft = scroller.scrollTop = 0;
    },
  });

  const hydrate = { ...live, revision: 4, panelId: 'sessions', tab: 'sessions',
    hydration: true, html: '<p>fresh-sessions</p>' };
  for (const patch of [hydrate, { ...hydrate, revision: 5, hydration: false }]) {
    assert.equal(sandbox.ccuApplyDashboardDataPatch(patch), true);
    assert.deepEqual(restores[restores.length - 1], { tab: 'sessions', emptyHydration: false });
    assert.equal(sandbox.document.activeElement, input, 'restore focus inside an already rendered panel');
    assert.equal(input.value, 'retained filter');
    assert.deepEqual([input.selectionStart, input.selectionEnd, input.selectionDirection], [2, 5, 'backward']);
    assert.deepEqual([sandbox.window.scrollY, scroller.scrollLeft, scroller.scrollTop], [209, 56, 38]);
  }
  assert.equal(sandbox.ccuApplyDashboardDataPatch(live), true, 'older live patch is acknowledged without applying');
  assert.equal(sessionsEl.innerHTML, '<p>fresh-sessions</p>');
  assert.equal(sandbox.ccuApplyDashboardDataPatch({ ...live, revision: 5, documentId: 'retired-document' }), false);
  assert.equal(sessionsEl.innerHTML, '<p>fresh-sessions</p>');

  // Explicit host navigation works through either the old tab or the new range.
  sandbox.resolveDashboardRoute = resolveDashboardRoute;
  sandbox.normalizeGlobalTimeRange = normalizeGlobalTimeRange;
  const appliedRanges: unknown[] = [];
  const savedTabs: string[] = [];
  sandbox.ccuApplyTimeRange = (range: unknown) => appliedRanges.push(range);
  sandbox.ccuSaveNavigationState = (tab: string) => savedTabs.push(tab);
  for (const patch of [
    { tab: 'month', revision: 6 },
    { tab: 'overview', activeTimeRange: 'today', revision: 7 },
    { activeTab: 'month', revision: 8 },
  ]) {
    assert.equal(sandbox.ccuApplyDashboardDataPatch({
      ...patch, documentId: 'current-document', provider: 'claude',
      html: '<p>host-selected overview</p>', claudeLast30HoursByDay: {},
    }), true);
    assert.equal(panel.innerHTML, '<p>host-selected overview</p>');
    assert.equal(restores[restores.length - 1].tab, 'overview');
  }
  assert.deepEqual(appliedRanges, ['30d', 'today', '30d']);
  assert.deepEqual(savedTabs, ['overview', 'overview', 'overview']);
});

test('status item actions open the selected provider overview without changing dates or selecting disabled providers', () => {
  const { provider, capture, restore } = createHarness({ initialVisible: true });
  try {
    provider.providerSelectionInitialized = false;
    provider.currentProvider = 'claude';
    provider.globalTimeRange = '7d';
    provider.show('overview', 'antigravity');
    provider.normalizeCurrentProvider();
    const cap = capture();
    assert.equal(provider.currentProvider, 'antigravity');
    assert.equal(provider.globalTimeRange, '7d');
    assert.match(cap.htmlWrites[0], /id="provider-tab-antigravity"[^>]*aria-selected="true"/);
    provider.show('overview', 'codex');
    assert.equal(provider.currentProvider, 'codex');
    assert.match(cap.htmlWrites[cap.htmlWrites.length-1], /id="provider-tab-codex"[^>]*aria-selected="true"/);
    provider.providerAvailability.antigravity = false;
    provider.show('overview', 'antigravity');
    assert.equal(provider.currentProvider, 'codex');
  } finally { restore(); }
});
