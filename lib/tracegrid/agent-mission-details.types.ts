import type { AgentSpecification } from './conductor/specification-contract';
import type { SpecificationArtifacts } from './conductor/specification-policy';
import type { MissionAgentKnowledge } from './mission-agent-knowledge';

export type AgentMissionDetails = {
  mission: { id: string; name: string; status: string; updatedAt: string; ended: boolean };
  agent: { id: string; name: string; assigned: boolean; task: string; status: string };
  specification: { outputs: SpecificationArtifacts; state: AgentSpecification | null; mode: 'manual' | 'standard' } | null;
  knowledge: MissionAgentKnowledge | null;
  tasks: { id: string; description: string; status: string; startedAt: string | null; finishedAt: string | null }[];
};
