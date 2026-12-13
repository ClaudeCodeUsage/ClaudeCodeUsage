import { dayKeyInRange, normalizeGlobalTimeRange, type CivilDayRange } from '../globalTimeRange';
import type { UsageProvider } from '../providers/providerTypes';
import { sanitizeCodexMetadataLabel } from '../providers/codex/codexMetadataLabel';

export const HISTORY_BATCH_SIZE = 2048;
export const SESSION_PAGE_SIZE = 25;

export type HistoryIssue = 'unresolved-project' | 'index-incomplete' | 'invalid-day' |
  'invalid-usage' | 'missing-session' | 'unknown-model' | 'partial-period' | 'ambiguous-day' | 'directory-hint';

const attribution = {
  claude: 'runtime-directory',
  codex: 'indexed-project',
  antigravity: 'inferred',
} as const;

export function isDay(day: string): boolean {
  return normalizeGlobalTimeRange({ kind: 'custom', startDate: day, endDate: day }) !== null;
}

export function validCount(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0;
}

interface SessionEvidence {
  models: Set<string>;
  inputTokens: number | null;
  outputTokens: number | null;
}

function sessionKeys(day: Evidence): string[] {
  return day.ordered ??= [...day.sessions.keys()].sort();
}

interface Evidence {
  unlinked?: boolean;
  ordered?: string[];
  sessions: Map<string, SessionEvidence>;
  models: Set<string>;
}

export interface ProviderDay {
  provider: UsageProvider;
  attribution: typeof attribution[UsageProvider];
  firstSeen: boolean;
  models: string[];
  firstModels: string[];
  sessionCount: number | null;
}

interface HistoryDay {
  day: string;
  providers: ProviderDay[];
}

function span(days: readonly string[]) {
  return {
    firstDay: days.length ? days[0] : null,
    lastDay: days.length ? days[days.length - 1] : null,
    activeDays: days.length || null,
  };
}

/** Only positive usage observations enter this sparse, single-project index. */
export class SourceDays {
  readonly issues = new Set<HistoryIssue>();
  readonly days = new Map<string, Evidence>();

  private readonly sessionDates = new Map<string, string[]>();

  constructor(readonly provider: UsageProvider, readonly asOfDay: string) {}

  observe(day: string, session: string | undefined, models: Iterable<string>, input: number, output: number): boolean {
    if (!this.days.has(day) && !isDay(day)) {
      this.issues.add('invalid-day');
      return false;
    }
    if (day > this.asOfDay) return false;
    const evidence: Evidence = this.days.get(day) ?? { sessions: new Map<string, SessionEvidence>(), models: new Set<string>() };
    this.days.set(day, evidence);
    let activity: SessionEvidence | undefined;
    if (session && session !== 'unknown') {
      activity = evidence.sessions.get(session) ?? { models: new Set<string>(), inputTokens: 0, outputTokens: 0 };
      for (const [metric, count] of [['inputTokens', input], ['outputTokens', output]] as const) {
        const prior = activity[metric];
        if (prior !== null && validCount(count) && validCount(prior + count)) activity[metric] = prior + count;
        else {
          activity[metric] = null;
          this.issues.add('invalid-usage');
        }
      }
      evidence.sessions.set(session, activity);
    } else {
      evidence.unlinked = true;
      this.issues.add('missing-session');
    }
    for (const name of models) {
      const label = sanitizeCodexMetadataLabel(name);
      if (!label || label === 'unknown' || label === 'checkpoint') this.issues.add('unknown-model');
      else {
        evidence.models.add(label);
        activity?.models.add(label);
      }
    }
    return activity !== undefined;
  }

  sessionSpan(key: string, bounds: CivilDayRange) {
    const own = this.sessionDates.get(key)!;
    return span(own.length === 1 ? own : own.filter(date => dayKeyInRange(date, bounds)));
  }

