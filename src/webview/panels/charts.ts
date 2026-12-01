import { I18n, HEATMAP_ARTIFACT_TRANSLATIONS, achievementCopyFor, achievementAppearanceCopyFor, achievementEffortCopyFor, weeklyQuotaPaceCopy, achievementRecordStatusCopyFor, achievementEvidenceHintCopyFor } from '../../i18n';
import {
  SETTINGS,
  SettingsStore,
  SettingProvider,
  SettingView,
  settingAppliesToProvider,
} from '../../settings';
import { formatUsageDate, shortUsageDate } from '../../usageDateLabels';
import {
  buildWeeklyValueTimeline,
  claudeWeeklyEquivalentUsage,
  EquivalentCostBreakdown,
  equivalentUsageFromProviderTokens,
  summarizeEquivalentUsage,
  WeeklyQuotaObservation,
  WeeklyValuePoint,
} from '../../weeklyValue';
import {
  CodexDailyUsageView,
  CodexMetricTotals,
  CodexHourlyUsageView,
  CodexProjectUsageView,
  CodexThreadUsageView,
  CodexUsageScopeView,
  CodexUsageView,
  tokenComposition,
} from '../../providers/codex/codexUsage';
import {
  AttributionScope,
  BranchUsage,
  ClaudeSessionCostState,
  CostlyMessage,
  ClaudeApiUsageResponse,
  ContentAnalysis,
  ProjectGroup,
  ProjectUsage,
  SessionData,
  SessionUsage,
  UsageAttribution,
  UsageData,
  WorkflowUsage,
} from '../../types';
import type { WebviewHost } from '../types';

