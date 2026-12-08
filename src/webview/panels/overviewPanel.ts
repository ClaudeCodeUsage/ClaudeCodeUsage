import { computeBudgetProgress } from '../../budgetAlerts';
import { renderExportButtons } from './exportButtons';
import { renderSessionDrilldownButton } from '../sessionDrilldownMarkup';
import { I18n, achievementCopyFor, weeklyQuotaPaceCopy } from '../../i18n';
import {adaptClaudeQuotaPace, adaptCodexQuotaPace, QUOTA_PACE_MAX_WINDOWS} from '../../quotaPaceAdapters';
import {matchesClaudeQuotaPaceWindow,projectCodexQuotaPaceSource} from '../../quotaPaceSource';
import { classifyClaudeLogModel, getModelRatesPerMillion, getPricingBackend, getPricingLastFetched } from '../../pricing';
import {
  SettingProvider,
} from '../../settings';
import { claudeDiagnosticsCopyFor, claudeQuotaCopyFor } from '../../claudeUiCopy';
import {
  creditsFromUsage,
  liveQuotaWindows,
  normalizeQuotaWindows,
  visibleQuotaWindows,
} from '../../quotaWindows';
import {
  formatMonthlyReset,
  formatResetCell,
  formatSharePercent,
} from '../../quotaFormat';
import {
  buildWeeklyValueTimeline,
  claudeWeeklyEquivalentUsage,
  equivalentUsageFromProviderTokens,
  summarizeEquivalentUsage,
  WeeklyValuePoint,
} from '../../weeklyValue';
import {
  CodexDailyUsageView,
  CodexMetricTotals,
  CodexHourlyUsageView,
  CodexUsageScopeView,
  CodexUsageView,
  tokenComposition,
} from '../../providers/codex/codexUsage';
import { buildAntigravityWeeklyValue } from '../../providers/antigravity/antigravityQuota';
import { createCodexLocalizedFormatters } from '../../codexFormat';
import {
  UsageData,
} from '../../types';
import {
  dayKeyInZone,
  formatHourLabel,
  resolveTimeZone,
  rollingDayKeys,
} from '../../dateKeys';
import { clockHourKeys, completeDisplayRange } from '../../displayRange';
import type { WebviewHost } from '../types';
import { CodexRenderProgress, emptyDisplayUsageData, emptyCodexHourlyDisplayRow } from '../types';

export function refreshStateText(this: WebviewHost, provider: SettingProvider): string {
    const state = this.refreshStates[provider];
    if (!state?.failed) return '';
    const copy = I18n.dashboardFeedback;
    const at = state.lastSuccessfulAt;
    return copy.refreshFailed + (typeof at === 'number' && Number.isFinite(at)
      ? ' ' + copy.lastSuccess + ': ' + new Date(at).toLocaleString(I18n.getLocale(), { timeZone: resolveTimeZone(I18n.getTimezone()) }) : '');
  }

export function renderRefreshState(this: WebviewHost): string {
    return '<div class="dashboard-refresh-feedback" aria-live="polite">' + (['claude', 'codex', 'antigravity'] as const).map((provider) => {
      const text = this.refreshStateText(provider);
      return '<p class="table-hint" data-refresh-feedback="' + provider + '"' + (text ? '' : ' hidden') + '>' +
        this.escapeHtml(provider === 'codex' ? 'Codex · ' : provider === 'antigravity' ? 'Antigravity · ' : 'Claude · ') +
        this.escapeHtml(text) + '</p>';
    }).join('') + '</div>';
  }

export function renderBudgetProgressCard(this: WebviewHost): string {
    const dailyBudgetUsd = Math.max(0, Number(this.setting<number>('dailyBudgetUsd', 0)) || 0);
    const monthlyBudgetUsd = Math.max(0, Number(this.setting<number>('monthlyBudgetUsd', 0)) || 0);
    if (dailyBudgetUsd <= 0 && monthlyBudgetUsd <= 0) {
      return '';
    }
    let summary = this.budgetSpendSummary;
    if (!summary) {
      const tz = I18n.getTimezone();
      const now = Date.now();
      const todayKey = dayKeyInZone(new Date(now), tz);
      const monthPrefix = todayKey.slice(0, 7);
      const codexOn = this.setting<boolean>('codex.enabled', true);
      const agOn = this.setting<boolean>('antigravity.enabled', true);
      const codexMonth = codexOn && this.codexView
        ? (this.codexView.allTimeDaily ?? this.codexView.last30DaysDaily)
            .filter((row) => row.day.startsWith(monthPrefix))
            .reduce((acc, row) => acc + (row.apiEquivalent.pricedTokens > 0 ? row.apiEquivalent.equivalentUsd : 0), 0)
        : 0;
      const agMonth = agOn && this.antigravityView
        ? this.antigravityView.dailyForHeatmap
            .filter((row) => row.day.startsWith(monthPrefix))
            .reduce((acc, row) => acc + (row.apiEquivalent.pricedTokens > 0 ? row.apiEquivalent.equivalentUsd : 0), 0)
        : 0;
      const claudeDailyRows = this.dailyDataForEveryDay.length ? this.dailyDataForEveryDay : this.dailyDataForRolling30Days;
      const claudeMonth = claudeDailyRows
        .filter((row) => row.date.startsWith(monthPrefix))
        .reduce((acc, row) => acc + (row.data.totalCost || 0), 0);
      const codexTodayRow = codexOn && this.codexView
        ? this.codexView.last30DaysDaily.find((r) => r.day === todayKey)
        : undefined;
      const dailySpentUsd =
        (this.todayData?.totalCost ?? 0) +
        (codexTodayRow && codexTodayRow.apiEquivalent.pricedTokens > 0
          ? codexTodayRow.apiEquivalent.equivalentUsd
          : 0) +
        (agOn && this.antigravityView?.snapshotDay === todayKey && this.antigravityView.today.apiEquivalent.pricedTokens > 0
          ? this.antigravityView.today.apiEquivalent.equivalentUsd
          : 0);
      summary = {
        dailySpentUsd,
        monthlySpentUsd: claudeMonth + codexMonth + agMonth,
        includesEstimatedEquivalent: Boolean(
          (codexOn && this.codexView) || (agOn && this.antigravityView),
        ),
      };
    }
    const items = computeBudgetProgress({
      dailyBudgetUsd,
      monthlyBudgetUsd,
      dailySpentUsd: summary.dailySpentUsd,
      monthlySpentUsd: summary.monthlySpentUsd,
      includesEstimatedEquivalent: summary.includesEstimatedEquivalent,
    });
    if (items.length === 0) {
      return '';
    }
    const nav = I18n.t.dashboardNavigation;
    const esc = (text: string): string => this.escapeHtml(text);
    const rowsHtml = items.map((item) => {
      const label = item.kind === 'daily' ? nav.budgetDaily : nav.budgetMonthly;
      const pctRounded = Math.max(0, Math.round(item.percent));
      const ariaNow = Math.min(100, pctRounded);
      const fillPct = Math.min(100, Math.max(0, item.percent)).toFixed(1);
      const statusBadge = item.level === 'exceeded'
        ? '<span class="budget-status-badge is-exceeded">' + esc(nav.budgetExceeded) + '</span>'
        : item.level === 'warn'
          ? '<span class="budget-status-badge is-warn">' + esc(nav.budgetWarning) + '</span>'
          : '';
      const barClass = item.level === 'exceeded' ? ' is-exceeded' : item.level === 'warn' ? ' is-warn' : '';
      const valuesText = I18n.formatCurrency(item.spentUsd) + ' / ' + I18n.formatCurrency(item.limitUsd) + ' (' + pctRounded + '%)';
      return '<div class="budget-row" data-budget-kind="' + item.kind + '" data-budget-level="' + item.level + '">' +
        '<div class="budget-row-head"><span class="budget-row-label">' + esc(label) + statusBadge + '</span>' +
        '<span class="budget-row-values">' + esc(valuesText) + '</span></div>' +
        '<div class="budget-bar-track" role="progressbar" aria-label="' + esc(label) + '" aria-valuenow="' + ariaNow +
        '" aria-valuemin="0" aria-valuemax="100" aria-valuetext="' + esc(valuesText) + '"><div class="budget-bar-fill' + barClass +
        '" style="width:' + fillPct + '%"></div></div></div>';
    }).join('');
    const note = summary.includesEstimatedEquivalent
      ? '<p class="table-hint budget-estimate-note">' + esc(nav.budgetEstimateNote) + '</p>'
      : '';
    return '<section class="usage-summary budget-progress-card" aria-label="' + esc(nav.budgetTitle) + '">' +
      '<div class="section-header"><h3>' + esc(nav.budgetTitle) + '</h3></div>' +
      rowsHtml + note + '</section>';
  }

export function renderWeeklyQuotaPace(this: WebviewHost, provider: SettingProvider): string {
    if (provider === 'antigravity') return '';
    if (this.setting<boolean>('showWeeklyQuotaPace', false) !== true ||
        this.setting<boolean>('usageLimitTracking', true) !== true) return '';
    const copy = weeklyQuotaPaceCopy(I18n.getCurrentLanguage());
    const snapshot = provider === 'claude' ? this.claudeQuotaPaceSnapshot :
      projectCodexQuotaPaceSource({enabled: true, snapshot: this.codexView?.limit ?? null});
    const entries = (provider === 'claude' ? adaptClaudeQuotaPace : adaptCodexQuotaPace)(
      {enabled: true, now: Date.now(), snapshot});
    // Avoid normalizing an unbounded raw array just to name a forecast row.
    const raw = provider === 'claude' && !(Array.isArray(this.usageLimits?.limits) &&
      this.usageLimits!.limits!.length > QUOTA_PACE_MAX_WINDOWS) ? normalizeQuotaWindows(this.usageLimits) : [];
    const t = I18n.t.popup;
    const rows = entries.map(entry => {
      const window = raw[entry.slot];
      const evidence = snapshot?.windows.find(row => row.slot === entry.slot);
      const matches = provider === 'claude' && window && evidence && window.kind === entry.kind &&
        matchesClaudeQuotaPaceWindow(this.usageLimits,evidence) &&
        window.utilization === evidence.usedPercent && Date.parse(window.resetsAt) === evidence.resetAt;
      const label = provider === 'claude' && window && window.kind === entry.kind
        ? t.quotaWeekly + ' (' + (window.kind === 'weekly_all' ? t.quotaAllModels : window.scopeLabel || t.quotaScoped) + ')'
        : t.quotaWeekly;
      const value = entry.result;
      const ready = matches && (value.status === 'ready' || value.status === 'insufficient-sample');
      const text = ready ? copy.used + ' ' + Math.round(value.usedPercent) + '% · ' +
        copy.reference + ' ' + Math.round(value.referencePercent) + '% · ' +
        (value.status === 'ready' ? copy.forecast + ' ' + Math.round(value.forecastPercent) + '%' : copy.sample)
        : copy.unavailable;
      return '<div class="summary-item" data-quota-pace-status="' + (ready ? value.status : 'unavailable') + '">' +
        '<div class="label">' + this.escapeHtml(label) + '</div><div class="model-details">' +
        this.escapeHtml(text) + '</div></div>';
    }).join('');
    const observedAt = snapshot?.observedAt;
    const observed = typeof observedAt === 'number' && Number.isFinite(observedAt) && observedAt > 0 && observedAt <= 8_640_000_000_000_000
      ? '<p class="model-details">' + this.escapeHtml(copy.observed + ': ' + new Date(observedAt).toISOString()) + '</p>' : '';
    return '<section class="usage-summary quota-pace"><div class="section-header"><h3>' +
      this.escapeHtml(copy.title) + '</h3></div>' + (rows ? '<div class="summary-grid">' + rows + '</div>' :
        '<p class="model-details">' + this.escapeHtml(copy.unavailable) + '</p>') + observed +
      '<p class="model-details">' + this.escapeHtml(copy.hint) + '</p></section>';
  }

