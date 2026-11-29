/**
 * Sanitized synthetic fixtures for Antigravity local transcript.jsonl parsing,
 * incremental indexing, timezone bucketing, and opt-in `agy -p /usage` parsing.
 * Contains zero personal data, paths, credentials, or real prompt/response bodies.
 */

export interface AntigravityTranscriptLineInput {
  step_index: number;
  source?: 'USER_EXPLICIT' | 'MODEL' | 'SYSTEM';
  type: 'USER_INPUT' | 'PLANNER_RESPONSE' | 'GENERIC' | 'SYSTEM_MESSAGE' | 'CHECKPOINT' | 'ERROR_MESSAGE';
  status?: 'DONE' | 'ERROR' | 'RUNNING' | 'INVALID';
  created_at: string;
  model?: string;
  input_tokens?: number;
  cache_read_tokens?: number;
  output_tokens?: number;
  tool_calls?: Array<{ name: string; args?: Record<string, unknown> }>;
  content?: string;
}

export function serializeTranscriptLines(
  rows: readonly AntigravityTranscriptLineInput[],
): string {
  return rows.map((row) => JSON.stringify(row)).join('\n') + '\n';
}

/**
 * Root conversation exercising:
 * - Standard PLANNER_RESPONSE where `input_tokens` is uncached fresh input
 * - Subagent invocation tool call
 * - CHECKPOINT compaction row carrying tokens without a model field
 * - Duplicate step_index revision (step 3 updated from RUNNING/partial to DONE)
 * - ERROR status PLANNER_RESPONSE still carrying real token counts
 */
export const ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS: readonly AntigravityTranscriptLineInput[] = [
  {
    step_index: 0,
    source: 'USER_EXPLICIT',
    type: 'USER_INPUT',
    status: 'DONE',
    created_at: '2026-11-29T08:46:12Z',
    content: '[synthetic user prompt]',
  },
  {
    step_index: 1,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status: 'DONE',
    created_at: '2026-11-29T08:46:15Z',
    model: 'gemini-4-neon-xhigh',
    input_tokens: 20_000,
    cache_read_tokens: 0,
    output_tokens: 400,
    tool_calls: [{ name: 'invoke_subagent', args: { Role: 'Researcher' } }],
  },
  {
    step_index: 2,
    source: 'MODEL',
    type: 'GENERIC',
    status: 'DONE',
    created_at: '2026-11-29T08:46:18Z',
    content: '[synthetic tool result]',
  },
  {
    step_index: 3,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status: 'RUNNING',
    created_at: '2026-11-29T08:46:20Z',
    model: 'gemini-4-neon-xhigh',
    input_tokens: 1_000,
    cache_read_tokens: 20_400,
    output_tokens: 50,
  },
  {
    step_index: 3,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status: 'DONE',
    created_at: '2026-11-29T08:46:24Z',
    model: 'gemini-4-neon-xhigh',
    input_tokens: 2_500,
    cache_read_tokens: 20_400,
    output_tokens: 600,
  },
  {
    step_index: 4,
    source: 'SYSTEM',
    type: 'CHECKPOINT',
    status: 'DONE',
    created_at: '2026-11-29T08:47:00Z',
    input_tokens: 3_000,
    cache_read_tokens: 22_900,
    output_tokens: 1_200,
  },
  {
    step_index: 5,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status: 'ERROR',
    created_at: '2026-11-29T08:48:00Z',
    model: 'gemini-2.5-pro',
    input_tokens: 5_000,
    cache_read_tokens: 0,
    output_tokens: 150,
  },
];

/**
 * Expected deduplicated totals for ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS:
 * - step 1: fresh=20000, cache=0, out=400 (model: gemini-4-neon-xhigh, subagentCalls=1)
 * - step 3 (last wins): fresh=2500, cache=20400, out=600 (model: gemini-4-neon-xhigh)
 * - step 4 (checkpoint): fresh=3000, cache=22900, out=1200 (no model -> checkpoint)
 * - step 5 (error): fresh=5000, cache=0, out=150 (model: gemini-2.5-pro)
 * Total fresh=30500, cacheRead=43300, inputTotal=73800, outputTotal=2350
 */
