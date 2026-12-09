import * as vscode from 'vscode';
import { I18n, artifactLocale, SHARE_CARD_ARTIFACT_TRANSLATIONS, achievementCopyFor } from '../../i18n';
import { renderHeatmapSvg } from '../../heatmapSvg';
import {
  type ApiHeatmapArtifact,
  type ApiHeatmapProvider,
} from '../../apiHeatmap';
import {
  CombinedHeatmapRange,
} from '../../combinedHeatmap';
import { ShareCardTheme } from '../../shareCardSvg';
import {
  SharingTemplate,
} from '../../sharingCommandIntent';
import { createCodexLocalizedFormatters } from '../../codexFormat';
import { createHash, randomBytes } from 'crypto';
import {
  dayKeyInZone,
} from '../../dateKeys';
import {
  projectComparison, resolveGlobalTimeRange, type ComparisonProjection,
} from '../../timeRangeProjection';
import type { WebviewHost } from '../types';
import { shareCardConfig } from '../types';
import { combinedHeatmapUiCopy } from '../sharingCopy';
import { renderExportButtons } from './exportButtons';
import { sessionDrilldownKey } from '../sessionDrilldownMarkup';

export function renderSharingWorkspace(this: WebviewHost): string {
    const copy = combinedHeatmapUiCopy(I18n.getLocale());
    const apiCopy = I18n.apiHeatmap;
    const workspaceCopy = I18n.sharingWorkspace;
    const claudeAvailable = this.providerAvailability.claude || this.dailyDataForEveryDay.length > 0;
    const codexAvailable = this.providerAvailability.codexData === true;
    const antigravityAvailable = this.providerAvailability.antigravityData === true;
    const combinedAvailable = claudeAvailable || codexAvailable || antigravityAvailable;
    const achievementsAvailable = this.setting<boolean>('enableAchievements', true);
    const fallback: SharingTemplate = claudeAvailable
      ? 'claudeShareCard'
      : (codexAvailable || antigravityAvailable)
        ? 'combinedHeatmap'
        : 'achievements';
    const selected: SharingTemplate =
      (this.sharingTemplate === 'combinedHeatmap' && !combinedAvailable) ||
      ((this.sharingTemplate === 'claudeShareCard' || this.sharingTemplate === 'claudeHeatmap') && !claudeAvailable) ||
      (this.sharingTemplate === 'achievements' && !achievementsAvailable)
        ? fallback
        : this.sharingTemplate;
    this.sharingTemplate = selected;
    const selectedOption = (template: SharingTemplate): string => template === selected ? ' selected' : '';
    const presentationState = (template: SharingTemplate): string =>
      ' data-sharing-presentation="' + template + '"' + (template === selected ? '' : ' hidden');
    const availableCount = Number(claudeAvailable) + Number(codexAvailable) + Number(antigravityAvailable);
    const defaultProvider: ApiHeatmapProvider = antigravityAvailable && availableCount >= 2
      ? 'all'
      : claudeAvailable && codexAvailable
        ? 'both'
        : codexAvailable
          ? 'codex'
          : antigravityAvailable
            ? 'antigravity'
            : 'claude';
    let artifact: (ApiHeatmapArtifact & { title: string; range: CombinedHeatmapRange; endDateISO: string; hasData: boolean }) | undefined;
    let previewFailure = false;
    if (selected === 'combinedHeatmap') {
      const initialTitle = defaultProvider === 'all' ? copy.allProvidersTitle : copy.defaultTitle;
      try { artifact = this.buildCombinedHeatmapArtifact('year', initialTitle,
        'academicViolet','#4f2f87','quantile',defaultProvider); }
      catch {
        previewFailure = true;
        const config = this.apiHeatmapConfigFor('year', initialTitle,'academicViolet','#4f2f87','quantile',defaultProvider);
        artifact = {config,title:config.title,range:config.range,endDateISO:config.endDateISO,
          svg:'',filename:'',markdown:'',summary:'',cacheKey:'',dataQualitySignature:'',hasData:false};
      }
    }
    const accepted = artifact?.hasData ? this.acceptApiHeatmapArtifact(artifact) : undefined;
    if (!accepted) this.retireApiHeatmapPreview(false);
    const preview = artifact
      ? (artifact.hasData
          ? artifact.svg
          : '<p class="table-hint">' + this.escapeHtml(previewFailure ? apiCopy.stale : copy.noData) + '</p>')
      : '';
    const paletteChoice = (
      value: string,
      label: string,
      colors: string[],
      checked = false,
    ): string => '<label class="combined-palette-choice">' +
      '<input type="radio" name="combinedHeatmapPalette" value="' + value + '"' + (checked ? ' checked' : '') +
      ' data-change="toggleCombinedCustomAccent">' +
      '<span class="combined-palette-swatch" aria-hidden="true">' +
      colors.map((color) => '<i style="background:' + color + '"></i>').join('') + '</span>' +
      '<span>' + this.escapeHtml(label) + '</span></label>';
    const palettes =
      paletteChoice('academicViolet', copy.academicViolet, ['#eee8f8', '#bca5e6', '#8668c7', '#4f2f87'], true) +
      paletteChoice('claudeOrange', copy.claudeOrange, ['#fff1e8', '#fadcc9', '#e07d4f', '#c85a2b']) +
      paletteChoice('codexBlue', copy.codexBlue, ['#eff6ff', '#93c5fd', '#3b82f6', '#1d4ed8']) +
      paletteChoice('githubGreen', copy.githubGreen, ['#dafbe1', '#6fdd8b', '#2da44e', '#116329']) +
      paletteChoice('custom', copy.customPalette, ['#eee8f8', '#bca5e6', '#8668c7', '#4f2f87']);
    const notesSummaryLabel: Record<string, string> = {
      'zh-CN': '口径与隐私说明',
      'zh-TW': '口徑與隱私說明',
      'de-DE': 'Hinweise & Methodik',
      ja: '注記と集計基準',
      ko: '참고 및 집계 기준',
      'pt-BR': 'Notas e metodologia',
      id: 'Catatan & metodologi',
    };
    const combinedPresentation = artifact ? '<section class="sharing-presentation combined-sharing-presentation"' +
      presentationState('combinedHeatmap') + ' aria-labelledby="combinedPresentationHeading">' +
      '<h3 id="combinedPresentationHeading" class="sharing-presentation-title">' +
      this.escapeHtml(workspaceCopy.combinedPresentation) + '</h3>' +
      '<div class="combined-share-layout">' +
      '<div class="combined-preview-column">' +
      '<div class="combined-preview-toolbar"><strong>' + this.escapeHtml(copy.previewLabel) + '</strong>' +
      '<span id="combinedHeatmapStatus" role="status" aria-live="polite"></span></div>' +
      '<div id="combinedHeatmapPreview" class="heatmap-svg combined-heatmap-preview" role="region" tabindex="0" data-preview-id="' +
      (accepted?.id ?? '') + '" aria-label="' + this.escapeHtml(copy.previewLabel) + '">' + preview + '</div>' +
      '</div>' +
      '<div class="combined-config-card sharing-controls-panel" aria-label="' + this.escapeHtml(copy.settingsLabel) + '">' +
      '<h4>' + this.escapeHtml(copy.settingsLabel) + '</h4>' +
      '<div class="combined-heatmap-controls">' +
      '<label class="sc-field" for="combinedHeatmapProvider"><span>' + this.escapeHtml(apiCopy.providerLabel) + '</span>' +
      '<select id="combinedHeatmapProvider" data-default-value="' + defaultProvider + '" data-change="combinedHeatmapConfigChanged">' +
      ([
        ...(antigravityAvailable ? (['all'] as const) : []),
        'claude',
        'codex',
        ...(antigravityAvailable ? (['antigravity'] as const) : []),
        'both',
      ] as const).map(value => {
        const disabled =
          (value === 'claude' && !claudeAvailable) ||
          (value === 'codex' && !codexAvailable) ||
          (value === 'antigravity' && !antigravityAvailable) ||
          (value === 'both' && !(claudeAvailable && codexAvailable)) ||
          (value === 'all' && availableCount < 2);
        const optionLabel = value === 'all'
          ? copy.allProvidersLabel
          : value === 'both'
            ? apiCopy.bothProviders
            : value === 'claude'
              ? I18n.t.providers.claude
              : value === 'codex'
                ? I18n.t.providers.codexBeta
                : I18n.t.providers.antigravityBeta;
        return '<option value="' + value + '"' +
          (value === defaultProvider ? ' selected' : '') +
          (disabled ? ' disabled' : '') + '>' +
          this.escapeHtml(optionLabel) + '</option>';
      }).join('') + '</select></label>' +
      '<label class="sc-field" for="combinedHeatmapMetric"><span>' + this.escapeHtml(apiCopy.metricLabel) + '</span>' +
      '<select id="combinedHeatmapMetric" data-default-value="tokens" data-change="combinedHeatmapMetricChanged">' +
      '<option value="tokens" selected>' + this.escapeHtml(apiCopy.tokens) + '</option>' +
      '<option value="apiEquivalent">' + this.escapeHtml(apiCopy.amountMetric) + '</option></select></label>' +
      '<label class="sc-field" for="combinedHeatmapPresentation"><span>' + this.escapeHtml(apiCopy.presentationLabel) + '</span>' +
      '<select id="combinedHeatmapPresentation" data-default-value="standard" disabled data-change="combinedHeatmapConfigChanged">' +
      '<option value="standard" selected>' + this.escapeHtml(apiCopy.presentationStandard) + '</option>' +
      '<option value="compact">' + this.escapeHtml(apiCopy.presentationCompact) + '</option></select></label>' +
      '<label class="sc-field" for="combinedHeatmapTitle"><span>' + this.escapeHtml(copy.titleLabel) + '</span>' +
      '<input type="text" id="combinedHeatmapTitle" maxlength="80" value="' + this.escapeHtml(artifact.title) + '" data-default-value="' + this.escapeHtml(artifact.title) + '" data-input="combinedHeatmapConfigChanged"></label>' +
      '<label class="sc-field" for="combinedHeatmapRange"><span>' + this.escapeHtml(copy.rangeLabel) + '</span>' +
      '<select id="combinedHeatmapRange" data-default-value="year" data-change="combinedHeatmapConfigChanged">' +
      '<option value="30d">' + this.escapeHtml(copy.last30) + '</option>' +
      '<option value="90d">' + this.escapeHtml(copy.last90) + '</option>' +
      '<option value="year" selected>' + this.escapeHtml(copy.year) + '</option>' +
      '</select></label>' +
      '<label class="sc-field" for="combinedHeatmapIntensityMode"><span>' + this.escapeHtml(copy.intensityLabel) + '</span>' +
      '<select id="combinedHeatmapIntensityMode" data-default-value="quantile" data-change="combinedHeatmapConfigChanged">' +
      '<option value="quantile" selected>' + this.escapeHtml(copy.intensityQuantile) + '</option>' +
      '<option value="logarithmic">' + this.escapeHtml(copy.intensityLogarithmic) + '</option>' +
      '<option value="linear">' + this.escapeHtml(copy.intensityLinear) + '</option>' +
      '</select></label></div>' +
      '<fieldset class="combined-palette-fieldset"><legend>' + this.escapeHtml(copy.paletteLabel) + '</legend>' +
      '<div class="combined-palette-options">' + palettes + '</div>' +
      '<label class="combined-custom-accent" for="combinedHeatmapCustomAccent"><span>' + this.escapeHtml(copy.customAccent) + '</span>' +
      '<input type="color" id="combinedHeatmapCustomAccent" value="#4f2f87" disabled data-change="combinedHeatmapConfigChanged"></label></fieldset>' +
      '<label class="sc-check"><input type="checkbox" id="combinedHeatmapShowAmounts" data-change="combinedHeatmapAmountsChanged"> ' +
      this.escapeHtml(apiCopy.showAmounts) + '</label>' +
      '<p id="combinedHeatmapAmountDisclosure" class="table-hint" hidden>' + this.escapeHtml(apiCopy.amountDisclosure) + '</p>' +
      '<p id="combinedHeatmapCompactDisclosure" class="table-hint" hidden>' + this.escapeHtml(apiCopy.compactDisclosure) + '</p>' +
      '<label class="sc-check combined-privacy-toggle"><input type="checkbox" id="combinedHeatmapPrivacy" checked data-change="toggleCombinedHeatmapPrivacy"> ' +
      this.escapeHtml(copy.privacyToggle) + '</label>' +
      '<div id="combinedHeatmapPrivacyPreview" class="combined-privacy-preview" role="note">' +
      '<p id="combinedHeatmapPrivacyIncludes" data-token-copy="' + this.escapeHtml(copy.privacyIncludes) + '" data-token-copy-all="' + this.escapeHtml(copy.privacyIncludesAll) + '">✓ ' + this.escapeHtml(defaultProvider === 'all' ? copy.privacyIncludesAll : copy.privacyIncludes) + '</p>' +
      '<p>✓ ' + this.escapeHtml(copy.privacyExcludes) + '</p></div>' +
      '<div class="share-actions combined-share-actions">' +
      '<button class="btn-primary btn-small" data-action="generateCombinedHeatmapPreview">' + this.escapeHtml(copy.updatePreview) + '</button>' +
      '<button id="combinedHeatmapExport" class="btn-secondary btn-small" data-action="exportCombinedHeatmap"' + (accepted ? '' : ' disabled') + '>' + this.escapeHtml(copy.exportSvg) + '</button>' +
      '<button id="combinedHeatmapCopy" class="btn-secondary btn-small" data-action="copyCombinedHeatmapMarkdown"' + (accepted ? '' : ' disabled') + '>' + this.escapeHtml(copy.copyMarkdown) + '</button>' +
      '<button class="btn-secondary btn-small" data-action="resetCombinedHeatmapPreferences">' + this.escapeHtml(copy.resetSharing) + '</button></div>' +
      '<details class="combined-notes-details" data-persist="combined-notes"><summary>' +
      this.escapeHtml(notesSummaryLabel[I18n.getLocale()] ?? 'Notes & methodology') + '</summary>' +
      '<p class="table-hint">' + this.escapeHtml(copy.activityDisclaimer) + '</p>' +
      '<p class="table-hint">' + this.escapeHtml(apiCopy.titleDisclosure) + '</p></details>' +
      '</div></div>' +
      '<details class="combined-output-panel"><summary>' + this.escapeHtml(copy.markdownLabel) + '</summary>' +
      '<textarea id="combinedHeatmapMarkdown" class="combined-markdown" rows="2" readonly aria-label="' + this.escapeHtml(copy.markdownLabel) + '">' + this.escapeHtml(artifact.markdown) + '</textarea>' +
      '</details></section>' : this.renderSharingPresentationPlaceholder(
        'combinedHeatmap',
        workspaceCopy.combinedPresentation,
        workspaceCopy.combinedPresentationDescription,
      );

    const combinedOption = '<option value="combinedHeatmap"' +
      selectedOption('combinedHeatmap') + (combinedAvailable ? '' : ' disabled') + '>' +
      this.escapeHtml(workspaceCopy.combinedPresentation +
        (combinedAvailable ? '' : ' — ' + workspaceCopy.combinedUnavailable)) + '</option>';

    return '<section class="heatmap-panel combined-heatmap-panel sharing-workspace" aria-labelledby="sharingWorkspaceHeading">' +
      '<header class="combined-share-header"><div>' +
      '<span class="combined-share-eyebrow">' + this.escapeHtml(workspaceCopy.eyebrow) + '</span>' +
      '<h2 id="sharingWorkspaceHeading">' + this.escapeHtml(workspaceCopy.panelTitle) + '</h2>' +
      '<p>' + this.escapeHtml(workspaceCopy.description) + '</p></div>' +
      '<span class="combined-private-badge">◆ ' + this.escapeHtml(workspaceCopy.privacyBadge) + '</span></header>' +
      '<label class="sc-field sharing-template-field" for="sharingTemplate"><span>' +
      this.escapeHtml(workspaceCopy.presentationLabel) + '</span>' +
      '<select id="sharingTemplate" data-change="selectSharingTemplate">' +
      combinedOption +
      '<option value="claudeShareCard"' + selectedOption('claudeShareCard') + (claudeAvailable ? '' : ' disabled') + '>' +
      this.escapeHtml(workspaceCopy.claudeCardPresentation) + '</option>' +
      '<option value="claudeHeatmap"' + selectedOption('claudeHeatmap') + (claudeAvailable ? '' : ' disabled') + '>' +
      this.escapeHtml(workspaceCopy.claudeHeatmapPresentation) + '</option>' +
      (achievementsAvailable ? '<option value="achievements"' + selectedOption('achievements') + '>' +
        this.escapeHtml(achievementCopyFor(I18n.getLocale()).shareTitle) + '</option>' : '') +
      '</select></label>' +
      '<div class="sharing-preview-stage">' + combinedPresentation +
      (selected === 'claudeShareCard'
        ? this.renderShareCardPanel(selected)
        : this.renderSharingPresentationPlaceholder(
            'claudeShareCard',
            workspaceCopy.claudeCardPresentation,
            workspaceCopy.claudeCardPresentationDescription,
          )) +
      (selected === 'claudeHeatmap'
        ? this.renderClaudeHeatmapPresentation(selected)
        : this.renderSharingPresentationPlaceholder(
            'claudeHeatmap',
            workspaceCopy.claudeHeatmapPresentation,
            workspaceCopy.claudeHeatmapPresentationDescription,
          )) +
      (achievementsAvailable
        ? (selected === 'achievements'
            ? this.renderAchievementSharePresentation(selected)
            : this.renderSharingPresentationPlaceholder(
                'achievements', achievementCopyFor(I18n.getLocale()).shareTitle,
                achievementCopyFor(I18n.getLocale()).shareIntro,
              ))
        : '') + '</div>' +
      '</section>';
  }

