import { equiblesConnection, equiblesProtocolFailure, assertEquiblesProbe, assertEquiblesResult, EQUIBLES_PROBE } from '../equibles-provider';
import { WORLD_MONITOR_ACCOUNT_RESOURCE, worldMonitorConnection, worldMonitorProtocolFailure, assertWorldMonitorAccount, assertWorldMonitorResult } from '../worldmonitor-provider';
import { reviewedResearchProvider, redactResearchAccountData } from '../reviewed-research-mcp';
import { blitzReelsConnection, BLITZREELS_ACCOUNT_PROBE, BLITZREELS_PROBE_ARGUMENTS, mcpCatalogProvider } from '../blitzreels-provider';
import { providerAccountTool, PROVIDER_ACCOUNT_RULE } from '../provider-account-tools';
import { assertMediaOperation, constrainMediaTool } from '../media-mcp-policy';
import { scholarlyXml } from './scholarly-response';
import { researchApiProbe } from '../research-provider-contracts';
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { ErrorCode, McpError, type Tool as RawTool } from "@modelcontextprotocol/sdk/types.js";
import { RuntimeFailure, type AdapterResult, type Connection, type CredentialVault, type JsonObject, type ToolAdapter, type ToolDefinition, type ExecutionPermit } from "./contracts";
import { inSession, type McpSession, type SessionProgress } from "./mcp-sessions";
import { AjvJsonSchemaValidator } from "@modelcontextprotocol/sdk/validation/ajv";
import { compileInputContract, digest, toolIdentity, validateArguments } from "./validation";
import { createSafeTransport, type SafeTransport } from "./network";
import { deadline, sanitize, sanitizeInputSchema } from "./sanitize";
import { createDirectProviderTransport, directProviderConnection } from './direct-provider-transport';
import { keylessProvider, providerApiTools, providerDefinition, selectProviderTools } from '../provider-catalog';
import { NATIVE_FACT_CHECK, NATIVE_FACT_CHECK_PROBE } from '../native-fact-check';
import { PROVIDER_APP_BLOCK, providerAppToolBlocked } from '../result-access';
import { reviewedPublicPageRead } from '../source-retrieval/public-read-contract';

/** `timeoutMs` bounds each request the transport sends; without it, the transport's own default applies. */
type TransportFactory = (connection: Connection, headers: Record<string, string>, timeoutMs?: number) => SafeTransport;
/**
 * An MCP tool call's own limit: the 30-second call budget every tool call gets from its dispatch check (`CALL_BUDGET_MS`).
 * Each request on a tool call's session may take as long, so the transport does not cut the call short.
 */
export const MCP_CALL_MS = 30000;
/**
 * The limit on one call's work on its session: reading the tool list when the step has not read it, the dispatch check, and
 * the call. It leaves the call its full `MCP_CALL_MS` after a list read and dispatch check that took up to 30 seconds.
 */
export const MCP_OPERATION_MS = 60000;
type ResultChecks = { beforeCall(name: string): void; afterCall(name: string, result: { structuredContent?: unknown; isError?: unknown }): void };
/**
 * The checks an MCP SDK client applies to a tool call after it has read the tool list itself, built from the last page of a
 * list another session read: a task-only tool is refused before sending, and a tool with an output schema must return
 * structured content that matches it. The messages and error codes are the SDK's, so the failures map the same way.
 */
function resultChecks(tools: readonly RawTool[]): ResultChecks {
  // A fresh validator for each list, as each SDK client has its own, so a schema that kept its $id but changed is compiled again.
  const outputValidator = new AjvJsonSchemaValidator();
  const validators = new Map(tools.filter(tool => tool.outputSchema).map(tool => [tool.name, outputValidator.getValidator(tool.outputSchema as never)]));
  const taskOnly = new Set(tools.filter(tool => tool.execution?.taskSupport === 'required').map(tool => tool.name));
  return {
    beforeCall(name) { if (taskOnly.has(name)) throw new McpError(ErrorCode.InvalidRequest, `Tool "${name}" requires task-based execution. Use client.experimental.tasks.callToolStream() instead.`); },
    afterCall(name, result) {
      const validate = validators.get(name);
      if (!validate) return;
      if (!result.structuredContent && !result.isError) throw new McpError(ErrorCode.InvalidRequest, `Tool ${name} has an output schema but did not return structured content`);
      if (!result.structuredContent) return;
      let outcome: { valid: boolean; errorMessage?: string };
      try { outcome = validate(result.structuredContent); }
      catch (error) { throw new McpError(ErrorCode.InvalidParams, `Failed to validate structured content: ${error instanceof Error ? error.message : String(error)}`); }
      if (!outcome.valid) throw new McpError(ErrorCode.InvalidParams, `Structured content does not match the tool's output schema: ${outcome.errorMessage}`);
    },
  };
}
export type VerifiedProviderTool = { catalogKey: string; toolSlug: string; provider: string; inputSchema: JsonObject; effect: "read" | "write"; safeCapabilityProbe: boolean };
export type ManagedCall = (alias: string, input: { toolSlug: string; arguments: JsonObject }) => Promise<{ data: unknown; error: string | null; logId?: string }>;

