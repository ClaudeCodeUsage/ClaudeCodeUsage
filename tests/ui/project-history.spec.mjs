import AxeBuilder from '@axe-core/playwright';
import { test, expect, openClaude, openCodex, openAntigravity, selectTimeRange } from './support/app.mjs';

async function start(page, options = {}, open = openClaude) {
  await open(page, { fixture: 'project-history', ...options });
  await selectTimeRange(page, 'all');
  await page.locator('#tab-workspaces').click();
  await page.locator('[data-history-project]').first().click();
  await expect(page.locator('[data-project-history]')).toBeVisible();
}

test('project row opens a dated session and returns with filter, selection and focus intact', async ({ page }) => {
  await start(page, { locale: 'zh-CN', theme: 'dark' });
  const panel = page.locator('[data-project-history]');
  await expect(page.locator('tr[data-sort-child] [data-project-history]')).toBeVisible();
  await expect(panel).toContainText('2024-02-29');
  await expect(panel).toContainText('推定归属');
  await expect(panel).toContainText('Codex');
  const day = panel.locator('[data-history-day="2026-07-20"]');
  await day.click();
  await expect(day).toHaveAttribute('aria-expanded', 'true');
  await page.screenshot({ path: test.info().outputPath('workspace.png') });
  await panel.screenshot({ path: test.info().outputPath('timeline.png') });
  const opener = panel.locator('[data-drawer-history]').first();
  await opener.click();
  await expect(page.locator('#session-drawer')).toBeVisible();
  await expect(page.locator('#session-drawer')).toContainText('claude-opus-4-6');
  await expect(page.locator('#session-drawer')).toContainText('2026-07-20');
  await expect(page.locator('#session-drawer')).toContainText('输入');
  await expect(page.locator('#session-drawer [data-drawer-turn-search]')).toBeHidden();
  await page.screenshot({ path: test.info().outputPath('session.png') });
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  expect(await page.evaluate(() => window.__ccuPostedMessages.some(m => m.command === 'openConversationDrawer'))).toBe(false);
  await panel.locator('[data-history-toggle]').click();
  await expect(panel.locator('[data-history-day="2026-07-18"]')).toBeVisible();
  await expect(day).toHaveAttribute('aria-expanded', 'true');
  await selectTimeRange(page, '30d');
  await expect(day).toHaveAttribute('aria-expanded', 'true');
  await page.reload();
  await expect(day).toHaveAttribute('aria-expanded', 'true');
  const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('__ccu-vscode-state')).projectHistory);
  expect(saved.project).toMatch(/^h-[0-9a-f]{32}$/);
  expect(JSON.stringify(saved)).not.toMatch(/fixture|Atlas|private/);
  await panel.locator('[data-history-close]').click();
  await expect(panel).toHaveCount(0);
  await page.reload();
  await expect(panel).toHaveCount(0);
});

test('coverage, date and session pages survive a patch and reload', async ({ page }) => {
  await start(page, { fixture: 'project-history-many', locale: 'en' });
  const panel = page.locator('[data-project-history]');
  await panel.locator('summary').click();
  await expect(panel.locator('details')).toHaveAttribute('open', '');
  await panel.locator('[data-history-toggle]').click();
  await expect(panel.locator('[data-history-day]')).toHaveCount(60);
  await panel.locator('[data-history-page="1"]').click();
  await expect(panel.locator('[data-history-page="0"]')).toBeVisible();
  const day = panel.locator('[data-history-day="2026-07-20"]');
  await day.click();
  await panel.locator('[data-history-offset="25"]').click();
  await expect(panel.locator('[data-drawer-history]')).toHaveCount(7);
  await expect(panel.locator('details')).toHaveAttribute('open', '');
  await page.reload();
  await expect(day).toHaveAttribute('aria-expanded', 'true');
  await expect(panel.locator('[data-drawer-history]')).toHaveCount(7);
  await expect(panel.locator('details')).toHaveAttribute('open', '');
  await panel.locator('[data-history-offset="0"]').click();
  await expect(panel.locator('[data-drawer-history]')).toHaveCount(25);
  await panel.locator('[data-history-toggle]').click();
  await expect(panel.locator('[data-history-page]')).toHaveCount(0);
  await panel.locator('[data-history-toggle]').click();
  await expect(panel.locator('[data-history-page="0"]')).toBeVisible();
  await day.click();
  await expect(day).toHaveAttribute('aria-expanded', 'false');
  await panel.locator('[data-history-page="0"]').click();
  await expect(panel.locator('[data-history-day]')).toHaveCount(60);
});

