'use client';

import React, { useEffect, useState } from 'react';
import { toast } from 'sonner';
import { MissionSkills } from '@/components/tracegrid/MissionSkills';
import { MissionHistory } from '@/components/tracegrid/components/admin/MissionHistory';
import { useWorkspace } from '@/components/tracegrid/WorkspaceProvider';
import { IntakeRecovery } from '@/components/tracegrid/components/admin/IntakeRecovery';
import { PersistenceGovernance } from '@/components/tracegrid/components/admin/PersistenceGovernance';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import IntegrationAccessManager from '@/components/tracegrid/components/admin/IntegrationAccessManager';
import { TraceGridAIStatus } from '@/components/tracegrid/TeableAIStatus';
import { RuntimeDependencyNotice, useRuntimeRegistry } from '@/components/tracegrid/runtime-state';

const SystemAdmin = () => {
  const [activeTab, setActiveTab] = useState('overview');
  useEffect(() => {
    const tab = new URL(window.location.href).searchParams.get('tab');
    if (tab === 'history' || tab === 'integrations') setActiveTab(tab);
  }, []);
  const runtime = useRuntimeRegistry();
  const { workspace, updateDraft, saveDraft, ready, saving } = useWorkspace();
  const skillsLocked = !ready || saving || Boolean(workspace.activeMissionId);
  const tools = runtime.registry.connections.map(connection => ({ name: connection.name, status: connection.health, checked: connection.lastCheckedAt ? new Date(connection.lastCheckedAt).toLocaleString() : 'Never checked' }));

  return (
    <div className="max-w-5xl mx-auto space-y-6">
      <header className="mb-8">
        <h1 className="text-2xl font-bold text-white mb-2">System Administration</h1>
        <p className="text-slate-400 text-sm">Backend service status and API connectivity monitoring.</p>
      </header>

      <RuntimeDependencyNotice readiness={runtime.readiness} error={runtime.error} />
      <PersistenceGovernance />
      <IntakeRecovery />
      <div className="flex flex-wrap items-center gap-1 border-b border-slate-800">
        {[
          { id: 'overview', label: 'Overview', icon: 'Activity' },
          { id: 'integrations', label: 'Integrations', icon: 'Link' },
          { id: 'history', label: 'Mission history', icon: 'History' }
        ].map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setActiveTab(tab.id)}
            className={`flex items-center gap-2 px-4 py-3 text-sm border-b-2 transition-colors ${
              activeTab === tab.id
                ? 'border-cyan-400 text-cyan-300'
                : 'border-transparent text-slate-500 hover:text-slate-300'
            }`}
          >
            <SafeIcon name={tab.icon} size={15} />
            {tab.label}
          </button>
        ))}
      </div>

      {activeTab === 'history' ? <MissionHistory /> : activeTab === 'integrations' ? (
        <div className="space-y-6">
          <section aria-label="Mission agent skills" className="space-y-3">
            <MissionSkills
              value={workspace.draft.skillAssignments}
              onChange={skillAssignments => updateDraft(current => ({ ...current, skillAssignments }))}
              disabled={skillsLocked}
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-400">{workspace.activeMissionId ? 'Finish the active mission before changing the next draft’s skills.' : `These selections apply to ${workspace.draft.name ? `the mission draft “${workspace.draft.name}”` : 'the current mission draft'}.`}</p>
              <button
                type="button"
                disabled={skillsLocked}
                onClick={async () => { try { await saveDraft(); toast.success('Mission skill selections saved with the draft.'); } catch (failure) { toast.error(failure.message); } }}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-50"
              >
                {saving ? 'Saving…' : 'Save Draft'}
              </button>
            </div>
          </section>
          <IntegrationAccessManager />
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 mb-8">
            <GlassPanel className="p-5">
              <div className="text-slate-400 text-sm mb-1">System Status</div>
              <div className="text-2xl font-bold text-amber-400 flex items-center gap-2">
                <SafeIcon name="Shield" size={24} /> {runtime.readiness?.ready ? 'Configured' : 'Unavailable'}
              </div>
            </GlassPanel>
            <GlassPanel className="p-5">
              <div className="text-slate-400 text-sm mb-1">Agent Queue</div>
              <div className="text-2xl font-bold text-white">{runtime.readiness?.ready ? `${runtime.registry.tasks.filter(task => task.status === 'queued').length} Tasks` : 'Unavailable'}</div>
            </GlassPanel>
            <GlassPanel className="p-5">
              <div className="text-slate-400 text-sm mb-1">Last Sync</div>
              <div className="text-2xl font-bold text-white">{runtime.registry.invocations[0]?.finishedAt ? new Date(runtime.registry.invocations[0].finishedAt).toLocaleTimeString() : 'Not checked'}</div>
            </GlassPanel>
          </div>

          <GlassPanel className="overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-800 bg-slate-900/50">
              <h3 className="font-medium text-white">Connected Services</h3>
            </div>
            <div className="divide-y divide-slate-800">
              <TraceGridAIStatus />
              {!runtime.loading && !runtime.error && tools.length === 0 && <div className="px-6 py-5 text-sm text-slate-500">No MCP or API connections configured. <button onClick={() => setActiveTab('integrations')} className="text-cyan-300">Add a connection</button></div>}
              {tools.map((tool, i) => (
                <div key={i} className="px-6 py-4 flex items-center justify-between hover:bg-slate-800/30 transition-colors">
                  <div className="flex items-center gap-4">
                    <div className={`w-2 h-2 rounded-full ${tool.status === 'Connected' ? 'bg-green-500' : 'bg-amber-500 animate-pulse'}`}></div>
                    <span className="font-medium text-slate-200">{tool.name}</span>
                  </div>
                  <div className="flex items-center gap-6">
                    <span className="text-xs font-mono text-slate-400">{tool.checked}</span>
                    <span className={`text-sm px-2 py-1 rounded-sm bg-slate-900 border ${tool.status === 'Connected' ? 'border-green-500/30 text-green-400' : 'border-amber-500/30 text-amber-400'}`}>
                      {tool.status}
                    </span>
                    <button aria-label={`Configure ${tool.name}`} onClick={() => setActiveTab('integrations')} className="text-slate-500 hover:text-white"><SafeIcon name="Settings" size={16} /></button>
                  </div>
                </div>
              ))}
            </div>
          </GlassPanel>
        </>
      )}
    </div>
  );
};

export default SystemAdmin;
