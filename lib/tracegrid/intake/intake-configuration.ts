import { BUILT_IN_SKILLS } from '../skills';

export const INTAKE_CONFIGURATION_SCOPE = 'Intake receives the Mission Conductor verified system, doctrine and specification in full. Its methodology RAG, mission execution governance with the tool catalog, and full skill instructions govern approved mission execution, so intake receives their digests and the skill index instead of their text.';

/**
 * The configuration intake sends to the model. Mission execution material is referenced, not
 * copied: intake never selects or calls tools, and skills apply once a mission runs.
 */
export function intakeConfiguration(configuration: Record<string, unknown>): Record<string, unknown> {
  const { executionGovernance: _execution, resolvedSkills, lockedFoundation, ...rest } = configuration;
  const skills = Array.isArray(resolvedSkills) ? resolvedSkills.map(skill => {
    const { id, name, version } = skill as { id: string; name: string; version?: string };
    return { id, name, version, description: BUILT_IN_SKILLS.find(item => item.id === id)?.description ?? '' };
  }) : undefined;
  const foundation = lockedFoundation && typeof lockedFoundation === 'object' ? (({ methodologyRag: _rag, ...reference }: Record<string, unknown>) => reference)(lockedFoundation as Record<string, unknown>) : undefined;
  return { ...rest, ...(skills ? { resolvedSkills: skills } : {}), ...(foundation ? { lockedFoundation: foundation } : {}), intakeConfigurationScope: INTAKE_CONFIGURATION_SCOPE };
}
