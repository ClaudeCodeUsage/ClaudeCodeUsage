import AxeBuilder from '@axe-core/playwright';
import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { renderReleaseView } = require('../../out/releaseRecap/view');
const { releaseCopy } = require('../../out/releaseRecap/copy');
const { makePreview } = require('../../out/releaseRecap/share');
const harness = readFileSync('tests/ui/support/render-harness.cjs', 'utf8');
const themes = new Function(harness.slice(harness.indexOf('const THEMES = {'), harness.indexOf('function settingsStore('))
  + ';return THEMES;')();

const range = {
  startSource: 'committer', endSource: 'tagger', timeZone: 'UTC', direction: 'forward',
  commitCount: 42, commitDays: 12, window: { kind: 'overlap', startDayKey: '2026-03-01', endDayKey: '2026-03-20',
    lastTouched: '2026-03-20', fullDays: { startDayKey: '2026-03-02', endDayKey: '2026-03-19' } },
};
const activity = { status: 'observed', activeDays: 8, boundaryDays: 0, partial: false,
  tools: [{ provider: 'claude', days: 6 }, { provider: 'codex', days: 4 }] };
const token = 'a'.repeat(32);
async function render(page, locale = 'zh-CN', theme = 'dark', share = false, names = {}, { namesChanged = false, sample = activity } = {}) {
  const copy = releaseCopy(locale);
  const preview = share ? makePreview(range, sample, copy, names) : undefined;
  const doc = renderReleaseView({ range, activity: sample, token, locale, copy, names, namesChanged }, preview);
  const saved = await page.evaluate(() => window.saved);
  await page.goto('about:blank');
  await page.evaluate(state => {
    window.saved = state;
    window.messages = [];
    window.acquireVsCodeApi = () => ({
      getState: () => window.saved, setState: state => window.saved = state,
      postMessage: msg => window.messages.push(msg),
    });
  }, saved);
  await page.setContent(doc.replace('</style>', themes[theme] + '</style>'));
  await expect.poll(() => page.evaluate(() => window.messages[0]?.action)).toBe('ready');
}

test('explicit playback pauses, survives update and reload, resets to equivalent static credits', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await render(page);
  await expect(page.locator('dd')).toHaveCount(5);
  await page.getByRole('button', { name: '播放片尾' }).press('Enter');
  await page.getByRole('button', { name: '暂停' }).click();
  for (let i = 0; i < 2; i++) {
    await render(page);
    await expect(page.getByRole('button', { name: '继续' })).toBeFocused();
  }
  await page.getByRole('button', { name: '继续' }).click();
  await page.getByRole('button', { name: '静态版' }).click();
  await expect(page.getByRole('button', { name: '播放片尾' })).toBeVisible();
  await expect(page.locator('dd')).toHaveCount(5);
  await page.getByRole('button', { name: '预览分享内容' }).click();
  expect(await page.evaluate(() => window.messages.at(-1))).toEqual({ action: 'preview', token });
});

test('reduced motion, narrow layouts, long labels, light, dark and high contrast', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 600 });
  for (const locale of ['zh-CN', 'de-DE', 'en', 'tr', 'pt-BR', 'ja', 'id', 'ko', 'zh-TW', 'fr']) {
    const c = releaseCopy(locale);
    for (const theme of ['light', 'dark', 'highContrast']) {
      await render(page, locale, theme, false, { credits: 'Long Contributor Name' });
      await expect(page.getByText(c.reduced)).toBeVisible();
      await expect(page.locator('#play')).toBeDisabled();
      expect(await page.evaluate(() => [...document.querySelectorAll('body,main,button,dd,dt')]
        .every(e => e.scrollWidth <= e.clientWidth + 1))).toBeTruthy();
    }
    await render(page, locale, 'light', true, { credits: 'Long Contributor Name' });
    await page.getByRole('button', { name: c.copyMarkdown }).click();
    expect(await page.evaluate(() => window.messages.at(-1))).toEqual({ action: 'copy', token });
    expect(await page.evaluate(() => document.body.scrollWidth)).toBeLessThanOrEqual(320);
  }
});
test('the credits group tools under one label and keep the desktop reading order on a 402px Chinese panel', async ({ page }) => {
  await page.setViewportSize({ width: 402, height: 862 });
  await render(page);
  await expect(page.getByText('同期工具', { exact: true })).toHaveCount(1);
  const first = await page.locator('dt').first().boundingBox();
  const value = await page.locator('dd').first().boundingBox();
  expect(first.y).toBe(value.y);
  await expect(page.getByText('Codex · 4 天', { exact: true })).toBeVisible();
});

