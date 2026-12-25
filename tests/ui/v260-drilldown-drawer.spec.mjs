import AxeBuilder from '@axe-core/playwright';
import { test, expect, openClaude, openCompare, openCodex, openAntigravity, selectTimeRange, openOverviewRange } from './support/app.mjs';

const fixture = 'phase5-drilldown';
const pills = (page) => page.locator('[data-session-pills]');
const sortedRows = (page) => page.locator('#sessions #sessionList tr.sort-row:visible');
const count = (page) => page.locator('[data-session-result-count]');

test('heatmap, model, project and branch drilldowns compose as opaque filters', async ({ page }) => {
  await openCompare(page, { fixture });
  await selectTimeRange(page, 'all');
  const day = page.locator('#combinedHeatmapPreview rect[data-drilldown-key="2026-07-20"]').first();
  await expect(day.locator('title')).toContainText('2026-07-20');
  await day.click();
  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.find(
    (message) => message.command === 'providerChanged' && message.tab === 'sessions',
  ))).toMatchObject({ provider: 'claude', timeRange: 'all' });

  await openClaude(page, { fixture });
  await expect(pills(page)).toContainText('Date: 2026-07-20');
  await expect(count(page)).toHaveText('2 of 3 sessions');

  await openOverviewRange(page, 'all');
  await page.locator('#overview [data-session-drilldown="model"][data-drilldown-label="claude-sonnet-4-5-20250929"]').first().click();
  await expect(pills(page)).toContainText('Model: claude-sonnet-4-5-20250929');

  await page.locator('#tab-workspaces').click();
  await page.locator('#workspaces [data-session-drilldown="project"][data-drilldown-label="Atlas"]').click();
  await expect(pills(page)).toContainText('Project: Atlas');

  await page.locator('#tab-workspaces').click();
  await page.locator('[data-workspace-tab="branches"]').click();
  await page.locator('#workspaces [data-session-drilldown="branch"][data-drilldown-label="release/v2"]').click();
  await expect(pills(page)).toContainText('Branch: release/v2');
  await expect(sortedRows(page)).toHaveCount(1);
  await expect(sortedRows(page).first()).toContainText('Atlas release review');
  await expect(pills(page).locator('button')).toHaveCount(4);

  const state = await page.evaluate(() => JSON.parse(localStorage.getItem('__ccu-vscode-state')));
  expect(state.sessionDrilldown.claude).toEqual({
    date: '2026-07-20', model: expect.stringMatching(/^m-[a-f0-9]{24}$/),
    project: expect.stringMatching(/^p-[a-f0-9]{24}$/), branch: expect.stringMatching(/^b-[a-f0-9]{24}$/),
  });
  expect(JSON.stringify(state)).not.toContain('/fixture/Atlas');
  await pills(page).getByRole('button', { name: 'Remove Branch: release/v2' }).click();
  await expect(pills(page).locator('button')).toHaveCount(3);
  await page.locator('[data-session-clear]').click();
  await expect(pills(page).locator('button')).toHaveCount(0);
  await expect(count(page)).toHaveText('3 of 3 sessions');
});

