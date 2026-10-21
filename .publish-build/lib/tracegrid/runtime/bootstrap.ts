import "server-only";
import { AUTHORIZED_EMAIL } from "../access-policy";
import { RuntimeFailure, type IdentitySource } from "./contracts";
import { createAdapters, type VerifiedProviderTool } from "./adapters";
import { TeableCredentialVault } from "./credentials";
import { createRuntimeService } from "./service";
import { createDurableStore } from "./durable-store";
import { teableJournal, persistenceRecovery } from "./teable-journal";
import { deploymentConfiguration } from './deployment';
import { verifiedIdentity } from "./identity";
import { createSessionWorkspaceJournal } from './session-workspace';
import { conductorRunKey, timedMethods } from './phase-timing';
import { teableLearning } from './teable-learning';
import { configuredDispatchCoordinator, coordinateAdapters, dispatchCoordinationHealth, dispatchCoordinationStatus } from './dispatch-coordination';
import { administrativeView } from './customer-view';
import { withCompletionCopy } from '../geo/completion-copy';
import { withClickhouseCopy } from '../geo/telemetry-copy';
export const platformIdentity: IdentitySource = { authenticate: verifiedIdentity };
const timedJournal = timedMethods(withClickhouseCopy(withCompletionCopy(teableJournal)), 'journal', (method, args) => method === 'append' && typeof args[1] === 'string' ? { phase: `append:${args[1]}`, key: typeof args[2] === 'string' && args[2] ? args[2] : undefined } : undefined);
export const journalCompletions: typeof teableJournal.completions = (invocationId, scope) => timedJournal.completions(invocationId, scope);
export const durableStore = timedMethods(createDurableStore(createSessionWorkspaceJournal(timedJournal, async () => (await verifiedIdentity())?.workspaceSessionId ?? null), teableLearning), 'store', (method, args) => method === 'runCognitive' ? { phase: `runCognitive:${String(args[0])}:${String((args[2] as { family?: unknown } | undefined)?.family ?? '')}`, key: typeof args[1] === 'string' ? args[1] : undefined } : { key: conductorRunKey(args) });
// Only reviewed tools from a selected, app-granted provider may enter this catalog.
const verifiedProviderCatalog: readonly VerifiedProviderTool[] = [];
const credentialVault = new TeableCredentialVault();
export const grantedSecretAliases = () => credentialVault.grantedSecretAliases();
export const externalAdapters = coordinateAdapters(createAdapters({ vault: credentialVault, allowedOrigins: durableStore.approvedOrigins, providerCatalog: verifiedProviderCatalog, managedCall: async () => { throw new RuntimeFailure('tool_unavailable', 'Provider dispatch through the platform is disabled. Use a direct provider connection.', 503); } }), () => configuredDispatchCoordinator());
export const runtimeService = createRuntimeService({ identity: platformIdentity, store: durableStore, adapters: externalAdapters, allowedOrigins: durableStore.approvedOrigins, approveOrigin: durableStore.approveOrigin, sealMcpToken: (token, id, endpoint) => credentialVault.sealMcpToken(token, id, endpoint) });
const journalStore = 'Trace Grid DB';
export const configuredReadiness = { ready: true, canConfigure: true, canExecute: true, authorizedEmail: AUTHORIZED_EMAIL, dependencies: [], storage: journalStore, transports: ["Remote MCP: Streamable HTTP", "HTTPS JSON API"], providerSmokeTest: "Pending authorization and testing of a selected external provider.", dispatchCoordination: { store: 'Trace Grid DB', configured: false } };
export async function runtimeReadiness() {
  const identity = await verifiedIdentity();
  const live = { ...configuredReadiness, dispatchCoordination: dispatchCoordinationStatus() };
  if (!identity) return { ...live, ready: false, canConfigure: false, canExecute: false, dependencies: [{ id: "identity", status: "Authentication required", message: "Sign in with the authorized TraceGrid account." }] };
  const configuration=deploymentConfiguration();
  // Only administrators see the full readiness view, so only they trigger the live coordination check.
  const coordination=administrativeView(identity)?dispatchCoordinationHealth().catch(()=>live.dispatchCoordination):Promise.resolve(live.dispatchCoordination);
  try{const status=await durableStore.health();const recovery=await persistenceRecovery.status();const pending=recovery.pending.length>0;return {...live,...status,ready:!pending,canExecute:!pending,persistence:{mode:configuration.mode,...recovery},dependencies:pending?[{id:'persistence',status:'Pending',message:'A saved result needs persistence reconciliation. External work and workspace reset are blocked.'}]:[],providerSmokeTest:status.providerVerified?'A provider task has completed; see its execution record.':configuredReadiness.providerSmokeTest,dispatchCoordination:await coordination};}
  catch{return {...live,ready:false,canConfigure:false,canExecute:false,dependencies:[{id:'persistence',status:'Unavailable',message:'Persistence is unavailable. Saved records have not been reviewed; execution and reset are blocked. Local drafts remain recoverable.'}]};}
}