export function renderCompositionChart(this: WebviewHost, 
    items: { label: string; data: UsageData | CodexMetricTotals; key?: string }[],
    provider: SettingProvider = 'claude',
    drilldown: 'month' | 'codex-hour' | 'none' = items.some((item) => item.key)
      ? 'month'
      : 'none',
  ): string {
    if (!items || items.length === 0) {
      return '';
    }

    const t = I18n.t.popup;
    const codexCopy = I18n.t.providers.codex;
    const antigravityCopy = I18n.t.providers.antigravity;
    const maxHeight = 120;
    const values = items.map((item) => {
      if (provider === 'codex' || provider === 'antigravity') {
        const composition = tokenComposition(item.data as CodexMetricTotals);
        return {
          input: composition.freshInput,
          cacheRead: composition.cachedInput,
          cacheCreation: 0,
          output: composition.output,
        };
      }
      const data = item.data as UsageData;
      return {
        input: data.totalInputTokens,
        cacheRead: data.totalCacheReadTokens,
        cacheCreation: data.totalCacheCreationTokens,
        output: data.totalOutputTokens,
      };
    });
    const totals = values.map((value) => value.input + value.cacheRead + value.cacheCreation + value.output);
    const maxTotal = Math.max(...totals, 1);

    let bars = '';
    items.forEach((it, idx) => {
      const d = values[idx];
      const total = totals[idx];
      const barHeight = (total / maxTotal) * maxHeight;
      const seg = (value: number, cls: string, label: string): string => {
        const h = total > 0 ? (value / total) * barHeight : 0;
        return (
          '<div class="stack-seg ' +
          cls +
          '" style="height: ' +
          h +
          'px;" title="' +
          this.escapeHtml(label) +
          ': ' +
          I18n.formatNumber(value) +
          '"></div>'
        );
      };
      // In the all-time view each bar is a month (it.key = its date); make it
      // click-to-expand that month's per-day composition (reuses the table's
      // month-detail round-trip).
      const controls = drilldown === 'codex-hour'
        ? 'codex-alltime-hourly-detail-'
        : 'monthly-detail-';
      const actionAttr = drilldown === 'codex-hour'
        ? 'data-action="toggleCodexHourlyDetail" data-action-arg="' + this.escapeHtml(it.key ?? '') + '"'
        : 'data-action="toggleMonthlyDetail" data-action-arg="' + this.escapeHtml(it.key ?? '') + '"';
      const colOpen = drilldown !== 'none' && it.key
        ? '<div class="hc-col hc-col-clickable" data-date="' + this.escapeHtml(it.key) +
          '" role="button" tabindex="0" aria-expanded="false" aria-controls="' + controls +
          this.escapeHtml(it.key) + '" ' + actionAttr + ' title="' +
          this.escapeHtml(it.label) + ' — ' + I18n.formatNumber(total) + '">'
        : '<div class="hc-col">';
      bars +=
        colOpen +
        '<div class="stack-bar" title="' +
        this.escapeHtml(it.label) +
        ': ' +
        I18n.formatNumber(total) +
        '">' +
        seg(d.input, 'seg-input', provider === 'codex' ? codexCopy.freshInput : provider === 'antigravity' ? antigravityCopy.freshInput : t.inputTokens) +
        seg(d.cacheRead, 'seg-cache-read', provider === 'codex' ? codexCopy.cachedInput : provider === 'antigravity' ? antigravityCopy.cachedInput : t.cacheRead) +
        (provider === 'claude' ? seg(d.cacheCreation, 'seg-cache-creation', t.cacheCreation) : '') +
        seg(d.output, 'seg-output', provider === 'codex' ? codexCopy.output : provider === 'antigravity' ? antigravityCopy.output : t.outputTokens) +
        '</div>' +
        '</div>';
    });

    const xlabels = items.map((it) => '<div class="hc-xlabel">' + this.escapeHtml(it.label) + '</div>').join('');

    const dot = (cls: string, label: string): string =>
      '<span class="legend-item"><span class="legend-dot ' + cls + '"></span>' + label + '</span>';

    return (
      '<div class="composition-chart">' +
      '<h4>' +
      (provider === 'codex' ? codexCopy.tokenComposition : provider === 'antigravity' ? antigravityCopy.tokenComposition : t.tokenComposition) +
      '</h4>' +
      '<div class="stack-legend">' +
      dot('seg-input', provider === 'codex' ? codexCopy.freshInput : provider === 'antigravity' ? antigravityCopy.freshInput : t.inputTokens) +
      dot('seg-cache-read', provider === 'codex' ? codexCopy.cachedInput : provider === 'antigravity' ? antigravityCopy.cachedInput : t.cacheRead) +
      (provider === 'claude' ? dot('seg-cache-creation', t.cacheCreation) : '') +
      dot('seg-output', provider === 'codex' ? codexCopy.output : provider === 'antigravity' ? antigravityCopy.output : t.outputTokens) +
      '</div>' +
      '<div class="hc-wrap">' +
      '<div class="hc-yaxis">' +
      '<span class="hc-yval">' + I18n.formatNumber(maxTotal) + '</span>' +
      '<span class="hc-yval">' + I18n.formatNumber(Math.round(maxTotal / 2)) + '</span>' +
      '<span class="hc-yval">0</span>' +
      '</div>' +
      '<div class="hc-main"><div class="hc-scroll" tabindex="0">' +
      '<div class="hc-plot">' +
      '<div class="hc-grid hc-grid-top"></div>' +
      '<div class="hc-grid hc-grid-mid"></div>' +
      '<div class="hc-bars">' +
      bars +
      '</div>' +
      '</div>' +
      '<div class="hc-xlabels">' +
      xlabels +
      '</div>' +
      '</div></div>' +
      '</div>' +
      '</div>'
    );
  }

export function renderDailyChart(this: WebviewHost, 
    provider: SettingProvider = 'claude',
    claudeRows: { date: string; data: UsageData }[] = this.dailyDataForRolling30Days,
    claudeInteractiveDays?: ReadonlySet<string>,
  ): string {
    if (provider === 'codex') {
      const rows = this.codexView?.last30DaysDaily ?? [];
      return this.renderMainCostChart(
        rows.map((row) => ({
          date: row.day,
          data: { total: row.total, apiEquivalent: row.apiEquivalent, threads: row.threads },
        })),
        false,
        provider,
      );
    }
    if (provider === 'antigravity') {
      const rows = this.antigravityView?.last30Days.daily ?? [];
      return this.renderMainCostChart(
        rows.map((row) => ({
          date: row.day,
          data: {
            total: this.antigravityAsCodexTotals(row.totals),
            apiEquivalent: row.apiEquivalent,
            threads: row.totals.turns,
          },
        })),
        false,
        provider,
      );
    }
    const sortedData = [...claudeRows].sort((a, b) => a.date.localeCompare(b.date));
    return this.renderMainCostChart(sortedData, false, provider, claudeInteractiveDays);
  }

