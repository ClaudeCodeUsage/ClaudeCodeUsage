import AxeBuilder from '@axe-core/playwright';
import { test, expect } from './support/app.mjs';

const base = `http://127.0.0.1:${process.env.CCU_UI_TEST_PORT ?? 4173}`;
const quotaRequests = page => page.evaluate(() => window.__ccuPostedMessages.filter(
  message => /fetch|refresh/i.test(message.command)));
// Native details dispatches toggle asynchronously, outside the fixture clock.
const savedDetails = page => page.evaluate(() =>
  JSON.parse(localStorage.getItem('__ccu-vscode-state') || '{}').openDetails);

async function checkQuotaAccessibility(page) {
  const result = await new AxeBuilder({ page }).include('[data-claude-quota-card]')
    .withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  expect(result.violations).toEqual([]);
}

for (const [locale, theme, title] of [
  ['zh-CN', 'light', 'Claude 官方额度与燃烧预测'],
  ['de-DE', 'dark', 'Offizielles Claude-Kontingent & Verbrauchsprognose'],
]) {
  test(`${locale}: collapsed Claude quota preserves focus and position on update, state on reload`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 540 });
    const params = new URLSearchParams({ provider: 'claude', locale, theme, fixture: 'weekly-quota-pace',
      quotaPace: 'true', autoRefresh: 'false' });
    await page.goto(`${base}/?${params}`);
    const card = page.locator('#overview [data-claude-quota-card]');
    const summary = card.locator('summary');
    const refresh = card.locator('[data-refresh-claude-quota]');
    const weekly = card.locator('[data-claude-quota-layer="weekly_all"]');
    await expect(card).toBeVisible();
    await expect(card).not.toHaveAttribute('open');
    await expect(refresh).toBeHidden();
    await expect(summary).toHaveAccessibleName(title);
    expect(await card.evaluate(el => el.offsetHeight <= 28 && el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await checkQuotaAccessibility(page);

    await summary.press('Enter');
    await expect(refresh).toBeVisible();
    await expect.poll(() => savedDetails(page)).toContain('overview:claude:quota');
    await expect(card.locator('[data-claude-quota-layer="session"]')).toContainText('73%');
    await expect(weekly).toBeHidden();
    await expect(card.locator('[data-claude-quota-pace-note]')).toBeVisible();
    await summary.evaluate(el => el.scrollIntoView({ block: 'center' }));
    await page.clock.runFor(300);
    const top = await summary.evaluate(el => el.getBoundingClientRect().top);

    // Replace the entire overview with a production render lacking weekly pace evidence.
    params.set('quotaPaceState', 'null');
    params.set('tab', 'overview');
    const response = await page.request.get(`${base}/__harness_panel__?${params}`);
    expect(response.ok()).toBe(true);
    await page.evaluate(panel => dispatchEvent(new MessageEvent('message', { data: {
      ...panel, command: 'dashboardDataPatch', mode: 'active-panel', revision: 1,
      documentId: window.__ccuPostedMessages.find(m => m.command === 'localDataClientReady').documentId,
    } })), await response.json());
    await page.clock.runFor(300);
    await expect(weekly).toBeVisible();
    await expect(summary).toBeFocused();
    const updatedTop = await summary.evaluate(el => el.getBoundingClientRect().top);
    expect(Math.abs(updatedTop - top)).toBeLessThanOrEqual(1);
    expect(await card.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    await checkQuotaAccessibility(page);
    expect(await quotaRequests(page)).toEqual([]);

    await page.reload();
    await expect(card).toHaveAttribute('open');
    await expect(refresh).toBeVisible();
    expect(await quotaRequests(page)).toEqual([]);
    await refresh.click();
    expect(await quotaRequests(page)).toEqual([{ command: 'refreshClaudeQuota' }]);
    await summary.press('Space');
    await expect(refresh).toBeHidden();
    await expect.poll(() => savedDetails(page)).not.toContain('overview:claude:quota');
    await page.reload();
    await expect(summary).toBeVisible();
    await expect(card).not.toHaveAttribute('open');
  });
}
