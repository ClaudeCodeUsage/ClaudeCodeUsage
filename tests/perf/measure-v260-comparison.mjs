#!/usr/bin/env node

// Compare a packaged extension with the historical synthetic baseline.
// The VS Code API is mocked and each probe runs with an empty, isolated home.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const repo = fileURLToPath(new URL('../../', import.meta.url));
const help = `Usage: node tests/perf/measure-v260-comparison.mjs [--baseline <path>] [--out <path>] [--vsix <path>]

  --baseline <path>  Before measurements (default /tmp/v260-before-baseline.json).
  --out <path>       Also save { baseline, after, comparisonTable } as JSON.
  --vsix <path>      Measure an existing production VSIX. Otherwise build a
                     temporary VSIX with the locally installed release tools
                     and restore the development build.
  --help            Show this help.

Prints a Markdown comparison and JSON to stdout. Uses only synthetic local data.
Requires Node, unzip, and the project's installed dependencies.`;

function parseArgs(args) {
  const options = { baseline: '/tmp/v260-before-baseline.json' };
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];
    if (flag === '--help' || flag === '-h') return null;
    const value = args[i + 1];
    if (!['--baseline', '--out', '--vsix'].includes(flag) || !value || value.startsWith('--')) {
      throw new Error(`Expected --baseline, --out or --vsix with a path, got ${flag}`);
    }
    options[flag.slice(2)] = path.resolve(value);
    i++;
  }
  return options;
}

function run(command, args, options = {}) {
  return execFileSync(command, args, {
    cwd: repo,
    encoding: 'utf8',
    timeout: 180_000,
    maxBuffer: 16 * 1024 * 1024,
    ...options,
  });
}

