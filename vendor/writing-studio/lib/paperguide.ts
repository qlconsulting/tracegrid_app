import { studioFetch as fetch } from "@/lib/tracegrid/writing-studio/transport";
import "server-only";

import { isIP } from "node:net";
import { cookies } from "next/headers";
import type {
  PaperGuideAcademicResearch,
  PaperGuideApiSearchInput,
  PaperGuideApiSource,
  PaperGuideApiUsage,
  PaperGuideConnectionStatus,
  PaperGuideFieldOfStudy,
  PaperGuidePaper,
  PaperGuideResearchMode,
} from "@/vendor/writing-studio/lib/paperguide-types";

const AUTHORIZATION_URL = "https://api-auth.paperguide.ai/api/auth/mcp/authorize";
const REGISTRATION_URL = "https://api-auth.paperguide.ai/api/auth/mcp/register";
const TOKEN_URL = "https://api-auth.paperguide.ai/api/auth/mcp/token";
const MCP_URL = "https://mcp.paperguide.ai/mcp";
const API_BASE_URL = "https://api.paperguide.ai/v1";
const OAUTH_SCOPE = "openid profile email offline_access";
const CONNECTION_COOKIE = "__Host-tll_paperguide";
const CONNECTION_MAX_AGE = 30 * 24 * 60 * 60;
const OAUTH_STATE_TTL = 10 * 60 * 1000;
const RELAY_TTL = 5 * 60 * 1000;
const MAX_OAUTH_RESPONSE_BYTES = 64 * 1024;
const MAX_MCP_RESPONSE_BYTES = 512 * 1024;
const MAX_API_RESPONSE_BYTES = 1024 * 1024;
const MAX_USAGE_RESPONSE_BYTES = 64 * 1024;
const API_USAGE_CACHE_TTL = 5 * 60 * 1000;
const MAX_PAPERS = 20;
const APP_ID = "appbZgHbvZ5bQ0pmIeb";
const PRODUCTION_ORIGIN = "https://appbzghbvz5bq0pmieb.teable.app";
const SANDBOX_ORIGIN = /^https:\/\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}-3000\.sandbox\.teable\.ai$/;
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;
const INTERNAL_HOST_SUFFIXES = [".localhost", ".local", ".internal", ".test", ".example", ".invalid", ".onion"];
const SEARCH_TOOL_NAMES = new Set(["search", "searchpapers", "papersearch"]);
const API_SOURCES = new Set<PaperGuideApiSource>(["all", "arxiv", "pubmed", "semantic_scholar"]);
const FIELDS_OF_STUDY = new Set<PaperGuideFieldOfStudy>([
  "all",
  "computer_science",
  "medicine",
  "biology",
  "physics",
  "chemistry",
  "mathematics",
  "engineering",
  "economics",
  "psychology",
  "environmental_science",
]);
const API_RESULT_LIMITS = new Set([5, 10, 15, 20]);

type JsonRecord = Record<string, unknown>;

type OAuthState = {
  kind: "paperguide-oauth";
  version: 1;
  appId: string;
  userId: string;
  origin: string;
  redirectUri: string;
  clientId: string;
  verifier: string;
  expiresAt: number;
};

type ConnectionRelay = {
  kind: "paperguide-relay";
  version: 1;
  appId: string;
  userId: string;
  clientId: string;
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  scope: string[];
  accessExpiresAt: number;
  expiresAt: number;
};

type PaperGuideConnection = {
  kind: "paperguide-connection";
  version: 1;
  appId: string;
  userId: string;
  clientId: string;
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  scope: string[];
  accessExpiresAt: number;
};

type OAuthTokenResponse = {
  accessToken: string;
  refreshToken: string;
  tokenType: "Bearer";
  scope: string[];
  accessExpiresAt: number;
};

class PaperGuideError extends Error {
  constructor(readonly code: "configuration" | "connection" | "authorization" | "input" | "provider" | "quota") {
    super("PaperGuide request could not be completed");
  }
}

function record(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value) ? value as JsonRecord : {};
}

function boundedText(value: unknown, max = 2_000): string {
  return typeof value === "string" ? value.replace(CONTROL_CHARACTERS, "").trim().slice(0, max) : "";
}

