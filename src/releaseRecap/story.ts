import { dayKeyInRange, normalizeGlobalTimeRange, type CivilDayRange } from '../globalTimeRange';
import type { UsageProvider } from '../providers/providerTypes';
import type { VersionRange } from './range';

// A deliberately small read-only slice of ProjectHistory. A provider entry certifies positive usage.
export interface ActivityHistory {
  readonly timeZone: string;
  readonly asOfDay: string;
  select(bounds: CivilDayRange): {
    readonly sources: readonly { coverage: 'partial' | 'indexed' }[];
    readonly days: readonly { day: string; providers: readonly { provider: UsageProvider }[] }[];
  };
}

export interface Activity {
  status: 'observed' | 'boundaryOnly' | 'noWholeDay' | 'absent' | 'zoneMismatch' | 'missingTime';
  activeDays: number | null;
  boundaryDays: number;
  partial: boolean;
  tools: { provider: UsageProvider; days: number }[];
}

export function projectActivity(range: VersionRange, history?: ActivityHistory): Activity {
  const window = range.window;
  const empty: Activity = { status: 'absent', activeDays: null, boundaryDays: 0, partial: false, tools: [] };
  if (window.kind !== 'overlap') return { ...empty, status: window.kind === 'invalid-zone' ? 'zoneMismatch' : 'missingTime' };
  if (!window.fullDays) empty.status = 'noWholeDay';
  if (!history) return empty;
  if (history.timeZone !== range.timeZone) return { ...empty, status: 'zoneMismatch' };
  const bounds = { startDayKey: window.startDayKey, endDayKey: window.lastTouched };
  const selection = history.select(bounds);
  const observed = new Set<string>();
  const boundary = new Set<string>();
  const tools: Record<UsageProvider, Set<string>> = { claude: new Set(), codex: new Set(), antigravity: new Set() };
  let partial = selection.sources.some(source => source.coverage === 'partial')
    || !!window.fullDays && history.asOfDay < window.fullDays.endDayKey;
  for (const { day, providers } of selection.days) {
    if (!normalizeGlobalTimeRange({ kind: 'custom', startDate: day, endDate: day })) {
      partial = true;
      continue;
    }
    if (!dayKeyInRange(day, bounds) || day > history.asOfDay) continue;
    for (const { provider } of providers) {
      if (!Object.prototype.hasOwnProperty.call(tools, provider)) continue;
      if (!window.fullDays || !dayKeyInRange(day, window.fullDays)) {
        boundary.add(day);
        continue;
      }
      observed.add(day);
      tools[provider].add(day);
    }
  }
  return {
    status: observed.size ? 'observed' : !window.fullDays ? 'noWholeDay' : boundary.size ? 'boundaryOnly' : 'absent',
    activeDays: observed.size || null,
    boundaryDays: boundary.size, partial,
    tools: (Object.keys(tools) as UsageProvider[]).filter(p => tools[p].size)
      .map(provider => ({ provider, days: tools[provider].size })),
  };
}
