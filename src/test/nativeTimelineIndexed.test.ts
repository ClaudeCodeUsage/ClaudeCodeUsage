import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { buildTimelineSnapshot, sameCodexHistory, sameAntigravityHistory, type IndexedActivity } from '../nativeTimeline/indexed';
import { createEmptyAntigravityIndex } from '../providers/antigravity/antigravityIndex';
import { resolveAntigravityProjects } from '../providers/antigravity/antigravityProjects';
import { pseudonymousIdentityKey } from '../providers/codex/codexIdentity';
import { codexFixtureIdentityKey, snapshotFixture } from './codexFixtures';
import type { ClaudeUsageRecord } from '../types';

const one = '/private-canary/one/app';
const two = '/private-canary/two/app';
const roots = [one, two].map(fsPath => ({ fsPath, uri: 'file://' + fsPath }));
const day = '2026-03-09';
const time = Date.parse('2026-03-08T23:00:00Z');
const base = { timeZone: 'Asia/Shanghai', asOfDay: day, roots };
const query = { limit: 5, checkout: one, token: { isCancellationRequested: false } };

function record(cwd: string | undefined, id = 'secret-session', timestamp = new Date(time).toISOString()): ClaudeUsageRecord {
  return {
    _observedCwd: cwd, _projectPath: one, _sessionId: id, timestamp,
    get _sessionTitle(): string { throw new Error('title'); },
    get _promptText(): string { throw new Error('prompt'); },
    message: { model: 'test', usage: { input_tokens: 1, output_tokens: 0 } },
  };
}

function codex() {
  const snapshot = snapshotFixture();
  snapshot.currentManifestVerified = true;
  const total = { inputTotal: 4, outputTotal: 0 };
  const structural = { patchCalls: 0, toolCalls: 0, postPatchToolCalls: 0, compactCount: 0, taskCompleteCount: 0 };
  snapshot.coverage.period.timeZone = base.timeZone;
  snapshot.files = [{
    session: { projectKey: pseudonymousIdentityKey('salt', one), sessionKey: codexFixtureIdentityKey('codex'), role: 'root',
      startedAt: time, endedAt: time + 100 },
    total, byDay: {}, byModel: {}, byEffort: {}, structural,
    period: { timeZone: base.timeZone, indexedThrough: 1, days: {
      [day]: { total, byModel: { test: total }, byEffort: {}, structural },
    } },
  }];
  return { salt: 'salt', snapshot };
}

function antigravity() {
  const salt = 'ag';
  const projectKey = createHmac('sha256', salt).update(JSON.stringify(['antigravity-folder-v1', one])).digest('hex');
  const index = createEmptyAntigravityIndex(salt);
  const fileKey = codexFixtureIdentityKey('ag');
  const total = { inputTotal: 4, outputTotal: 0 };
  const models = { test: total };
  index.files[fileKey] = {
    projectKey, projectCatalogRevision: codexFixtureIdentityKey('catalog'), fileKey,
    sessionKey: codexFixtureIdentityKey('session'), shortId: 'secret', role: 'root', size: 3, byteOffset: 3,
    mtimeMs: 1, ino: 1, maxStepIndex: 1, seenStepCount: 1, hadTruncation: false,
    firstTimestamp: time, lastTimestamp: time + 200, turns: 1, checkpoints: 0, subagentCalls: 0,
    total, models, efforts: {}, qualityFlags: {},
    utcHours: { '2026-03-08T23': { tokens: total, turns: 1, checkpoints: 0, models } },
  };
  const projectLabels = resolveAntigravityProjects(index, {
    revision: codexFixtureIdentityKey('catalog'), roots: [{ key: projectKey, path: one }],
  });
  return { salt, snapshot: { index, projectLabels } };
}

