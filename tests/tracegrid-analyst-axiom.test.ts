import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { test } from 'node:test';
import { comparableCopy, sha256 } from '../scripts/analyst-axiom-presentation.mjs';
import { AGENT_ASSEMBLY_REPAIRS } from '../scripts/analyst-axiom-assembly-repair.mjs';
import { autoGenerateSection } from '../vendor/axiom-forge/app/axiom/utils/autoGenerate.js';
import { generatePrompts } from '../vendor/axiom-forge/app/axiom/utils/engine.js';
import { agentInitialState } from '../vendor/axiom-forge/app/axiom/store/agentState.js';
import { promptInitialState } from '../vendor/axiom-forge/app/axiom/store/promptState.js';

type PresentationEntry = { from?: string; pattern?: string; to: string; count?: number };
type OriginalManifest = {
  name: string;
  target: string;
  files: Record<string, { sha256: string; comparisonSha256?: string }>;
  additions: string[];
  presentation: Record<string, PresentationEntry[]>;
  repairs: Record<string, (PresentationEntry & { reason: string })[]>;
};

const read = (path: string) => readFileSync(path, 'utf8');
const original = JSON.parse(read('vendor/axiom-forge-original.json')) as OriginalManifest;
const appFiles = (directory: string): string[] => readdirSync(directory).flatMap(name => {
  const path = join(directory, name);
  return statSync(path).isDirectory() ? appFiles(path) : [path];
});

