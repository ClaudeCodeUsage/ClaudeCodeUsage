import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { I18n } from '../i18n';
import type { UsageData } from '../types';

class Markdown {
  value = '';
  isTrusted?: true | { enabledCommands: readonly string[] };
  supportThemeIcons = false;
  supportHtml = false;

  appendMarkdown(value: string): this {
    this.value += value;
    return this;
  }
}

interface RecordedItem {
  text?: string;
  tooltip?: string | Markdown;
  visible: boolean;
}

type Manager = import('../statusBar').StatusBarManager;

let items: RecordedItem[];
const loader = require('node:module');
const originalLoad = loader._load;
loader._load = function (name: string, ...args: unknown[]): unknown {
  if (name !== 'vscode') return originalLoad.call(this, name, ...args);
  return {
    MarkdownString: Markdown,
    ThemeColor: class {},
    StatusBarAlignment: { Right: 2 },
    window: {
      createStatusBarItem() {
        const item = {
          visible: false,
          show() { this.visible = true; },
          hide() { this.visible = false; },
          dispose() {},
        };
        items.push(item);
        return item;
      },
    },
  };
};
let StatusBarManager: new () => Manager;
try {
  StatusBarManager = require('../statusBar').StatusBarManager;
} finally {
  loader._load = originalLoad;
}

const usage: UsageData = {
  totalCost: 1.25,
  totalInputTokens: 1000,
  totalOutputTokens: 500,
  totalCacheCreationTokens: 0,
  totalCacheReadTokens: 0,
  costBreakdown: { input: 0.50, output: 0.75, cacheRead: 0, cacheWrite: 0 },
  messageCount: 5,
  modelBreakdown: {},
};
const allowedCommands = [
  'claudeCodeUsage.refresh',
  'claudeCodeUsage.switchStatusBarProvider',
  'claudeCodeUsage.refreshAllQuotas',
  'claudeCodeUsage.openDashboardSettings',
];

function manager(): Manager {
  items = [];
  I18n.setLanguage('en');
  const statusBar = new StatusBarManager();
  statusBar.updateUsageData(usage);
  return statusBar;
}

function tooltip(index = 0): Markdown {
  const value = items[index].tooltip;
  assert.ok(value instanceof Markdown);
  return value;
}

test('the default and disabling both options restore the untrusted static tooltip', () => {
  const statusBar = manager();
  const before = tooltip();
  assert.equal(before.isTrusted, undefined);
  assert.doesNotMatch(before.value, /command:/);
  statusBar.setHoverOptions({ quickActions: true, multiProvider: true });
  assert.notEqual(tooltip().value, before.value);
  statusBar.setHoverOptions({ quickActions: false, multiProvider: false });
  assert.equal(tooltip().isTrusted, undefined);
  assert.equal(tooltip().value, before.value);
});

const injection = 'x](command:claudeCodeUsage.refresh)<img src=x>*_\n| end';

test('quick actions allow only the four intended commands and encode provider arguments as JSON', () => {
  const statusBar = manager();
  statusBar.setMultiProviderSummary([
    { provider: 'claude', name: 'Claude' },
    { provider: 'codex', name: 'Codex' },
    { provider: 'antigravity', name: injection },
  ]);
  statusBar.setHoverOptions({ quickActions: true, multiProvider: false });
  const md = tooltip();
  assert.deepEqual(md.isTrusted, { enabledCommands: allowedCommands });
  assert.match(md.value, /↻ Refresh/);
  assert.match(md.value, /⚡ Refresh Quota/);
  assert.match(md.value, /⚙ Settings/);
  assert.match(md.value, /&lt;img/);
  assert.doesNotMatch(md.value, /<img|\[x\]\(command:/);
  assert.doesNotMatch(md.value, /Core tokens/);
  const uris = [...md.value.matchAll(/\((command:[^)]+)\)/g)].map((match) => new URL(match[1]));
  assert.equal(uris.length, 6);
  assert.deepEqual([...new Set(uris.map((uri) => uri.pathname))], allowedCommands);
  assert.deepEqual(uris.filter((uri) => uri.search).map((uri) => JSON.parse(decodeURIComponent(uri.search.slice(1)))),
    [['claude'], ['codex'], ['antigravity']]);
  assert.match(md.value, /command:claudeCodeUsage\.switchStatusBarProvider\?%5B%22claude%22%5D/);
});

