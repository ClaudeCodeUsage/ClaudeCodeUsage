import { formatCodexStatus, isValidCodexUsageFormat } from '../codexStatus';
import { parseCustomModelPricing } from '../customModelPricing';
import { formatQuotaStatusText, isValidQuotaStatusTemplate } from '../quotaFormat';
import type { CodexUsageScopeView } from '../providers/codex/codexUsage';

export const STATUS_TEMPLATE_PLACEHOLDERS = {
  claude: ['{5h.pct}', '{5h.eta}', '{5h.reset}', '{5h.label}', '{wk.pct}', '{wk.reset}', '{wk.label}'],
  codex: ['{input}', '{output}', '{cachedInput}', '{cacheHitRate}', '{processed}'],
} as const;

const SAMPLE_NOW = Date.UTC(2026, 0, 1, 12);
const SAMPLE_CODEX: CodexUsageScopeView = {
  cacheInputComplete: true,
  total: { input: 125_000, cachedInput: 90_000, output: 8_000, processed: 133_000, reasoning: 1_000, fresh: 43_000 },
  rootTasks: 3,
  threads: 3,
  childThreads: 0,
  childProcessedShare: 0,
  childFreshShare: 0,
  approvalReviewerThreads: 0,
  approvalReviewerFreshShare: 0,
  cacheShare: 0.72,
  durationMs: 1_560_000,
  structural: { patchCalls: 0, toolCalls: 0, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 0 },
  models: [],
  efforts: [],
};

export function renderStatusTemplatePreview(provider: 'claude' | 'codex', template: string): string | undefined {
  if (provider === 'codex') {
    return isValidCodexUsageFormat(template)
      ? formatCodexStatus(SAMPLE_CODEX, 'fresh', null, SAMPLE_NOW, { usageFormat: template }).text
      : undefined;
  }
  if (!isValidQuotaStatusTemplate(template)) return undefined;
  return formatQuotaStatusText([
    { kind: 'session', utilization: 68, decimals: 0, resetsAt: '2026-01-01T14:00:00Z', isActive: true },
    { kind: 'weekly_all', utilization: 22, decimals: 0, resetsAt: '2026-01-04T00:00:00Z', isActive: false },
    { kind: 'weekly_scoped', scopeLabel: 'Fable', utilization: 5, decimals: 0, resetsAt: '2026-01-04T00:00:00Z', isActive: false },
  ], {
    now: SAMPLE_NOW, showReset: false, fiveHourOnly: false, showScopedWeekly: false, template,
    fiveHourBurn: { status: 'projected-hit', projectedSecondsToCap: 36 * 60 },
  });
}

export const PRICING_RATE_FIELDS = ['input', 'output', 'cacheRead', 'cacheWrite'] as const;
export type PricingRateField = typeof PRICING_RATE_FIELDS[number];
export type PricingEditorMode = 'rates' | 'free' | 'ignore';

export interface PricingEditorRow {
  model: string;
  mode: PricingEditorMode;
  rates: Record<string, unknown>;
  ignoreValue?: string;
}

export function pricingEditorRowsFromJson(raw: string): PricingEditorRow[] | undefined {
  if (!parseCustomModelPricing(raw).ok) return undefined;
  const entries = Object.entries(JSON.parse(raw.trim() || '{}') as Record<string, unknown>);
  return entries.map(([model, entry]) => {
    if (entry === 0) return { model, mode: 'free', rates: {} };
    if (typeof entry === 'string') return { model, mode: 'ignore', rates: {}, ignoreValue: entry };
    return { model, mode: 'rates', rates: entry as Record<string, unknown> };
  });
}

export function pricingEditorRowsToJson(rows: readonly PricingEditorRow[]): string | undefined {
  if (new Set(rows.map(({ model }) => model)).size !== rows.length) return undefined;
  const rules = Object.fromEntries(rows.map(({ model, mode, rates, ignoreValue }) =>
    [model, mode === 'rates' ? rates : mode === 'free' ? 0 : ignoreValue ?? 'ignore']));
  const compact = JSON.stringify(rules);
  if (!parseCustomModelPricing(compact).ok) return undefined;
  const formatted = JSON.stringify(rules, null, 2);
  return parseCustomModelPricing(formatted).ok ? formatted : compact;
}
