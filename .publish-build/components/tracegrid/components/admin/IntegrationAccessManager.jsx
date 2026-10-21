'use client';
import {useState} from 'react';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import AgentConfigurationManager from './AgentConfigurationManager';
import AgentSkillsManager from './AgentSkillsManager';
import AgentLearningTables from './AgentLearningTables';
import ConnectionManager from './ConnectionManager';
import ProviderIntegrations from './ProviderIntegrations';
import ConductorFoundation from './ConductorFoundation';
import {useRuntimeRegistry} from '@/components/tracegrid/runtime-state';
import {providerDefinition} from '@/lib/tracegrid/provider-catalog';
const tabs=[['permissions','Mission Activity'],['skills','Agent Skills'],['rag','RAG'],['specification','Agent Specification'],['prompt','System Prompt'],['documentation','Behavioral Docs'],['learning','Success & Failure']];
export default function IntegrationAccessManager(){
 const {registry,readiness}=useRuntimeRegistry();
 const [agentId,setAgentId]=useState('');const [tab,setTab]=useState('permissions');
 const [alignmentConnectionId,setAlignmentConnectionId]=useState('');
 const [alignmentToolId,setAlignmentToolId]=useState('');
 const agent=registry.agents.find(item=>item.id===agentId)??registry.agents[0];
 if(!readiness?.canConfigure)return null;
 const references=registry.tools.flatMap(tool=>{
  const connection=registry.connections.find(item=>item.id===tool.connectionId&&item.kind==='mcp'&&item.enabled&&item.health==='Connected'&&item.revision===tool.connectionRevision);
  if(!connection||!tool.available)return [];
  return [{tool,connection,agents:(providerDefinition(connection.providerId)?.agentIds??[]).map(id=>registry.agents.find(item=>item.id===id)?.name??id)}];
 });
 const alignmentConnections=registry.connections.filter(connection=>references.some(item=>item.connection.id===connection.id));
 const alignmentConnection=alignmentConnections.find(item=>item.id===alignmentConnectionId)??alignmentConnections[0];
 const alignmentTools=references.filter(item=>item.connection.id===alignmentConnection?.id);
 const alignment=alignmentTools.find(item=>item.tool.id===alignmentToolId)??alignmentTools[0];
 return <div className="space-y-6">
  <ConductorFoundation/><ProviderIntegrations/><ConnectionManager/>
  <GlassPanel className="overflow-hidden p-5"><h2 className="text-lg font-semibold text-white">Natural tool alignment</h2><p className="mt-2 text-xs leading-5 text-slate-400">Choose a connection and exposed tool to review its natural agent roles. The router allocates tools during a mission. These selections do not connect services or change permissions.</p>
   {alignment&&<>
    <div className="mt-4 grid gap-4 sm:grid-cols-2">
     <label className="min-w-0 text-xs text-slate-400">Alignment connection<select value={alignmentConnection.id} onChange={event=>{setAlignmentConnectionId(event.target.value);setAlignmentToolId('');}} className="mt-1.5 w-full min-w-0 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200">{alignmentConnections.map(connection=><option key={connection.id} value={connection.id}>{connection.name}</option>)}</select></label>
     <label className="min-w-0 text-xs text-slate-400">Alignment exposed tool<select value={alignment.tool.id} onChange={event=>setAlignmentToolId(event.target.value)} className="mt-1.5 w-full min-w-0 rounded-md border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-slate-200">{alignmentTools.map(({tool})=><option key={tool.id} value={tool.id}>{tool.title}</option>)}</select></label>
    </div>
    <div className="mt-4 rounded-lg border border-slate-800 p-4" aria-label="Selected tool alignment"><h3 className="break-words text-sm font-medium text-slate-200">{alignment.tool.title}</h3><p className="mt-1 text-xs text-slate-500">{alignment.connection.name} · {alignmentTools.length} exposed {alignmentTools.length===1?'tool':'tools'}</p><p className="mt-3 text-xs font-medium text-slate-400">Natural agent alignment</p><p className="mt-1 text-sm text-slate-300">{alignment.agents.join(', ')||'Determined from mission requirements'}</p></div>
   </>}
   {!references.length&&<p className="mt-3 text-xs text-slate-500">Capabilities appear after an administrator adds and checks a connection.</p>}
  </GlassPanel>
  <div><h2 className="text-lg font-semibold text-white">Agent configuration</h2><p className="mt-1 text-sm text-slate-400">Review agent activity, knowledge, instructions and continuous learning. Tool allocation is handled by the mission workflow.</p></div>
  <div className="grid items-start gap-5 xl:grid-cols-[240px_minmax(0,1fr)]"><GlassPanel className="p-2"><nav aria-label="Agents to configure" className="space-y-1">{registry.agents.map(item=><button key={item.id} aria-current={item.id===agent?.id?'true':undefined} onClick={()=>setAgentId(item.id)} className={`w-full rounded-lg border p-3 text-left ${item.id===agent?.id?'border-cyan-500/30 bg-cyan-500/10':'border-transparent hover:bg-slate-800/50'}`}><span className="block text-sm font-medium text-slate-200">{item.name}</span><span className="mt-1 block text-xs text-slate-500">{item.role}</span></button>)}</nav></GlassPanel>
   {agent&&<GlassPanel className="min-w-0 overflow-hidden"><div className="border-b border-slate-800 p-5"><h3 className="font-semibold text-white">{agent.name}</h3><p className="mt-1 text-xs text-slate-400">{agent.role} · Learning required</p></div><div className="overflow-x-auto border-b border-slate-800 px-3"><div className="flex min-w-max">{tabs.map(([id,label])=><button key={id} onClick={()=>setTab(id)} className={`border-b-2 px-3 py-3 text-xs ${tab===id?'border-cyan-400 text-cyan-300':'border-transparent text-slate-500 hover:text-slate-300'}`}>{label}</button>)}</div></div>
    {tab==='permissions'?<div className="space-y-4 p-5"><p className="text-xs text-slate-400">Assignments follow the accepted mission plan. Actions retain their current permissions and approval requirements.</p>{(registry.conductorRuns??[]).filter(run=>run.agents.some(item=>item.id===agent.id)).map(run=><div key={run.id} className="rounded border border-slate-800 p-3 text-xs text-slate-400"><p className="text-slate-200">{registry.missions.find(mission=>mission.id===run.id)?.name??run.id} · {run.status}</p><p className="mt-2">{run.agents.find(item=>item.id===agent.id).task}</p></div>)}</div>:tab==='learning'?<AgentLearningTables key={agent.id} agentId={agent.id} name={agent.name}/>:tab==='skills'?<AgentSkillsManager key={agent.id} agentId={agent.id}/>:agent.id==='a1'?<div className="space-y-2 p-5 text-sm text-slate-400"><p className="font-medium text-cyan-300">Locked Conductor foundation</p><p>Review the governing documents above. Changes require an authorized, versioned application release.</p></div>:<AgentConfigurationManager key={`${agent.id}:${tab}`} type={tab} agentId={agent.id}/>}
   </GlassPanel>}
  </div>
 </div>;
}
