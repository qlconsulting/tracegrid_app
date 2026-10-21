import appProviders from '../../../data/routing/app-providers.json';
import { MCP_REGISTRY, candidateAgentIds } from '../mcp-registry';
import { NATIVE_MAP_TOOLS, nativeMapTool } from '../native-fact-check';
import { PROVIDERS } from '../provider-catalog';
import { bindTools, type CategoryToolRow, type MissionToolMapReader, type ToolBinding } from './binding';
import type { AbstractMcpCategory } from './categories';
import { resolveIntake, type GatewayResult, type IntakeState } from './gateway';
import { mapProfiles } from './planner';
import { semanticLookup } from './semantic';
import { abstractCategoryFor } from './taxonomy';
import { nativeReferenceRows } from '../native-reference';

type ExportedProvider = { id: string; name: string; kind: string; description?: string; agentIds?: string[]; tools?: { name: string; title?: string; available?: boolean }[] };

const EXPORTED = (appProviders as unknown as { providers: ExportedProvider[] }).providers.filter(provider => provider.kind === 'mcp' || provider.kind === 'api');
/** Catalog servers the app export does not hold yet whose tools the catalog fixes in advance, so connecting them adds exactly those rows. */
const CONNECTABLE = PROVIDERS.filter(provider => provider.kind === 'mcp' && provider.allowedRemoteNames?.length && !EXPORTED.some(exported => exported.id === provider.id));
/** Keys of the rows that become active once connected: catalog servers' reviewed tools and TraceGrid's native tools. */
export const CATALOG_KEYS = new Set([...CONNECTABLE.flatMap(provider => provider.allowedRemoteNames!.map(name => `provider_${provider.id}:${name}`)), ...NATIVE_MAP_TOOLS.map(tool => tool.key)]);
/** What `--connect-catalog` connects. */
export const CATALOG_SOURCES = [...CONNECTABLE.map(provider => provider.id), ...NATIVE_MAP_TOOLS.map(tool => tool.key)];

/**
 * The Mission Tool Map as the sync writes it for the app's connected providers, TraceGrid's native tools and the registry's
 * unconnected servers. With `connectCatalog`, it also holds the rows a connectable catalog server adds once an administrator
 * connects it (its reviewed tools, by the names the provider catalog allows), and the native tool rows become active.
 */
export function snapshotToolMap(options: { connectCatalog?: boolean } = {}): CategoryToolRow[] {
  const providers = EXPORTED;
  const connected = new Set([...providers.map(provider => provider.id), ...(options.connectCatalog ? CONNECTABLE.map(provider => provider.id) : [])]);
  const rows: CategoryToolRow[] = nativeReferenceRows().map(row => ({
    key: row.key, toolId: row.toolId, name: row.name, provider: row.provider, renderable: row.renderable, agentIds: row.agentIds, capability: row.capability, category: row.abstractCategory,
  }));
  for (const native of NATIVE_MAP_TOOLS) {
    rows.push({ key: native.key, toolId: native.toolId, name: native.title, provider: native.provider, renderable: Boolean(options.connectCatalog), agentIds: [...(candidateAgentIds(native.providerId) ?? [])], capability: native.capability,
      category: abstractCategoryFor({ key: native.key, providerId: native.providerId, provider: native.provider, name: native.title, capability: native.capability }).category });
  }
  for (const provider of options.connectCatalog ? CONNECTABLE : []) {
    for (const name of provider.allowedRemoteNames!) {
      const key = `provider_${provider.id}:${name}`;
      rows.push({ key, toolId: key, name, provider: provider.name, renderable: true, agentIds: [...provider.agentIds], capability: provider.description,
        category: abstractCategoryFor({ key, providerId: provider.id, provider: provider.name, name, capability: provider.description }).category });
    }
  }
  for (const provider of providers) {
    const agentIds = [...(provider.agentIds ?? candidateAgentIds(provider.id) ?? [])];
    for (const tool of provider.tools ?? []) {
      if (tool.available === false || nativeMapTool(provider.id, tool.name)) continue;
      const key = `provider_${provider.id}:${tool.name}`;
      const name = tool.title ?? tool.name;
      // An API row is categorized with its capability, as the sync does; MCP rows keep the categorization the recorded runs used.
      rows.push({ key, toolId: key, name, provider: provider.name, renderable: true, agentIds, capability: provider.description,
        category: abstractCategoryFor({ key, providerId: provider.id, provider: provider.name, name, ...(provider.kind === 'api' ? { capability: provider.description } : {}) }).category });
    }
  }
  for (const server of MCP_REGISTRY.servers) {
    if (server.status === 'catalog' || connected.has(server.id)) continue;
    const key = `registry:${server.id}`;
    rows.push({ key, toolId: key, name: server.name, provider: server.name, renderable: false, agentIds: server.status === 'blocked' ? [] : [...server.agents], capability: server.summary,
      category: abstractCategoryFor({ key, providerId: server.id, provider: server.name, name: server.name, capability: server.summary }).category });
  }
  return rows;
}

