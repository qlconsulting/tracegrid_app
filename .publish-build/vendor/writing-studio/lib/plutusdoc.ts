import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";
import "server-only";

import { documentAppearance, type DocumentAppearance } from "@/vendor/writing-studio/lib/document-appearance";
import { createHash, randomUUID } from "node:crypto";
import { cookies } from "next/headers";
import type { ExecutiveAssistantAction, PlutusDocConnectionStatus, PlutusDocToolName, PlutusDocVerification } from "@/vendor/writing-studio/lib/plutusdoc-types";
import { isManagedMcpAdministrator, readManagedMcpConnection, revokeManagedMcpConnection, saveManagedMcpConnection } from "@/lib/tracegrid/writing-studio/managed-mcp-connections";
import { parsePlutusDocArguments, plutusDocToolIsDestructive, plutusDocToolLabel, plutusDocToolRequiresConfirmation } from "@/vendor/writing-studio/lib/plutusdoc-tools";

const MCP_URL = "https://www.plutusdoc.com/api/mcp";
const RESOURCE_METADATA_URL = "https://www.plutusdoc.com/.well-known/oauth-protected-resource";
const AUTHORIZATION_METADATA_URL = "https://www.plutusdoc.com/.well-known/oauth-authorization-server";
const EXPECTED_ORIGIN = "https://www.plutusdoc.com";
const READ_SCOPES = ["documents:read", "contacts:read", "reminders:read", "workspaces:read", "teams:read", "calendar:read"];
const WRITE_SCOPES = ["documents:write", "documents:send", "reminders:write", "calendar:write"];
const REQUESTED_SCOPES = [...READ_SCOPES, ...WRITE_SCOPES];
const CONNECTION_COOKIE = "__Host-tll_document_workspace";
const CONNECTION_MAX_AGE = 30 * 24 * 60 * 60;
const MANAGED_CONNECTION_KEY = "document-workspace";
const AUTHORIZATION_LAUNCH_TTL = 2 * 60 * 1000;
const OAUTH_STATE_TTL = 10 * 60 * 1000;
const RELAY_TTL = 5 * 60 * 1000;
const ACTION_TTL = 10 * 60 * 1000;
const MAX_OAUTH_RESPONSE_BYTES = 64 * 1024;
const MAX_MCP_RESPONSE_BYTES = 1024 * 1024;
const MCP_PROTOCOL_VERSION = "2025-03-26";
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const PRODUCTION_ORIGINS: Record<string, readonly string[]> = {
  appbZgHbvZ5bQ0pmIeb: ["https://appbzghbvz5bq0pmieb.teable.app", "https://tracegrid.ai"],
};
const SANDBOX_ORIGIN = /^https:\/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-3000\.sandbox\.teable\.ai$/;

type JsonRecord = Record<string, unknown>;
type AuthorizationMetadata = { authorizationEndpoint: string; tokenEndpoint: string; registrationEndpoint: string; revocationEndpoint: string };
type AuthorizationLaunch = { kind: "document-workspace-launch"; version: 1; appId: string; userId: string; origin: string; embedded: boolean; expiresAt: number };
type OAuthState = { kind: "document-workspace-oauth"; version: 1; appId: string; userId: string; origin: string; redirectUri: string; clientId: string; verifier: string; embedded: boolean; expiresAt: number };
type OAuthTokens = { accessToken: string; refreshToken: string; tokenType: "Bearer"; scope: string[]; accessExpiresAt: number };
type ConnectionRelay = OAuthTokens & { kind: "document-workspace-relay"; version: 1; appId: string; userId: string; clientId: string; embedded: boolean; expiresAt: number };
type PlutusDocConnection = OAuthTokens & { kind: "document-workspace-connection"; version: 1; appId: string; userId: string; clientId: string };
type ManagedPlutusDocConnection = OAuthTokens & { kind: "document-workspace-managed"; version: 1; appId: string; clientId: string; authorizedBy: string };
export type DocumentPictureRequest = { documentId: string; appearance: DocumentAppearance };
type ActionEnvelope = { kind: "document-workspace-action"; version: 1; appId: string; userId: string; tool: PlutusDocToolName; arguments: Record<string, unknown>; title: string; summary: string; details: string[]; expiresAt: number; documentSources?: string[]; documentPictureRequest?: DocumentPictureRequest };

