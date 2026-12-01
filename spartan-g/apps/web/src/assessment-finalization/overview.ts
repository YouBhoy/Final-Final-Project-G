import { assessmentService, assessmentRepository, appointmentRepository, messagingService } from '@spartan-g/shared-services';

export async function loadStudentOverview(uid:string) {
  const [completed,drafts,definitions,appointments,conversations]=await Promise.all([
    assessmentService.getAttemptsByStudent(uid),assessmentService.getInProgressAttemptsByStudent(uid),
    assessmentRepository.getPublished(),appointmentRepository.getByStudent(uid),messagingService.getConversations(uid,'student'),
  ]);
  const started=new Set([...completed,...drafts].map(v=>v.assessmentId));
  const notStarted=definitions.filter(v=>!started.has(v.id)).length;
  const upcoming=appointments.filter(v=>(v.status==='accepted'||v.status==='requested')&&(v.scheduledAt?.toMillis?.()??0)>Date.now())
    .sort((a,b)=>a.scheduledAt.toMillis()-b.scheduledAt.toMillis())[0];
  return {assessmentsCompleted:completed.length,inProgress:drafts.length,notStarted,
    // Count attempts, as Android does; the published catalog is a separate count.
    totalAssessments:completed.length+drafts.length,
    assessmentId:drafts[0]?.assessmentId??definitions.find(v=>!started.has(v.id))?.id??definitions[0]?.id??null,
    nextAppointment:upcoming?.scheduledAt.toDate().toLocaleString()??'None scheduled',nextCheckIn:'Not scheduled',
    unreadMessages:conversations.reduce((sum,v)=>sum+(v.unreadCount?.[uid]??0),0)};
}
