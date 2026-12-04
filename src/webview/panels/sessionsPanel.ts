import * as vscode from 'vscode';
import { ClaudeDataLoader } from '../../dataLoader';
import { I18n, HEATMAP_ARTIFACT_TRANSLATIONS, achievementCopyFor, achievementAppearanceCopyFor, achievementEffortCopyFor, weeklyQuotaPaceCopy, achievementRecordStatusCopyFor, achievementEvidenceHintCopyFor } from '../../i18n';
import {
  SETTINGS,
  SettingsStore,
  SettingProvider,
  SettingView,
  settingAppliesToProvider,
} from '../../settings';
import { buildResumeCommand, isUsableCwd, isValidSessionId, isUnderDir } from '../../sessionResume';
import { claudeDiagnosticsCopyFor, claudeQuotaCopyFor } from '../../claudeUiCopy';
import {
  CodexDailyUsageView,
  CodexMetricTotals,
  CodexHourlyUsageView,
  CodexProjectUsageView,
  CodexThreadUsageView,
  CodexUsageScopeView,
  CodexUsageView,
  tokenComposition,
} from '../../providers/codex/codexUsage';
import { createCodexLocalizedFormatters } from '../../codexFormat';
import {
  AttributionScope,
  BranchUsage,
  ClaudeSessionCostState,
  CostlyMessage,
  ClaudeApiUsageResponse,
  ContentAnalysis,
  ProjectGroup,
  ProjectUsage,
  SessionData,
  SessionUsage,
  UsageAttribution,
  UsageData,
  WorkflowUsage,
} from '../../types';
import {
  dayKeyInZone,
  formatHourLabel,
  resolveTimeZone,
  rollingDayKeys,
  rollingDayKeysFromDayKey,
} from '../../dateKeys';
import type { WebviewHost } from '../types';
import { renderEnhancedSessionToolbar, sessionDrilldownLabels, sessionDrilldownKey, sessionRowMetadata } from '../sessionDrilldownMarkup';
import { renderSessionDrawerTrigger } from './sessionDrawer';

