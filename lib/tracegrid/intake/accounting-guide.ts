import { intakeContextIndex, type IntakeContext } from '../governance/intake-context';
import { quoteStaysInScope } from './mission-anchor';

/** Output guidance only. The original scope/quote/accounting validators still decide acceptance. */
export function intakeAccountingGuide(context: IntakeContext): string {
  const index = intakeContextIndex(context);
  const references = context.references.map(reference => {
    const quotes: string[] = [];
    if (reference.application === 'eligible-context') {
      for (const paragraph of reference.text.split(/\r?\n\s*\r?\n/).slice(0, 80)) {
        const candidate = paragraph.slice(0, 500).trim();
        if (candidate.length >= 3 && reference.text.includes(candidate) && quoteStaysInScope(candidate, reference.text, context.anchor)) quotes.push(candidate);
        if (quotes.length >= 2) break;
      }
    }
    return { id: reference.id, allowedUses: index.references.find(item => item.id === reference.id)!.allowedUses, scopeCheckedQuoteExamples: quotes };
  });
  const template = { consideredFields: index.requiredFieldIds, references: context.references.map(reference => ({ id: reference.id, use: 'retain-reference', reason: 'Retained as unverified material for review within the stated mission.', quotes: [] })) };
  return `INTAKE ACCOUNTING OUTPUT GUIDE: ${JSON.stringify({ template, references })}\nThe template is a structurally valid retention-only example, not a completed review or a substitute for reading the supplied inputs. Change a reference to apply-context only when it is eligible and exact quoted text passes the stated subject boundary. The supplied quote examples already satisfy that boundary; use them only if relevant to your result. Otherwise keep validate-only or retain-reference with quotes: []. Never use eligible-context, validation-only or reference-only as output use values. Do not fabricate a quote or change the user's scope. The server will still reject invalid accounting, unsupported application and ungrounded output.`;
}
