import { Link } from 'react-router-dom';
import type { ReactNode } from 'react';
import { useAuth } from '../../hooks/useAuth';
import { useAdminDashboard } from '../../hooks/useAdminDashboard';
import { dashboardOverview } from '../../lib/adminDashboard';
import { Card } from '../../components/ui/Card';
import { SectionHeader } from '../../components/ui/SectionHeader';
import { StatCard } from '../../components/ui/StatCard';
import { StatisticsPanel } from '../../components/statistics/StatisticsPanel';

const linkStyle = 'text-sm font-semibold text-[var(--color-primary)] underline-offset-4 hover:underline focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4';
const muted = 'text-[var(--color-text-secondary)]';
function Message({ loading, error, children }: { loading: boolean; error: string | null; children: ReactNode }) {
  if (loading) return <p role="status" className={`py-5 text-sm ${muted}`}>Loading…</p>;
  if (error) return <p role="alert" className="my-3 rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>;
  return <>{children}</>;
}

function DashboardContent() {
  const { users, campuses, submissions, loading, refresh } = useAdminDashboard();
  const overview = dashboardOverview(users.data ?? [], campuses.data ?? [], []);
  const coverageError = users.error || campuses.error;
  const coverageLoading = users.loading || campuses.loading;
  const cards = [
    { label: 'Total students', value: overview.students.length, description: 'Registered student accounts', to: '/admin/users?role=student', loading: users.loading, error: users.error },
    { label: 'Active facilitators', value: overview.facilitators.length, description: 'Enabled support accounts', to: '/admin/users?role=facilitator', loading: users.loading, error: users.error },
    { label: 'Active campuses', value: overview.campuses.filter(campus => campus.isActive).length, description: 'Enabled campus locations', to: '/admin/campuses', loading: campuses.loading, error: campuses.error },
    { label: 'Assessment submissions', value: submissions.data, description: 'This month to date', to: '/admin/statistics', loading: submissions.loading, error: submissions.error },
  ];
  const needsCoverage = overview.uncovered;
  const today = new Date().toLocaleDateString('en-PH', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'Asia/Manila' });

  return <div className="admin-dashboard space-y-5">
    <div className="admin-today-strip"><div><p className="admin-eyebrow">Platform overview</p><h1>Good day, administrator</h1></div><div><span>Reporting date</span><strong>{today}</strong></div><button type="button" className="admin-refresh" onClick={refresh}>Refresh data</button></div>

    <section aria-label="Platform summary" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
      {cards.map(card => <Link key={card.label} to={card.to} className="admin-stat-link"><Message loading={card.loading} error={card.error}><StatCard label={card.label} value={card.value?.toLocaleString() ?? '—'} caption={card.description} /></Message></Link>)}
    </section>

    <Card className="admin-priority p-5">
      <SectionHeader title="Needs attention" description="Campus coverage items based on current account and campus records." action={<Link className={linkStyle} to="/admin/campuses">Review campuses →</Link>} />
      <Message loading={coverageLoading} error={coverageError}>
        {needsCoverage.length === 0 ? <p className="mt-4 rounded-lg bg-green-50 p-4 text-sm text-green-900">All active campuses have facilitator coverage.</p> : <ul className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">{needsCoverage.map(campus => <li key={campus.key} className="admin-attention-item"><span className="admin-attention-marker" aria-hidden="true">!</span><div><strong>{campus.label}</strong><p>{campus.students.toLocaleString()} active students · no active facilitator listed</p></div><Link to="/admin/campuses" aria-label={`Review ${campus.label}`}>Review</Link></li>)}</ul>}
      </Message>
    </Card>

    <section className="admin-analytics-shell" aria-label="Platform statistics"><StatisticsPanel view="overview" /></section>

    <Card className="p-5">
      <SectionHeader title="Campus directory" description="Active student and facilitator account counts by location." action={<Link className={linkStyle} to="/admin/campuses">Manage campuses</Link>} />
      <Message loading={coverageLoading} error={coverageError}>
        <div className="mt-4 overflow-x-auto"><table className="admin-campus-table"><thead><tr><th>Campus</th><th>Students</th><th>Facilitators</th><th>Availability</th></tr></thead><tbody>{overview.campuses.map(campus => <tr key={campus.key}><th scope="row">{campus.label}</th><td>{campus.students.toLocaleString()}</td><td>{campus.facilitators.toLocaleString()}</td><td>{!campus.isActive ? 'Inactive' : campus.facilitators === 0 ? 'Needs coverage' : 'Covered'}</td></tr>)}</tbody></table></div>
      </Message>
    </Card>
    <p className={`text-sm ${muted}`}>Overview data is refreshed when requested. Submission totals use the existing Statistics reporting cache.</p>
  </div>;
}

export function AdminDashboardPage() {
  const { user } = useAuth();
  if (user?.role !== 'super_admin') return <p role="alert" className="text-red-700">The admin dashboard requires a super administrator account.</p>;
  return <DashboardContent key={user.uid} />;
}
