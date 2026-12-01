// Pure helpers for quota presentation: the status-bar text, the tooltip's own
// cells, and the fill thresholds both share. Dependency-free and unit-tested.
// Product requirement: the status bar must stay clean — no dense colon-heavy
// output like "5h:6%:4.8h | wk:1%:1.6d". Reset countdowns are opt-in
// (showResetInStatusBar); the full reset detail lives in the tooltip.

import { QuotaWindow, groupQuotaRows } from './quotaWindows';

// Reset-countdown text style (settings > Quota: reset countdown format, #74):
//   decimal → "4.8h" / "1.6d" (default, most compact)
//   units   → "4h 48m" / "1d 14h" (whole hour/minute or day/hour units)
//   clock   → the actual local time / date the window resets ("18:20" / "2026-07-22")
export type ResetCountdownFormat = 'decimal' | 'units' | 'clock';

export interface QuotaStatusOptions {
  showReset: boolean; // showResetInStatusBar (default false)
  fiveHourOnly: boolean; // quotaFiveHourOnly (default false)
  showScopedWeekly: boolean; // opt-in model-scoped weekly caps (default false)
  resetFormat?: ResetCountdownFormat; // resetCountdownFormat (default 'decimal')
  template?: string; // statusBarQuotaFormat (default ''); grammar below
  now?: number; // for the countdown; defaults to Date.now()
  fiveHourBurn?: {
    status: 'exhausted' | 'projected-hit' | 'projected-safe' | 'idle' | 'insufficient-sample';
    projectedSecondsToCap?: number;
  } | null;
}

/** Zero-padded "HH:MM" in local time. */
function localTime(d: Date): string {
  const h = String(d.getHours()).padStart(2, '0');
  const m = String(d.getMinutes()).padStart(2, '0');
  return `${h}:${m}`;
}

/** "YYYY-MM-DD" in local time (not UTC, so it matches what the user's clock reads). */
function localDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Whole hour/minute or day/hour units, e.g. "4h 48m" (< 24h) or "1d 14h" (>= 24h). */
function unitsReset(ms: number): string {
  const totalMinutes = Math.floor(ms / 60000);
  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  if (hours >= 24) {
    const days = Math.floor(hours / 24);
    const remHours = hours % 24;
    return `${days}d ${remHours}h`;
  }
  return hours > 0 ? `${hours}h ${minutes}m` : `${minutes}m`;
}

/** Compact time-to-reset in the given format (default 'decimal'):
 *   decimal → "4.8h" (< 24h) or "1.6d" (>= 24h)
 *   units   → "4h 48m" (< 24h) or "1d 14h" (>= 24h)
 *   clock   → "18:20" local time (< 24h) or "2026-07-22" local date (>= 24h)
 * Empty string for an unparseable reset time. */
export function compactReset(
  resetsAt: string,
  now: number = Date.now(),
  format: ResetCountdownFormat = 'decimal'
): string {
  const t = Date.parse(resetsAt);
  if (isNaN(t)) {
    return '';
  }
  const ms = t - now;
  // clock shows the absolute moment the window resets, so it stays meaningful
  // even for an already-passed reset (unlike the relative decimal/units forms).
  if (format === 'clock') {
    const target = new Date(t);
    return ms / 3_600_000 >= 24 ? localDate(target) : localTime(target);
  }
  if (ms <= 0) {
    return format === 'units' ? '0m' : '0h';
  }
  if (format === 'units') {
    return unitsReset(ms);
  }
  const hours = ms / 3_600_000;
  return hours < 24 ? `${hours.toFixed(1)}h` : `${(hours / 24).toFixed(1)}d`;
}

