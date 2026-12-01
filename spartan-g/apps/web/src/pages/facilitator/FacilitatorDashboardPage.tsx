import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { facilitatorStudentLinkRepository, appointmentRepository, riskAlertService } from '@spartan-g/shared-services';
import { useAuth } from '../../hooks/useAuth';

export function FacilitatorDashboardPage() {
  const {user}=useAuth();const [counts,setCounts]=useState<{students:number;alerts:number;appointments:number}|null>(null),[error,setError]=useState(false);
  useEffect(()=>{let alive=true,generation=0;setCounts(null);setError(false);
    const refresh=async()=>{if(!user||user.role!=='facilitator'||document.visibilityState!=='visible')return;const request=++generation;
      try{const [links,alerts,appointments]=await Promise.all([facilitatorStudentLinkRepository.getAcceptedLinks(user.uid),riskAlertService.getOpenAlerts(user.uid,user.role),appointmentRepository.getUpcomingByFacilitator(user.uid)]);
        if(alive&&request===generation){setCounts({students:new Set(links.map(v=>v.studentId)).size,alerts:alerts.length,appointments:appointments.filter(v=>(v.scheduledAt?.toMillis?.()??0)>Date.now()).length});setError(false);}}
      catch{if(alive&&request===generation){setCounts(null);setError(true);}}};
    void refresh();window.addEventListener('focus',refresh);document.addEventListener('visibilitychange',refresh);
    return()=>{alive=false;generation++;window.removeEventListener('focus',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[user]);
  return <section className="space-y-6"><h1 className="text-2xl font-bold">Facilitator Dashboard</h1><p>Your authorized caseload and saved follow-up activity.</p>
    {error&&<p role="alert">Saved activity could not be loaded. Refocus this page to retry. Unavailable results do not indicate that no follow-up is required.</p>}
    <div className="grid gap-4 sm:grid-cols-3">{[
      {to:'/facilitator/students',title:'Assigned students',value:counts?.students},
      {to:'/facilitator/risk-alerts',title:'Open follow-ups',value:counts?.alerts},
      {to:'/facilitator/appointments',title:'Upcoming appointments',value:counts?.appointments},
    ].map(card=><Link key={card.to} to={card.to} className="rounded-xl border bg-white p-6"><p>{card.title}</p><strong className="text-3xl">{card.value??'—'}</strong></Link>)}</div>
  </section>;
}
