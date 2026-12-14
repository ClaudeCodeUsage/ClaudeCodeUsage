import { test, type TestContext } from 'node:test';
import * as assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, linkSync, symlinkSync, mkdtempSync, readFileSync, readdirSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir, devNull } from 'node:os';
import { join } from 'node:path';
import { createClaudeUsageIndex } from '../claudeIncrementalIndex';
import { I18n } from '../i18n';
import { ReleaseRecapCommand } from '../releaseRecap/command';
import * as activity from '../releaseRecap/indexedActivity';
import * as localGit from '../releaseRecap/localGit';
const { openReleaseRepository } = localGit;

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'ccu-recap-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const env = {
    PATH: process.env.PATH, HOME: root, GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'SecretAuthor', GIT_AUTHOR_EMAIL: 'private@example.invalid',
    GIT_COMMITTER_NAME: 'SecretAuthor', GIT_COMMITTER_EMAIL: 'private@example.invalid',
    GIT_AUTHOR_DATE: '2025-03-01T10:00Z', GIT_COMMITTER_DATE: '2025-03-01T10:00Z',
  };
  const git = (...args: string[]) => execFileSync('git', args, {
    cwd: root, env, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
  }).trim();
  const commit = (day: string) => {
    env.GIT_COMMITTER_DATE = day + 'T10:00Z';
    git('commit', '--allow-empty', '-qm', 'SecretSubject', '-m', 'SecretBody');
  };
  git('init', '-q', '-b', 'main');
  commit('2025-03-01');
  git('tag', 'v1');
  git('switch', '-qc', 'side');
  commit('2025-02-20');
  git('tag', 'side');
  git('switch', '-q', 'main');
  commit('2025-03-03');
  git('tag', 'main-only');
  git('merge', '--no-ff', 'side', '-qm', 'SecretMerge');
  env.GIT_COMMITTER_DATE = '2025-03-06T10:00Z';
  git('tag', '-a', 'releases/v2', '-m', 'SecretAnnotation');
  git('tag', 'alias');
  git('tag', 'tree', 'HEAD^{tree}');
  const state = () => {
    const hash = createHash('sha256');
    function visit(dir: string) {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const path = join(dir, entry.name);
        if (entry.isDirectory()) visit(path);
        else hash.update(path).update(readFileSync(path));
      }
    }
    visit(root);
    return hash.digest('hex');
  };
  const tagAt = (stamp: string, tag: string, target: string) => {
    env.GIT_COMMITTER_DATE = stamp;
    git('tag', '-a', tag, '-m', 'SecretAnnotation', target);
  };
  return { root, git, state, tagAt };
}

const trusted = () => true;
async function open(root: string, isTrusted = trusted) {
  const result = await openReleaseRepository({ selectedRoot: root, isTrusted });
  assert.equal(result.status, 'ready');
  const tag = (name: string) => result.tags.find(item => item.name === name)!;
  return { result, tag };
}

test('no discovery on absent selection, nonlocal path, revoked trust or cancellation', async () => {
  const invalid = '/this/path/must/not/be/visited';
  for (const selectedRoot of [null, 'relative', 'https://example.invalid', '//server/share']) {
    assert.equal((await openReleaseRepository({ selectedRoot, isTrusted: trusted })).status, 'blocked');
  }
  assert.equal((await openReleaseRepository({ selectedRoot: invalid, isTrusted: () => false })).status, 'blocked');
  assert.equal((await openReleaseRepository({ selectedRoot: invalid, isTrusted: trusted, signal: AbortSignal.abort() })).status, 'blocked');
});

