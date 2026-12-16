import {
  antigravityAchievementFamily,
  claudeAchievementFamily,
  codexModelFamily,
  normalizeCodexAchievementModel,
} from '../achievementModels';
import { resolveCurrencyDisplay } from '../currencyDisplay';
import { dayKeyInZone } from '../dateKeys';
import type { AnnualReviewCopy } from '../i18n';
import type { UsageProvider } from '../providers/providerTypes';
import type {
  AnnualArchetypeKey,
  AnnualCardLayout,
  AnnualCardOptions,
  AnnualCardTheme,
  AnnualEffortSlice,
  AnnualHeatmapCell,
  AnnualInput,
  AnnualModelShift,
  AnnualProfile,
  AnnualProviderProfile,
  AnnualReview,
  IndexedDays,
} from './types';

export const ANNUAL_CARD_THEMES: readonly AnnualCardTheme[] = ['telemetry', 'editorial', 'aurora'];
export const ANNUAL_CARD_LAYOUTS: readonly AnnualCardLayout[] = ['portrait', 'engineering', 'github', 'anonymous'];

export function defaultAnnualCardOptions(theme: AnnualCardTheme = 'telemetry'): AnnualCardOptions {
  return {
    theme,
    layout: 'portrait',
    showEstimate: true,
    showToolsAndModels: true,
    showPeakMonths: true,
    showMilestones: true,
    showAttribution: true,
  };
}

export function normalizeAnnualCardTheme(value: unknown, fallback: AnnualCardTheme = 'telemetry'): AnnualCardTheme {
  return value === 'telemetry' || value === 'editorial' || value === 'aurora' ? value : fallback;
}

export function normalizeAnnualCardLayout(value: unknown): AnnualCardLayout {
  return value === 'portrait' || value === 'engineering' || value === 'github' || value === 'anonymous'
    ? value
    : 'portrait';
}

const CLAUDE_FAMILY_LABELS: Record<string, string> = {
  sonnet: 'Sonnet',
  opus: 'Opus',
  haiku: 'Haiku',
  fable: 'Fable',
};

const ANTIGRAVITY_FAMILY_LABELS: Record<string, string> = {
  'gemini-neon': 'Gemini Neon',
  'gemini-pro': 'Gemini Pro',
  'gemini-flash': 'Gemini Flash',
};

export function formatCodexFamilyLabel(rawModel: string): string | null {
  const family = codexModelFamily(rawModel);
  if (family === 'astra') return 'GPT Astra';
  if (family === 'sol') return 'GPT Sol';
  if (family === 'luna') return 'GPT Luna';
  const normalized = normalizeCodexAchievementModel(rawModel);
  if (!normalized) return null;
  if (normalized.startsWith('gpt-5.5')) return 'GPT-5.5';
  if (normalized.startsWith('gpt-5.4')) return 'GPT-5.4';
  if (normalized.startsWith('gpt-5')) return 'GPT-5';
  if (normalized.startsWith('gpt-4.1')) return 'GPT-4.1';
  if (normalized.startsWith('gpt-4o')) return 'GPT-4o';
  if (normalized === 'o3') return 'o3';
  if (normalized === 'o4-mini') return 'o4-mini';
  if (/^gpt-\d+(?:\.\d+)?-terra(?:-|$)/.test(normalized)) return 'GPT Terra';
  return null;
}

function canonicalZone(timeZone: string | null): string | null {
  if (!timeZone) return null;
  try {
    return new Intl.DateTimeFormat('en', { timeZone }).resolvedOptions().timeZone;
  } catch {
    return null;
  }
}

