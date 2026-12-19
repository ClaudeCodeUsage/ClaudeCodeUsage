import type { AnnualReviewCopy } from '../i18n';
import type { UsageProvider } from '../providers/providerTypes';
import { escapeSvgAttribute as escape } from '../svgEscape';
import { buildAnnualReview } from './aggregate';
import { renderAnnualCard } from './card';
import { selectAnnualChapters, type AnnualChapter } from './chapters';
import {
  ANNUAL_CARD_LAYOUTS,
  ANNUAL_CARD_THEMES,
  buildAnnualMarkdown,
  buildAnnualProfile,
  DEFAULT_ANNUAL_ACHIEVEMENT_BADGES,
  defaultAnnualCardOptions,
  formatAnnualCount,
  formatAnnualCurrency,
  formatAnnualTokens,
  formatPeakDayShort,
  MAX_ANNUAL_ACHIEVEMENT_BADGES,
  providerDisplayName,
} from './profile';
import { renderAnnualShowcaseCard } from './showcaseCard';
import type {
  AnnualCardLayout,
  AnnualCardOptions,
  AnnualCardTheme,
  AnnualInput,
  AnnualProfile,
  AnnualReview,
} from './types';

const families = {
  sonnet: 'Sonnet', opus: 'Opus', haiku: 'Haiku', fable: 'Fable',
  'gemini-neon': 'Gemini Neon', 'gemini-pro': 'Gemini Pro', 'gemini-flash': 'Gemini Flash',
};

export function annualReviewButton(copy: AnnualReviewCopy): string {
  return `<button type="button" class="btn-secondary btn-small" data-action="openAnnualReview">${escape(copy.title)}</button>`;
}

function controls(year: number, years: number[], copy: AnnualReviewCopy): string {
  const options = years.map(value =>
    `<option value="${value}"${value === year ? ' selected' : ''}>${value}</option>`).join('');
  return `<div class="annual-top">
    <h2 id="annual-title">${escape(copy.title)}</h2>
    <select id="annual-year" aria-label="${escape(copy.year)}">${options}</select>
    <button type="button" class="btn-secondary" data-annual="close" aria-label="${escape(copy.close)}">×</button>
  </div>`;
}

function renderWeekdaySummary(profile: AnnualProfile | null, copy: AnnualReviewCopy, locale: string): string {
  if (!profile) return '';
  const labels = /^zh/i.test(locale)
    ? ['一', '二', '三', '四', '五', '六', '日']
    : /^ja/i.test(locale)
      ? ['月', '火', '水', '木', '金', '土', '日']
      : /^ko/i.test(locale)
        ? ['월', '화', '수', '목', '금', '토', '일']
        : Array.from({ length: 7 }, (_, i) =>
            new Intl.DateTimeFormat(locale, { weekday: 'narrow', timeZone: 'UTC' }).format(Date.UTC(2026, 0, 5 + i)));
  const maxVal = Math.max(1, ...profile.weekdayActiveDays);
  const tiedCount = profile.weekdayActiveDays.filter(v => v === maxVal && v > 0).length;
  const bars = profile.weekdayActiveDays.map((count, i) => {
    const pct = count > 0 ? Math.max(12, Math.round((count / maxVal) * 100)) : 6;
    const cls = count > 0 && count === maxVal && tiedCount <= 4 ? ' class="annual-weekday-top"' : '';
    return `<li${cls}><span class="annual-weekday-bar" style="height:${pct}%"></span><span class="annual-weekday-tick">${escape(labels[i])}</span></li>`;
  }).join('');
  const split = `${copy.weekdayShort} ${profile.weekdaySharePercent}% · ${copy.weekendShort} ${profile.weekendSharePercent}%`;
  const peakNote = profile.peakDay
    ? ` · ${copy.peakDay}: ${formatAnnualTokens(profile.peakDay.tokens)} (${formatPeakDayShort(profile.peakDay.day, locale)})`
    : '';
  return `<div class="annual-weekday-box">` +
    `<div class="annual-weekday-head"><span>${escape(copy.weekdayPattern)}</span><span>${escape(split + peakNote)}</span></div>` +
    `<ol class="annual-weekday-bars">${bars}</ol></div>`;
}

