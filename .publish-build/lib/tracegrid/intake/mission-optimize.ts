import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex } from '@noble/hashes/utils.js';
import { agentContracts, unauthorizedSources } from '../agent-contracts';
import type { Mission } from '../intelligence-types';
import { PROVIDERS } from '../provider-catalog';
import { RuntimeFailure } from '../runtime/contracts';
import { sourceIds } from '../source-governance';
import { coherentCue, coherentSpan } from './coherence';
import { descriptorKeys } from './contracts';
import { distinctive, sourceAlignsWithMission } from './mission-anchor';
import { unknownDetail } from './prefill';
import { executionRequestText } from './qualification';
import { stripSuggestionLabels } from './suggestion-labels';

/**
 * Owner-locked Axiom Forge optimize formula. See docs/governance/axiom-forge-optimize-lock.md.
 * Only repository owner Quintin may approve a change to this file.
 */
export const OPTIMIZATION_FORMULA = 'axiom-forge-optimize/6';
/** Same fourteen steps as the locked agentic loop. Kept here so the intake page does not load the execution package. */
export const OPTIMIZATION_LOOP = [
  'Read the assigned mission task', 'Load governing context', 'Review mission feedback',
  'Define the task boundary', 'Form an execution plan', 'Select tools and conduits',
  'Execute the assigned task', 'Evaluate the result', 'Check gaps and contradictions',
  'Recover or extend only within authorization', 'Determine task status',
  'Perform the AxiomForge self-check', 'Complete the structured handoff', 'Queue post-mission learning and remain available',
] as const;
export const OPTIMIZATION_DIRECTIVE = 'missionConstraints.intake.optimization is the owner-locked Axiom Forge optimization for this run. TraceGrid regenerated it on the server from the current mission with the approved formula. The Planning Agent and Mission Conductor plan with its endstate, lanes, tools, sources and loop bindings, and Axiom Forge curates each assigned agent with its lane line. It restates the mission inside the existing scope. It adds no source, tool grant or scope, it does not replace the locked foundation, and it is not evidence.';
const BRIEF_LIMIT = 4000;

export type OptimizationCatalog = {
  contracts: readonly { id: string; lane: string; sources: readonly string[]; focus: readonly string[] }[];
  providers: readonly { id: string; name: string; kind: 'mcp' | 'api'; agentIds: readonly string[] }[];
  sources: readonly string[];
  privateSources: readonly string[];
  collectors: readonly string[];
  doctrineTools: Readonly<Record<string, { primary: string; backup: string; exception?: string }>>;
};
export type OptimizationOptions = { connectedMcp?: readonly string[]; catalog?: OptimizationCatalog };
export type Optimization = { formula: string; endstate: string; brief: string };

const liveCatalog: OptimizationCatalog = {
  contracts: agentContracts,
  providers: PROVIDERS,
  sources: sourceIds,
  privateSources: unauthorizedSources,
  collectors: ['a3', 'a4', 'a5', 'a7'],
  doctrineTools: { a3: { primary: 'rtrvr-mcp', backup: 'notte-mcp', exception: 'or when the page needs a proxy or is hard to navigate' } },
};

const squash = (value: string) => value.replace(/\s+/g, ' ').trim();
const period = (value: string) => /[.!?。！？؟।॥]$/u.test(value) ? value : `${value}.`;
const titled = (key: string) => `${key[0].toUpperCase()}${key.slice(1)}`;

/** Cuts within the UTF-16 limit without splitting a character, at a space or an ideographic pause when one is near the end. */
function cut(value: string, limit: number) {
  const text = squash(value);
  if (text.length <= limit) return text;
  let head = '';
  for (const char of text) { if (head.length + char.length > limit) break; head += char; }
  const space = head.lastIndexOf(' ');
  const pause = Math.max(head.lastIndexOf('。'), head.lastIndexOf('，'), head.lastIndexOf('、'), head.lastIndexOf('،'));
  const at = space > limit * 0.6 ? space : pause > limit * 0.6 ? pause + 1 : -1;
  return (at > 0 ? head.slice(0, at) : head).replace(/[,;:、，\s]+$/u, '');
}

