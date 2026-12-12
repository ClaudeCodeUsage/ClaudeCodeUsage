// Tests for the read-only conversation viewer's .jsonl parser.

import { test } from 'node:test';
import * as assert from 'node:assert/strict';

import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import * as path from 'node:path';

import { parseConversation, readConversationTail } from '../conversationLog';

const line = (o: unknown): string => JSON.stringify(o);

const SAMPLE = [
  line({ type: 'custom-title', customTitle: 'My session' }),
  line({ type: 'summary', summary: 'ignored because custom wins' }),
  line({
    type: 'user',
    uuid: 'u1',
    timestamp: '2026-07-01T10:00:00Z',
    message: { role: 'user', content: 'Fix the login bug' },
  }),
  line({
    type: 'assistant',
    uuid: 'a1',
    timestamp: '2026-07-01T10:00:05Z',
    message: {
      role: 'assistant',
      model: 'claude-opus-4-8',
      content: [
        { type: 'thinking', thinking: 'Let me look at auth.ts' },
        { type: 'text', text: 'I will check auth.ts.' },
        { type: 'tool_use', name: 'Read', input: { file_path: 'src/auth.ts' } },
      ],
    },
  }),
  line({
    type: 'user',
    uuid: 'u2',
    timestamp: '2026-07-01T10:00:06Z',
    message: { role: 'user', content: [{ type: 'tool_result', content: 'file contents...', is_error: false }] },
  }),
  line({
    type: 'assistant',
    uuid: 'a2',
    timestamp: '2026-07-01T10:00:10Z',
    message: { role: 'assistant', model: 'claude-opus-4-8', content: [{ type: 'text', text: 'Found it: line 42.' }] },
  }),
].join('\n');

test('parses titles, prompts, text, thinking and tool turns in order', () => {
  const r = parseConversation(SAMPLE);
  assert.equal(r.title, 'My session');
  assert.equal(r.promptCount, 1);
  const kinds = r.turns.map((t) => t.kind);
  assert.deepEqual(kinds, ['prompt', 'thinking', 'text', 'tool_use', 'tool_result', 'text']);
  assert.equal(r.turns[0].text, 'Fix the login bug');
  assert.equal(r.turns[3].toolName, 'Read');
  assert.equal(r.turns[3].text, 'src/auth.ts');
  assert.equal(r.turns[5].model, 'claude-opus-4-8');
  assert.equal(r.firstTs, '2026-07-01T10:00:00Z');
  assert.equal(r.lastTs, '2026-07-01T10:00:10Z');
});

test('skips meta and sidechain lines, and dedupes by uuid', () => {
  const txt = [
    line({ type: 'user', uuid: 'm', isMeta: true, message: { role: 'user', content: '<command stdout>' } }),
    line({ type: 'assistant', uuid: 's', isSidechain: true, message: { role: 'assistant', content: [{ type: 'text', text: 'subagent' }] } }),
    line({ type: 'user', uuid: 'dup', message: { role: 'user', content: 'hello' } }),
    line({ type: 'user', uuid: 'dup', message: { role: 'user', content: 'hello again (same uuid)' } }),
  ].join('\n');
  const r = parseConversation(txt);
  assert.equal(r.turns.length, 1);
  assert.equal(r.turns[0].text, 'hello');
});

test('malformed lines are skipped, not fatal', () => {
  const txt = ['not json', '', '   ', line({ type: 'user', uuid: 'x', message: { role: 'user', content: 'ok' } })].join('\n');
  const r = parseConversation(txt);
  assert.equal(r.turns.length, 1);
  assert.equal(r.turns[0].text, 'ok');
});

test('maxTurns keeps the most recent turns; totalTurns reports the full count', () => {
  const many = Array.from({ length: 10 }, (_, i) =>
    line({ type: 'user', uuid: 'u' + i, message: { role: 'user', content: 'msg ' + i } })
  ).join('\n');
  const r = parseConversation(many, { maxTurns: 3 });
  assert.equal(r.totalTurns, 10);
  assert.equal(r.turns.length, 3);
  assert.deepEqual(r.turns.map((t) => t.text), ['msg 7', 'msg 8', 'msg 9']);
});

