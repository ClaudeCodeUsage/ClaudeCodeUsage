import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildAnnualReview } from '../annualReview/aggregate';
import {
  ANNUAL_CARD_LAYOUTS,
  ANNUAL_CARD_THEMES,
  buildAnnualMarkdown,
  buildAnnualProfile,
  defaultAnnualCardOptions,
  formatAntigravityModelLabel,
  formatClaudeModelLabel,
  formatCodexModelLabel,
} from '../annualReview/profile';
import { renderAnnualShowcaseCard } from '../annualReview/showcaseCard';
import { I18n, SUPPORTED_LANGUAGES } from '../i18n';
import { antigravity, claude, codex, indexed, period } from './annualReviewFixtures';

function richInput() {
  const claudeOpus = claude('2026-10-15', 'claude-opus-5-5', 400_000);
  const agDay = antigravity('2026-10-15', 'gemini-4-neon');
  agDay.totals.turns = 420;
  agDay.totals.checkpoints = 18;
  return {
    ...period,
    year: 2026,
    now: Date.parse('2026-12-16T12:00:00Z'),
    currencyCode: 'EUR',
    milestonesCount: 14,
    claude: indexed([
      claudeOpus,
      claude('2026-10-14', 'claude-opus-4-8', 350_000),
      claude('2026-03-07', 'claude-sonnet-4-5-20250929', 250_000), // Saturday
      claude('2026-03-01', 'claude-sonnet-4', 200_000), // Sunday
    ]),
    codex: indexed([
      codex('2026-10-15', 100_000, 12.5),
      codex('2026-10-14', 90_000, 10.0),
      codex('2026-08-05', 80_000, 9.0),
    ]),
    antigravity: indexed([
      agDay,
      antigravity('2026-03-01', 'gemini-2.5-pro'),
    ]),
    claudeSupplement: {
      sessions: 549,
      projects: 58,
      branches: 60,
    },
    codexSupplement: {
      models: [
        { key: 'gpt-6.3-astra', processed: 180_000 },
        { key: 'gpt-5.6-sol', processed: 90_000 },
        { key: 'private-custom/endpoint', processed: 500_000 },
      ],
      efforts: [
        { key: 'medium', processed: 10_000 },
        { key: 'high', processed: 150_000 },
        { key: 'ultra', processed: 120_000 },
        { key: 'xhigh', processed: 80_000 },
        { key: 'max', processed: 50_000 },
        { key: 'low', processed: 30_000 },
      ],
      h1Family: 'GPT-5',
      h2Family: 'GPT Astra',
      toolCalls: 143_292,
      taskCompletes: 72_308,
    },
    antigravitySupplement: {
      sessions: 2011,
      subagentSessions: 120,
    },
  };
}

test('allowlist model formatters accept standard models and reject arbitrary custom/proxy labels', () => {
  assert.equal(formatClaudeModelLabel('claude-opus-5-5'), 'Opus 5.5');
  assert.equal(formatClaudeModelLabel('claude-sonnet-4-5-20250929'), 'Sonnet 4.5');
  assert.equal(formatClaudeModelLabel('us.anthropic.claude-fable-5[1m]'), 'Fable 5');
  assert.equal(formatClaudeModelLabel('private-proxy/secret-model'), null);

  assert.equal(formatCodexModelLabel('gpt-6-astra'), 'GPT-6 Astra');
  assert.equal(formatCodexModelLabel('openai/gpt-5.6-sol-20260401'), 'GPT-5.6 Sol');
  assert.equal(formatCodexModelLabel('gpt-5.4-mini'), 'GPT-5.4 Mini');
  assert.equal(formatCodexModelLabel('custom-company-llm'), null);

  assert.equal(formatAntigravityModelLabel('google/gemini-4-neon-high'), 'Gemini 4 Neon');
  assert.equal(formatAntigravityModelLabel('gemini-4-hydrogen'), 'Gemini 4 Hydrogen');
  assert.equal(formatAntigravityModelLabel('gemini-2.5-flash-lite'), 'Gemini 2.5 Flash Lite');
  assert.equal(formatAntigravityModelLabel('gemini-test'), null);
});

