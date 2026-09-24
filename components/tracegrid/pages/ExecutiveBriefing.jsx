'use client';
import {useState} from 'react';
import {WorkspaceHistory} from '@/components/tracegrid/WorkspaceHistory';
import {requestIntelligence,useWorkspace} from '@/components/tracegrid/WorkspaceProvider';
import {useRuntimeRegistry} from '@/components/tracegrid/runtime-state';
import {GeneratedBriefing} from '@/components/tracegrid/GeneratedBriefing';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import {SavedMissionReports} from '@/components/tracegrid/SavedMissionReports';
export default function ExecutiveBriefing(){
 const {workspace,saveBriefing,ready}=useWorkspace();const {registry}=useRuntimeRegistry();const [busy,setBusy]=useState(false),[error,setError]=useState('');
 async function generate(){setBusy(true);setError('');try{await saveBriefing(await requestIntelligence('briefing',workspace.plan?.mission));}catch(failure){setError(failure.message);}finally{setBusy(false);}}
 return <div className="mx-auto max-w-4xl space-y-6"><header className="flex flex-wrap items-center justify-between gap-4"><div><h1 className="mb-2 text-2xl font-bold text-white">Reports</h1><p className="text-sm text-slate-400">Mission evidence and decision support prepared by the Mission Conductor.</p></div><button disabled={busy||!ready||!workspace.activeMissionId||!registry.evidence.some(item=>item.missionId===workspace.activeMissionId)} onClick={generate} className="rounded-lg border border-cyan-500/30 bg-cyan-500/10 px-4 py-2 text-sm text-cyan-300 disabled:opacity-50">{busy?'Reviewing learning & generating…':workspace.briefing?'Regenerate Report':'Generate Report'}</button></header><WorkspaceHistory /><SavedMissionReports/><h2 className="text-sm font-semibold text-slate-200">Workspace report</h2><p className="text-xs text-slate-500">Uses TraceGrid intelligence, collected mission evidence and mandatory success/failure review.</p>{error&&<p role="alert" className="rounded border border-red-500/30 p-4 text-sm text-red-300">{error}</p>}{workspace.briefing?<GeneratedBriefing briefing={workspace.briefing}/>:<GlassPanel className="p-12 text-center"><h2 className="text-lg text-slate-300">No workspace report generated</h2><p className="mt-2 text-sm text-slate-500">Define a mission and collect evidence before generating a report in its selected deliverable format.</p></GlassPanel>}</div>;
}
