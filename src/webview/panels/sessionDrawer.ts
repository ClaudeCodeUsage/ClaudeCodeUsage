import { claudeDiagnosticsCopyFor } from '../../claudeUiCopy';
import { I18n } from '../../i18n';
import type { AntigravitySessionView } from '../../providers/antigravity/antigravityUsage';
import type { CodexThreadUsageView } from '../../providers/codex/codexUsage';
import type { SessionUsage } from '../../types';
import type { WebviewHost } from '../types';

type DrawerRow = readonly [label: string, value: string];

type DrawerTrigger = {
  title: string;
  text?: string;
  className?: string;
  icon?: boolean;
  omitSummary?: boolean;
} & (
  | { provider: 'claude'; session: SessionUsage }
  | { provider: 'codex'; session: CodexThreadUsageView }
  | { provider: 'antigravity'; session: AntigravitySessionView }
);

/**
 * Only display metrics and model labels are carried in the trigger. The host
 * separately authorizes and reads the active Claude transcript after opening.
 */
export function renderSessionDrawerTrigger(host: WebviewHost, input: DrawerTrigger): string {
  const { provider, session } = input;
  const popup = I18n.t.popup;
  const escape = (value: string): string => host.escapeHtml(value);
  const label = input.icon ? popup.viewConversation : input.text ?? input.title;
  if (input.omitSummary) {
    const key = provider === 'claude' ? session.sessionId : provider === 'codex' ? session.viewKey : session.sessionKey;
    return '<button type="button" class="session-drawer-open' +
      (input.className ? ' ' + escape(input.className) : '') + '" aria-haspopup="dialog"' +
      (input.icon ? ' aria-label="' + escape(label) + '"' : '') +
      ' title="' + escape(input.icon ? label : input.title) + '" data-action="openSessionDrawer"' +
      ' data-drawer-provider="' + provider + '" data-drawer-key="' + escape(key) + '"' +
      ' data-title="' + escape(input.title) + '">' + (input.icon ? '👁' : escape(label)) + '</button>';
  }
  const number = (value: number): string => I18n.formatNumber(value);
  const rows: DrawerRow[] = [];
  let key: string;
  if (provider === 'claude') {
    key = session.sessionId;
    const data = session.data;
    const diagnostic = claudeDiagnosticsCopyFor(I18n.getLocale());
    const branches = (session.branches ?? []).slice(0, 24);
    rows.push(
      [popup.cost, I18n.formatCurrency(data.totalCost)],
      [popup.totalTokens, number(data.totalInputTokens + data.totalOutputTokens + data.totalCacheCreationTokens + data.totalCacheReadTokens)],
      [popup.inputTokens, number(data.totalInputTokens)],
      [popup.outputTokens, number(data.totalOutputTokens)],
      [popup.cacheRead, number(data.totalCacheReadTokens)],
      [popup.cacheCreation, number(data.totalCacheCreationTokens)],
    );
    if (branches.length) rows.push([popup.branches, branches.join(' · ')]);
    if (session.costState?.totalAPIDuration) {
      rows.push([diagnostic.apiDurationLabel, host.formatDurationMs(session.costState.totalAPIDuration)]);
    }
    if (session.costState?.totalToolDuration) {
      rows.push([diagnostic.toolDurationLabel, host.formatDurationMs(session.costState.totalToolDuration)]);
    }
    if (session.subagents?.length) rows.push([diagnostic.subagentsLabel, number(session.subagents.length)]);
    for (const [model, modelUsage] of Object.entries(data.modelBreakdown).slice(0, 24)) {
      rows.push([model, number(modelUsage.inputTokens + modelUsage.outputTokens +
        modelUsage.cacheReadTokens + modelUsage.cacheCreationTokens)]);
    }
  } else if (provider === 'codex') {
    key = session.viewKey;
    const copy = I18n.t.providers.codex;
    const equivalent = session.apiEquivalent;
    rows.push(
      [copy.apiEquivalentCost, equivalent && equivalent.pricedTokens > 0
        ? I18n.formatCurrency(equivalent.equivalentUsd) : copy.unavailable],
      [copy.processed, number(session.total.processed)],
      [copy.freshInput, number(Math.max(0, session.total.input - session.total.cachedInput))],
      [copy.cachedInput, number(session.total.cachedInput)],
      [copy.output, number(session.total.output)],
      [copy.reasoning, number(session.total.reasoning)],
      [copy.compactions, number(session.structural.compactCount)],
      [copy.insightEvidenceLabels.toolCalls, number(session.structural.toolCalls)],
      [copy.role, session.role === 'root' ? copy.rootRole : session.role === 'subagent'
        ? copy.childRole : session.role === 'approval-reviewer' ? copy.approvalReviewerRole : copy.unknownRole],
      [popup.duration, host.formatDurationMs(session.durationMs)],
    );
    if (session.efforts.length) rows.push([copy.efforts, session.efforts.slice(0, 24).join(' · ')]);
    if (session.modelUsage?.length) {
      for (const model of session.modelUsage.slice(0, 24)) rows.push([model.key, number(model.totals.processed)]);
    } else if (session.models.length) {
      rows.push([copy.models, session.models.slice(0, 24).join(' · ')]);
    }
  } else {
    key = session.sessionKey;
    const copy = I18n.t.providers.antigravity;
    rows.push(
      [copy.apiEquivalentCost, session.apiEquivalent.pricedTokens > 0
        ? I18n.formatCurrency(session.apiEquivalent.equivalentUsd) : copy.unpriced],
      [copy.processed, number(session.totals.processed)],
      [copy.freshInput, number(Math.max(0, session.totals.input - session.totals.cachedInput))],
      [copy.cachedInput, number(session.totals.cachedInput)],
      [copy.output, number(session.totals.output)],
      [copy.subagentCalls, number(session.subagentCalls)],
      [copy.checkpoints, number(session.checkpoints)],
      [popup.duration, host.formatDurationMs(session.durationMs)],
    );
    if (session.efforts.length) rows.push([copy.efforts, session.efforts.slice(0, 24).join(' · ')]);
    const entries = Object.entries(session.modelUsage ?? {});
    if (entries.length) {
      for (const [model, tokens] of entries.slice(0, 24)) {
        rows.push([model, number(tokens.inputTotal + tokens.outputTotal)]);
      }
    } else if (session.models.length) {
      rows.push([copy.models, session.models.slice(0, 24).join(' · ')]);
    }
  }

  return '<button type="button" class="session-drawer-open' +
    (input.className ? ' ' + escape(input.className) : '') + '" aria-haspopup="dialog"' +
    (input.icon ? ' aria-label="' + escape(label) + '"' : '') +
    ' title="' + escape(input.icon ? label : input.title) + '" data-action="openSessionDrawer"' +
    ' data-drawer-provider="' + provider + '" data-drawer-key="' + escape(key) + '"' +
    ' data-title="' + escape(input.title) + '" data-drawer-summary="' +
    escape(JSON.stringify(rows)) + '">' + (input.icon ? '👁' : escape(label)) + '</button>';
}