test('lazy project history uses only observed cwd, protects session identities and seeks pages in memory', async () => {
  let walks = 0;
  const records = [record(one), record(one), record(two, 'other'), record(undefined, 'hint'),
    record(one, 'older', '2024-02-29T14:00:00Z'), record(one, 'missing-clock', '2026-03-07')];
  const snapshot = buildTimelineSnapshot('v1', { ...base, claude: {
    *[Symbol.iterator]() { walks++; yield* records; },
  } });
  assert.equal(walks, 0);
  const page = await snapshot.readDays({ ...query, limit: 1 });
  assert.deepEqual(page, [{ day, sessionCount: 1, providers: ['claude'], observedAt: time, coverage: 'partial' }]);
  const sessions = snapshot.sessions({ checkout: one, revision: 'v1', day, timeZone: base.timeZone })!.rows;
  assert.deepEqual(sessions, [{ provider: 'claude', observedAt: time, models: ['test'], inputTokens: 2, outputTokens: 0 }]);
  assert.deepEqual(await snapshot.readDays({ ...query, through: '2026-03-08' }),
    [{ ...page[0], day: '2024-02-29', observedAt: Date.parse('2024-02-29T14:00:00Z') }]);
  assert.equal(walks, 1);
  assert.deepEqual(snapshot.sessions({ checkout: one, revision: 'v2', day, timeZone: base.timeZone }), undefined);
  assert.equal((await snapshot.readDays({ ...query, checkout: two }))[0].observedAt, time);
  assert.equal(walks, 1);
  assert.doesNotMatch(JSON.stringify([page, sessions]), /secret|private|salt/);
});

test('actual daily history binds all sources independently, rejects repo aliases, and never invents an instant', async () => {
  const input: IndexedActivity = { ...base, claude: [record(one)], codex: codex(), antigravity: antigravity() };
  const snapshot = buildTimelineSnapshot('v1', input);
  const page = await snapshot.readDays(query);
  assert.deepEqual(page[0].providers, ['claude', 'codex', 'antigravity-inferred']);
  assert.equal(page[0].observedAt, time + 200);
  const sessions = snapshot.sessions({ checkout: one, revision: 'v1', day, timeZone: base.timeZone })!.rows;
  assert.deepEqual(sessions.map(s => [s.provider, s.observedAt]), [
    ['claude', time], ['codex', time + 100], ['antigravity-inferred', time + 200],
  ]);
  assert.deepEqual(await snapshot.readDays({ ...query, checkout: two }), []);
  const source = codex();
  const session = source.snapshot.files[0].session;
  session.projectKey = pseudonymousIdentityKey('salt', 'repo:host/one/app');
  assert.deepEqual(await buildTimelineSnapshot('v2', { ...base, codex: source }).readDays(query), []);
  session.projectKey = pseudonymousIdentityKey('salt', one);
  session.startedAt = session.endedAt = time - 86_400_000;
  assert.deepEqual(await buildTimelineSnapshot('v3', { ...base, codex: source }).readDays(query), []);
  const mixed = buildTimelineSnapshot('v4', { ...base, codex: source, claude: [record(one)] });
  assert.equal((await mixed.readDays(query))[0].observedAt, time);
  assert.equal(mixed.sessions({ checkout: one, revision: 'v4', day, timeZone: base.timeZone })!.rows[1].observedAt, undefined);
});

test('unmatched, stale, cleared and date-only evidence stays out of the native view', async () => {
  const ag = antigravity();
  ag.snapshot.projectLabels = undefined;
  for (const input of [{ claude: [record(undefined)] }, { claude: [record(one, 'unknown')] },
    { claude: [record(one, 'date-only', '2026-03-09')] }, { antigravity: ag }, {}]) {
    assert.deepEqual(await buildTimelineSnapshot('v', { ...base, ...input }).readDays(query), []);
  }
});

test('Codex uses verified within-day observations from intermediate days, never a neighboring bucket', async () => {
  const source = codex();
  const file = source.snapshot.files[0];
  file.session.startedAt = time - 86_400_000;
  file.session.endedAt = time + 86_400_000;
  const slice = file.period!.days[day];
  slice.firstObservedAt = time;
  slice.lastObservedAt = time + 1000;
  const read = () => buildTimelineSnapshot('v', { ...base, codex: source }).readDays(query);
  assert.equal((await read())[0]?.observedAt, time + 1000);
  slice.lastObservedAt = time + 86_400_000;
  assert.equal((await read())[0]?.observedAt, time);
  file.period!.timeZone = 'UTC';
  assert.deepEqual(await read(), []);
});

