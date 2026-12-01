import { test } from 'node:test';
import * as assert from 'node:assert/strict';

import { I18n, SUPPORTED_LANGUAGES } from '../i18n';

import {
  announcementForUpgrade,
  latestAnnouncementVersion,
} from '../releaseAnnouncements';

const catalog = {
  '2.3.0': { version: '2.3.0' },
  '2.3.1': { version: '2.3.1' },
  '2.5.2': { version: '2.5.2' },
  '2.6.0': { version: '2.6.0' },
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
  assert.equal(announcementForUpgrade('2.6.1', '2.5.2', true, catalog), null);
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

test('2.6.0 release copy is distinct in all supported locales and preserves the status format token', () => {
  const previous = I18n.getCurrentLanguage();
  const bodies = new Set<string>();
  try {
    for (const locale of SUPPORTED_LANGUAGES) {
      I18n.setLanguage(locale);
      const body = I18n.t.releaseAnnouncement.v260;
      assert.match(body, /\{5h\.eta\}/, locale);
      assert.match(body, /esbuild/, locale);
      assert.doesNotMatch(body, /Codex Beta/, locale);
      bodies.add(body);
    }
    assert.equal(bodies.size, SUPPORTED_LANGUAGES.length);
  } finally {
    I18n.setLanguage(previous);
  }
});