  appendTo(timeline: Map<string, HistoryDay>) {
    const dates = [...this.days.keys()].sort();
    this.sessionDates.clear();
    const seen = new Set<string>();
    const source = { provider: this.provider, attribution: attribution[this.provider] };
    for (const day of dates) {
      const evidence = this.days.get(day)!;
      for (const id of evidence.sessions.keys()) {
        const own = this.sessionDates.get(id);
        if (own) own.push(day);
        else this.sessionDates.set(id, [day]);
      }
      const models = [...evidence.models].sort();
      const entry: HistoryDay = timeline.get(day) ?? { day, providers: [] };
      entry.providers.push({
        ...source, firstSeen: day === dates[0], models,
        firstModels: models.filter(model => !seen.has(model)),
        sessionCount: evidence.unlinked ? null : evidence.sessions.size || null,
      });
      for (const model of models) seen.add(model);
      timeline.set(day, entry);
    }
  }

  summary(days: readonly string[]) {
    const dates = days.filter(day => this.days.has(day));
    const modelDays = new Map<string, string[]>();
    for (const date of dates) {
      for (const model of this.days.get(date)!.models) {
        const active = modelDays.get(model) ?? [];
        active.push(date);
        modelDays.set(model, active);
      }
    }
    return {
      provider: this.provider, attribution: attribution[this.provider], ...span(dates),
      models: [...modelDays.keys()].sort().map(model => ({ model, ...span(modelDays.get(model)!) })),
      coverage: this.issues.size ? 'partial' as const : 'indexed' as const,
      issues: [...this.issues].sort(),
    };
  }
}

export function timeline(timeZone: string, asOfDay: string, indexes: SourceDays[]) {
  const byDay = new Map<string, HistoryDay>();
  for (const index of indexes) index.appendTo(byDay);
  const dates = [...byDay.keys()].sort();
  return {
    timeZone, asOfDay, ...span(dates), sources: indexes.map(index => index.summary(dates)),
    select({ startDayKey, endDayKey }: CivilDayRange) {
      if (!isDay(endDayKey) || (startDayKey !== null && (!isDay(startDayKey) || startDayKey > endDayKey))) {
        throw new RangeError('Invalid project history range');
      }
      const bounds = { startDayKey, endDayKey };
      const selected = dates.filter(day => dayKeyInRange(day, bounds));
      return {
        ...span(selected), sources: indexes.map(index => index.summary(selected)),
        days: selected.map(day => byDay.get(day)!),
        sessionsOn(day: string, offset = 0, handle?: (provider: UsageProvider, id: string) => string) {
          const rows: Array<ReturnType<typeof span> & Omit<SessionEvidence, 'models'> & {
            provider: UsageProvider; ordinal: number; models: string[]; handle?: string;
          }> = [];
          let total = 0;
          if (!byDay.has(day) || !dayKeyInRange(day, bounds) || !Number.isSafeInteger(offset) || offset < 0) return { rows, total };
          for (const index of indexes) {
            const evidence = index.days.get(day);
            if (!evidence) continue;
            const prior = total;
            total += evidence.sessions.size;
            if (total <= offset || rows.length === SESSION_PAGE_SIZE) continue;
            const keys = sessionKeys(evidence);
            for (let i = Math.max(0, offset - prior); i < keys.length && rows.length < SESSION_PAGE_SIZE; i++) {
              const key = keys[i];
              const { models, inputTokens, outputTokens } = evidence.sessions.get(key)!;
              rows.push({
                provider: index.provider, ordinal: prior + i + 1, models: [...models].sort(), inputTokens, outputTokens,
                ...(handle ? { handle: handle(index.provider, key) } : {}),
                ...index.sessionSpan(key, bounds),
              });
            }
          }
          return { rows, total };
        },
        // Host memory only. Bind document handles here, never send source IDs to the webview.
        visitSessions(day: string, provider: UsageProvider, visit: (key: string) => void): void {
          if (!dayKeyInRange(day, bounds)) return;
          const evidence = indexes.find(index => index.provider === provider)?.days.get(day);
          if (evidence) for (const key of sessionKeys(evidence)) visit(key);
        },
      };
    },
  };
}