function selectYearRows<Row>(
  source: IndexedDays<Row> | undefined,
  timeZone: string,
  startDateISO: string,
  endDateISO: string,
  key: (row: Row) => string,
): Row[] {
  const targetZone = canonicalZone(timeZone);
  if (!source || !targetZone || canonicalZone(source.verifiedTimeZone) !== targetZone) return [];
  const rows = source.days;
  if (!rows.length) return [];
  const ascending = rows.length > 1 && key(rows[0]) < key(rows[rows.length - 1]);
  const at = (index: number) => rows[ascending ? rows.length - 1 - index : index];
  let low = 0;
  let high = rows.length;
  while (low < high) {
    const middle = Math.floor((low + high) / 2);
    if (key(at(middle)) > endDateISO) low = middle + 1;
    else high = middle;
  }
  const picked: Row[] = [];
  for (let index = low; index < rows.length; index++) {
    const row = at(index);
    const date = key(row);
    if (date < startDateISO) break;
    picked.push(row);
  }
  return picked;
}

function safeNonNegativeInt(value: unknown): number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 ? value : 0;
}

function addSafe(a: number, b: number): number {
  const sum = a + b;
  return Number.isSafeInteger(sum) ? sum : Number.MAX_SAFE_INTEGER;
}

function computeLongestStreak(sortedDayKeys: readonly string[]): number {
  if (!sortedDayKeys.length) return 0;
  let best = 1;
  let current = 1;
  let previousMs = Date.parse(sortedDayKeys[0] + 'T00:00:00Z');
  for (let i = 1; i < sortedDayKeys.length; i++) {
    const nextMs = Date.parse(sortedDayKeys[i] + 'T00:00:00Z');
    const diffDays = Math.round((nextMs - previousMs) / 86_400_000);
    if (diffDays === 1) {
      current++;
      if (current > best) best = current;
    } else if (diffDays > 1) {
      current = 1;
    }
    previousMs = nextMs;
  }
  return best;
}

function buildHeatmapCells(
  year: number,
  dailyTokens: ReadonlyMap<string, number>,
): { weeks: number; cells: AnnualHeatmapCell[] } {
  const jan1 = new Date(Date.UTC(year, 0, 1));
  const jan1Dow = jan1.getUTCDay(); // 0 = Sun
  const isLeap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
  const totalDays = isLeap ? 366 : 365;
  const positiveValues = [...dailyTokens.values()].filter(v => v > 0).sort((a, b) => a - b);
  const q1 = positiveValues.length ? positiveValues[Math.floor(positiveValues.length * 0.25)] : 0;
  const q2 = positiveValues.length ? positiveValues[Math.floor(positiveValues.length * 0.5)] : 0;
  const q3 = positiveValues.length ? positiveValues[Math.floor(positiveValues.length * 0.78)] : 0;

  const cells: AnnualHeatmapCell[] = [];
  let maxWeek = 0;
  for (let offset = 0; offset < totalDays; offset++) {
    const d = new Date(Date.UTC(year, 0, 1 + offset));
    const key = d.toISOString().slice(0, 10);
    const week = Math.floor((jan1Dow + offset) / 7);
    const dayOfWeek = (jan1Dow + offset) % 7;
    if (week > maxWeek) maxWeek = week;
    const tokens = dailyTokens.get(key) ?? 0;
    let level: 0 | 1 | 2 | 3 | 4 = 0;
    if (tokens > 0) {
      if (tokens >= q3 && q3 > 0) level = 4;
      else if (tokens >= q2 && q2 > 0) level = 3;
      else if (tokens >= q1 && q1 > 0) level = 2;
      else level = 1;
    }
    cells.push({ week, dayOfWeek, level });
  }
  return { weeks: maxWeek + 1, cells };
}

function normalizePercentages(values: readonly number[]): number[] {
  const sum = values.reduce((acc, v) => acc + v, 0);
  if (sum <= 0) return values.map(() => 0);
  const raw = values.map(v => (v / sum) * 100);
  const floored = raw.map(v => Math.floor(v));
  let remainder = 100 - floored.reduce((acc, v) => acc + v, 0);
  const order = raw
    .map((v, i) => ({ i, frac: v - floored[i] }))
    .sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < order.length && remainder > 0; k++) {
    floored[order[k].i]++;
    remainder--;
  }
  return floored;
}

