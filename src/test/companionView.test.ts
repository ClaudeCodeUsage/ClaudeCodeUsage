import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import type { Uri, WebviewView } from 'vscode';
import type { CompanionSnapshot, CompanionState } from '../companionView';

const payload = '</script><img src=x onerror=alert(1)>&\u2028\u2029';
const snapshot: CompanionSnapshot = {
  activeProvider: 'claude',
  providers: [
    {
      id: 'claude',
      todayCost: '$2.05',
      coreTokens: '14k',
      quotaWindows: [
        { label: '5h', utilization: 35, eta: '2.5h', resetLabel: '4.8h (16:45)' },
        { label: '7d', utilization: 69, resetLabel: '2.4d (Fri 16:45)' },
      ],
      session: { contextPercent: 42, contextEstimated: true, cost: '$1.12' },
    },
    {
      id: 'codex',
      quotaStatus: payload,
      costLabel: 'API-equivalent cost',
      todayCost: '$1.00',
    },
  ],
};

function event<T>() {
  const listeners = new Set<(value: T) => void>();
  return {
    listen: (fn: (value: T) => void) => {
      listeners.add(fn);
      return { dispose: () => listeners.delete(fn) };
    },
    fire: (value: T) => { for (const fn of listeners) fn(value); },
    get size() { return listeners.size; },
  };
}

function harness(visible = true) {
  const moduleLoader = require('node:module');
  const originalLoad = moduleLoader._load;
  const vscode = { Uri: { joinPath: (base: string, ...parts: string[]) => [base, ...parts].join('/') } };
  moduleLoader._load = function (name: string, ...args: unknown[]) {
    return name === 'vscode' ? vscode : originalLoad.call(this, name, ...args);
  };
  let CompanionViewProvider: typeof import('../companionView').CompanionViewProvider;
  try {
    ({ CompanionViewProvider } = require('../companionView'));
  } finally {
    moduleLoader._load = originalLoad;
  }
  const visibility = event<void>();
  const disposal = event<void>();
  const messages = event<unknown>();
  const posted: unknown[] = [];
  const actionCalls: string[] = [];
  let snapshotReads = 0;
  let currentSnapshot = snapshot;
  const view = {
    visible,
    onDidChangeVisibility: visibility.listen,
    onDidDispose: disposal.listen,
    webview: {
      html: '',
      options: {},
      cspSource: 'test-webview:',
      asWebviewUri: (uri: string) => 'test-webview:' + uri,
      onDidReceiveMessage: messages.listen,
      postMessage: async (message: unknown) => { posted.push(message); return true; },
    },
  };
  const provider = new CompanionViewProvider('/extension' as unknown as Uri, () => {
    snapshotReads++;
    return currentSnapshot;
  }, {
    switchProvider: (id: string) => { actionCalls.push(id); },
    openDashboard: () => { actionCalls.push('dashboard'); },
    openSettings: () => { actionCalls.push('settings'); },
    refresh: () => { actionCalls.push('refresh'); },
    refreshQuotas: () => { actionCalls.push('quotas'); },
  });
  provider.resolveWebviewView(view as unknown as WebviewView);
  return {
    provider,
    view,
    visibility,
    disposal,
    messages,
    actionCalls,
    posted,
    setSnapshot: (next: typeof snapshot) => { currentSnapshot = next; },
    get snapshotReads() { return snapshotReads; },
  };
}

function bootstrapJson(html: string): string {
  return /<script type="application\/json" id="ccu-companion-bootstrap">([\s\S]*?)<\/script>/.exec(html)?.[1] ?? '';
}

test('companion HTML uses only external executable resources and shields its bootstrap data', () => {
  const h = harness();
  h.provider.setEnabled(true);
  const { html, options } = h.view.webview;
  assert.match(html, /content="default-src 'none'; img-src test-webview: data:; style-src test-webview:; script-src test-webview:;"/);
  assert.match(html, /<link rel="stylesheet" href="test-webview:\/extension\/out\/webview-assets\/companion\.css">/);
  assert.match(html, /<script src="test-webview:\/extension\/out\/webview-assets\/companion\.js"><\/script>/);
  assert.equal([...html.matchAll(/<script\b/g)].length, 2);
  const json = bootstrapJson(html);
  assert.doesNotMatch(html.replace(json, ''), /\s(?:on\w+|style)=|<style\b|unsafe-inline|<img\b/);
  assert.deepEqual(options, { enableScripts: true, localResourceRoots: ['/extension/out/webview-assets'] });
  assert.doesNotMatch(json, /[<>&\u2028\u2029]/u);
  assert.equal(JSON.parse(json).snapshot.providers[1].quotaStatus, payload);
});