export function renderAllTimeChart(this: WebviewHost, provider: SettingProvider = 'claude'): string {
    if (provider === 'codex') {
      const rows = this.codexView?.monthly ?? [];
      return this.renderMainCostChart(
        rows.map((row) => ({
          date: row.period,
          data: { total: row.total, apiEquivalent: row.apiEquivalent, threads: row.threads },
        })),
        true,
        provider,
      );
    }
    if (provider === 'antigravity') {
      const rows = this.antigravityView?.allTime.monthly ?? [];
      return this.renderMainCostChart(
        rows.map((row) => ({
          date: row.month,
          data: {
            total: this.antigravityAsCodexTotals(row.totals),
            apiEquivalent: row.apiEquivalent,
            threads: row.totals.turns,
          },
        })),
        true,
        provider,
      );
    }
    const sortedData = [...this.dailyDataForAllTime].sort((a, b) => a.date.localeCompare(b.date));
    return this.renderMainCostChart(sortedData, true, provider);
  }

export function costStackHtml(this: WebviewHost, data: UsageData, barHeight: number): string {
    const t = I18n.t.popup;
    const cb = data.costBreakdown;
    const total = cb.input + cb.output + cb.cacheWrite + cb.cacheRead;
    const seg = (value: number, cls: string, label: string): string => {
      const h = total > 0 ? (value / total) * barHeight : 0;
      return (
        '<div class="stack-seg ' + cls + '" style="height: ' + h + 'px;" title="' +
        this.escapeHtml(label) + ': ' + I18n.formatCurrency(value) + '"></div>'
      );
    };
    return (
      seg(cb.input, 'seg-input', t.inputTokens) +
      seg(cb.cacheRead, 'seg-cache-read', t.cacheRead) +
      seg(cb.cacheWrite, 'seg-cache-creation', t.cacheCreation) +
      seg(cb.output, 'seg-output', t.outputTokens)
    );
  }

export function codexCostStackHtml(this: WebviewHost, cost: EquivalentCostBreakdown, barHeight: number): string {
    const copy = I18n.t.providers.codex;
    const total = cost.freshInputUsd + cost.cachedInputUsd + cost.outputUsd;
    const seg = (value: number, cls: string, label: string): string => {
      const height = total > 0 ? (value / total) * barHeight : 0;
      return '<div class="stack-seg ' + cls + '" style="height: ' + height + 'px;" title="' +
        this.escapeHtml(label) + ': ' + I18n.formatCurrency(value) + '"></div>';
    };
    return seg(cost.freshInputUsd, 'seg-input', copy.freshInput) +
      seg(cost.cachedInputUsd, 'seg-cache-read', copy.cachedInput) +
      seg(cost.outputUsd, 'seg-output', copy.output);
  }

export function codexCostHelp(this: WebviewHost, cost: EquivalentCostBreakdown): string {
    const coverage = new Intl.NumberFormat(I18n.getLocale(), {
      style: 'percent',
      maximumFractionDigits: 0,
    }).format(cost.pricingCoverage);
    return I18n.t.providers.codex.apiEquivalentCostHelp.replace('{coverage}', coverage);
  }

export function codexCostLabel(this: WebviewHost, cost: EquivalentCostBreakdown, processedTokens: number): string {
    return cost.pricedTokens > 0 || processedTokens === 0
      ? I18n.formatCurrency(cost.equivalentUsd)
      : '—';
  }