export function renderQuotaBanner(this: WebviewHost, provider: SettingProvider = 'claude'): string {
    if (provider === 'codex') {
      return '';
    }
    if (this.quotaWarnDismissed) {
      return '';
    }
    const warnPercent = this.setting<number>('workflowQuotaWarnPercent', 50);
    if (!warnPercent || warnPercent <= 0) {
      return '';
    }
    if (provider === 'antigravity') {
      if (!this.setting<boolean>('antigravity.quota.enabled', false)) {
        return '';
      }
      const fiveHour = (this.antigravityView?.limits ?? []).flatMap((limit) =>
        limit.windows.filter((w) =>
          w.windowMinutes === 300 &&
          (w.resetsAt === undefined || w.resetsAt > Date.now()),
        ),
      );
      if (fiveHour.length === 0) {
        return '';
      }
      const lowestRemaining = Math.min(
        ...fiveHour.map((w) => Math.max(0, Math.round(100 - w.usedPercent))),
      );
      if (lowestRemaining >= warnPercent) {
        return '';
      }
      const text = I18n.t.popup.quotaWarnBanner.replace('{remaining}', String(lowestRemaining));
      return (
        '<div class="quota-banner">' +
        '<span class="quota-banner-text">⚠ ' + this.escapeHtml(text) + '</span>' +
        '<button class="quota-banner-dismiss" title="' + this.escapeHtml(I18n.t.popup.dismiss) +
        '" data-action="dismissQuotaWarn">✕</button>' +
        '</div>'
      );
    }
    // Via the normalizer, so this keeps working on either payload generation.
    const session = normalizeQuotaWindows(this.usageLimits).find((w) => w.kind === 'session');
    if (!session) {
      return '';
    }
    // An already-reset window means a fresh quota — never warn on stale data.
    const resetsAt = Date.parse(session.resetsAt);
    if (!isNaN(resetsAt) && resetsAt <= Date.now()) {
      return '';
    }
    const remaining = Math.max(0, Math.round(100 - session.utilization));
    if (remaining >= warnPercent) {
      return '';
    }
    const text = I18n.t.popup.quotaWarnBanner.replace('{remaining}', String(remaining));
    return (
      '<div class="quota-banner">' +
      '<span class="quota-banner-text">⚠ ' + this.escapeHtml(text) + '</span>' +
      '<button class="quota-banner-dismiss" title="' + this.escapeHtml(I18n.t.popup.dismiss) +
      '" data-action="dismissQuotaWarn">✕</button>' +
      '</div>'
    );
  }

export function renderTodayData(this: WebviewHost, provider: SettingProvider = 'claude'): string {
    if (provider === 'antigravity') {
      return this.renderAntigravityTodayData();
    }
    if (provider === 'codex') {
      const view = this.codexView;
      const copy = I18n.t.providers.codex;
      if (!view) {
        return this.renderCodexEmptyState();
      }
      const formatters = createCodexLocalizedFormatters(I18n.getLocale(), I18n.getTimezone());
      let identity = '';
      if (view.lastTaskIdentity) {
        const task = view.lastTaskIdentity;
        identity = '<div class="model-breakdown"><div class="section-header"><h3>' +
          this.escapeHtml(copy.lastTask) + '</h3></div><div class="model-list"><div class="model-item">' +
          '<div class="model-header"><span class="model-name">' +
          this.escapeHtml(task.title ?? copy.unnamedSession) + '</span></div>' +
          '<div class="model-details model-details-stacked">' +
          '<span><span class="model-stat-label">' + this.escapeHtml(copy.projectLabel) + '</span><strong>' +
          this.escapeHtml(task.projectName ?? copy.unidentifiedProject) + '</strong></span>' +
          '<span><span class="model-stat-label">' + this.escapeHtml(copy.lastObserved) + '</span><strong>' +
          this.escapeHtml(formatters.formatDateTime(task.lastActiveAt)) + '</strong></span>' +
          (task.projectDirectoryName && task.projectDirectoryName !== task.projectName
            ? '<span><span class="model-stat-label">' + this.escapeHtml(copy.localDirectory) + '</span><strong>' +
              this.escapeHtml(task.projectDirectoryName) + '</strong></span>'
            : '') +
          '</div></div></div></div>';
      }
      const limits = view.limits.length > 0
        ? '<div class="usage-summary"><div class="section-header"><h3>' + this.escapeHtml(copy.usageLimits) +
          '</h3></div><p class="model-details">' + this.escapeHtml(copy.accountSnapshotLastObserved) +
          '</p><div class="summary-grid">' + view.limits.map((limit) => {
            const label = limit.limitName ?? (limit.windowMinutes === 300
              ? copy.fiveHourWindow
              : limit.windowMinutes === 10_080 ? copy.weeklyWindow : copy.usageLimits);
            const value = limit.state === 'unlimited'
              ? copy.unlimited
              : limit.state === 'missing'
                ? copy.limitMissing
                : `${I18n.formatNumber(limit.usedPercent ?? 0)}% ${copy.used} · ` +
                  `${I18n.formatNumber(limit.remainingPercent ?? Math.max(0, 100 - (limit.usedPercent ?? 0)))}% ${copy.remaining}`;
            const reset = limit.resetsAt && limit.state === 'current'
              ? '<div class="model-details">' + this.escapeHtml(copy.resets) + ': ' +
                this.escapeHtml(formatters.formatDateTime(limit.resetsAt)) + ' · ' +
                this.escapeHtml(formatters.formatRelativeTime(limit.resetsAt, Date.now())) + '</div>'
              : '';
            const observed = limit.observedAt
              ? '<div class="model-details">' + this.escapeHtml(copy.lastObserved) + ': ' +
                this.escapeHtml(formatters.formatDateTime(limit.observedAt)) + ' · ' +
                this.escapeHtml(copy.localLogNotLive) + '</div>'
              : '';
            return '<div class="summary-item"><div class="label">' + this.escapeHtml(label) +
              '</div><div class="value">' + this.escapeHtml(value) + '</div>' + reset + observed + '</div>';
          }).join('') + '</div></div>'
        : '';
      const qualityFlags = view.qualityFlags.length > 0
        ? '<ul class="model-details">' + view.qualityFlags.map(({ flag, count }) => {
            const label = copy.qualityFlagLabels[flag as keyof typeof copy.qualityFlagLabels] ??
              copy.qualityFlagUnknown;
            const detail = flag === 'index-backfill-incomplete'
              ? I18n.formatNumber(view.coverage.indexedFiles) + '/' +
                I18n.formatNumber(view.coverage.totalFiles)
              : I18n.formatNumber(count);
            return '<li>' + this.escapeHtml(label) + ' · ' + detail + '</li>';
          }).join('') + '</ul>'
        : '';
      const paginatedGroups = view.coverage.identity.paginatedSessionGroups ?? 0;
      const paginatedNote = paginatedGroups > 0
        ? '<p class="model-details">' +
          this.escapeHtml(achievementCopyFor(I18n.getCurrentLanguage()).codexPaginatedNote) + ' · ' +
          I18n.formatNumber(paginatedGroups) + '</p>'
        : '';
      const coverage = '<details class="model-item"><summary>' + this.escapeHtml(copy.coverage) +
        ' · ' + this.escapeHtml(copy.quality) + '</summary><p class="model-details">' +
        this.escapeHtml(copy.indexedLogEntries) + ': ' + I18n.formatNumber(view.coverage.indexedFiles) + '/' +
        I18n.formatNumber(view.coverage.totalFiles) + ' · ' + this.escapeHtml(copy.indexedStorage) + ': ' +
        this.escapeHtml(formatters.formatBytes(view.coverage.indexedBytes)) + '/' +
        this.escapeHtml(formatters.formatBytes(view.coverage.totalBytes)) + ' · ' +
        this.escapeHtml(view.coverage.complete ? copy.complete : copy.partial) + '</p>' +
        paginatedNote + qualityFlags + '</details>';
      return this.renderUsageData(null, provider, view.today) +
        this.renderCodexTodayHourly(view) + identity + limits + coverage;
    }
    if (!this.todayData) {
      return '<div class="no-data"><p>' + I18n.t.popup.noDataMessage + '</p></div>';
    }

    const todayHasActivity = this.todayData.messageCount > 0 ||
      this.todayData.totalInputTokens > 0 ||
      this.todayData.totalOutputTokens > 0 ||
      this.todayData.totalCacheCreationTokens > 0 ||
      this.todayData.totalCacheReadTokens > 0;
    const latestActivityDate = this.dailyDataForRolling30Days.reduce<string | undefined>(
      (latest, row) => latest === undefined || row.date > latest ? row.date : latest,
      undefined,
    );
    const emptyRangeHint = todayHasActivity
      ? ''
      : '<p class="table-hint range-empty-hint"><strong>' +
        this.escapeHtml(I18n.t.popup.today) + ':</strong> 0' +
        (latestActivityDate
          ? ' · ' + this.escapeHtml(I18n.t.popup.lastActive) + ': ' +
            this.escapeHtml(this.formatDate(latestActivityDate))
          : '') + '</p>';
    const todaySummary = this.renderClaudeQuotaCard() + emptyRangeHint +
      this.renderUsageData(this.todayData, provider) +
      this.renderTodayInsights(provider);
    const hourlyDisplayRows = completeDisplayRange(
      clockHourKeys().map(formatHourLabel),
      this.hourlyDataForToday,
      (row) => row.hour,
      (hour) => ({ hour, data: emptyDisplayUsageData() }),
    ).map(({ value }) => value);

    let hourlyBreakdown = '';
    if (hourlyDisplayRows.length > 0) {
      const cost = I18n.t.popup.cost;
      const inputTokens = I18n.t.popup.inputTokens;
      const outputTokens = I18n.t.popup.outputTokens;
      const cacheCreation = I18n.t.popup.cacheCreation;
      const cacheRead = I18n.t.popup.cacheRead;
      const messages = I18n.t.popup.messages;

      let hourlyRows = '';
      hourlyDisplayRows.forEach(({ hour, data }) => {
        hourlyRows +=
          '<tr data-hour="' + this.escapeHtml(hour) + '">' +
          '<td class="date-cell">' +
          hour +
          '</td>' +
          '<td class="cost-cell">' +
          I18n.formatCurrency(data.totalCost) +
          '</td>' +
          '<td class="number-cell">' +
          I18n.formatNumber(data.totalInputTokens) +
          '</td>' +
          '<td class="number-cell">' +
          I18n.formatNumber(data.totalOutputTokens) +
          '</td>' +
          '<td class="number-cell">' +
          I18n.formatNumber(data.totalCacheCreationTokens) +
          '</td>' +
          '<td class="number-cell">' +
          I18n.formatNumber(data.totalCacheReadTokens) +
          '</td>' +
          '<td class="number-cell">' +
          I18n.formatNumber(data.messageCount) +
          '</td>' +
          '</tr>';
      });

      hourlyBreakdown =
        '<div class="daily-breakdown" data-hourly-overview>' +
        '<div class="section-header"><h3>' +
        I18n.t.popup.hourlyBreakdown +
        '</h3>' + renderExportButtons(this, 'daily') + '</div>' +
        '<div class="chart-tabs">' +
        '<button class="chart-tab active" data-metric="cost">' +
        cost +
        '</button>' +
        '<button class="chart-tab" data-metric="inputTokens">' +
        inputTokens +
        '</button>' +
        '<button class="chart-tab" data-metric="outputTokens">' +
        outputTokens +
        '</button>' +
        '<button class="chart-tab" data-metric="cacheCreation">' +
        cacheCreation +
        '</button>' +
        '<button class="chart-tab" data-metric="cacheRead">' +
        cacheRead +
        '</button>' +
        '<button class="chart-tab" data-metric="messages">' +
        messages +
        '</button>' +
        '</div>' +
        this.renderHourlyChart(hourlyDisplayRows) +
        '<p class="chart-selection-detail" id="claude-today-hour-selection-detail" ' +
        'data-hour-selection-detail role="status" aria-live="polite" hidden></p>' +
        this.renderCompositionChart(
          hourlyDisplayRows
            .map((h) => ({ label: h.hour, data: h.data })),
          provider,
        ) +
        '<div class="daily-table-container" tabindex="0">' +
        '<table class="daily-table">' +
        '<thead>' +
        '<tr>' +
        '<th>' +
        I18n.t.popup.hour +
        '</th>' +
        '<th>' +
        cost +
        '</th>' +
        '<th>' +
        inputTokens +
        '</th>' +
        '<th>' +
        outputTokens +
        '</th>' +
        '<th>' +
        cacheCreation +
        '</th>' +
        '<th>' +
        cacheRead +
        '</th>' +
        '<th>' +
        messages +
        '</th>' +
        '</tr>' +
        '</thead>' +
        '<tbody>' +
        hourlyRows +
        '</tbody>' +
        '</table>' +
        '</div>' +
        '</div>';
    }

    return todaySummary + hourlyBreakdown;
  }