function series(items: readonly string[]) {
  if (items.length <= 1) return items.join('');
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`;
}

function firstSentence(value: string) {
  const text = squash(value);
  const sentence = text.split(/(?<=[.!?])\s+|(?<=[。！？؟।॥])\s*/u)[0] ?? '';
  return sentence.length >= 10 ? sentence : text;
}

/** Named foreign localities with their main languages and common aliases. Ambiguous names such as Jordan and Georgia are left out. */
const LOCALITIES: readonly (readonly [string, readonly string[], readonly string[]])[] = [
  ['Afghanistan', ['Pashto', 'Dari'], ['Afghan']], ['Algeria', ['Arabic', 'French'], ['Algerian']], ['Argentina', ['Spanish'], ['Argentine']], ['Armenia', ['Armenian'], []],
  ['Australia', ['English'], ['Australian']], ['Austria', ['German'], ['Austrian']], ['Azerbaijan', ['Azerbaijani'], []], ['Bahamas', ['English'], []], ['Bangladesh', ['Bengali'], []],
  ['Belarus', ['Belarusian', 'Russian'], []], ['Belgium', ['Dutch', 'French'], ['Belgian']], ['Bolivia', ['Spanish'], []], ['Brazil', ['Portuguese'], ['Brazilian']], ['Cambodia', ['Khmer'], []],
  ['Cameroon', ['French', 'English'], []], ['Canada', ['English', 'French'], ['Canadian']], ['Chile', ['Spanish'], ['Chilean']], ['China', ['Chinese'], ['Chinese', 'PRC']], ['Colombia', ['Spanish'], ['Colombian']],
  ['Cuba', ['Spanish'], ['Cuban']], ['Czech Republic', ['Czech'], ['Czechia']], ['Denmark', ['Danish'], []], ['Ecuador', ['Spanish'], []], ['Egypt', ['Arabic'], ['Egyptian']], ['Estonia', ['Estonian'], []],
  ['Ethiopia', ['Amharic'], ['Ethiopian']], ['Finland', ['Finnish'], []], ['France', ['French'], []], ['Germany', ['German'], ['German']], ['Ghana', ['English', 'Twi'], []], ['Greece', ['Greek'], []],
  ['Greenland', ['Greenlandic', 'Danish'], []], ['Haiti', ['Haitian Creole', 'French'], ['Haitian']], ['Hungary', ['Hungarian'], []], ['India', ['Hindi', 'English'], ['Indian']],
  ['Indonesia', ['Indonesian'], ['Indonesian']], ['Iran', ['Persian'], ['Iranian']], ['Iraq', ['Arabic', 'Kurdish'], ['Iraqi']], ['Ireland', ['English', 'Irish'], []], ['Israel', ['Hebrew', 'Arabic'], ['Israeli']],
  ['Italy', ['Italian'], ['Italian']], ['Japan', ['Japanese'], ['Japanese']], ['Kazakhstan', ['Kazakh', 'Russian'], []], ['Kenya', ['Swahili', 'English'], ['Kenyan']], ['Lebanon', ['Arabic', 'French'], ['Lebanese']],
  ['Libya', ['Arabic'], ['Libyan']], ['Malaysia', ['Malay'], ['Malaysian']], ['Mali', ['French', 'Bambara'], []], ['Mexico', ['Spanish'], ['Mexican']], ['Morocco', ['Arabic', 'French'], ['Moroccan']],
  ['Myanmar', ['Burmese'], []], ['Nepal', ['Nepali'], []], ['Netherlands', ['Dutch'], ['Dutch']], ['New Zealand', ['English', 'Māori'], []], ['Nigeria', ['English', 'Hausa', 'Yoruba', 'Igbo'], ['Nigerian']],
  ['North Korea', ['Korean'], ['DPRK']], ['Norway', ['Norwegian'], []], ['Pakistan', ['Urdu', 'English'], ['Pakistani']], ['Panama', ['Spanish'], []], ['Peru', ['Spanish'], []],
  ['Philippines', ['Filipino', 'English'], ['Filipino', 'Philippine']], ['Poland', ['Polish'], ['Polish']], ['Portugal', ['Portuguese'], []], ['Qatar', ['Arabic'], []], ['Romania', ['Romanian'], []],
  ['Russia', ['Russian'], ['Russian']], ['Saudi Arabia', ['Arabic'], ['Saudi']], ['Senegal', ['French', 'Wolof'], []], ['Serbia', ['Serbian'], []], ['Somalia', ['Somali', 'Arabic'], ['Somali']],
  ['South Africa', ['English', 'Zulu', 'Afrikaans'], []], ['South Korea', ['Korean'], ['ROK']], ['Spain', ['Spanish'], []], ['Sri Lanka', ['Sinhala', 'Tamil'], []], ['Sudan', ['Arabic'], ['Sudanese']],
  ['Sweden', ['Swedish'], []], ['Switzerland', ['German', 'French', 'Italian'], ['Swiss']], ['Syria', ['Arabic'], ['Syrian']], ['Taiwan', ['Chinese'], ['Taiwanese']], ['Tanzania', ['Swahili', 'English'], []],
  ['Thailand', ['Thai'], []], ['Tunisia', ['Arabic', 'French'], []], ['Türkiye', ['Turkish'], ['Turkey']], ['Uganda', ['English', 'Swahili'], []], ['Ukraine', ['Ukrainian'], ['Ukrainian']],
  ['United Arab Emirates', ['Arabic'], ['UAE']], ['United Kingdom', ['English'], ['UK', 'Britain', 'British']], ['Venezuela', ['Spanish'], ['Venezuelan']], ['Vietnam', ['Vietnamese'], ['Vietnamese']],
  ['Yemen', ['Arabic'], ['Yemeni']], ['Zimbabwe', ['English', 'Shona'], []],
];
/** Country names written in the country's own language. Homographs are left out, such as المغرب (also the evening prayer) and
 * قطر (also diameter), or guarded, such as 中国地方 (a region of Japan) and 북한산 (a mountain in Seoul). */
const NATIVE_NAMES: Readonly<Record<string, readonly string[]>> = {
  Afghanistan: ['افغانستان'], Algeria: ['Algérie'], Austria: ['Österreich'], Belarus: ['Беларусь', 'Беларуси'], Belgium: ['België', 'Belgique'], Brazil: ['Brasil'],
  Cameroon: ['Cameroun'], China: ['中国', '中國'], 'Czech Republic': ['Česko', 'Česká republika'], Denmark: ['Danmark'], Egypt: ['مصر'], Ethiopia: ['ኢትዮጵያ'],
  Finland: ['Suomi'], Germany: ['Deutschland'], Greece: ['Ελλάδα', 'Ελλάδας'], Haiti: ['Haïti'], Hungary: ['Magyarország'], India: ['भारत'], Iran: ['ایران', 'إيران'],
  Iraq: ['العراق'], Israel: ['ישראל', 'إسرائيل'], Italy: ['Italia'], Japan: ['日本'], Kazakhstan: ['Қазақстан', 'Казахстан', 'Казахстана', 'Казахстане'], Lebanon: ['لبنان'],
  Libya: ['ليبيا'], Mexico: ['México'], Morocco: ['Maroc'], Netherlands: ['Nederland'], 'North Korea': ['북한', '北朝鮮'], Norway: ['Norge'], Pakistan: ['پاکستان'],
  Panama: ['Panamá'], Peru: ['Perú'], Philippines: ['Pilipinas'], Poland: ['Polska'], Romania: ['România'], Russia: ['Россия', 'России', 'Россию', 'Россией', 'Российская Федерация', 'Российской Федерации'],
  'Saudi Arabia': ['السعودية'], Senegal: ['Sénégal'], Serbia: ['Србија', 'Srbija'], Somalia: ['Soomaaliya'], 'South Korea': ['한국', '대한민국', '韓国'], Spain: ['España'],
  Sudan: ['السودان'], Sweden: ['Sverige'], Switzerland: ['Schweiz', 'Suisse', 'Svizzera'], Syria: ['سوريا', 'سورية'], Taiwan: ['台湾', '台灣', '臺灣'], Thailand: ['ไทย'],
  Tunisia: ['Tunisie', 'تونس'], Ukraine: ['Україна', 'України', 'Україні', 'Україну', 'Україною', 'Украина', 'Украины', 'Украине', 'Украину', 'Украиной'], Vietnam: ['Việt Nam'], Yemen: ['اليمن'],
};
const GUARDS: Readonly<Record<string, string>> = { Indian: '(?! Ocean)', 中国: '(?!地方)', 북한: '(?!산)' };
const escapeText = (value: string) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const bounded = (name: string) => new RegExp(`(?<![\\p{L}\\p{N}])${escapeText(name)}(?![\\p{L}\\p{N}])${GUARDS[name] ?? ''}`, 'u');
/** Particles attach after a name in scripts without word spacing and in Korean. Prepositions and articles attach before it in Arabic and Hebrew. */
function nativePattern(name: string) {
  if (/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Thai}]/u.test(name)) return new RegExp(`${escapeText(name)}${GUARDS[name] ?? ''}`, 'u');
  const forms = /\p{Script=Hebrew}/u.test(name) ? [`[והבכלמש]{0,2}${escapeText(name)}`]
    : !/\p{Script=Arabic}/u.test(name) ? [escapeText(name)]
      : name.startsWith('ال') ? [`[وفبك]?${escapeText(name)}`, `[وف]?لل${escapeText(name.slice(2))}`] : [`[وفبلك]?${escapeText(name)}`];
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${forms.join('|')})(?![\\p{L}\\p{N}])`, 'u');
}
const localityPatterns = LOCALITIES.map(([country, languages, aliases]) => ({ country, languages, pattern: [...[country, ...aliases].map(bounded), ...(NATIVE_NAMES[country] ?? []).map(nativePattern)] }));
const unitedStates = /(?<![\p{L}\p{N}])(?:United States|U\.S\.A?\.?|USA|Americans?|(?<!(?:Latin|South|Central) )America|Washington|Pentagon|Congress|White House|FBI|CIA|NSA|FDA|NASA|CDC|FEMA|Alabama|Alaska|Arizona|Arkansas|California|Colorado|Connecticut|Delaware|Florida|Hawaii|Idaho|Illinois|Indiana|Iowa|Kansas|Kentucky|Louisiana|Maine|Maryland|Massachusetts|Michigan|Minnesota|Mississippi|Missouri|Montana|Nebraska|Nevada|New Hampshire|New Jersey|New Mexico|New York|North Carolina|North Dakota|Ohio|Oklahoma|Oregon|Pennsylvania|Rhode Island|South Carolina|South Dakota|Tennessee|Texas|Utah|Vermont|Virginia|Wisconsin|Wyoming|Seattle|Chicago|Boston|Denver|Austin|Phoenix|Portland|Los Angeles|San Francisco|Houston|Dallas|Miami|Atlanta|Philadelphia|Detroit|Estados Unidos|États-Unis|Vereinigte Staaten|Marekani|Amerika Serikat|Hoa Kỳ|ABD|Nuevo México|Nouveau-Mexique)(?![\p{L}\p{N}])|アメリカ|米国|美国|미국|أمريكا|الولايات المتحدة|واشنطن|آمریکا|ایالات متحده|США|Америк|अमेरिका/u;
const SCRIPTS: readonly (readonly [RegExp, string])[] = [
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, 'Japanese'], [/\p{Script=Hangul}/u, 'Korean'], [/\p{Script=Han}/u, 'Chinese'],
  [/[ٹڈڑںے]/u, 'Urdu'], [/[پچژگ]/u, 'Persian'], [/\p{Script=Arabic}/u, 'Arabic'], [/[ґєії]/iu, 'Ukrainian'], [/\p{Script=Cyrillic}/u, 'Russian or another Cyrillic-script language'],
  [/\p{Script=Devanagari}/u, 'Hindi or another Devanagari-script language'], [/\p{Script=Bengali}/u, 'Bengali'], [/\p{Script=Tamil}/u, 'Tamil'], [/\p{Script=Thai}/u, 'Thai'],
  [/\p{Script=Hebrew}/u, 'Hebrew'], [/\p{Script=Greek}/u, 'Greek'], [/\p{Script=Georgian}/u, 'Georgian'], [/\p{Script=Armenian}/u, 'Armenian'], [/\p{Script=Ethiopic}/u, 'Amharic or Tigrinya'],
  [/\p{Script=Khmer}/u, 'Khmer'], [/\p{Script=Lao}/u, 'Lao'], [/\p{Script=Myanmar}/u, 'Burmese'], [/\p{Script=Sinhala}/u, 'Sinhala'], [/\p{Script=Gurmukhi}/u, 'Punjabi'],
];
const LATIN: readonly (readonly [string, RegExp | null, RegExp | null])[] = [
  ['Vietnamese', /[ơưđ]|[ạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/iu, null],
  ['Turkish', /[ğı]|İ/u, null],
  ['Polish', /[ąęłńśźż]/iu, null],
  ['Portuguese', /[ãõ]/iu, /(?<![\p{L}])(?:da|do|dos|das|para|que|em|uma|possa|não)(?![\p{L}])/giu],
  ['Spanish', /[ñ¿¡áéíóú]/iu, /(?<![\p{L}])(?:el|del|los|las|para|que|pueda|una|por|con)(?![\p{L}])/giu],
  ['French', /[éèêàçœùû]/iu, /(?<![\p{L}])(?:le|les|des|du|une|pour|dans|avec|afin|puisse|et)(?![\p{L}])/giu],
  ['German', /[äöüß]/iu, /(?<![\p{L}])(?:und|der|das|den|dem|nicht|für|damit|von|kann|mit)(?![\p{L}])/giu],
  ['Indonesian', null, /(?<![\p{L}])(?:yang|dan|untuk|dari|dengan|agar|bisa|tidak|pelabuhan|laporan)(?![\p{L}])/giu],
  ['Swahili', null, /(?<![\p{L}])(?:ya|wa|kwa|katika|ili|huko|aweze|ripoti|kufanya|bandari)(?![\p{L}])/giu],
];

/** Localities named in the mission in the order it names them, the languages it is written in, and whether it names the United States.
 * Reads only the mission text. */
function localization(text: string) {
  const newMexico = /New Mexico|Nuevo México|Nouveau-Mexique/.test(text);
  const localities = localityPatterns
    .map(item => ({ ...item, at: Math.min(...item.pattern.map(pattern => { const at = text.search(pattern); return at < 0 ? Infinity : at; })) }))
    .filter(item => item.at < Infinity && (item.country !== 'Mexico' || !newMexico))
    .sort((left, right) => left.at - right.at)
    .slice(0, 4);
  // Japanese, Persian, Urdu and Ukrainian share letters with Chinese, Arabic and Russian, so those labels need a sentence of their own.
  const sentences = text.split(/(?<=[.!?。！？؟।॥])\s*|\n+/u);
  const ownChinese = sentences.some(sentence => !/[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(sentence) && (sentence.match(/\p{Script=Han}/gu)?.length ?? 0) >= 6);
  const ownArabic = sentences.some(sentence => !/[ٹڈڑںےپچژگکی]/u.test(sentence) && (sentence.match(/\p{Script=Arabic}+/gu)?.length ?? 0) >= 3);
  const ownRussian = sentences.some(sentence => /[ыэъё]/iu.test(sentence) && !/[ґєії]/iu.test(sentence));
  const written = new Set<string>();
  for (const [pattern, label] of SCRIPTS) if (pattern.test(text) && !(label === 'Chinese' && written.has('Japanese') && !ownChinese) && !(label === 'Arabic' && (written.has('Urdu') || written.has('Persian')) && !ownArabic) && !(label.startsWith('Russian') && written.has('Ukrainian') && !ownRussian)) written.add(label);
  for (const [label, letters, words] of LATIN) {
    const hits = words ? new Set((text.match(words) ?? []).map(word => word.toLowerCase())).size : 0;
    const marked = letters ? letters.test(text) : false;
    if (words ? (marked && hits >= 2) || hits >= 3 || (!letters && hits >= 2) : marked) written.add(label);
  }
  // A named locality confirms which language a generic script label stands for, so the language takes the label's place.
  const named = localities.flatMap(item => item.languages);
  const confirmed = [...written].map(label => label.includes(' or another ') && named.includes(label.split(' ')[0]) ? label.split(' ')[0] : label);
  const languages = [...new Set([...confirmed, ...named])].filter(language => language !== 'English').slice(0, 6);
  return { localities: localities.map(item => item.country), languages, unitedStates: unitedStates.test(text) };
}

function unspacedScript(text: string) {
  const letters = text.match(/\p{L}/gu)?.length ?? 0;
  const dense = text.match(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Myanmar}]/gu)?.length ?? 0;
  return letters > 0 && dense / letters > 0.3;
}

