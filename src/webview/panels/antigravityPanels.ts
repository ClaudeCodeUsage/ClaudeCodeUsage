import { I18n } from '../../i18n';
import { MAX_EXPORT_NAME_LENGTH } from '../../usageExport';
import {
  EquivalentCostBreakdown,
} from '../../weeklyValue';
import {
  CodexMetricTotals,
  CodexHourlyUsageView,
} from '../../providers/codex/codexUsage';
import {
  AntigravityDailyUsageView,
  AntigravityHourlyUsageView,
  AntigravityMetricTotals,
  AntigravityScopeView,
  AntigravityUsageView,
} from '../../providers/antigravity/antigravityUsage';
import { AntigravityIndexProgress } from '../../providers/antigravity/antigravityIndex';
import { createCodexLocalizedFormatters } from '../../codexFormat';
import { clockHourKeys, completeDisplayRange } from '../../displayRange';
import type { WebviewHost } from '../types';
import { renderExportButtons } from './exportButtons';
import {
  renderEnhancedSessionToolbar,
  renderSessionDrilldownButton,
  sessionDrilldownLabels,
  sessionRowMetadata,
} from '../sessionDrilldownMarkup';
import { renderSessionDrawerTrigger } from './sessionDrawer';

export function antigravityAsCodexTotals(this: WebviewHost, totals: AntigravityMetricTotals): CodexMetricTotals {
    return {
      processed: totals.processed,
      fresh: totals.fresh,
      input: totals.input,
      cachedInput: totals.cachedInput,
      output: totals.output,
      reasoning: 0,
    };
  }

export function antigravityCostHelp(this: WebviewHost, cost: EquivalentCostBreakdown): string {
    const coverage = new Intl.NumberFormat(I18n.getLocale(), {
      style: 'percent',
      maximumFractionDigits: 0,
    }).format(cost.pricingCoverage);
    return I18n.t.providers.antigravity.apiEquivalentCostHelp.replace('{coverage}', coverage);
  }

export function antigravityCostLabel(this: WebviewHost, cost: EquivalentCostBreakdown, processedTokens: number): string {
    return cost.pricedTokens > 0 || processedTokens === 0
      ? I18n.formatCurrency(cost.equivalentUsd)
      : '—';
  }

export function antigravityProgressText(this: WebviewHost, progress: AntigravityIndexProgress): string {
    const copy = I18n.t.providers.antigravity;
    const exactCount = new Intl.NumberFormat(I18n.getLocale(), { maximumFractionDigits: 0 });
    const completedPercent = progress.totalFiles > 0
      ? Math.min(100, Math.max(0, Math.round(progress.processedFiles / progress.totalFiles * 100)))
      : 0;
    const formatters = createCodexLocalizedFormatters(I18n.getLocale(), I18n.getTimezone());
    return `${copy.indexedFiles}: ${exactCount.format(progress.processedFiles)}/${exactCount.format(progress.totalFiles)}` +
      (progress.totalFiles > 0 ? ` (${completedPercent}%)` : '') +
      ` · ${copy.indexedStorage}: ${formatters.formatBytes(progress.indexedBytes)}/${formatters.formatBytes(progress.totalBytes)}`;
  }

export function renderAntigravityEmptyState(this: WebviewHost): string {
    const copy = I18n.t.providers.antigravity;
    const message = this.antigravityLoading
      ? I18n.t.statusBar.loading
      : copy.noRecentData;
    const progress = this.antigravityLoading && this.antigravityProgress
      ? '<p class="model-details"><span data-antigravity-index-progress-text>' +
        this.escapeHtml(this.antigravityProgressText(this.antigravityProgress)) + '</span></p>'
      : '';
    return '<div class="no-data"><p>' + this.escapeHtml(message) + '</p>' + progress + '</div>';
  }

