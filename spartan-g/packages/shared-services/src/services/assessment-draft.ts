import { doc, runTransaction, serverTimestamp, Timestamp, type Firestore } from 'firebase/firestore';

export class DraftConflict extends Error {
  readonly code = 'draft-conflict';
  constructor() { super('This draft changed in another session. Your answers remain here. Reopen the saved draft before continuing.'); }
}
type Answer = {questionId:string;value:string};
export function sameDraft(saved: unknown, answers: readonly Answer[]): boolean {
  if (!Array.isArray(saved) || saved.length !== answers.length) return false;
  const values = new Map(saved.map(a => [a.questionId, a.value]));
  return values.size === answers.length && answers.every(a => values.get(a.questionId) === a.value);
}
/** Whole snapshots require the exact answer set that the editor last saved or loaded. */
export async function saveDraftSnapshot(db: Firestore, attemptId: string, uid: string,
  answers: readonly Answer[], expectedAnswers: readonly Answer[], current:()=>boolean): Promise<Answer[]> {
  return runTransaction(db, async tx => {
    const ref=doc(db,'assessment_attempts',attemptId), snap=await tx.get(ref), saved=snap.data();
    if (!current()) throw new DraftConflict();
    if (!saved || saved.studentId !== uid) throw Object.assign(new Error('Assessment access denied.'),{code:'permission-denied'});
    if (['submitted','graded'].includes(saved.status)) {
      if (!sameDraft(saved.answers,answers)) throw new DraftConflict();
      return [...answers];
    }
    if (saved.status !== 'in_progress' || !sameDraft(saved.answers,expectedAnswers)) throw new DraftConflict();
    const old=Array.isArray(saved.answers)?saved.answers:[];
    const nextAnswers=answers.map(a=>({questionId:a.questionId,value:a.value,
      answeredAt:old.find(v=>v.questionId===a.questionId&&v.value===a.value)?.answeredAt??Timestamp.now()}));
    tx.update(ref,{answers:nextAnswers,updatedAt:serverTimestamp()});
    return nextAnswers;
  },{maxAttempts:5});
}
