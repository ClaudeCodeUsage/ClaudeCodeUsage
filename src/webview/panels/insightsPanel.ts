import { ClaudeDataLoader } from '../../dataLoader';
import { dayKeyInRange, resolveGlobalTimeRange } from '../../globalTimeRange';
import { getPricingRevision } from '../../pricing';
import { behaviorView } from '../../providers/codex/codexUsage';
import {adaptClaudeDiagnosticDays, diagnosticThroughput, diagnosticChange, diagnosticSevenDayPeak, type DiagnosticDay} from '../../usageDiagnostics';
import { I18n } from '../../i18n';
import {
  SettingProvider,
} from '../../settings';
import { claudeDiagnosticsCopyFor } from '../../claudeUiCopy';
import {
  CodexInsight,
  buildCodexInsights,
} from '../../providers/codex/codexInsights';
import {
  AdviceEffectivenessProvider,
} from '../../adviceEffectiveness/integration';
import { AdviceRecommendation } from '../../adviceEffectiveness/contract';
import {
  adviceRecommendationSnoozedUntil,
} from '../../adviceEffectiveness/versionedPersistence';
import {
  CostlyMessage,
  UsageAttribution,
} from '../../types';
import {
  dayKeyInZone,
  resolveTimeZone,
  rollingDayKeysFromDayKey,
} from '../../dateKeys';
import type { WebviewHost } from '../types';
import { OPTIMIZER_FEEDBACK_RECOMMENDATION_ID } from '../types';

export function formatAdviceSnoozeDate(this: WebviewHost, value: number): string {
    const date = new Date(value);
    if (isNaN(date.getTime())) {
      return '';
    }
    return date.toLocaleDateString(I18n.getLocale(), I18n.dateFormatOptions());
  }

export function renderAttributionPanel(this: WebviewHost, attr: UsageAttribution): string {
    const t = I18n.t.popup;
    if (attr.totalCost <= 0) {
      return '<p class="table-hint">' + t.noDataMessage + '</p>';
    }
    const pct = (share: number): string => String(Math.round(share * 100));

    let html = '<p class="table-hint">' + t.attrDisclaimer + '</p>';

    const charLine = (share: number, template: string, hint: string, name?: string): string => {
      if (share < 0.01) {
        return '';
      }
      let text = template.replace('{pct}', pct(share));
      if (name !== undefined) {
        text = text.replace('{name}', name);
      }
      return (
        '<div class="attr-char">' + this.escapeHtml(text) +
        '<div class="attr-hint">' + this.escapeHtml(hint) + '</div></div>'
      );
    };
    const c = attr.characteristics;
    html += charLine(c.largeContext, t.attrLargeContext, t.attrLargeContextHint);
    html += charLine(c.longSessions, t.attrLongSessions, t.attrLongSessionsHint);
    html += charLine(c.subagentHeavy, t.attrSubagentHeavy, t.attrSubagentHeavyHint);
    html += charLine(c.workflows, t.attrWorkflows, t.attrWorkflowsHint);
    // Official parity: the top skill / plugin get their own characteristic
    // line once they contribute a noticeable share.
    if (attr.skills.length > 0 && attr.skills[0].share >= 0.1) {
      html += charLine(attr.skills[0].share, t.attrSkillChar, t.attrSkillCharHint, attr.skills[0].key);
    }
    if (attr.plugins.length > 0 && attr.plugins[0].share >= 0.1) {
      html += charLine(attr.plugins[0].share, t.attrPluginChar, t.attrPluginCharHint, attr.plugins[0].key);
    }

    // Sub-tables in the same horizontal-bar style as the content analysis
    // (bar width relative to the group's max; percentage is of scope usage).
    const group = (
      title: string,
      entries: { key: string; share: number; count: number; estTokens?: number }[],
      colorClass: string
    ): string => {
      if (entries.length === 0) {
        return '';
      }
      const top = entries.slice(0, 8);
      const maxShare = Math.max(...top.map((e) => e.share), 0.0001);
      let rows = '';
      top.forEach((e) => {
        const tooltip =
          e.key + ' · ' + t.count + ': ' + I18n.formatNumber(e.count) +
          (e.estTokens !== undefined ? ' · ' + t.estTokens + ': ~' + I18n.formatNumber(e.estTokens) : '');
        rows +=
          '<div class="cbar-row" title="' + this.escapeHtml(tooltip) + '">' +
          '<div class="cbar-label">' + this.escapeHtml(e.key) + '</div>' +
          '<div class="cbar-track"><div class="cbar-fill ' + colorClass + '" style="width: ' +
          ((e.share / maxShare) * 100).toFixed(1) + '%;"></div></div>' +
          '<div class="cbar-val">×' + I18n.formatNumber(e.count) + '</div>' +
          '<div class="cbar-pct">' + this.formatPercent(e.share) + '</div>' +
          '</div>';
      });
      return '<h4 class="cbar-subhead">' + this.escapeHtml(title) + '</h4><div class="cbar-list">' + rows + '</div>';
    };
    html +=
      group(t.attrSkills, attr.skills, 'cf-1') +
      group(t.attrSubagents, attr.subagents, 'cf-2') +
      group(t.attrPlugins, attr.plugins, 'cf-3') +
      (attr.models.length > 1 ? group(t.attrModels, attr.models, 'cf-5') : '');
    return html;
  }

export function renderAttributionSection(this: WebviewHost): string {
    // Cache only the data-derived section. Advice and Optimizer controls must
    // still reflect their current prepared requests and consent on every render.
    return this.cachedDataPanel('attribution', 'claude', () => this.renderAttributionSectionData());
  }

export function renderAttributionSectionData(this: WebviewHost): string {
    const t = I18n.t.popup;
    if (!this.allRecords || this.allRecords.length === 0) {
      return '';
    }
    const selected = this.globalTimeRange;
    const bounds = this.getTimeRangeBounds();
    const kind = selected === 'today' ? 'day' : selected === '7d' ? 'week' : selected === '30d' ? 'month' : 'range';
    const attribution = ClaudeDataLoader.getUsageAttribution(
      this.allRecords, this.contentAnalysis, { kind }, new Date(), bounds,
    );
    const sessionOptions = this.getClaudeRange('sessions').sessions
      .slice(0, 30)
      .map((s) => {
        const label = (s.title || s.sessionId).slice(0, 50);
        return '<option value="' + this.escapeHtml(s.sessionId) + '">' + this.escapeHtml(label) + '</option>';
      })
      .join('');
    const projectOptions = this.getClaudeRange('workspaces').projects
      .map(
        (g) =>
          '<option value="' + this.escapeHtml(g.groupPath) + '">' + this.escapeHtml(g.groupName) + '</option>'
      )
      .join('');

    const tab = (kind: string, label: string, active: boolean): string =>
      '<button class="attr-tab' + (active ? ' active' : '') + '" data-kind="' + kind +
      '" data-action="attrSetScope" data-action-arg="' + kind + '">' + label + '</button>';

    return (
      '<div class="daily-breakdown">' +
      '<div class="section-header"><h3>' + t.attribution + '</h3>' +
      '<span class="section-header-right attr-controls">' +
      '<select id="attrTargetSession" data-change="requestAttribution" style="display:none">' + sessionOptions + '</select>' +
      '<select id="attrTargetProject" data-change="requestAttribution" style="display:none">' + projectOptions + '</select>' +
      (kind === 'range' ? tab('range', I18n.t.dashboardNavigation.timeRange, true) : '') +
      tab('day', t.scopeDay, kind === 'day') +
      tab('week', t.scopeWeek, kind === 'week') +
      tab('month', t.scopeMonth, kind === 'month') +
      tab('session', t.sessionTitle, false) +
      tab('project', t.project, false) +
      '</span></div>' +
      '<div id="attrPanel">' + this.renderAttributionPanel(attribution) + '</div>' +
      '</div>'
    );
  }

