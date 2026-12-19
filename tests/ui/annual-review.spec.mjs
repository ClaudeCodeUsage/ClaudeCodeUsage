import AxeBuilder from '@axe-core/playwright';
import { createRequire } from 'node:module';
import { expect, openClaude, openCodex, openCompare, openOverviewRange, test } from './support/app.mjs';

const require = createRequire(import.meta.url);
const { loadLocaleBundle } = require('../../out/i18n.js');
const { claude, codex, indexed, period } = require('../../out/test/annualReviewFixtures.js');

const dialog = page => page.locator('dialog#annual-review');
const yearSelect = page => dialog(page).locator('select#annual-year');
const action = (page, name) => dialog(page).locator('[data-annual="' + name + '"]');
const state = page => page.evaluate(() => JSON.parse(localStorage.getItem('__ccu-vscode-state') || '{}').annualReview);
const sent = (page, command) => page.evaluate(name => window.__ccuPostedMessages.filter(m => m.command === name), command);

function history(year) {
  const row = claude('2024-10-01', 'claude-opus-4');
  Object.assign(row.data, { project: 'private-project', prompt: 'private-prompt', user: 'private-user',
    path: '/private/path', sessionId: 'private-id' });
  return {
    ...period, year,
    claude: indexed([row, claude('2024-06-30', 'claude-opus-4'), claude('2024-03-02'), claude('2024-03-01')]),
    codex: indexed([codex('2025-01-01'), codex('2024-06-30'), codex('2024-06-01')], 'UTC', 'partial'),
  };
}

// Only replace the extension host. The dashboard, dialog contents, SVG and
// client-side state transitions all come from the production implementation.
async function post(page, message) {
  if (message.command === 'annualReviewAccepted' && message.requestId === undefined) {
    const request = (await sent(page, 'annualReviewPreview')).at(-1);
    message = { ...message, requestId: request?.requestId };
  }
  await page.evaluate(data => new Promise(resolve => {
    const received = event => {
      if (event.data?.command !== data.command || event.data?.viewId !== data.viewId) return;
      window.removeEventListener('message', received);
      resolve();
    };
    window.addEventListener('message', received);
    window.postMessage(data, '*');
  }), message);
}

async function present(page, viewId, year = 2024, locale = 'en', openingId = 'review', input = history(year)) {
  const { annualSurface } = require('../../out/annualReview/presentation.js');
  const documentId = await page.locator('#ccu-bootstrap').evaluate(el => JSON.parse(el.textContent).documentId);
  const frame = { documentId, viewId, year };
  const copy = loadLocaleBundle(locale).annualReview;
  const { html } = annualSurface(input, [2025, 2024, 2023], copy, locale);
  await post(page, { command: 'annualReviewPresent', ...frame, html, openingId });
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toHaveAccessibleName(new RegExp(copy.title));
  await expect(yearSelect(page)).toHaveValue(String(year));
  return frame;
}

async function chapter(page, name) {
  const visible = dialog(page).locator('[data-annual-chapter]:visible');
  await expect(visible).toHaveCount(1);
  await expect(visible).toHaveAttribute('data-annual-chapter', name);
  return visible;
}

async function accessible(page) {
  const { violations } = await new AxeBuilder({ page }).include('#annual-review').analyze();
  expect(violations.filter(v => ['serious', 'critical'].includes(v.impact))
    .map(v => ({ id: v.id, nodes: v.nodes.map(n => n.target) }))).toEqual([]);
}