/** The request the run itself uses. The formula never reads a Teable table. */
function requestOf(mission: Mission) {
  return stripSuggestionLabels(executionRequestText(mission));
}

function eligibilityOf(request: string): { ok: true } | { ok: false; reason: string } {
  if (request.length < 10) return { ok: false, reason: 'Write the mission objective first. Axiom Forge optimize works from at least ten characters of your own request.' };
  if (!coherentSpan(request)) return { ok: false, reason: 'Rewrite the objective as a clear request first. Axiom Forge optimize only works from a request that can start a run.' };
  return { ok: true };
}

export function optimizationEligibility(mission: Mission) {
  return eligibilityOf(requestOf(mission));
}

/** Enabled MCP connections that passed their last check. Matches the runtime availability rule. */
export function connectedMcpProviders(connections: readonly { kind: string; enabled: boolean; health: string; lastCheckedAt?: string | null; providerId?: string }[]): string[] {
  return [...new Set(connections.filter(item => item.kind === 'mcp' && item.enabled && item.health === 'Connected' && item.lastCheckedAt && item.providerId).map(item => item.providerId as string))];
}

/** Public sources this mission already covers. A selected scope stays selected and a full scope stays full. Private channels are never listed.
 * A foreign-centric mission lists foreign categories first and U.S. categories last. */