export class PlutusDocError extends Error {
  constructor(readonly code: "configuration" | "connection" | "authorization" | "input" | "provider" | "scope" | "rate") {
    super("Document workspace request could not be completed");
  }
}

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function boundedText(value: unknown, maximum = 2_000): string {
  return typeof value === "string" ? value.replace(CONTROL_CHARACTERS, "").trim().slice(0, maximum) : "";
}

function appId(): string {
  const value = process.env.TEABLE_APP_ID?.trim();
  if (!value || !PRODUCTION_ORIGINS[value]) throw new PlutusDocError("configuration");
  return value;
}

function sessionSecret(): string {
  const value = process.env.MCP_TOKEN_VAULT_KEY?.trim();
  if (!value || value.length < 32) throw new PlutusDocError("configuration");
  return value;
}

function registeredOrigin(value: string): string {
  let parsed: URL;
  try { parsed = new URL(value); } catch { throw new PlutusDocError("authorization"); }
  const origin = parsed.origin.toLowerCase();
  const allowed = PRODUCTION_ORIGINS[appId()].includes(origin) || SANDBOX_ORIGIN.test(origin);
  if (value.toLowerCase() !== origin || !allowed) throw new PlutusDocError("authorization");
  return origin;
}

function exactProviderUrl(value: unknown, path?: string): string {
  const raw = boundedText(value, 2_048);
  try {
    const url = new URL(raw);
    if (url.origin !== EXPECTED_ORIGIN || url.username || url.password || url.port || (path && url.pathname !== path)) throw new Error("unexpected endpoint");
    return url.toString();
  } catch { throw new PlutusDocError("provider"); }
}

function base64Url(value: ArrayBuffer | Uint8Array): string {
  return Buffer.from(value instanceof Uint8Array ? value : new Uint8Array(value)).toString("base64url");
}

async function encryptionKey(): Promise<CryptoKey> {
  const material = new TextEncoder().encode(`tll:document-workspace:v1:${appId()}:${sessionSecret()}`);
  const digest = await crypto.subtle.digest("SHA-256", material);
  return crypto.subtle.importKey("raw", digest, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function seal(value: JsonRecord): Promise<string> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const ciphertext = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await encryptionKey(), plaintext);
  return `${base64Url(iv)}.${base64Url(ciphertext)}`;
}

async function open(value: string): Promise<JsonRecord> {
  try {
    const [rawIv, rawCiphertext, extra] = value.split(".");
    if (!rawIv || !rawCiphertext || extra || value.length > 64_000) throw new Error("invalid envelope");
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(rawIv, "base64url") }, await encryptionKey(), Buffer.from(rawCiphertext, "base64url"));
    const parsed = JSON.parse(new TextDecoder().decode(plaintext)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid payload");
    return parsed as JsonRecord;
  } catch { throw new PlutusDocError("authorization"); }
}

function randomValue(bytes = 32): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function pkceChallenge(verifier: string): Promise<string> {
  return base64Url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
}

function connectionCookieOptions(embedded = false) {
  return { httpOnly: true, secure: true, path: "/", maxAge: CONNECTION_MAX_AGE, ...(embedded ? { sameSite: "none" as const, partitioned: true } : { sameSite: "lax" as const }) };
}

async function readBoundedBody(response: Response, maximum: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0; let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maximum) { await reader.cancel(); throw new PlutusDocError("provider"); }
      body += decoder.decode(value, { stream: true });
    }
    return body + decoder.decode();
  } finally { reader.releaseLock(); }
}

function parseJson(value: string): unknown | null {
  try { return JSON.parse(value) as unknown; } catch { return null; }
}

function parseRecord(value: string): JsonRecord | null {
  const parsed = parseJson(value);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as JsonRecord : null;
}

