import { test as base, expect } from '@playwright/test';

const uiBaseUrl = `http://127.0.0.1:${process.env.CCU_UI_TEST_PORT ?? 4173}`;

export const test = base.extend({
  page: async ({ page }, use) => {
    await page.addInitScript(() => {
      window.__ccuPostedMessages = [];
      window.__ccuSetStateCalls = 0;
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
          window.__ccuPostedMessages.push(structuredClone(value));
          return Promise.resolve(true);
        },
      });
    });
    await page.clock.install({ time: new Date('2026-07-20T12:00:00.000Z') });
    await use(page);
  },
});

export { expect };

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
  { locale = 'en', theme = 'light', fixture = 'default', autoRefresh = false, weeklyValue = true, shareStudio = true, projectMatrix = true, codexOnly = false, width = 1280, height = 900 } = {},
) {
  await page.setViewportSize({ width, height });
  await page.goto(
    `${uiBaseUrl}/?provider=codex&locale=${encodeURIComponent(locale)}&theme=${theme}&fixture=${encodeURIComponent(fixture)}&autoRefresh=${autoRefresh}&weeklyValue=${weeklyValue}&shareStudio=${shareStudio}&projectMatrix=${projectMatrix}&codexOnly=${codexOnly}`,
    { waitUntil: 'load' },
  );
  await page.locator('.tab-content.active').waitFor();
  await expect(page.locator('#provider-tab-codex')).toHaveAttribute('aria-selected', 'true');
}

export async function openClaude(
  page,
  { locale = 'en', theme = 'light', fixture = 'default', autoRefresh = false, weeklyValue = true, shareStudio = true, projectMatrix = true, timeZone = 'Asia/Hong_Kong', claudeOnly = false, commandTemplate = '', commandAfterReset = false, width = 1280, height = 900 } = {},
) {
  await page.setViewportSize({ width, height });
  await page.goto(
    `${uiBaseUrl}/?provider=claude&locale=${encodeURIComponent(locale)}&theme=${theme}&fixture=${encodeURIComponent(fixture)}&autoRefresh=${autoRefresh}&weeklyValue=${weeklyValue}&shareStudio=${shareStudio}&projectMatrix=${projectMatrix}&timeZone=${encodeURIComponent(timeZone)}&claudeOnly=${claudeOnly}&commandTemplate=${encodeURIComponent(commandTemplate)}&commandAfterReset=${commandAfterReset}`,
    { waitUntil: 'load' },
  );
  await page.locator('.tab-content.active').waitFor();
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
  await page.locator('.tab-content.active').waitFor();
  await expect(page.locator('#provider-tab-antigravity')).toHaveAttribute('aria-selected', 'true');
}