export function renderMainCostChart(this: WebviewHost, 
    sortedData: Array<{
      date: string;
      data: UsageData | {
        total: CodexMetricTotals;
        apiEquivalent: EquivalentCostBreakdown;
        threads: number;
      };
    }>,
    monthly = false,
    provider: SettingProvider = 'claude',
    claudeInteractiveDays?: ReadonlySet<string>,
  ): string {
    if (sortedData.length === 0) {
      const message = provider === 'codex'
        ? I18n.t.providers.codex.noDailyData
        : provider === 'antigravity'
          ? I18n.t.providers.antigravity.noDailyData
          : I18n.t.statusBar.noData;
      return '<div class="no-chart-data" role="status">' + this.escapeHtml(message) + '</div>';
    }
    if (provider === 'codex' || provider === 'antigravity') {
      const rows = sortedData as Array<{
        date: string;
        data: {
          total: CodexMetricTotals;
          apiEquivalent: EquivalentCostBreakdown;
          threads: number;
        };
      }>;
      const maxCost = Math.max(...rows.map((row) => row.data.apiEquivalent.equivalentUsd), 0);
      const hasUsage = rows.some((row) => row.data.total.processed > 0);
      const hasPricedCost = rows.some((row) => row.data.apiEquivalent.pricedTokens > 0);
      const costAxisLabel = (value: number): string =>
        hasPricedCost || !hasUsage ? I18n.formatCurrency(value) : '—';
      const maxHeight = 120;
      const hourlyMap = provider === 'codex'
        ? this.codexView?.last30DaysHourlyByDay
        : this.antigravityView?.last30Days.hourlyByDay;
      const bars = rows.map(({ date, data }) => {
        const cost = data.apiEquivalent;
        const height = maxCost > 0 ? (cost.equivalentUsd / maxCost) * maxHeight : 2;
        const costLabel = provider === 'codex'
          ? this.codexCostLabel(cost, data.total.processed)
          : this.antigravityCostLabel(cost, data.total.processed);
        const costHelp = provider === 'codex'
          ? this.codexCostHelp(cost)
          : this.antigravityCostHelp(cost);
        const hasHourlyDetail = !monthly && Object.prototype.hasOwnProperty.call(
          hourlyMap ?? {},
          date,
        );
        const clickable = monthly || hasHourlyDetail;
        return '<div class="hc-col" data-date="' + this.escapeHtml(date) + '">' +
          '<div class="hc-barval">' + costLabel + '</div>' +
          '<div class="chart-bar cost-bar cost-stacked' + (clickable ? ' clickable' : '') +
          '" style="height:' + height + 'px" ' +
          'data-cost="' + cost.equivalentUsd + '" data-priced-tokens="' + cost.pricedTokens + '" ' +
          'data-has-usage="' + (data.total.processed > 0 ? 'true' : 'false') + '" ' +
          'data-input="' + data.total.processed + '" data-output="' + data.total.fresh + '" ' +
          'data-cache-creation="' + data.total.output + '" data-cache-read="' + data.total.reasoning + '" ' +
          'data-messages="' + data.threads + '" ' +
          'data-cost-input="' + cost.freshInputUsd + '" data-cost-output="' + cost.outputUsd + '" ' +
          'data-cost-cachewrite="0" data-cost-cacheread="' + cost.cachedInputUsd + '" ' +
          'data-cost-help="' + this.escapeHtml(costHelp) + '" ' +
          'title="' + this.escapeHtml(date + ': ' + costLabel + ' · ' + costHelp) + '">' +
          this.codexCostStackHtml(cost, height) + '</div></div>';
      }).join('');
      const xlabels = rows.map(({ date }) =>
        '<div class="hc-xlabel">' + this.escapeHtml(monthly ? this.getShortDate(date, true) : this.getShortDate(date)) + '</div>',
      ).join('');
      return '<div class="hc-wrap"><div class="hc-yaxis">' +
        '<span class="hc-yval">' + costAxisLabel(maxCost) + '</span>' +
        '<span class="hc-yval">' + costAxisLabel(maxCost / 2) + '</span>' +
        '<span class="hc-yval">' + costAxisLabel(0) + '</span></div><div class="hc-main"><div class="hc-scroll" tabindex="0">' +
        '<div class="hc-plot"><div class="hc-grid hc-grid-top"></div><div class="hc-grid hc-grid-mid"></div>' +
        '<div class="hc-bars">' + bars + '</div></div><div class="hc-xlabels">' + xlabels +
        '</div></div></div></div>';
    }
    const claudeRows = sortedData as { date: string; data: UsageData }[];
    const maxCost = Math.max(...claudeRows.map((d) => d.data.totalCost), 0);
    const maxHeight = 120;

    const costStack = (data: UsageData, barHeight: number): string => this.costStackHtml(data, barHeight);

    const bars = claudeRows
      .map(({ date, data }) => {
        const barHeight = maxCost > 0 ? (data.totalCost / maxCost) * maxHeight : 0;
        const cb = data.costBreakdown;
        const clickable = monthly || claudeInteractiveDays === undefined || claudeInteractiveDays.has(date);
        return (
          '<div class="hc-col" data-date="' + date + '">' +
          '<div class="hc-barval">' + I18n.formatCurrency(data.totalCost) + '</div>' +
          '<div class="chart-bar cost-bar cost-stacked' + (clickable ? ' clickable' : '') +
          '" style="height: ' + barHeight + 'px;" ' +
          'data-cost="' + data.totalCost + '" ' +
          'data-input="' + data.totalInputTokens + '" ' +
          'data-output="' + data.totalOutputTokens + '" ' +
          'data-cache-creation="' + data.totalCacheCreationTokens + '" ' +
          'data-cache-read="' + data.totalCacheReadTokens + '" ' +
          'data-messages="' + data.messageCount + '" ' +
          'data-cost-input="' + cb.input + '" ' +
          'data-cost-output="' + cb.output + '" ' +
          'data-cost-cachewrite="' + cb.cacheWrite + '" ' +
          'data-cost-cacheread="' + cb.cacheRead + '" ' +
          'title="' + this.escapeHtml(this.formatDate(date, monthly)) + ': ' + I18n.formatCurrency(data.totalCost) + '">' +
          costStack(data, barHeight) +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    const xlabels = claudeRows
      .map(({ date }) => '<div class="hc-xlabel">' + this.getShortDate(date, monthly) + '</div>')
      .join('');

    return (
      '<div class="hc-wrap">' +
      '<div class="hc-yaxis">' +
      '<span class="hc-yval">' + I18n.formatCurrency(maxCost) + '</span>' +
      '<span class="hc-yval">' + I18n.formatCurrency(maxCost / 2) + '</span>' +
      '<span class="hc-yval">' + I18n.formatCurrency(0) + '</span>' +
      '</div>' +
      '<div class="hc-main"><div class="hc-scroll" tabindex="0">' +
      '<div class="hc-plot">' +
      '<div class="hc-grid hc-grid-top"></div>' +
      '<div class="hc-grid hc-grid-mid"></div>' +
      '<div class="hc-bars">' + bars + '</div>' +
      '</div>' +
      '<div class="hc-xlabels">' + xlabels + '</div>' +
      '</div></div>' +
      '</div>'
    );
  }

export function renderCodexHourlyChart(this: WebviewHost, rows: CodexHourlyUsageView[]): string {
    if (rows.length === 0) {
      return '<div class="no-chart-data" role="status">' +
        this.escapeHtml(I18n.t.providers.codex.noDailyData) + '</div>';
    }
    const maxCost = Math.max(...rows.map((row) => row.apiEquivalent.equivalentUsd), 0);
    const hasUsage = rows.some((row) => row.total.processed > 0);
    const hasPricedCost = rows.some((row) => row.apiEquivalent.pricedTokens > 0);
    const costAxisLabel = (value: number): string =>
      hasPricedCost || !hasUsage ? I18n.formatCurrency(value) : '—';
    const maxHeight = 120;
    const bars = rows.map((row) => {
      const cost = row.apiEquivalent;
      const height = maxCost > 0 ? (cost.equivalentUsd / maxCost) * maxHeight : 2;
      const costLabel = this.codexCostLabel(cost, row.total.processed);
      const visibleCostLabel = cost.equivalentUsd === 0 && row.total.processed === 0
        ? ''
        : costLabel;
      return '<div class="hc-col" data-hour="' + this.escapeHtml(row.hour) + '">' +
        '<div class="hc-barval">' + visibleCostLabel + '</div>' +
        '<div class="chart-bar cost-bar cost-stacked" style="height:' + height + 'px" ' +
        'data-cost="' + cost.equivalentUsd + '" data-priced-tokens="' + cost.pricedTokens + '" ' +
        'data-has-usage="' + (row.total.processed > 0 ? 'true' : 'false') + '" ' +
        'data-input="' + row.total.processed + '" data-output="' + row.total.fresh + '" ' +
        'data-cache-creation="' + row.total.output + '" data-cache-read="' + row.total.reasoning + '" ' +
        'data-messages="' + row.threads + '" ' +
        'data-cost-input="' + cost.freshInputUsd + '" data-cost-output="' + cost.outputUsd + '" ' +
        'data-cost-cachewrite="0" data-cost-cacheread="' + cost.cachedInputUsd + '" ' +
        'data-cost-help="' + this.escapeHtml(this.codexCostHelp(cost)) + '" ' +
        'title="' + this.escapeHtml(costLabel + ' · ' + this.codexCostHelp(cost)) + '">' +
        this.codexCostStackHtml(cost, height) + '</div></div>';
    }).join('');
    const labels = rows.map((row) =>
      '<div class="hc-xlabel">' + this.escapeHtml(row.label) + '</div>'
    ).join('');
    return '<div class="hc-wrap"><div class="hc-yaxis">' +
      '<span class="hc-yval">' + costAxisLabel(maxCost) + '</span>' +
      '<span class="hc-yval">' + costAxisLabel(maxCost / 2) + '</span>' +
      '<span class="hc-yval">' + costAxisLabel(0) + '</span></div>' +
      '<div class="hc-main"><div class="hc-scroll" tabindex="0">' +
      '<div class="hc-plot"><div class="hc-grid hc-grid-top"></div>' +
      '<div class="hc-grid hc-grid-mid"></div><div class="hc-bars">' + bars + '</div></div>' +
      '<div class="hc-xlabels">' + labels + '</div></div></div></div>';
  }

export function renderHourlyChart(this: WebviewHost, 
    hourlyRows: { hour: string; data: UsageData }[] = this.hourlyDataForToday,
  ): string {
    if (hourlyRows.length === 0) {
      return '<div class="no-chart-data" role="status">' +
        this.escapeHtml(I18n.t.statusBar.noData) + '</div>';
    }

    const sortedData = [...hourlyRows].sort((a, b) => a.hour.localeCompare(b.hour));
    const maxCost = Math.max(...sortedData.map((d) => d.data.totalCost), 0);
    const maxHeight = 120; // Plot height in pixels — kept in sync with updateMainChart.

    const bars = sortedData
      .map(({ hour, data }) => {
        const height = maxCost > 0 ? (data.totalCost / maxCost) * maxHeight : 0;
        const cb = data.costBreakdown;
        return (
          '<div class="hc-col" data-hour="' + hour + '">' +
          '<div class="hc-barval">' +
          (data.totalCost === 0 ? '' : I18n.formatCurrency(data.totalCost)) +
          '</div>' +
          '<div class="chart-bar cost-bar cost-stacked" style="height: ' + height + 'px;" ' +
          'data-cost="' + data.totalCost + '" ' +
          'data-input="' + data.totalInputTokens + '" ' +
          'data-output="' + data.totalOutputTokens + '" ' +
          'data-cache-creation="' + data.totalCacheCreationTokens + '" ' +
          'data-cache-read="' + data.totalCacheReadTokens + '" ' +
          'data-messages="' + data.messageCount + '" ' +
          'data-cost-input="' + cb.input + '" ' +
          'data-cost-output="' + cb.output + '" ' +
          'data-cost-cachewrite="' + cb.cacheWrite + '" ' +
          'data-cost-cacheread="' + cb.cacheRead + '" ' +
          'title="' + I18n.formatCurrency(data.totalCost) + '">' +
          this.costStackHtml(data, height) +
          '</div>' +
          '</div>'
        );
      })
      .join('');

    const xlabels = sortedData.map(({ hour }) => '<div class="hc-xlabel">' + hour + '</div>').join('');

    return (
      '<div class="hc-wrap">' +
      '<div class="hc-yaxis">' +
      '<span class="hc-yval">' + I18n.formatCurrency(maxCost) + '</span>' +
      '<span class="hc-yval">' + I18n.formatCurrency(maxCost / 2) + '</span>' +
      '<span class="hc-yval">' + I18n.formatCurrency(0) + '</span>' +
      '</div>' +
      '<div class="hc-main">' +
      '<div class="hc-scroll" tabindex="0">' +
      '<div class="hc-plot" id="hourlyChart">' +
      '<div class="hc-grid hc-grid-top"></div>' +
      '<div class="hc-grid hc-grid-mid"></div>' +
      '<div class="hc-bars">' + bars + '</div>' +
      '</div>' +
      '<div class="hc-xlabels">' + xlabels + '</div>' +
      '</div>' +
      '</div>' +
      '</div>'
    );
  }

export function getShortDate(this: WebviewHost, dateString: string, monthly = false): string {
    return shortUsageDate(dateString, monthly);
  }

export function formatDate(this: WebviewHost, dateString: string, monthly = false): string {
    return formatUsageDate(dateString, I18n.getLocale(), I18n.dateFormatOptions(), monthly);
  }
