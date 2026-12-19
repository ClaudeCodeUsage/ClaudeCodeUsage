import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import Module = require('node:module');
import * as path from 'node:path';
import * as fs from 'node:fs';
import { antigravity, claude } from './annualReviewFixtures';

let receive: (message: Record<string, unknown>) => Promise<void>;
let dispose: () => void;
const messages: any[] = [];
const writes: string[] = [];
const notices: string[] = [];
const clipboardWrites: string[] = [];
const uri = { scheme: 'file', path: '/synthetic/annual.svg' };
const vscode = {
  ColorThemeKind: { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 }, ViewColumn: { One: 1 },
  Uri: { file: (fsPath: string) => ({ fsPath }) },
  env: { language: 'en', uriScheme: 'vscode',
    clipboard: { writeText: async (text: string) => { clipboardWrites.push(text); } } },
  extensions: { getExtension: () => undefined },
  window: { activeColorTheme: { kind: 1 },
    createWebviewPanel: () => ({ visible: true, webview: { html: '',
      onDidReceiveMessage(handler: typeof receive) { receive = handler; },
      postMessage: async (message: unknown) => { messages.push(message); return true; } },
      reveal() {}, onDidDispose(handler: () => void) { dispose = handler; } }),
    showInformationMessage: async (text: string) => { notices.push(text); },
    showSaveDialog: async () => uri },
  workspace: { workspaceFolders: [],
    getConfiguration: () => ({ get: (_key: string, fallback: unknown) => fallback }),
    fs: { writeFile: async (_uri: unknown, bytes: Uint8Array) => { writes.push(Buffer.from(bytes).toString()); },
      readFile: async () => Buffer.from(writes[writes.length - 1]) } },
};
const original = (Module as any)._load;
(Module as any)._load = function(name: string, parent: unknown, main: boolean) {
  return name === 'vscode' ? vscode : original.call(this, name, parent, main);
};
const { UsageWebviewProvider } = require('../webview');
const { I18n } = require('../i18n');
const { AnnualSession } = require('../annualReview/session');
(Module as any)._load = original;

function create() {
  I18n.setLanguage('en');
  I18n.setTimezone('UTC');
  messages.length = 0;
  notices.length = 0;
  writes.length = 0;
  clipboardWrites.length = 0;
  const host = new UsageWebviewProvider({ globalState: { get: () => undefined, update: async () => undefined } });
  host.providerAvailability = { claude: true, codex: false, antigravity: false };
  host.achievementCalendarTimeZone = 'UTC';
  host.dailyDataForEveryDay = [claude('2024-10-01', 'claude-opus-4'), claude('2024-02-29')];
  return host;
}

function last(command: string) { return messages.filter(message => message.command === command).pop(); }
function ready(host: any) {
  return receive({ command: 'localDataClientReady', documentId: host.dashboardDocumentId,
    activeTab: 'overview', provider: 'claude' });
}
function send(frame: any, command: string, data = {}) {
  return receive({ command, documentId: frame.documentId, viewId: frame.viewId, year: frame.year, ...data });
}
async function openYear(host: any) {
  host.showAnnualReview();
  assert.ok(!last('annualReviewPresent'));
  await ready(host);
  const initial = last('annualReviewPresent');
  assert.ok(initial);
  assert.match(initial.html, /id="annual-year"/);
  assert.match(initial.html, /value="2024"/);
  await send(initial, 'annualReviewYear', { year: 2024 });
  const selected = last('annualReviewPresent');
  assert.equal(selected.year, 2024);
  return selected;
}

