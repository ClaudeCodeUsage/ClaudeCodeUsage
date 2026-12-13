import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { calculateVersionRange } from '../releaseRecap/range';
import { projectActivity, type ActivityHistory } from '../releaseRecap/story';
import { makePreview, isPublicName } from '../releaseRecap/share';
import { releaseCopy } from '../releaseRecap/copy';
import { SUPPORTED_LANGUAGES } from '../i18n';

function span(a = '2024-02-28T23:50Z', b = '2024-03-02T10:00Z') {
  return calculateVersionRange(
    { kind: 'annotated', timeMs: Date.parse(a) }, { kind: 'lightweight', timeMs: Date.parse(b) },
    { startOnly: 0, endOnlyMs: [0, 0, 1] }, 'UTC');
}
const claude = { provider: 'claude' } as const;
const codex = { provider: 'codex' } as const;
const history: ActivityHistory = {
  timeZone: 'UTC', asOfDay: '2024-03-03',
  select: () => ({
    sources: [{ coverage: 'partial' }],
    days: [
      { day: '2024-02-28', providers: [claude] },
      { day: '2024-02-29', providers: [claude, codex] },
      { day: '2024-02-29', providers: [codex] },
      { day: '2024-03-01', providers: [{ provider: 'antigravity' }, claude] },
      { day: '2024-03-02', providers: [codex] },
      { day: '2024-03-03', providers: [codex] },
    ],
    get sessions(): never { throw Error('private'); },
  }),
};

test('only complete days count, duplicate evidence is idempotent, inferred activity stays marked', () => {
  assert.deepEqual(projectActivity(span(), history), {
    status: 'observed', activeDays: 2, boundaryDays: 2, partial: true,
    tools: [{ provider: 'claude', days: 2 }, { provider: 'codex', days: 1 }, { provider: 'antigravity', days: 1 }],
  });
  const narrow = projectActivity(span('2024-02-29T00:00Z', '2024-02-29T12:00Z'), history);
  assert.equal(narrow.activeDays, null);
  assert.equal(narrow.status, 'noWholeDay');
  assert.equal(narrow.boundaryDays, 1);
  assert.deepEqual(narrow.tools, []);
});

test('midnight is inclusive at the start, exclusive at the end, across short and long civil days', () => {
  for (const [zone, day, a, b] of [
    ['UTC', '2026-02-04', '2026-02-04T00:00Z', '2026-02-05T00:00Z'],
    ['Asia/Shanghai', '2026-02-04', '2026-02-03T16:00Z', '2026-02-04T16:00Z'],
    ['America/New_York', '2026-03-08', '2026-03-08T05:00Z', '2026-03-09T04:00Z'],
    ['America/New_York', '2026-11-01', '2026-11-01T04:00Z', '2026-11-02T05:00Z'],
    ['America/Sao_Paulo', '2018-11-04', '2018-11-04T03:00Z', '2018-11-05T02:00Z'],
  ]) {
    const marker = (timeMs: number) => ({ kind: 'annotated' as const, timeMs });
    const range = (start = Date.parse(a), end = Date.parse(b)) =>
      calculateVersionRange(marker(start), marker(end), { startOnly: 0, endOnlyMs: [start] }, zone);
    const evidence: ActivityHistory = {
      timeZone: zone, asOfDay: day,
      select: bounds => {
        assert.deepEqual(bounds, { startDayKey: day, endDayKey: day });
        return { sources: [{ coverage: 'indexed' }], days: [{ day, providers: [claude] }] };
      },
    };
    const activity = projectActivity(range(), evidence);
    assert.equal(activity.activeDays, 1, zone);
    assert.equal(activity.partial, false);
    assert.equal(activity.boundaryDays, 0);
    for (const shortened of [range(Date.parse(a) + 1), range(undefined, Date.parse(b) - 1)]) {
      const short = projectActivity(shortened, evidence);
      assert.equal(short.status, 'noWholeDay', zone);
      assert.equal(short.boundaryDays, 1);
      assert.equal(short.activeDays, null);
    }
  }
});

