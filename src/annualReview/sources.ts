import type { ClaudeApiHeatmapDailyRow } from '../apiHeatmapDaily';
import { dayKeyInZone, rollingDayKeysFromDayKey } from '../dateKeys';
import type { AntigravityUsageView } from '../providers/antigravity/antigravityUsage';
import type { CodexUsageScopeView, CodexUsageView } from '../providers/codex/codexUsage';
import type { AnnualCardTheme, AnnualCodexSupplement, AnnualInput, IndexedDays } from './types';

/** Host-only references captured on explicit open or year change. Never serialize. */
export interface AnnualSources {
  now: number;
  /** Already resolved by the host. Missing provider metadata cannot use a system-zone fallback. */
  timeZone: string;
  availability: { claude: boolean; codex: boolean; antigravity?: boolean };
  claudeDays: readonly ClaudeApiHeatmapDailyRow[];
  claudeTimeZone?: string;
  claudeComplete: boolean;
  codex: (Pick<CodexUsageView, 'currentManifestVerified' | 'allTimeDaily' | 'periodCoverage' |
    'coverage' | 'projectUsageMatrix' | 'readUsageRange'> & {
      allTime?: Pick<CodexUsageScopeView, 'models' | 'efforts'>;
    }) | null;
  codexLoading: boolean;
  antigravity: Pick<AntigravityUsageView, 'dailyForHeatmap' | 'snapshotDay' | 'timeZone' |
    'coverage' | 'readUsageRange'> | null;
  antigravityLoading: boolean;
  currencyCode?: string;
  milestonesCount?: number;
  defaultTheme?: AnnualCardTheme;
}

function zoneOf(timeZone?: string): string | undefined {
  if (!timeZone) return undefined;
  try {
    return new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone;
  } catch {
    return undefined;
  }
}

function calendar({ timeZone, now }: AnnualSources) {
  const zone = zoneOf(timeZone);
  const today = zone && Number.isFinite(now) && dayKeyInZone(new Date(now), zone);
  if (!zone || !today || !/^[1-9]\d{3}-/.test(today)) throw new RangeError('Invalid annual calendar');
  return { zone, today, currentYear: Number(today.slice(0, 4)) };
}

function sourcesForZone(host: AnnualSources, zone: string) {
  const claude = host.availability.claude && zoneOf(host.claudeTimeZone) === zone;
  const c = host.availability.codex && host.codex;
  const codex = c && c.currentManifestVerified === true && zoneOf(c.periodCoverage.timeZone) === zone ? c : null;
  // codexUsage exposes its per-file exactMatrixPeriods check through this
  // coverage flag. Never inspect project points or infer dates from sessions.
  const exactPeriods = codex?.periodCoverage.allTime.complete === true &&
    codex.projectUsageMatrix.coverage === 'complete';
  const a = host.availability.antigravity && host.antigravity;
  const antigravity = a && zoneOf(a.timeZone) === zone ? a : null;
  return { claude, codex, exactPeriods, antigravity };
}

/** Fast candidate list from date keys only. A year can still be empty after
 * uncertain buckets are removed. Keep the current year even on a fresh index. */
export function annualYears(host: AnnualSources): number[] {
  const { zone, today, currentYear } = calendar(host);
  const { claude, codex, exactPeriods, antigravity } = sourcesForZone(host, zone);
  const years = new Set([currentYear]);
  function add(day: string) {
    const year = Number(day.slice(0, 4));
    if (year >= 1000 && day <= today && !years.has(year) && rollingDayKeysFromDayKey(day, 1).length) years.add(year);
  }
  if (claude) for (const row of host.claudeDays) add(row.date);
  if (codex && (zone === 'UTC' || exactPeriods || codex.readUsageRange)) {
    for (const row of codex.allTimeDaily) add(row.day);
  }
  if (antigravity && (zone === 'UTC' || antigravity.readUsageRange)) {
    for (const row of antigravity.dailyForHeatmap) add(row.day);
  }
  return [...years].sort((a, b) => b - a);
}

function unverified(): IndexedDays<never> {
  return { days: [], verifiedTimeZone: null, coverage: 'partial' };
}

