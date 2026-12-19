import {
  dayKeyInZone,
  formatHourLabel,
  hourKeyInZone,
  resolveTimeZone,
  rollingDayKeysFromDayKey,
} from '../../dateKeys';
import { getPricingRevision, getStrictModelPricing } from '../../pricing';
import {
  freshInputPlusOutput,
  processedTokens,
  ProviderLimitSnapshot,
  ProviderSourceOutcome,
  ProviderThreadRole,
  ProviderTokenCounts,
} from '../providerTypes';
import { EquivalentCostBreakdown } from '../../weeklyValue';
import {
  AntigravityFileAggregate,
  AntigravityIndexCoverage,
  AntigravityIndexProgress,
  AntigravityIndexV1,
  AntigravityTimeBucket,
} from './antigravityIndex';
import {
  addProviderTokens,
  emptyProviderTokens,
  finiteNonNegativeInt,
  parseAntigravityModelEffort,
} from './antigravitySchema';

export interface AntigravityMetricTotals {
  processed: number;
  fresh: number;
  input: number;
  cachedInput: number;
  output: number;
  turns: number;
  checkpoints: number;
}

export type AntigravityPricingSource = 'custom' | 'runtime' | 'builtin' | 'unpriced';

export interface AntigravityModelCostSummary {
  breakdown: EquivalentCostBreakdown;
  priced: boolean;
  source: AntigravityPricingSource;
}

export interface AntigravityModelRow {
  model: string;
  baseModel: string;
  effort?: string;
  totals: AntigravityMetricTotals;
  apiEquivalent: EquivalentCostBreakdown;
  priced: boolean;
  pricingSource: AntigravityPricingSource;
}

export interface AntigravityHourlyUsageView {
  hour: string;
  label: string;
  totals: AntigravityMetricTotals;
  apiEquivalent: EquivalentCostBreakdown;
}

export interface AntigravityDailyUsageView {
  day: string;
  totals: AntigravityMetricTotals;
  apiEquivalent: EquivalentCostBreakdown;
  models: Record<string, ProviderTokenCounts>;
}

export interface AntigravityMonthlyUsageView {
  month: string;
  totals: AntigravityMetricTotals;
  apiEquivalent: EquivalentCostBreakdown;
}

export interface AntigravitySessionView {
  projectKey?: string;
  projectName?: string;
  sessionKey: string;
  shortId: string;
  role: ProviderThreadRole;
  firstTimestamp: number;
  lastTimestamp: number;
  durationMs: number;
  turns: number;
  checkpoints: number;
  subagentCalls: number;
  models: string[];
  efforts: string[];
  totals: AntigravityMetricTotals;
  cacheHitRate: number;
  apiEquivalent: EquivalentCostBreakdown;
  qualityFlags: string[];
  dayMembership?: string[];
  modelUsage?: Record<string, ProviderTokenCounts>;
}

export interface AntigravityProjectRow {
  projectKey?: string;
  name: string;
  attributed: boolean;
  sessions: number;
  turns: number;
  totals: AntigravityMetricTotals;
  apiEquivalent: EquivalentCostBreakdown;
}

export interface AntigravityScopeView {
  totals: AntigravityMetricTotals;
  cacheHitRate: number;
  sessions: number;
  rootSessions: number;
  subagentSessions: number;
  apiEquivalent: EquivalentCostBreakdown;
  models: AntigravityModelRow[];
  partial: boolean;
}

export interface AntigravityUsageRange {
  scope: AntigravityScopeView;
  daily: AntigravityDailyUsageView[];
  hourly: AntigravityHourlyUsageView[];
  projects: AntigravityProjectRow[];
  sessions: AntigravitySessionView[];
  partial: boolean;
}

type AntigravityRangeReader = (
  acceptsDay: (day: string) => boolean,
  singleDay: string | null,
  section: 'overview' | 'sessions' | 'workspaces' | 'insights',
  sessionExport?: 'all' | 'range',
) => AntigravityUsageRange;

const MAX_ANTIGRAVITY_RECENT_SESSIONS = 1000;