test('identical provider polls keep the current selection, activity or inferred binding changes revoke it', () => {
  const first = codex().snapshot;
  const next = codex().snapshot;
  Object.defineProperty(next.files[0].session, 'sessionTitle', { get() { throw new Error('title'); } });
  assert.ok(sameCodexHistory(first, next));
  next.files[0].period!.days[day].lastObservedAt = time + 6;
  assert.equal(sameCodexHistory(first, next), false);
  const ag = antigravity().snapshot;
  const other = antigravity().snapshot;
  assert.ok(sameAntigravityHistory(ag, other));
  other.projectLabels = undefined;
  assert.equal(sameAntigravityHistory(ag, other), false);
});

test('discard impossible instants and retain the coverage warning even when only a different source qualifies', async () => {
  const invalid = record(one, 'same', '2026-02-29T16:17:21Z');
  const valid = record(one, 'same', '2026-03-01T01:23:45Z');
  const snapshot = buildTimelineSnapshot('v', { ...base, timeZone: 'UTC', claude: [valid, invalid] });
  assert.equal((await snapshot.readDays(query))[0].observedAt, Date.parse(valid.timestamp));
  const partial = buildTimelineSnapshot('v', { ...base, claude: [record(undefined)], codex: codex() });
  assert.equal((await partial.readDays(query))[0].coverage, 'partial');
});

test('large cold projections yield to cancellation and retry from a fresh iterable', async () => {
  const token = { isCancellationRequested: false };
  let reads = 0;
  const claude = { *[Symbol.iterator]() {
    for (let i = 0; i < 10_000; i++) {
      reads++;
      yield record(one, 'same', new Date(time + i).toISOString());
    }
  } };
  const snapshot = buildTimelineSnapshot('v', { ...base, claude });
  setImmediate(() => { token.isCancellationRequested = true; });
  const cancelled = await snapshot.readDays({ ...query, token });
  assert.equal(cancelled.length, 0);
  assert.ok(reads < 10_000);
  assert.equal((await snapshot.readDays(query))[0].observedAt, time + 9999);
});

test('unknown model, unlinked activity and restored directory hints cannot erase or invent a dated session', async () => {
  const noModel = record(one, 'kept');
  delete noModel.message.model;
  const missing = record(one, 'unknown', '2026-03-09T01:12:13Z');
  const data = buildTimelineSnapshot('v', { ...base, claude: [noModel, missing, record(undefined)] });
  const rows = await data.readDays(query);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].coverage, 'partial');
  assert.equal(rows[0].observedAt, time);
  assert.equal(data.sessions({ revision: 'v', timeZone: base.timeZone, checkout: one, day })!.rows.length, 1);
});

test('Codex UTC fallback cannot borrow a time from a rejected period', async () => {
  const source = codex();
  const f = source.snapshot.files[0];
  const slice = f.period!.days[day];
  source.snapshot.coverage.period.timeZone = f.period!.timeZone = 'UTC';
  f.byDay = { [day]: f.total };
  slice.firstObservedAt = Date.parse(day + 'T01:00:00Z');
  const read = () => buildTimelineSnapshot('v', { ...base, timeZone: 'UTC', codex: source }).readDays(query);
  assert.equal((await read())[0]?.observedAt, slice.firstObservedAt);
  Object.assign(f.period!, { lineageVersion: 99 });
  assert.deepEqual(await read(), []);
  delete f.period!.lineageVersion;
  slice.byModel = { inflated: { inputTotal: 8, outputTotal: 0 } };
  assert.deepEqual(await read(), []);
});

