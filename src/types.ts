// Shared dashboard time range used by Codex usage and insight views.
export type CodexScope = 'recent' | '7d' | '30d' | 'all';

export interface ClaudeUsageRecord {
  timestamp: string;
  version?: string;
  message: {
    usage: {
      input_tokens: number;
      output_tokens: number;
      cache_creation_input_tokens?: number;
      cache_read_input_tokens?: number;
      // TTL split of cache_creation_input_tokens, as Claude Code writes it.
      // Lets cost pricing bill 1-hour writes (2x input) apart from the default
      // 5-minute writes (1.25x input); absent on older logs / proxies.
      cache_creation?: {
        ephemeral_1h_input_tokens?: number;
        ephemeral_5m_input_tokens?: number;
      };
      output_tokens_details?: {
        thinking_tokens?: number;
      };
      speed?: string;
      inference_geo?: string;
    };
    model?: string;
    id?: string;
  };
  costUSD?: number;
  requestId?: string;
  isApiErrorMessage?: boolean;
  // --- Modern native Claude Code metadata (in-memory/sanitized) ---
  _effort?: string;
  _advisorModel?: string;
  _thinkingDurationMs?: number;
  _afterCompact?: boolean;
  // --- Fields populated by the loader from each record's source .jsonl file ---
  // (a single .jsonl file == a single Claude Code conversation/session)
  _sessionId?: string;
  _projectName?: string;
  _projectPath?: string;
  /** Host-only per-usage evidence. Directory hints and restored disk entries never set this. */
  _observedCwd?: string;
  _gitBranch?: string;
  // Human-readable conversation title (what `claude --resume` shows),
  // harvested from `custom-title` / `ai-title` / legacy `summary` log lines.
  _sessionTitle?: string;
  // Encoded project directory the session file lives in (where the session
  // was started), e.g. "d--Jiaming-My-Proj". Stable per session, unlike the
  // per-record cwd which wanders as work moves between folders.
  _projectDirEncoded?: string;
  // Synthetic marker record for one genuine user prompt (zero usage).
  // messageCount counts these, so "Messages" means what users typed.
  _isUserPrompt?: boolean;
  // Truncated text of a user prompt (only on _isUserPrompt records) — lets the
  // "costliest messages" panel show what triggered an expensive turn.
  _promptText?: string;
  // --- Sub-agent attribution (set when the source file sits under a
  // `subagents/` directory; see V2.1-WORKFLOW-SPEC §2) ---
  // Workflow run id ("wf_…") when the file sits under subagents/workflows/.
  _workflowId?: string;
  // Sub-agent log file basename without extension, e.g. "agent-a1b2c3".
  _agentId?: string;
  // From the sibling agent-*.meta.json: "workflow-subagent", "Explore",
  // "general-purpose", … — "unknown" when the meta file is missing/bad.
  _agentType?: string;
  // Human-readable workflow name, derived at load time from the session's
  // workflows/scripts/<name>-wf_<id>.js file (resolved once per refresh).
  _workflowName?: string;
  // First user message of a sub-agent log = the task dispatched to that
  // agent (truncated). Gives the per-agent drill-down a readable label.
  _agentTask?: string;
  // Authoritative skill / plugin attribution stamped on the usage line by
  // Claude Code ≥2.1 (`attributionSkill` / `attributionPlugin`). When present,
  // the attribution panel weights skills/plugins by the exact usage of these
  // lines instead of the <command-name>/Skill-tool heuristic.
  _skill?: string;
  _plugin?: string;
}

/** Native, TTL-complete usage subset; independent of model price coverage. */
export interface ClaudeReferenceUsage {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheCreation5mTokens: number;
  cacheCreation1hTokens: number;
}

export interface ClaudeEffortUsage {
  inputTokens: number;
  outputTokens: number;
  thinkingTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  cost: number;
  count: number;
}

export interface ClaudeCacheWriteSplit {
  tokens5m: number;
  tokens1h: number;
  cost5m: number;
  cost1h: number;
}

export interface ClaudeSessionCostState {
  totalCostUSD?: number;
  totalAPIDuration: number;
  totalAPIDurationWithoutRetries?: number;
  totalToolDuration: number;
  totalLinesAdded: number;
  totalLinesRemoved: number;
  totalDuration?: number;
}

