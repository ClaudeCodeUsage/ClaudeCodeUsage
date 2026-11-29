import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import * as os from 'node:os';
import * as path from 'node:path';

import { calculateCostFromPricing, getStrictModelPricing, setCustomModelPricing } from '../pricing';
import { AntigravityProvider } from '../providers/antigravity/antigravityProvider';
import {
  antigravityPoolForModel,
  AntigravityQuotaFetcherService,
  buildAgyExecInvocation,
  buildAntigravityWeeklyValue,
  parseAgyUsageOutput,
  resolveAgyBinary,
} from '../providers/antigravity/antigravityQuota';
import {
  antigravityQuotaCapturesFromLimits,
  antigravityWeeklyObservations,
  createEmptyQuotaObservationStore,
  mergeQuotaCaptures,
} from '../quotaObservationStore';
import { MOCK_AGY_USAGE_JSON_SUCCESS } from './antigravityFixtures';

test('parseAgyUsageOutput parses both quota pools and clears 1970-01-01 reset sentinel', () => {
  const now = Date.parse('2026-11-29T10:00:00Z');
  const parsed = parseAgyUsageOutput(MOCK_AGY_USAGE_JSON_SUCCESS, now);
  assert.equal(parsed.ok, true);
  if (!parsed.ok) return;

  assert.equal(parsed.limits.length, 2);
  const gemini = parsed.limits.find((l) => l.limitName === 'Gemini Models');
  const claudeGpt = parsed.limits.find((l) => l.limitName === 'Claude and GPT models');
  assert.ok(gemini);
  assert.ok(claudeGpt);

  const gemWeekly = gemini.windows.find((w) => w.windowMinutes === 10_080);
  const gem5h = gemini.windows.find((w) => w.windowMinutes === 300);
  assert.ok(gemWeekly);
  assert.ok(gem5h);
  assert.ok(Math.abs(gemWeekly.usedPercent - 1) <= 0.2);
  assert.equal(gemWeekly.resetsAt, Date.parse('2026-12-06T07:09:57Z'));
  assert.equal(gem5h.resetsAt, Date.parse('2026-11-29T12:09:57Z'));

  const threePWeekly = claudeGpt.windows.find((w) => w.windowMinutes === 10_080);
  assert.ok(threePWeekly);
  assert.equal(threePWeekly.usedPercent, 0);
  assert.equal(threePWeekly.resetsAt, undefined);

  assert.equal(parsed.primary?.limitName, 'Gemini Models');
});

test('parseAgyUsageOutput rejects malformed JSON and error statuses', () => {
  assert.deepEqual(parseAgyUsageOutput('{not-json'), { ok: false, errorCode: 'cli-invalid-json' });
  assert.deepEqual(parseAgyUsageOutput('{"status":"FAILED"}'), { ok: false, errorCode: 'cli-status-error' });
});

test('resolveAgyBinary respects custom safe path, rejects shell metacharacters, and probes fallback paths', () => {
  assert.equal(resolveAgyBinary('/custom/bin/agy'), '/custom/bin/agy');
  assert.throws(() => resolveAgyBinary('/bin/agy; rm -rf /'), /cli-invalid-path/);
  const detected = resolveAgyBinary('', {
    existsSync: (candidate) => candidate === '/opt/homebrew/bin/agy',
    envPath: '',
    homedir: '/home/test',
    platform: 'darwin',
  });
  assert.equal(detected, '/opt/homebrew/bin/agy');

  const darwinLocalBin = resolveAgyBinary('', {
    existsSync: (candidate) => candidate === path.join('/home/test', '.local', 'bin', 'agy'),
    envPath: '',
    homedir: '/home/test',
    platform: 'darwin',
  });
  assert.equal(darwinLocalBin, path.join('/home/test', '.local', 'bin', 'agy'));

  const linuxLocalBin = resolveAgyBinary('', {
    existsSync: (candidate) => candidate === path.join('/home/test', '.local', 'bin', 'agy'),
    envPath: '',
    homedir: '/home/test',
    platform: 'linux',
  });
  assert.equal(linuxLocalBin, path.join('/home/test', '.local', 'bin', 'agy'));
});

