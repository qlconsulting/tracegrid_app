import 'server-only';
import type { IssuedReport } from '@/lib/tracegrid/report-pdf';
import { RuntimeFailure, type Identity } from '@/lib/tracegrid/runtime/contracts';
import { EMAILED_RUN_CEILING_MS, deliverySchema, type DeliveryView, type ReportDelivery } from '@/lib/tracegrid/report-delivery/contract';
import { emailDeliveryProblem, type EmailedReport } from '@/lib/tracegrid/report-delivery/email';
import { DeliveryContinues, queueDelivery, type DeliveryHandler } from '@/lib/tracegrid/report-delivery/runner';
import { RUN_CEILING_MS, researchSubject, socialResearchRequestSchema, type SocialResearchRequest } from './contract';
import { SOCIAL_RESEARCH_SURFACE, assertSocialResearchConfigured, runSocialResearch, type ResearchCheckpoint } from './service';

/*
 * A Social Research run TraceGrid runs on its servers and emails when complete (owner direction, 2026-10-16: the inquiry
 * is lost when the window closes "unless they opt to have the result emailed"). The research can take up to 30 minutes,
 * longer than one scheduler slot, so the run spans slots: the first starts the research job, dispatches the Browser
 * Collector and the Signal Monitor, has the Mission Conductor audit their batches, and keeps the job and the audited
 * evidence before it waits; each later slot waits a few minutes and hands back to the queue until the research is ready;
 * the slot that finds it ready audits the brief, composes the report and issues the documents, and the runner emails the
 * report, and the briefing deck when it was asked for, each in a message of its own. The job is never started twice and
 * the agents are never dispatched twice.
 */

/** How long one scheduler slot waits on the research before it hands back: well inside the slot's 12 minutes. */
export const SLOT_WAIT_MS = 5 * 60_000;
/** How soon the next slot is due after a hand-back. */
export const CONTINUE_AFTER_MS = 30_000;

export const parseDelivery = (value: unknown) => deliverySchema.parse(value);

/** Refuses, before anything is queued, an emailed run that could not finish or whose report could not be emailed. */
export async function assertEmailedResearchReady(): Promise<void> {
  await assertSocialResearchConfigured({ ceilingMs: RUN_CEILING_MS });
  const problem = await emailDeliveryProblem();
  if (problem) throw new RuntimeFailure('not_configured', `${problem} No run was started.`, 503);
}

/** Queues the research for the signed-in analyst (after assertEmailedResearchReady). Social Research has no daily cap. */
export async function queueEmailedResearch(input: SocialResearchRequest, delivery: ReportDelivery, actor: Identity): Promise<DeliveryView> {
  return queueDelivery({ kind: 'social-research', owner: { id: actor.subject, email: actor.email }, recipients: [...(delivery.email ?? [])], title: researchSubject(input), input, ceilingMs: EMAILED_RUN_CEILING_MS, messagesPerRecipient: input.briefingDeck ? 2 : 1 });
}

const checkpointOf = (value: unknown): ResearchCheckpoint | null => {
  const item = value && typeof value === 'object' ? value as Record<string, unknown> : {};
  if (!Number.isFinite(item.submittedAt) || !Number.isFinite(item.deadline)) return null;
  const agents = item.agents && typeof item.agents === 'object' && Array.isArray((item.agents as { evidence?: unknown }).evidence) ? item.agents as ResearchCheckpoint['agents'] : undefined;
  return { jobId: typeof item.jobId === 'string' ? item.jobId : null, submittedAt: Number(item.submittedAt), deadline: Number(item.deadline), ...(typeof item.researchGap === 'string' ? { researchGap: item.researchGap } : {}), ...(agents ? { agents } : {}) };
};
const emailed = (issued: IssuedReport): EmailedReport => ({ surface: SOCIAL_RESEARCH_SURFACE, pdf: issued.pdf, filename: issued.filename, documentId: issued.documentId, title: issued.title, signed: issued.signed, issuedAt: new Date(), bytes: issued.pdf.length });

/** One scheduler slot of a queued run, as its owner (the runner has re-checked the account). */
export const emailedResearch: DeliveryHandler = async (spec, run) => {
  const input = socialResearchRequestSchema.parse(spec.input);
  const checkpoint = checkpointOf(run.checkpoint);
  // The first slot checks that the run can finish before the research is started; later slots follow the job it started.
  if (!checkpoint) await assertSocialResearchConfigured({ ceilingMs: RUN_CEILING_MS });
  const result = await runSocialResearch(input, { signal: run.signal, issuedBy: spec.owner.id, checkpoint, onCheckpoint: kept => run.saveCheckpoint(kept), waitUntil: Date.now() + SLOT_WAIT_MS });
  if ('pending' in result) throw new DeliveryContinues(result.pending, CONTINUE_AFTER_MS);
  // The run's notices go to its owner's page with the delivery; the emails carry the documents only.
  return { ...emailed(result.report), notices: result.notices, ...(result.deck ? { deck: emailed(result.deck) } : {}) };
};
