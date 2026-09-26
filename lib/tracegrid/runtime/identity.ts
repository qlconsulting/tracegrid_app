"use server";
import { cache } from "react";
import { getSession } from "@/lib/auth";
import { AUTHORIZED_EMAIL, TRACEGRID_BASE_ID } from "../access-policy";
import { queryRuntimeRows } from "./native-data";
import type { Identity } from "./contracts";
import { requestIdentity } from "./identity-scope";
const currentIdentity = cache(async (): Promise<Identity | null> => {
  let user;
  try { user = await getSession(); } catch { return null; }
  if (!user || user.email.trim().toLowerCase() !== AUTHORIZED_EMAIL || !/^rec[a-zA-Z0-9]+$/.test(user.id)) return null;
  const { rows } = await queryRuntimeRows(`SELECT "Email", "Role", "Enabled" FROM "${TRACEGRID_BASE_ID}"."tblPmw8lH6I0avPJ8uX" WHERE "__id" = '${user.id}' LIMIT 1`);
  const profile = rows[0];
  if (!profile || profile.Email !== AUTHORIZED_EMAIL || profile.Role !== "Administrator" || profile.Enabled !== true) return null;
  return { subject: user.id, email: user.email, role: "administrator", workspaceSessionId: user.workspaceSessionId };
});
export async function verifiedIdentity(): Promise<Identity | null> { return requestIdentity(currentIdentity); }