test('Sessions searches metadata and sorts grouped rows without leaving the dashboard', async ({ page }) => {
  await openClaude(page, { fixture });
  await openOverviewRange(page, 'all');
  await page.evaluate(() => {
    const parse = JSON.parse;
    window.sessionMetaParses = 0;
    JSON.parse = function (text, ...args) {
      const value = parse(text, ...args);
      if (value?.dateKeys && value?.searchText !== undefined) window.sessionMetaParses++;
      return value;
    };
  });
  await page.locator('#tab-sessions').click();
  await expect(count(page)).toHaveText('3 of 3 sessions');
  expect(await page.evaluate(() => window.sessionMetaParses)).toBe(0);
  const path = page.locator('#sessionList .project-path[title="/fixture/Atlas"]').first();
  await expect(path.locator('.project-path-text')).toHaveCSS('word-break', 'normal');
  await expect(path.locator('..')).toHaveCSS('min-width', '140px');
  await page.keyboard.press('Tab');
  await path.locator('.copy-path').focus();
  await expect(path.locator('.copy-path')).toBeFocused();
  await expect(path.locator('.copy-path')).toHaveCSS('opacity', '1');
  await expect(page.locator('.session-subagents-filter')).toHaveText('Has subagents (1)');
  await expect(page.locator('button[data-signal="subagent"]')).toHaveCount(0);
  await page.locator('[data-session-search]').fill('atlas release');
  await expect(count(page)).toHaveText('1 of 3 sessions');
  await expect(sortedRows(page).first()).toContainText('Atlas release review');
  await page.locator('[data-session-search]').fill('');
  await expect(count(page)).toHaveText('3 of 3 sessions');
  expect(await page.evaluate(() => window.sessionMetaParses)).toBe(3);
  for (const [sort, first] of [
    ['cost-high', 'Atlas release review'], ['cost-low', 'Atlas planning notes'],
    ['tokens-high', 'Atlas release review'], ['tokens-low', 'Atlas planning notes'],
    ['cache-misses', 'Atlas release review'],
  ]) {
    await page.locator('[data-session-sort]').selectOption(sort);
    await expect(sortedRows(page).first()).toContainText(first);
  }
  await page.locator('[data-session-subagents]').check();
  await expect(count(page)).toHaveText('1 of 3 sessions');
  await expect(sortedRows(page).first()).toContainText('Atlas release review');
});

for (const width of [320, 360, 1280]) {
  test(`Claude slide-over loads local turns, searches and restores focus at ${width}px`, async ({ page }) => {
    await openClaude(page, { fixture, width });
    await openOverviewRange(page, 'all');
    await page.locator('#tab-sessions').click();
    const trigger = page.locator('#sessions [data-action="openSessionDrawer"]').first();
    await trigger.click();
    const drawer = page.getByRole('dialog');
    const close = drawer.getByRole('button', { name: 'Close', exact: true });
    await expect(drawer).toBeVisible();
    await expect(close).toBeFocused();
    await expect(drawer.locator('[data-drawer-turn]')).toHaveCount(2);
    await expect(drawer.locator('[data-drawer-slow-turn]')).toHaveText(/Slow turn/);
    await expect(drawer.locator('[data-drawer-cache-break]')).toHaveText('Cache break');
    await drawer.getByRole('searchbox', { name: 'Search turns' }).fill('slow response');
    await expect(drawer.locator('[data-drawer-turn]:visible')).toHaveCount(1);
    await expect(drawer.locator('mark')).toHaveText('slow response');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    const axe = await new AxeBuilder({ page }).include('#session-drawer').analyze();
    expect(axe.violations).toEqual([]);
    await drawer.getByRole('button', { name: 'Open in new tab' }).click();
    await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.find(
      (message) => message.command === 'viewConversation',
    ))).toMatchObject({ sessionId: expect.any(String) });
    await page.keyboard.press('Escape');
    await expect(drawer).toBeHidden();
    await expect(trigger).toBeFocused();
    await expect(drawer.locator('[data-drawer-turn]')).toHaveCount(0);
    expect(await page.evaluate(() => localStorage.getItem('__ccu-vscode-state'))).not.toContain('Fixture slow response');
  });
}

test('drawer coalesces typing and immediately flushes Enter and clear', async ({ page }) => {
  await openClaude(page, { fixture });
  await openOverviewRange(page, 'all');
  await page.locator('#tab-sessions').click();
  const trigger = page.locator('#sessions [data-action="openSessionDrawer"]').first();
  await trigger.click();
  const drawer = page.getByRole('dialog');
  const search = drawer.getByRole('searchbox');
  await expect(search).toBeEnabled();
  await page.clock.install();
  await page.clock.pauseAt(new Date(Date.now() + 1000));

  const type = (query) => search.evaluate((input, value) => {
    input.value = value;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    return input.closest('dialog').querySelector('mark')?.textContent ?? null;
  }, query);
  expect(await type('slow')).toBeNull();
  await page.clock.runFor(40);
  expect(await type('slow response')).toBeNull();
  await page.clock.runFor(40);
  await expect(drawer.locator('mark')).toHaveCount(0);
  await page.clock.runFor(40);
  await expect(drawer.locator('mark')).toHaveText('slow response');

  expect(await type('slow')).toBe('slow response');
  await search.dispatchEvent('keydown', { key: 'Enter', isComposing: true });
  await expect(drawer.locator('mark')).toHaveText('slow response');
  await search.press('Enter');
  await expect(drawer.locator('mark')).toHaveText('slow');
  await expect(drawer.locator('[data-drawer-turn]:visible')).toBeFocused();
  expect(await type('response')).toBe('slow');
  expect(await type('')).toBeNull();
  await page.clock.runFor(100);
  await expect(drawer.locator('[data-drawer-turn]:visible')).toHaveCount(2);

  expect(await type('response')).toBeNull();
  await page.keyboard.press('Escape');
  await page.clock.runFor(100);
  await expect(drawer).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page.locator('#session-drawer [data-drawer-turn]')).toHaveCount(0);
  await expect(page.locator('#session-drawer input')).toHaveValue('');
  await expect(page.locator('#session-drawer [role="status"]')).toBeEmpty();
});

