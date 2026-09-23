import { evidenceGovernanceSchema, initialEvidenceGovernance } from '../source-governance';
import type { Evidence } from './contracts';
import type { RuntimeState } from './persistence-types';
/** Projection joins immutable collection records to recorded validation decisions. */
export function reviewedEvidence(state:RuntimeState,evidence:Evidence):Evidence {
 const run=state.conductorRuns?.find(item=>item.run.id===evidence.missionId);
 let governance=evidence.governance??initialEvidenceGovernance();const history:NonNullable<Evidence['governanceHistory']>=[];
 for(const diagnostic of run?.diagnostics??[]){
  if(diagnostic.agentId!=='a6'||diagnostic.phase!=='conductor:validate'||diagnostic.status!=='succeeded')continue;
  const output=diagnostic.output as {findings?:{evidenceId:string;sourceCategory:string;governance?:unknown}[]}|undefined;
  const finding=output?.findings?.find(item=>item.evidenceId===evidence.id);const parsed=evidenceGovernanceSchema.safeParse(finding?.governance);if(!parsed.success)continue;
  const next={...parsed.data,reviewedAt:diagnostic.at,reviewedBy:diagnostic.agentId};history.push({at:diagnostic.at,reviewedBy:diagnostic.agentId,cognitiveRunId:diagnostic.cognitiveRunId,previous:governance,value:next});governance=next;
 }
 return {...evidence,governance,governanceHistory:history};
}
