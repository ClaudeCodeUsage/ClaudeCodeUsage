import { open } from 'node:fs/promises';
import { AntigravityProjectCatalog, mergeProjectKey, projectKeyForFileCall } from './antigravityProjectMatch';
import { ProviderThreadRole } from '../providerTypes';
import {
  AntigravityFileParseResult,
  AntigravityParsedStep,
  AntigravityQualityFlag,
  finiteNonNegativeInt,
  isValidTokenCount,
  parseAntigravityModelEffort,
} from './antigravitySchema';

export const ANTIGRAVITY_MAX_LINE_BYTES = 4 * 1024 * 1024;

function incrementFlag(flags: Record<string, number>, flag: AntigravityQualityFlag): void {
  flags[flag] = (flags[flag] ?? 0) + 1;
}

export interface AntigravityParseOptions {
  projectCatalog?: AntigravityProjectCatalog;
  initialState?: {
    sawUserInput?: boolean;
    sawSystemHeader?: boolean;
    seenAnyLine?: boolean;
  };
}

/**
 * Parse raw UTF-8 JSONL bytes from an Antigravity `transcript.jsonl` file or
 * appended tail slice. Deduplicates steps by `step_index` (last-wins) and
 * never retains raw prompt/response text, thinking bodies, or tool args.
 */
