import { renderHistoryToggle } from './projectHistoryPanel';
import { renderSessionDrilldownButton } from '../sessionDrilldownMarkup';
import { renderExportButtons } from './exportButtons';
import { projectChartProjection as computeProjectChartProjection, ProjectChartScale } from '../../projectChartProjection';
import { ClaudeDataLoader } from '../../dataLoader';
import { I18n, HEATMAP_ARTIFACT_TRANSLATIONS } from '../../i18n';
import { getPricingBackend, getPricingLastFetched } from '../../pricing';
import {
  SettingProvider,
} from '../../settings';
import { claudeDiagnosticsCopyFor } from '../../claudeUiCopy';
import {
  CodexProjectUsageView,
} from '../../providers/codex/codexUsage';
import { createCodexLocalizedFormatters } from '../../codexFormat';
import {
  ProjectUsageMatrixSnapshot,
} from '../../projectUsageMatrix';
import {
  ClaudeSessionCostState,
  UsageAttribution,
  UsageData,
} from '../../types';
import {
  dayKeyInZone,
  rollingDayKeys,
} from '../../dateKeys';
import type { WebviewHost } from '../types';
import { ProjectMatrixUiCopy } from '../types';
import { projectMatrixUiCopy } from '../sharingCopy';

export function claudeRangeEmptyMessage(host: WebviewHost): string {
    const hasAnyData = host.providerAvailability?.claude ||
      (host.allRecords?.length ?? 0) > 0 ||
      (host.dailyDataForEveryDay?.length ?? 0) > 0 ||
      Boolean(host.allTimeData && (host.allTimeData.totalCost > 0 || host.allTimeData.messageCount > 0 || host.allTimeData.totalOutputTokens > 0));
    const range = host.globalTimeRange ?? 'today';
    return hasAnyData && range !== 'all'
      ? host.escapeHtml(I18n.t.dashboardNavigation.noRangeData)
      : I18n.t.popup.noDataMessage;
  }

export function renderProjectCell(this: WebviewHost, name: string, fullPath: string, extraHtml: string = '', titleActionHtml: string = ''): string {
    const safeName = this.escapeHtml(name || 'unknown');
    return '<td class="project-cell"><div class="project-name"><span class="project-name-text">' + safeName + '</span>' + titleActionHtml + '</div>' +
      this.projectPathLine(fullPath || '') + extraHtml + '</td>';
  }

export function renderProjectTelemetryLine(this: WebviewHost, costState?: ClaudeSessionCostState): string {
    if (!costState) return '';
    const dc = claudeDiagnosticsCopyFor(I18n.getCurrentLanguage());
    const parts: string[] = [];
    if (costState.totalAPIDuration > 0) {
      parts.push(dc.apiDurationLabel + ' ' + this.formatDurationMs(costState.totalAPIDuration));
    }
    if (costState.totalToolDuration > 0) {
      parts.push(dc.toolDurationLabel + ' ' + this.formatDurationMs(costState.totalToolDuration));
    }
    if (costState.totalLinesAdded > 0 || costState.totalLinesRemoved > 0) {
      parts.push(
        '+' + I18n.formatNumber(costState.totalLinesAdded) +
        '/-' + I18n.formatNumber(costState.totalLinesRemoved) + ' ' + dc.linesChangedLabel,
      );
    }
    if (parts.length === 0) return '';
    return '<div class="project-telemetry">' + this.escapeHtml(parts.join(' · ')) + '</div>';
  }

export function projectPathLine(this: WebviewHost, fullPath: string, indent: number = 0): string {
    if (!fullPath) { return ''; }
    const safe = this.escapeHtml(fullPath);
    const pad = '&nbsp;'.repeat(indent);
    const copyLabel = this.escapeHtml(I18n.t.popup.copyPath);
    return '<div class="project-path" title="' + safe + '">' +
      '<span class="project-path-text">' + pad + safe + '</span>' +
      '<button class="copy-path" data-path="' + safe + '" title="' +
      copyLabel + '" aria-label="' + copyLabel + '" data-action="copyPath">⧉</button>' +
      '</div>';
  }

export function projectMatrixCoverageLabel(this: WebviewHost,
    coverage: ProjectUsageMatrixSnapshot['coverage'],
    copy: ProjectMatrixUiCopy,
  ): string {
    if (coverage === 'complete') return copy.completeCoverage;
    if (coverage === 'partial') return copy.partialCoverage;
    return copy.noCoverage;
  }

export function projectChartProjection(this: WebviewHost, snapshot: ProjectUsageMatrixSnapshot, range: 30 | 90, scale: ProjectChartScale = 'day') {
    const selected = this.projectChartSelection?.[snapshot.provider];
    if (!this.projectChartCache) this.projectChartCache = new WeakMap();
    let cache = this.projectChartCache.get(snapshot);
    if (!cache) { cache = new Map(); this.projectChartCache.set(snapshot, cache); }
    const startDay = snapshot.days.slice(-range)[0] ?? snapshot.asOfDay;
    const endDay = snapshot.asOfDay;
    const key = JSON.stringify([range, scale, selected ?? null, startDay, endDay]);
    const previous = cache.get(key); if (previous) return previous;
    const projected = computeProjectChartProjection(snapshot, { startDay, endDay,
      scale, maxRows: 40, maxSeries: 6, ...(selected === undefined ? {} : { projectKeys: selected }) });
    if (cache.size >= 12) cache.delete(cache.keys().next().value!);
    cache.set(key, projected); return projected;
  }