async function renderableBytes(response: Response, mediaType: string, secrets:string[]) {
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.byteLength > 2 * 1024 * 1024 || secrets.some(secret=>secret&&Buffer.from(bytes).includes(Buffer.from(secret)))) throw new RuntimeFailure('provider_error', 'The provider response was withheld.', 502);
  return { mediaType, encoding: 'base64', body: Buffer.from(bytes).toString('base64') };
}
function assertSuccessfulResponse(value: unknown, reference?: string) {
  const data = value as { successful?: boolean; success?: boolean; isError?: boolean; error?: unknown; status?: string } | null;
  if (data?.successful === false || data?.success === false || data?.isError === true || data?.error || ["error", "failed", "failure"].includes(data?.status?.toLowerCase?.() ?? "")) throw new RuntimeFailure("provider_error", "The provider returned an explicit operation failure.", 502, reference);
}

export function createAdapters(options: {
  vault: CredentialVault; allowedOrigins: readonly string[] | (() => Promise<readonly string[]>); providerCatalog: readonly VerifiedProviderTool[]; managedCall: ManagedCall;
  /** Injection is only available to server composition/tests, never an HTTP request. */
  transportFactory?: TransportFactory;
}): Record<"mcp" | "api" | "managed", ToolAdapter> {
  const approvedOrigins = async () => typeof options.allowedOrigins === 'function' ? await options.allowedOrigins() : options.allowedOrigins;
  const transportFor = options.transportFactory ?? (async (connection: Connection, headers: Record<string, string>, timeoutMs?: number) => {
    const origins=typeof options.allowedOrigins==='function'?await options.allowedOrigins():options.allowedOrigins;
    return connection.credential.kind==='worker'?createDirectProviderTransport(connection,headers,origins):createSafeTransport(connection.endpoint,origins,headers,timeoutMs);
  });
  /** The connection an MCP call uses, after its transport and credential settings are checked. */
  function mcpConnection(connection: Connection): Connection {
    connection=directProviderConnection(connection);
    if (connection.transport !== "streamable-http") throw new RuntimeFailure("unsupported_transport", "Use a remote MCP Streamable HTTP server URL.");
    if (!['oauth', 'worker'].includes(connection.credential.kind) || !('alias' in connection.credential) || !('audience' in connection.credential) || connection.credential.alias !== connection.id || connection.credential.audience !== connection.endpoint) throw new RuntimeFailure("authentication_required", "Configure this MCP server with its URL and OAuth access token.", 401);
    return connection;
  }
  /** What an MCP error means for the call: a timeout stays uncertain; an authentication or output-schema rejection is definite. */
  function mcpFailure(connection: Connection, error: unknown, signal?: AbortSignal): RuntimeFailure {
    if (error instanceof RuntimeFailure) return error;
    if (equiblesConnection(connection)) { const failure = equiblesProtocolFailure(error); if (failure) return failure; }
    if (worldMonitorConnection(connection)) { const failure = worldMonitorProtocolFailure(error); if (failure) return failure; }
    const status = error && typeof error === "object" && "code" in error ? error.code : undefined;
    if (signal?.aborted || status === -32001 || (error instanceof Error && /abort|timeout/i.test(error.name))) return new RuntimeFailure("timeout", "The MCP operation timed out. Reconcile its outcome before retrying.", 504);
    // The SDK checks structured results against the tool's declared output schema. A provider whose output breaks its
    // own schema has answered, so this is a definite provider failure the mission can route around, not a lost call.
    if (status === ErrorCode.InvalidParams && error instanceof Error && /output schema/i.test(error.message)) return new RuntimeFailure("provider_error", "The provider returned a result that does not match its own declared output schema, so TraceGrid did not accept it. The task was not successful.", 502);
    if (status === 401 || status === 403) return new RuntimeFailure("authentication_required", connection.credential.kind === 'worker' ? keylessProvider(connection.credential.provider) ? 'This public MCP server now requires authentication. Its catalog entry must be reviewed before it can connect.' : 'The MCP provider rejected the TraceGrid secret or its permissions.' : "The MCP server rejected the OAuth access token or its permissions. Replace the token in connection settings and check its scopes.", 401);
    return new RuntimeFailure("mcp_error", "The MCP handshake or protocol operation failed. Check the Streamable HTTP endpoint, authentication, and tool support.", 502);
  }
  /** Opens an MCP session on a checked connection, whose requests may each take `requestMs`. The caller closes it. */
  async function openMcp(connection: Connection, signal?: AbortSignal, resolved?: Awaited<ReturnType<CredentialVault['resolve']>>, requestMs?: number): Promise<McpSession> {
    const credential = resolved ?? await options.vault.resolve(connection.credential);
    const network = await transportFor(connection, credential.headers, requestMs);
    const client = new Client({ name: "TraceGrid", version: "1.0.0" }, { capabilities: {} });
    const transport = new StreamableHTTPClientTransport(new URL(connection.endpoint), {
      fetch: network.fetch,
      reconnectionOptions: { maxRetries: 0, initialReconnectionDelay: 1000, maxReconnectionDelay: 1000, reconnectionDelayGrowFactor: 1 },
    });
    client.onerror = () => { /* Errors are returned through the execution record, never logged with transport data. */ };
    const close = async () => { await client.close().catch(() => undefined); await network.close().catch(() => undefined); };
    try {
      await client.connect(transport, { timeout: 15000, signal });
      if (!client.getServerCapabilities()?.tools) throw new RuntimeFailure("tool_unavailable", "The MCP initialize response does not advertise tool capability.");
      return { client, secrets: credential.secretValues, close };
    } catch (error) {
      // The failure is read before closing, as before, so an abort that arrives during the close does not change it.
      const failure = mcpFailure(connection, error, signal);
      await close();
      throw failure;
    }
  }
  async function withMcp<T>(connection: Connection, operation: (client: Client, secrets: string[]) => Promise<T>, signal?: AbortSignal, operationMs = 30000, requestMs?: number): Promise<T> {
    connection=mcpConnection(connection);
    const session = await openMcp(connection, signal, undefined, requestMs);
    try {
      return await deadline(operation(session.client, session.secrets), operationMs);
    } catch (error) {
      throw mcpFailure(connection, error, signal);
    } finally {
      await session.close();
    }
  }
  /** `onPage` sees each page's raw tools, so a step can check results the way the SDK client that read the list would. */
  async function discover(client: Client, connection: Connection, secrets: string[], signal?: AbortSignal, onPage?: (tools: RawTool[]) => void): Promise<ToolDefinition[]> {
    const tools: ToolDefinition[] = [];
    const details = new Map<string, string>();
    const seen = new Set<string>();
    const names = new Set<string>();
    let cursor: string | undefined;
    let catalogBytes = 0;
    for (let page = 0; page < 20; page++) {
      const result = await client.listTools(cursor ? { cursor } : {}, { timeout: 25000, signal });
      onPage?.(result.tools);
      for (const tool of result.tools) {
        catalogBytes += Buffer.byteLength(JSON.stringify(tool));
        if (catalogBytes > 1024 * 1024 || tool.name.length > 128 || !tool.name.length) throw new RuntimeFailure("tool_unavailable", "The MCP catalog or tool identifiers exceed the supported bounds.");
        if (tools.length >= 500 || names.has(tool.name)) throw new RuntimeFailure("tool_unavailable", "The MCP tool catalog exceeds supported limits or contains duplicate names.");
        names.add(tool.name);
        if (sanitize(tool.name, secrets) !== tool.name) throw new RuntimeFailure("tool_unavailable", "The remote tool catalog contains credential data.");
        const inputSchema = sanitizeInputSchema(tool.inputSchema, secrets) as JsonObject;
        let available = digest(inputSchema) === digest(tool.inputSchema);
        if ((equiblesConnection(connection) || reviewedResearchProvider(connection) === 'newzai') && (tool.annotations?.readOnlyHint !== true || tool.annotations?.destructiveHint === true)) available = false;
        try { compileInputContract(inputSchema); } catch { available = false; }
        if (providerAppToolBlocked(connection.providerId, tool.name, `${tool.title ?? ''} ${tool.description ?? ''}`)) available = false;
        const title = String(sanitize(tool.title ?? tool.name, secrets)).slice(0, 160);
        const detail = String(sanitize(tool.description ?? '', secrets)).slice(0, 500);
        if (detail) details.set(tool.name, detail);
        const accountTool = providerAccountTool({remoteName:tool.name,title,inputSchema}, String(sanitize(tool.description ?? '', secrets)));
        tools.push(constrainMediaTool(connection, { id: toolIdentity(connection.id, tool.name), connectionId: connection.id, connectionRevision: connection.revision, remoteName: tool.name, title, inputSchema, schemaDigest: digest(inputSchema), source: "mcp-discovery", effect: "unknown", approvedForHarmlessTest: false, available, ...(accountTool ? {administratorOnly:true} : {}) }));
      }
      if (!result.nextCursor) return selectProviderTools(mcpCatalogProvider(connection) ?? reviewedResearchProvider(connection), tools.map(item => ({ ...item, ...(details.get(item.remoteName) ? { detail: details.get(item.remoteName) } : {}) })));
      if (seen.has(result.nextCursor)) throw new RuntimeFailure("tool_unavailable", "The MCP server repeated a pagination cursor.");
      seen.add(result.nextCursor);
      cursor = result.nextCursor;
    }
    throw new RuntimeFailure("tool_unavailable", "The MCP catalog requires more than the supported 20 discovery pages.");
  }
  const mcp: ToolAdapter = {
    check: connection => withMcp(connection, async (client, secrets) => {
      const tools = await discover(client, connection, secrets);
      if (equiblesConnection(connection)) {
        const probe = tools.find(tool => tool.remoteName === EQUIBLES_PROBE && tool.available && tool.effect === 'read');
        if (!probe) throw new RuntimeFailure('tool_unavailable', 'Equibles did not expose its reviewed market-status check.', 409);
        validateArguments(probe.inputSchema, {});
        await options.vault.resolve(directProviderConnection(connection).credential);
        assertEquiblesProbe(await client.callTool({ name: EQUIBLES_PROBE, arguments: {} }, undefined, { timeout: 10000 }));
      }
      if (worldMonitorConnection(connection)) {
        if (!tools.some(tool => tool.available)) throw new RuntimeFailure('tool_unavailable', 'World Monitor did not expose any usable reviewed tools.', 409);
        await options.vault.resolve(directProviderConnection(connection).credential);
        // This exact quota-free account resource is available only through administrator connection checks.
        assertWorldMonitorAccount(await client.readResource({ uri: WORLD_MONITOR_ACCOUNT_RESOURCE }, { timeout: 10000 }));
      }
      if (blitzReelsConnection(connection)) {
        const probe = tools.find(tool => tool.remoteName === BLITZREELS_ACCOUNT_PROBE && tool.available && tool.administratorOnly && tool.effect === 'read');
        if (!probe) throw new RuntimeFailure('tool_unavailable', 'BlitzReels did not expose its reviewed workspace authorization check.', 409);
        validateArguments(probe.inputSchema, BLITZREELS_PROBE_ARGUMENTS);
        await options.vault.resolve(directProviderConnection(connection).credential);
        const result = await client.callTool({ name: BLITZREELS_ACCOUNT_PROBE, arguments: BLITZREELS_PROBE_ARGUMENTS }, undefined, { timeout: 10000 });
        if (result.isError || result._meta?.['mcp/www_authenticate']) throw new RuntimeFailure('authentication_required', 'BlitzReels requires a valid workspace-authorized OAuth access token. Its public catalog does not establish account access.', 401);
        const structured = result.structuredContent;
        assertSuccessfulResponse(structured);
        if (structured && typeof structured === 'object' && 'result' in structured) assertSuccessfulResponse(structured.result);
      }
      return { tools, server: { name: String(sanitize(client.getServerVersion()?.name, secrets)).slice(0, 100), version: String(sanitize(client.getServerVersion()?.version, secrets)).slice(0, 100) } };
    }),
    execute: async (connection, tool, args, permit) => {
      if (providerAccountTool(tool) && !permit.administrator) throw new RuntimeFailure('permission_denied', PROVIDER_ACCOUNT_RULE, 403);
      await assertMediaOperation(connection, tool, args);
      const definition = providerDefinition(mcpCatalogProvider(connection) ?? reviewedResearchProvider(connection) ?? '');
      if (definition?.blockedRemoteNames?.includes(tool.remoteName)) throw new RuntimeFailure('tool_unavailable', 'This provider tool is not registered in TraceGrid.', 409);
      if (definition?.blockedArguments?.some(name => Object.hasOwn(args, name))) throw new RuntimeFailure('invalid_arguments', 'This provider argument could redirect the request or its credential and is refused.', 400);
      // `listed` is the server's current contract, read for this call or once for the step; a stale schema may not silently authorize a
      // changed tool. A step's list also carries the result checks the SDK client applies after reading the list itself.
      const call = async (client: Client, secrets: string[], listed: () => Promise<{ tools: ToolDefinition[]; checks?: ResultChecks }>, progress: SessionProgress = {}): Promise<AdapterResult> => {
        const { tools, checks } = await listed();
        const allowed = definition?.allowedRemoteNames;
        if (providerAppToolBlocked(connection.providerId, tool.remoteName, tool.title)) throw new RuntimeFailure('tool_unavailable', PROVIDER_APP_BLOCK, 409);
        if (allowed && !allowed.includes(tool.remoteName)) throw new RuntimeFailure('tool_unavailable', 'This integration only runs its reviewed tools.', 409);
        const actual = selectProviderTools(mcpCatalogProvider(connection) ?? reviewedResearchProvider(connection), tools).find(item => item.remoteName === tool.remoteName);
        if (actual && providerAccountTool(actual) && !permit.administrator) throw new RuntimeFailure('permission_denied', PROVIDER_ACCOUNT_RULE, 403);
        const reviewedUpdate = actual && reviewedPublicPageRead(connection,tool,args) && reviewedPublicPageRead(connection,actual,args);
        if (!actual?.available || actual.id !== tool.id || actual.schemaDigest !== tool.schemaDigest && !reviewedUpdate) throw new RuntimeFailure("tool_unavailable", "The discovered tool or its schema changed. Review the tool and grant it again.");
        validateArguments(actual.inputSchema, args);
        // Discovery may take time; re-check both the app credential and task grant at dispatch.
        await options.vault.resolve(directProviderConnection(connection).credential);
        await permit.beforeDispatch();
        // A call its step already gave up on must not send once its dispatch check returns.
        if (progress.stopped) throw new RuntimeFailure("timeout", "The MCP operation stopped before the tool call was sent.", 504);
        checks?.beforeCall(tool.remoteName);
        progress.sent = true;
        const result = await client.callTool({ name: tool.remoteName, arguments: args }, undefined, { timeout: MCP_CALL_MS, signal: permit.signal });
        progress.answered = true;
        checks?.afterCall(tool.remoteName, result as { structuredContent?: unknown; isError?: unknown });
        if (equiblesConnection(connection)) assertEquiblesResult(result);
        if (worldMonitorConnection(connection)) assertWorldMonitorResult(result);
        if (result.isError) throw new RuntimeFailure("mcp_error", "The MCP tool returned isError=true. The task was not successful.", 502);
        return { data: redactResearchAccountData(connection, result, permit.administrator === true), secretValues: secrets, executedSchemaDigest: actual.schemaDigest, ...(providerAccountTool(actual) ? {administratorOnly:true as const} : {}) };
      };
      const sessions = permit.mcpSessions;
      if (!sessions) return withMcp(connection, (client, secrets) => call(client, secrets, async () => ({ tools: await discover(client, connection, secrets, permit.signal) })), permit.signal, MCP_OPERATION_MS, MCP_CALL_MS);
      // Within a step: the connection's tool list is read once, and a session another call finished with is reused.
      const checked = mcpConnection(connection);
      const credential = await options.vault.resolve(checked.credential);
      const key = `${checked.id}\u0000${checked.revision}\u0000${digest(credential.headers)}`;
      const read = async (client: Client, secrets: string[]) => { let last: RawTool[] = []; const tools = await discover(client, connection, secrets, permit.signal, page => { last = page; }); return { tools, checks: resultChecks(last) }; };
      try {
        return await inSession(sessions, key, () => openMcp(checked, permit.signal, credential, MCP_CALL_MS), (session, progress) => call(session.client, session.secrets, () =>
          sessions.tools(key, () => read(session.client, session.secrets))
            // Another call's read failed or was cut off; this call reads the list itself, as it would without the step's sessions.
            .catch(error => { if (permit.signal.aborted) throw error; return read(session.client, session.secrets); }), progress), MCP_OPERATION_MS);
      } catch (error) {
        throw mcpFailure(checked, error, permit.signal);
      }
    },
  };

  async function apiCall(connection: Connection, tool: ToolDefinition, args: JsonObject, permit?: ExecutionPermit): Promise<AdapterResult> {
    if (permit && providerAccountTool(tool) && !permit.administrator) throw new RuntimeFailure('permission_denied', PROVIDER_ACCOUNT_RULE, 403);
    if (connection.transport !== "https-json" || !tool.api) throw new RuntimeFailure("tool_unavailable", "This API tool does not have a registered HTTPS operation.");
    if (connection.credential.kind === 'worker') {
      const declared = providerApiTools(connection.credential.provider).find(item => item.remoteName === tool.remoteName);
      if (!declared || declared.available === false || declared.effect !== tool.effect || declared.approvedForHarmlessTest !== tool.approvedForHarmlessTest || digest(declared.inputSchema) !== tool.schemaDigest || digest(tool.inputSchema) !== tool.schemaDigest || digest(declared.api) !== digest(tool.api)) throw new RuntimeFailure('tool_unavailable', 'The operation must match its reviewed provider contract.', 409);
    }
    validateArguments(tool.inputSchema, args);
    if (!tool.api.path.startsWith("/") || tool.api.path.startsWith("//") || tool.api.path.includes("?") || tool.api.path.includes("#")) throw new RuntimeFailure("destination_blocked", "API tool paths must be fixed local paths without embedded query parameters.");
    let path = tool.api.path;
    const bodyArgs = { ...args };
    for (const key of tool.api.pathKeys ?? []) {
      const value = args[key];
      if (connection.credential.kind !== 'worker' || typeof value !== 'string' || !/^[A-Za-z0-9_-]{1,200}$/.test(value) || !path.includes(`{${key}}`)) throw new RuntimeFailure('invalid_arguments', 'Use a provider record ID for this operation.', 400);
      path = path.replace(`{${key}}`, encodeURIComponent(value)); delete bodyArgs[key];
    }
    if (/[{}]/.test(path)) throw new RuntimeFailure('invalid_arguments', 'A provider record ID is missing.', 400);
    const url = new URL(path, connection.endpoint);
    if (url.origin !== new URL(connection.endpoint).origin) throw new RuntimeFailure("destination_blocked", "The tool cannot change the connection origin.");
    for (const key of tool.api.queryKeys) if (args[key] !== undefined) {
      if(connection.providerId==='brave-search-api'&&Array.isArray(args[key])&&['goggles','result_filter'].includes(key)){
        const values=args[key] as string[];if(key==='goggles')for(const value of values)url.searchParams.append(key,value);else url.searchParams.set(key,values.join(','));continue;
      }
      if (typeof args[key] === "object") throw new RuntimeFailure("invalid_arguments", "Registered query arguments must be scalar values.", 400);
      url.searchParams.set(tool.api.queryNames?.[key] ?? key, String(args[key]));
    }
    if (["GET", "HEAD"].includes(tool.api.method) && tool.api.sendJsonBody) throw new RuntimeFailure("tool_unavailable", "Read-only API probes cannot send an unreviewed request body.");
    const credential = await options.vault.resolve(connection.credential);
    const network = await transportFor(connection, credential.headers);
    try {
      await permit?.beforeDispatch();
      const xmlProvider=connection.providerId==='arxiv-api'||connection.providerId==='springer-openaccess-api'&&tool.remoteName==='full-text';
      const accept=xmlProvider?'application/atom+xml, application/xml, text/xml':'application/json';
      const response = await network.fetch(url, { signal: permit?.signal, method: tool.api.method, headers: { Accept: accept, ...(tool.api.sendJsonBody ? { "Content-Type": "application/json" } : {}) }, body: tool.api.sendJsonBody ? JSON.stringify(bodyArgs) : undefined });
      const rawReference = response.headers.get("x-request-id") ?? response.headers.get("request-id");
      const externalRequestReference = rawReference ? String(sanitize(rawReference, credential.secretValues)).slice(0, 200) : undefined;
      if (response.status === 401 || response.status === 403) throw new RuntimeFailure("authentication_required", "The API rejected this app's credential or its scopes.", 401, externalRequestReference);
      if (!response.ok) throw new RuntimeFailure("provider_error", `The API operation returned HTTP ${response.status}.`, 502, externalRequestReference);
      const mediaType = (response.headers.get('content-type') ?? '').split(';')[0].trim().toLowerCase();
      let data = tool.api.method === "HEAD" ? { status: response.status }
        : xmlProvider ? scholarlyXml(connection.providerId!,await response.text())
        : mediaType.startsWith('image/') || mediaType === 'application/pdf' ? await renderableBytes(response, mediaType, credential.secretValues)
        : mediaType.startsWith('text/') ? { mediaType: 'text/plain', text: await response.text() }
        : await response.json();
      assertSuccessfulResponse(data, externalRequestReference);
      if(connection.providerId==='brave-search-api'){
        if(!data||typeof data!=='object'||(!Array.isArray(data.results)&&!data.web&&!data.query))throw new RuntimeFailure('provider_error','Brave did not return a search response.',502);
        const results=Array.isArray(data.results)?data.results:['web','news','videos','faq','discussions','locations','infobox'].flatMap(name=>Array.isArray(data[name]?.results)?data[name].results:[]);
        const places=tool.remoteName==='place-search'?['cities','countries','regions','neighborhoods','addresses','streets'].flatMap(name=>Array.isArray(data[name])?data[name].map((item:Record<string,unknown>)=>({...item,title:item.title??item.name})):[]):[];
        data={...data,recordType:'search-results',description:'Search results contain excerpts and metadata; full source content has not been retrieved.',results:[...results,...places]};
      }
      if(connection.providerId==='springer-meta-api'||connection.providerId==='springer-openaccess-api'){
        data=sanitize(data,credential.secretValues);
        if(!xmlProvider){
          if(!data||typeof data!=='object'||!('records' in data)||!Array.isArray(data.records))throw new RuntimeFailure('provider_error','The publisher did not return publication metadata.',502);
          data={...data,recordType:'publication-metadata',results:data.records.map((record:Record<string,unknown>)=>({...record,summary:record.abstract??''}))};
        }
      }
      return { data, secretValues: credential.secretValues, externalRequestReference };
    } finally { await network.close(); }
  }
  const api: ToolAdapter = {
    async check(connection, tools) {
      if(connection.providerId==='brave-search-api'){
        const tool=tools.find(item=>item.connectionId===connection.id&&item.available&&item.remoteName==='web-search');
        if(!tool)throw new RuntimeFailure('tool_unavailable','The reviewed Brave web search is unavailable.',409);
        await apiCall(connection,tool,{q:'Brave Search',count:1,text_decorations:false});return{tools};
      }
      if(connection.credential.kind==='worker'&&connection.providerId==='keenable-api'){
        const provider=providerDefinition('keenable-mcp')!;
        const probe:Connection={...connection,providerId:provider.id,kind:'mcp',transport:'streamable-http',endpoint:provider.endpoint,credential:{kind:'worker',alias:connection.id,audience:provider.endpoint,provider:provider.id}};
        await withMcp(probe,async(client,secrets)=>{const discovered=await discover(client,probe,secrets);if(!discovered.some(tool=>tool.available))throw new RuntimeFailure('tool_unavailable','No usable research tools were discovered.',409);});
        return{tools};
      }
      const researchProbe=researchApiProbe(connection.providerId??'');
      if(researchProbe){const tool=tools.find(item=>item.connectionId===connection.id&&item.available&&item.remoteName===researchProbe.name);if(!tool)throw new RuntimeFailure('tool_unavailable','The reviewed scholarly probe is unavailable.',409);await apiCall(connection,tool,researchProbe.arguments);return{tools};}
      if (connection.credential.kind === 'worker' && connection.credential.provider === 'rtrvr-api') {
        const credential = await options.vault.resolve(connection.credential);
        const origins = typeof options.allowedOrigins === 'function' ? await options.allowedOrigins() : options.allowedOrigins;
        const endpoint = providerDefinition('rtrvr-mcp')!.endpoint;
        const network = options.transportFactory ? await options.transportFactory({ ...connection, endpoint }, credential.headers) : createSafeTransport(endpoint, origins, credential.headers);
        try {
          const response = await network.fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ tool: 'get_current_credits', params: {} }) });
          if (response.status === 401 || response.status === 403) throw new RuntimeFailure('authentication_required', 'rtrvr rejected the app-granted credential.', 401);
          if (!response.ok) throw new RuntimeFailure('provider_error', 'The rtrvr account capability check failed.', 502);
          const result = await response.json(); assertSuccessfulResponse(result);
          if (result?.success !== true || !result.data) throw new RuntimeFailure('provider_error', 'rtrvr returned an unsupported account capability response.', 502);
          return { tools };
        } finally { await network.close(); }
      }
      if (connection.credential.kind === 'worker' && connection.credential.provider === NATIVE_FACT_CHECK.providerId) {
        const search = tools.find(tool => tool.connectionId === connection.id && tool.available && tool.remoteName === NATIVE_FACT_CHECK.remoteName);
        if (!search) throw new RuntimeFailure('tool_unavailable', 'Register the reviewed TraceGrid Fact Check search before checking this connection.');
        try { await apiCall(connection, search, { ...NATIVE_FACT_CHECK_PROBE }); } catch (error) {
          // The probe's arguments are fixed and valid, so Google's HTTP 400 here is its answer to an invalid key (API_KEY_INVALID).
          if (error instanceof RuntimeFailure && error.code === 'provider_error' && /HTTP 400\.$/.test(error.message)) throw new RuntimeFailure('authentication_required', 'The TraceGrid fact-check connection rejected its configured credential. Ask an administrator to update it.', 401, error.externalRequestReference);
          throw error;
        }
        return { tools };
      }
      const probe = tools.find(tool => tool.connectionId === connection.id && tool.available && tool.effect === "read" && tool.approvedForHarmlessTest && tool.api && ["GET", "HEAD"].includes(tool.api.method) && compileInputContract(tool.inputSchema)({}));
      if (!probe) throw new RuntimeFailure("tool_unavailable", "Register a reviewed, no-argument GET/HEAD capability probe before checking this API connection.");
      await apiCall(connection, probe, {});
      return { tools };
    },
    execute: apiCall,
  };
  function providerTool(connection: Connection, tool: ToolDefinition) {
    const verified = options.providerCatalog.find(item => item.catalogKey === tool.catalogKey && item.toolSlug === tool.remoteName && item.provider === (connection.credential.kind !== "none" ? connection.credential.provider : undefined));
    if (!verified || tool.source !== "verified-provider-catalog" || digest(verified.inputSchema) !== tool.schemaDigest) throw new RuntimeFailure("tool_unavailable", "This provider tool must be registered from a verified platform tool search. Arbitrary tool slugs cannot execute.");
    return verified;
  }
  async function managedExecute(connection: Connection, tool: ToolDefinition, args: JsonObject, permit?: ExecutionPermit): Promise<AdapterResult> {
    const verified = providerTool(connection, tool);
    validateArguments(verified.inputSchema, args);
    await options.vault.assertManagedGrant(connection.credential);
    if (connection.credential.kind !== "managed") throw new RuntimeFailure("authentication_required", "A managed app connection is required.", 401);
    await permit?.beforeDispatch();
    const response = await deadline(options.managedCall(connection.credential.alias, { toolSlug: verified.toolSlug, arguments: args }), 20000);
    if (response.error) throw new RuntimeFailure("provider_error", "The managed provider returned an explicit operation failure.", 502, response.logId);
    assertSuccessfulResponse(response.data, response.logId);
    return { data: response.data, externalRequestReference: response.logId };
  }
  const managed: ToolAdapter = {
    async check(connection) {
      const provider = connection.credential.kind === "managed" ? connection.credential.provider : undefined;
      const tools: ToolDefinition[] = options.providerCatalog.filter(item => item.provider === provider).map(item => ({
        id: toolIdentity(connection.id, item.toolSlug), connectionId: connection.id, connectionRevision: connection.revision,
        remoteName: item.toolSlug, title: item.toolSlug, inputSchema: item.inputSchema, schemaDigest: digest(item.inputSchema),
        catalogKey: item.catalogKey, source: "verified-provider-catalog", effect: item.effect, available: true,
        approvedForHarmlessTest: item.safeCapabilityProbe && item.effect === "read",
      }));
      const probe = tools.find(tool => {
        try { const verified = providerTool(connection, tool); return verified.safeCapabilityProbe && verified.effect === "read" && compileInputContract(verified.inputSchema)({}); } catch { return false; }
      });
      if (!probe) throw new RuntimeFailure("tool_unavailable", "A verified read-only provider capability probe is required. Select a provider and authorize it through Teable.");
      await managedExecute(connection, probe, {});
      return { tools };
    },
    execute: managedExecute,
  };
  return { mcp, api, managed };
}