/**
 * The wall-clock moment a window resets, in 24-hour form: "16:59" when that
 * falls later today, "Thu 16:59" when it lands on another day.
 *
 * The weekday appears only when it carries information, which is what lets one
 * helper serve every window. A 5-hour window usually resets today, so the bare
 * time reads cleanest; a weekly one rarely does, so it gets the weekday. Basing
 * that on the actual dates rather than the window length also covers the two
 * awkward cases: a 5-hour window that crosses midnight, and a weekly one whose
 * reset happens to be later today.
 *
 * Rounded to the nearest minute, since the API stamps these to the microsecond:
 * a reset at …T23:59:59.227Z is 17:00 local for every practical purpose, and
 * truncating showed it as 16:59, one minute off its sibling cap. The countdown
 * beside it stays exact, so nothing depends on this rounding.
 *
 * hourCycle 'h23' pins the output to 00-23, suppressing both the AM/PM some
 * locales add and the "24:00" that hour12:false can produce at midnight.
 */
export function wallClockReset(target: Date, now: number = Date.now()): string {
  // Round first, then read the date off the rounded value: 23:59:40 rounds into
  // the next day, and the weekday must follow the time actually printed.
  const rounded = new Date(Math.round(target.getTime() / 60_000) * 60_000);
  const sameDay = new Date(now).toDateString() === rounded.toDateString();
  try {
    return rounded.toLocaleString(undefined, {
      ...(sameDay ? {} : { weekday: 'short' }),
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23'
    });
  } catch {
    return rounded.toISOString();
  }
}

export interface ResetCellOptions {
  format?: ResetCountdownFormat; // resetCountdownFormat (default 'decimal')
  now?: number;
}

/**
 * The quota tooltip's "Resets" cell, as "time left (wall clock)" — e.g.
 * "4h 29m (15:19)" or "3d 6h (Thu 16:59)".
 *
 * Shares compactReset with the status bar so the countdown can no longer
 * disagree with it. It used to: the tooltip hardcoded whole hour/minute units,
 * which matched only the 'units' setting and contradicted the default 'decimal'
 * ("4.5h" in the bar against "4h 29m" in the tooltip for the same window). The
 * wall-clock part is deliberately not governed by that setting: it answers a
 * different question (what time does this actually roll over) that a countdown
 * cannot express.
 */
export function formatResetCell(resetsAt: string, opts: ResetCellOptions = {}): string {
  const t = Date.parse(resetsAt);
  if (!resetsAt || isNaN(t)) {
    return '—';
  }
  const now = opts.now ?? Date.now();
  const format = opts.format ?? 'decimal';
  const wall = wallClockReset(new Date(t), now);
  // Under 'clock' the countdown already IS the wall-clock moment, so pairing the
  // two would print the same instant twice.
  if (format === 'clock') {
    return wall;
  }
  return `${compactReset(resetsAt, now, format)} (${wall})`;
}

/**
 * A utilisation percentage for the tooltip, at the precision the API's own field
 * justifies. `decimals` comes from the window (0 for the integer
 * `limits[].percent`, 1 for the legacy float `utilization`), so a value the
 * endpoint sent as "3.0" reads "3.0%" while one sent as "3" reads "3%". A flat
 * toFixed(1) used to render every window as "8.0% / 16.0% / 0.0%", manufacturing
 * a digit the integer field never reported.
 *
 * A genuinely fractional value always keeps a decimal, whatever `decimals` says,
 * so real precision is never rounded away.
 */
export function formatSharePercent(pct: number, decimals: number = 0): string {
  const clamped = Math.max(0, Math.min(100, pct));
  const places = Number.isInteger(clamped) ? decimals : Math.max(decimals, 1);
  return `${clamped.toFixed(places)}%`;
}

/** A monthly cap's reset as a bare date ("Sep 1"). Deliberately not a countdown:
 * the credits reset is derived from the calendar, not reported, so the day is
 * trustworthy while the exact instant is not. */
export function formatMonthlyReset(resetsAt: string): string {
  const t = Date.parse(resetsAt);
  if (!resetsAt || isNaN(t)) {
    return '—';
  }
  try {
    return new Date(t).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  } catch {
    return new Date(t).toISOString().slice(0, 10);
  }
}

