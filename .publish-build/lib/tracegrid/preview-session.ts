import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { getConfig } from "@/lib/request";
import { AUTHORIZED_EMAIL, TRACEGRID_APP_ID, TRACEGRID_BASE_ID } from "./access-policy";
import { queryRuntimeRows } from "./runtime/native-data";

export const PREVIEW_SESSION_COOKIE = "tracegrid_preview_session";
export const PREVIEW_SESSION_EMBEDDED_COOKIE = "tracegrid_preview_session_embedded";
export const PREVIEW_SESSION_MAX_AGE = 60 * 60;
const PURPOSE = "tracegrid-developer-preview-v1";
type PreviewUser = { id: string; email: string; profile: { name: string; provider: "developer-preview" } };

// The managed preview runs next dev; deployment uses a production build. Next
// also replaces this literal at build time, so deployment cannot enable it via
// a request header, URL parameter, browser state, or preview cookie.
export function developerPreviewEnabled() {
  return process.env.NODE_ENV === "development";
}

async function signature(payload: string) {
  const { token, appId, baseId } = await getConfig();
  if (!token || appId !== TRACEGRID_APP_ID || baseId !== TRACEGRID_BASE_ID) throw new Error("The preview app configuration does not match.");
  return createHmac("sha256", token).update(`${PURPOSE}.${TRACEGRID_APP_ID}.${TRACEGRID_BASE_ID}.${payload}`).digest();
}

export async function findPreviewAdministrator(): Promise<PreviewUser> {
  if (!developerPreviewEnabled()) throw new Error("Developer access is only available in the undeployed preview.");
  const { rows } = await queryRuntimeRows(`SELECT "__id", "Email", "Name" FROM "${TRACEGRID_BASE_ID}"."tblPmw8lH6I0avPJ8uX" WHERE "Email" = '${AUTHORIZED_EMAIL}' AND "Role" = 'Administrator' AND "Enabled" = TRUE LIMIT 2`);
  if (rows.length !== 1 || !/^rec[a-zA-Z0-9]+$/.test(String(rows[0].__id))) throw new Error("The enabled TraceGrid administrator could not be found.");
  return { id: String(rows[0].__id), email: AUTHORIZED_EMAIL, profile: { name: String(rows[0].Name || "Quintin"), provider: "developer-preview" } };
}

export async function createPreviewSessionToken(user: PreviewUser, now = Date.now()): Promise<string> {
  if (!developerPreviewEnabled()) throw new Error("Developer access is only available in the undeployed preview.");
  if (user.email !== AUTHORIZED_EMAIL || !/^rec[a-zA-Z0-9]+$/.test(user.id)) throw new Error("The preview administrator is invalid.");
  const iat = Math.floor(now / 1000);
  const payload = Buffer.from(JSON.stringify({ purpose: PURPOSE, appId: TRACEGRID_APP_ID, baseId: TRACEGRID_BASE_ID, sub: user.id, email: AUTHORIZED_EMAIL, name: user.profile.name, iat, exp: iat + PREVIEW_SESSION_MAX_AGE })).toString("base64url");
  return `${payload}.${(await signature(payload)).toString("base64url")}`;
}

export async function readPreviewSessionToken(token: string | undefined, now = Date.now()): Promise<PreviewUser | null> {
  if (!developerPreviewEnabled() || !token || token.length > 4096) return null;
  try {
    const [payload, encodedSignature, extra] = token.split(".");
    if (!payload || !encodedSignature || extra !== undefined || !/^[A-Za-z0-9_-]+$/.test(encodedSignature)) return null;
    const expected = await signature(payload); const supplied = Buffer.from(encodedSignature, "base64url");
    if (supplied.length !== expected.length || !timingSafeEqual(supplied, expected)) return null;
    const value = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    const current = Math.floor(now / 1000);
    if (value.purpose !== PURPOSE || value.appId !== TRACEGRID_APP_ID || value.baseId !== TRACEGRID_BASE_ID || value.email !== AUTHORIZED_EMAIL || typeof value.sub !== "string" || !/^rec[a-zA-Z0-9]+$/.test(value.sub)) return null;
    if (!Number.isInteger(value.iat) || !Number.isInteger(value.exp) || value.iat > current || value.exp <= current || value.exp - value.iat !== PREVIEW_SESSION_MAX_AGE) return null;
    return { id: value.sub, email: AUTHORIZED_EMAIL, profile: { name: typeof value.name === "string" ? value.name : "Quintin", provider: "developer-preview" } };
  } catch { return null; }
}
