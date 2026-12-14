import { dayKeyInZone } from '../dateKeys';
import { isDeepStrictEqual } from 'util';
import { projectHistorySteps, type ProjectHistoryInput } from '../projectHistory';
import { HISTORY_BATCH_SIZE, SESSION_PAGE_SIZE } from '../projectHistory/timeline';
import { CODEX_PERIOD_LINEAGE_VERSION, codexPeriodFitsAggregate } from '../providers/codex/codexPeriodIndex';
import { pseudonymousIdentityKey } from '../providers/codex/codexIdentity';
import { projectCatalog, projectHandle } from '../projectHistory/catalog';
import type { UsageProvider } from '../providers/providerTypes';
import type { ClaudeUsageRecord } from '../types';
import type { ActivityDay, DayQuery, HistorySnapshot, SessionListTarget } from './provider';

type IndexedSource<K extends 'codex' | 'antigravity'> = {
  salt: string;
  snapshot: NonNullable<ProjectHistoryInput[K]>['snapshot'];
};

export interface IndexedActivity {
  timeZone: string;
  asOfDay: string;
  roots: readonly { uri: string; fsPath: string }[];
  claude?: Iterable<ClaudeUsageRecord>;
  codex?: IndexedSource<'codex'>;
  antigravity?: IndexedSource<'antigravity'>;
}

export interface SessionObservation {
  provider: ActivityDay['providers'][number];
  observedAt?: number;
  models: string[];
  inputTokens: number | null;
  outputTokens: number | null;
}

interface SessionPage {
  total: number;
  rows: SessionObservation[];
  partial: boolean;
}

interface ProjectDays {
  days: ActivityDay[];
  page(day: string, offset: number): SessionPage | undefined;
}

export interface IndexedSnapshot extends HistorySnapshot {
  sessions(target: SessionListTarget, offset?: number): SessionPage | undefined;
}

function source(provider: UsageProvider): SessionObservation['provider'] {
  return provider === 'antigravity' ? 'antigravity-inferred' : provider;
}

type Codex = IndexedSource<'codex'>['snapshot'];
type Antigravity = IndexedSource<'antigravity'>['snapshot'];

// Do not invalidate a live list for an unchanged poll. Frozen Codex publications
// normally share files. With achievements off, equivalent arrays can be fresh.
export function sameCodexHistory(a: Codex | undefined, b: Codex): boolean {
  if (!a || a.currentManifestVerified !== b.currentManifestVerified ||
      a.coverage.complete !== b.coverage.complete || !isDeepStrictEqual(a.coverage.identity, b.coverage.identity) ||
      !isDeepStrictEqual(a.coverage.period, b.coverage.period)) return false;
  if (a.files === b.files) return true;
  return a.files.length === b.files.length && a.files.every((left, i) => {
    const right = b.files[i];
    return left.session.projectKey === right.session.projectKey && left.session.sessionKey === right.session.sessionKey &&
      left.session.startedAt === right.session.startedAt && left.session.endedAt === right.session.endedAt &&
      isDeepStrictEqual(left.total, right.total) && isDeepStrictEqual(left.byDay, right.byDay) &&
      isDeepStrictEqual(left.period, right.period);
  });
}

export function sameAntigravityHistory(a: Antigravity | null, b: Antigravity): boolean {
  if (!a?.projectLabels?.size && !b.projectLabels?.size) return true;
  if (!a || a.index.salt !== b.index.salt || a.index.coverage.complete !== b.index.coverage.complete ||
      !isDeepStrictEqual(a.projectLabels, b.projectLabels)) return false;
  for (const id of b.projectLabels?.keys() ?? []) {
    if (!isDeepStrictEqual(a.index.files[id], b.index.files[id])) return false;
  }
  return true;
}

type Token = DayQuery['token'];
const yieldToHost = () => new Promise<void>(resolve => setImmediate(resolve));

