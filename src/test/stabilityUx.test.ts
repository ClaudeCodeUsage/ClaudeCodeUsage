import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import Module = require('node:module');
import * as vm from 'node:vm';

import { ResourceOwnershipRegistry } from '../resourceOwnership';
import { getDashboardRefreshClientScript } from '../dashboardRefreshClient';
import { ACHIEVEMENT_COPY, achievementCopyFor, I18n } from '../i18n';
import type { SupportedLanguage } from '../types';
import { createEmptyCodexIndex } from '../providers/codex/codexIndex';
import { buildCodexUsageView } from '../providers/codex/codexUsage';
import { emptyCodexScopedInsights } from '../providers/codex/codexInsights';
import { createEmptyAntigravityIndex } from '../providers/antigravity/antigravityIndex';
import { buildAntigravityUsageView } from '../providers/antigravity/antigravityUsage';

const ALL_LOCALES: SupportedLanguage[] = [
  'en',
  'zh-CN',
  'zh-TW',
  'de-DE',
  'ja',
  'ko',
  'pt-BR',
  'id',
];

function createWebviewProviderWithMockedVscode() {
  const originalLoad = (Module as any)._load;
  (Module as any)._load = function (request: string, parent: unknown, isMain: boolean) {
    if (request === 'vscode') {
      return {
        workspace: {
          workspaceFolders: [],
          getConfiguration: () => ({
            get: (_k: string, d: unknown) => d,
          }),
        },
        window: { activeColorTheme: { kind: 1 } },
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    const { UsageWebviewProvider } = require('../webview') as typeof import('../webview');
    return {
      UsageWebviewProvider,
      restore: () => {
        (Module as any)._load = originalLoad;
      },
    };
  } catch (error) {
    (Module as any)._load = originalLoad;
    throw error;
  }
}

test('ResourceOwnershipRegistry accepts antigravity-index capability and antigravity scope', async () => {
  const registry = new ResourceOwnershipRegistry();
  let stopped = false;
  const lease = registry.register({
    kind: 'watcher',
    capability: 'antigravity-index',
    scope: 'antigravity',
    creator: 'extension',
    stopConditions: ['window-blur', 'feature-disabled', 'extension-dispose', 'settings-change', 'cancelled'],
    boundedException: 'none',
  });
  const snapshot = registry.snapshotForTests();
  assert.equal(snapshot.activeCount, 1);
  assert.equal(snapshot.active[0].capability, 'antigravity-index');
  assert.equal(snapshot.active[0].scope, 'antigravity');
  assert.equal(lease.active, true);
  assert.throws(() => {
    registry.register({
      kind: 'timer',
      capability: 'antigravity-index',
      scope: 'antigravity',
      creator: 'refresh-coordinator',
      stopConditions: [],
      boundedException: 'none',
    });
  });

  const stoppedCleanly = await lease.stop('window-blur', () => {
    stopped = true;
  });
  assert.equal(stoppedCleanly, true);
  assert.equal(stopped, true);
  assert.equal(lease.active, false);
  assert.equal(registry.snapshotForTests().activeCount, 0);
});

test('ccuApplyDashboardDataPatch accepts antigravity provider and clears refresh button busy state', () => {
  const script = getDashboardRefreshClientScript();
  const posted: unknown[] = [];
  const busyCalls: boolean[] = [];
  const panel = {
    innerHTML: '',
    scrollTop: 0,
    scrollLeft: 0,
    contains: () => false,
    querySelector: () => null,
    querySelectorAll: () => [],
  };
  const sandbox: Record<string, any> = {
    vscode: { postMessage: (msg: unknown) => posted.push(msg) },
    document: {
      activeElement: null,
      getElementById: (id: string) => (id === 'provider-panel' ? panel : null),
      querySelectorAll: () => [],
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    },
    window: {
      scrollX: 0,
      scrollY: 0,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
    },
    ccuProviderName: () => 'antigravity',
    ccuSetRefreshButtonBusy: (busy: boolean) => busyCalls.push(busy),
    __claudeLast30HoursByDay: {},
    __ccuUiReady: true,
    __ccuScrollDirty: false,
    __ccuScrollSaveTimer: 0,
    setTimeout,
    clearTimeout,
  };
  vm.createContext(sandbox);
  vm.runInContext(script, sandbox);
  sandbox.ccuCaptureRefreshContext = () => ({});
  sandbox.ccuRestoreDashboardUiAfterPatch = () => undefined;

  const ok = sandbox.ccuApplyDashboardDataPatch({
    revision: 1,
    provider: 'antigravity',
    tab: 'overview',
    html: '<div class="usage-summary">Antigravity live update</div>',
    claudeLast30HoursByDay: {},
  });
  assert.equal(ok, true);
  assert.match(panel.innerHTML, /Antigravity live update/);
  assert.deepEqual(busyCalls, [false]);
  assert.deepEqual(JSON.parse(JSON.stringify(posted)), [{ command: 'dashboardDataPatchAck', revision: 1, ok: true }]);
});

test('dashboardLivePatchFor supports antigravity and compare views and renders refresh busy controls', () => {
  const { UsageWebviewProvider, restore } = createWebviewProviderWithMockedVscode();
  const prevLang = I18n.getCurrentLanguage();
  const fixedNow = Date.UTC(2026, 10, 30, 12, 0, 0);
  try {
    I18n.setLanguage('en');
    const provider = new UsageWebviewProvider({} as any) as any;

    const codexIndex = createEmptyCodexIndex('UTC');
    codexIndex.coverage.period.asOfDay = '2026-11-30';
    codexIndex.coverage.today.day = '2026-11-30';
    if (codexIndex.coverage.hourly) {
      codexIndex.coverage.hourly.asOfDay = '2026-11-30';
    }
    codexIndex.coverage.identity.paginatedSessionGroups = 3;
    const codexViewFixture = buildCodexUsageView(
      {
        provider: 'codex',
        currentManifestVerified: true,
        total: {
          inputTotal: 0,
          cachedInput: 0,
          cacheWriteInput: 0,
          outputTotal: 0,
          reasoningOutput: 0,
          sourceTotal: 0,
        },
        files: [],
        coverage: codexIndex.coverage,
        qualityFlags: {},
        limits: [],
        limit: null,
        todayCoverage: codexIndex.coverage.today,
        todayPartial: false,
      },
      fixedNow,
    );

    const agSnapshot = {
      provider: 'antigravity' as const,
      index: createEmptyAntigravityIndex('salt'),
      limits: [],
      limit: null,
    };
    const agViewFixture = buildAntigravityUsageView(agSnapshot, {
      timeZone: 'UTC',
      now: fixedNow,
    });

    provider.updateProviderData(codexViewFixture, emptyCodexScopedInsights(), { claude: false, codex: true, codexData: true });
    provider.updateAntigravityData(agViewFixture, { antigravity: true, antigravityData: true }, agSnapshot);

    provider.currentProvider = 'antigravity';
    provider.currentTab = 'today';
    const agHtml = provider.getMainContent();
    const agPatch = provider.dashboardLivePatchFor(agHtml);
    assert.ok(agPatch, 'antigravity live patch must not be undefined');
    assert.equal(agPatch.provider, 'antigravity');
    assert.ok(agPatch.structureKey.length > 0);
    assert.match(agHtml, /id="refreshNowBtn"/);
    assert.match(agHtml, /\.btn-refresh-now\.is-refreshing/);
    assert.match(agHtml, /function ccuSetRefreshButtonBusy/);

    provider.currentTab = 'achievements';
    const agAchHtml = provider.getMainContent();
    const agAchPatch = provider.dashboardLivePatchFor(agAchHtml);
    assert.ok(agAchPatch, 'antigravity achievements tab live patch must not be undefined');
    assert.equal(agAchPatch.tab, 'achievements');
    assert.match(agAchHtml, /class="achievement-codex-paginated-note"/);
    assert.match(agAchHtml, /class="achievement-antigravity-note"/);

    provider.currentProvider = 'codex';
    provider.currentTab = 'today';
    const codexHtml = provider.getMainContent();
    assert.match(codexHtml, /Paginated Codex session logs are reconciled across segments without double counting\. · 3/);

    provider.currentProvider = 'compare';
    const compareHtml = provider.getMainContent();
    const comparePatch = provider.dashboardLivePatchFor(compareHtml);
    assert.ok(comparePatch, 'compare live patch must not be undefined');
    assert.equal(comparePatch.provider, 'compare');
    assert.match(compareHtml, /id="refreshNowBtn"/);
  } finally {
    I18n.setLanguage(prevLang);
    restore();
  }
});

test('all 8 locales provide non-empty codexPaginatedNote and antigravityEvidenceNote without Codex Beta wording', () => {
  for (const locale of ALL_LOCALES) {
    const copy = achievementCopyFor(locale);
    const direct = ACHIEVEMENT_COPY[locale as keyof typeof ACHIEVEMENT_COPY];
    for (const value of [copy.codexPaginatedNote, copy.antigravityEvidenceNote, direct.codexPaginatedNote, direct.antigravityEvidenceNote]) {
      assert.equal(typeof value, 'string');
      assert.ok(value.trim().length > 10, `${locale} note should be substantive`);
      assert.doesNotMatch(value, /Codex Beta/);
    }
  }
});
