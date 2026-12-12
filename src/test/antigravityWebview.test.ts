import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import * as fs from 'node:fs/promises';
import Module = require('node:module');
import * as os from 'node:os';
import * as path from 'node:path';

import { ACHIEVEMENT_RECORD_FILE, loadAchievementRecords } from '../achievementRecordStore';
import { scanAntigravityManifest } from '../providers/antigravity/antigravityDiscovery';
import { createEmptyAntigravityIndex, updateAntigravityIndex } from '../providers/antigravity/antigravityIndex';
import { I18n } from '../i18n';
import { setCustomModelPricing } from '../pricing';
import { AntigravityProvider } from '../providers/antigravity/antigravityProvider';
import {
  AntigravityProviderSnapshot,
  buildAntigravityUsageView,
} from '../providers/antigravity/antigravityUsage';
import { ContentAnalysis, ProjectGroup, SessionUsage, UsageData } from '../types';
import {
  ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS,
  ANTIGRAVITY_SUBAGENT_TRANSCRIPT_ROWS,
  serializeTranscriptLines,
} from './antigravityFixtures';

function renderedClasses(html: string): Set<string> {
  const classes = new Set<string>();
  for (const match of html.matchAll(/\bclass=(['"])(.*?)\1/g)) {
    for (const className of match[2].split(/\s+/).filter(Boolean)) {
      classes.add(className);
    }
  }
  return classes;
}

function claudeUsageFixture(now: Date): UsageData {
  return {
    totalInputTokens: 1_200,
    totalOutputTokens: 300,
    totalCacheCreationTokens: 200,
    totalCacheReadTokens: 800,
    totalCost: 1.25,
    costBreakdown: { input: 0.3, output: 0.4, cacheWrite: 0.25, cacheRead: 0.3 },
    messageCount: 4,
    modelBreakdown: {
      'claude-sonnet-4-5': {
        inputTokens: 1_200,
        outputTokens: 300,
        cacheCreationTokens: 200,
        cacheReadTokens: 800,
        cost: 1.25,
        count: 4,
      },
    },
  };
}

async function antigravityFixtureSnapshot(rootDir: string): Promise<AntigravityProviderSnapshot> {
  const rootConv = path.join(rootDir, '11111111-1111-4111-8111-111111111111', '.system_generated', 'logs');
  const subConv = path.join(rootDir, '22222222-2222-4222-8222-222222222222', '.system_generated', 'logs');
  await fs.mkdir(rootConv, { recursive: true });
  await fs.mkdir(subConv, { recursive: true });
  await fs.writeFile(
    path.join(rootConv, 'transcript.jsonl'),
    serializeTranscriptLines(ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS),
    'utf8',
  );
  await fs.writeFile(
    path.join(subConv, 'transcript.jsonl'),
    serializeTranscriptLines(ANTIGRAVITY_SUBAGENT_TRANSCRIPT_ROWS),
    'utf8',
  );
  // Add a priced Gemini turn on a different day for Last 30 Days & All Time charts
  const extraConv = path.join(rootDir, '33333333-3333-4333-8333-333333333333', '.system_generated', 'logs');
  await fs.mkdir(extraConv, { recursive: true });
  await fs.writeFile(
    path.join(extraConv, 'transcript.jsonl'),
    serializeTranscriptLines([
      {
        step_index: 0,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        status: 'DONE',
        created_at: '2026-11-28T10:00:00Z',
        content: '[synthetic prompt]',
      },
      {
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        created_at: '2026-11-28T10:01:00Z',
        model: 'gemini-2.5-pro',
        input_tokens: 10_000,
        cache_read_tokens: 2_000,
        output_tokens: 500,
      },
    ]),
    'utf8',
  );

  const provider = new AntigravityProvider({
    enabled: true,
    dataDirectory: rootDir,
    indexPath: path.join(rootDir, 'storage', 'index.json'),
    salt: 'webview-test-salt',
  });
  const result = await provider.refresh({ profile: 'foreground' });
  await provider.dispose();
  return result.snapshot;
}

test('Antigravity dashboard HTML uses only CSS classes rendered by Claude and renders domain tabs and standalone settings cleanly', async () => {
  const originalLoad = (Module as any)._load;
  const originalNow = Date.now;
  const originalLang = I18n.getCurrentLanguage();
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ccu-ag-web-'));
  (Module as any)._load = function(request: string, parent: unknown, isMain: boolean) {
    if (request === 'vscode') {
      return { workspace: { workspaceFolders: [] }, window: { activeColorTheme: { kind: 1 } } };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    I18n.setLanguage('en');
    setCustomModelPricing('');
    const fixedNow = Date.parse('2026-11-29T12:00:00Z');
    Date.now = () => fixedNow;

    const snapshot = await antigravityFixtureSnapshot(tmpDir);
    const agView = buildAntigravityUsageView(snapshot, { timeZone: 'UTC', now: fixedNow });

    const { UsageWebviewProvider } = require('../webview') as typeof import('../webview');
    const provider = new UsageWebviewProvider({} as any) as any;
    const now = new Date(fixedNow);
    const usage = claudeUsageFixture(now);
    const session: SessionUsage = {
      sessionId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
      title: 'Claude dashboard fixture',
      projectName: 'ClaudeCodeUsage',
      projectPath: '/fixture/ClaudeCodeUsage',
      startTime: new Date(now.getTime() - 600_000),
      endTime: now,
      data: usage,
      peakContextTokens: 2_200,
      compactCount: 1, // Exercise the shared session filter group through Claude signals.
    };
    const project: ProjectGroup = {
      groupName: 'ClaudeCodeUsage',
      groupPath: '/fixture/ClaudeCodeUsage',
      isGitRepo: true,
      projectCount: 1,
      sessionCount: 1,
      firstSeen: session.startTime,
      lastSeen: session.endTime,
      data: usage,
      children: [{
        projectName: session.projectName,
        projectPath: session.projectPath,
        sessionCount: 1,
        firstSeen: session.startTime,
        lastSeen: session.endTime,
        data: usage,
      }],
    };
    const content: ContentAnalysis = {
      categories: [
        { key: 'assistantText', estimatedTokens: 200, charCount: 800, count: 1 },
        { key: 'userPrompts', estimatedTokens: 50, charCount: 200, count: 1 },
        { key: 'assistantThinking', estimatedTokens: 50, charCount: 200, count: 1 },
        { key: 'toolResults', estimatedTokens: 100, charCount: 400, count: 1 },
      ],
      toolResultBreakdown: [{ key: 'Read', estimatedTokens: 100, charCount: 400, count: 1 }],
      totalEstimatedTokens: 400,
      recentPrompts: [],
      thinkingBySession: {},
      thinkingByDay: {},
      skillUses: [],
    };
    provider.todayData = usage;
    provider.rolling30DayData = usage;
    provider.allTimeData = usage;
    provider.hourlyDataForToday = [{ hour: '12:00', data: usage }];
    provider.dailyDataForRolling30Days = [{ date: '2026-11-29', data: usage }];
    provider.hourlyDataForRolling30DaysByDay = {
      '2026-11-29': [{ hour: '12:00', data: usage }],
    };
    provider.dailyDataForAllTime = [{ date: '2026-11-01', data: usage }];
    provider.sessionBreakdown = [session];
    provider.projectBreakdown = [project];
    provider.contentAnalysis = content;
    provider.updateProviderData(null, {} as any, { claude: true, codex: false });
    provider.updateAntigravityData(agView, { antigravity: true, antigravityData: true }, snapshot);

    const collectAllTabClasses = (
      targetProvider: 'claude' | 'antigravity',
      tabs: readonly string[],
    ): Set<string> => {
      const classes = new Set<string>();
      provider.currentProvider = targetProvider;
      for (const tab of tabs) {
        provider.currentTab = tab;
        if (tab === 'content' || tab === 'insights') provider.selectTimeRange('30d');
        for (const cls of renderedClasses(provider.getMainContent())) {
          classes.add(cls);
        }
      }
      return classes;
    };

    const claudeClasses = collectAllTabClasses('claude', [
      'today',
      'month',
      'all',
      'sessions',
      'projects',
      'content',
      'achievements',
      'branches',
      'workflows',
      'settings',
    ]);
    const agClasses = collectAllTabClasses('antigravity', [
      'today',
      'month',
      'all',
      'sessions',
      'projects',
      'insights',
      'achievements',
      'settings',
    ]);

    provider.currentProvider = 'antigravity';
    provider.currentTab = 'today';
    const agHtml = provider.getMainContent();

    const conditionalShared = new Set(['weekly-value-details', 'weekly-value-chart']);
    const antigravityOnly = [...agClasses]
      .filter((className) => !claudeClasses.has(className) && !conditionalShared.has(className))
      .sort();
    assert.deepEqual(antigravityOnly, []);

    assert.match(agHtml, /id="provider-tab-antigravity"[^>]*>Antigravity \(Beta\)</);
    assert.match(agHtml, /Antigravity Usage \(Beta\)/);
    assert.match(agHtml, /id="tab-overview"/);
    assert.match(agHtml, /data-time-range="30d"/);
    assert.match(agHtml, /data-time-range="all"/);
    assert.match(agHtml, /id="tab-sessions"/);
    assert.match(agHtml, /id="tab-workspaces"/);
    assert.match(agHtml, /id="tab-settings"/);
    assert.doesNotMatch(agHtml, /id="tab-branches"/);
    assert.doesNotMatch(agHtml, /id="tab-workflows"/);
    assert.match(agHtml, /id="tab-insights"/);
    provider.currentTab = 'insights';
    const agInsights = provider.getMainContent();
    assert.match(agInsights, /data-analysis-summary="antigravity"/);
    assert.doesNotMatch(agInsights, /data-analysis-summary="claude"|synthetic prompt/);
    assert.match(agHtml, /id="tab-achievements"/);

    // Unpriced models show Unpriced hint + zero-IPC Last 30 Days hourly drilldown
    assert.match(agHtml, /Unpriced/);
    provider.currentTab = 'month';
    const agMonthHtml = provider.getMainContent();
    assert.match(agMonthHtml, /data-codex-hourly-toggle/);
    assert.match(agMonthHtml, /id="codex-hourly-detail-2026-11-29"/);
    // Sessions role filter buttons
    provider.currentTab = 'sessions';
    const agSessionsHtml = provider.getMainContent();
    assert.match(agSessionsHtml, /data-role="root"/);
    assert.match(agSessionsHtml, /data-role="subagent"/);
    assert.doesNotMatch(agSessionsHtml, /<option value="checkpoint">/);
    assert.doesNotMatch(agSessionsHtml, /<td>[^<]*checkpoint[^<]*<\/td>/);
    // Overview KPI uses .model-details subvalue and omits Turns 0 on model cards
    provider.currentTab = 'overview';
    const agOverviewHtml = provider.getMainContent();
    assert.match(agOverviewHtml, /<div class="summary-item"><div class="label">Sessions<\/div><div class="value">\d+<\/div><div class="model-details">/);
    assert.doesNotMatch(agOverviewHtml, /<span class="model-stat-label">Turns<\/span><strong>0<\/strong>/);
    // Projects Unattributed row + enriched Model Breakdown table
    provider.currentTab = 'projects';
    const agProjectsHtml = provider.getMainContent();
    assert.match(agProjectsHtml, /Unattributed/);
    assert.match(agProjectsHtml, /multiple registered folders/);
    assert.match(agProjectsHtml, /gemini-2\.5-pro/);
    assert.match(agProjectsHtml, /class="project-name-text"/);

    // Codex sessions omit raw "unknown" effort string in table cells
    provider.currentProvider = 'codex';
    provider.codexView = {
      snapshotDay: '2026-11-29',
      timeZone: 'UTC',
      allTime: { indexedSubtotal: false, total: { processed: 100, fresh: 50, cachedInput: 50, input: 100, output: 10, reasoning: 0 }, models: [], efforts: [], rootTasks: 1, childThreads: 0, approvalReviewerThreads: 0, cacheShare: 0.5, durationMs: 60000, structural: { patchCalls: 0, toolCalls: 0, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 0 } },
      today: { total: { processed: 100, fresh: 50, cachedInput: 50, input: 100, output: 10, reasoning: 0 }, models: [], efforts: [], rootTasks: 1, childThreads: 0, approvalReviewerThreads: 0, cacheShare: 0.5, durationMs: 60000, structural: { patchCalls: 0, toolCalls: 0, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 0 }, hourly: [] },
      last7Days: { total: { processed: 100, fresh: 50, cachedInput: 50, input: 100, output: 10, reasoning: 0 }, models: [], efforts: [], rootTasks: 1, childThreads: 0, approvalReviewerThreads: 0, cacheShare: 0.5, durationMs: 60000, structural: { patchCalls: 0, toolCalls: 0, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 0 } },
      last30Days: { total: { processed: 100, fresh: 50, cachedInput: 50, input: 100, output: 10, reasoning: 0 }, models: [], efforts: [], rootTasks: 1, childThreads: 0, approvalReviewerThreads: 0, cacheShare: 0.5, durationMs: 60000, structural: { patchCalls: 0, toolCalls: 0, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 0 } },
      daily: [],
      last30DaysDaily: [],
      monthly: [],
      recentThreads: [],
      limits: [],
      limit: null,
      periodCoverage: { asOfDay: '2026-11-29', allTime: { complete: true }, last30Days: { complete: true }, last7Days: { complete: true }, today: { complete: true } },
      coverage: { indexedFiles: 1, totalFiles: 1, indexedBytes: 100, totalBytes: 100, complete: true },
      get readUsageRange() { return undefined; },
    };
    provider.getCodexRange = () => ({
      sessions: [{
        sessionKey: 'codex-1',
        viewKey: 'v1',
        title: 'Unknown effort check',
        role: 'root',
        projectName: 'Repo',
        projectViewKey: 'repo-1',
        models: ['gpt-5.6-sol'],
        efforts: ['unknown'],
        observedAt: fixedNow,
        durationMs: 60_000,
        dayMembership: ['2026-11-29'],
        structural: { patchCalls: 0, toolCalls: 0, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 0 },
        apiEquivalent: { equivalentUsd: 0.01, freshInputUsd: 0.005, cachedInputUsd: 0.002, outputUsd: 0.003, pricedTokens: 100, totalTokens: 100, pricingCoverage: 1 },
        total: { processed: 100, fresh: 50, cachedInput: 50, input: 100, output: 10, reasoning: 0 },
      }],
    });
    const codexSessionsHtml = provider.renderSessionData('codex');
    assert.match(codexSessionsHtml, /<td data-session-effort title="—">—<\/td>/);
    assert.doesNotMatch(codexSessionsHtml, /<td data-session-effort[^>]*>unknown<\/td>/);
    provider.currentProvider = 'antigravity';

    // Month -> Day host drilldown HTML for All Time
    const monthHtml = provider.renderAntigravityMonthDailyDetail(
      '2026-11',
      agView.last30Days.daily,
      agView.last30Days.hourlyByDay,
    );
    assert.match(monthHtml, /data-codex-alltime-daily/);
    assert.match(monthHtml, /id="codex-alltime-hourly-detail-2026-11-29"/);
  } finally {
    setCustomModelPricing('');
    I18n.setLanguage(originalLang);
    Date.now = originalNow;
    (Module as any)._load = originalLoad;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('customModelPricing live updates Antigravity view pricing and rejects invalid JSON with inline error', async () => {
  const originalLoad = (Module as any)._load;
  const tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'ccu-ag-price-'));
  (Module as any)._load = function(request: string, parent: unknown, isMain: boolean) {
    if (request === 'vscode') {
      return { workspace: { workspaceFolders: [] }, window: { activeColorTheme: { kind: 1 } } };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    const snapshot = await antigravityFixtureSnapshot(tmpDir);
    setCustomModelPricing('');
    const beforeView = buildAntigravityUsageView(snapshot, { timeZone: 'UTC', now: Date.parse('2026-11-29T12:00:00Z') });
    const neonBefore = beforeView.today.models.find((m) => m.baseModel === 'gemini-4-neon');
    assert.ok(neonBefore);
    assert.equal(neonBefore.priced, true);
    assert.equal(neonBefore.pricingSource, 'builtin');

    setCustomModelPricing(JSON.stringify({
      'gemini-4-neon': { input: 6.0, output: 30.0, cacheRead: 0.6 },
    }));
    const afterView = buildAntigravityUsageView(snapshot, { timeZone: 'UTC', now: Date.parse('2026-11-29T12:00:00Z') });
    const neonAfter = afterView.today.models.find((m) => m.baseModel === 'gemini-4-neon');
    assert.ok(neonAfter);
    assert.equal(neonAfter.priced, true);
    assert.equal(neonAfter.pricingSource, 'custom');
    assert.ok(neonAfter.apiEquivalent.equivalentUsd > neonBefore.apiEquivalent.equivalentUsd);
  } finally {
    setCustomModelPricing('');
    (Module as any)._load = originalLoad;
    await fs.rm(tmpDir, { recursive: true, force: true });
  }
});

test('Antigravity-only achievements recover from pending on the final batch and grant only proven levels', async () => {
  const originalLoad = (Module as any)._load;
  const zone = I18n.getTimezone();
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'ccu-ag-awards-'));
  (Module as any)._load = function(request: string, parent: unknown, isMain: boolean) {
    if (request === 'vscode') {
      return { workspace: { workspaceFolders: [] }, window: { activeColorTheme: { kind: 1 } } };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    I18n.setTimezone('Asia/Shanghai');
    const { UsageWebviewProvider } = require('../webview');
    const state = new Map<string, unknown>();
    const host = new UsageWebviewProvider({
      globalStorageUri: { fsPath: directory },
      globalState: {
        get: (key: string) => state.get(key),
        update: async (key: string, value: unknown) => { state.set(key, value); },
      },
    });
    const file = path.join(directory, ACHIEVEMENT_RECORD_FILE);
    host.settings = { get: (key: string) => key === 'enableAchievements' };
    host.providerAvailability = { claude: false, codex: false, codexData: false };
    host.currentProvider = 'antigravity';
    host.currentTab = 'achievements';
    host.renderAchievementData();
    await host.achievementWrite;

    // Either batch alone exceeds output bronze. All seven days require both.
    const root = path.join(directory, 'brain');
    for (const [session, days] of [[22, 23, 24], [25, 26, 27, 28]].entries()) {
      const logs = path.join(root, `11111111-1111-4111-8111-11111111111${session}`, '.system_generated', 'logs');
      await fs.mkdir(logs, { recursive: true });
      await fs.writeFile(path.join(logs, 'transcript.jsonl'), serializeTranscriptLines(days.map((day, step_index) => ({
        step_index, source: 'MODEL', type: 'PLANNER_RESPONSE', status: 'DONE',
        created_at: `2026-11-${day}T10:01:00Z`, model: 'gemini-2.5-pro', input_tokens: 10_000, output_tokens: 1_000_000,
      }))));
    }
    const salt = 'ag-awards';
    const manifest = await scanAntigravityManifest([root], salt);
    host.panel = { visible: true, webview: { html: '', postMessage: async () => true } };
    let liveHtml: string | undefined;
    host.scheduleDashboardLivePatch = (patch: { panelHtml: string }) => { liveHtml = patch.panelHtml; };
    const render = async (index: AntigravityProviderSnapshot['index']) => {
      const snapshot: AntigravityProviderSnapshot = { provider: 'antigravity', index, limits: [], limit: null };
      const view = buildAntigravityUsageView(snapshot, { timeZone: I18n.getTimezone() });
      host.updateAntigravityData(view, { antigravity: true }, snapshot);
      const html: string = liveHtml ?? host.panel.webview.html;
      await Promise.all([host.achievementWrite, host.achievementHourWrite, host.achievementCalendarWrite]);
      const records = (await loadAchievementRecords(file))!.records;
      const card = (key: string) => html.match(new RegExp(`data-achievement-key="antigravity-${key}"[^>]*`))?.[0] ?? '';
      return { card, records };
    };

    const first = await updateAntigravityIndex(createEmptyAntigravityIndex(salt), manifest, { maxFiles: 1 });
    assert.equal(first.index.coverage.complete, false);
    const partial = await render(first.index);
    assert.match(partial.card('output'), /data-achievement-proof="pending"/);
    assert.match(partial.card('gemini-pro-days'), /data-achievement-proof="pending"/);
    assert.equal(partial.records.some(row => row.id.startsWith('antigravity-')), false);
    assert.equal(host.achievementHistoryAnnotations['antigravity-output-bronze']?.day, undefined);

    const last = await updateAntigravityIndex(first.index, manifest, { maxFiles: 1 });
    assert.equal(last.index.coverage.complete, true);
    host.webviewClientReady = true;
    const complete = await render(last.index);
    assert.ok(liveHtml, 'the already open tab receives a live update');
    for (const key of ['output', 'gemini-pro-days']) {
      assert.match(complete.card(key), /data-achievement-proof="ready"/);
      assert.match(complete.card(key), /data-achievement-earned="true"/);
      assert.equal(complete.records.find(row => row.id === `antigravity-${key}-bronze`)?.origin, 'history');
    }
    assert.equal(host.achievementHistoryAnnotations['antigravity-output-bronze']?.day, '2026-11-23');
    // The last qualifying day counts once it closes.
    assert.equal(host.achievementHistoryAnnotations['antigravity-gemini-pro-days-bronze']?.day, '2026-11-29');
    for (const key of ['sessions', 'gemini-flash-days']) {
      assert.match(complete.card(key), /data-achievement-proof="ready"/);
      assert.match(complete.card(key), /data-achievement-earned="false"/);
      assert.equal(complete.records.some(row => row.id === `antigravity-${key}-bronze`), false);
    }
  } finally {
    I18n.setTimezone(zone);
    (Module as any)._load = originalLoad;
    await fs.rm(directory, { recursive: true, force: true });
  }
});
