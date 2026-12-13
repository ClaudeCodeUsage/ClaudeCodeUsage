import { readBatches } from './batches';
import type { ClaudeUsageIndex } from '../claudeIncrementalIndex';
import { ClaudeDataLoader } from '../dataLoader';
import { dayKeyInZone } from '../dateKeys';
import { projectHistorySteps, type ProjectHistoryInput } from '../projectHistory';
import { HISTORY_BATCH_SIZE } from '../projectHistory/timeline';
import { isProjectDigest } from '../providers/antigravity/antigravityProjectMatch';
import type { AntigravityProviderSnapshot } from '../providers/antigravity/antigravityUsage';
import { NEUTRAL_CODEX_PROJECT_KEY, parsePseudonymousIdentityKey } from '../providers/codex/codexIdentity';
import { sanitizeCodexMetadataLabel } from '../providers/codex/codexMetadataLabel';
import type { CodexProviderSnapshot } from '../providers/codex/codexProvider';

export interface RecapIndexes {
  /** A stable per-snapshot resolver can supply the shared catalog's exact local binding. */
  claude?: ClaudeUsageIndex | { forRoot(root: string): ProjectHistoryInput['claude'] };
  codex?: CodexProviderSnapshot;
  antigravity?: AntigravityProviderSnapshot;
}

type Provider = 'codex' | 'antigravity';

// Yield one slot per file so even a scan of entirely unbound projects can stop.
function* candidates(indexes: RecapIndexes, provider: Provider) {
  if (provider === 'codex') {
    for (const { session } of indexes.codex?.files ?? []) {
      const key = parsePseudonymousIdentityKey(session.projectKey);
      yield key && key !== NEUTRAL_CODEX_PROJECT_KEY
        ? { key, name: session.projectName ?? session.projectDirectoryName } : undefined;
    }
  } else if (indexes.antigravity?.projectLabels) {
    const { index, projectLabels } = indexes.antigravity;
    for (const [fileKey, label] of projectLabels) {
      const file = index.files[fileKey];
      yield isProjectDigest(label.key) && file?.fileKey === fileKey &&
        file.projectKey === label.key && !file.qualityFlags['stale-file'] ? label : undefined;
    }
  }
}

// Only one-to-one mappings can be chosen without exposing a path or a key.
function* choices(indexes: RecapIndexes, provider: Provider) {
  const names = new Map<string, string | null>();
  const owners = new Map<string, string | null>();
  let processed = 0;
  for (const candidate of candidates(indexes, provider)) {
    if (++processed % HISTORY_BATCH_SIZE === 0) yield;
    if (!candidate) continue;
    const { key, name } = candidate;
    if (typeof name !== 'string') continue;
    const label = sanitizeCodexMetadataLabel(name.normalize('NFKC'))?.replace(/ +/g, ' ');
    // Exclude short Git hashes, embedded digests and long opaque identifiers as well.
    if (!label || /^unknown$|(?:^|[^a-z0-9])[a-f0-9]{7,}(?:$|[^a-z0-9])|[a-f0-9]{12,}|[a-z0-9]{24}/i.test(label)) continue;
    // Antigravity numbers duplicate basenames. The suffix cannot establish which folder is correct.
    const identity = label.toLowerCase();
    const base = provider === 'antigravity' ? identity.replace(/ \(\d+\)$/, '') : identity;
    owners.set(base, base !== identity || (owners.has(base) && owners.get(base) !== key) ? null : key);
    names.set(key, names.has(key) && names.get(key) !== label ? null : label);
  }
  const options: { key: string; label: string }[] = [];
  for (const [key, label] of names) {
    if (++processed % HISTORY_BATCH_SIZE === 0) yield;
    if (label && owners.get(label.toLowerCase()) === key) options.push({ key, label });
  }
  return options.sort((a, b) => a.label.localeCompare(b.label));
}

/** Host-only snapshots. Skipping leaves a tool unbound, cancelling discards the entire selection. */
export async function selectProjects(
  indexes: RecapIndexes, pick: (provider: Provider, labels: string[]) => Promise<number | undefined>,
  stillCurrent: () => boolean = () => true,
) {
  const selectedProjects: { provider: Provider; key: string; label: string }[] = [];
  for (const provider of ['codex', 'antigravity'] as const) {
    const options = await readBatches(choices(indexes, provider), stillCurrent);
    if (!options || !stillCurrent()) return;
    if (!options.length) continue;
    const selected = await pick(provider, options.map(item => item.label));
    if (!stillCurrent()) return;
    if (selected === -1) continue;
    if (selected === undefined || !Number.isInteger(selected) || !options[selected]) return;
    selectedProjects.push({ provider, ...options[selected] });
  }
  return selectedProjects;
}

type Selection = NonNullable<Awaited<ReturnType<typeof selectProjects>>>;

function* activitySteps(indexes: RecapIndexes, root: string, zone: string, now: number, projects: Selection) {
  const input: ProjectHistoryInput = { timeZone: zone, asOfDay: dayKeyInZone(new Date(now), zone) };
  for (const { provider, key: projectKey, label } of projects) {
    const options = yield* choices(indexes, provider);
    if (!options.some(item => item.key === projectKey && item.label === label)) return;
    if (provider === 'codex' && indexes.codex) input.codex = { projectKey, snapshot: indexes.codex };
    if (provider === 'antigravity' && indexes.antigravity) {
      input.antigravity = { projectKey, snapshot: indexes.antigravity };
    }
  }

  const { claude } = indexes;
  if (claude && 'forRoot' in claude) {
    // A per-row working directory can differ from the folder used to group a
    // restored snapshot. Never prefilter a catalog result or copy its records.
    const binding = claude.forRoot(root);
    if (binding && binding.projectPath !== root) return;
    // Deliberately omit the optional session-navigation callback.
    if (binding) input.claude = { projectPath: root, records: binding.records, complete: binding.complete };
  } else if (claude) {
    // These two buckets are disjoint. A restored directory hint can group two
    // folders together, but only each row's own evidence can identify its root.
    const records = [];
    let processed = 0;
    const groups = [claude.visibleKeysByProject.get(ClaudeDataLoader.normalizePath(root)),
      claude.visibleKeysByAlternateCwd.get(root)];
    for (const keys of groups) {
      if (!keys) continue;
      for (const key of keys) {
        if (++processed % HISTORY_BATCH_SIZE === 0) yield;
        const record = claude.visibleRecords.get(key);
        if (record && (record._observedCwd ?? record._projectPath) === root) records.push(record);
      }
    }
    if (records.length) input.claude = { projectPath: root, records, complete: false };
  }
  return yield* projectHistorySteps(input);
}

/** A new snapshot may have identical evidence. Recheck bindings and materialize only the selected project. */
export async function indexedActivity(
  indexes: RecapIndexes, root: string, zone: string, now: number, projects: Selection,
  stillCurrent: () => boolean = () => true,
) {
  return readBatches(activitySteps(indexes, root, zone, now, projects), stillCurrent);
}
