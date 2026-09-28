import 'server-only';
import type {Mission} from '../intelligence-types';
import type {RuntimeState} from '../runtime/persistence-types';
import {agentMayUse,connectionScope} from '../tool-access';
import {publicReadArguments,isPublicReaderConnection} from '../source-retrieval/readers';
import {reviewedPublicPageRead} from '../source-retrieval/public-read-contract';
import {webBrowserOrder} from '../source-retrieval/contracts';
/** Full internal MCP inventory: eligibility is distinct from actual execution. */
export function intakeCapabilityReview(state:RuntimeState,mission:Mission){
 const url=mission.contentSource?.url||mission.intake?.sourceDrafts?.url;
 const agents=state.agents.filter(a=>a.enabled).map(({id,name,role})=>({id,name,role}));
 const connections=state.connections.filter(c=>c.kind==='mcp').map(connection=>{
  const connected=connection.enabled&&connection.health==='Connected'&&Boolean(connection.lastCheckedAt);
  const tools=state.tools.filter(t=>t.connectionId===connection.id).map(tool=>{
   const agentIds=agents.filter(a=>agentMayUse(connectionScope(connection),a.id,state.toolAccess,true)&&!state.grants.some(g=>g.agentId===a.id&&g.connectionId===connection.id&&g.toolId===tool.id&&!g.enabled)).map(a=>a.id);
   const provider=webBrowserOrder.find(p=>isPublicReaderConnection(connection,p));const args=url&&provider?publicReadArguments(provider,tool,url):null;
   const sourceRead=args&&(tool.effect==='read'||reviewedPublicPageRead(connection,tool,args));
   const available=connected&&tool.available&&tool.connectionRevision===connection.revision&&agentIds.length>0;
   return {id:tool.id,operation:tool.remoteName,title:tool.title,agentIds,status:!available?'unavailable':sourceRead?'public-source-read':tool.effect==='read'?'read-capability':'requires-scoped-approval',executed:false as const};
  });return {id:connection.id,name:connection.name,connected,tools};
 });return {input:mission.contentSource?.kind||(mission.supportingMaterial?'text':'request'),agents,connections};
}
export type IntakeCapabilityReview=ReturnType<typeof intakeCapabilityReview>;
