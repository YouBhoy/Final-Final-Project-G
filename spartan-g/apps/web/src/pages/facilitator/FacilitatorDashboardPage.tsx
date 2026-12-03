import { useEffect, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CAMPUS_LABELS } from '@spartan-g/shared-types';
import { appointmentService } from '@spartan-g/shared-services';
import { useAuth } from '../../hooks/useAuth';
import { useFacilitatorDashboard } from '../../hooks/useFacilitatorDashboard';
import { StatCard } from '../../components/ui/StatCard';
import { notificationRoute, type UiNotification } from '../../lib/notificationRouting';
import { manilaDay } from '../../lib/dashboardMetrics';
import type { DashboardSection } from '../../hooks/useDashboardSections';

function asDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const timestamp = value as { toDate?: () => Date; seconds?: number };
  const date = typeof timestamp.toDate === 'function'
    ? timestamp.toDate()
    : typeof timestamp.seconds === 'number' ? new Date(timestamp.seconds * 1000) : new Date(value as string | number);
  return Number.isNaN(date.getTime()) ? null : date;
}

function relativeTime(value: unknown): string {
  const date = asDate(value);
  if (!date) return '';
  const minutes = Math.max(0, Math.floor((Date.now() - date.getTime()) / 60_000));
  if (minutes < 60) return minutes < 2 ? 'Just now' : `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days}d ago`;
  return date.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'Asia/Manila' });
}

function eventLabel(type: string): string {
  switch (type) {
    case 'appointment': return 'Appointment update';
    case 'reschedule': return 'Reschedule request';
    case 'risk': return 'Alert update';
    case 'work_hours': return 'Work hours update';
    case 'assessment':
    case 'assignment':
    case 'grade': return 'Assessment update';
    default: return 'Workspace update';
  }
}

function PrivateValue({ value, hidden, className = '' }: { value: string; hidden: boolean; className?: string }) {
  if (!hidden) return <span className={className}>{value}</span>;
  return <><span aria-hidden="true" className={`ff-private-value ${className}`}>{value}</span><span className="sr-only">Hidden while privacy mode is on</span></>;
}

function EyeIcon({ hidden }: { hidden: boolean }) {
  return <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" className="h-4 w-4"><path strokeLinecap="round" strokeLinejoin="round" d="M2.5 12s3.3-6 9.5-6 9.5 6 9.5 6-3.3 6-9.5 6-9.5-6-9.5-6Z"/><circle cx="12" cy="12" r="2.5"/>{hidden && <path strokeLinecap="round" d="m4 4 16 16"/>}</svg>;
}

function FacilitatorReadState({ section, label, retry, kind, children }: {
  section: DashboardSection<unknown>;
  label: string;
  retry: () => void;
  kind: 'rows' | 'panel' | 'metrics';
  children: ReactNode;
}) {
  if (section.loading) return <div className={`ff-skeleton ff-skeleton--${kind}`} role="status" aria-label={`Loading ${label}`} aria-busy="true"><span/><span/><span/></div>;
  if (section.error || section.data === null) return <div className="ff-read-error" role="alert"><p>We couldn't load {label}.</p><button type="button" className="ff-secondary" onClick={retry}>Try again</button></div>;
  return <>{children}</>;
}