test('keyboard navigation visits only one story at a time and Escape restores dashboard focus', async ({ page }) => {
  await openClaude(page);
  await expect(dialog(page)).toBeHidden();
  const origin = page.locator('#tab-overview');
  await origin.focus();
  const frame = await present(page, 'first');
  const copy = loadLocaleBundle('en').annualReview;
  await expect(yearSelect(page)).toHaveAccessibleName(copy.year);
  await expect(dialog(page).locator(':focus')).toHaveCount(1);
  await expect(await chapter(page, 'opening')).toContainText(copy.union);
  await expect(action(page, 'next')).toHaveAccessibleName(copy.next);
  await action(page, 'next').press('Enter');
  await expect(await chapter(page, 'rhythm')).toContainText(copy.rhythm);
  await action(page, 'previous').press('Space');
  await chapter(page, 'opening');
  await action(page, 'next').press('Enter');
  await action(page, 'next').press('Enter');
  const change = await chapter(page, 'modelChange');
  await expect(change).toContainText(/Sonnet/i);
  await expect(change).toContainText(/Opus/i);
  await action(page, 'next').press('Enter');
  await expect(await chapter(page, 'sameDay')).toContainText(copy.sameDayHint);
  expect(await sent(page, 'annualReviewPreview')).toEqual([]);
  await action(page, 'next').press('Enter');
  await chapter(page, 'preview');
  await expect.poll(() => sent(page, 'annualReviewPreview')).toMatchObject([{ command: 'annualReviewPreview', ...frame, requestId: 1, layout: 'portrait' }]);
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  await expect(origin).toBeFocused();
  await expect.poll(() => sent(page, 'annualReviewClose')).toHaveLength(1);
  expect(await state(page)).toBeUndefined();
  expect(await sent(page, 'annualReviewSave')).toEqual([]);
});

test('preview supports multi-theme and multi-style switching plus strict anonymous mode with zero leaked private fields', async ({ page }) => {
  await openCodex(page);
  const frame = await present(page, 'native-card');
  await action(page, 'preview').click();
  const preview = await chapter(page, 'preview');
  const svg = preview.locator('svg');
  await expect(svg).toBeVisible();
  await expect(svg).toContainText('2024');
  const markup = await svg.evaluate(el => el.outerHTML);
  expect(markup).not.toMatch(/private[-/]|2024-\d\d|UTC|<script|<foreignObject|\bhref=/i);
  const save = action(page, 'save');
  await expect(save).toBeDisabled();
  const accepted = { command: 'annualReviewAccepted', ...frame, previewId: 'opaque' };
  for (const invalid of [{ viewId: 'retired' }, { documentId: 'retired' }, { year: 2023 }]) {
    await post(page, { ...accepted, ...invalid });
    await expect(save).toBeDisabled();
  }
  await post(page, accepted);
  await expect(save).toBeEnabled();
  await expect(action(page, 'savePng')).toBeEnabled();
  expect(await sent(page, 'annualReviewSave')).toEqual([]);
  await save.press('Enter');
  await expect.poll(() => sent(page, 'annualReviewSave')).toEqual([
    { command: 'annualReviewSave', ...frame, previewId: 'opaque' },
  ]);
  await post(page, { ...accepted, command: 'annualReviewResult', result: 'saved' });
  // Switching theme, layout and optional section toggles requests a fresh preview and invalidates prior permission.
  await dialog(page).locator('[data-annual-theme="editorial"]').click();
  await expect(save).toBeDisabled();
  await expect.poll(async () => (await sent(page, 'annualReviewPreview')).at(-1)?.theme).toBe('editorial');
  await dialog(page).locator('[data-annual-layout="github"]').click();
  await expect.poll(async () => (await sent(page, 'annualReviewPreview')).at(-1)?.layout).toBe('github');
  await action(page, 'opt-records').uncheck();
  await expect.poll(async () => (await sent(page, 'annualReviewPreview')).at(-1)?.showRecords).toBe(false);
  await action(page, 'opt-weekday').uncheck();
  await expect.poll(async () => (await sent(page, 'annualReviewPreview')).at(-1)?.showWeekdayCadence).toBe(false);
  await action(page, 'opt-depth').uncheck();
  await expect.poll(async () => (await sent(page, 'annualReviewPreview')).at(-1)?.showWorkflowDepth).toBe(false);
  await post(page, { command: 'annualReviewAccepted', ...frame, previewId: 'full-md', markdown: '![2024](./annual-review-2024-github-editorial.svg)' });
  await expect(action(page, 'copyMarkdown')).toBeEnabled();
  await dialog(page).locator('[data-annual-layout="anonymous"]').click();
  await expect(action(page, 'copyMarkdown')).toBeDisabled();
  await post(page, { command: 'annualReviewAccepted', ...frame, previewId: 'anon-md', markdown: '![2024](./annual-review-2024.svg)' });
  await expect(action(page, 'copyMarkdown')).toBeEnabled();
  await action(page, 'copyMarkdown').click();
  await expect.poll(() => sent(page, 'annualReviewCopyMarkdown')).toEqual([
    { command: 'annualReviewCopyMarkdown', ...frame, previewId: 'anon-md' },
  ]);
  expect(JSON.stringify(await state(page))).not.toMatch(/opaque|private[-/]|<svg|Sonnet|2024-10-01/i);
});

