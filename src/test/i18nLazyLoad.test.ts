import * as assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as path from 'node:path';
import { test } from 'node:test';

import {
  ACHIEVEMENT_COPY,
  ACHIEVEMENT_RECORD_INVENTORY_COPY,
  API_HEATMAP_UI_TRANSLATIONS,
  DASHBOARD_FEEDBACK_TRANSLATIONS,
  HEATMAP_ARTIFACT_TRANSLATIONS,
  I18n,
  loadLocaleBundle,
  PROJECT_CHART_CONTROLS,
  SHARE_BADGE_IDS,
  SHARE_BADGE_TRANSLATIONS,
  SHARE_CARD_ARTIFACT_TRANSLATIONS,
  SHARING_WORKSPACE_TRANSLATIONS,
  SUPPORTED_LANGUAGES,
  VISUALIZATION_COPY,
  achievementCopyFor,
} from '../i18n';
import { getTimezone, setTimezone } from '../timeZoneState';

const OUT_DIR = path.resolve(__dirname, '..');

function runFreshNode(code: string): Record<string, unknown> {
  const result = spawnSync(process.execPath, ['-e', code], {
    cwd: OUT_DIR,
    encoding: 'utf8',
    timeout: 15000,
  });
  assert.equal(result.status, 0, `Fresh node probe failed: ${result.stderr || result.stdout}`);
  const lastLine = result.stdout.trim().split(/\r?\n/).pop() ?? '{}';
  return JSON.parse(lastLine) as Record<string, unknown>;
}

test('i18n loads only active locale (and en fallback when requested) on startup', () => {
  const probe = runFreshNode(`
    const path = require('node:path');
    const i18n = require('./i18n.js');
    const afterRequire = i18n.getLoadedLocales();

    // Metadata inspection traps must not eagerly load locale chunks
    const keys = Object.keys(i18n.ACHIEVEMENT_COPY);
    const hasJa = 'ja' in i18n.ACHIEVEMENT_COPY;
    const ownJa = Object.prototype.hasOwnProperty.call(i18n.ACHIEVEMENT_COPY, 'ja');
    const badgeKeys = Object.keys(i18n.SHARE_BADGE_TRANSLATIONS);
    const badgeRef = i18n.SHARE_BADGE_TRANSLATIONS['cache-saver'];
    const afterIntrospection = i18n.getLoadedLocales();

    i18n.I18n.setLanguage('zh-CN');
    const title = i18n.I18n.t.popup.title;
    const afterZhCn = i18n.getLoadedLocales();

    const fallback = i18n.achievementCopyFor('fr-FR');
    const afterFallback = i18n.getLoadedLocales();

    const cachedLocaleFiles = Object.keys(require.cache)
      .filter((p) => p.includes(path.join('i18n', 'locales')))
      .map((p) => path.basename(p))
      .sort();

    console.log(JSON.stringify({
      afterRequire,
      keys,
      hasJa,
      ownJa,
      badgeKeys,
      hasBadgeRef: Boolean(badgeRef),
      afterIntrospection,
      title,
      afterZhCn,
      fallbackHeading: fallback.heading,
      afterFallback,
      cachedLocaleFiles,
    }));
  `);

  assert.deepEqual(probe.afterRequire, []);
  assert.deepEqual(probe.afterIntrospection, []);
  assert.deepEqual(probe.keys, [...SUPPORTED_LANGUAGES]);
  assert.equal(probe.hasJa, true);
  assert.equal(probe.ownJa, true);
  assert.deepEqual(probe.badgeKeys, [...SHARE_BADGE_IDS]);
  assert.equal(probe.hasBadgeRef, true);
  assert.deepEqual(probe.afterZhCn, ['zh-CN']);
  assert.deepEqual(probe.afterFallback, ['zh-CN', 'en']);
  assert.deepEqual(probe.cachedLocaleFiles, ['en.js', 'zh-CN.js']);
});