// Keep the project-history catalog authoritative. Only observed per-row cwd is
// eligible here. A worker's directory-wide display hint cannot prove a checkout.
async function bindProjects(data: IndexedActivity, scope: string, roots: Set<string>, token: Token) {
  const groups = new Map<string, ClaudeUsageRecord[]>();
  const incomplete = new Set<string>();
  let count = 0;
  for (const row of data.claude ?? []) {
    if (++count % HISTORY_BATCH_SIZE === 0) {
      await yieldToHost();
      if (token.isCancellationRequested) return;
    }
    if (row._isUserPrompt || row.isApiErrorMessage) continue;
    const path = row._observedCwd;
    if (!path) {
      if (row._projectPath && roots.has(row._projectPath)) incomplete.add(row._projectPath);
      continue;
    }
    if (!roots.has(path)) continue;
    if (!/^\d{4}-\d{2}-\d{2}T\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d:\d\d)$/.test(row.timestamp)) {
      incomplete.add(path);
      continue;
    }
    const records = groups.get(path) ?? [];
    records.push({ timestamp: row.timestamp, _sessionId: row._sessionId, _projectPath: path,
      message: { usage: row.message.usage, model: row.message.model } });
    groups.set(path, records);
  }
  const salt = data.codex?.salt;
  const codexFolderKey = salt ? (folder: string) => pseudonymousIdentityKey(salt, folder) : undefined;
  const cx = data.codex?.snapshot;
  const ag = data.antigravity?.salt && data.antigravity.snapshot.index.salt === data.antigravity.salt
    ? data.antigravity.snapshot : undefined;

  // The synchronous catalog only needs one representative per candidate key.
  // Partition once so that later reads do not rescan other roots for each checkout.
  const files = new Map<string, Codex['files']>();
  const candidates = new Set<string>(codexFolderKey ? [...roots].map(codexFolderKey) : []);
  for (const file of cx?.files ?? []) {
    if (++count % HISTORY_BATCH_SIZE === 0) {
      await yieldToHost();
      if (token.isCancellationRequested) return;
    }
    const key = file.session.projectKey;
    if (!key || !candidates.has(key)) continue;
    const group = files.get(key) ?? [];
    group.push(file);
    files.set(key, group);
  }
  type Labels = Map<string, { name: string; key: string }>;
  const labels = new Map<string, Labels>();
  const representatives: Labels = new Map();
  for (const [id, label] of ag?.projectLabels ?? []) {
    if (++count % HISTORY_BATCH_SIZE === 0) {
      await yieldToHost();
      if (token.isCancellationRequested) return;
    }
    const key = label.key;
    const group: Labels = labels.get(key) ?? new Map();
    if (!group.size) representatives.set(id, label);
    group.set(id, label);
    labels.set(key, group);
  }
  const catalog = projectCatalog({
    scope, roots: [...roots], records: [...groups.values()].map(group => group[0]), claudeComplete: true,
    codexFolderKey,
    codex: cx && { files: [...files.values()].map(group => group[0]), coverage: cx.coverage,
      currentManifestVerified: cx.currentManifestVerified },
    antigravity: ag && { index: ag.index, projectLabels: representatives },
  });
  return (checkout: string): BoundProject => {
    const project = projectHandle(scope, 'claude', checkout);
    const binding = catalog.resolve({ project });
    const records = groups.get(checkout);
    return {
      sessionHandle: catalog.sessionHandle, timeZone: data.timeZone, asOfDay: data.asOfDay,
      codex: binding?.codex && { ...binding.codex,
        snapshot: { ...binding.codex.snapshot, files: files.get(binding.codex.projectKey)! } },
      antigravity: binding?.antigravity && { ...binding.antigravity,
        snapshot: { ...binding.antigravity.snapshot, projectLabels: labels.get(binding.antigravity.projectKey) } },
      claude: records || incomplete.has(checkout)
        ? { projectPath: checkout, records: records ?? [], complete: !incomplete.has(checkout) } : undefined,
    };
  };
}

type BoundProject = ProjectHistoryInput & { sessionHandle: ReturnType<typeof projectCatalog>['sessionHandle'] };

/** Project history decides which dates and sessions contain positive usage.
 * Endpoints are evidence of a session activity instant, not necessarily a token event. */