export interface AntigravityUsageView {
  provider: 'antigravity';
  /** Nonenumerable host reader over the accepted in-memory calendar buckets. */
  readUsageRange?: AntigravityRangeReader;
  snapshotDay: string;
  timeZone: string;
  pricingRevision: number;
  today: AntigravityScopeView & {
    hourly: AntigravityHourlyUsageView[];
  };
  last30Days: AntigravityScopeView & {
    daily: AntigravityDailyUsageView[];
    hourlyByDay: Record<string, AntigravityHourlyUsageView[]>;
  };
  allTime: AntigravityScopeView & {
    monthly: AntigravityMonthlyUsageView[];
  };
  sessions: AntigravitySessionView[];
  projects: AntigravityProjectRow[];
  dailyForHeatmap: AntigravityDailyUsageView[];
  coverage: AntigravityIndexCoverage;
  qualityFlags: Record<string, number>;
  limits: ProviderLimitSnapshot[];
  limit: ProviderLimitSnapshot | null;
}

export interface AntigravityProviderSnapshot {
  /** File key → unique registered folder. Display names never enter the index. */
  projectLabels?: ReadonlyMap<string, { key: string; name: string }>;
  provider: 'antigravity';
  index: AntigravityIndexV1;
  limits: ProviderLimitSnapshot[];
  limit: ProviderLimitSnapshot | null;
  quotaErrorCode?: string;
}

export interface AntigravityProviderResult {
  outcome: ProviderSourceOutcome;
  indexChanged?: boolean;
  failureCode?: string;
  snapshot: AntigravityProviderSnapshot;
  progress?: AntigravityIndexProgress;
}

export function emptyAntigravityTotals(): AntigravityMetricTotals {
  return {
    processed: 0,
    fresh: 0,
    input: 0,
    cachedInput: 0,
    output: 0,
    turns: 0,
    checkpoints: 0,
  };
}

function addTotals(
  target: AntigravityMetricTotals,
  tokens: ProviderTokenCounts,
  turns: number,
  checkpoints: number,
): void {
  const input = finiteNonNegativeInt(tokens.inputTotal);
  const cached = Math.min(input, finiteNonNegativeInt(tokens.cachedInput ?? 0));
  const output = finiteNonNegativeInt(tokens.outputTotal);
  target.input += input;
  target.cachedInput += cached;
  target.output += output;
  target.processed += processedTokens({ inputTotal: input, cachedInput: cached, outputTotal: output });
  target.fresh += freshInputPlusOutput({ inputTotal: input, cachedInput: cached, outputTotal: output });
  target.turns += finiteNonNegativeInt(turns);
  target.checkpoints += finiteNonNegativeInt(checkpoints);
}

function cacheHitRate(totals: AntigravityMetricTotals): number {
  return totals.input > 0 ? Math.min(1, totals.cachedInput / totals.input) : 0;
}

export function emptyEquivalentCost(): EquivalentCostBreakdown {
  return {
    equivalentUsd: 0,
    freshInputUsd: 0,
    cachedInputUsd: 0,
    outputUsd: 0,
    pricedTokens: 0,
    totalTokens: 0,
    pricingCoverage: 0,
  };
}

export function priceAntigravityModelTokens(
  model: string,
  tokens: ProviderTokenCounts,
): AntigravityModelCostSummary {
  const identity = parseAntigravityModelEffort(model);
  const resolved = getStrictModelPricing(identity.model, identity.baseModel);
  const inputTotal = finiteNonNegativeInt(tokens.inputTotal);
  const cachedInput = Math.min(inputTotal, finiteNonNegativeInt(tokens.cachedInput ?? 0));
  const outputTotal = finiteNonNegativeInt(tokens.outputTotal);
  const totalTokens = inputTotal + outputTotal;

  if (!resolved) {
    return {
      breakdown: {
        ...emptyEquivalentCost(),
        totalTokens,
      },
      priced: false,
      source: 'unpriced',
    };
  }

  const freshInputUsd = (inputTotal - cachedInput) * finiteNonNegativeIntRate(resolved.pricing.input_cost_per_token);
  const cachedInputUsd = cachedInput * finiteNonNegativeIntRate(resolved.pricing.cache_read_input_token_cost);
  const outputUsd = outputTotal * finiteNonNegativeIntRate(resolved.pricing.output_cost_per_token);

  return {
    breakdown: {
      equivalentUsd: freshInputUsd + cachedInputUsd + outputUsd,
      freshInputUsd,
      cachedInputUsd,
      outputUsd,
      pricedTokens: totalTokens,
      totalTokens,
      pricingCoverage: totalTokens > 0 ? 1 : 0,
    },
    priced: true,
    source: resolved.source,
  };
}

