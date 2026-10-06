import "server-only";
import { cache } from "react";
import { AUTHORIZED_EMAIL, chosenAdministratorEmail, ownerLoginEmail, TRACEGRID_BASE_ID } from "../access-policy";
import { queryRuntimeRows } from "./native-data";

export const DIRECTORY_ACCESS_DENIED = "This account is not authorized for TraceGrid.";
const USERS_TABLE = "tblPmw8lH6I0avPJ8uX";

export type DirectoryRole = "Administrator" | "User";
export type ListedUser = { id: string; email: string; role: DirectoryRole };

export function normalizeLoginEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (email.length < 6 || email.length > 320) return null;
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return null;
  if (email.includes("..") || email.startsWith(".") || email.includes(".@") || email.includes("@.")) return null;
  return email;
}

/** One enabled Users row. Administrator applies only to an email the owner has chosen. User is the customer identifier. */
export function listedAccount(rows: readonly Record<string, unknown>[], email: string): ListedUser | null {
  const normalized = normalizeLoginEmail(email);
  if (!normalized || rows.length !== 1) return null;
  const row = rows[0];
  const id = typeof row.__id === "string" ? row.__id : "";
  const stored = typeof row.Email === "string" ? normalizeLoginEmail(row.Email) : null;
  const role = row.Role === "Administrator" || row.Role === "User" ? row.Role : null;
  if (!stored || stored !== normalized || row.Enabled !== true || !role || !/^rec[a-zA-Z0-9]+$/.test(id)) return null;
  if (role === "Administrator" && !chosenAdministratorEmail(stored)) return null;
  return { id, email: stored, role };
}

/** The owner's Google accounts sign in as the one administrator record, even when the provider subject differs. */
export function sessionMatchesListedUser(sessionId: string, sessionEmail: string, listed: ListedUser | null): listed is ListedUser {
  if (!listed) return false;
  if (listed.id === sessionId) return true;
  const email = normalizeLoginEmail(sessionEmail);
  return Boolean(email && ownerLoginEmail(email) && listed.email === AUTHORIZED_EMAIL && listed.role === "Administrator");
}

/** The live, enabled Users row behind a TraceGrid caller subject. Only a well-formed record id is ever queried. */
export const findEnabledListedUserById = cache(async (id: string): Promise<ListedUser | null> => {
  if (!/^rec[a-zA-Z0-9]{1,40}$/.test(id)) return null;
  const { rows } = await queryRuntimeRows(`SELECT "__id", "Email", "Role", "Enabled" FROM "${TRACEGRID_BASE_ID}"."${USERS_TABLE}" WHERE "__id" = '${id}' LIMIT 2`);
  const listed = rows.length === 1 && typeof rows[0].Email === "string" ? listedAccount(rows, rows[0].Email) : null;
  return listed?.id === id ? listed : null;
});

export const findEnabledListedUser = cache(async (email: string): Promise<ListedUser | null> => {
  const normalized = normalizeLoginEmail(email);
  if (!normalized) return null;
  const lookup = ownerLoginEmail(normalized) ? AUTHORIZED_EMAIL : normalized;
  const quoted = lookup.replace(/'/g, "''");
  const { rows } = await queryRuntimeRows(`SELECT "__id", "Email", "Role", "Enabled" FROM "${TRACEGRID_BASE_ID}"."${USERS_TABLE}" WHERE LOWER("Email") = '${quoted}' LIMIT 2`);
  return listedAccount(rows, lookup);
});
