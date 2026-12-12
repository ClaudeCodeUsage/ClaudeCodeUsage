import type { QuotaWindow } from './quotaWindows';

export interface ClaudeFiveHourSample {
  observedAt: number;
  usedPercent: number;
  resetAt: number;
}

export type ClaudeFiveHourBurnBasis =
  | 'recent-window'
  | 'window-average'
  | 'exhausted'
  | 'insufficient-sample';

export interface ClaudeFiveHourBurnEstimate {
  status: 'projected-hit' | 'projected-safe' | 'exhausted' | 'idle' | 'insufficient-sample';
  usedPercent: number;
  resetAt: number;
  remainingWindowMs: number;
  projectedSecondsToCap?: number;
  projectedHitAt?: number;
  burnRatePerHour?: number;
  projectedEndPercent?: number;
  basis: ClaudeFiveHourBurnBasis;
  sampleCount: number;
}

const FIVE_HOURS_MS = 5 * 60 * 60 * 1000;
const MIN_RECENT_SAMPLE_AGE_MS = 5 * 60 * 1000;
const MAX_RECENT_SAMPLE_AGE_MS = 60 * 60 * 1000;
const MIN_AVERAGE_ELAPSED_MS = 15 * 60 * 1000;
const RESET_MATCH_TOLERANCE_MS = 120 * 1000;

/** Append a 5h observation to an in-memory ring buffer, deduplicating identical timestamps. */
export function appendClaudeFiveHourSample(
  history: readonly ClaudeFiveHourSample[],
  sample: ClaudeFiveHourSample,
  maxEntries: number = 32,
): ClaudeFiveHourSample[] {
  if (!Number.isFinite(sample.observedAt) || !Number.isFinite(sample.usedPercent) || !Number.isFinite(sample.resetAt)) {
    return [...history];
  }
  const filtered = history.filter((entry) =>
    entry.observedAt !== sample.observedAt &&
    Math.abs(entry.resetAt - sample.resetAt) <= RESET_MATCH_TOLERANCE_MS,
  );
  filtered.push({
    observedAt: sample.observedAt,
    usedPercent: Math.max(0, Math.min(100, sample.usedPercent)),
    resetAt: sample.resetAt,
  });
  filtered.sort((a, b) => a.observedAt - b.observedAt);
  if (filtered.length > maxEntries) {
    return filtered.slice(filtered.length - maxEntries);
  }
  return filtered;
}

/**
 * Pure 5h hit-wall countdown estimator. Uses same-window observations from the
 * past 5–60 min when delta >= 1%; falls back to elapsed window average when
 * elapsed >= 15 min and utilization >= 5%. Never persists to disk.
 */
export function computeClaudeFiveHourBurn(input: {
  current: QuotaWindow | null | undefined;
  history?: readonly ClaudeFiveHourSample[];
  now?: number;
}): ClaudeFiveHourBurnEstimate | null {
  const { current, history = [], now = Date.now() } = input;
  if (!current || current.kind !== 'session' || !current.resetsAt) {
    return null;
  }
  const resetAt = Date.parse(current.resetsAt);
  if (!Number.isFinite(resetAt) || resetAt <= now) {
    return null;
  }
  const remainingWindowMs = Math.max(0, resetAt - now);
  const usedPercent = Math.max(0, Math.min(100, current.utilization));
  const sameWindow = history
    .filter((s) =>
      Number.isFinite(s.observedAt) &&
      s.observedAt < now &&
      Math.abs(s.resetAt - resetAt) <= RESET_MATCH_TOLERANCE_MS,
    )
    .sort((a, b) => a.observedAt - b.observedAt);

  if (usedPercent >= 100) {
    return {
      status: 'exhausted',
      usedPercent: 100,
      resetAt,
      remainingWindowMs,
      projectedSecondsToCap: 0,
      projectedHitAt: now,
      basis: 'exhausted',
      sampleCount: sameWindow.length,
    };
  }

  // Prefer the oldest same-window observation inside the 5–60 min band for stability.
  const recentCandidate = sameWindow.find((s) => {
    const age = now - s.observedAt;
    return age >= MIN_RECENT_SAMPLE_AGE_MS && age <= MAX_RECENT_SAMPLE_AGE_MS && usedPercent - s.usedPercent >= 1;
  });
  if (recentCandidate) {
    const elapsedMs = now - recentCandidate.observedAt;
    const deltaPct = usedPercent - recentCandidate.usedPercent;
    const pctPerMs = deltaPct / elapsedMs;
    const burnRatePerHour = pctPerMs * 3_600_000;
    const msToCap = (100 - usedPercent) / pctPerMs;
    const projectedEndPercent = Math.min(100, usedPercent + pctPerMs * remainingWindowMs);
    return {
      status: msToCap <= remainingWindowMs ? 'projected-hit' : 'projected-safe',
      usedPercent,
      resetAt,
      remainingWindowMs,
      projectedSecondsToCap: Math.max(0, Math.round(msToCap / 1000)),
      projectedHitAt: Math.round(now + msToCap),
      burnRatePerHour,
      projectedEndPercent,
      basis: 'recent-window',
      sampleCount: sameWindow.length,
    };
  }

  const windowStart = resetAt - FIVE_HOURS_MS;
  const elapsedWindowMs = now - windowStart;
  if (elapsedWindowMs >= MIN_AVERAGE_ELAPSED_MS && usedPercent >= 5) {
    const pctPerMs = usedPercent / elapsedWindowMs;
    const burnRatePerHour = pctPerMs * 3_600_000;
    const msToCap = (100 - usedPercent) / pctPerMs;
    const projectedEndPercent = Math.min(100, usedPercent + pctPerMs * remainingWindowMs);
    return {
      status: msToCap <= remainingWindowMs ? 'projected-hit' : 'projected-safe',
      usedPercent,
      resetAt,
      remainingWindowMs,
      projectedSecondsToCap: Math.max(0, Math.round(msToCap / 1000)),
      projectedHitAt: Math.round(now + msToCap),
      burnRatePerHour,
      projectedEndPercent,
      basis: 'window-average',
      sampleCount: sameWindow.length,
    };
  }

  return {
    status: usedPercent <= 0 ? 'idle' : 'insufficient-sample',
    usedPercent,
    resetAt,
    remainingWindowMs,
    basis: 'insufficient-sample',
    sampleCount: sameWindow.length,
  };
}
