import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import { ClaudeDataLoader } from '../dataLoader';
import {
  claudeUsageDashboardSnapshot,
  createClaudeUsageIndex,
  updateClaudeUsageIndex,
} from '../claudeIncrementalIndex';
import {
  calculateCostBreakdown,
  calculateCostFromTokens,
  setPricingBackend,
} from '../pricing';

test('pricing multipliers apply fast (2x) and regional geo (1.1x) on Anthropic backend', () => {
  const previousBackend = 'anthropic';
  setPricingBackend('anthropic');
  const baseUsage = {
    input_tokens: 1_000_000,
    output_tokens: 1_000_000,
    cache_creation_input_tokens: 1_000_000,
    cache_read_input_tokens: 1_000_000,
    cache_creation: {
      ephemeral_5m_input_tokens: 400_000,
      ephemeral_1h_input_tokens: 600_000,
    },
  };
  const standardCost = calculateCostFromTokens(
    { ...baseUsage, speed: 'standard', inference_geo: 'global' },
    'claude-opus-5-5',
  );
  const fastCost = calculateCostFromTokens(
    { ...baseUsage, speed: 'fast', inference_geo: 'global' },
    'claude-opus-5-5',
  );
  const regionalCost = calculateCostFromTokens(
    { ...baseUsage, speed: 'standard', inference_geo: 'us' },
    'claude-opus-5-5',
  );
  const fastBreakdown = calculateCostBreakdown(
    { ...baseUsage, speed: 'fast', inference_geo: 'global' },
    'claude-opus-5-5',
  );
  assert.ok(Math.abs(fastCost - standardCost * 2) < 1e-9);
  assert.ok(Math.abs(regionalCost - standardCost * 1.1) < 1e-9);
  assert.ok(
    Math.abs(
      fastBreakdown.input +
        fastBreakdown.output +
        fastBreakdown.cacheWrite +
        fastBreakdown.cacheRead -
        fastCost,
    ) < 1e-9,
  );
  setPricingBackend(previousBackend);
});