test('buildAnnualProfile aggregates multi-provider scorecard, Antigravity cache, ultra/max efforts, records, weekday cadence and model roster', () => {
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

  // Antigravity cache hit rate, turns and checkpoints must be populated.
  const ag = profile.providers.find(p => p.provider === 'antigravity');
  assert.ok(ag);
  assert.ok(ag.cacheHitRate !== null && ag.cacheHitRate > 0.5);
  assert.equal(ag.sessions, 2011);
  assert.equal(profile.antigravityTurns, 421);
  assert.equal(profile.antigravityCheckpoints, 18);

  // Efforts must include ultra & max and be sorted by share descending.
  assert.deepEqual(profile.codexEfforts.map(e => e.key), ['high', 'ultra', 'xhigh', 'max', 'low', 'medium']);
  assert.equal(profile.codexToolCalls, 143_292);
  assert.equal(profile.codexTaskCompletes, 72_308);

  // Records & weekday cadence
  assert.equal(profile.totalSessions, 549 + 3 + 2011);
  assert.ok(profile.peakDay && profile.peakDay.day === '2026-10-15');
  assert.ok(profile.avgTokensPerActiveDay > 0);
  assert.equal(profile.weekdayActiveDays.reduce((a, b) => a + b, 0), 5);
  assert.equal(profile.weekdaySharePercent + profile.weekendSharePercent, 100);
  assert.equal(profile.workspaceCount, 58);
  assert.equal(profile.branchCount, 60);

  // Specific model roster must include clean names and exclude arbitrary private strings.
  const allLabels = profile.modelRoster.flatMap(entry => entry.models.map(m => m.label));
  assert.ok(allLabels.includes('Opus 5.5'));
  assert.ok(allLabels.includes('GPT-6.3 Astra'));
  assert.ok(allLabels.includes('Gemini 4 Neon'));
  assert.ok(allLabels.every(l => !/private|secret|endpoint/i.test(l)));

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
          assert.doesNotMatch(svg, /undefined|NaN|private|secret|2026-10-15/);
          if (layout === 'engineering') {
            assert.doesNotMatch(svg, /\bEUR\b|\$|API-EQUIV/i, 'engineering layout must never show spend');
          }
          if (layout === 'github') {
            assert.match(svg, /viewBox="0 0 1040 600"/);
          }
        }
      }
    }
  } finally {
    I18n.setLanguage(previous);
  }
});

test('all optional toggles cleanly hide their sections and compact portrait height when unchecked', () => {
  const input = richInput();
  const review = buildAnnualReview(input);
  const profile = buildAnnualProfile(input, review)!;
  I18n.setLanguage('en');
  const copy = I18n.annualReview;
  const full = renderAnnualShowcaseCard(profile, copy, defaultAnnualCardOptions('telemetry'), 'en');
  assert.match(full, /EUR/);
  assert.match(full, /Claude Code Usage/);
  assert.match(full, /14 milestones/);
  assert.match(full, /Opus 5\.5/);
  assert.match(full, /ULTRA/);
  assert.match(full, /Oct 15/);
  assert.match(full, /Weekday pattern/);

  const fullH = Number(/viewBox="0 0 640 (\d+)"/.exec(full)![1]);

  // Individual toggles hide their own sections cleanly.
  const noRecords = renderAnnualShowcaseCard(profile, copy, { ...defaultAnnualCardOptions('telemetry'), showRecords: false }, 'en');
  assert.doesNotMatch(noRecords, /Oct 15|Peak day/i);

  const noWeekday = renderAnnualShowcaseCard(profile, copy, { ...defaultAnnualCardOptions('telemetry'), showWeekdayCadence: false }, 'en');
  assert.doesNotMatch(noWeekday, /Weekday pattern/i);

  const noDepth = renderAnnualShowcaseCard(profile, copy, { ...defaultAnnualCardOptions('telemetry'), showWorkflowDepth: false }, 'en');
  assert.doesNotMatch(noDepth, /Workflow depth|ULTRA|143\.3K/i);

  const minimal = renderAnnualShowcaseCard(profile, copy, {
    theme: 'editorial',
    layout: 'portrait',
    showEstimate: false,
    showToolsAndModels: false,
    showRecords: false,
    showWeekdayCadence: false,
    showWorkflowDepth: false,
    showPeakMonths: false,
    showMilestones: false,
    showAttribution: false,
  }, 'en');
  assert.doesNotMatch(minimal, /EUR|Claude Code Usage|14 milestones|Opus|Sonnet|GPT-6|ULTRA|Oct 15|Weekday pattern|Workflow depth/i);
  const minH = Number(/viewBox="0 0 640 (\d+)"/.exec(minimal)![1]);
  assert.ok(minH < fullH - 250, `Expected minimal height (${minH}) to compact significantly below full (${fullH})`);
});

test('buildAnnualMarkdown respects attribution, records and engineering spend toggles', () => {
  const input = richInput();
  const review = buildAnnualReview(input);
  const profile = buildAnnualProfile(input, review)!;
  I18n.setLanguage('en');
  const copy = I18n.annualReview;
  const mdFull = buildAnnualMarkdown(profile, copy, { ...defaultAnnualCardOptions('aurora'), layout: 'github' }, 'en');
  assert.match(mdFull, /annual-review-2026-github-aurora\.svg/);
  assert.match(mdFull, /https:\/\/github\.com\/ClaudeCodeUsage\/ClaudeCodeUsage/);
  assert.match(mdFull, /EUR/);
  assert.match(mdFull, /Sessions/);

  const mdNoCredit = buildAnnualMarkdown(profile, copy, {
    ...defaultAnnualCardOptions('telemetry'),
    layout: 'engineering',
    showRecords: false,
    showAttribution: false,
  }, 'en');
  assert.doesNotMatch(mdNoCredit, /github\.com|EUR|Sessions/);
});
