import "server-only";
import { cache } from "react";
import { TRACEGRID_BASE_ID } from "../access-policy";
import { queryRuntimeRows } from "./native-data";

export const DIRECTORY_ACCESS_DENIED = "This account is not authorized for TraceGrid.";
const USERS_TABLE = "tblPmw8lH6I0avPJ8uX";

export type ListedUser = { id: string; email: string; role: "Administrator" };

export function normalizeLoginEmail(value: string): string | null {
  const email = value.trim().toLowerCase();
  if (email.length < 6 || email.length > 320) return null;
  if (!/^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email)) return null;
  if (email.includes("..") || email.startsWith(".") || email.includes(".@") || email.includes("@.")) return null;
  return email;
}

/** One enabled Administrator row whose email matches. Anything else is refused. */
export function listedAdministrator(rows: readonly Record<string, unknown>[], email: string): ListedUser | null {
  const normalized = normalizeLoginEmail(email);
  if (!normalized || rows.length !== 1) return null;
  const row = rows[0];
  const id = typeof row.__id === "string" ? row.__id : "";
  const stored = typeof row.Email === "string" ? normalizeLoginEmail(row.Email) : null;
  if (!stored || stored !== normalized || row.Enabled !== true || row.Role !== "Administrator" || !/^rec[a-zA-Z0-9]+$/.test(id)) return null;
  return { id, email: stored, role: "Administrator" };
}

export const findEnabledListedUser = cache(async (email: string): Promise<ListedUser | null> => {
  const normalized = normalizeLoginEmail(email);
  if (!normalized) return null;
  const quoted = normalized.replace(/'/g, "''");
  const { rows } = await queryRuntimeRows(`SELECT "__id", "Email", "Role", "Enabled" FROM "${TRACEGRID_BASE_ID}"."${USERS_TABLE}" WHERE LOWER("Email") = '${quoted}' LIMIT 2`);
  return listedAdministrator(rows, normalized);
});
