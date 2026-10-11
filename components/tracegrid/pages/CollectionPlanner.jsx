'use client';

import React from 'react';
import Link from 'next/link';
import { useWorkspace } from '@/components/tracegrid/WorkspaceProvider';
import { useRuntimeRegistry } from '@/components/tracegrid/runtime-state';
import { activeConductorRun, conductorAssignments, conductorIsLive } from '@/lib/tracegrid/conductor-surface';
import { requirementRows, routeRegistry } from '@/lib/tracegrid/conductor-routing';
import { preApprovalCollectionStatus } from '@/lib/tracegrid/collection-status';
import { CollectionPlanReview } from '@/components/tracegrid/CollectionPlanReview';
import { GeneratedPlan } from '@/components/tracegrid/GeneratedPlan';
import GlassPanel from '@/components/tracegrid/components/ui/GlassPanel';
import SafeIcon from '@/components/tracegrid/common/SafeIcon';
import Badge from '@/components/tracegrid/components/ui/Badge';
import CollectionRequirementAssignment from '@/components/tracegrid/components/planner/CollectionRequirementAssignment';
import CollectionSignalAlerts from '@/components/tracegrid/components/planner/CollectionSignalAlerts';
import SourceCoverageAnalysis from '@/components/tracegrid/components/planner/SourceCoverageAnalysis';
import SourceGapRecommendations from '@/components/tracegrid/components/planner/SourceGapRecommendations';
import RequirementPrioritizationRules from '@/components/tracegrid/components/planner/RequirementPrioritizationRules';
import RequirementStatusTracking from '@/components/tracegrid/components/planner/RequirementStatusTracking';
import RequirementSourceLinks from '@/components/tracegrid/components/planner/RequirementSourceLinks';
import RequirementDependencyMapping from '@/components/tracegrid/components/planner/RequirementDependencyMapping';
import RequirementCompletionGates from '@/components/tracegrid/components/planner/RequirementCompletionGates';
import SourceFreshnessMonitoring from '@/components/tracegrid/components/planner/SourceFreshnessMonitoring';
import SourceReliabilityProfiles from '@/components/tracegrid/components/planner/SourceReliabilityProfiles';

const COLLECTION_BRANCHES = [
  {
    title: 'Search and News Discovery',
    activities: ['Search Engine Results', 'News and Media Monitoring']
  },
  {
    title: 'Direct Web Sources',
    activities: ['Public Websites and Portals', 'Dynamic and Interactive Pages']
  },
  {
    title: 'Specialized Data Sources',
    activities: ['Corporate and Entity Records', 'Niche and Restricted Sources']
  }
];

