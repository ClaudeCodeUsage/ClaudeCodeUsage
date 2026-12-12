import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import ts from 'typescript';

function readConfig(name) {
  const source = readFileSync(new URL('../../.vscode/' + name, import.meta.url), 'utf8');
  const { config, error } = ts.parseConfigFileTextToJson(name, source);
  assert.equal(error, undefined);
  return config;
}

test('F5 builds both the extension and webview assets without invoking a shell', () => {
  const launch = readConfig('launch.json').configurations.find(c => c.type === 'extensionHost');
  const { tasks } = readConfig('tasks.json');
  const build = tasks.find(t => t.label === launch.preLaunchTask);
  const compile = tasks.find(t => t.label === build.dependsOn);
  assert.ok(compile, 'F5 needs the TypeScript build before bundling assets');
  for (const task of [compile, build]) {
    assert.equal(task.type, 'process');
    assert.equal(task.command, 'node');
  }
  assert.deepEqual(compile.args, ['./node_modules/typescript/bin/tsc', '-p', './']);
  assert.deepEqual(build.args, ['./scripts/build.mjs', '--assets']);
});