test('the side-by-side summary is independent, includes only supplied providers, and escapes every cell', () => {
  const statusBar = manager();
  statusBar.setHoverOptions({ quickActions: false, multiProvider: true });
  const providers = [
    { provider: 'claude', name: 'Claude', todayCost: '$2.25', coreTokens: '850', remainingQuota: '75%', eta: '46m' },
    { provider: 'antigravity', name: injection, todayCost: injection, coreTokens: injection, remainingQuota: injection, eta: injection },
  ] as const;
  statusBar.setMultiProviderSummary(providers);
  const md = tooltip();
  assert.equal(md.isTrusted, undefined);
  assert.match(md.value, /\| Today \| Claude \| x/);
  assert.match(md.value, /\| Core tokens \| 850 \|/);
  assert.match(md.value, /\| Remaining quota \| 75% \|/);
  assert.match(md.value, /\| 5-hour cap ETA \| 46m \|/);
  assert.doesNotMatch(md.value, /Codex|<img|\]\(command:|\*_\n\| end/);
  assert.equal([...md.value.matchAll(/&lt;img/g)].length, 5);
  for (const code of [93, 40, 42, 95, 124]) assert.ok(md.value.includes(`&#${code};`));
  statusBar.setMultiProviderSummary(providers.map((provider) => ({ ...provider })));
  assert.equal(tooltip(), md, 'an unchanged projection should not redraw the hover');
});

test('quick actions distinguish the active provider as it changes', () => {
  const statusBar = manager();
  statusBar.setMultiProviderSummary([
    { provider: 'claude', name: 'Claude' },
    { provider: 'codex', name: 'Codex' },
  ]);
  statusBar.setHoverOptions({ quickActions: true, multiProvider: false });
  assert.match(tooltip().value, /\*\*\[Claude\]\(command:[^)]+\)\*\*/);
  assert.doesNotMatch(tooltip().value, /\*\*\[Codex\]/);

  statusBar.setProvider('codex');
  assert.match(tooltip().value, /\*\*\[Codex\]\(command:[^)]+\)\*\*/);
  assert.doesNotMatch(tooltip().value, /\*\*\[Claude\]/);
});

test('trusted tooltip escapes errors, model names and scoped quota names', () => {
  const statusBar = manager();
  statusBar.setHoverOptions({ quickActions: true, multiProvider: false });
  statusBar.updateUsageData(null, null, injection);
  statusBar.updateContext({
    model: injection, contextTokens: 100, windowTokens: 1000, estimated: false,
    inputTokens: 100, cacheReadTokens: 0, cacheCreationTokens: 0,
  });
  const resetsAt = new Date(Date.now() + 3600_000).toISOString();
  statusBar.updateQuota({ limits: [
    { kind: 'session', group: 'session', percent: 25, resets_at: resetsAt },
    {
      kind: 'weekly_scoped', group: 'weekly', percent: 20, resets_at: resetsAt,
      scope: { model: { id: null, display_name: injection } },
    },
  ] });
  for (const index of [0, 1, 2]) {
    const md = tooltip(index);
    assert.deepEqual(md.isTrusted, { enabledCommands: allowedCommands });
    assert.match(md.value, /&lt;img/);
    assert.doesNotMatch(md.value, /<img|x\]\(command:|\*_\n\| end/);
  }
});

test('setVisibility keeps the quota and Codex format options in the same positional slots', () => {
  const statusBar = manager();
  statusBar.setVisibility(false, false, false, 'cost', false, false, false, 'decimal', '', false, 'CX {input}');
  assert.equal(items[0].text, '$(graph)');
  assert.equal(items[1].visible, false);
  assert.equal(items[2].visible, false);
  statusBar.setVisibility(true, false, true, 'cost', false, false, false, 'decimal', '{5h.pct}', false, 'CX {input}');
  statusBar.updateQuota({ five_hour: {
    utilization: 24,
    resets_at: new Date(Date.now() + 60_000).toISOString(),
  } });
  assert.equal(items[1].text, '$(dashboard) 24%');
});
