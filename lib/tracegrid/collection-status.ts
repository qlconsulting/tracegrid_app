import type { ConductorRun } from './conductor/contracts';

const ENDED = ['completed', 'blocked', 'failed', 'conditional', 'escalated', 'cancelled', 'indeterminate'];

/** What the saved run says about collection before any assignment exists; undefined once assignments exist or the run ended. */
export function preApprovalCollectionStatus(run: ConductorRun | undefined, assignmentCount: number): { requirements: string; assets: string } | undefined {
  if (!run || assignmentCount > 0 || ENDED.includes(run.status)) return undefined;
  const planning = run.stages.find(stage => stage.id === 'planning');
  const assets = 'Assigned after you approve the plan';
  if (planning?.status === 'pending' && planning.detail?.startsWith('Waiting')) return { requirements: 'Plan ready for your approval', assets };
  if (planning?.status !== 'running' && run.status !== 'accepted' && run.status !== 'specifying') return undefined;
  const drafted = run.agents.some(agent => agent.id === 'a2' && agent.status === 'Draft saved for Conductor review');
  return { requirements: drafted ? 'Draft plan under Mission Conductor review' : 'Plan in preparation', assets };
}