function appId(): string {
  const value = process.env.TEABLE_APP_ID?.trim();
  if (value !== APP_ID) throw new PaperGuideError("configuration");
  return value;
}

function sessionSecret(): string {
  const value = process.env.MCP_TOKEN_VAULT_KEY?.trim();
  if (!value || value.length < 32) throw new PaperGuideError("configuration");
  return value;
}

function apiKey(): string {
  appId();
  const value = process.env.PAPER_GUIDE_API_KEY?.trim();
  if (!value || !/^pg_api_[A-Za-z0-9]{32,}$/.test(value)) throw new PaperGuideError("configuration");
  return value;
}

function registeredOrigin(value: string): string {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    throw new PaperGuideError("authorization");
  }
  const origin = parsed.origin.toLowerCase();
  if (value.toLowerCase() !== origin || (origin !== PRODUCTION_ORIGIN && !SANDBOX_ORIGIN.test(origin))) {
    throw new PaperGuideError("authorization");
  }
  return origin;
}

function base64Url(value: ArrayBuffer | Uint8Array): string {
  const bytes = value instanceof Uint8Array ? value : new Uint8Array(value);
  return Buffer.from(bytes).toString("base64url");
}

async function encryptionKey(): Promise<CryptoKey> {
  const material = new TextEncoder().encode(`tll:paperguide:v1:${appId()}:${sessionSecret()}`);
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
    if (!rawIv || !rawCiphertext || extra || value.length > 32_000) throw new Error("invalid envelope");
    const plaintext = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: Buffer.from(rawIv, "base64url") },
      await encryptionKey(),
      Buffer.from(rawCiphertext, "base64url"),
    );
    const parsed = JSON.parse(new TextDecoder().decode(plaintext)) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new Error("invalid payload");
    return parsed as JsonRecord;
  } catch {
    throw new PaperGuideError("authorization");
  }
}

function randomValue(bytes = 32): string {
  return base64Url(crypto.getRandomValues(new Uint8Array(bytes)));
}

async function pkceChallenge(verifier: string): Promise<string> {
  return base64Url(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier)));
}

function connectionCookieOptions(embedded = false) {
  return {
    httpOnly: true,
    secure: true,
    path: "/",
    maxAge: CONNECTION_MAX_AGE,
    ...(embedded
      ? { sameSite: "none" as const, partitioned: true }
      : { sameSite: "lax" as const }),
  };
}

async function readBoundedBody(response: Response, maximum: number): Promise<string> {
  if (!response.body) return "";
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0;
  let body = "";
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > maximum) {
        await reader.cancel();
        throw new PaperGuideError("provider");
      }
      body += decoder.decode(value, { stream: true });
    }
    return body + decoder.decode();
  } finally {
    reader.releaseLock();
  }
}

function parseJson(value: string): unknown | null {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return null;
  }
}

function parseRecord(value: string): JsonRecord | null {
  const parsed = parseJson(value);
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as JsonRecord : null;
}

async function paperGuideApiGet(path: "/search" | "/usage", parameters: URLSearchParams, maximum: number): Promise<JsonRecord> {
  const url = new URL(`${API_BASE_URL}${path}`);
  url.search = parameters.toString();
  let response: Response;
  try {
    response = await fetch(url, {
      method: "GET",
      headers: { Accept: "application/json", "x-api-key": apiKey() },
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(path === "/usage" ? 12_000 : 30_000),
    });
  } catch {
    throw new PaperGuideError("provider");
  }
  const payload = parseRecord(await readBoundedBody(response, maximum));
  if (response.status === 429) throw new PaperGuideError("quota");
  if (!response.ok || !payload) throw new PaperGuideError("provider");
  return payload;
}

async function registerOAuthClient(redirectUri: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(REGISTRATION_URL, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/json" },
      body: JSON.stringify({
        client_name: "TraceGrid Academic Research",
        redirect_uris: [redirectUri],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
        scope: OAUTH_SCOPE,
      }),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new PaperGuideError("provider");
  }
  const payload = parseRecord(await readBoundedBody(response, MAX_OAUTH_RESPONSE_BYTES));
  const clientId = boundedText(payload?.client_id, 1_000);
  if (!response.ok || !clientId) throw new PaperGuideError("provider");
  return clientId;
}

