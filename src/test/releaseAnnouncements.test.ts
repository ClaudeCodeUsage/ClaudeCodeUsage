import { test } from 'node:test';
import * as assert from 'node:assert/strict';

import { I18n, SUPPORTED_LANGUAGES } from '../i18n';

import {
  announcementForUpgrade,
  formatReleaseAnnouncementDetail,
  formatReleaseAnnouncementModalTitle,
  latestAnnouncementVersion,
} from '../releaseAnnouncements';

const catalog = {
  '2.3.0': { version: '2.3.0' },
  '2.3.1': { version: '2.3.1' },
  '2.5.2': { version: '2.5.2' },
  '2.6.0': { version: '2.6.0' },
  '2.6.1': { version: '2.6.1' },
  '2.6.2': { version: '2.6.2' },
};

test('upgrade resolves only the exact current version', () => {
  assert.deepEqual(
    announcementForUpgrade('2.3.0', '2.2.1', true, catalog),
    catalog['2.3.0'],
  );
  assert.deepEqual(
    announcementForUpgrade('2.3.1', '2.3.0', true, catalog),
    catalog['2.3.1'],
  );
  assert.deepEqual(
    announcementForUpgrade('2.5.2', '2.5.1', true, catalog),
    catalog['2.5.2'],
  );
  assert.deepEqual(
    announcementForUpgrade('2.6.0', '2.5.2', true, catalog),
    catalog['2.6.0'],
  );
  assert.equal(announcementForUpgrade('2.6.1', '2.6.0', true, catalog), catalog['2.6.1']);
  assert.equal(announcementForUpgrade('2.6.2', '2.6.1', true, catalog), catalog['2.6.2']);
  assert.equal(announcementForUpgrade('2.6.3', '2.6.2', true, catalog), null);
  assert.equal(announcementForUpgrade('2.2.9', '2.1.0', true, catalog), null);
});

test('fresh install, already-seen, and disabled announcements do not show', () => {
  assert.equal(announcementForUpgrade('2.3.0', undefined, true, catalog), null);
  assert.equal(announcementForUpgrade('2.3.0', '2.3.0', true, catalog), null);
  assert.equal(announcementForUpgrade('2.3.0', '2.2.1', false, catalog), null);
});

test('preview selects the greatest full semantic version', () => {
  assert.equal(
    latestAnnouncementVersion({ '2.3.0': {}, '2.3.1': {}, '2.10.0': {}, '2.9.5': {} }),
    '2.10.0',
  );
});

test('downgrades and invalid versions never masquerade as upgrades', () => {
  for (const last of ['2.4.2', 'invalid', '2.3']) {
    assert.equal(announcementForUpgrade('2.3.1', last, true, catalog), null);
  }
});

test('release announcement formatting builds a clean multi-line modal detail and title', () => {
  assert.equal(
    formatReleaseAnnouncementModalTitle("What's new in Claude Code Usage {version}", '2.6.0'),
    "What's new in Claude Code Usage 2.6.0",
  );
  assert.equal(
    formatReleaseAnnouncementDetail('  • First item  \r\n\n  • Second item\n• Third item  '),
    '• First item\n\n• Second item\n\n• Third item',
  );
});

test('2.6.0 release copy has concise single-line toast summary and structured multi-line notes in all locales', () => {
  const previous = I18n.getCurrentLanguage();
  const summaries = new Set<string>();
  const bodies = new Set<string>();
  const viewButtons = new Set<string>();
  try {
    for (const locale of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(locale);
      const notes = I18n.t.releaseAnnouncement;
      const summary = notes.v260Summary;
      const body = notes.v260;
      const bullets = body.split('\n').map((line) => line.trim()).filter(Boolean);

      assert.ok(notes.viewDetails.trim().length > 0, `${locale} viewDetails`);
      assert.match(notes.modalTitle, /\{version\}/, `${locale} modalTitle`);
      assert.ok(summary.trim().length > 0 && summary.length <= 220, `${locale} v260Summary length=${summary.length}`);
      assert.doesNotMatch(summary, /[\r\n]/, `${locale} v260Summary must be single-line`);
      assert.doesNotMatch(summary, /Codex Beta/, `${locale} v260Summary Codex Beta`);

      assert.ok(bullets.length >= 4, `${locale} expected >=4 bullet lines, got ${bullets.length}`);
      for (const bullet of bullets) {
        assert.ok(bullet.startsWith('• '), `${locale} bullet should start with "• ": ${bullet}`);
      }
      assert.match(body, /\{5h\.eta\}/, locale);
      assert.match(body, /esbuild/, locale);
      assert.doesNotMatch(body, /Codex Beta/, locale);

      summaries.add(summary);
      bodies.add(body);
      viewButtons.add(notes.viewDetails);
    }
    assert.equal(summaries.size, SUPPORTED_LANGUAGES.length);
    assert.equal(bodies.size, SUPPORTED_LANGUAGES.length);
    assert.ok(viewButtons.size >= SUPPORTED_LANGUAGES.length - 1);
  } finally {
    I18n.setLanguage(previous);
  }
});

test('2.6.1 helps users find the four commands using the active locale', () => {
  const previous = I18n.getCurrentLanguage();
  const summaries = new Set<string>();
  try {
    for (const locale of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(locale);
      const { v261Summary, v261 } = I18n.t.releaseAnnouncement;
      assert.ok(v261Summary?.trim() && v261Summary.length <= 180, locale);
      assert.doesNotMatch(v261Summary, /[\r\n]/);
      summaries.add(v261Summary);
      const bullets = v261.split('\n');
      assert.ok(bullets.length >= 4 && bullets.every(item => item.startsWith('• ')), locale);
      assert.match(v261, /GPT-6\.3 Astra/);
      assert.match(v261, /1\.145/);
      assert.match(v261, /Git/);
    }
    assert.equal(summaries.size, SUPPORTED_LANGUAGES.length);
  } finally {
    I18n.setLanguage(previous);
  }
});

test('2.6.2 highlights multi-theme Annual Review and PNG export across all locales', () => {
  const previous = I18n.getCurrentLanguage();
  const summaries = new Set<string>();
  try {
    for (const locale of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(locale);
      const { v262Summary, v262 } = I18n.t.releaseAnnouncement;
      assert.ok(v262Summary?.trim() && v262Summary.length <= 180, locale);
      assert.doesNotMatch(v262Summary, /[\r\n]/);
      summaries.add(v262Summary);
      const bullets = v262.split('\n');
      assert.ok(bullets.length >= 4 && bullets.every(item => item.startsWith('• ')), locale);
      assert.match(v262, /PNG/, locale);
      assert.match(v262, /Codex/, locale);
    }
    assert.equal(summaries.size, SUPPORTED_LANGUAGES.length);
  } finally {
    I18n.setLanguage(previous);
  }
});