test('maxRounds keeps the last N rounds, not raw turns (prompts are not starved)', () => {
  // 4 rounds; each prompt followed by many tool turns — a raw-turn cap would
  // drop early prompts, a round cap keeps whole rounds.
  const parts: string[] = [];
  for (let p = 0; p < 4; p++) {
    parts.push(line({ type: 'user', uuid: 'p' + p, message: { role: 'user', content: 'prompt ' + p } }));
    for (let k = 0; k < 5; k++) {
      parts.push(
        line({ type: 'assistant', uuid: `a${p}_${k}`, message: { role: 'assistant', content: [{ type: 'tool_use', name: 'Bash', input: { command: 'x' } }] } })
      );
    }
  }
  const r = parseConversation(parts.join('\n'), { maxRounds: 2 });
  assert.equal(r.totalRounds, 4);
  assert.equal(r.turns.filter((t) => t.kind === 'prompt').length, 2); // last 2 prompts kept whole
  assert.deepEqual(r.turns.filter((t) => t.kind === 'prompt').map((t) => t.text), ['prompt 2', 'prompt 3']);
});

test('maxCharsPerTurn truncates and flags it', () => {
  const long = 'x'.repeat(2000);
  const r = parseConversation(line({ type: 'user', uuid: 'u', message: { role: 'user', content: long } }), {
    maxCharsPerTurn: 100,
  });
  assert.equal(r.turns[0].text.length, 100);
  assert.equal(r.turns[0].truncated, true);
});

test('includeThinking / includeTools filters drop those turns', () => {
  const r = parseConversation(SAMPLE, { includeThinking: false, includeTools: false });
  const kinds = r.turns.map((t) => t.kind);
  assert.deepEqual(kinds, ['prompt', 'text', 'text']);
});

test('ai-title is used when no custom-title is present', () => {
  const txt = [
    line({ type: 'ai-title', aiTitle: 'Auto title' }),
    line({ type: 'user', uuid: 'u', message: { role: 'user', content: 'hi' } }),
  ].join('\n');
  assert.equal(parseConversation(txt).title, 'Auto title');
});

test('annotates explicit response latency and same-model cache breaks once per response', () => {
  const assistant = (uuid: string, read: number, write: number, extra: Record<string, unknown> = {}) => line({
    type: 'assistant',
    uuid,
    message: {
      model: 'claude-sonnet-4-6',
      content: [{ type: 'thinking', thinking: 'thought' }, { type: 'text', text: uuid }],
      usage: { cache_read_input_tokens: read, cache_creation_input_tokens: write },
    },
    ...extra,
  });
  const result = parseConversation([
    assistant('warm', 8_000, 100),
    assistant('break', 500, 6_000, { durationMs: 12_000 }),
    assistant('break', 1, 20_000, { durationMs: 99_000 }), // duplicate UUID
    assistant('ordinary', 1_000, 300, { durationMs: -1 }),
  ].join('\n'));
  assert.deepEqual(result.turns.map(({ kind, durationMs, cacheBreak }) => [kind, durationMs, cacheBreak]), [
    ['thinking', undefined, undefined], ['text', undefined, undefined],
    ['thinking', undefined, undefined], ['text', 12_000, ['write-spike', 'read-drop']],
    ['thinking', undefined, undefined], ['text', undefined, undefined],
  ]);
});

test('derives latency only for an unambiguous interval between API cost snapshots', () => {
  const assistant = (content: string) => line({ type: 'assistant', message: { content } });
  const snapshot = (totalAPIDuration: number) => line({ type: 'cost-state', totalAPIDuration });
  const result = parseConversation([
    assistant('no baseline'), snapshot(8_000),
    assistant('one metered response'), snapshot(20_000),
    assistant('not separable one'), assistant('not separable two'), snapshot(45_000),
    assistant('decreasing counter'), snapshot(2_000),
    line({ type: 'user', message: { content: 'new prompt' } }),
    assistant('direct marker'),
    line({ type: 'system', subtype: 'turn_duration', durationMs: 15_000 }),
  ].join('\n'));
  assert.deepEqual(result.turns.map(({ durationMs }) => durationMs), [
    undefined, 12_000, undefined, undefined, undefined, undefined, 15_000,
  ]);
});

