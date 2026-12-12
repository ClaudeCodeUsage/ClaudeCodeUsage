import AxeBuilder from '@axe-core/playwright';
import { test, expect, openAntigravity, openClaude, openCodex, openCompare, openOverviewRange, selectTimeRange } from './support/app.mjs';

const fixture = 'navigation-three-provider';
const custom = { kind: 'custom', startDate: '2026-07-18', endDate: '2026-07-20' };

function preset(page, value) {
  return page.locator(`[data-time-range="${value}"]`);
}

async function waitForPanelUpdate(page, panel) {
  await expect(page.locator(`#${panel}`)).toHaveAttribute('data-panel-hydrated', 'true');
  await expect.poll(() => page.evaluate(() => window.__ccuHarnessPendingHydrations)).toBe(0);
  expect(await page.evaluate(() => window.__ccuHarnessHydrationError)).toBeNull();
}

test('provider and domain navigation use separate tablists, with Settings in the top bar', async ({ page }) => {
  await openClaude(page, { fixture });

  const top = page.locator('.dashboard-top-navigation');
  await expect(top.locator('[data-time-range]')).toHaveCount(0);
  const providers = top.getByRole('tab');
  await expect(providers).toHaveCount(4);
  expect(await providers.evaluateAll((tabs) => tabs.map((tab) => tab.dataset.providerTarget)))
    .toEqual(['claude', 'codex', 'antigravity', 'compare']);

  const domain = page.locator('.tabs[role="tablist"]');
  await expect(domain.getByRole('tab')).toHaveText(['Overview', 'Sessions', 'Workspaces', 'Insights', 'Achievements']);
  const overview = domain.getByRole('tab', { name: 'Overview' });
  const sessions = domain.getByRole('tab', { name: 'Sessions' });
  const achievements = domain.getByRole('tab', { name: 'Achievements' });

  await overview.focus();
  await overview.press('ArrowRight');
  await expect(sessions).toBeFocused();
  await expect(sessions).toHaveAttribute('tabindex', '0');
  await expect(sessions).toHaveAttribute('aria-selected', 'true');
  await expect(overview).toHaveAttribute('tabindex', '-1');
  await expect(page.locator('#overview')).toBeHidden();
  await expect(page.locator('#sessions')).toBeVisible();

  await sessions.press('End');
  await expect(preset(page, 'today')).toBeHidden();
  await expect(achievements).toBeFocused();
  await expect(achievements).toHaveAttribute('aria-selected', 'true');
  await achievements.press('Home');
  await expect(overview).toBeFocused();
  await overview.press('ArrowLeft');
  await expect(achievements).toBeFocused();
  await achievements.press('ArrowRight');
  await expect(overview).toBeFocused();

  await domain.getByRole('tab', { name: 'Workspaces' }).click();
  await waitForPanelUpdate(page, 'workspaces');
  const workspace = page.locator('#workspaces').getByRole('group', { name: 'Workspaces' });
  await expect(workspace.getByRole('button')).toHaveText(['Projects', 'Branches', 'Workflows']);
  for (const name of ['Branches', 'Workflows', 'Projects']) {
    const view = workspace.getByRole('button', { name });
    await view.focus();
    await view.press('Enter');
    await waitForPanelUpdate(page, 'workspaces');
    await expect(view).toHaveAttribute('aria-pressed', 'true');
    await expect(view).toBeFocused();
  }

  const settings = top.getByRole('button', { name: /Settings/ });
  await expect(domain.getByRole('tab', { name: /Settings/ })).toHaveCount(0);
  await settings.click();
  await waitForPanelUpdate(page, 'settings');
  await expect(settings).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#settings')).toBeVisible();
  await expect(preset(page, 'today')).toBeHidden();
  await expect(domain.getByRole('tab', { selected: true })).toHaveCount(0);
});

