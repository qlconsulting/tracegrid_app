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
 const agent=registry.agents.find(item=>item.id===agentId)??registry.agents[0];
 if(!readiness?.canConfigure)return null;
 const references=registry.tools.flatMap(tool=>{
  const connection=registry.connections.find(item=>item.id===tool.connectionId&&item.kind==='mcp'&&item.enabled&&item.health==='Connected'&&item.revision===tool.connectionRevision);
  if(!connection||!tool.available)return [];
  return [{tool,connection,agents:(providerDefinition(connection.providerId)?.agentIds??[]).map(id=>registry.agents.find(item=>item.id===id)?.name??id)}];
 });
 return <div className="space-y-6">
  <ConductorFoundation/><ProviderIntegrations/><ConnectionManager/>
  <GlassPanel className="overflow-hidden p-5"><h2 className="text-lg font-semibold text-white">Natural tool alignment</h2><p className="mt-2 text-xs leading-5 text-slate-400">Quick reference for discovered capabilities and their natural agent roles. The router allocates tools during a mission. This table does not connect services or change permissions.</p>
   <div className="mt-4 overflow-x-auto"><table className="w-full text-left text-xs"><thead className="text-slate-400"><tr><th className="p-2">Connection</th><th className="p-2">Capability</th><th className="p-2">Natural agent alignment</th></tr></thead><tbody>{references.map(({tool,connection,agents})=><tr key={tool.id} className="border-t border-slate-800 text-slate-300"><td className="p-2">{connection.name}</td><td className="p-2">{tool.title}</td><td className="p-2">{agents.join(', ')||'Determined from mission requirements'}</td></tr>)}</tbody></table></div>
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
