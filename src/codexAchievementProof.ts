import type { CodexFileAggregate } from './providers/codex/codexIndex';
import type { CodexDailySlice, CodexStructuralSummary } from './providers/codex/codexPeriodIndex';
import type { ProviderTokenCounts } from './providers/providerTypes';

const count = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
const object = (value: unknown): value is Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value);
const fields = ['inputTotal', 'cachedInput', 'cacheWriteInput', 'outputTotal', 'reasoningOutput', 'sourceTotal'] as const;

/** Counter subsets never become additional processed Tokens. */
export function validAchievementTokenVector(value: unknown): value is ProviderTokenCounts {
  return object(value) && count(value.inputTotal) && count(value.outputTotal) &&
    count(value.inputTotal + value.outputTotal) &&
    fields.every(field => value[field] === undefined || count(value[field])) &&
    (value.cachedInput === undefined || (value.cachedInput as number) <= value.inputTotal) &&
    (value.reasoningOutput === undefined || (value.reasoningOutput as number) <= value.outputTotal);
}

export function validAchievementBuckets(value: unknown, total: ProviderTokenCounts): boolean {
  if (!object(value) || !validAchievementTokenVector(total)) return false;
  const sums: Partial<Record<typeof fields[number], number>> = {};
  for (const row of Object.values(value)) {
    if (!validAchievementTokenVector(row)) return false;
    for (const field of fields) {
      const next = (sums[field] ?? 0) + (row[field] ?? 0);
      if (!count(next) || (total[field] !== undefined && next > total[field]!)) return false;
      sums[field] = next;
    }
  }
  return true;
}

function safeAdd(left: number, right: number): number | undefined {
  const sum = left + right;
  return Number.isSafeInteger(sum) && sum >= 0 ? sum : undefined;
}

function mergeTokenVectors(vectors: readonly ProviderTokenCounts[]): ProviderTokenCounts | undefined {
  const merged: ProviderTokenCounts = { inputTotal: 0, outputTotal: 0 };
  let hasCached = false;
  let hasCacheWrite = false;
  let hasReasoning = false;
  let hasSourceTotal = false;
  for (const vector of vectors) {
    if (!validAchievementTokenVector(vector)) return undefined;
    const input = safeAdd(merged.inputTotal, vector.inputTotal);
    const output = safeAdd(merged.outputTotal, vector.outputTotal);
    if (input === undefined || output === undefined || !count(input + output)) return undefined;
    merged.inputTotal = input;
    merged.outputTotal = output;
    if (vector.cachedInput !== undefined) hasCached = true;
    if (vector.cacheWriteInput !== undefined) hasCacheWrite = true;
    if (vector.reasoningOutput !== undefined) hasReasoning = true;
    if (vector.sourceTotal !== undefined) hasSourceTotal = true;
    if (hasCached) {
      const val = safeAdd(merged.cachedInput ?? 0, vector.cachedInput ?? 0);
      if (val === undefined) return undefined;
      merged.cachedInput = val;
    }
    if (hasCacheWrite) {
      const val = safeAdd(merged.cacheWriteInput ?? 0, vector.cacheWriteInput ?? 0);
      if (val === undefined) return undefined;
      merged.cacheWriteInput = val;
    }
    if (hasReasoning) {
      const val = safeAdd(merged.reasoningOutput ?? 0, vector.reasoningOutput ?? 0);
      if (val === undefined) return undefined;
      merged.reasoningOutput = val;
    }
    if (hasSourceTotal) {
      const val = safeAdd(merged.sourceTotal ?? 0, vector.sourceTotal ?? 0);
      if (val === undefined) return undefined;
      merged.sourceTotal = val;
    }
  }
  return validAchievementTokenVector(merged) ? merged : undefined;
}

function mergeTokenBucketMaps(
  maps: readonly Record<string, ProviderTokenCounts>[],
): Record<string, ProviderTokenCounts> | undefined {
  const grouped = new Map<string, ProviderTokenCounts[]>();
  for (const map of maps) {
    if (!object(map)) return undefined;
    for (const [key, value] of Object.entries(map)) {
      const list = grouped.get(key) ?? [];
      list.push(value);
      grouped.set(key, list);
    }
  }
  const merged: Record<string, ProviderTokenCounts> = Object.create(null);
  for (const [key, vectors] of grouped) {
    const sum = mergeTokenVectors(vectors);
    if (!sum) return undefined;
    Object.defineProperty(merged, key, {
      value: sum, enumerable: true, configurable: true, writable: true,
    });
  }
  return merged;
}