export function optimizationSources(mission: Mission, catalog: OptimizationCatalog = liveCatalog, foreignFirst = false): string[] {
  const hidden = new Set(catalog.privateSources);
  if (mission.sourceScope?.mode === 'selected') {
    const chosen = new Set<string>(mission.sourceScope.sources);
    return catalog.sources.filter(id => chosen.has(id) && !hidden.has(id));
  }
  const collectors = catalog.contracts.filter(contract => catalog.collectors.includes(contract.id));
  const collectable = new Set(collectors.flatMap(contract => [...contract.sources]));
  const preferred = focusSources(mission, catalog);
  const open = catalog.sources.filter(id => !hidden.has(id) && collectable.has(id));
  if (!foreignFirst) return [...open.filter(id => preferred.has(id)), ...open.filter(id => !preferred.has(id))];
  const rest = open.filter(id => !id.startsWith('foreign-') && !id.startsWith('us-'));
  return [...open.filter(id => id.startsWith('foreign-')), ...rest.filter(id => preferred.has(id)), ...rest.filter(id => !preferred.has(id)), ...open.filter(id => id.startsWith('us-'))];
}

function focusSources(mission: Mission, catalog: OptimizationCatalog) {
  const focus = new Set<string>(mission.focus ?? []);
  return new Set(catalog.contracts.filter(contract => catalog.collectors.includes(contract.id) && contract.focus.some(item => focus.has(item))).flatMap(contract => [...contract.sources]));
}