for (const [provider, open] of [['codex', openCodex], ['antigravity', openAntigravity]]) {
  test(`${provider} opens telemetry without requesting a Claude transcript`, async ({ page }) => {
    await open(page);
    await openOverviewRange(page, 'all');
    await page.locator('#tab-sessions').click();
    await page.locator('#sessions [data-action="openSessionDrawer"]').first().click();
    const drawer = page.getByRole('dialog');
    await expect(drawer).toContainText('Full transcripts are available for local Claude sessions.');
    expect(await drawer.locator('dt').count()).toBeGreaterThan(1);
    expect(await page.evaluate(() => window.__ccuPostedMessages.some(
      (message) => message.command === 'openConversationDrawer',
    ))).toBe(false);
    await drawer.getByRole('button', { name: 'Close' }).click();
    await expect(drawer).toBeHidden();
  });
}

test('Claude heatmap date drill-down widens from Today to All Time so sessions stay visible', async ({ page }) => {
  await openCompare(page, { fixture });
  await expect(page.locator('[data-time-range="today"]')).toHaveAttribute('aria-pressed', 'true');
  const day = page.locator('#combinedHeatmapPreview rect[data-drilldown-key="2026-07-19"]').first();
  await day.click();
  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.find(
    (message) => message.command === 'providerChanged' && message.tab === 'sessions',
  ))).toMatchObject({ provider: 'claude', timeRange: 'all' });
  await openClaude(page, { fixture });
  await expect(pills(page)).toContainText('Date: 2026-07-19');
  await expect(count(page)).toHaveText('1 of 3 sessions');
});

test('Claude restores either saved subagent filter into one checkbox and forgets it when cleared', async ({ page }) => {
  await openClaude(page, { fixture, locale: 'zh-CN', width: 360, theme: 'dark' });
  await openOverviewRange(page, 'all');
  await page.locator('#tab-sessions').click();
  const filter = page.getByRole('checkbox', { name: '含子智能体 (1)' });
  for (const source of ['legacy', 'combined', 'checkbox']) {
    await page.evaluate(source => {
      const state = JSON.parse(localStorage.getItem('__ccu-vscode-state'));
      state.sessionFilters = source === 'legacy' ? {} : {
        hasSubagents: true, signal: source === 'combined' ? 'subagent' : 'all',
      };
      localStorage.setItem('__ccu-vscode-state', JSON.stringify(state));
      if (source === 'legacy') localStorage.setItem('ccu.sessionSignal', 'subagent');
    }, source);
    await page.reload();
    await expect(filter).toBeChecked();
    await expect(sortedRows(page)).toHaveCount(1);
    if (source === 'combined') await page.locator('[data-session-clear]').click();
    else await filter.uncheck();
    await expect(sortedRows(page)).toHaveCount(3);
    await page.reload();
    await expect(filter).not.toBeChecked();
    await expect(sortedRows(page)).toHaveCount(3);
  }
});