function median(values) {
  return [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
}

function inspectAndExtract(vsixPath, directory) {
  // unzip -lv reads sizes from the central directory, including compressed size.
  const listing = run('unzip', ['-lv', vsixPath]);
  const rows = [...listing.matchAll(/^\s*(\d+)\s+\S+\s+(\d+)\s+-?\d+%\s+\S+\s+\S+\s+[0-9a-f]{8}\s+(.+)$/gmi)];
  assert.ok(rows.length > 0, 'Unable to read VSIX central directory');
  const out = rows.filter(([, , , name]) => name.startsWith('extension/out/') && !name.endsWith('/'));
  const outNames = new Set(out.map(([, , , name]) => name));
  for (const entry of ['extension.js', 'claudeIndexWorker.js', 'i18n/locales/en.js',
    'webview-assets/dashboard.js', 'webview-assets/dashboard.css']) {
    assert.ok(outNames.has(`extension/out/${entry}`), `Missing production bundle entry ${entry}`);
  }
  assert.ok(!outNames.has('extension/out/webview.js'), 'Supply a production esbuild VSIX');
  run('unzip', ['-oq', vsixPath, 'extension/package.json', 'extension/out/*', 'extension/assets/*', '-d', directory]);
  return {
    vsixPath,
    vsixBytes: statSync(vsixPath).size,
    vsixEntryCount: rows.length,
    outFileCount: out.length,
    outJsFileCount: out.filter(([, , , name]) => name.endsWith('.js')).length,
    outUncompressedBytes: out.reduce((sum, [, size]) => sum + Number(size), 0),
    outCompressedBytes: out.reduce((sum, [, , size]) => sum + Number(size), 0),
  };
}

// Keep this function self-contained. The child serializes it into node -e.
async function childProbe() {
  const assert = require('node:assert/strict');
  const fs = require('node:fs');
  const path = require('node:path');
  const Module = require('node:module');
  const { performance } = require('node:perf_hooks');
  const [probe, extensionRoot, repo, storage] = process.argv.slice(1);
  const out = path.join(extensionRoot, 'out');
  const entry = path.join(out, 'extension.js');

  // Extension diagnostics go to stderr, keeping stdout a single JSON document.
  console.log = (...args) => console.error(...args);
  global.fetch = async () => { throw new Error('Network is disabled in benchmark probes'); };

  const noop = () => undefined;
  const disposable = { dispose: noop };
  const asyncNoop = async () => undefined;
  const uri = fsPath => ({
    fsPath,
    path: fsPath,
    scheme: 'file',
    toString: () => fsPath,
    with: changes => uri(changes.path ?? fsPath),
  });
  const configured = new Map([
    ['dataDirectory', path.join(storage, 'claude')],
    ['codex.dataDirectory', path.join(storage, 'codex')],
    ['antigravity.dataDirectory', path.join(storage, 'antigravity')],
  ]);
  let makePanel;
  const vscode = {
    StatusBarAlignment: { Left: 1, Right: 2 },
    ColorThemeKind: { Light: 1, Dark: 2, HighContrast: 3, HighContrastLight: 4 },
    ViewColumn: { One: 1 },
    Uri: { file: uri, joinPath: (base, ...parts) => uri(path.join(base.fsPath, ...parts)) },
    env: { language: 'en', uriScheme: 'vscode', machineId: 'synthetic-benchmark' },
    extensions: { getExtension: noop },
    authentication: { getSession: asyncNoop },
    commands: { registerCommand: () => disposable, executeCommand: asyncNoop },
    workspace: {
      workspaceFolders: undefined,
      getConfiguration: () => ({
        get: (key, fallback) => configured.get(key) ?? fallback,
        inspect: key => configured.has(key) ? { globalValue: configured.get(key) } : undefined,
        update: asyncNoop,
      }),
      onDidChangeConfiguration: () => disposable,
      onDidChangeWorkspaceFolders: () => disposable,
    },
    window: {
      state: { focused: false },
      activeColorTheme: { kind: 1 },
      createOutputChannel: () => ({ appendLine: noop, show: noop, dispose: noop }),
      createStatusBarItem: () => ({ show: noop, hide: noop, dispose: noop }),
      createWebviewPanel: (...args) => makePanel(...args),
      onDidChangeWindowState: () => disposable,
      registerWebviewViewProvider: () => disposable,
    },
  };
  const memento = () => {
    const data = new Map();
    return { get: (key, fallback) => data.get(key) ?? fallback,
      update: async (key, value) => { data.set(key, value); } };
  };
  function createContext() {
    return {
      extensionPath: extensionRoot,
      extensionUri: uri(extensionRoot),
      globalStorageUri: uri(storage),
      extension: { packageJSON: require(path.join(extensionRoot, 'package.json')) },
      globalState: memento(),
      workspaceState: memento(),
      secrets: { get: asyncNoop, store: asyncNoop, delete: asyncNoop },
      subscriptions: [],
    };
  }

  const originalLoad = Module._load;
  Module._load = function (name, parent, isMain) {
    return name === 'vscode' ? vscode : originalLoad.call(this, name, parent, isMain);
  };
  const workerThreads = require('node:worker_threads');
  const OriginalWorker = workerThreads.Worker;
  let workerSpawns = 0;
  if (probe === 'dualWindow') {
    workerThreads.Worker = class extends OriginalWorker {
      constructor(...args) {
        super(...args);
        workerSpawns++;
      }
    };
  }

  try {
    const context = createContext();
    if (probe === 'coldLoad') {
      const heapUsedBefore = process.memoryUsage().heapUsed;
      const startedAt = performance.now();
      const extension = require(entry);
      const requiredAt = performance.now();
      try {
        await extension.activate(context);
        const activatedAt = performance.now();
        const { heapUsed: heapUsedAfter, rss: rssAfter } = process.memoryUsage();
        const outReal = fs.realpathSync(out);
        const loaded = Object.keys(require.cache).filter(filename => filename.startsWith(outReal + path.sep));
        const loadedLocaleModules = loaded
          .map(filename => path.relative(outReal, filename).split(path.sep).join('/'))
          .filter(filename => filename.startsWith('i18n/locales/')).sort();
        assert.deepEqual(loadedLocaleModules, ['i18n/locales/en.js'],
          'English activation must load exactly its locale chunk');
        const ms = value => Number(value.toFixed(2));
        return {
          requireMs: ms(requiredAt - startedAt),
          activateMs: ms(activatedAt - requiredAt),
          totalColdMs: ms(activatedAt - startedAt),
          heapUsedBefore, heapUsedAfter, heapDeltaBytes: heapUsedAfter - heapUsedBefore, rssAfter,
          loadedOutModules: loaded.length, loadedLocaleModules,
        };
      } finally {
        await extension.deactivate();
      }
    }

    const { ClaudeCodeUsageExtension } = require(entry);
    const first = new ClaudeCodeUsageExtension(context);
    try {
      if (probe === 'dualWindow') {
        const second = new ClaudeCodeUsageExtension(createContext());
        const directory = configured.get('dataDirectory');
        const project = path.join(directory, 'projects', '-synthetic');
        const timestamp = new Date().toISOString();
        fs.mkdirSync(project, { recursive: true });
        fs.writeFileSync(path.join(project, 'fixture.jsonl'), JSON.stringify({
          type: 'assistant', timestamp, requestId: 'synthetic-request',
          message: { id: 'synthetic-message', model: 'claude-opus-5-5',
            usage: { input_tokens: 200, output_tokens: 40 } },
        }) + '\n');
        const input = {
          dataDirectory: directory, indexPath: path.join(storage, 'claude-index-v1.json'),
          salt: '1'.repeat(64), analyzeContent: false, windowDays: 30, timeZone: 'UTC',
          pricingBackend: 'anthropic',
        };
        try {
          const results = await Promise.all([first, second].map(window => window.claudeIndexClient.refresh(input)));
          const resultsReceived = results.map(result => result.diagnostics.filesFailed === 0 &&
            Object.keys(result.persistedIndex.files).length === 1 &&
            Object.values(result.persistedIndex.files)[0].usage.length === 1);
          assert.deepEqual(resultsReceived, [true, true], 'Both windows must receive indexed fixture usage');
          return { workerSpawns, resultsReceived };
        } finally {
          await second.dispose();
        }
      }

      assert.equal(probe, 'webview');
      const { renderHarness } = require(path.join(repo, 'tests/ui/support/render-harness.cjs'));
      const { freezeClock } = require(path.join(repo, 'tests/ui/support/frozen-clock.cjs'));
      const { CODEX_WEBVIEW_NOW } = require(path.join(repo, 'out/test/codexWebviewFixtures.js'));
      const provider = first.webviewProvider;
      const records = Array.from({ length: 50_000 }, (_, i) => ({
        type: 'assistant', timestamp: new Date(CODEX_WEBVIEW_NOW - i * 60_000).toISOString(),
        _sessionId: 'synthetic-session-' + i % 100, requestId: 'synthetic-request-' + i,
        message: { id: 'synthetic-message-' + i, model: 'claude-opus-5-5',
          usage: { input_tokens: 200, output_tokens: 40, cache_read_input_tokens: 400 } },
      }));
      const originalUpdate = provider.updateData;
      provider.updateData = function (...args) {
        args[9] = records;
        return originalUpdate.apply(this, args);
      };
      try {
        await renderHarness({ provider: 'claude', autoRefresh: false, createProvider: () => provider });
      } finally {
        delete provider.updateData;
      }
      provider.panel = undefined;
      provider.dataPanelCache.clear();
      provider.weeklyUsageCache = undefined;

      const patches = [];
      const htmlWrites = [];
      const panel = {
        visible: true, reveal: noop, dispose: noop,
        onDidDispose: () => disposable, onDidChangeViewState: () => disposable,
        webview: {
          set html(html) { htmlWrites.push(Buffer.byteLength(html)); },
          asWebviewUri: resource => ({ toString: () => 'vscode-resource://synthetic/' + path.basename(resource.fsPath) }),
          cspSource: 'vscode-resource://synthetic',
          onDidReceiveMessage: () => disposable,
          postMessage: async message => {
            if (message.command === 'dashboardDataPatch') patches.push(message);
            return true;
          },
        },
      };
      let retainContextWhenHidden;
      makePanel = (_type, _title, _column, options) => {
        retainContextWhenHidden = options.retainContextWhenHidden;
        return panel;
      };
      const restoreClock = freezeClock(CODEX_WEBVIEW_NOW + 7_200_000);
      try {
        provider.show('today');
        assert.equal(htmlWrites.length, 1, 'Expected one initial overview document');
        assert.equal(retainContextWhenHidden, false);
        provider.webviewClientReady = true;
        const samples = [];
        for (let i = 0; i < 15; i++) {
          const start = performance.now();
          provider.todayData = { ...provider.todayData, totalCost: provider.todayData.totalCost + 0.37 };
          provider.updateWebview();
          await new Promise(resolve => setImmediate(resolve));
          samples.push(performance.now() - start);
          assert.equal(patches.length, i + 1, 'Expected one patch per Today update');
          assert.equal(patches.at(-1).mode, 'active-panel');
          assert.equal(patches.at(-1).panelId, 'overview');
          provider.pendingDashboardLivePatch = undefined;
        }
        assert.equal(htmlWrites.length, 1, 'An active-panel patch must not rebuild the document');
        const todayPatchCount = patches.length;
        const hiddenUpdateTriggers = 3;
        panel.visible = false;
        for (let i = 0; i < hiddenUpdateTriggers; i++) provider.updateWebview();
        await new Promise(resolve => setImmediate(resolve));
        const middle = values => [...values].sort((a, b) => a - b)[Math.floor(values.length / 2)];
        return {
          initialHtmlBytes: htmlWrites[0], retainContextWhenHidden,
          medianTodayRefreshMs: Number(middle(samples).toFixed(3)),
          medianTodayPatchPayloadBytes: middle(patches.slice(0, todayPatchCount)
            .map(message => Buffer.byteLength(JSON.stringify(message)))),
          todayPatchCount, hiddenUpdateTriggers, hiddenPatchCount: patches.length - todayPatchCount,
          hiddenHtmlWrites: htmlWrites.length - 1,
        };
      } finally {
        restoreClock();
      }
    } finally {
      await first.dispose();
    }
  } finally {
    workerThreads.Worker = OriginalWorker;
    Module._load = originalLoad;
  }
}

export function measureProbes(extensionRoot, scratch) {
  const probe = (name, index = 0) => {
    const root = path.join(scratch, name + '-' + index);
    const home = path.join(root, 'home');
    const storage = path.join(root, 'storage');
    mkdirSync(home, { recursive: true });
    mkdirSync(storage, { recursive: true });
    const env = {
      HOME: home, USERPROFILE: home, XDG_CONFIG_HOME: home, XDG_DATA_HOME: home, XDG_CACHE_HOME: home,
      CLAUDE_CONFIG_DIR: path.join(home, '.claude'), CODEX_HOME: path.join(home, '.codex'),
      GEMINI_HOME: path.join(home, '.gemini'), TMPDIR: root, TMP: root, TEMP: root, TZ: 'Asia/Hong_Kong',
      ...(process.env.SystemRoot ? { SystemRoot: process.env.SystemRoot } : {}),
    };
    const source = `(${childProbe.toString()})().then(result => process.stdout.write(JSON.stringify(result)))
      .catch(error => { console.error(error); process.exitCode = 1; });`;
    try {
      return JSON.parse(run(process.execPath, ['-e', source, name, extensionRoot, repo, storage], {
        cwd: extensionRoot, env, stdio: ['ignore', 'pipe', 'pipe'],
      }));
    } catch (error) {
      throw new Error(`${name} probe failed: ${error.stderr?.trim() || error.message}`);
    }
  };
  const runs = Array.from({ length: 3 }, (_, i) => probe('coldLoad', i));
  const medianOf = key => median(runs.map(row => row[key]));
  return {
    coldLoad: {
      runs, medianRequireMs: medianOf('requireMs'), medianActivateMs: medianOf('activateMs'),
      medianTotalColdMs: medianOf('totalColdMs'), medianHeapUsedAfter: medianOf('heapUsedAfter'),
      medianHeapDeltaBytes: medianOf('heapDeltaBytes'), medianRssAfter: medianOf('rssAfter'),
      loadedOutModules: medianOf('loadedOutModules'), loadedLocaleModules: runs[0].loadedLocaleModules,
    },
    webview: probe('webview'),
    dualWindow: probe('dualWindow'),
  };
}

const metrics = [
  ['VSIX size', 'vsix.vsixBytes', 'bytes'], ['VSIX entries', 'vsix.vsixEntryCount', 'count'],
  ['Files under out/', 'vsix.outFileCount', 'count'], ['JS files under out/', 'vsix.outJsFileCount', 'count'],
  ['Uncompressed out/ bytes', 'vsix.outUncompressedBytes', 'bytes'],
  ['Compressed out/ bytes', 'vsix.outCompressedBytes', 'bytes'],
  ['Cold require', 'coldLoad.medianRequireMs', 'ms'], ['Cold activate', 'coldLoad.medianActivateMs', 'ms'],
  ['Total cold load', 'coldLoad.medianTotalColdMs', 'ms'],
  ['Heap used after activation', 'coldLoad.medianHeapUsedAfter', 'bytes'],
  ['Cold heap growth', 'coldLoad.medianHeapDeltaBytes', 'bytes'],
  ['RSS after activation', 'coldLoad.medianRssAfter', 'bytes'],
  ['Loaded out/ modules', 'coldLoad.loadedOutModules', 'count'],
  ['Loaded locale chunks', 'coldLoad.loadedLocaleModules', 'list'],
  ['Initial dashboard HTML', 'webview.initialHtmlBytes', 'bytes'],
  ['Retain webview while hidden', 'webview.retainContextWhenHidden', 'boolean'],
  ['Today refresh', 'webview.medianTodayRefreshMs', 'ms'],
  ['Today IPC patch payload', 'webview.medianTodayPatchPayloadBytes', 'bytes'],
  ['Today patches', 'webview.todayPatchCount', 'count', false],
  ['Hidden update triggers', 'webview.hiddenUpdateTriggers', 'count', false],
  ['Hidden patches', 'webview.hiddenPatchCount', 'count'],
  ['Hidden HTML writes', 'webview.hiddenHtmlWrites', 'count'],
  ['Dual-window worker spawns', 'dualWindow.workerSpawns', 'count'],
  ['Dual-window results received', 'dualWindow.resultsReceived', 'list'],
];

function metricValue(measurements, key) {
  const [group, field] = key.split('.');
  return measurements[group]?.[field];
}

function compare(before, after) {
  return metrics.map(([metric, key, unit, lowerIsBetter = true]) => {
    const baseline = metricValue(before, key);
    const candidate = metricValue(after, key);
    const numeric = unit === 'ms' || unit === 'bytes' || unit === 'count';
    assert.ok(numeric ? Number.isFinite(candidate) : candidate !== undefined, `Missing candidate metric: ${key}`);
    const delta = numeric ? Number((candidate - baseline).toFixed(3)) : null;
    const improvementPct = numeric && lowerIsBetter && baseline > 0
      ? Number((-delta / baseline * 100).toFixed(2)) : null;
    return { metric, key, unit, before: baseline, after: candidate, delta, improvementPct };
  });
}

function markdown(rows, baseline) {
  const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
  const signed = value => (value > 0 ? '+' : '') + number.format(value);
  function format(value, unit, key) {
    if (unit === 'list') return value.length ? value.join(', ') : 'None';
    if (unit === 'boolean') return String(value);
    if (key === 'vsix.vsixBytes') return `${(value / 1_000_000).toFixed(2)} MB (${number.format(value)} B)`;
    return number.format(value) + (unit === 'ms' ? ' ms' : unit === 'bytes' ? ' B' : '');
  }
  return [
    `| Metric | Before (${baseline.commit}) | After (v2.6.0 candidate) | Delta | Improvement |`,
    '| --- | ---: | ---: | ---: | ---: |',
    ...rows.map(row => `| ${row.metric} | ${format(row.before, row.unit, row.key)} | ${format(row.after, row.unit, row.key)} | ${row.delta === null ? '—' : signed(row.delta)} | ${row.improvementPct === null ? '—' : signed(row.improvementPct) + '%'} |`),
  ].join('\n');
}

function main(args) {
  const options = parseArgs(args);
  if (!options) {
    process.stdout.write(help + '\n');
    return;
  }
  const baseline = JSON.parse(readFileSync(options.baseline, 'utf8'));
  assert.ok(/^[0-9a-f]{7,40}$/.test(baseline.commit), 'Baseline requires a Git commit identifier');
  for (const [, key, unit] of metrics) {
    const value = metricValue(baseline, key);
    assert.ok(unit === 'list' ? Array.isArray(value) : unit === 'boolean' ? typeof value === 'boolean'
      : Number.isFinite(value), `Missing or invalid baseline metric: ${key}`);
  }
  const scratch = mkdtempSync(path.join(os.tmpdir(), 'ccu-v260-comparison-'));
  const vsixPath = options.vsix ?? path.join(scratch, 'candidate.vsix');
  try {
    if (!options.vsix) {
      const localVsce = path.join(repo, '.github/build-tools/node_modules/.bin', process.platform === 'win32' ? 'vsce.cmd' : 'vsce');
      assert.ok(existsSync(localVsce), 'Install the pinned .github/build-tools dependencies before packaging');
      try {
        run('npm', ['run', 'vscode:prepublish'], { stdio: 'inherit' });
        run(localVsce, ['package', '--no-dependencies', '-o', vsixPath], { stdio: 'inherit' });
      } finally {
        run('npm', ['run', 'compile'], { stdio: 'inherit' });
      }
    } else if (!existsSync(path.join(repo, 'out/test/codexWebviewFixtures.js'))) {
      run('npm', ['run', 'compile'], { stdio: 'inherit' });
    }
    const vsix = inspectAndExtract(vsixPath, scratch);
    const after = {
      capturedAt: new Date().toISOString(),
      commit: run('git', ['rev-parse', '--short=8', 'HEAD']).trim(),
      vsixSource: options.vsix ? 'supplied' : 'current-worktree',
      nodeVersion: process.version,
      platform: `${process.platform}-${process.arch}`,
      vsix,
      ...measureProbes(path.join(scratch, 'extension'), scratch),
    };
    const comparisonTable = compare(baseline, after);
    const json = JSON.stringify({ baseline, after, comparisonTable }, null, 2);
    if (options.out) writeFileSync(options.out, json + '\n');
    const sameRuntime = baseline.platform === after.platform && baseline.nodeVersion === after.nodeVersion;
    const environmentNote = sameRuntime ? '' :
      `\n\nRuntime differs: before ${baseline.nodeVersion} on ${baseline.platform}, after ${after.nodeVersion} on ${after.platform}.`;
    process.stdout.write(markdown(comparisonTable, baseline) + environmentNote + '\n\n' + json + '\n');
  } finally {
    rmSync(scratch, { force: true, recursive: true });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  try {
    main(process.argv.slice(2));
  } catch (error) {
    console.error(error);
    process.exitCode = 1;
  }
}
