import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAnnualReview } from '../annualReview/aggregate';
import { AnnualSession } from '../annualReview/session';
import { annualInput, annualYears, type AnnualSources } from '../annualReview/sources';
import { createEmptyAntigravityIndex } from '../providers/antigravity/antigravityIndex';
import { buildAntigravityUsageView } from '../providers/antigravity/antigravityUsage';
import { buildCodexUsageView } from '../providers/codex/codexUsage';
import { antigravity, claude, codex } from './annualReviewFixtures';
import { snapshotFixture } from './codexFixtures';

const now = Date.parse('2026-07-20T12:00:00Z');

function host(overrides: Partial<AnnualSources> = {}): AnnualSources {
  return {
    now, timeZone: 'UTC', availability: { claude: true, codex: true, antigravity: true },
    claudeDays: [claude('2024-02-29')], claudeTimeZone: 'UTC', claudeComplete: true,
    codex: null, antigravity: null, codexLoading: false, antigravityLoading: false,
    ...overrides,
  };
}

function codexSnapshot(zone = 'UTC') {
  const snapshot = snapshotFixture();
  snapshot.currentManifestVerified = true;
  snapshot.coverage.complete = true;
  snapshot.coverage.period.allTime.complete = true;
  snapshot.coverage.period.timeZone = zone;
  for (const file of snapshot.files) file.period!.timeZone = zone;
  return snapshot;
}

function antigravityView(timeZone = 'UTC') {
  const index = createEmptyAntigravityIndex('annual-fixture');
  const tokens = { inputTotal: 8, outputTotal: 1, cachedInput: 5 };
  const bucket = { tokens, turns: 1, checkpoints: 0, models: { 'gemini-2.5-pro': tokens } };
  index.files.synthetic = {
    fileKey: 'synthetic', sessionKey: 'synthetic', shortId: 'synthetic', role: 'root',
    size: 1, mtimeMs: 1, ino: 1, byteOffset: 1, maxStepIndex: 3, seenStepCount: 3,
    hadTruncation: false, firstTimestamp: 0, lastTimestamp: 0,
    turns: 3, checkpoints: 0, subagentCalls: 0,
    total: { inputTotal: 24, outputTotal: 3, cachedInput: 15 }, models: {}, efforts: {}, qualityFlags: {},
    // UTC+5:30 has one unambiguous hour, an hour straddling Jan 1 and a coarse UTC day.
    utcHours: { '2024-02-29T00': bucket, '2024-12-31T18': bucket },
    utcDays: { '2024-04-04': bucket },
  };
  return buildAntigravityUsageView({ provider: 'antigravity', index, limits: [], limit: null }, { timeZone, now });
}

test('lists sparse years by civil date only and reads all-time daily rows without truncating or scanning bodies', () => {
  const c = buildCodexUsageView(codexSnapshot(), now);
  const a = antigravityView();
  c.allTimeDaily = [codex('2026-07-20'), codex('2024-02-29'), codex('2020-01-01')];
  c.daily = c.allTimeDaily.slice(0, 1);
  a.dailyForHeatmap = [antigravity('2023-12-31'), antigravity('2024-02-29'), antigravity('2027-01-01')];
  for (const provider of [a, c]) {
    Object.defineProperty(provider, 'readUsageRange', { get() { throw Error('unnecessary range read'); } });
  }
  const old = claude('2018-04-01');
  Object.defineProperty(old, 'data', { get() { throw Error('outside selected year'); } });
  const source = host({ claudeDays: [claude('2024-02-29'), old], codex: c, antigravity: a });
  assert.deepEqual(annualYears(source), [2026, 2024, 2023, 2020, 2018]);
  const input = annualInput(source, 2024);
  assert.equal(input.claude!.days, source.claudeDays);
  assert.equal(input.codex!.days, c.allTimeDaily);
  assert.equal(input.antigravity!.days, a.dailyForHeatmap);
  const review = buildAnnualReview(input);
  assert.equal(review.activeDays, 1);
  assert.equal(review.multiToolDays, 1);
  assert.equal(review.coverage, 'complete');
  assert.equal(buildAnnualReview(annualInput(source, 2020)).providers.codex?.processedTokens, 10);
});

