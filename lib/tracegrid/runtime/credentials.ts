import "server-only";
import { z } from "zod";
import { getConfig } from "@/lib/request";
import { getConnectionToken } from "@/lib/credentials";
import { TRACEGRID_APP_ID } from "../access-policy";
import { RuntimeFailure, type Credential, type CredentialVault } from "./contracts";
import { aliasSchema } from "./validation";
import { deadline } from "./sanitize";
import { withApiCoordination } from './api-call';
import { createMcpTokenCipher, normalizeAccessToken } from "./mcp-token";
import { providerDefinition, directProviderAuth, keylessProvider, providerSecretAlias } from '../provider-catalog';

const bindingsSchema = z.object({ grants: z.array(z.object({ alias: z.string(), credentialType: z.enum(["secret", "connection"]), credential: z.object({ missing: z.boolean().optional() }).nullable().optional() }).passthrough()) });

export class TeableCredentialVault implements CredentialVault {
  private readonly mcpTokens = createMcpTokenCipher(() => process.env.MCP_TOKEN_VAULT_KEY);
  sealMcpToken(accessToken: string, connectionId: string, endpoint: string) {
    return this.mcpTokens.seal(accessToken, connectionId, endpoint);
  }
  private async grants() {
    const { baseUrl, token, appId } = getConfig();
    if (appId !== TRACEGRID_APP_ID) throw new RuntimeFailure("authentication_required", "Credential access is restricted to this TraceGrid app.", 401);
    const response = await withApiCoordination('teable-credentials', 'list-grants', () => fetch(`${baseUrl}/api/credential/resource/app/${TRACEGRID_APP_ID}`, {
      headers: { Authorization: `Bearer ${token}` }, cache: "no-store", signal: AbortSignal.timeout(10000),
    }));
    if (!response.ok) throw new RuntimeFailure("authentication_required", "The app could not verify its credential grant. Authorize this TraceGrid app through the secure Teable flow.", 401);
    const parsed = bindingsSchema.safeParse(await response.json());
    return parsed.success ? parsed.data.grants : null;
  }
  private async assertGrant(credential: Exclude<Credential, { kind: "none" | "oauth" | "worker" }>) {
    if (!aliasSchema.safeParse(credential.alias).success) throw new RuntimeFailure("authentication_required", "Use a valid app-granted credential alias.", 401);
    const grants = await this.grants();
    const expectedType = credential.kind === "secret" ? "secret" : "connection";
    if (!grants?.some(grant => grant.alias === credential.alias && grant.credentialType === expectedType)) throw new RuntimeFailure("authentication_required", "This credential is not granted to TraceGrid. Another app's or user's account does not grant access here.", 401);
  }
  /** Names of the secrets granted to this app. Values stay in the app runtime and are never returned. */
  async grantedSecretAliases(): Promise<string[]> {
    const grants = await this.grants();
    if (!grants) throw new RuntimeFailure("authentication_required", "The app could not read its credential grants. Authorize this TraceGrid app through the secure Teable flow.", 401);
    return [...new Set(grants.filter(grant => grant.credentialType === "secret").map(grant => grant.alias))].sort();
  }
  async resolve(credential: Credential) {
    if (credential.kind === "none") return { headers: {}, secretValues: [] };
    if (credential.kind === 'worker') {
      if (keylessProvider(credential.provider)) return { headers: {}, secretValues: [] };
      if (!providerDefinition(credential.provider)?.credentialKey) throw new RuntimeFailure('authentication_required', 'Choose a supported app-secret provider.', 401);
      const auth = directProviderAuth(credential.provider);
      if (auth) {
        const grants = await this.grants();
        if (!grants) throw new RuntimeFailure('authentication_required', 'The app could not read its credential grants.', 401);
        const secrets = grants.filter(grant => grant.credentialType === 'secret');
        const alias = providerSecretAlias(credential.provider, secrets.map(grant => grant.alias));
        if (!alias) {
          if (auth.optional) return { headers: {}, secretValues: [] };
          throw new RuntimeFailure('authentication_required', 'This credential is not granted to TraceGrid.', 401);
        }
        const value = process.env[alias];
        if (secrets.find(grant => grant.alias === alias)?.credential?.missing || !value?.trim() || /[\r\n]/.test(value)) throw new RuntimeFailure('authentication_required', 'The granted secret is not available in this app runtime. Refresh the managed environment.', 401);
        const bearer = ['blitzreels-mcp', 'newzai'].includes(credential.provider) ? normalizeAccessToken(value) : value;
        if (credential.provider === 'blitzreels-mcp' && /^br_(?:live|test)_/.test(bearer)) throw new RuntimeFailure('authentication_required', 'BlitzReels MCP needs an OAuth access token. Its REST workspace API key cannot replace that token.', 401);
        const authorization = credential.provider === 'fuse-api' ? `Basic ${Buffer.from(`${value}:`).toString('base64')}` : `Bearer ${bearer}`;
        return { headers: {[auth.header]: auth.header === 'Authorization' ? authorization : value}, secretValues: credential.provider === 'fuse-api' ? [value, authorization.slice(6)] : [...new Set([value, bearer])] };
      }
      throw new RuntimeFailure('authentication_required', 'This provider has no reviewed app-secret mapping. An administrator must complete its direct connection setup.', 401);
    }
    if (credential.kind === "oauth") {
      const accessToken = this.mcpTokens.open(credential);
      return { headers: { Authorization: `Bearer ${accessToken}` }, secretValues: [accessToken] };
    }
    if (credential.kind === "managed") throw new RuntimeFailure("authentication_required", "Managed connections have no token. Use the Teable managed adapter.", 401);
    await this.assertGrant(credential);
    if (credential.kind === "secret") {
      const value = process.env[credential.alias];
      if (!value) throw new RuntimeFailure("authentication_required", "The granted secret is not available in this app runtime. Refresh the managed environment.", 401);
      return { headers: { Authorization: `Bearer ${value}` }, secretValues: [value] };
    }
    try {
      const { accessToken } = await deadline(withApiCoordination('teable-credentials', 'connection-token', () => getConnectionToken(credential.alias)), 10000);
      return { headers: { Authorization: `Bearer ${accessToken}` }, secretValues: [accessToken] };
    } catch { throw new RuntimeFailure("authentication_required", "The connection needs authorization or reconnection by its owner. Tokenless connections require the managed provider adapter.", 401); }
  }
  async assertManagedGrant(credential: Credential) {
    if (credential.kind !== "managed") throw new RuntimeFailure("authentication_required", "A managed provider connection grant is required.", 401);
    await this.assertGrant(credential);
  }
}