test('Clear all restores an empty session search and keeps the dashboard date range', async ({ page }) => {
  await openClaude(page, { fixture, locale: 'zh-CN', width: 360 });
  await page.locator('#tab-sessions').click();
  const search = page.locator('[data-session-search]');
  const clear = page.locator('[data-session-clear]');
  const total = await sortedRows(page).count();
  expect(total).toBeGreaterThan(0);
  await search.fill('no-such-session');
  await expect(sortedRows(page)).toHaveCount(0);
  await expect(clear).toBeVisible();
  await clear.press('Enter');
  await expect(search).toBeFocused();
  await expect(search).toHaveValue('');
  await expect(clear).toBeHidden();
  await expect(sortedRows(page)).toHaveCount(total);
  await expect(page.locator('[data-time-range="today"]')).toHaveAttribute('aria-pressed', 'true');
});

test('Clear all resets session filters across a live patch and reload while keeping sort and columns', async ({ page }) => {
  await openClaude(page, { fixture });
  await openOverviewRange(page, 'all');
  await page.locator('#tab-workspaces').click();
  await page.locator('#workspaces [data-session-drilldown="project"][data-drilldown-label="Atlas"]').click();
  const search = page.locator('[data-session-search]');
  const subagents = page.locator('[data-session-subagents]');
  const model = page.locator('.sess-model-select');
  const clear = page.locator('[data-session-clear]');
  const columns = page.locator('[data-session-cols-toggle]');
  const sort = page.locator('[data-session-sort]');
  await sort.selectOption('cost-low');
  await columns.click();
  await subagents.check();
  await model.selectOption({ index: 1 });
  await search.fill('no-such-session');
  await clear.click();

  const assertReset = async () => {
    await expect(search).toHaveValue('');
    await expect(subagents).not.toBeChecked();
    await expect(model).toHaveValue('all');
    await expect(pills(page).locator('button')).toHaveCount(0);
    await expect(clear).toBeHidden();
    await expect(count(page)).toHaveText('3 of 3 sessions');
    await expect(sortedRows(page).first()).toContainText('Atlas planning notes');
    await expect(sort).toHaveValue('cost-low');
    await expect(columns).toHaveAttribute('aria-pressed', 'true');
  };
  await assertReset();
  await expect(search).toBeFocused();
  await page.evaluate(async () => {
    const panel = await window.__ccuHarnessFetchPanel(location.search, 'claude', 'sessions', 'all');
    dispatchEvent(new MessageEvent('message', { data: {
      ...panel, command: 'dashboardDataPatch', mode: 'active-panel', revision: 1,
    } }));
  });
  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.some(
    message => message.command === 'dashboardDataPatchAck' && message.revision === 1 && message.ok,
  ))).toBe(true);
  await assertReset();
  await expect(search).toBeFocused();
  await page.reload();
  await assertReset();
});

test('Clear all remains available when removing a session pill leaves a role filter active', async ({ page }) => {
  await openAntigravity(page, { fixture: 'antigravity-projects' });
  await openOverviewRange(page, 'all');
  await page.locator('#tab-workspaces').click();
  await page.locator('#workspaces [data-session-drilldown="project"]').first().click();
  await page.locator('[data-role="root"]').click();
  await page.locator('[data-session-remove-filter="project"]').click();
  await expect(page.locator('[data-role="root"]')).toHaveClass(/active/);
  await expect(sortedRows(page)).toHaveCount(1);
  const clear = page.locator('[data-session-clear]');
  await expect(clear).toBeVisible();
  await clear.click();
  await expect(page.locator('[data-role="all"]')).toHaveClass(/active/);
  await expect(sortedRows(page)).toHaveCount(2);
  await expect(clear).toBeHidden();
});

test('narrow sessions keep the result count next to Clear filters and project paths readable', async ({ page }) => {
  await openClaude(page, { fixture, locale: 'zh-CN', width: 320, theme: 'dark' });
  await openOverviewRange(page, 'all');
  await page.locator('#tab-sessions').click();
  await page.locator('[data-session-search]').fill('Atlas');
  const clear = page.locator('[data-session-clear]');
  await expect(clear).toHaveAccessibleName('清除筛选');
  const positions = await Promise.all([count(page).boundingBox(), clear.boundingBox()]);
  const [label, action] = positions;
  expect(Math.abs(label.y + label.height / 2 - action.y - action.height / 2)).toBeLessThan(2);
  const path = page.locator('#sessionList .project-path[title="/fixture/Atlas"]').first();
  await expect(path.locator('..')).toHaveCSS('min-width', '140px');
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
