import { test } from 'node:test';
import * as assert from 'node:assert/strict';

import { buildUsageExport, csvEscapeCell, sanitizeExportName } from '../usageExport';
import type { ComparisonProjection } from '../timeRangeProjection';

test('csvEscapeCell neutralizes formula injection prefixes and applies RFC 4180 quoting', () => {
  assert.equal(csvEscapeCell('=CMD|"/C calc"!A0'), `"'=CMD|""/C calc""!A0"`);
  assert.equal(csvEscapeCell('+1+1'), "'+1+1");
  assert.equal(csvEscapeCell(' -2+3'), "' -2+3");
  assert.equal(csvEscapeCell('@SUM(A1:A2)'), "'@SUM(A1:A2)");
  assert.equal(csvEscapeCell('\tcmd'), "'\tcmd");
  assert.equal(csvEscapeCell('alpha, "beta"'), '"alpha, ""beta"""');
  assert.equal(csvEscapeCell(null), '');
  assert.equal(csvEscapeCell(12.5), '12.5');
});

test('sanitizeExportName strips filesystem directory prefixes cleanly', () => {
  assert.equal(sanitizeExportName('/Users/alice/dev/secret-repo'), 'secret-repo');
  assert.equal(sanitizeExportName('C:\\Users\\bob\\work\\app\\'), 'app');
  assert.equal(sanitizeExportName('   '), 'unattributed');
});

test('buildUsageExport strips OS paths across sessions/projects and keeps formula-safe CSV', () => {
  const sessionsCsv = buildUsageExport({
    dataset: 'sessions',
    format: 'csv',
    provider: 'claude',
    range: '7d',
    timeZone: 'UTC',
    now: Date.UTC(2026, 6, 20, 12),
    sessionRows: [
      {
        provider: 'claude',
        ...{ sessionTitle: '/Volumes/example/private/path SECRET-TITLE' },
        projectName: '/Users/alice/private-org/=HYPERLINK("bad")',
        models: ['vendor/claude-sonnet-4-5', '/srv/private/model', 'C:/Users/test/model'],
        lastActiveIso: '2026-07-20T10:00:00.000Z',
        durationMs: 90_000,
        estimatedUsd: 1.25,
        totalTokens: 50_000,
        cacheHitRatePct: 80.5,
      },
    ],
  });
  assert.equal(sessionsCsv.rowCount, 1);
  assert.ok(!sessionsCsv.content.includes('/Users/alice'));
  assert.ok(sessionsCsv.content.includes("'=HYPERLINK("));
  assert.ok(sessionsCsv.content.includes(',vendor/claude-sonnet-4-5,'));
  assert.doesNotMatch(sessionsCsv.content, /private|SECRET-TITLE|session_title|C:\/Users/);
  assert.match(sessionsCsv.content, /session_number/);
  assert.match(sessionsCsv.content, /claude,1,/);

  const projectsJson = buildUsageExport({
    dataset: 'projects',
    format: 'json',
    provider: 'codex',
    range: '30d',
    timeZone: 'UTC',
    now: Date.UTC(2026, 6, 20, 12),
    projectRows: [
      {
        provider: 'codex',
        projectName: '/home/dev/work/atlas',
        sessions: 4,
        estimatedUsd: 3.4,
        freshTokens: 12000,
        outputTokens: 3000,
        cacheReadTokens: 80000,
        totalTokens: 95000,
      },
    ],
  });
  const parsed = JSON.parse(projectsJson.content) as {
    format: string;
    privacyNote: string;
    rows: Array<{ project_name: string }>;
  };
  assert.equal(parsed.format, 'claude-code-usage-export');
  assert.match(parsed.privacyNote, /omitted/i);
  assert.equal(parsed.rows[0].project_name, 'atlas');
  assert.ok(!projectsJson.content.includes('/home/dev'));
});

