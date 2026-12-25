import { sumClaudeUsageData } from './claudeIncrementalIndex';
import { ClaudeDataLoader } from './dataLoader';
import { dayKeyInZone, hourKeyInZone, resolveTimeZone, rollingDayKeysFromDayKey } from './dateKeys';
import { dayKeyInRange, resolveGlobalTimeRange, sliceDailyPoints, type GlobalTimeRange, type CivilDayRange } from './globalTimeRange';
import type { CodexDailyUsageView, CodexUsageRange, CodexUsageScopeView, CodexUsageView } from './providers/codex/codexUsage';
import {
  emptyAntigravityTotals,
  type AntigravityUsageRange,
  type AntigravityUsageView,
} from './providers/antigravity/antigravityUsage';
import { equivalentCostBreakdownFromProviderTokens, summarizeEquivalentCostBreakdowns, type EquivalentCostBreakdown } from './weeklyValue';
import type { BranchUsage, ClaudeUsageRecord, ProjectGroup, SessionUsage, UsageData, WorkflowUsage } from './types';

export { dayKeyInRange, normalizeGlobalTimeRange, resolveGlobalTimeRange, sliceDailyPoints } from './globalTimeRange';
export type { CivilDayRange, GlobalTimeRange } from './globalTimeRange';

export type RangeSection = 'overview' | 'sessions' | 'workspaces' | 'insights';

export interface ClaudeDailyPoint {
  date: string;
  data: UsageData;
}

interface ClaudeHourlyPoint {
  hour: string;
  data: UsageData;
}

export interface ClaudeRangeSource {
  daily: readonly ClaudeDailyPoint[];
  /** Civil zone of the daily/hourly source, when supplied by the producer. */
  timeZone?: string;
  allTime?: UsageData | null;
  records?: readonly ClaudeUsageRecord[];
  hours?: Readonly<Record<string, readonly ClaudeHourlyPoint[]>>;
  sessions?: readonly SessionUsage[];
  projects?: readonly ProjectGroup[];
  branches?: readonly BranchUsage[];
  workflows?: readonly WorkflowUsage[];
  groupingMode?: 'git' | 'flat' | 'folder';
}

function selectClaudeRecords(
  records: readonly ClaudeUsageRecord[],
  bounds: CivilDayRange,
  timeZone: string,
): ClaudeUsageRecord[] {
  return records.filter((record) => dayKeyInRange(dayKeyInZone(new Date(record.timestamp), timeZone), bounds));
}

function groupClaudeRecords(
  records: readonly ClaudeUsageRecord[],
  keyOf: (date: Date) => string,
): Map<string, ClaudeUsageRecord[]> {
  const groups = new Map<string, ClaudeUsageRecord[]>();
  for (const record of records) {
    const key = keyOf(new Date(record.timestamp));
    const previous = groups.get(key);
    if (previous) previous.push(record);
    else groups.set(key, [record]);
  }
  return groups;
}