export function renderSessionData(this: WebviewHost, provider: SettingProvider = 'claude'): string {
    if (provider === 'antigravity') {
      return this.renderAntigravitySessionData();
    }
    const toolbar = renderEnhancedSessionToolbar(this);
    if (provider === 'codex') {
      const copy = I18n.t.providers.codex;
      const sessions = this.getCodexRange('sessions')?.sessions ?? [];
      const subtotal = this.renderCodexIndexedSubtotal(
        this.codexView?.allTime.indexedSubtotal,
      );
      if (sessions.length === 0) {
        return subtotal + toolbar + '<div class="no-data"><p>' + this.escapeHtml(copy.noThreadData) + '</p></div>';
      }
      const formatters = createCodexLocalizedFormatters(I18n.getLocale(), I18n.getTimezone());
      const role = (value: CodexThreadUsageView['role']): string => {
        if (value === 'root') return copy.rootRole;
        if (value === 'subagent') return copy.childRole;
        if (value === 'approval-reviewer') return copy.approvalReviewerRole;
        return copy.unknownRole;
      };
      const models = [...new Set(sessions.flatMap((session) => session.models))].sort();
      const filterBar = '<div class="sess-filters"><div class="sess-filter" data-group="range">' +
        '<button class="sess-filter-btn active" data-range="all" data-action="sessionRange">' + this.escapeHtml(copy.all) + '</button>' +
        '<button class="sess-filter-btn" data-range="7" data-action="sessionRange">' + this.escapeHtml(copy.last7Days) + '</button>' +
        '<button class="sess-filter-btn" data-range="30" data-action="sessionRange">' + this.escapeHtml(copy.last30Days) + '</button>' +
        '</div>' + (models.length > 0
          ? '<select class="sess-model-select" title="' + this.escapeHtml(copy.models) +
            '" aria-label="' + this.escapeHtml(copy.models) + '" data-change="sessionModel">' +
            '<option value="all">' + this.escapeHtml(copy.all + ' ' + copy.models) + '</option>' +
            models.map((model) => '<option value="' + this.escapeHtml(model.toLowerCase()) + '">' + this.escapeHtml(model) + '</option>').join('') +
            '</select>'
          : '') + '</div>';
      const subagentParents = new Set(
        (this.codexView?.recentThreads ?? sessions).flatMap((session) => session.role === 'subagent'
          ? [session.parentViewKey, session.rootTaskViewKey] : []),
      );
      const rows = sessions.map((session) => {
        const title = session.title ?? session.agentNickname ?? copy.unnamedSession;
        const project = session.projectName ?? copy.unidentifiedProject;
        const model = session.models.join(', ') || copy.unavailable;
        const effort = session.efforts.join(', ') || copy.unavailable;
        const detailId = 'session-detail-' + session.viewKey;
        const detail = (label: string, value: string): string =>
          '<span data-session-detail-item><span class="model-stat-label">' + this.escapeHtml(label) +
          '</span><strong title="' + this.escapeHtml(value) + '">' + this.escapeHtml(value) + '</strong></span>';
        const dateKey = this.configuredDateTimeParts(new Date(session.observedAt)).dayKey;
        const cost = session.apiEquivalent;
        const metadata = sessionRowMetadata(this, {
          dateKeys: session.dayMembership?.length ? session.dayMembership : [dateKey],
          modelLabels: sessionDrilldownLabels('model', session.models.map((model) => [model, model])),
          projectLabels: sessionDrilldownLabels('project', [[session.projectViewKey, project]]),
          branchLabels: {},
          searchText: [title, session.sessionKey.slice(-8), project, session.projectDirectoryName, ...session.models].filter(Boolean).join(' '),
          hasSubagents: session.role === 'subagent' || subagentParents.has(session.viewKey),
          cost: cost && cost.pricedTokens > 0 ? cost.equivalentUsd : null,
          tokens: session.total.processed,
          cacheMisses: Math.max(0, session.total.input - session.total.cachedInput),
          observedAt: session.observedAt,
        });
        const mainRow = '<tr class="sort-row" data-session-row' + metadata + ' data-sort-time="' + session.observedAt + '" ' +
          'data-day-key="' + this.escapeHtml(dateKey) + '" ' +
          'data-sort-session="' + this.escapeHtml(title.toLowerCase()) + '" ' +
          'data-sort-project="' + this.escapeHtml(project.toLowerCase()) + '" ' +
          'data-sort-role="' + this.escapeHtml(session.role) + '" ' +
          'data-sort-processed="' + session.total.processed + '" data-sort-fresh="' + session.total.fresh + '" ' +
          'data-sort-output="' + session.total.output + '" data-sort-reasoning="' + session.total.reasoning + '" ' +
          'data-sort-duration="' + session.durationMs + '" data-models="' +
          this.escapeHtml(session.models.join('|').toLowerCase()) + '">' +
          '<td class="date-cell">' + this.escapeHtml(formatters.formatDateTime(session.observedAt)) + '</td>' +
          '<td class="name-cell"><div class="model-header" data-session-thread-layout>' +
          '<button class="session-action" data-session-detail-toggle type="button" aria-expanded="false" aria-controls="' +
          this.escapeHtml(detailId) + '" title="' + this.escapeHtml(copy.expand) +
          '" data-action="toggleSessionDetails">▶</button><div class="model-details" data-session-thread-copy>' +
          '<div class="model-name" data-session-thread-title title="' + this.escapeHtml(title) + '">' +
          renderSessionDrawerTrigger(this, { provider: 'codex', session, title }) + '</div>' +
          '<div class="model-details" data-session-thread-role>' + this.escapeHtml(role(session.role)) + '</div></div></div></td>' +
          '<td class="project-cell"><div class="project-name" title="' +
          this.escapeHtml(project) + '">' + this.escapeHtml(project) + '</div></td>' +
          '<td data-session-model title="' + this.escapeHtml(model) + '">' + this.escapeHtml(model) + '</td>' +
          '<td data-session-effort title="' + this.escapeHtml(effort) + '">' + this.escapeHtml(effort) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(session.total.processed) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(session.total.output) + '</td>' +
          '<td class="number-cell">' + this.escapeHtml(formatters.formatDuration(session.durationMs)) + '</td></tr>';
        const detailRow = '<tr data-sort-child data-session-detail id="' + this.escapeHtml(detailId) +
          '" data-expanded="false" style="display:none"><td colspan="8"><div class="model-details" data-session-detail-grid>' +
          detail(copy.parentThread, session.parentTitle ?? copy.unavailable) +
          detail(copy.input, I18n.formatNumber(session.total.input)) +
          detail(copy.freshInput, I18n.formatNumber(Math.max(0, session.total.input - session.total.cachedInput))) +
          detail(copy.cachedInput, I18n.formatNumber(session.total.cachedInput)) +
          detail(copy.fresh, I18n.formatNumber(session.total.fresh)) +
          detail(copy.reasoning, I18n.formatNumber(session.total.reasoning)) +
          '</div></td></tr>';
        return mainRow + detailRow;
      }).join('');
      const th = (key: string, label: string, title?: string): string =>
        '<th class="sortable" data-sortkey="' + key + '"' +
        (title ? ' title="' + this.escapeHtml(title) + '"' : '') + '>' + this.escapeHtml(label) + '</th>';
      return subtotal + '<div class="daily-breakdown"><h3>' + this.escapeHtml(copy.sessions) + '</h3>' +
        '<p class="table-hint">' + this.escapeHtml(I18n.t.popup.sortHint) + '</p>' + toolbar + filterBar +
        '<div class="session-list" id="sessionList"><div class="daily-table-container" tabindex="0">' +
        '<table class="daily-table sortable-table" data-provider-session-table>' +
        '<colgroup><col style="width:14%"><col style="width:22%"><col style="width:16%"><col style="width:12%">' +
        '<col style="width:8%"><col style="width:9%"><col style="width:8%"><col style="width:11%"></colgroup><thead><tr>' +
        th('time', copy.lastActive) + th('session', copy.threadLabel) + th('project', copy.projectLabel) +
        '<th>' + this.escapeHtml(copy.model) + '</th><th>' + this.escapeHtml(copy.efforts) + '</th>' +
        th('processed', copy.processed) + th('output', copy.output) +
        th('duration', copy.duration, copy.observedSessionDuration) +
        '</tr></thead><tbody>' + rows + '</tbody></table></div></div></div>';
    }
    const sessions = this.getClaudeRange('sessions').sessions;
    if (sessions.length === 0) {
      return toolbar + '<div class="no-data"><p>' + I18n.t.popup.noDataMessage + '</p></div>';
    }

    const t = I18n.t.popup;
    const dc = claudeDiagnosticsCopyFor(I18n.getCurrentLanguage());

    // Thinking share per session is only available while content analysis is
    // enabled or exact output_tokens_details.thinking_tokens was logged.
    const thinkingMap = this.contentAnalysis ? this.contentAnalysis.thinkingBySession : null;
    let hasAnyExactThinking = false;

    // Mark sessions outside the current workspace so the list can default to "this project".
    const workspacePath = vscode.workspace.workspaceFolders?.[0]?.uri.fsPath || '';
    let currentCount = 0;

    // The delete action touches local Claude Code history files, so it's
    // Resume + delete both ACT on the user's Claude Code (reopen / trash a log),
    // so they share one opt-in that's off by default — at odds with read-only.
    const showActions = this.setting<boolean>('enableSessionActions', false);
    // Read-only conversation viewer — on by default (it only reads local logs).
    const showViewer = this.setting<boolean>('showConversationViewer', true);
    // Active (hands-on) time per session — idle-capped, so it's not the raw
    // first→last span. Computed once for the whole table.
    const activeMap = ClaudeDataLoader.activeDurationBySession(this.allRecords);
    let rows = '';
    // Distinct short model names across all sessions → the model filter dropdown.
    const modelSet = new Set<string>();
    let subagentSessionCount = 0;
    let compactSessionCount = 0;
    const projectGroupsByChild = new Map<string, [string, string]>();
    for (const group of this.projectBreakdown ?? []) {
      for (const child of group.children) {
        projectGroupsByChild.set(sessionDrilldownKey('project', child.projectPath), [group.groupPath, group.groupName]);
      }
    }
    sessions.forEach((s) => {
      const d = s.data;
      const foreign = workspacePath
        ? !(isUnderDir(s.projectPath, workspacePath) || s.projectPath === workspacePath.replace(/[/\\]/g, '-'))
        : false;
      if (!foreign) { currentCount++; }
      // Conversation title (the name `claude --resume` shows); falls back to a
      // short session id so same-project rows stay distinguishable either way.
      const fullName = s.title || s.sessionId;
      const displayName = fullName.length > 40 ? fullName.slice(0, 40) + '…' : fullName;
      const ts = thinkingMap ? thinkingMap[s.sessionId] : undefined;
      const exactThinkingTokens = (d.exactThinkingRecords ?? 0) > 0 && (d.totalThinkingTokens ?? 0) > 0
        ? d.totalThinkingTokens!
        : null;
      if (exactThinkingTokens !== null) {
        hasAnyExactThinking = true;
      }
      const estimatedShare = ts && ts.assistantTotal > 0 ? ts.thinking / ts.assistantTotal : null;
      const thinkingShare = exactThinkingTokens !== null && d.totalOutputTokens > 0
        ? Math.min(1, exactThinkingTokens / d.totalOutputTokens)
        : estimatedShare;
      // Models that omit their raw reasoning (Fable 5 / Opus 4.8) log empty
      // thinking text, so the estimate reads ~0 even though thinking was on.
      const thinkingHidden = exactThinkingTokens === null && !!(ts && ts.hiddenThinking);
      // Calibrated absolute (Phase 8): thinking share × the session's EXACT
      // output tokens = a billing-anchored "real thinking tokens" figure.
      const realThinkingTokens = exactThinkingTokens !== null
        ? exactThinkingTokens
        : (thinkingShare !== null ? Math.round(thinkingShare * d.totalOutputTokens) : null);
      // Tooltip: exact/calibrated token figure + (for heavy sessions) the effort hint
      // + a note when part/all of the thinking is hidden by the model.
      const thinkingTitle = [
        realThinkingTokens !== null && realThinkingTokens > 0
          ? (exactThinkingTokens !== null
              ? I18n.formatNumber(realThinkingTokens) + ' ' + dc.exactThinkingLabel + ' (' + dc.thinkingExactTag + ')'
              : '~' + I18n.formatNumber(realThinkingTokens) + ' ' + t.thinkingTokensCalibrated)
          : '',
        thinkingShare !== null && thinkingShare > 0.6 ? t.effortHint : '',
        thinkingHidden ? t.thinkingHidden : '',
      ].filter((x) => x).join(' · ');
      // Cell text: exact/measurable share wins; else "hidden" when the model hid it;
      // else "-". A "*" marks a partial measurement when some turns were hidden.
      const thinkingCell =
        thinkingShare !== null && thinkingShare > 0
          ? this.formatPercent(thinkingShare) +
            (exactThinkingTokens !== null ? ' · ' + dc.thinkingExactTag : thinkingHidden ? '*' : '') +
            (thinkingShare > 0.6 ? ' ⚠' : '')
          : thinkingHidden
            ? t.thinkingHiddenShort
            : '-';
      // Distinct short model names for this session → the model filter matches on these.
      const rowModels = [...new Set(Object.keys(d.modelBreakdown || {}).map((m) => this.shortModelName(m)))];
      rowModels.forEach((m) => modelSet.add(m));
      const subagents = s.subagents ?? [];
      const compactCount = s.compactCount ?? 0;
      if (subagents.length > 0) subagentSessionCount += 1;
      if (compactCount > 0) compactSessionCount += 1;
      const hasTelemetry =
        subagents.length > 0 ||
        !!s.costState ||
        compactCount > 0 ||
        (d.cacheWriteSplit?.tokens1h ?? 0) > 0 ||
        !!(d.effortBreakdown && Object.keys(d.effortBreakdown).length > 0) ||
        !!(d.advisorInvocations && Object.keys(d.advisorInvocations).length > 0) ||
        (d.fastModeTurns ?? 0) > 0 ||
        (d.exactThinkingRecords ?? 0) > 0;
      const detailId = 'claude-session-detail-' + s.sessionId.replace(/[^A-Za-z0-9_-]/g, '_');
      const badges = [
        subagents.length > 0
          ? '<span class="session-badge">' + I18n.formatNumber(subagents.length) + ' ' + this.escapeHtml(dc.subagentCountBadge) + '</span>'
          : '',
        compactCount > 0
          ? '<span class="session-badge">' + this.escapeHtml(dc.compactionsLabel) + ' ×' + I18n.formatNumber(compactCount) + '</span>'
          : '',
      ].filter((x) => x).join('');
      const detailHtml = hasTelemetry ? this.renderClaudeSessionTelemetryDetail(s, dc) : '';
      const activeTipParts = [t.activeDurationHelp];
      if (s.costState) {
        if (s.costState.totalAPIDuration > 0) activeTipParts.push(dc.apiDurationLabel + ' ' + this.formatDurationMs(s.costState.totalAPIDuration));
        if (s.costState.totalToolDuration > 0) activeTipParts.push(dc.toolDurationLabel + ' ' + this.formatDurationMs(s.costState.totalToolDuration));
        if (s.costState.totalLinesAdded > 0 || s.costState.totalLinesRemoved > 0) {
          activeTipParts.push('+' + I18n.formatNumber(s.costState.totalLinesAdded) + '/-' + I18n.formatNumber(s.costState.totalLinesRemoved));
        }
      }
      const branchNames = s.branches ?? [];
      const modelNames = Object.keys(d.modelBreakdown || {});
      const group = projectGroupsByChild.get(sessionDrilldownKey('project', s.projectPath));
      const projectLabels: [string, string][] = [[s.projectPath || s.projectName, s.projectName]];
      if (group) projectLabels.push(group);
      const metadata = sessionRowMetadata(this, {
        dateKeys: s.dayMembership ?? [...new Set([s.startTime, s.endTime].map((date) => this.configuredDateTimeParts(date).dayKey))],
        modelLabels: sessionDrilldownLabels('model', modelNames.map((model) => [model, this.shortModelName(model)])),
        projectLabels: sessionDrilldownLabels('project', projectLabels),
        branchLabels: sessionDrilldownLabels('branch', branchNames.map((branch) => [branch, branch])),
        searchText: [s.title, s.sessionId.slice(-8), s.projectName, ...branchNames, ...modelNames, ...rowModels].filter(Boolean).join(' '),
        hasSubagents: subagents.length > 0,
        cost: d.totalCost,
        tokens: d.totalInputTokens + d.totalOutputTokens + d.totalCacheCreationTokens + d.totalCacheReadTokens,
        cacheMisses: d.totalInputTokens + d.totalCacheCreationTokens,
        observedAt: s.startTime.getTime(),
      });
      rows +=
        '<tr class="sort-row' + (foreign ? ' session-foreign' : '') + '" data-session-row' + metadata +
        ' data-sort-time="' + s.startTime.getTime() + '"' +
        ' data-day-key="' + this.escapeHtml(this.configuredDateTimeParts(s.startTime).dayKey) + '"' +
        ' data-models="' + this.escapeHtml(rowModels.join('|').toLowerCase()) + '"' +
        ' data-has-subagent="' + (subagents.length > 0 ? '1' : '0') + '"' +
        ' data-has-compact="' + (compactCount > 0 ? '1' : '0') + '"' +
        ' data-sort-session="' + this.escapeHtml(fullName.toLowerCase()) + '"' +
        ' data-sort-project="' + this.escapeHtml((s.projectName || '').toLowerCase()) + '"' +
        ' data-sort-context="' + s.peakContextTokens + '"' +
        ' data-sort-thinking="' + (thinkingShare ?? -1) + '"' +
        ' data-sort-duration="' + (s.endTime.getTime() - s.startTime.getTime()) + '"' +
        ' data-sort-active="' + (activeMap[s.sessionId] || 0) + '"' +
        this.usageSortAttrs(d) +
        '>' +
        '<td class="date-cell" title="' + this.escapeHtml(s.sessionId) + '">' +
        this.escapeHtml(this.formatDateTime(s.startTime)) +
        '</td>' +
        '<td class="name-cell" title="' + this.escapeHtml(fullName + ' (' + s.sessionId + ')') + '">' +
        (hasTelemetry
          ? '<button type="button" class="session-action session-detail-toggle" data-session-detail-toggle aria-expanded="false" aria-controls="' +
            this.escapeHtml(detailId) + '" title="' + this.escapeHtml(dc.telemetryDetails) +
            '" data-action="toggleSessionDetails">▶</button>'
          : '') +
        (showViewer && isValidSessionId(s.sessionId)
          ? renderSessionDrawerTrigger(this, { provider: 'claude', session: s, title: fullName, text: displayName })
          : this.escapeHtml(displayName)) +
        (badges ? '<span class="session-badges">' + badges + '</span>' : '') +
        '</td>' +
        this.renderProjectCell(s.projectName, s.projectPath) +
        '<td class="cost-cell">' + I18n.formatCurrency(d.totalCost) + '</td>' +
        '<td class="number-cell col-secondary">' + I18n.formatNumber(d.totalInputTokens) + '</td>' +
        '<td class="number-cell col-secondary">' + I18n.formatNumber(d.totalOutputTokens) + '</td>' +
        '<td class="number-cell col-secondary">' + I18n.formatNumber(d.totalCacheCreationTokens) + '</td>' +
        '<td class="number-cell col-secondary">' + I18n.formatNumber(d.totalCacheReadTokens) + '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(s.peakContextTokens) + '</td>' +
        '<td class="number-cell"' + (thinkingTitle ? ' title="' + this.escapeHtml(thinkingTitle) + '"' : '') + '>' +
        this.escapeHtml(thinkingCell) +
        '</td>' +
        '<td class="number-cell">' + I18n.formatNumber(d.messageCount) + '</td>' +
        '<td class="number-cell" title="' + this.escapeHtml(activeTipParts.join(' · ')) + '">' +
        this.escapeHtml(this.formatDurationMs(activeMap[s.sessionId] || 0)) +
        '</td>' +
        '<td class="number-cell col-secondary">' + this.escapeHtml(this.formatDuration(s.startTime, s.endTime)) + '</td>' +
        // Copy id / resume / delete actions; id re-validated host-side.
        '<td class="actions-cell">' +
        '<button class="session-action" title="' + this.escapeHtml(t.copySessionId) +
        '" data-session-id="' + this.escapeHtml(s.sessionId) + '" data-action="copySession">⧉</button>' +
        (showViewer && isValidSessionId(s.sessionId)
          ? renderSessionDrawerTrigger(this, { provider: 'claude', session: s, title: fullName, className: 'session-action', icon: true })
          : '') +
        (showActions
          ? '<button class="session-action" title="' + this.escapeHtml(t.resumeSession) +
            '" data-session-id="' + this.escapeHtml(s.sessionId) +
            '" data-cwd="' + this.escapeHtml(s.projectPath || '') + '" data-action="resumeSession">▶</button>'
          : '') +
        (showActions
          ? '<button class="session-action session-delete" title="' + this.escapeHtml(t.deleteSession) +
            '" data-session-id="' + this.escapeHtml(s.sessionId) +
            '" data-title="' + this.escapeHtml(fullName) + '" data-action="deleteSession">🗑</button>'
          : '') +
        '</td>' +
        '</tr>' +
        (hasTelemetry
          ? '<tr data-sort-child data-session-detail id="' + this.escapeHtml(detailId) +
            '" data-expanded="false" style="display:none"><td colspan="14">' + detailHtml + '</td></tr>'
          : '');
    });

    const th = (key: string, label: string, extraCls: string = ''): string =>
      '<th class="sortable' + (extraCls ? ' ' + extraCls : '') + '" data-sortkey="' + key + '">' + label + '</th>';

    // Filter bar above the table: time range · project · signal · model · compact columns.
    const total = sessions.length;
    const foreignCount = total - currentCount;
    const showToggle = !!workspacePath && currentCount > 0 && foreignCount > 0;
    const showSignalFilter = subagentSessionCount > 0 || compactSessionCount > 0;
    const modelOptions = [...modelSet]
      .sort()
      .map((m) => '<option value="' + this.escapeHtml(m.toLowerCase()) + '">' + this.escapeHtml(m) + '</option>')
      .join('');
    const filterBar =
      '<div class="sess-filters session-filter-bar">' +
      '<div class="sess-filter" data-group="range">' +
        '<button class="sess-filter-btn active" data-range="all" data-action="sessionRange">' + this.escapeHtml(t.sessionFilterAll) + '</button>' +
        '<button class="sess-filter-btn" data-range="today" data-action="sessionRange">' + this.escapeHtml(t.sessionRangeToday) + '</button>' +
        '<button class="sess-filter-btn" data-range="7" data-action="sessionRange">' + this.escapeHtml(t.sessionRange7d) + '</button>' +
        '<button class="sess-filter-btn" data-range="30" data-action="sessionRange">' + this.escapeHtml(t.sessionRange30d) + '</button>' +
      '</div>' +
      (showToggle
        ? '<div class="sess-filter" data-group="project">' +
          '<button class="sess-filter-btn" data-mode="current" data-action="sessionFilter">' + this.escapeHtml(t.sessionFilterCurrent) + ' (' + currentCount + ')</button>' +
          '<button class="sess-filter-btn active" data-mode="all" data-action="sessionFilter">' + this.escapeHtml(t.sessionFilterAll) + ' (' + total + ')</button>' +
          '</div>'
        : '') +
      (showSignalFilter
        ? '<div class="sess-filter" data-group="signal">' +
          '<button class="sess-filter-btn active" data-signal="all" data-action="sessionSignal">' + this.escapeHtml(dc.sessionSignalAll) + '</button>' +
          (subagentSessionCount > 0
            ? '<button class="sess-filter-btn" data-signal="subagent" data-action="sessionSignal">' + this.escapeHtml(dc.sessionSignalSubagent) + ' (' + subagentSessionCount + ')</button>'
            : '') +
          (compactSessionCount > 0
            ? '<button class="sess-filter-btn" data-signal="compact" data-action="sessionSignal">' + this.escapeHtml(dc.sessionSignalCompact) + ' (' + compactSessionCount + ')</button>'
            : '') +
          '</div>'
        : '') +
      (modelOptions
        ? '<select class="sess-model-select" title="' + this.escapeHtml(t.sessionModelAll) + '" data-change="sessionModel">' +
          '<option value="all">' + this.escapeHtml(t.sessionModelAll) + '</option>' +
          modelOptions +
          '</select>'
        : '') +
      '<button type="button" class="sess-filter-btn sess-cols-toggle" data-session-cols-toggle aria-pressed="false"' +
      ' data-label-compact="' + this.escapeHtml(dc.sessionColsCompact) + '"' +
      ' data-label-all="' + this.escapeHtml(dc.sessionColsAll) + '" data-action="toggleSessionColumns">' +
      this.escapeHtml(dc.sessionColsCompact) + '</button>' +
      '</div>';

    return (
      '<div class="daily-breakdown">' +
      '<h3>' + t.sessionBreakdown + '</h3>' +
      '<p class="table-hint">' + t.sortHint + '</p>' +
      toolbar + filterBar +
      '<div class="session-list" id="sessionList">' +
      '<div class="daily-table-container" tabindex="0">' +
      '<table class="daily-table sortable-table">' +
      '<thead><tr>' +
      th('time', t.startTime) +
      th('session', t.sessionTitle) +
      th('project', t.project) +
      th('cost', t.cost) +
      th('input', t.inputTokens, 'col-secondary') +
      th('output', t.outputTokens, 'col-secondary') +
      th('cachecreate', t.cacheCreation, 'col-secondary') +
      th('cacheread', t.cacheRead, 'col-secondary') +
      th('context', t.peakContext) +
      th('thinking', t.thinkingShare) +
      th('messages', t.messages) +
      '<th class="sortable" data-sortkey="active" title="' + this.escapeHtml(t.activeDurationHelp) + '">' + t.activeDuration + '</th>' +
      th('duration', t.duration, 'col-secondary') +
      '<th>' + t.sessionActions + '</th>' +
      '</tr></thead>' +
      '<tbody>' + rows + '</tbody>' +
      '</table>' +
      '</div>' +
      '</div>' +
      '<p class="table-hint">' + t.thinkingShare + ': ' +
      (hasAnyExactThinking
        ? this.escapeHtml(dc.exactThinkingLabel + ' (' + dc.thinkingExactTag + ') / ' + t.estimatedNote)
        : t.estimatedNote) + '</p>' +
      '</div>'
    );
  }

