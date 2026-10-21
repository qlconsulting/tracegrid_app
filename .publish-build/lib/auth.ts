"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getConfig, request } from "./request";
import { createPreviewSessionToken, findPreviewAdministrator, readPreviewSessionToken, PREVIEW_SESSION_COOKIE, PREVIEW_SESSION_EMBEDDED_COOKIE, PREVIEW_SESSION_MAX_AGE } from "./tracegrid/preview-session";
import { developmentSignInAllowed } from "./tracegrid/development-sign-in";
import { DIRECTORY_ACCESS_DENIED, findEnabledListedUser, sessionMatchesListedUser } from "./tracegrid/runtime/listed-user";

import { WORKSPACE_SESSION_COOKIE, WORKSPACE_SESSION_EMBEDDED_COOKIE, newWorkspaceSessionNonce, workspaceSessionKey } from './tracegrid/workspace-session';
import { blankDevelopmentMissionHistory } from './tracegrid/runtime/development-mission-history';

const SESSION_COOKIE = "app_session";
const SESSION_MAX_AGE = 60 * 60 * 24 * 7;

// SameSite=None + Partitioned (CHIPS) when embedded in iframe, Lax otherwise.
function sessionCookieOptions(embedded = false) {
  return {
    httpOnly: true,
    secure: true,
    path: "/",
    maxAge: SESSION_MAX_AGE,
    ...(embedded
      ? { sameSite: "none" as const, partitioned: true }
      : { sameSite: "lax" as const }),
  };
}

async function beginWorkspaceSession(cookieStore: Awaited<ReturnType<typeof cookies>>, embedded: boolean, preview = false) {
  // Match the cookie's partition attributes; repeated sets by name overwrite.
  cookieStore.set(SESSION_COOKIE, '', { ...sessionCookieOptions(embedded), maxAge: 0 });
  for (const name of [WORKSPACE_SESSION_COOKIE, WORKSPACE_SESSION_EMBEDDED_COOKIE, PREVIEW_SESSION_COOKIE, PREVIEW_SESSION_EMBEDDED_COOKIE]) {
    cookieStore.set(name, '', { ...sessionCookieOptions(name.endsWith('_embedded')), maxAge: 0 });
  }
  cookieStore.set(embedded ? WORKSPACE_SESSION_EMBEDDED_COOKIE : WORKSPACE_SESSION_COOKIE, newWorkspaceSessionNonce(), { ...sessionCookieOptions(embedded), ...(preview ? { maxAge: PREVIEW_SESSION_MAX_AGE } : {}) });
}

function getAppEnvironment(): "development" | "production" {
  return process.env.NODE_ENV === "development" ? "development" : "production";
}

async function authPost<T>(path: string, body: unknown): Promise<T> {
  const { baseId, appId } = await getConfig();
  return request<T>(`/base/${baseId}/app/${appId}${path}`, {
    method: "POST",
    body,
  });
}

// ── Email OTP ───────────────────────────────────────────────────

export async function sendVerificationCode(email: string): Promise<{ expiresIn: number }> {
  return authPost("/auth/send-code", { email, environment: getAppEnvironment() });
}

export async function verifyCode(
  email: string,
  code: string,
  embedded = false
): Promise<{ success: true } | { success: false; error: string }> {
  if (!developmentSignInAllowed(email)) {
    await destroySession();
    return { success: false, error: DIRECTORY_ACCESS_DENIED };
  }
  try {
    const data = await authPost<{ token: string; user: { id: string; email: string } }>(
      "/auth/verify-code",
      { email, code, environment: getAppEnvironment() }
    );
    if (!await listedSession(data.token, data.user)) {
      await destroySession();
      return { success: false, error: DIRECTORY_ACCESS_DENIED };
    }
    const cookieStore = await cookies();
    await beginWorkspaceSession(cookieStore, embedded);
    cookieStore.set(SESSION_COOKIE, data.token, sessionCookieOptions(embedded));
    await blankDevelopmentMissionHistory();
    return { success: true };
  } catch (err) {
    await destroySession();
    return {
      success: false,
      error: err instanceof Error ? err.message : "Verification failed",
    };
  }
}

