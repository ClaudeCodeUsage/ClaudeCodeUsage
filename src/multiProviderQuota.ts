import { buildCodexLimitViews } from './providers/codex/codexLimits';
import type { ProviderLimitSnapshot } from './providers/providerTypes';
import { normalizeQuotaWindows, quotaWindowPeriodMs } from './quotaWindows';
import type { ClaudeApiUsageResponse } from './types';

type QuotaInput =
  | { provider: 'claude'; usage: ClaudeApiUsageResponse | null }
  | { provider: 'codex'; limit: ProviderLimitSnapshot | null }
  | { provider: 'antigravity'; limits: readonly ProviderLimitSnapshot[]; limit: ProviderLimitSnapshot | null };

interface QuotaReading {
  usedPercent: number;
  resetsAt?: number;
  groupLabel?: string;
}

function validPercent(value: number | undefined): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 100;
}

function observed(snapshot: ProviderLimitSnapshot): boolean {
  return Number.isFinite(snapshot.observedAt) && snapshot.observedAt > 0 &&
    (snapshot.confidence === 'exact' || snapshot.confidence === 'last-observed');
}

function reading(usedPercent: number | undefined, resetsAt: number | undefined, now: number): QuotaReading | undefined {
  if (!validPercent(usedPercent)) return undefined;
  if (resetsAt === undefined) return { usedPercent };
  if (!Number.isFinite(resetsAt) || resetsAt <= now || !Number.isFinite(new Date(resetsAt).getTime())) return undefined;
  return { usedPercent, resetsAt };
}

function claudeQuota(
  usage: ClaudeApiUsageResponse | null, kind: 'session' | 'weekly_all', now: number,
): QuotaReading | undefined {
  if (!usage) return undefined;
  // Follow the normalizer's generic/legacy precedence, but check the raw
  // percentage first. The detailed quota UI converts missing numbers to zero.
  const limits = usage.limits;
  if (limits && (!Array.isArray(limits) || limits.some((entry) => !entry))) return undefined;
  if (limits?.length && normalizeQuotaWindows({ limits }).length) {
    const matches = limits.filter((entry) => entry.kind === kind);
    if (matches.length !== 1) return undefined;
    const { percent, resets_at, scope } = matches[0];
    if (scope?.model || scope?.surface) return undefined;
    return reading(percent, resets_at == null ? undefined : Date.parse(resets_at), now);
  }
  const legacy = kind === 'weekly_all' ? usage.seven_day : usage.five_hour;
  return legacy ? reading(legacy.utilization, legacy.resets_at == null ? undefined : Date.parse(legacy.resets_at), now)
    : undefined;
}

/** Select an observed percentage for this exact duration, independent of the single-provider bar's fallback. */
export function multiProviderQuota(
  input: QuotaInput, metric: 'weekly' | 'fiveHour', now: number,
): QuotaReading | undefined {
  if (!Number.isFinite(now)) return undefined;
  const kind = metric === 'weekly' ? 'weekly_all' : 'session';
  if (input.provider === 'claude') return claudeQuota(input.usage, kind, now);

  const minutes = quotaWindowPeriodMs(kind) / 60_000;
  if (input.provider === 'codex') {
    const { limit } = input;
    if (!limit || limit.provider !== 'codex' || limit.source !== 'local-log' || !observed(limit)) return undefined;
    // As in codexQuotaHistory, a model-specific ID outranks a generic display name.
    const series = limit.limitId?.trim() || limit.limitName?.trim();
    if (series && series.toLowerCase() !== 'codex') return undefined;
    // buildCodexLimitViews enforces a future reset but clamps invalid percentages.
    const windows = limit.windows.filter((w) => w.windowMinutes === minutes && validPercent(w.usedPercent));
    const live = buildCodexLimitViews([{ ...limit, windows }], now).filter((w) => w.state === 'current');
    return live.length === 1 ? reading(live[0].usedPercent, live[0].resetsAt, now) : undefined;
  }

  // Match the CLI's highest-utilization rule within this duration only.
  // A saturated five-hour pool must not decide which weekly pool is shown.
  const groups = input.limits.length ? input.limits : input.limit ? [input.limit] : [];
  let selected: QuotaReading | undefined;
  for (const group of groups) {
    if (group.provider !== 'antigravity' || group.source !== 'cli-usage' || !observed(group)) continue;
    for (const window of group.windows) {
      if (window.windowMinutes !== minutes) continue;
      const current = reading(window.usedPercent, window.resetsAt, now);
      if (!current || (selected && selected.usedPercent >= current.usedPercent)) continue;
      const groupLabel = group.limitName?.trim();
      selected = groupLabel ? { ...current, groupLabel } : current;
    }
  }
  return selected;
}