export interface ClaudeCompactEvent {
  timestamp: string;
  trigger?: string;
  preTokens?: number;
  postTokens?: number;
  droppedTokens?: number;
  durationMs?: number;
}

export interface ClaudeSessionSubagentSummary {
  agentId: string;
  agentType: string;
  workflowId?: string;
  workflowName?: string;
  task?: string;
  startTime: Date;
  endTime: Date;
  data: UsageData;
}

export type ClaudeCostlyMessageCause =
  | 'cold-cache-idle'
  | 'model-switch-flush'
  | 'cache-1h-write'
  | 'post-compact-rebuild'
  | 'heavy-thinking'
  | 'high-effort'
  | 'fast-mode'
  | 'large-output';

export interface UsageData {
  totalInputTokens: number;
  totalOutputTokens: number;
  totalCacheCreationTokens: number;
  totalCacheReadTokens: number;
  totalCost: number;
  // Cost split by token type (the four sum to totalCost).
  costBreakdown: {
    input: number;
    output: number;
    cacheWrite: number;
    cacheRead: number;
  };
  messageCount: number;
  modelBreakdown: Record<string, {
    inputTokens: number;
    outputTokens: number;
    cacheCreationTokens: number;
    cacheReadTokens: number;
    cost: number;
    count: number;
    /** Sum of admitted records only. Missing/unknown TTL stays in primary totals.
     * Pricing and exact-model coverage are the reference pricebook's concern. */
    referenceUsage?: ClaudeReferenceUsage;
  }>;
  totalThinkingTokens?: number;
  thinkingCost?: number;
  exactThinkingRecords?: number;
  cacheWriteSplit?: ClaudeCacheWriteSplit;
  effortBreakdown?: Record<string, ClaudeEffortUsage>;
  advisorInvocations?: Record<string, number>;
  fastModeTurns?: number;
  regionalGeoTurns?: number;
}

export interface SessionData extends UsageData {
  sessionStart: Date;
  sessionEnd: Date;
}

// Per-conversation breakdown: one entry per Claude Code session (.jsonl file).
export interface SessionUsage {
  sessionId: string;
  // Conversation title (from the session's summary line), when available.
  title?: string;
  projectName: string;
  projectPath: string;
  startTime: Date;
  endTime: Date;
  data: UsageData;
  /** Reported Git branches within the selected session usage. */
  branches?: string[];
  /** Configured-zone civil dates with observed session activity. */
  dayMembership?: string[];
  // Largest context window observed in the session
  // (input + cache read + cache creation tokens of a single request).
  peakContextTokens: number;
  mainData?: UsageData;
  subagents?: ClaudeSessionSubagentSummary[];
  costState?: ClaudeSessionCostState;
  compactCount?: number;
  compactDroppedTokens?: number;
  hasSkillOrWorkflow?: boolean;
}

// One expensive assistant turn, for the Content tab's "costliest messages"
// panel. A single billed response, with the user prompt that triggered it and
// the skill/plugin/model in play — so a costly turn can be understood, not just
// counted. (Content-analysis theme, alongside AI advice + the optimizer.)
export interface CostlyMessage {
  timestamp: string;
  cost: number;
  inputTokens: number;
  outputTokens: number;
  cacheCreationTokens: number;
  cacheReadTokens: number;
  // Cost split by token type (sums to cost) — lets the panel show *why* a turn
  // was expensive: fresh cache writes / cache miss vs. long output vs. cheap
  // cache reads. costCacheWrite dominating = a cache miss, not a big answer.
  costInput: number;
  costOutput: number;
  costCacheWrite: number;
  costCacheRead: number;
  cacheCreation1hTokens?: number;
  cacheCreation5mTokens?: number;
  costCacheWrite1h?: number;
  costCacheWrite5m?: number;
  thinkingTokens?: number;
  costThinking?: number;
  effort?: string;
  speed?: string;
  inferenceGeo?: string;
  advisorModel?: string;
  afterCompact?: boolean;
  causes?: ClaudeCostlyMessageCause[];
  model: string; // full model id (e.g. "claude-opus-4-8"), not a family
  skill?: string;
  plugin?: string;
  prompt?: string; // truncated text of the triggering user prompt
  projectName: string;
  sessionId: string;
  // Gap since the previous billable turn in the same session (ms). undefined =
  // this was the session's first turn (a new conversation). A gap past the
  // cache TTL is a strong cache-miss signal — pairs with the low cache-hit rate.
  gapMs?: number;
  // The previous billable turn's model (same session). If it differs from
  // `model`, the switch flushed the (per-model) cache — another cache-miss
  // cause distinct from an idle gap. undefined on a session's first turn.
  prevModel?: string;
}