test('the selected calendar sets the current year and rejects invalid or future periods before reading providers', () => {
  const source = host({ now: Date.parse('2025-12-31T16:00:01Z'), timeZone: 'Asia/Shanghai',
    claudeTimeZone: 'Asia/Shanghai', claudeDays: [claude('2026-01-02'), claude('2026-01-01')] });
  assert.deepEqual(annualYears(source), [2026]);
  assert.equal(buildAnnualReview(annualInput(source, 2026)).activeDays, 1);
  for (const invalid of [999, 2024.5, 2027, NaN]) assert.throws(() => annualInput(source, invalid), RangeError);
  for (const invalid of [{ now: NaN }, { timeZone: 'not/a/zone' }, { timeZone: '' }]) {
    assert.throws(() => annualYears(host(invalid)), RangeError);
    assert.throws(() => annualInput(host(invalid), 2024), RangeError);
  }
});

test('absent providers are omitted, enabled but unavailable providers do not become zero or complete', () => {
  const c = buildCodexUsageView(codexSnapshot(), now);
  c.currentManifestVerified = false;
  c.allTimeDaily = [codex('2022-01-01')];
  const source = host({ codex: c });
  assert.deepEqual(annualYears(source), [2026, 2024]);
  const review = buildAnnualReview(annualInput(source, 2024));
  assert.equal(review.activeDays, 1);
  assert.equal(review.coverage, 'partial');
  assert.equal(review.providers.codex?.coverage, 'unverified');
  assert.equal(review.providers.antigravity?.coverage, 'unverified');
  assert.equal(review.providers.antigravity?.processedTokens, null);
  const single = host({ availability: { claude: true, codex: false, antigravity: false },
    codex: c, antigravity: antigravityView() });
  const result = buildAnnualReview(annualInput(single, 2024));
  assert.deepEqual(Object.keys(result.providers), ['claude']);
  assert.equal(result.coverage, 'complete');
});

test('stale or unspecified source zones do not contribute years, values or trigger range reads', () => {
  const c = buildCodexUsageView(codexSnapshot(), now);
  const a = antigravityView();
  for (const provider of [a, c]) {
    Object.defineProperty(provider, 'readUsageRange', { get() { throw Error('stale reader'); } });
  }
  const source = host({ timeZone: 'America/New_York', claudeTimeZone: undefined, codex: c, antigravity: a });
  assert.deepEqual(annualYears(source), [2026]);
  const review = buildAnnualReview(annualInput(source, 2024));
  assert.equal(review.coverage, 'unavailable');
  assert.equal(review.activeDays, null);
  assert.deepEqual(Object.values(review.providers).map(row => row.coverage), Array(3).fill('unverified'));
});

test('legacy UTC Codex display rows never masquerade as local observations, even with stale period metadata', () => {
  const timeZone = 'Asia/Shanghai';
  const snapshot = codexSnapshot(timeZone);
  delete snapshot.files[2].period;
  const c = buildCodexUsageView(snapshot, now);
  assert.ok(c.allTimeDaily.some(row => row.day === '2026-07-10'));
  const source = host({ timeZone, codex: c });
  const result = buildAnnualReview(annualInput(source, 2026));
  assert.equal(result.providers.codex?.coverage, 'partial');
  assert.equal(result.providers.codex?.activeDays, 2);
  assert.equal(result.providers.codex?.processedTokens, 1320);
  delete c.readUsageRange;
  assert.equal(buildAnnualReview(annualInput(source, 2026)).providers.codex?.coverage, 'unverified');
});

test('uses exactly one selected-year Antigravity overview range, omitting ambiguous dates and retaining valid days', () => {
  const timeZone = 'Asia/Kolkata';
  const a = antigravityView(timeZone);
  assert.equal(a.dailyForHeatmap.length, 3);
  const reader = a.readUsageRange!;
  let calls = 0;
  const source = host({ timeZone, antigravity: { ...a, readUsageRange(acceptsDay, singleDay, section) {
    calls++;
    assert.equal(section, 'overview');
    assert.equal(singleDay, null);
    assert.deepEqual(['2023-12-31', '2024-01-01', '2024-12-31', '2025-01-01'].map(acceptsDay),
      [false, true, true, false]);
    return reader(acceptsDay, singleDay, section);
  } } });
  assert.deepEqual(annualYears(source), [2026, 2024]);
  assert.equal(calls, 0);
  const review = buildAnnualReview(annualInput(source, 2024));
  assert.equal(calls, 1);
  assert.equal(review.providers.antigravity?.activeDays, 1);
  assert.equal(review.providers.antigravity?.processedTokens, 9);
  assert.equal(review.providers.antigravity?.coverage, 'partial');
  for (const readUsageRange of [undefined, () => { throw Error('no range'); }]) {
    const unavailable = host({ timeZone, antigravity: { ...a, readUsageRange } });
    assert.equal(buildAnnualReview(annualInput(unavailable, 2024)).providers.antigravity?.coverage, 'unverified');
  }
});