export function projectClaudeRange(
  source: ClaudeRangeSource, bounds: CivilDayRange, timeZone: string, section: RangeSection = 'overview',
  purpose: 'dashboard' | 'export' = 'dashboard',
) {
  const all = bounds.startDayKey === null && !source.daily.some(({ date }) => date > bounds.endDayKey);
  const hasCivilRows = !source.timeZone || resolveTimeZone(source.timeZone) === resolveTimeZone(timeZone);
  const sourceRecords = source.records ?? [];
  // Materialized all-time detail rows are capped for rendering. Only explicit
  // exports rebuild those groups from the accepted, in-memory record set.
  const exportDetails = purpose === 'export' && (section === 'sessions' || section === 'workspaces') && sourceRecords.length > 0;
  const needsRecords = exportDetails || !hasCivilRows || source.daily.length === 0 || section === 'insights' || (!all && section !== 'overview');
  const records = needsRecords && sourceRecords.length > 0
    ? selectClaudeRecords(sourceRecords, bounds, timeZone) : [];
  const daily: ClaudeDailyPoint[] =
    hasCivilRows && source.daily.length > 0 ? sliceDailyPoints(source.daily, bounds, ({ date }) => date)
      : [...groupClaudeRecords(records, (date) => dayKeyInZone(date, timeZone))].map(([date, entries]) =>
          ({ date, data: ClaudeDataLoader.calculateUsageData(entries) }))
        .sort((a, b) => b.date.localeCompare(a.date));
  const dayRows = hasCivilRows ? source.hours?.[bounds.endDayKey] : undefined;
  const hourly: readonly ClaudeHourlyPoint[] = bounds.startDayKey !== bounds.endDayKey ? []
    : dayRows ?? [...groupClaudeRecords(records, (date) => hourKeyInZone(date, timeZone))]
      .sort(([a], [b]) => a.localeCompare(b)).map(([hour, entries]) =>
        ({ hour: hour + ':00', data: ClaudeDataLoader.calculateUsageData(entries) }));
  const timestampIncluded = (date: Date): boolean => dayKeyInRange(dayKeyInZone(date, timeZone), bounds);
  const fullSessions = source.sessions ?? [];
  let sessions: readonly SessionUsage[] = [];
  if (section === 'sessions') {
    if (exportDetails) sessions = ClaudeDataLoader.getSessionBreakdown(records, Number.POSITIVE_INFINITY, timeZone, true);
    else if (all) sessions = fullSessions;
    else {
      const completeRows = new Map(fullSessions
        .filter((session) => timestampIncluded(session.startTime) && timestampIncluded(session.endTime))
        .map((session) => [session.sessionId, session] as const));
      sessions = sourceRecords.length ? ClaudeDataLoader.getSessionBreakdown(records, undefined, timeZone).map((session) =>
        completeRows.get(session.sessionId) ?? session)
        : [...completeRows.values()];
    }
  }
  const projects = section !== 'workspaces' ? [] : all && !exportDetails ? source.projects ?? []
    : sourceRecords.length ? ClaudeDataLoader.getProjectBreakdown(
        records, exportDetails ? Number.POSITIVE_INFINITY : 60, source.groupingMode, source.projects ?? [],
      ) : (source.projects ?? []).filter((project) => dayKeyInRange(dayKeyInZone(project.lastSeen, timeZone), bounds));
  const branches = section !== 'workspaces' || exportDetails ? [] : all ? source.branches ?? []
    : sourceRecords.length ? ClaudeDataLoader.getBranchBreakdown(records, 60, true)
      : (source.branches ?? []).filter((branch) => dayKeyInRange(dayKeyInZone(branch.lastSeen, timeZone), bounds));
  const workflows = section !== 'workspaces' || exportDetails ? [] : all ? source.workflows ?? []
    : sourceRecords.length ? ClaudeDataLoader.getWorkflowBreakdown(records)
      : (source.workflows ?? []).filter((workflow) => dayKeyInRange(dayKeyInZone(workflow.endTime, timeZone), bounds));

  return {
    data: all && source.allTime ? source.allTime : sumClaudeUsageData(daily.map(({ data }) => data)),
    daily,
    hourly,
    records,
    sessions,
    projects,
    branches,
    workflows,
  };
}

function rollingStart(asOfDay: string, days: number): string | undefined {
  return rollingDayKeysFromDayKey(asOfDay, days)[0];
}

function codexRangeFallback(
  view: CodexUsageView, bounds: CivilDayRange, daily: CodexDailyUsageView[],
): CodexUsageScopeView {
  const total = { cachedInput: 0, fresh: 0, input: 0, output: 0, processed: 0, reasoning: 0 };
  for (const row of daily) {
    total.cachedInput += row.total.cachedInput;
    total.fresh += row.total.fresh;
    total.input += row.total.input;
    total.output += row.total.output;
    total.processed += row.total.processed;
    total.reasoning += row.total.reasoning;
  }
  const sessionKeys = new Set(view.recentThreads.filter(({ dayMembership }) =>
    dayMembership.some((day) => dayKeyInRange(day, bounds))).map(({ sessionKey }) => sessionKey));
  return {
    total, threads: sessionKeys.size, cacheShare: total.input ? total.cachedInput / total.input : 0,
    models: [], efforts: [], rootTasks: 0, childThreads: 0, childProcessedShare: 0, childFreshShare: 0,
    approvalReviewerThreads: 0, approvalReviewerFreshShare: 0, durationMs: 0,
    structural: { patchCalls: 0, toolCalls: 0, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 0 },
    indexedSubtotal: true,
  };
}

