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
  defaultAnnualCardOptions,
  formatAnnualCurrency,
  formatAnnualTokens,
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

function rhythm(review: AnnualReview, peak: number, locale: string, copy: AnnualReviewCopy, heading: string): string {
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
  return '<div class="annual-chart">' + heading + '<ol class="annual-bars">' + bars.join('') + '</ol><p>' + escape(copy.explore) +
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
): string {
  if (!profile) return '';
  const items: { value: string; label: string; note?: string }[] = [
    { value: formatAnnualTokens(profile.totalProcessedTokens), label: copy.tokensProcessed },
  ];
  if (profile.overallCacheHitRate !== null) {
    items.push({
      value: `${Math.round(profile.overallCacheHitRate * 100)}%`,
      label: copy.cacheHit,
    });
  }
  if (profile.totalEstimateUSD !== null) {
    items.push({
      value: formatAnnualCurrency(profile.totalEstimateUSD, profile.currencyCode, locale),
      label: copy.apiEquivalentShort,
      note: copy.estimateNotBilled,
    });
  }
  if (profile.longestStreak >= 2) {
    items.push({ value: `${profile.longestStreak}d`, label: copy.bestStreak });
  }
  const cards = items.map(item =>
    `<div class="annual-kpi"><strong>${escape(item.value)}</strong><span>${escape(item.label)}</span>` +
    (item.note ? `<small>${escape(item.note)}</small>` : '') + '</div>',
  ).join('');
  const retention = profile.coverage === 'partial'
    ? `<p class="annual-retention">${escape(copy.partialRetentionHint)}</p>`
    : '';
  return `<div class="annual-kpi-grid">${cards}</div>${retention}`;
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

  const opt = (attr: string, label: string, checked: boolean, scope: string, hidden = false) =>
    `<label class="annual-opt" data-annual-opt-scope="${scope}"${hidden ? ' hidden' : ''}>` +
    `<input type="checkbox" data-annual="${attr}"${checked ? ' checked' : ''}> ${escape(label)}</label>`;

  const toggles = [
    hasEstimate ? opt('opt-estimate', copy.showEstimate, defaults.showEstimate, 'estimate') : '',
    opt('opt-tools', copy.showToolsAndModels, defaults.showToolsAndModels, 'rich'),
    (hasPeaks || canAnonymousHighlight)
      ? opt('peaks', copy.includePeaks, defaults.showPeakMonths, canAnonymousHighlight ? 'peaks-all' : 'peaks-rich')
      : '',
    hasMilestones ? opt('opt-milestones', copy.showMilestones, defaults.showMilestones, 'rich') : '',
    opt('opt-attribution', copy.showAttribution, defaults.showAttribution, 'rich'),
  ].filter(Boolean).join('');

  return `<div class="annual-controls">
    <div class="annual-control-row" role="group" aria-label="${escape(copy.layoutLabel)}">
      <span class="annual-control-label">${escape(copy.layoutLabel)}</span>
      <div class="annual-chip-group">${layoutButtons}</div>
    </div>
    <div class="annual-control-row" data-annual-theme-row role="group" aria-label="${escape(copy.themeLabel)}">
      <span class="annual-control-label">${escape(copy.themeLabel)}</span>
      <div class="annual-chip-group">${themeButtons}</div>
    </div>
    <div class="annual-toggles">${toggles}</div>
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
): string {
  const title = (text: string) => '<h3>' + escape(text) + '</h3>';
  const note = (text: string) => '<p>' + escape(text) + '</p>';
  const value = (n: number) => '<strong class="annual-number">' + n + '</strong>';
  switch (item.kind) {
    case 'opening':
      return title(copy.opening) + value(item.activeDays) + '<b>' + escape(copy.activeDays) + '</b>' +
        renderOpeningHighlights(profile, copy, locale) + note(copy.union);
    case 'rhythm': {
      const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
      const peaks = item.months.map(m => month.format(Date.UTC(review.year, m - 1, 1)));
      const heading = title(copy.rhythm) + '<strong class="annual-months">' + escape(peaks.join(' · ')) +
        '</strong>' + note(copy.activeDays + ' · ' + item.activeDays);
      return rhythm(review, item.activeDays, locale, copy, heading);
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
      return title(copy.change) + blocks.join('') + note(copy.byDays);
    }
    case 'sameDay':
      return title(copy.sameDay) + value(item.days) + note(copy.sameDayHint);
    case 'preview':
      return title(copy.preview) + note(copy.privacy) +
        renderPreviewControls(profile, copy, defaults, canAnonymousHighlight) +
        `<div class="annual-card" data-annual-layout-active="${defaults.layout}">${svg}</div>`;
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
  const header = controls(review.year, years, copy) +
    '<p class="annual-coverage">' + escape(cutoff + coverage + copy.local) + '</p>';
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
  const stories = chapters.map((item, i) =>
    `<section data-annual-chapter="${item.kind}"${i ? ' hidden' : ''}>${story(item, review, profile, copy, locale, svg, defaultOptions, canAnonymousHighlight)}</section>`).join('');
  const button = (name: string, text: string, attrs = 'class="btn-secondary"') =>
    `<button type="button" data-annual="${name}" ${attrs}>${escape(text)}</button>`;
  const html = header + `
    <div class="annual-progress" role="progressbar" aria-label="${escape(copy.progress)}"
      aria-valuemin="1" aria-valuemax="${chapters.length}" aria-valuenow="1">
      ${chapters.map(() => '<i></i>').join('')}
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
      data-copied="${escape(copy.copied)}" data-copy-failed="${escape(copy.copyFailed)}"></div>
    <p class="annual-rate-row" hidden>${escape(copy.ratePrompt)} <button type="button" class="annual-rate-link" data-annual="rate">${escape(copy.rateLink)}</button></p></div>`;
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
