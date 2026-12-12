import { test, expect } from '@playwright/test';

const baseUrl = `http://127.0.0.1:${process.env.CCU_UI_TEST_PORT ?? 4173}`;

test('standalone pricing demo shows current, retired, unknown and historically priced models', async ({ page }) => {
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));
  await page.goto(`${baseUrl}/?fixture=pricing-catalog&locale=tr&timeZone=Europe%2FIstanbul`);
  let activeTab = page.locator('.tab-content.active');
  const astra = activeTab.locator('.model-header').filter({ has: page.getByText('gpt-6.3-astra', { exact: true }) });
  // Four days of 75K fresh input, 316K cached input and 68K output per day.
  await expect(astra.locator('.model-cost')).toHaveText('$13.79');
  await expect(activeTab.getByText('gpt-6.2-sol', { exact: true })).toBeVisible();
  await expect(activeTab.getByText('codex-mini-latest', { exact: true })).toBeVisible();
  await expect(activeTab.getByText('unknown-model-fixture', { exact: true })).toBeVisible();

  await page.locator('#provider-tab-claude').click();
  await expect(page).toHaveURL(/provider=claude/);
  activeTab = page.locator('.tab-content.active');
  await expect(activeTab.locator('.model-name').filter({ hasText: /^kimi-k3[.]1-pro\s/ })).toBeVisible();
  await page.locator('#tab-sessions').click();
  for (const [day, price] of [['2026-10-06', '$2.00'], ['2026-10-07', '$1.00']]) {
    const row = activeTab.getByRole('row').filter({ hasText: `Sonnet cache: ${day}` });
    await expect(row.getByText(price, { exact: true })).toBeVisible();
  }

  await page.locator('#provider-tab-antigravity').click();
  await expect(page).toHaveURL(/provider=antigravity/);
  await page.locator('#tab-overview').click();
  await expect(activeTab.getByText('gemini-4-neon', { exact: true })).toBeVisible();
  await expect(activeTab.getByText('gemini-2.5-pro', { exact: true })).toBeVisible();
  expect(pageErrors).toEqual([]);
});