export function renderSharingPresentationPlaceholder(this: WebviewHost, 
    template: SharingTemplate,
    title: string,
    description: string,
  ): string {
    return '<section class="sharing-presentation sharing-presentation-placeholder"' +
      ' data-sharing-presentation="' + template + '" hidden>' +
      '<h3 class="sharing-presentation-title">' + this.escapeHtml(title) + '</h3>' +
      '<p class="sharing-presentation-description">' + this.escapeHtml(description) + '</p>' +
      '<p class="table-hint" role="status">' + this.escapeHtml(I18n.t.statusBar.loading) + '</p>' +
      '</section>';
  }

type CompareProvider = ComparisonProjection['provider'];
type TrendMetric = 'estimatedUsd' | 'freshTokens';

const TREND_WIDTH = 320;
const TREND_HEIGHT = 48;

function comparisonProviderLabels(): Record<CompareProvider, string> {
  const { claude, codexBeta, antigravityBeta } = I18n.t.providers;
  return { claude, codex: codexBeta, antigravity: antigravityBeta };
}

// Plot sparse civil-day keys on one horizontal scale. Consolidate densely
// occupied pixels by their peak so the SVG stays bounded for all-time ranges
// without erasing one-day spikes or inventing values for missing observations.
function renderTrendSvg(
  projection: ComparisonProjection,
  metric: TrendMetric,
  label: string,
  startTime: number,
  endTime: number,
  scaleMax: number,
  format: (value: number) => string,
  escape: (text: string) => string,
): string {
  const safeMax = scaleMax > 0 && Number.isFinite(scaleMax) ? scaleMax : 1;
  const rows: Array<{ day: string; time: number; value: number }> = [];
  let peak = -1;
  for (const row of projection.daily) {
    const value = row[metric];
    if (value === undefined || !Number.isFinite(value) || value < 0) continue;
    const observedTime = Date.parse(row.day + 'T00:00:00Z');
    if (!Number.isFinite(observedTime)) continue;
    rows.push({ day: row.day, time: observedTime, value });
    peak = Math.max(peak, value);
  }
  if (!rows.length) return '<span>—</span>';
  const aria = escape(label + ' · ' + SHARE_CARD_ARTIFACT_TRANSLATIONS[artifactLocale(I18n.getLocale())].peak + ' ' + format(peak));
  if (startTime === endTime) {
    const latest = rows[rows.length - 1];
    const barW = peak <= 0 ? 0 : Math.max(6, Math.round((peak / safeMax) * TREND_WIDTH));
    return '<svg viewBox="0 0 ' + TREND_WIDTH + ' ' + TREND_HEIGHT +
      '" preserveAspectRatio="none" role="img" aria-label="' + aria + '">' +
      '<rect class="compare-trend-track" x="0" y="18" width="' + TREND_WIDTH + '" height="12" rx="6" />' +
      (barW > 0 ? '<rect class="compare-trend-bar" x="0" y="18" width="' + barW + '" height="12" rx="6"><title>' +
        escape(latest.day + ': ' + format(peak)) + '</title></rect>' : '') +
      '</svg>';
  }
  const dayMs = 86_400_000;
  const spanDays = Math.max(1, Math.round((endTime - startTime) / dayMs) + 1);
  const bucketCount = Math.min(40, spanDays);
  const buckets = new Map<number, { value: number; day: string }>();
  for (const item of rows) {
    const pos = Math.max(0, Math.min(0.999999, (item.time - startTime) / (endTime - startTime + dayMs)));
    const bucket = Math.min(bucketCount - 1, Math.floor(pos * bucketCount));
    const prev = buckets.get(bucket);
    if (!prev || item.value >= prev.value) {
      buckets.set(bucket, { value: item.value, day: item.day });
    }
  }
  const pitch = TREND_WIDTH / bucketCount;
  const gap = pitch >= 12 ? 3 : pitch >= 7 ? 2 : 1;
  const barW = Math.max(2, +(pitch - gap).toFixed(2));
  const bars = [...buckets.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([bucket, item]) => {
      const x = +(bucket * pitch + gap / 2).toFixed(2);
      const height = item.value <= 0 ? 0 : Math.max(3, Math.round((item.value / safeMax) * (TREND_HEIGHT - 4)));
      const y = TREND_HEIGHT - height;
      return height > 0
        ? '<rect class="compare-trend-bar" x="' + x + '" y="' + y + '" width="' + barW + '" height="' + height + '" rx="1.5"><title>' +
          escape(item.day + ': ' + format(item.value)) + '</title></rect>'
        : '';
    }).join('');
  return '<svg viewBox="0 0 ' + TREND_WIDTH + ' ' + TREND_HEIGHT +
    '" preserveAspectRatio="none" role="img" aria-label="' + aria + '">' + bars + '</svg>';
}