test('synthetic repository stays byte-identical, excludes tree tags and limits output to tag choices and statistics', async t => {
  const { root, state, git } = fixture(t);
  const before = state();
  const { result, tag } = await open(root);
  assert.equal(tag('tree'), undefined);
  assert.deepEqual(tag('v1'), { name: 'v1', kind: 'lightweight', timeMs: Date.parse('2025-03-01T10:00Z') });
  assert.deepEqual(tag('releases/v2'), { name: 'releases/v2', kind: 'annotated', timeMs: Date.parse('2025-03-06T10:00Z') });
  const range = await result.compare(tag('v1'), tag('releases/v2'), 'UTC');
  assert.equal(range.status, 'ready');
  assert.equal(range.range.commitCount, 3);
  assert.equal(range.range.commitDays, 2);
  assert.equal(range.range.direction, 'forward');
  assert.doesNotMatch(JSON.stringify([result, range]), /Secret|@|[0-9a-f]{40}|ccu-recap-/);
  assert.equal(state(), before);
  for (const [from, to, direction, count] of [
    ['releases/v2', 'v1', 'reverse', 0],
    ['alias', 'releases/v2', 'same', 0],
    ['main-only', 'side', 'diverged', 1],
  ] as const) {
    const value = await result.compare(tag(from), tag(to), 'UTC');
    assert.equal(value.status, 'ready');
    assert.equal(value.range.direction, direction);
    assert.equal(value.range.commitCount, count);
  }
  assert.equal((await result.compare(tag('v1'), tag('v1'), 'UTC')).status, 'stale');
  assert.equal((await result.compare({ ...tag('v1') }, tag('alias'), 'UTC')).status, 'stale');
  git('tag', '-f', 'alias', 'v1');
  assert.equal((await result.compare(tag('v1'), tag('alias'), 'UTC')).status, 'stale');
});

test('does not discover an enclosing repository, and rechecks trust before comparison', async t => {
  const { root } = fixture(t);
  const nested = join(root, 'nested');
  mkdirSync(nested);
  const wrong = await openReleaseRepository({ selectedRoot: nested, isTrusted: trusted });
  assert.deepEqual(wrong, { status: 'unavailable' });
  let allowed = true;
  const { result, tag } = await open(root, () => allowed);
  allowed = false;
  assert.deepEqual(await result.compare(tag('v1'), tag('alias'), 'UTC'), { status: 'blocked' });
});

test('shallow repositories cannot certify graph counts, broken history cannot return a partial success', async t => {
  const { root, git } = fixture(t);
  const shallow = join(root, '.git', 'shallow');
  writeFileSync(shallow, git('rev-parse', 'HEAD') + '\n');
  const { result, tag } = await open(root);
  const value = await result.compare(tag('v1'), tag('alias'), 'UTC');
  assert.equal(value.status, 'ready');
  assert.equal(value.range.direction, 'shallow');
  assert.equal(value.range.commitCount, null);
  rmSync(shallow);
  const missing = git('rev-parse', 'main-only');
  rmSync(join(root, '.git', 'objects', missing.slice(0, 2), missing.slice(2)));
  assert.deepEqual(await result.compare(tag('v1'), tag('alias'), 'UTC'), { status: 'unavailable' });
});

function host(root: string) {
  let receive: (msg: object) => Promise<void>;
  const copies: string[] = [], notices: string[] = [];
  const publicNames: (string | undefined)[] = [];
  const picks: (string | undefined)[] = ['Synthetic', 'v1', 'releases/v2'];
  const menus: { title: string; rows: import('vscode').QuickPickItem[] }[] = [];
  const uri = { scheme: 'file', fsPath: root };
  const api = {
    env: { clipboard: { writeText: async (text: string) => copies.push(text) } },
    workspace: {
      isTrusted: true, workspaceFolders: [{ uri, name: 'Synthetic' }],
    },
    window: {
      async showQuickPick(rows: import('vscode').QuickPickItem[], { title }: { title: string }) {
        menus.push({ title, rows });
        const label = picks.shift();
        return rows.find(row => row.label === label);
      },
      showInputBox: async () => publicNames.shift(),
      showWarningMessage: (msg: string) => notices.push(msg),
      showInformationMessage: (msg: string) => notices.push(msg),
      showSaveDialog: async () => ({ scheme: 'file', fsPath: join(root, 'sample.svg') }),
      createWebviewPanel: () => { panel.visible = true; return panel; },
    },
    ViewColumn: { Active: -1 },
  };
  const panel = {
    visible: true, active: true, onDidDispose() {}, dispose() { panel.visible = false; },
    webview: {
      html: '',
      onDidReceiveMessage(handler: typeof receive) { receive = handler; },
    },
  };
  const token = () => panel.webview.html.match(/data-token="([^"]+)"/)?.[1];
  const send = (action: string, id = token()) => receive({ action, token: id });
  let generation = 1;
  let claude = createClaudeUsageIndex();
  const command = new ReleaseRecapCommand(api as unknown as typeof import('vscode'), () => ({ generation, indexes: { claude } }));
  const refresh = () => { claude = createClaudeUsageIndex(); };
  return { command, panel, api, copies, notices, menus, picks, publicNames, token, send, refresh, invalidate() { generation++; } };
}