/** Typed cues first, then the Mission Conductor's grounded analysis. Unknown or incoherent cues do not count. */
function cuesOf(mission: Mission) {
  const cues = {} as Record<typeof descriptorKeys[number], string>;
  for (const key of descriptorKeys) {
    const typed = mission.intake?.details?.[key]?.trim() ?? '';
    const analysed = mission.intake?.qualification?.descriptors?.[key]?.value?.trim() ?? '';
    cues[key] = squash([typed, analysed].find(value => value.length >= 3 && !unknownDetail.test(value) && coherentCue(value)) ?? '');
  }
  return cues;
}

/** The Mission Conductor's grounded objective first, then the user's own words in the order the run reads them. */
function objectiveOf(mission: Mission, request: string) {
  const analysed = squash(mission.intake?.qualification?.objective ?? '');
  if (analysed.length >= 10 && coherentSpan(analysed)) return analysed;
  const typed = [stripSuggestionLabels(mission.description ?? ''), mission.intake?.draft ?? '', ...(mission.intake?.messages ?? []).filter(message => message.role === 'user').map(message => message.content)];
  for (const text of typed.map(squash)) if (text.length >= 10 && coherentSpan(text)) return firstSentence(text);
  return firstSentence(request);
}

function endstateOf(objective: string, purpose: string, goalLimit = 400, purposeLimit = 160) {
  const goal = period(cut(objective, goalLimit));
  const why = cut(purpose, purposeLimit);
  return why && !goal.toLowerCase().includes(why.toLowerCase()) ? `${goal} Purpose: ${period(why)}` : goal;
}

const taskVerbs = new Set(['prepare', 'identify', 'find', 'write', 'draft', 'summarize', 'check', 'report', 'include', 'para', 'pueda', 'puisse', 'afin', 'pour', 'dans', 'avec', 'sobre', 'possa', 'agar', 'bisa', 'untuk', 'dari', 'dengan', 'huko', 'aweze', 'damit', 'kann', 'einer', 'eine']);

function subjectOf(mission: Mission, objective: string, cues: Record<typeof descriptorKeys[number], string>) {
  const name = squash(stripSuggestionLabels(mission.name ?? ''));
  if (name.length >= 3 && !/^(?:untitled|mission|new mission|draft)$/i.test(name)) return cut(name, 120);
  if (cues.who || cues.what) return cut([cues.who, cues.what].filter(Boolean).join(' '), 120);
  const marks = distinctive(objective).filter(mark => !taskVerbs.has(mark)).slice(0, 5);
  return marks.length ? marks.join(' ') : 'the stated mission';
}

/** A mission that does not name the United States is never planned onto a tool named for a U.S. entity. */
function toolPlan(agentId: string, catalog: OptimizationCatalog, connected: Set<string> | null, skipUsNamed: boolean) {
  const listed = catalog.providers.filter(provider => provider.kind === 'mcp' && provider.agentIds.includes(agentId) && !(skipUsNamed && unitedStates.test(provider.name)));
  const usable = connected ? listed.filter(provider => connected.has(provider.id)) : listed;
  let first = usable[0] ?? null;
  let backup = usable[1] ?? null;
  let exception = '';
  const doctrine = catalog.doctrineTools[agentId];
  if (doctrine) {
    const primary = usable.find(provider => provider.id === doctrine.primary) ?? null;
    const named = usable.find(provider => provider.id === doctrine.backup) ?? null;
    if (primary) {
      first = primary;
      backup = named ?? usable.find(provider => provider.id !== primary.id) ?? null;
      exception = named && doctrine.exception ? doctrine.exception : '';
    } else if (named) {
      first = named;
      backup = usable.find(provider => provider.id !== named.id) ?? null;
    }
  }
  return { first, backup, exception };
}