function rhythm(
  review: AnnualReview,
  profile: AnnualProfile | null,
  peak: number,
  locale: string,
  copy: AnnualReviewCopy,
  heading: string,
): string {
  const full = new Intl.DateTimeFormat(locale, { month: 'long', timeZone: 'UTC' });
  const short = new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric', timeZone: 'UTC' });
  const bars: string[] = [];
  const details: string[] = [];
  const end = Number(review.throughDay.slice(5, 7));
  for (let month = 1; month <= end; month++) {
    const dates = review.activeDatesByMonth[month];
    const label = escape(full.format(Date.UTC(review.year, month - 1, 1)));
    // Missing months are neither buttons nor measured zeroes.
    if (!dates?.length) {
      bars.push(`<li><span class="annual-tick">${month}</span></li>`);
      continue;
    }
    const count = dates.length;
    bars.push(`<li${count === peak ? ' class="annual-peak"' : ''}>
      <button type="button" data-month="${month}" data-annual="month"
        aria-label="${label} · ${escape(copy.activeDays)} · ${count}">
        <span class="annual-bar" style="height:${count / peak * 100}%"><b>${count}</b></span>
        <span class="annual-tick">${month}</span>
      </button></li>`);
    const rows = dates.map(({ day, tools }) => {
      const text = short.format(Date.UTC(review.year, month - 1, Number(day.slice(8))));
      return `<li><time datetime="${day}">${escape(text)}</time><span>${escape(copy.tools)} · ${tools}</span></li>`;
    });
    details.push(`<div data-annual-dates="${month}" hidden>
      <button type="button" class="btn-secondary" data-annual="back">← ${escape(copy.backToRhythm)}</button>
      <h3>${label} · ${escape(copy.observedDates)} · ${count}</h3>
      <ol class="annual-dates">${rows.join('')}</ol></div>`);
  }
  return '<div class="annual-chart">' + heading + '<ol class="annual-bars">' + bars.join('') + '</ol>' +
    renderWeekdaySummary(profile, copy, locale) + '<p>' + escape(copy.explore) +
    '</p></div>' + details.join('');
}

function themeLabel(theme: AnnualCardTheme, copy: AnnualReviewCopy): string {
  if (theme === 'editorial') return copy.themeEditorial;
  if (theme === 'aurora') return copy.themeAurora;
  return copy.themeTelemetry;
}

function layoutLabel(layout: AnnualCardLayout, copy: AnnualReviewCopy): string {
  if (layout === 'engineering') return copy.layoutEngineering;
  if (layout === 'github') return copy.layoutGithub;
  if (layout === 'anonymous') return copy.layoutAnonymous;
  return copy.layoutPortrait;
}

