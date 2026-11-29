import { I18n } from './i18n';
import { AntigravityScopeView } from './providers/antigravity/antigravityUsage';
import { ProviderLimitSnapshot, ProviderLimitWindow } from './providers/providerTypes';
import { compactReset, ResetCountdownFormat } from './quotaFormat';

export type AntigravityStatusMetric = 'cost' | 'processed' | 'fresh' | 'output';

export interface AntigravityStatusOptions {
  quotaFiveHourOnly?: boolean;
  showResetInBar?: boolean;
  resetCountdownFormat?: ResetCountdownFormat;
}

export interface AntigravityStatusLimit {
  label: string;
  windowMinutes?: number;
  usedPercent: number;
  remainingPercent: number;
  observedAt?: number;
  resetsAt?: number;
}

export interface AntigravityStatusText {
  text: string;
  limitText?: string;
  limit?: AntigravityStatusLimit;
}

const FIVE_HOUR_MINUTES = 5 * 60;
const WEEK_MINUTES = 7 * 24 * 60;

function compactTokens(value: number): string {
  const safe = Math.max(0, Number.isFinite(value) ? value : 0);
  if (safe >= 1_000_000_000) {
    return `${Number((safe / 1_000_000_000).toFixed(1))}B`;
  }
  if (safe >= 1_000_000) {
    return `${Number((safe / 1_000_000).toFixed(1))}M`;
  }
  if (safe >= 1_000) {
    return `${Number((safe / 1_000).toFixed(1))}k`;
  }
  return String(Math.round(safe));
}

function clampPercent(value: number): number {
  return Math.max(0, Math.min(100, Number.isFinite(value) ? value : 0));
}

export function antigravityQuotaWindowLabel(
  minutes: number | undefined,
  fallback: string | undefined,
): string {
  if (minutes === FIVE_HOUR_MINUTES) return '5h';
  if (minutes === WEEK_MINUTES) return 'wk';
  if (minutes !== undefined && minutes > 0) {
    if (minutes % (24 * 60) === 0) return `${minutes / (24 * 60)}d`;
    if (minutes % 60 === 0) return `${minutes / 60}h`;
    return `${minutes}m`;
  }
  return fallback && fallback !== 'primary' ? fallback : 'limit';
}

export function visibleAntigravityQuotaWindows(
  windows: ProviderLimitSnapshot['windows'],
  options: AntigravityStatusOptions = {},
): ProviderLimitWindow[] {
  if (!options.quotaFiveHourOnly) {
    return windows;
  }
  const fiveHour = windows.filter((w) => w.windowMinutes === FIVE_HOUR_MINUTES);
  return fiveHour.length > 0 ? fiveHour : windows.slice(0, 1);
}

export function antigravityQuotaWarningPercent(
  limit: ProviderLimitSnapshot | null,
  options: AntigravityStatusOptions = {},
): number {
  if (!limit || limit.windows.length === 0) return 0;
  const shown = visibleAntigravityQuotaWindows(limit.windows, options);
  return shown.reduce((worst, w) => Math.max(worst, clampPercent(w.usedPercent)), 0);
}

function selectPrimaryWindow(
  windows: ProviderLimitSnapshot['windows'],
  options: AntigravityStatusOptions,
): ProviderLimitWindow | undefined {
  const shown = visibleAntigravityQuotaWindows(windows, options);
  if (shown.length === 0) return undefined;
  return (
    shown.find((w) => w.windowMinutes === FIVE_HOUR_MINUTES) ??
    shown[0]
  );
}

export function formatAntigravityStatus(
  scope: AntigravityScopeView,
  metric: AntigravityStatusMetric,
  limit: ProviderLimitSnapshot | null,
  now = Date.now(),
  options: AntigravityStatusOptions = {},
): AntigravityStatusText {
  let primaryValue: string;
  if (metric === 'cost' && scope.apiEquivalent.pricedTokens > 0) {
    primaryValue = I18n.formatCurrency(scope.apiEquivalent.equivalentUsd);
  } else if (metric === 'fresh') {
    primaryValue = `${compactTokens(scope.totals.fresh)} tok`;
  } else if (metric === 'output') {
    primaryValue = `${compactTokens(scope.totals.output)} out`;
  } else {
    primaryValue = `${compactTokens(scope.totals.processed)} tok`;
  }

  const text = scope.partial ? `AG ~${primaryValue}` : `AG ${primaryValue}`;
  if (!limit || limit.windows.length === 0) {
    return { text };
  }

  const shown = visibleAntigravityQuotaWindows(limit.windows, options);
  const ordered = [...shown].sort((a, b) => {
    const aw = a.windowMinutes ?? Number.MAX_SAFE_INTEGER;
    const bw = b.windowMinutes ?? Number.MAX_SAFE_INTEGER;
    return aw - bw;
  });

  const parts = ordered.map((w) => {
    const label = antigravityQuotaWindowLabel(w.windowMinutes, w.label);
    const pct = `${Math.round(clampPercent(w.usedPercent))}%`;
    if (options.showResetInBar && typeof w.resetsAt === 'number' && w.resetsAt > 0) {
      const resetText = compactReset(
        new Date(w.resetsAt).toISOString(),
        now,
        options.resetCountdownFormat ?? 'decimal',
      );
      return resetText ? `${label} ${pct} ↻${resetText}` : `${label} ${pct}`;
    }
    return `${label} ${pct}`;
  });

  const primary = selectPrimaryWindow(limit.windows, options);
  const usedPercent = primary ? clampPercent(primary.usedPercent) : 0;

  return {
    text,
    limitText: parts.join(' · '),
    ...(primary
      ? {
          limit: {
            label: antigravityQuotaWindowLabel(primary.windowMinutes, primary.label),
            windowMinutes: primary.windowMinutes,
            usedPercent,
            remainingPercent: clampPercent(100 - usedPercent),
            observedAt: limit.observedAt,
            ...(typeof primary.resetsAt === 'number' && primary.resetsAt > 0
              ? { resetsAt: primary.resetsAt }
              : {}),
          },
        }
      : {}),
  };
}
