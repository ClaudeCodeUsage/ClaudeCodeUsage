import * as vscode from 'vscode';
import { multiProviderQuota } from './multiProviderQuota';
import { ClaudeApiUsageResponse, ContextWindowInfo, StatusBarMultiMetric, UsageData } from './types';
import type { ClaudeCredentialStatus } from './claudeApiClient';
import type { ClaudeFiveHourBurnEstimate } from './claudeQuotaBurn';
import { claudeQuotaCopyFor } from './claudeUiCopy';
import { I18n, weeklyQuotaPaceCopy } from './i18n';
import {
  CONTEXT_FILL_THRESHOLDS,
  QUOTA_FILL_THRESHOLDS,
  fillLevel,
  compactReset,
  formatMonthlyReset,
  formatQuotaStatusText,
  formatResetCell,
  formatSharePercent,
  worstShownUtilisation,
  FillLevel,
  FillThresholds,
  QuotaStatusOptions,
  ResetCountdownFormat
} from './quotaFormat';
import {
  QuotaCredits,
  QuotaWindow,
  creditsFromUsage,
  liveQuotaWindows,
  normalizeQuotaWindows,
  visibleQuotaWindows
} from './quotaWindows';
import {
  CodexStatusMetric,
  codexQuotaWarningPercent,
  codexQuotaWindowLabel,
  formatCodexStatus,
  visibleCodexQuotaWindows,
} from './codexStatus';
import { CodexUsageScopeView } from './providers/codex/codexUsage';
import { AntigravityUsageView } from './providers/antigravity/antigravityUsage';
import {
  AntigravityStatusMetric,
  antigravityQuotaWarningPercent,
  antigravityQuotaWindowLabel,
  formatAntigravityStatus,
  visibleAntigravityQuotaWindows,
} from './antigravityStatus';
import { ProviderLimitSnapshot, UsageProvider } from './providers/providerTypes';
import {
  adaptClaudeQuotaPace,
  adaptCodexQuotaPace,
  QuotaPaceAdapterEntry,
  QuotaPaceAdapterSnapshot,
  QUOTA_PACE_MAX_WINDOWS,
} from './quotaPaceAdapters';

export interface StatusBarProviderSummary {
  provider: UsageProvider;
  name: string;
  todayCost?: string;
  coreTokens?: string;
  remainingQuota?: string;
  eta?: string;
}

const HOVER_COMMANDS = {
  refresh: 'claudeCodeUsage.refresh',
  switchProvider: 'claudeCodeUsage.switchStatusBarProvider',
  refreshQuotas: 'claudeCodeUsage.refreshAllQuotas',
  settings: 'claudeCodeUsage.openDashboardSettings',
} as const;
const ENABLED_HOVER_COMMANDS = Object.values(HOVER_COMMANDS);
type HoverCommand = typeof HOVER_COMMANDS[keyof typeof HOVER_COMMANDS];

export class StatusBarManager {
  private statusBarItem: vscode.StatusBarItem;
  private quotaItem: vscode.StatusBarItem;
  private contextItem: vscode.StatusBarItem;
  private isLoading: boolean = false;
  // Per-item visibility, driven by the showCost / showContext / quota settings.
  private showCost: boolean = true;
  private showContext: boolean = true;
  private usageLimitTracking: boolean = true;
  // First item shows today's cost ('cost'), this month's cost ('monthly-cost'), or today's token count ('tokens').
  private metric: 'cost' | 'monthly-cost' | 'tokens' = 'cost';
  // Opt-in: nest model-scoped weekly caps into the quota item's weekly figure,
  // as "wk 9% (fable 17%)". Grew out of the weekly-Opus option in PR #38
  // (@wheelbarrel00), which named a single model; the API now scopes these caps
  // itself, so the label follows whatever it reports.
  private showScopedWeekly: boolean = false;
  private codexUsageFormat: string = '';
  private showWeeklyQuotaPace: boolean = false;
  private hoverQuickActions = false;
  private hoverMultiProvider = false;
  private hoverProviders: readonly StatusBarProviderSummary[] = [];
  private lastClaudePace: QuotaPaceAdapterSnapshot | null = null;
  private previousClaudePace: QuotaPaceAdapterSnapshot | null = null;
  // Quota display preferences.
  private quotaFiveHourOnly: boolean = false; // show only the 5h window
  private showResetInBar: boolean = false;    // append reset countdown to the bar
  private resetCountdownFormat: ResetCountdownFormat = 'decimal'; // style of that countdown (#74)
  private quotaFormat: string = '';           // statusBarQuotaFormat; '' keeps the built-in layout
  private provider: UsageProvider = 'claude';
  private combination?: {providers: readonly UsageProvider[]; metric: StatusBarMultiMetric};
  private lastClaudeUsage: {
    todayData: UsageData | null;
    workspaceTodayData: UsageData | null;
    error?: string;
    monthData: UsageData | null;
  } | null = null;
  private lastClaudeQuota: ClaudeApiUsageResponse | null = null;
  private lastClaudeFiveHourBurn: ClaudeFiveHourBurnEstimate | null = null;
  private lastClaudeCredentialStatus: ClaudeCredentialStatus | null = null;
  private lastClaudeContext: ContextWindowInfo | null = null;
  private lastCodex: {
    scope: CodexUsageScopeView;
    metric: CodexStatusMetric;
    limit: ProviderLimitSnapshot | null;
    pace: QuotaPaceAdapterSnapshot | null;
    previousPace: QuotaPaceAdapterSnapshot | null;
  } | null = null;
  private lastAntigravity: {
    view: AntigravityUsageView;
    metric: AntigravityStatusMetric;
    limits: ProviderLimitSnapshot[];
    limit: ProviderLimitSnapshot | null;
  } | null = null;

  constructor() {
    this.statusBarItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.statusBarItem.command = 'claudeCodeUsage.showDetails';
    this.statusBarItem.show();

    // A second, quieter item for the real usage-limit indicator.
    this.quotaItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 99);
    this.quotaItem.command = 'claudeCodeUsage.showDetails';