export function renderAntigravityScopeSummary(this: WebviewHost, scope: AntigravityScopeView): string {
    const copy = I18n.t.providers.antigravity;
    const totals = scope.totals;
    const equivalent = scope.apiEquivalent;
    const equivalentHelp = this.antigravityCostHelp(equivalent);
    const equivalentCost = equivalent.pricedTokens > 0
      ? I18n.formatCurrency(equivalent.equivalentUsd)
      : '—';
    const metric = (label: string, value: number | string): string =>
      '<div class="summary-item"><div class="label">' + this.escapeHtml(label) +
      '</div><div class="value">' + this.escapeHtml(
        typeof value === 'number' ? I18n.formatNumber(value) : value,
      ) + '</div></div>';
    const summaryGrid = '<div class="usage-summary"><div class="summary-grid">' +
      '<div class="summary-item" title="' + this.escapeHtml(equivalentHelp) + '">' +
      '<div class="label">' + this.escapeHtml(copy.apiEquivalentCost) + '</div>' +
      '<div class="value cost">' + this.escapeHtml(equivalentCost) + '</div></div>' +
      metric(copy.processed, totals.processed) +
      metric(copy.fresh, totals.fresh) +
      metric(copy.cachedInput, totals.cachedInput) +
      metric(copy.output, totals.output) +
      metric(copy.cacheHitRate, this.formatPercent(scope.cacheHitRate)) +
      metric(copy.turns, totals.turns) +
      '<div class="summary-item">' +
      '<div class="label">' + this.escapeHtml(copy.sessionsCount) + '</div>' +
      '<div class="value">' + this.escapeHtml(I18n.formatNumber(scope.sessions)) + '</div>' +
      '<div class="model-details">' + this.escapeHtml(
        `${copy.rootSessions} ${I18n.formatNumber(scope.rootSessions)} · ${copy.subagents} ${I18n.formatNumber(scope.subagentSessions)}`,
      ) + '</div></div>' +
      '</div></div>';

    const compTotal = totals.fresh + totals.cachedInput + totals.output;
    const width = (value: number): string =>
      (compTotal > 0 ? (value / compTotal) * 100 : 0).toFixed(2) + '%';
    const legend = (className: string, label: string, value: number): string =>
      '<span class="legend-item"><span class="legend-dot ' + className + '"></span>' +
      this.escapeHtml(label) + ' ' + I18n.formatNumber(value) + '</span>';
    const freshInput = Math.max(0, totals.input - totals.cachedInput);
    const compositionHtml = '<div class="cost-composition"><div class="cost-comp-head">' +
      '<span>' + this.escapeHtml(copy.tokenComposition) + '</span>' +
      '<strong>' + this.escapeHtml(copy.fresh) + ' ' +
      I18n.formatNumber(totals.fresh) + '</strong></div><div class="cost-comp-bar">' +
      '<div class="cost-comp-seg seg-input" style="width:' + width(freshInput) + '"></div>' +
      '<div class="cost-comp-seg seg-cache-read" style="width:' + width(totals.cachedInput) + '"></div>' +
      '<div class="cost-comp-seg seg-output" style="width:' + width(totals.output) + '"></div>' +
      '</div><div class="cost-comp-legend">' +
      legend('seg-input', copy.freshInput, freshInput) +
      legend('seg-cache-read', copy.cachedInput, totals.cachedInput) +
      legend('seg-output', copy.output, totals.output) +
      '</div></div>';

    const pricingSourceLabel = (source: AntigravityScopeView['models'][number]['pricingSource']): string => {
      if (source === 'custom') return copy.pricingSourceCustom;
      if (source === 'runtime') return copy.pricingSourceRuntime;
      if (source === 'builtin') return copy.pricingSourceBuiltin;
      return copy.unpriced;
    };
    const modelsHtml = scope.models.length === 0
      ? ''
      : '<div class="model-breakdown"><div class="section-header"><h3>' +
        this.escapeHtml(copy.models) + '</h3></div><div class="model-list">' +
        scope.models.map((row, index) => {
          const headline = row.priced && row.apiEquivalent.pricedTokens > 0
            ? '<span class="model-metric model-cost">' + this.escapeHtml(I18n.formatCurrency(row.apiEquivalent.equivalentUsd)) + '</span>'
            : '<span class="model-metric" title="' + this.escapeHtml(copy.unpricedHint) + '">' +
              this.escapeHtml(copy.unpriced) + '</span>';
          const modelTitle = row.effort ? `${row.baseModel} · ${row.effort}` : row.model;
          const pricingHint = row.priced
            ? pricingSourceLabel(row.pricingSource)
            : copy.unpricedHint;
          return '<details class="model-item"' + (index === 0 ? ' open' : '') + '><summary class="model-header">' +
            '<span class="model-name">' + this.escapeHtml(modelTitle) + '</span>' + headline + '</summary>' +
            '<div class="model-details model-details-stacked">' +
            '<span><span class="model-stat-label">' + this.escapeHtml(copy.processed) + '</span><strong>' + I18n.formatNumber(row.totals.processed) + '</strong></span>' +
            '<span><span class="model-stat-label">' + this.escapeHtml(copy.fresh) + '</span><strong>' + I18n.formatNumber(row.totals.fresh) + '</strong></span>' +
            '<span><span class="model-stat-label">' + this.escapeHtml(copy.cachedInput) + '</span><strong>' + I18n.formatNumber(row.totals.cachedInput) + '</strong></span>' +
            '<span><span class="model-stat-label">' + this.escapeHtml(copy.output) + '</span><strong>' + I18n.formatNumber(row.totals.output) + '</strong></span>' +
            (row.totals.turns > 0
              ? '<span><span class="model-stat-label">' + this.escapeHtml(copy.turns) + '</span><strong>' + I18n.formatNumber(row.totals.turns) + '</strong></span>'
              : '') +
            '</div><div class="model-actions"><span class="model-pricing">' + this.escapeHtml(pricingHint) + '</span>' +
            renderSessionDrilldownButton(this, 'model', row.model, modelTitle) + '</div></details>';
        }).join('') + '</div></div>';

    return summaryGrid + compositionHtml + modelsHtml;
  }

export function renderAntigravityHourlyChart(this: WebviewHost, rows: AntigravityHourlyUsageView[]): string {
    const mapped: CodexHourlyUsageView[] = rows.map((row) => ({
      hour: row.hour,
      label: row.label,
      total: this.antigravityAsCodexTotals(row.totals),
      apiEquivalent: row.apiEquivalent,
      threads: row.totals.turns,
      rootTasks: row.totals.turns,
    }));
    return this.renderCodexHourlyChart(mapped);
  }