test('changing year invalidates a card and an empty year offers no export', async ({ page }) => {
  const locale = 'zh-CN';
  await openClaude(page, { locale });
  const copy = loadLocaleBundle(locale).annualReview;
  const original = await present(page, 'old', 2024, locale);
  await action(page, 'preview').click();
  const accepted = { command: 'annualReviewAccepted', ...original, previewId: 'previous-year' };
  await post(page, accepted);
  await expect(action(page, 'save')).toBeEnabled();
  await yearSelect(page).selectOption('2025');
  await expect.poll(() => sent(page, 'annualReviewYear')).toMatchObject([{ year: 2025 }]);
  await present(page, 'current', 2025, locale);
  await chapter(page, 'opening');
  await expect(dialog(page)).toContainText(copy.partial);
  await expect(dialog(page)).toContainText(copy.through.replace('{date}', '2025-01-01'));
  await action(page, 'preview').click();
  await chapter(page, 'preview');
  await post(page, accepted);
  await expect(action(page, 'save')).toBeDisabled();
  await yearSelect(page).selectOption('2023');
  await expect.poll(() => sent(page, 'annualReviewYear')).toMatchObject([{ year: 2025 }, { year: 2023 }]);
  await present(page, 'pending', 2023, locale);
  await expect(dialog(page)).toContainText(copy.rebuilding);
  await expect(action(page, 'save')).toHaveCount(0);
  await expect(dialog(page).locator('svg')).toHaveCount(0);
  await action(page, 'retry').press('Enter');
  await expect.poll(async () => (await sent(page, 'annualReviewYear')).at(-1))
    .toMatchObject({ year: 2023, viewId: 'pending' });
  const complete = history(2023);
  complete.codex.coverage = 'complete';
  await present(page, 'empty', 2023, locale, 'review', complete);
  await expect(dialog(page)).toContainText(copy.empty);
  await expect(yearSelect(page)).toBeEnabled();
  await expect(dialog(page).locator('[data-annual="save"]:visible:enabled, [data-annual="preview"]:visible:enabled')).toHaveCount(0);
  await expect(dialog(page).locator('[data-annual-chapter="preview"] svg')).toHaveCount(0);
  await accessible(page);
  await action(page, 'close').click();
  await expect(dialog(page)).toBeHidden();
  expect(await sent(page, 'annualReviewSave')).toEqual([]);
});

test('year, chapter and reading position survive a host update and a dashboard reload', async ({ page }) => {
  await openClaude(page, { width: 360, height: 260 });
  await present(page, 'initial', 2025);
  await yearSelect(page).selectOption('2024');
  await expect.poll(() => sent(page, 'annualReviewYear')).toMatchObject([{ year: 2024 }]);
  await present(page, 'selected');
  await action(page, 'next').click();
  await action(page, 'next').click();
  await chapter(page, 'modelChange');
  await action(page, 'previous').focus();
  await expect(action(page, 'previous')).toBeFocused();
  const scroll = await dialog(page).evaluate(el => { el.scrollTop = 32; return el.scrollTop; });
  expect(scroll).toBeGreaterThan(0);
  await expect.poll(() => state(page)).toMatchObject({ year: 2024, chapter: 'modelChange', scroll });
  for (const viewId of ['updated', 'reloaded']) {
    if (viewId === 'reloaded') await page.reload();
    const saved = await state(page);
    expect(saved).toMatchObject({ year: 2024, chapter: 'modelChange', scroll });
    await present(page, viewId, saved.year);
    await chapter(page, 'modelChange');
    await expect(action(page, 'previous')).toBeFocused();
    await expect.poll(() => dialog(page).evaluate(el => el.scrollTop)).toBe(scroll);
  }
  await action(page, 'close').click();
  await expect.poll(() => state(page)).toBeUndefined();
  await present(page, 'reopened', 2024, 'en', 'reopened');
  await chapter(page, 'opening');
});

