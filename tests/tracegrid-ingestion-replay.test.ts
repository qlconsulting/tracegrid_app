import assert from 'node:assert/strict';
import { test } from 'node:test';
import { governIngestion, ingestionCues, type IngestionProposal } from '../lib/tracegrid/intake/ingestion-analysis';

const sources = [
  'Northwind Foods reported a recall of frozen meals after a supplier found a packaging defect. The recall covers products shipped from its Chicago plant.',
  'Harbor Ledger said quarterly revenue rose after the freight contract with Pacific Rail closed. The filing names the finance office in Seattle.',
  'Lumen Clinic published a notice that appointment reminders moved to email. Patients in the downtown office keep the same physicians.',
  'A municipal water report states the treatment plant on River Road replaced two pumps in March 2026. The utility board approved the purchase.',
  'Brightline Software described an outage in the billing service. Engineers restored card payments after a certificate expired.',
];
const requests = [
  'Compare the vendor notice with last quarter.',
  'Tell the board what changed and what is still unknown.',
  '',
];
const fakes = ['secret program', 'invented acquisition', 'operations order for the night shift', 'this sentence is not in the source'];
const clean = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();

function contains(haystack: string, quote: string) {
  return clean(quote).length >= 3 && clean(haystack).includes(clean(quote));
}

test('evidence grounding stays exact across 100000 analyses', () => {
  let state = 20260925;
  const next = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state; };
  const pick = <T,>(items: readonly T[]) => items[next() % items.length];
  let supported = 0;
  let withheld = 0;
  let failures = 0;
  const samples: string[] = [];
  for (let i = 0; i < 100000; i++) {
    const source = pick(sources);
    const request = pick(requests);
    if (i % 10 === 0) {
      const known: IngestionProposal = { domain: 'packaging defect', domainQuote: 'a supplier found a packaging defect', findings: { who: { value: 'Northwind Foods', quote: 'Northwind Foods reported a recall', origin: 'source' }, what: { value: 'recall of frozen meals', quote: 'a recall of frozen meals', origin: 'source' }, when: null, where: null, why: null } };
      const corpus = sources[0];
      const keptKnown = governIngestion({ source: corpus, request: 'Write an operations order for the night shift.', proposed: known });
      const again = governIngestion({ source: corpus, request: 'Write an operations order for the night shift.', proposed: known });
      if (JSON.stringify(keptKnown) !== JSON.stringify(again) || keptKnown.status !== 'supported' || keptKnown.domain !== 'packaging defect' || keptKnown.expertise.includes('operations order')) {
        failures += 1;
        if (samples.length < 5) samples.push(`${i}: known commercial case`);
      } else supported += 1;
      continue;
    }
    const words = source.split(/\s+/).filter(word => word.length >= 8);
    const quoteFor = (offset: number) => words.slice(offset, offset + 3).join(' ');
    const cue = (keyIndex: number) => {
      const roll = next() % 5;
      if (roll === 0) return null;
      if (roll === 1) return { value: pick(fakes), quote: pick(fakes), origin: 'source' as const };
      const quote = quoteFor(keyIndex % Math.max(1, words.length - 2));
      if (quote.length < 8) return null;
      return { value: quote.split(' ').slice(0, 2).join(' '), quote, origin: next() % 4 === 0 ? 'request' as const : 'source' as const };
    };
    const findings = {} as IngestionProposal['findings'];
    ingestionCues.forEach((key, index) => { findings[key] = cue(index); });
    const domainQuote = next() % 3 === 0 ? pick(fakes) : quoteFor(1);
    const domain = next() % 4 === 0 ? pick(fakes) : domainQuote.split(' ').slice(0, 2).join(' ');
    const proposed: IngestionProposal = { domain: domain.length >= 8 ? domain : 'packaging defect', domainQuote: domainQuote.length >= 12 ? domainQuote : 'a supplier found a packaging defect', findings };
    const first = governIngestion({ source, request, proposed });
    const second = governIngestion({ source, request, proposed });
    const problems: string[] = [];
    if (JSON.stringify(first) !== JSON.stringify(second)) problems.push('replay');
    let kept = 0;
    for (const key of ingestionCues) {
      const item = first.findings[key];
      if (!item) continue;
      kept += 1;
      const corpus = item.origin === 'request' ? request : source;
      if (!contains(corpus, item.quote) || !contains(item.quote, item.value)) problems.push(`ungrounded ${key}`);
    }
    if (first.status === 'supported') {
      supported += 1;
      const corpus = first.domainQuote && contains(source, first.domainQuote) ? source : request;
      if (!first.domainQuote || !contains(corpus, first.domainQuote) || !contains(first.domainQuote, first.domain) || kept < 2 || first.domain === 'Unresolved subject') problems.push('unsupported expertise');
      if (!first.expertise.includes(first.domain)) problems.push('expertise mismatch');
    } else {
      withheld += 1;
      if (first.status !== 'withheld' || first.domain !== 'Unresolved subject' || first.domainQuote !== null || !first.expertise.includes('withheld an expertise posture')) problems.push('withheld shape');
    }
    if (problems.length) {
      failures += 1;
      if (samples.length < 5) samples.push(`${i}: ${problems.join(', ')}`);
    }
  }
  assert.equal(failures, 0, samples.join('\n'));
  assert.equal(supported + withheld, 100000);
  assert.equal(supported > 0 && withheld > 0, true);
  console.log(JSON.stringify({ runs: 100000, supported, withheld, failures }));
});
