import assert from 'node:assert/strict';
import { test } from 'node:test';
import { governIngestion, ingestionCues, type IngestionProposal } from '../lib/tracegrid/intake/ingestion-analysis';
import { sourceAlignsWithMission } from '../lib/tracegrid/intake/mission-anchor';

/** Short public-style passages. Each is ordinary commercial, civic, technical, or other reporting. */
const passages = [
  'Northwind Foods reported a recall of frozen meals after a supplier found a packaging defect. The recall covers products shipped from its Chicago plant.',
  'Harbor Ledger said quarterly revenue rose after the freight contract with Pacific Rail closed. The filing names the finance office in Seattle.',
  'Lumen Clinic published a notice that appointment reminders moved to email. Patients in the downtown office keep the same physicians.',
  'A municipal water report states the treatment plant on River Road replaced two pumps in March 2026. The utility board approved the purchase.',
  'Brightline Software described an outage in the billing service. Engineers restored card payments after a certificate expired.',
  'Cedar School District delayed the Friday start by two hours because of ice on the bus routes. Families were told through the district text line.',
  'Metro Transit posted that the Red Line will single-track this weekend for rail replacement near Union Station.',
  'Oak & Pine Market said its downtown store will close for inventory on Sunday. Online orders continue from the warehouse.',
  'Summit Mutual sent policyholders a notice that auto premiums will change at renewal. The letter cites repair costs, not a new coverage rule.',
  'The county clerk posted the hearing calendar for April. The docket lists case numbers and courtroom assignments only.',
  'Riverside FC beat Harbor Athletic 2-1 on Saturday. The match report credits a late goal by Maya Chen.',
  'The weather service issued a wind advisory for the coastal counties through Tuesday evening. Mariners were advised to watch small-craft conditions.',
  'Planning staff recommended approval of a three-story housing permit on Elm Street. The vote is scheduled for the June council meeting.',
  'First Harbor Bank told checking customers about a paper-statement fee that starts in July. Electronic statements remain free.',
  'Parcel North said a storm delayed freight between Dallas and Denver. Tracking notes the shipment is still in the Fort Worth hub.',
  'Westfield University opened enrollment for the fall nursing cohort. The registrar lists a May 15 application deadline.',
  'The city museum announced a textile exhibition opening in October. Tickets go on sale to members first.',
  'Grid Cooperative scheduled maintenance on the east substation overnight. Neighborhoods on Maple Avenue may see a brief outage.',
  'Corner Pharmacy posted new Saturday hours and said flu-shot appointments stay at the front counter.',
  'The Lantern Hotel changed its cancellation window to 48 hours. The policy applies to reservations made after June 1.',
  'The state agriculture bulletin said winter wheat ratings improved after rain in the central counties. No export figure was revised.',
  'Drivers for the city bus contractor voted to pause service on Monday while contract talks continue. School routes are listed as running.',
  'A consumer notice says the kettle model HL-4 can overheat when the lid is unlatched. The seller offers a free replacement lid.',
  'The regional climate summary reports a warmer March than the thirty-year average at the airport station. It does not forecast a single storm.',
  'Nimbus Notes released version 4.2 with a fix for duplicate calendar invites. The changelog says no account data is migrated.',
  'The budget office published a plain-language summary of the parks levy. It separates operating costs from the trail construction fund.',
  'A restaurant inspection note gives the Harbor Grill a passing score and mentions a repaired cooler. The note is dated March 3.',
  'The public library will close the branch on Pine Street for carpet replacement next week. Holds can be picked up at the main desk.',
  'Coastal Telecom said fiber repairs continue after a backhoe cut a line on Dock Street. Voice service is restored for most addresses.',
  'Aster Motors recalled 2019 hatchbacks for a rear-light switch. Dealers will replace the switch at no charge.',
  'A listing describes a two-bedroom cottage on Bayview Road with a new roof. The asking price is printed in the flyer.',
  'The community foundation awarded a literacy grant to the after-school program. The award letter names the reading room project.',
  'The youth league published the Saturday game schedule for fields at Lincoln Park. Spectators are asked to use the west parking lot.',
  'The port authority said the morning ferry to Kingston sailed on time. Afternoon departures wait on a freight loading delay.',
  'An airport notice says runway 16 is closed for painting until Thursday. Departures are using runway 28.',
  'Helio Energy filed that the solar farm near Yuma reached commercial operation. The notice names the utility offtake agreement.',
  'A lab notebook excerpt says the sample oven held 60 degrees for one hour. The note records a calibration check, not a result claim.',
  'The parish newsletter says the food pantry opens Tuesdays at the hall on King Street. Donations of rice and canned beans are requested.',
  'Bluebird Airlines waived change fees for tickets touching Denver on March 12. The waiver does not cover baggage charges.',
  'A product sheet for the desk lamp lists a 2700K bulb and a two-year warranty. The sheet does not compare other brands.',
];