test('explicit locale copy helpers load only the requested chunk', () => {
  const probe = runFreshNode(`
    const { I18n, getLoadedLocales } = require('./i18n.js');
    const { claudeDiagnosticsCopyFor } = require('./claudeUiCopy.js');
    const { combinedHeatmapUiCopy } = require('./webview/sharingCopy.js');
    const { API_HEATMAP_COPY } = require('./apiHeatmapCopy.js');
    const { achievementMoneyCopyFor } = require('./achievementMoneyCopy.js');
    const { usageDiagnosticsCopyFor } = require('./usageDiagnosticsCopy.js');
    const before = getLoadedLocales();
    I18n.setLanguage('en');
    const copy = [claudeDiagnosticsCopyFor('ja'), combinedHeatmapUiCopy('ja'), API_HEATMAP_COPY.ja,
      achievementMoneyCopyFor('ja'), usageDiagnosticsCopyFor('ja')];
    console.log(JSON.stringify({ before, loaded: getLoadedLocales(), populated: copy.every(x => Object.keys(x).length > 0) }));
  `);
  assert.deepEqual(probe, { before: [], loaded: ['ja'], populated: true });
});

test('claudeIndexWorker never loads i18n or any locale bundle', () => {
  const probe = runFreshNode(`
    const path = require('node:path');
    require('./claudeIndexWorker.js');
    const loaded = Object.keys(require.cache).filter((p) =>
      p.endsWith(path.sep + 'i18n.js') || p.includes(path.join('i18n', 'locales'))
    );
    console.log(JSON.stringify({ loaded }));
  `);
  assert.deepEqual(probe.loaded, []);
});

test('i18n proxies preserve strictEqual reference identity and all traps', () => {
  const localeMaps = [
    ACHIEVEMENT_COPY,
    ACHIEVEMENT_RECORD_INVENTORY_COPY,
    DASHBOARD_FEEDBACK_TRANSLATIONS,
    SHARING_WORKSPACE_TRANSLATIONS,
    SHARE_CARD_ARTIFACT_TRANSLATIONS,
    HEATMAP_ARTIFACT_TRANSLATIONS,
    API_HEATMAP_UI_TRANSLATIONS,
    PROJECT_CHART_CONTROLS,
    VISUALIZATION_COPY,
  ];

  for (const map of localeMaps) {
    assert.deepEqual(Object.keys(map), [...SUPPORTED_LANGUAGES]);
    for (const lang of SUPPORTED_LANGUAGES) {
      assert.equal(lang in map, true);
      assert.equal(Object.prototype.hasOwnProperty.call(map, lang), true);
      assert.strictEqual(map[lang], map[lang]);
    }
    assert.equal('xx-XX' in map, false);
    assert.equal(Object.prototype.hasOwnProperty.call(map, 'xx-XX'), false);
    assert.equal(Object.entries(map).length, SUPPORTED_LANGUAGES.length);
  }

  assert.strictEqual(achievementCopyFor('ja'), ACHIEVEMENT_COPY.ja);
  assert.strictEqual(achievementCopyFor('unknown-locale'), ACHIEVEMENT_COPY.en);

  // SHARE_BADGE_TRANSLATIONS is keyed badge-first, then locale
  assert.deepEqual(Object.keys(SHARE_BADGE_TRANSLATIONS), [...SHARE_BADGE_IDS]);
  for (const badgeId of SHARE_BADGE_IDS) {
    assert.equal(badgeId in SHARE_BADGE_TRANSLATIONS, true);
    assert.strictEqual(SHARE_BADGE_TRANSLATIONS[badgeId], SHARE_BADGE_TRANSLATIONS[badgeId]);
    assert.deepEqual(Object.keys(SHARE_BADGE_TRANSLATIONS[badgeId]), [...SUPPORTED_LANGUAGES]);
    for (const lang of SUPPORTED_LANGUAGES) {
      assert.strictEqual(
        SHARE_BADGE_TRANSLATIONS[badgeId][lang],
        SHARE_BADGE_TRANSLATIONS[badgeId][lang],
      );
      assert.ok(SHARE_BADGE_TRANSLATIONS[badgeId][lang].title.length > 0);
      assert.ok(SHARE_BADGE_TRANSLATIONS[badgeId][lang].line.length > 0);
    }
  }
});

