/**
 * The Contextual Intelligence Layer (CIL) is the tailored TraceGrid Teable base, reached through the Teable API
 * (owner direction, 2026-10-16: the Teable API is the only API that can be called the CIL, because it provides direct
 * access to the data in the base). This module is the policy: who is given the layer, at which review point, and the
 * rule every reader of it carries. PURE and import-free so it is unit-tested on its own.
 *
 * - The Mission Conductor's only encoded API connection is the base. It reviews the base before execution starts
 *   (planning, once the intake is in), before it signs off a product or report, and before it messages a human.
 * - The analysis, technical and local agents have the base as their primary connection for their analysis.
 * - The consolidating agent reads the deliverable's doctrinal standard when it packages the deliverable.
 * - No other agent is given a direct link to the base.
 * - Every row carries a source link; agents verify the stated data through the link, not by taking the table on trust.
 */
export const CIL_NAME = 'TraceGrid Contextual Intelligence Layer (the TraceGrid Teable base, read through the Teable API)';

export const CIL_RULE = 'contextualIntelligence is the TraceGrid Contextual Intelligence Layer: rows read from the TraceGrid base for this mission, the Mission Conductor\'s source of truth for general context and the analytic agents\' primary reference. It is context, not evidence. Every row names its source link: verify the stated data through that link before relying on it, cite the link rather than the table, and treat a row whose link does not bear out its data as unconfirmed. Use what bears on the current task; a country or format match alone is not relevance.';

/** Where in a mission the layer is being reviewed. */
export type CilReview = 'before-execution' | 'analysis' | 'packaging' | 'before-sign-off' | 'messaging';

/** The agents the owner named: a1 the Mission Conductor; a9 local context, a10 technical analysis, a12 sentiment analysis; a11 packages the deliverable. */
export const CIL_CONDUCTOR = 'a1';
export const CIL_ANALYTIC_AGENTS: readonly string[] = ['a9', 'a10', 'a12'];
export const CIL_PACKAGING_AGENT = 'a11';

/** The review point a phase and agent stand at, or null when that agent is not given the layer there. */
export function cilReviewStage(phase: string, agentId: string): CilReview | null {
  if (agentId === CIL_CONDUCTOR) {
    if (phase === 'plan' || phase === 'tailor-specification') return 'before-execution';
    if (phase === 'report') return 'before-sign-off';
    if (phase === 'plan-review') return 'messaging';
    return null;
  }
  if (CIL_ANALYTIC_AGENTS.includes(agentId)) return phase === 'analyze' ? 'analysis' : null;
  if (agentId === CIL_PACKAGING_AGENT) return phase === 'consolidate' || phase === 'qa' ? 'packaging' : null;
  return null;
}

/** Whether the deliverable's doctrinal standard belongs in this review: planning, packaging and sign-off need it. */
export function cilNeedsDeliverableDoctrine(review: CilReview): boolean {
  return review === 'before-execution' || review === 'packaging' || review === 'before-sign-off';
}

/** The plain-language line that heads each review, so the model and the ledger say the same thing. */
export function cilReviewNotice(review: CilReview, readAt: string): string {
  const when = { 'before-execution': 'before execution starts', analysis: 'for this analysis, as its primary reference', packaging: 'to package the requested deliverable to its doctrinal standard', 'before-sign-off': 'before this product is signed off', messaging: 'before this message to a human' }[review];
  return `${CIL_NAME} reviewed ${when} (read ${readAt}).`;
}