function toolLine(lane: string, plan: ReturnType<typeof toolPlan>, known: boolean) {
  if (!plan.first) return `No ${known ? 'connected ' : ''}MCP tool is listed for ${lane}. The Mission Conductor may task a connected MCP tool after plan acceptance or record the gap.`;
  const second = plan.backup ? `Use ${plan.backup.name} only after ${plan.first.name} fails${plan.exception ? `, ${plan.exception}` : ''}.` : 'After a failure, the second run uses a different reviewed tool for this agent.';
  return `Use ${plan.first.name} first. ${second}`;
}

type BriefLine = { text: string; order: number; rank: number; compact?: { text: string; rank: number } };
const requiredLength = (lines: readonly BriefLine[]) => lines.filter(line => line.rank === 0).reduce((total, line) => total + line.text.length + 1, 0);

/** Build the brief. Returns null when the request cannot start a run, or when its required lines cannot fit whole even in their
 * compact form, so nothing is optimized. A brief is never cut mid-sentence. */
export function buildOptimization(mission: Mission, options: OptimizationOptions = {}): Optimization | null {
  const request = requestOf(mission);
  if (!eligibilityOf(request).ok) return null;
  const catalog = options.catalog ?? liveCatalog;
  const connected = options.connectedMcp ? new Set(options.connectedMcp) : null;
  const cues = cuesOf(mission);
  const objective = objectiveOf(mission, request);
  const endstate = endstateOf(objective, cues.why);
  const subject = subjectOf(mission, objective, cues);
  const local = localization(`${request}\n${mission.name ?? ''}`);
  const localized = (local.localities.length > 0 || local.languages.length > 0) && !local.unitedStates;
  const inScope = optimizationSources(mission, catalog, localized);
  const scoped = new Set(inScope);
  const lines: BriefLine[] = [];
  const add = (text: string, order: number, rank = 0, compact?: BriefLine['compact']) => { if (text) lines.push({ text, order, rank, compact }); };
  const shortSubject = cut(subject, 60);
  const planLine = (named: string) => `Mission Conductor and Planning Agent: plan every lane below toward this endstate for ${named}. Every connected MCP tool and built-in skill stays available to both. Axiom Forge curates each assigned agent inside its standing contract, and the locked foundation stays in force.`;

  // The endstate field keeps the full endstate, so the brief's copy may be the compact one.
  add(`Endstate: ${endstate}`, 1, 0, { text: `Endstate: ${endstateOf(objective, cues.why, 160, 80)}`, rank: 0 });
  add(planLine(subject), 2, 0, { text: planLine(shortSubject), rank: 0 });
  if (local.localities.length) add(`Locality: ${series(local.localities)}.`, 2.5);
  if (local.languages.length) add(`Search and quote in ${series(local.languages)}, as well as English. Keep each quotation in its original language with its language tag for GRIDICON.`, 2.6);
  const foreignScope = inScope.some(id => id.startsWith('foreign-'));
  if ((local.localities.length || local.languages.length) && foreignScope) add(`Local context is recommended: tailor it to ${local.localities.length ? series(local.localities) : `sources in ${series(local.languages)}`}, including local norms, customs, traditions and slang.`, 4.5);
  if (localized && local.localities.length && inScope.some(id => id.startsWith('us-'))) add(`U.S. source categories serve this mission only when they report on ${series(local.localities)}.`, 5.5);
  const output = mission.outputLanguage?.mode === 'translated' ? ({ en: 'English', es: 'Spanish', fr: 'French', ar: 'Arabic' } as const)[mission.outputLanguage.language] : '';
  if (output) add(`Write findings in ${output}; keep quotations in their original language.`, 8.5);
  if (local.localities.length || local.languages.length) add('Record slang and idioms in the original language with a plain gloss. A gloss is not a quotation.', 8.6, 1);
  const collectors = catalog.contracts.filter(contract => catalog.collectors.includes(contract.id));
  for (const contract of collectors) {
    const covered = inScope.filter(id => contract.sources.includes(id));
    if (!covered.length) continue;
    add(`Curate ${contract.lane}: search ${covered.join(', ')}. ${toolLine(contract.lane, toolPlan(contract.id, catalog, connected, !local.unitedStates), Boolean(connected))}`, 3);
  }
  const shared = inScope.filter(id => collectors.filter(contract => contract.sources.includes(id)).length > 1);
  if (shared.length) add(`If a lane still loses a source after its retry, the Mission Conductor may re-task that source to another lane above whose contract lists it: ${shared.join(', ')}.`, 3.5);
  const analysts = catalog.contracts.filter(contract => !catalog.collectors.includes(contract.id) && contract.sources.some(id => scoped.has(id))).map(contract => contract.lane);
  if (analysts.length) add(`Curate ${series(analysts)} only if the plan selects ${analysts.length > 1 ? 'them' : 'it'}. ${analysts.length > 1 ? 'They work' : 'It works'} from validated sources and ${analysts.length > 1 ? 'do' : 'does'} not run a separate search.`, 4, 2);
  if (mission.sourceScope?.mode === 'selected') {
    add(inScope.length ? `Search only these public sources: ${inScope.join(', ')}.` : 'No public source is selected, so collection waits for a public source. Private channels stay unassigned.', 5);
    const gaps = inScope.filter(id => !collectors.some(contract => contract.sources.includes(id)));
    if (gaps.length) add(`${series(gaps)} ${gaps.length > 1 ? 'have' : 'has'} no designed collector and ${gaps.length > 1 ? 'are' : 'is'} recorded as a gap.`, 6, 1);
  } else {
    add(`Search every public source category in scope: ${inScope.join(', ')}.`, 5);
    const preferred = focusSources(mission, catalog);
    const first = inScope.filter(id => localized ? id.startsWith('foreign-') || (preferred.has(id) && !id.startsWith('us-')) : preferred.has(id));
    if (first.length && first.length < inScope.length) add(`Start with ${first.join(', ')}.`, 6, localized ? 0 : 3, { text: `Start with ${first.join(', ')}.`, rank: localized ? 0.5 : 3 });
  }
  add('Do not switch tools while the listed tool works. After a failure, do not repeat the failed tool.', 7);
  add(inScope.length ? 'Apply GRIDICON to every validated public quotation. Private channels stay unassigned and unscored.' : 'GRIDICON stays off because no public source is in scope. Private channels stay unassigned and unscored.', 8);
  const missing = mission.intake?.qualification ? [...mission.intake.qualification.missing] : descriptorKeys.filter(key => !cues[key]);
  const gapClause = missing.length ? `name the missing ${series(missing.map(titled))} cue${missing.length > 1 ? 's' : ''} instead of guessing` : 'name any gap instead of guessing';
  const loopLine = (named: string) => `Run the fourteen-step agentic loop in order: ${OPTIMIZATION_LOOP.join('; ')}. At Define the task boundary, keep to the sources above. At Select tools and conduits, use the listed tool. At Evaluate the result, test each return against the endstate. At Check gaps and contradictions, ${gapClause}. At Perform the AxiomForge self-check, confirm each return serves ${named}.`;
  add(loopLine(subject), 9, 0, { text: loopLine(shortSubject), rank: 0 });
  const context = squash([mission.supportingMaterial ?? '', mission.contentSource?.text ?? ''].join(' '));
  if (context) {
    const aligned = sourceAlignsWithMission(context, request);
    const uncertain = !aligned && (unspacedScript(context) || unspacedScript(request) || local.languages.length > 0 || localization(context).languages.length > 0);
    add(aligned ? 'Supporting context shares the mission subject and may tailor search terms.' : uncertain ? 'Supporting context is written in a script or language that the subject check cannot compare word for word, so the Mission Conductor confirms that it shares the mission subject before it tailors search terms.' : 'Supporting context does not share the mission subject. It stays attached as a reference and does not set scope, expertise, or search terms.', 10, 1);
  }
  const cueList = descriptorKeys.filter(key => cues[key]).map(key => `${titled(key)}: ${cut(cues[key], 160)}`);
  if (cueList.length) add(`Keep these cues: ${cueList.join('; ')}.`, 11, 4);

  const fitted = requiredLength(lines) <= BRIEF_LIMIT ? lines : lines.map(line => line.compact ? { ...line, ...line.compact } : line);
  let used = requiredLength(fitted);
  if (used > BRIEF_LIMIT) return null;
  const kept = new Set(fitted.filter(line => line.rank === 0));
  for (const line of fitted.filter(item => item.rank > 0).sort((left, right) => left.rank - right.rank)) {
    if (used + line.text.length + 1 > BRIEF_LIMIT) continue;
    kept.add(line);
    used += line.text.length + 1;
  }
  const brief = fitted.filter(line => kept.has(line)).sort((left, right) => left.order - right.order).map(line => line.text).join(' ');
  return { formula: OPTIMIZATION_FORMULA, endstate, brief };
}

