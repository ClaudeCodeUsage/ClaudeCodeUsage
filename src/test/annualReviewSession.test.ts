import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { I18n } from '../i18n';
import { AnnualSession, type AnnualContext } from '../annualReview/session';
import * as profile from '../annualReview/profile';
import { claude, codex } from './annualReviewFixtures';

function fixture() {
  I18n.setLanguage('en');
  const days = [claude('2026-06-02'), claude('2024-02-29')];
  const ctx: AnnualContext = {
    documentId: 'synthetic', revision: 1,
    sources: {
      now: Date.parse('2026-06-06T12:00Z'), timeZone: 'UTC', availability: { claude: true, codex: false },
      claudeDays: days, claudeTimeZone: 'UTC', claudeComplete: true,
      codex: null, codexLoading: false, antigravity: null, antigravityLoading: false,
    },
  };
  const session = new AnnualSession();
  const first = session.present(ctx);
  assert.equal(session.select({ ...first, year: 2024 }), true);
  const chosen = session.present(ctx);
  assert.equal(chosen.year, 2024);
  return { ctx, days, session, chosen };
}

test('2024 → temporary gap → restored 2024 keeps intent without silently authorizing 2026', async () => {
  const { ctx, days, session, chosen } = fixture();
  const approved = session.accept(chosen)!;
  ctx.sources.claudeDays = days.slice(0, 1);
  ctx.sources.claudeComplete = false;
  const gap = session.present(ctx);
  ctx.sources.claudeDays = days;
  ctx.sources.claudeComplete = true;
  const restored = session.present(ctx);
  assert.deepEqual([chosen.year, gap.year, restored.year], [2024, 2024, 2024]);
  assert.match(gap.html, /value="2024" selected/);
  assert.ok(gap.html.includes(I18n.annualReview.rebuilding));
  assert.match(gap.html, /data-annual="retry"/);
  assert.doesNotMatch(gap.html, /<svg|data-annual="save"/);
  assert.equal(session.accept(gap), undefined);
  const fresh = session.accept(restored)!;
  assert.notEqual(approved.previewId, fresh.previewId);
  assert.equal(await session.output.save(approved, () => true, {
    choose: async () => assert.fail(), read: async () => assert.fail(), write: async () => assert.fail(),
  }), 'stale');
});

test('an empty complete index, verified removal and pending rebuild are different states', () => {
  const { ctx, session, chosen } = fixture();
  const current = new AnnualSession();
  ctx.sources.claudeDays = [];
  assert.ok(current.present(ctx).html.includes(I18n.annualReview.empty));
  const removed = session.present(ctx);
  assert.equal(removed.year, chosen.year);
  assert.ok(removed.html.includes(I18n.annualReview.removed));
  assert.equal(session.accept(removed), undefined);
  assert.ok(session.select({ ...removed, year: 2026 }));
  assert.ok(session.present(ctx).html.includes(I18n.annualReview.empty));
  ctx.sources.claudeComplete = false;
  const incomplete = session.present(ctx);
  assert.ok(incomplete.html.includes(I18n.annualReview.rebuilding));
  assert.equal(session.accept(incomplete), undefined);
});

test('a missing provider or discarded invalid row cannot establish removal of observed activity', () => {
  const { ctx, session, days } = fixture();
  ctx.sources.availability.claude = false;
  const missing = session.present(ctx);
  assert.ok(missing.html.includes(I18n.annualReview.rebuilding));
  assert.doesNotMatch(missing.html, /<svg/);
  ctx.sources.availability.claude = true;
  ctx.sources.claudeDays = [claude('2024-02-29', 'claude-sonnet-4', -1)];
  const rejected = session.present(ctx);
  assert.ok(rejected.html.includes(I18n.annualReview.rebuilding));
  assert.equal(session.accept(rejected), undefined);
  ctx.sources.claudeDays = days;
  assert.ok(session.accept(session.present(ctx)));
});

test('a projection error keeps its selected year and retry re-evaluates the same year', () => {
  const { ctx, session, days } = fixture();
  ctx.sources.claudeDays = new Proxy(days, { get() { throw Error('synthetic'); } });
  const failed = session.present(ctx);
  assert.equal(failed.year, 2024);
  assert.ok(failed.html.includes(I18n.annualReview.failed));
  assert.ok(session.select(failed));
  ctx.sources.claudeDays = days;
  const again = session.present(ctx);
  assert.equal(again.year, 2024);
  assert.ok(session.accept(again));
});

test('New Year in the configured zone invalidates the old card, without moving a pinned year', () => {
  const { ctx, session } = fixture();
  ctx.sources.timeZone = ctx.sources.claudeTimeZone = 'Asia/Shanghai';
  ctx.sources.now = Date.parse('2026-12-31T15:59:59.999Z');
  assert.ok(session.select({ ...session.present(ctx), year: 2026 }));
  const before = session.present(ctx);
  const accepted = session.accept(before)!;
  ctx.sources.now++;
  assert.equal(session.current(ctx), false);
  const after = session.present(ctx);
  assert.equal(after.year, 2026);
  assert.match(after.html, /value="2027"/);
  assert.doesNotMatch(after.html, /2026-12-31/);
  assert.ok(!session.matches(accepted));
});

