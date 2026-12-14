import { test as base, expect } from '@playwright/test';

const uiBaseUrl = `http://127.0.0.1:${process.env.CCU_UI_TEST_PORT ?? 4173}`;

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.exposeFunction('__ccuHarnessFetchPanel', async (search, provider, targetTab, timeRange, workspaceTab) => {
      if (!['claude', 'codex', 'antigravity', 'compare'].includes(provider) ||
        typeof targetTab !== 'string' || !/^[a-z]+$/.test(targetTab)) return null;
      const url = new URL(
        '/__harness_panel__' + (typeof search === 'string' ? search : ''),
        uiBaseUrl,
      );
      url.searchParams.set('provider', provider);
      url.searchParams.set('tab', targetTab);
      if (timeRange) url.searchParams.set('timeRange', JSON.stringify(timeRange));
      if (workspaceTab) url.searchParams.set('workspaceTab', workspaceTab);
      const res = await page.request.get(url.toString());
      if (!res.ok()) throw new Error('Harness panel response: ' + res.status());
      return res.json();
    });
    await page.addInitScript(() => {
      window.__ccuPostedMessages = [];
      window.__ccuSetStateCalls = 0;
      window.__ccuHarnessPendingHydrations = 0;
      window.__ccuHarnessHydrationError = null;
      let harnessHydrationSeq = 900000;
      const harnessHydrationRevisions = new Set();
      const pendingHydrations = new Set();
      let timeRange;
      let workspaceTab;
      let provider;
      let activeTab;
      const writeCookie = (name, value) => {
        document.cookie = name + '=' + encodeURIComponent(value) + '; path=/';
      };
      const syncNavigation = (tab, range, workspace) => {
        if (typeof tab === 'string' && /^[a-z]+$/.test(tab)) {
          activeTab = tab;
          if (provider !== 'compare') writeCookie('ccu_harness_tab', tab);
        }
        if (range) {
          timeRange = range;
          writeCookie('ccu_harness_time_range', JSON.stringify(range));
        }
        if (workspace) {
          workspaceTab = workspace;
          writeCookie('ccu_harness_workspace_tab', workspace);
        }
      };
      const viewKey = () => JSON.stringify([provider, timeRange, workspaceTab]);
      const hydrateHarnessTabIfNeeded = (targetTab, documentId, force = false) => {
        if (typeof targetTab !== 'string' || !/^[a-z]+$/.test(targetTab) || !provider) return;
        const compare = provider === 'compare';
        const el = document.getElementById(compare ? 'provider-panel' : targetTab);
        if (!el || (!force && el.getAttribute('data-panel-hydrated') !== 'false')) return;
        const sourceView = viewKey();
        const requestKey = JSON.stringify([sourceView, targetTab]);
        if (pendingHydrations.has(requestKey)) return;
        pendingHydrations.add(requestKey);
        window.__ccuHarnessPendingHydrations += 1;
        window.__ccuHarnessFetchPanel(window.location.search, provider, targetTab, timeRange, workspaceTab)
          .then((payload) => {
            if (sourceView !== viewKey()) return;
            if (payload?.panelId !== targetTab || typeof payload.html !== 'string') {
              throw new Error('Harness panel did not match the requested tab: ' + targetTab);
            }
            const rev = ++harnessHydrationSeq;
            harnessHydrationRevisions.add(rev);
            window.dispatchEvent(new MessageEvent('message', {
              data: {
                command: 'dashboardDataPatch',
                mode: compare ? 'compare-range' : 'active-panel',
                hydration: !compare,
                documentId,
                provider: payload.provider,
                tab: payload.tab,
                panelId: payload.panelId,
                revision: rev,
                html: payload.html,
                quotaBannerHtml: payload.quotaBannerHtml,
                claudeLast30HoursByDay: payload.claudeLast30HoursByDay || {},
                adviceSnapshotIds: {},
                invalidateOtherTabs: force && !compare,
                timeRange,
                workspaceTab,
              },
            }));
          })
          .catch((error) => {
            window.__ccuHarnessHydrationError = String(error);
          })
          .finally(() => {
            pendingHydrations.delete(requestKey);
            window.__ccuHarnessPendingHydrations -= 1;
          });
      };
      window.addEventListener('beforeunload', () => {
        try {
          const stored = localStorage.getItem('ccu.activeTab');
          if (provider !== 'compare') writeCookie('ccu_harness_tab', stored && /^[a-z]+$/.test(stored) ? stored : 'overview');
          writeCookie('ccu_harness_time_range', localStorage.getItem('ccu.timeRange') || '');
          const state = JSON.parse(localStorage.getItem('__ccu-vscode-state') || '{}');
          writeCookie('ccu_harness_workspace_tab', state.workspaceTab || '');
        } catch {}
      });
      window.acquireVsCodeApi = () => ({
        getState: () => {
          const raw = localStorage.getItem('__ccu-vscode-state');
          return raw ? JSON.parse(raw) : undefined;
        },
        setState: (value) => {
          window.__ccuSetStateCalls += 1;
          localStorage.setItem('__ccu-vscode-state', JSON.stringify(value));
        },
        postMessage: (value) => {
          if (
            value &&
            value.command === 'dashboardDataPatchAck' &&
            harnessHydrationRevisions.has(value.revision)
          ) {
            harnessHydrationRevisions.delete(value.revision);
            if (!value.ok) window.__ccuHarnessHydrationError = 'The client rejected a harness patch';
            return Promise.resolve(true);
          }
          window.__ccuPostedMessages.push(structuredClone(value));
          if (value?.command === 'localDataClientReady') {
            provider = value.provider;
            const bootstrap = JSON.parse(document.getElementById('ccu-bootstrap')?.textContent || '{}');
            const rangeChanged = value.timeRange && JSON.stringify(value.timeRange) !== JSON.stringify(bootstrap.globalTimeRange);
            const workspaceChanged = value.workspaceTab && value.workspaceTab !== bootstrap.workspaceTab;
            syncNavigation(value.activeTab, value.timeRange, value.workspaceTab);
            hydrateHarnessTabIfNeeded(value.activeTab, value.documentId,
              value.needsHydration === true || rangeChanged || workspaceChanged);
          } else if (value?.command === 'setProjectHistory') {
            writeCookie('ccu_harness_history', JSON.stringify(value.state));
            hydrateHarnessTabIfNeeded('workspaces', value.documentId, true);
          } else if (value?.command === 'openConversationDrawer' &&
              new URLSearchParams(window.location.search).get('fixture') === 'phase5-drilldown') {
            queueMicrotask(() => window.dispatchEvent(new MessageEvent('message', {
              data: { command: 'conversationDrawerData', documentId: value.documentId,
                requestId: value.requestId, turns: [
                  { role: 'user', kind: 'prompt', text: 'Fixture prompt: check the release' },
                  { role: 'assistant', kind: 'text', text: 'Fixture slow response', durationMs: 12000,
                    cacheBreak: ['read-drop'] },
                ] },
            })));
          } else if (value && value.command === 'providerChanged') {
            if (typeof value.tab === 'string' && /^[a-z]+$/.test(value.tab) && value.provider !== 'compare') {
              activeTab = value.tab;
              writeCookie('ccu_harness_tab', value.tab);
            }
            if (value.timeRange) writeCookie('ccu_harness_time_range', JSON.stringify(value.timeRange));
            if (value.workspaceTab) writeCookie('ccu_harness_workspace_tab', value.workspaceTab);
          } else if (value && [
            'tabChanged', 'hydrateTabPanel', 'setTimeRange', 'setWorkspaceTab',
          ].includes(value.command)) {
            if (value.command === 'tabChanged' &&
                document.getElementById('provider-panel')?.getAttribute('aria-labelledby') === 'provider-tab-compare') {
              return Promise.resolve(true);
            }
            const previousView = viewKey();
            syncNavigation(value.tab, value.timeRange, value.workspaceTab);
            hydrateHarnessTabIfNeeded(value.tab || activeTab, value.documentId, previousView !== viewKey());
          }
          return Promise.resolve(true);
        },
      });
    });
    // Existing specs read chart values and layout immediately after tab clicks.
    // Wait for the fixture response with runner time, including during a paused
    // browser clock. Keyboard and programmatic clicks can observe the transition.
    const originalLocator = page.locator.bind(page);
    page.locator = (selector, options) => {
      const loc = originalLocator(selector, options);
      if (typeof selector === 'string' && /#tab-|data-dashboard-tab|data-time-range|data-workspace-tab|applyTimeRange/.test(selector)) {
        const origClick = loc.click.bind(loc);
        loc.click = async (...args) => {
          const result = await origClick(...args);
          await expect.poll(() => page.evaluate(() => window.__ccuHarnessPendingHydrations), {
            intervals: [20, 50, 100],
          }).toBe(0);
          expect(await page.evaluate(() => window.__ccuHarnessHydrationError)).toBeNull();
          return result;
        };
      }
      return loc;
    };
    await page.clock.install({ time: new Date('2026-07-20T12:00:00.000Z') });
    await use(page);
  },
});

