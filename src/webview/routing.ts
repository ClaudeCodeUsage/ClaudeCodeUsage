import { createHash } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import * as path from 'node:path';
import * as vscode from 'vscode';

import type { AdviceEffectivenessProvider } from '../adviceEffectiveness/integration';
import { defaultDashboardProvider } from '../codexView';
import {
  BOOTSTRAP_SCRIPT_END,
  BOOTSTRAP_SCRIPT_START,
  DashboardLivePatch,
  LIVE_PATCH_PANEL_END,
  LIVE_PATCH_PANEL_START,
  claudeHourlyDisplayDto,
  markedContent,
  replaceMarkedContent,
} from './types';

export interface ProviderAvailabilityState {
  claude: boolean;
  codex: boolean;
  codexData: boolean;
  antigravity: boolean;
  antigravityData: boolean;
}

export function canShowCompare(availability: ProviderAvailabilityState): boolean {
  const readyCount =
    Number(availability.claude) +
    Number(availability.codexData) +
    Number(availability.antigravityData);
  return readyCount >= 2;
}

export function normalizeCurrentProvider(
  currentProvider: 'claude' | 'codex' | 'antigravity' | 'compare',
  availability: ProviderAvailabilityState,
  initialized = true,
): 'claude' | 'codex' | 'antigravity' | 'compare' {
  const active =
    (currentProvider === 'claude' && availability.claude) ||
    (currentProvider === 'codex' && availability.codex) ||
    (currentProvider === 'antigravity' && availability.antigravity) ||
    (currentProvider === 'compare' && canShowCompare(availability));
  if (!initialized || !active) {
    return defaultDashboardProvider(
      availability.claude,
      availability.codex,
      availability.antigravity,
    );
  }
  return currentProvider;
}

export function isDashboardTabAllowed(
  provider: 'claude' | 'codex' | 'antigravity' | 'compare',
  tab: unknown,
  achievementsEnabled: boolean,
): tab is string {
  if (typeof tab !== 'string') return false;
  if (provider === 'compare') return tab === 'all';
  if (provider === 'antigravity') {
    const tabs = ['today', 'month', 'all', 'sessions', 'projects', 'settings'];
    if (achievementsEnabled) tabs.push('achievements');
    return tabs.includes(tab);
  }
  const tabs = ['today', 'month', 'all', 'sessions', 'projects', 'content', 'settings'];
  if (provider === 'claude') tabs.push('branches', 'workflows');
  if (achievementsEnabled) tabs.push('achievements');
  return tabs.includes(tab);
}

/**
 * Always construct webview resource roots via `vscode.Uri.file(path.join(...))`
 * (never `Uri.joinPath`) and restrict them to the two static asset directories.
 */
export function buildWebviewLocalResourceRoots(extensionPath: string): vscode.Uri[] {
  return [
    vscode.Uri.file(path.join(extensionPath, 'out', 'webview-assets')),
    vscode.Uri.file(path.join(extensionPath, 'assets', 'achievements')),
  ];
}

export type ResolvedWebviewAssets =
  | {
      mode: 'external';
      cspSource: string;
      cssUri: string;
      jsUri: string;
    }
  | {
      mode: 'inline';
      cssText: string;
      jsText: string;
    };

const cachedInlineAssetsByDir = new Map<string, { cssText: string; jsText: string }>();

function locateWebviewAssetsDir(extensionPath?: string): string | undefined {
  const candidates: string[] = [];
  if (extensionPath) {
    candidates.push(path.join(extensionPath, 'out', 'webview-assets'));
  }
  // Works both in tsc dev layout (`out/webview/routing.js`) and esbuild prod (`out/extension.js`)
  candidates.push(path.join(__dirname, 'webview-assets'));
  candidates.push(path.join(__dirname, '..', 'webview-assets'));
  for (const dir of candidates) {
    if (existsSync(path.join(dir, 'dashboard.css')) && existsSync(path.join(dir, 'dashboard.js'))) {
      return dir;
    }
  }
  return undefined;
}