export function renderAntigravityHourlyBreakdown(this: WebviewHost,
    rows: AntigravityHourlyUsageView[],
    partial: boolean,
    day?: string,
  ): string {
    const copy = I18n.t.providers.antigravity;
    if (rows.length === 0 && !partial && !day) {
      return '';
    }
    const tabs = '<div class="chart-tabs">' +
      '<button class="chart-tab active" data-metric="cost">' + this.escapeHtml(copy.apiEquivalentCost) + '</button>' +
      '<button class="chart-tab" data-metric="inputTokens">' + this.escapeHtml(copy.processed) + '</button>' +
      '<button class="chart-tab" data-metric="outputTokens">' + this.escapeHtml(copy.fresh) + '</button>' +
      '<button class="chart-tab" data-metric="cacheCreation">' + this.escapeHtml(copy.output) + '</button>' +
      '<button class="chart-tab" data-metric="messages">' + this.escapeHtml(copy.turns) + '</button>' +
      '</div>';
    const chart = rows.length > 0
      ? '<div class="chart-content"' + (day ? '' : ' id="antigravityTodayHourlyChart"') + '>' +
        this.renderAntigravityHourlyChart(rows) + '</div>' +
        (day ? '' : '<p class="chart-selection-detail" id="antigravity-today-hour-selection-detail" ' +
          'data-hour-selection-detail role="status" aria-live="polite" hidden></p>') +
        this.renderCompositionChart(
          rows.map((row) => ({ label: row.label, data: this.antigravityAsCodexTotals(row.totals) })),
          'antigravity',
        )
      : '<div class="no-chart-data">' + this.escapeHtml(copy.noDailyData) + '</div>';
    const table = rows.length > 0
      ? '<div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>' +
        '<th>' + this.escapeHtml(copy.hour) + '</th>' +
        '<th>' + this.escapeHtml(copy.apiEquivalentCost) + '</th>' +
        '<th>' + this.escapeHtml(copy.processed) + '</th>' +
        '<th>' + this.escapeHtml(copy.fresh) + '</th>' +
        '<th>' + this.escapeHtml(copy.cachedInput) + '</th>' +
        '<th>' + this.escapeHtml(copy.output) + '</th>' +
        '<th>' + this.escapeHtml(copy.turns) + '</th></tr></thead><tbody>' +
        rows.map((row) =>
          '<tr data-hour="' + this.escapeHtml(row.hour) + '"><td class="date-cell">' +
          this.escapeHtml(row.label) + '</td>' +
          '<td class="cost-cell" title="' + this.escapeHtml(this.antigravityCostHelp(row.apiEquivalent)) + '">' +
          this.antigravityCostLabel(row.apiEquivalent, row.totals.processed) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(row.totals.processed) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(row.totals.fresh) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(row.totals.cachedInput) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(row.totals.output) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(row.totals.turns) + '</td></tr>',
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
      heading + tabs + chart + table + '</div>';
  }

export function renderAntigravityTodayData(this: WebviewHost): string {
    const view = this.antigravityView;
    const copy = I18n.t.providers.antigravity;
    if (!view) {
      return this.renderAntigravityEmptyState();
    }
    const formatters = createCodexLocalizedFormatters(I18n.getLocale(), I18n.getTimezone());
    const quotaEnabled = this.setting<boolean>('antigravity.quota.enabled', false);
    const limits = view.limits.length > 0
      ? '<div class="usage-summary"><div class="section-header"><h3>' + this.escapeHtml(copy.usageLimits) +
        '</h3></div><p class="model-details">' + this.escapeHtml(copy.localCliNotLive) +
        '</p><div class="summary-grid">' + view.limits.flatMap((limit) =>
          limit.windows.map((win) => {
            const fallbackWindow = win.windowMinutes === 300
              ? copy.fiveHourWindow
              : win.windowMinutes === 10_080 ? copy.weeklyWindow : copy.usageLimits;
            const groupName = limit.limitName ?? '';
            const label = groupName
              ? `${groupName} (${win.label ?? fallbackWindow})`
              : (win.label ?? fallbackWindow);
            const used = Math.round(win.usedPercent * 10) / 10;
            const remaining = Math.round(Math.max(0, 100 - used) * 10) / 10;
            const value = `${I18n.formatNumber(used)}% ${copy.used} · ${I18n.formatNumber(remaining)}% ${copy.remaining}`;
            const reset = win.resetsAt
              ? '<div class="model-details">' + this.escapeHtml(copy.resets) + ': ' +
                this.escapeHtml(formatters.formatDateTime(win.resetsAt)) + ' · ' +
                this.escapeHtml(formatters.formatRelativeTime(win.resetsAt, Date.now())) + '</div>'
              : '';
            const observed = limit.observedAt
              ? '<div class="model-details">' + this.escapeHtml(copy.lastCliCheck) + ': ' +
                this.escapeHtml(formatters.formatDateTime(limit.observedAt)) + '</div>'
              : '';
            return '<div class="summary-item"><div class="label">' + this.escapeHtml(label) +
              '</div><div class="value">' + this.escapeHtml(value) + '</div>' + reset + observed + '</div>';
          }),
        ).join('') + '</div></div>'
      : '<div class="usage-summary"><div class="section-header"><h3>' + this.escapeHtml(copy.usageLimits) +
        '</h3></div><p class="model-details">' + this.escapeHtml(
          quotaEnabled ? copy.localCliNotLive : copy.quotaTrackingOff,
        ) + '</p></div>';
    const flagEntries = Object.entries(view.qualityFlags).filter(([, count]) => count > 0);
    const qualityFlagsHtml = flagEntries.length > 0
      ? '<ul class="model-details">' + flagEntries.map(([flag, count]) => {
          const label = copy.qualityFlagLabels[flag as keyof typeof copy.qualityFlagLabels] ?? copy.qualityFlagUnknown;
          return '<li>' + this.escapeHtml(label) + ' · ' + I18n.formatNumber(count) + '</li>';
        }).join('') + '</ul>'
      : '';
    const coverage = '<details class="model-item"><summary>' + this.escapeHtml(copy.coverage) +
      ' · ' + this.escapeHtml(copy.quality) + '</summary><p class="model-details">' +
      this.escapeHtml(copy.indexedFiles) + ': ' + I18n.formatNumber(view.coverage.indexedFiles) + '/' +
      I18n.formatNumber(view.coverage.totalFiles) + ' · ' + this.escapeHtml(copy.indexedStorage) + ': ' +
      this.escapeHtml(formatters.formatBytes(view.coverage.indexedBytes)) + '/' +
      this.escapeHtml(formatters.formatBytes(view.coverage.totalBytes)) + ' · ' +
      this.escapeHtml(view.coverage.complete ? copy.complete : copy.partial) + '</p>' +
      qualityFlagsHtml + '</details>';
    const hourlyRows = completeDisplayRange(
      clockHourKeys(),
      view.today.hourly,
      (row) => row.hour,
      (hour): AntigravityHourlyUsageView => ({
        hour,
        label: `${hour}:00`,
        totals: { processed: 0, fresh: 0, input: 0, cachedInput: 0, output: 0, turns: 0, checkpoints: 0 },
        apiEquivalent: {
          equivalentUsd: 0,
          freshInputUsd: 0,
          cachedInputUsd: 0,
          outputUsd: 0,
          pricedTokens: 0,
          totalTokens: 0,
          pricingCoverage: 0,
        },
      }),
    ).map(({ value }) => value);
    return this.renderAntigravityScopeSummary(view.today) +
      this.renderAntigravityHourlyBreakdown(hourlyRows, view.today.partial) +
      limits +
      coverage;
  }

export function renderAntigravityDailyTable(this: WebviewHost,
    rows: AntigravityDailyUsageView[],
    hourlyByDay: Record<string, AntigravityHourlyUsageView[]>,
    detailIdPrefix: 'codex-hourly-detail-' | 'codex-alltime-hourly-detail-',
    partial: boolean,
  ): string {
    return rows.map((row) => {
      const hourly = hourlyByDay[row.day];
      const canExpand = hourly !== undefined;
      const day = this.escapeHtml(row.day);
      const detailId = detailIdPrefix + day;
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
          '" style="display: none;"><td colspan="8"><div class="hourly-detail-container" ' +
          'id="' + detailId + '" data-loaded="true">' +
          this.renderAntigravityHourlyBreakdown(hourly, partial, row.day) +
          '</div></td></tr>'
        : '';
      return '<tr class="daily-row" data-date="' + day + '"><td class="date-cell">' +
        this.escapeHtml(detailIdPrefix === 'codex-alltime-hourly-detail-' ? this.formatDate(row.day) : row.day) + '</td>' +
        '<td class="cost-cell" title="' + this.escapeHtml(this.antigravityCostHelp(row.apiEquivalent)) + '">' +
        this.antigravityCostLabel(row.apiEquivalent, row.totals.processed) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(row.totals.processed) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(row.totals.fresh) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(row.totals.cachedInput) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(row.totals.output) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(row.totals.turns) + '</td>' +
        '<td class="detail-cell">' + detailButton + '</td></tr>' + detailRow;
    }).join('');
  }

export function renderAntigravityMonthData(this: WebviewHost, selectedRange = false): string {
    const view = this.antigravityView;
    const copy = I18n.t.providers.antigravity;
    if (!view) {
      return this.renderAntigravityEmptyState();
    }
    const projection = selectedRange ? this.getAntigravityRange('overview') : undefined;
    const rows = projection?.daily ?? view.last30Days.daily;
    const scope = projection?.scope ?? view.last30Days;
    const breakdown = rows.length === 0
      ? '<div class="no-data"><p>' + this.escapeHtml(copy.noDailyData) + '</p></div>'
      : '<div class="daily-breakdown" data-codex-time-series data-codex-last30-daily data-last30-daily><div class="section-header"><h3>' +
        this.escapeHtml(copy.daily) + '</h3>' + renderExportButtons(this, 'daily') + '</div>' +
        '<div class="chart-tabs">' +
        '<button class="chart-tab active" data-metric="cost">' + this.escapeHtml(copy.apiEquivalentCost) + '</button>' +
        '<button class="chart-tab" data-metric="inputTokens">' + this.escapeHtml(copy.processed) + '</button>' +
        '<button class="chart-tab" data-metric="outputTokens">' + this.escapeHtml(copy.fresh) + '</button>' +
        '<button class="chart-tab" data-metric="cacheCreation">' + this.escapeHtml(copy.output) + '</button>' +
        '<button class="chart-tab" data-metric="messages">' + this.escapeHtml(copy.turns) + '</button>' +
        '</div><div class="chart-content" id="dailyChart">' + (selectedRange ? this.renderMainCostChart(rows.map((row) => ({
          date: row.day, data: { total: this.antigravityAsCodexTotals(row.totals), apiEquivalent: row.apiEquivalent, threads: row.totals.turns },
        })), false, 'antigravity') : this.renderDailyChart('antigravity')) + '</div>' +
        this.renderCompositionChart(
          rows.map((row) => ({ label: row.day, data: this.antigravityAsCodexTotals(row.totals) })),
          'antigravity',
        ) +
        '<div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>' +
        '<th>' + this.escapeHtml(copy.date) + '</th><th>' + this.escapeHtml(copy.apiEquivalentCost) + '</th>' +
        '<th>' + this.escapeHtml(copy.processed) + '</th><th>' + this.escapeHtml(copy.fresh) + '</th>' +
        '<th>' + this.escapeHtml(copy.cachedInput) + '</th><th>' + this.escapeHtml(copy.output) + '</th>' +
        '<th>' + this.escapeHtml(copy.turns) + '</th><th></th></tr></thead><tbody>' +
        this.renderAntigravityDailyTable(rows, view.last30Days.hourlyByDay, 'codex-hourly-detail-', scope.partial) +
        '</tbody></table></div></div>';
    return this.renderAntigravityScopeSummary(scope) + breakdown;
  }

export function renderAntigravityMonthDailyDetail(this: WebviewHost,
    month: string,
    rows: AntigravityDailyUsageView[],
    hourlyByDay: Record<string, AntigravityHourlyUsageView[]>,
  ): string {
    const view = this.antigravityView;
    const copy = I18n.t.providers.antigravity;
    if (!view || rows.length === 0) {
      return '<div class="no-data"><p>' + this.escapeHtml(copy.noDailyData) + '</p></div>';
    }
    const chartRows = rows.map((row) => ({
      date: row.day,
      data: {
        total: this.antigravityAsCodexTotals(row.totals),
        apiEquivalent: row.apiEquivalent,
        threads: row.totals.turns,
      },
    }));
    const partial = view.allTime.partial
      ? '<p class="model-details">' + this.escapeHtml(copy.partial) + '</p>'
      : '';
    return '<div class="daily-breakdown" data-codex-time-series data-codex-alltime-daily ' +
      'data-month="' + this.escapeHtml(month) + '"><h4>' +
      this.escapeHtml(this.formatDate(month, true) + ' · ' + I18n.t.popup.dailyBreakdown) + '</h4>' +
      partial + '<div class="chart-tabs">' +
      '<button class="chart-tab active" data-metric="cost">' + this.escapeHtml(copy.apiEquivalentCost) + '</button>' +
      '<button class="chart-tab" data-metric="inputTokens">' + this.escapeHtml(copy.processed) + '</button>' +
      '<button class="chart-tab" data-metric="outputTokens">' + this.escapeHtml(copy.fresh) + '</button>' +
      '<button class="chart-tab" data-metric="cacheCreation">' + this.escapeHtml(copy.output) + '</button>' +
      '<button class="chart-tab" data-metric="messages">' + this.escapeHtml(copy.turns) + '</button>' +
      '</div><div class="chart-content" id="antigravity-daily-chart-' + this.escapeHtml(month) + '">' +
      this.renderMainCostChart(chartRows, false, 'antigravity') + '</div>' +
      this.renderCompositionChart(rows.map((row) => ({
        label: this.getShortDate(row.day),
        data: this.antigravityAsCodexTotals(row.totals),
        key: Object.prototype.hasOwnProperty.call(hourlyByDay, row.day) ? row.day : undefined,
      })), 'antigravity', 'codex-hour') +
      '<div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>' +
      '<th>' + this.escapeHtml(copy.date) + '</th><th>' + this.escapeHtml(copy.apiEquivalentCost) + '</th>' +
      '<th>' + this.escapeHtml(copy.processed) + '</th><th>' + this.escapeHtml(copy.fresh) + '</th>' +
      '<th>' + this.escapeHtml(copy.cachedInput) + '</th><th>' + this.escapeHtml(copy.output) + '</th>' +
      '<th>' + this.escapeHtml(copy.turns) + '</th><th></th></tr></thead><tbody>' +
      this.renderAntigravityDailyTable(rows, hourlyByDay, 'codex-alltime-hourly-detail-', view.allTime.partial) +
      '</tbody></table></div></div>';
  }

export function renderAntigravityAllTimeData(this: WebviewHost): string {
    const view = this.antigravityView;
    const copy = I18n.t.providers.antigravity;
    if (!view) {
      return this.renderAntigravityEmptyState();
    }
    const rows = view.allTime.monthly;
    const breakdown = rows.length === 0
      ? '<div class="no-data"><p>' + this.escapeHtml(copy.noMonthlyData) + '</p></div>'
      : '<div class="daily-breakdown" data-codex-time-series><div class="section-header"><h3>' +
        this.escapeHtml(copy.monthly) + '</h3>' + renderExportButtons(this, 'daily') + '</div>' +
        '<div class="chart-tabs">' +
        '<button class="chart-tab active" data-metric="cost">' + this.escapeHtml(copy.apiEquivalentCost) + '</button>' +
        '<button class="chart-tab" data-metric="inputTokens">' + this.escapeHtml(copy.processed) + '</button>' +
        '<button class="chart-tab" data-metric="outputTokens">' + this.escapeHtml(copy.fresh) + '</button>' +
        '<button class="chart-tab" data-metric="cacheCreation">' + this.escapeHtml(copy.output) + '</button>' +
        '<button class="chart-tab" data-metric="messages">' + this.escapeHtml(copy.turns) + '</button>' +
        '</div><div class="chart-content" id="allTimeChart">' + this.renderAllTimeChart('antigravity') + '</div>' +
        this.renderCompositionChart(
          rows.map((row) => ({ label: row.month, data: this.antigravityAsCodexTotals(row.totals), key: row.month })),
          'antigravity',
        ) +
        '<div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>' +
        '<th>' + this.escapeHtml(copy.date) + '</th><th>' + this.escapeHtml(copy.apiEquivalentCost) + '</th>' +
        '<th>' + this.escapeHtml(copy.processed) + '</th><th>' + this.escapeHtml(copy.fresh) + '</th>' +
        '<th>' + this.escapeHtml(copy.cachedInput) + '</th><th>' + this.escapeHtml(copy.output) + '</th>' +
        '<th>' + this.escapeHtml(copy.turns) + '</th><th></th></tr></thead><tbody>' + rows.map((row) => {
          const month = this.escapeHtml(row.month);
          return '<tr class="daily-row" data-date="' + month + '"><td class="date-cell">' + month + '</td>' +
            '<td class="cost-cell" title="' + this.escapeHtml(this.antigravityCostHelp(row.apiEquivalent)) + '">' +
            this.antigravityCostLabel(row.apiEquivalent, row.totals.processed) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.totals.processed) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.totals.fresh) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.totals.cachedInput) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.totals.output) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.totals.turns) + '</td>' +
            '<td class="detail-cell"><button class="detail-button" data-action="toggleMonthlyDetail" data-action-arg="' + month + '" ' +
            'aria-expanded="false" aria-controls="monthly-detail-' + month + '" title="' +
            this.escapeHtml(I18n.t.popup.dailyBreakdown) + '">' +
            '<svg width="16" height="16" viewBox="0 0 16 16" fill="currentColor" aria-hidden="true" focusable="false">' +
            '<path class="expand-icon" d="M1.646 4.646a.5.5 0 0 1 .708 0L8 10.293l5.646-5.647a.5.5 0 0 1 .708.708l-6 6a.5.5 0 0 1-.708 0l-6-6a.5.5 0 0 1 0-.708z"/>' +
            '</svg></button></td></tr>' +
            '<tr class="monthly-detail-row" data-date="' + month + '" style="display: none;">' +
            '<td colspan="8"><div class="monthly-detail-container" id="monthly-detail-' + month + '">' +
            '<div class="loading-indicator">' + this.escapeHtml(I18n.t.statusBar.loading) + '</div>' +
            '</div></td></tr>';
        }).join('') + '</tbody></table></div></div>';
    const soleProvider = !this.providerAvailability.claude && !this.providerAvailability.codexData;
    const sharingWorkspace = soleProvider &&
      (this.setting<boolean>('enableShareCard', true) || this.sharingWorkspaceRequested)
      ? this.renderSharingWorkspace() : '';
    return this.renderAntigravityScopeSummary(view.allTime) +
      this.renderWeeklyValuePanel('antigravity') +
      breakdown +
      sharingWorkspace;
  }

