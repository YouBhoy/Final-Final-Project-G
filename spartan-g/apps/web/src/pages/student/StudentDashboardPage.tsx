import { StudentProfileBanner } from "../../components/StudentProfileBanner";
import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useAuth } from "../../hooks/useAuth";
import { appointmentService } from "@spartan-g/shared-services";
import { useStudentDashboard } from "../../hooks/useStudentDashboard";
import { StatCard } from "../../components/ui/StatCard";
import { AnalyticsBars, AnalyticsDonut } from "../../components/analytics/AnalyticsCharts";
import { EmptyState as SharedEmptyState } from "../../components/ui/EmptyState";
import type { DashboardSection } from "../../hooks/useDashboardSections";
import { notificationRoute, UiNotification } from "../../lib/notificationRouting";
import type { AppointmentDocument } from "@spartan-g/shared-types";

/**
 * Student Dashboard
 *
 * Live data only (appointments, assessments, messages, notifications) from
 * useStudentDashboard. No mock data or hardcoded document IDs.
 *
 * Design rules used here:
 *  - Red has jobs: the welcome banner is the single large red area; red is
 *    otherwise used for primary buttons, active states and small accents.
 *  - Everything else is white/neutral so the information stands out.
 *  - Type scale: page title 24-30, card titles 18, body 15, small 13.
 *  - Radius: 16 for the banner, 12 for cards, 8-10 for inner controls.
 *  - Spacing: 32 between sections, 24 between/inside cards, 16 within components.
 *
 * Layout:
 *   Banner -> 4 stat cards -> [Assessment progress | Quick actions]
 *          -> [Upcoming appointments | Recent activity] -> footer
 */

type AppointmentStatus = AppointmentDocument["status"];

const APPOINTMENT_LABELS: Record<AppointmentStatus, string> = {
  requested: "Requested",
  accepted: "Accepted",
  completed: "Completed",
  cancelled: "Cancelled",
  rejected: "Rejected",
  no_show: "No Show",
  reschedule_requested: "Reschedule Requested",
};

const STATUS_TONE: Record<AppointmentStatus, string> = {
  requested: "bg-[var(--color-accent-pastel)] text-[var(--color-text)]",
  reschedule_requested: "bg-[var(--color-accent-pastel)] text-[var(--color-text)]",
  accepted: "bg-[var(--color-primary-pastel)] text-[var(--color-primary)]",
  completed: "bg-[var(--color-primary-pastel)] text-[var(--color-primary)]",
  cancelled: "bg-[var(--color-error-bg)] text-[var(--color-error)]",
  rejected: "bg-[var(--color-error-bg)] text-[var(--color-error)]",
  no_show: "bg-[var(--color-error-bg)] text-[var(--color-error)]",
};

/* Shared class strings ---------------------------------------------------- */

const FOCUS =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--color-primary)]";
const FOCUS_INSET =
  "focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-[var(--color-primary)]";

/** White card: 12px radius, 24px padding, thin border so it reads on the grey page. */
const CARD =
  "surface-card rounded-[var(--radius-lg)] border border-[var(--color-border)] bg-[var(--color-surface)] p-6 shadow-card";

/** Typography levels. */
const T_CARD_TITLE =
  "font-[family-name:var(--font-heading)] text-lg font-semibold leading-snug text-[var(--color-text)]";
const T_BODY = "text-[15px] leading-6 text-[var(--color-text)]";
const T_SMALL = "text-[13px] leading-5 text-[var(--color-text-secondary)]";

/** Buttons: hover = slightly darker, press = slightly smaller (skipped for reduced motion). */
const BTN_PRIMARY = `inline-flex shrink-0 items-center justify-center gap-2 rounded-[var(--radius-md)] bg-[var(--color-primary)] px-5 py-2.5 text-sm font-semibold text-white shadow-button transition-[background-color,transform] duration-150 hover:bg-[var(--color-primary-dark)] motion-safe:active:scale-[0.98] ${FOCUS}`;
const LINK_BTN = `rounded-sm text-[13px] font-medium text-[var(--color-primary)] hover:underline ${FOCUS}`;

/* ─── Helpers ──────────────────────────────────────────────────────────── */

