import { parseConversation } from '../conversationLog';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import Module = require('node:module');

import { I18n } from '../i18n';
import { renderSessionDrawerTrigger } from '../webview/panels/sessionDrawer';
import type { WebviewHost } from '../webview/types';

test('drawer opener sends escaped summary metrics and omits the raw project path', () => {
  I18n.setLanguage('en');
  const escaped = (value: string): string => value.replace(/[&<>"']/g, symbol =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[symbol]!));
  const host = {
    escapeHtml: escaped,
    formatDurationMs: (ms: number) => `${ms} ms`,
  } as unknown as WebviewHost;
  const html = renderSessionDrawerTrigger(host, { provider: 'claude', title: '<img src=x>', session: {
    sessionId: 'abcd1234-abcd-4444-aaaa-123456789abc',
    startTime: new Date(), endTime: new Date(), peakContextTokens: 0,
    projectPath: '/private/project/raw-path', projectName: 'safe label', branches: ['feature/"view"'],
    data: {
      totalCost: 1, totalInputTokens: 20, totalOutputTokens: 10,
      totalCacheCreationTokens: 5, totalCacheReadTokens: 6,
      messageCount: 1, modelBreakdown: { 'model/<name>': {
        inputTokens: 20, outputTokens: 10, cacheCreationTokens: 5, cacheReadTokens: 6, cost: 1, count: 1,
      } },
      costBreakdown: { input: 1, output: 0, cacheWrite: 0, cacheRead: 0 },
    },
  } });
  assert.match(html, /aria-haspopup="dialog"/);
  assert.match(html, /data-action="openSessionDrawer"/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.match(html, /model\/&lt;name&gt;/);
  assert.match(html, /feature\/\\&quot;view\\&quot;/);
  assert.doesNotMatch(html, /<img|\/private\/project/);
});

test('drawer transcript request stays outside UI state and stale replies are dropped', async () => {
  const mockModule = Module as typeof Module & {
    _load: (name: string, parent: unknown, isMain: boolean) => unknown;
  };
  const originalLoad = mockModule._load;
  let Provider: typeof import('../webview').UsageWebviewProvider;
  try {
    mockModule._load = (name, parent, isMain) =>
      name === 'vscode' ? {} : originalLoad(name, parent, isMain);
    Provider = require('../webview').UsageWebviewProvider;
  } finally {
    mockModule._load = originalLoad;
  }

  const sessionId = 'abcd1234-abcd-4444-aaaa-123456789abc';
  const transcript = 'local-only sentinel prompt';
  const raw = JSON.stringify({ type: 'user', message: { content: transcript } });
  const received: Record<string, unknown>[] = [];
  let finishRead!: (content: string) => void;
  const reads: string[] = [];
  const mirror = Object.freeze({ activeTab: 'sessions' });
  const host = Object.assign(Object.create(Provider.prototype), {
    panel: { visible: true, webview: { postMessage: async (message: Record<string, unknown>) => received.push(message) } },
    dashboardDocumentId: 'doc-1',
    currentProvider: 'claude',
    currentTab: 'sessions',
    readSessionConversation: async (id: string) => {
      reads.push(id);
      return parseConversation(await new Promise<string>(resolve => { finishRead = resolve; }));
    },
    getClaudeRange: () => ({ sessions: [{ sessionId }] }),
    uiStateMirror: mirror,
    setting: () => true,
    context: { globalState: { update() { assert.fail('Drawer cannot persist state'); } } },
  });

  await host.openConversationDrawer({ documentId: 'other', requestId: 1, sessionId });
  await host.openConversationDrawer({ documentId: 'doc-1', requestId: 1, sessionId: 'not-a-session' });
  assert.deepEqual(reads, []);

  const old = host.openConversationDrawer({ documentId: 'doc-1', requestId: 1, sessionId });
  host.dashboardDocumentId = 'doc-2';
  finishRead(raw);
  await old;
  assert.deepEqual(received, []);

  const active = host.openConversationDrawer({ documentId: 'doc-2', requestId: 1, sessionId });
  finishRead(raw);
  await active;
  assert.equal(received.length, 1);
  assert.deepEqual(received[0], {
    command: 'conversationDrawerData',
    documentId: 'doc-2', requestId: 1,
    turns: [{ role: 'user', kind: 'prompt', ts: undefined, text: transcript, model: undefined, truncated: false }],
  });
  assert.equal(host.uiStateMirror, mirror);
  assert.doesNotMatch(JSON.stringify(host.activeConversationDrawer), /local-only sentinel/);
});