async function projectDays(input: BoundProject, token: Token): Promise<ProjectDays | undefined> {
  const { timeZone, asOfDay, claude, codex, antigravity } = input;
  const instants = new Map<string, number>();
  const key = (provider: string, day: string, session: string) => [provider, day, session].join(':');
  function observe(provider: UsageProvider, session: string | undefined, at: number | undefined, expectedDay?: string) {
    if (!session || !at || at < 0 || !Number.isSafeInteger(at)) return;
    const day = dayKeyInZone(new Date(at), timeZone);
    if (expectedDay && day !== expectedDay) return;
    const id = key(provider, day, session);
    if (at > (instants.get(id) ?? 0)) instants.set(id, at);
  }

  if (claude) claude.onObservation = (day, session, at) => {
    const id = key('claude', day, session);
    if (at > (instants.get(id) ?? 0)) instants.set(id, at);
  };
  let scanned = 0;
  for (const { session, period, total } of codex?.snapshot.files ?? []) {
    if (++scanned % HISTORY_BATCH_SIZE === 0) {
      await yieldToHost();
      if (token.isCancellationRequested) return;
    }
    if (!codex || session.projectKey !== codex.projectKey) continue;
    if (period?.timeZone === timeZone && codex.snapshot.coverage.period.timeZone === timeZone &&
        (period.lineageVersion === undefined || period.lineageVersion === CODEX_PERIOD_LINEAGE_VERSION) &&
        codexPeriodFitsAggregate(period, total)) {
      for (const [day, slice] of Object.entries(period.days)) {
        if (++scanned % HISTORY_BATCH_SIZE === 0) {
          await yieldToHost();
          if (token.isCancellationRequested) return;
        }
        observe('codex', session.sessionKey, slice.firstObservedAt, day);
        observe('codex', session.sessionKey, slice.lastObservedAt, day);
      }
    }
    observe('codex', session.sessionKey, session.startedAt);
    observe('codex', session.sessionKey, session.endedAt);
  }
  if (antigravity) {
    for (const [id, label] of antigravity.snapshot.projectLabels ?? []) {
      if (++scanned % HISTORY_BATCH_SIZE === 0) {
        await yieldToHost();
        if (token.isCancellationRequested) return;
      }
      if (label.key !== antigravity.projectKey) continue;
      const file = antigravity.snapshot.index.files[id];
      if (!file || file.projectKey !== antigravity.projectKey) continue;
      observe('antigravity', id, file.firstTimestamp);
      observe('antigravity', id, file.lastTimestamp);
    }
  }

  const steps = projectHistorySteps(input);
  let step = steps.next();
  while (!step.done) {
    await yieldToHost();
    if (token.isCancellationRequested) {
      const unfinished: Iterator<void> = steps;
      unfinished.return?.();
      return;
    }
    step = steps.next();
  }
  const history = step.value.select({ startDayKey: null, endDayKey: asOfDay });
  const partial = history.sources.some(item => item.coverage === 'partial');
  const days: ActivityDay[] = [];
  const available = new Set<string>();
  for (const { day, providers } of history.days) {
    let observedAt = 0;
    let sessionCount = 0;
    for (const { provider } of providers) {
      history.visitSessions(day, provider, session => {
        sessionCount++;
        observedAt = Math.max(observedAt, instants.get(key(provider, day, session)) ?? 0);
      });
    }
    if (!observedAt) continue;
    available.add(day);
    days.push({ day, observedAt, sessionCount, coverage: partial ? 'partial' : 'complete',
      providers: providers.map(row => source(row.provider)) });
  }
  // Resolve models and counts for just the requested page. Shared ordinals
  // stay stable across pages. Session handles and raw keys stay in this closure.
  const handle = input.sessionHandle;
  return {
    days: days.reverse(),
    page(day, offset) {
      if (!available.has(day) || !Number.isSafeInteger(offset) || offset < 0 || offset % SESSION_PAGE_SIZE) return;
      const times = new Map<string, number | undefined>();
      const { total, rows } = history.sessionsOn(day, offset, (provider, session) => {
        const id = handle(provider, session);
        times.set(id, instants.get(key(provider, day, session)));
        return id;
      });
      if (!rows.length) return;
      return { total, partial, rows: rows.map(row => ({
        provider: source(row.provider), observedAt: times.get(row.handle!), models: row.models,
        inputTokens: row.inputTokens, outputTokens: row.outputTokens,
      })) };
    },
  };
}

export function buildTimelineSnapshot(revision: string, data: IndexedActivity): IndexedSnapshot {
  const matches = new Map(data.roots.map(root => [root.uri, root.fsPath]));
  const checkouts = new Set(matches.values());
  const projects = new Map<string, ProjectDays>();
  let resolve: Awaited<ReturnType<typeof bindProjects>>;
  return {
    revision, timeZone: data.timeZone, matches,
    async readDays({ checkout, through, limit, token }) {
      if (!checkouts.has(checkout) || token.isCancellationRequested) return [];
      let project = projects.get(checkout);
      if (!project) {
        const binding = resolve ?? await bindProjects(data, revision, checkouts, token);
        if (!binding || token.isCancellationRequested) return [];
        resolve = binding;
        project = await projectDays(binding(checkout), token);
        if (!project || token.isCancellationRequested) return [];
        projects.set(checkout, project);
      }
      const { days } = project;
      let start = 0;
      let end = days.length;
      while (through && start < end) {
        const mid = Math.floor((start + end) / 2);
        if (days[mid].day > through) start = mid + 1;
        else end = mid;
      }
      return days.slice(start, start + limit);
    },
    sessions(target, offset = 0) {
      if (target.revision !== revision || target.timeZone !== data.timeZone) return;
      return projects.get(target.checkout)?.page(target.day, offset);
    },
  };
}
