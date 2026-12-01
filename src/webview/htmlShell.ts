import { createHash } from 'node:crypto';
import * as path from 'node:path';
import * as vscode from 'vscode';

import { ACHIEVEMENT_IMAGE_FILES } from '../achievementIcons';
import { resolveTimeZone } from '../dateKeys';
import {
  I18n,
  achievementAppearanceCopyFor,
  achievementCopyFor,
} from '../i18n';
import type { SettingProvider } from '../settings';
import { DEFAULT_SECTIONS } from '../shareCard';
import { resolveWebviewAssets } from './routing';
import { combinedHeatmapUiCopy, localDataUiCopy } from './sharingCopy';
import {
  BOOTSTRAP_SCRIPT_END,
  BOOTSTRAP_SCRIPT_START,
  LIVE_PATCH_PANEL_END,
  LIVE_PATCH_PANEL_START,
  WebviewHost,
  claudeHourlyDisplayDto,
  inlineScriptJson,
} from './types';

export function isContentTabEnabled(host: WebviewHost, provider: SettingProvider): boolean {
  return provider === 'antigravity'
    ? false
    : provider === 'codex'
      ? Boolean(
          host.codexView &&
            (host.setting('codex.optimization.enabled', true) ||
              host.setting('showUsageThroughput', false) ||
              host.setting('showUsageChange', false)),
        )
      : host.contentAnalysis !== null ||
        host.setting('showUsageThroughput', false) ||
        host.setting('showUsageChange', false);
}

function resolveAchievementArtworkBaseUri(host: WebviewHost): string {
  const webview = host.panel?.webview;
  if (webview?.asWebviewUri && host.context?.extensionPath) {
    const sampleFile = ACHIEVEMENT_IMAGE_FILES['astra-regular'];
    const samplePath = path.join(host.context.extensionPath, 'assets', 'achievements', sampleFile);
    try {
      const sampleUri = webview.asWebviewUri(vscode.Uri.file(samplePath))?.toString();
      if (sampleUri && sampleUri.endsWith(sampleFile)) {
        return sampleUri.slice(0, sampleUri.length - sampleFile.length);
      }
    } catch {
      // Fall back to empty when achievement resource URIs are unavailable.
    }
  }
  return '';
}

function buildDashboardBootstrap(host: WebviewHost): Record<string, unknown> {
  const locale = I18n.getLocale();
  const { titles: _titles, ...achievementChrome } = achievementCopyFor(locale);
  const popup = I18n.t.popup;
  const includeClaudeHours =
    host.currentProvider === 'claude' &&
    (host.currentTab === 'month' || host.currentTab === 'all');
  const artworkBaseUri = resolveAchievementArtworkBaseUri(host);
  return {
    documentId: host.dashboardDocumentId,
    locale,
    tz: resolveTimeZone(I18n.getTimezone()),
    currencyDisplay: {
      ...I18n.getCurrencyDisplay(),
      decimalPlaces: I18n.getDecimalPlaces(),
    },
    adviceCopy: popup.adviceEffectiveness,
    dashboardFeedbackCopy: I18n.dashboardFeedback,
    shareCardDefaults: DEFAULT_SECTIONS,
    achievementDismissLabel: popup.dismiss,
    achievementCopy: achievementChrome,
    achievementAppearanceCopy: achievementAppearanceCopyFor(locale),
    achievementNoticesEnabled:
      host.setting('enableAchievements', true) &&
      host.setting('showAchievementNotices', true),
    achievementArtworkBaseUri: artworkBaseUri,
    uiStateMirror: host.uiStateMirror ?? null,
    requestedActiveTab: host.requestedActiveTab ? host.currentTab : null,
    claudeLast30HoursByDay: includeClaudeHours
      ? claudeHourlyDisplayDto(host.hourlyDataForRolling30DaysByDay)
      : {},
    combinedHeatmapCopy: combinedHeatmapUiCopy(locale),
    apiHeatmapCopy: I18n.apiHeatmap,
    sharingWorkspaceCopy: I18n.sharingWorkspace,
    sharingTemplateCommand: host.sharingCommandIntents.pending() ?? null,
    localDataCopy: localDataUiCopy(locale),
    chartLabels: {
      inputTokens: popup.inputTokens,
      outputTokens: popup.outputTokens,
      cacheCreation: popup.cacheCreation,
      cacheRead: popup.cacheRead,
      tokenComposition: popup.tokenComposition,
      noDataMessage: popup.noDataMessage,
      noData: I18n.t.statusBar.noData,
      hourlyBreakdown: popup.hourlyBreakdown,
      dailyBreakdown: popup.dailyBreakdown,
      cost: popup.cost,
      messages: popup.messages,
      hour: popup.hour,
      date: popup.date,
      cacheHitRate: popup.cacheHitRate,
      loading: I18n.t.statusBar.loading,
    },
  };
}

