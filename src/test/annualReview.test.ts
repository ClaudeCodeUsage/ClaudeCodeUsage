import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAnnualReview } from '../annualReview/aggregate';
import { antigravity, claude, codex, indexed, period } from './annualReviewFixtures';

test('civil year includes leap day, counts a three-tool day once and never pools provider totals', () => {
  const leap = '2024-02-29';
  const result = buildAnnualReview({
    ...period,
    claude: indexed([claude('2025-01-01'), claude(leap), claude('2024-01-01'), claude('2023-12-31')]),
    codex: indexed([codex('2024-12-31'), codex(leap)]),
    antigravity: indexed([antigravity(leap), antigravity('2024-03-01'), antigravity('2024-12-31')]),
  });
  assert.equal(result.throughDay, '2024-12-31');
  assert.equal(result.yearToDate, false);
  assert.equal(result.coverage, 'complete');
  assert.equal(result.activeDays, 4);
  assert.equal(result.multiToolDays, 2);
  assert.deepEqual(result.months, [1, 2, 3, 12].map(month => ({ month, activeDays: 1 })));
  assert.deepEqual(result.providers.claude, {
    coverage: 'complete', observedDays: 2, activeDays: 2, processedTokens: 20,
    estimateKind: 'claudeEstimate', pricing: 'complete', estimateUSD: 2, pricedTokens: 20, unpricedTokens: 0,
  });
  assert.equal(result.providers.codex?.processedTokens, 20);
  assert.equal(result.providers.antigravity?.processedTokens, 27);
  assert.equal('processedTokens' in result || 'estimateUSD' in result || 'durationMs' in result, false);
});

test('the configured zone determines today, independently of host zone, DST and UTC year', () => {
  const zone = 'Asia/Shanghai';
  const now = Date.parse('2023-12-31T16:01:00Z');
  const local = buildAnnualReview({ ...period, timeZone: zone, now,
    codex: indexed([codex('2024-01-02'), codex('2024-01-01'), codex('2023-12-31')], zone) });
  assert.equal(local.throughDay, '2024-01-01');
  assert.equal(local.yearToDate, true);
  assert.equal(local.activeDays, 1);
  assert.throws(() => buildAnnualReview({ ...period, now }), RangeError);
  const ny = 'America/New_York';
  const dst = buildAnnualReview({ ...period, timeZone: ny, now: Date.parse('2024-03-11T03:59:00Z'),
    codex: indexed([codex('2024-03-11'), codex('2024-03-10'), codex('2024-03-09')], ny) });
  assert.equal(dst.throughDay, '2024-03-10');
  assert.equal(dst.activeDays, 2);
});

test('invalid report settings and impossible civil dates fail closed', () => {
  for (const invalid of [{ year: 2023.5 }, { year: 0 }, { now: NaN }, { timeZone: '' }, { timeZone: 'Bad/Zone' }]) {
    assert.throws(() => buildAnnualReview({ ...period, ...invalid }), RangeError);
  }
  assert.throws(() => buildAnnualReview({ ...period, codex: indexed([codex('2024-02-30')]) }));
});

test('missing, explicit zero and unverified calendars stay distinct', () => {
  const absent = buildAnnualReview({ ...period, codex: indexed([codex('2023-06-01')]) });
  assert.equal(absent.activeDays, null);
  assert.equal(absent.providers.codex?.processedTokens, null);
  assert.equal(absent.providers.codex?.estimateUSD, null);
  assert.equal(absent.coverage, 'unavailable');
  assert.equal(absent.multiToolDays, null);
  assert.deepEqual(absent.months, []);
  const zero = buildAnnualReview({ ...period, claude: indexed([claude('2024-04-02', undefined, 0)]) });
  assert.equal(zero.activeDays, 0);
  assert.equal(zero.providers.claude?.estimateUSD, 0);
  assert.equal(zero.providers.claude?.processedTokens, 0);
  const mixed = buildAnnualReview({ ...period, claude: indexed([claude('2024-04-02')]),
    codex: indexed([codex('2024-04-02')], 'Asia/Shanghai'),
    antigravity: indexed([antigravity('2024-03-01')], null) });
  assert.equal(mixed.activeDays, 1);
  assert.equal(mixed.multiToolDays, null);
  assert.equal(mixed.coverage, 'partial');
  assert.equal(mixed.providers.codex?.coverage, 'unverified');
  assert.equal(mixed.providers.antigravity?.processedTokens, null);
});

