import { normalizeClaudeNativeUsage } from '../claudeReferenceUsage';
import { dayKeyInZone, resolveTimeZone } from '../dateKeys';
import type { ClaudeUsageRecord } from '../types';
import { readCodex, readAntigravity, type CodexSource, type AntigravitySource } from './indexedSources';
import { HISTORY_BATCH_SIZE, isDay, SourceDays, timeline, validCount } from './timeline';

interface ClaudeSource {
  /** Exact runtime directory. The restored index may only have a per-directory cwd hint. */
  projectPath: string;
  /** Accepted, globally deduplicated usage records, never dashboard rows. */
  records: Iterable<ClaudeUsageRecord>;
  complete: boolean;
  /** Host-only UTC milliseconds for accepted, session-linked activity. */
  onObservation?(day: string, session: string, timestamp: number): void;
}

/** The host binds each provider independently. Never join projects by their display labels. */
export interface ProjectHistoryInput {
  timeZone: string;
  asOfDay: string;
  claude?: ClaudeSource;
  codex?: CodexSource;
  antigravity?: AntigravitySource;
}

function* readClaude({ projectPath, records, complete, onObservation }: ClaudeSource, zone: string, asOf: string) {
  const index = new SourceDays('claude', asOf);
  if (!/^(?:\/|[A-Za-z]:[\\/])/.test(projectPath) ||
      /(?:^|[\\/])\.{1,2}(?:[\\/]|$)|[\x00-\x1f]/.test(projectPath)) {
    index.issues.add('unresolved-project');
    return index;
  }
  if (!complete) index.issues.add('index-incomplete');
  // Identical instants are common in grouped records. Never reuse a conversion
  // across zones, clock offsets or snapshots, and bound memory on unique streams.
  const instants = new Map<string, { day: string; ms: number }>();
  const validDates = new Set<string>();
  let processed = 0;
  for (const row of records) {
    if (++processed % HISTORY_BATCH_SIZE === 0) yield;
    if (row._isUserPrompt || row.isApiErrorMessage || (row._observedCwd ?? row._projectPath) !== projectPath) continue;
    // Indexed rows carry their encoded directory. Only a per-usage observation
    // can override it. Callers may also supply pre-bound rows without that field.
    if (row._projectDirEncoded && !row._observedCwd) {
      index.issues.add('directory-hint');
      continue;
    }
    const { usage, model } = row.message;
    if (model === '<synthetic>' || !usage) continue;
    const counts = normalizeClaudeNativeUsage(usage);
    const parts = [counts.input_tokens, counts.output_tokens,
      counts.cache_creation_input_tokens ?? 0, counts.cache_read_input_tokens ?? 0];
    if (!parts.every(validCount)) {
      index.issues.add('invalid-usage');
      continue;
    }
    if (parts.some(count => count > 0)) {
      let instant = instants.get(row.timestamp);
      if (!instant) {
        // Date alone and local-time strings depend on the host. Date.parse
        // also silently moves an impossible February day into March.
        const datePart = row.timestamp.slice(0, 10);
        if (!/^.{10}T(?:[01]\d|2[0-3]):\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/.test(row.timestamp)
            || (!validDates.has(datePart) && !isDay(datePart))) {
          index.issues.add('invalid-day');
          continue;
        }
        if (validDates.size < 4096) validDates.add(datePart);
        const date = new Date(row.timestamp);
        instant = { day: dayKeyInZone(date, zone), ms: date.getTime() };
        if (instants.size === 4096) instants.clear();
        instants.set(row.timestamp, instant);
      }
      const { day, ms } = instant;
      const linked = index.observe(day, row._sessionId, [model ?? 'unknown'], counts.input_tokens, counts.output_tokens);
      if (linked && row._sessionId) onObservation?.(day, row._sessionId, ms);
    }
  }
  return index;
}

/** Callers can yield to the host and stop iteration between batches. No partial result is published. */
export function* projectHistorySteps(input: ProjectHistoryInput) {
  const { asOfDay, claude } = input;
  if (!isDay(asOfDay)) throw new RangeError('Invalid project history cutoff');
  const zone = resolveTimeZone(input.timeZone);
  const indexes: SourceDays[] = [];
  if (claude) indexes.push(yield* readClaude(claude, zone, asOfDay));
  if (input.codex) indexes.push(yield* readCodex(input.codex, zone, asOfDay));
  if (input.antigravity) indexes.push(yield* readAntigravity(input.antigravity, zone, asOfDay));
  return timeline(zone, asOfDay, indexes);
}

export function buildProjectHistory(input: ProjectHistoryInput) {
  const steps = projectHistorySteps(input);
  let next = steps.next();
  while (!next.done) next = steps.next();
  return next.value;
}