test('companion defers snapshot reads while disabled or hidden and replays an update queued during startup', () => {
  const h = harness(false);
  h.provider.update();
  assert.equal(h.snapshotReads, 0);
  assert.equal(h.view.webview.html, '');
  h.provider.setEnabled(true);
  h.provider.update();
  assert.equal(h.snapshotReads, 0);
  assert.deepEqual(h.posted, []);

  h.view.visible = true;
  h.visibility.fire();
  assert.equal(h.snapshotReads, 1);
  const initial = JSON.parse(bootstrapJson(h.view.webview.html));
  h.setSnapshot({ ...snapshot, activeProvider: 'codex' });
  h.provider.update();
  assert.equal(h.snapshotReads, 1);
  h.messages.fire({ type: 'ready', documentId: initial.documentId });
  assert.equal(h.snapshotReads, 2);
  assert.equal((h.posted[0] as CompanionState).snapshot.activeProvider, 'codex');

  h.view.visible = false;
  h.visibility.fire();
  h.provider.update();
  assert.equal(h.snapshotReads, 2);
  assert.equal(h.posted.length, 1);

  h.view.visible = true;
  h.visibility.fire();
  assert.equal(h.snapshotReads, 3);
  const shownAgain = JSON.parse(bootstrapJson(h.view.webview.html));
  assert.equal(shownAgain.snapshot.activeProvider, 'codex');
  assert.notEqual(shownAgain.documentId, initial.documentId);
  h.messages.fire({ action: 'openDashboard', documentId: initial.documentId });
  assert.deepEqual(h.actionCalls, []);

  h.provider.setEnabled(false);
  h.provider.update();
  assert.equal(h.snapshotReads, 3);
  assert.equal(h.view.webview.html, '');
  h.disposal.fire();
  assert.equal(h.visibility.size, 0);
  assert.equal(h.messages.size, 0);
  assert.equal(h.disposal.size, 0);
  h.provider.setEnabled(true);
  h.provider.update();
  assert.equal(h.snapshotReads, 3);
});

test('companion accepts only named actions from the current visible document and enabled providers', () => {
  const h = harness();
  h.provider.setEnabled(true);
  const { documentId } = JSON.parse(bootstrapJson(h.view.webview.html));
  const send = (message: object) => h.messages.fire({ documentId, ...message });
  h.messages.fire(null);
  send({ action: 'constructor' });
  send({ action: 'executeCommand', command: 'claudeCodeUsage.refresh' });
  send({ action: 'switchProvider', provider: ['claude'] });
  send({ action: 'switchProvider', provider: 'compare' });
  send({ action: 'switchProvider', provider: 'antigravity' });
  send({ action: 'openSettings', documentId: documentId - 1 });
  assert.deepEqual(h.actionCalls, []);
  send({ action: 'switchProvider', provider: 'codex' });
  send({ action: 'openDashboard' });
  send({ action: 'openSettings' });
  send({ action: 'refresh' });
  send({ action: 'refreshQuotas' });
  assert.deepEqual(h.actionCalls, ['codex', 'dashboard', 'settings', 'refresh', 'quotas']);
  h.view.visible = false;
  send({ action: 'refresh' });
  h.view.visible = true;
  h.provider.setEnabled(false);
  send({ action: 'refresh' });
  assert.deepEqual(h.actionCalls, ['codex', 'dashboard', 'settings', 'refresh', 'quotas']);
});

class ElementFixture {
  textContent = '';
  className = '';
  type = '';
  hidden = false;
  value = 0;
  max = 0;
  readonly children: ElementFixture[] = [];
  readonly dataset: Record<string, string> = {};
  readonly attributes = new Map<string, string>();

  constructor(readonly tagName: string) {}

