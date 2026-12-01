import * as fs from 'fs';
import * as path from 'path';
import { test } from 'node:test';
import * as assert from 'node:assert/strict';

test('presentation toggles refresh dashboard UI without rebuilding providers', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '..', '..', 'src', 'extension.ts'),
    'utf8',
  );

  assert.match(
    source,
    /DASHBOARD_ONLY_SETTINGS\s*=\s*new Set\(\[[\s\S]*?'showWeeklyEquivalentValue'[\s\S]*?'showProjectUsageMatrix'[\s\S]*?\]\)/,
  );
  assert.match(
    source,
    /DASHBOARD_ONLY_SETTINGS\.has\(key\)[\s\S]*?this\.syncProviderUi\(\);[\s\S]*?return;/,
  );
});

test('currency display settings reformat materialized data without rebuilding providers', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '..', '..', 'src', 'extension.ts'),
    'utf8',
  );

  assert.match(
    source,
    /COST_DISPLAY_SETTINGS\s*=\s*new Set\(\[[\s\S]*?'decimalPlaces'[\s\S]*?'displayCurrency'[\s\S]*?\]\)/,
  );
  assert.doesNotMatch(
    source.match(/COST_DISPLAY_SETTINGS\s*=\s*new Set\(\[([\s\S]*?)\]\)/)?.[1] ?? '',
    /usdConversionRate/,
  );
  const branch = source.match(
    /if \(key && ClaudeCodeUsageExtension\.COST_DISPLAY_SETTINGS\.has\(key\)\) \{([\s\S]*?)\n    \}/,
  )?.[1] ?? '';
  assert.match(branch, /this\.applyFormattingConfiguration\(config\)/);
  assert.match(branch, /this\.webviewProvider\.invalidateShareCardPreview\(\)/);
  assert.match(branch, /this\.syncProviderUi\(\)/);
  assert.match(branch, /return;/);
  assert.doesNotMatch(branch, /restart|createCodexProvider|startWatcher|scan/i);
});

