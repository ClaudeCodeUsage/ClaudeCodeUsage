import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import Module = require('node:module');
import * as path from 'node:path';

const originalLoad = (Module as unknown as { _load: Function })._load;
(Module as unknown as { _load: Function })._load = function (request: string, parent: unknown, isMain: boolean) {
  if (request === 'vscode') {
    return {
      env: { language: 'en', machineId: 'test-machine', clipboard: { writeText: async () => undefined } },
      workspace: { workspaceFolders: [], getConfiguration: () => ({ get: (_k: string, d: unknown) => d }) },
      window: { activeColorTheme: { kind: 2 } },
      ColorThemeKind: { Light: 1, Dark: 2, HighContrast: 3 },
      Uri: { file: (p: string) => ({ fsPath: p, path: p, toString: () => `file://${p}` }) },
      EventEmitter: class { event = () => ({ dispose: () => {} }); fire() {} dispose() {} },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

import { getPricingBackend, getPricingRevision, setPricingBackend } from '../pricing';
import { I18n } from '../i18n';
import { SETTINGS } from '../settings';
import { claudeDiagnosticsCopyFor } from '../claudeUiCopy';
import { UsageWebviewProvider } from '../webview';
import type { CostlyMessage, ProjectGroup, SessionUsage, UsageData } from '../types';

function makeSettingsStub(overrides: Record<string, unknown> = {}) {
  return {
    get: <T>(key: string): T => {
      if (key in overrides) return overrides[key] as T;
      const spec = SETTINGS.find((s) => s.key === key);
      return (spec ? spec.default : undefined) as T;
    },
    forWebview: () => [],
  };
}

function makeUsageData(overrides: Partial<UsageData> = {}): UsageData {
  return {
    totalInputTokens: 1000,
    totalOutputTokens: 2000,
    totalCacheCreationTokens: 5000,
    totalCacheReadTokens: 20000,
    totalCost: 1.25,
    costBreakdown: { input: 0.05, output: 0.4, cacheWrite: 0.65, cacheRead: 0.15 },
    messageCount: 4,
    modelBreakdown: {
      'claude-opus-4-6': {
        inputTokens: 1000,
        outputTokens: 2000,
        cacheCreationTokens: 5000,
        cacheReadTokens: 20000,
        cost: 1.25,
        count: 4,
      },
    },
    totalThinkingTokens: 900,
    thinkingCost: 0.18,
    exactThinkingRecords: 2,
    cacheWriteSplit: { tokens5m: 2000, tokens1h: 3000, cost5m: 0.25, cost1h: 0.4 },
    effortBreakdown: {
      max: {
        inputTokens: 800,
        outputTokens: 1600,
        thinkingTokens: 700,
        cacheCreationTokens: 4000,
        cacheReadTokens: 16000,
        cost: 0.95,
        count: 3,
      },
      high: {
        inputTokens: 200,
        outputTokens: 400,
        thinkingTokens: 200,
        cacheCreationTokens: 1000,
        cacheReadTokens: 4000,
        cost: 0.30,
        count: 1,
      },
    },
    advisorInvocations: { 'claude-sonnet-4-6': 2 },
    fastModeTurns: 1,
    regionalGeoTurns: 2,
    ...overrides,
  };
}

test('settings defaults enable showEfficiency & showInsights and include antigravity achievements', () => {
  const eff = SETTINGS.find((s) => s.key === 'showEfficiency');
  const ins = SETTINGS.find((s) => s.key === 'showInsights');
  const costly = SETTINGS.find((s) => s.key === 'showCostliestMessages');
  const ach = SETTINGS.find((s) => s.key === 'enableAchievements');
  const notices = SETTINGS.find((s) => s.key === 'showAchievementNotices');
  assert.equal(eff?.default, true);
  assert.equal(ins?.default, true);
  assert.equal(costly?.default, false);
  assert.ok(ach?.providers?.includes('antigravity'));
  assert.ok(notices?.providers?.includes('antigravity'));
});

test('claudeDiagnosticsCopyFor localizes headlines across all 8 locales without English leakage', () => {
  const nonEn = ['zh-CN', 'zh-TW', 'de-DE', 'ja', 'ko', 'pt-BR', 'id'] as const;
  const en = claudeDiagnosticsCopyFor('en');
  for (const locale of nonEn) {
    const copy = claudeDiagnosticsCopyFor(locale);
    assert.notEqual(copy.experimentalInsightsTitle, en.experimentalInsightsTitle, locale);
    assert.notEqual(copy.cacheWarmthTitle, en.cacheWarmthTitle, locale);
    assert.notEqual(copy.topCostliestNumericTitle, en.topCostliestNumericTitle, locale);
    assert.notEqual(copy.subagentTreeTitle, en.subagentTreeTitle, locale);
    assert.notEqual(copy.costPerMsgLabel, en.costPerMsgLabel, locale);
    assert.notEqual(copy.cacheSavingsLabel, en.cacheSavingsLabel, locale);
    assert.notEqual(copy.cacheWriteOnly1h, en.cacheWriteOnly1h, locale);
  }
});

test('Claude webview diagnostics render native fields, localize in zh-CN, and keep prompts hidden unless opted in', () => {
  const prevLang = I18n.getCurrentLanguage();
  try {
    I18n.setLanguage('zh-CN');
    const dc = claudeDiagnosticsCopyFor('zh-CN');
    const usage = makeUsageData();
    const secretPrompt = 'TOP_SECRET_PROMPT_SHOULD_NOT_APPEAR_BY_DEFAULT';
    const costly: CostlyMessage[] = [{
      timestamp: '2026-11-30T10:00:00.000Z',
      cost: 2.34,
      inputTokens: 500,
      outputTokens: 1200,
      cacheCreationTokens: 3000,
      cacheReadTokens: 100,
      costInput: 0.02,
      costOutput: 0.32,
      costCacheWrite: 1.99,
      costCacheRead: 0.01,
      cacheCreation5mTokens: 500,
      cacheCreation1hTokens: 2500,
      costCacheWrite5m: 0.25,
      costCacheWrite1h: 1.74,
      thinkingTokens: 600,
      costThinking: 0.12,
      effort: 'max',
      speed: 'fast',
      inferenceGeo: 'us',
      advisorModel: 'claude-sonnet-4-6',
      afterCompact: true,
      causes: ['cache-1h-write', 'post-compact-rebuild', 'high-effort'],
      model: 'claude-opus-4-6',
      prompt: secretPrompt,
      projectName: 'demo-proj',
      sessionId: 'sess-1',
      gapMs: 600_000,
    }];

    const providerDefault = new UsageWebviewProvider(
      { extensionUri: { fsPath: path.resolve(__dirname, '../..') } } as never,
    );
    providerDefault.settings = makeSettingsStub({ showInsights: true, showEfficiency: true, showCostliestMessages: false }) as never;
    (providerDefault as unknown as {
      allTimeData: UsageData;
      costliestMessages: CostlyMessage[];
      sessionBreakdown: SessionUsage[];
      projectBreakdown: ProjectGroup[];
    }).allTimeData = usage;
    (providerDefault as unknown as { costliestMessages: CostlyMessage[] }).costliestMessages = costly;
    (providerDefault as unknown as { sessionBreakdown: SessionUsage[] }).sessionBreakdown = [{
      sessionId: 'sess-1',
      title: 'Subagent run',
      projectName: 'demo-proj',
      projectPath: '/tmp/demo-proj',
      startTime: new Date('2026-11-30T09:00:00Z'),
      endTime: new Date('2026-11-30T09:10:00Z'),
      data: usage,
      peakContextTokens: 28000,
      mainData: makeUsageData({ totalCost: 0.8, messageCount: 2 }),
      subagents: [{
        agentId: 'agent-a1',
        agentType: 'Explore',
        task: 'Scan auth routes',
        startTime: new Date('2026-11-30T09:01:00Z'),
        endTime: new Date('2026-11-30T09:04:00Z'),
        data: makeUsageData({ totalCost: 0.45, messageCount: 2 }),
      }],
      costState: {
        totalAPIDuration: 12000,
        totalToolDuration: 4500,
        totalLinesAdded: 42,
        totalLinesRemoved: 7,
      },
      compactCount: 1,
      compactDroppedTokens: 1500,
    }];
    (providerDefault as unknown as { projectBreakdown: ProjectGroup[] }).projectBreakdown = [{
      groupName: 'demo-proj',
      groupPath: '/tmp/demo-proj',
      isGitRepo: true,
      projectCount: 1,
      sessionCount: 1,
      firstSeen: new Date('2026-11-30T09:00:00Z'),
      lastSeen: new Date('2026-11-30T09:10:00Z'),
      data: usage,
      costState: {
        totalAPIDuration: 12000,
        totalToolDuration: 4500,
        totalLinesAdded: 42,
        totalLinesRemoved: 7,
      },
      children: [{
        projectName: 'demo-proj',
        projectPath: '/tmp/demo-proj',
        sessionCount: 1,
        firstSeen: new Date('2026-11-30T09:00:00Z'),
        lastSeen: new Date('2026-11-30T09:10:00Z'),
        data: usage,
        costState: {
          totalAPIDuration: 12000,
          totalToolDuration: 4500,
          totalLinesAdded: 42,
          totalLinesRemoved: 7,
        },
      }],
    }];

    const usageHtml = (providerDefault as unknown as { renderUsageData: (d: UsageData, p: 'claude') => string })
      .renderUsageData(usage, 'claude');
    assert.ok(usageHtml.includes('data-claude-native-telemetry'));
    assert.ok(usageHtml.includes('class="claude-native-grid"'));
    assert.ok(usageHtml.includes(dc.cacheWriteSplitTitle));
    assert.ok(usageHtml.includes(dc.effortDistributionTitle));
    assert.ok(usageHtml.includes('76%'));
    assert.ok(usageHtml.includes('24%'));
    assert.ok(!usageHtml.includes('class="cbm-fill claude-effort-fill" style="width:100%"'));
    assert.ok(usageHtml.includes(dc.advisorCallsLabel));
    assert.ok(usageHtml.includes(dc.fastModeTurnsLabel));
    assert.ok(usageHtml.includes(dc.regionalGeoTurnsLabel));
    const summaryStart = usageHtml.indexOf('<div class="usage-summary">');
    const modelBreakdownStart = usageHtml.indexOf('<div class="model-breakdown">');
    const costChipIdx = usageHtml.indexOf(dc.costPerMsgLabel);
    assert.ok(summaryStart >= 0 && modelBreakdownStart > summaryStart);
    assert.ok(costChipIdx > summaryStart && costChipIdx < modelBreakdownStart, 'efficiency chips unify inside .usage-summary');
    assert.ok(usageHtml.includes(dc.tokensPerMsgLabel));
    assert.ok(usageHtml.includes(dc.cacheSavingsLabel));
    assert.ok(!usageHtml.includes('Cost / message'));
    assert.ok(!usageHtml.includes('Tokens / message'));
    assert.ok(!usageHtml.includes('Cache savings'));

    const costlyNumericHtml = (providerDefault as unknown as { renderCostliestMessages: () => string })
      .renderCostliestMessages();
    assert.ok(costlyNumericHtml.includes('data-costly-mode="numeric"'));
    assert.ok(costlyNumericHtml.includes(dc.promptHiddenHint));
    assert.ok(costlyNumericHtml.includes(dc.causeBadges['cache-1h-write']));
    assert.ok(!costlyNumericHtml.includes(secretPrompt), 'prompt text must never render when opt-in is off');
    assert.ok(!costlyNumericHtml.includes('class="costly-prompt"'));

    Object.assign(providerDefault, { globalTimeRange: 'all' });
    const sessionsHtml = (providerDefault as unknown as { renderSessionData: (p: 'claude') => string })
      .renderSessionData('claude');
    assert.ok(sessionsHtml.includes(dc.thinkingExactTag));
    assert.ok(sessionsHtml.includes('data-session-detail-toggle'));
    assert.ok(sessionsHtml.includes('data-group="signal"'));
    assert.ok(sessionsHtml.includes('data-signal="subagent"'));
    assert.ok(sessionsHtml.includes('data-signal="compact"'));
    assert.ok(sessionsHtml.includes('data-session-cols-toggle'));
    assert.ok(sessionsHtml.includes('col-secondary'));
    assert.ok(sessionsHtml.includes('session-duration-split'));
    assert.ok(sessionsHtml.includes('subagent-tree-table'));
    assert.ok(sessionsHtml.includes('agent-a1'));
    assert.ok(sessionsHtml.includes('+42 / -7'));

    const projectsHtml = (providerDefault as unknown as { renderProjectData: (p: 'claude') => string })
      .renderProjectData('claude');
    assert.ok(projectsHtml.includes('class="project-telemetry"'));
    assert.ok(projectsHtml.includes('+42/-7'));
    assert.ok(projectsHtml.includes(dc.costPerMsgShort));
    assert.ok(!projectsHtml.includes('>Cost/msg<'));

    // Opt-in enabled reveals prompt text cleanly.
    const providerOptIn = new UsageWebviewProvider(
      { extensionUri: { fsPath: path.resolve(__dirname, '../..') } } as never,
    );
    providerOptIn.settings = makeSettingsStub({ showInsights: true, showCostliestMessages: true }) as never;
    (providerOptIn as unknown as { costliestMessages: CostlyMessage[] }).costliestMessages = costly;
    const costlyPromptHtml = (providerOptIn as unknown as { renderCostliestMessages: () => string })
      .renderCostliestMessages();
    assert.ok(costlyPromptHtml.includes('data-costly-mode="prompt"'));
    assert.ok(costlyPromptHtml.includes(secretPrompt));
  } finally {
    I18n.setLanguage(prevLang);
  }
});

test('Claude native telemetry collapses single-TTL cache write and single-tier effort into compact pills', () => {
  const prevLang = I18n.getCurrentLanguage();
  try {
    I18n.setLanguage('zh-CN');
    const dc = claudeDiagnosticsCopyFor('zh-CN');
    const singleUsage = makeUsageData({
      cacheWriteSplit: { tokens5m: 0, tokens1h: 35_800_000, cost5m: 0, cost1h: 322.86 },
      effortBreakdown: {
        max: {
          inputTokens: 1000,
          outputTokens: 2000,
          thinkingTokens: 900,
          cacheCreationTokens: 35_800_000,
          cacheReadTokens: 20000,
          cost: 322.86,
          count: 120,
        },
      },
    });
    const provider = new UsageWebviewProvider(
      { extensionUri: { fsPath: path.resolve(__dirname, '../..') } } as never,
    );
    provider.settings = makeSettingsStub({ showEfficiency: true }) as never;
    const html = (provider as unknown as { renderUsageData: (d: UsageData, p: 'claude') => string })
      .renderUsageData(singleUsage, 'claude');

    assert.ok(html.includes('data-claude-native-telemetry'));
    assert.ok(!html.includes('class="claude-native-grid"'));
    assert.ok(!html.includes('class="claude-native-block"'));
    assert.ok(!html.includes('class="claude-effort-list"'));
    assert.ok(!html.includes('0 ($0.00, 0%)'));
    assert.ok(!html.includes(dc.cacheWriteSplitTitle));
    assert.ok(!html.includes(dc.effortDistributionTitle));
    assert.ok(html.includes('data-claude-native-pill="cache-ttl"'));
    assert.ok(html.includes(dc.cacheWriteOnly1h));
    assert.ok(html.includes('data-claude-native-pill="effort"'));
    assert.ok(html.includes(dc.effortOnlyTier.replace('{tier}', 'max')));
  } finally {
    I18n.setLanguage(prevLang);
  }
});

test('External proxy models badge cleanly and Content merges global Cache Warmth into per-model card when >= 2 models', () => {
  const prevLang = I18n.getCurrentLanguage();
  try {
    I18n.setLanguage('zh-CN');
    const dc = claudeDiagnosticsCopyFor('zh-CN');
    const mixedUsage = makeUsageData({
      totalCost: 2.5,
      modelBreakdown: {
        'claude-opus-4-6': {
          inputTokens: 1000,
          outputTokens: 2000,
          cacheCreationTokens: 5000,
          cacheReadTokens: 20000,
          cost: 2.0,
          count: 4,
        },
        'glm-5.3-flash-unlisted': {
          inputTokens: 5000,
          outputTokens: 1000,
          cacheCreationTokens: 0,
          cacheReadTokens: 0,
          cost: 0.5,
          count: 2,
        },
      },
    });
    const provider = new UsageWebviewProvider(
      { extensionUri: { fsPath: path.resolve(__dirname, '../..') } } as never,
    );
    provider.settings = makeSettingsStub({ showEfficiency: true, showInsights: true }) as never;
    const usageHtml = (provider as unknown as { renderUsageData: (d: UsageData, p: 'claude') => string })
      .renderUsageData(mixedUsage, 'claude');
    assert.ok(usageHtml.includes('data-model-origin="external-estimated"'));
    assert.ok(usageHtml.includes(dc.externalEstimatedBadge));
    assert.ok(usageHtml.includes('class="table-hint model-ext-summary"'));

    (provider as unknown as { allRecords: unknown[] }).allRecords = [{}];
    (provider as unknown as { analysisCache: unknown }).analysisCache = {
      at: Date.now(),
      records: (provider as any).allRecords,
      timeZone: I18n.getTimezone(),
      pricingRevision: getPricingRevision(),
      ttl: { sampleN: 42, estimateMin: 18, coldFromMin: 30 },
      churn: null,
      byModel: [
        { model: 'claude-opus-4-6', provider: 'Anthropic', ttlMin: 22, hitRate: 0.85, tokens: 12000, turns: 12 },
        { model: 'claude-sonnet-4-6', provider: 'Anthropic', ttlMin: 12, hitRate: 0.71, tokens: 6000, turns: 8 },
      ],
      rightsizing: null,
      health: null,
      hours: null,
      skillRoi: [],
    };
    const insightsHtml = (provider as unknown as { renderInsights: () => string }).renderInsights();
    const standaloneWarmthHtml = (provider as unknown as { renderCacheWarmth: () => string }).renderCacheWarmth();
    assert.ok(insightsHtml.includes('data-cache-warmth-merged="true"'));
    assert.ok(insightsHtml.includes(dc.cacheWarmthByModelTitle));
    assert.equal(standaloneWarmthHtml, '');

    provider.settings = makeSettingsStub({ showEfficiency: true, showInsights: false }) as never;
    const fallbackWarmthHtml = (provider as unknown as { renderCacheWarmth: () => string }).renderCacheWarmth();
    assert.ok(fallbackWarmthHtml.includes(dc.cacheWarmthTitle));
  } finally {
    I18n.setLanguage(prevLang);
  }
});


test('Claude analysis invalidates when records load, timezone or pricing changes, and on disposal', () => {
  const provider = new UsageWebviewProvider(
    { extensionUri: { fsPath: path.resolve(__dirname, '../..') } } as never,
  ) as any;
  const previousZone = I18n.getTimezone();
  const previousPricing = getPricingBackend();
  try {
    const empty = provider.getAnalysis();
    assert.strictEqual(provider.getAnalysis(), empty);
    provider.allRecords = [{ timestamp: new Date().toISOString(), type: 'assistant', message: {} }];
    const loaded = provider.getAnalysis();
    assert.notStrictEqual(loaded, empty);
    I18n.setTimezone(previousZone === 'Asia/Tokyo' ? 'UTC' : 'Asia/Tokyo');
    const rezoned = provider.getAnalysis();
    assert.notStrictEqual(rezoned, loaded);
    setPricingBackend(previousPricing === 'anthropic' ? 'aws-bedrock-in-region' : 'anthropic');
    assert.notStrictEqual(provider.getAnalysis(), rezoned);
    provider.dispose();
    assert.equal(provider.analysisCache, undefined);
  } finally {
    I18n.setTimezone(previousZone);
    setPricingBackend(previousPricing);
  }
});
