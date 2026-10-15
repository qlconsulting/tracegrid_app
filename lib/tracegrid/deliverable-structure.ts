import type { DeliverableFormat } from './deliverables';

/*
 * Public skeleton of each deliverable's tailoring inside the TraceGrid Report Standard.
 *
 * Every TraceGrid report shares one fixed frame: header, executive summary, numbered sections, sources and
 * reporting notes, footer. A declared deliverable only tailors the sections inside that frame:
 *   essential  always present; they make the deliverable what it is.
 *   default    included when the mission requirements and the evidence support them.
 *   additional the Conductor may add sections the mission needs; the skeleton does not list them.
 * Visuals are never part of the skeleton: they are chosen per mission from cues and evidence.
 *
 * Only titles and layout hints live here, because every rendered report shows them anyway. The guidance that
 * tells the Mission Conductor how to fill them is server-only (deliverable-templates.ts).
 */

export type SkeletonSection = { readonly title: string; readonly essential?: true; readonly pair?: true };

const e = (title: string): SkeletonSection => ({ title, essential: true });
const d = (title: string): SkeletonSection => ({ title });
const p = (title: string): SkeletonSection => ({ title, pair: true });

export const deliverableSkeletons: Record<DeliverableFormat, readonly SkeletonSection[]> = {
  'Briefing': [d('Purpose and scope'), d('Outline'), e('Main ideas'), d('Conclusion'), d('Anticipated questions')],
  'Executive Brief': [e('What is happening'), e('Why it matters'), p('Key risks'), p('Key opportunities'), d('Recommendation')],
  'Memorandum': [e('Purpose'), d('Why it matters'), e('Discussion')],
  'Information Paper': [e('Purpose'), e('Key points'), d('Discussion')],
  'Decision Paper': [d('Purpose'), e('Problem'), e('Recommendation'), d('Background'), e('Discussion')],
  'Staff Paper': [e('Problem'), e('Recommendation'), d('Background'), p('Facts'), p('Assumptions'), e('Courses of action'), d('Evaluation criteria'), e('Analysis'), d('Comparison'), e('Conclusion')],
  'Intelligence Estimate': [d('Mission'), d('Operational environment'), d('Adversary situation'), e('Adversary capabilities'), e('Adversary courses of action'), e('Conclusions')],
  'Situation Report': [e('Situation overview'), d('Operations'), d('Intelligence and reconnaissance'), p('Logistics'), p('Communications and connectivity'), d('Personnel'), d('Significant political, military and diplomatic events'), e('Assessment and outlook')],
  'Executive Summary': [d('Decision required'), e('Key supporting facts'), d('Risks'), d('Next step')],
  'Course of Action Comparison': [d('Decision context'), e('Courses of action'), e('Evaluation criteria'), d('Advantages and disadvantages'), d('Decision matrix'), d('Risk'), e('Recommended course of action')],
  'Risk Assessment': [e('Risk framing'), e('Threats and hazards'), p('Probability'), p('Consequence'), e('Risk level'), d('Mitigation'), d('Residual risk and risk communication')],
  'Planning Support Product': [e('Situation and considerations'), d('Mission'), d('Courses of action'), d('Analysis'), d('Comparison'), e('Recommendations and conclusions')],
  'Concept Paper': [e('Problem or need'), e('Proposed concept'), d('Expected outcomes'), d('Scope'), d('Approach and timeline'), d('Roles and responsibilities'), d('Resource implications'), d('Risks, assumptions and dependencies'), d('Next steps')],
  'White Paper': [e('Context'), e('Key findings'), e('Analysis'), d('Options considered'), d('Risks and tradeoffs'), d('Recommendation'), d('Open questions')],
  'Talking Points': [d('Run of show'), d('Strategic framing points'), e('Key issues')],
  'Read Ahead': [e('Meeting purpose'), d('Attendees'), e('Background and key issues'), d('If raised'), d('Non-concurs and alternate viewpoints')],
  'Policy Recommendation': [e('Purpose'), d('Why action is appropriate'), d('Background'), e('Policy options'), d('Non-concurs and alternate viewpoints'), e('Recommendation')],
  'Strategy Paper': [d('Decision required'), e('Recommendation'), e('Context'), d('Key findings'), e('Options considered'), d('Risks and tradeoffs'), d('Operational and resource implications'), d('Proposed next steps'), d('Required approvals')],
  'Capability Assessment': [d('Scope note'), e('Key judgments'), e('Current capabilities'), e('Capability gaps and trends'), d('Implications'), d('Estimative language and confidence')],
  'After Action Review': [d('Event description'), e('Observations'), e('Discussion'), e('Recommendations'), d('Implications')],
  'Research Summary': [e('Research question'), e('Confirmed facts'), d('Analysis'), d('Assumptions'), d('Method and coverage'), d('Open questions')],
  'General': [e('What is happening'), e('Why it matters'), d('Implications'), d('Decision required'), d('Recommendation'), d('What happens next')],
};

export const skeletonHeadings = (format: DeliverableFormat): string[] => deliverableSkeletons[format].map(section => section.title);
export const essentialHeadings = (format: DeliverableFormat): string[] => deliverableSkeletons[format].filter(section => section.essential).map(section => section.title);
export const pairedHeadings = (format: DeliverableFormat): Set<string> => new Set(deliverableSkeletons[format].filter(section => section.pair).map(section => section.title));