export function antigravityProjectLabel(name?: string): string {
  const copy = I18n.t.providers.antigravity;
  if (!name) return copy.projectsUnattributedName;
  const suffix = ' (' + copy.projectInferred + ')';
  // Keep the qualifier in both the table and length-limited reports.
  const available = MAX_EXPORT_NAME_LENGTH - suffix.length;
  const label = name.length > available
    ? name.slice(0, available - 1).replace(/[\ud800-\udbff]$/, '') + '…' : name;
  return label + suffix;
}

export function renderAntigravitySessionData(this: WebviewHost): string {
    const view = this.antigravityView;
    const copy = I18n.t.providers.antigravity;
    if (!view) {
      return this.renderAntigravityEmptyState();
    }
    const toolbar = renderEnhancedSessionToolbar(this);
    const sessions = this.getAntigravityRange('sessions')?.sessions ?? [];
    if (sessions.length === 0) {
      return toolbar + '<div class="no-data"><p>' + this.escapeHtml(copy.noSessionData) + '</p></div>';
    }
    const formatters = createCodexLocalizedFormatters(I18n.getLocale(), I18n.getTimezone());
    const roleLabel = (value: AntigravityUsageView['sessions'][number]['role']): string => {
      if (value === 'root') return copy.rootRole;
      if (value === 'subagent') return copy.subagentRole;
      return copy.unknownRole;
    };
    const allSessionModels = [...new Set(sessions.flatMap((session) => session.models))].sort();
    const realSessionModels = allSessionModels.filter((model) => model !== 'checkpoint');
    const models = realSessionModels.length > 0 ? realSessionModels : allSessionModels;
    const filterBar = '<div class="sess-filters">' +
      '<div class="sess-filter" data-group="range">' +
      '<button class="sess-filter-btn active" data-range="all" data-action="sessionRange">' + this.escapeHtml(copy.all) + '</button>' +
      '<button class="sess-filter-btn" data-range="7" data-action="sessionRange">' + this.escapeHtml(copy.last7Days) + '</button>' +
      '<button class="sess-filter-btn" data-range="30" data-action="sessionRange">' + this.escapeHtml(copy.last30Days) + '</button>' +
      '</div>' +
      '<div class="sess-filter" data-group="role">' +
      '<button class="sess-filter-btn active" data-role="all" data-action="sessionRole">' + this.escapeHtml(copy.allRoles) + '</button>' +
      '<button class="sess-filter-btn" data-role="root" data-action="sessionRole">' + this.escapeHtml(copy.rootRole) + '</button>' +
      '<button class="sess-filter-btn" data-role="subagent" data-action="sessionRole">' + this.escapeHtml(copy.subagentRole) + '</button>' +
      '</div>' +
      (models.length > 0
        ? '<select class="sess-model-select" title="' + this.escapeHtml(copy.models) +
          '" aria-label="' + this.escapeHtml(copy.models) + '" data-change="sessionModel">' +
          '<option value="all">' + this.escapeHtml(copy.all + ' ' + copy.models) + '</option>' +
          models.map((model) => '<option value="' + this.escapeHtml(model.toLowerCase()) + '">' + this.escapeHtml(model) + '</option>').join('') +
          '</select>'
        : '') +
      '</div>';
    const rows = sessions.map((session) => {
      const roleText = roleLabel(session.role);
      const project = antigravityProjectLabel(session.projectName);
      const realModels = session.models.filter((m) => m !== 'checkpoint');
      const shownModels = realModels.length > 0 ? realModels : session.models;
      const model = shownModels.join(', ') || '—';
      const detailId = 'session-detail-' + session.shortId + '-' + session.sessionKey.slice(0, 8);
      const detail = (label: string, value: string): string =>
        '<span data-session-detail-item><span class="model-stat-label">' + this.escapeHtml(label) +
        '</span><strong title="' + this.escapeHtml(value) + '">' + this.escapeHtml(value) + '</strong></span>';
      const activeDay = session.lastTimestamp > 0
        ? this.configuredDateTimeParts(new Date(session.lastTimestamp)).dayKey
        : '';
      const metadata = sessionRowMetadata(this, {
        dateKeys: session.dayMembership?.length ? session.dayMembership : [activeDay],
        modelLabels: sessionDrilldownLabels('model', shownModels.map((modelName) => [modelName, modelName])),
        projectLabels: sessionDrilldownLabels('project', [[session.projectKey ?? 'unattributed', project]]),
        branchLabels: {},
        searchText: [session.shortId, project, ...shownModels].join(' '),
        hasSubagents: session.subagentCalls > 0 || session.role === 'subagent',
        cost: session.apiEquivalent.pricedTokens > 0 ? session.apiEquivalent.equivalentUsd : null,
        tokens: session.totals.processed,
        cacheMisses: Math.max(0, session.totals.input - session.totals.cachedInput),
        observedAt: session.lastTimestamp,
      });
      const mainRow = '<tr class="sort-row" data-session-row' + metadata + ' data-sort-time="' + session.lastTimestamp + '" ' +
        'data-day-key="' + this.escapeHtml(activeDay) + '" ' +
        'data-sort-session="' + this.escapeHtml(session.shortId.toLowerCase()) + '" ' +
        'data-sort-role="' + this.escapeHtml(session.role) + '" ' +
        'data-sort-cost="' + session.apiEquivalent.equivalentUsd + '" ' +
        'data-sort-processed="' + session.totals.processed + '" ' +
        'data-sort-fresh="' + session.totals.fresh + '" ' +
        'data-sort-output="' + session.totals.output + '" ' +
        'data-sort-duration="' + session.durationMs + '" ' +
        'data-models="' + this.escapeHtml(shownModels.join('|').toLowerCase()) + '">' +
        '<td class="date-cell">' + this.escapeHtml(session.lastTimestamp > 0 ? formatters.formatDateTime(session.lastTimestamp) : '—') + '</td>' +
        '<td class="name-cell"><div class="model-header">' +
        '<button class="session-action" data-session-detail-toggle type="button" aria-expanded="false" aria-controls="' +
        this.escapeHtml(detailId) + '" title="' + this.escapeHtml(copy.expand) +
        '" data-action="toggleSessionDetails">▶</button><div class="model-details">' +
        '<div class="model-name">' + renderSessionDrawerTrigger(this, {
          provider: 'antigravity', session, title: session.shortId,
        }) + '</div>' +
        '<div class="model-details">' + this.escapeHtml(session.projectName ? roleText + ' · ' + project : roleText) + '</div></div></div></td>' +
        '<td>' + this.escapeHtml(model) + '</td>' +
        '<td class="cost-cell" title="' + this.escapeHtml(this.antigravityCostHelp(session.apiEquivalent)) + '">' +
        this.antigravityCostLabel(session.apiEquivalent, session.totals.processed) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(session.totals.processed) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(session.totals.output) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(session.totals.turns) + '</td>' +
        '<td class="number-cell">' + this.escapeHtml(formatters.formatDuration(session.durationMs)) + '</td></tr>';
      const flagsText = session.qualityFlags.length > 0 ? session.qualityFlags.join(', ') : '—';
      const detailRow = '<tr data-sort-child data-session-detail id="' + this.escapeHtml(detailId) +
        '" data-expanded="false" style="display:none"><td colspan="8"><div class="model-details model-details-stacked">' +
        detail(copy.role, roleText) +
        detail(copy.fresh, I18n.formatNumber(session.totals.fresh)) +
        detail(copy.cachedInput, I18n.formatNumber(session.totals.cachedInput)) +
        detail(copy.cacheHitRate, this.formatPercent(session.cacheHitRate)) +
        detail(copy.checkpoints, I18n.formatNumber(session.totals.checkpoints)) +
        detail(copy.subagentCalls, I18n.formatNumber(session.subagentCalls)) +
        detail(copy.quality, flagsText) +
        '</div></td></tr>';
      return mainRow + detailRow;
    }).join('');
    const th = (key: string, label: string): string =>
      '<th class="sortable" data-sortkey="' + key + '">' + this.escapeHtml(label) + '</th>';
    return '<div class="daily-breakdown"><div class="section-header"><h3>' + this.escapeHtml(copy.sessions) + '</h3>' +
      renderExportButtons(this, 'sessions') + '</div>' +
      '<p class="table-hint">' + this.escapeHtml(I18n.t.popup.sortHint) + '</p>' + toolbar + filterBar +
      '<div class="session-list" id="sessionList"' +
      (view.projects.some(row => row.attributed) ? '' : ' data-unattributed-only') +
      '><div class="daily-table-container" tabindex="0">' +
      '<table class="daily-table sortable-table"><thead><tr>' +
      th('time', copy.date) + th('session', copy.sessionTitle) +
      '<th>' + this.escapeHtml(copy.model) + '</th>' +
      th('cost', copy.apiEquivalentCost) + th('processed', copy.processed) +
      th('output', copy.output) + '<th>' + this.escapeHtml(copy.turns) + '</th>' +
      th('duration', copy.duration) + '</tr></thead><tbody>' + rows + '</tbody></table></div></div></div>';
  }

