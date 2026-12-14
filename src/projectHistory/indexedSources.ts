import { dayKeyInZone } from '../dateKeys';
import type { ProviderTokenCounts } from '../providers/providerTypes';
import { isProjectDigest } from '../providers/antigravity/antigravityProjectMatch';
import type { AntigravityProviderSnapshot } from '../providers/antigravity/antigravityUsage';
import {
  NEUTRAL_CODEX_PROJECT_KEY, NEUTRAL_CODEX_SESSION_KEY, parsePseudonymousIdentityKey,
} from '../providers/codex/codexIdentity';
import { CODEX_PERIOD_LINEAGE_VERSION, codexPeriodFitsAggregate } from '../providers/codex/codexPeriodIndex';
import type { CodexProviderSnapshot } from '../providers/codex/codexProvider';
import { HISTORY_BATCH_SIZE, isDay, SourceDays, validCount } from './timeline';

export interface CodexSource {
  projectKey: string;
  /** Canonical, lineage-filtered provider files before dashboard display limits. */
  snapshot: Pick<CodexProviderSnapshot, 'files' | 'coverage' | 'currentManifestVerified'>;
}

export interface AntigravitySource {
  projectKey: string;
  snapshot: Pick<AntigravityProviderSnapshot, 'index' | 'projectLabels'>;
}

function valid(tokens: ProviderTokenCounts): boolean {
  return !!tokens && validCount(tokens.inputTotal) && validCount(tokens.outputTotal);
}

/** A partial partition is still useful. An inflated one cannot prove which dates to keep. */
function usablePartition(index: SourceDays, total: ProviderTokenCounts, parts: ProviderTokenCounts[]): boolean {
  let input = 0, output = 0;
  for (const part of parts) {
    if (!valid(part)) {
      index.issues.add('invalid-usage');
      return false;
    }
    input += part.inputTotal;
    output += part.outputTotal;
  }
  if (!valid(total) || input > total.inputTotal || output > total.outputTotal) {
    index.issues.add('invalid-usage');
    return false;
  }
  if (input !== total.inputTotal || output !== total.outputTotal) index.issues.add('partial-period');
  return true;
}

/** Cached input and reasoning are subsets. Only presence matters here. */
function addBucket(
  index: SourceDays, day: string, session: string | undefined,
  total: ProviderTokenCounts, byModel: Record<string, ProviderTokenCounts>,
): void {
  if (!valid(total)) {
    index.issues.add('invalid-usage');
    return;
  }
  if (!total.inputTotal && !total.outputTotal) return;
  const models: string[] = [];
  let input = 0, output = 0;
  for (const [model, part] of Object.entries(byModel ?? {})) {
    if (!valid(part)) {
      index.issues.add('invalid-usage');
      continue;
    }
    input += part.inputTotal;
    output += part.outputTotal;
    if (part.inputTotal || part.outputTotal) models.push(model);
  }
  if (input > total.inputTotal || output > total.outputTotal) models.length = 0;
  if (input !== total.inputTotal || output !== total.outputTotal) index.issues.add('unknown-model');
  index.observe(day, session, models, total.inputTotal, total.outputTotal);
}

export function* readCodex({ projectKey, snapshot }: CodexSource, zone: string, asOf: string) {
  const index = new SourceDays('codex', asOf);
  if (!parsePseudonymousIdentityKey(projectKey) || projectKey === NEUTRAL_CODEX_PROJECT_KEY) {
    index.issues.add('unresolved-project');
    return index;
  }
  const { coverage } = snapshot;
  if (!snapshot.currentManifestVerified || !coverage.complete || !coverage.identity.complete ||
      coverage.identity.ambiguousSessionGroups || !coverage.period.allTime.complete) {
    index.issues.add('index-incomplete');
  }
  let processed = 0;
  for (const file of snapshot.files) {
    if (++processed % HISTORY_BATCH_SIZE === 0) yield;
    if (file.session.projectKey !== projectKey) continue;
    const { period, total } = file;
    if (!valid(total)) {
      index.issues.add('invalid-usage');
      continue;
    }
    if (!total.inputTotal && !total.outputTotal) continue;
    const key = parsePseudonymousIdentityKey(file.session.sessionKey);
    const session = key === NEUTRAL_CODEX_SESSION_KEY ? undefined : key;
    if (period && period.timeZone === zone && coverage.period.timeZone === zone &&
        (period.lineageVersion === undefined || period.lineageVersion === CODEX_PERIOD_LINEAGE_VERSION) &&
        codexPeriodFitsAggregate(period, total)) {
      if (!usablePartition(index, total, Object.values(period.days).map(slice => slice.total))) continue;
      for (const [day, slice] of Object.entries(period.days)) {
        if (++processed % HISTORY_BATCH_SIZE === 0) yield;
        addBucket(index, day, session, slice.total, slice.byModel);
      }
      continue;
    }
    // byDay is UTC. It has no day/model join, even for apparently single-model files.
    index.issues.add('partial-period');
    if (zone === 'UTC' && usablePartition(index, total, Object.values(file.byDay))) {
      for (const [day, counts] of Object.entries(file.byDay)) {
        if (++processed % HISTORY_BATCH_SIZE === 0) yield;
        addBucket(index, day, session, counts, {});
      }
    }
  }
  return index;
}

function localDay(index: SourceDays, utc: string, hourly: boolean, zone: string): string | undefined {
  if (!isDay(utc.slice(0, 10)) || (hourly ? !/^.{10}T(?:[01]\d|2[0-3])$/.test(utc) : utc.length !== 10)) {
    index.issues.add('invalid-day');
    return;
  }
  const start = Date.parse(utc + (hourly ? ':00:00Z' : 'T00:00:00Z'));
  const day = dayKeyInZone(new Date(start), zone);
  const end = start + (hourly ? 3_600_000 : 86_400_000) - 1;
  if (dayKeyInZone(new Date(end), zone) !== day) {
    index.issues.add('ambiguous-day');
    return;
  }
  return day;
}

export function* readAntigravity({ projectKey, snapshot }: AntigravitySource, zone: string, asOf: string) {
  const index = new SourceDays('antigravity', asOf);
  const { projectLabels } = snapshot;
  if (!isProjectDigest(projectKey) || !projectLabels) {
    index.issues.add('unresolved-project');
    return index;
  }
  if (!snapshot.index.coverage.complete) index.issues.add('index-incomplete');
  let processed = 0;
  for (const [fileKey, label] of projectLabels) {
    if (++processed % HISTORY_BATCH_SIZE === 0) yield;
    if (label.key !== projectKey) continue;
    const file = snapshot.index.files[fileKey];
    if (!file || file.fileKey !== fileKey || file.projectKey !== projectKey || file.qualityFlags['stale-file']) {
      index.issues.add('unresolved-project');
      continue;
    }
    if (file.hadTruncation || file.byteOffset < file.size ||
        ['invalid-event-timestamp', 'invalid-token-count', 'invalid-json', 'oversized-jsonl-line']
          .some(flag => file.qualityFlags[flag] > 0)) index.issues.add('index-incomplete');
    // The index spills the entire file from hours to days at its distinct-hour cap.
    const hourly = !file.utcDays;
    const buckets = file.utcDays ?? file.utcHours;
    if (!usablePartition(index, file.total, Object.values(buckets).map(bucket => bucket?.tokens))) continue;
    for (const [utc, bucket] of Object.entries(buckets)) {
      if (++processed % HISTORY_BATCH_SIZE === 0) yield;
      const day = localDay(index, utc, hourly, zone);
      if (day) addBucket(index, day, fileKey, bucket.tokens, bucket.models);
    }
  }
  return index;
}
