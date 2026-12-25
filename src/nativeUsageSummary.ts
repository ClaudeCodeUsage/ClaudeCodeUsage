import type { ClaudeUsageDashboardSnapshot } from './claudeIncrementalIndex';
import type { ClaudeFiveHourBurnEstimate } from './claudeQuotaBurn';
import { codexQuotaWindowLabel, visibleCodexQuotaWindows } from './codexStatus';
import type { CompanionProviderId, CompanionProviderSnapshot } from './companionView';
import { I18n } from './i18n';
import type { AntigravityUsageView } from './providers/antigravity/antigravityUsage';
import type { CodexUsageScopeView, CodexUsageView } from './providers/codex/codexUsage';
import type { ProviderLimitSnapshot } from './providers/providerTypes';
import { formatQuotaStatusText, formatResetCell } from './quotaFormat';
import { liveQuotaWindows, normalizeQuotaWindows } from './quotaWindows';
import type { ClaudeApiUsageResponse, ExtensionConfig } from './types';
import {
  equivalentCostBreakdownFromProviderTokens,
  summarizeEquivalentCostBreakdowns,
  type EquivalentCostBreakdown,
} from './weeklyValue';

export function enabledNativeProviders(config: ExtensionConfig): CompanionProviderId[] {
  const providers: CompanionProviderId[] = ['claude'];
  if (config.codexEnabled) providers.push('codex');
  if (config.antigravityEnabled !== false) providers.push('antigravity');
  return providers;
}

interface NativeUsageSources {
  claude?: ClaudeUsageDashboardSnapshot;
  claudeQuota: ClaudeApiUsageResponse | null;
  claudeFiveHourBurn: () => ClaudeFiveHourBurnEstimate | null;
  codex: CodexUsageView | null;
  antigravity: AntigravityUsageView | null;
}

type QuotaWindows = NonNullable<CompanionProviderSnapshot['quotaWindows']>;

function formatEquivalentCost(cost: EquivalentCostBreakdown | undefined): string | undefined {
  return cost && cost.pricedTokens > 0 ? I18n.formatCurrency(cost.equivalentUsd) : undefined;
}

function codexCost(scope: CodexUsageScopeView | null | undefined): string | undefined {
  if (!scope) return undefined;
  return formatEquivalentCost(summarizeEquivalentCostBreakdowns(
    scope.models.map(({ key, totals }) => equivalentCostBreakdownFromProviderTokens(key, {
      inputTotal: totals.input,
      cachedInput: totals.cachedInput,
      outputTotal: totals.output,
      reasoningOutput: totals.reasoning,
    })),
    scope.total.processed,
  ));
}

export function nativeUsageSummaries(
  config: ExtensionConfig,
  sources: NativeUsageSources,
  now = Date.now(),
): CompanionProviderSnapshot[] {
  const { popup, providers } = I18n.t;
  const resetFormat = config.resetCountdownFormat;
  const formatReset = (iso: string): string | undefined =>
    Number.isFinite(Date.parse(iso)) ? formatResetCell(iso, { now, format: resetFormat }) : undefined;
  const windowLabel = (minutes: number | undefined, label: string | undefined): string => {
    if (minutes === 300) return popup.quota5h;
    if (minutes === 10080) return popup.quotaWeekly;
    return minutes && minutes > 0 ? codexQuotaWindowLabel(minutes, label) : label || popup.quotaLimit;
  };
  const localWindows = (
    limit: ProviderLimitSnapshot | null,
  ): QuotaWindows => visibleCodexQuotaWindows(limit, now)
    .filter((window) => Number.isFinite(window.usedPercent))
    .map((window) => ({
      label: windowLabel(window.windowMinutes, window.label),
      utilization: window.usedPercent,
      resetLabel: window.resetsAt === undefined ? undefined : formatReset(new Date(window.resetsAt).toJSON() ?? ''),
    }));

  return enabledNativeProviders(config).map((id): CompanionProviderSnapshot => {
    switch (id) {
      case 'claude': {
        const windows = config.usageLimitTracking
          ? liveQuotaWindows(normalizeQuotaWindows(sources.claudeQuota), now)
            .filter((window) => window.kind !== 'weekly_scoped')
          : [];
        const eta = windows.some((window) => window.kind === 'session')
          ? formatQuotaStatusText(windows, {
              now, resetFormat, template: '{5h.eta}', fiveHourBurn: sources.claudeFiveHourBurn(),
              showReset: false, fiveHourOnly: true, showScopedWeekly: false,
            })
          : '';
        const { today, session, sessions, context } = sources.claude ?? {};
        const sessionCost = session?.totalCost ?? sessions?.[0]?.data.totalCost;
        return {
          id,
          todayCost: today ? I18n.formatCurrency(today.totalCost) : undefined,
          coreTokens: today ? I18n.formatTokensCompact(today.totalInputTokens + today.totalOutputTokens) : undefined,
          quotaWindows: windows.map((window) => ({
            label: window.kind === 'session' ? popup.quota5h : popup.quotaWeekly,
            utilization: window.utilization,
            resetLabel: formatReset(window.resetsAt),
            eta: window.kind === 'session' ? eta || undefined : undefined,
          })),
          session: {
            cost: sessionCost === undefined ? undefined : I18n.formatCurrency(sessionCost),
            contextPercent: context && context.windowTokens > 0
              ? context.contextTokens / context.windowTokens * 100
              : undefined,
            contextEstimated: context?.estimated,
          },
        };
      }
      case 'codex': {
        const view = sources.codex;
        const quotaWindows = config.usageLimitTracking ? localWindows(view?.limit ?? null) : [];
        const partial = Boolean(view && (view.today.indexedSubtotal || !view.coverage.complete));
        const suffix = partial ? '*' : '';
        const todayCostRaw = codexCost(view?.today);
        return {
          id,
          costLabel: providers.codex.apiEquivalentCost,
          todayCost: todayCostRaw ? todayCostRaw + suffix : undefined,
          coreTokens: view ? I18n.formatTokensCompact(view.today.total.fresh) + suffix : undefined,
          partialNote: partial ? providers.codex.indexedSubtotal : undefined,
          quotaWindows,
          quotaStatus: quotaWindows.length ? providers.codex.localLogNotLive : undefined,
          session: { cost: codexCost(view?.lastTask) },
        };
      }
      case 'antigravity': {
        const view = sources.antigravity;
        const limit = view?.limit ?? null;
        const quotaWindows = config.antigravityQuotaEnabled ? localWindows(limit) : [];
        const partial = Boolean(view && !view.coverage.complete);
        return {
          id,
          costLabel: providers.antigravity.apiEquivalentCost,
          todayCost: formatEquivalentCost(view?.today.apiEquivalent),
          coreTokens: view ? I18n.formatTokensCompact(view.today.totals.fresh) : undefined,
          partialNote: partial ? providers.antigravity.partial : undefined,
          quotaWindows,
          quotaStatus: config.antigravityQuotaEnabled
            ? quotaWindows.length ? [limit?.limitName, providers.antigravity.localCliNotLive].filter(Boolean).join(' · ') : undefined
            : providers.antigravity.quotaTrackingOff,
          session: { cost: formatEquivalentCost(view?.sessions[0]?.apiEquivalent) },
        };
      }
    }
  });
}