test('Claude native JSONL fields maintain exact parity between ClaudeDataLoader and incremental index', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'ccu-claude-native-'));
  try {
    const projectDir = path.join(root, 'projects', '-tmp-demo');
    const sessionId = '11111111-1111-1111-1111-111111111111';
    const subDir = path.join(projectDir, sessionId, 'subagents');
    await mkdir(subDir, { recursive: true });

    const mainFile = path.join(projectDir, `${sessionId}.jsonl`);
    const subFile = path.join(subDir, 'agent-a1b2c3.jsonl');
    const subMeta = path.join(subDir, 'agent-a1b2c3.meta.json');

    await writeFile(
      subMeta,
      JSON.stringify({ agentType: 'Explore', description: 'Inspect modules' }),
      'utf8',
    );

    const t0 = '2026-11-30T10:00:00.000Z';
    const t1 = '2026-11-30T10:01:00.000Z';
    const t2 = '2026-11-30T10:02:00.000Z';
    const t3 = '2026-11-30T10:15:00.000Z';
    const tSub = '2026-11-30T10:03:00.000Z';

    const mainLines = [
      {
        type: 'user',
        timestamp: t0,
        cwd: '/tmp/demo',
        gitBranch: 'main',
        message: { role: 'user', content: 'Analyze cache and effort costs carefully.' },
      },
      {
        type: 'assistant',
        timestamp: t1,
        cwd: '/tmp/demo',
        gitBranch: 'main',
        requestId: 'req-1',
        effort: 'high',
        perTurnEffort: 'max',
        advisorModel: 'claude-opus-5-5',
        attributionSkill: 'deep-review',
        message: {
          id: 'msg-1',
          model: 'claude-sonnet-5-5',
          usage: {
            input_tokens: 1_000,
            output_tokens: 5_000,
            cache_creation_input_tokens: 30_000,
            cache_read_input_tokens: 20_000,
            cache_creation: {
              ephemeral_5m_input_tokens: 10_000,
              ephemeral_1h_input_tokens: 20_000,
            },
            output_tokens_details: {
              thinking_tokens: 3_500,
            },
            speed: 'standard',
            inference_geo: 'global',
          },
        },
      },
      {
        type: 'system',
        subtype: 'compact_boundary',
        timestamp: t2,
        compactMetadata: {
          trigger: 'auto',
          preTokens: 200_000,
          postTokens: 25_000,
          cumulativeDroppedTokens: 175_000,
          durationMs: 42,
        },
      },
      {
        type: 'assistant',
        timestamp: t3,
        cwd: '/tmp/demo',
        gitBranch: 'main',
        requestId: 'req-2',
        effort: 'xhigh',
        message: {
          id: 'msg-2',
          model: 'claude-opus-5-5',
          usage: {
            input_tokens: 2_000,
            output_tokens: 4_000,
            cache_creation_input_tokens: 100_000,
            cache_read_input_tokens: 0,
            cache_creation: {
              ephemeral_5m_input_tokens: 0,
              ephemeral_1h_input_tokens: 100_000,
            },
            output_tokens_details: {
              thinking_tokens: 2_500,
            },
            speed: 'fast',
            inference_geo: 'us',
          },
        },
      },
      {
        type: 'cost-state',
        sessionId,
        totalAPIDuration: 45_000,
        totalAPIDurationWithoutRetries: 42_000,
        totalToolDuration: 12_500,
        totalLinesAdded: 120,
        totalLinesRemoved: 35,
        totalDuration: 180_000,
        totalCostUSD: 4.5,
      },
    ];
    await writeFile(mainFile, mainLines.map((l) => JSON.stringify(l)).join('\n') + '\n', 'utf8');

    const subLines = [
      {
        type: 'user',
        timestamp: tSub,
        isSidechain: true,
        agentId: 'a1b2c3',
        sessionId,
        message: { role: 'user', content: 'Scan src directory for entrypoints.' },
      },
      {
        type: 'assistant',
        timestamp: tSub,
        isSidechain: true,
        agentId: 'a1b2c3',
        sessionId,
        requestId: 'req-sub-1',
        effort: 'medium',
        message: {
          id: 'msg-sub-1',
          model: 'claude-haiku-5-5',
          usage: {
            input_tokens: 500,
            output_tokens: 1_200,
            cache_creation_input_tokens: 5_000,
            cache_read_input_tokens: 15_000,
            cache_creation: {
              ephemeral_5m_input_tokens: 5_000,
              ephemeral_1h_input_tokens: 0,
            },
            output_tokens_details: {
              thinking_tokens: 400,
            },
          },
        },
      },
    ];
    await writeFile(subFile, subLines.map((l) => JSON.stringify(l)).join('\n') + '\n', 'utf8');

    const full = await ClaudeDataLoader.loadUsageRecords(root, { analyzeContent: false });
    const inc = await updateClaudeUsageIndex(createClaudeUsageIndex(), root, { analyzeContent: false });
    const snap = claudeUsageDashboardSnapshot(inc.index, { projectGroupingMode: 'flat' });

    assert.equal(inc.records.length, full.records.length);

    const fullAll = ClaudeDataLoader.getAllTimeData(full.records);
    assert.deepEqual(snap.allTime, fullAll);
    assert.equal(snap.allTime.totalThinkingTokens, 6_400);
    assert.equal(snap.allTime.exactThinkingRecords, 3);
    assert.ok((snap.allTime.thinkingCost ?? 0) > 0);
    assert.equal(snap.allTime.cacheWriteSplit?.tokens5m, 15_000);
    assert.equal(snap.allTime.cacheWriteSplit?.tokens1h, 120_000);
    assert.ok((snap.allTime.cacheWriteSplit?.cost1h ?? 0) > (snap.allTime.cacheWriteSplit?.cost5m ?? 0));
    assert.equal(snap.allTime.effortBreakdown?.max?.count, 1);
    assert.equal(snap.allTime.effortBreakdown?.xhigh?.count, 1);
    assert.equal(snap.allTime.effortBreakdown?.medium?.count, 1);
    assert.equal(snap.allTime.advisorInvocations?.['claude-opus-5-5'], 1);
    assert.equal(snap.allTime.fastModeTurns, 1);
    assert.equal(snap.allTime.regionalGeoTurns, 1);

    const fullSessions = ClaudeDataLoader.getSessionBreakdown(full.records);
    assert.equal(snap.sessions.length, 1);
    assert.deepEqual(snap.sessions, fullSessions);

    const sess = snap.sessions[0];
    assert.equal(sess.costState?.totalAPIDuration, 45_000);
    assert.equal(sess.costState?.totalToolDuration, 12_500);
    assert.equal(sess.costState?.totalLinesAdded, 120);
    assert.equal(sess.costState?.totalLinesRemoved, 35);
    assert.equal(sess.compactCount, 1);
    assert.equal(sess.compactDroppedTokens, 175_000);
    assert.equal(sess.subagents?.length, 1);
    assert.equal(sess.subagents?.[0].agentType, 'Explore');
    assert.equal(sess.mainData?.modelBreakdown['claude-sonnet-5-5']?.count, 1);

    const fullProjects = ClaudeDataLoader.getProjectBreakdown(full.records, undefined, 'flat');
    assert.deepEqual(snap.projects, fullProjects);
    assert.equal(snap.projects[0]?.costState?.totalAPIDuration, 45_000);
    assert.equal(snap.projects[0]?.costState?.totalLinesAdded, 120);

    const fullCostliest = ClaudeDataLoader.getCostliestMessages(full.records, 10);
    assert.deepEqual(snap.costliestMessages, fullCostliest);
    const topMsg = snap.costliestMessages[0];
    assert.equal(topMsg.afterCompact, true);
    assert.equal(topMsg.effort, 'xhigh');
    assert.equal(topMsg.speed, 'fast');
    assert.equal(topMsg.inferenceGeo, 'us');
    assert.equal(topMsg.thinkingTokens, 2_500);
    assert.ok(topMsg.causes?.includes('post-compact-rebuild'));
    assert.ok(topMsg.causes?.includes('cache-1h-write'));
    assert.ok(topMsg.causes?.includes('fast-mode'));
    assert.ok(topMsg.causes?.includes('high-effort'));
  } finally {
    await rm(root, { recursive: true, force: true });
  }
});
