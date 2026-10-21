'use client';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import {useWorkspace} from '@/components/tracegrid/WorkspaceProvider';
import {useRuntimeRegistry} from '@/components/tracegrid/runtime-state';
import {activeConductorRun} from '@/lib/tracegrid/conductor-surface';
const stageStatus=(run,id,fallback)=>run?.stages.find(stage=>stage.id===id)?.status??fallback;
export default function MissionProgressTracker(){
 const {workspace}=useWorkspace(),{registry}=useRuntimeRegistry();const run=activeConductorRun(registry);const missionName=registry.missions.find(item=>item.id===run?.id)?.name||workspace.plan?.mission.name;
 const stages=[{label:'Planning',status:stageStatus(run,'planning',workspace.plan?'Plan ready':'Not started'),icon:'Map'},{label:'Collection',status:stageStatus(run,'collecting','Not started'),icon:'Radio'},{label:'Validation',status:stageStatus(run,'validating','Awaiting evidence'),icon:'ShieldCheck'},{label:'Briefing',status:run?.result?'Conductor result ready':workspace.briefing?'Draft available':'Not generated',icon:'FileText'}];
 return <GlassPanel className="p-6"><h3 className="text-lg font-medium text-white">Mission Progress</h3><p className="mt-1 text-sm text-slate-400">{missionName||'No active mission. Start by defining your mission.'}</p><div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">{stages.map(stage=><div key={stage.label} className="flex min-w-0 items-center gap-3"><div className="rounded-lg bg-slate-800 p-2 text-cyan-400"><SafeIcon name={stage.icon} size={16}/></div><div><p className="text-sm text-slate-200">{stage.label}</p><p className="text-xs text-slate-500">{stage.status}</p></div></div>)}</div></GlassPanel>;
}
