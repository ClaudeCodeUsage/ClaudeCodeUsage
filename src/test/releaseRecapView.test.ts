import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { releaseStyles, renderReleaseView } from '../releaseRecap/view';
import { releaseCopy } from '../releaseRecap/copy';
import { calculateVersionRange } from '../releaseRecap/range';
import { projectActivity } from '../releaseRecap/story';
import { makePreview } from '../releaseRecap/share';

const harness = readFileSync('tests/ui/support/render-harness.cjs', 'utf8');
const themes = new Function(harness.slice(harness.indexOf('const THEMES = {'), harness.indexOf('function settingsStore('))
  + ';return THEMES;')();
test('all credits stylesheet variables are registered in each VS Code harness theme', () => {
  const vars = [...releaseStyles.matchAll(/var\(\s*(--vscode-[\w-]+)/g)].map(m => m[1]);
  assert.ok(vars.length > 5);
  for (const theme of ['light', 'dark', 'highContrast']) {
    for (const key of vars) assert.ok(themes[theme].includes(key + ':'), theme + ' ' + key);
  }
});

test('only a separate preview shows save controls, precisely the accepted SVG and Markdown, without private dates', () => {
  const copy = releaseCopy('zh-CN');
  const range = calculateVersionRange({ kind: 'lightweight', timeMs: 0 },
    { kind: 'annotated', timeMs: 987654321 }, { startOnly: 0, endOnlyMs: [100] }, 'Asia/Shanghai');
  const activity = projectActivity(range);
  const input = { copy, locale: 'zh-CN', range, activity, names: {}, token: 'a'.repeat(32) };
  const page = renderReleaseView(input);
  assert.match(page, /default-src 'none'/);
  assert.doesNotMatch(page, /unsafe-inline|unsafe-eval|onclick=|复制 Markdown|保存静态卡/);
  for (const label of [copy.tagger, copy.committer, copy.noActivity, copy.play, 'Asia/Shanghai']) assert.ok(page.includes(label));
  const preview = makePreview(range, activity, copy)!;
  const share = renderReleaseView(input, preview);
  assert.ok(share.includes(copy.copyMarkdown) && share.includes(copy.saveCard));
  assert.ok(share.includes(preview.svg) && share.includes(preview.markdown.replace(/>/g, '&gt;')));
  assert.doesNotMatch(share, /Asia\/Shanghai|1970-/);
});