export function renderClaudeQuotaCard(this: WebviewHost): string {
    if (this.setting<boolean>('usageLimitTracking', true) === false) {
      return '';
    }
    if (!this.usageLimits && !this.claudeCredentialStatus) {
      return '';
    }
    const q = claudeQuotaCopyFor(I18n.getCurrentLanguage());
    const t = I18n.t.popup;
    const now = Date.now();
    const cred = this.claudeCredentialStatus;
    const resetFmt = this.setting<'decimal' | 'clock'>('resetCountdownFormat', 'decimal');
    const windows = visibleQuotaWindows(liveQuotaWindows(normalizeQuotaWindows(this.usageLimits)));
    const sessionWin = windows.find((w) => w.kind === 'session');
    const weeklyAllWin = windows.find((w) => w.kind === 'weekly_all');
    const scopedWins = windows.filter((w) => w.kind === 'weekly_scoped');
    const credits = creditsFromUsage(this.usageLimits);
    const burn = this.claudeFiveHourBurn;

    const fmtSec = (sec: number): string => {
      const m = Math.max(1, Math.round(sec / 60));
      if (m < 60) return `${m}m`;
      const h = Math.floor(m / 60);
      const rem = m % 60;
      return rem > 0 ? `${h}h ${rem}m` : `${h}h`;
    };

    let burnNote = '';
    if (burn) {
      const resetText = fmtSec(Math.round(burn.remainingWindowMs / 1000));
      let headline = '';
      if (burn.status === 'exhausted') {
        headline = q.paceExhausted.replace('{reset}', resetText);
      } else if (burn.status === 'projected-hit' && burn.projectedSecondsToCap !== undefined) {
        headline = q.estCapIn
          .replace('{eta}', fmtSec(burn.projectedSecondsToCap))
          .replace('{reset}', resetText);
      } else if (burn.status === 'projected-safe' && burn.projectedEndPercent !== undefined) {
        headline = q.paceSafeFinish
          .replace('{projected}', String(Math.round(burn.projectedEndPercent)))
          .replace('{reset}', resetText);
      } else if (burn.status === 'idle') {
        headline = q.paceIdle.replace('{reset}', resetText);
      }
      const ratePart = burn.burnRatePerHour !== undefined
        ? q.burnRateLabel.replace('{rate}', burn.burnRatePerHour.toFixed(1))
        : '';
      const combined = [headline, ratePart].filter((x) => x).join(' · ');
      if (combined) {
        const warnCls = burn.status === 'exhausted' || burn.status === 'projected-hit' ? ' quota-burn-warn' : '';
        burnNote = '<div class="claude-quota-burn' + warnCls + '">' + this.escapeHtml(combined) + '</div>';
      }
    }

    const renderBar = (label: string, pct: number, decimals: number, resetText: string, badge?: string): string => {
      const clamped = Math.max(0, Math.min(100, pct));
      const tone = clamped >= 90 ? ' quota-bar-danger' : clamped >= 75 ? ' quota-bar-warn' : '';
      return (
        '<div class="claude-quota-row">' +
        '<div class="claude-quota-row-head">' +
        '<span class="claude-quota-row-label">' + this.escapeHtml(label) +
        (badge ? ' <span class="cause-badge">' + this.escapeHtml(badge) + '</span>' : '') + '</span>' +
        '<span class="claude-quota-row-val">' + this.escapeHtml(formatSharePercent(pct, decimals)) +
        (resetText ? ' · ' + this.escapeHtml(resetText) : '') + '</span>' +
        '</div>' +
        '<div class="cbm-track"><div class="cbm-fill' + tone + '" style="width:' + clamped.toFixed(1) + '%"></div></div>' +
        '</div>'
      );
    };

    const rawPaceWindows = !(Array.isArray(this.usageLimits?.limits) &&
      this.usageLimits!.limits!.length > QUOTA_PACE_MAX_WINDOWS) ? normalizeQuotaWindows(this.usageLimits) : [];
    const paceSnapshot = this.claudeQuotaPaceSnapshot;
    const hasActiveWeeklyPace = this.setting<boolean>('showWeeklyQuotaPace', false) === true &&
      !!paceSnapshot &&
      adaptClaudeQuotaPace({ enabled: true, now, snapshot: paceSnapshot }).some((entry) => {
        const w = rawPaceWindows[entry.slot];
        const evidence = paceSnapshot.windows.find((row) => row.slot === entry.slot);
        const matches = !!(w && evidence && w.kind === entry.kind &&
          matchesClaudeQuotaPaceWindow(this.usageLimits, evidence) &&
          w.utilization === evidence.usedPercent && Date.parse(w.resetsAt) === evidence.resetAt);
        return matches && (entry.result.status === 'ready' || entry.result.status === 'insufficient-sample');
      });

    const extraActive = !!(credits && credits.used > 0);
    const rateLimitedSec = cred && cred.rateLimitedUntil > now
      ? Math.ceil((cred.rateLimitedUntil - now) / 1000)
      : 0;
    const isAlert = !!(burn && (burn.status === 'exhausted' || burn.status === 'projected-hit')) ||
      windows.some((w) => w.utilization >= 75) ||
      extraActive ||
      rateLimitedSec > 0;

    const layers: string[] = [];
    if (sessionWin) {
      const resetCell = formatResetCell(sessionWin.resetsAt, { format: resetFmt, now });
      layers.push(
        '<div class="claude-quota-layer" data-claude-quota-layer="session">' +
        '<div class="claude-quota-layer-title">' + this.escapeHtml(q.fiveHourLayer) + '</div>' +
        renderBar(t.quota5h, sessionWin.utilization, sessionWin.decimals, resetCell, sessionWin.isActive ? q.activeBindingBadge : undefined) +
        burnNote +
        '</div>'
      );
    }
    if (weeklyAllWin) {
      const resetCell = formatResetCell(weeklyAllWin.resetsAt, { format: resetFmt, now });
      layers.push(
        '<div class="claude-quota-layer" data-claude-quota-layer="weekly_all"' + (hasActiveWeeklyPace ? ' hidden' : '') + '>' +
        '<div class="claude-quota-layer-title">' + this.escapeHtml(q.sevenDayLayer) + '</div>' +
        renderBar(t.quotaAllModels, weeklyAllWin.utilization, weeklyAllWin.decimals, resetCell, weeklyAllWin.isActive ? q.activeBindingBadge : undefined) +
        '</div>'
      );
    }
    if (scopedWins.length > 0) {
      const scopedBars = scopedWins.map((w) => {
        const resetCell = formatResetCell(w.resetsAt, { format: resetFmt, now });
        return renderBar(w.scopeLabel || t.quotaScoped, w.utilization, w.decimals, resetCell, w.isActive ? q.activeBindingBadge : undefined);
      }).join('');
      layers.push(
        '<div class="claude-quota-layer" data-claude-quota-layer="weekly_scoped"' + (hasActiveWeeklyPace ? ' hidden' : '') + '>' +
        '<div class="claude-quota-layer-title">' + this.escapeHtml(q.scopedLayer) + '</div>' +
        scopedBars +
        '</div>'
      );
    }
    if (this.usageLimits && extraActive && credits) {
      const extraText = (credits.currency === 'USD' ? I18n.formatUsdBaseline(credits.used, 2) : `${credits.used.toFixed(2)} ${credits.currency}`) +
        (credits.resetsAt ? ' · ' + formatMonthlyReset(credits.resetsAt) : '');
      layers.push(
        '<div class="claude-quota-layer" data-claude-quota-layer="extra">' +
        '<div class="claude-quota-layer-title">' + this.escapeHtml(q.extraUsageLayer) +
        ' <span class="cause-badge">' + this.escapeHtml(q.extraUsageActive) + '</span></div>' +
        '<div class="claude-quota-extra-val">' + this.escapeHtml(extraText) + '</div>' +
        '</div>'
      );
    }

    const credLabel = cred?.source === 'keychain'
      ? q.credSourceKeychain
      : cred?.source === 'file'
        ? q.credSourceFile
        : q.credSourceUnknown;
    const credMetaHtml = cred?.source === 'keychain' && !isAlert
      ? '<span title="' + this.escapeHtml(q.keychainHint) + '">' + this.escapeHtml(credLabel) + ' ⓘ</span>'
      : this.escapeHtml(credLabel);
    const updatedText = cred?.lastFetchAt
      ? ' · ' + q.lastUpdated + ': ' + new Date(cred.lastFetchAt).toLocaleTimeString(I18n.getLocale(), { hour12: false })
      : '';
    const extraInlineMeta = this.usageLimits && !extraActive
      ? ' · <span class="claude-quota-extra-inline">' + this.escapeHtml(q.extraUsageLayer + ': ' + q.extraUsageDisabled) + '</span>'
      : '';
    const hintHtml = [
      cred?.source === 'keychain' && isAlert ? '<div class="claude-quota-hint">' + this.escapeHtml(q.keychainHint) + '</div>' : '',
      rateLimitedSec > 0 ? '<div class="claude-quota-hint quota-burn-warn">' + this.escapeHtml(q.rateLimitedWait.replace('{sec}', String(rateLimitedSec))) + '</div>' : '',
      '<div class="claude-quota-hint claude-quota-pace-dedup-note" data-claude-quota-pace-note' + (hasActiveWeeklyPace ? '' : ' hidden') + '>' +
        this.escapeHtml(q.weeklyPaceMergedNote) + '</div>',
    ].filter((x) => x).join('');

    return (
      '<section class="usage-summary claude-quota-card' + (isAlert ? '' : ' claude-quota-compact') +
      '" data-claude-quota-card' + (hasActiveWeeklyPace ? ' data-pace-dedup="true"' : '') + '>' +
      '<div class="claude-quota-header">' +
      '<div><h3>' + this.escapeHtml(q.cardTitle) + '</h3>' +
      '<div class="claude-quota-meta">' + credMetaHtml + this.escapeHtml(updatedText) + extraInlineMeta + '</div></div>' +
      '<button type="button" class="btn-secondary btn-small" data-refresh-claude-quota data-action="refreshClaudeQuota" title="' +
      this.escapeHtml(q.refreshQuota) + '">↻ ' + this.escapeHtml(q.refreshQuota) + '</button>' +
      '</div>' +
      (layers.length > 0 ? '<div class="claude-quota-layers">' + layers.join('') + '</div>' : '') +
      hintHtml +
      '</section>'
    );
  }

export function renderCodexTodayHourly(this: WebviewHost, view: CodexUsageView): string {
    const rows = view.todayCoverage.complete
      ? completeDisplayRange(
          clockHourKeys(),
          view.todayHourly,
          (row) => row.hour,
          emptyCodexHourlyDisplayRow,
        ).map(({ value }) => value)
      : view.todayHourly;
    return this.renderCodexHourlyBreakdown(
      rows,
      view.todayCoverage,
    );
  }

export function renderCodexHourlyBreakdown(this: WebviewHost, 
    rows: CodexHourlyUsageView[],
    coverage: {
      indexedFiles: number;
      totalFiles: number;
      complete: boolean;
    },
    day?: string,
  ): string {
    if (rows.length === 0 && coverage.complete && !day) {
      return '';
    }
    const copy = I18n.t.providers.codex;
    const partial = coverage.complete
      ? ''
      : '<p class="model-details">' + this.escapeHtml(copy.indexedLogEntries) + ': ' +
        I18n.formatNumber(coverage.indexedFiles) + '/' + I18n.formatNumber(coverage.totalFiles) +
        ' · ' + this.escapeHtml(copy.partial) + '</p>';
    const tabs = '<div class="chart-tabs">' +
      '<button class="chart-tab active" data-metric="cost">' + this.escapeHtml(copy.apiEquivalentCost) + '</button>' +
      '<button class="chart-tab" data-metric="inputTokens">' + this.escapeHtml(copy.processed) + '</button>' +
      '<button class="chart-tab" data-metric="outputTokens">' + this.escapeHtml(copy.fresh) + '</button>' +
      '<button class="chart-tab" data-metric="cacheCreation">' + this.escapeHtml(copy.output) + '</button>' +
      '<button class="chart-tab" data-metric="cacheRead">' + this.escapeHtml(copy.reasoning) + '</button>' +
      '<button class="chart-tab" data-metric="messages">' + this.escapeHtml(copy.threads) + '</button>' +
      '</div>';
    const chart = rows.length > 0
      ? '<div class="chart-content"' + (day ? '' : ' id="codexTodayHourlyChart"') + '>' +
        this.renderCodexHourlyChart(rows) + '</div>' +
        (day ? '' : '<p class="chart-selection-detail" id="codex-today-hour-selection-detail" ' +
          'data-hour-selection-detail role="status" aria-live="polite" hidden></p>') +
        this.renderCompositionChart(
          rows.map((row) => ({ label: row.label, data: row.total })),
          'codex',
        )
      : '<div class="no-chart-data">' + this.escapeHtml(copy.noDailyData) + '</div>';
    const table = rows.length > 0
      ? '<div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>' +
        '<th>' + this.escapeHtml(I18n.t.popup.hour) + '</th>' +
        '<th>' + this.escapeHtml(copy.apiEquivalentCost) + '</th>' +
        '<th>' + this.escapeHtml(copy.processed) + '</th><th>' + this.escapeHtml(copy.fresh) + '</th>' +
        '<th>' + this.escapeHtml(copy.input) + '</th><th>' + this.escapeHtml(copy.cachedInput) + '</th>' +
        '<th>' + this.escapeHtml(copy.output) + '</th><th>' + this.escapeHtml(copy.reasoning) + '</th>' +
        '<th>' + this.escapeHtml(copy.threads) + '</th></tr></thead><tbody>' +
        rows.map((row) =>
          '<tr data-hour="' + this.escapeHtml(row.hour) + '"><td class="date-cell">' +
          this.escapeHtml(row.label) + '</td>' +
          '<td class="cost-cell" title="' + this.escapeHtml(this.codexCostHelp(row.apiEquivalent)) + '">' +
          this.codexCostLabel(row.apiEquivalent, row.total.processed) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(row.total.processed) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(row.total.fresh) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(row.total.input) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(row.total.cachedInput) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(row.total.output) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(row.total.reasoning) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(row.threads) + '</td></tr>',
        ).join('') + '</tbody></table></div>'
      : '';
    const heading = day
      ? '<h4>' + this.escapeHtml(this.formatDate(day)) + ' · ' +
        this.escapeHtml(I18n.t.popup.hourlyBreakdown) + '</h4>'
      : '<div class="section-header"><h3>' + this.escapeHtml(I18n.t.popup.hourlyBreakdown) + '</h3>' +
        renderExportButtons(this, 'daily') + '</div>';
    return '<div class="' + (day ? 'hourly-breakdown' : 'daily-breakdown') +
      '" data-codex-time-series' + (day
        ? ' data-codex-materialized-hours="true" data-date="' + this.escapeHtml(day) + '"'
        : ' data-codex-today-hourly data-hourly-overview') + '>' +
      heading + partial + tabs + chart + table + '</div>';
  }