function renderOpeningHighlights(
  profile: AnnualProfile | null,
  copy: AnnualReviewCopy,
  locale: string,
  hasClaudeSource: boolean,
  hasRebuildBanner: boolean,
  hasModelChapter: boolean,
): string {
  if (!profile) return '';
  const cacheNote = profile.overallCacheHitRate !== null
    ? `${Math.round(profile.overallCacheHitRate * 100)}% ${copy.cacheHit}`
    : undefined;
  const items: { value: string; label: string; note?: string }[] = [
    {
      value: formatAnnualTokens(profile.totalProcessedTokens),
      label: copy.tokensProcessed,
      ...(cacheNote ? { note: cacheNote } : {}),
    },
  ];
  if (profile.totalEstimateUSD !== null) {
    items.push({
      value: formatAnnualCurrency(profile.totalEstimateUSD, profile.currencyCode, locale),
      label: copy.apiEquivalentShort,
      note: copy.estimateNotBilled,
    });
  }
  if (profile.totalSessions !== null && profile.totalSessions > 0) {
    items.push({
      value: formatAnnualCount(profile.totalSessions, locale),
      label: copy.sessionsLabel,
      note: `${formatAnnualTokens(profile.avgTokensPerActiveDay)} / d`,
    });
  } else if (profile.longestStreak >= 2) {
    items.push({ value: `${profile.longestStreak}d`, label: copy.bestStreak });
  }
  if (profile.peakDay) {
    items.push({
      value: formatAnnualTokens(profile.peakDay.tokens),
      label: copy.peakDay,
      note: formatPeakDayShort(profile.peakDay.day, locale),
    });
  }
  const cards = items.map(item =>
    `<div class="annual-kpi"><strong>${escape(item.value)}</strong><span>${escape(item.label)}</span>` +
    (item.note ? `<small>${escape(item.note)}</small>` : '') + '</div>',
  ).join('');

  const providerList = profile.providers.length >= 2
    ? `<ul class="annual-provider-list">${profile.providers.map(pr => {
        const meta: string[] = [
          `${formatAnnualTokens(pr.processedTokens)} (${pr.sharePercent}%)`,
          `${pr.activeDays}d`,
        ];
        if (pr.cacheHitRate !== null) meta.push(`${Math.round(pr.cacheHitRate * 100)}% ${copy.cacheShort}`);
        if (pr.estimateUSD !== null) meta.push(formatAnnualCurrency(pr.estimateUSD, profile.currencyCode, locale));
        return `<li><strong>${escape(providerDisplayName(pr.provider))}</strong><span>${escape(meta.join(' · '))}</span></li>`;
      }).join('')}</ul>`
    : '';

  const modelSummary = !hasModelChapter && profile.modelRoster.length > 0
    ? `<ul class="annual-provider-list">${profile.modelRoster.map(entry =>
        `<li><strong>${escape(providerDisplayName(entry.provider))}</strong>` +
        `<span>${escape(entry.models.map(m => `${m.label} (${m.sharePercent}%)`).join(' · '))}</span></li>`,
      ).join('')}</ul>`
    : '';

  const badgeHighlights = profile.achievements.length > 0
    ? `<ul class="annual-depth-chips">${profile.achievements.slice(0, DEFAULT_ANNUAL_ACHIEVEMENT_BADGES).map(b =>
        `<li>★ ${escape(b.title)} · ${escape(b.rank)}</li>`,
      ).join('')}</ul>`
    : '';

  const retention = profile.coverage === 'partial' && hasClaudeSource && !hasRebuildBanner
    ? `<p class="annual-retention">${escape(copy.partialRetentionHint)}</p>`
    : '';
  return `<div class="annual-kpi-grid">${cards}</div>${providerList}${modelSummary}${badgeHighlights}${retention}`;
}

function renderDepthSummary(profile: AnnualProfile | null, copy: AnnualReviewCopy, locale: string): string {
  if (!profile) return '';
  const chips: string[] = [];
  for (const eff of profile.codexEfforts.slice(0, 4)) {
    chips.push(`${eff.key.toUpperCase()} ${eff.sharePercent}%`);
  }
  if (profile.codexSubagentShare !== null) {
    chips.push(`${copy.subagentShare} ${Math.round(profile.codexSubagentShare * 100)}%`);
  }
  if (profile.codexToolCalls > 0) {
    chips.push(`${formatAnnualCount(profile.codexToolCalls, locale)} ${copy.toolCallsLabel}`);
  }
  if (profile.codexTaskCompletes > 0) {
    chips.push(`${formatAnnualCount(profile.codexTaskCompletes, locale)} ${copy.tasksLabel}`);
  }
  if (profile.antigravityTurns > 0) {
    chips.push(`${formatAnnualCount(profile.antigravityTurns, locale)} ${copy.turnsLabel}`);
  }
  if (profile.milestonesCount > 0) {
    chips.push(`${profile.milestonesCount} ${copy.milestones}`);
  }
  if (!chips.length) return '';
  return `<ul class="annual-depth-chips">${chips.map(c => `<li>${escape(c)}</li>`).join('')}</ul>`;
}

