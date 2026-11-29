import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { parseAntigravityBytes } from '../providers/antigravity/antigravityParser';
import { parseAntigravityModelEffort } from '../providers/antigravity/antigravitySchema';
import {
  ANTIGRAVITY_ROOT_EXPECTED,
  ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS,
  ANTIGRAVITY_SUBAGENT_TRANSCRIPT_ROWS,
  serializeTranscriptLines,
} from './antigravityFixtures';

test('parseAntigravityModelEffort splits effort suffixes while preserving full model ID', () => {
  assert.deepEqual(parseAntigravityModelEffort('gemini-4-neon-xhigh'), {
    model: 'gemini-4-neon-xhigh',
    baseModel: 'gemini-4-neon',
    effort: 'xhigh',
  });
  assert.deepEqual(parseAntigravityModelEffort('gemini-4-hydrogen-tiered-high'), {
    model: 'gemini-4-hydrogen-tiered-high',
    baseModel: 'gemini-4-hydrogen',
    effort: 'high',
  });
  assert.deepEqual(parseAntigravityModelEffort('gemini-2.5-pro'), {
    model: 'gemini-2.5-pro',
    baseModel: 'gemini-2.5-pro',
  });
  assert.deepEqual(parseAntigravityModelEffort(undefined), {
    model: 'unknown',
    baseModel: 'unknown',
  });
});

test('parseAntigravityBytes deduplicates step_index, converts fresh input to total, and flags checkpoints/errors', () => {
  const buffer = Buffer.from(serializeTranscriptLines(ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS), 'utf8');
  const result = parseAntigravityBytes(buffer);

  assert.equal(result.role, 'root');
  assert.equal(result.hadDuplicateStepIndex, true);
  assert.equal(result.maxStepIndex, 5);
  assert.equal(result.steps.size, 4);
  assert.equal(result.truncatedTrailingLine, false);

  let freshSum = 0;
  let cacheSum = 0;
  let inputSum = 0;
  let outputSum = 0;
  let turns = 0;
  let checkpoints = 0;
  let subagentCalls = 0;

  for (const step of result.steps.values()) {
    const cached = step.tokens.cachedInput ?? 0;
    freshSum += step.tokens.inputTotal - cached;
    cacheSum += cached;
    inputSum += step.tokens.inputTotal;
    outputSum += step.tokens.outputTotal;
    if (step.kind === 'checkpoint') checkpoints += 1;
    else turns += 1;
    subagentCalls += step.subagentInvocations;
  }

  assert.equal(freshSum, ANTIGRAVITY_ROOT_EXPECTED.freshInput);
  assert.equal(cacheSum, ANTIGRAVITY_ROOT_EXPECTED.cachedInput);
  assert.equal(inputSum, ANTIGRAVITY_ROOT_EXPECTED.inputTotal);
  assert.equal(outputSum, ANTIGRAVITY_ROOT_EXPECTED.outputTotal);
  assert.equal(turns, ANTIGRAVITY_ROOT_EXPECTED.turns);
  assert.equal(checkpoints, ANTIGRAVITY_ROOT_EXPECTED.checkpoints);
  assert.equal(subagentCalls, ANTIGRAVITY_ROOT_EXPECTED.subagentCalls);

  const checkpointStep = result.steps.get(4);
  assert.equal(checkpointStep?.model, 'checkpoint');
  assert.ok(result.qualityFlags['checkpoint-without-model'] >= 1);
  assert.ok(result.qualityFlags['error-step-tokens'] >= 1);
  assert.ok(result.qualityFlags['duplicate-step-index'] >= 1);
});

test('parseAntigravityBytes classifies subagent transcripts starting with SYSTEM_MESSAGE', () => {
  const buffer = Buffer.from(
    serializeTranscriptLines(ANTIGRAVITY_SUBAGENT_TRANSCRIPT_ROWS),
    'utf8',
  );
  const result = parseAntigravityBytes(buffer);
  assert.equal(result.role, 'subagent');
  assert.equal(result.steps.size, 1);
  const step = result.steps.get(1);
  assert.equal(step?.tokens.inputTotal, 5_000);
  assert.equal(step?.tokens.cachedInput, 1_000);
  assert.equal(step?.tokens.outputTotal, 300);
});

test('parseAntigravityBytes rewinds truncated trailing line and rejects invalid tokens/json', () => {
  const line1 = JSON.stringify(ANTIGRAVITY_SUBAGENT_TRANSCRIPT_ROWS[0]);
  const line2 = JSON.stringify(ANTIGRAVITY_SUBAGENT_TRANSCRIPT_ROWS[1]);
  const invalidJson = '{broken-json';
  const badTokens = JSON.stringify({
    step_index: 2,
    type: 'PLANNER_RESPONSE',
    status: 'DONE',
    created_at: '2026-11-29T09:11:00Z',
    model: 'gemini-2.5-flash',
    input_tokens: -5,
    output_tokens: 10,
  });
  const partialTrailing = '{"step_index":3,"type":"PLANNER_RESPONSE"';
  const raw = `${line1}\n${line2}\n${invalidJson}\n${badTokens}\n${partialTrailing}`;
  const buffer = Buffer.from(raw, 'utf8');

  const result = parseAntigravityBytes(buffer);
  assert.equal(result.truncatedTrailingLine, true);
  assert.equal(result.byteOffset, Buffer.byteLength(`${line1}\n${line2}\n${invalidJson}\n${badTokens}\n`, 'utf8'));
  assert.equal(result.steps.size, 1);
  assert.equal(result.qualityFlags['invalid-json'], 1);
  assert.equal(result.qualityFlags['invalid-token-count'], 1);
  assert.equal(result.qualityFlags['truncated-jsonl'], 1);
});
