import type { Disposable, EventEmitter, QuickPickItem } from 'vscode';
import { I18n } from '../i18n';
import { SESSION_PAGE_SIZE } from '../projectHistory/timeline';
import { timelineCopy } from './copy';
import { registerNativeTimeline, supportsNativeTimeline } from './host';
import { buildTimelineSnapshot, type IndexedActivity, type IndexedSnapshot, type SessionObservation } from './indexed';
import type { SessionListTarget } from './provider';

type Api = typeof import('vscode');
type Copy = ReturnType<typeof timelineCopy>;

/** An explicit, window-only opt-in. No provider, emitter or data projection while off. */
export class TimelineFeature {
  private registration?: Disposable;
  private changes?: EventEmitter<void>;
  private folders?: Disposable;
  private picker?: { close(expired?: boolean): void };
  private snapshot?: IndexedSnapshot;
  private revision = 0;
  private disposed = false;

  constructor(private readonly api: Api, private readonly data: () => Omit<IndexedActivity, 'roots'>) {}

  toggle(): boolean {
    if (this.disposed) return false;
    const copy = timelineCopy();
    if (this.registration) {
      this.reset();
      void this.api.window.showInformationMessage(copy.disabled);
      return false;
    }
    const enabled = this.start(copy);
    void this.api.window.showInformationMessage(enabled ? copy.enabled : copy.unsupported);
    return enabled;
  }

  private start(copy: Copy): boolean {
    if (!supportsNativeTimeline(this.api)) return false;
    this.changes = new this.api.EventEmitter<void>();
    this.folders = this.api.workspace.onDidChangeWorkspaceFolders(() => this.drop());
    this.registration = registerNativeTimeline(this.api, {
      enabled: true, copy,
      history: {
        current: () => this.snapshot ??= buildTimelineSnapshot(String(this.revision), {
          ...this.data(),
          roots: (this.api.workspace.workspaceFolders ?? []).flatMap(({ uri }) =>
            uri.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment
              ? [{ uri: uri.toString(), fsPath: uri.fsPath }] : []),
        }),
        openSessionList: (target, current) => current() && this.showSessions(target, copy),
        onDidChange: this.changes.event,
      },
      expired: () => { void this.api.window.showInformationMessage(copy.expired); },
    });
    if (!this.registration) this.reset();
    return !!this.registration;
  }

  private showSessions(target: SessionListTarget, copy: Copy): boolean {
    const snapshot = this.snapshot;
    const first = snapshot?.sessions(target);
    const index = this.api.workspace.workspaceFolders?.findIndex(folder =>
      folder.uri.scheme === 'file' && folder.uri.fsPath === target.checkout) ?? -1;
    if (!snapshot || !first || index < 0) return false;
    this.picker?.close();
    const clock = new Intl.DateTimeFormat(I18n.getLocale(), {
      timeZone: target.timeZone, hour: '2-digit', minute: '2-digit', second: '2-digit',
      hourCycle: 'h23', timeZoneName: 'short',
    });
    const picker = this.api.window.createQuickPick();
    picker.matchOnDescription = true;
    const back = this.api.QuickInputButtons.Back;
    const listeners: Disposable[] = [];
    const actions = new Map<QuickPickItem, () => void>();
    const title = (detail = false) => [
      copy.sessionsTitle(index + 1, target.day, target.timeZone, detail), first.partial ? copy.partial : '',
    ].filter(Boolean).join(' · ');
    let restore: (() => void) | undefined;
    let closed = false;
    const release = () => {
      if (closed) return;
      closed = true;
      if (this.picker === owner) this.picker = undefined;
      for (const listener of listeners) listener.dispose();
      actions.clear();
      restore = undefined;
      picker.activeItems = [];
      picker.items = [];
      picker.value = '';
      picker.dispose();
    };
    const owner = this.picker = { close: (expired = false) => {
      if (closed) return;
      try { picker.hide(); } finally { release(); }
      if (expired) void this.api.window.showInformationMessage(copy.expired);
    } };
    const run = (action?: () => void) => {
      if (closed || this.picker !== owner) return;
      if (this.snapshot !== snapshot) return owner.close(true);
      try { action?.(); } catch { owner.close(true); }
    };
    function detail(item: QuickPickItem, row: SessionObservation, time: string) {
      const list = picker.items;
      const filter = picker.value;
      restore = () => {
        restore = undefined;
        picker.title = title();
        picker.buttons = [];
        picker.placeholder = copy.sessionHint;
        picker.items = list;
        picker.value = filter;
        picker.activeItems = [item];
      };
      const goBack = { label: '$(arrow-left) ' + copy.back, alwaysShow: true };
      picker.value = '';
      picker.buttons = [back];
      picker.title = title(true);
      picker.placeholder = copy.time + ' · ' + time;
      picker.items = [{
        label: item.label,
        description: copy.models + ' · ' + (row.models.join(', ') || copy.unavailable),
        detail: copy.usage(row),
        alwaysShow: true,
      }, goBack];
      picker.activeItems = [goBack];
    }
    function page(start: number) {
      const data = start === 0 ? first! : snapshot!.sessions(target, start);
      if (!data) return owner.close(true);
      actions.clear();
      const end = start + data.rows.length;
      const items = data.rows.map((row, i) => {
        const time = row.observedAt === undefined ? copy.unavailable : clock.format(row.observedAt);
        const item: QuickPickItem = {
          label: copy.session(start + i + 1, time) + ' · ' + copy.providerName(row.provider),
          description: row.models.join(', ') || copy.unavailable,
        };
        actions.set(item, () => detail(item, row, time));
        return item;
      });
      const focus = items[0];
      const link = (arrow: string, offset: number) => {
        const item = { label: arrow + ' ' + copy.session(offset + 1, '') + ' – ' +
          Math.min(offset + SESSION_PAGE_SIZE, data.total) };
        actions.set(item, () => page(offset));
        return item;
      };
      if (start) items.unshift(link('$(arrow-left)', start - SESSION_PAGE_SIZE));
      if (end < data.total) items.push(link('$(arrow-right)', end));
      picker.title = title();
      picker.placeholder = copy.sessionHint;
      picker.value = '';
      picker.items = items;
      picker.activeItems = [focus];
    }
    try {
      listeners.push(picker.onDidHide(release));
      listeners.push(picker.onDidTriggerButton(button => { if (button === back) run(restore); }));
      listeners.push(picker.onDidAccept(() => run(restore ?? actions.get(picker.selectedItems[0]))));
      page(0);
      picker.show();
      return true;
    } catch {
      release();
      return false;
    }
  }

  private drop(expired = true) {
    this.snapshot = undefined;
    this.revision++;
    this.picker?.close(expired);
  }

  get hasSnapshot(): boolean { return !!this.snapshot; }

  refresh(): void {
    if (!this.registration) return;
    this.drop();
    this.changes?.fire();
  }

  reconfigure(): void {
    if (!this.registration) return;
    this.reset();
    this.start(timelineCopy());
  }

  reset() {
    this.drop(false);
    this.registration?.dispose();
    this.registration = undefined;
    this.changes?.dispose();
    this.changes = undefined;
    this.folders?.dispose();
    this.folders = undefined;
  }

  dispose() {
    this.disposed = true;
    this.reset();
  }
}
