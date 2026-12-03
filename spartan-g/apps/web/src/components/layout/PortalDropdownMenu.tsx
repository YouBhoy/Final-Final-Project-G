import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Fragment } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Avatar } from "../ui/Avatar";
import type { NavItem } from "./navTypes";

type PortalRole = "student" | "facilitator" | "admin";

interface PortalDropdownMenuProps {
  mode: "navigation" | "account";
  role: PortalRole;
  id: string;
  items?: NavItem[];
  profilePath?: string | null;
  displayName?: string;
  avatarName?: string;
  roleLabel?: string;
  isLoggingOut?: boolean;
  onLogout?: () => void;
}

const profileIcon = "M17.982 18.725A7.488 7.488 0 0012 15.75a7.488 7.488 0 00-5.982 2.975m11.963 0a9 9 0 10-11.963 0m11.963 0A8.966 8.966 0 0112 21a8.966 8.966 0 01-5.982-2.275M15 9.75a3 3 0 11-6 0 3 3 0 016 0z";
const logoutIcon = "M15.75 9V5.25A2.25 2.25 0 0013.5 3h-6a2.25 2.25 0 00-2.25 2.25v13.5A2.25 2.25 0 007.5 21h6a2.25 2.25 0 002.25-2.25V15m3-3H9m0 0l3-3m-3 3l3 3";

