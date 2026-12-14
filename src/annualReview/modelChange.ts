import { antigravityAchievementFamily, claudeAchievementFamily } from '../achievementModels';
import type { ClaudeApiHeatmapDailyRow } from '../apiHeatmapDaily';
import type { AntigravityDailyUsageView } from '../providers/antigravity/antigravityUsage';

type Family = NonNullable<ReturnType<typeof claudeAchievementFamily | typeof antigravityAchievementFamily>>;
type Leader = { family: Family; activeDays: number };

export interface ModelChange {
  provider: 'claude' | 'antigravity';
  firstHalf: Leader;
  secondHalf: Leader;
}

function uniqueLeader(counts: Map<Family, number>): Leader | null {
  let leader: Leader | null = null;
  let highest = 0;
  for (const [family, activeDays] of counts) {
    if (activeDays === highest) leader = null;
    if (activeDays > highest) {
      highest = activeDays;
      leader = { family, activeDays };
    }
  }
  return leader;
}

// Verify attribution in the producer's original buckets. Only controlled
// family labels can leave this function, regardless of custom model names.
function families<Part>(
  totals: number[], parts: Record<string, Part>, components: (part: Part) => number[],
  classify: (model: string) => Family | null,
): Set<Family> | null {
  if (!parts || totals.some(value => !Number.isSafeInteger(value) || value < 0)) return null;
  const seen = new Set<Family>();
  for (const [name, part] of Object.entries(parts)) {
    if (!part) return null;
    const counts = components(part);
    for (const [index, value] of counts.entries()) {
      if (!Number.isSafeInteger(value) || value < 0 || value > totals[index]) return null;
      totals[index] -= value;
    }
    if (!counts.some(value => value > 0)) continue;
    const family = classify(name);
    if (!family) return null;
    seen.add(family);
  }
  return totals.every(value => value === 0) ? seen : null;
}

/** One vote per active date and family. The selected rows are date-sorted.
 * Repeated dates can disagree about model attribution even at equal cost. */
export function modelChange(
  provider: 'claude' | 'antigravity', rows: readonly (ClaudeApiHeatmapDailyRow | AntigravityDailyUsageView)[],
): ModelChange | null {
  const first = new Map<Family, number>();
  const second = new Map<Family, number>();
  let previousDay: string | undefined;
  for (const row of rows) {
    const day = 'date' in row ? row.date : row.day;
    if (previousDay === day) return null;
    previousDay = day;
    const active = 'data' in row
      ? families([row.data.totalInputTokens, row.data.totalOutputTokens,
          row.data.totalCacheCreationTokens, row.data.totalCacheReadTokens], row.data.modelBreakdown,
        part => [part.inputTokens, part.outputTokens, part.cacheCreationTokens, part.cacheReadTokens],
        claudeAchievementFamily)
      : families([row.totals.input, row.totals.output], row.models,
        part => [part.inputTotal, part.outputTotal], antigravityAchievementFamily);
    if (!active) return null;
    const counts = day.slice(5, 7) <= '06' ? first : second;
    for (const family of active) counts.set(family, (counts.get(family) ?? 0) + 1);
  }
  const firstHalf = uniqueLeader(first);
  const secondHalf = uniqueLeader(second);
  return firstHalf && secondHalf && firstHalf.family !== secondHalf.family
    ? { provider, firstHalf, secondHalf } : null;
}
