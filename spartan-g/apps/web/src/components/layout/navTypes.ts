export interface NavItem {
  /** Path the link points to, e.g. "/student/dashboard". */
  to: string;
  /** Visible label, e.g. "Dashboard". */
  label: string;
  /** Heroicons-style SVG path data, drawn at 24x24 with stroke-width 1.5. */
  iconPath: string;
  /** Optional navigation group label. */
  group?: string;
  /** Extra path prefixes that should keep this item highlighted. */
  activePrefixes?: string[];
  count?: number;
}
