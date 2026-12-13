import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAnnualReview } from '../annualReview/aggregate';
import { anonymousAnnualPreview, selectAnnualChapters } from '../annualReview/chapters';
import { antigravity, claude, codex, indexed, period } from './annualReviewFixtures';

test('monthly details list the ordered union of positive days, counting each tool once per day', () => {
  const leap = '2024-02-29';
  const report = buildAnnualReview({
    ...period,
    claude: indexed([claude('2024-12-31'), claude(leap), claude('2024-02-10')]),
    codex: indexed([codex(leap), codex(leap), codex('2024-02-01')]),
    antigravity: indexed([antigravity('2024-01-01'), antigravity('2024-02-10'), antigravity(leap)]),
  });
  assert.deepEqual(report.activeDatesByMonth, {
    1: [{ day: '2024-01-01', tools: 1 }],
    2: [{ day: '2024-02-01', tools: 1 }, { day: '2024-02-10', tools: 2 }, { day: leap, tools: 3 }],
    12: [{ day: '2024-12-31', tools: 1 }],
  });
  assert.deepEqual(report.months, [{ month: 1, activeDays: 1 }, { month: 2, activeDays: 3 }, { month: 12, activeDays: 1 }]);
  assert.equal(report.activeDays, 5);
  assert.equal(report.multiToolDays, 2);
});

test('a single tool respects leap-day local cutoff, excluding missing, zero, future and prior-year days', () => {
  const zone = 'Asia/Shanghai';
  const report = buildAnnualReview({
    ...period, timeZone: zone, now: Date.parse('2024-02-28T16:00:00Z'),
    claude: indexed([claude('2024-03-01'), claude('2024-02-29'), claude('2024-01-03', undefined, 0),
      claude('2023-12-31')], zone),
  });
  assert.equal(report.throughDay, '2024-02-29');
  assert.deepEqual(report.activeDatesByMonth, { 2: [{ day: '2024-02-29', tools: 1 }] });
  assert.equal(report.multiToolDays, null);
  const missing = buildAnnualReview(period);
  const zero = buildAnnualReview({ ...period, claude: indexed([claude('2024-01-01', undefined, 0)]) });
  assert.deepEqual(missing.activeDatesByMonth, {});
  assert.deepEqual(zero.activeDatesByMonth, {});
  assert.equal(missing.activeDays, null);
  assert.equal(zero.activeDays, 0);
});

test('partial details retain verified observations while ignoring invalid counts and unverified calendars', () => {
  const bad = codex('2024-04-15');
  bad.total.processed = NaN;
  const report = buildAnnualReview({
    ...period,
    claude: indexed([claude('2024-04-16'), claude('2024-04-15')], 'UTC', 'partial'),
    codex: indexed([codex('2024-04-16'), bad]),
    antigravity: indexed([antigravity('2024-04-15'), antigravity('2024-05-01')], 'Asia/Shanghai'),
  });
  assert.equal(report.coverage, 'partial');
  assert.deepEqual(report.activeDatesByMonth, {
    4: [{ day: '2024-04-15', tools: 1 }, { day: '2024-04-16', tools: 2 }],
  });
  assert.throws(() => buildAnnualReview({ ...period, codex: indexed([codex('2024-02-30')]) }));
});

test('private observations expose no source fields and never enter the anonymous card', () => {
  const source = claude('2024-09-07', 'private-model');
  for (const key of ['user', 'project', 'prompt', 'sessionId', 'path']) {
    Object.defineProperty(source.data, key, { enumerable: true, get() { throw Error('private field'); } });
  }
  const report = buildAnnualReview({ ...period, claude: indexed([source]) });
  assert.deepEqual(report.activeDatesByMonth, { 9: [{ day: source.date, tools: 1 }] });
  Object.defineProperty(report, 'activeDatesByMonth', { get() { throw Error('private detail'); } });
  const card = anonymousAnnualPreview(report);
  assert.deepEqual(card, { year: 2024, yearToDate: false, coverage: 'complete', activeDays: 1,
    activeMonths: 1, tools: 1, multiToolDays: null });
  assert.deepEqual(selectAnnualChapters(report).pop(), { kind: 'preview', card });
});

test('full leap-year details touch only bounded date keys beyond the selected year in a large sorted index', () => {
  let visited = 0;
  const history = new Proxy(new Array<ReturnType<typeof codex>>(100000), {
    get(target, key) {
      if (key === 'length') return target.length;
      assert.ok(++visited < 400, 'no second index scan');
      const day = new Date(Date.UTC(2024, 0, 50000 - Number(key))).toISOString().slice(0, 10);
      const row = codex(day);
      if (!day.startsWith('2024-')) {
        Object.defineProperty(row, 'total', { get() { throw Error('out-of-year payload'); } });
      }
      return row;
    },
  });
  const report = buildAnnualReview({ ...period, codex: indexed(history) });
  assert.equal(report.activeDatesByMonth[2]?.length, 29);
  assert.deepEqual(report.activeDatesByMonth[12]?.[30], { day: '2024-12-31', tools: 1 });
  assert.equal(Object.values(report.activeDatesByMonth).flat().length, 366);
});