export function renderProjectMatrixHeatmap(this: WebviewHost, snapshot: ProjectUsageMatrixSnapshot, range: 30 | 90,
    copy: ProjectMatrixUiCopy, scale: ProjectChartScale = 'day'): string {
    const data = this.projectChartProjection(snapshot, range, scale), esc = (s: string) => this.escapeHtml(s);
    const step = range === 30 ? 5 : 10;
    const labelFlags = data.periods.map(() => false);
    if (scale !== 'day') {
      labelFlags.fill(true);
    } else if (data.periods.length > 0) {
      const lastIndex = data.periods.length - 1;
      let lastShown = -4;
      for (let i = 0; i < data.periods.length; i++) {
        const isEdge = i === 0 || i === lastIndex;
        const isMonthStart = i > 0 && data.periods[i].startDay.slice(0, 7) !== data.periods[i - 1].startDay.slice(0, 7);
        const isStep = i % step === 0;
        if (!isEdge && !isMonthStart && !isStep) continue;
        if (i !== lastIndex && lastIndex - i < 3) continue;
        const requiredGap = (isMonthStart || isEdge) ? 3 : 4;
        if (i === 0 || i - lastShown >= requiredGap) {
          labelFlags[i] = true;
          lastShown = i;
        }
      }
      labelFlags[lastIndex] = true;
    }
    const header = data.periods.map((p, index) => {
      const label = labelFlags[index] ? esc(this.getShortDate(p.startDay)) + (p.clipped ? ' *' : '') : '';
      const lastAttr = index === data.periods.length - 1 && data.periods.length > 1 ? ' data-last-col="true"' : '';
      return '<th scope="col" class="project-matrix-col-head" data-scale="' + scale + '"' + lastAttr + ' title="' + esc(p.startDay + ' – ' + p.endDay) + '">' +
        (label ? '<span class="project-matrix-date-label">' + label + '</span>' : '') + '</th>';
    }).join('');
    const selected = this.projectChartSelection?.[snapshot.provider];
    const visibleRows = selected === undefined && data.rows.some((r) => (r.total.tokens ?? 0) > 0)
      ? data.rows.filter((r) => r.total.tokens === null || r.total.tokens > 0)
      : data.rows;
    const body = visibleRows.map((row, index) => {
      const rowHandle = this.projectChartHandle(snapshot.provider, row.projectKeys[0] ?? '');
      return '<tr class="project-matrix-row"' +
        (index >= 12 ? ' data-project-matrix-extra="true" hidden' : '') + '><th scope="row" class="project-matrix-project"><span>' +
        esc(row.projectName || copy.project) + '</span><small>' + (row.total.tokens === null ? '—' : I18n.formatTokensCompact(row.total.tokens)) +
        ' Token</small></th>' + row.cells.map((cell, i) => {
          const p = data.periods[i], detail = (row.projectName || copy.project) + ' · ' + p.startDay + ' – ' + p.endDay +
            ' · ' + (cell.tokens === null ? I18n.projectChartControls.unknown : I18n.formatNumber(cell.tokens) + ' Token') +
            ' · ' + this.projectMatrixCoverageLabel(cell.coverage, copy);
          return '<td class="project-matrix-cell project-matrix-level-' + (cell.bucket ?? 'unknown') + '" data-day="' + p.startDay +
            '" data-tokens="' + (cell.tokens ?? '') + '">' +
            '<button class="project-matrix-inspect" data-project-selection-key="' + range + ':' + scale + ':h:' + rowHandle + ':' + p.key + '" data-project-inspect title="' + esc(detail) + '" aria-label="' + esc(detail) + '">' +
            (cell.coverage === 'partial' ? '<span aria-hidden="true">·</span>' : '') + '</button></td>';
        }).join('') + '</tr>';
    }).join('');
    const hmWords =
      (HEATMAP_ARTIFACT_TRANSLATIONS as Record<string, typeof HEATMAP_ARTIFACT_TRANSLATIONS.en>)[I18n.getLocale()] ??
      HEATMAP_ARTIFACT_TRANSLATIONS.en;
    const legend = body
      ? '<div class="project-matrix-scale-legend" aria-hidden="true"><span>' + esc(hmWords.less) + '</span>' +
        [0, 1, 2, 3, 4].map((lvl) => '<i class="project-matrix-legend-swatch project-matrix-level-' + lvl + '"></i>').join('') +
        '<span>' + esc(hmWords.more) + '</span></div>'
      : '';
    return '<div class="project-matrix-scroll" data-project-scroll-kind="heatmap" tabindex="0" role="region" aria-label="' + esc(copy.matrixAria) +
      '"><table class="project-matrix-grid"><thead><tr><th scope="col" class="project-matrix-project">' + esc(copy.project) +
      '</th>' + header + '</tr></thead><tbody>' + body + '</tbody></table></div>' + legend +
      (!body ? '<p class="table-hint">' + esc(I18n.projectChartControls.empty) + '</p>' : '');
  }