for (const [theme, locale] of [['light', 'de-DE'], ['dark', 'pt-BR'], ['highContrast', 'tr']]) {
  test('narrow annual review fits long labels and exposes keyboard controls in ' + theme, async ({ page }, testInfo) => {
    await openClaude(page, { theme, locale, width: 320, height: 640 });
    const copy = loadLocaleBundle(locale).annualReview;
    const frame = await present(page, 'narrow', 2024, locale);
    await expect(action(page, 'close')).toHaveAccessibleName(copy.close);
    await expect(action(page, 'preview')).toHaveAccessibleName(copy.preview);
    for (const kind of ['opening', 'rhythm', 'modelChange', 'sameDay', 'preview']) {
      if (kind !== 'opening') await action(page, 'next').click();
      await chapter(page, kind);
      const fits = await dialog(page).evaluate(el => {
        const rect = el.getBoundingClientRect();
        return rect.left >= -1 && rect.right <= innerWidth + 1 && el.scrollWidth <= el.clientWidth + 1 &&
          [...el.querySelectorAll('button,select,[data-annual-chapter]')].every(node =>
            !node.getClientRects().length || node.scrollWidth <= node.clientWidth + 1);
      });
      expect(fits, locale + ' / ' + kind).toBe(true);
      if (kind === 'opening') await accessible(page);
    }
    await post(page, { command: 'annualReviewAccepted', ...frame, previewId: 'narrow-preview' });
    await expect(action(page, 'save')).toBeEnabled();
    await expect(action(page, 'save')).toHaveAccessibleName(copy.save);
    await expect(dialog(page).locator(':focus')).toBeInViewport({ ratio: 1, timeout: 1200 });
    await expect(action(page, 'save')).toBeInViewport({ ratio: 1, timeout: 1200 });
    await accessible(page);
    await dialog(page).screenshot({ path: testInfo.outputPath('annual-' + theme + '-' + locale + '.png') });
    await dialog(page).evaluate(el => { el.scrollTop = el.scrollHeight; });
    expect(await dialog(page).evaluate(el => el.querySelector('svg').getBoundingClientRect().bottom <=
      el.querySelector('.annual-actions').getBoundingClientRect().top)).toBe(true);
  });
}

test('late year response cannot reopen after Escape, and sharing reset clears a suspended reading position', async ({ page }) => {
  await openClaude(page);
  const frame = await present(page, 'before');
  await yearSelect(page).selectOption('2025');
  await page.keyboard.press('Escape');
  await expect(dialog(page)).toBeHidden();
  expect(await sent(page, 'annualReviewClose')).toMatchObject([{ openingId: 'review' }]);
  await post(page, { ...frame, command: 'annualReviewPresent', openingId: 'review',
    year: 2025, viewId: 'after', html: '<p>retired</p>' });
  await expect(dialog(page)).toHaveCount(0);
  await present(page, 'new', 2024, 'en', 'second');
  await action(page, 'preview').click();
  await expect.poll(() => state(page)).toMatchObject({ chapter: 'preview' });
  await page.reload();
  await expect(dialog(page)).toBeHidden();
  await post(page, { command: 'localDataClientAction', action: 'reset-sharing-preferences', requestId: 'reset' });
  await expect.poll(() => state(page)).toBeUndefined();
});

test('a superseded save reports its result without granting permission to the new preview', async ({ page }) => {
  await openClaude(page);
  const frame = await present(page, 'replacement');
  await action(page, 'preview').press('Enter');
  await post(page, { ...frame, command: 'annualReviewRefreshedResult', result: 'stale' });
  await expect(dialog(page).locator('.annual-status')).toHaveText(loadLocaleBundle('en').annualReview.stale);
  await expect(action(page, 'save')).toBeDisabled();
  await post(page, { ...frame, command: 'annualReviewAccepted', previewId: 'new-preview' });
  await expect(action(page, 'save')).toBeEnabled();
});

