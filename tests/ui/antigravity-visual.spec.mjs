import { test, expect, openClaude, openAntigravity, openOverviewRange } from './support/app.mjs';

async function collectThemeStyleSignature(page, tabSelector) {
  if (tabSelector) {
    await page.locator(tabSelector).click();
  }
  return page.evaluate(() => {
    const body = getComputedStyle(document.body);
    const activeProvider = document.querySelector('.provider-tab.active');
    const activeTab = document.querySelector('.tab.active');
    const card = document.querySelector('.summary-item');
    return {
      overflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      bodyBg: body.backgroundColor,
      bodyColor: body.color,
      fontFamily: body.fontFamily,
      providerTabBg: activeProvider ? getComputedStyle(activeProvider).backgroundColor : '',
      tabColor: activeTab ? getComputedStyle(activeTab).color : '',
      cardBg: card ? getComputedStyle(card).backgroundColor : '',
      cardBorderRadius: card ? getComputedStyle(card).borderRadius : '',
    };
  });
}

for (const theme of ['light', 'dark']) {
  test(`Antigravity visual styling matches Claude tokens and avoids overflow in ${theme} theme`, async ({ page }) => {
    await openClaude(page, { theme, fixture: 'default' });
    await openOverviewRange(page, 'today');
    const claudeToday = await collectThemeStyleSignature(page);

    await openAntigravity(page, { theme, fixture: 'antigravity-quota' });
    await openOverviewRange(page, 'today');
    const agToday = await collectThemeStyleSignature(page);

    expect(agToday.overflowX).toBeLessThanOrEqual(1);
    expect(agToday.bodyBg).toBe(claudeToday.bodyBg);
    expect(agToday.bodyColor).toBe(claudeToday.bodyColor);
    expect(agToday.fontFamily).toBe(claudeToday.fontFamily);
    expect(agToday.providerTabBg).toBe(claudeToday.providerTabBg);
    expect(agToday.cardBg).toBe(claudeToday.cardBg);
    expect(agToday.cardBorderRadius).toBe(claudeToday.cardBorderRadius);

    for (const tab of ['[data-time-range="30d"]', '[data-time-range="all"]', '#tab-sessions', '#tab-workspaces', '#tab-settings']) {
      const sig = await collectThemeStyleSignature(page, tab);
      expect(sig.overflowX).toBeLessThanOrEqual(1);
    }
  });
}

test('Light and dark themes produce distinct rendered colors for Antigravity', async ({ page }) => {
  await openAntigravity(page, { theme: 'light' });
  await openOverviewRange(page, 'today');
  const lightSig = await collectThemeStyleSignature(page);
  await openAntigravity(page, { theme: 'dark' });
  await openOverviewRange(page, 'today');
  const darkSig = await collectThemeStyleSignature(page);
  expect(darkSig.bodyBg).not.toBe(lightSig.bodyBg);
  expect(darkSig.bodyColor).not.toBe(lightSig.bodyColor);
});
