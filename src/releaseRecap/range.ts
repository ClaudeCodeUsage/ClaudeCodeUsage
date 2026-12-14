import { dayKeyInZone, resolveTimeZone } from '../dateKeys';
import { isValidTimeZone } from '../timeZoneState';

/** Time of the annotated tag itself, or of the target commit for a lightweight tag. */
export interface VersionMarker {
  readonly kind: 'annotated' | 'lightweight';
  readonly timeMs: number | null;
}

/** Evidence from A...B. One committer timestamp per unique right-side commit. */
export type VersionGraph = 'shallow' | {
  readonly startOnly: number;
  readonly endOnlyMs: readonly (number | null)[];
};

type Direction = 'same' | 'forward' | 'reverse' | 'diverged' | 'shallow';
type Window =
  | {
    kind: 'overlap';
    startDayKey: string;
    endDayKey: string;
    lastTouched: string;
    fullDays: { startDayKey: string; endDayKey: string } | null;
  }
  | { kind: 'nonlinear' | 'missing-time' | 'unordered-time' | 'invalid-zone' };

export interface VersionRange {
  readonly direction: Direction;
  readonly commitCount: number | null;
  readonly commitDays: number | null;
  readonly timeZone: string | null;
  readonly startSource: 'tagger' | 'committer';
  readonly endSource: 'tagger' | 'committer';
  readonly window: Window;
}

function day(ms: number | null, zone: string): string | null {
  if (ms === null || !Number.isSafeInteger(ms)) return null;
  const date = new Date(ms);
  if (!(date.getUTCFullYear() >= 1000 && date.getUTCFullYear() <= 9999)) return null;
  const key = dayKeyInZone(date, zone);
  return key.length === 10 ? key : null;
}

function activityWindow(direction: Direction, zone: string | null, a: number | null, b: number | null): Window {
  if (direction !== 'forward') return { kind: 'nonlinear' };
  if (!zone) return { kind: 'invalid-zone' };
  const startDayKey = day(a, zone);
  const endDayKey = day(b, zone);
  if (!startDayKey || !endDayKey || a === null || b === null) return { kind: 'missing-time' };
  if (a >= b || startDayKey > endDayKey) return { kind: 'unordered-time' };
  // Activity uses [a, b). Compare adjacent instants, not clock hours: a civil day
  // can start at 01:00 or repeat midnight. Calendar arithmetic below is on keys only.
  const lastTouched = day(b - 1, zone);
  if (!lastTouched || lastTouched < startDayKey) return { kind: 'unordered-time' };
  const first = day(a - 1, zone) === startDayKey ? adjacentDay(startDayKey, 1) : startDayKey;
  const last = lastTouched === endDayKey ? adjacentDay(endDayKey, -1) : lastTouched;
  const fullDays = startDayKey <= first && first <= last ? { startDayKey: first, endDayKey: last } : null;
  return { kind: 'overlap', startDayKey, endDayKey, lastTouched, fullDays };
}

function adjacentDay(key: string, offset: 1 | -1): string {
  const date = new Date(key + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() + offset);
  return date.toISOString().slice(0, 10);
}

function* countCommitDays(times: readonly (number | null)[], zone: string | null) {
  if (!times.length) return 0;
  if (!zone) return null;
  const days = new Set<string>();
  for (let i = 0; i < times.length; i++) {
    if (i && i % 2048 === 0) yield;
    const key = day(times[i], zone);
    if (!key) return null;
    days.add(key);
  }
  return days.size;
}

/** No repository, ref names or IDs required. Graph membership is independent of the activity window. */
export function calculateVersionRange(
  start: VersionMarker, end: VersionMarker, graph: VersionGraph, configuredZone: string,
): VersionRange {
  const steps = versionRangeSteps(start, end, graph, configuredZone);
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}

/** The host can relinquish control or cancel between batches without publishing a partial count. */
export function* versionRangeSteps(
  start: VersionMarker, end: VersionMarker, graph: VersionGraph, configuredZone: string,
): Generator<void, VersionRange> {
  const timeZone = !configuredZone || isValidTimeZone(configuredZone) ? resolveTimeZone(configuredZone) : null;
  const direction = graph === 'shallow' ? 'shallow'
    : graph.startOnly > 0 ? (graph.endOnlyMs.length ? 'diverged' : 'reverse')
    : graph.endOnlyMs.length ? 'forward' : 'same';
  return {
    direction,
    commitCount: graph === 'shallow' ? null : graph.endOnlyMs.length,
    commitDays: graph === 'shallow' ? null : yield* countCommitDays(graph.endOnlyMs, timeZone),
    timeZone,
    startSource: start.kind === 'annotated' ? 'tagger' : 'committer',
    endSource: end.kind === 'annotated' ? 'tagger' : 'committer',
    window: activityWindow(direction, timeZone, start.timeMs, end.timeMs),
  };
}
