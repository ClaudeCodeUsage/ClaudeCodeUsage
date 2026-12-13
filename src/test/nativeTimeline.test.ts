import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import {
  NativeTimeline, type ActivityDay, type DayQuery, type HistorySnapshot, type SessionListTarget,
} from '../nativeTimeline/provider';

const a = 'file:///private-canary/one/app';
const b = 'file:///private-canary/two/app';
const other = 'file:///private-canary/three/app';
const token = { isCancellationRequested: false };

function activity(day: string, at = day + 'T12:00:00Z'): ActivityDay {
  return { day, sessionCount: 1, observedAt: Date.parse(at), providers: ['claude'], coverage: 'complete' };
}

function fixture() {
  const roots = [a, b, other];
  const matches = new Map([[a, 'key-one'], [b, 'key-two']]);
  const days = new Map([
    ['key-one', [activity('2026-11-01'), activity('2026-10-31'), activity('2024-02-29')]],
    ['key-two', [activity('2026-11-01'), activity('2026-10-30')]],
  ]);
  const reads: DayQuery[] = [];
  const opened: SessionListTarget[] = [];
  let snapshot: HistorySnapshot | undefined = {
    revision: 'private-revision', timeZone: 'UTC', matches,
    async readDays(query) {
      reads.push(query);
      const rows = days.get(query.checkout)!;
      return rows.filter(row => !query.through || row.day <= query.through).slice(0, query.limit);
    },
  };
  const timeline = new NativeTimeline({
    current: () => snapshot,
    openSessionList: target => { opened.push(target); return true; },
  }, () => roots);
  return {
    timeline, reads, opened, roots, matches, days,
    replace(changes: Partial<HistorySnapshot>) { snapshot = { ...snapshot!, ...changes }; },
    clear() { snapshot = undefined; },
  };
}

test('only exact, uniquely bound open roots request days, never a file, descendant or repository alias', async () => {
  const { timeline, reads, matches } = fixture();
  for (const uri of [a + '/src', a + '/f.ts', a + '-fork', a + '?ref=1', other, 'git:/app']) {
    assert.deepEqual(await timeline.provide(uri, {}, token), { items: [] });
  }
  assert.equal(reads.length, 0);
  const page = await timeline.provide(b, {}, token);
  assert.deepEqual(page?.items.map(item => item.rootNumber), [2, 2]);
  assert.deepEqual(reads.map(r => r.checkout), ['key-two']);
  matches.set(a, 'key-two');
  assert.deepEqual(await timeline.provide(b, {}, token), { items: [] });
  assert.deepEqual(await timeline.provide(undefined, {}, token), { items: [] });
  assert.equal(reads.length, 1);
});

test('merged pages keep timestamp ties, stable IDs and separate days across same-name roots', async () => {
  const { timeline, reads } = fixture();
  const all = (await timeline.provide(undefined, {}, token))!;
  assert.deepEqual(all.items.map(row => [row.rootNumber, row.day]), [
    [1, '2026-11-01'], [2, '2026-11-01'], [1, '2026-10-31'], [2, '2026-10-30'], [1, '2024-02-29'],
  ]);
  const ids = all.items.map(row => row.id);
  assert.equal(new Set(ids).size, 5);
  assert.equal(all.cursor, undefined);
  reads.length = 0;
  let cursor: string | undefined;
  for (const id of ids) {
    const page = (await timeline.provide(undefined, { limit: 1, cursor }, token))!;
    assert.deepEqual(page.items.map(item => item.id), [id]);
    assert.doesNotMatch(JSON.stringify(page), /key-|private-|file:|\/app/);
    cursor = page.cursor;
  }
  assert.equal(cursor, undefined);
  assert.ok(reads.every(read => read.limit <= 3));
  assert.ok(reads.some(read => read.through === '2026-10-30'));
});

test('time orders roots before ordinal and paging stays bounded even on an unlimited request', async () => {
  const { timeline, days, reads } = fixture();
  days.set('key-one', Array.from({ length: 150 }, (_, i) =>
    activity(new Date(Date.UTC(2026, 10, 1 - i)).toISOString().slice(0, 10))));
  days.set('key-two', [activity('2026-11-01', '2026-11-01T12:01:00Z')]);
  for (const limit of [undefined, 1e7]) {
    const first = (await timeline.provide(undefined, { limit }, token))!;
    assert.equal(first.items.length, 50);
    assert.equal(first.items[0].rootNumber, 2);
    const next = (await timeline.provide(undefined, { cursor: first.cursor }, token))!;
    assert.equal(next.items[0].day, days.get('key-one')![49].day);
    assert.ok(reads.every(read => read.limit <= 52));
  }
});

test('only real observations on the configured civil day qualify, including DST gaps, folds and leap days', async () => {
  const { timeline, replace, days } = fixture();
  replace({ timeZone: 'America/New_York' });
  const fall = activity('2026-11-01', '2026-11-02T04:59:59Z');
  const spring = activity('2026-03-08', '2026-03-09T03:59:59Z');
  days.set('key-one', [
    { ...activity('2026-12-02'), observedAt: undefined },
    { ...activity('2026-12-01'), observedAt: NaN },
    fall, activity('2026-10-31', '2026-11-01T04:00:00Z'),
    spring, activity('2026-03-07', '2026-03-08T05:00:00Z'),
    activity('2026-02-29'), activity('2024-02-29'),
  ]);
  const page = (await timeline.provide(a, {}, token))!;
  assert.deepEqual(page.items.map(row => row.timestamp), [
    fall.observedAt, spring.observedAt, activity('2024-02-29').observedAt,
  ]);
  for (const instant of ['2026-11-01T05:30:00Z', '2026-11-01T06:30:00Z']) {
    days.set('key-one', [activity('2026-11-01', instant)]);
    assert.equal((await timeline.provide(a, {}, token))?.items[0].timestamp, Date.parse(instant));
  }
  replace({ timeZone: 'Invalid/Zone' });
  assert.deepEqual(await timeline.provide(a, {}, token), { items: [] });
});