function mergeStructural(list: readonly CodexStructuralSummary[]): CodexStructuralSummary | undefined {
  const sum = (pick: (s: CodexStructuralSummary) => number): number | undefined => {
    let total = 0;
    for (const item of list) {
      const next = safeAdd(total, count(pick(item)) ? pick(item) : 0);
      if (next === undefined) return undefined;
      total = next;
    }
    return total;
  };
  const patchCalls = sum(s => s.patchCalls);
  const toolCalls = sum(s => s.toolCalls);
  const postPatchToolCalls = sum(s => s.postPatchToolCalls);
  const compactCount = sum(s => s.compactCount);
  const taskCompleteCount = sum(s => s.taskCompleteCount);
  if (
    patchCalls === undefined || toolCalls === undefined ||
    postPatchToolCalls === undefined || compactCount === undefined ||
    taskCompleteCount === undefined
  ) return undefined;
  return { patchCalls, toolCalls, postPatchToolCalls, compactCount, taskCompleteCount };
}

function mergePaginatedSegments(
  sessionKey: string,
  segments: readonly CodexFileAggregate[],
): CodexFileAggregate | undefined {
  if (segments.length < 2) return undefined;
  const allHavePageKey = segments.every((file) => {
    const p = object(file) && object(file.session) ? file.session.pagination : undefined;
    return p?.mode === 'paginated' && typeof p.pageKey === 'string' && p.pageKey.length > 0;
  });
  let ordered: CodexFileAggregate[];
  if (allHavePageKey) {
    const role = segments[0].session.role;
    const parent = segments[0].session.parentSessionKey;
    const seenPages = new Set<string>();
    const keyed: Array<{
      file: CodexFileAggregate;
      startedAt: number;
      ord: number;
      pageKey: string;
    }> = [];
    for (const file of segments) {
      if (!object(file) || !object(file.session)) return undefined;
      if (file.session.role !== role || file.session.parentSessionKey !== parent) {
        return undefined;
      }
      const p = file.session.pagination!;
      const pageKey = p.pageKey!;
      if (seenPages.has(pageKey)) return undefined;
      seenPages.add(pageKey);
      const hasAnyBase =
        p.baseThreadKey !== undefined ||
        p.endOrdinalExclusive !== undefined ||
        p.endByteOffset !== undefined;
      if (hasAnyBase) {
        if (
          !p.baseThreadKey ||
          p.baseThreadKey === pageKey ||
          !count(p.endOrdinalExclusive) || p.endOrdinalExclusive <= 0 ||
          !count(p.endByteOffset) || p.endByteOffset <= 0
        ) {
          return undefined;
        }
      }
      if (!validAchievementTokenVector(file.total) || !validAchievementBuckets(file.byModel, file.total)) {
        return undefined;
      }
      const startedAt = typeof file.session.startedAt === 'number' && Number.isFinite(file.session.startedAt)
        ? file.session.startedAt
        : 0;
      keyed.push({
        file,
        startedAt,
        ord: p.endOrdinalExclusive ?? 0,
        pageKey,
      });
    }
    keyed.sort((a, b) =>
      a.startedAt - b.startedAt ||
      a.ord - b.ord ||
      (a.pageKey < b.pageKey ? -1 : a.pageKey > b.pageKey ? 1 : 0),
    );
    ordered = keyed.map(entry => entry.file);
  } else {
    const keyed: Array<{
      file: CodexFileAggregate;
      ord: number;
      off: number;
      paginated: boolean;
    }> = [];
    for (const file of segments) {
      if (!object(file) || !object(file.session)) return undefined;
      const p = file.session.pagination;
      if (!p) {
        keyed.push({ file, ord: 0, off: 0, paginated: false });
      } else {
        if (
          p.mode !== 'paginated' ||
          p.baseThreadKey !== sessionKey ||
          !count(p.endOrdinalExclusive) || p.endOrdinalExclusive <= 0 ||
          !count(p.endByteOffset) || p.endByteOffset <= 0
        ) {
          return undefined;
        }
        keyed.push({ file, ord: p.endOrdinalExclusive, off: p.endByteOffset, paginated: true });
      }
    }
    keyed.sort((a, b) => a.ord - b.ord || a.off - b.off);
    if (!keyed.some(entry => entry.paginated)) return undefined;
    const role = keyed[0].file.session.role;
    const parent = keyed[0].file.session.parentSessionKey;
    for (let i = 0; i < keyed.length; i++) {
      if (keyed[i].file.session.role !== role || keyed[i].file.session.parentSessionKey !== parent) {
        return undefined;
      }
      if (i > 0 && (keyed[i].ord <= keyed[i - 1].ord || keyed[i].off <= keyed[i - 1].off)) {
        return undefined;
      }
      const f = keyed[i].file;
      if (!validAchievementTokenVector(f.total) || !validAchievementBuckets(f.byModel, f.total)) {
        return undefined;
      }
    }
    ordered = keyed.map(entry => entry.file);
  }
  const total = mergeTokenVectors(ordered.map(f => f.total));
  const byModel = mergeTokenBucketMaps(ordered.map(f => f.byModel));
  const byEffort = mergeTokenBucketMaps(ordered.map(f => f.byEffort ?? {}));
  const byDay = mergeTokenBucketMaps(ordered.map(f => f.byDay ?? {}));
  const structural = mergeStructural(ordered.map(f => f.structural));
  if (!total || !byModel || !byEffort || !byDay || !structural || !validAchievementBuckets(byModel, total)) {
    return undefined;
  }

  const starts = ordered.map(f => f.session.startedAt).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const ends = ordered.map(f => f.session.endedAt).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
  const firstSession = ordered[0].session;

  let period: CodexFileAggregate['period'];
  let achievementPeriodWitness: CodexFileAggregate['achievementPeriodWitness'];
  if (ordered.every(f => f.period !== undefined)) {
    const periods = ordered.map(f => f.period!);
    const tz = periods[0].timeZone;
    const lv = periods[0].lineageVersion;
    if (periods.every(p => p.timeZone === tz && p.lineageVersion === lv && count(p.indexedThrough) && count(p.lineagePrefixEvents) && object(p.days))) {
      let indexedThrough = 0;
      let lineagePrefixEvents = 0;
      let periodOk = true;
      const dayGroups = new Map<string, CodexDailySlice[]>();
      for (const p of periods) {
        const prefix = p.lineagePrefixEvents;
        if (!count(prefix)) { periodOk = false; break; }
        const nextIndexed = safeAdd(indexedThrough, p.indexedThrough);
        const nextPrefix = safeAdd(lineagePrefixEvents, prefix);
        if (nextIndexed === undefined || nextPrefix === undefined) { periodOk = false; break; }
        indexedThrough = nextIndexed;
        lineagePrefixEvents = nextPrefix;
        for (const [day, slice] of Object.entries(p.days)) {
          const arr = dayGroups.get(day) ?? [];
          arr.push(slice);
          dayGroups.set(day, arr);
        }
      }
      if (periodOk) {
        const mergedDays: Record<string, CodexDailySlice> = Object.create(null);
        for (const [day, slices] of dayGroups) {
          const dayTotal = mergeTokenVectors(slices.map(s => s.total));
          const dayModels = mergeTokenBucketMaps(slices.map(s => s.byModel));
          const dayEfforts = mergeTokenBucketMaps(slices.map(s => s.byEffort));
          const dayStructural = mergeStructural(slices.map(s => s.structural));
          if (!dayTotal || !dayModels || !dayEfforts || !dayStructural) {
            periodOk = false;
            break;
          }
          const firstObs = slices.map(s => s.firstObservedAt).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
          const lastObs = slices.map(s => s.lastObservedAt).filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
          Object.defineProperty(mergedDays, day, {
            value: {
              total: dayTotal,
              byModel: dayModels,
              byEffort: dayEfforts,
              structural: dayStructural,
              ...(firstObs.length ? { firstObservedAt: Math.min(...firstObs) } : {}),
              ...(lastObs.length ? { lastObservedAt: Math.max(...lastObs) } : {}),
            },
            enumerable: true, configurable: true, writable: true,
          });
        }
        if (periodOk) {
          period = { timeZone: tz, indexedThrough, lineageVersion: lv, lineagePrefixEvents, days: mergedDays };
          if (ordered.every(f => {
            const w = f.achievementPeriodWitness;
            return !!w && w.timeZone === tz && count(w.size) && count(w.offset) &&
              w.size === w.offset && w.offset === f.period!.indexedThrough &&
              count(w.expectedPrefixEvents) && w.expectedPrefixEvents === f.period!.lineagePrefixEvents;
          })) {
            let size = 0;
            let offset = 0;
            let expectedPrefixEvents = 0;
            let witnessOk = true;
            for (const f of ordered) {
              const w = f.achievementPeriodWitness!;
              const ns = safeAdd(size, w.size);
              const no = safeAdd(offset, w.offset);
              const np = safeAdd(expectedPrefixEvents, w.expectedPrefixEvents);
              if (ns === undefined || no === undefined || np === undefined) { witnessOk = false; break; }
              size = ns; offset = no; expectedPrefixEvents = np;
            }
            if (witnessOk) {
              achievementPeriodWitness = { size, offset, expectedPrefixEvents, timeZone: tz };
            }
          }
        }
      }
    }
  }

  return {
    cacheInputComplete: ordered.every(f => f.cacheInputComplete !== false),
    total,
    byDay,
    byModel,
    byEffort,
    session: {
      sessionKey,
      ...(firstSession.parentSessionKey !== undefined ? { parentSessionKey: firstSession.parentSessionKey } : {}),
      ...(firstSession.projectKey ? { projectKey: firstSession.projectKey } : {}),
      ...(firstSession.projectName ? { projectName: firstSession.projectName } : {}),
      ...(firstSession.projectDirectoryName ? { projectDirectoryName: firstSession.projectDirectoryName } : {}),
      ...(firstSession.agentNickname ? { agentNickname: firstSession.agentNickname } : {}),
      ...(firstSession.sessionTitle ? { sessionTitle: firstSession.sessionTitle } : {}),
      role: firstSession.role,
      ...(starts.length ? { startedAt: Math.min(...starts) } : {}),
      ...(ends.length ? { endedAt: Math.max(...ends) } : {}),
    },
    structural,
    ...(period ? { period } : {}),
    ...(achievementPeriodWitness ? { achievementPeriodWitness } : {}),
  };
}