test('time filters sit between domain tabs and data and keep an in-progress edit on refresh', async ({ page }) => {
  await openClaude(page, { fixture, locale: 'zh-CN', width: 320 });
  const filters = page.locator('.tabs + #dashboard-time-range');
  await expect(filters).toBeVisible();
  const positions = await page.evaluate(() => {
    const box = selector => document.querySelector(selector).getBoundingClientRect();
    return {
      tabsBottom: box('.tabs').bottom,
      rangeTop: box('[data-time-range="today"]').top,
      customTop: box('[data-time-range="custom"]').top,
      rangeBottom: box('[data-time-range="custom"]').bottom,
      panelTop: box('.tab-content.active').top,
      providersBottom: box('.provider-tabs').bottom,
      settingsTop: box('#tab-settings').top,
    };
  });
  expect(positions.settingsTop).toBeLessThan(positions.providersBottom);
  expect(positions.rangeTop).toBeGreaterThanOrEqual(positions.tabsBottom);
  expect(positions.customTop).toBe(positions.rangeTop);
  expect(positions.panelTop).toBeGreaterThanOrEqual(positions.rangeBottom);

  await page.locator('#tab-overview').press('Tab');
  await expect(preset(page, 'today')).toBeFocused();
  const html = await page.locator('#provider-panel').innerHTML();
  await preset(page, 'custom').click();
  await page.locator('#custom-range-start').fill(custom.startDate);
  const end = page.locator('#custom-range-end');
  await end.fill(custom.endDate);
  await page.evaluate(html => dispatchEvent(new MessageEvent('message', { data: {
    command: 'dashboardDataPatch', provider: 'claude', tab: 'overview', revision: 1, html,
    documentId: window.__ccuPostedMessages.find(m => m.command === 'localDataClientReady').documentId,
    claudeLast30HoursByDay: {},
  } })), html);
  await page.clock.runFor(300);
  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.some(
    m => m.command === 'dashboardDataPatchAck' && m.revision === 1 && m.ok))).toBe(true);
  await expect(end).toBeFocused();
  await expect(end).toHaveValue(custom.endDate);
  await expect(page.locator('#custom-range-start')).toHaveValue(custom.startDate);
  await expect(preset(page, 'custom')).toHaveAttribute('aria-expanded', 'true');
  await page.locator('[data-action="applyTimeRange"]').click();
  await expect(preset(page, 'custom')).toBeFocused();
  const applied = page.locator('#applied-custom-range');
  await expect(applied).toBeVisible();
  await expect(applied).toHaveText(`${custom.startDate} – ${custom.endDate}`);
  await page.locator('#tab-settings').click();
  await expect(filters).toBeHidden();
  await page.locator('#tab-sessions').click();
  await expect(applied).toBeVisible();
  await page.reload();
  await expect(applied).toBeVisible();
  await expect(applied).toHaveText(`${custom.startDate} – ${custom.endDate}`);

  await page.locator('#provider-tab-compare').click();
  expect(await page.evaluate(() => window.__ccuPostedMessages.findLast(m => m.command === 'providerChanged')))
    .toMatchObject({ provider: 'compare', timeRange: custom });
  await openCompare(page, { fixture: 'three-provider', locale: 'zh-CN', width: 320 });
  await expect(page.locator('.dashboard-top-navigation [data-time-range]')).toHaveCount(0);
  await expect(applied).toBeVisible();
  await expect(applied).toHaveText(`${custom.startDate} – ${custom.endDate}`);
  await expect(page.locator('#compare-usage')).toHaveAttribute('data-compare-start-day', custom.startDate);
  await selectTimeRange(page, '7d');
  await expect(applied).toBeHidden();
});

for (const [provider, open, options] of [
  ['claude', openClaude, { fixture: 'session-timezone-boundaries', timeZone: 'Pacific/Honolulu' }],
  ['codex', openCodex, {}],
  ['antigravity', openAntigravity, {}],
]) {
  test(`${provider} Sessions has a single date filter and ignores legacy ranges`, async ({ page }) => {
    await open(page, options);
    await openOverviewRange(page, 'all');
    await page.locator('#tab-sessions').click();
    const rows = page.locator('#sessions tr.sort-row');
    const total = await rows.count();
    expect(total).toBeGreaterThan(0);
    await page.evaluate(() => localStorage.setItem('ccu.sessionRange', '7'));
    await page.reload();
    await waitForPanelUpdate(page, 'sessions');
    await expect(preset(page, 'all')).toHaveAttribute('aria-pressed', 'true');
    expect(await page.locator('#sessions [data-group="range"], #sessions [data-range]').count()).toBe(0);
    await expect(page.locator('#sessions tr.sort-row:visible')).toHaveCount(total);
    await selectTimeRange(page, '7d');
    await expect(page.locator('#sessions')).toBeVisible();
    await selectTimeRange(page, 'all');
    await expect(page.locator('#sessions tr.sort-row:visible')).toHaveCount(total);
  });
}