test('pricing changes also invalidate sharing projections before a dashboard refresh', () => {
  const source = fs.readFileSync(
    path.join(__dirname, '..', '..', 'src', 'extension.ts'),
    'utf8',
  );
  assert.match(
    source,
    /private async refreshPricing\(\)[\s\S]*?this\.invalidateClaudeUsagePricingCache\(\);\s*this\.webviewProvider\.invalidateShareCardPreview\(\{\s*pricingChanged:\s*true\s*\}\);/,
  );
  assert.match(
    source,
    /if \(pricingBackendChanged\) \{\s*this\.invalidateClaudeUsagePricingCache\(\);\s*this\.webviewProvider\.invalidateShareCardPreview\(\{\s*pricingChanged:\s*true\s*\}\);/,
  );
});


test('real host routes each diagnostic switch to UI only, never source refresh',()=>{
 const Module=require('node:module'),load=Module._load;
 Module._load=function(name:string,...args:unknown[]){return name==='vscode'?{env:{}}:load.call(this,name,...args);};
 let Extension:any;try{Extension=require('../extension').ClaudeCodeUsageExtension;}finally{Module._load=load;}
 const owner:any=Object.create(Extension.prototype);let ui=0;
 owner.disposed=false;owner.syncProviderUi=()=>ui++;
 for(const method of ['refreshData','onConfigurationChanged','createCodexProvider','startWatcher'])owner[method]=()=>{throw Error('Forbidden source work '+method);};
 for(const key of ['showUsageThroughput','showUsageChange'])owner.onSettingsChangedFromPanel(key);
 assert.equal(ui,2);
});

test('Codex usage format edits only reformat existing status and materialized UI',()=>{
 const Module=require('node:module'),load=Module._load;
 Module._load=function(name:string,...args:unknown[]){return name==='vscode'?{env:{}}:load.call(this,name,...args);};
 let Extension:any;try{Extension=require('../extension').ClaudeCodeUsageExtension;}finally{Module._load=load;}
 const owner:any=Object.create(Extension.prototype);let ui=0,format:any;
 owner.disposed=false;owner.cache={usageLimits:null};owner.syncProviderUi=()=>ui++;
 owner.getConfiguration=()=>({codexStatusBarUsageFormat:'CX {input} {output}'});
 owner.statusBar={setVisibility:(...args:any[])=>format=args[10],updateQuota:()=>undefined};
 owner.getClaudeQuotaPaceSnapshot=()=>null;
 for(const method of ['refreshData','onConfigurationChanged','createCodexProvider','startWatcher'])owner[method]=()=>{throw Error('Forbidden source work '+method);};
 owner.onSettingsChangedFromPanel('codex.statusBarUsageFormat');
 assert.equal(ui,1);assert.equal(format,'CX {input} {output}');
});

test('native UX switches update presentation without restarting providers', () => {
  const { ClaudeCodeUsageExtension } = require('../extension');
  const owner = Object.create(ClaudeCodeUsageExtension.prototype);
  const calls: string[] = [];
  owner.disposed = false;
  owner.getConfiguration = () => ({ enableSidebarCompanion: true, statusBarHoverQuickActions: true });
  owner.syncCompanionSetting = (config: { enableSidebarCompanion: boolean }) => calls.push(`companion=${config.enableSidebarCompanion}`);
  owner.syncProviderUi = () => calls.push('sync');
  owner.cache = { usageLimits: null };
  owner.statusBar = {
    setVisibility: (...args: unknown[]) => calls.push(`visibility=${args.length}`),
    setHoverOptions: (options: { quickActions: boolean }) => calls.push(`hover=${options.quickActions}`),
    updateQuota: () => undefined,
  };
  owner.getClaudeQuotaPaceSnapshot = () => null;
  owner.getClaudeFiveHourBurn = () => null;
  owner.onConfigurationChanged = () => assert.fail('Presentation switches must avoid a reload');

  owner.onSettingsChangedFromPanel('enableSidebarCompanion');
  owner.onSettingsChangedFromPanel('statusBarHoverQuickActions');
  owner.onSettingsChangedFromPanel('statusBarHoverMultiProvider');
  assert.deepEqual(calls, ['companion=true', 'visibility=11', 'hover=true', 'sync',
    'visibility=11', 'hover=true', 'sync']);
});

test('provider switching persists only enabled providers through the status bar path', async () => {
  const { ClaudeCodeUsageExtension } = require('../extension');
  const owner = Object.create(ClaudeCodeUsageExtension.prototype);
  const calls: string[] = [];
  const config = { statusBarProvider: 'claude', codexEnabled: true, antigravityEnabled: false };
  owner.getConfiguration = () => config;
  owner.settings = {
    set: async (key: string, value: string) => {
      calls.push(`${key}=${value}`);
      config.statusBarProvider = value;
    },
  };
  owner.onSettingsChangedFromPanel = (key: string) => calls.push(key);

  await owner.switchStatusBarProvider('antigravity');
  await owner.switchStatusBarProvider('constructor');
  await owner.switchStatusBarProvider(['codex']);
  await owner.switchStatusBarProvider('codex');
  await owner.switchStatusBarProvider();
  assert.deepEqual(calls, ['statusBarProvider=codex', 'statusBarProvider',
    'statusBarProvider=claude', 'statusBarProvider']);
});

test('quota refresh reaches each enabled source and leaves disabled ones idle', async () => {
  const { ClaudeCodeUsageExtension } = require('../extension');
  const owner = Object.create(ClaudeCodeUsageExtension.prototype);
  const calls: string[] = [];
  const config = { usageLimitTracking: true, codexEnabled: true,
    antigravityEnabled: true, antigravityQuotaEnabled: true };
  owner.getConfiguration = () => config;
  owner.refreshClaudeQuotaManually = async () => calls.push('claude');
  owner.refreshCodexData = async (trigger: string) => calls.push(`codex=${trigger}`);
  owner.refreshAntigravityData = async (trigger: string) => calls.push(`antigravity=${trigger}`);

  await owner.refreshAllQuotas();
  assert.deepEqual(calls, ['claude', 'codex=manual', 'antigravity=manual']);
  calls.length = 0;
  Object.assign(config, { usageLimitTracking: false, codexEnabled: false, antigravityQuotaEnabled: false });
  await owner.refreshAllQuotas();
  assert.deepEqual(calls, []);
});