export function readInlineFallbackAssets(extensionPath?: string): { cssText: string; jsText: string } {
  const assetsDir = locateWebviewAssetsDir(extensionPath);
  if (!assetsDir) {
    return { cssText: '', jsText: '' };
  }
  const cached = cachedInlineAssetsByDir.get(assetsDir);
  if (cached) {
    return cached;
  }
  const loaded = {
    cssText: readFileSync(path.join(assetsDir, 'dashboard.css'), 'utf8'),
    jsText: readFileSync(path.join(assetsDir, 'dashboard.js'), 'utf8'),
  };
  cachedInlineAssetsByDir.set(assetsDir, loaded);
  return loaded;
}

export function resolveWebviewAssets(
  webview: vscode.Webview | undefined,
  extensionPath: string | undefined,
): ResolvedWebviewAssets {
  const cspSource = typeof webview?.cspSource === 'string' ? webview.cspSource.trim() : '';
  if (webview?.asWebviewUri && extensionPath && cspSource) {
    const cssPath = path.join(extensionPath, 'out', 'webview-assets', 'dashboard.css');
    const jsPath = path.join(extensionPath, 'out', 'webview-assets', 'dashboard.js');
    try {
      const cssUri = webview.asWebviewUri(vscode.Uri.file(cssPath))?.toString();
      const jsUri = webview.asWebviewUri(vscode.Uri.file(jsPath))?.toString();
      if (cssUri && jsUri) {
        return {
          mode: 'external',
          cspSource,
          cssUri,
          jsUri,
        };
      }
    } catch {
      // Fall through to inline assets when a test double rejects asset URIs.
    }
  }
  const inline = readInlineFallbackAssets(extensionPath);
  return {
    mode: 'inline',
    cssText: inline.cssText,
    jsText: inline.jsText,
  };
}

export function renewBootstrapDocumentId(html: string, nextDocumentId: string): string {
  const bootstrapJson = markedContent(html, BOOTSTRAP_SCRIPT_START, BOOTSTRAP_SCRIPT_END);
  if (bootstrapJson !== undefined) {
    const updatedBootstrap = bootstrapJson.replace(
      /"documentId":"[0-9a-f]{48}"/,
      `"documentId":"${nextDocumentId}"`,
    );
    if (updatedBootstrap !== bootstrapJson) {
      return (
        replaceMarkedContent(html, BOOTSTRAP_SCRIPT_START, BOOTSTRAP_SCRIPT_END, updatedBootstrap) ??
        html
      );
    }
  }
  return html.replace(
    /var __ccuDocumentId = '[0-9a-f]{48}';/,
    `var __ccuDocumentId = '${nextDocumentId}';`,
  );
}

export function computeDashboardLivePatch(
  html: string,
  provider: 'claude' | 'codex' | 'antigravity' | 'compare',
  currentTab: string,
  claudeLast30HoursByDay: ReturnType<typeof claudeHourlyDisplayDto>,
  adviceSnapshotIds: Partial<Record<AdviceEffectivenessProvider, string>>,
): DashboardLivePatch | undefined {
  const panelHtml = markedContent(html, LIVE_PATCH_PANEL_START, LIVE_PATCH_PANEL_END);
  if (panelHtml === undefined) return undefined;
  const panelNeutral = replaceMarkedContent(
    html,
    LIVE_PATCH_PANEL_START,
    LIVE_PATCH_PANEL_END,
    '<provider-panel-data>',
  );
  if (panelNeutral === undefined) return undefined;
  const bootstrapJson = markedContent(panelNeutral, BOOTSTRAP_SCRIPT_START, BOOTSTRAP_SCRIPT_END);
  let structureHtml = panelNeutral;
  if (bootstrapJson !== undefined) {
    try {
      const parsed = JSON.parse(bootstrapJson) as Record<string, unknown>;
      const normalized = JSON.stringify({
        ...parsed,
        claudeLast30HoursByDay: null,
        uiStateMirror: null,
      });
      structureHtml =
        replaceMarkedContent(panelNeutral, BOOTSTRAP_SCRIPT_START, BOOTSTRAP_SCRIPT_END, normalized) ??
        panelNeutral;
    } catch {
      structureHtml = panelNeutral;
    }
  }
  return {
    provider,
    tab: provider === 'compare' ? 'all' : currentTab,
    panelHtml,
    structureKey: createHash('sha256').update(structureHtml, 'utf8').digest('hex'),
    claudeLast30HoursByDay,
    adviceSnapshotIds,
  };
}
