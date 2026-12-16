import { createHash } from 'node:crypto';
import * as path from 'node:path';
import * as vscode from 'vscode';

import { ACHIEVEMENT_IMAGE_FILES } from '../achievementIcons';
import { resolveTimeZone } from '../dateKeys';
import { resolveDashboardRoute } from '../dashboardNavigation';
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
    ? Boolean(host.antigravityView)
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
    host.currentTab === 'overview' && host.globalTimeRange !== 'today';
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
    sessionUxCopy: { ...I18n.t.sessionUx, date: popup.date, model: popup.model, project: popup.project, branch: popup.branch },
    sessionDrawerCopy: I18n.t.sessionDrawer,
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
    globalTimeRange: host.globalTimeRange,
    workspaceTab: host.workspaceTab,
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
  const route = resolveDashboardRoute(tab);
  switch (route?.tab) {
    case 'overview': {
      const range = route.timeRange ?? this.globalTimeRange;
      const budgetCard = this.renderBudgetProgressCard();
      if (range === 'today') {
        return budgetCard + '<div id="weeklyQuotaPace" data-quota-pace-provider="' + provider + '">' +
          this.renderWeeklyQuotaPace(provider) + '</div>' +
          cached('today', () => this.renderTodayData(provider));
      }
      if (range === '30d') return budgetCard + cached('month', () => this.renderMonthData(provider));
      if (range !== 'all') return budgetCard + cached('selected-overview', () => this.renderSelectedRangeOverview(provider));
      const achievementsEnabled = this.setting('enableAchievements', true);
      const statsMap = achievementsEnabled ? this.achievementStatisticsSectionsMap() : {};
      const backButton = achievementsEnabled
        ? '<button id="achievement-statistics-back" class="btn-secondary btn-small achievement-statistics-return" hidden ' +
          'data-refresh-focus-fallback="tab-overview" data-action="backFromAchievementStatistics" ' +
          'data-statistics-sections="' + this.escapeHtml(JSON.stringify(statsMap)) + '">' +
          this.escapeHtml(achievementCopyFor(I18n.getLocale()).backToBadge) + '</button>'
        : '';
      return budgetCard + backButton + cached('all', () => this.renderAllTimeData(provider));
    }
    case 'sessions':
      return cached('sessions', () => this.renderSessionData(provider));
    case 'workspaces': {
      const selected = provider === 'claude' ? route.subTab ?? this.workspaceTab : 'projects';
      const t = I18n.t.popup;
      const buttons = ['projects', 'branches', 'workflows'] as const;
      const control = provider === 'claude'
        ? '<div class="dashboard-subviews" role="group" aria-label="' +
          this.escapeHtml(I18n.t.dashboardNavigation.workspaces) + '">' +
          buttons.map((name) => `<button type="button" class="btn-secondary" data-workspace-tab="${name}" aria-pressed="${selected === name}">${this.escapeHtml(t[name])}</button>`).join('') +
          '</div>'
        : '';
      const content = selected === 'branches' ? cached('branches', () => this.renderBranchData())
        : selected === 'workflows' ? cached('workflows', () => this.renderWorkflowData())
          : cached('projects', () => this.renderProjectData(provider));
      return control + content;
    }
    case 'insights':
      if (!isContentTabEnabled(this, provider)) return '';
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
    case 'settings':
      return cached('settings', () => this.renderSettingsPanel(provider));
    default:
      return '';
  }
}

function renderTopNavigation(host: WebviewHost): string {
  const { settings } = I18n.t.popup;
  const settingsActive = host.currentProvider !== 'compare' && host.currentTab === 'settings';
  return `<div class="dashboard-top-navigation">
    ${host.renderProviderTabs()}
    <button type="button" id="tab-settings" class="btn-secondary${settingsActive ? ' active' : ''}" data-dashboard-tab="settings"
      data-action="showTab" data-action-arg="settings" aria-pressed="${settingsActive}"${host.currentProvider === 'compare' ? '' : ' aria-controls="settings"'}>⚙ ${host.escapeHtml(settings)}</button>
  </div>`;
}