function indexed<Row>(days: readonly Row[], zone: string, complete: boolean): IndexedDays<Row> {
  return { days, verifiedTimeZone: zone, coverage: complete ? 'complete' : 'partial' };
}

/** Pass sorted materialized rows by reference for buildAnnualReview's binary
 * search. Only non-UTC ambiguous calendars need a bounded overview projection. */
export function annualInput(host: AnnualSources, year: number): AnnualInput {
  const { zone, today, currentYear } = calendar(host);
  if (!Number.isInteger(year) || year < 1000 || year > currentYear) throw new RangeError('Invalid annual year');
  const start = year + '-01-01';
  const end = year === currentYear ? today : year + '-12-31';
  const acceptsDay = (day: string) => day >= start && day <= end;
  const { claude, codex, exactPeriods, antigravity } = sourcesForZone(host, zone);
  function readRange<Row extends { day: string }>(candidates: readonly Row[], complete: boolean,
    read: () => { daily: readonly Row[]; partial: boolean } | undefined): IndexedDays<Row> {
    // A precise projection can remove ambiguous dates, never add a date to
    // the sparse series. Skip per-file work for gaps in the selected history.
    if (!candidates.some(row => acceptsDay(row.day))) return indexed([], zone, false);
    try {
      const range = read();
      if (range) return indexed(range.daily, zone, complete && range.partial === false);
    } catch { /* One unavailable range must not prevent another provider's story. */ }
    return unverified();
  }

  const input: AnnualInput = {
    now: host.now,
    timeZone: host.timeZone,
    year,
    ...(host.currencyCode ? { currencyCode: host.currencyCode } : {}),
    ...(typeof host.milestonesCount === 'number' ? { milestonesCount: host.milestonesCount } : {}),
    ...(host.defaultTheme ? { defaultTheme: host.defaultTheme } : {}),
  };
  if (host.availability.claude) {
    input.claude = claude ? indexed(host.claudeDays, zone, host.claudeComplete) : unverified();
  }
  if (host.availability.codex) {
    if (!codex) input.codex = unverified();
    else if (zone === 'UTC' || exactPeriods) {
      const complete = exactPeriods && !host.codexLoading && codex.coverage.complete &&
        codex.coverage.identity.complete && codex.periodCoverage.asOfDay === today;
      input.codex = indexed(codex.allTimeDaily, zone, complete);
      // Reuse already-materialized allTime models/efforts only when every active
      // Codex day sits inside the selected year (avoids cross-year bleed or extra range reads).
      if (codex.allTime && codex.allTimeDaily.length > 0 &&
          codex.allTimeDaily.every(row => row.total.processed === 0 || acceptsDay(row.day))) {
        const supp: AnnualCodexSupplement = {
          models: codex.allTime.models.map(m => ({ key: m.key, processed: m.totals.processed })),
          efforts: codex.allTime.efforts.map(e => ({ key: e.key, processed: e.totals.processed })),
        };
        input.codexSupplement = supp;
      }
    } else {
      // allTimeDaily may mix configured-zone periods with legacy UTC rows.
      let rangeScope: Pick<CodexUsageScopeView, 'models' | 'efforts'> | undefined;
      input.codex = readRange(codex.allTimeDaily, false, () => {
        const result = codex.readUsageRange?.(acceptsDay, null, 'overview');
        if (result) rangeScope = result.scope;
        return result;
      });
      if (rangeScope) {
        input.codexSupplement = {
          models: rangeScope.models.map(m => ({ key: m.key, processed: m.totals.processed })),
          efforts: rangeScope.efforts.map(e => ({ key: e.key, processed: e.totals.processed })),
        };
      }
    }
  }
  if (host.availability.antigravity) {
    if (!antigravity) input.antigravity = unverified();
    else {
      const complete = !host.antigravityLoading && antigravity.coverage.complete && antigravity.snapshotDay === today;
      input.antigravity = zone === 'UTC' ? indexed(antigravity.dailyForHeatmap, zone, complete)
        : readRange(antigravity.dailyForHeatmap, complete, () =>
          antigravity.readUsageRange?.(acceptsDay, null, 'overview'));
    }
  }
  return input;
}