// Per-project breakdown: usage aggregated across every session of a project.
export interface ProjectUsage {
  projectName: string;
  projectPath: string;
  sessionCount: number;
  firstSeen: Date;
  lastSeen: Date;
  data: UsageData;
  costState?: ClaudeSessionCostState;
}

// A group of projects. Projects are grouped by their enclosing git repository
// when one exists, otherwise by their top-level project folder. Projects whose
// paths differ only in case are merged into a single child.
export interface ProjectGroup {
  groupName: string;
  groupPath: string;
  isGitRepo: boolean;
  projectCount: number;
  sessionCount: number;
  firstSeen: Date;
  lastSeen: Date;
  data: UsageData;
  costState?: ClaudeSessionCostState;
  children: ProjectUsage[];
}

// One slice of the content-consumption analysis (a category, or a single tool).
export interface ContentSlice {
  key: string;
  estimatedTokens: number;
  charCount: number;
  count: number;
}

// Estimated thinking vs. total assistant-output tokens for one session/day.
// Share = thinking / assistantTotal. Estimated from text length.
export interface ThinkingShare {
  thinking: number;
  assistantTotal: number;
  // True when a thinking block was present but its text was empty (raw CoT not
  // exposed — Fable 5, Opus 4.8 default). We know thinking happened but can't
  // size it, so the UI shows "hidden" rather than a misleading 0%.
  hiddenThinking?: boolean;
}

// One skill / slash-command invocation, detected in the logs (assistant
// `Skill` tool_use blocks and <command-name> echo markers). estTokens is the
// text-length estimate of the matching tool result / command output.
export interface SkillUse {
  name: string;
  sessionId: string;
  day: string; // configured-zone "YYYY-MM-DD" captured when parsed; rebucket ts after zone changes
  ts: number; // epoch ms of the invocation (0 when unparsable)
  estTokens: number;
}

// Estimated breakdown of which conversation content consumes tokens. Token
// figures are estimated from character counts, so treat them as approximate —
// the relative shares are the reliable signal.
export interface ContentAnalysis {
  categories: ContentSlice[];
  toolResultBreakdown: ContentSlice[];
  totalEstimatedTokens: number;
  // Recent user prompts (last 30 days), for the AI-advice feature. Each carries
  // its working directory so advice can be scoped to a project.
  recentPrompts: { cwd: string; text: string; observedAtEpochMs: number }[];
  /**
   * Numeric-only proxy separating Claude Code framework injection from text
   * attributed to the user. No source text, path, session ID, or tool ID is
   * retained. Components may overlap ordinary content buckets (for example a
   * Skill tool result is both consumed tool output and a framework preamble),
   * so this is a labelled proxy rather than a billing decomposition.
   */
  frameworkOverhead?: FrameworkOverheadAnalysis;
  // Thinking-token share per session id and per local day ("YYYY-MM-DD"),
  // last 30 days (analysis window).
  thinkingBySession: Record<string, ThinkingShare>;
  thinkingByDay: Record<string, ThinkingShare>;
  // Raw skill invocations (last 30 days); scoping/grouping happens in
  // getUsageAttribution.
  skillUses: SkillUse[];
  // Calibration anchors (Phase 8): the EXACT billed token totals over the same
  // analysis window, from each record's message.usage. The category estimates
  // (text-length-derived) are scaled to these so absolute figures match
  // billing while within-side shares stay as estimated. Output side anchors the
  // assistant categories; input side (input + cache-creation) anchors the
  // user/tool-result categories. Undefined if calibration couldn't run.
  calibration?: {
    realOutputTokens: number;
    realInputSideTokens: number;
  };
}

export type FrameworkOverheadKind =
  | 'meta'
  | 'sidechain'
  | 'subagent-dispatch'
  | 'command-echo'
  | 'system-reminder'
  | 'framework-wrapper'
  | 'tool-result-envelope'
  | 'skill-preamble';