function chooseArchetype(params: {
  activeDays: number;
  activeMonths: number;
  longestStreak: number;
  multiToolDays: number | null;
  activeProviders: number;
  overallCacheHitRate: number | null;
  totalCachedTokens: number;
  codexSubagentShare: number | null;
  highEffortShare: number;
}): AnnualArchetypeKey {
  if (params.activeDays <= 1) return 'firstStep';
  if (
    params.activeProviders >= 2 &&
    params.multiToolDays !== null &&
    (params.multiToolDays >= 10 || params.multiToolDays >= Math.max(3, Math.ceil(params.activeDays * 0.25)))
  ) {
    return 'multiToolNavigator';
  }
  if (
    params.overallCacheHitRate !== null &&
    params.overallCacheHitRate >= 0.6 &&
    params.totalCachedTokens >= 500_000
  ) {
    return 'cacheArchitect';
  }
  if (
    (params.codexSubagentShare !== null && params.codexSubagentShare >= 0.22) ||
    params.highEffortShare >= 0.45
  ) {
    return 'deepReasoner';
  }
  if (params.activeMonths >= 6 || params.longestStreak >= 14) {
    return 'steadyBuilder';
  }
  return 'sprintFinisher';
}

/**
 * Pure read-only profile builder over verified civil-year data.
 * Never reads raw transcripts, project names, file paths, prompts or credentials.
 */
