import type { ConductorRun } from './contracts';
/** A successful HTTP response or completed plan is never a completed mission. */
export function hasReviewedMissionResult(run:ConductorRun):boolean {
  const result=run.result;
  return run.status==='completed'&&Boolean(result?.summary.trim()&&result.sections.length&&result.sections.every(section=>section.content.trim()&&section.evidenceIds.length)&&result.evidence.length&&result.evidence.every(item=>item.invocationId&&item.taskId&&item.agentId)&&result.qa.status==='passed'&&result.qa.reviewedAt);
}
