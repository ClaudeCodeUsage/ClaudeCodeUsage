import {test} from 'node:test';
import * as assert from 'node:assert/strict';
const loader=require('node:module'),originalLoad=loader._load;
const noop=()=>undefined;
const vscode={window:{state:{focused:false},createOutputChannel:()=>({appendLine:noop,dispose:noop})},workspace:{workspaceFolders:[]},env:{}};
loader._load=function(name:string,...args:unknown[]){return name==='vscode'?vscode:originalLoad.call(this,name,...args);};
const View=require('../webview').UsageWebviewProvider;
loader._load=function(name:string,...args:any[]){
 if(name==='vscode')return vscode;
 if(name==='./statusBar')return{StatusBarManager:class {}};
 if(name==='./webview')return{UsageWebviewProvider:class {constructor(context:any){return Object.assign(Object.create(View.prototype),{context,setAchievementWindowFocused:noop});}}};
 return originalLoad.call(this,name,...args);
};
let Extension:any;try{Extension=require('../extension').ClaudeCodeUsageExtension;}finally{loader._load=originalLoad;}
function host(run:(e:any)=>void):void {
 const settings=new Map<string,unknown>([['dataDirectory',''],['usageLimitTracking',false]]);
 const overrides=['queueInitializationWrite','setupCommands','loadConfiguration','refreshQuotaObservationViews','startWindowFocusRefresh','maybeAnnounceWhatsNew','createCodexProvider'];
 const saved=overrides.map(key=>[key,Extension.prototype[key]]);
 overrides.forEach(key=>Extension.prototype[key]=noop);
 try{
  const e=new Extension({subscriptions:[],globalStorageUri:{fsPath:'/synthetic/diagnostics-test'},globalState:{get:()=>undefined,update:()=>Promise.resolve()},secrets:{get:async()=>undefined}},
   {get:(key:string)=>settings.get(key)}, {salt:'synthetic-salt',repository:{},store:{schemaVersion:2,fingerprintAlgorithm:'hmac-sha256-v1',observations:[]}});
  e.getConfiguration=()=>({dataDirectory:'',codexEnabled:true,usageLimitTracking:false,codexDataDirectory:'/synthetic/diagnostics-codex'});
  e.codexHome=()=>'/synthetic/diagnostics-codex';
  run(e);
 }finally{for(const [key,value]of saved)Extension.prototype[key]=value;}
}
test('actual snapshot adoption preserves display identity while promoting and withdrawing hidden diagnostic proof',()=>host((e)=>{
 const {snapshotFixture}=require('./codexFixtures');const snapshot=snapshotFixture();
 snapshot.files=[snapshot.files[0]];snapshot.currentManifestVerified=true;
 snapshot.coverage.complete=true;snapshot.coverage.identity.complete=true;snapshot.coverage.period.last30Days.complete=true;
 const config=e.getConfiguration();e.getConfiguration=()=>({...config,enableAchievements:false});e.recordCodexQuotaObservations=async()=>undefined;
 e.applyCodexSnapshot(snapshot);const retained=e.codexView,insights=e.codexInsights;assert.deepEqual(retained.diagnosticDays(),[]);
 const fresh=structuredClone(snapshot);fresh.files[0].period.lineageVersion=1;fresh.files[0].period.lineagePrefixEvents=0;
 e.applyCodexSnapshot(fresh);assert.equal(e.codexView,retained);assert.equal(e.codexInsights,insights);
 assert.ok(e.codexView.diagnosticDays().some((day:any)=>day.output>0),'new source proof must reach the retained view');
 const retired=structuredClone(fresh);delete retired.files[0].period.lineageVersion;e.applyCodexSnapshot(retired);
 assert.equal(e.codexView,retained);assert.deepEqual(e.codexView.diagnosticDays(),[],'withdrawn proof must not remain cached');
}));