export interface FrameworkOverheadAnalysis {
  frameworkEstimatedTokens: number;
  /** Unique estimated input-side total used as the ratio denominator. */
  observedInputEstimatedTokens: number;
  userAuthoredEstimatedTokens: number;
  toolResultEstimatedTokens: number;
  classifiedEvents: number;
  components: Array<{
    kind: FrameworkOverheadKind;
    estimatedTokens: number;
    count: number;
  }>;
}

// Usage attribution scope. Day/week/month end at the selected range's end.
// Session/project narrow the global range, while range uses it in full.
export interface AttributionScope {
  kind: 'day' | 'week' | 'month' | 'session' | 'project' | 'range';
  sessionId?: string;
  projectPath?: string;
}

// One row of an attribution table (a skill, agent type, plugin or model).
// For skills/plugins, share = cost-weight of the session's usage at or after
// the skill's invocation ("usage that came from this skill being active",
// official /usage methodology) — entries overlap, they are not a breakdown.
export interface AttributionEntry {
  key: string;
  share: number; // 0..1 of the scope's weight
  count: number;
  estTokens?: number; // skills/plugins only: injected-prompt size estimate
}

// The "what's contributing to your usage?" panel, modelled on the official
// /usage screen but multi-provider and with more scopes. Characteristics are
// independent signals (weighted by estimated cost), NOT a breakdown.
export interface UsageAttribution {
  totalCost: number;
  totalTokens: number;
  characteristics: {
    largeContext: number;   // share of usage at >150k context
    longSessions: number;   // share from sessions with ≥8 distinct active hours
    subagentHeavy: number;  // share from sessions >50% sub-agent weight
    workflows: number;      // share from workflow (wf_*) records
  };
  skills: AttributionEntry[];
  subagents: AttributionEntry[];
  plugins: AttributionEntry[];
  models: AttributionEntry[];
}

export type StatusBarMultiMetric = 'weekly' | 'fiveHour' | 'usage';

export interface ExtensionConfig {
  refreshInterval: number;
  dataDirectory: string;
  pricingBackend: 'anthropic' | 'aws-bedrock-in-region';
  codexEnabled: boolean;
  codexDataDirectory: string;
  codexFileWatchSeconds: number;
  codexOptimizationEnabled: boolean;
  antigravityEnabled?: boolean;
  antigravityDataDirectory?: string;
  antigravityInferProjects?: boolean;
  antigravityFileWatchSeconds?: number;
  antigravityStatusMetric?: 'cost' | 'processed' | 'fresh' | 'output';
  antigravityQuotaEnabled?: boolean;
  antigravityQuotaCliPath?: string;
  customModelPricing?: string;
  statusBarProvider: 'auto' | 'claude' | 'codex' | 'antigravity' |
    'claude+codex' | 'claude+antigravity' | 'codex+antigravity' | 'claude+codex+antigravity';
  statusBarMultiMetric?: StatusBarMultiMetric;
  statusBarHoverQuickActions: boolean;
  statusBarHoverMultiProvider: boolean;
  enableSidebarCompanion: boolean;
  dailyBudgetUsd: number;
  monthlyBudgetUsd: number;
  budgetAlertNotifications: boolean;
  codexStatusMetric: 'fresh' | 'processed' | 'output';
  // Optional display-only template; empty preserves codexStatusMetric.
  codexStatusBarUsageFormat?: string;
  language: string;
  decimalPlaces: number;
  // Local-only presentation preset. All source pricing and aggregates stay USD.
  displayCurrency: string;
  // Decimals for compact token display only (1.2M / 345.6K).
  tokenDecimalPlaces: number;
  compactNumbers: boolean;
  // Show one exact-version What's New notification after an upgrade.
  releaseAnnouncements: boolean;
  // Local achievements default on; turning off suppresses feature-only history work.
  enableAchievements: boolean;
  // IANA timezone name (e.g. "Asia/Hong_Kong") used for date display and
  // provider period boundaries, or '' to use the system timezone. Useful for
  // users in devcontainers or sandboxes whose system zone differs from theirs.
  timezone: string;
  // Show today's cost item in the status bar.
  showCost: boolean;
  // Show the current session's context-window fill in the status bar.
  showContext: boolean;
  // Manual context-window size override in tokens (0 = auto-detect).
  contextWindowOverride: number;
  // First status-bar item: today's cost, this month's cost, or today's total token count.
  statusBarMetric: 'cost' | 'monthly-cost' | 'tokens';
  // Opt-in: nest model-scoped weekly caps into the quota item's weekly figure,
  // as "wk 9% (fable 17%)".
  // Was showOpusWeekly (PR #38) before the API began naming the scope itself.
  showScopedWeekly: boolean;
  // Default-off presentation only; consumes existing account observations.
  showWeeklyQuotaPace?: boolean;
  // Quota status-bar display (V2.2): inline reset countdown; 5h-only.
  showResetInStatusBar: boolean;
  quotaFiveHourOnly: boolean;
  // Format of the reset countdown appended to the quota item (issue #74).
  resetCountdownFormat: 'decimal' | 'units' | 'clock';
  // Explicit status-bar layout that replaces the built-in one. '' = built-in.
  statusBarQuotaFormat: string;
  // Fetch real 5-hour / weekly limit utilisation via Claude Code's OAuth session.
  usageLimitTracking: boolean;
  // LLM "usage advice" feature (OpenAI-compatible endpoint, e.g. DeepSeek).
  adviceApiKey: string;
  adviceApiUrl: string;
  adviceModel: string;
  // Reasoning effort for advice models that support it ('', 'high', 'max').
  adviceReasoningEffort: string;
  // Free-text background about the user/project; when set, the advice ends
  // with a "Personalised for this project" section calibrated against it.
  adviceUserContext: string;
  // Production advice/optimizer transport is user-configured API/BYOK only.
  // The old subscription transport remains isolated inside advisor.ts and has
  // no ExtensionConfig/runtime call point after its Messages requests returned 403.
  adviceBackend: 'api';
  adviceApiFormat: 'anthropic' | 'openai';
  // How many days of prompts/content the advice analysis samples (default 30).
  advicePromptWindowDays: number;
  // Run the (CPU-heavy) content/prompt-token analysis. When false the Content
  // tab is hidden and the analysis is skipped during refresh.
  enableContentAnalysis: boolean;
  // How the Projects tab groups working directories:
  //   - 'git'    group by enclosing git repository (default; current behaviour)
  //   - 'folder' group by the heuristic top-level project folder only
  //   - 'flat'   no grouping; every working directory is its own row
  projectGroupingMode: 'git' | 'folder' | 'flat';
  // Quiet period after the last JSONL watcher event; 0 disables watching.
  fileWatchSeconds: number;
  // Skip the dashboard webview on auto-refreshes (status bar still updates).
  // Use when the constantly-reloading dashboard interferes with reading
  // numbers while an agent is actively writing.
  dashboardAutoRefresh: boolean;
}