test('switching to reduced motion mid-play shows the full static list and releases the animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await render(page);
  await page.locator('#play').click();
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(1);
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await expect(page.locator('#play')).toBeDisabled();
  await expect.poll(() => page.evaluate(() => document.getAnimations().length)).toBe(0);
  await expect(page.getByText('Claude Code (推定) · 6 天', { exact: true })).toBeVisible();
});

const playback = page => page.evaluate(() => {
  const [animation] = document.getAnimations();
  return animation ? {
    state: animation.playState,
    position: animation.currentTime / animation.effect.getTiming().duration,
  } : null;
});

test('resizing preserves the running or paused position, hiding and previewing never restart playback', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await render(page);
  const play = page.locator('#play');
  await play.press('Space');
  await page.evaluate(() => {
    const [animation] = document.getAnimations();
    animation.currentTime = animation.effect.getTiming().duration * .4;
  });
  await page.setViewportSize({ width: 390, height: 712 });
  await expect.poll(async () => (await playback(page))?.state).toBe('running');
  expect((await playback(page)).position).toBeGreaterThanOrEqual(.39);
  await play.press('Enter');
  const paused = await playback(page);
  expect(paused.state).toBe('paused');
  await page.setViewportSize({ width: 980, height: 616 });
  await page.waitForFunction(() => innerWidth === 980);
  await expect(play).toHaveText('继续');
  expect((await playback(page)).position).toBeCloseTo(paused.position, 2);
  await play.press('Space');
  await page.evaluate(() => {
    Object.defineProperty(document, 'hidden', { value: true, configurable: true });
    document.dispatchEvent(new Event('visibilitychange'));
    delete document.hidden;
    document.dispatchEvent(new Event('visibilitychange'));
  });
  await expect(play).toHaveText('继续');
  const hidden = await playback(page);
  await page.locator('#preview').press('Enter');
  await render(page, 'zh-CN', 'dark', true);
  await page.locator('#back').press('Space');
  await render(page);
  await expect(page.locator('#preview')).toBeFocused();
  await expect(play).toHaveText('继续');
  expect((await playback(page)).position).toBeCloseTo(hidden.position, 2);
  await page.locator('#static').press('Space');
  expect(await playback(page)).toBeNull();
});

test('static reading and disclosure state survive preview scroll and reload without persisting private labels', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 570 });
  const names = { project: 'Example Project', credits: 'Ada Li' };
  await render(page, 'zh-CN', 'light', false, names);
  const details = page.locator('details');
  await page.locator('summary').press('Enter');
  await expect(details).toHaveAttribute('open', '');
  await expect(details).toContainText('2026-03-02');
  await expect(details).toContainText('2026-03-19');
  await expect(details).toContainText('缓存');
  await page.locator('main').evaluate(el => el.scrollTop = 145);
  await page.locator('#preview').press('Space');
  await render(page, 'zh-CN', 'light', true, names);
  const previewOffset = await page.locator('main').evaluate(el => {
    el.scrollTop = 65;
    return el.scrollTop;
  });
  expect(previewOffset).toBeGreaterThan(0);
  await page.locator('#back').press('Enter');
  for (let i = 0; i < 2; i++) {
    await render(page, 'zh-CN', 'light', false, names);
    await expect(details).toHaveAttribute('open', '');
    await expect(page.locator('#preview')).toBeFocused();
    expect(await page.locator('main').evaluate(el => el.scrollTop)).toBe(145);
    expect(JSON.stringify(await page.evaluate(() => window.saved))).not.toMatch(/Example|Ada|2026|Claude|a{32}/);
  }
  await page.locator('#preview').press('Space');
  await render(page, 'zh-CN', 'light', true, names);
  await expect(page.locator('#back')).toBeFocused();
  expect(await page.locator('main').evaluate(el => el.scrollTop)).toBe(previewOffset);
  await page.locator('#back').press('Enter');
  await render(page, 'zh-CN', 'light', false, names);
  await page.locator('#names').press('Enter');
  await render(page, 'zh-CN', 'light', false, {}, { namesChanged: true });
  expect(await page.evaluate(() => window.saved.preview)).toBeUndefined();
  await page.locator('#preview').press('Enter');
  await render(page, 'zh-CN', 'light', true);
  expect(await page.locator('main').evaluate(el => el.scrollTop)).toBe(0);
});

