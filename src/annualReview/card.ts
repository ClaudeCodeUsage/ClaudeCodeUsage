import type { AnnualReviewCopy } from '../i18n';
import type { AnonymousAnnualCard } from './chapters';

type CardCopy = Pick<AnnualReviewCopy, 'title' | 'tagline' | 'yearToDate' | 'partial' | 'local' |
  'activeDays' | 'activeMonths' | 'tools' | 'sameDay' | 'oneDay' | 'allMonths' | 'peakMonths'>;

type Highlight = { months: readonly number[]; locale: string };

function xml(value: string): string {
  return value.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/gu, '')
    .replace(/[&<>"']/g, char => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;',
    })[char]!);
}

function integer(value: number, min: number, max: number): boolean {
  return Number.isInteger(value) && value >= min && value <= max;
}

// Conservative em widths keep the SVG independent of browser and font I/O.
function width(char: string): number {
  if (/\p{Mark}/u.test(char)) return 0;
  if (/[ ilI1.,:;!'|·]/.test(char)) return 0.4;
  if (/[MWwm@%]|[\u2e80-\uffef]/u.test(char)) return 1.05;
  return /\p{Lu}/u.test(char) ? 0.84 : 0.68;
}

// Minimize uneven line endings and prefer whole words. Long compounds
// and unspaced CJK still fit, with the card growing for every extra line.
function wrap(label: string, ems: number): string[] {
  const chars = Array.from(label.trim().replace(/\s+/g, ' '));
  const widths = chars.map(width);
  if (widths.reduce((sum, item) => sum + item, 0) <= ems) return [label];
  if (label.includes(' · ')) return label.split(' · ').flatMap(part => wrap(part, ems));

  const n = chars.length;
  const cost = new Array<number>(n + 1).fill(Infinity);
  const next = new Array<number>(n);
  cost[n] = 0;
  for (let start = n - 1; start >= 0; start--) {
    let used = 0;
    for (let end = start + 1; end <= n; end++) {
      used += widths[end - 1];
      if (used > ems) break;
      const rest = chars[end] === ' ' ? end + 1 : end;
      const splitWord = rest === end && end < n;
      const score = cost[rest] + 1 + (1 - used / ems) ** 2 + (splitWord ? 10 : 0);
      if (score < cost[start]) {
        cost[start] = score;
        next[start] = rest;
      }
    }
  }
  const lines: string[] = [];
  for (let i = 0; i < n; i = next[i]) lines.push(chars.slice(i, next[i]).join('').trim());
  return lines;
}

// The host supplies this separate selection only after an explicit opt-in.
// Never discover highlights from extra fields on the anonymous card.
function monthLabels(highlight: Highlight, activeMonths: number, complete: boolean, year: number): string[] {
  if (!complete || activeMonths < 2 || !highlight || typeof highlight.locale !== 'string' ||
      !Array.isArray(highlight.months) || !integer(highlight.months.length, 1, activeMonths)) {
    throw new RangeError('Invalid annual highlight');
  }
  const months = new Set<number>();
  for (const month of highlight.months) {
    if (!integer(month, 1, 12) || months.has(month)) throw new RangeError('Invalid annual highlight');
    months.add(month);
  }
  const format = new Intl.DateTimeFormat(highlight.locale, { month: 'short', calendar: 'gregory', timeZone: 'UTC' });
  return [...months].sort((a, b) => a - b).map(month => format.format(Date.UTC(year, month - 1, 1)));
}

/** The preview and local export use these exact bytes. Only host locale text
 * and validated summary scalars may enter the standalone image. */
export function renderAnnualCard(card: AnonymousAnnualCard, copy: CardCopy, highlight?: Highlight): string {
  const { year, yearToDate, coverage, activeDays, activeMonths, tools, multiToolDays } = card;
  const leap = Number.isInteger(year) && year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  if (!integer(year, 1000, 9999) || typeof yearToDate !== 'boolean' ||
      (coverage !== 'complete' && coverage !== 'partial') ||
      !integer(activeDays, 1, leap ? 366 : 365) || !integer(activeMonths, 1, Math.min(12, activeDays)) ||
      !integer(tools, 1, 3) || (multiToolDays !== null && !integer(multiToolDays, 0, tools > 1 ? activeDays : 0))) {
    throw new RangeError('Invalid anonymous annual summary');
  }

  const complete = coverage === 'complete';
  const peaks = highlight === undefined ? [] : monthLabels(highlight, activeMonths, complete, year);
  const closing = complete && activeDays === 1 ? copy.oneDay
    : complete && !yearToDate && activeMonths === 12 ? copy.allMonths : copy.tagline;
  const heading = yearToDate ? copy.title + ' · ' + copy.yearToDate : copy.title;
  const rows: [number, string][] = [[activeMonths, copy.activeMonths], [tools, copy.tools]];
  if (multiToolDays !== null) rows.push([multiToolDays, copy.sameDay]);
  const notes = coverage === 'partial' ? [copy.partial, copy.local] : [copy.local];
  const description = [copy.activeDays + ' ' + activeDays, ...rows.map(([value, label]) => label + ' ' + value),
    ...(peaks.length ? [copy.peakMonths, ...peaks] : []), closing, ...notes].join(' · ');

  const body: string[] = [];
  const white = '#f7fbff';
  const cyan = '#55e3f4';
  const label = '#d8e5ed';
  const left = 50;
  const right = 590;
  let y = 104;
  function text(value: string, x: number, baseline: number, size: number, weight: number, color: string, mono = false) {
    const font = mono ? ' font-family="ui-monospace,Menlo,Consolas,monospace"' : '';
    body.push('<text x="' + x + '" y="' + baseline + '" font-size="' + size + '" font-weight="' + weight +
      '" fill="' + color + '"' + font + '>' + xml(value) + '</text>');
  }
  function rule() {
    body.push('<line x1="' + left + '" x2="' + right + '" y1="' + y + '" y2="' + y +
      '" stroke="#97adbc" stroke-width="2"/>');
  }
  function paragraph(value: string, size: number, weight: number, color: string) {
    const lines = wrap(value, (right - left) / size);
    lines.forEach((line, i) => {
      if (i) y += Math.ceil(size * 1.35);
      text(line, left, y, size, weight, color);
    });
  }

  text(String(year), left, y, 76, 700, cyan, true);
  y += 30;
  rule();
  y += 59;
  paragraph(heading, 36, 500, label);
  y += 174;
  text(String(activeDays), left, y, 150, 750, white);
  y += 64;
  paragraph(copy.activeDays, 38, 500, label);
  y += 48;
  rule();

  for (const [index, [count, metric]] of rows.entries()) {
    const showMarks = index === 0;
    const value = String(count);
    const x = left + 52 * value.length + 16;
    const lines = wrap(metric, (right - x) / 33);
    const height = Math.max(132, lines.length * 46 + 52 + (showMarks ? 26 : 0));
    const middle = y + height / 2;
    text(value, left, middle + 27, 78, 700, white);
    const firstLine = middle + (showMarks ? -1 : 12) - (lines.length - 1) * 23;
    lines.forEach((line, i) => text(line, x, firstLine + i * 46, 33, 500, white));
    if (showMarks) {
      // One mark per active month, no empty slots suggesting calendar positions.
      const top = firstLine + (lines.length - 1) * 46 + 17;
      for (let i = 0; i < activeMonths; i++) {
        body.push('<rect aria-hidden="true" x="' + (x + i * 30) + '" y="' + top +
          '" width="22" height="9" rx="2" fill="' + cyan + '"/>');
      }
    }
    y += height;
    rule();
  }

  if (peaks.length) {
    y += 60;
    paragraph(copy.peakMonths, 33, 500, label);
    // Balance tied months over up to three rows for the supported locales.
    const columns = Math.ceil(peaks.length / Math.ceil(peaks.length / 4));
    for (let i = 0; i < peaks.length; i += columns) {
      y += 56;
      paragraph(peaks.slice(i, i + columns).join(' · '), columns > 3 ? 34 : 40, 700, cyan);
    }
    y += 40;
    rule();
  }

  y += 92;
  paragraph(closing, 42, 700, white);
  for (const note of notes) {
    y += 52;
    paragraph(note, 30, 500, note === copy.partial ? cyan : label);
  }
  const height = y + 60;
  return '<svg xmlns="http://www.w3.org/2000/svg" role="img" width="640" height="' + height +
    '" viewBox="0 0 640 ' + height + '" font-family="system-ui,sans-serif">' +
    '<title>' + xml(year + ' · ' + heading) + '</title><desc>' + xml(description) + '</desc>' +
    '<rect x="2" y="2" width="636" height="' + (height - 4) +
    '" rx="18" fill="#102029" stroke="' + cyan + '" stroke-width="3"/>' +
    body.join('') + '</svg>';
}
