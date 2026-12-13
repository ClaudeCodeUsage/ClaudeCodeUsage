import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import type { CancellationToken, Event, Uri } from 'vscode';
import {
  registerNativeTimeline, type ResourceProvider, type WorkspaceProvider, type TimelineCopy,
} from '../nativeTimeline/host';
import type { HistorySnapshot, SessionListTarget } from '../nativeTimeline/provider';

class Emitter<T> {
  listeners = new Set<(value: T) => void>();
  event: Event<T> = listener => {
    this.listeners.add(listener);
    return { dispose: () => this.listeners.delete(listener) };
  };
  fire(value: T) { this.listeners.forEach(listener => listener(value)); }
  dispose() { this.listeners.clear(); }
}

function uri(value: string, query = '', fragment = ''): Uri {
  return { scheme: value.split(':')[0], authority: '', query, fragment, toString: () => value } as Uri;
}

const root = 'file:///private-root';
const remote = 'vscode-remote://private-server/root';
const token: CancellationToken = { isCancellationRequested: false, onCancellationRequested: new Emitter().event };
const copy: TimelineCopy = {
  source: 'AI source', open: 'List sessions',
  describe: row => ({
    label: [row.rootNumber, row.day].join(' '),
    description: [row.providers.join('+'), row.coverage].join(' '),
    tooltip: row.timeZone, accessibilityLabel: [row.day, row.timeZone, row.coverage].join(' '),
  }),
};

function host() {
  const changes = new Emitter<void>();
  const folders = new Emitter<void>();
  const registrations: string[][] = [];
  const removed: string[] = [];
  const opened: SessionListTarget[] = [];
  let reads = 0;
  const snapshot: HistorySnapshot = {
    revision: 'private-revision', timeZone: 'Asia/Shanghai',
    matches: new Map([[root, 'private-checkout'], [remote, 'private-remote']]),
    async readDays({ checkout }) {
      assert.equal(checkout, 'private-checkout');
      reads++;
      return ['2026-01-02', '2026-01-01'].map(day => ({
        day, sessionCount: 1, observedAt: Date.parse(day + 'T00:00:00+08:00'),
        providers: ['antigravity-inferred'], coverage: 'partial',
      }));
    },
  };
  const history = {
    current: () => snapshot as HistorySnapshot | undefined,
    onDidChange: changes.event,
    openSessionList: (target: SessionListTarget) => { opened.push(target); return true; },
  };
  let resource!: ResourceProvider;
  let workspace!: WorkspaceProvider;
  let run!: (...args: unknown[]) => unknown;
  const release = (name: string) => ({ dispose() { removed.push(name); } });
  const api = {
    version: '1.145.0',
    TimelineItem: class { constructor(public label: string, public timestamp: number) {} },
    TimelineTriggerKind: { Invoke: 1, Automatic: 2 },
    EventEmitter: Emitter,
    commands: { registerCommand(id: string, callback: typeof run) {
      run = callback;
      registrations.push([id]);
      return release('command');
    } },
    workspace: {
      workspaceFolders: [{ uri: uri(remote) }, { uri: uri(root) }],
      onDidChangeWorkspaceFolders: folders.event,
      registerTimelineProvider(id: string, label: string, scheme: string, provider: ResourceProvider) {
        registrations.push([id, label, scheme]);
        resource = provider;
        return release('resource');
      },
      registerWorkspaceTimelineProvider(id: string, label: string, provider: WorkspaceProvider) {
        registrations.push([id, label]);
        workspace = provider;
        return release('workspace');
      },
    },
  };
  return {
    api, history, changes, folders, opened, removed, registrations,
    register: (enabled?: boolean) => registerNativeTimeline(api as unknown as typeof import('vscode'),
      { enabled, history, copy }),
    get resource() { return resource; }, get workspace() { return workspace; },
    get reads() { return reads; }, get run() { return run; },
  };
}

test('registration requires opt-in, stable version and full host capabilities, without touching old proposals', () => {
  const off = host();
  assert.equal(off.register(), undefined);
  assert.equal(off.register(false), undefined);
  assert.equal(off.registrations.length, 0);
  for (const version of ['1.74.0', '1.144.9', '1.9.1', 'fork-1.145', '1.145', '1.145.0garbage']) {
    const h = host();
    h.api.version = version;
    let touched = false;
    Object.defineProperty(h.api.workspace, 'registerTimelineProvider', { get() { touched = true; } });
    assert.equal(h.register(true), undefined);
    assert.equal(touched, false);
    assert.equal(h.registrations.length, 0);
  }
  for (const part of ['TimelineItem', 'TimelineTriggerKind', 'registerTimelineProvider', 'registerWorkspaceTimelineProvider']) {
    const h = host();
    Reflect.deleteProperty(part.startsWith('register') ? h.api.workspace : h.api, part);
    assert.equal(h.register(true), undefined);
    assert.equal(h.registrations.length, 0);
  }
  const fork = host();
  Object.defineProperty(fork.api, 'TimelineItem', { get() { throw new Error('private-error'); } });
  assert.equal(fork.register(true), undefined);
});

