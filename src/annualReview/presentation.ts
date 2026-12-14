import type { AnnualReviewCopy } from '../i18n';
import type { UsageProvider } from '../providers/providerTypes';
import { escapeSvgAttribute as escape } from '../svgEscape';
import { buildAnnualReview } from './aggregate';
import { renderAnnualCard } from './card';
import { selectAnnualChapters, type AnnualChapter } from './chapters';
import type { AnnualInput, AnnualReview } from './types';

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

function story(item: AnnualChapter, review: AnnualReview, copy: AnnualReviewCopy, locale: string,
  svg: string, canHighlight: boolean): string {
  const title = (text: string) => '<h3>' + escape(text) + '</h3>';
  const note = (text: string) => '<p>' + escape(text) + '</p>';
  const value = (n: number) => '<strong class="annual-number">' + n + '</strong>';
  switch (item.kind) {
    case 'opening':
      return title(copy.opening) + value(item.activeDays) + '<b>' + escape(copy.activeDays) + '</b>' + note(copy.union);
    case 'rhythm': {
      const month = new Intl.DateTimeFormat(locale, { month: 'short', timeZone: 'UTC' });
      const peaks = item.months.map(m => month.format(Date.UTC(review.year, m - 1, 1)));
      const heading = title(copy.rhythm) + '<strong class="annual-months">' + escape(peaks.join(' · ')) +
        '</strong>' + note(copy.activeDays + ' · ' + item.activeDays);
      return rhythm(review, item.activeDays, locale, copy, heading);
    }
    case 'modelChange':
      return title(copy.change) + item.changes.map(change => {
        const half = (label: string, leader: typeof change.firstHalf) =>
          `<div><dt>${escape(label)}</dt><dd>${families[leader.family]}</dd>
          <dd>${escape(copy.activeDays)} · ${leader.activeDays}</dd></div>`;
        return `<h4>${change.provider === 'claude' ? 'Claude' : 'Antigravity'}</h4>
          <dl class="annual-models">${half(copy.firstHalf, change.firstHalf)}${half(copy.secondHalf, change.secondHalf)}</dl>`;
      }).join('') + note(copy.byDays);
    case 'sameDay':
      return title(copy.sameDay) + value(item.days) + note(copy.sameDayHint);
    case 'preview':
      return title(copy.preview) + note(copy.privacy) +
        (canHighlight ? `<label class="annual-opt"><input type="checkbox" data-annual="peaks"> ${escape(copy.includePeaks)}</label>` : '') +
        '<div class="annual-card">' + svg + '</div>';
  }
}

export function annualError(year: number, years: number[], copy: AnnualReviewCopy): string {
  return controls(year, years, copy) + `<p role="alert">${escape(copy.failed)}</p>
    <button type="button" data-annual="retry">${escape(copy.retry)}</button>`;
}

/** Build once per view. Keep the exact anonymous SVG bytes in the host. */
export function annualSurface(input: AnnualInput, years: number[], copy: AnnualReviewCopy, locale = 'en',
  observed: ReadonlySet<UsageProvider> = new Set()) {
  const review = buildAnnualReview(input);
  const chapters = selectAnnualChapters(review);
  const cutoff = review.yearToDate ? copy.through.replace('{date}', review.throughDay) + ' · ' : '';
  const coverage = review.coverage === 'partial' ? copy.partial + ' · ' : '';
  const header = controls(review.year, years, copy) +
    '<p class="annual-coverage">' + escape(cutoff + coverage + copy.local) + '</p>';
  const activeProviders = (Object.keys(review.providers) as UsageProvider[]).filter(key => review.providers[key]?.activeDays);
  if (!chapters.length) {
    // Only the validated day rows can confirm a disappearance. A missing
    // provider or a rejected row leaves the old observation unresolved.
    const pending = [...observed].some(key => !review.providers[key]) ||
      Object.values(review.providers).some(row => row.coverage !== 'complete');
    const empty = pending ? 'rebuilding' : observed.size ? 'removed' : 'empty';
    const retry = empty === 'rebuilding'
      ? `<button type="button" data-annual="retry">${escape(copy.retry)}</button>` : '';
    return { html: header + '<p role="status">' + escape(copy[empty]) + '</p>' + retry, svg: undefined, activeProviders };
  }
  const last = chapters[chapters.length - 1];
  const svg = last.kind === 'preview' ? renderAnnualCard(last.card, copy) : '';
  const rhythmChapter = chapters.find(chapter => chapter.kind === 'rhythm');
  const highlight = last.kind === 'preview' && last.card.coverage === 'complete' && rhythmChapter
    ? () => renderAnnualCard(last.card, copy, { months: rhythmChapter.months, locale })
    : undefined;
  const stories = chapters.map((item, i) =>
    `<section data-annual-chapter="${item.kind}"${i ? ' hidden' : ''}>${story(item, review, copy, locale, svg, !!highlight)}</section>`).join('');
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
      ${button('save', copy.save, 'hidden disabled')}
    </div>
    <div role="status" class="annual-status" data-saving="${escape(copy.saving)}" data-saved="${escape(copy.saved)}"
      data-cancelled="${escape(copy.cancelled)}" data-busy="${escape(copy.busy)}"
      data-stale="${escape(copy.stale)}" data-failed="${escape(copy.saveFailed)}"></div></div>`;
  return { html, svg, highlight, activeProviders };
}
