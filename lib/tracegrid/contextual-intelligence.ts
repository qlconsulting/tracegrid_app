import 'server-only';
import { CIL_NAME, CIL_RULE, cilNeedsDeliverableDoctrine, cilReviewNotice, cilReviewStage, type CilReview } from './contextual-intelligence-policy';
import { deliverableDoctrineFor, type DeliverableDoctrine } from './intelligence/deliverable-doctrine';

/*
 * The Contextual Intelligence Layer in a mission: the review of the TraceGrid base the policy module grants an agent
 * at a phase, carried into the model call as the `contextualIntelligence` payload key. The country PMESII matrix and
 * the Command Source Reference directory already reach the call as their own keys; this key names the layer, the review
 * point, the deliverable's doctrinal standard when that review needs it, and the rule that every row is verified through
 * its source link. Nothing here is evidence, and a failed base read is reported as a status, never thrown.
 */
export type ContextualIntelligence = {
  layer: string;
  review: CilReview;
  notice: string;
  rule: string;
  status: 'available' | 'unavailable';
  deliverableStandard?: { format: string; variant: string; fallback: boolean; standards: DeliverableDoctrine['standards']; references: { refId: string; agency: string; publication: string; title: string; edition: string; status: string; sourceLink: string; landingLink: string; accessNote: string }[] };
  sourceLinks: string[];
};

export async function missionContextualIntelligence(scope: { phase: string; agentId: string; deliverableFormat?: string; deliverableSpecifics?: string; missionText?: string }, readDoctrine: typeof deliverableDoctrineFor = deliverableDoctrineFor): Promise<{ contextualIntelligence?: ContextualIntelligence }> {
  const review = cilReviewStage(scope.phase, scope.agentId);
  if (!review) return {};
  const readAt = new Date().toISOString();
  const layer: ContextualIntelligence = { layer: CIL_NAME, review, notice: cilReviewNotice(review, readAt), rule: CIL_RULE, status: 'available', sourceLinks: [] };
  if (cilNeedsDeliverableDoctrine(review) && scope.deliverableFormat) {
    const doctrine = await readDoctrine(scope.deliverableFormat, `${scope.deliverableSpecifics ?? ''}\n${scope.missionText ?? ''}`);
    layer.status = doctrine.available ? 'available' : 'unavailable';
    layer.notice = cilReviewNotice(review, doctrine.readAt);
    if (doctrine.available) {
      layer.deliverableStandard = {
        format: doctrine.format, variant: doctrine.variant, fallback: doctrine.fallback, standards: doctrine.standards,
        references: doctrine.references.map(row => ({ refId: row.refId, agency: row.agency, publication: row.publication, title: row.title, edition: row.edition, status: row.status, sourceLink: row.pdfUrl, landingLink: row.landingUrl, accessNote: row.accessNote })),
      };
      layer.sourceLinks = doctrine.sourceLinks;
    }
  }
  return { contextualIntelligence: layer };
}
