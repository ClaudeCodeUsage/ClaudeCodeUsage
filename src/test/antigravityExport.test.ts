import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import Module = require('node:module');
import { I18n } from '../i18n';
import {
  createEmptyAntigravityIndex,
  type AntigravityFileAggregate,
} from '../providers/antigravity/antigravityIndex';
import { buildAntigravityUsageView } from '../providers/antigravity/antigravityUsage';
import { resolveGlobalTimeRange } from '../timeRangeProjection';

test('Antigravity webview export outputs all 1001 synthetic sessions for all-time and single day CSV and JSON while keeping dashboard cap', async () => {
  const originalLoad = (Module as any)._load;
  const originalNow = Date.now;
  const originalTz = I18n.getTimezone();
  const originalLang = I18n.getCurrentLanguage();

  const fixedNow = Date.parse('2026-03-08T19:00:00Z');
  const zone = 'Asia/Hong_Kong';
  const prevDayTime = '2026-03-08T02:00:00Z'; // 2026-03-08 10:00 in Asia/Hong_Kong
  const todayTime = '2026-03-08T19:00:00Z';   // 2026-03-09 03:00 in Asia/Hong_Kong
  const prevBucketTokens = { inputTotal: 120, outputTotal: 30, cachedInput: 40 }; // processed = 150
  const todayBucketTokens = { inputTotal: 80, outputTotal: 20, cachedInput: 20 }; // processed = 100
  const totalTokens = { inputTotal: 200, outputTotal: 50, cachedInput: 60 };      // processed = 250

  const writtenFiles = new Map<string, string>();
  const mockVscode = {
    Uri: {
      file: (fsPath: string) => ({ scheme: 'file', fsPath, path: fsPath }),
    },
    workspace: {
      workspaceFolders: [],
      fs: {
        writeFile: async (uri: { fsPath: string }, content: Uint8Array) => {
          writtenFiles.set(uri.fsPath, Buffer.from(content).toString('utf8'));
        },
      },
    },
    window: {
      activeColorTheme: { kind: 1 },
      showSaveDialog: async (options: { defaultUri: { fsPath: string } }) => options.defaultUri,
      showInformationMessage: async () => undefined,
      showWarningMessage: async () => undefined,
      showErrorMessage: async () => undefined,
    },
    ColorThemeKind: { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 },
  };

  (Module as any)._load = function (request: string, parent: unknown, isMain: boolean) {
    if (request === 'vscode') return mockVscode;
    return originalLoad.call(this, request, parent, isMain);
  };

  try {
    Date.now = () => fixedNow;
    I18n.setLanguage('en', 'en');
    I18n.setTimezone(zone);

    const webviewPath = require.resolve('../webview');
    delete require.cache[webviewPath];
    const { UsageWebviewProvider } = require('../webview');

    const index = createEmptyAntigravityIndex('ag-export-1001-salt');
    const model = 'gemini-2.5-pro';
    for (let i = 0; i < 1001; i += 1) {
      const fileKey = `file-${String(i).padStart(4, '0')}`;
      const file: AntigravityFileAggregate = {
        fileKey,
        sessionKey: `session-${String(i).padStart(4, '0')}`,
        shortId: `s${String(i).padStart(4, '0')}`,
        role: 'root',
        size: 100,
        mtimeMs: fixedNow - i * 1_000,
        ino: 10_000 + i,
        byteOffset: 100,
        maxStepIndex: 2,
        seenStepCount: 2,
        hadTruncation: false,
        firstTimestamp: Date.parse(prevDayTime) - i * 1_000,
        lastTimestamp: Date.parse(todayTime) - i * 1_000,
        turns: 2,
        checkpoints: 0,
        subagentCalls: 0,
        total: { ...totalTokens },
        models: { [model]: { ...totalTokens } },
        efforts: {},
        qualityFlags: {},
        utcHours: {
          [prevDayTime.slice(0, 13)]: {
            tokens: { ...prevBucketTokens },
            turns: 1,
            checkpoints: 0,
            models: { [model]: { ...prevBucketTokens } },
          },
          [todayTime.slice(0, 13)]: {
            tokens: { ...todayBucketTokens },
            turns: 1,
            checkpoints: 0,
            models: { [model]: { ...todayBucketTokens } },
          },
        },
      };
      index.files[fileKey] = file;
    }
    index.coverage = {
      totalFiles: 1001,
      indexedFiles: 1001,
      failedFiles: 0,
      complete: true,
      totalBytes: 100_100,
      indexedBytes: 100_100,
    };

    const snapshot = { provider: 'antigravity' as const, index, limits: [], limit: null };
    const view = buildAntigravityUsageView(snapshot, { timeZone: zone, now: fixedNow });

    // Steady-state dashboard cap stays at 1000.
    assert.equal(view.sessions.length, 1000);
    assert.equal(view.allTime.sessions, 1001);

    const provider = new UsageWebviewProvider({
      globalState: { get: () => undefined, update: async () => undefined },
      extensionPath: '',
    } as any);
    provider.updateAntigravityData(view, { antigravity: true, antigravityData: true }, snapshot);
    (provider as any).currentProvider = 'antigravity';

    const todayDay = resolveGlobalTimeRange('today', zone, fixedNow).endDayKey;
    assert.equal(todayDay, '2026-03-09');

    for (const [rangeLabel, range, expectedTotalTokensPerSession] of [
      ['all-time', 'all' as const, 250],
      ['single-day', { kind: 'custom' as const, startDate: todayDay, endDate: todayDay }, 100],
    ] as const) {
      (provider as any).globalTimeRange = range;

      // Dashboard range view remains capped at 1000.
      assert.equal(provider.getAntigravityRange('sessions')?.sessions.length, 1000, `${rangeLabel} dashboard cap`);

      // JSON export must contain all 1001 sessions with accurate selected-period token totals.
      writtenFiles.clear();
      await provider.exportUsageDataInteractive('sessions', 'json');
      assert.equal(writtenFiles.size, 1, `${rangeLabel} json written`);
      const jsonContent = [...writtenFiles.values()][0];
      const parsed = JSON.parse(jsonContent) as {
        rows: Array<{ provider: string; session_number: number; total_tokens: number }>;
      };
      assert.equal(parsed.rows.length, 1001, `${rangeLabel} json rowCount`);
      assert.equal(
        parsed.rows.reduce((sum, row) => sum + row.total_tokens, 0),
        1001 * expectedTotalTokensPerSession,
        `${rangeLabel} json total_tokens`,
      );

      // CSV export must contain all 1001 sessions with accurate selected-period token totals.
      writtenFiles.clear();
      await provider.exportUsageDataInteractive('sessions', 'csv');
      assert.equal(writtenFiles.size, 1, `${rangeLabel} csv written`);
      const csvLines = [...writtenFiles.values()][0].trimEnd().split('\n');
      assert.equal(csvLines.length, 1 + 1001, `${rangeLabel} csv lines`);
      const headers = csvLines[0].split(',');
      const totalTokensIdx = headers.indexOf('total_tokens');
      assert.ok(totalTokensIdx >= 0);
      const csvTokenSum = csvLines.slice(1).reduce((sum, line) => sum + Number(line.split(',')[totalTokensIdx]), 0);
      assert.equal(csvTokenSum, 1001 * expectedTotalTokensPerSession, `${rangeLabel} csv total_tokens`);
    }
  } finally {
    Date.now = originalNow;
    I18n.setTimezone(originalTz);
    I18n.setLanguage(originalLang as any, 'en');
    (Module as any)._load = originalLoad;
  }
});