test('AntigravityQuotaFetcherService enforces single-flight coalescing, cooldown, manual floor, and failure backoff', async () => {
  let now = Date.parse('2026-11-29T10:00:00Z');
  let callCount = 0;
  let shouldFail = false;

  const service = new AntigravityQuotaFetcherService(
    async (_file, _args, _opts) => {
      callCount += 1;
      await new Promise((r) => setTimeout(r, 15));
      if (shouldFail) {
        const err = new Error('missing') as NodeJS.ErrnoException;
        err.code = 'ENOENT';
        throw err;
      }
      return { stdout: MOCK_AGY_USAGE_JSON_SUCCESS, stderr: '' };
    },
    () => now,
  );

  // Concurrent calls coalesce into 1 execution
  const [a, b] = await Promise.all([
    service.fetch({ manual: false }),
    service.fetch({ manual: false }),
  ]);
  assert.equal(callCount, 1);
  assert.equal(a.limits.length, 2);
  assert.equal(b.limits.length, 2);

  // Within 5m auto cooldown -> cached, no second call
  now += 60_000;
  await service.fetch({ manual: false });
  assert.equal(callCount, 1);

  // Manual trigger bypasses 5m cooldown after 15s floor
  await service.fetch({ manual: true });
  assert.equal(callCount, 2);

  // Manual trigger within 15s floor -> cached
  now += 5_000;
  await service.fetch({ manual: true });
  assert.equal(callCount, 2);

  // Cli path change clears cooldown and runs immediately, recording ENOENT backoff
  shouldFail = true;
  const failed = await service.fetch({ manual: false, cliPath: '/missing/agy' });
  assert.equal(callCount, 3);
  assert.equal(failed.errorCode, 'cli-not-found');
  assert.equal(failed.limits.length, 2); // last verified limits preserved

  // Backoff prevents immediate auto retry within 60s
  now += 10_000;
  await service.fetch({ manual: false, cliPath: '/missing/agy' });
  assert.equal(callCount, 3);
});

test('buildAntigravityWeeklyValue enforces pool matching, 100%-cap protection, and usage-only fallback', async (t) => {
  const tmp = await mkdtemp(path.join(os.tmpdir(), 'ccu-ag-quota-'));
  t.after(() => rm(tmp, { recursive: true, force: true }));
  const brain = path.join(tmp, 'brain');
  const conv = path.join(brain, 'conv-pool', '.system_generated', 'logs');
  await mkdir(conv, { recursive: true });
  await writeFile(
    path.join(conv, 'transcript.jsonl'),
    [
      JSON.stringify({
        step_index: 0,
        source: 'USER_EXPLICIT',
        type: 'USER_INPUT',
        status: 'DONE',
        created_at: '2026-11-29T08:00:00Z',
        content: '[synthetic]',
      }),
      JSON.stringify({
        step_index: 1,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        created_at: '2026-11-29T08:05:00Z',
        model: 'gemini-2.5-pro',
        input_tokens: 1_000_000,
        cache_read_tokens: 0,
        output_tokens: 100_000,
      }),
      JSON.stringify({
        step_index: 2,
        source: 'MODEL',
        type: 'PLANNER_RESPONSE',
        status: 'DONE',
        created_at: '2026-11-29T08:10:00Z',
        model: 'claude-sonnet-4-5',
        input_tokens: 500_000,
        cache_read_tokens: 0,
        output_tokens: 50_000,
      }),
    ].join('\n') + '\n',
    'utf8',
  );

  assert.equal(antigravityPoolForModel('gemini-2.5-pro'), 'gemini');
  assert.equal(antigravityPoolForModel('claude-opus-4-6-xhigh'), 'claude-gpt');
  assert.equal(antigravityPoolForModel('gpt-5-high'), 'claude-gpt');
  assert.equal(antigravityPoolForModel('checkpoint'), 'other');

  setCustomModelPricing('');
  const provider = new AntigravityProvider({
    enabled: true,
    dataDirectory: brain,
    indexPath: path.join(tmp, 'storage', 'ag.json'),
    salt: 'pool-salt',
  });
  const res = await provider.refresh({ profile: 'foreground' });
  await provider.dispose();

  const observedAt = Date.parse('2026-11-29T09:00:00Z');
  const resetAt = Date.parse('2026-12-06T00:00:00Z');

  // Guardrail 1: Pool matching (Gemini Models at 10% uses ONLY gemini-2.5-pro tokens, not claude-sonnet)
  const snapshotWithQuota = {
    ...res.snapshot,
    limits: [
      {
        provider: 'antigravity' as const,
        limitId: 'gemini-models',
        limitName: 'Gemini Models',
        observedAt,
        source: 'cli-usage' as const,
        windows: [{ label: 'weekly', usedPercent: 10, windowMinutes: 10_080, resetsAt: resetAt }],
        confidence: 'last-observed' as const,
      },
    ],
  };
  const points = buildAntigravityWeeklyValue(snapshotWithQuota, [], { now: observedAt + 1_000 });
  assert.equal(points.length, 1);
  assert.equal(points[0].seriesKey, 'antigravity-gemini-weekly');
  const gemPricing = getStrictModelPricing('gemini-2.5-pro')?.pricing;
  assert.ok(gemPricing);
  const expectedGeminiUsd = calculateCostFromPricing(
    { input_tokens: 1_000_000, output_tokens: 100_000, cache_creation_input_tokens: 0, cache_read_input_tokens: 0 },
    gemPricing,
  );
  assert.ok(Math.abs(points[0].usedEquivalentUsd - expectedGeminiUsd) < 0.01);
  assert.ok(points[0].fullEquivalentUsd !== null && Math.abs(points[0].fullEquivalentUsd - expectedGeminiUsd * 10) < 0.1);

  // Guardrail 2: 100%-cap / AI-Credits overage protection -> falls back to usage-only instead of dividing by 1.0
  const saturatedSnapshot = {
    ...res.snapshot,
    limits: [
      {
        provider: 'antigravity' as const,
        limitId: 'gemini-models',
        limitName: 'Gemini Models',
        observedAt,
        source: 'cli-usage' as const,
        windows: [{ label: 'weekly', usedPercent: 100, windowMinutes: 10_080, resetsAt: resetAt }],
        confidence: 'last-observed' as const,
      },
    ],
  };
  const saturatedPoints = buildAntigravityWeeklyValue(saturatedSnapshot, [], { now: observedAt + 1_000 });
  assert.equal(saturatedPoints[0].confidence, 'usage-only');
  assert.equal(saturatedPoints[0].fullEquivalentUsd, null);

  // Persisted QuotaObservationStore round-trip
  const captures = antigravityQuotaCapturesFromLimits(snapshotWithQuota.limits);
  assert.equal(captures.length, 1);
  const store = mergeQuotaCaptures(createEmptyQuotaObservationStore(), captures, {
    salt: 'hmac-test-salt',
    now: observedAt + 1_000,
  });
  const persisted = antigravityWeeklyObservations(store, 'hmac-test-salt');
  assert.equal(persisted.length, 1);
  assert.equal(persisted[0].sourceKey, 'gemini');
});

