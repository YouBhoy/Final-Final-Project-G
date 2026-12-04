import type { ReactNode } from 'react';

interface PortalPageHeaderProps {
  title: string;
  subtitle?: ReactNode;
  action?: ReactNode;
  className?: string;
}

export function PortalPageHeader({ title, subtitle, action, className = '' }: PortalPageHeaderProps) {
  return (
    <header className={`portal-page-header ${className}`.trim()}>
      <div className="portal-page-header-copy">
        <h1 className="portal-page-title">{title}</h1>
        {subtitle !== undefined && <p className="portal-page-subtitle">{subtitle}</p>}
      </div>
      {action && <div className="portal-page-header-action">{action}</div>}
    </header>
  );
}
