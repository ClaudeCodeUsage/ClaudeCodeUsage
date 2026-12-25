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
      threads: 2,
      childThreads: 1,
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

  for (const validHelium of [
    'gemini-helium',
    'gemini-helium-low',
    'gemini-helium-medium',
    'gemini-helium-high',
    'gemini-helium-xhigh',
    'gemini-helium-tiered',
    'gemini-helium-tiered-low',
    'gemini-helium-tiered-medium',
    'gemini-helium-tiered-high',
    'gemini-helium-tiered-xhigh',
    'google/gemini-helium',
    'google/gemini-helium-low',
    'google/gemini-helium-medium',
    'google/gemini-helium-high',
    'google/gemini-helium-xhigh',
    'google/gemini-helium-tiered',
    'google/gemini-helium-tiered-high',
    'google/gemini-helium-tiered-xhigh',
    ' GOOGLE/GEMINI-HELIUM-XHIGH ',
  ]) {
    assert.equal(formatAntigravityModelLabel(validHelium), 'Gemini Helium', validHelium);
  }
  for (const invalidHelium of [
    'gemini-helium-max',
    'gemini-helium-custom',
    'gemini-helium-preview',
    'gemini-helium-2',
    'proxy/gemini-helium',
    'antigravity/gemini-helium',
    'google/google/gemini-helium',
    'gemini-helium-tiered-tiered',
    'gemini-helium-high-tiered',
  ]) {
    assert.equal(formatAntigravityModelLabel(invalidHelium), null, invalidHelium);
  }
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

  // Records & weekday cadence (Codex threads come from unique aggregate, not daily sum 3)
  assert.equal(profile.codexThreads, 2);
  assert.equal(profile.codexChildThreads, 1);
  assert.equal(profile.codexSubagentShare, 0.5);
  assert.equal(profile.totalSessions, 549 + 2 + 2011);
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
    showAchievements: false,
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

test('strict anonymous Markdown omits tokens, cache rates, money, models, providers and dates, and matches saved SVG filename', () => {
  const input = richInput();
  const review = buildAnnualReview(input);
  const profile = buildAnnualProfile(input, review)!;
  const previous = I18n.getCurrentLanguage();
  try {
    for (const locale of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(locale);
      const copy = I18n.annualReview;
      const mdDefault = buildAnnualMarkdown(profile, copy, {
        ...defaultAnnualCardOptions('aurora'),
        layout: 'anonymous',
        showPeakMonths: false,
        showEstimate: true,
        showToolsAndModels: true,
        showRecords: true,
        showAttribution: true,
      }, locale);
      assert.match(mdDefault, /\(\.\/annual-review-2026\.svg\)/, locale);
      assert.doesNotMatch(mdDefault, /annual-review-2026-anonymous|aurora|github\.com/i, locale);
      assert.doesNotMatch(mdDefault, /claude|codex|antigravity|opus|sonnet|gpt|gemini/i, locale);
      assert.doesNotMatch(mdDefault, /\bEUR\b|\$|%|2026-|\bOct\b|10月|\b12M\b|tokens|Token/i, locale);
      assert.ok(mdDefault.includes(String(profile.activeDays)), locale);
      assert.ok(mdDefault.includes(String(profile.activeMonths)), locale);
      assert.ok(mdDefault.includes(copy.local), locale);

      const mdPeaks = buildAnnualMarkdown(profile, copy, {
        ...defaultAnnualCardOptions('telemetry'),
        layout: 'anonymous',
        showPeakMonths: true,
        showAttribution: true,
      }, locale);
      assert.match(mdPeaks, /\(\.\/annual-review-2026\.svg\)/, locale);
      assert.ok(mdPeaks.includes(copy.peakMonths), locale);
      assert.doesNotMatch(mdPeaks, /claude|codex|antigravity|\bEUR\b|\$|%|2026-10|github\.com/i, locale);
    }
  } finally {
    I18n.setLanguage(previous);
  }
});

test('all 10 locales use neutral preview copy and non-parallel same-day wording', () => {
  const previous = I18n.getCurrentLanguage();
  try {
    for (const locale of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(locale);
      const copy = I18n.annualReview;
      assert.doesNotMatch(copy.preview, /anonymous|anonyme|anônima|anonim|匿名|익명/i, `${locale} preview`);
      assert.doesNotMatch(copy.sameDayShort, /并行|並行|parallel|concurrent/i, `${locale} sameDayShort`);
      assert.ok(copy.privacy.length > 0, `${locale} privacy`);
    }
    I18n.setLanguage('en');
    assert.doesNotMatch(I18n.annualReview.privacy, /exact dates are omitted/i);
  } finally {
    I18n.setLanguage(previous);
  }
});

