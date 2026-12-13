import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAnnualReview } from '../annualReview/aggregate';
import { anonymousAnnualPreview, selectAnnualChapters } from '../annualReview/chapters';
import { antigravity, claude, codex, indexed, period } from './annualReviewFixtures';

const sonnet = 'claude-sonnet-4';
const opus = 'claude-opus-4';

test('selects five chapters by observed habits, preserving tied months and the current cutoff', () => {
  const review = buildAnnualReview({
    ...period, now: Date.parse('2024-10-01T00:01Z'),
    claude: indexed([claude('2024-10-02', sonnet), claude('2024-10-01', opus),
      claude('2024-06-30', opus, 1_000_000), claude('2024-03-02', sonnet), claude('2024-03-01', sonnet)]),
    codex: indexed([codex('2024-06-30'), codex('2024-06-01')]),
  });
  const chapters = selectAnnualChapters(review);
  assert.deepEqual(chapters.map(c => c.kind), ['opening', 'rhythm', 'modelChange', 'sameDay', 'preview']);
  assert.deepEqual(chapters[0], { kind: 'opening', year: 2024, throughDay: '2024-10-01',
    yearToDate: true, activeDays: 5, coverage: 'complete' });
  assert.deepEqual(chapters[1], { kind: 'rhythm', months: [3, 6], activeDays: 2 });
  assert.deepEqual(chapters[2], { kind: 'modelChange', changes: [{
    provider: 'claude', firstHalf: { family: 'sonnet', activeDays: 2 }, secondHalf: { family: 'opus', activeDays: 1 },
  }] });
  assert.deepEqual(chapters[3], { kind: 'sameDay', days: 1 });
  assert.deepEqual(chapters[4], { kind: 'preview', card: anonymousAnnualPreview(review) });
  assert.doesNotMatch(JSON.stringify(chapters), /parallel|concurrent|duration|token|usd/i);
});

test('model families count once per day, Antigravity effort alone is not a change', () => {
  const march = antigravity('2024-03-01', 'gemini-4-neon-high');
  march.models['gemini-4-neon-low'] = { inputTotal: 1, outputTotal: 0 };
  march.totals.input++;
  march.totals.processed++;
  const same = buildAnnualReview({ ...period,
    antigravity: indexed([march, antigravity('2024-07-01', 'gemini-4-neon-tiered-max')]) });
  assert.deepEqual(same.modelChanges, []);
  const changed = buildAnnualReview({ ...period,
    antigravity: indexed([march, antigravity('2024-07-01', 'gemini-3.6-flash')]) });
  assert.deepEqual(changed.modelChanges, [{ provider: 'antigravity',
    firstHalf: { family: 'gemini-neon', activeDays: 1 }, secondHalf: { family: 'gemini-flash', activeDays: 1 } }]);
});

test('no model change for ties, unclassified labels, ambiguous duplicate days, attribution gaps or partial sources', () => {
  const early = claude('2024-06-01', sonnet);
  const late = claude('2024-07-01', opus);
  const gap = claude('2024-06-01', sonnet);
  gap.data.modelBreakdown[sonnet].inputTokens = 0;
  const wrongBucket = claude('2024-06-01', sonnet);
  wrongBucket.data.modelBreakdown[sonnet].inputTokens--;
  wrongBucket.data.modelBreakdown[sonnet].outputTokens++;
  for (const source of [
    indexed([late, early, claude('2024-04-01', opus)]),
    indexed([late, early, claude('2024-02-01', 'unknown')]),
    indexed([late, early, claude('2024-06-01', opus)]),
    indexed([late, gap]), indexed([late, wrongBucket]), indexed([late, early], 'UTC', 'partial'),
    indexed([early]),
  ]) {
    const review = buildAnnualReview({ ...period, claude: source });
    assert.deepEqual(review.modelChanges, []);
    assert.ok(!selectAnnualChapters(review).some(c => c.kind === 'modelChange'));
  }
});

test('single-provider and sparse years shorten the sequence, no activity offers no card', () => {
  const single = buildAnnualReview({ ...period, codex: indexed([codex('2024-01-01')]) });
  assert.deepEqual(selectAnnualChapters(single).map(c => c.kind), ['opening', 'preview']);
  const separate = buildAnnualReview({ ...period,
    codex: indexed([codex('2024-01-01')]), claude: indexed([claude('2024-03-31')]) });
  assert.equal(separate.multiToolDays, 0);
  assert.deepEqual(selectAnnualChapters(separate).map(c => c.kind), ['opening', 'rhythm', 'preview']);
  for (const empty of [buildAnnualReview(period),
    buildAnnualReview({ ...period, claude: indexed([claude('2024-01-01', sonnet, 0)]) })]) {
    assert.deepEqual(selectAnnualChapters(empty), []);
    assert.equal(anonymousAnnualPreview(empty), null);
  }
});

test('anonymous preview rebuilds only coarse fields and never reads personal input or exact dates', () => {
  const privateData = {
    user: 'private-user', project: 'private-project', repo: 'private-repo', sessionId: 'private-session',
    prompt: 'private-prompt', path: '/private/home', timestamp: '2024-02-29T00:15:01Z',
  };
  const row = claude('2024-02-29', 'private-model-id');
  for (const key of Object.keys(privateData)) {
    Object.defineProperty(row.data, key, { enumerable: true, get() { throw Error('private access'); } });
  }
  const report = buildAnnualReview({ ...period, claude: indexed([row]),
    codex: indexed([codex(row.date)], 'UTC', 'partial') });
  const local = { ...report, ...privateData };
  for (const key of ['throughDay', 'timeZone', 'modelChanges']) {
    Object.defineProperty(local, key, { enumerable: true, get() { throw Error('private access'); } });
  }
  const preview = anonymousAnnualPreview(local);
  assert.deepEqual(preview, { year: 2024, yearToDate: false, coverage: 'partial',
    activeDays: 1, activeMonths: 1, tools: 2, multiToolDays: 1 });
  assert.doesNotMatch(JSON.stringify([report, preview]), /private-/);
  assert.doesNotMatch(JSON.stringify(preview), /2024-|UTC|claude|codex|model|estimate|token/i);
});
