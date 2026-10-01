export const AUTHORIZED_EMAIL = "quintin@tracegrid.ai";
/** Emails chosen as TraceGrid administrators. A Users row cannot grant this role on its own. */
export const ADMINISTRATOR_EMAILS = [AUTHORIZED_EMAIL] as const;
/** Google accounts that belong to the owner. They sign in as the one administrator record. */
export const OWNER_LOGIN_EMAILS = [AUTHORIZED_EMAIL, "quintin@leveragelab.ai", "quintin@qlconsulting.com"] as const;
export const TRACEGRID_APP_ID = "appbZgHbvZ5bQ0pmIeb";
export const TRACEGRID_BASE_ID = "bsefETWqluitbiLBUXL";

export function chosenAdministratorEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  return (ADMINISTRATOR_EMAILS as readonly string[]).includes(normalized);
}
export function ownerLoginEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  return (OWNER_LOGIN_EMAILS as readonly string[]).includes(normalized);
}