export function buildAnnualProfile(
  input: AnnualInput,
  review: AnnualReview,
): AnnualProfile | null {
  if (!review.activeDays || review.coverage === 'unavailable') return null;
  const startDateISO = `${review.year}-01-01`;
  const endDateISO = review.throughDay;
  const today = dayKeyInZone(new Date(input.now), input.timeZone);
  if (!today) return null;

  const dailyTokens = new Map<string, number>();
  const addDayTokens = (day: string, tokens: number) => {
    if (tokens > 0) dailyTokens.set(day, addSafe(dailyTokens.get(day) ?? 0, tokens));
  };

  // Deduplicated per-provider token & engineering components from selected year rows.
  const providerRows: Omit<AnnualProviderProfile, 'sharePercent'>[] = [];
  const topModels: { provider: UsageProvider; label: string }[] = [];

  // 1. Claude
  const claudeSummary = review.providers.claude;
  if (claudeSummary?.activeDays && claudeSummary.processedTokens !== null) {
    const rows = selectYearRows(input.claude, review.timeZone, startDateISO, endDateISO, row => row.date);
    const byDate = new Map<string, { input: number; cached: number; fresh: number; output: number; total: number }>();
    const modelTotals = new Map<string, number>();
    for (const row of rows) {
      const freshIn = safeNonNegativeInt(row.data.totalInputTokens);
      const cacheWrite = safeNonNegativeInt(row.data.totalCacheCreationTokens);
      const cacheRead = safeNonNegativeInt(row.data.totalCacheReadTokens);
      const output = safeNonNegativeInt(row.data.totalOutputTokens);
      const inputAll = addSafe(addSafe(freshIn, cacheWrite), cacheRead);
      const total = addSafe(inputAll, output);
      const existing = byDate.get(row.date);
      if (!existing || total > existing.total) {
        byDate.set(row.date, { input: inputAll, cached: cacheRead, fresh: addSafe(freshIn, cacheWrite), output, total });
      }
      if (row.data.modelBreakdown) {
        for (const [modelName, stats] of Object.entries(row.data.modelBreakdown)) {
          const fam = claudeAchievementFamily(modelName);
          if (!fam) continue;
          const label = CLAUDE_FAMILY_LABELS[fam];
          const tok = addSafe(
            addSafe(safeNonNegativeInt(stats.inputTokens), safeNonNegativeInt(stats.outputTokens)),
            addSafe(safeNonNegativeInt(stats.cacheCreationTokens), safeNonNegativeInt(stats.cacheReadTokens)),
          );
          if (label && tok > 0) modelTotals.set(label, addSafe(modelTotals.get(label) ?? 0, tok));
        }
      }
    }
    let inputTokens = 0;
    let cachedTokens = 0;
    let freshTokens = 0;
    let outputTokens = 0;
    for (const [date, item] of byDate) {
      inputTokens = addSafe(inputTokens, item.input);
      cachedTokens = addSafe(cachedTokens, item.cached);
      freshTokens = addSafe(freshTokens, item.fresh);
      outputTokens = addSafe(outputTokens, item.output);
      addDayTokens(date, item.total);
    }
    const cacheHitRate = inputTokens > 0 ? Math.min(1, cachedTokens / inputTokens) : null;
    providerRows.push({
      provider: 'claude',
      activeDays: claudeSummary.activeDays,
      processedTokens: claudeSummary.processedTokens,
      inputTokens,
      cachedTokens,
      freshTokens,
      outputTokens,
      cacheHitRate,
      estimateUSD: claudeSummary.estimateUSD,
      pricing: claudeSummary.pricing,
    });
    const topClaude = [...modelTotals.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topClaude) topModels.push({ provider: 'claude', label: topClaude[0] });
  }

  // 2. Codex
  let codexThreads = 0;
  let codexChildThreads = 0;
  let codexReasoningTokens = 0;
  let codexOutputTotal = 0;
  const codexSummary = review.providers.codex;
  if (codexSummary?.activeDays && codexSummary.processedTokens !== null) {
    const rows = selectYearRows(input.codex, review.timeZone, startDateISO, endDateISO, row => row.day);
    const byDate = new Map<string, {
      input: number; cached: number; fresh: number; output: number; reasoning: number;
      processed: number; threads: number; childThreads: number;
    }>();
    for (const row of rows) {
      const inputAll = safeNonNegativeInt(row.total.input);
      const cached = Math.min(inputAll, safeNonNegativeInt(row.total.cachedInput));
      const output = safeNonNegativeInt(row.total.output);
      const reasoning = Math.min(output, safeNonNegativeInt(row.total.reasoning));
      const fresh = Math.max(0, inputAll - cached);
      const processed = safeNonNegativeInt(row.total.processed);
      const existing = byDate.get(row.day);
      if (!existing || processed > existing.processed) {
        byDate.set(row.day, {
          input: inputAll, cached, fresh, output, reasoning, processed,
          threads: safeNonNegativeInt(row.threads),
          childThreads: safeNonNegativeInt(row.childThreads),
        });
      }
    }
    let inputTokens = 0;
    let cachedTokens = 0;
    let freshTokens = 0;
    let outputTokens = 0;
    for (const [date, item] of byDate) {
      inputTokens = addSafe(inputTokens, item.input);
      cachedTokens = addSafe(cachedTokens, item.cached);
      freshTokens = addSafe(freshTokens, item.fresh);
      outputTokens = addSafe(outputTokens, item.output);
      codexReasoningTokens = addSafe(codexReasoningTokens, item.reasoning);
      codexOutputTotal = addSafe(codexOutputTotal, item.output);
      codexThreads = addSafe(codexThreads, item.threads);
      codexChildThreads = addSafe(codexChildThreads, item.childThreads);
      addDayTokens(date, item.processed);
    }
    const cacheHitRate = inputTokens > 0 ? Math.min(1, cachedTokens / inputTokens) : null;
    providerRows.push({
      provider: 'codex',
      activeDays: codexSummary.activeDays,
      processedTokens: codexSummary.processedTokens,
      inputTokens,
      cachedTokens,
      freshTokens,
      outputTokens,
      cacheHitRate,
      estimateUSD: codexSummary.estimateUSD,
      pricing: codexSummary.pricing,
    });
    const suppModels = input.codexSupplement?.models ?? [];
    const familyTotals = new Map<string, number>();
    for (const entry of suppModels) {
      const label = formatCodexFamilyLabel(entry.key);
      const tok = safeNonNegativeInt(entry.processed);
      if (label && tok > 0) familyTotals.set(label, addSafe(familyTotals.get(label) ?? 0, tok));
    }
    const topCodex = [...familyTotals.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topCodex) topModels.push({ provider: 'codex', label: topCodex[0] });
  }

  // 3. Antigravity
  const agSummary = review.providers.antigravity;
  if (agSummary?.activeDays && agSummary.processedTokens !== null) {
    const rows = selectYearRows(input.antigravity, review.timeZone, startDateISO, endDateISO, row => row.day);
    const byDate = new Map<string, { input: number; output: number; processed: number }>();
    const modelTotals = new Map<string, number>();
    for (const row of rows) {
      const inputAll = safeNonNegativeInt(row.totals.input);
      const output = safeNonNegativeInt(row.totals.output);
      const processed = safeNonNegativeInt(row.totals.processed);
      const existing = byDate.get(row.day);
      if (!existing || processed > existing.processed) {
        byDate.set(row.day, { input: inputAll, output, processed });
      }
      if (row.models) {
        for (const [modelName, stats] of Object.entries(row.models)) {
          const fam = antigravityAchievementFamily(modelName);
          if (!fam) continue;
          const label = ANTIGRAVITY_FAMILY_LABELS[fam];
          const tok = addSafe(safeNonNegativeInt(stats.inputTotal), safeNonNegativeInt(stats.outputTotal));
          if (label && tok > 0) modelTotals.set(label, addSafe(modelTotals.get(label) ?? 0, tok));
        }
      }
    }
    let inputTokens = 0;
    let outputTokens = 0;
    for (const [date, item] of byDate) {
      inputTokens = addSafe(inputTokens, item.input);
      outputTokens = addSafe(outputTokens, item.output);
      addDayTokens(date, item.processed);
    }
    providerRows.push({
      provider: 'antigravity',
      activeDays: agSummary.activeDays,
      processedTokens: agSummary.processedTokens,
      inputTokens,
      cachedTokens: 0,
      freshTokens: inputTokens,
      outputTokens,
      cacheHitRate: null,
      estimateUSD: agSummary.estimateUSD,
      pricing: agSummary.pricing,
    });
    const topAg = [...modelTotals.entries()].sort((a, b) => b[1] - a[1])[0];
    if (topAg) topModels.push({ provider: 'antigravity', label: topAg[0] });
  }

  providerRows.sort((a, b) => b.processedTokens - a.processedTokens);
  const shares = normalizePercentages(providerRows.map(p => p.processedTokens));
  const providers: AnnualProviderProfile[] = providerRows.map((row, idx) => ({
    ...row,
    sharePercent: shares[idx] ?? 0,
  }));
  // Sort topModels to match provider token share order for visual consistency.
  const providerOrder = new Map(providers.map((p, idx) => [p.provider, idx]));
  topModels.sort((a, b) => (providerOrder.get(a.provider) ?? 99) - (providerOrder.get(b.provider) ?? 99));

  let totalProcessedTokens = 0;
  let totalInputTokens = 0;
  let totalCachedTokens = 0;
  let totalFreshTokens = 0;
  let totalOutputTokens = 0;
  let cacheMeasuredInput = 0;
  let totalEstimateUSD: number | null = null;
  let hasCompletePricing = true;
  let hasAnyPricing = false;

  for (const p of providers) {
    totalProcessedTokens = addSafe(totalProcessedTokens, p.processedTokens);
    totalInputTokens = addSafe(totalInputTokens, p.inputTokens);
    totalCachedTokens = addSafe(totalCachedTokens, p.cachedTokens);
    totalFreshTokens = addSafe(totalFreshTokens, p.freshTokens);
    totalOutputTokens = addSafe(totalOutputTokens, p.outputTokens);
    if (p.cacheHitRate !== null) {
      cacheMeasuredInput = addSafe(cacheMeasuredInput, p.inputTokens);
    }
    if (p.estimateUSD !== null && Number.isFinite(p.estimateUSD)) {
      totalEstimateUSD = (totalEstimateUSD ?? 0) + p.estimateUSD;
      hasAnyPricing = true;
      if (p.pricing !== 'complete') hasCompletePricing = false;
    } else if (p.processedTokens > 0) {
      hasCompletePricing = false;
    }
  }
  const overallCacheHitRate = cacheMeasuredInput > 0 ? Math.min(1, totalCachedTokens / cacheMeasuredInput) : null;
  const estimateCoverage: AnnualProfile['estimateCoverage'] = !hasAnyPricing
    ? 'unpriced'
    : hasCompletePricing && review.coverage === 'complete'
      ? 'complete'
      : 'partial';

  // Monthly rhythm & streak
  const monthlyActiveDays = Array.from({ length: 12 }, () => 0);
  const allSortedDays: string[] = [];
  for (let m = 1; m <= 12; m++) {
    const entries = review.activeDatesByMonth[m];
    if (!entries?.length) continue;
    monthlyActiveDays[m - 1] = entries.length;
    for (const entry of entries) allSortedDays.push(entry.day);
  }
  allSortedDays.sort();
  const longestStreak = computeLongestStreak(allSortedDays);
  const peakMonthDays = review.months.length >= 2
    ? Math.max(...review.months.map(row => row.activeDays))
    : 0;
  const peakMonths = peakMonthDays > 0
    ? review.months.filter(row => row.activeDays === peakMonthDays).map(row => row.month)
    : [];

  // Model shifts across all three providers
  const modelShifts: AnnualModelShift[] = review.modelChanges.map(change => ({
    provider: change.provider,
    firstHalf: CLAUDE_FAMILY_LABELS[change.firstHalf.family]
      ?? ANTIGRAVITY_FAMILY_LABELS[change.firstHalf.family]
      ?? change.firstHalf.family,
    secondHalf: CLAUDE_FAMILY_LABELS[change.secondHalf.family]
      ?? ANTIGRAVITY_FAMILY_LABELS[change.secondHalf.family]
      ?? change.secondHalf.family,
  }));
  if (
    input.codexSupplement?.h1Family &&
    input.codexSupplement?.h2Family &&
    input.codexSupplement.h1Family !== input.codexSupplement.h2Family
  ) {
    modelShifts.push({
      provider: 'codex',
      firstHalf: input.codexSupplement.h1Family,
      secondHalf: input.codexSupplement.h2Family,
    });
  }

  // Codex effort distribution sorted by actual share desc (so top 3 never hide a bigger tier)
  const EFFORT_ORDER = ['xhigh', 'high', 'medium', 'low'];
  const effortRaw = (input.codexSupplement?.efforts ?? [])
    .filter(e => EFFORT_ORDER.includes(e.key.toLowerCase()) && safeNonNegativeInt(e.processed) > 0)
    .map(e => ({ key: e.key.toLowerCase(), processed: safeNonNegativeInt(e.processed) }))
    .sort((a, b) => b.processed - a.processed || EFFORT_ORDER.indexOf(a.key) - EFFORT_ORDER.indexOf(b.key));
  const effortShares = normalizePercentages(effortRaw.map(e => e.processed));
  const codexEfforts: AnnualEffortSlice[] = effortRaw.map((e, i) => ({
    key: e.key,
    sharePercent: effortShares[i] ?? 0,
  }));
  const highEffortShare = codexEfforts
    .filter(e => e.key === 'high' || e.key === 'xhigh')
    .reduce((acc, e) => acc + e.sharePercent / 100, 0);

  const codexSubagentShare = codexThreads > 0 && codexChildThreads > 0
    ? Math.min(1, codexChildThreads / codexThreads)
    : null;
  const codexReasoningShare = codexOutputTotal > 0 && codexReasoningTokens > 0
    ? Math.min(1, codexReasoningTokens / codexOutputTotal)
    : null;

  const { weeks: heatmapWeeks, cells: heatmapCells } = buildHeatmapCells(review.year, dailyTokens);
  const milestonesCount = safeNonNegativeInt(input.milestonesCount);
  const currencyCode = resolveCurrencyDisplay(input.currencyCode).code;
  const archetype = chooseArchetype({
    activeDays: review.activeDays,
    activeMonths: review.months.length,
    longestStreak,
    multiToolDays: review.multiToolDays,
    activeProviders: providers.length,
    overallCacheHitRate,
    totalCachedTokens,
    codexSubagentShare,
    highEffortShare,
  });

  return {
    year: review.year,
    yearToDate: review.yearToDate,
    throughDay: review.throughDay,
    coverage: review.coverage,
    currencyCode,
    activeDays: review.activeDays,
    activeMonths: review.months.length,
    longestStreak,
    multiToolDays: review.multiToolDays,
    monthlyActiveDays,
    peakMonths,
    peakMonthDays,
    heatmapWeeks,
    heatmapCells,
    totalProcessedTokens,
    totalInputTokens,
    totalCachedTokens,
    totalFreshTokens,
    totalOutputTokens,
    overallCacheHitRate,
    totalEstimateUSD,
    estimateCoverage,
    providers,
    modelShifts,
    topModels,
    codexEfforts,
    codexThreads,
    codexChildThreads,
    codexSubagentShare,
    codexReasoningShare,
    milestonesCount,
    archetype,
  };
}