export interface VerifiedCodexAchievementResult {
  files: CodexFileAggregate[];
  coveredInputCount: number;
}

/**
 * Input is the host's canonical, already-reconciled snapshot. Census every
 * identity before selecting: validated paginated continuation chains merge into
 * one logical session, while conflicting copies and all their descendants are
 * withheld. Unrelated sound lineages keep their positive evidence. No I/O or
 * extra scan.
 */
export function verifiedCodexAchievementFilesWithCoverage(
  files: readonly CodexFileAggregate[],
): VerifiedCodexAchievementResult {
  const grouped = new Map<string, CodexFileAggregate[]>();
  for (const file of files) {
    const key = file?.session?.sessionKey;
    if (typeof key !== 'string' || !key.trim()) continue;
    const list = grouped.get(key) ?? [];
    list.push(file);
    grouped.set(key, list);
  }
  const bySession = new Map<string, { file: CodexFileAggregate; inputCount: number }>();
  const conflicting = new Set<string>();
  const orderedLogical: Array<{ key: string; file: CodexFileAggregate; inputCount: number }> = [];
  for (const [key, list] of grouped) {
    if (list.length === 1) {
      bySession.set(key, { file: list[0], inputCount: 1 });
      orderedLogical.push({ key, file: list[0], inputCount: 1 });
    } else {
      const merged = mergePaginatedSegments(key, list);
      if (merged) {
        bySession.set(key, { file: merged, inputCount: list.length });
        orderedLogical.push({ key, file: merged, inputCount: list.length });
      } else {
        conflicting.add(key);
        bySession.set(key, { file: list[list.length - 1], inputCount: list.length });
      }
    }
  }
  const sound = (file: CodexFileAggregate): boolean => {
    const { parentSessionKey: parent, role } = file.session;
    return !conflicting.has(file.session.sessionKey) &&
      ['root', 'subagent', 'approval-reviewer'].includes(role) &&
      (parent === undefined ? role === 'root' : role !== 'root' && typeof parent === 'string' && !!parent.trim()) &&
      validAchievementTokenVector(file.total) && validAchievementBuckets(file.byModel, file.total);
  };
  const verified = new Map<string, boolean>();
  for (const key of bySession.keys()) {
    if (verified.has(key)) continue;
    const chain = new Set<string>();
    let current: string | undefined = key;
    let valid = true;
    while (current !== undefined) {
      if (verified.has(current)) { valid = verified.get(current)!; break; }
      const entry = bySession.get(current);
      if (!entry || chain.has(current) || !sound(entry.file)) { valid = false; break; }
      chain.add(current);
      current = entry.file.session.parentSessionKey;
    }
    if (!chain.size) verified.set(key, false);
    for (const session of chain) verified.set(session, valid);
  }
  const resultFiles: CodexFileAggregate[] = [];
  let coveredInputCount = 0;
  for (const entry of orderedLogical) {
    if (verified.get(entry.key) === true && sound(entry.file)) {
      resultFiles.push(entry.file);
      coveredInputCount += entry.inputCount;
    }
  }
  return { files: resultFiles, coveredInputCount };
}

export function verifiedCodexAchievementFiles(files: readonly CodexFileAggregate[]): CodexFileAggregate[] {
  return verifiedCodexAchievementFilesWithCoverage(files).files;
}