const CollectionPlanner = () => {
  const { workspace } = useWorkspace();
  const { registry } = useRuntimeRegistry();
  const run = activeConductorRun(registry);
  const assignments = conductorAssignments(run);
  const requirements = requirementRows(routeRegistry(registry));
  const preApproval = preApprovalCollectionStatus(run, assignments.length);
  if (workspace.plan && !run) return <GeneratedPlan plan={workspace.plan} />;

  return (
    <div className="space-y-6 h-full flex flex-col">

      <header>
        <h1 className="text-2xl font-bold text-white mb-2">Information Collection Planner</h1>
        <p className="text-slate-400 text-sm">Defining information requirements, source conduits, and web acquisition priorities for the active mission.</p>
      </header>

      {run && <CollectionPlanReview key={run.id} runId={run.id} updatedAt={run.updatedAt} />}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6 flex-1 min-h-0">
        <div className="lg:col-span-1 space-y-4 overflow-y-auto pr-2">
          <GlassPanel className="p-5 border-l-4 border-l-cyan-500">
            <h3 className="font-semibold text-white mb-1">{run ? 'Mission Conductor collection plan' : 'No collection plan yet'}</h3>
            <p className="text-xs text-slate-400 mb-4">{run ? 'Proposals and owner review appear above. Assignments appear below only after explicit plan acceptance. Specialists do not edit this page.' : 'Define a mission to generate collection requirements and suggested agent assignments.'}</p>
            {!run && <Link href="/mission" className="text-sm text-cyan-300">Create a mission</Link>}
            <div className="space-y-2 text-sm">
              <div className="flex justify-between text-slate-300"><span>Collection Phase</span><Badge variant="default">{run?.stages.find(stage => stage.id === 'collecting')?.status ?? (conductorIsLive(run) ? 'Planning' : 'Not started')}</Badge></div>
              <div className="flex justify-between text-slate-300"><span>Collection Assets</span><span className="text-white">{preApproval ? preApproval.assets : assignments.length ? assignments.map(item => item.agentName).join(', ') : 'None assigned'}</span></div>
              <div className="flex justify-between text-slate-300"><span>Collection Requirements</span><span className="text-white">{preApproval ? preApproval.requirements : `${assignments.length} defined`}</span></div>
            </div>
          </GlassPanel>

          <h4 className="text-xs font-semibold text-slate-500 uppercase tracking-wider mt-6 mb-2">INTELLIGENCE SOURCE DOMAINS</h4>
          {[].map((src, i) => (
            <div key={i} className="px-3 py-2 rounded-md bg-slate-800/50 text-sm text-slate-300 flex items-center gap-2">
              <SafeIcon name="Database" size={14} className="text-slate-500" /> {src}
            </div>
          ))}
        </div>

        <div className="lg:col-span-3 space-y-6 flex flex-col min-h-0">
          <GlassPanel className="p-6 flex flex-col flex-1">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-lg font-medium text-white">Information Conduit Map</h3>
              <Link href="/mission" className="text-sm text-cyan-400 flex items-center gap-1 hover:text-cyan-300"><SafeIcon name="Plus" size={16} /> Define mission</Link>
            </div>

            <div className="flex-1 bg-slate-950/50 rounded-lg border border-slate-800 p-8 overflow-auto relative">
              <div className="flex justify-center mb-8">
                <div className="px-6 py-3 rounded-lg bg-cyan-900/30 border border-cyan-500/50 text-cyan-100 font-medium z-10">
                  Collection workflow structure
                </div>
              </div>

              <div className="flex justify-between relative max-w-2xl mx-auto">
                <div className="absolute top-[-2rem] left-1/2 w-full h-8 border-t-2 border-slate-700 -translate-x-1/2" style={{ width: '66%' }}>
                  <div className="absolute top-0 left-0 w-0.5 h-8 bg-slate-700"></div>
                  <div className="absolute top-0 left-1/2 w-0.5 h-8 bg-slate-700 -translate-x-1/2"></div>
                  <div className="absolute top-0 right-0 w-0.5 h-8 bg-slate-700 -translate-x-1/2"></div>
                </div>

                {COLLECTION_BRANCHES.map((branch, i) => (
                  <div key={i} className="flex flex-col items-center w-1/3 z-10">
                    <div className="px-4 py-2 rounded-lg bg-slate-800 border border-slate-700 text-sm text-slate-200 shadow-lg text-center mb-6 min-h-[4rem] flex items-center justify-center">
                      {branch.title}
                    </div>
                    <div className="w-0.5 h-6 bg-slate-700 mb-2"></div>
                    <div className="space-y-2 w-full px-4">
                      {branch.activities.map((activity, idx) => (
                        <div key={idx} className="text-xs p-2 rounded-sm bg-slate-900 border border-slate-800 text-slate-400 text-center">
                          {activity}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </GlassPanel>

          <CollectionRequirementAssignment />
          <RequirementSourceLinks />
          <RequirementDependencyMapping />
          <RequirementCompletionGates requirements={requirements} />
          <RequirementStatusTracking />
          <RequirementPrioritizationRules />
          <SourceCoverageAnalysis />
          <SourceFreshnessMonitoring />
          <SourceReliabilityProfiles />
          <SourceGapRecommendations />
          <CollectionSignalAlerts />
        </div>
      </div>
    </div>
  );
};

export default CollectionPlanner;
