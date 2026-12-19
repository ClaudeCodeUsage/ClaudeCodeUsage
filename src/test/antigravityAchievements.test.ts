import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import Module = require('node:module');
import { antigravityAchievementFamily } from '../achievementModels';
import { getAchievementMoneyPricebook, priceAchievementModelBucket } from '../achievementMoney';
import { antigravityAchievementMoneyScopes } from '../achievementMoneyScopes';
import { antigravityAchievementDayEvidence, achievementCalendarSignals } from '../achievementCalendar';
import { antigravityAchievementHistoryEvidence, achievementHistoryDates } from '../achievementHistoryDates';
import { ACHIEVEMENT_DEFINITIONS, evaluateAchievements } from '../achievements';
import { modelRainbowNextEligibility } from '../achievementOverview';
import type { AntigravityFileAggregate, AntigravityIndexV1 } from '../providers/antigravity/antigravityIndex';
import { I18n } from '../i18n';

function agFile(
  fileKey: string,
  hourKey: string,
  models: Record<string, { input: number; cached?: number; output: number }>,
  subagentCalls = 0,
): AntigravityFileAggregate {
  const total = { inputTotal: 0, cachedInput: 0, outputTotal: 0 };
  const modelMap: AntigravityFileAggregate['models'] = {};
  for (const [model, counts] of Object.entries(models)) {
    const cached = counts.cached ?? 0;
    total.inputTotal += counts.input;
    total.cachedInput += cached;
    total.outputTotal += counts.output;
    modelMap[model] = { inputTotal: counts.input, cachedInput: cached, outputTotal: counts.output };
  }
  const ts = Date.parse(`${hourKey}:15:00.000Z`);
  return {
    fileKey,
    sessionKey: `sess-${fileKey}`,
    shortId: fileKey.slice(0, 8),
    role: 'root',
    size: 512,
    mtimeMs: ts,
    ino: 1,
    byteOffset: 512,
    maxStepIndex: 1,
    seenStepCount: 1,
    hadTruncation: false,
    firstTimestamp: ts,
    lastTimestamp: ts,
    turns: 1,
    checkpoints: 0,
    subagentCalls,
    total,
    models: modelMap,
    efforts: {},
    utcHours: {
      [hourKey]: { tokens: { ...total }, turns: 1, checkpoints: 0, models: { ...modelMap } },
    },
    qualityFlags: {},
  };
}

function agIndex(files: AntigravityFileAggregate[]): AntigravityIndexV1 {
  return {
    schemaVersion: 1,
    salt: 'synthetic-salt',
    files: Object.fromEntries(files.map((f) => [f.fileKey, f])),
    coverage: { totalFiles: files.length, indexedFiles: files.length, failedFiles: 0, complete: true, totalBytes: 512 * files.length, indexedBytes: 512 * files.length },
  };
}

test('antigravityAchievementFamily strips effort/tiered suffixes cleanly', () => {
  assert.equal(antigravityAchievementFamily('gemini-4-carbon-high'), 'gemini-pro');
  assert.equal(antigravityAchievementFamily('gemini-4-argon-xhigh'), 'gemini-pro');
  assert.equal(antigravityAchievementFamily('gemini-3.1-pro-preview'), 'gemini-pro');
  assert.equal(antigravityAchievementFamily('gemini-4-neon-xhigh'), 'gemini-neon');
  assert.equal(antigravityAchievementFamily('google/gemini-4-neon-medium'), 'gemini-neon');
  assert.equal(antigravityAchievementFamily('gemini-4-hydrogen-tiered-high'), 'gemini-flash');
  assert.equal(antigravityAchievementFamily('gemini-2.5-flash'), 'gemini-flash');
  assert.equal(antigravityAchievementFamily('checkpoint'), null);

  // Exact Helium maps to the Hydrogen (gemini-flash) family after standard prefix/suffix stripping.
  for (const helium of [
    'gemini-helium',
    'google/gemini-helium',
    'antigravity/gemini-helium',
    'gemini-helium-low',
    'gemini-helium-medium',
    'gemini-helium-high',
    'gemini-helium-xhigh',
    'gemini-helium-max',
    'gemini-helium-tiered',
    'gemini-helium-tiered-high',
    'google/gemini-helium-tiered-xhigh',
    ' GEMINI-HELIUM ',
  ]) {
    assert.equal(antigravityAchievementFamily(helium), 'gemini-flash', helium);
  }
  for (const nonExact of [
    'gemini-helium-custom',
    'gemini-helium-preview',
    'gemini-helium-2',
    'gemini-helium_v2',
    'gemini-4-helium',
    'proxy/gemini-helium',
    'google/google/gemini-helium',
  ]) {
    assert.equal(antigravityAchievementFamily(nonExact), null, nonExact);
  }
});