test('title and closing note stay in frame, finishing restores the static list', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await render(page);
  await page.locator('#play').press('Enter');
  await expect(page.locator('h1')).toBeInViewport({ ratio: .97 });
  await page.evaluate(() => {
    const [animation] = document.getAnimations();
    animation.pause();
    animation.currentTime = animation.effect.getTiming().duration * .999;
  });
  await expect(page.getByText(releaseCopy('zh-CN').scope)).toBeInViewport({ ratio: .95 });
  await page.evaluate(() => document.getAnimations()[0].finish());
  await expect(page.locator('#play')).toHaveText('播放片尾');
  await expect(page.locator('dd')).toHaveCount(5);
});

test('keyboard and accessibility tree expose the same values and labels on both surfaces', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  for (const share of [false, true]) {
    await render(page, 'zh-CN', 'dark', share);
    const tree = await page.locator('body').ariaSnapshot();
    expect(tree).toContain(share ? '复制 Markdown' : '播放片尾');
    expect(tree).toContain('Codex');
    if (!share) {
      expect(tree).toContain('AI 活动统计范围');
      await page.keyboard.press('Tab');
      await expect(page.locator('#range')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.locator('main')).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.locator('summary')).toBeFocused();
      await page.keyboard.press('Space');
      await expect(page.locator('details')).toHaveAttribute('open', '');
    }
    const results = await new AxeBuilder({ page }).analyze();
    expect(results.violations.map(v => [v.id, v.nodes.map(n => n.target)])).toEqual([]);
  }
});

test('public aliases stay within the SVG in all locales and share exactly the previewed text', async ({ page }) => {
  const names = { project: 'WWWWWWWWWWWWWWWWWWWWWWW', start: 'v20.4', end: 'v21.0', credits: 'W'.repeat(17) + ' ' + 'W'.repeat(18) };
  for (const locale of ['zh-CN', 'de-DE', 'en', 'tr', 'pt-BR', 'ja', 'id', 'ko', 'zh-TW', 'fr']) {
    await render(page, locale, 'light', true, names);
    const { svg, markdown } = makePreview(range, activity, releaseCopy(locale), names);
    expect(await page.locator('pre').textContent()).toEqual(markdown);
    expect(await page.locator('svg desc').textContent()).toContain(names.credits);
    expect(svg).not.toMatch(/L116 8/);
    if (locale === 'en') {
      expect(await page.locator('svg text').allTextContents()).toContain('Claude Code (Inferred) · 6 d');
    }
    const cropped = await page.locator('svg text').evaluateAll(labels => labels.filter(label => {
      const box = label.getBBox();
      return box.x < 8 || box.x + box.width > 952;
    }).map(label => label.textContent));
    expect(cropped, locale).toEqual([]);
  }
});

test('keyboard focus on the range cannot land behind the rolling viewport', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 580 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await render(page, 'de-DE', 'light');
  await page.locator('#play').press('Enter');
  await page.keyboard.press('Shift+Tab');
  await expect(page.locator('summary')).toBeFocused();
  await expect(page.locator('summary')).toBeInViewport({ ratio: .98, timeout: 1000 });
  await page.keyboard.press('Space');
  await expect(page.locator('details')).toHaveAttribute('open', '');
  await expect(page.locator('main')).not.toHaveClass('rolling');
});

test('the VS Code reduce-motion class takes effect live and preserves the static reading position', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 570 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await render(page, 'de-DE', 'light', false, { project: 'Example Project', credits: 'Ada Li' });
  await page.locator('main').evaluate(el => el.scrollTop = 125);
  await page.locator('#play').press('Enter');
  await page.evaluate(() => document.body.classList.add('vscode-reduce-motion'));
  await expect(page.locator('#play')).toBeDisabled();
  expect(await playback(page)).toBeNull();
  expect(await page.locator('main').evaluate(el => el.scrollTop)).toBe(125);
  await page.evaluate(() => document.body.classList.remove('vscode-reduce-motion'));
  await expect(page.locator('#play')).toBeEnabled();
  expect(await playback(page)).toBeNull();
});

test('a narrow German recap keeps the collapsed date range above the fixed controls', async ({ page }) => {
  await page.setViewportSize({ width: 350, height: 730 });
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await render(page, 'de-DE', 'light', false, {}, { sample: { ...activity, partial: true } });
  await expect(page.locator('summary')).toBeInViewport({ ratio: .99, timeout: 1000 });
  await page.locator('summary').press('Space');
  await page.locator('main').press('End');
  await expect(page.locator('details p').last()).toBeInViewport({ ratio: .98 });
});
