'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../..'),{verifyPilotSources}=require(root+'/apps/mobile/staging/notification-pilot/source-guard.cjs');
const sha=b=>crypto.createHash('sha256').update(b).digest('hex');
function fixture(t){
 const dir=fs.mkdtempSync(path.join(os.tmpdir(),'spartan-pilot-guard-test-'));
 t.after(()=>{assert.equal(path.dirname(path.resolve(dir)),path.resolve(os.tmpdir()));assert.ok(path.basename(dir).startsWith('spartan-pilot-guard-test-'));fs.rmSync(dir,{recursive:true,force:true});});
 const paths=['apps/mobile/staging/profile.cjs','apps/mobile/staging/resolver.cjs','apps/mobile/staging/native.gradle','apps/mobile/staging/Run-StagingBuild.ps1',
  ...['candidate.json','runtime.ts','policy.ts','resolve.cjs','Coordinator.tsx','source-guard.cjs'].map(p=>'apps/mobile/staging/notification-pilot/'+p),
  ...Array.from({length:45},(_,i)=>'synthetic/source-'+i+'.ts')];
 for(const file of paths){fs.mkdirSync(path.dirname(path.join(dir,file)),{recursive:true});fs.writeFileSync(path.join(dir,file),'synthetic protected source');}
 const state={passed:true,profile:'staging-v25',apkBuilt:false,project:'spartan-g-assessment-staging',applicationId:'com.spartang.mobile.staging',versionCode:25,appHead:'synthetic-head',files:paths.map(p=>({path:p,sha256:sha(fs.readFileSync(path.join(dir,p)))}))};
 const input=()=>{const bytes=Buffer.from(JSON.stringify(state));return{root:dir,bytes,checksum:sha(bytes)+'  VALIDATED_SOURCE.json\n',head:state.appHead,branch:'app'};};
 return{dir,state,input};
}
test('reviewed staging inventory validates without changing any source',t=>{const f=fixture(t);assert.deepEqual(verifyPilotSources(f.input()),f.state);});
test('changed source is rejected',t=>{const f=fixture(t);fs.appendFileSync(path.join(f.dir,f.state.files[0].path),'tamper');assert.throws(()=>verifyPilotSources(f.input()),/source_changed/);});
test('invalid manifest checksum and manifest metadata fail closed',t=>{const f=fixture(t);assert.throws(()=>verifyPilotSources({...f.input(),checksum:'0'.repeat(64)+'  VALIDATED_SOURCE.json'}),/checksum_invalid/);f.state.project='spartan-g-a2d80';assert.throws(()=>verifyPilotSources(f.input()),/metadata_invalid/);});
test('different head or branch cannot reuse approval',t=>{const f=fixture(t);assert.throws(()=>verifyPilotSources({...f.input(),head:'another'}),/head_changed/);assert.throws(()=>verifyPilotSources({...f.input(),branch:'main'}),/head_changed/);});
test('omitted pilot source is rejected',t=>{const f=fixture(t);f.state.files=f.state.files.filter(p=>!p.path.endsWith('candidate.json'));assert.throws(()=>verifyPilotSources(f.input()),/required_source_missing/);});
test('duplicate and traversal paths fail closed',t=>{const f=fixture(t);f.state.files.push({...f.state.files[0]});assert.throws(()=>verifyPilotSources(f.input()),/source_duplicate/);f.state.files.pop();f.state.files[0].path='../outside.ts';assert.throws(()=>verifyPilotSources(f.input()),/source_invalid/);});
test('production resolver does not load staging opt-in',()=>{assert.equal(require(root+'/apps/mobile/staging/notification-pilot/resolve.cjs').pilot('production'),null);});
test('staging manifest accepts reviewed native label forms and preserves notification metadata',()=>{
 const profile=require(root+'/apps/mobile/staging/profile.cjs'),native=fs.readFileSync(root+'/apps/mobile/android/app/src/main/AndroidManifest.xml','utf8');
 for(const original of [native,native.replace('${spartangApplicationLabel}','@string/app_name')]){
  const staged=profile.stagingManifest(original);
  assert.ok(staged.includes('android:label="Spartan-G v25 STAGING"'));
  assert.ok(staged.includes('android:allowBackup="false"'));
  assert.ok(staged.includes('android:scheme="spartan-g-staging"'));
  assert.ok(staged.includes('android:name="com.spartang.mobile.MainApplication"'));
  assert.ok(staged.includes('android:resource="@drawable/notification_icon"'));
  assert.ok(staged.includes('android:value="spartan.general.v1"'));
  assert.ok(!staged.includes('${spartangApplicationLabel}'));
 }
 assert.throws(()=>profile.stagingManifest(native.replace('${spartangApplicationLabel}','Unexpected label')),/baseline_changed/);
});