function finiteNonNegativeIntRate(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : 0;
}

function summarizeEquivalentMap(models: Record<string, ProviderTokenCounts>): EquivalentCostBreakdown {
  let equivalentUsd = 0;
  let freshInputUsd = 0;
  let cachedInputUsd = 0;
  let outputUsd = 0;
  let pricedTokens = 0;
  let totalTokens = 0;

  for (const [model, tokens] of Object.entries(models)) {
    const priced = priceAntigravityModelTokens(model, tokens).breakdown;
    equivalentUsd += priced.equivalentUsd;
    freshInputUsd += priced.freshInputUsd;
    cachedInputUsd += priced.cachedInputUsd;
    outputUsd += priced.outputUsd;
    pricedTokens += priced.pricedTokens;
    totalTokens += priced.totalTokens;
  }

  return {
    equivalentUsd,
    freshInputUsd,
    cachedInputUsd,
    outputUsd,
    pricedTokens,
    totalTokens,
    pricingCoverage: totalTokens > 0 ? pricedTokens / totalTokens : 0,
  };
}

function buildModelRows(models: Record<string, ProviderTokenCounts>): AntigravityModelRow[] {
  const rows: AntigravityModelRow[] = [];
  for (const [model, tokens] of Object.entries(models)) {
    const identity = parseAntigravityModelEffort(model);
    const totals = emptyAntigravityTotals();
    addTotals(totals, tokens, 0, 0);
    const priced = priceAntigravityModelTokens(model, tokens);
    rows.push({
      model,
      baseModel: identity.baseModel,
      ...(identity.effort ? { effort: identity.effort } : {}),
      totals,
      apiEquivalent: priced.breakdown,
      priced: priced.priced,
      pricingSource: priced.source,
    });
  }
  rows.sort(
    (left, right) =>
      right.apiEquivalent.equivalentUsd - left.apiEquivalent.equivalentUsd ||
      right.totals.processed - left.totals.processed ||
      left.model.localeCompare(right.model),
  );
  return rows;
}

interface ZoneSlot {
  day: string;
  month: string;
  hour: string | null;
  bucket: AntigravityTimeBucket;
}

function extractFileZoneSlots(
  file: AntigravityFileAggregate,
  timeZone: string,
  onAmbiguousDay?: (day: string, lastDay: string) => void,
): ZoneSlot[] {
  const slots: ZoneSlot[] = [];
  for (const [utcHour, bucket] of Object.entries(file.utcHours)) {
    const timestamp = Date.parse(`${utcHour}:00:00Z`);
    if (!Number.isFinite(timestamp)) continue;
    const date = new Date(timestamp);
    const day = dayKeyInZone(date, timeZone);
    const hour = hourKeyInZone(date, timeZone);
    if (!day || !hour) continue;
    const lastDay = onAmbiguousDay && hour === '23' && dayKeyInZone(new Date(timestamp + 3_599_999), timeZone);
    if (lastDay && lastDay !== day) {
      onAmbiguousDay?.(day, lastDay);
      continue;
    }
    slots.push({ day, month: day.slice(0, 7), hour, bucket });
  }
  if (file.utcDays) {
    for (const [utcDay, bucket] of Object.entries(file.utcDays)) {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(utcDay)) continue;
      if (onAmbiguousDay && timeZone !== 'UTC') {
        const start = Date.parse(utcDay + 'T00:00:00Z');
        const firstDay = dayKeyInZone(new Date(start), timeZone);
        const lastDay = dayKeyInZone(new Date(start + 86_399_999), timeZone);
        if (firstDay && firstDay !== lastDay) {
          onAmbiguousDay(firstDay, lastDay);
          continue;
        }
      }
      slots.push({ day: utcDay, month: utcDay.slice(0, 7), hour: null, bucket });
    }
  }
  return slots;
}

