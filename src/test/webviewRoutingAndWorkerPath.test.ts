import * as assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, rmSync, writeFileSync } from 'node:fs';
import Module = require('node:module');
import * as os from 'node:os';
import * as path from 'node:path';
import { test } from 'node:test';

import { resolveWorkerScript } from '../workerPath';

function withVscodeStub<T>(run: () => T): T {
  const originalLoad = (Module as unknown as { _load: (...args: unknown[]) => unknown })._load;
  (Module as unknown as { _load: (...args: unknown[]) => unknown })._load = function (
    request: unknown,
    parent: unknown,
    isMain: unknown,
  ) {
    if (request === 'vscode') {
      return {
        Uri: { file: (fsPath: string) => ({ fsPath, toString: () => `file://${fsPath}` }) },
        env: { machineId: 'test-host' },
      };
    }
    return originalLoad.call(this, request, parent, isMain);
  };
  try {
    return run();
  } finally {
    (Module as unknown as { _load: (...args: unknown[]) => unknown })._load = originalLoad;
  }
}

test('resolveWebviewAssets requires non-empty cspSource for external mode and falls back to inline otherwise', () => {
  withVscodeStub(() => {
    const { resolveWebviewAssets } = require('../webview/routing') as typeof import('../webview/routing');
    const extRoot = path.resolve(__dirname, '..', '..');

    const withValidCsp = resolveWebviewAssets(
      {
        cspSource: 'https://test.vscode-cdn.net',
        asWebviewUri: (uri: { fsPath: string }) => ({
          toString: () => `https://test.vscode-cdn.net/${path.basename(uri.fsPath)}`,
        }),
      } as unknown as import('vscode').Webview,
      extRoot,
    );
    assert.equal(withValidCsp.mode, 'external');
    assert.equal(withValidCsp.cspSource, 'https://test.vscode-cdn.net');
    assert.equal(withValidCsp.cssUri, 'https://test.vscode-cdn.net/dashboard.css');
    assert.equal(withValidCsp.jsUri, 'https://test.vscode-cdn.net/dashboard.js');

    // Empty or whitespace cspSource must fall back to inline instead of emitting `script-src ;`
    for (const badCsp of ['', '   ', undefined]) {
      const resolved = resolveWebviewAssets(
        {
          cspSource: badCsp,
          asWebviewUri: (uri: { fsPath: string }) => ({
            toString: () => `https://test.vscode-cdn.net/${path.basename(uri.fsPath)}`,
          }),
        } as unknown as import('vscode').Webview,
        extRoot,
      );
      assert.equal(resolved.mode, 'inline', `cspSource=${String(badCsp)} must use inline fallback`);
      assert.ok(resolved.cssText.length > 0);
      assert.ok(resolved.jsText.length > 0);
    }

    // Missing asWebviewUri or extensionPath uses inline fallback
    const noUri = resolveWebviewAssets(undefined, extRoot);
    assert.equal(noUri.mode, 'inline');
    assert.ok(noUri.jsText.length > 0);
  });
});

test('renewBootstrapDocumentId only mutates documentId inside ccu-bootstrap', () => {
  withVscodeStub(() => {
    const { renewBootstrapDocumentId } = require('../webview/routing') as typeof import('../webview/routing');
    const decoy = '111111111111111111111111111111111111111111111111';
    const oldId = '222222222222222222222222222222222222222222222222';
    const newId = '333333333333333333333333333333333333333333333333';
    const html =
      `<div data-raw='{"documentId":"${decoy}"}'>body</div>` +
      `<script type="application/json" id="ccu-bootstrap">{"documentId":"${oldId}","locale":"en"}</script>`;
    const updated = renewBootstrapDocumentId(html, newId);
    assert.ok(updated.includes(`"documentId":"${decoy}"`), 'decoy outside ccu-bootstrap must remain intact');
    assert.ok(
      updated.includes(`<script type="application/json" id="ccu-bootstrap">{"documentId":"${newId}","locale":"en"}</script>`),
      'bootstrap documentId must be updated',
    );
  });
});

test('getErrorContent escapes error text and keeps strict CSP when external assets are available', () => {
  withVscodeStub(() => {
    const { UsageWebviewProvider } = require('../webview') as typeof import('../webview');
    const provider = new UsageWebviewProvider({
      extensionPath: path.resolve(__dirname, '..', '..'),
    } as unknown as import('vscode').ExtensionContext) as unknown as {
      panel: unknown;
      error: string;
      getErrorContent(): string;
    };
    provider.panel = {
      webview: {
        cspSource: 'https://test.vscode-cdn.net',
        asWebviewUri: (uri: { fsPath: string }) => ({
          toString: () => `https://test.vscode-cdn.net/${path.basename(uri.fsPath)}`,
        }),
      },
    };
    provider.error = 'Failed <img src=x onerror=alert(1)> & "bad"';
    const html = provider.getErrorContent();
    assert.ok(html.includes('Failed &lt;img src=x onerror=alert(1)&gt; &amp; &quot;bad&quot;'));
    assert.doesNotMatch(html, /<img src=x/);
    assert.match(html, /script-src https:\/\/test\.vscode-cdn\.net;/);
  });
});

test('resolveWorkerScript prefers canonical relativeFromOut path and supports nested sibling layout', () => {
  const tmp = mkdtempSync(path.join(os.tmpdir(), 'ccu-worker-path-'));
  try {
    const outDir = path.join(tmp, 'out');
    const codexDir = path.join(outDir, 'providers', 'codex');
    mkdirSync(codexDir, { recursive: true });
    const canonical = path.join(codexDir, 'codexIndexWorker.js');
    const stray = path.join(outDir, 'codexIndexWorker.js');
    writeFileSync(canonical, '');
    writeFileSync(stray, '');

    // Bundled caller in `out/`: canonical nested path must win over a stray basename in `out/`
    assert.equal(
      resolveWorkerScript(outDir, path.join('providers', 'codex', 'codexIndexWorker.js')),
      canonical,
    );

    // Unbundled/worker caller in `out/providers/codex/`: resolves sibling cleanly
    assert.equal(
      resolveWorkerScript(codexDir, path.join('providers', 'codex', 'codexIndexWorker.js')),
      canonical,
    );
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
});
