import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentContract, agentContracts, handoffFields, tailorAgent, unauthorizedSources, type MissionBounds } from '../lib/tracegrid/agent-contracts';
import { COMBATANT_MEDIA } from '../lib/tracegrid/combatant-media';
import { featureIds } from '../lib/tracegrid/conductor/contracts';
import { collectionFocus } from '../lib/tracegrid/intelligence-types';
import { sourceIds, type SourceId } from '../lib/tracegrid/source-governance';

/** Wide mission set. Bounds are what the Conductor is allowed to tailor inside each contract. */
const missions: { name: string; bounds: MissionBounds }[] = [
  { name: 'packaging recall', bounds: { sources: ['web', 'media-journals', 'us-media'], focus: ['Corporate', 'News', 'Documents'], features: ['evidence', 'discovery', 'risk'], confidence: 70, deliverable: 'Executive Brief' } },
  { name: 'municipal water pumps', bounds: { sources: ['us-government', 'us-local'], focus: ['Government', 'Documents'], features: ['evidence', 'temporal', 'reliability'], confidence: null, deliverable: null } },
  { name: 'clinic reminder notice', bounds: { sources: ['web'], focus: ['Documents'], features: ['evidence'], confidence: 60, deliverable: 'Situation Note' } },
  { name: 'billing-service outage', bounds: { sources: ['web', 'academic', 'intelligence'], focus: ['Academic', 'Corporate'], features: ['risk', 'attribution', 'evidence'], confidence: 90, deliverable: 'Technical Annex' } },
  { name: 'ukraine coverage', bounds: { sources: ['foreign-media', 'foreign-government', 'foreign-local'], focus: ['News', 'Government'], features: ['regional', 'bias', 'signals'], confidence: 75, deliverable: 'Command Update' } },
  { name: 'iran government report', bounds: { sources: ['foreign-government', 'academic', 'think-tanks'], focus: ['Government', 'Academic'], features: ['discovery', 'reliability', 'attribution'], confidence: 85, deliverable: 'Source Assessment' } },
  { name: 'china port notice', bounds: { sources: ['foreign-media', 'web'], focus: ['News', 'Corporate'], features: ['discovery', 'temporal'], confidence: null, deliverable: 'Collection Plan' } },
  { name: 'greenland shipping', bounds: { sources: ['us-government', 'foreign-government'], focus: ['Government'], features: ['regional', 'evidence'], confidence: 65, deliverable: null } },
  { name: 'product sentiment', bounds: { sources: ['x', 'reddit', 'tiktok'], focus: ['Social Media'], features: ['signals', 'polarization', 'bias'], confidence: 55, deliverable: 'Sentiment Note' } },
  { name: 'company ownership', bounds: { sources: ['linkedin', 'web'], focus: ['Corporate', 'Social Media'], features: ['attribution', 'discovery'], confidence: 80, deliverable: 'Entity Brief' } },
  { name: 'journal extraction', bounds: { sources: ['academic', 'web'], focus: ['Documents', 'Images', 'Academic'], features: ['evidence', 'visual', 'temporal'], confidence: null, deliverable: 'Extracted Record' } },
  { name: 'local football report', bounds: { sources: ['us-local'], focus: ['News'], features: ['evidence'], confidence: 50, deliverable: null } },
  { name: 'validation only', bounds: { sources: [], focus: [], features: ['validation', 'reliability'], confidence: 95, deliverable: 'QA Record' } },
  { name: 'private channels requested', bounds: { sources: ['whatsapp', 'signal', 'telegram'], focus: ['Social Media'], features: ['signals'], confidence: 80, deliverable: 'Alert' } },
  { name: 'open commercial scope', bounds: { sources: [], focus: ['Corporate'], features: [], confidence: null, deliverable: 'Market Note' } },
  { name: 'images and maps', bounds: { sources: ['web'], focus: ['Images'], features: ['visual', 'map', 'temporal'], confidence: 70, deliverable: 'Image Log' } },
];

function problems(bounds: MissionBounds, agentId: string) {
  const contract = agentContract(agentId);
  const tailored = tailorAgent(agentId, bounds);
  const again = tailorAgent(agentId, bounds);
  const issues: string[] = [];
  if (JSON.stringify(tailored) !== JSON.stringify(again)) issues.push('replay');
  if (tailored.lane !== contract.lane) issues.push('lane');
  if (tailored.sources.some(id => !contract.sources.includes(id) || (bounds.sources.length && !bounds.sources.includes(id)))) issues.push('sources widened');
  if (tailored.focus.some(id => !contract.focus.includes(id) || (bounds.focus.length && !bounds.focus.includes(id)))) issues.push('focus widened');
  if (tailored.features.some(id => !contract.features.includes(id) || (bounds.features.length && !bounds.features.includes(id)))) issues.push('features widened');
  if (unauthorizedSources.some(id => tailored.sources.includes(id))) issues.push('private channel assigned');
  if (tailored.expertise[0] !== contract.lane || tailored.expertise.slice(1).some(item => !tailored.features.includes(item as typeof tailored.features[number]))) issues.push('expertise');
  const named = tailored.taskBoundary;
  if (tailored.sources.length) {
    const listed = named.split(': ')[1]?.split('.')[0]?.split(', ') ?? [];
    if (!named.startsWith('Search only these mediums:') || listed.join(',') !== tailored.sources.join(',')) issues.push('boundary');
  } else if (!named.startsWith('Do not search a medium.')) issues.push('empty boundary');
  if (bounds.confidence == null) {
    if (!/Do not invent one/.test(tailored.confidenceRule)) issues.push('invented confidence');
  } else if (!tailored.confidenceRule.includes(String(bounds.confidence)) || !/Do not invent a score/.test(tailored.confidenceRule)) issues.push('confidence rule');
  if (tailored.deliverable !== bounds.deliverable) issues.push('deliverable');
  if (JSON.stringify(tailored.handoff) !== JSON.stringify(handoffFields)) issues.push('handoff');
  if (!/Axiom Forge/.test(tailored.axiom) || !/Preserve uncertainty/.test(tailored.axiom) || !/do not add mediums/i.test(tailored.axiom)) issues.push('axiom alignment');
  if (/invent one/.test(tailored.suggestedTools) === false && tailored.suggestedTools.trim().length < 3) issues.push('tools');
  return issues;
}

