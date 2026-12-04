import { Link, useNavigate } from "react-router-dom";
import { useState } from "react";
import { useAuth } from "../../hooks/useAuth";
import { ROLE_LABELS } from "@spartan-g/shared-types";
import { NotificationBell } from "../notifications/NotificationBell";
import { PortalDropdownMenu } from "./PortalDropdownMenu";
import type { NavItem } from "./navTypes";

interface HeaderProps {
  /** Display name of the portal, shown on the left. */
  portalName: string;
  /** Optional subtitle shown beneath the portal name. */
  portalTagline?: string;
  /** Called when the hamburger button is pressed (mobile only). */
  onMenuClick?: () => void;
  /** With "top", the hamburger stays visible until the top nav appears (lg). */
  navPlacement?: "side" | "top";
  /** When supplied, use the shared always-visible portal navigation menu. */
  portalNavigationItems?: NavItem[];
  /** Role-specific compact styles for the portal navigation menu. */
  portalNavigationRole?: "student" | "facilitator" | "admin";
}
/**
 * Header is the top bar shown in every portal.
 * Left: BatStateU branding. Right: notification bell and an
 * profile menu (profile link + sign out) so the bar stays uncluttered.
 */
export function Header({ portalName, portalTagline, onMenuClick, navPlacement = "side", portalNavigationItems, portalNavigationRole = "student" }: HeaderProps) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [isLoggingOut, setIsLoggingOut] = useState(false);
  async function handleLogout() {
    setIsLoggingOut(true);
    try {
      await logout();
      navigate("/login", { replace: true });
    } catch {
      // Error is set in the auth context
    } finally {
      setIsLoggingOut(false);
    }
  }

  const menuHideClass = navPlacement === "top" ? "lg:hidden" : "md:hidden";
  const roleKey = user?.role ?? "student";
  const roleLabel = user ? ROLE_LABELS[roleKey] : "";
  const profilePath =
    roleKey === "facilitator"
      ? "/facilitator/profile"
      : roleKey === "super_admin"
        ? null
        : "/student/profile";
  const displayName = user?.displayName ?? (roleKey === "super_admin" ? "" : user?.email ?? "");
  const portalBrand = (
    <div className={`portal-header-brand ${portalNavigationItems ? "flex" : "hidden sm:flex"} items-center gap-3`}>
      {/* Official BatStateU Seal */}
      <img src="/batstateu-logo.png" alt="BatStateU Seal" className="h-10 w-10 flex-shrink-0 rounded-full object-cover" />
      <div className={`h-8 w-px bg-[var(--color-border)] ${portalNavigationItems ? "" : "hidden sm:block"}`} />
      <div>
        <h1 className="font-[family-name:var(--font-heading)] text-base font-semibold leading-tight text-[var(--color-primary)]">
          {portalName}
        </h1>
        {portalTagline && (
          <p className="text-xs text-[var(--color-text-secondary)]">{portalTagline}</p>
        )}
      </div>
    </div>
  );

  return (
    <header className={`portal-header${portalNavigationItems ? " portal-header--menu" : " portal-header--account-menu"}${portalNavigationRole === "facilitator" && portalNavigationItems ? " portal-header--facilitator" : ""}`}>
      <div className="portal-header-inner flex h-16 items-center justify-between gap-4 px-4 sm:px-6 lg:px-8">
        {/* Left section */}
        <div className="flex items-center gap-3">
          {portalNavigationItems ? <PortalDropdownMenu mode="navigation" id="portal-navigation-menu" items={portalNavigationItems} role={portalNavigationRole} /> : (
            <button
              type="button"
              onClick={onMenuClick}
              className={`header-icon-button inline-flex h-10 w-10 items-center justify-center rounded-xl transition-colors ${menuHideClass}`}
              aria-label="Open navigation"
            >
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" aria-hidden="true">
                <path strokeLinecap="round" strokeLinejoin="round" d="M3.75 6.75h16.5M3.75 12h16.5M3.75 17.25h16.5" />
              </svg>
            </button>
          )}

          {/* University identifier — desktop */}
          {portalNavigationRole === "student" ? (
            <Link to="/student/dashboard" aria-label="Go to dashboard" className="portal-header-home-link inline-flex min-w-0 items-center">
              {portalBrand}
            </Link>
          ) : portalBrand}

          {!portalNavigationItems && (
            <div className="sm:hidden">
              <h1 className="font-[family-name:var(--font-heading)] text-base font-semibold text-[var(--color-primary)]">
                {portalName}
              </h1>
            </div>
          )}

        </div>

        {/* Right section */}
        <div className="flex items-center gap-1 sm:gap-2">
          {/* Notifications */}
          <NotificationBell hideDotWhenRead={portalNavigationRole === "student" || portalNavigationRole === "facilitator"} />

          {/* Account menu */}
          {user && <PortalDropdownMenu
            mode="account"
            id="portal-account-menu"
            role={portalNavigationRole ?? (roleKey === "super_admin" ? "admin" : roleKey)}
            profilePath={profilePath}
            displayName={displayName}
            avatarName={user.displayName ?? (roleKey === "super_admin" ? "" : user.email ?? "")}
            roleLabel={roleLabel}
            isLoggingOut={isLoggingOut}
            onLogout={handleLogout}
          />}
        </div>
      </div>
    </header>
  );
}