test('a partial day with records, a window with no whole days and no observed data remain distinct', () => {
  const mixed = span('2024-02-27T00:00Z', '2024-02-28T17:00Z');
  const adjacent = span('2024-02-28T23:00Z', '2024-02-29T23:00Z');
  const noDays = { ...history, select: () => ({ sources: [], days: [] }) };
  for (const [range, input, status] of [
    [mixed, history, 'boundaryOnly'], [mixed, noDays, 'absent'],
    [adjacent, history, 'noWholeDay'], [adjacent, noDays, 'noWholeDay'],
  ] as const) {
    const activity = projectActivity(range, input);
    assert.equal(activity.status, status);
    assert.equal(activity.activeDays, null);
    const c = releaseCopy('en');
    const preview = makePreview(range, activity, c)!;
    for (const text of [preview.markdown, preview.svg]) {
      assert.ok(text.includes(status === 'absent' ? c.noActivity : c[status]));
      assert.doesNotMatch(text, /Claude Code|Codex|0 d/);
    }
  }
  const exact = projectActivity(span('2024-02-29T00:00Z', '2024-03-01T00:00Z'), history);
  assert.equal(exact.activeDays, 1);
  assert.equal(exact.boundaryDays, 0);
  assert.deepEqual(exact.tools.map(t => t.provider), ['claude', 'codex']);
});

test('a full first date and partial final date do not contradict each other in credits or exports', () => {
  const range = span('2024-02-29T00:00Z', '2024-03-01T12:00Z');
  const activity = projectActivity(range, history);
  assert.equal(activity.activeDays, 1);
  assert.equal(activity.boundaryDays, 1);
  for (const lang of ['zh-CN', 'zh-TW']) {
    const c = releaseCopy(lang);
    const preview = makePreview(range, activity, c)!;
    for (const text of [preview.svg, preview.markdown]) {
      assert.ok(text.includes(c.boundary));
      assert.doesNotMatch(text, /起訖日|边界日/);
    }
  }
});

test('reject a mismatched zone without touching private payloads, omit missing dates and invalid ranges', () => {
  const mismatch = { ...history, timeZone: 'Asia/Tokyo', select(): never { throw Error('private'); } };
  assert.equal(projectActivity(span(), mismatch).status, 'zoneMismatch');
  assert.equal(projectActivity(span()).activeDays, null);
  assert.equal(projectActivity(span('invalid'), history).status, 'missingTime');
  const invalid = { ...history, select: () => ({ sources: [], days: [{ day: '2024-02-30', providers: [claude] }] }) };
  assert.equal(projectActivity(span(), invalid).activeDays, null);
  assert.equal(projectActivity(span(), { ...history, asOfDay: '2024-02-29' }).partial, true);
});

test('a shareable story is whitelisted and immutable in all locales, and never reads raw metadata', () => {
  const range = { ...span(), private: 'unsafe-private', get path(): never { throw Error('private'); } };
  for (const lang of SUPPORTED_LANGUAGES) {
    const copy = releaseCopy(lang);
    const preview = makePreview(range, projectActivity(range, history), copy);
    assert.ok(preview && Object.isFrozen(preview));
    for (const text of [preview.svg, preview.markdown]) {
      assert.doesNotMatch(text, /unsafe-private|2024-|UTC|<script|href=|foreignObject|undefined|NaN/);
      for (const value of [copy.inferred, copy.partial, copy.scope, 'Claude Code', 'Codex', 'Antigravity']) {
        assert.ok(text.includes(value), lang + ' ' + value);
      }
    }
    assert.match(preview.svg, /^<svg /);
    assert.ok(preview.markdown.includes('Claude Code (' + copy.inferred + ')'));
    assert.match(preview.markdown, /^## /);
  }
  assert.equal(makePreview({ ...span(), direction: 'diverged' }, projectActivity(range), releaseCopy('en')), null);
});

test('independent disclosure, malicious labels and unknown sources cannot turn into links or identifiers', () => {
  const range = span();
  const copy = releaseCopy('zh-CN');
  const activity = projectActivity(range);
  const publicNames = { project: '示例', start: 'v1.0', end: 'v1.1', credits: 'Ada Li', prompt: 'hidden' };
  for (const name of ['../../repo', '~/.env', 'D:\\Data', 'x@example.com', 'example.com', 'https://example.org',
    'a'.repeat(40), 'a0b1c2d3', 'x\n# hi', 'x\u202Etxt', '<svg>', '[secret]', 'x'.repeat(100)]) {
    assert.equal(isPublicName(name), false, name);
    assert.equal(makePreview(range, activity, copy, { project: name }), null);
  }
  const result = makePreview(range, activity, copy, publicNames)!;
  for (const value of [result.markdown, result.svg]) {
    assert.match(value, /示例/);
    assert.match(value, /v1\.0 → v1\.1/);
    assert.match(value, /Ada Li/);
    assert.doesNotMatch(value, /hidden|Claude Code|Codex|Antigravity|0 天/);
  }
  const one = makePreview(range, activity, copy, { credits: publicNames.credits })!;
  assert.doesNotMatch(one.markdown, /示例|v1|hidden/);
  assert.match(one.markdown, /Ada Li/);
});
