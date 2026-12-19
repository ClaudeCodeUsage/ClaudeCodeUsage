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

test('Codex counts unique threads via allTime for single-year and readUsageRange for multi-year without inventing shifts', () => {
  // Single-year multi-day thread: 1 unique thread active across 2 days must count as 1, not 2.
  const singleSnap = codexSnapshot('UTC');
  const file = singleSnap.files[0];
  file.session.role = 'root';
  file.period = {
    timeZone: 'UTC',
    indexedThrough: now,
    days: {
      '2026-05-01': {
        total: { inputTotal: 100, outputTotal: 20, cachedInput: 50, reasoningOutput: 5 },
        byModel: { 'gpt-6-astra': { inputTotal: 100, outputTotal: 20, cachedInput: 50, reasoningOutput: 5 } },
        byEffort: { high: { inputTotal: 100, outputTotal: 20, cachedInput: 50, reasoningOutput: 5 } },
        structural: { patchCalls: 1, toolCalls: 4, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 2 },
      },
      '2026-05-02': {
        total: { inputTotal: 200, outputTotal: 30, cachedInput: 100, reasoningOutput: 10 },
        byModel: { 'gpt-6-astra': { inputTotal: 200, outputTotal: 30, cachedInput: 100, reasoningOutput: 10 } },
        byEffort: { high: { inputTotal: 200, outputTotal: 30, cachedInput: 100, reasoningOutput: 10 } },
        structural: { patchCalls: 1, toolCalls: 6, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 3 },
      },
    },
  };
  file.total = { inputTotal: 300, outputTotal: 50, cachedInput: 150, reasoningOutput: 15 };
  file.byModel = { 'gpt-6-astra': { ...file.total } };
  file.byEffort = { high: { ...file.total } };
  file.structural = { patchCalls: 2, toolCalls: 10, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 5 };
  singleSnap.files = [file];
  const singleView = buildCodexUsageView(singleSnap, now);
  let singleRangeCalls = 0;
  const origSingleRead = singleView.readUsageRange!;
  Object.defineProperty(singleView, 'readUsageRange', {
    value: (...args: Parameters<typeof origSingleRead>) => { singleRangeCalls++; return origSingleRead(...args); },
    configurable: true,
  });
  const singleInput = annualInput(host({ availability: { claude: false, codex: true, antigravity: false }, codex: singleView }), 2026);
  assert.equal(singleRangeCalls, 0, 'single-year Codex must reuse allTime without calling readUsageRange');
  assert.equal(singleInput.codexSupplement?.threads, 1);
  assert.equal(singleInput.codexSupplement?.childThreads, 0);
  assert.equal(singleInput.codexSupplement?.h1Family, undefined);
  assert.equal(singleInput.codexSupplement?.h2Family, undefined);

  // Multi-year Codex: spans 2025 and 2026; selecting 2026 uses readUsageRange once for unique threads & models/efforts.
  const multiSnap = codexSnapshot('UTC');
  const f2026Root = { ...multiSnap.files[0], session: { ...multiSnap.files[0].session, sessionKey: 's-2026-root', role: 'root' as const } };
  f2026Root.period = {
    timeZone: 'UTC',
    indexedThrough: now,
    days: {
      '2026-02-01': {
        total: { inputTotal: 50, outputTotal: 10, cachedInput: 20, reasoningOutput: 2 },
        byModel: { 'gpt-6-astra': { inputTotal: 50, outputTotal: 10, cachedInput: 20, reasoningOutput: 2 } },
        byEffort: { xhigh: { inputTotal: 50, outputTotal: 10, cachedInput: 20, reasoningOutput: 2 } },
        structural: { patchCalls: 0, toolCalls: 3, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 1 },
      },
      '2026-02-02': {
        total: { inputTotal: 50, outputTotal: 10, cachedInput: 20, reasoningOutput: 2 },
        byModel: { 'gpt-6-astra': { inputTotal: 50, outputTotal: 10, cachedInput: 20, reasoningOutput: 2 } },
        byEffort: { xhigh: { inputTotal: 50, outputTotal: 10, cachedInput: 20, reasoningOutput: 2 } },
        structural: { patchCalls: 0, toolCalls: 2, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 1 },
      },
    },
  };
  f2026Root.total = { inputTotal: 100, outputTotal: 20, cachedInput: 40, reasoningOutput: 4 };
  f2026Root.byModel = { 'gpt-6-astra': { ...f2026Root.total } };
  f2026Root.byEffort = { xhigh: { ...f2026Root.total } };
  f2026Root.structural = { patchCalls: 0, toolCalls: 5, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 2 };

  const f2026Child = { ...multiSnap.files[1], session: { ...multiSnap.files[1].session, sessionKey: 's-2026-child', role: 'subagent' as const } };
  f2026Child.period = {
    timeZone: 'UTC',
    indexedThrough: now,
    days: {
      '2026-02-02': {
        total: { inputTotal: 40, outputTotal: 10, cachedInput: 10, reasoningOutput: 1 },
        byModel: { 'gpt-5.6-sol': { inputTotal: 40, outputTotal: 10, cachedInput: 10, reasoningOutput: 1 } },
        byEffort: { medium: { inputTotal: 40, outputTotal: 10, cachedInput: 10, reasoningOutput: 1 } },
        structural: { patchCalls: 0, toolCalls: 1, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 1 },
      },
    },
  };
  f2026Child.total = { inputTotal: 40, outputTotal: 10, cachedInput: 10, reasoningOutput: 1 };
  f2026Child.byModel = { 'gpt-5.6-sol': { ...f2026Child.total } };
  f2026Child.byEffort = { medium: { ...f2026Child.total } };
  f2026Child.structural = { patchCalls: 0, toolCalls: 1, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 1 };

  const f2025 = { ...multiSnap.files[2], session: { ...multiSnap.files[2].session, sessionKey: 's-2025-root', role: 'root' as const } };
  f2025.period = {
    timeZone: 'UTC',
    indexedThrough: now,
    days: {
      '2025-11-10': {
        total: { inputTotal: 900, outputTotal: 100, cachedInput: 0, reasoningOutput: 0 },
        byModel: { 'gpt-5': { inputTotal: 900, outputTotal: 100, cachedInput: 0, reasoningOutput: 0 } },
        byEffort: { low: { inputTotal: 900, outputTotal: 100, cachedInput: 0, reasoningOutput: 0 } },
        structural: { patchCalls: 0, toolCalls: 99, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 50 },
      },
    },
  };
  f2025.total = { inputTotal: 900, outputTotal: 100, cachedInput: 0, reasoningOutput: 0 };
  f2025.byModel = { 'gpt-5': { ...f2025.total } };
  f2025.byEffort = { low: { ...f2025.total } };
  f2025.structural = { patchCalls: 0, toolCalls: 99, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 50 };

  multiSnap.files = [f2026Root, f2026Child, f2025];
  const multiView = buildCodexUsageView(multiSnap, now);
  let multiRangeCalls = 0;
  const origMultiRead = multiView.readUsageRange!;
  Object.defineProperty(multiView, 'readUsageRange', {
    value: (...args: Parameters<typeof origMultiRead>) => { multiRangeCalls++; return origMultiRead(...args); },
    configurable: true,
  });
  const multiInput = annualInput(host({ availability: { claude: false, codex: true, antigravity: false }, codex: multiView }), 2026);
  assert.equal(multiRangeCalls, 1, 'multi-year Codex should read range once for selected year');
  assert.equal(multiInput.codexSupplement?.threads, 2, '2 unique threads (root across 2 days + 1 child), not 3 daily thread-days');
  assert.equal(multiInput.codexSupplement?.childThreads, 1);
  assert.deepEqual(
    multiInput.codexSupplement?.models?.map(m => m.key).sort(),
    ['gpt-5.6-sol', 'gpt-6-astra'],
  );
  assert.deepEqual(
    multiInput.codexSupplement?.efforts?.map(e => e.key).sort(),
    ['medium', 'xhigh'],
  );
  assert.equal(multiInput.codexSupplement?.toolCalls, 6);
  assert.equal(multiInput.codexSupplement?.taskCompletes, 3);
  assert.equal(multiInput.codexSupplement?.h1Family, undefined);
  assert.equal(multiInput.codexSupplement?.h2Family, undefined);
});
