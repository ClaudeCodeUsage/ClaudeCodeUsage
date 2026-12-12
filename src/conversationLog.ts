// Pure parser for a Claude Code session .jsonl → a display-ready list of turns
// for the read-only conversation viewer. The parser takes raw text and returns
// plain data, independent of the filesystem and VS Code.
//
// The viewer's whole point (Carl's ask) is to let a human RE-READ a past
// session to jog their memory WITHOUT loading it into the model context — so we
// keep the two things that matter, user PROMPTS and substantive model TEXT,
// front and centre, and de-emphasise the tool-call/tool-result noise.

import { constants } from 'node:fs';
import { open } from 'node:fs/promises';

const INITIAL_TAIL_BYTES = 2 * 1024 * 1024;
const MAX_TAIL_BYTES = 16 * 1024 * 1024;
const HEADER_BYTES = 16 * 1024;

export async function readConversationTail(filePath: string, opts: ParseOptions): Promise<ParsedConversation | undefined> {
  const handle = await open(filePath, constants.O_RDONLY | constants.O_NONBLOCK | (constants.O_NOFOLLOW ?? 0))
    .catch((error: NodeJS.ErrnoException) => {
      // Virtual/synthetic paths can still be served by the caller's VS Code FS.
      if (error.code === 'ENOENT' || error.code === 'ENOTDIR' || error.code === 'ENOSYS') return undefined;
      throw error;
    });
  if (!handle) return undefined;
  try {
    const info = await handle.stat();
    const { size } = info;
    if (!info.isFile()) throw new Error('Expected a regular conversation log');
    const head = Buffer.allocUnsafe(Math.min(HEADER_BYTES, Math.max(0, size - INITIAL_TAIL_BYTES)));
    const headLength = head.length ? (await handle.read(head, 0, head.length, 0)).bytesRead : 0;
    let tail: Buffer = Buffer.alloc(0);
    for (let budget = INITIAL_TAIL_BYTES; ; budget *= 2) {
      const length = Math.min(size, budget);
      const offset = size - length;
      const prefixLength = length - tail.length;
      const buffer = Buffer.allocUnsafe(length);
      let filled = 0;
      while (filled < prefixLength) {
        const { bytesRead } = await handle.read(buffer, filled, prefixLength - filled, offset + filled);
        if (bytesRead === 0) throw new Error('Conversation log was truncated while reading');
        filled += bytesRead;
      }
      tail.copy(buffer, prefixLength);
      tail = buffer;
      const boundary = tail.indexOf(10);
      const start = offset === 0 ? 0 : boundary < 0 ? tail.length : boundary + 1;
      const text = tail.toString('utf8', start);
      // Keep title precedence even if the original title was written at the head.
      const end = head.subarray(0, Math.min(headLength, offset)).lastIndexOf(10);
      const parsed = parseConversation(text, opts, end < 0 ? '' : head.toString('utf8', 0, end));
      if (offset === 0 || parsed.promptCount >= (opts.maxRounds ?? Infinity) || budget === MAX_TAIL_BYTES) return parsed;
    }
  } finally {
    await handle.close();
  }
}

export type TurnRole = 'user' | 'assistant';
export type TurnKind = 'prompt' | 'text' | 'thinking' | 'tool_use' | 'tool_result';
export type CacheBreak = 'write-spike' | 'read-drop';

export interface ConversationTurn {
  role: TurnRole;
  kind: TurnKind;
  /** ISO timestamp of the source line, when present. */
  ts?: string;
  /** Display text (already trimmed; may be truncated — see `truncated`). */
  text: string;
  /** Assistant model id, on assistant turns. */
  model?: string;
  /** Tool name, on `tool_use` turns. */
  toolName?: string;
  /** True if a tool_result carried is_error. */
  isError?: boolean;
  /** True when `text` was cut to `maxCharsPerTurn`. */
  truncated?: boolean;
  /** Logged elapsed time, or the attributable delta of cumulative API time. */
  durationMs?: number;
  /** Same-model cache change relative to the preceding observed response. */
  cacheBreak?: CacheBreak[];
}