test('custom dates keep earlier context and can recover an empty selection', async ({ page }) => {
  await start(page, { locale: 'en' });
  const panel = page.locator('[data-project-history]');
  async function custom(day) {
    await page.locator('[data-time-range="custom"]').click();
    const form = page.locator('#custom-range-form');
    await form.getByLabel('Start date').fill(day);
    await form.getByLabel('End date').fill(day);
    await form.getByRole('button', { name: 'Apply' }).click();
  }
  await custom('2026-07-18');
  await expect(panel.locator('[data-history-day]')).toHaveCount(1);
  await expect(panel.locator('[data-history-day]')).toHaveAttribute('data-history-day', '2026-07-18');
  await expect(panel).toContainText('2024-02-29');
  await expect(panel.locator('[data-history-day]')).not.toContainText('First');
  await custom('2025-01-01');
  await expect(panel.locator('[data-history-day]')).toHaveCount(0);
  await panel.locator('[data-history-all]').click();
  await expect(panel.locator('[data-history-day="2024-02-29"]')).toBeVisible();
});

for (const [provider, open] of [['codex', openCodex], ['antigravity', openAntigravity]]) {
  test(provider + ' project entries render the shared timeline', async ({ page }) => {
    await start(page, {}, open);
    const panel = page.locator('[data-project-history]');
    await panel.locator('[data-history-day="2026-07-20"]').click();
    const opener = panel.locator('[data-drawer-history][data-drawer-provider="' + provider + '"]').first();
    await opener.click();
    const drawer = page.locator('#session-drawer');
    await expect(drawer).toContainText(provider === 'codex' ? 'Codex' : 'Antigravity');
    await expect(drawer).toContainText('2026-07-20');
    if (provider === 'antigravity') await expect(drawer).toContainText(/inferred/i);
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    expect(await page.evaluate(() => window.__ccuPostedMessages.some(m => m.command === 'openConversationDrawer'))).toBe(false);
  });
}

test('keyboard jumps across long history, explains gaps and returns focus after a drawer and reload', async ({ page }) => {
  await start(page, { fixture: 'project-history-many', locale: 'zh-CN', width: 390, height: 840 });
  const panel = page.locator('[data-project-history]');
  const jump = panel.locator('#ph-target');
  const mode = panel.locator('[data-history-mode="all"]');
  const day = panel.locator('[data-history-day="2026-07-20"]');
  async function inView(target) {
    await expect(target).toBeFocused();
    await expect(target).toBeInViewport({ ratio: 0.95 });
  }
  await expect(mode).toHaveAttribute('aria-pressed', 'false');
  await expect(mode).toContainText('73');
  await panel.locator('[data-history-latest]').press('Enter');
  await inView(day);
  await expect(mode).toHaveAttribute('aria-pressed', 'true');
  await expect(panel.locator('.ph-position')).toContainText('61–73 / 73');
  await expect(panel.locator('.ph-session').first()).toContainText('11');
  await expect(panel.locator('.ph-session').nth(1)).toContainText('12');
  await panel.locator('[data-history-offset="25"]').press('Enter');
  const opener = panel.locator('[data-drawer-history]').first();
  await expect(panel.locator('[data-drawer-history]')).toHaveCount(7);
  await inView(opener);
  await opener.press('Enter');
  await expect(page.locator('#session-drawer')).toBeVisible();
  await page.keyboard.press('Escape');
  await inView(opener);
  await jump.fill('2025-02-01');
  await jump.press('Enter');
  const target = panel.locator('[data-history-day="2025-02-01"]');
  await inView(target);
  await expect(target).toHaveAttribute('aria-expanded', 'true');
  await page.reload();
  await inView(target);
  await jump.fill('2025-06-01');
  await panel.locator('[data-history-go]').click();
  await expect(panel.locator('[role=status]')).toContainText('2025-06-01');
  await inView(jump);
  await expect(panel.locator('[data-drawer-history]')).toHaveCount(0);
  await jump.fill('2026-07-20');
  await jump.press('Enter');
  await inView(day);
  await panel.locator('[data-history-page="0"]').press('Enter');
  await inView(panel.locator('[data-history-day]').first());
  await panel.locator('[data-history-close]').press('Enter');
  await inView(page.locator('[data-history-project]').first());
});