export function renderCompareUsage(this: WebviewHost): string {
  const range = this.globalTimeRange ?? 'today';
  const now = Date.now();
  const locale = I18n.getLocale();
  const timeZone = I18n.getTimezone();
  const { startDayKey, endDayKey } = resolveGlobalTimeRange(range, timeZone, now);
  const available = this.providerAvailability;
  const daily = this.dailyDataForEveryDay.length
    ? this.dailyDataForEveryDay
    : this.dailyDataForRolling30Days;
  const projections = projectComparison(range, timeZone, {
    claude: available.claude || this.allTimeData
      ? {
          daily,
          allTime: daily.length ? undefined : this.allTimeData,
          records: this.allRecords,
          sessions: this.sessionBreakdown,
          timeZone: this.achievementCalendarTimeZone,
        }
      : undefined,
    codex: this.codexView,
    antigravity: this.antigravityView,
  }, now);
  const providerLabels = comparisonProviderLabels();
  const escape = (text: string): string => this.escapeHtml(text);
  const { popup, dashboardNavigation: copy, providers: { codex: codexCopy } } = I18n.t;
  const { cacheRead, cacheWrite } = SHARE_CARD_ARTIFACT_TRANSLATIONS[artifactLocale(locale)];
  const estimatedCost = I18n.sharingWorkspace.estimatedCost;
  const unavailable = '—';
  const number = (value: number | undefined): string =>
    value === undefined ? unavailable : escape(I18n.formatNumber(value));
  const currency = (value: number | undefined): string =>
    value === undefined ? unavailable : escape(I18n.formatCurrency(value));
  const costLabel = (provider: CompareProvider): string =>
    provider === 'claude' ? estimatedCost : I18n.t.providers[provider].apiEquivalentCost;
  const cards = projections.map((projection) => {
    const { provider } = projection;
    return '<article class="summary-item" data-compare-provider="' + provider + '">' +
      '<h3>' + escape(providerLabels[provider]) + '</h3>' +
      (projection.partial ? '<p class="table-hint">' + escape(codexCopy.indexedSubtotal) + '</p>' : '') +
      '<div class="model-details model-details-stacked">' +
      '<span><span class="model-stat-label">' + escape(costLabel(provider)) + '</span><strong>' +
      currency(projection.estimatedUsd) + '</strong></span>' +
      '<span><span class="model-stat-label">' + escape(copy.compareFreshTokens) +
      '</span><strong>' + number(projection.freshTokens) + '</strong></span>' +
      '</div></article>';
  }).join('');
  const showTotal = projections.length >= 2;
  const unionDays = new Set<string>();
  let totalCost = 0;
  let hasAnyCost = false;
  let totalSessions = 0;
  let hasAnySessions = false;
  let totalFresh = 0;
  let totalCacheRead = 0;
  let totalCacheWrite = 0;
  let hasAnyCacheWrite = false;
  let totalCacheDenom = 0;
  let avgWeightedCost = 0;
  let avgWeightedSessions = 0;
  let missingSessionsForPricedProvider = false;
  for (const p of projections) {
    for (const day of p.daily) unionDays.add(day.day);
    if (p.estimatedUsd !== undefined && Number.isFinite(p.estimatedUsd)) {
      totalCost += p.estimatedUsd;
      hasAnyCost = true;
    }
    if (p.sessions !== undefined && Number.isFinite(p.sessions)) {
      totalSessions += p.sessions;
      hasAnySessions = true;
    }
    totalFresh += p.freshTokens;
    totalCacheRead += p.cacheReadTokens;
    if (p.cacheWriteTokens !== undefined && Number.isFinite(p.cacheWriteTokens)) {
      totalCacheWrite += p.cacheWriteTokens;
      hasAnyCacheWrite = true;
    }
    totalCacheDenom += p.cacheDenominatorTokens;
    if (
      p.estimatedUsd !== undefined &&
      Number.isFinite(p.estimatedUsd) &&
      p.sessions !== undefined &&
      p.sessions > 0
    ) {
      avgWeightedCost += p.estimatedUsd;
      avgWeightedSessions += p.sessions;
    } else if (
      p.estimatedUsd !== undefined &&
      Number.isFinite(p.estimatedUsd) &&
      p.estimatedUsd > 0 &&
      !(p.sessions !== undefined && p.sessions > 0)
    ) {
      missingSessionsForPricedProvider = true;
    }
  }
  const formatAvgCost = (p: ComparisonProjection): string =>
    p.estimatedUsd !== undefined && p.sessions !== undefined && p.sessions > 0
      ? currency(p.estimatedUsd / p.sessions)
      : unavailable;

  const rows: Array<{
    id: string;
    label: string;
    value: (p: ComparisonProjection) => string;
    total?: () => string;
  }> = [
    {
      id: 'estimated-cost',
      label: estimatedCost,
      value: (p) => currency(p.estimatedUsd),
      total: () => currency(hasAnyCost ? totalCost : undefined),
    },
    {
      id: 'active-days',
      label: copy.compareActiveDays,
      value: (p) => number(p.activeDays),
      total: () => number(unionDays.size),
    },
    {
      id: 'sessions',
      label: popup.sessions,
      value: (p) => number(p.sessions),
      total: () => number(hasAnySessions ? totalSessions : undefined),
    },
    {
      id: 'uncached-tokens',
      label: copy.compareFreshTokens,
      value: (p) => number(p.freshTokens),
      total: () => number(totalFresh),
    },
    {
      id: 'cache-read',
      label: cacheRead,
      value: (p) => number(p.cacheReadTokens),
      total: () => number(totalCacheRead),
    },
    {
      id: 'cache-write',
      label: cacheWrite,
      value: (p) => number(p.cacheWriteTokens),
      total: () => number(hasAnyCacheWrite ? totalCacheWrite : undefined),
    },
    {
      id: 'cache-hit-rate',
      label: copy.compareCacheHitRate,
      value: (p) => p.cacheHitRate !== undefined ? escape(this.formatPercent(p.cacheHitRate)) : unavailable,
      total: () => totalCacheDenom > 0 ? escape(this.formatPercent(totalCacheRead / totalCacheDenom)) : unavailable,
    },
    {
      id: 'avg-cost-per-session',
      label: copy.compareAvgCostPerSession,
      value: (p) => formatAvgCost(p),
      total: () => !missingSessionsForPricedProvider && avgWeightedSessions > 0 ? currency(avgWeightedCost / avgWeightedSessions) : unavailable,
    },
  ];
  const table = '<div class="daily-table-container compare-table-scroll" role="region" tabindex="0" aria-labelledby="compare-metrics-caption">' +
    '<table class="daily-table compare-metrics" data-compare-metrics><caption id="compare-metrics-caption" class="sr-only">' +
    escape(codexCopy.insightEvidence) + '</caption><thead><tr><th scope="col">' + escape(codexCopy.insightEvidence) +
    '</th>' + projections.map(({ provider }) => '<th scope="col">' + escape(providerLabels[provider]) + '</th>').join('') +
    (showTotal ? '<th scope="col" class="compare-total-col" data-compare-total>' + escape(copy.compareTotal) + '</th>' : '') +
    '</tr></thead><tbody>' + rows.map(({ id, label, value, total }) => '<tr data-compare-metric="' + id +
      '"><th scope="row">' + escape(label) + '</th>' +
      projections.map((p) => '<td data-compare-provider="' + p.provider + '">' + value(p) + '</td>').join('') +
      (showTotal && total ? '<td class="compare-total-col" data-compare-total="true">' + total() + '</td>' : '') +
      '</tr>').join('') + '</tbody></table></div>';
  let firstObserved = endDayKey;
  let peakCost = Number.EPSILON;
  let peakTokens = 1;
  for (const projection of projections) {
    for (const row of projection.daily) {
      if (row.day < firstObserved) firstObserved = row.day;
      if (row.estimatedUsd !== undefined && Number.isFinite(row.estimatedUsd)) {
        peakCost = Math.max(peakCost, row.estimatedUsd);
      }
      if (Number.isFinite(row.freshTokens)) peakTokens = Math.max(peakTokens, row.freshTokens);
    }
  }
  const firstDay = startDayKey ?? firstObserved;
  const firstTime = Date.parse(firstDay + 'T00:00:00Z');
  const lastTime = Date.parse(endDayKey + 'T00:00:00Z');
  const dateFmt = new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' });
  const date = (day: string): string => '<time datetime="' + day + '">' +
    escape(dateFmt.format(Date.parse(day + 'T00:00:00Z'))) + '</time>';
  const dateRange = firstDay === endDayKey ? date(endDayKey) : date(firstDay) + ' – ' + date(endDayKey);
  const trend = '<section class="compare-trends" aria-labelledby="compare-trend-title" data-compare-trends>' +
    '<h3 id="compare-trend-title">' + escape(popup.dailyBreakdown) + '</h3>' +
    '<div class="compare-trend-matrix"><span aria-hidden="true"></span><strong>' + escape(estimatedCost) +
    '</strong><strong>' + escape(copy.compareFreshTokens) + '</strong>' +
    projections.map((projection) => {
      const label = providerLabels[projection.provider];
      return '<div class="compare-trend-row" data-compare-provider="' + projection.provider + '">' +
        '<strong>' + escape(label) + '</strong>' +
        '<div>' + renderTrendSvg(projection, 'estimatedUsd', label + ' · ' + costLabel(projection.provider),
          firstTime, lastTime, peakCost, (value) => I18n.formatCurrency(value), escape) + '</div>' +
        '<div>' + renderTrendSvg(projection, 'freshTokens', label + ' · ' + copy.compareFreshTokens,
          firstTime, lastTime, peakTokens, (value) => I18n.formatNumber(value), escape) + '</div></div>';
    }).join('') + '</div></section>';
  const drillLabelTemplate = I18n.t.sessionUx.openSessions;
  const models = '<section class="compare-models" aria-labelledby="compare-models-title" data-compare-models>' +
    '<h3 id="compare-models-title">' + escape(copy.compareTopModels) + '</h3><div class="summary-grid">' +
    projections.map(({ provider, models }) => {
      const ranked = [...models].sort((a, b) =>
        b.freshTokens - a.freshTokens || a.name.localeCompare(b.name, locale));
      return '<section data-compare-provider="' + provider + '">' +
        '<h4>' + escape(providerLabels[provider]) + '</h4>' +
        (ranked.length ? '<ol>' + ranked.slice(0, 5).map((model) => {
          const hasCost = model.estimatedUsd !== undefined && Number.isFinite(model.estimatedUsd);
          const metricText = hasCost
            ? I18n.formatCurrency(model.estimatedUsd!) + ' · ' + I18n.formatNumber(model.freshTokens)
            : I18n.formatNumber(model.freshTokens);
          const metricTitle = hasCost
            ? costLabel(provider) + ' · ' + copy.compareFreshTokens
            : copy.compareFreshTokens;
          const tooltip = drillLabelTemplate.replace('{value}', () => model.name);
          const drillButton = '<button type="button" class="session-drilldown-button" data-session-drilldown="model"' +
            ' data-drilldown-provider="' + provider + '"' +
            ' data-drilldown-key="' + escape(sessionDrilldownKey('model', model.name)) + '"' +
            ' data-drilldown-label="' + escape(model.name) + '"' +
            ' title="' + escape(tooltip) + '" aria-label="' + escape(tooltip) + '">↗</button>';
          return '<li><span>' + escape(model.name) + '</span><strong title="' + escape(metricTitle) +
            '">' + escape(metricText) + '</strong>' + drillButton + '</li>';
        }).join('') + '</ol>' : '<p>—</p>') +
        '</section>';
    }).join('') + '</div></section>';
  const body = '<div class="summary-grid">' + cards + '</div>' +
    '<p class="table-hint compare-cost-note" data-compare-cost-note>' + escape(copy.compareCostNote) + '</p>' +
    table + trend + models;
  const renderKey = createHash('sha256').update(dateRange + body, 'utf8').digest('hex');
  if (renderKey !== this.compareSnapshotRenderKey) {
    this.compareSnapshotRenderKey = renderKey;
    this.compareSnapshotUpdatedAt = now;
  }
  const formatters = createCodexLocalizedFormatters(locale, timeZone);
  return '<section id="compare-usage" class="usage-summary compare-usage" aria-labelledby="compare-usage-title"' +
    ' data-compare-start-day="' + firstDay + '" data-compare-end-day="' + endDayKey + '">' +
    '<div class="section-header"><h2 id="compare-usage-title">' + escape(codexCopy.compareTitle) + '</h2>' +
    renderExportButtons(this, 'compare') + '</div>' +
    '<p class="model-details">' + dateRange + ' · ' + escape(codexCopy.updatedAt) + ': ' +
    escape(formatters.formatDateTime(this.compareSnapshotUpdatedAt)) + '</p>' + body + '</section>';
}

