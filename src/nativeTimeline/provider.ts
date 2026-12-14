import { createHmac, randomBytes } from 'crypto';
import { dayKeyInZone } from '../dateKeys';

type Cancellation = { readonly isCancellationRequested: boolean };
type Source = 'claude' | 'codex' | 'antigravity-inferred';

export interface ActivityDay {
  readonly day: string;
  /** A real activity instant in this project, never a bucket boundary substituted for missing evidence. */
  readonly observedAt?: number;
  readonly providers: readonly Source[];
  readonly sessionCount: number;
  readonly coverage: 'complete' | 'partial';
}

export interface DayQuery {
  readonly checkout: string;
  readonly through?: string;
  readonly limit: number;
  readonly token: Cancellation;
}

/** Read-only seam for project history. No provider identity inference or log access here. */
export interface HistorySnapshot {
  /** New, non-reused revision for any change to source, bindings, zone, evidence or navigation. */
  readonly revision: string;
  /** Resolved data zone, including when the setting uses the system default. */
  readonly timeZone: string;
  /** Exact local workspace root URI -> verified checkout key. Omit ambiguous bindings. */
  readonly matches: ReadonlyMap<string, string>;
  /**
   * Seek the existing index at or before the inclusive civil day. Return at most limit
   * distinct positive days, newest first, with a real instant and a session-list target.
   * Exclude bucket-only days BEFORE limiting. A short result denotes exhaustion.
   */
  readDays(query: DayQuery): Promise<readonly ActivityDay[]>;
}

export interface SessionListTarget {
  readonly checkout: string;
  readonly day: string;
  readonly timeZone: string;
  readonly revision: string;
}

export interface ProjectHistory {
  /** Synchronous pointer to the current immutable snapshot, without building a projection. */
  current(): HistorySnapshot | undefined;
  /** Check isCurrent() at delivery, including after any async activation. Never open a body. */
  openSessionList(target: SessionListTarget, isCurrent: () => boolean): boolean | Promise<boolean>;
}

export interface TimelineRow {
  readonly id: string;
  readonly handle: string;
  readonly timestamp: number;
  readonly rootNumber: number;
  readonly multipleRoots: boolean;
  readonly day: string;
  readonly timeZone: string;
  readonly coverage: ActivityDay['coverage'];
  readonly providers: readonly Source[];
  readonly sessionCount: number;
}

export interface PageOptions { readonly limit?: number; readonly cursor?: string }
interface Page { items: TimelineRow[]; cursor?: string }
interface Position { timestamp: number; rootNumber: number }

const PAGE_SIZE = 50;

function compare(a: Position, b: Position): number {
  return b.timestamp - a.timestamp || a.rootNumber - b.rootNumber;
}

function validDay(row: ActivityDay, zone: string): row is ActivityDay & { observedAt: number } {
  return typeof row.observedAt === 'number' && Number.isSafeInteger(row.observedAt) &&
    /^\d{4}-\d{2}-\d{2}$/.test(row.day) && dayKeyInZone(new Date(row.observedAt), zone) === row.day &&
    (row.coverage === 'complete' || row.coverage === 'partial') &&
    Number.isSafeInteger(row.sessionCount) && row.sessionCount > 0 &&
    row.providers.length > 0 && row.providers.length <= 3 &&
    row.providers.every(p => p === 'claude' || p === 'codex' || p === 'antigravity-inferred');
}

/** One instance per registration. Never retain a history snapshot, paths or a table of issued commands. */
export class NativeTimeline {
  private readonly secret = randomBytes(32);
  private generation = 0;
  private disposed = false;

  constructor(
    private readonly history: ProjectHistory,
    private readonly roots: () => readonly (string | undefined)[],
  ) {}

  refresh(): void { this.generation++; }
  dispose(): void { this.disposed = true; }

  private sign(...fields: unknown[]): string {
    return createHmac('sha256', this.secret).update(JSON.stringify(fields)).digest('hex').slice(0, 32);
  }

  private context() {
    const snapshot = this.history.current();
    if (!snapshot?.revision || !snapshot.timeZone) return;
    const roots = this.roots();
    const keys = roots.map(uri => uri && snapshot.matches.get(uri));
    const seen = new Set<string>();
    const ambiguous = new Set<string>();
    for (const key of keys) {
      if (!key) continue;
      if (seen.has(key)) ambiguous.add(key);
      seen.add(key);
    }
    const bindings = keys.map((key, i) =>
      key && !ambiguous.has(key) ? { checkout: key, uri: roots[i]!, rootNumber: i + 1 } : undefined);
    const stamp = this.sign(this.generation, snapshot.revision, snapshot.timeZone, bindings);
    return { snapshot, bindings, stamp };
  }

