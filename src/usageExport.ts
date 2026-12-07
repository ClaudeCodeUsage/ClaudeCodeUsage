import type { ComparisonProjection, GlobalTimeRange } from './timeRangeProjection';
import { resolveGlobalTimeRange } from './globalTimeRange';

export type UsageExportFormat = 'csv' | 'json';
export type UsageExportDataset = 'daily' | 'sessions' | 'projects' | 'compare';
export type UsageExportProvider = 'claude' | 'codex' | 'antigravity' | 'compare';

export interface UsageExportDailyRow {
  date: string;
  provider: 'claude' | 'codex' | 'antigravity';
  estimatedUsd: number | null;
  freshTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number | null;
  totalTokens: number;
  messagesOrTurns: number;
}

export interface UsageExportSessionRow {
  provider: 'claude' | 'codex' | 'antigravity';
  sessionTitle: string;
  projectName: string;
  models: readonly string[];
  lastActiveIso: string;
  durationMs: number;
  estimatedUsd: number | null;
  totalTokens: number;
  cacheHitRatePct: number | null;
}

export interface UsageExportProjectRow {
  provider: 'claude' | 'codex' | 'antigravity';
  projectName: string;
  sessions: number;
  estimatedUsd: number | null;
  freshTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  totalTokens: number;
}

export interface UsageExportInput {
  dataset: UsageExportDataset;
  format: UsageExportFormat;
  provider: UsageExportProvider;
  range: GlobalTimeRange;
  timeZone: string;
  now?: number;
  dailyRows?: readonly UsageExportDailyRow[];
  sessionRows?: readonly UsageExportSessionRow[];
  projectRows?: readonly UsageExportProjectRow[];
  compareProjections?: readonly ComparisonProjection[];
}

export interface UsageExportPayload {
  filename: string;
  format: UsageExportFormat;
  content: string;
  rowCount: number;
}

/**
 * Neutralize spreadsheet formula prefixes (=, +, -, @, tab, CR) and apply RFC 4180 quoting.
 */
export function csvEscapeCell(value: unknown): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'boolean') return value ? 'true' : 'false';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let text = String(value);
  if (/^[\s]*[=+\-@\t\r]/.test(text)) {
    text = `'${text}`;
  }
  if (/[",\r\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }
  return text;
}

export function sanitizeExportText(value: string | undefined | null, fallback = 'session'): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value
    .replace(/[\x00-\x1f\x7f]/g, ' ')
    .replace(/(?:[A-Za-z]:\\[^\s,;"]+|\/(?:Users|home|var|tmp|private|opt|etc)\/[^\s,;"]+)/g, (match) =>
      sanitizeExportName(match, ''),
    )
    .trim();
  return cleaned.slice(0, 120) || fallback;
}

/**
 * Strip filesystem path prefixes so exports never contain private OS directory structures.
 */
export function sanitizeExportName(value: string | undefined | null, fallback = 'unattributed'): string {
  if (typeof value !== 'string') return fallback;
  const cleaned = value.replace(/[\x00-\x1f\x7f]/g, ' ').trim();
  if (!cleaned) return fallback;
  const segment = /[\\/]/.test(cleaned)
    ? cleaned.replace(/\\/g, '/').split('/').filter(Boolean).pop() ?? cleaned
    : cleaned;
  const result = segment.trim().slice(0, 120);
  return result || fallback;
}

