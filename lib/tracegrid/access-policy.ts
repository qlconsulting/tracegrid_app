export const AUTHORIZED_EMAIL = "quintin@leveragelab.ai";
/** Emails chosen as TraceGrid administrators. A Users row cannot grant this role on its own. */
export const ADMINISTRATOR_EMAILS = [AUTHORIZED_EMAIL] as const;
export const TRACEGRID_APP_ID = "appbZgHbvZ5bQ0pmIeb";
export const TRACEGRID_BASE_ID = "bsefETWqluitbiLBUXL";

export function chosenAdministratorEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  return (ADMINISTRATOR_EMAILS as readonly string[]).includes(normalized);
}
