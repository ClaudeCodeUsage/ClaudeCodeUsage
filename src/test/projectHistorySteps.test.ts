import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { buildProjectHistory, projectHistorySteps, type ProjectHistoryInput } from '../projectHistory';
import type { ClaudeUsageRecord } from '../types';
import { snapshotFixture } from './codexFixtures';
import { createEmptyAntigravityIndex } from '../providers/antigravity/antigravityIndex';

const path = '/example/atlas';
const options = { timeZone: 'Asia/Shanghai', asOfDay: '2026-07-20' };
const all = { startDayKey: null, endDayKey: options.asOfDay };
function row(timestamp: string, session?: string): ClaudeUsageRecord {
  return { timestamp, _projectPath: path, _sessionId: session,
    message: { usage: { input_tokens: 2, output_tokens: 3 } } };
}

test('stepped and synchronous readers agree on unlabelled activity and deliver only accepted session instants', () => {
  const seen: unknown[] = [];
  const before = row('2026-07-19T15:59:59Z', 'cross');
  const after = row('2026-07-19T16:00:00Z', 'cross');
  const input: ProjectHistoryInput = { ...options, claude: {
    complete: true, projectPath: path,
    records: [before, after, row('2026-07-19T16:05:00Z'), row(after.timestamp, 'unknown'),
      row('2026-07-20T16:00:00Z', 'future'), row('2026-02-29T01:00:00Z', 'invalid'),
      row('2026-07-19T99:00:00Z', 'invalid'), { ...before, _projectPath: '/other/atlas' },
      { ...before, isApiErrorMessage: true }, { ...before, _isUserPrompt: true },
      { ...before, message: { usage: { input_tokens: 0, output_tokens: 0 } } }],
    onObservation: (...args) => seen.push(args),
  } };
  const steps = projectHistorySteps(input);
  assert.deepEqual(seen, []);
  let next = steps.next();
  while (!next.done) next = steps.next();
  const expected = [['2026-07-19', 'cross', Date.parse(before.timestamp)],
    ['2026-07-20', 'cross', Date.parse(after.timestamp)]];
  assert.deepEqual(seen, expected);
  seen.length = 0;
  const sync = buildProjectHistory(input);
  assert.deepEqual(seen, expected);
  const selected = next.value.select(all);
  assert.equal(selected.activeDays, 2);
  assert.deepEqual(selected.sources[0].issues, ['invalid-day', 'missing-session', 'unknown-model']);
  assert.deepEqual(selected.days, sync.select(all).days);
  assert.deepEqual(selected.sessionsOn('2026-07-19').rows[0], {
    provider: 'claude', ordinal: 1, models: [], inputTokens: 2, outputTokens: 3,
    firstDay: '2026-07-19', lastDay: '2026-07-20', activeDays: 2,
  });
  assert.doesNotMatch(JSON.stringify(selected), /cross|example|16:00/);
});

test('stopping a batch closes the caller iterator without reading further or firing more callbacks', () => {
  let reads = 0, observed = 0, closed = false;
  function* records() {
    try {
      for (; reads < 10000; reads++) yield row('2026-07-19T01:00:00Z', 'session');
    } finally { closed = true; }
  }
  const steps = projectHistorySteps({ ...options, claude: {
    projectPath: path, complete: true, records: records(), onObservation: () => observed++,
  } });
  for (const _batch of steps) break;
  assert.ok(observed > 0 && observed < 10000);
  assert.equal(closed, true);
  const stopped = [reads, observed];
  assert.equal(steps.next().done, true);
  assert.deepEqual([reads, observed], stopped);
});

test('long provider scans yield even when the matching project is absent', () => {
  const snapshot = snapshotFixture();
  snapshot.files = Array(10000).fill(snapshot.files[0]);
  const projectKey = 'f'.repeat(64);
  const index = createEmptyAntigravityIndex('synthetic');
  const projectLabels = new Map(Array.from({ length: 10000 }, (_, n) =>
    [String(n), { key: 'd'.repeat(64), name: 'other' }] as const));
  for (const input of [
    { ...options, codex: { snapshot, projectKey } },
    { ...options, antigravity: { snapshot: { index, projectLabels }, projectKey } },
  ]) {
    const steps = projectHistorySteps(input);
    let next = steps.next(), yields = 0;
    while (!next.done) { yields++; next = steps.next(); }
    assert.ok(yields > 1);
    assert.deepEqual(next.value.select(all).days, buildProjectHistory(input).select(all).days);
  }
});