function mergeModelsInto(
  target: Record<string, ProviderTokenCounts>,
  source: Record<string, ProviderTokenCounts>,
): void {
  for (const [model, tokens] of Object.entries(source)) {
    const existing = target[model] ?? (target[model] = emptyProviderTokens());
    addProviderTokens(existing, tokens);
  }
}

type ProjectAccumulator = {
  label?: { key: string; name: string };
  sessions: number;
  totals: AntigravityMetricTotals;
  models: Record<string, ProviderTokenCounts>;
};

function addProjectSession(
  groups: Map<string, ProjectAccumulator>,
  label: ProjectAccumulator['label'],
  slots: readonly { bucket: AntigravityTimeBucket }[],
): void {
  const key = label?.key ?? '';
  let group = groups.get(key);
  if (!group) {
    group = { label, sessions: 0, totals: emptyAntigravityTotals(), models: Object.create(null) };
    groups.set(key, group);
  }
  group.sessions++;
  for (const { bucket } of slots) {
    addTotals(group.totals, bucket.tokens, bucket.turns, bucket.checkpoints);
    mergeModelsInto(group.models, bucket.models);
  }
}

function projectRows(groups: Map<string, ProjectAccumulator>): AntigravityProjectRow[] {
  return [...groups.values()].map(({ label, sessions, totals, models }) => ({
    ...(label ? { projectKey: label.key } : {}),
    name: label?.name ?? 'Unattributed',
    attributed: Boolean(label),
    sessions, turns: totals.turns, totals, apiEquivalent: summarizeEquivalentMap(models),
  })).sort((a, b) => Number(b.attributed) - Number(a.attributed) ||
    b.totals.processed - a.totals.processed || a.name.localeCompare(b.name));
}

function create24HourZeroGrid(): AntigravityHourlyUsageView[] {
  const hours: AntigravityHourlyUsageView[] = [];
  for (let h = 0; h < 24; h += 1) {
    const hour = String(h).padStart(2, '0');
    hours.push({
      hour,
      label: formatHourLabel(hour),
      totals: emptyAntigravityTotals(),
      apiEquivalent: emptyEquivalentCost(),
    });
  }
  return hours;
}

interface DayAccumulator {
  totals: AntigravityMetricTotals;
  models: Record<string, ProviderTokenCounts>;
  hours: Map<string, { totals: AntigravityMetricTotals; models: Record<string, ProviderTokenCounts> }>;
  sessions: Set<string>;
  rootSessions: Set<string>;
  subagentSessions: Set<string>;
}

function getOrCreateDay(map: Map<string, DayAccumulator>, day: string): DayAccumulator {
  let entry = map.get(day);
  if (!entry) {
    entry = {
      totals: emptyAntigravityTotals(),
      models: Object.create(null),
      hours: new Map(),
      sessions: new Set(),
      rootSessions: new Set(),
      subagentSessions: new Set(),
    };
    map.set(day, entry);
  }
  return entry;
}

function buildHourlyRows(
  hourMap: Map<string, { totals: AntigravityMetricTotals; models: Record<string, ProviderTokenCounts> }>,
): AntigravityHourlyUsageView[] {
  const rows = create24HourZeroGrid();
  for (const [hour, entry] of hourMap.entries()) {
    const idx = Number(hour);
    if (!Number.isInteger(idx) || idx < 0 || idx > 23) continue;
    rows[idx] = {
      hour,
      label: formatHourLabel(hour),
      totals: entry.totals,
      apiEquivalent: summarizeEquivalentMap(entry.models),
    };
  }
  return rows;
}

function compareAntigravitySessions(
  left: AntigravitySessionView,
  right: AntigravitySessionView,
): number {
  return right.lastTimestamp - left.lastTimestamp || left.sessionKey.localeCompare(right.sessionKey);
}

