import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { I18n, SUPPORTED_LANGUAGES } from '../i18n';
import { timelineCopy } from '../nativeTimeline/copy';

test('native activity labels and list navigation keep project, day, evidence and zone in each language', () => {
  const previous = I18n.getCurrentLanguage();
  try {
    I18n.setLanguage('en');
    const english = timelineCopy();
    const row = {
      rootNumber: 17, multipleRoots: true, sessionCount: 6, day: '2026-11-01', timeZone: 'America/New_York',
      providers: ['claude', 'codex', 'antigravity-inferred'], coverage: 'partial',
      get title() { throw new Error('never read session titles'); },
    } as const;
    for (const language of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(language);
      const copy = timelineCopy();
      const partial = copy.describe(row);
      const complete = copy.describe({ rootNumber: 17, multipleRoots: true, sessionCount: 6, day: row.day, timeZone: row.timeZone,
        providers: row.providers, coverage: 'complete' });
      const inferred = copy.providerName('antigravity-inferred');
      assert.match(inferred, /Antigravity/);
      assert.ok(complete.label.length <= 26, language + ': compact native label');
      assert.ok(complete.tooltip.includes(copy.source));
      assert.notEqual(inferred, 'Antigravity');
      assert.notEqual(complete.description, partial.description);
      assert.match(partial.description, /Cl.*Cx.*Ag~/);
      assert.ok(partial.description.length <= 14);
      assert.ok(partial.label.includes(I18n.t.nativeTimeline.root.replace('{n}', '17')));
      const single = copy.describe({ rootNumber: 1, multipleRoots: false, sessionCount: 6,
        day: row.day, timeZone: row.timeZone, providers: row.providers, coverage: row.coverage });
      assert.doesNotMatch(single.label, /#1/);
      assert.match(single.label + single.description, /×6/);
      for (const text of [partial.tooltip, partial.accessibilityLabel]) {
        assert.ok(text.includes(inferred), language);
        assert.ok(text.includes(I18n.t.nativeTimeline.sessionsCount.replace('{n}', '6')));
        assert.ok(text.includes(I18n.t.nativeTimeline.toolsKey));
        assert.match(text, /Claude/);
        assert.match(text, /Codex/);
        assert.ok(text.includes(I18n.t.nativeTimeline.partial), language);
      }
      assert.ok(!complete.description.includes(I18n.t.nativeTimeline.partial));
      const title = copy.sessionsTitle(row.rootNumber, row.day, row.timeZone);
      for (const text of [partial.label, partial.tooltip, partial.accessibilityLabel, title]) {
        assert.ok(text.includes('17') && text.includes(row.day), language);
        assert.doesNotMatch(text, /[{}]|undefined/);
      }
      for (const text of [partial.tooltip, partial.accessibilityLabel, title]) {
        assert.ok(text.includes(row.timeZone), language);
      }
      for (const text of [partial.tooltip, partial.accessibilityLabel]) {
        assert.ok(text.includes(I18n.t.nativeTimeline.observation), language);
        assert.ok(text.includes(copy.open), language);
      }
      assert.match(copy.session(41, '01:37'), /41.*01:37/);
      assert.doesNotMatch(copy.session(41, ''), /·|00:00/);
      for (const key of ['source', 'open', 'expired', 'enabled', 'disabled', 'unsupported', 'sessionHint'] as const) {
        assert.ok(copy[key].trim(), language + ' ' + key);
        if (language !== 'en') assert.notEqual(copy[key], english[key], language + ' ' + key);
      }
      assert.notEqual(copy.enabled, copy.disabled);
      const t = I18n.t.nativeTimeline;
      const summary = copy.sessionsTitle(17, row.day, row.timeZone, true);
      assert.ok(summary.includes(t.summary) && summary.includes(row.timeZone));
      assert.ok(copy.back && copy.back !== copy.sessionHint);
      const daily = { models: [], inputTokens: null, outputTokens: 0 };
      const usage = copy.usage({ ...daily, provider: 'claude' });
      assert.ok(usage.includes(t.claudeInput) && usage.includes(t.unavailable));
      assert.ok(usage.includes(t.output + ' 0'));
      assert.ok(copy.usage({ ...daily, provider: 'codex' }).includes(t.input));
    }
    assert.match(english.describe(row).tooltip, /project/i);
    assert.match(english.describe(row).tooltip, /recorded/i);
  } finally {
    I18n.setLanguage(previous);
  }
});

test('the native timeline toggle has a localized VS Code command label in every supported UI language', () => {
  const labels = new Set<string>();
  for (const language of SUPPORTED_LANGUAGES) {
    const suffix = language === 'en' ? '' : language === 'de-DE' ? '.de' : '.' + language.toLowerCase();
    const messages = JSON.parse(readFileSync('package.nls' + suffix + '.json', 'utf8'));
    const title = messages['ccu.command.toggleNativeTimeline'];
    assert.ok(title?.trim(), language);
    labels.add(title);
  }
  assert.equal(labels.size, SUPPORTED_LANGUAGES.length);
});
