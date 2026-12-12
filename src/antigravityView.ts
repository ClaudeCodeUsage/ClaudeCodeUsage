export const ANTIGRAVITY_QUALITY_FLAGS = [
  'checkpoint-without-model',
  'error-step-tokens',
  'duplicate-step-index',
  'invalid-json',
  'oversized-line',
  'symlink-skipped',
  'partial-index',
  'read-error',
  'quota-capped-overage',
] as const;

export type AntigravityQualityFlag = (typeof ANTIGRAVITY_QUALITY_FLAGS)[number];

export interface AntigravityViewCopy {
  title: string;
  betaLabel: string;
  overview: string;
  today: string;
  last30Days: string;
  allTime: string;
  sessions: string;
  projects: string;
  settings: string;
  daily: string;
  monthly: string;
  date: string;
  hour: string;
  models: string;
  model: string;
  efforts: string;
  apiEquivalentCost: string;
  apiEquivalentCostHelp: string;
  unpriced: string;
  unpricedHint: string;
  pricingSourceCustom: string;
  pricingSourceRuntime: string;
  pricingSourceBuiltin: string;
  processed: string;
  fresh: string;
  freshInput: string;
  cachedInput: string;
  output: string;
  cacheHitRate: string;
  tokenComposition: string;
  turns: string;
  sessionsCount: string;
  rootSessions: string;
  subagents: string;
  checkpoints: string;
  subagentCalls: string;
  role: string;
  allRoles: string;
  rootRole: string;
  subagentRole: string;
  unknownRole: string;
  all: string;
  last7Days: string;
  sessionTitle: string;
  duration: string;
  expand: string;
  noDailyData: string;
  noMonthlyData: string;
  noSessionData: string;
  noRecentData: string;
  projectsUnattributedName: string;
  projectInferred: string;
  projectsUnattributedHint: string;
  usageLimits: string;
  fiveHourWindow: string;
  weeklyWindow: string;
  used: string;
  remaining: string;
  resets: string;
  lastCliCheck: string;
  localCliNotLive: string;
  quotaTrackingOff: string;
  coverage: string;
  quality: string;
  complete: string;
  partial: string;
  indexedFiles: string;
  indexedStorage: string;
  qualityFlagUnknown: string;
  qualityFlagLabels: Record<AntigravityQualityFlag, string>;
  weeklyPoolDisclosure: string;
  compareNoTranscripts: string;
}

export const ANTIGRAVITY_COPY_EN: AntigravityViewCopy = {
  title: 'Antigravity Usage (Beta)',
  betaLabel: 'Antigravity (Beta)',
  overview: 'Overview',
  today: 'Today',
  last30Days: 'Last 30 Days',
  allTime: 'All Time',
  sessions: 'Sessions',
  projects: 'Projects',
  settings: 'Settings',
  daily: 'Daily',
  monthly: 'Monthly',
  date: 'Date',
  hour: 'Hour',
  models: 'Models',
  model: 'Model',
  efforts: 'Reasoning effort',
  apiEquivalentCost: 'API-equivalent cost',
  apiEquivalentCostHelp:
    'Estimated from indexed Antigravity tokens using custom or built-in official API pricing; unpriced models remain excluded. Pricing coverage: {coverage}.',
  unpriced: 'Unpriced',
  unpricedHint: 'Unpriced — set Custom Model Pricing in Settings',
  pricingSourceCustom: 'Custom price',
  pricingSourceRuntime: 'LiteLLM price',
  pricingSourceBuiltin: 'Built-in price',
  processed: 'Processed',
  fresh: 'Uncached usage',
  freshInput: 'Fresh input',
  cachedInput: 'Cached input',
  output: 'Output',
  cacheHitRate: 'Cache hit rate',
  tokenComposition: 'Token composition',
  turns: 'Turns',
  sessionsCount: 'Sessions',
  rootSessions: 'Root',
  subagents: 'Subagent',
  checkpoints: 'Checkpoints',
  subagentCalls: 'Subagent calls',
  role: 'Role',
  allRoles: 'All roles',
  rootRole: 'Root',
  subagentRole: 'Subagent',
  unknownRole: 'Unknown',
  all: 'All',
  last7Days: 'Last 7 Days',
  sessionTitle: 'Session',
  duration: 'Duration',
  expand: 'Expand',
  noDailyData: 'No daily Antigravity usage indexed yet.',
  noMonthlyData: 'No monthly Antigravity usage indexed yet.',
  noSessionData: 'No Antigravity sessions indexed yet.',
  noRecentData: 'No Antigravity transcripts indexed yet.',
  projectsUnattributedName: 'Unattributed',
  projectInferred: 'inferred',
  projectsUnattributedHint: 'Projects are inferred from file operations. Sessions matching no registered folders or multiple registered folders remain unattributed.',
  usageLimits: 'Usage Limits',
  fiveHourWindow: '5-hour window',
  weeklyWindow: 'Weekly window',
  used: 'used',
  remaining: 'remaining',
  resets: 'Resets',
  lastCliCheck: 'Last CLI check',
  localCliNotLive: 'Last CLI check · not live',
  quotaTrackingOff: 'Quota tracking off (opt-in)',
  coverage: 'Coverage',
  quality: 'Quality',
  complete: 'Complete',
  partial: 'Partial',
  indexedFiles: 'Indexed transcripts',
  indexedStorage: 'Indexed storage',
  qualityFlagUnknown: 'Other index notice',
  qualityFlagLabels: {
    'checkpoint-without-model': 'Checkpoint steps without model label (unpriced)',
    'error-step-tokens': 'Errored planner steps with billed tokens included',
    'duplicate-step-index': 'Duplicate step indices deduplicated',
    'invalid-json': 'Malformed JSON lines skipped',
    'oversized-line': 'Oversized transcript lines skipped',
    'symlink-skipped': 'Symbolic links skipped for safety',
    'partial-index': 'Index backfill incomplete',
    'read-error': 'Unreadable transcript files skipped',
    'quota-capped-overage': 'Pool saturated (AI-Credits overage excluded)',
  },
  weeklyPoolDisclosure:
    'Weekly allowance estimates match Antigravity quota pools (Gemini Models vs Claude and GPT models) and exclude saturated AI-Credits overage snapshots.',
  compareNoTranscripts: 'No Antigravity transcripts indexed yet.',
};