function buildAntigravitySessionView(
  file: AntigravityFileAggregate,
  label: { key: string; name: string } | undefined,
  dayMembership: string[],
  scoped?: {
    totals: AntigravityMetricTotals;
    models: Record<string, ProviderTokenCounts>;
  },
): AntigravitySessionView {
  let totals: AntigravityMetricTotals;
  let modelUsage: Record<string, ProviderTokenCounts>;
  if (scoped) {
    totals = scoped.totals;
    modelUsage = scoped.models;
  } else {
    totals = emptyAntigravityTotals();
    addTotals(totals, file.total, file.turns, file.checkpoints);
    modelUsage = file.models;
  }
  const session: AntigravitySessionView = {
    ...(label ? { projectKey: label.key, projectName: label.name } : {}),
    // The IDE and CLI can use the same conversation ID in distinct roots.
    // Use the root-qualified pseudonym for the view and its drawer.
    sessionKey: file.fileKey,
    shortId: file.shortId,
    role: file.role,
    firstTimestamp: file.firstTimestamp,
    lastTimestamp: file.lastTimestamp,
    durationMs:
      file.firstTimestamp > 0 && file.lastTimestamp >= file.firstTimestamp
        ? file.lastTimestamp - file.firstTimestamp
        : 0,
    turns: totals.turns,
    checkpoints: totals.checkpoints,
    subagentCalls: file.subagentCalls,
    models: Object.keys(modelUsage).sort(),
    efforts: Object.keys(file.efforts).sort(),
    totals,
    cacheHitRate: cacheHitRate(totals),
    apiEquivalent: summarizeEquivalentMap(modelUsage),
    qualityFlags: Object.keys(file.qualityFlags).sort(),
  };
  Object.defineProperties(session, {
    dayMembership: { value: dayMembership },
    modelUsage: { value: modelUsage },
  });
  return session;
}

/**
 * Project an Antigravity provider snapshot into the full dashboard view in
 * `timeZone`, enforcing `today <= last30Days <= allTime` monotonicity and
 * zero-filling configured civil ranges without scanning JSONL files.
 */