export function renderEfficiencyChipItems(this: WebviewHost, data: UsageData): string[] {
    if (!this.setting<boolean>('showEfficiency', true) || !data || data.messageCount <= 0) {
      return [];
    }
    const dc = claudeDiagnosticsCopyFor(I18n.getCurrentLanguage());
    const costPerMsg = data.totalCost / data.messageCount;
    const totalTokens =
      data.totalInputTokens + data.totalOutputTokens + data.totalCacheCreationTokens + data.totalCacheReadTokens;
    const tokensPerMsg = totalTokens / data.messageCount;
    let savings = 0;
    for (const [model, mb] of Object.entries(data.modelBreakdown)) {
      if (mb.cacheReadTokens > 0) {
        const r = getModelRatesPerMillion(model);
        if (r) {
          savings += (mb.cacheReadTokens * Math.max(0, r.input - r.cacheRead)) / 1_000_000;
        }
      }
    }
    const chip = (label: string, value: string, title: string): string =>
      '<span class="eff-chip" title="' + this.escapeHtml(title) + '"><span class="eff-label">' +
      this.escapeHtml(label) + '</span><span class="eff-value">' + value + '</span></span>';
    const items = [
      chip(dc.costPerMsgLabel, I18n.formatCurrency(costPerMsg), dc.costPerMsgTip),
      chip(dc.tokensPerMsgLabel, I18n.formatNumber(Math.round(tokensPerMsg)), dc.tokensPerMsgTip),
    ];
    if (savings > 0) {
      items.push(chip(dc.cacheSavingsLabel, I18n.formatCurrency(savings), dc.cacheSavingsTip));
    }
    return items;
  }

export function renderEfficiencyChips(this: WebviewHost, data: UsageData): string {
    const items = this.renderEfficiencyChipItems(data);
    return items.length > 0 ? '<div class="eff-chips">' + items.join('') + '</div>' : '';
  }

export function renderClaudeNativeTelemetry(this: WebviewHost, data: UsageData, leadingPills: string[] = []): string {
    const dc = claudeDiagnosticsCopyFor(I18n.getCurrentLanguage());
    const split = data.cacheWriteSplit;
    const hasSplit = !!(split && (split.tokens5m > 0 || split.tokens1h > 0));
    const hasExactThinking = (data.exactThinkingRecords ?? 0) > 0 && (data.totalThinkingTokens ?? 0) > 0;
    const effortEntries = Object.entries(data.effortBreakdown ?? {})
      .filter(([, e]) => e && (e.count > 0 || e.cost > 0))
      .sort((a, b) => b[1].cost - a[1].cost);
    const advisorTotal = Object.values(data.advisorInvocations ?? {}).reduce((sum, n) => sum + (n || 0), 0);
    const fastTurns = data.fastModeTurns ?? 0;
    const geoTurns = data.regionalGeoTurns ?? 0;

    if (
      leadingPills.length === 0 &&
      !hasSplit &&
      !hasExactThinking &&
      effortEntries.length === 0 &&
      advisorTotal === 0 &&
      fastTurns === 0 &&
      geoTurns === 0
    ) {
      return '';
    }

    const chartBlocks: string[] = [];
    const pills: string[] = [...leadingPills];

    if (hasSplit && split) {
      if (split.tokens5m > 0 && split.tokens1h > 0) {
        const totalWriteTokens = split.tokens5m + split.tokens1h;
        const pct5m = totalWriteTokens > 0 ? Math.round((split.tokens5m / totalWriteTokens) * 100) : 0;
        const pct1h = totalWriteTokens > 0 ? Math.max(0, 100 - pct5m) : 0;
        chartBlocks.push(
          '<div class="claude-native-block">' +
          '<div class="claude-native-head"><span>' + this.escapeHtml(dc.cacheWriteSplitTitle) + '</span></div>' +
          '<div class="cost-comp-bar claude-native-bar">' +
          '<div class="cost-comp-seg seg-cache-creation" style="width:' + pct5m + '%;"></div>' +
          '<div class="cost-comp-seg seg-cache-1h" style="width:' + pct1h + '%;"></div>' +
          '</div>' +
          '<div class="cost-comp-legend">' +
          '<span class="legend-item"><span class="legend-dot seg-cache-creation"></span>' +
          this.escapeHtml(dc.cacheWrite5m) + ': ' + I18n.formatNumber(split.tokens5m) +
          ' (' + I18n.formatCurrency(split.cost5m) + ', ' + pct5m + '%)</span>' +
          '<span class="legend-item"><span class="legend-dot seg-cache-1h"></span>' +
          this.escapeHtml(dc.cacheWrite1h) + ': ' + I18n.formatNumber(split.tokens1h) +
          ' (' + I18n.formatCurrency(split.cost1h) + ', ' + pct1h + '%)</span>' +
          '</div></div>'
        );
      } else {
        const is1h = split.tokens1h > 0;
        const tok = is1h ? split.tokens1h : split.tokens5m;
        const cost = is1h ? split.cost1h : split.cost5m;
        const onlyLabel = is1h ? dc.cacheWriteOnly1h : dc.cacheWriteOnly5m;
        pills.push(
          '<span class="eff-chip" data-claude-native-pill="cache-ttl"><span class="eff-label">' +
          this.escapeHtml(dc.cacheWriteSingleLabel) + '</span><span class="eff-value">' +
          this.escapeHtml(onlyLabel) + ' · ' + I18n.formatNumber(tok) +
          ' (' + I18n.formatCurrency(cost) + ')</span></span>'
        );
      }
    }

    if (effortEntries.length >= 2) {
      const totalEffortCost = effortEntries.reduce((sum, [, e]) => sum + e.cost, 0);
      const totalEffortCount = effortEntries.reduce((sum, [, e]) => sum + e.count, 0);
      const effortRows = effortEntries.map(([tier, e]) => {
        const pct = totalEffortCost > 0
          ? Math.round((e.cost / totalEffortCost) * 100)
          : (totalEffortCount > 0 ? Math.round((e.count / totalEffortCount) * 100) : 0);
        const w = pct > 0 ? Math.max(3, Math.min(100, pct)) : 0;
        return (
          '<div class="claude-effort-row">' +
          '<span class="claude-effort-tier">' + this.escapeHtml(tier) + '</span>' +
          '<div class="cbm-mid"><div class="cbm-track claude-effort-track"><div class="cbm-fill claude-effort-fill" style="width:' + w + '%"></div></div></div>' +
          '<span class="claude-effort-val">' + pct + '% · ' + I18n.formatCurrency(e.cost) + ' · ' +
          I18n.formatNumber(e.count) + ' ' + this.escapeHtml(dc.effortTurns) + '</span>' +
          '</div>'
        );
      }).join('');
      chartBlocks.push(
        '<div class="claude-native-block">' +
        '<div class="claude-native-head"><span>' + this.escapeHtml(dc.effortDistributionTitle) + '</span></div>' +
        '<div class="claude-effort-list">' + effortRows + '</div></div>'
      );
    } else if (effortEntries.length === 1) {
      const [tier, e] = effortEntries[0];
      pills.push(
        '<span class="eff-chip" data-claude-native-pill="effort"><span class="eff-label">' +
        this.escapeHtml(dc.effortSingleLabel) + '</span><span class="eff-value">' +
        this.escapeHtml(dc.effortOnlyTier.replace('{tier}', tier)) + ' · ' +
        I18n.formatCurrency(e.cost) + ' · ' + I18n.formatNumber(e.count) + ' ' +
        this.escapeHtml(dc.effortTurns) + '</span></span>'
      );
    }

    if (hasExactThinking) {
      const thinkCostPart = (data.thinkingCost ?? 0) > 0 ? ' · ' + I18n.formatCurrency(data.thinkingCost!) : '';
      pills.push(
        '<span class="eff-chip"><span class="eff-label">' + this.escapeHtml(dc.exactThinkingLabel) +
        ' (' + this.escapeHtml(dc.thinkingExactTag) + ')</span><span class="eff-value">' +
        I18n.formatNumber(data.totalThinkingTokens ?? 0) + thinkCostPart + '</span></span>'
      );
    }
    if (advisorTotal > 0) {
      const advisorDetail = Object.entries(data.advisorInvocations ?? {})
        .sort((a, b) => b[1] - a[1])
        .map(([model, n]) => this.shortModelName(model) + ' ×' + n)
        .join(', ');
      pills.push(
        '<span class="eff-chip"><span class="eff-label">' + this.escapeHtml(dc.advisorCallsLabel) +
        '</span><span class="eff-value">' + I18n.formatNumber(advisorTotal) +
        (advisorDetail ? ' (' + this.escapeHtml(advisorDetail) + ')' : '') + '</span></span>'
      );
    }
    if (fastTurns > 0) {
      pills.push(
        '<span class="eff-chip"><span class="eff-label">' + this.escapeHtml(dc.fastModeTurnsLabel) +
        '</span><span class="eff-value">' + I18n.formatNumber(fastTurns) + ' ' + this.escapeHtml(dc.effortTurns) + '</span></span>'
      );
    }
    if (geoTurns > 0) {
      pills.push(
        '<span class="eff-chip"><span class="eff-label">' + this.escapeHtml(dc.regionalGeoTurnsLabel) +
        '</span><span class="eff-value">' + I18n.formatNumber(geoTurns) + ' ' + this.escapeHtml(dc.effortTurns) + '</span></span>'
      );
    }

    const parts: string[] = [];
    if (chartBlocks.length > 0) {
      parts.push('<div class="claude-native-grid">' + chartBlocks.join('') + '</div>');
    }
    if (pills.length > 0) {
      parts.push('<div class="eff-chips claude-native-pills">' + pills.join('') + '</div>');
    }

    return '<div class="claude-native-telemetry" data-claude-native-telemetry>' + parts.join('') + '</div>';
  }

export function renderCodexIndexedSubtotal(this: WebviewHost, indexedSubtotal?: boolean): string {
    if (!indexedSubtotal && !(this.codexLoading && this.codexProgress)) {
      return '';
    }
    const copy = I18n.t.providers.codex;
    const coverage = this.codexView?.coverage;
    const progress: CodexRenderProgress | null =
      this.codexProgress
        ? this.codexProgress
        : coverage
          ? {
              scannedFiles: coverage.indexedFiles,
              totalFiles: coverage.totalFiles,
              indexedBytes: coverage.indexedBytes,
              totalBytes: coverage.totalBytes,
            }
          : null;
    const details = progress
      ? ' · <span data-codex-index-progress-text>' +
        this.renderCodexProgressText(progress) + '</span>'
      : '';
    const subtotal = indexedSubtotal
      ? '<strong>' + this.escapeHtml(copy.indexedSubtotal) + '</strong> · '
      : '';
    return '<p class="model-details">' + subtotal +
      (progress ? details.replace(/^ · /, '') : this.escapeHtml(copy.indexingInProgress)) + '</p>';
  }

export function renderCodexEmptyState(this: WebviewHost): string {
    const copy = I18n.t.providers.codex;
    const message = this.codexLoading
      ? copy.indexingInProgress
      : copy.noRecentTask;
    const progress = this.codexLoading && this.codexProgress
      ? '<p class="model-details"><span data-codex-index-progress-text>' +
        this.renderCodexProgressText(this.codexProgress) + '</span></p>'
      : '';
    return '<div class="no-data"><p>' + this.escapeHtml(message) + '</p>' +
      progress + '</div>';
  }

