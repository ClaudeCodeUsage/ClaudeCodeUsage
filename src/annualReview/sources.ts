import type { ClaudeApiHeatmapDailyRow } from '../apiHeatmapDaily';
import { dayKeyInZone, rollingDayKeysFromDayKey } from '../dateKeys';
import type { AntigravityScopeView, AntigravityUsageView } from '../providers/antigravity/antigravityUsage';
import type { CodexUsageScopeView, CodexUsageView } from '../providers/codex/codexUsage';
import type {
  AnnualAchievementBadge,
  AnnualCardTheme,
  AnnualClaudeSupplement,
  AnnualCodexSupplement,
  AnnualInput,
  IndexedDays,
} from './types';

/** Host-only references captured on explicit open or year change. Never serialize. */
export interface AnnualSources {
  now: number;
  /** Already resolved by the host. Missing provider metadata cannot use a system-zone fallback. */
  timeZone: string;
  availability: { claude: boolean; codex: boolean; antigravity?: boolean };
  claudeDays: readonly ClaudeApiHeatmapDailyRow[];
  claudeTimeZone?: string;
  claudeComplete: boolean;
  /** Numeric-only all-time Claude counts; attached only when all active days fall in the selected year. */
  claudeStats?: AnnualClaudeSupplement;
  codex: (Pick<CodexUsageView, 'currentManifestVerified' | 'allTimeDaily' | 'periodCoverage' |
    'coverage' | 'projectUsageMatrix' | 'readUsageRange'> & {
      allTime?: Pick<CodexUsageScopeView, 'threads' | 'childThreads' | 'models' | 'efforts' | 'structural'>;
    }) | null;
  codexLoading: boolean;
  codexProgress?: { scannedFiles: number; totalFiles: number } | null;
  antigravity: (Pick<AntigravityUsageView, 'dailyForHeatmap' | 'snapshotDay' | 'timeZone' |
    'coverage' | 'readUsageRange'> & {
      allTime?: Pick<AntigravityScopeView, 'sessions' | 'subagentSessions'>;
    }) | null;
  antigravityLoading: boolean;
  antigravityProgress?: { indexedFiles: number; totalFiles: number } | null;
  currencyCode?: string;
  milestonesCount?: number;
  achievements?: readonly AnnualAchievementBadge[];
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

function codexSupplementFromScope(
  scope: Pick<CodexUsageScopeView, 'threads' | 'childThreads' | 'models' | 'efforts' | 'structural'>,
): AnnualCodexSupplement {
  return {
    ...(typeof scope.threads === 'number' ? { threads: scope.threads } : {}),
    ...(typeof scope.childThreads === 'number' ? { childThreads: scope.childThreads } : {}),
    models: scope.models.map(m => ({ key: m.key, processed: m.totals.processed })),
    efforts: scope.efforts.map(e => ({ key: e.key, processed: e.totals.processed })),
    ...(scope.structural ? {
      toolCalls: scope.structural.toolCalls,
      taskCompletes: scope.structural.taskCompleteCount,
    } : {}),
  };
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
    if (!candidates.some(row => acceptsDay(row.day))) return indexed([], zone, complete);
    try {
      const range = read();
      if (range) return indexed(range.daily, zone, complete && range.partial === false);
    } catch { /* One unavailable range must not prevent another provider's story. */ }
    return unverified();
  }

