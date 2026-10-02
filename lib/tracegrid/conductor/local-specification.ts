import { tailorAgent } from '../agent-contracts';
import { automationMissionBounds } from '../automation-tailoring';
import type { AgentSpecification } from './specification-contract';
import type { CognitiveContext } from './service';

export const LOCAL_SPECIFICATION_MODEL = 'tracegrid-local-specification/1';

const line = (label: string, value: string | readonly string[] | undefined) => {
  const text = Array.isArray(value) ? value.filter(Boolean).join(', ') : (value as string | undefined)?.trim();
  return text ? `${label}: ${text}` : '';
};
const block = (...lines: string[]) => lines.filter(Boolean).join('\n');

/**
 * Agent system, doctrine and specification in the Axiom Forge structured layout, built from the agent's contract,
 * its assigned task and the mission when the Axiom Forge generator cannot answer. Human-selected fields are kept exactly.
 */
export function localAgentArtifacts(context: Pick<CognitiveContext, 'agent' | 'input' | 'mission'>, selections?: AgentSpecification, reason = '') {
  const contract = tailorAgent(context.agent.id, automationMissionBounds(context.input, context.mission));
  const request = context.input.missionRequest, scope = request.searchScope;
  const objective = (request.objective ?? request.text).replace(/\s+/g, ' ').trim().slice(0, 1200);
  const sources = contract.sources.length ? contract.sources : scope?.mode === 'selected' ? scope.sources : [];
  const window = [scope?.start && `from ${scope.start}`, scope?.end && `until ${scope.end}`, scope?.timeZone && `(${scope.timeZone})`].filter(Boolean).join(' ');
  const identity = selections?.identity, mission = selections?.mission, doctrine = selections?.doctrine;
  const role = identity?.role || context.agent.name;
  const rules = [
    '- Collect only public, in-scope information through the tools assigned for this mission.',
    '- Never invent a source, quotation, date, figure or collection result. Report a gap instead.',
    '- Attribute every claim to its source URL and keep quotations in their original language.',
    '- Stay inside the selected sources, time window and features. Private channels are never collected.',
    '- Approval gates, mission tool containment and evidence validation always apply.',
  ];
  const system = block(
    '[AGENT SYSTEM ARCHITECTURE]', '',
    '[LAYER 1: CORE IDENTITY]', line('Agent Role', role), line('Expertise Level', identity?.seniority), line('Domain Specialization', identity?.domain || contract.lane), line('Expertise', contract.expertise),
    'Identity Directive: You operate with a fixed professional identity for this mission only. It shapes all reasoning, collection and reporting.', '',
    '[LAYER 2: MISSION DIRECTIVE]', line('Primary Objective', mission?.primaryObjective || objective), line('Assigned Task', context.agent.task), line('Deliverable', request.expectedDeliverable?.format), line('Deliverable Specifics', mission?.deliverableSpecifics || request.expectedDeliverable?.specifics), '',
    '[LAYER 3: SCOPE AND SOURCES]', line('Sources', sources), line('Keywords', scope?.keywords), line('Targets', (scope?.targets ?? []).map(target => target.value)), line('Time Window', window), line('Output Language', scope?.output?.language), '',
    '[LAYER 4: OPERATING RULES]', ...rules, '',
    '[LAYER 5: OUTPUT CONTRACT]', 'Return each tool result unchanged for validation, with its source URL and publication date when stated. Separate what a source says from any assessment.',
  );
  const behavior = block(
    '[AGENT BEHAVIORAL DOCTRINE]', '',
    '[SECTION 1: IDENTITY ANCHORING]', `This agent operates as ${role} within the ${contract.lane} lane. This identity is fixed for the mission.`, '',
    '[SECTION 2: CAPABILITY BOUNDARIES]', line('Authorized Focus', contract.focus), line('Authorized Features', contract.features), 'Use only assigned tools. A tool that cannot be called is replaced under the Tool exhaustion rule, never forced.', '',
    '[SECTION 3: EVIDENCE DISCIPLINE]', ...rules, '',
    '[SECTION 4: OPERATIONAL DOCTRINE]', line('Execution Style', doctrine?.executionStyle || 'Iterative'), line('Constraint Handling', doctrine?.constraintHandling || 'Respect and work within'), line('Ambiguity Response', doctrine?.ambiguityResponse || 'Flag explicitly, request clarification and document assumptions with source grounding'), line('Error Tolerance', doctrine?.errorTolerance || 'Very Low'), line('Escalation Behavior', doctrine?.escalationBehavior || 'Escalate gaps and conflicting sources to the Mission Conductor'), line('Assumption Policy', doctrine?.assumptionPolicy || 'State explicitly with source grounding'),
  );
  const spec = block(
    '[AGENT SPECIFICATION SUMMARY]', '',
    '[PROFILE]', line('Agent Type', role), line('Agent ID', context.agent.id), line('Lane', contract.lane), '',
    '[MISSION]', line('Primary Purpose', objective), line('Assigned Task', context.agent.task), '',
    '[CAPABILITIES]', line('Sources', sources), line('Features', contract.features), line('Authorized Tools', String(context.agent.toolIds.length)), '',
    '[PROVENANCE]', `Built by TraceGrid from the agent contract and the mission because the Axiom Forge generator did not complete${reason ? `: ${reason.replace(/\s+/g, ' ').slice(0, 300)}` : ''}.`,
  );
  const now = new Date().toISOString();
  return { system, doctrine: behavior, spec, model: LOCAL_SPECIFICATION_MODEL, generatedAt: now, appliedAt: now };
}