test('incomplete indexes and stale snapshots report the observed lower bound without claiming full coverage', () => {
  const c = buildCodexUsageView(codexSnapshot(), now);
  const a = antigravityView();
  c.allTimeDaily = [codex('2024-03-01')];
  c.periodCoverage.asOfDay = '2026-07-19';
  a.coverage.complete = false;
  const review = buildAnnualReview(annualInput(host({ claudeComplete: false, codex: c, antigravity: a }), 2024));
  assert.equal(review.activeDays, 4);
  assert.deepEqual(Object.values(review.providers).map(row => row.coverage), Array(3).fill('partial'));
});

test('skips costly non-UTC projections outside the available days, including years in a gap', () => {
  const timeZone = 'Asia/Shanghai';
  const snapshot = codexSnapshot(timeZone);
  snapshot.coverage.complete = false;
  const c = buildCodexUsageView(snapshot, now);
  const a = antigravityView(timeZone);
  c.allTimeDaily = [codex('2026-01-01'), codex('2022-01-01')];
  a.dailyForHeatmap = [antigravity('2022-01-01'), antigravity('2026-01-01')];
  let reads = 0;
  const expensive = () => { reads++; throw Error('unnecessary projection'); };
  const source = host({ timeZone, claudeTimeZone: timeZone, codex: { ...c, readUsageRange: expensive },
    antigravity: { ...a, readUsageRange: expensive } });
  const review = buildAnnualReview(annualInput(source, 2024));
  assert.equal(reads, 0);
  assert.equal(review.activeDays, 1);
  assert.equal(review.coverage, 'partial');
  assert.equal(review.providers.codex?.processedTokens, null);
  assert.equal(review.providers.antigravity?.processedTokens, null);
});

test('checks the current civil cutoff in the reader and keeps a verified subtotal during refresh', () => {
  const timeZone = 'Asia/Shanghai';
  const a = antigravityView(timeZone);
  const candidate = antigravity('2026-07-20');
  let calls = 0;
  const source = host({ timeZone, antigravityLoading: true, antigravity: {
    ...a, dailyForHeatmap: [candidate], readUsageRange(day, single, section) {
      calls++;
      assert.equal(day('2026-01-01'), true);
      assert.equal(day('2026-07-20'), true);
      assert.equal(day('2026-07-21'), false);
      return { ...a.readUsageRange!(day, single, section), daily: [candidate] };
    },
  } });
  const review = buildAnnualReview(annualInput(source, 2026));
  assert.equal(calls, 1);
  assert.equal(review.providers.antigravity?.activeDays, 1);
  assert.equal(review.providers.antigravity?.coverage, 'partial');
});

test('coverage or calendar changes retire a view even when indexed day arrays are reused', () => {
  const c = buildCodexUsageView(codexSnapshot(), now);
  const a = antigravityView();
  const sources = host({ codex: c, antigravity: a });
  const context = { documentId: 'synthetic', revision: 1, sources };
  const session = new AnnualSession();
  session.present(context);
  assert.equal(session.current(context), true);
  for (const next of [
    { codex: { ...c, coverage: { ...c.coverage, complete: false } } },
    { codex: { ...c, periodCoverage: { ...c.periodCoverage, timeZone: 'Asia/Tokyo' } } },
    { antigravity: { ...a, coverage: { ...a.coverage, complete: false } } },
    { antigravity: { ...a, snapshotDay: '2026-07-19' } },
  ]) {
    assert.equal(session.current({ ...context, sources: { ...sources, ...next } }), false);
  }
});
