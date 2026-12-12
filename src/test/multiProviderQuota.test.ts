import * as assert from 'node:assert/strict';
import { test } from 'node:test';
import { multiProviderQuota } from '../multiProviderQuota';
import type { ProviderLimitSnapshot, ProviderLimitWindow } from '../providers/providerTypes';

const now = Date.parse('2026-12-12T08:00:00Z');
const resetsAt = now + 3_600_000;
const isoReset = new Date(resetsAt).toISOString();
const weekly = { windowMinutes: 10_080, usedPercent: 72.5, resetsAt };
const fiveHour = { windowMinutes: 300, usedPercent: 13, resetsAt };

function snapshot(provider: 'antigravity' | 'codex', ...windows: ProviderLimitWindow[]): ProviderLimitSnapshot {
  return {
    provider, windows, observedAt: now - 1_000,
    source: provider === 'codex' ? 'local-log' : 'cli-usage',
    confidence: 'last-observed',
  };
}

test('Claude prefers generic windows and keeps zero use distinct from absent and model-only limits', () => {
  const usage = {
    seven_day: { utilization: 12.6, resets_at: isoReset },
    limits: [
      { kind: 'weekly_scoped', group: 'weekly', percent: 100, is_active: true },
      { kind: 'weekly_all', percent: 56, resets_at: isoReset },
      { kind: 'session', percent: 0, resets_at: null },
    ],
  };
  const input = { provider: 'claude' as const, usage };
  assert.deepEqual(multiProviderQuota(input, 'weekly', now), { usedPercent: 56, resetsAt });
  assert.deepEqual(multiProviderQuota(input, 'fiveHour', now), { usedPercent: 0 });
  assert.equal(multiProviderQuota({ ...input, usage: { ...usage, limits: usage.limits.slice(0, 1) } }, 'weekly', now), undefined);
  assert.equal(multiProviderQuota({ ...input, usage: null }, 'weekly', now), undefined);
  assert.equal(multiProviderQuota({ ...input, usage: { seven_day_opus: usage.seven_day } }, 'weekly', now), undefined);
  assert.deepEqual(multiProviderQuota({ ...input, usage: { seven_day: usage.seven_day } }, 'weekly', now),
    { usedPercent: 12.6, resetsAt });
});

test('Claude never turns a malformed or expired reading into a fresh zero', () => {
  const provider = 'claude' as const;
  for (const percent of [undefined, NaN, Infinity, -1, 101]) {
    const limits = [{ kind: 'weekly_all', percent, resets_at: isoReset }];
    assert.equal(multiProviderQuota({ provider, usage: { limits } }, 'weekly', now), undefined);
  }
  for (const resets_at of ['invalid', new Date(now).toISOString()]) {
    const usage = { five_hour: { utilization: 80, resets_at } };
    assert.equal(multiProviderQuota({ provider, usage }, 'fiveHour', now), undefined);
  }
  assert.equal(multiProviderQuota({ provider, usage: { five_hour: { utilization: NaN, resets_at: null } } }, 'fiveHour', now), undefined);
});

test('Codex selects only the requested current local-log window and preserves used percentages', () => {
  const provider = 'codex' as const;
  const limit = snapshot(provider, fiveHour, weekly);
  assert.deepEqual(multiProviderQuota({ provider, limit }, 'weekly', now), { usedPercent: 72.5, resetsAt });
  assert.deepEqual(multiProviderQuota({ provider, limit }, 'fiveHour', now), { usedPercent: 13, resetsAt });
  for (const invalid of [
    null, snapshot(provider, fiveHour), snapshot(provider, { ...weekly, resetsAt: undefined }),
    snapshot(provider, { ...weekly, resetsAt: now }), snapshot(provider, { ...weekly, usedPercent: NaN }),
    snapshot(provider, { ...weekly, usedPercent: 101 }), { ...limit, limitId: 'codex-spark', limitName: 'Codex' },
  ]) {
    assert.equal(multiProviderQuota({ provider, limit: invalid }, 'weekly', now), undefined);
  }
});

test('Antigravity selects the most used live pool separately for each requested window', () => {
  const provider = 'antigravity' as const;
  const gemini = { ...snapshot(provider, weekly, fiveHour), limitName: 'Gemini Models' };
  const other = {
    ...snapshot(provider, { ...weekly, usedPercent: 35 }, { ...fiveHour, usedPercent: 99 }),
    limitName: 'Claude and GPT models',
  };
  const limits = Object.freeze([gemini, other, snapshot(provider, { ...weekly, usedPercent: 100, resetsAt: now })]);
  const input = { provider, limits, limit: other };
  assert.deepEqual(multiProviderQuota(input, 'weekly', now), { usedPercent: 72.5, resetsAt, groupLabel: gemini.limitName });
  assert.deepEqual(multiProviderQuota(input, 'fiveHour', now), { usedPercent: 99, resetsAt, groupLabel: other.limitName });
});

test('Antigravity falls back to the primary pool only without a pool list, never to another duration', () => {
  const provider = 'antigravity' as const;
  const limit = snapshot(provider, { windowMinutes: 10_080, usedPercent: 0 });
  const input = { provider, limits: [], limit };
  assert.deepEqual(multiProviderQuota(input, 'weekly', now), { usedPercent: 0 });
  assert.equal(multiProviderQuota(input, 'fiveHour', now), undefined);
  const limits = [snapshot(provider, fiveHour, { ...weekly, usedPercent: Infinity })];
  assert.equal(multiProviderQuota({ ...input, limits }, 'weekly', now), undefined);
});

test('untrusted snapshots and invalid reset dates do not produce quota readings', () => {
  for (const invalid of [{ observedAt: NaN }, { confidence: 'unknown' as const }, { windows: [{ ...weekly, resetsAt: Number.MAX_VALUE }] }]) {
    const codex = { ...snapshot('codex', weekly), ...invalid };
    const ag = { ...snapshot('antigravity', weekly), ...invalid };
    assert.equal(multiProviderQuota({ provider: 'codex', limit: codex }, 'weekly', now), undefined);
    assert.equal(multiProviderQuota({ provider: 'antigravity', limits: [ag], limit: ag }, 'weekly', now), undefined);
  }
});

test('Claude uses only unambiguous global readings and retains legacy fallback for unrecognized entries', () => {
  const provider = 'claude' as const;
  const entry = { kind: 'weekly_all', percent: 33, resets_at: isoReset };
  for (const limits of [[entry, entry], [{ ...entry, scope: { surface: 'other' } }]]) {
    assert.equal(multiProviderQuota({ provider, usage: { limits } }, 'weekly', now), undefined);
  }
  const usage = { limits: [{ kind: 'unknown' }], five_hour: { utilization: 8.4, resets_at: isoReset } };
  assert.deepEqual(multiProviderQuota({ provider, usage }, 'fiveHour', now), { usedPercent: 8.4, resetsAt });
});