function renderPreviewControls(
  profile: AnnualProfile | null,
  copy: AnnualReviewCopy,
  defaults: AnnualCardOptions,
  canAnonymousHighlight: boolean,
): string {
  const themeButtons = ANNUAL_CARD_THEMES.map(theme =>
    `<button type="button" class="btn-secondary annual-chip" data-annual="theme" data-annual-theme="${theme}" aria-pressed="${theme === defaults.theme ? 'true' : 'false'}">${escape(themeLabel(theme, copy))}</button>`,
  ).join('');
  const layoutButtons = ANNUAL_CARD_LAYOUTS.map(layout =>
    `<button type="button" class="btn-secondary annual-chip" data-annual="layout" data-annual-layout="${layout}" aria-pressed="${layout === defaults.layout ? 'true' : 'false'}">${escape(layoutLabel(layout, copy))}</button>`,
  ).join('');

  const hasEstimate = profile !== null && profile.totalEstimateUSD !== null;
  const hasPeaks = profile !== null && profile.peakMonths.length > 0;
  const hasMilestones = profile !== null && profile.milestonesCount > 0;
  const achievements = profile?.achievements ?? [];
  const hasAchievements = achievements.length > 0;

  const providerRow = profile && profile.providers.length >= 2
    ? `<div class="annual-control-row" data-annual-opt-scope="rich" role="group" aria-label="${escape(copy.providersLabel)}">
        <span class="annual-control-label">${escape(copy.providersLabel)}</span>
        <div class="annual-chip-group">${profile.providers.map(pr =>
          `<button type="button" class="btn-secondary annual-chip" data-annual="provider" data-annual-provider="${pr.provider}" aria-pressed="true">${escape(providerDisplayName(pr.provider))}</button>`,
        ).join('')}</div>
      </div>`
    : '';

  const customTitleRow = `<div class="annual-control-row" data-annual-opt-scope="rich">
      <label class="annual-control-label" for="annual-custom-title">${escape(copy.customTitleLabel)}</label>
      <input id="annual-custom-title" type="text" class="annual-text-input" data-annual="custom-title" maxlength="32" placeholder="${escape(copy.customTitlePlaceholder)}">
    </div>`;

  const opt = (attr: string, label: string, checked: boolean, scope: string, hidden = false) =>
    `<label class="annual-opt" data-annual-opt-scope="${scope}"${hidden ? ' hidden' : ''}>` +
    `<input type="checkbox" data-annual="${attr}"${checked ? ' checked' : ''}> ${escape(label)}</label>`;

  const toggles = [
    hasEstimate ? opt('opt-estimate', copy.showEstimate, defaults.showEstimate, 'estimate') : '',
    opt('opt-tools', copy.showToolsAndModels, defaults.showToolsAndModels, 'rich'),
    opt('opt-records', copy.showRecords, defaults.showRecords, 'rich'),
    opt('opt-weekday', copy.showWeekdayCadence, defaults.showWeekdayCadence, 'rich'),
    opt('opt-depth', copy.showWorkflowDepth, defaults.showWorkflowDepth, 'rich'),
    (hasPeaks || canAnonymousHighlight)
      ? opt('peaks', copy.includePeaks, defaults.showPeakMonths, canAnonymousHighlight ? 'peaks-all' : 'peaks-rich')
      : '',
    hasMilestones ? opt('opt-milestones', copy.showMilestones, defaults.showMilestones, 'rich') : '',
    hasAchievements ? opt('opt-achievements', copy.showAchievements, defaults.showAchievements, 'rich') : '',
    opt('opt-attribution', copy.showAttribution, defaults.showAttribution, 'rich'),
  ].filter(Boolean).join('');

  const defaultSelectedCount = Math.min(DEFAULT_ANNUAL_ACHIEVEMENT_BADGES, achievements.length);
  const achievementPicker = hasAchievements
    ? `<div class="annual-achievement-picker" data-annual-achievement-picker data-annual-opt-scope="rich">
        <div class="annual-achievement-picker-head">
          <span class="annual-control-label">${escape(copy.chooseAchievements)}</span>
          <span class="annual-achievement-count" data-annual-achievement-count>${defaultSelectedCount}/${MAX_ANNUAL_ACHIEVEMENT_BADGES}</span>
        </div>
        <div class="annual-achievement-list">${achievements.map((badge, idx) =>
          `<label class="annual-achievement-pill" data-annual-achievement-money="${badge.isMoney ? 'true' : 'false'}">` +
          `<input type="checkbox" data-annual="achievement-choice" data-annual-achievement="${escape(badge.id)}"${idx < defaultSelectedCount ? ' checked' : ''}>` +
          `<span>★ ${escape(badge.title)}</span><small>${escape(badge.rank)}</small></label>`,
        ).join('')}</div>
      </div>`
    : '';

  return `<div class="annual-controls">
    <div class="annual-control-row" role="group" aria-label="${escape(copy.layoutLabel)}">
      <span class="annual-control-label">${escape(copy.layoutLabel)}</span>
      <div class="annual-chip-group">${layoutButtons}</div>
    </div>
    <div class="annual-control-row" data-annual-theme-row role="group" aria-label="${escape(copy.themeLabel)}">
      <span class="annual-control-label">${escape(copy.themeLabel)}</span>
      <div class="annual-chip-group">${themeButtons}</div>
    </div>
    ${providerRow}
    ${customTitleRow}
    <div class="annual-toggles">${toggles}</div>
    ${achievementPicker}
  </div>`;
}

