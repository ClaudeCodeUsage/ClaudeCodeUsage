import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';
import { setCustomModelPricing } from '../pricing';
import { scanAntigravityManifest } from '../providers/antigravity/antigravityDiscovery';
import {
  createEmptyAntigravityIndex,
  updateAntigravityIndex,
} from '../providers/antigravity/antigravityIndex';
import {
  AntigravityProviderSnapshot,
  buildAntigravityMonthDailyView,
  buildAntigravityUsageView,
} from '../providers/antigravity/antigravityUsage';
import {
  ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS,
  ANTIGRAVITY_SUBAGENT_TRANSCRIPT_ROWS,
  ANTIGRAVITY_TIMEZONE_TRANSCRIPT_ROWS,
  serializeTranscriptLines,
} from './antigravityFixtures';

async function buildSnapshotFromFixtures(
  t: { after: (fn: () => Promise<void> | void) => void },
): Promise<AntigravityProviderSnapshot> {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'ccu-ag-usage-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));

  const brain = path.join(tmp, 'brain');
  for (const [id, rows] of [
    ['root-conv', ANTIGRAVITY_ROOT_TRANSCRIPT_ROWS],
    ['sub-conv', ANTIGRAVITY_SUBAGENT_TRANSCRIPT_ROWS],
    ['tz-conv', ANTIGRAVITY_TIMEZONE_TRANSCRIPT_ROWS],
  ] as const) {
    const dir = path.join(brain, id, '.system_generated', 'logs');
    await mkdir(dir, { recursive: true });
    await writeFile(path.join(dir, 'transcript.jsonl'), serializeTranscriptLines(rows), 'utf8');
  }
  const manifest = await scanAntigravityManifest([brain], 'usage-salt');
  const updated = await updateAntigravityIndex(createEmptyAntigravityIndex('usage-salt'), manifest);
  return {
    provider: 'antigravity',
    index: updated.index,
    limits: [],
    limit: null,
  };
}

test('buildAntigravityUsageView preserves today <= last30Days <= allTime and exact timezone bucketing', async (t) => {
  const snapshot = await buildSnapshotFromFixtures(t);
  const now = Date.parse('2026-11-29T10:00:00Z');

  const shanghaiView = buildAntigravityUsageView(snapshot, {
    timeZone: 'Asia/Shanghai',
    now,
  });
  // In Asia/Shanghai, 2026-11-28T17:30:00Z is 2026-11-29 01:30 (+08:00), so ALL 3 conversations fall on 2026-11-29!
  assert.equal(shanghaiView.snapshotDay, '2026-11-29');
  assert.equal(shanghaiView.today.hourly.length, 24);
  assert.equal(shanghaiView.last30Days.daily.length, 30);
  assert.equal(shanghaiView.today.totals.processed, shanghaiView.allTime.totals.processed);
  assert.ok(shanghaiView.today.totals.processed <= shanghaiView.last30Days.totals.processed);
  assert.ok(shanghaiView.last30Days.totals.processed <= shanghaiView.allTime.totals.processed);

  const utcView = buildAntigravityUsageView(snapshot, {
    timeZone: 'UTC',
    now,
  });
  // In UTC, tz-conv falls on 2026-11-28, so today < last30Days == allTime
  assert.ok(utcView.today.totals.processed < utcView.last30Days.totals.processed);
  assert.equal(utcView.last30Days.totals.processed, utcView.allTime.totals.processed);
  assert.equal(utcView.allTime.monthly.map((m) => m.month).join(','), '2026-11');

  // Month -> Day drill-down matches rolling daily totals for 2026-11
  const monthDetail = buildAntigravityMonthDailyView(snapshot, '2026-11', 'UTC');
  assert.deepEqual(
    monthDetail.days.map((d) => d.day),
    ['2026-11-28', '2026-11-29'],
  );
  assert.equal(monthDetail.hourlyByDay['2026-11-28']?.length, 24);
});

test('buildAntigravityUsageView prices builtin Gemini 4 models, leaves checkpoint unpriced, and honors customModelPricing', async (t) => {
  const snapshot = await buildSnapshotFromFixtures(t);
  const now = Date.parse('2026-11-29T10:00:00Z');

  try {
    setCustomModelPricing('');
    const builtinView = buildAntigravityUsageView(snapshot, { timeZone: 'UTC', now });
    const neonBuiltin = builtinView.allTime.models.find((m) => m.model === 'gemini-4-neon-xhigh');
    const ckptBuiltin = builtinView.allTime.models.find((m) => m.model === 'checkpoint');
    const proBuiltin = builtinView.allTime.models.find((m) => m.model === 'gemini-2.5-pro');

    assert.equal(neonBuiltin?.priced, true);
    assert.equal(neonBuiltin?.pricingSource, 'builtin');
    assert.ok((neonBuiltin?.apiEquivalent.equivalentUsd ?? 0) > 0);
    assert.equal(ckptBuiltin?.priced, false);
    assert.equal(proBuiltin?.priced, true);
    assert.equal(proBuiltin?.pricingSource, 'builtin');
    assert.ok((proBuiltin?.apiEquivalent.equivalentUsd ?? 0) > 0);

    setCustomModelPricing(
      JSON.stringify({
        'gemini-4-neon': { input: 6, output: 30, cacheRead: 0.6 },
      }),
    );
    const customView = buildAntigravityUsageView(snapshot, { timeZone: 'UTC', now });
    const neonAfter = customView.allTime.models.find((m) => m.model === 'gemini-4-neon-xhigh');
    assert.equal(neonAfter?.priced, true);
    assert.equal(neonAfter?.pricingSource, 'custom');
    assert.ok((neonAfter?.apiEquivalent.equivalentUsd ?? 0) > (neonBuiltin?.apiEquivalent.equivalentUsd ?? 0));
    assert.ok(customView.allTime.apiEquivalent.equivalentUsd > builtinView.allTime.apiEquivalent.equivalentUsd);
  } finally {
    setCustomModelPricing('');
  }
});
