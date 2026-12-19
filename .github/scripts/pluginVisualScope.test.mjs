import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root = new URL('../../', import.meta.url);
const policy = name => readFileSync(fileURLToPath(new URL(name, root)), 'utf8');

test('visual policy preserves plugin interaction scope and restrained analysis', () => {
  const en = policy('AGENTS.md');
  const zh = policy('AGENTS.zh-CN.md');
  assert.match(en, /### Plugin-scoped visual changes/);
  assert.match(en, /Preserve existing navigation, tabs, interactions and compact plugin density/);
  assert.match(en, /Claude content analysis is the baseline for Codex advice/);
  assert.match(en, /Do not reuse achievement artwork, rank ornaments or decorative mascots/);
  assert.match(en, /separate future opt-in/);
  assert.match(zh, /### 插件范围内的视觉优化/);
  assert.match(zh, /保留现有导航、标签页、交互方式和紧凑插件密度/);
  assert.match(zh, /以现有 Claude 内容分析为 Codex 优化建议的对齐基准/);
  assert.match(zh, /不得复用成就插画、等级饰件或装饰性吉祥物/);
  assert.match(zh, /未来单独的可选方案/);
});

test('README policy separates concise release summaries from engineering detail', () => {
  assert.match(policy('AGENTS.md'), /README release summaries follow the existing minor-version What's New format/);
  assert.match(policy('AGENTS.md'), /Detailed rules, storage contracts and verification belong in linked documentation/);
  assert.match(policy('AGENTS.zh-CN.md'), /README 版本概要沿用既有按 minor 版本组织的 What's New 格式/);
  assert.match(policy('AGENTS.zh-CN.md'), /详细规则、存储约定和验证证据放入所链接的文档/);
});

test('product policy prioritizes restrained usage statistics and optional extras', () => {
  const en = policy('AGENTS.md').replace(/\s+/g, ' ');
  const zh = policy('AGENTS.zh-CN.md').replace(/\s+/g, ' ');
  assert.match(en, /pure, restrained geek aesthetic/);
  assert.match(en, /Unrelated new extras default off/);
  assert.match(en, /usage habits need an optional switch/);
  assert.match(en, /documentation changes do not silently change shipped defaults/);
  assert.match(zh, /纯粹、克制的极客风/);
  assert.match(zh, /无关的新增附加功能默认关闭/);
  assert.match(zh, /可选开关并保留熟悉路径/);
});

test('product taste and full-surface automated acceptance rules stay synchronized in AGENTS docs', () => {
  const en = policy('AGENTS.md').replace(/\s+/g, ' ');
  const zh = policy('AGENTS.zh-CN.md').replace(/\s+/g, ' ');
  assert.match(en, /### Product taste and restraint/);
  assert.match(en, /free of rating\/star nag footers/);
  assert.match(en, /Annual Review, and Release Recap belong inside the Sharing Workspace/);
  assert.match(en, /### Full-surface visual, interactive, lifecycle, and performance acceptance/);
  assert.match(en, /Never call `window\.confirm\(\)`, `window\.alert\(\)`, or `window\.prompt\(\)`/);
  assert.match(en, /Zero-churn performance gate/);
  assert.match(zh, /### 产品品味与克制规约/);
  assert.match(zh, /不得反复挂载评分／点 Star/);
  assert.match(zh, /集中放在「分享工作台」内的显眼位置/);
  assert.match(zh, /### 全量视觉、交互、生命周期与性能自动验收/);
  assert.match(zh, /严禁在 webview 客户端代码中调用 `window\.confirm\(\)`/);
  assert.match(zh, /零抖动性能门禁/);
});

test('issue templates cover all three providers and current v2.6 surfaces', () => {
  const bug = policy('.github/ISSUE_TEMPLATE/bug_report.yml');
  const feature = policy('.github/ISSUE_TEMPLATE/feature_request.yml');
  const question = policy('.github/ISSUE_TEMPLATE/question.yml');
  for (const form of [bug, feature, question]) {
    assert.match(form, /Antigravity \(Beta\)/);
    assert.match(form, /Multiple providers/);
  }
  assert.match(bug, /Annual Review/);
  assert.match(bug, /Project History/);
  assert.match(bug, /Sidebar Companion/);
  assert.match(bug, /Custom model pricing/);
  assert.match(feature, /id: surface/);
});

test('webview client code never calls blocked browser modal dialogs (confirm/alert/prompt)', () => {
  const clientDirUrl = new URL('src/webview/client/', root);
  for (const name of readdirSync(fileURLToPath(clientDirUrl))) {
    if (!/\.(js|ts)$/.test(name)) continue;
    const text = readFileSync(fileURLToPath(new URL(name, clientDirUrl)), 'utf8');
    assert.doesNotMatch(
      text,
      /\b(?:window|globalThis)\.(?:confirm|alert|prompt)\s*\(/,
      `${name} must use native VS Code host dialogs instead of browser confirm/alert/prompt`,
    );
  }
});
