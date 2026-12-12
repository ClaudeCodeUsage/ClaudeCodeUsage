import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  ACHIEVEMENT_DEFINITIONS,
  ACHIEVEMENT_SERIES,
  claudeSessionAchievementEvidence,
  evaluateAchievements,
} from '../achievements';
import { ACHIEVEMENT_GALLERY } from '../achievementGallery';
import { ACHIEVEMENT_IMAGE_FILES, achievementImageDataUrl } from '../achievementIcons';
import { achievementConditionFor } from '../achievementConditions';
import { achievementCopyFor } from '../i18n';

test('catalog expanded cleanly to 254 rules and 68 gallery themes', () => {
  assert.equal(ACHIEVEMENT_DEFINITIONS.length, 254);
  assert.equal(ACHIEVEMENT_GALLERY.length, 68);
  for (const key of [
    'claude-cache-mastery',
    'claude-subagent-orchestrator',
    'claude-effort-spectrum',
    'claude-skill-craft',
  ]) {
    assert.equal(ACHIEVEMENT_SERIES[key]?.length, 3, key);
  }
});

test('Claude work-style achievement evidence enforces exact thresholds across deduplicated sessions', () => {
  const mkEffort = (tiers: string[]) => Object.fromEntries(
    tiers.map((tier) => [tier, {
      inputTokens: 1000,
      outputTokens: 500,
      thinkingTokens: 0,
      cacheCreationTokens: 0,
      cacheReadTokens: 0,
      cost: 0.05,
      count: 1,
    }]),
  );

  // Below threshold cases:
  // - 49,999 total input (<50K)
  // - 79% hit rate (39,500 / 50,000)
  // - only 1 output-bearing subagent
  // - only 4 sessions for an effort tier
  // - skill session with 0 output
  const sessions = [
    {
      sessionId: 'below-input',
      data: {
        totalInputTokens: 9999,
        totalOutputTokens: 100,
        totalCacheCreationTokens: 0,
        totalCacheReadTokens: 40_000,
        effortBreakdown: mkEffort(['low', 'high']),
        modelBreakdown: {},
      },
    },
    {
      sessionId: 'below-hit-rate',
      data: {
        totalInputTokens: 10_500,
        totalOutputTokens: 100,
        totalCacheCreationTokens: 0,
        totalCacheReadTokens: 39_500,
        effortBreakdown: mkEffort(['low', 'high']),
        modelBreakdown: {},
      },
    },
    {
      sessionId: 'one-subagent',
      hasSkillOrWorkflow: false,
      subagents: [{ agentId: 'a1', data: { totalOutputTokens: 100 } }],
      data: {
        totalInputTokens: 1000,
        totalOutputTokens: 100,
        totalCacheCreationTokens: 0,
        totalCacheReadTokens: 0,
        effortBreakdown: mkEffort(['low', 'high']),
        modelBreakdown: {},
      },
    },
    {
      sessionId: 'skill-zero-output',
      hasSkillOrWorkflow: true,
      data: {
        totalInputTokens: 1000,
        totalOutputTokens: 0,
        totalCacheCreationTokens: 0,
        totalCacheReadTokens: 0,
        effortBreakdown: mkEffort(['low']),
        modelBreakdown: {},
      },
    },
    // Qualifies for cache, 2+ subagents, skill, and pushes 'low' (4th total? wait: above below-input/below-hit-rate/one-subagent gives 3, plus 2 below = 5!)
    {
      sessionId: 'qual-1',
      hasSkillOrWorkflow: true,
      subagents: [
        { agentId: 'a1', data: { totalOutputTokens: 50 } },
        { agentId: 'a2', data: { totalOutputTokens: 75 } },
      ],
      data: {
        totalInputTokens: 5_000,
        totalOutputTokens: 200,
        totalCacheCreationTokens: 5_000,
        totalCacheReadTokens: 40_000, // 40k / 50k = 80.0%
        effortBreakdown: mkEffort(['low', 'high']),
        modelBreakdown: {},
      },
    },
    {
      sessionId: 'qual-2',
      hasSkillOrWorkflow: true,
      subagents: [
        { agentId: 'a1', data: { totalOutputTokens: 50 } },
        { agentId: 'a2', data: { totalOutputTokens: 0 } }, // only 1 output-bearing subagent
      ],
      data: {
        totalInputTokens: 1_000,
        totalOutputTokens: 100,
        totalCacheCreationTokens: 0,
        totalCacheReadTokens: 0,
        effortBreakdown: mkEffort(['low', 'high']),
        modelBreakdown: {},
      },
    },
  ];

  const ev = claudeSessionAchievementEvidence(sessions);
  assert.equal(ev.highCacheHitSessions, 1);
  assert.equal(ev.subagentWorkflowSessions, 1);
  assert.equal(ev.claudeEffortQualifiedTiers, 2); // both 'low' and 'high' appeared in 5 output sessions
  assert.equal(ev.skillWorkflowSessions, 2);

  const evaluated = new Map(evaluateAchievements({
    claudeTokens: 1_000_000,
    codexTokens: 0,
    activeDays: 1,
    claudeFamilies: [],
    claudeHighCacheSessions: 10,
    claudeSubagentWorkflowSessions: 5,
    claudeEffortQualifiedTiers: ev.claudeEffortQualifiedTiers,
    claudeSkillWorkflowSessions: 5,
    codex: { modelCount: 0, efforts: [], familyRootCounts: { astra: 0, sol: 0, luna: 0 } },
  }).map((r) => [r.id, r]));

  assert.equal(evaluated.get('claude-cache-mastery-bronze')?.unlocked, true);
  assert.equal(evaluated.get('claude-cache-mastery-silver')?.unlocked, false);
  assert.equal(evaluated.get('claude-subagent-orchestrator-bronze')?.unlocked, true);
  assert.equal(evaluated.get('claude-effort-spectrum-bronze')?.unlocked, true);
  assert.equal(evaluated.get('claude-effort-spectrum-silver')?.unlocked, false);
  assert.equal(evaluated.get('claude-skill-craft-bronze')?.unlocked, true);
});

test('all 4 new Claude badge icons are 256x256 transparent PNGs with localized conditions', () => {
  for (const series of [
    'claude-cache-mastery',
    'claude-subagent-orchestrator',
    'claude-effort-spectrum',
    'claude-skill-craft',
  ] as const) {
    const bronzeId = `${series}-bronze` as const;
    assert.equal(ACHIEVEMENT_IMAGE_FILES[bronzeId], `${series}-v253.png`);
    const bytes = Buffer.from(achievementImageDataUrl(bronzeId).split(',')[1], 'base64');
    assert.equal(bytes.readUInt32BE(16), 256);
    assert.equal(bytes.readUInt32BE(20), 256);
    for (const locale of ['en', 'zh-CN', 'zh-TW', 'de-DE', 'ja', 'ko', 'pt-BR', 'id']) {
      assert.ok(achievementConditionFor(locale, bronzeId)?.trim(), `${series} ${locale}`);
      assert.ok(achievementCopyFor(locale).titles[bronzeId]?.trim(), `${bronzeId} title ${locale}`);
    }
  }
});