export function renderAdviceEffectivenessBody(this: WebviewHost, provider: AdviceEffectivenessProvider): string {
    if (!this.adviceExperimentEnabled()) {
      return '';
    }
    const t = I18n.t.popup.adviceEffectiveness;
    const state = this.adviceEffectivenessStates[provider];
    const html = (value: string): string => this.escapeHtml(value);
    const replace = (template: string, key: string, value: string): string =>
      template.replace(`{${key}}`, value);
    const percent = (value: number): string =>
      `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
    const contract = state?.contract;
    const recommendations = contract?.recommendations ?? [];
    const observations: string[] = [];
    let limitationText = t.qualityGuardrailPending;

    if (state && provider === 'claude') {
      const byMetric = new Map(state.contract.observations.map((item) => [item.metric, item]));
      const longSession = byMetric.get('long-session-share');
      const largeContext = byMetric.get('large-context-share');
      const framework = byMetric.get('framework-overhead-share');
      if (longSession && typeof longSession.value === 'number') {
        observations.push(replace(t.longSessionSignal, 'share', percent(longSession.value)));
      }
      if (largeContext && typeof largeContext.value === 'number') {
        observations.push(replace(t.largeContextSignal, 'share', percent(largeContext.value)));
      }
      if (framework && typeof framework.value === 'number') {
        observations.push(replace(t.frameworkOverheadSignal, 'share', percent(framework.value)));
      }
      limitationText = `${t.elapsedTimeProxy} ${t.qualityGuardrailPending}`;
    } else if (state && provider === 'codex') {
      const copy = I18n.t.providers.codex;
      for (const recommendation of recommendations) {
        const kind = recommendation.id.replace('recommendation-codex-', '') as
          keyof typeof copy.insightObservations;
        if (Object.prototype.hasOwnProperty.call(copy.insightObservations, kind)) {
          const observation = copy.insightObservations[kind];
          if (!observations.includes(observation)) observations.push(observation);
        }
      }
      limitationText = `${copy.structuralProxy} ${t.qualityGuardrailPending}`;
    }
    if (observations.length === 0) {
      observations.push(t.noEvidenceAdvice);
    }

    const evidenceText = state
      ? `${t.source}: ${provider === 'claude' ? 'Claude' : 'Codex'} · ${t.evidence}: ${state.contract.evidence.length}`
      : t.noEvidenceAdvice;
    const bodyId = `advice-effectiveness-${provider}`;
    const step = (index: number, label: string, content: string): string =>
      '<li><span class="advice-step-marker" aria-hidden="true">' + index + '</span>' +
      '<div><strong>' + html(label) + '</strong><p>' + content + '</p></div></li>';
    const feedbackFor = (recommendation: AdviceRecommendation, suppressed = false): string => {
      if (!state) return '';
      const feedback = this.adviceLocalState.feedback.find(
        (item) =>
          item.adviceId === state.contract.adviceId &&
          item.recommendationId === recommendation.id,
      );
      const snoozedUntil = adviceRecommendationSnoozedUntil(this.adviceLocalState, {
        provider,
        surface: 'advice',
        recommendationId: recommendation.id,
        nowEpochMs: Date.now(),
      });
      const disabled = this.adviceLocalStateStatus !== 'ready' ? ' disabled' : '';
      const button = (
        kind: 'helpful' | 'not-helpful' | 'applied',
        label: string,
        selected: boolean,
      ): string =>
        '<button type="button" class="advice-feedback-button' + (selected ? ' is-selected' : '') + '"' +
        ' data-advice-action="feedback" data-provider="' + provider + '"' +
        ' data-advice-id="' + html(state.contract.adviceId) + '"' +
        ' data-recommendation-id="' + html(recommendation.id) + '"' +
        ' data-feedback-kind="' + kind + '" aria-pressed="' + String(selected) + '"' + disabled + '>' +
        '<span aria-hidden="true">' + (selected ? '✓' : '○') + '</span> ' + html(label) + '</button>';
      return (
        '<div class="advice-feedback-section">' +
        '<h5>' + html(t.feedbackTitle) + '</h5>' +
        '<div class="advice-feedback-group" role="group" aria-label="' + html(t.feedbackTitle) + '">' +
        (suppressed ? '' :
          button('helpful', t.helpful, feedback?.rating === 'helpful') +
          button('not-helpful', t.notHelpful, feedback?.rating === 'not-helpful') +
          button('applied', t.applied, feedback?.applied === 'applied')) +
        '<button type="button" class="advice-feedback-button" data-advice-action="snooze"' +
        ' data-provider="' + provider + '" data-advice-id="' + html(state.contract.adviceId) +
        '" data-recommendation-id="' + html(recommendation.id) + '" data-snooze-mode="' +
        (snoozedUntil ? 'resume' : 'snooze') + '"' + disabled + '>' +
        html(snoozedUntil ? t.resume : t.snooze) + '</button>' +
        '</div>' +
        '<p class="advice-local-note">' + html(t.feedbackLocalOnly) + '</p>' +
        (snoozedUntil
          ? '<p class="advice-local-note">' + html(t.snoozedUntil.replace('{date}', this.formatAdviceSnoozeDate(snoozedUntil))) + '</p>'
          : '') +
        '<p class="advice-inline-status" data-advice-feedback-status="' + provider + '"' +
        ' data-advice-id="' + html(state.contract.adviceId) + '"' +
        ' data-recommendation-id="' + html(recommendation.id) + '" aria-live="polite"></p>' +
        '</div>'
      );
    };
    const recommendationCopy = (
      recommendation: AdviceRecommendation,
    ): { recommendation: string; action: string } => {
      if (provider === 'claude') {
        return { recommendation: t.clearBoundaryRecommendation, action: t.clearBoundaryAction };
      }
      const copy = I18n.t.providers.codex;
      const kind = recommendation.id.replace('recommendation-codex-', '') as keyof typeof copy.insightTips;
      return {
        recommendation: t.codexLocalRecommendation,
        action: Object.prototype.hasOwnProperty.call(copy.insightTips, kind)
          ? copy.insightTips[kind]
          : t.noEvidenceAdvice,
      };
    };
    const activeRecommendations = state
      ? recommendations.filter((recommendation) => !adviceRecommendationSnoozedUntil(this.adviceLocalState, {
          provider,
          surface: 'advice',
          recommendationId: recommendation.id,
          nowEpochMs: Date.now(),
        }))
      : [];
    const suppressedRecommendations = state
      ? recommendations.filter((recommendation) => !activeRecommendations.includes(recommendation))
      : [];
    const recommendationHtml = state && activeRecommendations.length > 0
      ? activeRecommendations.map((recommendation) => {
          const copy = recommendationCopy(recommendation);
          const comparison = this.adviceComparison(state, recommendation.id);
          const resultText = comparison.status === 'quality-guardrail-failed'
            ? t.qualityGuardrailFailed
            : comparison.status === 'improved'
              ? t.improved
              : comparison.status === 'no-demonstrated-improvement'
                ? t.noDemonstratedImprovement
                : t.insufficientEvidence;
          const pairText = replace(
            t.comparablePairs,
            'count',
            String(comparison.comparablePairs),
          );
          const minimumText = replace(
            t.minimumComparablePairs,
            'minimum',
            String(comparison.minimumComparablePairs),
          );
          return (
            '<div class="advice-recommendation-boundary" data-advice-recommendation="' +
            html(recommendation.id) + '">' +
            '<ol class="advice-spine" data-advice-steps="3" aria-label="' + html(t.spineLabel) + '">' +
            step(3, t.recommendation, html(copy.recommendation)) +
            step(4, t.action, html(copy.action)) +
            step(
              5,
              t.result,
              html(resultText) + '<br><span class="advice-step-caveat">' +
                html(pairText + ' · ' + minimumText) + '</span>',
            ) +
            '</ol>' + feedbackFor(recommendation) + '</div>'
          );
        }).join('') + suppressedRecommendations.map((recommendation) => {
          const until = adviceRecommendationSnoozedUntil(this.adviceLocalState, {
            provider,
            surface: 'advice',
            recommendationId: recommendation.id,
            nowEpochMs: Date.now(),
          });
          return '<details class="advice-recommendation-snoozed" data-persist="insights:snoozed:' + provider + ':' + html(recommendation.id) + '" data-advice-recommendation="' +
            html(recommendation.id) + '"><summary>' + html(t.snoozedUntil.replace(
              '{date}',
              until ? this.formatAdviceSnoozeDate(until) : '',
            )) + '</summary>' + feedbackFor(recommendation, true) + '</details>';
        }).join('')
      : state && suppressedRecommendations.length > 0
        ? suppressedRecommendations.map((recommendation) => {
            const until = adviceRecommendationSnoozedUntil(this.adviceLocalState, {
              provider,
              surface: 'advice',
              recommendationId: recommendation.id,
              nowEpochMs: Date.now(),
            });
            return '<details class="advice-recommendation-snoozed" data-persist="insights:snoozed:' + provider + ':' + html(recommendation.id) + '" data-advice-recommendation="' +
              html(recommendation.id) + '"><summary>' + html(t.snoozedUntil.replace(
                '{date}',
                until ? this.formatAdviceSnoozeDate(until) : '',
              )) + '</summary>' + feedbackFor(recommendation, true) + '</details>';
          }).join('')
      : '<ol class="advice-spine" data-advice-steps="3" aria-label="' + html(t.spineLabel) + '">' +
        step(3, t.recommendation, html(t.noEvidenceAdvice)) +
        step(4, t.action, html(t.noEvidenceAdvice)) +
        step(5, t.result, html(t.insufficientEvidence)) +
        '</ol>';

    let payloadHtml = '<p class="advice-local-note">' + html(t.codexPreviewUnavailable) + '</p>';
    if (state?.provider === 'claude' && state.remotePreviewEligible && state.aggregate) {
      const ready = this.adviceLocalStateStatus === 'ready';
      const aggregateChecked = ready && this.adviceLocalState.aggregateConsent === 'explicit';
      const promptAvailable = state.promptSamples.length > 0 || Boolean(state.userContext?.trim());
      const promptChecked =
        aggregateChecked && promptAvailable && this.adviceLocalState.promptSampleConsent === 'explicit';
      const aggregateDisabled = ready ? '' : ' disabled';
      const promptDisabled = ready && aggregateChecked && promptAvailable ? '' : ' disabled';
      const previewDisabled = ready && aggregateChecked ? '' : ' disabled';
      payloadHtml =
        '<div class="advice-payload-section">' +
        '<h5>' + html(t.payloadTitle) + '</h5>' +
        '<p class="advice-local-note">' + html(t.payloadDescription) + '</p>' +
        '<fieldset class="advice-consent" data-advice-consent="' + provider + '">' +
        '<legend>' + html(t.payloadTitle) + '</legend>' +
        '<label><input type="checkbox" data-advice-consent-kind="aggregate" data-provider="' + provider + '"' +
        (aggregateChecked ? ' checked' : '') + aggregateDisabled + '> <span><strong>' +
        html(t.aggregateConsentLabel) + '</strong><small>' + html(t.aggregateConsentHelp) + '</small></span></label>' +
        '<label><input type="checkbox" data-advice-consent-kind="prompt" data-provider="' + provider + '"' +
        ' data-prompt-available="' + String(promptAvailable) + '"' +
        (promptChecked ? ' checked' : '') + promptDisabled + '> <span><strong>' +
        html(t.promptConsentLabel) + '</strong><small>' +
        html(t.promptConsentHelp + ' ' + replace(
          t.promptWindowHelp,
          'days',
          String(state.aggregate.windowDays),
        )) + '</small></span></label>' +
        '</fieldset>' +
        '<div class="advice-payload-actions"><button type="button" class="btn-secondary btn-small"' +
        ' data-advice-action="preview" data-provider="' + provider + '"' + previewDisabled + '>' +
        html(t.previewPayload) + '</button><span>' + html(t.noNetworkTransport) + '</span></div>' +
        '<p class="advice-inline-status" data-advice-consent-status="' + provider + '" aria-live="polite"></p>' +
        '<details class="advice-payload-preview" data-advice-preview="' + provider + '" hidden>' +
        '<summary><span>' + html(t.payloadTitle) + '</span><span class="advice-seal-stamp">SHA-256</span></summary>' +
        '<div class="advice-payload-meta" aria-live="polite">' +
        '<span data-advice-preview-content-type></span><span data-advice-preview-mode></span><span data-advice-preview-bytes></span>' +
        '<span data-advice-preview-count></span><code data-advice-preview-digest></code></div>' +
        '<p class="table-hint" data-advice-preview-destination></p>' +
        '<pre tabindex="0" data-advice-preview-body aria-label="' + html(t.payloadTitle) + '"></pre>' +
        '<div class="advice-payload-actions"><button type="button" class="btn-primary btn-small"' +
        ' data-advice-action="send" data-provider="' + provider + '" disabled>' +
        html(t.sendPreparedRequest) + '</button></div>' +
        '</details></div>';
    }

    return (
      '<section class="advice-effectiveness-body" data-advice-provider="' + provider + '" aria-labelledby="' + bodyId + '">' +
      '<div class="advice-effectiveness-heading"><h4 id="' + bodyId + '">' + html(t.title) +
      ' <span class="exp-pill">v2.3.1</span></h4><p>' + html(t.description) + '</p></div>' +
      '<p class="advice-candidate-note">' + html(t.candidateNotice) + '</p>' +
      '<ol class="advice-spine" data-advice-steps="2" aria-label="' + html(t.spineLabel) + '">' +
      step(1, t.observation, observations.map((item) => html(item)).join('<br>')) +
      step(2, t.evidence, html(evidenceText) + '<br><span class="advice-step-caveat">' + html(limitationText) + '</span>') +
      '</ol>' +
      recommendationHtml + payloadHtml +
      '<div class="advice-local-data-actions"><button type="button" class="btn-secondary btn-small"' +
      ' data-advice-action="clear" data-provider="' + provider + '">' +
      html(t.clearLocalData) + '</button></div>' +
      '</section>'
    );
  }

export function renderAdviceCard(this: WebviewHost): string {
    const t = I18n.t.popup;
    return (
      '<div class="action-card">' +
      '<div class="action-card-head">' +
      '<div class="action-card-titles">' +
      '<h3>' + t.adviceCardTitle + '</h3>' +
      '<p class="action-card-desc">' + t.adviceCardDesc + '</p>' +
      '</div>' +
      '<button class="btn-primary" data-action="getAdvice">' + t.getAdvice + '</button>' +
      '</div>' +
      this.renderAdviceEffectivenessBody('claude') +
      '</div>'
    );
  }

export function renderOptimizerCard(this: WebviewHost): string {
    const t = I18n.t.popup;
    const ai = t.adviceEffectiveness;
    const enabled = this.setting<boolean>('advice.optimizer.enabled', false);
    // Shared header: title (with an "experimental" tag) + purpose.
    const head = (action: string): string =>
      '<div class="action-card-head">' +
      '<div class="action-card-titles">' +
      '<h3>' + t.optimizerTitle +
      ' <span class="exp-pill">' + t.experimentalBadge + '</span></h3>' +
      '<p class="action-card-desc">' + t.optimizerDesc + '</p>' +
      '</div>' +
      action +
      '</div>';

    if (!enabled) {
      return (
        '<div class="action-card" data-advice-provider="optimizer">' +
        head(
          '<button class="btn-secondary btn-small" data-action="showTab" data-action-arg="settings">' +
            t.optimizerEnableBtn +
            '</button>'
        ) +
        '</div>'
      );
    }
    // Restore the last interaction so an auto-refresh re-render doesn't wipe it.
    const st = this.optimizerState;
    const ck = (b?: boolean): string => (b ? ' checked' : '');
    const draftVal = st ? this.escapeHtml(st.draft) : '';
    const hasResult = !!(st && (st.prompt || st.settings));
    const hasErr = !!(st && st.error);
    const hasPreview = !!(
      st && st.snapshotId && st.previewBody && st.previewSha256 && st.previewBytes !== undefined &&
      st.previewEndpoint && st.previewApiFormat && st.previewModel
    );
    const optimizerAdviceId = st?.adviceId ?? '';
    const optimizerFeedback = optimizerAdviceId
      ? this.adviceLocalState.feedback.find(
          (item) =>
            item.adviceId === optimizerAdviceId &&
            item.recommendationId === OPTIMIZER_FEEDBACK_RECOMMENDATION_ID,
        )
      : undefined;
    const optimizerSnoozedUntil = optimizerAdviceId
      ? adviceRecommendationSnoozedUntil(this.adviceLocalState, {
          provider: 'optimizer',
          surface: 'optimizer',
          recommendationId: OPTIMIZER_FEEDBACK_RECOMMENDATION_ID,
          nowEpochMs: Date.now(),
        })
      : null;
    const feedbackDisabled =
      !optimizerAdviceId || this.adviceLocalStateStatus !== 'ready' ? ' disabled' : '';
    const feedbackButton = (
      kind: 'helpful' | 'not-helpful' | 'applied',
      label: string,
      selected: boolean,
    ): string =>
      '<button type="button" class="advice-feedback-button' + (selected ? ' is-selected' : '') + '"' +
      ' data-advice-action="feedback" data-provider="optimizer"' +
      ' data-advice-id="' + this.escapeHtml(optimizerAdviceId) + '"' +
      ' data-recommendation-id="' + OPTIMIZER_FEEDBACK_RECOMMENDATION_ID + '"' +
      ' data-feedback-kind="' + kind + '" aria-pressed="' + String(selected) + '"' +
      feedbackDisabled + '><span aria-hidden="true">' + (selected ? '✓' : '○') +
      '</span> ' + this.escapeHtml(label) + '</button>';
    const optimizerFeedbackHtml =
      '<div id="optFeedback" class="advice-feedback-section" style="display:' +
      (hasResult && optimizerAdviceId ? '' : 'none') + '">' +
      '<h5>' + this.escapeHtml(ai.feedbackTitle) + '</h5>' +
      '<div class="advice-feedback-group" role="group" aria-label="' +
      this.escapeHtml(ai.feedbackTitle) + '">' +
      feedbackButton('helpful', ai.helpful, optimizerFeedback?.rating === 'helpful') +
      feedbackButton('not-helpful', ai.notHelpful, optimizerFeedback?.rating === 'not-helpful') +
      feedbackButton('applied', ai.applied, optimizerFeedback?.applied === 'applied') +
      '<button type="button" class="advice-feedback-button" data-advice-action="snooze" data-provider="optimizer"' +
      ' data-advice-id="' + this.escapeHtml(optimizerAdviceId) + '" data-recommendation-id="' +
      OPTIMIZER_FEEDBACK_RECOMMENDATION_ID + '" data-snooze-mode="' +
      (optimizerSnoozedUntil ? 'resume' : 'snooze') + '"' + feedbackDisabled + '>' +
      this.escapeHtml(optimizerSnoozedUntil ? ai.resume : ai.snooze) + '</button>' +
      '</div><p class="advice-local-note">' + this.escapeHtml(ai.feedbackLocalOnly) + '</p>' +
      (optimizerSnoozedUntil
        ? '<p class="advice-local-note">' + this.escapeHtml(ai.snoozedUntil.replace('{date}', this.formatAdviceSnoozeDate(optimizerSnoozedUntil))) + '</p>'
        : '') +
      '<p class="advice-inline-status" data-advice-feedback-status="optimizer"' +
      ' data-advice-id="' + this.escapeHtml(optimizerAdviceId) + '"' +
      ' data-recommendation-id="' + OPTIMIZER_FEEDBACK_RECOMMENDATION_ID +
      '" aria-live="polite"></p></div>';
    const optimizerSnoozedHtml = optimizerSnoozedUntil && optimizerAdviceId
      ? '<div class="advice-recommendation-snoozed" role="status">' +
        '<p class="advice-local-note">' + this.escapeHtml(ai.snoozedUntil.replace(
          '{date}',
          this.formatAdviceSnoozeDate(optimizerSnoozedUntil),
        )) + '</p>' +
        '<button type="button" class="advice-feedback-button" data-advice-action="snooze" data-provider="optimizer"' +
        ' data-advice-id="' + this.escapeHtml(optimizerAdviceId) + '" data-recommendation-id="' +
        OPTIMIZER_FEEDBACK_RECOMMENDATION_ID + '" data-snooze-mode="resume"' + feedbackDisabled + '>' +
        this.escapeHtml(ai.resume) + '</button></div>'
      : '';
    const optimizerResultHtml = optimizerSnoozedUntil
      ? ''
      : '<div id="optResult" class="opt-result" style="display:' + (hasResult ? '' : 'none') + '">' +
        '<h4 class="opt-subhead">' + t.optimizerPromptHeading + '</h4>' +
        '<div class="opt-output"><pre id="optPrompt">' +
        (st && st.prompt ? this.escapeHtml(st.prompt) : '') + '</pre>' +
        '<button class="opt-copy" data-copy="' + this.escapeHtml(t.optimizerCopy) +
        '" data-copied="' + this.escapeHtml(t.optimizerCopied) +
        '" title="' + this.escapeHtml(t.optimizerCopy) + '" data-action="copyOptPrompt">' +
        '<span class="opt-copy-ico">⧉</span><span class="opt-copy-lbl">' +
        this.escapeHtml(t.optimizerCopy) + '</span></button></div>' +
        '<h4 class="opt-subhead">' + t.optimizerSettingsHeading + '</h4>' +
        '<div id="optSettings" class="opt-settings" data-raw="' +
        (st && st.settings ? this.escapeHtml(st.settings) : '') + '">' +
        (st && st.settings ? this.escapeHtml(st.settings) : '') + '</div>' +
        optimizerFeedbackHtml + '</div>';
    const optimizerPreviewHtml = optimizerSnoozedUntil
      ? ''
      : '<details id="optPreview" class="advice-payload-preview"' + (hasPreview ? ' open' : '') +
        ' style="display:' + (hasPreview ? '' : 'none') + '" data-snapshot-id="' +
        (hasPreview ? this.escapeHtml(st!.snapshotId as string) : '') + '">' +
        '<summary><span>' + this.escapeHtml(ai.payloadTitle) +
        '</span><span class="advice-seal-stamp">SHA-256</span></summary>' +
        '<div class="advice-payload-meta"><span id="optPreviewBytes">' +
        (hasPreview ? this.escapeHtml(ai.payloadBytes.replace('{bytes}', String(st!.previewBytes))) : '') +
        '</span><code id="optPreviewDigest">' +
        (hasPreview ? this.escapeHtml(`SHA-256 ${st!.previewSha256}`) : '') +
        '</code></div><p id="optPreviewDestination" class="table-hint">' +
        (hasPreview ? this.escapeHtml(I18n.dashboardFeedback.destination + ': ' + st!.previewEndpoint + ' · ' + I18n.dashboardFeedback.protocol + ': ' + st!.previewApiFormat + ' · ' + I18n.dashboardFeedback.model + ': ' + st!.previewModel) : '') +
        '</p><pre id="optPreviewBody" tabindex="0">' +
        (hasPreview ? this.escapeHtml(st!.previewBody as string) : '') +
        '</pre><div class="advice-payload-actions"><button type="button" class="btn-primary btn-small"' +
        ' id="optSendBtn" data-action="sendOptimizer"' + (hasPreview ? '' : ' disabled') + '>' +
        this.escapeHtml(ai.sendPreparedRequest) +
        '</button><span>' + this.escapeHtml(ai.noNetworkTransport) + '</span></div></details>';
    const lens = (id: string, label: string, hint: string, on?: boolean): string =>
      '<label title="' + this.escapeHtml(hint) + '"><input type="checkbox" id="' + id + '"' +
      ck(on) + '> ' + this.escapeHtml(label) + '</label>';
    return (
      '<div class="action-card" data-advice-provider="optimizer">' +
      head('') +
      optimizerSnoozedHtml +
      '<p class="action-card-howto">' + t.optimizerHowto + '</p>' +
      '<textarea id="optDraft" class="opt-input" rows="4" placeholder="' +
      this.escapeHtml(t.optimizerPlaceholder) + '">' + draftVal + '</textarea>' +
      '<div class="opt-controls">' +
      lens('optResolve', t.optimizerResolve, t.optimizerResolveHint, st?.resolve) +
      lens('optDistil', t.optimizerDistil, t.optimizerDistilHint, st?.distil) +
      lens('optAesthetic', t.optimizerAesthetic, t.optimizerAestheticHint, st?.aesthetic) +
      '<button class="btn-primary" id="optRunBtn" data-run="' +
      this.escapeHtml(ai.previewPayload) + '" data-running="' +
      this.escapeHtml(t.optimizerRunning) + '" data-action="runOptimizer">' +
      ai.previewPayload + '</button>' +
      '</div>' +
      '<div id="optError" class="opt-error" style="display:' + (hasErr ? '' : 'none') + '">' +
      (hasErr ? this.escapeHtml(st!.error as string) : '') + '</div>' +
      optimizerPreviewHtml +
      optimizerResultHtml +
      '</div>'
    );
  }

type ClaudeInsights = ReturnType<WebviewHost['getAnalysis']>;

const scopedClaudeAnalyses = new WeakMap<WebviewHost, {
  records: readonly unknown[];
  key: string;
  result: ClaudeInsights;
}>();

function scopedClaudeAnalysis(host: WebviewHost): ClaudeInsights {
  // Keep the original helper usable by direct callers outside the Insights tab.
  if (host.currentTab !== 'insights') return host.getAnalysis();
  const bounds = host.getTimeRangeBounds();
  const zone = I18n.getTimezone();
  const key = JSON.stringify([bounds.startDayKey, bounds.endDayKey, zone, getPricingRevision()]);
  const previous = scopedClaudeAnalyses.get(host);
  if (previous?.key === key && previous.records === host.allRecords) return previous.result;
  const { records } = host.getClaudeRange('insights');
  // Records have already been reduced to inclusive civil days. Disable the
  // legacy elapsed-ms cutoff so a historical custom period remains analyzable.
  const days = Number.POSITIVE_INFINITY;
  const result: ClaudeInsights = {
    at: Date.now(),
    ttl: ClaudeDataLoader.estimateCacheTtl(records),
    churn: ClaudeDataLoader.estimateCacheChurnCost(records, days),
    byModel: ClaudeDataLoader.cacheStatsByModel(records, days),
    rightsizing: ClaudeDataLoader.modelRightsizing(records, days),
    health: ClaudeDataLoader.sessionHealth(records, days),
    hours: ClaudeDataLoader.activeHours(records, days, zone),
    skillRoi: ClaudeDataLoader.skillRoi(records, days),
  };
  scopedClaudeAnalyses.set(host, { key, records: host.allRecords, result });
  return result;
}

function insightRangeLabel(host: WebviewHost): string {
  const range = host.globalTimeRange ?? 'today';
  if (range === 'today') return I18n.t.popup.today;
  if (range === '7d') return I18n.t.providers.codex.last7Days;
  if (range === '30d') return I18n.t.providers.codex.last30Days;
  if (range === 'all') return I18n.t.popup.allTime;
  return range.startDate + ' → ' + range.endDate;
}

export function renderInsights(this: WebviewHost): string {
    if (!this.setting<boolean>('showInsights', true) || !this.allRecords || this.allRecords.length === 0) {
      return '';
    }
    const dc = claudeDiagnosticsCopyFor(I18n.getCurrentLanguage());
    const cards: string[] = [];
    const analysis = scopedClaudeAnalysis(this);
    const rangeLabel = this.currentTab === 'insights' ? insightRangeLabel(this) : dc.last30DaysTag;
    const money = (n: number): string => I18n.formatCurrency(n);

    // Cache-churn bill (缓存损耗账单).
    const churn = analysis.churn;
    if (churn && churn.wastedUsd >= 0.5) {
      cards.push(
        '<div class="insight-card">' +
          '<div class="insight-head"><span class="insight-title">' + this.escapeHtml(dc.cacheChurnTitle) + '</span>' +
          '<span class="insight-tag">' + this.escapeHtml(this.currentTab === 'insights' ? rangeLabel : dc.estimateLast30Days) + '</span></div>' +
          '<div class="insight-hero">' + money(churn.wastedUsd) + '</div>' +
          '<div class="insight-sub">' + this.escapeHtml(dc.cacheChurnSub) + '</div>' +
          '<div class="insight-split">' +
          '<span class="insight-pill"><b>' + money(churn.idleUsd) + '</b> · ' + this.escapeHtml(dc.idleGaps) + ' · ' + churn.idleCount + '×</span>' +
          '<span class="insight-pill"><b>' + money(churn.switchUsd) + '</b> · ' + this.escapeHtml(dc.modelSwitches) + ' · ' + churn.switchCount + '×</span>' +
          '</div>' +
          '<div class="insight-tip">' + this.escapeHtml(dc.cacheChurnTip) + '</div>' +
          '<div class="insight-note">' + this.escapeHtml(dc.cacheChurnNote) + '</div>' +
          '</div>'
      );
    }

    // Cache TTL by model / provider (optionally embedding global cache-warmth summary so Content shows one unified card).
    const byModel = analysis.byModel;
    const withTtl = byModel.filter((s) => s.ttlMin != null);
    if (byModel.length >= 2 && withTtl.length >= 1) {
      const maxTtl = Math.max(...withTtl.map((s) => s.ttlMin as number), 60);
      const ttlEst = this.setting<boolean>('showEfficiency', true) ? analysis.ttl : null;
      const mergedWarmthHtml = ttlEst
        ? '<div class="cache-warmth cache-warmth-inline" data-cache-warmth-merged="true">' +
          '<div>' + dc.cacheWarmthBody
            .replace('{est}', this.escapeHtml(String(ttlEst.estimateMin)))
            .replace('{cold}', this.escapeHtml(String(ttlEst.coldFromMin))) +
          '</div><div class="cache-warmth-inline-meta">' +
          this.escapeHtml(dc.cacheWarmthIntro.replace('{samples}', I18n.formatNumber(ttlEst.sampleN))) +
          '</div></div>'
        : '';
      const rows = byModel
        .map((s) => {
          const ttl = s.ttlMin;
          const w = ttl != null ? Math.max(4, Math.round((ttl / maxTtl) * 100)) : 0;
          const ttlLabel = ttl != null ? '~' + ttl + ' min' : '—';
          const hitPct = Math.round(s.hitRate * 100) + '%';
          const sub = hitPct + ' ' + dc.hitShort + ' · ' + I18n.formatNumber(s.tokens) + ' ' + dc.tokensShort;
          return (
            '<div class="cbm-row" title="' + this.escapeHtml(s.provider + ' · ' + ttlLabel + ' · ' + hitPct + ' ' + dc.hitShort + ' · ' + I18n.formatNumber(s.tokens) + ' ' + dc.tokensShort + ' · ' + s.turns + ' ' + dc.turnsUnit) + '">' +
            '<div class="cbm-label">' + this.escapeHtml(this.shortModelName(s.model)) +
            '<span class="cbm-provider">' + this.escapeHtml(s.provider) + '</span></div>' +
            '<div class="cbm-mid"><div class="cbm-track"><div class="cbm-fill" style="width:' + w + '%"></div></div>' +
            '<div class="cbm-sub">' + this.escapeHtml(sub) + '</div></div>' +
            '<div class="cbm-pct">' + this.escapeHtml(ttlLabel) + '</div>' +
            '</div>'
          );
        })
        .join('');
      cards.push(
        '<div class="insight-card">' +
          '<div class="insight-head"><span class="insight-title">' + this.escapeHtml(dc.cacheWarmthByModelTitle) + '</span>' +
          '<span class="insight-tag">' + this.escapeHtml(rangeLabel) + '</span></div>' +
          '<div class="insight-sub">' + this.escapeHtml(dc.cacheWarmthByModelSub) + '</div>' +
          mergedWarmthHtml +
          '<div class="cbm-list">' + rows + '</div>' +
          '<div class="insight-tip">' + this.escapeHtml(dc.cacheWarmthByModelTip) + '</div>' +
          '<div class="insight-note">' + this.escapeHtml(dc.cacheWarmthByModelNote) + '</div>' +
          '</div>'
      );
    }

    // Model right-sizing (C5) is DEFERRED, not rendered.
    void analysis.rightsizing;

    // Session health: big one-shot turns → a nudge toward more checkpoints.
    const health = analysis.health;
    if (health) {
      const bigK = Math.round(health.biggestOut / 1000);
      const sub = dc.bigOneShotSub
        .replace('{count}', I18n.formatNumber(health.jumboCount))
        .replace('{maxK}', I18n.formatNumber(bigK));
      cards.push(
        '<div class="insight-card">' +
          '<div class="insight-head"><span class="insight-title">' + this.escapeHtml(dc.bigOneShotTitle) + '</span>' +
          '<span class="insight-tag">' + this.escapeHtml(rangeLabel) + '</span></div>' +
          '<div class="insight-hero">' + Math.round(health.jumboSharePct) + '%</div>' +
          '<div class="insight-sub">' + this.escapeHtml(sub) + '</div>' +
          '<div class="insight-tip">' + this.escapeHtml(dc.bigOneShotTip) + '</div>' +
          '<div class="insight-note">' + this.escapeHtml(dc.bigOneShotNote) + '</div>' +
          '</div>'
      );
    }

    // Active hours: when in the day you actually drive work (24h sparkline).
    const hrs = analysis.hours;
    if (hrs) {
      const max = Math.max(...hrs.hours, 1);
      const pk = hrs.peakStart;
      const hh = (h: number): string => String(((h % 24) + 24) % 24).padStart(2, '0') + ':00';
      const bars = hrs.hours
        .map((v, h) => {
          const inPeak = (((h - pk) % 24) + 24) % 24 < 4;
          const height = Math.max(2, Math.round((v / max) * 100));
          return (
            '<div class="hr-col" title="' + hh(h) + ' · ' + I18n.formatNumber(v) + ' ' + this.escapeHtml(dc.tokensShort) + '">' +
            '<div class="hr-bar' + (inPeak ? ' pk' : '') + '" style="height:' + height + '%"></div>' +
            (h % 6 === 0 ? '<div class="hr-lab">' + String(h).padStart(2, '0') + '</div>' : '<div class="hr-lab"></div>') +
            '</div>'
          );
        })
        .join('');
      const sub = dc.activeHoursSub.replace('{pct}', String(Math.round(hrs.peakShare)));
      cards.push(
        '<div class="insight-card">' +
          '<div class="insight-head"><span class="insight-title">' + this.escapeHtml(dc.activeHoursTitle) + '</span>' +
          '<span class="insight-tag">' + this.escapeHtml(rangeLabel) + '</span></div>' +
          '<div class="insight-hero">' + hh(pk) + '–' + hh(pk + 4) + '</div>' +
          '<div class="insight-sub">' + this.escapeHtml(sub) + '</div>' +
          '<div class="hr-spark">' + bars + '</div>' +
          '<div class="insight-tip">' + this.escapeHtml(dc.activeHoursTip) + '</div>' +
          '</div>'
      );
    }

    // Skill ROI: output returned per $ spent, per skill/plugin.
    const roi = (analysis.skillRoi || []).slice().sort((a, b) => b.outPerUsd - a.outPerUsd);
    if (roi.length >= 2) {
      const maxRoi = Math.max(...roi.map((s) => s.outPerUsd), 1);
      const rows = roi
        .map((s) => {
          const short = s.name.includes(':') ? s.name.slice(s.name.indexOf(':') + 1) : s.name;
          const roiLabel = I18n.formatNumber(Math.round(s.outPerUsd));
          const w = Math.max(4, Math.round((s.outPerUsd / maxRoi) * 100));
          return (
            '<div class="cbm-row" title="' + this.escapeHtml(s.name + ' · ' + s.kind + ' · ' + roiLabel + ' ' + dc.outTokensPerUsd + ' · ' + money(s.costUsd) + ' · ' + s.turns + ' ' + dc.turnsUnit) + '">' +
            '<div class="cbm-label">' + this.escapeHtml(short) +
            '<span class="cbm-provider">' + this.escapeHtml(s.kind) + '</span></div>' +
            '<div class="cbm-mid"><div class="cbm-track"><div class="cbm-fill" style="width:' + w + '%"></div></div>' +
            '<div class="cbm-sub">' + this.escapeHtml(money(s.costUsd) + ' · ' + s.turns + ' ' + dc.turnsUnit) + '</div></div>' +
            '<div class="cbm-pct" title="' + this.escapeHtml(dc.outTokensPerUsd) + '">' + roiLabel + '<span class="cbm-unit">/$</span></div>' +
            '</div>'
          );
        })
        .join('');
      cards.push(
        '<div class="insight-card">' +
          '<div class="insight-head"><span class="insight-title">' + this.escapeHtml(dc.skillRoiTitle) + '</span>' +
          '<span class="insight-tag">' + this.escapeHtml(rangeLabel) + '</span></div>' +
          '<div class="insight-sub">' + this.escapeHtml(dc.skillRoiSub) + '</div>' +
          '<div class="cbm-list">' + rows + '</div>' +
          '<div class="insight-tip">' + this.escapeHtml(dc.skillRoiTip) + '</div>' +
          '<div class="insight-note">' + this.escapeHtml(dc.skillRoiNote) + '</div>' +
          '</div>'
      );
    }

    if (cards.length === 0) {
      return '';
    }
    return (
      '<div class="insights-panel"><h3>' + this.escapeHtml(dc.experimentalInsightsTitle) + '</h3>' +
      '<p class="table-hint">' + this.escapeHtml(dc.experimentalInsightsHint) + '</p>' +
      cards.join('') +
      '</div>'
    );
  }

export function canMergeCacheWarmthIntoInsights(this: WebviewHost): boolean {
    if (!this.setting<boolean>('showInsights', true) || !this.allRecords || this.allRecords.length === 0) {
      return false;
    }
    const analysis = scopedClaudeAnalysis(this);
    const byModel = analysis.byModel;
    return byModel.length >= 2 && byModel.some((s) => s.ttlMin != null);
  }

export function renderCacheWarmth(this: WebviewHost): string {
    if (!this.setting<boolean>('showEfficiency', true) || !this.allRecords || this.allRecords.length === 0) {
      return '';
    }
    if (this.canMergeCacheWarmthIntoInsights()) {
      return '';
    }
    const est = scopedClaudeAnalysis(this).ttl;
    if (!est) {
      return '';
    }
    const dc = claudeDiagnosticsCopyFor(I18n.getCurrentLanguage());
    const intro = dc.cacheWarmthIntro.replace('{samples}', I18n.formatNumber(est.sampleN));
    const body = dc.cacheWarmthBody
      .replace('{est}', this.escapeHtml(String(est.estimateMin)))
      .replace('{cold}', this.escapeHtml(String(est.coldFromMin)));
    return (
      '<div class="costly-panel"><h3>' + this.escapeHtml(dc.cacheWarmthTitle) + '</h3>' +
      '<p class="table-hint">' + this.escapeHtml(intro) + '</p>' +
      '<div class="cache-warmth">' + body + '</div>' +
      '</div>'
    );
  }

export function renderCostliestMessages(this: WebviewHost): string {
    const showPromptText = this.setting<boolean>('showCostliestMessages', false);
    const showNumericInsights = this.setting<boolean>('showInsights', true);
    if (!showPromptText && !showNumericInsights) {
      return '';
    }
    const top = this.currentTab === 'insights'
      ? ClaudeDataLoader.getCostliestMessages(this.getClaudeRange('insights').records)
      : this.costliestMessages || [];
    if (top.length === 0) {
      return '';
    }
    const t = I18n.t.popup;
    const dc = claudeDiagnosticsCopyFor(I18n.getCurrentLanguage());
    const detailRow = (label: string, value: string): string =>
      '<div class="costly-kv"><span>' + this.escapeHtml(label) + '</span><span>' + value + '</span></div>';
    const detailRowBold = (label: string, value: string): string =>
      '<div class="costly-kv costly-kv-strong"><span>' + this.escapeHtml(label) + '</span><span>' + value + '</span></div>';
    const fmtGap = (ms: number | undefined): string => {
      if (ms === undefined) {
        return dc.newConversation;
      }
      const m = Math.round(ms / 60000);
      if (m < 60) {
        return m + 'm';
      }
      const h = Math.floor(m / 60);
      return h < 24 ? h + 'h ' + (m % 60) + 'm' : (h / 24).toFixed(1) + 'd';
    };
    const driverOf = (m: CostlyMessage): string => {
      const parts: { key: string; v: number }[] = [
        { key: dc.driverCacheWrite, v: m.costCacheWrite },
        { key: dc.driverOutput, v: m.costOutput },
        { key: dc.driverUncachedInput, v: m.costInput },
        { key: dc.driverCacheRead, v: m.costCacheRead },
      ];
      parts.sort((a, b) => b.v - a.v);
      const share = m.cost > 0 ? Math.round((parts[0].v / m.cost) * 100) : 0;
      return `${parts[0].key} (${share}%)`;
    };
    let rows = '';
    top.forEach((m, i) => {
      const tokens = m.inputTokens + m.outputTokens + m.cacheCreationTokens + m.cacheReadTokens;
      const inputSide = m.inputTokens + m.cacheCreationTokens + m.cacheReadTokens;
      const hitRate = inputSide > 0 ? m.cacheReadTokens / inputSide : 0;
      const promptText = showPromptText && m.prompt && m.prompt.trim()
        ? m.prompt.trim()
        : dc.noPromptCaptured;
      const summaryLabel = showPromptText
        ? (promptText.length > 80 ? promptText.slice(0, 80) + '…' : promptText)
        : [
            this.shortModelName(m.model),
            m.projectName || '',
            I18n.formatNumber(tokens) + ' ' + dc.tokensShort,
          ].filter((x) => x).join(' · ');
      const summaryTitle = showPromptText ? promptText : summaryLabel;
      const truncated = !!(showPromptText && m.prompt && m.prompt.length >= 4000);
      const skillLabel = m.skill ? (m.plugin ? m.skill + ' · ' + m.plugin : m.skill) : '—';
      const costSplit =
        dc.writeShort + ' ' + I18n.formatCurrency(m.costCacheWrite) +
        ' · ' + dc.readShort + ' ' + I18n.formatCurrency(m.costCacheRead) +
        ' · ' + dc.outShort + ' ' + I18n.formatCurrency(m.costOutput) +
        ' · ' + dc.inShort + ' ' + I18n.formatCurrency(m.costInput);
      const causeBadges = (m.causes ?? [])
        .map((c) => '<span class="cause-badge">' + this.escapeHtml(dc.causeBadges[c] ?? c) + '</span>')
        .join('');
      const hasSplit = (m.cacheCreation5mTokens ?? 0) > 0 || (m.cacheCreation1hTokens ?? 0) > 0;
      const splitLine = hasSplit
        ? dc.cacheWrite5m + ' ' + I18n.formatNumber(m.cacheCreation5mTokens ?? 0) +
          ' (' + I18n.formatCurrency(m.costCacheWrite5m ?? 0) + ') · ' +
          dc.cacheWrite1h + ' ' + I18n.formatNumber(m.cacheCreation1hTokens ?? 0) +
          ' (' + I18n.formatCurrency(m.costCacheWrite1h ?? 0) + ')'
        : '';
      const hasThinking = (m.thinkingTokens ?? 0) > 0;
      const thinkLine = hasThinking
        ? I18n.formatNumber(m.thinkingTokens!) +
          ((m.costThinking ?? 0) > 0 ? ' (' + I18n.formatCurrency(m.costThinking!) + ')' : '')
        : '';
      const modePills = [
        m.effort ? 'effort: ' + m.effort : '',
        m.advisorModel ? dc.advisorCallsLabel + ': ' + this.shortModelName(m.advisorModel) : '',
        m.speed === 'fast' ? dc.fastModeTurnsLabel : '',
        m.inferenceGeo ? dc.regionalGeoTurnsLabel + ': ' + m.inferenceGeo : '',
        m.afterCompact ? dc.causeBadges['post-compact-rebuild'] : '',
      ].filter((x) => x).join(' · ');
      rows +=
        '<details class="costly-row" data-persist="costly-' + i + '"><summary>' +
        '<span class="costly-rank">' + (i + 1) + '</span>' +
        '<span class="costly-name" title="' + this.escapeHtml(summaryTitle) + '">' + this.escapeHtml(summaryLabel) + '</span>' +
        (causeBadges ? '<span class="costly-causes">' + causeBadges + '</span>' : '') +
        '<span class="costly-cost">' + I18n.formatCurrency(m.cost) + '</span>' +
        '</summary><div class="costly-detail">' +
        (showPromptText && m.prompt
          ? '<div class="costly-prompt">' + this.escapeHtml(promptText) + (truncated ? '\n' + dc.truncatedLabel : '') + '</div>'
          : !showPromptText
            ? '<div class="costly-prompt-hidden">' + this.escapeHtml(dc.promptHiddenHint) + '</div>'
            : '') +
        (causeBadges ? detailRow(dc.causesLabel, causeBadges) : '') +
        detailRow(dc.mainCostDriver, this.escapeHtml(driverOf(m))) +
        detailRowBold(dc.cacheHitRate, this.formatPercent(hitRate)) +
        detailRowBold(dc.timeSinceLastTurn, this.escapeHtml(fmtGap(m.gapMs)) +
          (m.gapMs !== undefined && m.gapMs > 5 * 60000 ? ' ⚠ ' + this.escapeHtml(dc.pastCacheTtlWarn) : '')) +
        (hitRate < 0.2 && m.prevModel && m.prevModel !== m.model
          ? detailRowBold(
              dc.likelyCause,
              this.escapeHtml(
                dc.causeModelSwitch
                  .replace('{prev}', this.shortModelName(m.prevModel))
                  .replace('{next}', this.shortModelName(m.model)),
              ),
            )
          : hitRate < 0.2 && m.gapMs !== undefined && m.gapMs > 5 * 60000
            ? detailRowBold(dc.likelyCause, this.escapeHtml(dc.causeColdIdle.replace('{gap}', fmtGap(m.gapMs))))
            : '') +
        detailRow(dc.costSplit, this.escapeHtml(costSplit)) +
        (splitLine ? detailRow(dc.cacheWriteSplitTitle, this.escapeHtml(splitLine)) : '') +
        (thinkLine ? detailRow(dc.exactThinkingLabel, this.escapeHtml(thinkLine)) : '') +
        (modePills ? detailRow(dc.effortDistributionTitle, this.escapeHtml(modePills)) : '') +
        detailRow(t.model, this.escapeHtml(m.model)) +
        detailRow(dc.skillLabel, this.escapeHtml(skillLabel)) +
        detailRow(t.totalTokens, I18n.formatNumber(tokens)) +
        detailRow(t.inputTokens, I18n.formatNumber(m.inputTokens)) +
        detailRow(t.outputTokens, I18n.formatNumber(m.outputTokens)) +
        detailRow(t.cacheCreation, I18n.formatNumber(m.cacheCreationTokens)) +
        detailRow(t.cacheRead, I18n.formatNumber(m.cacheReadTokens)) +
        detailRow(t.project, this.escapeHtml(m.projectName || '—')) +
        '</div></details>';
    });
    const title = showPromptText ? dc.topCostliestTitle : dc.topCostliestNumericTitle;
    const hint = showPromptText ? dc.topCostliestHint : dc.topCostliestNumericHint;
    return (
      '<div class="costly-panel" data-costly-mode="' + (showPromptText ? 'prompt' : 'numeric') + '"><h3>' +
      this.escapeHtml(title) + '</h3>' +
      '<p class="table-hint">' + this.escapeHtml(hint) + '</p>' +
      rows +
      '</div>'
    );
  }

export function renderUsageDiagnostics(this: WebviewHost, provider: SettingProvider): string {
    const throughput = this.setting<boolean>('showUsageThroughput', false);
    const changes = this.setting<boolean>('showUsageChange', false);
    if (!throughput && !changes) {
      this.usageDiagnosticsRenderCache = undefined;
      return '';
    }
    const copy = I18n.usageDiagnostics;
    const esc = (value: string): string => this.escapeHtml(value);
    const zone = resolveTimeZone(I18n.getTimezone());
    const now = Date.now();
    const today = dayKeyInZone(new Date(now), zone);
    const bounds = resolveGlobalTimeRange(this.globalTimeRange, zone, now);
    const latestClosed = rollingDayKeysFromDayKey(today, 2)[0] ?? today;
    const asOfDay = bounds.endDayKey < latestClosed ? bounds.endDayKey : latestClosed;
    const selectedDays = rollingDayKeysFromDayKey(asOfDay, 30).filter((day) => dayKeyInRange(day, bounds));
    const source = provider === 'codex' ? this.codexView
      : provider === 'antigravity' ? this.antigravityView : this.dailyDataForEveryDay;
    const diagnosticSource = provider === 'codex' ? this.codexView?.diagnosticDays : undefined;
    const diagnosticEndSource = provider === 'codex' ? this.codexView?.diagnosticDaysEnding : undefined;
    const claudeComplete = this.achievementCalendarTimeZone === zone && !!this.allTimeData &&
      !this.revokedAchievementEvidence?.has('claude');
    const key = [I18n.getCurrentLanguage(), zone, today, throughput, changes, claudeComplete,
      bounds.startDayKey, bounds.endDayKey].join('|');
    const previous = this.usageDiagnosticsRenderCache?.[provider];
    if (previous && previous.source === source && previous.diagnosticSource === diagnosticSource &&
        previous.diagnosticEndSource === diagnosticEndSource && previous.key === key) return previous.html;
    const selected = new Set(selectedDays);
    let days: readonly DiagnosticDay[] = [];
    if (throughput || changes) {
      if (provider === 'codex') {
        if (this.codexView?.periodCoverage.timeZone === zone) {
          const preferred = this.codexView.diagnosticDaysEnding?.(asOfDay);
          days = (preferred ?? this.codexView.diagnosticDays?.() ?? []).filter(({ day }) => selected.has(day));
        }
      } else if (provider === 'antigravity') {
        const view = this.antigravityView;
        if (view?.timeZone === zone) {
          // Only recorded days can contribute. There is no daily role breakdown.
          const complete = view.coverage.complete && !view.allTime.partial;
          days = view.dailyForHeatmap.filter(row => selected.has(row.day)).map(({day, totals, models}) => ({
            day, output: totals.output, processed: totals.processed,
            coverage: complete ? 'complete' : 'partial',
            models: Object.fromEntries(Object.entries(models).map(([model, tokens]) => [model, tokens.outputTotal])),
          }));
        }
      } else if (this.achievementCalendarTimeZone === zone) {
        days = adaptClaudeDiagnosticDays(this.dailyDataForEveryDay.filter(row => selected.has(row.date)), claudeComplete);
        // A complete accepted local census establishes idle days inside this
        // bounded range. Incomplete sources must never receive artificial zeros.
        if (claudeComplete) {
          const present = new Set(days.map(day => day.day));
          days = [...days, ...selectedDays.filter(day => !present.has(day)).map(day => ({
            day, output:0, processed:0, coverage:'complete' as const, models:{},
          }))];
        }
      }
    }
    const closedKeys = selectedDays.slice(-2);
    const [afterKey, beforeKey] = [...closedKeys].reverse();
    const before = days.find(({ day }) => day === beforeKey);
    const after = days.find(({ day }) => day === afterKey);
    const closedLabel = closedKeys.length ? closedKeys.join(' → ') : insightRangeLabel(this);
    let body = '';
    const method = (kind:string,content:string):string => '<details class="diagnostic-method" data-diagnostic-method="' + kind +
      '" data-persist="diagnostics:' + provider + ':method:' + kind + '"><summary>' + esc(I18n.visualization.evidenceDetails) +
      '</summary>' + content + '</details>';
    const section = (kind:string,title:string,content:string):string => '<section class="usage-diagnostic" data-diagnostic="' + kind +
      '"><h4 class="cbar-subhead">' + esc(title) + '</h4>' + content + '</section>';
    if (changes) {
      const dimensions = (['models','roles'] as const).map(dimension=>({dimension,result:diagnosticChange(before,after,zone,dimension)}));
      const primary = dimensions.find(row=>row.result.delta!==null);
      const signed = (value:number):string => (value>0?'+':'') + I18n.formatNumber(value);
      const labels: Record<string,string> = {unknown:copy.unknown,root:copy.root,subagent:copy.subagent,'approval-reviewer':copy.reviewer};
      const barRows = (result:typeof dimensions[number]['result']):string => {
        const maximum=result.rows.reduce((max,row)=>Math.max(max,Math.abs(row.delta)),1);
        return '<div class="cbar-list">' + result.rows.map(row=>'<div class="cbar-row"><div class="cbar-label" title="' + esc(row.key) + '">' +
          esc(labels[row.key]??row.key) + '</div><div class="cbar-track"><div class="cbar-fill cf-1" style="width:' +
          (100*Math.abs(row.delta)/maximum).toFixed(1) + '%"></div></div><div class="cbar-val" aria-label="' +
          esc(copy.before+': '+row.before+' · '+copy.after+': '+row.after) + '">' + esc(signed(row.delta)) + '</div></div>').join('') + '</div>';
      };
      let changeBody = '<p class="diagnostic-primary" data-diagnostic-result>' + (primary
        ? esc(I18n.visualization.observedChange.replace('{delta}',signed(primary.result.delta!))) : '—') + '</p>' +
        '<p class="diagnostic-context">' + esc(copy.basis + ' · ' + closedLabel + ' · ' + zone) + '</p>';
      if (primary) changeBody += '<p class="diagnostic-dimension-label">' + esc(primary.dimension==='models'?copy.model:copy.role) + '</p>' + barRows(primary.result);
      else changeBody += '<p class="diagnostic-quality">' + esc(copy.unavailable) + '</p>';
      for (const {dimension,result} of dimensions) {
        if (result.delta === null) continue;
        const label=dimension==='models'?copy.model:copy.role;
        changeBody += '<details data-persist="diagnostics:' + provider + ':' + dimension + '"><summary>' + esc(label) + ' · ' +
          esc(signed(result.delta)+' '+copy.tokenUnit) + '</summary>' +
            '<div class="diagnostic-evidence">' + result.rows.map(row=>'<div><span>' + esc(labels[row.key]??row.key) +
              '</span><span>' + esc(copy.before+': '+I18n.formatNumber(row.before)+' → '+copy.after+': '+I18n.formatNumber(row.after)) +
              '</span><strong>' + esc(signed(row.delta)) + '</strong></div>').join('') + '</div></details>';
      }
      const beforeHours=diagnosticThroughput(before,zone).hours,afterHours=diagnosticThroughput(after,zone).hours;
      if (primary) changeBody += method('change',
        (dimensions.every(({result}) => result.delta !== null) ? '<p class="table-hint">' + esc(copy.overlap) + '</p>' : '') +
        (beforeHours===undefined||afterHours===undefined?'':'<p class="table-hint">'+esc(copy.before+': '+beforeHours+' '+copy.hour+' · '+copy.after+': '+afterHours+' '+copy.hour)+'</p>'));
      body += section('change',copy.change,changeBody);
    }
    if (throughput) {
      const rate=diagnosticThroughput(after,zone);
      const rolling=diagnosticSevenDayPeak(days,asOfDay),peak=rolling?.history.exactWindowPeak;
      const quality=rate.status==='partial'?copy.partial:rate.value===null?copy.unavailable:'';
      body += section('throughput',copy.throughput,'<p class="diagnostic-primary" data-diagnostic-result><strong>' +
        (rate.value===null?'—':I18n.formatNumber(rate.value)) + '</strong> <span>' + esc(copy.outputPerHour) + '</span></p>' +
        '<p class="diagnostic-context">' + esc((afterKey ?? insightRangeLabel(this))+' · '+zone+(rate.hours===undefined?'':' · '+rate.hours+' '+copy.hour)) + '</p>' +
        (quality?'<p class="diagnostic-quality">'+esc(quality)+'</p>':'') + method('throughput','<p class="table-hint">'+esc(copy.throughputNote)+'</p><p class="table-hint">'+
          esc(copy.seven+' · '+(provider==='claude'?I18n.t.popup.totalTokens:I18n.t.providers[provider].processed))+': '+
          (peak&&peak.value.status==='exact'?esc(peak.value.units.toLocaleString(I18n.getLocale())+' Token · '+peak.startDay+' → '+peak.endDay):esc(copy.sevenUnavailable))+'</p>'));
    }
    const html = '<div class="daily-breakdown" data-usage-diagnostics="' + provider + '"><div class="section-header"><h3>' +
      esc(copy.title) + '</h3></div>' + body + '</div>';
    (this.usageDiagnosticsRenderCache ??= {})[provider] = { source, diagnosticSource, diagnosticEndSource, key, html };
    return html;
  }

type AnalysisRow = { label: string; value: number; color?: string };

function summaryMetric(host: WebviewHost, label: string, value: string): string {
  return '<div class="analysis-summary-metric"><strong>' + host.escapeHtml(value) +
    '</strong><span>' + host.escapeHtml(label) + '</span></div>';
}

// Keep bar lengths relative to the largest row, with shares of the stated total.
function analysisBars(host: WebviewHost, rows: AnalysisRow[], total: number): string {
  if (total <= 0 || !rows.length) return '';
  const max = rows.reduce((n, row) => Math.max(n, row.value), 1);
  return '<div class="cbar-list">' + rows.map(({ label, value, color }) => {
    const safe = host.escapeHtml(label);
    return '<div class="cbar-row"><div class="cbar-label" title="' + safe + '">' + safe + '</div>' +
      '<div class="cbar-track"><div class="cbar-fill ' + (color ?? 'cf-1') + '" style="width: ' +
      (value / max * 100).toFixed(1) + '%;"></div></div>' +
      '<div class="cbar-val">' + I18n.formatNumber(value) + '</div>' +
      '<div class="cbar-pct">' + (value / total * 100).toFixed(1) + '%</div></div>';
  }).join('') + '</div>';
}

function analysisStats(host: WebviewHost, entries: [string, string][]): string {
  return '<div data-analysis-stats>' + entries.map(([label, value]) =>
    '<div><span>' + host.escapeHtml(label) + '</span><strong>' + host.escapeHtml(value) + '</strong></div>'
  ).join('') + '</div>';
}

function renderTokenAnalysis(host: WebviewHost, provider: 'codex' | 'antigravity', data: {
  total: { input: number; cachedInput: number; output: number; processed: number };
  cacheKnown: boolean;
  partial: boolean;
  sessions?: number;
  models: AnalysisRow[];
  behavior: string;
}): string {
  const { total, partial, sessions, cacheKnown, behavior } = data;
  const copy = I18n.t.providers[provider];
  const esc = (s: string) => host.escapeHtml(s);
  const title = copy.tokenComposition + ' · ' + insightRangeLabel(host);
  const heading = '<div class="daily-breakdown" data-analysis-summary="' + provider +
    '"><div class="section-header"><h3>' + esc(title) + '</h3></div>';
  const status = partial ? '<p class="table-hint">' + esc(I18n.usageDiagnostics.partial) + '</p>' : '';
  if (!total.processed) {
    return heading + '<p class="table-hint">' + esc(partial ? I18n.usageDiagnostics.unavailable : I18n.t.companion.noData) + '</p></div>';
  }

  // Cached input is included in input, just as reasoning is included in output.
  const canSplit = cacheKnown && total.cachedInput >= 0 && total.cachedInput <= total.input;
  const cache = canSplit && total.input > 0 ? Math.round(100 * total.cachedInput / total.input) + '%' : '—';
  const rows: AnalysisRow[] = canSplit ? [
    { label: copy.freshInput, value: total.input - total.cachedInput },
    { label: copy.cachedInput, value: total.cachedInput, color: 'cf-3' },
  ] : [{ label: I18n.t.providers.codex.input, value: total.input }];
  rows.push({ label: copy.output, value: total.output, color: 'cf-2' });

  const grouped = new Map<string, number>();
  for (const {label, value} of data.models) {
    if (value > 0) grouped.set(label, (grouped.get(label) ?? 0) + value);
  }
  const models = Array.from(grouped, ([label, value]) => ({label, value})).sort((a, b) => b.value - a.value);
  const sessionLabel = provider === 'codex' ? I18n.t.providers.codex.threads : I18n.t.providers.antigravity.sessionsCount;
  const behaviorLabel = provider === 'codex' ? I18n.t.providers.codex.behavior : copy.sessions;
  return heading + status + '<div class="analysis-summary-metrics">' +
    summaryMetric(host, I18n.t.popup.totalTokens, I18n.formatNumber(total.processed)) +
    summaryMetric(host, I18n.t.popup.cacheHitRate, cache) +
    summaryMetric(host, sessionLabel, sessions === undefined ? '—' : I18n.formatNumber(sessions)) +
    '</div>' + analysisBars(host, rows, total.processed) +
    (models.length ? '<details class="analysis-basis" data-persist="analysis:' + provider +
      ':models"><summary>' + esc(copy.models) + ' · ' + I18n.formatNumber(models.length) + '</summary>' +
      analysisBars(host, models, total.processed) + '</details>' : '') +
    (behavior ? '<details class="analysis-basis" data-persist="analysis:' + provider +
      ':behavior"><summary>' + esc(behaviorLabel) + '</summary>' + behavior +
      '<button type="button" class="detail-button" data-action="showTab" data-action-arg="sessions">' +
      esc(copy.sessions) + ' →</button></details>' : '') + '</div>';
}

function renderAntigravityAnalysis(host: WebviewHost): string {
  const projection = host.getAntigravityRange('insights');
  if (!projection || !host.antigravityView) return host.renderAntigravityEmptyState();
  const { scope, partial } = projection;
  const copy = I18n.t.providers.antigravity;
  const exactSessions = host.antigravityView.readUsageRange || scope === host.antigravityView.allTime;
  const counts: [string, string][] = [
    [copy.turns, I18n.formatNumber(scope.totals.turns)],
    [copy.checkpoints, I18n.formatNumber(scope.totals.checkpoints)],
  ];
  if (exactSessions) {
    counts.push([copy.rootSessions, I18n.formatNumber(scope.rootSessions)],
      [copy.subagents, I18n.formatNumber(scope.subagentSessions)]);
    const unknown = scope.sessions - scope.rootSessions - scope.subagentSessions;
    if (unknown > 0) counts.push([copy.unknownRole, I18n.formatNumber(unknown)]);
  }
  return renderTokenAnalysis(host, 'antigravity', {
    total: scope.totals, cacheKnown: true, partial, sessions: exactSessions ? scope.sessions : undefined,
    models: scope.models.map(row => ({label: row.baseModel || row.model, value: row.totals.processed})),
    behavior: analysisStats(host, counts),
  }) + host.renderUsageDiagnostics('antigravity');
}

export function renderContentData(this: WebviewHost, provider: SettingProvider = 'claude'): string {
    if (provider === 'antigravity') return renderAntigravityAnalysis(this);
    if (provider === 'codex') {
      const view = this.codexView;
      const copy = I18n.t.providers.codex;
      if (!view) {
        return this.renderCodexEmptyState() + this.renderUsageDiagnostics('codex');
      }
      const projection = this.getCodexRange('insights');
      if (!projection) return this.renderCodexEmptyState();
      const selected = this.globalTimeRange;
      const scopeKey = typeof selected === 'object' ? 'custom' : selected;
      const scope = projection.scope;
      const behavior = behaviorView(scope);
      const percent = (value: number): string => `${Math.round(Math.max(0, Math.min(1, value)) * 100)}%`;
      const insightBadgeFor = (insight: CodexInsight): string => {
        const ev = insight.evidence;
        switch (insight.kind) {
          case 'multi-agent-share':
            return percent(behavior.childFreshShare) + ' · ' + I18n.formatTokensCompact(Number(ev.subagentFresh ?? 0));
          case 'effort-comparison': {
            const hi = Number(ev.highEffortFresh ?? 0);
            const tot = hi + Number(ev.lowMediumEffortFresh ?? 0);
            const pct = tot > 0 ? Math.round((hi / tot) * 100) : Math.round(behavior.highEffortFreshShare * 100);
            return `${String(ev.observedEffort ?? 'high')} ${pct}%`;
          }
          case 'post-patch-tool-intensity': {
            const p = Number(ev.patchCalls ?? 0);
            const t = Number(ev.postPatchToolCalls ?? 0);
            return p > 0 ? `${(t / p).toFixed(1)}× / patch` : `${t} tools`;
          }
          case 'cache-context':
            return `${Number(ev.processedToFreshRatio ?? behavior.processedToFreshRatio).toFixed(1)}× · ${copy.cacheShare} ${Math.round(Number(ev.cachedInputShare ?? behavior.cacheShare) * 100)}%`;
          case 'approval-reviewer-share':
            return percent(behavior.approvalReviewerFreshShare) + ' · ' + I18n.formatTokensCompact(Number(ev.approvalReviewerFresh ?? 0));
        }
      };
      const optimize = this.setting('codex.optimization.enabled', true);
      const detailed = view.readUsageRange || scope === view.allTime || scope === view.today ||
        scope === view.last7Days || scope === view.last30Days;
      const fresh = scope.cacheInputComplete !== false && scope.total.fresh > 0;
      const effort = scope.efforts.filter(row => row.totals.fresh > 0)
        .map(row => ({label: row.key === 'unknown' ? I18n.usageDiagnostics.unknown : row.key, value: row.totals.fresh}));
      const behaviorSummary = optimize && detailed && scope.total.processed ? analysisStats(this, [
        [copy.childThreadsPerRootTask, scope.rootTasks ? behavior.childThreadsPerRootTask.toFixed(1) : '—'],
        [copy.highEffortFreshShare, fresh && scope.efforts.some(row => row.key !== 'unknown' && row.totals.fresh > 0)
          ? percent(behavior.highEffortFreshShare) : '—'],
        [copy.reasoningOutputShare, scope.total.output ? percent(behavior.reasoningOutputShare) : '—'],
        [copy.childFreshShare, fresh ? percent(behavior.childFreshShare) : '—'],
        [copy.approvalFreshShare, fresh ? percent(behavior.approvalReviewerFreshShare) : '—'],
        [copy.processedToFreshRatio, fresh ? behavior.processedToFreshRatio.toFixed(1) : '—'],
        [copy.postPatchToolCallsPerPatchCall, behavior.patchCalls ? behavior.postPatchToolCallsPerPatchCall.toFixed(1) : '—'],
        [copy.compactions, I18n.formatNumber(behavior.compactCount)],
      ]) + (fresh && effort.length ? '<h4 class="cbar-subhead">' + this.escapeHtml(copy.efforts + ' · ' + copy.fresh) +
        '</h4>' + analysisBars(this, effort, scope.total.fresh) : '') : '';
      const summary = renderTokenAnalysis(this, 'codex', {
        total: scope.total, cacheKnown: detailed && scope.cacheInputComplete !== false,
        partial: projection.partial, sessions: detailed ? scope.threads : undefined,
        models: scope.models.map(row => ({label: row.key === 'unknown' ? I18n.usageDiagnostics.unknown : row.key, value: row.totals.processed})),
        behavior: behaviorSummary,
      });
      const diagnostics = this.renderUsageDiagnostics('codex');
      if (!optimize) return summary + diagnostics;
      // Only the tool-count observation is independent of cache evidence.
      const insights = detailed && scope.total.processed
        ? buildCodexInsights(scope, scopeKey).filter(insight => fresh || insight.kind === 'post-patch-tool-intensity')
        : [];
      const insightHtml = insights.length === 0 ? ''
        : '<div class="model-list">' + insights.map((insight) => {
            const evidence = Object.entries(insight.evidence).map(([key, value]) => {
              const label = copy.insightEvidenceLabels[key as keyof typeof copy.insightEvidenceLabels] ?? key;
              const formattedValue = typeof value === 'number'
                ? ((key === 'cachedInputShare' || key === 'reasoningOutputShare')
                    ? `${Math.round(value * 100)}%`
                    : key === 'processedToFreshRatio'
                      ? `${value.toFixed(1)}×`
                      : I18n.formatNumber(value))
                : String(value);
              return '<span><span class="model-stat-label">' + this.escapeHtml(label) + '</span><strong>' +
                this.escapeHtml(formattedValue) + '</strong></span>';
            }).join('');
            return '<details class="model-item" data-persist="codex-insight:' + this.escapeHtml(insight.kind) + '"><summary class="model-header"><span class="model-name">' +
              this.escapeHtml(copy.insightTitles[insight.kind]) + '</span><span data-codex-insight-badge>' +
              this.escapeHtml(insightBadgeFor(insight)) + '</span></summary>' +
              '<p class="model-details"><strong>' + this.escapeHtml(copy.insightObservation) + ':</strong> ' +
              this.escapeHtml(copy.insightObservations[insight.kind]) + '</p>' +
              '<p class="model-details"><strong>' + this.escapeHtml(copy.insightConditionalAction) + ':</strong> ' +
              this.escapeHtml(copy.insightTips[insight.kind]) + '</p>' +
              '<div class="model-details model-details-stacked">' + evidence + '</div></details>';
          }).join('') + '</div>';
      const advice = this.renderAdviceEffectivenessBody('codex');
      return summary + insightHtml + diagnostics + (advice
        ? '<div class="action-card"><div class="action-card-head"><div class="action-card-titles"><h3>' +
          this.escapeHtml(copy.optimization) + '</h3></div></div>' + advice + '</div>'
        : '');

    }
    const t = I18n.t.popup;
    const topCards = this.renderAdviceCard() + this.renderOptimizerCard();
    const usage = this.getClaudeRange('overview').data;
    const usageTelemetry = this.renderClaudeNativeTelemetry(usage);
    // Text-derived content categories are materialized for the original
    // 30-day analysis window. Other ranges still have exact usage telemetry
    // and attribution, without re-reading transcript contents.
    const analysis = this.globalTimeRange === '30d' ? this.contentAnalysis : null;
    if (!analysis || analysis.categories.length === 0 || analysis.totalEstimatedTokens === 0) {
      return usageTelemetry + this.renderUsageDiagnostics('claude') + topCards + (this.renderAttributionSection() ||
        '<div class="no-data"><p>' + I18n.t.popup.noDataMessage + '</p></div>');
    }

    // Calibration (Phase 8): scale the text-length category estimates to the
    // EXACT billed totals — assistant-side categories to real output tokens,
    // input-side to real (input + cache-creation). Within-side relative shares
    // stay as estimated; the cross-side ratio (e.g. tool-results vs assistant
    // output) is corrected to billing reality. Toggle: analysis.calibrate.
    const calibrateOn = this.setting<boolean>('analysis.calibrate', true);
    const cal = calibrateOn && analysis.calibration ? analysis.calibration : null;
    const ASSISTANT_CATS = new Set(['assistantText', 'assistantThinking', 'toolCalls']);
    const INPUT_CATS = new Set(['userPrompts', 'toolResults']);
    let estAssistant = 0;
    let estInput = 0;
    analysis.categories.forEach((c) => {
      if (ASSISTANT_CATS.has(c.key)) {
        estAssistant += c.estimatedTokens;
      } else if (INPUT_CATS.has(c.key)) {
        estInput += c.estimatedTokens;
      }
    });
    const factorFor = (key: string): number => {
      if (!cal) {
        return 1;
      }
      if (ASSISTANT_CATS.has(key)) {
        return estAssistant > 0 ? cal.realOutputTokens / estAssistant : 1;
      }
      if (INPUT_CATS.has(key)) {
        return estInput > 0 ? cal.realInputSideTokens / estInput : 1;
      }
      return 1;
    };
    const tokensFor = (key: string, estTokens: number): number => Math.round(estTokens * factorFor(key));
    const total = cal
      ? analysis.categories.reduce((sum, c) => sum + tokensFor(c.key, c.estimatedTokens), 0)
      : analysis.totalEstimatedTokens;

    const catLabel = (key: string): string => {
      switch (key) {
        case 'userPrompts':
          return t.catUserPrompts;
        case 'assistantText':
          return t.catAssistantText;
        case 'assistantThinking':
          return t.catAssistantThinking;
        case 'toolCalls':
          return t.catToolCalls;
        case 'toolResults':
          return t.catToolResults;
        default:
          return key;
      }
    };
    const catColor: Record<string, string> = {
      userPrompts: 'cf-1',
      assistantText: 'cf-2',
      assistantThinking: 'cf-3',
      toolCalls: 'cf-4',
      toolResults: 'cf-5',
    };

    const catRows = analysisBars(this, analysis.categories.map(c => ({
      label: catLabel(c.key), value: tokensFor(c.key, c.estimatedTokens), color: catColor[c.key],
    })), total);

    let toolSection = '';
    if (analysis.toolResultBreakdown.length > 0) {
      // Tool results are input-side; scale by the same factor as toolResults.
      toolSection = analysisBars(this, analysis.toolResultBreakdown.map(s => ({
        label: s.key, value: tokensFor('toolResults', s.estimatedTokens), color: 'cf-4',
      })), total);
    }

    // Calibrated figures are exact-anchored; estimates are text-length only.
    const totalLabel = cal ? t.calibratedTokens : t.estTokens;
    const totalPrefix = cal ? '' : '~';
    const noteLine = cal ? t.calibratedNote : t.estimatedNote;

    const categorySummary = (key:string):string => {
      const category=analysis.categories.find(row=>row.key===key);
      return category ? totalPrefix+I18n.formatNumber(tokensFor(key,category.estimatedTokens)) : '—';
    };
    return '<div class="daily-breakdown" data-analysis-summary="claude"><div class="section-header"><h3>' + t.contentAnalysis + '</h3></div>' +
      '<p class="table-hint">' + t.last30days + ' · ' + noteLine + '</p><div class="analysis-summary-metrics">' +
      summaryMetric(this,totalLabel,totalPrefix+I18n.formatNumber(total)) + summaryMetric(this,t.catToolResults+' · Token',categorySummary('toolResults')) +
      summaryMetric(this,t.catAssistantText+' · Token',categorySummary('assistantText')) + '</div>' + catRows +
      (toolSection?'<details class="analysis-basis" data-persist="analysis:claude:tools"><summary>'+t.byTool+'</summary>'+toolSection+'</details>':'') +
      '</div>' + usageTelemetry + this.renderUsageDiagnostics('claude') + this.renderAttributionSection() + topCards;

  }