test('a disabled timeline never keeps its own strong reference to the accepted Codex publication', () => host(e => {
  const { snapshotFixture } = require('./codexFixtures');
  const snapshot = snapshotFixture();
  const config = e.getConfiguration();
  e.getConfiguration = () => ({ ...config, enableAchievements: false });
  e.recordCodexQuotaObservations = async () => undefined;
  e.applyCodexSnapshot(snapshot);
  assert.equal(e.nativeTimeline, undefined);
  assert.ok(!Object.values(e).includes(snapshot));
  assert.equal(e.codexPublication?.deref(), snapshot);
}));

test('Timeline and Release Recap use the same accepted sources and revoke them on failure', () => host(e => {
  const { snapshotFixture } = require('./codexFixtures');
  const snapshot = snapshotFixture();
  e.cache.dataDirectory = '/synthetic/claude';
  e.claudeUsageSource = e.claudeUsageSourceKey('');
  e.projectClaudeReady = true;
  e.codexSnapshotHome = e.codexHome();
  e.codexPublication = new WeakRef(snapshot);
  e.codexProvider = { snapshot: () => assert.fail('an unpublished refresh must not replace accepted data') };
  e.antigravitySnapshot = { index: { salt: 'synthetic' } };
  Object.assign(vscode.window, { showInformationMessage: noop });
  e.toggleNativeTimeline();
  const timeline = e.nativeTimeline;
  const recap = () => e.releaseRecap.source().indexes;
  let changes = 0;
  timeline.refresh = () => changes++;
  e.publishRefreshState = noop;
  assert.equal(timeline.data().antigravity, undefined, 'a restored snapshot must await verification');
  assert.equal(recap().antigravity, undefined);
  e.antigravitySnapshotVerified = true;
  assert.equal(timeline.data().codex.snapshot, snapshot);
  assert.equal(recap().codex, snapshot);
  for (const provider of ['claude', 'codex', 'antigravity']) {
    const before = changes;
    assert.ok(timeline.data()[provider]);
    assert.ok(recap()[provider]);
    e.recordRefreshState(provider, true, 'manual');
    assert.equal(timeline.data()[provider], undefined);
    assert.equal(recap()[provider], undefined);
    assert.equal(changes, before + 1);
    e.recordRefreshState(provider, true, 'manual');
    assert.equal(changes, before + 1, 'unchanged failure must not invalidate again');
    e.recordRefreshState(provider, false, 'manual');
    assert.equal(changes, before + 2);
    assert.ok(timeline.data()[provider]);
    assert.ok(recap()[provider]);
  }
}));

test('unchanged immutable Codex history reuses its binding but coverage and files invalidate it', () => {
  const { snapshotFixture } = require('./codexFixtures');
  const { immutableCodexAchievementFiles } = require('../codexAchievementRevision');
  const { buildCodexUsageView, projectHistorySource, adoptCodexDiagnosticSource } =
    require('../providers/codex/codexUsage');
  const snapshot = snapshotFixture();
  snapshot.files = immutableCodexAchievementFiles(snapshot.files);
  const view = buildCodexUsageView(snapshot);
  const first = projectHistorySource(view);
  const refresh = { ...snapshot, coverage: structuredClone(snapshot.coverage) };
  adoptCodexDiagnosticSource(view, buildCodexUsageView(refresh));
  assert.strictEqual(projectHistorySource(view), first);
  refresh.coverage.complete = !refresh.coverage.complete;
  adoptCodexDiagnosticSource(view, buildCodexUsageView(refresh));
  const second = projectHistorySource(view);
  assert.notStrictEqual(second, first);
  const files = immutableCodexAchievementFiles(structuredClone(snapshot.files));
  adoptCodexDiagnosticSource(view, buildCodexUsageView({ ...refresh, files }));
  assert.notStrictEqual(projectHistorySource(view), second);
  assert.strictEqual(projectHistorySource(view).files, files);
});
