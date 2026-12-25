import type { ClaudeFiveHourBurnEstimate } from './claudeQuotaBurn';
import { dayKeyInZone, resolveTimeZone } from './dateKeys';
import type { AntigravityUsageView } from './providers/antigravity/antigravityUsage';
import type { CodexUsageView } from './providers/codex/codexUsage';
import { compactReset, type ResetCountdownFormat } from './quotaFormat';

export interface BudgetConfig {
  dailyBudgetUsd: number;
  monthlyBudgetUsd: number;
  notificationsEnabled: boolean;
}

export interface BudgetProgressInput {
  dailyBudgetUsd: number;
  monthlyBudgetUsd: number;
  dailySpentUsd: number;
  monthlySpentUsd: number;
  includesEstimatedEquivalent: boolean;
}

export type BudgetAlertLevel = 'normal' | 'warn' | 'exceeded';

export interface BudgetWindowProgress {
  kind: 'daily' | 'monthly';
  spentUsd: number;
  limitUsd: number;
  percent: number;
  level: BudgetAlertLevel;
  includesEstimatedEquivalent: boolean;
}

export interface BudgetQuotaWindowInput {
  provider: 'claude' | 'codex' | 'antigravity';
  windowKey: string;
  windowLabel: string;
  usedPercent: number;
  resetsAt?: number;
}

export interface BudgetQuotaAlertEvent {
  key: string;
  kind: 'daily-budget' | 'monthly-budget' | 'quota-window' | 'quota-eta';
  severity: 'warn' | 'critical';
  provider?: 'claude' | 'codex' | 'antigravity';
  windowLabel?: string;
  percent?: number;
  spentUsd?: number;
  limitUsd?: number;
  etaText?: string;
}

export interface EvaluateAlertsInput extends BudgetConfig {
  dailySpentUsd: number;
  monthlySpentUsd: number;
  dayKey: string;
  monthKey: string;
  now?: number;
  resetFormat?: ResetCountdownFormat;
  quotaWindows?: readonly BudgetQuotaWindowInput[];
  claudeFiveHourBurn?: ClaudeFiveHourBurnEstimate | null;
}

const MAX_FIRED_ALERT_KEYS = 64;

function finiteNonNegative(value: number): number {
  return Number.isFinite(value) && value > 0 ? value : 0;
}

/** A quota or provider update can arrive before the other providers roll over.
 * Use dated rows for both windows so an old "today" cannot fire a new alert. */