export function renderCodexProgressText(this: WebviewHost, progress: CodexRenderProgress): string {
    return this.escapeHtml(this.codexProgressText(progress));
  }

export function codexProgressText(this: WebviewHost, progress: CodexRenderProgress): string {
    const copy = I18n.t.providers.codex;
    const exactCount = new Intl.NumberFormat(I18n.getLocale(), {
      maximumFractionDigits: 0,
    });
    const completedPercent = progress.totalFiles > 0
      ? Math.min(
          100,
          Math.max(0, Math.round(
            progress.scannedFiles / progress.totalFiles * 100,
          )),
        )
      : 0;
    const formatters = createCodexLocalizedFormatters(
      I18n.getLocale(),
      I18n.getTimezone(),
    );
    const reason = progress.reason
      ? copy.indexingReasons[progress.reason] + ' · '
      : '';
    const work = progress.workState;
    const feedback = I18n.dashboardFeedback;
    const state = work?.status === 'paused' ? feedback.paused
      : work?.status === 'cooldown' ? (work.pausedReason === 'no-progress' ? feedback.stalled : feedback.waiting)
        : '';
    const retry = state && work?.nextEligibleAt && work.nextEligibleAt > Date.now()
      ? ' · ' + new Date(work.nextEligibleAt).toLocaleString(I18n.getLocale(), { timeZone: resolveTimeZone(I18n.getTimezone()) }) : '';
    const phase = progress.phase;
    const secondary = phase === 'period' || phase === 'hourly' ||
      (!phase && (progress.reason === 'hourly-history' || progress.reason === 'period-migration'));
    if (secondary) {
      // File counters describe this phase only when explicitly projected by
      // the coordinator. Never pass primary 100% off as total completion.
      return (state ? state + retry + ' · ' : '') + reason.replace(/ · $/, '') +
        (phase ? ' · ' + exactCount.format(progress.scannedFiles) + '/' + exactCount.format(progress.totalFiles) : ' · ' + feedback.logsComplete);
    }
    return (state ? state + retry + ' · ' : '') + reason + copy.indexedLogEntries + ': ' +
      exactCount.format(progress.scannedFiles) + '/' +
      exactCount.format(progress.totalFiles) +
      (progress.totalFiles > 0 ? ' (' + completedPercent + '%)' : '') + ' · ' +
      copy.indexedStorage + ': ' +
      formatters.formatBytes(progress.indexedBytes) + '/' +
      formatters.formatBytes(progress.totalBytes);
  }

export function renderUsageData(this: WebviewHost, 
    data: UsageData | null,
    provider: SettingProvider = 'claude',
    codexScope: CodexUsageScopeView | null = null,
  ): string {
    if (provider === 'codex') {
      const scope = codexScope;
      if (!scope) {
        return this.renderCodexEmptyState();
      }
      const copy = I18n.t.providers.codex;
      const metric = (label: string, value: number | string): string =>
        '<div class="summary-item"><div class="label">' + this.escapeHtml(label) +
        '</div><div class="value">' + this.escapeHtml(
          typeof value === 'number' ? I18n.formatNumber(value) : value,
        ) + '</div></div>';
      const equivalentRows = scope.models.map((row) =>
        equivalentUsageFromProviderTokens(0, row.key, {
          inputTotal: row.totals.input,
          cachedInput: row.totals.cachedInput,
          outputTotal: row.totals.output,
          reasoningOutput: row.totals.reasoning,
        }),
      );
      const equivalent = summarizeEquivalentUsage(
        equivalentRows,
        scope.total.processed,
      );
      const pricingCoverageFormatter = new Intl.NumberFormat(I18n.getLocale(), {
        style: 'percent',
        maximumFractionDigits: 0,
      });
      const pricingCoverage = pricingCoverageFormatter.format(equivalent.pricingCoverage);
      const equivalentHelp = copy.apiEquivalentCostHelp.replace(
        '{coverage}',
        pricingCoverage,
      );
      const equivalentCost = equivalent.pricedTokens > 0
        ? I18n.formatCurrency(equivalent.equivalentUsd)
        : '—';
      const equivalentCostMetric =
        '<div class="summary-item" title="' + this.escapeHtml(equivalentHelp) + '">' +
        '<div class="label">' + this.escapeHtml(copy.apiEquivalentCost) + '</div>' +
        '<div class="value cost">' + this.escapeHtml(equivalentCost) + '</div></div>';
      const composition = tokenComposition(scope.total);
      const compositionTotal = composition.freshInput + composition.cachedInput + composition.output;
      const width = (value: number): string =>
        (compositionTotal > 0 ? (value / compositionTotal) * 100 : 0).toFixed(2) + '%';
      const legend = (className: string, label: string, value: number): string =>
        '<span class="legend-item"><span class="legend-dot ' + className + '"></span>' +
        this.escapeHtml(label) + ' ' + I18n.formatNumber(value) + '</span>';
      const compositionHtml = '<div class="cost-composition"><div class="cost-comp-head">' +
        '<span>' + this.escapeHtml(copy.tokenComposition) + '</span>' +
        '<strong>' + this.escapeHtml(copy.fresh) + ' ' +
        I18n.formatNumber(composition.uncachedUsage) + '</strong></div><div class="cost-comp-bar">' +
        '<div class="cost-comp-seg seg-input" style="width:' + width(composition.freshInput) + '"></div>' +
        '<div class="cost-comp-seg seg-cache-read" style="width:' + width(composition.cachedInput) + '"></div>' +
        '<div class="cost-comp-seg seg-output" style="width:' + width(composition.output) + '"></div>' +
        '</div><div class="cost-comp-legend">' +
        legend('seg-input', copy.freshInput, composition.freshInput) +
        legend('seg-cache-read', copy.cachedInput, composition.cachedInput) +
        legend('seg-output', copy.output, composition.output) +
        '</div><p class="model-details">' + this.escapeHtml(copy.reasoning) + ' ' +
        I18n.formatNumber(composition.reasoningWithinOutput) + ' · ' +
        this.escapeHtml(copy.reasoningSubset) + '</p></div>';
      const dimension = (
        title: string,
        rows: Array<{ key: string; totals: CodexMetricTotals }>,
        showEquivalentPrice: boolean,
      ): string => {
        if (rows.length === 0) {
          return '';
        }
        return '<div class="model-breakdown"><div class="section-header"><h3>' +
          this.escapeHtml(title) + '</h3></div><div class="model-list">' + rows.map((row, index) => {
          let headline: string;
          if (showEquivalentPrice) {
            const rowEquivalent = summarizeEquivalentUsage([
              equivalentUsageFromProviderTokens(0, row.key, {
                inputTotal: row.totals.input,
                cachedInput: row.totals.cachedInput,
                outputTotal: row.totals.output,
                reasoningOutput: row.totals.reasoning,
              }),
            ], row.totals.processed);
            const rowCoverage = pricingCoverageFormatter.format(rowEquivalent.pricingCoverage);
            const rowHelp = copy.apiEquivalentCostHelp.replace('{coverage}', rowCoverage);
            headline = '<span class="model-metric model-cost" title="' +
              this.escapeHtml(rowHelp) + '">' +
              this.escapeHtml(rowEquivalent.pricedTokens > 0
                ? I18n.formatCurrency(rowEquivalent.equivalentUsd)
                : '—') + '</span>';
          } else {
            headline = '<span class="model-metric">' + I18n.formatNumber(row.totals.fresh) + ' ' +
              this.escapeHtml(copy.fresh) + '</span>';
          }
          return '<details class="model-item"' + (index === 0 ? ' open' : '') + '><summary class="model-header">' +
            '<span class="model-name">' + this.escapeHtml(row.key) + '</span>' + headline + '</summary>' +
            '<div class="model-details model-details-stacked">' +
            '<span><span class="model-stat-label">' + this.escapeHtml(copy.processed) + '</span><strong>' +
            I18n.formatNumber(row.totals.processed) + '</strong></span>' +
            '<span><span class="model-stat-label">' + this.escapeHtml(copy.fresh) + '</span><strong>' +
            I18n.formatNumber(row.totals.fresh) + '</strong></span>' +
            '<span><span class="model-stat-label">' + this.escapeHtml(copy.output) + '</span><strong>' +
            I18n.formatNumber(row.totals.output) + '</strong></span>' +
            '<span><span class="model-stat-label">' + this.escapeHtml(copy.reasoning) + '</span><strong>' +
            I18n.formatNumber(row.totals.reasoning) + '</strong></span></div>' +
            '<div class="model-actions">' + renderSessionDrilldownButton(this, 'model', row.key, row.key) + '</div></details>';
        }).join('') + '</div></div>';
      };
      return '<div class="usage-summary">' +
        this.renderCodexIndexedSubtotal(scope.indexedSubtotal) +
        '<div class="summary-grid">' +
        equivalentCostMetric +
        metric(copy.processed, scope.total.processed) +
        metric(copy.fresh, scope.total.fresh) +
        metric(copy.input, scope.total.input) +
        metric(copy.cachedInput, scope.total.cachedInput) +
        metric(
          I18n.t.popup.cacheHitRate,
          this.formatPercent(scope.total.input > 0 ? scope.cacheShare : null),
        ) +
        metric(copy.output, scope.total.output) +
        metric(copy.reasoning, scope.total.reasoning) +
        '</div>' + compositionHtml + '</div>' +
        dimension(copy.models, scope.models, true) + dimension(copy.efforts, scope.efforts, false);
    }
    if (!data) {
      return '<div class="no-data"><p>' + I18n.t.popup.noDataMessage + '</p></div>';
    }

    const cost = I18n.t.popup.cost;
    const messages = I18n.t.popup.messages;
    const inputTokens = I18n.t.popup.inputTokens;
    const outputTokens = I18n.t.popup.outputTokens;
    const cacheCreation = I18n.t.popup.cacheCreation;
    const cacheRead = I18n.t.popup.cacheRead;
    const modelBreakdown = I18n.t.popup.modelBreakdown;
    const pricing = I18n.t.popup.pricing;
    const refreshPricing = I18n.t.popup.refreshPricing;

    // Cache hit rate: share of input-side tokens served cheaply from cache.
    const inputSideTokens = data.totalInputTokens + data.totalCacheCreationTokens + data.totalCacheReadTokens;
    const cacheHitRate = inputSideTokens > 0 ? (data.totalCacheReadTokens / inputSideTokens) * 100 : 0;

    // Cost composition: how each token type contributes to the total cost.
    const cb = data.costBreakdown;
    const costTotal = cb.input + cb.output + cb.cacheWrite + cb.cacheRead;
    const cpct = (v: number): number => (costTotal > 0 ? (v / costTotal) * 100 : 0);
    const compSeg = (cls: string, v: number): string =>
      '<div class="cost-comp-seg ' + cls + '" style="width: ' + cpct(v).toFixed(2) + '%;"></div>';
    const compItem = (cls: string, label: string, v: number): string =>
      '<span class="legend-item"><span class="legend-dot ' + cls + '"></span>' +
      label + ' ' + I18n.formatCurrency(v) + ' (' + cpct(v).toFixed(0) + '%)</span>';
    const costComposition =
      costTotal > 0
        ? '<div class="cost-composition">' +
          '<div class="cost-comp-head">' + I18n.t.popup.costComposition + '</div>' +
          '<div class="cost-comp-bar">' +
          compSeg('seg-input', cb.input) +
          compSeg('seg-output', cb.output) +
          compSeg('seg-cache-creation', cb.cacheWrite) +
          compSeg('seg-cache-read', cb.cacheRead) +
          '</div>' +
          '<div class="cost-comp-legend">' +
          compItem('seg-input', inputTokens, cb.input) +
          compItem('seg-output', outputTokens, cb.output) +
          compItem('seg-cache-creation', cacheCreation, cb.cacheWrite) +
          compItem('seg-cache-read', cacheRead, cb.cacheRead) +
          '</div>' +
          '</div>'
        : '';

    let html =
      '<div class="usage-summary">' +
      '<div class="summary-grid">' +
      '<div class="summary-item">' +
      '<div class="label">' +
      cost +
      '</div>' +
      '<div class="value cost">' +
      I18n.formatCurrency(data.totalCost) +
      '</div>' +
      '</div>' +
      '<div class="summary-item">' +
      '<div class="label">' +
      messages +
      '</div>' +
      '<div class="value">' +
      I18n.formatNumber(data.messageCount) +
      '</div>' +
      '</div>' +
      '<div class="summary-item">' +
      '<div class="label">' +
      inputTokens +
      '</div>' +
      '<div class="value">' +
      I18n.formatNumber(data.totalInputTokens) +
      '</div>' +
      '</div>' +
      '<div class="summary-item">' +
      '<div class="label">' +
      outputTokens +
      '</div>' +
      '<div class="value">' +
      I18n.formatNumber(data.totalOutputTokens) +
      '</div>' +
      '</div>' +
      '<div class="summary-item">' +
      '<div class="label">' +
      cacheCreation +
      '</div>' +
      '<div class="value">' +
      I18n.formatNumber(data.totalCacheCreationTokens) +
      '</div>' +
      '</div>' +
      '<div class="summary-item">' +
      '<div class="label">' +
      cacheRead +
      '</div>' +
      '<div class="value">' +
      I18n.formatNumber(data.totalCacheReadTokens) +
      '</div>' +
      '</div>' +
      '<div class="summary-item">' +
      '<div class="label">' +
      I18n.t.popup.cacheHitRate +
      '</div>' +
      '<div class="value">' +
      cacheHitRate.toFixed(0) +
      '%</div>' +
      '</div>' +
      '</div>' +
      costComposition +
      (provider === 'claude' ? this.renderClaudeNativeTelemetry(data, this.renderEfficiencyChipItems(data)) : '') +
      '</div>';

    if (Object.keys(data.modelBreakdown).length > 0) {
      // Sort models by cost descending so the most expensive model is on top.
      // Default state: only the top model is open; the rest collapse to one
      // line — keeps low-cost noise from pushing the dashboard long.
      const sortedModels = Object.entries(data.modelBreakdown).sort(
        ([, a], [, b]) => b.cost - a.cost
      );
      const dc = claudeDiagnosticsCopyFor(I18n.getCurrentLanguage());
      let anthropicCost = 0;
      let externalCost = 0;
      if (provider === 'claude') {
        for (const [modelName, mb] of sortedModels) {
          if (classifyClaudeLogModel(modelName) === 'anthropic') {
            anthropicCost += mb.cost;
          } else {
            externalCost += mb.cost;
          }
        }
      }
      const totalModelCost = anthropicCost + externalCost;
      const extSummaryHtml =
        provider === 'claude' && anthropicCost > 0 && externalCost > 0 && totalModelCost > 0
          ? '<p class="table-hint model-ext-summary">' +
            this.escapeHtml(
              dc.externalCostSummary
                .replace('{extCost}', I18n.formatCurrency(externalCost))
                .replace('{extPct}', String(Math.round((externalCost / totalModelCost) * 100)))
                .replace('{claudeCost}', I18n.formatCurrency(anthropicCost))
                .replace('{claudePct}', String(Math.round((anthropicCost / totalModelCost) * 100))),
            ) + '</p>'
          : '';

      html +=
        '<div class="model-breakdown">' +
        '<div class="section-header">' +
        '<h3>' +
        modelBreakdown +
        '</h3>' +
        '<button class="btn-secondary btn-small" data-action="refreshPricing" title="' +
        this.escapeHtml(refreshPricing) +
        '">⟳ ' +
        refreshPricing +
        '</button>' +
        '</div>' +
        extSummaryHtml +
        '<div class="model-list">';

      sortedModels.forEach(([model, modelData], index) => {
        const rates = getModelRatesPerMillion(model);
        const pricingLine = rates
          ? '<div class="model-pricing">' +
            pricing +
            ' (/1M): ' +
            inputTokens +
            ' ' +
            this.formatRate(rates.input) +
            ' · ' +
            outputTokens +
            ' ' +
            this.formatRate(rates.output) +
            ' · ' +
            cacheCreation +
            ' ' +
            this.formatRate(rates.cacheWrite) +
            ' · ' +
            cacheRead +
            ' ' +
            this.formatRate(rates.cacheRead) +
            '</div>'
          : '';

        // Per-model cache hit rate, same formula as the summary card.
        const modelInputSide =
          modelData.inputTokens + modelData.cacheCreationTokens + modelData.cacheReadTokens;
        const modelHitRate =
          modelInputSide > 0 ? (modelData.cacheReadTokens / modelInputSide) * 100 : 0;

        const origin = provider === 'claude' ? classifyClaudeLogModel(model) : 'anthropic';
        const originBadge =
          origin === 'external-exact'
            ? ' <span class="cause-badge model-ext-badge" data-model-origin="external">' +
              this.escapeHtml(dc.externalProxyBadge) + '</span>'
            : origin === 'external-estimated' || origin === 'fallback'
              ? ' <span class="cause-badge model-ext-badge" data-model-origin="external-estimated">' +
                this.escapeHtml(dc.externalEstimatedBadge) + '</span>'
              : '';

        // <details open> on index 0 only; subsequent models collapse so the
        // user only sees N model rows by default.
        const openAttr = index === 0 ? ' open' : '';
        html +=
          '<details class="model-item"' +
          openAttr +
          '>' +
          '<summary class="model-header">' +
          '<span class="model-name">' +
          this.escapeHtml(model) +
          originBadge +
          '</span>' +
          '<span class="model-metric model-cost">' +
          I18n.formatCurrency(modelData.cost) +
          '</span>' +
          '</summary>' +
          '<div class="model-details model-details-stacked">' +
          '<span><span class="model-stat-label">' + inputTokens + ':</span>' +
          ' ' + I18n.formatNumber(modelData.inputTokens) + '</span>' +
          '<span><span class="model-stat-label">' + outputTokens + ':</span>' +
          ' ' + I18n.formatNumber(modelData.outputTokens) + '</span>' +
          '<span><span class="model-stat-label">' + cacheCreation + ':</span>' +
          ' ' + I18n.formatNumber(modelData.cacheCreationTokens) + '</span>' +
          '<span><span class="model-stat-label">' + cacheRead + ':</span>' +
          ' ' + I18n.formatNumber(modelData.cacheReadTokens) + '</span>' +
          '<span><span class="model-stat-label">' + I18n.t.popup.cacheHitRate + ':</span>' +
          ' ' + modelHitRate.toFixed(0) + '%</span>' +
          '<span><span class="model-stat-label">' + messages + ':</span>' +
          ' ' + I18n.formatNumber(modelData.count) + '</span>' +
          '</div>' +
          '<div class="model-actions">' +
          pricingLine +
          renderSessionDrilldownButton(this, 'model', model, model) +
          '</div></details>';
      });

      html += '</div></div>';
    }

    if (provider !== 'claude') {
      html += this.renderEfficiencyChips(data);
    }
    return html;
  }