export function renderProjectMatrixTrend(this: WebviewHost, snapshot: ProjectUsageMatrixSnapshot, range: 30 | 90,
    copy: ProjectMatrixUiCopy, scale: ProjectChartScale = 'day'): string {
    const data = this.projectChartProjection(snapshot, range, scale), series = data.series, esc = (s: string) => this.escapeHtml(s);
    if (!series.length) return '<p class="table-hint" data-project-empty>' + esc(I18n.projectChartControls.empty) + '</p>';
    const names = series.map(s => s.other ? copy.otherProjects + ' (' + s.projectCount + ')' : s.projectName || copy.project);
    const totals = data.periods.map((_, i) => series.reduce((sum, s) => sum + (s.cells[i].tokens ?? 0), 0));
    const peak = Math.max(1, ...totals), step = 10 ** Math.floor(Math.log10(peak));
    const max = Math.ceil(peak / step) * step, width = 900, dx = width / Math.max(1, data.periods.length);
    const axis = '<div class="project-chart-axis"><small>Token</small>' + [max, max / 2, 0].map((value, i) =>
      '<span data-axis-tokens="' + value + '" title="' + esc(I18n.formatNumber(value) + ' Token') + '" style="top:' + (15 + i * 65) + 'px">' + esc(I18n.formatTokensCompact(value)) + '</span>').join('') + '</div>';
    const grid = [15,80,145].map(y => '<line x1="0" x2="' + width + '" y1="' + y + '" y2="' + y +
      '" stroke="var(--vscode-panel-border)" stroke-dasharray="' + (y === 145 ? '0' : '3 3') + '" stroke-opacity="0.6" vector-effect="non-scaling-stroke"/>').join('');
    // Keep labels outside the stretched SVG: the whole range fits, while type stays legible.
    const dates = '<div class="project-chart-dates">' + [0, Math.floor((data.periods.length - 1) / 2), data.periods.length - 1]
      .filter((index, position, all) => index >= 0 && all.indexOf(index) === position)
      .map(index => '<span>' + esc(this.getShortDate(data.periods[index].startDay)) + (data.periods[index].clipped ? ' *' : '') + '</span>').join('') + '</div>';
    const lower = (r: number, i: number) => series.slice(0, r).reduce((sum, s) => sum + (s.cells[i].tokens ?? 0), 0);
    const legend = series.map((s, i) => '<span class="project-matrix-trend-series" data-project-legend-series="' + i + '"><i class="project-matrix-series-' + i +
      '" aria-hidden="true"></i><span>' + esc(names[i]) + '</span><strong>' + (s.total.tokens === null ? '—' : I18n.formatTokensCompact(s.total.tokens)) + '</strong></span>').join('');
    const polygons = series.map((s, r) => s.cells.map((cell, i) => {
      // Do not bridge an unknown contribution in this or a lower stack series.
      if (cell.tokens === null || series.slice(0, r + 1).some(row => row.cells[i].tokens === null)) return '';
      const x = dx * (i + .5), y0 = 145 - lower(r, i) / max * 130, y1 = y0 - cell.tokens / max * 130;
      const next = s.cells[i + 1];
      if (!next || next.tokens === null || series.slice(0, r + 1).some(row => row.cells[i + 1].tokens === null)) {
        if (cell.tokens === 0) return '';
        return '<rect x="' + (x - 1) + '" y="' + y1 + '" width="2" height="' + Math.max(1, y0 - y1) + '" class="project-matrix-area-' + r + '" data-project-series-idx="' + r + '"/>';
      }
      if (cell.tokens === 0 && next.tokens === 0) return '';
      const ny0 = 145 - lower(r, i + 1) / max * 130, ny1 = ny0 - next.tokens / max * 130;
      return '<polygon class="project-matrix-area-' + r + '" points="' + x + ',' + y0 + ' ' + x + ',' + y1 + ' ' +
        (x + dx) + ',' + ny1 + ' ' + (x + dx) + ',' + ny0 + '" data-project-series-idx="' + r + '"/>' +
        '<line x1="' + x + '" y1="' + y1 + '" x2="' + (x + dx) + '" y2="' + ny1 + '" data-project-area-line="1" data-project-series-idx="' + r + '"/>';
    }).join('')).join('');
    const marks = data.periods.map((p, i) => {
      const unknown = series.some(s => s.cells[i].tokens === null), partial = series.some(s => s.cells[i].coverage !== 'complete');
      const detail = p.startDay + ' – ' + p.endDay + (p.clipped ? ' *' : '') + ' · ' + (unknown && totals[i] === 0 ? I18n.projectChartControls.unknown : I18n.formatNumber(totals[i]) + ' Token') +
        ' · ' + this.projectMatrixCoverageLabel(partial ? 'partial' : 'complete', copy);
      return '<g><rect class="project-matrix-area-hit" x="' + (dx * i) + '" y="0" width="' + dx + '" height="165" fill="transparent" tabindex="0" role="button" data-project-inspect="' + esc(detail) +
        '" data-project-selection-key="' + range + ':' + scale + ':t:' + p.key + '" title="' + esc(detail) + '" aria-label="' + esc(detail) + '"><title>' + esc(detail) + '</title></rect>' +
        (unknown ? '<rect x="' + (dx * i) + '" y="151" width="' + dx + '" height="6" fill="url(#project-unknown-' + snapshot.provider + '-' + range + '-' + scale + ')"/>' : '') +
        '</g>';
    }).join('');
    const bars = data.periods.map((p,i) => '<div class="project-matrix-trend-col"><div class="project-matrix-trend-stack">' +
      series.map((row,r) => row.cells[i].tokens === 0 ? '' : row.cells[i].tokens === null ? '<span class="project-matrix-trend-unknown" aria-hidden="true">—</span>' :
        '<span data-project-series-idx="' + r + '" class="project-matrix-trend-segment project-matrix-series-' + r + '" style="height:' + (row.cells[i].tokens! / max * 100) + '%" title="' +
        esc(names[r] + ' · ' + p.startDay + ' – ' + p.endDay + (p.clipped ? ' *' : '') + ' · ' + I18n.formatNumber(row.cells[i].tokens!) + ' Token · ' + this.projectMatrixCoverageLabel(row.cells[i].coverage,copy)) + '"></span>').join('') +
      '</div><span class="project-matrix-trend-date">' + (i % Math.max(1,Math.ceil(data.periods.length/10)) === 0 ? esc(this.getShortDate(p.startDay)) + (p.clipped?' *':'') : '') + '</span></div>').join('');
    return '<div class="project-matrix-trend-legend">' + legend + '</div><div data-project-bars-mode><div class="project-chart-layout">' + axis +
      '<div class="project-matrix-trend-scroll" data-project-scroll-kind="trend" tabindex="0"><div class="project-matrix-trend-bars project-matrix-trend-' + range + '">' + bars +
      '</div></div></div></div><div data-project-area-mode hidden><div class="project-chart-layout">' + axis + '<div class="project-chart-overview" role="region" aria-label="' +
      esc(copy.trendAria) + '"><svg class="project-matrix-area" width="100%" height="165" viewBox="0 0 ' + width + ' 165" preserveAspectRatio="none" role="group" aria-label="' + esc(copy.trendAria) + '">' +
      '<defs><pattern id="project-unknown-' + snapshot.provider + '-' + range + '-' + scale + '" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M0 6L6 0" stroke="currentColor" stroke-width="1"/></pattern></defs>' + grid + polygons + marks + '</svg>' + dates + '</div></div></div><p class="table-hint">' + esc(I18n.projectChartControls.subtotal) + '</p>';
  }