export function summarizeBudgetSpend(timeZone: string, sources: {
  claude?: readonly { date: string; data: { totalCost: number } }[];
  claudeTimeZone?: string;
  codex?: Pick<CodexUsageView, 'allTimeDaily' | 'last30DaysDaily' | 'periodCoverage'> & {
    coverage?: Pick<CodexUsageView['coverage'], 'complete'>;
  } | null;
  antigravity?: Pick<AntigravityUsageView, 'dailyForHeatmap' | 'timeZone'> & {
    coverage?: Pick<AntigravityUsageView['coverage'], 'complete'>;
  } | null;
}, now = Date.now()) {
  const zone = resolveTimeZone(timeZone);
  const dayKey = dayKeyInZone(new Date(now), zone);
  const monthKey = dayKey.slice(0, 7);
  const inZone = (sourceZone?: string) => sourceZone === undefined || resolveTimeZone(sourceZone) === zone;
  const codex = inZone(sources.codex?.periodCoverage?.timeZone) ? sources.codex : null;
  const antigravity = inZone(sources.antigravity?.timeZone) ? sources.antigravity : null;
  const daily = { spent: 0, missing: false, priced: false };
  const monthly = { ...daily };
  const codexIncomplete = Boolean(
    codex && (codex.coverage?.complete === false || codex.periodCoverage?.last30Days?.complete === false),
  );
  const antigravityIncomplete = Boolean(antigravity && antigravity.coverage?.complete === false);
  if (codexIncomplete || antigravityIncomplete) {
    daily.missing = true;
    monthly.missing = true;
  }
  function add(day: string, usd: number, priced: boolean, missing = false): void {
    if (day > dayKey || !day.startsWith(monthKey)) return;
    if (priced) monthly.spent += finiteNonNegative(usd);
    monthly.priced ||= priced;
    monthly.missing ||= missing;
    if (day === dayKey) {
      if (priced) daily.spent += finiteNonNegative(usd);
      daily.priced ||= priced;
      daily.missing ||= missing;
    }
  }
  if (inZone(sources.claudeTimeZone)) {
    for (const { date, data } of sources.claude ?? []) add(date, data.totalCost, data.totalCost > 0);
  }
  for (const rows of [codex?.allTimeDaily ?? codex?.last30DaysDaily, antigravity?.dailyForHeatmap]) {
    for (const { day, apiEquivalent: cost } of rows ?? []) {
      add(day, cost.equivalentUsd, cost.pricedTokens > 0, cost.pricedTokens < cost.totalTokens);
    }
  }
  const coverage = (period: typeof daily): 'unpriced' | 'partial' | undefined =>
    period.missing ? period.priced ? 'partial' : 'unpriced' : undefined;
  return {
    dailySpentUsd: daily.spent, monthlySpentUsd: monthly.spent, dayKey, monthKey,
    dailyPricing: coverage(daily), monthlyPricing: coverage(monthly),
    includesEstimatedEquivalent: Boolean(codex || antigravity),
  };
}

function classifyBudgetLevel(percent: number): BudgetAlertLevel {
  if (percent >= 100) return 'exceeded';
  if (percent >= 80) return 'warn';
  return 'normal';
}

function recordFiredKey(firedKeys: Set<string>, key: string): void {
  if (firedKeys.has(key)) return;
  firedKeys.add(key);
  while (firedKeys.size > MAX_FIRED_ALERT_KEYS) {
    const oldest = firedKeys.values().next().value;
    if (oldest === undefined) break;
    firedKeys.delete(oldest);
  }
}

export function computeBudgetProgress(input: BudgetProgressInput): BudgetWindowProgress[] {
  const result: BudgetWindowProgress[] = [];
  const dailyLimit = finiteNonNegative(input.dailyBudgetUsd);
  const dailySpent = finiteNonNegative(input.dailySpentUsd);
  if (dailyLimit > 0) {
    const percent = (dailySpent / dailyLimit) * 100;
    result.push({
      kind: 'daily',
      spentUsd: dailySpent,
      limitUsd: dailyLimit,
      percent,
      level: classifyBudgetLevel(percent),
      includesEstimatedEquivalent: input.includesEstimatedEquivalent,
    });
  }
  const monthlyLimit = finiteNonNegative(input.monthlyBudgetUsd);
  const monthlySpent = finiteNonNegative(input.monthlySpentUsd);
  if (monthlyLimit > 0) {
    const percent = (monthlySpent / monthlyLimit) * 100;
    result.push({
      kind: 'monthly',
      spentUsd: monthlySpent,
      limitUsd: monthlyLimit,
      percent,
      level: classifyBudgetLevel(percent),
      includesEstimatedEquivalent: input.includesEstimatedEquivalent,
    });
  }
  return result;
}

function checkBudgetThreshold(
  kind: 'daily-budget' | 'monthly-budget',
  periodKey: string,
  spentUsd: number,
  limitUsd: number,
  firedKeys: Set<string>,
  events: BudgetQuotaAlertEvent[],
): void {
  if (limitUsd <= 0) return;
  const percent = (spentUsd / limitUsd) * 100;
  const key80 = `${kind}:${periodKey}:80`;
  const key100 = `${kind}:${periodKey}:100`;
  if (percent >= 100) {
    const already100 = firedKeys.has(key100);
    recordFiredKey(firedKeys, key80);
    if (!already100) {
      recordFiredKey(firedKeys, key100);
      events.push({
        key: key100,
        kind,
        severity: 'critical',
        percent: Math.round(percent),
        spentUsd,
        limitUsd,
      });
    }
    return;
  }
  if (percent >= 80 && !firedKeys.has(key80)) {
    recordFiredKey(firedKeys, key80);
    events.push({
      key: key80,
      kind,
      severity: 'warn',
      percent: Math.round(percent),
      spentUsd,
      limitUsd,
    });
  }
}

