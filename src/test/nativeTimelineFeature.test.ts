import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import type { CancellationToken, Event, QuickPickItem, Uri } from 'vscode';
import { TimelineFeature } from '../nativeTimeline/feature';
import type { ResourceProvider } from '../nativeTimeline/host';
import { timelineCopy } from '../nativeTimeline/copy';

class Signal<T> {
  handlers = new Set<(value: T) => unknown>();
  event: Event<T> = listener => {
    this.handlers.add(listener);
    return { dispose: () => this.handlers.delete(listener) };
  };
  fire(value: T) { this.handlers.forEach(listener => listener(value)); }
  dispose() { this.handlers.clear(); }
}

function environment() {
  const messages: string[] = [];
  const folders = new Signal<void>();
  const path = '/private-canary/root';
  const uri = { scheme: 'file', fsPath: path, toString: () => 'file://' + path } as Uri;
  let provider!: ResourceProvider;
  let command!: (handle: unknown) => Promise<boolean>;
  const pickers: Picker[] = [];
  let reads = 0;
  class Picker {
    title = '';
    value = '';
    placeholder = '';
    activeItems: QuickPickItem[] = [];
    buttons: unknown[] = [];
    button = new Signal<unknown>();
    onDidTriggerButton = this.button.event;
    items: QuickPickItem[] = [];
    visible = false;
    disposed = false;
    selectedItems: QuickPickItem[] = [];
    accept = new Signal<void>();
    hidden = new Signal<void>();
    onDidHide = this.hidden.event;
    onDidAccept = this.accept.event;
    show() { this.visible = true; }
    hide() { this.visible = false; this.hidden.fire(); }
    dispose() { this.disposed = true; }
  }
  const release = { dispose() {} };
  const api = {
    QuickInputButtons: { Back: {} }, version: '1.145.1', TimelineItem: class { constructor(public label: string, public timestamp: number) {} },
    TimelineTriggerKind: { Invoke: 1, Automatic: 2 }, EventEmitter: Signal,
    workspace: {
      workspaceFolders: [{ uri }], onDidChangeWorkspaceFolders: folders.event,
      registerTimelineProvider(_id: string, _title: string, _scheme: string, item: ResourceProvider) {
        provider = item;
        return release;
      },
      registerWorkspaceTimelineProvider: () => release,
    },
    commands: { registerCommand(_id: string, run: typeof command) { command = run; return release; } },
    window: {
      showInformationMessage: (s: string) => { messages.push(s); },
      createQuickPick: () => { const picker = new Picker(); pickers.push(picker); return picker; },
    },
  };
  const feature = new TimelineFeature(api as unknown as typeof import('vscode'), () => {
    reads++;
    return {
      timeZone: 'Asia/Shanghai', asOfDay: '2026-07-01',
      claude: Array.from({ length: 27 }, (_, i) => ({
        _observedCwd: path, _sessionId: 'private-canary-' + i, timestamp: '2026-06-30T16:00:00Z',
        message: { usage: { input_tokens: 1, output_tokens: i }, model: i === 0 ? '/private-canary/model' : 'test-' + i },
      })),
    };
  });
  const token: CancellationToken = { isCancellationRequested: false, onCancellationRequested: new Signal().event };
  return {
    feature, api, messages, pickers, folders, get reads() { return reads; },
    page: () => provider.provideTimeline(uri, {}, token),
    click: (handle: unknown) => command(handle),
  };
}

test('one-window opt-in opens the dated, bounded native list and retires it on source or workspace changes', async () => {
  const h = environment();
  assert.equal(h.feature.toggle(), true);
  assert.equal(h.reads, 0);
  const first = (await h.page())!.items[0];
  assert.equal(h.reads, 1);
  assert.equal(h.pickers.length, 0);
  const handle = first.command!.arguments![0];
  assert.equal(await h.click(handle), true);
  const picker = h.pickers[0];
  assert.ok(picker.visible);
  assert.match(picker.title, /2026-07-01.*Asia\/Shanghai/);
  assert.equal(picker.items.length, 26);
  assert.match(picker.items[0].label, /00:00/);
  assert.doesNotMatch(JSON.stringify(picker.items), /private-canary|file:/);
  picker.selectedItems = [picker.items[25]];
  picker.accept.fire();
  assert.equal(picker.items.length, 3);
  assert.match(picker.items[2].label, /27/);
  h.feature.refresh();
  assert.ok(picker.disposed);
  assert.equal(await h.click(handle), false);
  assert.equal(h.messages[h.messages.length - 1], timelineCopy().expired);
  const newHandle = (await h.page())!.items[0].command!.arguments![0];
  assert.equal(await h.click(newHandle), true);
  h.folders.fire();
  assert.ok(h.pickers[1].disposed);
  assert.equal(await h.click(newHandle), false);
  assert.equal(h.feature.toggle(), false);
  assert.equal(h.folders.handlers.size, 0);
  assert.equal(await h.page(), undefined);
  h.feature.dispose();
  assert.equal(h.feature.toggle(), false);
});

test('unsupported hosts have no timeline side effects and no project reads', () => {
  const h = environment();
  h.api.version = '1.74.0';
  assert.equal(h.feature.toggle(), false);
  assert.equal(h.reads, 0);
  assert.equal(h.folders.handlers.size, 0);
  assert.deepEqual(h.messages, [timelineCopy().unsupported]);
});