export interface ParsedConversation {
  turns: ConversationTurn[];
  /** Total qualifying turns before any `maxTurns` slice. */
  totalTurns: number;
  /** Total rounds (a round = a user prompt + everything until the next prompt). */
  totalRounds: number;
  /** Number of prompt turns (what the human typed). */
  promptCount: number;
  /** Conversation title (custom > ai > summary), when the log carries one. */
  title?: string;
  /** First / last timestamps seen. */
  firstTs?: string;
  lastTs?: string;
}

export interface ParseOptions {
  /** Keep only the most recent N ROUNDS (a round = a prompt + its replies). This
   * is the right cap for the viewer: capping raw turns starves prompts, because
   * one prompt can be followed by dozens of tool turns. */
  maxRounds?: number;
  /** Safety ceiling on raw turns kept (applied AFTER maxRounds). */
  maxTurns?: number;
  /** Truncate each turn's text to this many chars (default 1200). */
  maxCharsPerTurn?: number;
  /** Include assistant thinking blocks (default true). */
  includeThinking?: boolean;
  /** Include tool_use / tool_result turns (default true; the UI collapses them). */
  includeTools?: boolean;
}

interface Block {
  type?: string;
  text?: unknown;
  thinking?: unknown;
  name?: unknown;
  input?: unknown;
  content?: unknown;
  is_error?: unknown;
}

const asText = (v: unknown): string => (typeof v === 'string' ? v : '');

function nonNegativeNumber(value: unknown): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : undefined;
}

interface CacheObservation {
  model: string;
  read?: number;
  write?: number;
}

function cacheObservation(model: string | undefined, usage: unknown): CacheObservation | undefined {
  if (!model || model === '<synthetic>' || !usage || typeof usage !== 'object') return undefined;
  const data = usage as Record<string, unknown>;
  const read = nonNegativeNumber(data.cache_read_input_tokens);
  let write = nonNegativeNumber(data.cache_creation_input_tokens);
  if (write === undefined && data.cache_creation && typeof data.cache_creation === 'object') {
    const split = data.cache_creation as Record<string, unknown>;
    const short = nonNegativeNumber(split.ephemeral_5m_input_tokens);
    const long = nonNegativeNumber(split.ephemeral_1h_input_tokens);
    if (short !== undefined || long !== undefined) write = (short ?? 0) + (long ?? 0);
  }
  return read !== undefined || write !== undefined ? { model, read, write } : undefined;
}

function detectCacheBreak(previous: CacheObservation | undefined, current: CacheObservation | undefined): CacheBreak[] {
  // A model switch starts a separate cache. Require at least 1,000 prior
  // cached tokens and numeric observations on both sides of a comparison.
  if (!previous || !current || previous.model !== current.model ||
      Math.max(previous.read ?? 0, previous.write ?? 0) < 1_000) return [];
  const breaks: CacheBreak[] = [];
  if (previous.write !== undefined && current.write !== undefined &&
      current.write - previous.write >= 1_000 && current.write >= previous.write * 3) {
    breaks.push('write-spike');
  }
  if (previous.read !== undefined && previous.read >= 1_000 && current.read !== undefined &&
      current.read <= previous.read / 4) {
    breaks.push('read-drop');
  }
  return breaks;
}

/** undefined = no response, null = multiple responses or none to display. */
type PendingTurn = ConversationTurn | null | undefined;

function acceptDuration(turn: PendingTurn, durationMs: number | undefined): void {
  if (turn && turn.durationMs === undefined && durationMs !== undefined) turn.durationMs = durationMs;
}


/** Flatten a tool_result's content (string, or array of text/blocks) to text. */
function flattenToolResult(content: unknown): string {
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    let out = '';
    for (const b of content) {
      if (typeof b === 'string') {
        out += b;
      } else if (b && typeof b === 'object' && typeof (b as Block).text === 'string') {
        out += (b as { text: string }).text;
      }
    }
    return out;
  }
  return '';
}

/** Compact one-line summary of a tool_use input (so the chip is readable). */
function summarizeInput(input: unknown): string {
  if (input == null) {
    return '';
  }
  if (typeof input === 'string') {
    return input;
  }
  if (typeof input === 'object') {
    const o = input as Record<string, unknown>;
    // Prefer the fields users recognise, in priority order.
    for (const k of ['command', 'file_path', 'path', 'pattern', 'query', 'url', 'prompt', 'description']) {
      if (typeof o[k] === 'string' && o[k]) {
        return String(o[k]);
      }
    }
    try {
      return JSON.stringify(o);
    } catch {
      return '';
    }
  }
  return '';
}

