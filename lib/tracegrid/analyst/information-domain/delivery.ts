import 'server-only';
import { RuntimeFailure, type Identity } from '@/lib/tracegrid/runtime/contracts';
import { issueReportPdf, type IssuedReport } from '@/lib/tracegrid/report-pdf';
import { EMAILED_RUN_CEILING_MS, deliverySchema, type DeliveryView, type ReportDelivery } from '@/lib/tracegrid/report-delivery/contract';
import { emailDeliveryProblem } from '@/lib/tracegrid/report-delivery/email';
import { queueDelivery, type DeliveryHandler, type UsageReservation } from '@/lib/tracegrid/report-delivery/runner';
import { informationDomainRequestSchema, type InformationDomainRequest } from './contract';
import { analyzeInformationDomain, assertInformationDomainConfigured } from './service';

/*
 * An Information Domain Analysis TraceGrid runs on its servers and emails when complete (owner request, 2026-10-15):
 * the analyst may close the tab, use the rest of the app or sign out, and the protected PDF still reaches the chosen
 * recipients. The run is the same as one in the page, with a 12-minute ceiling (the scheduler's slot is 15 minutes), and
 * counts against the same daily cap.
 */

/** The delivery a request asks for, or a ZodError naming the address that cannot be used. */
export const parseDelivery = (value: unknown) => deliverySchema.parse(value);

/** Refuses, before anything is reserved or queued, an emailed analysis that could not run or whose report could not be emailed. */
export async function assertEmailedAnalysisReady(input: InformationDomainRequest): Promise<void> {
  await assertInformationDomainConfigured(input);
  const problem = await emailDeliveryProblem();
  if (problem) throw new RuntimeFailure('not_configured', `${problem} No run was started.`, 503);
}

/**
 * Queues the analysis for the signed-in analyst (after assertEmailedAnalysisReady). `usage` is the slot the route
 * reserved under the owner-only daily cap: the delivery holds it while it waits and settles it when it ends.
 */
export async function queueEmailedAnalysis(input: InformationDomainRequest, delivery: ReportDelivery, actor: Identity, usage: UsageReservation): Promise<DeliveryView> {
  return queueDelivery({ kind: 'information-domain', owner: { id: actor.subject, email: actor.email }, recipients: [...(delivery.email ?? [])], title: input.subject, input, ceilingMs: EMAILED_RUN_CEILING_MS, usage });
}

/** Runs a queued analysis as its owner (the delivery runner has re-checked the account) and returns its report to email. */
export const emailedAnalysis: DeliveryHandler = async (spec, { signal }) => {
  const input = informationDomainRequestSchema.parse(spec.input);
  await assertInformationDomainConfigured(input);
  const kept: { report?: IssuedReport } = {};
  await analyzeInformationDomain(input, {
    signal, issuedBy: spec.owner.id, ceilingMs: spec.ceilingMs,
    issue: async (document, issueSignal) => (kept.report = await issueReportPdf(document, 'information-domain', { signal: issueSignal })),
  });
  const report = kept.report;
  if (!report) throw new RuntimeFailure('unavailable', 'The analysis finished without issuing its report.', 503);
  return { surface: 'information-domain', pdf: report.pdf, filename: report.filename, documentId: report.documentId, title: report.title, signed: report.signed, issuedAt: new Date(), bytes: report.pdf.length };
};