export const ANTIGRAVITY_ROOT_EXPECTED = {
  freshInput: 30_500,
  cachedInput: 43_300,
  inputTotal: 73_800,
  outputTotal: 2_350,
  turns: 3,
  checkpoints: 1,
  subagentCalls: 1,
} as const;

/**
 * Subagent conversation: starts with SYSTEM / SYSTEM_MESSAGE, contains zero USER_INPUT rows.
 */
export const ANTIGRAVITY_SUBAGENT_TRANSCRIPT_ROWS: readonly AntigravityTranscriptLineInput[] = [
  {
    step_index: 0,
    source: 'SYSTEM',
    type: 'SYSTEM_MESSAGE',
    status: 'DONE',
    created_at: '2026-11-29T09:10:00Z',
    content: '[synthetic system handoff]',
  },
  {
    step_index: 1,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status: 'DONE',
    created_at: '2026-11-29T09:10:05Z',
    model: 'gemini-2.5-flash',
    input_tokens: 4_000,
    cache_read_tokens: 1_000,
    output_tokens: 300,
  },
];

/**
 * Cross-UTC-day conversation used for timezone boundary & rolling 30d tests:
 * 2026-11-28T17:30:00Z is 2026-11-29 01:30 in Asia/Shanghai (+08:00),
 * but 2026-11-28 in UTC and America/New_York.
 */
export const ANTIGRAVITY_TIMEZONE_TRANSCRIPT_ROWS: readonly AntigravityTranscriptLineInput[] = [
  {
    step_index: 0,
    source: 'USER_EXPLICIT',
    type: 'USER_INPUT',
    status: 'DONE',
    created_at: '2026-11-28T17:30:00Z',
  },
  {
    step_index: 1,
    source: 'MODEL',
    type: 'PLANNER_RESPONSE',
    status: 'DONE',
    created_at: '2026-11-28T17:30:10Z',
    model: 'gemini-2.5-pro',
    input_tokens: 1_000,
    cache_read_tokens: 500,
    output_tokens: 200,
  },
];

export const MOCK_AGY_USAGE_JSON_SUCCESS = JSON.stringify({
  conversation_id: '',
  status: 'SUCCESS',
  response: 'Gemini Models\tWeekly Limit Remaining\t99%\t2026-12-06T07:09:57Z\n',
  duration_seconds: 0,
  num_turns: 0,
  usage: {
    input_tokens: 0,
    output_tokens: 0,
    thinking_tokens: 0,
    cache_read_tokens: 0,
    total_tokens: 0,
  },
  command: {
    name: 'usage',
    data: {
      description: 'Model group quota summary',
      groups: [
        {
          name: 'Gemini Models',
          description: 'Gemini 4 Neon, Gemini 4 Hydrogen',
          buckets: [
            {
              id: 'gemini-weekly',
              name: 'Weekly Limit Remaining',
              window: 'weekly',
              remaining_fraction: 0.9897459149360657,
              reset_time: '2026-12-06T07:09:57Z',
            },
            {
              id: 'gemini-5h',
              name: 'Five Hour Limit Remaining',
              window: '5h',
              remaining_fraction: 0.9666144847869873,
              reset_time: '2026-11-29T12:09:57Z',
            },
          ],
        },
        {
          name: 'Claude and GPT models',
          description: 'Claude Opus 5.5, GPT-OSS 120B',
          buckets: [
            {
              id: '3p-weekly',
              name: 'Weekly Limit Remaining',
              window: 'weekly',
              remaining_fraction: 1,
              reset_time: '1970-01-01T00:00:00Z',
            },
            {
              id: '3p-5h',
              name: 'Five Hour Limit Remaining',
              window: '5h',
              remaining_fraction: 1,
              reset_time: '1970-01-01T00:00:00Z',
            },
          ],
        },
      ],
    },
  },
});
