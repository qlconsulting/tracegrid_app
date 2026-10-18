"use server";

import { mcpOAuthSignInReturn } from '@/lib/tracegrid/mcp-oauth-providers';
import { redirect } from "next/navigation";
import { DIRECTORY_ACCESS_DENIED, findEnabledListedUser } from "@/lib/tracegrid/runtime/listed-user";
import {
  sendVerificationCode,
  startDeveloperPreviewSession,
  verifyCode,
  setSessionFromToken,
  getOAuthAuthorizeUrl,
} from "@/lib/auth";
import { getConfig, request as apiRequest } from "@/lib/request";
import { googleAccountHint } from "@/lib/tracegrid/oauth-policy";
import { confirmOAuthAccount } from "@/lib/tracegrid/oauth-account";
import { developmentSignInAllowed } from "@/lib/tracegrid/development-sign-in";

const PROVIDERS = new Set(
  (process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? "")
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
);

function ensureProvider(type: string): string | null {
  if (PROVIDERS.has(type)) return null;
  return `Sign-in method "${type}" is not enabled`;
}

export async function developerPreviewSignInAction(_from?: string, embedded = false): Promise<{ error?: string }> {
  try { await startDeveloperPreviewSession(embedded); }
  catch (error) { return { error: error instanceof Error ? error.message : "Developer preview sign-in failed." }; }
  redirect(mcpOAuthSignInReturn(_from));
}

// ── Email OTP ───────────────────────────────────────────────────

export async function sendCodeAction(email: string): Promise<{ error?: string }> {
  const disabled = ensureProvider("email-otp");
  if (disabled) return { error: disabled };
  if (!developmentSignInAllowed(email)) return { error: DIRECTORY_ACCESS_DENIED };
  try {
    const listed = await findEnabledListedUser(email);
    if (!listed) return { error: DIRECTORY_ACCESS_DENIED };
    await sendVerificationCode(listed.email);
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to send code" };
  }
}

export async function verifyCodeAction(
  email: string,
  code: string,
  _from?: string,
  embedded = false
): Promise<{ error?: string }> {
  const disabled = ensureProvider("email-otp");
  if (disabled) return { error: disabled };
  if (!developmentSignInAllowed(email)) return { error: DIRECTORY_ACCESS_DENIED };
  if (!/^\d{6}$/.test(code)) return { error: "Enter the six-digit verification code." };
  let listed;
  try { listed = await findEnabledListedUser(email); }
  catch (err) { return { error: err instanceof Error ? err.message : "Sign-in failed" }; }
  if (!listed) return { error: DIRECTORY_ACCESS_DENIED };
  const result = await verifyCode(listed.email, code, embedded);
  if (result.success === false) {
    return { error: result.error };
  }
  redirect(mcpOAuthSignInReturn(_from));
}

// ── OAuth ───────────────────────────────────────────────────────

export async function getOAuthAuthorizeUrlAction(
  provider: "google" | "teable",
  _from?: string,
  popup?: boolean,
  nonce?: string,
  loginEmail?: string
): Promise<{ url?: string; error?: string }> {
  const disabled = ensureProvider(provider);
  if (disabled) return { error: disabled };
  try {
    const url = await getOAuthAuthorizeUrl(provider, mcpOAuthSignInReturn(_from), popup, nonce);
    return { url: provider === 'google' ? googleAccountHint(url, loginEmail) : url };
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to start sign-in" };
  }
}

// ── OAuth relay (popup stores result on server, iframe polls it) ─

export async function pollRelayResultAction(
  nonce: string
): Promise<{ success?: boolean; error?: string | null }> {
  try {
    const { baseId, appId } = await getConfig();
    const data = await apiRequest<{ token: string | null; error: string | null }>(
      `/base/${baseId}/app/${appId}/auth/relay-result?nonce=${encodeURIComponent(nonce)}`
    );
    if (data.token) {
      await setSessionFromToken(data.token, true);
      const account = await confirmOAuthAccount();
      if (account.success === false) return { error: account.error };
      return { success: true };
    }
    if (data.error) {
      return { error: data.error };
    }
    return {};
  } catch (err) {
    return { error: err instanceof Error ? err.message : "Failed to check sign-in status" };
  }
}