export interface ModelPricing {
  input_cost_per_token?: number;
  output_cost_per_token?: number;
  // 5-minute cache write rate (the default Claude Code writes).
  cache_creation_input_token_cost?: number;
  // 1-hour cache write rate (2x base input for Claude). Optional: when absent,
  // any 1-hour cache-write tokens fall back to the 5-minute rate above.
  cache_creation_1h_input_token_cost?: number;
  cache_read_input_token_cost?: number;
}

export type SupportedLanguage = 'en' | "de-DE" | 'zh-TW' | 'zh-CN' | 'ja' | 'ko' | 'pt-BR' | 'id' | 'tr' | 'fr';

// One multi-agent run. Two kinds (verified on disk 2026-06-12):
//  - a dynamic-workflow run (wf_<id> dir; trigger word "ultracode"), or
//  - an ad-hoc sub-agent batch: ≥2 generic Task-tool agents in one session
//    with no wf_ dir — what ultracode produces when the dynamic-workflow
//    feature isn't engaged (observed with proxy/DeepSeek routing).
export interface WorkflowUsage {
  workflowId: string;          // "wf_fcfc35cc-5d5" or "adhoc:<sessionId>"
  name: string;                // derived human name, or the id when unknown
  // True for ad-hoc batches (no wf_ dir; grouped per session).
  isAdHoc?: boolean;
  sessionId: string;           // parent session
  projectPath: string;
  projectName: string;
  startTime: Date;             // min record timestamp across agents
  endTime: Date;               // max record timestamp
  agentCount: number;
  data: UsageData;             // aggregated across all agent files
  // Main-session orchestration spend that bracketed this run: same session,
  // non-sub-agent records within [startTime, endTime]. For native-Claude runs
  // the expensive Opus/Fable orchestration lives HERE (the main thread), not in
  // the cheap-model agent files — so without this a run's true cost/models are
  // invisible. Heuristic (timestamp-bracketing); undefined when none, zero, or
  // ambiguous (the window overlaps another run in the same session).
  orchestration?: UsageData;
  agents: {
    agentId: string;
    // Task text dispatched to the agent (first user message, truncated).
    task?: string;
    data: UsageData;
    startTime: Date;
    endTime: Date;
  }[];
}