test('Command Palette explicitly opens annual review in the existing dashboard', () => {
  const root = path.resolve(__dirname, '../..');
  const name = 'claudeCodeUsage.annualReview';
  const commands = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).contributes.commands;
  assert.equal(commands.find((entry: any) => entry.command === name)?.title, '%ccu.command.annualReview%');
  assert.match(fs.readFileSync(path.join(root, 'src/extension.ts'), 'utf8'),
    /registerCommand\('claudeCodeUsage\.annualReview',[\s\S]{0,120}webviewProvider\.showAnnualReview\(/);
});

test('dashboard stays idle until asked, empty years never export and close does not reopen on refresh', async () => {
  const host = create();
  host.dailyDataForEveryDay = [];
  host.show();
  await ready(host);
  assert.ok(!last('annualReviewPresent'));
  host.showAnnualReview();
  const frame = last('annualReviewPresent');
  assert.ok(frame);
  assert.ok(frame.html.includes(I18n.annualReview.empty));
  assert.doesNotMatch(frame.html, /data-annual="save"/);
  await send(frame, 'annualReviewPreview');
  assert.ok(!last('annualReviewAccepted'));
  await send(frame, 'annualReviewClose');
  messages.length = 0;
  await ready(host);
  assert.ok(!last('annualReviewPresent'));
  dispose();
});

test('year choice uses only indexed rows, preview and export are identical, forged messages cannot save', async () => {
  const host = create();
  host.allRecords = new Proxy([], { get() { throw Error('records'); } });
  const selected = await openYear(host);
  assert.match(selected.html, /data-annual-chapter="modelChange"/);
  assert.match(selected.html, /Sonnet/);
  assert.match(selected.html, /Opus/);
  assert.doesNotMatch(selected.html, /claude-sonnet-4|claude-opus-4/);
  await send(selected, 'annualReviewYear', { year: 2099 });
  assert.equal(last('annualReviewPresent'), selected);
  await send(selected, 'annualReviewSave', { previewId: 'fake' });
  assert.equal(writes.length, 0);
  await send(selected, 'annualReviewPreview');
  const accepted = last('annualReviewAccepted');
  assert.ok(accepted.previewId);
  await send(accepted, 'annualReviewSave', { previewId: accepted.previewId, svg: 'fake' });
  assert.equal(writes.length, 1);
  assert.match(writes[0], /^<svg/);
  assert.ok(selected.html.includes(writes[0]));
  assert.doesNotMatch(writes[0], /2024-02|private|fake/);
  assert.equal(last('annualReviewResult').result, 'saved');
  // Switching to strict anonymous layout hides model & provider identifiers completely.
  await send(selected, 'annualReviewPreview', { layout: 'anonymous' });
  const anonAccepted = last('annualReviewAccepted');
  assert.ok(anonAccepted.previewId);
  await send(anonAccepted, 'annualReviewSave', { previewId: anonAccepted.previewId });
  assert.equal(writes.length, 2);
  assert.doesNotMatch(writes[1], /Sonnet|Opus|2024-02|private|fake/);
  dispose();
});

test('retire accepted annual previews on source changes, reset, year change, document replacement and disposal', async () => {
  for (const retire of ['source', 'reset', 'year', 'document', 'close', 'hidden', 'dispose']) {
    const host = create();
    const selected = await openYear(host);
    await send(selected, 'annualReviewPreview');
    const accepted = last('annualReviewAccepted');
    if (retire === 'source') host.dailyDataForEveryDay = [];
    if (retire === 'reset') host.clearSharingRuntimeState();
    if (retire === 'year') await send(selected, 'annualReviewYear', { year: new Date().getUTCFullYear() });
    if (retire === 'document') host.renewDashboardDocument('');
    if (retire === 'close') await send(selected, 'annualReviewClose');
    if (retire === 'hidden') host.panel.visible = false;
    if (retire === 'dispose') dispose();
    await send(accepted, 'annualReviewSave', { previewId: accepted.previewId });
    assert.deepEqual(writes, [], retire);
    if (retire !== 'dispose') dispose();
  }
});

test('Escape during year change closes the entire opening, but cannot close a later one', async () => {
  const host = create();
  host.showAnnualReview();
  await ready(host);
  const first = last('annualReviewPresent');
  assert.equal(typeof first.openingId, 'string');
  await send(first, 'annualReviewYear', { year: 2024 });
  const changed = last('annualReviewPresent');
  assert.notEqual(first.viewId, changed.viewId);
  assert.equal(first.openingId, changed.openingId);
  await send(first, 'annualReviewClose', { openingId: first.openingId });
  messages.length = 0;
  await ready(host);
  assert.ok(!last('annualReviewPresent'));
  host.showAnnualReview();
  assert.notEqual(last('annualReviewPresent').openingId, first.openingId);
  await send(first, 'annualReviewClose', { openingId: first.openingId });
  messages.length = 0;
  await ready(host);
  assert.ok(last('annualReviewPresent'));
  dispose();
});

test('failed refresh makes cached evidence partial and invalidates prior export permission', async () => {
  const host = create();
  const selected = await openYear(host);
  await send(selected, 'annualReviewPreview');
  const accepted = last('annualReviewAccepted');
  host.updateRefreshState('claude', { failed: true });
  const partial = last('annualReviewPresent');
  assert.notEqual(partial.viewId, selected.viewId);
  assert.ok(partial.html.includes(I18n.annualReview.partial));
  assert.doesNotMatch(partial.html, /data-annual-chapter="modelChange"/);
  await send(accepted, 'annualReviewSave', { previewId: accepted.previewId });
  assert.equal(writes.length, 0);
  host.updateRefreshState('claude', { failed: false });
  assert.match(last('annualReviewPresent').html, /data-annual-chapter="modelChange"/);
  dispose();
});

test('a same-year refresh while picking a target reports stale without authorizing the replacement preview', async () => {
  const host = create();
  const selected = await openYear(host);
  await send(selected, 'annualReviewPreview');
  const accepted = last('annualReviewAccepted');
  const original = vscode.window.showSaveDialog;
  let release!: (value: typeof uri) => void;
  vscode.window.showSaveDialog = () => new Promise(resolve => { release = resolve; });
  try {
    const saving = send(accepted, 'annualReviewSave', { previewId: accepted.previewId });
    host.dailyDataForEveryDay = [claude('2024-02-29')];
    host.syncAnnualReview();
    const refreshed = last('annualReviewPresent');
    assert.notEqual(refreshed.viewId, selected.viewId);
    release(uri);
    await saving;
    assert.equal(writes.length, 0);
    const feedback = last('annualReviewRefreshedResult');
    assert.equal(feedback?.result, 'stale');
    assert.equal(feedback.viewId, refreshed.viewId);
    assert.equal(feedback.previewId, undefined);
  } finally {
    vscode.window.showSaveDialog = original;
    dispose();
  }
});

test('the sharing shortcut only opens in the visible, ready document without changing the current dashboard', async () => {
  const host = create();
  host.show();
  const open = { command: 'annualReviewOpen', documentId: host.dashboardDocumentId };
  await receive(open);
  assert.equal(last('annualReviewPresent'), undefined);
  await ready(host);
  await receive({ ...open, documentId: 'unrelated' });
  assert.equal(last('annualReviewPresent'), undefined);
  host.panel.visible = false;
  await receive(open);
  assert.equal(last('annualReviewPresent'), undefined);
  host.panel.visible = true;
  const original = host.panel.webview.html;
  await receive(open);
  const frame = last('annualReviewPresent');
  assert.ok(frame);
  assert.equal(host.panel.webview.html, original);
  await receive(open);
  assert.equal(last('annualReviewPresent'), frame);
  host.show('overview');
  assert.equal(last('annualReviewClosed')?.openingId, frame.openingId);
  dispose();
});

test('only one annual action appears for a sole tool, even when Codex achievements are disabled', () => {
  const host = create();
  host.codexView = { monthly: [], allTime: {} };
  host.antigravityView = { allTime: { monthly: [] } };
  host.renderUsageData = host.renderWeeklyValuePanel = host.renderAntigravityScopeSummary = () => '';
  host.buildCombinedHeatmapArtifact = () => ({ title: 'Synthetic', svg: '', markdown: '', config: {}, hasData: false });
  host.sharingTemplate = 'combinedHeatmap';
  for (const provider of ['codex', 'antigravity']) {
    host.providerAvailability = { claude: false, codex: provider === 'codex', codexData: provider === 'codex',
      antigravity: provider === 'antigravity', antigravityData: provider === 'antigravity' };
    host.dailyDataForEveryDay = [];
    for (const sharing of [true, false]) {
      host.setting = (key: string, fallback: unknown) => key === 'enableShareCard' ? sharing :
        key === 'enableAchievements' ? false : fallback;
      const html = host.renderAllTimeData(provider);
      assert.equal((html.match(/data-action="openAnnualReview"/g) ?? []).length, sharing ? 1 : 0, provider);
    }
  }
});

test('a source change closes the review, removes the stale year and revokes the chosen card', async () => {
  const host = create();
  const selected = await openYear(host);
  await send(selected, 'annualReviewPreview');
  const accepted = last('annualReviewAccepted');
  host.clearClaudeSource();
  assert.equal(last('annualReviewClosed')?.openingId, selected.openingId);
  assert.deepEqual(notices, [I18n.annualReview.sourceChanged]);
  await send(accepted, 'annualReviewSave', { previewId: accepted.previewId });
  assert.equal(writes.length, 0);
  host.showAnnualReview();
  await ready(host);
  const fresh = last('annualReviewPresent');
  assert.doesNotMatch(fresh.html, /2024|Sonnet|Opus|<svg/);
  dispose();
});

test('a queued year choice wins over a passive refresh in the same opening only', async () => {
  const host = create();
  host.showAnnualReview();
  await ready(host);
  const original = last('annualReviewPresent');
  host.updateRefreshState('claude', { failed: true });
  const updated = last('annualReviewPresent');
  assert.notEqual(updated.viewId, original.viewId);
  await send(original, 'annualReviewYear', { openingId: original.openingId, year: 2024 });
  assert.equal(last('annualReviewPresent').year, 2024);
  host.showAnnualReview();
  await ready(host);
  await send(original, 'annualReviewYear', { openingId: original.openingId, year: 2024 });
  assert.notEqual(last('annualReviewPresent').year, 2024);
  dispose();
});

test('Annual Review waits for the first verified Antigravity index and retains verified days on refresh', () => {
  const host = create();
  host.providerAvailability = { claude: false, codex: false, antigravity: true };
  const day = '2024-10-01';
  const view = { timeZone: 'UTC', dailyForHeatmap: [antigravity(day)], snapshotDay: day, coverage: { complete: true } };
  const loading = { antigravity: true, antigravityData: true, antigravityLoading: true };
  const snapshot = { index: { salt: 'fixture' } };
  const review = new AnnualSession();
  const preview = () => {
    const context = host.annualContext();
    context.sources.now = Date.parse(day + 'T12:00:00Z');
    const frame = review.present(context);
    return review.accept({ ...frame, command: 'annualReviewPreview' });
  };

  host.updateAntigravityData(view, loading, snapshot, false);
  assert.equal(host.antigravityView, view);
  assert.equal(preview(), undefined);
  host.updateAntigravityData(view, { ...loading, antigravityLoading: false }, snapshot, false);
  assert.equal(preview(), undefined);

  host.updateAntigravityData(view, { ...loading, antigravityLoading: false }, snapshot, true);
  assert.ok(preview());
  host.updateAntigravityData(view, loading, snapshot, true);
  assert.ok(preview());
  host.updateAntigravityData(view, loading, snapshot, false);
  assert.ok(preview());
  host.invalidateAnnualSource('antigravity', false);
  host.updateAntigravityData(view, loading, snapshot, true);
  assert.equal(preview(), undefined);
  host.updateAntigravityData(view, loading, { index: { salt: 'fixture' } }, true);
  assert.ok(preview());
  const pending = { index: { salt: 'fixture' } };
  host.updateAntigravityData(view, loading, pending, false);
  assert.equal(preview(), undefined);
  host.invalidateAnnualSource('antigravity', false);
  host.updateAntigravityData(view, loading, pending, true);
  assert.equal(preview(), undefined);
});

test('reopening before replacement indexes arrive cannot adopt the previous provider display snapshot', async () => {
  for (const provider of ['claude', 'codex', 'antigravity']) {
    const host = create();
    await openYear(host);
    host.invalidateAnnualSource(provider, false);
    assert.equal(notices.length, 0);
    host.providerAvailability = { claude: false, codex: false, antigravity: false, [provider]: true };
    // Old views are still owned by the normal dashboard while new credentials-free indexes build.
    host.codexView = { currentManifestVerified: true };
    host.antigravityView = { timeZone: 'UTC' };
    const sources = host.annualContext().sources;
    if (provider === 'claude') assert.equal(sources.claudeTimeZone, undefined);
    else assert.equal(sources[provider], null);
    dispose();
  }
});

test('a hidden panel receives its pending privacy reset before a later explicit open', async () => {
  const host = create();
  const selected = await openYear(host);
  host.panel.visible = false;
  host.annualClientReady = false;
  host.clearSharingRuntimeState();
  host.showAnnualReview();
  messages.length = 0;
  host.panel.visible = true;
  await ready(host);
  assert.equal(last('annualReviewClosed')?.openingId, selected.openingId);
  assert.ok(messages.indexOf(last('annualReviewClosed')) < messages.indexOf(last('annualReviewPresent')));
  dispose();
});

test('annualReviewCopyMarkdown copies only host-owned Markdown for the active previewId and rejects stale full-profile copy after switching to anonymous', async () => {
  const host = create();
  const selected = await openYear(host);

  // 1. Accept default portrait (full profile) preview.
  await send(selected, 'annualReviewPreview');
  const fullAccepted = last('annualReviewAccepted');
  assert.ok(fullAccepted?.previewId);

  // 2. Switch to strict anonymous preview; old full-profile previewId must no longer copy.
  await send(selected, 'annualReviewPreview', { layout: 'anonymous' });
  const anonAccepted = last('annualReviewAccepted');
  assert.ok(anonAccepted?.previewId);
  assert.notEqual(anonAccepted.previewId, fullAccepted.previewId);

  // Attempt to copy using stale full-profile previewId (even with forged client markdown).
  await send(fullAccepted, 'annualReviewCopyMarkdown', {
    previewId: fullAccepted.previewId,
    markdown: fullAccepted.markdown,
  });
  assert.equal(clipboardWrites.length, 0);
  assert.equal(last('annualReviewCopied')?.ok, false);
  assert.equal(last('annualReviewCopied')?.stale, true);

  // Copy using current anonymous previewId (even with forged client markdown) writes host-owned anonymous Markdown only.
  await send(anonAccepted, 'annualReviewCopyMarkdown', {
    previewId: anonAccepted.previewId,
    markdown: 'forged full profile $999 Claude Opus',
  });
  assert.equal(clipboardWrites.length, 1);
  assert.match(clipboardWrites[0], /\(\.\/annual-review-2024\.svg\)/);
  assert.doesNotMatch(clipboardWrites[0], /forged|claude|opus|sonnet|\$|%|tokens|github\.com/i);
  assert.equal(last('annualReviewCopied')?.ok, true);

  // Leaving preview clears accepted state so subsequent copy is rejected.
  await send(anonAccepted, 'annualReviewLeavePreview');
  await send(anonAccepted, 'annualReviewCopyMarkdown', { previewId: anonAccepted.previewId });
  assert.equal(clipboardWrites.length, 1);
  assert.equal(last('annualReviewCopied')?.ok, false);
  assert.equal(last('annualReviewCopied')?.stale, true);
  dispose();
});