test('large tag lists allow cancellation before the picker receives any obsolete labels', async t => {
  const h = host(join(tmpdir(), 'ccu-virtual-repo'));
  const tags = Array.from({ length: 12000 }, (_, i) => ({
    name: 'v' + i, timeMs: Date.UTC(2025, 0, 1) + i * 1000, kind: 'lightweight',
  }));
  t.mock.method(localGit, 'openReleaseRepository', async () => {
    setImmediate(() => h.command.dispose());
    return { status: 'ready', tags };
  });
  await h.command.open();
  assert.equal(h.menus.length, 1);
  assert.deepEqual(h.notices, []);
});

test('end picker keeps the first tag, displays local evidence and can go back without losing the repository', async t => {
  const { root, state } = fixture(t);
  const before = state();
  const h = host(root);
  const c = I18n.releaseRecap();
  const original = I18n.getTimezone();
  t.after(() => I18n.setTimezone(original));
  I18n.setTimezone('Pacific/Kiritimati');
  h.picks.splice(1, 0, 'side', c.back);
  await h.command.open();
  assert.ok(h.token());
  assert.equal(h.menus.length, 5);
  assert.equal(h.menus.filter(menu => menu.title === c.chooseRepo).length, 1);
  const [, start, end] = h.menus;
  assert.equal(start.rows[0].label, 'alias');
  assert.equal(end.rows[0].label, 'alias');
  assert.ok(!end.rows.some(row => row.label === 'side'));
  assert.ok(end.title.includes('side'));
  assert.ok(end.rows.some(row => row.label === c.back && row.description === c.chooseStart));
  for (const [tag, date, source] of [['v1', '03/02/2025', c.committer], ['releases/v2', '03/07/2025', c.tagger]]) {
    const description = start.rows.find(row => row.label === tag)!.description!;
    assert.ok(description.includes(date) && description.includes('00:00') && description.includes(source), description);
    assert.ok((start.title + description).includes('Pacific/Kiritimati'));
    assert.ok(!h.panel.webview.html.includes(description));
  }
  assert.doesNotMatch(JSON.stringify(h.menus), /Secret|@|[0-9a-f]{40}|ccu-recap-/);
  assert.equal(state(), before);
  h.command.dispose();
});

test('reverse, same-target and diverging pairs can be corrected in place, retaining the other endpoint', async t => {
  const { root, state } = fixture(t);
  const before = state();
  const c = I18n.releaseRecap();
  for (const [reason, from, to, ...repair] of [
    [c.reverse, 'releases/v2', 'v1', c.swap],
    [c.reverse, 'main-only', 'v1', c.chooseEnd, 'releases/v2'],
    [c.same, 'alias', 'releases/v2', c.chooseStart, 'v1'],
    [c.diverged, 'main-only', 'side', c.chooseEnd, 'releases/v2'],
  ]) {
    const h = host(root);
    h.picks.splice(1, 2, from, to, ...repair);
    await h.command.open();
    assert.equal(h.menus[3]?.title, reason);
    assert.ok(h.token());
    assert.equal(h.picks.length, 0);
    assert.equal(h.menus.length, 3 + repair.length);
    assert.deepEqual(h.notices, []);
    assert.equal(h.menus.filter(menu => menu.title === c.chooseRepo).length, 1);
    assert.equal(h.menus[3].rows.some(row => row.label === c.swap), reason === c.reverse);
    h.command.dispose();
  }
  assert.equal(state(), before);
});