export function renderProjectUsageMatrix(this: WebviewHost, provider: SettingProvider): string {
    if (provider === 'antigravity' || !this.setting<boolean>('showProjectUsageMatrix', true)) return '';
    const snapshot = provider === 'codex' ? this.codexView?.projectUsageMatrix : this.claudeProjectUsageMatrix;
    if (!snapshot) return '';
    const copy = projectMatrixUiCopy(I18n.getLocale()), controls = I18n.projectChartControls, esc = (s: string) => this.escapeHtml(s);
    if (!this.projectChartHandles) this.projectChartHandles = new Map();
    const sourceScope = provider === 'claude' ? this.dataDirectory ?? '' : this.setting<string>('codex.dataDirectory', '');
    const handleScope = this.projectChartHandle('scope', provider + '|' + sourceScope + '|' + snapshot.timeZone + '|' + (this.projectChartEpochs?.[provider] ?? ''));
    if (!this.projectChartHandleScopes) this.projectChartHandleScopes = {};
    this.projectChartHandleScopes[provider] = handleScope;
    const known = new Map(snapshot.points.map(p => [p.projectKey, p.projectName]));
    // Only machine-salted handles enter Webview state. Rebuild the bounded map
    // from current selectable projects; stale source handles cannot revive data.
    for (const key of this.projectChartHandles.keys()) if (key.startsWith(provider + '|')) this.projectChartHandles.delete(key);
    for (const [key] of [...known].sort((a,b) => a[1].localeCompare(b[1])).slice(0,200)) if (!this.projectChartHandles.has(provider + '|' + key)) this.projectChartHandles.set(provider + '|' + key, this.projectChartHandle(provider, key));
    let selected = this.projectChartSelection?.[provider];
    const normalized = selected !== undefined && selected.some(key => !known.has(key));
    if (normalized) { this.projectChartSelection[provider] = undefined; selected = undefined; this.projectChartCache = undefined; }
    const choices = [...known].sort((a,b) => a[1].localeCompare(b[1])).slice(0, 200).map(([key,name]) => {
      const handle = this.projectChartHandles!.get(provider + '|' + key)!;
      return '<label><input type="checkbox" data-project-filter="' + handle + '"' +
        (selected === undefined || selected.includes(key) ? ' checked' : '') + '>' + esc(name || copy.project) + '</label>';
    }).join('');
    const summary = (range: 30 | 90, scale: ProjectChartScale) => {
      const data = this.projectChartProjection(snapshot,range,scale);
      const first = data.periods[0]?.startDay ?? snapshot.asOfDay;
      const last = data.periods[data.periods.length-1]?.endDay ?? snapshot.asOfDay;
      return '<div class="project-matrix-summary" data-project-summary-range="' + range + '" data-project-summary-scale="' + scale + '"' +
        (range === 30 && scale === 'day' ? '' : ' hidden') + '><div><strong>' +
        (data.total.tokens === null ? '—' : I18n.formatNumber(data.total.tokens)) + '</strong> <span>Token</span> <span class="project-matrix-summary-quality">' +
        esc(this.projectMatrixCoverageLabel(data.total.coverage,copy)) + '</span></div><p>' + esc(first + ' – ' + last + ' · ' + data.timeZone) + '</p></div>';
    };
    const rangePanel = (range: 30 | 90) => '<div class="project-matrix-range" data-project-matrix-range-panel="' + range + '"' + (range === 90 ? ' hidden' : '') + '>' +
      (['day','week','month'] as const).map(scale => '<div data-project-scale-panel="' + scale + '"' + (scale === 'day' ? '' : ' hidden') + '>' +
        '<div class="project-matrix-view" data-project-matrix-heatmap>' + this.renderProjectMatrixHeatmap(snapshot, range, copy, scale) + '</div>' +
        '<div class="project-matrix-view" data-project-matrix-trend hidden>' + this.renderProjectMatrixTrend(snapshot, range, copy, scale) + '</div></div>').join('') + '</div>';
    const range30Html = rangePanel(30);
    const range90Html = rangePanel(90);
    const hasExtraRows =
      range30Html.includes('data-project-matrix-extra="true"') ||
      range90Html.includes('data-project-matrix-extra="true"');
    return '<section class="project-matrix" data-project-matrix="' + provider + '" data-project-filter-scope="' + handleScope + '" data-project-filter-normalized="' + normalized + '" data-project-reset-label="' + esc(controls.reset) + '">' +
      '<div class="project-matrix-head"><div><h3>' + esc(copy.title) + '</h3></div>' +
      '<span class="project-matrix-coverage project-matrix-coverage-' + snapshot.coverage + '">' + esc(this.projectMatrixCoverageLabel(snapshot.coverage, copy)) + '</span></div>' +
      ([30,90] as const).map(range=>(['day','week','month'] as const).map(scale=>summary(range,scale)).join('')).join('') +
      '<div class="project-matrix-toolbar"><div class="project-matrix-control" role="group" aria-label="' + esc(copy.rangeLabel) + '"><span>' + esc(copy.rangeLabel) + '</span>' +
      [30,90].map(n => '<button class="project-matrix-option' + (n === 30 ? ' active' : '') + '" data-project-matrix-range="' + n + '" aria-pressed="' + (n === 30) + '">' + esc(n === 30 ? copy.last30 : copy.last90) + '</button>').join('') + '</div>' +
      '<div class="project-matrix-control" role="group" aria-label="' + esc(copy.viewLabel) + '"><span>' + esc(copy.viewLabel) + '</span>' +
      ['heatmap','trend','area'].map(v => '<button class="project-matrix-option' + (v === 'heatmap' ? ' active' : '') + '" data-project-matrix-view="' + v + '" aria-pressed="' + (v === 'heatmap') + '">' + esc(v === 'heatmap' ? copy.heatmap : v === 'area' ? controls.area : copy.trend) + '</button>').join('') + '</div>' +
      '<label>' + esc(controls.scale) + ' <select id="project-scale-' + provider + '" data-project-scale>' +
      (['day','week','month'] as const).map(v=>'<option value="'+v+'">'+esc(controls[v])+'</option>').join('') + '</select></label></div>' +
      '<details data-persist="project-filter-' + provider + '"><summary>' + esc(controls.filter) + '</summary><div class="project-matrix-filters">' + choices + '</div>' +
      '<button data-project-filter-all>' + esc(controls.all) + '</button> <button data-project-filter-none>' + esc(controls.none) + '</button>' +
      (known.size > 200 ? '<p class="table-hint">' + esc(controls.bounded) + '</p>' : '') + '</details>' +
      range30Html + range90Html + '<p class="project-matrix-selection" data-project-selection role="status"></p>' +
      '<details class="project-matrix-basis" data-persist="project-basis-' + provider + '"><summary>' + esc(I18n.visualization.evidenceDetails) + '</summary><p class="table-hint">' + esc(copy.description) + '</p><p class="table-hint">' + esc(controls.legend) + '</p></details>' +
      (hasExtraRows ? '<button class="project-matrix-expand" data-project-matrix-expand aria-expanded="false" data-show-more="' + esc(copy.showMore) + '" data-show-less="' + esc(copy.showLess) + '">' + esc(copy.showMore) + '</button>' : '') + '</section>';
  }