function roundNumber(value: number | null | undefined, digits: number): number | null {
  if (typeof value !== 'number' || !Number.isFinite(value)) return null;
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function formatCsv(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  const lines = [headers.map((h) => csvEscapeCell(h)).join(',')];
  for (const row of rows) {
    lines.push(row.map((cell) => csvEscapeCell(cell)).join(','));
  }
  return lines.join('\n') + '\n';
}

function buildCompareRows(projections: readonly ComparisonProjection[]) {
  const providerRows = projections.map((p) => {
    const cacheHitRatePct =
      p.cacheHitRate !== undefined && Number.isFinite(p.cacheHitRate)
        ? roundNumber(p.cacheHitRate * 100, 1)
        : null;
    const avgCostPerSessionUsd =
      p.estimatedUsd !== undefined && p.sessions !== undefined && p.sessions > 0
        ? roundNumber(p.estimatedUsd / p.sessions, 4)
        : null;
    return {
      provider: p.provider,
      active_days: p.activeDays,
      sessions: p.sessions ?? null,
      estimated_usd: roundNumber(p.estimatedUsd, 4),
      uncached_tokens: Math.max(0, Math.round(p.freshTokens)),
      cache_read_tokens: Math.max(0, Math.round(p.cacheReadTokens)),
      cache_write_tokens: p.cacheWriteTokens !== undefined ? Math.max(0, Math.round(p.cacheWriteTokens)) : null,
      cache_hit_rate_pct: cacheHitRatePct,
      avg_cost_per_session_usd: avgCostPerSessionUsd,
    };
  });

  if (projections.length >= 2) {
    const unionDays = new Set<string>();
    let totalCost = 0;
    let hasCost = false;
    let totalSessions = 0;
    let hasSessions = false;
    let totalFresh = 0;
    let totalCacheRead = 0;
    let totalCacheWrite = 0;
    let hasCacheWrite = false;
    let totalCacheDenom = 0;
    let weightedCost = 0;
    let weightedSessions = 0;

    for (const p of projections) {
      for (const day of p.daily) unionDays.add(day.day);
      if (p.estimatedUsd !== undefined && Number.isFinite(p.estimatedUsd)) {
        totalCost += p.estimatedUsd;
        hasCost = true;
      }
      if (p.sessions !== undefined && Number.isFinite(p.sessions)) {
        totalSessions += p.sessions;
        hasSessions = true;
      }
      totalFresh += p.freshTokens;
      totalCacheRead += p.cacheReadTokens;
      if (p.cacheWriteTokens !== undefined && Number.isFinite(p.cacheWriteTokens)) {
        totalCacheWrite += p.cacheWriteTokens;
        hasCacheWrite = true;
      }
      totalCacheDenom += p.cacheDenominatorTokens;
      if (
        p.estimatedUsd !== undefined &&
        Number.isFinite(p.estimatedUsd) &&
        p.sessions !== undefined &&
        p.sessions > 0
      ) {
        weightedCost += p.estimatedUsd;
        weightedSessions += p.sessions;
      }
    }

    providerRows.push({
      provider: 'total' as never,
      active_days: unionDays.size,
      sessions: hasSessions ? totalSessions : null,
      estimated_usd: hasCost ? roundNumber(totalCost, 4) : null,
      uncached_tokens: Math.max(0, Math.round(totalFresh)),
      cache_read_tokens: Math.max(0, Math.round(totalCacheRead)),
      cache_write_tokens: hasCacheWrite ? Math.max(0, Math.round(totalCacheWrite)) : null,
      cache_hit_rate_pct: totalCacheDenom > 0 ? roundNumber((totalCacheRead / totalCacheDenom) * 100, 1) : null,
      avg_cost_per_session_usd: weightedSessions > 0 ? roundNumber(weightedCost / weightedSessions, 4) : null,
    });
  }
  return providerRows;
}

export function buildUsageExport(input: UsageExportInput): UsageExportPayload {
  const now = input.now ?? Date.now();
  const bounds = resolveGlobalTimeRange(input.range, input.timeZone, now);
  const startLabel = bounds.startDayKey ?? 'all';
  const endLabel = bounds.endDayKey;
  const safeToken = (raw: string): string =>
    raw.toLowerCase().replace(/[^a-z0-9_-]/g, '-').replace(/-+/g, '-').slice(0, 32) || 'export';
  const filename = `ccu-${safeToken(input.provider)}-${safeToken(input.dataset)}-${safeToken(startLabel)}-${safeToken(endLabel)}.${input.format}`;

  let structuredRows: Record<string, unknown>[] = [];
  let csvHeaders: readonly string[] = [];
  let csvRows: unknown[][] = [];

  if (input.dataset === 'daily') {
    csvHeaders = [
      'date',
      'provider',
      'estimated_usd',
      'fresh_tokens',
      'output_tokens',
      'cache_read_tokens',
      'cache_write_tokens',
      'total_tokens',
      'messages_or_turns',
    ];
    structuredRows = (input.dailyRows ?? []).map((row) => ({
      date: row.date,
      provider: row.provider,
      estimated_usd: roundNumber(row.estimatedUsd, 4),
      fresh_tokens: Math.max(0, Math.round(row.freshTokens)),
      output_tokens: Math.max(0, Math.round(row.outputTokens)),
      cache_read_tokens: Math.max(0, Math.round(row.cacheReadTokens)),
      cache_write_tokens: row.cacheWriteTokens !== null ? Math.max(0, Math.round(row.cacheWriteTokens)) : null,
      total_tokens: Math.max(0, Math.round(row.totalTokens)),
      messages_or_turns: Math.max(0, Math.round(row.messagesOrTurns)),
    }));
    csvRows = structuredRows.map((row) => csvHeaders.map((key) => row[key]));
  } else if (input.dataset === 'sessions') {
    csvHeaders = [
      'provider',
      'session_title',
      'project_name',
      'models',
      'last_active_iso',
      'duration_ms',
      'estimated_usd',
      'total_tokens',
      'cache_hit_rate_pct',
    ];
    structuredRows = (input.sessionRows ?? []).map((row) => ({
      provider: row.provider,
      session_title: sanitizeExportText(row.sessionTitle, 'session'),
      project_name: sanitizeExportName(row.projectName, 'unattributed'),
      models: row.models.map((m) => sanitizeExportText(m, '')).filter(Boolean).join('; '),
      last_active_iso: row.lastActiveIso,
      duration_ms: Math.max(0, Math.round(row.durationMs)),
      estimated_usd: roundNumber(row.estimatedUsd, 4),
      total_tokens: Math.max(0, Math.round(row.totalTokens)),
      cache_hit_rate_pct: roundNumber(row.cacheHitRatePct, 1),
    }));
    csvRows = structuredRows.map((row) => csvHeaders.map((key) => row[key]));
  } else if (input.dataset === 'projects') {
    csvHeaders = [
      'provider',
      'project_name',
      'sessions',
      'estimated_usd',
      'fresh_tokens',
      'output_tokens',
      'cache_read_tokens',
      'total_tokens',
    ];
    structuredRows = (input.projectRows ?? []).map((row) => ({
      provider: row.provider,
      project_name: sanitizeExportName(row.projectName, 'unattributed'),
      sessions: Math.max(0, Math.round(row.sessions)),
      estimated_usd: roundNumber(row.estimatedUsd, 4),
      fresh_tokens: Math.max(0, Math.round(row.freshTokens)),
      output_tokens: Math.max(0, Math.round(row.outputTokens)),
      cache_read_tokens: Math.max(0, Math.round(row.cacheReadTokens)),
      total_tokens: Math.max(0, Math.round(row.totalTokens)),
    }));
    csvRows = structuredRows.map((row) => csvHeaders.map((key) => row[key]));
  } else {
    csvHeaders = [
      'provider',
      'active_days',
      'sessions',
      'estimated_usd',
      'uncached_tokens',
      'cache_read_tokens',
      'cache_write_tokens',
      'cache_hit_rate_pct',
      'avg_cost_per_session_usd',
    ];
    structuredRows = buildCompareRows(input.compareProjections ?? []);
    csvRows = structuredRows.map((row) => csvHeaders.map((key) => row[key]));
  }

  if (input.format === 'csv') {
    return {
      filename,
      format: 'csv',
      content: formatCsv(csvHeaders, csvRows),
      rowCount: structuredRows.length,
    };
  }

  const envelope: Record<string, unknown> = {
    format: 'claude-code-usage-export',
    schemaVersion: 1,
    exportedAt: new Date(now).toISOString(),
    timeZone: input.timeZone,
    range: {
      startDay: bounds.startDayKey,
      endDay: bounds.endDayKey,
    },
    provider: input.provider,
    dataset: input.dataset,
    privacyNote:
      'Aggregated local usage metrics only; prompts, credentials, and filesystem paths are omitted.',
    rows: structuredRows,
  };
  if (input.dataset === 'compare' && input.compareProjections) {
    envelope.daily = input.compareProjections.map((p) => ({
      provider: p.provider,
      points: p.daily.map((d) => ({
        day: d.day,
        fresh_tokens: Math.max(0, Math.round(d.freshTokens)),
        estimated_usd: roundNumber(d.estimatedUsd, 4),
      })),
    }));
  }

  return {
    filename,
    format: 'json',
    content: JSON.stringify(envelope, null, 2) + '\n',
    rowCount: structuredRows.length,
  };
}
