import "../styles/facilitator-workflows.css";
import { Routes, Route, Navigate } from "react-router-dom";
import { PortalLayout } from "../components/layout/PortalLayout";
import { ResourcesBrowsePage } from "../components/resources/ResourcesBrowsePage";
import { useAuth } from "../hooks/useAuth";
import { FacilitatorAssessmentsPage } from "../pages/facilitator/FacilitatorAssessmentsPage";
import { FacilitatorStudentsPage } from "../pages/facilitator/FacilitatorStudentsPage";
import { FacilitatorRiskAlertsPage } from "../pages/facilitator/FacilitatorRiskAlertsPage";
import { FacilitatorAppointmentsPage } from "../pages/facilitator/FacilitatorAppointmentsPage";
import { FacilitatorWorkHoursPage } from "../pages/facilitator/FacilitatorWorkHoursPage";
import { FacilitatorMessagesPage } from "../pages/messaging/FacilitatorMessagesPage";
import { FacilitatorProfilePage } from "../pages/facilitator/FacilitatorProfilePage";
import { FacilitatorDashboardPage } from "../pages/facilitator/FacilitatorDashboardPage";
import { facilitatorNavItems } from "./navConfigs";

export function FacilitatorPortalRoutes() {
  const { user } = useAuth();
  return (
    <PortalLayout
      navPlacement="side"
      portalName="Facilitator Portal"
      portalTagline="Support your students' wellbeing"
      navItems={facilitatorNavItems}
    >
      <Routes>
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route
          path="dashboard"
          element={<FacilitatorDashboardPage />}
        />
        <Route
          path="students"
          element={<FacilitatorStudentsPage />}
        />
        <Route
          path="assessments"
          element={<FacilitatorAssessmentsPage />}
        />
        <Route
          path="risk-alerts"
          element={<FacilitatorRiskAlertsPage />}
        />
        <Route
          path="appointments"
          element={<div className="fw-page fw-appointments"><FacilitatorAppointmentsPage /></div>}
        />
        <Route
          path="work-hours"
          element={<div className="fw-page fw-hours"><FacilitatorWorkHoursPage /></div>}
        />
        <Route path="messages" element={<div className="fw-page fw-messages"><FacilitatorMessagesPage /></div>} />
        {/* Shared resource library — same `resources` collection the Super Admin manages */}
        <Route path="resources" element={<ResourcesBrowsePage actorRole={user?.role} />} />
        <Route path="profile" element={<FacilitatorProfilePage />} />
        <Route path="*" element={<Navigate to="dashboard" replace />} />
      </Routes>
    </PortalLayout>
  );
}