test('manifest and activation wire the opt-in command without changing the API floor', () => {
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.equal(pkg.engines.vscode, '^1.74.0');
  assert.equal(pkg.devDependencies['@types/vscode'], '1.74.0');
  assert.equal(pkg.enabledApiProposals, undefined);
  assert.ok(pkg.activationEvents.includes('onView:timeline'));
  assert.ok(pkg.contributes.commands.some((item: { command: string; title: string }) =>
    item.command === 'claudeCodeUsage.toggleNativeTimeline' && item.title === '%ccu.command.toggleNativeTimeline%'));
  const entry = readFileSync('src/extension.ts', 'utf8');
  assert.match(entry, /registerCommand\('claudeCodeUsage\.toggleNativeTimeline'/);
  assert.match(entry, /new TimelineFeature\(/);
  assert.match(entry, /nativeTimeline\?\.dispose\(\)/);
});

test('a descendant query never creates an index snapshot and disable releases an existing one', async () => {
  const h = environment();
  h.feature.toggle();
  const root = h.api.workspace.workspaceFolders[0].uri;
  h.api.workspace.workspaceFolders = [{ uri: { ...root, toString: () => 'file:///other' } as Uri }];
  assert.deepEqual(await h.page(), { items: [] });
  assert.equal(h.reads, 0);
  h.api.workspace.workspaceFolders = [{ uri: root }];
  await h.page();
  assert.ok(h.feature.hasSnapshot);
  h.feature.toggle();
  assert.equal(h.feature.hasSnapshot, false);
});

test('Enter opens only the dated summary, keyboard and button return to the same filtered page', async () => {
  const h = environment();
  h.feature.toggle();
  const row = (await h.page())!.items[0];
  assert.match(row.label! + row.description, /×27/);
  assert.ok(await h.click(row.command!.arguments![0]));
  const picker = h.pickers[0];
  const choose = (item: QuickPickItem) => { picker.selectedItems = [item]; picker.accept.fire(); };
  const first = picker.title;
  const copy = timelineCopy();
  assert.doesNotMatch(JSON.stringify(picker.items), /private-canary/);
  assert.match(JSON.stringify(picker.items), /test-1/);
  choose(picker.items[25]);
  const item = picker.items[2];
  const selected = item.label;
  picker.value = '27';
  choose(item);
  assert.ok(picker.visible);
  assert.notEqual(picker.title, first);
  assert.ok(picker.title.includes('2026-07-01') && picker.title.includes('Asia/Shanghai'));
  assert.ok(picker.items.some(i => i.label.includes('27')));
  assert.ok(picker.items.some(i => i.detail?.includes('1')));
  assert.equal(picker.buttons[0], h.api.QuickInputButtons.Back);
  assert.doesNotMatch(JSON.stringify(picker.items), /private-canary|file:|h-[a-f0-9]{32}/);
  picker.button.fire(h.api.QuickInputButtons.Back);
  assert.equal(picker.title, first);
  assert.equal(picker.value, '27');
  assert.equal(picker.activeItems[0].label, selected);
  assert.equal(picker.items.length, 3);
  choose(picker.activeItems[0]);
  choose(picker.activeItems[0]);
  assert.equal(picker.title, first);
  choose(picker.items[2]);
  h.feature.refresh();
  assert.equal(picker.visible, false);
  assert.equal(picker.items.length, 0);
  assert.equal(picker.value, '');
  assert.equal(picker.accept.handlers.size + picker.hidden.handlers.size + picker.button.handlers.size, 0);
  assert.equal(h.messages[h.messages.length - 1], copy.expired);
  assert.equal(h.feature.hasSnapshot, false);
});

test('Escape and disable dispose the picker, stale callbacks cannot recycle a newer list', async () => {
  const h = environment();
  h.feature.toggle();
  const handle = (await h.page())!.items[0].command!.arguments![0];
  await h.click(handle);
  const first = h.pickers[0];
  const callback = [...first.accept.handlers][0];
  first.hide();
  assert.equal(first.items.length, 0);
  assert.ok(first.disposed);
  await h.click(handle);
  const second = h.pickers[1];
  callback();
  assert.ok(second.visible);
  h.feature.toggle();
  assert.equal(second.visible, false);
  assert.equal(second.items.length, 0);
  assert.equal(h.feature.hasSnapshot, false);
});

test('a host show error releases listeners, safely expires the action and allows another opening', async () => {
  const h = environment();
  h.feature.toggle();
  const handle = (await h.page())!.items[0].command!.arguments![0];
  const create = h.api.window.createQuickPick;
  h.api.window.createQuickPick = () => {
    const picker = create();
    picker.show = () => { throw new Error('private-canary'); };
    return picker;
  };
  assert.equal(await h.click(handle), false);
  assert.ok(h.pickers[0].disposed);
  assert.equal(h.pickers[0].items.length, 0);
  assert.doesNotMatch(JSON.stringify(h.messages), /private-canary/);
  h.api.window.createQuickPick = create;
  assert.equal(await h.click(handle), true);
  h.feature.dispose();
  assert.ok(h.pickers[1].disposed);
});