export function buildAntigravityUsageView(
  snapshot: AntigravityProviderSnapshot,
  options: { timeZone?: string; now?: number } = {},
): AntigravityUsageView {
  const timeZone = resolveTimeZone(options.timeZone ?? '');
  const now = options.now ?? Date.now();
  const snapshotDay = dayKeyInZone(new Date(now), timeZone);
  const rollingDays = rollingDayKeysFromDayKey(snapshotDay, 30);
  const rollingDaySet = new Set(rollingDays);
  const partial = !snapshot.index.coverage.complete;

  const dayMap = new Map<string, DayAccumulator>();
  const monthMap = new Map<string, { totals: AntigravityMetricTotals; models: Record<string, ProviderTokenCounts> }>();

  const allTotals = emptyAntigravityTotals();
  const allModels: Record<string, ProviderTokenCounts> = Object.create(null);
  const qualityFlags: Record<string, number> = Object.create(null);
  const sessions: AntigravitySessionView[] = [];
  const groups = new Map<string, ProjectAccumulator>();
  let allRootSessions = 0;
  let allSubagentSessions = 0;

  for (const file of Object.values(snapshot.index.files)) {
    for (const [flag, count] of Object.entries(file.qualityFlags)) {
      qualityFlags[flag] = (qualityFlags[flag] ?? 0) + count;
    }

    if (file.role === 'root') allRootSessions += 1;
    else if (file.role === 'subagent') allSubagentSessions += 1;

    const slots = extractFileZoneSlots(file, timeZone);
    const label = snapshot.projectLabels?.get(file.fileKey);
    addProjectSession(groups, label, slots);
    sessions.push(
      buildAntigravitySessionView(file, label, [...new Set(slots.map(({ day }) => day))]),
    );
    for (const slot of slots) {
      addTotals(allTotals, slot.bucket.tokens, slot.bucket.turns, slot.bucket.checkpoints);
      mergeModelsInto(allModels, slot.bucket.models);

      const dayAcc = getOrCreateDay(dayMap, slot.day);
      addTotals(dayAcc.totals, slot.bucket.tokens, slot.bucket.turns, slot.bucket.checkpoints);
      mergeModelsInto(dayAcc.models, slot.bucket.models);
      dayAcc.sessions.add(file.fileKey);
      if (file.role === 'root') dayAcc.rootSessions.add(file.fileKey);
      else if (file.role === 'subagent') dayAcc.subagentSessions.add(file.fileKey);

      if (slot.hour !== null) {
        let hourAcc = dayAcc.hours.get(slot.hour);
        if (!hourAcc) {
          hourAcc = { totals: emptyAntigravityTotals(), models: Object.create(null) };
          dayAcc.hours.set(slot.hour, hourAcc);
        }
        addTotals(hourAcc.totals, slot.bucket.tokens, slot.bucket.turns, slot.bucket.checkpoints);
        mergeModelsInto(hourAcc.models, slot.bucket.models);
      }

      let monthAcc = monthMap.get(slot.month);
      if (!monthAcc) {
        monthAcc = { totals: emptyAntigravityTotals(), models: Object.create(null) };
        monthMap.set(slot.month, monthAcc);
      }
      addTotals(monthAcc.totals, slot.bucket.tokens, slot.bucket.turns, slot.bucket.checkpoints);
      mergeModelsInto(monthAcc.models, slot.bucket.models);
    }
  }

  sessions.sort(compareAntigravitySessions);

  // Today scope
  const todayAcc = dayMap.get(snapshotDay);
  const todayTotals = todayAcc ? todayAcc.totals : emptyAntigravityTotals();
  const todayModelsMap = todayAcc ? todayAcc.models : Object.create(null);
  const todayHourly = buildHourlyRows(todayAcc ? todayAcc.hours : new Map());

  // Rolling 30 days scope (monotone: includes today)
  const rollingTotals = emptyAntigravityTotals();
  const rollingModelsMap: Record<string, ProviderTokenCounts> = Object.create(null);
  const rollingSessions = new Set<string>();
  const rollingRootSessions = new Set<string>();
  const rollingSubagentSessions = new Set<string>();
  const rollingDaily: AntigravityDailyUsageView[] = [];
  const hourlyByDay: Record<string, AntigravityHourlyUsageView[]> = Object.create(null);

  for (const day of rollingDays) {
    const acc = dayMap.get(day);
    if (acc) {
      rollingTotals.input += acc.totals.input;
      rollingTotals.cachedInput += acc.totals.cachedInput;
      rollingTotals.output += acc.totals.output;
      rollingTotals.processed += acc.totals.processed;
      rollingTotals.fresh += acc.totals.fresh;
      rollingTotals.turns += acc.totals.turns;
      rollingTotals.checkpoints += acc.totals.checkpoints;
      mergeModelsInto(rollingModelsMap, acc.models);
      acc.sessions.forEach((s) => rollingSessions.add(s));
      acc.rootSessions.forEach((s) => rollingRootSessions.add(s));
      acc.subagentSessions.forEach((s) => rollingSubagentSessions.add(s));
      rollingDaily.push({
        day,
        totals: acc.totals,
        apiEquivalent: summarizeEquivalentMap(acc.models),
        models: acc.models,
      });
      if (acc.hours.size > 0) {
        hourlyByDay[day] = buildHourlyRows(acc.hours);
      }
    } else {
      rollingDaily.push({
        day,
        totals: emptyAntigravityTotals(),
        apiEquivalent: emptyEquivalentCost(),
        models: Object.create(null),
      });
    }
  }

  // Monthly ascending rows
  const monthly: AntigravityMonthlyUsageView[] = [...monthMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, acc]) => ({
      month,
      totals: acc.totals,
      apiEquivalent: summarizeEquivalentMap(acc.models),
    }));

  // All daily rows sorted ascending for heatmaps
  const dailyForHeatmap: AntigravityDailyUsageView[] = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, acc]) => ({
      day,
      totals: acc.totals,
      apiEquivalent: summarizeEquivalentMap(acc.models),
      models: acc.models,
    }));

  // Guarantee today <= last30Days <= allTime in edge cases where clock < latest transcript date
  void rollingDaySet;

  const allTimeEquivalent = summarizeEquivalentMap(allModels);
  const view: AntigravityUsageView = {
    provider: 'antigravity',
    snapshotDay,
    timeZone,
    pricingRevision: getPricingRevision(),
    today: {
      totals: todayTotals,
      cacheHitRate: cacheHitRate(todayTotals),
      sessions: todayAcc ? todayAcc.sessions.size : 0,
      rootSessions: todayAcc ? todayAcc.rootSessions.size : 0,
      subagentSessions: todayAcc ? todayAcc.subagentSessions.size : 0,
      apiEquivalent: summarizeEquivalentMap(todayModelsMap),
      models: buildModelRows(todayModelsMap),
      hourly: todayHourly,
      partial,
    },
    last30Days: {
      totals: rollingTotals,
      cacheHitRate: cacheHitRate(rollingTotals),
      sessions: rollingSessions.size,
      rootSessions: rollingRootSessions.size,
      subagentSessions: rollingSubagentSessions.size,
      apiEquivalent: summarizeEquivalentMap(rollingModelsMap),
      models: buildModelRows(rollingModelsMap),
      daily: rollingDaily,
      hourlyByDay,
      partial,
    },
    allTime: {
      totals: allTotals,
      cacheHitRate: cacheHitRate(allTotals),
      sessions: sessions.length,
      rootSessions: allRootSessions,
      subagentSessions: allSubagentSessions,
      apiEquivalent: allTimeEquivalent,
      models: buildModelRows(allModels),
      monthly,
      partial,
    },
    sessions:
      sessions.length > MAX_ANTIGRAVITY_RECENT_SESSIONS
        ? sessions.slice(0, MAX_ANTIGRAVITY_RECENT_SESSIONS)
        : sessions,
    projects: projectRows(groups),
    dailyForHeatmap,
    coverage: snapshot.index.coverage,
    qualityFlags,
    limits: snapshot.limits,
    limit: snapshot.limit,
  };
  Object.defineProperty(view, 'readUsageRange', {
    value: buildAntigravityRangeReader(snapshot, view), enumerable: false, configurable: true,
  });
  return view;
}