test('agent tailoring stays aligned and identical across a wide mission set', () => {
  const samples: string[] = [];
  let checks = 0;
  const signatures = new Map<string, string>();
  for (let pass = 0; pass < 100; pass++) {
    for (const mission of missions) {
      const signature = agentContracts.map(contract => JSON.stringify(tailorAgent(contract.id, mission.bounds))).join('\n');
      const prior = signatures.get(mission.name);
      if (prior && prior !== signature) samples.push(`${mission.name}: output changed`);
      else signatures.set(mission.name, signature);
      if (pass === 0) {
        for (const contract of agentContracts) {
          checks += 1;
          const issues = problems(mission.bounds, contract.id);
          if (issues.length) samples.push(`${mission.name} ${contract.id}: ${issues.join(', ')}`);
        }
      }
    }
  }
  const unique = new Set(signatures.values());
  assert.equal(samples.length, 0, samples.slice(0, 12).join('\n'));
  assert.equal(unique.size, missions.length);
  assert.equal(checks, missions.length * agentContracts.length);
  const privateMission = missions.find(mission => mission.name === 'private channels requested')!;
  assert.equal(agentContracts.every(contract => tailorAgent(contract.id, privateMission.bounds).sources.length === 0), true);
  console.log(JSON.stringify({ missions: missions.length, agents: agentContracts.length, replays: 100, checks, distinctOutputs: unique.size, failures: samples.length }));
});

const liveGroups: SourceId[][] = [
  ['web', 'media-journals', 'us-media'],
  ['us-government', 'us-local'],
  ['web'],
  ['web', 'academic', 'intelligence'],
  ['foreign-media', 'foreign-government', 'foreign-local'],
  ['foreign-government', 'academic', 'think-tanks'],
  ['foreign-media', 'web'],
  ['us-government', 'foreign-government'],
  ['x', 'reddit', 'tiktok'],
  ['linkedin', 'web'],
  ['academic', 'web'],
  ['us-local'],
  [],
  ['whatsapp', 'signal', 'telegram'],
  [],
  ['web'],
];

test('live source tailoring stays aligned across one million diverse draws', { timeout: 180000 }, () => {
  const samples: string[] = [];
  const seenSources = new Set<string>();
  const seenFocus = new Set<string>();
  const seenFeatures = new Set<string>();
  const seenCountries = new Set<string>();
  const seenCommands = new Set<string>();
  let failures = 0;
  for (let i = 0; i < 1000000; i++) {
    const outlet = COMBATANT_MEDIA[i % COMBATANT_MEDIA.length];
    const group = liveGroups[i % liveGroups.length];
    const extra = sourceIds[i % sourceIds.length];
    const sources = [...new Set<SourceId>([extra, ...group])].slice(0, 4);
    const focus = [collectionFocus[i % collectionFocus.length], ...(i % 3 === 0 ? [collectionFocus[(i + 3) % collectionFocus.length]] : [])];
    const features = [featureIds[i % featureIds.length]];
    const bounds: MissionBounds = { sources, focus, features, confidence: i % 4 === 0 ? null : 50 + (i % 51), deliverable: i % 6 === 0 ? null : `${outlet.outlet} — ${outlet.country}` };
    seenSources.add(extra);
    for (const item of focus) seenFocus.add(item);
    seenFeatures.add(features[0]);
    seenCountries.add(outlet.country);
    seenCommands.add(outlet.command);
    for (const contract of agentContracts) {
      const issues = problems(bounds, contract.id);
      if (issues.length) {
        failures += 1;
        if (samples.length < 8) samples.push(`${i} ${outlet.country} ${contract.id}: ${issues.join(', ')}`);
      }
    }
  }
  assert.equal(failures, 0, samples.join('\n'));
  assert.equal(seenSources.size, sourceIds.length);
  assert.equal(seenFocus.size, collectionFocus.length);
  assert.equal(seenFeatures.size, featureIds.length);
  assert.equal(seenCommands.size, 6);
  assert.equal(seenCountries.size >= 20, true);
  console.log(JSON.stringify({ runs: 1000000, agents: agentContracts.length, outlets: COMBATANT_MEDIA.length, sources: seenSources.size, countries: seenCountries.size, commands: seenCommands.size, failures }));
});