export function FacilitatorDashboardPage() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, sections, loading, error, reload } = useFacilitatorDashboard();
  const [privacyMode, setPrivacyMode] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date | null>(null);

  useEffect(() => { document.title = 'Facilitator Dashboard | SPARTAN-G'; }, []);
  useEffect(() => {
    if (!user?.uid) return;
  }, [user?.uid]);

  useEffect(() => {
    if (!loading && !error) setLastUpdated(new Date());
  }, [loading, error]);

  useEffect(() => {
    if (!user?.uid) { setPrivacyMode(false); return; }
    setPrivacyMode(sessionStorage.getItem(`facilitator-dashboard-privacy:${user.uid}`) === 'on');
  }, [user?.uid]);

  const refreshAll = () => {
    reload();
  };
  const togglePrivacy = () => {
    const next = !privacyMode;
    setPrivacyMode(next);
    if (user?.uid) sessionStorage.setItem(`facilitator-dashboard-privacy:${user.uid}`, next ? 'on' : 'off');
  };

  const risk = data?.riskSummary;
  const alertCount = (risk?.high ?? 0) + (risk?.medium ?? 0) + (risk?.low ?? 0);
  const requestCount = data?.todayAppointments?.requests ?? 0;
  const unreadCount = data?.unreadTotal ?? 0;
  const todayCount = data?.todayAppointments?.total ?? 0;
  const priorityTotal = alertCount + requestCount + unreadCount + todayCount;
  const priorityDataReady = risk !== null && risk !== undefined && data?.todayAppointments !== null && data?.todayAppointments !== undefined && data?.unreadTotal !== null && data?.unreadTotal !== undefined;
  const today = new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' });
  const todayAppointments = (data?.upcomingAppointments ?? []).filter(appointment => manilaDay(appointment.scheduledAt) === manilaDay(new Date()));
  const nextAppointment = data?.upcomingAppointments?.[0];
  const allNotifications = data?.notifications?.recent ?? [];
  const recentUpdates = allNotifications.filter(notification => notification.type !== 'message');
  const unreadUpdateCount = recentUpdates.filter(notification => !notification.isRead).length;
  const campus = user?.campus ? CAMPUS_LABELS[user.campus] : undefined;
  const campusLabel = campus || 'Your assigned campus';

  function openNotification(item: UiNotification) {
    if (!item.isRead) void appointmentService.markNotificationRead(item.id).catch(() => undefined);
    const route = notificationRoute(user?.role, item);
    if (route) navigate(route);
  }

  const priorityItems = [
    { label: 'Open alerts', value: alertCount, caption: 'Need review' },
    { label: "Today's appointments", value: todayCount, caption: 'On your schedule' },
    { label: 'Pending requests', value: requestCount, caption: 'Awaiting your response' },
    { label: 'Unread messages', value: unreadCount, caption: 'Need your attention' },
  ];
  const severityCounts = [
    { label: 'Critical / high', value: risk?.high ?? 0, tone: 'high', icon: '!' },
    { label: 'Medium', value: risk?.medium ?? 0, tone: 'medium', icon: 'i' },
    { label: 'Low', value: risk?.low ?? 0, tone: 'low', icon: '•' },
  ].filter(item => item.value > 0);

  return <div className={`facilitator-focus${privacyMode ? ' privacy-mode' : ''}`}>
    <section className="ff-today-strip" aria-label="Today">
      <div className="ff-today-date"><span className="ff-meta-label">Today</span><h1>{today}</h1></div>
      <div className="ff-campus-block"><span className="ff-meta-label">Campus</span><strong>{campusLabel}</strong></div>
      <div className="ff-today-actions">
        <div className="ff-update-meta" aria-live="polite">{lastUpdated && !loading && !error ? <time dateTime={lastUpdated.toISOString()} title={lastUpdated.toLocaleString()}>Last updated {relativeTime(lastUpdated)}</time> : null}</div>
        <button className="ff-secondary" type="button" disabled={loading} onClick={refreshAll}>
          {loading ? <><span className="ff-spinner" aria-hidden="true"/>Refreshing…</> : 'Refresh overview'}
        </button>
        <button className="ff-privacy-toggle" type="button" role="switch" aria-checked={privacyMode} aria-label="Hide student names and details" onClick={togglePrivacy}>
          <EyeIcon hidden={privacyMode}/><span>{privacyMode ? 'Names hidden' : 'Names visible'}</span>
        </button>
      </div>
    </section>
    {error && <div role="alert" className="ff-error"><span>We couldn't refresh your workspace.</span><button type="button" onClick={refreshAll}>Try again</button></div>}

    <section className="ff-priority-strip" aria-label="Priority overview">
      {!priorityDataReady ? <div className="ff-skeleton ff-skeleton--metrics" role="status" aria-label="Loading priorities" aria-busy="true"><span/><span/><span/></div>
        : priorityTotal === 0 ? <div className="ff-all-clear"><strong>All clear</strong><span>There are no alerts, appointments, requests, or unread messages to review.</span></div>
          : priorityItems.filter(item => item.value > 0).map(item => <StatCard key={item.label} className="ff-priority-item" label={item.label} labelStyle="eyebrow" value={item.value} caption={item.caption}/>) }
    </section>

    <div className="ff-layout">
      <div className="ff-main">
        <section className="ff-panel" aria-labelledby="ff-triage-heading">
          <div className="ff-heading ff-triage-heading"><div><h2 id="ff-triage-heading">Triage queue</h2><span className="ff-kicker">Highest priority first</span></div><Link className="ff-secondary" to="/facilitator/risk-alerts">Review alerts</Link></div>
          <p className="ff-triage-note">Screening indicators for review, not diagnoses.</p>
          <FacilitatorReadState section={sections.risk} label="open alerts" retry={refreshAll} kind="rows">
            {alertCount === 0 ? <p className="ff-empty">No open alerts.</p> : <>
              <div className="ff-severity-summary" aria-label="Open alerts by severity">{severityCounts.map(item => <span key={item.tone} className={`ff-severity-count ff-severity-count--${item.tone}`}><span aria-hidden="true">{item.icon}</span>{item.label}: {item.value}</span>)}</div>
              <p className="ff-empty">Open alert details are available in Risk Alerts.</p>
            </>}
          </FacilitatorReadState>
          <FacilitatorReadState section={sections.appointments} label="appointment requests" retry={refreshAll} kind="rows"><div className="ff-request-summary"><div><h3>Appointment requests</h3><p>{requestCount ? `${requestCount} waiting for your response.` : 'No pending requests.'}</p></div><Link className="ff-secondary" to="/facilitator/appointments">Review requests →</Link></div></FacilitatorReadState>
        </section>

        <section className="ff-panel" aria-labelledby="ff-schedule-heading">
          <div className="ff-heading"><div><h2 id="ff-schedule-heading">Today's schedule</h2><p>{todayCount} appointments · {data?.todayAppointments?.completed ?? 0} completed</p></div><Link className="ff-link" to="/facilitator/appointments">Full schedule →</Link></div>
          <FacilitatorReadState section={sections.appointments} label="today's schedule" retry={refreshAll} kind="rows">{todayAppointments.length === 0 ? <div className="ff-schedule-empty"><p>{nextAppointment ? `Nothing scheduled today. Next appointment: ${nextAppointment.scheduledAt.toLocaleDateString('en-PH', { month: 'short', day: 'numeric', timeZone: 'Asia/Manila' })}, ${nextAppointment.scheduledAt.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })}.` : 'Nothing scheduled today.'}</p></div> : <ol className="ff-schedule">{todayAppointments.map((appointment, index) => <li key={appointment.id}>
            <time className="ff-schedule-time" dateTime={appointment.scheduledAt.toISOString()}>{appointment.scheduledAt.toLocaleTimeString('en-PH', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Manila' })}</time>
            <div className="ff-schedule-person"><span className="ff-kicker">{index === 0 ? 'Next appointment' : 'Appointment'}</span><h3 className="ff-person-name"><PrivateValue value={appointment.studentName} hidden={privacyMode}/></h3></div>
            <span className="ff-status"><span aria-hidden="true">●</span> Accepted</span><Link className="ff-secondary ff-row-action" to="/facilitator/appointments">Open</Link>
          </li>)}</ol>}</FacilitatorReadState>
        </section>

        <section className="ff-panel" aria-labelledby="ff-caseload-heading"><div className="ff-heading"><h2 id="ff-caseload-heading">Caseload</h2><Link className="ff-link" to="/facilitator/students">View all →</Link></div>
          <p className="ff-empty">Open the Students page to review your assigned caseload.</p>
        </section>
      </div>

      <aside className="ff-side">
        <section className="ff-panel" aria-labelledby="ff-messages-heading"><div className="ff-heading"><h2 id="ff-messages-heading">Messages</h2>{unreadCount > 0 && <span className="ff-badge">{unreadCount} unread</span>}</div>
          <FacilitatorReadState section={sections.messages} label="messages" retry={refreshAll} kind="rows">{!data?.recentConversations?.length ? <p className="ff-empty">No recent conversations.</p> : <ul className="ff-messages">{data.recentConversations.slice(0, 4).map(conversation => <li key={conversation.id}><Link aria-label={privacyMode ? `${conversation.unreadCount > 0 ? 'Unread message' : 'Conversation'}, ${conversation.unreadCount} unread` : `${conversation.unreadCount > 0 ? 'Unread message from ' : 'Conversation with '}${conversation.participantName}`} className={`ff-row${conversation.unreadCount ? ' ff-is-unread' : ''}`} to={`/facilitator/messages?conversation=${encodeURIComponent(conversation.id)}`}>
              <div className="ff-row-copy"><h3 className="ff-person-name"><PrivateValue value={conversation.participantName} hidden={privacyMode}/></h3><p><PrivateValue value={conversation.lastMessage || 'Open conversation'} hidden={privacyMode}/></p></div>
              <span className="ff-row-meta">{conversation.unreadCount > 0 && <><span className="ff-unread-dot" aria-label="Unread"/><span className="ff-sr-only">{conversation.unreadCount} unread. </span></>}{conversation.updatedAt && <time dateTime={conversation.updatedAt.toISOString()} title={conversation.updatedAt.toLocaleString()}>{relativeTime(conversation.updatedAt)}</time>}<span className="ff-row-open">Open →</span></span>
            </Link></li>)}</ul>}</FacilitatorReadState>
          <Link className="ff-link ff-all-conversations" to="/facilitator/messages">All conversations →</Link>
        </section>

        <section className="ff-panel" aria-labelledby="ff-updates-heading"><div className="ff-heading"><h2 id="ff-updates-heading">Recent updates</h2>{unreadUpdateCount > 0 && <span className="ff-badge">{unreadUpdateCount} unread</span>}</div>
          <FacilitatorReadState section={sections.notifications} label="recent updates" retry={refreshAll} kind="rows">{recentUpdates.length === 0 ? <p className="ff-empty">You're all caught up.</p> : <ul className="ff-updates">{recentUpdates.map(notification => {
            const date = asDate(notification.createdAt);
            return <li key={notification.id}><button type="button" className={`ff-row ff-update-row${!notification.isRead ? ' ff-is-unread' : ''}`} disabled={notification.isRead && !notificationRoute(user?.role, notification)} onClick={() => openNotification(notification)}>
              {!notification.isRead && <span className="ff-unread-dot" aria-label="Unread"/>}<span className="ff-row-copy"><span className="ff-person-name">{eventLabel(notification.type)}</span><span className="ff-update-subtitle">{notification.type === 'appointment' ? 'Appointment request or status change' : notification.type === 'risk' ? 'An alert needs review' : notification.type === 'reschedule' ? 'A schedule change needs review' : 'Workspace information updated'}</span></span>
              <span className="ff-row-meta">{date && <time dateTime={date.toISOString()} title={date.toLocaleString()}>{relativeTime(date)}</time>}<span className="ff-row-open">{notificationRoute(user?.role, notification) ? 'View →' : 'Read'}</span></span>
            </button></li>;
          })}</ul>}</FacilitatorReadState>
        </section>
      </aside>
    </div>
  </div>;
}
