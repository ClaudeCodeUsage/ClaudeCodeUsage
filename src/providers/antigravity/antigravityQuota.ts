import { execFile } from 'node:child_process';
import * as fs from 'node:fs';
import * as os from 'node:os';
import * as path from 'node:path';
import { calculateCostFromPricing, getStrictModelPricing } from '../../pricing';
import {
  buildWeeklyUsageHistory,
  buildWeeklyValueTimeline,
  WeeklyEquivalentUsage,
  WeeklyQuotaObservation,
  WeeklyValuePoint,
} from '../../weeklyValue';
import { ProviderLimitSnapshot, ProviderLimitWindow, ProviderTokenCounts } from '../providerTypes';
import { AntigravityQuotaFetcher } from './antigravityProvider';
import { parseAntigravityModelEffort } from './antigravitySchema';
import { AntigravityProviderSnapshot } from './antigravityUsage';

export type AntigravityQuotaPool = 'gemini' | 'claude-gpt' | 'other';

export interface AgyUsageBucket {
  id?: unknown;
  name?: unknown;
  window?: unknown;
  remaining_fraction?: unknown;
  reset_time?: unknown;
}

export interface AgyUsageGroup {
  name?: unknown;
  description?: unknown;
  buckets?: unknown;
}

export interface AgyExecResult {
  stdout: string;
  stderr: string;
}

export type AgyExecRunner = (
  file: string,
  args: readonly string[],
  options: { timeout: number; maxBuffer: number; windowsHide: boolean },
) => Promise<AgyExecResult>;