test('all 8 locales have structural key parity and zero Codex Beta copy', () => {
  const previous = I18n.getCurrentLanguage();
  try {
    I18n.setLanguage('en');
    const enPopupKeys = Object.keys(I18n.t.popup).sort();
    const enTitleKeys = Object.keys(ACHIEVEMENT_COPY.en.titles).sort();
    const enSharingKeys = Object.keys(SHARING_WORKSPACE_TRANSLATIONS.en).sort();

    for (const lang of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(lang);
      assert.deepEqual(Object.keys(I18n.t.popup).sort(), enPopupKeys, `${lang} popup keys`);
      assert.deepEqual(
        Object.keys(ACHIEVEMENT_COPY[lang].titles).sort(),
        enTitleKeys,
        `${lang} achievement title keys`,
      );
      assert.deepEqual(
        Object.keys(SHARING_WORKSPACE_TRANSLATIONS[lang]).sort(),
        enSharingKeys,
        `${lang} sharing keys`,
      );
      assert.equal(I18n.t.providers.codexBeta, 'Codex', `${lang} codexBeta must be Codex`);

      const bundle = loadLocaleBundle(lang);
      const extras = ['claudeDiagnostics', 'claudeQuota', 'apiHeatmapArtifact', 'usageDiagnostics',
        'achievementMoney', 'achievementRolling', 'combinedHeatmap', 'projectMatrix', 'localData'] as const;
      for (const key of extras) {
        assert.deepEqual(Object.keys(bundle[key]).sort(), Object.keys(loadLocaleBundle('en')[key]).sort(), lang + ':' + key);
      }

      const { releaseAnnouncement: _historicalReleaseNotes, ...activeTranslations } = I18n.t;
      const serialized = JSON.stringify({
        activeTranslations,
        achievementCopy: ACHIEVEMENT_COPY[lang],
        sharingWorkspace: SHARING_WORKSPACE_TRANSLATIONS[lang],
        extras: extras.map(key => bundle[key]),
      });
      assert.doesNotMatch(serialized, /Codex Beta/, `${lang} must not contain Codex Beta`);
    }
  } finally {
    I18n.setLanguage(previous);
  }
});

test('timeZoneState stays synchronized with I18n timezone helpers', () => {
  const prev = I18n.getTimezone();
  try {
    setTimezone('Asia/Tokyo');
    assert.equal(I18n.getTimezone(), 'Asia/Tokyo');
    I18n.setTimezone('America/New_York');
    assert.equal(getTimezone(), 'America/New_York');
    I18n.setTimezone('Not/A_Zone');
    assert.equal(getTimezone(), '');
  } finally {
    I18n.setTimezone(prev);
  }
});

test('i18n supports dynamic runtime language switching and unknown-locale fallback cleanly', () => {
  const probe = runFreshNode(`
    const i18n = require('./i18n.js');
    const sequence = ['en', 'zh-CN', 'ja', 'unknown-locale', 'de-DE', 'en'];
    const snapshots = [];
    for (const lang of sequence) {
      i18n.I18n.setLanguage(lang);
      const active = i18n.I18n.getCurrentLanguage();
      snapshots.push({
        requested: lang,
        active,
        title: i18n.I18n.t.popup.title,
        badgeTitle: i18n.SHARE_BADGE_TRANSLATIONS['cache-saver'][active].title,
        loaded: i18n.getLoadedLocales(),
      });
    }
    console.log(JSON.stringify({ snapshots }));
  `);

  const snapshots = probe.snapshots as Array<{
    requested: string;
    active: string;
    title: string;
    badgeTitle: string;
    loaded: string[];
  }>;
  assert.equal(snapshots[0].active, 'en');
  assert.deepEqual(snapshots[0].loaded, ['en']);
  assert.equal(snapshots[1].active, 'zh-CN');
  assert.deepEqual(snapshots[1].loaded, ['en', 'zh-CN']);
  assert.notEqual(snapshots[1].title, snapshots[0].title);
  assert.equal(snapshots[2].active, 'ja');
  assert.deepEqual(snapshots[2].loaded, ['en', 'zh-CN', 'ja']);
  assert.equal(snapshots[3].active, 'en');
  assert.equal(snapshots[3].title, snapshots[0].title);
  assert.deepEqual(snapshots[3].loaded, ['en', 'zh-CN', 'ja']);
  assert.equal(snapshots[4].active, 'de-DE');
  assert.deepEqual(snapshots[4].loaded, ['en', 'zh-CN', 'ja', 'de-DE']);
  assert.equal(snapshots[5].active, 'en');
  assert.equal(snapshots[5].badgeTitle, snapshots[0].badgeTitle);
});
