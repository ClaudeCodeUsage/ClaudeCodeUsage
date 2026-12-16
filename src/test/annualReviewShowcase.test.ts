import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAnnualReview } from '../annualReview/aggregate';
import {
  ANNUAL_CARD_LAYOUTS,
  ANNUAL_CARD_THEMES,
  buildAnnualMarkdown,
  buildAnnualProfile,
  defaultAnnualCardOptions,
} from '../annualReview/profile';
import { renderAnnualShowcaseCard } from '../annualReview/showcaseCard';
import { I18n, SUPPORTED_LANGUAGES } from '../i18n';
import { antigravity, claude, codex, indexed, period } from './annualReviewFixtures';

function richInput() {
  return {
    ...period,
    year: 2026,
    now: Date.parse('2026-12-16T12:00:00Z'),
    currencyCode: 'EUR',
    milestonesCount: 14,
    claude: indexed([
      claude('2026-10-15', 'claude-opus-4', 400_000),
      claude('2026-10-14', 'claude-opus-4', 350_000),
      claude('2026-03-02', 'claude-sonnet-4', 250_000),
      claude('2026-03-01', 'claude-sonnet-4', 200_000),
    ]),
    codex: indexed([
      codex('2026-10-15', 100_000, 12.5),
      codex('2026-10-14', 90_000, 10.0),
      codex('2026-08-05', 80_000, 9.0),
    ]),
    antigravity: indexed([
      antigravity('2026-10-15', 'gemini-4-neon'),
      antigravity('2026-03-01', 'gemini-2.5-pro'),
    ]),
    codexSupplement: {
      models: [
        { key: 'gpt-6.3-astra', processed: 180_000 },
        { key: 'gpt-5', processed: 90_000 },
      ],
      efforts: [
        { key: 'medium', processed: 10_000 },
        { key: 'high', processed: 150_000 },
        { key: 'xhigh', processed: 80_000 },
        { key: 'low', processed: 30_000 },
      ],
      h1Family: 'GPT-5',
      h2Family: 'GPT Astra',
    },
  };
}

test('buildAnnualProfile aggregates multi-provider scale, streak, efforts, models and archetype without private fields', () => {
  const input = richInput();
  const review = buildAnnualReview(input);
  const profile = buildAnnualProfile(input, review);
  assert.ok(profile);
  assert.equal(profile.year, 2026);
  assert.equal(profile.activeDays, 5);
  assert.equal(profile.longestStreak, 2);
  assert.equal(profile.multiToolDays, 3);
  assert.equal(profile.currencyCode, 'EUR');
  assert.equal(profile.milestonesCount, 14);
  assert.equal(profile.providers.length, 3);
  assert.equal(profile.providers.reduce((sum, p) => sum + p.sharePercent, 0), 100);
  // Efforts must be sorted by share descending (high > xhigh > low > medium).
  assert.deepEqual(profile.codexEfforts.map(e => e.key), ['high', 'xhigh', 'low', 'medium']);
  assert.ok(profile.modelShifts.some(s => s.provider === 'claude'));
  assert.ok(profile.modelShifts.some(s => s.provider === 'codex' && s.firstHalf === 'GPT-5' && s.secondHalf === 'GPT Astra'));
  assert.ok(profile.modelShifts.some(s => s.provider === 'antigravity'));
  assert.equal(profile.archetype, 'multiToolNavigator');
  assert.equal(profile.heatmapCells.length, 365);
});

test('all 3 themes x 4 layouts render deterministic, safe SVG across all 10 locales', () => {
  const input = richInput();
  const review = buildAnnualReview(input);
  const profile = buildAnnualProfile(input, review)!;
  const previous = I18n.getCurrentLanguage();
  try {
    for (const locale of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(locale);
      const copy = I18n.annualReview;
      for (const theme of ANNUAL_CARD_THEMES) {
        for (const layout of ANNUAL_CARD_LAYOUTS) {
          const opts = { ...defaultAnnualCardOptions(theme), layout };
          const svg = renderAnnualShowcaseCard(profile, copy, opts, locale);
          assert.equal(renderAnnualShowcaseCard(profile, copy, opts, locale), svg, `${locale}/${theme}/${layout}`);
          assert.match(svg, /^<svg [^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/);
          assert.doesNotMatch(svg, /<script|<foreignObject|\b(?:href|src|on\w+)=|https:|file:|data:/i);
          assert.doesNotMatch(svg, /undefined|NaN/);
          if (layout === 'engineering') {
            assert.doesNotMatch(svg, /\bEUR\b|\$|API-EQUIV/i, 'engineering layout must never show spend');
          }
          if (layout === 'github') {
            assert.match(svg, /viewBox="0 0 960 520"/);
          }
        }
      }
    }
  } finally {
    I18n.setLanguage(previous);
  }
});

test('toggles cleanly hide estimate, tools/models, milestones and attribution when unchecked', () => {
  const input = richInput();
  const review = buildAnnualReview(input);
  const profile = buildAnnualProfile(input, review)!;
  I18n.setLanguage('en');
  const copy = I18n.annualReview;
  const full = renderAnnualShowcaseCard(profile, copy, defaultAnnualCardOptions('telemetry'), 'en');
  assert.match(full, /EUR/);
  assert.match(full, /Claude Code Usage/);
  assert.match(full, /14 milestones/);

  const minimal = renderAnnualShowcaseCard(profile, copy, {
    theme: 'editorial',
    layout: 'portrait',
    showEstimate: false,
    showToolsAndModels: false,
    showPeakMonths: false,
    showMilestones: false,
    showAttribution: false,
  }, 'en');
  assert.doesNotMatch(minimal, /EUR|Claude Code Usage|14 milestones|Sonnet|Opus|GPT Astra/);
});

test('buildAnnualMarkdown respects attribution toggle and omits spend on engineering layout', () => {
  const input = richInput();
  const review = buildAnnualReview(input);
  const profile = buildAnnualProfile(input, review)!;
  I18n.setLanguage('en');
  const copy = I18n.annualReview;
  const mdFull = buildAnnualMarkdown(profile, copy, { ...defaultAnnualCardOptions('aurora'), layout: 'github' }, 'en');
  assert.match(mdFull, /annual-review-2026-github-aurora\.svg/);
  assert.match(mdFull, /https:\/\/github\.com\/ClaudeCodeUsage\/ClaudeCodeUsage/);
  assert.match(mdFull, /EUR/);

  const mdNoCredit = buildAnnualMarkdown(profile, copy, {
    ...defaultAnnualCardOptions('telemetry'),
    layout: 'engineering',
    showAttribution: false,
  }, 'en');
  assert.doesNotMatch(mdNoCredit, /github\.com|EUR/);
});
