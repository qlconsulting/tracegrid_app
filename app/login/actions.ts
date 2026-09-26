"use server";

import { redirect } from "next/navigation";
import { AUTHORIZED_EMAIL } from "@/lib/tracegrid/access-policy";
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
  redirect("/");
}

// ── Email OTP ───────────────────────────────────────────────────

export async function sendCodeAction(email: string): Promise<{ error?: string }> {
  const disabled = ensureProvider("email-otp");
  if (disabled) return { error: disabled };
  if (email.trim().toLowerCase() !== AUTHORIZED_EMAIL) return { error: "This account is not authorized for TraceGrid." };
  try {
    await sendVerificationCode(AUTHORIZED_EMAIL);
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
  if (email.trim().toLowerCase() !== AUTHORIZED_EMAIL) return { error: "This account is not authorized for TraceGrid." };
  if (!/^\d{6}$/.test(code)) return { error: "Enter the six-digit verification code." };
  const result = await verifyCode(AUTHORIZED_EMAIL, code, embedded);
  if (result.success === false) {
    return { error: result.error };
  }
  redirect("/");
}

// ── OAuth ───────────────────────────────────────────────────────

export async function getOAuthAuthorizeUrlAction(
  provider: "google" | "teable",
  _from?: string,
  popup?: boolean,
  nonce?: string
): Promise<{ url?: string; error?: string }> {
  const disabled = ensureProvider(provider);
  if (disabled) return { error: disabled };
  try {
    const url = await getOAuthAuthorizeUrl(provider, "/", popup, nonce);
    return { url: provider === 'google' ? googleAccountHint(url) : url };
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
      if (!account.success) return { error: account.error };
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