test('a missing cache observation or model change does not manufacture a cache drop', () => {
  const assistant = (model: string, contents: Record<string, unknown>) => line({
    type: 'assistant',
    message: { model, content: 'reply', usage: contents },
  });
  const result = parseConversation([
    assistant('model-a', { cache_read_input_tokens: 9_000 }),
    assistant('model-a', { input_tokens: 3 }),
    assistant('model-b', { cache_read_input_tokens: 0, cache_creation_input_tokens: 10_000 }),
    assistant('model-b', { cache_read_input_tokens: 0, cache_creation_input_tokens: 20_000 }),
  ].join('\n'));
  assert.ok(result.turns.every(({ cacheBreak }) => cacheBreak === undefined));
});

test('uses finalized metering from split response lines and native split cache writes', () => {
  const usage = (read: number, short: number, long: number) => ({
    cache_read_input_tokens: read,
    cache_creation: { ephemeral_5m_input_tokens: short, ephemeral_1h_input_tokens: long },
  });
  const r = parseConversation([
    line({ type: 'assistant', message: { id: 'warm', model: 'm', content: 'warm', usage: usage(10_000, 20, 100) } }),
    line({ type: 'assistant', requestId: 'request', message: { id: 'reply', model: 'm', content: [{ type: 'thinking', thinking: 'thinking' }] } }),
    line({ type: 'assistant', requestId: 'request', message: { id: 'reply', model: 'm', content: 'reply', durationMs: 11_000, usage: usage(100, 500, 2_000) } }),
  ].join('\n'));
  assert.equal(r.turns[1].cacheBreak, undefined);
  assert.equal(r.turns[1].durationMs, undefined);
  assert.deepEqual(r.turns[2].cacheBreak, ['write-spike', 'read-drop']);
  assert.equal(r.turns[2].durationMs, 11_000);
});


test('grows the bounded tail across prompt rounds and discards a partial first line', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'conversation-tail-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'session.jsonl');
  const prompt = (content: string) => line({ type: 'user', message: { content } });
  const filler = line({ type: 'progress', data: 'x'.repeat(3 * 1024 * 1024) });
  await writeFile(file, [
    line({ type: 'custom-title', customTitle: 'Header title' }),
    filler, filler, prompt('Earlier prompt'), filler, prompt('最新 prompt'),
    line({ type: 'ai-title', aiTitle: 'Lower priority tail title' }),
  ].join('\n'));

  const parsed = await readConversationTail(file, { maxRounds: 2 });
  assert.equal(parsed?.title, 'Header title');
  assert.deepEqual(parsed?.turns.map(({ text }) => text), ['Earlier prompt', '最新 prompt']);
});

test('ignores a JSON-looking suffix of an oversized partial line at the cap', async (t) => {
  const dir = await mkdtemp(path.join(tmpdir(), 'conversation-cap-'));
  t.after(() => rm(dir, { recursive: true, force: true }));
  const file = path.join(dir, 'session.jsonl');
  const phantom = line({ type: 'user', message: { content: 'Phantom prompt' } });
  const real = line({ type: 'user', message: { content: 'Real prompt' } });
  const suffix = phantom + '\n' + real + '\n';
  const filler = line({ type: 'progress', data: '' });
  const padding = 16 * 1024 * 1024 - Buffer.byteLength(suffix + filler);
  await writeFile(file, 'x'.repeat(1024 * 1024) + suffix + filler + ' '.repeat(padding));
  const parsed = await readConversationTail(file, { maxRounds: 2 });
  assert.deepEqual(parsed?.turns.map(({ text }) => text), ['Real prompt']);
});