test('milestones and all days have visible totals and incomplete session links stay explicit', async ({ page }) => {
  await start(page, { locale: 'zh-CN', width: 320, height: 820, theme: 'dark' });
  const panel = page.locator('[data-project-history]');
  await expect(panel.locator('[data-history-mode="key"]')).toContainText(/里程碑\s*4/);
  const all = panel.locator('[data-history-mode="all"]');
  await expect(all).toContainText(/全部活跃日\s*8/);
  await all.press('Space');
  await expect(all).toBeFocused();
  const mixed = panel.locator('[data-history-day="2026-07-18"]');
  await mixed.press('Enter');
  await expect(mixed).toBeFocused();
  await expect(mixed).toContainText('会话数不详');
  await expect(panel.locator('.ph-sessions')).toContainText('仅显示已关联的会话');
  await expect(panel.locator('.ph-subset')).toContainText('5');
  await expect(panel.locator('.ph-sessions [data-drawer-provider="claude"]')).toHaveCount(1);
  await expect(panel.locator('.ph-sessions [data-drawer-provider="codex"]')).toHaveCount(4);
  expect(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await panel.screenshot({ path: test.info().outputPath('partial.png') });
});

test('latest activity focuses the day even if it was already expanded in milestones', async ({ page }) => {
  await start(page, { locale: 'en' });
  const panel = page.locator('[data-project-history]');
  const expanded = panel.locator('[data-history-day="2026-07-20"]');
  await expanded.click();
  await expect(expanded).toHaveAttribute('aria-expanded', 'true');
  await panel.locator('[data-history-latest]').click();
  await expect(panel.locator('[data-history-mode="all"]')).toHaveAttribute('aria-pressed', 'true');
  await expect(expanded).toBeFocused();
});

test('refresh retains an unchanged summary but retires it with the project and clears its state', async ({ page }) => {
  await start(page, { locale: 'en' });
  const panel = page.locator('[data-project-history]');
  await panel.locator('[data-history-day="2026-07-20"]').click();
  const opener = panel.locator('[data-drawer-history]').first();
  await opener.click();
  const drawer = page.locator('#session-drawer');
  await expect(drawer).toBeVisible();
  const refresh = async clear => {
    await page.evaluate(clear => {
      const api = window.acquireVsCodeApi();
      const last = window.__ccuPostedMessages.find(m => m.command === 'setProjectHistory');
      api.postMessage({ ...last, state: clear ? null : api.getState().projectHistory });
    }, clear);
    await expect.poll(() => page.evaluate(() => window.__ccuHarnessPendingHydrations)).toBe(0);
  };
  await refresh(false);
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(opener).toBeFocused();
  await expect(opener).toBeInViewport();
  await opener.click();
  await refresh(true);
  await expect(panel).toHaveCount(0);
  await expect(drawer).toBeHidden();
  await expect(drawer.locator('.session-drawer-summary')).toBeEmpty();
  await expect(page.locator('[data-history-project]').first()).toBeFocused();
  expect(await page.evaluate(() => window.acquireVsCodeApi().getState().projectHistory)).toBeUndefined();
});

for (const locale of ['en', 'zh-CN', 'zh-TW', 'de-DE', 'ja', 'ko', 'id', 'tr', 'pt-BR', 'fr']) {
  test(locale + ' narrow history supports keyboard navigation and readable labels', async ({ page }) => {
    await start(page, { locale, width: 390, height: 840, theme: locale === 'zh-CN' ? 'dark' : 'light' });
    const panel = page.locator('[data-project-history]');
    const day = panel.locator('[data-history-day="2026-07-20"]');
    await day.press('Enter');
    await expect(panel.locator('[data-drawer-history]').first()).toBeVisible();
    expect(await panel.evaluate(el => ({ fits: el.scrollWidth <= el.clientWidth + 1,
      visible: el.getBoundingClientRect().width <= window.innerWidth }))).toEqual({ fits: true, visible: true });
    if (['en','zh-CN'].includes(locale)) {
      await panel.screenshot({ path: test.info().outputPath('timeline-narrow.png') });
      const result = await new AxeBuilder({ page }).include('[data-project-history]').analyze();
      expect(result.violations.map(v => v.id)).toEqual([]);
    }
  });
}