test('Google achievement pricebook stays isolated and scopes normalize Antigravity effort suffixes', () => {
  const google = getAchievementMoneyPricebook('google');
  assert.equal(google.version, 'api-reference-2026-12-google-v1');
  assert.equal(google.prices['claude-opus-5-5'], undefined);
  assert.equal(google.prices['gpt-6.1-sol'], undefined);

  const foreign = priceAchievementModelBucket({
    provider: 'antigravity',
    model: 'gpt-6.1-sol',
    tokens: { inputTotal: 1_000_000, cachedInput: 0, outputTotal: 100_000 },
  }, 'google');
  assert.equal(foreign.reason, 'missing-rate');
  assert.equal(foreign.microUsd, null);

  const index = agIndex([
    agFile('f1', '2026-10-01T10', { 'gemini-4-neon-xhigh': { input: 10_000_000, cached: 0, output: 1_000_000 } }),
    agFile('f2', '2026-10-08T10', { 'gemini-4-hydrogen-tiered-high': { input: 20_000_000, cached: 0, output: 2_000_000 } }),
  ]);
  const scopes = antigravityAchievementMoneyScopes({
    index,
    complete: true,
    timeZone: 'UTC',
    asOfDay: '2026-10-20',
    backend: 'google',
  });
  assert.equal(scopes.pricebookVersion, 'api-reference-2026-12-google-v1');
  // f1: 10M*$3 + 1M*$15 = $45; f2: 20M*$1.5 + 2M*$7.5 = $45 => $90 cumulative, $45 week, $45 session
  assert.equal(scopes.cumulative?.microUsd, 90_000_000);
  assert.equal(scopes.maxSessionTask, 45_000_000);
  assert.equal(scopes.completedRollingSevenDayPeak, 45_000_000);
  assert.equal(scopes.coverage.cumulative.status, 'complete');

  // Helium real suffixes (effort, tiered, google/ prefix) price identically while unknown variants stay unpriced.
  const heliumIndex = agIndex([
    agFile('h1', '2026-12-18T10', {
      'gemini-helium-xhigh': { input: 2_000_000, cached: 1_000_000, output: 1_000_000 },
      'gemini-helium-tiered-high': { input: 2_000_000, cached: 1_000_000, output: 1_000_000 },
    }),
    agFile('h2', '2026-12-19T10', {
      'google/gemini-helium-medium': { input: 2_000_000, cached: 1_000_000, output: 1_000_000 },
      'gemini-helium-preview-high': { input: 1_000_000, cached: 0, output: 500_000 },
    }),
  ]);
  const heliumScopes = antigravityAchievementMoneyScopes({
    index: heliumIndex,
    complete: true,
    timeZone: 'UTC',
    asOfDay: '2026-12-25',
    backend: 'google',
  });
  assert.equal(heliumScopes.pricebookVersion, 'api-reference-2026-12-google-v1');
  // Each priced Helium bucket = 1M*$1.50 + 1M*$0.075 + 1M*$7.50 = $9.075
  // h1 = $18.15, h2 = $9.075 (preview stays unpriced) => cumulative $27.225, maxSession $18.15, week $27.225
  assert.equal(heliumScopes.cumulative?.microUsd, 27_225_000);
  assert.equal(heliumScopes.cumulative?.pricedTokens, 9_000_000);
  assert.equal(heliumScopes.cumulative?.unpricedTokens, 1_500_000);
  assert.equal(heliumScopes.coverage.cumulative.status, 'partial');
  assert.equal(heliumScopes.maxSessionTask, 18_150_000);
  assert.equal(heliumScopes.completedRollingSevenDayPeak, 27_225_000);
});