export async function validateSessionToken(
  token: string
): Promise<{ user: AuthUser | null }> {
  return authPost("/auth/validate-session", { token, environment: getAppEnvironment() });
}

// ── OAuth ───────────────────────────────────────────────────────

/**
 * Build the URL the browser navigates to to start an OAuth sign-in flow.
 * The Teable backend redirects to the provider, then back to our callback route.
 */
export async function getOAuthAuthorizeUrl(
  provider: "google" | "teable",
  from?: string,
  popup?: boolean,
  nonce?: string
): Promise<string> {
  const { baseId, appId } = await getConfig();
  const data = await request<{ url: string }>(
    `/base/${baseId}/app/${appId}/auth/oauth/authorize`,
    {
      method: "POST",
      body: { provider, environment: getAppEnvironment(), from, popup, nonce },
    }
  );
  return data.url;
}

/**
 * Exchange a one-time OAuth callback code for an app session token and persist
 * it in a session cookie. The long-lived bearer token never appears in the URL.
 */
export async function exchangeOAuthCode(
  code: string,
  embedded = false
): Promise<{ success: true } | { success: false; error: string }> {
  try {
    const data = await authPost<{ token: string }>("/auth/oauth/exchange-code", { code });
    if (!await listedSession(data.token)) {
      await destroySession();
      return { success: false, error: DIRECTORY_ACCESS_DENIED };
    }
    const cookieStore = await cookies();
    await beginWorkspaceSession(cookieStore, embedded);
    cookieStore.set(SESSION_COOKIE, data.token, sessionCookieOptions(embedded));
    await blankDevelopmentMissionHistory();
    return { success: true };
  } catch (err) {
    await destroySession();
    return {
      success: false,
      error: err instanceof Error ? err.message : "Sign-in failed",
    };
  }
}

/**
 * Persist a session cookie from a token issued by the Teable backend
 * (used by popup relay server actions).
 */
export async function setSessionFromToken(token: string, embedded = false): Promise<void> {
  let user: AuthUser | null;
  try { user = await listedSession(token); }
  catch (error) { await destroySession(); throw error; }
  if (!user) {
    await destroySession();
    throw new Error(DIRECTORY_ACCESS_DENIED);
  }
  const cookieStore = await cookies();
  await beginWorkspaceSession(cookieStore, embedded);
  cookieStore.set(SESSION_COOKIE, token, sessionCookieOptions(embedded));
  await blankDevelopmentMissionHistory();
}

async function listedSession(token: string, reported?: { id: string; email: string }): Promise<AuthUser | null> {
  // Teable's session check is authoritative. The local signature is only a conflict check:
  // a Google subject uses a different id from the Users record, and some session tokens omit the email claim.
  const payload = await verifyJWT(token);
  let validated: { user: AuthUser | null };
  try { validated = await validateSessionToken(token); } catch { return null; }
  const user = validated.user;
  if (!user?.email || !user.id) return null;
  const sessionEmail = user.email.trim().toLowerCase();
  if (!developmentSignInAllowed(sessionEmail)) return null;
  if (reported && !developmentSignInAllowed(reported.email)) return null;
  const signedEmail = typeof payload?.email === "string" ? payload.email.trim().toLowerCase() : "";
  if (signedEmail && signedEmail !== sessionEmail) return null;
  if (reported && reported.id !== user.id && reported.email.trim().toLowerCase() !== sessionEmail) return null;
  const listed = await findEnabledListedUser(user.email);
  if (!sessionMatchesListedUser(user.id, user.email, listed)) return null;
  return { id: listed.id, email: listed.email, profile: user.profile };
}

// ── JWT Verification (HS256 via Web Crypto) ─────────────────────