// Per-git-branch usage aggregate.
export interface BranchUsage {
  branch: string;
  projectName: string;
  projectPath: string;
  sessionCount: number;
  lastSeen: Date;
  data: UsageData;
}

// Context-window fill of the current conversation, estimated from the
// session's most recent log record (mirrors what /context shows).
export interface ContextWindowInfo {
  contextTokens: number;
  windowTokens: number;
  model: string;
  // True when the window size is a conservative guess (unrecognised / proxied
  // model and no user override) rather than a known value — surfaced as a "~"
  // marker so the percentage isn't presented as exact.
  estimated: boolean;
  // Input-side composition of the latest request — lets the tooltip show a
  // /context-style breakdown instead of a single percentage.
  inputTokens: number;
  cacheReadTokens: number;
  cacheCreationTokens: number;
}

// OAuth credentials stored in the selected Claude profile's .credentials.json,
// or in the macOS Keychain for the default profile.
export interface ClaudeCredentials {
  claudeAiOauth: {
    accessToken: string;
    refreshToken: string;
    expiresAt: number;
    scopes?: string[];
  };
}

// One limit window from api.anthropic.com/api/oauth/usage, legacy flat form.
// `resets_at` is null for a usage-anchored window that has not started yet
// (/usage renders "Starts when a message is sent").
export interface ClaudeUsageLimit {
  utilization: number; // 0-100
  resets_at: string | null; // ISO timestamp
}

// One entry of the generic `limits` array the usage endpoint gained in 2026-08.
// `kind` is 'session' | 'weekly_all' | 'weekly_scoped' today; `group` collapses
// those to 'session' | 'weekly'. A scoped entry names its model in
// scope.model.display_name ("Fable"), which is the only place that name appears
// — deliberately not hardcoded anywhere in this extension. `is_active` is the
// API's own marker for the window currently doing the limiting.
export interface ClaudeUsageLimitEntry {
  kind?: string;
  group?: string;
  percent?: number;
  severity?: string;
  resets_at?: string | null;
  scope?: {
    model?: { id?: string | null; display_name?: string } | null;
    surface?: string | null;
  } | null;
  is_active?: boolean;
}

// A money amount in minor units: amount_minor 30000 with exponent 2 is $300.00.
export interface ClaudeUsageMoney {
  amount_minor?: number;
  currency?: string;
  exponent?: number;
}

// Usage credits, current form. Covers overflow once plan limits are hit.
export interface ClaudeUsageSpend {
  used?: ClaudeUsageMoney | null;
  limit?: ClaudeUsageMoney | null;
  percent?: number | null;
  severity?: string;
  enabled?: boolean;
  disabled_reason?: string | null;
}

// Usage credits, older form kept as a fallback. `monthly_limit` is in minor
// units scaled by `decimal_places`; `used_credits` is assumed to match it (only
// ever observed at 0, so the scale could not be confirmed from live data).
export interface ClaudeUsageExtra {
  is_enabled?: boolean;
  monthly_limit?: number | null;
  used_credits?: number | null;
  utilization?: number | null;
  currency?: string;
  decimal_places?: number;
}

// Response from the OAuth usage endpoint (mirrors what /usage shows).
//
// Two generations coexist. The per-window fields below came first; as of
// 2026-08 they are still emitted but the per-model ones come back null, with the
// real data in `limits`. Read through normalizeQuotaWindows (quotaWindows.ts)
// rather than touching these fields directly, so both shapes stay handled.
export interface ClaudeApiUsageResponse {
  five_hour?: ClaudeUsageLimit | null;
  seven_day?: ClaudeUsageLimit | null;
  seven_day_opus?: ClaudeUsageLimit | null;
  seven_day_sonnet?: ClaudeUsageLimit | null;
  limits?: ClaudeUsageLimitEntry[] | null;
  spend?: ClaudeUsageSpend | null;
  extra_usage?: ClaudeUsageExtra | null;
}
