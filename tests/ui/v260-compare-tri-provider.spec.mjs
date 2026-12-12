import AxeBuilder from '@axe-core/playwright';
import { test, expect, openCompare, selectTimeRange } from './support/app.mjs';

const providerNames = ['Claude', 'Codex', 'Antigravity (Beta)'];
const providerIds = ['claude', 'codex', 'antigravity'];
const headings = (page) => page.locator('[data-compare-metrics] thead [data-compare-provider] .compare-provider-name');
const metricCells = (page, metric) =>
  page.locator(`[data-compare-metrics] [data-compare-metric="${metric}"] td[data-compare-provider]`);

async function assertSharedDates(page, start, end) {
  const section = page.locator('#compare-usage');
  await expect(section).toHaveAttribute('data-compare-start-day', start);
  await expect(section).toHaveAttribute('data-compare-end-day', end);
  await expect(headings(page)).toHaveText(providerNames);
  await expect(page.locator('[data-compare-trends] [data-compare-provider]')).toHaveCount(3);
  await expect(page.locator('[data-compare-models] [data-compare-provider]')).toHaveCount(3);
}

test('Compare synchronizes date ranges and preserves the Sharing Workspace preview', async ({ page }) => {
  await openCompare(page, { fixture: 'three-provider' });
  await selectTimeRange(page, 'today');
  await assertSharedDates(page, '2026-07-20', '2026-07-20');
  const cacheWrites = metricCells(page, 'cache-write');
  await expect(cacheWrites).toHaveText([/^\d[\d,.]*[kMB]?$/, '—', '—']);
  await expect(page.locator('[data-compare-metrics] thead [data-compare-total]')).toHaveText('Total');
  await expect(page.locator('[data-compare-metrics] [data-compare-metric="cache-hit-rate"] td')).toHaveCount(4);
  await expect(page.locator('[data-compare-metrics] [data-compare-metric="avg-cost-per-session"] td')).toHaveCount(4);
  await expect(page.locator('#compare-usage [data-action="exportUsageData"]')).toHaveCount(2);
  await expect(page.locator('[data-compare-models] [data-session-drilldown="model"][data-drilldown-provider="codex"]').first()).toBeVisible();
  const usageCosts = metricCells(page, 'estimated-cost');
  await expect(usageCosts).toHaveCount(3);
  for (const id of providerIds) {
    await expect(page.locator(`[data-compare-metrics] [data-compare-metric="estimated-cost"] [data-compare-provider="${id}"]`))
      .toHaveText(/\$[\d,.]+/);
  }
  const spendAtStart = await usageCosts.allTextContents();
  await expect(page.locator('[data-compare-cost-note]')).toHaveCount(0);
  const allowances = page.locator('#provider-panel > .daily-breakdown > .section-header > h3')
    .filter({ hasText: 'Weekly subscription allowance' });
  await expect(allowances).toHaveText(providerNames.map(
    name => `Weekly subscription allowance · API-equivalent estimate · ${name}`,
  ));
  await expect(page.locator('#compare-usage .weekly-value-details')).toHaveCount(0);

  await expect(page.locator('.sharing-workspace')).toBeVisible();
  await page.locator('#combinedHeatmapTitle').fill('Custom comparison export title');
  await page.locator('.sharing-workspace').evaluate(element => element.dataset.compareTestNode = 'original');

  await selectTimeRange(page, '7d');
  await assertSharedDates(page, '2026-07-14', '2026-07-20');
  expect(await usageCosts.allTextContents()).not.toEqual(spendAtStart);
  await selectTimeRange(page, '30d');
  await assertSharedDates(page, '2026-06-21', '2026-07-20');

  await page.locator('[data-time-range="custom"]').click();
  await page.locator('#custom-range-start').fill('2026-07-19');
  await page.locator('#custom-range-end').fill('2026-07-19');
  await page.locator('[data-action="applyTimeRange"]').click();
  await assertSharedDates(page, '2026-07-19', '2026-07-19');
  await expect(cacheWrites).toHaveText([/^\d[\d,.]*[kMB]?$/, '—', '—']);
  await expect(page.locator('.sharing-workspace')).toHaveAttribute('data-compare-test-node', 'original');
  await expect(page.locator('#combinedHeatmapTitle')).toHaveValue('Custom comparison export title');
  await expect(page.locator('#combinedHeatmapRange')).toHaveValue('year');
});

for (const width of [320, 360]) {
  test(`tri-provider Compare fits ${width}px with a keyboard-scrollable metrics table`, async ({ page }) => {
    await openCompare(page, { fixture: 'three-provider', width, theme: 'dark' });
    await expect(page.locator('#compare-usage')).toBeVisible();
    await expect(headings(page)).toHaveText(providerNames);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);

    const table = page.getByRole('region', { name: 'Metrics', exact: true });
    await table.focus();
    await expect(table).toBeFocused();
    expect(await table.evaluate(element => element.scrollWidth > element.clientWidth)).toBe(true);
    await expect(page.locator('.sharing-workspace')).toBeVisible();

    const modelWidths = await page.locator('.compare-models li > span').evaluateAll(
      labels => labels.map(label => label.getBoundingClientRect().width));
    expect(Math.min(...modelWidths)).toBeGreaterThan(90);
    const aligns = await table.evaluate(element => ['th[data-compare-provider]', 'td[data-compare-provider]']
      .map(selector => getComputedStyle(element.querySelector(selector)).textAlign));
    expect(aligns[0]).toBe(aligns[1]);
    const result = await new AxeBuilder({ page }).include('#compare-usage').analyze();
    expect(result.violations.filter(({ impact }) => impact === 'serious' || impact === 'critical')).toEqual([]);
  });
}

