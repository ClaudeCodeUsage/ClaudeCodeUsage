import { test } from 'node:test';
import * as assert from 'node:assert/strict';

import {
  buildApiHeatmapArtifact,
  normalizeApiHeatmapConfig,
} from '../apiHeatmap';
import { buildApiHeatmapDaily } from '../apiHeatmapDaily';
import {
  antigravityDailyPointsFromUsage,
  mergeCombinedDailyUsage,
} from '../combinedHeatmap';
import { renderCombinedHeatmapSvg } from '../combinedHeatmapSvg';
import { I18n } from '../i18n';
import { AntigravityDailyUsageView } from '../providers/antigravity/antigravityUsage';
import { CodexDailyUsageView } from '../providers/codex/codexUsage';
import { SupportedLanguage, UsageData } from '../types';

function emptyClaudeUsage(tokens: number): UsageData {
  return {
    totalInputTokens: tokens,
    totalOutputTokens: 0,
    totalCacheCreationTokens: 0,
    totalCacheReadTokens: 0,
    totalCost: 0,
    costBreakdown: { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 },
    messageCount: tokens > 0 ? 1 : 0,
    modelBreakdown: {},
  };
}

function makeCodexRow(day: string, input: number, output: number, usd = 1): CodexDailyUsageView {
  return {
    day,
    total: {
      processed: input + output,
      fresh: input + output,
      input,
      cachedInput: 0,
      output,
      reasoning: 0,
    },
    apiEquivalent: {
      equivalentUsd: usd,
      freshInputUsd: usd / 2,
      cachedInputUsd: 0,
      outputUsd: usd / 2,
      pricedTokens: input + output,
      totalTokens: input + output,
      pricingCoverage: 1,
    },
    threads: 1,
    childThreads: 0,
    approvalReviewerThreads: 0,
  };
}

function makeAgRow(
  day: string,
  input: number,
  output: number,
  usd: number | null,
): AntigravityDailyUsageView {
  const total = input + output;
  return {
    day,
    totals: {
      processed: total,
      fresh: total,
      input,
      cachedInput: 0,
      output,
      turns: 2,
      checkpoints: 0,
    },
    apiEquivalent: {
      equivalentUsd: usd ?? 0,
      freshInputUsd: usd ? usd / 2 : 0,
      cachedInputUsd: 0,
      outputUsd: usd ? usd / 2 : 0,
      pricedTokens: usd !== null ? total : 0,
      totalTokens: total,
      pricingCoverage: usd !== null ? 1 : 0,
    },
    models: {
      'gemini-2.5-pro': { inputTotal: input, outputTotal: output },
    },
  };
}

test('3-provider combined heatmap includes Antigravity while 2-provider merge preserves exact 2-provider shape', () => {
  const twoWay = mergeCombinedDailyUsage(
    [{ dateISO: '2026-11-29', data: emptyClaudeUsage(100) }].map((x) => ({ dateISO: x.dateISO, processed: x.data.totalInputTokens })),
    [{ dateISO: '2026-11-29', processed: 200 }],
  );
  assert.deepEqual(twoWay['2026-11-29'], {
    dateISO: '2026-11-29',
    claudeProcessed: 100,
    codexProcessed: 200,
    combinedProcessed: 300,
  });

  const agPoints = antigravityDailyPointsFromUsage([makeAgRow('2026-11-29', 300, 100, 1.5)]);
  const threeWay = mergeCombinedDailyUsage(
    [{ dateISO: '2026-11-29', processed: 100 }],
    [{ dateISO: '2026-11-29', processed: 200 }],
    agPoints,
  );
  assert.deepEqual(threeWay['2026-11-29'], {
    dateISO: '2026-11-29',
    claudeProcessed: 100,
    codexProcessed: 200,
    antigravityProcessed: 400,
    combinedProcessed: 700,
  });

  const svg = renderCombinedHeatmapSvg(threeWay, { range: '30d', endDateISO: '2026-11-29' });
  assert.match(svg, /Antigravity \(Beta\)/);
  assert.match(svg, /700/);
});

