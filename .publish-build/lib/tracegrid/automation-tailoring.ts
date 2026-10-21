import { missionBounds, tailorAgent, type MissionBounds, type TailoredAgent } from './agent-contracts';
import { leadingAutomationTable } from './automation-declaration';
import { referenceCountryCommand, type CommandName } from './command-source-catalog';
import { countriesInReference } from './command-source-reference';
import type { ConductorInput } from './conductor/contracts';
import type { Mission } from './intelligence-types';

/** Tables a scheduled automation maintains. Each country gets its own tailored agent run. */
export const automationTables = ['command-source-reference', 'country-pmesii', 'combatant-media'] as const;
export type AutomationTable = typeof automationTables[number];

/** Specialists the Mission Conductor tasks for an automation. The conductor keeps its locked foundation and is not regenerated. */
export const automationAgentIds = ['a2', 'a3', 'a4', 'a5', 'a7', 'a8', 'a9', 'a10', 'a6', 'a11', 'a12'] as const;

const tableNote: Record<AutomationTable, string> = {
  'command-source-reference': 'Search and update the open public source directory for this country. A missing public outlet can be added. Do not use the advertising account.',
  'country-pmesii': 'Search public sources and update this country PMESII matrix. A statement must fit the cell guideline. Keep the prior statement when a newer finding replaces it.',
  'combatant-media': 'Review this country on the combatant media table. Do not create, edit, or delete monitors and do not call the advertising account.',
};

const taskFor = (agentId: string, country: string, table: AutomationTable) => {
  const limit = tableNote[table];
  const search: Record<string, string> = {
    a2: `Draft the ${country} collection plan for the ${table} update. Do not search.`,
    a3: `Search public pages for the ${country} ${table} update.`,
    a4: `Search public social mediums for ${country} signals that bear on the ${table} update.`,
    a5: `Search for ${country} entities that bear on the ${table} update.`,
    a7: `Search public records for the ${country} ${table} update.`,
    a8: `Extract requested artifacts from the original ${country} sources. Do not open a new web search.`,
    a9: `Apply ${country} locality, language, norms, and customs to the validated sources. Do not run a separate search.`,
    a10: `Apply strategic intelligence analysis to the validated ${country} sources. Do not run a separate search.`,
    a6: `Validate each collected ${country} source for the ${table} update. Do not search.`,
    a11: `Review the ${country} ${table} package against the mission requirements. Do not search.`,
    a12: `Assess sentiment only from the validated ${country} sources. Do not search.`,
  };
  return `${search[agentId] ?? `Work the ${country} ${table} update inside your standing contract.`} ${limit}`;
};

export function automationPosture(country: string): string[] {
  return [`${country} country expert`, 'strategic intelligence'];
}

export function automationMissionText(country: string, table: AutomationTable): string {
  return `Automation table: ${table}\nUpdate ${country} from public sources. The Mission Conductor tailors each assigned agent as a ${country} country expert and a strategic intelligence agent through Axiom Forge, inside that agent's standing contract.`;
}

export type AutomationAgent = Pick<TailoredAgent, 'agentId' | 'lane' | 'expertise' | 'sources' | 'features' | 'axiom'> & { task: string };

export type AutomationRun = {
  table: AutomationTable;
  country: string;
  command: CommandName;
  mission: string;
  use: string;
  agents: AutomationAgent[];
};

const use = 'Country-specific planning proposal. The owner must explicitly accept the current mission plan before agent tasking; this metadata grants no access or approval. The Mission Conductor proposes the listed roles within the selected sources and authorized catalog. Axiom Forge tailors assigned specialists inside their standing contracts. The conductor is not regenerated.';

export function tailorAutomationRun(country: string, table: AutomationTable): AutomationRun | null {
  const command = referenceCountryCommand.get(country);
  if (!command || !automationTables.includes(table)) return null;
  const bounds: MissionBounds = { sources: [], focus: [], features: [], confidence: null, deliverable: null, posture: automationPosture(country) };
  return {
    table,
    country,
    command,
    mission: automationMissionText(country, table),
    use,
    agents: automationAgentIds.map(agentId => {
      const tailored = tailorAgent(agentId, bounds);
      return { agentId, lane: tailored.lane, expertise: tailored.expertise, sources: tailored.sources, features: tailored.features, axiom: tailored.axiom, task: taskFor(agentId, country, table) };
    }),
  };
}

export function allAutomationRuns(): AutomationRun[] {
  return [...referenceCountryCommand.keys()].flatMap(country => automationTables.flatMap(table => {
    const run = tailorAutomationRun(country, table);
    return run ? [run] : [];
  }));
}

export function automationTableIn(text: string): AutomationTable | null {
  const match = text.match(/Automation table:\s*(command-source-reference|country-pmesii|combatant-media)/);
  return match ? match[1] as AutomationTable : null;
}

export function missionAutomationTailoring(text: string): AutomationRun | null {
  const table = leadingAutomationTable(text);
  const named = countriesInReference(text);
  if (!table || named.length !== 1) return null;
  return tailorAutomationRun(named[0], table);
}

export function automationMissionBounds(input: Pick<ConductorInput, 'features' | 'missionRequest'>, mission?: Pick<Mission, 'focus' | 'confidence'>): MissionBounds {
  const bounds = missionBounds(input, mission);
  const text = `${input.missionRequest.text}\n${input.missionRequest.objective ?? ''}`;
  const run = missionAutomationTailoring(text);
  return run ? { ...bounds, posture: automationPosture(run.country) } : bounds;
}