test('cancelling a repair, losing trust, or closing a selection cannot open a panel', async t => {
  const { root } = fixture(t);
  for (const action of ['cancel', 'trust', 'close']) {
    const h = host(root);
    h.picks.splice(1, 2, 'main-only', 'side', action === 'cancel' ? undefined : I18n.releaseRecap().chooseEnd, 'alias');
    const pick = h.api.window.showQuickPick;
    h.api.window.showQuickPick = async (rows, options) => {
      const choice = await pick(rows, options);
      if (h.menus.length === 4 && action === 'trust') h.api.workspace.isTrusted = false;
      if (h.menus.length === 4 && action === 'close') h.command.dispose();
      return choice;
    };
    await h.command.open();
    assert.equal(h.menus.length, 4);
    assert.deepEqual(h.picks, ['alias']);
    assert.equal(h.token(), undefined);
    assert.deepEqual(h.notices, []);
    h.command.dispose();
  }
});

test('moved or deleted tags refresh both choices in the selected repository before counting', async t => {
  const { root, git } = fixture(t);
  const h = host(root);
  const pick = h.api.window.showQuickPick;
  h.api.window.showQuickPick = async (rows, options) => {
    const choice = await pick(rows, options);
    if (h.menus.length === 3) {
      git('tag', '-d', 'releases/v2');
      git('tag', 'v3');
    }
    return choice;
  };
  h.picks.push('v1', 'v3');
  await h.command.open();
  assert.ok(h.token());
  assert.equal(h.menus.length, 5);
  const refreshed = h.menus[3];
  assert.ok(refreshed.title.includes(I18n.releaseRecap().tagsChanged));
  assert.ok(refreshed.rows.some(row => row.label === 'v3'));
  assert.ok(!refreshed.rows.some(row => row.label === 'releases/v2'));
  assert.deepEqual(h.notices, []);
  h.command.dispose();
});

test('a short range never offers or reads activity and can still share after an unrelated index refresh', async t => {
  const { root, tagAt } = fixture(t);
  tagAt('2025-03-01T12:00Z', 'short', 'main-only');
  const h = host(root);
  h.picks[2] = 'short';
  const choose = t.mock.method(activity, 'selectProjects', async () => []);
  const read = t.mock.method(activity, 'indexedActivity', async () => undefined);
  await h.command.open();
  assert.equal(choose.mock.callCount(), 0);
  assert.equal(read.mock.callCount(), 0);
  assert.ok(h.panel.webview.html.includes(I18n.releaseRecap().noWholeDay));
  await h.send('ready');
  h.refresh();
  await h.send('preview');
  await h.send('ready');
  await h.send('copy');
  assert.ok(h.copies[0].includes(I18n.releaseRecap().noWholeDay));
  assert.equal(read.mock.callCount(), 0);
  h.command.dispose();
});