function grantedScopes(value: unknown): string[] {
  if (value !== undefined && typeof value !== "string") throw new PaperGuideError("authorization");
  const raw = boundedText(value, 1_000) || OAUTH_SCOPE;
  return raw.split(/\s+/).filter(Boolean).slice(0, 16);
}

async function tokenRequest(body: URLSearchParams): Promise<OAuthTokenResponse> {
  let response: Response;
  try {
    response = await fetch(TOKEN_URL, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body,
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(12_000),
    });
  } catch {
    throw new PaperGuideError("provider");
  }
  const payload = parseRecord(await readBoundedBody(response, MAX_OAUTH_RESPONSE_BYTES));
  if (!response.ok || !payload) {
    throw new PaperGuideError(response.status === 400 || response.status === 401 ? "connection" : "provider");
  }
  const accessToken = boundedText(payload.access_token, 12_000);
  const refreshToken = boundedText(payload.refresh_token, 12_000);
  const tokenType = boundedText(payload.token_type, 32);
  const rawExpiresIn = Number(payload.expires_in);
  const expiresIn = Number.isFinite(rawExpiresIn) ? Math.min(86_400, Math.max(60, Math.trunc(rawExpiresIn))) : 3_600;
  const scope = grantedScopes(payload.scope);
  if (!accessToken || (tokenType && tokenType.toLowerCase() !== "bearer") || !scope.includes("openid")) {
    throw new PaperGuideError("authorization");
  }
  return {
    accessToken,
    refreshToken,
    tokenType: "Bearer",
    scope,
    accessExpiresAt: Date.now() + expiresIn * 1_000,
  };
}

export async function beginPaperGuideConnection(userId: string, requestedOrigin: string): Promise<string> {
  const origin = registeredOrigin(requestedOrigin);
  const verifier = randomValue(48);
  const redirectUri = `${origin}/auth/paperguide/callback`;
  const oauthClientId = await registerOAuthClient(redirectUri);
  const state = await seal({
    kind: "paperguide-oauth",
    version: 1,
    appId: appId(),
    userId: boundedText(userId, 256),
    origin,
    redirectUri,
    clientId: oauthClientId,
    verifier,
    expiresAt: Date.now() + OAUTH_STATE_TTL,
  });
  const authorize = new URL(AUTHORIZATION_URL);
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("client_id", oauthClientId);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("scope", OAUTH_SCOPE);
  authorize.searchParams.set("resource", MCP_URL);
  authorize.searchParams.set("state", state);
  authorize.searchParams.set("code_challenge", await pkceChallenge(verifier));
  authorize.searchParams.set("code_challenge_method", "S256");
  return authorize.toString();
}

export async function completePaperGuideOAuthCallback(input: {
  code: string;
  state: string;
  origin: string;
}): Promise<{ relay: string; targetOrigin: string }> {
  const flow = await open(input.state) as Partial<OAuthState>;
  const origin = registeredOrigin(input.origin);
  if (
    flow.kind !== "paperguide-oauth"
    || flow.version !== 1
    || flow.appId !== appId()
    || flow.origin !== origin
    || flow.redirectUri !== `${origin}/auth/paperguide/callback`
    || typeof flow.userId !== "string"
    || !flow.userId
    || typeof flow.clientId !== "string"
    || !flow.clientId
    || flow.clientId.length > 1_000
    || typeof flow.verifier !== "string"
    || flow.verifier.length < 43
    || typeof flow.expiresAt !== "number"
    || flow.expiresAt < Date.now()
    || flow.expiresAt > Date.now() + OAUTH_STATE_TTL
  ) {
    throw new PaperGuideError("authorization");
  }
  const code = boundedText(input.code, 4_096);
  if (!code) throw new PaperGuideError("authorization");
  const tokens = await tokenRequest(new URLSearchParams({
    grant_type: "authorization_code",
    code,
    client_id: flow.clientId,
    redirect_uri: flow.redirectUri,
    code_verifier: flow.verifier,
    resource: MCP_URL,
  }));
  if (!tokens.refreshToken) throw new PaperGuideError("authorization");
  const relay = await seal({
    kind: "paperguide-relay",
    version: 1,
    appId: appId(),
    userId: flow.userId,
    clientId: flow.clientId,
    ...tokens,
    expiresAt: Date.now() + RELAY_TTL,
  });
  return { relay, targetOrigin: origin };
}