export function formatAnnualTokens(value: number): string {
  const abs = Math.abs(value);
  const fmt = (scaled: number) => scaled >= 100
    ? Math.round(scaled).toString()
    : scaled.toFixed(scaled >= 10 ? 1 : 2).replace(/\.0+$/, '').replace(/(\.\d)0$/, '$1');
  if (abs >= 1_000_000_000_000) return `${fmt(value / 1_000_000_000_000)}T`;
  if (abs >= 1_000_000_000) return `${fmt(value / 1_000_000_000)}B`;
  if (abs >= 1_000_000) return `${fmt(value / 1_000_000)}M`;
  if (abs >= 1_000) return `${fmt(value / 1_000)}K`;
  return String(Math.round(value));
}

export function formatAnnualCurrency(amountUsd: number, currencyCode: string, locale = 'en'): string {
  const pref = resolveCurrencyDisplay(currencyCode);
  const converted = amountUsd * pref.unitsPerUsd;
  const rounded = converted >= 100 ? Math.round(converted) : Math.round(converted * 100) / 100;
  const formatted = new Intl.NumberFormat(locale, {
    maximumFractionDigits: converted >= 100 ? 0 : 2,
    minimumFractionDigits: converted >= 100 ? 0 : 2,
  }).format(rounded);
  return pref.code === 'USD' ? `$${formatted}` : `${pref.code} ${formatted}`;
}