test('partial coverage and inferred Antigravity are explicit and projection excludes source fields', async () => {
  const { timeline, days } = fixture();
  const row: ActivityDay = {
    ...activity('2026-05-01'), coverage: 'partial', providers: ['codex', 'antigravity-inferred'],
  };
  const untrusted = { ...row, title: 'title-canary', id: 'session-canary',
    get prompt() { throw new Error('no body access'); } };
  days.set('key-one', [untrusted, { ...activity('2026-04-30'), providers: [] },
    { ...activity('2026-04-29'), providers: ['antigravity' as never] }]);
  const page = (await timeline.provide(a, {}, token))!;
  assert.equal(page.items.length, 1);
  assert.equal(page.items[0].coverage, 'partial');
  assert.deepEqual(page.items[0].providers, ['codex', 'antigravity-inferred']);
  assert.doesNotMatch(JSON.stringify(page), /canary|session-canary|key-one|private-revision/);
});

test('cursor and navigation are scoped to the snapshot, root and operation, with no retained per-row handles', async () => {
  const { timeline, reads, opened, replace, roots, clear } = fixture();
  const first = (await timeline.provide(b, { limit: 1 }, token))!;
  const { handle, id } = first.items[0];
  assert.ok(first.cursor);
  for (const forged of [undefined, null, {}, id, handle + '!', first.cursor, 'x'.repeat(4096)]) {
    assert.equal(await timeline.open(forged), false);
  }
  await timeline.provide(undefined, { cursor: first.cursor }, token);
  await timeline.provide(a, { cursor: first.cursor }, token);
  await timeline.provide(b, { cursor: first.cursor + '!' }, token);
  assert.equal(reads.length, 1);
  assert.equal(await timeline.open(handle), true);
  assert.deepEqual(opened, [{ checkout: 'key-two', day: '2026-11-01', revision: 'private-revision', timeZone: 'UTC' }]);
  replace({ revision: 'new' });
  assert.equal(await timeline.open(handle), false);
  assert.deepEqual(await timeline.provide(b, { cursor: first.cursor }, token), { items: [] });
  const updated = (await timeline.provide(b, {}, token))!.items[0];
  assert.equal(updated.id, id);
  assert.notEqual(updated.handle, handle);
  roots.reverse();
  assert.equal(await timeline.open(updated.handle), false);
  clear();
  assert.equal(await timeline.open(updated.handle), false);
  assert.deepEqual(await timeline.provide(b, {}, token), { items: [] });
  assert.equal(opened.length, 1);
});

test('cancellation, snapshot replacement, refresh and disposal retire pending reads and navigation', async () => {
  for (const action of ['cancel', 'replace', 'refresh', 'dispose']) {
    const { timeline, replace, reads } = fixture();
    assert.equal(await timeline.provide(a, {}, { isCancellationRequested: true }), undefined);
    assert.equal(reads.length, 0);
    const source = { isCancellationRequested: false };
    let scan!: DayQuery['token'];
    let finish!: (rows: ActivityDay[]) => void;
    replace({ readDays(query) {
      scan = query.token;
      return new Promise(resolve => { finish = resolve; });
    } });
    const pending = timeline.provide(undefined, {}, source);
    if (action === 'cancel') source.isCancellationRequested = true;
    if (action === 'replace') replace({ revision: 'different' });
    if (action === 'refresh') timeline.refresh();
    if (action === 'dispose') timeline.dispose();
    if (action !== 'replace') assert.equal(scan.isCancellationRequested, true, action);
    finish([activity('2026-11-01')]);
    assert.equal(await pending, undefined);
  }
});

test('list navigation rechecks after activation, even when the data revision stays the same', async () => {
  for (const action of ['current', 'refresh', 'dispose']) {
    let delivered = false;
    let resume!: () => void;
    const activation = new Promise<void>(resolve => { resume = resolve; });
    const snapshot: HistorySnapshot = {
      revision: 'same', timeZone: 'UTC', matches: new Map([[a, 'one']]),
      async readDays() { return [activity('2026-01-01')]; },
    };
    const timeline = new NativeTimeline({
      current: () => snapshot,
      async openSessionList(_target: SessionListTarget, isCurrent: () => boolean) {
        await activation;
        if (!isCurrent()) return false;
        return delivered = true;
      },
    }, () => [a]);
    const page = (await timeline.provide(a, {}, token))!;
    const pending = timeline.open(page.items[0].handle);
    if (action === 'dispose') timeline.dispose();
    if (action === 'refresh') timeline.refresh();
    resume();
    assert.equal(await pending, action === 'current');
    assert.equal(delivered, action === 'current');
  }
});

test('a failed read from a replaced snapshot cannot clear a newer page', async () => {
  const { timeline, replace } = fixture();
  let fail!: () => void;
  replace({ readDays: () => new Promise((_, reject) => { fail = () => reject(new Error('private')); }) });
  const pending = timeline.provide(a, {}, token);
  replace({ revision: 'new' });
  fail();
  assert.equal(await pending, undefined);
});
