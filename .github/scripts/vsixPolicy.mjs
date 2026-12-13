const ROOT_METADATA_ENTRIES = new Set([
  '[Content_Types].xml',
  'extension.vsixmanifest',
]);

const LOCALE_ENTRIES = [
  'en',
  'de-DE',
  'zh-TW',
  'zh-CN',
  'ja',
  'ko',
  'pt-BR',
  'id',
  'tr',
  'fr',
].map((locale) => `extension/out/i18n/locales/${locale}.js`);

const WORKER_ENTRIES = [
  'extension/out/claudeIndexWorker.js',
  'extension/out/providers/codex/codexIndexWorker.js',
  'extension/out/providers/codex/codexFilePassWorker.js',
  'extension/out/providers/antigravity/antigravityIndexWorker.js',
];

const WEBVIEW_ASSET_ENTRIES = [
  'extension/out/webview-assets/dashboard.css',
  'extension/out/webview-assets/dashboard.js',
  'extension/out/webview-assets/companion.css',
  'extension/out/webview-assets/companion.js',
];

const REQUIRED_ENTRIES = [
  ...ROOT_METADATA_ENTRIES,
  'extension/package.json',
  'extension/assets/sidebar-icon.svg',
  'extension/out/extension.js',
  ...WORKER_ENTRIES,
  ...LOCALE_ENTRIES,
  ...WEBVIEW_ASSET_ENTRIES,
];

const FORBIDDEN_ENTRY_PATTERNS = [
  /^extension\/(?:src|tests|docs|scripts|\.github|\.codex|\.claude|\.agents|\.superpowers)(?:\/|$)/i,
  /^extension\/out\/test(?:\/|$)/i,
  /^extension\/tsconfig[^/]*\.json$/i,
  /^extension\/(?:ARCHITECTURE(?:-zh-CN)?|LOCAL-DATA(?:\.zh-CN)?)\.md$/i,
  /^extension\/AGENTS(?:\.zh-CN)?\.md$/i,
  /^extension\/node_modules(?:\/|$)/i,
  /^extension\/issue87-.*\.cjs$/i,
  /^extension\/out\/claudeIncrementalPrototype\.js$/i,
  /^extension\/out\/adviceEffectiveness\/(?:evidencePreparation|feedback|legacyBridge|legacyPersonalization|modelExperiment)\.js$/i,
  /^extension\/out\/(?:adviceDemoSample|adviceSummary)\.js$/i,
  /^extension\/(?:AI-ADVICE-.*V2\.3\.1|V2\.3\.1-CANDIDATE-CONTRACT(?:\.zh-CN)?)\.md$/i,
  /^extension\/CLAUDE-COLD-AB-V2\.3\.1(?:\.zh-CN)?\.md$/i,
  /(?:^|\/)\.env(?:\.|$)/i,
  /\.(?:pem|key|p12|pfx)$/i,
];

const REQUIRED_BUNDLE_MARKERS = [
  { label: "provider === 'codex'", present: (bundle) => /provider\s*===\s*['"]codex['"]/.test(bundle) },
  { label: 'renderTodayData(provider)', present: (bundle) => /renderTodayData\(\s*provider\s*\)/.test(bundle) },
  { label: 'renderSessionData(provider)', present: (bundle) => /renderSessionData\(\s*provider\s*\)/.test(bundle) },
  { label: 'renderSettingsPanel(provider)', present: (bundle) => /renderSettingsPanel\(\s*provider\s*\)/.test(bundle) },
  { label: 'data-provider-target', present: (bundle) => bundle.includes('data-provider-target') },
];

const RETIRED_BUNDLE_MARKERS = [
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
];

function assertCanonicalEntry(entry) {
  if (typeof entry !== 'string' || entry.length === 0 || entry.includes('\0') ||
      entry.includes('\\') || entry.startsWith('/') || /^[A-Za-z]:/.test(entry) ||
      entry.endsWith('/')) {
    throw new Error(`unsafe VSIX entry: ${String(entry)}`);
  }
  if (entry.split('/').some((segment) => segment === '' || segment === '.' || segment === '..')) {
    throw new Error(`unsafe VSIX entry: ${entry}`);
  }
  if (!ROOT_METADATA_ENTRIES.has(entry) && !entry.startsWith('extension/')) {
    throw new Error(`unsafe VSIX entry: ${entry}`);
  }
}

export function assertSafeVsixEntries(entries) {
  if (!Array.isArray(entries)) {
    throw new Error('VSIX entries must be an array');
  }

  const caseFoldedPaths = new Set();
  for (const entry of entries) {
    assertCanonicalEntry(entry);
    const collisionKey = entry.toLowerCase();
    if (caseFoldedPaths.has(collisionKey)) {
      throw new Error(`duplicate VSIX entry: ${entry}`);
    }
    caseFoldedPaths.add(collisionKey);
    if (FORBIDDEN_ENTRY_PATTERNS.some((pattern) => pattern.test(entry))) {
      throw new Error(`forbidden VSIX entry: ${entry}`);
    }
  }

  for (const required of REQUIRED_ENTRIES) {
    if (!entries.includes(required)) {
      throw new Error(`missing required VSIX entry: ${required}`);
    }
  }
}

export function assertCodexBundleMarkers(bundle) {
  if (typeof bundle !== 'string') {
    throw new Error('bundle must be text');
  }
  for (const marker of REQUIRED_BUNDLE_MARKERS) {
    if (!marker.present(bundle)) {
      throw new Error(`missing bundle marker: ${marker.label}`);
    }
  }
  for (const marker of RETIRED_BUNDLE_MARKERS) {
    if (bundle.includes(marker)) {
      throw new Error(`retired bundle marker: ${marker}`);
    }
  }
}
