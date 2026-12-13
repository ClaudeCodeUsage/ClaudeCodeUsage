import type { AccessibilityInformation, CancellationToken, Command, Disposable, Event, MarkdownString, Uri } from 'vscode';
import { NativeTimeline, type PageOptions, type ProjectHistory, type TimelineRow } from './provider';

// Local structural subset of the finalized 1.145 declarations. Never augment the global 1.74 module.
interface Item {
  timestamp: number;
  label?: string;
  id?: string;
  description?: string;
  tooltip?: string | MarkdownString;
  accessibilityInformation?: AccessibilityInformation;
  command?: Command;
}

type Result = Promise<{ items: Item[]; cursor?: string } | undefined>;

export interface ResourceProvider {
  onDidChangeTimeline: Event<Uri | Uri[] | undefined>;
  provideTimeline(uri: Uri, options: PageOptions, token: CancellationToken): Result;
}

export interface WorkspaceProvider {
  onDidChangeWorkspaceTimeline: Event<void>;
  provideWorkspaceTimeline(options: PageOptions, token: CancellationToken): Result;
}

export interface TimelineApi {
  TimelineItem: new (label: string, timestamp: number) => Item;
  TimelineTriggerKind: { Invoke: number; Automatic: number };
  workspace: {
    registerTimelineProvider(id: string, label: string, scheme: string, provider: ResourceProvider): Disposable;
    registerWorkspaceTimelineProvider(id: string, label: string, provider: WorkspaceProvider): Disposable;
  };
}

export interface TimelineCopy {
  source: string;
  open: string;
  describe(row: Omit<TimelineRow, 'id' | 'handle' | 'timestamp'>): {
    label: string; description: string; tooltip: string; accessibilityLabel: string;
  };
}

interface Options {
  enabled?: boolean;
  history: ProjectHistory & { onDidChange: Event<void> };
  copy: TimelineCopy;
  expired?: () => void;
}

const source = 'claudeCodeUsage.projectActivity';
const command = 'claudeCodeUsage.openTimelineSessions';

function localRoot(uri: Uri): string | undefined {
  return uri.scheme === 'file' && !uri.authority && !uri.query && !uri.fragment ? uri.toString() : undefined;
}

export function supportsNativeTimeline(api: typeof import('vscode')): api is typeof api & TimelineApi {
  try {
    const version = /^(\d+)\.(\d+)\.\d+(?:-[\w.-]+)?$/.exec(api.version);
    if (!version || +version[1] < 1 || (+version[1] === 1 && +version[2] < 145)) return false;
    const candidate = api as typeof api & Partial<TimelineApi>;
    return candidate.TimelineTriggerKind?.Invoke === 1 && candidate.TimelineTriggerKind.Automatic === 2 &&
      typeof candidate.TimelineItem === 'function' &&
      typeof candidate.workspace.registerTimelineProvider === 'function' &&
      typeof candidate.workspace.registerWorkspaceTimelineProvider === 'function';
  } catch {
    return false;
  }
}

export function registerNativeTimeline(
  api: typeof import('vscode'), { enabled, history, copy, expired }: Options,
): Disposable | undefined {
  if (!enabled || !supportsNativeTimeline(api)) return;
  const timeline = new NativeTimeline(history, () =>
    api.workspace.workspaceFolders?.map(folder => localRoot(folder.uri)) ?? []);
  const owned: Disposable[] = [];
  function dispose() {
    timeline.dispose();
    for (const part of owned.splice(0).reverse()) {
      try { part.dispose(); } catch { /* Continue releasing the other host registrations. */ }
    }
  }
  try {
    const resources = new api.EventEmitter<Uri | Uri[] | undefined>();
    owned.push(resources);
    const workspace = new api.EventEmitter<void>();
    owned.push(workspace);
    const refresh = () => {
      timeline.refresh();
      resources.fire(undefined);
      workspace.fire();
    };
    const provide = async (resource: string | undefined, options: PageOptions, token: CancellationToken) => {
      const page = await timeline.provide(resource, options, token);
      if (!page || token.isCancellationRequested) return;
      const items = page.items.map(({ id, handle, timestamp, ...row }) => {
        const text = copy.describe(row);
        const item = new api.TimelineItem(text.label, timestamp);
        item.id = id;
        item.description = text.description;
        item.tooltip = text.tooltip;
        item.accessibilityInformation = { label: text.accessibilityLabel };
        item.command = { command, title: copy.open, arguments: [handle] };
        return item;
      });
      return page.cursor ? { items, cursor: page.cursor } : { items };
    };
    owned.push(history.onDidChange(refresh));
    owned.push(api.workspace.onDidChangeWorkspaceFolders(refresh));
    owned.push(api.commands.registerCommand(command, async (...args: unknown[]) => {
      if (args.length !== 1) return false;
      const opened = await timeline.open(args[0]);
      if (!opened) expired?.();
      return opened;
    }));
    owned.push(api.workspace.registerTimelineProvider(source, copy.source, 'file', {
      onDidChangeTimeline: resources.event,
      provideTimeline(uri, options, token) {
        const key = localRoot(uri);
        return key ? provide(key, options, token) : Promise.resolve({ items: [] });
      },
    }));
    owned.push(api.workspace.registerWorkspaceTimelineProvider(source, copy.source, {
      onDidChangeWorkspaceTimeline: workspace.event,
      provideWorkspaceTimeline: (options, token) => provide(undefined, options, token),
    }));
    return { dispose };
  } catch {
    dispose();
    return undefined;
  }
}
