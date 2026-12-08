import AxeBuilder from '@axe-core/playwright';
import { test, expect, openClaude, openCodex } from './support/app.mjs';

async function openSettings(page, open, options = {}) {
  await open(page, { locale: 'en', ...options });
  await page.locator('#tab-settings').click();
  await expect(page.locator('#settings')).toBeVisible();
}

test('Settings search matches keys and keeps only modified rows until their reset', async ({ page }) => {
  await openSettings(page, openClaude);
  const search = page.getByRole('searchbox', { name: 'Search settings' });
  const pricingRow = page.locator('[data-setting-row-key="customModelPricing"]');

  await search.fill('customModelPricing');
  await expect(pricingRow).toBeVisible();
  await expect(page.locator('[data-settings-count]')).toHaveText(/1 of \d+ settings/);
  await search.fill('no-such-ccu-setting');
  await expect(page.getByText('No matching settings')).toBeVisible();
  await page.getByRole('button', { name: 'Clear search' }).click();
  await expect(search).toHaveValue('');
  await expect(search).toBeFocused();

  const costRow = page.locator('[data-setting-row-key="showCost"]');
  const cost = costRow.locator('#set_showCost');
  await expect(cost).toBeChecked();
  await costRow.locator('.set-switch').click();
  await expect(cost).not.toBeChecked();
  await expect(costRow).toHaveAttribute('data-modified', 'true');
  await page.getByRole('checkbox', { name: 'Only modified' }).check();
  await expect(costRow).toBeVisible();
  await expect(pricingRow).toBeHidden();
  await costRow.getByRole('button', { name: /Reset setting/ }).click();
  await expect(costRow).toHaveAttribute('data-modified', 'false');
  await expect(costRow).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.at(-1)))
    .toEqual({ command: 'resetSetting', key: 'showCost' });
  await page.getByRole('checkbox', { name: 'Only modified' }).uncheck();
  await expect(cost).toBeChecked();
  await expect(pricingRow).toBeVisible();
  await expect(page.locator('.local-data-controls')).toHaveCount(0);
  await expect(page.locator('[data-action="resetAllSettings"]')).toBeVisible();
});

test('templates preview with the production formatters and insert placeholders at the cursor', async ({ page }) => {
  await openSettings(page, openClaude);
  const quotaRow = page.locator('[data-setting-row-key="statusBarQuotaFormat"]');
  const preset = quotaRow.locator('#set_statusBarQuotaFormat_preset');
  const quota = quotaRow.locator('#set_statusBarQuotaFormat');
  await expect(preset.locator('option')).toHaveCount(4);
  await expect(quota).toBeHidden();
  await expect(quotaRow.locator('[data-template-preview]')).toHaveText('5h 68% · wk 22%');
  await preset.selectOption('custom');
  await quota.fill('{5h.pct} | cap ');
  await quota.press('End');
  await quotaRow.getByRole('button', { name: '{5h.eta}', exact: true }).click();
  await expect(quota).toHaveValue('{5h.pct} | cap {5h.eta}');
  await expect(quotaRow.locator('[data-template-preview]')).toHaveText('68% | cap 36m');
  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.filter(m => m.command === 'updateSetting').at(-1)))
    .toEqual({ command: 'updateSetting', key: 'statusBarQuotaFormat', value: '{5h.pct} | cap {5h.eta}' });
  await quota.fill('{5h.fake}');
  await expect(quota).toHaveAttribute('aria-invalid', 'true');
  await expect(quotaRow.locator('[data-template-error]')).toBeVisible();

  await openSettings(page, openCodex);
  const codexRow = page.locator('[data-setting-row-key="codex.statusBarUsageFormat"]');
  const codex = codexRow.locator('#set_codex_statusBarUsageFormat');
  await codex.fill('CX ');
  await codex.press('End');
  await codexRow.getByRole('button', { name: '{input}', exact: true }).click();
  await expect(codex).toHaveValue('CX {input}');
  await expect(codexRow.locator('[data-template-preview]')).toHaveText('CX 125k');
  await codex.fill('CX {invalid}');
  await expect(codex).toHaveAttribute('aria-invalid', 'true');
  await expect(codexRow.locator('[data-template-error]')).toBeVisible();
});