/** One animated menu for portal navigation and the account actions. */
export function PortalDropdownMenu({
  mode,
  role,
  id,
  items = [],
  profilePath,
  displayName = "",
  avatarName,
  roleLabel = "",
  isLoggingOut = false,
  onLogout,
}: PortalDropdownMenuProps) {
  const [open, setOpen] = useState(false);
  const [focusedIndex, setFocusedIndex] = useState(0);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const linksRef = useRef<Array<HTMLElement | null>>([]);
  const { pathname } = useLocation();
  const previousPath = useRef(pathname);
  const activeIndex = Math.max(0, items.findIndex(item =>
    pathname === item.to || item.activePrefixes?.some(prefix => pathname.startsWith(prefix))
  ));
  const accountItemCount = (profilePath ? 1 : 0) + 1;
  const itemCount = mode === "navigation" ? items.length : accountItemCount;
  const riskAlertsCount = items.find(item => item.label === "Risk Alerts")?.count ?? 0;
  const unreadMessagesCount = items.find(item => item.label === "Messages")?.count ?? 0;
  const pendingCount = riskAlertsCount + unreadMessagesCount;
  const pendingLabel = `${riskAlertsCount} risk alert${riskAlertsCount === 1 ? "" : "s"}, ${unreadMessagesCount} unread message${unreadMessagesCount === 1 ? "" : "s"}`;
  const menuLabel = mode === "navigation" ? "navigation menu" : "account menu";

  useEffect(() => {
    if (!open) return;
    const firstIndex = mode === "navigation" ? activeIndex : 0;
    setFocusedIndex(firstIndex);
    const frame = window.requestAnimationFrame(() => {
      linksRef.current[firstIndex]?.focus();
      if (role === "facilitator" && mode === "navigation") {
        linksRef.current[firstIndex]?.scrollIntoView({ block: "nearest" });
      }
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, activeIndex, mode, role]);

  useEffect(() => {
    if (previousPath.current !== pathname) {
      previousPath.current = pathname;
      if (open) {
        setOpen(false);
        buttonRef.current?.focus();
      }
    }
  }, [pathname, open]);

  useEffect(() => {
    const closeForOtherMenus = () => setOpen(false);
    const otherMenuEvent = mode === "navigation" ? "portal:open-account-menu" : "portal:open-navigation-menu";
    document.addEventListener(otherMenuEvent, closeForOtherMenus);
    document.addEventListener("portal:open-notifications", closeForOtherMenus);
    return () => {
      document.removeEventListener(otherMenuEvent, closeForOtherMenus);
      document.removeEventListener("portal:open-notifications", closeForOtherMenus);
    };
  }, [mode]);

  function close(returnFocus = true) {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      close();
      return;
    }
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (!itemCount || !["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === "Home" ? 0
      : event.key === "End" ? itemCount - 1
        : event.key === "ArrowDown" ? (focusedIndex + 1) % itemCount
          : (focusedIndex - 1 + itemCount) % itemCount;
    setFocusedIndex(next);
    linksRef.current[next]?.focus();
  }

  const triggerLabel = mode === "account"
    ? open ? "Close account menu" : `Open account menu${displayName ? ` for ${displayName}` : ""}`
    : `${open ? "Close" : "Open"} ${menuLabel}${role === "facilitator" && pendingCount > 0 ? `, ${pendingLabel}` : ""}`;
  const showProfileGlyph = mode === "account";
  const hasAvatarInitials = Boolean((avatarName || displayName).trim());

  return (
    <div className={`portal-dropdown portal-dropdown--${mode} portal-dropdown--${role}`} data-open={open ? "true" : "false"}>
      <button
        ref={buttonRef}
        type="button"
        className={`header-icon-button portal-menu-trigger${showProfileGlyph ? " portal-menu-trigger--profile" : ""}`}
        aria-label={triggerLabel}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={id}
        onClick={() => {
          if (!open) {
            document.dispatchEvent(new Event(mode === "navigation" ? "portal:open-navigation-menu" : "portal:open-account-menu"));
          }
          setOpen(value => !value);
        }}
      >
        {showProfileGlyph ? (
          hasAvatarInitials ? <Avatar name={avatarName || displayName} size="md" className="portal-account-trigger-avatar" aria-hidden="true" /> : (
            <svg className="portal-account-trigger-fallback" fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor" aria-hidden="true">
              <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6.75a3.75 3.75 0 11-7.5 0 3.75 3.75 0 017.5 0zM4.5 20.118a7.5 7.5 0 0115 0A17.933 17.933 0 0112 21.75c-2.676 0-5.216-.584-7.5-1.632z" />
            </svg>
          )
        ) : (
          <>
            <span className="portal-menu-line portal-menu-line--top" />
            <span className="portal-menu-line portal-menu-line--middle" />
            <span className="portal-menu-line portal-menu-line--bottom" />
          </>
        )}
        {mode === "navigation" && role === "facilitator" && pendingCount > 0 && <span className="portal-nav-pending" aria-hidden="true">{Math.min(pendingCount, 99)}</span>}
      </button>

      <div className="portal-menu-scrim" aria-hidden="true" onClick={() => close()} />
      <nav
        id={id}
        className="portal-menu-panel"
        role="menu"
        aria-label={mode === "navigation" ? `${role === "student" ? "Student" : role === "facilitator" ? "Facilitator" : "Super Admin"} navigation` : "Account actions"}
        aria-hidden={!open}
        onKeyDown={handleMenuKeyDown}
      >
        {mode === "navigation" ? items.map((item, index) => {
          const active = pathname === item.to || Boolean(item.activePrefixes?.some(prefix => pathname.startsWith(prefix)));
          return (
            <Fragment key={item.to}>
            {role === "admin" && item.group && item.group !== items[index - 1]?.group && <div className="portal-menu-group" aria-hidden="true">{item.group}</div>}
            <NavLink
              ref={element => { linksRef.current[index] = element; }}
              to={item.to}
              role="menuitem"
              tabIndex={-1}
              aria-current={active ? "page" : undefined}
              className="portal-menu-item portal-nav-item"
              style={{ transitionDelay: `${Math.min(index, role === "admin" ? 7 : 5) * 30}ms` }}
              onClick={() => close()}
            >
              <svg className="portal-menu-item-icon" fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d={item.iconPath} /></svg>
              <span className="portal-menu-item-label">{item.label}</span>
              {item.count !== undefined && item.count > 0 && <span className="portal-nav-count">{item.count}</span>}
            </NavLink>
            </Fragment>
          );
        }) : (
          <>
            <div className="portal-account-summary" role="group" aria-label="Signed-in user">
              <Avatar name={avatarName || displayName} size="md" />
              <div className="portal-account-summary-copy">
                <span className="portal-account-name" title={displayName}>{displayName}</span>
                <span className="portal-account-role">{roleLabel}</span>
              </div>
            </div>
            <div className="portal-menu-divider" role="separator" />
            {profilePath && (
              <NavLink
                ref={element => { linksRef.current[0] = element; }}
                to={profilePath}
                role="menuitem"
                tabIndex={-1}
                className="portal-menu-item portal-account-item"
                style={{ transitionDelay: "0ms" }}
                onClick={() => close()}
              >
                <svg className="portal-menu-item-icon" fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d={profileIcon} /></svg>
                <span>Profile</span>
              </NavLink>
            )}
            <div className="portal-menu-divider" role="separator" />
            <button
              ref={element => { linksRef.current[profilePath ? 1 : 0] = element; }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              className="portal-menu-item portal-account-item portal-account-logout"
              style={{ transitionDelay: `${profilePath ? 30 : 0}ms` }}
              onClick={() => { close(false); onLogout?.(); }}
              disabled={isLoggingOut}
            >
              <svg className="portal-menu-item-icon" fill="none" viewBox="0 0 24 24" strokeWidth={1.7} stroke="currentColor" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" d={logoutIcon} /></svg>
              <span>{isLoggingOut ? "Signing out…" : "Log out"}</span>
            </button>
          </>
        )}
      </nav>
    </div>
  );
}
