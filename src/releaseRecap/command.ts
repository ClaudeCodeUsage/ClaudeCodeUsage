import { randomBytes } from 'node:crypto';
import { realpath, open } from 'node:fs/promises';
import { dirname, join, basename } from 'node:path';
import { homedir } from 'node:os';
import { isDeepStrictEqual } from 'node:util';
import type * as vscode from 'vscode';
import { resolveTimeZone } from '../dateKeys';
import { I18n } from '../i18n';
import type { ReleaseCopy } from './copy';
import { selectProjects, indexedActivity, type RecapIndexes } from './indexedActivity';
import { openReleaseRepository, type LocalTag, type RepositorySelection } from './localGit';
import { projectActivity } from './story';
import { isPublicName, makePreview, type PublicNames } from './share';
import { renderReleaseView } from './view';

interface Source {
  generation: number;
  indexes: RecapIndexes;
}

/** One command invocation owns one panel, including its single current export. */
export class ReleaseRecapCommand {
  private request?: AbortController;
  private panel?: vscode.WebviewPanel;

  constructor(
    private readonly api: typeof vscode,
    private readonly source: () => Source | undefined,
  ) {}

  dispose(): void {
    this.request?.abort();
    this.request = undefined;
    this.panel?.dispose();
    this.panel = undefined;
  }

  private async pick(title: string, items: vscode.QuickPickItem[]): Promise<number | undefined> {
    const choice = await this.api.window.showQuickPick(items, { title, matchOnDescription: true });
    const index = choice ? items.indexOf(choice) : -1;
    return index < 0 ? undefined : index;
  }

  private async editNames(c: ReleaseCopy, current: PublicNames): Promise<PublicNames | undefined> {
    const choice = await this.pick(c.privacy, [c.project, c.tags, c.credits, c.anonymous].map(label => ({ label })));
    if (choice === undefined) return;
    if (choice === 3) return {};
    const fields: (keyof PublicNames)[] = choice === 0 ? ['project'] : choice === 1 ? ['start', 'end'] : ['credits'];
    const next = { ...current };
    for (const key of fields) {
      const name = await this.api.window.showInputBox({
        title: key === 'start' ? c.chooseStart : key === 'end' ? c.chooseEnd : c[key],
        prompt: c.publicName, value: current[key],
        validateInput: text => isPublicName(text) ? undefined : c.invalidName,
      });
      if (name === undefined) return;
      next[key] = name;
      if (key === 'start' && !name) { next.end = ''; break; }
    }
    if (!next.end) next.start = '';
    return next;
  }

  private async pickRange(
    selection: RepositorySelection, c: ReleaseCopy, locale: string, zone: string,
    changed: boolean, warn: (reason: string) => void,
  ) {
    const { isTrusted } = selection;
    const timeZone = resolveTimeZone(zone);
    const clock = new Intl.DateTimeFormat(locale, {
      timeZone, year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
    });
    while (isTrusted()) {
      const repo = await openReleaseRepository(selection);
      if (!isTrusted()) return;
      if (repo.status !== 'ready') return warn(c.unavailable);
      if (repo.tags.length < 2) return warn(c.needTags);

      // Format once per list, not once per endpoint or retry. Never attach refs to UI items.
      const rows: vscode.QuickPickItem[] = [];
      for (const tag of repo.tags) {
        if (rows.length && rows.length % 2048 === 0) {
          await new Promise<void>(resume => setImmediate(resume));
          if (!isTrusted()) return;
        }
        const date = tag.timeMs === null ? null : new Date(tag.timeMs);
        const time = date && date.getUTCFullYear() >= 1000 && date.getUTCFullYear() <= 9999 ? clock.format(date) : '—';
        const source = tag.kind === 'annotated' ? c.tagger : c.committer;
        rows.push({ label: tag.name, description: time + ' · ' + source });
      }
      let start: LocalTag | undefined, end: LocalTag | undefined;
      while (isTrusted()) {
        if (!start || !end) {
          const fixed = start ?? end;
          const omit = fixed ? repo.tags.indexOf(fixed) : -1;
          const items = rows.slice();
          if (fixed) {
            items.splice(omit, 1);
            items.push({ label: c.back, description: start ? c.chooseStart : c.tags, alwaysShow: true });
          }
          const title = [changed ? c.tagsChanged : '', start ? c.chooseEnd : c.chooseStart, timeZone,
            start ? start.name + ' → …' : end ? '… → ' + end.name : ''].filter(Boolean).join(' · ');
          const index = await this.pick(title, items);
          if (index === undefined || !isTrusted()) return;
          changed = false;
          if (fixed && index === items.length - 1) {
            start = end = undefined;
            continue;
          }
          const tag = repo.tags[omit >= 0 && index >= omit ? index + 1 : index];
          if (start) end = tag;
          else start = tag;
          continue;
        }

        const result = await repo.compare(start, end, zone);
        if (!isTrusted()) return;
        if (result.status === 'stale') { changed = true; break; }
        if (result.status !== 'ready') return warn(c.unavailable);
        const { range } = result;
        if (range.direction === 'forward') return { repo, start, end, range };
        if (range.direction === 'shallow') return warn(c.shallow);

        const changeStart = { label: c.chooseStart, description: '… → ' + end.name };
        const changeEnd = { label: c.chooseEnd, description: start.name + ' → …' };
        const repairs = [changeEnd, changeStart];
        if (range.direction === 'reverse') repairs.unshift({ label: c.swap, description: end.name + ' → ' + start.name });
        const index = await this.pick(c[range.direction], repairs);
        if (index === undefined || !isTrusted()) return;
        if (repairs[index] === changeStart) start = undefined;
        else if (repairs[index] === changeEnd) end = undefined;
        else [start, end] = [end, start];
      }
    }
  }