  const rebuildStatus: { provider: 'claude' | 'codex' | 'antigravity'; scanned?: number; total?: number }[] = [];
  if (host.availability.codex && (host.codexLoading || (host.codex && !host.codex.coverage.complete))) {
    const scanned = host.codexProgress?.scannedFiles ?? host.codex?.coverage.indexedFiles;
    const total = host.codexProgress?.totalFiles ?? host.codex?.coverage.totalFiles;
    rebuildStatus.push({ provider: 'codex', ...(typeof scanned === 'number' && typeof total === 'number' && total > 0 ? { scanned, total } : {}) });
  }
  if (host.availability.antigravity && (host.antigravityLoading || (host.antigravity && !host.antigravity.coverage.complete))) {
    const scanned = host.antigravityProgress?.indexedFiles ?? host.antigravity?.coverage.indexedFiles;
    const total = host.antigravityProgress?.totalFiles ?? host.antigravity?.coverage.totalFiles;
    rebuildStatus.push({ provider: 'antigravity', ...(typeof scanned === 'number' && typeof total === 'number' && total > 0 ? { scanned, total } : {}) });
  }
  const input: AnnualInput = {
    now: host.now,
    timeZone: host.timeZone,
    year,
    ...(host.currencyCode ? { currencyCode: host.currencyCode } : {}),
    ...(typeof host.milestonesCount === 'number' ? { milestonesCount: host.milestonesCount } : {}),
    ...(host.achievements?.length ? { achievements: host.achievements } : {}),
    ...(rebuildStatus.length ? { rebuildStatus } : {}),
    ...(host.defaultTheme ? { defaultTheme: host.defaultTheme } : {}),
  };
  if (host.availability.claude) {
    input.claude = claude ? indexed(host.claudeDays, zone, host.claudeComplete) : unverified();
    // Attach numeric-only all-time counts strictly when every Claude day sits in the selected year
    // (check date keys only so rows outside the year never touch `.data`).
    if (claude && host.claudeStats && host.claudeDays.length > 0 &&
        host.claudeDays.every(row => acceptsDay(row.date))) {
      input.claudeSupplement = {
        ...(typeof host.claudeStats.sessions === 'number' ? { sessions: host.claudeStats.sessions } : {}),
        ...(typeof host.claudeStats.projects === 'number' ? { projects: host.claudeStats.projects } : {}),
        ...(typeof host.claudeStats.branches === 'number' ? { branches: host.claudeStats.branches } : {}),
      };
    }
  }
  if (host.availability.codex) {
    if (!codex) input.codex = unverified();
    else if (zone === 'UTC' || exactPeriods) {
      const complete = exactPeriods && !host.codexLoading && codex.coverage.complete &&
        codex.coverage.identity.complete && codex.periodCoverage.asOfDay === today;
      input.codex = indexed(codex.allTimeDaily, zone, complete);
      // Only fetch supplement when the selected year has Codex activity.
      // Reuse already-materialized allTime for single-year history; for multi-year
      // history, read the selected-year overview aggregate once for unique thread
      // counts and scoped model/effort stats without raw log reads or half-year guesses.
      const hasYearDay = codex.allTimeDaily.some(row => acceptsDay(row.day));
      if (hasYearDay) {
        const singleYear = codex.allTimeDaily.every(
          row => (row.total.processed === 0 && row.threads === 0) || acceptsDay(row.day),
        );
        if (singleYear && codex.allTime) {
          input.codexSupplement = codexSupplementFromScope(codex.allTime);
        } else {
          try {
            const range = codex.readUsageRange?.(acceptsDay, null, 'overview');
            if (range?.scope) {
              input.codexSupplement = codexSupplementFromScope(range.scope);
            }
          } catch {
            /* Keep verified daily series when the optional range supplement is unavailable. */
          }
        }
      }
    } else {
      // allTimeDaily may mix configured-zone periods with legacy UTC rows.
      let rangeScope: Pick<CodexUsageScopeView, 'threads' | 'childThreads' | 'models' | 'efforts' | 'structural'> | undefined;
      input.codex = readRange(codex.allTimeDaily, false, () => {
        const result = codex.readUsageRange?.(acceptsDay, null, 'overview');
        if (result) rangeScope = result.scope;
        return result;
      });
      if (rangeScope) {
        input.codexSupplement = codexSupplementFromScope(rangeScope);
      }
    }
  }
  if (host.availability.antigravity) {
    if (!antigravity) input.antigravity = unverified();
    else {
      const complete = !host.antigravityLoading && antigravity.coverage.complete && antigravity.snapshotDay === today;
      if (zone === 'UTC') {
        input.antigravity = indexed(antigravity.dailyForHeatmap, zone, complete);
        if (antigravity.allTime && antigravity.dailyForHeatmap.length > 0 &&
            antigravity.dailyForHeatmap.every(row => row.totals.processed === 0 || acceptsDay(row.day))) {
          input.antigravitySupplement = {
            sessions: antigravity.allTime.sessions,
            subagentSessions: antigravity.allTime.subagentSessions,
          };
        }
      } else {
        let rangeScope: Pick<AntigravityScopeView, 'sessions' | 'subagentSessions'> | undefined;
        input.antigravity = readRange(antigravity.dailyForHeatmap, complete, () => {
          const result = antigravity.readUsageRange?.(acceptsDay, null, 'overview');
          if (result) rangeScope = result.scope;
          return result;
        });
        if (rangeScope) {
          input.antigravitySupplement = {
            sessions: rangeScope.sessions,
            subagentSessions: rangeScope.subagentSessions,
          };
        }
      }
    }
  }
  return input;
}