function base64UrlDecode(str: string): Uint8Array<ArrayBuffer> {
  const padded = str.replace(/-/g, "+").replace(/_/g, "/");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

export async function verifyJWT(token: string): Promise<Record<string, unknown> | null> {
  try {
    const [header, body, sig] = token.split(".");
    if (!header || !body || !sig) return null;
    const { token: appToken } = await getConfig();
    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(appToken),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"]
    );
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlDecode(sig),
      encoder.encode(`${header}.${body}`)
    );
    if (!valid) return null;
    const payload = JSON.parse(
      new TextDecoder().decode(base64UrlDecode(body))
    ) as Record<string, unknown>;
    if (payload.exp && typeof payload.exp === "number" && payload.exp < Date.now() / 1000) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

// Explicitly requested developer entry, guarded server-side by next dev mode.
export async function startDeveloperPreviewSession(embedded = false): Promise<void> {
  const user = await findPreviewAdministrator();
  if (!developmentSignInAllowed(user.email)) throw new Error(DIRECTORY_ACCESS_DENIED);
  const token = await createPreviewSessionToken(user);
  const cookieStore = await cookies();
  await beginWorkspaceSession(cookieStore, embedded, true);
  cookieStore.set(embedded ? PREVIEW_SESSION_EMBEDDED_COOKIE : PREVIEW_SESSION_COOKIE, token, { ...sessionCookieOptions(embedded), maxAge: PREVIEW_SESSION_MAX_AGE });
  await blankDevelopmentMissionHistory();
}

// ── Session Management ──────────────────────────────────────────

export interface LoginProfile {
  name?: string;
  avatar?: string;
  provider: string;
}

export interface AuthUser {
  id: string;
  email: string;
  profile?: LoginProfile;
  workspaceSessionId?: string;
}

export async function getSession(): Promise<AuthUser | null> {
  const cookieStore = await cookies();
  for (const [cookieName, scopeName] of [[PREVIEW_SESSION_COOKIE, WORKSPACE_SESSION_COOKIE], [PREVIEW_SESSION_EMBEDDED_COOKIE, WORKSPACE_SESSION_EMBEDDED_COOKIE]]) {
    const previewToken = cookieStore.get(cookieName)?.value;
    const previewUser = await readPreviewSessionToken(previewToken);
    if (!previewUser || !previewToken) continue;
    if (!developmentSignInAllowed(previewUser.email)) {
      await destroySession();
      return null;
    }
    try {
      const listed = await findEnabledListedUser(previewUser.email);
      if (!listed || listed.id !== previewUser.id) {
        await destroySession();
        return null;
      }
      return { ...previewUser, email: listed.email, workspaceSessionId: workspaceSessionKey(previewToken, cookieStore.get(scopeName)?.value) };
    } catch {
      return null;
    }
  }
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const user = await listedSession(token);
    if (user) return { ...user, workspaceSessionId: workspaceSessionKey(token, cookieStore.get(WORKSPACE_SESSION_COOKIE)?.value || cookieStore.get(WORKSPACE_SESSION_EMBEDDED_COOKIE)?.value) };
  } catch {
    // Treat validation failures as an invalid session so stale access never survives refresh.
  }
  await destroySession();
  return null;
}

const AUTH_ENABLED = (process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? "")
  .split(",")
  .filter(Boolean).length > 0;

export async function requireAuth(): Promise<AuthUser> {
  if (!AUTH_ENABLED) return { id: "anonymous", email: "" };
  const user = await getSession();
  if (!user) redirect("/login");
  return user;
}

export async function destroySession(): Promise<void> {
  const cookieStore = await cookies();
  // ResponseCookies indexes by name: clear the current native cookie jar once.
  const embedded = Boolean(cookieStore.get(WORKSPACE_SESSION_EMBEDDED_COOKIE)?.value) && !cookieStore.get(WORKSPACE_SESSION_COOKIE)?.value;
  cookieStore.set(SESSION_COOKIE, '', { ...sessionCookieOptions(embedded), maxAge: 0 });
  for (const name of [PREVIEW_SESSION_COOKIE, PREVIEW_SESSION_EMBEDDED_COOKIE, WORKSPACE_SESSION_COOKIE, WORKSPACE_SESSION_EMBEDDED_COOKIE]) {
    cookieStore.set(name, '', { ...sessionCookieOptions(name.endsWith('_embedded')), maxAge: 0 });
  }
}