export { expect };

export async function selectTimeRange(page, range) {
  const button = page.locator(`[data-time-range="${range}"]`);
  await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
}

export async function openOverviewRange(page, range) {
  const overview = page.locator('#tab-overview');
  if (await overview.getAttribute('aria-selected') !== 'true') await overview.click();
  await expect(page.locator('#overview')).toBeVisible();
  if (await page.locator(`[data-time-range="${range}"]`).getAttribute('aria-pressed') !== 'true') {
    await selectTimeRange(page, range);
  }
}

export async function readProductionCss(page) {
  const { inlineCss, linkHrefs, pageUrl } = await page.evaluate(() => ({
    inlineCss: [...document.querySelectorAll('head style:not(#test-vscode-theme)')]
      .map((el) => el.textContent ?? ''),
    linkHrefs: [...document.querySelectorAll('head link[rel="stylesheet"]')]
      .map((el) => el.getAttribute('href'))
      .filter(Boolean),
    pageUrl: window.location.href,
  }));
  const linkedCss = await Promise.all(
    linkHrefs.map(async (href) => {
      const res = await page.request.get(new URL(href, pageUrl).toString());
      if (!res.ok()) throw new Error(`Failed to fetch stylesheet ${href}: ${res.status()}`);
      return res.text();
    }),
  );
  return [...linkedCss, ...inlineCss].join('\n');
}