/** Status-bar label for a window. Scoped windows use the name the API gave them,
 * lowercased to sit with the "5h" / "wk" segments, so no model name is baked in
 * here; "wk*" is the fallback for a scoped cap the API declined to name. */
function segmentLabel(w: QuotaWindow): string {
  if (w.kind === 'session') {
    return '5h';
  }
  if (w.kind === 'weekly_all') {
    return 'wk';
  }
  return w.scopeLabel ? w.scopeLabel.toLowerCase() : 'wk*';
}

/** The windows a given set of options actually puts in the status bar. */
function shownWindows(windows: QuotaWindow[] | null, opts: QuotaStatusOptions): QuotaWindow[] {
  if (!windows) {
    return [];
  }
  return windows.filter((w) => {
    if (w.kind === 'session') {
      return true;
    }
    if (opts.fiveHourOnly) {
      return false;
    }
    return w.kind === 'weekly_all' || opts.showScopedWeekly;
  });
}

// --- Status-bar format template (statusBarQuotaFormat) ---------------------
//
// The escape hatch for a different set of windows, order or separators. Empty
// by default, so the clean built-in layout above is still what ships.
//
// Grammar:
//   {5h.FIELD}             the 5-hour session window
//   {wk.FIELD} {7d.FIELD}  the all-models week (aliases)
//   {model:NAME.FIELD}     a per-model weekly cap, matched on the API's own
//                          scope label, case-insensitively
//   FIELD is pct | reset | label
//   reset follows resetCountdownFormat unless it names a style of its own:
//   {5h.reset:decimal} "4.8h", :units "4h 48m", :clock "18:20" / "2026-07-22",
//   :at "16:59" / "Thu 16:59" (the tooltip's wall clock)
//   {{ and }} are literal braces
//
// Separators (| · / , -) cut the template into segments. A segment whose
// tokens all name windows the account does not report is dropped together with
// its separator, literal text included, so "{5h.pct} · fable {model:Fable.pct}"
// keeps working on a plan with no per-model cap. An unrecognised token is left
// verbatim rather than silently dropped, so a typo shows up in the bar instead
// of quietly producing a shorter line.

const TEMPLATE_TOKEN = /\{\{|\}\}|\{([^{}]+)\}/g;

// Short choices for the dashboard control. The free-form grammar remains
// available only when someone explicitly selects Custom.
export const FIVE_HOUR_QUOTA_STATUS_TEMPLATE = '{5h.label} {5h.pct}';
export const WEEKLY_QUOTA_STATUS_TEMPLATE = '{wk.label} {wk.pct}';
export const CUSTOM_QUOTA_STATUS_TEMPLATE =
  `${FIVE_HOUR_QUOTA_STATUS_TEMPLATE} · ${WEEKLY_QUOTA_STATUS_TEMPLATE}`;

/** A separator run, captured with its own spacing so the bar shows it exactly
 *  as it was typed. */
const SEPARATOR = /(\s*[|·/,-]+\s*)/;

type TemplateField = 'pct' | 'reset' | 'label' | 'eta';

/** 'at' is the wall clock; the rest are the resetCountdownFormat values. */
type ResetStyle = ResetCountdownFormat | 'at';

interface TemplateToken {
  name: string;
  field: TemplateField;
  style?: ResetStyle; // reset / eta only; absent means "follow the global format"
}

type TemplatePart =
  | { kind: 'text'; text: string }
  | { kind: 'unknown'; text: string }
  | ({ kind: 'token' } & TemplateToken);

/** Stands in for a token whose window the account does not report, so the
 *  spacing that surrounded it can close up without a trace. */
const GAP = '\u0000';
const GAP_RUN = /(\s*)\u0000(\s*)/g;