function renderTimeRange(host: WebviewHost): string {
  const t = I18n.t.dashboardNavigation;
  const { today, allTime } = I18n.t.popup;
  const range = host.globalTimeRange ?? 'today';
  const custom = typeof range === 'object' ? range : undefined;
  const customTitle = custom ? host.escapeHtml(custom.startDate + ' – ' + custom.endDate) : '';
  const selected = custom ? 'custom' : range;
  const presets = [
    ['today', today], ['7d', t.sevenDays], ['30d', t.thirtyDays], ['all', allTime], ['custom', t.custom],
  ];
  const buttons = presets.map(([key, label]) => {
    const customAttrs = key === 'custom'
      ? ' aria-expanded="false" aria-controls="custom-range-form" aria-describedby="applied-custom-range"' +
        (custom ? ` title="${customTitle}"` : '')
      : '';
    return `<button type="button" class="btn-secondary" data-time-range="${key}" aria-pressed="${key === selected}"${customAttrs}>${host.escapeHtml(label)}</button>`;
  }).join('');
  const hidden = host.currentProvider !== 'compare' && (host.currentTab === 'settings' || host.currentTab === 'achievements');
  return `<div id="dashboard-time-range"${hidden ? ' hidden' : ''}>
    <div class="dashboard-range-presets" role="group" aria-label="${host.escapeHtml(t.timeRange)}">
      <span class="dashboard-range-label" aria-hidden="true">${host.escapeHtml(t.timeRange)}</span>
      ${buttons}
      <span id="applied-custom-range">${customTitle}</span>
    </div>
    <form id="custom-range-form" class="dashboard-custom-range" hidden novalidate>
      <label>${host.escapeHtml(t.startDate)}<input id="custom-range-start" name="startDate" type="date" required value="${custom?.startDate ?? ''}" aria-describedby="custom-range-error"></label>
      <label>${host.escapeHtml(t.endDate)}<input id="custom-range-end" name="endDate" type="date" required value="${custom?.endDate ?? ''}" aria-describedby="custom-range-error"></label>
      <div class="dashboard-range-actions">
        <button type="submit" class="btn-primary" data-action="applyTimeRange">${host.escapeHtml(t.apply)}</button>
        <button type="reset" class="btn-secondary">${host.escapeHtml(t.cancel)}</button>
      </div>
      <p id="custom-range-error" role="alert" data-missing-dates="${host.escapeHtml(t.missingDates)}" data-validation-message="${host.escapeHtml(t.invalidRange)}"></p>
    </form>
  </div>`;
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

function renderRecoveryActions(host: WebviewHost): string {
  return `<div class="actions">
    <button data-action="refresh">${host.escapeHtml(I18n.t.popup.refresh)}</button>
    <button class="btn-secondary" data-action="openSettings">${host.escapeHtml(I18n.t.popup.settings)}</button>
  </div>`;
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
            ${renderRecoveryActions(this)}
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
            <h2>${this.escapeHtml(I18n.dashboardFeedback.noLocalUsage)}</h2>
            <p>${this.escapeHtml(I18n.dashboardFeedback.noLocalUsageHint)}</p>
            ${renderRecoveryActions(this)}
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

function renderDashboardFooter(host: WebviewHost): string {
  const copy = I18n.annualReview;
  return `<footer class="ccu-dashboard-footer"><span>${host.escapeHtml(copy.ratePrompt)}</span> ` +
    `<button type="button" class="ccu-footer-link" data-action="openExtensionRate">${host.escapeHtml(copy.rateLink)}</button></footer>`;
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
          ${renderTopNavigation(this)}
          ${this.renderRefreshState()}
          ${renderTimeRange(this)}
          <div id="provider-panel" role="tabpanel" aria-labelledby="provider-tab-${this.currentProvider}">
            ${LIVE_PATCH_PANEL_START}${this.renderCodexCompare()}${LIVE_PATCH_PANEL_END}
          </div>
          ${renderDashboardFooter(this)}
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
  this.normalizeActiveTabForProvider(provider);
  const copy = I18n.t.dashboardNavigation;
  const popup = I18n.t.popup;
  const providerCopy = provider === 'claude' ? undefined : I18n.t.providers[provider];
  const title = providerCopy?.title ?? popup.title;
  const tabs: [string, string][] = [
    ['overview', copy.overview],
    ['sessions', providerCopy?.sessions ?? popup.sessions],
    ['workspaces', copy.workspaces],
  ];
  if (isContentTabEnabled(this, provider)) tabs.push(['insights', copy.insights]);
  if (this.setting('enableAchievements', true)) tabs.push(['achievements', achievementCopyFor(I18n.getLocale()).tab]);

  const dashboardTab = ([name, label]: [string, string]): string => {
    const selected = this.currentTab === name;
    const focusable = selected || (this.currentTab === 'settings' && name === 'overview');
    return `<button id="tab-${name}" class="tab${selected ? ' active' : ''}" role="tab" data-dashboard-tab="${name}"
      aria-controls="${name}" aria-selected="${selected}" tabindex="${focusable ? 0 : -1}"
      data-action="showTab" data-action-arg="${name}">${this.escapeHtml(label)}</button>`;
  };
  const dashboardPanel = (name: string): string => {
    const active = this.currentTab === name;
    return `<div id="${name}" class="tab-content${active ? ' active' : ''}" role="${name === 'settings' ? 'region' : 'tabpanel'}"
      aria-labelledby="tab-${name}" data-panel-hydrated="${active}"${active ? '' : ' hidden'}>${
      active ? this.renderDashboardTabContent(provider, name) : ''
    }</div>`;
  };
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
          <header>
            <h1>${this.escapeHtml(title)}</h1>
            <div class="actions"><button data-action="refresh" id="refreshNowBtn" class="btn-secondary btn-refresh-now"
              title="${this.escapeHtml(popup.refresh)}">↻ ${this.escapeHtml(popup.refresh)}</button></div>
          </header>
          ${renderTopNavigation(this)}
          ${this.renderRefreshState()}
          <div id="provider-panel" role="tabpanel" aria-labelledby="provider-tab-${this.currentProvider}">
          ${LIVE_PATCH_PANEL_START}
            <div id="ccu-quota-banner" data-quota-banner-provider="${provider}">${this.renderQuotaBanner(provider)}</div>
            <div class="tabs" role="tablist" aria-label="${this.escapeHtml(title)}">${tabs.map(dashboardTab).join('')}</div>
            ${renderTimeRange(this)}
            ${tabs.map(([name]) => dashboardPanel(name)).join('')}
            ${dashboardPanel('settings')}
          ${LIVE_PATCH_PANEL_END}
          </div>
          ${renderDashboardFooter(this)}
        </div>
        ${scriptTags}
      </body>
      </html>`;
}