function toDate(value: unknown): Date | null {
  if (!value) return null;
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value;
  const v = value as { toDate?: () => Date; seconds?: number };
  if (typeof v.toDate === "function") return v.toDate();
  if (typeof v.seconds === "number") return new Date(v.seconds * 1000);
  const d = new Date(value as string | number);
  return Number.isNaN(d.getTime()) ? null : d;
}

function isValidDate(value: Date | null | undefined): value is Date {
  return !!value && !Number.isNaN(value.getTime());
}

function formatDateTime(value: Date | null | undefined): string {
  if (!isValidDate(value)) return "—";
  return value.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function formatShortDate(value: Date | null | undefined): string {
  if (!isValidDate(value)) return "—";
  return value.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}

function formatTime(value: Date | null | undefined): string {
  if (!isValidDate(value)) return "—";
  return value.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" });
}

/** Relative activity time, with the full date preserved in the time title. */
function formatWhen(value: Date | null): string {
  if (!value) return "";
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - value.getTime()) / 60_000));
  if (elapsedMinutes < 60) return elapsedMinutes < 2 ? "Just now" : `${elapsedMinutes} minutes ago`;
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return elapsedHours === 1 ? "1 hour ago" : `${elapsedHours} hours ago`;
  const days = Math.floor(elapsedHours / 24);
  if (days < 7) return days === 1 ? "1 day ago" : `${days} days ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return weeks === 1 ? "1 week ago" : `${weeks} weeks ago`;
  return `${Math.floor(days / 30)} months ago`;
}

function monthLabel(value: string): string {
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  return match ? new Date(Number(match[1]), Number(match[2]) - 1, 1).toLocaleDateString(undefined, { month: "long", year: "numeric" }) : value;
}

/* ─── Icons (heroicons outline paths) ─────────────────────────────────── */

const ICON = {
  search: "M21 21l-5.197-5.197m0 0A7.5 7.5 0 105.196 5.196a7.5 7.5 0 0010.607 10.607z",
  clock: "M12 6v6h4.5m4.5 0a9 9 0 11-18 0 9 9 0 0118 0z",
  calendar:
    "M6.75 3v2.25M17.25 3v2.25M3 18.75V7.5a2.25 2.25 0 012.25-2.25h13.5A2.25 2.25 0 0121 7.5v11.25m-18 0A2.25 2.25 0 005.25 21h13.5A2.25 2.25 0 0021 18.75m-18 0v-7.5A2.25 2.25 0 015.25 9h13.5A2.25 2.25 0 0121 11.25v7.5",
  clipboard:
    "M9 12h3.75M9 15h3.75M9 18h3.75m3 .75H18a2.25 2.25 0 002.25-2.25V6.108c0-1.135-.845-2.098-1.976-2.192a48.424 48.424 0 00-1.123-.08m-5.801 0c-.065.21-.1.433-.1.664 0 .414.336.75.75.75h4.5a.75.75 0 00.75-.75 2.25 2.25 0 00-.1-.664m-5.8 0A2.251 2.251 0 0113.5 2.25H15c1.012 0 1.867.668 2.15 1.586m-5.8 0c-.376.023-.75.05-1.124.08C9.095 4.01 8.25 4.973 8.25 6.108V8.25m0 0H4.875c-.621 0-1.125.504-1.125 1.125v11.25c0 .621.504 1.125 1.125 1.125h9.75c.621 0 1.125-.504 1.125-1.125V9.375c0-.621-.504-1.125-1.125-1.125H8.25zM6.75 12h.008v.008H6.75V12zm0 3h.008v.008H6.75V15zm0 3h.008v.008H6.75V18z",
  chat: "M7.5 8.25h9m-9 3H12m-9.75 1.51c0 1.6 1.123 2.994 2.707 3.227 1.129.166 2.27.293 3.423.379.35.026.67.21.865.501L12 21l2.755-4.133a1.14 1.14 0 01.865-.501 48.172 48.172 0 003.423-.379c1.584-.233 2.707-1.626 2.707-3.228V6.741c0-1.602-1.123-2.995-2.707-3.228A48.394 48.394 0 0012 3c-2.392 0-4.744.175-7.043.513C3.373 3.746 2.25 5.14 2.25 6.741v6.018z",
  message:
    "M8.625 12a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H8.25m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0H12m4.125 0a.375.375 0 11-.75 0 .375.375 0 01.75 0zm0 0h-.375M21 12c0 4.556-4.03 8.25-9 8.25a9.753 9.753 0 01-3.555-.732A5.122 5.122 0 015.634 18 5.125 5.125 0 015.25 12c0-4.556 4.03-8.25 9-8.25s9 3.694 9 8.25z",
  bell: "M14.857 17.082a23.848 23.848 0 005.454-1.31A8.967 8.967 0 0118 9.75V9A6 6 0 006 9v.75a8.967 8.967 0 01-2.312 6.022c1.733.64 3.56 1.085 5.455 1.31m5.714 0a24.255 24.255 0 01-5.714 0m5.714 0a3 3 0 11-5.714 0",
  chevronRight: "M8.25 4.5l7.5 7.5-7.5 7.5",
} as const;

function Icon({ path, className = "h-4 w-4" }: { path: string; className?: string }) {
  return (
    <svg
      className={className}
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth={1.5}
      stroke="currentColor"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" d={path} />
    </svg>
  );
}

/* ─── Small building blocks ───────────────────────────────────────────── */

/** Subtle geometric pattern for the welcome banner. */
function HeroPattern() {
  return (
    <svg
      className="absolute inset-0 h-full w-full opacity-[0.04]"
      viewBox="0 0 200 200"
      preserveAspectRatio="xMidYMid slice"
      aria-hidden="true"
    >
      <defs>
        <linearGradient id="sd-hero-mesh" x1="0%" y1="0%" x2="100%" y2="100%">
          <stop offset="0%" stopColor="white" stopOpacity="0.12" />
          <stop offset="50%" stopColor="white" stopOpacity="0" />
          <stop offset="100%" stopColor="white" stopOpacity="0.08" />
        </linearGradient>
        <pattern id="sd-hero-weave" x="0" y="0" width="32" height="32" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="32" height="32" fill="none" />
          <line x1="0" y1="0" x2="0" y2="32" stroke="white" strokeWidth="0.5" opacity="0.08" />
          <line x1="0" y1="0" x2="32" y2="0" stroke="white" strokeWidth="0.5" opacity="0.08" />
          <circle cx="16" cy="16" r="1" fill="white" opacity="0.12" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill="url(#sd-hero-mesh)" />
      <rect width="100%" height="100%" fill="url(#sd-hero-weave)" />
    </svg>
  );
}

function StatusBadge({ status }: { status: AppointmentStatus }) {
  return (
    <span
      className={`inline-flex shrink-0 rounded-full px-2.5 py-0.5 text-[12px] font-semibold ${STATUS_TONE[status]}`}
    >
      {APPOINTMENT_LABELS[status]}
    </span>
  );
}

function StudentReadState({ section, label, retry, kind, children }: {
  section: DashboardSection<unknown>;
  label: string;
  retry: () => void;
  kind: "stat" | "progress" | "analytics" | "list";
  children: ReactNode;
}) {
  const [takingLong, setTakingLong] = useState(false);
  useEffect(() => {
    if (!section.loading) { setTakingLong(false); return; }
    const timer = window.setTimeout(() => setTakingLong(true), 10_000);
    return () => window.clearTimeout(timer);
  }, [section.loading]);
  if (section.loading) return takingLong
    ? <div className="student-read-error" role="alert"><p>This is taking longer than expected. Please try again.</p><button type="button" onClick={retry}>Try again</button></div>
    : <div className={`student-skeleton student-skeleton--${kind}`} role="status" aria-label={`Loading ${label}`} aria-busy="true"><span /><span /><span /></div>;
  if (section.error || section.data === null) return <div className="student-read-error" role="alert"><p>We couldn’t load your {label} just now.</p><button type="button" onClick={retry}>Try again</button></div>;
  return <>{children}</>;
}

function EmptyCalendarIllustration() {
  return <svg viewBox="0 0 64 64" width="48" height="48" aria-hidden="true"><rect x="10" y="14" width="44" height="40" rx="9" fill="#F3D6D9"/><path d="M20 9v11M44 9v11M11 25h42" fill="none" stroke="#7a0c16" strokeWidth="3" strokeLinecap="round"/><path d="M23 36h6m7 0h6m-19 8h6m7 0h6" stroke="#7a0c16" strokeWidth="3" strokeLinecap="round"/></svg>;
}

interface ActivityItem {
  key: string;
  kind: "notification" | "message";
  title: string;
  detail: string;
  when: Date | null;
  unread: boolean;
  onOpen: () => void;
}

/* ─── Page ─────────────────────────────────────────────────────────────── */

export function StudentDashboardPage() {
  useEffect(()=>{document.title="Student Dashboard | SPARTAN-G";},[]);
  const { user } = useAuth();
  const navigate = useNavigate();
  const { data, sections, error, reload } = useStudentDashboard();


  const total = data?.assessments?.total ?? 0;
  const completed = data?.assessments?.completed ?? 0;
  const percent = total > 0 ? Math.min(100, Math.round((completed / total) * 100)) : 0;

  const next = data?.appointments?.next ?? null;
  const upcoming = data?.appointments?.upcoming ?? [];
  const unreadMessages = data?.messages?.unreadTotal ?? 0;
  const unreadNotifications = data?.notifications?.unreadCount ?? 0;
  const messagesAndNotificationsLoaded = sections.messages.data !== null && sections.notifications.data !== null;
  const resumeId = data?.assessments?.resumeAssessmentId ?? null;
  const inProgress = data?.assessments?.inProgress ?? 0;
  const step = sections.appointments.data === null
    ? { title: "Explore resources at your own pace", description: "Browse supportive guides and videos whenever it suits you.", to: "/resources", action: "Explore resources" }
    : !next
    ? { title: "Book your first session", description: "Connect with a facilitator when you feel ready.", to: "/student/appointments", action: "Request an appointment" }
    : unreadMessages > 0
      ? { title: "Read your new message", description: "Your facilitator has shared an update with you.", to: "/student/messages", action: "Open messages" }
      : inProgress > 0
        ? { title: "Continue your check-in", description: "Pick up whenever you have a quiet moment.", to: resumeId ? `/student/assessment/${resumeId}` : "/student/assessments", action: "Continue check-in" }
        : { title: "Explore resources at your own pace", description: "Browse supportive guides and videos whenever it suits you.", to: "/resources", action: "Explore resources" };
  /** Click a notification -> mark read -> redirect to the relevant page. */
  const handleOpenNotification = (notification: UiNotification) => {
    if (!notification.isRead) {
      void appointmentService.markNotificationRead(notification.id).catch(() => undefined);
    }
    const route = notificationRoute(user?.role, notification);
    if (route) navigate(route);
  };

  /** Recent activity = notifications + conversations, newest first. */
  const activity: ActivityItem[] = [
    ...(data?.notifications?.recent ?? []).slice(0, 5).map((n): ActivityItem => {
      const ui = n as UiNotification;
      return {
        key: `n-${ui.id}`,
        kind: "notification",
        title: ui.title || "A new update",
        detail: ui.body,
        when: toDate(ui.created_at),
        unread: !ui.isRead,
        onOpen: () => handleOpenNotification(ui),
      };
    }),
    ...(data?.messages?.recent ?? []).slice(0, 5).map(
      (c): ActivityItem => ({
        key: `m-${c.id}`,
        kind: "message",
        title: "New message",
        detail: c.preview || "You have a new message.",
        when: c.lastMessageAt,
        unread: c.unread > 0,
        onOpen: () => navigate(`/student/messages?conversation=${encodeURIComponent(c.id)}`),
      }),
    ),
  ]
    .sort((a, b) => (b.when?.getTime() ?? 0) - (a.when?.getTime() ?? 0))
    .slice(0, 5);

  const quickActions = [
    { label: "Book an appointment", icon: ICON.clock, to: "/student/appointments" },
    { label: "Explore Resources", icon: ICON.clipboard, to: "/resources" },
    { label: "Send Message", icon: ICON.chat, to: "/student/messages" },
  ];

  return (
      <div className="student-dashboard">
      <StudentProfileBanner nextStep={step} />
      <section className="student-support-callout"><div><p className="student-eyebrow">Support options</p><h2>Explore what feels right for you</h2><p>Connect with a facilitator or browse resources at your own pace.</p></div><div className="student-support-actions"><button onClick={()=>navigate('/student/facilitators')} className="student-main-button"><Icon path={ICON.search} />Find a facilitator</button></div></section>
      {error && (
        <div
          role="alert"
          className="flex items-center justify-between gap-4 rounded-[var(--radius-lg)] border border-[var(--color-error)]/20 bg-[var(--color-error-bg)] px-4 py-3 text-sm text-[var(--color-error)]"
        >
          <span>Some information could not load. You can try again.</span>
          <button
            onClick={reload}
            className={`shrink-0 rounded-[var(--radius-sm)] border border-[var(--color-error)]/30 px-3 py-1 text-xs font-medium hover:bg-[var(--color-error)]/10 ${FOCUS}`}
          >
            Try again
          </button>
        </div>
      )}

      {/* ─── Stat cards ─────────────────────────────────────────────────── */}
      <section aria-label="Summary" className={`grid grid-cols-1 gap-6 ${unreadMessages === 0 && unreadNotifications === 0 ? "sm:grid-cols-2" : "sm:grid-cols-2 lg:grid-cols-3"}`}>
        <StudentReadState section={sections.appointments} label="appointments" retry={reload} kind="stat"><StatCard className="student-stat-surface"
          label="Next appointment"
          icon={<span className="portal-stat-card__icon"><Icon path={ICON.calendar} className="h-5 w-5" /></span>}
          value={next ? formatShortDate(next.scheduledAt) : "None"}
          caption={
            next
              ? `${formatTime(next.scheduledAt)} with ${next.facilitatorName}`
              : "Book your first session"
          }
        /></StudentReadState>
        {messagesAndNotificationsLoaded && unreadMessages === 0 && unreadNotifications === 0 ? <StatCard className="student-stat-surface" label="All caught up" icon={<span className="portal-stat-card__icon"><Icon path={ICON.bell} className="h-5 w-5" /></span>} value="✓" caption="No new messages or updates" /> : <>
          <StudentReadState section={sections.messages} label="messages" retry={reload} kind="stat"><StatCard className="student-stat-surface"
            label="Unread messages"
            icon={<span className="portal-stat-card__icon"><Icon path={ICON.message} className="h-5 w-5" /></span>}
            value={unreadMessages}
            caption={unreadMessages ? "From your facilitators" : "No new messages"}
          /></StudentReadState>
          <StudentReadState section={sections.notifications} label="notifications" retry={reload} kind="stat"><StatCard className="student-stat-surface"
            label="Notifications"
            icon={<span className="portal-stat-card__icon"><Icon path={ICON.bell} className="h-5 w-5" /></span>}
            value={unreadNotifications}
            caption={unreadNotifications ? "New updates" : "You're all caught up"}
          /></StudentReadState>
        </>}
      </section>

      {/* ─── Assessment progress + Quick actions ────────────────────────── */}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-3">
        <section aria-labelledby="sd-assess-heading" className={`${CARD} student-progress-card lg:col-span-2`}>
          <StudentReadState section={sections.assessments} label="check-ins" retry={reload} kind="progress">
          <div className="sd-assessment-header">
            <div className="sd-assessment-copy">
              <h2 id="sd-assess-heading" className={T_CARD_TITLE}>
                {total > 0 && percent === 100 ? "You're all caught up." : inProgress > 0 ? "Pick up where you left off." : "Take your first check-in."}
              </h2>
              <p className="sd-assessment-subtitle">
                {total > 0 && percent === 100 ? "Your wellbeing check-ins are here whenever you're ready." : inProgress > 0 ? "Your wellbeing check-ins are here whenever you're ready." : total === 0 ? "A check-in will be here whenever you're ready to begin." : "Start with one small check-in whenever it feels right."}
              </p>
            </div>
            <p className="sd-assessment-percent font-[family-name:var(--font-heading)] text-3xl font-bold leading-none text-[var(--color-text)]">
              {percent}%
            </p>
          </div>

          <div className="sd-progress-bar-row">
          <div
            role="progressbar"
            aria-label="Check-ins completed"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={percent}
            className="h-3 min-w-0 flex-1 overflow-hidden rounded-full bg-[var(--color-border)]"
          >
            <div
              className="h-full rounded-full bg-[var(--color-primary)] transition-[width] duration-500 motion-reduce:transition-none"
              style={{ width: `${percent}%` }}
            />
          </div>
          <button
            onClick={() => navigate(resumeId && inProgress > 0 ? `/student/assessment/${resumeId}` : "/student/assessments")}
            className={BTN_PRIMARY}
          >{total > 0 && percent === 100 ? "View check-ins" : inProgress > 0 && resumeId ? "Continue check-in" : "View check-ins"}</button>
          </div>

          <div className="sd-progress-counts">
            <div className="surface-card student-row-surface"><strong>{completed}</strong><span>Completed</span></div>
            <div className="surface-card student-row-surface"><strong>{inProgress}</strong><span>In progress</span></div>
            <div className="surface-card student-row-surface"><strong>{data?.assessments?.notStarted ?? 0}</strong><span>Not started</span></div>
          </div>
                  </StudentReadState>
        </section>

        <aside aria-labelledby="sd-actions-heading" className={CARD}>
          <h2 id="sd-actions-heading" className={T_CARD_TITLE}>
            A little support, close by
          </h2>
          <ul className="-mx-2 mt-3 divide-y divide-[var(--color-border)]">
            {quickActions.map((action) => (
              <li key={action.label}>
                <button
                  onClick={() => navigate(action.to)}
                  className={`surface-card student-row-surface group flex w-full items-center gap-3 rounded-[var(--radius-md)] px-2 py-3 text-left transition-colors duration-150 hover:bg-[var(--color-primary-pastel)] ${FOCUS_INSET}`}
                >
                  <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-md)] bg-[var(--color-primary-pastel)] text-[var(--color-primary)]">
                    <Icon path={action.icon} />
                  </span>
                  <span className="flex-1 text-[15px] font-medium text-[var(--color-text)]">
                    {action.label}
                  </span>
                  <span className="text-[var(--color-text-secondary)] transition-transform duration-150 group-hover:translate-x-0.5 group-hover:text-[var(--color-primary)] motion-reduce:transition-none">
                    <Icon path={ICON.chevronRight} />
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </aside>
      </div>

      {/* ─── Upcoming appointments + Recent activity ────────────────────── */}
      <section aria-labelledby="sd-analytics-heading" className={`${CARD} student-checkins-card`}>
        <StudentReadState section={sections.assessments} label="check-ins" retry={reload} kind="analytics">
          <div>
            <h2 id="sd-analytics-heading" className={T_CARD_TITLE}>Your check-ins</h2>
          </div>
          {(data?.assessments?.submittedAttempts ?? 0) > 1 ? <div className="mt-5 grid grid-cols-1 gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-3 text-sm font-semibold text-[var(--color-text)]">Check-in progress</h3>
              <AnalyticsDonut title="Check-in progress" completionValue={percent / 100} rows={[
                { label: "Completed", value: data?.assessments?.progressDistribution.completed ?? 0, color: '#7a0c16' },
                { label: "In progress", value: data?.assessments?.progressDistribution.inProgress ?? 0, color: '#c87880' },
                { label: "Active check-in", value: data?.assessments?.progressDistribution.activeRetakes ?? 0, color: '#a93643' },
                { label: "Available to begin", value: data?.assessments?.progressDistribution.notStarted ?? 0, color: '#8e8382' },
              ]} />
            </div>
            <div>
              <h3 className="mb-3 text-sm font-semibold text-[var(--color-text)]">Check-ins by month</h3>
              <AnalyticsBars title="Check-ins by month" rows={(data?.assessments?.progressTrend ?? []).map(row => ({ label: monthLabel(row.period), value: row.count, detail: row.count === 1 ? "check-in" : "check-ins" }))} />
              <p className="sr-only">Monthly check-ins: {(data?.assessments?.progressTrend ?? []).map(row => `${monthLabel(row.period)}: ${row.count}`).join(", ") || "no monthly activity yet"}.</p>
            </div>
          </div> : <div className="student-checkin-summary" role="img" aria-label={`${completed} of ${total} check-ins completed`}>
            <span className="student-progress-ring" style={{ background: `conic-gradient(var(--brand-crimson) ${percent}%, #eadfe0 ${percent}% 100%)` }} aria-hidden="true"><span>{percent}%</span></span>
            <p>{total > 0 ? `${completed} of ${total} check-in${total === 1 ? "" : "s"} completed` : "Your check-ins will appear here when available."}</p>
            <span className="sr-only">{total > 0 ? `${completed} completed out of ${total} available.` : "No check-ins are available yet."}</span>
          </div>}
        </StudentReadState>
      </section>

      <div className="student-lower-grid grid grid-cols-1 gap-6 md:grid-cols-2">
        <section aria-labelledby="sd-upcoming-heading" className={CARD}>
          <StudentReadState section={sections.appointments} label="appointments" retry={reload} kind="list">
          <div className="flex items-center justify-between gap-3">
            <h2 id="sd-upcoming-heading" className={T_CARD_TITLE}>
              Upcoming appointments
            </h2>
            {upcoming.length > 0 && (
              <button onClick={() => navigate("/student/appointments")} className={LINK_BTN}>
                View all
              </button>
            )}
          </div>

          {upcoming.length === 0 ? (
            <>
              <SharedEmptyState
                className="student-empty-state"
                icon={<EmptyCalendarIllustration />}
                title="Nothing on your calendar yet"
                description="When you book a session, it will be waiting for you here."
                action={
                  <button onClick={() => navigate("/student/appointments")} className={`${BTN_PRIMARY} student-main-button`}>
                    Book an appointment
                  </button>
                }
              />
              <button className="sd-suggested-link" onClick={() => navigate("/student/facilitators")}><Icon path={ICON.search} />Suggested facilitators <Icon path={ICON.chevronRight} /></button>
            </>
          ) : (
            <ul className="mt-4 space-y-3">
              {upcoming.map((apt) => (
                <li
                  key={apt.id}
                  className="flex items-start justify-between gap-3 rounded-[var(--radius-md)] bg-[var(--color-bg)] p-3"
                >
                  <div className="min-w-0">
                    <p className="truncate text-[15px] font-semibold text-[var(--color-text)]">
                      {apt.facilitatorName}
                    </p>
                    <p className={`${T_SMALL} mt-0.5`}>{formatDateTime(apt.scheduledAt)}</p>
                  </div>
                  <StatusBadge status={apt.status} />
                </li>
              ))}
            </ul>
          )}
                  </StudentReadState>
        </section>

        <section aria-labelledby="sd-activity-heading" className={CARD}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="sd-activity-heading" className={T_CARD_TITLE}>
              Recent activity
            </h2>
            <button onClick={() => navigate("/student/messages")} className={LINK_BTN}>
              Open messages
            </button>
          </div>

          {sections.messages.loading || sections.notifications.loading ? <StudentReadState section={sections.messages.loading ? sections.messages : sections.notifications} label="recent activity" retry={reload} kind="list"><></></StudentReadState> : activity.length === 0 ? (
            <SharedEmptyState className="student-empty-state" icon={<Icon path={ICON.bell} className="h-6 w-6" />} title="A quiet moment" description="New messages and updates will appear here when they arrive." />
          ) : (
            <ul className="-mx-2 mt-3 divide-y divide-[var(--color-border)]">
              {activity.map((item) => (
                <li key={item.key}>
                  <button
                    onClick={item.onOpen}
                    className={`sd-activity-button flex w-full items-start gap-3 rounded-[var(--radius-md)] px-2 py-3 text-left transition-colors duration-150 hover:bg-[var(--color-primary-pastel)] ${FOCUS_INSET}`}
                  >
                    <span className="sd-activity-icon mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full">
                      <Icon path={item.kind === "message" ? ICON.chat : ICON.bell} />
                    </span>
                    <span className="sd-activity-copy">
                      <span className="sr-only">{item.kind === "message" ? "Message. " : "Update. "}{item.unread ? "Unread. " : ""}</span>
                      <span
                        className={`block truncate text-[15px] ${
                          item.unread
                            ? "font-semibold text-[var(--color-text)]"
                            : "text-[var(--color-text-secondary)]"
                        }`}
                      >
                        {item.title}
                      </span>
                      {item.detail && (
                        <span className={`${T_SMALL} line-clamp-1 block`}>{item.detail}</span>
                      )}
                    </span>
                    <time className="sd-activity-meta" dateTime={item.when?.toISOString()} title={item.when?.toLocaleString()}>{item.when ? formatWhen(item.when) : ""}{item.unread && <span aria-label="Unread" className="sd-activity-dot" />}</time>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      {/* ─── Footer (kept quiet) ────────────────────────────────────────── */}
      <footer className="border-t border-[var(--color-border)] pt-5">
        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
          <p className={T_SMALL}>
            <span className="font-semibold text-[var(--color-primary)]">SPARTAN-G</span>
            {"  "}Student Wellbeing Portal
          </p>
          <p className={T_SMALL}>
            &copy; {new Date().getFullYear()} Batangas State University, The National Engineering
            University
          </p>
        </div>
        <p className={`${T_SMALL} mt-2`}>
          &ldquo;Leading Innovations, Transforming Lives, Building the Nation.&rdquo;
        </p>
      </footer>
    </div>
  );
}