  get label(): string {
    return this.textContent + this.children.map(child => child.label).join(' ');
  }

  append(...children: ElementFixture[]): void { this.children.push(...children); }
  replaceChildren(...children: ElementFixture[]): void { this.children.splice(0, this.children.length, ...children); }
  setAttribute(name: string, value: string): void { this.attributes.set(name, value); }
  closest(selector: string): ElementFixture | null {
    return selector === 'button[data-action]' && this.tagName === 'button' && this.dataset.action ? this : null;
  }

  find(predicate: (el: ElementFixture) => boolean): ElementFixture[] {
    return [...(predicate(this) ? [this] : []), ...this.children.flatMap(child => child.find(predicate))];
  }
}

test('companion client renders meter telemetry and delegates controls without interpreting markup', () => {
  const h = harness();
  h.provider.setEnabled(true);
  const bootstrap = new ElementFixture('script');
  bootstrap.textContent = bootstrapJson(h.view.webview.html);
  const main = new ElementFixture('main');
  const root = new ElementFixture('html');
  const click = event<{ target: ElementFixture }>();
  const message = event<{ data: unknown }>();
  const posted: { action?: string; provider?: string }[] = [];
  runInNewContext(readFileSync(resolve(__dirname, '../webview-assets/companion.js'), 'utf8'), {
    Element: ElementFixture,
    document: {
      documentElement: root,
      getElementById: (id: string) => id === 'ccu-companion-bootstrap' ? bootstrap : main,
      createElement: (tag: string) => new ElementFixture(tag),
      addEventListener: (_name: string, listener: (value: { target: ElementFixture }) => void) => click.listen(listener),
    },
    window: {
      acquireVsCodeApi: () => ({ postMessage: (msg: { action?: string; provider?: string }) => posted.push(msg) }),
      addEventListener: (_name: string, listener: (value: { data: unknown }) => void) => message.listen(listener),
    },
  });
  const meters = main.find(el => el.tagName === 'meter');
  assert.deepEqual(meters.map(el => el.value), [35, 69, 42]);
  assert.ok(meters.every(el => el.max === 100 && el.attributes.get('aria-label')));
  assert.equal(meters[2].attributes.get('aria-valuetext'), '≈42%');
  for (const text of ['5h', '7d', '2.5h', '16:45', '$2.05', '14k', '$1.12']) {
    assert.ok(main.label.includes(text), text);
  }
  const switcher = main.find(el => el.dataset.action === 'switchProvider');
  assert.deepEqual(switcher.map(el => el.dataset.provider), ['claude', 'codex']);
  click.fire({ target: switcher[1] });
  assert.equal(posted[posted.length - 1]?.action, 'switchProvider');
  assert.equal(posted[posted.length - 1]?.provider, 'codex');

  const data = JSON.parse(bootstrap.textContent);
  const quotaWindows = [79.9, 80, 94.9, 95, 120].map(utilization => ({ label: '5h', utilization }));
  message.fire({ data: { ...data, type: 'state', snapshot: {
    activeProvider: 'claude',
    providers: snapshot.providers.map(provider => provider.id === 'claude'
      ? { ...provider, quotaWindows, session: { contextPercent: 95, contextEstimated: true } }
      : provider),
  } } });
  const updatedMeters = main.find(el => el.tagName === 'meter');
  assert.deepEqual(updatedMeters.map(el => el.value), [79.9, 80, 94.9, 95, 100, 95]);
  assert.deepEqual(updatedMeters.map(el => el.className), [
    '', 'meter-warning', 'meter-warning', 'meter-critical', 'meter-critical', 'meter-critical',
  ]);
  assert.equal(updatedMeters[5].attributes.get('aria-valuetext'), '≈95%');

  message.fire({ data: { ...data, type: 'state', snapshot: { ...snapshot, activeProvider: 'codex' } } });
  assert.equal(main.find(el => el.tagName === 'meter').length, 0);
  assert.ok(main.label.includes(payload));
  assert.ok(main.label.includes('API-equivalent cost'));
  assert.equal(main.find(el => el.tagName === 'img').length, 0);
  assert.equal(switcher[1].attributes.get('aria-pressed'), 'true');
});