export function renderCodexCompare(this: WebviewHost): string {
  const summary = renderCompareUsage.call(this);
  const sharingWorkspace = (this.setting<boolean>('enableShareCard', true) || this.sharingWorkspaceRequested)
    ? this.renderSharingWorkspace()
    : '';
  const weeklyPanels =
    (this.providerAvailability.claude || this.allTimeData ? this.renderWeeklyValuePanel('claude') : '') +
    (this.providerAvailability.codexData || this.codexView ? this.renderWeeklyValuePanel('codex') : '') +
    (this.providerAvailability.antigravityData || this.antigravityView ? this.renderWeeklyValuePanel('antigravity') : '');
  return sharingWorkspace + summary + weeklyPanels;
}

export function renderShareCardPanel(this: WebviewHost, selected: SharingTemplate): string {
    const esc = (s: string): string => this.escapeHtml(s);
    const copy = I18n.sharingWorkspace;
    const combinedCopy = combinedHeatmapUiCopy(I18n.getLocale());

    // Range: grouped like the scope dropdown — rolling presets vs. a specific
    // calendar month (last 12), so the two kinds are visually distinct.
    const now = new Date();
    const monthOpts: string[] = [];
    for (let i = 1; i <= 12; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString(I18n.getLocale(), { month: 'long', year: 'numeric' });
      monthOpts.push(`<option value="month:${key}">${esc(label)}${i === 1 ? ' (' + esc(copy.lastMonthSuffix) + ')' : ''}</option>`);
    }
    // Rehydrate the last config so an auto-refresh re-render doesn't wipe the
    // user's picks or their generated preview (Carl: refresh shouldn't blow away
    // human-operated output). Default range is the last 30 days.
    const cfg = this.lastShareCardConfig;
    const curRange = cfg?.range || 'last30';
    const curScope = cfg?.scope || 'all';
    const secOn = (key: string, dflt: boolean): boolean => (cfg?.sections?.[key] ?? dflt);
    const sel = (v: string, cur: string): string => (v === cur ? ' selected' : '');

    const rangeSelect =
      '<select id="scRange">' +
      '<optgroup label="' + esc(copy.rangeRollingGroup) + '">' +
      '<option value="last30"' + sel('last30', curRange) + '>' + esc(combinedCopy.last30) + '</option>' +
      '<option value="week"' + sel('week', curRange) + '>' + esc(copy.last7) + '</option>' +
      '<option value="month"' + sel('month', curRange) + '>' + esc(copy.thisMonth) + '</option>' +
      '<option value="year"' + sel('year', curRange) + '>' + esc(copy.last12Months) + '</option>' +
      '<option value="today"' + sel('today', curRange) + '>' + esc(copy.todayHourly) + '</option>' +
      '</optgroup>' +
      '<optgroup label="' + esc(copy.rangeSpecificMonthGroup) + '">' +
      monthOpts.map((o) => o.replace('>', sel(o.match(/value="([^"]+)"/)?.[1] || '', curRange) + '>')).join('') +
      '</optgroup>' +
      '</select>';

    // Scope: overall / by project / by session (top few by cost).
    const projectOpts = (this.projectBreakdown || [])
      .map((g) => `<option value="project:${esc(g.groupPath)}"${sel('project:' + g.groupPath, curScope)}>${esc(g.groupName)}</option>`)
      .join('');
    const sessionOpts = (this.sessionBreakdown || [])
      .slice()
      .sort((a, b) => b.data.totalCost - a.data.totalCost)
      .slice(0, 20)
      .map((s) => `<option value="session:${esc(s.sessionId)}"${sel('session:' + s.sessionId, curScope)}>${esc((s.title || s.sessionId).slice(0, 48))}</option>`)
      .join('');
    const scopeSelect =
      '<select id="scScope">' +
      '<optgroup label="' + esc(copy.scopeAllGroup) + '"><option value="all"' + sel('all', curScope) + '>' + esc(copy.overall) + '</option></optgroup>' +
      (projectOpts ? '<optgroup label="' + esc(copy.byProject) + '">' + projectOpts + '</optgroup>' : '') +
      (sessionOpts ? '<optgroup label="' + esc(copy.bySession) + '">' + sessionOpts + '</optgroup>' : '') +
      '</select>';

    // Section toggles. Default ON: cost, cache-hit, model (+ the token hero,
    // rhythm, badge). Optional: sessions, messages, composition, project.
    const check = (key: string, label: string, dflt: boolean): string =>
      '<label class="sc-check"><input type="checkbox" class="sc-sec" data-sec="' + key + '"' +
      (secOn(key, dflt) ? ' checked' : '') + '> ' + esc(label) + '</label>';
    const toggles =
      check('totalTokens', copy.totalTokens, true) +
      check('estimatedCost', copy.estimatedCost, true) +
      check('cacheEfficiency', copy.cacheHitRate, true) +
      check('topModel', copy.topModel, true) +
      check('sessions', copy.sessionCount, true) +
      check('tokenComposition', copy.tokenMix, true) +
      check('rhythm', copy.dailyPulse, true) +
      check('badge', copy.badge, true) +
      check('messages', copy.messageCount, false) +
      check('projectName', copy.projectName, false);
    const fullChecked = cfg?.fullNumbers ? ' checked' : '';
    const curTheme = cfg?.theme || 'claudeClassic';
    const themeSelect =
      '<select id="scTheme">' +
      '<option value="claudeClassic"' + sel('claudeClassic', curTheme) + '>' + esc(copy.claudeClassic) + '</option>' +
      '<option value="claudeCream"' + sel('claudeCream', curTheme) + '>' + esc(copy.claudeCream) + '</option>' +
      '<option value="auroraDark"' + sel('auroraDark', curTheme) + '>' + esc(copy.auroraDark) + '</option>' +
      '<option value="auto"' + sel('auto', curTheme) + '>' + esc(copy.autoTheme) + '</option>' +
      '</select>';

    const sections: Record<string, boolean> = {
      totalTokens: secOn('totalTokens', true),
      estimatedCost: secOn('estimatedCost', true),
      cacheEfficiency: secOn('cacheEfficiency', true),
      topModel: secOn('topModel', true),
      sessions: secOn('sessions', true),
      tokenComposition: secOn('tokenComposition', true),
      rhythm: secOn('rhythm', true),
      badge: secOn('badge', true),
      messages: secOn('messages', false),
      projectName: secOn('projectName', false),
    };
    const day = dayKeyInZone(now, I18n.getTimezone());
    const normalizedConfig = shareCardConfig({ range: curRange, scope: curScope, sections, theme: curTheme, fullNumbers: cfg?.fullNumbers });
    const configKey = JSON.stringify(normalizedConfig);
    const currency = JSON.stringify(I18n.getCurrencyDisplay());
    const cachedPreview = this.shareCardPreviewCache;
    let preview = cachedPreview?.records === this.allRecords &&
      cachedPreview.day === day && cachedPreview.timeZone === I18n.getTimezone() &&
      cachedPreview.locale === I18n.getLocale() &&
      cachedPreview.themeKind === vscode.window.activeColorTheme?.kind &&
      cachedPreview.configKey === configKey && cachedPreview.currency === currency
      ? cachedPreview.svg : undefined;
    if (!preview) {
      try {
        preview = this.buildShareCardSvgFor(curRange, curScope, sections, {
          fullNumbers: cfg?.fullNumbers,
          theme: curTheme as ShareCardTheme,
        });
        this.shareCardPreviewCache = {
          records: this.allRecords,
          day,
          timeZone: I18n.getTimezone(),
          locale: I18n.getLocale(),
          themeKind: vscode.window.activeColorTheme?.kind,
          svg: preview,
          configKey,
          previewId: randomBytes(12).toString('hex'),
          currency,
        };
      } catch {
        this.shareCardPreviewCache = undefined;
        preview = '<p class="table-hint">' + esc(copy.previewPending) + '</p>';
      }
    }

    return (
      '<section class="sharing-presentation claude-share-card-presentation" data-sharing-presentation="claudeShareCard"' +
      (selected === 'claudeShareCard' ? '' : ' hidden') + ' aria-labelledby="claudeShareCardHeading">' +
      '<h3 id="claudeShareCardHeading" class="sharing-presentation-title">' + esc(copy.claudeCardPresentation) + '</h3>' +
      '<p class="sharing-presentation-description">' + esc(copy.claudeCardPresentationDescription) + '</p>' +
      '<div class="combined-preview-toolbar"><strong>' + esc(combinedCopy.previewLabel) + '</strong></div>' +
      '<div class="share-preview sharing-artifact-preview" id="scPreview" data-preview-id="' + esc(this.shareCardPreviewCache?.previewId ?? '') + '" data-config-key="' + esc(configKey) + '" role="region" tabindex="0" aria-label="' +
      esc(copy.claudeCardPresentation + ' · ' + combinedCopy.previewLabel) + '">' + preview + '</div>' +
      '<div class="sc-config sharing-controls-panel" aria-label="' + esc(combinedCopy.settingsLabel) + '">' +
      '<h4>' + esc(combinedCopy.settingsLabel) + '</h4>' +
      '<div class="sc-grid">' +
      '<label class="sc-field"><span>' + esc(combinedCopy.rangeLabel) + '</span>' + rangeSelect + '</label>' +
      '<label class="sc-field"><span>' + esc(copy.scopeLabel) + '</span>' + scopeSelect + '</label>' +
      '<label class="sc-field"><span>' + esc(copy.themeLabel) + '</span>' + themeSelect + '</label>' +
      '</div>' +
      '<fieldset class="sc-checks"><legend class="sr-only">' + esc(copy.cardContentsLabel) + '</legend>' + toggles +
      '<label class="sc-check" title="' + esc(copy.fullNumbersHelp) + '"><input type="checkbox" id="scFull"' + fullChecked + '> ' + esc(copy.fullNumbers) + '</label>' +
      '</fieldset>' +
      '<div class="share-actions">' +
      '<button class="btn-primary btn-small" data-action="generateShareCard">' + esc(combinedCopy.updatePreview) + '</button>' +
      '<button id="scExportBtn" class="btn-secondary btn-small" data-action="exportShareCardConfigured">' + esc(combinedCopy.exportSvg) + '</button>' +
      '</div><p id="scPreviewStatus" class="table-hint" role="status" hidden></p></div></section>'
    );
  }

export function renderClaudeHeatmapPresentation(this: WebviewHost, selected: SharingTemplate): string {
    const copy = I18n.sharingWorkspace;
    const combinedCopy = combinedHeatmapUiCopy(I18n.getLocale());
    const day = dayKeyInZone(new Date(), I18n.getTimezone());
    const cachedPreview = this.claudeHeatmapPreviewCache;
    let svg = cachedPreview?.dailyRows === this.dailyDataForEveryDay &&
      cachedPreview.day === day && cachedPreview.timeZone === I18n.getTimezone() &&
      cachedPreview.locale === I18n.getLocale()
      ? cachedPreview.svg : undefined;
    if (!svg) {
      const daily = this.getClaudeDailyUsageMap(I18n.getTimezone());
      svg = renderHeatmapSvg(daily, {
        endDateISO: dayKeyInZone(new Date(), I18n.getTimezone()),
        locale: I18n.getLocale(),
        interactiveDates: true,
      });
      this.claudeHeatmapPreviewCache = {
        dailyRows: this.dailyDataForEveryDay,
        day,
        timeZone: I18n.getTimezone(),
        locale: I18n.getLocale(),
        svg,
      };
    }
    return '<section class="sharing-presentation claude-heatmap-presentation" data-sharing-presentation="claudeHeatmap"' +
      (selected === 'claudeHeatmap' ? '' : ' hidden') + ' aria-labelledby="claudeHeatmapHeading">' +
      '<h3 id="claudeHeatmapHeading" class="sharing-presentation-title">' + this.escapeHtml(copy.claudeHeatmapPresentation) + '</h3>' +
      '<p class="sharing-presentation-description">' + this.escapeHtml(copy.claudeHeatmapPresentationDescription) + '</p>' +
      '<div class="combined-preview-toolbar"><strong>' + this.escapeHtml(combinedCopy.previewLabel) + '</strong></div>' +
      '<div id="claudeHeatmapPreview" class="heatmap-svg combined-heatmap-preview sharing-artifact-preview" role="region" tabindex="0" aria-label="' +
      this.escapeHtml(copy.claudeHeatmapPresentation + ' · ' + combinedCopy.previewLabel) + '">' + svg + '</div>' +
      '<p class="combined-activity-disclaimer">' + this.escapeHtml(copy.claudeHeatmapDisclaimer) + '</p>' +
      '<div class="sharing-controls-panel claude-heatmap-actions" aria-label="' + this.escapeHtml(combinedCopy.settingsLabel) + '">' +
      '<div class="share-actions">' +
      '<button class="btn-secondary btn-small" data-action="exportHeatmap">' + this.escapeHtml(combinedCopy.exportSvg) + '</button>' +
      '<button class="btn-secondary btn-small" data-action="publishHeatmap">' + this.escapeHtml(copy.publishGitHub) + '</button>' +
      '</div></div></section>';
  }