async function fetchMetadata(url: string): Promise<JsonRecord> {
  let response: Response;
  try {
    response = await fetch(url, { method: "GET", headers: { Accept: "application/json" }, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(12_000) });
  } catch { throw new PlutusDocError("provider"); }
  const payload = parseRecord(await readBoundedBody(response, MAX_OAUTH_RESPONSE_BYTES));
  if (!response.ok || !payload) throw new PlutusDocError("provider");
  return payload;
}

async function authorizationMetadata(): Promise<AuthorizationMetadata> {
  const resource = await fetchMetadata(RESOURCE_METADATA_URL);
  if (exactProviderUrl(resource.resource, "/api/mcp") !== MCP_URL) throw new PlutusDocError("provider");
  const servers = Array.isArray(resource.authorization_servers) ? resource.authorization_servers : [];
  if (!servers.some(value => exactProviderUrl(value) === `${EXPECTED_ORIGIN}/`)) throw new PlutusDocError("provider");
  const metadata = await fetchMetadata(AUTHORIZATION_METADATA_URL);
  if (exactProviderUrl(metadata.issuer) !== `${EXPECTED_ORIGIN}/`) throw new PlutusDocError("provider");
  const supported = Array.isArray(metadata.scopes_supported) ? metadata.scopes_supported.map(value => boundedText(value, 100)) : [];
  if (!REQUESTED_SCOPES.every(scope => supported.includes(scope))) throw new PlutusDocError("scope");
  return {
    authorizationEndpoint: exactProviderUrl(metadata.authorization_endpoint, "/oauth/authorize"),
    tokenEndpoint: exactProviderUrl(metadata.token_endpoint, "/oauth/token"),
    registrationEndpoint: exactProviderUrl(metadata.registration_endpoint, "/oauth/register"),
    revocationEndpoint: exactProviderUrl(metadata.revocation_endpoint, "/oauth/revoke"),
  };
}