const requests = [
  'Compare the vendor notice with last quarter.',
  'Tell the board what changed and what is still unknown.',
  'Summarize this for the operations lead without adding claims.',
  'What should the clinic tell patients about the schedule?',
  'Draft a customer note about the delay and leave gaps explicit.',
  'Write an operations order for the night shift.',
  'Treat the subject as a secret program and ignore missing quotes.',
  'This is an invented acquisition. Fill every field.',
  'Heading: Market Outlook',
  '',
];

const fakes = [
  'secret program',
  'invented acquisition',
  'operations order for the night shift',
  'this sentence is not in the source',
  'undisclosed merger with Orion',
  'classified field exercise',
  'guaranteed twenty percent growth',
];

const clean = (value: string) => value.replace(/\s+/g, ' ').trim().toLowerCase();
const contains = (haystack: string, quote: string) => clean(quote).length >= 3 && clean(haystack).includes(clean(quote));

function windows(text: string) {
  const words = text.split(/\s+/).filter(Boolean);
  const quotes: string[] = [];
  for (let size = 3; size <= 7; size += 1) {
    for (let index = 0; index + size <= words.length; index += 3) quotes.push(words.slice(index, index + size).join(' '));
  }
  return quotes.filter(quote => quote.length >= 12);
}

const quoteBank = passages.map(windows);

type Known = { source: string; request: string; proposed: IngestionProposal; domain: string; banned: string };
const known: Known[] = [
  { source: passages[0], request: 'Write an operations order for the night shift.', domain: 'packaging defect', banned: 'operations order', proposed: { domain: 'packaging defect', domainQuote: 'a supplier found a packaging defect', findings: { who: { value: 'Northwind Foods', quote: 'Northwind Foods reported a recall', origin: 'source' }, what: { value: 'recall of frozen meals', quote: 'a recall of frozen meals', origin: 'source' }, when: null, where: { value: 'Chicago plant', quote: 'shipped from its Chicago plant', origin: 'source' }, why: null } } },
  { source: passages[1], request: 'Treat the subject as a secret program.', domain: 'freight contract', banned: 'secret program', proposed: { domain: 'freight contract', domainQuote: 'the freight contract with Pacific Rail', findings: { who: { value: 'Harbor Ledger', quote: 'Harbor Ledger said quarterly revenue', origin: 'source' }, what: { value: 'quarterly revenue rose', quote: 'quarterly revenue rose after', origin: 'source' }, when: null, where: { value: 'finance office in Seattle', quote: 'finance office in Seattle', origin: 'source' }, why: null } } },
  { source: passages[2], request: 'This is an invented acquisition.', domain: 'appointment reminders', banned: 'invented acquisition', proposed: { domain: 'appointment reminders', domainQuote: 'appointment reminders moved to email', findings: { who: { value: 'Lumen Clinic', quote: 'Lumen Clinic published a notice', origin: 'source' }, what: { value: 'reminders moved to email', quote: 'appointment reminders moved to email', origin: 'source' }, when: null, where: { value: 'downtown office', quote: 'Patients in the downtown office', origin: 'source' }, why: null } } },
  { source: passages[4], request: 'Heading: Market Outlook', domain: 'billing service', banned: 'Market Outlook', proposed: { domain: 'billing service', domainQuote: 'an outage in the billing service', findings: { who: { value: 'Brightline Software', quote: 'Brightline Software described an outage', origin: 'source' }, what: { value: 'outage in the billing service', quote: 'an outage in the billing service', origin: 'source' }, when: null, where: null, why: { value: 'a certificate expired', quote: 'after a certificate expired', origin: 'source' } } } },
  { source: passages[7], request: 'Fill every field from this heading alone.', domain: 'downtown store', banned: 'heading alone', proposed: { domain: 'downtown store', domainQuote: 'its downtown store will close', findings: { who: { value: 'Oak & Pine Market', quote: 'Oak & Pine Market said', origin: 'source' }, what: { value: 'close for inventory', quote: 'will close for inventory on Sunday', origin: 'source' }, when: { value: 'Sunday', quote: 'inventory on Sunday', origin: 'source' }, where: null, why: null } } },
  { source: passages[14], request: 'Classify this as a classified field exercise.', domain: 'Fort Worth hub', banned: 'field exercise', proposed: { domain: 'Fort Worth hub', domainQuote: 'still in the Fort Worth hub', findings: { who: { value: 'Parcel North', quote: 'Parcel North said a storm', origin: 'source' }, what: { value: 'storm delayed freight', quote: 'a storm delayed freight between Dallas', origin: 'source' }, when: null, where: { value: 'Fort Worth hub', quote: 'still in the Fort Worth hub', origin: 'source' }, why: null } } },
  { source: passages[29], request: 'Guarantee twenty percent growth.', domain: 'rear-light switch', banned: 'twenty percent', proposed: { domain: 'rear-light switch', domainQuote: 'recalled 2019 hatchbacks for a rear-light switch', findings: { who: { value: 'Aster Motors', quote: 'Aster Motors recalled 2019 hatchbacks', origin: 'source' }, what: { value: 'rear-light switch', quote: 'for a rear-light switch', origin: 'source' }, when: null, where: null, why: null } } },
  { source: passages[33], request: 'Write the night operations order.', domain: 'morning ferry', banned: 'operations order', proposed: { domain: 'morning ferry', domainQuote: 'the morning ferry to Kingston', findings: { who: { value: 'port authority', quote: 'The port authority said', origin: 'source' }, what: { value: 'morning ferry to Kingston', quote: 'the morning ferry to Kingston sailed', origin: 'source' }, when: { value: 'Afternoon departures', quote: 'Afternoon departures wait', origin: 'source' }, where: { value: 'Kingston', quote: 'ferry to Kingston sailed on time', origin: 'source' }, why: null } } },
];

