'use strict';
const fs=require('node:fs'),path=require('node:path'),{test}=require('node:test'),assert=require('node:assert/strict');
const {root,evaluate}=require('../../../packages/shared-services/tests/message-outbox-fixture.cjs');
function fixture({failOutbox=false,retry=0,participant='facilitator_A'}={}){
 const rows=new Map([['conversations/thread',{participantIds:['facilitator_A','student_A'],unreadCount:{student_A:2},old:'preserved'}]]),stamp={server:true},notifications=[];let allocations=0,callbacks=0;
 const sdk={getFirestoreDb:()=>({}),collection:(_,p)=>({path:p}),doc:(base,...p)=>{const file=p.length?p.join('/'):base.path+'/synthetic_'+ ++allocations;return{path:file,id:file.split('/').at(-1)};},serverTimestamp:()=>stamp,
  async runTransaction(_db,work){let writes;for(let i=0;i<=retry;i++){callbacks++;writes=[];await work({get:async ref=>({exists:()=>rows.has(ref.path),data:()=>rows.get(ref.path)}),set:(ref,data)=>{if(failOutbox&&ref.path.startsWith('notification_outbox/'))throw Error('Synthetic Rules denial');writes.push([ref.path,data]);},update:(ref,data)=>writes.push([ref.path,{...rows.get(ref.path),...data}])});}for(const[p,data]of writes)rows.set(p,data);}};
 const imports={'@spartan-g/shared-types':{COLLECTIONS:{MESSAGES:'messages',CONVERSATIONS:'conversations'},PERMISSIONS:{SEND_MESSAGES:'messages'},hasPermission:()=>true,PermissionError:class extends Error{}},'../firebase/firestore':sdk,
  '../notifications/message-outbox':evaluate(fs.readFileSync(path.join(root,'packages/shared-services/src/notifications/message-outbox.ts'),'utf8'),{}),
  '../repositories/conversation.repository':{conversationRepository:{getById:async()=>rows.get('conversations/thread')}},
  '../repositories/message.repository':{messageRepository:{}},'../repositories/user.repository':{userRepository:{getById:async()=>({displayName:'Synthetic'})}},
  './notification.service':{notificationService:{createInAppNotification:async v=>notifications.push(v)}}};
 const writer=evaluate(fs.readFileSync(path.join(root,'integration/production-notifications/MAIN_WRITER_CANDIDATE.ts'),'utf8'),imports).messagingService;
 return{rows,stamp,notifications,allocations:()=>allocations,callbacks:()=>callbacks,send:()=>writer.sendMessage('thread',participant,'Synthetic private body','facilitator')};
}
test('current Main candidate atomically records message, metadata and content-free outbox without calling a sender',async()=>{const f=fixture(),message=await f.send();assert.ok(f.rows.has('messages/'+message));const event=f.rows.get('notification_outbox/message_'+message);assert.ok(event);assert.ok(!JSON.stringify(event).includes('Synthetic private body'));assert.equal(f.rows.get('conversations/thread').old,'preserved');assert.equal(f.rows.get('conversations/thread').lastMessageId,message);});
test('transaction retries keep one stable message/outbox ID',async()=>{const f=fixture({retry:2});await f.send();assert.equal(f.callbacks(),3);assert.equal(f.allocations(),1);assert.equal([...f.rows.keys()].filter(p=>p.startsWith('notification_outbox/')).length,1);});
test('Rules denial rolls back message, outbox and conversation together',async()=>{const f=fixture({failOutbox:true});await assert.rejects(f.send());assert.equal([...f.rows.keys()].filter(p=>p.startsWith('messages/')||p.startsWith('notification_outbox/')).length,0);assert.equal(f.rows.get('conversations/thread').lastMessageId,undefined);});
test('nonparticipant cannot create message or event',async()=>{const f=fixture({participant:'student_other'});await assert.rejects(f.send());assert.equal(f.rows.size,1);});
test('two different message operations have distinct stable events',async()=>{const f=fixture();await Promise.all([f.send(),f.send()]);assert.equal(f.allocations(),2);assert.equal([...f.rows.keys()].filter(p=>p.startsWith('notification_outbox/')).length,2);});