/** Splits "model:Fable 5.1.pct" into its window name and field. Uses the LAST
 *  dot, because a model name can contain one. Also supports shorthand
 *  `{5h_eta}` (and `{5h_eta:units|decimal|clock|at}`). Returns null when the
 *  token is not a window.field pair this formatter knows. */
function parseToken(body: string): TemplateToken | null {
  const trimmed = body.trim().toLowerCase();
  if (trimmed === '5h_eta' || trimmed.startsWith('5h_eta:')) {
    const style = trimmed.includes(':') ? trimmed.slice('5h_eta:'.length).trim() : undefined;
    if (style === undefined) {
      return { name: '5h', field: 'eta' };
    }
    const valid = style === 'decimal' || style === 'units' || style === 'clock' || style === 'at';
    return valid ? { name: '5h', field: 'eta', style } : null;
  }
  const dot = body.lastIndexOf('.');
  if (dot <= 0) {
    return null;
  }
  const name = body.slice(0, dot).trim().toLowerCase();
  const [field, style, ...rest] = body
    .slice(dot + 1)
    .split(':')
    .map((p) => p.trim().toLowerCase());
  const known = name === '5h' || name === 'wk' || name === '7d' || /^model:./.test(name);
  const validField = field === 'pct' || field === 'reset' || field === 'label' || (field === 'eta' && name === '5h');
  if (!known || rest.length > 0 || !validField) {
    return null;
  }
  if (style === undefined) {
    return { name, field };
  }
  const styled = style === 'decimal' || style === 'units' || style === 'clock' || style === 'at';
  return (field === 'reset' || field === 'eta') && styled ? { name, field, style } : null;
}

/** Validate the same placeholder grammar used to render the quota status bar. */
export function isValidQuotaStatusTemplate(template: string): boolean {
  if (Array.from(template).length > 120) return false;
  let end = 0;
  for (const match of template.matchAll(TEMPLATE_TOKEN)) {
    const start = match.index ?? 0;
    if (/[{}]/.test(template.slice(end, start)) || (match[1] !== undefined && !parseToken(match[1]))) {
      return false;
    }
    end = start + match[0].length;
  }
  return !/[{}]/.test(template.slice(end));
}

function parseTemplate(template: string): TemplatePart[] {
  const parts: TemplatePart[] = [];
  let last = 0;
  for (const m of template.matchAll(TEMPLATE_TOKEN)) {
    const start = m.index ?? 0;
    if (start > last) {
      parts.push({ kind: 'text', text: template.slice(last, start) });
    }
    last = start + m[0].length;
    if (m[1] === undefined) {
      parts.push({ kind: 'text', text: m[0][0] }); // {{ or }}
      continue;
    }
    const token = parseToken(m[1]);
    parts.push(token ? { kind: 'token', ...token } : { kind: 'unknown', text: m[0] });
  }
  if (last < template.length) {
    parts.push({ kind: 'text', text: template.slice(last) });
  }
  return parts;
}

/** The window a parsed token refers to, or undefined when the account does not
 *  report it. */
function tokenWindow(windows: QuotaWindow[], name: string): QuotaWindow | undefined {
  if (name === '5h') {
    return windows.find((w) => w.kind === 'session');
  }
  if (name === 'wk' || name === '7d') {
    return windows.find((w) => w.kind === 'weekly_all');
  }
  const model = name.slice('model:'.length).trim();
  return windows.find(
    (w) => w.kind === 'weekly_scoped' && (w.scopeLabel ?? '').trim().toLowerCase() === model
  );
}

/** The windows a template actually names, in order, skipping any the account
 *  does not report. Unlike shownWindows this ignores the 5h-only and
 *  scoped-weekly toggles: those answer "which windows do you want", and an
 *  explicit template has already answered it. */
function templateWindows(windows: QuotaWindow[], template: string): QuotaWindow[] {
  const found: QuotaWindow[] = [];
  for (const part of parseTemplate(template)) {
    if (part.kind !== 'token') {
      continue;
    }
    const w = tokenWindow(windows, part.name);
    if (w && !found.includes(w)) {
      found.push(w);
    }
  }
  return found;
}