export type SimulationCase = {
  id: number; style: string; intake: IntakeState;
  expect: { capabilities: string[]; primary: AbstractMcpCategory[]; secondary?: AbstractMcpCategory[]; excluded?: AbstractMcpCategory[] };
};

const intake = (raw_text_prompt: string, ui_feature_scopes: string[] = [], ui_collection_focus: string[] = []): IntakeState => ({ raw_text_prompt, ui_feature_scopes, ui_collection_focus });

export const SIMULATION_CASES: SimulationCase[] = [
  { id: 1, style: 'doctrinal text, empty UI', intake: intake("Assess the financial vulnerabilities and corporate infrastructure of the adversary's front company."),
    expect: { capabilities: ['ORDER_OF_BATTLE_NETWORKS'], primary: ['CORPORATE_REGISTRY', 'FINANCIAL_MARKETS'] } },
  { id: 2, style: 'formal military terminology, empty UI', intake: intake('Execute target system analysis on network registries.'),
    expect: { capabilities: ['ORDER_OF_BATTLE_NETWORKS'], primary: ['CORPORATE_REGISTRY'] } },
  { id: 3, style: 'conflict: text wants public-safety telemetry, UI set to News/Realtime only',
    intake: intake('Priority is public-safety telemetry: pull flight tracks and vessel AIS gaps around the port for the last 72 hrs.', ['FIRST_ALERT_FEED'], ['News']),
    expect: { capabilities: ['FORCE_PROTECTION_PUBLIC_SAFETY', 'PATTERN_OF_LIFE'], primary: ['CRIME_PUBLIC_SAFETY'], secondary: ['REALTIME_MONITORING'] } },
  { id: 4, style: 'formal I&W, empty UI', intake: intake('Provide I&W on PLA mobilization indicators across the strait; flag anomalous activity ASAP.'),
    expect: { capabilities: ['INDICATIONS_AND_WARNING'], primary: ['REALTIME_MONITORING'] } },
  { id: 5, style: 'POL text with matching UI scopes',
    intake: intake('Build a pattern of life on the cartel logistics cell - daily routine, vehicle movements, bed-down locations.', ['GEOSPATIAL_OPERATING_PICTURE', 'TEMPORAL_INTEGRITY']),
    expect: { capabilities: ['PATTERN_OF_LIFE'], primary: ['CRIME_PUBLIC_SAFETY'], secondary: ['GEOPOLITICAL_RISK'] } },
  { id: 6, style: 'information environment with matching UI scopes',
    intake: intake("Map the adversary's information environment: who is pushing the narrative, the propaganda outlets and the bot networks behind them.", ['POLARIZATION_ASSESSMENT', 'PERSPECTIVE_ASSESSMENT']),
    expect: { capabilities: ['INFORMATION_ENVIRONMENT'], primary: ['INFORMATION_INTEGRITY'], secondary: ['POLICY_RESEARCH'] } },
  { id: 7, style: 'order of battle with attribution scope',
    intake: intake('Order of battle for the militia: command structure, key leaders and funding streams.', ['ATTRIBUTION_ASSESSMENT']),
    expect: { capabilities: ['ORDER_OF_BATTLE_NETWORKS'], primary: ['PEOPLE_SOURCING', 'FINANCIAL_MARKETS'], secondary: ['CORPORATE_REGISTRY'] } },
  { id: 8, style: 'messy chat with a typo, focus only',
    intake: intake('need eyes on the disinfo campaign pushing fake ceasefire claims - check credibilty of the sources pls', [], ['Social Media']),
    expect: { capabilities: ['INFORMATION_ENVIRONMENT'], primary: ['INFORMATION_INTEGRITY'], secondary: ['OPEN_WEB_INTEL'] } },
  { id: 9, style: 'document and media exploitation, shorthand',
    intake: intake('exploit the captured phones + docs from the raid; pull the imagery and any video, extract the brand assets off their site', [], ['Images']),
    expect: { capabilities: ['DOCUMENT_AND_MEDIA_EXPLOITATION'], primary: ['MEDIA_EXTRACTION'] } },
  { id: 10, style: 'identity intelligence, empty UI', intake: intake('Background on the new defense minister - biographic profile, identity intelligence, LinkedIn footprint.'),
    expect: { capabilities: ['IDENTITY_INTELLIGENCE'], primary: ['PEOPLE_SOURCING'] } },
  { id: 11, style: 'PMESII with Government focus',
    intake: intake('Country stability outlook for Niger: PMESII political and economic factors, sanctions exposure.', [], ['Government']),
    expect: { capabilities: ['OPERATIONAL_ENVIRONMENT'], primary: ['GEOPOLITICAL_RISK', 'FINANCIAL_MARKETS'], secondary: ['POLICY_RESEARCH'] } },
  { id: 12, style: 'policy research, empty UI', intake: intake('Pull the legislation and think-tank research on the new export control rule.'),
    expect: { capabilities: ['OPERATIONAL_ENVIRONMENT'], primary: ['POLICY_RESEARCH'] } },
  { id: 13, style: 'conflict: financial network text, UI set to First Alert Feed and News',
    intake: intake('Track equity price moves and shareholder filings for the shell company network.', ['FIRST_ALERT_FEED'], ['News']),
    expect: { capabilities: ['ORDER_OF_BATTLE_NETWORKS'], primary: ['FINANCIAL_MARKETS', 'CORPORATE_REGISTRY'], secondary: ['REALTIME_MONITORING', 'OPEN_WEB_INTEL'] } },
  { id: 14, style: 'UI only, text names no capability',
    intake: intake('Run the standard package for the Horn of Africa desk.', ['FIRST_ALERT_FEED', 'SOURCE_DISCOVERY'], ['News']),
    expect: { capabilities: ['INDICATIONS_AND_WARNING'], primary: ['REALTIME_MONITORING', 'OPEN_WEB_INTEL'] } },
  { id: 15, style: 'negation overrides the text and a Corporate focus',
    intake: intake("Map the front company's ownership chain and directors, but do not pull any market or financial data.", [], ['Corporate']),
    expect: { capabilities: ['ORDER_OF_BATTLE_NETWORKS'], primary: ['CORPORATE_REGISTRY', 'PEOPLE_SOURCING'], excluded: ['FINANCIAL_MARKETS'] } },
  { id: 16, style: 'formal counter threat finance',
    intake: intake('Develop the threat network: link analysis of procurement agents, beneficial owners and bank accounts (CTF).'),
    expect: { capabilities: ['ORDER_OF_BATTLE_NETWORKS'], primary: ['PEOPLE_SOURCING', 'CORPORATE_REGISTRY', 'FINANCIAL_MARKETS'] } },
  { id: 17, style: 'reference holdings, run-on request',
    intake: intake("Find the 1998 edition of the author's memoir, the ISBN and library holdings, plus our internal SOP wiki page on source handling."),
    expect: { capabilities: ['BASIC_INTELLIGENCE_REFERENCE'], primary: ['BOOKS_WIKI'] } },
  { id: 18, style: 'I&W over open sources, empty UI',
    intake: intake('Scour forums, Telegram channels and dark web markets for early warning of an attack on the pipeline.'),
    expect: { capabilities: ['INDICATIONS_AND_WARNING', 'OPEN_SOURCE_COLLECTION'], primary: ['OPEN_WEB_INTEL'] } },
  { id: 19, style: 'force protection, crime asks',
    intake: intake('Burglary and assault trends near the base housing - pull police reports and crime stats for force protection.'),
    expect: { capabilities: ['FORCE_PROTECTION_PUBLIC_SAFETY'], primary: ['CRIME_PUBLIC_SAFETY'] } },
  { id: 20, style: 'terse all caps; text excludes the News focus',
    intake: intake('OSINT SWEEP: PAI ON TARGET CO + EXECS, NO NEWS', [], ['News']),
    expect: { capabilities: ['OPEN_SOURCE_COLLECTION', 'IDENTITY_INTELLIGENCE'], primary: ['OPEN_WEB_INTEL', 'PEOPLE_SOURCING'], excluded: ['REALTIME_MONITORING'] } },
  { id: 21, style: 'technical analysis baseline, empty UI',
    intake: intake('Technical Analyst: Review the battlefield telemetry and update the target country\'s military matrix for any identified armor variants.'),
    expect: { capabilities: ['TECHNICAL_BASELINE'], primary: ['REFERENCE_HOLDINGS'] } },
];