function buildAntigravityRangeReader(
  snapshot: AntigravityProviderSnapshot,
  view: AntigravityUsageView,
): AntigravityRangeReader {
  return (acceptsDay, singleDay, section, sessionExport) => {
    if (sessionExport === 'all') {
      // Rebuild uncapped all-time session rows on demand instead of duplicating
      // session arrays in steady-state memory.
      const files = Object.values(snapshot.index.files);
      const allSessions = view.sessions.length === files.length
        ? view.sessions
        : files
            .map((file) => buildAntigravitySessionView(
              file,
              snapshot.projectLabels?.get(file.fileKey),
              [...new Set(extractFileZoneSlots(file, view.timeZone).map(({ day }) => day))],
            ))
            .sort(compareAntigravitySessions);
      return {
        scope: view.allTime,
        daily: view.dailyForHeatmap,
        hourly: [],
        projects: [],
        sessions: allSessions,
        partial: view.allTime.partial,
      };
    }
    let partial = !view.coverage.complete;
    const days = new Map<string, DayAccumulator>();
    const totals = emptyAntigravityTotals();
    const models: Record<string, ProviderTokenCounts> = Object.create(null);
    const counts = { sessions: 0, rootSessions: 0, subagentSessions: 0 };
    const sessions: AntigravitySessionView[] = [];
    const groups = new Map<string, ProjectAccumulator>();
    for (const file of Object.values(snapshot.index.files)) {
      const slots = extractFileZoneSlots(file, view.timeZone, (firstDay, lastDay) => {
        if (acceptsDay(firstDay) || acceptsDay(lastDay)) partial = true;
      }).filter(({ day }) => acceptsDay(day));
      if (!slots.length) continue;
      counts.sessions++;
      if (file.role === 'root') counts.rootSessions++;
      if (file.role === 'subagent') counts.subagentSessions++;
      const sessionTotals = emptyAntigravityTotals();
      const sessionModels: Record<string, ProviderTokenCounts> = Object.create(null);
      for (const { day, hour, bucket } of slots) {
        const acc = getOrCreateDay(days, day);
        addTotals(totals, bucket.tokens, bucket.turns, bucket.checkpoints);
        mergeModelsInto(models, bucket.models);
        addTotals(acc.totals, bucket.tokens, bucket.turns, bucket.checkpoints);
        mergeModelsInto(acc.models, bucket.models);
        if (day === singleDay && hour !== null) {
          const hourly = acc.hours.get(hour) ?? { totals: emptyAntigravityTotals(), models: Object.create(null) };
          addTotals(hourly.totals, bucket.tokens, bucket.turns, bucket.checkpoints);
          mergeModelsInto(hourly.models, bucket.models);
          acc.hours.set(hour, hourly);
        }
        if (section === 'sessions') {
          addTotals(sessionTotals, bucket.tokens, bucket.turns, bucket.checkpoints);
          mergeModelsInto(sessionModels, bucket.models);
        }
      }
      if (section === 'workspaces') addProjectSession(groups, snapshot.projectLabels?.get(file.fileKey), slots);
      if (section === 'sessions') {
        sessions.push(
          buildAntigravitySessionView(
            file,
            snapshot.projectLabels?.get(file.fileKey),
            [...new Set(slots.map(({ day }) => day))],
            { totals: sessionTotals, models: sessionModels },
          ),
        );
      }
    }
    const apiEquivalent = summarizeEquivalentMap(models);
    const daily = [...days].sort(([a], [b]) => b.localeCompare(a)).map(([day, acc]) => ({
      day, totals: acc.totals, models: acc.models, apiEquivalent: summarizeEquivalentMap(acc.models),
    }));
    const scope: AntigravityScopeView = {
      ...counts, totals, models: buildModelRows(models), apiEquivalent, cacheHitRate: cacheHitRate(totals), partial,
    };
    sessions.sort(compareAntigravitySessions);
    return {
      scope, daily, hourly: singleDay ? buildHourlyRows(days.get(singleDay)?.hours ?? new Map()) : [],
      projects: projectRows(groups),
      sessions: sessionExport === 'range' ? sessions : sessions.slice(0, MAX_ANTIGRAVITY_RECENT_SESSIONS),
      partial,
    };
  };
}

