import "server-only";
import { callConnection } from "@/lib/credentials";
import { AUTHORIZED_EMAIL } from "../access-policy";
import type { IdentitySource, RuntimeStore } from "./contracts";
import { createAdapters, type VerifiedProviderTool } from "./adapters";
import { TeableCredentialVault } from "./credentials";
import { createRuntimeService } from "./service";

/** Deployment dependencies are intentionally unbound: this base has no Users,
 * configuration, mission/task, or audit storage. Do not substitute localStorage,
 * an in-memory store, another app's tables, unsigned headers, or a boolean flag.
 * After platform login is provisioned, bind its verified getSession/requireAuth
 * identity here. Bind the existing conductor's durable transactional repository
 * only after the project owner supplies it. No provider grant is currently held.
 */
export const platformIdentity: IdentitySource = { async authenticate() { return null; } };
const durableStore: RuntimeStore | null = null;
const verifiedProviderCatalog: readonly VerifiedProviderTool[] = [];
const approvedOrigins: readonly string[] = [];
export const externalAdapters = createAdapters({
  vault: new TeableCredentialVault(), allowedOrigins: approvedOrigins, providerCatalog: verifiedProviderCatalog,
  managedCall: (alias, operation) => callConnection(alias, operation),
});
export const runtimeService = createRuntimeService({ identity: platformIdentity, store: durableStore, adapters: externalAdapters, allowedOrigins: approvedOrigins });
export const runtimeReadiness = {
  ready: false, canConfigure: false, canExecute: false,
  authorizedEmail: AUTHORIZED_EMAIL,
  dependencies: [
    { id: "identity", status: "Authentication required", message: "Platform sign-in requires a Users table; none exists in this base. Only quintin@leveragelab.com is authorized by the access policy." },
    { id: "storage", status: "Unavailable", message: "No durable connection, permission, mission/task, or execution audit store is configured. Browser drafts cannot authorize agent execution." },
    { id: "destination", status: "Not configured", message: "No approved external destination or verified managed-provider tool catalog has been supplied." },
    { id: "grant", status: "Authentication required", message: "Authorize the selected provider or server credential specifically for this TraceGrid app through Teable's secure grant flow." },
  ],
  transports: ["Remote MCP: Streamable HTTP", "HTTPS JSON API", "Teable managed provider tools"],
  providerSmokeTest: "Pending an authorized provider, durable storage, and verified runtime identity.",
};
