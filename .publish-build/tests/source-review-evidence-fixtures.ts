import { emptyMission, type Mission } from '../lib/tracegrid/intelligence-types';
import { groundSourceReview } from '../lib/tracegrid/intake/prefill';

export const sourceText = 'Seattle Transit published a report about ferry maintenance in Seattle on 2026-09-24 to protect commuter safety. The ferry maintenance report describes work at the Seattle terminal. Seattle Transit recommends reviewing alternate routes during maintenance.';
export const noCues = { who: null, what: null, when: null, where: null, why: null };
export const sourceCue = (value: string, quote = value) => ({ value, quote, origin: 'source' as const });
export function reviewedSource(): Mission {
  const mission: Mission = { ...structuredClone(emptyMission), supportingMaterial: sourceText };
  const review = groundSourceReview({
    summary: 'The source reports ferry maintenance and its stated purpose. The report has not been independently verified.',
    descriptors: {
      who: sourceCue('Seattle Transit'), what: sourceCue('ferry maintenance'),
      when: sourceCue('2026-09-24'), where: sourceCue('Seattle'), why: sourceCue('protect commuter safety'),
    },
    suggestions: { name: null, description: null, startDate: null, endDate: null, focus: null, keywords: null, sourceScope: null, timeZone: null },
    ingestion: { domain: 'ferry maintenance', domainQuote: 'a report about ferry maintenance', findings: noCues },
  }, mission);
  return { ...mission, intake: { axiomEnabled: false, sourceReview: review } };
}