export function renderAntigravityProjectData(this: WebviewHost): string {
    const view = this.antigravityView;
    const copy = I18n.t.providers.antigravity;
    if (!view) {
      return this.renderAntigravityEmptyState();
    }
    const range = this.getAntigravityRange('workspaces');
    const projects = range?.projects ?? [];
    if (projects.length === 0) {
      return '<div class="no-data"><p>' + this.escapeHtml(copy.noRecentData) + '</p></div>';
    }
    const rows = projects.map((project) => {
      const projectLabel = antigravityProjectLabel(project.attributed ? project.name : undefined);
      return '<tr class="sort-row"><td class="project-cell"><div class="project-name"><span class="project-name-text">' +
        this.escapeHtml(projectLabel) + '</span>' +
        renderSessionDrilldownButton(this, 'project', project.projectKey ?? 'unattributed', projectLabel) +
        '</div></td>' +
        '<td class="cost-cell" title="' + this.escapeHtml(this.antigravityCostHelp(project.apiEquivalent)) + '">' +
        this.antigravityCostLabel(project.apiEquivalent, project.totals.processed) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(project.sessions) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(project.totals.processed) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(project.totals.fresh) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(project.totals.cachedInput) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(project.totals.output) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(project.turns) + '</td></tr>';
    }).join('');
    const scope = range?.scope;
    const roleSummary = scope
      ? '<span class="table-hint">' + this.escapeHtml(
          `${copy.rootSessions}: ${I18n.formatNumber(scope.rootSessions)} · ${copy.subagents}: ${I18n.formatNumber(scope.subagentSessions)}`,
        ) + '</span>'
      : '';
    const rawModels = scope?.models ?? [];
    const realModels = rawModels.filter((row) => row.model !== 'checkpoint');
    const visibleModels = realModels.length > 0 ? realModels : rawModels;
    const modelBreakdownHtml = visibleModels.length > 0
      ? '<div class="daily-breakdown"><div class="section-header"><h3>' + this.escapeHtml(copy.models) + '</h3>' + roleSummary + '</div>' +
        '<div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>' +
        '<th>' + this.escapeHtml(copy.model) + '</th>' +
        '<th>' + this.escapeHtml(copy.apiEquivalentCost) + '</th>' +
        '<th>' + this.escapeHtml(copy.processed) + '</th>' +
        '<th>' + this.escapeHtml(copy.fresh) + '</th>' +
        '<th>' + this.escapeHtml(copy.cachedInput) + '</th>' +
        '<th>' + this.escapeHtml(copy.output) + '</th>' +
        '<th>' + this.escapeHtml(copy.cacheHitRate) + '</th>' +
        '</tr></thead><tbody>' + visibleModels.map((row) => {
          const modelTitle = row.effort ? `${row.baseModel} · ${row.effort}` : row.model;
          const hitRate = row.totals.input > 0 ? row.totals.cachedInput / row.totals.input : 0;
          return '<tr class="sort-row"><td class="project-cell"><div class="project-name"><span class="project-name-text">' +
            this.escapeHtml(modelTitle) + '</span>' +
            renderSessionDrilldownButton(this, 'model', row.model, modelTitle) + '</div></td>' +
            '<td class="cost-cell" title="' + this.escapeHtml(this.antigravityCostHelp(row.apiEquivalent)) + '">' +
            this.antigravityCostLabel(row.apiEquivalent, row.totals.processed) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.totals.processed) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.totals.fresh) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.totals.cachedInput) + '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(row.totals.output) + '</td>' +
            '<td class="number-cell">' + this.escapeHtml(this.formatPercent(hitRate)) + '</td></tr>';
        }).join('') + '</tbody></table></div></div>'
      : '';
    return '<div class="daily-breakdown"><div class="section-header"><h3>' + this.escapeHtml(copy.projects) + '</h3>' +
      renderExportButtons(this, 'projects') + '</div>' +
      '<p class="table-hint">' + this.escapeHtml(copy.projectsUnattributedHint) + '</p>' +
      '<div class="daily-table-container" tabindex="0"><table class="daily-table"><thead><tr>' +
      '<th>' + this.escapeHtml(copy.projects) + '</th>' +
      '<th>' + this.escapeHtml(copy.apiEquivalentCost) + '</th>' +
      '<th>' + this.escapeHtml(copy.sessionsCount) + '</th>' +
      '<th>' + this.escapeHtml(copy.processed) + '</th>' +
      '<th>' + this.escapeHtml(copy.fresh) + '</th>' +
      '<th>' + this.escapeHtml(copy.cachedInput) + '</th>' +
      '<th>' + this.escapeHtml(copy.output) + '</th>' +
      '<th>' + this.escapeHtml(copy.turns) + '</th></tr></thead><tbody>' +
      rows + '</tbody></table></div></div>' + modelBreakdownHtml;
  }