export type CaseOutcome = {
  case: SimulationCase; result: GatewayResult; binding: ToolBinding;
  checks: { concept: boolean; category: boolean; rows: boolean; activeWhereConnected: boolean };
  failures: string[];
};

/** Runs every case through the gateway and the Mission Tool Map, checking concept, category and database binding. */
export async function runSimulation(reader: MissionToolMapReader, map: CategoryToolRow[], cases = SIMULATION_CASES): Promise<CaseOutcome[]> {
  const connectedCategories = new Set(map.filter(row => row.renderable && row.agentIds.length).map(row => row.category));
  const profiles = mapProfiles(map);
  const semantic = await semanticLookup(cases.map(item => item.intake.raw_text_prompt));
  const outcomes: CaseOutcome[] = [];
  for (const item of cases) {
    const result = resolveIntake(item.intake, { profiles, semantic });
    const binding = await bindTools(result, reader);
    const failures: string[] = [];
    const inferred = new Set(result.intents.map(intent => intent.capability));
    const grounded = result.intents.every(intent => intent.grounding.citations.length > 0);
    const concept = item.expect.capabilities.every(capability => inferred.has(capability)) && grounded;
    if (!concept) failures.push(`expected ${item.expect.capabilities.join(', ')}; inferred ${[...inferred].join(', ') || 'nothing'}`);
    const primary = new Set(result.categories.filter(entry => entry.priority === 'primary').map(entry => entry.category));
    const present = new Set(result.categories.map(entry => entry.category));
    const category = item.expect.primary.every(entry => primary.has(entry)) && (item.expect.secondary ?? []).every(entry => present.has(entry))
      && (item.expect.excluded ?? []).every(entry => !present.has(entry));
    if (!category) failures.push(`expected primary ${item.expect.primary.join(', ')}; resolved ${result.categories.map(entry => `${entry.category}(${entry.priority})`).join(', ')}`);
    const rows = binding.categories.every(entry => entry.active.length + entry.planned.length > 0)
      && binding.toolIds.every(toolId => map.some(row => row.toolId === toolId && row.renderable));
    if (!rows) failures.push('a resolved category references no row in the Mission Tool Map');
    const activeWhereConnected = binding.categories.every(entry => !connectedCategories.has(entry.category) || entry.active.length > 0);
    if (!activeWhereConnected) failures.push('a category with a connected server bound no active tool');
    outcomes.push({ case: item, result, binding, checks: { concept, category, rows, activeWhereConnected }, failures });
  }
  return outcomes;
}