export function projectCodexRange(
  view: CodexUsageView, bounds: CivilDayRange, section: RangeSection = 'overview',
  purpose: 'dashboard' | 'export' = 'dashboard',
): CodexUsageRange {
  const allRows = view.allTimeDaily ?? view.daily;
  const scopedToSingleDay = bounds.startDayKey === bounds.endDayKey ? bounds.endDayKey : null;
  const asOfDay = view.periodCoverage.asOfDay;
  const allTime = bounds.startDayKey === null && !allRows.some(({ day }) => day > bounds.endDayKey);
  const exactPeriod = view.periodCoverage.allTime.complete && !view.allTime.indexedSubtotal;
  let materialized: CodexUsageScopeView | undefined;
  if (allTime) materialized = view.allTime;
  else if (bounds.endDayKey === asOfDay && exactPeriod) {
    if (scopedToSingleDay) materialized = view.today;
    else if (bounds.startDayKey === rollingStart(asOfDay, 7)) materialized = view.last7Days;
    else if (bounds.startDayKey === rollingStart(asOfDay, 30)) materialized = view.last30Days;
  }

  const sessionExport = purpose === 'export' && section === 'sessions' ? (allTime ? 'all' : 'range') : undefined;
  if ((sessionExport || !materialized || (!allTime && (section === 'sessions' || section === 'workspaces'))) && view.readUsageRange) {
    return view.readUsageRange((day) => dayKeyInRange(day, bounds), scopedToSingleDay, section, sessionExport);
  }
  const daily = sliceDailyPoints(allRows, bounds, ({ day }) => day);
  const scope = materialized ?? codexRangeFallback(view, bounds, daily);
  return {
    scope, daily,
    hourly: scopedToSingleDay ? scopedToSingleDay === asOfDay ? view.todayHourly
      : view.last30DaysHourlyByDay[scopedToSingleDay] ?? [] : [],
    projects: section === 'workspaces' ? allTime ? view.projects : view.projects.filter(({ recentThreads }) =>
      recentThreads.some(({ dayMembership }) => dayMembership.some((day) => dayKeyInRange(day, bounds)))) : [],
    sessions: section === 'sessions' ? allTime ? view.recentThreads : view.recentThreads.filter(({ dayMembership }) =>
      dayMembership.some((day) => dayKeyInRange(day, bounds))) : [],
    partial: Boolean(scope.indexedSubtotal) || (!allTime && !view.readUsageRange),
  };
}

export function projectAntigravityRange(
  view: AntigravityUsageView, bounds: CivilDayRange, section: RangeSection = 'overview',
  purpose: 'dashboard' | 'export' = 'dashboard',
): AntigravityUsageRange {
  const allTime = bounds.startDayKey === null && !view.dailyForHeatmap.some(({ day }) => day > bounds.endDayKey);
  const singleDay = bounds.startDayKey === bounds.endDayKey ? bounds.endDayKey : null;
  const sessionExport = purpose === 'export' && section === 'sessions' ? (allTime ? 'all' : 'range') : undefined;
  if ((sessionExport || !allTime) && view.readUsageRange) {
    return view.readUsageRange((day) => dayKeyInRange(day, bounds), singleDay, section, sessionExport);
  }

  const daily = sliceDailyPoints(view.dailyForHeatmap, bounds, ({ day }) => day);
  const sessions = allTime ? view.sessions : view.sessions.filter(({ lastTimestamp }) =>
    dayKeyInRange(dayKeyInZone(new Date(lastTimestamp), view.timeZone), bounds));
  const totals = emptyAntigravityTotals();
  if (!allTime) {
    for (const row of daily) {
      totals.input += row.totals.input;
      totals.cachedInput += row.totals.cachedInput;
      totals.output += row.totals.output;
      totals.processed += row.totals.processed;
      totals.fresh += row.totals.fresh;
      totals.turns += row.totals.turns;
      totals.checkpoints += row.totals.checkpoints;
    }
  }
  const scope = allTime ? view.allTime : {
    totals,
    models: [],
    sessions: sessions.length,
    rootSessions: sessions.filter(({ role }) => role === 'root').length,
    subagentSessions: sessions.filter(({ role }) => role === 'subagent').length,
    apiEquivalent: summarizeEquivalentCostBreakdowns(daily.map(({ apiEquivalent }) => apiEquivalent), totals.processed),
    cacheHitRate: totals.input ? totals.cachedInput / totals.input : 0,
    partial: true,
  };
  return {
    scope, daily,
    hourly: singleDay ? singleDay === view.snapshotDay ? view.today.hourly
      : view.last30Days.hourlyByDay[singleDay] ?? [] : [],
    // A detached daily summary has no per-file buckets for a narrower project split.
    projects: section === 'workspaces' && allTime ? view.projects : [],
    sessions: section === 'sessions' ? sessions : [],
    partial: scope.partial,
  };
}