export function computeShellStructureKey(this: WebviewHost): string | undefined {
  let kind: 'main' | 'compare' | undefined;
  if (this.currentTab === 'settings' && this.currentProvider !== 'compare') {
    kind = 'main';
  } else if (this.isLoading) {
    return undefined;
  } else if (
    this.error &&
    !this.providerAvailability.codex &&
    !this.providerAvailability.antigravity
  ) {
    return undefined;
  } else if (
    !this.currentSessionData &&
    !this.todayData &&
    !this.rolling30DayData &&
    !this.providerAvailability.codex &&
    !this.providerAvailability.antigravity
  ) {
    return undefined;
  } else {
    kind = this.currentProvider === 'compare' ? 'compare' : 'main';
  }

  const contentEnabled =
    kind === 'main' ? isContentTabEnabled(this, this.currentProvider as SettingProvider) : false;
  const payload = JSON.stringify([
    kind,
    this.currentProvider,
    I18n.getLocale(),
    resolveTimeZone(I18n.getTimezone()),
    I18n.getCurrencyDisplay(),
    I18n.getDecimalPlaces(),
    this.setting('dashboardAutoRefresh', true),
    this.setting('enableAchievements', true),
    this.setting('showAchievementNotices', true),
    this.providerAvailability.claude,
    this.providerAvailability.codex,
    this.providerAvailability.codexData,
    this.providerAvailability.antigravity,
    this.providerAvailability.antigravityData,
    this.canShowCompare(),
    contentEnabled,
    this.sharingCommandIntents.pending() ?? null,
    resolveAchievementArtworkBaseUri(this),
    Boolean(this.panel?.webview?.asWebviewUri && this.context?.extensionPath),
    typeof this.panel?.webview?.cspSource === 'string' ? this.panel.webview.cspSource.trim() : '',
  ]);
  return createHash('sha256').update(payload, 'utf8').digest('hex');
}

export function renderDashboardTabContent(
  this: WebviewHost,
  provider: SettingProvider,
  tab: string,
): string {
  const cached = (name: string, render: () => string): string =>
    this.cachedDataPanel(name, provider, render);
  switch (tab) {
    case 'today':
      return (
        '<div id="weeklyQuotaPace" data-quota-pace-provider="' +
        provider +
        '">' +
        this.renderWeeklyQuotaPace(provider) +
        '</div>' +
        cached('today', () => this.renderTodayData(provider))
      );
    case 'month':
      return cached('month', () => this.renderMonthData(provider));
    case 'all': {
      const achievementsEnabled = this.setting('enableAchievements', true);
      const statsMap = achievementsEnabled ? this.achievementStatisticsSectionsMap() : {};
      const backButton = achievementsEnabled
        ? '<button id="achievement-statistics-back" class="btn-secondary btn-small achievement-statistics-return" hidden ' +
          'data-refresh-focus-fallback="tab-all" data-action="backFromAchievementStatistics" ' +
          'data-statistics-sections="' +
          this.escapeHtml(JSON.stringify(statsMap)) +
          '">' +
          this.escapeHtml(achievementCopyFor(I18n.getLocale()).backToBadge) +
          '</button>'
        : '';
      return backButton + cached('all', () => this.renderAllTimeData(provider));
    }
    case 'sessions':
      return cached('sessions', () => this.renderSessionData(provider));
    case 'projects':
      return cached('projects', () => this.renderProjectData(provider));
    case 'content':
      if (!isContentTabEnabled(this, provider)) {
        return '';
      }
      return cached('content', () =>
        this.renderContentData(provider) +
        (provider === 'claude'
          ? this.renderCacheWarmth() + this.renderInsights() + this.renderCostliestMessages()
          : ''),
      );
    case 'achievements':
      return this.setting('enableAchievements', true)
        ? cached('achievements', () => this.renderAchievementData())
        : '';
    case 'branches':
      return provider === 'claude' ? cached('branches', () => this.renderBranchData()) : '';
    case 'workflows':
      return provider === 'claude' ? cached('workflows', () => this.renderWorkflowData()) : '';
    case 'settings':
      return cached('settings', () => this.renderSettingsPanel(provider));
    default:
      return '';
  }
}

