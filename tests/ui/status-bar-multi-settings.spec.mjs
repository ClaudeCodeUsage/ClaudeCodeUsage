import { test, expect, openClaude, openCodex, openAntigravity } from './support/app.mjs';

for (const [name, open] of [['Claude', openClaude], ['Codex', openCodex], ['Antigravity', openAntigravity]]) {
  test(`${name} settings choose the status bar combination independently of quota tracking`, async ({ page }) => {
    await open(page, { locale: 'zh-CN', width: 360 });
    await page.locator('#tab-settings').click();
    const provider = page.locator('#set_statusBarProvider');
    const metric = page.locator('#set_statusBarMultiMetric');
    const quota = page.locator('#set_usageLimitTracking');
    await expect(provider).toHaveValue('auto');
    await expect(metric).toHaveValue('weekly');
    await expect(metric.locator('option')).toHaveText(['每周额度已用比例', '5 小时额度已用比例', '各自的用量指标']);
    await expect(quota).toBeChecked();
    await page.locator('[data-setting-row-key="usageLimitTracking"] .set-switch').click();
    await provider.selectOption({ label: 'Claude + Codex + Antigravity' });
    await metric.selectOption('fiveHour');
    await expect(quota).not.toBeChecked();
    await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.filter(m => m.command === 'updateSetting'))).toEqual([
      { command: 'updateSetting', key: 'usageLimitTracking', value: false },
      { command: 'updateSetting', key: 'statusBarProvider', value: 'claude+codex+antigravity' },
      { command: 'updateSetting', key: 'statusBarMultiMetric', value: 'fiveHour' },
    ]);
    for (const control of [provider, metric]) {
      const { x, width } = await control.boundingBox();
      expect(x + width).toBeLessThanOrEqual(360);
    }
  });
}
