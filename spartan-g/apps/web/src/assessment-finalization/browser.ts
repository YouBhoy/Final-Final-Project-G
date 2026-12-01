import { doc, getDocFromServer, type Firestore } from 'firebase/firestore';
import type { Auth } from 'firebase/auth';
import { saveDraftSnapshot, draftRevision } from '@spartan-g/shared-services/src/services/assessment-draft';
// Reuse the existing platform-free coordinator and HTTP contract. Neither imports React Native.
import { createSubmissionCoordinator, SubmissionFailure, type Actor } from '../../../mobile/src/assessment-finalization/core';
import { configuredEndpoint, sendSubmission } from '../../../mobile/src/assessment-finalization/http';

export function browserEndpoint(enabled:unknown,url:unknown,projectId:unknown) {
  const endpoint=configuredEndpoint(enabled,url);if(!endpoint)return null;
  const staging=new URL(endpoint).hostname==='spartang-assessment-staging.netlify.app';
  if(projectId==='spartan-g-assessment-staging')return staging?endpoint:null;
  return projectId==='spartan-g-a2d80'&&!staging?endpoint:null;
}
export function createBrowserSubmission(options:{current():Actor|null;enabled:unknown;url:unknown;auth:Auth;db:Firestore}) {
  const endpoint=browserEndpoint(options.enabled,options.url,options.db.app.options.projectId),revisions=new Map<string,number>();
  const current=()=>{const a=options.current();return a&&options.auth.currentUser?.uid===a.uid?a:null;};
  const coordinator=createSubmissionCoordinator({actor:current,configured:()=>!!endpoint,
    async save(attemptId,answers){const a=current();if(!a?.ready)throw new SubmissionFailure('stale-session');const revision=await saveDraftSnapshot(options.db,attemptId,a.uid,answers,revisions.get(attemptId)??0,()=>current()?.session===a.session&&current()?.ready===true);revisions.set(attemptId,revision);},
    async token(){const a=current(),user=options.auth.currentUser;if(!a?.ready||!user||user.uid!==a.uid)throw new SubmissionFailure('unauthenticated');try{return await user.getIdToken(true);}catch{throw new SubmissionFailure('unauthenticated');}},
    send(token,body){if(!endpoint)throw new SubmissionFailure('backend-unavailable');return sendSubmission(endpoint,token,body);},
    async confirm(receipt,answers){const a=current();if(!a?.ready)throw new SubmissionFailure('stale-session');const snap=await getDocFromServer(doc(options.db,'assessment_attempts',receipt.attemptId)),saved=snap.data();if(!saved||saved.studentId!==a.uid||snap.metadata.fromCache||snap.metadata.hasPendingWrites||!['submitted','graded'].includes(saved.status)||saved.answers.length!==37||answers.some(v=>!saved.answers.some((s:{questionId:string;value:string})=>s.questionId===v.questionId&&s.value===v.value)))throw new SubmissionFailure('unconfirmed');if(receipt.followUp==='recorded'){const alert=await getDocFromServer(doc(options.db,'risk_alerts','assessment_'+receipt.attemptId));if(!alert.exists()||alert.data().studentId!==a.uid||alert.data().assessmentAttemptId!==receipt.attemptId)throw new SubmissionFailure('unconfirmed');}},
  });
  return Object.assign(coordinator,{bindDraft(id:string,revision:unknown){revisions.set(id,draftRevision(revision));}});
}
