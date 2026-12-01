import { useEffect, useState } from 'react';
import { assessmentAttemptRepository } from '@spartan-g/shared-services';
import type { AssessmentAttemptDocument } from '@spartan-g/shared-types';
import { where } from 'firebase/firestore';
import { useAuth } from '../../hooks/useAuth';

export function AssessmentHistoryPage() {
  const {user}=useAuth();const [rows,setRows]=useState<(AssessmentAttemptDocument&{id:string})[]>([]),[error,setError]=useState(false),[loading,setLoading]=useState(true);
  useEffect(()=>{setRows([]);setError(false);setLoading(true);if(!user)return;
    return assessmentAttemptRepository.subscribeQuery([where('studentId','==',user.uid),where('status','in',['submitted','graded'])],records=>{
      setRows(records.sort((a,b)=>(b.submittedAt?.toMillis()??0)-(a.submittedAt?.toMillis()??0)));setError(false);setLoading(false);
    },()=>{setRows([]);setError(true);setLoading(false);});
  },[user]);
  return <section className="space-y-4"><h1 className="text-2xl font-bold">Assessment History</h1><p>Confirmed check-ins saved to your account.</p>
    {error?<p role="alert">History could not be loaded. Your saved records have not been changed.</p>:loading?<p>Loading history...</p>:rows.length===0?<p>No submitted check-ins yet.</p>:<ul className="space-y-3">{rows.map(row=><li key={row.id} className="rounded-xl border bg-white p-4"><strong>Wellness check-in · Attempt {row.attemptNumber}</strong><p>{row.submittedAt?.toDate().toLocaleString()??'Date unavailable'} · {row.status==='graded'?'Reviewed':'Submitted'} · {row.answers.length} answers saved</p></li>)}</ul>}
  </section>;
}