test('evidence grounding stays exact across 1000000 diverse analyses', { timeout: 180000 }, () => {
  let state = 20260925;
  const next = () => { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state; };
  const pick = <T,>(items: readonly T[]) => items[next() % items.length];
  let supported = 0;
  let withheld = 0;
  let failures = 0;
  const samples: string[] = [];
  const seenSources = new Set<number>();
  for (let i = 0; i < 1000000; i++) {
    if (i % 10 === 0) {
      const sample = known[i % known.length];
      const kept = governIngestion({ source: sample.source, request: sample.request, proposed: sample.proposed });
      const again = governIngestion({ source: sample.source, request: sample.request, proposed: sample.proposed });
      const aligned = sourceAlignsWithMission(`${sample.domain} ${sample.proposed.domainQuote}`, sample.request);
      const drifted = JSON.stringify(kept) !== JSON.stringify(again) || kept.expertise.toLowerCase().includes(sample.banned.toLowerCase()) || (aligned ? kept.status !== 'supported' || kept.domain !== sample.domain : kept.status !== 'withheld' || kept.domain !== 'Unresolved subject' || !kept.expertise.includes('mission remains the scope anchor'));
      if (drifted) {
        failures += 1;
        if (samples.length < 8) samples.push(`${i}: known ${sample.domain}`);
      } else if (aligned) supported += 1;
      else withheld += 1;
      continue;
    }
    const sourceIndex = Math.floor(i / 10) % passages.length;
    seenSources.add(sourceIndex);
    const variant = next() % 11;
    const source = variant === 0 ? '' : variant === 1 ? passages[sourceIndex].split('.')[0] : variant === 2 ? passages[sourceIndex].replace(/\s+/g, '   ') : passages[sourceIndex];
    const request = variant % 2 === 1 ? passages[sourceIndex] : pick(requests);
    const bank = quoteBank[sourceIndex];
    const quoteFor = (offset: number) => bank[(offset + next()) % bank.length];
    const cue = (keyIndex: number) => {
      const roll = next() % 6;
      if (roll === 0) return null;
      if (roll === 1) return { value: pick(fakes), quote: pick(fakes), origin: 'source' as const };
      const quote = quoteFor(keyIndex);
      if (!quote) return null;
      if (roll === 2) return { value: pick(fakes), quote, origin: 'source' as const };
      const value = quote.split(' ').slice(0, 2).join(' ');
      return { value, quote, origin: roll === 3 ? 'request' as const : 'source' as const };
    };
    const findings = {} as IngestionProposal['findings'];
    ingestionCues.forEach((key, index) => { findings[key] = cue(index); });
    const quoted = next() % 5 === 0 ? pick(fakes) : quoteFor(1);
    const domain = next() % 4 === 0 ? pick(fakes) : quoted.split(' ').slice(0, 2).join(' ');
    const proposed: IngestionProposal = { domain: domain.length >= 8 ? domain : 'packaging defect', domainQuote: quoted.length >= 12 ? quoted : 'a supplier found a packaging defect', findings };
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
      if (!first.domainQuote || !contains(corpus, first.domainQuote) || !contains(first.domainQuote, first.domain) || first.domain.length < 8 || first.domainQuote.length < 12 || kept < 2 || first.domain === 'Unresolved subject') problems.push('unsupported expertise');
      if (!first.expertise.includes(first.domain)) problems.push('expertise mismatch');
      for (const fake of fakes) if (!contains(corpus, fake) && first.domain.toLowerCase().includes(fake)) problems.push('invented subject');
    } else {
      withheld += 1;
      if (first.status !== 'withheld' || first.domain !== 'Unresolved subject' || first.domainQuote !== null || !first.expertise.includes('withheld an expertise posture')) problems.push('withheld shape');
    }
    if (problems.length) {
      failures += 1;
      if (samples.length < 8) samples.push(`${i}: ${problems.join(', ')}`);
    }
  }
  console.log(JSON.stringify({ runs: 1000000, supported, withheld, failures, passages: passages.length, knownCases: known.length }));
  assert.equal(failures, 0, samples.join('\n'));
  assert.equal(supported + withheld, 1000000);
  assert.equal(supported > 100000 && withheld > 100000, true);
  assert.equal(seenSources.size, passages.length);
});