function renderDocumentAssets(
  host: WebviewHost,
  includeScript: boolean,
): { cspMeta: string; styleTag: string; scriptTags: string } {
  const assets = resolveWebviewAssets(host.panel?.webview, host.context?.extensionPath);
  const bootstrapTag = includeScript
    ? `${BOOTSTRAP_SCRIPT_START}${inlineScriptJson(buildDashboardBootstrap(host))}${BOOTSTRAP_SCRIPT_END}`
    : '';
  if (assets.mode === 'external') {
    const csp = `default-src 'none'; style-src ${assets.cspSource} 'unsafe-inline'; script-src ${assets.cspSource}; img-src data: ${assets.cspSource};`;
    return {
      cspMeta: `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
      styleTag: `<link rel="stylesheet" href="${host.escapeHtml(assets.cssUri)}">`,
      scriptTags: includeScript
        ? `${bootstrapTag}\n        <script src="${host.escapeHtml(assets.jsUri)}"></script>`
        : '',
    };
  }
  const extraImgSource = host.panel?.webview?.cspSource ? ` ${host.panel.webview.cspSource}` : '';
  const csp = `default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data:${extraImgSource};`;
  const safeInlineCss = assets.cssText.replace(/<\/style/gi, '<\\/style');
  const safeInlineJs = assets.jsText.replace(/<\/script/gi, '<\\/script');
  return {
    cspMeta: `<meta http-equiv="Content-Security-Policy" content="${csp}">`,
    styleTag: `<style>${safeInlineCss}</style>`,
    scriptTags: includeScript
      ? `${bootstrapTag}\n        <script>${safeInlineJs}</script>`
      : '',
  };
}

export function getLoadingContent(this: WebviewHost): string {
  const { cspMeta, styleTag } = renderDocumentAssets(this, false);
  return `
      <!DOCTYPE html>
      <html lang="${this.escapeHtml(I18n.getLocale())}">
      <head>
        <meta charset="UTF-8">
        ${cspMeta}
        <title>${I18n.t.popup.title}</title>
        ${styleTag}
      </head>
      <body>
        <div class="container">
          <div class="loading" role="status" aria-live="polite">
            <div class="spinner"></div>
            <p>${I18n.t.statusBar.loading}</p>
          </div>
        </div>
      </body>
      </html>
    `;
}

export function getErrorContent(this: WebviewHost): string {
  const { cspMeta, styleTag, scriptTags } = renderDocumentAssets(this, true);
  return `
      <!DOCTYPE html>
      <html lang="${this.escapeHtml(I18n.getLocale())}">
      <head>
        <meta charset="UTF-8">
        ${cspMeta}
        <title>${I18n.t.popup.title}</title>
        ${styleTag}
      </head>
      <body>
        <div class="container">
          <div class="error" role="alert">
            <h2>${I18n.t.statusBar.error}</h2>
            <p>${this.escapeHtml(this.error ?? '')}</p>
            <button data-action="refresh">${I18n.t.popup.refresh}</button>
          </div>
        </div>
        ${scriptTags}
      </body>
      </html>
    `;
}

export function getNoDataContent(this: WebviewHost): string {
  const { cspMeta, styleTag, scriptTags } = renderDocumentAssets(this, true);
  return `
      <!DOCTYPE html>
      <html lang="${this.escapeHtml(I18n.getLocale())}">
      <head>
        <meta charset="UTF-8">
        ${cspMeta}
        <title>${I18n.t.popup.title}</title>
        ${styleTag}
      </head>
      <body>
        <div class="container">
          <div class="no-data" role="status" aria-live="polite">
            <h2>${I18n.t.statusBar.noData}</h2>
            <p>${I18n.t.popup.noDataMessage}</p>
            <div class="actions">
              <button data-action="refresh">${I18n.t.popup.refresh}</button>
              <button data-action="openSettings">${I18n.t.popup.settings}</button>
            </div>
          </div>
        </div>
        ${scriptTags}
      </body>
      </html>
    `;
}

export function renderProviderTabs(this: WebviewHost): string {
  const button = (
    provider: 'claude' | 'codex' | 'antigravity' | 'compare',
    label: string,
  ): string => {
    const selected = this.currentProvider === provider;
    return `<button id="provider-tab-${provider}" class="provider-tab ${selected ? 'active' : ''}" role="tab" data-provider-target="${provider}" aria-controls="provider-panel" aria-selected="${selected}" tabindex="${selected ? '0' : '-1'}">${this.escapeHtml(label)}</button>`;
  };
  let html = `<nav class="provider-tabs" role="tablist" aria-label="${this.escapeHtml(I18n.t.popup.settingsGroupProviders)}">`;
  const labels = I18n.t.providers;
  if (this.providerAvailability.claude) {
    html += button('claude', labels.claude);
  }
  if (this.providerAvailability.codex) {
    html += button('codex', labels.codexBeta);
  }
  if (this.providerAvailability.antigravity) {
    html += button('antigravity', labels.antigravityBeta);
  }
  if (this.canShowCompare()) {
    html += button('compare', labels.compare);
  }
  return html + '</nav>';
}

export function getAlternateProviderContent(this: WebviewHost): string {
  const title = I18n.t.providers.compare;
  const { cspMeta, styleTag, scriptTags } = renderDocumentAssets(this, true);
  return `
      <!DOCTYPE html>
      <html lang="${this.escapeHtml(I18n.getLocale())}">
      <head>
        <meta charset="UTF-8">
        ${cspMeta}
        <title>${this.escapeHtml(title)}</title>
        ${styleTag}
      </head>
      <body class="${this.setting('dashboardAutoRefresh', true) ? '' : 'auto-off'}">
        <div class="container">
          <header><h1>${this.escapeHtml(title)}</h1><div class="actions"><button data-action="refresh" id="refreshNowBtn" class="btn-secondary btn-refresh-now" title="${this.escapeHtml(I18n.t.popup.refresh)}">↻ ${this.escapeHtml(I18n.t.popup.refresh)}</button></div></header>
          ${this.renderProviderTabs()}
          ${this.renderRefreshState()}
          <div id="provider-panel" role="tabpanel" aria-labelledby="provider-tab-${this.currentProvider}">
            ${LIVE_PATCH_PANEL_START}${this.renderCodexCompare()}${LIVE_PATCH_PANEL_END}
          </div>
        </div>
        ${scriptTags}
      </body>
      </html>`;
}

export function getMainContent(this: WebviewHost): string {
  if (this.currentProvider === 'compare') {
    return this.getAlternateProviderContent();
  }
  const provider: SettingProvider = this.currentProvider;
  if (!this.setting('showUsageThroughput', false) && !this.setting('showUsageChange', false)) {
    this.usageDiagnosticsRenderCache = undefined;
  }
  const contentEnabled = isContentTabEnabled(this, provider);
  if (
    (!this.setting('enableAchievements', true) && this.currentTab === 'achievements') ||
    !this.isDashboardTabAllowed(this.currentTab) ||
    (this.currentTab === 'content' && !contentEnabled)
  ) {
    this.currentTab = 'today';
  }
  const codexCopy = I18n.t.providers.codex;
  const antigravityCopy = I18n.t.providers.antigravity;
  const title = provider === 'codex' ? codexCopy.title : I18n.t.popup.title;
  const documentTitle = provider === 'antigravity' ? antigravityCopy.title : title;
  const refresh = I18n.t.popup.refresh;
  const settings = I18n.t.popup.settings;
  const today = I18n.t.popup.today;
  const middleRangeLabel = provider === 'codex'
    ? codexCopy.last30Days
    : provider === 'antigravity'
      ? antigravityCopy.last30Days
      : I18n.t.popup.last30days;
  const allTime = provider === 'codex'
    ? codexCopy.allTime
    : provider === 'antigravity'
      ? antigravityCopy.allTime
      : I18n.t.popup.allTime;
  const sessions = provider === 'codex'
    ? codexCopy.sessions
    : provider === 'antigravity'
      ? antigravityCopy.sessions
      : I18n.t.popup.sessions;
  const projects = provider === 'codex'
    ? codexCopy.projects
    : provider === 'antigravity'
      ? antigravityCopy.projects
      : I18n.t.popup.projects;
  const contentTab = provider === 'codex' ? codexCopy.recommendations : I18n.t.popup.contentAnalysis;
  const branchesTab = I18n.t.popup.branches;
  const workflowsTab = I18n.t.popup.workflows;
  const settingsTab = I18n.t.popup.settingsTab;
  const achievementsEnabled = this.setting('enableAchievements', true);
  const achievementsTab = achievementCopyFor(I18n.getLocale()).tab;

  const todayActive = this.currentTab === 'today' ? 'active' : '';
  const rolling30Active = this.currentTab === 'month' ? 'active' : '';
  const allActive = this.currentTab === 'all' ? 'active' : '';
  const sessionsActive = this.currentTab === 'sessions' ? 'active' : '';
  const projectsActive = this.currentTab === 'projects' ? 'active' : '';
  const contentActive = this.currentTab === 'content' ? 'active' : '';
  const branchesActive = this.currentTab === 'branches' ? 'active' : '';
  const workflowsActive = this.currentTab === 'workflows' ? 'active' : '';
  const settingsActive = this.currentTab === 'settings' ? 'active' : '';
  const achievementsActive = this.currentTab === 'achievements' ? 'active' : '';

  const dashboardTab = (name: string, label: string, active: string): string => {
    const selected = active === 'active';
    return '<button id="tab-' + name + '" class="tab ' + active +
      '" role="tab" data-dashboard-tab="' + name + '" aria-controls="' + name +
      '" aria-selected="' + selected + '" tabindex="' + (selected ? '0' : '-1') +
      '" data-action="showTab" data-action-arg="' + name + '">' + this.escapeHtml(label) + '</button>';
  };
  const dashboardPanel = (name: string, active: string): string => {
    const isActive = active === 'active';
    return '<div id="' + name + '" class="tab-content' + (isActive ? ' active' : '') + '" role="tabpanel" ' +
      'aria-labelledby="tab-' + name + '" data-panel-hydrated="' + (isActive ? 'true' : 'false') + '"' +
      (isActive ? '' : ' hidden') + '>' +
      (isActive ? this.renderDashboardTabContent(provider, name) : '') +
      '</div>';
  };

  const contentTabButton = contentEnabled
    ? dashboardTab('content', contentTab, contentActive)
    : '';
  const contentTabContent = contentEnabled
    ? dashboardPanel('content', contentActive)
    : '';

  const { cspMeta, styleTag, scriptTags } = renderDocumentAssets(this, true);

  return (
    `
      <!DOCTYPE html>
      <html lang="${this.escapeHtml(I18n.getLocale())}">
      <head>
        <meta charset="UTF-8">
        ${cspMeta}
        <title>` +
    documentTitle +
    `</title>
        ${styleTag}
      </head>
      <body class="${this.setting('dashboardAutoRefresh', true) ? '' : 'auto-off'}">
        <div class="container">
          <header>
            <h1>` +
    documentTitle +
    `</h1>
            <div class="actions">
              <button data-action="refresh" id="refreshNowBtn" class="btn-secondary btn-refresh-now" title="${this.escapeHtml(
                I18n.t.popup.refresh,
              )}">↻ ` +
    refresh +
    `</button>
              ` +
    (provider === 'claude' && contentEnabled
      ? `<button data-action="showTab" data-action-arg="content" class="btn-secondary">✨ ${this.escapeHtml(contentTab)}</button>`
      : '') +
    `
              <button data-action="showTab" data-action-arg="settings" class="btn-secondary">⚙ ` +
    settings +
    `</button>
            </div>
          </header>` +
    this.renderProviderTabs() +
    this.renderRefreshState() +
    `<div id="provider-panel" role="tabpanel" aria-labelledby="provider-tab-${this.currentProvider}">` +
    LIVE_PATCH_PANEL_START +
    '<div id="ccu-quota-banner" data-quota-banner-provider="' + provider + '">' +
    this.renderQuotaBanner(provider) +
    '</div>' +
    `
          <div class="tabs" role="tablist" aria-label="${this.escapeHtml(documentTitle)}">
            ` + dashboardTab('today', today, todayActive) +
    dashboardTab('month', middleRangeLabel, rolling30Active) +
    dashboardTab('all', allTime, allActive) +
    dashboardTab('sessions', sessions, sessionsActive) +
    dashboardTab('projects', projects, projectsActive) +
    contentTabButton +
    (achievementsEnabled ? dashboardTab('achievements', achievementsTab, achievementsActive) : '') +
    (provider === 'claude'
      ? dashboardTab('branches', branchesTab, branchesActive) +
        dashboardTab('workflows', workflowsTab, workflowsActive)
      : '') +
    dashboardTab('settings', settingsTab, settingsActive) + `
          </div>

          ` + dashboardPanel('today', todayActive) +
    dashboardPanel('month', rolling30Active) +
    dashboardPanel('all', allActive) +
    dashboardPanel('sessions', sessionsActive) +
    dashboardPanel('projects', projectsActive) +
    contentTabContent +
    (achievementsEnabled ? dashboardPanel('achievements', achievementsActive) : '') +
    (provider === 'claude'
      ? dashboardPanel('branches', branchesActive) +
        dashboardPanel('workflows', workflowsActive)
      : '') +
    dashboardPanel('settings', settingsActive) +
    LIVE_PATCH_PANEL_END + `
        </div>
        </div>
        ${scriptTags}
      </body>
      </html>
    `
  );
}
