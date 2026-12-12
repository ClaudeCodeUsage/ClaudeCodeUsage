import { test, expect, openClaude, openCodex, openAntigravity, openOverviewRange } from './support/app.mjs';

for (const [open, locale, width, theme, daily, sessions, csv, json] of [
  [openClaude, 'zh-CN', 320, 'dark', '按日导出', '导出所选日期内的全部会话', '导出 CSV', '导出 JSON'],
  [openCodex, 'en', 1280, 'light', 'Export by day', 'Export all sessions in range', 'Export CSV', 'Export JSON'],
  [openAntigravity, 'de-DE', 320, 'light', 'Nach Tag exportieren', 'Alle Sitzungen im Zeitraum exportieren', 'CSV exportieren', 'JSON exportieren'],
]) {
  test(`${locale} export controls explain the report scope independently of the visible rows`, async ({ page }) => {
    const source = open === openClaude ? { fixture: 'session-timezone-boundaries', timeZone: 'Pacific/Honolulu' } : {};
    await open(page, { locale, width, theme, ...source });
    await openOverviewRange(page, 'all');

    async function check(panel, dataset, scope) {
      const group = page.locator(panel).getByRole('group', { name: scope, exact: true });
      await expect(group.getByText(scope, { exact: true })).toBeVisible();
      const buttons = [group.getByRole('button', { name: csv, exact: true }), group.getByRole('button', { name: json, exact: true })];
      for (const button of buttons) await expect(button).toBeVisible();
      const [left, right] = await Promise.all(buttons.map(button => button.boundingBox()));
      expect(left.y).toBe(right.y);
      expect(left.x).toBeGreaterThanOrEqual(0);
      expect(right.x + right.width).toBeLessThanOrEqual(width);
      await buttons[0].click();
      expect(await page.evaluate(() => window.__ccuPostedMessages.findLast(m => m.command === 'exportUsageData')))
        .toEqual({ command: 'exportUsageData', dataset, format: 'csv' });
    }

    await check('#overview', 'daily', daily);
    await page.locator('#tab-sessions').click();
    await expect(page.locator('#sessions tr.sort-row:visible').first()).toBeVisible();
    await page.locator('#sessions [data-session-search]').fill('no matching session');
    await expect(page.locator('#sessions tr.sort-row:visible')).toHaveCount(0);
    await check('#sessions', 'sessions', sessions);
  });
}