function story(
  item: AnnualChapter,
  review: AnnualReview,
  profile: AnnualProfile | null,
  copy: AnnualReviewCopy,
  locale: string,
  svg: string,
  defaults: AnnualCardOptions,
  canAnonymousHighlight: boolean,
  hasClaudeSource: boolean,
  hasRebuildBanner: boolean,
  hasModelChapter: boolean,
): string {
  const title = (text: string) => '<h3>' + escape(text) + '</h3>';
  const note = (text: string) => '<p>' + escape(text) + '</p>';
  const value = (n: number) => '<strong class="annual-number">' + n + '</strong>';
  switch (item.kind) {
    case 'opening':
      return title(copy.opening) + value(item.activeDays) + '<b>' + escape(copy.activeDays) + '</b>' +
        renderOpeningHighlights(profile, copy, locale, hasClaudeSource, hasRebuildBanner, hasModelChapter) + note(copy.union);
    case 'rhythm': {
      const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
      const peaks = item.months.map(m => month.format(Date.UTC(review.year, m - 1, 1)));
      const heading = title(copy.rhythm) + '<strong class="annual-months">' + escape(peaks.join(' · ')) +
        '</strong>' + note(copy.activeDays + ' · ' + item.activeDays);
      return rhythm(review, profile, item.activeDays, locale, copy, heading);
    }
    case 'modelChange': {
      const blocks = item.changes.map(change => {
        const half = (label: string, leader: typeof change.firstHalf) =>
          `<div><dt>${escape(label)}</dt><dd>${families[leader.family]}</dd>
          <dd>${escape(copy.activeDays)} · ${leader.activeDays}</dd></div>`;
        return `<h4>${change.provider === 'claude' ? 'Claude' : 'Antigravity'}</h4>
          <dl class="annual-models">${half(copy.firstHalf, change.firstHalf)}${half(copy.secondHalf, change.secondHalf)}</dl>`;
      });
      const codexShift = profile?.modelShifts.find(s => s.provider === 'codex');
      if (codexShift) {
        blocks.push(
          `<h4>${providerDisplayName('codex')}</h4>` +
          `<dl class="annual-models"><div><dt>${escape(copy.firstHalf)}</dt><dd>${escape(codexShift.firstHalf)}</dd></div>` +
          `<div><dt>${escape(copy.secondHalf)}</dt><dd>${escape(codexShift.secondHalf)}</dd></div></dl>`,
        );
      }
      const rosterHtml = profile?.modelRoster.length
        ? `<ul class="annual-provider-list">${profile.modelRoster.map(entry =>
            `<li><strong>${escape(providerDisplayName(entry.provider))}</strong>` +
            `<span>${escape(entry.models.map(m => `${m.label} (${m.sharePercent}%)`).join(' · '))}</span></li>`,
          ).join('')}</ul>`
        : '';
      return title(copy.change) + blocks.join('') + rosterHtml + note(copy.byDays);
    }
    case 'sameDay':
      return title(copy.sameDay) + value(item.days) + renderDepthSummary(profile, copy, locale) + note(copy.sameDayHint);
    case 'preview':
      return title(copy.preview) + note(copy.privacy) +
        renderPreviewControls(profile, copy, defaults, canAnonymousHighlight) +
        `<div class="annual-preview-toolbar"><button type="button" class="btn-secondary annual-chip" data-annual="zoom" data-zoom-fit="${escape(copy.zoomFit)}" data-zoom-actual="${escape(copy.zoomActual)}" aria-pressed="false">${escape(copy.zoomActual)}</button></div>` +
        `<div class="annual-card" data-annual-layout-active="${defaults.layout}" data-annual-zoom="fit">${svg}</div>` +
        `<p class="annual-rate-row">${escape(copy.ratePrompt)} <button type="button" class="annual-rate-link" data-annual="rate">${escape(copy.rateLink)}</button></p>`;
  }
}

