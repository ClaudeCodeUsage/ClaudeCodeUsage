import test from 'node:test';
import assert from 'node:assert/strict';

import {
  assertSafeVsixEntries,
  assertCodexBundleMarkers,
} from './vsixPolicy.mjs';
import { assertPackagedManifest } from './verify-vsix.mjs';

const minimalEntries = [
  '[Content_Types].xml',
  'extension.vsixmanifest',
  'extension/package.json',
  'extension/out/extension.js',
  'extension/out/claudeIndexWorker.js',
  'extension/out/providers/codex/codexIndexWorker.js',
  'extension/out/providers/codex/codexFilePassWorker.js',
  'extension/out/providers/antigravity/antigravityIndexWorker.js',
  'extension/out/i18n/locales/en.js',
  'extension/out/i18n/locales/de-DE.js',
  'extension/out/i18n/locales/zh-TW.js',
  'extension/out/i18n/locales/zh-CN.js',
  'extension/out/i18n/locales/ja.js',
  'extension/out/i18n/locales/ko.js',
  'extension/out/i18n/locales/pt-BR.js',
  'extension/out/i18n/locales/id.js',
  'extension/out/i18n/locales/tr.js',
  'extension/out/i18n/locales/fr.js',
  'extension/out/webview-assets/dashboard.css',
  'extension/out/webview-assets/dashboard.js',
  'extension/out/webview-assets/companion.css',
  'extension/out/webview-assets/companion.js',
  'extension/assets/sidebar-icon.svg',
];

const validBundle = [
  "provider === 'codex'",
  'renderTodayData(provider)',
  'renderSessionData(provider)',
  'renderSettingsPanel(provider)',
  'data-provider-target',
].join('\n');

const minifiedBundle = [
  'provider==="codex"',
  'renderTodayData(provider)',
  'renderSessionData(provider)',
  'renderSettingsPanel(provider)',
  'data-provider-target',
].join(';');

const sourceMain = './out/extension.js';

test('VSIX policy accepts runtime files and normal publication assets', () => {
  assert.doesNotThrow(() => assertSafeVsixEntries([
    ...minimalEntries,
    'extension/README.md',
    'extension/CHANGELOG.md',
    'extension/LICENSE',
    'extension/icon.png',
    'extension/package.nls.json',
  ]));
});

test('VSIX policy rejects development, build-script, dependency, and secret material', () => {
  for (const entry of [
    'extension/src/webview.ts',
    'extension/scripts/build.mjs',
    'extension/tsconfig.client.json',
    'extension/out/test/codexView.test.js',
    'extension/tests/ui/codex-visual.spec.mjs',
    'extension/docs/private.md',
    'extension/.github/workflows/test.yml',
    'extension/.codex/private.json',
    'extension/AGENTS.md',
    'extension/ARCHITECTURE.md',
    'extension/ARCHITECTURE-zh-CN.md',
    'extension/LOCAL-DATA.md',
    'extension/LOCAL-DATA.zh-CN.md',
    'extension/node_modules/left-pad/index.js',
    'extension/node_modules/@playwright/test/index.js',
    'extension/issue87-benchmark.cjs',
    'extension/issue87-prototype-benchmark.cjs',
    'extension/out/claudeIncrementalPrototype.js',
    'extension/.env.local',
    'extension/private.pem',
    'extension/private.key',
  ]) {
    assert.throws(
      () => assertSafeVsixEntries([...minimalEntries, entry]),
      /forbidden VSIX entry/,
      entry,
    );
  }
});

test('VSIX policy rejects internal Superpowers review material', () => {
  assert.throws(
    () => assertSafeVsixEntries([
      ...minimalEntries,
      'extension/.superpowers/sdd/review-a45ff9e..51ad1d0.diff',
    ]),
    /forbidden VSIX entry/,
  );
});

test('VSIX policy rejects dormant v2.3.1 preparation seams and review documents', () => {
  for (const entry of [
    'extension/out/adviceEffectiveness/evidencePreparation.js',
    'extension/out/adviceEffectiveness/feedback.js',
    'extension/out/adviceEffectiveness/legacyBridge.js',
    'extension/out/adviceEffectiveness/legacyPersonalization.js',
    'extension/out/adviceEffectiveness/modelExperiment.js',
    'extension/out/adviceDemoSample.js',
    'extension/out/adviceSummary.js',
    'extension/AI-ADVICE-INTEGRATION-V2.3.1.md',
    'extension/V2.3.1-CANDIDATE-CONTRACT.zh-CN.md',
  ]) {
    assert.throws(
      () => assertSafeVsixEntries([...minimalEntries, entry]),
      /forbidden VSIX entry/,
      entry,
    );
  }
});

test('VSIX policy rejects unsafe or non-canonical archive paths', () => {
  for (const entry of [
    '/extension/out/extra.js',
    'C:\\extension\\out\\extra.js',
    '\\\\server\\share\\extra.js',
    'extension\\out\\extra.js',
    'extension/out/evil\0.js',
    'extension/./out/extra.js',
    'extension/out/../private.json',
    'extension/out/',
    '../extension/out/extra.js',
    'unexpected-root-file.txt',
    '_rels/.rels',
  ]) {
    assert.throws(
      () => assertSafeVsixEntries([...minimalEntries, entry]),
      /unsafe VSIX entry/,
      entry,
    );
  }
});

test('VSIX policy rejects archive paths with empty segments', () => {
  for (const entry of [
    'extension//.superpowers/sdd/private.md',
    'extension/out//test/private.js',
    'extension//node_modules/pkg/index.js',
  ]) {
    assert.throws(
      () => assertSafeVsixEntries([...minimalEntries, entry]),
      /unsafe VSIX entry/,
      entry,
    );
  }
});

