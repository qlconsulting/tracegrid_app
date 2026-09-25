import type { ConductorInput } from './conductor/contracts';
import type { ConductorRun } from './conductor/contracts';

/** One saved mission. Prior rows inform a later plan. They are not evidence. */
export type MissionRepositoryRecord = {
  missionId: string;
  recordedAt: string;
  status: string;
  objective: string;
  sources: string;
  features: string;
  gathered: string;
  gaps: string;
  outcome: string;
};

const clip = (value: string, max: number) => value.replace(/\s+/g, ' ').trim().slice(0, max);
const words = (value: string) => value.toLowerCase().split(/[^a-z0-9]+/).filter(word => word.length >= 5 && !['about', 'after', 'again', 'could', 'mission', 'public', 'their', 'there', 'these', 'those', 'under', 'where', 'which', 'while', 'would'].includes(word));

export function buildMissionRepository(input: { missionId: string; recordedAt: string; status: string; objective: string; sources: string[]; features: string[]; evidence: { id: string; text: string }[]; gaps: string[]; outcome: string }): MissionRepositoryRecord {
  const gathered = input.evidence.map(item => `${item.id}: ${clip(item.text, 500)}`).join('\n');
  return {
    missionId: input.missionId.slice(0, 160),
    recordedAt: input.recordedAt,
    status: input.status.slice(0, 40),
    objective: clip(input.objective, 2000),
    sources: input.sources.join(', ').slice(0, 1000),
    features: input.features.join(', ').slice(0, 500),
    gathered: gathered.slice(0, 4000),
    gaps: input.gaps.map(gap => clip(gap, 500)).join('\n').slice(0, 2000),
    outcome: clip(input.outcome, 2000),
  };
}

export function repositoryFromRun(run: ConductorRun, request: ConductorInput, evidence: { id: string; text: string }[] = []): MissionRepositoryRecord {
  const scope = request.missionRequest.searchScope;
  const features = Object.entries(request.features).filter(([, enabled]) => enabled).map(([id]) => id);
  const resultEvidence = (run.result?.evidence ?? []).map(item => ({ id: item.id, text: item.text }));
  return buildMissionRepository({
    missionId: run.id,
    recordedAt: run.updatedAt,
    status: run.status,
    objective: request.missionRequest.objective || request.missionRequest.text,
    sources: scope?.mode === 'selected' ? [...scope.sources] : [],
    features,
    evidence: evidence.length ? evidence : resultEvidence,
    gaps: [...(run.result?.gaps ?? []), ...run.blockers],
    outcome: run.result?.summary || run.blockers[0] || run.status,
  });
}

/** Same query and same rows always return the same prior missions, newest relevant first, then by id. */
export function relevantRepository(rows: readonly MissionRepositoryRecord[], query: { missionId?: string; objective: string; sources: string[]; features: string[] }, limit = 8): MissionRepositoryRecord[] {
  const objective = new Set(words(query.objective));
  const sources = new Set(query.sources);
  const features = new Set(query.features);
  return rows.filter(row => row.missionId !== query.missionId).map(row => {
    const sharedSources = row.sources.split(',').map(item => item.trim()).filter(item => sources.has(item)).length;
    const sharedFeatures = row.features.split(',').map(item => item.trim()).filter(item => features.has(item)).length;
    const sharedWords = words(`${row.objective} ${row.gathered}`).filter(word => objective.has(word)).length;
    return { row, score: sharedSources * 3 + sharedFeatures + sharedWords };
  }).filter(item => item.score > 0).sort((a, b) => b.score - a.score || b.row.recordedAt.localeCompare(a.row.recordedAt) || a.row.missionId.localeCompare(b.row.missionId)).slice(0, limit).map(item => item.row);
}