function connectionFrom(value: JsonRecord): PaperGuideConnection | null {
  const connection = value as Partial<PaperGuideConnection>;
  if (
    connection.kind !== "paperguide-connection"
    || connection.version !== 1
    || connection.appId !== appId()
    || typeof connection.userId !== "string"
    || !connection.userId
    || typeof connection.clientId !== "string"
    || !connection.clientId
    || connection.clientId.length > 1_000
    || typeof connection.accessToken !== "string"
    || !connection.accessToken
    || typeof connection.refreshToken !== "string"
    || !connection.refreshToken
    || connection.tokenType !== "Bearer"
    || !Array.isArray(connection.scope)
    || !connection.scope.includes("openid")
    || typeof connection.accessExpiresAt !== "number"
  ) return null;
  return connection as PaperGuideConnection;
}

async function writeConnection(connection: PaperGuideConnection, embedded: boolean): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(CONNECTION_COOKIE, await seal(connection as unknown as JsonRecord), connectionCookieOptions(embedded));
}

async function connectionForUser(userId: string): Promise<PaperGuideConnection | null> {
  const cookieStore = await cookies();
  const encrypted = cookieStore.get(CONNECTION_COOKIE)?.value;
  if (!encrypted) return null;
  try {
    const connection = connectionFrom(await open(encrypted));
    return connection?.userId === userId ? connection : null;
  } catch {
    return null;
  }
}

export async function completePaperGuideConnection(userId: string, encryptedRelay: string, embedded: boolean): Promise<void> {
  const relay = await open(encryptedRelay) as Partial<ConnectionRelay>;
  if (
    relay.kind !== "paperguide-relay"
    || relay.version !== 1
    || relay.appId !== appId()
    || relay.userId !== userId
    || typeof relay.expiresAt !== "number"
    || relay.expiresAt < Date.now()
    || relay.expiresAt > Date.now() + RELAY_TTL
    || typeof relay.clientId !== "string"
    || !relay.clientId
    || relay.clientId.length > 1_000
    || typeof relay.accessToken !== "string"
    || !relay.accessToken
    || typeof relay.refreshToken !== "string"
    || !relay.refreshToken
    || relay.tokenType !== "Bearer"
    || !Array.isArray(relay.scope)
    || !relay.scope.includes("openid")
    || typeof relay.accessExpiresAt !== "number"
  ) {
    throw new PaperGuideError("authorization");
  }
  await writeConnection({
    kind: "paperguide-connection",
    version: 1,
    appId: appId(),
    userId,
    clientId: relay.clientId,
    accessToken: relay.accessToken,
    refreshToken: relay.refreshToken,
    tokenType: "Bearer",
    scope: relay.scope.filter((item): item is string => typeof item === "string").slice(0, 16),
    accessExpiresAt: relay.accessExpiresAt,
  }, embedded);
}

async function refreshConnection(connection: PaperGuideConnection, embedded: boolean): Promise<PaperGuideConnection> {
  const tokens = await tokenRequest(new URLSearchParams({
    grant_type: "refresh_token",
    refresh_token: connection.refreshToken,
    client_id: connection.clientId,
    scope: OAUTH_SCOPE,
    resource: MCP_URL,
  }));
  const refreshed: PaperGuideConnection = {
    ...connection,
    accessToken: tokens.accessToken,
    refreshToken: tokens.refreshToken || connection.refreshToken,
    tokenType: "Bearer",
    scope: tokens.scope,
    accessExpiresAt: tokens.accessExpiresAt,
  };
  await writeConnection(refreshed, embedded);
  return refreshed;
}

async function validConnection(userId: string, embedded: boolean, forceRefresh = false): Promise<PaperGuideConnection> {
  const connection = await connectionForUser(userId);
  if (!connection) throw new PaperGuideError("connection");
  if (forceRefresh || connection.accessExpiresAt <= Date.now() + 60_000) {
    return refreshConnection(connection, embedded);
  }
  return connection;
}