export function renderProjectData(this: WebviewHost, provider: SettingProvider = 'claude'): string {
    const matrix = this.renderProjectUsageMatrix(provider);
    if (provider === 'antigravity') {
      return this.renderAntigravityProjectData();
    }
    if (provider === 'codex') {
      const copy = I18n.t.providers.codex;
      const projects = this.getCodexRange('workspaces')?.projects ?? [];
      const subtotal = this.renderCodexIndexedSubtotal(
        this.codexView?.allTime.indexedSubtotal,
      );
      if (projects.length === 0) {
        return subtotal + this.renderCodexEmptyState() + matrix;
      }
      const formatters = createCodexLocalizedFormatters(I18n.getLocale(), I18n.getTimezone());
      const rows = projects.map((project: CodexProjectUsageView) => {
        const name = project.name ?? copy.unidentifiedProject;
        const directory = project.directoryName && project.directoryName !== project.name
          ? '<div class="project-path"><span class="project-path-text">' +
            this.escapeHtml(project.directoryName) + '</span></div>'
          : '';
        return '<tr class="sort-row" data-sort-name="' + this.escapeHtml(name.toLowerCase()) + '" ' +
          'data-sort-sessions="' + project.threadCount + '" data-sort-lastactive="' + project.lastActiveAt + '" ' +
          'data-sort-processed="' + project.scope.total.processed + '" data-sort-fresh="' + project.scope.total.fresh + '" ' +
          'data-sort-output="' + project.scope.total.output + '" data-sort-reasoning="' + project.scope.total.reasoning + '">' +
          '<td class="project-cell"><div class="project-name"><span class="project-name-text">' + this.escapeHtml(name) + '</span>' +
          renderSessionDrilldownButton(this, 'project', project.viewKey, name) +
            renderHistoryToggle(this, 'codex', project.projectKey) + '</div>' + directory + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(project.threadCount) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(project.scope.total.processed) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(project.scope.total.fresh) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(project.scope.total.cachedInput) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(project.scope.total.output) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(project.scope.total.reasoning) + '</td>' +
          '<td class="date-cell">' + this.escapeHtml(formatters.formatDateTime(project.lastActiveAt)) + '</td></tr>';
      }).join('');
      const th = (key: string, label: string): string =>
        '<th class="sortable" data-sortkey="' + key + '">' + this.escapeHtml(label) + '</th>';
      return subtotal + '<div class="daily-breakdown"><div class="section-header"><h3>' + this.escapeHtml(copy.projects) + '</h3>' +
        renderExportButtons(this, 'projects') + '</div>' +
        '<p class="table-hint">' + this.escapeHtml(I18n.t.popup.sortHint) + '</p>' +
        '<div class="daily-table-container" tabindex="0"><table class="daily-table sortable-table"><thead><tr>' +
        th('name', copy.projectLabel) + th('sessions', copy.threads) + th('processed', copy.processed) +
        th('fresh', copy.fresh) + '<th>' + this.escapeHtml(copy.cachedInput) + '</th>' +
        th('output', copy.output) + th('reasoning', copy.reasoning) + th('lastactive', copy.lastActive) +
        '</tr></thead><tbody>' + rows + '</tbody></table></div></div>' + matrix;
    }
    const projects = this.getClaudeRange('workspaces').projects;
    if (projects.length === 0) {
      return '<div class="no-data"><p>' + claudeRangeEmptyMessage(this) + '</p></div>' + matrix;
    }

    const t = I18n.t.popup;
    // Efficiency column (cost per message), enabled by default with showEfficiency.
    const showEff = this.setting<boolean>('showEfficiency', true);
    const effCell = (d: UsageData): string =>
      showEff
        ? '<td class="number-cell">' +
          (d.messageCount > 0 ? I18n.formatCurrency(d.totalCost / d.messageCount) : '—') +
          '</td>'
        : '';

    const msgCell = (d: UsageData): string =>
      d.messageCount === 0 && (d.totalCost > 0 || d.totalOutputTokens > 0)
        ? '<td class="number-cell">—</td>'
        : '<td class="number-cell">' + I18n.formatNumber(d.messageCount) + '</td>';

    const usageCells = (d: UsageData): string =>
      '<td class="cost-cell">' + I18n.formatCurrency(d.totalCost) + '</td>' +
      '<td class="number-cell">' + I18n.formatNumber(d.totalInputTokens) + '</td>' +
      '<td class="number-cell">' + I18n.formatNumber(d.totalOutputTokens) + '</td>' +
      '<td class="number-cell">' + I18n.formatNumber(d.totalCacheCreationTokens) + '</td>' +
      '<td class="number-cell">' + I18n.formatNumber(d.totalCacheReadTokens) + '</td>' +
      msgCell(d) +
      effCell(d);

    let rows = '';
    projects.forEach((group, idx) => {
      const groupId = 'pg' + idx;
      const sortAttrs =
        ' data-sort-name="' + this.escapeHtml(group.groupName.toLowerCase()) + '"' +
        ' data-sort-sessions="' + group.sessionCount + '"' +
        ' data-sort-lastactive="' + group.lastSeen.getTime() + '"' +
        this.usageSortAttrs(group.data);

      if (group.children.length <= 1) {
        // A single project — render as one plain, sortable row.
        const only = group.children[0];
        const name = only ? only.projectName : group.groupName;
        const path = only ? only.projectPath : group.groupPath;
        rows +=
          '<tr class="sort-row"' + sortAttrs + '>' +
          this.renderProjectCell(name, path, this.renderProjectTelemetryLine(only?.costState ?? group.costState),
            renderSessionDrilldownButton(this, 'project', path, name) +
            renderHistoryToggle(this, 'claude', path)) +
          '<td class="number-cell">' + I18n.formatNumber(group.sessionCount) + '</td>' +
          usageCells(group.data) +
          '<td class="date-cell">' + this.escapeHtml(this.formatDateTime(group.lastSeen)) + '</td>' +
          '</tr>';
      } else {
        // Several projects under one folder — an expandable group row.
        rows +=
          '<tr class="sort-row project-group-row" data-group="' + groupId + '"' + sortAttrs + '>' +
          '<td class="project-cell">' +
          '<div class="project-name">' +
          '<span class="project-name-text"><button type="button" class="group-toggle" aria-expanded="false" data-action="toggleProjectGroup" data-action-arg="' + groupId + '">▶</button> ' +
          (group.isGitRepo ? '<span class="git-badge">git</span> ' : '') +
          this.escapeHtml(group.groupName) +
          ' <span class="group-count">(' + group.projectCount + ')</span></span>' +
          renderSessionDrilldownButton(this, 'project', group.groupPath, group.groupName) +
          '</div>' +
          this.projectPathLine(group.groupPath) +
          this.renderProjectTelemetryLine(group.costState) +
          '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(group.sessionCount) + '</td>' +
          usageCells(group.data) +
          '<td class="date-cell">' + this.escapeHtml(this.formatDateTime(group.lastSeen)) + '</td>' +
          '</tr>';
        group.children.forEach((child) => {
          rows +=
            '<tr class="sort-child project-child-row" data-group="' + groupId + '" style="display:none;">' +
            '<td class="project-cell project-child-cell">' +
            '<div class="project-name"><span class="project-name-text">&nbsp;&nbsp;' + this.escapeHtml(child.projectName) + '</span>' +
            renderSessionDrilldownButton(this, 'project', child.projectPath, child.projectName) +
            renderHistoryToggle(this, 'claude', child.projectPath) + '</div>' +
            this.projectPathLine(child.projectPath, 2) +
            this.renderProjectTelemetryLine(child.costState) +
            '</td>' +
            '<td class="number-cell">' + I18n.formatNumber(child.sessionCount) + '</td>' +
            usageCells(child.data) +
            '<td class="date-cell">' + this.escapeHtml(this.formatDateTime(child.lastSeen)) + '</td>' +
            '</tr>';
        });
      }
    });

    const dc = claudeDiagnosticsCopyFor(I18n.getCurrentLanguage());
    const th = (key: string, label: string): string =>
      '<th class="sortable" data-sortkey="' + key + '">' + label + '</th>';

    return (
      '<div class="daily-breakdown">' +
      '<div class="section-header"><h3>' + t.projectBreakdown + '</h3>' + renderExportButtons(this, 'projects') + '</div>' +
      '<p class="table-hint">' + t.sortHint + '</p>' +
      '<div class="daily-table-container" tabindex="0">' +
      '<table class="daily-table sortable-table">' +
      '<thead><tr>' +
      th('name', t.project) +
      th('sessions', t.sessions) +
      th('cost', t.cost) +
      th('input', t.inputTokens) +
      th('output', t.outputTokens) +
      th('cachecreate', t.cacheCreation) +
      th('cacheread', t.cacheRead) +
      th('messages', t.messages) +
      (showEff ? '<th title="' + this.escapeHtml(dc.costPerMsgTip) + '">' + this.escapeHtml(dc.costPerMsgShort) + '</th>' : '') +
      th('lastactive', t.lastActive) +
      '</tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
      '</table>' +
      '</div>' +
      '</div>' + matrix
    );
  }