test('global presets apply to the active panel and custom dates persist after reload', async ({ page }) => {
  await openCodex(page, { fixture, locale: 'en' });
  const ranges = page.getByRole('group', { name: 'Time range' });
  await expect(ranges.getByRole('button')).toHaveText(['Today', '7d', '30d', 'All Time', 'Custom']);
  await expect(preset(page, 'today')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#overview [data-hourly-overview]')).toBeVisible();
  await openOverviewRange(page, '7d');
  await expect(page.locator('#overview [data-hourly-overview]')).toHaveCount(0);
  await openOverviewRange(page, '30d');
  await expect(page.locator('#overview [data-codex-last30-daily]')).toBeVisible();
  await openOverviewRange(page, 'all');
  await expect(page.locator('#overview #allTimeChart')).toBeVisible();

  await page.locator('#tab-sessions').click();
  await selectTimeRange(page, '30d');
  await expect(page.locator('#tab-sessions')).toHaveAttribute('aria-selected', 'true');
  await expect(page.locator('#sessions')).toBeVisible();
  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.findLast(
    (message) => message.command === 'setTimeRange',
  ))).toEqual(expect.objectContaining({ tab: 'sessions', timeRange: '30d' }));

  const form = page.locator('#custom-range-form');
  const start = form.getByLabel('Start date');
  const end = form.getByLabel('End date');
  const error = form.getByRole('alert');
  const apply = form.getByRole('button', { name: 'Apply' });
  const previousRequests = await page.evaluate(() => (
    window.__ccuPostedMessages.filter(({ command }) => command === 'setTimeRange').length
  ));
  await preset(page, 'custom').focus();
  await preset(page, 'custom').press('Enter');
  await expect(form).toBeVisible();
  await expect(preset(page, 'custom')).toHaveAttribute('aria-expanded', 'true');
  await start.press('Escape');
  await expect(form).toBeHidden();
  await expect(preset(page, 'custom')).toBeFocused();
  await preset(page, 'custom').press('Enter');
  await expect(form).toBeVisible();
  await start.clear();
  await apply.click();
  await expect(error).toHaveText(/Enter both dates/);
  await expect(start).toBeFocused();
  await expect(start).toHaveAttribute('aria-invalid', 'true');
  await expect(end).not.toHaveAttribute('aria-invalid', 'true');
  await expect(start).toHaveAttribute('aria-describedby', 'custom-range-error');
  await expect(end).toHaveAttribute('aria-describedby', 'custom-range-error');
  await start.fill('2026-07-21');
  await end.fill(custom.endDate);
  await apply.click();
  await expect(error).toHaveText(/start date must be on or before the end date/);
  expect(await page.evaluate(() => (
    window.__ccuPostedMessages.filter(({ command }) => command === 'setTimeRange').length
  ))).toBe(previousRequests);
  await expect(preset(page, '30d')).toHaveAttribute('aria-pressed', 'true');

  await start.fill(custom.startDate);
  await apply.click();
  await waitForPanelUpdate(page, 'sessions');
  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.findLast(
    (message) => message.command === 'setTimeRange',
  ))).toEqual(expect.objectContaining({ tab: 'sessions', timeRange: custom }));
  await expect(preset(page, 'custom')).toHaveAttribute('aria-pressed', 'true');
  await expect(preset(page, 'custom')).toHaveAttribute('title', `${custom.startDate} – ${custom.endDate}`);
  await expect(page.locator('#tab-sessions')).toHaveAttribute('aria-selected', 'true');

  await page.locator('#sessions [data-session-sort]').selectOption('tokens-high');
  await expect(preset(page, 'custom')).toHaveAttribute('aria-pressed', 'true');
  await page.reload();
  await expect(page.locator('#sessions [data-session-sort]')).toHaveValue('tokens-high');
  await expect(preset(page, 'custom')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#tab-sessions')).toHaveAttribute('aria-selected', 'true');
  await waitForPanelUpdate(page, 'sessions');
  await preset(page, 'custom').click();
  await expect(start).toHaveValue(custom.startDate);
  await expect(end).toHaveValue(custom.endDate);
});

test('legacy showTab and host openTab routes update the converged UI', async ({ page }) => {
  await openClaude(page, { fixture });
  for (const [alias, value] of [['month', '30d'], ['all', 'all'], ['today', 'today']]) {
    await page.evaluate((tab) => window.showTab(tab), alias);
    await waitForPanelUpdate(page, 'overview');
    await expect(page.locator('#tab-overview')).toHaveAttribute('aria-selected', 'true');
    await expect(preset(page, value)).toHaveAttribute('aria-pressed', 'true');
  }
  for (const alias of ['projects', 'branches', 'workflows']) {
    await page.evaluate((tab) => window.dispatchEvent(new MessageEvent('message', {
      data: { command: 'openTab', tab },
    })), alias);
    await waitForPanelUpdate(page, 'workspaces');
    await expect(page.locator('#tab-workspaces')).toHaveAttribute('aria-selected', 'true');
    await expect(page.locator(`[data-workspace-tab="${alias}"]`)).toHaveAttribute('aria-pressed', 'true');
  }
  await page.evaluate(() => window.showTab('content'));
  await waitForPanelUpdate(page, 'insights');
  await expect(page.locator('#tab-insights')).toHaveAttribute('aria-selected', 'true');
  await page.evaluate(() => window.dispatchEvent(new MessageEvent('message', {
    data: { command: 'openTab', tab: 'settings' },
  })));
  await waitForPanelUpdate(page, 'settings');
  await expect(page.locator('.dashboard-top-navigation #tab-settings')).toHaveAttribute('aria-pressed', 'true');
});

