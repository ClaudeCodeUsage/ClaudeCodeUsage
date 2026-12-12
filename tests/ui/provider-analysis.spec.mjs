import { test, expect, openCodex, openAntigravity, selectTimeRange } from './support/app.mjs';

for (const [provider, open, fixture, metrics, breakdown, topModel] of [
  ['codex', openCodex, 'usage-diagnostics-on', ['11,500', '50%', '2'], ['2,000', '2,000', '7,500'], 'synthetic-model-B'],
  ['antigravity', openAntigravity, 'antigravity', ['54,000', '41%', '2'], ['30,000', '21,000', '3,000'], 'gemini-2.5-pro'],
]) {
  for (const [width, theme] of [[320, 'dark'], [960, 'light']]) {
    test(`${provider} analysis uses the current range and Claude layout at ${width}px`, async ({page}, info) => {
      await open(page, { fixture, width, theme, locale: 'zh-CN' });
      await selectTimeRange(page, '30d');
      await page.locator('#tab-insights').click();
      const panel = page.locator(`[data-analysis-summary="${provider}"]`);
      const numbers = panel.locator('.analysis-summary-metric strong');
      await expect(numbers).toHaveText(metrics);
      await expect(panel.locator(':scope > .cbar-list .cbar-val')).toHaveText(breakdown);
      const models = panel.locator(`details[data-persist="analysis:${provider}:models"]`);
      await expect(models).not.toHaveAttribute('open');
      await models.locator('summary').press('Enter');
      await expect(models.locator('.cbar-label').first()).toHaveText(topModel);
      const behavior = panel.locator(`details[data-persist="analysis:${provider}:behavior"]`);
      await behavior.locator('summary').click();
      await expect(behavior).toContainText(provider === 'codex' ? '推理强度' : '检查点');
      expect(await panel.evaluate(root => document.documentElement.scrollWidth <= innerWidth + 1 &&
        [...root.querySelectorAll('.cbar-row')].every(row => row.scrollWidth <= row.clientWidth + 1))).toBe(true);
      await panel.screenshot({ path: info.outputPath('analysis.png') });
      await page.reload();
      await expect(models).toHaveAttribute('open');
      await selectTimeRange(page, 'today');
      if (provider === 'codex') {
        await expect(panel.locator('.cbar-row, details')).toHaveCount(0);
        await expect(panel).toContainText('暂无');
      } else {
        await expect(numbers).toHaveText(['38,200', '44%', '2']);
        await expect(panel.locator(':scope > .cbar-list .cbar-val')).toHaveText(['20,000', '16,000', '2,200']);
        await expect(models).toHaveAttribute('open');
        await expect(behavior).toHaveAttribute('open');
        await expect(behavior).toContainText('5');
        await expect(panel.locator('[data-action-arg="sessions"]')).toBeVisible();
        await panel.locator('[data-action-arg="sessions"]').click();
        await expect(page.locator('#tab-sessions')).toHaveAttribute('aria-selected', 'true');
      }
    });
  }
}
