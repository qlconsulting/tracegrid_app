import "server-only";
import { callConnection } from "@/lib/credentials";
import { AUTHORIZED_EMAIL } from "../access-policy";
import type { IdentitySource } from "./contracts";
import { createAdapters, type VerifiedProviderTool } from "./adapters";
import { TeableCredentialVault } from "./credentials";
import { createRuntimeService } from "./service";
import { createDurableStore } from "./durable-store";
import { teableJournal } from "./teable-journal";
import { verifiedIdentity } from "./identity";
import { teableLearning } from './teable-learning';
export const platformIdentity: IdentitySource = { authenticate: verifiedIdentity };
export const durableStore = createDurableStore(teableJournal, teableLearning);
// Only reviewed tools from a selected, app-granted provider may enter this catalog.
const verifiedProviderCatalog: readonly VerifiedProviderTool[] = [];
const credentialVault = new TeableCredentialVault();
export const externalAdapters = createAdapters({ vault: credentialVault, allowedOrigins: durableStore.approvedOrigins, providerCatalog: verifiedProviderCatalog, managedCall: (alias, operation) => callConnection(alias, operation) });
export const runtimeService = createRuntimeService({ identity: platformIdentity, store: durableStore, adapters: externalAdapters, allowedOrigins: durableStore.approvedOrigins, approveOrigin: durableStore.approveOrigin, sealMcpToken: (token, id, endpoint) => credentialVault.sealMcpToken(token, id, endpoint) });
export const configuredReadiness = { ready: true, canConfigure: true, canExecute: true, authorizedEmail: AUTHORIZED_EMAIL, dependencies: [], storage: "Teable durable runtime journal", transports: ["Remote MCP: Streamable HTTP", "HTTPS JSON API", "Teable managed provider tools"], providerSmokeTest: "Pending authorization and testing of a selected external provider." };
export async function runtimeReadiness() {
  if (!await verifiedIdentity()) return { ...configuredReadiness, ready: false, canConfigure: false, canExecute: false, dependencies: [{ id: "identity", status: "Authentication required", message: "Sign in with the authorized TraceGrid account." }] };
  const status = await durableStore.health();
  return { ...configuredReadiness, ...status, providerSmokeTest: status.providerVerified ? "A provider task has completed; see its execution record." : configuredReadiness.providerSmokeTest };
}