test('year-to-date report presents tied months, observed days and only the anonymous totals on its card', async ({ page }, testInfo) => {
  const locale = 'zh-CN';
  await openClaude(page, { theme: 'dark', locale, width: 960, height: 1050 });
  const { annualSurface } = require('../../out/annualReview/presentation.js');
  const copy = loadLocaleBundle(locale).annualReview;
  const documentId = await page.locator('#ccu-bootstrap').evaluate(el => JSON.parse(el.textContent).documentId);
  const frame = { documentId, year: 2026, viewId: 'synthetic' };
  const days = [8, 11, 18, 11, 11, 12, 12, 12, 13, 18].flatMap((count, month) =>
    Array.from({ length: count }, (_, i) => new Date(Date.UTC(2026, month, i + 1)).toISOString().slice(0, 10)));
  const { html, highlight } = annualSurface({
    year: 2026, now: Date.parse('2026-12-12T10:00:00Z'), timeZone: 'UTC',
    claude: indexed(days.map(day => claude(day, day < '2026-07' ? 'claude-sonnet-4' : 'claude-opus-4'))),
    codex: indexed(days.slice(0, 38).map(day => codex(day))),
  }, [2026, 2025], copy, locale);
  await post(page, { command: 'annualReviewPresent', ...frame, openingId: 'sample', html });
  await expect(dialog(page)).toContainText('2026-12-12');
  for (const kind of ['opening', 'rhythm', 'modelChange', 'sameDay', 'preview']) {
    if (kind !== 'opening') await action(page, 'next').press('Enter');
    const section = await chapter(page, kind);
    if (kind === 'opening') await expect(section).toContainText('126');
    if (kind === 'rhythm') await expect(section.locator('.annual-peak b')).toHaveText(['18', '18']);
    if (kind === 'sameDay') await expect(section).toContainText('38');
    if (kind === 'preview') {
      await post(page, { command: 'annualReviewAccepted', ...frame, previewId: 'preview' });
      await expect(action(page, 'save')).toBeEnabled();
      await expect(action(page, 'peaks')).toBeChecked();
      await expect(section.locator('svg')).not.toContainText('2026-12-12');
      await section.locator('svg').screenshot({ path: testInfo.outputPath('annual-zh-card.png') });
    }
    await dialog(page).screenshot({ path: testInfo.outputPath('annual-zh-' + kind + '.png') });
    if (kind === 'preview') {
      // Switch to strict anonymous mode, verify peaks default off and opt-in shows tied months.
      await dialog(page).locator('[data-annual-layout="anonymous"]').click();
      await expect(action(page, 'peaks')).not.toBeChecked();
      await action(page, 'peaks').check();
      await expect(action(page, 'save')).toBeDisabled();
      await expect.poll(async () => (await sent(page, 'annualReviewPreview')).at(-1)?.includePeaks).toBe(true);
      await post(page, { command: 'annualReviewAccepted', ...frame, includePeaks: true, svg: highlight(), previewId: 'with-months' });
      await expect(section.locator('svg:visible')).toContainText('3月');
      await expect(section.locator('svg:visible')).toContainText('10月');
      await section.locator('svg:visible').screenshot({ path: testInfo.outputPath('review-zh-peaks.png') });
      expect(JSON.stringify(await state(page))).not.toMatch(/peaks|2026-|with-months|includePeaks/i);
      await action(page, 'previous').click();
      await action(page, 'preview').click();
      await expect(action(page, 'save')).toBeDisabled();
      await expect(action(page, 'peaks')).not.toBeChecked();
      await expect.poll(async () => (await sent(page, 'annualReviewPreview')).at(-1)).toMatchObject({
        layout: 'anonymous',
        showPeakMonths: false,
      });
      expect((await sent(page, 'annualReviewPreview')).at(-1)?.includePeaks).toBeUndefined();
    }
  }
});

test('month detail survives reload, returns to the originating bar, and never enters the preview', async ({ page }, testInfo) => {
  const locale = 'zh-CN';
  await openClaude(page, { locale, width: 420, height: 560, theme: 'light' });
  await present(page, 'before', 2024, locale);
  await action(page, 'next').press('Enter');
  const month = dialog(page).locator('button[data-month="6"]');
  await expect(month).toHaveAccessibleName(/6月|六月/);
  await expect(dialog(page).locator('button[data-month="5"]')).toHaveCount(0);
  await month.focus();
  const scroll = await dialog(page).evaluate(el => el.scrollTop);
  await month.press('Enter');
  const detail = dialog(page).locator('[data-annual-dates="6"]:visible');
  await expect(detail.locator('time')).toHaveCount(2);
  await expect(detail.locator('time').last()).toHaveAttribute('datetime', '2024-06-30');
  await expect(detail).toContainText('使用工具数');
  await expect(action(page, 'back').filter({ visible: true })).toBeFocused();
  await expect.poll(() => state(page)).toMatchObject({ year: 2024, chapter: 'rhythm', month: 6 });
  expect(JSON.stringify(await state(page))).not.toMatch(/2024-06|2024-03|private/);
  await dialog(page).screenshot({ path: testInfo.outputPath('review-zh-dates.png') });
  await accessible(page);
  await page.reload();
  await present(page, 'reloaded', 2024, locale);
  await expect(detail).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(month).toBeFocused();
  await expect.poll(() => dialog(page).evaluate(el => el.scrollTop)).toBe(scroll);
  await month.press('Space');
  await action(page, 'back').filter({ visible: true }).press('Enter');
  await expect(month).toBeFocused();
  await action(page, 'preview').press('Enter');
  await expect(dialog(page).locator('svg')).not.toContainText('2024-06');
  await dialog(page).locator('[data-annual-layout="anonymous"]').click();
  await expect(action(page, 'peaks')).toBeHidden();
  await action(page, 'previous').press('Enter');
  await chapter(page, 'rhythm');
  await expect(month).toBeFocused();
});