export function renderMonthData(this: WebviewHost, provider: SettingProvider = 'claude', selectedRange = false): string {
    if (provider === 'antigravity') {
      return this.renderAntigravityMonthData(selectedRange);
    }
    if (provider === 'codex') {
      const view = this.codexView;
      const copy = I18n.t.providers.codex;
      if (!view) {
        return this.renderCodexEmptyState();
      }
      const projection = selectedRange ? this.getCodexRange('overview') : undefined;
      const rows = projection?.daily ?? view.last30DaysDaily;
      const breakdown = rows.length === 0
        ? '<div class="no-data"><p>' + this.escapeHtml(copy.noDailyData) + '</p></div>'
        : '<div class="daily-breakdown" data-codex-time-series data-codex-last30-daily data-last30-daily><div class="section-header"><h3>' +
          this.escapeHtml(copy.daily) + '</h3>' + renderExportButtons(this, 'daily') + '</div>' +
          '<div class="chart-tabs">' +
          '<button class="chart-tab active" data-metric="cost">' + this.escapeHtml(copy.apiEquivalentCost) + '</button>' +
          '<button class="chart-tab" data-metric="inputTokens">' + this.escapeHtml(copy.processed) + '</button>' +
          '<button class="chart-tab" data-metric="outputTokens">' + this.escapeHtml(copy.fresh) + '</button>' +
          '<button class="chart-tab" data-metric="cacheCreation">' + this.escapeHtml(copy.output) + '</button>' +
          '<button class="chart-tab" data-metric="cacheRead">' + this.escapeHtml(copy.reasoning) + '</button>' +
          '<button class="chart-tab" data-metric="messages">' + this.escapeHtml(copy.threads) + '</button>' +
          '</div><div class="chart-content" id="dailyChart">' + (selectedRange ? this.renderMainCostChart(rows.map((row) => ({ date: row.day, data: row })), false, provider)
            : this.renderDailyChart(provider)) + '</div>' +
          this.renderCompositionChart(rows.map((row) => ({ label: row.day, data: row.total })), provider) +
          '<div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>' +
          '<th>' + this.escapeHtml(copy.date) + '</th><th>' + this.escapeHtml(copy.apiEquivalentCost) + '</th>' +
          '<th>' + this.escapeHtml(copy.processed) + '</th>' +
          '<th>' + this.escapeHtml(copy.fresh) + '</th><th>' + this.escapeHtml(copy.input) + '</th>' +
          '<th>' + this.escapeHtml(copy.cachedInput) + '</th><th>' + this.escapeHtml(copy.output) + '</th>' +
          '<th>' + this.escapeHtml(copy.reasoning) + '</th><th>' + this.escapeHtml(copy.threads) + '</th>' +
          '<th></th></tr></thead><tbody>' + rows.map((row) => {
            const hourly = view.last30DaysHourlyByDay[row.day];
            const canExpand = hourly !== undefined;
            const dayCoverage = view.hourlyCoverage.days[row.day] ?? view.hourlyCoverage;
            const day = this.escapeHtml(row.day);
            const detailButton = canExpand
              ? '<button class="detail-button" data-codex-hourly-toggle data-date="' + day + '" ' +
                'data-action="toggleCodexHourlyDetail" data-action-arg="' + day + '" aria-expanded="false" ' +
                'aria-controls="codex-hourly-detail-' + day + '" title="' +
                this.escapeHtml(I18n.t.popup.hourlyBreakdown) + '">' +
                '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">' +
                '<path class="expand-icon" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708z"/>' +
                '</svg></button>'
              : '';
            const detailRow = canExpand
              ? '<tr class="hourly-detail-row" data-codex-hourly-detail-row data-date="' + day +
                '" style="display: none;"><td colspan="10"><div class="hourly-detail-container" ' +
                'id="codex-hourly-detail-' + day + '" data-loaded="true">' +
                this.renderCodexHourlyBreakdown(hourly, dayCoverage, row.day) +
                '</div></td></tr>'
              : '';
            return '<tr class="daily-row" data-date="' + day + '"><td class="date-cell">' + day + '</td>' +
            '<td class="cost-cell" title="' + this.escapeHtml(this.codexCostHelp(row.apiEquivalent)) + '">' +
            this.codexCostLabel(row.apiEquivalent, row.total.processed) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.total.processed) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.total.fresh) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.total.input) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.total.cachedInput) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.total.output) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.total.reasoning) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.threads) + '</td>' +
            '<td class="detail-cell">' + detailButton + '</td></tr>' + detailRow;
          }).join('') + '</tbody></table></div></div>';
      return this.renderUsageData(null, provider, projection?.scope ?? view.last30Days) + breakdown;
    }
    const projection = selectedRange ? this.getClaudeRange('overview') : undefined;
    const displayedUsage = projection?.data ?? this.rolling30DayData;
    if (!displayedUsage) {
      return `<div class="no-data"><p>${I18n.t.popup.noDataMessage}</p></div>`;
    }

    const rolling30Summary = this.renderUsageData(displayedUsage, provider);
    const dailyDisplayRows = projection
      ? projection.daily.map((value) => ({ key: value.date, value, observed: true }))
      : completeDisplayRange(
      rollingDayKeys(Date.now(), I18n.getTimezone(), 30),
      this.dailyDataForRolling30Days,
      (row) => row.date,
      (date) => ({ date, data: emptyDisplayUsageData() }),
    );
    const expandableDays = new Set(
      dailyDisplayRows
        .filter((row) => row.observed && Object.prototype.hasOwnProperty.call(
          this.hourlyDataForRolling30DaysByDay,
          row.key,
        ))
        .map((row) => row.key),
    );

    const dailyBreakdown =
      dailyDisplayRows.length > 0
        ? `
      <div class="daily-breakdown" data-claude-last30-daily data-last30-daily>
        <div class="section-header"><h3>${I18n.t.popup.dailyBreakdown}</h3>${renderExportButtons(this, 'daily')}</div>

        <!-- Chart Tabs -->
        <div class="chart-tabs">
          <button class="chart-tab active" data-metric="cost">${I18n.t.popup.cost}</button>
          <button class="chart-tab" data-metric="inputTokens">${I18n.t.popup.inputTokens}</button>
          <button class="chart-tab" data-metric="outputTokens">${I18n.t.popup.outputTokens}</button>
          <button class="chart-tab" data-metric="cacheCreation">${I18n.t.popup.cacheCreation}</button>
          <button class="chart-tab" data-metric="cacheRead">${I18n.t.popup.cacheRead}</button>
          <button class="chart-tab" data-metric="messages">${I18n.t.popup.messages}</button>
        </div>

        <!-- Chart Container (hc-wrap is self-contained: Y-axis + gridlines + scroll) -->
        <div class="chart-content" id="dailyChart">
          ${this.renderDailyChart(
            provider,
            dailyDisplayRows.map(({ value }) => value),
            expandableDays,
          )}
        </div>

        ${this.renderCompositionChart(
          dailyDisplayRows.map(({ value: row }) => ({
            label: this.getShortDate(row.date),
            data: row.data,
          })),
          provider,
        )}

        <div class="daily-table-container" tabindex="0">
          <table class="daily-table">
            <thead>
              <tr>
                <th>${I18n.t.popup.date}</th>
                <th>${I18n.t.popup.cost}</th>
                <th>${I18n.t.popup.inputTokens}</th>
                <th>${I18n.t.popup.outputTokens}</th>
                <th>${I18n.t.popup.cacheCreation}</th>
                <th>${I18n.t.popup.cacheRead}</th>
                <th>${I18n.t.popup.cacheHitRate}</th>
                <th>${I18n.t.popup.messages}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${dailyDisplayRows
                .map(
                  ({ value: { date, data }, observed }) => `
                <tr class="daily-row" data-date="${date}">
                  <td class="date-cell">${this.formatDate(date)}</td>
                  <td class="cost-cell">${I18n.formatCurrency(data.totalCost)}</td>
                  <td class="number-cell">${I18n.formatNumber(data.totalInputTokens)}</td>
                  <td class="number-cell">${I18n.formatNumber(data.totalOutputTokens)}</td>
                  <td class="number-cell">${I18n.formatNumber(data.totalCacheCreationTokens)}</td>
                  <td class="number-cell">${I18n.formatNumber(data.totalCacheReadTokens)}</td>
                  <td class="number-cell">${this.formatPercent(this.cacheHitRate(data))}</td>
                  <td class="number-cell">${I18n.formatNumber(data.messageCount)}</td>
                  <td class="detail-cell">
                    ${expandableDays.has(date) ? `<button class="detail-button" data-action="toggleHourlyDetail" data-action-arg="${this.escapeHtml(date)}"
                      aria-expanded="false" aria-controls="hourly-detail-${this.escapeHtml(date)}"
                      title="${this.escapeHtml(I18n.t.popup.hourlyBreakdown)}">
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
                        <path class="expand-icon" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708z"/>
                      </svg>
                    </button>` : ''}
                  </td>
                </tr>
                ${expandableDays.has(date) ? `<tr class="hourly-detail-row" data-date="${date}" style="display: none;">
                  <td colspan="9">
                    <div class="hourly-detail-container" id="hourly-detail-${date}">
                      <div class="loading-indicator">${this.escapeHtml(I18n.t.statusBar.loading)}</div>
                    </div>
                  </td>
                </tr>` : ''}
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `
        : '';

    return rolling30Summary + dailyBreakdown;
  }

export function renderCodexMonthDailyDetail(this: WebviewHost, 
    month: string,
    rows: CodexDailyUsageView[],
  ): string {
    const view = this.codexView;
    const copy = I18n.t.providers.codex;
    if (!view || rows.length === 0) {
      return '<div class="no-data"><p>' + this.escapeHtml(copy.noDailyData) + '</p></div>';
    }
    const chartRows = rows.map((row) => ({
      date: row.day,
      data: { total: row.total, apiEquivalent: row.apiEquivalent, threads: row.threads },
    }));
    const partial = view.allTime.indexedSubtotal
      ? '<p class="model-details">' + this.escapeHtml(copy.partial) + '</p>'
      : '';
    const tableRows = rows.map((row) => {
      const hourly = view.last30DaysHourlyByDay[row.day];
      const canExpand = hourly !== undefined;
      const dayCoverage = view.hourlyCoverage.days[row.day] ?? view.hourlyCoverage;
      const day = this.escapeHtml(row.day);
      const detailId = 'codex-alltime-hourly-detail-' + day;
      const detailButton = canExpand
        ? '<button class="detail-button" data-codex-hourly-toggle data-date="' + day + '" ' +
          'data-action="toggleCodexHourlyDetail" data-action-arg="' + day + '" aria-expanded="false" ' +
          'aria-controls="' + detailId + '" title="' +
          this.escapeHtml(I18n.t.popup.hourlyBreakdown) + '">' +
          '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">' +
          '<path class="expand-icon" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708z"/>' +
          '</svg></button>'
        : '';
      const detailRow = canExpand
        ? '<tr class="hourly-detail-row" data-codex-hourly-detail-row data-date="' + day +
          '" style="display: none;"><td colspan="10"><div class="hourly-detail-container" ' +
          'id="' + detailId + '" data-loaded="true">' +
          this.renderCodexHourlyBreakdown(hourly, dayCoverage, row.day) +
          '</div></td></tr>'
        : '';
      return '<tr class="daily-row" data-date="' + day + '"><td class="date-cell">' +
        this.escapeHtml(this.formatDate(row.day)) + '</td>' +
        '<td class="cost-cell" title="' + this.escapeHtml(this.codexCostHelp(row.apiEquivalent)) + '">' +
        this.codexCostLabel(row.apiEquivalent, row.total.processed) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(row.total.processed) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(row.total.fresh) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(row.total.input) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(row.total.cachedInput) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(row.total.output) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(row.total.reasoning) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(row.threads) + '</td>' +
        '<td class="detail-cell">' + detailButton + '</td></tr>' + detailRow;
    }).join('');
    return '<div class="daily-breakdown" data-codex-time-series data-codex-alltime-daily ' +
      'data-month="' + this.escapeHtml(month) + '"><h4>' +
      this.escapeHtml(this.formatDate(month, true) + ' · ' + I18n.t.popup.dailyBreakdown) + '</h4>' +
      partial + '<div class="chart-tabs">' +
      '<button class="chart-tab active" data-metric="cost">' + this.escapeHtml(copy.apiEquivalentCost) + '</button>' +
      '<button class="chart-tab" data-metric="inputTokens">' + this.escapeHtml(copy.processed) + '</button>' +
      '<button class="chart-tab" data-metric="outputTokens">' + this.escapeHtml(copy.fresh) + '</button>' +
      '<button class="chart-tab" data-metric="cacheCreation">' + this.escapeHtml(copy.output) + '</button>' +
      '<button class="chart-tab" data-metric="cacheRead">' + this.escapeHtml(copy.reasoning) + '</button>' +
      '<button class="chart-tab" data-metric="messages">' + this.escapeHtml(copy.threads) + '</button>' +
      '</div><div class="chart-content" id="codex-daily-chart-' + this.escapeHtml(month) + '">' +
      this.renderMainCostChart(chartRows, false, 'codex') + '</div>' +
      this.renderCompositionChart(rows.map((row) => ({
        label: this.getShortDate(row.day),
        data: row.total,
        key: Object.prototype.hasOwnProperty.call(view.last30DaysHourlyByDay, row.day)
          ? row.day
          : undefined,
      })), 'codex', 'codex-hour') +
      '<div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>' +
      '<th>' + this.escapeHtml(copy.date) + '</th><th>' + this.escapeHtml(copy.apiEquivalentCost) + '</th>' +
      '<th>' + this.escapeHtml(copy.processed) + '</th><th>' + this.escapeHtml(copy.fresh) + '</th>' +
      '<th>' + this.escapeHtml(copy.input) + '</th><th>' + this.escapeHtml(copy.cachedInput) + '</th>' +
      '<th>' + this.escapeHtml(copy.output) + '</th><th>' + this.escapeHtml(copy.reasoning) + '</th>' +
      '<th>' + this.escapeHtml(copy.threads) + '</th><th></th></tr></thead><tbody>' + tableRows +
      '</tbody></table></div></div>';
  }

export function renderAllTimeData(this: WebviewHost, provider: SettingProvider = 'claude'): string {
    if (provider === 'antigravity') {
      return this.renderAntigravityAllTimeData();
    }
    if (provider === 'codex') {
      const view = this.codexView;
      const copy = I18n.t.providers.codex;
      if (!view) {
        return this.renderCodexEmptyState();
      }
      const rows = view.monthly;
      const breakdown = rows.length === 0
        ? '<div class="no-data"><p>' + this.escapeHtml(copy.noMonthlyData) + '</p></div>'
        : '<div class="daily-breakdown" data-codex-time-series><div class="section-header"><h3>' +
          this.escapeHtml(copy.monthly) + '</h3>' + renderExportButtons(this, 'daily') + '</div>' +
          '<div class="chart-tabs">' +
          '<button class="chart-tab active" data-metric="cost">' + this.escapeHtml(copy.apiEquivalentCost) + '</button>' +
          '<button class="chart-tab" data-metric="inputTokens">' + this.escapeHtml(copy.processed) + '</button>' +
          '<button class="chart-tab" data-metric="outputTokens">' + this.escapeHtml(copy.fresh) + '</button>' +
          '<button class="chart-tab" data-metric="cacheCreation">' + this.escapeHtml(copy.output) + '</button>' +
          '<button class="chart-tab" data-metric="cacheRead">' + this.escapeHtml(copy.reasoning) + '</button>' +
          '<button class="chart-tab" data-metric="messages">' + this.escapeHtml(copy.threads) + '</button>' +
          '</div><div class="chart-content" id="allTimeChart">' + this.renderAllTimeChart(provider) + '</div>' +
          this.renderCompositionChart(
            rows.map((row) => ({ label: row.period, data: row.total, key: row.period })),
            provider,
          ) +
          '<div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>' +
          '<th>' + this.escapeHtml(copy.date) + '</th><th>' + this.escapeHtml(copy.apiEquivalentCost) + '</th>' +
          '<th>' + this.escapeHtml(copy.processed) + '</th>' +
          '<th>' + this.escapeHtml(copy.fresh) + '</th><th>' + this.escapeHtml(copy.input) + '</th>' +
          '<th>' + this.escapeHtml(copy.cachedInput) + '</th><th>' + this.escapeHtml(copy.output) + '</th>' +
          '<th>' + this.escapeHtml(copy.reasoning) + '</th><th>' + this.escapeHtml(copy.threads) + '</th><th></th>' +
          '</tr></thead><tbody>' + rows.map((row) => {
            const month = this.escapeHtml(row.period);
            return '<tr class="daily-row" data-date="' + month + '"><td class="date-cell">' + month + '</td>' +
            '<td class="cost-cell" title="' + this.escapeHtml(this.codexCostHelp(row.apiEquivalent)) + '">' +
            this.codexCostLabel(row.apiEquivalent, row.total.processed) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.total.processed) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.total.fresh) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.total.input) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.total.cachedInput) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.total.output) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.total.reasoning) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.threads) + '</td>' +
            '<td class="detail-cell"><button class="detail-button" data-action="toggleMonthlyDetail" data-action-arg="' + month + '" ' +
            'aria-expanded="false" aria-controls="monthly-detail-' + month + '" title="' +
            this.escapeHtml(I18n.t.popup.dailyBreakdown) + '">' +
            '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">' +
            '<path class="expand-icon" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708z"/>' +
            '</svg></button></td></tr>' +
            '<tr class="monthly-detail-row" data-date="' + month + '" style="display: none;">' +
            '<td colspan="10"><div class="monthly-detail-container" id="monthly-detail-' + month + '">' +
            '<div class="loading-indicator">' + this.escapeHtml(I18n.t.statusBar.loading) + '</div>' +
            '</div></td></tr>';
          }).join('') + '</tbody></table></div></div>';
      const sharingWorkspace = !this.providerAvailability.claude &&
        (this.setting<boolean>('enableShareCard', true) || this.sharingWorkspaceRequested) &&
        this.setting<boolean>('enableAchievements', true)
          ? this.renderSharingWorkspace() : '';
      return this.renderUsageData(null, provider, view.allTime) +
        this.renderWeeklyValuePanel(provider) + breakdown + sharingWorkspace;
    }
    if (!this.allTimeData) {
      return `<div class="no-data"><p>${I18n.t.popup.noDataMessage}</p></div>`;
    }

    const allTimeSummary = this.renderUsageData(this.allTimeData, provider);

    // With both providers available, sharing has one home in Compare. A
    // Claude-only installation receives the exact same workspace here.
    const sharingWorkspace =
      !this.providerAvailability.codexData &&
      (this.setting<boolean>('enableShareCard', true) || this.sharingWorkspaceRequested)
        ? this.renderSharingWorkspace()
        : '';

    const dailyBreakdown =
      this.dailyDataForAllTime.length > 0
        ? `
      <div class="daily-breakdown">
        <div class="section-header"><h3>${I18n.t.popup.monthlyBreakdown}</h3>${renderExportButtons(this, 'daily')}</div>

        <!-- Chart Tabs -->
        <div class="chart-tabs">
          <button class="chart-tab active" data-metric="cost">${I18n.t.popup.cost}</button>
          <button class="chart-tab" data-metric="inputTokens">${I18n.t.popup.inputTokens}</button>
          <button class="chart-tab" data-metric="outputTokens">${I18n.t.popup.outputTokens}</button>
          <button class="chart-tab" data-metric="cacheCreation">${I18n.t.popup.cacheCreation}</button>
          <button class="chart-tab" data-metric="cacheRead">${I18n.t.popup.cacheRead}</button>
          <button class="chart-tab" data-metric="messages">${I18n.t.popup.messages}</button>
        </div>

        <!-- Chart Container (hc-wrap is self-contained: Y-axis + gridlines + scroll) -->
        <div class="chart-content" id="allTimeChart">
          ${this.renderAllTimeChart(provider)}
        </div>

        ${this.renderCompositionChart(
          [...this.dailyDataForAllTime]
            .sort((a, b) => a.date.localeCompare(b.date))
            .map((d) => ({ label: this.getShortDate(d.date, true), data: d.data, key: d.date })),
          provider,
        )}

        <div class="daily-table-container" tabindex="0">
          <table class="daily-table">
            <thead>
              <tr>
                <th>${I18n.t.popup.date}</th>
                <th>${I18n.t.popup.cost}</th>
                <th>${I18n.t.popup.inputTokens}</th>
                <th>${I18n.t.popup.outputTokens}</th>
                <th>${I18n.t.popup.cacheCreation}</th>
                <th>${I18n.t.popup.cacheRead}</th>
                <th>${I18n.t.popup.cacheHitRate}</th>
                <th>${I18n.t.popup.messages}</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              ${this.dailyDataForAllTime
                .map(
                  ({ date, data }) => `
                <tr class="daily-row" data-date="${date}">
                  <td class="date-cell">${this.formatDate(date, true)}</td>
                  <td class="cost-cell">${I18n.formatCurrency(data.totalCost)}</td>
                  <td class="number-cell">${I18n.formatNumber(data.totalInputTokens)}</td>
                  <td class="number-cell">${I18n.formatNumber(data.totalOutputTokens)}</td>
                  <td class="number-cell">${I18n.formatNumber(data.totalCacheCreationTokens)}</td>
                  <td class="number-cell">${I18n.formatNumber(data.totalCacheReadTokens)}</td>
                  <td class="number-cell">${this.formatPercent(this.cacheHitRate(data))}</td>
                  <td class="number-cell">${I18n.formatNumber(data.messageCount)}</td>
                  <td class="detail-cell">
                    <button class="detail-button" data-action="toggleMonthlyDetail" data-action-arg="${this.escapeHtml(date)}"
                      aria-expanded="false" aria-controls="monthly-detail-${this.escapeHtml(date)}"
                      title="${this.escapeHtml(I18n.t.popup.dailyBreakdown)}">
                      <svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">
                        <path class="expand-icon" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708z"/>
                      </svg>
                    </button>
                  </td>
                </tr>
                <tr class="monthly-detail-row" data-date="${date}" style="display: none;">
                  <td colspan="9">
                    <div class="monthly-detail-container" id="monthly-detail-${date}">
                      <div class="loading-indicator">${this.escapeHtml(I18n.t.statusBar.loading)}</div>
                    </div>
                  </td>
                </tr>
              `
                )
                .join('')}
            </tbody>
          </table>
        </div>
      </div>
    `
        : '';

    return allTimeSummary + this.renderWeeklyValuePanel(provider) +
      sharingWorkspace + dailyBreakdown;
  }

export function weeklyValuePoints(this: WebviewHost, provider: SettingProvider): WeeklyValuePoint[] {
    const now = Date.now();
    if (provider === 'antigravity') {
      return buildAntigravityWeeklyValue(
        this.antigravitySnapshot,
        this.antigravityWeeklyQuotaHistory,
        { now },
      );
    }
    if (provider === 'claude' && (this.weeklyUsageCache?.records !== this.allRecords ||
      this.weeklyUsageCache.pricing !== getPricingLastFetched() || this.weeklyUsageCache.backend !== getPricingBackend())) {
      this.weeklyUsageCache = { records: this.allRecords, pricing: getPricingLastFetched(), backend: getPricingBackend(), usage: claudeWeeklyEquivalentUsage(this.allRecords) };
    }
    const inputs = provider === 'codex'
      ? this.codexView?.weeklyValueInputs
      : {
          observations: this.claudeWeeklyQuotaHistory,
          usage: this.weeklyUsageCache!.usage,
        };
    if (!inputs) {
      return [];
    }
    return buildWeeklyValueTimeline(provider, inputs, { now });
  }

export function renderWeeklyValuePanel(this: WebviewHost, provider: SettingProvider): string {
    if (!this.setting<boolean>('showWeeklyEquivalentValue', true)) {
      return '';
    }
    const copy = I18n.t.weeklyValue;
    const points = this.weeklyValuePoints(provider);
    const providerLabel = provider === 'codex'
      ? I18n.t.providers.codexBeta
      : provider === 'antigravity'
        ? I18n.t.providers.antigravityBeta
        : I18n.t.providers.claude;
    const heading = this.escapeHtml(`${copy.title} · ${providerLabel}`);
    const notes = [
      copy.description,
      copy.historyFromLogs,
      ...(points.some((point) => point.basis === 'calendar-usage')
        ? [copy.calendarFallback]
        : []),
      ...(provider === 'codex' ? [copy.multiAccount] : []),
      ...(provider === 'codex' && points.some((point) => point.boundaryUncertain)
        ? [copy.boundaryApproximation]
        : []),
      ...(provider === 'codex' && this.codexView && !this.codexView.periodCoverage.allTime.complete
        ? [copy.indexedSubtotal]
        : []),
      ...(provider === 'antigravity'
        ? [I18n.t.providers.antigravity.weeklyPoolDisclosure]
        : []),
    ].map((line) => this.escapeHtml(line)).join('<br>');
    if (points.length === 0) {
      return '<div class="daily-breakdown"><div class="section-header"><h3>' +
        heading + '</h3></div><p class="table-hint">' + notes + '</p>' +
        '<div class="no-data"><p>' + this.escapeHtml(copy.noData) + '</p></div></div>';
    }

    const dateLabel = (value: number, short = false, dateOnly = false): string => {
      try {
        return new Intl.DateTimeFormat(I18n.getLocale(), {
          ...(short
            ? { month: 'short' as const, day: 'numeric' as const }
            : dateOnly
              ? {
                  year: 'numeric' as const,
                  month: 'short' as const,
                  day: 'numeric' as const,
                }
              : {
                year: 'numeric' as const,
                month: 'short' as const,
                day: 'numeric' as const,
                hour: '2-digit' as const,
                minute: '2-digit' as const,
              }),
          timeZone: I18n.getTimezone(),
        }).format(new Date(value));
      } catch {
        return new Date(value).toISOString().slice(0, 10);
      }
    };
    const periodLabel = (point: WeeklyValuePoint): string => {
      const range = dateLabel(point.windowStart, false, true) + ' – ' +
        dateLabel(point.resetAt - 1, false, true);
      if (point.current) {
        return point.basis === 'quota-observation'
          ? `${copy.currentPeriod} · ${range} (${copy.resetsAt} ${dateLabel(point.resetAt)})`
          : `${copy.currentPeriod} · ${range}`;
      }
      return range;
    };
    const confidenceLabel = (point: WeeklyValuePoint): string => {
      if (point.boundaryUncertain) {
        return point.fullEquivalentUsd === null
          ? `${copy.usageOnly} · ${copy.boundaryApproximate}`
          : `${copy.low} · ${copy.boundaryApproximate}`;
      }
      switch (point.confidence) {
        case 'high': return copy.high;
        case 'medium': return copy.medium;
        case 'low': return copy.low;
        default: return copy.usageOnly;
      }
    };
    const chartPoints = points.slice(0, 8).reverse();
    const maxValue = Math.max(
      1,
      ...chartPoints.map((point) =>
        point.unusedEquivalentUsd !== null && point.fullEquivalentUsd !== null
          ? point.fullEquivalentUsd
          : point.usedEquivalentUsd,
      ),
    );
    const maxHeight = 120;
    const bars = chartPoints.map((point) => {
      const total = point.unusedEquivalentUsd !== null && point.fullEquivalentUsd !== null
        ? Math.max(point.usedEquivalentUsd, point.fullEquivalentUsd)
        : point.usedEquivalentUsd;
      const barHeight = total > 0 ? (total / maxValue) * maxHeight : 0;
      const usedHeight = total > 0
        ? Math.min(barHeight, (point.usedEquivalentUsd / total) * barHeight)
        : 0;
      const unusedHeight = Math.max(0, barHeight - usedHeight);
      const usedLabel = point.usageAvailable === false
        ? '—'
        : I18n.formatCurrency(point.usedEquivalentUsd);
      const title = `${periodLabel(point)} · ${copy.usedValue}: ${usedLabel}`;
      return '<div class="hc-col"><div class="stack-bar" title="' +
        this.escapeHtml(title) + '">' +
        '<div class="stack-seg seg-input" style="height:' + usedHeight.toFixed(2) + 'px"></div>' +
        (point.unusedEquivalentUsd !== null
          ? '<div class="stack-seg seg-cache-read" style="height:' + unusedHeight.toFixed(2) + 'px"></div>'
          : '') +
        '</div></div>';
    }).join('');
    const xlabels = chartPoints.map((point) => {
      const label = point.current
        ? this.escapeHtml(copy.currentPeriodShort)
        : '<span>' + this.escapeHtml(dateLabel(point.windowStart, true)) + ' –</span> ' +
          '<span>' + this.escapeHtml(dateLabel(point.resetAt - 1, true)) + '</span>';
      return '<div class="hc-xlabel">' + label + '</div>';
    }).join('');
    const legend = (cls: string, label: string): string =>
      '<span class="legend-item"><span class="legend-dot ' + cls + '"></span>' +
      this.escapeHtml(label) + '</span>';
    const chart = '<div class="composition-chart weekly-value-chart"><div class="stack-legend">' +
      legend('seg-input', copy.usedValue) +
      (chartPoints.some((point) => point.unusedEquivalentUsd !== null)
        ? legend('seg-cache-read', copy.unusedValue)
        : '') +
      '</div><div class="hc-wrap"><div class="hc-yaxis"><span class="hc-yval">' +
      I18n.formatCurrency(maxValue) + '</span><span class="hc-yval">' +
      I18n.formatCurrency(maxValue / 2) + '</span><span class="hc-yval">' +
      I18n.formatCurrency(0) + '</span></div>' +
      '<div class="hc-main"><div class="hc-scroll" tabindex="0"><div class="hc-plot">' +
      '<div class="hc-grid hc-grid-top"></div><div class="hc-grid hc-grid-mid"></div>' +
      '<div class="hc-bars">' + bars + '</div></div><div class="hc-xlabels">' +
      xlabels + '</div></div></div></div></div>';
    const dash = '—';
    const tableRows = points.map((point) =>
      '<tr><td class="date-cell">' + this.escapeHtml(periodLabel(point)) + '</td>' +
      '<td class="cost-cell">' +
      (point.usageAvailable === false ? dash : I18n.formatCurrency(point.usedEquivalentUsd)) + '</td>' +
      '<td class="number-cell">' +
      (point.utilizationPercent === null ? dash : this.formatPercent(point.utilizationPercent / 100)) + '</td>' +
      '<td class="cost-cell">' +
      (point.fullEquivalentUsd === null ? dash : I18n.formatCurrency(point.fullEquivalentUsd)) + '</td>' +
      '<td class="cost-cell">' +
      (point.unusedEquivalentUsd === null ? dash : I18n.formatCurrency(point.unusedEquivalentUsd)) + '</td>' +
      '<td>' + this.escapeHtml(confidenceLabel(point)) + '</td>' +
      '<td class="number-cell">' + this.formatPercent(point.pricingCoverage) + '</td></tr>',
    ).join('');
    return '<div class="daily-breakdown"><div class="section-header"><h3>' + heading +
      '</h3></div><p class="table-hint">' + notes + '</p>' + chart +
      '<details class="weekly-value-details"><summary>' + this.escapeHtml(copy.periodDetails) +
      '</summary><div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>' +
      '<th>' + this.escapeHtml(copy.period) + '</th><th>' + this.escapeHtml(copy.usedValue) + '</th>' +
      '<th>' + this.escapeHtml(copy.utilization) + '</th><th>' + this.escapeHtml(copy.fullValue) + '</th>' +
      '<th>' + this.escapeHtml(copy.unusedValue) + '</th><th>' + this.escapeHtml(copy.confidence) + '</th>' +
      '<th>' + this.escapeHtml(copy.pricingCoverage) + '</th></tr></thead><tbody>' +
      tableRows + '</tbody></table></div></details></div>';
  }