const FIXTURE_CATALOG: OptimizationCatalog = {
  contracts: [
    { id: 'c1', lane: 'Page lane', sources: ['web', 'us-media', 'foreign-media'], focus: ['News'] },
    { id: 'c2', lane: 'Social lane', sources: ['x', 'tiktok'], focus: ['Social Media'] },
    { id: 'c3', lane: 'Record lane', sources: ['academic', 'us-government', 'web'], focus: ['Academic', 'Government'] },
    { id: 'c4', lane: 'Tone lane', sources: ['x', 'tiktok'], focus: ['Social Media'] },
    { id: 'c5', lane: 'Planning lane', sources: [], focus: [] },
    { id: 'c6', lane: 'Local lane', sources: ['foreign-media'], focus: ['News'] },
  ],
  providers: [
    { id: 'p1', name: 'Alpha MCP', kind: 'mcp', agentIds: ['c1'] },
    { id: 'p2', name: 'Beta MCP', kind: 'mcp', agentIds: ['c1', 'c2'] },
    { id: 'p3', name: 'Gamma API', kind: 'api', agentIds: ['c2'] },
    { id: 'p4', name: 'Delta MCP', kind: 'mcp', agentIds: ['c2', 'c3'] },
    { id: 'p5', name: 'Echo MCP', kind: 'mcp', agentIds: ['c4'] },
  ],
  sources: ['x', 'tiktok', 'telegram', 'whatsapp', 'us-media', 'foreign-media', 'academic', 'web', 'us-government'],
  privateSources: ['telegram', 'whatsapp'],
  collectors: ['c1', 'c2', 'c3'],
  doctrineTools: { c1: { primary: 'p1', backup: 'p2', exception: 'or when the page needs a proxy' } },
};

