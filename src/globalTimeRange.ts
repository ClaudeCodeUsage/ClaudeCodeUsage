import { dayKeyInZone, rollingDayKeysFromDayKey } from './dateKeys';

export type GlobalTimeRange = 'today' | '7d' | '30d' | 'all' | {
  kind: 'custom';
  startDate: string;
  endDate: string;
};

export interface CivilDayRange {
  startDayKey: string | null;
  endDayKey: string;
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value) || value.startsWith('0000')) return false;
  const date = new Date(value + 'T00:00:00Z');
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

export function normalizeGlobalTimeRange(value: unknown): GlobalTimeRange | null {
  if (value === 'today' || value === '7d' || value === '30d' || value === 'all') return value;
  if (typeof value === 'string') {
    const pair = value.split('~');
    if (pair.length !== 2) return null;
    const [startDate, endDate] = pair;
    value = { kind: 'custom', startDate, endDate };
  }
  if (value === null || typeof value !== 'object') return null;
  const { kind, startDate, endDate } = value as Record<string, unknown>;
  return kind === 'custom' && isCalendarDate(startDate) && isCalendarDate(endDate) && startDate <= endDate
    ? { kind, startDate, endDate }
    : null;
}

export function resolveGlobalTimeRange(range: GlobalTimeRange, timeZone: string, now = Date.now()): CivilDayRange {
  if (typeof range === 'object') return { startDayKey: range.startDate, endDayKey: range.endDate };
  const endDayKey = dayKeyInZone(new Date(now), timeZone);
  if (range === 'all') return { startDayKey: null, endDayKey };
  const count = range === '7d' ? 7 : range === '30d' ? 30 : 1;
  const startDayKey = rollingDayKeysFromDayKey(endDayKey, count)[0] ?? endDayKey;
  return { startDayKey, endDayKey };
}

export function dayKeyInRange(day: string, bounds: CivilDayRange): boolean {
  return Boolean(day) && day <= bounds.endDayKey &&
    (bounds.startDayKey === null || day >= bounds.startDayKey);
}

export function sliceDailyPoints<Row>(
  rows: readonly Row[], bounds: CivilDayRange, getDay: (row: Row) => string,
): Row[] {
  return rows.filter((row) => dayKeyInRange(getDay(row), bounds));
}