test('calendar, dual/tri-provider days, rainbow eligibility and history dates integrate Antigravity', () => {
  const index = agIndex([
    agFile('d1', '2026-09-25T10', { 'gemini-4-neon-xhigh': { input: 2_000_000, output: 100_000 } }),
    agFile('d2', '2026-09-26T10', { 'gemini-4-neon-xhigh': { input: 2_000_000, output: 100_000 } }),
    agFile('d3', '2026-09-27T10', { 'gemini-4-neon-xhigh': { input: 2_000_000, output: 100_000 } }),
    agFile('d4', '2026-09-28T10', { 'gemini-4-neon-xhigh': { input: 2_000_000, output: 100_000 } }),
    agFile('d5', '2026-09-29T10', { 'gemini-4-neon-xhigh': { input: 2_000_000, output: 100_000 } }),
    agFile('d6', '2026-09-30T10', { 'gemini-4-neon-xhigh': { input: 2_000_000, output: 100_000 } }),
    agFile('d7', '2026-10-01T10', { 'gemini-4-neon-xhigh': { input: 2_000_000, output: 100_000 } }, 12),
    agFile('d8', '2026-10-02T10', { 'gemini-4-carbon-high': { input: 2_000_000, output: 100_000 } }),
  ]);
  const agDay = antigravityAchievementDayEvidence(index, 'UTC', true);
  assert.equal(agDay.complete, true);
  assert.equal(agDay.days.length, 8);

  const cal = achievementCalendarSignals({
    claude: { complete: true, timeZone: 'UTC', days: [{ day: '2026-10-01', processed: 2_000_000, output: 10, models: { 'claude-sonnet-4-5': { processed: 2_000_000, output: 10 } } }] },
    codex: { complete: true, timeZone: 'UTC', days: [{ day: '2026-10-01', processed: 2_000_000, output: 10, models: { 'gpt-6-sol': { processed: 2_000_000, output: 10 } } }] },
    antigravity: agDay,
    asOfDay: '2026-10-05',
  });
  assert.equal(cal.antigravityEvidenceComplete, true);
  assert.equal(cal.triProviderDay, true);
  assert.equal(cal.triProviderDays, 1);
  assert.equal(cal.dualProviderDay, true);
  assert.equal(cal.dualProviderDays, 1);
  assert.equal(cal.familyDays['gemini-neon'], 7);
  assert.equal(cal.familyDays['gemini-pro'], 1);

  assert.equal(modelRainbowNextEligibility(7, { claude: true, codex: false, antigravity: false }), false);
  assert.equal(modelRainbowNextEligibility(7, { claude: true, codex: false, antigravity: true }), true);

  const hist = achievementHistoryDates({
    timeZone: 'UTC',
    asOfDay: '2026-10-05',
    enabled: { claude: true, codex: true, antigravity: true },
    claude: { complete: true, timeZone: 'UTC', days: [{ day: '2026-10-01', processed: 2_000_000, output: 10, models: { 'claude-sonnet-4-5': { processed: 2_000_000, output: 10 } }, cacheRead: 0, cacheCreation: 0 }] },
    codex: { complete: true, timeZone: 'UTC', days: [{ day: '2026-10-01', processed: 2_000_000, output: 10, models: { 'gpt-6-sol': { processed: 2_000_000, output: 10 } }, cacheRead: 0, cacheCreation: 0 }] },
    antigravity: antigravityAchievementHistoryEvidence(index, agDay),
  });
  assert.equal(hist['tri-provider-day']?.day, '2026-10-02');
  assert.equal(hist['antigravity-gemini-neon-days-bronze']?.day, '2026-10-02');

  const evaluated = evaluateAchievements({
    claudeTokens: 0, codexTokens: 0, activeDays: 2, claudeFamilies: [],
    codex: { modelCount: 0, efforts: [], familyRootCounts: { astra: 0, sol: 0, luna: 0 } },
    calendar: cal,
    antigravityTokens: 4_200_000, antigravityOutputTokens: 200_000, antigravitySubagentCalls: 25,
  });
  assert.equal(evaluated.find((r) => r.id === 'tri-provider-day')?.unlocked, true);
  assert.equal(evaluated.find((r) => r.id === 'antigravity-subagents-bronze')?.unlocked, true);
});

test('Webview enables achievements tab on Antigravity view and isolates revocation cleanly', () => {
  const load = (Module as any)._load;
  (Module as any)._load = function(request: string, parent: unknown, main: boolean) {
    return request === 'vscode' ? { workspace: { workspaceFolders: [] }, Uri: { file: (fsPath: string) => ({ fsPath }) } } : load.call(this, request, parent, main);
  };
  const locale = I18n.getLocale();
  try {
    I18n.setLanguage('en');
    const { UsageWebviewProvider } = require('../webview');
    const provider = new UsageWebviewProvider({ extensionPath: '/synthetic' }) as any;
    provider.panel = { webview: { asWebviewUri: (uri: any) => ({ toString: () => '/synthetic/' + uri.fsPath.split('/').at(-1) }) } };
    provider.currentProvider = 'antigravity';
    assert.equal(provider.isDashboardTabAllowed('achievements'), true);

    provider.providerAvailability = { claude: false, codex: false, codexData: false, antigravity: true, antigravityData: true };
    const html = provider.renderAchievementData();
    assert.match(html, /data-achievement-series="antigravity-api-total"/);
    assert.doesNotMatch(html, /data-achievement-id="dual-provider-/);
    assert.doesNotMatch(html, /data-achievement-id="tri-provider-/);

    provider.invalidateAchievementEvidence('antigravity');
    assert.equal(provider.revokedAchievementEvidence.has('antigravity'), true);
    assert.equal(provider.revokedAchievementEvidence.has('claude'), false);
    assert.equal(ACHIEVEMENT_DEFINITIONS.some((d) => d.group === 'antigravity'), true);
  } finally {
    I18n.setLanguage(locale as any);
    (Module as any)._load = load;
  }
});