const fixture = (overrides: Partial<Mission>): Mission => ({ name: 'Northwind Labs', description: 'Assess the ferry maintenance report for Northwind Labs in Seattle so Jordan Hale can plan the route.', priority: 'Medium', startDate: '', endDate: '', focus: [], confidence: 80, ...overrides });

const FIXTURES: { mission: Mission; connectedMcp?: string[] }[] = [
  { mission: fixture({ focus: ['News'], sourceScope: { mode: 'selected', sources: ['web', 'telegram', 'x'], explicit: true }, supportingMaterial: 'Northwind Labs reported that the ferry maintenance report changed in Seattle.', intake: { axiomEnabled: false, details: { who: 'Jordan Hale', what: 'ferry maintenance', where: 'Seattle', why: 'plan the route' } } }), connectedMcp: ['p1', 'p2', 'p4'] },
  { mission: fixture({ name: '', focus: ['Social Media'], supportingMaterial: 'Zephyrine Quarry reports that granite shipments resumed after the storm.', intake: { axiomEnabled: false, qualification: { descriptors: { who: { value: 'Casey Nguyen', quote: 'Casey Nguyen', origin: 'request' }, what: null, when: null, where: { value: 'Chicago', quote: 'Chicago', origin: 'request' }, why: null }, objective: 'Determine whether the transit contract settlement for Cedar Trial in Chicago changed.', objectiveQuote: 'Determine whether the transit contract settlement', answer: '', ready: false, count: 2, missing: ['what', 'when', 'why'], clarifications: [] } } }), connectedMcp: ['p2'] },
  { mission: fixture({ sourceScope: { mode: 'selected', sources: ['telegram', 'whatsapp'], explicit: true } }) },
  { mission: fixture({ name: 'Mission', focus: ['Academic', 'Government'], intake: { axiomEnabled: false, details: { who: `${'Harbor Clinic '.repeat(20)}`.trim(), why: 'protect patients' } } }), connectedMcp: [] },
  { mission: fixture({ description: 'zxqv blorf quimzy trevak plomt' }) },
  { mission: fixture({ description: 'Check it.' }) },
  { mission: fixture({ name: '東京電力', description: '東京電力の台風被害状況を評価し、佐藤 健が避難計画を立てることができるようにする。', focus: ['News'], outputLanguage: { mode: 'translated', language: 'en' }, supportingMaterial: '台風13号の影響は長時間続き、沖縄では警戒が続いている。' }), connectedMcp: ['p1', 'p2'] },
  { mission: fixture({ name: 'Kenya Ports Authority', description: 'Assess the port disruption reported by Kenya Ports Authority in Mombasa, Kenya, so Wanjiru Kamau can plan the response.', focus: ['Government'] }), connectedMcp: ['p1'] },
];

export function optimizationFingerprint(): string {
  const outputs = FIXTURES.map(item => buildOptimization(item.mission, { catalog: FIXTURE_CATALOG, connectedMcp: item.connectedMcp }));
  return bytesToHex(sha256(new TextEncoder().encode(JSON.stringify([OPTIMIZATION_FORMULA, OPTIMIZATION_LOOP, OPTIMIZATION_DIRECTIVE, BRIEF_LIMIT, outputs]))));
}

/** Changing the formula changes this fingerprint. Updating it requires the owner's written approval. */
export const OPTIMIZATION_FINGERPRINT = 'c61db2c7174f874d9fd12dfbd0eee3102a9153d634cd1358486175c08b1a388a';
let verified: boolean | null = null;

export function verifyOptimizationFormula() {
  if (verified === null) verified = optimizationFingerprint() === OPTIMIZATION_FINGERPRINT;
  return verified;
}

function assertOptimizationIntegrity() {
  if (!verifyOptimizationFormula()) throw new RuntimeFailure('not_configured', 'Axiom Forge optimize failed its integrity check. Restore the owner-approved release, or remove the optimization to run without it.', 503);
}

/** Adds the brief to intake.optimization. The description, context, and every other field stay exactly as written. */
export function optimizeMission(mission: Mission, options: OptimizationOptions = {}): Mission {
  assertOptimizationIntegrity();
  const optimization = buildOptimization(mission, options);
  if (!optimization) return mission;
  const current = mission.intake?.optimization;
  if (current?.formula === optimization.formula && current.endstate === optimization.endstate && current.brief === optimization.brief) return mission;
  return { ...mission, intake: { ...mission.intake, axiomEnabled: mission.intake?.axiomEnabled ?? false, optimization } };
}

export function clearOptimization(mission: Mission): Mission {
  if (!mission.intake?.optimization) return mission;
  const { optimization: _removed, ...intake } = mission.intake;
  return { ...mission, intake };
}

/** Server copy. A client-supplied brief is never trusted: an opted-in mission is rebuilt with the locked formula or loses the optimization. */
export function refreshOptimization(mission: Mission, connectedMcp?: readonly string[]): Mission {
  if (!mission.intake?.optimization) return mission;
  return optimizeMission(clearOptimization(mission), { connectedMcp });
}

export function optimizationDirective(mission?: Mission) {
  return mission?.intake?.optimization ? OPTIMIZATION_DIRECTIVE : '';
}
