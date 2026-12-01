'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto');
const root=path.resolve(__dirname,'../../..'),{backend,preferences,load:baseLoad}=require(root+'/docs/automatic-notifications-20261105/fixtures.cjs');
const load=(file,overrides={},globals={})=>baseLoad(file,overrides,{Request,Response,AbortController,AbortSignal,...globals});
const isolation=load('functions/notification-staging/isolation.ts'),target=isolation.PILOT_TARGET;
const api=load('functions/notification-staging/hosted-api.ts'),worker=load('functions/notification-staging/hosted-worker.ts');
const context={site:{id:target.siteId},deploy:{context:'production',published:true}};
const env=()=>({NOTIFICATION_PROJECT_ID:isolation.PROJECT,NOTIFICATION_DATABASE:'(default)',NOTIFICATION_SITE_ID:target.siteId,NOTIFICATION_ALLOWED_HOST:target.hostname,NOTIFICATIONS_STAGING_ENABLED:'true',NOTIFICATIONS_MESSAGE_DISCOVERY_ENABLED:'true'});
function fixture(){const f=backend();f.env=env();f.calls=0;f.handler=api.createHostedNotificationApi({approved:true,target,environment:()=>f.env,runtime:()=>{f.calls++;return f.runtime;}});f.request=(operation,body,uid='student_A')=>new Request('https://'+target.hostname+'/api/notifications/'+operation,{method:'POST',headers:{'Content-Type':'application/json',...(uid?{Authorization:'Bearer synthetic.jwt.'+uid+'.123456789'}:{})},body:JSON.stringify(body??{})});f.call=async(op,body,uid)=>{const r=await f.handler(f.request(op,body,uid),context);return{status:r.status,body:await r.json()};};return f;}
test('pilot is pinned to exact new site; legacy target remains separately pinned',()=>{isolation.validateHost(env(),context,target.hostname,target);assert.throws(()=>isolation.validateHost(env(),context,target.hostname));assert.throws(()=>isolation.validateHost(env(),context,target.hostname,{siteId:target.siteId,hostname:'other.netlify.app'}));});
test('pilot refuses production project and unpublished/preview context',()=>{assert.throws(()=>isolation.validateHost({...env(),NOTIFICATION_PROJECT_ID:'spartan-g-a2d80'},context,target.hostname,target));assert.throws(()=>isolation.validateHost(env(),{...context,deploy:{context:'deploy-preview',published:false}},target.hostname,target));});
test('actual registration backend binds, handles canonical event, deduplicates and authorizes tap through exact staging API',async()=>{
 const f=fixture(),capability='synthetic_cleanup_capability_1234567890123456789';
 const begin=await f.call('begin',{token:'synthetic_native_token_1234567890123456789',installationId:'synthetic_installation',revocationKey:capability,preferences});assert.equal(begin.status,200);
 assert.equal((await f.call('complete',{challengeId:begin.body.challengeId,proof:f.proofs.at(-1).proof})).status,200);
 const events=load('functions/notification-preparation/automatic-events.ts');let verified=0;
 const automatic=events.createAutomaticNotificationEvents({runtime:f.runtime,now:()=>f.time,verifyChange:async()=>{verified++;return true;},audience:async()=>assert.fail('No broadcast')});
 const change={id:'synthetic_outbox_message_A',occurredAt:f.time,collection:'messages',documentId:'message_A',before:null,after:{conversationId:'thread_A',senderId:'facilitator_A'}};
 await automatic.changed(change);await automatic.changed(change);assert.equal(verified,2);assert.equal(f.sent.length,1);
 assert.ok(!JSON.stringify(f.sent).includes('SYNTHETIC_PRIVATE_MESSAGE'));
 const resolution=await f.call('resolve',{envelope:f.sent[0].data});assert.equal(resolution.status,200);assert.equal(resolution.body.route.conversationId,'thread_A');
 assert.equal((await f.call('resolve',{envelope:f.sent[0].data},'student_B')).status,403);
 assert.equal((await f.call('revoke',{bindingId:begin.body.bindingId,revocationKey:capability},null)).status,200);
 assert.equal((await f.call('resolve',{envelope:f.sent[0].data})).status,403);
});
test('registration without Firebase authentication never constructs runtime',async()=>{const f=fixture();assert.equal((await f.call('begin',{},null)).status,401);assert.equal(f.calls,0);});
test('unknown send/event route cannot accept client instructions',async()=>{const f=fixture();assert.equal((await f.call('send',{recipient:'student_B',message:'PRIVATE'})).status,404);assert.equal(f.sent.length,0);});
test('disabled deployment remains inert under candidate source approval',async()=>{const f=fixture();f.env.NOTIFICATIONS_STAGING_ENABLED='false';assert.equal((await f.call('begin')).status,503);assert.equal(f.calls,0);});
test('student sender never produces facilitator-to-student delivery',async()=>{const f=fixture();await f.bind();f.rows.set('messages/message_A',{senderId:'student_A',conversationId:'thread_A'});assert.equal((await f.runtime.messageCreated('message_A')).length,0);assert.equal(f.sent.length,0);});
test('unrelated recipient cannot receive notification',async()=>{const f=fixture();await f.bind('B','student_B');const ids=await f.runtime.messageCreated('message_A');for(const id of ids)await f.runtime.deliver(id);assert.equal(f.sent.length,0);});
test('ambiguous delivery consumes durable claim and is not retried',async()=>{const f=fixture();await f.bind();f.ambiguous=true;const [id]=await f.runtime.messageCreated('message_A');await f.runtime.deliver(id);await f.runtime.deliver(id);assert.equal(f.sent.length,1);});
test('scheduled worker flags prevent credential/runtime access',async()=>{for(const field of ['NOTIFICATIONS_STAGING_ENABLED','NOTIFICATIONS_MESSAGE_DISCOVERY_ENABLED']){const e=env();e[field]='false';const h=worker.createHostedOutboxWorker({approved:true,target,mode:'capture',environment:()=>e,prepare:()=>assert.fail('No SDK access')});assert.equal((await h(new Request('https://'+target.hostname),context)).status,503);}});
test('new entries compose exact target, preserve old source-disabled entries, and keep scheduling separate',()=>{for(const n of ['outbox-capture','outbox-deliver'])assert.match(fs.readFileSync(root+'/functions/notification-staging/pilot/entries/'+n+'.ts','utf8'),/schedule: '\* \* \* \* \*'/);assert.equal(load('functions/notification-staging/hosted-release.ts').HOSTED_API_APPROVED,false);assert.equal(load('functions/notification-staging/hosted-release.ts').HOSTED_WORKERS_APPROVED,false);});
test('mobile pilot uses only reviewed staging origin and rejects production/unrelated origins',()=>{const p=load('apps/mobile/staging/notification-pilot/policy.ts');const candidate=JSON.parse(fs.readFileSync(root+'/apps/mobile/staging/notification-pilot/candidate.json'));assert.equal(p.validatePilot(candidate,'staging-v25').origin,'https://'+target.hostname);for(const origin of ['https://another.netlify.app','https://spartang-notifications-staging.netlify.app','https://spartang-assessment-staging.netlify.app'])assert.throws(()=>p.validatePilot({...candidate,origin},'staging-v25'));assert.throws(()=>p.validatePilot(candidate,'production'));});
test('production resolver never opts in; staging resolves real native notification integration',()=>{const resolver=require(root+'/apps/mobile/staging/resolver.cjs');const entry={type:'sourceFile',filePath:root+'/apps/mobile/src/notifications/runtime.ts'};assert.equal(resolver.stagingResolution(entry,{dev:false},'android','production'),entry);const staged=resolver.stagingResolution(entry,{dev:false},'android','staging-v25');assert.ok(staged.filePath.endsWith(path.join('notification-pilot','runtime.ts')));const module={type:'sourceFile',filePath:root+'/node_modules/expo-notifications/build/index.js'};assert.equal(resolver.stagingResolution(module,{dev:false},'android','staging-v25'),module);assert.equal(JSON.parse(fs.readFileSync(root+'/apps/mobile/staging/notification-pilot/approved.json')).enabled,false);});
test('original 30-minute, recipient and send budgets fail closed',async()=>{const f=backend(),policy=load('functions/notification-staging/control.ts').createStagingControl(f.store,()=>f.time),control=load('functions/notification-staging/control.ts');assert.equal(await policy.allow('student_A'),false);f.rows.set(control.CONTROL,{project:isolation.PROJECT,enabled:true,startedAt:f.time-1,expiresAt:f.time+1800000,recipientHashes:[control.recipientHash('student_A')],visibleRemaining:1,proofRemaining:2});assert.equal(await policy.allow('student_A'),false);f.rows.get(control.CONTROL).expiresAt=f.time+1799999;assert.equal(await policy.allow('student_A'),true);assert.equal(await policy.allow('student_B'),false);f.time+=1800000;assert.equal(await policy.allow('student_A'),false);});
test('pilot outbox reads are restricted to one synthetic conversation before document processing',async()=>{
 const filters=[];const db={databaseId:'(default)',collection(name){assert.equal(name,'notification_outbox');return query;}};
 const query={where(...args){filters.push(args);return this;},orderBy(){return this;},select(){return this;},limit(){return this;},async get(){return{docs:[],readTime:{seconds:123,nanoseconds:0}};}};
 class Stamp{constructor(seconds,nanoseconds){this.seconds=seconds;this.nanoseconds=nanoseconds;}}
 const outbox=load('functions/notification-staging/outbox-intake.ts',{'firebase-admin/firestore':{getFirestore:()=>db,Timestamp:Stamp,FieldPath:{documentId:()=> '__name__'}}});
 const reader=outbox.createOutboxReader(db,{options:{projectId:isolation.PROJECT}},'synthetic_conversation');
 await reader.page(null,{seconds:124,nanoseconds:0},20);assert.deepEqual(filters[0],['conversationId','==','synthetic_conversation']);
 assert.throws(()=>outbox.createOutboxReader(db,{options:{projectId:isolation.PROJECT}},'../another'));
});
test('unknown message ID flows through retained outbox, durable queue and authorized sender once',async()=>{
 const f=backend();await f.bind();const messageId='unseen_synthetic_message_123';f.rows.set('messages/'+messageId,{senderId:'facilitator_A',conversationId:'thread_A',body:'SYNTHETIC_PRIVATE_MESSAGE'});
 const contracts=load('packages/shared-services/src/notifications/message-outbox.ts');
 const outbox=load('functions/notification-staging/outbox-intake.ts',{'firebase-admin/firestore':{}});
 const durable=load('functions/notification-firebase-staging/durable-work.ts');
 const automatic=load('functions/notification-preparation/automatic-events.ts').createAutomaticNotificationEvents({runtime:f.runtime,now:()=>f.time,verifyChange:async()=>true,audience:async()=>assert.fail('No broadcast')});
 const queue=durable.createDurableWork({enabled:true,store:f.store,now:()=>f.time,process:async work=>{await automatic.changed(work.change);return{next:null};}});
 const stamp={seconds:Math.floor(f.time/1000),nanoseconds:0},id=contracts.messageOutboxId(messageId);
 const row={id,createdAt:stamp,schemaVersion:1,kind:'message.created',messageId,conversationId:'thread_A',senderId:'facilitator_A'};
 const capture=outbox.createOutboxIntake({enabled:true,project:isolation.PROJECT,ownerUid:'student_A',store:f.store,now:()=>f.time,allow:async()=>true,serverTime:async()=>({seconds:stamp.seconds+1,nanoseconds:0}),page:async after=>after?[]:[row],capture:change=>queue.change(change)});
 assert.equal(await capture(),'captured');assert.equal(await capture(),'captured');
 const pending=[...f.rows].filter(([p,r])=>r.kind==='firebase-work-v1');assert.equal(pending.length,1);
 const key=pending[0][0].replace('notification_rate_limits/firebase_work_','');assert.equal(await queue.run(key),'complete');assert.equal(await queue.run(key),'not-acquired');assert.equal(f.sent.length,1);assert.ok(!JSON.stringify(f.sent).includes('SYNTHETIC_PRIVATE_MESSAGE'));
});
