import { test, expect, openClaude, openCodex } from './support/app.mjs';

test('Claude pricing backend is available only in Claude settings', async ({ page }) => {
  await openClaude(page);
  await page.locator('#tab-settings').click();

  const backend = page.locator('#set_pricingBackend');
  await expect(backend).toBeVisible();
  await expect(page.locator('label[for="set_pricingBackend"]')).toHaveText('Claude pricing backend');
  await expect(backend.locator('option')).toHaveText([
    'Anthropic direct API',
    'AWS Bedrock (in-region)',
  ]);
  await expect(backend).toHaveValue('anthropic');

  await openCodex(page);
  await page.locator('#tab-settings').click();
  await expect(page.locator('#set_pricingBackend')).toHaveCount(0);
});

test('Claude pricing backend dropdown posts the selected Bedrock backend', async ({ page }) => {
  await openClaude(page);
  await page.locator('#tab-settings').click();

  await page.locator('#set_pricingBackend').selectOption('aws-bedrock-in-region');

  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.at(-1))).toEqual({
    command: 'updateSetting',
    key: 'pricingBackend',
    value: 'aws-bedrock-in-region',
  });
});

test('quota format offers compact presets and reveals template syntax only for custom layouts', async ({ page }) => {
  await openClaude(page);
  await page.locator('#tab-settings').click();

  const preset = page.locator('#set_statusBarQuotaFormat_preset');
  const custom = page.locator('#set_statusBarQuotaFormat');
  await expect(preset).toBeVisible();
  await expect(preset).toHaveValue('');
  await expect(custom).toBeHidden();
  await expect(preset.locator('option')).toHaveCount(4);

  await preset.selectOption('{wk.label} {wk.pct}');
  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.at(-1))).toEqual({
    command: 'updateSetting',
    key: 'statusBarQuotaFormat',
    value: '{wk.label} {wk.pct}',
  });
  await expect(custom).toBeHidden();

  await preset.selectOption('custom');
  await expect(custom).toBeVisible();
  await expect(custom).toHaveAttribute('maxlength', '120');
  await custom.fill('{5h.pct} | {wk.pct}');
  await custom.dispatchEvent('change');
  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.at(-1))).toEqual({
    command: 'updateSetting',
    key: 'statusBarQuotaFormat',
    value: '{5h.pct} | {wk.pct}',
  });

  await preset.selectOption('');
  await expect(custom).toBeHidden();
  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.at(-1))).toEqual({
    command: 'updateSetting',
    key: 'statusBarQuotaFormat',
    value: '',
  });
});

for (const locale of ['en', 'de-DE', 'zh-TW', 'zh-CN', 'ja', 'ko', 'pt-BR', 'id', 'tr', 'fr']) {
  test(`${locale} quota format remains usable at narrow width`, async ({ page }) => {
    await openClaude(page, { locale, width: 360, height: 800 });
    await page.locator('#tab-settings').click();
    const preset = page.locator('#set_statusBarQuotaFormat_preset');
    await expect(preset).toBeVisible();
    await preset.selectOption('custom');
    await expect(page.locator('#set_statusBarQuotaFormat')).toBeVisible();
    const bounds = await page.locator('.settings-panel').evaluate((element) => ({
      client: element.clientWidth,
      scroll: element.scrollWidth,
    }));
    expect(bounds.scroll).toBeLessThanOrEqual(bounds.client + 1);
  });
}

test('Turkish settings expose İstanbul in the common time zones', async ({ page }) => {
  await openClaude(page, { locale: 'tr', width: 360, height: 800 });
  await expect(page.locator('html')).toHaveAttribute('lang', 'tr');
  await page.locator('#tab-settings').click();
  await expect(page.locator('#set_language option[value="tr"]')).toHaveText('Türkçe');
  const timezone = page.locator('#set_timezone');
  await expect(timezone.locator('optgroup[label="Yaygın"] option[value="Europe/Istanbul"]'))
    .toHaveText('(UTC+03:00) İstanbul');
  await timezone.selectOption('Europe/Istanbul');
  await expect.poll(() => page.evaluate(() => window.__ccuPostedMessages.at(-1))).toEqual({
    command: 'updateSetting',
    key: 'timezone',
    value: 'Europe/Istanbul',
  });
});

for (const theme of ['light', 'dark', 'highContrast']) {
  test(`${theme}: settings controls have a visible field boundary`, async ({ page }) => {
    await openCodex(page, { theme, width: 360, height: 800 });
    await page.locator('#tab-settings').click();
    for (const id of ['language', 'decimalPlaces', 'codex_dataDirectory']) {
      const field = page.locator(`#set_${id}`);
      await expect(field).toBeVisible();
      const colors = await field.evaluate((element) => {
        const { backgroundColor, borderTopColor, borderTopStyle } = getComputedStyle(element);
        return { backgroundColor, borderTopColor, borderTopStyle };
      });
      expect(colors.borderTopStyle).toBe('solid');
      expect(colors.borderTopColor).not.toBe('rgba(0, 0, 0, 0)');
      expect(colors.borderTopColor).not.toBe(colors.backgroundColor);
    }
  });
}

test('Turkish settings can request import and export from the host', async ({ page }) => {
  await openClaude(page, { locale: 'tr' });
  await page.locator('#tab-settings').click();
  await page.getByRole('button', { name: 'Ayarları dışa aktar' }).click();
  await page.getByRole('button', { name: 'Ayarları içe aktar' }).click();
  const commands = await page.evaluate(() => window.__ccuPostedMessages.map(({ command }) => command));
  expect(commands).toEqual(expect.arrayContaining(['exportSettingsJson', 'importSettingsJson']));
});