export interface ComparisonProjection {
  provider: 'claude' | 'codex' | 'antigravity';
  activeDays: number;
  sessions: number | undefined;
  freshTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens?: number;
  cacheDenominatorTokens: number;
  cacheHitRate?: number;
  estimatedUsd?: number;
  partial: boolean;
  daily: { day: string; freshTokens: number; estimatedUsd?: number }[];
  models: { name: string; freshTokens: number; estimatedUsd?: number }[];
}

export interface ComparisonSources {
  claude?: ClaudeRangeSource;
  codex?: CodexUsageView | null;
  antigravity?: AntigravityUsageView | null;
}

function priced(cost: EquivalentCostBreakdown): number | undefined {
  return cost.pricedTokens > 0 ? cost.equivalentUsd : undefined;
}

function claudeSessionCount(source: ClaudeRangeSource, bounds: CivilDayRange, timeZone: string): number | undefined {
  if (!source.records?.length) {
    return bounds.startDayKey === null ? source.sessions?.length : undefined;
  }
  const ids = new Set<string>();
  for (const record of source.records) {
    const id = record._sessionId;
    if (!id || ids.has(id)) continue;
    const usage = record.message.usage;
    if (!usage || !record.message.model || record.message.model === '<synthetic>' ||
        record.isApiErrorMessage || usage.input_tokens + usage.output_tokens +
          (usage.cache_read_input_tokens ?? 0) + (usage.cache_creation_input_tokens ?? 0) <= 0) continue;
    const day = dayKeyInZone(new Date(record.timestamp), timeZone);
    if (dayKeyInRange(day, bounds)) ids.add(id);
  }
  return ids.size;
}

