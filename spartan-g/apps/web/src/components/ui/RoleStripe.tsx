/** Small role identity marker shared by all authenticated portal shells. */
export function RoleStripe({ role }: { role: "student" | "facilitator" | "admin" }) {
  return <div className="portal-role-stripe" data-role={role} aria-hidden="true" />;
}
