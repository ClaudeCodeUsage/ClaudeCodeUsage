import { test, expect, openAntigravity, openCompare, openOverviewRange } from './support/app.mjs';

test('provider tabs include Antigravity (Beta) and support 4-tab keyboard navigation', async ({ page }) => {
  await openAntigravity(page, { fixture: 'antigravity-quota' });

  await expect(page.locator('#provider-tab-claude')).toHaveText('Claude');
  await expect(page.locator('#provider-tab-codex')).toHaveText('Codex');
  await expect(page.locator('#provider-tab-antigravity')).toHaveText('Antigravity (Beta)');
  await expect(page.locator('#provider-tab-compare')).toHaveText('Share & compare');

  await page.locator('#provider-tab-antigravity').focus();
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#provider-tab-compare')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(page.locator('#provider-tab-antigravity')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Home');
  await expect(page.locator('#provider-tab-claude')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('End');
  await expect(page.locator('#provider-tab-compare')).toHaveAttribute('aria-selected', 'true');
});

test('Antigravity exposes its four domain tabs, the global ranges, and standalone Settings', async ({ page }) => {
  await openAntigravity(page);

  for (const range of ['today', '7d', '30d', 'all']) await openOverviewRange(page, range);
  await expect(page.locator('.tabs[role="tablist"]').getByRole('tab')).toHaveCount(4);
  for (const tab of ['sessions', 'workspaces', 'achievements']) {
    await page.locator(`#tab-${tab}`).click();
    await expect(page.locator(`#${tab}`)).toHaveClass(/active/);
    await expect(page.locator(`#tab-${tab}`)).toHaveAttribute('aria-selected', 'true');
  }
  await expect(page.locator('#tab-insights')).toHaveCount(0);
  await page.locator('#tab-workspaces').click();
  await expect(page.locator('[data-workspace-tab="branches"], [data-workspace-tab="workflows"]')).toHaveCount(0);
  await page.locator('#tab-settings').click();
  await expect(page.locator('#tab-settings')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('#settings')).toBeVisible();
});

test('three-provider gallery shows all Antigravity and tri-provider cards', async ({ page }) => {
  await openAntigravity(page, { fixture: 'three-provider' });
  await page.locator('#tab-achievements').click();
  await expect(page.locator('#achievements')).toBeVisible();
  await expect(page.locator('.achievement-card')).toHaveCount(68);
  await expect(page.locator('[data-achievement-series="tri-provider-days"]')).toBeVisible();
  await expect(page.locator('[data-achievement-series="antigravity-api-total"]')).toBeVisible();
});

test('Last 30 Days Day->Hour expands zero-IPC and All Time Month->Day loads via host round-trip', async ({ page }) => {
  await openAntigravity(page);

  // Zero-IPC Day -> Hour in Last 30 Days
  await openOverviewRange(page, '30d');
  const hourlyToggle = page.locator('#overview [data-codex-hourly-toggle][data-date="2026-07-20"]');
  await hourlyToggle.click();
  await expect(hourlyToggle).toHaveAttribute('aria-expanded', 'true');
  await expect(page.locator('#codex-hourly-detail-2026-07-20')).toBeVisible();

  // All Time Month -> Day host round-trip
  await openOverviewRange(page, 'all');
  const monthBtn = page.locator('#overview .daily-row[data-date="2026-07"] .detail-button');
  await monthBtn.click();

  const messages = await page.evaluate(() => window.__ccuPostedMessages);
  const req = messages.find((m) => m.command === 'getDailyData' && m.provider === 'antigravity' && m.month === '2026-07');
  expect(req).toBeTruthy();

  const detailUrl = new URL(page.url());
  detailUrl.searchParams.set('antigravityMonth', '2026-07');
  const html = await (await page.context().request.get(detailUrl.toString())).text();
  await page.evaluate((monthHtml) => {
    window.dispatchEvent(new MessageEvent('message', {
      data: {
        command: 'dailyDataResponse',
        provider: 'antigravity',
        month: '2026-07',
        html: monthHtml,
      },
    }));
  }, html);

  await expect(page.locator('#monthly-detail-2026-07 [data-codex-alltime-daily]')).toBeVisible();
});

test('Sessions filters by role and model, Projects shows Unattributed, and Settings shows inline customModelPricing errors', async ({ page }) => {
  await openAntigravity(page);
  await openOverviewRange(page, 'all');
  await page.locator('#tab-sessions').click();
  const rows = page.locator('#sessions tr.sort-row');
  await expect(rows).toHaveCount(2);

  await page.locator('#sessions .sess-filter-btn[data-role="subagent"]').click();
  await expect(rows.filter({ hasText: 'ag-sub-2' })).toBeVisible();
  await expect(rows.filter({ hasText: 'ag-root-1' })).toBeHidden();

  await page.locator('#sessions .sess-filter-btn[data-role="root"]').click();
  await expect(rows.filter({ hasText: 'ag-root-1' })).toBeVisible();
  await expect(rows.filter({ hasText: 'ag-sub-2' })).toBeHidden();

  await page.locator('#sessions .sess-filter-btn[data-role="all"]').click();
  await page.locator('#sessions .sess-model-select').selectOption('gemini-4-neon-xhigh');
  await expect(rows.filter({ hasText: 'ag-root-1' })).toBeVisible();
  await expect(rows.filter({ hasText: 'ag-sub-2' })).toBeHidden();

  await page.locator('#tab-workspaces').click();
  await expect(page.locator('#workspaces')).toContainText('Unattributed');
  await expect(page.locator('#workspaces')).toContainText('multiple registered folders');

  await page.locator('#tab-settings').click();
  const pricingInput = page.locator('#set_customModelPricing');
  await expect(pricingInput).toBeVisible();
  const alertBox = page.locator('#set_customModelPricing_error');
  await expect(alertBox).toBeHidden();

  await page.evaluate(() => {
    window.dispatchEvent(new MessageEvent('message', {
      data: {
        command: 'settingValidationError',
        key: 'customModelPricing',
        message: 'Custom model pricing must be valid JSON',
      },
    }));
  });
  await expect(alertBox).toBeVisible();
  await expect(alertBox).toHaveText('Custom model pricing must be valid JSON');

  await page.evaluate(() => {
    window.dispatchEvent(new MessageEvent('message', {
      data: { command: 'settingValidationError', key: 'customModelPricing', message: '' },
    }));
  });
  await expect(alertBox).toBeHidden();
});

test('Share & compare includes Antigravity (Beta) and 3-provider option when three providers exist', async ({ page }) => {
  await openCompare(page, { fixture: 'three-provider' });
  await expect(page.locator('#provider-panel')).toContainText('Antigravity (Beta)');
  await expect(page.locator('#combinedHeatmapProvider option[value="all"]')).toHaveCount(1);
  await expect(page.locator('#combinedHeatmapProvider option[value="antigravity"]')).toHaveCount(1);
});

test('inferred project opens only matching Antigravity sessions and survives a reload', async ({ page }) => {
  await openAntigravity(page, { fixture: 'antigravity-projects', locale: 'zh-CN' });
  await openOverviewRange(page, 'all');
  await page.locator('#tab-workspaces').click();
  const project = page.locator('#workspaces .project-name').filter({ hasText: 'Atlas & Co' });
  await expect(project).toContainText('推定');
  await expect(page.locator('#workspaces')).toContainText('未归属项目');
  await project.locator('[data-session-drilldown="project"]').click();
  const active = page.locator('#sessions [data-session-row]:visible');
  await expect(active).toHaveCount(1);
  await expect(active).toContainText('ag-root-1');
  await expect(active).toContainText('Atlas & Co');
  await expect(page.locator('#sessions')).not.toContainText('private-key');
  await page.clock.runFor(300);
  await page.reload();
  await expect(active).toHaveCount(1);
  await expect(active).toContainText('Atlas & Co');

  // When matching is disabled the next panel has no inferred projects.
  const url = new URL(page.url());
  url.pathname = '/__harness_panel__';
  url.searchParams.set('fixture', 'antigravity');
  url.searchParams.set('tab', 'sessions');
  url.searchParams.set('timeRange', 'all');
  const response = await page.request.get(url.href);
  expect(response.ok()).toBe(true);
  await page.evaluate(panel => dispatchEvent(new MessageEvent('message', { data: {
    ...panel, command: 'dashboardDataPatch', mode: 'active-panel', revision: 10,
    documentId: window.__ccuPostedMessages.find(m => m.command === 'localDataClientReady').documentId,
  } })), await response.json());
  await page.clock.runFor(300);
  await expect(active).toHaveCount(2);
  await expect(page.locator('[data-session-remove-filter="project"]')).toHaveCount(0);
});
