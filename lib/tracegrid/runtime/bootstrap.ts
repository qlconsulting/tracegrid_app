import "server-only";
import { callConnection } from "@/lib/credentials";
import { AUTHORIZED_EMAIL } from "../access-policy";
import type { IdentitySource } from "./contracts";
import { createAdapters, type VerifiedProviderTool } from "./adapters";
import { TeableCredentialVault } from "./credentials";
import { createRuntimeService } from "./service";
import { createDurableStore } from "./durable-store";
import { teableJournal, persistenceRecovery } from "./teable-journal";
import { deploymentConfiguration } from './deployment';
import { verifiedIdentity } from "./identity";
import { createSessionWorkspaceJournal } from './session-workspace';
import { teableLearning } from './teable-learning';
import { configuredDispatchCoordinator, coordinateAdapters, dispatchCoordinationHealth, dispatchCoordinationStatus } from './dispatch-coordination';
import { administrativeView } from './customer-view';
export const platformIdentity: IdentitySource = { authenticate: verifiedIdentity };
export const durableStore = createDurableStore(createSessionWorkspaceJournal(teableJournal, async () => (await verifiedIdentity())?.workspaceSessionId ?? null), teableLearning);
// Only reviewed tools from a selected, app-granted provider may enter this catalog.
const verifiedProviderCatalog: readonly VerifiedProviderTool[] = [];
const credentialVault = new TeableCredentialVault();
export const grantedSecretAliases = () => credentialVault.grantedSecretAliases();
export const externalAdapters = coordinateAdapters(createAdapters({ vault: credentialVault, allowedOrigins: durableStore.approvedOrigins, providerCatalog: verifiedProviderCatalog, managedCall: (alias, operation) => callConnection(alias, operation) }), configuredDispatchCoordinator());
export const runtimeService = createRuntimeService({ identity: platformIdentity, store: durableStore, adapters: externalAdapters, allowedOrigins: durableStore.approvedOrigins, approveOrigin: durableStore.approveOrigin, sealMcpToken: (token, id, endpoint) => credentialVault.sealMcpToken(token, id, endpoint) });
const journalStore = dispatchCoordinationStatus().configured && process.env.TRACEGRID_JOURNAL_STORE !== 'teable' ? 'NoCodeBackend runtime journal' : 'Teable durable runtime journal';
export const configuredReadiness = { ready: true, canConfigure: true, canExecute: true, authorizedEmail: AUTHORIZED_EMAIL, dependencies: [], storage: journalStore, transports: ["Remote MCP: Streamable HTTP", "HTTPS JSON API", "Teable managed provider tools"], providerSmokeTest: "Pending authorization and testing of a selected external provider.", dispatchCoordination: dispatchCoordinationStatus() };
export async function runtimeReadiness() {
  const identity = await verifiedIdentity();
  if (!identity) return { ...configuredReadiness, ready: false, canConfigure: false, canExecute: false, dependencies: [{ id: "identity", status: "Authentication required", message: "Sign in with the authorized TraceGrid account." }] };
  const configuration=deploymentConfiguration();
  // Only administrators see the full readiness view, so only they trigger the live coordination check.
  const coordination=administrativeView(identity)?dispatchCoordinationHealth().catch(()=>configuredReadiness.dispatchCoordination):Promise.resolve(configuredReadiness.dispatchCoordination);
  try{const status=await durableStore.health();const recovery=await persistenceRecovery.status();const pending=recovery.pending.length>0;return {...configuredReadiness,...status,ready:!pending,canExecute:!pending,persistence:{mode:configuration.mode,...recovery},dependencies:pending?[{id:'persistence',status:'Pending',message:'A saved result needs persistence reconciliation. External work and workspace reset are blocked.'}]:[],providerSmokeTest:status.providerVerified?'A provider task has completed; see its execution record.':configuredReadiness.providerSmokeTest,dispatchCoordination:await coordination};}
  catch{return {...configuredReadiness,ready:false,canConfigure:false,canExecute:false,dependencies:[{id:'persistence',status:'Unavailable',message:'Persistence is unavailable. Saved records have not been reviewed; execution and reset are blocked. Local drafts remain recoverable.'}]};}
}
