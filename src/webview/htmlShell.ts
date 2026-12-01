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

function buildDashboardBootstrap(host: WebviewHost): Record<string, unknown> {
  const locale = I18n.getLocale();
  const { titles: _titles, ...achievementChrome } = achievementCopyFor(locale);
  const popup = I18n.t.popup;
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
    claudeLast30HoursByDay: claudeHourlyDisplayDto(host.hourlyDataForRolling30DaysByDay),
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
  const cached = (name: string, render: () => string): string => this.cachedDataPanel(name, provider, render);
  if (!this.setting('enableAchievements', true) && this.currentTab === 'achievements') {
    this.currentTab = 'today';
  }
  if (provider === 'antigravity' && !this.isDashboardTabAllowed(this.currentTab)) {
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
  const dashboardPanel = (name: string, active: string, content: string): string =>
    '<div id="' + name + '" class="tab-content ' + active + '" role="tabpanel" ' +
    'aria-labelledby="tab-' + name + '"' + (active === 'active' ? '' : ' hidden') + '>' +
    content + '</div>';

  if (!this.setting('showUsageThroughput', false) && !this.setting('showUsageChange', false)) {
    this.usageDiagnosticsRenderCache = undefined;
  }
  const contentEnabled = provider === 'antigravity'
    ? false
    : provider === 'codex'
      ? Boolean(
          this.codexView &&
            (this.setting('codex.optimization.enabled', true) ||
              this.setting('showUsageThroughput', false) ||
              this.setting('showUsageChange', false)),
        )
      : this.contentAnalysis !== null ||
        this.setting('showUsageThroughput', false) ||
        this.setting('showUsageChange', false);
  const contentTabButton = contentEnabled
    ? dashboardTab('content', contentTab, contentActive)
    : '';
  const contentTabContent = contentEnabled
    ? dashboardPanel(
        'content',
        contentActive,
        this.renderContentData(provider) +
          (provider === 'claude'
            ? this.renderCacheWarmth() + this.renderInsights() + this.renderCostliestMessages()
            : ''),
      )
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
    this.renderQuotaBanner(provider) +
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

          ` + dashboardPanel('today', todayActive,
      '<div id="weeklyQuotaPace" data-quota-pace-provider="' + provider + '">' + this.renderWeeklyQuotaPace(provider) + '</div>' +
      cached('today', () => this.renderTodayData(provider))) +
    dashboardPanel('month', rolling30Active, cached('month', () => this.renderMonthData(provider))) +
    dashboardPanel('all', allActive,
      (achievementsEnabled ? '<button id="achievement-statistics-back" class="btn-secondary btn-small achievement-statistics-return" hidden ' +
        'data-refresh-focus-fallback="tab-all" data-action="backFromAchievementStatistics">' +
        this.escapeHtml(achievementCopyFor(I18n.getLocale()).backToBadge) + '</button>' : '') +
      cached('all', () => this.renderAllTimeData(provider))) +
    dashboardPanel('sessions', sessionsActive, cached('sessions', () => this.renderSessionData(provider))) +
    dashboardPanel('projects', projectsActive, cached('projects', () => this.renderProjectData(provider))) +
    contentTabContent +
    (achievementsEnabled ? dashboardPanel('achievements', achievementsActive, this.renderAchievementData()) : '') +
    (provider === 'claude'
      ? dashboardPanel('branches', branchesActive, cached('branches', () => this.renderBranchData())) +
        dashboardPanel('workflows', workflowsActive, cached('workflows', () => this.renderWorkflowData()))
      : '') +
    dashboardPanel('settings', settingsActive, this.renderSettingsPanel(provider)) +
    LIVE_PATCH_PANEL_END + `
        </div>
        </div>
        ${scriptTags}
      </body>
      </html>
    `
  );
}
