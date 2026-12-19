import * as vscode from 'vscode';
import { achievementCopyFor, I18n } from './i18n';
import type { SettingProvider } from './settings';
import { inlineScriptJson } from './webview/types';

export type CompanionProviderId = SettingProvider;

export interface CompanionProviderSnapshot {
  id: CompanionProviderId;
  todayCost?: string;
  costLabel?: string;
  coreTokens?: string;
  partialNote?: string;
  quotaStatus?: string;
  quotaWindows?: readonly {
    label: string;
    utilization: number;
    resetLabel?: string;
    eta?: string;
  }[];
  session?: { contextPercent?: number; contextEstimated?: boolean; cost?: string };
}

export interface CompanionSnapshot {
  activeProvider: CompanionProviderId;
  providers: readonly CompanionProviderSnapshot[];
}

export interface CompanionActions {
  switchProvider(provider: CompanionProviderId): void | PromiseLike<void>;
  openDashboard(): void | PromiseLike<void>;
  openSettings(): void | PromiseLike<void>;
  refresh(): void | PromiseLike<void>;
  refreshQuotas(): void | PromiseLike<void>;
}

function copyForCompanion() {
  const { popup, statusBar, companion } = I18n.t;
  const { claude, codex, antigravity } = achievementCopyFor(I18n.getLocale()).groups;
  return {
    ...companion,
    providers: { claude, codex, antigravity },
    providersLabel: popup.settingsGroupProviders,
    refresh: popup.refresh,
    refreshQuotas: statusBar.refreshQuota,
    settings: popup.settings,
    today: popup.today,
    cost: popup.cost,
    coreTokens: statusBar.coreTokens,
    contextWindow: popup.contextWindow,
    resets: popup.resets,
    fiveHourEta: statusBar.fiveHourEta,
  };
}

export interface CompanionState {
  documentId: number;
  locale: string;
  copy: ReturnType<typeof copyForCompanion>;
  snapshot: CompanionSnapshot;
}

function escapeAttribute(value: string): string {
  return value.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderCompanionHtml(webview: vscode.Webview, assets: vscode.Uri, state: CompanionState): string {
  const csp = `default-src 'none'; img-src ${webview.cspSource} data:; style-src ${webview.cspSource}; script-src ${webview.cspSource};`;
  const css = escapeAttribute(webview.asWebviewUri(vscode.Uri.joinPath(assets, 'companion.css')).toString());
  const js = escapeAttribute(webview.asWebviewUri(vscode.Uri.joinPath(assets, 'companion.js')).toString());

  return `<!doctype html>
<html lang="${escapeAttribute(state.locale)}">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="${escapeAttribute(csp)}">
  <link rel="stylesheet" href="${css}">
  <title>${escapeAttribute(I18n.t.popup.title)}</title>
</head>
<body>
  <main id="ccu-companion"></main>
  <script type="application/json" id="ccu-companion-bootstrap">${inlineScriptJson(state)}</script>
  <script src="${js}"></script>
</body>
</html>`;
}

function isProvider(value: unknown): value is CompanionProviderId {
  return value === 'claude' || value === 'codex' || value === 'antigravity';
}

export class CompanionViewProvider implements vscode.WebviewViewProvider, vscode.Disposable {
  static readonly viewType = 'claudeCodeUsage.companionView';

  private enabled = false;
  private view: vscode.WebviewView | undefined;
  private subscriptions: vscode.Disposable[] = [];
  private nextDocumentId = 0;
  private documentId: number | undefined;
  private ready = false;
  private pending = false;
  private lastPostedStateJson: string | undefined;

  constructor(
    private readonly extensionUri: vscode.Uri,
    private readonly getSnapshot: () => CompanionSnapshot,
    private readonly actions: CompanionActions,
  ) {}

  resolveWebviewView(view: vscode.WebviewView): void {
    this.releaseView();
    this.view = view;
    this.subscriptions = [
      view.onDidChangeVisibility(() => {
        if (view.visible) this.mount();
        else this.resetDocument();
      }),
      view.onDidDispose(() => this.releaseView()),
      view.webview.onDidReceiveMessage((message: unknown) => { void this.onMessage(message); }),
    ];
    this.mount();
  }

  setEnabled(enabled: boolean): void {
    if (enabled === this.enabled) return;
    this.enabled = enabled;
    if (enabled) {
      this.mount();
    } else {
      this.resetDocument();
      if (this.view) this.view.webview.html = '';
    }
  }

  update(): void {
    const view = this.visibleView();
    if (!view || this.documentId === undefined) return;
    if (!this.ready) {
      this.pending = true;
      return;
    }
    this.pending = false;
    const state = this.currentState(this.documentId);
    const serialized = JSON.stringify(state);
    if (serialized === this.lastPostedStateJson) return;
    this.lastPostedStateJson = serialized;
    // The document can disappear while a message is in flight.
    void Promise.resolve(view.webview.postMessage({
      type: 'state',
      ...state,
    })).catch(() => undefined);
  }

  dispose(): void {
    this.enabled = false;
    this.releaseView();
  }

  private visibleView(): vscode.WebviewView | undefined {
    return this.enabled && this.view?.visible ? this.view : undefined;
  }

  private currentState(documentId: number): CompanionState {
    return {
      documentId,
      locale: I18n.getLocale(),
      copy: copyForCompanion(),
      snapshot: this.getSnapshot(),
    };
  }

  private mount(): void {
    const view = this.visibleView();
    if (!view || this.documentId !== undefined) return;
    const assets = vscode.Uri.joinPath(this.extensionUri, 'out', 'webview-assets');
    view.webview.options = { enableScripts: true, localResourceRoots: [assets] };
    this.documentId = ++this.nextDocumentId;
    const initialState = this.currentState(this.documentId);
    this.lastPostedStateJson = JSON.stringify(initialState);
    view.webview.html = renderCompanionHtml(view.webview, assets, initialState);
  }

  private resetDocument(): void {
    this.documentId = undefined;
    this.ready = false;
    this.pending = false;
    this.lastPostedStateJson = undefined;
  }

  private releaseView(): void {
    this.view = undefined;
    this.resetDocument();
    for (const subscription of this.subscriptions) subscription.dispose();
    this.subscriptions = [];
  }

  private async onMessage(value: unknown): Promise<void> {
    if (!this.visibleView() || this.documentId === undefined || typeof value !== 'object' || value === null) return;
    const message = value as Record<string, unknown>;
    if (message.documentId !== this.documentId) return;

    if (message.type === 'ready') {
      this.ready = true;
      if (this.pending) this.update();
      return;
    }

    try {
      switch (message.action) {
        case 'switchProvider': {
          const id = message.provider;
          if (isProvider(id) && this.getSnapshot().providers.some(provider => provider.id === id)) {
            await this.actions.switchProvider(id);
          }
          return;
        }
        case 'openDashboard': await this.actions.openDashboard(); return;
        case 'openSettings': await this.actions.openSettings(); return;
        case 'refresh': await this.actions.refresh(); return;
        case 'refreshQuotas': await this.actions.refreshQuotas(); return;
      }
    } catch {
      if (this.visibleView() && message.documentId === this.documentId) {
        const copy = I18n.t.statusBar;
        const refresh = message.action === 'refresh' || message.action === 'refreshQuotas';
        void vscode.window.showErrorMessage(refresh ? copy.refreshFailed : copy.error);
      }
    }
  }
}