export function annualError(year: number, years: number[], copy: AnnualReviewCopy): string {
  return controls(year, years, copy) + `<p role="alert">${escape(copy.failed)}</p>
    <button type="button" data-annual="retry">${escape(copy.retry)}</button>`;
}

/** Build once per view. Keep exact host-authored SVG bytes and pure option renderers. */
export function annualSurface(input: AnnualInput, years: number[], copy: AnnualReviewCopy, locale = 'en',
  observed: ReadonlySet<UsageProvider> = new Set()) {
  const review = buildAnnualReview(input);
  const profile = buildAnnualProfile(input, review);
  const chapters = selectAnnualChapters(review);
  const cutoff = review.yearToDate ? copy.through.replace('{date}', review.throughDay) + ' · ' : '';
  const coverage = review.coverage === 'partial' ? copy.partial + ' · ' : '';
  const rebuildDetails = (input.rebuildStatus ?? []).map(item => {
    const label = providerDisplayName(item.provider);
    return item.scanned !== undefined && item.total !== undefined
      ? `${label} ${item.scanned}/${item.total}`
      : label;
  });
  const rebuildBanner = rebuildDetails.length > 0
    ? `<div class="annual-rebuild-banner" role="status"><span>${escape(copy.rebuilding)} (${escape(rebuildDetails.join(' · '))})</span>` +
      `<button type="button" class="btn-secondary annual-chip" data-annual="refresh">↻ ${escape(copy.refreshNow)}</button></div>`
    : '';
  const header = controls(review.year, years, copy) +
    '<p class="annual-coverage">' + escape(cutoff + coverage + copy.local) + '</p>' + rebuildBanner;
  const activeProviders = (Object.keys(review.providers) as UsageProvider[]).filter(key => review.providers[key]?.activeDays);
  if (!chapters.length || !profile) {
    // Only the validated day rows can confirm a disappearance. A missing
    // provider or a rejected row leaves the old observation unresolved.
    const pending = [...observed].some(key => !review.providers[key]) ||
      Object.values(review.providers).some(row => row.coverage !== 'complete');
    const empty = pending ? 'rebuilding' : observed.size ? 'removed' : 'empty';
    const retry = empty === 'rebuilding'
      ? `<button type="button" data-annual="retry">${escape(copy.retry)}</button>` : '';
    return {
      html: header + '<p role="status">' + escape(copy[empty]) + '</p>' + retry,
      svg: undefined,
      activeProviders,
    };
  }
  const last = chapters[chapters.length - 1];
  const defaultOptions = defaultAnnualCardOptions(input.defaultTheme ?? 'telemetry');
  const rhythmChapter = chapters.find(chapter => chapter.kind === 'rhythm');
  const hasModelChapter = chapters.some(chapter => chapter.kind === 'modelChange');
  const hasClaudeSource = Boolean(review.providers.claude);
  const canAnonymousHighlight = last.kind === 'preview' && last.card.coverage === 'complete' && !!rhythmChapter;
  const highlight = canAnonymousHighlight && last.kind === 'preview' && rhythmChapter
    ? () => renderAnnualCard(last.card, copy, { months: rhythmChapter.months, locale })
    : undefined;
  const renderCard = (options: AnnualCardOptions): string | undefined => {
    if (options.layout === 'anonymous') {
      if (last.kind !== 'preview') return undefined;
      if (options.showPeakMonths) {
        return highlight?.();
      }
      return renderAnnualCard(last.card, copy);
    }
    return renderAnnualShowcaseCard(profile, copy, options, locale);
  };
  const markdown = (options: AnnualCardOptions): string => buildAnnualMarkdown(profile, copy, options, locale);
  const svg = renderCard(defaultOptions) ?? '';
  const chapterLabel = (kind: AnnualChapter['kind']): string => {
    if (kind === 'opening') return copy.opening;
    if (kind === 'rhythm') return copy.rhythm;
    if (kind === 'modelChange') return copy.change;
    if (kind === 'sameDay') return copy.sameDay;
    return copy.preview;
  };
  const stories = chapters.map((item, i) =>
    `<section data-annual-chapter="${item.kind}"${i ? ' hidden' : ''}>${story(item, review, profile, copy, locale, svg, defaultOptions, canAnonymousHighlight, hasClaudeSource, rebuildDetails.length > 0, hasModelChapter)}</section>`).join('');
  const button = (name: string, text: string, attrs = 'class="btn-secondary"') =>
    `<button type="button" data-annual="${name}" ${attrs}>${escape(text)}</button>`;
  const html = header + `
    <div class="annual-progress" role="progressbar" aria-label="${escape(copy.progress)}"
      aria-valuemin="1" aria-valuemax="${chapters.length}" aria-valuenow="1">
      ${chapters.map(() => '<i></i>').join('')}
    </div>
    <div class="annual-stepper" role="group" aria-label="${escape(copy.progress)}">
      ${chapters.map((item, i) =>
        `<button type="button" class="annual-step" data-annual="step" data-annual-step="${i}" aria-current="${i === 0 ? 'step' : 'false'}">${escape(chapterLabel(item.kind))}</button>`,
      ).join('')}
    </div>
    <div class="annual-stories" aria-live="polite" aria-atomic="true">${stories}</div>
    <div class="annual-footer"><div class="annual-actions">
      ${button('previous', copy.previous)}
      ${button('next', copy.next, '')}
      ${button('preview', copy.preview)}
      ${button('savePng', copy.savePng, 'hidden disabled')}
      ${button('copyPng', copy.copyPng, 'class="btn-secondary" hidden disabled')}
      ${button('save', copy.save, 'class="btn-secondary" hidden disabled')}
      ${button('copyMarkdown', copy.copyMarkdown, 'class="btn-secondary" hidden disabled')}
    </div>
    <div role="status" class="annual-status" data-saving="${escape(copy.saving)}" data-saved="${escape(copy.saved)}"
      data-cancelled="${escape(copy.cancelled)}" data-busy="${escape(copy.busy)}"
      data-stale="${escape(copy.stale)}" data-failed="${escape(copy.saveFailed)}"
      data-copied="${escape(copy.copied)}" data-copy-failed="${escape(copy.copyFailed)}"></div></div>`;
  return {
    html,
    svg,
    highlight,
    profile,
    defaultOptions,
    renderCard,
    markdown,
    activeProviders,
  };
}
