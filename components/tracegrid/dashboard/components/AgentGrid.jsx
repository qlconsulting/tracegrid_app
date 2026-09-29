import {useState} from 'react';
import {Cpu} from 'lucide-react';
import Panel from './Panel';
import AgentJobDetails from './AgentJobDetails';
export default function AgentGrid({agents=[],connection='idle'}){
 const [selected,setSelected]=useState(null),agent=agents.find(item=>item.id===selected);
 return <><Panel title="Agent Assignment Grid" eyebrow="CURRENT MISSION" className="agent-panel"><div className="table-wrap">{!agents.length?<div className="empty-state">{connection==='connecting'?'Reading agent assignments...':'No assigned agents'}</div>:<table><thead><tr><th>Agent</th><th>Running jobs</th><th>Status</th></tr></thead><tbody>{agents.map(item=><tr key={item.id} className="agent-row"><td><button type="button" className="flex items-center gap-2 text-left" onClick={()=>setSelected(item.id)}><Cpu size={13}/>{item.name}</button></td><td><b>{item.jobs}</b></td><td><span className="text-[9px]">{item.status}</span></td></tr>)}</tbody></table>}</div></Panel>{agent&&<AgentJobDetails agent={agent} onClose={()=>setSelected(null)}/>}</>;
}