export function renderBranchData(this: WebviewHost): string {
    const branches = this.getClaudeRange('workspaces').branches;
    if (branches.length === 0) {
      return '<div class="no-data"><p>' + claudeRangeEmptyMessage(this) + '</p></div>';
    }

    const t = I18n.t.popup;

    let rows = '';
    branches.forEach((b) => {
      const d = b.data;
      rows +=
        '<tr class="sort-row"' +
        ' data-sort-branch="' + this.escapeHtml(b.branch.toLowerCase()) + '"' +
        ' data-sort-project="' + this.escapeHtml((b.projectName || '').toLowerCase()) + '"' +
        ' data-sort-sessions="' + b.sessionCount + '"' +
        ' data-sort-lastactive="' + b.lastSeen.getTime() + '"' +
        this.usageSortAttrs(d) +
        '>' +
        '<td class="date-cell" title="' + this.escapeHtml(b.projectPath) + '">' + this.escapeHtml(b.branch) +
        (b.branch === '-' ? '' : renderSessionDrilldownButton(this, 'branch', b.branch, b.branch)) + '</td>' +
        '<td>' + this.escapeHtml(b.projectName) + '</td>' +
        '<td class="cost-cell">' + I18n.formatCurrency(d.totalCost) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(d.totalInputTokens) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(d.totalOutputTokens) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(d.totalCacheCreationTokens) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(d.totalCacheReadTokens) + '</td>' +
        '<td class="number-cell">' + (d.messageCount === 0 && (d.totalCost > 0 || d.totalOutputTokens > 0) ? '—' : I18n.formatNumber(d.messageCount)) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(b.sessionCount) + '</td>' +
        '<td class="date-cell">' + this.escapeHtml(this.formatDateTime(b.lastSeen)) + '</td>' +
        '</tr>';
    });

    const th = (key: string, label: string): string =>
      '<th class="sortable" data-sortkey="' + key + '">' + label + '</th>';

    return (
      '<div class="daily-breakdown">' +
      '<h3>' + t.branchBreakdown + '</h3>' +
      '<p class="table-hint">' + t.sortHint + '</p>' +
      '<div class="daily-table-container" tabindex="0">' +
      '<table class="daily-table sortable-table">' +
      '<thead><tr>' +
      th('branch', t.branch) +
      th('project', t.project) +
      th('cost', t.cost) +
      th('input', t.inputTokens) +
      th('output', t.outputTokens) +
      th('cachecreate', t.cacheCreation) +
      th('cacheread', t.cacheRead) +
      th('messages', t.messages) +
      th('sessions', t.sessions) +
      th('lastactive', t.lastActive) +
      '</tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
      '</table>' +
      '</div>' +
      '</div>'
    );
  }

export function renderTodayInsights(this: WebviewHost, provider: SettingProvider = 'claude'): string {
    if (provider === 'codex') {
      return '';
    }
    const t = I18n.t.popup;
    const rows: string[] = [];
    const barRow = (label: string, share: number, colorClass: string, tooltip: string): string =>
      '<div class="cbar-row" title="' + this.escapeHtml(tooltip) + '">' +
      '<div class="cbar-label">' + this.escapeHtml(label) + '</div>' +
      '<div class="cbar-track"><div class="cbar-fill ' + colorClass + '" style="width: ' +
      (share * 100).toFixed(1) + '%;"></div></div>' +
      '<div class="cbar-pct">' + this.formatPercent(share) + '</div>' +
      '</div>';

    // Today's usage characteristics, ≥5% only (full sentence in the tooltip).
    // All cost-weighted from exact usage — no estimates in this card.
    if (this.allRecords && this.allRecords.length > 0) {
      const attr = this.getTodayAttribution();
      if (attr.totalCost > 0) {
        const add = (share: number, short: string, sentence: string, hint: string, color: string): void => {
          if (share < 0.05) {
            return;
          }
          const tooltip = sentence.replace('{pct}', String(Math.round(share * 100))) + ' — ' + hint;
          rows.push(barRow(short, share, color, tooltip));
        };
        const c = attr.characteristics;
        add(c.largeContext, t.attrLargeContextShort, t.attrLargeContext, t.attrLargeContextHint, 'cf-1');
        add(c.longSessions, t.attrLongSessionsShort, t.attrLongSessions, t.attrLongSessionsHint, 'cf-2');
        add(c.subagentHeavy, t.attrSubagentHeavyShort, t.attrSubagentHeavy, t.attrSubagentHeavyHint, 'cf-3');
        add(c.workflows, t.attrWorkflowsShort, t.attrWorkflows, t.attrWorkflowsHint, 'cf-5');
        if (attr.skills.length > 0) {
          add(attr.skills[0].share, attr.skills[0].key, t.attrSkillChar.replace('{name}', attr.skills[0].key), t.attrSkillCharHint, 'cf-1');
        }
      }
    }

    if (rows.length === 0) {
      return '';
    }
    return (
      '<div class="daily-breakdown">' +
      '<div class="section-header"><h3>' + t.attribution + '</h3>' +
      '<span class="section-header-right"><span class="cbar-total">→ ' +
      this.escapeHtml(t.attrTodayPointer) + '</span></span></div>' +
      '<div class="cbar-list">' + rows.join('') + '</div>' +
      '</div>'
    );
  }

