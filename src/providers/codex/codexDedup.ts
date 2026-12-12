import type { ProviderTokenCounts } from '../providerTypes';
import type { CodexFileContribution } from './codexIndex';

export interface CodexDeduplication {
  canonicalFileKeys: Set<string>;
  exactDuplicateFileKeys: Set<string>;
  ambiguousSessionGroups: number;
  paginatedSessionGroups: number;
  ambiguousSessionKeys: Set<string>;
}

interface CodexDeduplicationCandidate {
  recordKey: string;
  contribution: CodexFileContribution;
}

type StableNumber = number | null;

function stableNumber(value: number | undefined): StableNumber {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function tokenSignature(tokens: ProviderTokenCounts): StableNumber[] {
  return [
    stableNumber(tokens.inputTotal),
    stableNumber(tokens.cachedInput),
    stableNumber(tokens.cacheWriteInput),
    stableNumber(tokens.outputTotal),
    stableNumber(tokens.reasoningOutput),
    stableNumber(tokens.sourceTotal),
  ];
}

function bucketSignature(
  buckets: Record<string, ProviderTokenCounts>,
): Array<[string, StableNumber[]]> {
  return Object.entries(buckets)
    .sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0)
    .map(([key, tokens]) => [key, tokenSignature(tokens)]);
}

function structuralSignature(structural: {
  patchCalls: number;
  toolCalls: number;
  postPatchToolCalls: number;
  compactCount: number;
  taskCompleteCount: number;
}): StableNumber[] {
  return [
    stableNumber(structural.patchCalls),
    stableNumber(structural.toolCalls),
    stableNumber(structural.postPatchToolCalls),
    stableNumber(structural.compactCount),
    stableNumber(structural.taskCompleteCount),
  ];
}

function contributionSignature(contribution: CodexFileContribution): string {
  const { aggregate } = contribution;
  const { session, structural } = aggregate;
  return JSON.stringify([
    tokenSignature(aggregate.total),
    bucketSignature(aggregate.byDay),
    bucketSignature(aggregate.byModel),
    bucketSignature(aggregate.byEffort),
    session.parentSessionKey ?? null,
    session.projectKey ?? null,
    session.role,
    stableNumber(session.startedAt),
    stableNumber(session.endedAt),
    structuralSignature(structural),
  ]);
}

function isVerified(contribution: CodexFileContribution): boolean {
  return (
    (contribution.compression !== 'zstd' || contribution.compressionVerified === true) &&
    contribution.offset === contribution.size &&
    !contribution.discardingOversizedLine
  );
}

function compareCanonicalPreference(
  left: CodexDeduplicationCandidate,
  right: CodexDeduplicationCandidate,
): number {
  const leftRank = left.contribution.sourceArea === 'sessions' ? 0 : 1;
  const rightRank = right.contribution.sourceArea === 'sessions' ? 0 : 1;
  if (leftRank !== rightRank) {
    return leftRank - rightRank;
  }
  return left.recordKey < right.recordKey
    ? -1
    : left.recordKey > right.recordKey
      ? 1
      : 0;
}

function isPositiveSafeInt(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value > 0;
}