test('the studio app preserves the original source with recorded presentation changes and authorized repairs', () => {
  assert.equal(original.name, 'Axiom-Forge-MVP-clone--NGIC--740');
  assert.equal(Object.keys(original.files).length, 42);
  const present = appFiles(original.target).map(path => relative(original.target, path)).sort();
  assert.deepEqual(present, [...Object.keys(original.files), ...original.additions].sort());
  for (const [path, digest] of Object.entries(original.files)) {
    const entries = [...(original.presentation[path] ?? []), ...(original.repairs[path] ?? [])];
    const comparable = comparableCopy(read(join(original.target, path)), entries);
    assert.equal(sha256(comparable), digest.comparisonSha256 ?? digest.sha256, `A change beyond presentation was made: ${path}`);
  }
  assert.deepEqual(Object.keys(original.repairs).sort(), ['App.jsx', 'components/RightPanel.jsx']);
  assert.match(original.repairs['App.jsx'][0].reason, /Send to Generator/);
  assert.deepEqual(original.repairs['App.jsx'].slice(1), AGENT_ASSEMBLY_REPAIRS['App.jsx']);
  assert.deepEqual(original.repairs['components/RightPanel.jsx'], AGENT_ASSEMBLY_REPAIRS['components/RightPanel.jsx']);
  for (const [path, entries] of Object.entries(original.presentation)) {
    for (const entry of entries) assert.doesNotMatch(entry.to, /callTeableAi|fetch\(|useEffect|setState|generate|validate/, `${path} presentation changes stay visual`);
  }
});

test('auto-generation, synthesis, analysis and reverse engineering run on the original local engines', () => {
  const app = read(`${original.target}/App.jsx`);
  assert.match(app, /const generatedContent = autoGenerateSection\(\s*section,\s*formData,\s*generatorMode\s*\);/);
  assert.match(read(`${original.target}/components/RightPanel.jsx`), /generatePrompts\(state, 'agent'\)[\s\S]*generatePrompts\(state, 'prompt'\)/);
  assert.match(read(`${original.target}/components/PromptAnalysis.jsx`), /analyzePrompt\(promptText, settings\)/);
  assert.match(read(`${original.target}/components/PromptReverseEngineering.jsx`), /reverseEngineerPrompt\(promptText, settings\)/);
  for (const path of appFiles(original.target)) assert.doesNotMatch(read(path), /callTeableAi|['"`]\/api\/ai|utils\/teableAi|utils\/geography|describeAgentGeography/, relative(original.target, path));
  assert.equal(existsSync('app/api/ai/route.ts'), false, 'the studio needs no AI route');
});

test('agent auto-generation fills every section with framework-grounded content', () => {
  const identity = { ...agentInitialState.identity, role: 'Policy Advisor', seniority: 'Entry Level', domain: 'Strategic Planning & Operations', operationalAuthority: 'Advisory', region: 'North America', country: 'United States', targetAudience: 'Senior leadership', operationalContext: 'Federal agency' };
  let state = { ...agentInitialState, identity };
  // The original infers deliverable specifics only for recognized deliverable subtypes.
  const optional = new Set(['additionalContext', 'deliverableSpecifics']);
  for (const section of ['mission', 'capabilities', 'reasoning', 'collaboration', 'doctrine']) {
    const generated = autoGenerateSection(section, state, 'agent');
    for (const [field, value] of Object.entries(generated)) {
      if (optional.has(field)) continue;
      assert(Array.isArray(value) ? value.length > 0 : typeof value === 'boolean' || String(value).trim().length > 0, `${section}.${field} is filled`);
    }
    state = { ...state, [section]: { ...state[section], ...generated } };
  }
  assert.deepEqual({ ...state.doctrine, additionalContext: undefined }, {
    executionStyle: 'Iterative',
    constraintHandling: 'Respect and work within',
    ambiguityResponse: 'Flag explicitly, request clarification, document assumptions with source grounding per U.S. Federal Policy Standards',
    errorTolerance: 'Very Low',
    escalationBehavior: 'Immediate escalation for sensitive issues per U.S. Federal Policy Standards; notify and recommend for standard issues',
    assumptionPolicy: 'State explicitly with source grounding',
    additionalContext: undefined,
  });

  const outputs = generatePrompts(state, 'agent');
  assert.match(outputs.system, /^\[AGENT SYSTEM ARCHITECTURE\]\n\n\[LAYER 1: CORE IDENTITY\]\nAgent Role: Policy Advisor\nExpertise Level: Entry Level\n/);
  assert.match(outputs.system, /\[LAYER 2: CAPABILITY STACK\]/);
  assert.match(outputs.doctrine, /^\[AGENT BEHAVIORAL DOCTRINE\]\n\n\[SECTION 1: IDENTITY ANCHORING\]/);
  assert.match(outputs.spec, /^\[AGENT SPECIFICATION SUMMARY\]\n\n\[PROFILE\]\nAgent Type: Policy Advisor\n/);
  assert.doesNotMatch(`${outputs.system}${outputs.doctrine}${outputs.spec}`, /Geographic Expertise/);
});

test('prompt synthesis returns the original master prompt, task prompt and rubric', () => {
  const state = { ...promptInitialState, intent: { ...promptInitialState.intent, objective: 'Assess public reporting on maritime disruptions.', deliverable: 'A sourced research memo.' } };
  const outputs = generatePrompts(state, 'prompt');
  for (const key of ['master', 'task', 'rubric']) assert(outputs[key]?.trim().length > 200, `${key} is generated locally`);
  assert.match(outputs.master, /Assess public reporting on maritime disruptions\./);
});

test('the retained Teable port scaffold, which supplies the studio stylesheet, is unchanged', () => {
  const scaffold = JSON.parse(read('vendor/axiom-forge-source.json')) as { fileCount: number; files: Record<string, string> };
  assert.equal(Object.keys(scaffold.files).length, scaffold.fileCount);
  for (const [path, digest] of Object.entries(scaffold.files)) {
    assert(!path.startsWith('app/axiom/'), `${path} is governed by the original manifest`);
    assert.equal(createHash('sha256').update(readFileSync(`vendor/axiom-forge/${path}`)).digest('hex'), digest, `Port scaffold changed: ${path}`);
  }
  assert.equal(createHash('sha256').update(readFileSync('public/axiomforge-report-logo.jpg')).digest('hex'), scaffold.files['public/axiomforge-report-logo.jpg']);
});

test('analyst entry has no mission workspace, execution, or externally hosted app dependency', () => {
  const entry = read('app/(analyst)/axiom-forge/page.tsx');
  assert.match(entry, /src="\/axiom-forge\/studio"/);
  assert.match(entry, /platformIdentity\.authenticate/);
  assert.match(entry, /clipboard-write/);
  assert.doesNotMatch(entry, /WorkspaceProvider|RuntimeRegistryProvider|runtimeCommand|createMission|https:\/\//);
  const studio = read('app/(analyst)/axiom-forge/studio/studio.tsx');
  assert.match(studio, /@\/vendor\/axiom-forge\/app\/axiom\/App/);
});