test('restoring a legacy Month tab does not treat its separate Sessions filter as the global range', async ({ page }) => {
  await openClaude(page, { fixture });
  await page.evaluate(() => {
    localStorage.removeItem('ccu.timeRange');
    localStorage.setItem('ccu.activeTab', 'month');
    localStorage.setItem('__ccu-vscode-state', JSON.stringify({
      provider: 'claude',
      activeTab: 'month',
      timeRange: '7d',
      sessionFilters: { range: '7' },
    }));
  });
  await page.reload();
  await waitForPanelUpdate(page, 'overview');
  await expect(page.locator('#tab-overview')).toHaveAttribute('aria-selected', 'true');
  await expect(preset(page, '30d')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#overview [data-claude-last30-daily]')).toBeVisible();
});

for (const width of [320, 360]) {
  test(`navigation and the Custom date form fit ${width}px and pass Axe`, async ({ page }) => {
    await openClaude(page, { fixture, theme: width === 320 ? 'dark' : 'light', locale: 'de-DE', width });
    await preset(page, 'custom').click();
    const form = page.locator('#custom-range-form');
    await expect(form.locator('input[type="date"]')).toHaveCount(2);
    await expect(form).toBeVisible();
    const layout = await page.evaluate(() => ({
      viewport: window.innerWidth,
      root: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      form: document.getElementById('custom-range-form').getBoundingClientRect().right,
    }));
    expect(layout.root).toBeLessThanOrEqual(layout.viewport);
    expect(layout.body).toBeLessThanOrEqual(layout.viewport);
    expect(layout.form).toBeLessThanOrEqual(layout.viewport);

    const { violations } = await new AxeBuilder({ page })
      .include('.dashboard-top-navigation')
      .include('#dashboard-time-range')
      .include('.tabs[role="tablist"]')
      .analyze();
    expect(violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual([]);
  });
}

test('secondary buttons have visible borders, top provider tabs omit orphaned bottom rule, and project drilldown icon stays inline', async ({ page }) => {
  await openClaude(page, { fixture, theme: 'dark', width: 1280 });
  const topStyles = await page.evaluate(() => {
    const btn = document.querySelector('.btn-secondary');
    const providerNav = document.querySelector('.dashboard-top-navigation .provider-tabs');
    return {
      btnBorderTopWidth: btn ? getComputedStyle(btn).borderTopWidth : '',
      providerBorderBottomWidth: providerNav ? getComputedStyle(providerNav).borderBottomWidth : '',
    };
  });
  expect(topStyles.btnBorderTopWidth).toBe('1px');
  expect(topStyles.providerBorderBottomWidth).toBe('0px');

  await openCodex(page, { fixture, theme: 'dark', width: 1280 });
  await page.locator('#tab-workspaces').click();
  await waitForPanelUpdate(page, 'workspaces');
  const projectWrap = await page.locator('#workspaces .project-cell .project-name').first()
    .evaluate((el) => getComputedStyle(el).flexWrap);
  expect(projectWrap).toBe('nowrap');
});

test('custom dates start from the active period in the selected timezone and Cancel discards edits', async ({ page }) => {
  await openClaude(page, { fixture, locale: 'zh-CN', width: 320, theme: 'dark', timeZone: 'Pacific/Kiritimati' });
  const start = page.locator('#custom-range-start');
  const end = page.locator('#custom-range-end');
  const customButton = preset(page, 'custom');
  const requests = () => page.evaluate(() => window.__ccuPostedMessages.filter(m => m.command === 'setTimeRange').length);
  for (const [key, from] of [['today', '2026-07-21'], ['7d', '2026-07-15'], ['30d', '2026-06-22'], ['all', '']]) {
    await selectTimeRange(page, key);
    const count = await requests();
    await customButton.click();
    await expect(start).toHaveValue(from);
    await expect(end).toHaveValue('2026-07-21');
    await start.fill('2026-07-03');
    await page.getByRole('button', { name: '取消', exact: true }).click();
    await expect(customButton).toBeFocused();
    await expect(preset(page, key)).toHaveAttribute('aria-pressed', 'true');
    await customButton.press('Enter');
    await expect(start).toHaveValue(from);
    await end.press('Escape');
    await expect(customButton).toBeFocused();
    expect(await requests()).toBe(count);
  }
  await page.reload();
  await expect(preset(page, 'all')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#custom-range-form')).toBeHidden();
});