export function getTodayAttribution(this: WebviewHost): UsageAttribution {
    const now = new Date(Date.now());
    const timeZone = I18n.getTimezone();
    const day = dayKeyInZone(now, timeZone);
    const pricing = getPricingLastFetched();
    const backend = getPricingBackend();
    const previous = this.todayAttributionCache;
    if (previous?.records === this.allRecords && previous.analysis === this.contentAnalysis &&
        previous.day === day && previous.timeZone === timeZone &&
        previous.pricing === pricing && previous.backend === backend) return previous.attribution;
    const attribution = ClaudeDataLoader.getUsageAttribution(
      this.allRecords, this.contentAnalysis, { kind: 'day' }, now,
    );
    this.todayAttributionCache = { records: this.allRecords, analysis: this.contentAnalysis,
      day, timeZone, pricing, backend, attribution };
    return attribution;
  }

export function cacheHitRate(this: WebviewHost, d: UsageData): number | null {
    const denominator = d.totalInputTokens + d.totalCacheCreationTokens + d.totalCacheReadTokens;
    return denominator > 0 ? d.totalCacheReadTokens / denominator : null;
  }

export function formatPercent(this: WebviewHost, value: number | null): string {
    return value === null ? '-' : (value * 100).toFixed(value >= 0.1 ? 0 : 1) + '%';
  }

export function shortModelName(this: WebviewHost, model: string): string {
    return model
      .replace(/^claude-/, '')
      .replace(/\[1m\]$/, '')
      .replace(/-20\d{6}$/, '');
  }

export function modelList(this: WebviewHost, d: UsageData): { short: string; full: string } {
    const sorted = Object.entries(d.modelBreakdown)
      .sort(([, a], [, b]) => b.cost - a.cost)
      .map(([model]) => model);
    return {
      short: sorted.map((m) => this.shortModelName(m)).join(', '),
      full: sorted.join(', '),
    };
  }

export function renderWorkflowData(this: WebviewHost, now: Date = new Date()): string {
    const workflows = this.getClaudeRange('workspaces').workflows;
    if (workflows.length === 0) {
      return '<div class="no-data"><p>' + claudeRangeEmptyMessage(this) + '</p></div>';
    }

    const t = I18n.t.popup;

    // The middle dashboard scope is Today plus the preceding 29 configured-zone
    // civil dates. Match that exact range and classify runs by their displayed
    // start time so the numerator and rolling-30-day denominator reconcile.
    const timeZone = I18n.getTimezone();
    const rollingDays = new Set(rollingDayKeys(now.getTime(), timeZone, 30));
    const recentWorkflows = workflows.filter(
      (w) => rollingDays.has(this.configuredDateTimeParts(w.startTime).dayKey)
    );
    const rollingWorkflowCost = recentWorkflows.reduce(
      (sum, w) => sum + w.data.totalCost + (w.orchestration ? w.orchestration.totalCost : 0),
      0
    );
    const rollingTotalCost = this.rolling30DayData ? this.rolling30DayData.totalCost : 0;
    const rollingShare = rollingTotalCost > 0 ? rollingWorkflowCost / rollingTotalCost : null;
    const summaryStrip =
      '<p class="table-hint">' +
      t.workflowsLast30Days + ': ' + recentWorkflows.length +
      ' · ' + I18n.formatCurrency(rollingWorkflowCost) +
      (rollingShare !== null ? ' · ' + this.formatPercent(rollingShare) + ' ' + t.workflowLast30DaysCostShare : '') +
      '</p>';

    let rows = '';
    workflows.forEach((w, idx) => {
      const groupId = 'wf' + idx;
      // Headline row = sub-agents + main-session orchestration (Phase 7c), so a
      // native-Claude run whose Opus/Fable work lived in the main thread shows
      // its true cost and models; the drill-down splits the two back out.
      const d = this.mergeUsage(w.data, w.orchestration);
      const models = this.modelList(d);
      // Badge: "workflow" (a wf_ run dir) vs "subagents (ad-hoc)" (a plain
      // Task-tool fan-out). Effort level isn't in the logs — see the hint line.
      const badge = w.isAdHoc
        ? ' <span class="git-badge">' + t.adhocBadge + '</span>'
        : ' <span class="git-badge">' + t.workflowModeBadge + '</span>';
      rows +=
        '<tr class="sort-row project-group-row" data-group="' + groupId + '"' +
        ' data-sort-time="' + w.startTime.getTime() + '"' +
        ' data-sort-name="' + this.escapeHtml(w.name.toLowerCase()) + '"' +
        ' data-sort-project="' + this.escapeHtml((w.projectName || '').toLowerCase()) + '"' +
        ' data-sort-model="' + this.escapeHtml(models.short.toLowerCase()) + '"' +
        ' data-sort-agents="' + w.agentCount + '"' +
        ' data-sort-cachehit="' + (this.cacheHitRate(d) ?? -1) + '"' +
        ' data-sort-duration="' + (w.endTime.getTime() - w.startTime.getTime()) + '"' +
        this.usageSortAttrs(d) +
        '>' +
        '<td class="date-cell">' + this.escapeHtml(this.formatDateTime(w.startTime)) + '</td>' +
        '<td class="name-cell" title="' + this.escapeHtml(w.workflowId) + '">' +
        '<button type="button" class="group-toggle" aria-expanded="false" data-action="toggleProjectGroup" data-action-arg="' + groupId + '">▶</button> ' +
        this.escapeHtml(w.name) + badge +
        '</td>' +
        '<td>' + this.escapeHtml(w.projectName) + '</td>' +
        '<td title="' + this.escapeHtml(models.full) + '">' + this.escapeHtml(models.short) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(w.agentCount) + '</td>' +
        '<td class="cost-cell">' + I18n.formatCurrency(d.totalCost) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(d.totalInputTokens) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(d.totalOutputTokens) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(d.totalCacheCreationTokens) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(d.totalCacheReadTokens) + '</td>' +
        '<td class="number-cell">' + this.formatPercent(this.cacheHitRate(d)) + '</td>' +
        '<td class="number-cell">' + this.escapeHtml(this.formatDuration(w.startTime, w.endTime)) + '</td>' +
        '</tr>';

      // Orchestration drill-down row (Phase 7c): the main-session spend that
      // bracketed this run — usually where the expensive native-Claude models
      // are. Rendered as a pinned child row that splits out of the headline.
      if (w.orchestration) {
        const o = w.orchestration;
        const oModels = this.modelList(o);
        rows +=
          '<tr class="sort-child project-child-row" data-group="' + groupId + '" style="display:none;">' +
          '<td class="date-cell"></td>' +
          '<td class="name-cell project-child-cell">⚙ ' + this.escapeHtml(t.orchestration) + '</td>' +
          '<td></td>' +
          '<td title="' + this.escapeHtml(oModels.full) + '">' + this.escapeHtml(oModels.short) + '</td>' +
          '<td></td>' +
          '<td class="cost-cell">' + I18n.formatCurrency(o.totalCost) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(o.totalInputTokens) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(o.totalOutputTokens) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(o.totalCacheCreationTokens) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(o.totalCacheReadTokens) + '</td>' +
          '<td class="number-cell">' + this.formatPercent(this.cacheHitRate(o)) + '</td>' +
          '<td class="number-cell"></td>' +
          '</tr>';
      }

      // Workflow agents often share a long boilerplate preamble; hoist the
      // common prefix into one pinned row so each agent row shows only what
      // differs. Tooltips keep the full task text.
      const tasks = w.agents.map((a) => a.task).filter((task): task is string => !!task);
      let commonPrefix = '';
      if (tasks.length >= 2) {
        commonPrefix = tasks.reduce((prefix, task) => {
          let i = 0;
          const max = Math.min(prefix.length, task.length);
          while (i < max && prefix[i] === task[i]) {
            i++;
          }
          return prefix.slice(0, i);
        });
        // Cut back to a word boundary; only worth hoisting when substantial.
        const boundary = commonPrefix.lastIndexOf(' ');
        if (boundary > 0) {
          commonPrefix = commonPrefix.slice(0, boundary);
        }
        if (commonPrefix.length < 30) {
          commonPrefix = '';
        }
      }
      if (commonPrefix) {
        const display = commonPrefix.length > 160 ? commonPrefix.slice(0, 160) + '…' : commonPrefix;
        rows +=
          '<tr class="sort-child project-child-row" data-group="' + groupId + '" style="display:none;">' +
          '<td colspan="12" class="wf-common-task" title="' + this.escapeHtml(commonPrefix) + '">' +
          '📌 ' + this.escapeHtml(t.commonTaskPrefix) + ': ' + this.escapeHtml(display) +
          '</td>' +
          '</tr>';
      }

      w.agents.forEach((agent) => {
        const ad = agent.data;
        const agentModels = this.modelList(ad);
        const shortId = agent.agentId.replace(/^agent-/, '').slice(0, 12);
        // Label the agent by the part of its task that differs from the
        // hoisted common prefix; the opaque hex id moves to the second line.
        let diff = agent.task || '';
        if (commonPrefix && diff.startsWith(commonPrefix)) {
          diff = diff.slice(commonPrefix.length).replace(/^[\s,.;:·—-]+/, '');
        }
        const taskLabel = diff ? (diff.length > 70 ? diff.slice(0, 70) + '…' : diff) : shortId;
        const nameCell = agent.task
          ? '<div class="project-name">' + this.escapeHtml(taskLabel) + '</div>' +
            '<div class="project-path">' + this.escapeHtml(shortId) + '</div>'
          : this.escapeHtml(shortId);
        rows +=
          '<tr class="sort-child project-child-row" data-group="' + groupId + '" style="display:none;">' +
          '<td class="date-cell">' + this.escapeHtml(this.formatDateTime(agent.startTime)) + '</td>' +
          '<td class="name-cell project-child-cell" title="' +
          this.escapeHtml(agent.task ? agent.task + ' (' + agent.agentId + ')' : agent.agentId) +
          '">' +
          nameCell +
          '</td>' +
          '<td></td>' +
          '<td title="' + this.escapeHtml(agentModels.full) + '">' + this.escapeHtml(agentModels.short) + '</td>' +
          '<td></td>' +
          '<td class="cost-cell">' + I18n.formatCurrency(ad.totalCost) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(ad.totalInputTokens) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(ad.totalOutputTokens) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(ad.totalCacheCreationTokens) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(ad.totalCacheReadTokens) + '</td>' +
          '<td class="number-cell">' + this.formatPercent(this.cacheHitRate(ad)) + '</td>' +
          '<td class="number-cell">' + this.escapeHtml(this.formatDuration(agent.startTime, agent.endTime)) + '</td>' +
          '</tr>';
      });
    });

    const th = (key: string, label: string): string =>
      '<th class="sortable" data-sortkey="' + key + '">' + label + '</th>';

    return (
      '<div class="daily-breakdown">' +
      '<h3>' + t.workflowBreakdown + '</h3>' +
      summaryStrip +
      '<p class="table-hint">' + t.sortHint + '</p>' +
      '<div class="daily-table-container" tabindex="0">' +
      '<table class="daily-table sortable-table">' +
      '<thead><tr>' +
      th('time', t.startTime) +
      th('name', t.workflowName) +
      th('project', t.project) +
      th('model', t.model) +
      th('agents', t.agents) +
      th('cost', t.cost) +
      th('input', t.inputTokens) +
      th('output', t.outputTokens) +
      th('cachecreate', t.cacheCreation) +
      th('cacheread', t.cacheRead) +
      th('cachehit', t.cacheHitRate) +
      th('duration', t.duration) +
      '</tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
      '</table>' +
      '</div>' +
      '<p class="table-hint">' + t.workflowModeHint + '</p>' +
      '<p class="table-hint">' + t.workflowNativeHint + '</p>' +
      '<p class="table-hint">' + t.workflowCacheHint + '</p>' +
      '</div>'
    );
  }

