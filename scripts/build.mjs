import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { createRequire } from 'node:module';
import * as path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as vm from 'node:vm';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const esbuild = require('esbuild');

const LOCALES = ['en', 'de-DE', 'zh-TW', 'zh-CN', 'ja', 'ko', 'pt-BR', 'id', 'tr', 'fr'];

const WORKER_ENTRIES = [
  ['src/claudeIndexWorker.ts', 'out/claudeIndexWorker.js'],
  ['src/providers/codex/codexIndexWorker.ts', 'out/providers/codex/codexIndexWorker.js'],
  ['src/providers/codex/codexFilePassWorker.ts', 'out/providers/codex/codexFilePassWorker.js'],
  ['src/providers/antigravity/antigravityIndexWorker.ts', 'out/providers/antigravity/antigravityIndexWorker.js'],
];

function loadClientHelperScript(relSourcePath, exportName) {
  const source = readFileSync(path.join(REPO_ROOT, relSourcePath), 'utf8');
  const { code } = esbuild.transformSync(source, {
    loader: 'ts',
    format: 'cjs',
    target: 'es2020',
  });
  const mod = { exports: {} };
  vm.runInNewContext(code, { module: mod, exports: mod.exports });
  const fn = mod.exports[exportName];
  if (typeof fn !== 'function') {
    throw new Error(`Expected function export ${exportName} in ${relSourcePath}`);
  }
  return fn();
}

function createClientHelperInjectionPlugin() {
  const runtimeFile = path.resolve(REPO_ROOT, 'src/webview/client/dashboardRuntime.js');
  return {
    name: 'ccu-inject-client-helpers',
    setup(build) {
      build.onLoad({ filter: /dashboardRuntime\.js$/ }, (args) => {
        if (path.resolve(args.path) !== runtimeFile) {
          return null;
        }
        const refreshScript = loadClientHelperScript(
          'src/dashboardRefreshClient.ts',
          'getDashboardRefreshClientScript',
        );
        const chartA11yScript = loadClientHelperScript(
          'src/chartAccessibilityClient.ts',
          'getChartAccessibilityClientScript',
        );
        const providerNavScript = loadClientHelperScript(
          'src/providerNavClient.ts',
          'getProviderNavClientScript',
        );
        let contents = readFileSync(args.path, 'utf8');
        const replacements = [
          ['/* __INJECT_DASHBOARD_REFRESH_CLIENT__ */', refreshScript],
          ['/* __INJECT_CHART_ACCESSIBILITY_CLIENT__ */', chartA11yScript],
          ['/* __INJECT_PROVIDER_NAV_CLIENT__ */', providerNavScript],
        ];
        for (const [marker, scriptBody] of replacements) {
          if (!contents.includes(marker)) {
            throw new Error(`Missing client helper marker ${marker} in ${args.path}`);
          }
          contents = contents.replace(marker, () => scriptBody);
        }
        return { contents, loader: 'js' };
      });
    },
  };
}

function runTscCheck(tsconfigRelPath) {
  const tscEntry = require.resolve('typescript/bin/tsc');
  execFileSync(process.execPath, [tscEntry, '--noEmit', '-p', path.join(REPO_ROOT, tsconfigRelPath)], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
  });
}

async function buildWebviewAssets({ minify }) {
  mkdirSync(path.join(REPO_ROOT, 'out/webview-assets'), { recursive: true });
  await Promise.all([
    esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src/webview/client/index.ts')],
      outfile: path.join(REPO_ROOT, 'out/webview-assets/dashboard.js'),
      bundle: true,
      platform: 'browser',
      format: 'iife',
      target: ['es2020'],
      minifySyntax: minify,
      minifyWhitespace: minify,
      minifyIdentifiers: false,
      keepNames: true,
      plugins: [createClientHelperInjectionPlugin()],
    }),
    esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src/webview/client/companion.ts')],
      outfile: path.join(REPO_ROOT, 'out/webview-assets/companion.js'),
      bundle: true,
      platform: 'browser',
      format: 'iife',
      target: ['es2020'],
      minify,
    }),
    ...['dashboard', 'companion'].map((name) => esbuild.build({
      entryPoints: [path.join(REPO_ROOT, 'src/webview/styles', name + '.css')],
      outfile: path.join(REPO_ROOT, 'out/webview-assets', name + '.css'),
      bundle: true,
      minify,
      target: ['es2020'],
    })),
  ]);
}

async function buildProd() {
  runTscCheck('tsconfig.json');
  runTscCheck('tsconfig.client.json');

  rmSync(path.join(REPO_ROOT, 'out'), { recursive: true, force: true });
  mkdirSync(path.join(REPO_ROOT, 'out/i18n/locales'), { recursive: true });

  const commonNodeOptions = {
    bundle: true,
    platform: 'node',
    format: 'cjs',
    target: ['es2020'],
    minifySyntax: true,
    minifyWhitespace: true,
    // Keep identifier names intact so .github/scripts/vsixPolicy.mjs bundle markers stay verifiable.
    minifyIdentifiers: false,
    keepNames: true,
  };

  // 1. Main extension entry (externalize vscode and lazy locale chunks)
  await esbuild.build({
    ...commonNodeOptions,
    entryPoints: [path.join(REPO_ROOT, 'src/extension.ts')],
    outfile: path.join(REPO_ROOT, 'out/extension.js'),
    external: ['vscode', './i18n/locales/*'],
  });

  // 2. All 4 standalone Worker entries at their exact relative paths
  await Promise.all(
    WORKER_ENTRIES.map(([entry, outfile]) =>
      esbuild.build({
        ...commonNodeOptions,
        entryPoints: [path.join(REPO_ROOT, entry)],
        outfile: path.join(REPO_ROOT, outfile),
      }),
    ),
  );

  // 3. Externalized locale chunks
  await Promise.all(
    LOCALES.map((locale) =>
      esbuild.build({
        ...commonNodeOptions,
        entryPoints: [path.join(REPO_ROOT, `src/i18n/locales/${locale}.ts`)],
        outfile: path.join(REPO_ROOT, `out/i18n/locales/${locale}.js`),
      }),
    ),
  );

  // 4. Minified external webview assets
  await buildWebviewAssets({ minify: true });
}

async function main() {
  const mode = process.argv[2];
  if (mode === '--assets') {
    runTscCheck('tsconfig.client.json');
    await buildWebviewAssets({ minify: false });
    return;
  }
  if (mode === '--prod') {
    await buildProd();
    return;
  }
  throw new Error('Usage: node scripts/build.mjs <--assets|--prod>');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