export async function getPaperGuideConnectionStatus(userId: string, embedded: boolean): Promise<PaperGuideConnectionStatus> {
  try {
    await validConnection(userId, embedded);
    return { connected: true, state: "connected" };
  } catch (error) {
    return {
      connected: false,
      state: error instanceof PaperGuideError && (error.code === "provider" || error.code === "configuration") ? "unavailable" : "disconnected",
    };
  }
}

export async function disconnectPaperGuide(): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(CONNECTION_COOKIE, "", { ...connectionCookieOptions(), maxAge: 0 });
  cookieStore.set(CONNECTION_COOKIE, "", { ...connectionCookieOptions(true), maxAge: 0 });
}

function parseMcpEnvelope(body: string, contentType: string): JsonRecord {
  if (!contentType.toLowerCase().includes("text/event-stream")) {
    const parsed = parseRecord(body);
    if (!parsed) throw new PaperGuideError("provider");
    return parsed;
  }
  const messages: JsonRecord[] = [];
  for (const event of body.split(/\r?\n\r?\n/)) {
    const data = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith("data:"))
      .map((line) => line.slice(5).trimStart())
      .join("\n")
      .trim();
    if (!data || data === "[DONE]") continue;
    const parsed = parseRecord(data);
    if (parsed) messages.push(parsed);
  }
  const result = messages.findLast((message) => "result" in message || "error" in message);
  if (!result) throw new PaperGuideError("provider");
  return result;
}