test('buildAgyExecInvocation safely wraps Windows .cmd/.bat shims and leaves native binaries direct', () => {
  const winCmd = buildAgyExecInvocation(
    'C:\\Program Files\\Antigravity\\bin\\agy.cmd',
    ['-p', '/usage', '--output-format', 'json'],
    'win32',
    'C:\\Windows\\System32\\cmd.exe',
  );
  assert.equal(winCmd.file, 'C:\\Windows\\System32\\cmd.exe');
  assert.deepEqual(winCmd.args, [
    '/d',
    '/s',
    '/c',
    '""C:\\Program Files\\Antigravity\\bin\\agy.cmd" -p /usage --output-format json"',
  ]);
  assert.equal(winCmd.windowsVerbatimArguments, true);

  const winBat = buildAgyExecInvocation('C:\\Tools\\agy.BAT', ['-p', '/usage'], 'win32', '');
  assert.equal(winBat.file, 'cmd.exe');
  assert.equal(winBat.windowsVerbatimArguments, true);

  for (const unsafe of [
    'C:\\bad%PATH%\\agy.cmd',
    'C:\\bad^caret\\agy.cmd',
    'C:\\bad"quote\\agy.cmd',
    'C:\\bad!bang\\agy.cmd',
  ]) {
    assert.throws(() => buildAgyExecInvocation(unsafe, ['-p', '/usage'], 'win32'), /cli-invalid-path/);
  }

  const winExe = buildAgyExecInvocation('C:\\Antigravity\\agy.exe', ['-p', '/usage'], 'win32');
  assert.deepEqual(winExe, { file: 'C:\\Antigravity\\agy.exe', args: ['-p', '/usage'] });

  const macBin = buildAgyExecInvocation('/Users/test/.local/bin/agy', ['-p', '/usage'], 'darwin');
  assert.deepEqual(macBin, { file: '/Users/test/.local/bin/agy', args: ['-p', '/usage'] });
});