test('top model share preserves total denominator when hiding custom/unrecognized models (10 known, 90 custom -> 10%)', () => {
  const claudeDay = claude('2026-05-01', 'claude-sonnet-4', 1);
  // 10 tokens known (1+2+3+4), 90 tokens custom (90+0+0+0) -> total 100
  claudeDay.data.totalInputTokens += 90;
  claudeDay.data.modelBreakdown['private-proxy/custom-llm'] = {
    inputTokens: 90, outputTokens: 0, cacheCreationTokens: 0, cacheReadTokens: 0, cost: 0, count: 1,
  };
  const agDay = antigravity('2026-05-01', 'google/gemini-helium-tiered-high');
  agDay.totals.input = 90;
  agDay.totals.output = 10;
  agDay.totals.processed = 100;
  agDay.models = {
    'google/gemini-helium-tiered-high': { inputTotal: 8, outputTotal: 2, cachedInput: 0 },
    'private-custom/endpoint': { inputTotal: 82, outputTotal: 8, cachedInput: 0 },
  };
  const input = {
    ...period,
    year: 2026,
    now: Date.parse('2026-12-01T00:00:00Z'),
    claude: indexed([claudeDay]),
    codex: indexed([codex('2026-05-01', 100, 1)]),
    antigravity: indexed([agDay]),
    codexSupplement: {
      threads: 1,
      childThreads: 0,
      models: [
        { key: 'gpt-6-astra', processed: 10 },
        { key: 'private-custom/codex-proxy', processed: 90 },
      ],
    },
  };
  input.codex.days[0].total.processed = 100;
  const review = buildAnnualReview(input);
  const profile = buildAnnualProfile(input, review)!;

  const claudeRoster = profile.modelRoster.find(r => r.provider === 'claude');
  assert.deepEqual(claudeRoster?.models, [{ label: 'Sonnet 4', sharePercent: 10 }]);

  const codexRoster = profile.modelRoster.find(r => r.provider === 'codex');
  assert.deepEqual(codexRoster?.models, [{ label: 'GPT-6 Astra', sharePercent: 10 }]);

  const agRoster = profile.modelRoster.find(r => r.provider === 'antigravity');
  assert.deepEqual(agRoster?.models, [{ label: 'Gemini Helium', sharePercent: 10 }]);
  assert.ok(profile.topModels.some(m => m.provider === 'antigravity' && m.label === 'Gemini Flash'));
});

test('missing Codex unique thread aggregate never falls back to summing daily thread counts', () => {
  const day1 = codex('2026-03-01');
  day1.threads = 2;
  day1.childThreads = 1;
  const day2 = codex('2026-03-02');
  day2.threads = 2;
  day2.childThreads = 1;
  const input = {
    ...period,
    year: 2026,
    now: Date.parse('2026-06-01T00:00:00Z'),
    codex: indexed([day2, day1]),
  };
  const review = buildAnnualReview(input);
  const profile = buildAnnualProfile(input, review)!;
  assert.equal(profile.codexThreads, null);
  assert.equal(profile.codexChildThreads, null);
  assert.equal(profile.codexSubagentShare, null);
  assert.equal(profile.providers[0].sessions, null);
  assert.equal(profile.totalSessions, null);
});

test('GitHub banner avoids duplicating longestStreak when totalSessions is unavailable', () => {
  const input = {
    ...richInput(),
    claudeSupplement: { projects: 58, branches: 60 },
  };
  const review = buildAnnualReview(input);
  const profile = buildAnnualProfile(input, review)!;
  assert.equal(profile.totalSessions, null);
  assert.equal(profile.longestStreak, 2);

  const previous = I18n.getCurrentLanguage();
  try {
    I18n.setLanguage('en');
    const copy = I18n.annualReview;

    // With showEstimate enabled, the 2x2 grid falls back to Daily avg and keeps streak once in the workflow footer.
    const withEst = renderAnnualShowcaseCard(
      profile,
      copy,
      { ...defaultAnnualCardOptions('aurora'), layout: 'github', showEstimate: true, showRecords: true },
      'en'
    );
    assert.match(withEst, /Daily avg/);
    assert.equal((withEst.match(/2d streak/gi) ?? []).length, 1);

    // Without showEstimate, the 2x2 grid shows streak once and omits the duplicate streak in the workflow footer.
    const noEst = renderAnnualShowcaseCard(
      profile,
      copy,
      { ...defaultAnnualCardOptions('aurora'), layout: 'github', showEstimate: false, showRecords: true },
      'en'
    );
    assert.equal((noEst.match(/2d streak/gi) ?? []).length, 0);
    assert.match(noEst, />2d<\/text>/);
  } finally {
    I18n.setLanguage(previous);
  }
});