test('save cancellation, failure, rapid clicks and switching year never revive an old authorization', async ({ page }) => {
  await openClaude(page);
  const frame = await present(page, 'save');
  await action(page, 'preview').click();
  const accepted = { command: 'annualReviewAccepted', ...frame, previewId: 'one' };
  await post(page, accepted);
  const save = action(page, 'save');
  await save.evaluate(el => { el.click(); el.click(); });
  await expect.poll(() => sent(page, 'annualReviewSave')).toHaveLength(1);
  const copy = loadLocaleBundle('en').annualReview;
  for (const [result, expected] of [['cancelled', copy.cancelled], ['failed', copy.saveFailed]]) {
    await post(page, { ...accepted, command: 'annualReviewResult', result });
    await expect(dialog(page).locator('.annual-status')).toHaveText(expected);
    await expect(save).toBeEnabled();
    await save.click();
  }
  await yearSelect(page).selectOption('2025');
  await post(page, accepted);
  await expect(save).toBeDisabled();
  await expect(dialog(page).locator('svg:visible')).toHaveCount(0);
  await present(page, 'switch', 2025);
  await yearSelect(page).selectOption('2024');
  await present(page, 'return', 2024);
  await action(page, 'preview').click();
  await post(page, accepted);
  await expect(save).toBeDisabled();
});

