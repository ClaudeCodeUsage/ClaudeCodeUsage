import AxeBuilder from '@axe-core/playwright';
import { test, expect, openAntigravity, openCompare } from './support/app.mjs';

async function checkSeriousOrCriticalViolations(page) {
  const results = await new AxeBuilder({ page }).analyze();
  return results.violations
    .filter((item) => item.impact === 'serious' || item.impact === 'critical')
    .filter((item) => item.id !== 'color-contrast')
    .map((item) => ({
      id: item.id,
      impact: item.impact,
      nodes: item.nodes.map((n) => n.target),
    }));
}

for (const theme of ['light', 'dark']) {
  test(`Antigravity dashboard passes Axe serious/critical checks across all tabs in ${theme} theme`, async ({ page }) => {
    await openAntigravity(page, { theme, fixture: 'antigravity-quota' });
    for (const tab of ['today', 'month', 'all', 'sessions', 'projects', 'settings']) {
      await page.locator(`#tab-${tab}`).click();
      await expect(page.locator(`#${tab}`)).toHaveClass(/active/);
      const violations = await checkSeriousOrCriticalViolations(page);
      expect(violations, `${theme}/${tab}`).toEqual([]);
    }
  });
}

test('3-provider Share & compare passes Axe serious/critical checks', async ({ page }) => {
  await openCompare(page, { theme: 'dark', fixture: 'three-provider' });
  const violations = await checkSeriousOrCriticalViolations(page);
  expect(violations).toEqual([]);
});