export function renderClaudeSessionTelemetryDetail(this: WebviewHost, 
    session: SessionUsage,
    dc: ReturnType<typeof claudeDiagnosticsCopyFor>,
  ): string {
    const t = I18n.t.popup;
    const d = session.data;
    const items: string[] = [];
    const kv = (label: string, value: string): void => {
      items.push(
        '<div class="session-telemetry-kv"><span class="session-telemetry-k">' + this.escapeHtml(label) +
        '</span><span class="session-telemetry-v">' + this.escapeHtml(value) + '</span></div>'
      );
    };

    if (session.costState) {
      const cs = session.costState;
      if (cs.totalAPIDuration > 0) kv(dc.apiDurationLabel, this.formatDurationMs(cs.totalAPIDuration));
      if (cs.totalToolDuration > 0) kv(dc.toolDurationLabel, this.formatDurationMs(cs.totalToolDuration));
      if (cs.totalLinesAdded > 0 || cs.totalLinesRemoved > 0) {
        kv(dc.linesChangedLabel, '+' + I18n.formatNumber(cs.totalLinesAdded) + ' / -' + I18n.formatNumber(cs.totalLinesRemoved));
      }
    }
    if (d.cacheWriteSplit && (d.cacheWriteSplit.tokens5m > 0 || d.cacheWriteSplit.tokens1h > 0)) {
      kv(
        dc.cacheWriteSplitTitle,
        dc.cacheWrite5m + ': ' + I18n.formatNumber(d.cacheWriteSplit.tokens5m) + ' · ' +
        dc.cacheWrite1h + ': ' + I18n.formatNumber(d.cacheWriteSplit.tokens1h),
      );
    }
    if ((d.exactThinkingRecords ?? 0) > 0 && (d.totalThinkingTokens ?? 0) > 0) {
      kv(
        dc.exactThinkingLabel,
        I18n.formatNumber(d.totalThinkingTokens!) +
        ((d.thinkingCost ?? 0) > 0 ? ' · ' + I18n.formatCurrency(d.thinkingCost!) : ''),
      );
    }
    if (d.effortBreakdown && Object.keys(d.effortBreakdown).length > 0) {
      const effortText = Object.entries(d.effortBreakdown)
        .sort((a, b) => b[1].cost - a[1].cost)
        .map(([tier, e]) => tier + ' ×' + I18n.formatNumber(e.count) + ' (' + I18n.formatCurrency(e.cost) + ')')
        .join(', ');
      kv(dc.effortDistributionTitle, effortText);
    }
    if (d.advisorInvocations && Object.keys(d.advisorInvocations).length > 0) {
      const adv = Object.entries(d.advisorInvocations)
        .sort((a, b) => b[1] - a[1])
        .map(([model, n]) => this.shortModelName(model) + ' ×' + I18n.formatNumber(n))
        .join(', ');
      kv(dc.advisorCallsLabel, adv);
    }
    if ((d.fastModeTurns ?? 0) > 0) {
      kv(dc.fastModeTurnsLabel, I18n.formatNumber(d.fastModeTurns!) + ' ' + dc.effortTurns);
    }
    if ((d.regionalGeoTurns ?? 0) > 0) {
      kv(dc.regionalGeoTurnsLabel, I18n.formatNumber(d.regionalGeoTurns!) + ' ' + dc.effortTurns);
    }
    if ((session.compactCount ?? 0) > 0) {
      kv(
        dc.compactionsLabel,
        '×' + I18n.formatNumber(session.compactCount!) +
        ((session.compactDroppedTokens ?? 0) > 0
          ? ' (' + I18n.formatNumber(session.compactDroppedTokens!) + ' ' + dc.droppedTokensLabel + ')'
          : ''),
      );
    }

    let durationSplitHtml = '';
    if (session.costState && session.costState.totalAPIDuration > 0 && session.costState.totalToolDuration > 0) {
      const apiMs = session.costState.totalAPIDuration;
      const toolMs = session.costState.totalToolDuration;
      const totalDur = apiMs + toolMs;
      const apiPct = Math.round((apiMs / totalDur) * 100);
      const toolPct = Math.max(0, 100 - apiPct);
      durationSplitHtml =
        '<div class="session-duration-split">' +
        '<div class="cost-comp-bar session-duration-bar">' +
        '<div class="cost-comp-seg seg-api-wait" style="width:' + apiPct + '%;"></div>' +
        '<div class="cost-comp-seg seg-tool-time" style="width:' + toolPct + '%;"></div>' +
        '</div>' +
        '<div class="cost-comp-legend">' +
        '<span class="legend-item"><span class="legend-dot seg-api-wait"></span>' +
        this.escapeHtml(dc.apiDurationLabel) + ': ' + this.escapeHtml(this.formatDurationMs(apiMs)) + ' (' + apiPct + '%)</span>' +
        '<span class="legend-item"><span class="legend-dot seg-tool-time"></span>' +
        this.escapeHtml(dc.toolDurationLabel) + ': ' + this.escapeHtml(this.formatDurationMs(toolMs)) + ' (' + toolPct + '%)</span>' +
        '</div></div>';
    }

    const telemetryGrid = items.length > 0
      ? '<div class="session-telemetry-grid">' + items.join('') + '</div>'
      : '';

    let treeHtml = '';
    const subagents = session.subagents ?? [];
    if (subagents.length > 0) {
      const main = session.mainData;
      const totalCost = Math.max(0.000001, d.totalCost);
      const treeRow = (
        label: string,
        typeText: string,
        rowData: UsageData,
        taskText?: string,
        isMain: boolean = false,
      ): string => {
        const models = Object.keys(rowData.modelBreakdown || {}).map((m) => this.shortModelName(m));
        const modelLabel = models.length > 0 ? [...new Set(models)].join(', ') : '—';
        const sharePct = d.totalCost > 0 ? Math.round((rowData.totalCost / totalCost) * 100) : 0;
        const tok = rowData.totalInputTokens + rowData.totalOutputTokens + rowData.totalCacheCreationTokens + rowData.totalCacheReadTokens;
        return (
          '<tr class="' + (isMain ? 'subagent-main-row' : 'subagent-child-row') + '">' +
          '<td><strong>' + this.escapeHtml(label) + '</strong>' +
          (taskText ? '<div class="subagent-task">' + this.escapeHtml(taskText) + '</div>' : '') + '</td>' +
          '<td>' + this.escapeHtml(typeText) + '</td>' +
          '<td>' + this.escapeHtml(modelLabel) + '</td>' +
          '<td class="cost-cell">' + I18n.formatCurrency(rowData.totalCost) + '</td>' +
          '<td class="number-cell">' + sharePct + '%</td>' +
          '<td class="number-cell">' + I18n.formatNumber(tok) + '</td>' +
          '<td class="number-cell">' + I18n.formatNumber(rowData.messageCount) + '</td>' +
          '</tr>'
        );
      };
      const childRows = subagents.map((sub) =>
        treeRow(
          sub.agentId,
          sub.workflowName ? sub.agentType + ' · ' + sub.workflowName : sub.agentType,
          sub.data,
          sub.task,
          false,
        )
      ).join('');
      treeHtml =
        '<div class="subagent-tree-wrap">' +
        '<div class="subagent-tree-title">' + this.escapeHtml(dc.subagentTreeTitle) + '</div>' +
        '<table class="subagent-tree-table"><thead><tr>' +
        '<th>' + this.escapeHtml(dc.subagentTaskLabel) + '</th>' +
        '<th>' + this.escapeHtml(dc.agentTypeLabel) + '</th>' +
        '<th>' + this.escapeHtml(t.model) + '</th>' +
        '<th>' + this.escapeHtml(t.cost) + '</th>' +
        '<th>' + this.escapeHtml(dc.sessionShareLabel) + '</th>' +
        '<th>' + this.escapeHtml(t.totalTokens) + '</th>' +
        '<th>' + this.escapeHtml(t.messages) + '</th>' +
        '</tr></thead><tbody>' +
        (main ? treeRow(dc.mainThreadLabel, dc.mainThreadLabel, main, undefined, true) : '') +
        childRows +
        '</tbody></table></div>';
    }

    return '<div class="session-detail-panel">' + durationSplitHtml + telemetryGrid + treeHtml + '</div>';
  }