test('the visual pricing table preserves shorthand, wildcards, and invalid raw drafts', async ({ page }) => {
  await openSettings(page, openClaude);
  const json = page.locator('#set_customModelPricing');
  const editor = page.locator('[data-pricing-editor]');
  await editor.locator('summary').click();
  await editor.getByRole('button', { name: /Add model rule/ }).click();
  const first = editor.locator('[data-pricing-row]').first();
  await first.getByRole('textbox', { name: 'Model ID or prefix' }).fill('gateway/*');
  await first.getByRole('combobox', { name: 'Pricing mode' }).selectOption('free');
  await expect.poll(async () => JSON.parse(await json.inputValue())).toEqual({ 'gateway/*': 0 });
  await first.getByRole('combobox', { name: 'Pricing mode' }).selectOption('ignore');
  await expect.poll(async () => JSON.parse(await json.inputValue())).toEqual({ 'gateway/*': 'ignore' });

  const entered = '{ "gateway/*": 0, "gateway/model@rate[2]+": { "input": 1.25, "output": 3, "label": "模型" } }';
  await json.fill(entered);
  await expect(json).toHaveValue(entered);
  const second = editor.locator('[data-pricing-row]').nth(1);
  await expect(second.getByRole('textbox', { name: 'Model ID or prefix' })).toHaveValue('gateway/model@rate[2]+');
  const output = second.getByRole('spinbutton', { name: 'Output rate' });
  await output.fill('4.5');
  await output.press('Tab');
  const expected = { 'gateway/*': 0, 'gateway/model@rate[2]+': { input: 1.25, output: 4.5, label: '模型' } };
  await expect.poll(async () => JSON.parse(await json.inputValue())).toEqual(expected);
  await expect.poll(async () => {
    const last = await page.evaluate(() => window.__ccuPostedMessages.filter(m => m.key === 'customModelPricing').at(-1));
    return JSON.parse(last.value);
  }).toEqual(expected);

  const invalid = '{"gateway/*":';
  await json.fill(invalid);
  await expect(json).toHaveValue(invalid);
  await expect(json).toHaveAttribute('aria-invalid', 'true');
  await expect(page.locator('#set_customModelPricing_error')).toBeVisible();
  await expect(editor.getByRole('button', { name: /Add model rule/ })).toBeDisabled();
  await expect(editor.locator('[data-pricing-row]')).toHaveCount(2);

  await json.fill(JSON.stringify(expected));
  await expect(page.locator('#set_customModelPricing_error')).toBeHidden();
  await second.getByRole('button', { name: 'Remove model rule' }).click();
  await expect.poll(async () => JSON.parse(await json.inputValue())).toEqual({ 'gateway/*': 0 });
});

for (const width of [320, 360]) {
  test(`Settings editors fit and remain accessible at ${width}px`, async ({ page }) => {
    await openSettings(page, openClaude, { width });
    await page.locator('#set_statusBarQuotaFormat_preset').selectOption('custom');
    const editor = page.locator('[data-pricing-editor]');
    await editor.locator('summary').click();
    await editor.getByRole('button', { name: /Add model rule/ }).click();
    expect(await page.locator('.settings-panel').evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
    const result = await new AxeBuilder({ page }).include('.settings-panel').analyze();
    expect(result.violations.filter(({ impact }) => impact === 'critical' || impact === 'serious')).toEqual([]);
  });
}

test('Visual pricing editor keeps readable dropdown width and horizontal headers', async ({ page }) => {
  await openSettings(page, openClaude, { width: 1280, theme: 'dark' });
  const editor = page.locator('[data-pricing-editor]');
  await editor.locator('summary').click();
  await editor.getByRole('button', { name: /Add model rule/ }).click();
  const modeSelect = editor.locator('[data-pricing-field="mode"]').first();
  const selectBox = await modeSelect.boundingBox();
  expect(selectBox.width).toBeGreaterThanOrEqual(96);
  const headerHeights = await editor.locator('th').evaluateAll(els => els.map(el => el.getBoundingClientRect().height));
  expect(Math.max(...headerHeights)).toBeLessThanOrEqual(36);
});

test('Settings portability buttons and budget threshold settings work and match search', async ({ page }) => {
  await openSettings(page, openClaude);
  await page.getByRole('button', { name: 'Export settings (JSON)' }).click();
  await page.getByRole('button', { name: 'Import settings (JSON)' }).click();
  await expect.poll(() =>
    page.evaluate(() => window.__ccuPostedMessages.filter(m => m.command === 'exportSettingsJson' || m.command === 'importSettingsJson').map(m => m.command))
  ).toEqual(['exportSettingsJson', 'importSettingsJson']);

  const search = page.getByRole('searchbox', { name: 'Search settings' });
  await search.fill('{5h.eta}');
  await expect(page.locator('[data-setting-row-key="statusBarQuotaFormat"]')).toBeVisible();

  await search.fill('Budget');
  await expect(page.locator('[data-setting-row-key="dailyBudgetUsd"]')).toBeVisible();
  await expect(page.locator('[data-setting-row-key="monthlyBudgetUsd"]')).toBeVisible();
  await expect(page.locator('[data-setting-row-key="budgetAlertNotifications"]')).toBeVisible();
  await expect(page.locator('[data-setting-row-key="budgetAlertNotifications"] input[type="checkbox"]')).not.toBeChecked();

  await search.fill('');
  const pricingJson = page.locator('#set_customModelPricing');
  await pricingJson.fill('{"draft-model": 1.5}');
  await expect(pricingJson).toHaveValue('{"draft-model": 1.5}');
  await page.evaluate(async () => {
    const documentId = window.__ccuPostedMessages.findLast((m) => m.command === 'localDataClientReady')?.documentId;
    window.dispatchEvent(new MessageEvent('message', {
      data: { command: 'settingsPortabilityStatus', text: 'Imported 2 settings.', isError: false, imported: true },
    }));
    const payload = await window.__ccuHarnessFetchPanel(window.location.search, 'claude', 'settings');
    window.dispatchEvent(new MessageEvent('message', {
      data: {
        command: 'dashboardDataPatch',
        mode: 'active-panel',
        documentId,
        provider: payload.provider,
        tab: 'settings',
        panelId: 'settings',
        revision: 999100,
        html: payload.html,
        claudeLast30HoursByDay: {},
      },
    }));
  });
  await expect(page.locator('#settingsPortabilityStatus')).toHaveText('Imported 2 settings.');
  await expect(pricingJson).not.toHaveValue('{"draft-model": 1.5}');
});