test('preview return preserves its month across document replacement', async ({ page }) => {
  await openClaude(page);
  const frame = await present(page, 'detail');
  await action(page, 'next').click();
  await dialog(page).locator('button[data-month="6"]').click();
  await action(page, 'preview').press('Enter');
  await page.reload();
  await present(page, 'restored', frame.year);
  await chapter(page, 'preview');
  await action(page, 'previous').press('Enter');
  await expect(dialog(page).locator('[data-annual-dates="6"]')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(dialog(page).locator('button[data-month="6"]')).toBeFocused();
});

test('all supported languages fit a narrow private calendar and forget the opt-in after refresh', async ({ page }, testInfo) => {
  await openClaude(page, { width: 320, height: 640, theme: 'highContrast' });
  const { annualSurface } = require('../../out/annualReview/presentation.js');
  const documentId = await page.locator('#ccu-bootstrap').evaluate(el => JSON.parse(el.textContent).documentId);
  const days = Array.from({ length: 12 }, (_, month) =>
    claude(new Date(Date.UTC(2024, month, 1)).toISOString().slice(0, 10)));
  for (const locale of require('../../out/i18n.js').SUPPORTED_LANGUAGES) {
    const copy = loadLocaleBundle(locale).annualReview;
    const { html, highlight } = annualSurface({ ...period, claude: indexed(days) }, [2024], copy, locale);
    const frame = { documentId, year: 2024, viewId: locale };
    const show = { ...frame, command: 'annualReviewPresent', html, openingId: locale };
    await post(page, show);
    await action(page, 'next').click();
    const review = dialog(page);
    await expect(review.locator('[data-month]')).toHaveCount(12);
    expect(await review.evaluate(el => el.scrollWidth <= el.clientWidth + 1), locale).toBe(true);
    await review.locator('[data-month="12"]').press('Enter');
    await expect(review.locator('time:visible')).toHaveAttribute('datetime', '2024-12-01');
    await action(page, 'preview').click();
    await review.locator('[data-annual-layout="anonymous"]').click();
    await action(page, 'peaks').check();
    const accepted = { command: 'annualReviewAccepted', ...frame, includePeaks: true, svg: highlight(), previewId: locale };
    await post(page, accepted);
    await expect(action(page, 'save')).toBeEnabled();
    await expect(review.locator('svg')).toContainText(copy.peakMonths);
    const fits = await review.locator('svg').evaluate(el => {
      const { width, height } = el.viewBox.baseVal;
      return [...el.querySelectorAll('text')].every(node => {
        const box = node.getBBox();
        return box.x > 0 && box.x + box.width < width && box.y > 0 && box.y + box.height < height;
      });
    });
    expect(fits, locale).toBe(true);
    if (locale === 'de-DE') {
      await review.screenshot({ path: testInfo.outputPath('review-de-narrow.png') });
      await accessible(page);
    }
    await post(page, { ...show, viewId: locale + '-refresh' });
    await expect(action(page, 'peaks')).not.toBeChecked();
    await expect.poll(async () => (await sent(page, 'annualReviewPreview')).at(-1)).toMatchObject({
      layout: 'anonymous',
      showPeakMonths: false,
    });
    expect((await sent(page, 'annualReviewPreview')).at(-1)?.includePeaks).toBeUndefined();
    await post(page, accepted);
    await expect(action(page, 'save')).toBeDisabled();
    await action(page, 'close').click();
    expect(await state(page)).toBeUndefined();
  }
});

for (const provider of ['claude', 'codex', 'compare']) {
  test('sharing shortcut opens and returns to its original location for ' + provider, async ({ page }, testInfo) => {
    if (provider === 'compare') await openCompare(page, { locale: 'zh-CN' });
    else {
      if (provider === 'claude') await openClaude(page, { claudeOnly: true, locale: 'zh-CN', width: 720 });
      else await openCodex(page, { codexOnly: true, locale: 'zh-CN', width: 480 });
      await openOverviewRange(page, 'all');
    }
    const opener = page.locator('[data-action="openAnnualReview"]:visible');
    await expect(opener).toHaveCount(1);
    await expect(opener).toHaveAccessibleName('年度报告');
    const selector = page.locator('#sharingTemplate');
    const prior = await selector.count() ? await selector.inputValue() : null;
    await opener.focus();
    await opener.locator('..').screenshot({ path: testInfo.outputPath('entry-' + provider + '.png') });
    await opener.press('Enter');
    await expect.poll(() => sent(page, 'annualReviewOpen')).toHaveLength(1);
    const frame = await present(page, 'shortcut', 2024, 'zh-CN');
    expect((await sent(page, 'annualReviewOpen'))[0]).toEqual({ command: 'annualReviewOpen', documentId: frame.documentId });
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    if (prior) await expect(selector).toHaveValue(prior);
  });
}

test('refresh restores non-sensitive selections and never reverses unchecked spend across refreshes', async ({ page }) => {
  await openClaude(page);
  await present(page, 'initial', 2024);
  await action(page, 'preview').click();
  await chapter(page, 'preview');
  await dialog(page).locator('[data-annual-theme="editorial"]').click();
  await action(page, 'opt-estimate').uncheck();
  await action(page, 'opt-records').uncheck();
  await expect.poll(async () => (await sent(page, 'annualReviewPreview')).at(-1)).toMatchObject({
    theme: 'editorial',
    layout: 'portrait',
    showEstimate: false,
    showRecords: false,
  });

  // Refresh while estimate temporarily unavailable (unpriced), then refresh again when estimate returns.
  const unpriced = {
    ...period,
    year: 2024,
    claude: indexed([claude('2024-06-30', 'unknown'), claude('2024-03-01', 'unknown')]),
  };
  await present(page, 'unpriced-refresh', 2024, 'en', 'review', unpriced);
  await chapter(page, 'preview');
  await expect.poll(async () => (await sent(page, 'annualReviewPreview')).at(-1)).toMatchObject({
    viewId: 'unpriced-refresh',
    theme: 'editorial',
    layout: 'portrait',
    showEstimate: false,
    showRecords: false,
  });

  await present(page, 'restored-refresh', 2024);
  await chapter(page, 'preview');
  await expect(action(page, 'opt-estimate')).not.toBeChecked();
  await expect(action(page, 'opt-records')).not.toBeChecked();
  await expect.poll(async () => (await sent(page, 'annualReviewPreview')).at(-1)).toMatchObject({
    viewId: 'restored-refresh',
    theme: 'editorial',
    layout: 'portrait',
    showEstimate: false,
    showRecords: false,
  });
});