export function projectComparison(
  range: GlobalTimeRange, timeZone: string, sources: ComparisonSources, now = Date.now(),
): ComparisonProjection[] {
  const zone = resolveTimeZone(timeZone);
  const bounds = resolveGlobalTimeRange(range, zone, now);
  const comparison: ComparisonProjection[] = [];

  if (sources.claude) {
    const source = sources.claude;
    const { data, daily } = projectClaudeRange(source, bounds, zone);
    const available = !source.timeZone || resolveTimeZone(source.timeZone) === zone || Boolean(source.records?.length);
    const active = daily.filter(({ data: row }) =>
      row.totalInputTokens + row.totalOutputTokens + row.totalCacheCreationTokens + row.totalCacheReadTokens > 0);
    const cacheDenominatorTokens =
      data.totalInputTokens + data.totalCacheCreationTokens + data.totalCacheReadTokens;
    comparison.push({
      provider: 'claude',
      activeDays: active.length,
      sessions: claudeSessionCount(source, bounds, zone),
      freshTokens: data.totalInputTokens + data.totalOutputTokens,
      cacheReadTokens: data.totalCacheReadTokens,
      cacheWriteTokens: data.totalCacheCreationTokens,
      cacheDenominatorTokens,
      cacheHitRate: cacheDenominatorTokens > 0 ? data.totalCacheReadTokens / cacheDenominatorTokens : undefined,
      estimatedUsd: available ? data.totalCost : undefined,
      partial: !available,
      daily: active.map(({ date, data: row }) => ({
        day: date, freshTokens: row.totalInputTokens + row.totalOutputTokens, estimatedUsd: row.totalCost,
      })),
      models: Object.entries(data.modelBreakdown).map(([name, model]) => ({
        name, freshTokens: model.inputTokens + model.outputTokens, estimatedUsd: model.cost,
      })),
    });
  }

  if (sources.codex) {
    const view = sources.codex;
    const matchingZone = resolveTimeZone(view.periodCoverage.timeZone) === zone;
    const usableBounds = matchingZone ? bounds : { startDayKey: null, endDayKey: '' };
    const { scope, daily, partial } = projectCodexRange(view, usableBounds);
    const active = daily.filter(({ total }) => total.processed > 0);
    const models = scope.models.map(({ key, totals }) => ({
      name: key,
      freshTokens: totals.fresh,
      cost: equivalentCostBreakdownFromProviderTokens(key, {
        inputTotal: totals.input, cachedInput: totals.cachedInput, outputTotal: totals.output,
        reasoningOutput: totals.reasoning,
      }),
    }));
    const cost = summarizeEquivalentCostBreakdowns(models.map(({ cost }) => cost), scope.total.processed);
    const cacheDenominatorTokens = scope.total.input;
    comparison.push({
      provider: 'codex',
      activeDays: active.length,
      sessions: matchingZone && (view.readUsageRange || bounds.startDayKey === null) ? scope.threads : undefined,
      freshTokens: scope.total.fresh,
      cacheReadTokens: scope.total.cachedInput,
      cacheDenominatorTokens,
      cacheHitRate:
        scope.cacheInputComplete !== false && cacheDenominatorTokens > 0
          ? Math.min(1, scope.total.cachedInput / cacheDenominatorTokens) : undefined,
      estimatedUsd: priced(cost) ?? (!partial && matchingZone && scope.total.processed === 0 ? 0 : undefined),
      partial: partial || !matchingZone,
      daily: active.map(({ day, total, apiEquivalent }) => ({
        day, freshTokens: total.fresh, estimatedUsd: priced(apiEquivalent),
      })),
      models: models.map(({ name, freshTokens, cost }) => ({ name, freshTokens, estimatedUsd: priced(cost) })),
    });
  }

  if (sources.antigravity) {
    const view = sources.antigravity;
    const matchingZone = resolveTimeZone(view.timeZone) === zone;
    const usableBounds = matchingZone ? bounds : { startDayKey: null, endDayKey: '' };
    const { scope, daily, partial } = projectAntigravityRange(view, usableBounds);
    const active = daily.filter(({ totals }) => totals.processed > 0);
    const cacheDenominatorTokens = scope.totals.input;
    comparison.push({
      provider: 'antigravity',
      activeDays: active.length,
      sessions: matchingZone && (view.readUsageRange || bounds.startDayKey === null) ? scope.sessions : undefined,
      freshTokens: scope.totals.fresh,
      cacheReadTokens: scope.totals.cachedInput,
      cacheDenominatorTokens,
      cacheHitRate:
        cacheDenominatorTokens > 0 ? Math.min(1, scope.totals.cachedInput / cacheDenominatorTokens) : undefined,
      estimatedUsd: priced(scope.apiEquivalent) ?? (!partial && matchingZone && scope.totals.processed === 0 ? 0 : undefined),
      partial: partial || !matchingZone,
      daily: active.map(({ day, totals, apiEquivalent }) => ({
        day, freshTokens: totals.fresh, estimatedUsd: priced(apiEquivalent),
      })),
      models: scope.models.map(({ model, totals, apiEquivalent }) => ({
        name: model, freshTokens: totals.fresh, estimatedUsd: priced(apiEquivalent),
      })),
    });
  }

  return comparison;
}