async function mcpPost(accessToken: string, payload: JsonRecord, sessionId = "", allowEmpty = false): Promise<{ envelope: JsonRecord; sessionId: string }> {
  let response: Response;
  try {
    response = await fetch(MCP_URL, {
      method: "POST",
      headers: {
        Accept: "application/json, text/event-stream",
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
        "MCP-Protocol-Version": "2025-03-26",
        ...(sessionId ? { "MCP-Session-Id": sessionId } : {}),
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      redirect: "manual",
      signal: AbortSignal.timeout(90_000),
    });
  } catch {
    throw new PaperGuideError("provider");
  }
  if (response.status === 401) throw new PaperGuideError("connection");
  if (!response.ok) throw new PaperGuideError("provider");
  const body = await readBoundedBody(response, MAX_MCP_RESPONSE_BYTES);
  const nextSessionId = boundedText(response.headers.get("mcp-session-id"), 1_000) || sessionId;
  if (!body.trim() && allowEmpty) return { envelope: {}, sessionId: nextSessionId };
  return {
    envelope: parseMcpEnvelope(body, response.headers.get("content-type") || ""),
    sessionId: nextSessionId,
  };
}

function resultFrom(envelope: JsonRecord): JsonRecord {
  if (envelope.error) throw new PaperGuideError("provider");
  return record(envelope.result);
}

function normalizedToolName(value: unknown): string {
  return boundedText(value, 100).toLowerCase().replace(/[^a-z0-9]/g, "");
}

function academicSearchTool(envelope: JsonRecord): string {
  const tools = Array.isArray(resultFrom(envelope).tools) ? resultFrom(envelope).tools as unknown[] : [];
  for (const candidate of tools.slice(0, 32)) {
    const tool = record(candidate);
    const name = boundedText(tool.name, 100);
    if (!name || !SEARCH_TOOL_NAMES.has(normalizedToolName(name))) continue;
    const schema = record(tool.inputSchema ?? tool.input_schema);
    const properties = record(schema.properties);
    const querySchema = record(properties.query);
    const required = Array.isArray(schema.required) ? schema.required.filter((item): item is string => typeof item === "string") : [];
    if (!Object.keys(querySchema).length || (querySchema.type && querySchema.type !== "string")) continue;
    if (required.some((key) => key !== "query")) continue;
    return name;
  }
  throw new PaperGuideError("provider");
}

function toolPayload(envelope: JsonRecord): unknown {
  const result = resultFrom(envelope);
  if (result.isError === true) throw new PaperGuideError("provider");
  if (result.structuredContent && typeof result.structuredContent === "object") return result.structuredContent;
  const content = Array.isArray(result.content) ? result.content.slice(0, 12) : [];
  const textParts: string[] = [];
  for (const item of content) {
    const part = record(item);
    if (part.type !== "text" || typeof part.text !== "string") continue;
    const parsed = parseJson(part.text);
    if (parsed && typeof parsed === "object") return parsed;
    const text = boundedText(part.text, 8_000);
    if (text) textParts.push(text);
  }
  const summary = boundedText(textParts.join("\n\n"), 8_000);
  if (summary) return { summary };
  throw new PaperGuideError("provider");
}

async function callAcademicSearch(accessToken: string, query: string): Promise<unknown> {
  const initialized = await mcpPost(accessToken, {
    jsonrpc: "2.0",
    id: crypto.randomUUID(),
    method: "initialize",
    params: {
      protocolVersion: "2025-03-26",
      capabilities: {},
      clientInfo: { name: "TraceGrid Academic Research", version: "1.0.0" },
    },
  });
  resultFrom(initialized.envelope);
  await mcpPost(accessToken, {
    jsonrpc: "2.0",
    method: "notifications/initialized",
  }, initialized.sessionId, true);
  const listed = await mcpPost(accessToken, {
    jsonrpc: "2.0",
    id: crypto.randomUUID(),
    method: "tools/list",
    params: {},
  }, initialized.sessionId);
  const toolName = academicSearchTool(listed.envelope);
  const called = await mcpPost(accessToken, {
    jsonrpc: "2.0",
    id: crypto.randomUUID(),
    method: "tools/call",
    params: { name: toolName, arguments: { query } },
  }, listed.sessionId);
  return toolPayload(called.envelope);
}

function isNonGlobalIpv4(hostname: string): boolean {
  const parts = hostname.split(".").map(Number);
  if (parts.length !== 4 || parts.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return true;
  const [a, b, c] = parts;
  return a === 0
    || a === 10
    || a === 127
    || (a === 100 && b >= 64 && b <= 127)
    || (a === 169 && b === 254)
    || (a === 172 && b >= 16 && b <= 31)
    || (a === 192 && b === 0 && c === 0)
    || (a === 192 && b === 0 && c === 2)
    || (a === 192 && b === 168)
    || (a === 198 && (b === 18 || b === 19))
    || (a === 198 && b === 51 && c === 100)
    || (a === 203 && b === 0 && c === 113)
    || a >= 224;
}

function isNonGlobalIpv6(hostname: string): boolean {
  const normalized = hostname.replace(/^\[|\]$/g, "").toLowerCase();
  if (normalized.startsWith("::") || normalized.startsWith("0:0:0:0:0:ffff:")) return true;
  const [first = "", second = ""] = normalized.split(":");
  const firstHextet = Number.parseInt(first, 16);
  const secondHextet = Number.parseInt(second, 16);
  if (!Number.isFinite(firstHextet) || !Number.isFinite(secondHextet)) return true;
  return firstHextet < 0x2000
    || firstHextet > 0x3fff
    || (firstHextet === 0x2001 && secondHextet < 0x0200)
    || (firstHextet === 0x2001 && secondHextet === 0x0db8)
    || (firstHextet === 0x3fff && secondHextet < 0x1000);
}

function hasExplicitPort(raw: string): boolean {
  const authority = raw.replace(/^https?:\/\//i, "").split(/[/?#]/, 1)[0] || "";
  if (authority.startsWith("[")) return /^\[[^\]]+\]:\d+$/.test(authority);
  return /:\d+$/.test(authority);
}

function safePublicUrl(value: unknown): string {
  const raw = boundedText(value, 2_048);
  if (!raw || hasExplicitPort(raw)) return "";
  try {
    const url = new URL(raw);
    if ((url.protocol !== "http:" && url.protocol !== "https:") || url.username || url.password || url.port) return "";
    const hostname = url.hostname.toLowerCase().replace(/\.$/, "");
    if (!hostname || hostname === "localhost" || hostname === "paperguide.ai" || hostname.endsWith(".paperguide.ai") || INTERNAL_HOST_SUFFIXES.some((suffix) => hostname.endsWith(suffix))) return "";
    const unwrapped = hostname.replace(/^\[|\]$/g, "");
    const version = isIP(unwrapped);
    if (version === 0 && !hostname.includes(".")) return "";
    if ((version === 4 && isNonGlobalIpv4(unwrapped)) || (version === 6 && isNonGlobalIpv6(unwrapped))) return "";
    url.hash = "";
    return url.toString().slice(0, 2_048);
  } catch {
    return "";
  }
}

function rootsFor(value: unknown): JsonRecord[] {
  const roots: JsonRecord[] = [];
  const add = (candidate: unknown) => {
    const item = record(candidate);
    if (Object.keys(item).length > 0 && !roots.includes(item)) roots.push(item);
  };
  add(value);
  for (const key of ["data", "result", "output", "payload", "response"]) add(record(value)[key]);
  for (const current of [...roots]) {
    for (const key of ["data", "result", "output", "payload"]) add(current[key]);
  }
  return roots.slice(0, 12);
}

function firstText(roots: JsonRecord[], keys: string[], maximum: number): string {
  for (const root of roots) {
    for (const key of keys) {
      const value = boundedText(root[key], maximum)
        .replace(/\bPaperGuide\b/gi, "TraceGrid")
        .replace(/https?:\/\/[^\s]*paperguide\.ai[^\s]*/gi, "")
        .trim()
        .slice(0, maximum);
      if (value) return value;
    }
  }
  return "";
}

function authors(value: unknown): string[] {
  const values = Array.isArray(value) ? value.slice(0, 16) : typeof value === "string" ? value.split(/,|;|\band\b/i).slice(0, 16) : [];
  return values.flatMap((item) => {
    const name = typeof item === "string" ? boundedText(item, 160) : firstText([record(item)], ["name", "full_name", "fullName"], 160);
    return name ? [name] : [];
  }).slice(0, 12);
}

function nullableInteger(value: unknown, maximum = 1_000_000_000): number | null {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed >= 0 ? Math.min(maximum, Math.trunc(parsed)) : null;
}

function publicationYear(item: JsonRecord): number | null {
  const parsed = nullableInteger(item.publication_year ?? item.publicationYear ?? item.year, 9999);
  return parsed !== null && parsed >= 1600 && parsed <= new Date().getFullYear() + 2 ? parsed : null;
}

function paper(value: unknown): PaperGuidePaper | null {
  const item = record(value);
  const title = firstText([item], ["title", "paper_title", "name"], 500);
  const abstract = firstText([item], ["abstract", "tldr", "summary", "description"], 6_000);
  const url = safePublicUrl(item.url ?? item.link ?? item.paper_url ?? item.paperUrl ?? item.pdf_url ?? item.pdfUrl);
  if (!title && !abstract && !url) return null;
  const rawOpenAccess = item.is_open_access ?? item.isOpenAccess ?? item.open_access ?? item.openAccess;
  return {
    id: firstText([item], ["paper_id", "paperId", "id", "doi"], 300),
    title,
    abstract,
    authors: authors(item.authors ?? item.author_names ?? item.authorNames),
    journal: firstText([item], ["journal_name", "journalName", "journal", "venue"], 300),
    publicationYear: publicationYear(item),
    doi: firstText([item], ["doi", "DOI"], 300),
    url,
    citationCount: nullableInteger(item.citation_count ?? item.citationCount ?? item.citations),
    openAccess: typeof rawOpenAccess === "boolean" ? rawOpenAccess : null,
    source: firstText([item], ["source", "database"], 120),
    fieldOfStudy: firstText([item], ["field_of_study", "fieldOfStudy"], 160),
  };
}

function paperValues(value: unknown, roots: JsonRecord[]): unknown[] {
  if (Array.isArray(value)) return value.slice(0, 50);
  const values: unknown[] = [];
  for (const root of roots) {
    for (const key of ["papers", "results", "items", "records", "publications"]) {
      if (Array.isArray(root[key])) values.push(...(root[key] as unknown[]).slice(0, 50));
    }
  }
  return values.slice(0, 100);
}

function normalizeAcademicResearch(value: unknown, query: string, mode: PaperGuideResearchMode): PaperGuideAcademicResearch {
  const roots = rootsFor(value);
  if (roots.some((root) => root.ok === false || root.success === false)) throw new PaperGuideError("provider");
  const summary = firstText(roots, ["summary", "answer", "overview", "message"], 8_000);
  const papers: PaperGuidePaper[] = [];
  const seen = new Set<string>();
  for (const candidate of paperValues(value, roots)) {
    const normalized = paper(candidate);
    if (!normalized) continue;
    const key = normalized.id || normalized.doi || normalized.url || `${normalized.title}:${normalized.publicationYear ?? ""}`;
    if (!key || seen.has(key)) continue;
    seen.add(key);
    papers.push(normalized);
    if (papers.length >= MAX_PAPERS) break;
  }
  return {
    state: summary || papers.length ? "ready" : "empty",
    mode,
    query,
    summary,
    papers,
    requestedAt: new Date().toISOString(),
  };
}

let apiUsageCache: { value: PaperGuideApiUsage; expiresAt: number } | null = null;

function usageInteger(value: unknown, allowUnlimited = false): number | null {
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < (allowUnlimited ? -1 : 0)) return null;
  return Math.min(1_000_000_000, parsed);
}

export async function getPaperGuideApiUsage(forceRefresh = false): Promise<PaperGuideApiUsage> {
  if (!forceRefresh && apiUsageCache && apiUsageCache.expiresAt > Date.now()) return apiUsageCache.value;
  const payload = await paperGuideApiGet("/usage", new URLSearchParams(), MAX_USAGE_RESPONSE_BYTES);
  const value: PaperGuideApiUsage = {
    monthlyUsed: usageInteger(payload.monthly_used),
    monthlyQuota: usageInteger(payload.monthly_quota, true),
    rateLimitPerMinute: usageInteger(payload.rate_limit_per_minute ?? payload.rate_per_minute),
    checkedAt: new Date().toISOString(),
  };
  if (value.monthlyUsed === null && value.monthlyQuota === null && value.rateLimitPerMinute === null) {
    throw new PaperGuideError("provider");
  }
  apiUsageCache = { value, expiresAt: Date.now() + API_USAGE_CACHE_TTL };
  return value;
}

export async function searchPaperGuideApi(input: PaperGuideApiSearchInput): Promise<PaperGuideAcademicResearch> {
  const query = boundedText(input.query, 500);
  if (query.length < 2) throw new PaperGuideError("input");
  const source = input.source ?? "all";
  const fieldOfStudy = input.fieldOfStudy ?? "all";
  if (!API_SOURCES.has(source) || !FIELDS_OF_STUDY.has(fieldOfStudy)) throw new PaperGuideError("input");
  const limit = input.limit ?? 10;
  if (!API_RESULT_LIMITS.has(limit)) throw new PaperGuideError("input");
  let year: number | null = null;
  if (input.year !== undefined && input.year !== null) {
    year = Number(input.year);
    if (!Number.isInteger(year) || year < 1600 || year > new Date().getUTCFullYear() + 1) throw new PaperGuideError("input");
  }
  const parameters = new URLSearchParams({ query, limit: String(limit) });
  if (source !== "all") parameters.set("source", source);
  if (fieldOfStudy !== "all") parameters.set("field_of_study", fieldOfStudy);
  if (year !== null) parameters.set("year", String(year));
  const payload = await paperGuideApiGet("/search", parameters, MAX_API_RESPONSE_BYTES);
  apiUsageCache = null;
  return normalizeAcademicResearch(payload, query, "api");
}

export async function runPaperGuideAcademicResearch(input: {
  userId: string;
  query: string;
  embedded: boolean;
}): Promise<PaperGuideAcademicResearch> {
  const query = boundedText(input.query, 500);
  if (query.length < 2) throw new PaperGuideError("authorization");
  let connection = await validConnection(input.userId, input.embedded);
  let payload: unknown;
  try {
    payload = await callAcademicSearch(connection.accessToken, query);
  } catch (error) {
    if (!(error instanceof PaperGuideError) || error.code !== "connection") throw error;
    connection = await validConnection(input.userId, input.embedded, true);
    payload = await callAcademicSearch(connection.accessToken, query);
  }
  return normalizeAcademicResearch(payload, query, "mcp");
}

export function paperGuideNeedsReconnect(error: unknown): boolean {
  return error instanceof PaperGuideError && (error.code === "connection" || error.code === "authorization");
}

export function paperGuideApiLimitReached(error: unknown): boolean {
  return error instanceof PaperGuideError && error.code === "quota";
}