test('VSIX policy rejects malformed entry inventories', () => {
  assert.throws(() => assertSafeVsixEntries(null), /VSIX entries must be an array/);
  assert.throws(() => assertSafeVsixEntries([...minimalEntries, 42]), /unsafe VSIX entry/);
  assert.throws(() => assertSafeVsixEntries([...minimalEntries, '']), /unsafe VSIX entry/);
});

test('VSIX policy rejects duplicate archive entries', () => {
  assert.throws(
    () => assertSafeVsixEntries([...minimalEntries, 'extension/icon.png', 'extension/icon.png']),
    /duplicate VSIX entry: extension\/icon\.png/,
  );
  assert.throws(
    () => assertSafeVsixEntries([...minimalEntries, 'extension/out/i18n/locales/zh-cn.js']),
    /duplicate VSIX entry/,
  );
});

test('required VSIX paths retain the exact case used by Linux hosts', () => {
  for (const required of [
    'extension/out/i18n/locales/zh-CN.js',
    'extension/out/providers/codex/codexFilePassWorker.js',
  ]) {
    const wrongCase = required.toLowerCase();
    const entries = minimalEntries.map(entry => entry === required ? wrongCase : entry);
    assert.throws(() => assertSafeVsixEntries(entries), /missing required VSIX entry/, required);
  }
});

test('VSIX policy requires the manifest, bundled main, 4 workers, 9 locales, webview assets, and the sidebar icon', () => {
  for (const required of minimalEntries) {
    assert.throws(
      () => assertSafeVsixEntries(minimalEntries.filter((entry) => entry !== required)),
      new RegExp(`missing required VSIX entry: ${required.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`),
      required,
    );
  }
});

test('bundle policy requires current Codex product and host-state markers in dev and minified bundles', () => {
  assert.doesNotThrow(() => assertCodexBundleMarkers(validBundle));
  assert.doesNotThrow(() => assertCodexBundleMarkers(minifiedBundle));
  for (const marker of [
    "provider === 'codex'",
    'renderTodayData(provider)',
    'renderSessionData(provider)',
    'renderSettingsPanel(provider)',
    'data-provider-target',
  ]) {
    assert.throws(
      () => assertCodexBundleMarkers(validBundle.replace(marker, '')),
      /missing bundle marker/,
      marker,
    );
  }
});

test('bundle policy rejects retired flat tabs and legacy Codex storage', () => {
  for (const marker of [
    'ccu.codex.ui.v1',
    'data-codex-tab-button="recent"',
    'data-codex-tab-button="7d"',
    'data-codex-tab-button="30d"',
    'data-codex-tab-button="all"',
    'data-codex-tab-button="threads"',
    'data-codex-tab-button="projects"',
    'data-codex-tab-button="behavior"',
    'data-codex-tab-button="settings"',
    'data-codex-page="overview"',
    'data-codex-page="explore"',
    'data-codex-page="recommendations"',
    'data-codex-action',
    'hostState.codexUi = nextState',
  ]) {
    assert.throws(
      () => assertCodexBundleMarkers(`${validBundle}\n${marker}`),
      /retired bundle marker/,
      marker,
    );
  }
});

test('bundle policy rejects non-text input', () => {
  assert.throws(() => assertCodexBundleMarkers(null), /bundle must be text/);
});

test('packaged manifest policy returns its verified runtime main entry', () => {
  assert.equal(
    assertPackagedManifest(
      { version: '2.1.1', main: './out/extension.js' },
      '2.1.1',
      sourceMain,
      minimalEntries,
    ),
    'extension/out/extension.js',
  );
});

test('packaged manifest policy rejects a runtime main that differs from the source manifest', () => {
  assert.throws(
    () => assertPackagedManifest(
      { version: '2.1.1', main: './out/evil.js' },
      '2.1.1',
      sourceMain,
      [...minimalEntries, 'extension/out/evil.js'],
    ),
    /VSIX main mismatch/,
  );
});

test('packaged manifest policy rejects version mismatches', () => {
  assert.throws(
    () => assertPackagedManifest(
      { version: '9.9.9', main: './out/extension.js' },
      '2.1.1',
      sourceMain,
      minimalEntries,
    ),
    /VSIX version mismatch: expected 2\.1\.1, got 9\.9\.9/,
  );
});

test('packaged manifest policy rejects unsafe or missing runtime mains', () => {
  for (const main of [
    '',
    '/out/extension.js',
    'C:\\out\\extension.js',
    '.\\out\\extension.js',
    './out/../private.js',
    './out//extension.js',
    './README.md',
  ]) {
    assert.throws(
      () => assertPackagedManifest(
        { version: '2.1.1', main },
        '2.1.1',
        sourceMain,
        minimalEntries,
      ),
      /invalid VSIX main|missing VSIX main entry/,
      main,
    );
  }

  assert.throws(
    () => assertPackagedManifest(
      { version: '2.1.1', main: './out/missing.js' },
      '2.1.1',
      './out/missing.js',
      minimalEntries,
    ),
    /missing VSIX main entry: extension\/out\/missing\.js/,
  );
});

test('packaged manifest policy rejects an invalid source runtime main', () => {
  for (const expectedMain of [
    undefined,
    42,
    '',
    '/out/extension.js',
    './out/../extension.js',
    './out//extension.js',
    './README.md',
  ]) {
    assert.throws(
      () => assertPackagedManifest(
        { version: '2.1.1', main: './out/extension.js' },
        '2.1.1',
        expectedMain,
        minimalEntries,
      ),
      /invalid source main/,
      String(expectedMain),
    );
  }
});
