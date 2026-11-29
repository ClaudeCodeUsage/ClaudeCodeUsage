import {
  CodexInsightEvidenceKey,
  CodexInsightKind,
} from './providers/codex/codexInsights';
import type { BackgroundWorkReason } from './backgroundWorkState';

/** Copy contract retained for provider-aware renderers in webview.ts. */
export const CODEX_QUALITY_FLAGS = [
  'invalid-turn-context',
  'invalid-session-meta',
  'missing-pseudonymizer',
  'missing-token-info',
  'invalid-token-count',
  'counter-regression',
  'component-delta-clamped',
  'missing-parent',
  'index-backfill-incomplete',
  'ambiguous-session-identity',
  'invalid-json',
  'invalid-event-payload',
  'unknown-event',
  'invalid-event-timestamp',
  'oversized-jsonl-line',
  'truncated-jsonl',
  'replaced-jsonl',
  'stale-file',
  'stale-reset-required',
] as const;

export type CodexQualityFlag = (typeof CODEX_QUALITY_FLAGS)[number];

export interface CodexViewCopy {
  title: string;
  refresh: string;
  overview: string;
  explore: string;
  recommendations: string;
  usageTrend: string;
  daily: string;
  date: string;
  role: string;
  scope: string;
  threadLabel: string;
  unnamedSession: string;
  unidentifiedProject: string;
  parentThread: string;
  searchThreads: string;
  all: string;
  localDirectory: string;
  lastActive: string;
  expand: string;
  viewAllSessions: string;
  sortBy: string;
  rootRole: string;
  childRole: string;
  approvalReviewerRole: string;
  unknownRole: string;
  noDailyData: string;
  noMonthlyData: string;
  noThreadData: string;
  lastTask: string;
  last7Days: string;
  last30Days: string;
  allTime: string;
  behavior: string;
  settings: string;
  monthly: string;
  tokenComposition: string;
  freshInput: string;
  reasoningSubset: string;
  threadRoleComposition: string;
  childThreadsPerRootTask: string;
  childFreshShare: string;
  approvalFreshShare: string;
  highEffortFreshShare: string;
  processedToFreshRatio: string;
  reasoningOutputShare: string;
  postPatchToolCallsPerPatchCall: string;
  patchCalls: string;
  compactions: string;
  projects: string;
  projectLabel: string;
  processed: string;
  apiEquivalentCost: string;
  apiEquivalentCostHelp: string;
  fresh: string;
  input: string;
  cachedInput: string;
  output: string;
  reasoning: string;
  model: string;
  models: string;
  efforts: string;
  threads: string;
  rootTasks: string;
  childThreads: string;
  approvalReviewers: string;
  duration: string;
  cacheShare: string;
  coverage: string;
  quality: string;
  qualityFlagLabels: Record<CodexQualityFlag, string>;
  qualityFlagUnknown: string;
  complete: string;
  partial: string;
  lastObserved: string;
  usageLimits: string;
  resets: string;
  credits: string;
  unlimited: string;
  unavailable: string;
  optimization: string;
  structuralProxy: string;
  pasteConstraint: string;
  constraintNoAgents: string;
  constraintLowerEffort: string;
  constraintPostPatch: string;
  constraintCacheContext: string;
  constraintApprovalReviewer: string;
  constraintTests?: string;
  constraintStop?: string;
  recommendationComposition: string;
  recommendationProxyKpi: string;
  recommendationEmpty: string;
  recommendationPartial: string;
  insightObservation: string;
  insightEvidence: string;
  insightConditionalAction: string;
  insightObservations: Record<CodexInsightKind, string>;
  insightTips: Record<CodexInsightKind, string>;
  insightEvidenceLabels: Record<CodexInsightEvidenceKey, string>;
  compareTitle: string;
  noRecentTask: string;
  sessions: string;
  modelsEffort: string;
  clearFilters: string;
  activeFilters: string;
  parentTask: string;
  fiveHourWindow: string;
  weeklyWindow: string;
  used: string;
  remaining: string;
  localLogNotLive: string;
  accountSnapshotLastObserved: string;
  limitExpired: string;
  limitMissing: string;
  observedSessionDuration: string;
  indexedLogEntries: string;
  indexedStorage: string;
  indexedAllTime: string;
  indexedSubtotal: string;
  indexingInProgress: string;
  indexingReasons: Record<BackgroundWorkReason, string>;
  updatedAt: string;
  claudeTokenAccounting: string;
  codexTokenAccounting: string;
  insightTitles: Record<CodexInsightKind, string>;
}