const cell = (text: string) => text.replace(/\|/g, '\\|').replace(/\n/g, ' ');

function servers(rows: CategoryToolRow[]): string {
  const source = (key: string) => key.startsWith('native:') ? key : key.replace(/^(provider_|registry:)/, '').split(':')[0];
  const names = [...new Set(rows.map(row => `${source(row.key)}${CATALOG_KEYS.has(row.key) ? ' (catalog, once connected)' : ''}`))];
  return names.slice(0, 3).join(', ') + (names.length > 3 ? ` +${names.length - 3}` : '');
}

/** The diagnostic matrix: input and toggles, inferred doctrinal intent, resolved categories and the tools bound. */
export function markdownMatrix(outcomes: CaseOutcome[]): string {
  const lines = [
    '| # | Input string / Active UI toggles | Inferred doctrinal intent (grounded in JP 2-0) | Resolved Abstract_MCP_Category (Final = 0.5·V + 0.3·L + 0.2·U) | Targeted database tool IDs activated (Pass/Fail) |',
    '|---|---|---|---|---|',
  ];
  for (const outcome of outcomes) {
    const { intake: state, style } = outcome.case;
    const ui = [state.ui_feature_scopes.length ? `scopes: ${state.ui_feature_scopes.join(', ')}` : '', state.ui_collection_focus.length ? `focus: ${state.ui_collection_focus.join(', ')}` : ''].filter(Boolean).join('; ') || 'UI: empty';
    const intents = outcome.result.intents.map(intent => {
      const cite = intent.grounding.citations.find(citation => citation.publication === 'JP-2-0') ?? intent.grounding.citations[0];
      const via = intent.sources.includes('text') ? intent.matches.slice(0, 3).map(match => match.via === 'alias' ? `"${match.phrase}"→${match.term}` : `"${match.phrase}"`).join(', ') : 'UI scope';
      return `**${intent.label}** — ${cite ? `${cite.publication === 'JP-2-0' ? 'JP 2-0' : cite.publication} p.${cite.page} ("${intent.grounding.term}")` : 'uncited'}; via ${via}`;
    }).join('<br>') || 'none';
    const note = outcome.result.notes.find(text => /priority|excluded|no UI selection/.test(text));
    const spelling = outcome.result.notes.find(text => text.startsWith('Spelling:'));
    const final = (category: string) => outcome.result.scores?.find(score => score.category === category)?.final ?? 0;
    const categories = [
      ...outcome.result.categories.map(entry => entry.priority === 'primary' ? `**${entry.category}** (${final(entry.category)})` : `${entry.category} (secondary, ${final(entry.category)})`),
      ...outcome.result.excluded.map(entry => `~~${entry.category}~~ (excluded by text)`),
      ...(note ? [`*${note.split(':')[0]}*`] : []),
      ...(spelling ? [`*${spelling}*`] : []),
    ].join('<br>');
    const bound = outcome.binding.categories.map(entry => {
      if (entry.active.length) return `${entry.category}: ${entry.active.length} active on ${servers(entry.active)} (\`${entry.active[0].toolId}\`…)`;
      return `${entry.category}: 0 active — ${entry.planned.length} planned rows (${servers(entry.planned)})`;
    }).join('<br>');
    const checks = outcome.checks;
    const verdict = checks.concept && checks.category && checks.rows && checks.activeWhereConnected ? outcome.binding.status : 'FAIL';
    lines.push(`| ${outcome.case.id} | ${cell(`"${state.raw_text_prompt}"`)}<br>*${cell(ui)}* — ${cell(style)} | ${cell(intents)} | ${cell(categories)} | **${verdict}**<br>${cell(bound)} |`);
  }
  return lines.join('\n');
}