test('API heatmap supports antigravity, all, and preserves both backward compatibility and unpriced honesty', () => {
  const agUnpriced = makeAgRow('2026-11-29', 500, 100, null);
  const agPriced = makeAgRow('2026-11-28', 1000, 200, 2.4);
  const claudeRows = [{ date: '2026-11-29', data: emptyClaudeUsage(100) }];
  const codexRows = [makeCodexRow('2026-11-29', 200, 50, 0.5)];

  const bothConfig = normalizeApiHeatmapConfig({
    endDateISO: '2026-11-29',
    range: '30d',
    timezone: 'UTC',
    provider: 'both',
    metric: 'apiEquivalent',
    showAmounts: true,
  });
  const bothDaily = buildApiHeatmapDaily(claudeRows, codexRows, bothConfig, undefined, [agUnpriced]);
  assert.equal(bothDaily['2026-11-29'].antigravity, undefined);

  const agOnlyConfig = normalizeApiHeatmapConfig({
    endDateISO: '2026-11-29',
    range: '30d',
    timezone: 'UTC',
    provider: 'antigravity',
    metric: 'apiEquivalent',
    showAmounts: true,
  });
  const agDaily = buildApiHeatmapDaily([], [], agOnlyConfig, undefined, [agPriced, agUnpriced]);
  assert.equal(agDaily['2026-11-29'].antigravity?.pricingStatus, 'unpriced');
  assert.equal(agDaily['2026-11-28'].antigravity?.pricingStatus, 'complete');
  const agArtifact = buildApiHeatmapArtifact(agDaily, agOnlyConfig);
  assert.match(agArtifact.svg, /Antigravity \(Beta\)/);

  const allConfig = normalizeApiHeatmapConfig({
    endDateISO: '2026-11-29',
    range: '30d',
    timezone: 'UTC',
    provider: 'all',
    metric: 'apiEquivalent',
    showAmounts: true,
  });
  const allDaily = buildApiHeatmapDaily(claudeRows, codexRows, allConfig, undefined, [agPriced]);
  const allArtifact = buildApiHeatmapArtifact(allDaily, allConfig);
  assert.match(allArtifact.svg, /data-provider="claude"/);
  assert.match(allArtifact.svg, /data-provider="codex"/);
  assert.match(allArtifact.svg, /data-provider="antigravity"/);
});

test('all ten UI locales provide Antigravity view copy and Antigravity setting translations', () => {
  const original = I18n.getCurrentLanguage();
  const locales: SupportedLanguage[] = ['en', 'de-DE', 'zh-TW', 'zh-CN', 'ja', 'ko', 'pt-BR', 'id', 'tr', 'fr'];
  const settingKeys = [
    'antigravity.enabled',
    'antigravity.inferProjects',
    'antigravity.dataDirectory',
    'antigravity.fileWatchSeconds',
    'antigravity.quota.enabled',
    'antigravity.quota.cliPath',
    'antigravity.statusMetric',
    'customModelPricing',
  ];
  try {
    for (const locale of locales) {
      I18n.setLanguage(locale);
      const copy = I18n.t.providers.antigravity;
      assert.ok(copy.title.length > 0, `${locale} missing title`);
      assert.ok(copy.projectsUnattributedHint.length > 0, `${locale} missing projects hint`);
      assert.ok(copy.weeklyPoolDisclosure.length > 0, `${locale} missing weekly disclosure`);
      if (locale !== 'en') {
        assert.notEqual(copy.title, 'Antigravity Usage (Beta)', `${locale} should be localized`);
        for (const key of settingKeys) {
          const text = I18n.settingText(key);
          assert.ok(text.label && text.label.length > 0, `${locale} missing label for ${key}`);
          assert.ok(text.help && text.help.length > 0, `${locale} missing help for ${key}`);
        }
      }
    }
  } finally {
    I18n.setLanguage(original);
  }
});
