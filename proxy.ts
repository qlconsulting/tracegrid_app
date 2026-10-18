import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { validateSessionToken, verifyJWT } from "./lib/auth";
import { publicUrl } from "./lib/public-url";
import { mcpOAuthSignInReturn } from './lib/tracegrid/mcp-oauth-providers';
import { SESSION_REQUIRED_MESSAGE } from './lib/tracegrid/api-response';
import { PREVIEW_SESSION_COOKIE, PREVIEW_SESSION_EMBEDDED_COOKIE, readPreviewSessionToken } from "./lib/tracegrid/preview-session";
import { developmentSignInAllowed } from "./lib/tracegrid/development-sign-in";
import { findEnabledListedUser, sessionMatchesListedUser } from "./lib/tracegrid/runtime/listed-user";
import { MISSION_RUNNER_PATH } from "./lib/tracegrid/conductor/runner-auth";
import { TEABLE_BUDGET_PATH } from "./lib/tracegrid/intelligence/teable-budget-auth";
import { REPORT_DELIVERY_PATH } from "./lib/tracegrid/report-delivery/runner-auth";

const SESSION_COOKIE = "app_session";

// Each route verifies its own body-bound signature, so no browser session applies.
const SIGNED_MACHINE_PATHS = new Set([MISSION_RUNNER_PATH, TEABLE_BUDGET_PATH, REPORT_DELIVERY_PATH]);

const PUBLIC_PATHS = [
  "/login",
  "/auth/google/callback",
  "/auth/teable/callback",
  "/api/beacon",
];
// Anyone holding a TraceGrid PDF can verify it (TraceGrid Report Standard, owner approval 2026-10-14). Exact paths
// only, so nothing added later under a similar name becomes public by accident.
const PUBLIC_EXACT_PATHS = new Set([
  "/verify",
  "/api/reports/verify",
]);

const AUTH_PROVIDERS = (process.env.NEXT_PUBLIC_AUTH_PROVIDERS ?? "")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

function redirectToLogin(request: NextRequest) {
  // On the public origin: behind the preview ingress `request.url` carries the
  // sandbox's internal address, which the browser cannot reach.
  const loginUrl = publicUrl(request, "/login");
  const authorizationReturn=mcpOAuthSignInReturn(request.nextUrl.pathname+request.nextUrl.search);
  loginUrl.searchParams.set("from", authorizationReturn!=='/'?authorizationReturn:request.nextUrl.pathname);
  // API callers must receive JSON, not follow a redirect into the HTML login
  // page. Page navigation still uses the native sign-in redirect.
  const response = request.nextUrl.pathname.startsWith('/api/')
    ? NextResponse.json({ error: { code: 'authentication_required', message: SESSION_REQUIRED_MESSAGE } }, {
        status: 401, headers: { 'Cache-Control': 'private, no-store', Vary: 'Cookie, Authorization' },
      })
    : NextResponse.redirect(loginUrl);
  response.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0, secure: true, sameSite: "lax" });
  response.cookies.set(SESSION_COOKIE, "", { path: "/", maxAge: 0, secure: true, sameSite: "none", partitioned: true });
  return response;
}

export async function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (AUTH_PROVIDERS.length === 0) {
    return NextResponse.next();
  }

  if (
    SIGNED_MACHINE_PATHS.has(pathname) ||
    PUBLIC_PATHS.some((p) => pathname.startsWith(p)) ||
    PUBLIC_EXACT_PATHS.has(pathname) ||
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    (pathname.includes(".") && !pathname.startsWith("/api/"))
  ) {
    return NextResponse.next();
  }

  const previewUser = await readPreviewSessionToken(request.cookies.get(PREVIEW_SESSION_COOKIE)?.value)
    ?? await readPreviewSessionToken(request.cookies.get(PREVIEW_SESSION_EMBEDDED_COOKIE)?.value);
  if (previewUser) {
    if (!developmentSignInAllowed(previewUser.email)) return redirectToLogin(request);
    return NextResponse.next();
  }

  const sessionCookie = request.cookies.get(SESSION_COOKIE);
  if (!sessionCookie?.value) {
    return redirectToLogin(request);
  }

  const payload = await verifyJWT(sessionCookie.value);
  let email = typeof payload?.email === "string" ? payload.email : "";
  let id = typeof payload?.sub === "string" ? payload.sub : "";
  if (!email || !id) {
    try {
      const validated = await validateSessionToken(sessionCookie.value);
      email = validated.user?.email ?? "";
      id = validated.user?.id ?? "";
    } catch {
      return redirectToLogin(request);
    }
  }
  if (!email || !id || !developmentSignInAllowed(email)) return redirectToLogin(request);
  try {
    const listed = await findEnabledListedUser(email);
    if (!sessionMatchesListedUser(id, email, listed)) return redirectToLogin(request);
  } catch {
    return redirectToLogin(request);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"],
};