test('both lazy providers use one source and render native items with a list-only command', async () => {
  const h = host();
  h.api.version = '1.146.0-insider';
  const registration = h.register(true);
  assert.ok(registration);
  assert.equal(h.reads, 0);
  const resource = h.registrations.find(entry => entry.length === 3)!;
  const workspace = h.registrations.find(entry => entry.length === 2)!;
  assert.deepEqual(resource, [workspace[0], 'AI source', 'file']);
  assert.equal(workspace[1], 'AI source');
  for (const invalid of [uri(remote), uri(root, 'x'), uri(root, '', 'x'), uri(root + '/file.ts')]) {
    assert.deepEqual(await h.resource.provideTimeline(invalid, {}, token), { items: [] });
  }
  assert.equal(h.reads, 0);
  const page = (await h.workspace.provideWorkspaceTimeline({ limit: 1 }, token))!;
  assert.ok(page.cursor);
  assert.equal(page.items.length, 1);
  const item = page.items[0];
  assert.equal(Object.getPrototypeOf(item), h.api.TimelineItem.prototype);
  assert.equal(item.label, '2 2026-01-02');
  assert.equal(item.description, 'antigravity-inferred partial');
  assert.equal(item.tooltip, 'Asia/Shanghai');
  assert.equal(item.accessibilityInformation?.label, '2026-01-02 Asia/Shanghai partial');
  assert.equal(item.timestamp, Date.parse('2026-01-01T16:00:00Z'));
  assert.equal('resourceUri' in item, false);
  assert.equal(item.command?.title, 'List sessions');
  assert.equal(item.command?.command, h.registrations.find(entry => entry.length === 1)![0]);
  assert.doesNotMatch(JSON.stringify(page), /private-|file:|vscode-remote/);
  const next = (await h.workspace.provideWorkspaceTimeline({ cursor: page.cursor }, token))!;
  assert.equal(next.items[0].label, '2 2026-01-01');
  assert.equal(next.cursor, undefined);
  assert.equal(h.opened.length, 0);
  const args = item.command!.arguments!;
  assert.equal(args.length, 1);
  assert.equal(await h.run(...args, 'extra'), false);
  assert.equal(await h.run(...args), true);
  assert.deepEqual(h.opened, [{
    checkout: 'private-checkout', revision: 'private-revision', day: '2026-01-02', timeZone: 'Asia/Shanghai',
  }]);
  registration.dispose();
});

test('refresh invalidates both views, including empty roots, and unregister closes outstanding actions', async () => {
  const h = host();
  const registration = h.register(true)!;
  let roots = 0;
  let workspace = 0;
  h.resource.onDidChangeTimeline(value => { assert.equal(value, undefined); roots++; });
  h.workspace.onDidChangeWorkspaceTimeline(() => { workspace++; });
  const current = h.history.current;
  h.history.current = () => undefined;
  const read = () => h.resource.provideTimeline(uri(root), { limit: 1 }, token);
  assert.deepEqual(await read(), { items: [] });
  h.history.current = current;
  h.changes.fire();
  for (const change of [h.changes, h.folders]) {
    const page = (await read())!;
    change.fire();
    assert.equal(await h.run(...page.items[0].command!.arguments!), false);
    assert.deepEqual(await h.resource.provideTimeline(uri(root), { cursor: page.cursor }, token), { items: [] });
  }
  const last = (await read())!;
  registration.dispose();
  registration.dispose();
  assert.equal(await read(), undefined);
  assert.equal(await h.run(...last.items[0].command!.arguments!), false);
  assert.equal(h.opened.length, 0);
  assert.deepEqual(h.removed.sort(), ['command', 'resource', 'workspace']);
  assert.equal(h.changes.listeners.size + h.folders.listeners.size, 0);
  assert.deepEqual([roots, workspace], [3, 3]);
});

test('a failed second registration rolls back the command, first provider and listeners', () => {
  const h = host();
  h.api.workspace.registerWorkspaceTimelineProvider = () => { throw new Error('private-error'); };
  assert.equal(h.register(true), undefined);
  assert.deepEqual(h.removed.sort(), ['command', 'resource']);
  assert.equal(h.changes.listeners.size + h.folders.listeners.size, 0);
});