export function mergeUsage(this: WebviewHost, a: UsageData, b?: UsageData): UsageData {
    if (!b) {
      return a;
    }
    const merged: UsageData = {
      totalInputTokens: a.totalInputTokens + b.totalInputTokens,
      totalOutputTokens: a.totalOutputTokens + b.totalOutputTokens,
      totalCacheCreationTokens: a.totalCacheCreationTokens + b.totalCacheCreationTokens,
      totalCacheReadTokens: a.totalCacheReadTokens + b.totalCacheReadTokens,
      totalCost: a.totalCost + b.totalCost,
      costBreakdown: {
        input: a.costBreakdown.input + b.costBreakdown.input,
        output: a.costBreakdown.output + b.costBreakdown.output,
        cacheWrite: a.costBreakdown.cacheWrite + b.costBreakdown.cacheWrite,
        cacheRead: a.costBreakdown.cacheRead + b.costBreakdown.cacheRead,
      },
      messageCount: a.messageCount + b.messageCount,
      modelBreakdown: {},
    };
    for (const src of [a.modelBreakdown, b.modelBreakdown]) {
      for (const [m, md] of Object.entries(src)) {
        const e = merged.modelBreakdown[m] || {
          inputTokens: 0, outputTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0, cost: 0, count: 0,
        };
        e.inputTokens += md.inputTokens;
        e.outputTokens += md.outputTokens;
        e.cacheCreationTokens += md.cacheCreationTokens;
        e.cacheReadTokens += md.cacheReadTokens;
        e.cost += md.cost;
        e.count += md.count;
        merged.modelBreakdown[m] = e;
      }
    }
    return merged;
  }