test('selectable high-value achievements respect toggle, user picks, engineering no-spend rule, and strict anonymous mode', () => {
  const input = {
    ...richInput(),
    achievements: [
      { id: 'astra-master', title: 'Astra Grandmaster', rank: 'Platinum', tierIndex: 3, isMoney: false, pinned: true },
      { id: 'claude-spend-1000', title: 'Grand Spender', rank: 'Gold', tierIndex: 2, isMoney: true, pinned: false },
      { id: 'cache-sage', title: 'Cache Architect', rank: 'Gold', tierIndex: 2, isMoney: false, pinned: false },
      { id: 'streak-30', title: 'Steady Flame', rank: 'Silver', tierIndex: 1, isMoney: false, pinned: false },
    ],
  };
  const review = buildAnnualReview(input);
  const profile = buildAnnualProfile(input, review)!;
  I18n.setLanguage('en');
  const copy = I18n.annualReview;

  // Portrait with explicit user selection + custom handle.
  const portrait = renderAnnualShowcaseCard(profile, copy, {
    ...defaultAnnualCardOptions('telemetry'),
    layout: 'portrait',
    showAchievements: true,
    selectedAchievementIds: ['astra-master', 'claude-spend-1000'],
    customTitle: '@carl-dev',
  }, 'en');
  assert.match(portrait, /Astra Grandmaster/);
  assert.match(portrait, /Grand Spender/);
  assert.doesNotMatch(portrait, /Steady Flame/);
  assert.match(portrait, /@carl-dev/);

  // Engineering mode automatically excludes money achievements even if requested.
  const engineering = renderAnnualShowcaseCard(profile, copy, {
    ...defaultAnnualCardOptions('editorial'),
    layout: 'engineering',
    showAchievements: true,
    selectedAchievementIds: ['astra-master', 'claude-spend-1000', 'cache-sage'],
    customTitle: '@carl-dev',
  }, 'en');
  assert.match(engineering, /Astra Grandmaster/);
  assert.match(engineering, /Cache Architect/);
  assert.doesNotMatch(engineering, /Grand Spender/);

  // Turning showAchievements off hides all badges.
  const hidden = renderAnnualShowcaseCard(profile, copy, {
    ...defaultAnnualCardOptions('aurora'),
    layout: 'portrait',
    showAchievements: false,
    selectedAchievementIds: ['astra-master'],
  }, 'en');
  assert.doesNotMatch(hidden, /Astra Grandmaster/);

  // Anonymous mode strips both achievements and customTitle.
  const anon = renderAnnualShowcaseCard(profile, copy, {
    ...defaultAnnualCardOptions('telemetry'),
    layout: 'anonymous',
    showAchievements: true,
    selectedAchievementIds: ['astra-master'],
    customTitle: '@carl-dev',
  }, 'en');
  assert.doesNotMatch(anon, /Astra Grandmaster|@carl-dev/);

  // GitHub banner with showToolsAndModels off and no Codex efforts renders token composition fallback instead of empty box.
  const noCodexProfile = buildAnnualProfile({ ...input, codex: undefined, codexSupplement: undefined }, buildAnnualReview({ ...input, codex: undefined }))!;
  const githubFallback = renderAnnualShowcaseCard(noCodexProfile, copy, {
    ...defaultAnnualCardOptions('telemetry'),
    layout: 'github',
    showToolsAndModels: false,
    showWorkflowDepth: true,
  }, 'en');
  assert.match(githubFallback, /Workflow depth/);
  assert.match(githubFallback, /Cache|Fresh|Output/);

  // Selecting all 4 longer English badges renders all 4 in both Portrait (wrapped) and GitHub Banner (2-line footer).
  const fourLongInput = {
    ...richInput(),
    achievements: [
      { id: 'b1', title: 'Five-Figure Compute', rank: 'Mythic', tierIndex: 5, isMoney: true, pinned: true },
      { id: 'b2', title: '90-Day Iron Streak', rank: 'Gold', tierIndex: 3, isMoney: false, pinned: true },
      { id: 'b3', title: 'Cache Architect', rank: 'Platinum', tierIndex: 4, isMoney: false, pinned: false },
      { id: 'b4', title: 'Multi-Agent Polyglot', rank: 'Gold', tierIndex: 3, isMoney: false, pinned: false },
    ],
  };
  const fourProfile = buildAnnualProfile(fourLongInput, buildAnnualReview(fourLongInput))!;
  const fourIds = ['b1', 'b2', 'b3', 'b4'];
  const portrait4 = renderAnnualShowcaseCard(fourProfile, copy, {
    ...defaultAnnualCardOptions('telemetry'),
    layout: 'portrait',
    showAchievements: true,
    selectedAchievementIds: fourIds,
  }, 'en');
  const github4 = renderAnnualShowcaseCard(fourProfile, copy, {
    ...defaultAnnualCardOptions('aurora'),
    layout: 'github',
    showAchievements: true,
    selectedAchievementIds: fourIds,
  }, 'en');
  for (const label of ['Five-Figure Compute', '90-Day Iron Streak', 'Cache Architect', 'Multi-Agent Polyglot']) {
    assert.ok(portrait4.includes(label), `Portrait 4/4 missing ${label}`);
    assert.ok(github4.includes(label), `GitHub Banner 4/4 missing ${label}`);
  }
});