export const CODEX_COPY_EN: CodexViewCopy = {
  title: 'Codex usage',
  refresh: 'Refresh',
  overview: 'Overview',
  explore: 'Explore',
  recommendations: 'Recommendations',
  usageTrend: 'Usage trend',
  daily: 'Daily',
  date: 'Date',
  role: 'Role',
  scope: 'Scope',
  threadLabel: 'Thread',
  unnamedSession: 'Unnamed session',
  unidentifiedProject: 'Unidentified project',
  parentThread: 'Parent',
  searchThreads: 'Search sessions',
  all: 'All',
  localDirectory: 'Local folder',
  lastActive: 'Last active',
  expand: 'Expand',
  viewAllSessions: 'View all sessions',
  sortBy: 'Sort by',
  rootRole: 'Root',
  childRole: 'Subagent',
  approvalReviewerRole: 'Approval reviewer',
  unknownRole: 'Unknown',
  noDailyData: 'No daily Codex usage is indexed yet.',
  noMonthlyData: 'No monthly Codex usage is indexed yet.',
  noThreadData: 'No Codex threads are indexed yet.',
  lastTask: 'Recent task',
  last7Days: 'Last 7 days',
  last30Days: 'Last 30 days',
  allTime: 'All time',
  behavior: 'Behavior',
  settings: 'Settings',
  monthly: 'Monthly',
  tokenComposition: 'Token composition',
  freshInput: 'Uncached input',
  reasoningSubset: 'Included in Output',
  threadRoleComposition: 'Thread-role composition',
  childThreadsPerRootTask: 'Child threads / root task',
  childFreshShare: 'Child uncached share',
  approvalFreshShare: 'Approval uncached share',
  highEffortFreshShare: 'High-effort uncached share',
  processedToFreshRatio: 'Processed / uncached',
  reasoningOutputShare: 'Reasoning share of output',
  postPatchToolCallsPerPatchCall: 'Post-patch tool-call proxy / patch call',
  patchCalls: 'Patch calls',
  compactions: 'Compactions',
  projects: 'Projects',
  projectLabel: 'Project',
  processed: 'Processed',
  apiEquivalentCost: 'API-equivalent cost',
  apiEquivalentCostHelp: 'Estimated from currently indexed tokens at current official API rates; not a bill or subscription charge. Priced model coverage: {coverage}.',
  fresh: 'Uncached usage',
  input: 'Input',
  cachedInput: 'Cached input',
  output: 'Output',
  reasoning: 'Reasoning',
  model: 'Model',
  models: 'Models',
  efforts: 'Effort',
  threads: 'Threads',
  rootTasks: 'Root tasks',
  childThreads: 'Child threads',
  approvalReviewers: 'Approval reviewers',
  duration: 'Session span',
  cacheShare: 'Input cache share',
  coverage: 'Coverage',
  quality: 'Quality',
  qualityFlagLabels: {
    'invalid-turn-context': 'Invalid turn context',
    'invalid-session-meta': 'Invalid session metadata',
    'missing-pseudonymizer': 'Identity protection unavailable',
    'missing-token-info': 'Missing token information',
    'invalid-token-count': 'Invalid token count',
    'counter-regression': 'Usage counter moved backwards',
    'component-delta-clamped': 'Cached or reasoning token delta exceeded its parent total and was capped',
    'missing-parent': 'Parent session log missing; conservative usage retained',
    'index-backfill-incomplete': 'Usage index is still being built; current totals are incomplete and indexing will continue automatically',
    'ambiguous-session-identity': 'Duplicate session identity is ambiguous; both local copies are retained',
    'invalid-json': 'Unreadable JSON log entry',
    'invalid-event-payload': 'Invalid event payload',
    'unknown-event': 'Unrecognized log event',
    'invalid-event-timestamp': 'Invalid event timestamp',
    'oversized-jsonl-line': 'Oversized log entry',
    'truncated-jsonl': 'Log file was truncated',
    'replaced-jsonl': 'Log file was replaced',
    'stale-file': 'Using last verified file data',
    'stale-reset-required': 'Full file rescan required',
  },
  qualityFlagUnknown: 'Other data-quality issue',
  complete: 'Complete',
  partial: 'Partial',
  lastObserved: 'Last observed',
  usageLimits: 'Usage limits',
  resets: 'Resets',
  credits: 'Credits',
  unlimited: 'Unlimited',
  unavailable: 'Unavailable',
  optimization: 'Local optimization signals',
  structuralProxy: 'Based on local token & structural event counts; prompt/tool contents are never read.',
  pasteConstraint: 'Paste-ready constraint',
  constraintNoAgents: 'Keep routine edits single-agent; only spawn subagents for independent parallel work.',
  constraintLowerEffort: 'Use medium effort for routine fixes and reserve high/xhigh for multi-file refactors.',
  constraintPostPatch: 'Run targeted checks after edits instead of broad repeated scans.',
  constraintCacheContext: 'Start a clean standalone session before unrelated tasks to keep context compact and cacheable.',
  constraintApprovalReviewer: 'Reserve approval-reviewer threads for gated tasks instead of every routine edit.',
  recommendationComposition: 'Observed role, model, and effort composition',
  recommendationProxyKpi: 'Actionable signals',
  recommendationEmpty: 'Usage signals look balanced in this window.',
  recommendationPartial: 'Some date ranges are still catching up in the daily index.',
  insightObservation: 'Finding',
  insightEvidence: 'Metrics',
  insightConditionalAction: 'Suggested action',
  compareTitle: 'Provider comparison',
  noRecentTask: 'No recent Codex task is indexed yet.',
  sessions: 'Sessions',
  modelsEffort: 'Models & effort',
  clearFilters: 'Clear filters',
  activeFilters: 'Active filters',
  parentTask: 'Parent task',
  fiveHourWindow: '5-hour window',
  weeklyWindow: 'Weekly window',
  used: 'used',
  remaining: 'remaining',
  localLogNotLive: 'Local log · not live',
  accountSnapshotLastObserved:
    'Usage combines sign-ins in this Codex home · limits are last observed, not combined',
  limitExpired: 'Expired / stale last-observed limit',
  limitMissing: 'No locally observed usage limit',
  observedSessionDuration: 'Elapsed span between the first and last observed events; a proxy, not actual active time.',
  indexedSubtotal: 'Indexed subtotal',
  indexingInProgress: 'Indexing is still in progress; unverified legacy totals are excluded.',
  indexingReasons: {
    'first-index': 'First local history setup',
    'parser-migration': 'Updating the local parser index',
    'period-migration': 'Updating date history',
    'hourly-history': 'Building recent hourly history',
    'history-backfill': 'Completing local history',
    'rule-migration': 'Updating measurement rules',
    resume: 'Resuming local history',
  },
  indexedLogEntries: 'Indexed log entries',
  indexedStorage: 'Indexed storage',
  indexedAllTime: 'Indexed all time',
  updatedAt: 'Updated at',
  claudeTokenAccounting: 'Claude tokens',
  codexTokenAccounting: 'Codex tokens',
  insightTitles: {
    'multi-agent-share': 'High subagent token share',
    'effort-comparison': 'Heavy high/xhigh effort usage',
    'post-patch-tool-intensity': 'Heavy post-edit tool checks',
    'cache-context': 'Long context & cache balance',
    'approval-reviewer-share': 'Approval-reviewer token overhead',
  },
  insightObservations: {
    'multi-agent-share': 'Subagent threads drive a large share of your uncached Codex tokens.',
    'effort-comparison': 'Most uncached tokens in this period ran at high/xhigh reasoning effort.',
    'post-patch-tool-intensity': 'Many extra tool calls run after edits, inflating context replay.',
    'cache-context': 'Context replay multiplier or cache miss rate suggests long threads are inflating processed volume.',
    'approval-reviewer-share': 'A notable share of uncached usage went to approval-reviewer threads.',
  },
  insightTips: {
    'multi-agent-share': 'Keep small fixes single-threaded and reserve subagents for genuinely parallel tasks.',
    'effort-comparison': 'Try medium effort (or a lighter model) for routine debugging; keep high/xhigh for complex refactors.',
    'post-patch-tool-intensity': 'Batch or narrow verification checks after edits so fewer full-workspace tool loops run per patch.',
    'cache-context': 'If cache hit is high, long sessions are fine; if cache hit is low (<55%) or compactions spike, split unrelated tasks into separate sessions.',
    'approval-reviewer-share': 'Skip spawning separate approval-reviewer turns on low-risk local edits.',
  },
  insightEvidenceLabels: {
    taskCount: 'Tasks',
    rootSessionFresh: 'Main uncached',
    subagentFresh: 'Subagent uncached',
    approvalReviewerFresh: 'Reviewer uncached',
    observedEffort: 'Peak effort',
    highEffortFresh: 'High/xhigh uncached',
    lowMediumEffortFresh: 'Medium/low uncached',
    patchCalls: 'Patches',
    toolCalls: 'Tool calls',
    postPatchToolCalls: 'Post-patch tools',
    compactCount: 'Compactions',
    taskCompleteCount: 'Completed tasks',
    processedToFreshRatio: 'Replay ratio',
    cachedInputShare: 'Cache hit',
    reasoningOutputShare: 'Reasoning / output',
  },
};

export function defaultDashboardProvider(hasClaude: boolean, hasCodex: boolean): 'claude' | 'codex';
export function defaultDashboardProvider(
  hasClaude: boolean,
  hasCodex: boolean,
  hasAntigravity: boolean,
): 'claude' | 'codex' | 'antigravity';
export function defaultDashboardProvider(
  hasClaude: boolean,
  hasCodex: boolean,
  hasAntigravity = false,
): 'claude' | 'codex' | 'antigravity' {
  if (hasClaude) return 'claude';
  if (hasCodex) return 'codex';
  if (hasAntigravity) return 'antigravity';
  return 'claude';
}
