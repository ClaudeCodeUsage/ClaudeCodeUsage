import { test } from 'node:test';
import * as assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { SUPPORTED_LANGUAGES } from '../i18n/types';

const readJson = (name: string) => JSON.parse(readFileSync(resolve(process.cwd(), name), 'utf8'));
const key = 'ccu.command.releaseRecap';

test('release recap contributes one command gated to trusted local workspaces with folders', () => {
  const commands: Array<{ command: string; title: string; category: string; enablement?: string }> =
    readJson('package.json').contributes.commands;
  const usageExport = commands.find(entry => entry.command === 'claudeCodeUsage.exportUsageData');
  assert.ok(usageExport?.category);
  const recap = commands.filter(entry => entry.command === 'claudeCodeUsage.releaseRecap');
  assert.equal(recap.length, 1);
  assert.equal(recap[0].title, `%${key}%`);
  assert.equal(recap[0].category, usageExport.category);
  assert.equal(recap[0].enablement, 'isWorkspaceTrusted && workspaceFolderCount > 0 && !remoteName');
});

test('release recap has a localized command title in every manifest locale', () => {
  const titles = new Set<string>();
  for (const locale of SUPPORTED_LANGUAGES) {
    const suffix = locale === 'en' ? '' : locale === 'de-DE' ? '.de' : `.${locale.toLowerCase()}`;
    const title = readJson(`package.nls${suffix}.json`)[key];
    assert.ok(typeof title === 'string' && title.trim(), locale);
    if (locale === 'en') assert.equal(title, 'Release Recap and Credits');
    if (locale === 'zh-CN') assert.equal(title, '版本开发回顾与片尾字幕');
    titles.add(title.trim());
  }
  assert.equal(titles.size, SUPPORTED_LANGUAGES.length);
});

test('the host registers one picker-only entry and retires it on workspace, reset and disposal', () => {
  const host = readFileSync(resolve(process.cwd(), 'src/extension.ts'), 'utf8');
  assert.equal(host.split("registerCommand('claudeCodeUsage.releaseRecap'").length, 2);
  assert.match(host, /registerCommand\('claudeCodeUsage.releaseRecap', \(\) => this.releaseRecap.open\(\)/);
  for (const owner of ['onDidChangeWorkspaceFolders(() => {', 'private async resetSharingPreferencesHost()',
    'private async clearAllExtensionDerivedData()', 'private onConfigurationChanged()', 'dispose(): Promise<void> {']) {
    const start = host.indexOf(owner);
    assert.ok(start >= 0 && host.slice(start, start + 450).includes('this.releaseRecap?.dispose()'), owner);
  }
});