test('valid ranges can be replaced from the project picker or credits without selecting the repository again', async t => {
  const { root } = fixture(t);
  const c = I18n.releaseRecap();
  const h = host(root);
  t.mock.method(activity, 'selectProjects', async (_indexes: unknown, pick: Parameters<typeof activity.selectProjects>[1]) => {
    const choice = await pick('codex', ['Example']);
    return choice === -1 ? [] : undefined;
  });
  h.picks.push(c.reselectTags, 'v1', 'releases/v2', c.skip);
  await h.command.open();
  assert.ok(h.token());
  assert.ok(h.panel.webview.html.includes('data-action="range"'));
  assert.equal(h.menus[3].rows[h.menus[3].rows.length - 1].alwaysShow, true);
  h.picks.push(c.project, 'v1', 'releases/v2', c.skip);
  h.publicNames.push('Alias');
  await h.send('ready');
  await h.send('names');
  await h.send('ready');
  const previous = h.token();
  await h.send('range');
  assert.ok(h.token() && h.token() !== previous);
  assert.doesNotMatch(h.panel.webview.html, /Alias/);
  assert.equal(h.menus.filter(m => m.title === c.chooseRepo).length, 1);
  assert.equal(h.menus.filter(m => m.title.includes(c.tagsChanged)).length, 0);
  assert.equal(h.picks.length, 0);
  h.command.dispose();
});

test('a moved tag while saving discards the previous approval and aliases and reopens only tag selection', async t => {
  const { root, git } = fixture(t);
  const h = host(root);
  await h.command.open();
  h.picks.push(I18n.releaseRecap().project);
  h.publicNames.push('Private Alias');
  await h.send('ready');
  await h.send('names');
  await h.send('ready');
  await h.send('preview');
  const previous = h.token();
  assert.match(h.panel.webview.html, /Private Alias/);
  await h.send('ready');
  h.api.window.showSaveDialog = async () => {
    git('tag', '-f', 'v1', 'main-only');
    return { scheme: 'file', fsPath: join(root, 'out.svg') };
  };
  h.picks.push('v1', 'releases/v2');
  await h.send('save');
  assert.equal(existsSync(join(root, 'out.svg')), false);
  assert.equal(h.picks.length, 0);
  assert.ok(h.token() && h.token() !== previous);
  assert.doesNotMatch(h.panel.webview.html, /Private Alias/);
  assert.equal(h.menus.filter(menu => menu.title === I18n.releaseRecap().chooseRepo).length, 1);
  await h.send('ready');
  await h.send('copy', previous);
  await h.send('copy');
  assert.equal(h.copies.length, 0);
  await h.send('preview');
  await h.send('ready');
  await h.send('copy');
  assert.equal(h.copies.length, 1);
  assert.doesNotMatch(h.copies[0], /Private Alias/);
  h.command.dispose();
});

test('a refreshed index is accepted between actions but never mixed into an in-flight observation', async t => {
  const { root } = fixture(t);
  const h = host(root);
  await h.command.open();
  await h.send('ready');
  h.refresh();
  await h.send('preview');
  await h.send('ready');
  await h.send('copy');
  assert.equal(h.copies.length, 1);
  const observe = activity.indexedActivity;
  t.mock.method(activity, 'indexedActivity', (...args: Parameters<typeof observe>) => {
    const result = observe(...args);
    h.refresh();
    return result;
  });
  await h.send('copy');
  assert.equal(h.copies.length, 1);
  assert.equal(h.panel.visible, false);
  assert.ok(h.notices.includes(I18n.releaseRecap().stale));
  h.command.dispose();
});

test('changing active editors during observation cancels only the in-flight export', async t => {
  const { root } = fixture(t);
  const h = host(root);
  await h.command.open();
  await h.send('ready');
  await h.send('preview');
  await h.send('ready');
  const observe = activity.indexedActivity;
  const read = t.mock.method(activity, 'indexedActivity', async (...args: Parameters<typeof observe>) => {
    const result = await observe(...args);
    h.panel.active = false;
    return result;
  });
  await h.send('copy');
  assert.equal(h.copies.length, 0);
  assert.equal(h.panel.visible, true);
  assert.deepEqual(h.notices, []);
  read.mock.restore();
  h.panel.active = true;
  await h.send('copy');
  assert.equal(h.copies.length, 1);
  h.command.dispose();
});