/**
 * In-memory host drill-down for All-Time `Month -> Day` (zero disk re-reads).
 */
export function buildAntigravityMonthDailyView(
  snapshot: AntigravityProviderSnapshot,
  month: string,
  timeZoneInput = '',
): {
  month: string;
  days: AntigravityDailyUsageView[];
  hourlyByDay: Record<string, AntigravityHourlyUsageView[]>;
} {
  if (!/^\d{4}-\d{2}$/.test(month)) {
    return { month, days: [], hourlyByDay: Object.create(null) };
  }
  const timeZone = resolveTimeZone(timeZoneInput);
  const dayMap = new Map<string, DayAccumulator>();

  for (const file of Object.values(snapshot.index.files)) {
    const slots = extractFileZoneSlots(file, timeZone);
    for (const slot of slots) {
      if (slot.month !== month) continue;
      const dayAcc = getOrCreateDay(dayMap, slot.day);
      addTotals(dayAcc.totals, slot.bucket.tokens, slot.bucket.turns, slot.bucket.checkpoints);
      mergeModelsInto(dayAcc.models, slot.bucket.models);
      if (slot.hour !== null) {
        let hourAcc = dayAcc.hours.get(slot.hour);
        if (!hourAcc) {
          hourAcc = { totals: emptyAntigravityTotals(), models: Object.create(null) };
          dayAcc.hours.set(slot.hour, hourAcc);
        }
        addTotals(hourAcc.totals, slot.bucket.tokens, slot.bucket.turns, slot.bucket.checkpoints);
        mergeModelsInto(hourAcc.models, slot.bucket.models);
      }
    }
  }

  const days: AntigravityDailyUsageView[] = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, acc]) => ({
      day,
      totals: acc.totals,
      apiEquivalent: summarizeEquivalentMap(acc.models),
      models: acc.models,
    }));

  const hourlyByDay: Record<string, AntigravityHourlyUsageView[]> = Object.create(null);
  for (const [day, acc] of dayMap.entries()) {
    if (acc.hours.size > 0) {
      hourlyByDay[day] = buildHourlyRows(acc.hours);
    }
  }

  return { month, days, hourlyByDay };
}
