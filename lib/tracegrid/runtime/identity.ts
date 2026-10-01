"use server";
import { cache } from "react";
import { getSession } from "@/lib/auth";
import { findEnabledListedUser, sessionMatchesListedUser } from "./listed-user";
import type { Identity } from "./contracts";
import { requestIdentity } from "./identity-scope";
const currentIdentity = cache(async (): Promise<Identity | null> => {
  let user;
  try { user = await getSession(); } catch { return null; }
  if (!user?.email) return null;
  const listed = await findEnabledListedUser(user.email);
  if (!sessionMatchesListedUser(user.id, user.email, listed) || !/^rec[a-zA-Z0-9]+$/.test(listed.id)) return null;
  return { subject: listed.id, email: listed.email, role: listed.role === "Administrator" ? "administrator" : "user", workspaceSessionId: user.workspaceSessionId };
});
export async function verifiedIdentity(): Promise<Identity | null> { return requestIdentity(currentIdentity); }
