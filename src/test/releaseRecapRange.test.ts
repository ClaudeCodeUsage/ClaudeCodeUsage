import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { calculateVersionRange, type VersionMarker } from '../releaseRecap/range';

const a: VersionMarker = { kind: 'lightweight', timeMs: Date.parse('2024-03-09T07:45:00Z') };
const b: VersionMarker = { kind: 'annotated', timeMs: Date.parse('2024-03-11T07:00:00Z') };
const zone = 'America/Los_Angeles';
const commits = [Date.parse('2023-01-01T19:00Z'), Date.parse('2024-03-10T09:30Z'), Date.parse('2024-03-10T10:30Z')];
const forward = { startOnly: 0, endOnlyMs: commits };

test('graph includes older merged commits, buckets by local committer day, and keeps both date sources', () => {
  const result = calculateVersionRange(a, b, forward, zone);
  assert.deepEqual(result, {
    direction: 'forward', commitCount: 3, commitDays: 2, timeZone: zone,
    startSource: 'committer', endSource: 'tagger',
    window: { kind: 'overlap', startDayKey: '2024-03-08', endDayKey: '2024-03-11',
      lastTouched: '2024-03-10', fullDays: { startDayKey: '2024-03-09', endDayKey: '2024-03-10' } },
  });
});

test('a partial day at the last supported date has no complete day', () => {
  const timeMs = Date.parse('9999-12-31T01:00Z');
  const { window } = calculateVersionRange({ ...a, timeMs }, { ...b, timeMs: timeMs + 1000 }, forward, 'UTC');
  assert.ok(window.kind === 'overlap');
  assert.equal(window.fullDays, null);
});

test('a proven empty difference differs from a fork, reverse order and missing history', () => {
  const range = (startOnly: number, endOnlyMs: number[]) => calculateVersionRange(a, b, { startOnly, endOnlyMs }, zone);
  assert.equal(range(0, []).direction, 'same');
  assert.equal(range(0, []).commitCount, 0);
  assert.equal(range(0, []).commitDays, 0);
  assert.equal(range(1, []).direction, 'reverse');
  assert.equal(range(1, commits).direction, 'diverged');
  assert.equal(range(1, commits).commitCount, 3);
  for (const result of [range(0, []), range(1, []), range(1, commits)]) {
    assert.deepEqual(result.window, { kind: 'nonlinear' });
  }
  const shallow = calculateVersionRange(a, b, 'shallow', zone);
  assert.equal(shallow.direction, 'shallow');
  assert.equal(shallow.commitCount, null);
  assert.equal(shallow.commitDays, null);
});

test('invalid dates, clock skew and invalid configured zone do not erase graph evidence or use host dates', () => {
  for (const timeMs of [null, NaN, Infinity, 1e16]) {
    const result = calculateVersionRange({ ...a, timeMs }, b, { startOnly: 0, endOnlyMs: [timeMs] }, zone);
    assert.equal(result.commitCount, 1);
    assert.equal(result.commitDays, null);
    assert.equal(result.window.kind, 'missing-time');
  }
  for (const start of [a, b]) {
    assert.equal(calculateVersionRange(start, a, forward, zone).window.kind, 'unordered-time');
  }
  const invalid = calculateVersionRange(a, b, forward, 'Missing/Zone');
  assert.equal(invalid.commitDays, null);
  assert.equal(invalid.window.kind, 'invalid-zone');
});

test('large graph walks yield before publishing, are cancellable and match pure range results', async () => {
  const { versionRangeSteps } = await import('../releaseRecap/range');
  const { readBatches } = await import('../releaseRecap/batches');
  const times = Array.from({ length: 10_000 }, (_, i) => a.timeMs! + i * 60_000);
  let reads = 0;
  let current = true;
  const endOnlyMs = new Proxy(times, {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) {
        if (++reads === 1) setImmediate(() => { current = false; });
      }
      return Reflect.get(target, key, receiver);
    },
  });
  const steps = () => versionRangeSteps(a, b, { startOnly: 0, endOnlyMs }, zone);
  assert.equal(await readBatches(steps(), () => current), undefined);
  assert.ok(reads > 0 && reads < times.length);
  const completed = await readBatches(steps(), () => true);
  assert.deepEqual(completed, calculateVersionRange(a, b, { startOnly: 0, endOnlyMs: times }, zone));
  assert.equal(completed?.commitCount, 10_000);
  assert.equal(completed?.commitDays, 8);
});