    // Context-window fill of the current session (like /context).
    this.contextItem = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 98);
    this.contextItem.command = 'claudeCodeUsage.showDetails';

    // Visible from t=0: an empty-text status bar item renders as nothing, so
    // without this the extension appears "missing" until the first full
    // refresh lands (which can lag behind a slow first quota fetch on a cold
    // network). Reported as "usage not showing the first time I open VS Code".
    this.setLoading(true);
  }

  setLoading(loading: boolean): void {
    this.isLoading = loading;
    if (this.combination) return;
    if ((this.provider === 'codex' && this.lastCodex) ||
        (this.provider === 'antigravity' && this.lastAntigravity)) {
      return;
    }
    this.updateStatusBar();
  }

  /** Reuse the three existing entries, one per enabled selection, in provider order. */
  setMultiProviderDisplay(providers: readonly UsageProvider[], metric: StatusBarMultiMetric): void {
    this.combination = { providers, metric };
    this.provider = providers[0] ?? 'claude';
    this.renderCombination();
  }

  private clearCombinedItem(item: vscode.StatusBarItem): void {
    item.hide();
    item.command = 'claudeCodeUsage.showDetails';
    item.backgroundColor = undefined;
    item.text = '';
    item.tooltip = undefined;
  }

  private renderCombination(): void {
    if (!this.combination) return;
    const { providers, metric } = this.combination;
    const enabled = metric === 'usage' ? this.showCost : this.usageLimitTracking;
    const now = Date.now();
    const items = [this.statusBarItem, this.quotaItem, this.contextItem];
    items.forEach((item, index) => {
      const provider = providers[index];
      if (!enabled || !provider) {
        this.clearCombinedItem(item);
        if (!index) {
          item.text = '$(graph)';
          item.command = HOVER_COMMANDS.settings;
          const preference = !provider ? 'statusBarProvider' : metric === 'usage' ? 'showCost' : 'usageLimitTracking';
          const label = I18n.settingText(preference).label ?? (metric === 'usage'
            ? I18n.t.popup.today : I18n.t.popup.quota5h + ' / ' + I18n.t.popup.quotaWeekly);
          item.tooltip = this.withHoverConsole(I18n.t.popup.settings + ' · ' + label);
          item.show();
        }
        return;
      }
      const name = provider === 'codex' ? 'Codex' : provider === 'antigravity' ? 'Antigravity' : 'Claude';
      const prefix = provider === 'codex' ? 'CX' : provider === 'antigravity' ? 'AG' : 'CC';
      item.command = { command: 'claudeCodeUsage.showDetails', title: name, arguments: [provider] };
      item.backgroundColor = undefined;
      if (metric === 'usage') {
        item.text = this.combinedUsageText(provider, now) ?? prefix + ' —';
        const partialNote = provider === 'codex' && this.lastCodex?.scope.indexedSubtotal
          ? ' · ' + I18n.t.providers.codex.indexedSubtotal
          : provider === 'antigravity' && this.lastAntigravity?.view?.coverage?.complete === false
            ? ' · ' + I18n.t.providers.antigravity.partial
            : '';
        item.tooltip = this.withHoverConsole(name + ' · ' + item.text + partialNote);
      } else {
        const quota = multiProviderQuota(provider === 'claude'
          ? {provider, usage: this.lastClaudeQuota}
          : provider === 'codex'
            ? {provider, limit: this.lastCodex?.limit ?? null}
            : {provider, limits: this.lastAntigravity?.limits ?? [], limit: this.lastAntigravity?.limit ?? null},
          metric, now);
        const period = metric === 'weekly' ? 'wk' : '5h';
        const used = quota ? Math.round(quota.usedPercent) + '%' : '—';
        const reset = quota?.resetsAt ? new Date(quota.resetsAt).toISOString() : undefined;
        const countdown = reset && this.showResetInBar ? compactReset(reset, now, this.resetCountdownFormat) : '';
        item.text = prefix + ' ' + period + ' ' + I18n.t.providers.codex.used + ' ' + used +
          (countdown ? ' ↻' + countdown : '');
        item.tooltip = this.withHoverConsole([
          name, quota?.groupLabel, I18n.settingText('statusBarMultiMetric').options?.[metric], used,
          reset && formatResetCell(reset, {now, format: this.resetCountdownFormat}),
        ].filter(Boolean).join(' · '));
        if (quota) item.backgroundColor = this.fillBackground(fillLevel(quota.usedPercent, QUOTA_FILL_THRESHOLDS));
      }
      item.show();
    });
  }

  private combinedUsageText(provider: UsageProvider, now: number): string | undefined {
    if (provider === 'codex') {
      const cx = this.lastCodex;
      if (!cx) return;
      const text = formatCodexStatus(cx.scope, cx.metric, null, now, {usageFormat: this.codexUsageFormat}).text;
      return /^(CX|Codex)\b/i.test(text) ? text : 'CX ' + text;
    }
    if (provider === 'antigravity') {
      const ag = this.lastAntigravity;
      return ag ? formatAntigravityStatus(ag.view.today, ag.metric, null, now).text : undefined;
    }
    const usage = this.lastClaudeUsage;
    if (!usage?.todayData || usage.error) return;
    if (this.metric === 'monthly-cost') {
      return usage.monthData ? 'CC $(calendar) ' + I18n.formatCurrency(usage.monthData.totalCost) : undefined;
    }
    const d = usage.todayData;
    return 'CC ' + (this.metric === 'tokens'
      ? I18n.formatTokensCompact(d.totalInputTokens + d.totalOutputTokens + d.totalCacheCreationTokens + d.totalCacheReadTokens)
      : I18n.formatCurrency(d.totalCost));
  }

  setProvider(provider: UsageProvider): void {
    if (this.combination) {
      this.combination = undefined;
      for (const item of [this.statusBarItem, this.quotaItem, this.contextItem]) this.clearCombinedItem(item);
      if (provider === 'claude' && !this.lastClaudeUsage) this.showNoData();
    }
    this.provider = provider;
    if (provider === 'codex') {
      this.contextItem.hide();
      if (this.lastCodex) {
        this.renderCodex(
          this.lastCodex.scope,
          this.lastCodex.metric,
          this.lastCodex.limit,
          this.lastCodex.pace,
          this.lastCodex.previousPace,
        );
      } else if (!this.isLoading) {
        this.statusBarItem.text = 'CX —';
        this.statusBarItem.tooltip = this.withHoverConsole(I18n.t.providers.codex.noDailyData);
        this.statusBarItem.backgroundColor = undefined;
        this.quotaItem.hide();
        this.applyCostVisibility();
      }
      return;
    }
    if (provider === 'antigravity') {
      this.contextItem.hide();
      if (this.lastAntigravity) {
        this.renderAntigravity(
          this.lastAntigravity.view,
          this.lastAntigravity.metric,
          this.lastAntigravity.limits,
          this.lastAntigravity.limit,
        );
      } else if (!this.isLoading) {
        this.statusBarItem.text = 'AG —';
        this.statusBarItem.tooltip = this.withHoverConsole('Antigravity');
        this.statusBarItem.backgroundColor = undefined;
        this.quotaItem.hide();
        this.applyCostVisibility();
      }
      return;
    }
    if (this.lastClaudeUsage) {
      this.updateUsageData(
        this.lastClaudeUsage.todayData,
        this.lastClaudeUsage.workspaceTodayData,
        this.lastClaudeUsage.error,
        undefined,
        this.lastClaudeUsage.monthData,
      );
    }
    this.updateQuota(
      this.lastClaudeQuota,
      this.lastClaudePace,
      this.previousClaudePace,
      this.lastClaudeFiveHourBurn,
      this.lastClaudeCredentialStatus,
    );
    this.updateContext(this.lastClaudeContext);
  }

  setHoverOptions({ quickActions, multiProvider }: { quickActions: boolean; multiProvider: boolean }): void {
    if (this.hoverQuickActions === quickActions && this.hoverMultiProvider === multiProvider) return;
    this.hoverQuickActions = quickActions;
    this.hoverMultiProvider = multiProvider;
    this.renderHoverChanges();
  }

  setMultiProviderSummary(providers: readonly StatusBarProviderSummary[]): void {
    if (providers.length === this.hoverProviders.length && providers.every((entry, index) => {
      const previous = this.hoverProviders[index];
      return entry.provider === previous.provider && entry.name === previous.name &&
        entry.todayCost === previous.todayCost && entry.coreTokens === previous.coreTokens &&
        entry.remainingQuota === previous.remainingQuota && entry.eta === previous.eta;
    })) return;
    this.hoverProviders = providers;
    if (this.hoverQuickActions || this.hoverMultiProvider) this.renderHoverChanges();
  }

  private renderHoverChanges(): void {
    if (this.combination) return this.renderCombination();
    const wasLoading = this.isLoading;
    this.setProvider(this.provider);
    if (wasLoading) this.setLoading(true);
  }

  private withHoverConsole(tooltip: string | vscode.MarkdownString): string | vscode.MarkdownString {
    if (!this.hoverQuickActions && !this.hoverMultiProvider) return tooltip;
    const md = typeof tooltip === 'string'
      ? new vscode.MarkdownString().appendMarkdown(this.escapeHoverText(tooltip))
      : tooltip;
    const providers = this.hoverProviders;
    const popup = I18n.t.popup;
    const copy = I18n.t.statusBar;

    if (this.hoverMultiProvider && providers.length) {
      const row = (label: string, values: readonly (string | undefined)[]): void => {
        md.appendMarkdown(`| ${label} | ${values.map((value) => value ? this.escapeHoverText(value) : '—').join(' | ')} |\n`);
      };
      md.appendMarkdown('\n\n');
      row(popup.today, providers.map((entry) => entry.name));
      md.appendMarkdown(`|:--|${providers.map(() => '--:|').join('')}\n`);
      row(popup.cost, providers.map((entry) => entry.todayCost));
      row(copy.coreTokens, providers.map((entry) => entry.coreTokens));
      row(copy.quotaRemaining, providers.map((entry) => entry.remainingQuota));
      if (providers.some((entry) => entry.eta)) row(copy.fiveHourEta, providers.map((entry) => entry.eta));
    }
    if (this.hoverQuickActions) {
      const link = (label: string, command: HoverCommand, provider?: UsageProvider): string => {
        const args = provider ? `?${encodeURIComponent(JSON.stringify([provider]))}` : '';
        return `[${this.escapeHoverText(label)}](command:${command}${args})`;
      };
      const actions = [
        link(`↻ ${popup.refresh}`, HOVER_COMMANDS.refresh),
        ...providers.map(({ name, provider }) => {
          const action = link(name, HOVER_COMMANDS.switchProvider, provider);
          return provider === this.provider ? `**${action}**` : action;
        }),
        link(`⚡ ${copy.refreshQuota}`, HOVER_COMMANDS.refreshQuotas),
        link(`⚙ ${popup.settings}`, HOVER_COMMANDS.settings),
      ];
      md.isTrusted = { enabledCommands: ENABLED_HOVER_COMMANDS };
      md.appendMarkdown(`\n\n${actions.join(' · ')}`);
    }
    return md;
  }

  /** Apply the showCost / showContext settings. Hiding takes effect
   * immediately; re-showing happens on the next data update (the caller
   * triggers a refresh right after a config change). */
  setVisibility(
    showCost: boolean,
    showContext: boolean,
    usageLimitTracking: boolean = true,
    metric: 'cost' | 'monthly-cost' | 'tokens' = 'cost',
    showScopedWeekly: boolean = false,
    quotaFiveHourOnly: boolean = false,
    showResetInBar: boolean = false,
    resetCountdownFormat: ResetCountdownFormat = 'decimal',
    quotaFormat: string = '',
    showWeeklyQuotaPace: boolean = false,
    codexUsageFormat: string = '',
  ): void {
    this.showCost = showCost;
    this.showContext = showContext;
    this.usageLimitTracking = usageLimitTracking;
    this.metric = metric;
    this.showScopedWeekly = showScopedWeekly;
    this.quotaFiveHourOnly = quotaFiveHourOnly;
    this.showResetInBar = showResetInBar;
    this.resetCountdownFormat = resetCountdownFormat;
    this.quotaFormat = quotaFormat;
    this.codexUsageFormat = codexUsageFormat;
    this.showWeeklyQuotaPace = showWeeklyQuotaPace && usageLimitTracking;
    if (!this.showWeeklyQuotaPace) {
      this.lastClaudePace = null;
      this.previousClaudePace = null;
      if (this.lastCodex) {
        this.lastCodex.pace = null;
        this.lastCodex.previousPace = null;
      }
    }
    if (this.combination) return this.renderCombination();
    if (!showContext) {
      this.contextItem.hide();
    }
    if (!usageLimitTracking) {
      this.quotaItem.hide();
    }
    // Re-apply the first item — it may need to become an icon-only entry point.
    this.applyCostVisibility();
    if (this.provider === 'codex' && this.lastCodex) {
      this.renderCodex(
        this.lastCodex.scope,
        this.lastCodex.metric,
        this.lastCodex.limit,
        this.lastCodex.pace,
        this.lastCodex.previousPace,
      );
    } else if (this.provider === 'antigravity' && this.lastAntigravity) {
      this.renderAntigravity(
        this.lastAntigravity.view,
        this.lastAntigravity.metric,
        this.lastAntigravity.limits,
        this.lastAntigravity.limit,
      );
    } else if (this.provider === 'claude' && this.lastClaudeQuota) {
      this.updateQuota(
      this.lastClaudeQuota,
      this.lastClaudePace,
      this.previousClaudePace,
      this.lastClaudeFiveHourBurn,
      this.lastClaudeCredentialStatus,
    );
    }
  }

  /** Show / hide the first status-bar item per the showCost setting. When cost
   * is off, the item normally hides — UNLESS quota and context are unavailable
   * for the selected provider/settings, in which case there would be NO
   * clickable way back into the dashboard. In that all-off case we keep it as
   * an icon-only entry point. Every method that sets the item's text calls
   * this, so it reappears (or collapses to the entry icon) as soon as a setting
   * changes. */
  private applyCostVisibility(): void {
    if (this.showCost) {
      this.statusBarItem.show();
      return;
    }
    const hasContextEntry = this.provider === 'claude' && this.showContext;
    if (!hasContextEntry && !this.usageLimitTracking) {
      // Sole remaining entry point: an icon that opens the dashboard.
      this.statusBarItem.text = '$(graph)';
      this.statusBarItem.tooltip = this.withHoverConsole(I18n.t.popup.title);
      this.statusBarItem.backgroundColor = undefined;
      this.statusBarItem.show();
    } else {
      this.statusBarItem.hide();
    }
  }

  updateUsageData(
    todayData: UsageData | null,
    workspaceTodayData?: UsageData | null,
    error?: string,
    usageLimits?: ClaudeApiUsageResponse | null,
    monthData?: UsageData | null
  ): void {
    this.lastClaudeUsage = {
      todayData,
      workspaceTodayData: workspaceTodayData ?? null,
      error,
      monthData: monthData ?? null,
    };
    if (this.combination) return this.renderCombination();
    if (this.provider !== 'claude') {
      return;
    }
    // Quota is account-level and decoupled from local-data state: the caller
    // is expected to call updateQuota() separately so workspaces without
    // history still see it. We only touch the cost item here.
    this.isLoading = false;

    if (error) {
      this.showError(error);
      return;
    }

    if (!todayData) {
      this.showNoData();
      return;
    }

    this.showTodayData(todayData, workspaceTodayData ?? null, monthData ?? null);
    // The usageLimits arg is kept for callers that want a single-call update
    // path; quota was already refreshed earlier in this cycle.
    if (usageLimits !== undefined) {
      this.updateQuota(usageLimits);
    }
  }

  private updateStatusBar(): void {
    if (this.isLoading) {
      this.statusBarItem.text = `$(sync~spin) ${I18n.t.statusBar.loading}`;
      this.statusBarItem.tooltip = this.withHoverConsole(I18n.t.statusBar.loading);
      this.applyCostVisibility();
      return;
    }
  }

  private showTodayData(todayData: UsageData, workspaceTodayData: UsageData | null, monthData: UsageData | null): void {
    // Primary figure = today across all projects; secondary = today for the
    // current workspace, so you can see this project's share next to the global
    // total. Both reset at midnight. The metric setting switches cost ↔ tokens ↔ monthly cost.
    const ws = workspaceTodayData ?? null;
    const totalTokens = (d: UsageData): number =>
      d.totalInputTokens + d.totalOutputTokens + d.totalCacheCreationTokens + d.totalCacheReadTokens;
    let text: string;
    if (this.metric === 'tokens') {
      text = `$(symbol-number) ${I18n.formatTokensCompact(totalTokens(todayData))}`;
      if (ws) {
        text += ` $(folder) ${I18n.formatTokensCompact(totalTokens(ws))}`;
      }
    } else if (this.metric === 'monthly-cost') {
      text = `$(calendar) ${I18n.formatCurrency(monthData?.totalCost ?? 0)}`;
    } else {
      text = `$(pulse) ${I18n.formatCurrency(todayData.totalCost)}`;
      // Show the workspace figure whenever a workspace is open — including
      // $0.00; hiding it at zero read as a bug ("where did my number go?").
      if (ws) {
        text += ` $(folder) ${I18n.formatCurrency(ws.totalCost)}`;
      }
    }
    this.statusBarItem.text = text;

    this.statusBarItem.tooltip = this.withHoverConsole(this.metric === 'monthly-cost'
      ? this.createMonthlyTooltip(monthData)
      : this.createTooltip(todayData, ws));
    this.statusBarItem.backgroundColor = undefined;
    this.applyCostVisibility();
  }

  /**
   * Update the context-window indicator with the current session's fill
   * (estimated from the latest log record — see getCurrentContextInfo).
   * Hidden when there is no current session or the setting is off.
   */
  updateContext(info: ContextWindowInfo | null): void {
    this.lastClaudeContext = info;
    if (this.combination) return;
    if (this.provider !== 'claude') {
      this.contextItem.hide();
      return;
    }
    if (!info || !this.showContext || info.windowTokens <= 0) {
      this.contextItem.hide();
      return;
    }
    const pct = Math.min(100, (info.contextTokens / info.windowTokens) * 100);
    // "~" marks an estimated (guessed) window size so the % doesn't read as exact.
    const approx = info.estimated ? '~' : '';
    this.contextItem.text = `$(layers) ${approx}${Math.round(pct)}%`;

    // Amber at 80%, red at 95% — see CONTEXT_FILL_THRESHOLDS for why this no
    // longer matches the quota item.
    this.contextItem.backgroundColor = this.fillBackground(fillLevel(pct, CONTEXT_FILL_THRESHOLDS));

    const t = I18n.t.popup;
    const md = new vscode.MarkdownString();
    md.supportThemeIcons = true;
    md.supportHtml = true;
    md.appendMarkdown(`**${t.contextWindow}** — ${this.escapeTrustedDetail(info.model)}\n\n`);
    // One HTML table following the tooltip convention — left column is the
    // label / visual, right column is the value. So the bar sits on the left and
    // its percentage on the right, lining up with the figures below. "~" marks a
    // guessed window size (see the override setting).
    const freeSpace = Math.max(0, info.windowTokens - info.contextTokens);
    const num = (n: number): string => I18n.formatNumber(n);
    let html = '<table>';
    html += `<tr><td>${this.progressBarSvg(pct, 30, CONTEXT_FILL_THRESHOLDS)}</td><td align="right"><b>${pct.toFixed(1)}%</b></td></tr>`;
    html += `<tr><td>${t.inputTokens}</td><td align="right">${num(info.inputTokens)}</td></tr>`;
    html += `<tr><td>${t.cacheRead}</td><td align="right">${num(info.cacheReadTokens)}</td></tr>`;
    html += `<tr><td>${t.cacheCreation}</td><td align="right">${num(info.cacheCreationTokens)}</td></tr>`;
    html += `<tr><td>${t.contextLeft}</td><td align="right">${num(freeSpace)} / ${approx}${num(info.windowTokens)}</td></tr>`;
    html += '</table>';
    md.appendMarkdown(html + '\n\n');
    // Two short, actionable lines (the rest of the explanation lives in Settings).
    md.appendMarkdown(`*${t.contextHint}*  \n*${t.contextHintCompact}*`);
    this.contextItem.tooltip = this.withHoverConsole(md);
    this.contextItem.show();
  }

  setClaudeQuotaMeta(
    fiveHourBurn: ClaudeFiveHourBurnEstimate | null,
    credentialStatus: ClaudeCredentialStatus | null,
  ): void {
    this.lastClaudeFiveHourBurn = fiveHourBurn;
    this.lastClaudeCredentialStatus = credentialStatus;
  }

  /**
   * Update the quota indicator with real 5-hour / weekly utilisation from the
   * OAuth usage API. Hidden when the data is unavailable (e.g. not signed in).
   * Public so it can be refreshed on its own while the rest of the UI is idle.
   */
  updateQuota(
    usageLimits: ClaudeApiUsageResponse | null,
    pace: QuotaPaceAdapterSnapshot | null = null,
    previousPace: QuotaPaceAdapterSnapshot | null = null,
    fiveHourBurn?: ClaudeFiveHourBurnEstimate | null,
    credentialStatus?: ClaudeCredentialStatus | null,
  ): void {
    this.lastClaudeQuota = usageLimits;
    if (fiveHourBurn !== undefined) this.lastClaudeFiveHourBurn = fiveHourBurn;
    if (credentialStatus !== undefined) this.lastClaudeCredentialStatus = credentialStatus;
    const activeBurn = this.lastClaudeFiveHourBurn;
    const activeCred = this.lastClaudeCredentialStatus;
    this.lastClaudePace = this.showWeeklyQuotaPace && this.usageLimitTracking ? pace : null;
    this.previousClaudePace = this.lastClaudePace ? previousPace : null;
    if (this.combination) return this.renderCombination();
    if (this.provider !== 'claude') {
      return;
    }
    if (!this.usageLimitTracking) {
      this.quotaItem.hide();
      return;
    }
    // Normalize first: the API exposes quota windows two ways and only the
    // generic `limits` array still carries the per-model caps. See
    // quotaWindows.ts. liveQuotaWindows then drops or zeroes anything whose
    // period has rolled over, because when the OAuth fetch starts failing the
    // caller keeps handing us the last successful response.
    // visibleQuotaWindows then hides per-model caps sitting at 0%, applied once
    // here so the bar text, its warning colour, and the tooltip all agree.
    const live = visibleQuotaWindows(liveQuotaWindows(normalizeQuotaWindows(usageLimits)));
    // The status bar must stay clean: the default is the airy "5h 6% · wk 1%";
    // reset countdowns are opt-in (showResetInStatusBar), full reset detail
    // lives in the tooltip. The dense colon-heavy form is deliberately gone.
    // See quotaFormat.ts (pure + unit-tested).
    const opts: QuotaStatusOptions = {
      showReset: this.showResetInBar,
      fiveHourOnly: this.quotaFiveHourOnly,
      showScopedWeekly: this.showScopedWeekly,
      resetFormat: this.resetCountdownFormat,
      // When set this names the windows itself, so the toggles above no longer apply.
      template: this.quotaFormat,
      fiveHourBurn: activeBurn
        ? { status: activeBurn.status, projectedSecondsToCap: activeBurn.projectedSecondsToCap }
        : null,
    };
    const text = formatQuotaStatusText(live, opts);
    if (!text) {
      this.quotaItem.hide();
      return;
    }
    const worstPct = worstShownUtilisation(live, opts);

    this.quotaItem.text = `$(dashboard) ${text}`;

    // Stay quiet until usage actually gets high (amber at 75%, red at 90%, as
    // the official Claude app does — QUOTA_FILL_THRESHOLDS).
    this.quotaItem.backgroundColor = this.fillBackground(fillLevel(worstPct, QUOTA_FILL_THRESHOLDS));

    const tooltip = this.createQuotaTooltip(live, creditsFromUsage(usageLimits), activeBurn, activeCred);
    if (this.showWeeklyQuotaPace && this.lastClaudePace) {
      const raw = normalizeQuotaWindows(usageLimits);
      const entries = adaptClaudeQuotaPace({ enabled: true, now: Date.now(), snapshot: this.lastClaudePace, previous: this.previousClaudePace });
      this.appendQuotaPace(tooltip, entries, (entry) => {
        const window = raw[entry.slot];
        const evidence = this.lastClaudePace?.windows.find((w) => w.slot === entry.slot);
        if (!window || !evidence || raw.length > QUOTA_PACE_MAX_WINDOWS || window.kind !== entry.kind ||
            !this.hasRawClaudePaceNumber(usageLimits, window) ||
            window.utilization !== evidence.usedPercent || Date.parse(window.resetsAt) !== evidence.resetAt) return null;
        return this.quotaRowLabel(window);
      });
    }
    this.quotaItem.tooltip = this.withHoverConsole(tooltip);
    this.quotaItem.show();
  }

  /** normalizeQuotaWindows intentionally tolerates invalid numeric fields for
   * the existing quota display. That fallback has no prediction authority.
   * Unknown weekly-group kinds also cannot establish a seven-day duration.
   */
  private hasRawClaudePaceNumber(usage: ClaudeApiUsageResponse | null, window: QuotaWindow): boolean {
    if (!usage) return false;
    const entries = usage.limits;
    if (Array.isArray(entries) && entries.length > 0) {
      if (entries.length > QUOTA_PACE_MAX_WINDOWS) return false;
      const usesEntries = entries.some((entry) => ['session', 'weekly_all', 'weekly_scoped'].includes(entry.kind ?? '') ||
        entry.group === 'session' || entry.group === 'weekly');
      if (usesEntries) {
        const matches = entries.filter((entry) => entry.kind === window.kind &&
          (window.kind === 'weekly_all' || (entry.scope?.model?.display_name || entry.scope?.surface || undefined) === window.scopeLabel));
        return matches.length === 1 && typeof matches[0].percent === 'number' &&
          Number.isFinite(matches[0].percent) && matches[0].percent === window.utilization &&
          matches[0].resets_at === window.resetsAt;
      }
    }
    const legacy = window.kind === 'weekly_all' ? usage.seven_day :
      window.scopeLabel === 'Opus' ? usage.seven_day_opus :
      window.scopeLabel === 'Sonnet' ? usage.seven_day_sonnet : null;
    return !!legacy && typeof legacy.utilization === 'number' && Number.isFinite(legacy.utilization) &&
      legacy.utilization === window.utilization && legacy.resets_at === window.resetsAt;
  }

  updateCodex(
    scope: CodexUsageScopeView,
    metric: CodexStatusMetric,
    limit: ProviderLimitSnapshot | null,
    pace: QuotaPaceAdapterSnapshot | null = null,
    previousPace: QuotaPaceAdapterSnapshot | null = null,
  ): void {
    const retainedPace = this.showWeeklyQuotaPace && this.usageLimitTracking ? pace : null;
    this.lastCodex = { scope, metric, limit, pace: retainedPace, previousPace: retainedPace ? previousPace : null };
    if (this.combination) return this.renderCombination();
    if (this.provider === 'codex') {
      this.renderCodex(scope, metric, limit, this.lastCodex.pace, this.lastCodex.previousPace);
    }
  }

  /** A replaced/cleared source owns neither the old totals nor its quota. */
  clearCodex(): void {
    const hadSnapshot = this.lastCodex !== null;
    this.lastCodex = null;
    if (this.combination) return this.renderCombination();
    if (this.provider !== 'codex' || !hadSnapshot) return;
    this.quotaItem.text = '';
    this.quotaItem.tooltip = undefined;
    this.quotaItem.backgroundColor = undefined;
    this.setProvider('codex');
  }

  updateAntigravity(
    view: AntigravityUsageView,
    metric: AntigravityStatusMetric,
    limits: ProviderLimitSnapshot[],
    limit: ProviderLimitSnapshot | null,
  ): void {
    this.lastAntigravity = { view, metric, limits, limit };
    if (this.combination) return this.renderCombination();
    if (this.provider === 'antigravity') {
      this.renderAntigravity(view, metric, limits, limit);
    }
  }

  clearAntigravity(): void {
    const hadSnapshot = this.lastAntigravity !== null;
    this.lastAntigravity = null;
    if (this.combination) return this.renderCombination();
    if (this.provider !== 'antigravity' || !hadSnapshot) return;
    this.quotaItem.text = '';
    this.quotaItem.tooltip = undefined;
    this.quotaItem.backgroundColor = undefined;
    this.setProvider('antigravity');
  }

  private renderAntigravity(
    view: AntigravityUsageView,
    metric: AntigravityStatusMetric,
    limits: ProviderLimitSnapshot[],
    limit: ProviderLimitSnapshot | null,
  ): void {
    const now = Date.now();
    const quotaOptions = {
      quotaFiveHourOnly: this.quotaFiveHourOnly,
      showResetInBar: this.showResetInBar,
      resetCountdownFormat: this.resetCountdownFormat,
    };
    const formatted = formatAntigravityStatus(view.today, metric, limit, now, quotaOptions);
    this.isLoading = false;
    this.statusBarItem.text = formatted.text;
    this.statusBarItem.backgroundColor = undefined;

    const md = new vscode.MarkdownString();
    md.supportThemeIcons = true;
    md.appendMarkdown(`**Antigravity — ${I18n.t.popup.today}**\n\n`);
    if (view.today.partial) {
      md.appendMarkdown(`_${I18n.t.providers.codex.indexedSubtotal}_\n\n`);
    }
    md.appendMarkdown(`| ${I18n.t.popup.totalTokens} | ${I18n.formatNumber(view.today.totals.processed)} |\n`);
    md.appendMarkdown('|:--|--:|\n');
    md.appendMarkdown(`| Fresh Input | ${I18n.formatNumber(view.today.totals.input - view.today.totals.cachedInput)} |\n`);
    md.appendMarkdown(`| ${I18n.t.popup.cacheRead} | ${I18n.formatNumber(view.today.totals.cachedInput)} |\n`);
    md.appendMarkdown(`| ${I18n.t.popup.outputTokens} | ${I18n.formatNumber(view.today.totals.output)} |\n`);
    if (view.today.apiEquivalent.pricedTokens > 0) {
      md.appendMarkdown(`| API-equivalent | ${I18n.formatCurrency(view.today.apiEquivalent.equivalentUsd)} |\n`);
    }
    this.statusBarItem.tooltip = this.withHoverConsole(md);
    this.applyCostVisibility();

    if (this.usageLimitTracking && formatted.limitText && limit) {
      this.quotaItem.text = `$(dashboard) ${formatted.limitText}`;
      this.quotaItem.tooltip = this.withHoverConsole(
        this.createAntigravityQuotaTooltip(limits.length > 0 ? limits : [limit], now),
      );
      this.quotaItem.backgroundColor = this.fillBackground(
        fillLevel(antigravityQuotaWarningPercent(limit, quotaOptions), QUOTA_FILL_THRESHOLDS),
      );
      this.quotaItem.show();
    } else {
      this.quotaItem.hide();
    }
    this.contextItem.hide();
  }

  private createAntigravityQuotaTooltip(
    limits: readonly ProviderLimitSnapshot[],
    now: number,
  ): vscode.MarkdownString {
    const t = I18n.t.popup;
    const md = new vscode.MarkdownString();
    md.supportThemeIcons = true;
    md.supportHtml = true;
    md.appendMarkdown(`**Antigravity ${I18n.t.providers.codex.usageLimits}**\n\n`);
    for (const group of limits) {
      if (group.limitName) {
        md.appendMarkdown(`**${this.escapeTrustedDetail(group.limitName, true)}**\n\n`);
      }
      const windows = visibleAntigravityQuotaWindows(group.windows, {
        quotaFiveHourOnly: this.quotaFiveHourOnly,
      });
      md.appendMarkdown(`<table>\n`);
      md.appendMarkdown(
        `<tr><th align="left">${t.quotaWindow}</th>` +
        `<th></th><th align="right">${t.share}</th>` +
        `<th align="right">${t.resets}</th></tr>\n`,
      );
      for (const window of windows) {
        const pct = Math.max(0, Math.min(100, window.usedPercent));
        const label = window.windowMinutes === 5 * 60
          ? t.quota5h
          : window.windowMinutes === 7 * 24 * 60
            ? t.quotaWeekly
            : antigravityQuotaWindowLabel(window.windowMinutes, window.label);
        const reset = window.resetsAt === undefined
          ? '—'
          : formatResetCell(new Date(window.resetsAt).toISOString(), {
              format: this.resetCountdownFormat,
              now,
            });
        md.appendMarkdown(
          this.quotaRowHtml(label, `${Math.round(pct)}%`, pct, reset, true),
        );
      }
      md.appendMarkdown(`</table>\n\n`);
    }
    return md;
  }

  private renderCodex(
    scope: CodexUsageScopeView,
    metric: CodexStatusMetric,
    limit: ProviderLimitSnapshot | null,
    pace: QuotaPaceAdapterSnapshot | null = null,
    previousPace: QuotaPaceAdapterSnapshot | null = null,
  ): void {
    const now = Date.now();
    const quotaOptions = { quotaFiveHourOnly: this.quotaFiveHourOnly, usageFormat: this.codexUsageFormat };
    const formatted = formatCodexStatus(
      scope,
      metric,
      limit,
      now,
      quotaOptions,
    );
    const copy = I18n.t.providers.codex;
    this.isLoading = false;
    this.statusBarItem.text = formatted.text;
    this.statusBarItem.backgroundColor = undefined;
    const md = new vscode.MarkdownString();
    md.appendMarkdown(`**${copy.title} — ${I18n.t.popup.today}**\n\n`);
    if (scope.indexedSubtotal) {
      md.appendMarkdown(`_${copy.indexedSubtotal} — ${copy.indexingInProgress}_\n\n`);
    }
    md.appendMarkdown(`| ${copy.processed} | ${I18n.formatNumber(scope.total.processed)} |\n`);
    md.appendMarkdown('|:--|--:|\n');
    md.appendMarkdown(`| ${copy.fresh} | ${I18n.formatNumber(scope.total.fresh)} |\n`);
    md.appendMarkdown(`| ${copy.output} | ${I18n.formatNumber(scope.total.output)} |\n`);
    md.appendMarkdown(`| ${copy.reasoning} | ${I18n.formatNumber(scope.total.reasoning)} |\n`);
    md.appendMarkdown(`| ${copy.childThreads} | ${I18n.formatNumber(scope.childThreads)} |\n`);
    this.statusBarItem.tooltip = this.withHoverConsole(md);
    this.applyCostVisibility();

    if (
      this.usageLimitTracking &&
      formatted.limitText &&
      formatted.limit &&
      limit
    ) {
      this.quotaItem.text = `$(dashboard) ${formatted.limitText}`;
      this.quotaItem.tooltip = this.withHoverConsole(this.createCodexQuotaTooltip(limit, now, pace, previousPace));
      this.quotaItem.backgroundColor = this.fillBackground(
        fillLevel(codexQuotaWarningPercent(limit, now, quotaOptions), QUOTA_FILL_THRESHOLDS),
      );
      this.quotaItem.show();
    } else {
      this.quotaItem.hide();
    }
    this.contextItem.hide();
  }

  private showNoData(): void {
    this.statusBarItem.text = `$(circle-slash) ${I18n.t.statusBar.noData}`;
    this.statusBarItem.tooltip = this.withHoverConsole(I18n.t.statusBar.notRunning);
    this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
    this.applyCostVisibility();
  }

  private showError(error: string): void {
    this.statusBarItem.text = `$(error) ${I18n.t.statusBar.error}`;
    this.statusBarItem.tooltip = this.withHoverConsole(error);
    this.statusBarItem.backgroundColor = new vscode.ThemeColor('statusBarItem.errorBackground');
    this.applyCostVisibility();
  }

  /**
   * Hover tooltip as a Markdown table so figures line up in neat, right-aligned
   * columns (a plain-text tooltip cannot align reliably).
   */
  private createTooltip(todayData: UsageData, workspaceTodayData: UsageData | null): vscode.MarkdownString {
    const t = I18n.t.popup;
    const ws = workspaceTodayData;

    const md = new vscode.MarkdownString();
    md.supportThemeIcons = true;

    if (ws) {
      md.appendMarkdown(`| | $(pulse) ${t.today} | $(folder) ${t.workspaceToday} |\n`);
      md.appendMarkdown(`|:--|--:|--:|\n`);
    } else {
      md.appendMarkdown(`| | $(pulse) ${t.today} |\n`);
      md.appendMarkdown(`|:--|--:|\n`);
    }

    const row = (label: string, todayValue: string, sessionValue: string): void => {
      md.appendMarkdown(ws ? `| ${label} | ${todayValue} | ${sessionValue} |\n` : `| ${label} | ${todayValue} |\n`);
    };

    row(t.cost, I18n.formatCurrency(todayData.totalCost), ws ? I18n.formatCurrency(ws.totalCost) : '');
    row(
      t.inputTokens,
      I18n.formatNumber(todayData.totalInputTokens),
      ws ? I18n.formatNumber(ws.totalInputTokens) : ''
    );
    row(
      t.outputTokens,
      I18n.formatNumber(todayData.totalOutputTokens),
      ws ? I18n.formatNumber(ws.totalOutputTokens) : ''
    );
    row(
      t.cacheCreation,
      I18n.formatNumber(todayData.totalCacheCreationTokens),
      ws ? I18n.formatNumber(ws.totalCacheCreationTokens) : ''
    );
    row(
      t.cacheRead,
      I18n.formatNumber(todayData.totalCacheReadTokens),
      ws ? I18n.formatNumber(ws.totalCacheReadTokens) : ''
    );
    row(t.messages, I18n.formatNumber(todayData.messageCount), ws ? I18n.formatNumber(ws.messageCount) : '');

    md.appendMarkdown(`\n\n*Click for detailed breakdown*`);
    return md;
  }

  private createMonthlyTooltip(monthData: UsageData | null): vscode.MarkdownString {
    const t = I18n.t.popup;
    const md = new vscode.MarkdownString();
    md.supportThemeIcons = true;

    md.appendMarkdown(`| | $(calendar) ${t.thisMonth} |\n`);
    md.appendMarkdown(`|:--|--:|\n`);
    md.appendMarkdown(`| ${t.cost} | ${I18n.formatCurrency(monthData?.totalCost ?? 0)} |\n`);
    md.appendMarkdown(`| ${t.inputTokens} | ${I18n.formatNumber(monthData?.totalInputTokens ?? 0)} |\n`);
    md.appendMarkdown(`| ${t.outputTokens} | ${I18n.formatNumber(monthData?.totalOutputTokens ?? 0)} |\n`);
    md.appendMarkdown(`| ${t.cacheCreation} | ${I18n.formatNumber(monthData?.totalCacheCreationTokens ?? 0)} |\n`);
    md.appendMarkdown(`| ${t.cacheRead} | ${I18n.formatNumber(monthData?.totalCacheReadTokens ?? 0)} |\n`);
    md.appendMarkdown(`| ${t.messages} | ${I18n.formatNumber(monthData?.messageCount ?? 0)} |\n`);
    md.appendMarkdown(`\n\n*Click for detailed breakdown*`);
    return md;
  }

  /**
   * The detail view. It lists EVERY window the API reported, including scoped
   * caps the status-bar text is hiding, so opting out of "fable 16%" in the bar
   * still leaves the figure one hover away — which matters, because a scoped cap
   * can be the binding one.
   */
  private createQuotaTooltip(
    windows: QuotaWindow[],
    credits: QuotaCredits | null,
    fiveHourBurn: ClaudeFiveHourBurnEstimate | null = null,
    credentialStatus: ClaudeCredentialStatus | null = null,
  ): vscode.MarkdownString {
    const t = I18n.t.popup;
    const q = claudeQuotaCopyFor(I18n.getCurrentLanguage());
    const md = new vscode.MarkdownString();
    md.supportThemeIcons = true;
    md.supportHtml = true;
    md.appendMarkdown(`**${t.quota}**\n\n`);
    // HTML table with embedded SVG progress bars. SVG is the most reliable
    // VS Code can render inside a Markdown tooltip — it survives the markdown
    // sanitiser, looks identical on light and dark themes, and lets us pick
    // bar colour by threshold so a near-full quota visually screams.
    md.appendMarkdown(`<table>\n`);
    md.appendMarkdown(
      `<tr><th align="left">${t.quotaWindow}</th>` +
      `<th></th><th align="right">${t.share}</th>` +
      `<th align="right">${t.resets}</th></tr>\n`
    );
    // One row per cap, each with its own bar. The tooltip has the width the
    // status bar does not, so a per-model cap is easier to read on its own line
    // than folded into the weekly figure.
    for (const w of windows) {
      md.appendMarkdown(
        this.quotaRowHtml(
          this.quotaRowLabel(w),
          formatSharePercent(w.utilization, w.decimals),
          w.utilization,
          formatResetCell(w.resetsAt, { format: this.resetCountdownFormat })
        )
      );
    }
    if (credits && credits.used > 0) {
      // Only the spent amount: the cap is user-adjustable and may be unlimited,
      // so neither a share of it nor the cap itself says much beside the spend.
      const amount = this.formatCreditAmount(credits.used, credits.currency);
      md.appendMarkdown(
        this.creditsRowHtml(t.quotaCredits, amount, formatMonthlyReset(credits.resetsAt))
      );
    }
    md.appendMarkdown(`</table>`);
    if (fiveHourBurn && fiveHourBurn.status !== 'idle' && fiveHourBurn.status !== 'insufficient-sample') {
      const fmtSec = (sec: number): string => {
        const m = Math.max(1, Math.round(sec / 60));
        if (m < 60) return `${m}m`;
        const h = Math.floor(m / 60);
        const rem = m % 60;
        return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
      };
      const resetText = fmtSec(Math.round(fiveHourBurn.remainingWindowMs / 1000));
      let burnLine = '';
      if (fiveHourBurn.status === 'exhausted') {
        burnLine = q.paceExhausted.replace('{reset}', resetText);
      } else if (fiveHourBurn.status === 'projected-hit' && fiveHourBurn.projectedSecondsToCap !== undefined) {
        burnLine = q.estCapIn
          .replace('{eta}', fmtSec(fiveHourBurn.projectedSecondsToCap))
          .replace('{reset}', resetText);
      } else if (fiveHourBurn.status === 'projected-safe' && fiveHourBurn.projectedEndPercent !== undefined) {
        burnLine = q.paceSafeFinish
          .replace('{projected}', String(Math.round(fiveHourBurn.projectedEndPercent)))
          .replace('{reset}', resetText);
      }
      if (fiveHourBurn.burnRatePerHour !== undefined) {
        const rateText = q.burnRateLabel.replace('{rate}', fiveHourBurn.burnRatePerHour.toFixed(1));
        burnLine = burnLine ? `${burnLine} · ${rateText}` : rateText;
      }
      if (burnLine) {
        md.appendMarkdown(`\n\n$(flame) ${burnLine}`);
      }
    }
    if (credentialStatus) {
      const sourceLabel = credentialStatus.source === 'keychain'
        ? q.credSourceKeychain
        : credentialStatus.source === 'file'
          ? q.credSourceFile
          : q.credSourceUnknown;
      const updated = credentialStatus.lastFetchAt
        ? ` · ${q.lastUpdated}: ${new Date(credentialStatus.lastFetchAt).toLocaleTimeString(I18n.getLocale(), { hour12: false })}`
        : '';
      md.appendMarkdown(`\n\n_${sourceLabel}${updated}_`);
      if (credentialStatus.source === 'keychain') {
        md.appendMarkdown(`  \n_${q.keychainHint}_`);
      }
    }
    md.appendMarkdown(`\n\n*${t.quotaHint}*`);
    return md;
  }

  /** Codex exposes the same window facts through its local provider adapter.
   * Render them with the exact table, progress bar, reset-cell, and threshold
   * vocabulary used by Claude so switching providers does not change the
   * interaction model. */
  private createCodexQuotaTooltip(
    limit: ProviderLimitSnapshot,
    now: number,
    pace: QuotaPaceAdapterSnapshot | null = null,
    previousPace: QuotaPaceAdapterSnapshot | null = null,
  ): vscode.MarkdownString {
    const t = I18n.t.popup;
    const copy = I18n.t.providers.codex;
    const live = visibleCodexQuotaWindows(limit, now, {
      quotaFiveHourOnly: this.quotaFiveHourOnly,
    });
    const md = new vscode.MarkdownString();
    md.supportThemeIcons = true;
    md.supportHtml = true;
    md.appendMarkdown(`**${copy.usageLimits}**\n\n`);
    md.appendMarkdown(`<table>\n`);
    md.appendMarkdown(
      `<tr><th align="left">${t.quotaWindow}</th>` +
      `<th></th><th align="right">${t.share}</th>` +
      `<th align="right">${t.resets}</th></tr>\n`,
    );
    for (const window of live) {
      const pct = Math.max(0, Math.min(100, window.usedPercent));
      const label = window.windowMinutes === 5 * 60
        ? t.quota5h
        : window.windowMinutes === 7 * 24 * 60
          ? t.quotaWeekly
          : codexQuotaWindowLabel(window.windowMinutes, window.label);
      const reset = window.resetsAt === undefined
        ? '—'
        : formatResetCell(new Date(window.resetsAt).toISOString(), {
            format: this.resetCountdownFormat,
            now,
          });
      md.appendMarkdown(this.quotaRowHtml(
        label,
        `${Math.round(pct)}%`,
        pct,
        reset,
        true,
      ));
    }
    md.appendMarkdown(`</table>\n\n`);
    md.appendMarkdown(`*${copy.localLogNotLive}*`);
    for (const note of copy.accountSnapshotLastObserved.split(' · ')) {
      md.appendMarkdown(`  \n*${note}*`);
    }
    // A known model-specific allowance cannot be promoted by a generic label.
    // This excludes incompatible series; account trust still comes from DTO
    // evidence and is never inferred merely from limitId/name or Codex home.
    const seriesId = (limit.limitId ?? '').trim().toLowerCase();
    const seriesName = (limit.limitName ?? '').trim().toLowerCase();
    if (this.showWeeklyQuotaPace && pace && limit.provider === 'codex' &&
        limit.source === 'local-log' && (limit.confidence === 'last-observed' || limit.confidence === 'exact') &&
        (seriesId ? seriesId === 'codex' : !seriesName || seriesName === 'codex') &&
        pace.observedAt === limit.observedAt &&
        limit.windows.length <= QUOTA_PACE_MAX_WINDOWS &&
        limit.windows.filter((window) => window.windowMinutes === 10080).length === 1) {
      const entries = adaptCodexQuotaPace({ enabled: true, now, snapshot: pace, previous: previousPace });
      this.appendQuotaPace(md, entries, (entry) => {
        const window = limit.windows[entry.slot];
        const evidence = pace.windows.find((w) => w.slot === entry.slot);
        return window && evidence && window.windowMinutes === 10080 &&
          window.usedPercent === evidence.usedPercent && window.resetsAt === evidence.resetAt
          ? t.quotaWeekly : null;
      });
    }
    return md;
  }

  private appendQuotaPace(
    md: vscode.MarkdownString,
    entries: readonly QuotaPaceAdapterEntry[],
    labelFor: (entry: QuotaPaceAdapterEntry) => string | null,
  ): void {
    const copy = weeklyQuotaPaceCopy(I18n.getCurrentLanguage());
    let body = '';
    for (const entry of entries) {
      const result = entry.result;
      if (result.status !== 'ready' && result.status !== 'insufficient-sample') continue;
      const label = labelFor(entry);
      if (!label) continue;
      const forecast = result.status === 'ready'
        ? `${copy.forecast} ${Math.round(result.forecastPercent)}%` : copy.sample;
      body += `${this.escapeTrustedDetail(label, true)}: ${copy.used} ${Math.round(result.usedPercent)}% · ` +
        `${copy.reference} ${Math.round(result.referencePercent)}% · ${forecast}  \n`;
    }
    if (body) md.appendMarkdown(`\n\n**${copy.title}**\n\n${body}\n*${copy.hint}*`);
  }

  /** Encode Markdown punctuation as entities so this works in both Markdown
   * labels and text inside the existing HTML tables. */
  private escapeHoverText(value: string): string {
    return value.replace(/[\t\r\n\u2028\u2029]+/g, ' ').trim()
      .replace(/[&<>"'\\`*_{}\[\]()#+.!|~$:=@-]/g, (character) => {
        const html = this.escapeTooltipHtml(character);
        return html === character ? `&#${character.charCodeAt(0)};` : html;
      });
  }

  private escapeTrustedDetail(value: string, escapeLegacyHtml = false): string {
    if (this.hoverQuickActions) return this.escapeHoverText(value);
    return escapeLegacyHtml ? this.escapeTooltipHtml(value) : value;
  }

  private escapeTooltipHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  /** Credit amounts always carry two decimals and remain in the provider's
   * actual currency. Unlike estimated token costs, they never use the user's
   * manual display conversion. */
  private formatCreditAmount(amount: number, currency: string): string {
    return currency === 'USD' ? I18n.formatUsdBaseline(amount, 2) : `${amount.toFixed(2)} ${currency}`;
  }

  /** Tooltip label for a window. Scoped rows are named by the API ("Fable"), so
   * the extension never has to know which model the plan meters this week. */
  private quotaRowLabel(w: QuotaWindow): string {
    const t = I18n.t.popup;
    if (w.kind === 'session') {
      return t.quota5h;
    }
    if (w.kind === 'weekly_all') {
      return `${t.quotaWeekly} (${t.quotaAllModels})`;
    }
    return w.scopeLabel ? `${t.quotaWeekly} (${w.scopeLabel})` : `${t.quotaWeekly} (${t.quotaScoped})`;
  }

  /** Build one row of the quota tooltip table, with an SVG progress bar. The
   * share text and reset text are pre-formatted by the pure helpers in
   * quotaFormat, so this only assembles HTML.
   *
   * The reset cell carries a leading pad because both it and the share beside it
   * are right-aligned: VS Code's tooltip table gives adjacent cells no gutter, so
   * "9%2d 7h (Thu 17:00)" ran together as one string without it. */
  private quotaRowHtml(label: string, shares: string, barPct: number, resets: string, escapeLegacyHtml = false): string {
    const bar = this.progressBarSvg(Math.max(0, Math.min(100, barPct)));
    return (
      `<tr>` +
      `<td align="left"><b>${this.escapeTrustedDetail(label, escapeLegacyHtml)}</b></td>` +
      `<td>${bar}</td>` +
      `<td align="right">${shares}</td>` +
      `<td align="right">&nbsp;&nbsp;${this.escapeTrustedDetail(resets)}</td>` +
      `</tr>\n`
    );
  }

  /** The credits row carries no bar (the figure is an amount of money, not a
   * share of a fixed cap), so its value spans the bar and share columns,
   * left-aligned to start where the bars start. Parking the amount in the
   * right-aligned share column instead stretched that column to the amount's
   * width, pushing every percentage away from its bar the moment credits
   * appeared. */
  private creditsRowHtml(label: string, amount: string, resets: string): string {
    return (
      `<tr>` +
      `<td align="left"><b>${label}</b></td>` +
      `<td colspan="2" align="left">${this.escapeTrustedDetail(amount)}</td>` +
      `<td align="right">&nbsp;&nbsp;${this.escapeTrustedDetail(resets)}</td>` +
      `</tr>\n`
    );
  }

  /** Status-bar item background for a fill level. Kept beside the bar colours
   * below so the two signals for one indicator can only be changed together. */
  private fillBackground(level: FillLevel): vscode.ThemeColor | undefined {
    if (level === 'error') {
      return new vscode.ThemeColor('statusBarItem.errorBackground');
    }
    if (level === 'warning') {
      return new vscode.ThemeColor('statusBarItem.warningBackground');
    }
    return undefined;
  }

  /** Progress bar: nested <span>s with solid background colours so the
   * sanitiser keeps everything we need. The outer span paints the full
   * 100% track in solid medium gray (#bbb) — visible on both light and
   * dark themes without relying on rgba opacity that some themes wash out.
   * The inner span paints the filled portion in colour, sitting on top of
   * the gray track.
   *
   * `thresholds` decides where amber and red begin, so a bar always agrees with
   * the background of the item it belongs to. Quota and context deliberately
   * pass different pairs — see QUOTA_FILL_THRESHOLDS. */
  private progressBarSvg(pct: number, total: number = 24, thresholds: FillThresholds = QUOTA_FILL_THRESHOLDS): string {
    const TOTAL = total;
    const filled = Math.max(0, Math.min(TOTAL, Math.round((pct / 100) * TOTAL)));
    const empty = TOTAL - filled;
    const level = fillLevel(pct, thresholds);
    const color = level === 'error'
      ? '#f44336'                             // red
      : level === 'warning'
        ? '#ff9800'                           // amber
        : '#4caf50';                          // green
    const nbsp = (n: number) => '&nbsp;'.repeat(n);
    return (
      `<span style="background-color:#bbbbbb;font-size:48%;border-radius:3px;">` +
        `<span style="background-color:${color};border-radius:3px;">${nbsp(filled)}</span>` +
        `${nbsp(empty)}` +
      `</span>`
    );
  }

  dispose(): void {
    this.statusBarItem.dispose();
    this.quotaItem.dispose();
    this.contextItem.dispose();
  }
}
