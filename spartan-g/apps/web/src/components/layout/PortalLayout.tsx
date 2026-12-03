import { type ReactNode } from "react";
import { Link } from "react-router-dom";
import type { NavItem } from "./navTypes";
import { Header } from "./Header";
import { useMessageDelivery } from "../../hooks/useMessageDelivery";
import { RoleStripe } from "../ui/RoleStripe";
import { useFacilitatorDashboard } from "../../hooks/useFacilitatorDashboard";

interface PortalLayoutProps {
  /** The display name of the portal, shown in the header (e.g. "Student Portal"). */
  portalName: string;
  /** Short tagline shown beneath the portal name in the header. */
  portalTagline?: string;
  /** Items rendered in the shared role navigation menu. */
  navItems: NavItem[];
  /**
   * Legacy placement hint used by layouts that still render a sidebar or top nav.
   * Student and Facilitator use the shared header menu at every width.
   */
  navPlacement?: "side" | "top";
  /** The page content. */
  children: ReactNode;
}

/**
 * PortalLayout is the reusable shell for role-based portals (Student, Facilitator, Admin).
 *
 * It is composed of:
 *  - the shared header navigation menu for each role
 *  - a top Header with the current user, role badge, and logout
 *  - a main content area that renders the matched route
 *
 * Responsive behavior:
 *  - Navigation is available from the shared header menu at every viewport.
 */
export function PortalLayout({
  portalName,
  portalTagline,
  navItems,
  navPlacement = "side",
  children,
}: PortalLayoutProps) {
  // Marks incoming chat messages as delivered on any portal page (students and facilitators).
  useMessageDelivery();
  const studentPortal = navItems.some(item=>item.to.startsWith("/student/"));
  const facilitatorPortal = navItems.some(item=>item.to.startsWith("/facilitator/"));
  const adminPortal = !studentPortal && !facilitatorPortal;
  const role = facilitatorPortal ? "facilitator" : studentPortal ? "student" : "admin";
  const facilitatorDashboard = useFacilitatorDashboard();
  const layoutNavItems = facilitatorPortal ? navItems.map(item => ({
    ...item,
    count: item.label === "Risk Alerts"
      ? (facilitatorDashboard.data?.riskSummary?.high ?? 0) + (facilitatorDashboard.data?.riskSummary?.medium ?? 0) + (facilitatorDashboard.data?.riskSummary?.low ?? 0)
      : item.label === "Messages" ? facilitatorDashboard.data?.unreadTotal ?? 0 : item.count,
  })) : navItems;
  return (
    <div className="portal-theme min-h-screen" data-role={role}>
      <div className="portal-content relative min-h-screen">
        <Header
          portalName={portalName}
          portalTagline={portalTagline}
          navPlacement={navPlacement}
          portalNavigationItems={layoutNavItems}
          portalNavigationRole={role}
        />
        <RoleStripe role={role} />
        <main className={`mx-auto w-full ${adminPortal ? "max-w-[1440px]" : "max-w-7xl"} px-4 py-6 sm:px-6 lg:px-8${studentPortal ? " student-page-main" : ""}`}>
          {children}
        </main>
        {/* TODO(student support): the resource catalog currently has no verified crisis contacts; link here until the team supplies approved contact data. */}
        {studentPortal && <Link className="student-help-float" to="/student/resources" aria-label="Need help now? Open support options"><span aria-hidden="true">?</span><span>Need help now?</span></Link>}
      </div>
    </div>
  );
}
