'use client';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import {useWorkspace} from '@/components/tracegrid/WorkspaceProvider';
import {useRuntimeRegistry} from '@/components/tracegrid/runtime-state';
export default function MissionProgressTracker(){
 const {workspace}=useWorkspace(),{registry}=useRuntimeRegistry();const mission=registry.missions.find(item=>item.name===workspace.plan?.mission.name),evidence=registry.evidence.filter(item=>item.missionId===mission?.id),running=registry.tasks.some(item=>item.missionId===mission?.id&&item.status==='running');
 const stages=[{label:'Planning',status:workspace.plan?'Plan ready':'Not started',icon:'Map'},{label:'Collection',status:running?'Running':evidence.length?`${evidence.length} records`:'Not started',icon:'Radio'},{label:'Validation',status:evidence.length?'Pending review':'Awaiting evidence',icon:'ShieldCheck'},{label:'Briefing',status:workspace.briefing?'Draft available':'Not generated',icon:'FileText'}];
 return <GlassPanel className="p-6"><h3 className="text-lg font-medium text-white">Mission Progress</h3><p className="mt-1 text-sm text-slate-400">{workspace.plan?.mission.name||'No active mission. Start by defining your mission.'}</p><div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">{stages.map(stage=><div key={stage.label} className="flex min-w-0 items-center gap-3"><div className="rounded-lg bg-slate-800 p-2 text-cyan-400"><SafeIcon name={stage.icon} size={16}/></div><div><p className="text-sm text-slate-200">{stage.label}</p><p className="text-xs text-slate-500">{stage.status}</p></div></div>)}</div></GlassPanel>;
}