export function parseAntigravityBytes(
  buffer: Buffer,
  options: AntigravityParseOptions = {},
): AntigravityFileParseResult {
  const steps = new Map<number, AntigravityParsedStep>();
  const projectSteps = options.projectCatalog ? new Map<number, string | null | undefined>() : undefined;
  const qualityFlags: Record<string, number> = Object.create(null);
  let sawUserInput = Boolean(options.initialState?.sawUserInput);
  let sawSystemHeader = Boolean(options.initialState?.sawSystemHeader);
  let seenAnyLine = Boolean(options.initialState?.seenAnyLine);
  let maxStepIndex = -1;
  let hadDuplicateStepIndex = false;
  let truncatedTrailingLine = false;
  let processedOffset = 0;

  let lineStart = 0;
  while (lineStart < buffer.length) {
    const newlineIdx = buffer.indexOf(0x0a, lineStart);
    const hasNewline = newlineIdx !== -1;
    const rawLineEnd = hasNewline ? newlineIdx : buffer.length;
    let lineEnd = rawLineEnd;
    if (lineEnd > lineStart && buffer[lineEnd - 1] === 0x0d) {
      lineEnd -= 1;
    }
    const lineByteLength = lineEnd - lineStart;
    const nextCursor = hasNewline ? newlineIdx + 1 : buffer.length;

    if (lineByteLength === 0) {
      lineStart = nextCursor;
      processedOffset = nextCursor;
      continue;
    }

    if (lineByteLength > ANTIGRAVITY_MAX_LINE_BYTES) {
      incrementFlag(qualityFlags, 'oversized-jsonl-line');
      seenAnyLine = true;
      lineStart = nextCursor;
      processedOffset = nextCursor;
      continue;
    }

    let parsed: unknown;
    try {
      parsed = JSON.parse(buffer.subarray(lineStart, lineEnd).toString('utf8'));
    } catch {
      if (!hasNewline) {
        // An active writer may be mid-flush on the final line; rewind byteOffset
        // so the next incremental read picks up the completed line cleanly.
        truncatedTrailingLine = true;
        incrementFlag(qualityFlags, 'truncated-jsonl');
        break;
      }
      incrementFlag(qualityFlags, 'invalid-json');
      seenAnyLine = true;
      lineStart = nextCursor;
      processedOffset = nextCursor;
      continue;
    }

    processedOffset = nextCursor;
    lineStart = nextCursor;

    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      incrementFlag(qualityFlags, 'invalid-json');
      seenAnyLine = true;
      continue;
    }

    const row = parsed as Record<string, unknown>;
    const rowType = typeof row.type === 'string' ? row.type : '';
    const rowSource = typeof row.source === 'string' ? row.source : '';

    if (rowType === 'USER_INPUT') {
      sawUserInput = true;
    } else if (!seenAnyLine && rowType === 'SYSTEM_MESSAGE' && rowSource === 'SYSTEM') {
      sawSystemHeader = true;
    }
    seenAnyLine = true;

    const hasAnyTokenField =
      row.input_tokens !== undefined ||
      row.cache_read_tokens !== undefined ||
      row.output_tokens !== undefined;

    if (rowType !== 'PLANNER_RESPONSE' && rowType !== 'CHECKPOINT' && !hasAnyTokenField) {
      continue;
    }
    const rawStepIndex = row.step_index;
    const stepIndex =
      typeof rawStepIndex === 'number' && Number.isSafeInteger(rawStepIndex) && rawStepIndex >= 0
        ? rawStepIndex
        : -1;
    // Keep file evidence independent of token and timestamp validity. A later
    // revision of the same planner step replaces only that step's evidence.
    if (stepIndex >= 0 && projectSteps && options.projectCatalog && rowType === 'PLANNER_RESPONSE') {
      let projectKey: string | null | undefined;
      if (Array.isArray(row.tool_calls)) {
        for (const call of row.tool_calls) {
          if (!call || typeof call !== 'object') continue;
          projectKey = mergeProjectKey(projectKey, projectKeyForFileCall(options.projectCatalog, call));
          if (projectKey === null) break;
        }
      }
      projectSteps.set(stepIndex, projectKey);
      maxStepIndex = Math.max(maxStepIndex, stepIndex);
    }
    if (!hasAnyTokenField) continue;
    if (stepIndex < 0) {
      incrementFlag(qualityFlags, 'invalid-token-count');
      continue;
    }

    const timestamp =
      typeof row.created_at === 'string' ? Date.parse(row.created_at) : Number.NaN;
    if (!Number.isFinite(timestamp) || timestamp <= 0) {
      incrementFlag(qualityFlags, 'invalid-event-timestamp');
      continue;
    }

    const validInput = row.input_tokens === undefined || isValidTokenCount(row.input_tokens);
    const validCache = row.cache_read_tokens === undefined || isValidTokenCount(row.cache_read_tokens);
    const validOutput = row.output_tokens === undefined || isValidTokenCount(row.output_tokens);
    if (!validInput || !validCache || !validOutput) {
      incrementFlag(qualityFlags, 'invalid-token-count');
      continue;
    }

    // Verified against live transcripts: `input_tokens` is uncached fresh input.
    const freshInput = finiteNonNegativeInt(row.input_tokens ?? 0);
    const cachedInput = finiteNonNegativeInt(row.cache_read_tokens ?? 0);
    const outputTotal = finiteNonNegativeInt(row.output_tokens ?? 0);
    const inputTotal = freshInput + cachedInput;

    const kind: 'planner' | 'checkpoint' = rowType === 'CHECKPOINT' ? 'checkpoint' : 'planner';
    const status = typeof row.status === 'string' ? row.status : 'UNKNOWN';
    const stepFlags: AntigravityQualityFlag[] = [];

    let modelIdentity = parseAntigravityModelEffort(row.model);
    if (kind === 'checkpoint' && modelIdentity.model === 'unknown') {
      modelIdentity = { model: 'checkpoint', baseModel: 'checkpoint' };
      stepFlags.push('checkpoint-without-model');
      incrementFlag(qualityFlags, 'checkpoint-without-model');
    }

    if (status === 'ERROR') {
      stepFlags.push('error-step-tokens');
      incrementFlag(qualityFlags, 'error-step-tokens');
    }

    let subagentInvocations = 0;
    if (Array.isArray(row.tool_calls)) {
      for (const tc of row.tool_calls) {
        if (tc && typeof tc === 'object' && tc.name === 'invoke_subagent') {
          subagentInvocations += 1;
        }
      }
    }

    if (steps.has(stepIndex)) {
      hadDuplicateStepIndex = true;
      stepFlags.push('duplicate-step-index');
      incrementFlag(qualityFlags, 'duplicate-step-index');
    }
    if (stepIndex > maxStepIndex) {
      maxStepIndex = stepIndex;
    }

    steps.set(stepIndex, {
      stepIndex,
      timestamp,
      kind,
      status,
      model: modelIdentity.model,
      baseModel: modelIdentity.baseModel,
      ...(modelIdentity.effort ? { effort: modelIdentity.effort } : {}),
      tokens: {
        inputTotal,
        cachedInput,
        outputTotal,
      },
      subagentInvocations,
      qualityFlags: stepFlags,
    });
  }

  const role: ProviderThreadRole = sawUserInput
    ? 'root'
    : sawSystemHeader
      ? 'subagent'
      : 'unknown';

  return {
    role,
    sawUserInput,
    sawSystemHeader,
    steps,
    ...(projectSteps ? { projectSteps } : {}),
    maxStepIndex,
    hadDuplicateStepIndex,
    byteOffset: processedOffset,
    truncatedTrailingLine,
    qualityFlags,
  };
}

/** Read bytes `[startOffset, endOffset)` from disk safely under an open handle. */
export async function readAntigravityByteRange(
  fsPath: string,
  startOffset = 0,
  maxBytes?: number,
): Promise<{ buffer: Buffer; size: number; mtimeMs: number; ino: number }> {
  const handle = await open(fsPath, 'r');
  try {
    const stat = await handle.stat();
    const safeStart = Math.max(0, Math.min(startOffset, stat.size));
    const remaining = Math.max(0, stat.size - safeStart);
    const toRead = maxBytes !== undefined ? Math.min(remaining, maxBytes) : remaining;
    const buffer = Buffer.allocUnsafe(toRead);
    let totalRead = 0;
    while (totalRead < toRead) {
      const { bytesRead } = await handle.read(buffer, totalRead, toRead - totalRead, safeStart + totalRead);
      if (bytesRead === 0) break;
      totalRead += bytesRead;
    }
    return {
      buffer: totalRead === toRead ? buffer : buffer.subarray(0, totalRead),
      size: stat.size,
      mtimeMs: stat.mtimeMs,
      ino: stat.ino,
    };
  } finally {
    await handle.close();
  }
}