test('buildUsageExport compare dataset includes aggregated total row', () => {
  const projections: ComparisonProjection[] = [
    {
      provider: 'claude',
      activeDays: 2,
      sessions: 4,
      freshTokens: 1000,
      cacheReadTokens: 3000,
      cacheWriteTokens: 500,
      cacheDenominatorTokens: 4000,
      cacheHitRate: 0.75,
      estimatedUsd: 8,
      partial: false,
      daily: [{ day: '2026-07-19', freshTokens: 500, estimatedUsd: 4 }, { day: '2026-07-20', freshTokens: 500, estimatedUsd: 4 }],
      models: [],
    },
    {
      provider: 'codex',
      activeDays: 1,
      sessions: 1,
      freshTokens: 2000,
      cacheReadTokens: 1000,
      cacheDenominatorTokens: 2000,
      cacheHitRate: 0.5,
      estimatedUsd: 2,
      partial: false,
      daily: [{ day: '2026-07-20', freshTokens: 2000, estimatedUsd: 2 }],
      models: [],
    },
  ];
  const exported = buildUsageExport({
    dataset: 'compare',
    format: 'json',
    provider: 'compare',
    range: '7d',
    timeZone: 'UTC',
    now: Date.UTC(2026, 6, 20, 12),
    compareProjections: projections,
  });
  assert.equal(exported.rowCount, 3);
  const parsed = JSON.parse(exported.content) as {
    rows: Array<Record<string, unknown>>;
    daily: unknown[];
  };
  assert.equal(parsed.daily.length, 2);
  const totalRow = parsed.rows[2];
  assert.equal(totalRow.provider, 'total');
  assert.equal(totalRow.active_days, 2);
  assert.equal(totalRow.sessions, 5);
  assert.equal(parsed.rows[0].estimated_usd, 8);
  assert.equal(parsed.rows[1].avg_cost_per_session_usd, 2);
  assert.equal(totalRow.estimated_usd, null);
  assert.equal(totalRow.uncached_tokens, 3000);
  assert.equal(totalRow.cache_read_tokens, 4000);
  assert.equal(totalRow.cache_write_tokens, null);
  assert.equal(totalRow.cache_hit_rate_pct, 66.7);
  assert.equal(totalRow.avg_cost_per_session_usd, null);
  projections[1].sessions = undefined;
  projections[1].partial = true;
  const csv = buildUsageExport({
    dataset: 'compare', format: 'csv', provider: 'compare', range: 'all',
    timeZone: 'UTC', compareProjections: projections,
  }).content.trimEnd().split('\n');
  const headers = csv[0].split(',');
  const total = csv[3].split(',');
  for (const key of ['sessions', 'estimated_usd', 'avg_cost_per_session_usd', 'cache_write_tokens']) {
    assert.equal(total[headers.indexOf(key)], '', key);
  }
  assert.equal(total[headers.indexOf('partial')], 'true');
});

test('buildUsageExport preserves approved Codex colon and plus model aliases only for Codex while blocking paths, URLs, UUIDs, and free text', () => {
  const mixedModels = [
    'gateway/team:model',
    'gpt-5.4+codex',
    'provider/team:gpt-5.4+2026',
    '/srv/private/model',
    'C:/Users/test/model',
    'C:model',
    'https://example.com/model',
    'https:model',
    'file:secret/path',
    'ssh:host/model',
    'vscode-remote:ssh/host',
    '550e8400-e29b-41d4-a716-446655440000',
    'gateway/550e8400-e29b-41d4-a716-446655440000',
    'a'.repeat(64),
    'gateway/' + 'b'.repeat(64),
    'My free text (not a model)',
    'gateway/../secret',
    'toString',
  ];

  for (const format of ['csv', 'json'] as const) {
    const codexExport = buildUsageExport({
      dataset: 'sessions',
      format,
      provider: 'codex',
      range: '7d',
      timeZone: 'UTC',
      now: Date.UTC(2026, 6, 20, 12),
      sessionRows: [
        {
          provider: 'codex',
          projectName: 'atlas',
          models: mixedModels,
          lastActiveIso: '2026-07-20T10:00:00.000Z',
          durationMs: 60_000,
          estimatedUsd: 1.5,
          totalTokens: 10_000,
          cacheHitRatePct: 50,
        },
      ],
    });
    const expected = 'gateway/team:model; gpt-5.4+codex; provider/team:gpt-5.4+2026';
    if (format === 'json') {
      const parsed = JSON.parse(codexExport.content) as { rows: Array<{ models: string }> };
      assert.equal(parsed.rows[0].models, expected);
    } else {
      const lines = codexExport.content.trimEnd().split('\n');
      const headers = lines[0].split(',');
      const cells = lines[1].split(',');
      assert.equal(cells[headers.indexOf('models')], expected);
    }
    assert.doesNotMatch(
      codexExport.content,
      /\/srv\/private|C:\/Users|C:model|https:|file:|ssh:|vscode-remote:|550e8400|free text|\.\.|toString/,
    );
  }

  for (const otherProvider of ['claude', 'antigravity'] as const) {
    const exported = buildUsageExport({
      dataset: 'sessions',
      format: 'json',
      provider: otherProvider,
      range: '7d',
      timeZone: 'UTC',
      now: Date.UTC(2026, 6, 20, 12),
      sessionRows: [
        {
          provider: otherProvider,
          projectName: 'atlas',
          models: ['vendor/safe-model', 'gateway/team:model', 'gpt-5.4+codex'],
          lastActiveIso: '2026-07-20T10:00:00.000Z',
          durationMs: 60_000,
          estimatedUsd: 1.5,
          totalTokens: 10_000,
          cacheHitRatePct: 50,
        },
      ],
    });
    const parsed = JSON.parse(exported.content) as { rows: Array<{ models: string }> };
    assert.equal(parsed.rows[0].models, 'vendor/safe-model', otherProvider);
  }
});