test('pricing coverage and index coverage are independent, including priced zero and unknown rates', () => {
  const result = buildAnnualReview({ ...period,
    claude: indexed([claude('2024-07-01', 'unknown')]),
    codex: indexed([codex('2024-08-02', 0, 0), codex('2024-08-01', 3, 1.25), codex('2024-07-01', 10, 0)]),
    antigravity: indexed([antigravity('2024-08-01')], 'UTC', 'partial') });
  assert.deepEqual(result.providers.codex, {
    coverage: 'complete', observedDays: 3, activeDays: 3, processedTokens: 30,
    estimateKind: 'apiEquivalent', pricing: 'partial', estimateUSD: 1.25, pricedTokens: 13, unpricedTokens: 17,
  });
  assert.equal(result.providers.claude?.pricing, 'unpriced');
  assert.equal(result.providers.claude?.estimateUSD, null);
  assert.equal(result.providers.antigravity?.estimateUSD, null);
  assert.equal(result.providers.antigravity?.coverage, 'partial');
  assert.equal(result.coverage, 'partial');
  assert.equal(result.multiToolDays, 2);
  const free = buildAnnualReview({ ...period, codex: indexed([codex('2024-01-01', 10, 0)], 'UTC', 'partial') });
  assert.equal(free.providers.codex?.pricing, 'complete');
  assert.equal(free.providers.codex?.estimateUSD, 0);
  assert.equal(free.coverage, 'partial');
});

test('duplicate dates never multiply activity or spend, conflicting amounts are withheld', () => {
  const day = '2024-01-01';
  const equal = buildAnnualReview({ ...period, codex: indexed([codex(day), codex(day)]) });
  assert.equal(equal.activeDays, 1);
  assert.equal(equal.providers.codex?.processedTokens, 10);
  assert.equal(equal.providers.codex?.estimateUSD, 2);
  const conflict = buildAnnualReview({ ...period, codex: indexed([codex(day), codex(day, 4, 1)]) });
  assert.equal(conflict.providers.codex?.estimateUSD, null);
  assert.equal(conflict.providers.codex?.pricing, 'unpriced');
  assert.equal(conflict.activeDays, 1);
});

test('only reads payloads in the selected year and locates sorted history by day key', () => {
  let reads = 0;
  const older = Array.from({ length: 8000 }, (_, index) => {
    const day = new Date(Date.UTC(2000, 0, index + 1)).toISOString().slice(0, 10);
    const row = antigravity(day);
    Object.defineProperty(row, 'day', { get() { reads++; return day; } });
    Object.defineProperty(row, 'totals', { get() { throw Error('old payload'); } });
    return row;
  });
  const history = [...older, antigravity('2024-06-01'), antigravity('2025-12-29')];
  const result = buildAnnualReview({ ...period, antigravity: indexed(history) });
  assert.equal(result.activeDays, 1);
  assert.ok(reads < 40, 'date lookup must not walk history');
  assert.equal(history[8000].day, '2024-06-01');
});

test('inconsistent pricing evidence cannot label an entire day as priced', () => {
  const row = codex('2024-04-01', 5);
  row.apiEquivalent.totalTokens = 5;
  const result = buildAnnualReview({ ...period, codex: indexed([row]) });
  assert.equal(result.providers.codex?.pricing, 'unpriced');
  assert.equal(result.providers.codex?.estimateUSD, null);
  assert.equal(result.providers.codex?.unpricedTokens, 10);
});

test('equivalent calendar names match, invalid sources never fall back to the host calendar', () => {
  const result = buildAnnualReview({ ...period, timeZone: 'Asia/Kolkata',
    claude: indexed([claude('2024-04-01')], 'Asia/Calcutta'),
    codex: indexed([codex('2024-04-01')], 'Asia/Kolkata'),
    antigravity: indexed([antigravity('2024-04-02')], 'Bad/Zone') });
  assert.equal(result.activeDays, 1);
  assert.equal(result.multiToolDays, 1);
  assert.equal(result.providers.claude?.coverage, 'complete');
  assert.equal(result.providers.antigravity?.coverage, 'unverified');
});

test('malformed daily token buckets leave other observations usable and lower coverage', () => {
  const malformed = claude('2024-01-01');
  malformed.data.totalInputTokens = 0.5;
  const invalid = antigravity('2024-01-01');
  invalid.totals.processed = -1;
  const result = buildAnnualReview({ ...period,
    claude: indexed([claude('2024-02-01'), malformed]),
    antigravity: indexed([invalid]),
    codex: indexed([codex('2024-01-01')]) });
  assert.equal(result.coverage, 'partial');
  assert.equal(result.providers.claude?.coverage, 'partial');
  assert.equal(result.providers.claude?.processedTokens, 10);
  assert.equal(result.providers.antigravity?.processedTokens, null);
  assert.equal(result.providers.codex?.coverage, 'complete');
  assert.equal(result.activeDays, 2);
  assert.equal(result.multiToolDays, null);
});

test('an unsafe annual token sum does not take down another provider', () => {
  const huge = codex('2024-06-01');
  huge.total.processed = Number.MAX_SAFE_INTEGER;
  const review = buildAnnualReview({ ...period, claude: indexed([claude('2024-03-01')]),
    codex: indexed([huge, codex('2024-04-02')]) });
  assert.equal(review.providers.codex?.coverage, 'partial');
  assert.equal(review.providers.codex?.processedTokens, null);
  assert.equal(review.providers.claude?.processedTokens, 10);
  assert.equal(review.coverage, 'partial');
});