export function formatDateTime(this: WebviewHost, date: Date, now: Date = new Date()): string {
    if (!date || isNaN(date.getTime()) || date.getTime() === 0) {
      return '-';
    }
    const { dayKey, hm } = this.configuredDateTimeParts(date);
    const todayKey = this.configuredDateTimeParts(now).dayKey;
    const [yesterdayKey] = rollingDayKeysFromDayKey(todayKey, 2);

    if (dayKey === todayKey) {
      return I18n.t.popup.today + ' ' + hm;
    }
    if (dayKey === yesterdayKey) {
      return I18n.t.popup.yesterday + ' ' + hm;
    }
    if (dayKey.slice(0, 4) === todayKey.slice(0, 4)) {
      return dayKey.slice(5) + ' ' + hm;
    }
    return dayKey;
  }

export function configuredDateTimeParts(this: WebviewHost, date: Date): { dayKey: string; hm: string } {
    if (!date || isNaN(date.getTime())) {
      return { dayKey: '', hm: '' };
    }
    const configuredTimeZone = I18n.getTimezone();
    if (!this.configuredDateTimeFormatter ||
        this.configuredDateTimeFormatter.configuredTimeZone !== configuredTimeZone) {
      this.configuredDateTimeFormatter = {
        configuredTimeZone,
        formatter: new Intl.DateTimeFormat('en-CA', {
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          hour: '2-digit',
          minute: '2-digit',
          hourCycle: 'h23',
          timeZone: resolveTimeZone(configuredTimeZone),
        }),
      };
    }
    const parts = this.configuredDateTimeFormatter.formatter.formatToParts(date);
    const value = (type: string): string => parts.find((part) => part.type === type)?.value ?? '';
    const year = value('year');
    const month = value('month');
    const day = value('day');
    const hour = value('hour');
    const minute = value('minute');
    return {
      dayKey: year && month && day ? `${year}-${month}-${day}` : '',
      hm: hour && minute ? `${hour}:${minute}` : '',
    };
  }

