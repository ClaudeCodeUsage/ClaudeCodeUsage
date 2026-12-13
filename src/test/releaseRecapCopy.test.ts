import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { SUPPORTED_LANGUAGES } from '../i18n';
import { releaseCopy, type ReleaseCopy } from '../releaseRecap/copy';

const fields: (keyof ReleaseCopy)[] = [
  'title', 'recap', 'project', 'tags', 'credits', 'commits', 'commitDays', 'activityDays',
  'tools', 'dayUnit', 'inferred', 'partial', 'scope', 'boundary', 'anonymous',
  'play', 'pause', 'resume', 'staticView', 'preview', 'saveCard', 'copyMarkdown', 'back', 'reduced',
  'noActivity', 'noWholeDay', 'boundaryOnly', 'scopeDetails', 'explainClaude', 'swap', 'tagsChanged', 'reselectTags',
  'same', 'reverse', 'diverged', 'shallow', 'missingTime', 'zoneMismatch', 'tagger', 'committer',
  'chooseRepo', 'chooseStart', 'chooseEnd', 'unavailable', 'needTags', 'stale', 'chooseProject',
  'skip', 'privacy', 'publicName', 'invalidName', 'saved', 'copied', 'failed', 'fileExists',
];

test('release credits have complete, plain text copy in each supported language', () => {
  const scopes = new Set<string>();
  for (const locale of SUPPORTED_LANGUAGES) {
    const copy = releaseCopy(locale);
    assert.deepEqual(Object.keys(copy).sort(), [...fields].sort(), locale);
    for (const field of fields) {
      const label = copy[field];
      assert.ok(label.trim() && label.trim() === label, `${locale}.${field}`);
      assert.doesNotMatch(label, /[<>\r\n]/, `${locale}.${field}`);
    }
    scopes.add(copy.scope);
    assert.notEqual(copy.commitDays, copy.activityDays, locale);
    assert.notEqual(copy.tagger, copy.committer, locale);
    assert.notEqual(copy.partial, copy.noActivity, locale);
    assert.notEqual(copy.pause, copy.resume, locale);
    assert.notEqual(copy.preview, copy.saveCard, locale);
    assert.match(copy.copyMarkdown, /Markdown/, locale);
    assert.notEqual(copy.chooseStart, copy.chooseEnd, locale);
    assert.match(copy.unavailable, /--no-lazy-fetch/, locale);
    assert.match(copy.chooseProject, /Codex.*Antigravity/, locale);
    assert.notEqual(copy.saved, copy.copied, locale);
    assert.notEqual(copy.copied, copy.failed, locale);
  }
  assert.equal(scopes.size, SUPPORTED_LANGUAGES.length);
});

test('release locale selection follows artifact fallback without exposing inherited properties', () => {
  assert.equal(releaseCopy('zh-CN').title, '片尾名录');
  assert.equal(releaseCopy('zh-TW').title, '片尾名錄');
  assert.equal(releaseCopy('fr').title, 'Générique de fin');
  for (const unsupported of ['', 'en-GB', 'fr-CA', '__proto__', 'constructor']) {
    assert.deepEqual(releaseCopy(unsupported), releaseCopy('en'));
  }
});
