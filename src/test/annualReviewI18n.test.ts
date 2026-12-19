import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { test } from 'node:test';

import { type AnnualReviewCopy, getLoadedLocales, I18n, SUPPORTED_LANGUAGES } from '../i18n';
import type { SupportedLanguage } from '../types';

const titles: Record<SupportedLanguage, string> = {
  en: 'Annual Review',
  'de-DE': 'Jahresrückblick',
  'zh-TW': '年度報告',
  'zh-CN': '年度报告',
  ja: '年間レポート',
  ko: '연간 보고서',
  'pt-BR': 'Retrospectiva anual',
  id: 'Ulasan Tahunan',
  tr: 'Yıllık Özet',
  fr: 'Bilan annuel',
};

const fields: (keyof AnnualReviewCopy)[] = [
  'title', 'tagline', 'year', 'through', 'yearToDate', 'partial', 'local', 'empty', 'failed',
  'retry', 'close', 'next', 'previous', 'preview', 'save', 'saving', 'saved', 'saveFailed',
  'stale', 'privacy', 'opening', 'activeDays', 'activeMonths', 'tools', 'rhythm', 'change',
  'firstHalf', 'secondHalf', 'byDays', 'sameDay', 'sameDayHint', 'union', 'progress',
  'rebuilding', 'removed', 'sourceChanged', 'cancelled', 'busy', 'explore', 'backToRhythm', 'observedDates', 'includePeaks', 'peakMonths', 'oneDay', 'allMonths',
  'tokensProcessed', 'cacheHit', 'cacheShort', 'cacheEfficiency', 'cachedInput', 'freshInput', 'outputTokens',
  'apiEquivalentEst', 'apiEquivalentShort', 'estimateNotBilled', 'partialPricing', 'bestStreak', 'sameDayShort',
  'toolSplit', 'tokenComposition', 'modelJourney', 'topModels', 'workflowDepth', 'subagentShare',
  'cadenceHighlights', 'activityHeatmap', 'heatmapLess', 'heatmapMore', 'milestones', 'localBadge',
  'noSpendBadge', 'localShort', 'creditLine', 'engineeringTitle', 'engineeringTagline',
  'archetypeMultiTool', 'archetypeCacheArchitect', 'archetypeDeepReasoner', 'archetypeSteadyBuilder',
  'archetypeSprintFinisher', 'archetypeFirstStep', 'themeLabel', 'themeTelemetry', 'themeEditorial', 'themeAurora',
  'layoutLabel', 'layoutPortrait', 'layoutEngineering', 'layoutGithub', 'layoutAnonymous',
  'showEstimate', 'showToolsAndModels', 'showRecords', 'showWeekdayCadence', 'showWorkflowDepth', 'showMilestones', 'showAttribution',
  'providerScorecard', 'sessionsLabel', 'dailyAvg', 'peakDay', 'weekdayPattern', 'weekdayShort', 'weekendShort',
  'toolCallsLabel', 'tasksLabel', 'turnsLabel', 'checkpointsLabel', 'reposLabel', 'branchesLabel', 'estShort', 'daysShort',
  'savePng', 'copyPng', 'copyMarkdown', 'copied', 'copyFailed', 'partialRetentionHint', 'ratePrompt', 'rateLink',
  'showAchievements', 'chooseAchievements', 'providersLabel', 'customTitleLabel', 'customTitlePlaceholder',
  'zoomFit', 'zoomActual', 'tokensShort', 'refreshNow',
];

test('annual review loads only the selected locale and keeps complete, plain-text copy', () => {
  const previous = I18n.getCurrentLanguage();
  const loaded: SupportedLanguage[] = [];
  try {
    // Start outside English to detect an unnecessary fallback chunk.
    for (const locale of [...SUPPORTED_LANGUAGES].reverse()) {
      I18n.setLanguage(locale);
      assert.deepEqual(getLoadedLocales(), loaded);
      const copy = I18n.annualReview;
      loaded.push(locale);
      assert.deepEqual(getLoadedLocales(), loaded);
      assert.strictEqual(I18n.annualReview, copy);
      assert.equal(copy.title, titles[locale]);
      assert.deepEqual(Object.keys(copy).sort(), [...fields].sort(), locale);
      for (const field of fields) {
        const value = copy[field];
        assert.ok(value.trim(), locale + ' ' + field);
        if (field === 'through') assert.ok(value.includes('{date}'), locale);
        const plain = field === 'through' ? value.replace('{date}', '') : value;
        assert.doesNotMatch(plain, /[{}<>]/, locale + ' ' + field);
      }
    }
  } finally {
    I18n.setLanguage(previous);
  }
});

test('annual review command title matches the report in every VS Code language', () => {
  for (const locale of SUPPORTED_LANGUAGES) {
    const suffix = locale === 'en' ? '' : locale === 'de-DE' ? '.de' : '.' + locale.toLowerCase();
    const filename = resolve(__dirname, '../..', 'package.nls' + suffix + '.json');
    const messages = JSON.parse(readFileSync(filename, 'utf8'));
    assert.equal(messages['ccu.command.annualReview'], titles[locale], locale);
  }
});