  open(): Promise<void> {
    return this.begin();
  }

  // Only actions in this command may reuse a previously selected root.
  private async begin(previousRoot?: string, tagsChanged = false): Promise<void> {
    this.dispose();
    const request = this.request = new AbortController();
    const { signal } = request;
    const { workspace, window, env, ViewColumn } = this.api;
    const c = I18n.releaseRecap();
    const locale = I18n.getLocale();
    const zone = I18n.getTimezone();
    const trusted = () => !signal.aborted && workspace.isTrusted && !env.remoteName &&
      locale === I18n.getLocale() && zone === I18n.getTimezone();
    const warn = (reason: string) => { if (!signal.aborted) void window.showWarningMessage(reason); };
    try {
      const roots = trusted() ? workspace.workspaceFolders?.filter(f => f.uri.scheme === 'file' && !f.uri.authority) : [];
      if (!roots?.length) return warn(c.unavailable);
      const index = previousRoot === undefined
        ? await this.pick(c.chooseRepo, roots.map((f, i) => ({ label: f.name, description: String(i + 1) })))
        : roots.findIndex(f => f.uri.fsPath === previousRoot);
      if (index === undefined || !roots[index] || !trusted()) return;
      const selectedRoot = roots[index].uri.fsPath;
      const isTrusted = () => trusted() && !!workspace.workspaceFolders?.some(f =>
        f.uri.scheme === 'file' && !f.uri.authority && f.uri.fsPath === selectedRoot);
      const picked = await this.pickRange({ selectedRoot, isTrusted, signal }, c, locale, zone, tagsChanged, warn);
      if (!picked || !isTrusted()) return;
      const { repo, start, end, range } = picked;

      const hasFullDays = range.window.kind === 'overlap' && !!range.window.fullDays;
      const snapshot = this.source();
      if (!snapshot) return warn(c.stale);
      const generation = snapshot.generation;
      // A refresh between actions is fine. Within a single read, never splice together
      // records or project labels from different published provider snapshots.
      const currentIndexes = () => {
        if (!isTrusted()) return;
        const latest = this.source();
        if (latest?.generation === generation) return latest.indexes;
      };
      const matches = (indexes: RecapIndexes) => {
        const latest = currentIndexes();
        return !!latest && (!hasFullDays || (latest.claude === indexes.claude && latest.codex === indexes.codex &&
          latest.antigravity === indexes.antigravity));
      };
      const selecting = () => matches(snapshot.indexes);
      let reselect = false;
      const projects = hasFullDays
        ? await selectProjects(snapshot.indexes,
          async (provider, labels) => {
            if (!selecting()) return;
            const tool = provider === 'codex' ? 'Codex' : 'Antigravity (' + c.inferred + ')';
            const n = await this.pick(tool + ' · ' + c.chooseProject, [
              ...[c.skip, ...labels].map(label => ({ label })),
              { label: c.reselectTags, alwaysShow: true },
            ]);
            reselect = n === labels.length + 1;
            return reselect || n === undefined ? undefined : n - 1;
          }, selecting) : [];
      if (!selecting()) return warn(c.stale);
      if (reselect) return this.begin(selectedRoot);
      if (!projects) return;
      const observed = async (indexes: RecapIndexes, visible = () => true) => {
        if (!hasFullDays || !range.timeZone) return projectActivity(range);
        const reading = () => visible() && matches(indexes);
        const history = await indexedActivity(indexes, selectedRoot, range.timeZone, Date.now(), projects, reading);
        if (history && reading()) return projectActivity(range, history);
      };
      const activity = await observed(snapshot.indexes);
      if (!activity || !selecting()) return warn(c.stale);
      const panel = this.panel = window.createWebviewPanel('claudeCodeUsage.releaseRecap', c.recap,
        ViewColumn.Active, { enableScripts: true, localResourceRoots: [], enableCommandUris: false });
      panel.onDidDispose(() => {
        request.abort();
        if (this.panel === panel) this.panel = undefined;
      });

      let token = '', ready = false, busy = false;
      let names: PublicNames = {};
      let preview: ReturnType<typeof makePreview> = null;
      const draw = (namesChanged = false) => {
        token = randomBytes(16).toString('hex');
        ready = false;
        panel.webview.html = renderReleaseView({ copy: c, locale, names, range, activity, token, namesChanged }, preview ?? undefined);
      };
      const stale = () => { warn(c.stale); if (!signal.aborted) panel.dispose(); };
      const valid = async () => {
        const active = () => !signal.aborted && panel.visible && panel.active;
        if (!active()) return false;
        const indexes = currentIndexes();
        if (!indexes) { stale(); return false; }
        const evidence = await observed(indexes, active);
        if (!active()) return false;
        if (!matches(indexes) || !isDeepStrictEqual(evidence, activity)) { stale(); return false; }
        const checked = await repo.compare(start, end, zone);
        if (!active()) return false;
        if (!matches(indexes)) { stale(); return false; }
        if (checked.status === 'ready' && isDeepStrictEqual(checked.range, range)) return true;
        if (checked.status === 'stale' || checked.status === 'ready') {
          // Retire the panel, names and approval before asking for two fresh tags.
          await this.begin(selectedRoot, true);
        } else stale();
        return false;
      };
      panel.webview.onDidReceiveMessage(async message => {
        if (!message || message.token !== token || signal.aborted || !panel.visible) return;
        const { action } = message;
        if (action === 'ready') { ready = true; return; }
        if (!ready || busy || !panel.active) return;
        if (!currentIndexes()) return stale();
        busy = true;
        try {
          if (action === 'range' && !preview) {
            await this.begin(selectedRoot);
          } else if (action === 'back' && preview) {
            preview = null;
            draw();
          } else if (action === 'names' && !preview) {
            const next = await this.editNames(c, names);
            if (!currentIndexes()) return stale();
            if (next && !isDeepStrictEqual(next, names)) { names = next; draw(true); }
          } else if (action === 'preview' && !preview) {
            if (!await valid()) return;
            preview = makePreview(range, activity, c, names);
            if (!preview) return warn(c.invalidName);
            draw();
          } else if (preview && (action === 'save' || action === 'copy')) {
            if (!await valid()) return;
            const accepted = preview;
            if (action === 'copy') {
              await env.clipboard.writeText(accepted.markdown);
            } else {
              const safeRange = `${start.name}-to-${end.name}`.replace(/[^a-zA-Z0-9._-]+/g, '-').slice(0, 64);
              const defaultUri = this.api.Uri?.file
                ? this.api.Uri.file(join(homedir(), `release-recap-${safeRange}.svg`))
                : undefined;
              const uri = await window.showSaveDialog({
                ...(defaultUri ? { defaultUri } : {}),
                filters: { SVG: ['svg'] },
                title: c.saveCard,
              });
              if (!uri) return;
              if (uri.scheme !== 'file' || uri.authority || !/\.svg$/i.test(uri.fsPath)
                  || /(?:^|[\\/])\.git(?:[\\/]|$)/i.test(uri.fsPath)) return warn(c.failed);
              const parent = await realpath(dirname(uri.fsPath));
              if (/(?:^|[\\/])\.git(?:[\\/]|$)/i.test(parent)) return warn(c.failed);
              if (!await valid()) return;
              // Never follow or replace an existing file. Read back through the same exclusive handle.
              const file = await open(join(parent, basename(uri.fsPath)), 'wx+', 0o600);
              try {
                const bytes = Buffer.from(accepted.svg);
                await file.writeFile(bytes);
                const read = Buffer.alloc(bytes.length);
                const { bytesRead } = await file.read(read, 0, read.length, 0);
                if (bytesRead !== bytes.length || !bytes.equals(read) || (await file.stat()).size !== bytes.length) {
                  return warn(c.failed);
                }
              } finally {
                await file.close();
              }
            }
            if (currentIndexes() && panel.visible) void window.showInformationMessage(action === 'save' ? c.saved : c.copied);
          }
        } catch (error) {
          warn(action === 'save' && (error as NodeJS.ErrnoException)?.code === 'EEXIST' ? c.fileExists : c.failed);
        } finally {
          busy = false;
        }
      });
      draw();
    } catch {
      warn(c.unavailable);
    }
  }
}