export async function openCodex(
  page,
  { locale = 'en', theme = 'light', fixture = 'default', autoRefresh = false, weeklyValue = true, shareStudio = true, projectMatrix = true, codexOnly = false, nativeResources = false, width = 1280, height = 900 } = {},
) {
  await page.setViewportSize({ width, height });
  await page.goto(
    `${uiBaseUrl}/?provider=codex&locale=${encodeURIComponent(locale)}&theme=${theme}&fixture=${encodeURIComponent(fixture)}&autoRefresh=${autoRefresh}&weeklyValue=${weeklyValue}&shareStudio=${shareStudio}&projectMatrix=${projectMatrix}&codexOnly=${codexOnly}&nativeResources=${nativeResources}`,
    { waitUntil: 'load' },
  );
  await expect(page.locator('.tab-content.active')).toHaveAttribute('data-panel-hydrated', 'true');
  await expect(page.locator('#provider-tab-codex')).toHaveAttribute('aria-selected', 'true');
}

export async function openClaude(
  page,
  { locale = 'en', theme = 'light', fixture = 'default', autoRefresh = false, weeklyValue = true, shareStudio = true, projectMatrix = true, timeZone = 'Asia/Hong_Kong', claudeOnly = false, nativeResources = false, commandTemplate = '', commandAfterReset = false, width = 1280, height = 900 } = {},
) {
  await page.setViewportSize({ width, height });
  await page.goto(
    `${uiBaseUrl}/?provider=claude&locale=${encodeURIComponent(locale)}&theme=${theme}&fixture=${encodeURIComponent(fixture)}&autoRefresh=${autoRefresh}&weeklyValue=${weeklyValue}&shareStudio=${shareStudio}&projectMatrix=${projectMatrix}&timeZone=${encodeURIComponent(timeZone)}&claudeOnly=${claudeOnly}&nativeResources=${nativeResources}&commandTemplate=${encodeURIComponent(commandTemplate)}&commandAfterReset=${commandAfterReset}`,
    { waitUntil: 'load' },
  );
  await expect(page.locator('.tab-content.active')).toHaveAttribute('data-panel-hydrated', 'true');
}

export async function openCompare(
  page,
  { locale = 'en', theme = 'light', fixture = 'default', autoRefresh = false, weeklyValue = true, shareStudio = true, commandTemplate = '', commandAfterReset = false, width = 1280, height = 900 } = {},
) {
  await page.setViewportSize({ width, height });
  await page.goto(
    `${uiBaseUrl}/?provider=compare&locale=${encodeURIComponent(locale)}&theme=${theme}&fixture=${encodeURIComponent(fixture)}&autoRefresh=${autoRefresh}&weeklyValue=${weeklyValue}&shareStudio=${shareStudio}&commandTemplate=${encodeURIComponent(commandTemplate)}&commandAfterReset=${commandAfterReset}`,
    { waitUntil: 'load' },
  );
  await page.locator('#provider-panel').waitFor();
  await expect(page.locator('#provider-tab-compare')).toHaveAttribute('aria-selected', 'true');
}

export async function openAntigravity(
  page,
  { locale = 'en', theme = 'light', fixture = 'antigravity', autoRefresh = false, weeklyValue = true, shareStudio = true, projectMatrix = true, timeZone = 'Asia/Hong_Kong', width = 1280, height = 900 } = {},
) {
  await page.setViewportSize({ width, height });
  await page.goto(
    `${uiBaseUrl}/?provider=antigravity&locale=${encodeURIComponent(locale)}&theme=${theme}&fixture=${encodeURIComponent(fixture)}&autoRefresh=${autoRefresh}&weeklyValue=${weeklyValue}&shareStudio=${shareStudio}&projectMatrix=${projectMatrix}&timeZone=${encodeURIComponent(timeZone)}`,
    { waitUntil: 'load' },
  );
  await expect(page.locator('.tab-content.active')).toHaveAttribute('data-panel-hydrated', 'true');
  await expect(page.locator('#provider-tab-antigravity')).toHaveAttribute('aria-selected', 'true');
}