function clip(text: string, max: number): { text: string; truncated: boolean } {
  const t = text.replace(/\s+$/g, '');
  if (t.length <= max) {
    return { text: t, truncated: false };
  }
  return { text: t.slice(0, max), truncated: true };
}

/**
 * Parse a whole `.jsonl` session file into ordered display turns.
 * Robust to malformed lines (skipped) and to the two content shapes
 * (string | block[]). Deduplicates by `uuid`. Skips meta / sidechain lines so
 * the reader sees the real conversation, not framework chatter.
 */
export function parseConversation(jsonlText: string, opts: ParseOptions = {}, header = ''): ParsedConversation {
  const maxChars = opts.maxCharsPerTurn ?? 1200;
  const includeThinking = opts.includeThinking !== false;
  const includeTools = opts.includeTools !== false;

  const all: ConversationTurn[] = [];
  const seen = new Set<string>();
  let customTitle: string | undefined;
  let aiTitle: string | undefined;
  let summary: string | undefined;
  let firstTs: string | undefined;
  let lastTs: string | undefined;
  let previousCache: CacheObservation | undefined;
  let response: { key: string; turn?: ConversationTurn; durationMs?: number; cache?: CacheObservation } | undefined;
  let previousApiDuration: number | undefined;
  let costTurn: PendingTurn;
  let roundTurn: PendingTurn;

  function finishResponse(): void {
    if (!response) return;
    const { turn, cache, durationMs } = response;
    acceptDuration(turn, durationMs);
    const breaks = detectCacheBreak(previousCache, cache);
    if (turn && breaks.length) turn.cacheBreak = breaks;
    previousCache = cache;
    costTurn = costTurn === undefined ? turn ?? null : null;
    roundTurn = roundTurn === undefined ? turn ?? null : null;
    response = undefined;
  }

  const headerLines = header ? header.split('\n') : [];
  const lines = headerLines.concat(jsonlText.split('\n'));
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) {
      continue;
    }
    let parsed: Record<string, unknown>;
    try {
      parsed = JSON.parse(line) as Record<string, unknown>;
    } catch {
      continue;
    }
    if (!parsed || typeof parsed !== 'object') {
      continue;
    }

    // Titles ride on their own line types.
    if (parsed.type === 'custom-title' && typeof parsed.customTitle === 'string') {
      customTitle = parsed.customTitle;
      continue;
    }
    if (parsed.type === 'ai-title' && typeof parsed.aiTitle === 'string') {
      aiTitle = parsed.aiTitle;
      continue;
    }
    if (parsed.type === 'summary' && typeof parsed.summary === 'string') {
      summary = parsed.summary;
      continue;
    }
    if (i < headerLines.length) continue;

    // These numeric records can be marked as metadata but carry no
    // transcript entries of their own.
    const durationRecord = parsed.type === 'cost-state' ||
      (parsed.type === 'system' && parsed.subtype === 'turn_duration');
    if (parsed.isSidechain === true || (parsed.isMeta === true && !durationRecord)) {
      continue;
    }
    const uuid = typeof parsed.uuid === 'string' ? parsed.uuid : '';
    if (uuid) {
      if (seen.has(uuid)) {
        continue;
      }
      seen.add(uuid);
    }

    if (parsed.type === 'cost-state') {
      finishResponse();
      const cumulative = nonNegativeNumber(parsed.totalAPIDuration);
      const delta = cumulative !== undefined && previousApiDuration !== undefined && cumulative > previousApiDuration
        ? cumulative - previousApiDuration : undefined;
      acceptDuration(costTurn, nonNegativeNumber(parsed.durationMs) ?? delta);
      costTurn = undefined;
      previousApiDuration = cumulative;
      continue;
    }
    if (parsed.type === 'system' && parsed.subtype === 'turn_duration') {
      finishResponse();
      acceptDuration(roundTurn, nonNegativeNumber(parsed.durationMs));
      roundTurn = undefined;
      continue;
    }

    const message = parsed.message as Record<string, unknown> | undefined;
    if (!message || typeof message !== 'object') {
      continue;
    }
    const role = (message.role || parsed.type) as string;
    if (role !== 'user' && role !== 'assistant') {
      continue;
    }
    const ts = typeof parsed.timestamp === 'string' ? parsed.timestamp : undefined;
    if (ts) {
      if (!firstTs) {
        firstTs = ts;
      }
      lastTs = ts;
    }
    const model = asText(message.model) || undefined;
    const content = message.content;

    const push = (t: ConversationTurn): void => {
      if (!t.text && t.kind !== 'tool_use') {
        return;
      }
      all.push(t);
    };

    const start = all.length;
    if (typeof content === 'string' && content.trim()) {
      const { text, truncated } = clip(content, maxChars);
      push({ role: role as TurnRole, kind: role === 'user' ? 'prompt' : 'text', ts, text, model, truncated });
    } else if (Array.isArray(content)) {
      for (const b of content as Block[]) {
        if (!b || typeof b !== 'object') continue;
        if (b.type === 'text' && typeof b.text === 'string' && b.text.trim()) {
          const { text, truncated } = clip(b.text, maxChars);
          push({ role: role as TurnRole, kind: role === 'user' ? 'prompt' : 'text', ts, text, model, truncated });
        } else if (b.type === 'thinking' && includeThinking && typeof b.thinking === 'string' && b.thinking.trim()) {
          const { text, truncated } = clip(b.thinking, maxChars);
          push({ role: 'assistant', kind: 'thinking', ts, text, model, truncated });
        } else if (b.type === 'tool_use' && includeTools) {
          const { text, truncated } = clip(summarizeInput(b.input), maxChars);
          push({ role: 'assistant', kind: 'tool_use', ts, text, model, toolName: asText(b.name) || 'tool', truncated });
        } else if (b.type === 'tool_result' && includeTools) {
          const { text, truncated } = clip(flattenToolResult(b.content), maxChars);
          if (text) push({ role: 'user', kind: 'tool_result', ts, text, isError: b.is_error === true, truncated });
        }
      }
    }

    if (role === 'user') {
      finishResponse();
      if (all.slice(start).some(({ kind }) => kind === 'prompt')) roundTurn = undefined;
      continue;
    }
    if (parsed.isApiErrorMessage === true) continue;

    const id = asText(message.id);
    const key = id ? id + '\u0000' + asText(parsed.requestId) : '';
    const added = all.slice(start);
    const turn = added.find(({ kind }) => kind === 'text') ?? added[0];
    const durationMs = nonNegativeNumber(parsed.durationMs) ?? nonNegativeNumber(message.durationMs);
    const cache = cacheObservation(model, message.usage);
    // Prefer the final text and finalized metering a response may record on
    // a later line. Its thinking/tool blocks are still part of the transcript.
    if (key && response?.key === key) {
      if (!response.turn || (turn?.kind === 'text' && response.turn.kind !== 'text')) response.turn = turn;
      response.durationMs = durationMs ?? response.durationMs;
      response.cache = cache ?? response.cache;
    } else {
      finishResponse();
      response = { key, turn, durationMs, cache };
    }
  }
  finishResponse();

  const totalTurns = all.length;
  const promptCount = all.filter((t) => t.kind === 'prompt').length;

  // Round starts: each prompt begins a round; any leading non-prompt turns form
  // an initial round. Capping by ROUNDS (not raw turns) is what keeps prompts
  // from being starved when a single prompt is followed by dozens of tool turns.
  const roundStarts: number[] = [];
  all.forEach((t, idx) => {
    if (t.kind === 'prompt') {
      roundStarts.push(idx);
    } else if (roundStarts.length === 0) {
      roundStarts.push(idx);
    }
  });
  const totalRounds = roundStarts.length;

  let turns = all;
  if (opts.maxRounds && roundStarts.length > opts.maxRounds) {
    turns = all.slice(roundStarts[roundStarts.length - opts.maxRounds]);
  }
  if (opts.maxTurns && turns.length > opts.maxTurns) {
    turns = turns.slice(turns.length - opts.maxTurns);
  }

  return {
    turns,
    totalTurns,
    totalRounds,
    promptCount,
    title: customTitle || aiTitle || summary,
    firstTs,
    lastTs,
  };
}
