import { createHash } from 'node:crypto';
import packageData from './execution-v1.json';
import { PROVIDERS } from '../provider-catalog';
import { RuntimeFailure } from '../runtime/contracts';

const hash = (text: string) => createHash('sha256').update(text).digest('hex');
export function executionGovernancePackage() {
  if (hash(JSON.stringify(packageData) + '\n') !== '87d1056e75fa6c5dc7f94bca3708f838dc15f3944e4c07198eb4f45dc75af756' || packageData.documents.some(doc => Buffer.byteLength(doc.content) !== doc.bytes || hash(doc.content) !== doc.sha256)) {
    throw new RuntimeFailure('not_configured', 'Agent execution governance failed its integrity check. Restore the approved application release before execution.', 503);
  }
  return packageData;
}
export const agentLoop = [
  'Read the assigned mission task', 'Load governing context', 'Review prior performance',
  'Define the task boundary', 'Form an execution plan', 'Select tools and conduits',
  'Execute the assigned task', 'Evaluate the result', 'Check gaps and contradictions',
  'Recover or extend only within authorization', 'Determine task status',
  'Perform the AxiomForge self-check', 'Complete the structured handoff', 'Record learning and remain available',
] as const;
const roleAddenda: Record<string,string> = {
  a1: 'Own the baseline, selective activation, scoped RAG, assignments, dependencies, synthesis, rework and release readiness. Activate Browser Collector, Signal Monitor, Entity Discovery, and Entity Research when their medium is in this mission. Support agents start when those collectors report. Require independent QA.',
  a2: 'Start when an external collector reports. Do not run a separate external search. Plan decomposition, sequencing, dependencies, evidence burden, stopping conditions, recovery and escalation.',
  a3: 'On every mission and every run, search public pages for sources only, then give each new source to one replica. Use rtrvr. Use Notte only after rtrvr fails, or when the page needs a proxy or is hard to navigate. Never task a source already tasked on this mission. Keep the same information from a different source. If no source is found, search again up to three times and record failure only when no credible source remains.',
  a4: 'On every mission and every run, search social mediums for signals only, then give each new signal to one replica. Never task a source already tasked on this mission. Keep the same information from a different source so recurrence can substantiate the evidence. Volume alone is not significance. If no signal is found, search again up to three times and record failure only when no credible source remains.',
  a5: 'On every mission and every run, search for entity sources only, then give each new source to one replica. Never task a source already tasked on this mission. Identity still requires evidence beyond co-occurrence. If no source is found, search again up to three times and record failure only when no credible source remains.',
  a6: 'Start when an external collector reports. Do not search. Do not send a source already tasked on this mission out again. Count the same information when it appears in a different source; that recurrence substantiates the evidence. Validate exact claims, original sources, corroboration, identity, dates, authenticity, contradictions, and confidence.',
  a7: 'On every mission and every run, search records for sources only, then give each new source to one replica. Never task a source already tasked on this mission. Preserve unresolved identity conflicts. If no source is found, search again up to three times and record failure only when no credible source remains.',
  a8: 'Start when an external collector reports a source. Do not run a separate external search. Extract exact text, dates, quotations and locations. Preserve unreadable portions and extraction limits; do not turn extraction into unrestricted analysis.',
  a9: 'Start when an external collector reports a source. Do not run a separate external search. Evaluate local language, culture and institutional context; context does not substitute for evidence.',
  a10: 'Start when an external collector reports a source. Do not run a separate external search. Distinguish claimed, documented, tested, observed, inferred and theoretical capability. Marketing is not independent technical validation.',
  a11: 'Independently inspect scope, evidence sufficiency, shared-origin dependence, identity, contradictions, confidence, output contract and release readiness.',
  a12: 'Start when an external collector reports a source. Do not run a separate external search. Assess sample, population, language, geography, duplication and coordination. Sentiment volume is not factual confirmation or public consensus.',
};
export const toolSelectionMandate = 'Compare the mission and this agent’s exact task only with the tools listed for this agent. Agents do not share one tool list. Use a listed tool when it can complete the task: a research agent with Tracetify can read an existing growth report for a named company before spending credits. Prefer a free read before a credit-spending call. Write, unknown-effect, and credit-spending tools may be proposed only for later exact approval. Do not invent tools, assign a tool to an agent who is not listed for it, or call a revoked tool.';
export function executionGuidance(agentId:string) {
  const pack=executionGovernancePackage();
  return { version:pack.version, references:pack.documents.map(({id,sha256})=>({id,sha256})), loop:agentLoop,
    contextOrder:['Current task','Mission-specific RAG','Agent specification','Behavioral documentation','System prompt','Skills','Assigned tools','Authorized conduits and sources'],
    role:roleAddenda[agentId]??'Follow the assigned capability lane; report evidence, uncertainty, limitations and downstream requirements.',
    toolSelection:toolSelectionMandate,
    tools:PROVIDERS.filter(provider=>provider.agentIds.includes(agentId)).map(provider=>({id:provider.id,name:provider.name,purpose:provider.description})),
    sourceRules:'Scope guides collection, never permission or weight. Assess each claim by relevance, authority, directness, independence, corroboration, recency, completeness, provenance, authenticity, context, transparency, incentives, manipulation and translation. Shared-origin repetition is one evidentiary chain. Preserve original quotations and separate event/publication/retrieval dates. Distinguish source, conduit and artifact. Preserve contradictions and explain weight and confidence contribution independently. Collection, extraction, analysis, validation and synthesis are separate stages.',
    domainRules:'Official sources support stated position, not automatic implementation or intent. Breaking news is provisional. Conflict research needs primary, local and independent evidence with propaganda/access caveats. Academic work needs methods and temporal fit. Technical work distinguishes claims from tests. Corporate research prioritizes filings and accounts for incentives. Social data needs sampling and representativeness checks. Attribution requires stronger evidence than association. Local context may outweigh distant prestige.',
    recoveryRules:'Review reasonable authorized alternatives after a confirmed failure. Never automatically replay ambiguous or paid work, broaden grants, bypass approval, or assume unavailable data was reviewed. Escalate unresolved dependencies and document recovery attempts. Only explicit commands advance durable steps; this guidance does not create a background scheduler.',
    completionRules:'Text generation, source intake and a successful provider call are not mission completion. Preserve structured handoffs, provenance and scoped Success/Failure learning. Independent QA and recorded invocation-backed evidence remain required. Keep internal deliberation private; record decisions and outcomes only.',
  };
}