test('command requires trusted local selection, ignores command arguments and only exports the visible current preview', async t => {
  const { root, git } = fixture(t);
  const h = host(root);
  h.api.workspace.isTrusted = false;
  await h.command.open();
  assert.equal(h.picks.length, 3);
  h.api.workspace.isTrusted = true;
  await h.command.open();
  assert.equal(h.picks.length, 0);
  assert.doesNotMatch(h.panel.webview.html, /Secret|@example|Synthetic|releases\/v2|ccu-recap-/);
  const initial = h.token();
  assert.ok(initial);
  await h.send('ready');
  await h.send('save');
  assert.equal(existsSync(join(root, 'sample.svg')), false);
  await h.send('preview');
  assert.notEqual(h.token(), initial);
  await h.send('copy');
  await h.send('ready');
  await h.send('copy', initial);
  assert.equal(h.copies.length, 0);
  await h.send('copy');
  await h.send('save');
  assert.equal(h.copies.length, 1);
  assert.ok(h.panel.webview.html.includes(readFileSync(join(root, 'sample.svg'), 'utf8')));
  assert.doesNotMatch(h.copies[0], /Secret|releases|Synthetic|example/);
  git('tag', '-f', 'v1', 'alias');
  await h.send('copy');
  assert.equal(h.copies.length, 1);
  h.command.dispose();
});

test('changes during save or after disposal revoke the accepted preview before writing', async t => {
  const { root } = fixture(t);
  const h = host(root);
  await h.command.open();
  await h.send('ready');
  await h.send('preview');
  await h.send('ready');
  h.api.window.showSaveDialog = async () => {
    h.invalidate();
    return { scheme: 'file', fsPath: join(root, 'out.svg') };
  };
  await h.send('save');
  assert.equal(existsSync(join(root, 'out.svg')), false);
  h.command.dispose();
  await h.send('copy');
  assert.equal(h.copies.length, 0);
});

test('export cannot overwrite a linked file or create a card through an alias of Git metadata', async t => {
  const { root } = fixture(t);
  const h = host(root);
  await h.command.open();
  await h.send('ready');
  await h.send('preview');
  await h.send('ready');
  const sentinel = join(root, '.git', 'sentinel');
  writeFileSync(sentinel, 'unchanged');
  linkSync(sentinel, join(root, 'sample.svg'));
  await h.send('save');
  assert.equal(readFileSync(sentinel, 'utf8'), 'unchanged');
  assert.ok(h.notices.includes('Choose a new filename. Existing files are never replaced.'));
  symlinkSync(join(root, '.git'), join(root, 'alias'), 'dir');
  h.api.window.showSaveDialog = async () => ({ scheme: 'file', fsPath: join(root, 'alias', 'card.svg') });
  await h.send('save');
  assert.equal(existsSync(join(root, '.git', 'card.svg')), false);
  h.command.dispose();
});

test('public labels require explicit choices and a fresh preview, and can be cleared together', async t => {
  const { root } = fixture(t);
  const h = host(root);
  await h.command.open();
  const { releaseCopy } = await import('../releaseRecap/copy');
  const labels = releaseCopy('en');
  for (const [field, ...names] of [[labels.project, 'Demo'], [labels.tags, 'v1.0', 'v2.0'], [labels.credits, 'Ada Li']]) {
    h.picks.push(field);
    h.publicNames.push(...names);
    await h.send('ready');
    await h.send('names');
  }
  await h.send('ready');
  await h.send('preview');
  const original = h.token();
  await h.send('ready');
  await h.send('copy');
  assert.match(h.copies[0], /Demo[\s\S]*v1\.0 → v2\.0[\s\S]*Ada Li/);
  await h.send('back');
  await h.send('ready');
  h.picks.push(labels.anonymous);
  await h.send('names');
  await h.send('ready');
  await h.send('preview');
  await h.send('ready');
  await h.send('copy', original);
  assert.equal(h.copies.length, 1);
  await h.send('copy');
  assert.doesNotMatch(h.copies[1], /Demo|v1|v2|Ada Li/);
  h.command.dispose();
});