function templateReset(resetsAt: string, now: number, style?: ResetStyle): string {
  if (style !== 'at') {
    return compactReset(resetsAt, now, style);
  }
  const t = Date.parse(resetsAt);
  return isNaN(t) ? '' : wallClockReset(new Date(t), now);
}

function formatEtaSeconds(
  burn: QuotaStatusOptions['fiveHourBurn'],
  now: number,
  style?: ResetStyle,
): string {
  if (!burn) {
    return '';
  }
  if (burn.status === 'exhausted') {
    if (style === 'units') return '0m';
    if (style === 'clock' || style === 'at') return localTime(new Date(now));
    return '0h';
  }
  if (
    burn.status !== 'projected-hit' ||
    typeof burn.projectedSecondsToCap !== 'number' ||
    !Number.isFinite(burn.projectedSecondsToCap) ||
    burn.projectedSecondsToCap <= 0
  ) {
    return '';
  }
  const ms = burn.projectedSecondsToCap * 1000;
  if (style === 'clock') {
    const target = new Date(now + ms);
    return ms / 3_600_000 >= 24 ? localDate(target) : localTime(target);
  }
  if (style === 'at') {
    return wallClockReset(new Date(now + ms), now);
  }
  if (style === 'units') {
    return unitsReset(ms);
  }
  if (ms < 3_600_000) {
    return `${Math.max(1, Math.round(ms / 60_000))}m`;
  }
  const hours = ms / 3_600_000;
  return hours < 24 ? `${hours.toFixed(1)}h` : `${(hours / 24).toFixed(1)}d`;
}

/** Renders a template against the live windows. '' when nothing survives, which
 *  is what hides the status-bar item. */
function formatQuotaTemplate(
  windows: QuotaWindow[],
  template: string,
  now: number,
  resetFormat?: ResetCountdownFormat,
  fiveHourBurn?: QuotaStatusOptions['fiveHourBurn'],
): string {
  let out = '';
  let sep = ''; // the separator in front of the segment being built
  let segment = '';
  let named = 0; // window tokens in this segment...
  let reported = 0; // ...and how many of them the account reports
  let unknown = false; // ...and whether one of them was a typo
  const endSegment = (nextSep: string): void => {
    const text = segment
      .replace(GAP_RUN, (_m, before: string, after: string) => (before || after ? ' ' : ''))
      .trim();
    // Nothing named, or something named and present: print it. A segment that
    // named only windows the account lacks goes, unless it also carries a typo,
    // which has to stay visible.
    if (text && (named === 0 || reported > 0 || unknown)) {
      out = out ? out + sep + text : text;
    }
    sep = nextSep;
    segment = '';
    named = 0;
    reported = 0;
    unknown = false;
  };

  for (const part of parseTemplate(template)) {
    if (part.kind === 'text') {
      // split() with a capture group alternates text and separator.
      part.text.split(SEPARATOR).forEach((piece, i) => {
        if (i % 2 === 1) {
          endSegment(piece);
        } else {
          segment += piece;
        }
      });
      continue;
    }
    if (part.kind === 'unknown') {
      segment += part.text;
      unknown = true;
      continue;
    }
    named++;
    const w = tokenWindow(windows, part.name);
    if (!w) {
      segment += GAP;
      continue;
    }
    if (part.field === 'eta') {
      const eta = formatEtaSeconds(fiveHourBurn, now, part.style ?? resetFormat);
      if (!eta) {
        segment += GAP;
        continue;
      }
      reported++;
      segment += eta;
      continue;
    }
    reported++;
    if (part.field === 'pct') {
      segment += `${Math.round(w.utilization)}%`;
    } else if (part.field === 'label') {
      segment += segmentLabel(w);
    } else {
      // A reset the API left blank closes up the same way a missing window does.
      segment += templateReset(w.resetsAt, now, part.style ?? resetFormat) || GAP;
    }
  }
  endSegment('');
  return out;
}