test('Compare renders filled trend bars and tri-provider sharing select label and persistence', async ({ page }) => {
  await openCompare(page, { fixture: 'three-provider', width: 1280, theme: 'dark' });
  const providerSelect = page.locator('#combinedHeatmapProvider');
  await expect(providerSelect.locator('option[value="all"]')).toHaveText('Claude + Codex + Antigravity');
  await expect(page.locator('.compare-trend-row .compare-trend-bar').first()).toBeVisible();
  await providerSelect.selectOption('antigravity');
  await expect(providerSelect).toHaveValue('antigravity');
  await page.reload();
  await expect(page.locator('#combinedHeatmapProvider')).toHaveValue('antigravity');
});

test('desktop sharing fields fit the full localized tri-provider text', async ({ page }) => {
  await openCompare(page, { fixture: 'three-provider', locale: 'zh-CN', width: 1280 });
  await expect(page.locator('#combinedHeatmapProvider')).toHaveValue('all');
  await expect(page.locator('#combinedHeatmapTitle')).toHaveValue('Claude + Codex + Antigravity 本地活动');
  for (const selector of ['#combinedHeatmapProvider', '#combinedHeatmapTitle']) {
    const availableSpace = await page.locator(selector).evaluate(element => {
      const style = getComputedStyle(element);
      const context = document.createElement('canvas').getContext('2d');
      context.font = style.font;
      const text = element.selectedOptions?.[0].textContent ?? element.value;
      const arrowSpace = element instanceof HTMLSelectElement ? 20 : 0;
      return element.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight) -
        arrowSpace - context.measureText(text).width;
    });
    expect(availableSpace, selector).toBeGreaterThanOrEqual(0);
  }
});

test('Chinese Weekly Value range captions fit within two aligned lines', async ({ page }) => {
  await openCompare(page, { fixture: 'three-provider', locale: 'zh-CN', width: 1280 });
  const caption = page.locator('#provider-panel .daily-breakdown')
    .filter({ has: page.locator('.weekly-value-details') })
    .locator('.hc-xlabel').filter({ hasText: /月\d+日.*月\d+日/ }).first();
  await expect(caption).toBeVisible();
  const layout = await caption.evaluate(element => {
    const range = document.createRange();
    const textNodes = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    const lines = new Set();
    for (let node = textNodes.nextNode(); node; node = textNodes.nextNode()) {
      if (!node.textContent.trim()) continue;
      range.selectNodeContents(node);
      for (const rect of range.getClientRects()) lines.add(rect.top);
    }
    return {
      lines: lines.size,
      width: element.clientWidth,
      scrollWidth: element.scrollWidth,
      barWidth: element.closest('.composition-chart').querySelector('.hc-col').clientWidth,
    };
  });
  expect(layout.lines).toBeLessThanOrEqual(2);
  expect(layout.scrollWidth).toBe(layout.width);
  expect(layout.width).toBe(layout.barWidth);
});

test('comparison opens on the metrics and reaches sharing without hunting through panels', async ({ page }) => {
  await openCompare(page, { fixture: 'three-provider', locale: 'zh-CN', width: 980 });
  const section = page.locator('#compare-usage');
  await expect(section).toBeInViewport();
  await expect(section.locator('[data-compare-metrics]')).toBeInViewport();
  await expect(section.locator('.summary-item')).toHaveCount(0);
  await expect(page.locator('#provider-panel')).not.toContainText(/用于粗略理解|不代表生产力|不是官方余额|明确导出/);
  await expect(page.locator('#provider-panel > .daily-breakdown > .table-hint')).toHaveCount(0);
  const jump = section.locator('[data-action="focusSharingTemplate"]');
  await jump.press('Enter');
  await expect(page.locator('#sharingTemplate')).toBeFocused();
  await expect(page.locator('#sharingTemplate')).toBeInViewport();
  await page.locator('#combinedHeatmapMetric').selectOption('apiEquivalent');
  await expect(page.locator('#combinedHeatmapAmountDisclosure')).toBeVisible();
  await expect(page.locator('#combinedHeatmapPrivacyIncludes')).toBeHidden();
  await page.locator('#combinedHeatmapMetric').selectOption('tokens');
  await expect(page.locator('#combinedHeatmapPrivacyIncludes')).toBeVisible();
  await page.locator('#combinedHeatmapTitle').fill('测试项目');
  await page.locator('[data-action="focusComparison"]').press('Enter');
  await expect(jump).toBeFocused();
  await expect(section.locator('[data-compare-metrics]')).toBeInViewport();
  await selectTimeRange(page, '7d');
  await expect(page.locator('#combinedHeatmapTitle')).toHaveValue('测试项目');
  await jump.click();
  await expect(page.locator('#sharingTemplate')).toBeFocused();
});

test('an explicit share command opens the requested preview in the viewport', async ({ page }) => {
  await openCompare(page, { fixture: 'combined-heatmap', commandTemplate: 'claudeHeatmap', width: 320, height: 720 });
  await page.clock.runFor(300);
  await expect(page.locator('#sharingTemplate')).toHaveValue('claudeHeatmap');
  await expect(page.locator('#claudeHeatmapPreview')).toBeInViewport();
  await expect(page.locator('.combined-activity-disclaimer')).toHaveCount(0);
});