export function formatRate(this: WebviewHost, n: number): string {
    return '$' + parseFloat(n.toFixed(4)).toString();
  }

export function usageSortAttrs(this: WebviewHost, d: UsageData): string {
    return (
      ' data-sort-cost="' + d.totalCost +
      '" data-sort-input="' + d.totalInputTokens +
      '" data-sort-output="' + d.totalOutputTokens +
      '" data-sort-cachecreate="' + d.totalCacheCreationTokens +
      '" data-sort-cacheread="' + d.totalCacheReadTokens +
      '" data-sort-messages="' + d.messageCount + '"'
    );
  }

export function formatDuration(this: WebviewHost, start: Date, end: Date): string {
    if (!start || !end || isNaN(start.getTime()) || isNaN(end.getTime())) {
      return '-';
    }
    const ms = end.getTime() - start.getTime();
    if (ms <= 0) {
      return '<1m';
    }
    const totalMinutes = Math.round(ms / 60000);
    if (totalMinutes < 1) {
      return '<1m';
    }
    if (totalMinutes < 60) {
      return totalMinutes + 'm';
    }
    const hours = Math.floor(totalMinutes / 60);
    const minutes = totalMinutes % 60;
    return minutes > 0 ? hours + 'h ' + minutes + 'm' : hours + 'h';
  }

export function formatDurationMs(this: WebviewHost, ms: number): string {
    if (!(ms > 0)) {
      return '<1m';
    }
    return this.formatDuration(new Date(0), new Date(ms));
  }