export function evaluatePendingAlerts(
  input: EvaluateAlertsInput,
  firedKeys: Set<string>,
): BudgetQuotaAlertEvent[] {
  if (input.notificationsEnabled !== true) {
    return [];
  }
  const now = input.now ?? Date.now();
  const events: BudgetQuotaAlertEvent[] = [];

  checkBudgetThreshold(
    'daily-budget',
    input.dayKey,
    finiteNonNegative(input.dailySpentUsd),
    finiteNonNegative(input.dailyBudgetUsd),
    firedKeys,
    events,
  );
  checkBudgetThreshold(
    'monthly-budget',
    input.monthKey,
    finiteNonNegative(input.monthlySpentUsd),
    finiteNonNegative(input.monthlyBudgetUsd),
    firedKeys,
    events,
  );

  for (const window of input.quotaWindows ?? []) {
    if (
      window.resetsAt === undefined ||
      !Number.isFinite(window.resetsAt) ||
      window.resetsAt <= now ||
      !Number.isFinite(window.usedPercent)
    ) {
      continue;
    }
    const resetBucket = Math.floor(window.resetsAt / 60_000);
    const baseKey = `quota:${window.provider}:${window.windowKey}:${resetBucket}`;
    const key80 = `${baseKey}:80`;
    const key95 = `${baseKey}:95`;
    const pct = Math.max(0, Math.round(window.usedPercent));
    if (window.usedPercent >= 95) {
      const already95 = firedKeys.has(key95);
      recordFiredKey(firedKeys, key80);
      if (!already95) {
        recordFiredKey(firedKeys, key95);
        events.push({
          key: key95,
          kind: 'quota-window',
          severity: 'critical',
          provider: window.provider,
          windowLabel: window.windowLabel,
          percent: pct,
        });
      }
    } else if (window.usedPercent >= 80 && !firedKeys.has(key80)) {
      recordFiredKey(firedKeys, key80);
      events.push({
        key: key80,
        kind: 'quota-window',
        severity: 'warn',
        provider: window.provider,
        windowLabel: window.windowLabel,
        percent: pct,
      });
    }
  }

  const burn = input.claudeFiveHourBurn;
  if (
    burn &&
    burn.status === 'projected-hit' &&
    typeof burn.projectedSecondsToCap === 'number' &&
    Number.isFinite(burn.projectedSecondsToCap) &&
    burn.projectedSecondsToCap >= 0 &&
    Number.isFinite(burn.resetAt) &&
    burn.resetAt > now &&
    burn.usedPercent >= 50
  ) {
    const remainingWindowSec = (burn.resetAt - now) / 1000;
    if (burn.projectedSecondsToCap < remainingWindowSec) {
      const resetBucket = Math.floor(burn.resetAt / 60_000);
      const etaKey = `quota:claude:5h:${resetBucket}:eta`;
      if (!firedKeys.has(etaKey)) {
        recordFiredKey(firedKeys, etaKey);
        const etaIso = new Date(now + burn.projectedSecondsToCap * 1000).toISOString();
        const etaText = compactReset(etaIso, now, input.resetFormat ?? 'decimal');
        events.push({
          key: etaKey,
          kind: 'quota-eta',
          severity: 'warn',
          provider: 'claude',
          windowLabel: '5h',
          percent: Math.round(burn.usedPercent),
          etaText,
        });
      }
    }
  }

  return events;
}