function classifyValidPaginatedGroup(
  sessionKey: string,
  group: readonly CodexDeduplicationCandidate[],
): {
  exactDuplicates: string[];
} | null {
  const allHavePageKey = group.every((candidate) => {
    const p = candidate.contribution.aggregate.session.pagination;
    return p?.mode === 'paginated' && typeof p.pageKey === 'string' && p.pageKey.length > 0;
  });
  if (allHavePageKey) {
    const pageBuckets = new Map<string, CodexDeduplicationCandidate[]>();
    for (const candidate of group) {
      const p = candidate.contribution.aggregate.session.pagination!;
      const pageKey = p.pageKey!;
      const hasAnyBase =
        p.baseThreadKey !== undefined ||
        p.endOrdinalExclusive !== undefined ||
        p.endByteOffset !== undefined;
      if (hasAnyBase) {
        if (
          !p.baseThreadKey ||
          p.baseThreadKey === pageKey ||
          !isPositiveSafeInt(p.endOrdinalExclusive) ||
          !isPositiveSafeInt(p.endByteOffset)
        ) {
          return null;
        }
      }
      const list = pageBuckets.get(pageKey) ?? [];
      list.push(candidate);
      pageBuckets.set(pageKey, list);
    }
    if (pageBuckets.size < 2) {
      return null;
    }
    const exactDuplicates: string[] = [];
    let expectedRole: string | undefined;
    let expectedParent: string | undefined;
    for (const candidates of pageBuckets.values()) {
      const ordered = [...candidates].sort(compareCanonicalPreference);
      const canonical = ordered[0];
      const role = canonical.contribution.aggregate.session.role;
      const parent = canonical.contribution.aggregate.session.parentSessionKey ?? '';
      if (expectedRole === undefined) {
        expectedRole = role;
        expectedParent = parent;
      } else if (role !== expectedRole || parent !== expectedParent) {
        return null;
      }
      if (ordered.length > 1) {
        if (!isVerified(canonical.contribution)) {
          return null;
        }
        const sig = contributionSignature(canonical.contribution);
        for (let i = 1; i < ordered.length; i += 1) {
          const dup = ordered[i];
          if (
            dup.contribution.sourceArea === canonical.contribution.sourceArea ||
            !isVerified(dup.contribution) ||
            contributionSignature(dup.contribution) !== sig
          ) {
            return null;
          }
          exactDuplicates.push(dup.recordKey);
        }
      }
    }
    return { exactDuplicates };
  }

  interface SegmentBucket {
    key: string;
    endOrdinalExclusive: number;
    endByteOffset: number;
    paginated: boolean;
    candidates: CodexDeduplicationCandidate[];
  }
  const buckets = new Map<string, SegmentBucket>();
  for (const candidate of group) {
    const p = candidate.contribution.aggregate.session.pagination;
    let bucketKey: string;
    let ord = 0;
    let off = 0;
    let paginated = false;
    if (!p) {
      bucketKey = 'head';
    } else {
      if (
        p.mode !== 'paginated' ||
        p.baseThreadKey !== sessionKey ||
        !isPositiveSafeInt(p.endOrdinalExclusive) ||
        !isPositiveSafeInt(p.endByteOffset)
      ) {
        return null;
      }
      ord = p.endOrdinalExclusive;
      off = p.endByteOffset;
      paginated = true;
      bucketKey = `${ord}:${off}`;
    }
    const existing = buckets.get(bucketKey);
    if (existing) {
      existing.candidates.push(candidate);
    } else {
      buckets.set(bucketKey, {
        key: bucketKey,
        endOrdinalExclusive: ord,
        endByteOffset: off,
        paginated,
        candidates: [candidate],
      });
    }
  }

  const ordered = [...buckets.values()].sort((a, b) =>
    a.endOrdinalExclusive - b.endOrdinalExclusive ||
    a.endByteOffset - b.endByteOffset,
  );
  if (ordered.length < 2 || !ordered.some((segment) => segment.paginated)) {
    return null;
  }

  const exactDuplicates: string[] = [];
  let expectedRole: string | undefined;
  let expectedParent: string | undefined;
  for (let index = 0; index < ordered.length; index += 1) {
    const segment = ordered[index];
    if (index > 0) {
      const prev = ordered[index - 1];
      if (
        segment.endOrdinalExclusive <= prev.endOrdinalExclusive ||
        segment.endByteOffset <= prev.endByteOffset
      ) {
        return null;
      }
    }
    const candidates = [...segment.candidates].sort(compareCanonicalPreference);
    const canonical = candidates[0];
    const role = canonical.contribution.aggregate.session.role;
    const parent = canonical.contribution.aggregate.session.parentSessionKey ?? '';
    if (expectedRole === undefined) {
      expectedRole = role;
      expectedParent = parent;
    } else if (role !== expectedRole || parent !== expectedParent) {
      return null;
    }
    if (candidates.length > 1) {
      if (!isVerified(canonical.contribution)) {
        return null;
      }
      const sig = contributionSignature(canonical.contribution);
      for (let i = 1; i < candidates.length; i += 1) {
        const dup = candidates[i];
        if (
          dup.contribution.sourceArea === canonical.contribution.sourceArea ||
          !isVerified(dup.contribution) ||
          contributionSignature(dup.contribution) !== sig
        ) {
          return null;
        }
        exactDuplicates.push(dup.recordKey);
      }
    }
  }
  return { exactDuplicates };
}

export function classifyCodexSessionDuplicates(
  files: Readonly<Record<string, CodexFileContribution>>,
): CodexDeduplication {
  const canonicalFileKeys = new Set(Object.keys(files));
  const exactDuplicateFileKeys = new Set<string>();
  const groups = new Map<string, CodexDeduplicationCandidate[]>();

  for (const [recordKey, contribution] of Object.entries(files)) {
    const sessionKey = contribution.aggregate.session.sessionKey;
    if (!sessionKey) {
      continue;
    }
    const group = groups.get(sessionKey) ?? [];
    group.push({ recordKey, contribution });
    groups.set(sessionKey, group);
  }

  let ambiguousSessionGroups = 0;
  let paginatedSessionGroups = 0;
  const ambiguousSessionKeys = new Set<string>();
  for (const [sessionKey, group] of groups.entries()) {
    if (group.length === 1) {
      continue;
    }
    const active = group.filter(
      (candidate) => candidate.contribution.sourceArea === 'sessions',
    );
    const archive = group.filter(
      (candidate) => candidate.contribution.sourceArea === 'archive',
    );
    if (
      group.length === 2 &&
      active.length === 1 &&
      archive.length === 1 &&
      isVerified(active[0].contribution) &&
      isVerified(archive[0].contribution) &&
      contributionSignature(active[0].contribution) ===
        contributionSignature(archive[0].contribution)
    ) {
      canonicalFileKeys.delete(archive[0].recordKey);
      exactDuplicateFileKeys.add(archive[0].recordKey);
      continue;
    }
    const paginated = classifyValidPaginatedGroup(sessionKey, group);
    if (paginated) {
      for (const dupKey of paginated.exactDuplicates) {
        canonicalFileKeys.delete(dupKey);
        exactDuplicateFileKeys.add(dupKey);
      }
      paginatedSessionGroups += 1;
      continue;
    }
    ambiguousSessionGroups += 1;
    ambiguousSessionKeys.add(sessionKey);
  }

  return {
    canonicalFileKeys,
    exactDuplicateFileKeys,
    ambiguousSessionGroups,
    paginatedSessionGroups,
    ambiguousSessionKeys,
  };
}