  async provide(resource: string | undefined, options: PageOptions, token: Cancellation): Promise<Page | undefined> {
    if (this.disposed || token.isCancellationRequested) return;
    const empty = { items: [] };
    const generation = this.generation;
    try {
      if (resource !== undefined && !this.roots().includes(resource)) return empty;
      const context = this.context();
      if (!context) return empty;
      const { snapshot, bindings, stamp } = context;
      const { timeZone } = snapshot;
      // The shared date helper intentionally falls back to system time for bad configuration.
      // A timeline must not turn unknown date evidence into a local observation.
      try { new Intl.DateTimeFormat('en', { timeZone }); } catch { return empty; }
      const limit = Math.min(PAGE_SIZE, options.limit ?? PAGE_SIZE);
      if (!Number.isSafeInteger(limit) || limit < 1) return empty;
      let after: Position | undefined;
      let through: string | undefined;
      if (options.cursor !== undefined) {
        const match = /^(-?\d{1,16})\.(\d{1,10})\.([a-f0-9]{32})$/.exec(options.cursor);
        if (!match || this.sign('page', stamp, resource, match[1], match[2]) !== match[3]) return empty;
        after = { timestamp: Number(match[1]), rootNumber: Number(match[2]) };
        through = dayKeyInZone(new Date(after.timestamp), timeZone);
      }

      const items: TimelineRow[] = [];
      // At most one repeated boundary day per root, plus one lookahead. Keep the best
      // limit + 1 across roots, even if the workspace contains many checkouts.
      const take = limit + (after ? 2 : 1);
      const cancelled = () => token.isCancellationRequested || this.disposed || generation !== this.generation;
      const scan = { get isCancellationRequested() { return cancelled(); } };
      for (const binding of bindings) {
        if (!binding || (resource !== undefined && resource !== binding.uri)) continue;
        const { checkout, rootNumber } = binding;
        const days = await snapshot.readDays({ checkout, through, limit: take, token: scan });
        if (cancelled() || this.history.current() !== snapshot) return;
        const seen = new Set<string>();
        for (const day of days.slice(0, take)) {
          if (!validDay(day, timeZone) || seen.has(day.day)) continue;
          const position = { timestamp: day.observedAt, rootNumber };
          if (after && compare(position, after) <= 0) continue;
          seen.add(day.day);
          const proof = this.sign('open', stamp, rootNumber, day.day);
          items.push({
            ...position, multipleRoots: bindings.length > 1, sessionCount: day.sessionCount,
            day: day.day, timeZone, providers: [...day.providers], coverage: day.coverage,
            id: this.sign('row', binding.uri, checkout, timeZone, day.day),
            handle: [rootNumber, day.day, proof].join('.'),
          });
        }
        items.sort(compare);
        if (items.length > limit + 1) items.length = limit + 1;
      }
      if (this.context()?.stamp !== stamp) return;
      if (items.length <= limit) return { items };
      items.pop();
      const last = items[limit - 1];
      const parts = [String(last.timestamp), String(last.rootNumber)];
      return { items, cursor: [...parts, this.sign('page', stamp, resource, ...parts)].join('.') };
    } catch {
      // Keep host diagnostics free of adapter errors that may contain private fields.
      return undefined;
    }
  }

  async open(handle: unknown): Promise<boolean> {
    if (this.disposed || typeof handle !== 'string') return false;
    const match = /^(\d{1,10})\.(\d{4}-\d{2}-\d{2})\.([a-f0-9]{32})$/.exec(handle);
    if (!match) return false;
    try {
      const context = this.context();
      const root = Number(match[1]);
      const day = match[2];
      const binding = context?.bindings[root - 1];
      if (!context || !binding || this.sign('open', context.stamp, root, day) !== match[3]) return false;
      const { timeZone, revision } = context.snapshot;
      const stamp = context.stamp;
      return await this.history.openSessionList(
        { checkout: binding.checkout, day, timeZone, revision },
        () => !this.disposed && this.context()?.stamp === stamp,
      );
    } catch {
      return false;
    }
  }
}