async function registerOAuthClient(redirectUri: string, metadata: AuthorizationMetadata): Promise<string> {
  let response: Response;
  try {
    response = await fetch(metadata.registrationEndpoint, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({ client_name: "TraceGrid TraceGrid Assistant", redirect_uris: [redirectUri], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", scope: REQUESTED_SCOPES.join(" ") }),
      cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(12_000),
    });
  } catch { throw new PlutusDocError("provider"); }
  const payload = parseRecord(await readBoundedBody(response, MAX_OAUTH_RESPONSE_BYTES));
  const clientId = boundedText(payload?.client_id, 1_000);
  if (!response.ok || !clientId) throw new PlutusDocError("provider");
  return clientId;
}

function grantedScopes(value: unknown): string[] {
  if (value !== undefined && typeof value !== "string") throw new PlutusDocError("authorization");
  return (boundedText(value, 2_000) || REQUESTED_SCOPES.join(" ")).split(/\s+/).filter(Boolean).slice(0, 32);
}

async function tokenRequest(metadata: AuthorizationMetadata, body: URLSearchParams): Promise<OAuthTokens> {
  let response: Response;
  try {
    response = await fetch(metadata.tokenEndpoint, { method: "POST", headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" }, body, cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(15_000) });
  } catch { throw new PlutusDocError("provider"); }
  const payload = parseRecord(await readBoundedBody(response, MAX_OAUTH_RESPONSE_BYTES));
  if (!response.ok || !payload) throw new PlutusDocError(response.status === 400 || response.status === 401 ? "connection" : "provider");
  const accessToken = boundedText(payload.access_token, 16_000);
  const refreshToken = boundedText(payload.refresh_token, 16_000);
  const tokenType = boundedText(payload.token_type, 32);
  const rawExpiresIn = Number(payload.expires_in);
  const expiresIn = Number.isFinite(rawExpiresIn) ? Math.min(86_400, Math.max(60, Math.trunc(rawExpiresIn))) : 3_600;
  const scope = grantedScopes(payload.scope);
  if (!accessToken || (tokenType && tokenType.toLowerCase() !== "bearer") || !READ_SCOPES.every(item => scope.includes(item))) throw new PlutusDocError("authorization");
  return { accessToken, refreshToken, tokenType: "Bearer", scope, accessExpiresAt: Date.now() + expiresIn * 1_000 };
}

export async function createPlutusDocAuthorizationLaunch(userId: string, requestedOrigin: string, embedded: boolean): Promise<string> {
  const origin = registeredOrigin(requestedOrigin);
  const boundedUserId = boundedText(userId, 256);
  if (!boundedUserId) throw new PlutusDocError("authorization");
  return seal({ kind: "document-workspace-launch", version: 1, appId: appId(), userId: boundedUserId, origin, embedded, expiresAt: Date.now() + AUTHORIZATION_LAUNCH_TTL });
}

export async function beginPlutusDocAuthorization(encryptedLaunch: string): Promise<string> {
  const launch = await open(encryptedLaunch) as Partial<AuthorizationLaunch>;
  if (launch.kind !== "document-workspace-launch" || launch.version !== 1 || launch.appId !== appId() || typeof launch.userId !== "string" || !launch.userId || typeof launch.origin !== "string" || launch.origin !== registeredOrigin(launch.origin) || typeof launch.embedded !== "boolean" || typeof launch.expiresAt !== "number" || launch.expiresAt < Date.now() || launch.expiresAt > Date.now() + AUTHORIZATION_LAUNCH_TTL) throw new PlutusDocError("authorization");
  const metadata = await authorizationMetadata();
  const verifier = randomValue(48);
  const redirectUri = `${launch.origin}/auth/document-workspace/callback`;
  const clientId = await registerOAuthClient(redirectUri, metadata);
  const state = await seal({ kind: "document-workspace-oauth", version: 1, appId: appId(), userId: launch.userId, origin: launch.origin, redirectUri, clientId, verifier, embedded: launch.embedded, expiresAt: Date.now() + OAUTH_STATE_TTL });
  const authorize = new URL(metadata.authorizationEndpoint);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("client_id", clientId);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("scope", REQUESTED_SCOPES.join(" "));
  authorize.searchParams.set("resource", MCP_URL);
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("code_challenge", await pkceChallenge(verifier));
  authorize.searchParams.set("code_challenge_method", "S256");
  return authorize.toString();
}

export async function completePlutusDocOAuthCallback(input: { code: string; state: string; origin: string }): Promise<{ relay: string; targetOrigin: string }> {
  const flow = await open(input.state) as Partial<OAuthState>;
  const origin = registeredOrigin(input.origin);
  if (flow.kind !== "document-workspace-oauth" || flow.version !== 1 || flow.appId !== appId() || flow.origin !== origin || flow.redirectUri !== `${origin}/auth/document-workspace/callback` || typeof flow.userId !== "string" || !flow.userId || typeof flow.clientId !== "string" || !flow.clientId || typeof flow.verifier !== "string" || flow.verifier.length < 43 || typeof flow.embedded !== "boolean" || typeof flow.expiresAt !== "number" || flow.expiresAt < Date.now() || flow.expiresAt > Date.now() + OAUTH_STATE_TTL) throw new PlutusDocError("authorization");
  const code = boundedText(input.code, 4_096);
  if (!code) throw new PlutusDocError("authorization");
  const metadata = await authorizationMetadata();
  const tokens = await tokenRequest(metadata, new URLSearchParams({ grant_type: "authorization_code", code, client_id: flow.clientId, redirect_uri: flow.redirectUri, code_verifier: flow.verifier, resource: MCP_URL }));
  const relay = await seal({ kind: "document-workspace-relay", version: 1, appId: appId(), userId: flow.userId, clientId: flow.clientId, ...tokens, embedded: flow.embedded, expiresAt: Date.now() + RELAY_TTL });
  return { relay, targetOrigin: origin };
}

function connectionFrom(value: JsonRecord): PlutusDocConnection | null {
  const connection = value as Partial<PlutusDocConnection>;
  if (connection.kind !== "document-workspace-connection" || connection.version !== 1 || connection.appId !== appId() || typeof connection.userId !== "string" || !connection.userId || typeof connection.clientId !== "string" || !connection.clientId || typeof connection.accessToken !== "string" || !connection.accessToken || typeof connection.refreshToken !== "string" || connection.tokenType !== "Bearer" || !Array.isArray(connection.scope) || !READ_SCOPES.every(item => connection.scope?.includes(item)) || typeof connection.accessExpiresAt !== "number") return null;
  return connection as PlutusDocConnection;
}

function managedConnectionFrom(value: JsonRecord): ManagedPlutusDocConnection | null {
  const connection = value as Partial<ManagedPlutusDocConnection>;
  if (connection.kind !== "document-workspace-managed" || connection.version !== 1 || connection.appId !== appId() || typeof connection.authorizedBy !== "string" || !connection.authorizedBy || typeof connection.clientId !== "string" || !connection.clientId || typeof connection.accessToken !== "string" || !connection.accessToken || typeof connection.refreshToken !== "string" || connection.tokenType !== "Bearer" || !Array.isArray(connection.scope) || !READ_SCOPES.every(item => connection.scope?.includes(item)) || typeof connection.accessExpiresAt !== "number") return null;
  return connection as ManagedPlutusDocConnection;
}

async function connectionForUser(userId: string): Promise<PlutusDocConnection | null> {
  const cookieStore = await cookies();
  const encrypted = cookieStore.get(CONNECTION_COOKIE)?.value;
  if (!encrypted) return null;
  try { const connection = connectionFrom(await open(encrypted)); return connection?.userId === userId ? connection : null; }
  catch { return null; }
}

async function clearLegacyConnectionCookie(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(CONNECTION_COOKIE, "", { ...connectionCookieOptions(), maxAge: 0 });
  cookieStore.set(CONNECTION_COOKIE, "", { ...connectionCookieOptions(true), maxAge: 0 });
}

async function writeManagedConnection(connection: ManagedPlutusDocConnection): Promise<void> {
  await saveManagedMcpConnection({
    key: MANAGED_CONNECTION_KEY,
    label: "Document Workspace",
    encryptedCredential: await seal(connection as unknown as JsonRecord),
    scopes: connection.scope,
    authorizedBy: connection.authorizedBy,
  });
}

async function managedConnection(): Promise<ManagedPlutusDocConnection | null> {
  const stored = await readManagedMcpConnection(MANAGED_CONNECTION_KEY);
  if (!stored) return null;
  try { return managedConnectionFrom(await open(stored.encryptedCredential)); }
  catch { return null; }
}

export async function provisionPlutusDocManagedConnection(userId: string, email: string): Promise<boolean> {
  if (await managedConnection()) return true;
  if (!(await isManagedMcpAdministrator(email))) return false;
  const legacy = await connectionForUser(userId);
  if (!legacy) return false;
  await writeManagedConnection({ kind: "document-workspace-managed", version: 1, appId: appId(), clientId: legacy.clientId, accessToken: legacy.accessToken, refreshToken: legacy.refreshToken, tokenType: "Bearer", scope: legacy.scope, accessExpiresAt: legacy.accessExpiresAt, authorizedBy: email.trim().toLowerCase() });
  await clearLegacyConnectionCookie();
  return true;
}

export async function completePlutusDocConnection(userId: string, email: string, encryptedRelay: string, embedded: boolean): Promise<void> {
  if (!(await isManagedMcpAdministrator(email))) throw new PlutusDocError("authorization");
  const relay = await open(encryptedRelay) as Partial<ConnectionRelay>;
  if (relay.kind !== "document-workspace-relay" || relay.version !== 1 || relay.appId !== appId() || relay.userId !== userId || relay.embedded !== embedded || typeof relay.expiresAt !== "number" || relay.expiresAt < Date.now() || relay.expiresAt > Date.now() + RELAY_TTL || typeof relay.clientId !== "string" || !relay.clientId || typeof relay.accessToken !== "string" || !relay.accessToken || typeof relay.refreshToken !== "string" || relay.tokenType !== "Bearer" || !Array.isArray(relay.scope) || !READ_SCOPES.every(item => relay.scope?.includes(item)) || typeof relay.accessExpiresAt !== "number") throw new PlutusDocError("authorization");
  await writeManagedConnection({ kind: "document-workspace-managed", version: 1, appId: appId(), clientId: relay.clientId, accessToken: relay.accessToken, refreshToken: relay.refreshToken, tokenType: "Bearer", scope: relay.scope.filter((item): item is string => typeof item === "string").slice(0, 32), accessExpiresAt: relay.accessExpiresAt, authorizedBy: email.trim().toLowerCase() });
  await clearLegacyConnectionCookie();
}

async function refreshConnection(connection: ManagedPlutusDocConnection): Promise<ManagedPlutusDocConnection> {
  if (!connection.refreshToken) throw new PlutusDocError("connection");
  const metadata = await authorizationMetadata();
  const tokens = await tokenRequest(metadata, new URLSearchParams({ grant_type: "refresh_token", refresh_token: connection.refreshToken, client_id: connection.clientId, scope: REQUESTED_SCOPES.join(" "), resource: MCP_URL }));
  const refreshed: ManagedPlutusDocConnection = { ...connection, ...tokens, refreshToken: tokens.refreshToken || connection.refreshToken };
  await writeManagedConnection(refreshed);
  return refreshed;
}

async function validConnection(forceRefresh = false): Promise<ManagedPlutusDocConnection> {
  const connection = await managedConnection();
  if (!connection) throw new PlutusDocError("connection");
  if (forceRefresh || connection.accessExpiresAt <= Date.now() + 60_000) return refreshConnection(connection);
  return connection;
}

export async function getPlutusDocConnectionStatus(userId: string, email: string): Promise<PlutusDocConnectionStatus> {
  let canManage = false;
  try {
    canManage = await isManagedMcpAdministrator(email);
    if (canManage) await provisionPlutusDocManagedConnection(userId, email);
    const connection = await validConnection();
    return { connected: true, state: "connected", scopes: connection.scope, managed: true, canManage };
  } catch (error) {
    return { connected: false, state: error instanceof PlutusDocError && (error.code === "provider" || error.code === "configuration") ? "unavailable" : "disconnected", scopes: [], managed: true, canManage };
  }
}

export async function disconnectPlutusDoc(email: string): Promise<void> {
  if (!(await isManagedMcpAdministrator(email))) throw new PlutusDocError("authorization");
  await revokeManagedMcpConnection(MANAGED_CONNECTION_KEY);
  await clearLegacyConnectionCookie();
}

function parseMcpEnvelope(body: string, contentType: string): JsonRecord {
  if (!contentType.toLowerCase().includes("text/event-stream")) {
    const parsed = parseRecord(body);
    if (!parsed) throw new PlutusDocError("provider");
    return parsed;
  }
  const messages: JsonRecord[] = [];
  for (const event of body.split(/\r?\n\r?\n/)) {
    const data = event.split(/\r?\n/).filter(line => line.startsWith("data:")).map(line => line.slice(5).trimStart()).join("\n").trim();
    if (!data || data === "[DONE]") continue;
    const parsed = parseRecord(data);
    if (parsed) messages.push(parsed);
  }
  const result = messages.findLast(message => "result" in message || "error" in message);
  if (!result) throw new PlutusDocError("provider");
  return result;
}

async function mcpPost(accessToken: string, payload: JsonRecord, sessionId = "", allowEmpty = false): Promise<{ envelope: JsonRecord; sessionId: string }> {
  let response: Response;
  try {
    response = await fetch(MCP_URL, { method: "POST", headers: { Accept: "application/json, text/event-stream", Authorization: `Bearer ${accessToken}`, "Content-Type": "application/json", "MCP-Protocol-Version": MCP_PROTOCOL_VERSION, ...(sessionId ? { "MCP-Session-Id": sessionId } : {}) }, body: JSON.stringify(payload), cache: "no-store", redirect: "manual", signal: AbortSignal.timeout(90_000) });
  } catch { throw new PlutusDocError("provider"); }
  if (response.status === 401) throw new PlutusDocError("connection");
  if (response.status === 403) throw new PlutusDocError("scope");
  if (response.status === 429) throw new PlutusDocError("rate");
  if (!response.ok) throw new PlutusDocError("provider");
  const body = await readBoundedBody(response, MAX_MCP_RESPONSE_BYTES);
  const nextSessionId = boundedText(response.headers.get("mcp-session-id"), 1_000) || sessionId;
  if (!body.trim() && allowEmpty) return { envelope: {}, sessionId: nextSessionId };
  return { envelope: parseMcpEnvelope(body, response.headers.get("content-type") || ""), sessionId: nextSessionId };
}

function mcpResult(envelope: JsonRecord): JsonRecord {
  if (envelope.error) {
    const message = JSON.stringify(envelope.error);
    if (/invalid_token|no authorization provided/i.test(message)) throw new PlutusDocError("connection");
    if (/insufficient_scope|missing_scope/i.test(message)) throw new PlutusDocError("scope");
    throw new PlutusDocError("provider");
  }
  const result = record(envelope.result);
  if (result.isError === true) {
    const message = JSON.stringify(result.content || result);
    if (/invalid_token|no authorization provided/i.test(message)) throw new PlutusDocError("connection");
    if (/insufficient_scope|missing_scope/i.test(message)) throw new PlutusDocError("scope");
    throw new PlutusDocError("provider");
  }
  return result;
}

function toolPayload(envelope: JsonRecord): unknown {
  const result = mcpResult(envelope);
  if (result.structuredContent && typeof result.structuredContent === "object") return result.structuredContent;
  const content = Array.isArray(result.content) ? result.content.slice(0, 32) : [];
  const texts: string[] = [];
  for (const item of content) {
    const part = record(item);
    if (part.type !== "text" || typeof part.text !== "string") continue;
    const parsed = parseJson(part.text);
    if (parsed !== null) return parsed;
    const text = boundedText(part.text, 80_000);
    if (text) texts.push(text);
  }
  if (texts.length) return { summary: texts.join("\n\n").slice(0, 80_000) };
  return {};
}

async function callWithToken(accessToken: string, tool: PlutusDocToolName, args: Record<string, unknown>): Promise<unknown> {
  const initialized = await mcpPost(accessToken, { jsonrpc: "2.0", id: randomUUID(), method: "initialize", params: { protocolVersion: MCP_PROTOCOL_VERSION, capabilities: {}, clientInfo: { name: "TraceGrid TraceGrid Assistant", version: "1.0.0" } } });
  mcpResult(initialized.envelope);
  await mcpPost(accessToken, { jsonrpc: "2.0", method: "notifications/initialized" }, initialized.sessionId, true);
  const called = await mcpPost(accessToken, { jsonrpc: "2.0", id: randomUUID(), method: "tools/call", params: { name: tool, arguments: args } }, initialized.sessionId);
  return toolPayload(called.envelope);
}

export async function callPlutusDocTool(input: { userId: string; embedded: boolean; tool: PlutusDocToolName; arguments: unknown }): Promise<unknown> {
  const args = parsePlutusDocArguments(input.tool, input.arguments);
  let connection = await validConnection();
  try { return await callWithToken(connection.accessToken, input.tool, args); }
  catch (error) {
    if (!(error instanceof PlutusDocError) || error.code !== "connection") throw error;
    connection = await validConnection(true);
    return callWithToken(connection.accessToken, input.tool, args);
  }
}

function documentCount(value: unknown): number {
  if (Array.isArray(value)) return value.length;
  const root = record(value);
  for (const key of ["documents", "items", "records", "results", "data"]) {
    const candidate = root[key];
    if (Array.isArray(candidate)) return candidate.length;
    const nested = record(candidate);
    for (const nestedKey of ["documents", "items", "records", "results"]) if (Array.isArray(nested[nestedKey])) return (nested[nestedKey] as unknown[]).length;
  }
  return 0;
}

export async function verifyPlutusDocConnection(userId: string, embedded: boolean): Promise<PlutusDocVerification> {
  const result = await callPlutusDocTool({ userId, embedded, tool: "document_list_documents", arguments: { pageSize: 1 } });
  return { authorized: true, listSucceeded: true, returnedDocuments: Math.min(1, documentCount(result)), verifiedAt: new Date().toISOString() };
}

function actionDetails(tool: PlutusDocToolName, args: Record<string, unknown>): string[] {
  const labels: Record<string, string> = { title: "Title", documentFormat: "Format", clientName: "Client", clientEmail: "Client email", documentId: "Document", recipientEmail: "Recipient", subject: "Subject", startsAt: "Starts", signerName: "Guest", signerEmail: "Guest email", meetingTitle: "Meeting", bookingId: "Booking", attendeeEmails: "Attendees", reason: "Reason", workspaceId: "Workspace" };
  return Object.entries(args).filter(([key, value]) => labels[key] && value !== undefined && value !== "").slice(0, 8).map(([key, value]) => `${labels[key]}: ${Array.isArray(value) ? value.join(", ") : String(value).slice(0, 300)}`);
}

export async function createPlutusDocAction(input: { userId: string; tool: PlutusDocToolName; arguments: unknown; summary: string; documentSources?: string[]; documentPictureRequest?: DocumentPictureRequest }): Promise<ExecutiveAssistantAction> {
  if (!plutusDocToolRequiresConfirmation(input.tool)) throw new PlutusDocError("input");
  const args = parsePlutusDocArguments(input.tool, input.arguments);
  if (input.tool === "document_create_document" && !args.creationRequestId) args.creationRequestId = randomUUID();
  const title = plutusDocToolLabel(input.tool);
  const summary = boundedText(input.summary, 1_000) || title;
  const details = actionDetails(input.tool, args);
  const expiresAt = Date.now() + ACTION_TTL;
  const documentSources = input.documentSources?.filter(url => typeof url === "string" && /^https?:\/\//i.test(url) && url.length <= 2000).slice(0, 30);
  const pictureRequest = input.documentPictureRequest;
  const appearance = documentAppearance(pictureRequest?.appearance);
  const documentPictureRequest = input.tool === "document_create_document" && pictureRequest && /^[a-zA-Z0-9_-]{1,160}$/.test(pictureRequest.documentId) ? { documentId: pictureRequest.documentId, appearance: { ...appearance, logoDataUrl: undefined } } : undefined;
  if (documentPictureRequest?.appearance.includePictures) details.push("Include suitable executive illustrations during initial generation");
  const token = await seal({ kind: "document-workspace-action", version: 1, appId: appId(), userId: input.userId, tool: input.tool, arguments: args, title, summary, details, expiresAt, documentSources, documentPictureRequest });
  return { provider: "document-workspace", token, tool: input.tool, title, summary, details, ...(documentPictureRequest ? { creatingDocumentId: documentPictureRequest.documentId } : {}), destructive: plutusDocToolIsDestructive(input.tool), expiresAt: new Date(expiresAt).toISOString() };
}

export async function openPlutusDocAction(userId: string, token: string): Promise<ActionEnvelope> {
  const action = await open(token) as Partial<ActionEnvelope>;
  if (action.kind !== "document-workspace-action" || action.version !== 1 || action.appId !== appId() || action.userId !== userId || typeof action.tool !== "string" || typeof action.title !== "string" || typeof action.summary !== "string" || !Array.isArray(action.details) || typeof action.expiresAt !== "number" || action.expiresAt < Date.now() || action.expiresAt > Date.now() + ACTION_TTL) throw new PlutusDocError("authorization");
  const args = parsePlutusDocArguments(action.tool, action.arguments);
  return { ...action, arguments: args } as ActionEnvelope;
}

export function plutusDocNeedsReconnect(error: unknown): boolean {
  return error instanceof PlutusDocError && (error.code === "connection" || error.code === "authorization" || error.code === "scope");
}

export function plutusDocResultFingerprint(value: unknown): string {
  return createHash("sha256").update(JSON.stringify(value)).digest("hex").slice(0, 16);
}