test('only a fresh opt-in includes host-selected tied months in anonymous mode, never client labels, dates or prior permissions', async () => {
  const { ctx, session } = fixture();
  ctx.sources.claudeDays = [claude('2024-10-05'), claude('2024-02-29')];
  const frame = session.present(ctx);
  assert.match(frame.html, /data-annual="peaks"/);
  const normal = session.accept({ ...frame, layout: 'anonymous' })!;
  const opted = session.accept({ ...frame, layout: 'anonymous', includePeaks: true, months: ['private'] })!;
  const writes: string[] = [];
  const exportPreview = (request: Record<string, unknown>) => session.output.save(request, () => true, {
    choose: async () => ({ scheme: 'file', path: '/synthetic/card.svg' }),
    read: async () => Buffer.from(writes[writes.length - 1]),
    write: async (_, bytes) => { writes.push(Buffer.from(bytes).toString()); },
  });
  assert.equal(await exportPreview(normal), 'stale');
  assert.equal(await exportPreview(opted), 'saved');
  assert.match(writes[0], /Feb/);
  assert.match(writes[0], /Oct/);
  assert.doesNotMatch(writes[0], /2024-|private|claude|sonnet|codex/i);
  const fresh = session.present(ctx);
  assert.equal(await exportPreview(opted), 'stale');
  assert.equal(await exportPreview(session.accept({ ...fresh, layout: 'anonymous' })!), 'saved');
  assert.doesNotMatch(writes[1], /Feb|Oct/);
  ctx.sources.claudeComplete = false;
  const partial = session.present(ctx);
  assert.equal(session.accept({ ...partial, layout: 'anonymous', includePeaks: true }), undefined);
});

test('strict anonymous accept aligns SVG, PNG filename stem, and Markdown without private or token leakage', async () => {
  const { ctx, session } = fixture();
  ctx.sources.claudeDays = [claude('2024-10-05', 'claude-opus-4', 5000), claude('2024-02-29', 'claude-sonnet-4', 4000)];
  const frame = session.present(ctx);
  const accepted = session.accept({ ...frame, layout: 'anonymous' })!;
  assert.ok(accepted);
  assert.match(accepted.markdown, /\(\.\/annual-review-2024\.svg\)/);
  assert.doesNotMatch(accepted.markdown, /claude|sonnet|opus|2024-|%|USD|\$|tokens|github\.com/i);
  assert.doesNotMatch(accepted.svg, /claude|sonnet|opus|2024-|%|USD|\$/i);
  const chosenNames: string[] = [];
  await session.output.save({ ...accepted }, () => true, {
    choose: async (filename) => { chosenNames.push(filename); return undefined; },
    read: async () => Buffer.alloc(0),
    write: async () => undefined,
  });
  const validPng = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    Buffer.alloc(32, 0x42),
  ]);
  await session.output.save({ ...accepted, format: 'png', pngBase64: validPng.toString('base64') }, () => true, {
    choose: async (filename) => { chosenNames.push(filename); return undefined; },
    read: async () => Buffer.alloc(0),
    write: async () => undefined,
  });
  assert.deepEqual(chosenNames, ['annual-review-2024.svg', 'annual-review-2024.png']);
});

test('AnnualSession identity stays stable across idle ticks, revision bumps, and other-year updates', () => {
  const { ctx, days, session } = fixture();
  assert.equal(session.current(ctx), true);
  // Fresh claudeDays array reference with identical 2024 content + bumped revision + extra 2026 day
  const idleTick: AnnualContext = {
    ...ctx,
    revision: ctx.revision + 5,
    sources: {
      ...ctx.sources,
      claudeDays: [claude('2026-06-03'), claude('2026-06-02'), claude('2024-02-29')],
    },
  };
  assert.equal(session.current(idleTick), true, 'unrelated 2026 activity and revision bumps must not churn 2024 review');

  // Modifying 2024 data itself must invalidate immediately.
  const changed2024: AnnualContext = {
    ...ctx,
    sources: {
      ...ctx.sources,
      claudeDays: [days[0], claude('2024-02-29', 'claude-opus-4', 9999)],
    },
  };
  assert.equal(session.current(changed2024), false);
});

function addCodexDay(ctx: AnnualContext, day: string) {
  ctx.sources.availability.codex = true;
  ctx.sources.codex = {
    currentManifestVerified: true,
    allTimeDaily: [codex(day)],
    periodCoverage: { timeZone: 'UTC', asOfDay: '2026-06-06', allTime: { complete: true } } as any,
    coverage: { complete: true, identity: { complete: true }, indexedFiles: 1, totalFiles: 1 } as any,
    projectUsageMatrix: { coverage: 'complete' } as any,
  };
}

test('a filtered card and Markdown share one annual profile without changing the full preview', (t) => {
  const { ctx, session, chosen } = fixture();
  const claudeOnly = session.accept(chosen)!;
  addCodexDay(ctx, '2024-02-29');
  const frame = session.present(ctx);
  const build = t.mock.method(profile, 'buildAnnualProfile');
  const filtered = session.accept({ ...frame, includedProviders: ['claude'] })!;
  assert.equal(build.mock.callCount(), 1);
  assert.equal(filtered.svg, claudeOnly.svg);
  assert.equal(filtered.markdown, claudeOnly.markdown);
  assert.notEqual(session.accept(frame)!.markdown, filtered.markdown);
});

test('historical year stays complete when another complete provider had zero activity that year', () => {
  const { ctx } = fixture();
  addCodexDay(ctx, '2026-06-02');
  const session = new AnnualSession();
  const first = session.present(ctx);
  assert.equal(session.select({ ...first, year: 2024 }), true);
  const frame2024 = session.present(ctx);
  assert.equal(frame2024.html.includes(I18n.annualReview.partial), false);
});
