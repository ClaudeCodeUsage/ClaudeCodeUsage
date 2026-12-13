import { execFile } from 'node:child_process';
import { lstat, realpath } from 'node:fs/promises';
import { devNull } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import { promisify } from 'node:util';
import { readBatches } from './batches';
import { versionRangeSteps, type VersionGraph, type VersionMarker, type VersionRange } from './range';

export interface RepositorySelection {
  /** Host-only local file selection. Abort on workspace or document change. */
  readonly selectedRoot: string | null;
  readonly isTrusted: () => boolean;
  readonly signal?: AbortSignal;
}

export interface LocalTag extends VersionMarker {
  readonly name: string;
}

type Failure = { status: 'blocked' | 'unavailable' };
type Comparison = Failure | { status: 'stale' } | { status: 'ready'; range: VersionRange };
type Repository = Failure | {
  status: 'ready';
  tags: readonly LocalTag[];
  compare: (start: LocalTag, end: LocalTag, zone: string) => Promise<Comparison>;
};

const run = promisify(execFile);
const format = '--format=%(refname)%00%(objecttype)%00%(objectname)%00%(taggerdate:unix)'
  + '%00%(committerdate:unix)%00%(*objecttype)%00%(*objectname)';
const oid = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;

function milliseconds(seconds: string): number | null {
  const ms = Number(seconds) * 1000;
  return /^\d+$/.test(seconds) && Number.isSafeInteger(ms) ? ms : null;
}

function parseTags(output: string) {
  const choices = new Map<LocalTag, { ref: string; target: string }>();
  for (const line of output.split('\n')) {
    if (!line) continue;
    const [ref, type, object, tagTime, commitTime, peeled, target] = line.split('\0');
    if (!ref.startsWith('refs/tags/') || !oid.test(object)) throw new Error();
    const name = ref.slice('refs/tags/'.length);
    if (/[\p{C}�]/u.test(name)) continue;
    if (type === 'commit') {
      choices.set(Object.freeze({ name, kind: 'lightweight', timeMs: milliseconds(commitTime) }),
        { ref: object, target: object });
    } else if (type === 'tag' && peeled === 'commit' && oid.test(target)) {
      choices.set(Object.freeze({ name, kind: 'annotated', timeMs: milliseconds(tagTime) }),
        { ref: object, target });
    }
  }
  return choices;
}

// A...B marks exclusive sides in a single walk, including merges. No revision IDs in the output.
function* parseGraph(output: string): Generator<void, VersionGraph> {
  let startOnly = 0;
  const endOnlyMs: (number | null)[] = [];
  for (const line of output.split('\n')) {
    if (!line) continue;
    if (!/^[<>]\d+$/.test(line)) throw new Error();
    if ((startOnly + endOnlyMs.length + 1) % 4096 === 0) yield;
    if (line.startsWith('<')) startOnly++;
    else endOnlyMs.push(milliseconds(line.slice(1)));
  }
  if (!startOnly && !endOnlyMs.length) throw new Error();
  return { startOnly, endOnlyMs };
}

/** Host-local, scoped to one explicit pick. Never serialize the repository or log Git diagnostics. */
export async function openReleaseRepository(selection: RepositorySelection): Promise<Repository> {
  const { selectedRoot, signal, isTrusted } = selection;
  const allowed = () => !signal?.aborted && isTrusted() === true;
  const failure = (): Failure => ({ status: allowed() ? 'unavailable' : 'blocked' });
  if (!allowed() || !selectedRoot || !isAbsolute(selectedRoot) || /^[\\/]{2}|[\r\n\0]/.test(selectedRoot)) {
    return { status: 'blocked' };
  }

  try {
    const cwd = await realpath(selectedRoot);
    const dotGit = await lstat(join(cwd, '.git'));
    if (!dotGit.isFile() && !dotGit.isDirectory()) return failure();
    async function git(...args: string[]) {
      if (!allowed()) throw new Error();
      const { stdout } = await run('git', [
        '--no-pager', '--no-lazy-fetch', '--no-replace-objects', '--no-optional-locks',
        '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=' + devNull, ...args,
      ], {
        cwd, signal, windowsHide: true, encoding: 'utf8', timeout: 8000, maxBuffer: 4 * 1024 * 1024,
        env: {
          PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, LC_ALL: 'C',
          GIT_CONFIG_GLOBAL: devNull, GIT_CONFIG_NOSYSTEM: '1', GIT_ALLOW_PROTOCOL: '',
          GIT_TERMINAL_PROMPT: '0', GIT_CEILING_DIRECTORIES: dirname(cwd),
        },
      });
      if (!allowed()) throw new Error();
      return stdout;
    }

    async function shallow() {
      const [root, value] = (await git('rev-parse', '--show-toplevel', '--is-shallow-repository')).split('\n');
      if (await realpath(root) !== cwd || (value !== 'true' && value !== 'false')) throw new Error();
      return value === 'true';
    }
    await shallow();
    const choices = parseTags(await git('for-each-ref', format, 'refs/tags/'));
    return {
      status: 'ready', tags: Object.freeze([...choices.keys()]),
      async compare(start, end, zone) {
        if (!allowed()) return { status: 'blocked' };
        const a = choices.get(start);
        const b = choices.get(end);
        if (!a || !b || a === b) return { status: 'stale' };
        try {
          const incomplete = await shallow();
          const graph = a.target === b.target ? { startOnly: 0, endOnlyMs: [] }
            : incomplete ? 'shallow'
            : await readBatches(parseGraph(await git('rev-list', '--left-right', '--no-commit-header', '--format=%m%ct',
              a.target + '...' + b.target, '--')), allowed);
          if (!graph) return failure();
          const range = await readBatches(versionRangeSteps(start, end, graph, zone), allowed);
          if (!range) return failure();
          // Use object IDs for the walk, then reject moved/deleted refs, even a re-annotation.
          const selectedRefs = await git('for-each-ref', '--format=%(refname)%00%(objectname)',
            'refs/tags/' + start.name, 'refs/tags/' + end.name);
          const refs = new Set(selectedRefs.split('\n'));
          if (!refs.has('refs/tags/' + start.name + '\0' + a.ref)
              || !refs.has('refs/tags/' + end.name + '\0' + b.ref)
              || await shallow() !== incomplete) return { status: 'stale' };
          if (!allowed()) return { status: 'blocked' };
          return { status: 'ready', range };
        } catch {
          return failure();
        }
      },
    };
  } catch {
    return failure();
  }
}