/**
 * The inner status-bar quota text (no icon prefix). Examples:
 *   default          → "5h 6% · wk 1%"
 *   showReset        → "5h 6% ↻4.8h | wk 1% ↻1.6d"
 *   fiveHourOnly     → "5h 6%"
 *   showScopedWeekly → "5h 6% · wk 1% (fable 12%)"
 * A non-empty opts.template replaces all four and is handled above.
 * Returns '' when there's nothing to show.
 *
 * Per-model caps that reset alongside the all-models week are nested into its
 * segment in parentheses, so their shared countdown is printed once. Repeating
 * "↻3d 5h" per cap ate the bar's width to say the same thing twice.
 */
export function formatQuotaStatusText(windows: QuotaWindow[] | null, opts: QuotaStatusOptions): string {
  const now = opts.now ?? Date.now();
  const template = (opts.template ?? '').trim();
  if (template) {
    return formatQuotaTemplate(windows ?? [], template, now, opts.resetFormat, opts.fiveHourBurn);
  }
  const share = (w: QuotaWindow): string => `${segmentLabel(w)} ${Math.round(w.utilization)}%`;
  const parts = groupQuotaRows(shownWindows(windows, opts)).map((row) => {
    let s = share(row.window);
    if (row.scoped.length > 0) {
      s += ` (${row.scoped.map(share).join(' · ')})`;
    }
    if (opts.showReset) {
      const r = compactReset(row.window.resetsAt, now, opts.resetFormat);
      if (r) {
        s += ` ↻${r}`;
      }
    }
    return s;
  });
  if (parts.length === 0) {
    return '';
  }
  // A bar separator reads cleaner once each segment carries a "↻reset" tail;
  // otherwise a middot keeps the default airy.
  return parts.join(opts.showReset ? ' | ' : ' · ');
}

/** Highest utilisation among the windows actually shown — drives the status-bar
 * warning/error background colour. Scoped-only, and therefore hidden, caps are
 * excluded on purpose: a red bar with no visible cause reads as a bug. The
 * tooltip lists every window unconditionally, so the figure stays reachable. */
export function worstShownUtilisation(windows: QuotaWindow[] | null, opts: QuotaStatusOptions): number {
  const template = (opts.template ?? '').trim();
  const shown = template
    ? templateWindows(windows ?? [], template)
    : shownWindows(windows, opts);
  return shown.reduce((worst, w) => Math.max(worst, w.utilization), 0);
}

/** How full a bar is, in the three steps the UI paints. */
export type FillLevel = 'normal' | 'warning' | 'error';

/** The percentages at which a fill turns amber and then red. Both are inclusive
 * lower bounds. */
export interface FillThresholds {
  warnAt: number;
  errorAt: number;
}

/** Quota bars and the quota status-bar background. These follow the official
 * Claude app rather than being chosen here, so a user reading both sees the same
 * window called amber or red in each. */
export const QUOTA_FILL_THRESHOLDS: FillThresholds = { warnAt: 75, errorAt: 90 };

/** The context-window indicator, which deliberately keeps the later pair the
 * quota bars used to share. A nearly-full context is recoverable — compact or
 * start a fresh session — so warning at 75% would cry wolf on a normal long
 * session, whereas a spent quota genuinely blocks work until it resets. */
export const CONTEXT_FILL_THRESHOLDS: FillThresholds = { warnAt: 80, errorAt: 95 };

/** Which step a fill percentage lands on. Unclamped input is fine: anything at
 * or above `errorAt` is an error and anything below `warnAt`, negative included,
 * is normal. */
export function fillLevel(pct: number, thresholds: FillThresholds): FillLevel {
  if (pct >= thresholds.errorAt) {
    return 'error';
  }
  if (pct >= thresholds.warnAt) {
    return 'warning';
  }
  return 'normal';
}