for (const provider of ['codex', 'antigravity'] as const) {
  test(provider + ' yields during cold binding, cancels early, retries and reuses 12000 indexed files', async t => {
    const size = 12000;
    const cx = codex(), ag = antigravity();
    const original = cx.snapshot.files[0];
    const labels = ag.snapshot.projectLabels!;
    const [firstId, label] = [...labels][0];
    const file = ag.snapshot.index.files[firstId];
    labels.clear();
    let visits = 0;
    if (provider === 'codex') {
      cx.snapshot.files = Array.from({ length: size }, (_, i) => {
        const session = { ...original.session, sessionKey: codexFixtureIdentityKey('item-' + i) };
        return { ...original, get session() { visits++; return session; } };
      });
    } else {
      for (let i = 0; i < size; i++) {
        const key = codexFixtureIdentityKey('ag-' + i);
        ag.snapshot.index.files[key] = { ...file, fileKey: key };
        labels.set(key, { get key() { visits++; return label.key; }, name: label.name });
      }
    }
    const data = provider === 'codex' ? { codex: cx } : { antigravity: ag };
    const view = buildTimelineSnapshot('v', { ...base, ...data });
    const token = { isCancellationRequested: false };
    setImmediate(() => { token.isCancellationRequested = true; });
    assert.deepEqual(await view.readDays({ ...query, token }), []);
    t.diagnostic('fields observed before cancellation: ' + visits);
    assert.ok(visits > 0 && visits < size);
    let beats = 0;
    const timer = setInterval(() => { beats++; }, 1);
    const start = performance.now();
    try {
      const page = await view.readDays(query);
      assert.equal(page.length, 1);
      const warm = performance.now(), scans = visits;
      assert.deepEqual(await view.readDays(query), page);
      assert.equal(visits, scans);
      t.diagnostic('cold ms ' + Math.round(warm - start) + ', warm ms ' +
        (performance.now() - warm).toFixed(2) + ', event loop ticks ' + beats);
      assert.ok(beats > 1);
    } finally { clearInterval(timer); }
  });
}

test('one shared session page exposes only day-local totals, safe models and genuine evidence', async () => {
  const rows = [record(one, 'private-session'), record(one, 'private-session'),
    record(one, 'private-session', '2026-03-07T21:00:00Z'), record(one, 'z')];
  rows[0].message.model = '/sensitive/location';
  rows[1].message.model = 'model-two';
  rows[1].message.usage!.output_tokens = 9;
  delete rows[3].message.model;
  const data = buildTimelineSnapshot('v', { ...base, claude: rows });
  const target = { revision: 'v', checkout: one, day, timeZone: base.timeZone };
  const page = await data.readDays(query);
  assert.equal(page[0].sessionCount, 2);
  const sessions = data.sessions(target)!.rows;
  assert.deepEqual(sessions[0], { provider: 'claude', observedAt: time, models: ['model-two'],
    inputTokens: 2, outputTokens: 9 });
  assert.deepEqual(sessions[1], { provider: 'claude', observedAt: time, models: [],
    inputTokens: 1, outputTokens: 0 });
  assert.doesNotMatch(JSON.stringify(sessions), /private|sensitive|h-[0-9a-f]{32}/);
});

test('session pages use shared ordinal boundaries and never leak private session handles', async () => {
  const rows = Array.from({ length: 51 }, (_, i) => {
    const row = record(one, 'private-' + String(i).padStart(2, '0'));
    row.message.usage!.output_tokens = i;
    return row;
  });
  const target = { revision: 'v', checkout: one, day, timeZone: base.timeZone };
  const data = buildTimelineSnapshot('v', { ...base, claude: rows });
  await data.readDays(query);
  for (const start of [0, 25, 50]) {
    const page = data.sessions(target, start)!;
    assert.equal(page.total, 51);
    assert.equal(page.rows.length, Math.min(25, 51 - start));
    assert.equal(page.rows[0].outputTokens, start);
    assert.doesNotMatch(JSON.stringify(page), /private|h-[0-9a-f]{32}/);
  }
  for (const start of [1, -25, 75, NaN]) assert.equal(data.sessions(target, start), undefined);
  assert.equal(data.sessions({ ...target, day: '2026-03-08' }), undefined);
  assert.equal(data.sessions({ ...target, timeZone: 'UTC' }), undefined);
});
