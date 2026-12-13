import type { ApiHeatmapDailyUsage } from '../apiHeatmap';
import { buildApiHeatmapDaily } from '../apiHeatmapDaily';
import { dayKeyInZone } from '../dateKeys';
import type { UsageProvider } from '../providers/providerTypes';
import { modelChange } from './modelChange';
import type { AnnualInput, AnnualReview, IndexedDays, ProviderYear } from './types';

const providers = ['claude', 'codex', 'antigravity'] as const;

function canonicalZone(timeZone: string | null): string | null {
  if (!timeZone) return null;
  try {
    return new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

function bounds({ now, year, timeZone }: AnnualInput) {
  // dayKeyInZone normally falls back to the system zone. Here the source
  // calendar must be explicit so a failed resolution cannot move New Year.
  const timezone = canonicalZone(timeZone);
  if (!timezone || !Number.isFinite(now) || !Number.isInteger(year) || year < 1000 || year > 9999) {
    throw new RangeError('Invalid annual review period');
  }
  const today = dayKeyInZone(new Date(now), timeZone);
  const startDateISO = year + '-01-01';
  if (!today || today < startDateISO) throw new RangeError('Annual review period has not started');
  const yearToDate = today.startsWith(year + '-');
  return { startDateISO, endDateISO: yearToDate ? today : year + '-12-31', yearToDate, timezone };
}

/** The index supplies sorted rows. Antigravity heatmap order is ascending,
 * its range projection and the other two providers are descending. Only
 * inspect date keys outside the chosen interval. Never sort the source. */
function selectDays<Row>(
  source: IndexedDays<Row> | undefined, range: ReturnType<typeof bounds>,
  key: (row: Row) => string, components: (row: Row) => number[],
): { days: Row[]; coverage: ProviderYear['coverage'] } {
  if (!source || canonicalZone(source.verifiedTimeZone) !== range.timezone) {
    return { days: [], coverage: 'unverified' };
  }
  const rows = source.days;
  const ascending = rows.length > 1 && key(rows[0]) < key(rows[rows.length - 1]);
  const at = (index: number) => rows[ascending ? rows.length - 1 - index : index];
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (key(at(middle)) > range.endDateISO) low = middle + 1;
    else high = middle;
  }
  const days: Row[] = [];
  let coverage = source.coverage;
  let total = 0;
  let previousDate = '';
  let previousTokens = 0;
  for (let index = low; index < rows.length; index++) {
    const row = at(index);
    const date = key(row);
    if (date < range.startDateISO) break;
    // Some proxy-derived Claude buckets may contain fractional counts.
    // Preserve independently usable days without rounding or zero-filling.
    const values = components(row);
    if (values.some(n => !Number.isSafeInteger(n) || n < 0)) {
      coverage = 'partial';
      continue;
    }
    const tokens = values.reduce((sum, n) => sum + n, 0);
    // The shared daily projection retains the largest duplicate, not the sum.
    if (date !== previousDate) previousTokens = 0;
    total += Math.max(0, tokens - previousTokens);
    if (!Number.isSafeInteger(total)) return { days: [], coverage: 'partial' };
    previousTokens = Math.max(tokens, previousTokens);
    previousDate = date;
    days.push(row);
  }
  return { days, coverage };
}

function summarize(
  provider: UsageProvider, coverage: ProviderYear['coverage'], days: readonly ApiHeatmapDailyUsage[],
): ProviderYear {
  const observedDays = days.length;
  const estimateKind = provider === 'claude' ? 'claudeEstimate' : 'apiEquivalent';
  if (!observedDays) {
    return { coverage, estimateKind, observedDays, activeDays: null, processedTokens: null,
      estimateUSD: null, pricedTokens: null, unpricedTokens: null, pricing: 'empty' };
  }

  // The shared projection already checks per-provider token and USD sums.
  let processedTokens = 0;
  let activeDays = 0;
  let pricedTokens = 0;
  let estimateUSD: number | null = null;
  for (const day of days) {
    processedTokens += day.tokens;
    if (day.tokens > 0) activeDays++;
    if (day.amountUSD === null || day.pricedCount + day.unpricedCount !== day.tokens) continue;
    pricedTokens += day.pricedCount;
    estimateUSD = (estimateUSD ?? 0) + day.amountUSD;
  }
  const unpricedTokens = processedTokens - pricedTokens;
  // An explicitly priced empty row cannot price a different, unknown day.
  if (processedTokens > 0 && pricedTokens === 0) estimateUSD = null;
  const pricing = estimateUSD === null ? 'unpriced' : unpricedTokens ? 'partial' : 'complete';
  return { coverage, estimateKind, observedDays, activeDays, processedTokens,
    pricing, estimateUSD, pricedTokens, unpricedTokens };
}

/** On-demand projection over verified civil rows. No range readers or records. */
export function buildAnnualReview(input: AnnualInput): AnnualReview {
  const range = bounds(input);
  const selected = {
    claude: selectDays(input.claude, range, row => row.date, ({ data }) =>
      [data.totalInputTokens, data.totalOutputTokens, data.totalCacheCreationTokens, data.totalCacheReadTokens]),
    codex: selectDays(input.codex, range, row => row.day, row => [row.total.processed]),
    antigravity: selectDays(input.antigravity, range, row => row.day, row => [row.totals.processed]),
  };
  const daily = buildApiHeatmapDaily(selected.claude.days, selected.codex.days, {
    ...range, provider: 'all', metric: 'apiEquivalent', showAmounts: true,
  }, undefined, selected.antigravity.days);

  // Ignore the heatmap's empty calendar padding. A real zero-token row
  // remains distinguishable because amount projection is enabled.
  const summaries: AnnualReview['providers'] = {};
  const activity = new Map<string, number>();
  let observedSources = 0;
  let activeSources = 0;
  let complete = true;
  for (const provider of providers) {
    if (!input[provider]) continue;
    const { coverage } = selected[provider];
    const days: ApiHeatmapDailyUsage[] = [];
    for (const [date, row] of Object.entries(daily)) {
      const day = row[provider];
      if (!day || day.pricingStatus === 'empty') continue;
      days.push(day);
      if (day.tokens > 0) activity.set(date, (activity.get(date) ?? 0) + 1);
    }
    const summary = summarize(provider, coverage, days);
    summaries[provider] = summary;
    if (days.length) observedSources++;
    if (summary.activeDays) activeSources++;
    if (coverage !== 'complete' || !days.length) complete = false;
  }

  const modelChanges: AnnualReview['modelChanges'] = [];
  for (const provider of ['claude', 'antigravity'] as const) {
    if (summaries[provider]?.coverage !== 'complete') continue;
    const change = modelChange(provider, selected[provider].days);
    if (change) modelChanges.push(change);
  }

  const activeDatesByMonth: AnnualReview['activeDatesByMonth'] = {};
  let multiToolDays = 0;
  for (const [day, tools] of activity) {
    const month = Number(day.slice(5, 7));
    (activeDatesByMonth[month] ??= []).push({ day, tools });
    if (tools >= 2) multiToolDays++;
  }
  // Provider iteration can insert earlier dates last. Sort at most 31
  // observations per month without revisiting any provider's daily series.
  const months: AnnualReview['months'] = [];
  for (let month = 1; month <= 12; month++) {
    const dates = activeDatesByMonth[month];
    if (!dates) continue;
    dates.sort((a, b) => a.day.localeCompare(b.day));
    months.push({ month, activeDays: dates.length });
  }
  return {
    year: input.year, timeZone: input.timeZone, throughDay: range.endDateISO, yearToDate: range.yearToDate,
    coverage: !observedSources ? 'unavailable' : complete ? 'complete' : 'partial',
    providers: summaries, modelChanges,
    activeDays: observedSources ? activity.size : null,
    multiToolDays: multiToolDays > 0 || (complete && activeSources >= 2) ? multiToolDays : null,
    months, activeDatesByMonth,
  };
}