const DEFAULT_TIMEOUT_MS = 30_000;
const DEFAULT_MAX_BUFFER = 512 * 1024;
const AUTO_COOLDOWN_MS = 5 * 60_000;
const MANUAL_FLOOR_MS = 15_000;
const BACKOFF_STEPS_MS = [60_000, 5 * 60_000, 15 * 60_000] as const;
const UNSAFE_CLI_PATH_CHARS = /[;\n\r\0|&`<>]/;
const UNSAFE_WIN_CMD_CHARS = /[%\^"!]/;

export function buildAgyExecInvocation(
  file: string,
  args: readonly string[],
  platform: NodeJS.Platform = process.platform,
  comSpec = process.env.ComSpec,
): { file: string; args: string[]; windowsVerbatimArguments?: boolean } {
  if (UNSAFE_CLI_PATH_CHARS.test(file)) {
    throw new Error('cli-invalid-path');
  }
  if (platform === 'win32' && /\.(?:cmd|bat)$/i.test(file)) {
    if (
      UNSAFE_WIN_CMD_CHARS.test(file) ||
      args.some((arg) => UNSAFE_CLI_PATH_CHARS.test(arg) || UNSAFE_WIN_CMD_CHARS.test(arg))
    ) {
      throw new Error('cli-invalid-path');
    }
    const quotedCommand = `"${file}"${args.length > 0 ? ` ${args.join(' ')}` : ''}`;
    return {
      file: (comSpec && comSpec.trim()) || 'cmd.exe',
      args: ['/d', '/s', '/c', `"${quotedCommand}"`],
      windowsVerbatimArguments: true,
    };
  }
  return { file, args: [...args] };
}

function defaultExecRunner(
  file: string,
  args: readonly string[],
  options: { timeout: number; maxBuffer: number; windowsHide: boolean },
): Promise<AgyExecResult> {
  return new Promise((resolve, reject) => {
    let invocation: ReturnType<typeof buildAgyExecInvocation>;
    try {
      invocation = buildAgyExecInvocation(file, args);
    } catch (error) {
      reject(error);
      return;
    }
    execFile(
      invocation.file,
      invocation.args,
      {
        ...options,
        ...(invocation.windowsVerbatimArguments ? { windowsVerbatimArguments: true } : {}),
      },
      (error, stdout, stderr) => {
        if (error) {
          reject(error);
          return;
        }
        resolve({
          stdout: String(stdout ?? ''),
          stderr: String(stderr ?? ''),
        });
      },
    );
  });
}

function clamp01(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 1;
  return Math.max(0, Math.min(1, value));
}

function slug(value: string): string {
  return value
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'group';
}

export function antigravityQuotaPoolForGroupName(name: string): 'gemini' | 'claude-gpt' {
  return /gemini/i.test(name) ? 'gemini' : 'claude-gpt';
}

export function antigravityPoolForModel(rawModel: string, baseModel?: string): AntigravityQuotaPool {
  const normalized = (baseModel || parseAntigravityModelEffort(rawModel).baseModel || rawModel).trim().toLowerCase();
  if (!normalized || normalized === 'checkpoint') {
    return 'other';
  }
  if (/^gemini/i.test(normalized)) {
    return 'gemini';
  }
  if (/^(claude|gpt|o1|o3|o4)/i.test(normalized)) {
    return 'claude-gpt';
  }
  return 'other';
}

export function resolveAgyBinary(
  customCliPath = '',
  deps: {
    existsSync?: (candidate: string) => boolean;
    envPath?: string;
    homedir?: string;
    platform?: NodeJS.Platform;
  } = {},
): string {
  const custom = customCliPath.trim();
  if (custom) {
    if (UNSAFE_CLI_PATH_CHARS.test(custom)) {
      throw new Error('cli-invalid-path');
    }
    return custom;
  }
  const existsSync = deps.existsSync ?? fs.existsSync;
  const platform = deps.platform ?? process.platform;
  const home = deps.homedir ?? os.homedir();
  const exeNames = platform === 'win32' ? ['agy.cmd', 'agy.exe', 'agy'] : ['agy'];
  const pathEnv = deps.envPath ?? process.env.PATH ?? '';

  for (const dir of pathEnv.split(path.delimiter).filter(Boolean)) {
    for (const exe of exeNames) {
      const candidate = path.join(dir, exe);
      if (existsSync(candidate)) {
        return candidate;
      }
    }
  }

  const standardPaths = platform === 'win32'
    ? [
        path.join(home, 'AppData', 'Local', 'Programs', 'Antigravity', 'bin', 'agy.cmd'),
        path.join(home, 'AppData', 'Local', 'Programs', 'Antigravity', 'bin', 'agy.exe'),
      ]
    : platform === 'darwin'
      ? [
          '/Applications/Antigravity.app/Contents/Resources/app/bin/agy',
          path.join(home, '.antigravity', 'antigravity', 'bin', 'agy'),
          path.join(home, '.local', 'bin', 'agy'),
          '/opt/homebrew/bin/agy',
          '/usr/local/bin/agy',
        ]
      : [
          path.join(home, '.antigravity', 'antigravity', 'bin', 'agy'),
          path.join(home, '.local', 'bin', 'agy'),
          '/usr/local/bin/agy',
          '/usr/bin/agy',
        ];

  for (const candidate of standardPaths) {
    if (existsSync(candidate)) {
      return candidate;
    }
  }
  return 'agy';
}

export function parseAgyUsageOutput(
  stdout: string,
  now = Date.now(),
): {
  ok: true;
  limits: ProviderLimitSnapshot[];
  primary: ProviderLimitSnapshot | null;
} | {
  ok: false;
  errorCode: string;
} {
  let parsed: unknown;
  try {
    parsed = JSON.parse(stdout);
  } catch {
    return { ok: false, errorCode: 'cli-invalid-json' };
  }
  if (!parsed || typeof parsed !== 'object') {
    return { ok: false, errorCode: 'cli-status-error' };
  }
  const record = parsed as Record<string, unknown>;
  if (record.status !== 'SUCCESS') {
    return { ok: false, errorCode: 'cli-status-error' };
  }
  const cmd = record.command as Record<string, unknown> | undefined;
  const data = cmd?.data as Record<string, unknown> | undefined;
  const groups = Array.isArray(data?.groups) ? (data.groups as AgyUsageGroup[]) : null;
  if (!groups) {
    return { ok: false, errorCode: 'cli-status-error' };
  }

  const limits: ProviderLimitSnapshot[] = [];
  for (const group of groups) {
    const groupName = typeof group.name === 'string' && group.name.trim()
      ? group.name.trim()
      : 'Antigravity';
    const rawBuckets = Array.isArray(group.buckets) ? (group.buckets as AgyUsageBucket[]) : [];
    const windows: ProviderLimitWindow[] = [];

    for (const bucket of rawBuckets) {
      const usedFraction = 1 - clamp01(bucket.remaining_fraction);
      const usedPercent = Math.round(usedFraction * 1000) / 10;
      const winKind = bucket.window === '5h'
        ? 300
        : bucket.window === 'weekly'
          ? 10_080
          : undefined;
      const rawReset = typeof bucket.reset_time === 'string' ? Date.parse(bucket.reset_time) : NaN;
      const resetsAt = Number.isFinite(rawReset) && rawReset > 0 ? rawReset : undefined;
      const label = typeof bucket.window === 'string' && bucket.window.trim()
        ? bucket.window.trim()
        : typeof bucket.name === 'string' && bucket.name.trim()
          ? bucket.name.trim()
          : 'limit';
      windows.push({
        label,
        usedPercent,
        ...(winKind !== undefined ? { windowMinutes: winKind } : {}),
        ...(resetsAt !== undefined ? { resetsAt } : {}),
      });
    }

    if (windows.length > 0) {
      limits.push({
        provider: 'antigravity',
        limitId: slug(groupName),
        limitName: groupName,
        observedAt: now,
        source: 'cli-usage',
        windows,
        confidence: 'last-observed',
      });
    }
  }

  let primary: ProviderLimitSnapshot | null = null;
  let highestUsage = -1;
  for (const snapshot of limits) {
    const worstWindow = snapshot.windows.reduce((max, w) => Math.max(max, w.usedPercent), 0);
    if (worstWindow > highestUsage) {
      highestUsage = worstWindow;
      primary = snapshot;
    }
  }
  return { ok: true, limits, primary: primary ?? limits[0] ?? null };
}

export class AntigravityQuotaFetcherService {
  private inFlight: Promise<{
    limits: ProviderLimitSnapshot[];
    primary: ProviderLimitSnapshot | null;
    errorCode?: string;
  }> | null = null;
  private lastResult: {
    limits: ProviderLimitSnapshot[];
    primary: ProviderLimitSnapshot | null;
    errorCode?: string;
  } | null = null;
  private lastFetchedAt = 0;
  private lastSuccessAt = 0;
  private lastCliPath = '';
  private consecutiveFailures = 0;
  private nextEligibleAt = 0;

  constructor(
    private readonly runner: AgyExecRunner = defaultExecRunner,
    private readonly nowFn: () => number = () => Date.now(),
  ) {}

  readonly fetcher: AntigravityQuotaFetcher = (options) => this.fetch(options);

  async fetch(options: { manual: boolean; cliPath?: string }): Promise<{
    limits: ProviderLimitSnapshot[];
    primary: ProviderLimitSnapshot | null;
    errorCode?: string;
  }> {
    const cliPath = (options.cliPath ?? '').trim();
    if (cliPath !== this.lastCliPath) {
      this.lastCliPath = cliPath;
      this.lastFetchedAt = 0;
      this.lastSuccessAt = 0;
      this.consecutiveFailures = 0;
      this.nextEligibleAt = 0;
    }
    const now = this.nowFn();
    if (this.inFlight) {
      return this.inFlight;
    }
    if (options.manual) {
      if (this.lastResult && now - this.lastFetchedAt < MANUAL_FLOOR_MS) {
        return this.lastResult;
      }
    } else {
      if (this.lastResult && now < this.nextEligibleAt) {
        return this.lastResult;
      }
      if (this.lastSuccessAt > 0 && now - this.lastSuccessAt < AUTO_COOLDOWN_MS) {
        return this.lastResult ?? { limits: [], primary: null };
      }
    }

    const run = (async () => {
      let binary: string;
      try {
        binary = resolveAgyBinary(cliPath);
      } catch (err) {
        return this.recordFailure(err instanceof Error ? err.message : 'cli-invalid-path');
      }

      try {
        const execResult = await this.runner(
          binary,
          ['-p', '/usage', '--output-format', 'json'],
          {
            timeout: DEFAULT_TIMEOUT_MS,
            maxBuffer: DEFAULT_MAX_BUFFER,
            windowsHide: true,
          },
        );
        const parsed = parseAgyUsageOutput(execResult.stdout, this.nowFn());
        if (!parsed.ok) {
          return this.recordFailure(parsed.errorCode);
        }
        const nowDone = this.nowFn();
        this.consecutiveFailures = 0;
        this.nextEligibleAt = nowDone + AUTO_COOLDOWN_MS;
        this.lastFetchedAt = nowDone;
        this.lastSuccessAt = nowDone;
        this.lastResult = {
          limits: parsed.limits,
          primary: parsed.primary,
        };
        return this.lastResult;
      } catch (error) {
        const err = error as NodeJS.ErrnoException & { killed?: boolean; signal?: string };
        const code = err?.code === 'ENOENT'
          ? 'cli-not-found'
          : err?.killed || err?.signal === 'SIGTERM' || err?.code === 'ETIMEDOUT'
            ? 'cli-timeout'
            : 'cli-nonzero-exit';
        return this.recordFailure(code);
      }
    })();

    this.inFlight = run;
    try {
      return await run;
    } finally {
      if (this.inFlight === run) {
        this.inFlight = null;
      }
    }
  }

  private recordFailure(errorCode: string): {
    limits: ProviderLimitSnapshot[];
    primary: ProviderLimitSnapshot | null;
    errorCode: string;
  } {
    const now = this.nowFn();
    this.consecutiveFailures += 1;
    const backoff = BACKOFF_STEPS_MS[Math.min(this.consecutiveFailures - 1, BACKOFF_STEPS_MS.length - 1)];
    this.nextEligibleAt = now + backoff;
    this.lastFetchedAt = now;
    const result = {
      limits: this.lastResult?.limits ?? [],
      primary: this.lastResult?.primary ?? null,
      errorCode,
    };
    this.lastResult = result;
    return result;
  }
}

function modelTokenUsageForWeekly(
  timestamp: number,
  rawModel: string,
  counts: ProviderTokenCounts,
  sourceKey: AntigravityQuotaPool,
): WeeklyEquivalentUsage {
  const inputTotal = Math.max(0, Number.isFinite(counts.inputTotal) ? counts.inputTotal : 0);
  const cachedInput = Math.min(inputTotal, Math.max(0, Number.isFinite(counts.cachedInput ?? 0) ? counts.cachedInput ?? 0 : 0));
  const freshInput = Math.max(0, inputTotal - cachedInput);
  const outputTotal = Math.max(0, Number.isFinite(counts.outputTotal) ? counts.outputTotal : 0);
  const totalTokens = inputTotal + outputTotal;
  const parsed = parseAntigravityModelEffort(rawModel);
  const resolved = getStrictModelPricing(rawModel, parsed.baseModel);
  if (!resolved) {
    return {
      timestamp,
      equivalentUsd: 0,
      pricedTokens: 0,
      totalTokens,
      sourceKey,
    };
  }
  const usd = calculateCostFromPricing(
    {
      input_tokens: freshInput,
      output_tokens: outputTotal,
      cache_creation_input_tokens: 0,
      cache_read_input_tokens: cachedInput,
    },
    resolved.pricing,
  );
  return {
    timestamp,
    equivalentUsd: usd,
    pricedTokens: totalTokens,
    totalTokens,
    sourceKey,
  };
}

function collectAntigravityWeeklyUsageRows(
  snapshot: AntigravityProviderSnapshot,
): WeeklyEquivalentUsage[] {
  const rows: WeeklyEquivalentUsage[] = [];
  for (const file of Object.values(snapshot.index.files)) {
    const buckets = Object.entries(file.utcHours).length > 0
      ? Object.entries(file.utcHours).map(([hourKey, bucket]) => ({
          timestamp: Date.parse(`${hourKey.slice(0, 10)}T${hourKey.slice(11, 13)}:00:00Z`),
          models: bucket.models,
        }))
      : Object.entries(file.utcDays ?? {}).map(([dayKey, bucket]) => ({
          timestamp: Date.parse(`${dayKey}T12:00:00Z`),
          models: bucket.models,
        }));
    for (const bucket of buckets) {
      if (!Number.isFinite(bucket.timestamp)) continue;
      for (const [rawModel, counts] of Object.entries(bucket.models)) {
        const pool = antigravityPoolForModel(rawModel);
        rows.push(modelTokenUsageForWeekly(bucket.timestamp, rawModel, counts, pool));
      }
    }
  }
  return rows;
}

export function antigravityLiveWeeklyObservationsFromLimits(
  limits: readonly ProviderLimitSnapshot[],
): WeeklyQuotaObservation[] {
  const observations: WeeklyQuotaObservation[] = [];
  for (const snapshot of limits) {
    const pool = antigravityQuotaPoolForGroupName(snapshot.limitName ?? snapshot.limitId ?? '');
    for (const win of snapshot.windows) {
      if (win.windowMinutes !== 10_080 || !win.resetsAt || win.resetsAt <= 0) {
        continue;
      }
      observations.push({
        provider: 'antigravity',
        seriesKey: `antigravity-${pool}-weekly`,
        seriesLabel: snapshot.limitName ?? pool,
        observedAt: snapshot.observedAt,
        resetAt: win.resetsAt,
        usedPercent: win.usedPercent,
        accountAttribution: 'verified-local-signal',
        windowId: `antigravity:${pool}`,
        sourceKey: pool,
        observationConfidence: 'medium',
      });
    }
  }
  return observations;
}

export function buildAntigravityWeeklyValue(
  snapshot: AntigravityProviderSnapshot | null,
  persistedObservations: readonly WeeklyQuotaObservation[],
  options: { now?: number } = {},
): WeeklyValuePoint[] {
  if (!snapshot) {
    return [];
  }
  const now = options.now ?? Date.now();
  const allUsage = collectAntigravityWeeklyUsageRows(snapshot);
  if (allUsage.length === 0) {
    return [];
  }

  const liveObservations = antigravityLiveWeeklyObservationsFromLimits(snapshot.limits);
  const mergedObservations = [...persistedObservations, ...liveObservations]
    // Guardrail 2: Saturated 100% pools often allow paid AI-Credits overage;
    // extrapolating from 100% spend would corrupt full subscription value.
    .filter((obs) => obs.usedPercent < 99.5 && obs.usedPercent > 0);

  const geminiObs = mergedObservations.filter((obs) => obs.sourceKey === 'gemini');
  const claudeGptObs = mergedObservations.filter((obs) => obs.sourceKey === 'claude-gpt');

  const geminiUsage = allUsage.filter((row) => row.sourceKey === 'gemini');
  const claudeGptUsage = allUsage.filter((row) => row.sourceKey === 'claude-gpt');

  const poolPoints: WeeklyValuePoint[] = [];
  if (geminiObs.length > 0) {
    poolPoints.push(
      ...buildWeeklyValueTimeline(
        'antigravity',
        { observations: geminiObs, usage: geminiUsage },
        { now },
      ),
    );
  }
  if (claudeGptObs.length > 0) {
    poolPoints.push(
      ...buildWeeklyValueTimeline(
        'antigravity',
        { observations: claudeGptObs, usage: claudeGptUsage },
        { now },
      ),
    );
  }

  if (poolPoints.length > 0 && poolPoints.some((point) => point.pricingCoverage > 0)) {
    return poolPoints
      .sort((left, right) => right.resetAt - left.resetAt)
      .slice(0, 12);
  }

  // Guardrail 3: Graceful usage-only fallback when quota is disabled, unpriced, or saturated.
  return buildWeeklyUsageHistory('antigravity', allUsage, {
    now,
    seriesKey: 'antigravity-local-usage',
  });
}