export function providerDisplayName(provider: UsageProvider): string {
  if (provider === 'claude') return 'Claude';
  if (provider === 'codex') return 'Codex';
  return 'Antigravity';
}

export function buildAnnualMarkdown(
  profile: AnnualProfile,
  copy: AnnualReviewCopy,
  options: AnnualCardOptions,
  locale = 'en',
): string {
  const filename = `annual-review-${profile.year}-${options.layout}-${options.theme}.svg`;
  const alt = `${profile.year} ${copy.title}`;
  const lines: string[] = [];
  if (options.showAttribution) {
    lines.push(`[![${alt}](./${filename})](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage)`);
  } else {
    lines.push(`![${alt}](./${filename})`);
  }
  const summaryParts: string[] = [
    `${formatAnnualTokens(profile.totalProcessedTokens)} ${copy.tokensProcessed}`,
    `${profile.activeDays} ${copy.activeDays}`,
  ];
  if (profile.overallCacheHitRate !== null) {
    summaryParts.push(`${Math.round(profile.overallCacheHitRate * 100)}% ${copy.cacheHit}`);
  }
  if (
    options.layout !== 'engineering' &&
    options.layout !== 'anonymous' &&
    options.showEstimate &&
    profile.totalEstimateUSD !== null
  ) {
    summaryParts.push(
      `${formatAnnualCurrency(profile.totalEstimateUSD, profile.currencyCode, locale)} (${copy.estimateNotBilled})`,
    );
  }
  lines.push('');
  lines.push(summaryParts.join(' · '));
  if (options.showAttribution) {
    lines.push('');
    lines.push(`*${copy.creditLine} — [Claude Code Usage](https://github.com/ClaudeCodeUsage/ClaudeCodeUsage)*`);
  }
  return lines.join('\n') + '\n';
}
