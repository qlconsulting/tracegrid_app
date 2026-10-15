import spec from './doctrinal-capabilities.json';
import doctrineIndex from './doctrine-index.json';
import realWords from './real-words.json';
import semanticAnchorData from './semantic-anchors.json';
import toolTaxonomy from './tool-taxonomy.json';
import routingCapabilities from '../../../data/routing/capabilities.json';
import { abstractMcpCategories, featureScopeId, isAbstractMcpCategory, type AbstractMcpCategory } from './categories';
import { phoneticCorrection, phoneticIndex, type Correction } from './fuzzy';
import { foldAccents, stem, tokens, words } from './text';
import { vectorIndex, type VectorDoc, type VectorIndex } from './vector';

/** The intake as the Mission Conductor form holds it. Feature scopes accept the owner's names or the form's ids. */
/** `ui_source_scope` holds the Source Scope inputs the owner selected. The gateway does not read it; the Mission Tool Map binding does. */
export type IntakeState = { raw_text_prompt: string; ui_feature_scopes: string[]; ui_collection_focus: string[]; ui_source_scope?: string[] };

type TermSpec = { term: string; weight: number };
type AliasSpec = { alias: string; term: string; weight?: number };
type CapabilitySpec = {
  id: string; label: string; mandated: boolean; anchor: string; scopes: string[]; categories: string[];
  terms: TermSpec[]; aliases: AliasSpec[]; cues: Record<string, string[]>;
};
type Citation = { publication: string; page: number; excerpt?: string };
type IndexEntry = { capability: string; citations: Citation[]; definition?: { publication: string; page: number; text: string } };

const SPEC = spec as unknown as {
  thresholds: { infer: number; heavy: number; alias: number }; negations: string[]; clauseBreaks: string[];
  narrowings: { phrases: string[]; openingPhrases: string[]; unlessFollowedBy: string[] };
  affirmations: {
    requests: { leads: string[]; verbs: string[] }; gerundRequests: { leads: string[]; verbs: string[] }; phrases: string[]; unlessFollowedBy: string[];
    absence: { phrases: string[]; afterChecks: string[] };
  };
  openingNegations: { phrases: string[]; unlessFollowedBy: string[] }; postNegations: { phrases: string[] };
  capabilities: CapabilitySpec[]; collectionFocus: Record<string, string[]>; coverage: { capability: string };
  hybrid: { weights: { vector: number; lexicon: number; ui: number }; infer: number; vectorFloor: number; vectorCeiling: number; relative: number };
  semantic: { vectorFloor: number; vectorCeiling: number; relative: number };
  candidates: { count: number; minimumText: number };
};
const INDEX = doctrineIndex as unknown as { publications: { id: string; title: string; edition: string }[]; terms: Record<string, IndexEntry> };
export const DOCTRINAL_CAPABILITIES: readonly CapabilitySpec[] = SPEC.capabilities;

export type DoctrinalMatch = { phrase: string; term: string; via: 'term' | 'alias'; weight: number; citation?: Citation };
export type DoctrinalIntent = {
  capability: string; label: string; mandated: boolean; score: number; heavy: boolean;
  sources: ('text' | 'ui_scope' | 'history')[]; matches: DoctrinalMatch[];
  grounding: { term: string; citations: Citation[]; definition?: IndexEntry['definition'] };
};
export type CategoryResolution = { category: AbstractMcpCategory; priority: 'primary' | 'secondary'; reasons: string[]; capabilities: string[] };
export type GatewayResult = {
  intents: DoctrinalIntent[];
  categories: CategoryResolution[];
  excluded: { category: AbstractMcpCategory; reason: string }[];
  heavyText: boolean;
  notes: string[];
  inherited?: { missions: number; categories: { category: AbstractMcpCategory; weight: number }[] };
  /** Layer 2's scores for every category with any evidence, strongest first. */
  scores?: CategoryScore[];
};
export type CategoryScore = { category: AbstractMcpCategory; vector: number; lexicon: number; ui: number; final: number };
/** Text describing a category's tools, read from the Mission Tool Map. Layer 2 compares the prompt with it. */
export type ProfileRow = { category: AbstractMcpCategory; text: string };
/** A category's best semantic match for a text: the cosine and the anchor that produced it. */
export type SemanticMatch = { score: number; text: string };
export type GatewayOptions = {
  profiles?: readonly ProfileRow[];
  /** Layer 2's semantic similarities for an intake's text, computed beforehand by the local model (semantic.ts). */
  semantic?: (text: string) => ReadonlyMap<AbstractMcpCategory, SemanticMatch> | undefined;
};

// ── Text ─────────────────────────────────────────────────────────

/**
 * A clause as stemmed tokens, with the unstemmed words they came from. `opens` marks the words that start the clause or
 * follow a comma, `asides` those that follow a dash or a bracket, `capitals` those written with a capital and `quotes` those inside double quotes. `afterColon` marks a clause that follows a colon in its
 * sentence. `sentence` and `segment` number the sentence and the colon-separated part of it the clause comes from; `question`
 * marks a sentence that ends with "?", `bullet` one that starts with a bullet ("- ", "• "), `blank` one after a blank line, and
 * `colonEnd` the last clause of a sentence that ends with a colon.
 */
type Clause = {
  tokens: string[]; words: string[]; opens: boolean[]; asides: boolean[]; capitals: boolean[]; quotes: boolean[]; afterColon: boolean; sentence: number;
  /** Whether each word was written as a possessive ("the subsidiary's", "the clients'"), and whether a hyphen joins it to the next ("central-bank"). */
  possessives?: boolean[]; hyphens?: boolean[];
  /** Whether each word stands inside quotes that cite an earlier wording (see citedFlags). */
  cites?: boolean[];
  /** Whether each word opens a piece after a bar ("TASKING 0412 | Szabo Pharma Kft | excl. news | contact: Reka"). */
  bars?: boolean[];
  segment: number; question: boolean; bullet: boolean; blank: boolean; colonEnd: boolean;
  /** The clause-break word that ended the clause ("while" in "hold off on the bank records while the warrant is pending"), stemmed. */
  brokenBy?: string;
  /** Whether the sentence follows a semicolon on the same line ("status: no joy from the DDA; no arrests"). */
  afterSemicolon?: boolean;
  /** The line of the text the clause stands on, and whether that line quotes an earlier message ("> Do they want us on the smuggling side?"). */
  line?: number;
  replyQuote?: boolean;
  /** Whether the text is typed without capitals, so that capitals mark no name in it (see caseless in parseDoctrine). */
  caseless?: boolean;
};

type QuoteState = { open: boolean; words: number; framed: boolean; recent: string[] };

/**
 * For each word of a piece as `words` reads it, whether it stands inside double quotes that hold someone else's words: quotes
 * that do not follow a request's speaker within six words ("the client brief says: \"no social media\"" holds a request).
 * `state` carries an open quote, and the words before it, from one piece to the next; a quote left open for 40 words is taken to
 * be stray and closed.
 */
// Words of a greeting, after which the team or the client is who is greeted, not who speaks (see quotedFlags). Compared in lower case.
const GREETINGS = new Set(['hi', 'hello', 'hey', 'dear', 'morning', 'afternoon', 'evening', 'greetings', 'hiya', 'yo', 'thanks', 'cheers']);
function quotedFlags(piece: string, state: QuoteState): boolean[] {
  const flags: boolean[] = [];
  for (const part of piece.replace(/[“”"]/g, ' \u0001 ').split(/\s+/)) {
    if (part === '\u0001') {
      state.open = !state.open;
      state.words = 0;
      // (A quote of the engagement's own terms frames them too: "From the signed letter of engagement (Almaty, 2 September): \"The Consultant will not
      // provide ...\""; "ToR excerpt: \"The engagement excludes ...\"".)
      // (Not the team or the client a greeting names: "Hi team, Verify the headline \"Sanctions on Russian banks are off the table\"".)
      // (The six words before the quote count; a seventh is kept only to show what comes before the first of them: "Hey team, post to check, from
      // @SahelVeille: \"...\"".)
      if (state.open) state.framed = state.recent.some((word, at, recent) => at >= recent.length - 6
        && ((isTasker(word, stem(word), recent[at - 1] ?? '') && !GREETINGS.has(recent[at - 1]?.toLowerCase() ?? ''))
        || ['engagement', 'tor', 'sow', 'retainer', 'mandate'].includes(word.toLowerCase()) || (word.toLowerCase() === 'reference' && recent[at - 2]?.toLowerCase() === 'terms')));
      continue;
    }
    for (const word of words(part)) {
      if (state.open && (state.words += 1) > 40) state.open = false;
      flags.push(state.open && !state.framed);
      state.recent = [...state.recent.slice(-6), word];
    }
  }
  return flags;
}

/** The words of a text as `words` reads them, keeping their case. */
/** For each word `words` reads, whether it was written as a possessive ("the subsidiary's"; "the clients'"). */
function possessiveFlags(text: string): boolean[] {
  return foldAccents(text).replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, ' ').replace(/'s\b/gi, 'qzposs').replace(/(?<=[a-z]s)'(?=[\s,.;:!?)]|$)/gi, 'qzposs')
    .replace(/[^A-Za-z0-9&'\s-]/g, ' ').replace(/[-']/g, ' ').split(/\s+/).filter(Boolean).map(word => /qzposs$/i.test(word));
}

/** For each word `words` reads, whether a hyphen joins it to the next word ("central-bank rule changes"). */
function hyphenFlags(text: string): boolean[] {
  return foldAccents(text).replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, ' ').replace(/'s\b/gi, '').replace(/(?<=[A-Za-z0-9])-(?=[A-Za-z0-9])/g, 'qzhyph ')
    .replace(/[^A-Za-z0-9&'\s-]/g, ' ').replace(/[-']/g, ' ').split(/\s+/).filter(Boolean).map(word => /qzhyph$/i.test(word));
}

/**
 * For each word `words` reads, whether it stands inside quotes that cite an earlier wording, opened right after "I wrote", "I said", "it read"
 * and the like ("When I wrote 'limit the staff profiles', I should have said 'exclude them'"; "It read 'military end-user checks: optional'"),
 * not after "should read" or "should have said", which give the wording that stands. `state` carries an open citation from one piece to the next.
 */
function citedFlags(text: string, state: { open: boolean }): boolean[] {
  const folded = foldAccents(text).replace(/[’‘`]/g, "'").replace(/[“”]/g, '"');
  let marked = '';
  for (let at = 0; at < folded.length; at += 1) {
    const char = folded[at];
    if ((char === "'" || char === '"') && !state.open && /[A-Za-z]/.test(folded[at + 1] ?? '')
      && /(?:^|\s)(?:(?:i|we|you|he|she|they|client) (?:wrote|said|typed|put|asked for|requested|first wrote|originally wrote|originally said)|(?:it|this|that|line|point|item|text|note|brief|clause) (?:read|reads|said|says))[ \t]+$/i
        .test(folded.slice(Math.max(0, at - 40), at))) { state.open = true; marked += ' qzcopen '; continue; }
    if ((char === "'" || char === '"') && state.open && /[A-Za-z0-9.!?*]/.test(folded[at - 1] ?? '') && !/[A-Za-z]/.test(folded[at + 1] ?? '')) { state.open = false; marked += ' qzcclose '; continue; }
    marked += char;
  }
  let open = false;
  const flags: boolean[] = [];
  for (const word of marked.replace(/[–—]/g, ' ').replace(/'s\b/gi, '').replace(/[^A-Za-z0-9&'\s-]/g, ' ').replace(/[-']/g, ' ').split(/\s+/).filter(Boolean)) {
    if (word === 'qzcopen') { open = true; continue; }
    if (word === 'qzcclose') { open = false; continue; }
    flags.push(open);
  }
  return flags;
}

function casedWords(text: string): string[] {
  return foldAccents(text).replace(/[’‘`]/g, "'").replace(/[“”]/g, '"').replace(/[–—]/g, ' ').replace(/'s\b/gi, '').replace(/[^A-Za-z0-9&'\s-]/g, ' ').replace(/[-']/g, ' ')
    .split(/\s+/).filter(Boolean);
}

// Clause breaks are compared as stemmed tokens, so they are stemmed too ("whereas" reads as "wherea").
const BREAKS = new Set(SPEC.clauseBreaks.map(stem));
// A period that does not end a sentence becomes this character, which `words` drops like any other punctuation.
const KEPT_PERIOD = '\u2024';
// "No." and "Nos." before a number or "of" stand for "number" ("Unit No. 4", "the No. of strikes"). Read as written they
// would be the negation "no".
const NUMBER_SIGN = /\b([Nn][Oo][Ss]?)\.(?=[ \t]*\d|[ \t]+of\b)/g;
// Without the period, "no" before a number stands for "number" too after an identifier ("IMO No 9365983", "UNSCR no 2231",
// "incident no 14") or before a number of four digits or more that is no year; elsewhere it is the negation ("no 24 hour news
// channels", "no 2019 filings").
const BARE_NUMBER_SIGN = /\b([Nn][Oo])([ \t]+)(\d+)(?![\w/\u2024-])/g;
const NUMBERED = new Set(['incident', 'case', 'resolution', 'flight', 'vessel', 'unit', 'file', 'report', 'docket', 'ticket', 'item', 'lot', 'page', 'room',
  'platform', 'gate', 'pier', 'berth', 'terminal', 'route', 'line', 'order', 'invoice', 'account', 'decree', 'law', 'act', 'bill', 'article', 'section', 'annex',
  'appendix', 'form', 'schedule', 'serial', 'registration', 'hull', 'tail', 'imo', 'mmsi']);
// "No", "not" or "never" joined to the next word by a hyphen makes a compound that negates nothing ("the no-confidence vote",
// "no-deal Brexit", "never-before-seen footage", "a not-for-profit"). It is read as "non".
// (Not "no-go", which is a phrase of its own: "Telegram is a no-go"; "a no-go zone".)
const COMPOUND_NEGATION = /\b(?:no|not|never)-(?=[A-Za-z])(?!go\b)/gi;
// A run of letters, digits, hyphens and periods: a host name when one of its labels is a top-level domain ("rt.com",
// "sanctionssearch.ofac.treas.gov", "no-nominees.io"), read as one word (see joinHost). One match per run, so a long run
// costs no more than its length.
const HOST = /[A-Za-z0-9][A-Za-z0-9.-]*/g;
// Top-level domains a period may join without a space ("rt.com", "brreg.no"). The domain is read as one word, so its
// top-level domain is never read as a word of its own ("no", "it"). Domains that are also common English words ("me", "is",
// "to", "at") are left out, so "skip the blogs.to start" still ends a sentence.
const DOMAINS = new Set(['com', 'org', 'net', 'gov', 'edu', 'mil', 'int', 'info', 'biz', 'io', 'ai', 'app', 'dev', 'news', 'online', 'site', 'xyz', 'tv', 'cc',
  'no', 'it', 'in', 'us', 'onion', 'co', 'uk', 'eu', 'ru', 'ua', 'cn', 'hk', 'tw', 'jp', 'kr', 'pk', 'ir', 'iq', 'sy', 'il', 'ps', 'lb', 'jo', 'sa', 'ae', 'qa', 'tr', 'de', 'fr', 'es',
  'pt', 'nl', 'ch', 'se', 'fi', 'dk', 'pl', 'cz', 'sk', 'hu', 'ro', 'bg', 'gr', 'rs', 'ba', 'hr', 'si', 'md', 'ge', 'az', 'kz', 'uz', 'ng', 'ke', 'za', 'eg',
  'ma', 'dz', 'tn', 'ly', 'sd', 'et', 'au', 'nz', 'ca', 'mx', 'br', 'ar', 'cl', 've', 'ws']);
// An abbreviation's period is kept when the sentence goes on ("approx. 40", "Co. registered in Cyprus"). Before a capital, or
// before a word that starts an instruction ("... Red Soil Co. map the directors"), it may end the sentence. A title before
// a name ("Gen. Farouk") still splits: the short clause after it embeds more sharply, and on the routing benchmarks keeping
// it whole lost more than it gained.
const ABBREVIATION = /\b(vs|etc|approx|al|inc|ltd|co|corp|dept|jan|feb|mar|apr|jun|jul|aug|sep|sept|oct|nov|dec|fig|cf|ca|est|incl|excl)\.(?=([ \t]{0,8})(\S{0,24})(?:[ \t]{1,8}(\S{0,24}))?)/gi;
// Abbreviations that introduce what follows ("e.g. blogs", "approx. 40", "vs. CNN"), so the sentence goes on after them in
// lower case. After any other, a determiner may start a new sentence ("... Acme Ltd. the shareholder register is enough").
const INTRODUCERS = new Set(['vs', 'etc', 'approx', 'al', 'cf', 'ca', 'incl', 'excl', 'eg', 'ie']);
const INITIALISM_END = /(?<=\b[A-Za-z](?:\u2024[A-Za-z]){1,8})\.(?=([ \t]{0,8})(\S{0,24}))/g;
// A company's suffixes, and the words that go on with its name's phrase after one (see sentenceGoesOn).
const COMPANY_SUFFIXES = new Set(['inc', 'ltd', 'co', 'corp']);
const CONTINUERS = new Set(['and', 'or', 'in', 'of', 'for', 'with', 'from', 'at', 'on', 'by', 'registered', 'based', 'incorporated', 'listed', 'which', 'that',
  'who', 'whose', 'its', 'has', 'is', 'was', 'owns', 'controls', 'nor', 'to', 'plus']);
// "Post-" and "pre-" before a word or a year ("post-coup news coverage", "pre-war history", "pre-2020 vessel data") become these marks, so "post" is not read as
// the verb, and the word after them is a time, not what a negation leaves out: it counts when asked for ("focus on post-election
// violence") and is no exclusion inside a negation ("ignore post-coup news coverage"). The semantic text reads them back as "post"
// and "pre".
const PREFIX_MARKS = { post: 'pstx', pre: 'prex' } as const;
const PREFIX_WORDS: Record<string, string> = { pstx: 'post', prex: 'pre' };
// Words that start a sentence, so a period before them ends one even in lower case.
const OPENERS = new Set(['i', 'we', 'you', 'they', 'he', 'she', 'please', 'also', 'then', 'next', 'finally', 'now', 'no', 'not', 'never', 'do', 'don', 'dont',
  'skip', 'ignore', 'avoid', 'exclude', 'omit', 'disregard']);

/**
 * A host name as one word: its labels up to the last top-level domain, without their periods and hyphens, so neither a
 * label ("no" in "no-nominees.io") nor the domain ("no" in "brreg.no") is read as a word of its own. Any period after the
 * domain is left to end the sentence ("see rt.com.Then map ..."). A domain is written in lower case, or in a host written
 * all in capitals, so a missing space before a capital still ends a sentence ("the shell company.No social media").
 */
function joinHost(host: string): string {
  if (!host.includes('.')) return host;
  const labels = host.split('.');
  const domain = (label: string) => DOMAINS.has(label.toLowerCase()) && (label === label.toLowerCase() || host === host.toUpperCase());
  let last = labels.length - 1;
  while (last > 0 && !domain(labels[last])) last -= 1;
  if (last === 0 || labels.slice(0, last + 1).some(label => !label)) return host;
  return labels.slice(0, last + 1).join('').replace(/-/g, '') + labels.slice(last + 1).map(label => `.${label}`).join('');
}

/**
 * Whether the text after an abbreviation's period goes on with the same sentence. After a company's suffix it goes on only
 * with a word that continues the name's phrase ("Acme Co. registered in Cyprus", "Acme Corp. and its subsidiaries"), since a
 * noun there may start a sentence ("skip the news on acme corp. stock prices are what we need") or name what is asked for ("no
 * press coverage of halcyon inc. shareholder register only").
 */
function sentenceGoesOn(spaces: string, next: string, introducer: boolean, company = false, after = ''): boolean {
  if (/^[,;:)\]'"]/.test(next)) return true;
  if (!spaces || !/^[a-z0-9(]/.test(next)) return false;
  const word = next.replace(/[^a-z].*$/, '');
  // ("Acme Co. registered in Cyprus" goes on; "orion ltd. registered agents in delaware are the priority" starts a sentence.)
  if (company) return CONTINUERS.has(word) && (!['registered', 'based', 'incorporated', 'listed'].includes(word)
    || ['in', 'on', 'at', 'with', 'as', 'under', 'since', 'by', 'and', 'or', 'to', 'out', 'offshore', 'abroad', 'there', 'here'].includes(after.toLowerCase().replace(/[^a-z].*$/, '')));
  return !OPENERS.has(word) && !INSTRUCTIONS.has(word) && (introducer || !DETERMINERS.has(word));
}

/**
 * Keeps the periods that do not end a sentence: in numbers ("2.5"), initialisms ("U.S", "e.g"), web addresses and
 * host names ("www.rt.com/news", "x.com"), and after an initialism or a common abbreviation when the sentence goes on ("U.S.
 * stock prices", "e.g. blogs", "approx. 40"). Any other period ends the sentence, including one with a missing space
 * ("skip the blogs.map the directors"). The colon in a time ("09:00") or a web address is kept too. "No" as a number sign
 * becomes "number", and a hyphenated "no-", "not-" or "never-" becomes "non".
 */
// Words of leaving something out, which make a title's period worth keeping (see protectPeriods).
const LEAVING_HINT = /\b(?:no|not|don'?t|do not|skip|exclude|excluding|without|leave|drop|remove|ignore|avoid|only|omit|out of scope)\b/i;

// A web address, an email address, a file's path or name and a chat channel's name are names: their words ask for nothing and leave nothing out
// ("Uploaded the brief to /Clients/Marlowe/no_social_media_FINAL.docx"; "the portal at https://riskhub.example.com/country-outlook"; "[#no-feed-alerts]").
const WEB_ADDRESS = /\b(?:https?:\/\/|www\.)\S*[^\s.,;:!?)\]'"]/gi;
const EMAIL_ADDRESS = /\b[\w.+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+\b/g;
const FILE_PATH = /\b[A-Za-z]:\\(?:[^\\\s:*?"<>|]+\\)*[^\\\s:*?"<>|]*|(?<![\w/])(?:~|\.{1,2})?\/(?:[\w.()&-]+\/)+[\w.()&-]*/g;
const FILE_NAME = /\b[\w()&.-]+\.(?:docx?|pdf|xlsx?|xlsm|pptx?|csv|tsv|txt|json|xml|zip|7z|rar|msg|eml|png|jpe?g|gif|md|rtf|odt|ods|odp|key|mp4|mov|wav|mp3|m4a)\b/gi;
const CHAT_CHANNEL = /(?<![\w&#])#[A-Za-z]\w*(?:-\w+)+/g;
function protectPeriods(text: string): string {
  return text
    .replace(WEB_ADDRESS, 'weblink').replace(EMAIL_ADDRESS, 'emailaddress').replace(FILE_PATH, 'filepath').replace(FILE_NAME, 'filename').replace(CHAT_CHANNEL, 'chatchannel')
    // A ticket or case identifier reads as one token, so its parts are not words ("Ticket NEWS-INV-118" asks for no news).
    .replace(/\b[A-Za-z][A-Za-z&]{0,4}(?:-[A-Za-z0-9]{1,6}){0,3}-\d{3,}\b/g, identifier => identifier.replace(/[-&]/g, ''))
    // A comma between thousands is part of the number, not a separator ("transactions under $10,000").
    .replace(/(?<=\d),(?=\d{3}(?!\d))/g, '')
    // A spaced "+" or "&" joins a list like "and" ("hold off on the social media + political backgrounder").
    .replace(/(?<=\S)[ \t]+[+&][ \t]+(?=\S)/g, ' and ')
    .replace(NUMBER_SIGN, (_sign: string, word: string) => (word.length > 2 ? 'numbers ' : 'number '))
    .replace(/(?<=\d):(?=\d)/g, KEPT_PERIOD)
    .replace(/\b(?:https?:\/\/|www\.)\S*[^\s.,;:!?)\]'"]/gi, address => address.replace(/[.:]/g, KEPT_PERIOD))
    .replace(/(?<=\d)\.(?=\d)/g, KEPT_PERIOD)
    // A chat handle's period keeps its line's label whole ("greg.halloran (client): drop the shell company angle"; "ifeoma.a: we could also ...").
    .replace(/(^|\n)([ \t]*)([a-z][a-z0-9_-]{0,30})\.([a-z][a-z0-9_-]{0,30})(?=[ \t]*(?:\(|\[|:))/g, (_whole: string, start: string, space: string, first: string, second: string) => `${start}${space}${first}${KEPT_PERIOD}${second}`)
    // A title's period before a name keeps the sentence where something may be left out ("For Mr. Ferraz only, skip the social media review"; "The
    // utility's chairman, Mr. Bill Chiweshe, sits on our client's board, so no board profiles"). Elsewhere it still splits, as the abbreviations below
    // do: the short clause after it embeds more sharply, and on the routing benchmarks keeping it whole lost more than it gained.
    // (Typed in one case throughout, a title and its name keep that case: "for mr. ferraz only"; "FOR MR. FERRAZ ONLY".)
    .replace(/\b(Mr|Mrs|Ms|Mx|Dr|Prof|St|Mt|Gen|Col|Capt|Sgt|Lt|Rev|Hon|Messrs|Mme|Mlle|Sra|Sr|Srta|Herr|Frau)\.(?=[ \t]+[A-Z])/gi, (period: string, word: string, offset: number, whole: string) => {
      const next = /^[ \t]+([A-Za-z])/.exec(whole.slice(offset + period.length, offset + period.length + 12))?.[1] ?? '';
      const keeps = /^[A-Z][a-z]*$/.test(word) || word === word.toUpperCase() ? /[A-Z]/.test(next) : word === word.toLowerCase();
      return LEAVING_HINT.test(whole) && keeps ? `${word}${KEPT_PERIOD}` : period;
    })
    // An abbreviation's period before a closing bracket keeps the sentence ("(BFF rules etc.)?").
    .replace(/\b(etc|e\.g|i\.e|vs|approx|incl|esp|al)\.(?=[)\]])/gi, (_period: string, word: string) => `${word}${KEPT_PERIOD}`)
    .replace(BARE_NUMBER_SIGN, (sign: string, word: string, spaces: string, digits: string, offset: number, whole: string) => {
      const previous = /([A-Za-z]+)[^A-Za-z]*$/.exec(whole.slice(Math.max(0, offset - 40), offset))?.[1] ?? '';
      // "No 10" is Downing Street.
      const identifier = NUMBERED.has(previous.toLowerCase()) || (previous.length >= 2 && previous === previous.toUpperCase() && word !== 'NO') || (word === 'No' && digits === '10');
      return identifier || (digits.length >= 4 && !/^(19|20)\d\d$/.test(digits)) ? `number${spaces}${digits}` : sign;
    })
    .replace(/(?<=\b[A-Za-z])\.(?=[A-Za-z]\b)/g, KEPT_PERIOD)
    .replace(HOST, joinHost)
    .replace(COMPOUND_NEGATION, 'non ')
    .replace(/\bpost-(?=[A-Za-z0-9])/gi, `${PREFIX_MARKS.post} `).replace(/\bpre-(?=[A-Za-z0-9])/gi, `${PREFIX_MARKS.pre} `)
    .replace(INITIALISM_END, (period: string, spaces: string, next: string, offset: number, whole: string) =>
      sentenceGoesOn(spaces, next, INTRODUCERS.has(whole.slice(Math.max(0, offset - 3), offset).replace(/\u2024/g, '').toLowerCase())) ? KEPT_PERIOD : period)
    .replace(ABBREVIATION, (period: string, word: string, spaces: string, next: string, after: string | undefined) =>
      spaces && sentenceGoesOn(spaces, next, INTRODUCERS.has(word.toLowerCase()), COMPANY_SUFFIXES.has(word.toLowerCase()), after ?? '') ? `${word}${KEPT_PERIOD}` : period);
}

// Names of the fields of a form, which may carry a cue though they ask for nothing ("Country: Bolivia"; "Sources: registries, court
// records"; "Market: Nigeria"). Compared as written.
const FIELD_LABELS = new Set(['country', 'countries', 'region', 'regions', 'location', 'locations', 'jurisdiction', 'jurisdictions', 'market', 'markets', 'sector',
  'sectors', 'industry', 'entity', 'entities', 'subject', 'subjects', 'target', 'targets', 'category', 'type', 'source', 'sources', 'state', 'province', 'city',
  'area', 'company', 'companies', 'organisation', 'organization', 'org', 'person', 'individual', 'name', 'names', 'channel', 'channels', 'platform', 'platforms',
  'site', 'sites', 'window', 'timeframe', 'period', 'language', 'format', 'deadline']);
// Words that may stand beside the name of a field ("Target country"; "Country of incorporation"; "Primary market"). Compared as written.
const FIELD_MODIFIERS = new Set(['the', 'target', 'main', 'primary', 'secondary', 'key', 'home', 'operating', 'request', 'requested', 'of', 'origin', 'incorporation',
  'registered', 'base', 'hq', 'focus', 'relevant', 'other', 'additional', 'preferred', 'collection', 'reporting', 'due', 'time', 'output', 'case', 'project', 'excluded',
  'banned', 'prohibited', 'forbidden', 'restricted', 'blocked', 'disallowed', 'approved', 'permitted', 'allowed', 'permissible']);
// The values that mark a line of a checklist as kept or as left out (see checklistMarks), compared in lower case.
const KEPT_VALUES = new Set(['in', 'include', 'included', 'yes', 'y', 'keep', 'kept', '\u2714', '\u2705', '\u2713', '\u2611']);
const LEFT_VALUES = new Set(['out', 'exclude', 'excluded', 'no', 'n', '\u2718', '\u274C', '\u2717', '\u2716', '\u274E', '\u2612']);
// The values of a column of decisions that drop the line ("| Bot activity | Drop |" under "| Item | Decision |"), and the heads of such a column that a
// line of a list may also end in as its value ("Forums, keep"; see checklistMarks), in lower case.
const DROPPED_VALUES = new Set(['drop', 'dropped', 'cut', 'removed', 'remove', 'skip', 'skipped', 'omit', 'omitted']);
const VALUE_HEADS = new Set(['include', 'included', 'exclude', 'excluded', 'keep', 'skip', 'needed', 'need', 'required', 'wanted']);
// Values that a list of results holds as well ("Sanctions: no"; "PEP check ✔"): they mark a checklist only under a heading of scope, in a
// text that speaks of no results.
const RESULT_VALUES = new Set(['yes', 'y', 'no', 'n', '\u2714', '\u2705', '\u2713', '\u2611', '\u2718', '\u274C', '\u2717', '\u2716', '\u274E', '\u2612']);
const SCOPE_HEADING = /\b(?:scope|include|includes|inclusions|use|sources?|collection|tasking|coverage|wanted|needed|brief|checklist|keep|topics?|list)\b/i;
const RESULT_HEADING = /\b(?:results?|findings?|hits?|match(?:es)?|screening|screened|status|outcomes?|checked|verified|cleared|flag(?:s|ged)?|found|returned)\b/i;
const MARKS = '\u2714\u2705\u2713\u2611\u2718\u274C\u2717\u2716\u274E\u2612';
// The head of a column of decisions (see checklistMarks), in lower case.
const DECISION_HEAD = /^(?:in[ _-]scope|scope|include|included|inclusion|exclude|excluded|exclusion|skip|keep|decision|needed|need|required|wanted|in\/out|in or out)\s*(?:\((?:y\/n|yes\/no)\))?\s*\??$/;
// Headings over tick boxes that choose what to include, and words of a text that tracks progress instead ("[x] registry pulled ⏎ [ ] media sweep pending").
const BOX_SCOPE = /\b(?:include|includes|included|in scope|scope|tick|ticked|select|selected|requested|wanted|needed|required|services|options)\b/i;
const BOX_LEGEND = /\b(?:unchecked|unticked|empty(?: boxes?)?|blank(?: boxes?)?|not ticked|not checked)\b[ \t]*(?:=|means|:|-|are|is)[ \t]*(?:not needed|not required|not wanted|out|excluded|exclude|skip|no|drop|dropped)\b/i;
const BOX_PROGRESS = /\b(?:done|pending|complete|completed|progress|status|todo|to-do|to do|results?|findings?|checked|verified|ready|outstanding|tasks?|open items?)\b/i;
const CHECKLIST_MARK = new RegExp(`^(.{2,80}?)[ \\t]*([${MARKS}])\\uFE0F?[ \\t]*$`, 'u');
// A mark, a bracketed mark or a bracketed value, or a value and a dash, before the line ("✘ GDP forecasts"; "[✗] revenue"; "[excluded] staff
// profiles"; "NO - live media alerts").
const CHECKLIST_LEAD = new RegExp(`^(?:([${MARKS}])\\uFE0F?|\\[\\s*([${MARKS}]|included|excluded|include|exclude|in|out|yes|no)\\s*\\]|(yes|no|in|out|included|excluded|include|exclude)[ \\t]*[-\u2013\u2014:])[ \\t]*(.{2,120})$`, 'iu');
// A remark after a line's "no" that sets a time or a condition, which makes the "no" no choice to leave the line out ("news monitoring - nah, not
// yet, start it Monday"; "registry pull - no, until the budget clears"). A plain "for now" still leaves it out.
const DASHED_LIMITS = /\b(?:yet|until|till|til|unless|if|pending|once|when|after|later|next|tomorrow|start|restart|resume|monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|weeks|month|months)\b/i;

/**
 * A checklist that marks some of its lines as kept and others as left out reads each line left out as excluded and each line kept as
 * named: a cross beside a check mark ("- corporate filings ✔" / "- bank accounts ✘"; "✅ ownership" / "❌ revenue"; "[✓]" / "[✗]"), "out"
 * beside "in" ("- price data: out" / "- ownership: in"; "[included]" / "[excluded]"; "IN: founders" / "OUT: transaction records"), "NO -"
 * beside "YES -", a table's "No" beside "Yes" ("| Telegram | No |" / "| Registry | Yes |") or a table whose columns are headed "Excluded" and
 * "Included". Without the contrast a mark says nothing, and marks a list of results may also hold ("Sanctions: no"; "PEP check ✔") count only
 * under a heading of scope, in a text that reports no results. A bare tick box ("[x]", "[ ]") reads as nothing: the label before it decides.
 */
// Slack's emoji codes for marks (see checklistMarks).
const SLACK_MARKS = new Map<string, string>([[':white_check_mark:', '✅'], [':heavy_check_mark:', '✔'], [':ballot_box_with_check:', '☑'], [':x:', '❌'],
  [':heavy_multiplication_x:', '✖'], [':negative_squared_cross_mark:', '❎'], [':no_entry:', '⛔'], [':no_entry_sign:', '\u{1F6AB}'], [':+1:', '\u{1F44D}'],
  [':thumbsup:', '\u{1F44D}'], [':-1:', '\u{1F44E}'], [':thumbsdown:', '\u{1F44E}']]);

function checklistMarks(text: string): string {
  // Thumbs read as a check and a cross ("👍 litigation" / "👎 crypto"); marks set side by side on one line stand on lines of their own ("✓ ownership &
  // directors   ✓ litigation   ✗ social media"); "(in)" and "(out)" after the items of a list read as a value after a dash ("environmental permits (in),
  // litigation (in), market and commodity price analysis (out)"); and lines that open with "+" beside lines that open with a minus read as kept and left
  // out ("+ ownership chain" / "− cartel / extortion angle").
  // (Slack's emoji codes read as the marks they show: ":white_check_mark: no tracing, lurk only"; any other code as a picture, see chatMarks.)
  text = text.replace(/(^|[\s(\[])(:(?:[a-z0-9_+-]*[a-z][a-z0-9_+-]*|[+-]1):)(?=$|[\s,.;!?)\]])/g, (_match, lead: string, code: string) => lead + (SLACK_MARKS.get(code) ?? '\u{1F4AC}'));
  text = text.replace(/\u{1F44D}[\u{1F3FB}-\u{1F3FF}]?/gu, '\u2713').replace(/\u{1F44E}[\u{1F3FB}-\u{1F3FF}]?/gu, '\u2717');
  text = text.split('\n').map(line => ((line.match(/[\u2714\u2705\u2713\u2611\u2718\u274C\u2717\u2716\u274E\u2612]/gu) ?? []).length >= 2
    ? line.replace(/[ \t]{2,}(?=[\u2714\u2705\u2713\u2611\u2718\u274C\u2717\u2716\u274E\u2612])/gu, '\n') : line)).join('\n');
  if (/\(in\)/i.test(text) && /\(out\)/i.test(text)) {
    text = text.split('\n').map(line => (line.match(/\((?:in|out)\)/gi) ?? []).length >= 2
      ? line.split(/,[ \t]*/).map(item => item.replace(/^(.*?)[ \t]*\((in|out)\)[ \t]*$/i, '$1 - $2')).join('\n') : line).join('\n');
  }
  // (Ticks and crosses said in words read the same: "tick ownership, tick the concession licences, ⏎ cross on the port and vessel side because the logs go out
  // by road now".)
  const spoken = /^[ \t]*(?:and[ \t]+)?(?:a[ \t]+)?(tick|cross)(?:[ \t]+(?:for|on|off|against))?[ \t]+(.{2,120}?)[ \t]*$/i;
  const pieces = text.split('\n').map(line => line.split(','));
  const marks = pieces.flat().map(piece => spoken.exec(piece)?.[1]?.toLowerCase());
  if (marks.includes('tick') && marks.includes('cross')) {
    text = pieces.map(line => line.map(piece => { const mark = spoken.exec(piece); return mark ? `\n${mark[2]} - ${mark[1].toLowerCase() === 'tick' ? 'in' : 'out'}\n` : piece; }).join(',')).join('\n');
  }
  {
    const plus = /^[ \t]*\+[ \t]+\S/m.test(text);
    const minus = /^[ \t]*[\u2212][ \t]+\S/m.test(text) || (plus && /^[ \t]*-[ \t]+\S/m.test(text));
    if (plus && minus) text = text.split('\n').map(line => line.replace(/^[ \t]*\+[ \t]+(.+?)[ \t]*$/, '$1 - in').replace(/^[ \t]*[\u2212-][ \t]+(.+?)[ \t]*$/, '$1 - out')).join('\n');
  }
  if (!/[|:,\[\-\u2013\u2014\u2714\u2705\u2713\u2611\u2718\u274C\u2717\u2716\u274E\u2612]/u.test(text)) return text;
  // Tick boxes that some lines tick and others leave empty, under a heading of what to include and in a text that tracks no progress, leave out
  // what they leave empty ("Include (tick): ⏎ [x] Company registry (CIPC) ⏎ [ ] Web and social media sweep").
  const boxed = text.split('\n').map(line => /^[ \t]*(?:[-*\u2022][ \t]+)?\[([ xX\u2713\u2714]?)\][ \t]*(.+)$/.exec(line));
  if (boxed.some(box => box && box[1].trim()) && boxed.some(box => box && !box[1].trim())) {
    const rest = text.split('\n').filter((_line, at) => !boxed[at]).join('\n');
    // (A legend says it outright: "Unchecked = not needed".)
    if ((BOX_SCOPE.test(rest) && !BOX_PROGRESS.test(text)) || BOX_LEGEND.test(rest)) {
      text = text.split('\n').map((line, at) => { const box = boxed[at]; return box ? `- ${box[1].trim() ? '' : 'Excluded: '}${box[2]}` : line; }).join('\n');
    }
  }
  const lines = text.replace(/\[\s*[xX ]?\s*\]/g, ' ').split('\n');
  // A table whose columns say what is excluded and what is included.
  const header = lines.findIndex(line => /^\s*\|.*\|\s*$/.test(line));
  // A table or a list of comma-separated values with a column of decisions headed by what it decides ("| Workstream | In scope? |"; "| Topic | Exclude?
  // |"; "| Area | Skip? |"; "| Topic | Decision |"; "Workstream,Include (Y/N),Comment"): each row's first cell is kept or left out by the first word in
  // that column, a head that leaves out turning "yes" into a cross ("| UK political risk / Brexit overlay | Y |" under "Exclude?").
  // (Only a head over a row that holds one of its decisions, not a line that ends in such a word after a comma or a bar: "Skip the social media. ⏎ The
  // forums though, keep"; "No social media, skip"; "Subject: Nordhavn Cold Chain, scope". Nor a head that is also a decision after what a list keeps or
  // leaves out rather than after the name of a column, unless a rule of dashes follows it: "Forums, keep ⏎ News, no", against "topic,include".)
  const framedLine = (line: string) => /^\s*\|.*\|\s*$/.test(line);
  const framedCells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
  const commaCells = (line: string) => line.split(',').map(cell => cell.trim());
  // (A field name's underscore is a space: "module,in_scope,comment".)
  const headCell = (cell: string) => cell.toLowerCase().replace(/(?<=[a-z])_(?=[a-z])/g, ' ').replace(/[*_]/g, '');
  const ruleRow = (cells: string[]) => cells.every(cell => /^:?-{2,}:?$/.test(cell) || !cell);
  const decisionValue = (cell: string) => cell.toLowerCase().replace(/^[^\p{L}\u2714\u2705\u2713\u2611\u2718\u274C\u2717\u2716\u274E\u2612]+/u, '').split(/[\s,;:.!\u2013\u2014-]+/)[0] ?? '';
  const decides = (value: string) => KEPT_VALUES.has(value) || LEFT_VALUES.has(value) || DROPPED_VALUES.has(value) || value === 'true' || value === 'false';
  const decisionColumn = (top: number, framed: boolean): number => {
    const cellsOf = framed ? framedCells : commaCells;
    const heads = cellsOf(lines[top]).map(headCell);
    const column = heads.findIndex((cell, at) => at > 0 && DECISION_HEAD.test(cell));
    if (column < 1) return -1;
    const ruled = framed && top + 1 < lines.length && framedLine(lines[top + 1]) && ruleRow(framedCells(lines[top + 1]));
    if (!ruled && VALUE_HEADS.has(heads[column]) && namesCue(cellsOf(lines[top])[0] ?? '')) return -1;
    // (Within its first rows, so that a long run of lines that each look like a head stays linear.)
    for (let at = top + 1; at < lines.length && at <= top + 25 && (framed ? framedLine(lines[at]) : lines[at].split(',').length > column); at += 1) {
      const row = cellsOf(lines[at]);
      if (!ruleRow(row) && decides(decisionValue(row[column] ?? ''))) return column;
    }
    return -1;
  };
  const csvHeader = header >= 0 ? -1 : lines.findIndex((line, top) => line.split(',').length >= 2 && decisionColumn(top, false) > 0);
  if (header >= 0 || csvHeader >= 0) {
    const split = header >= 0 ? framedCells : commaCells;
    const top = header >= 0 ? header : csvHeader;
    const heads = split(lines[top]).map(headCell);
    const decision = decisionColumn(top, header >= 0);
    // (Not a table whose columns themselves are what is left out and what is kept: "| Excluded | Included |".)
    const twoColumns = heads.some(cell => /^(?:excluded|exclude|out|out of scope|not needed|not in scope|not required|not wanted|not included|no)$/.test(cell))
      && heads.some(cell => /^(?:included|include|in|in scope|needed|required|wanted|yes)$/.test(cell));
    if (decision > 0 && !twoColumns) {
      const leaving = /^(?:exclude|excluded|exclusion|skip)\b/.test(heads[decision]);
      const rows: string[] = [];
      let at = top + 1;
      for (; at < lines.length && (header >= 0 ? framedLine(lines[at]) : lines[at].split(',').length > decision); at += 1) {
        const row = split(lines[at]);
        if (ruleRow(row)) continue;
        const value = decisionValue(row[decision] ?? '');
        const kept = KEPT_VALUES.has(value) && !(leaving && ['yes', 'y', '\u2714', '\u2705', '\u2713', '\u2611'].includes(value));
        const left = (LEFT_VALUES.has(value) && !(leaving && ['no', 'n'].includes(value))) || DROPPED_VALUES.has(value)
          || (leaving && ['yes', 'y', '\u2714', '\u2705', '\u2713', '\u2611'].includes(value));
        // (As lines of their own, as a checklist's rows read: a legend over the table, "(✗ = leave out):", heads none of them.)
        if (row[0]) rows.push(left && !kept ? `Excluded: ${row[0]}.` : `${row[0]}.`);
      }
      return [...lines.slice(0, top), ...rows, ...lines.slice(at)].join('\n');
    }
  }
  if (header >= 0) {
    const cells = (line: string) => line.trim().replace(/^\||\|$/g, '').split('|').map(cell => cell.trim());
    const heads = cells(lines[header]).map(cell => cell.toLowerCase().replace(/[*_]/g, ''));
    const leftColumn = heads.findIndex(cell => /^(?:excluded|exclude|out|out of scope|not needed|not in scope|not required|not wanted|not included|no)$/.test(cell));
    const keptColumn = heads.findIndex(cell => /^(?:included|include|in|in scope|needed|required|wanted|yes)$/.test(cell));
    if (leftColumn >= 0 && keptColumn >= 0) {
      const rows: string[] = [];
      let at = header + 1;
      for (; at < lines.length && /^\s*\|.*\|\s*$/.test(lines[at]); at += 1) {
        const row = cells(lines[at]);
        if (row.every(cell => /^:?-{2,}:?$/.test(cell) || !cell)) continue;
        if (row[leftColumn]) rows.push(`- Excluded: ${row[leftColumn]}`);
        if (row[keptColumn]) rows.push(`- ${row[keptColumn]}`);
      }
      return [...lines.slice(0, header), ...rows, ...lines.slice(at)].join('\n');
    }
  }
  type Line = { bullet: string; label: string; value: string; table: boolean };
  const read: (Line | undefined)[] = lines.map(line => {
    const bullet = /^[ \t]*(?:(?:[-\u2013\u2014\u2022*\u25aa\u25cf\u25e6\u2023]+|\d{1,2}[.)])[ \t]+)?/.exec(line)?.[0] ?? '';
    const body = line.slice(bullet.length).trim().replace(/\*\*/g, '');
    // (A row may have no outer bars: "Director bios | Out".)
    const framed = /^\|(.+)\|$/.exec(body);
    const row = framed ?? /^([^|]{2,80}(?:\|[^|]{1,40})+)$/.exec(body);
    if (row) {
      const cells = row[1].split('|').map(cell => cell.trim());
      // (A value with a remark after a dash or a comma: "no - however client mentioned it in the meeting".)
      const whole = cells[cells.length - 1].toLowerCase().replace(/[.!]$/, '');
      const lead = /^([a-z]+)[ \t]*(?:[-\u2013\u2014,(:]|$)/.exec(whole)?.[1] ?? '';
      const value = KEPT_VALUES.has(lead) || LEFT_VALUES.has(lead) ? lead : whole;
      // (A line with bars and no value of a checklist may be a request: "no telegram | trace the wire payments".)
      if (!framed && !KEPT_VALUES.has(value) && !LEFT_VALUES.has(value)) return undefined;
      return cells.length >= 2 && cells[0] ? { bullet: '', label: cells[0], value, table: true } : undefined;
    }
    // ("AIS tracks - Yes"; "Port calls - No": a value after a dash.)
    // ("staff profiles -> dropped"; "booking-platform scrape -> still in": an arrow too.)
    // ("the crypto stuff - nah, they already ran chain analytics on it": an informal answer, and a remark after a comma.)
    const dashed = /^(.{2,80}?)[ \t]+(?:[-\u2013\u2014]|->|=>|\u2192)[ \t]+(yes|no|in|out|included|excluded|keep|drop|dropped|removed|cut|still in|stays|kept|nah|nope|yep|yeah)(?:[ \t]*,[ \t]*[^\n]{1,120}?)?[ \t]*[.!]?$/i.exec(body);
    if (dashed) {
      const said = dashed[2].toLowerCase();
      // (Not a "no" whose remark sets a time or a condition: "news monitoring - nah, not yet, start it Monday".)
      if (['no', 'nah', 'nope', 'out', 'excluded', 'drop', 'dropped', 'removed', 'cut'].includes(said) && DASHED_LIMITS.test(/,([^\n]*)$/.exec(body.slice(dashed[1].length))?.[1] ?? '')) return undefined;
      return { bullet, label: dashed[1].trim(), value: ['drop', 'dropped', 'removed', 'cut'].includes(said) ? 'out' : ['still in', 'stays'].includes(said) ? 'in'
        : ['nah', 'nope'].includes(said) ? 'no' : ['yep', 'yeah'].includes(said) ? 'yes' : said, table: false };
    }
    // ("election outlook,no": a row of comma-separated values.)
    const csv = /^([^,|:]{2,80}?)[ \t]*,[ \t]*(yes|no|y|n|in|out|include|exclude|included|excluded|keep|drop)[ \t]*$/i.exec(body);
    if (csv) return { bullet, label: csv[1].trim(), value: csv[2].toLowerCase() === 'drop' ? 'out' : csv[2].toLowerCase(), table: false };
    const marked = CHECKLIST_MARK.exec(body);
    if (marked) return { bullet, label: marked[1].replace(/[:\-\u2013\u2014]+$/, '').trim(), value: marked[2], table: false };
    const led = CHECKLIST_LEAD.exec(body);
    if (led) return { bullet, label: led[4].trim(), value: (led[1] ?? led[2] ?? led[3] ?? '').toLowerCase(), table: false };
    // (With a remark in brackets after it: "vessel tracking: no (I'd marked it yes by mistake)".)
    const answered = /^([^:|]{2,60}):[ \t]*([A-Za-z]+)[ \t]*[.!]?(?:[ \t]*\([^()]{1,80}\))?[ \t]*[.!]?$/.exec(body);
    return answered ? { bullet, label: answered[1].trim(), value: answered[2].toLowerCase(), table: false } : undefined;
  });
  const kept = read.filter(line => line && KEPT_VALUES.has(line.value));
  const left = read.filter(line => line && LEFT_VALUES.has(line.value));
  if (!kept.length || !left.length) return text;
  const heading = lines.filter((_line, at) => !read[at] || !(KEPT_VALUES.has(read[at]!.value) || LEFT_VALUES.has(read[at]!.value))).join('\n')
    + read.filter(line => line?.table && !KEPT_VALUES.has(line.value) && !LEFT_VALUES.has(line.value)).map(line => ` ${line!.value}`).join('');
  // ("Screening" names a piece of work as often as results: "sanctions screening - yes" under "scope for Lumen Pay".)
  if ([...kept, ...left].some(line => RESULT_VALUES.has(line!.value)) && (!SCOPE_HEADING.test(heading) || RESULT_HEADING.test(text.replace(/\bscreening\b/gi, ' ')))) return text;
  return lines.map((line, at) => {
    const entry = read[at];
    if (entry?.table && !KEPT_VALUES.has(entry.value) && !LEFT_VALUES.has(entry.value)) return '';
    if (/^[ \t]*\|?[ \t]*:?-{2,}/.test(line) && line.includes('|')) return '';
    if (!entry || !(KEPT_VALUES.has(entry.value) || LEFT_VALUES.has(entry.value))) return line;
    // (A line that already says "no" is a check before sending, not a choice: "✘ no home addresses".)
    if (/^(?:no|not|don'?t|never)\b/i.test(entry.label)) return `${entry.bullet}${entry.label}`;
    return `${entry.bullet}${LEFT_VALUES.has(entry.value) ? 'Excluded: ' : ''}${entry.label}`;
  }).join('\n');
}

/**
 * Markdown emphasis reads as its words, and a heading, a Markdown one or a line set in bold alone, as a label before a colon: "#### Exclusions"
 * and "**Out of scope**" head the lines after them as "Exclusions:" and "Out of scope:" do, and "**Exclude:**" ends with its colon.
 */
function markdownMarks(text: string): string {
  if (!/[*_#]/.test(text)) return text;
  return text.split('\n').map(line => {
    const heading = /^[ \t]*#{1,6}[ \t]+(.+?)[ \t]*#*[ \t]*$/.exec(line)?.[1] ?? /^[ \t]*(\*\*|__)([^*_\n]+?)\1[ \t]*(:?)[ \t]*$/.exec(line)?.slice(2).join('');
    const plain = (heading ?? line).replace(/\*\*|__/g, '').replace(/(^|[\s(])\*(?=\S)([^*\n]+?)\*(?=$|[\s),.;:!?])/g, '$1$2');
    return heading !== undefined && /[\p{L}\p{N})]$/u.test(plain.trim()) ? `${plain.trim()}:` : plain;
  }).join('\n');
}

/**
 * A label of exclusions that a spaced dash ends at the start of a line reads as one a colon ends ("Exclusions - crypto exchanges; deepfakes";
 * "Not needed for the Kazakh brief - election coverage - polling").
 */
// Lines that only name a section of a scope document, with or without its number ("2. Exclusions"; "§2 Exclusions"; "C. Assumptions"): they head
// the lines under them as a label with its colon does.
const HEADING_LINE = /^(?:exclusions?|excluded(?: items| topics| areas| sources| work)?|exclude|out of scope|not in scope|not included|not covered|outside (?:the )?scope|assumptions?|included|inclusions?|include|in scope|scope|timing|timeline|deliverables?|fees?|notes?|background|objectives?|purpose|methodology|approach|sources|workstreams?|out|in)$/i;

/**
 * The numbering of a scope document: a line that only names a section reads as a label ("2. Excluded" as "Excluded:"), a numbered sub-item as a
 * bulleted line ("2.1 ...", "a) ...", "(b) ...", "B1. ..."), and a section letter or sign before other text as nothing ("A. ...", "§2 ...").
 */
function outlineMarks(text: string): string {
  // (A JSON or YAML list under a key of exclusions reads as a label and its items: {"exclude": ["crypto tracing", "share price history"]}.)
  text = !/\[/.test(text) ? text : text.replace(/"?\b(exclude|excluded|exclusions|out_of_scope|out of scope|avoid|not_needed|not needed|skip)\b"?[ \t]*:[ \t]*\[([^\]\n]{3,400})\]/gi,
    (_whole: string, key: string, items: string) => `\n${key.replace(/_/g, ' ')}: ${items.replace(/["']/g, '').split(',').map(item => item.trim()).filter(Boolean).join(', ')}\n`);
  // (Enumerators inside a line after any word go too, where the line holds two or more: "The Consultant will not provide (a) profiles of the executive team,
  // or (b) commodity price forecasts".)
  text = text.split('\n').map(line => ((line.match(/(?:^|[\s"“])\((?:[a-h]|[ivx]{1,4}|\d{1,2})\)[ \t]+/g) ?? []).length >= 2
    ? line.replace(/(^|[\s"“])\((?:[a-h]|[ivx]{1,4}|\d{1,2})\)[ \t]+/g, '$1') : line)).join('\n');
  if (!/(?:^|\n)[ \t]*(?:[-*\u2022][ \t]+)?(?:\(?[A-Za-z0-9]{1,4}[.)]|\d{1,2}\.\d|\u00a7|[A-Za-z][A-Za-z ]{0,30}[ \t]*(?:\n|$))|[:;,][ \t]*\(/.test(text)) return text;
  // (Enumerators inside a line go too: "Exclusions: (i) health-policy regulation; (ii) lira currency analysis".)
  return text.replace(/([:;,][ \t]*)\((?:[ivx]{1,4}|[a-h]|\d{1,2})\)[ \t]+/g, '$1').split('\n').map(line => {
    const heading = /^[ \t]*(?:[-*\u2022][ \t]+)?(?:(?:\d{1,2}|[A-Z]|[IVX]{1,4})[.)][ \t]*|\u00a7[ \t]?\d{1,2}(?:\.\d{1,2})*\.?[ \t]*)?([A-Za-z][A-Za-z ]{0,30}?)[ \t]*:?[ \t]*$/.exec(line);
    if (heading && HEADING_LINE.test(heading[1].trim())) return `${heading[1].trim()}:`;
    const sub = line.replace(/^([ \t]*)(?:\d{1,2}(?:\.\d{1,2}){1,3}\.?|\(?[a-z]\)|\([ivx]{1,4}\)|[ivx]{1,4}\)|[A-Z]\.?\d{1,2}[.)]?)[ \t]+(?!(?:million|billion|thousand|trillion|percent|per|km|kg|tonnes?|tons?|bn|m)\b)(?=\S)/, '$1- ');
    if (sub !== line) return sub;
    return line.replace(/^([ \t]*)(?:[A-Z]\.|\u00a7[ \t]?\d{1,2}(?:\.\d{1,2})*\.?)[ \t]+(?=\S)/, '$1');
  }).join('\n');
}

const DASH_LABEL = /^([ \t]*(?:[-*\u2022][ \t]+)?(?:exclusions?|excluded(?: items| topics| areas)?|out of scope|not in scope|out of bounds|off[- ]limits|not needed|not required|not wanted|not included|no[- ]go(?: areas?| zones?| topics?| list)?)(?:[ \t]+(?:for|from|in|on)[ \t]+[^-\u2013\u2014:\n.;?!]{1,40}?)?)(?:[ \t]+[-\u2013\u2014]+[ \t]+|[ \t]*:[ \t]*)(?=\S)(.*)$/gim;
function dashLabels(text: string): string {
  if (!/[-\u2013\u2014]/.test(text)) return text;
  // (Under such a label, spaced dashes go on separating the items as commas do: "Exclusions: crypto exchanges - deepfakes - the coup".)
  return text.replace(DASH_LABEL, (_line: string, label: string, rest: string) => `${label}: ${rest.replace(/[ \t]+[-\u2013\u2014]+[ \t]+/g, ', ')}`);
}

/**
 * A label answered after a spaced dash at the start of a line reads as one answered after a colon, where the answer is a word that takes something out
 * and no object follows it ("• Crypto holdings review – REMOVED at client's request"; "Item 4: political connections – OUT ENTIRELY (per J. Seo)";
 * "Military and coup history – out entirely, per Tevita"): what the answer after the colon says then decides (see markPost), so "Police checks –
 * removed by the vendor" and "Price analysis – dropped by 4% since March" leave nothing out. (A checklist's "X - dropped" beside "Y - in" is read
 * before, see checklistMarks.) Before such an answer, examples in brackets at the end of the label go ("Commodity price exposure (EU quota, beef
 * prices): DROPPED per client" as "Commodity price exposure: DROPPED per client"), but not a limit ("Media coverage (social media only): DROPPED"), and a
 * longer label that a spaced slash or "and" joins answers for each of its parts ("Chaebol political connections / National Assembly lobbying: OUT
 * ENTIRELY"; "Westminster lobbying and regulatory engagement history – STRUCK by legal").
 */
const ANSWER_WORDS = String.raw`(?:removed|dropped|struck|deleted|excluded|scrapped|descoped|de-scoped|cut|out|not needed|not required|not wanted|withdrawn|ditched|binned)\b`;
const DASH_ANSWER = new RegExp(String.raw`^([ \t]*(?:[-*\u2022][ \t]+)?(?:\d{1,2}[.)][ \t]+)?[^\n.!?;\u2013\u2014]{2,100}?)[ \t]+[-\u2013\u2014]+[ \t]+(${ANSWER_WORDS})`
  + String.raw`(?![ \t]+(?:the|a|an|all|any|their|its|his|her|our|this|that|these|those|it|them|of|to|on|off)\b)`, 'i');
const COLON_ANSWER = new RegExp(String.raw`^((?:[^\n:]*:[ \t]*)?[ \t]*(?:[-*\u2022][ \t]+)?(?:\d{1,2}[.)][ \t]+)?)([^\n:]{2,120}?)[ \t]*:[ \t]*(${ANSWER_WORDS}.*)$`, 'i');
const LABEL_LIMITS = /\b(?:only|just|except|excepting|excluding|excl|not|but|other than|apart|beyond|without|minus|save|unless|besides)\b/i;
function labelAnswers(text: string): string {
  if (!/[\u2013\u2014]|[ \t]-[ \t]|[ \t](?:\/|and|&)[ \t]|\)[ \t]*:/i.test(text)) return text;
  const count = (part: string) => part.trim().split(/\s+/).length;
  return text.split('\n').map(line => {
    line = line.replace(DASH_ANSWER, '$1: $2');
    const answered = COLON_ANSWER.exec(line);
    if (!answered) return line;
    const [, lead, label, answer] = answered;
    const aside = /^(.*?\S)[ \t]*\(([^()\n]{2,100})\)$/.exec(label.trim());
    const head = aside && count(aside[1]) <= 5 && !LABEL_LIMITS.test(aside[2]) ? aside[1] : label.trim();
    const parts = head.split(/[ \t]+(?:\/|and|&)[ \t]+/i);
    // (Parts that only name things: not "The client agreed and the forums: out".)
    if (parts.length > 1 && count(head.replace(/\//g, ' ')) > 5 && parts.every(part => count(part) <= 5 && !part.toLowerCase().split(/\s+/).some(word => SUBJECTS.has(word)
      || CLAUSE_VERBS.has(word) || /^[a-z]{3,}ed$/.test(word)))) return parts.map(part => `${lead}${part.trim()}: ${answer}`).join('\n');
    return head === label.trim() ? line : `${lead}${head}: ${answer}`;
  }).join('\n');
}

/**
 * Clauses split on sentence ends (. ; ! ? newline), colons and the clause-break words. A spaced dash or a bracket separates
 * like a comma, and the piece after it starts or ends an aside.
 */
// A note after struck-through text that says it was taken out of the scope ("(removed per client)"; "(both removed per client email of 12/09)"), not
// by someone else ("(removed by the vendor)").
const REMOVAL_NOTE = /^\(\s*(?:both |all |each |these |those )?(?:removed|deleted|struck|dropped|cut)\b(?![^)]*\b(?:vendor|supplier|seller|target|counterparty)\b)[^)]*\)/i;
const STRUCK_LINE = /^([ \t]*)(?:[-*\u2022][ \t]+)?(?:\d+(?:\.\d+)*[.)]?[ \t]+)?~~([^~\n]{1,300})~~[ \t]*(.*)$/;

// A heading of an engagement letter's or a workplan's list of what is left out, alone on its line ("SCHEDULE 3 – EXCLUDED SERVICES"; "Annex B – Services
// outside scope"; "2. Not needed"), or before a colon ("Schedule 2 (Excluded Services): (i) vessel or aircraft tracking"; "Schedule B – Excluded services:
// (1) ..."), and a sentence that opens such a list ("The following are outside the scope of this engagement: (a) social media review; ...").
const EXCLUSION_HEADS = '(excluded services|services excluded|exclusions|exclusions from scope|excluded from scope|services outside (?:the )?scope|outside (?:the )?scope'
  + '|out of scope|not in scope|scope exclusions|not included|not needed|not required)';
// (With the heading in another language first: "Anexo 4 – Servicios excluidos / Excluded services".)
const SCHEDULE_HEADING = new RegExp('^([ \\t]*)(?:(?:schedule|annex|anexo|annexe|appendix|exhibit|attachment|part|section)[ \\t]+[A-Za-z0-9.]{1,6}[ \\t]*(?:[\u2013\u2014:-]|\\.)?[ \\t]*'
  + '|\\d{1,2}(?:\\.\\d{1,2})*\\.?[ \\t]+)?(?:[^/\\n]{1,60}/[ \\t]*)?' + EXCLUSION_HEADS + '[ \\t]*[.:]?[ \\t]*$', 'i');
const SCHEDULE_COLON = new RegExp('^([ \\t]*)(?:schedule|annex|appendix|exhibit|attachment|part|section)[ \\t]+[A-Za-z0-9.]{1,6}[ \\t]*(?:[\u2013\u2014-][ \\t]*|\\(|:[ \\t]*)?'
  + EXCLUSION_HEADS + '\\)?[ \\t]*:', 'i');
const FOLLOWING_EXCLUDED = /\bthe following (?:services |items |matters |activities |tasks |work )?(?:are|is|shall be|will be) (?:outside the scope|out of scope|excluded|not included|not in scope|beyond the scope|outside scope)(?: of (?:this|the|our) (?:engagement|agreement|assignment|mandate|review|work|services|project|retainer))?[ \t]*:/gi;

/**
 * A sign-off and the signature under it are no part of the request: the sender's name, role, company and contacts, a line that asks to follow the company
 * online and a disclaimer ("Regards, ⏎ Fahad Al-Enezi ⏎ Corporate Credit Compliance ⏎ Follow us on social media: @MubarakiyaBank ⏎ If you are not the intended
 * recipient ..."; "Regards, ⏎ Omar Al-Suwaidi ⏎ Director, Gulf Meridian Investments") read as nothing. The signature opens with a name after the sign-off
 * and ends before a line that goes on with the message: a quoted reply's header, a speaker in a chat, a list's item, a postscript or a request.
 * A name is written as one, each word with its capital or a particle of a name ("Ana de la Cruz"; "Mia T"), so a request after a sign-off is no
 * signature ("Thanks, ⏎ Keep the forums though."), and a line that asks or keeps ends the signature ("Thanks, ⏎ Ana ⏎ Forums stay in").
 */
const SIGN_OFF = /^[ \t]*(?:(?:best|kind|warm|warmest|many|with)?[ \t]*(?:regards|wishes)|thanks|thank you|thanks again|many thanks|thx|cheers|best|all the best|sincerely|yours sincerely|yours faithfully|yours truly|respectfully|talk soon|saludos|un saludo|atentamente|cordialement|met vriendelijke groet|groeten|mit freundlichen gr\u00fc\u00dfen|viele gr\u00fc\u00dfe|danke|d\u00edky|s pozdravem|grazie|cordiali saluti|merci|gracias|obrigad[oa]|abra\u00e7os|br|rgds)[ \t]*[,.!]?[ \t]*$/i;
const SIGNATURE_NAME = /^[ \t]*(?:[-\u2013\u2014/~][ \t]*)?(?:(?:dr|dra|prof|mr|mrs|ms|lic|ing|eng)\.?[ \t]+)?\p{Lu}[\p{L}\p{M}\d_.'-]*(?:[ \t]+(?:\p{Lu}[\p{L}\p{M}\d_.'-]*|(?:de|da|das|do|dos|del|della|di|du|la|le|van|von|der|den|ter|ten|al|el|bin|ibn|bint|binti|y|e|af|av|zu)(?![\p{L}\p{M}\d_.'-]))){0,4}[ \t]*$/u;
const SIGNATURE_STOP = /^[ \t]*(?:>|-{2,}|_{3,}|[-*\u2022\u2013\u2014][ \t]|\d{1,2}[.)][ \t]|\[|(?:from|sent|to|cc|subject|date|von|de|envoy\u00e9|enviado|on .{3,100} wrote)[ \t]*:|p\.?s\.?\b|(?:please|pls|also|and|but|skip|drop|don'?t|do not|no|leave|exclude|omit|ignore|remove|we|i|keep|include|add|use|cover|check|focus|stay|retain|continue|pull|run|map|trace|find|search|monitor|track|send|cut|stop|forget|avoid|kill|scrap|ditch|lose|can|could|would|should|need|let'?s|the|this|these|those|it|they)\b|[A-Z][A-Za-z .'-]{1,40}(?:\([^)\n]{1,40}\))?[ \t]*:[ \t]*\S)/i;
const SIGNATURE_ASKS = /\b(?:keep|keeps|stay|stays|staying|include|includes|exclude|excludes|skip|drop|need|needs|needed|want|wants|wanted|required|please|pls)\b/;
const DISCLAIMER = /^[ \t]*(?:disclaimer|aviso|notice|confidential|confidentiality|important notice|this (?:e-?mail|message|communication)|if you (?:are not|have received)|the information (?:in|contained)|sent from|get outlook|follow us|please consider the environment|this mailbox)/i;
function signatures(text: string): string {
  if (!/\n[ \t]*[A-Za-z\u00C0-\u017F ]{2,40}[,.!]?[ \t]*\n/.test(text)) return text;
  const lines = text.split('\n');
  for (let at = 0; at < lines.length - 1; at += 1) {
    if (!SIGN_OFF.test(lines[at])) continue;
    let name = at + 1;
    while (name < lines.length && !lines[name].trim()) name += 1;
    if (name >= lines.length || name > at + 2 || !SIGNATURE_NAME.test(lines[name]) || SIGNATURE_STOP.test(lines[name].replace(/^[ \t]*[-\u2013\u2014/~][ \t]*/, ''))) continue;
    let end = name;
    let blank = false;
    for (; end < lines.length; end += 1) {
      const line = lines[end];
      if (!line.trim()) { blank = true; continue; }
      const disclaimer = DISCLAIMER.test(line);
      // (After a blank line, only a disclaimer goes on with it; nor does a line that asks or keeps: "Forums stay in".)
      if (!disclaimer && (blank || (end > name && (SIGNATURE_STOP.test(line) || SIGNATURE_ASKS.test(line))) || line.trim().split(/\s+/).length > 12)) break;
      lines[end] = '';
    }
    at = end - 1;
  }
  return lines.join('\n');
}

/**
 * Text pasted from a web page, a PDF or a chat app reads as it was written: HTML entities and line breaks ("Please exclude:&nbsp;dark web &amp; Telegram
 * channels<br>Everything else as per SOW"), a word a PDF broke at the end of a line ("shareholder regis- ⏎ ter"), "ain't" ("we ain't bothering with the
 * forums"), and a form's examples before a label's colon, which are no part of what is filled in ("Exclusions (e.g. social media, news): police records").
 */
const ENTITIES: Record<string, string> = { nbsp: ' ', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", rsquo: '\u2019', lsquo: '\u2018', rdquo: '\u201D', ldquo: '\u201C',
  mdash: '\u2014', ndash: '\u2013', hellip: '\u2026', bull: '\u2022', middot: '\u00B7' };
// Short words a line may break a compound before, which stay words of their own ("high- ⏎ risk"; "lock- ⏎ up").
const SHORT_PARTS = new Set(['up', 'off', 'out', 'in', 'on', 'end', 'top', 'day', 'time', 'term', 'side', 'wide', 'free', 'run', 'led', 'risk', 'law', 'tax', 'year', 'old', 'new',
  'net', 'web', 'site', 'line', 'land', 'sea', 'air', 'oil', 'gas', 'arms', 'cash', 'deal', 'firm', 'fund', 'bank', 'port', 'ship', 'case', 'news', 'data', 'list']);
const DASH_ASIDE = /\b((?:please[ \t]+)?(?:do not|don[\u2019']?t|dont|won[\u2019']?t need|will not need|can do without|do without|we skip|skip|leave out|exclude|no need for|don[\u2019']?t need|do not need|don[\u2019']?t want|do not want|doesn[\u2019']?t want|does not want))[ \t]+[-\u2013\u2014][ \t]+((?:(?![ \t][-\u2013\u2014][ \t]).){8,400}?)[ \t]+[-\u2013\u2014][ \t]+(?=\S)/gi;
const ASIDE_KEEPS = /^(?:unless|if|until|till|pending|except|apart|only|as long as|provided|assuming|when|once|while|before|after|for now|for the moment|at least)\b|\b(?:need|needs|want|wants|keep|include|including|please|pls|but|however|except|unless|instead|rather)\b/i;
// What a sentence that says what is not wanted may go on to say is wanted instead ("It's not the forums we're after, it's the people behind them"),
// which makes it a contrast (see pasted).
const INSTEAD_AHEAD = /(?:[,;:\u2013\u2014]|[ \t]-[ \t])[ \t]*(?:it[\u2019']?s|it is|but|rather|instead|just|only|what)\b/i;
// ... or in the sentence after it ("It's not the bank records we're after. It's the vessel data"; "... after.⏎ What we want is the vessel data").
const INSTEAD_NEXT = /^[^.!?\n]{0,60}?(?:[.!]+[ \t]*(?:\n[ \t]*){0,2}|[ \t]*(?:\n[ \t]*){1,2})(?:it[\u2019']?s\b(?![ \t]+not\b)|it is\b(?![ \t]+not\b)|(?:rather|instead|but|what (?:we|i|the client)|we[\u2019']?re after|we are after)\b)/i;
// The pieces of the work that "... is the last thing we need" leaves out ("Executive profiles are the last thing we need on this file"), and the words
// of a count before them ("Another set of executive profiles"). Compared as written.
const LAST_THING_HEADS = new Set(['profile', 'profiles', 'analysis', 'analyses', 'report', 'reports', 'review', 'reviews', 'assessment', 'assessments', 'sweep', 'sweeps',
  'monitoring', 'coverage', 'data', 'dataset', 'datasets', 'record', 'records', 'check', 'checks', 'screening', 'screenings', 'search', 'searches', 'research', 'study',
  'studies', 'section', 'sections', 'chapter', 'chapters', 'annex', 'appendix', 'module', 'modules', 'workstream', 'workstreams', 'angle', 'memo', 'memos', 'brief',
  'briefing', 'briefings', 'summary', 'summaries', 'digest', 'digests', 'feed', 'feeds', 'alerts', 'map', 'maps', 'mapping', 'chart', 'charts', 'timeline', 'timelines',
  'list', 'lists', 'dossier', 'dossiers', 'writeup', 'overview', 'overviews', 'scrape', 'crawl', 'pull', 'outlook', 'outlooks', 'tracking', 'deck', 'decks', 'bios']);
const COUNT_HEADS = new Set(['set', 'sets', 'round', 'rounds', 'batch', 'batches', 'lot', 'lots', 'pile', 'stack', 'load', 'bunch', 'heap', 'couple', 'pair', 'series', 'layer', 'raft', 'wave']);
function lastThingWork(before: string): boolean {
  const subject = (before.split(/[.!?;:\n]/).pop() ?? '').toLowerCase().match(/[a-z]+(?:-[a-z]+)*/g) ?? [];
  if (!subject.length || subject.length > 8) return false;
  let head = '';
  for (const [at, word] of subject.entries()) {
    if (word === 'of' && COUNT_HEADS.has(subject[at - 1] ?? '')) continue;
    if (['of', 'on', 'about', 'over', 'with', 'at', 'by', 'against', 'into', 'from', 'in', 'for', 'to', 'around', 'after', 'before'].includes(word)) break;
    head = word;
  }
  return LAST_THING_HEADS.has(head.replace(/^write-up$/, 'writeup'));
}
// A setting's name, in quotes, that a tool is said to show as set (see pasted).
const SETTING_STATE = /\b((?:has|had|have|with|shows|showed|comes[ \t]+with|came[ \t]+with)[ \t]+)(['\u2018\u201C"])([^'\u2019\u201D"\n]{2,60})(['\u2019\u201D"])([ \t]+(?:ticked|checked|selected|enabled|switched[ \t]+on|turned[ \t]+on|toggled[ \t]+on|on|set|active)\b)/gi;
const SETTING_DEFAULT = /(['\u2018\u201C"])([^'\u2019\u201D"\n]{2,60})(['\u2019\u201D"])([ \t]+(?:is|was|are|were|gets|got)[ \t]+(?:ticked|checked|selected|enabled|switched[ \t]+on|turned[ \t]+on|on|set|active)[ \t]+(?:by[ \t]+default|as[ \t]+standard|out[ \t]+of[ \t]+the[ \t]+box))/gi;
function pasted(text: string): string {
  let out = text;
  if (/&(?:#\d{2,5}|[a-z]{2,6});/i.test(out)) {
    out = out.replace(/&#(\d{2,5});/g, (whole: string, code: string) => { const value = Number(code); return value > 0 && value < 0x110000 ? String.fromCodePoint(value) : whole; })
      .replace(/&([a-z]{2,6});/gi, (whole: string, name: string) => ENTITIES[name.toLowerCase()] ?? whole);
  }
  if (/<\/?(?:br|p|div|li)\b/i.test(out)) out = out.replace(/<br\s*\/?>|<\/(?:p|div|li)>/gi, '\n').replace(/<li\b[^<>\n]{0,80}>/gi, '\n- ');
  if (/[a-z]-[ \t]*\n/.test(out)) {
    out = out.replace(/\b([A-Za-z]{2,})-[ \t]*\n[ \t]*([a-z]{2,})\b/g, (_whole: string, first: string, second: string) => {
      const joined = `${first}${second}`.toLowerCase();
      return VOCABULARY_SET.has(joined) || VOCABULARY_SET.has(stem(joined)) || (second.length <= 4 && !SHORT_PARTS.has(second)) ? `${first}${second}` : `${first}-${second}`;
    });
  }
  // ("Another set of executive profiles is the last thing we need" says what "... is not something we need" says, when what is the last thing is
  // a piece of the work, not what may befall the client: "A police investigation is the last thing we need right now".)
  return out.replace(/\bain[\u2019']?t\b/gi, 'are not')
    // ("Neither police reports nor arrest records are needed"; "None of the think-tank papers are needed": what "... are not needed" says.)
    .replace(/\bneither[ \t]+([^.;:!?\n]{2,80}?)[ \t]+nor[ \t]+([^.;:!?\n]{2,80}?)[ \t]+(is|are)[ \t]+(needed|required|necessary|wanted|relevant)\b/gi, '$1 and $2 $3 not $4')
    .replace(/\bnone[ \t]+of[ \t]+((?:the|these|those|our|their|its)[ \t]+[^.;:!?\n]{2,80}?)[ \t]+(is|are)[ \t]+(needed|required|necessary|wanted|relevant)\b/gi, '$1 $2 not $3')
    // ("please don't auto-add the hourly news watch": the verb a tool would do by itself.)
    .replace(/\bauto-(?=(?:add|adding|include|including|attach|enable|run|generate|create|populate|subscribe|insert|apply|select|tick|schedule|start|set)\b)/gi, '')
    // (The name of a setting a tool shows as it is set describes the tool: "The Lisbon team's account has 'exclude news' ticked by default".)
    .replace(SETTING_STATE, (_whole: string, lead: string, open: string, _name: string, close: string, state: string) => `${lead}${open}setting${close}${state}`)
    .replace(SETTING_DEFAULT, (_whole: string, open: string, _name: string, close: string, state: string) => `${open}setting${close}${state}`)
    // ("Another set of executive profiles is the last thing we need": more of them, as "more executive profiles" says.)
    .replace(/\b(?:yet[ \t]+another|one[ \t]+more|another|a)[ \t]+(?:set|batch|round|pile|stack|bunch|series|wave|load|raft|tranche|heap)[ \t]+of[ \t]+(?=[A-Za-z])/gi, 'more ')
    .replace(/\b(is|are|[\u2019']s|[\u2019']re)[ \t]+the[ \t]+(?:very[ \t]+)?last[ \t]+thing[ \t]+(we|i|the client|our client)[ \t]+(need|needs|want|wants)\b/gi,
      (whole: string, verb: string, who: string, need: string, offset: number, all: string) => lastThingWork(all.slice(0, offset)) ? `${verb} not something ${who} ${need}` : whole)
    // ("What we don't need from you is the social media sweep" says "we don't need the social media sweep", and "It's not the share price we're after"
    // says "we don't need the share price"; not where what is wanted instead follows: "It's not the forums we're after, it's the people behind them".)
    .replace(/\b(what|the[ \t]+(?:one[ \t]+|only[ \t]+)?(?:thing|part|bit|piece|section|item|area|angle)s?)[ \t]+(we|i|the client|our client|legal|compliance)[ \t]+(don[\u2019']?t|do not|doesn[\u2019']?t|does not|won[\u2019']?t|will not)[ \t]+(need|want|require)((?:[ \t]+(?:from you|from us|in there|in it|in the (?:report|brief|file|draft|dossier)|on this(?: one| job| file)?|for this(?: one| job)?))?)[ \t]+(?:is|are)[ \t]+(?=\S)/gi, '$2 $3 $4 ')
    .replace(/\bit[\u2019']?s[ \t]+not[ \t]+((?:the|any|that|those|these)[ \t]+[^.,;:!?\n]{2,60}?)[ \t]+(?:that[ \t]+)?(?:(?:we[\u2019']?re|we are|i[\u2019']?m|i am|the client is)[ \t]+(?:after|looking for|interested in|chasing)|(?:we|i|the client)[ \t]+(?:need|needs|want|wants))\b/gi,
      (whole: string, object: string, offset: number, all: string) => {
        const after = all.slice(offset + whole.length);
        const rest = after.split(/[.!?\n]/)[0] ?? '';
        // ("It's not the Telegram channels we're after so much as the people running them".)
        return INSTEAD_AHEAD.test(rest) || /^[ \t]+(?:so much as|as much as|but|rather|instead)\b/i.test(rest) || INSTEAD_NEXT.test(after) ? whole : `we don't need ${object}`;
      })
    .replace(/[ \t]*\((?:e\.?[ \t]?g\.?|eg|for example|for instance|such as|i\.?[ \t]?e\.?)[ ,:][^()\n]{0,100}\)(?=[ \t]*:)/gi, '')
    // (An aside between dashes right after an exclusion, before what it leaves out, holds it back: "please do not - and I know Mattias will grumble ... -
    // run the dark web sweep". Not one that sets a condition or a time, or asks for something: "do not - unless they insist - pull the forums".)
    .replace(DASH_ASIDE, (whole: string, lead: string, aside: string) => ASIDE_KEEPS.test(aside) ? whole : `${lead} `);
}

/**
 * A proposal to leave something out, asked as a question, that the next line answers yes is a decision ("Rafael: drop the crypto angle for the
 * Maracaibo poultry file? ⏎ Yusleidy (client): 👍"; "Pimchanok: no news monitoring this round, ok? ⏎ Khun Somchai (client): ✅✅"; "Arash: couldn't
 * we just leave out the news? ⏎ Shirin (lead): agreed, drop it"). Its question mark and the words that only ask ("couldn't we just", ", ok") are
 * taken out, so that it reads as the request it became. A proposal answered no, with a cross or with "keep it", or not answered at all, stays a
 * question.
 */
const SPEAKER = String.raw`(?:[A-Z\u00C0-\u017F][\w\u00C0-\u017F.'\u2019-]*(?:[ \t]+[A-Za-z\u00C0-\u017F][\w\u00C0-\u017F.'\u2019-]*){0,3}(?:[ \t]*\([^()\n]{1,30}\))?[ \t]*(?:\d{1,2}:\d{2}[ \t]*)?:[ \t]*)`;
const PROPOSAL = new RegExp(String.raw`^([ \t]*(?:>[ \t]*)?${SPEAKER}?)(?:(?:so|ok|okay|hmm|quick q)[ \t,]+)?(?:(?:can|could|shall|should)(?:n['\u2019]?t|[ \t]+not)?[ \t]+we[ \t]+(?:just[ \t]+)?|(?:i['\u2019]?m[ \t]+)?thinking[ \t]+we[ \t]+(?:should[ \t]+|could[ \t]+|can[ \t]+)?|how[ \t]+about[ \t]+we[ \t]+|what[ \t]+if[ \t]+we[ \t]+|maybe[ \t]+we[ \t]+(?:should[ \t]+|can[ \t]+)?|i[ \t]+suggest[ \t]+we[ \t]+|(?:are[ \t]+we[ \t]+)?(?:ok|okay|happy|fine)[ \t]+to[ \t]+)?((?:drop|skip|leave[ \t]+out|cut|remove|exclude|scrap|ditch|lose|no)\b[^?\n]{2,160}?)(?:[ \t]*,[ \t]*(?:ok|okay|right|yes|agreed|correct|fine))?[ \t]*\?+`, 'iu');
const ANSWERED_YES = new RegExp(String.raw`^[ \t]*(?:>[ \t]*)?${SPEAKER}?(?:yes|yep|yeah|yup|sure|agreed|agree|ok|okay|correct|confirmed|go ahead|do it|sounds good|absolutely|definitely|please do|\u{1F44D}|\u2705|\u{1F44C}|\u2714|\u2611|\u2713|\u{1F4AF})`, 'iu');
const ANSWER_DOUBTS = /\b(?:but|keep|not|no|don['\u2019]?t|wait|actually|hold on|let['\u2019]?s discuss|later)\b|\u{1F44E}|\u274C/iu;
// An answer that turns the proposal down, at once or in a later line of the thread ("Yusleidy: no"; "\uD83D\uDC4E"; "Tomas (CFO): actually no, keep it").
const PROPOSAL_REFUSALS = String.raw`(?:no(?=[ \t]*(?:$|[,.!;:\u2013\u2014-]|(?:thanks|thank|keep|we|let|leave|don|do|not|it|that|way|need|i)\b))|nope|nah|not yet|not now|not this time|scratch that|on second thought|not so fast|keep (?:it|them|that|those)|let['\u2019]?s keep|we need (?:it|that|them|those)|don['\u2019]?t drop|do not drop|(?:\u{1F44E}|\u274C)(?![ \t]*\d))`;
const ANSWERED_NO = new RegExp(String.raw`^[ \t]*(?:>[ \t]*)?${SPEAKER}?${PROPOSAL_REFUSALS}`, 'iu');
const LATER_DOUBT = new RegExp(String.raw`^[ \t]*(?:>[ \t]*)?${SPEAKER}?(?:actually|wait|hold on|hang on|${PROPOSAL_REFUSALS})`, 'iu');
// An answer that puts a condition or a doubt on the proposal, or asks back ("Khaled: only if the client signs off, ask Rana first"; "why?").
const ANSWERED_DOUBT = new RegExp(String.raw`^[ \t]*(?:>[ \t]*)?${SPEAKER}?(?:(?:only if|if|unless|not until|once|after|when|depends|it depends|let me|let['\u2019]?s check|need to check|check with|ask [a-z]+ first|not sure|unsure|maybe|perhaps|possibly|hmm+|why|what about|are you sure|hold on|wait|hang on)\b|\?)`, 'iu');
// A row of a table that records a request to leave something out as turned down ("| Drop the crypto tracing | target's lawyers | rejected |") leaves
// nothing out: the row keeps only its decision. Not a row that turns down the material itself ("| Telegram sweep | rejected |").
const ROW_ASKS = /^(?:please[ \t]+)?(?:drop|skip|leave[ \t]+out|remove|exclude|cut|omit|no|don[\u2019']?t|do[ \t]+not|stop|ignore|scrap|ditch|lose|kill|axe|bin|take[ \t]+out|strip[ \t]+out)\b/i;
const ROW_REFUSED = /^(?:rejected|declined|refused|denied|overruled|vetoed|turned[ \t]+down|not[ \t]+agreed|not[ \t]+approved|not[ \t]+accepted|disagreed)\b/i;
function refusedRows(text: string): string {
  if (!/\|/.test(text)) return text;
  return text.split('\n').map(line => {
    const row = /^[ \t]*\|(.+)\|[ \t]*$/.exec(line);
    if (!row) return line;
    const cells = row[1].split('|').map(cell => cell.trim());
    const refused = cells.filter(cell => ROW_REFUSED.test(cell));
    return cells.length >= 2 && refused.length && cells.some(cell => ROW_ASKS.test(cell)) ? `| ${refused.join(' | ')} |` : line;
  }).join('\n');
}
// Cuts proposed as a numbered list on one line ("two cuts proposed for the Montréal REIT job: (1) drop the regulatory filings review, (2) drop the
// inauthentic account analysis on X"), which the next lines answer by number ("1, not sure ... 2, yes, drop it"; "dropping 2 only, 1 stays"): only the
// cuts answered yes, and not taken back, are decisions; the others are taken out.
const PROPOSING = /\b(?:propos(?:e|ed|al|als|ing)|suggest(?:ed|ion|ions|ing)?|options?|ideas?|possible cuts?)\b/i;
const NUMBERED_CUT = /(?:^|[\s:;,])\(?([1-9])[).][ \t]+((?:please[ \t]+)?(?:drop|skip|cut|remove|leave[ \t]+out|exclude|scrap|ditch|lose|no)\b.*?)(?=[ \t]*[,;]?[ \t]*\(?[1-9][).][ \t]|[ \t]*$)/gi;
function numberedCuts(text: string): string {
  if (!/[1-9][).]/.test(text) || !PROPOSING.test(text)) return text;
  const lines = text.split('\n');
  for (let at = 0; at < lines.length; at += 1) {
    if (!PROPOSING.test(lines[at])) continue;
    const cuts = [...lines[at].matchAll(NUMBERED_CUT)];
    if (cuts.length < 2) continue;
    const verdict = new Map<string, boolean>();
    for (let next = at + 1, seen = 0; next < lines.length && seen < 4; next += 1) {
      if (!lines[next].trim()) continue;
      seen += 1;
      const said = lines[next].toLowerCase();
      for (const [, number] of cuts) {
        const yes = new RegExp(String.raw`(?:^|[^\d])${number}[ \t]*[,:.)\u2013\u2014-]?[ \t]*(?:yes|yep|yeah|ok|okay|agreed|fine|sure|go ahead|drop it|cut it|do it|\u{1F44D}|\u2705)|(?:dropping|drop|cut|cutting|remove|removing|kill|scrap)[ \t]+(?:item[ \t]+|number[ \t]+|#)?${number}(?![\d])`, 'u');
        const no = new RegExp(String.raw`(?:^|[^\d])${number}[ \t]*[,:.)\u2013\u2014-]?[ \t]*(?:no\b|nope|not sure|unsure|keep|maybe|hmm|stays)|(?:^|[^\d])${number}[ \t]+stays|keep[ \t]+(?:item[ \t]+|#)?${number}(?![\d])`, 'u');
        if (no.test(said)) verdict.set(number, false);
        else if (yes.test(said)) verdict.set(number, true);
      }
      // ("dropping 2 only": the rest stay.)
      const only = /(?:dropping|drop|cut|cutting)[ \t]+(?:item[ \t]+|#)?([1-9])[ \t]+only\b/.exec(said);
      if (only) for (const [, number] of cuts) verdict.set(number, number === only[1]);
    }
    const first = cuts[0].index ?? 0;
    const kept = cuts.filter(([, number]) => verdict.get(number) === true).map(([, , cut]) => `${cut.trim().replace(/[,;.]+$/, '')}.`);
    lines[at] = `${lines[at].slice(0, first).replace(/[ \t]*$/, '')} ${kept.join(' ')}`.trimEnd();
  }
  return lines.join('\n');
}
// A proposal or a change request whose status says it was turned down, withdrawn or is still open ("#12 (v4) Proposed: drop the AIS feed for the two
// salvage tugs. Status: REJECTED"; "Proposed: remove the director profiles. Status: WITHDRAWN by requester") leaves nothing out: its order is taken out.
// One approved, accepted or done stands.
const PROPOSED_LABEL = /^(.*?\b(?:proposed|proposal|suggested|suggestion|requested|change[ \t]+request|cr)[ \t]*(?::|[ \t][-\u2013\u2014])[ \t]*)((?:please[ \t]+)?(?:drop|skip|leave[ \t]+out|remove|exclude|cut|omit|no|don[\u2019']?t|do[ \t]+not|stop|ignore|scrap|ditch|lose|kill|axe|bin|take[ \t]+out|strip[ \t]+out)\b.*?)(?=[ \t]*[.;,]?[ \t]*\bstatus\b|[ \t]*$)/i;
const STATUS_OPEN = /\bstatus[ \t]*[:\-\u2013\u2014]?[ \t]*(?:rejected|declined|refused|denied|overruled|vetoed|withdrawn|retracted|cancell?ed|not[ \t]+(?:agreed|approved|accepted)|open|pending|on[ \t]+hold|under[ \t]+review|tb[cd]|awaiting)\b/i;
function refusedStatus(text: string): string {
  if (!/\bstatus\b/i.test(text)) return text;
  const lines = text.split('\n');
  for (let at = 0; at < lines.length; at += 1) {
    const proposal = PROPOSED_LABEL.exec(lines[at]);
    if (!proposal) continue;
    // (The status on its line or on one of the next two.)
    const near = [lines[at].slice(proposal[0].length), ...lines.slice(at + 1, at + 3)];
    const statusAt = near.findIndex(line => /\bstatus\b/i.test(line));
    if (statusAt < 0 || !STATUS_OPEN.test(near[statusAt])) continue;
    lines[at] = `${proposal[1].replace(/[ \t]*$/, '')} ${lines[at].slice(proposal[0].length).trim()}`.trimEnd();
  }
  return lines.join('\n');
}
// A decision to leave a piece of the work out, written as a noun and approved ("D-14 Exclusion of subsidiary-level registry pulls: approved (C. Mwansa)";
// "Removal of the crypto exchange tracing: agreed by all three sponsors"; "Dropping the maritime incident section: confirmed by Abdullah"; "The removal
// of the political risk chapter was approved without conditions") reads as the order it settles. Not one still open, turned down or only proposed,
// one approved on a condition ("approved subject to the board ratifying it"), one by someone outside the work ("per the AG"), nor one about
// anything but a piece of the work ("Exclusion of the protest leaders from the amnesty: confirmed").
const NOMINAL_DECISION = /(^|[.;:!?\n]|\b[A-Z]{1,4}-?\d{1,5}\b)([ \t]*(?:[-*\u2022][ \t]+)?)(?:the[ \t]+)?(exclusion|removal|omission|deletion|descoping|dropping|cutting|excluding|removing|omitting|skipping|scrapping)[ \t]+(?:of[ \t]+)?([^:;.\n]{3,160}?)(?:[ \t]*[:,–—][ \t]*|[ \t]+-[ \t]+|[ \t]+)(?:(?:was|is|were|are|has[ \t]+been|have[ \t]+been|now|formally|officially|unanimously)[ \t]+)*(?:approved|agreed|confirmed|accepted|signed[ \t]+off|adopted|endorsed|ratified)\b([^.\n]*)/gi;
const DECIDED_WORK = /\b(?:section|sections|chapter|chapters|sweep|sweeps|monitoring|tracing|tracking|analysis|review|reviews|pulls?|profiles?|profiling|work|workstream|strand|digest|feed|feeds|research|screening|checks?|reports?|data|records|map|mapping|chart|charts|lookups?|coverage|piece|module|annex|appendix|tracker|alerts?|scrape|scraping|searches|search|bios|literature|studies|study|outlook|assessment)\b/i;
const DECISION_HELD = /\b(?:subject[ \t]+to|if|unless|pending|provided|on[ \t]+condition|once|until|but[ \t]+not|not[ \t]+yet|conditionally|in[ \t]+principle)\b|\b(?:per|by)[ \t]+(?:the[ \t]+)?(?:un|eu|ofac|treasury|government|ministry|minister|regulators?|courts?|judge|parliament|senate|congress|president|police|authorities|authority|commission|tribunal|ag|attorney[ \t]+general|state[ \t]+house|central[ \t]+bank|target|vendor|counterparty|seller|other[ \t]+side)\b/i;
function nominalDecisions(text: string): string {
  if (!/\b(?:exclusion|removal|omission|deletion|descoping|dropping|cutting|excluding|removing|omitting|skipping|scrapping)\b/i.test(text)) return text;
  return text.replace(NOMINAL_DECISION, (whole: string, start: string, space: string, _noun: string, object: string, tail: string) => {
    const from = /\bfrom[ \t]+(?:the[ \t]+|our[ \t]+|this[ \t]+|their[ \t]+)?((?:[\w-]+[ \t]*){1,4})/i.exec(object);
    if (!DECIDED_WORK.test(object) || DECISION_HELD.test(tail) || (from && !/\b(?:scope|engagement|report|plan|workplan|brief|dossier|review|project|deliverables?|pack|deck|summary|annex|mandate|assignment|work|sow|proposal|file|job)\b/i.test(from[1]))) return whole;
    return `${start}${space}Leave out ${object.trim()}.`;
  });
}
// A ticket or a card the team closes as not to be done ("GRID-210  Coup risk scenarios, Niger | Won't do (client decision)"; "- Province-level unrest
// tracker: Won't do (sponsor decision, final)"; "INT-4410  Disinformation narrative mapping" over "Resolution: Won't Do"; "moved 'Telegram and VK channel
// sweep' from Doing to Descoped"; "Please mark the cartel-link screening ... as descoped") reads as the order it records. Not a card parked, blocked,
// done or deferred, and not "won't fix".
const CLOSED_STATUS = String.raw`(?:won['’]?t[ \t]+do|wont[ \t]+do|will[ \t]+not[ \t]+do|descoped|de-scoped|out[ \t]+of[ \t]+scope|not[ \t]+in[ \t]+scope|removed[ \t]+from[ \t]+scope)`;
const TICKET_CLOSED = new RegExp(String.raw`^([ \t]*(?:[-*•][ \t]+)?)(?:[A-Z][A-Z0-9]{1,9}-\d{1,6}[ \t]+)?([^|\n:]{3,120}?)[ \t]*[|:][ \t]*${CLOSED_STATUS}\b([^\n]*)$`, 'i');
const TICKET_LINE = /^([ \t]*)([A-Z][A-Z0-9]{1,9}-\d{1,6})[ \t]+([^|\n]{3,120})$/;
const RESOLUTION_CLOSED = new RegExp(String.raw`^[ \t]*(?:resolution|status)[ \t]*:[ \t]*${CLOSED_STATUS}\b`, 'i');
const CARD_MOVED = new RegExp(String.raw`\bmoved[ \t]+['"‘“]([^'"‘’“”\n]{3,120})['"’”][ \t]+from[ \t]+[^\n]{1,40}?[ \t]+to[ \t]+${CLOSED_STATUS}`, 'gi');
const MARKED_CLOSED = new RegExp(String.raw`\bmark[ \t]+((?:the[ \t]+)?[^.;:\n]{3,120}?)[ \t]+as[ \t]+${CLOSED_STATUS}\b`, 'gi');
function ticketStatuses(text: string): string {
  if (!new RegExp(CLOSED_STATUS, 'i').test(text)) return text;
  const lines = text.replace(CARD_MOVED, (_whole: string, card: string) => `moved it. Leave out ${card.trim()}.`)
    .replace(MARKED_CLOSED, (_whole: string, work: string) => `leave out ${work.trim()}`).split('\n');
  for (let at = 0; at < lines.length; at += 1) {
    // (A card closed as a duplicate of another only names it: "RSK-89  Executive interviews (Huye) | Duplicate of RSK-88".)
    const duplicate = /^([ \t]*(?:[-*\u2022][ \t]+)?)([A-Z][A-Z0-9]{1,9}-\d{1,6})[ \t]+[^|\n]{3,120}?[ \t]*\|[ \t]*(duplicate[ \t]+(?:of|ticket|card)\b[^\n]*)$/i.exec(lines[at]);
    if (duplicate) { lines[at] = `${duplicate[1]}${duplicate[2]} | ${duplicate[3]}`; continue; }
    const closed = TICKET_CLOSED.exec(lines[at]);
    // (Not a heading of the document that lists what is out under it: "Section 5: Out of Scope".)
    if (closed && !/\b(?:status|resolution|labels?|priority|type|owner)$/i.test(closed[2].trim())
      && !/^(?:section|part|chapter|annex|appendix|schedule|item|clause|para(?:graph)?|step|phase|stage|article|tab|sheet)\b|^[\dIVXivx.()]+$/i.test(closed[2].trim())) { lines[at] = `${closed[1]}Leave out ${closed[2].trim()}.${closed[3]}`; continue; }
    if (RESOLUTION_CLOSED.test(lines[at])) {
      for (let back = at - 1; back >= Math.max(0, at - 2); back -= 1) {
        const ticket = TICKET_LINE.exec(lines[back]);
        if (ticket) { lines[back] = `${ticket[1]}${ticket[2]} Leave out ${ticket[3].trim()}.`; break; }
      }
    }
  }
  return lines.join('\n');
}

/**
 * A spoken correction of what an order to leave something out named takes that order back and leaves out what it names instead, as "Scratch that and
 * skip ..." does ("Skip the forums. Sorry, no, I mean the news."; "can you leave out the, uh, the political stuff... sorry, no, I mean the policy
 * stuff, like the think-tank papers on beneficiation, yeah, leave those out"; "What I mean is the forums, not the news"). Only after the team's own
 * order, which opens the sentence before it or its own sentence up to the comma before it: not after a question, a double negative ("don't skip the
 * forums") or someone else's plan ("the vendor will skip the forums"), and only where what it names is a thing, not a remark ("I mean, they're
 * useless anyway").
 */
const CORRECTION = /(^|\.{2,}|[.!?\n\u2026]|,|[ \t](?=(?:sorry|oops)\b|no[ \t]+(?:i|we)[ \t]+mean))([ \t]*)((?:(?:sorry|oops|wait|actually|um+|uh+|erm|er|ah|hmm+)[ \t]*[,.]?[ \t]*)*(?:no[ \t]*[,.]?[ \t]*)?(?:what[ \t]+)?(?:i|we)[ \t]+mean(?:t)?(?:[ \t]+(?:is|was))?[ \t]*,?[ \t]+)([^.!?\n\u2026]{1,200}?)(?=[ \t]*(?:\.{2,}|[.!?\n\u2026]|$))/gi;
const CORRECTED_ORDER = /^[ \t]*(?:(?:um+|uh+|erm|er|so|ok|okay|and|also|then|right|well)[ \t]*,?[ \t]+)*(?:for[ \t]+[^,.!?\n]{1,60},[ \t]*)?(?:(?:please|pls|can you|could you|would you|can we|could we|let'?s)[ \t]+)?(?:skip|drop|exclude|omit|remove|cut|ignore|leave[ \t]+out|leave[ \t]+[^.!?\n,]{1,60}?[ \t]+out\b|no[ \t]+(?=[a-z]))/i;
const CORRECTED_TAIL = /^(.*?)(?:[ \t]*,?[ \t]+not[ \t]+(?:the[ \t]+|a[ \t]+|an[ \t]+)?[a-z][\w' -]{0,60}?)?(?:[ \t]*,?[ \t]*(?:(?:yeah|yes|ok|okay|so)[ \t]*,?[ \t]+)?(?:leave[ \t]+(?:those|that|it|them)[ \t]+out|(?:skip|drop|exclude|omit|cut)[ \t]+(?:those|that|it|them)))?[ \t]*$/i;
const CORRECTED_OBJECT = /^((?:(?:the|a|an|our|their|its|any|all|just|only)[ \t]+){0,2}[a-z][\w'-]*(?:[ \t]+[a-z][\w'-]*){0,5}?)((?:[ \t]*,?[ \t]+(?:like|such as|e\.g\.|i\.e\.|including)[ \t]+[^,]{1,100})?)$/i;
const NOT_CORRECTED_OBJECT = /\b(?:i|we|you|they|he|she|it|is|are|was|were|be|been|should|could|would|will|can|must|need|needs|want|wants|keep|include|do|does|did|have|has|had|not|no|don'?t|really|mean|meant)\b/i;
function spokenCorrections(text: string): string {
  if (!/\bmean/i.test(text)) return text;
  return text.replace(CORRECTION, (whole: string, sep: string, space: string, _lead: string, rest: string, offset: number, all: string) => {
    const tail = CORRECTED_TAIL.exec(rest);
    const object = CORRECTED_OBJECT.exec((tail?.[1] ?? rest).trim());
    if (!object || NOT_CORRECTED_OBJECT.test(object[1])) return whole;
    // (The order before it: the sentence before its full stop or its line, or its own sentence up to the comma or the spoken marker; never a
    // question.)
    if (!sep) return whole;
    const ending = all.slice(0, offset).replace(/[\s.!?\u2026]+$/, '');
    if (`${all.slice(ending.length, offset)}${sep}`.includes('?')) return whole;
    const before = ending.slice(Math.max(...['\n', '.', '!', '?', '\u2026'].map(mark => ending.lastIndexOf(mark))) + 1);
    if (!CORRECTED_ORDER.test(before) || /\b(?:don'?t|do not|never|not)[ \t]+(?:skip|drop|exclude|omit|remove|cut|ignore|leave|forget)\b|\bforget\b/i.test(before)) return whole;
    // (After a comma, a spoken marker or an ellipsis character, a full stop: the taking back opens a sentence of its own.)
    return `${sep === ',' || sep === '\u2026' || /^[ \t]$/.test(sep) ? '.' : sep}${space || ' '}Scratch that and skip ${object[1]}${object[2]}`;
  });
}

function confirmations(text: string): string {
  text = numberedCuts(refusedStatus(refusedRows(ticketStatuses(nominalDecisions(text)))));
  if (!/\?/.test(text)) return text;
  const lines = text.split('\n');
  for (let at = 0; at < lines.length - 1; at += 1) {
    const proposal = PROPOSAL.exec(lines[at]);
    if (!proposal) continue;
    let answer = at + 1;
    while (answer < lines.length && !lines[answer].trim()) answer += 1;
    if (answer >= lines.length || answer > at + 2) continue;
    // A proposal turned down, or agreed to only with a doubt or a condition ("yes, but only after Friday's call"), leaves nothing out: the
    // proposal is taken out, its speaker kept.
    const yes = ANSWERED_YES.test(lines[answer]);
    const doubted = yes && ANSWER_DOUBTS.test(lines[answer].replace(ANSWERED_YES, ''));
    // (Nor one that a later line of the thread takes back: "Yusleidy (client): \uD83D\uDC4D \u23CE Tomas (CFO): actually no, keep it".)
    let later = answer + 1;
    let takenBack = false;
    for (let seen = 0; later < lines.length && seen < 3 && !PROPOSAL.test(lines[later]); later += 1) {
      if (!lines[later].trim()) continue;
      seen += 1;
      if (LATER_DOUBT.test(lines[later])) { takenBack = true; break; }
      // (A new question opens a new exchange: "any other changes? ⏎ nope, all good".)
      if (lines[later].includes('?')) break;
    }
    if (ANSWERED_NO.test(lines[answer]) || ANSWERED_DOUBT.test(lines[answer]) || doubted || (yes && takenBack)) {
      lines[at] = `${proposal[1]}${lines[at].slice(proposal[0].length)}`;
      continue;
    }
    if (!yes) continue;
    lines[at] = `${proposal[1]}${proposal[2]}.${lines[at].slice(proposal[0].length)}`;
  }
  return lines.join('\n');
}

/**
 * A title in single quotes is someone else's words, as one in double quotes is: on a subject or title line ("Subject: 'Why we don't need another
 * think tank' (op-ed, The Continental, 3 Oct)"; "Subject: FW: 'No arrests in Port Harcourt fraud' - Reuters"), and before what kind of piece it
 * names ("the 'No social media, no problem' column"; "'Why we don't need another think tank' (op-ed)"). Its quotes are written as double quotes,
 * which `quotedFlags` reads. An apostrophe inside a word ("don't") is no quote.
 */
// (A subject line, not a forwarded message's: "FW: from Nino at the Batumi trout farm: 'Please skip the Telegram channels entirely'" relays the client.)
const TITLE_LINE = /^[ \t]*(?:>[ \t]*)*(?:subject|subj|title|headline|betreff|asunto|objet|oggetto|assunto)[ \t]*:/i;
const SINGLE_QUOTED = /(^|[\s:(\[])['\u2018]((?:[^'\u2018\u2019\n]|(?<=[A-Za-z])['\u2019](?=[A-Za-z]))+?[A-Za-z0-9.!?])['\u2019](?=[\s)\]\-\u2013\u2014,.:;!?]|$)/g;
const TITLED_PIECE = /^[ \t]*(?:\([ \t]*|,[ \t]*(?:an?|the)[ \t]+|[\u2013\u2014-][ \t]*(?:an?|the)?[ \t]*)?(?:op-?ed|opinion piece|editorial|column|article|essay|headline|blog ?post|podcast|video|interview|press release|report|story|piece|paper|book|talk|speech|tweet|thread)\b(?!-)/i;
function titleQuotes(text: string): string {
  if (!/['\u2018]/.test(text)) return text;
  return text.split('\n').map(line => {
    const titled = TITLE_LINE.test(line);
    return line.replace(SINGLE_QUOTED, (whole: string, lead: string, inner: string, offset: number) => {
      if (!/\s/.test(inner)) return whole;
      if (titled || TITLED_PIECE.test(line.slice(offset + whole.length))) return `${lead}"${inner}"`;
      return whole;
    });
  }).join('\n');
}

/**
 * A transcribed voice note that runs on without stops reads as sentences that its spoken markers open ("... so keep that in and um the Turkish election stuff
 * you can leave out completely ..."): a filler with "so" or after "and", so that what one sentence reports ("Ole says there was something about their
 * boats") does not reach the requests after it; a correction ("no wait, scratch that") stays in its sentence. Only on a long line of a transcript with
 * almost no stops.
 */
const TRANSCRIPT = /(?:voice ?(?:note|memo|message|mail)|voicemail|transcri|sprachnachricht|audio de|nota de voz|m\u00e9mo vocal)/i;
const VOICE_MARKERS = /[ \t]+(?=(?:um|uh|er|erm) so\b|(?:ok|okay|right|bueno|este) (?:so|and)\b|so (?:yeah|um|uh|er)\b|and (?:um|uh|er|erm|oh)\b|oh (?:and|also)\b|(?:also|plus) (?:um|uh|er)\b)/gi;
function voiceBreaks(text: string): string {
  if (!TRANSCRIPT.test(text.slice(0, 200))) return text;
  return text.split('\n').map(line => {
    const count = line.split(/\s+/).length;
    if (count < 25 || (line.match(/[.!?;]/g) ?? []).length * 20 > count) return line;
    return line.replace(VOICE_MARKERS, '. ');
  }).join('\n');
}

// The most words a look back or ahead within a clause reads: longer than any clause of a real request (the labeled sets' longest has 112), so that a
// run of thousands of words in one clause costs time in proportion to its length.
const LONG_CLAUSE = 200;
// Verbs an order may open with after "never" (see neverOrders). Compared lower-cased.
const NEVER_VERBS = new Set(['use', 'pull', 'include', 'cite', 'rely', 'touch', 'source', 'quote', 'search', 'scrape', 'consult', 'draw', 'trust', 'add', 'buy',
  'request', 'collect', 'gather', 'access', 'query', 'monitor', 'track', 'follow', 'dig', 'trawl', 'profile', 'contact', 'approach', 'mention', 'share', 'send',
  'forward', 'publish', 'post', 'go', 'look', 'check', 'run', 'bother', 'waste', 'spend', 'invent', 'fabricate', 'hallucinate', 'speculate', 'name', 'call',
  'email', 'message', 'interview', 'visit', 'open', 'download', 'store', 'save', 'print', 'upload', 'paste', 'copy', 'overlook', 'ignore', 'forget', 'skip',
  'exclude', 'omit', 'drop', 'avoid', 'miss', 'neglect', 'leave', 'remove', 'lose', 'discount', 'dismiss', 'underestimate', 'disregard', 'rule', 'write',
  'hesitate', 'hold', 'be', 'wait', 'cut', 'scrap', 'ditch', 'stop', 'assume', 'treat', 'present', 'report', 'cover', 'chase', 'pursue', 'investigate',
  'research', 'review', 'watch', 'scan', 'crawl', 'browse', 'read', 'take', 'bring', 'mix', 'merge', 'combine', 'attribute', 'reveal', 'disclose', 'leak',
  'tell', 'alert', 'tip', 'confront', 'pay', 'join', 'create', 'impersonate', 'pose', 'log', 'sign', 'click', 'reply', 'respond', 'act', 'engage', 'lean',
  'depend', 'base', 'put', 'accept', 'believe', 'equate', 'conflate', 'confuse']);
// Words that may open a sentence before an order that "never" opens after a comma ("For the asset review, never rely on news reports").
const ORDER_OPENERS = new Set(['for', 'on', 'in', 'as', 'when', 'whenever', 'if', 'also', 'again', 'please', 'pls', 'remember', 'note', 'crucially',
  'importantly', 'finally', 'then', 'first', 'firstly', 'second', 'secondly', 'third', 'thirdly', 'lastly', 'regarding', 're', 'and', 'so', 'but', 'ok',
  'okay', 'right', 'plus', 'btw', 'otherwise', 'meanwhile', 'separately', 'additionally', 'whatever', 'above', 'oh', 'with', 'during', 'throughout', 'from']);

/**
 * An order that opens with "never" reads as one with "do not": at the start of a sentence, a line or an item ("Never use police sources"; "Never use:
 * social media videos"), after a label or a dash ("Turkish gold-for-gas trade with Iran: never ignore the currency swaps"), after an opening phrase and
 * its comma ("For the asset review, never rely on news reports") and after "and" or "but" in a sentence that gives an order ("Map the subsidiaries, and
 * never use social media for this"). Any other "never" reads as before ("the directors, never the stock prices"; "never seen this network before";
 * "its tankers go dark and never report port calls"; "Crypto: never").
 */
function neverOrders(text: string): string {
  if (!/\bnever\b/i.test(text)) return text;
  return text.replace(/(^|[.!?;:]+["'\u2019\u201d)]*[ \t]+|[\u2013\u2014][ \t]*|,[ \t]+|\n[ \t]*(?:[-*\u2022>][ \t]*)?|\b(?:and|but)[ \t]+)((?:please[ \t]+|pls[ \t]+)?)(never)([ \t]+(?:ever[ \t]+)?)([A-Za-z]+)\b/gi,
    (whole: string, lead: string, please: string, never: string, gap: string, verb: string, offset: number, all: string) => {
      if (!NEVER_VERBS.has(verb.toLowerCase())) return whole;
      // (After a comma, a dash, "and" or "but", only where the sentence opens with an order or with a word that may come before one.)
      if (/^(?:,|and\b|but\b|[\u2013\u2014])/i.test(lead.trim())) {
        let start = 0;
        for (const mark of ['\n', '. ', '! ', '? ', '; ', ': ']) {
          const at = all.lastIndexOf(mark, offset - 1);
          if (at >= 0) start = Math.max(start, at + mark.length);
        }
        // (An "And" or "But" that opens the sentence is its first word: "And never pull the arrest records".)
        const first = (/[A-Za-z]+/.exec(all.slice(start, offset))?.[0] ?? /[A-Za-z]+/.exec(lead)?.[0] ?? '').toLowerCase();
        if (!(ORDER_OPENERS.has(first) || NEVER_VERBS.has(first) || INSTRUCTIONS.has(first))) return whole;
      }
      return `${lead}${please}${never === 'NEVER' ? 'DO NOT' : never[0] === 'N' ? 'Do not' : 'do not'}${gap}${verb}`;
    });
}

/**
 * Settings pasted as fields of a form or a config file read as what they set: "include_crypto: false" as "No crypto.", "include_crypto: true" as
 * "Crypto.", "exclude_forums: true" as "Exclude forums.", and a field listing what is excluded ("sources_excluded=news,forums"; "exclusions: news,
 * forums") as "Exclude: news, forums.". A field's underscores read as spaces.
 */
function fieldFlags(text: string): string {
  if (!/[a-z]_[a-z]|\b(?:exclusions?|excluded|exclude)[ \t]*[:=]/i.test(text)) return text;
  const name = (key: string) => key.replace(/[_-]+/g, ' ').trim();
  return text
    .replace(/(^|\n)([ \t]*)(?:include|incl|collect|cover|pull|use|monitor|track)[_-]([a-z][a-z_-]{1,40})[ \t]*[:=][ \t]*(false|no|off|0|n)\b[^\n]*/gi,
      (_whole: string, start: string, indent: string, key: string) => `${start}${indent}No ${name(key)}.`)
    .replace(/(^|\n)([ \t]*)(?:include|incl|collect|cover|pull|use|monitor|track)[_-]([a-z][a-z_-]{1,40})[ \t]*[:=][ \t]*(true|yes|on|1|y)\b[^\n]*/gi,
      (_whole: string, start: string, indent: string, key: string) => `${start}${indent}${name(key)}.`)
    .replace(/(^|\n)([ \t]*)(?:exclude|excl|skip|omit)[_-]([a-z][a-z_-]{1,40})[ \t]*[:=][ \t]*(true|yes|on|1|y)\b[^\n]*/gi,
      (_whole: string, start: string, indent: string, key: string) => `${start}${indent}Exclude ${name(key)}.`)
    .replace(/(^|\n)([ \t]*)(?:exclude|excl|skip|omit)[_-]([a-z][a-z_-]{1,40})[ \t]*[:=][ \t]*(false|no|off|0|n)\b[^\n]*/gi,
      (_whole: string, start: string, indent: string, key: string) => `${start}${indent}${name(key)}.`)
    .replace(/(^|\n)([ \t]*)(?:[a-z]+[_-])+(?:excluded|exclusions?)(?:[_-][a-z]+)*[ \t]*[:=][ \t]*\[?([^\n\]]{2,200})\]?[ \t]*(?=\n|$)/gi,
      (_whole: string, start: string, indent: string, list: string) => `${start}${indent}Exclude: ${list.replace(/["']/g, '').replace(/[_]+/g, ' ').replace(/\s*,\s*/g, ', ').trim()}.`);
}

/**
 * Switches of a pasted config under a key or a heading of scope read as what they leave out: "news_monitoring: false" under "modules:" as "Excluded: news
 * monitoring.", and so do "geopolitical": false inside "modules": { ... }, "policy_papers = off" under "[workstreams]" and "crypto=no" under "Scope for the
 * buyer check:". Under a key or a heading of results they are findings and stay as they are ("prior_screening:" over "sanctioned: false"), and so are
 * values that are no switch ("conflict_check = cleared"). A switch turned on reads as before.
 */
const SWITCH_LINE = /^([ \t]*)"?([A-Za-z][A-Za-z0-9_ .-]{1,40}?)"?[ \t]*[:=][ \t]*"?(false|no|n|off|excluded|exclude|out)"?[ \t]*,?[ \t]*(?:#.*)?$/i;
const KEY_LINE = /^[ \t]*"?[A-Za-z][A-Za-z0-9_ .-]{0,40}"?[ \t]*[:=][ \t]*\S/;
const SWITCH_PARENT = /\b(?:modules?|scope|in[ _-]?scope|work[ _-]?streams?|components|deliverables|includes?|workplan)\b/i;
const RESULT_PARENT = /\b(?:prior|screening|screened|results?|findings?|status|hits?|flags?|conflicts?|checked|outcomes?|history|matches|alerts?)\b/i;
function switchFlags(text: string): string {
  if (!/[:=][ \t]*"?(?:false|no|n|off|excluded|exclude|out)\b/i.test(text)) return text;
  const lines = text.split('\n');
  const indent = (line: string) => (/^[ \t]*/.exec(line)?.[0] ?? '').replace(/\t/g, '  ').length;
  return lines.map((line, at) => {
    const switched = SWITCH_LINE.exec(line);
    // (Nor a key that names a finding: "sanctions_hit: false"; "pep_match: no".)
    if (!switched || /(?:^|[_ .-])(?:hits?|match(?:es)?|found|flag(?:s|ged)?|status|results?|cleared|checked|done|complete|completed|verified|pending|ok)(?:$|[_ .-])/i.test(switched[2])) return line;
    // (The line that heads it: the nearest line before with less indent, an INI section, or the line of text that opens a flat block.)
    let head = at - 1;
    while (head >= 0 && lines[head].trim() && !/^[ \t]*\[[^\]\n]{1,40}\][ \t]*$/.test(lines[head]) && indent(lines[head]) >= indent(line) && KEY_LINE.test(lines[head])) head -= 1;
    const heading = head >= 0 ? lines[head] : '';
    if (!heading.trim() || !SWITCH_PARENT.test(heading.replace(/_/g, ' ')) || RESULT_PARENT.test(heading.replace(/_/g, ' '))) return line;
    // (A bare "no" also answers a check, so it switches only under modules, workstreams or a scope: "Background checks:" over "sanctions: no" reports.)
    if (/^(?:no|n)$/i.test(switched[3]) && !/\b(?:modules?|scope|in[ _-]?scope|work[ _-]?streams?)\b/i.test(heading.replace(/_/g, ' '))) return line;
    return `${switched[1]}Excluded: ${switched[2].replace(/[_.-]+/g, ' ').trim()}.`;
  }).join('\n');
}

/** Headings and sentences that open a list of what is left out read as a label before it (see SCHEDULE_HEADING). */
function scheduleLabels(text: string): string {
  if (!/exclu|outside|out of scope|not in scope|not included|not needed|not required/i.test(text)) return text;
  const label = (head: string) => (/^not (?:needed|required)$/i.test(head) ? 'Not needed:' : 'Out of scope:');
  const lines = text.split('\n');
  return lines.map((line, at) => {
    let whole = SCHEDULE_HEADING.exec(line);
    // (Not a short answer with nothing before it but a full stop, or after a question: "Telegram? ⏎ Not required. ⏎ Please start with the
    // shareholder register".)
    let previous = at - 1;
    while (previous >= 0 && !lines[previous].trim()) previous -= 1;
    if (whole && line.trim().replace(/[ \t]*[.:]$/, '').toLowerCase() === whole[2].toLowerCase()
      && (/\.[ \t]*$/.test(line) || /\?[ \t]*$/.test(lines[previous] ?? ''))) whole = null;
    // (A line of items under it without bullets joins it: "Section 5: Out of Scope" ⏎ "Fact-checking of viral posts; bot network analysis".)
    if (whole && at + 1 < lines.length && lines[at + 1].trim() && !/^[ \t]*(?:[-*\u2022]|\(?[A-Za-z0-9]{1,3}[.)])/.test(lines[at + 1])) {
      const joined = `${whole[1]}${label(whole[2])} ${lines[at + 1].trim()}`;
      lines[at + 1] = '';
      return joined;
    }
    if (whole) return `${whole[1]}${label(whole[2])}`;
    const opened = SCHEDULE_COLON.exec(line);
    if (opened) return `${opened[1]}${label(opened[2])}${line.slice(opened[0].length)}`;
    return line;
  }).join('\n').replace(FOLLOWING_EXCLUDED, 'Out of scope:');
}

/**
 * Where the text speaks of port wine ("the seller's vintage port collection"), "port" names the wine throughout ("leave the port out of the
 * inventory review"), and reads as "port wine".
 */
function portWine(text: string): string {
  // (Or as a drink at table: "no port with the cheese at Thursday's client dinner"; "a glass of port".)
  if (!/\b(?:vintage|tawny|ruby) port\b|\bport wines?\b|\b(?:bottles?|glass(?:es)?|decanter) of port\b|\bport (?:with|and) (?:the )?(?:cheese|stilton|dessert|pudding|cigars?)\b|\b(?:cheese|stilton) and port\b/i.test(text)) return text;
  return text.replace(/\bport\b(?![ \t-]+(?:wines?|authority|authorities|city|of|calls?|state|security|operators?|terminals?|police|facilit(?:y|ies)|congestion|workers?)\b)/gi, 'port wine');
}

/**
 * Tracked changes that take something out of the scope read as a label of what is left out: struck-through text with a note that it was
 * removed, on its line or the line after a run of them ("2. ~~Social media and forum review~~ (removed per client)"), or with a comment of the
 * client's after it that removes it ("~~Deepfake screening~~" then "[Comment - Hyun-woo (client): we already engaged a forensic vendor, remove]"),
 * and a deletion marked before its text ("- [deleted] Online sentiment analysis"). Struck-through text with nothing that removes it stays
 * withdrawn (see clauses): "~~7. Dark web sweep~~" then "[Comment: sorry, struck by mistake. Please keep 7.]".
 */
// A struck instruction to leave something out is withdrawn, so what it named is no longer left out ("~~Skip the vessel tracking~~ (struck after
// Monday's call: the client wants it back)").
const WITHDRAWN_EXCLUSION = /^(?:\d+(?:\.\d+)*[.)]?\s+)?(?:please |pls |also |and |then )?(?:skip|drop|exclude|remove|omit|ignore|avoid|cut|scrap|ditch|bin|leave (?:out|off)|forget|no|don'?t|do not|never|without|not)\b/i;
function redlineMarks(text: string): string {
  if (!/~~|\[(?:deleted|removed)\]/i.test(text)) return text;
  // Struck items inside a line, under a legend that says struck items are removed, are removed ("Revised scope for the Napa distributor (struck items
  // removed per client): ⏎ ownership / litigation / ~~rumor tracking~~ / ~~fact-checking of the founder's press claims~~ / licensing").
  if (/\b(?:struck|strike[- ]?through|struck[- ]through|crossed[- ]out|crossed[- ]through)\b[^.\n~]{0,30}\b(?:removed|out|excluded|deleted|dropped|not needed)\b/i.test(text.replace(/~~[^~\n]{1,300}~~/g, ''))) {
    text = text.split('\n').map(line => (STRUCK_LINE.test(line) ? line : line.replace(/~~([^~\n]{1,300})~~/g, (_whole: string, struck: string) =>
      (WITHDRAWN_EXCLUSION.test(struck.trim()) ? ' ' : `\nRemoved: ${struck.trim()}.\n`)))).join('\n');
  }
  const lines = text.split('\n');
  const out = [...lines];
  const removed = (struck: string) => (WITHDRAWN_EXCLUSION.test(struck.trim()) ? '' : `Removed: ${struck.replace(/^\d+(?:\.\d+)*[.)]?\s+/, '').trim()}.`);
  for (let at = 0; at < lines.length; at += 1) {
    const match = STRUCK_LINE.exec(lines[at]);
    if (match) {
      const rest = match[3].trim();
      if (REMOVAL_NOTE.test(rest)) { out[at] = `${match[1]}${removed(match[2])}`; continue; }
      if (rest) continue;
      let end = at;
      while (end + 1 < lines.length && STRUCK_LINE.exec(lines[end + 1])?.[3].trim() === '') end += 1;
      const next = (lines[end + 1] ?? '').trim();
      const comment = /^\[comment\b[^\]:]*\bclient\b[^\]:]*:\s*([^\]]*)\]?$/i.exec(next);
      const removes = REMOVAL_NOTE.test(next) || (comment !== null && /(?:^|[,;.]\s*|\b(?:pls|please)\s+)(?:remove|delete|strike|drop)(?:\s+(?:it|this|that|them))?\s*[.!]?$|\bnot needed\b/i.test(comment[1].trim()));
      if (removes) for (let line = at; line <= end; line += 1) out[line] = `${STRUCK_LINE.exec(lines[line])?.[1] ?? ''}${removed(STRUCK_LINE.exec(lines[line])?.[2] ?? '')}`;
      at = end;
      continue;
    }
    out[at] = out[at].replace(/^([ \t]*(?:[-*\u2022+][ \t]+)?)\[(deleted|removed)\][ \t]+(?=\S)/i, '$1$2: ');
  }
  return out.join('\n');
}

/**
 * A timestamp in brackets that opens a line is no part of what is said, and a speaker named with it labels the line: "[2026-07-11 Client] Out of
 * scope: ..." reads as "Client: Out of scope: ..."; "[09:41] Tunde Bakare (client NGO): ..." as "Tunde Bakare (client NGO): ...".
 */
function bracketTags(text: string): string {
  return text.replace(/(^|\n)([ \t]*)\[(?:(?:mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,? )?(?:\d{1,4}[-/.]\d{1,2}[-/.]\d{1,4}|\d{1,2}:\d{2}(?: ?[ap]m)?)(?:,? \d{1,2}:\d{2}(?: ?[ap]m)?)?( [A-Za-z][A-Za-z .'-]{0,30})?\][ \t]*/gi,
    (_match: string, start: string, indent: string, who: string | undefined) => `${start}${indent}${who ? `${who.trim()}: ` : ''}`);
}

/**
 * Line breaks read as one character whatever system typed them ("\r\n"), and what documents and web pages paste beside the words reads as what is
 * typed: a non-breaking or other wide space as a space, a line or paragraph separator as a line break, a byte-order mark, zero-width space, word
 * joiner or soft hyphen as nothing, curly quotes as straight ones, a pictograph that only decorates the end of a line as nothing, and a text typed
 * all in capitals as typed in lower case. Spaces at the end of a line go, and a run of spaces between words reads as one. A margin every line shares
 * is no indent, and neither is the first line's own margin unless that line opens a list. A dash that opens a line is a bullet, and a dash set
 * between two words without spaces stands apart. A blank line between a label and its list ("Exclusions: ⏎ ⏎ - social media"), or before a line of a
 * list nested under the one above it or that makes an exception to it ("- all outlets ⏎ ⏎   - except the two regional outlets"), is closed up, while
 * one between two lines of the same level still ends a list. A greeting that opens a line stands on a line of its own ("Hi Ana, never use the
 * forums"), and so does a "thanks" typed after the last words of a line ("... ⏎ - photos of officers: no Thanks."), unless it answers ("Social media?
 * No thanks.").
 */
const LIST_LINE = /^[ \t]*(?:(?:[-*+\u2022\u2023\u25aa\u25cf\u25e6\u2013\u2014]|\d{1,2}[.)]|\(?[a-hA-H][).]|\[[ xX\u2713\u2714\u2717\u2718]?\]|[\u2714\u2705\u2713\u2611\u2718\u274C\u2717\u2716\u274E\u2612])[ \t]+\S|\|.*\|[ \t]*$)/u;
const GREETING_NAME = String.raw`(?:team|all|everyone|everybody|folks|guys|both|there|again|[A-Z][a-z\u00C0-\u024F\u2019'-]+(?:[ \t]+(?:and|&)[ \t]+[A-Z][a-z\u00C0-\u024F\u2019'-]+)?)`;
const GREETING = String.raw`(?:(?:[Hh]i|[Hh]ello|[Hh]ey|[Hh]iya|[Dd]ear|[Gg]reetings|[Gg]ood[ \t]+(?:[Mm]orning|[Aa]fternoon|[Ee]vening|[Dd]ay))(?:[ \t]+${GREETING_NAME}){0,2}(?:[,!]+|[ \t]+[-\u2013\u2014])`
  + String.raw`|(?:[Mm]orning|[Aa]fternoon|[Ee]vening)(?:(?:[ \t]+${GREETING_NAME}){1,2}[,!]+|!+))`;
const GREETING_OPENER = new RegExp(String.raw`(^|\n)(${GREETING})[ \t]+(?=\S)`, 'g');
// A sentence that is only a greeting, as the sentences of `clauses` read ("Hi Ana,"; "Morning all").
const GREETING_ONLY = new RegExp(String.raw`^[ \t]*(?:[Hh]i|[Hh]ello|[Hh]ey|[Hh]iya|[Dd]ear|[Gg]reetings|(?:[Gg]ood[ \t]+)?(?:[Mm]orning|[Aa]fternoon|[Ee]vening)|[Gg]ood[ \t]+[Dd]ay)`
  + String.raw`(?:[ \t]+${GREETING_NAME}){0,2}[ \t]*[,!:\u2013\u2014-]*[ \t]*$`);
// A pictograph that only decorates the end of a line, with its modifiers and joiners: not a check, a cross, a thumb, an OK hand or a "100", which answer.
const END_DECORATION = /[ \t]*(?:(?![\u00A9\u00AE\u2122\u2705\u2713\u2714\u2611\u2610\u2612\u274C\u274E\u2717\u2718\u2716\u26D4\u{1F6AB}\u{1F44D}\u{1F44E}\u{1F44C}\u{1F4AF}])\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}])(?:[\u{1F3FB}-\u{1F3FF}\uFE0F\u20E3]|\u200D(?:\p{Extended_Pictographic}|[\u2640\u2642]))*[ \t]*$/u;
function normalizeLines(text: string): string {
  let out = text.replace(/\r\n?|[\u0085\u2028\u2029]/g, '\n').replace(/[\u00A0\u1680\u2000-\u200A\u202F\u205F\u3000]/g, ' ').replace(/[\u00AD\u200B\u2060\uFEFF]/g, '')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'").replace(/[\u201C\u201D\u201E\u201F]/g, '"');
  // (A text typed all in capitals reads as typed without them: its capitals mark no name, see caseless in parseDoctrine.)
  if (!/\p{Ll}/u.test(out) && /\p{Lu}/u.test(out)) out = out.toLowerCase();
  if (/\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}]/u.test(out)) {
    out = out.split('\n').map(line => {
      let kept = line;
      for (let taken = 0; taken < 4 && END_DECORATION.test(kept); taken += 1) {
        const rest = kept.replace(END_DECORATION, '');
        if (!rest.trim()) break;
        kept = rest;
      }
      return kept;
    }).join('\n');
  }
  out = out.replace(/[ \t]+(?=\n|$)/g, '');
  if (/^[ \t]/m.test(out)) {
    const lines = out.split('\n');
    let margin: string | undefined;
    for (const line of lines) {
      if (!line.trim()) continue;
      const own = /^[ \t]*/.exec(line)?.[0] ?? '';
      if (margin === undefined) margin = own;
      else while (!own.startsWith(margin)) margin = margin.slice(0, -1);
      if (!margin) break;
    }
    const shared = margin ?? '';
    if (shared) out = lines.map(line => (line.startsWith(shared) ? line.slice(shared.length) : line)).join('\n');
    const first = /^(?:[ \t]*\n)*([ \t]+)(?=\S)/.exec(out);
    if (first) {
      const start = first[0].length - first[1].length;
      const end = out.indexOf('\n', start);
      if (!LIST_LINE.test(out.slice(start, end < 0 ? undefined : end))) out = out.slice(0, start) + out.slice(first[0].length);
    }
  }
  // (A run of spaces or tabs between words reads as one space, except before a check or a cross, where marks set side by side stand apart: see
  // checklistMarks.)
  out = out.replace(/(?<=\S)[ \t]{2,}(?=[^\s:\u2714\u2705\u2713\u2611\u2718\u274C\u2717\u2716\u274E\u2612\u{1F44D}\u{1F44E}])/gu, ' ');
  if (/[\u2013\u2014]|--/.test(out)) {
    out = out.replace(/(^|\n)([ \t]*)[\u2013\u2014][ \t]+(?=\S)/g, '$1$2- ').replace(/(?<=[^\s\u2014])[ \t]*\u2014[ \t]*(?=[^\s\u2014])/g, ' \u2014 ')
      .replace(/(?<![Xx][Nn])(?<=[A-Za-z\u00C0-\u024F])--(?=[A-Za-z\u00C0-\u024F])/g, ' \u2014 ');
  }
  if (/\n[ \t]*\n/.test(out)) {
    const lines = out.split('\n');
    const kept: string[] = [];
    for (let at = 0; at < lines.length; at += 1) {
      if (!lines[at].trim() && kept.length) {
        let next = at;
        while (next < lines.length && !lines[next].trim()) next += 1;
        const previous = kept[kept.length - 1];
        const indent = (line: string) => (/^[ \t]*/.exec(line)?.[0] ?? '').replace(/\t/g, '    ').length;
        const nested = LIST_LINE.test(previous) && (indent(lines[next] ?? '') > indent(previous)
          || /^[ \t]*\S+[ \t]+(?:except|apart from|other than|but|excluding|save for|besides|unless|only)\b/i.test(lines[next] ?? ''));
        if (next < lines.length && LIST_LINE.test(lines[next]) && (/:[ \t]*$/.test(previous) || nested)) { at = next - 1; continue; }
      }
      kept.push(lines[at]);
    }
    out = kept.join('\n');
  }
  // (A label of results or of a field of logistics set off by a dash reads as one set off by a colon: "Findings - no news coverage of the coup";
  // "Travel - no flights needed".)
  if (/[ \t][-\u2013\u2014][ \t]/.test(out)) {
    out = out.replace(/(^|\n)([ \t]*(?:[-*\u2022][ \t]+)?)((?:[A-Za-z]+[ \t]+){0,2}([A-Za-z]+))[ \t]+[-\u2013\u2014][ \t]+(?=\S)/g,
      (whole: string, start: string, lead: string, label: string, last: string) => (RESULT_LABELS.has(last.toLowerCase()) || LOGISTICS_FIELDS.has(last.toLowerCase())
        ? `${start}${lead}${label}: ` : whole));
  }
  out = out.replace(GREETING_OPENER, '$1$2\n');
  // (At the end of any line: "Ji-ho (external): not needed thanks". A capital after a lower-case "no" starts a sentence of its own: "photos of officers:
  // no Thanks." Several are taken off one at a time, up to three: "not needed thanks Thanks.")
  if (!/(?:thanks|thank you|thx|cheers)[.!]*[ \t]*(?:\n|$)/i.test(out)) return out;
  return out.split('\n').map(line => {
    let rest = line;
    let tail = '';
    for (let taken = 0; taken < 3; taken += 1) {
      const thanked = /^(.*\S)[ \t]+((?:many[ \t]+)?thanks|thank[ \t]+you|thx|cheers)([.!]*)[ \t]*$/i.exec(rest);
      if (!thanked || !/[A-Za-z]/.test(thanked[1]) || (/\b(?:no|nope|nah)$/i.test(thanked[1]) && !(/\b(?:no|nope|nah)$/.test(thanked[1]) && /^[A-Z]/.test(thanked[2])))) break;
      rest = thanked[1];
      tail = `\n${thanked[2]}${thanked[3]}${tail}`;
    }
    return rest + tail;
  }).join('\n');
}

// The lines of a text as its writer typed them, for telling whether it is typed without capitals (see clauses): not a greeting on a line of its own, the
// header lines of a forwarded email or memo, or a sign-off and the signature under it, whose names keep their capitals ("Hi Ana, ⏎ skip bill - he's on
// leave"; "... ⏎ Best regards, ⏎ Ana Lima"; "From: Ana Lima <ana@example.com>").
const FORWARD_MARK = /^[ \t]*-{2,}[ \t]*(?:forwarded message|original message)[ \t]*-{2,}[ \t]*$/i;
function typedLines(text: string): string {
  const lines = text.split('\n');
  const kept: string[] = [];
  for (let at = 0; at < lines.length; at += 1) {
    const line = lines[at];
    const label = /^[ \t]*([A-Za-z]+(?:[ \t]+to)?)[ \t]*:/.exec(line)?.[1]?.toLowerCase().replace(/[ \t]+/g, ' ');
    if (GREETING_ONLY.test(line) || FORWARD_MARK.test(line) || (label !== undefined && HEADER_LABELS.has(label))) continue;
    if (SIGN_OFF.test(line)) {
      // (The signature's short lines, up to a blank line.)
      while (at + 1 < lines.length && lines[at + 1].trim() && lines[at + 1].trim().split(/\s+/).length <= 8) at += 1;
      continue;
    }
    kept.push(line);
  }
  return kept.join('\n');
}

function clauses(text: string): Clause[] {
  const found: Clause[] = [];
  text = normalizeLines(text);
  // Whether the text is typed without capitals: no word but the first of a sentence or a line is written with a capital and a lower-case letter after
  // it ("for velora pharma only, skip the director profiles"; a text typed all in capitals reads as lower case, see normalizeLines), apart from the
  // lines around what was typed (see typedLines).
  const caseless = typedLines(text).split(/[.!?;:\n]+/).every(sentence => (sentence.match(/[\p{L}][\p{L}\p{M}'-]*/gu) ?? []).slice(1).every(word => !/^\p{Lu}\p{Ll}/u.test(word)));
  // A numbered line ("1. Telegram", "2) news sites") is a bulleted one.
  // (Struck-through Markdown is withdrawn: "~~Include live feeds~~".)
  // (The wording a correction gives stands on a line of its own: "It should read 'military end-user checks: not required'" reads as "military end-user
  // checks: not required".)
  text = text.replace(/\b(?:it|this|that|(?:point|line|item|clause) \d+(?:\.\d+)?) (?:should|must|will) (?:now )?(?:read|say|have read|have said)[ \t]*[:,]?[ \t]*(['"\u201C\u2018])/gi, '\n$1')
    // (A contrast cut short goes on with its subject: "their political connections are not, and should be left out of the review altogether".)
    .replace(/\b(?:are|is) not,?[ \t]+and[ \t]+(?=(?:should|must|can|could|need to|needs to|have to|has to) be\b)/gi, '');
  const parts = protectPeriods(chatMarks(labelAnswers(checklistMarks(dashLabels(outlineMarks(markdownMarks(bracketTags(redlineMarks(portWine(scheduleLabels(switchFlags(fieldFlags(neverOrders(voiceBreaks(signatures(titleQuotes(confirmations(spokenCorrections(pasted(text))))))))))))))))))).replace(/<[A-Za-z][^<>\n]{0,80}>/g, ' ').replace(/\b(matters?|counts?)\b([^.;:\n]{0,80}?),[ \t]+([^,.;:\n]{3,60}?)[ \t]+(doesn[\u2019']?t|don[\u2019']?t|does not|do not)[ \t]*(?=[.;!\n]|,[ \t]+(?:so|and|but|hence|therefore)\b|$)/gi, '$1$2, $3 $4 matter').replace(/\bthere own\b/gi, 'their own').replace(/\b(?:dosen|deosn|doens|doesen)[\u2019']?t\b/gi, "doesn't").replace(/~~[^~\n]{1,300}~~/g, ' ').replace(/(^|\n)([ \t]*)\d{1,2}[.)][ \t]+/g, '$1$2- ').replace(/(^|\n)([ \t]*)\(?(?:[a-h]|ii|iii|iv|vi|vii)\)[ \t]+/gi, '$1$2- ')).split(/([.;!?\n]+)/);
  // Whether a blank line came since the last sentence with words, and whether a double quote is open (a new line closes it).
  let blankLine = false;
  let greeted = false;
  let line = 0;
  let replyQuote = false;
  const quoteState: QuoteState = { open: false, words: 0, framed: false, recent: [] };
  const citeState = { open: false };
  parts.filter((_part, index) => index % 2 === 0).forEach((sentence, sentenceIndex) => {
    const before = parts[sentenceIndex * 2 - 1] ?? '';
    line += (before.match(/\n/g) ?? []).length;
    if (sentenceIndex === 0 || before.includes('\n')) replyQuote = /^[ \t]*>/.test(sentence);
    if (/\n[ \t]*\n/.test(before) || (!sentence.trim() && before.includes('\n') && (parts[sentenceIndex * 2 + 1] ?? '').includes('\n'))) blankLine = true;
    if (before.includes('\n')) { quoteState.open = false; citeState.open = false; }
    if (!sentence.trim()) return;
    // (A speaker named in an earlier paragraph frames no quote in this one, and a line that only greets names no speaker: "Hi, ⏎ Client email,
    // verbatim: \"...\"".)
    if (blankLine || (greeted && before.includes('\n'))) quoteState.recent = [];
    greeted = GREETING_ONLY.test(sentence);
    const blank = blankLine;
    blankLine = false;
    const question = (parts[sentenceIndex * 2 + 1] ?? '').includes('?');
    const afterSemicolon = before.includes(';') && !before.includes('\n');
    const bullet = /^[ \t]*[-\u2013\u2014\u2022*\u25aa\u25cf\u25e6\u2023]+[ \t]/.test(sentence);
    const first = found.length;
    sentence.split(':').forEach((segment, segmentIndex) => {
      const fresh = (afterColon: boolean): Clause => ({ tokens: [], words: [], opens: [], asides: [], capitals: [], quotes: [], possessives: [], hyphens: [], cites: [], bars: [], afterColon, sentence: sentenceIndex,
        segment: segmentIndex, question, bullet, blank: false, colonEnd: false, afterSemicolon, line, replyQuote, caseless });
      let current = fresh(segmentIndex > 0);
      // A dash with a space on each side separates like a comma; matched without its spaces, so a long run of spaces costs
      // no more than its length. The separators are kept, at the odd indices.
      // ("no telegram | trace the wire payments": a bar separates like a comma.)
      const pieces = segment.split(/(,|\||(?<=\s)[-\u2013\u2014]+(?=\s)|[()[\]])/);
      for (let at = 0; at < pieces.length; at += 2) {
        const aside = at > 0 && pieces[at - 1] !== ',' && pieces[at - 1] !== '|';
        const cased = casedWords(pieces[at]);
        const quoted = quotedFlags(pieces[at], quoteState);
        const possessed = possessiveFlags(pieces[at]);
        const hyphened = hyphenFlags(pieces[at]);
        const cited = citedFlags(pieces[at], citeState);
        words(pieces[at]).forEach((word, wordIndex) => {
          const token = stem(word);
          if (BREAKS.has(token)) {
            if (current.tokens.length) found.push({ ...current, brokenBy: token });
            current = fresh(false);
            return;
          }
          current.opens.push(current.tokens.length === 0 || (at > 0 && wordIndex === 0));
          current.asides.push(aside && wordIndex === 0);
          current.capitals.push(/^[A-Z]/.test(cased[wordIndex] ?? ''));
          current.quotes.push(quoted[wordIndex] ?? false);
          current.possessives!.push(possessed[wordIndex] ?? false);
          current.hyphens!.push(hyphened[wordIndex] ?? false);
          current.cites!.push(cited[wordIndex] ?? false);
          current.bars!.push(at > 0 && wordIndex === 0 && pieces[at - 1] === '|');
          current.tokens.push(token);
          current.words.push(word);
        });
      }
      if (current.tokens.length) found.push(current);
    });
    if (found.length > first && /:[ \t]*$/.test(sentence)) found[found.length - 1].colonEnd = true;
    if (found.length > first) found[first].blank = blank;
  });
  return found;
}

// Words after a pictograph that go on with its sentence, and words before one that a negation opens ("No flights ✈️ have left";
// "No 🙅 social media"). Compared in lower case.
const CHAT_CONTINUERS = new Set(['is', 'are', 'was', 'were', 'have', 'has', 'had', 'will', 'would', 'can', 'could', 'should', 'must', 'may', 'might', 'do', 'does',
  'did', 'been', 'be', 'being', 'not', 'and', 'or', 'nor', 'but', 'of', 'to', 'in', 'on', 'at', 'for', 'with', 'from', 'by', 'than', 'that', 'which', 'who']);
const CHAT_NEGATIONS = new Set(['no', 'not', 'skip', 'without', 'never', 'dont', "don't", 'avoid', 'exclude', 'ignore', 'minus', 'sans', 'nix', 'drop', 'forget', 'pls',
  'please']);
// Crosses and check marks, which mark items of a checklist or results of a check.
const CROSS_MARKS = /[\u274C\u274E\u2717\u2718\u2716\u26D4\u{1F6AB}]\uFE0F?/gu;
const CHECK_MARKS = /[\u2705\u2713\u2714\u2611\u2610\u2612]\uFE0F?/gu;
// Any other pictograph, with its modifiers and joiners, and flags.
const PICTOGRAPHS = /(?:(?![\u00A9\u00AE\u2122])\p{Extended_Pictographic}|[\u{1F1E6}-\u{1F1FF}])(?:[\u{1F3FB}-\u{1F3FF}\uFE0F\u20E3]|\u200D(?:\p{Extended_Pictographic}|[\u2640\u2642]))*/gu;

/**
 * Emoji in a chat-style intake: a cross or a check mark reads as nothing, a keycap digit that opens a line as its number ("1️⃣
 * coast guard reports"), and a pictograph between a word and a comma as the end of a sentence, as chat uses it ("drop the political
 * stuff 🙅‍♂️, and any latest local news 📰" asks for the news). Any other pictograph reads as nothing ("No flights ✈️ have left Kabul").
 */
function chatMarks(text: string): string {
  if (!/[\u2190-\u2BFF\u{1F000}-\u{1FAFF}]/u.test(text)) return text;
  return text
    .replace(/(^|\n)([ \t]*)([0-9])\uFE0F?\u20E3/g, '$1$2$3. ')
    // A cross may mark something left out or a negative result ("Sanctions list: ❌" may report no hit), so it reads as nothing.
    .replace(CROSS_MARKS, ' ')
    .replace(CHECK_MARKS, ' ')
    .replace(PICTOGRAPHS, (mark: string, offset: number, whole: string) => {
      const before = /([A-Za-z0-9')"\u2019]+)[ \t]*$/.exec(whole.slice(Math.max(0, offset - 24), offset))?.[1]?.toLowerCase() ?? '';
      const after = /^[ \t]*([,;]|[A-Za-z']+)/.exec(whole.slice(offset + mark.length))?.[1]?.toLowerCase() ?? '';
      // Between a word and a comma, or between two words unless the next goes on with the sentence ("No flights ✈️ have left Kabul")
      // or the word before is a negation ("No 🙅 social media"), it ends the sentence ("forget the news 🗞 vessel tracker first pls").
      return before && after && (after === ',' || after === ';' || (/^[a-z]/.test(after) && !CHAT_CONTINUERS.has(after) && !CHAT_NEGATIONS.has(before))) ? '. ' : ' ';
    });
}

/** One insertion, deletion, substitution or adjacent transposition apart. */
function oneEditApart(left: string, right: string): boolean {
  if (left === right || Math.abs(left.length - right.length) > 1) return false;
  if (left.length === right.length) {
    const diff = [...left].map((char, index) => char === right[index] ? -1 : index).filter(index => index >= 0);
    return diff.length === 1 || (diff.length === 2 && diff[1] === diff[0] + 1 && left[diff[0]] === right[diff[1]] && left[diff[1]] === right[diff[0]]);
  }
  const [short, long] = left.length < right.length ? [left, right] : [right, left];
  for (let index = 0; index < long.length; index += 1) if (long.slice(0, index) + long.slice(index + 1) === short) return true;
  return false;
}

// ── Phrase index ─────────────────────────────────────────────────

/**
 * A phrase GRIDLOCK reads. A negation excludes; a `narrowing` negation only sets the words after it aside, excluding no
 * category ("rather than", "not"). An `opening` one acts only where a phrase opens: at the start of a clause, after a comma
 * or after "and". An affirmation starts like a negation ("don't forget", "no doubt", "no strike list") and negates nothing;
 * a `request` one asks for what follows ("never overlook the filings"); an `absence` one affirms only after a check or a
 * question ("confirm there are no ..."). `led` marks a phrase led by a verb or an auxiliary, which describes someone else
 * after "who", "that" or "they"; `verbs` marks one followed by a verb ("do not"); `modal` marks one with "should" or "must",
 * which asks only of the team or its product.
 */
type Entry = {
  words: string[]; kind: 'term' | 'alias' | 'cue' | 'negation' | 'affirmation'; capability?: string; category?: string; term?: string; weight: number; phrase: string;
  narrowing?: boolean; opening?: boolean; absence?: boolean; request?: boolean; led?: boolean; verbs?: boolean; modal?: boolean; contract?: boolean;
};

// First words of the phrases a verb follows ("do not pull", "never contact", "no need to map").
const VERB_LEADS = new Set(['do', 'don', 'dont', 'never']);
// First words of the negations with "should" or "must" (see MODAL_SUBJECTS).
const MODAL_LEADS = new Set(['should', 'shouldn', 'shouldnt', 'must', 'mustn', 'mustnt', 'shall', 'shan', 'shant']);
// First words of the negations led by a verb, which can describe someone else instead of asking (see DESCRIPTIVE).
const LEADS = new Set(['do', 'don', 'dont', 'skip', 'ignore', 'avoid', 'exclude', 'omit', 'disregard', 'leave', 'stay', 'steer', 'refrain', 'hold', 'forget',
  'drop', 'remove', 'ditch', 'forgo', 'forego', 'nix', 'stop', 'should',
  'shouldn', 'shouldnt', 'must', 'mustn', 'mustnt']);
const ENTRIES: Entry[] = [];
for (const capability of SPEC.capabilities) {
  for (const item of capability.terms) ENTRIES.push({ words: tokens(item.term), kind: 'term', capability: capability.id, term: item.term, weight: item.weight, phrase: item.term });
  for (const item of capability.aliases) ENTRIES.push({ words: tokens(item.alias), kind: 'alias', capability: capability.id, term: item.term, weight: item.weight ?? SPEC.thresholds.alias, phrase: item.alias });
  for (const [category, cues] of Object.entries(capability.cues)) {
    for (const cue of cues) ENTRIES.push({ words: tokens(cue), kind: 'cue', capability: capability.id, category, weight: 0, phrase: cue });
  }
}
// The cues of monitoring the news, which "media monitoring" and "the monitoring" stand for where an exclusion covers them (see parseDoctrine).
const MONITORING_CUES = ENTRIES.filter(entry => entry.kind === 'cue' && entry.phrase === 'monitor' && entry.category === 'REALTIME_MONITORING');
// ("I'd rather you didn't use social media": a verb follows "didn't".)
const negationEntry = (phrase: string, extra: Partial<Entry> = {}): Entry => {
  const words = tokens(phrase);
  return { words, kind: 'negation', weight: 0, phrase, led: LEADS.has(words[0]), verbs: VERB_LEADS.has(words[0]) || MODAL_LEADS.has(words[0]) || words[words.length - 1] === 'to'
    || /\bdid(?:n'?t| not)$/.test(phrase) || /^let(?:'?s| us) not$/.test(phrase)
    // ("under no circumstances look into the shareholder chain or any bank accounts".)
    || /^(?:under no circumstances|on no account)(?: should (?:you|we))?$/.test(phrase), modal: MODAL_LEADS.has(words[0]), ...extra };
};
for (const negation of SPEC.negations) ENTRIES.push(negationEntry(negation));
for (const narrowing of SPEC.narrowings.phrases) ENTRIES.push(negationEntry(narrowing, { narrowing: true }));
for (const negation of SPEC.openingNegations.phrases) ENTRIES.push(negationEntry(negation, { opening: true }));
// "Will not" of an engagement letter's party or its work ("The Consultant will not provide country risk ratings"; "the Services won't include any
// monitoring"), which states what the engagement leaves out; only after one of CONTRACT_SUBJECTS, and only before a verb of collecting or
// providing (see admissible), unlike "the minister will not provide details".
for (const negation of ['will not', "won't", 'wont']) ENTRIES.push(negationEntry(negation, { modal: true, verbs: true, contract: true }));
for (const narrowing of SPEC.narrowings.openingPhrases) ENTRIES.push(negationEntry(narrowing, { narrowing: true, opening: true }));
for (const requests of [SPEC.affirmations.requests, SPEC.affirmations.gerundRequests]) {
  for (const lead of requests.leads) {
    for (const verb of requests.verbs) ENTRIES.push({ words: tokens(`${lead} ${verb}`), kind: 'affirmation', weight: 0, phrase: `${lead} ${verb}`, request: true });
  }
}
for (const affirmation of SPEC.affirmations.phrases) ENTRIES.push({ words: tokens(affirmation), kind: 'affirmation', weight: 0, phrase: affirmation });
for (const affirmation of SPEC.affirmations.absence.phrases) ENTRIES.push({ words: tokens(affirmation), kind: 'affirmation', weight: 0, phrase: affirmation, absence: true });
const BY_FIRST = new Map<string, Entry[]>();
for (const entry of ENTRIES) {
  if (!entry.words.length) continue;
  BY_FIRST.set(entry.words[0], [...(BY_FIRST.get(entry.words[0]) ?? []), entry]);
}
for (const options of BY_FIRST.values()) options.sort((left, right) => right.words.length - left.words.length);
// Whether a cell names what a cue names ("Forums"; "The news though"; "Social media accounts"), as the first cell of a list's line does and the name of a
// column does not ("topic"; "Workstream") (see checklistMarks).
function namesCue(cell: string): boolean {
  const words = tokens(cell);
  return words.some((word, at) => (BY_FIRST.get(word) ?? []).some(entry => entry.kind === 'cue' && entry.words.every((part, offset) => words[at + offset] === part)));
}
// Every word GRIDLOCK reads is left as written, and is a correction's target, the words of the exclusions stated after their
// object included ("not requried"). Affirmation words are never a correction's target, so a real word such as "untuned" is
// not read as "unturned".
// Short opening negations ("minus", "forgo", "drop") are no target either, so a name such as "Mingus" is not read as "minus".
const SHORT_OPENINGS = new Set(SPEC.openingNegations.phrases.flatMap(phrase => tokens(phrase)).filter(word => word.length <= 5));
const VOCABULARY = [...new Set([...ENTRIES.filter(entry => entry.kind !== 'affirmation').flatMap(entry => entry.words),
  ...SPEC.postNegations.phrases.flatMap(phrase => tokens(phrase))])]
  .filter(word => !SHORT_OPENINGS.has(word) || ENTRIES.some(entry => entry.kind !== 'negation' && entry.kind !== 'affirmation' && entry.words.includes(word)));
const VOCABULARY_SET = new Set([...ENTRIES.flatMap(entry => entry.words), ...VOCABULARY]);
// The vocabulary words a one-edit correction may reach, by first letter.
const EDIT_TARGETS = new Map<string, string[]>();
for (const word of VOCABULARY.filter(item => item.length >= 5)) EDIT_TARGETS.set(word[0], [...(EDIT_TARGETS.get(word[0]) ?? []), word]);
// Verbs of handling are targets too, so a typo does not turn "no need to translte the polcie reports" into an exclusion.
for (const word of ['translate', 'summarise', 'summarize', 'transcribe', 'reformat', 'proofread', 'paraphrase', 'circulate', 'distribute']) {
  if (!EDIT_TARGETS.get(word[0])?.includes(word)) EDIT_TARGETS.set(word[0], [...(EDIT_TARGETS.get(word[0]) ?? []), word]);
}
const UNLESS_FOLLOWED_BY = new Set(SPEC.narrowings.unlessFollowedBy.map(stem));
const OPENING_UNLESS_FOLLOWED_BY = new Set(SPEC.openingNegations.unlessFollowedBy.map(stem));
const AFFIRMED_UNLESS_FOLLOWED_BY = new Set(SPEC.affirmations.unlessFollowedBy.map(stem));
const CHECKS = new Set(SPEC.affirmations.absence.afterChecks.map(stem));
const POST_NEGATIONS = SPEC.postNegations.phrases.map(phrase => tokens(phrase));
// Verbs that start a new instruction after a comma or "and", ending a negation's reach ("skip the blogs, map the directors").
const INSTRUCTIONS = new Set(['pull', 'get', 'map', 'track', 'monitor', 'find', 'check', 'search', 'collect', 'focus', 'use', 'include', 'add', 'keep',
  'look', 'scan', 'identify', 'assess', 'build', 'compile', 'review', 'gather', 'watch', 'flag', 'trace', 'follow', 'analyze', 'analyse', 'cover', 'provide',
  'give', 'summarize', 'summarise', 'verify', 'confirm', 'prioritize', 'prioritise', 'research', 'investigate', 'examine', 'evaluate', 'determine', 'locate',
  'pinpoint', 'develop', 'produce', 'prepare', 'extract', 'exploit', 'translate', 'transcribe', 'capture', 'measure', 'estimate', 'rank', 'compare', 'show',
  'tell', 'draft', 'write', 'list', 'profile', 'report', 'document', 'record', 'link', 'connect', 'run', 'do', 'start', 'begin', 'concentrate', 'stick',
  'plot', 'count', 'tally', 'chart', 'sketch', 'outline', 'quantify', 'describe', 'explain', 'detail', 'enumerate', 'catalog', 'catalogue', 'highlight',
  'surface', 'uncover', 'corroborate', 'establish', 'forecast', 'predict', 'model', 'visualize', 'visualise', 'graph', 'tabulate', 'rate', 'score', 'log',
  'note', 'finish', 'complete', 'tighten', 'redo', 'buy', 'purchase', 'order', 'stay', 'go', 'dive', 'jump', 'proceed', 'send', 'move', 'continue']);
// Verbs of the work that INSTRUCTIONS does not hold, which open a request of their own before their object ("skip the news and reconstruct the
// shareholder chain"; "drop the forums; obtain the court filings"), so that a negation's reach ends before them (see newInstruction). Compared as written.
const MORE_INSTRUCTIONS = new Set([
  'access', 'acquire', 'annotate', 'appraise', 'archive', 'ascertain', 'assemble', 'attribute', 'audit', 'authenticate', 'benchmark', 'browse', 'calculate', 'canvass',
  'categorise', 'categorize', 'chase', 'cite', 'clarify', 'classify', 'cluster', 'collate', 'consolidate', 'consult', 'contextualise', 'contextualize', 'contrast',
  'crawl', 'crosscheck', 'date', 'debunk', 'decode', 'decrypt', 'deduplicate', 'define', 'delineate', 'derive', 'detect', 'diagram', 'differentiate', 'dig', 'digitise',
  'digitize', 'disambiguate', 'discover', 'dissect', 'distinguish', 'download', 'enrich', 'excerpt', 'explore', 'factcheck', 'fetch', 'filter', 'gauge', 'geolocate',
  'geotag', 'grab', 'group', 'harvest', 'hunt', 'illustrate', 'index', 'inspect', 'interpret', 'inventory', 'itemise', 'itemize', 'listen', 'match', 'mine', 'obtain',
  'organise', 'organize', 'overlay', 'pair', 'parse', 'photograph', 'poll', 'populate', 'preserve', 'probe', 'procure', 'prove', 'query', 'quote', 'read', 'rebuild',
  'recheck', 'reconcile', 'reconstruct', 'recover', 'redraw', 'reference', 'refine', 'reformat', 'rerun', 'resolve', 'retrieve', 'revisit', 'sample', 'scour', 'scrape',
  'screen', 'scrutinise', 'scrutinize', 'segment', 'select', 'separate', 'sift', 'skim', 'sort', 'source', 'spot', 'standardise', 'standardize', 'study', 'subpoena',
  'substantiate', 'survey', 'synthesise', 'synthesize', 'tag', 'test', 'timestamp', 'triage', 'triangulate', 'unmask', 'unpack', 'update', 'upload', 'validate', 'vet',
  'weigh', 'doublecheck', 'reverify', 'reexamine', 'reassess', 'interrogate', 'dredge', 'comb', 'trawl', 'unearth', 'expose'].filter(word => !INSTRUCTIONS.has(word)));
// Words that start the object of a verb of MORE_INSTRUCTIONS. Compared as stemmed.
const VERB_OBJECTS = new Set(['the', 'a', 'an', 'any', 'all', 'their', 'its', 'his', 'her', 'our', 'my', 'your', 'this', 'that', 'these', 'those', 'some', 'every', 'each',
  'both', 'them', 'him', 'it', 'us', 'me', 'what', 'which', 'who', 'whose', 'whether', 'how', 'where', 'when']);
// What is wanted instead, after an exclusion and a comma ("..., what we need is the election angle"). Matched on the words joined.
const WANTED_WHAT = /^what (?:we|i|you|they|the client|our client|he|she) (?:really |actually |do |still |now |mainly |mostly )?(?:need|needs|want|wants|require|requires|care|cares|are|is|re|s|d)\b/;
// Participles that say what the work turns to after an exclusion and a comma (see focusParticiple). Compared as written.
const FOCUS_PARTICIPLES = new Set(['focusing', 'focussing', 'concentrating', 'relying', 'using', 'keeping', 'prioritising', 'prioritizing', 'sticking', 'working', 'leaning',
  'building', 'drawing', 'basing', 'centring', 'centering', 'zeroing', 'homing', 'looking', 'going', 'sourcing', 'starting', 'beginning', 'limiting', 'restricting',
  'confining', 'narrowing', 'favouring', 'favoring', 'emphasising', 'emphasizing', 'targeting', 'covering', 'pulling', 'mapping', 'tracing', 'checking', 'verifying',
  'reviewing', 'putting', 'spending', 'devoting', 'shifting', 'moving', 'turning', 'switching', 'opting', 'choosing', 'preferring', 'substituting', 'replacing']);
// Words that may stand between a connective and the next item of a list, before its determiner (see verbShaped). Compared as written.
const LIST_LINKS = new Set(['and', 'or', 'nor', 'but', 'then', 'than', 'plus', 'minus', 'also', 'even', 'especially', 'particularly', 'notably', 'mainly', 'mostly', 'primarily',
  'chiefly', 'maybe', 'perhaps', 'probably', 'possibly', 'certainly', 'definitely', 'including', 'excluding', 'except', 'both', 'either', 'neither', 'all', 'half', 'only', 'just',
  'simply', 'not', 'like', 'such', 'via', 'from', 'for', 'with', 'into', 'onto', 'about', 'over', 'under', 'through', 'across', 'between', 'among', 'amongst', 'against',
  'without', 'within', 'beyond', 'besides', 'apart', 'alongside', 'regarding', 'versus', 'any', 'anything', 'everything', 'something', 'nothing', 'whatever', 'other', 'another',
  'same', 'whole', 'entire', 'rest', 'remainder', 'more', 'less', 'most', 'least', 'few', 'several', 'many', 'much', 'each', 'every', 'per', 'upon', 'off', 'out', 'down',
  'around', 'near', 'behind', 'before', 'after', 'since', 'until', 'till', 'during', 'despite', 'towards', 'toward', 'unlike', 'beside', 'inside', 'outside', 'yet', 'still',
  'too', 'very', 'really', 'quite', 'rather', 'fairly', 'almost', 'nearly', 'again', 'now', 'today', 'tomorrow', 'yesterday', 'tonight', 'meanwhile', 'otherwise', 'instead',
  'anyway', 'though', 'although', 'however', 'which', 'what', 'who', 'whom', 'whose', 'where', 'when', 'why', 'how', 'whether', 'unless', 'because', 'while', 'whereas',
  'thus', 'hence', 'therefore', 'please', 'pls', 'kindly', 'thanks', 'thank', 'sorry', 'okay', 'yes', 'yeah', 'nope', 'etc', 'you', 'they', 'she', 'one', 'ones', 'there',
  'here', 'this', 'that', 'its', 'his', 'her', 'our', 'their', 'your', 'the', 'certain', 'various', 'relevant', 'related', 'similar', 'older', 'newer', 'recent', 'current',
  'previous', 'earlier', 'later', 'early', 'late', 'first', 'second', 'third', 'last', 'next', 'final', 'new', 'old', 'whatsoever', 'altogether', 'together', 'via', 'atop',
  // ("- incl. the EU steel-safeguard legislation".)
  'incl', 'inc', 'excl', 'esp', 'viz', 'aka', 'approx', 'etc', 'namely', 'specifically', 'chiefly', 'ditto']);
// What follows a verb of a verb's shape (see verbShaped). Compared as stemmed.
const VERB_LIST_OBJECTS = new Set(['the', 'a', 'an', 'their', 'its', 'his', 'her', 'our', 'my', 'your', 'these', 'those']);
// Instruction words that are as often nouns in a list ("search results", "watch lists", "profile pages"). They start a new
// instruction only before a word that starts an object ("search the registry", "watch for unrest").
const AMBIGUOUS_INSTRUCTIONS = new Set(['search', 'watch', 'list', 'profile', 'report', 'document', 'record', 'link', 'review', 'flag', 'check', 'run',
  'start', 'cover', 'show', 'research', 'count', 'chart', 'plot', 'log', 'note', 'sketch', 'outline', 'detail', 'model', 'graph', 'score', 'rate', 'surface',
  'catalog', 'catalogue', 'tally', 'forecast', 'highlight', 'estimate', 'record', 'measure']);
// Some of them are nouns only before one of these words ("check-in data", "search results", "watch lists", "review sites"),
// so before any other word they start a new instruction ("no social media, check arrest records"). Compared as stemmed.
const NOUN_PARTNERS: Record<string, Set<string>> = {
  check: new Set(['in', 'ins', 'mark', 'point', 'box', 'list', 'sum']),
  search: new Set(['result', 'engine', 'term', 'history', 'query', 'bar', 'warrant', 'function', 'box', 'string', 'tool', 'page', 'data', 'volume', 'trend',
    'operator', 'ads', 'ranking', 'index']),
  watch: new Set(['list', 'group', 'center', 'centre', 'floor', 'officer', 'item', 'party', 'dog', 'commander']),
  review: new Set(['site', 'article', 'board', 'process', 'period', 'panel', 'committee', 'aggregator', 'score', 'rating', 'paper']),
  list: new Set(['price', 'member', 'item', 'entry', 'view', 'size', 'data']),
};
// Verbs of collecting or contacting. A single one after "don't" may head a list of such verbs that share one object ("don't
// scrape, monitor or archive their channel"); any other verb there is a request of its own ("don't panic and watch the feed").
const COLLECTION_VERBS = new Set([...INSTRUCTIONS, 'scrape', 'crawl', 'archive', 'download', 'save', 'store', 'screenshot', 'contact', 'message', 'call',
  'email', 'interview', 'approach', 'engage', 'publish', 'post', 'share', 'cite', 'quote', 'name', 'expose', 'buy', 'sell', 'subscribe', 'retweet', 'reply',
  'comment', 'join', 'visit', 'open', 'click']);
// Words that start a verb's object, so an instruction verb before them is a new instruction ("skip blogs, map the directors").
const OBJECT_MARKERS = new Set(['the', 'a', 'an', 'their', 'its', 'his', 'her', 'our', 'my', 'your', 'this', 'that', 'these', 'those', 'any', 'all', 'every',
  'each', 'some', 'both', 'who', 'what', 'which', 'whose', 'where', 'when', 'how', 'whether', 'if', 'them', 'him', 'us', 'me', 'on', 'into', 'out', 'up', 'for',
  'over', 'through', 'about', 'only', 'by', 'anything', 'everything', 'anyone', 'everyone']);
// Words that may stand between a comma or "and" and the instruction they open ("..., just map the directors", "..., can you
// watch"). Some of them open an instruction even without a comma ("no long intro just give me the coup risk"; "... so keep the bank
// research lean").
const FILLERS = new Set(['just', 'only', 'please', 'pls', 'kindly', 'also', 'instead', 'rather', 'simply', 'now', 'so', 'can', 'could', 'would', 'will', 'you', 'u',
  'uh', 'um', 'er', 'erm', 'ah']);
const RUN_ON_FILLERS = new Set(['just', 'only', 'please', 'pls', 'instead', 'simply', 'so']);
// A check and its status before a list of what it found (see noListReports: "registry check done ✅ no shell companies"). Compared as written.
// What a line of a list of findings says (see findingRun), and what a line that asks says. Compared as written.
const RUN_FINDINGS = new Set(['reported', 'found', 'recorded', 'logged', 'spotted', 'confirmed', 'detected', 'observed', 'identified', 'hit', 'hits', 'match', 'matches',
  'flagged', 'returned', 'unchanged', 'clean', 'cleared', 'negative', 'nil', 'none']);
const RUN_REQUESTS = new Set(['please', 'pls', 'thanks', 'skip', 'drop', 'exclude', 'excluding', 'omit', 'need', 'needed', 'want', 'wanted', 'required', 'scope', 'don',
  'dont', 'leave', 'remove', 'ignore', 'avoid']);
const CHECK_NOUNS = new Set(['check', 'checks', 'checking', 'search', 'searches', 'screen', 'screening', 'screenings', 'review', 'sweep', 'scan', 'lookup', 'pull', 'trawl',
  'audit', 'vetting', 'query', 'queries']);
const DONE_STATUS = new Set(['done', 'complete', 'completed', 'finished', 'clear', 'cleared', 'clean', 'negative', 'empty']);
// Spoken list markers that open the next point of a run-on (see spokenMark). Compared as written.
const SPOKEN_MARKS = new Set(['second', 'secondly', 'third', 'thirdly', 'fourth', 'fourthly', 'fifth', 'fifthly', 'sixth', 'lastly', 'finally', 'next']);
// Adverbs of stance between the team and its negation, or between a negation and its verb of needing ("we genuinely don't need";
// "we don't really need"), which leave the negation the team's. Hedges are no part of them ("probably", "maybe"). Compared as written.
const STANCE_ADVERBS = new Set(['really', 'genuinely', 'honestly', 'truly', 'actually', 'definitely', 'certainly', 'absolutely', 'frankly', 'seriously', 'even']);
// A new clause after a comma or "and": a subject first, or a verb with a subject before it ("the client wants ...").
const SUBJECTS = new Set(['i', 'we', 'you', 'they', 'he', 'she', 'it', 'there']);
const CLAUSE_VERBS = new Set(['is', 'are', 'was', 'were', 'be', 'been', 'being', 'has', 'have', 'had', 'will', 'would', 'can', 'could', 'should', 'must', 'may',
  'might', 'shall', 'does', 'did', 'want', 'wants', 'wanted', 'prefer', 'prefers', 'care', 'cares', 'matter', 'matters', 'asked', 'requested', 'said', 'says',
  'think', 'thinks', 'know', 'knows', 'expect', 'expects', 'intend', 'intends', 'wish', 'wishes', 'requires']);
// After a comma, these say what is wanted instead ("no social media for this one, just the shareholder register").
const RESTRICTIONS = new Set(['just', 'only']);
// Words after which a subject pronoun starts a clause of its own rather than a relative clause, in a run-on (see runOnSubject): a time, a filler, a
// particle, a word of thanks or a pronoun object ("skip the forums for now we need the court filings"; "drop it we have it already"). Compared as written.
const RUN_ON_HOSTLESS = new Set(['now', 'today', 'tonight', 'though', 'anyway', 'anyways', 'instead', 'too', 'either', 'again', 'please', 'pls', 'plz', 'thanks', 'thx',
  'cheers', 'first', 'then', 'here', 'yet', 'already', 'ok', 'okay', 'right', 'yeah', 'yes', 'so', 'well', 'also', 'up', 'out', 'off', 'um', 'uh', 'er', 'erm', 'ah', 'oh',
  'actually', 'honestly', 'basically', 'sorry', 'it', 'them']);
// The verb or auxiliary a subject that starts such a clause has right after it. Compared as written.
const RUN_ON_VERBS = new Set(['re', 'are', 'm', 'am', 've', 'have', 'll', 'will', 'd', 'would', 'was', 'were', 'had', 'can', 'could', 'should', 'need', 'needs', 'want',
  'wants', 'don', 'didn', 'do', 'did', 'just', 'already', 'really', 'got', 'think', 'know', 'see', 'only', 'still', 'also', 'must', 'require', 'requires', 'never', 'always',
  'usually', 'often', 'rarely', 'sometimes', 'won', 'aren', 'isn', 'wasn', 'weren', 'haven', 'hasn', 'couldn', 'shouldn', 'wouldn', 'keep', 'tend']);
// Words before "to" that take it themselves, so the verb after it is no purpose of the request ("everything relating to search engine rankings"; "the
// efforts to trace the funds"; "any reference to research on the trials"). Compared as written.
const TO_TAKERS = new Set(['need', 'needs', 'want', 'wants', 'have', 'has', 'try', 'trying', 'bother', 'going', 'able', 'ought', 'used', 'like', 'how', 'where', 'what',
  'whether', 'when', 'relating', 'related', 'relation', 'relevant', 'reference', 'references', 'referring', 'refers', 'due', 'according', 'prior', 'next', 'close',
  'similar', 'linked', 'tied', 'connected', 'devoted', 'dedicated', 'regard', 'respect', 'exposure', 'access', 'attention', 'response', 'responses', 'reply', 'replies',
  'contribution', 'contributions', 'subject', 'owing', 'thanks', 'compared', 'addition', 'contrary', 'prone', 'opposed', 'link', 'links', 'ties', 'connection',
  'connections', 'approach', 'attempt', 'attempts', 'effort', 'efforts', 'commitment', 'pledge', 'plan', 'plans', 'bid', 'bids', 'move', 'moves', 'push', 'order',
  'orders', 'decision', 'decisions', 'right', 'rights', 'ability', 'permission', 'licence', 'license', 'authority', 'power', 'powers', 'refusal', 'failure',
  'reluctance', 'willingness', 'intention', 'intentions', 'way', 'ways', 'chance', 'opportunity', 'request', 'requests', 'call', 'calls', 'invitation', 'deadline']);
// Particles a verb of the work takes before its object ("comb through", "zero in on", "stick to"), and verbs outside the instruction lists that take one
// (see particleVerb). Compared as written.
const VERB_PARTICLES = new Set(['through', 'into', 'in', 'on', 'over', 'up', 'out', 'down', 'at', 'after', 'around', 'back', 'for', 'to']);
const WORK_PARTICLE_VERBS = new Set(['zero', 'home', 'hone', 'drill', 'wade', 'delve', 'sift', 'trawl', 'comb', 'dig', 'branch', 'circle', 'zoom', 'pivot', 'turn',
  'switch', 'shift', 'lean', 'crack']);
// The auxiliaries a question opens with after its question word ("what do we know"; "who is behind the port concession"). Compared as written.
const QUESTION_AUXILIARIES = new Set(['do', 'does', 'did', 'is', 'are', 'was', 'were', 'can', 'could', 'should', 'would', 'will', 'has', 'have', 'had', 's', 're']);
// Words that end what a negation covers: a condition or a reason starts ("don't escalate unless the live feed shows troops").
const SCOPE_ENDS = new Set(['unless', 'because', 'until', 'since', 'although', 'though', 'if', 'when', 'whenever', 'once']);
// A verb with a subject before it also ends what a negation covers: the subject's predicate starts ("any source other than
// state media is fine for the border incident"; "no social media is allowed for the cartel sweep"). After a relative pronoun
// it is part of what is covered ("skip anything that is paywalled"). Compared as written.
const MODALS = new Set(['will', 'would', 'can', 'could', 'may', 'might', 'must', 'should', 'shall']);
const PREDICATES = new Set(['is', 'are', 'was', 'were', ...MODALS]);
const RELATIVE_HEADS = new Set(['that', 'which', 'who', 'whom', 'whose', 'what', 'whatever', 'whichever', 'whoever']);
// "For" after a negation's object names what the request is for, not more of what is left out ("don't pull stock prices for
// the shell company"; "skip social media for this sweep"). After a collection verb, a verb in "-ing" or one of these words it
// belongs to the word before it ("don't look for bank accounts"; "skip searching for wallets"; "no requirement for market
// data"), unless a deliverable follows ("no news monitoring for the election report"). Compared as written.
const FOR_HEADS = new Set(['go', 'ask', 'hunt', 'hunts', 'dig', 'screen', 'test', 'comb', 'trawl', 'fish', 'probe', 'reach', 'opt', 'settle', 'pay', 'account',
  'care', 'wait', 'apply', 'need', 'needs', 'requirement', 'requirements', 'demand', 'demands', 'appetite', 'use', 'call', 'calls', 'room', 'time', 'budget',
  'tolerance', 'request', 'requests', 'search', 'searches', 'appeal', 'appeals', 'bid', 'bids', 'warrant', 'warrants', 'preference', 'reason']);
// Words that close what a negation covers: "no news coverage (is) needed for the cartel's front companies" excludes the news,
// not the companies the request is about.
const NEGATION_ENDS = new Set(['needed', 'required', 'necessary', 'wanted']);
// Each later item of a list after a negation is covered for up to this many words ("ignore press coverage, social media,
// forums, Telegram channels and the dark web"), beyond the negation's reach.
const LIST_ITEM_REACH = 3;
// A negation led by a verb describes someone else, rather than asking, right after one of these words ("tankers that
// disregard sanctions", "people who don't vote", "they avoid the press") or within three words after a relative pronoun
// ("filings which omit the owner"), unless "you", "we" or "I" comes right before it ("make sure that you skip the blogs") or
// a request frames it ("make sure they avoid social media", "tell the team to skip the blogs").
const DESCRIPTIVE = new Set(['that', 'which', 'who', 'whom', 'whose', 'they', 'he', 'she', 'people', 'everyone', 'nobody', 'someone', 'anyone']);
const RELATIVES = new Set(['that', 'which', 'who', 'whom', 'whose']);
const ADDRESSEES = new Set(['you', 'we', 'i']);
const FRAMES = new Set(['sure', 'ensure', 'ask', 'tell', 'have', 'let', 'make', 'want', 'need', 'remind', 'instruct', 'require']);
// A negation in a form the stemmer changed ("ignores", "excludes") describes someone else, except after one of these words
// ("the scope excludes social media", "this tasking excludes Telegram").
const SCOPE_WORDS = new Set(['scope', 'tasking', 'mission', 'request', 'collection', 'brief', 'task', 'assignment', 'requirement', 'this', 'plan']);
// Verbs that report what someone else says. A negation after one in the same clause is part of the report ("narratives
// claiming the results should not be certified"; "the ministry says citizens must not travel"), not a request, unless the
// person asking reports it ("as I said, skip the news"; "the client said no social media") or it is addressed to the
// team ("the boss insists we avoid Telegram"). Compared as written.
const REPORTING = new Set(['claiming', 'saying', 'arguing', 'alleging', 'asserting', 'suggesting', 'insisting', 'urging', 'telling', 'stating', 'demanding',
  'calling', 'denying', 'implying', 'pretending', 'says', 'said', 'claimed', 'argues', 'argued', 'alleges', 'asserts', 'asserted', 'insists', 'insisted',
  'stated', 'denies', 'denied', 'suggests', 'urges', 'urged', 'warns', 'warned', 'tells', 'told', 'say', 'claim', 'argue', 'allege', 'assert', 'insist', 'deny',
  'suggest', 'warn', 'maintain', 'contend']);
// Words that report what someone else says or thinks anywhere in a clause, which makes an exclusion stated after its object
// part of the report ("military options are off the table, the minister said"). Compared as written.
const SAYING = new Set([...REPORTING, 'say', 'says', 'said', 'call', 'calls', 'think', 'thinks', 'believe', 'believes', 'argue', 'argues', 'consider',
  'considers', 'deem', 'deems', 'according', 'insist', 'insists', 'warn', 'warns', 'tell', 'tells', 'suggest', 'maintain', 'maintains', 'contend', 'contends',
  'allege', 'assert', 'claim', 'claimed', 'reportedly']);
// The verbs of a tag after a comma that says who said it ("..., the minister said"; "..., says the White House"; "..., according
// to the mayor"). Compared as written.
const TAGS = new Set(['said', 'says', 'say', 'according', 'insists', 'insisted', 'claims', 'claimed', 'warns', 'warned', 'told', 'tells', 'argues', 'argued',
  'added', 'noted', 'stated', 'reportedly']);
// Reporting verbs that are as often nouns ("insurance claims", "police reports"). Right before the negation, or with "that"
// between, they report too ("management claims no market exposure"). Compared as written.
const REPORTING_NOUNS = new Set(['claims', 'states', 'reports', 'maintains', 'contends', 'confirms', 'concedes', 'admits']);
// The people a request comes from or goes to, and the documents that carry it: their reported words are requests ("the
// client brief says do not include crypto"). Compared as stemmed; a plural is someone else ("analysts say ..."), unless "our" or
// "my" comes before it ("our analysts say ..."). The others count only right after "our", "my", "the" or "team" ("our lawyer
// says no social media"; "the commander said no social media"; "team lead says ..."), not after a name ("the RSF commander said";
// "the oligarch's attorney says").
const TASKERS = new Set(['i', 'we', 'you', 'client', 'customer', 'boss', 'manager', 'team', 'principal', 'requester', 'editor', 'desk', 'supervisor', 'analyst',
  'brief', 'tasking', 'rfi', 'ticket', 'instruction', 'sop', 'scope', 'legal', 'compliance', 'counsel', 'sarge', 'guv', 'gaffer', 'pi']);
const POSSESSED_TASKERS = new Set(['partner', 'lead', 'chief', 'sponsor', 'director', 'colleague', 'head', 'commander', 'lawyer', 'attorney', 'gc', 'ceo', 'cfo', 'coo', 'md',
  'gm', 'cco', 'ciso', 'cso', 'board', 'treasurer', 'controller', 'chairman', 'chairwoman', 'chair', 'committee']);
// A verb in the past tense, or one of these, right before "no" describes ("the fund made no payments", "the company has no
// subsidiaries", "it filed no accounts"); a request puts the verb first ("make no assumptions"). Compared as written.
const DESCRIBING = new Set(['has', 'have', 'had', 'holds', 'shows', 'contains', 'includes', 'lists', 'gives', 'offers', 'provides', 'made', 'found', 'got', 'took',
  'gave', 'saw', 'held', 'kept', 'paid', 'sent', 'did', 'showed', 'shown', 'left', 'brought', 'bought', 'sold', 'won', 'ran', 'met', 'heard', 'lost', 'knew',
  'spent', 'built', 'fought', 'struck', 'wrote', 'drew', 'grew']);
// Articles and possessives before "no" that make it part of a name ("the No Kings hashtag", "a no vote").
const ARTICLES = new Set(['the', 'a', 'an', 'its', 'their', 'his', 'her', 'our', 'my', 'your']);
// Words after "no" that make it a finding rather than a request ("no arrests yet", "no casualties reported", "no sanctions hits").
// Compared as stemmed.
// What is only ever found, never collected, so that "no" before it alone reports a finding ("- No arrests"). Compared as written.
const OUTCOMES = new Set(['arrests', 'convictions', 'indictments', 'prosecutions', 'seizures', 'raids', 'casualties', 'fatalities', 'deaths', 'injuries', 'sightings',
  'detentions', 'fines', 'penalties']);
const FINDINGS = new Set(['yet', 'reported', 'found', 'recorded', 'logged', 'spotted', 'sighted', 'noted', 'confirmed', 'detected', 'observed', 'identified', 'hit', 'match', 'flag', 'flagged', 'returned', 'link', 'gap',
  'detention', 'conviction', 'charge', 'concern', 'trace', 'sign', 'evidence', 'case', 'red', 'adverse', 'anomaly', 'discrepancy',
  // ("no bills or regulation mention them".)
  'mention', 'mentions', 'mentioned', 'cite', 'cites', 'reference', 'references',
  // ("No negative news, no adverse claims in local outlets"; "no change in directors".)
  'negative', 'change']);
// Past tenses that report a request instead ("the client requested no social media").
const REQUESTED = new Set(['requested', 'asked', 'wanted', 'needed', 'preferred', 'specified', 'instructed', 'demanded', 'stipulated', 'mandated', 'directed',
  'ordered', 'approved', 'allowed', 'permitted', 'authorized', 'authorised', 'agreed', 'decided', 'opted', 'insisted', 'advised', 'recommended', 'suggested',
  'urged', 'warned', 'said', 'stated', 'added', 'noted']);
// Verbs of contacting someone: after a negation they make a rule of conduct, not an exclusion. Compared as written.
// Verbs of publishing or commenting, and of speculating or naming in the report, make one too ("avoid posting online about the
// subject"; "refrain from speculating about police involvement"; "steer clear of naming sources").
const CONDUCT = new Set(['contact', 'contacting', 'approach', 'approaching', 'interview', 'interviewing', 'engage', 'engaging', 'message', 'messaging', 'call', 'ring', 'ringing',
  'offer', 'offering', 'pay', 'paying', 'bribe', 'bribing',
  'calling', 'email', 'emailing', 'phone', 'phoning', 'text', 'texting', 'notify', 'notifying', 'tip', 'tipping', 'meet', 'meeting', 'speak',
  'speaking', 'talk', 'talking', 'confront', 'confronting', 'reach', 'reaching', 'question', 'questioning', 'ping', 'dm', 'post', 'posting', 'publish',
  'publishing', 'share', 'sharing', 'tweet', 'tweeting', 'comment', 'commenting', 'reply', 'replying', 'speculate', 'speculating', 'guess', 'guessing',
  'editorialize', 'editorializing', 'editorialise', 'editorialising', 'name', 'naming', 'like', 'liking',
  // Visiting, photographing or alerting someone, telling or warning them, and what a field team wears, opens or clicks ("do not visit
  // the company's website directly"; "avoid photographing military sites"; "don't alert the bank"; "don't tell the bank why we need the
  // records"; "avoid wearing anything with the company logo"; "don't open any attachments from the company's domain").
  'visit', 'visiting', 'photograph', 'photographing', 'film', 'filming', 'alert', 'alerting', 'alarm', 'alarming', 'spook', 'spooking', 'tell',
  'telling', 'inform', 'informing', 'warn', 'warning', 'disclose', 'disclosing', 'reveal', 'revealing', 'wear', 'wearing', 'friend', 'friending',
  'befriend', 'befriending', 'open', 'opening', 'click', 'clicking', 'discuss', 'discussing',
  // Making up an identity or slipping into a group ("dont create fake accounts or join any private Telegram groups under a persona"; "no
  // pretexting with the police"), and pasting or linking material in the product ("don't paste the full shareholder register, link it").
  'create', 'creating', 'join', 'joining', 'impersonate', 'impersonating', 'pose', 'posing', 'pretext', 'pretexting', 'infiltrate', 'infiltrating', 'paste',
  'pasting', 'embed', 'embedding', 'reproduce', 'reproducing', 'footnote', 'footnoting', 'screenshot', 'screenshotting', 'connect', 'connecting',
  // Making up what the report cites ("Do not hallucinate sources"; "don't invent quotes"; "never fabricate a citation").
  'hallucinate', 'hallucinating', 'fabricate', 'fabricating', 'invent', 'inventing', 'falsify', 'falsifying', 'embellish', 'embellishing', 'misquote', 'misquoting',
  'misattribute', 'misattributing',
  // Hiding what is found, which a negation keeps in view ("Don't redact the share price in the report"; "please do not anonymise the police reports").
  'redact', 'redacting', 'anonymise', 'anonymize', 'anonymising', 'anonymizing', 'blur', 'blurring', 'mask', 'masking', 'pseudonymise', 'pseudonymize', 'censor',
  'censoring', 'obscure', 'obscuring',
  // Attending an event ("no need for anyone from the office to attend the trade fair").
  'attend', 'attending']);
// A question's words that state an exclusion it asks to confirm (see confirming). Matched on the words joined, with a space on each side.
// ("crypto is out?"; "Is the crypto angle out?"; "Are the forums still excluded?")
const CONFIRMING = /(?: (?:is|are|s|stays|stay|remains|remain|still|now)|^ (?:is|are)(?: [a-z]+){1,4}) (?:still |now |definitely |also )?(?:out|excluded|dropped|removed|gone|cut|scrapped|descoped|skipped|binned|parked|off the table|off limits|not needed|not required|not wanted|no longer needed) /;
// Verbs and adjectives of saying or knowing before a "that" that opens what is said (see the exclusions stated after their object). Compared as written.
const COMPLEMENT_HEADS = new Set(['note', 'notes', 'noted', 'remember', 'recall', 'confirm', 'confirms', 'confirmed', 'confirming', 'agree', 'agrees', 'agreed', 'decide',
  'decides', 'decided', 'say', 'says', 'said', 'aware', 'advised', 'informed', 'understand', 'understood', 'know', 'mind', 'told', 'explain', 'explained', 'clarify',
  'clarified', 'stress', 'stressed', 'reiterate', 'reiterated', 'insist', 'insists', 'insisted', 'specify', 'specified', 'state', 'states', 'stated', 'mention',
  'mentioned', 'flag', 'flagged', 'emphasise', 'emphasised', 'emphasize', 'emphasized', 'accept', 'accepted', 'acknowledge', 'acknowledged', 'mean', 'means', 'meant',
  'realise', 'realize', 'sure', 'ensure', 'ensures']);
// Adverbs that may open an order of its own after a semicolon ("...; always cite sources"). Compared as written.
const ORDER_ADVERBS = new Set(['always', 'also', 'then', 'still', 'instead', 'rather', 'just', 'please', 'pls', 'do', 'definitely', 'ideally', 'preferably', 'mainly', 'mostly',
  'primarily', 'and', 'but', 'so', 'now', 'separately', 'additionally', 'otherwise']);
// Verbs a reason after "as" may state in "-s" (see reasonOpens). Compared as written.
const REASON_VERBS = new Set(['run', 'handle', 'own', 'keep', 'provide', 'subscribe', 'cover', 'do', 'have', 'pay', 'manage', 'maintain', 'produce', 'conduct', 'get', 'buy',
  'commission', 'hold', 'know', 'want', 'need', 'say', 'think', 'publish', 'release', 'host', 'operate', 'monitor', 'track', 'watch', 'receive', 'already', 'take', 'make',
  'see', 'read', 'already', 'cost', 'seem', 'appear', 'look', 'work', 'go', 'come', 'belong', 'apply', 'lack', 'refuse', 'require', 'prefer', 'object', 'insist']);
// Verbs of reasoning from what is found (see conductAt). Compared as written.
const REASONING = new Set(['assume', 'assuming', 'presume', 'presuming', 'infer', 'inferring', 'extrapolate', 'extrapolating', 'generalise', 'generalize', 'generalising',
  'generalizing', 'overgeneralise', 'overgeneralize', 'prejudge', 'prejudging', 'misread', 'misreading', 'misinterpret', 'misinterpreting', 'misrepresent', 'misrepresenting',
  'mislabel', 'mislabelling', 'mislabeling', 'misstate', 'misstating', 'conclude', 'concluding']);
// Verbs of dwelling too long on what is found (see conductAt). Compared as written.
const DWELLING = new Set(['dwell', 'dwelling', 'fixate', 'fixating', 'obsess', 'obsessing', 'linger', 'lingering', 'overthink', 'overthinking', 'harp', 'harping', 'belabour',
  'belabor', 'belabouring', 'belaboring', 'labour', 'labor']);
// Verbs of naming what is found in the report, before "as" (see conductAt). Compared as written.
const WORDING = new Set(['describe', 'describing', 'refer', 'referring', 'label', 'labelling', 'labeling', 'characterise', 'characterize', 'characterising', 'characterizing',
  'portray', 'portraying', 'depict', 'depicting', 'term', 'terming', 'brand', 'branding', 'frame', 'framing', 'present', 'presenting', 'report', 'reporting', 'cite', 'citing']);
// Verbs of putting what is found together with something else (see conductAt). Compared as written.
const COMBINING = new Set(['merge', 'merging', 'combine', 'combining', 'mix', 'mixing', 'lump', 'lumping', 'blend', 'blending', 'conflate', 'conflating', 'confuse',
  'confusing', 'equate', 'equating', 'mingle', 'mingling', 'muddle', 'muddling', 'pool', 'pooling', 'bundle', 'bundling', 'mash', 'mashing', 'jumble', 'jumbling']);
// Verbs of crediting what is found to someone, before "to" (see conductAt). Compared as written.
const CREDITING = new Set(['attribute', 'attributing', 'ascribe', 'ascribing', 'credit', 'crediting', 'link', 'linking', 'tie', 'tying']);
// Verbs of making too much of what is found (see conductAt). Compared as written.
const OVERDOING = new Set(['overweight', 'overweighting', 'overstate', 'overstating', 'overemphasise', 'overemphasize', 'overemphasising', 'overemphasizing', 'overplay',
  'overplaying', 'overrate', 'overrating', 'exaggerate', 'exaggerating', 'overinterpret', 'overinterpreting', 'overread', 'overreading', 'overcount', 'overcounting',
  'sensationalise', 'sensationalize', 'sensationalising', 'sensationalizing', 'hype', 'hyping', 'overrely', 'overrelying', 'overreliance', 'overestimate', 'overestimating']);
// Those someone may be reported to (see conductAt). Compared as written.
const AUTHORITIES = new Set(['police', 'authorities', 'authority', 'regulator', 'regulators', 'cops', 'fbi', 'interpol', 'europol', 'prosecutor', 'prosecutors',
  'prosecution', 'law', 'embassy', 'consulate', 'coastguard', 'coast', 'customs', 'immigration', 'ombudsman', 'tax', 'irs', 'hmrc', 'platform', 'platforms',
  'moderators', 'admins', 'registrar', 'press', 'media', 'journalists', 'reporters']);
// Ways of drawing what the report shows (see presentedOtherwise). Compared as written.
const CHART_WORDS = new Set(['chart', 'charts', 'graph', 'graphs', 'visual', 'visuals', 'infographic', 'infographics', 'diagram', 'diagrams', 'plot', 'plots',
  'visualisation', 'visualisations', 'visualization', 'visualizations', 'histogram', 'histograms', 'graphic', 'graphics']);
// Nouns of contacting someone, before "to" or "with" (see conductAt). Compared as written.
const CONTACT_NOUNS = new Set(['message', 'messages', 'email', 'emails', 'call', 'calls', 'dm', 'dms', 'approach', 'approaches', 'outreach', 'invitation', 'invitations',
  'invite', 'invites', 'overture', 'overtures', 'text', 'texts', 'letter', 'letters']);
// Participles of handling people or what is found, after a verb of wanting and its object (see wantedHandled). Compared as written.
const HANDLED = new Set(['named', 'identified', 'published', 'publicised', 'publicized', 'shared', 'posted', 'contacted', 'approached', 'interviewed', 'messaged', 'called',
  'emailed', 'phoned', 'texted', 'notified', 'tipped', 'confronted', 'questioned', 'visited', 'photographed', 'filmed', 'alerted', 'told', 'informed', 'warned', 'disclosed',
  'revealed', 'exposed', 'credited', 'attributed', 'doxxed', 'tagged', 'befriended', 'friended', 'impersonated', 'quoted']);
// Heads of a company or a person that "without" may describe after "a" or "an" (see admissible). Compared as written.
const ENTITY_HEADS = new Set(['company', 'firm', 'outfit', 'operator', 'business', 'entity', 'shell', 'vessel', 'ship', 'tanker', 'carrier', 'trader', 'supplier', 'vendor',
  'contractor', 'subcontractor', 'subsidiary', 'startup', 'fund', 'trust', 'charity', 'ngo', 'group', 'haulier', 'hauler', 'broker', 'dealer', 'exporter', 'importer',
  'manufacturer', 'distributor', 'partnership', 'cooperative', 'person', 'man', 'woman', 'individual', 'businessman', 'businesswoman', 'family', 'agency', 'consultancy',
  'exchange', 'lender', 'brand', 'retailer', 'wholesaler', 'farm', 'mill', 'plant', 'mine', 'factory', 'refinery', 'shop', 'store', 'clinic', 'school', 'church']);
// Places "with no" or "without" may describe after "a" or "an" ("a region with no police presence"). Compared as written.
const DESCRIBED_PLACES = new Set(['region', 'town', 'city', 'village', 'country', 'area', 'province', 'district', 'island', 'state', 'county', 'neighbourhood', 'neighborhood',
  'market', 'sector', 'industry', 'jurisdiction', 'territory', 'community', 'settlement', 'zone', 'place', 'site', 'location']);
// Verbs of Spanish, Portuguese and Italian that follow their "no" ("No tenemos acceso al registro"; "não temos os balanços"), which GRIDLOCK does
// not read. Compared as written, accents folded.
const FOREIGN_AFTER_NO = new Set(['tenemos', 'tengo', 'tiene', 'tienen', 'tiene', 'hay', 'es', 'son', 'esta', 'estan', 'estamos', 'sabemos', 'sabe', 'podemos', 'puedo',
  'puede', 'pueden', 'queremos', 'quiero', 'quiere', 'necesitamos', 'necesito', 'necesita', 'hace', 'hacemos', 'temos', 'tem', 'tenho', 'precisamos', 'preciso',
  'abbiamo', 'sappiamo', 'possiamo', 'vogliamo', 'serve', 'fue', 'era', 'habia', 'tenia', 'existe', 'existen', 'encontramos', 'vamos', 'voy', 'va', 'conocemos']);
// Vessels and aircraft someone may board (see conductAt). Compared as written.
const CRAFT = new Set(['vessel', 'vessels', 'ship', 'ships', 'tanker', 'tankers', 'boat', 'boats', 'aircraft', 'plane', 'planes', 'jet', 'jets', 'flight', 'flights', 'ferry',
  'ferries', 'yacht', 'yachts', 'barge', 'barges', 'trawler', 'trawlers', 'dhow', 'dhows', 'freighter', 'freighters', 'carrier', 'helicopter', 'train', 'bus']);
// Nouns of the same rules, after any negation, "no" included ("no speculation about police involvement"; "make no assumptions
// about the bank's owners"; "avoid conclusions about ..."). Compared as written.
const NO_CONDUCT = new Set(['pretexting', 'impersonation', 'infiltration', 'speculation', 'assumptions', 'assumption', 'conclusions', 'guesses', 'guesswork', 'editorializing', 'editorialising', 'opinions',
  'judgments', 'judgements', 'confusing', 'conflating', 'mixing', 'overstating', 'exaggerating', 'overstate', 'exaggerate', 'confuse', 'conflate', 'travelling',
  'traveling', 'fabricated', 'invented', 'hallucinated', 'fabrication', 'fabrications', 'hallucination', 'hallucinations',
  // ("No redaction of the bank records" keeps them in view.)
  'redaction', 'redactions', 'redacting', 'anonymisation', 'anonymization', 'masking', 'blurring', 'pseudonymisation', 'pseudonymization', 'censorship',
  // ("no copying or forwarding of the director questionnaires"; "no reformatting of the police report excerpts": how the material is handled.)
  'copying', 'forwarding', 'printing', 'photocopying', 'redistribution', 'redistributing', 'dissemination', 'storing', 'uploading', 'reformatting', 'rewriting', 'editing',
  'paraphrasing', 'retyping', 'reposting', 'resharing']);
// Participles of taking something out after a verb of wanting and its object ("they want the political exposure section gone"). Compared as written.
const WANTED_GONE = new Set(['removed', 'dropped', 'gone', 'out', 'deleted', 'cut', 'taken', 'left', 'kept', 'stripped', 'scrapped', 'struck', 'excluded', 'binned',
  'killed', 'axed', 'omitted', 'descoped']);
// What is closed to the public, which getting into is a rule of conduct (see conductAt). Compared as written.
const GATED = new Set(['closed', 'private', 'gated', 'locked', 'restricted', 'password', 'invite', 'members', 'encrypted']);
// Verbs of handling a file, and the files they handle (see conductAt). Compared as written and as stemmed.
const FILE_VERBS = new Set(['download', 'downloading', 'save', 'saving', 'print', 'printing', 'forward', 'forwarding', 'run', 'running', 'execute', 'executing',
  'install', 'installing', 'unzip', 'unzipping', 'enable', 'enabling']);
const FILE_NOUNS = new Set(['attachment', 'link', 'file', 'macro', 'executable', 'zip', 'installer', 'pdf', 'exe', 'plugin', 'extension']);
// Verbs of copying, passing on or keeping what is collected, which a negation makes a rule of handling whatever their object ("please don't copy,
// forward or print the shareholder registry extracts outside the deal team"; "Do not download, store or redistribute the paywalled news archive
// beyond what the licence allows"). Compared as written.
const DISTRIBUTING = new Set(['copy', 'copying', 'photocopy', 'photocopying', 'forward', 'forwarding', 'print', 'printing', 'redistribute', 'redistributing', 'circulate',
  'circulating', 'distribute', 'distributing', 'disseminate', 'disseminating', 'store', 'storing', 'retain', 'retaining', 'upload', 'uploading', 'repost', 'reposting']);
// Tools the team may run or use, which a negation makes a rule of method, not a kind of material ("don't run a scraper on their site"; "please don't
// use the Telegram bot to pull the public channel posts; do it by hand"). Compared as stemmed.
const TOOL_NOUNS = new Set(['scraper', 'crawler', 'bot', 'script', 'tool', 'spider', 'macro', 'automation', 'plugin', 'extension', 'software', 'program', 'programme', 'app',
  'api', 'ai', 'chatgpt']);
// Places something may be dropped off at (see delivered). Compared as written.
const DROP_PLACES = new Set(['place', 'house', 'home', 'office', 'desk', 'flat', 'apartment', 'hotel', 'reception', 'door', 'room', 'front', 'mailbox', 'letterbox', 'lobby',
  'car', 'site']);
// Forms material may be delivered in (see qualified). Compared as written.
const FORMATS = new Set(['spreadsheet', 'spreadsheets', 'attachment', 'attachments', 'csv', 'excel', 'xlsx', 'pdf', 'pdfs', 'slide', 'slides', 'deck', 'powerpoint', 'email',
  'emails', 'digest', 'newsletter', 'dump', 'export', 'table', 'tables', 'chart', 'charts', 'graph', 'graphs', 'appendix', 'annex', 'dashboard', 'feedfile', 'json', 'word', 'docx']);
// Holidays and closures that a slice of time may run over (see conditionAhead). Compared as written.
const TIME_OFF = new Set(['christmas', 'easter', 'holiday', 'holidays', 'shutdown', 'weekend', 'weekends', 'break', 'ramadan', 'eid', 'summer', 'closure', 'festive', 'diwali',
  'hanukkah', 'recess', 'vacation', 'leave']);
// Verbs of laying out or rewording the report's material (see conductAt). Compared as written.
const LAYOUT_VERBS = new Set(['breaking', 'break', 'splitting', 'split', 'wrapping', 'wrap', 'truncating', 'truncate', 'cropping', 'crop', 'resizing', 'resize', 'rotating',
  'rotate', 'shrinking', 'shrink', 'reformatting', 'reformat', 'rewriting', 'rewrite', 'paraphrasing', 'paraphrase', 'retyping', 'retype', 'polishing', 'polish']);
// What a tool makes of the material (see conductAt). Compared as stemmed.
const TOOL_PRODUCTS = new Set(['summary', 'translation', 'draft', 'output', 'transcript', 'transcription', 'version', 'rewrite', 'paraphrase', 'generated', 'written',
  'produced', 'made', 'assisted']);
// What may follow a tool that heads its phrase (see conductAt). Compared as written.
const TOOL_TAILS = new Set(['to', 'on', 'for', 'in', 'with', 'and', 'or', 'from', 'at', 'against', 'over', 'across', 'unless', 'without', 'until', 'here', 'there', 'anymore',
  'again', 'this', 'that', 'please', 'pls', 'any', 'anywhere']);
// What a gerund of conduct takes after "no" (see conductAt). Compared as written.
const GERUND_OBJECTS = new Set(['in', 'on', 'to', 'into', 'onto', 'with', 'about', 'at', 'from', 'of', 'the', 'their', 'his', 'her', 'its', 'our', 'any', 'anyone', 'anybody',
  'anything', 'them', 'him', 'people', 'online', 'publicly']);
// Adjectives between a rule of conduct's verb and its noun ("any public comment"). Compared as written.
const CONDUCT_ADJECTIVES = new Set(['public', 'private', 'official', 'further', 'more', 'direct', 'unnecessary', 'unsolicited', 'personal', 'social', 'online']);
// Nouns that make such a verb part of a noun, which names something collected ("skip contact details"; "no phone numbers"; "the
// post history"; "switch off the Open Web module"). Compared as written.
const COMPOUND_PARTNERS = new Set(['details', 'detail', 'info', 'information', 'list', 'lists', 'number', 'numbers', 'data', 'records', 'record', 'logs', 'log', 'web',
  'history', 'histories', 'addresses', 'address', 'points', 'point', 'sheet', 'card', 'cards', 'page', 'pages', 'form', 'forms', 'tracing', 'minutes', 'notes',
  'threads', 'thread', 'metadata', 'transcripts', 'transcript', 'recordings', 'recording', 'volume', 'volumes', 'counts', 'patterns', 'networks', 'buyback',
  'buybacks', 'register', 'registers', 'capital', 'issue', 'issues', 'structure', 'transfers', 'transfer', 'dealing', 'dealings', 'trading', 'sale', 'sales', 'price',
  'prices', 'class', 'classes', 'ownership', 'holdings', 'count', 'option', 'options', 'offering', 'offerings', 'section', 'sections', 'office', 'mortem',
  'enrichment', 'enrichments', 'database', 'databases', 'directory', 'directories', 'scraping', 'lookup', 'lookups', 'search', 'searches', 'discovery', 'mapping',
  'harvesting', 'collection', 'graph', 'graphs', 'tree', 'trees', 'tracing', 'footage', 'hours', 'times', 'schedule', 'schedules', 'policy', 'policies', 'reviews',
  'crew', 'crews', 'statement', 'statements', 'balance', 'balances']);
// Words that may stand between a negation and a second one, which cancels it: what follows is asked for ("there's no way we
// can leave out the transfers"; "no need to skip the filings"). Compared as stemmed.
const DOUBLE_NEGATION_GLUE = new Set(['way', 'chance', 'reason', 'need', 'we', 'you', 'i', 'they', 'can', 'could', 'will', 'would', 'should', 'must', 'shall',
  'to', 'ever', 'possibly', 'just', 'really', 'even', 'there', 'is']);
// A negation with "should" or "must" is a request when the team or its product is the subject ("the report shouldn't cite
// forums"; "we must not contact the subjects"), and describes others otherwise ("banks must not process crypto payments").
// The parties and the work of an engagement letter, before its "will not" (see the contract entries). Compared as written.
const CONTRACT_SUBJECTS = new Set(['consultant', 'consultants', 'contractor', 'contractors', 'engagement', 'services', 'deliverables', 'assignment', 'retainer', 'scope', 'work',
  'provider']);
// "Plan", "mission" and "deal" are left out: they are as often someone else's ("the ceasefire plan must not include foreign
// bases").
const MODAL_SUBJECTS = new Set(['you', 'we', 'i', 'team', 'analyst', 'agent', 'collector', 'report', 'deliverable', 'product', 'assessment', 'brief', 'summary',
  'output', 'collection', 'sweep', 'search', 'query', 'answer', 'response', 'task', 'tasking', 'it', 'this',
  // (The parties and the work of an engagement letter: "The Services shall not include ..."; "the Consultant shall not provide ...".)
  'services', 'service', 'engagement', 'consultant', 'consultants', 'assignment', 'mandate', 'deliverables', 'contractor', 'review', 'work', 'scope', 'provider',
  // (The work product of an engagement letter: "the analysis will not include a review of the Target's corporate filings".)
  'analysis', 'dossier', 'study', 'memo', 'investigation']);
// The verbs a "should not" or "must not" excludes with: collecting, contacting or citing ("the report shouldn't cite forums";
// "this shouldn't touch social media"), not "it should not take long" or "must not look like a news summary". Compared as
// written.
const DUMMY_VERBS = new Set(['use', 'include', 'cite', 'quote', 'rely', 'draw', 'touch', 'contain', 'mention', 'involve', 'feature', 'reference', 'pull', 'collect',
  'scrape', 'crawl', 'monitor', 'track', 'cover', 'depend', 'consult', 'search', 'lean', 'list', 'source', 'mine', 'query', 'access', 'download', 'archive',
  'store', 'save', 'open', 'click', 'buy', 'subscribe', 'follow', 'join', 'profile', 'map', 'identify',
  // ("the Consultant shall not provide any ongoing or live monitoring"; "the Services shall not extend to ...".)
  'provide', 'perform', 'undertake', 'extend', 'encompass', 'cover', 'address', 'examine', 'assess', 'analyse', 'analyze', 'investigate', 'supply']);
// Words that say nothing is left out: a list after a colon that starts with one is no exclusion ("Exclusions: none"), and so is
// one that welcomes what it names ("Exclusions: not applicable, social media and police reports both fine").
const NOTHING = new Set(['none', 'nothing', 'nil', 'n', 'na', 'zero', 'nope', 'tbd', 'no', 'not']);
const WELCOME = new Set(['fine', 'ok', 'okay', 'welcome', 'allowed', 'acceptable', 'permitted', 'good']);
// Words after a negation's verb that limit what it acts on or ask not to rely on it alone ("must not be limited to the military
// threat"; "should not exceed two pages"; "must not rely solely on Telegram"; "don't just pull the filings"). Compared as written.
const LIMITED = new Set(['limited', 'confined', 'restricted', 'narrowed', 'reduced']);
const ALONE = new Set(['only', 'just', 'solely', 'merely', 'simply', 'exclusively', 'entirely']);
const LIMITS = new Set(['exceed', 'limit', 'restrict', 'confine', 'narrow']);
// Shared places something may be dropped in ("drop the news in the team doc"). Compared as stemmed.
const CONTAINERS = new Set(['doc', 'docs', 'document', 'channel', 'chat', 'folder', 'thread', 'slack', 'team', 'sheet', 'spreadsheet', 'drive', 'inbox', 'dropbox',
  'timeline', 'note', 'tracker', 'board', 'wiki', 'notebook', 'ticket', 'email', 'message', 'map']);
// The exclusions that also qualify a count, and the number words that make one ("eight suspects arrested, excluding ...").
const COUNT_QUALIFIERS = new Set(['not including', 'excluding', 'excl', 'w/o']);
// Words after a number that make it a toll or a tally ("at least 31 killed in the strike, not including ...").
const COUNTED = new Set(['killed', 'dead', 'deaths', 'died', 'injured', 'wounded', 'arrested', 'arrests', 'detained', 'suspects', 'people', 'victims',
  'casualties', 'missing', 'displaced', 'fatalities', 'civilians', 'soldiers', 'troops', 'officers', 'migrants', 'refugees', 'hostages']);
const NUMBER_WORDS = new Set(['one', 'two', 'three', 'four', 'five', 'six', 'seven', 'eight', 'nine', 'ten', 'eleven', 'twelve', 'fifteen', 'twenty', 'thirty',
  'forty', 'fifty', 'hundred', 'hundreds', 'thousand', 'thousands', 'dozen', 'dozens', 'million', 'millions']);
// Words that name a toll or a tally without a number ("the death toll, not including police, rose to 40"; "fatalities excl.
// police are up"). Compared as written.
const TALLIES = new Set(['toll', 'tally', 'count', 'total', 'fatalities', 'fatality', 'casualties', 'casualty', 'deaths', 'injuries', 'dead', 'wounded', 'injured',
  'killed']);
// A number before one of these is a time window, not a count ("last 48 hours, excluding social media"). Compared as written.
const TIME_UNITS = new Set(['hour', 'hours', 'hr', 'hrs', 'h', 'day', 'days', 'd', 'week', 'weeks', 'wk', 'wks', 'month', 'months', 'mo', 'mos', 'year', 'years', 'yr',
  'yrs', 'minute', 'minutes', 'min', 'mins', 'quarter', 'quarters', 'weekend', 'weekends', 'decade', 'decades', 'fortnight', 'fortnights']);
// Limits a negation lifts rather than excludes: what follows them is asked for ("remove the restriction on social media";
// "forget the cap on news sources"; "no limit on sources"). Compared as written.
const LIMIT_NOUNS = new Set(['restriction', 'restrictions', 'limit', 'limits', 'limitation', 'limitations', 'cap', 'caps', 'window', 'filter', 'filters', 'ban',
  'bans', 'constraint', 'constraints', 'cutoff', 'cutoffs', 'threshold', 'thresholds', 'paywall', 'paywalls', 'redaction', 'redactions', 'blur', 'blurring',
  'caption', 'captions', 'watermark', 'watermarks', 'login', 'prompt', 'prompts', 'overlay', 'overlays', 'mask', 'masking', 'lock', 'locks', 'password',
  'encryption', 'block', 'blocks', 'geoblock', 'geoblocking', 'gate']);
// Past tenses that, after "no" and the words it qualifies, state what happened ("no deepfakes went viral"); with "was", "were",
// "has", "have" and "had" ("no designation has been issued"). Compared as written.
const IRREGULAR_PAST = new Set(['went', 'came', 'became', 'took', 'made', 'got', 'gave', 'held', 'kept', 'paid', 'sent', 'did', 'showed', 'brought', 'bought',
  'sold', 'ran', 'met', 'heard', 'knew', 'spent', 'built', 'fought', 'struck', 'wrote', 'drew', 'grew', 'rose', 'flew', 'fled', 'sank', 'broke', 'began',
  'stole', 'caught', 'said', 'told', 'spoke', 'chose', 'froze', 'drove', 'rode', 'threw', 'hid', 'stood', 'sat', 'swept', 'sought', 'taught', 'thought',
  'understood', 'withdrew', 'arose', 'overtook', 'slipped', 'left', 'lost', 'won', 'saw', 'fell', 'died']);
// Words after a regular past tense that make it a verb of its own ("entered the ADIZ", "crossed into Chad", "surfaced
// yesterday"), as opposed to a participle before a noun ("no AI generated images"). Compared as written.
const PREDICATE_FOLLOWERS = new Set(['the', 'a', 'an', 'any', 'their', 'its', 'his', 'her', 'our', 'this', 'that', 'these', 'those', 'into', 'in', 'on', 'at',
  'to', 'from', 'over', 'through', 'across', 'during', 'after', 'before', 'since', 'last', 'yesterday', 'today', 'off', 'out', 'up', 'down', 'back', 'near',
  'around', 'by', 'with', 'toward', 'towards', 'under', 'viral', 'again', 'there', 'here', 'yet', 'so', 'until', 'onto', 'along', 'past', 'inside', 'outside',
  'within', 'while', 'when', 'despite', 'as']);
// Verbs whose participle after "no" and its noun still asks ("no social media used"; "no blogs cited"; "no paywalled sources
// accepted"), besides the verbs of collecting and citing.
const ADMITTED = new Set(['include', 'accept', 'consider', 'tolerate', 'permit', 'allow', 'require', 'need', 'want', 'welcome', 'add', 'cover', 'mention', 'list']);
// Words that set a scene before an exclusion stated after its object, which then states a rule or a fact ("Under the new law,
// foreign funding is off limits"; "In Wyoming, ownership filings aren't required"; "Now the border is off limits"). Compared as
// written.
// What a part of the work may be said to be, after it and "is" or "are", that leaves it out ("the crypto material is out"; "the
// port-security piece is cut"), and the parts of the work it may be said of (see the post-negation markers). Compared as written.
const PART_STATES = new Set(['out', 'closed', 'cut', 'removed', 'dropped', 'scrapped', 'shelved', 'binned', 'deleted', 'struck']);
const PART_HEADS = new Set(['material', 'materials', 'stuff', 'angle', 'side', 'bit', 'workstream', 'workstreams', 'strand', 'section', 'sections', 'element', 'aspect',
  // ("the forum crawl is definitely out".)
  'crawl', 'crawls', 'crawling', 'scrape', 'scraping', 'trawl', 'scan', 'scans', 'sweeps', 'search', 'searches', 'profiling', 'vetting',
  'history', 'background', 'work', 'docs', 'documents', 'paperwork', 'piece', 'pieces', 'analysis', 'monitoring', 'monitor', 'tracking', 'feed', 'feeds', 'research',
  'profiles', 'forecasting', 'modelling', 'modeling', 'tracing', 'mapping', 'screening', 'checks', 'sweep', 'coverage', 'module', 'annex', 'benchmarking', 'alerts']);
// The parts of the product a user switches off ('switch off the Open Web module'; 'turn off the alerts tab'). Compared as written.
const UI_PARTS = new Set(['module', 'modules', 'tab', 'tabs', 'toggle', 'toggles', 'option', 'options', 'setting', 'settings', 'filter', 'filters', 'flag', 'flags', 'layer',
  'layers', 'connector', 'connectors', 'integration', 'integrations', 'category', 'categories', 'collection', 'source', 'sources', 'box', 'checkbox', 'feature']);
// A piece that names a time an exclusion holds for, opening its clause or as a label before a colon ("For the next two months, leave the maritime
// reporting out"; "For this month only, skip the forum sweep"; "this quarter only: no news monitor"; "Q4 only: no academic literature review").
// Compared as written.
// (Not the work at hand, which an exclusion covers whole: "For now, social media is out of scope"; "for this phase of Project Banyan"; "pass on the
// fact-checking this round"; "For the next round, please don't include the academic papers"; unless "only" makes it a slice of time: "this round
// only", or a count of rounds: "for the next two rounds".)
const TIME_LIMIT = new RegExp('^(?:(?:this|next|the next) (?:week|fortnight|month|cycle|sprint|weekend|quarter|year)(?: only)?|(?:this|next|the next) (?:round|pass|phase) only'
  + '|(?:today|tonight|tomorrow)(?: only)?'
  + '|for (?:now only|the moment only|today(?: only)?|this (?:week|fortnight|month|quarter|sprint|cycle|year)(?: only)?|this (?:round|phase) only'
  + '|the (?:next|first|coming) (?:\\w+ )?(?:days?|weeks?|fortnights?|months?|sprints?|quarters?|cycles?)(?: only)?|the (?:next|first|coming) (?:\\w+ )?rounds? only'
  + '|the (?:next|first|coming) (?!round\\b)\\w+ rounds?|a (?:few days|few weeks|week|fortnight|while|month))'
  + '|until (?:monday|tuesday|wednesday|thursday|friday|next week|the \\w+)|q[1-4](?: only)?|(?:this|next) (?:fy|financial year)(?: only)?)$');

// Meetings and messages a decision on the scope may follow ("Following Tuesday's call, ..."; "after the kickoff meeting, ..."). Compared as written.
// Events someone attends, which a negation before them skips as a matter of attendance ("skip the market call on Friday"). Compared as written.
const ATTENDED = new Set(['call', 'calls', 'meeting', 'meetings', 'webinar', 'webinars', 'workshop', 'workshops', 'conference', 'conferences', 'session', 'sessions',
  'standup', 'standups', 'sync', 'syncs', 'huddle', 'huddles', 'kickoff', 'catchup', 'seminar', 'seminars', 'panel', 'panels', 'lunch', 'dinner', 'breakfast', 'offsite',
  'retreat', 'roundtable', 'roundtables', 'demo', 'demos', 'summit', 'summits', 'hearing', 'hearings', 'townhall']);
const MEETING_NOUNS = new Set(['call', 'calls', 'meeting', 'meetings', 'discussion', 'discussions', 'conversation', 'chat', 'sync', 'kickoff', 'debrief', 'briefing',
  'catchup', 'standup', 'workshop', 'email', 'note', 'feedback', 'steer', 'sign-off', 'signoff', 'review']);
const SCENES = new Set(['in', 'under', 'since', 'after', 'before', 'across', 'within', 'during', 'per', 'at', 'by', 'from', 'now', 'assume', 'assuming', 'suppose',
  'supposing', 'given', 'following', 'amid', 'despite', 'until', 'once', 'when', 'if', 'whenever', 'while', 'for', 'throughout', 'inside', 'outside', 'beyond',
  'today', 'currently', 'legally', 'officially', 'technically', 'nationally', 'locally']);
// Conditions that only soften a request ("If possible, skip social media"; "Unless told otherwise, exclude the news").
const SOFT_CONDITIONS = new Set(['if possible', 'if you can', 'if you could', 'when possible', 'where possible', 'whenever possible', 'wherever possible',
  'if feasible', 'if practical', 'if practicable', 'if at all possible', 'unless told otherwise', 'unless instructed otherwise', 'unless i say otherwise',
  'unless otherwise instructed', 'unless otherwise stated', 'unless otherwise noted', 'if you don t mind', 'if you dont mind', 'if you would',
  'when you get a chance', 'when you get the chance', 'when you can', 'when you have time', 'when you have a moment', 'when convenient', 'when you re free',
  'if you get a chance', 'if you have time', 'when you have them', 'when you have it', 'when it ready', 'when they re ready', 'when ready']);
// Words of a bulleted line that heads a section of its own ("- Key ask - the shareholder register"; "- Needed: court filings").
// Compared as written.
const SECTION_WORDS = new Set(['ask', 'asks', 'need', 'needs', 'needed', 'want', 'wanted', 'required', 'priority', 'priorities', 'focus', 'include', 'deliver',
  'deliverable', 'deliverables', 'key', 'must', 'scope', 'core', 'preferred', 'main', 'primary']);
// Words of a label before a colon that name someone else's words or ask to check or translate them ("Reuters reports:";
// "Verify this headline:"; "Translate the communique:"). Compared as written.
const QUOTE_HEADS = new Set(['headline', 'headlines', 'quote', 'quotes', 'quoted', 'transcript', 'transcripts', 'communique', 'statement', 'statements', 'tweet',
  'tweets', 'caption', 'slogan', 'chant', 'chants', 'banner', 'excerpt', 'translate', 'translation', 'verify', 'debunk', 'claim', 'claims', 'reads', 'writes',
  'wrote', 'announced', 'announces', 'declared', 'declares', 'says', 'said', 'reports', 'reported', 'according']);
// Nouns whose "that" clause holds someone else's words ("verify the report that sanctions ... are off the table"). Compared as
// stemmed.
const REPORT_NOUNS = new Set(['report', 'claim', 'rumor', 'rumour', 'allegation', 'statement', 'headline', 'story', 'assertion', 'suggestion', 'news', 'notion',
  'belief', 'theory', 'narrative', 'idea', 'view', 'argument', 'line', 'quote', 'post', 'tweet']);
// Nouns that name the task at hand after "this", "the" or "our" ("not needed for this investigation"; "under the engagement
// letter, ..."). Compared as stemmed.
const TASK_NOUNS = new Set(['investigation', 'project', 'engagement', 'phase', 'pass', 'round', 'case', 'job', 'piece', 'exercise', 'inquiry', 'workstream',
  'assignment', 'operation', 'request', 'ticket', 'effort', 'work', 'deep', 'dive', 'stage', 'step', 'iteration', 'cycle', 'run',
  // (The deal or the check the work is for: "For the Mandalay tower stake, the daily news feed is no longer needed"; "For the Acme deal, ...".)
  'deal', 'stake', 'onboarding', 'acquisition', 'takeover', 'transaction', 'matter', 'vetting', 'screening', 'check', 'kyc', 'dd', 'diligence', 'renewal',
  'tender', 'bid', 'loan', 'investment', 'merger', 'buyout', 'listing', 'mandate', 'file', 'audit', 'refinancing']);
// Words of a piece that only times the request ("for now"; "at this stage"; "at the moment"), which sets no scene. Compared as
// stemmed.
const TIME_FILLERS = new Set(['now', 'stage', 'moment', 'present', 'point', 'time', 'being', 'this', 'that', 'the', 'at', 'for', 'least', 'today', 'still']);
// Nouns that state the task before "is to" ("the goal is to skip social media"; "our instruction is to exclude Telegram").
// Compared as written.
const GOALS = new Set(['goal', 'aim', 'instruction', 'instructions', 'task', 'plan', 'idea', 'point', 'job', 'ask', 'request', 'priority', 'intent', 'intention',
  'mandate', 'brief', 'rule', 'requirement', 'guidance', 'preference', 'approach', 'focus', 'objective']);
// Nouns after "have no" or "has no" that ask rather than describe ("we have no interest in social media chatter"). Compared as
// written.
const WANTS = new Set(['interest', 'need', 'use', 'appetite', 'time', 'budget', 'requirement', 'desire', 'wish', 'plans', 'patience', 'tolerance', 'room']);
// Words before a capitalized "No" that make it start a name ("track No Kings protest narratives"; "posts about No Kings").
// Compared as written.
const NAME_SLOTS = new Set(['about', 'on', 'of', 'for', 'against', 'from', 'with', 'at', 'by', 'behind', 'around', 're', 'into', 'over']);
// Words of a source or a channel: what "without" or a count's "excluding" leaves out when one follows ("summarize the protests
// without social media"; "profile the 3 directors, excluding social media"). Compared as written.
const SOURCE_WORDS = new Set(['social', 'media', 'telegram', 'news', 'press', 'blogs', 'blog', 'forums', 'forum', 'web', 'online', 'internet', 'tabloids', 'twitter',
  'x', 'tiktok', 'facebook', 'reddit', 'youtube', 'instagram', 'sites', 'site', 'outlets', 'channels', 'coverage', 'reporting', 'posts', 'chatter', 'commentary',
  'feeds', 'feed', 'podcasts', 'newsletters', 'sources', 'source', 'wire', 'wires']);
// Verbs of noticing or stepping in after "without" and someone ("without the port police noticing"): a manner, not what is left
// out. Compared as written.
const NOTICING = new Set(['noticing', 'knowing', 'realizing', 'realising', 'seeing', 'detecting', 'suspecting', 'spotting', 'catching', 'intervening',
  'objecting', 'interfering', 'stopping', 'flagging', 'asking', 'questioning', 'checking', 'looking', 'finding']);
// Words that hedge an exclusion stated after its object into a guess ("probably unnecessary"). Compared as written.
const HEDGES = new Set(['probably', 'likely', 'perhaps', 'maybe', 'possibly', 'arguably', 'presumably', 'apparently', 'seemingly', 'mostly', 'largely']);
// Kinds of data a count's qualifier may leave out, which make it an exclusion ("profile the 3 directors, excluding criminal
// records"; "map the 12 subsidiaries, excluding their bank accounts"). Compared as written.
const DATA_WORDS = new Set(['records', 'record', 'data', 'filings', 'filing', 'accounts', 'account', 'reports', 'report', 'documents', 'statements', 'registers',
  'register', 'transactions', 'prices', 'history', 'details', 'profiles', 'imagery', 'footage', 'transcripts', 'logs', 'databases', 'registries', 'registry']);
// Verbs that open a label asking to write or brief someone: what follows its colon is what is written ("Write a travel-risk brief
// for our staff: stay away from the border areas"; "Brief the client: crypto is off the table"). Compared as written.
const WRITING = new Set(['write', 'draft', 'compose', 'brief', 'inform', 'advise', 'warn', 'notify', 'email', 'message', 'tell', 'remind']);
// Ways of travelling, whose exclusion is a rule of conduct ("travel to the border region is to be avoided"). Compared as written.
const TRAVEL = new Set(['travel', 'travelling', 'traveling', 'trips', 'trip', 'visits', 'visit', 'visiting', 'movement', 'movements', 'journeys']);
// Words that make "drop" or "remove" clean up a list rather than leave a kind of source out ("drop the inactive vessels from the
// tracking list"; "remove any duplicate directors from the dataset"; "drop the pin on every port call"). Compared as written.
const CLEANUP = new Set(['duplicate', 'duplicates', 'duplicated', 'inactive', 'stale', 'dead', 'broken', 'irrelevant', 'outdated', 'old', 'expired', 'dissolved',
  'defunct', 'redundant', 'empty', 'invalid', 'obsolete', 'junk', 'spam', 'test', 'pin', 'pins', 'line', 'note', 'link', 'links', 'ball', 'spot', 'spots']);
// What a limiting "only", "sole", "primary", "main" or "single" names ("your only source"; "a single source"). Compared as
// written.
const SOURCE_HEADS = new Set(['source', 'sources', 'basis', 'input', 'inputs', 'reference', 'references', 'evidence', 'lead', 'anchor', 'channel', 'outlet', 'feed']);
// Affirmations that take back an earlier instruction ("ignore my earlier note", "disregard what I said", "scratch my last").
const RETRACTION = /^(ignore|disregard|forget|scratch|never mind)\b/;
// Words before "to" that make a negation verb after it a request ("remember to skip the blogs"; "make sure to avoid Telegram";
// "it's important to avoid state media"). Compared as written.
const TO_REQUESTS = new Set([...FRAMES, 'remember', 'forget', 'neglect', 'fail', 'hesitate', 'try', 'please', 'careful', 'going', 'got', 'important', 'essential', 'critical', 'best', 'better', 'mind', 'wish',
  'prefer', 'like', 'love', 'plan', 'intend', 'decided', 'agreed', 'asked', 'told', 'wants', 'wanted', 'needs', 'needed', 'has', 'had', 'able', 'ok', 'okay', 'fine']);
// ("the client said to drop the officer profiles altogether": "said to" relays a request only from someone who asks; see opensInstruction.)
// Quantifiers after "without" that keep it an exclusion after a plural noun ("filings without any news coverage").
const QUANTIFIERS = new Set(['any', 'all', 'some', 'no', 'much', 'many', 'every', 'either']);
// Before a negation's object, "from" and one of these says where to leave it out ("exclude Telegram from the bot analysis").
const DELIVERABLES = new Set(['analysis', 'report', 'assessment', 'sweep', 'scope', 'search', 'collection', 'result', 'list', 'brief', 'summary', 'deliverable',
  'dataset', 'review', 'study', 'picture', 'timeline', 'mission', 'task', 'tasking', 'product', 'output', 'map', 'plan', 'query']);
// The deliverables and the parts of the work that "from" may name as where to leave something out ("exclude the subsidiaries from the share price
// chart": the chart is no part of what is left out). Compared as stemmed.
const FROM_PLACES = new Set([...DELIVERABLES, 'chart', 'charts', 'graph', 'graphs', 'table', 'tables', 'screening', 'screenings', 'tracker', 'matrix', 'dashboard',
  'overview', 'deck', 'slide', 'slides', 'heatmap', 'diagram', 'diagrams', 'pull', 'pulls', 'section', 'sections', 'annex', 'appendix', 'chapter', 'profile', 'profiles',
  'model', 'sample', 'workup', 'visual', 'visuals', 'infographic', 'presentation']);
// Parts of the work a subject may be left out of while the rest of the work goes on (see qualified). Compared as written.
const PART_PLACES = new Set(['analysis', 'analyses', 'chart', 'charts', 'graph', 'graphs', 'table', 'tables', 'map', 'maps', 'timeline', 'timelines', 'screening',
  'screenings', 'tracker', 'matrix', 'dashboard', 'overview', 'deck', 'slides', 'slide', 'heatmap', 'diagram', 'diagrams', 'pulls', 'section', 'sections', 'annex',
  'appendix', 'chapter', 'summary', 'summaries', 'profile', 'profiles', 'model', 'list', 'lists', 'dataset', 'sample', 'search', 'searches', 'sweep', 'sweeps',
  'check', 'checks', 'workup', 'visual', 'visuals', 'infographic', 'presentation', 'comparison', 'benchmark', 'benchmarking', 'tally', 'count']);
// The whole of the work, which a subject left out of is left out altogether (see qualified). Compared as written.
const WHOLE_PRODUCTS = new Set(['report', 'review', 'brief', 'file', 'dossier', 'scope', 'mission', 'task', 'tasking', 'work', 'engagement', 'project', 'deliverable',
  'output', 'product', 'job', 'case', 'matter', 'assignment', 'mandate', 'retainer', 'workplan', 'research', 'investigation', 'exercise']);
// Subjects of the work, people or organisations, as opposed to kinds of material (see qualified). Compared as written.
const SUBJECT_NOUNS = new Set(['subsidiaries', 'subsidiary', 'parent', 'companies', 'company', 'firms', 'firm', 'entities', 'entity', 'affiliates', 'affiliate', 'branches',
  'branch', 'units', 'divisions', 'directors', 'director', 'executives', 'executive', 'officers', 'officer', 'staff', 'employees', 'members', 'shareholders', 'owners',
  'founders', 'ceo', 'cfo', 'coo', 'chairman', 'chairwoman', 'chair', 'board', 'management', 'vessels', 'ships', 'tankers', 'targets', 'subjects', 'suppliers',
  'customers', 'counterparties', 'partners', 'contractors', 'subcontractors', 'individuals', 'people', 'persons', 'family', 'relatives', 'associates', 'holdings', 'group']);
// An exclusion stated after its object skips a copula before it ("the news is not needed") and takes in a determiner before
// the object ("the news"). A determiner after an abbreviation's period may also start a sentence (see sentenceGoesOn).
const COPULAS = new Set(['is', 'are', 'was', 'were', 'be', 'being', 'been']);
const DETERMINERS = new Set(['the', 'a', 'an', 'any', 'all', 'their', 'its', 'his', 'her', 'our', 'my', 'your', 'this', 'that', 'these', 'those']);
// Adverbs between a copula and an exclusion stated after its object ("is now out of scope"; "are both out of scope"). Compared as stemmed.
const POST_ADVERBS = new Set(['now', 'also', 'still', 'definitely', 'officially', 'formally', 'therefore', 'hence', 'thus', 'currently', 'firmly', 'clearly', 'simply',
  'entirely', 'completely', 'totally', 'fully', 'absolutely', 'certainly', 'both', 'all']);
// Words an exclusion stated after its object does not reach back over.
const POST_STOPS = new Set(['and', 'or', 'but', 'so', 'because', 'while', 'if', 'that', 'which', 'who', 'we', 'i', 'you', 'they', 'it', 'not', 'no']);
// "Without" after a participle describes ("tankers sailing without AIS", "districts left without power") rather than excludes.
const PARTICIPLES = new Set(['left', 'kept', 'held', 'gone', 'run', 'sent', 'built', 'made', 'done', 'seen', 'flown', 'driven', 'written', 'taken', 'given',
  'shown', 'known', 'grown', 'thrown', 'drawn', 'ridden', 'hidden', 'broken', 'chosen', 'frozen', 'spoken', 'stolen', 'worn', 'torn', 'sworn', 'borne', 'shot',
  'caught', 'bought', 'brought', 'fought', 'sought', 'taught', 'paid', 'laid', 'sold', 'told', 'found', 'bound', 'hung', 'struck', 'stuck', 'won', 'lost',
  'swept', 'spent', 'lent', 'fed', 'led', 'met', 'gotten', 'forgotten', 'begun', 'sunk', 'shrunk']);
// Nouns that end like a participle ("the phishing ring, without naming employees").
const NOT_PARTICIPLES = new Set(['thing', 'things', 'string', 'spring', 'building', 'meeting', 'briefing', 'morning', 'evening', 'ceiling', 'sibling',
  'offspring', 'feed', 'need', 'seed', 'speed', 'breed', 'hundred', 'kindred', 'sacred']);
// Words that join a check to "no" ("confirm no new troop deployments", "verify that there were no arrests").
const CHECK_JOINS = new Set(['that', 'whether', 'if']);
// Before a contrast, these mean "only" ("use nothing except police reports"), so what follows is asked for.
const ONLY = new Set(['nothing', 'none', 'nobody', 'nowhere', 'neither']);
// The forms of the verb cues that are no cues themselves, by category (see resolveIntake): asked for, they keep the category from an exclusion.
const INFLECTED_CUES: Record<string, string> = Object.fromEntries([
  ...['verified', 'verifying'].map(word => [word, 'INFORMATION_INTEGRITY']),
  ...['monitored', 'monitoring', 'watched', 'watching'].map(word => [word, 'REALTIME_MONITORING']),
  ...['searched', 'searching', 'crawled', 'crawling', 'scoured', 'scouring', 'swept', 'sweeping', 'discovered'].map(word => [word, 'OPEN_WEB_INTEL']),
  ...['profiled', 'profiling', 'contacted', 'contacting'].map(word => [word, 'PEOPLE_SOURCING']),
]);
// Verbs of handling what is collected, which ask as instructions do (see admissible). Compared as written.
const HANDLING_VERBS = new Set(['redact', 'anonymise', 'anonymize', 'blur', 'mask', 'pseudonymise', 'pseudonymize', 'translate', 'summarise', 'summarize', 'attach',
  'send', 'highlight', 'label', 'format', 'shorten', 'cite', 'footnote', 'sort', 'rank', 'merge', 'split']);
// Negations that ask only after a polite frame (see admissible): "could you please not ...", "would you mind skipping ...".
const POLITE_NEGATIONS = new Set(['please not', 'kindly not', 'you not', 'possible to not', 'possible not to', 'mind skipping', 'mind dropping', 'mind removing', 'mind cutting',
  'mind excluding', 'mind ignoring', 'mind omitting', 'mind leaving out', 'mind not']);
// Answers after a label and a colon that exclude the label ("Market impact: not needed"; "News: leave out"). A bare "no" or
// "never" is no such answer: it may report a finding ("Sanctions hit: no", "Prior arrests: no"); nor is "avoid", which may
// advise ("Northern border region: avoid"), or "drop", which may report a move ("Brent crude price: drop").
const ANSWERS = [...SPEC.postNegations.phrases, 'leave out', 'skip', 'skip it', 'exclude', 'omit', 'no need', "don't need", 'dont need', 'not this time',
  // ("Shareholder registry pulls: dropped."; "Profiles of the board members: out, client do not need"; "live news monitor: cut from the project".)
  'dropped', 'removed', 'out', 'cut', 'scrapped', 'descoped', 'binned', 'killed', 'struck']
  .map(phrase => tokens(phrase));
// Sentences that refuse what a short question before them names ("Social media? No thanks."), compared as written words. A bare "no" or
// "nope" may report a finding ("Arrests? No."), so it refuses nothing.
const REFUSALS = new Set(['no thanks', 'no thank you', 'no thx', 'no ty', 'pass', 'skip', 'skip it', 'not needed', 'not required', 'not necessary', 'not this time',
  'no need', 'hard pass', 'not wanted', 'out of scope', 'not in scope', 'not for this one', 'not for this job',
  // ("Should you chase the rumors? Don't bother."; "Should we look at the regime's ties? Not for this report.")
  'don t bother', 'dont bother', 'do not bother', 'not for this report', 'not for this engagement', 'not for this review', 'not for this project', 'not for this case']);
// The frames of a question whether to take something ("Do we need the market data?"; "include the bank records?"; "worth including?"),
// compared as written, and the pronouns that may stand for what it asks about ("do we need it?").
const QUESTION_FRAMES = ['do we need', 'do we want', 'do we really need', 'do we really want', 'do you need', 'do you want', 'do we still need', 'do they want', 'do they need',
  'do we bother with', 'should we bother with', 'do we bother', 'is it worth pulling', 'is it worth doing', 'will you provide', 'do you provide', 'should we provide',
  'can you provide', 'will we provide', 'will you include', 'will you cover',
  'do they still want', 'does the client need',
  'does the client want', 'does client need', 'does client want', 'should we include', 'should we cover', 'should we keep', 'should we add', 'should we use',
  'should we pull', 'should we do', 'should i include', 'should i add', 'should i keep', 'shall we include', 'shall we keep', 'can we include', 'include', 'add',
  'keep', 'need', 'want', 'cover', 'worth including', 'worth keeping', 'worth adding', 'worth covering', 'worth pulling', 'worth it', 'is it worth including',
  'is it worth it', 'is it needed', 'is that needed', 'is this needed', 'needed', 'required', 'wanted', 'in scope',
  // ("Will you need the live feed from the Durban terminal? We'd say no"; "Do we cover the academic literature? I'd say no".)
  'should we look at', 'should you look at', 'should we look into', 'should you look into', 'should we chase', 'should you chase', 'should we pursue',
  'should you pursue', 'will you need', 'will we need', 'would you need', 'do we cover', 'do you cover', 'do we include', 'do you want us to cover',
  'do you want us to include', 'do you want us to look at', 'do you need us to cover',
  // ("Do we honestly need social media, police records or any fact-checking ...?")
  'do we honestly need', 'do we actually need', 'do we even need', 'do we truly need', 'do you really need', 'do you honestly need', 'do you actually need',
  'do they really need', 'do they actually need', 'do we honestly want', 'do we actually want', 'do you really want', 'do they really want']
  .map(phrase => phrase.split(' ')).sort((left, right) => right.length - left.length);
const QUESTION_PRONOUNS = new Set(['it', 'them', 'this', 'that', 'these', 'those', 'either', 'too', 'at', 'all', 'still', 'even', 'really', 'here', 'now']);
// Words that open a question about the world rather than name something ("Any arrests? ..."; "Did the tanker go dark? ..."). Compared as
// written.
const QUESTION_OPENERS = new Set(['any', 'anything', 'anyone', 'did', 'does', 'do', 'is', 'are', 'was', 'were', 'has', 'have', 'had', 'how', 'what', 'who', 'why', 'where',
  'when', 'which', 'whether', 'can', 'could', 'should', 'would', 'will', 'no', 'not']);
// Exclusions stated after their object that may also state a rule or a fact about the world ("foreign funding is off limits
// under the new law"; "sanctions enforcement is not a priority in Dubai").
const STATING = ['off limits', 'off the table', 'not a priority', 'not a focus', 'not important', 'not relevant', "isn't relevant", "aren't relevant",
  'isnt relevant', 'arent relevant'].map(phrase => tokens(phrase).join(' '));
// The exclusions stated after their object that may stand alone after a comma or a dash and still ask ("live feeds and breaking
// news, out of scope for this one"). Others there may describe ("military options, off the table for now").
const STANDALONE = ['not needed', 'not required', 'not necessary', 'not wanted', 'out of scope', 'not in scope', 'unnecessary', 'excluded', 'no thx',
  'no thanks', 'dropped from scope', 'removed from scope', 'dropped from the scope', 'removed from the scope', 'expressly excluded', 'explicitly excluded',
  'specifically excluded', 'hereby excluded', 'excluded permanently', 'permanently excluded',
  // ("The dark web sweep, though, isn't needed at all".)
  "isn't needed", "aren't needed", 'isnt needed', 'arent needed', "isn't required", "aren't required", 'isnt required', "isn't necessary"].map(phrase => tokens(phrase).join(' '));
// Words that may follow an answer ("not needed for this one", "no thx").
const ANSWER_FILLERS = new Set(['for', 'this', 'one', 'now', 'pls', 'please', 'thank', 'thx', 'ty', 'here', 'either', 'too', 'the', 'time', 'being', 'at', 'all',
  'entirely', 'completely', 'altogether', 'round', 'sweep', 'task', 'tasking', 'mission', 'though', 'tho', 'sorry', 'thanks', 'mind', 'to', 'client', 'us', 'our', 'brief', 'job', 'case',
  'project', 'purpose', 'purposes']);
// A clause made only of one of these, before a colon, excludes the list after it ("Not needed: polling methodology").
// ("Irrelevant: the old smuggling allegations"; "Parked for good: the think-tank literature review"; "[deleted: Annex C, smuggling and trafficking
// routes]": a label of what is struck out of the scope.)
const LABEL_NEGATIONS = [...SPEC.postNegations.phrases, 'no', 'exclusions', 'not included', 'not covered', 'not to be covered', 'do not include', "don't include",
  'dont include', 'excluded items', 'out of bounds', 'irrelevant', 'parked for good', 'deleted', 'removed', 'dropped', 'struck', 'descoped',
  // (A heading of a scope note: "SCOPE NOTE - Project Ibis" over "Excludes: political risk, election analysis".)
  'excludes'].map(phrase => tokens(phrase));
// Labels of exclusions after the subject of an engagement letter ("The Services shall not include:"; "The Scope excludes:"; "The following shall not
// form part of the assignment:").
const LEGAL_LABELS = ['shall not include', 'will not include', 'does not include', 'do not include', 'shall not cover', 'will not cover', 'does not cover', 'do not cover',
  'excludes', 'exclude', 'shall exclude', 'will exclude', 'shall not extend to', 'will not extend to', 'does not extend to', 'do not extend to', 'shall not form part of',
  'will not form part of', 'does not form part of', 'do not form part of', 'are excluded', 'is excluded', 'are out of scope', 'is out of scope'].map(phrase => tokens(phrase).map(stem));
// Words that can start a negation, an affirmation, an exclusion stated after its object, a label of exclusions, "please no" or "keep
// ... out": a clause without any of them needs none of the parse rules.
const SPECIAL_FIRST = new Set([...ENTRIES.filter(entry => entry.kind === 'negation' || entry.kind === 'affirmation').map(entry => entry.words[0]),
  ...SPEC.postNegations.phrases.map(phrase => tokens(phrase)[0]), ...LABEL_NEGATIONS.map(phrase => phrase[0]), ...tokens('no keep leave please pls give set put take')]);
// Words that may follow such a label before its colon ("Excluded from this review:").
// ("Excluded from scope per the SOW:": the document that says so.)
const LABEL_TAILS = new Set(['for', 'from', 'this', 'one', 'now', 'review', 'round', 'time', 'the', 'in', 'of', 'scope', 'per', 'sow', 'contract', 'agreement', 'engagement',
  'letter', 'proposal', 'amendment', 'brief', 'rfp', 'as', 'agreed', 'client', 'request',
  // ("Excluded Services:"; "Excluded work:".)
  'services', 'service', 'work', 'activities', 'items', 'topics', 'areas', 'matters', 'tasks', 'workstreams', 'assignment', 'mandate', 'project', 'part',
  // ("Out of scope for all targets:".)
  'all', 'targets', 'subjects', 'entities', 'three', 'both', 'each', 'target', 'subject', 'entity', 'item', 'topic', 'area', 'task', 'workstream', 'activity',
  'matter',
  // ("Out of scope entirely: the white paper review"; "Out for this phase: think-tank commentary".)
  'entirely', 'completely', 'altogether', 'permanently', 'phase', 'stage',
  // ("Exclusions requested by client:"; "Our exclusions (agreed with the client):".)
  'requested', 'by', 'with', 'asked', 'our']);
// Words a label before "please no" may not hold ("yes or no, please no"). Compared as written.
const ANSWER_STOPS = new Set(['or', 'yes', 'say', 'said', 'says', 'answer', 'answered']);
// Words between "keep" or "leave" and "out" that make an idiom, not an exclusion ("keep an eye out", "keep track"), verbs that
// take "out" ("figure out", "find out"), and the words that may follow such an "out" ("leave the banks out for now").
const KEEP_IDIOMS = new Set(['eye', 'eyes', 'tab', 'tabs', 'lookout', 'watch', 'track']);
const OUT_VERBS = new Set(['figure', 'find', 'sort', 'work', 'point', 'carry', 'rule', 'spell', 'lay', 'hand', 'print', 'read', 'cross', 'seek', 'sniff',
  'root', 'ferret', 'smoke', 'weed', 'flesh', 'single', 'pick', 'fill', 'set', 'branch', 'reach', 'phase', 'roll', 'hang', 'kick', 'check', 'map', 'look', 'zoom']);
const KEEP_CLOSERS = new Set(['for', 'until', 'entirely', 'completely', 'altogether', 'please', 'pls', 'too', 'as', 'here', 'now', 'permanently', 'indefinitely',
  // ("Leave the insurance-law and regulation background out though, coverage counsel has that.")
  'though', 'also', 'thanks', 'thx', 'anyway', 'totally', 'fully', 'wholly']);
// What something may be kept or left out of ("keep social media out of the Coral Sea Fisheries pack"). Compared as stemmed.
const OUT_OF_PLACES = new Set([...DELIVERABLES, 'pack', 'annex', 'dossier', 'note', 'file', 'deck', 'draft', 'writeup', 'doc', 'document', 'memo', 'bundle', 'piece',
  'appendix', 'section', 'chapter', 'paper', 'slide', 'presentation', 'digest', 'briefing', 'version', 'bulletin', 'newsletter', 'product', 'packet', 'binder',
  'deliverable', 'update', 'updates', 'refresh', 'rewrite', 'writeup', 'memo', 'proposal']);
// Words that ask about something, so a negation after them in the same piece is asked about ("whether military options are
// off the table"; "check if tankers steer clear of Iranian ports"). Compared as written.
const QUESTIONS = new Set(['whether', 'if', 'why']);
// Words that start a clause inside another ("track how pirates board tankers and remove the transponders"). Compared as written.
const WH = new Set(['how', 'where', 'when', 'what', 'who', 'which', 'whom', 'whose']);
// Words before "to" that make it a purpose, so a negation verb after them describes ("uses to avoid sanctions"). Compared as
// written.
const PURPOSE = new Set(['uses', 'used', 'helps', 'helped', 'tries', 'tried', 'seeks', 'sought', 'manages', 'managed', 'attempts', 'attempted', 'aims',
  'aimed', 'designed', 'intended', 'meant', 'order', 'way', 'ways', 'methods', 'tactics', 'efforts', 'bid', 'schemes', 'scheme', 'attempt', 'effort', 'able']);
// Words that open a condition: a negation after a piece that starts with one only sets its words aside. Compared as written.
const CONDITIONS = new Set(['if', 'when', 'once', 'unless', 'until', 'whenever', 'should']);
// Words between an exclusion and a colon that only introduce a list ("exclude the following sources: blogs, forums").
// Pronouns that may stand for what an exclusion leaves out, the words that may follow one in its piece ("take it off the plan"; "leave
// them out for now"), the words that bound a phrase it may stand for, the predicates after such a phrase ("the dark web sweep isn't
// needed") and the verbs before one ("they already have the shareholder list"). Compared as written (see anaphor).
// What opens a sentence that carries the one before it over to more (see the main pass of parseDoctrine). Compared as written.
const DITTO_OPENERS = [['the', 'same', 'goes', 'for'], ['same', 'goes', 'for'], ['the', 'same', 'applies', 'to'], ['same', 'applies', 'to'], ['the', 'same', 'for'], ['same', 'for'],
  ['same', 'with'], ['ditto', 'for'], ['ditto'], ['likewise', 'for'], ['likewise', 'with'], ['likewise']];
const ANAPHOR_PRONOUNS = new Set(['it', 'them', 'those', 'these', 'that', 'this', 'both', 'either']);
// Words of needing, after which "both" is not both ("we don't need both"). Compared as written.
const NEEDING = new Set(['need', 'needs', 'needed', 'want', 'wants', 'wanted', 'require', 'requires', 'required', 'necessary']);
// What happens to the team or the client after an order and "and" that warns against the order (see warnedAgainst). Compared as written.
const BAD_OUTCOMES = new Set(['miss', 'misses', 'missing', 'missed', 'lose', 'loses', 'losing', 'lost', 'fail', 'fails', 'failing', 'regret', 'sue', 'sues', 'suing',
  'blind', 'exposed', 'sorry', 'trouble', 'wrong', 'gap', 'gaps', 'hole', 'holes', 'useless', 'worthless', 'incomplete', 'collapse', 'collapses', 'fined', 'liable',
  'risk', 'risking', 'mess', 'disaster', 'screwed', 'toast', 'embarrassed', 'sink', 'sinks', 'blow', 'blows', 'kill', 'kills']);
// Nouns that stand for what came before after "that" or "this" ("that one"; "that side"; "the client doesn't want that angle at all"). Compared as written.
const ANAPHOR_NOUNS = new Set(['one', 'ones', 'side', 'bit', 'part', 'stuff', 'angle', 'piece', 'section', 'material', 'aspect', 'element', 'strand', 'workstream',
  'chapter']);
const ANAPHOR_TAILS = new Set(['um', 'uh', 'er', 'erm', 'ah', 'out', 'off', 'entirely', 'altogether', 'completely', 'too', 'as', 'well', 'please', 'pls', 'thanks', 'thx', 'for', 'now', 'then', 'all',
  'of', 'from', 'the', 'this', 'that', 'our', 'your', 'my', 'again', 'also', 'either', 'one', 'ones', 'bit', 'part', 'altogether', 'anymore', 'whatsoever']);
const ANAPHOR_BOUNDARIES = new Set(['and', 'or', 'but', 'so', 'for', 'from', 'to', 'with', 'by', 'in', 'on', 'at', 'of', 'about', 'near', 'anywhere', 'us', 'me', 'them',
  'it', 'its', 'please', 'pls', 'just', 'also', 'then', 'because', 'since', 'as', 'already', 'said', 'says', 'say', 'told', 'tells', 'tell', 'want', 'wants', 'wanted',
  'need', 'needs', 'needed', 'got', 'get', 'sent', 'received', 'hold', 'holds', 'think', 'thinks', 'asked', 'asks', 'go', 'going', 'gone', 'not', 'no', 'too', 'very',
  'really', 'now', 'anymore', 'any', 'more', 'than', 'that', 'which', 'who', 'what', 'if', 'when', 'while', 'yet', 'still', 'though', 'thanks', 'thank', 'hi', 'hey',
  'hello', 'dear', 'ok', 'okay', 'yeah', 'yes', 'btw', 'interesting', 'relevant', 'useful', 'important', 'necessary', 'required', 'covered', 'there', 'here']);
const ANAPHOR_PREDICATES = new Set(['is', 'are', 's', 're', 'isn', 'aren', 'was', 'wasn', 'can', 'could', 'will', 'won', 'wont', 'isnt', 'arent', 'doesn', 'doesnt',
  'don', 'dont', 'has', 'have', 'won', 'needn', 'shouldn']);
const ANAPHOR_HOLDERS = new Set(['have', 'has', 'had', 'got', 'want', 'wants', 'need', 'needs', 'near', 'hold', 'holds', 'received', 'sent', 'own', 'owns', 'did', 'done',
  'ran', 'run', 'pulled', 'written', 'wrote', 'commissioned', 'gets', 'get', 'subscribes', 'chased', 'made', 'make', 'completed', 'covered', 'covers', 'up']);
// Verbs of doing again what a pronoun after them stands for ("don't redo that"; "we don't need to repeat that work"). Compared as written.
const REDO_VERBS = new Set(['redo', 'repeat', 'duplicate', 'rerun', 'replicate', 'recreate', 'do', 'cover', 'chase', 'research', 'pull']);
// Words that leave a sentence open ("not sure", "TBC", "your call"), matched on the written words of a sentence with spaces around them.
const UNSURE = / (?:not sure|unsure|tbc|tbd|to be confirmed|to be decided|will confirm|confirm later|your call|up to you|thoughts|undecided|not decided|open question|i m not sure|i suppose|i guess|(?:fine|happy|ok|okay|easy|relaxed|indifferent) either way|not a hill|no strong (?:view|views|feelings|opinion)|if you (?:like|prefer|want)) /;
// Words that take back an instruction reported from before, matched on the written words of the text with spaces around them, and the
// words that report one (see admissible).
const REVERSAL = / (?:that was wrong|was a mistake|my mistake|changed (?:their|his|her|my|our) minds?|change of plan|now wants? (?:it|them|that|both|back)|now needs? (?:it|them|that|both)|wants? (?:it|them|that|both) (?:back|now|after all|again)|want (?:it|them|that|both) (?:back|now|after all|again)|wants both|want both|correction|scratch that|no longer applies|that s reversed|reversed now|is reversed|has been reversed|back in scope|put (?:it|them) back|reinstated?|reinstating|disregard (?:yesterday|my|the earlier|the previous|last|what i|that)|ignore (?:yesterday|my earlier|the earlier|the previous|what i said)) /;
// Words that say a later instruction changes the scope (see the last pass of parseDoctrine), and a sentence that reports an earlier ask.
const SUPERSEDING = / (?:after all|on reflection|on second thought|second thoughts|correction|update|updated|changed|no longer|anymore|any more|later|instead|actually|since dropped|has since|have since|now wants?|now says?|supersedes|superseded|supersede|replaces|replaced) /;
const EARLIER_ASK = / (?:earlier|originally|initially|previously|last week|yesterday) (?:i|we|you|the client|they) (?:asked|requested|wanted|said|added|included) /;
// A sentence that answers with a time limit, after any speaker's name, turns what the one or two before it left out into a time limit, which is no
// exclusion ("Client: drop the AIS feed." ⏎ "Analyst: for good?" ⏎ "Client: no, just until the vessel's back in port next month.").
const TIME_REPLY = /^ (?:[a-z]+(?: [a-z]+){0,2} \| )?(?:(?:no|nope|nah|not for good|not permanently) \| )?(?:(?:just|only) )?(?:until|till|til) /;
// A sentence that says when the team will take up again what it or the sentence before it leaves out (see retracted): "we'll pull them once it
// does"; "we can revisit it in Q2". Compared on its words.
// (Or someone named on the team: "don't stress about the mining unrest timeline, Camilo can pick it up after his leave".)
const RESUME_LATER = / (?:we ll|we will|we can|you can|i ll|i will|they ll|we d|we should|we may|we might|(?!client |customer |regulator |target |vendor |bank |insurer |police |lawyers? |counsel )[a-z]+ (?:can|will|ll|could) )(?:then |probably |likely )?(?:pull|do|start|restart|resume|add|run|cover|get|collect|pick up|pick|revisit|come back to|bring back|reinstate|reopen|look at|check|order|commission|request|take up) (?:it|them|that|those|this|these)(?: (?:back|again|in|up|later|on)){0,2} (?:once|when|after|as soon as|in|next|later|by|from) /;
// A sentence that takes back what the one or two before it asked ("Skip the shareholder list. Actually, scratch that: the client wants it after all";
// "Earlier I said no executive profiles. Please disregard that; we need them"; "Wait, legal needs it. Leave it in."). Compared on its words.
const RETRACT_LATER = / (?:(?:scratch|disregard|ignore|forget|cancel|strike) that \||(?:scratch|disregard|ignore|forget) (?:that|this) (?:last )?(?:part|bit|point|one|remark) \||(?:reversed|rescinded|withdrew|retracted|revoked|walked back|took back) (?:that|it|this|the (?:request|instruction|decision|ask))\b|never mind|nevermind|on second thought|leave (?:it|them|that|those) in|(?:it|they|that|those|this) (?:obviously |still |definitely )?(?:stays|stay|remains|remain) (?:in(?: scope)?|included|on the list) \||keep (?:it|them|that|those) in|put (?:it|them|that|those) back|(?<!\b(?:longer|not|never|t|nt|dont|doesnt) )(?:wants?|needs?) (?:it|them|that|those|both) (?:after all|back|covered|included|in|again|now(?! that))|as of (?:this morning|today|now) (?:they|the client|we|legal) (?:want|wants|need|needs)|(?:legal|the client|client|they|we|compliance|the team) (?:needs?|wants?) (?:it|them|those) (?:for|after|back|covered|included|in|again|now)|(?:actually no|no wait|wait no|scratch that|on second thoughts?)(?: \|)? (?:we|i|they|the client|client|legal) (?:do )?(?:need|needs|want|wants) (?:it|them|that|those)\b) /;
// A sentence that opens by taking back the one just before it (see retracted): "scrap that" ("Leave out the drydock subsidiaries in Malta. Actually
// scrap that, Dariusz says they still want those"), "actually no" or "wait, no" alone or before a new order ("Actually no, leave out the directors
// instead"), and "scratch that and ..." ("Scratch that and skip the news"); not a spoken correction of what was meant ("sorry, no, I mean the policy
// stuff", see the spoken corrections). Matched on a sentence's words, with a bar after each piece.
const TAKE_BACK_OPENING = new RegExp([
  String.raw`^ (?:(?:actually|wait|sorry|hmm+|um+|erm|ok|okay|no)(?: \|)? )?(?:scrap|ditch|bin) (?:that|this) (?:\||(?=(?:we|they|i|he|she|you|legal|the client|client|skip|drop|leave|exclude|remove|cut|keep|do|use|pull|focus|[a-z]+ (?:says|said|wants|needs|thinks)) ))`,
  String.raw`^ (?:(?:actually|wait|sorry|no)(?: \|)? )?(?:scratch|strike) that (?:and|then) `,
  String.raw`^ (?:actually|wait|sorry|hmm+|um+|erm)(?: \|)? no(?: \|)?(?: wait)? \|(?! (?:i|we) mean| (?:i|we) meant| meaning| rather| that is)`,
  String.raw`^ no(?: \|)? wait \|(?! (?:i|we) mean| (?:i|we) meant| meaning| rather| that is)`,
].join('|'));
// An order to leave something out whose "out" or "off" follows its object ("Leave the forums out"; "keep the crypto angle out of the report"), not an
// idiom ("keep an eye out"), which a sentence that takes it back may follow (see retracted). Matched on a clause's words.
const SPLIT_ORDER = / (?:leave|keep|take|strip|cut) (?:(?!(?:eye|eyes|tab|tabs|lookout|watch|track) )[a-z0-9'-]+ ){1,10}(?:out|off|aside) /;
// The verbs that open a question proposing to leave something out, which a "no" turns down (see the answers in parseDoctrine).
const PROPOSED_CUTS = new Set(['drop', 'skip', 'exclude', 'omit', 'remove', 'cut', 'ditch', 'scrap', 'bin', 'lose', 'kill', 'ignore', 'leave', 'axe', 'delete', 'strip',
  'forget', 'descope', 'nix', 'park', 'shelve']);
// What a "no" or "nothing" after a comma reports rather than leaves out ("no change to the registry pulls"; "nothing new on the election outlook"), the
// praise that opens a remark on work done ("loved the election outlook") and the statuses of work ("the registry pulls - done") (see reportPiece).
const REPORTED_NOUNS = new Set(['hits', 'hit', 'matches', 'match', 'flags', 'findings', 'results', 'red', 'change', 'changes', 'surprises', 'surprise', 'new', 'gaps', 'gap',
  'updates', 'update', 'movement', 'activity', 'news']);
const PRAISE_OPENERS = new Set(['loved', 'liked', 'enjoyed', 'appreciated', 'thanks', 'thank', 'kudos', 'great', 'nice', 'lovely', 'brilliant', 'excellent', 'superb']);
const STATUS_WORDS = new Set(['done', 'complete', 'completed', 'finished', 'sent', 'delivered', 'pending', 'ongoing', 'underway', 'clean', 'clear', 'ok', 'okay', 'fine',
  'closed', 'filed', 'received', 'approved', 'submitted', 'started']);
// An overruling of what someone wanted ("the CEO overruled him"; "the partner vetoed that"), and the words before one that make it no overruling of an
// earlier sentence (see retracted).
const OVERRULED = / (?:overruled|overrode|overridden|overrides|overrule|vetoed|vetoes|countermanded) (?:him|her|them|it|that|this|those|the (?:idea|request|decision|suggestion|proposal|call|plan)) /;
const OVERRULE_LEADS = new Set(['tried', 'try', 'tries', 'wanted', 'want', 'wants', 'asked', 'asks', 'suggested', 'proposed', 'requested', 'said', 'says', 'veto', 'vetoed', 'not',
  'no', 'never', 'drop', 'skip', 'exclude', 'out', 'leave', 'cut']);
// Verbs of a view or a report after the client or the team, which open a clause of their own after a comma ('..., client reckons it's all bots').
const OPINION_VERBS = new Set(['reckons', 'thinks', 'says', 'feels', 'believes', 'figures', 'knows', 'considers', 'argues', 'insists', 'notes', 'mentions', 'suspects', 'doubts',
  'worries', 'prefers', 'finds', 'reckoned', 'thought', 'said', 'felt', 'believed', 'figured', 'knew', 'considered', 'argued', 'insisted', 'noted', 'mentioned', 'suspected']);
// What opens the view itself ("reckons it's all bitter ex-employees", "says that", "thinks the forums are biased").
const OPINION_FOLLOWERS = new Set(['that', 'it', 'they', 'there', 'we', 'he', 'she', 'i', 'you', 'this', 'these', 'those', 'the', 'all', 'most', 'nothing', 'everything',
  'none', 'no', 'half', 'some', 'its', 'their', 'our']);
// The helper a request is passed on to, between "tell" or "ask" and "to": "tell them to", "ask the subcontractor in Tallinn to", "ask Priya's
// translators to" (see helperRequest).
const HELPER_OBJECT = /^(?:them|him|her|(?:(?:the|our|your|my|[a-z]+) )?(?:[a-z]+ ){0,3}?(?:vendor|vendors|subcontractor|subcontractors|contractor|contractors|translator|translators|freelancer|freelancers|stringer|stringers|fixer|fixers|shift|interns?|agency|partners?|colleagues|consultants?|crew|desk|team|analysts?|researchers?)(?: in [a-z]+)?)$/;
// The use someone on the asking side wants something for, which takes back only the sentence just before (see RETRACT_LATER).
const NEEDED_FOR = / (?:legal|the client|client|they|we|compliance|the team) (?:needs?|wants?) (?:it|them|those) (?:for|after) /;
const EARLIER_REPORTS = new Set(['said', 'told', 'asked', 'wrote', 'mentioned', 'requested', 'wanted', 'instructed', 'emailed', 'messaged', 'texted', 'asking', 'suggested',
  'note', 'message', 'email', 'msg', 'earlier', 'yesterday', 'previously', 'before', 'originally', 'initially', 'last', 'original']);
// Verbs that date what a relative clause qualifies ("that predates the 2015 reform"). Compared as written.
const DATING_VERBS = new Set(['predates', 'predate', 'predated', 'postdates', 'postdate', 'antedates', 'precedes', 'preceded', 'dates', 'dated', 'older', 'newer']);
// Fields of a form that hold logistics, not material (see admissible). Compared as written.
const LOGISTICS_FIELDS = new Set(['travel', 'logistics', 'transport', 'transportation', 'accommodation', 'lodging', 'hotel', 'hotels', 'interpreter', 'interpreters',
  'translator', 'translators', 'escort', 'vehicle', 'vehicles', 'car', 'cars', 'driver', 'drivers', 'visa', 'visas', 'budget', 'expenses', 'costs', 'schedule', 'meetings',
  'fieldwork', 'equipment', 'kit']);
// Words that name no subject, which a text typed without capitals does not take for a name (see caseless in parseDoctrine): words of reference,
// time, amount, purpose and the work itself. Compared as written.
const CASELESS_STOPS = new Set(['this', 'that', 'these', 'those', 'our', 'my', 'your', 'their', 'its', 'his', 'her', 'them', 'us', 'me', 'you', 'him', 'it', 'a', 'an',
  'all', 'any', 'each', 'every', 'both', 'either', 'neither', 'some', 'other', 'others', 'rest', 'whole', 'entire', 'first', 'second', 'third', 'last', 'next',
  'previous', 'now', 'today', 'tonight', 'tomorrow', 'moment', 'time', 'being', 'once', 'week', 'weeks', 'month', 'months', 'quarter', 'year', 'years', 'day', 'days',
  'round', 'phase', 'stage', 'job', 'engagement', 'mandate', 'brief', 'mission', 'task', 'tasking', 'work', 'review', 'purpose', 'purposes', 'reference', 'context',
  'background', 'information', 'info', 'internal', 'external', 'use', 'record', 'records', 'verification', 'legal', 'reason', 'reasons', 'safety', 'security', 'privacy',
  'budget', 'cost', 'costs', 'client', 'clients', 'team', 'everyone', 'everybody', 'anyone', 'someone', 'nobody', 'here', 'there', 'in', 'on', 'at', 'of', 'to', 'by',
  'with', 'from', 'about', 'as', 'if', 'or', 'but', 'not', 'no', 'just', 'only', 'alone', 'also', 'too', 'very', 'more', 'less', 'most', 'least', 'main', 'core', 'key',
  'new', 'old', 'same', 'different', 'local', 'foreign', 'domestic', 'public', 'private', 'is', 'are', 'was', 'be', 'do', 'does', 'did', 'have', 'has', 'had', 'will',
  'would', 'can', 'could', 'should', 'must', 'may', 'might', 'need', 'needs', 'want', 'wants', 'please', 'pls', 'case', 'matter', 'project', 'deal']);
// The labels of an email's or a memo's header lines, and those of them whose values name people, addresses or times (see addressLines).
// Compared as written, a label of two words joined by a space ("reply to").
const HEADER_LABELS = new Set(['from', 'to', 'cc', 'bcc', 'cco', 'sent', 'date', 'subject', 're', 'reply to', 'von', 'de', 'para', 'enviado', 'envoye', 'gesendet', 'datum',
  'fecha', 'objet', 'asunto', 'betreff']);
const ADDRESS_LABELS = new Set(['from', 'to', 'cc', 'bcc', 'cco', 'sent', 'date', 'reply to', 'von', 'de', 'para', 'enviado', 'envoye', 'gesendet', 'datum', 'fecha']);
// Others a pronoun may stand for, which keep "they don't want" from being the client's (see antecedentTasker). Compared as written.
const THIRD_PARTIES = new Set(['minister', 'ministers', 'ministry', 'government', 'governments', 'regulator', 'regulators', 'authorities', 'authority', 'police', 'army',
  'military', 'rebels', 'cartel', 'gang', 'company', 'companies', 'firm', 'competitor', 'competitors', 'vendor', 'vendors', 'auditors', 'auditor', 'bank', 'banks', 'court',
  'judge', 'prosecutor', 'prosecutors', 'journalists', 'press', 'opposition', 'officials', 'official', 'embassy', 'agency', 'suppliers', 'supplier', 'counterparty',
  'counterparties', 'target', 'subject', 'subjects', 'insurer', 'insurers', 'lenders', 'lender', 'investors', 'shareholders', 'owners', 'directors', 'staff', 'employees',
  'workers', 'residents', 'locals', 'villagers', 'protesters', 'activists', 'union', 'unions', 'party', 'parties', 'junta', 'president', 'mayor', 'council', 'board']);
// The taskers that are documents, not people (see anaphor). Compared as stemmed.
const DOCUMENT_TASKERS = new Set(['brief', 'tasking', 'rfi', 'ticket', 'instruction', 'sop', 'scope']);
// Verbs of what the team or the client decided or asked for, before "to" and the request (see opensInstruction). Compared as written.
const DECIDING = new Set(['agreed', 'decided', 'asked', 'wants', 'wanted', 'requested', 'chose', 'opted', 'prefers', 'preferred', 'instructed', 'needs', 'agree', 'decide',
  // ("the client said to drop the officer profiles altogether"; "legal told us to remove the section".)
  'said', 'says', 'told']);
// The heads of a label that names a list (see preambleLabel), and the exclusions it may hold, compared as written ("will NOT be covering";
// "to leave out"; "must not be used"; "are out of scope").
const PREAMBLE_HEADS = new Set(['items', 'item', 'things', 'topics', 'areas', 'workstreams', 'workstream', 'streams', 'elements', 'parts', 'sections', 'sources', 'angles',
  // (One of them: "here's the part we can drop:"; "the one thing I don't want in there:".)
  'part', 'bit', 'piece', 'section', 'thing', 'element', 'aspect', 'area', 'topic', 'angle', 'source', 'line', 'task', 'check',
  'subjects', 'categories', 'aspects', 'matters', 'issues', 'points', 'lines', 'what', 'tasks', 'pieces', 'datasets', 'materials', 'products', 'checks', 'avenues',
  'channels', 'platforms', 'outlets', 'sites', 'kinds', 'types']);
const PREAMBLE_EXCLUSION = new RegExp(String.raw`\b(?:(?:leave|leaving|left|keep|keeping|kept) (?:\w+ )?out|leave aside|set aside|exclud(?:e|ed|ing)|omit(?:ted|ting)?|drop(?:ped|ping)?|`
  + String.raw`skip(?:ped|ping)?|ignor(?:e|ed|ing)|remov(?:e|ed|ing)|cut|axe|out of scope|off the table|off limits|not in scope|(?:steer|stay|keep) (?:well )?clear of|stay away from|avoid(?:ed|ing)?|`
  + String.raw`(?:don t|do not|doesn t|does not|didn t|did not) want|`
  + String.raw`(?:(?:won t|wont|will not|shall not|must not|should not|cannot|can t|are not to|is not to|not to|didn t|did not|don t|do not|doesn t|does not) (?:be )?|not (?:be )?)`
  + String.raw`(?:cover|covering|covered|include|including|included|use|using|used|touch|touching|touched|pursue|pursued|pursuing|need|needed|required|collect|collecting|do|doing|`
  + String.raw`look(?:ed|ing)? (?:at|into)|examin(?:e|ed|ing)|consider(?:ed|ing)?|rel(?:y|ied) on))\b`, 'g');
// Words for the product or the stage of the work a list is left out of, after its label (see introduces). Compared as written.
const INTRODUCED_PLACES = new Set(['phase', 'project', 'engagement', 'job', 'case', 'screening', 'research', 'work', 'stage', 'round', 'our', 'your', 'my', 'please',
  'pls', 'entirely', 'altogether', 'completely']);
const LIST_INTRODUCERS = new Set(['the', 'following', 'these', 'those', 'this', 'altogether', 'entirely', 'completely', 'source', 'item', 'list', 'kind', 'type', 'outlet', 'site', 'category', 'of',
  'any', 'all', 'anything', 'from', 'below', 'listed', 'data', 'use', 'include', 'pull', 'cite', 'rely', 'on', 'consult', 'touch', 'search', 'need', 'want',
  'require']);
const TERM_WORDS = phoneticIndex(SPEC.capabilities.flatMap(capability => capability.terms.flatMap(item => tokens(item.term))));
// English words that a correction would otherwise turn into doctrine ("warming", "influenza"). Built offline from a
// dictionary by scripts/gridlock-real-words.ts.
const REAL_WORDS = new Set((realWords as { words: string[] }).words);
// How far a few heuristics look around a phrase: an object read whole, a held verb, "not ... either", "drop ... here". A negation's own
// span is not counted in words; it runs to the end of its clause (see clauseEnd in parseDoctrine).
const LOOKAROUND = 8;

/** Whether a word is someone who asks or a document that carries the request (see TASKERS). */
// Verbs of having, holding or having done something, after "already" in a statement of what the team or someone else already
// has ("we already have the ownership charts"; "the desk already tracks coverage"; "compliance has those already"). Compared as
// written.
const HELD_VERBS = new Set(['have', 'has', 'had', 'got', 'gotten', 'hold', 'holds', 'held', 'own', 'owns', 'cover', 'covers', 'covered', 'pull', 'pulled', 'collect',
  'collected', 'received', 'obtained', 'compiled', 'mapped', 'done', 'did', 'know', 'knows', 'knew', 'track', 'tracks', 'tracked', 'monitor', 'monitors',
  'monitored', 'watch', 'watches', 'watched', 'handle', 'handles', 'handled', 'bought', 'purchased', 'reviewed', 'checked', 'verified', 'captured', 'gathered',
  'sourced', 'included', 'provided', 'supplied', 'shared', 'sent', 'quoted', 'used', 'analysed', 'analyzed', 'assessed', 'scraped', 'archived', 'read', 'run',
  'runs', 'ran', 'conceded', 'reported', 'published', 'flagged', 'logged', 'documented', 'pulls', 'gets', 'get', 'see', 'sees', 'saw', 'subscribes', 'subscribed',
  'receives', 'commissioned', 'written', 'wrote', 'chased', 'completed', 'made', 'make', 'pays', 'paid',
  // ("We have already met the leadership team twice.")
  'met', 'interviewed', 'spoken', 'visited', 'profiled', 'vetted', 'screened', 'investigated', 'researched', 'examined', 'traced', 'contacted']);
// Words a passive statement of coverage ends on after "already" ("both are already covered in our annex"). Compared as written.
const HELD_STATES = new Set(['covered', 'known', 'done', 'handled', 'included', 'sorted', 'captured', 'mapped', 'pulled', 'collected', 'documented']);
// What the team or the client did themselves, told in the past ("the client completed a full KYB in June"; see statedWords). Not "pulled" or "dropped",
// which may take something out. Compared as written.
const COMPLETED = new Set(['completed', 'finished', 'conducted', 'commissioned', 'obtained', 'compiled', 'screened', 'produced', 'prepared', 'ran', 'did']);
// Those who may already do a piece of the work for the client (see statedWords). Compared as written.
const COVERERS = new Set(['agency', 'agencies', 'vendor', 'vendors', 'firm', 'firms', 'consultancy', 'consultants', 'consultant', 'advisers', 'advisors', 'adviser', 'advisor',
  'auditors', 'auditor', 'lawyers', 'unit', 'department', 'office', 'provider', 'providers', 'contractor', 'contractors', 'subcontractor', 'subcontractors', 'insurer',
  'insurers', 'broker', 'brokers', 'bank', 'banks', 'partner', 'partners', 'service', 'shop', 'outfit', 'specialists', 'investigators']);
// Words of an exception, which make a list after a label more than a list of what is left out ("Not needed: blogs or forums, with
// the exception of the company's own investor briefings"). Compared as written.
const EXCEPTIONS = new Set(['exception', 'apart', 'bar', 'barring', 'beyond', 'besides', 'save', 'aside', 'excepting', 'except', 'other', 'unless', 'outside',
  'excluding', 'but']);
// Words of an aside that says what is wanted instead ("(the actual supplier companies instead)"). Compared as written.
const WANTED_MARKS = new Set(['instead', 'mainly', 'only', 'just', 'rather', 'please', 'pls', 'primarily', 'mostly', 'especially', 'focus', 'priority', 'preferably',
  'ideally', 'important', 'needed', 'wanted', 'yes', 'enough', 'fine', 'better', 'priorities', 'key', 'crucial', 'essential']);
// The parts of a product that "cut", "take out" or "strip out" leave out ("cut the section on regional political dynamics"). Compared
// as written.
const SECTION_NOUNS = new Set(['section', 'sections', 'part', 'parts', 'bit', 'bits', 'piece', 'chapter', 'chapters', 'paragraph', 'paragraphs', 'annex', 'appendix',
  'outlook', 'outlooks', 'forecast', 'forecasts', 'projection', 'projections',
  'angle', 'stuff', 'material', 'background', 'commentary', 'coverage', 'side', 'bios', 'bio', 'biographies', 'profiles', 'analysis', 'discussion', 'overview',
  'timeline', 'digest', 'roundup', 'colour', 'color', 'element', 'elements', 'portion', 'segment', 'strand', 'workstream', 'focus', 'context', 'reporting', 'review',
  'assessment', 'summary', 'narrative', 'narratives', 'speculation']);
// Words of an edit that shortens or cleans rather than leaves a kind of material out ("cut the repetitive bits"; "strip out the
// noise"). Compared as written.
const QUALITY_WORDS = new Set(['repetitive', 'irrelevant', 'redundant', 'duplicate', 'duplicates', 'unnecessary', 'extraneous', 'filler', 'boilerplate', 'noise', 'fluff',
  'waffle', 'jargon', 'padding', 'typos', 'junk', 'spam', 'stale', 'outdated', 'repetition', 'repeats', 'clutter', 'formatting', 'tone', 'length', 'wordiness']);
// The words of those that filter the material itself, rather than dismiss a topic as noise ("leave out duplicate bank records", while "minus
// the political noise" leaves the politics out). Compared as written.
const QUALITY_FILTERS = new Set(['duplicate', 'duplicates', 'duplicated', 'redundant', 'repetitive', 'repetition', 'repeats', 'typos', 'formatting', 'wordiness']);
// What an opening negation discards when it is a line of thought, not a kind of source ("ditch the idea that ..."). Compared as written.
const IDEAS = new Set(['idea', 'ideas', 'assumption', 'assumptions', 'notion', 'theory', 'theories', 'belief', 'premise', 'hypothesis', 'thought', 'thoughts',
  'impression', 'narrative', 'claim', 'claims', 'story', 'line', 'rumour', 'rumor', 'myth', 'suggestion', 'speculation', 'rumours', 'rumors', 'beliefs', 'narratives',
  'stories', 'myths', 'suggestions', 'notions', 'premises', 'hypotheses', 'impressions']);
// A price that "drop" or "cut" lowers, when it is all that its object names ("Tell them to drop the price, not the scope"; "cut the price by 10%"),
// unlike "drop the price data" or "drop the share price". Compared as written.
const PRICE_ONLY = new Set(['price', 'prices']);
const PRICE_TAILS = new Set(['by', 'to', 'further', 'slightly', 'again', 'a', 'below', 'under', 'down', 'if']);
// Heads of what may befall the work or the client, which are no material for it: what follows them is no topic left out ("We don't need another
// delay on the registry filings"; "What legal don't want is a repeat of the Telegram leak"; "We can do without the drama on the forums"). Compared
// as written.
const EVENT_HEADS = new Set(['delay', 'delays', 'repeat', 'repeats', 'drama', 'surprise', 'surprises', 'fuss', 'hassle', 'hassles', 'mess', 'headache', 'headaches',
  'trouble', 'mistake', 'mistakes', 'error', 'errors', 'mixup', 'confusion', 'backlog', 'holdup', 'bottleneck', 'bottlenecks', 'embarrassment', 'fiasco', 'glitch',
  'glitches', 'outage', 'outages', 'overrun', 'overruns', 'distraction', 'distractions', 'nightmare', 'typo', 'typos', 'misspelling', 'misspellings']);
// A verdict on having left something out, which makes the sentence no request ("Not bothering with the forums was a mistake last time"; "Not
// including the forums would be a mistake"; "Skipping the registry cost us the Halden case"). Compared as written.
const VERDICTS = new Set(['mistake', 'mistakes', 'error', 'blunder', 'misstep', 'oversight', 'risky', 'risk', 'dangerous', 'unwise', 'wrong', 'bad', 'foolish',
  'careless', 'reckless', 'costly', 'problem', 'gap', 'hole', 'weakness', 'flaw', 'regret', 'shame', 'pity', 'disaster', 'failure', 'naive', 'shortsighted']);
const VERDICT_VERBS = new Set(['cost', 'costs', 'backfired', 'backfires', 'hurt', 'hurts', 'burned', 'burnt']);
// Who, outside the team, may be wanted not to do something (see the wish for someone doing it): "I don't want the client reading about this in the
// news first"; "we don't want the police getting involved". Compared as written.
const OUTSIDERS = new Set(['client', 'clients', 'customer', 'customers', 'board', 'regulator', 'regulators', 'press', 'media', 'journalists', 'journalist', 'reporters',
  'reporter', 'police', 'authorities', 'government', 'minister', 'ministry', 'target', 'targets', 'company', 'bank', 'banks', 'lawyers', 'competitors', 'rivals',
  'public', 'family', 'ceo', 'cfo', 'management', 'investors', 'counterparty', 'seller', 'buyer', 'auditors', 'insurers', 'lenders', 'shareholders', 'directors',
  'founders', 'owner', 'owners', 'him', 'her']);
// Words that end in "-ing" and name a thing, not what someone does ("the bank funding records"; "the company filing history"). Compared as written.
const ING_NOUNS = new Set(['monitoring', 'tracking', 'screening', 'banking', 'trading', 'funding', 'filing', 'filings', 'reporting', 'sourcing', 'mapping', 'profiling',
  'vetting', 'smuggling', 'trafficking', 'polling', 'pricing', 'lending', 'shipping', 'mining', 'briefing', 'briefings', 'listing', 'listings', 'onboarding', 'training',
  'marketing', 'recording', 'recordings', 'sampling', 'scoring', 'rating', 'ratings', 'ranking', 'rankings', 'billing', 'invoicing', 'accounting', 'licensing', 'hearing',
  'hearings', 'meeting', 'meetings', 'building', 'buildings', 'housing', 'holding', 'holdings', 'dealing', 'dealings', 'earnings', 'savings', 'proceedings', 'findings',
  'offering', 'offerings', 'spending', 'borrowing', 'lobbying', 'branding', 'staffing', 'outsourcing', 'thing', 'things', 'nothing', 'something', 'anything', 'everything']);
// What may follow such a doing ("reading about this"; "getting involved"; "picking this up"; "noticing the search").
const ING_FOLLOWERS = new Set(['about', 'on', 'up', 'in', 'into', 'out', 'around', 'over', 'through', 'off', 'away', 'back', 'down', 'involved', 'wind', 'hold', 'ahead', 'the', 'a', 'an',
  'this', 'that', 'it', 'them', 'him', 'her', 'us', 'our', 'their', 'its', 'his', 'any', 'anything', 'something', 'what', 'why', 'how', 'where', 'when', 'to', 'with',
  'from', 'for', 'before', 'after', 'first', 'too', 'again', 'everything']);
// Verbs of leaving something out that someone may be let do (see conductAt): "don't let anyone turn off the live AIS feed". Compared as written.
const LETTING_OUT = new Set(['turn', 'switch', 'drop', 'skip', 'remove', 'cut', 'delete', 'kill', 'stop', 'scrap', 'ditch', 'bin', 'axe', 'exclude', 'omit', 'ignore', 'strip',
  'shut', 'disable', 'deactivate', 'untick', 'uncheck', 'deselect', 'pause', 'cancel', 'lose']);
// Who may be wanted to do something themselves ("I don't want anyone contacting their staff"). Compared as written.
const DOERS = new Set(['us', 'me', 'you', 'u', 'anyone', 'anybody', 'someone', 'somebody', 'them', 'people', 'staff']);
// Prepositions that join a noun phrase's head to what follows it ("translation of the police reports"). Compared as written.
const OBJECT_PREPOSITIONS = new Set(['of', 'over', 'in', 'on', 'for', 'about', 'with', 'from', 'between', 'among', 'regarding', 'concerning', 'around', 'into', 'to',
  'across', 'within', 'behind']);
// Heads that name a kind of content, so what they are of is what is left out ("coverage of the elections is not needed"). Compared
// as written.
const CONTENT_HEADS = new Set(['anything', 'everything', 'all', 'something', 'whatever', 'gossip', 'rumours', 'rumors', 'takes', 'opinions', 'posts', 'content',
  'analysis', 'analyses', 'coverage', 'assessment', 'assessments', 'research', 'reporting', 'background', 'overview', 'review', 'data',
  'records', 'details', 'information', 'intel', 'intelligence', 'material', 'materials', 'monitoring', 'tracking', 'profiles', 'profile', 'history', 'discussion',
  'commentary', 'sweep', 'scan', 'angle', 'side', 'stuff', 'section', 'sections', 'part', 'parts', 'bits', 'picture', 'context', 'implications', 'impact',
  'dimension', 'aspect', 'aspects', 'links', 'ties', 'connections', 'exposure', 'footprint', 'mapping', 'dive', 'study', 'studies', 'literature', 'sources',
  'questions', 'issues', 'chapter', 'piece', 'element', 'elements', 'look', 'investigation', 'digest', 'roundup', 'timeline', 'chatter', 'updates', 'bios', 'bio',
  'biographies', 'biography', 'list', 'lists', 'rundown', 'breakdown', 'map', 'maps', 'chart', 'charts', 'numbers', 'figures', 'statistics', 'stats', 'metrics', 'trends',
  'moves', 'movements', 'flows', 'activity', 'activities', 'operations', 'holdings', 'structure', 'structures', 'network', 'networks', 'accounts', 'filings', 'reports',
  'records', 'documents', 'files', 'footage', 'imagery', 'photos', 'videos', 'transcripts', 'logs', 'feeds', 'channels', 'pages', 'profiles']);
// Times that make a head a matter of timing ("weekend coverage of the border clashes is not required"). Compared as written.
const TIME_HEADS = new Set(['weekend', 'weekends', 'overnight', 'daily', 'hourly', 'weekly', 'monthly', 'nightly', 'morning', 'evening', 'routine', 'regular',
  'quarterly', 'annual', 'yearly', 'early', 'late']);
// Present tenses that, after a subject of their own, start a new clause ("the ship now docks Thursday"). Compared as written.
// (And what a scope or a brief holds: "skip the forums, the scope covers registry and litigation"; "..., the client needs the court records".)
const PRESENT_VERBS = new Set(['goes', 'comes', 'docks', 'seems', 'remains', 'stays', 'arrives', 'departs', 'happens', 'belongs', 'applies', 'sails', 'covers', 'includes',
  'contains', 'spans', 'requires', 'needs', 'focuses', 'concentrates', 'handles', 'matters']);
// Present tenses that are as often nouns, which start a new clause only with a particle or a time after them ("the election tally
// wraps up tonight"; not "think-tank takes"). Compared as written.
const PARTICLE_VERBS = new Set(['wraps', 'winds', 'kicks', 'closes', 'opens', 'ends', 'starts', 'shuts', 'takes', 'runs', 'heads']);
// Adverbs before a verb in the past tense ("the minister just resigned"). Compared as written.
const PAST_ADVERBS = new Set(['just', 'already', 'now', 'recently', 'reportedly', 'apparently', 'also', 'then', 'quietly', 'suddenly', 'finally', 'officially',
  'allegedly', 'have', 'has', 'had', 've', 'never']);
// Times after a verb ("the ship now docks Thursday"; "wraps up tonight"). Compared as written.
const TIME_WORDS = new Set(['yesterday', 'today', 'tonight', 'tomorrow', 'overnight', 'this', 'last', 'next', 'on', 'monday', 'tuesday', 'wednesday', 'thursday',
  'friday', 'saturday', 'sunday', 'earlier', 'late', 'early', 'again', 'soon']);
// Auxiliaries written with "n't" ("isn't", "won't"), which read as the auxiliary and "t". Compared as written.
const NEGATED_AUXILIARIES = new Set(['isn', 'aren', 'wasn', 'weren', 'won', 'doesn', 'didn', 'hasn', 'haven', 'hadn', 'couldn', 'shouldn', 'wouldn', 'can']);
// People something is sent to ("drop the client a summary"; "drop them an email"). Compared as written.
const RECIPIENTS = new Set(['them', 'him', 'her', 'me', 'us', 'you', 'client', 'clients', 'desk', 'team', 'editor', 'boss', 'lead', 'liaison', 'colleagues', 'partner',
  'partners', 'requester', 'analyst', 'analysts', 'officer', 'manager', 'everyone', 'folks', 'ops', 'operations', 'management', 'leadership', 'hq', 'headquarters']);
// Words that say what is left out is stale or unverified, a style, a name or a handling rule, not a kind of material ("stale market
// data"; "acronyms in the vessel reports"; "the victims' names in the police summary"). Compared as written.
const STALE_WORDS = new Set(['stale', 'outdated', 'obsolete', 'superseded', 'unverified', 'unconfirmed', 'unsourced']);
const STYLE_WORDS = new Set(['jargon', 'acronyms', 'acronym', 'abbreviations', 'slang', 'emojis', 'emoji', 'honorifics', 'footnotes', 'formatting', 'typos', 'tone',
  'adjectives', 'caveats', 'disclaimers', 'disclaimer', 'hyperbole', 'passive', 'bullet', 'bullets', 'headings', 'capitals', 'logo', 'logos', 'branding', 'letterhead',
  // ("Do not use the word 'cartel' in the report".)
  'word', 'words', 'phrase', 'phrases', 'wording', 'expression', 'expressions', 'terminology', 'euphemism', 'euphemisms', 'label', 'labels']);
// The second halves of compound modifiers, written with a hyphen that splits them ("census-based"; "state-owned"). Compared as written.
const COMPOUND_MODIFIERS = new Set(['based', 'related', 'linked', 'led', 'backed', 'owned', 'funded', 'controlled', 'run', 'level', 'wide', 'specific', 'focused', 'driven',
  'affiliated', 'aligned', 'sponsored', 'connected']);
// Words of courtesy that may stand alone in a piece before a request ("Por favor, the regulatory part is off the table"). Compared as written.
const COURTESY = new Set(['please', 'pls', 'plz', 'por', 'favor', 'favour', 'kindly', 'hi', 'hello', 'hey', 'ok', 'okay', 'so', 'also', 'and', 'btw', 'fyi', 'note',
  'thanks', 'thank', 'you', 'cheers', 'right', 'alright', 'well', 'bitte', 's', 'il', 'vous', 'plait', 'dear', 'team', 'all']);
// Pieces of the work that "cut", "kill" or "bin" may leave out, as they leave out a section ("Kill the forum sweep"). Compared as written.
const WORK_HEADS = new Set(['sweep', 'sweeps', 'analysis', 'monitoring', 'tracking', 'workstream', 'workstreams', 'alerts', 'feed', 'feeds', 'search', 'searches', 'trawl',
  'crawl', 'scrape', 'scraping', 'scan', 'scans', 'angle', 'piece', 'stuff', 'material', 'coverage', 'screening', 'check', 'checks', 'angles', 'tracing', 'mapping', 'tracker',
  'trackers', 'profiling', 'lookups', 'pulls']);
// Words of something already done or found, around "nothing on" (see admissible). Compared as written.
const SEARCHED = new Set(['checked', 'searched', 'looked', 'ran', 'run', 'screened', 'found', 'pulled', 'reviewed', 'trawled', 'scanned', 'queried', 'combed', 'went']);
const FINDING_WORDS = new Set(['yet', 'found', 'surfaced', 'came', 'turned', 'showed', 'shows', 'returned', 'far', 'available', 'exists', 'exist', 'whatsoever', 'matches',
  'match', 'mentions', 'mention', 'lists', 'links', 'link', 'points', 'suggests', 'indicates', 'confirms', 'connects', 'ties', 'appears', 'appear', 'comes', 'turns',
  'popped', 'pops', 'stands', 'says', 'said', 'shows', 'helps', 'works', 'fits', 'adds']);
// Words that make "call" a noun before it ("port calls"; "earnings call"). Compared as written.
const CALL_PARTNERS = new Set(['port', 'conference', 'phone', 'earnings', 'video', 'sales', 'margin', 'cold', 'roll', 'judgment', 'judgement', 'close', 'investor', 'analyst',
  'zoom', 'teams', 'kickoff', 'status', 'update', 'weekly', 'daily', 'board', 'site', 'courtesy', 'cash', 'capital', 'policy', 'tough', 'last', 'first', 'final', 'radio',
  'distress', 'emergency', 'police', '911', 'hotline', 'client', 'team', 'our', 'the', 'a', 'that', 'this', 'your', 'my', 'their', 'his', 'her', 'its', 'second', 'third',
  'next', 'another', 'follow', 'quick', 'short', 'long', 'brief', 'late', 'early', 'morning', 'evening', 'catch',
  // ("Following Tuesday's call, ...": a meeting on a day.)
  'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'yesterday', 'today', 'scoping', 'planning', 'steering', 'budget']);
/** Whether the word at `at` is the "think" of "think tank", which is no verb. */
const thinkTank = (list: readonly string[], at: number) => ['think', 'thinks'].includes(list[at] ?? '') && ['tank', 'tanks'].includes(list[at + 1] ?? '');
// Personal details a product may be kept clear of, as names are ("Leave the director's home address off the dossier"). Compared as written.
const PERSONAL_DETAILS = new Set(['address', 'addresses', 'phone', 'phones', 'mobile', 'mobiles', 'email', 'emails', 'dob', 'birthdate', 'birthdates', 'passport',
  'passports', 'signature', 'signatures', 'ssn', 'nin']);
const NAME_WORDS = new Set(['name', 'names', 'surname', 'surnames', 'identity', 'identities', 'initials', 'codename', 'codenames']);
// The kinds of material about a person that make a director named before them a person, not a register's entry ("director profiles"). Compared as
// written.
const PERSON_HEADS = new Set(['profile', 'profiles', 'bio', 'bios', 'biography', 'biographies', 'cv', 'cvs', 'resume', 'resumes', 'background', 'backgrounds', 'interviews',
  'headshots', 'photos']);
// Pictures of people, kept out of a product like names ("without photos of the personnel in the report"), and words that make it a matter of
// privacy ("privacy reasons"). Compared as written.
const PHOTO_WORDS = new Set(['photos', 'photo', 'photographs', 'pictures', 'picture', 'images', 'headshots', 'faces', 'portraits', 'mugshots', 'screenshots', 'screenshot',
  'screengrabs', 'screengrab']);
// Words that make an aside a reason for leaving something out, not more of what is left out ("social media (privacy rules)"). Compared as written.
const REASON_WORDS = new Set(['privacy', 'gdpr', 'confidentiality', 'reasons', 'reason', 'sensitivity', 'liability', 'ethics', 'ethical', 'consent']);
const PRIVACY_WORDS = new Set(['privacy', 'gdpr', 'anonymise', 'anonymize', 'anonymised', 'anonymized', 'redact', 'redacted', 'redaction', 'pseudonymise', 'pseudonymize']);
// Documents and queries names may be kept out of. Compared as written.
const NAME_PLACES = new Set(['summary', 'report', 'brief', 'queries', 'query', 'search', 'searches', 'email', 'version', 'document', 'draft', 'notes', 'file', 'deck',
  'memo', 'writeup', 'annex', 'slides', 'output', 'product', 'deliverable', 'logs', 'ticket', 'chat']);
// Present or past tenses that are as often a noun or a base form ("the junta set new elections"; "the cartel shut down its channels";
// "the company quit the Russian market"): a verb of their own only before an object, a particle, a number or a time, or after an adverb
// (see newClause). Compared as written.
const AMBIGUOUS_PAST = new Set(['set', 'put', 'hit', 'cut', 'let', 'shut', 'quit', 'spread', 'split', 'cast']);
// Days and times a time limit names after "on", "at", "over" or "during" ("ignore the market data on public holidays"). Compared as
// written.
const HOLIDAYS = new Set(['holiday', 'holidays', 'weekend', 'weekends', 'sundays', 'saturdays', 'fridays', 'nights', 'evenings', 'mornings', 'weekdays']);
// Words that make "full", "complete", "entire" or "whole" a matter of how much, when the request asks for less after them ("don't pull
// the entire shareholder register, just the top 10 holders"; "no need for the full bank history, the last 12 months will do").
// Compared as written.
const PARTIAL = new Set(['just', 'only', 'last', 'top', 'enough', 'suffice', 'suffices', 'sufficient', 'do', 'highlights', 'headline', 'headlines', 'key', 'main',
  'recent', 'summary', 'gist', 'basics', 'overview', 'outline', 'snapshot', 'sample', 'subset', 'excerpt', 'excerpts']);
// Participles a time limit follows ("filings made after the 2021 restructuring"). Compared as written.
const DATED = new Set(['made', 'filed', 'dated', 'published', 'issued', 'posted', 'registered', 'created', 'signed', 'submitted', 'written', 'taken', 'recorded',
  'uploaded', 'released', 'sent', 'received', 'collected', 'reported', 'lodged', 'incorporated', 'founded', 'opened', 'closed', 'dissolved', 'acquired', 'added',
  'produced', 'captured', 'logged', 'archived', 'scraped', 'shared', 'circulated', 'aired', 'broadcast', 'printed']);
// Words that say what is left out is unreliable or of poor quality, a filter on it rather than a kind of material ("exclude
// low-confidence vessel positions"). Compared as written.
const UNRELIABLE = new Set(['unreliable', 'dubious', 'questionable', 'spurious', 'erroneous', 'inaccurate', 'implausible', 'blurry', 'unusable', 'corrupted', 'garbled',
  'incomplete', 'partial', 'doctored', 'manipulated', 'fabricated']);
// Days of the week, in a time limit ("from friday on"). Compared as written.
const DAYS = new Set(['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday', 'mon', 'tue', 'tues', 'wed', 'thu', 'thur', 'thurs', 'fri', 'sat', 'sun',
  'weekend']);
// Months, after "before" in a time limit ("positions from before 1 June"; "before June"). Compared as written.
const MONTHS = new Set(['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december', 'jan', 'feb', 'mar',
  'apr', 'jun', 'jul', 'aug', 'sep', 'sept', 'oct', 'nov', 'dec']);
// Places, whose avoidance is a rule of travel, not a kind of material ("steer clear of the main road"; "avoid the market district
// after dark"; "military zones are off limits"). Compared as written.
const PLACE_NOUNS = new Set(['district', 'districts', 'area', 'areas', 'region', 'regions', 'road', 'roads', 'zone', 'zones', 'neighbourhood', 'neighbourhoods',
  'neighborhood', 'neighborhoods', 'quarter', 'crossing', 'crossings', 'checkpoint', 'checkpoints', 'route', 'routes', 'highway', 'highways', 'suburb', 'suburbs',
  'township', 'townships', 'camp', 'camps', 'downtown', 'outskirts', 'compound', 'compounds', 'hotel', 'hotels', 'airport', 'streets', 'street', 'bazaar', 'slum',
  'slums', 'corridor', 'building', 'buildings', 'station', 'stations', 'office', 'offices', 'branch', 'branches', 'embassy', 'embassies', 'consulate', 'consulates',
  'barracks', 'base', 'bases', 'facility', 'facilities', 'premises', 'headquarters', 'hq', 'house', 'houses', 'home', 'homes', 'residence', 'residences', 'villa',
  'villas', 'flat', 'apartment', 'property', 'properties', 'perimeter', 'perimeters', 'gate', 'gates', 'entrance', 'entrances', 'fence', 'vicinity', 'surroundings',
  'grounds', 'environs', 'mansion', 'warehouse', 'warehouses', 'factory', 'factories', 'depot', 'depots', 'yard', 'yards']);
// People a field team keeps away from or does not follow: what such a rule names is someone to avoid, not a kind of material ("steer
// clear of the company's lawyers"; "don't follow or friend any of the company's staff on social media"). Compared as written.
const PEOPLE_HEADS = new Set(['lawyer', 'lawyers', 'attorney', 'attorneys', 'staff', 'employee', 'employees', 'family', 'relatives', 'relative', 'neighbours',
  'neighbors', 'journalists', 'reporters', 'locals', 'guards', 'officers', 'officials', 'subject', 'subjects', 'people', 'workers', 'colleagues', 'children', 'kids',
  'wife', 'husband', 'spouse', 'sons', 'daughters', 'him', 'her', 'them']);
// Verbs of following or befriending someone online, and what they follow besides people (see PEOPLE_HEADS; "don't follow their
// accounts"). Compared as written.
const FOLLOW_VERBS = new Set(['follow', 'following', 'friend', 'friending', 'befriend', 'befriending', 'add', 'adding']);
const FOLLOWED = new Set(['accounts', 'account', 'handles', 'handle', 'profiles', 'profile']);
// Heads of what someone has on a platform (see shapeOf). Compared as written.
const ONLINE_HEADS = new Set(['account', 'accounts', 'handle', 'handles', 'page', 'pages', 'post', 'posts']);
// Platforms and web pages someone may own (see shapeOf). Compared as written.
const PLATFORMS = new Set(['linkedin', 'facebook', 'twitter', 'instagram', 'tiktok', 'youtube', 'whatsapp', 'snapchat', 'vk', 'reddit', 'weibo', 'wechat', 'website',
  'websites', 'webpage', 'webpages', 'homepage', 'blog', 'blogs', 'substack']);
// Platforms "on" names after such a verb ("follow employees on social media"; "add them on LinkedIn"). Compared as written.
const SOCIAL_PLACES = new Set(['social', 'media', 'twitter', 'x', 'linkedin', 'instagram', 'facebook', 'tiktok', 'telegram', 'whatsapp', 'snapchat', 'vk', 'reddit']);
// Lists and schemes something may be excluded from, as a fact about it ("Chinese firms excluded from the entity list"). Compared as
// stemmed.
const LISTS = new Set(['list', 'lists', 'register', 'registry', 'index', 'scheme', 'programme', 'program', 'deal', 'agreement', 'talk', 'talks', 'market', 'tender',
  'swift', 'sanction', 'sanctions', 'coalition', 'alliance', 'union', 'bloc', 'exchange', 'auction', 'bidding', 'consortium', 'treaty', 'elections', 'election', 'vote']);
// Places someone may travel to, which a request not to go there keeps as a matter of logistics ("no need to come to our site"). Compared as written.
const TRAVEL_PLACES = new Set(['site', 'sites', 'office', 'offices', 'plant', 'plants', 'premises', 'warehouse', 'warehouses', 'port', 'mine', 'mines', 'factory', 'factories',
  'facility', 'facilities', 'hq', 'headquarters', 'yard', 'terminal', 'farm', 'farms', 'branch', 'mill', 'mills', 'shop', 'store', 'hotel', 'airport', 'meeting', 'city']);
// Heads of a label that names a piece of logistics or a task done on the material, not a kind of material ("military escort: not
// required"; "Translation of the police files: skip"). Compared as written.
const LOGISTICS_HEADS = new Set(['escort', 'escorts', 'visa', 'visas', 'fixer', 'fixers', 'driver', 'drivers', 'transport', 'accommodation', 'translation', 'translations',
  'transcription', 'recap', 'proofreading', 'formatting', 'copies', 'printouts', 'printing', 'invoice', 'translator', 'interpreter', 'interpreters', 'insurance',
  'permit', 'permits', 'accreditation', 'vaccination', 'vaccinations', 'clearance', 'briefing', 'debrief', 'sign', 'approval', 'logistics', 'opinion', 'rerun',
  // ("Police liaison: not needed"; "Company car: not needed"; "Call with the bank: not needed"; "Price quote: not needed"; "Police permission
  // for the drone flight isn't required"; "NDA with the company: not required".)
  'liaison', 'liaisons', 'car', 'cars', 'vehicle', 'vehicles', 'call', 'calls', 'quote', 'quotes', 'travel', 'nda', 'ndas', 'meeting', 'meetings',
  'permission', 'permissions', 'signoff', 'approvals', 'escorting', 'visit', 'visits', 'trip', 'trips']);
/**
 * Whether words[from, to) name a piece of logistics (see LOGISTICS_HEADS), but not a port call or call records, which are data ("No need for:
 * vessel tracking, port calls").
 */
function logistics(words: readonly string[], from: number, end: number): boolean {
  // (Read over at most 200 words, longer than any clause of a real request, so a run of thousands of words stays linear.)
  const to = Math.min(end, from + LONG_CLAUSE);
  // ("no need security officer to come with us": someone to go along.)
  const along = words.slice(from, Math.min(words.length, to + 6)).some((word, offset, list) => word === 'to' && ['come', 'go', 'accompany', 'escort', 'travel', 'join', 'drive', 'ride'].includes(list[offset + 1] ?? '')
    && ['us', 'me', 'you', 'them', 'the', 'with'].includes(list[offset + 2] ?? '') && offset <= to - from + 1);
  if (along) return true;
  // ("no need to come to our site"; "no need to book flight for me": travel. "no money upfront, we invoice end of month"; "no need for a local bank
  // account, we pay from Panama": billing.)
  const near = words.slice(from, Math.min(words.length, to + 8));
  if (near.some((word, offset, list) => (['come', 'go', 'travel', 'fly', 'drive', 'commute'].includes(word) && list[offset + 1] === 'to'
      && TRAVEL_PLACES.has((['our', 'the', 'their', 'your', 'this', 'that', 'a'].includes(list[offset + 2] ?? '') ? list[offset + 3] : list[offset + 2]) ?? ''))
    || (['book', 'booking', 'arrange', 'arranging'].includes(word) && ['flight', 'flights', 'hotel', 'hotels', 'ticket', 'tickets', 'travel', 'car', 'taxi', 'accommodation', 'train', 'trip']
      .includes((['a', 'the', 'any', 'my', 'our'].includes(list[offset + 1] ?? '') ? list[offset + 2] : list[offset + 1]) ?? ''))
    || ['upfront', 'deposit', 'retainer'].includes(word) || (word === 'up' && list[offset + 1] === 'front') || (word === 'in' && list[offset + 1] === 'advance' && offset < to - from + 2)
    || (['we', 'i'].includes(word) && ['pay', 'invoice', 'bill'].includes(list[offset + 1] ?? '') && offset >= to - from))) return true;
  // (Not in what the phrase is about: "No individual profiles of drivers or border guards".)
  const topicAt = words.slice(from, to).findIndex((word, offset) => offset > 0 && ['of', 'about', 'regarding', 'concerning'].includes(word));
  // ("No flights needed, Karim will cover it from the Sfax office": a trip, when the flights are all that is not needed; not "no flight tracking" or
  // "the flight and ADS-B side".)
  const named = words.slice(from, to).filter(word => !DETERMINERS.has(word) && !QUANTIFIERS.has(word));
  const needs = ['needed', 'required', 'necessary', 'booked'];
  // (A clause run on after it without a comma is no more of the object: "No flights needed we'll drive".)
  if (['flight', 'flights'].includes(named[0] ?? '') && ((named.length >= 2 && needs.includes(named[1]) && (named.length === 2 || SUBJECTS.has(named[2])))
    || (named.length === 1 && (needs.includes(words[to] ?? '')
    || (['not', 'isn', 'aren', 't', 'won'].includes(words[to] ?? '') && words.slice(to + 1, to + 3).some(word => needs.includes(word))))))) return true;
  return words.slice(from, topicAt > 0 ? from + topicAt : to).some((word, offset, list) => LOGISTICS_HEADS.has(word)
    // (Only as the head of its phrase: "the insurance fraud report", "think-tank opinion pieces" name no logistics.)
    // (Or before its verb: "No site visit is required".)
    && (offset + 1 >= list.length || OBJECT_PREPOSITIONS.has(list[offset + 1]) || ['and', 'or', 'by', 'at'].includes(list[offset + 1]) || (word === 'sign' && list[offset + 1] === 'off')
      || ['is', 'are', 'was', 'were', 'will', 'would', 'should', 'needed', 'required', 'necessary', 'planned', 'isn', 'aren', 'won'].includes(list[offset + 1]))
    // ("police clearance checks", "vehicle registry", "travel records", "meeting minutes": data about it.)
    && !['records', 'record', 'logs', 'log', 'data', 'detail', 'details', 'history', 'histories', 'metadata', 'patterns', 'registry', 'registries', 'registration',
      'registrations', 'minutes', 'notes', 'transcripts', 'transcript', 'checks', 'check', 'certificate', 'certificates', 'tracking', 'list', 'lists', 'report', 'reports'].includes(list[offset + 1] ?? '')
    // ("port calls", "earnings calls", "stock quotes": market or maritime data.)
    && !(['call', 'calls', 'quote', 'quotes'].includes(word) && ['port', 'roll', 'margin', 'cash', 'capital', 'earnings', 'investor', 'analyst', 'stock', 'share', 'market', 'equity',
      'bid', 'ask', 'price', 'fx'].includes(list[offset - 1] ?? '') && !(word.startsWith('quote') && list[offset - 1] === 'price')));
}
// Verbs that undo a carried "Do not:" or "Never:" ("Do not:" over "- forget the port calls"). Compared as written.
const UNDOING = new Set(['forget', 'miss', 'skip', 'overlook', 'ignore', 'neglect', 'omit', 'drop', 'exclude', 'lose', 'underestimate', 'dismiss', 'discount']);
// Verbs of collecting whose "-ing" form heads what is not needed as the collecting itself ("monitoring the live feeds is not needed").
// Compared as written.
const GERUND_COLLECTING = new Set(['monitor', 'track', 'scrape', 'crawl', 'collect', 'pull', 'search', 'watch', 'follow', 'gather', 'harvest', 'mine', 'archive',
  'download', 'scan', 'sweep', 'trawl', 'query', 'map', 'profile', 'screen', 'source', 'subscribe', 'buy']);
// Prepositions a list's items may repeat ("with news coverage or with the competing narratives"). Compared as stemmed.
const ITEM_PREPOSITIONS = new Set(['with', 'on', 'about', 'from', 'of', 'in', 'for', 'to', 'into', 'at', 'by', 'over', 'around']);
// Words of thanks or approval before an "if" that frames a polite request ("grateful if you'd skip the social media trawl"). Compared
// as written.
const POLITE = new Set(['grateful', 'appreciate', 'appreciated', 'thankful', 'obliged', 'great', 'helpful', 'ideal', 'perfect', 'nice', 'good', 'best', 'better',
  'preferable', 'happy', 'pleased', 'glad', 'awesome', 'brilliant', 'lovely', 'fantastic', 'useful', 'welcome', 'appreciative', 'cool', 'fine', 'super']);
// Words that close a request ("no share price stuff pls comms has it"). Compared as written.
const POLITE_MARKS = new Set(['please', 'pls', 'plz', 'plse', 'thanks', 'thx', 'ty', 'kindly', 'cheers', 'ta']);
// Verbs of having or covering in a statement without "already" ("the comms team watches that"). Compared as written.
const HELD_NOW = new Set(['has', 'have', 'had', 'cover', 'covers', 'covered', 'watch', 'watches', 'track', 'tracks', 'handle', 'handles', 'monitor', 'monitors', 'own',
  'owns', 'hold', 'holds', 'got', 've', 'know', 'knows', 'knew', 'crawl', 'crawls', 'scrape', 'scrapes', 'screen', 'screens', 'sweep', 'sweeps']);
// What such a verb has right after it in a statement ("watches that"; "have it"; "has the register"). Compared as written.
const HELD_OBJECTS = new Set(['that', 'it', 'those', 'these', 'this', 'them', 'the', 'all', 'everything', 'both', 'their', 'our', 'its', 'his', 'her', 'own']);
// Subjects of such a statement: the team, a part of it or the client ("our economist has that"). Compared as written.
const TEAM_HOLDERS = new Set(['we', 'i', 'team', 'desk', 'client', 'clients', 'customer', 'customers', 'comms', 'analysts', 'economist', 'economists', 'lawyers',
  'lawyer', 'colleagues', 'partners', 'hr', 'compliance', 'legal', 'counsel', 'researchers', 'investigators', 'consumers', 'requester', 'editor', 'sponsor']);
// What a statement says the team has that enables a request rather than replaces it ("we have the OK for live feeds"). Compared as
// written.
const ENABLERS = new Set(['approval', 'ok', 'okay', 'access', 'permission', 'clearance', 'budget', 'login', 'logins', 'licence', 'license', 'mandate', 'authorisation',
  'authorization', 'green', 'go', 'sign', 'credentials', 'subscription', 'tasking', 'funding', 'resources', 'time', 'capacity']);
// Words that end a statement and go on to a request ("we already have the charts and just need the filings"). Compared as written.
const STATEMENT_ENDS = new Set(['and', 'so', 'but', 'then', 'while', 'though', 'although', 'just', 'need', 'needs', 'want', 'wants', 'please', 'pls', 'instead',
  'rather', 'only', 'yet', 'whereas', 'because', 'if', 'unless', 'or']);
// Words that join a statement to what comes before it ("..., as we already have the register"). Compared as written.
const STATEMENT_JOINS = new Set(['as', 'since', 'because', 'given', 'cause', 'cuz', 'coz']);
// What "drop" sends after "a" or "an" ("drop the CFO a line about the bank transfers"; "drop the harbourmaster an email"). Compared as
// written.
const MESSAGE_NOUNS = new Set(['email', 'line', 'note', 'message', 'text', 'call', 'ping', 'memo', 'copy', 'summary', 'update', 'link', 'dm', 'reminder', 'heads',
  'msg', 'mail', 'letter', 'invite', 'request', 'question', 'query', 'word']);
// Where a part of the product is moved rather than left out ("cut the market commentary ... and put it in the annex instead"; "take out
// the bank section, it belongs in the annex"). Compared as written.
const RELOCATION_PLACES = new Set(['annex', 'annexe', 'annexes', 'appendix', 'appendices', 'footnote', 'footnotes', 'endnote', 'endnotes', 'end', 'bottom', 'back',
  'attachment', 'separate', 'another', 'sidebar', 'box', 'notes', 'background', 'own']);
const RELOCATION_VERBS = new Set(['move', 'moved', 'moving', 'put', 'putting', 'place', 'placed', 'shift', 'shifted', 'goes', 'go', 'paste', 'relegate', 'relegated',
  'duplicated', 'repeated', 'replicated', 'reproduced',
  'push', 'pushed', 'park', 'parked', 'transfer', 'belongs', 'belong', 'sits', 'fits', 'live', 'lives']);
// A result that came back clean or empty, after which a "no" reports a finding ("the registry search came back clean — no shell companies").
// A sentence, or the words before a colon, that say what kind of entity the subject is, after which a bare "no" lists what such an entity has none of
// ("Ngozi Adeyemi Trading is an unregistered business run by Ngozi herself. No shareholders, no board, no subsidiaries."; "Our subject is a public body,
// the National Water Authority: no shareholder register, no share price"). Matched on the words joined, with spaces around them.
// A version of the product that an exclusion may be for (see the scoped exclusions), and a sentence that gives another version all of it ("The
// analysts' version keeps everything at full detail"; "HR gets the unredacted version as usual"). Matched on the words joined, with spaces around them.
const VERSION_SCOPE = / (?:one pager|onepager|summary|deck|slides|board pack|pack|copy|version|edition|cover note|abstract|handout) /;
const FULLER_VERSION = / (?:version|versions|copy|copies|edition|pack|annex|appendix|original|report|dossier|document) (?:[a-z]+ ){0,2}(?:keeps|keep|has|have|gets|get|includes|include|retains|retain|carries|carry|holds|hold) (?:[a-z]+ ){0,2}(?:everything|all|in full|full detail|unredacted)\b| (?:gets|get|receives|receive|keeps|keep|sees|see|has|have) the (?:full|unredacted|complete|whole|uncut|internal|long|longer) (?:version|copy|edition|pack|text) /;
// Words of asking that make a list of "no"s a request after all (see natureFrom). Compared as written.
const NATURE_ASKS = new Set(['please', 'pls', 'plz', 'kindly', 'need', 'needed', 'want', 'wanted', 'skip', 'drop', 'exclude', 'leave', 'omit', 'avoid', 'ignore',
  'required', 'necessary', 'thanks', 'thx']);
const NATURE_STATEMENT = / (?:is|s|are|re|was|were)(?: (?:just|only|merely|essentially|basically|still|now|really))? (?:an?|the) (?:[a-z]+ ){0,4}?(?:business|company|firm|entity|trader|startup|body|authority|agency|ministry|department|charity|foundation|trust|partnership|cooperative|subsidiary|vehicle|spv|individual|person|family|household|nonprofit|ngo|outfit|shop|stall|enterprise|venture|association|club|society|school|church|municipality|council|utility) /;
const CLEAN_RESULT = /\b(?:came|come|comes|coming) back (?:clean|clear|negative|empty|blank|null|nothing)\b|\b(?:pull|search|check|screening|sweep|query|results?) (?:came|has come|have come) back\b(?! (?:to|with|from|on|in|for|and)\b)|\bturned up nothing\b|\b(?:found|finds|returned|returns|showed|shows) nothing\b|\ball clear\b|\bnothing (?:found|turned up|came up)\b|\bchecked out\b|\b(?:is|it s|its|was|were|are) (?:authentic|genuine)\b|\bclean (?:registry|record|records|sheet|result|results)\b/;
// Words of a label before a colon that report results, after which a "no" reports a finding ("Initial screening: no sanctions hits, no
// PEP matches"; "Background check results: no criminal record"). Compared as written.
const RESULT_LABELS = new Set(['results', 'result', 'screening', 'screenings', 'findings', 'finding', 'outcome', 'outcomes', 'status', 'found', 'nothing', 'nil', 'nada']);
// Words of a label that names no subject of the work (see the subject labels in parseDoctrine). Compared as written.
const LABEL_WORDS = new Set(['note', 'notes', 'status', 'scope', 'out', 'in', 'exclusions', 'excluded', 'needed', 'required', 'update', 'decision', 'ap', 'action', 'deadline',
  'format', 'client', 'lead', 'people', 'subject', 're', 'fyi', 'ps', 'cc', 'to', 'from', 'date', 'time', 'budget', 'call', 'meeting', 'agenda', 'summary', 'background',
  'sources', 'deliverables', 'timeline', 'priority', 'priorities', 'q', 'a', 'answer', 'question', 'comment', 'comments', 'reply', 'phase', 'step', 'next', 'steps', 'owner',
  'analyst', 'requester', 'reviewer', 'approver', 'approved', 'yes', 'no', 'tbc', 'tbd', 'output', 'report', 'memo', 'draft', 'final', 'description', 'title', 'summary']);
// Harms that "avoid" keeps the client from, not kinds of material ("help the client avoid sanctions breaches"; "avoid any exposure to
// sanctioned Russian banks"). Compared as written.
const RISK_HEADS = new Set(['exposure', 'exposures', 'breach', 'breaches', 'violation', 'violations', 'liability', 'liabilities', 'entanglement', 'entanglements',
  'penalty', 'penalties', 'scrutiny', 'detection', 'contamination', 'embarrassment', 'backlash', 'retaliation', 'reprisals', 'blowback', 'leaks', 'leakage',
  'infringement', 'infringements']);
// What a negation removes when it settles a question rather than leaves material out ("remove all doubt on who controls the firm").
// Compared as written.
const DOUBT_WORDS = new Set(['doubt', 'doubts', 'uncertainty', 'uncertainties', 'ambiguity', 'ambiguities', 'confusion', 'guesswork']);
// Verbs of handling the material, which "no need to" or "don't need to" waives without leaving the material out ("no need to translate
// the Russian-language filings"; "no need to summarise the police report"; "no need to rush the bank records"). Compared as written.
const PROCESS_VERBS = new Set(['rush', 'hurry', 'translate', 'summarise', 'summarize', 'format', 'reformat', 'print', 'proofread', 'edit', 'polish', 'tidy',
  'chase', 'panic', 'apologise', 'apologize', 'transcribe', 'annotate', 'resend', 'forward', 'cc', 'attach', 'convert', 'shorten', 'condense', 'caveat', 'footnote',
  'hyperlink', 'bold', 'highlight', 'colour', 'color', 'reword', 'rewrite', 'redraft', 'paraphrase', 'quote', 'send', 'email', 'mail', 'upload', 'circulate', 'distribute',
  'fax']);
// What feedback on work already done has none of ("no complaints about the ownership chart"; "no notes on the sanctions screening"). Compared as
// written.
const FEEDBACK_NOUNS = new Set(['complaints', 'complaint', 'notes', 'comments', 'comment', 'quibbles', 'quibble', 'gripes', 'gripe', 'issues', 'problems', 'concerns',
  'objections', 'objection', 'changes', 'edits', 'corrections', 'feedback', 'criticism', 'criticisms', 'remarks', 'complaining']);
// Verbs of editing a part of the report, which "no need to" waives while the part stays as it is ("no need to touch the social media section"), and
// those parts. Compared as written.
const EDIT_VERBS = new Set(['touch', 'change', 'rework', 'redo', 'revise', 'tweak', 'amend', 'fix', 'adjust', 'alter', 'modify', 'overhaul', 'reorganise', 'reorganize',
  'restructure', 'rejig', 'redesign', 'refresh', 'update', 'rewrite', 'redraft']);
const EDITED_PARTS = new Set(['section', 'sections', 'chapter', 'chapters', 'part', 'parts', 'annex', 'appendix', 'paragraph', 'paragraphs', 'slide', 'slides', 'page', 'pages',
  'table', 'tables', 'chart', 'charts', 'graph', 'graphs', 'summary', 'intro', 'introduction', 'conclusion', 'conclusions', 'wording', 'text', 'layout', 'formatting', 'visuals',
  'figure', 'figures', 'piece', 'write-up', 'writeup', 'bit', 'bits']);
/** Whether a word is a verb of handling, in its base or "-ing" form ("don't bother summarising the shareholder register"). */
function processVerb(word: string): boolean {
  return PROCESS_VERBS.has(word) || (/ing$/.test(word) && [word.slice(0, -3), `${word.slice(0, -3)}e`, word.replace(/([b-df-hj-np-tv-z])\1ing$/, '$1')].some(root => PROCESS_VERBS.has(root)));
}
// Events an assessment may rule out ("we're not looking at a coup"). Compared as written.
const EVENT_NOUNS = new Set(['coup', 'war', 'recession', 'default', 'escalation', 'collapse', 'crisis', 'conflict', 'invasion', 'attack', 'strike', 'shutdown', 'takeover',
  'repeat', 'spike', 'surge', 'wave', 'crash', 'downturn', 'depression', 'revolution', 'uprising', 'ceasefire', 'breakthrough', 'settlement', 'devaluation', 'run',
  'blockade', 'embargo', 'flare', 'resurgence', 'bailout', 'merger', 'sale', 'deal', 'hike', 'cut', 'riot', 'riots', 'protest', 'protests', 'flood', 'famine', 'outbreak']);
// Items a calculation subtracts after "minus" ("calculate EBITDA for the holding company, minus one-off payments"). Compared as written.
const ARITHMETIC = new Set(['one', 'fees', 'fee', 'costs', 'cost', 'tax', 'taxes', 'payments', 'expenses', 'depreciation', 'amortisation', 'amortization', 'interest',
  'adjustments', 'charges', 'items', 'writedowns', 'impairments', 'dividends', 'refunds', 'rebates', 'discounts', 'commissions', 'vat', 'duties', 'overheads',
  'capex', 'debt', 'liabilities', 'provisions', 'exceptionals', 'exceptional', 'inflation']);
// Verbs after "to" that make it a purpose rather than what "cut" shortens something to ("cut the bank section to key figures" shortens it;
// "cut the bank section to save space" leaves it out). Compared as written.
const TO_PURPOSE = new Set(['save', 'keep', 'make', 'free', 'fit', 'reduce', 'shorten', 'tighten', 'avoid', 'meet', 'stay', 'get', 'help', 'allow', 'leave', 'ensure',
  'speed', 'streamline', 'simplify', 'trim', 'protect', 'spare', 'stop', 'prevent', 'limit', 'bring', 'hit', 'match', 'reflect', 'comply', 'respect', 'honour',
  'honor', 'satisfy', 'please', 'suit', 'focus', 'concentrate', 'clear', 'declutter', 'lighten', 'cut']);
// A cue right before one of these words names something else ("Executive summary: not needed" asks for no people sourcing; "Bank
// holiday cover"; "Stock photos"). Compared as stemmed.
const SPURIOUS_CUES = new Map<string, Set<string>>([
  ['executive', new Set(['summary', 'brief', 'overview'])], ['exec', new Set(['summary', 'brief', 'overview'])], ['bank', new Set(['holiday'])],
  // ("skip the latest filings": the most recent documents, not live monitoring.)
  ['latest', new Set(['filing', 'account', 'report', 'figure', 'result', 'version', 'draft', 'annual', 'quarterly', 'statement', 'return', 'minute', 'deck', 'memo', 'set', 'batch'])],
  // ("no site visit": a trip to the place, not a web site; "a watch-strap supplier": a product.)
  ['site', new Set(['visit', 'inspection', 'tour', 'survey', 'manager', 'office', 'plan', 'safety', 'security', 'access', 'meeting', 'walk'])],
  // ("the Swiss watch-movement suppliers"; "coffee stock levels"; "the kit shop's stock counts"; "vintage port wine".)
  ['watch', new Set(['strap', 'maker', 'brand', 'manufacturer', 'factory', 'dial', 'industry', 'retailer', 'collection', 'movement', 'part', 'case', 'band', 'bracelet',
    'repair', 'shop', 'store', 'dealer', 'boutique', 'jewellery', 'jewelry', 'clock'])],
  ['stock', new Set(['photo', 'image', 'footage', 'imagery', 'illustration', 'clip', 'music', 'art', 'picture', 'graphic', 'level', 'count', 'take', 'room', 'keeping',
    'pile', 'control', 'turnover', 'inventory', 'check', 'rotation', 'shortage', 'cube', 'pot'])],
  ['port', new Set(['au', 'louis', 'moresby', 'harcourt', 'elizabeth', 'vila', 'stanley', 'blair', 'gentil', 'arthur', 'talbot', 'wine', 'lodge', 'cellar'])],
  // ("no live music this time": entertainment, not live monitoring; "the fund's fact sheet": a document; "every channel partner": a sales term;
  // "the target's source code"; "the market stall her parents ran".)
  ['live', new Set(['music', 'band', 'show', 'performance', 'entertainment', 'gig', 'concert', 'audience', 'dj', 'act', 'link', 'hyperlink', 'url', 'linking'])],
  ['fact', new Set(['sheet', 'pack', 'book', 'box', 'file'])],
  ['channel', new Set(['partner', 'sale', 'manager', 'strategy', 'programme', 'program', 'inventory', 'stuffing', 'conflict', 'check'])],
  ['source', new Set(['code', 'repository', 'repo', 'url', 'link', 'hyperlink', 'footnote', 'citation', 'list'])],
  // ("check your outlook invite"; "the State Street custody data": the mail program and the bank, typed with or without capitals.)
  ['outlook', new Set(['invite', 'invitation', 'calendar', 'export', 'inbox', 'mailbox', 'email', 'mail', 'folder', 'contact', 'add', 'plugin', 'rule'])],
  ['state', new Set(['street'])],
  ['market', new Set(['stall', 'square', 'hall', 'stand', 'garden', 'town', 'day'])],
  // ("a reporter breaking the story before then": the verb, not breaking news.)
  // ("avoid breaking them across pages": a table split over two pages.)
  ['breaking', new Set(['the', 'a', 'an', 'it', 'this', 'that', 'their', 'its', 'his', 'her', 'our', 'my', 'your', 'into', 'up', 'down', 'ground', 'even', 'rank', 'cover',
    'record', 'silence', 'away', 'through', 'point', 'law', 'rule', 'promise', 'deal', 'contract', 'them', 'these', 'those', 'table', 'page', 'line', 'paragraph', 'chart',
    'column', 'across'])],
  // A word of the deliverable's layout, a bill or a model's scenario ("no live links"; "the source URLs as plain text"; "no narrative paragraphs, bullets
  // only"; "no capital letters in the file names"; "an hourly rate"; "skip the payment milestones, we'll settle on delivery"; "no currency conversion
  // required"; "Ignore the base case tab": layout, billing and spreadsheets, not live monitoring, sources, narratives, money or a military base).
  ['narrative', new Set(['paragraph', 'prose', 'text', 'style', 'form', 'format', 'sentence'])],
  ['capital', new Set(['letter'])],
  ['hourly', new Set(['rate', 'fee', 'billing', 'bill', 'basis', 'charge', 'pay', 'wage', 'cost', 'price', 'invoice', 'retainer'])],
  ['payment', new Set(['milestone', 'term'])],
  ['currency', new Set(['conversion', 'converter'])],
  ['base', new Set(['case', 'rate', 'salary', 'pay', 'price', 'year', 'period', 'layer', 'coat', 'model', 'version', 'template', 'scenario', 'assumption', 'metal', 'plan',
    'fee', 'cost', 'unit', 'effect', 'figure', 'rent', 'wage', 'load'])],
]);
// A cue before "of" and one of these words names something else ("the bill of lading scans": a shipping document; "the source of funds" is
// money, not an open-web source). Compared as stemmed.
const SPURIOUS_OF = new Map<string, Set<string>>([
  ['bill', new Set(['lading', 'sale', 'exchange', 'material', 'quantity', 'entry', 'health'])],
  ['source', new Set(['fund', 'wealth', 'income', 'revenue', 'capital'])],
]);
// A cue right after one of these words names something else ("without internet research" is web research). Compared as stemmed.
// ("the forum rumors": what a channel carries is that channel's material, as the labels read it.)
// (Research or a study named for another category's subject is that kind of work, not policy research: "No market research"; "We're not after a
// geopolitical study of undersea cables"; "a crime study"; "open-source research".)
const GENRE_SUBJECTS = ['market', 'political', 'geopolitical', 'economic', 'financial', 'crime', 'criminal', 'corporate', 'company', 'maritime', 'investor', 'equity',
  'commodity', 'stock', 'source', 'military', 'election', 'regional', 'police', 'sanction', 'trafficking', 'smuggling', 'banking', 'currency', 'crypto'];
const SPURIOUS_AFTER = new Map<string, Set<string>>([['research', new Set(['internet', 'web', 'online', 'desk', 'google', 'osint', ...GENRE_SUBJECTS])],
  ['study', new Set(['case', ...GENRE_SUBJECTS])],
  // ("a fixed price at this stage; time and materials is acceptable": the fee; "no table borders"; "no chicken stock"; "the pressure-vessel
  // certificates"; "the slope stability calcs".)
  ['price', new Set(['fixed', 'firm', 'quoted', 'your'])],
  ['border', new Set(['table', 'cell', 'page', 'chart', 'image', 'photo', 'picture', 'slide', 'box', 'text', 'paragraph', 'graph', 'logo', 'frame', 'heading', 'column',
    'row', 'figure'])],
  ['stock', new Set(['chicken', 'beef', 'vegetable', 'veg', 'fish', 'veal', 'bone', 'lamb', 'pork', 'mushroom', 'soup', 'ham', 'rolling', 'breeding', 'seed'])],
  ['vessel', new Set(['pressure', 'blood', 'reactor'])],
  ['stability', new Set(['slope', 'structural', 'thermal', 'soil', 'chemical', 'shelf', 'dam', 'embankment'])],
  ['rumor', new Set(['forum', 'online', 'media', 'telegram', 'internet', 'web', 'twitter', 'tiktok', 'facebook', 'whatsapp', 'reddit', 'x'])],
  // ("the fish-feed mills"; "his livestock-feed business"; "the retail outlets"; "no consultants on site"; "Swiss watch".)
  ['feed', new Set(['fish', 'livestock', 'animal', 'cattle', 'poultry', 'pig', 'chicken', 'bird', 'pet', 'shrimp', 'prawn', 'dairy', 'compound', 'horse', 'goat', 'sheep',
    'aqua', 'aquaculture', 'stock', 'cattle'])],
  ['outlet', new Set(['retail', 'factory', 'shopping', 'store', 'power', 'electrical', 'wall', 'sales', 'franchise', 'discount', 'food', 'restaurant', 'fashion', 'shop'])],
  ['site', new Set(['on', 'off'])],
  // ("The client's in-country team in Tashkent": local, not a country.)
  ['country', new Set(['in'])],
  ['watch', new Set(['swiss', 'luxury', 'wrist', 'pocket', 'smart', 'gold', 'vintage', 'diver'])],
  ['port', new Set(['vintage', 'tawny', 'ruby'])],
  // ("The Zwolle food-bank network": a charity, not a bank; "the river bank"; "a power bank".)
  ['bank', new Set(['food', 'blood', 'sperm', 'seed', 'river', 'memory', 'milk', 'tissue', 'clothing', 'toy', 'power', 'gene', 'sand', 'snow', 'grass', 'canal', 'west'])],
  ['outlook', new Set(['economic', 'market', 'growth', 'financial', 'credit', 'earnings', 'business', 'inflation', 'rate', 'price', 'oil', 'demand', 'trade', 'weather', 'microsoft'])]]);

// Cues that, written with a capital inside a sentence, name a company, a person or a product ("Leave out Shell's Nigerian joint ventures";
// "Skip Bill — he's on leave"; "the State Street custody data"; "Don't use the Outlook export"). Compared as stemmed.
const NAME_CUES = new Set(['shell', 'bill', 'state', 'outlook']);

/** Whether the cue at `index` of a clause is a name (see NAME_CUES): a capital inside a clause not written in capitals. */
function nameCue(clause: Clause, words: readonly string[], index: number): boolean {
  // (After a comma too: "..., Bill from the lender's side is joining"; not before a number: "..., Bill C-69 aside".)
  // ("Bill from their procurement team will send the tender documents": a person opening the sentence, before what a person does.)
  if (index === 0 && words[index] === 'bill' && clause.capitals[0] && clause.capitals.some(capital => !capital)
    && ((clause.words[1] === 'from' && ['their', 'our', 'the', 'his', 'her', 'its', 'your'].includes(clause.words[2] ?? ''))
      || ['will', 'would', 'can', 'could', 'says', 'said', 'thinks', 'wants', 'asked', 'mentioned', 'called', 'sent', 'suggested', 'confirmed', 'knows', 'told', 'emailed',
        'wrote', 'has', 'had'].includes(clause.words[1] ?? ''))) return true;
  // (Typed without capitals, a name is still told by how it is used: a possessive with no article before it ("leave out shell's nigerian joint
  // ventures"), or a person's pronoun after it ("skip bill - he's on leave").)
  if (clause.caseless && NAME_CUES.has(words[index]) && !DETERMINERS.has(clause.words[index - 1] ?? '')
    && (Boolean(clause.possessives?.[index]) || clause.words.slice(index + 1, index + 5).some(word => ['he', 'she', 'him', 'his'].includes(word)))) return true;
  if (!NAME_CUES.has(words[index]) || !clause.capitals[index] || index === 0 || !clause.capitals.some(capital => !capital)) return false;
  if (clause.opens[index] && (/^[a-z]?\d/.test(words[index + 1] ?? '') || !['bill', 'shell'].includes(words[index]))) return false;
  // ("the Online Safety Bill" and "the State" stay doctrine: a bill after a capitalized title or "the", a state only beside another name.)
  const titled = Boolean(clause.capitals[index - 1]) && index - 1 > 0 && !clause.opens[index - 1];
  if (words[index] === 'bill') return !titled && !['the', 'a', 'this', 'that'].includes(clause.words[index - 1] ?? '');
  if (words[index] === 'state') return Boolean(clause.capitals[index + 1]) || titled;
  return true;
}

/** Whether "bill" at `index` is the verb of invoicing ("please don't bill any more hours to it"; "we'll bill the client separately"), not a draft law. Compared as stemmed. */
function billing(words: readonly string[], index: number): boolean {
  return words[index] === 'bill' && ['t', 'not', 'never', 'to', 'please', 'pls', 'we', 'i', 'you', 'll', 'can', 'will', 'should', 'must', 'may', 'could', 'would', 'dont', 'just']
    .includes(words[index - 1] ?? '') && ['any', 'more', 'extra', 'hour', 'time', 'client', 'customer', 'us', 'them', 'him', 'her', 'it', 'for', 'against', 'separately', 'direct',
    'directly', 'back', 'our', 'their', 'your', 'the'].includes(words[index + 1] ?? '');
}

/**
 * Whether "feed" or "research" at `index` is the verb ("don't feed anything into their customer-service bot"; "please don't research the
 * board members"), not the material, and whether "live" is the verb of putting up with something ("We'll live without the hourly news feed"; "we
 * can live with weekly updates"). Compared as stemmed.
 */
function verbCue(words: readonly string[], index: number): boolean {
  const word = words[index];
  if (word === 'live') return ['ll', 'd', 'can', 'could', 'will', 'would', 'might', 'may', 'we', 'i', 'you', 'they'].includes(words[index - 1] ?? '')
    && ['without', 'with'].includes(words[index + 1] ?? '');
  if (word !== 'feed' && word !== 'research') return false;
  const lead = ['t', 'not', 'never', 'to', 'please', 'pls', 'dont', 'just', 'also'].includes(words[index - 1] ?? '')
    || (word === 'research' && ['we', 'i', 'you', 'll', 'can', 'will', 'should', 'must', 'may', 'could', 'would'].includes(words[index - 1] ?? ''));
  const objects = ['the', 'a', 'an', 'any', 'his', 'her', 'their', 'its', 'our', 'your', 'this', 'that', 'these', 'those', 'him', 'them', 'it', 'anything', 'something',
    'everything'];
  const next = words[index + 1] ?? '';
  return lead && (objects.includes(next) || (word === 'feed' && ['into', 'data', 'information', 'info', 'false', 'fake', 'us', 'me'].includes(next))
    || (word === 'research' && ['whether', 'how', 'who', 'what', 'where', 'when', 'why', 'into'].includes(next))
    // ("don't research or include any live news feeds": the verb, beside another.)
    || (word === 'research' && ['or', 'and'].includes(next) && RESEARCH_PARTNERS.has(words[index + 2] ?? '')));
}
// Verbs that "research" may stand beside as a verb ("don't research or include ..."). Compared as stemmed.
const RESEARCH_PARTNERS = new Set(['include', 'collect', 'pull', 'cover', 'use', 'cite', 'mention', 'contact', 'profile', 'monitor', 'track', 'map', 'look', 'dig', 'chase',
  'analyse', 'analyze', 'write', 'report', 'compile', 'gather', 'investigate', 'review', 'reach', 'follow', 'add', 'discuss', 'summarise', 'summarize', 'quote', 'source']);
// Layout the deliverable's borders may run round or on (see otherSense). Compared as stemmed.
const LAYOUT_NOUNS = new Set(['table', 'cell', 'page', 'chart', 'graph', 'image', 'photo', 'picture', 'slide', 'box', 'text', 'paragraph', 'logo', 'frame', 'heading', 'column',
  'row', 'figure', 'screenshot', 'section', 'title', 'header', 'footer', 'quote', 'callout']);
// Things carried or worn that a watch may be listed with ("No watches or fitness trackers in the client's secure room"). Compared as stemmed.
const CARRIED = new Set(['phone', 'smartphone', 'laptop', 'tablet', 'tracker', 'fitness', 'camera', 'device', 'jewellery', 'jewelry', 'clock', 'wearable', 'headphone',
  'earbud', 'key', 'wallet', 'bag', 'ring', 'bracelet', 'pager', 'charger', 'earring', 'necklace', 'sunglass', 'pen', 'belt']);
// Words of electrical fittings, beside which an outlet is a socket ("don't use the outlet behind the projector, it trips the breaker"). Compared as stemmed.
const ELECTRICAL = new Set(['projector', 'breaker', 'plug', 'socket', 'charger', 'charging', 'voltage', 'adapter', 'adaptor', 'electrical', 'fuse', 'appliance', 'kettle',
  'heater']);
// Verbs of billing before "hourly" ("no need to bill us hourly this time"). Compared as stemmed.
const BILLED = new Set(['bill', 'billed', 'billing', 'charge', 'charged', 'charging', 'invoice', 'invoiced', 'invoicing', 'paid', 'pay', 'paying', 'priced']);

/**
 * Whether the cue at `index` is a word in another sense than the material it names, told by the words around it: "hourly" after a verb of
 * billing ("bill us hourly"), a border round a part of the layout ("no borders on the tables"; "no borders or shading on tables"; "no borders
 * around the photos"), a watch listed with other things carried ("No watches or fitness trackers"), an outlet beside electrical fittings.
 * Compared as stemmed.
 */
function otherSense(words: readonly string[], index: number): boolean {
  const word = words[index];
  if (word === 'hourly') return words.slice(Math.max(0, index - 3), index).some(before => BILLED.has(before));
  if (word === 'border') {
    for (let at = index + 1; at < Math.min(words.length, index + 5); at += 1) {
      if (['on', 'around', 'round', 'for', 'in', 'of', 'to', 'between'].includes(words[at])) {
        return LAYOUT_NOUNS.has((DETERMINERS.has(words[at + 1] ?? '') || ['all', 'any', 'each', 'every'].includes(words[at + 1] ?? '') ? words[at + 2] : words[at + 1]) ?? '');
      }
      if (!['or', 'and', 'shading', 'gridline', 'line', 'colour', 'color', 'fill', 'shadow', 'frame'].includes(words[at])) return false;
    }
    return false;
  }
  if (word === 'watch') {
    const after = ['or', 'and', '&'].includes(words[index + 1] ?? '') ? words[index + 2] : words[index + 1];
    const before = ['or', 'and', '&'].includes(words[index - 1] ?? '') ? words[index - 2] : words[index - 1];
    return CARRIED.has(after ?? '') || CARRIED.has(before ?? '');
  }
  if (word === 'outlet') return words.slice(Math.max(0, index - 8), index + 9).some(near => ELECTRICAL.has(near));
  // The day of an event, not news of the day: "Even though the investor call is today, we don't need any live coverage".
  if (word === 'today') return ['is', 'was', 's', 'are', 'were', 'held', 'happening', 'scheduled', 'due', 'planned', 'starts', 'begins', 'ends', 'closes', 'opens', 'expires', 'lands', 'arrives']
    .includes(words[index - 1] ?? '') && index >= 2 && !['news', 'feed', 'monitoring', 'coverage', 'update', 'it', 'that', 'this', 'what'].includes(words[index - 2] ?? '');
  // Living, not live coverage: "the client's economists live and breathe that stuff"; "we can live with that"; "they live in Lagos".
  if (word === 'live') {
    if (words[index + 1] === 'and' && ['breathe', 'die'].includes(words[index + 2] ?? '')) return true;
    if (words[index + 1] === 'with' && ['it', 'that', 'this', 'them', 'those', 'these'].includes(words[index + 2] ?? '')) return true;
    return ['they', 'we', 'i', 'who', 'people', 'economist', 'family', 'families', 'he', 'she'].includes(words[index - 1] ?? '') && !['feed', 'news', 'coverage', 'monitor', 'stream', 'update', 'alert', 'tracking', 'data', 'map', 'dashboard'].includes(words[index + 1] ?? '');
  }
  // The staff the reader would put on the work are its own team, not people to source ("we don't need the CVs of the staff you'd put on it";
  // "your staff's CVs").
  if (['staff', 'personnel', 'employee', 'member'].includes(word)) {
    if (words[index - 1] === 'your' || (words[index - 1] === 'team' && words[index - 2] === 'your')) return true;
    const verbAt = words[index + 1] !== 'you' ? -1 : ['d', 'would', 'will', 'll', 'plan', 'intend'].includes(words[index + 2] ?? '') ? index + 3 : index + 2;
    return verbAt > 0 && TEAMING.has(words[verbAt] ?? '');
  }
  return false;
}
// Verbs of putting people on a piece of work (see otherSense). Compared as stemmed.
const TEAMING = new Set(['put', 'assign', 'allocate', 'propose', 'bring', 'send', 'deploy', 'use', 'staff', 'field', 'nominate', 'dedicate', 'commit', 'have']);

/** The phrases GRIDLOCK reads that start at a word, without a cue that names something else there (see SPURIOUS_CUES and NAME_CUES). */
function phrasesAt(words: readonly string[], index: number, clause?: Clause): Entry[] {
  return (BY_FIRST.get(words[index]) ?? []).filter(entry => entry.words.every((word, offset) => words[index + offset] === word)
    && !(entry.kind === 'cue' && entry.words.length === 1 && (SPURIOUS_CUES.get(words[index])?.has(words[index + 1] ?? '') || SPURIOUS_AFTER.get(words[index])?.has(words[index - 1] ?? '')
      || (words[index + 1] === 'of' && SPURIOUS_OF.get(words[index])?.has(words[index + 2] ?? '')) || verbCue(words, index) || otherSense(words, index)
      || billing(words, index) || (words[index] === 'watch' && ['and', '&'].includes(words[index + 1] ?? '') && ['jewellery', 'jewelry', 'clock'].includes(words[index + 2] ?? ''))
      || (clause !== undefined && (nameCue(clause, words, index) || claiming(clause, words, index))))));
}

/** Whether "claims" or "claimed" at `index` is someone's verb ("The cooperative we're auditing claims it uses no child labour"), not a claim to check. */
function claiming(clause: Clause, words: readonly string[], index: number): boolean {
  return words[index] === 'claim' && ['claims', 'claimed'].includes(clause.words[index] ?? '') && ['it', 'they', 'he', 'she', 'to', 'its', 'their', 'his', 'her'].includes(clause.words[index + 1] ?? '')
    && index > 0 && !DETERMINERS.has(clause.words[index - 1] ?? '') && !QUANTIFIERS.has(clause.words[index - 1] ?? '');
}

/**
 * For each word of a clause, whether it stands in a statement of what the team or the client already has or covers ("we already
 * have the ownership charts"; "the comms team watches that"; "our lawyers have that"). Its cues are only mentioned (see
 * `cueMentions`). A statement opens its piece (after a comma, a dash or "as", "since" or "because") with the team, a part of it or
 * the client as its subject, then "already" and a verb of having or covering, or such a verb and a pronoun or a determiner; it ends
 * at the end of the piece or at a word that goes on to a request ("we already have the charts and just need the filings").
 */
function statedWords(clause: Clause, words: string[]): boolean[] {
  const held: boolean[] = new Array(words.length).fill(false);
  for (let start = 0; start < words.length; start += 1) {
    if (start > 0 && !clause.opens[start]) continue;
    let end = start + 1;
    while (end < words.length && !clause.opens[end]) end += 1;
    let from = start;
    while (from < end && STATEMENT_JOINS.has(clause.words[from])) from += 1;
    // ("and" between two things held goes on: "we already have the CIPC printouts and shareholder register"; not "... and just need the filings".)
    const nounNext = (at: number) => at < end && !INSTRUCTIONS.has(stem(clause.words[at])) && !SUBJECTS.has(clause.words[at]) && !CLAUSE_VERBS.has(clause.words[at])
      && !STATEMENT_ENDS.has(clause.words[at]) && !FILLERS.has(clause.words[at]) && !['need', 'needs', 'want', 'wants', 'also', 'then', 'don', 'dont', 'doesn', 'doesnt', 'didn',
        'won', 'wont', 'cannot', 'cant', 'never', 'not'].includes(clause.words[at]);
    let stop = from;
    while (stop < end && !(STATEMENT_ENDS.has(clause.words[stop]) && !(['and', 'or'].includes(clause.words[stop]) && nounNext(stop + 1)))) stop += 1;
    const piece = clause.words.slice(from, stop);
    // The subject: the team, a part of it or the client ("we"; "the comms team"; "our economist"; "the client"), of up to three words.
    // (Up to six words: "the client's in-house policy unit already has it covered".)
    // ("Own" after a possessor is no verb: "the lender's own team covers finances".)
    const subjectEnd = piece.findIndex((word, at) => at >= 1 && at <= 6 && (word === 'already' || COMPLETED.has(word) || (HELD_NOW.has(word)
      && !(word === 'own' && (['their', 'our', 'its', 'his', 'her', 'my', 'your'].includes(piece[at - 1] ?? '') || Boolean(clause.possessives?.[from + at - 1]))))));
    // (After a scene that opens the piece: "on Umgeni Packaging in Durban we already have the CIPC printouts and shareholder register".)
    const later = piece.findIndex((word, at) => at >= 2 && ['we', 'i'].includes(word) && piece[at + 1] === 'already' && HELD_VERBS.has(piece[at + 2] ?? '') && !piece.slice(0, at).some(earlier => CLAUSE_VERBS.has(earlier) || SUBJECTS.has(earlier)));
    if (later > 0 && !piece.some(word => ENABLERS.has(word))) { for (let at = from + later; at < stop; at += 1) held[at] = true; continue; }
    if (subjectEnd < 1) continue;
    // (Its last word names the team or the client; a determiner and one more word may come before it: "the integrity team".)
    // ("Our in-house team covers EU rules": "in-house" is one word.)
    const subject = piece.slice(0, subjectEnd).filter((word, at, list) => !['have', 'has', 'had', 've', 's', 'is', 'are', 'd'].includes(word)
      && !(word === 'in' && list[at + 1] === 'house') && !(word === 'house' && list[at - 1] === 'in'));
    const head = subject[subject.length - 1] ?? '';
    const modifiers = subject.slice(0, -1).filter(word => !['the', 'our', 'my', 'own'].includes(word));
    // (A possessor may come first: "the bank's KYC team has them".)
    const possessor = modifiers.length > 0 && Boolean(clause.possessives?.[from + piece.indexOf(modifiers[0])]);
    // (Or "they", "he" or "she" alone, with "already": "as they hold the full corporate filings already".)
    const pronounHolder = ['they', 'he', 'she'].includes(head) && subject.length === 1 && piece.includes('already');
    // (Or anyone the client's: "the client's bank has done that work"; "our client's security people handle anything military".)
    const clientOwned = possessor && ['client', 'clients', 'customer', 'customers', 'our'].includes(modifiers[0] ?? '');
    const already = piece.indexOf('already');
    // (Or someone who does such work, who already has or covers it: "their PR agency already watches the regional press"; not "The cartel already
    // runs the port", a fact about the subject of the work.)
    const alreadyHeld = already === subjectEnd && HELD_VERBS.has(piece[already + 1] ?? '') && modifiers.length <= 3 && COVERERS.has(head);
    if ((!TEAM_HOLDERS.has(head) && !pronounHolder && !clientOwned && !alreadyHeld) || modifiers.length > (possessor || alreadyHeld ? 3 : 1)
      || modifiers.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word))) continue;
    let stated = false;
    if (already >= 1 && already <= 6 && already < piece.length - 1) {
      // "We already have ...", "we've already pulled ...", "the client already holds ...", "both are already covered".
      const next = piece[already + 1] ?? '';
      const copula = ['is', 'are', 's', 'been'].includes(piece[already - 1] ?? '');
      stated = copula ? HELD_STATES.has(next) : HELD_VERBS.has(next) && !(piece[already + 2] === 'to' && !['subscribes', 'subscribed', 'listens', 'listened'].includes(next));
    } else if (already === piece.length - 1 && already <= 8) {
      // "Compliance has those already"; "we've got the incorporation docs already".
      stated = piece.slice(subjectEnd, already).some(word => HELD_VERBS.has(word)) && !piece.includes('to');
    } else if (already < 0) {
      // Without "already": a verb of having or covering, then a pronoun or a determiner ("the comms team watches that"; "our
      // lawyers have that"; "the client has the register"), not "has requested", "have to" or "has concerns".
      const verb = piece[subjectEnd];
      // (Up to a source it came from: "Our team has the election data from the observer mission".)
      stated = HELD_NOW.has(verb) && HELD_OBJECTS.has(piece[subjectEnd + 1] ?? '') && (piece.length - subjectEnd <= 6 || (piece.length - subjectEnd <= 10 && piece.slice(subjectEnd + 2).includes('from')));
      // (Or in the present perfect: "the client's bank has done that work"; "their lawyers have run the checks".)
      if (!stated && ['has', 'have', 've', 'had'].includes(verb) && HELD_VERBS.has(piece[subjectEnd + 1] ?? '') && /(?:ed|done|run|got|gotten|seen|made|written|paid)$/.test(piece[subjectEnd + 1] ?? '')
        && (HELD_OBJECTS.has(piece[subjectEnd + 2] ?? '') || subjectEnd + 2 >= piece.length) && piece.length - subjectEnd <= 6) stated = true;
      // (Or what the team or the client did themselves, in the past: "the client completed a full KYB in June".)
      if (!stated && COMPLETED.has(verb) && piece.length - subjectEnd <= 9 && !piece.slice(subjectEnd + 1).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word))) stated = true;
      // (A verb of covering may take a bare noun: "Our in-house team covers EU rules".)
      // (With where it does so after it: "the lender's own team covers finances in the credit memo".)
      if (!stated && ['cover', 'covers', 'handle', 'handles', 'track', 'tracks', 'monitor', 'monitors', 'watch', 'watches', 'crawl', 'crawls', 'scrape', 'scrapes', 'screen', 'screens',
        'sweep', 'sweeps'].includes(verb) && piece.length > subjectEnd + 1
        && !piece.slice(subjectEnd + 1).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word))) {
        const object = piece.slice(subjectEnd + 1);
        const objectEnd = object.findIndex(word => ['in', 'for', 'from', 'as', 'at', 'on', 'under', 'through', 'within'].includes(word));
        stated = (objectEnd < 0 ? object.length : objectEnd) <= 4 && object.length <= 9;
      }
    }
    // ("We already have approval for live monitoring": approval or access enables a request.)
    if (piece.some(word => ENABLERS.has(word))) stated = false;
    if (stated) for (let at = from; at < stop; at += 1) held[at] = true;
  }
  // "they've done their own KYB"; "the client has its own country team": what the team or the client does or has of its own, anywhere in a
  // run of words, up to three words after "own".
  for (let at = 0; at < words.length; at += 1) {
    if (clause.words[at] !== 'own' || !['their', 'our', 'its', 'my'].includes(clause.words[at - 1] ?? '')) continue;
    let verb = at - 2;
    if (!HELD_VERBS.has(clause.words[verb] ?? '') && !['done', 'run', 'got', 'completed', 'conducted', 'commissioned'].includes(clause.words[verb] ?? '')) continue;
    let subject = verb - 1;
    while (subject >= 0 && ['ve', 'have', 'has', 's', 'd', 'had', 'already', 'just'].includes(clause.words[subject])) subject -= 1;
    if (subject < 0 || !(TEAM_HOLDERS.has(clause.words[subject]) || ['they', 'he', 'she'].includes(clause.words[subject]))) continue;
    let end = at + 1;
    while (end < Math.min(words.length, at + 4) && !clause.opens[end] && !STATEMENT_ENDS.has(clause.words[end]) && !SUBJECTS.has(clause.words[end])) end += 1;
    for (let mark = subject; mark < end; mark += 1) held[mark] = true;
  }
  // "The leak-site screenshots we already have are enough": what the team already holds, named before it in its piece, with nothing more
  // asked of it after ("are enough", "will do", or nothing).
  // (Also after "and" or "but": "it's not listed anyway and the revenue numbers we have from the auditor".)
  for (let start = 0; start < words.length; start += 1) {
    if (start > 0 && !clause.opens[start] && !['and', 'but'].includes(clause.words[start - 1])) continue;
    let end = start + 1;
    while (end < words.length && !clause.opens[end]) end += 1;
    const piece = clause.words.slice(start, end);
    // ("the staff list we got from HR covers it": without "already", a verb of getting, then what it covers; "the revenue numbers we have from
    // the auditor": a verb of having, then where it came from.)
    const holder = piece.findIndex((word, at) => at >= 2 && TEAM_HOLDERS.has(word) && ((piece[at + 1] === 'already' && HELD_VERBS.has(piece[at + 2] ?? ''))
      || ['got', 'received', 'obtained', 'pulled', 'bought'].includes(piece[at + 1] ?? '') || (['have', 'hold'].includes(piece[at + 1] ?? '') && piece[at + 2] === 'from')));
    if (holder < 2 || !DETERMINERS.has(piece[0] ?? '') || piece.slice(1, holder).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || ENABLERS.has(word))) continue;
    const rest = piece.slice(holder + (piece[holder + 1] === 'already' ? 3 : 2));
    const ending = /^(?:(?:is|are|s|re) (?:enough|plenty|sufficient|fine)|will do|(?:should|will) suffice|suffices?|covers? (?:it|that|them|this|those|everything|both))?$/;
    const fits = ending.test(rest.join(' ')) || (rest[0] === 'from' && [2, 3, 4, 5].some(count => count <= rest.length && ending.test(rest.slice(count).join(' '))));
    if (!fits) continue;
    for (let at = start; at < end; at += 1) held[at] = true;
  }
  // "The provincial police have it in hand"; "their PR firm is on it": someone who has it covered, whoever they are.
  for (let start = 0; start < words.length; start += 1) {
    if (start > 0 && !clause.opens[start]) continue;
    let end = start + 1;
    while (end < words.length && !clause.opens[end]) end += 1;
    const said = clause.words.slice(start, end).join(' ');
    if (!/\b(?:has|have|had|s|ve) (?:it|that|this|them|those|everything) (?:in hand|covered|under control|sorted|handled)\b|\b(?:is|are|re|s) (?:on it|on top of it|all over it)\b/.test(said)
      || /\b(?:please|pls|need|needs|want|wants|should|must)\b/.test(said)) continue;
    for (let at = start; at < end; at += 1) held[at] = true;
  }
  // "The transfer fees and sponsor payments are covered by the auditors": what someone else covers, said in the passive.
  for (let start = 0; start < words.length; start += 1) {
    if (start > 0 && !clause.opens[start]) continue;
    let end = start + 1;
    while (end < words.length && !clause.opens[end]) end += 1;
    const piece = clause.words.slice(start, end);
    const copula = piece.findIndex((word, at) => at >= 1 && ['is', 'are', 'was', 'were', 's', 're', 'been'].includes(word));
    if (copula < 1 || piece.slice(0, copula).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || STATEMENT_ENDS.has(word) && !['and', 'or'].includes(word))) continue;
    let state = copula + 1;
    while (['already', 'all', 'both', 'fully', 'being', 'well'].includes(piece[state] ?? '')) state += 1;
    if (!['covered', 'handled', 'done', 'sorted'].includes(piece[state] ?? '') || piece[state + 1] !== 'by') continue;
    for (let at = start; at < end; at += 1) held[at] = true;
  }
  return held;
}

/**
 * Whether the word at `at` of a piece is a verb in the past tense with a subject before it: an irregular past, one that is as often a
 * noun or a base form before an object, a particle, a number or a time ("the cartel shut down"; "the junta set new elections"), or a
 * regular one before such words or after an adverb ("the port authority revised the tonnage"; "the minister just resigned").
 */
function pastVerb(piece: readonly string[], at: number): boolean {
  const word = piece[at] ?? '';
  const following = piece[at + 1] ?? '';
  const object = DETERMINERS.has(following) || QUANTIFIERS.has(following) || /^\d/.test(following) || TIME_WORDS.has(following)
    || ['up', 'down', 'off', 'out', 'back', 'away', 'aside', 'into', 'across', 'through', 'over', 'him', 'her', 'them', 'it', 'us', 'new', 'fresh'].includes(following);
  if (SAYING.has(word) || REQUESTED.has(word) || NOT_PARTICIPLES.has(word)) return false;
  if (IRREGULAR_PAST.has(word)) return true;
  if (AMBIGUOUS_PAST.has(word)) return object || PAST_ADVERBS.has(piece[at - 1] ?? '');
  return /^[a-z]{3,}(?:[^e]ed|ied)$/.test(word) && (object || PAST_ADVERBS.has(piece[at - 1] ?? ''));
}

// Present tenses that state rather than ask, in a reason after an exclusion (see narrativeWords). Compared as written.
const STATING_PRESENTS = new Set(['cares', 'knows', 'reads', 'gets', 'writes', 'tracks', 'watches', 'follows', 'uses', 'sees', 'does', 'holds', 'runs', 'covers', 'handles',
  'monitors', 'buys', 'receives', 'keeps', 'publishes', 'produces', 'sends']);
// Copulas and auxiliaries that, after someone else as their subject, state something (see narrativeWords). Compared as written.
const STATING_VERBS = new Set(['is', 'are', 'was', 'were', 'has', 'have', 'had', 'will', 'won', 'can', 'cannot', 'doesn', 'don', 'didn', 'isn', 'aren', 'wasn', 'weren',
  'hasn', 'haven', 'hadn', 'wouldn', 'couldn', 'never', 're', 's', 've', 'd', 'll']);
// Words that make a statement say what is wanted ("the election results are the priority"). Compared as written.
const WANTED_PREDICATES = new Set(['point', 'whole', 'core', 'heart', 'centre', 'center', 'essence', 'goal', 'aim', 'objective', 'interest', 'target', 'enough', 'fine',
  'sufficient', 'plenty', 'priority', 'priorities', 'key', 'focus', 'main', 'crucial', 'essential', 'important',
  'matter', 'matters', 'what', 'suffice', 'suffices', 'better', 'best', 'needed', 'wanted', 'required', 'useful', 'helpful', 'relevant', 'story']);
// Heads that only contain what follows them, though they carry a cue ("any facts about the strait tensions"). Compared as written.
const CONTAINER_HEADS = new Set(['fact', 'facts', 'information', 'info', 'detail', 'details']);
// Field work and its logistics, which a list of exclusions may name without naming material ("Out of scope: physical surveillance, site
// visits, interviews with staff"). Compared as written.
const FIELD_WORK = new Set(['surveillance', 'interviews', 'interview', 'boarding', 'boardings', 'stakeout', 'stakeouts', 'approaches', 'doorstepping', 'infiltration',
  'undercover', 'fieldwork']);
// Participles after a negated head that introduce what it is about ("the court filings covering the executives"; "the bank records relating to the
// cartel"), and verbs after "that" or "which" that do ("the legislation that mentions the cartel"). Compared as written.
// Participles and verbs of owning or running something, before whoever owns or runs it (see shapeOf). Compared as written.
const OWNING = new Set(['owned', 'run', 'operated', 'controlled', 'managed', 'held', 'funded', 'backed', 'sponsored', 'published', 'founded']);
const OWNING_VERBS = new Set(['own', 'owns', 'run', 'runs', 'operate', 'operates', 'control', 'controls', 'manage', 'manages', 'fund', 'funds', 'back', 'backs', 'publish',
  'publishes', 'founded', 'owned', 'ran', 'operated', 'controlled', 'managed', 'funded', 'backed', 'published']);
const TOPIC_LINKS = new Set(['covering', 'relating', 'related', 'linked', 'tied', 'connected', 'mentioning', 'referencing', 'featuring', 'naming', 'discussing',
  'describing', 'touching', 'pertaining', 'dealing', 'centred', 'centered', 'focused', 'focusing']);
const TOPIC_VERBS = new Set(['mention', 'mentions', 'cover', 'covers', 'concern', 'concerns', 'involve', 'involves', 'discuss', 'discusses', 'reference', 'references',
  'name', 'names', 'cite', 'cites', 'feature', 'features', 'relate', 'relates', 'describe', 'describes', 'touch', 'touches', 'deal', 'deals']);
// Prepositions after a negated head that introduce what the request is about ("the Telegram angle on the Lviv think tank"). Compared as written.
const TOPIC_PREPOSITIONS = new Set(['about', 'on', 'of', 'regarding', 'concerning', 're', 'around', 'over', 'into', 'surrounding', 'involving']);
// Cues that name a kind of source or material rather than a subject: in a negated phrase that mixes them with other cues, they are what is
// left out ("gang propaganda videos"; "the election news coverage"; "the police social media accounts"). Compared as the cue is written.
const SOURCE_CUES = new Set(['news', 'live', 'feed', 'breaking', 'real time', 'real-time', 'realtime', 'social media', 'telegram', 'forum', 'dark web', 'propaganda',
  'disinformation', 'disinfo', 'misinformation', 'rumor', 'bot', 'deepfake', 'hoax', 'inauthentic']);
// The categories of subjects rather than kinds of source, which such a cue may qualify (see itemShape).
const TOPICAL_CATEGORIES = new Set(['GEOPOLITICAL_RISK', 'CRIME_PUBLIC_SAFETY', 'FINANCIAL_MARKETS', 'CORPORATE_REGISTRY', 'PEOPLE_SOURCING', 'POLICY_RESEARCH']);
// Plain channel nouns, which name no kind of source by themselves (see itemShape). Compared as the cue is written.
const CHANNEL_CUES = new Set(['channel', 'site', 'source', 'web', 'online', 'internet']);
// The first words of the negations, compared as stemmed (see narrativeWords).
const NEGATION_FIRSTS = new Set(ENTRIES.filter(entry => entry.kind === 'negation').map(entry => entry.words[0]));

/**
 * For each word of a clause, whether it stands in a statement of what happened that explains a negation before it, in a piece of its
 * own after a comma or a dash: someone else as its subject ("the", "its" or "their" and up to three words, or "it", "they", "he" or
 * "she"), then a verb in the past tense ("Drop the Telegram angle, the cartel shut down its channels last week"; "Ignore the rumours, the
 * company quit the Russian market in May"). Its cues are only mentioned (see `cueMentions`): the reason for leaving something out asks
 * for nothing. A piece that asks or wants something is no such statement, nor is one about the team or the client ("the client asked for
 * ..."), and a statement of its own sentence may set up the request ("The ministry already published the new import regulation, so
 * analyse what it changes").
 */
// Cues that name the same thing, so a reason that names it again with the other one only repeats it (see narrativeWords).
const SAME_THINGS: string[][] = [['vessel', 'ship', 'maritime'], ['aircraft', 'flight'], ['company', 'firm', 'corporation'], ['staff', 'employee', 'personnel'],
  ['executive', 'exec', 'leader', 'leadership'], ['disinformation', 'disinfo', 'misinformation'],
  // ("It's not the share price we're after. Nobody on the deal side cares how the stock has done"; "Spare us the macro section: inflation, GDP ... The
  // committee knows the Ghanaian economy better than we ever will".)
  ['share price', 'stock', 'equity'], ['economy', 'economic', 'gdp', 'inflation', 'currency']];

function narrativeWords(clause: Clause, words: string[] = clause.words, excludedCues: ReadonlySet<string> = new Set(), afterExclusion = false): boolean[] {
  const told: boolean[] = new Array(clause.words.length).fill(false);
  // Whether a piece names again a cue the message has already excluded ("the vessel", "that think tank"), or one named after a negation
  // earlier in its own clause: see below.
  const firstNegation = clause.tokens.findIndex(token => NEGATION_FIRSTS.has(token));
  const repeats = (from: number, to: number) => {
    const earlier = new Set<string>();
    for (let at = Math.max(0, firstNegation); firstNegation >= 0 && at < from; at += 1) for (const entry of phrasesAt(words, at, clause)) if (entry.kind === 'cue') earlier.add(entry.phrase);
    // (Or a word for the same thing: "Vessel tracking dropped from scope; the ship was scrapped".)
    const same = (phrase: string) => excludedCues.has(phrase) || earlier.has(phrase)
      || SAME_THINGS.some(group => group.includes(phrase) && group.some(other => excludedCues.has(other) || earlier.has(other)));
    for (let at = from; at < to; at += 1) if (phrasesAt(words, at, clause).some(entry => entry.kind === 'cue' && same(entry.phrase))) return true;
    return false;
  };
  for (let start = 0; start < clause.words.length; start += 1) {
    const negationBefore = clause.tokens.slice(0, start).some(token => NEGATION_FIRSTS.has(token));
    // A piece of its own after a negation; one that opens with "because", "since" or "as" though no comma comes before it ("leave out the
    // election material because the election was postponed indefinitely"); or, after a clause that excluded something, the clause's first
    // piece ("No vessel tracking; the vessel was scrapped in 2023"; "Please drop the share price analysis. The share price is irrelevant
    // now"). The last two name again what was excluded, as a reason does.
    const reason = start > 0 && negationBefore && ['because', 'since', 'cause', 'coz', 'as'].includes(clause.words[start])
      && !['well', 'much', 'many', 'long', 'soon', 'far', 'a', 'an', 'per', 'requested', 'agreed', 'discussed'].includes(clause.words[start + 1] ?? '');
    const following = start === 0 && afterExclusion;
    if (!(start > 0 && clause.opens[start] && negationBefore) && !reason && !following) continue;
    let end = start + 1;
    while (end < clause.words.length && !clause.opens[end]) end += 1;
    const from = reason ? start + 1 : start;
    const piece = clause.words.slice(from, end);
    // (A verb in the past tense, a copula or an auxiliary, or a verb of saying: "the stock is delisted anyway"; "the auditors say the bank
    // won't cooperate"; "it was not deepfake at all".)
    // (In a reason, a present tense that states as well: "Nobody on the deal side cares how the stock has done"; "The committee knows the Ghanaian economy".)
    const verbAt = (at: number) => pastVerb(piece, at) || STATING_VERBS.has(piece[at] ?? '') || REPORTING.has(piece[at] ?? '') || ((reason || following) && STATING_PRESENTS.has(piece[at] ?? ''));
    let verb = -1;
    const explains = reason || following;
    if (['it', 'they', 'he', 'she'].includes(piece[0] ?? '')) verb = verbAt(1) ? 1 : -1;
    // ("what we don't want is the crypto side, uh, there's no crypto here anyway": a statement of what there is.)
    // ("there's" reads as "there" before what follows.)
    else if (piece[0] === 'there' && ['s', 'is', 'are', 'was', 'were', 'isn', 'aren', 'wasn', 'weren', 'no'].includes(piece[1] ?? '')) verb = 1;
    // (A reason's subject may be longer, or open with a quantifier: "the only think tank that ever covered the deals shut in 2022"; "both
    // directors died in 2019".)
    else if (['the', 'its', 'their'].includes(piece[0] ?? '') || (explains && ['that', 'this', 'these', 'those', 'both', 'all', 'neither', 'none', 'each', 'every', 'most', 'nobody',
      'noone'].includes(piece[0] ?? ''))) {
      for (let at = 2; at <= Math.min(explains ? 8 : 4, piece.length - 1) && verb < 0; at += 1) if (verbAt(at)) verb = at;
    }
    // (A time before this one: "Last time a forum post made it into a draft, the lawyers sent it back".)
    else if (explains && (['previously', 'once'].includes(piece[0] ?? '') || (piece[0] === 'last' && piece[1] === 'time') || (piece[0] === 'the' && piece[1] === 'last' && piece[2] === 'time'))) {
      for (let at = 2; at <= Math.min(9, piece.length - 1) && verb < 0; at += 1) if (pastVerb(piece, at)) verb = at;
    }
    // ("No Telegram, please. Telegram is blocked on the client's network": the excluded cue itself as the subject.)
    else if (explains && phrasesAt(words, from, clause).some(entry => entry.kind === 'cue' && excludedCues.has(entry.phrase))) {
      for (let at = 1; at <= Math.min(3, piece.length - 1) && verb < 0; at += 1) if (verbAt(at)) verb = at;
    }
    if (verb < 0) continue;
    const subject = piece.slice(0, verb);
    // (Not one that says what is wanted: "the election results are the priority"; "the court filings will do".)
    // (Nor one that keeps it: "the think-tank's report on harbour security is in scope"; "the court records stay in".)
    // (What the team or the client knows or covers already states as well: "The committee knows the Ghanaian economy better than we ever will".)
    const holding = (reason || following) && STATING_PRESENTS.has(piece[verb] ?? '');
    if ((!holding && subject.some((word, at) => isTasker(word, stem(word), subject[at - 1] ?? '') || ['we', 'i', 'you', 'our', 'my', 'your'].includes(word)))
      || piece.some((word, at) => ['need', 'needs', 'want', 'wants', 'please', 'pls', 'should', 'must', 'stays', 'stay', 'remains', 'remain', 'kept', 'included'].includes(word)
        || (WANTED_PREDICATES.has(word) && !(['better', 'more'].includes(word) && piece[at + 1] === 'than')) || WELCOME.has(word) || (word === 'scope' && piece[at - 1] === 'in')
        || (word === 'do' && ['will', 'would', 'll'].includes(piece[at - 1] ?? '')))) continue;
    // (A reason or a following statement that names something else may still ask for it: "skip the police reports because the arrests
    // are what matters" is caught above, "...; the arrests happened in March" is not, so those two read only a repeated cue.)
    if ((reason || following) && !repeats(from, end)) continue;
    // (A following statement counts only when nothing in the rest of its clause asks for anything, and then covers it all: "Both directors
    // died in 2019, so there's nothing current to profile". A verb after "nothing ... to" asks for nothing.)
    const absent = (at: number) => clause.words[at - 1] === 'to' && clause.words.slice(Math.max(0, at - 5), at - 1).some(word => ['nothing', 'none', 'no'].includes(word));
    if (following && clause.words.slice(end).some((word, offset) => ((INSTRUCTIONS.has(stem(word)) && !absent(end + offset)) || WANTED_PREDICATES.has(word)
      || ['need', 'needs', 'want', 'wants', 'please', 'pls', 'should', 'must'].includes(word)))) continue;
    for (let at = start; at < (following ? clause.words.length : end); at += 1) told[at] = true;
  }
  return told;
}

// For each word of a clause, whether it is a price that is bargained over ("Take 8% off the price"; "bring the price down to 140"): price talk, which
// asks for no price research and so keeps nothing in.
function priceTalk(clause: Clause): boolean[] {
  return clause.words.map((word, at) => ['price', 'prices', 'pricing'].includes(word) && (clause.words.slice(Math.max(0, at - 3), at).some(earlier => ['off', 'lower', 'lowering',
    'reduce', 'reducing', 'discount', 'discounted', 'knock', 'negotiate', 'negotiated', 'agreed', 'quoted', 'fixed', 'total', 'your', 'our'].includes(earlier))
    || (['down', 'to', 'by'].includes(clause.words[at + 1] ?? '') && /^\d/.test(clause.words[at + (clause.words[at + 1] === 'down' ? 3 : 2)] ?? ''))));
}
// Words that mark a finding (see findingReasons). Compared as written.
const FINDING_MARKS = new Set(['clean', 'cleared', 'clear', 'authentic', 'genuine', 'fake', 'verified', 'confirmed', 'negative', 'nil', 'empty', 'found', 'unchanged', 'hits']);
/**
 * For each word of a clause, whether it stands in a finding that a request after ", so" acts on ("Sanctions lists clean for all three directors, so skip
 * the PEP refresh and the individual profiles this round"; "Both labs say the rally clip is authentic, so no further verification work needed from
 * us"): its cues are only mentioned, as a reason's are.
 */
function findingReasons(clause: Clause): boolean[] {
  const told: boolean[] = new Array(clause.words.length).fill(false);
  for (let at = 1; at < clause.words.length; at += 1) {
    if (!clause.opens[at] || clause.words[at] !== 'so') continue;
    let start = at - 1;
    while (start > 0 && !clause.opens[start]) start -= 1;
    // (With the piece before an aside: "Panama registry came back clean (no nominee directors anywhere), so drop ...".)
    if (start > 0 && clause.asides[start]) { start -= 1; while (start > 0 && !clause.opens[start]) start -= 1; }
    const finding = clause.words.slice(start, at);
    if (!finding.some(word => FINDING_MARKS.has(word)) || finding.some(word => ['please', 'pls', 'need', 'needs', 'want', 'wants', 'keep', 'include'].includes(word))) continue;
    if (!clause.tokens.slice(at + 1, at + 4).some(token => NEGATION_FIRSTS.has(token))) continue;
    told.fill(true, start, at);
  }
  return told;
}

/**
 * Whether each word of a clause is only mentioned: in a statement of what the team has or of what happened. `excludedCues` are the cues
 * the message has excluded so far, and `afterExclusion` whether the clause before excluded one (see narrativeWords).
 */
function mentionedWords(clause: Clause, words: string[], excludedCues: ReadonlySet<string> = new Set(), afterExclusion = false): boolean[] {
  const told = narrativeWords(clause, words, excludedCues, afterExclusion);
  const unasked = unaskedWords(clause);
  // (What an earlier version held is only mentioned: "v3 had crypto in; v4 takes it out at the client's request".)
  const earlierVersion = /^(?:v\d+|version \d+|draft \d+|the (?:previous|earlier|old|first|original|last) (?:draft|version|scope)) (?:had|included|includes|covered|contained|listed)\b/.test(clause.words.join(' '));
  // (A clause in another language only mentions what a correction finds in it: "No tenemos acceso al registro".)
  const foreign = clause.words.some((word, at) => word === 'no' && FOREIGN_AFTER_NO.has(clause.words[at + 1] ?? ''));
  const reasons = findingReasons(clause);
  const bargained = priceTalk(clause);
  const nothing = nothingWords(clause);
  const denied = deniedWords(clause);
  const unavailable = unavailableWords(clause);
  const lacking = describedAbsences(clause);
  return statedWords(clause, words).map((held, at) => held || told[at] || unasked[at] || reasons[at] || bargained[at] || nothing[at] || denied[at] || unavailable[at] || foreign
    || earlierVersion || lacking[at]);
}

/**
 * For each word of a clause, whether it names what a company, a person or a place brought in with "a" or "an" has none of ("It's a one-man sole trader
 * with no employees"; "a region with no police presence"; "a company that has no website"), as admissible reads "with no" and "has no" there: a
 * description, so its words are only mentioned. It runs to the end of the piece, "and", "or" or a verb.
 */
function describedAbsences(clause: Clause): boolean[] {
  const told: boolean[] = new Array(clause.words.length).fill(false);
  const written = clause.words;
  for (let at = 1; at < written.length; at += 1) {
    const previous = written[at - 1];
    if (written[at] !== 'no' || clause.opens[at]) continue;
    let start = at;
    while (start > 0 && !clause.opens[start]) start -= 1;
    // (As admissible reads "has no" or "found no" after a subject of its own: "Liechtenstein has no military"; not the team's or the client's own lack of
    // a wish: "we have no interest in the forums".)
    const subject = written[at - 2] ?? '';
    const ours = ADDRESSEES.has(subject) || ['we', 'i', 'you', 'us'].includes(subject) || isTasker(subject, subject, written[at - 3] ?? '');
    const stating = DESCRIBING.has(previous) && !written.slice(Math.max(0, at - 3), at).some(word => SCOPE_WORDS.has(word)) && !(WANTS.has(written[at + 1] ?? '') && ours) && !ours;
    if (!stating && !['with', 'has', 'have', 'having', 'had'].includes(previous)) continue;
    let describing = stating || (previous !== 'with' && RELATIVES.has(written[at - 2] ?? ''));
    if (!describing) {
      const head = previous === 'with' ? at - 2 : at - 2;
      if (ENTITY_HEADS.has(written[head] ?? '') || DESCRIBED_PLACES.has(written[head] ?? '')) {
        for (let back = head - 1; back >= Math.max(start, head - 6); back -= 1) {
          const word = written[back];
          if (word === 'a' || word === 'an') { describing = true; break; }
          if (CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || RELATIVES.has(word) || DETERMINERS.has(word)) break;
        }
      }
    }
    if (!describing) continue;
    for (let next = at + 1; next < written.length && !clause.opens[next] && !CLAUSE_VERBS.has(written[next]) && !['and', 'or', 'but', 'so'].includes(written[next]); next += 1) told[next] = true;
  }
  return told;
}

// Words that say material cannot be had (see unavailableWords). Compared as written.
const UNAVAILABLE = new Set(['online', 'available', 'accessible', 'public', 'digitised', 'digitized', 'published', 'searchable', 'open', 'up', 'reachable', 'working']);
const UNAVAILABLE_PLAIN = new Set(['offline', 'unavailable', 'inaccessible', 'down', 'paywalled', 'restricted', 'unreachable', 'closed', 'gone', 'missing', 'broken']);
// Verbs of getting material another way (see unavailableWords). Compared as written.
const GETTING = new Set(['buy', 'get', 'request', 'order', 'pull', 'obtain', 'use', 'find', 'chase', 'retrieve', 'source', 'ask', 'need', 'want', 'include', 'keep', 'scan',
  'photograph', 'copy', 'visit', 'fetch', 'collect', 'subscribe', 'purchase', 'access']);
// The "-ing" forms of verbs of leaving out, which report a step taken (see unavailableWords). Compared as written.
const DROPPING = new Set(['dropping', 'skipping', 'excluding', 'removing', 'cutting', 'omitting', 'ditching', 'scrapping', 'binning', 'parking', 'descoping']);

/**
 * For each word of a clause, whether it names material said to be out of reach ("the port authority's incident log isn't online anywhere";
 * "the registry is offline") or a step of leaving it out that is reported ("ok, dropping port incidents"): mentioned, not asked for. It runs over
 * the subject before the predicate, or over the object after the "-ing" verb, to the end of its piece.
 */
function unavailableWords(clause: Clause): boolean[] {
  const told: boolean[] = new Array(clause.words.length).fill(false);
  const written = clause.words;
  const pieceStart = (at: number) => { let start = at; while (start > 0 && !clause.opens[start]) start -= 1; return start; };
  for (let at = 1; at < written.length; at += 1) {
    const negatedCopula = (['isn', 'aren', 'wasn', 'weren'].includes(written[at - 1] ?? '') && written[at] === 't')
      || (['is', 'are', 'was', 'were', 's', 're'].includes(written[at - 1] ?? '') && written[at] === 'not');
    const after = written[at + 1] === 'yet' || written[at + 1] === 'even' ? written[at + 2] : written[at + 1];
    const plain = ['is', 'are', 'was', 'were', 's', 're'].includes(written[at] ?? '') && UNAVAILABLE_PLAIN.has(written[at + 1] ?? '');
    if (!((negatedCopula && UNAVAILABLE.has(after ?? '')) || plain)) continue;
    // (Not when the clause goes on to get it another way, or turns to what is wanted: "The vessel data isn't public, so we'll buy it"; "The live feed
    // isn't up yet, but we need it".)
    if (written.slice(at + 1).some(word => GETTING.has(word)) || clause.brokenBy === 'but') continue;
    const copulaAt = plain ? at : at - 1;
    for (let subject = pieceStart(copulaAt); subject < copulaAt; subject += 1) told[subject] = true;
  }
  // ("ok, dropping port incidents"; "noted - skipping the forums"; not a verdict on it: "Dropping the forums would be a mistake".)
  for (let at = 1; at < written.length; at += 1) {
    if (!DROPPING.has(written[at]) || !['ok', 'okay', 'noted', 'sure', 'fine', 'then', 'now', 're', 'am', 'm', 'll', 'will'].includes(written[at - 1] ?? '')) continue;
    for (let next = at + 1; next < written.length && !clause.opens[next]; next += 1) told[next] = true;
  }
  return told;
}

/**
 * For each word of a clause, whether it stands in what the clause says something is not ("this is not a maritime security exercise, so please leave
 * out the AIS work"; "this isn't a deep corporate investigation"; "Not a due-diligence exercise, just a quick look"): denied, not asked for. It runs
 * from the article to a verb, a conjunction, "to" or the end of its piece.
 */
function deniedWords(clause: Clause): boolean[] {
  const told: boolean[] = new Array(clause.words.length).fill(false);
  const written = clause.words;
  for (let at = 0; at < written.length; at += 1) {
    const copula = (written[at] === 'not' && (['is', 'was', 'are', 'were', 's', 're'].includes(written[at - 1] ?? '') || at === 0 || Boolean(clause.opens[at])))
      || (written[at] === 't' && ['isn', 'wasn', 'aren', 'weren'].includes(written[at - 1] ?? ''));
    if (!copula || !['a', 'an'].includes(written[at + 1] ?? '')) continue;
    for (let next = at + 2; next < written.length && !clause.opens[next] && !CLAUSE_VERBS.has(written[next]) && !['and', 'but', 'so', 'or', 'to', 'that', 'which', 'who',
      'because', 'since', 'as', 'just', 'only'].includes(written[next]); next += 1) told[next] = true;
  }
  return told;
}

/**
 * For each word of a clause, whether "nothing" or "none" stands right before it in its piece ("Nothing real-time, full stop"; "We found nothing
 * online"): a kind of material denied, which asks for none of it. It runs to a verb, a preposition or a conjunction ("nothing on the forums" is an
 * exclusion of its own).
 */
function nothingWords(clause: Clause): boolean[] {
  const told: boolean[] = new Array(clause.words.length).fill(false);
  for (let at = 0; at < clause.words.length; at += 1) {
    if (!['nothing', 'none'].includes(clause.words[at])) continue;
    let from = at + 1;
    // ("Nothing to watch, so please don't set up a live news feed": what there is nothing of to do.)
    if (clause.words[from] === 'to' && /^[a-z]{3,}$/.test(clause.words[from + 1] ?? '') && !clause.opens[from + 1]) { told[from] = true; told[from + 1] = true; from += 2; }
    for (let next = from; next < clause.words.length && !clause.opens[next] && !CLAUSE_VERBS.has(clause.words[next]) && !ITEM_PREPOSITIONS.has(clause.words[next])
      && !['and', 'or', 'but', 'than', 'else', 'except', 'other', 'besides', 'apart', 'beats', 'like', 'compares', 'matters', 'tops'].includes(clause.words[next]); next += 1) told[next] = true;
  }
  return told;
}

/**
 * For each word of a clause, whether it names what was never asked for ("The client never asked for disinformation analysis"; "they didn't
 * request a news monitor"): mentioned, not asked for. It runs from the verb to the end of its piece, "and" or a verb of its own.
 */
function unaskedWords(clause: Clause): boolean[] {
  const unasked: boolean[] = new Array(clause.words.length).fill(false);
  const written = clause.words;
  for (let at = 1; at < written.length; at += 1) {
    const past = ['asked', 'requested', 'wanted', 'commissioned', 'ordered'].includes(written[at]);
    const base = ['ask', 'request', 'commission', 'order'].includes(written[at]);
    if (!past && !base) continue;
    const negated = written[at - 1] === 'never' || (past && ['not', 't'].includes(written[at - 1] ?? '') && ['has', 'hasn', 'have', 'haven', 'had', 'hadn'].includes(written[at - 2] ?? ''))
      || (base && ['not', 't'].includes(written[at - 1] ?? '') && ['did', 'didn'].includes(written[at - 2] ?? ''));
    if (!negated) continue;
    let from = written[at + 1] === 'for' ? at + 2 : at + 1;
    if (['us', 'me', 'you'].includes(written[from] ?? '')) from += 1;
    for (let next = from; next < written.length && !(next > from && clause.opens[next]) && !['and', 'but', 'so', 'because'].includes(written[next]) && !CLAUSE_VERBS.has(written[next]); next += 1) unasked[next] = true;
  }
  return unasked;
}

// Speakers as often someone else's as the team's ("the director said no to an interview"; "the lawyer says no comment"): they count only
// after "our", "my" or "team". Compared as stemmed.
// ("the GC" is the client's or the team's general counsel, as the target's would be named: "Acme's GC".)
const OWNED_TASKERS = new Set(['director', 'lawyer', 'attorney', 'ceo', 'cfo', 'coo', 'md', 'gm', 'cco', 'ciso', 'cso', 'board', 'treasurer', 'controller', 'chairman',
  'chairwoman', 'chair', 'committee']);

function isTasker(written: string, stemmed: string, before: string): boolean {
  // ("the client's GC"; "client lead"; "the customer's lawyer": the client's own people.)
  if (POSSESSED_TASKERS.has(stemmed) && ['our', 'my', 'team', 'client', 'clients', 'customer', 'customers'].includes(before)) return true;
  // ("The client's compliance head asked that we not touch ..."; "Our client's legal director asks that ...": a department's head.)
  if (POSSESSED_TASKERS.has(stemmed) && ['compliance', 'legal', 'risk', 'procurement', 'security', 'hr', 'finance', 'audit', 'tax', 'deal', 'investment', 'credit'].includes(before)) return true;
  if (POSSESSED_TASKERS.has(stemmed) && before === 'the' && !OWNED_TASKERS.has(stemmed)) return true;
  return TASKERS.has(stemmed) && (!(written !== stemmed && written.endsWith('s')) || before === 'our' || before === 'my');
}

// Words that may stand between a request's speaker and the verb that reports it ("legal has told us ..."; "our lawyer just said
// ..."). Compared as written.
const REPORT_GAPS = new Set(['has', 'have', 'had', 've', 'd', 'would', 'will', 'll', 'just', 'also', 'already', 'again', 'now', 'explicitly', 'specifically',
  'clearly', 'expressly', 'firmly', 'repeatedly', 'always', 'literally', 'basically', 'only', 'today', 'yesterday', 'recently', 'really', 'strongly']);
// Verbs of asking or wanting before "us not to", "me not to" or "not to" ("the client asked us not to include any financial
// analysis"). Compared as written.
const NOT_TO_FRAMES = new Set(['asked', 'ask', 'asks', 'told', 'tell', 'tells', 'instructed', 'instruct', 'instructs', 'requested', 'request', 'requests', 'want',
  'wants', 'wanted', 'prefer', 'prefers', 'preferred', 'like', 'advised', 'reminded', 'urged', 'begged', 'need', 'needs', 'needed', 'expect', 'expects',
  'expected', 'directed', 'cautioned', 'warned']);
// Taskers named informally, which count only where they open their piece or after "our" or "my" ("sarge says leave the arrest
// data out"). Compared as written.
const INFORMAL_TASKERS = new Set(['sarge', 'guv', 'gaffer', 'pi']);
// The heads of a speaker named after a tasker ("the client ministry told us ..."; "the client team says ..."). Compared as written.
const SPEAKER_HEADS = new Set(['ministry', 'team', 'side', 'office', 'department', 'unit', 'desk', 'lawyers', 'counsel', 'leadership', 'board', 'contact', 'rep',
  'representative', 'people', 'folks', 'staff', 'liaison', 'lead']);

/**
 * Whether the words before a reporting verb at `at` name a speaker whose reported words are requests (see TASKERS). After a gap
 * ("has", "just"), a speaker named by a noun needs "our", "my" or "the" before it, or to open its piece ("legal has told us ...";
 * not "a Moody's analyst has told Bloomberg ..."), and so do an informal tasker ("sarge says ..."; not "the custody sarge told the
 * inquest ...") and the tasker of a compound speaker ("the client ministry told us ..."; not "the registry's legal department ...").
 */
// Verbs of asking or wanting after the team or the client (see taskerReports). Compared as written.
const ASKING_VERBS = new Set(['asked', 'asks', 'wants', 'wanted', 'requested', 'requests', 'said', 'says', 'needs', 'decided', 'agreed', 'prefers', 'insisted', 'insists',
  'doesn', 'doesnt', 'won', 'wont', 'would']);

function taskerReports(list: readonly string[], stems: readonly string[], at: number, opens: readonly boolean[] = [], asides: readonly boolean[] = []): boolean {
  let subject = at - 1;
  let skipped = 0;
  // (A bracketed aside may stand between the speaker and the verb: "the client (a flood-relief charity) asked that we not ...", and so may a
  // name or a relative clause between commas: "Our treasurer, Olu, who signs off on every invoice we send, says ...".)
  if (opens[at] && asides[at]) {
    let asideStart = subject;
    while (asideStart > 0 && !opens[asideStart]) asideStart -= 1;
    if (asides[asideStart] && at - asideStart <= 10 && asideStart > 0) subject = asideStart - 1;
  } else if (opens[at]) {
    for (let hops = 0; hops < 3 && subject > 0; hops += 1) {
      let begin = subject;
      while (begin > 0 && !opens[begin]) begin -= 1;
      const piece = list.slice(begin, subject + 1);
      const relative = ['who', 'which', 'whom', 'whose'].includes(piece[0] ?? '') && piece.length <= 12;
      const name = piece.length <= 2 && !piece.some(word => SUBJECTS.has(word) || CLAUSE_VERBS.has(word) || DETERMINERS.has(word));
      if (begin > 0 && (relative || name)) subject = begin - 1;
      else break;
    }
  }
  for (; subject >= 0 && skipped < 2 && (REPORT_GAPS.has(list[subject]) || (['is', 'was'].includes(list[subject]) && ['say', 'tell'].includes(list[at] ?? ''))); skipped += 1) subject -= 1;
  const owned = (index: number) => ['our', 'my', 'the', 'and', 'oh', 'also', 'but', 'so', 'then', 'plus', 'now', 'btw'].includes(list[index - 1] ?? '') || index === 0
    || Boolean(opens[index]);
  const pronoun = (index: number) => ['i', 'we', 'you'].includes(list[index] ?? '');
  if (isTasker(list[subject] ?? '', stems[subject] ?? '', list[subject - 1] ?? '')
    && (pronoun(subject) || ((!skipped || owned(subject)) && (!INFORMAL_TASKERS.has(list[subject] ?? '') || owned(subject) && list[subject - 1] !== 'the')))) return true;
  // ("the client asked to remove the section on troop movements, they say it's too sensitive": "they" is the client who asked, the subject
  // of a verb of asking earlier in the clause.)
  if (list[subject] === 'they' && list.slice(0, subject).some((word, index) => TASKERS.has(stems[index] ?? word) && !['i', 'we', 'you'].includes(word)
    && ASKING_VERBS.has(list[index + 1] ?? ''))) return true;
  return SPEAKER_HEADS.has(list[subject] ?? '') && isTasker(list[subject - 1] ?? '', stems[subject - 1] ?? '', list[subject - 2] ?? '') && owned(subject - 1);
}

/** The words GRIDLOCK reads, lowercased and stemmed as the doctrine index is. */
export function normalizedWords(text: string): string[] {
  return tokens(text);
}

/**
 * A misspelled word: one edit from exactly one vocabulary word (six letters or more, same first letter), or, as Layer 3,
 * a phonetic match to a word of the 85 distinct doctrinal terms.
 */
export function spellingCorrection(token: string): Correction | undefined {
  if (token.length < 5 || BY_FIRST.has(token) || VOCABULARY_SET.has(token)) return undefined;
  if (token.length >= 6) {
    const near = (EDIT_TARGETS.get(token[0]) ?? []).filter(word => Math.abs(word.length - token.length) <= 1 && oneEditApart(word, token));
    if (near.length === 1) return { word: near[0], distance: 1, rule: 'edit' };
  }
  return phoneticCorrection(token, TERM_WORDS);
}

type Spelling = { from: string; to: string; rule: Correction['rule'] };

// Typos of the short words that end a negation's reach, too short for the one-edit correction ("no political stuff jsut the
// shell cos"). None is an English word.
const SHORT_TYPOS: Record<string, string> = { jsut: 'just', jst: 'just', onyl: 'only', olny: 'only', forgt: 'forget', frget: 'forget', forgte: 'forget', fogret: 'forget',
  ned: 'need', nedd: 'need', neeed: 'need', dnt: 'dont', anythng: 'anything', anyting: 'anything', cleint: 'client', clinet: 'client', clent: 'client',
  plz: 'please', pleae: 'please', pleas: 'please', resuts: 'results', reslts: 'results', resutls: 'results', resluts: 'results', dosen: 'doesn', dosent: 'doesnt',
  deosn: 'doesn', doens: 'doesn', doesen: 'doesn' };

/** A token as GRIDLOCK reads it. `seen` keeps each token's correction for one text, so a repeated word is looked up once. */
function corrected(token: string, spelled: Spelling[], seen: Map<string, Correction | undefined>): string {
  if (REAL_WORDS.has(token)) return token;
  if (!seen.has(token)) {
    const correction = SHORT_TYPOS[token] ? { word: SHORT_TYPOS[token], distance: 1, rule: 'edit' as const } : spellingCorrection(token);
    seen.set(token, correction);
    if (correction) spelled.push({ from: token, to: correction.word, rule: correction.rule });
  }
  return seen.get(token)?.word ?? token;
}

function citationsFor(term: string): Citation[] {
  return INDEX.terms[term]?.citations ?? [];
}

function preferJp20(citations: Citation[]): Citation[] {
  return [...citations].sort((left, right) => Number(right.publication === 'JP-2-0') - Number(left.publication === 'JP-2-0'));
}

// ── Parsing ──────────────────────────────────────────────────────

type Parsed = {
  matches: Map<string, DoctrinalMatch[]>; negatedCapabilities: Set<string>;
  cueHits: Map<string, Set<string>>; negatedCues: Map<string, string>; spelled: Spelling[];
  /** Cues only mentioned, in a statement of what the team already has or of what does not exist ("we already have the ownership
   * charts"; "there's no vessel data worth having"): they count as evidence, but they ask for nothing, so they keep no category
   * from an exclusion. */
  cueMentions: Map<string, Set<string>>;
  /** The cues excluded so far, and how many exclusions have been recorded (see narrativeWords). */
  excludedPhrases: Set<string>; excludedCount: number;
  /** Each cue asked for, with the clause and the word it stands at, the clause being read, and the phrases a pronoun object of an exclusion
   * stands for (see anaphor): an exclusion takes those cues back from what is asked for once the whole text is read. */
  hitLog: { clause: number; index: number; category: string; phrase: string }[]; clauseAt: number; anaphora: { clause: number; from: number; to: number; topicTo?: number }[];
  /** Each cue only mentioned, with the clause and the word it stands at (see anaphor). */
  mentionLog: { clause: number; index: number; category: string; phrase: string }[];
  /** Each cue excluded, with the clause and the word it stands at (see the last pass of parseDoctrine). */
  negLog: { clause: number; index: number; category: string; phrase: string }[];
  /** Each verb cue in another form asked for ("verified", "monitoring"), with the clause and the word it stands at (see INFLECTED_CUES). */
  inflectedLog: { clause: number; index: number; category: string }[];
  /** Each category a later pronoun keeps in after an exclusion ("..., but keep it for both council slates"), with the pronoun's clause and word. */
  keptLog: { clause: number; index: number; category: string }[];
  /** Each clause's corrected words outside negated spans: what the lexical fallback compares. */
  affirmed: string[][];
  /** Each clause's own words outside negated spans, as the semantic model reads them. */
  affirmedText: string[];
};

const remember = (map: Map<string, Set<string>>, key: string, value: string) => map.set(key, new Set([...(map.get(key) ?? []), value]));

/**
 * Records the terms, aliases and cues that start at a word: as evidence when the word is not negated (a cue only when it is no
 * deliverable after "for", `neutral`, and only as a mention inside a statement of what the team has or of what does not exist,
 * `mentioned`), and as an exclusion when it is excluded. `cueClaimed` keeps a cue from counting again inside a longer cue of its
 * category ("web" in "dark web"); `claimed` keeps a term from counting again inside a longer one.
 */
function recordWord(parsed: Parsed, here: Entry[], index: number, negated: boolean, excluding: boolean, neutral: boolean, cueClaimed: Map<string, number>,
  claimed: boolean[], mentioned = false): void {
  for (const entry of here) {
    if (entry.kind === 'cue' && (cueClaimed.get(entry.category!) ?? -1) < index) {
      const key = entry.category!;
      cueClaimed.set(key, index + entry.words.length - 1);
      if (!negated && !neutral) {
        remember(mentioned ? parsed.cueMentions : parsed.cueHits, key, entry.phrase);
        (mentioned ? parsed.mentionLog : parsed.hitLog).push({ clause: parsed.clauseAt, index, category: key, phrase: entry.phrase });
      }
      else if (excluding) {
        parsed.negatedCues.set(key, entry.phrase); parsed.excludedPhrases.add(entry.phrase); parsed.excludedCount += 1;
        parsed.negLog.push({ clause: parsed.clauseAt, index, category: key, phrase: entry.phrase });
      }
    }
  }
  const doctrinal = here.filter(entry => entry.kind === 'term' || entry.kind === 'alias');
  if (!doctrinal.length || claimed[index]) return;
  const longest = doctrinal[0].words.length;
  // One match per capability for a span: a cited term wins over an alias that reads the same once stemmed.
  const perCapability = new Map<string, Entry>();
  for (const entry of doctrinal.filter(item => item.words.length === longest)) {
    const held = perCapability.get(entry.capability!);
    if (!held || (held.kind === 'alias' && entry.kind === 'term')) perCapability.set(entry.capability!, entry);
  }
  for (const entry of perCapability.values()) {
    if (negated) { if (excluding) parsed.negatedCapabilities.add(entry.capability!); continue; }
    const list = parsed.matches.get(entry.capability!) ?? [];
    if (!list.some(match => match.phrase === entry.phrase)) {
      const citation = preferJp20(citationsFor(entry.term!))[0];
      list.push({ phrase: entry.phrase, term: entry.term!, via: entry.kind as 'term' | 'alias', weight: entry.weight, citation: citation && { publication: citation.publication, page: citation.page } });
      parsed.matches.set(entry.capability!, list);
    }
  }
  for (let offset = 0; offset < longest; offset += 1) claimed[index + offset] = true;
}

// Whose decision an answer is, after it ("Crypto wallet tracing: DROPPED per client"; "Political risk outlook: removed from the engagement at the client's
// request"). Matched on the words joined.
const ATTRIBUTED = /^(?:per|at|on|by|following|upon) (?:the |our |their )?(?:client|clients|legal|compliance|counsel|partner|partners|team|board|requester|customer)(?: s)?(?: (?:request|requests|instruction|instructions|decision|ask|wish|wishes|call))?$/;

/** Whether a clause after a colon answers that the label before it is left out: its first phrase, alone or with filler words. */
function excludesLabel(clause: Clause, words: string[]): boolean {
  if (!clause.afterColon) return false;
  let end = 1;
  while (end < words.length && !clause.opens[end]) end += 1;
  const piece = words.slice(0, end);
  const tail = (rest: string[]) => rest.every(word => ANSWER_FILLERS.has(word)) || ATTRIBUTED.test(rest.join(' '));
  // (What it is cut from may follow: "cut from the project".)
  return ANSWERS.some(phrase => phrase.length <= piece.length && phrase.every((word, offset) => piece[offset] === word)
    && (tail(piece.slice(phrase.length))
      || (piece[phrase.length] === 'from' && (() => {
        const product = piece.findIndex((word, at) => at > phrase.length && at <= phrase.length + 3
          && ['project', 'scope', 'plan', 'workplan', 'report', 'brief', 'engagement', 'review'].includes(word));
        return product > 0 && tail(piece.slice(product + 1));
      })())));
}

export function parseDoctrine(text: string): Parsed {
  const parsed: Parsed = {
    matches: new Map(), negatedCapabilities: new Set(), cueHits: new Map(), negatedCues: new Map(), spelled: [], affirmed: [], affirmedText: [],
    cueMentions: new Map(), excludedPhrases: new Set(), excludedCount: 0, hitLog: [], clauseAt: 0, anaphora: [], mentionLog: [], negLog: [], inflectedLog: [], keptLog: [],
  };
  const all = clauses(text);
  // Whether the text is typed without capitals (see clauses): its names cannot be told by their capitals, so a word that is no cue and none of
  // CASELESS_STOPS may stand for one (see named and subjectLabel below, and the places outside which something is left out).
  const caseless = all.some(clause => clause.caseless);
  // Each sentence's clauses and their indexes, in order, so that looking up a sentence costs no more than the sentence: a long
  // questionnaire or checklist stays linear. (Read-only; copy before changing one.)
  const sentenceIndexes = new Map<number, number[]>();
  all.forEach((clause, at) => {
    const indexes = sentenceIndexes.get(clause.sentence);
    if (indexes) indexes.push(at);
    else sentenceIndexes.set(clause.sentence, [at]);
  });
  const sentenceClauses = new Map<number, Clause[]>([...sentenceIndexes].map(([sentence, indexes]) => [sentence, indexes.map(at => all[at])]));
  const NO_CLAUSES: readonly Clause[] = [];
  const inSentence = (sentence: number): readonly Clause[] => sentenceClauses.get(sentence) ?? NO_CLAUSES;
  // The whole text's words, joined once.
  const allText = ` ${all.map(clause => clause.words.join(' ')).join(' ')} `;
  const seen = new Map<string, Correction | undefined>();
  const wordsOf = all.map(clause => clause.tokens.map(token => corrected(token, parsed.spelled, seen)));
  const answers = all.map((clause, at) => excludesLabel(clause, wordsOf[at]));
  // Whether the next clause is the part of the sentence after this clause's colon.
  const colonNext = (at: number) => at + 1 < all.length && all[at + 1].sentence === all[at].sentence && all[at + 1].segment === all[at].segment + 1;
  // The lines an analyst speaks, after a label that opens the line and names one ("2026-08-03 Analyst: two questions. Do you want trade data?";
  // "Nana (analyst): ok, so we focus on complaints"): what they name is only mentioned, since the client's side asks for the work.
  const opensLine = (at: number) => at === 0 || all[at - 1].line !== all[at].line;
  const analystLines = new Set(all.filter((clause, at) => opensLine(at) && clause.segment === 0 && colonNext(at) && clause.words.length <= 6
    && clause.words.some(word => ['analyst', 'analysts', 'researcher', 'investigator'].includes(word))
    && !clause.words.some((word, index) => word !== 'analyst' && isTasker(word, wordsOf[at][index] ?? word, clause.words[index - 1] ?? 'the'))).map(clause => clause.line));
  const analystSpeech = (at: number) => analystLines.has(all[at].line) && !(opensLine(at) && all[at].segment === 0 && colonNext(at));
  // The lines of an email's or a memo's header, two or more together, whose values name people, addresses or times: their words are only mentioned
  // ("From: Ana Lima ⏎ To: Research <research@example.com>": "Research" asks for no research). A subject line keeps its words.
  const headerLabel = (at: number) => opensLine(at) && all[at].segment === 0 && colonNext(at) && all[at].words.length <= 2 && HEADER_LABELS.has(all[at].words.join(' '));
  const headerLines = new Set(all.filter((_clause, at) => headerLabel(at)).map(clause => clause.line));
  const addressLines = new Set(all.filter((clause, at) => headerLabel(at) && ADDRESS_LABELS.has(clause.words.join(' '))
    && (headerLines.has(clause.line - 1) || headerLines.has(clause.line + 1))).map(clause => clause.line));
  // Whether a bulleted line opens with a short label of what is wanted, before a dash or a colon ("- Key ask - the shareholder
  // register"; "- Needed: court filings"), rather than naming one more item ("- focus-group transcripts, opinion polls").
  const sectionHead = (clause: Clause, at: number) => {
    let end = 1;
    while (end < clause.words.length && !clause.opens[end]) end += 1;
    const label = clause.words.slice(0, end);
    return label.length <= 4 && label.some(word => SECTION_WORDS.has(word)) && !label.some(word => ['out', 'not', 'no', 'excluded', 'exclude', 'skip'].includes(word))
      && ((end < clause.words.length && clause.asides[end]) || (end >= clause.words.length && colonNext(at)));
  };
  // Whether a longer label before a colon says that what follows it is left out: a head that names a list, then who decided and an
  // exclusion ("Items the client's general counsel asked us, after a long back-and-forth, to leave out of this phase:"; "Sources the
  // compliance team said must not be used:"; "What the steering committee decided to drop from the project:"), "the following" and an
  // exclusion ("Per instruction from the client, the following are excluded from the LNG assessment:") or a label of exclusions as its
  // last piece ("Per the revised engagement letter (v3, countersigned 2 Oct), excluded:"). After the exclusion come only the product or
  // the stage it is left out of, asides and a reason ("..., so nobody wastes time on them").
  const preambleLabel = (at: number) => {
    const clause = all[at];
    if (clause.afterColon || clause.question || !(colonNext(at) || clause.colonEnd) || clause.words.length < 2) return false;
    const written = clause.words;
    const pieceStart = (index: number) => { let start = index; while (start > 0 && !clause.opens[start]) start -= 1; return start; };
    // A label of exclusions as the last piece that is no aside, after a piece before it.
    let last = pieceStart(written.length - 1);
    while (last > 0 && clause.asides[last]) last = pieceStart(last - 1);
    if (last > 0) {
      const piece = wordsOf[at].slice(last, written.length);
      if (LABEL_NEGATIONS.some(phrase => phrase.length <= piece.length && phrase.every((word, offset) => piece[offset] === word)
        && piece.slice(phrase.length).every(word => LABEL_TAILS.has(word) || LIST_INTRODUCERS.has(word))) && !(piece.length === 1 && piece[0] === 'no')) return true;
    }
    // (Nor what someone else left out of their own product: "What the previous vendor chose to leave out of their report:".)
    if (written.some((word, index) => ['previous', 'former', 'rival', 'competitor', 'competitors', 'vendor', 'contractor', 'supplier', 'provider', 'auditors'].includes(word)
      || (['their', 'his', 'her'].includes(word) && OUT_OF_PLACES.has(stem(written[index + 1] ?? ''))))) return false;
    // (Not one that says what follows is in scope, whatever was said before: "Workstreams the client reconfirmed as in scope, despite earlier
    // talk of them being out of scope:".)
    if (written.some((word, index) => ['despite', 'although', 'though', 'notwithstanding'].includes(word) || (word === 'in' && written[index + 1] === 'scope'))) return false;
    const joined = written.join(' ');
    let match: RegExpExecArray | null = null;
    for (let found = PREAMBLE_EXCLUSION.exec(joined); found; found = PREAMBLE_EXCLUSION.exec(joined)) match = found;
    PREAMBLE_EXCLUSION.lastIndex = 0;
    if (!match) return false;
    const start = joined.slice(0, match.index).split(' ').filter(Boolean).length;
    const end = start + match[0].split(' ').length;
    // (Not a negated exclusion: "Things we must not drop:".)
    if (!/^(?:not|never|won|wont|will|shall|must|should|cannot|can|are|is)\b/.test(match[0]) && written.slice(Math.max(0, start - 3), start).some(word => ['not', 'never', 'no', 'don', 'dont', 'cannot', 't', 'won', 'wont'].includes(word))) return false;
    // After it: the product or stage, names, asides and a trailing reason only ("... said they don't want us collecting:"; "... would rather we
    // didn't touch at all:").
    for (let index = end; index < written.length; index += 1) {
      if (clause.opens[index] && (clause.asides[index] || ['so', 'as', 'because', 'since', 'given'].includes(written[index]))) break;
      const word = written[index];
      if (!(DETERMINERS.has(word) || LIST_INTRODUCERS.has(word) || LABEL_TAILS.has(word) || OUT_OF_PLACES.has(word) || OUT_OF_PLACES.has(stem(word)) || INTRODUCED_PLACES.has(word)
        || ['us', 'you', 'them', 'to', 'at', 'all', 'any', 'more', 'further', 'again', 'there', 'here', 'it'].includes(word) || (/^[a-z]{3,}ing$/.test(word) && index === end + (written[end] === 'us' ? 1 : 0))
        || ['from', 'for', 'of', 'in', 'on', 'at', 'during', 'under', 'entirely', 'altogether', 'completely', 'please', 'pls'].includes(word) || clause.capitals[index] || /^\d/.test(word)
        || ['security', 'due', 'diligence', 'risk', 'phase', 'stage', 'work', 'exercise', 'review', 'engagement'].includes(word))) return false;
    }
    // Before it: a head that names a list, or "the following" right before it.
    const lead = written.slice(Math.max(0, start - 4), start).filter(word => !COPULAS.has(word) && word !== 'to');
    const following = lead.slice(-2).some(word => ['following', 'below', 'these', 'those'].includes(word));
    // (The head may open the clause or the piece of the exclusion: "For the record, ..., the sources we are NOT using on Project Larch:"; a
    // count or "only" may stand before it: "The one item our general counsel ... insists stays out of scope:".)
    const headAt = (from: number) => {
      let at = from;
      while (at < start && (DETERMINERS.has(written[at]) || ['one', 'only', 'main', 'two', 'three', 'few', 'other', 'single'].includes(written[at]))) at += 1;
      return at;
    };
    // (A pointer may come first: "Here's the part we can drop:"; "And here's what we won't need from you:". So may the exclusion itself, with a
    // pronoun for what follows: "Leave this out:".)
    const leadOf = (from: number) => {
      let at = from;
      if (['and', 'so', 'ok', 'okay', 'right', 'now', 'also'].includes(written[at] ?? '')) at += 1;
      // ("Here's" reads as "here", its "'s" dropped as a possessive's is.)
      if ((written[at] === 'here' && ['s', 'is', 'are'].includes(written[at + 1] ?? '')) || (['this', 'these'].includes(written[at] ?? '') && ['is', 'are'].includes(written[at + 1] ?? ''))) at += 2;
      else if (written[at] === 'here' && (DETERMINERS.has(written[at + 1] ?? '') || written[at + 1] === 'what')) at += 1;
      return at < start ? at : from;
    };
    // (With nothing after it but how fully or for how long: "Leave this out of the summary:" only moves what follows within the product.)
    if (start === 0 && /^(?:leave|keep) (?:this|these|the following) out$/.test(match[0])) {
      return written.slice(end).every(word => ['please', 'pls', 'entirely', 'completely', 'altogether', 'too', 'for', 'now', 'this', 'time', 'round'].includes(word));
    }
    let head = headAt(leadOf(0));
    // (Or open the clause that "then" broke off before it: "Lines of inquiry that we talked through ... and then, after weighing cost against
    // value, agreed to drop:".)
    const before = at > 0 && all[at - 1].sentence === clause.sentence && ['then', 'also'].includes(all[at - 1].brokenBy ?? '') ? all[at - 1].words : [];
    let firstBefore = 0;
    while (firstBefore < before.length && DETERMINERS.has(before[firstBefore])) firstBefore += 1;
    if (!following && !PREAMBLE_HEADS.has(written[head] ?? '') && !PREAMBLE_HEADS.has(before[firstBefore] ?? '')) {
      head = headAt(leadOf(pieceStart(start)));
      if (!PREAMBLE_HEADS.has(written[head] ?? '')) return false;
    }
    // (Nor what someone else will not need: "Here's what the minister won't need:".)
    // ("the client's board" is the client's own.)
    if (written.slice(head, start).some((word, offset, list) => THIRD_PARTIES.has(word) && !['client', 'clients', 'customer', 'our', 'my'].includes(list[offset - 1] ?? ''))) return false;
    // (Not two lists: "Sources we used and those we dropped:".)
    return !written.slice(head, start).some((word, offset, list) => ['and', 'but', 'or'].includes(word)
      && ['ones', 'those', 'these', 'what', 'others', 'some', 'rest'].includes(list[offset + 1] === 'the' ? list[offset + 2] ?? '' : list[offset + 1] ?? ''));
  };
  // Whether the clause before ended inside an exclusion whose own words only introduced a list, right before a colon, or was
  // only an exclusion stated after its object. The exclusion then covers the list after the colon ("exclude the following
  // sources: blogs, forums"; "not needed: polling methodology").
  let carried = false;
  // The same over the bulleted lines after a line that ends with such a colon ("Not needed:\n- stock prices\n- news"), and how
  // many lines it has covered.
  let bulletCarried = false;
  let bulletLines = 0;
  // Whether the last line without a bullet ended with a colon after a time limit or a condition ("the following applies until further notice,
  // pending the client's legal review:"), which times the bulleted lines under it.
  let timedLines = false;
  let carriedVerb = false;
  let carriedAway = false;
  // Whether the clause before was a list of nouns a carried exclusion covered whole, so that the next clause after a semicolon goes on with
  // it ("Exclusions: crypto; dark web; anything on the election").
  let listCarry = false;
  // Whether that list followed an exclusion that opened its clause rather than a label, so that only a short list goes on with it.
  let listCarryShort = false;
  // Whether the last line without a bullet was a bare "Never:" (see admissible).
  let neverLabel = false;
  // Whether the last line without a bullet was a label of results ("Screening results:"), whose bulleted lines report findings, and
  // whether the line being read has one before a colon.
  let resultsCarried = false;
  let resultsLine = false;
  let resultsLineAt = -1;
  let resultsSentence = false;
  // How many exclusions had been recorded when the clause before began: whether that clause excluded something (see narrativeWords).
  let exclusionsBefore = 0;
  // Whether the text takes back an instruction it reports from before (see admissible).
  const superseded = REVERSAL.test(allText);
  // Whether the questions in the text choose the work rather than report results (see refusal in the loop), worked out once.
  let choosing: boolean | undefined;
  const choosingWork = () => {
    if (choosing === undefined) {
      choosing = / (?:do|does|did) (?:we|you|they|the client) (?:want|need)| (?:scope|include|includes|dd|due diligence|plan|brief|workstreams?|deal) /.test(allText)
        && !RESULT_HEADING.test(allText) && !/ (?:yes|yep|yeah) (?:\d+|one|two|three|four|five|several|many|some) /.test(allText);
    }
    return choosing;
  };
  // The short questions answered "yes" in the next sentence (see refusal in the loop), found once.
  let yesAnswered: number[] | undefined;
  const answeredYes = () => {
    if (!yesAnswered) {
      const answerOf = (at: number) => {
        let next = at + 1;
        while (next < all.length && all[next].sentence === all[at].sentence) next += 1;
        return all[next]?.words[0] ?? '';
      };
      yesAnswered = all.map((other, at) => other.question && other.words.length <= 8 && (at + 1 >= all.length || all[at + 1].sentence !== other.sentence)
        && ['yes', 'yep', 'yeah', 'y', 'sure', 'definitely', 'absolutely'].includes(answerOf(at)) ? at : -1).filter(at => at >= 0);
    }
    return yesAnswered;
  };
  // The sentences a later one takes back (see RETRACT_LATER): their exclusions do not hold, and the taking back excludes nothing itself.
  const sentenceOrder = [...new Set(all.map(clause => clause.sentence))];
  const sentenceText = new Map<number, string>();
  // (Each piece and clause ends with a bar, so "scratch that" counts only where it ends one: not "ignore that last bit of the brief".)
  for (const clause of all) sentenceText.set(clause.sentence, `${sentenceText.get(clause.sentence) ?? ''} ${clause.words.map((word, at) => at > 0 && clause.opens[at] ? `| ${word}` : word).join(' ')} |`);
  const retracting = new Set(sentenceOrder.filter(sentence => RETRACT_LATER.test(`${sentenceText.get(sentence)} `) || TIME_REPLY.test(`${sentenceText.get(sentence)} `)));
  const retracted = new Set<number>();
  // (A sentence that opens with "scrap that" or "actually no" takes back only the sentence just before it, and only where that one asks to leave
  // something out; after a question or a plan, "scrap that" leaves out what it names: "The Telegram sweep? Scrap that.")
  const justBefore = new Set<number>();
  sentenceOrder.forEach((sentence, order) => {
    if (order === 0 || retracting.has(sentence)) return;
    const clauses = sentenceIndexes.get(sentence) ?? [];
    // (After a speaker's name: "Kasia: actually scrap that".)
    const first = clauses[0];
    const speaker = first !== undefined && clauses.length > 1 && (all[first].colonEnd || all[clauses[1]].afterColon) && all[first].words.length <= 4
      && all[first].words.every((word, index) => all[first].capitals[index] || /^\d/.test(word));
    const said = ` ${clauses.slice(speaker ? 1 : 0).map(at => all[at].words.map((word, index) => index > 0 && all[at].opens[index] ? `| ${word}` : word).join(' ')).join(' | ')} |`;
    if (!TAKE_BACK_OPENING.test(said)) return;
    // (An order whose "out" comes after its object asks too: "Leave the forums out. Actually scrap that.")
    const asked = (sentenceIndexes.get(sentenceOrder[order - 1]) ?? []).some(at => !all[at].question
      && (all[at].words.some((_word, index) => phrasesAt(wordsOf[at], index, all[at]).some(entry => entry.kind === 'negation'))
        || SPLIT_ORDER.test(` ${all[at].words.join(' ')} `)));
    if (!asked) return;
    retracting.add(sentence);
    justBefore.add(sentence);
  });
  // A wish someone overruled does not hold: a sentence that opens with the overruling takes back the ones before it ("The CFO wants the crypto out.
  // The CEO overruled him."), and one that overrules after a wish of its own takes back itself ("The client's CFO wanted the crypto wallets left out,
  // but the CEO overruled him"; "Legal wanted the police records dropped but the partner vetoed that"). Being overruled oneself changes nothing
  // ("We'll drop the forums. Legal tried to veto it but we overruled them").
  for (const sentence of sentenceOrder) {
    const said = ` ${sentenceText.get(sentence) ?? ''} `;
    const overruled = OVERRULED.exec(said);
    if (!overruled) continue;
    const lead = said.slice(0, overruled.index).replace(/\|/g, ' ').trim().split(/\s+/).filter(Boolean);
    if (lead.length <= 5 && !lead.some(word => OVERRULE_LEADS.has(word))) retracting.add(sentence);
    else retracted.add(sentence);
  }
  // A sentence that says when the team will take the work up again makes what it and the sentence before it leave out a time limit ("park the bank
  // statements for now; we'll pull them once it does").
  sentenceOrder.forEach((sentence, order) => {
    if (!RESUME_LATER.test(`${sentenceText.get(sentence)} `)) return;
    retracted.add(sentence);
    if (order > 0) retracted.add(sentenceOrder[order - 1]);
  });
  // (Where the taking back names what it takes back, only the sentences before it that name it: "nvm the smuggling thing, they DO want it after all"
  // takes back "and no smuggling stuff", not "also skip the company registry" before it.)
  const cuesOf = (sentence: number) => new Set((sentenceIndexes.get(sentence) ?? []).flatMap(at => all[at].words.flatMap((_word, index) =>
    phrasesAt(wordsOf[at], index, all[at]).filter(entry => entry.kind === 'cue').map(entry => entry.phrase))));
  sentenceOrder.forEach((sentence, order) => {
    if (!retracting.has(sentence)) return;
    const named = cuesOf(sentence);
    const window = sentenceOrder.slice(Math.max(0, order - 3), order).filter(earlier => !retracting.has(earlier));
    const naming = named.size ? window.filter(earlier => [...cuesOf(earlier)].some(cue => named.has(cue))) : [];
    if (naming.length) { for (const earlier of naming) retracted.add(earlier); return; }
    // (Wanting it for a use points at the sentence just before: "Don't redact the bank account numbers in the annex; the client needs them for the
    // freezing application" keeps "Leave the personnel side out of it" before them.)
    const said = `${sentenceText.get(sentence)} `;
    const reach = justBefore.has(sentence) || (NEEDED_FOR.test(said) && !RETRACT_LATER.test(said.replace(NEEDED_FOR, ' '))) ? 1 : 2;
    for (let back = 1; back <= reach && order - back >= 0; back += 1) if (!retracting.has(sentenceOrder[order - back])) retracted.add(sentenceOrder[order - back]);
  });
  // An exclusion for some of the subjects only, where the others keep it, is a narrowing: the clauses on a line under a label that names whom
  // it is for ("- Pennant only: leave out forums and online chatter"; "- Bałtyk only: no shareholder register, they sent it") and on the bulleted
  // lines under such a label alone, a clause that leaves something out for named subjects only ("skip the court filings for Mzansi only"), and
  // one that opens by naming its subject where another line gives the others the full treatment ("For Nordspår, skip the news coverage" ⏎
  // "Bergkvist and the Latvians get the full treatment, press included"). Their exclusions are set aside.
  const scoped = new Set<number>();
  {
    // (A name, written with a capital, that is no cue: "Mzansi", "Kasyno Bałtyk"; not "Media only:".)
    // ("For the Vientiane one only": "one" stands for the subject.)
    // (After the name, a plain noun for what it names: "For the Mirovia entities only".)
    const SUBJECT_HEADS = new Set(['entities', 'entity', 'group', 'targets', 'target', 'side', 'units', 'unit', 'offices', 'office', 'branch', 'branches', 'operations',
      'ops', 'properties', 'project', 'projects', 'deal', 'case', 'matter', 'plant', 'plants', 'mine', 'mines', 'accounts', 'arm', 'arms', 'division', 'divisions']);
    // (In a text typed without capitals, a word that is no cue, no deliverable, no place outside the scope, no head of a subject and none of
    // CASELESS_STOPS: "for velora pharma only"; "for the mirovia entities only"; not "for this job only".)
    const plainName = (at: number, index: number) => caseless && /^[a-z]/.test(all[at].words[index] ?? '') && !CASELESS_STOPS.has(all[at].words[index])
      && !DELIVERABLES.has(all[at].words[index]) && !OUT_OF_PLACES.has(all[at].words[index]) && !SUBJECT_HEADS.has(all[at].words[index])
      && !phrasesAt(wordsOf[at], index, all[at]).some(entry => entry.kind === 'cue');
    const named = (at: number, from: number, to: number) => to > from && all[at].words.slice(from, to).every((word, offset) => ['and', 'the', 'for', 'one', 'ones'].includes(word)
      || (all[at].capitals[from + offset] && !DELIVERABLES.has(word) && !OUT_OF_PLACES.has(word)
        && !phrasesAt(wordsOf[at], from + offset, all[at]).some(entry => entry.kind === 'cue'))
      || plainName(at, from + offset)
      || (SUBJECT_HEADS.has(word) && offset > 0 && (all[at].capitals[from + offset - 1] || plainName(at, from + offset - 1))
        && !phrasesAt(wordsOf[at], from + offset, all[at]).some(entry => entry.kind === 'cue')));
    const fullScope = / (?:full (?:treatment|scope|coverage|package|works|check|checks|review|workup|vetting|due diligence|dd|search|sweep)|the works|everyone else|everybody else|all the others|the others get|the rest get) /;
    const leaving = new Set(['skip', 'no', 'drop', 'exclude', 'leave', 'omit', 'don', 'dont', 'not', 'without', 'ignore', 'cut', 'remove', 'forget']);
    const othersKeep = / (?:for )?(?:the )?(?:other (?:two|three|four|five|six|ones)|others|rest of them)\b.{0,40}?\b(?:keep|need|needs|get|gets|do|run|include|want|stay|stays)\b/;
    // The lines that give the others the full treatment and the clauses that keep the work for them, found once.
    let keepers: { fullLines: number[]; keeps: number[] } | undefined;
    const othersCovered = (line: number, at: number) => {
      if (!keepers) {
        keepers = { fullLines: [...new Set(all.filter(other => fullScope.test(` ${other.words.join(' ')} `)).map(other => other.line))],
          keeps: all.map((other, index) => othersKeep.test(` ${other.words.join(' ')} `) ? index : -1).filter(index => index >= 0) };
      }
      return keepers.fullLines.some(other => other !== line) || keepers.keeps.some(index => index !== at);
    };
    all.forEach((clause, at) => {
      const list = clause.words;
      const onlyLabel = (clause.colonEnd || (at + 1 < all.length && all[at + 1].afterColon && all[at + 1].sentence === clause.sentence)) && list.length >= 2 && list.length <= 6
        && ((['only', 'alone'].includes(list[list.length - 1]) && named(at, list[0] === 'for' ? 1 : 0, list.length - 1)) || (list[0] === 'only' && named(at, list[1] === 'for' ? 2 : 1, list.length)));
      if (onlyLabel) {
        // (The clauses after it on its line; a line's clauses come together.)
        const rest: number[] = [];
        for (let index = at + 1; index < all.length && all[index].line === clause.line; index += 1) rest.push(index);
        for (const index of rest) scoped.add(index);
        // (A label alone on its line covers the bulleted lines under it.)
        if (!rest.length) for (let next = at + 1; next < all.length && all[next].bullet && !all[next].blank; next += 1) scoped.add(next);
        return;
      }
      // ("skip the court filings for Mzansi only"; "no shareholder register for Bałtyk only".)
      for (let index = 1; index < list.length; index += 1) {
        if (list[index] !== 'for') continue;
        let end = index + 1;
        while (end < list.length && end - index <= 4 && !['only', 'alone'].includes(list[end]) && !clause.opens[end]) end += 1;
        if (!['only', 'alone'].includes(list[end]) || !named(at, index + 1, end)) continue;
        let start = index;
        while (start > 0 && !clause.opens[start]) start -= 1;
        if (list.slice(start, index).some(word => leaving.has(word))) scoped.add(at);
      }
      // ("For Mr. Ferraz only, skip the social media review"; "Out of scope: for Yeti Trails only, no director profiles"; without the comma when
      // what is left out comes next: "For Acme only skip the crypto stuff".)
      if (list[0] === 'for') {
        const only = list.findIndex(word => word === 'only' || word === 'alone');
        if (only >= 2 && only <= 5 && (only + 1 >= list.length || clause.opens[only + 1] || leaving.has(list[only + 1])) && named(at, 1, only)) { scoped.add(at); return; }
      }
      // ("For Nordspår, skip the news coverage", where another line gives the others the full treatment; "for Greenloop, leave out the news monitoring;
      // for the other two, keep it running daily".)
      for (let start = 0; start < list.length; start += 1) {
        if (list[start] !== 'for' || !(start === 0 ? at === 0 || all[at - 1].sentence !== clause.sentence : clause.opens[start])) continue;
        let end = start + 1;
        while (end < list.length && !clause.opens[end] && end <= start + 4) end += 1;
        if (end < list.length && clause.opens[end] && named(at, start + 1, end) && !list.slice(start + 1, end).includes('for') && othersCovered(clause.line, at)) {
          scoped.add(at);
          break;
        }
      }
    });
    // An exclusion for one version of the product, where a sentence near it gives another version all of it, is a handling rule ("for the one-pager
    // to the CEO, leave out the AIS charts and the port-call tables" ⏎ "The analysts' version keeps everything at full detail"; "Works council copy: no
    // employee names, no salary bands" ⏎ "HR gets the unredacted version as usual").
    {
      const said = (sentence: number) => ` ${inSentence(sentence).map(other => other.words.join(' ')).join(' ')} `;
      const fuller = sentenceOrder.map((sentence, order) => FULLER_VERSION.test(said(sentence)) ? order : -1).filter(order => order >= 0);
      if (fuller.length) {
        sentenceOrder.forEach((sentence, order) => {
          if (fuller.includes(order) || !fuller.some(other => Math.abs(other - order) <= 2) || !VERSION_SCOPE.test(said(sentence))) return;
          for (const at of sentenceIndexes.get(sentence) ?? []) scoped.add(at);
        });
      }
    }
    // Lines labeled by the subject they are about, where a line for the others asks for it ("- Prato: we not need the trafficking risk check" ⏎
    // "- Porto and Łódź: please do it"; "- Lomé TV: no need for the propaganda review" ⏎ "- Accra stations: need it"): the exclusions on the other
    // subjects' lines are partial.
    {
      const subjectLabel = (at: number) => (at === 0 || all[at - 1].line !== all[at].line) && colonNext(at) && all[at].words.length >= 1 && all[at].words.length <= 5
        && (all[at].capitals.some(Boolean) || caseless) && !all[at].words.some((word, index) => LABEL_WORDS.has(word) || phrasesAt(wordsOf[at], index, all[at]).some(entry => entry.kind === 'cue'));
      const labels = all.map((_clause, at) => at).filter(subjectLabel);
      // (Labels that come back are speakers in a thread, not subjects: "Tomasz: ..." ⏎ "Leilani: ..." ⏎ "Tomasz: ...".)
      const texts = labels.map(at => all[at].words.join(' '));
      const speakers = new Set(texts).size !== texts.length;
      const affirming = labels.filter(at => /^(?:please |pls |and )?(?:do it|do them|need it|needs it|need them|keep it|keep them|include it|include them|want it|wants it|go ahead|full (?:treatment|scope|check|checks)|as planned|proceed|all of it|keep it running|run it)\b/
        .test(all[at + 1].words.join(' ')));
      if (labels.length >= 2 && affirming.length && !speakers) {
        const affirmed = new Set(affirming);
        for (const at of labels) {
          if (affirmed.has(at)) continue;
          for (let next = at + 1; next < all.length && all[next].line === all[at].line; next += 1) scoped.add(next);
        }
      }
    }
  }
  for (let clauseIndex = 0; clauseIndex < all.length; clauseIndex += 1) {
    const clause = all[clauseIndex];
    const words = wordsOf[clauseIndex];
    parsed.clauseAt = clauseIndex;
    const afterExclusion = clauseIndex > 0 && parsed.excludedCount > exclusionsBefore;
    exclusionsBefore = parsed.excludedCount;
    const firstOfSentence = clauseIndex === 0 || all[clauseIndex - 1].sentence !== clause.sentence;
    // A line without a bullet, a bulleted header of its own ("- In scope:"; "- Key ask - the shareholder register"; "- Needed:
    // court filings") or a blank line after the list ends it.
    if (firstOfSentence && (!clause.bullet || clause.colonEnd || (clause.blank && bulletLines > 0) || sectionHead(clause, clauseIndex))) bulletCarried = false;
    if (!clause.bullet && firstOfSentence) neverLabel = clause.colonEnd && clause.words.length <= 2 && clause.words[0] === 'never';
    if (!clause.bullet && firstOfSentence) {
      const line = inSentence(clause.sentence);
      const lineWords = line.flatMap(other => other.words);
      timedLines = line[line.length - 1].colonEnd && (TIME_LIMIT.test(lineWords.join(' ')) || lineWords.some((word, at) => ['pending', 'unless'].includes(word)
        || (word === 'until' && lineWords[at + 1] !== 'further') || (word === 'if' && !['possible', 'needed', 'necessary'].includes(lineWords[at + 1] ?? ''))));
    }
    // (A label of results also reaches the sentences after a semicolon on its line: "status: no joy from the DDA; no arrests; no comment".)
    // (Read as corrected too: "Resuts for the Asunción casino operator:".)
    const resultsLabel = clause.afterColon && clauseIndex > 0 && colonNext(clauseIndex - 1)
      && (all[clauseIndex - 1].words.some(word => RESULT_LABELS.has(word)) || wordsOf[clauseIndex - 1].some(word => RESULT_LABELS.has(word) || RESULT_LABELS.has(`${word}s`)));
    if (!clause.bullet && firstOfSentence && !(clause.afterSemicolon && resultsLine)) resultsCarried = clause.colonEnd && (clause.words.some(word => RESULT_LABELS.has(word))
      || words.some(word => RESULT_LABELS.has(word) || RESULT_LABELS.has(`${word}s`)));
    // (And the short sentences after a full stop on its line that only say what was not found: "Screening results: no sanctions hits. No shell
    // company indicators.")
    if (firstOfSentence) resultsSentence = !clause.afterSemicolon && resultsLine && clause.line === resultsLineAt
      && ['no', 'nothing', 'none', 'nil', 'zero'].includes(clause.words[0] ?? '') && !['need', 'needed', 'longer', 'more', 'further'].includes(clause.words[1] ?? '');
    if (firstOfSentence && !clause.afterSemicolon && !resultsSentence) resultsLine = false;
    if (resultsLabel) {
      resultsLine = true;
      resultsLineAt = clause.line ?? -1;
    }
    // A question that asks politely ("can you skip the news?", "why don't we drop the forums?", "shall we leave out the bank data?"), and a
    // sentence left open by the words after it in the sentence or the next short one ("not sure", "TBC", "your call").
    const politeOpener = (opened: Clause) => (['can', 'could', 'would', 'will'].includes(opened.words[0] ?? '') && ['you', 'u', 'we'].includes(opened.words[1] ?? ''))
      || (opened.words[0] === 'why' && ['don', 'dont', 'not'].includes(opened.words[1] ?? '')) || (opened.words[0] === 'shall' && opened.words[1] === 'we')
      || (opened.words[0] === 'would' && opened.words[1] === 'you' && opened.words[2] === 'mind');
    // (So does its second half after "but": "Can we do the Kalahari Solar update like last time but without the election section?")
    const politeAsk = politeOpener(clause) || (clauseIndex > 0 && all[clauseIndex - 1].sentence === clause.sentence && all[clauseIndex - 1].brokenBy === 'but'
      && Boolean(all[clauseIndex - 1].question) && politeOpener(all[clauseIndex - 1])
      // (Not one that asks what, why or whether: "Can you tell me why they want the update but without the election section?")
      && !all[clauseIndex - 1].words.slice(2).some(word => WH.has(word) || QUESTIONS.has(word) || ['whether', 'if'].includes(word)));
    const sentenceWords = inSentence(clause.sentence).flatMap(other => other.words);
    // Whether the sentence offers a suggestion of one's own rather than the client's decision (see admissible), worked out once for the clause.
    let ownSuggestion: boolean | undefined;
    const suggestionOnly = () => {
      if (ownSuggestion === undefined) {
        const said = ` ${sentenceWords.join(' ')} `;
        ownSuggestion = /\b(?:my|our) (?:own )?(?:suggestion|proposal|recommendation|idea|two cents)\b|\bnot the client s\b|\bnot (?:a|the) client (?:request|decision|ask)\b/.test(said)
          && !/\b(?:was|were) (?:my|our) (?:own )?(?:idea|suggestion|proposal)\b/.test(said);
      }
      return ownSuggestion;
    };
    const nextSentence: Clause | undefined = inSentence(clause.sentence + 1)[0];
    const unsure = UNSURE.test(` ${sentenceWords.join(' ')} `) || (nextSentence !== undefined && nextSentence.words.length <= 6 && UNSURE.test(` ${nextSentence.words.join(' ')} `));
    // Whether the words that leave the sentence open come later in the clause, after another negation that opens after "and", "but" or "so"
    // past `from`: they leave that one open, not the one before it.
    const laterHedged = (from: number) => {
      const hedge = clause.words.findIndex((_word, at) => at > from && UNSURE.test(` ${clause.words.slice(at, at + 5).join(' ')} `) && !UNSURE.test(` ${clause.words.slice(at + 1, at + 5).join(' ')} `));
      if (hedge < 0) return false;
      return clause.words.slice(from, hedge).some((word, offset) => ['and', 'but', 'so'].includes(word)
        && clause.words.slice(from + offset + 1, hedge).some((_next, shift) => phrasesAt(wordsOf[clauseIndex], from + offset + 1 + shift, clause).some(other => other.kind === 'negation')));
    };
    // A short question of nouns that the next sentence refuses ("Social media? No thanks.") excludes what it names, and so does a
    // question whether to take something that the next sentence answers no ("Do we need the market data? No."; "Police sources: worth
    // including? Nope."; "Deepfake check — do we need it? No."; "Q: include the market data? A: no, leave it.").
    // (The refusal is the next sentence's first piece: "Live monitoring? No thanks — the client has a vendor for that." A bare "no" or
    // "nope" refuses only a question whether to take something: after "Arrests?" it may report a finding.)
    // ("Kemal asked whether we should also pull the contractor's share price history. Answer: no"; "You asked whether we want the bot
    // activity on the hashtag. We don't.": a question reported without its mark, whether to take something.)
    const askedIn = (other: Clause) => other.question ? -1 : other.words.findIndex((word, index) => ['whether', 'if'].includes(word)
      && other.words.slice(Math.max(0, index - 3), index).some(before => ['asked', 'asks', 'asking', 'wondered', 'wondering', 'queried', 'know', 'checking', 'checked'].includes(before)));
    // Who would take it and how, after "whether": "we should also", "the client wants to". Where it ends, or -1.
    const askedFrame = (list: readonly string[], from: number) => {
      let at = from;
      if (['we', 'you', 'u', 'i'].includes(list[at] ?? '')) at += 1;
      else if (list[at] === 'the' && ['client', 'team'].includes(list[at + 1] ?? '')) at += 2;
      else return -1;
      while (['should', 'shall', 'would', 'could', 'can', 'need', 'needs', 'want', 'wants', 'to', 'also', 'still', 'really', 'even', 'ought'].includes(list[at] ?? '')) at += 1;
      return at;
    };
    const askedAt = askedIn(clause);
    // ("whether we should also pull ...": "also" breaks the clause, so the question goes on in the next.)
    const askedClause = clauseIndex > 0 ? all[clauseIndex - 1] : undefined;
    const askedBefore = askedAt < 0 && !clause.question && askedClause !== undefined && askedClause.sentence === clause.sentence && ['also', 'then'].includes(askedClause.brokenBy ?? '')
      && askedIn(askedClause) >= 0 && askedFrame(askedClause.words, askedIn(askedClause) + 1) === askedClause.words.length;
    // Whether the clause is a short question of nouns that the answer turns down with a bare "no" ("And the financials? Banking relationships?" ⏎
    // "No, no."): it names what it asks about without asking for it, and the bare "no" excludes nothing either (see below).
    let questionDeclined = false;
    // A question that asks why, or one in the negative, doubts more than it asks: what it names is only mentioned ("Why are we profiling every foreman
    // at a Swindon groundworks contractor? We shouldn't be."; "Why would we rebuild the shareholder register ...? We wouldn't."; "Isn't the aircraft
    // tracking out of scope for a Tocumen airline-catering supplier? It is."). Not "why don't we" or "why not", which suggest.
    // A label that a result answers names a check already done, not a request ("Regulatory screening: done, no issues (see attached)").
    const labelDone = colonNext(clauseIndex) && clause.words.length <= 5 && ['done', 'completed', 'complete', 'finished', 'cleared', 'clear', 'passed', 'closed']
      .includes(all[clauseIndex + 1]?.words[0] ?? '') && all[clauseIndex + 1]?.sentence === clause.sentence;
    const doubting = clause.question && ((clause.words[0] === 'why' && !['don', 'dont', 'not', 'can', 'cant', 'won', 'wont'].includes(clause.words[1] ?? ''))
      || (['isn', 'aren', 'doesn', 'wasn', 'weren', 'isnt', 'arent', 'doesnt'].includes(clause.words[0] ?? '') && clause.words[1] === 't' || ['isnt', 'arent', 'doesnt'].includes(clause.words[0] ?? '')));
    // A question that checks an exclusion names what it asks about without asking for it, so it keeps nothing from an exclusion before it ("Lena:
    // confirming crypto is out?"; "So the forums are out, right?"; "Is the share price still excluded?").
    const confirming = clause.question && CONFIRMING.test(` ${clause.words.join(' ')} `);
    // (A question cut off before its mark asks all the same, where it opens with its frame and an answer follows: "Do you want us to look at the, um,
    // the whole pump narrative on Twitter—" ⏎ "No. No narrative work, no bot analysis.")
    const unmarked = !clause.question && (clauseIndex + 1 >= all.length || all[clauseIndex + 1].sentence !== clause.sentence)
      && QUESTION_FRAMES.some(frame => frame.length >= 3 && frame.every((word, offset) => clause.words[offset] === word));
    const refusal = (() => {
      if (!clause.question && !unmarked && askedAt < 0 && !askedBefore) return undefined;
      let answerAt = clauseIndex + 1;
      while (answerAt < all.length && all[answerAt].sentence === clause.sentence) answerAt += 1;
      // (Past more short questions of nouns: "And the financials? Banking relationships? ⏎ No, no.")
      const shortQuestion = (at: number) => at < all.length && all[at].question && inSentence(all[at].sentence).flatMap(other => other.words).length <= 6
        && !all[at].words.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word));
      while (clause.question && shortQuestion(answerAt)) {
        const sentence = all[answerAt].sentence;
        while (answerAt < all.length && all[answerAt].sentence === sentence) answerAt += 1;
      }
      if (answerAt < all.length && all[answerAt].words.length === 1 && ['a', 'answer'].includes(all[answerAt].words[0]) && colonNext(answerAt)) answerAt += 1;
      // (A speaker's name before the answer in a transcript: "Tomasz: do we bother with the executive bios? Leilani: no, waste of time"; "10:03 Pooja
      // Iyer: No, no.")
      else if (answerAt + 1 < all.length && all[answerAt].words.length <= 7 && all[answerAt].words.filter(word => !/^\d/.test(word)).length <= 3
        && (all[answerAt].capitals[0] || /^\d/.test(all[answerAt].words[0] ?? '')) && colonNext(answerAt) && all[answerAt + 1].sentence === all[answerAt].sentence
        && !all[answerAt].words.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word))) answerAt += 1;
      const answer = all[answerAt];
      if (!answer) return undefined;
      const nextOpen = answer.opens.findIndex((open, at) => at > 0 && open);
      // (A stance or "we'd say" before it, and "either" or "too" after it, change nothing: "Honestly no"; "We'd say no"; "Not needed either".)
      const firstPiece = answer.words.slice(0, nextOpen > 0 ? nextOpen : answer.words.length).join(' ')
        .replace(/^(?:(?:honestly|frankly|definitely|certainly|absolutely|really|so) )?(?:(?:we|i) (?:d|would) say )?/, '').replace(/ (?:either|too|as well)$/, '');
      // ("Answer from client is no"; "the client says no".)
      const reply = /^(?:the )?(?:answer|reply|response)(?: from (?:the )?(?:client|customer|boss|team|legal))? (?:is|was) (?:no|nope)$|^(?:the )?(?:client|customer|boss|legal|team) (?:says|said) no$/.test(firstPiece) ? 'no' : firstPiece;
      // ("No, not needed"; "nope, not for this one"; "no, waste of time": a bare "no" the next piece makes a refusal.)
      const secondEnd = nextOpen > 0 ? answer.opens.findIndex((open, at) => at > nextOpen && open) : -1;
      const secondPiece = nextOpen > 0 ? answer.words.slice(nextOpen, secondEnd > 0 ? secondEnd : answer.words.length).join(' ') : '';
      // (A bare "no" among answers of "yes" to other questions of the kind is a choice too: "do we want vessel tracking? yes. crew agencies? yes. ⏎ Red Sea
      // security outlook? no, the client's insurers cover that"; "1. Corporate structure? Yes ... 3. Financial statements / bank analysis? No".)
      // (Only where the questions choose the work, not report results: not "Sanctions hits? No. Adverse media? Yes."; "Arrests? No. Convictions? Yes, two.")
      const series = choosingWork() && ['no', 'nope', 'nah', 'n'].includes(reply.split(' ')[0] ?? '') && answeredYes().some(at => at !== clauseIndex);
      const declined = REFUSALS.has(reply) || series || (['no', 'nope', 'nah'].includes(reply) && (REFUSALS.has(secondPiece)
        || ['waste of time', 'a waste of time', 'not worth it', 'not worth the time', 'not for this one', 'not for this job', 'not on this one', 'not relevant', 'irrelevant'].includes(secondPiece)));
      const refuses = declined || ['no', 'nope', 'nah', 'no way', 'not really', 'no we don t', 'no we dont', 'no it s not', 'no its not', 'we don t', 'we dont', 'we do not',
        'no we do not'].includes(reply);
      if (!refuses) return undefined;
      const verbless = (list: readonly string[]) => !list.some((word, at) => (CLAUSE_VERBS.has(word) && !(word === 'think' && ['tank', 'tanks'].includes(list[at + 1] ?? ''))) || SUBJECTS.has(word));
      const lastOfSentence = clauseIndex + 1 >= all.length || all[clauseIndex + 1].sentence !== clause.sentence;
      if (askedAt >= 0 || askedBefore) {
        // Who would take it, how, then what: "whether we should also pull ..."; "if the client wants ...".
        let at = askedBefore ? 0 : askedFrame(clause.words, askedAt + 1);
        if (at < 0 || (!askedBefore && at <= askedAt + 2)) return undefined;
        if (['pull', 'include', 'cover', 'add', 'keep', 'use', 'do', 'run', 'get', 'track', 'monitor', 'chase', 'collect', 'gather'].includes(clause.words[at] ?? '')) at += 1;
        const object = clause.words.slice(at);
        return lastOfSentence && object.length && object.length <= 10 && DETERMINERS.has(object[0]) && verbless(object)
          && !object.some(word => ENABLERS.has(word) || LOGISTICS_HEADS.has(word)) ? { from: at, to: clause.words.length } : undefined;
      }
      // A question of nouns alone. (A bare "no" refuses one that names a part of the work: "Think-tank stuff? No - they all take party money".)
      // (Not one the answer goes on to report a finding for: "Police stuff? No, nothing came up".)
      const answerWords = inSentence(answer.sentence).flatMap(other => other.words).join(' ');
      // (Nor one whose answer the next sentence explains as not wanted: "Port data? No. The client doesn't care how the fabric gets in".)
      const after = inSentence(answer.sentence + 1).flatMap(other => other.words).join(' ');
      const unwanted = answer.words.length <= 2 && /^(?:(?:the )?(?:client|customer|we|they|i)(?: really)? (?:doesn t|don t|does not|do not|dont|doesnt) (?:care|need|want)|(?:that s|that is|it s|it is) (?:not relevant|irrelevant|not needed))\b/.test(after);
      const part = (['stuff', 'material', 'materials', 'angle', 'bit', 'side', 'section', 'workstream', 'strand'].includes(clause.words[clause.words.length - 1] ?? '') || unwanted)
        && !CLEAN_RESULT.test(answerWords) && !/\b(?:nothing|none|no(?:ne)?thing|zero)\b/.test(answerWords.replace(/^\w+/, ''));
      // (Not a proposal to leave it out, which a "no" turns down: "Drop the crypto stuff? No.")
      if ((declined || part) && lastOfSentence && clause.words.length <= 4 && !QUESTION_OPENERS.has(clause.words[0] ?? '') && verbless(clause.words)
        && !PROPOSED_CUTS.has(clause.words[0] ?? '')) return { from: 0, to: clause.words.length };
      // A question whether to take something: its frame, then what it names or a pronoun for what came before it.
      const frameIn = (list: readonly string[]) => QUESTION_FRAMES.find(frame => frame.every((word, offset) => list[offset] === word));
      // ("Police sources: worth including?": the label before the colon is what is asked about.)
      const next = all[clauseIndex + 1];
      if (colonNext(clauseIndex) && next !== undefined && (clauseIndex + 2 >= all.length || all[clauseIndex + 2].sentence !== clause.sentence)) {
        const frame = frameIn(next.words);
        if (frame && next.words.slice(frame.length).every(word => QUESTION_PRONOUNS.has(word)) && clause.words.length <= 8 && verbless(clause.words)) return { from: 0, to: clause.words.length };
      }
      if (!lastOfSentence) return undefined;
      // ("Deepfake check — do we need it?": the piece before the frame is what is asked about.)
      for (let start = 1; start < clause.words.length; start += 1) {
        if (!clause.opens[start]) continue;
        const frame = frameIn(clause.words.slice(start));
        if (frame && clause.words.slice(start + frame.length).every(word => QUESTION_PRONOUNS.has(word)) && start <= 5 && verbless(clause.words.slice(0, start))) return { from: 0, to: start };
      }
      // (The frame may open the clause or its last piece: "Re the Gdansk shipyard dossier - do we want the director profiles? Nope."; what it
      // names may run to ten words: "Do we need the AIS data for the tankers going through Hormuz? No".)
      let lastPiece = clause.words.length - 1;
      while (lastPiece > 0 && !clause.opens[lastPiece]) lastPiece -= 1;
      for (const frameStart of lastPiece > 0 ? [0, lastPiece] : [0]) {
        const frame = frameIn(clause.words.slice(frameStart));
        // (Up to what the work is for: "Do we need the Xinjiang regional political overlay, the police reports or the academic papers for a Jiangsu
        // inverter maker that sells only to Europe? No, no and no.")
        const whole = frame ? clause.words.slice(frameStart + frame.length) : [];
        const purpose = whole.findIndex((word, at) => at > 1 && word === 'for' && ['a', 'an'].includes(whole[at + 1] ?? ''));
        const object = purpose > 0 ? whole.slice(0, purpose) : whole;
        // (Not access, an approval or a piece of logistics: "Do they need social media access? No.", nor a way to work: "Do we need to contact the
        // CFO? No.")
        if (frame && object.length && object.length <= 14 && verbless(object) && !object.every(word => QUESTION_PRONOUNS.has(word))
          && !object.some(word => ENABLERS.has(word) || LOGISTICS_HEADS.has(word))
          && !(object[0] === 'to' && (CONDUCT.has(object[1] ?? '') || NO_CONDUCT.has(object[1] ?? '') || TRAVEL.has(object[1] ?? '')))) return { from: frameStart + frame.length, to: frameStart + frame.length + object.length };
      }
      // ("Is the company registry side needed? Honestly no": what is asked about stands between "is" and "needed".)
      const needed = /^(?:is|are) (.+) (?:needed|required|necessary|wanted|in scope|worth including|worth it)$/.exec(clause.words.join(' '));
      const middle = needed ? needed[1].split(' ') : [];
      if (needed && middle.length <= 10 && DETERMINERS.has(middle[0] ?? '') && verbless(middle) && !middle.some(word => ENABLERS.has(word) || LOGISTICS_HEADS.has(word))) {
        return { from: 1, to: 1 + middle.length };
      }
      if (clause.question && clause.words.length <= 6 && verbless(clause.words) && !QUESTION_OPENERS.has(clause.words[0] ?? '')) questionDeclined = true;
      return undefined;
    })();
    const refused = refusal !== undefined;
    const affirmed: string[] = [];
    const plain: string[] = [];
    parsed.affirmed.push(affirmed);
    // (A label that says what follows it is left out asks for nothing itself: see preambleLabel.)
    const preambleHere = preambleLabel(clauseIndex);
    // Whether the clause follows a label that names a field of logistics ("Travel:", "Logistics:", "Interpreter:").
    const logisticsField = clause.afterColon && clauseIndex > 0 && colonNext(clauseIndex - 1) && all[clauseIndex - 1].words.length <= 3
      && all[clauseIndex - 1].words.some(word => LOGISTICS_FIELDS.has(word));
    // Whether the clause stands on a header line that names people, addresses or times (see addressLines).
    const addressField = addressLines.has(clause.line);
    // ("“Leave the dark web stuff out of it,” as Ruth put it": an instruction quoted from someone names its cues, and asks for none of them.)
    const quotedInstruction: boolean[] = new Array(words.length).fill(false);
    for (let at = 0; at < words.length; at += 1) {
      if (!clause.quotes[at] || (at > 0 && clause.quotes[at - 1])) continue;
      let end = at;
      while (end + 1 < words.length && clause.quotes[end + 1]) end += 1;
      // (One that opens with a verb of leaving out, not a claim: "“No French troops remain anywhere in the region.” Is it true?")
      if (LEADS.has(clause.tokens[at] ?? '') && clause.tokens[at] !== 'should') quotedInstruction.fill(true, at, end + 1);
      at = end;
    }
    // The name of a field of a form, before the colon of its value on the same line, only mentions its cue ("Country: Bolivia").
    // (Every word names the field: "Target country:", "Country of incorporation:"; "Police sources:" names material.)
    const fieldName = (!clause.afterColon && (colonNext(clauseIndex) || clause.colonEnd) && clause.words.length <= 3 && FIELD_LABELS.has(clause.words[clause.words.length - 1] ?? '')
      && clause.words.every(word => FIELD_LABELS.has(word) || FIELD_MODIFIERS.has(word))) || preambleHere;
    // (The legal form at the end of a company's name names the company, not registry material: "Skip the shareholder register for Acme Ltd".)
    // (In a text typed without capitals, after a word that may be a name: "skip the shareholder register for acme ltd".)
    const nameSuffix = clause.words.map((word, at) => ['ltd', 'llc'].includes(word) && at > 0 && ((Boolean(clause.capitals[at]) && Boolean(clause.capitals[at - 1]))
      || (caseless && /^[a-z]/.test(clause.words[at - 1] ?? '') && !CASELESS_STOPS.has(clause.words[at - 1] ?? '')))
      && !clause.opens[at] && !DETERMINERS.has(clause.words[at - 1] ?? ''));
    // (So is the name of a field after a bar, before its value's colon: "TKT 1649 | Acme Ltd | without key leader profiles | prio 2 | director: Rafael".)
    const barLabel: boolean[] = new Array(clause.words.length).fill(false);
    if (!clause.afterColon && (colonNext(clauseIndex) || clause.colonEnd)) {
      let start = clause.words.length - 1;
      while (start > 0 && !clause.opens[start]) start -= 1;
      if (start > 0 && clause.bars?.[start] && clause.words.length - start <= 3) barLabel.fill(true, start);
    }
    // A clause with no word that can start a negation, an affirmation, an exclusion stated after its object or a list a colon
    // carries, and nothing carried into it, is read word by word without the rules below: every word counts.
    // ("kindly exclude the state elections context and also the stock market information": a noun phrase after "and also" goes on with the
    // exclusion before it; see below.)
    const alsoPrior = clauseIndex > 0 ? all[clauseIndex - 1] : undefined;
    const alsoCarried = afterExclusion && alsoPrior !== undefined && alsoPrior.sentence === clause.sentence && ['also', 'plus'].includes(alsoPrior.brokenBy ?? '')
      && ['and', 'or'].includes(alsoPrior.words[alsoPrior.words.length - 1] ?? '') && !clause.afterColon
      && (DETERMINERS.has(words[0] ?? '') || (BY_FIRST.get(words[0] ?? '') ?? []).some(entry => entry.kind === 'cue'))
      && !clause.words.slice(0, clause.opens.findIndex((open, at) => at > 0 && open) > 0 ? clause.opens.findIndex((open, at) => at > 0 && open) : words.length)
        .some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || RELATIVES.has(word) || WANTED_MARKS.has(word) || WELCOME.has(word));
    // (A sentence that carries the one before it over to more is read in full: see dittoFrom.)
    const dittoFrom = (() => {
      if (clauseIndex === 0 || all[clauseIndex - 1].sentence !== clause.sentence - 1) return -1;
      let at = 0;
      while (['and', 'oh', 'also', 'ok', 'okay', 'so'].includes(clause.words[at] ?? '')) at += 1;
      const ditto = DITTO_OPENERS.find(opener => opener.every((word, offset) => clause.words[at + offset] === word));
      return ditto ? at + ditto.length : -1;
    })();
    if (!carried && !refused && !alsoCarried && !(clause.bullet && bulletCarried) && !(clause.afterSemicolon && listCarry && !clause.bullet) && !(colonNext(clauseIndex) && answers[clauseIndex + 1])
      && !words.some(word => SPECIAL_FIRST.has(word)) && dittoFrom < 0
      // (Nor one that may wish something taken out: "They want the political exposure section gone entirely"; see below.)
      && !(clause.words.some(word => ['want', 'wants', 'wanted', 'need', 'needs', 'like', 'get'].includes(word)) && clause.words.some(word => WANTED_GONE.has(word)))) {
      const cueClaimed = new Map<string, number>();
      const claimed: boolean[] = new Array(words.length).fill(false);
      const mentioned = mentionedWords(clause, words, parsed.excludedPhrases, afterExclusion).map((told, at) => told || fieldName || barLabel[at] || nameSuffix[at] || logisticsField || addressField || quotedInstruction[at] || analystSpeech(clauseIndex)
      // (A question quoted from an earlier message asks for nothing now: "> Do they want us on the smuggling/trafficking side?".)
      || (Boolean(clause.replyQuote) && clause.question) || questionDeclined || doubting || confirming || labelDone || Boolean(clause.cites?.[at]));
      for (let index = 0; index < words.length; index += 1) {
        const here = phrasesAt(words, index, clause);
        // A deliverable named after "for" holds what is asked for and asks for nothing itself (see neutral below).
        let neutral = false;
        if (DELIVERABLES.has(words[index]) && words.slice(Math.max(0, index - 3), index).includes('for')) {
          neutral = true;
          for (let at = Math.max(0, index - 2); at <= index; at += 1) if (clause.opens[at]) neutral = false;
        }
        affirmed.push(PREFIX_WORDS[words[index]] ?? words[index]);
        plain.push(PREFIX_WORDS[clause.words[index]] ?? clause.words[index]);
        if (INFLECTED_CUES[clause.words[index]] && !mentioned[index]) parsed.inflectedLog.push({ clause: clauseIndex, index, category: INFLECTED_CUES[clause.words[index]] });
        recordWord(parsed, here, index, false, false, neutral, cueClaimed, claimed, mentioned[index]);
      }
      carried = false;
      listCarry = false;
      if (plain.length) parsed.affirmedText.push(plain.join(' '));
      continue;
    }
    // A span is what a negation or narrowing covers: the words after its phrase (which ends at phraseEnd) up to negatedUntil,
    // the end of its clause (see clauseEnd). A narrowing sets those words aside without excluding anything; one that opens a phrase
    // ends at the next comma (`fronted`). Inside a span, commas, "and" and "or" separate list items: `lastItem` counts the
    // words of the item before the last separator, `lastWord` is its last word, and `verbs` says the items are verbs.
    // `awaiting` says an aside after the phrase still holds back the verb it negates ("do not, under any circumstances,
    // pull ..."); `without` says the phrase is "without", which a contrast with "with" ends.
    let negatedUntil = -1;
    let phraseEnd = -1;
    let narrowing = false;
    // Whether the list item being read is qualified on its own (see qualified), which sets its words aside without narrowing the rest of
    // the span ("avoid investor decks or anything the company itself published since 2024").
    let itemNarrowing = false;
    // Whether the piece being read only names more of a qualified item before it, so its items keep that qualifier ("leave out anything older than 2015,
    // police reports and court records included").
    let elaborating = false;
    // In the list item being read, where a topic after its head starts and ends ("the Telegram angle on the Lviv think tank"), and the
    // categories of the cues that only qualify a kind of source in it ("gang propaganda videos"): both are set aside, not excluded (see
    // itemShape).
    let topicFrom = -1;
    let topicTo = -1;
    let itemSetAside = new Set<string>();
    let verbs = false;
    let fronted = false;
    let awaiting = false;
    let without = false;
    // Whether the phrase stands in an aside between dashes or brackets, which ends at the aside's end ("and — please do not include
    // any police reporting — the latest WHO situation reports").
    let parenthetical = false;
    // Whether the phrase stands in a later field of a record written with bars, which ends at the next bar ("TASKING 0412 | Szabo
    // Pharma Kft | excl. news | T+10 | contact: Reka"), unlike a list that opens the line ("no coup stuff | no regional outlook").
    let fieldNegation = false;
    // Whether the negation in force negates a verb ("don't", "never", "do not"), so that "without" in its span names what the verb needs, which
    // ends what it leaves out ("Do not run the screen without the sanctions check").
    let verbNegation = false;
    // A retraction ("ignore my earlier note", "disregard what I said") takes back the instruction after it ("ignore the earlier
    // instruction to skip Telegram"), up to the next "and", "or", "but" or "then" ("scratch that and skip the news" still excludes):
    // no negation before this index excludes.
    let retractedUntil = -1;
    // Whether the phrase that started the span opens a request ("Avoid the following: ..."), as opposed to describing ("tankers
    // avoid the following: ...").
    let phraseOpens = false;
    // Whether the last negation's subject is the team or the client ("for the Ankara client we don't need: ...").
    let phraseTeam = false;
    let item = 0;
    let lastItem = 0;
    // Whether the item being read began with the verb its negation held ("don't pull the company registry extracts or ..."), and the length
    // of the last item without it.
    let heldVerb = 0;
    let lastReach = 0;
    let lastWord = '';
    // How many words of the item came before a preposition that says what it is about, and the same for the last item ("the academic studies on rent caps,
    // and the think tank papers": a short head with its topic still makes a list).
    let itemHead = 0;
    let lastHead = 0;
    // A list of "not"s goes on with the exclusion ("don't use social media, not forums, not Telegram").
    let notList = false;
    // Whether the exclusion's object is a pronoun alone, which no list goes on from (see anaphor).
    let pronounObject = false;
    const claimed: boolean[] = new Array(words.length).fill(false);
    // An exclusion stated after its object ("financial background not needed", "social media is out of scope") covers up to two
    // words before it, with a determiner before them, back to a comma or a word that starts another phrase, and the whole of a
    // phrase that ends inside them ("dark web mentions can be skipped"). It describes instead in a question or a report, in the
    // past tense, before "to", "by", or "of"/"for" and someone other than the team, within four words after a relative pronoun,
    // after "whether", "if" or "why", and as an adjective before what it qualifies ("is a coup off the table?"; "the arrest was
    // unnecessary"; "companies not required to file"; "the vessels which the sanctions excluded"; "police using unnecessary
    // force"; "banks excluded from SWIFT"). A short label answered after its colon ("Market impact: not needed"), a short phrase
    // before "please no" ("social media, please no") and the object between "keep" or "leave" and "out" ("leave the banks out
    // for now") are excluded the same way.
    const post: boolean[] = new Array(words.length).fill(false);
    // Where each word's piece starts: the clause's start or the word after a comma.
    const pieceStarts: number[] = [];
    words.forEach((_word, index) => pieceStarts.push(index > 0 && !clause.opens[index] ? pieceStarts[index - 1] : index));
    // Where each word's piece ends, worked out once so a long piece costs no more than its length.
    const pieceEnds: number[] = new Array(words.length).fill(0);
    for (let at = words.length - 1; at >= 0; at -= 1) pieceEnds[at] = at + 1 < words.length && !clause.opens[at + 1] ? pieceEnds[at + 1] : at + 1;
    // Where a negation's span ends when nothing ends it sooner: the end of its clause. The clause is the parser's own (a sentence, or
    // the part of one before a colon or "but", "however", "while", "whereas", "then", "also" or "plus"); inside it the rules below end
    // the span at another order, a new clause, a contrast, a reason or what is wanted instead.
    const clauseEnd = words.length - 1;
    // A sentence that opens by carrying the one before it over to more ("The same goes for the breaking-news alerts"; "Same for the Telegram
    // channels"; "Ditto the share price"), where that one left something out, leaves out what it names too; not one that carries a time limit or a
    // condition ("The same goes for the bank account tracing: nothing on either until we hear from the prosecutor's office").
    if (dittoFrom > 0) {
      const from = dittoFrom;
      const before = clause.sentence - 1;
      const leftOut = parsed.negLog.some(entry => all[entry.clause]?.sentence === before);
      const held = inSentence(clause.sentence).some(other => other.words.some(word => ['until', 'unless', 'if', 'pending', 'once', 'till', 'til', 'when', 'after'].includes(word)));
      if (leftOut && !held && from < words.length && (DETERMINERS.has(words[from] ?? '') || QUANTIFIERS.has(words[from] ?? '') || ['anything', 'everything'].includes(words[from] ?? ''))) {
        post.fill(true, from, pieceEnds[from]);
      }
    }
    // A list of what is in and what is out, without verbs, leaves out what it marks "out" ("So misinformation in, live news out, police out";
    // "So: data in, invoices out").
    {
      const marked: { from: number; to: number; out: boolean }[] = [];
      let fits = true;
      for (let start = 0; start < words.length && fits; start = pieceEnds[start]) {
        let from = start;
        while (from < pieceEnds[start] && ['so', 'ok', 'okay', 'right', 'and', 'then', 'basically', 'i', 'e'].includes(clause.words[from])) from += 1;
        const last = clause.words[pieceEnds[start] - 1];
        const head = clause.words.slice(from, pieceEnds[start] - 1);
        if (['in', 'out'].includes(last) && head.length >= 1 && head.length <= 4 && !head.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || INSTRUCTIONS.has(stem(word))
          || COLLECTION_VERBS.has(word) || ['and', 'or', 'but'].includes(word))) marked.push({ from, to: pieceEnds[start] - 1, out: last === 'out' });
        else fits = false;
      }
      if (fits && marked.length >= 2 && marked.some(mark => mark.out) && marked.some(mark => !mark.out)) {
        for (const mark of marked) if (mark.out) for (let at = mark.from; at < mark.to; at += 1) post[at] = true;
      }
    }
    // What someone who asks wants removed, in the subjunctive, is left out ("Our client's legal director asks that social media be removed from the
    // scope of the Lille office-park acquisition review").
    for (let at = 1; at + 3 < words.length; at += 1) {
      if (clause.words[at] !== 'that' || !['asks', 'asked', 'request', 'requests', 'requested', 'insists', 'insisted', 'wants', 'prefers', 'preferred', 'proposes', 'proposed',
        'recommends', 'recommended', 'demands', 'demanded', 'requires', 'required', 'directs', 'directed', 'instructs', 'instructed'].includes(clause.words[at - 1])) continue;
      if (!taskerReports(clause.words, words, at - 1, clause.opens)) continue;
      const be = clause.words.slice(at + 2, at + 11).findIndex(word => word === 'be');
      if (be < 0) continue;
      const verb = clause.words[at + 2 + be + 1] ?? '';
      const particle = clause.words[at + 2 + be + 2] ?? '';
      if (!(['removed', 'excluded', 'dropped', 'omitted', 'cut', 'deleted', 'struck', 'descoped', 'scrapped', 'discontinued'].includes(verb) || (['left', 'taken', 'kept'].includes(verb) && particle === 'out'))) continue;
      const object = clause.words.slice(at + 1, at + 2 + be);
      if (object.some((word, offset) => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || clause.opens[at + 1 + offset] && offset > 0)) continue;
      for (let mark = at + 1; mark < at + 2 + be; mark += 1) post[mark] = true;
    }
    // What a piece names before its verb of leaving out, as a learner may write it, is left out ("The subsidiary and shell company structure please
    // exclude, our accountants already investigate this").
    for (let start = 0; start < words.length; start = pieceEnds[start]) {
      const end = pieceEnds[start];
      let verb = end - 1;
      if (['it', 'them', 'this', 'that', 'too', 'also'].includes(clause.words[verb] ?? '') && verb > start) verb -= 1;
      if (!['exclude', 'remove', 'skip', 'omit', 'ignore', 'delete', 'disregard'].includes(clause.words[verb] ?? '')) continue;
      let head = verb - 1;
      while (head > start && ['please', 'pls', 'plz', 'kindly', 'you', 'can', 'just'].includes(clause.words[head])) head -= 1;
      if (head === verb - 1 || head < start || !DETERMINERS.has(clause.words[start]) || head - start > 9) continue;
      if (clause.words.slice(start, head + 1).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || INSTRUCTIONS.has(stem(word)) || COLLECTION_VERBS.has(word))) continue;
      for (let at = start; at <= head; at += 1) post[at] = true;
    }
    // Whether the list item words[from, to] is a piece of field work or logistics rather than material ("Out of scope: physical
    // surveillance, site visits, interviews with staff"; "Avoid: vessel boarding, port visits"; "We will not need a police escort").
    const fieldItem = (from: number, to: number) => {
      let first = from;
      while (first < to && (DETERMINERS.has(words[first] ?? '') || QUANTIFIERS.has(words[first] ?? '') || ['physical', 'any', 'more', 'further', 'direct', 'in-person'].includes(clause.words[first] ?? ''))) first += 1;
      // (Its head only: "No individual profiles of drivers" leaves out profiles, whatever their topic.)
      let headEnd = to;
      // (An aside after it is no part of it: "no site visit (security)".)
      for (let at = first + 1; at <= to; at += 1) if ((TOPIC_PREPOSITIONS.has(clause.words[at]) || (clause.opens[at] && clause.asides[at])) && at > first) { headEnd = at - 1; break; }
      // (Logistics reads the item alone, from `from` to its head's end.)
      const item = clause.words.slice(from, headEnd + 1);
      return logistics(item, 0, headEnd + 1 - from) || FIELD_WORK.has(clause.words[first] ?? '') || item.some(word => FIELD_WORK.has(word) && word !== 'interviews');
    };
    // The shape of the list item words[from, to]: a head that names a kind of material with a cue, then a topic after "about", "on", "of"
    // and the like, which is what the request is about rather than what it leaves out ("scrap the Telegram angle on the Lviv think tank";
    // "No news coverage of the election please"; "skip the bank statements of the shell companies"), while after a head without a cue the
    // topic is what is left out ("anything about the bank"; "the section on regional politics"). In a head that mixes a kind of source
    // with other cues, the source is what is left out and the others only qualify it ("Don't include gang propaganda videos"; "skip the
    // election news coverage").
    const shapeOf = (from: number, end: number) => {
      // (Over LONG_CLAUSE words at most.)
      const to = Math.min(end, from + LONG_CLAUSE);
      let topicAt = -1;
      // ("an online reputation score for the firm": "for" before whom or what the work is about, not a time.)
      // (Not after a contrast, which keeps what follows it: "No sources other than court records for the Panama shell company".)
      // (And after a verb of what it is about: "the court filings covering the executives"; "the legislation that mentions the cartel"; "the payment
      // flows relating to the regime".)
      // (Only after a head with a cue of its own: "no point covering the share price of the company" covers the share price.)
      let cuedBefore = false;
      for (let at = from + 1; at <= to && topicAt < 0; at += 1) {
        cuedBefore = cuedBefore || phrasesAt(words, at - 1, clause).some(entry => entry.kind === 'cue');
        if ((TOPIC_PREPOSITIONS.has(clause.words[at])
          || ((TOPIC_LINKS.has(clause.words[at]) || (['that', 'which'].includes(clause.words[at]) && TOPIC_VERBS.has(clause.words[at + 1] ?? ''))) && cuedBefore)
          // (Whoever owns or runs what the head names says whose it is, as a possessor does: "Skip the forums run by the cartel"; "Skip the outlets owned
          // by the state"; "Skip the media outlets that the cable companies own".)
          || (cuedBefore && ((OWNING.has(clause.words[at]) && clause.words[at + 1] === 'by') || (['that', 'which'].includes(clause.words[at])
            && clause.words.slice(at + 1, at + 6).some((word, offset, after) => OWNING_VERBS.has(word) && after.slice(0, offset).every(between => !CLAUSE_VERBS.has(between)
              && !RELATIVES.has(between) && !['and', 'or', 'but'].includes(between))))))
          || (clause.words[at] === 'for' && !forTime(at)
          && (['the', 'a', 'an', 'its', 'their', 'his', 'her', 'each', 'every', 'all', 'both'].includes(clause.words[at + 1] ?? '') || Boolean(clause.capitals[at + 1]))
          && !clause.words.slice(from, at).some(word => ['other', 'except', 'rather', 'instead', 'than', 'besides', 'apart', 'but'].includes(word))))
          && !startsPhrase(at)) topicAt = at;
      }
      // (A verb's "-ing" form with a cue, then its object, reads like a head and its topic: "without fact-checking the government's figures".)
      for (let at = from; at < Math.min(to, from + 3) && topicAt < 0; at += 1) {
        if (/^[a-z]{3,}ing$/.test(clause.words[at] ?? '') && (DETERMINERS.has(words[at + 1] ?? '') || QUANTIFIERS.has(words[at + 1] ?? ''))
          && phrasesAt(words, from, clause).concat(...[...Array(at - from + 1).keys()].map(offset => phrasesAt(words, from + offset, clause))).some(entry => entry.kind === 'cue')) topicAt = at + 1;
      }
      const cuesIn = (start: number, end: number) => {
        const found: Entry[] = [];
        for (let at = start; at <= end; at += 1) for (const entry of phrasesAt(words, at, clause)) if (entry.kind === 'cue') found.push(entry);
        return found;
      };
      // (A container with a cue of its own makes its topic the material: "any facts about the strait tensions".)
      const container = topicAt > from && CONTAINER_HEADS.has(clause.words[topicAt - 1] ?? '');
      const headCues = topicAt > from && !container ? cuesIn(from, topicAt - 1) : [];
      const split = headCues.length > 0;
      const cues = split ? headCues : cuesIn(from, to);
      const sources = cues.filter(entry => SOURCE_CUES.has(entry.phrase));
      const sourceCategories = new Set(sources.map(entry => entry.category));
      // (A plain channel noun takes the category of whoever owns the channel: "official Russian government channels" leaves the government's
      // channels out, not the open web; "police sources".)
      const channels = cues.filter(entry => CHANNEL_CUES.has(entry.phrase));
      const owners = cues.filter(entry => !CHANNEL_CUES.has(entry.phrase) && !SOURCE_CUES.has(entry.phrase));
      const setAside = new Set(sources.length ? cues.filter(entry => TOPICAL_CATEGORIES.has(entry.category!) && !sourceCategories.has(entry.category)).map(entry => entry.category!)
        : channels.length && owners.length ? channels.filter(entry => !owners.some(owner => owner.category === entry.category)).map(entry => entry.category!) : []);
      if (container) for (const entry of cuesIn(topicAt - 1, topicAt - 1)) setAside.add(entry.category!);
      // (An activity that is no cue itself names how something is watched, not a kind of source to drop: "monitoring of Telegram - worth it?
      // Pass" leaves Telegram itself in.)
      if (!split && topicAt > from && ['monitoring', 'tracking', 'watching', 'surveillance'].includes(clause.words[topicAt - 1] ?? '')) for (const entry of cues) setAside.add(entry.category!);
      // (A possessor says whose material the head names: "the Kraków subsidiary's bank statements" leaves out bank statements, not the
      // subsidiary; "Exclude the cartel's Telegram channels". So does a modifier joined by a hyphen: "the central-bank rule changes" leaves
      // out rule changes.)
      const headEnd = split ? topicAt - 1 : to;
      for (let at = from; at < headEnd; at += 1) {
        if (!clause.hyphens?.[at]) continue;
        let compoundEnd = at;
        while (compoundEnd < headEnd && clause.hyphens?.[compoundEnd]) compoundEnd += 1;
        // (A compound verb before its object is no modifier: "fact-checking the government's figures".)
        if (DETERMINERS.has(words[compoundEnd + 1] ?? '') || QUANTIFIERS.has(words[compoundEnd + 1] ?? '') || /ing$/.test(clause.words[compoundEnd] ?? '')) { at = compoundEnd; continue; }
        const modifier = cuesIn(at, compoundEnd);
        const owned = cuesIn(compoundEnd + 1, headEnd);
        for (const entry of modifier) {
          if (owned.length && !owned.some(next => next.category === entry.category) && !owned.every(next => CHANNEL_CUES.has(next.phrase))) setAside.add(entry.category!);
        }
        at = compoundEnd;
      }
      for (let at = from; at < headEnd; at += 1) {
        for (const entry of phrasesAt(words, at, clause)) {
          const last = at + entry.words.length - 1;
          if (entry.kind !== 'cue' || !clause.possessives?.[last] || last >= headEnd) continue;
          // (Not before a plain channel noun that heads the phrase, which takes its owner's category: "Exclude the banks' own sites"; but "the
          // company's online reviews" are reviews.)
          const owned = cuesIn(last + 1, headEnd);
          if (owned.length && !owned.some(next => next.category === entry.category) && !(owned.every(next => CHANNEL_CUES.has(next.phrase)) && CHANNEL_CUES.has(words[headEnd] ?? ''))) setAside.add(entry.category!);
          // (Nor before a page or an account on a platform, which is web material whoever owns it: "no social media at all, not even the
          // company's LinkedIn page"; "nothing from social media, including the executives' accounts".)
          if (!owned.length && (clause.words.slice(last + 1, headEnd + 1).some(word => PLATFORMS.has(word))
            || (ONLINE_HEADS.has(clause.words[headEnd] ?? '') && clause.words.some((word, at) => PLATFORMS.has(word) || (word === 'social' && clause.words[at + 1] === 'media')
              || word === 'online')))) setAside.add(entry.category!);
        }
      }
      return { topicFrom: split ? topicAt : -1, topicTo: split ? to : -1, setAside };
    };
    const itemShape = (from: number, to: number) => {
      const shape = shapeOf(from, to);
      topicFrom = shape.topicFrom;
      topicTo = shape.topicTo;
      itemSetAside = shape.setAside;
      // ("ignore the forums and the crawl of the news sites": the topic is set aside whole, not left to count as asked for.)
      if (shape.topicFrom >= 0 && to > negatedUntil && from <= negatedUntil) negatedUntil = Math.min(to, negatedUntil + 4);
    };
    // Where the list item that starts at `from` ends: before the next comma, "and", "or" or "nor", taking in a short aside right after it
    // that qualifies it ("the 2019 shareholder register (outdated)").
    // Where a scan that has passed the first word after its start stops (see itemEndFrom). From there on each step depends on the words
    // alone, not on where the item began, so the stops are kept and a long run-on is scanned once rather than once per exclusion in it.
    const scanStops: number[] = [];
    const itemEndFrom = (from: number) => {
      // (In a run-on, the item also ends before another verb of the request or a clause: "forget about telegram check whether the leaked nato
      // memo is authentic".)
      // (Nor does it reach what the request is for or where something is left out of, or what is wanted instead: "no crew profiles for the AIS
      // sweep"; "cut the trade statistics section from the Cambodian rice smuggling brief"; "dont pull stock data just the company filings".)
      const goesOn = (end: number) => end + 1 < words.length && !clause.opens[end + 1] && !['and', 'or', 'nor'].includes(words[end + 1])
        // (A cue that is also a verb, right after another cue and before no object, is the head of a compound noun: "the news monitor on the port".)
        && !(end + 1 > from && ((instruction(end + 1) && end + 1 > from + 1 && words[end] !== 'to'
          // (Nor is a participle of owning before its owner: "Skip the forums run by the cartel".)
          && !(OWNING.has(clause.words[end + 1] ?? '') && clause.words[end + 2] === 'by')
          && !((phrasesAt(words, end + 1, clause).some(entry => entry.kind === 'cue') && phrasesAt(words, end, clause).some(entry => entry.kind === 'cue')
            && !DETERMINERS.has(words[end + 2] ?? '') && !QUANTIFIERS.has(words[end + 2] ?? ''))
            // (So is a verb after a noun before a topic, "for" or the end: "an online reputation score for the firm".)
            || (/^[a-z]{3,}$/.test(clause.words[end] ?? '') && !DETERMINERS.has(words[end] ?? '') && !FILLERS.has(words[end] ?? '') && !MODALS.has(clause.words[end] ?? '')
              && !SUBJECTS.has(words[end] ?? '') && !['to', 'and', 'or', 'then', 'not', 'never', 't'].includes(words[end] ?? '') && !/(?:ly|ed)$/.test(clause.words[end] ?? '')
              && (end + 2 >= words.length || Boolean(clause.opens[end + 2]) || TOPIC_PREPOSITIONS.has(clause.words[end + 2] ?? '') || ['for', 'and', 'or'].includes(clause.words[end + 2] ?? '')))))
          || ['whether', 'if', 'how', 'because', 'so', 'but', 'unless', 'until', 'just', 'only'].includes(words[end + 1]) || reasonOpens(end + 1)
          || (['for', 'from', 'in'].includes(words[end + 1]) && words.slice(end + 2, end + 8).some(next => DELIVERABLES.has(next) || OUT_OF_PLACES.has(next)))));
      let end = from;
      if (goesOn(end)) {
        end += 1;
        const passed: number[] = [];
        while (scanStops[end] === undefined) {
          passed.push(end);
          if (!goesOn(end)) break;
          end += 1;
        }
        const stop = scanStops[end] ?? end;
        for (const at of passed) scanStops[at] = stop;
        end = stop;
      }
      if (end + 1 < words.length && clause.asides[end + 1] && (pieceEnds[end + 1] - (end + 1) <= 3 || ['unless', 'if', 'until', 'except', 'when', 'once'].includes(words[end + 1] ?? ''))) end = pieceEnds[end + 1] - 1;
      return end;
    };
    // Whether a condition or a time limit follows a phrase that ends at `end`, in its piece and before another instruction: "if",
    // "unless" or "whenever" ("skip the news if it's older than 48 hours"), "once" or "as soon as" ("stop monitoring the channels
    // once the offensive ends"), "until", "till" or "pending" ("hold off on the financial angle until the registry results come
    // back"; "until we hear back from the client"), "when", "after", "before" or "during" ("stop tracking the vessel when it reaches
    // Fujairah"; "stop monitoring the police scanner after midnight"; "during the ceasefire"). The router cannot tell whether or for how
    // long it holds. A condition that only softens the request ("if possible", "unless the client says otherwise", "until you hear from
    // me", "when you get a chance"), "for once", "at once", "once again" and "after all" are none.
    const conditionAhead = (end: number) => {
      for (let at = end + 1; at < Math.min(pieceEnds[end] ?? end + 1, end + 12); at += 1) {
        const word = clause.words[at];
        if (at > end + 1 && instruction(at) && opensInstruction(at)) return false;
        // (Nor past a statement of its own in a run-on: "we don't need the criminal records checks either the client did those during onboarding".)
        if (at > end + 1 && (SUBJECTS.has(word) || (TASKERS.has(word) && DETERMINERS.has(clause.words[at - 1] ?? '')))
          && (HELD_VERBS.has(clause.words[at + 1] ?? '') || STATING_VERBS.has(clause.words[at + 1] ?? '') || ['did', 'does', 'said', 'says', 'told', 'already'].includes(clause.words[at + 1] ?? ''))) return false;
        const following = clause.words.slice(at, Math.min(pieceEnds[at], at + 5)).join(' ');
        const rest = clause.words.slice(at, Math.min(pieceEnds[at], at + 8));
        const soft = [...SOFT_CONDITIONS].some(phrase => following === phrase || following.startsWith(`${phrase} `))
          || (['unless', 'until', 'till', 'pending'].includes(word) && (rest.includes('otherwise') || rest[1] === 'further' || ['told', 'instructed', 'notified', 'advised'].includes(rest[1] ?? '')
            || (rest[1] === 'you' && ['hear', 'get'].includes(rest[2] ?? '') && rest.slice(3, 6).some(next => ['me', 'us', 'otherwise'].includes(next)))
            || (rest.includes('so') && rest.some(next => ['say', 'says', 'said'].includes(next)))))
          || clause.words[at - 1] === 'even';
        // ("Filings made after the 2021 restructuring", "forum posts from before the 2021 vote" and "studies published before 2020" date what
        // they name: a qualifier, not a time limit.)
        const dating = ['before', 'after'].includes(word) && (DATED.has(clause.words[at - 1] ?? '') || ['from', 'anything', 'everything', 'nothing', 'dated'].includes(clause.words[at - 1] ?? '')
          || /^\d/.test(clause.words[at + 1] ?? '') || MONTHS.has(clause.words[at + 1] ?? '') || /^\d/.test(clause.words[at + 2] ?? ''));
        // ("Review of mining law and pending bills": "pending" inside a noun phrase names what is pending.)
        const adjectival = word === 'pending' && ['and', 'or', 'of', 'the', 'any', 'all', 'its', 'their', 'on', 'about'].includes(clause.words[at - 1] ?? '');
        if (['if', 'unless', 'whenever', 'until', 'till', 'pending', 'when', 'during', 'whilst'].includes(word) && !soft && !adjectival) return true;
        // ("no crypto alerts between Friday 6pm and Monday 8am"; "Skip the hourly feed over the Christmas shutdown (24 Dec to 2 Jan)": a slice of time.)
        if (word === 'between' && (DAYS.has(clause.words[at + 1] ?? '') || MONTHS.has(clause.words[at + 1] ?? '') || /^\d/.test(clause.words[at + 1] ?? ''))) return true;
        if (word === 'over' && clause.words.slice(at + 1, at + 4).some(next => TIME_OFF.has(next))) return true;
        // ("after al": "after all" mistyped at the end of its piece.)
        if (['after', 'before'].includes(word) && !dating && !['all', 'that', 'this'].includes(clause.words[at + 1] ?? '') && !(clause.words[at + 1] === 'al' && at + 2 >= pieceEnds[at])
          && at + 1 < pieceEnds[at]) return true;
        // ("no need for the live feed tonight"; "drop the forum sweep from friday on".)
        if (['tonight', 'tomorrow', 'today'].includes(word) || (word === 'this' && ['week', 'weekend', 'morning', 'afternoon', 'evening'].includes(clause.words[at + 1] ?? ''))
          || (word === 'from' && (DAYS.has(clause.words[at + 1] ?? '') || MONTHS.has(clause.words[at + 1] ?? '') || ['now', 'tomorrow', 'today', 'next'].includes(clause.words[at + 1] ?? ''))
            && clause.words.slice(at + 2, at + 4).some(next => ['on', 'onwards', 'onward', 'forward'].includes(next) || DAYS.has(next) || next === 'week'))) return true;
        if (word === 'once' && at + 1 < pieceEnds[at] && !['for', 'at', 'than', 'all', 'just'].includes(clause.words[at - 1] ?? '')
          && !['again', 'more', 'or', 'and', 'a', 'every', 'daily', 'weekly', 'monthly'].includes(clause.words[at + 1])) return true;
        if (word === 'as' && clause.words[at + 1] === 'soon' && clause.words[at + 2] === 'as') return true;
        // ("Park the dark web work for the next two weeks": a time limit after the object, see TIME_LIMIT; not a plain "for now".)
        if (word === 'for' && [2, 3, 4, 5, 6].some(length => at + length <= pieceEnds[at] && TIME_LIMIT.test(clause.words.slice(at, at + length).join(' ')))) return true;
        // ("don't search under her maiden name on social media without her consent": a condition of consent; "No payment will be released without
        // a PO number"; "No police records may be requested without a court order".)
        if (word === 'without' && clause.words.slice(at + 1, at + 4).some(next => ['consent', 'permission', 'approval', 'authorisation', 'authorization', 'signoff', 'clearance',
          'warrant', 'agreement', 'go-ahead', 'order', 'po', 'mandate', 'licence', 'license', 'instruction', 'instructions', 'invoice', 'request', 'subpoena'].includes(next))) return true;
      }
      return false;
    };
    // A clause that opens with a condition ("if the shipment is seized, ..."), unless it only softens the request ("if possible";
    // "unless told otherwise") or times a step of the task ("once you have the registry data, ..."; "when profiling the CEO, ...").
    // "Should" opens one only before its subject ("should the shipment be seized").
    // A "while" after the clause that opens a clause of its own, with someone else as its subject, times what comes before it ("hold off
    // on the bank records while the warrant is pending"); "while you map the directors" or "while focusing on ..." does not.
    const nextClause = all[clauseIndex + 1];
    const whileLimit = clause.brokenBy === 'while' && nextClause !== undefined && nextClause.sentence === clause.sentence
      && (DETERMINERS.has(nextClause.words[0] ?? '') || ['it', 'they', 'he', 'she', 'there'].includes(nextClause.words[0] ?? '')
        || (Boolean(nextClause.capitals[0]) && !['i', 'we', 'you'].includes(nextClause.words[0] ?? '')));
    // "But only" after the clause restricts what it leaves out ("exclude the share price data and the court filings, but only where they
    // predate 2019").
    const butOnly = clause.brokenBy === 'but' && nextClause !== undefined && nextClause.sentence === clause.sentence && ['only', 'just'].includes(nextClause.words[0] ?? '')
      && ['where', 'when', 'if', 'for', 'from', 'before', 'after', 'in', 'during', 'the', 'those', 'ones', 'what', 'anything', 'items'].includes(nextClause.words[1] ?? '');
    const firstPiece = clause.words.slice(0, pieceEnds[0] ?? 0);
    // (A piece that opens the clause and names a time it holds for is a time limit too: "This week only, skip the hourly feed"; "For now, ...";
    // without the comma when what is left out comes next: "This week only skip the hourly feed".)
    const onlyAt = clause.words.slice(0, 7).indexOf('only');
    const leavingStarts = ['skip', 'no', 'drop', 'exclude', 'leave', 'omit', 'don', 'dont', 'not', 'without', 'ignore', 'cut', 'remove', 'forget', 'pause', 'stop', 'hold', 'park',
      'suspend'];
    const timeLimited = ((pieceEnds[0] ?? 0) < words.length && TIME_LIMIT.test(firstPiece.join(' ')))
      || (onlyAt > 0 && onlyAt + 1 < words.length && leavingStarts.includes(clause.words[onlyAt + 1]) && TIME_LIMIT.test(clause.words.slice(0, onlyAt + 1).join(' ')))
      // ("For the next two months skip the forums": a time without its comma, before what is left out.)
      || clause.words.slice(2, 8).some((word, offset) => leavingStarts.includes(word) && offset + 2 < words.length && TIME_LIMIT.test(clause.words.slice(0, offset + 2).join(' ')));
    // (So does a label of a time before the clause's colon: "this quarter only: no news monitor"; "Q4 only: no academic literature review".)
    const labelTimed = clause.afterColon && clauseIndex > 0 && colonNext(clauseIndex - 1) && TIME_LIMIT.test(all[clauseIndex - 1].words.join(' '));
    const opensCondition = timeLimited || CONDITIONS.has(firstPiece[0] ?? '') && !SOFT_CONDITIONS.has(firstPiece.join(' ')) && !(firstPiece[0] === 'unless' && firstPiece[firstPiece.length - 1] === 'otherwise')
      && !(['when', 'whenever', 'once', 'while'].includes(firstPiece[0]) && (['you', 'we'].includes(firstPiece[1] ?? '') || /ing$/.test(firstPiece[1] ?? '')))
      && (firstPiece[0] !== 'should' || DETERMINERS.has(firstPiece[1] ?? '') || ['it', 'they', 'he', 'she', 'there', 'anything', 'any'].includes(firstPiece[1] ?? ''));
    const wholeFrom = (from: number) => {
      for (let at = Math.max(pieceStarts[from], from - 3); at < from; at += 1) {
        if ((BY_FIRST.get(words[at]) ?? []).some(entry => entry.kind !== 'negation' && entry.kind !== 'affirmation' && at + entry.words.length > from
          && entry.words.every((word, offset) => words[at + offset] === word))) return at;
      }
      return from;
    };
    // Whether a modal, "to", "whether", "if", "why", a question word or "that" stands earlier in a word's piece ("the junta will
    // dissolve parliament and remove ..."; "assess the risk that the Houthis seize tankers and drop mines").
    const sharedBeforeAnd: boolean[] = [];
    words.forEach((_word, index) => sharedBeforeAnd.push(index > 0 && !clause.opens[index]
      && (sharedBeforeAnd[index - 1] || MODALS.has(clause.words[index - 1]) || QUESTIONS.has(clause.words[index - 1]) || WH.has(clause.words[index - 1])
        || RELATIVES.has(clause.words[index - 1]) || clause.words[index - 1] === 'to')));
    // Whether the words from index limit something or ask not to rely on it alone ("be limited to", "exceed", "rely solely on",
    // "just pull"). "Alone", "exclusively", "the only", "your sole", "the primary", "by itself", "on its own", "in isolation" and
    // "face value" count anywhere in the piece, which may run past the negation's reach ("don't take the casualty figures on social
    // media at face value"; "don't rely on Telegram as your only source").
    // `reliance` keeps only the patterns that speak of relying on something, for a negation that is not followed by a verb ("avoid
    // over-reliance on social media"; "skip ... at face value"), where "just" or "only" still exclude ("skip only the paywalled blogs").
    const limiting = (index: number, reliance = false) => {
      const [first = '', second = ''] = clause.words.slice(index, index + 2);
      let end = index;
      while (end < Math.min(words.length, index + 2 * LOOKAROUND) && (end === index || !clause.opens[end])) end += 1;
      const piece = clause.words.slice(index, end);
      // (Not across a bracket or a comma: "crypto (only pre-2018)" qualifies its item.)
      return (!reliance && ((first === 'be' && LIMITED.has(second)) || ALONE.has(first) || (ALONE.has(second) && !clause.opens[index + 1]) || LIMITS.has(first)))
        || piece.some((word, offset) => (!reliance && (word === 'alone' || word === 'exclusively')) || (word === 'face' && piece[offset + 1] === 'value')
          || (reliance && (ALONE.has(word) || word === 'alone') && piece.some(other => ['relying', 'rely', 'reliance', 'depending', 'depend', 'leaning'].includes(other)))
          || (['only', 'sole', 'primary', 'main', 'single'].includes(word) && ['the', 'your', 'our', 'my', 'a', 'their', 'its'].includes(piece[offset - 1] ?? '')
            && piece.slice(offset + 1, offset + 3).some(next => SOURCE_HEADS.has(next)))
          || (word === 'itself' && piece[offset - 1] === 'by') || (word === 'own' && piece[offset - 1] === 'its' && piece[offset - 2] === 'on')
          || (word === 'isolation' && piece[offset - 1] === 'in') || ((word === 'reliance' || word === 'dependence') && ['over', 'too', 'much'].includes(piece[offset - 1] ?? ''))
          || word === 'overreliance');
    };
    // Whether the words of a span qualify what they leave out rather than leave a kind of material out. `item` qualifiers narrow the list
    // item they stand in: an age or a time limit, a threshold or a size, a part rather than the whole, a quality, a style or a placement
    // ("anything older than 2023"; "positions from before 1 June"; "stale market data"; "transactions under $10,000"; "vessels smaller
    // than 5,000 DWT"; "the entire shareholder register, just the top 10 holders"; "filings made after the 2021 restructuring"; "the
    // pre-2020 vessel data"; "low-confidence vessel positions"; "claims not backed by documents"; "incidents where the claims weren't
    // corroborated"; "the client's name in the vessel queries"). `clause` qualifiers act on all of it: a manner, a handling rule, a depth,
    // a time of day or of the year, a repeat, a version or a cost ("the leaked memo as fact"; "propaganda without context"; "by
    // themselves"; "only during business hours"; "no need to go deep on his family"; "the bus station after dark"; "on public holidays";
    // "twice"; "by name"; "the police's word for it"; "in the public version"; "onto a work laptop"; "without spending money on paid
    // databases"). Without a scope, either counts.
    // Whether the text offers another way to present what a chart would show, after `at` or later on the line ("No charts of the share price,
    // please; a plain table is fine"; "no graphs of the transactions, just the numbers").
    const presentedOtherwise = (at: number) => {
      const later = [clause.words.slice(at + 1)];
      for (let next = clauseIndex + 1; next < all.length && next <= clauseIndex + 2 && all[next].line === clause.line; next += 1) later.push(all[next].words);
      const text = ` ${later.map(list => list.join(' ')).join(' ')} `;
      return / (?:tables?|text|prose|numbers|figures|lists?|bullets?|bullet points|paragraphs?|narrative|words|written summary) (?:is |are |will |would )?(?:fine|ok|okay|enough|do|instead|only|suffices?|works?)\b/.test(text)
        || / (?:just|only|instead) (?:a |an |the |plain |simple )*(?:tables?|text|prose|numbers|figures|lists?|bullets?|bullet points|paragraphs?|narrative|words)\b/.test(text)
        || / (?:use|give|put|show) (?:a |an |the |plain |simple )*(?:tables?|text|prose|numbers|figures|lists?|bullets?|paragraphs?) instead\b/.test(text);
    };
    // Whether the words from `at` name a part of the work rather than the whole of it ("the share price analysis"; "the network map"; not "the review").
    const partOfWork = (at: number) => {
      for (let probe = at; probe < Math.min(words.length, at + 6) && !(probe > at && clause.opens[probe]); probe += 1) {
        if (WHOLE_PRODUCTS.has(clause.words[probe]) || CLAUSE_VERBS.has(clause.words[probe])) return false;
        if (PART_PLACES.has(clause.words[probe])) return !WHOLE_PRODUCTS.has(clause.words[probe + 1] ?? '') && !['of', 'on', 'for'].includes(clause.words[probe + 1] ?? '');
      }
      return false;
    };
    // Whether the "that" at `at` opens what is said after a verb of saying or knowing ("we agreed that"; "please be advised that"), also with whom it was
    // agreed or to whom it was said between them ("We agreed with the client that the forums aren't needed"; "we confirmed to legal that ...").
    const complementThat = (at: number) => {
      if (words[at] !== 'that') return false;
      if (COMPLEMENT_HEADS.has(clause.words[at - 1] ?? '')) return true;
      for (let back = at - 2; back >= Math.max(1, at - 5); back -= 1) {
        if (!['with', 'to'].includes(clause.words[back]) || !COMPLEMENT_HEADS.has(clause.words[back - 1] ?? '')) continue;
        return clause.words.slice(back + 1, at).every((word, offset) => DETERMINERS.has(word) || RECIPIENTS.has(word) || ['team', 'everyone', 'all', 'side'].includes(word)
          || isTasker(word, words[back + 1 + offset] ?? word, clause.words[back + offset] ?? 'the'));
      }
      return false;
    };
    const qualified = (from: number, to: number, scope: 'item' | 'clause' | 'any' = 'any') => {
      const first = Math.max(0, from);
      const span = clause.words.slice(first, Math.min(words.length, to + 1));
      // ("Don't treat the leaked bank emails as proof of anything" qualifies; "omit social media posts as evidence" still leaves them out.)
      const regarding = (at: number) => clause.words.slice(Math.max(0, at - 10), at).some(word => ['treat', 'take', 'regard', 'view', 'present', 'report', 'accept', 'read',
        'interpret', 'count', 'cite'].includes(word));
      return span.some((word, offset) => {
        const next = span[offset + 1] ?? '';
        const at = first + offset;
        const previous = clause.words[at - 1] ?? '';
        // (And before what it dates: "skip the older transaction data and focus on 2023 to 2026".)
        const item = (['older', 'newer', 'earlier', 'fresher'].includes(word) && next === 'than') || (word === 'from' && next === 'before') || (word === 'prior' && next === 'to')
          || (['older', 'earlier'].includes(word) && /^[a-z]{3,}$/.test(next) && !['than', 'and', 'or', 'ones', 'one', 'stuff'].includes(next) && !FILLERS.has(next))
          // (What is left after some are kept: "only the two founders – skip the rest of the staff"; "the remaining subsidiaries".)
          || (word === 'rest' && previous === 'the' && next === 'of') || (word === 'remaining' && ['the', 'any', 'all'].includes(previous))
          // (An exception inside the item leaves out only the rest: "Filings in languages other than English or Arabic".)
          || (offset > 1 && ((word === 'other' && next === 'than') || (word === 'apart' && next === 'from') || (word === 'except' && !['for', 'when', 'where', 'if', 'that'].includes(next))))
          // (A chart with another way of presenting it is presentation: "No charts of the share price, please; a plain table is fine".)
          || (CHART_WORDS.has(word) && !['ownership', 'org', 'organisation', 'organization', 'structure', 'corporate', 'group', 'flow', 'nautical', 'sea', 'admiralty'].includes(previous)
            && presentedOtherwise(at))
          // (So does a place outside which it is left out: "Skip the court filings outside Ishara province"; "news from outlets based outside Quenby".)
          || (offset > 1 && ['outside', 'beyond'].includes(word) && (Boolean(clause.capitals[at + 1]) || ['the', 'its', 'their', 'our', 'that', 'this', 'these', 'those'].includes(next)
            || (caseless && /^[a-z]/.test(next) && !CASELESS_STOPS.has(next)))
            && !['scope', 'remit', 'mandate', 'brief', 'engagement', 'project', 'review'].includes(span[offset + 2] ?? '') && !['scope', 'remit', 'mandate'].includes(next))
          || (['before', 'after'].includes(word) && (/^\d/.test(next) || MONTHS.has(next) || /^q[1-4]$/.test(next)))
          || (word === 'old' && /^(\d+|a|one|two|three|week|weeks|month|months|year|years|day|days|hour|hours)$/.test(span[offset - 1] ?? ''))
          || STALE_WORDS.has(word) || STYLE_WORDS.has(word) || QUALITY_FILTERS.has(word) || UNRELIABLE.has(word)
          // (An event that heads an item is attended, not read: "skip the forums and the market call".)
          // (Not a port call or an earnings call, which are records: "the port calls too"; "skip the earnings calls".)
          || (ATTENDED.has(word) && offset > 0 && (offset === span.length - 1 || OBJECT_PREPOSITIONS.has(next) || TIME_WORDS.has(next) || DAYS.has(next) || ['and', 'or'].includes(next))
            // (As the head of the item, not its topic: "the deepfake check on the founder's video call".)
            && !span.slice(0, offset).some(earlier => OBJECT_PREPOSITIONS.has(earlier))
            && !(['call', 'calls'].includes(word) && (['port', 'earnings', 'analyst', 'analysts', 'investor', 'investors', 'results', 'quarterly', 'shareholder', 'shareholders',
              // (Nor a decision: "leave it out, client's call"; "your call"; "a judgment call".)
              'your', 'my', 'our', 'their', 'his', 'her', 'judgment', 'judgement', 'close', 'tough', 'final', 'last', 'wake', 'roll'].includes(previous) || Boolean(clause.possessives?.[at - 1]))))
          // (A format leaves the material in: "we don't want the shareholder list as a spreadsheet attachment, a table inside the PDF does the job".)
          || (word === 'as' && offset > 0 && span.slice(offset + 1, offset + 5).some(later => FORMATS.has(later)))
          || (['under', 'below', 'over', 'above', 'beneath', 'exceeding'].includes(word) && (/^\d/.test(next) || NUMBER_WORDS.has(next)))
          || (['less', 'fewer', 'smaller', 'greater', 'larger', 'bigger', 'lower', 'higher', 'more', 'longer', 'shorter', 'cheaper'].includes(word) && next === 'than')
          || (['full', 'complete', 'entire', 'whole', 'exhaustive', 'comprehensive', 'detailed', 'thorough'].includes(word)
            && clause.words.slice(at + 1).some((later, shift, rest) => PARTIAL.has(later) && (later !== 'do' || ['will', 'would', 'll'].includes(rest[shift - 1] ?? ''))))
          || (['after', 'before', 'since'].includes(word) && DATED.has(previous)) || (['after', 'before'].includes(word) && ['the', 'a'].includes(next) && /^\d{4}$/.test(span[offset + 2] ?? ''))
          || ([PREFIX_MARKS.pre, PREFIX_MARKS.post, 'pre', 'post'].includes(word) && /^\d/.test(next)) || /^(?:pre|post)\d{2,4}s?$/.test(word)
          || (['low', 'poor'].includes(word) && ['confidence', 'quality', 'resolution', 'res', 'reliability', 'grade', 'credibility', 'accuracy'].includes(next))
          || (word === 'not' && /^[a-z]{3,}ed$/.test(next) && !NEGATION_ENDS.has(next) && !REQUESTED.has(next) && next !== 'excluded')
          // (Not a "that" after a verb of saying or knowing, which opens what is said: "we agreed that the forums are not needed".)
          || (['where', 'whose', 'which', 'that', 'who'].includes(word) && !(word === 'that' && complementThat(first + offset))
            && clause.words.slice(at + 1, at + 8).some((later, shift, rest) => ['not', 'never', 'no'].includes(later)
            || (later === 't' && NEGATED_AUXILIARIES.has(rest[shift - 1] ?? ''))))
          // (Internal or leaked documents are a version of the material: "the report should not include the bank's internal emails, only the
          // public filings".)
          // (In the head, not in what it is about: "the credibility assessment of the leaked board minutes".)
          || (['internal', 'private', 'confidential', 'leaked', 'privileged'].includes(word) && !span.slice(0, offset).some(earlier => ['of', 'on', 'about', 'regarding', 'concerning'].includes(earlier))
            && span.slice(offset + 1, offset + 3).some(later => ['emails', 'email', 'memos', 'memo', 'documents',
            'docs', 'correspondence', 'messages', 'communications', 'notes', 'chats', 'files', 'minutes'].includes(later)))
          // (Names left out of a document or a query are a handling rule: "the victims' names in the police summary"; "the client's name in
          // the vessel queries"; not "no individual names".)
          // (Not screenshots, which capture the source itself: "the dark web screenshots don't belong in the report at all".)
          || ((NAME_WORDS.has(word) || (PHOTO_WORDS.has(word) && !/^screen/.test(word))) && (span.slice(offset + 1).some((later, shift, rest) => (['in', 'into', 'from', 'on'].includes(later)
            && rest.slice(shift + 1, shift + 5).some(place => NAME_PLACES.has(place))) || later === 'anywhere') || clause.words.some(later => PRIVACY_WORDS.has(later))
            // ("no names of our sources anywhere"; "leave out our sources' identities in the circulated version": a rule of handling.)
            || clause.words.slice(at + 1, at + 9).some((later, shift, rest) => later === 'anywhere' || (['in', 'into', 'from', 'on'].includes(later) && rest.slice(shift + 1, shift + 5).some(place => NAME_PLACES.has(place))))))
          // (Pictures of it with a way of presenting it instead are presentation: "no screenshots of social media posts, describe them instead".)
          || (PHOTO_WORDS.has(word) && clause.words.slice(at + 1).some(later => ['instead', 'describe', 'describing', 'summarise', 'summarize', 'paraphrase', 'link'].includes(later)))
          // (Raw material is a form of it, which a summary or a chart may stand in for: "don't include the raw trade data, summarise it"; "no tables
          // with raw shareholder data, just the structure chart".)
          || (word === 'raw' && span.slice(offset + 1, offset + 4).some(later => DATA_WORDS.has(later) || ['messages', 'logs', 'data', 'files', 'tables', 'records', 'output',
            'feeds', 'dumps', 'exports', 'notes', 'transcripts', 'numbers', 'figures', 'footage', 'posts'].includes(later)))
          // (A condition on its item: "market data (unless the client changes its mind on pricing)".)
          || (['unless', 'if', 'until'].includes(word) && offset > 0)
          // (Personal details and identifiers are a handling rule: "no home addresses"; "no bank account numbers".)
          // (As the head of what it names, not before another: "no social media sweep on the Lae phone importer".)
          || (PERSONAL_DETAILS.has(word) && (offset === span.length - 1 || PERSONAL_DETAILS.has(next) || ['of', 'for', 'and', 'or', 'in', 'on', 'to', 'from', 'numbers', 'number', 'nos', 'details',
            'records', 'lists', 'list', 'data', 'logs', 'anywhere', 'please', 'pls', 'is', 'are', 'was', 'were', 'needed', 'required', 'without', 'with', 'by'].includes(next)))
          || (['number', 'numbers', 'nos'].includes(word) && ['account', 'card', 'phone', 'mobile', 'passport', 'id', 'iban', 'tax', 'social', 'licence', 'license', 'plate'].includes(span[offset - 1] ?? ''))
          // (A relative clause that dates it: "any regulation that predates the 2015 telecom reform"; and a year that names one of its kind: "the
          // 2019 election".)
          || (['that', 'which', 'where'].includes(word) && clause.words.slice(at + 1, at + 4).some(later => DATING_VERBS.has(later)))
          // (A language, a size or a rank picks some of them: "the Arabic-language Telegram channels"; "the smaller subsidiaries"; "officers below VP
          // level".)
          || (['language', 'languages'].includes(word) && (Boolean(clause.capitals[at - 1])
            || (caseless && /^[a-z]/.test(clause.words[at - 1] ?? '') && !CASELESS_STOPS.has(clause.words[at - 1] ?? ''))) && at > first)
          || ['smaller', 'small', 'minor', 'tiny', 'insignificant', 'peripheral', 'dormant', 'lesser'].includes(word)
          || (['below', 'under', 'above', 'over'].includes(word) && span.slice(offset + 1, offset + 4).some(later => ['level', 'rank', 'grade', 'band'].includes(later)))
          // (People named by what they do with what came before are particular ones: "or with the people who run them".)
          || (['who', 'whom'].includes(word) && ['people', 'persons', 'individuals', 'officials', 'men', 'women', 'guys', 'folks', 'ones', 'those', 'staff', 'employees'].includes(previous)
            && clause.words.slice(at + 1, at + 4).some(later => ['them', 'it', 'those', 'these', 'this', 'that'].includes(later)))
          // (Not a year in the topic: "the academic studies on the 2021 coup".)
          || (/^(?:19|20)\d\d$/.test(word) && offset + 1 < span.length && !['to', 'and', 'or', 'onwards', 'onward', 'on'].includes(next) && DETERMINERS.has(clause.words[at - 1] ?? '')
            && !span.slice(0, offset).some((earlier, shift) => TOPIC_PREPOSITIONS.has(earlier) && shift > 0));
        if (item && scope !== 'clause') return true;
        if (scope === 'item') return false;
        return (word === 'as' && (['fact', 'facts', 'gospel', 'true', 'truth', 'confirmed', 'definitive', 'settled', 'established', 'proven'].includes(next)
            || ((regarding(at) || clause.words.slice(at + 2).some((later, shift, rest) => later === 'as' && ['leads', 'lead', 'background', 'context', 'pointers', 'tips', 'colour', 'color'].includes(rest[shift + 1] ?? '')))
              && ['proof', 'evidence', 'authoritative', 'reliable', 'accurate', 'verified', 'final', 'conclusive', 'definite', 'certain'].includes(next))))
          || (word === 'face' && next === 'value') || word === 'uncritically' || word === 'verbatim'
          // (A format with the material kept another way: "we don't want the shareholder list as a spreadsheet attachment, a table inside the PDF does the job".)
          || (word === 'as' && offset > 0 && ['a', 'an'].includes(next) && span.slice(offset + 2, offset + 5).some(later => FORMATS.has(later)))
          // (A degree of trust or weight leaves the material in: "don't rely too heavily on the news coverage"; "don't put too much weight on the social
          // media posts"; "don't give the forum posts much weight"; "don't take the police statements on trust"; "don't take the ministry's figures for
          // granted"; "don't pull too many filings".)
          // (Not a reason after a copula: "the client doesn't want the academic research section at all they said it's too long".)
          || (word === 'too' && ['much', 'heavily', 'far', 'seriously', 'literally', 'closely', 'strongly', 'hard', 'many', 'long', 'deep', 'deeply', 'early', 'quickly'].includes(next)
            && !COPULAS.has(previous) && !['s', 're', 'it', 'that', 'this', 'way', 'just', 'far', 'much'].includes(previous))
          || (word === 'weight' && ['much', 'too', 'undue', 'excessive', 'more', 'extra', 'heavy', 'great', 'significant', 'equal'].includes(previous))
          || (['on', 'upon'].includes(word) && next === 'trust') || (word === 'for' && next === 'granted')
          // (A subject left out of one part of the work keeps the rest of it, as the other subjects keep that part: "Exclude the subsidiaries from the
          // share price analysis"; "leave the directors out of the network map"; "skip the subsidiaries in the share price analysis". Not material left
          // out of a part ("exclude telegram from the bot
          // analysis"), nor a subject left out of the whole work ("exclude the subsidiaries from the review").)
          || (offset > 0 && (['from', 'in', 'within'].includes(word) || (word === 'out' && next === 'of')) && SUBJECT_NOUNS.has(previous) && partOfWork(at + (word === 'out' ? 2 : 1)))
          || (word === 'without' && ['context', 'verification', 'corroboration', 'checking', 'verifying', 'attribution', 'caveats', 'citation', 'citations', 'sourcing'].includes(next))
          || (['public', 'external', 'shareable', 'unclassified', 'published', 'facing', 'redacted', 'sanitised', 'sanitized', 'client', 'customer', 'press'].includes(word)
            && ['version', 'versions', 'summary', 'release', 'edition', 'copy', 'report', 'deck', 'draft', 'brief', 'pack'].includes(next))
          || ((word === 'themselves' || word === 'itself') && span[offset - 1] === 'by') || (word === 'own' && ['their', 'its'].includes(span[offset - 1] ?? '') && span[offset - 2] === 'on')
          || (word === 'only' && ['during', 'between', 'after', 'before', 'outside'].includes(next)) || word === 'overnight'
          // (A deep dive is a depth only when less is still asked for: "a deep dive on the crypto wallets is out of scope, but flag any transfers";
          // "hold off on the shareholder deep-dive this round" holds off on the work itself.)
          || (word === 'deep' && (['go', 'too', 'very', 'dig', 'digging', 'going'].includes(previous)
            || (next === 'dive' && (clause.brokenBy === 'but' || clause.words.slice(at + 2).some(later => PARTIAL.has(later) || ['light', 'quick', 'brief', 'flag'].includes(later))))))
          || (word === 'depth' && previous === 'in')
          || (word === 'detail' && ['in', 'into', 'much', 'great', 'more'].includes(previous)) || ['deeply', 'exhaustively'].includes(word)
          || (word === 'after' && ['dark', 'hours', 'midnight', 'sunset', 'curfew', 'nightfall'].includes(next)) || (word === 'by' && ['night', 'name'].includes(next))
          || (word === 'at' && ['night', 'nighttime', 'weekends', 'weekend', 'dawn', 'dusk'].includes(next))
          || (['on', 'at', 'over', 'during'].includes(word) && (HOLIDAYS.has(next) || (['public', 'bank', 'national', 'religious'].includes(next) && HOLIDAYS.has(span[offset + 2] ?? ''))))
          || ['twice', 'thrice'].includes(word) || (word === 'more' && next === 'than' && span[offset + 2] === 'once') || (word === 'word' && next === 'for')
          || ['spending', 'paying', 'costing', 'charging'].includes(word)
          || (['laptop', 'laptops', 'device', 'devices', 'network', 'phone', 'browser', 'vpn'].includes(word) && ['work', 'office', 'personal', 'own', 'home', 'corporate', 'company'].includes(span[offset - 1] ?? ''));
      });
    };
    // Whether a count comes right before index: a number or a tally among the three words before it, or in a short piece before
    // it, or a number before a tally word ("40 dead so far, not including ..."; "40 killed w/o counting ..."; "the death toll, not
    // including police, ..."). A year, or a number of hours or days, is no count ("last 48 hours, excluding social media").
    const count = (at: number) => {
      const word = clause.words[at] ?? '';
      return ((/^\d/.test(word) && !/^(19|20)\d\d$/.test(word) && !/^\d+(h|hr|hrs|d|wk|wks|mo|yr|yrs)$/.test(word)) || NUMBER_WORDS.has(word))
        && !TIME_UNITS.has(clause.words[at + 1] ?? '');
    };
    const counted = (index: number) => {
      for (let at = Math.max(pieceStarts[index], index - 3); at < index; at += 1) if (count(at) || TALLIES.has(clause.words[at])) return true;
      const start = pieceStarts[index];
      if (!clause.opens[index] || start === 0) return false;
      const previous = pieceStarts[start - 1];
      for (let at = previous; at < start; at += 1) {
        if ((start - previous <= 5 && (count(at) || TALLIES.has(clause.words[at]))) || (count(at) && COUNTED.has(clause.words[at + 1] ?? ''))) return true;
      }
      return false;
    };
    // Whether the words of the piece before index ask about something ("assess whether ...", "check if ...", "why ...").
    // An "if" after a word of thanks or approval frames a polite request, not a question or a condition ("grateful if you'd skip the
    // social media trawl"; "it would be great if you could leave out the news"); "check if you can skip the bank statements" asks.
    const politeIf = (at: number) => clause.words[at] === 'if' && (POLITE.has(clause.words[at - 1] ?? '')
      || (clause.words[at - 1] === 'it' && ['appreciate', 'appreciated', 'like', 'love', 'prefer'].includes(clause.words[at - 2] ?? '')));
    const asking = (index: number) => {
      const from = Math.max(pieceStarts[index], index - 8);
      return clause.words.slice(from, index).some((word, offset) => QUESTIONS.has(word) && !politeIf(from + offset));
    };
    // Whether a question word stands earlier in the piece, so a negation verb after it is part of what is asked about ("identify
    // which ministries routinely ignore the procurement law"; "explain how tankers avoid sanctions").
    const askingWh = (index: number) => clause.words.slice(Math.max(pieceStarts[index], index - 8), index).some(word => WH.has(word));
    // Whether a clause reports what someone else says or thinks, before or after the exclusion ("..., the minister said";
    // "according to the minister, ..."; "critics call the sanctions unnecessary"; "the minister said: ..."), unless the person
    // asking or the team does ("I think social media is not needed"; "the client said the news isn't required").
    // ("think" in "think tank" says nothing.)
    // (Nor does "calls" in "the port calls" or "the earnings call".)
    const saying = (list: string[], stems: string[], opens: boolean[] = []) => list.some((word, at) => SAYING.has(word) && !(word === 'think' && ['tank', 'tanks'].includes(list[at + 1] ?? ''))
      // ("Quick one from the Tbilisi call — Nino (client) wants ...": a call after a determiner is a meeting.)
      && !(['call', 'calls'].includes(word) && (CALL_PARTNERS.has(list[at - 1] ?? '') || ['too', 'and', 'or', 'from', 'were', 'are', 'was', 'is', 'in', 'at', 'into', 'by'].includes(list[at + 1] ?? '')
        || ['the', 'a', 'our', 'this', 'that', 'their', 'my', 'your', 'today', 'yesterday', 's'].includes(list[at - 1] ?? '')
        || (['the', 'a', 'our', 'this', 'that', 'their', 'my', 'your', 'today', 'yesterday', 's'].includes(list[at - 2] ?? '') && !SUBJECTS.has(list[at - 1] ?? '')
          && !/s$/.test(list[at - 1] ?? '') && !['police', 'government', 'military', 'media', 'press', 'people', 'staff', 'army', 'regime', 'junta', 'ministry', 'public', 'locals',
            'authorities', 'opposition', 'state', 'board', 'church', 'cartel', 'gang', 'mob', 'crowd', 'family'].includes(list[at - 1] ?? ''))))
      // ("Please tell your team to leave the vessel and port-call data out": a request passed on, not a report.)
      && !(word === 'tell' && /^(?:your|the|our) (?:team|analysts|people|researchers|investigators|desk|staff) to$/.test(list.slice(at + 1, at + 4).join(' ')))
      && !taskerReports(list, stems, at, opens));
    const reportsOthers = saying(clause.words, words, clause.opens) || (clause.afterColon && clauseIndex > 0 && colonNext(clauseIndex - 1)
      && saying(all[clauseIndex - 1].words.slice(-2), wordsOf[clauseIndex - 1].slice(-2)));
    // A clause after a colon whose label names someone else's words, asks to check or translate them, or asks to write or brief
    // ("Reuters reports: ..."; "Verify this headline: ..."; "Translate the communique: ..."; "Write a travel-risk brief for our staff:
    // ..."; "Brief the client: ..."), holds those words, not a request, unless the person asking or the team is the speaker ("The
    // client said: ...").
    // (The speaker may stand before an auxiliary: "I should have said 'exclude them': the client doesn't want any employee profiles at all".)
    const speakerBefore = (list: readonly string[], at: number) => {
      let subject = at - 1;
      while (subject > 0 && ['should', 'have', 'had', 'has', 'would', 'could', 'must', 've', 'd', 'just', 'also', 'already', 'then', 'now', 'shall', 'will', 'll'].includes(list[subject])) subject -= 1;
      return subject;
    };
    const quotedClause = clause.afterColon && clauseIndex > 0 && colonNext(clauseIndex - 1) && (all[clauseIndex - 1].words.some((word, at, list) =>
      (QUOTE_HEADS.has(word) && !isTasker(list[speakerBefore(list, at)] ?? '', wordsOf[clauseIndex - 1][speakerBefore(list, at)] ?? '', list[speakerBefore(list, at) - 1] ?? ''))
      || (word === 'fact' && ['check', 'checking'].includes(list[at + 1] ?? '')))
      // (A verb with whom to write to: "Email the client: ...". A label alone is no verb: "Brief: no social media". A message from someone on the
      // asking side relays their request: "Message from Noa (our GC): no think-tank material"; one from anyone else holds their words.)
      || (WRITING.has(all[clauseIndex - 1].words[0] ?? '') && all[clauseIndex - 1].words.length > 1 && !(['from', 'of', 'by'].includes(all[clauseIndex - 1].words[1] ?? '')
        && all[clauseIndex - 1].words.slice(2).some((word, at, list) => ['our', 'my'].includes(word) || isTasker(word, wordsOf[clauseIndex - 1][at + 2] ?? word, list[at - 1] ?? 'the')))));
    // Whether a word stands inside double quotes that hold someone else's words (see quotedFlags).
    const quotedAt = (index: number) => clause.quotes[index];
    // A short piece after a comma that says who said it tags the whole clause as someone else's words ("..., according to the
    // mayor"; "..., the minister said").
    // (Not after a request of the person asking, which the tag only attributes: "pls exclude the shareholder stuff and teh crypto stuf, cleint
    // said its not relevent".)
    let requestLead = 0;
    while (requestLead < words.length && FILLERS.has(words[requestLead])) requestLead += 1;
    // (A bare "no" opens someone else's words as well as a request: "No new elections this year, the junta said".)
    const requestOpening = (INSTRUCTIONS.has(words[requestLead] ?? '') && clause.words[requestLead] === words[requestLead])
      || (BY_FIRST.get(words[requestLead] ?? '') ?? []).some(entry => entry.kind === 'negation' && entry.words.every((word, offset) => words[requestLead + offset] === word)
        && !(entry.words.length === 1 && ['no', 'not', 'never', 'nothing'].includes(entry.words[0])));
    const reportTag = !requestOpening && words.some((_word, index) => clause.opens[index] && index > 0 && (() => {
      let end = index + 1;
      while (end < words.length && !clause.opens[end]) end += 1;
      // "As noted", "as stated in the tasking": the person asking refers to their own words.
      // (A verb of saying with a clause of its own after it reports a reason, not who said the rest: "the client asked to remove the section,
      // they say it's too sensitive".)
      // (Nor does "she said" after the team or the client named before it: "Jana from the client side won't need the shareholder breakdown,
      // she said".)
      const namedBefore = clause.words.slice(0, index).some((word, at, list) => isTasker(word, words[at] ?? word, list[at - 1] ?? '') && !['i', 'we', 'you'].includes(word));
      // (Nor a passive, which says what is reported, not who reports it: "We don't want any disinformation analysis in this one, just what is said".)
      return end - index <= 5 && clause.words[index] !== 'as' && clause.words.slice(index, end).some((word, offset) => TAGS.has(word)
        && !['is', 'was', 'are', 'were', 'been', 'being', 'be', 's', 'what', 'whatever'].includes(clause.words[index + offset - 1] ?? '')
        && !isTasker(clause.words[index + offset - 1] ?? '', words[index + offset - 1] ?? '', clause.words[index + offset - 2] ?? '')
        && !(['he', 'she', 'they'].includes(clause.words[index + offset - 1] ?? '') && namedBefore)
        && !(['it', 'that', 'this', 'there'].includes(clause.words[index + offset + 1] ?? '') && index + offset + 2 < end));
    })());

    // What a pronoun object of an exclusion stands for (see above): the last phrase with a cue before the exclusion in its clause, or else
    // in the clause before, that is the subject of a predicate ("the dark web sweep isn't needed"), the object of a verb of having or wanting
    // ("they already have the shareholder list"; "doesn't want the leadership profiles"; "anywhere near the election data") or the only one
    // there; phrases joined by "and" or "or" go together ("the crypto and the stock market is not interesting"). Where two or more could be
    // meant, none is.
    // An order to leave something out, then "and" and something bad that happens to the team or the client, warns against leaving it out ("Ignore the
    // forums and you'll miss the leak"; "Leave out the police records and the client will sue us"; "Cut the sanctions screening and we're exposed"),
    // where a good outcome recommends it ("Skip the forums and you'll have time for the registries").
    const warnedAgainst = (from: number) => {
      for (let at = from; at < Math.min(words.length, from + 24); at += 1) {
        if (clause.words[at] !== 'and') continue;
        let who = at + 1;
        if (['then', 'so'].includes(clause.words[who] ?? '')) who += 1;
        let subjectEnd = who;
        if (['the', 'our', 'your', 'their'].includes(clause.words[who] ?? '') && isTasker(clause.words[who + 1] ?? '', words[who + 1] ?? '', clause.words[who] ?? '')) subjectEnd = who + 1;
        else if (!['you', 'we', 'they', 'it', 'that', 'there', 'i', 'u'].includes(clause.words[who] ?? '') && !isTasker(clause.words[who] ?? '', words[who] ?? '', 'the')) continue;
        // (Not another wish or order: "exclude teh police reports and we dont need nothing on the elections either".)
        const outcome = clause.words.slice(subjectEnd + 1, subjectEnd + 6);
        if (outcome.some(word => ['need', 'needs', 'want', 'wants', 'require', 'dont', 'don', 'not', 'no', 'never', 't', 'please', 'pls', 'can', 'should', 'must'].includes(word))) continue;
        if (outcome.some(word => BAD_OUTCOMES.has(word))) return true;
      }
      return false;
    };
    // Whether the pronoun at `at` stands for one thing ("it"; "that"; "that one"; "this angle"), not "that stuff" or "those".
    const singularAt = (at: number) => clause.words[at] === 'it' || (['that', 'this'].includes(clause.words[at] ?? '') && !['stuff', 'material', 'ones', 'lot'].includes(clause.words[at + 1] ?? ''));
    const anaphor = (negationAt: number, objectFrom: number): { clause: number; from: number; to: number } | undefined => {
      let objectAt = objectFrom;
      const pieceEnd = objectAt < words.length ? pieceEnds[objectAt] : words.length;
      // ("Live news monitoring, though, we don't need at all": a tail that only stresses it leaves the verb bare.)
      const stressEnd = (() => { let at = objectAt; while (at < words.length && !clause.opens[at] && ['at', 'all', 'either', 'anymore', 'really', 'whatsoever', 'thanks', 'please', 'pls'].includes(clause.words[at])) at += 1; return at; })();
      const bare = objectAt >= words.length || Boolean(clause.opens[objectAt]) || (stressEnd > objectAt && (stressEnd >= words.length || Boolean(clause.opens[stressEnd])));
      // ("any of that"; "all of it"; "that one": a pronoun all the same.)
      if (!bare && ['any', 'all', 'none', 'some', 'most'].includes(clause.words[objectAt] ?? '') && clause.words[objectAt + 1] === 'of' && ANAPHOR_PRONOUNS.has(clause.words[objectAt + 2] ?? '')) objectAt += 2;
      else if (!bare && ['that', 'this'].includes(clause.words[objectAt] ?? '') && ANAPHOR_NOUNS.has(clause.words[objectAt + 1] ?? '')) objectAt += 1;
      if (!bare && !ANAPHOR_PRONOUNS.has(clause.words[objectAt] ?? '') && !ANAPHOR_NOUNS.has(clause.words[objectAt] ?? '')) return undefined;
      // ("We don't need both": not both, so one of them is still wanted.)
      if (clause.words[objectAt] === 'both' && clause.words.slice(negationAt, objectAt).some(word => NEEDING.has(word))) return undefined;
      // (What follows the pronoun in its piece, up to another request: "drop those and keep the financials".)
      let restEnd = objectAt + 1;
      // (Or a clause of its own run on after it: "skip those too it's like eight people".)
      while (restEnd < pieceEnd && !['and', 'or', 'but', 'then'].includes(clause.words[restEnd]) && !SUBJECTS.has(clause.words[restEnd])) restEnd += 1;
      const rest = bare ? [] : clause.words.slice(objectAt + 1, restEnd);
      // (A name may stand in the product: "drop them from the Biel review".)
      const product = rest.some(word => OUT_OF_PLACES.has(word) || OUT_OF_PLACES.has(stem(word)));
      // (And what the product is on: "don't include it in the review of the Algarve resort operator".)
      const productAt = rest.findIndex(word => OUT_OF_PLACES.has(word) || OUT_OF_PLACES.has(stem(word)));
      // ("the client doesn't want it at all".)
      if (!rest.every((word, offset) => ANAPHOR_TAILS.has(word) || (word === 'at' && rest[offset + 1] === 'all') || OUT_OF_PLACES.has(word) || OUT_OF_PLACES.has(stem(word)) || INTRODUCED_PLACES.has(word) || TIME_WORDS.has(word)
        || (product && Boolean(clause.capitals[objectAt + 1 + offset]))
        || (productAt >= 0 && offset > productAt + 1 && ['of', 'on', 'for', 'about', 'into'].includes(rest[productAt + 1] ?? '')))) return undefined;
      // (A verb with no object stands for what came before only at the end of its clause: "please remove." Not before a colon, where its
      // object follows ("Skip: legal analysis"; "Steer clear of: financial data"), nor as the answer to a label ("Market update call: skip").)
      // (After a label that only names who speaks it stands for what came before all the same: "[Comment - Rafael Duarte (client): not needed, pls
      // remove]".)
      if (bare && (Math.max(objectAt, stressEnd) < words.length || colonNext(clauseIndex) || clause.colonEnd || (clause.afterColon && !speakerLabel(clauseIndex - 1)))) return undefined;
      return referentBefore(negationAt, !bare && singularAt(objectFrom));
    };
    // Whether the clause at `at` is only a name before a colon that opens its line ("Callum Yeo:"; "Harriet:"): who speaks, in a chat.
    const nameLabel = (at: number) => at >= 0 && colonNext(at) && all[at].segment === 0 && all[at].words.length <= 3 && all[at].words.every((_word, index) => all[at].capitals[index])
      && !all[at].words.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || INSTRUCTIONS.has(word));
    // Whether the clause at `at`, before a colon, only names who speaks ("[Comment - Rafael Duarte (client)"; "Ximena (client)"; "Client (Sat 10:10)").
    const speakerLabel = (at: number) => at >= 0 && colonNext(at) && all[at].words.length <= 8 && all[at].segment === 0
      && !all[at].words.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word))
      && (all[at].words[0] === 'comment' || all[at].words.some((word, index) => isTasker(word, wordsOf[at][index] ?? word, all[at].words[index - 1] ?? 'the')));
    // Whether the phrase ending at `end` is someone who does their own of it ("the bank runs its own"; "their lawyers handle their own").
    const ownWork = (target: Clause, end: number) => /^(?:already )?(?:runs|run|does|do|handles|handle|has|have|covers|cover|keeps|keep|uses|use|commissions|commission|buys|buy|gets|get|pays|pay|maintains|maintain|provides|provide|produces|produce|conducts|conduct|manages|manage|owns|own) (?:its|their|his|her) own\b/
      .test(target.words.slice(end + 1, end + 6).join(' '));
    const referentBefore = (negationAt: number, singular = false): { clause: number; from: number; to: number } | undefined => {
      const found = referentSearch(negationAt, singular);
      return found && found.clause >= 0 ? found : undefined;
    };
    const referentSearch = (negationAt: number, singular = false): { clause: number; from: number; to: number } | undefined => {
      // (A sentence that takes back what came before points at nothing to leave out: "Please disregard that; we need them".)
      if (retracting.has(clause.sentence)) return undefined;
      const correcting = clause.words.slice(0, negationAt).some((word, at, lead) => word === 'meant' && ['i', 'we', 'they', 'he', 'she', 'client'].includes(lead[at - 1] ?? ''));
      // ("The target's lawyers ... asking that we drop the shareholder tracing. The client's answer: ignore it, carry on": what "ignore" or "forget" points
      // at there is the request to leave it out, not the thing.)
      const dismissing = ['ignore', 'disregard', 'forget'].includes(clause.words[negationAt] ?? '');
      const phraseIn = (at: number, from: number, to: number) => {
        const target = all[at];
        const stems = wordsOf[at];
        type Group = { from: number; to: number; categories: Set<string>; tasker: boolean; joined?: boolean };
        const groups: Group[] = [];
        let current: Group | undefined;
        for (let index = from; index < to; index += 1) {
          const word = target.words[index];
          // (A verb of a request before its object bounds it too: "Map the directors".)
          const verb = (INSTRUCTIONS.has(stem(word)) || COLLECTION_VERBS.has(word)) && (DETERMINERS.has(target.words[index + 1] ?? '') || QUANTIFIERS.has(target.words[index + 1] ?? ''));
          const tank = thinkTank(target.words, index);
          if (verb || (ANAPHOR_BOUNDARIES.has(word) && !tank) || ['like', 'including', 'especially', 'particularly', 'such'].includes(word) || (ANAPHOR_HOLDERS.has(word) && !['near', 'up'].includes(word) && !tank) || (CLAUSE_VERBS.has(word) && !tank)
            || STATING_VERBS.has(word) || SUBJECTS.has(word) || NEGATION_FIRSTS.has(stem(word))
            // (A verb that reports or raises it ends the speaker's phrase: "the client mentioned GDP forecasts and currency risk".)
            || REPORTING.has(word) || ['mentioned', 'mentions', 'floated', 'raised', 'proposed', 'suggested', 'flagged', 'asked', 'requested', 'wanted', 'discussed', 'noted'].includes(word)) {
            if (current) groups.push(current);
            current = undefined;
            continue;
          }
          // (A word that opens a piece ends the phrase before it and starts its own: "Annex C, smuggling and trafficking routes".)
          if (index > from && target.opens[index] && current) { groups.push(current); current = undefined; }
          // (A determiner starts another phrase: "for this client the crypto".)
          if (current && DETERMINERS.has(word)) { groups.push(current); current = undefined; }
          if (!current) current = { from: index, to: index, categories: new Set(), tasker: false };
          current.to = index;
          // (Someone who asks, not a document that does: "a regime-stability brief" names material.)
          if (isTasker(word, stems[index] ?? word, target.words[index - 1] ?? '') && !DOCUMENT_TASKERS.has(stems[index] ?? word)) current.tasker = true;
          for (const entry of phrasesAt(stems, index, target)) if (entry.kind === 'cue') current.categories.add(entry.category!);
        }
        if (current) groups.push(current);
        // ("the crypto and the stock market": joined by "and" or "or".)
        const joined: Group[] = [];
        for (const group of groups) {
          const previous = joined[joined.length - 1];
          // (Fillers aside: "the election and, uh, government stability section".)
          const between = previous ? target.words.slice(previous.to + 1, group.from).filter(word => !['uh', 'um', 'er', 'erm'].includes(word)) : [];
          // (And by an example of it: "the policy stuff, like the think-tank papers on beneficiation".)
          // (And with the preposition they share again: "anything in the news or on live feeds, exclude it".)
          if (previous && ((between.length === 1 && ['and', 'or', '&', 'like', 'including', 'especially', 'particularly'].includes(between[0]))
            || (between.length === 2 && ((between[0] === 'such' && between[1] === 'as') || (between[0] === 'e' && between[1] === 'g')
              || (['and', 'or'].includes(between[0]) && ITEM_PREPOSITIONS.has(between[1]) && ITEM_PREPOSITIONS.has(target.words[previous.from - 1] ?? '')))))) {
            previous.to = group.to;
            for (const category of group.categories) previous.categories.add(category);
            previous.tasker = previous.tasker || group.tasker;
            previous.joined = true;
          } else joined.push({ ...group, categories: new Set(group.categories) });
        }
        // (Not what a request in its piece asks for: "Map the directors and the bank accounts, leave them out of the summary though" keeps
        // them out of a part of the product, not out of the work.)
        const requested = (group: Group) => {
          let start = group.from;
          while (start > 0 && !target.opens[start]) start -= 1;
          // (A verb of a request that opens the piece, after any filler: "Pull everything from local forums and the Telegram channel"; not
          // "message for diana".)
          let opener = start;
          while (opener < group.from && FILLERS.has(target.words[opener])) opener += 1;
          const opening = opener < group.from && (INSTRUCTIONS.has(stem(target.words[opener])) || COLLECTION_VERBS.has(target.words[opener]))
            && !['for', 'to'].includes(target.words[opener + 1] ?? '');
          // (A verb of a request later in the piece asks only after "and" or "then", not after a subject: "the client already gets a daily news
          // feed" states.)
          return opening || target.words.slice(start, group.from).some((word, offset, lead) => (((INSTRUCTIONS.has(stem(word)) || COLLECTION_VERBS.has(word))
            && (DETERMINERS.has(lead[offset + 1] ?? '') || QUANTIFIERS.has(lead[offset + 1] ?? '') || start + offset + 1 === group.from)
            && ['and', 'then', 'also', 'just', 'pls', 'please'].includes(lead[offset - 1] ?? ''))
            || (['need', 'want', 'needs', 'wants'].includes(word) && ['we', 'i', 'you', 'client', 'they'].includes(lead[offset - 1] ?? '')))
            && !lead.slice(0, offset).some(earlier => ['not', 'no', 'don', 'doesn', 'dont', 'doesnt', 'never', 'won', 'didn'].includes(earlier)));
        };
        // (Unless the exclusion corrects that request: "I said keep the police and criminal records, I meant skip them".)
        // (Nor someone who does their own: "Sanctions screening is outside our remit; the bank runs its own. Please don't include it.")
        // (What a phrase with a cue is about, after its preposition, is no thing of its own: "Police record checks across the five countries: ... Lose it
        // altogether" stands for the checks.)
        const modifier = (group: Group) => joined.some(other => other !== group && other.categories.size && !other.tasker && other.from < group.from
          && (other.to === group.from - 1 || other.to === group.from - 2) && (ITEM_PREPOSITIONS.has(target.words[group.from - 1] ?? '')
            || TOPIC_PREPOSITIONS.has(target.words[group.from - 1] ?? '') || ['across', 'within', 'throughout', 'under', 'between'].includes(target.words[group.from - 1] ?? '')));
        const askedOut = (group: Group) => {
          let start = group.from;
          while (start > 0 && !target.opens[start]) start -= 1;
          return target.words.slice(start, group.from).some(word => NEGATION_FIRSTS.has(stem(word)) || ['drop', 'skip', 'remove', 'exclude', 'cut', 'omit', 'scrap', 'ditch'].includes(word));
        };
        // (Where a request to leave something out is what "ignore it" points at, nothing else in the text is: the search stops.)
        if (dismissing && joined.some(group => group.categories.size && !group.tasker && askedOut(group))) return { clause: -1, from: -1, to: -1 };
        const listed = joined.filter(group => group.categories.size && !group.tasker && (!requested(group) || correcting) && !ownWork(target, group.to) && !modifier(group));
        // (What the work is for is no referent beside something it could stand for: "the sanctions sections are low value for a Swiss watch-strap
        // supplier, so drop them".)
        const candidates = listed.some(group => target.words[group.from - 1] !== 'for') ? listed.filter(group => target.words[group.from - 1] !== 'for') : listed;
        if (!candidates.length) return undefined;
        const subjectOf = (group: Group) => ANAPHOR_PREDICATES.has(target.words[group.to + 1] ?? '');
        const objectOf = (group: Group) => target.words.slice(Math.max(from, group.from - 2), group.from).some(word => ANAPHOR_HOLDERS.has(word));
        const preferred = candidates.filter(group => subjectOf(group) || objectOf(group));
        const chosen = preferred.length === 1 ? preferred[0] : preferred.length === 0 && candidates.length === 1 ? candidates[0] : undefined;
        if (!chosen) return undefined;
        // (One thing does not stand for two of different kinds: "We discussed the military analysis and the bank data; skip that one".)
        if (singular && chosen.joined && chosen.categories.size > 1) return undefined;
        // (The topic of a head with a cue of its own stands for that head, and is only what it is about: "a crawl of their old web pages is
        // pointless ... skip that"; "the bank statements of the shell companies aren't needed, drop them".)
        const head = joined.find(group => group.to === chosen.from - 2 && TOPIC_PREPOSITIONS.has(target.words[chosen.from - 1] ?? '') && group.categories.size && !group.tasker);
        if (head) return { clause: at, from: head.from, to: head.to, topicTo: chosen.to };
        // (What it is about, after "on", "about" or "of", in its piece.)
        let topicTo = -1;
        if (TOPIC_PREPOSITIONS.has(target.words[chosen.to + 1] ?? '')) {
          topicTo = chosen.to + 1;
          while (topicTo + 1 < to && !target.opens[topicTo + 1] && !['and', 'or', 'but', 'so', 'because', 'since', 'as'].includes(target.words[topicTo + 1])
            && !STATING_VERBS.has(target.words[topicTo + 1]) && !CLAUSE_VERBS.has(target.words[topicTo + 1]) && topicTo < chosen.to + 8) topicTo += 1;
        }
        return { clause: at, from: chosen.from, to: chosen.to, topicTo };
      };
      // In its clause, the nearest piece first: from the piece of the exclusion back to the clause's start.
      let end = negationAt;
      while (end > 0) {
        let start = pieceStarts[end - 1];
        // (An example goes with the piece before it: "the policy stuff, like the think-tank papers on beneficiation".)
        if (start > 0 && ['like', 'including', 'especially', 'particularly', 'such'].includes(clause.words[start])) start = pieceStarts[start - 1];
        const found = phraseIn(clauseIndex, start, end);
        if (found) return found;
        end = start;
      }
      // Else the two clauses before, in the same paragraph, the nearest first, a question among them if it proposes the work or only names it ("Why
      // would we pull market data for a charity? Leave it out."; "skip the crypto? / yes, skip it"; "Social media for a 90-year-old notary? ... Skip
      // it"), but not one about the world, nor after "forget", which may dismiss the question itself ("What happened at the port? Forget it.").
      const forgetting = clause.words[negationAt] === 'forget';
      const proposes = (at: number) => all[at].words.some((word, index) => ['need', 'needs', 'want', 'wants', 'worth', 'bother', 'skip', 'drop', 'include', 'exclude', 'cut', 'keep']
        .includes(word) || ((INSTRUCTIONS.has(stem(word)) || COLLECTION_VERBS.has(word)) && ['we', 'i', 'you', 'u'].includes(all[at].words[index - 1] ?? '')))
        || !all[at].words.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word));
      // (A speaker's name before a colon takes no place among them: "Harriet: drop the academic publication review? ... ⏎ Callum: yep, drop it".)
      let reach = clauseIndex - 2;
      // (On a bulleted line, only the clauses of its own line: "1. The academic and think-tank material on Bulgarian zoning reform: no budget for that, lose it";
      // "– Police record checks across the five countries: we can't stretch to that. Lose it altogether.")
      for (let back = clauseIndex - 1; back >= Math.max(0, reach) && (all[back].line === clause.line || (!all[back + 1].blank && !all[back].bullet && !clause.bullet)); back -= 1) {
        if (nameLabel(back)) { reach -= 1; continue; }
        // (A clause with something it could stand for, though none chosen, stops the search; one who does their own does not.)
        const standsFor = () => wordsOf[back].some((_word, at) => phrasesAt(wordsOf[back], at, all[back]).some(entry => entry.kind === 'cue' && !ownWork(all[back], at + entry.words.length - 1)));
        // (A question that does not propose the work stops it too, or is passed over when it names nothing: "What would that even show?")
        if (all[back].question && (forgetting || !proposes(back))) {
          if (standsFor()) return undefined;
          continue;
        }
        const found = phraseIn(back, 0, all[back].words.length);
        if (found) return found;
        if (standsFor()) return undefined;
      }
      return undefined;
    };
    // `labelFrom` is where a label answered after its colon starts (see below), or -1.
    const markPost = (labelFrom: number) => {
      if (labelFrom >= 0) post.fill(true, labelFrom);
      // Whether "for" or "of" at index names what the request is for: a deliverable or someone on the team within three words, or
      // "now" or "this one" ("not needed for the cartel sweep"; "out of scope for now"), not someone else ("not a focus of the new
      // commission"; "not a priority for Washington right now"; "not a priority for this government").
      const forUs = (at: number) => {
        let probe = at;
        while (probe < at + 2 && ['the', 'this', 'that', 'our', 'my', 'your', 'these'].includes(words[probe] ?? '')) probe += 1;
        if (['now', 'one', 'us', 'me', 'today', 'tonight', 'moment', 'time', 'once'].includes(words[probe] ?? '') || (probe > at && (probe >= words.length || clause.opens[probe]))
          || (probe > at && TASK_NOUNS.has(words[probe] ?? ''))) return true;
        for (let near = at; near < Math.min(words.length, at + 3) && (near === at || !clause.opens[near]); near += 1) {
          if (DELIVERABLES.has(words[near]) || isTasker(clause.words[near], words[near], clause.words[near - 1] ?? '')) return true;
        }
        // (A piece of work named by its subject: "not needed for the Ferreira matter"; "for the Acme job".)
        if (probe > at && Boolean(clause.capitals[probe]) && TASK_NOUNS.has(words[probe + 1] ?? '') && (probe + 2 >= words.length || clause.opens[probe + 2] || !/^[a-z]/.test(words[probe + 2] ?? ''))) return true;
        return false;
      };
      // "Is not necessary the ownership structure": the object after it, as a learner may write it, when the clause opens with the copula; and
      // "out of scope is the staff and the individual workers", the label spoken before its copula, where a phrase opens.
      {
        const lead = clause.words[0] === 'it' ? 1 : 0;
        const marker = ['is', 's'].includes(clause.words[lead] ?? '') && !clause.question ? POST_NEGATIONS.find(phrase => phrase.every((word, offset) => words[lead + 1 + offset] === word)) : undefined;
        const objectAt = marker ? lead + 1 + marker.length : -1;
        if (marker && (DETERMINERS.has(words[objectAt] ?? '') || QUANTIFIERS.has(words[objectAt] ?? ''))) {
          let end = objectAt;
          while (end < words.length && !clause.opens[end] && !['because', 'since', 'as', 'and', 'but', 'so', 'cause', 'for'].includes(words[end]) && end < objectAt + 6) end += 1;
          if (!clause.words.slice(objectAt, end).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word))) post.fill(true, objectAt, end);
        }
        for (let index = 0; index < words.length && !clause.question && !reportsOthers; index += 1) {
          const spoken = POST_NEGATIONS.find(phrase => phrase.every((word, offset) => words[index + offset] === word));
          if (!spoken || !(index === 0 || clause.opens[index] || ['uh', 'um', 'er', 'and', 'then', 'so', 'while', 'but'].includes(clause.words[index - 1] ?? ''))) continue;
          const copula = index + spoken.length;
          if (!['is', 'are'].includes(clause.words[copula] ?? '') || !(DETERMINERS.has(words[copula + 1] ?? '') || QUANTIFIERS.has(words[copula + 1] ?? ''))) continue;
          let end = copula + 1;
          while (end < words.length && !clause.opens[end] && !SUBJECTS.has(clause.words[end]) && !CLAUSE_VERBS.has(clause.words[end]) && !['because', 'since', 'but', 'so', 'uh', 'um'].includes(clause.words[end])
            && end < copula + 10) end += 1;
          post.fill(true, copula + 1, end);
        }
      }
      // "The stock price stuff can go": "can go" at the end of a clause after a part of the work ("stuff", "section", "analysis"), not "the
      // chief executive can go" or "prices can go either way".
      // ("the think-tank reports can go too"; "the police checks can go as well": a word of addition may close it.)
      for (let index = 2; index + 1 < words.length && !clause.question && !reportsOthers && !quotedClause; index += 1) {
        if (clause.words[index] !== 'can' || clause.words[index + 1] !== 'go') continue;
        let tail = index + 2;
        while (tail < words.length && !clause.opens[tail] && (['now', 'please', 'pls', 'too', 'also', 'entirely', 'completely', 'altogether'].includes(clause.words[tail])
          || (clause.words[tail] === 'as' && clause.words[tail + 1] === 'well' && !clause.opens[tail + 1]))) tail += clause.words[tail] === 'as' ? 2 : 1;
        if (!(tail >= words.length || clause.opens[tail])) continue;
        // (A word of addition adds to a removal before it, in the clause or earlier: "The law and policy stuff can go too" alone may only go along.)
        // ("... can go also": "also" ends the clause.)
        const adding = clause.words.slice(index + 2, tail).some(word => ['too', 'also', 'as'].includes(word)) || (tail >= words.length && clause.brokenBy === 'also');
        if (adding && !(parsed.excludedCount > 0 || parsed.anaphora.length > 0 || clause.words.slice(0, pieceStarts[index]).some((word, at, lead) => ['without', 'skip', 'drop', 'no', 'not', 'lose', 'cut',
          'remove', 'exclude', 'leave', 'nix', 'ditch', 'scrap', 'bin', 'forget', 'omit'].includes(word) || (word === 't' && NEGATED_AUXILIARIES.has(lead[at - 1] ?? ''))
          || (word === 't' && ['don', 'do', 'won', 'can'].includes(lead[at - 1] ?? ''))))) continue;
        const headWord = clause.words[index - 1] ?? '';
        let headAt = index - 1;
        // ("the bill tracker can go as well": a tool of the work.)
        if (!(CONTENT_HEADS.has(headWord) || SECTION_NOUNS.has(headWord) || WORK_HEADS.has(headWord) || ['tracker', 'trackers'].includes(headWord)) || TIME_HEADS.has(headWord)) {
          // ("The whole section on smuggling routes can go": a part of the work, then its topic.)
          headAt = -1;
          // ("Anything relating to the election can go": what has no cue, then its topic.)
          // ("the troop and conflict sections from the standard template can go": the part of the work, then the product it is in.)
          for (let at = index - 3; at >= Math.max(pieceStarts[index], index - 7) && headAt < 0; at += -1) {
            const link = clause.words[at + 1] ?? '';
            if ((SECTION_NOUNS.has(clause.words[at]) || ['anything', 'everything', 'whatever'].includes(clause.words[at]))
              && (['on', 'about', 'of', 'covering', 'regarding', 'concerning', 'involving'].includes(link) || (['relating', 'related', 'connected', 'linked'].includes(link)
                && ['to', 'with'].includes(clause.words[at + 2] ?? ''))
                || (['from', 'in'].includes(link) && clause.words.slice(at + 2, index).some(word => ['template', 'templates', 'report', 'pack', 'brief', 'draft', 'deck', 'dossier', 'outline'].includes(word))))
              && !clause.words.slice(at + 2, index).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || RELATIVES.has(word))) headAt = at;
          }
          if (headAt < 0) continue;
        }
        let from = headAt;
        while (from > pieceStarts[index] && headAt - from < 5 && !(CLAUSE_VERBS.has(clause.words[from - 1]) && !thinkTank(clause.words, from - 1)) && !SUBJECTS.has(clause.words[from - 1])) from -= 1;
        // (", and the police checks can go too"; ", so the troop sections can go": not the word that joins it.)
        if (['and', 'or', 'but', 'then', 'also', 'plus', 'so', 'therefore', 'hence', 'thus'].includes(clause.words[from]) && from < headAt) from += 1;
        if (DETERMINERS.has(words[from] ?? '') || DETERMINERS.has(words[from - 1] ?? '') || ['anything', 'everything', 'whatever'].includes(clause.words[from] ?? '')) post.fill(true, from, index);
      }
      // A recap that sets what is out beside what is in ("so yeah registry out sanctions and news in"; "political donations out everything else in";
      // "Sanctions out, PEP in"): what stands before "out", after a filler or at its piece's start, is left out.
      for (let index = 1; index < words.length && !clause.question && !reportsOthers && !quotedClause; index += 1) {
        if (clause.words[index] !== 'out' || ['of', 'to', 'for', 'on', 'at', 'by', 'from', 'with', 'into', 'there', 'here', 'loud', 'about', 'and', 'in', 'now', 'today', 'soon']
          .includes(clause.words[index + 1] ?? '')) continue;
        let inAt = -1;
        for (let at = index + 1; at < Math.min(words.length, index + 8) && inAt < 0; at += 1) {
          if (CLAUSE_VERBS.has(clause.words[at]) || SUBJECTS.has(clause.words[at])) break;
          if (clause.words[at] === 'in' && (at + 1 >= words.length || clause.opens[at + 1] || ['thanks', 'thank', 'thx', 'bye', 'please', 'pls', 'cheers', 'ok', 'okay', 'yeah']
            .includes(clause.words[at + 1] ?? ''))) inAt = at;
        }
        if (inAt < 0) continue;
        const recapFillers = ['so', 'yeah', 'ok', 'okay', 'and', 'um', 'uh', 'er', 'then', 'basically', 'right'];
        let from = index;
        while (from > pieceStarts[index] && index - from < 4 && !recapFillers.includes(clause.words[from - 1]) && !CLAUSE_VERBS.has(clause.words[from - 1])
          && !SUBJECTS.has(clause.words[from - 1]) && !INSTRUCTIONS.has(clause.words[from - 1])) from -= 1;
        if (from === index || (from > pieceStarts[index] && !recapFillers.includes(clause.words[from - 1]))) continue;
        post.fill(true, from, index);
      }
      // "the political-risk chapter is overkill, so ..."; "Profiling the plant's staff would be a waste of time for us": a part of the work judged not
      // worth having, by a judgement that closes the clause, not "the sanctions are pointless" (a view of the world) or one that goes on.
      for (let index = 1; index < words.length && !clause.question && !reportsOthers && !quotedClause; index += 1) {
        let copulaEnd = index;
        if (['would', 'will'].includes(clause.words[index]) && clause.words[index + 1] === 'be') copulaEnd = index + 1;
        else if (!['is', 'are', 's', 're', 'seems', 'seem'].includes(clause.words[index])) continue;
        const judged = /^(?:overkill|pointless|useless|redundant|irrelevant|not useful|of no use|a waste of time|a waste of money|low value|not worth it|not worth the time|not worth the money)\b/
          .exec(clause.words.slice(copulaEnd + 1, copulaEnd + 6).join(' '));
        if (!judged) continue;
        const end = copulaEnd + 1 + judged[0].split(' ').length;
        const after = clause.words[end] ?? '';
        // ("Rumor tracking is irrelevant here; ...": a word of place or time may close it.)
        const closer = ['here', 'now', 'anyway', 'too'].includes(after) && (end + 1 >= words.length || clause.opens[end + 1]);
        const closes = end >= words.length || clause.opens[end] || closer || (after === 'for' && (forUs(end + 1) || ['us', 'me', 'this', 'our', 'a'].includes(words[end + 1] ?? '')))
          || (['so', 'and'].includes(after) && (FILLERS.has(words[end + 1] ?? '') || instruction(end + 1) || newClause(end + 1)));
        if (!closes) continue;
        // (Its subject: the words before it back to a verb, a subject or the piece's start: "Fiona and I agreed the political-risk chapter is overkill".)
        let from = index;
        while (from > pieceStarts[index] && index - from < 9 && !SUBJECTS.has(clause.words[from - 1]) && !(CLAUSE_VERBS.has(clause.words[from - 1]) && !thinkTank(clause.words, from - 1))
          && !/^[a-z]{3,}ed$/.test(clause.words[from - 1]) && !(['that', 'think', 'feel', 'believe', 'reckon', 'so', 'honestly', 'frankly', 'um', 'uh', 'well', 'also'].includes(clause.words[from - 1])
            && !thinkTank(clause.words, from - 1))) from -= 1;
        const subject = clause.words.slice(from, index);
        const head = subject.some(word => SECTION_NOUNS.has(word) || WORK_HEADS.has(word) || ['review', 'research', 'study', 'studies', 'literature', 'profiling', 'profiles', 'monitoring',
          'tracking', 'coverage', 'screening', 'checks', 'check', 'mapping'].includes(word)) || /^(?:profiling|monitoring|tracking|scraping|crawling|chasing|mapping|searching)$/.test(subject[0] ?? '');
        if (!subject.length || subject.length > 9 || !head || subject.some((word, at) => SUBJECTS.has(word) || (CLAUSE_VERBS.has(word) && !thinkTank(subject, at)))) continue;
        post.fill(true, from, index);
      }
      // "For this engagement the crypto material is out"; "the disinformation workstream is closed": "out" or "closed" ending the clause after a
      // part of the work and its determiner, not "the report is out" (published), "the port is closed" or "the jury is out".
      // (And "cut", "removed", "dropped" or "scrapped", after a part of the work: "the maritime and port-security piece is cut"; "the leadership and
      // key leader mapping is removed"; "the bank account analysis is dropped altogether". Without a determiner, the words that open the piece are
      // the object when they are only nouns: "vessel and AIS work is out"; "corporate registry and incorporation docs are out". "And so is" goes on
      // with it: "the sanctions and coup-risk sections are out, and so is the propaganda review".)
      for (let index = 1; index + 1 < words.length && !clause.question && !reportsOthers && !quotedClause; index += 1) {
        // ("the forum crawl is definitely out": an adverb of stance or time may come first.)
        const adverb = ['definitely', 'now', 'also', 'officially', 'firmly', 'simply', 'just', 'entirely', 'completely', 'totally', 'still'].includes(clause.words[index + 1] ?? '') ? 1 : 0;
        const state = clause.words[index + 1 + adverb] ?? '';
        if (!['is', 'are', 's', 're'].includes(clause.words[index]) || !PART_STATES.has(state)) continue;
        let end = index + 2 + adverb;
        while (end < words.length && !clause.opens[end] && (['now', 'too', 'entirely', 'completely', 'altogether', 'permanently', 'please', 'pls'].includes(clause.words[end])
          || (clause.words[end] === 'for' && ['good', 'now'].includes(clause.words[end + 1] ?? '')) || (clause.words[end] === 'good' && clause.words[end - 1] === 'for'))) end += 1;
        // ("the narrative analysis is cut from the Quito flower exporter project": what it is cut from is the work itself.)
        if (clause.words[end] === 'from' && pieceEnds[end] - end <= 9 && [TASK_NOUNS, DELIVERABLES, OUT_OF_PLACES].some(heads => heads.has(words[pieceEnds[end] - 1] ?? ''))
          && !clause.words.slice(end + 1, pieceEnds[end]).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || RELATIVES.has(word))) end = pieceEnds[end];
        if (!(end >= words.length || clause.opens[end])) continue;
        const head = clause.words[index - 1] ?? '';
        if (!(PART_HEADS.has(head) || (state !== 'out' && state !== 'closed' && ['review', 'reviews', 'summary', 'assessment', 'digest'].includes(head)))) continue;
        // ("For now" times it: see conditionAhead.)
        if (clause.words.slice(index + 2, end).includes('now') && clause.words.slice(index + 2, end).includes('for')) continue;
        let from = index - 2;
        // (A verb that starts a phrase GRIDLOCK reads is part of a noun: "the think-tank and academic material is out".)
        while (from >= Math.max(pieceStarts[index], index - 8) && !DETERMINERS.has(words[from]) && !(CLAUSE_VERBS.has(clause.words[from]) && !startsPhrase(from)) && !SUBJECTS.has(clause.words[from])) from -= 1;
        let objectFrom = from >= Math.max(pieceStarts[index], index - 8) && DETERMINERS.has(words[from]) ? from : -1;
        if (objectFrom < 0 && index - pieceStarts[index] <= 6 && clause.words.slice(pieceStarts[index], index).every((word, offset) => !(CLAUSE_VERBS.has(word) && !startsPhrase(pieceStarts[index] + offset)) && !SUBJECTS.has(word)
          && !RELATIVES.has(word) && !FILLERS.has(word) && !SCENES.has(word) && !(offset === 0 && instruction(pieceStarts[index])))) objectFrom = pieceStarts[index];
        if (objectFrom < 0) continue;
        post.fill(true, objectFrom, index);
        if (end < words.length && clause.words[end] === 'and' && clause.words[end + 1] === 'so' && ['is', 'are'].includes(clause.words[end + 2] ?? '')) {
          let alsoEnd = end + 3;
          while (alsoEnd < words.length && !clause.opens[alsoEnd] && !CLAUSE_VERBS.has(clause.words[alsoEnd]) && !SUBJECTS.has(clause.words[alsoEnd]) && alsoEnd < end + 10) alsoEnd += 1;
          if (DETERMINERS.has(words[end + 3] ?? '') && (alsoEnd >= words.length || clause.opens[alsoEnd])) post.fill(true, end + 3, alsoEnd);
        }
      }
      // In a question or a report, an exclusion stated after its object describes ("is a coup off the table?").
      for (let index = 0; index < words.length && !clause.question && !reportsOthers && !quotedClause; index += 1) {
        const marker = POST_NEGATIONS.find(phrase => phrase.every((word, offset) => words[index + offset] === word));
        if (!marker) continue;
        const next = index + marker.length;
        const after = words[next] ?? '';
        const more = next < words.length && !clause.opens[next];
        // Before "to" or a passive's "by" it describes ("companies not required to file"; "sanctions can be ignored by oligarchs"),
        // and before "of" or "for" when they name someone other than the team.
        if (after === 'to' || after === 'by') continue;
        if ((after === 'of' || after === 'for') && !forUs(next + 1)) continue;
        // Any other word after it in its piece says where or when it holds ("not required in Delaware"; "out of scope under the
        // treaty") or makes it an adjective or a verb with its object ("unnecessary force"; "excluded from SWIFT"), unless it is a
        // filler, the deliverable it leaves something out of or a reason ("not needed this time"; "social media excluded from the
        // sweep"; "can be skipped in this sweep"; "not needed because the client has it").
        // (Or the job itself after "this" or "our": "executive profiles are not needed on this file"; "... the last thing we need on this case".)
        const ours = (at: number) => words.slice(at, at + 5).some((word, offset) => (DELIVERABLES.has(word) || (word === 'one' && ['this', 'that'].includes(words[at + offset - 1] ?? ''))
          || ((TASK_NOUNS.has(word) || word === 'file') && ['this', 'our'].includes(words[at + offset - 1] ?? '')))
          && !clause.opens.slice(at, at + offset + 1).some(Boolean));
        // ("not required at any stage")
        const filler = (ANSWER_FILLERS.has(after) && after !== 'the' && (after !== 'at' || words[next + 1] === 'all' || (words[next + 1] === 'any' && ['stage', 'point', 'time'].includes(words[next + 2] ?? ''))))
          || (after === 'right' && words[next + 1] === 'now') || (after === 'at' && ['the', 'this'].includes(words[next + 1] ?? '') && ['moment', 'stage', 'point'].includes(words[next + 2] ?? ''))
          // ("the daily news feed is no longer needed going forward"; "not needed from now on": for good.)
          || (after === 'going' && words[next + 1] === 'forward') || (after === 'from' && ['now', 'here'].includes(words[next + 1] ?? '') && ['on', 'onwards', 'onward'].includes(words[next + 2] ?? ''))
          || ['anymore', 'henceforth', 'permanently', 'hereafter'].includes(after)
          // ("dropped permanently at the client's request"; "removed from scope per the client's instruction": whose decision it is.)
          || (['at', 'on', 'per', 'following', 'upon'].includes(after) && words.slice(next + 1, next + 6).some(word => ['request', 'instruction', 'direction', 'decision',
            'wish', 'insistence'].includes(word)))
          // ("out of scope under this week's change order": the change to the engagement that leaves it out.)
          || (['under', 'per', 'following', 'after'].includes(after) && /^(?:[a-z]+ ){0,4}?(?:change order|change request|variation order|amendment|engagement letter|statement of work|sow|scope change|revised scope|work order)\b/
            .test(clause.words.slice(next + 1, next + 9).join(' ')));
        // A request may go on in the same run of words ("social media digging not needed just employment history"; "social media's
        // not needed and get me the subject's employer"; "news not needed we have it"), but not "police permits are not required it
        // seems".
        const nowThat = after === 'now' && words[next + 1] === 'that';
        // ("the geopolitical stuff isn't needed and the internet searches aren't needed either"; "the online stuff isn't needed and oh the old
        // incident list can go in the appendix".)
        // ("the regulation and policy background is not needed the client knows it by heart": a run-on clause of the client's or the team's.)
        const speakerAt = DETERMINERS.has(after) ? next + 1 : next;
        const runOn = isTasker(clause.words[speakerAt] ?? '', words[speakerAt] ?? '', clause.words[speakerAt - 1] ?? '') && !['seems', 'seem', 'appears', 'appear'].includes(clause.words[speakerAt + 1] ?? '')
          && (STATING_VERBS.has(clause.words[speakerAt + 1] ?? '') || /^[a-z]{2,}s$/.test(clause.words[speakerAt + 1] ?? '') || HELD_VERBS.has(clause.words[speakerAt + 1] ?? ''));
        const goesOn = !nowThat && (RESTRICTIONS.has(after) || FILLERS.has(after) || instruction(next) || ADDRESSEES.has(after) || runOn)
          || (!nowThat && ['and', 'but', 'so'].includes(after) && (instruction(next + 1) || FILLERS.has(words[next + 1] ?? '') || newClause(next + 1)
            || ['oh', 'also', 'then', 'plus', 'btw', 'and'].includes(words[next + 1] ?? '')));
        const ourReason = ['because', 'since', 'as', 'cause', 'cuz', 'coz'].includes(after) && marker.length > 1 && (ADDRESSEES.has(words[next + 1] ?? '')
          || isTasker(clause.words[next + 2] ?? '', words[next + 2] ?? '', clause.words[next + 1] ?? '') || isTasker(clause.words[next + 1] ?? '', words[next + 1] ?? '', ''));
        if (more && (!filler || (after === 'now' && words[next + 1] === 'that')) && !goesOn && after !== 'of' && !(['from', 'in', 'on'].includes(after) && ours(next + 1)) && !ourReason) continue;
        let start = index;
        // (An adverb between the copula and it goes with the copula: "Note that the news feed is now out of scope".)
        while (start > 0 && !clause.opens[start] && (COPULAS.has(words[start - 1]) || (start > 1 && POST_ADVERBS.has(words[start - 1]) && COPULAS.has(words[start - 2])))) start -= 1;
        // A hedge before it makes it a guess, not a request ("financial details are probably unnecessary at this stage, though you
        // may include them").
        if (HEDGES.has(clause.words[start - 1] ?? '') || HEDGES.has(clause.words[index - 1] ?? '')) continue;
        // A past or present perfect tense describes ("the arrest was unnecessary"; "Telegram has been off limits since the coup").
        // (Not a decision on a part of the work announced in the present perfect: "the news-monitoring workstream has been descoped".)
        const announced = marker.join(' ') === 'been descoped' && [WORK_HEADS, SECTION_NOUNS, CONTENT_HEADS].some(heads => heads.has(clause.words[start - 2] ?? ''));
        if (clause.words.slice(start, index).some(word => word === 'was' || word === 'were') || (['has', 'have', 'had'].includes(clause.words[start - 1] ?? '') && !announced)) continue;
        if (announced) start -= 1;
        // One that may state a rule or a fact ("off limits", "off the table", "not a priority") asks only where it closes a clause
        // that it opens with its object ("crypto is off the table"), not before more words, after a phrase that sets a scene or
        // before a relative clause ("crypto payments are off limits under the new rule"; "under the new law, foreign funding is off
        // limits"; "ground troops are off the table, which leaves air strikes").
        // A piece before it that names the deliverable or opens a request frames it as one ("For this sweep, crypto is off the
        // table"; "Map the directors, crypto is off the table").
        // (A piece of courtesy alone frames it too: "Por favor, the regulatory part is off the table".)
        const framed = (head: number, end: number) => (instruction(head) && opensInstruction(head))
          // ("Separately, forum and Telegram material is off the table": a word that only moves on.)
          || (end - head === 1 && ['separately', 'also', 'additionally', 'finally', 'besides', 'btw', 'oh', 'and', 'plus', 'lastly', 'secondly', 'thirdly'].includes(clause.words[head] ?? ''))
          || (end > head && clause.words.slice(head, end).every(word => COURTESY.has(word)))
          || words.slice(head, Math.min(end, head + 12)).some((word, offset) => ((DELIVERABLES.has(word) || TASK_NOUNS.has(word) || word === 'one') && offset > 0
            && ['this', 'the', 'our', 'my', 'your', 'for', 'in'].includes(words[head + offset - 1] ?? ''))
            || (['for', 'per'].includes(words[head + offset - 1] ?? '') && isTasker(clause.words[head + offset], word, 'the')));
        if (STATING.includes(marker.join(' ')) && ((more && !filler && after !== 'for') || (pieceStarts[start] > 0 && !framed(pieceStarts[pieceStarts[start] - 1], pieceStarts[start]))
          || (clause.opens[next] && (RELATIVES.has(words[next] ?? '') || ['so', 'meaning', 'hence', 'therefore', 'thus'].includes(words[next] ?? ''))))) continue;
        // ("news reports we don't need": before an exclusion stated after its object, "reports" is that object.) Inside quotes, or in
        // what a report, a claim or a headline says, it describes ("verify the headline 'police reform is not a priority'"; "verify
        // the report that sanctions on Russian banks are off the table").
        // (A "that" standing alone for what came before is no relative pronoun: "so that's out of scope too".)
        // ("so that one's off your plate": "that one" stands alone the same way.)
        const demonstrative = (at: number) => words[at] === 'that' && (at === start - 1 || (at === start - 2 && ['one', 'bit', 'part', 'side'].includes(words[start - 1] ?? '')))
          && (at === pieceStarts[start] || ['so', 'and', 'but', 'then', 'also', 'which'].includes(words[at - 1] ?? ''));
        // (Nor a "that" after a verb of saying or knowing, which opens what is said: "Note that the news feed is now out of scope"; "we agreed that
        // the forums are not needed".)
        const complement = complementThat;
        if (words.slice(Math.max(pieceStarts[start], start - 4), start).some((word, offset) => RELATIVE_HEADS.has(word) && !demonstrative(Math.max(pieceStarts[start], start - 4) + offset)
          && !complement(Math.max(pieceStarts[start], start - 4) + offset))
          || asking(start) || reported(start, false)) continue;
        if (quotedAt(index) || words.slice(Math.max(pieceStarts[start], start - 8), start).some((word, offset, list) => word === 'that' && REPORT_NOUNS.has(list[offset - 1] ?? ''))) continue;
        if (clause.words.slice(Math.max(pieceStarts[start], start - 6), start).some((word, offset) => (CONDUCT.has(word) || NO_CONDUCT.has(word) || TRAVEL.has(word)
          || (PLACE_NOUNS.has(word) && ((marker[0] === 'off' && marker[1]?.startsWith('limit')) || marker.some(part => part.startsWith('avoid')))))
          && !startsPhrase(Math.max(pieceStarts[start], start - 6) + offset))) continue;
        // A piece that opens with a scene or a reason describes ("with sanctions off the table, track ..."; "since sanctions are off the
        // table, ..."), and so does "excluded from" a list or a scheme ("Chinese firms excluded from the entity list"), and a clause
        // after a label of background ("Background: regime change is off the table").
        if (['with', 'since', 'as', 'given', 'because', 'once', 'while', 'if', 'unless', 'when', 'whenever', 'after', 'before', 'until', 'although', 'though']
          .includes(clause.words[pieceStarts[start]] ?? '')) continue;
        if (after === 'from' && words.slice(next + 1, Math.min(pieceEnds[next] ?? words.length, next + 5)).some(word => LISTS.has(word))) continue;
        if (clause.afterColon && clauseIndex > 0 && colonNext(clauseIndex - 1) && all[clauseIndex - 1].words.length <= 2
          && ['background', 'context', 'situation', 'fyi', 'recap', 'history'].includes(all[clauseIndex - 1].words[0] ?? '')) continue;
        if (qualified(pieceStarts[start], start)) continue;
        let from = start;
        const opensVerb = (at: number) => instruction(at) && opensInstruction(at);
        while (from > 0 && start - from < 2 && !clause.opens[from] && !POST_STOPS.has(words[from - 1]) && !opensVerb(from - 1)) from -= 1;
        if (from > 0 && from < start && !clause.opens[from] && DETERMINERS.has(words[from - 1])) from -= 1;
        // A short list of nouns, or a noun phrase of up to four words, that opens its piece is the object whole ("stock prices and
        // market commentary are out of scope"; "dark web forum posts are out of scope").
        // (Spoken fillers that open the piece are no part of it: "um the regulation and policy background is not needed".)
        // (In a run-on voice note, a spoken filler ends what came before: "for the salmon farmer um the regulation and policy background is not needed".)
        let head = pieceStarts[from];
        for (let at = from - 1; at > head; at -= 1) if (['um', 'uh', 'er', 'erm'].includes(clause.words[at])) { head = at + 1; break; }
        // (After a "that" of saying or knowing, what is said opens there: "please be advised that profiles of the board are not required".)
        for (let at = from - 1; at > head; at -= 1) if (complementThat(at)) { head = at + 1; break; }
        while (head < from && ['um', 'uh', 'er', 'erm', 'ah', 'oh', 'so', 'well', 'ok', 'okay'].includes(clause.words[head])) head += 1;
        // (Up to six words with a compound modifier among them: "a census-based demographic analysis".)
        // (Or up to six that a determiner opens: "the ongoing news-monitoring workstream has been descoped".)
        if (from > head && (['and', 'or'].includes(words[from - 1]) || start - head <= 4 || (start - head <= 6 && (clause.words.slice(head, start).some(word => COMPOUND_MODIFIERS.has(word)) || DETERMINERS.has(words[head])))
          || (start - head <= 9 && words.slice(head, from).some(word => word === 'and' || word === 'or')))
          && from - head <= 7 && !clause.words.slice(head, start).some(word => word === 'between' || word === 'among' || word === 'amongst')
          && clause.words.slice(head, from).every((word, offset) => (!CLAUSE_VERBS.has(word) || thinkTank(clause.words, head + offset)) && !opensVerb(head + offset) && !SUBJECTS.has(word)
            && (!POST_STOPS.has(words[head + offset]) || ['and', 'or'].includes(words[head + offset]))
            && !SCENES.has(word) && !FILLERS.has(word))) from = head;
        if (from === start && clause.opens[start] && start > 0 && STANDALONE.includes(marker.join(' '))) {
          // Standing alone after a comma or a dash, it excludes a short phrase before it ("live feeds and breaking news — out of
          // scope for this one").
          let end = next;
          while (end < words.length && !clause.opens[end] && ANSWER_FILLERS.has(words[end])) end += 1;
          // (A short aside between them is skipped: "Flight and aircraft tracking (ADS-B) dropped from scope".)
          let labelStart = pieceStarts[start - 1];
          // (So is a word between commas that only moves on: "The dark web sweep, though, isn't needed at all".)
          const asideSkipped = labelStart > 0 && ((clause.asides[labelStart] && start - labelStart <= 3 && !clause.asides[pieceStarts[labelStart - 1]])
            || (start - labelStart <= 2 && clause.words.slice(labelStart, start).every(word => ['though', 'however', 'then', 'too', 'also', 'meanwhile', 'instead', 'conversely'].includes(word))));
          if (asideSkipped) labelStart = pieceStarts[labelStart - 1];
          // (A list of two pieces joined by "and" goes together: "Any verification of the authenticity of social posts, and any disinformation or bot
          // analysis, is expressly excluded".)
          const joinedPiece = !asideSkipped && labelStart > 0 && ['and', 'or'].includes(clause.words[labelStart] ?? '') && pieceStarts[labelStart - 1] === 0
            && labelStart - pieceStarts[labelStart - 1] <= 10 && !clause.words.slice(0, labelStart).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word))
            && (DETERMINERS.has(clause.words[0] ?? '') || QUANTIFIERS.has(clause.words[0] ?? ''));
          if (joinedPiece) labelStart = 0;
          const label = clause.words.slice(labelStart, start);
          const followed = end < words.length && !clause.opens[end] && !(['from', 'in', 'on'].includes(words[end]) && ours(end + 1)) && !(words[end] === 'for' && forUs(end + 1));
          if (followed || label.length > (asideSkipped ? 8 : joinedPiece ? 16 : 5) || instruction(labelStart)
            || label.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word))) continue;
          from = labelStart;
        }
        // A scene set before its object, in its piece or the piece before, makes it state a rule or a fact ("Under the new
        // procurement rule Chinese firms are excluded"; "Now the border is off limits"; "In Wyoming, ownership filings aren't
        // required"), unless the scene names the deliverable or the team ("For the Karachi sweep, social media is not needed").
        // (Nor one that dates the decision by the meeting it came from: "Following Tuesday's call, the news-monitoring workstream has been descoped".)
        const scene = (head: number, end: number) => head < end && SCENES.has(clause.words[head])
          && !(['for', 'at'].includes(words[head]) && words.slice(head, Math.min(end, head + 16)).every(word => ANSWER_FILLERS.has(word) || TIME_FILLERS.has(word)))
          && !(['following', 'after', 'since', 'per'].includes(clause.words[head]) && clause.words.slice(head + 1, Math.min(end, head + 6)).some(word => MEETING_NOUNS.has(word)))
          && !words.slice(head, Math.min(end, head + 16)).some((word, offset) => DELIVERABLES.has(word) || OUT_OF_PLACES.has(word) || TASK_NOUNS.has(word) || word === 'one'
            || isTasker(clause.words[head + offset], word, clause.words[head + offset - 1] ?? ''));
        const objectStart = wholeFrom(from);
        const objectHead = pieceStarts[objectStart];
        if (scene(objectHead, objectStart) || (objectHead > 0 && scene(pieceStarts[objectHead - 1], objectHead))) continue;
        // After its object's verb, a one-word exclusion before "from" describes that object ("track Chinese firms excluded from the
        // list of approved suppliers").
        if (marker.length === 1 && after === 'from' && objectHead < objectStart && start === index
          && !clause.words.slice(Math.max(objectHead, objectStart - 8), objectStart).some(word => FRAMES.has(word))) continue;
        // The noun phrase that opens the piece, when a preposition joins its head to what follows ("translation of the police reports
        // is unnecessary"; "typos in the vessel names can be ignored"; "individual profiles of health ministry staff are out of
        // scope"): the head is what is not wanted. Its own cues are excluded; what follows is left out too only when the head is a kind
        // of content ("coverage of the elections is not needed"), not a task, a format or a time ("paper copies of the court filings";
        // "weekend coverage of the border clashes"), and it asks for nothing either way. A head that is the "-ing" form of a task does
        // the same ("printing the Telegram screenshots isn't necessary"), unless it collects ("monitoring the live feeds is not needed").
        const phrase = pieceStarts[objectStart];
        const phraseWords = clause.words.slice(phrase, start);
        // (Not the "to" of "day-to-day" or "face-to-face".)
        const prepAt = phraseWords.findIndex((word, offset) => offset > 0 && OBJECT_PREPOSITIONS.has(word) && !(word === 'to' && phraseWords[offset - 1] === phraseWords[offset + 1]));
        const plainPhrase = phraseWords.length > 0 && phraseWords.length <= 12 && phraseWords.every((word, offset) => !(CLAUSE_VERBS.has(word) && !thinkTank(phraseWords, offset)) && !SUBJECTS.has(word)
          && !RELATIVES.has(word) && !FILLERS.has(word) && !(offset === 0 && opensVerb(phrase)) && !['yes', 'ok', 'okay', 'fine', 'please', 'pls'].includes(word));
        const first = phraseWords[0] === 're' ? phraseWords[1] ?? '' : phraseWords[0] ?? '';
        const firstAt = phraseWords[0] === 're' ? phrase + 1 : phrase;
        const gerund = /^[a-z]{3,}ing$/.test(first) && !startsPhrase(firstAt) && (DETERMINERS.has(words[firstAt + 1] ?? '') || QUANTIFIERS.has(words[firstAt + 1] ?? ''))
          && ![first.slice(0, -3), `${first.slice(0, -3)}e`, first.slice(0, -4), first.replace(/ying$/, 'y')].some(root => GERUND_COLLECTING.has(root));
        // A piece of logistics or an approval is no kind of material ("Police permission for the drone flight isn't required"; "A police
        // escort isn't needed this time"; "Company sign-off on the vessel list isn't required").
        if (logistics(clause.words, plainPhrase && prepAt > 0 ? phrase : objectStart, plainPhrase && prepAt > 0 ? phrase + prepAt : start)) continue;
        if (plainPhrase && (prepAt > 0 || gerund)) {
          const headEnd = prepAt > 0 ? phrase + prepAt : start;
          const headWords = clause.words.slice(phrase, headEnd);
          const headCue = !gerund && words.slice(phrase, headEnd).some((word, offset) => (BY_FIRST.get(word) ?? []).some(entry => entry.kind !== 'negation'
            && entry.kind !== 'affirmation' && entry.words.every((part, shift) => words[phrase + offset + shift] === part)));
          const content = !gerund && headWords.some(word => CONTENT_HEADS.has(word)) && !headWords.some(word => TIME_HEADS.has(word))
            && ['of', 'on', 'from', 'in', 'over', 'across', 'within'].includes(clause.words[headEnd] ?? '');
          if (headCue) for (const at of [...Array(headEnd - phrase).keys()].map(offset => phrase + offset)) post[at] = true;
          if (headCue || content) for (let at = start; at < next; at += 1) post[at] = true;
          if (content && !headCue) for (let at = phrase; at < start; at += 1) post[at] = true;
          else for (let at = headEnd; at < start; at += 1) neutral[at] = true;
          continue;
        }
        for (let at = objectStart; at < next; at += 1) post[at] = true;
        // ("the sanctions screening is already handled by the client's compliance team, so that's out of scope too": a pronoun for what came
        // before; see anaphor.)
        const pronounBefore = objectStart === start && start > 0 && ['that', 'it', 'this'].includes(clause.words[start - 1] ?? '')
          && (start - 1 === pieceStarts[start] || ['so', 'and', 'but', 'then', 'also'].includes(clause.words[start - 2] ?? ''));
        const objectWords = clause.words.slice(objectStart, start).filter(word => !COPULAS.has(word) && word !== 's');
        // ("so that one's off your plate": "that one" as one pronoun.)
        const thatOne = objectWords.length === 2 && ['that', 'this'].includes(objectWords[0]) && ['one', 'bit', 'part', 'side'].includes(objectWords[1]);
        if (pronounBefore || thatOne || (start - objectStart <= 2 && objectWords.length === 1 && ANAPHOR_PRONOUNS.has(objectWords[0]))) {
          const referent = referentBefore(pronounBefore ? start - 1 : objectStart, singularAt(pronounBefore ? start - 1 : objectStart));
          if (referent) parsed.anaphora.push(referent);
        }
        // The deliverable it leaves something out of holds what is asked for and asks for nothing itself: "sweep" in "social
        // media excluded from the sweep" or "Telegram can be skipped in this sweep" is no request for open-web collection.
        if (after === 'from' || after === 'in') {
          for (let at = next + 1; at <= next + 3 && at < words.length && !clause.opens[at]; at += 1) if (DELIVERABLES.has(words[at])) neutral[at] = true;
        }
      }
      // "Social media, please no": a phrase before a "please no" or "pls no" that ends the clause. A bare "no" there may report a
      // finding ("Sanctions hit - no") or a stance ("cartel no"), so it excludes nothing.
      for (let index = 1; index < words.length && !clause.question; index += 1) {
        if (words[index] !== 'no' || index + 1 < words.length || (words[index - 1] !== 'please' && words[index - 1] !== 'pls') || !clause.opens[index - 1]) continue;
        const labelStart = pieceStarts[index - 2] ?? 0;
        const label = clause.words.slice(labelStart, index - 1);
        if (index < 2 || !label.length || label.length > 4 || instruction(labelStart)
          || label.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || ANSWER_STOPS.has(word) || RELATIVE_HEADS.has(word) || /^[a-z]{2,}ed$/.test(word))) continue;
        for (let at = labelStart; at <= index; at += 1) post[at] = true;
      }
      // A question that asks for something ("can you keep social media out of the report?") still asks, with or without its question mark.
      // ("For the Tripoli review, could you please leave the sanctions screening out altogether?": the polite frame right before the verb.)
      const politeAt = (at: number) => {
        let lead = at - 1;
        while (lead > 0 && ['please', 'pls', 'kindly', 'just'].includes(clause.words[lead])) lead -= 1;
        return ['you', 'u'].includes(clause.words[lead] ?? '') && ['can', 'could', 'would', 'will'].includes(clause.words[lead - 1] ?? '') && (lead - 1 === 0 || clause.opens[lead - 1]);
      };
      for (let index = 0; index < words.length && !reportsOthers; index += 1) {
        const politeQuestion = politeAt(index);
        if (clause.question && !politeQuestion) continue;
        // ("Leave the PNG political stuff off"; "leave the nominee profiles aside"; "take the gas price analysis out".)
        // ("boss wants the beneficial owner stuff OUT of the Lagos deck": what the team or the client wants out of the product.)
        const wanting = ['want', 'wants', 'wanted', 'need', 'needs', 'prefer', 'prefers'].includes(clause.words[index] ?? '') && (['we', 'i'].includes(clause.words[index - 1] ?? '')
          || isTasker(clause.words[index - 1] ?? '', words[index - 1] ?? '', clause.words[index - 2] ?? ''));
        // ("I keep getting drafts with share price charts. Please strip those out": "strip" and "cut" as "take".)
        const ends = wanting ? ['out'] : ({ keep: ['out', 'off'], leave: ['out', 'off', 'aside'], take: ['out', 'off'], strip: ['out'], cut: ['out'], switch: ['off'], turn: ['off'] } as Record<string, string[]>)[words[index]];
        if (!ends || ['don', 'dont', 'never', 'not', 'doesn', 'doesnt'].includes(words[index - 1] ?? '') || words[index - 2] === 'don') continue;
        // (A list of nouns between them may hold commas: "Please leave valuation, equity and capital structure out entirely".)
        const listItem = (at: number) => clause.opens[at] && !clause.asides[at] && !SUBJECTS.has(clause.words[at]) && !CLAUSE_VERBS.has(clause.words[at])
          && !instruction(at) && !FILLERS.has(words[at]) && !RELATIVES.has(clause.words[at]);
        for (let at = index + 2; at <= Math.min(words.length - 1, index + 12) && (!clause.opens[at] || listItem(at)); at += 1) {
          if (!ends.includes(words[at])) continue;
          // "Out" must end the phrase or lead to what is left out of ("out of it", "out of the report", "out for now"); the
          // words before it must be an object, with no verb or idiom among them ("keep monitoring flights in and out of Minsk";
          // "keep a list ... and figure out"; "keep an eye out").
          const ofWhat = (words[at] === 'out' && words[at + 1] === 'of' && (['it', 'this', 'that', 'scope'].includes(words[at + 2] ?? '')
            || words.slice(at + 2, Math.min(pieceEnds[at] ?? words.length, at + 8)).some(word => OUT_OF_PLACES.has(word))))
            // ("take it off the plan"; "take the bank section off the report": "off" what the product is.)
            || (words[index] === 'take' && words[at] === 'off' && words.slice(at + 1, Math.min(pieceEnds[at] ?? words.length, at + 5)).some(word => OUT_OF_PLACES.has(word)))
            // ("leave it out of what you pull": out of the work itself.)
            || (words[at] === 'out' && words[at + 1] === 'of' && words[at + 2] === 'what' && ['you', 'we', 'u'].includes(words[at + 3] ?? '')
              && ['pull', 'collect', 'send', 'deliver', 'cover', 'do', 'gather', 'produce', 'write', 'compile', 'search', 'research', 'run'].includes(words[at + 4] ?? ''));
          // ("Take off" leaves out only of a product: "take the gloves off" does not, nor does a want of something out of anything else.)
          if (words[index] === 'take' && words[at] === 'off' && !ofWhat) continue;
          // (Nor a want of something out of anything else, unless it is a kind of source, which no one is sent away from: "client wants Telegram out".)
          const sourceOut = wanting && words[at] === 'out' && (at + 1 >= words.length || clause.opens[at + 1])
            && words.slice(index + 1, at).some((_word, offset) => phrasesAt(words, index + 1 + offset, clause).some(entry => entry.kind === 'cue' && (SOURCE_CUES.has(entry.phrase) || CHANNEL_CUES.has(entry.phrase))));
          if (wanting && !ofWhat && !sourceOut) continue;
          // "Keep" needs what it keeps something out of, or a time ("keep the crypto angle out of the report"), since a bare "keep X
          // out" may be a policy ("keep Chinese firms out"); "leave the banks out" asks, and so does one that "and" and another request
          // follow ("Leave the Ukrainian government statements aside and focus on what independent journalists are reporting").
          // ("leave the crypto out and the sanctions screening is fine to keep": "and" and a clause of its own.)
          const closes = ofWhat || KEEP_CLOSERS.has(words[at + 1] ?? '') || (words[index] !== 'keep' && (at + 1 >= words.length || clause.opens[at + 1]))
            || (words[at + 1] === 'and' && (instruction(at + 2) || newClause(at + 2)));
          // A time limit, a qualifier or a move elsewhere in the product sets the words aside without excluding ("Leave the police logs out
          // until the FOI comes back"; "Keep the bank statements out of the public version"; "it belongs in the annex").
          // ("out of the summary but in the annex": a move within the product, in the clause "but" opens after it.)
          const placed = (list: readonly string[]) => list.slice(0, 3).some((next, shift) => ['in', 'into', 'for', 'to'].includes(next)
            && OUT_OF_PLACES.has(stem((DETERMINERS.has(list[shift + 1] ?? '') ? list[shift + 2] : list[shift + 1]) ?? '')));
          const following = all[clauseIndex + 1];
          const butIn = clause.words.slice(at + 1, Math.min(words.length, at + 14)).some((word, offset, rest) => word === 'but' && placed(rest.slice(offset + 1)))
            || (clause.brokenBy === 'but' && following !== undefined && following.sentence === clause.sentence && (placed(following.words)
              // ("keep the police-report annex out of the board pack but send it to me separately": it still goes out, by itself.)
              || (['send', 'email', 'forward', 'give', 'share', 'pass'].includes(following.words[0] ?? '') && ['it', 'them', 'that', 'those', 'this'].includes(following.words[1] ?? ''))))
            // ("out of the main report - the annex is fine for those": another part of the product welcomes it.)
            || clause.words.slice(at + 1, Math.min(words.length, at + 16)).some((word, offset, rest) => ['annex', 'annexes', 'appendix', 'appendices', 'annexe', 'backup',
              'back-up', 'separate', 'internal'].includes(word) && rest.slice(offset + 1, offset + 6).some(next => WELCOME.has(next) || ['goes', 'go', 'belongs', 'belong'].includes(next)));
          if (conditionAhead(at) || qualified(index + 1, Math.min(words.length - 1, at + 8)) || relocates(at + 1) || butIn) break;
          // ("Keep the vessel names out of the public summary but use them in the internal annex": a handling rule.)
          if (clause.words.slice(index + 1, at).some(word => NAME_WORDS.has(word) || PERSONAL_DETAILS.has(word)) || clause.words.slice(at + 1, Math.min(words.length, at + 14)).some((word, offset, rest) => ['use', 'keep', 'include', 'put', 'move'].includes(word) && ['them', 'it', 'those'].includes(rest[offset + 1] ?? ''))) break;
          // ("Take the shareholder tables out of the main report and put them in an annex" moves them; "take the sanctions designations out of the
          // Bishkek fertilizer report" leaves them out of it.)
          if (words[index] === 'take' && ((!clause.words.slice(index + 1, at).some(word => SECTION_NOUNS.has(word)) && !ofWhat)
            || clause.words.slice(at + 1, Math.min(words.length, at + 12)).some(word => ['put', 'move', 'moved', 'place', 'paste', 'add'].includes(word)))) break;
          const between = clause.words.slice(index + 1, at);
          // (A verb's form after a determiner or before a noun it qualifies is a noun or an adjective: "the draft data-protection bill"; "the
          // customs agents' contact list"; "the law review articles".)
          // ("leave the registry and incorporation work out": a part of the work at the end of the object is a noun.)
          const nounUse = (offset: number) => offset > 0 && (DETERMINERS.has(between[offset - 1] ?? '') || COMPOUND_PARTNERS.has(between[offset + 1] ?? '') || (offset === between.length - 1 && PART_HEADS.has(between[offset] ?? ''))
            || (AMBIGUOUS_INSTRUCTIONS.has(stem(between[offset])) && !DETERMINERS.has(between[offset - 1] ?? '')));
          const object = !(between[0] ?? '').endsWith('ing') && between.every((word, offset) => ((!COLLECTION_VERBS.has(word) && !CLAUSE_VERBS.has(word)) || nounUse(offset))
            && !KEEP_IDIOMS.has(word) && (!OUT_VERBS.has(word) || nounUse(offset))) && !['and', 'in', 'way'].includes(clause.words[at - 1]);
          if (closes && object && (opensInstruction(index) || wanting || (ofWhat && words[index - 1] !== 'to') || politeQuestion)) {
            for (let mark = index + 1; mark < at; mark += 1) post[mark] = true;
            // ("take the vessel stuff out of the scope and um the port calls too": "and" another phrase and "too" leaves that out as well.)
            let tail = at + 1;
            if (ofWhat) { tail += 1; while (tail < words.length && !clause.opens[tail] && tail < at + 8 && words[tail] !== 'and') tail += 1; }
            if (words[tail] === 'and') {
              let first = tail + 1;
              while (first < words.length && ['um', 'uh', 'er', 'erm', 'also'].includes(clause.words[first])) first += 1;
              const tooAt = clause.words.slice(first, Math.min(words.length, first + 6)).findIndex(word => ['too', 'aswell'].includes(word));
              const phraseWords = tooAt > 0 ? clause.words.slice(first, first + tooAt) : [];
              if (phraseWords.length && phraseWords.every(word => !CLAUSE_VERBS.has(word) && !SUBJECTS.has(word) && !INSTRUCTIONS.has(stem(word)))) {
                for (let mark = first; mark < first + tooAt; mark += 1) post[mark] = true;
              }
            }
            // ("Leave it out": a pronoun for what came before; see anaphor.)
            if (between.length === 1 && ANAPHOR_PRONOUNS.has(between[0])) {
              const referent = referentBefore(index, ['it', 'that', 'this'].includes(between[0]));
              if (referent) parsed.anaphora.push(referent);
            }
          }
          break;
        }
      }
      // A spoken checklist that marks its items "yes" and "no" in a run ("what we want is the lease contracts yes the insurance yes ... and then
      // the flight tracking no and the crew profiles no thanks"): beside a "yes", each item before a "no" is left out.
      if (!clause.question && !reportsOthers && !quotedClause) {
        const markAt = (at: number) => at > 1 && !clause.opens[at] && /^[a-z]{3,}$/.test(clause.words[at - 1] ?? '')
          && !['say', 'said', 'says', 'answer', 'answered', 'is', 'was', 'are', 'were', 'the', 'and', 'or', 'yes', 'no'].includes(clause.words[at - 1] ?? '')
          && !CLAUSE_VERBS.has(clause.words[at - 1] ?? '') && (at + 1 >= words.length || clause.opens[at + 1] || DETERMINERS.has(words[at + 1] ?? '')
            || ['and', 'then', 'thanks', 'thank', 'please', 'pls', 'that', 'so', 'um', 'uh'].includes(clause.words[at + 1] ?? ''));
        if (clause.words.some((word, at) => word === 'yes' && markAt(at))) {
          for (let at = 2; at < words.length; at += 1) {
            if (clause.words[at] !== 'no' || !markAt(at)) continue;
            let from = at - 1;
            while (from > 0 && at - from < 5 && !DETERMINERS.has(words[from]) && !CLAUSE_VERBS.has(clause.words[from]) && !SUBJECTS.has(clause.words[from])
              && !['yes', 'no', 'and', 'then'].includes(clause.words[from])) from -= 1;
            if (DETERMINERS.has(words[from] ?? '') && from < at - 1) post.fill(true, from, at);
          }
        }
      }
      // "Legal wants the cartel material left out entirely"; "the client's GC wants the crypto wallets left out": what the team or the client
      // wants left out of the work. (A dashed aside may stand before the verb: "Legal - Ingrid first, then her boss - want ...".)
      for (let index = 1; index < words.length && !reportsOthers && !clause.question; index += 1) {
        if (!['want', 'wants', 'wanted', 'need', 'needs', 'prefer', 'prefers'].includes(clause.words[index])) continue;
        let subject = index - 1;
        if (clause.opens[index] && clause.asides[index]) {
          let open = index - 1;
          while (open > 0 && open > index - 14 && !(clause.opens[open] && clause.asides[open])) open -= 1;
          if (open > 0 && clause.opens[open] && clause.asides[open]) subject = open - 1;
        }
        if (!(['we', 'i'].includes(clause.words[subject] ?? '') || isTasker(clause.words[subject] ?? '', words[subject] ?? '', clause.words[subject - 1] ?? ''))) continue;
        for (let at = index + 2; at <= Math.min(words.length - 1, index + 10) && !clause.opens[at]; at += 1) {
          const participle = ['left', 'kept', 'taken'].includes(clause.words[at]) && clause.words[at + 1] === 'out' ? 2
            : ['removed', 'excluded', 'dropped', 'omitted', 'scrapped', 'binned', 'struck'].includes(clause.words[at]) ? 1 : 0;
          if (!participle) continue;
          const end = at + participle;
          const between = clause.words.slice(index + 1, at);
          const closes = end >= words.length || clause.opens[end] || ['entirely', 'altogether', 'completely', 'please', 'pls', 'too', 'of', 'from'].includes(clause.words[end] ?? '');
          if (closes && DETERMINERS.has(words[index + 1] ?? '') && between.every(word => !CLAUSE_VERBS.has(word) && !SUBJECTS.has(word))
            && !conditionAhead(end - 1) && !relocates(end) && !qualified(index + 1, at - 1)) for (let mark = index + 1; mark < at; mark += 1) post[mark] = true;
          break;
        }
      }
      // "Give the company registry digging a miss": the object between "give" and "a miss".
      for (let index = 0; index < words.length && !reportsOthers && !clause.question; index += 1) {
        if (clause.words[index] !== 'give' || ['don', 'dont', 'never', 'not'].includes(words[index - 1] ?? '')) continue;
        for (let at = index + 2; at <= Math.min(words.length - 2, index + 9) && !clause.opens[at]; at += 1) {
          if (words[at] !== 'a' || clause.words[at + 1] !== 'miss') continue;
          const between = clause.words.slice(index + 1, at);
          const willing = clause.words[index - 1] === 'to' && ['happy', 'fine', 'ok', 'okay', 'free', 'glad', 'able', 'willing', 'feel'].includes(clause.words[index - 2] ?? '');
          // ("Give the bank a miss today, they're closed": a time limit.)
          if (conditionAhead(at + 1) || ['today', 'tonight', 'tomorrow'].includes(clause.words[at + 2] ?? '')
            || (clause.words[at + 2] === 'this' && ['week', 'weekend', 'morning', 'afternoon', 'evening'].includes(clause.words[at + 3] ?? ''))) break;
          if (between.every(word => !CLAUSE_VERBS.has(word) && !SUBJECTS.has(word)) && (opensInstruction(index) || willing || ['just', 'please', 'pls'].includes(clause.words[index - 1] ?? ''))) {
            for (let mark = index + 1; mark < at; mark += 1) post[mark] = true;
          }
          break;
        }
      }
    };
    // The words inside a longer cue, by category: "web" inside "dark web" is not a cue of its own.
    const cueClaimed = new Map<string, number>();
    // A deliverable named after "for", or after "from" where an exclusion ends there, holds what is asked for and asks for
    // nothing itself: "sweep" in "no social media for the cartel sweep" or "exclude social media from the sweep" is no request
    // for open-web collection.
    // The words of an aside that gives a reason for an exclusion (see below): neither left out nor asked for.
    const reasonAside: boolean[] = new Array(words.length).fill(false);
    // A clause that ends with an aside saying how it is handled instead is a rule of presentation, its words neither left out nor asked for
    // ("Not needed in the report: ⏎ - full shareholder tables (summarise instead) ⏎ - raw AIS screenshots (keep them on file)").
    {
      let last = words.length - 1;
      while (last > 0 && !clause.opens[last]) last -= 1;
      const tail = clause.words.slice(last).join(' ');
      if (last > 0 && clause.asides[last] && /^(?:summari[sz]e(?: it| them)?(?: instead)?|summary (?:only|instead)|(?:a )?summary is fine|instead|keep (?:it|them) on file|(?:keep )?on file|in the (?:annex|appendix)|separately|link only|link (?:it|them) instead)$/.test(tail)) {
        for (let at = 0; at < words.length; at += 1) reasonAside[at] = true;
      }
    }
    const neutral: boolean[] = words.map((_word, index) => DELIVERABLES.has(words[index])
      && words.slice(Math.max(0, index - 3), index).includes('for') && !clause.opens.slice(Math.max(0, index - 2), index + 1).some(Boolean));
    // An earlier wording that the text goes on to explain is only cited, its words mentioned ("They also clarified that 'no share price' meant no
    // intraday data"; see admissible).
    const cited: boolean[] = new Array(words.length).fill(false);
    for (let at = 2; at < words.length; at += 1) {
      if (!['meant', 'means', 'refers', 'referred'].includes(clause.words[at]) || clause.opens[at]) continue;
      if (!['no', 'only', 'just', 'not', 'nothing', 'none', 'merely', 'specifically', 'exclusively', 'simply', 'to'].includes(clause.words[at + 1] ?? '')) continue;
      let start = at - 1;
      while (start > 0 && at - start < 6 && !clause.opens[start]) start -= 1;
      const opening = clause.words.slice(start, at).findIndex((_word, offset) => phrasesAt(words, start + offset, clause).some(entry => entry.kind === 'negation'));
      if (opening < 0 || clause.words.slice(start + opening, at).some(word => ['and', 'or', 'but', 'because', 'so', 'which', 'that', 'it', 'this'].includes(word))) continue;
      for (let word = start + opening; word < at; word += 1) cited[word] = true;
    }
    // A list of "no"s after a sentence, or the words before a colon, that say what kind of entity the subject is lists what such an entity has none
    // of: findings, whose words are only mentioned (see NATURE_STATEMENT).
    // (Or after a dash in its own clause: "Our subject is a ministry - no share price, no filings". The first word of the list, or -1.)
    const natureFrom = (() => {
      const sentence = inSentence(clause.sentence);
      if (sentence.some(other => other.words.some(word => NATURE_ASKS.has(word)))) return -1;
      const starts = clause.words.map((_word, at) => at).filter(at => at === 0 || clause.opens[at]);
      const noFrom = (first: number) => starts.filter(at => at >= first).every(at => ['no', 'nothing', 'none', 'nil', 'zero'].includes(clause.words[at]));
      if (noFrom(0)) {
        const lead = sentence.slice(0, Math.max(0, sentence.indexOf(clause)));
        if (lead.length) return clause.afterColon && NATURE_STATEMENT.test(` ${lead.map(other => other.words.join(' ')).join(' ')} `) ? 0 : -1;
        return clauseIndex > 0 && all[clauseIndex - 1].sentence === clause.sentence - 1
          && NATURE_STATEMENT.test(` ${inSentence(clause.sentence - 1).map(other => other.words.join(' ')).join(' ')} `) ? 0 : -1;
      }
      const first = starts.find(at => at > 0 && clause.asides[at] && noFrom(at));
      return first !== undefined && NATURE_STATEMENT.test(` ${clause.words.slice(0, first).join(' ')} `) ? first : -1;
    })();
    const mentioned = mentionedWords(clause, words, parsed.excludedPhrases, afterExclusion).map((told, at) => told || fieldName || barLabel[at] || nameSuffix[at] || logisticsField || addressField || quotedInstruction[at] || analystSpeech(clauseIndex)
      // (A question quoted from an earlier message asks for nothing now: "> Do they want us on the smuggling/trafficking side?".)
      || (Boolean(clause.replyQuote) && clause.question) || cited[at] || questionDeclined || doubting || confirming || labelDone || Boolean(clause.cites?.[at]) || (natureFrom >= 0 && at >= natureFrom));
    const before = (index: number, count: number) => words.slice(Math.max(0, index - count), index);
    // How many words open a list item without counting toward its reach: a determiner, or the preposition the items share ("do not
    // bother with news coverage or with the competing narratives"), at most two.
    const itemLead = (from: number, separator: number) => {
      let lead = 0;
      // (And a word of extent: "and the whole mackerel economic section, GDP, inflation, all that".)
      while (lead < 2 && (DETERMINERS.has(words[from + lead] ?? '') || ['whole', 'entire', 'full', 'complete'].includes(words[from + lead] ?? '') || (ITEM_PREPOSITIONS.has(words[from + lead] ?? '')
        && words.slice(Math.max(0, separator - LOOKAROUND), separator).includes(words[from + lead])))) lead += 1;
      return lead;
    };
    // Whether a term, alias or cue starts at index ("think tank").
    const startsPhrase = (index: number) => (BY_FIRST.get(words[index]) ?? []).some(entry => entry.kind !== 'negation' && entry.kind !== 'affirmation'
      && entry.words.length > 1 && entry.words.every((word, offset) => words[index + offset] === word));
    // "For now", "for the moment": a time, not what the request is for ("skip social media for now and Telegram too").
    const forTime = (index: number) => ['now', 'today', 'tonight'].includes(words[index + 1] ?? '')
      || (words[index + 1] === 'the' && ['moment', 'time', 'being'].includes(words[index + 2] ?? '')) || (words[index + 1] === 'a' && ['while', 'bit'].includes(words[index + 2] ?? ''));
    // Where a new phrase opens: the clause's first word, a word after a comma, or a word after "and".
    const opens = (index: number) => clause.opens[index] || words[index - 1] === 'and';
    // An instruction opens there too after filler words ("..., can you watch"), and after some fillers anywhere ("... just
    // give me the coup risk").
    // Whether the verb at index follows a request passed on to a helper, as an order that opens its piece ("please tell them to drop ..."; "can you ask the
    // subcontractor in Tallinn to drop ..."), not a report ("find out whether the minister will ask them to drop the sanctions").
    const helperRequest = (at: number) => {
      if (clause.words[at - 1] !== 'to') return false;
      for (let verb = at - 2; verb >= Math.max(0, at - 9); verb -= 1) {
        if (!['tell', 'ask', 'instruct', 'get', 'remind'].includes(clause.words[verb] ?? '')) continue;
        if (!HELPER_OBJECT.test(clause.words.slice(verb + 1, at - 1).join(' '))) return false;
        let lead = verb;
        while (lead > 0 && !clause.opens[lead] && ['please', 'pls', 'kindly', 'can', 'could', 'would', 'you', 'and', 'also', 'then', 'so', 'just'].includes(clause.words[lead - 1] ?? '')) lead -= 1;
        return lead === 0 || Boolean(clause.opens[lead]);
      }
      return false;
    };
    // Whether the verb at `at`, after "to", is what someone outside the team asks of it ("The target's lawyers asked us to skip the Telegram
    // channels"; "the minister wants us to drop the sanctions"; "the vendor asked us to skip the Telegram channels"), not the client or the team.
    const thirdPartyAsks = (at: number) => {
      if (clause.words[at - 1] !== 'to') return false;
      let verb = at - 2;
      if (['us', 'me', 'you'].includes(clause.words[verb] ?? '')) verb -= 1;
      if (!['asked', 'asks', 'ask', 'wants', 'want', 'wanted', 'requested', 'requests', 'urged', 'urges', 'pressed', 'presses', 'begged', 'begs', 'expects',
        'expected', 'instructed', 'instructs'].includes(clause.words[verb] ?? '')) return false;
      let subject = verb - 1;
      while (subject > 0 && ['has', 'have', 'had', 'just', 'also', 'now', 'already', 'specifically', 'explicitly', 'formally', 'repeatedly', 'even'].includes(clause.words[subject])) subject -= 1;
      const who = clause.words[subject] ?? '';
      const before = clause.words[subject - 1] ?? '';
      if (isTasker(who, words[subject] ?? '', before) || ['our', 'my', 'client', 'clients', 'customer'].includes(before)) return false;
      // (Someone of a third party's: "the target's lawyers"; "the company's CFO".)
      const ownedByThird = subject > 0 && Boolean(clause.possessives?.[subject - 1]) && THIRD_PARTIES.has(before) && !isTasker(before, words[subject - 1] ?? '', clause.words[subject - 2] ?? '');
      return (THIRD_PARTIES.has(who) && ['the', 'a', 'an', 'their', 'its', 'his', 'her', 'that', 'this'].includes(before)) || ownedByThird;
    };
    const opensInstruction = (index: number) => {
      // A verb after the team and a modal ("we should drop the social media annex"; "we can take out the election section"), or after
      // "let's", opens a request; "we could drop ..." only muses.
      // (After a scene that names the job, with no comma: "For the Fergana textile mill job we can dispense with the political risk outlook".)
      const sceneBefore = (at: number) => {
        const lead = clause.words.slice(pieceStarts[at] ?? 0, at);
        return lead.length >= 2 && lead.length <= 9 && ['for', 'on', 'in', 'with', 'regarding', 're'].includes(lead[0] ?? '') && lead.some(word => TASK_NOUNS.has(word))
          && !lead.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word));
      };
      const teamModal = (at: number) => at > 1 && ['should', 'can', 'must', 'll', 'will', 'shall'].includes(clause.words[at - 1] ?? '')
        && ['we', 'you', 'i'].includes(clause.words[at - 2] ?? '') && (opens(at - 2) || opens(at - 3) || sceneBefore(at - 2) || FILLERS.has(words[at - 3] ?? '') || ['honestly', 'frankly', 'maybe',
          'perhaps', 'probably', 'think', 'out', 'like', 'seems', 'actually', 'guess', 'ok', 'okay', 'well', 'anyway', 'yes', 'yeah', 'sure', 'fine'].includes(clause.words[at - 3] ?? ''));
      if (teamModal(index) || (clause.words[index - 1] === 'just' && teamModal(index - 1))) return true;
      let at = index;
      while (at > 0 && !opens(at) && FILLERS.has(words[at - 1])) at -= 1;
      // ("i.e. drop the financial statements and the bank checks": "i.e." or "e.g." only restates.)
      if (at >= 2 && !opens(at) && ((clause.words[at - 2] === 'i' && clause.words[at - 1] === 'e') || (clause.words[at - 2] === 'e' && clause.words[at - 1] === 'g'))
        && opens(at - 2)) return true;
      // A verb after a speaker whose words are requests ("PI says drop the staff profiles") opens a request too, and so does one after
      // a polite "if" ("grateful if you could leave the crypto analysis out").
      if (at > 0 && ['says', 'said', 'say', 'insists', 'insisted'].includes(clause.words[at - 1] ?? '') && taskerReports(clause.words, words, at - 1, clause.opens)) return true;
      if (at > 1 && clause.words[at - 1] === 'if' && POLITE.has(clause.words[at - 2] ?? '')) return true;
      // ("I said keep the police and criminal records, I meant skip them": a request corrected.)
      if (clause.words[at - 1] === 'meant' && ['i', 'we'].includes(clause.words[at - 2] ?? '')) return true;
      // ("Please tell your team to leave the vessel and port-call data out": a request passed on to the team.)
      // (Or to a helper who works for the requester: "please tell them to drop the regional stability write-up"; "ask the vendor to drop the forums";
      // "ask Priya's translators to leave out the forums".)
      if (/(?:^| )(?:tell|ask|instruct|get|have|remind) (?:your|the|our) (?:team|analysts|people|researchers|investigators|desk|staff) to$/.test(clause.words.slice(Math.max(0, at - 5), at).join(' '))
        || helperRequest(at)) return true;
      // ("would you mind leaving out the law angle?"; "would you be able to remove the section on the elections?": a polite question asks.)
      if (/(?:^| )(?:would|do) you mind$|(?:^| )(?:would|will|could) you be able to$|(?:^| )(?:would|is) it (?:be )?possible to$/.test(clause.words.slice(Math.max(0, at - 5), at).join(' '))) return true;
      if (at > 0 && clause.words[at - 1] === 'let' && (opens(at - 1) || FILLERS.has(words[at - 2] ?? ''))) return true;
      // ("Why don't we skip the forums?": a suggestion; "Can we drop the media monitoring on the Kenya file?": a polite request, as "can we skip" is.)
      if (clause.words[at - 1] === 'we' && ((['don', 'dont'].includes(clause.words[at - 3] ?? '') && clause.words[at - 4] === 'why') || (clause.words[at - 2] === 'dont' && clause.words[at - 3] === 'why'))) return true;
      if (clause.question && clause.words[at - 1] === 'we' && ['can', 'could', 'shall'].includes(clause.words[at - 2] ?? '') && (opens(at - 2) || FILLERS.has(words[at - 3] ?? ''))) return true;
      // So does a verb after what the team or the client decided or asked for ("the team agreed to drop the news alerts"; "the client asked
      // us to remove the section on the troop movements"), not what someone else did ("the minister decided to drop the charges").
      if (clause.words[index - 1] === 'to') {
        let verb = index - 2;
        if (['us', 'me', 'you'].includes(clause.words[verb] ?? '')) verb -= 1;
        if (DECIDING.has(clause.words[verb] ?? '') || (clause.words[verb] === 'like' && ['would', 'd'].includes(clause.words[verb - 1] ?? ''))) {
          let subject = clause.words[verb] === 'like' ? verb - 2 : verb - 1;
          while (subject > 0 && ['has', 'have', 'had', 'just', 'also', 'now', 'already', 've', 's', 'd', 'specifically', 'explicitly', 'kindly', 'all', 'finally', 'since'].includes(clause.words[subject])) subject -= 1;
          if (['we', 'i'].includes(clause.words[subject] ?? '') || isTasker(clause.words[subject] ?? '', words[subject] ?? '', clause.words[subject - 1] ?? '')) return true;
        }
      }
      return opens(at) || RUN_ON_FILLERS.has(words[index - 1]);
    };
    // (Not one before "of", which names a piece of work: "Out of scope: review of mining law"; "analysis of the filings".)
    // (A British spelling is the same verb, though its token is the American one: "summarise", "analyse", "prioritise".)
    const asWritten = (index: number) => clause.words[index] === words[index] || INSTRUCTIONS.has(clause.words[index] ?? '');
    const instruction = (index: number) => INSTRUCTIONS.has(words[index]) && asWritten(index) && clause.words[index + 1] !== 'of';
    // A word of a verb's shape before an object, which may open a request of its own though GRIDLOCK does not know the verb ("..., and reconstruct the
    // shareholder chain"): lower-case, not a gerund, a past tense or an adverb, no word GRIDLOCK reads as material, and no word that may stand between
    // the items of a list ("and especially the forums"; "and maybe the blogs"; "and anything the client sends").
    const focusParticiple = (index: number) => {
      const word = clause.words[index] ?? '';
      if (!/^[a-z]{2,}ing$/.test(word) || startsPhrase(index) || clause.opens[index + 1]) return false;
      const base = word.slice(0, -3);
      const known = FOCUS_PARTICIPLES.has(word) || [base, `${base}e`, base.replace(/(.)\1$/, '$1')].some(stemmed => INSTRUCTIONS.has(stemmed) || MORE_INSTRUCTIONS.has(stemmed));
      // (Before its object, a preposition or a phrase GRIDLOCK reads: "keeping social media".)
      return known && (VERB_OBJECTS.has(words[index + 1] ?? '') || ['on', 'to', 'from', 'with', 'at', 'in', 'only', 'just', 'mainly', 'mostly', 'instead'].includes(clause.words[index + 1] ?? '')
        || (BY_FIRST.get(words[index + 1] ?? '') ?? []).some(entry => entry.kind === 'cue' && entry.words.every((part, offset) => words[index + 1 + offset] === part)));
    };
    const verbShaped = (index: number) => {
      const word = clause.words[index] ?? '';
      return /^[a-z]{3,}$/.test(word) && !clause.capitals[index] && !/(?:ing|ed|ly|[^s]s)$/.test(word) && !LIST_LINKS.has(word) && !DETERMINERS.has(word) && !QUANTIFIERS.has(word)
        && VERB_LIST_OBJECTS.has(words[index + 1] ?? '')
        // (A verb of contact is a verb though GRIDLOCK reads it as a cue too: "..., and alert the key leaders".)
        && (CONDUCT.has(word) || !(BY_FIRST.get(words[index]) ?? []).some(entry => entry.kind === 'cue' || entry.kind === 'term' || entry.kind === 'alias'))
        // (A negation or an affirmation is read as one: "forget the news monitoring and nix the police stats".)
        && !(BY_FIRST.get(words[index]) ?? []).some(entry => entry.kind === 'negation' || entry.kind === 'affirmation');
    };
    // A new instruction ends a span unless it is a noun in a list ("watch lists") or one more verb of a list of verbs.
    const newInstruction = (index: number) => {
      // (A verb of the work outside INSTRUCTIONS opens one too, before its object, and so does any word of a verb's shape: "skip the news and
      // reconstruct the shareholder chain"; "avoid the forums and cite the court filings".)
      if (((MORE_INSTRUCTIONS.has(clause.words[index] ?? '') && VERB_OBJECTS.has(words[index + 1] ?? '')) || verbShaped(index)) && opensInstruction(index)) {
        return !(lastItem === 1 && verbs && COLLECTION_VERBS.has(lastWord));
      }
      // (So does a participle after a comma that says what the work turns to: "leave out social media, focusing on the payment flows"; "drop the
      // forums, relying on the court records"; "skip the regulation, keeping the breaking news".)
      if (clause.opens[index] && focusParticiple(index)) return true;
      if (!opensInstruction(index) || !instruction(index)) return false;
      if (AMBIGUOUS_INSTRUCTIONS.has(words[index])) {
        const next = words[index + 1] ?? '';
        const partners = NOUN_PARTNERS[words[index]];
        if (partners ? !next || partners.has(next) : !OBJECT_MARKERS.has(next)) return false;
      }
      return !(lastItem === 1 && verbs && COLLECTION_VERBS.has(lastWord));
    };
    // In a run-on without commas, a verb of the work right after the noun that ends the object, before an object of its own, opens a new
    // request ("skip the forums check the filings instead"; "drop the blogs track the vessels"; "skip blogs map the directors"), unlike a verb in
    // a noun ("the vessel watch list") or one that a causative frame holds ("have the team review the filings").
    const runOnInstruction = (index: number) => INSTRUCTIONS.has(words[index]) && asWritten(index) && index >= 2
      && /^[a-z]{3,}$/.test(clause.words[index - 1] ?? '') && !DETERMINERS.has(words[index - 1] ?? '') && !QUANTIFIERS.has(words[index - 1] ?? '')
      && !INSTRUCTIONS.has(words[index - 1] ?? '')
      && !FILLERS.has(words[index - 1] ?? '') && !SUBJECTS.has(words[index - 1] ?? '') && !MODALS.has(clause.words[index - 1] ?? '') && !/(?:ly|ing)$/.test(clause.words[index - 1] ?? '')
      && !['to', 'and', 'or', 'nor', 'not', 'never', 'of', 'in', 'on', 'for', 'from', 'with', 'by', 'at', 'about', 'into', 'as', 'than', 'let', 'help', 'make', 'have', 'has',
        'had', 'get', 'see', 'watch', 'team', 'analysts', 'analyst', 'staff', 'desk', 'people', 'you', 'we', 'need', 'needs', 'want', 'wants', 'please', 'pls', 'kindly',
        'dont', 'don'].includes(clause.words[index - 1] ?? '')
      && !clause.words.slice(Math.max(0, index - 4), index).some(word => ['have', 'has', 'had', 'let', 'lets', 'make', 'get', 'help'].includes(word))
      && ['the', 'a', 'an', 'their', 'its', 'his', 'her', 'our', 'any', 'all', 'every', 'each', 'them', 'him', 'it', 'those', 'these'].includes(clause.words[index + 1] ?? '')
      // (Its object in its own piece: "(2) no ongoing media watch, it's a one-off report" ends the item at the comma.)
      && !clause.opens[index + 1]
      && !(AMBIGUOUS_INSTRUCTIONS.has(words[index]) && !/s$/.test(clause.words[index - 1] ?? '') && phrasesAt(words, index - 1, clause).some(entry => entry.kind === 'cue'));
    // A spoken list marker opens the next point of a run-on ("first thing leave out the um the political risk piece we don't need it second the officers
    // yes full profiles"), not an ordinal after a determiner or a number ("the second report"), nor one before a noun it counts ("second quarter").
    const spokenMark = (index: number) => SPOKEN_MARKS.has(clause.words[index] ?? '') && index > 0 && !DETERMINERS.has(words[index - 1] ?? '')
      && !QUANTIFIERS.has(words[index - 1] ?? '') && !/^\d/.test(words[index - 1] ?? '') && !['every', 'each', 'and', 'or', 'nor', 'in', 'at', 'on', 'the'].includes(clause.words[index - 1] ?? '')
      && (DETERMINERS.has(words[index + 1] ?? '') || ['thing', 'point', 'item', 'up', 'off', 'please', 'pls', 'um', 'uh', 'er', 'erm', 'we', 'i', 'you', 'on', 'for', 'can', 'could'].includes(clause.words[index + 1] ?? ''));
    // A subject and a verb of its own, with no comma before them, start a clause after a word that no relative clause follows (a time, a filler, a
    // particle: "skip the forums for now we need the court filings"; "drop the blogs too we don't need them"), and a team that needs something starts one
    // after any word ("drop the news angle we need the shareholder register"); "skip anything we already have" is a relative clause on its object.
    const runOnSubject = (index: number) => {
      if (clause.opens[index] || !['we', 'i', 'they', 'he', 'she', 'you'].includes(clause.words[index] ?? '')) return false;
      let verb = index + 1;
      while (verb < index + 3 && ['really', 'just', 'only', 'still', 'also', 'definitely', 'do', 'actually', 'absolutely', 'certainly', 'mainly', 'mostly'].includes(clause.words[verb] ?? '')) verb += 1;
      if (['need', 'needs', 'want', 'wants', 'require', 'requires'].includes(clause.words[verb] ?? '') && (DETERMINERS.has(words[verb + 1] ?? '') || QUANTIFIERS.has(words[verb + 1] ?? ''))) return true;
      return RUN_ON_HOSTLESS.has(clause.words[index - 1] ?? '') && RUN_ON_VERBS.has(clause.words[index + 1] ?? '');
    };
    // So does someone who asks with a verb of saying or having, after such a word ("skip the share price chatter pls client says it's all bots anyway").
    const runOnTasker = (index: number) => !clause.opens[index] && RUN_ON_HOSTLESS.has(clause.words[index - 1] ?? '') && ['says', 'said', 'thinks', 'reckons', 'believes',
      'feels', 'has', 'have', 'gets', 'already', 'knows', 'wants', 'needs'].includes(clause.words[index + 1] ?? '') && isTasker(clause.words[index] ?? '', words[index] ?? '', 'the');
    // A speaker's correction ("sorry", "wait", "hang on", "I mean", "actually no", "scratch that", "or rather") ends what came before it when a request of its
    // own follows ("drop the director profiles actually no hang on I mean keep the director profiles"), not when only the object is put right ("leave out
    // the stock prices sorry I mean the exchange rate exposure stuff").
    const correction = (index: number) => {
      const word = clause.words[index] ?? '', next = clause.words[index + 1] ?? '', prior = clause.words[index - 1] ?? '';
      const marked = (word === 'sorry' && !DETERMINERS.has(words[index - 1] ?? '') && !['whole', 'such', 'very', 'rather', 'pretty', 'this', 'that'].includes(prior)) || (word === 'hang' && next === 'on') || (word === 'i' && next === 'mean') || (word === 'or' && next === 'rather')
        || (word === 'scratch' && ['that', 'this'].includes(next))
        || (word === 'wait' && !DETERMINERS.has(words[index - 1] ?? '') && !['to', 'long', 'short', 'can', 'will', 'should', 'must', 'don', 'not', 'll'].includes(prior)
          && !['times', 'time', 'list', 'lists', 'for', 'until', 'till', 'on', 'and', 'or'].includes(next))
        || (word === 'actually' && ['no', 'wait', 'scratch', 'forget', 'sorry', 'hang', 'i', 'we', 'let', 'leave', 'keep', 'include', 'make'].includes(next));
      if (!marked) return false;
      let after = index;
      while (after < words.length && ['sorry', 'wait', 'hang', 'on', 'i', 'mean', 'or', 'rather', 'scratch', 'that', 'this', 'actually', 'no', 'oh', 'um', 'uh', 'er', 'erm', 'ok', 'okay'].includes(clause.words[after] ?? '')) after += 1;
      return !(DETERMINERS.has(words[after] ?? '') || QUANTIFIERS.has(words[after] ?? '') || ['their', 'its', 'our', 'your', 'my', 'his', 'her'].includes(clause.words[after] ?? ''));
    };
    // A known verb of the work with its particle and an object after it opens a request of its own after "and" ("and comb through the opposition's
    // Telegram channels"; "and zero in on who financed the port"), unlike a noun ("and reports on the trial").
    const particleVerb = (at: number) => {
      const verb = clause.words[at] ?? '';
      if (!(instruction(at) || MORE_INSTRUCTIONS.has(verb) || WORK_PARTICLE_VERBS.has(verb)) || clause.opens[at + 1] || !VERB_PARTICLES.has(clause.words[at + 1] ?? '')) return false;
      const object = VERB_PARTICLES.has(clause.words[at + 2] ?? '') && !clause.opens[at + 2] ? at + 3 : at + 2;
      if (clause.opens[object]) return false;
      return DETERMINERS.has(words[object] ?? '') || QUANTIFIERS.has(words[object] ?? '') || WH.has(words[object] ?? '') || Boolean(clause.capitals[object])
        || Boolean(clause.possessives?.[object]) || phrasesAt(words, object, clause).some(entry => entry.kind === 'cue');
    };
    // A question after a comma: its auxiliary before its subject ("Minus politics, what do we know about the port?"), "which of" in a question ("Forget the
    // shipping angle, which of the directors sit on the audit committee?"), or who did it, with a question mark ("Minus the election angle, who owns the
    // port operator?"); unlike a relative clause ("the stock prices, which are noisy, and the forums").
    const whQuestion = (index: number) => {
      if (!WH.has(words[index] ?? '')) return false;
      const aux = ['much', 'many', 'long', 'far', 'often'].includes(clause.words[index + 1] ?? '') ? index + 2 : index + 1;
      if (QUESTION_AUXILIARIES.has(clause.words[aux] ?? '') && !clause.opens[aux] && (SUBJECTS.has(words[aux + 1] ?? '') || DETERMINERS.has(words[aux + 1] ?? ''))) return true;
      const verb = clause.words[index + 1] ?? '';
      return clause.question && !clause.opens[index + 1] && ((['which', 'who', 'what', 'how'].includes(words[index] ?? '') && verb === 'of')
        || (['who', 'what'].includes(words[index] ?? '') && (/^[a-z]+[^s]s$|^[a-z]{2,}ed$/.test(verb) || IRREGULAR_PAST.has(verb))));
    };
    // Whether the words from index start a clause with a subject or a verb of its own ("the client wants ...", "we need ...").
    // A subject pronoun after a noun starts a relative clause instead ("the bank stuff we already have"), and a verb that starts
    // a phrase GRIDLOCK reads is part of a noun ("think tank literature").
    // Whether a reason opens at index without "because" or "since": "as" with a subject and a verb of its own ("skip the sanctions screening as the bank
    // runs its own"), not a role or a likeness ("as evidence"; "as a source"; "as well as"; "such as"); and "given", "seeing", "considering" or a
    // spoken "cos" ("drop the Telegram channels given that the bank monitors the arrest records").
    const reasonOpens = (index: number) => {
      const word = clause.words[index] ?? '';
      if (['cos', 'cause', 'cuz', 'coz', 'whereas'].includes(word)) return index > 0;
      // ("drop the election forecasting, now that the senate has passed the budget bill"; "skip the forums, too unreliable to cite".)
      if (word === 'now' && clause.words[index + 1] === 'that') return index > 0;
      if ((word === 'too' || (['way', 'far', 'much'].includes(word) && clause.words[index + 1] === 'too')) && index > 0 && clause.opens[index]) {
        const next = clause.words[index + (word === 'too' ? 1 : 2)] ?? '';
        return /^[a-z]{3,}$/.test(next) && !clause.opens[index + (word === 'too' ? 1 : 2)] && !DETERMINERS.has(next) && !QUANTIFIERS.has(next);
      }
      if (['given', 'seeing', 'considering'].includes(word)) return index > 0 && ['that', 'as', 'the', 'their', 'our', 'its', 'his', 'her', 'how', 'what', 'we', 'they'].includes(clause.words[index + 1] ?? '');
      if (word !== 'as' || index === 0 || ['such', 'well', 'just', 'so', 'same'].includes(clause.words[index - 1] ?? '') || ['well', 'to', 'of', 'per', 'for', 'if'].includes(clause.words[index + 1] ?? '')
        // (Nor a phrase GRIDLOCK reads: "as-it-happens alerts".)
        || startsPhrase(index)) return false;
      if (['we', 'they', 'he', 'she', 'i', 'you', 'it', 'there'].includes(clause.words[index + 1] ?? '')) return true;
      for (let probe = index + 2; probe < Math.min(words.length, index + 7); probe += 1) {
        if (clause.opens[probe]) return false;
        const verb = clause.words[probe];
        if (DETERMINERS.has(words[probe - 1] ?? '') || ['of', 'and', 'or'].includes(clause.words[probe - 1] ?? '')) continue;
        // (A verb in "-s" only when GRIDLOCK knows the verb: "as the bank runs its own"; "as our partner monitors social media"; not "as a source for this".)
        const base = verb.endsWith('ies') ? `${verb.slice(0, -3)}y` : verb.endsWith('es') && REASON_VERBS.has(verb.slice(0, -2)) ? verb.slice(0, -2) : verb.endsWith('s') ? verb.slice(0, -1) : '';
        if (CLAUSE_VERBS.has(verb) || PRESENT_VERBS.has(verb) || IRREGULAR_PAST.has(verb) || /^[a-z]{3,}ed$/.test(verb)
          || (base && (REASON_VERBS.has(base) || INSTRUCTIONS.has(base) || MORE_INSTRUCTIONS.has(base) || CONDUCT.has(base)))) return true;
      }
      return false;
    };
    // Whether a subject and its verb stand between from and to, in a run-on with no comma: a clause of its own ("... them knowing we're looking ok").
    const runOnClause = (from: number, to: number) => {
      for (let at = Math.max(0, from); at < to - 1; at += 1) {
        if (clause.opens[at + 1]) continue;
        if (['we', 'i', 'they', 'he', 'she'].includes(clause.words[at]) && ['re', 'are', 'm', 'am', 've', 'have', 'll', 'will', 'd', 'would', 'was', 'were', 'had', 'can', 'could',
          'should', 'need', 'want', 'don', 'didn', 'do', 'did', 'just', 'already', 'really', 'got', 'think', 'know', 'see', 'look', 'looking'].includes(clause.words[at + 1] ?? '')) return true;
      }
      return false;
    };
    const newClause = (index: number) => {
      let at = index;
      while (FILLERS.has(words[at]) && at < words.length - 1) at += 1;
      if (SUBJECTS.has(words[at])) return true;
      for (let next = at; next < Math.min(words.length, at + 8); next += 1) {
        if (next > at && (clause.opens[next] || words[next - 1] === 'etc')) break;
        if (RELATIVES.has(words[next]) || (next > at && SUBJECTS.has(words[next]))) return false;
        if (next < at + 5 && CLAUSE_VERBS.has(clause.words[next]) && !startsPhrase(next)) return true;
        // A verb in the past tense or a present one, or a negated auxiliary, after a subject of its own ("the military seized the
        // airport"; "the ship now docks Thursday"; "the coup isn't over"), not a participle after a determiner ("the leaked memos").
        const word = clause.words[next];
        // (A regular past tense is a verb after an adverb or before what it acts on or a time: "troops just crossed the border"; "the
        // port authority revised the tonnage"; not "the travel agencies involved".)
        const following = clause.words[next + 1] ?? '';
        const regularPast = /^[a-z]{3,}(?:[^e]ed|ied)$/.test(word) && !REQUESTED.has(word) && !NOT_PARTICIPLES.has(word)
          && (PAST_ADVERBS.has(clause.words[next - 1]) || DETERMINERS.has(following) || QUANTIFIERS.has(following) || /^\d/.test(following) || TIME_WORDS.has(following)
            || ['into', 'across', 'through', 'over', 'up', 'down', 'out', 'off', 'back', 'away', 'him', 'her', 'them', 'it', 'us'].includes(following));
        // (A past tense that is also a noun, before another noun, names a thing: "the Bishoftu rose exporter"; "the left wing".)
        const nounPast = ['rose', 'left', 'saw'].includes(word) && /^[a-z]{3,}$/.test(following) && !following.endsWith('ly') && !DETERMINERS.has(following) && !QUANTIFIERS.has(following)
          && !TIME_WORDS.has(following) && !['to', 'by', 'from', 'in', 'on', 'at', 'for', 'after', 'before', 'with', 'into', 'over', 'up', 'down', 'out', 'off', 'back', 'away', 'and', 'or',
            'but', 'him', 'her', 'them', 'it', 'us', 'office', 'power', 'town', 'home', 'school', 'work'].includes(following);
        if (next > at && !DETERMINERS.has(words[next - 1]) && !['of', 'and', 'or', 'so', 'called'].includes(clause.words[next - 1]) && !startsPhrase(next)
          && ((IRREGULAR_PAST.has(word) && !nounPast) || PRESENT_VERBS.has(word) || regularPast || (NEGATED_AUXILIARIES.has(word) && following === 't')
            // (A present tense in "-s" of a verb GRIDLOCK knows, right after its subject and before its object: "skip the employees, the bank monitors
            // them".)
            || (next <= at + 3 && /^[a-z]{3,}[^s]s$/.test(word) && ['them', 'it', 'him', 'us', 'me'].includes(following) && !clause.opens[next + 1] && !clause.asides[next]
              && [REASON_VERBS, INSTRUCTIONS, MORE_INSTRUCTIONS, CONDUCT].some(verbs => verbs.has(word.slice(0, -1))))
            // ("the cartel shut down its channels"; "the junta set new elections".)
            || (AMBIGUOUS_PAST.has(word) && pastVerb(clause.words, next))
            || (PARTICLE_VERBS.has(word) && (['up', 'down', 'off', 'out', 'at', 'on'].includes(following) || TIME_WORDS.has(following))))) return true;
      }
      return false;
    };
    // Whether the words from index are one more item before a predicate the list shares ("no blogs or forums are to be cited"; "no
    // social media or Telegram material should be used"): a noun phrase, then "is", "are" or a modal.
    // (Not one that welcomes what it names, after a determiner: "skip the Telegram channels and the forums are fine".)
    const sharedPredicate = (index: number) => {
      for (let at = index; at < Math.min(words.length, index + 4); at += 1) {
        if (at > index && clause.opens[at]) return false;
        if (SUBJECTS.has(words[at])) return false;
        if (PREDICATES.has(clause.words[at])) return at > index && !(DETERMINERS.has(words[index] ?? '') && WELCOME.has(clause.words[at + 1] ?? '') && !['allowed', 'permitted'].includes(clause.words[at + 1] ?? ''));
        if (CLAUSE_VERBS.has(clause.words[at])) return false;
      }
      return false;
    };
    // Whether the words of the piece from index name this task as the time a wish holds ("... this time"; "... this round"), which makes
    // a wish reported with "they", "he" or "she" the client's ("they explicitly said no political risk stuff this time").
    const thisTask = (index: number) => {
      const piece = words.slice(index, Math.min(pieceEnds[index] ?? words.length, index + 14));
      return piece.some((word, offset) => word === 'this' && ['time', 'round', 'one', 'pass', 'go', 'iteration', 'cycle', 'mission', 'job', 'task', 'tasking'].includes(piece[offset + 1] ?? ''));
    };
    // Whether a negation is part of what someone else said: a reporting verb in the 8 words before it, not said by the person
    // asking ("as I said", "the client said") and not addressed to the team ("insists we avoid").
    const reported = (index: number, nouns = true) => {
      // Words that name this task make the report a relayed instruction ("the partner says no social media for this one"), not a
      // deliverable of the speaker's ("the junta says no elections under this plan").
      if (words.slice(index, Math.min(pieceEnds[index] ?? index, index + 12)).some((word, offset, list) => word === 'this' && list[offset - 1] === 'for'
        && (list[offset + 1] === 'one' || DELIVERABLES.has(list[offset + 1] ?? '')))) return false;
      for (let at = index - 1; at >= Math.max(0, index - LOOKAROUND); at -= 1) {
        // A negation that opens a piece, or a verb negation after "and", starts words of its own ("collect what the spokesman
        // said yesterday, no social media"; "track what the junta says and skip the news coverage").
        if (clause.opens[at + 1] || (words[at] === 'and' && at === index - 1 && LEADS.has(words[index]))) return false;
        // ("Just say no to social media" asks.)
        if (clause.words[at] === 'say' && at === index - 1 && words[index] === 'no' && words[index + 1] === 'to') return false;
        const reporting = REPORTING.has(clause.words[at]) || (nouns && REPORTING_NOUNS.has(clause.words[at]) && !clause.opens[index]
          && (at === index - 1 || (at === index - 2 && words[index - 1] === 'that' && !clause.opens[index - 1])));
        if (!reporting) continue;
        if (taskerReports(clause.words, words, at, clause.opens) || words.slice(at + 1, index).some(word => ADDRESSEES.has(word) || FRAMES.has(word))) return false;
        // "They said no ... this time": the client's wish about this task (see thisTask).
        let subject = at - 1;
        while (subject > 0 && REPORT_GAPS.has(clause.words[subject])) subject -= 1;
        if (['they', 'he', 'she'].includes(clause.words[subject] ?? '') && thisTask(index)) return false;
        return true;
      }
      return false;
    };
    // A check for absence, a question about it or a condition on it: "confirm no ...", "verify that there were no ...", "check
    // whether it's true there was no ...", "why is there no ...", "how come there's no ...", "if no news site has it ...". A comma
    // ends the check.
    const checked = (index: number) => {
      if (CHECKS.has(words[index - 1] ?? '') || words[index - 1] === 'why' || words[index - 1] === 'whether' || words[index - 1] === 'if'
        || (words[index - 1] === 'come' && words[index - 2] === 'how')) return true;
      if (clause.opens[index]) return false;
      for (let at = index - 2; at >= Math.max(0, index - 6); at -= 1) {
        if (clause.opens[at + 1]) return false;
        if (CHECKS.has(words[at]) && CHECK_JOINS.has(words[at + 1])) return true;
      }
      return false;
    };
    // Whether the words from at make a rule of conduct: a verb of contacting, publishing, commenting, speculating or naming, or a
    // noun of such a rule ("contact him"; "posting online"; "speculating about police involvement"; "assumptions about the
    // bank"), not a noun that names something collected ("contact details"). After "no" only the nouns count, and "no contact
    // with".
    // A wish about how the team handles people or what it finds, after a verb of wanting and its object, is a rule of conduct too ("we don't
    // want our forum sources named anywhere in your annex"; "we don't want any of our staff contacted"), unlike one about what is
    // collected ("the client doesn't want the directors profiled").
    const wantedHandled = (phraseEnd: number, phrase: string) => {
      let verb = phraseEnd;
      if (!/want$/.test(phrase)) {
        verb = phraseEnd + 1;
        if (!['want', 'wants', 'wanted'].includes(clause.words[verb] ?? '')) return false;
      }
      for (let next = verb + 2; next < Math.min(pieceEnds[verb + 1] ?? words.length, verb + 10); next += 1) {
        if (!HANDLED.has(clause.words[next] ?? '')) continue;
        return clause.words.slice(verb + 1, next).every(word => !CLAUSE_VERBS.has(word) && !SUBJECTS.has(word) && !RELATIVES.has(word) && !['and', 'or'].includes(word));
      }
      return false;
    };
    // A list item that is a rule of conduct of its own, a verb of contact in "-ing" with someone after it ("please no consultants on site or calling
    // our staff without warning").
    const conductItem = (at: number) => CONDUCT.has(clause.words[at] ?? '') && /ing$/.test(clause.words[at] ?? '')
      && (DETERMINERS.has(words[at + 1] ?? '') || PEOPLE_HEADS.has(clause.words[at + 1] ?? '') || Boolean(clause.capitals[at + 1]));
    const conductAt = (at: number, afterNo = false, avoiding = false, places = true) => {
      // ("Refrain from any public comment"; "steer clear of the main road near the military checkpoint"; "stop following up with the
      // port authority"; "stop using acronyms in the vessel reports"; "steer clear of the company's lawyers"; "avoid government buildings".)
      let head = at;
      while (head < at + 4 && (DETERMINERS.has(words[head] ?? '') || QUANTIFIERS.has(words[head] ?? '') || CONDUCT_ADJECTIVES.has(clause.words[head] ?? '')
        || (clause.words[head] === 'of' && head > at && QUANTIFIERS.has(words[head - 1] ?? '')))) head += 1;
      if (head > at && !startsPhrase(head) && (CONDUCT.has(clause.words[head] ?? '') || NO_CONDUCT.has(clause.words[head] ?? '')) && !COMPOUND_PARTNERS.has(clause.words[head + 1] ?? '')) return true;
      if (['following', 'follow', 'followed'].includes(clause.words[at] ?? '') && clause.words[at + 1] === 'up') return true;
      const object = clause.words.slice(head, Math.min(pieceEnds[at] ?? words.length, head + 4));
      const objectEnd = object.findIndex(word => ['of', 'in', 'on', 'near', 'around', 'at', 'by', 'after', 'before', 'during', 'for', 'to', 'from', 'with', 'and', 'or',
        'about'].includes(word));
      const placeHead = object.slice(0, objectEnd < 0 ? object.length : objectEnd).pop() ?? '';
      // (People only after "avoid", "steer clear of" or "stay away from": "no need for his family" leaves the family out.)
      if (((PLACE_NOUNS.has(placeHead) && places) || (avoiding && PEOPLE_HEADS.has(placeHead))) && !startsPhrase(head)) return true;
      // Messages, calls or approaches to someone are contacting them ("Steer clear of LinkedIn messages to the staff"; "no cold emails to the
      // directors"), and so are connection or friend requests ("no connection requests").
      if (!startsPhrase(head) && object.some((word, offset) => (CONTACT_NOUNS.has(word) && ['to', 'with'].includes(object[offset + 1] ?? ''))
        || (['request', 'requests'].includes(word) && ['connection', 'friend', 'follow'].includes(object[offset - 1] ?? '')))) return true;
      if (['using', 'use'].includes(clause.words[at] ?? '') && clause.words.slice(at + 1, at + 4).some(word => STYLE_WORDS.has(word))) return true;
      // Using one's own identity, account or device ("Do not:" over "- Use your real name on forums"; "don't use your personal email for the
      // registry requests").
      // (One's own account: "don't use your own LinkedIn".)
      if (['using', 'use'].includes(clause.words[at] ?? '') && ['your', 'our', 'my'].includes(clause.words[at + 1] ?? '') && clause.words[at + 2] === 'own') return true;
      if (['using', 'use'].includes(clause.words[at] ?? '') && (['your', 'our', 'my', 'their', 'real', 'own', 'personal', 'work'].includes(clause.words[at + 1] ?? '')
        || (DETERMINERS.has(clause.words[at + 1] ?? '') && clause.possessives?.[at + 2]))
        && clause.words.slice(at + 1, at + 5).some(word => NAME_WORDS.has(word) || PERSONAL_DETAILS.has(word) || ['account', 'accounts', 'device', 'devices', 'laptop', 'laptops',
          'credentials', 'login', 'logins', 'profile', 'profiles', 'card', 'cards', 'vpn', 'ip'].includes(word))) return true;
      const word = clause.words[at] ?? '';
      // Following or befriending people online ("don't follow or friend any of the company's staff on social media"; "do not follow
      // employees on social media"), unlike following a channel ("stop following the cartel's Telegram channels"); logging in somewhere
      // ("don't log in to the company portal with your own credentials").
      const rest = clause.words.slice(at + 1, Math.min(pieceEnds[at] ?? words.length, at + 10));
      const befriending = ['friend', 'friending', 'befriend', 'befriending'].includes(word)
        || (['or', 'and'].includes(rest[0] ?? '') && ['friend', 'befriend', 'friending', 'befriending'].includes(rest[1] ?? ''));
      if (FOLLOW_VERBS.has(word) && (befriending || rest.some(next => PEOPLE_HEADS.has(next)) || (!['follow', 'following'].includes(word) && rest.some(next => FOLLOWED.has(next))))) return true;
      if (['log', 'logging', 'sign', 'signing'].includes(word) && ['in', 'into', 'on', 'onto', 'up'].includes(rest[0] ?? '')) return true;
      // Downloading, saving, printing, forwarding or running files is how the team handles them, not what it collects ("Don't download the
      // attachments on their investor portal, view them in the browser only"; "Don't download any attachments from the forum posts").
      if (FILE_VERBS.has(word)) {
        let object = at + 1;
        // (After whose files they are: "Don't save the bank's PDFs locally".)
        while (object < at + 5 && (DETERMINERS.has(words[object] ?? '') || QUANTIFIERS.has(words[object] ?? '') || Boolean(clause.possessives?.[object]))) object += 1;
        if (FILE_NOUNS.has(words[object] ?? '')) return true;
      }
      // Copying, passing on or keeping what is collected is how the team handles it, and so is downloading or saving it beside such a verb ("please
      // don't copy, forward or print the shareholder registry extracts outside the deal team"; "Do not download, store or redistribute the paywalled
      // news archive"), but not copying someone in ("don't copy in Bill").
      {
        let next = at;
        while (next < Math.min(clause.words.length, at + 6) && (FILE_VERBS.has(clause.words[next] ?? '') || DISTRIBUTING.has(clause.words[next] ?? '')
          || (next > at && ['and', 'or'].includes(clause.words[next] ?? '')))) next += 1;
        // (After "no" a bare verb is a noun or a modifier, "no print media", "no forward guidance", which NO_CONDUCT's gerunds and nouns leave aside.)
        if (!afterNo && clause.words.slice(at, next).some(verb => DISTRIBUTING.has(verb)) && !(['copy', 'copying'].includes(word) && rest.slice(0, 4).includes('in'))) return true;
      }
      // Running or using a tool is a rule of method ("don't run a scraper on their site"; "please don't use the Telegram bot to pull the public channel
      // posts; do it by hand"), unlike "don't use the bot accounts", and so is collecting with one ("don't crawl the company's site with the tool").
      if (['use', 'using', 'run', 'running', 'deploy', 'deploying', 'install', 'installing', 'launch', 'launching'].includes(word)) {
        let head = at + 1;
        while (head < Math.min(pieceEnds[at] ?? clause.words.length, at + 6) && !TOOL_NOUNS.has(words[head] ?? '') && !ITEM_PREPOSITIONS.has(clause.words[head] ?? '')
          && !['and', 'or', 'unless', 'without', 'until', 'against', 'across'].includes(clause.words[head] ?? '')) head += 1;
        if (TOOL_NOUNS.has(words[head] ?? '') && (head + 1 >= (pieceEnds[at] ?? clause.words.length) || TOOL_TAILS.has(clause.words[head + 1] ?? '')
          || TOOL_PRODUCTS.has(words[head + 1] ?? ''))) return true;
      }
      // (What a tool makes of the material is a method too, and so is a tool for a task: "No AI summaries of the news feed"; "No bots for collection;
      // do it by hand".)
      if (afterNo && TOOL_NOUNS.has(words[at] ?? '') && (TOOL_PRODUCTS.has(words[at + 1] ?? '') || ['for', 'to'].includes(clause.words[at + 1] ?? ''))) return true;
      if (rest.some((next, offset) => {
        if (!['with', 'using', 'via'].includes(next)) return false;
        // (The tool heads its phrase: not "We don't want you using the bot accounts".)
        const toolAt = DETERMINERS.has(rest[offset + 1] ?? '') || QUANTIFIERS.has(rest[offset + 1] ?? '') ? offset + 2 : offset + 1;
        return TOOL_NOUNS.has(stem(rest[toolAt] ?? '')) && (toolAt + 1 >= rest.length || TOOL_TAILS.has(rest[toolAt + 1] ?? '') || TOOL_PRODUCTS.has(stem(rest[toolAt + 1] ?? ''))
          || DETERMINERS.has(rest[toolAt + 1] ?? ''));
      })) return true;
      // Laying out or rewording what is collected is how the report is made ("Avoid breaking the vessel tables across pages"; "don't rewrite or polish
      // the narrative section"), not "avoid breaking news".
      if (LAYOUT_VERBS.has(word) && (!['breaking', 'break'].includes(word) || (SPURIOUS_CUES.get('breaking')?.has(words[at + 1] ?? '') ?? false))) return true;
      // Getting into what is closed to the public is a rule of conduct ("The Consultant will not access closed forums"; "don't enter private groups").
      if (['access', 'accessing', 'enter', 'entering', 'infiltrate'].includes(word) && rest.slice(0, 3).some(next => GATED.has(next))) return true;
      // Feeding a system something ("during testing, don't feed anything into their customer-service bot"; "No feeding of company data into
      // ChatGPT").
      if (!afterNo && word === 'feed' && verbCue(words, at)) return true;
      if (word === 'feeding' && (['of', 'into', 'anything', 'any', 'data', 'information', 'the', 'our', 'their', 'client'].includes(rest[0] ?? '')) && rest.includes('into')) return true;
      // Making or filing a request, a query or a complaint ("don't make any FOI requests about the police files"; "don't file complaints with the
      // regulator").
      if (['make', 'making', 'file', 'filing', 'lodge', 'lodging', 'submit', 'submitting', 'raise', 'raising', 'send', 'sending', 'put', 'putting'].includes(word)) {
        let object = at + 1;
        while (object < at + 4 && (DETERMINERS.has(words[object] ?? '') || QUANTIFIERS.has(words[object] ?? '') || ['formal', 'official', 'written', 'further', 'new'].includes(clause.words[object] ?? ''))) object += 1;
        if (['request', 'requests', 'enquiry', 'enquiries', 'inquiry', 'inquiries', 'application', 'applications', 'complaint', 'complaints', 'submission', 'submissions',
          'representations', 'demand', 'demands', 'query', 'queries', 'approach', 'approaches', 'foi', 'foia'].includes(clause.words[object] ?? '')) return true;
      }
      // Acting on or replying to a message ("Do not act on payment instructions received by email without calling us first").
      if (['act', 'acting', 'respond', 'responding', 'reply', 'replying'].includes(word) && ['on', 'to'].includes(rest[0] ?? '')) return true;
      // Boarding a vessel or an aircraft ("Don't board the vessel or approach the crew in Piraeus"), not "the board".
      if (['board', 'boarding'].includes(word) && (CRAFT.has(rest[0] ?? '') || (DETERMINERS.has(rest[0] ?? '') && (rest.slice(1, 4).some(next => CRAFT.has(next)) || Boolean(clause.capitals[at + 2]))))) return true;
      // ("no social media friend requests"; "Please no to contact the members"; "Legal doesn't want us anywhere near the election office".)
      if (clause.words.slice(at, at + 6).some((next, offset, near) => ['friend', 'follow', 'connection'].includes(next) && ['request', 'requests'].includes(near[offset + 1] ?? ''))) return true;
      if (word === 'to' && afterNo && (CONDUCT.has(rest[0] ?? '') || NO_CONDUCT.has(rest[0] ?? ''))) return true;
      // (Not near material, which keeps it out of the work: "Legal doesn't want us anywhere near the election data".)
      const nearAt = clause.words.slice(at, at + 3).indexOf('near');
      if (nearAt >= 0 && !clause.words.slice(at + nearAt + 1, Math.min(pieceEnds[at] ?? words.length, at + nearAt + 6)).some(next => DATA_WORDS.has(next) || SOURCE_WORDS.has(next)
        || ['stuff', 'material', 'materials', 'analysis', 'angle', 'side', 'topic', 'issue', 'question'].includes(next))) return true;
      // Going near a place, and looping or copying someone in ("pls dont go near the company's head office"; "don't loop in Bill from legal").
      if (['go', 'going', 'come', 'coming', 'get', 'getting'].includes(word) && ['near', 'close', 'inside', 'anywhere'].includes(rest[0] ?? '')) return true;
      // (Someone: a name, a person or a part of the team; "don't loop in police" still leaves the police out.)
      if (['loop', 'looping', 'copy', 'copying'].includes(word) && rest.slice(0, 4).includes('in')) {
        const person = rest.indexOf('in') === 0 ? 1 : 0;
        const who = rest[person] === 'the' ? person + 1 : person;
        // (Typed without capitals, a cue that is also a name is the name here: "don't loop in bill from legal".)
        if (clause.capitals[at + 1 + who] || RECIPIENTS.has(rest[who] ?? '') || PEOPLE_HEADS.has(rest[who] ?? '') || isTasker(rest[who] ?? '', stem(rest[who] ?? ''), 'our')
          || (caseless && NAME_CUES.has(rest[who] ?? ''))) return true;
      }
      // Putting what is found together with something else, crediting it to someone or making too much of it is how the team handles it
      // ("don't merge the crypto findings with the bank data"; "don't lump the forum posts in with the news coverage"; "don't mix up the two
      // companies' filings"; "do not equate the forum chatter with evidence"; "do not attribute the forum claims to the company"; "do not mistake
      // the shell companies for operating businesses"; "do not overweight the social media signals"), and so is reporting something to an
      // authority or leaking it ("don't report it to the police"; "do not leak the court filings").
      // (And folding it into the product: "Don't merge the military analysis into the summary"; "don't bother merging in the old file's military analysis".)
      if (COMBINING.has(word) && (rest.includes('with') || rest.includes('together') || (['mix', 'mixing', 'muddle', 'muddling'].includes(word) && rest[0] === 'up')
        || rest[0] === 'in' || rest.some((next, offset) => ['into', 'in'].includes(next) && offset > 0 && rest.slice(offset + 1, offset + 4).some(place => OUT_OF_PLACES.has(place)
          || OUT_OF_PLACES.has(stem(place)) || DELIVERABLES.has(stem(place)) || ['one', 'section', 'chapter'].includes(place))))) return true;
      if (CREDITING.has(word) && rest.includes('to')) return true;
      if (['mistake', 'mistaking'].includes(word) && rest.includes('for')) return true;
      if (OVERDOING.has(word) || (word === 'over' && ['relying', 'rely', 'reliance', 'emphasising', 'emphasizing', 'weighting', 'weighing', 'stating', 'interpreting', 'reading',
        'playing', 'estimating', 'counting'].includes(rest[0] ?? ''))) return true;
      if (['report', 'reporting'].includes(word)) {
        const to = rest.indexOf('to');
        if (to >= 0 && to <= 4 && AUTHORITIES.has((rest[to + 1] === 'the' ? rest[to + 2] : rest[to + 1]) ?? '')) return true;
      }
      if (['leak', 'leaking'].includes(word) && (DETERMINERS.has(rest[0] ?? '') || ['anything', 'it', 'this', 'that', 'them', 'any', 'details', 'information', 'data'].includes(rest[0] ?? ''))) return true;
      // Reasoning about what is found, naming it in the report and how far to dwell on it are rules of handling too ("don't assume the filings are
      // complete"; "don't infer criminal intent from the payments"; "don't jump to conclusions about the cartel"; "don't read too much into the forum
      // chatter"; "don't judge the company by its share price"; "don't describe the company as a shell"; "don't label the vessel a smuggler"; "don't
      // cherry-pick the news coverage"; "don't double-count the subsidiaries"; "don't let the social media noise drive the conclusions"; "don't get
      // bogged down in the court filings"; "don't dwell on the share price"; "take screenshots of the forum posts", as "screenshot" does).
      if (REASONING.has(word) || DWELLING.has(word)) return true;
      if (['jump', 'jumping', 'rush', 'rushing', 'draw', 'drawing', 'reach', 'reaching'].includes(word) && rest.slice(0, 3).some(next => ['conclusion', 'conclusions'].includes(next))) return true;
      if (['read', 'reading'].includes(word) && rest.includes('into')) return true;
      if (['judge', 'judging', 'assess', 'assessing', 'evaluate', 'evaluating', 'rate', 'rating', 'measure', 'measuring'].includes(word) && rest.includes('by')
        && rest.slice(rest.indexOf('by') + 1, rest.indexOf('by') + 4).some(next => ['its', 'their', 'his', 'her', 'the'].includes(next))) return true;
      if (WORDING.has(word) && (rest.includes('as') || ['label', 'labelling', 'labeling', 'brand', 'branding', 'term', 'terming'].includes(word))) return true;
      if ((word === 'cherry' && ['pick', 'picking'].includes(rest[0] ?? '')) || (word === 'double' && ['count', 'counting'].includes(rest[0] ?? ''))) return true;
      // Letting someone leave something out keeps it ("Don't let anyone turn off the live AIS feed"; "don't let the vendor drop the forums").
      if (['let', 'letting', 'allow', 'allowing'].includes(word) && rest.slice(1, 5).some(next => LETTING_OUT.has(next))) return true;
      if (['let', 'letting', 'allow', 'allowing'].includes(word) && rest.some(next => ['drive', 'dictate', 'skew', 'colour', 'color', 'bias', 'influence', 'distract', 'cloud', 'sway',
        'determine', 'overshadow', 'dominate', 'derail'].includes(next))) return true;
      if (['get', 'getting', 'become', 'becoming'].includes(word) && ['distracted', 'bogged', 'sidetracked', 'lost', 'hung', 'stuck', 'caught', 'dragged', 'sucked', 'fixated', 'obsessed'].includes(rest[0] ?? '')) return true;
      if (['take', 'taking'].includes(word) && ['screenshots', 'screenshot', 'screengrabs', 'screengrab', 'photos', 'photo', 'pictures', 'picture', 'photographs', 'copies', 'recordings']
        .includes((QUANTIFIERS.has(rest[0] ?? '') ? rest[1] : rest[0]) ?? '')) return true;
      if (startsPhrase(at) || COMPOUND_PARTNERS.has(clause.words[at + 1] ?? '')) return false;
      // Telling or informing the team is how it reports, not a rule of conduct ("don't tell me about the stock prices"), and discussing
      // is one only with someone ("don't discuss the client with anyone at the bank"; "don't discuss the market" leaves it out).
      if (['tell', 'telling', 'inform', 'informing'].includes(word) && ['me', 'us'].includes(rest[0] ?? '')) return false;
      // ("Don't pay attention to the forums" ignores them.)
      if (['pay', 'paying'].includes(word) && ['attention', 'heed', 'mind'].includes(rest[0] ?? '')) return false;
      if (['discuss', 'discussing'].includes(word) && !rest.includes('with')) return false;
      // Naming is a rule of the report only for its sources or in the report itself ("steer clear of naming sources"; "do not
      // name the bank in the report"); "without naming individual employees" leaves the people out.
      if (word === 'name' || word === 'naming') {
        const rest = clause.words.slice(at + 1, Math.min(pieceEnds[at] ?? at + 1, at + 12));
        return rest.some(next => ['report', 'brief', 'deliverable', 'output', 'product', 'publicly', 'public', 'writeup'].includes(next))
          || ['sources', 'source', 'informants', 'informant', 'outlets', 'journalists'].includes(rest[0] === 'the' || rest[0] === 'any' || rest[0] === 'our' ? rest[1] ?? '' : rest[0] ?? '')
          // ("Don't name the employees we spoke to": the people the team spoke to are its sources too.)
          || rest.some((next, shift) => ['we', 'i', 'you'].includes(next) && ['spoke', 'talked', 'interviewed', 'met', 'called', 'contacted', 'consulted', 'visited', 'heard'].includes(rest[shift + 1] ?? ''));
      }
      // (After "no", a gerund with its object or place is one too: "no posting in their Telegram groups"; "no contacting the staff".)
      return afterNo ? NO_CONDUCT.has(word) || (CONDUCT.has(word) && (clause.words[at + 1] === 'with' || (/ing$/.test(word) && GERUND_OBJECTS.has(clause.words[at + 1] ?? ''))))
        : CONDUCT.has(word) || NO_CONDUCT.has(word);
    };
    // Whether the word at is a verb that states what happened: a past tense with "was", "were", "has", "have" or "had", an
    // irregular past, or a regular one before an object, a preposition or an adverb, but not a participle that still asks ("no
    // social media used"; "no blogs allowed"; "no news coverage needed").
    const statesEvent = (at: number) => {
      const word = clause.words[at] ?? '';
      if (['was', 'were', 'has', 'have', 'had'].includes(word) || IRREGULAR_PAST.has(word)) return true;
      if (!/^[a-z]{3,}ed$/.test(word) || REQUESTED.has(word) || NEGATION_ENDS.has(word) || FINDINGS.has(word)) return false;
      if ([word.slice(0, -2), word.slice(0, -1), word.replace(/([b-df-hj-np-tv-z])\1ed$/, '$1')].some(root => COLLECTION_VERBS.has(root) || DUMMY_VERBS.has(root) || ADMITTED.has(root))) return false;
      return at + 1 >= words.length || clause.opens[at + 1] || PREDICATE_FOLLOWERS.has(clause.words[at + 1]);
    };
    // Whether the word at `at` is a participle of collecting, citing or wanting that closes a request ("... banking history pulled, HR policy").
    const closedRequest = (at: number) => {
      const word = clause.words[at] ?? '';
      if (NEGATION_ENDS.has(word)) return true;
      if (!/^[a-z]{3,}ed$/.test(word)) return false;
      return [word.slice(0, -2), word.slice(0, -1), word.replace(/([b-df-hj-np-tv-z])\1ed$/, '$1')].some(root => COLLECTION_VERBS.has(root) || DUMMY_VERBS.has(root) || ADMITTED.has(root));
    };
    // Whether the words from at name a limit on something ("the restriction on social media"; "the usual 24-hour window on news"),
    // not a measure or a policy ("the market cap of the holding companies"; "the price cap on Russian oil").
    const liftsLimit = (at: number) => {
      for (let probe = at; probe < Math.min(words.length, at + 6); probe += 1) {
        if (probe > at && (clause.opens[probe] || ['and', 'or'].includes(words[probe]))) return false;
        if (LIMIT_NOUNS.has(clause.words[probe]) && ['on', 'to', 'for', 'around'].includes(clause.words[probe + 1] ?? '')
          && !['market', 'price', 'oil', 'gas', 'emissions', 'tariff', 'rate', 'interest', 'trade', 'export', 'import', 'travel', 'visa', 'investment', 'sanctions',
            'chip', 'technology', 'tech', 'arms', 'entry', 'speed', 'term', 'age', 'credit', 'spending', 'budget', 'debt', 'fishing', 'catch'].includes(clause.words[probe - 1] ?? '')) return true;
      }
      return false;
    };
    // Whether a negation starts within a few words of at, with only words such as "we", "can" or "to" before it ("there's no way we
    // can leave out the transfers").
    const secondNegationAhead = (at: number) => {
      for (let probe = at; probe < Math.min(words.length, at + 5); probe += 1) {
        if ((BY_FIRST.get(words[probe]) ?? []).some(entry => entry.kind === 'negation' && entry.words.every((word, offset) => words[probe + offset] === word))) return true;
        if (!DOUBLE_NEGATION_GLUE.has(words[probe])) return false;
      }
      return false;
    };
    // "Not to" before a verb of collecting or citing asks only as a relayed or framed request: after a verb of asking or wanting with
    // the team as its object and a speaker whose words are requests ("the client asked us not to include any financial analysis";
    // "we were told not to use social media"), or after "remember", "sure", "careful" or "try" ("make sure not to cite the blogs").
    // Whether the clause opens with a request: an instruction verb, after any filler ("please compile ...").
    const imperative = (() => {
      let at = 0;
      while (at < words.length && FILLERS.has(words[at])) at += 1;
      return instruction(at) || COLLECTION_VERBS.has(clause.words[at] ?? '') || ['compile', 'prepare', 'produce', 'give', 'send', 'build', 'assemble'].includes(clause.words[at] ?? '');
    })();
    const relayedNotTo = (index: number) => {
      if (!DUMMY_VERBS.has(words[index + 2] ?? '') && !COLLECTION_VERBS.has(clause.words[index + 2] ?? '') && !INSTRUCTIONS.has(words[index + 2] ?? '')) return false;
      // A limit is no exclusion ("not to use more than two sources"; "not to pull anything older than 2019"; "not to use stale market
      // data"; "not to use the client's name in the vessel queries").
      const rest = clause.words.slice(index + 3, Math.min(pieceEnds[index] ?? words.length, index + 12));
      if (rest.some((word, offset) => ['than', 'beyond', 'outside', 'before', 'after', 'since'].includes(word) || (word === 'too' && ['many', 'much'].includes(rest[offset + 1] ?? '')))
        || qualified(index + 2, Math.min((pieceEnds[index] ?? words.length) - 1, index + 12))) return false;
      if (['remember', 'sure', 'careful', 'please', 'pls', 'kindly'].includes(clause.words[index - 1] ?? '')) return true;
      let at = index - 1;
      if (['us', 'me', 'you', 'everyone'].includes(clause.words[at] ?? '')) at -= 1;
      else if (clause.words[at] === 'team' && ['the', 'our', 'my'].includes(clause.words[at - 1] ?? '')) at -= 2;
      if (!NOT_TO_FRAMES.has(clause.words[at] ?? '')) return false;
      // A passive with the team as its subject ("we were told not to ..."; "we were explicitly told not to ...").
      let copula = at - 1;
      while (copula > 0 && REPORT_GAPS.has(clause.words[copula]) && at - copula <= 2) copula -= 1;
      if (['were', 'was', 'been', 'are', 'am', 'is'].includes(clause.words[copula] ?? '')) {
        const subject = ['have', 've'].includes(clause.words[copula - 1] ?? '') ? clause.words[copula - 2] : clause.words[copula - 1];
        return ['we', 'i', 'team'].includes(subject ?? '');
      }
      return taskerReports(clause.words, words, at, clause.opens);
    };
    // "They", "he" or "she" after a speaker whose words are requests reports that speaker's wish ("the client ministry told us they do
    // not want company registry information"), unlike "the spokesman told reporters they do not want foreign troops".
    // Whether "they", "he" or "she" before index stands for the team or the client: the nearest earlier word that could be meant, in its
    // clause or the three before, names one of them ("client (Saigon Bridgeworks JV) just pinged: they don't want ..."; "A few points from
    // the client: - They don't want any ongoing monitoring"), not someone else ("the ministry says they don't want foreign troops").
    const antecedentTasker = (index: number) => {
      const pools: [readonly string[], readonly string[]][] = [[clause.words.slice(0, Math.max(0, index - 1)), words.slice(0, Math.max(0, index - 1))]];
      for (let back = clauseIndex - 1; back >= Math.max(0, clauseIndex - 3); back -= 1) pools.push([all[back].words, wordsOf[back]]);
      for (const [list, stems] of pools) for (let at = list.length - 1; at >= 0; at -= 1) {
        if (THIRD_PARTIES.has(list[at])) return false;
        if (isTasker(list[at], stems[at] ?? list[at], list[at - 1] ?? '') && !['i', 'we', 'you'].includes(list[at]) && !DOCUMENT_TASKERS.has(stems[at] ?? '')) return true;
      }
      return false;
    };
    const relayedSubject = (index: number) => {
      if (!['they', 'he', 'she'].includes(words[index - 1] ?? '')) return false;
      // Only a wish is relayed ("they do not want ..."), not a fact about the speaker ("they don't have the shareholder records").
      const verb = clause.words.slice(index, index + 4).find(word => !['do', 'does', 'don', 'dont', 'doesn', 'doesnt', 'not', 't', 'did', 'didn'].includes(word)) ?? '';
      if (!['want', 'wants', 'need', 'needs', 'wish', 'require', 'like', 'care', 'expect'].includes(verb)) return false;
      if (clause.words.slice(index + 2, Math.min(pieceEnds[index] ?? words.length, index + 10)).some(word => ['translated', 'summarised', 'summarized', 'verified', 'checked', 'printed',
        'formatted', 'redone', 'updated', 'reformatted', 'rewritten', 'redacted', 'transcribed', 'shortened', 'cleaned', 'sorted'].includes(word))) return false;
      // A wish about this task relays the client's wish too ("They don't want market or share price analysis this time"), and so does one of
      // the team or the client named just before.
      if (thisTask(index) || antecedentTasker(index - 1)) return true;
      let at = index - 2;
      if (clause.words[at] === 'that') at -= 1;
      if (['us', 'me', 'you'].includes(clause.words[at] ?? '')) at -= 1;
      return REPORTING.has(clause.words[at] ?? '') && taskerReports(clause.words, words, at, clause.opens);
    };
    // Whether the clause at `at`, after a label's colon, reports a result rather than answers what to leave out ("the registry pulls: no hits"; "...: clean";
    // "...: done").
    const resultAnswer = (at: number) => {
      const said = ` ${(all[at]?.words ?? []).join(' ')} `;
      return CLEAN_RESULT.test(said) || /^ (?:no (?:hits?|matches|match|results|findings|flags|red flags|issues)|(?:nothing|none) (?:found|came up|turned up)|clean|clear|negative|nil|done|complete|completed|pending|in progress|ok|okay|fine|yes|y|found|confirmed|verified|n a|na) /.test(said);
    };
    // Whether the piece from `from` is a short one that says what it names is kept in, as a recap does ("Telegram in"; "the AIS feed in"; "news yes"); not
    // "Telegram included", which adds to what is left out.
    const keptIn = (from: number) => {
      const end = pieceEnds[from] ?? words.length;
      const last = clause.words[end - 1] ?? '';
      return end - from >= 2 && end - from <= 5 && ['in', 'yes', 'kept'].includes(last) && !['interested', 'involved', 'engaged', 'based', 'listed', 'registered', 'incorporated', 'located', 'not', 'no'].includes(clause.words[end - 2] ?? '')
        && !clause.words.slice(from, end - 1).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || OBJECT_PREPOSITIONS.has(word));
    };
    // Whether the piece from `from` names what is wanted before who wants it, as a request of its own ("skip the news, the registry we need"; "no social
    // media, the forums we do need though"); not what is not wanted ("the stuff we don't need") or still happening ("the accounts we keep finding").
    const frontedWant = (from: number) => {
      const end = pieceEnds[from] ?? words.length;
      for (let at = from + 1; at < Math.min(end - 1, from + 7); at += 1) {
        if (!['we', 'i', 'they', 'client'].includes(clause.words[at] ?? '')) continue;
        let verb = at + 1;
        if (['do', 'still', 'definitely', 'really', 'absolutely', 'will', 'certainly', 'very', 'much'].includes(clause.words[verb] ?? '')) verb += 1;
        if (['much'].includes(clause.words[verb] ?? '')) verb += 1;
        return ['need', 'want', 'keep', 'use', 'require'].includes(clause.words[verb] ?? '') && !/ing$/.test(clause.words[verb + 1] ?? '')
          && !clause.words.slice(from, at).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || NEGATION_FIRSTS.has(word));
      }
      return false;
    };
    // Whether the piece from `from`, after a comma, reports rather than names more of what is left out: a clean result ("the registry pulls found
    // nothing"), a "no" or "nothing" before a finding or a remark on work done ("no hits on the registry"; "no issues with the registry pulls"), or a
    // label that ends the clause at its colon before a result ("the registry pulls: no hits").
    // (So does praise, a step for later and a status set off after it by a dash or a bracket: "loved the election outlook"; "the election outlook
    // after that"; "the registry pulls - done".)
    const reportPiece = (from: number) => {
      const end = pieceEnds[from] ?? words.length;
      if (colonNext(clauseIndex) && end >= words.length && resultAnswer(clauseIndex + 1)) return true;
      const piece = clause.words.slice(from, end);
      const said = ` ${piece.join(' ')} `;
      const after = end < words.length ? clause.words.slice(end, pieceEnds[end] ?? words.length) : [];
      return CLEAN_RESULT.test(said) || / (?:found|matched|flagged|showed|returned|produced|yielded|surfaced) (?:nothing|no (?:hits?|matches|results|issues|flags))\b/.test(said)
        || (['no', 'nothing', 'zero'].includes(piece[0] ?? '') && (FEEDBACK_NOUNS.has(piece[1] ?? '') || FEEDBACK_NOUNS.has(piece[2] ?? '') || REPORTED_NOUNS.has(piece[1] ?? '')))
        || PRAISE_OPENERS.has(piece[0] ?? '') || / (?:after that|after this|afterwards|next|later on|later|first|then) $/.test(said)
        // (A report that something was checked or done: "no shell companies in the chain, both registries checked twice".)
        || (/ (?:checked|double checked|rechecked|done|verified|covered|reviewed|screened|cleared|searched|confirmed|completed|finished|sorted)(?: (?:twice|again|already|thoroughly|today|yesterday|too|both))? $/.test(said)
          && piece.length >= 3 && !piece.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || NEGATION_FIRSTS.has(word)))
        || (after.length >= 1 && after.length <= 2 && Boolean(clause.asides[end]) && STATUS_WORDS.has(after[0] ?? ''));
    };
    // The head of the noun phrase after a phrase that ends at `end`: its last word before a preposition, "and", "or", a relative pronoun
    // or the end of the piece, within five words ("avoid any exposure to sanctioned Russian banks" → "exposure").
    const objectHead = (end: number) => {
      let head = '';
      for (let at = end + 1; at < Math.min(pieceEnds[end] ?? words.length, end + 6); at += 1) {
        const word = clause.words[at];
        if (OBJECT_PREPOSITIONS.has(word) || ['and', 'or', 'by', 'that', 'which', 'who', 'because', 'so', 'as', 'than', 'while', 'when', 'if'].includes(word)) break;
        head = word;
      }
      return head;
    };
    // Whether the words from `from` move what a negation names elsewhere in the product rather than leave it out: a verb of moving or
    // belonging, then "in", "into" or "to" a place in the product ("cut the market commentary from the exec summary and put it in the annex
    // instead"; "take out the bank section, it belongs in the annex"; "drop the bank section ... and move it to the annex").
    // ("cut the crypto angle out of the report but put it in the annex": in the clause "but" opens after it too.)
    const butClause = clauseIndex + 1 < all.length && all[clauseIndex + 1].sentence === clause.sentence && ['but', 'however', 'then'].includes(clause.brokenBy ?? '')
      ? all[clauseIndex + 1].words : [];
    // (Or the next sentence, on the line or the next one, when it opens by moving it: "do not include the full shareholder register in the body; put it
    // in the annex"; "Keep the police data out of the executive summary. It belongs in annex B with the incident table.")
    const moveAfter = (() => {
      const next = inSentence(clause.sentence + 1);
      // (Or by saying where it belongs: "...; it belongs in annex B with the incident table".)
      const [first, second, third] = next.length ? next[0].words : [];
      const moving = RELOCATION_VERBS.has(first ?? '') || (['it', 'they', 'this', 'that', 'these', 'those'].includes(first ?? '')
        && (RELOCATION_VERBS.has(second ?? '') || (['can', 'should', 'will', 'll', 'must', 'could', 'would'].includes(second ?? '') && RELOCATION_VERBS.has(third ?? ''))
          // ("...; it's already in the annex": where it already is.)
          || second === 'in' || (second === 'already' && third === 'in')));
      return next.length && (next[0].afterSemicolon || (next[0].line ?? 0) - (clause.line ?? 0) <= 1) && moving ? next.flatMap(other => other.words) : [];
    })();
    // (Not when the verb has a subject of its own, a new noun phrase after "and": "the client doesn't want the academic research section at all
    // ... and um the map of the substations can go in the annex instead".)
    const ownSubject = (rest: readonly string[], verb: number) => {
      let end = verb - 1;
      while (end > 0 && ['can', 'could', 'should', 'will', 'would', 'may', 'might', 'must', 'shall', 'also', 'just', 'then', 'now', 'simply', 'probably', 'be'].includes(rest[end])) end -= 1;
      if (['and', 'but', 'so', 'while', 'whereas', 'plus', 'or', 'then', 'to'].includes(rest[end] ?? '')) return false;
      let start = end;
      while (start > 0 && !['and', 'but', 'so', 'while', 'whereas', 'plus'].includes(rest[start - 1]) && end - start < 7) start -= 1;
      if (start === 0 || !['and', 'but', 'so', 'while', 'whereas', 'plus'].includes(rest[start - 1])) return false;
      while (start < end && ['um', 'uh', 'er', 'erm', 'also', 'maybe', 'perhaps', 'then'].includes(rest[start])) start += 1;
      return start < end && DETERMINERS.has(rest[start]) && !rest.slice(start, end + 1).some(word => RELOCATION_VERBS.has(word) || ['it', 'them', 'they', 'this', 'that', 'those', 'these'].includes(word));
    };
    // (Or by saying where it already is: "DON'T: put the mine's share price in the summary, it's in the annex already".)
    const relocates = (from: number) => [...clause.words.slice(from, from + 24), ...butClause, ...moveAfter].slice(0, 24).some((word, offset, rest) => (RELOCATION_VERBS.has(word)
      || (['keep', 'include', 'add', 'save', 'use'].includes(word) && ['it', 'them', 'this', 'that', 'those', 'these'].includes(rest[offset + 1] ?? ''))
      || ['kept', 'included', 'retained', 'saved', 'added'].includes(word)
      || (['s', 'is', 're', 'are', 'sits', 'sit'].includes(word) && ['it', 'they', 'that', 'those', 'this', 'these'].includes(rest[offset - 1] ?? ''))
      // ("it's" reads as "it": a pronoun that opens its piece.)
      || (['it', 'they', 'that', 'those', 'this', 'these'].includes(word) && ((from + offset < clause.words.length && Boolean(clause.opens[from + offset]))
        || (moveAfter.length > 0 && offset === Math.max(0, clause.words.length - from) + butClause.length)
        // (Without its comma, after the part it is kept out of: "put the share price in the summary it's in the annex already".)
        || (offset > 0 && (RELOCATION_PLACES.has(rest[offset - 1] ?? '') || OUT_OF_PLACES.has(rest[offset - 1] ?? ''))))
        && (rest[offset + 1] === 'in' || (rest[offset + 1] === 'already' && rest[offset + 2] === 'in'))))
      && (['it', 'them', 'this', 'that', 'those', 'these', 'all'].includes(rest[offset + 1] ?? '') || ['in', 'into', 'to', 'at', 'under', 'onto'].includes(rest[offset + 1] ?? '')
        || (rest[offset + 1] === 'already' && ['in', 'into', 'at', 'under'].includes(rest[offset + 2] ?? '')))
      && rest.slice(offset + 1, offset + 5).some((next, shift, after) => ['in', 'into', 'to', 'at', 'under', 'onto'].includes(next)
        && RELOCATION_PLACES.has((DETERMINERS.has(after[shift + 1] ?? '') ? after[shift + 2] : after[shift + 1]) ?? ''))
      && !ownSubject(rest, offset));
    // Whether a result that came back clean or empty stands before index, in its clause or the clause before it in its sentence.
    const cleanResult = (index: number) => {
      const earlier = clauseIndex > 0 && all[clauseIndex - 1].sentence === clause.sentence ? all[clauseIndex - 1].words : [];
      // (Or ends the sentence before, which the findings then spell out: "the registry search came back empty. No current directors, no
      // shareholders on file.")
      // (Not a request after it: "The registry search came back empty. No social media, please.")
      const opening = (clauseIndex === 0 || all[clauseIndex - 1].sentence !== clause.sentence) && index <= 1
        && !inSentence(clause.sentence).some(other => other.words.some(word => ['please', 'pls', 'plz', 'kindly', 'thanks', 'thx', 'need', 'needed', 'want', 'wanted'].includes(word)));
      const before = opening && clauseIndex > 0 && all[clauseIndex - 1].sentence === clause.sentence - 1 ? all[clauseIndex - 1].words.join(' ') : '';
      // (Over the LONG_CLAUSE words before it at most.)
      const read = index >= LONG_CLAUSE ? clause.words.slice(index - LONG_CLAUSE, index) : [...earlier.slice(Math.max(0, earlier.length - (LONG_CLAUSE - index))), ...clause.words.slice(0, index)];
      // (Or a list of what the subject, as the entity it is, has none of: see natureFrom.)
      return (natureFrom >= 0 && index >= natureFrom) || CLEAN_RESULT.test(read.join(' ')) || (before !== '' && new RegExp(`(?:${CLEAN_RESULT.source})\\s*$`).test(before));
    };
    // A clause after a label that reports results, where "no" reports a finding ("Initial screening: no sanctions hits, no PEP matches";
    // "Background check results: no criminal record"), and the bulleted lines under such a label.
    const resultsClause = resultsLabel || (clause.bullet && resultsCarried) || (Boolean(clause.afterSemicolon) && resultsLine) || resultsSentence;
    // "Without" the material, the team cannot do something: what it names is needed, not left out ("Without the company's annual return
    // we can't confirm the UBO").
    const necessity = (index: number) => clause.words.slice(index + 1, Math.min(words.length, index + 16)).some((word, offset, rest) =>
      (['we', 'i', 'you', 'it', 'there'].includes(word) && (['cannot', 'cant'].includes(rest[offset + 1] ?? '')
        || (['can', 'could', 'won', 'wouldn', 'couldn', 'will', 'would', 'is', 's'].includes(rest[offset + 1] ?? '') && ['t', 'not'].includes(rest[offset + 2] ?? ''))))
      || ['impossible', 'nothing'].includes(word) && ['is', 's', 'be', 'have'].includes(rest[offset - 1] ?? ''))
      // ("We can't assess the risk without the partner's shareholder register"; "no chance of linking the casino operator without the company
      // registry extracts"; "the note can't go out without the government statements".)
      || clause.words.slice(Math.max(0, index - 14), index).some((word, offset, lead) => ['cannot', 'cant', 'unable', 'impossible'].includes(word)
        || (['can', 'could', 'won', 'couldn', 'wouldn', 'shouldn', 'mustn'].includes(word) && lead[offset + 1] === 't')
        || (word === 'no' && ['chance', 'way'].includes(lead[offset + 1] ?? '')) || (['hard', 'difficult', 'tough'].includes(word) && lead[offset + 1] === 'to'));
    // Whether a verb before `index` in its piece is negated, so that "without" there names what is required ("Never publish without the bank data";
    // "don't send the report without the police records"; "never let a new charterer through without the sanctions check").
    const negatedBefore = (index: number) => clause.words.slice(pieceStarts[index], index).some((word, offset, lead) => (word === 'never'
      || (['don', 'doesn', 'didn', 'mustn', 'shouldn'].includes(word) && lead[offset + 1] === 't') || (['do', 'does', 'did', 'must', 'should'].includes(word) && lead[offset + 1] === 'not'))
    );
    // Whether a phrase that ends at `end` acts only on a line of thought, named by one word that is the whole of its piece ("Ignore the
    // rumours, the company quit the Russian market in May"; "drop the narrative"): no kind of source is left out. Someone's narrative is
    // something to study ("I'm not interested in the Kremlin's narrative").
    const ideaOnly = (end: number) => {
      const object = clause.words.slice(end + 1, pieceEnds[end] ?? words.length).filter(word => !DETERMINERS.has(word) && !QUANTIFIERS.has(word));
      return object.length === 1 && IDEAS.has(object[0]);
    };
    // Whether "drop" ending at `end` delivers something somewhere ("Can you drop the port at my place, the bottle from the Porto trip"; "drop the files
    // off at reception"), not "drop the vessel tracking off the list".
    const delivered = (end: number) => {
      const piece = clause.words.slice(end + 1, Math.min(pieceEnds[end] ?? words.length, end + 8));
      const at = piece.findIndex((word, offset) => offset > 0 && ['at', 'off', 'round', 'by', 'over'].includes(word));
      if (at < 0) return false;
      if (piece[at] === 'off') return at + 1 >= piece.length || ['at', 'with', 'for'].includes(piece[at + 1] ?? '');
      const place = DETERMINERS.has(piece[at + 1] ?? '') ? piece[at + 2] : piece[at + 1];
      return DROP_PLACES.has(place ?? '');
    };
    // Whether "drop" or "cut" ending at `end` lowers a price (see PRICE_ONLY): "drop the price, not the scope".
    const priceOnly = (end: number) => {
      const piece = clause.words.slice(end + 1, pieceEnds[end] ?? words.length);
      const object = piece.findIndex(word => !DETERMINERS.has(word));
      return object >= 0 && PRICE_ONLY.has(piece[object]) && (object + 1 >= piece.length || PRICE_TAILS.has(piece[object + 1]));
    };
    // Whether the object of a phrase that ends at `end`, after any verb of wanting, is an amount of something, which leaves out only part of it ("We
    // don't need a lot of news, just the headlines"; "no need for too much market data").
    const amountOnly = (end: number) => {
      let at = end + 1;
      if (['want', 'wants', 'need', 'needs', 'require', 'requires'].includes(clause.words[at] ?? '')) at += 1;
      const said = clause.words.slice(at, at + 4).join(' ');
      return /^(?:a lot of|lots of|loads of|tons of|a ton of|heaps of|a great deal of|too much|too many|so much|so many|that much|that many|much|many)\b/.test(said);
    };
    // Whether the object of a phrase that ends at `end`, after a verb of wanting, is something that may befall the work (see EVENT_HEADS).
    const eventHead = (end: number) => {
      let at = end + 1;
      if (['want', 'wants', 'need', 'needs', 'require', 'requires'].includes(clause.words[at] ?? '')) at += 1;
      while (at < end + 6 && !clause.opens[at] && (DETERMINERS.has(words[at] ?? '') || QUANTIFIERS.has(words[at] ?? '')
        || ['another', 'more', 'further', 'other', 'one', 'new', 'fresh', 'big', 'major', 'same', 'any'].includes(clause.words[at] ?? ''))) at += 1;
      return EVENT_HEADS.has(clause.words[at] ?? '') && (at + 1 >= (pieceEnds[at] ?? words.length)
        || ['on', 'of', 'with', 'over', 'around', 'about', 'in', 'from', 'like', 'at'].includes(clause.words[at + 1] ?? ''));
    };
    // Whether the phrase at `index`, a gerund that opens its clause, is the subject of a verdict on leaving something out (see VERDICTS).
    const gerundVerdict = (index: number, end: number) => {
      const verb = clause.words[index] === 'not' ? clause.words[index + 1] ?? '' : clause.words[index] ?? '';
      // (After a short opening piece too: "First, excluding the court and police records was a mistake".)
      const opener = index === 0 || (index === 1 && ['but', 'and', 'so', 'honestly', 'frankly', 'again', 'also', 'though'].includes(clause.words[0] ?? ''))
        || (clause.opens[index] && index <= 3 && clause.words.slice(0, index).every(word => !CLAUSE_VERBS.has(word) && !SUBJECTS.has(word)));
      if (!/^[a-z]{3,}ing$/.test(verb) || ING_NOUNS.has(verb) || !opener) return false;
      // (In the piece of the phrase: not "Nothing from government sources, please - the client has been burned by Caracas figures before".)
      for (let at = end + 1; at < Math.min(pieceEnds[end] ?? words.length, end + 12); at += 1) {
        if (VERDICT_VERBS.has(clause.words[at] ?? '')) return true;
        if (['was', 'were', 'is', 'are', 's', 'would', 'will', 'could', 'might', 'may', 'has', 'had', 'proved', 'seems', 'seemed', 'looks', 'looked'].includes(clause.words[at] ?? '')
          && clause.words.slice(at + 1, at + 5).some(word => VERDICTS.has(word))) return true;
      }
      return false;
    };
    // Whether the "no" at `at` reports a finding by itself (see admissible): a finding word in its piece ("no sanctions hits"; "no arrests on record"),
    // or "since" a little further on ("no AIS since June").
    const noFinding = (at: number) => {
      let pieceEnd = at + 1;
      while (pieceEnd < Math.min(words.length, at + 6) && !clause.opens[pieceEnd]) pieceEnd += 1;
      let sinceEnd = pieceEnd;
      while (sinceEnd < Math.min(words.length, at + 9) && !clause.opens[sinceEnd]) sinceEnd += 1;
      return words.slice(at + 1, pieceEnd).some((word, offset, after) => FINDINGS.has(word) || (word === 'on' && ['record', 'file'].includes(after[offset + 1] ?? ''))
        || (word === 'so' && after[offset + 1] === 'far') || (word === 'to' && after[offset + 1] === 'date') || (word === 'record' && after[offset + 1] === 'of'))
        || words.slice(at + 1, sinceEnd).some((word, offset, after) => word === 'since' && !SUBJECTS.has(after[offset + 1] ?? ''));
    };
    // Whether the "no" at `at` stands in a list of "no"s that report what was found: one in which two others report findings ("No arrests, no court
    // cases, no adverse media on either founder"), or one right after a check reported done ("registry check done ✅ no shell companies in the
    // chain, no nominee directors, no filings missing since 2019"; "the search came back clean, no hits").
    const noListReports = (at: number) => {
      const afterStatus = (no: number) => no >= 2 && DONE_STATUS.has(clause.words[no - 1] ?? '') && (CHECK_NOUNS.has(clause.words[no - 2] ?? '')
        || (clause.words[no - 2] === 'back' && clause.words[no - 3] === 'came'));
      // (Each member opens its piece, after any "and" or "or", or follows the status.)
      const member = (start: number) => {
        if (words[start] === 'no') return start;
        if (['and', 'or'].includes(words[start] ?? '') && words[start + 1] === 'no') return start + 1;
        for (let no = start + 1; no < pieceEnds[start]; no += 1) if (words[no] === 'no' && afterStatus(no)) return no;
        return -1;
      };
      if (member(pieceStarts[at]) !== at) return false;
      const members = [at];
      for (let start = pieceStarts[at] > 0 ? pieceStarts[pieceStarts[at] - 1] : -1; start >= 0; start = start > 0 ? pieceStarts[start - 1] : -1) {
        const no = member(start);
        if (no < 0) break;
        members.unshift(no);
      }
      for (let start = pieceEnds[at]; start < words.length; start = pieceEnds[start]) {
        const no = member(start);
        if (no < 0) break;
        members.push(no);
      }
      // (In a list with another finding, "no new ..." reports nothing new: "no new filings in Nicosia, no change in directors".)
      const others = members.filter(no => no !== at && noFinding(no)).length;
      return afterStatus(members[0]) || others >= 2 || (others >= 1 && words[at + 1] === 'new');
    };
    // Whether what the clause says is then called someone's claim, after a colon ("No police, no ambulance, no fire crew on scene for forty
    // minutes: that's the allegation we need to test against the dispatch logs"): it reports, it asks for nothing to be left out. ("That's"
    // reads as "that".)
    // Whether the clause opens a line of a bulleted list whose other lines report findings ("- No arrests of either founder ⏎ - No hits in the
    // sanctions screen ⏎ - Nothing new on the land disputes"; "- No flights logged at the private apron ⏎ ... ⏎ - No new filings from the shipping
    // agent"): its "no" or "nothing on" reports one too, unless the line asks for something ("- no forums please").
    let reportedRun: boolean | undefined;
    const findingRun = () => {
      if (reportedRun !== undefined) return reportedRun;
      reportedRun = false;
      if (!clause.bullet || clause.line === undefined || (clauseIndex > 0 && all[clauseIndex - 1].line === clause.line)) return reportedRun;
      const lineWords = (line: number) => all.filter(other => other.line === line).flatMap(other => other.words);
      if (lineWords(clause.line).some(word => RUN_REQUESTS.has(word))) return reportedRun;
      const bulletLine = (line: number) => { const first = all.find(other => other.line === line); return Boolean(first?.bullet); };
      // (A blank line between the lines of the list is passed over.)
      const blankAt = (line: number) => !all.some(other => other.line === line);
      const reports = (said: string[]) => said.some((word, at) => RUN_FINDINGS.has(word) || (['no', 'nothing'].includes(word) && ['new', 'change', 'movement'].includes(said[at + 1] ?? ''))
        || (word === 'so' && said[at + 1] === 'far') || (word === 'to' && said[at + 1] === 'date') || (word === 'on' && said[at + 1] === 'record')
        || (word === 'came' && said[at + 1] === 'back'));
      let findings = 0;
      for (const step of [-1, 1]) {
        for (let line = clause.line + step; (bulletLine(line) || (blankAt(line) && bulletLine(line + step))) && Math.abs(line - clause.line) <= 12; line += step) {
          if (bulletLine(line) && reports(lineWords(line))) findings += 1;
        }
      }
      // (One more will do for a line that reports nothing new itself: "- No new filings from the shipping agent".)
      reportedRun = findings >= 2 || (findings >= 1 && reports(lineWords(clause.line)));
      return reportedRun;
    };
    let calledClaimed: boolean | undefined;
    const calledClaim = () => {
      if (calledClaimed === undefined) {
        let next = clauseIndex + 1;
        while (next < all.length && all[next].sentence === clause.sentence && all[next].segment === clause.segment) next += 1;
        const said = next < all.length && all[next].sentence === clause.sentence ? all[next].words.join(' ') : '';
        calledClaimed = /^(?:that s|that is|thats|that|this is|which is|those are|these are|so goes|so says) (?:the|their|his|her|its|our|a|an|one) (?:\w+ )?(?:allegation|allegations|claim|claims|complaint|account|story|report|accusation|accusations|version|rumou?r|testimony|statement|narrative|theory)\b/.test(said);
      }
      return calledClaimed;
    };
    const admissible = (entry: Entry, index: number): boolean => {
      const after = words[index + entry.words.length] ?? '';
      const prior = clause.words[index - 1] ?? '';
      if (entry.kind === 'affirmation') {
        // "no longer need", "there is no need": the request the idiom starts is an exclusion after all.
        if (AFFIRMED_UNLESS_FOLLOWED_BY.has(after)) return false;
        // "I don't think we need news coverage" leaves it out after all; "I don't think the police have released the report" states.
        if (/ (think|believe)$/.test(entry.phrase) && ['we', 'you', 'i', 'they'].includes(after) && ['need', 'want', 'require', 'should', 'must'].includes(words[index + entry.words.length + 1] ?? '')) return false;
        // "There are no reliable sources on the cartel", "there were no arrests in the raid": a statement, unless a request frames
        // it ("make sure there are no blogs in the results"), it states the scope ("there are no stock prices in scope") or it speaks
        // of the product to come ("there will be no social media sourcing in this product").
        return !entry.absence || checked(index) || reported(index) || !(before(index, 3).some(word => FRAMES.has(word)) || entry.words.includes('will')
          || words.slice(index, Math.min(pieceEnds[index], index + 12)).some(word => word === 'scope' || NEGATION_ENDS.has(word) || word === 'allowed' || word === 'permitted'));
      }
      if (index <= retractedUntil) return false;
      if (entry.kind === 'negation' && calledClaim()) return false;
      if (entry.kind !== 'negation') return false;
      if (warnedAgainst(index + entry.words.length)) return false;
      // "Ruled out" leaves something out as a decision on the work by someone who asks ("the deal team has ruled out any deepfake or bot analysis"),
      // not as a finding or someone else's decision ("the minister ruled out new elections"; "police have ruled out foul play").
      if (['ruled out', 'rules out'].includes(entry.phrase)) {
        let subject = index - 1;
        while (subject > 0 && ['has', 'have', 've', 's', 'already', 'now', 'also', 'firmly', 'explicitly', 'formally', 'since', 'just', 'officially'].includes(clause.words[subject])) subject -= 1;
        const asker = subject >= 0 && !['we', 'i'].includes(clause.words[subject]) && isTasker(clause.words[subject], words[subject] ?? '', clause.words[subject - 1] ?? '');
        const object = clause.words.slice(index + entry.words.length, Math.min(pieceEnds[index] ?? words.length, index + entry.words.length + 8));
        if (!asker || !object.some(word => WORK_HEADS.has(word) || CONTENT_HEADS.has(word) || SECTION_NOUNS.has(word))) return false;
      }
      // ("We spent no time on the police files": what was done, not what to do.)
      // ("there was zero coverage of the raid in the local press": a finding.)
      if (/^(?:zero|no|not a minute) (?:effort|time|hours|minute|coverage)/.test(entry.phrase) && ['spent', 'took', 'had', 'wasted', 'devoted', 'invested', 'gave', 'lost', 've', 'has', 'have',
        'was', 'were', 'is', 'got', 'received', 'found', 'saw', 'gets', 'get', 's'].includes(prior)) return false;
      // ("Under no circumstances did the police raid the site": an inverted statement.)
      if (/^(?:under no circumstances|on no account)$/.test(entry.phrase) && ['did', 'does', 'was', 'were', 'had', 'has', 'have', 'is', 'are', 'could', 'would', 'will', 'can'].includes(after)
        && !['you', 'we', 'u', 'anyone', 'anybody'].includes(words[index + entry.words.length + 1] ?? '')) return false;
      // An earlier wording that the text goes on to explain is only cited: "They also clarified that 'no share price' meant no intraday data".
      {
        const start = index + entry.words.length;
        const explained = clause.words.slice(start + 1, start + 5).findIndex(word => ['meant', 'means', 'refers', 'referred'].includes(word));
        if (explained >= 0 && !clause.words.slice(start, start + 1 + explained).some((word, offset) => clause.opens[start + offset] || ['and', 'or', 'but', 'because', 'so', 'which', 'that', 'it', 'this'].includes(word))
          && ['no', 'only', 'just', 'not', 'nothing', 'none', 'merely', 'specifically', 'exclusively', 'simply', 'to'].includes(clause.words[start + 2 + explained] ?? '')
          && (clause.words[start + 1 + explained] !== 'refers' && clause.words[start + 1 + explained] !== 'referred' || clause.words[start + 2 + explained] === 'to')) return false;
      }
      // Under a field of logistics, what is not needed is a trip, a car or an escort ("Travel: No flights needed, the team will drive";
      // "**Logistics:** no company car needed").
      if (logisticsField || addressField) return false;
      // A negation of a message takes it back, not a kind of material ("Please disregard yesterday's note asking you to drop the bank-account
      // tracing").
      if (clause.words.slice(index + entry.words.length, index + entry.words.length + 4).some(word => ['note', 'notes', 'message', 'messages', 'msg', 'email', 'emails',
        'instruction', 'instructions', 'request', 'comment', 'comments', 'ask', 'mail', 'text'].includes(word))
        && /^(disregard|ignore|forget|scratch|drop|skip)/.test(entry.phrase)) return false;
      // ("drop the profiles actually no hang on ..."; "sorry no wait, we do need them": a "no" that answers or corrects.)
      if (entry.phrase === 'no' && ['wait', 'sorry', 'hang', 'actually', 'scratch', 'forget', 'i', 'we', 'let', 'lets'].includes(clause.words[index + 1] ?? '')) return false;
      // "Drop someone a note" asks for the note ("Drop the company secretary a short note about the overdue accounts"); "ignore the bit about ..." takes
      // back a part of the message ("Ignore the bit about the port"; "Ignore that last bit of the email about the port authority"); and a "No" with a
      // capital before another capital, inside a piece, starts a name ("Track the No Kings protests in Chicago").
      if (entry.phrase === 'drop' && /^(?:[a-z0-9]+ ){1,3}an? (?:quick |short |brief |little )?(?:note|line|message|email|mail|text|reminder|word)\b/.test(clause.words.slice(index + 1, index + 9).join(' '))) return false;
      if (/^(disregard|ignore|forget|scratch)/.test(entry.phrase)) {
        let at = index + entry.words.length;
        while (at < index + entry.words.length + 3 && ['the', 'that', 'this', 'my', 'your', 'our', 'last', 'first', 'earlier', 'previous', 'other', 'second', 'final', 'little'].includes(clause.words[at] ?? '')) at += 1;
        // (Only a part of the message it points at: "that last bit of the email", "the bit at the bottom"; "ignore the bit about the vessel seizures" still
        // leaves them out.)
        const located = clause.words.slice(index + entry.words.length, at).some(word => ['last', 'first', 'earlier', 'previous', 'other', 'second', 'final'].includes(word))
          || /^(?:(?:at|near) the (?:bottom|top|end|start)|above|below|i (?:wrote|sent|added|mentioned)|of (?:the|my|your|our|this|that) (?:brief|email|e mail|mail|message|note|notes|list|request|instructions|text|memo|draft|doc|document|thread|tasking))\b/.test(clause.words.slice(at + 1, at + 6).join(' '));
        if (located && ['bit', 'bits', 'part', 'parts', 'paragraph', 'paragraphs', 'line', 'lines', 'sentence', 'point'].includes(clause.words[at] ?? '')
          && ['about', 'on', 'regarding', 'at', 'of', 'in', 'where', 'that', 'which', 'above', 'below', 're', 'i'].includes(clause.words[at + 1] ?? '')) return false;
      }
      if (['no', 'not'].includes(entry.phrase) && index > 0 && !clause.opens[index] && !clause.caseless && clause.capitals[index] && clause.capitals[index + 1]
        && clause.words[index + 1] !== 'i' && clause.capitals.filter(Boolean).length * 2 < clause.capitals.length
        && (DETERMINERS.has(words[index - 1] ?? '') || Boolean(clause.possessives?.[index - 1])) && (() => {
          for (let at = index + 1; at < words.length && clause.capitals[at]; at += 1) if (phrasesAt(words, at, clause).some(entry => entry.kind === 'cue')) return false;
          return true;
        })()) return false;
      // A guess, an open question or a choice left to the reader is no request ("probably don't need the regional economic outlook? not
      // sure"; "maybe skip the think-tank stuff?"; "Probably no need for the regulatory angle? TBC"), unless the question asks politely
      // ("can you skip the news?"; "could we not do the flight tracking?").
      if (clause.words.slice(Math.max(pieceStarts[index], index - 4), index).some(word => HEDGES.has(word) || ['maybe', 'might', 'possibly', 'perhaps', 'likely'].includes(word))) return false;
      // (Only the piece that asks: "Minus the political noise, what do we know about the port concession?" still leaves the noise out.)
      if (clause.question && !politeAsk && !['can we not', 'could we not'].includes(entry.phrase)
        && (pieceEnds[index] >= words.length || QUESTION_OPENERS.has(clause.words[pieceStarts[index]] ?? ''))
        && !/\b(?:can|could|would|will) (?:you|u|we)\b|\bwould you mind\b|\bwould it be possible\b|\bis it possible\b|\bwould you be able\b|\bwhy don t we\b|\bshall we\b/.test(clause.words.slice(pieceStarts[index], index + entry.words.length).join(' '))) return false;
      // (Only the nearest instruction before it, in a run-on: "we definitely don't need a live news feed on them ... and um the export price data
      // maybe we don't need that either not sure".)
      if (unsure && !laterHedged(index + entry.words.length)) return false;
      // A suggestion of one's own, not yet the client's decision ("my suggestion, not the client's – skip the AIS data, it's noisy and expensive").
      // (Not one that drops what was one's own idea: "to be fair the deepfake angle was my idea, but let's drop it".)
      if (suggestionOnly()) return false;
      // An instruction reported from before that the text then takes back ("last week I said the client wanted no crypto tracing. They've
      // changed their mind"; "You said 'drop the port data' last week — that's reversed now"; "disregard yesterday's note asking you to
      // drop the bank-account tracing; the client wants it back").
      // (Or under a label that says so: "> Original: 'leave out the port authority data'" ⏎ "> Correction (Hamdan, 10:42): ...".)
      // (Not the correction itself: "I said keep the police and criminal records, I meant skip them".)
      const reportAt = Math.max(0, index - 10) + clause.words.slice(Math.max(0, index - 10), index).map(word => EARLIER_REPORTS.has(word)).lastIndexOf(true);
      const correcting = reportAt >= Math.max(0, index - 10) && clause.words.slice(reportAt + 1, index).some(word => ['meant', 'instead', 'actually', 'rather', 'corrected', 'now'].includes(word));
      if (superseded && !correcting && (clause.words.slice(Math.max(0, index - 10), index).some(word => EARLIER_REPORTS.has(word))
        || (clause.afterColon && clauseIndex > 0 && all[clauseIndex - 1].sentence === clause.sentence && all[clauseIndex - 1].words.length <= 4
          && all[clauseIndex - 1].words.some(word => EARLIER_REPORTS.has(word))))) return false;
      if (index === 0 && clause.bullet && neverLabel && UNDOING.has(clause.words[0] ?? '')) return false;
      if (entry.phrase === 'not to' && !relayedNotTo(index)) return false;
      // A limit on how far to go is no exclusion: "Don't go beyond the first page of search results"; "never dig deeper than the 2019 filings".
      if (entry.verbs && ['go', 'look', 'dig', 'search', 'read', 'scroll', 'reach'].includes(clause.words[index + entry.words.length] ?? '')
        && ['beyond', 'past', 'further', 'deeper', 'more', 'farther'].includes(clause.words[index + entry.words.length + 1] ?? '')) return false;
      // (Nor one on how much to do: "let's not go overboard on the directors' profiles, two lines each is plenty"; "don't go too deep into the
      // politics"; "don't overdo the media section".)
      {
        const verb = clause.words[index + entry.words.length] ?? '';
        const next = clause.words[index + entry.words.length + 1] ?? '';
        const third = clause.words[index + entry.words.length + 2] ?? '';
        if (entry.verbs && ((verb === 'go' && (['overboard', 'crazy', 'nuts', 'mad', 'wild', 'overkill'].includes(next) || (next === 'all' && third === 'out')
          || (next === 'too' && ['far', 'deep', 'heavy', 'big', 'much', 'long'].includes(third)) || (next === 'to' && third === 'town')))
          || ['overdo', 'overdoing', 'overcook', 'overthink'].includes(verb))) return false;
      }
      // "Set aside" and "put aside" leave out what they name ("please set aside police sources entirely"), not time or money set aside ("set
      // aside two hours for the call"; "set aside budget for the drone footage").
      if ((entry.phrase === 'set aside' || entry.phrase === 'put aside') && (/^\d/.test(after) || ['time', 'budget', 'money', 'funds', 'fund', 'cash', 'hours', 'hour', 'days', 'day',
        'a', 'an', 'some', 'enough', 'room', 'space', 'resources', 'differences', 'concerns', 'doubts', 'feelings', 'politics'].includes(after))) return false;
      // A wish reported in the subjunctive: "the client asked that we not do any fact-checking of the claims", before a verb of the work.
      if (entry.phrase === 'that we not' || entry.phrase === 'that you not') {
        const verb = words[index + entry.words.length] ?? '';
        let at = index - 1;
        while (at > 0 && ['explicitly', 'specifically', 'expressly', 'firmly', 'strongly', 'also', 'just'].includes(clause.words[at])) at -= 1;
        if (!(DUMMY_VERBS.has(verb) || COLLECTION_VERBS.has(verb) || INSTRUCTIONS.has(verb) || ['make', 'spend', 'waste'].includes(verb))
          || !([...NOT_TO_FRAMES, 'insisted', 'insists', 'insist', 'stipulated', 'stipulates', 'specified', 'specifies'].includes(clause.words[at] ?? '') && taskerReports(clause.words, words, at, clause.opens, clause.asides))) return false;
      }
      // ("Nothing on the Telegram channels we track", as a line of a list of findings: see findingRun.)
      if (/^nothing\b/.test(entry.phrase) && index === 0 && findingRun()) return false;
      // Permission, not a request ("Fine if you need to ignore the paywalled journals"; "feel free to skip the forums").
      if (clause.words.slice(Math.max(0, index - 6), index).some((word, offset, lead) => (['fine', 'ok', 'okay', 'alright'].includes(word) && lead[offset + 1] === 'if')
        || (word === 'free' && lead[offset + 1] === 'to'))) return false;
      // A finding after a label of results ("Initial screening: no sanctions hits, no PEP matches").
      // (Not a decision written under it: "Status: no live feed needed; no bank account work required".) A result that came back clean has
      // findings after it too ("the registry search came back clean — no shell companies, no undisclosed directors").
      if (entry.phrase === 'no' && (resultsClause || cleanResult(index)) && !words.slice(index + 1, pieceEnds[index]).some(word => NEGATION_ENDS.has(word))) return false;
      // "Not fussed about", "not bothered about", "not after" and "not looking at" exclude only as the team's own stance ("we're not
      // bothered about profiles of individual distributors"; "Not fussed about the news feed either"; "I'm not after the human trafficking
      // angle"; "We are not looking at the political side"), not someone else's ("the minister is not bothered about the sanctions").
      // (So do "not bothering with" and "needn't bother with": "we ain't bothering with the forums", not "They're not bothering with the sanctions
      // regime, as far as we can tell".)
      if (/^not (fussed|bothered|bothering|after|looking)/.test(entry.phrase) && !opens(index) && !(['m', 're', 'am', 'are', 'is', 's', 'were', 'was'].includes(clause.words[index - 1] ?? '')
        && (['we', 'i'].includes(clause.words[index - 2] ?? '') || isTasker(clause.words[index - 2] ?? '', words[index - 2] ?? '', clause.words[index - 3] ?? '')))) return false;
      // (A helper the requester sends word to is the requester's: "Can you let the Bucharest subcontractor know they needn't bother with the stock market
      // angle".)
      if (/^(?:needn'?t|need not) bother/.test(entry.phrase) && !opens(index) && !['we', 'i', 'you', 'u'].includes(clause.words[index - 1] ?? '')
        && !isTasker(clause.words[index - 1] ?? '', words[index - 1] ?? '', clause.words[index - 2] ?? '')
        && !(['they', 'he', 'she'].includes(clause.words[index - 1] ?? '') && clause.words.slice(0, index - 1).some(word => ['know', 'tell', 'remind', 'inform', 'advise', 'warn'].includes(word)))) return false;
      // "Not interested in" and "isn't interested in" exclude only as the team's or the client's stance ("Not interested in the share price"; "I'm honestly
      // not interested in the daily news churn"; "the client isn't interested in the propaganda side"; "she isn't interested in it" of the client named
      // before), not someone else's ("The minister is not interested in the sanctions regime"; "Their CEO isn't interested in the share price").
      // (So does a learner's "not needing": "We are not needing the shareholder datas of Huaxin".)
      if (/^(?:(?:not|isn'?t|aren'?t) interested|not needing)\b/.test(entry.phrase) && !opens(index)) {
        let subject = index - 1;
        while (subject > 0 && ['m', 're', 'am', 'are', 'is', 's', 'really', 'honestly', 'frankly', 'just', 'simply', 'actually', 'also', 'still', 'even', 'particularly',
          'genuinely', 'definitely', 'certainly'].includes(clause.words[subject])) subject -= 1;
        const speaker = clause.words[subject] ?? '';
        if (!(['we', 'i'].includes(speaker) || isTasker(speaker, words[subject] ?? '', clause.words[subject - 1] ?? '')
          || (['he', 'she', 'they'].includes(speaker) && (thisTask(index) || antecedentTasker(subject))))) return false;
      }
      // ("Analysts agree we're not looking at a coup in Panama": an assessment of what may happen, not a scope.)
      if (/^not looking/.test(entry.phrase) && ['a', 'an', 'another', 'any'].includes(after) && EVENT_NOUNS.has(clause.words[index + entry.words.length + 1] ?? '')) return false;
      // ("Deliver it not after Friday": a time.)
      if (entry.phrase === 'not after' && (/^\d/.test(after) || TIME_WORDS.has(after) || MONTHS.has(after) || ['noon', 'midnight', 'lunch', 'close'].includes(after)
        || (after === 'the' && (/^\d/.test(words[index + 3] ?? '') || ['end', 'close', 'deadline', 'weekend'].includes(words[index + 3] ?? ''))))) return false;
      // "Let's not bother with" asks; "they did not bother with ..." describes.
      if (/^not bother\b/.test(entry.phrase) && !opens(index) && !['let', 'lets'].includes(prior) && !(prior === 'us' && clause.words[index - 2] === 'let')
        && !(['ll', 'will', 'shall', 'should', 'can'].includes(prior) && ['we', 'i'].includes(clause.words[index - 2] ?? ''))) return false;
      // "Doesn't want", "does not need" and "won't need" exclude only with the team or the client as their subject ("Client doesn't want any
      // social media in this one"; "We won't need the vessel tracks after all"), not "the company doesn't want publicity".
      // (A contract's "will not" has its own subjects: see CONTRACT_SUBJECTS.)
      if (/^(doesnt|doesn|does|wont|won|will)\b/.test(entry.phrase) && !entry.contract) {
        let subject = index - 1;
        while (subject > 0 && ['really', 'just', 'actually', 'explicitly', 'specifically', 'definitely', 'certainly', 'probably', 'now', 'also'].includes(clause.words[subject])) subject -= 1;
        const speaker = clause.words[subject] ?? '';
        // The client may stand a few words back, before what it is the client of or an aside ("client on the Almaty arms broker job doesnt
        // want ..."; "the Karachi client (CEO voice-clone scam) doesnt want ..."), or name the label ("Client preference: doesn't want ...").
        const relayed = clause.words.slice(Math.max(0, index - 10), index).some((word, offset, lead) => isTasker(word, stem(word), lead[offset - 1] ?? 'the')
          && !lead.slice(offset + 1).some(next => SUBJECTS.has(next) || REPORTING.has(next) || CLAUSE_VERBS.has(next)))
          || (index === 0 && clause.afterColon && clauseIndex > 0 && colonNext(clauseIndex - 1) && all[clauseIndex - 1].words.some((word, at, list) => isTasker(word, wordsOf[clauseIndex - 1][at] ?? word, list[at - 1] ?? 'the')));
        // "Won't need" with no subject at all is the team's ("Won't need the vessel tracks after all"; "we have the registry pull and won't
        // need the court records"); "doesn't want" with none describes someone named before.
        const elliptic = !/^does/.test(entry.phrase) && (clause.words.slice(0, index).every(word => FILLERS.has(word) || ['really', 'actually', 'probably', 'definitely',
          'certainly', 'ok', 'okay', 'right', 'honestly', 'frankly', 'anyway', 'also'].includes(word))
          || (words[index - 1] === 'and' && ['we', 'i'].includes(clause.words[0] ?? '') && !clause.words.slice(1, index - 1).some(word => SUBJECTS.has(word))));
        // ("He has known them for thirty years and does not want them profiled": after "and", the client named before.)
        const andRelayed = words[index - 1] === 'and' && ['he', 'she', 'they'].includes(clause.words[0] ?? '') && !clause.words.slice(1, index - 1).some(word => SUBJECTS.has(word))
          && (thisTask(index) || antecedentTasker(0));
        // ("Our review of Daehan Marine Fittings does not need a social media sweep": the product itself.)
        let lead = 0;
        while (lead < index && FILLERS.has(words[lead])) lead += 1;
        const product = ['our', 'this', 'the', 'your'].includes(clause.words[lead] ?? '') && (DELIVERABLES.has(words[lead + 1] ?? '') || OUT_OF_PLACES.has(words[lead + 1] ?? ''))
          && !clause.words.slice(lead + 2, index).some(word => SUBJECTS.has(word) || CLAUSE_VERBS.has(word));
        if (!(['we', 'i', 'you'].includes(speaker) && !/^does/.test(entry.phrase)) && !elliptic && !product && !andRelayed
          && !isTasker(speaker, words[subject] ?? '', clause.words[subject - 1] ?? '') && !relayed
          && !(['he', 'she', 'they'].includes(speaker) && (thisTask(index) || antecedentTasker(subject)))) return false;
      }
      // "I'd rather you didn't use social media" and "the client would prefer we didn't": the team's or the client's wish.
      // (The client may stand a few words back, before an aside: "Ana and Gil (our partners on this) would rather we didn't include police
      // sources".)
      // "Not asking you to" excludes only as the team's or the client's word ("We are not asking you to verify that claim"; "the client isn't asking us
      // to map the subsidiaries"), not someone else's.
      if (/^not asking (?:you|us) to$/.test(entry.phrase)) {
        let subject = index - 1;
        while (subject > 0 && ['are', 'is', 'm', 're', 'am', 'isn', 't', 'aren', 'really', 'definitely', 'specifically', 'explicitly'].includes(clause.words[subject])) subject -= 1;
        if (!(['we', 'i', 'they'].includes(clause.words[subject] ?? '') || isTasker(clause.words[subject] ?? '', words[subject] ?? '', clause.words[subject - 1] ?? ''))) return false;
      }
      // "Decided against" and "opted against" exclude only as the team's or the client's decision ("We decided against the ongoing news monitor"),
      // not "the court decided against the plaintiff".
      if (/^(?:decided|decide|opted) against$/.test(entry.phrase)) {
        let subject = index - 1;
        // (Past an aside between commas too: "The client has, admittedly after some hesitation, decided against any commodity price forecasting".)
        for (let hops = 0; hops < 2 && subject > 0 && clause.opens[subject + 1] && pieceStarts[subject] > 0 && subject - pieceStarts[subject] <= 8; hops += 1) subject = pieceStarts[subject] - 1;
        while (subject > 0 && ['have', 've', 'has', 'had', 'just', 'now', 'finally', 'also', 'since', 'already', 'ultimately', 'eventually', 'both'].includes(clause.words[subject])) subject -= 1;
        if (!(['we', 'i'].includes(clause.words[subject] ?? '') || isTasker(clause.words[subject] ?? '', words[subject] ?? '', clause.words[subject - 1] ?? ''))) return false;
      }
      if (/^(rather|prefer) (?:(?:you|we) (?:did|left|omitted|skipped|dropped|excluded)|not)/.test(entry.phrase) && !opens(index) && !(['d', 'would', 'ld'].includes(prior) && (['i', 'we'].includes(clause.words[index - 2] ?? '')
        || isTasker(clause.words[index - 2] ?? '', words[index - 2] ?? '', clause.words[index - 3] ?? '')
        || clause.words.slice(Math.max(0, index - 10), index - 1).some((word, offset, lead) => isTasker(word, stem(word), lead[offset - 1] ?? 'the')
          && !lead.slice(offset + 1).some(next => SUBJECTS.has(next) || REPORTING.has(next)))))) return false;
      // ("It's a hard pass on social media"; "we'll take a hard pass on X"; not "the city council took a hard pass on the academic study".)
      if (entry.phrase === 'hard pass on' && !opens(index) && !FILLERS.has(words[index - 1] ?? '')
        && !(prior === 'a' && ['s', 'it', 'its', 'that', 'thats', 'take', 'taking', 'give', 'm', 're', 'll', 'a'].includes(clause.words[index - 2] ?? ''))) return false;
      // "Pass on" declines as the team's choice ("I'll pass on the company records"; "we'll pass on any live monitoring"), not when it hands
      // something on ("pass on the bank records to legal") or someone else declines ("the board passed on the deal").
      // "Passing on" declines only as the team's present choice ("Passing on the shipping data this time"; "we're passing on social media"),
      // and neither hands anything on ("passing on the vessel data to ops now").
      if ((entry.phrase === 'pass on' && !(opens(index) || ['we', 'i', 'let'].includes(prior) || (['ll', 'will', 'shall', 'd', 'would', 'can'].includes(prior) && ['we', 'i'].includes(clause.words[index - 2] ?? ''))))
        || (entry.phrase === 'passing on' && !(opens(index) || FILLERS.has(words[index - 1] ?? '') || (['re', 'm', 'are', 'am'].includes(prior) && ['we', 'i'].includes(clause.words[index - 2] ?? ''))))) return false;
      // "Not doing" declines as the team's present plan ("we are not doing the dark web sweep"; "Not doing the forums this round"), not "the
      // company is not doing well".
      // ("For now the client is not wanting the geopolitical outlook in this report": the team's or the client's wish, as a learner may write it.)
      if (entry.phrase === 'not wanting' && !(opens(index) || (['re', 'm', 'are', 'am', 'is', 's'].includes(prior) && (['we', 'i'].includes(clause.words[index - 2] ?? '')
        || isTasker(clause.words[index - 2] ?? '', words[index - 2] ?? '', clause.words[index - 3] ?? ''))))) return false;
      if (['not doing', 'not covering', 'not pursuing'].includes(entry.phrase) && !(opens(index) || FILLERS.has(words[index - 1] ?? '') || (['re', 'm', 'are', 'am'].includes(prior) && ['we', 'i'].includes(clause.words[index - 2] ?? ''))
        || (['re', 'm', 'are', 'am'].includes(clause.words[index - 2] ?? '') && ['just', 'definitely', 'also', 'still', 'really'].includes(prior) && ['we', 'i'].includes(clause.words[index - 3] ?? '')))) return false;
      // "Not include" without its auxiliary, as a request ("please not include the credibility analysis"; "you not include the information of
      // social media"), not "the filing does not include the annex".
      if (entry.phrase === 'not include' && !(opens(index) || ['please', 'pls', 'plz', 'kindly', 'you', 'we', 'to', 'i', 'u'].includes(prior))) return false;
      // "Can we not do the flight tracking?": a request in a question's form, before a verb of the work.
      if ((entry.phrase === 'can we not' || entry.phrase === 'could we not') && !(opens(index) && (DUMMY_VERBS.has(after) || COLLECTION_VERBS.has(after) || INSTRUCTIONS.has(stem(after))))) return false;
      // A polite request: "could you please not verify whether the chats are authentic?"; "would you kindly not prepare the daily news feed?";
      // "would it be possible to not make any profiles?"; "would you mind skipping the port side?". Only after its polite frame, and "not" only
      // before a verb of the work.
      if (POLITE_NEGATIONS.has(entry.phrase)) {
        const lead = clause.words.slice(Math.max(0, index - 5), index).join(' ');
        const framed = entry.phrase.startsWith('mind ') ? /(?:^| )(?:would|do) you(?: please| kindly)?$/.test(lead)
          : entry.phrase === 'you not' ? /(?:^| )(?:can|could|would|will)$/.test(lead)
          : entry.phrase.startsWith('possible ') ? /(?:^| )(?:would|is) it(?: be)?$/.test(lead)
          : /(?:^| )(?:can|could|would|will) you$/.test(lead);
        const verb = words[index + entry.words.length] ?? '';
        if (!framed || (/\bnot(?: to)?$/.test(entry.phrase) && !(DUMMY_VERBS.has(verb) || COLLECTION_VERBS.has(verb) || INSTRUCTIONS.has(verb) || ['make', 'spend', 'waste'].includes(verb)))) return false;
      }
      // German "keine" ("Bitte keine Telegram und keine Foren"): a request only right before what it names, where a phrase opens or after
      // "bitte" or "und".
      if (['keine', 'kein', 'keinen'].includes(entry.phrase) && !(opens(index) || ['bitte', 'und', 'oder'].includes(prior))) return false;
      // French and Spanish "ni ... ni" ("ne regardez ni la presse locale ni les forums"): written in small letters, right before an article.
      if (entry.phrase === 'ni' && (clause.capitals[index] || !['la', 'le', 'les', 'l', 'el', 'los', 'las', 'lo', 'un', 'une', 'des', 'del', 'al', 'una', 'uno'].includes(after))) return false;
      // "Nothing on", "nothing about" and "nothing from" ask only as a request, not as a finding: not under a label of results or after
      // something done ("Checked the archives — nothing on the vessel"), nor before a verb of its own ("nothing about the bank run has
      // surfaced"; "nothing on the strait yet").
      if (entry.phrase.startsWith('nothing ') || /^not (?:a |one |even a )(?:single )?(?:word|line|sentence|mention) /.test(entry.phrase)) {
        const earlier = [...(clauseIndex > 0 && all[clauseIndex - 1].sentence === clause.sentence ? all[clauseIndex - 1].words : []), ...clause.words.slice(0, index)];
        // (Nor as the reason for a request after it: "Nothing on the registry matches the vessel name, so check the AIS history".)
        const reason = clause.words.slice(pieceEnds[index] ?? words.length).some((word, offset, rest) => ['so', 'therefore', 'hence', 'thus'].includes(word) && offset <= 1);
        // (A verb that passes the request on is no search: "our managing partner relayed the client's instruction verbatim: 'Nothing about ...'".)
        if (resultsClause || cleanResult(index) || reason || earlier.some(word => SEARCHED.has(word) || (/^[a-z]{3,}ed$/.test(word) && !REQUESTED.has(word) && !['need', 'needed'].includes(word)
          && !['relayed', 'forwarded', 'passed', 'quoted', 'emailed', 'texted', 'messaged', 'repeated', 'confirmed', 'clarified', 'added', 'noted', 'specified', 'stated', 'stressed',
            'reiterated', 'underlined', 'insisted', 'instructed', 'asked', 'requested', 'wanted', 'mentioned'].includes(word)))
          || clause.words.slice(index + entry.words.length, pieceEnds[index] ?? words.length).some((word, offset, rest) => (CLAUSE_VERBS.has(word) && word !== 'will' && !thinkTank(rest, offset)
            // ("nothing whatsoever on the troop build-up": a compound, not a verb.)
            && !clause.hyphens?.[index + entry.words.length + offset - 1] && !clause.hyphens?.[index + entry.words.length + offset]
            // ("Nothing on the political-risk side is needed": what is asked, after its copula.)
            && !(['is', 'are'].includes(word) && ['needed', 'required', 'necessary', 'wanted'].includes(rest[offset + 1] ?? '')))
            || FINDING_WORDS.has(word))) return false;
      }
      if ((entry.phrase === 'pass on' || entry.phrase === 'passing on')
        && clause.words.slice(index + 2, Math.min(pieceEnds[index] ?? words.length, index + 14)).some((word, offset, rest) => word === 'to' && (RECIPIENTS.has(rest[offset + 1] ?? '')
          || DETERMINERS.has(rest[offset + 1] ?? '') || isTasker(rest[offset + 1] ?? '', stem(rest[offset + 1] ?? ''), 'our') || Boolean(clause.capitals[index + 2 + offset + 1])))) return false;
      // "Cut", "cut out", "take out", "strip out" and "kill" exclude only a part of the product, after a determiner ("cut the section on
      // regional political dynamics"; "take out the airline executive bios"), not "cut ties", "take out the names of the junior staff",
      // "cut the transaction data by counterparty" or "cut the bank section to key figures", which shortens it.
      // (So do "cancel", "cease", "wind down" and "unsubscribe from": "Cancel the standing forum sweep", not "cancel the call".)
      if (['cut', 'cut out', 'take out', 'strip out', 'kill', 'bin', 'strike', 'axe', 'scratch', 'shelve', 'park', 'descope', 'switch off', 'turn off', 'cancel', 'cease',
        'wind down', 'unsubscribe from', 'unsubscribe us from', 'unsubscribe me from', "we're cutting", 'we are cutting', "we're scrapping", 'we are scrapping',
        "we're ditching", 'we are ditching'].includes(entry.phrase)) {
        // (Read over its whole piece, so a long object does not push "down to the key figures" out of sight. What is cut "from" the product
        // need not be a section: "cut the police data from the Cúcuta aid report".)
        const object = clause.words.slice(index + entry.words.length, Math.min(pieceEnds[index] ?? words.length, index + entry.words.length + 2 * LOOKAROUND));
        // (A part named after "and" heads the whole list: "strike the aircraft and flight-history work".)
        const firstStop = object.findIndex(word => ['of', 'on', 'about', 'from', 'and', 'or', 'before', 'so', 'for', 'in'].includes(word));
        const lastStop = object.findIndex(word => ['of', 'on', 'about', 'from', 'before', 'so', 'for', 'in'].includes(word));
        const stops = firstStop >= 0 && ['and', 'or'].includes(object[firstStop]) && object.slice(firstStop + 1, lastStop < 0 ? object.length : lastStop).some(word => SECTION_NOUNS.has(word) || word === 'work')
          ? lastStop : firstStop;
        const fromProduct = object.some((word, offset) => word === 'from' && object.slice(offset + 1, offset + 6).some(next => DELIVERABLES.has(stem(next)) || OUT_OF_PLACES.has(stem(next))));
        // (A piece of the work or of data counts as a part of the product: "Kill the forum sweep"; "Cut the registry filings for the military
        // contractors". "Strike" only takes a part of a text: "strike the port" is a raid.)
        // ("Please strike the aircraft and flight-history work": the work itself is a part of it too.)
        // (A module or a tab of the product is switched off whole: "switch off the Open Web module"; "turn off Realtime Monitoring".)
        const switching = ['switch off', 'turn off'].includes(entry.phrase);
        const part = (word: string) => SECTION_NOUNS.has(word) || word === 'work' || (entry.phrase !== 'strike' && (WORK_HEADS.has(word) || DATA_WORDS.has(word)))
          || (switching && UI_PARTS.has(word));
        // (Or by its name, which a capital marks: "switch off Open Web"; "turn off the Realtime Monitoring".)
        const capitalObject = switching && Boolean(clause.capitals[index + entry.words.length] || (DETERMINERS.has(after) && clause.capitals[index + entry.words.length + 1]));
        // ("Social media for a cement plant is useless, cut it": a pronoun for what came before; see anaphor.)
        const pronoun = ANAPHOR_PRONOUNS.has(after) && !['strike', 'scratch', 'park'].includes(entry.phrase) && (index + entry.words.length + 1 >= words.length || Boolean(clause.opens[index + entry.words.length + 1]));
        if (pronoun) { /* admitted as far as this rule goes */ }
        else if ((!DETERMINERS.has(after) && !QUANTIFIERS.has(after) && !capitalObject) || (!object.slice(0, stops < 0 ? object.length : stops).some(part) && !fromProduct && !capitalObject)
          || object.some((word, offset) => ['by', 'into', 'per', 'up', 'down', 'back', 'half', 'short', 'shorter'].includes(word) || QUALITY_WORDS.has(word)
            || (word === 'to' && !TO_PURPOSE.has(object[offset + 1] ?? '') && !INSTRUCTIONS.has(stem(object[offset + 1] ?? '')) && !COLLECTION_VERBS.has(object[offset + 1] ?? ''))
            || (word === 'from' && entry.phrase !== 'cut' && !fromProduct))) return false;
      }
      // What a negation names is moved elsewhere in the product rather than left out ("take out the bank section, it belongs in the
      // annex"; "drop the bank section from the exec summary and move it to the annex").
      if (!entry.narrowing && relocates(index + entry.words.length)) return false;
      // What is replaced by a new one is not left out ("Scrap the old vessel tracker and build a new one"; "we're ditching the old feed for a better one").
      if (!entry.narrowing && / (?:and|to) (?:build|building|create|creating|set up|setting up|start|starting|make|making|get|getting|use|using|write|writing|draft|drafting|design|designing) (?:a|an) (?:new|fresh|better|different|proper|simpler|shorter|cleaner) ones? |\bfor (?:a|an) (?:new|fresh|better|different|proper|simpler|cleaner) ones? /
        .test(` ${clause.words.slice(index, Math.min(words.length, index + 20)).join(' ')} `)) return false;
      // "Avoid" keeps the client from a harm, not from a kind of material ("help the client avoid sanctions breaches by screening all 40
      // suppliers"; "avoid any exposure to sanctioned Russian banks"), and a negation of doubt settles a question ("remove all doubt on
      // who controls the firm").
      if (/^(avoid|steer clear|stay away)/.test(entry.phrase) && RISK_HEADS.has(objectHead(index + entry.words.length - 1))) return false;
      if (DOUBT_WORDS.has(objectHead(index + entry.words.length - 1))) return false;
      // A line of thought with what it holds is no kind of source either ("ignore the rumours about a navy escort"; "ignore the claim that
      // they came via Lhasa"; "ditch the idea that the cartel runs the port").
      if (clause.words.slice(index + entry.words.length, index + entry.words.length + 3).some((word, offset) => IDEAS.has(word)
        && ['that', 'of', 'about'].includes(clause.words[index + entry.words.length + offset + 1] ?? ''))) return false;
      // "No need to translate the Russian-language filings" and "don't need to summarise the police report" waive a way of handling the
      // material, not the material ("no need to rush the bank records, Friday is fine").
      if (entry.verbs) {
        let verb = index + entry.words.length;
        while (verb < Math.min(words.length, index + entry.words.length + 4) && ['need', 'needs', 'have', 'to', 'bother', 'really', 'necessarily', 'even'].includes(clause.words[verb])) verb += 1;
        // ("Don't send me any more news alerts" still leaves the news out: it is what the team is sent.)
        if ((processVerb(clause.words[verb] ?? '') || processVerb(words[verb] ?? '')) && !(['send', 'sending', 'email', 'emailing', 'forward', 'forwarding', 'mail'].includes(clause.words[verb] ?? '')
          && ['me', 'us', 'over', 'any', 'more'].includes(clause.words[verb + 1] ?? ''))) return false;
        // ("No need to touch the social media section": a part of the report stays as it is.)
        if (EDIT_VERBS.has(clause.words[verb] ?? '') && EDITED_PARTS.has(objectHead(verb))) return false;
      }
      // "Without the company's annual return we can't confirm the UBO": what it names is needed.
      if ((entry.phrase === 'without' || entry.phrase === 'w/o') && (necessity(index) || negatedBefore(index))) return false;
      // "Not fussed about" and "not bothered about" before "whether" or "which" say either will do ("not fussed about whether the
      // funding came through crypto or bank wires").
      if (/^not (fussed|bothered)/.test(entry.phrase) && (['whether', 'if', 'which', 'how', 'who', 'what', 'where', 'when'].includes(after) || ['were', 'was'].includes(clause.words[index - 1] ?? '')
        || clause.words.slice(index + entry.words.length, index + entry.words.length + 3).some(word => ['cost', 'costs', 'price', 'prices', 'budget', 'money', 'fee', 'fees', 'expense', 'speed', 'timing', 'format', 'length', 'deadline'].includes(word) && !startsPhrase(index + entry.words.length + 1)))) return false;
      // Someone else's words: a quoted statement, or what follows a label that names one ("Translate the communique: do not
      // travel to the border region").
      if (quotedClause || quotedAt(index)) return false;
      const previous = clause.words[index - 1] ?? '';
      // A negation of a limit lifts it, and what follows is asked for ("remove the restriction on social media"; "forget the cap on
      // news sources"; "no limit on sources").
      if (!entry.narrowing && liftsLimit(index + entry.words.length)) return false;
      // A form the stemmer changed ("ignores", "avoids") describes someone else, unless the scope speaks ("the scope excludes"). A
      // phrase written that way is read as written ("sans").
      // ("The engagement excludes any deepfake, bot or inauthentic-activity analysis": the engagement's own terms.)
      if (clause.tokens[index] !== clause.words[index] && clause.words[index] !== entry.phrase.split(' ')[0]
        && !before(index, 3).some(word => SCOPE_WORDS.has(word)) && !(entry.phrase === 'exclude' && ['engagement', 'services', 'retainer', 'workplan'].includes(prior))) return false;
      // "Omitting", "leaving out", "leaving aside" and "setting aside" ask only after a comma in a request, where they say how to
      // carry it out ("compile the vessel incident reports, omitting regional political commentary"), not where they describe
      // ("shell companies omitting the beneficial owner from their filings").
      // (And after a polite "would you mind": "would you mind leaving out the financial modelling?")
      const mindFrame = /(?:^| )(?:would|do) you (?:please |kindly )?mind$/.test(clause.words.slice(Math.max(0, index - 5), index).join(' '));
      if (['omitting', 'leaving out', 'leaving aside', 'setting aside'].includes(entry.phrase) && !(index > 0 && clause.opens[index] && imperative) && !mindFrame) return false;
      // ("Our client has asked that the review exclude any disinformation or narrative analysis": what the client asks the product to leave out.)
      const productAsked = index >= 4 && (DELIVERABLES.has(stem(clause.words[index - 1] ?? '')) || OUT_OF_PLACES.has(stem(clause.words[index - 1] ?? '')))
        && ['the', 'our', 'this', 'your'].includes(clause.words[index - 2] ?? '') && clause.words[index - 3] === 'that'
        && ['asked', 'asks', 'requested', 'requests', 'insisted', 'insists', 'specified', 'required', 'stipulated', 'instructed', 'demanded'].includes(clause.words[index - 4] ?? '')
        && taskerReports(clause.words, words, index - 4, clause.opens, clause.asides);
      if (entry.led && !opens(index) && !before(index, 3).some(word => FRAMES.has(word)) && !productAsked
        // ("The client confirmed that they don't want any crypto tracing": "that" after the verb that relays the client's wish is no relative.)
        && ((DESCRIPTIVE.has(words[index - 1]) && !relayedSubject(index)) || (!ADDRESSEES.has(words[index - 1]) && before(index, 3).some(word => RELATIVES.has(word))
          && !(['they', 'he', 'she'].includes(words[index - 1] ?? '') && words[index - 2] === 'that' && relayedSubject(index))))) return false;
      // A negation verb after "does" or "did" is asked about ("which subsidiaries does the annual report exclude"), and one after
      // a modal describes unless the team or its product is the subject ("the cartel could skip the inspections"; "we can
      // skip the news").
      // (In its own piece: not "since counsel did the KYB, and to skip any arrest records".)
      if (entry.led && !entry.verbs && clause.words.slice(Math.max(pieceStarts[index] ?? 0, index - 6), index).some(word => word === 'does' || word === 'did')) return false;
      if (entry.led && !entry.verbs && MODALS.has(previous) && !MODAL_SUBJECTS.has(words[index - 2] ?? '')) return false;
      // One after "whether", "if" or "why" in the same piece is asked about ("track whether tankers steer clear of Iranian ports"),
      // and one after a purpose's "to" describes ("the networks the IRGC uses to avoid sanctions"; "tankers that loiter offshore to
      // avoid port inspections"), unless a request frames it ("remember to skip the blogs"; "ask the team to avoid Telegram").
      if (entry.led && !entry.verbs && !opens(index) && asking(index)) return false;
      // One after a question word in the same piece is part of what is asked about ("identify which ministries routinely ignore the
      // procurement law"; "explain how tankers avoid sanctions").
      if (entry.led && !entry.verbs && !opensInstruction(index) && askingWh(index)) return false;
      // "Why don't the sanctions bite?", "how come they don't ...": a question about the world.
      if (entry.verbs && (previous === 'why' || (previous === 'come' && clause.words[index - 2] === 'how'))) return false;
      // "Do not" after a noun phrase of its own states what that thing does ("These figures do not include the police data"; "The views in this message
      // do not necessarily reflect the official policy of the University"), unless the team, the client or the product is that subject ("the client do not
      // want ..."; "the report do not include ...").
      if (['do not', "don't", 'dont'].includes(entry.phrase) && index > pieceStarts[index]) {
        // (A "what" that opens a cleft is no part of the subject: "What the regulator don't want is the forums".)
        const lead = clause.words.slice(pieceStarts[index], index).filter((word, at) => !['so', 'and', 'but', 'also', 'um', 'uh', 'er', 'ok', 'okay', 'well', 'then', 'really', 'just',
          'necessarily', 'actually', 'generally', 'usually', 'still'].includes(word) && !(at === 0 && word === 'what'));
        const opener = lead[0] ?? '';
        // (The product only as the head of a phrase that names it: "the report", "our DD dossier"; "the court files don't cover the police reports" states.)
        const head = lead[lead.length - 1] ?? '';
        const product = (DELIVERABLES.has(stem(head)) || OUT_OF_PLACES.has(stem(head))) && lead.slice(0, -1).every(word => DETERMINERS.has(word) || DELIVERABLES.has(stem(word))
          || OUT_OF_PLACES.has(stem(word)) || ['final', 'draft', 'due', 'diligence', 'dd', 'kyc', 'kyb', 'background', 'executive', 'full', 'short', 'first', 'second', 'new',
            'updated', 'revised', 'weekly', 'monthly', 'daily', 'initial', 'interim'].includes(word));
        if (lead.length >= 2 && (DETERMINERS.has(opener) || ['such', 'both', 'most', 'many', 'some', 'these', 'those'].includes(opener)) && !product
          && !lead.some((word, at) => isTasker(word, stem(word), lead[at - 1] ?? 'the')
            || ['analyst', 'analysts', 'researcher', 'researchers', 'investigator', 'investigators', 'desk', 'team', 'colleagues', 'reviewers'].includes(word)
            // (Nor an engagement's own terms: "For the avoidance of doubt, the Services do not include any review of ...".)
            || CONTRACT_SUBJECTS.has(word)
            || CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || instruction(pieceStarts[index] + at))) return false;
      }
      // (A polite question's "to" asks: "would you be able to remove the section on the elections?"; "would it be possible to drop the bank data?")
      const politeTo = /(?:^| )(?:would|will|could) you be able$|(?:^| )(?:would|is) it (?:be )?possible$/.test(clause.words.slice(Math.max(0, index - 6), index - 1).join(' '));
      // (A second "to" after "and" shares the first one's request: "the client has asked us to leave out the shareholder work entirely, since ..., and to
      // skip any arrest or police-related records".)
      const sharedTo = ['and', 'or'].includes(clause.words[index - 2] ?? '') && clause.words.slice(0, index - 2).some((word, at, lead) => TO_REQUESTS.has(word)
        && lead.slice(at + 1, at + 4).includes('to'));
      if (entry.led && !entry.verbs && previous === 'to' && !politeTo && !sharedTo && !(['said', 'says'].includes(clause.words[index - 2] ?? '') && opensInstruction(index))
        && !helperRequest(index) && (PURPOSE.has(clause.words[index - 2] ?? '')
        || (!TO_REQUESTS.has(clause.words[index - 2] ?? '') && !before(index, 4).some(word => FRAMES.has(word) || TO_REQUESTS.has(word))
          && !(['is', 'are'].includes(clause.words[index - 2] ?? '') && GOALS.has(clause.words[index - 3] ?? ''))))) return false;
      if (reported(index) || reportTag) return false;
      if (entry.led && !entry.verbs && thirdPartyAsks(index)) return false;
      // ("We will not be conducting academic literature reviews or policy research under this engagement": the team, where the clause names the engagement.)
      // (Nor the work product itself, after "the", "our" or "this": "the analysis will not include a review of the Target's corporate filings"; not
      // "the IMF's analysis will not include ...".)
      const ownProduct = ['analysis', 'review', 'report', 'dossier', 'study', 'investigation', 'assessment', 'brief'].includes(clause.words[index - 1] ?? '')
        && ['the', 'our', 'this', 'your'].includes(clause.words[index - 2] ?? '') && !clause.possessives?.[index - 2];
      if (entry.contract && !CONTRACT_SUBJECTS.has(clause.words[index - 1] ?? '') && !ownProduct && !(clause.words[index - 1] === 'we'
        && /\b(?:under|for|in|within) (?:this|the|our) (?:engagement|assignment|mandate|retainer|review|project|scope)\b/.test(clause.words.join(' ')))) return false;
      if (entry.modal && !MODAL_SUBJECTS.has(words[index - 1] ?? '') && !before(index, 3).some(word => FRAMES.has(word))) return false;
      // "Don't leave the crypto wallets out": a double negative that asks.
      if (entry.verbs && ['leave', 'keep'].includes(clause.words[index + entry.words.length] ?? '')
        && words.slice(index + entry.words.length + 2, index + entry.words.length + 10).includes('out')) return false;
      // Only a verb of collecting or citing makes it an exclusion ("the report shouldn't cite forums"; "this shouldn't touch social
      // media"), not "it should not take long", "the report should not exceed two pages" or "should not be read as a forecast".
      // ("we must not to use the staff profiles": a "to" before the verb, as a learner may write it.)
      const modalVerb = clause.words[index + entry.words.length] === 'to' ? clause.words[index + entry.words.length + 1] : clause.words[index + entry.words.length];
      // ("We will not be conducting academic literature reviews": a progressive of such a verb.)
      const progressive = modalVerb === 'be' ? (clause.words[index + entry.words.length + 1] ?? '').replace(/ing$/, '') : '';
      const progressiveVerb = progressive.length >= 3 && [progressive, `${progressive}e`, progressive.replace(/(.)\1$/, '$1')].some(root => DUMMY_VERBS.has(root) || ['conduct', 'carry', 'do', 'supply'].includes(root));
      if (entry.modal && !DUMMY_VERBS.has(modalVerb ?? '') && !progressiveVerb) return false;
      // A request not to rely on something alone, or to limit something, asks for more ("we must not rely solely on Telegram";
      // "don't just pull the filings"; "the assessment must not be limited to the military threat").
      if (entry.verbs ? limiting(index + entry.words.length) : limiting(index + entry.words.length, true)) return false;
      if (entry.phrase === 'no') {
        // ("No tenemos acceso al registro mercantil": "no" before a verb of another language says something in that language, which is not read.)
        if (FOREIGN_AFTER_NO.has(clause.words[index + 1] ?? '')) return false;
        // "Almost no", "virtually no" and "next to no" give an amount, which describes or weighs and leaves nothing out ("the founders have
        // almost no social media presence"; "almost no news please").
        if (['almost', 'virtually', 'practically', 'nearly'].includes(previous) || (previous === 'to' && clause.words[index - 2] === 'next')) return false;
        // "No, I meant the registry": an answer, not an exclusion. "Confirm no new deployments": a check for absence. "The fund
        // made no payments": a description.
        // ("no, um, fact-checking of their marketing claims": a filler after the comma, and then what it names.)
        const filled = clause.opens[index + 1] && ['um', 'uh', 'er', 'erm', 'like'].includes(clause.words[index + 1] ?? '') && index + 2 < words.length;
        if (index + 1 >= words.length || (clause.opens[index + 1] && !filled) || checked(index)) return false;
        // ("We have no interest in social media chatter" still asks.) A second "no" after "and" or "or" takes the verb of the first
        // ("the firm has no listed shares and no public financial statements").
        const ours = ADDRESSEES.has(words[index - 2] ?? '') || isTasker(clause.words[index - 2] ?? '', words[index - 2] ?? '', clause.words[index - 3] ?? '');
        // A plural present ("the audited accounts show no transactions") describes too, after its subject.
        const plural = ['show', 'reveal', 'reveals', 'indicate', 'indicates', 'contain', 'mention', 'mentions', 'hold', 'list', 'cite', 'cites'].includes(previous)
          && index - 1 > pieceStarts[index];
        // ("Our GC has asked that the report contain no web or social media material": a wish in the subjunctive, which describes nothing.)
        const requestedThat = clause.words.slice(Math.max(0, index - 12), index).some((word, offset, lead) => word === 'that'
          && ['asked', 'requested', 'insisted', 'stipulated', 'specified', 'required', 'demanded', 'instructed'].includes(lead[offset - 1] ?? '')
          && taskerReports(clause.words, words, Math.max(0, index - 12) + offset - 1, clause.opens, clause.asides));
        const describes = (verb: string) => (DESCRIBING.has(verb) || (verb === previous && plural) || (/^[a-z]{2,}[^e]ed$/.test(verb) && !REQUESTED.has(verb)))
          && !(WANTS.has(clause.words[index + 1] ?? '') && ours) && !requestedThat;
        // ("The client confirmed no disinformation or bot analysis": the client's decision on a piece of work, relayed; "the registry confirmed no
        // filings" and "the client confirmed no arrests" still describe.)
        const confirmedWork = previous === 'confirmed' && (() => {
          let subject = index - 2;
          while (subject > 0 && ['has', 'have', 'had', 've', 's', 'just', 'now', 'also', 'already', 'explicitly', 'since', 'formally', 'firmly', 'today'].includes(clause.words[subject])) subject -= 1;
          // ("Spoke to Halvard Brekke (client). He confirmed no maritime work on this one".)
          if (['they', 'he', 'she'].includes(clause.words[subject] ?? '')) return antecedentTasker(subject);
          return !['we', 'i', 'you'].includes(clause.words[subject] ?? '') && isTasker(clause.words[subject] ?? '', words[subject] ?? '', clause.words[subject - 1] ?? '');
        })() && clause.words.slice(index + 1, pieceEnds[index]).some(word => WORK_HEADS.has(word) || ['work', 'workstream', 'module', 'section'].includes(word)
          || (CONTENT_HEADS.has(word) && !['anything', 'everything', 'all', 'something', 'whatever'].includes(word)));
        if (!clause.opens[index] && !before(index, 3).some(word => SCOPE_WORDS.has(word)) && describes(previous) && !confirmedWork) return false;
        if (['and', 'or'].includes(previous)) {
          for (let at = index - 2; at >= Math.max(pieceStarts[index], index - 8); at -= 1) if (words[at] === 'no' && describes(clause.words[at - 1] ?? '')) return false;
        }
        // "There's no way to verify the claims": a statement, unless a second negation follows ("there's no way we can leave out the
        // transfers", which cancels both).
        if (['way', 'chance'].includes(words[index + 1] ?? '') && !secondNegationAhead(index + 2)) return false;
        // "No need to" and "no need for" are read whole, so a bare "no" there stands for nothing they did not ("no need to rush the bank
        // records").
        if (words[index + 1] === 'need' && ['to', 'for'].includes(words[index + 2] ?? '')) return false;
        // After a determiner it names something ("the No Kings hashtag", "a no vote"); before a finding it reports one ("no arrests
        // on record", "no news so far", "no AIS since June").
        let pieceEnd = index + 1;
        while (pieceEnd < Math.min(words.length, index + 6) && !clause.opens[pieceEnd]) pieceEnd += 1;
        // So does a capitalized "No" before a capitalized word, after a verb or a preposition, inside a clause that is not written in
        // capitals ("track No Kings protest narratives"; "posts about No Kings"), unlike "and No Telegram please".
        if (clause.words[index - 2] === 'yes' && ['and', 'or'].includes(previous)) return false;
        if (!clause.opens[index] && clause.capitals[index] && clause.capitals[index + 1] && clause.capitals.some(capital => !capital)
          && (COLLECTION_VERBS.has(previous) || NAME_SLOTS.has(previous))) return false;
        // ("No movement in the share price since the raid": "since" a little further on reports one too.)
        let sinceEnd = pieceEnd;
        while (sinceEnd < Math.min(words.length, index + 9) && !clause.opens[sinceEnd]) sinceEnd += 1;
        if (ARTICLES.has(words[index - 1] ?? '') || words.slice(index + 1, pieceEnd).some((word, offset, after) => FINDINGS.has(word)
          || (word === 'on' && ['record', 'file'].includes(after[offset + 1] ?? '')) || (word === 'so' && after[offset + 1] === 'far') || (word === 'to' && after[offset + 1] === 'date')
          || (word === 'record' && after[offset + 1] === 'of'))
          || words.slice(index + 1, sinceEnd).some((word, offset, after) => word === 'since' && !SUBJECTS.has(after[offset + 1] ?? ''))) return false;
        if (noListReports(index)) return false;
        // ("- No arrests ⏎ - No sanctions hits": what is only ever found, never collected, when it is all that "no" names in its piece, or before what
        // it was found of: "No arrests of either founder".)
        if (OUTCOMES.has(clause.words[index + 1] ?? '') && (index + 2 >= pieceEnd || ['of', 'against', 'for', 'involving', 'linked', 'at', 'in', 'on', 'since'].includes(clause.words[index + 2] ?? ''))) return false;
        if (index === 0 && findingRun()) return false;
        // "The client said no to more budget": a refusal of resources, not of material.
        if (words[index + 1] === 'to' && clause.words.slice(index + 2, index + 5).some(word => ENABLERS.has(word) || ['money', 'spend', 'spending', 'overtime', 'cost', 'costs',
          'fees', 'more', 'extra', 'additional', 'further'].includes(word))) return false;
        // Before a verb that states what happened, it opens a statement, not a request ("make sure no deepfakes went viral"; "no
        // Chinese military aircraft entered the ADIZ"; "no designation has been issued").
        // ("No share price stuff pls comms has it": a "please" or a "thanks" closes the request before the next words.)
        for (let at = index + 2; at < Math.min(words.length, index + 10) && !clause.opens[at] && !SUBJECTS.has(words[at]) && !RELATIVES.has(words[at])
          && !(POLITE_MARKS.has(clause.words[at]) && clause.words[at + 1] !== 'to'); at += 1) if (statesEvent(at)) return false;
        // ("No transaction under this Agreement may involve any person on the list below": a rule of someone's agreement, not a request.)
        for (let at = index + 2; at < Math.min(words.length, index + 10) && !clause.opens[at] && !SUBJECTS.has(words[at]); at += 1) {
          if (clause.words[at] === 'may' && /^[a-z]{3,}$/.test(clause.words[at + 1] ?? '') && !['be', 'not'].includes(clause.words[at + 1] ?? '')) return false;
        }
        // ("actually no there weren't any arrests": "no" before a clause of its own only answers.)
        if (['there', 'i', 'we', 'you', 'he', 'she', 'they'].includes(clause.words[index + 1] ?? '')) return false;
        // ("No payments, thanks to the freeze, reached the supplier": the verb comes after an aside giving the cause.)
        const causeAt = pieceEnds[index];
        if (causeAt < words.length && ['thanks', 'due', 'owing', 'because', 'despite', 'following', 'given'].includes(clause.words[causeAt] ?? '')
          && pieceEnds[causeAt] < words.length && statesEvent(pieceEnds[causeAt])) return false;
      }
      // "No one ... is authorised to" states a rule of someone's house, as a footer may ("No member of staff is authorised to conclude any contract by
      // e-mail"; "no employee is permitted to accept gifts").
      if (entry.phrase === 'no') {
        const ahead = clause.words.slice(index + 1, Math.min(pieceEnds[index] ?? words.length, index + 9));
        const copula = ahead.findIndex(word => COPULAS.has(word));
        if (copula > 0 && ['authorised', 'authorized', 'permitted', 'allowed', 'entitled', 'empowered', 'able', 'required', 'obliged', 'obligated', 'expected', 'supposed', 'licensed',
          'licenced', 'eligible'].includes(ahead[copula + 1] ?? '') && ahead[copula + 2] === 'to') return false;
      }
      // "With no" or "has no" after a company, a person or a place brought in with "a" or "an" describes it, as "without" does ("Profile a supplier with no
      // subsidiaries"; "a region with no police presence"; "a company that has no website"), and so does "has no" in a relative clause.
      // (So does one after a verb of facing, which states a case: "satisfy yourself that the firm faces no ongoing police investigations".)
      if (entry.phrase === 'no' && ['faces', 'face', 'faced', 'facing'].includes(previous)) return false;
      // "No complaints about ...", "no notes on ..." and "no changes to ..." judge or keep work already done ("No complaints about the ownership chart";
      // "No notes on the sanctions screening"): praise, not a request.
      if (entry.phrase === 'no') {
        const noun = ['real', 'major', 'big', 'serious', 'further', 'particular', 'specific', 'significant', 'more', 'other'].includes(clause.words[index + 1] ?? '') ? index + 2 : index + 1;
        if (FEEDBACK_NOUNS.has(clause.words[noun] ?? '') && ['about', 'on', 'with', 'regarding', 're', 'to', 'for', 'over', 'around', 'concerning'].includes(clause.words[noun + 1] ?? '')) return false;
      }
      if (entry.phrase === 'no' && ['with', 'has', 'have', 'having', 'had'].includes(previous)) {
        if (previous !== 'with' && RELATIVES.has(clause.words[index - 2] ?? '')) return false;
        const head = previous === 'with' ? index - 2 : RELATIVES.has(clause.words[index - 2] ?? '') ? index - 3 : index - 2;
        if (ENTITY_HEADS.has(clause.words[head] ?? '') || DESCRIBED_PLACES.has(clause.words[head] ?? '')) {
          for (let at = head - 1; at >= Math.max(pieceStarts[index], head - 6); at -= 1) {
            const word = clause.words[at];
            if (word === 'a' || word === 'an') return false;
            if (CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || RELATIVES.has(word) || DETERMINERS.has(word)) break;
          }
        }
      }
      // "Without counting" qualifies a count ("three tankers seized, w/o counting the fishing vessels").
      if ((entry.phrase === 'without' || entry.phrase === 'w/o') && clause.words[index + entry.words.length] === 'counting') return false;
      if ((entry.phrase === 'without' || entry.phrase === 'w/o') && !clause.opens[index]) {
        const next = clause.words[index + entry.words.length] ?? '';
        // After a participle it describes ("tankers sailing without AIS"), and so it does after a plural noun before a bare noun or
        // "a" ("tankers without AIS"; "flights w/o ADS-B"; "shell companies w/o a registered director"), while "filings without any
        // news coverage" and "flows without relying on Telegram" still exclude.
        if ((/(ing|ed)$/.test(previous) && previous.length >= 5 && !NOT_PARTICIPLES.has(previous)) || PARTICIPLES.has(previous)) return false;
        // Inside a relative clause or a question it describes what the clause is about ("tankers that loaded at Jose terminal without
        // AIS transponders active"; "find out how the smugglers move ivory through Mombasa without the port police noticing"), and so
        // it does after a verb in the past tense or before someone noticing ("shipments slipped through without inspection";
        // "without the port police noticing"), unless a source follows ("explain how the network works without social media"); "we
        // can do this without the vessel tracking" still excludes.
        const lead = clause.words.slice(Math.max(pieceStarts[index], index - 8), index);
        const trail = clause.words.slice(index + entry.words.length, Math.min(pieceEnds[index], index + entry.words.length + 4));
        if (!trail.slice(0, 3).some(word => SOURCE_WORDS.has(word)) && (lead.some(word => RELATIVES.has(word) || WH.has(word))
          || lead.slice(-3).some(word => IRREGULAR_PAST.has(word) || (/^[a-z]{3,}[^e]ed$/.test(word) && !REQUESTED.has(word)))
          || trail.slice(1).some(word => NOTICING.has(word)))) return false;
        // (A company or a person brought in with "a" or "an" is described by what it lacks too: "a Mombasa trucking outfit without a website or
        // any social media presence".)
        if (ENTITY_HEADS.has(previous) && next && !clause.opens[index + entry.words.length]
          && (next === 'a' || next === 'an' || (!DETERMINERS.has(next) && !QUANTIFIERS.has(next) && !next.endsWith('ing')))) {
          for (let at = index - 2; at >= Math.max(pieceStarts[index], index - 7); at -= 1) {
            const word = clause.words[at];
            if (word === 'a' || word === 'an') return false;
            if (CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || RELATIVES.has(word) || DETERMINERS.has(word) || INSTRUCTIONS.has(stem(word))) break;
          }
        }
        const plural = previous !== (words[index - 1] ?? '') && previous.endsWith('s') && !previous.endsWith('ss');
        if (plural && next && !clause.opens[index + entry.words.length] && !clause.words.slice(index + entry.words.length, index + entry.words.length + 3).some(word => SOURCE_WORDS.has(word))
          && (next === 'a' || next === 'an' || (!DETERMINERS.has(next) && !QUANTIFIERS.has(next) && !next.endsWith('ing')))) return false;
      }
      // After a number, "not including", "excluding", "excl." and "w/o" qualify a count ("40 dead so far, not including police
      // officers"; "eight suspects arrested, excl. the boss"), unless what they leave out is a source ("profile the 3 directors,
      // excluding social media").
      // (A counted qualifier is admitted, and only sets its words aside: see `tally` below.)
      // "Leave out nothing", "skip none of the filings": nothing is left out.
      if (!entry.narrowing && (after === 'nothing' || after === 'none')) return false;
      if (entry.narrowing && UNLESS_FOLLOWED_BY.has(after)) return false;
      // An opening "not" or "never" before a verb in the past tense narrates ("the minister resigned and never explained the
      // payments").
      if (entry.narrowing && entry.opening && (/^[a-z]{2,}[^e]ed$/.test(clause.words[index + entry.words.length] ?? '') || DESCRIBING.has(clause.words[index + entry.words.length] ?? ''))) return false;
      // ("we not need the vessel informations anymore": "not need" after the team, as a learner may write it.)
      if (entry.phrase === 'not need' && ['we', 'i', 'you'].includes(prior) && !reportTag && !reportsOthers && !reported(index)) return true;
      if (entry.opening && !entry.narrowing) {
        // Not before a number, a word in their unlessFollowedBy list, or a clause ("forget what I said about social media").
        // ("drop it", "remove it" and "forget it" with nothing after them but where it is left out of stand for what came before: see anaphor.)
        let itEnd = index + entry.words.length + 1;
        while (itEnd < (pieceEnds[index] ?? words.length) && !['and', 'or', 'but', 'then'].includes(clause.words[itEnd])) itEnd += 1;
        const itStands = after === 'it' && clause.words.slice(index + entry.words.length + 1, itEnd).every((word, offset, list) => ANAPHOR_TAILS.has(word) || (word === 'at' && list[offset + 1] === 'all') || OUT_OF_PLACES.has(word)
          || OUT_OF_PLACES.has(stem(word)) || INTRODUCED_PLACES.has(word) || TIME_WORDS.has(word));
        if ((OPENING_UNLESS_FOLLOWED_BY.has(after) && !itStands) || /^\d/.test(after) || WH.has(after)) return false;
        // What it acts on: up to "and" or "or", a relative pronoun, another instruction or the end of its piece.
        const objectAtFirst = index + entry.words.length;
        const span: string[] = [];
        for (let at = index + entry.words.length; at < Math.min(words.length, index + entry.words.length + LOOKAROUND); at += 1) {
          // ("you can drop the police angle too nobody's been charged": the object ends before a new subject.)
          if ((at > index + entry.words.length && (clause.opens[at] || instruction(at))) || ['and', 'or'].includes(words[at]) || RELATIVE_HEADS.has(words[at])
            || (at > index + entry.words.length && (SUBJECTS.has(words[at]) || ['nobody', 'noone', 'everyone', 'someone', 'too', 'please', 'pls', 'thanks', 'thx'].includes(words[at])))) break;
          span.push(clause.words[at]);
        }
        // After "and", one asks only when the phrase before "and" asks, from its first word ("map the shell companies and drop the
        // news angle"), not in a report ("pirates board tankers and remove the transponders") or after a modal, "to" or "whether"
        // ("the junta will dissolve parliament and remove the opposition leaders").
        let opener = index;
        while (opener > 0 && !clause.opens[opener] && FILLERS.has(words[opener - 1])) opener -= 1;
        // ("we have enough from the auditors and you can drop the police angle": the team's modal asks by itself; "we need the contractor's
        // ownership and uh scrap the election angle": so does a need stated before "and".)
        const modalRequest = ['should', 'can', 'must', 'll', 'will', 'shall'].includes(clause.words[index - 1] ?? '') && ['we', 'you', 'i'].includes(clause.words[index - 2] ?? '');
        // ("..., and please disconsider the commodity prices also": "please" asks by itself.)
        const pleaded = clause.words.slice(opener, index).some(word => ['please', 'pls', 'plz', 'kindly'].includes(word));
        // (An "and" that opens its clause after a semicolon or a full stop goes on with an order of its own: "Fewer think-tank papers, more primary
        // documents; and drop the trafficking workstream outright".)
        if (!modalRequest && !pleaded && !clause.opens[opener] && words[opener - 1] === 'and' && opener - 1 > 0
          && !words.slice(pieceStarts[opener], opener).some((word, at, lead) => ['need', 'want', 'please', 'pls'].includes(word) && ['we', 'i', 'you', 'client', 'just'].includes(lead[at - 1] ?? ''))) {
          // ("track the protests, and stay away from the news feeds": the request is the piece before the comma.)
          let head = words[pieceStarts[opener]] === 'and' && pieceStarts[opener] > 0 ? pieceStarts[pieceStarts[opener] - 1] : pieceStarts[opener];
          // ("keep staff vetting out of it — HR handles that internally — and drop the corporate registry checks": the aside is skipped.)
          while (head > 0 && clause.asides[head] && !(instruction(head) || COLLECTION_VERBS.has(clause.words[head]))) head = pieceStarts[head - 1];
          // (A rule of handling asks too: "Redact the staff names in the summary, and drop the misinformation mapping entirely".)
          if (sharedBeforeAnd[opener] || !(instruction(head) || COLLECTION_VERBS.has(clause.words[head]) || FILLERS.has(words[head]) || HANDLING_VERBS.has(clause.words[head] ?? '')
            || BY_FIRST.get(words[head])?.some(option => option.kind === 'negation'))) return false;
        }
        // "Drop" with a person before the thing sent sends it ("drop the client a summary"; "drop the Lagos desk a message"; "drop Ines
        // the vessel list").
        if (entry.phrase === 'drop') {
          const sent = clause.words.slice(objectAtFirst, objectAtFirst + 6);
          const article = sent.findIndex((word, offset) => offset > 0 && ['a', 'an'].includes(word));
          if ((article > 0 && sent.slice(0, article).some(word => RECIPIENTS.has(word)))
            || ((RECIPIENTS.has(sent[0] ?? '') || (clause.capitals[objectAtFirst] && !DETERMINERS.has(sent[0] ?? ''))) && ['the', 'a', 'an', 'our', 'his', 'her', 'their', 'your', 'this', 'these'].includes(sent[1] ?? ''))) return false;
          // It sends a message, or sends or hands over what it names ("drop the CFO a line about the bank transfers"; "drop the company
          // filings over to Priya"; "drop the bank statements across to legal by 5pm"; "drop the vessel list to the team when it's ready";
          // "drop the police reports in when you get a chance").
          // (Up to another order after "and": "drop the news coverage and reconstruct the shareholder chain back to 2015".)
          const piece = clause.words.slice(objectAtFirst, Math.min(pieceEnds[index] ?? words.length, objectAtFirst + 12));
          const nextOrder = piece.findIndex((word, offset) => offset > 0 && ['and', 'then'].includes(word) && !DETERMINERS.has(piece[offset + 1] ?? '')
            && !QUANTIFIERS.has(piece[offset + 1] ?? '') && (instruction(objectAtFirst + offset + 1) || verbShaped(objectAtFirst + offset + 1)));
          if (nextOrder > 0) piece.length = nextOrder;
          const someone = (at: number) => RECIPIENTS.has(piece[at] ?? '') || isTasker(piece[at] ?? '', stem(piece[at] ?? ''), 'our') || clause.capitals[objectAtFirst + at];
          if (piece.some((word, offset) => offset > 0 && ['a', 'an'].includes(word) && MESSAGE_NOUNS.has(piece[offset + 1] ?? ''))
            || piece.some((word, offset) => (['over', 'across', 'round', 'back', 'along'].includes(word) && piece[offset + 1] === 'to')
              || (word === 'to' && (someone(offset + 1) || (DETERMINERS.has(piece[offset + 1] ?? '') && someone(offset + 2))
                || RELOCATION_PLACES.has((DETERMINERS.has(piece[offset + 1] ?? '') ? piece[offset + 2] : piece[offset + 1]) ?? '')))
              || (word === 'in' && (offset === piece.length - 1 || ['when', 'once', 'later', 'whenever', 'as', 'by', 'before', 'after', 'asap', 'today', 'tomorrow', 'tonight'].includes(piece[offset + 1] ?? ''))))) return false;
        }
        // "Minus" in a calculation subtracts an amount ("calculate EBITDA for the holding company, minus one-off payments"); after the product it
        // leaves something out of it ("give me the usual supplier pack minus the market data").
        if ((entry.phrase === 'minus' || entry.phrase === 'sans') && span.some(word => ARITHMETIC.has(word))) return false;
        if ((entry.phrase === 'minus' || entry.phrase === 'sans') && !opens(index) && (DELIVERABLES.has(stem(prior)) || OUT_OF_PLACES.has(stem(prior)))) return true;
        // ("Run everything you normally would minus the social media trawl": after the whole of the usual work.)
        if ((entry.phrase === 'minus' || entry.phrase === 'sans') && !opens(index) && (DETERMINERS.has(after) || QUANTIFIERS.has(after))
          && clause.words.slice(pieceStarts[index], index).some(word => ['everything', 'usual', 'standard', 'normal', 'normally'].includes(word))) return true;
        // "Scrap" acts on what a determiner opens ("scrap the election angle"), not "scrap metal prices".
        if (entry.phrase === 'scrap' && !DETERMINERS.has(after) && !QUANTIFIERS.has(after)) return false;
        // An idea, an assumption or a theory is no kind of source ("ditch the idea that the cartel runs the port"), and "drop ... off"
        // delivers something ("we should drop the filings off at the lawyers' office").
        const objectAt = index + entry.words.length;
        if (clause.words.slice(objectAt, objectAt + 3).some((word, offset) => IDEAS.has(word) && ['that', 'of', 'about'].includes(clause.words[objectAt + offset + 1] ?? ''))
          || (entry.phrase === 'drop' && span.includes('off'))) return false;
        // A verb of its own after it makes it a name or a subject ("Drop Site News reported ...").
        // (Not "is needed" after "nothing on": "Nothing on the political-risk side is needed".)
        const neededAfter = (offset: number) => ['is', 'are', 'needed', 'required'].includes(span[offset]) && entry.phrase.startsWith('nothing ')
          && (['needed', 'required', 'necessary', 'wanted'].includes(span[offset + 1] ?? '') || ['is', 'are'].includes(span[offset - 1] ?? ''));
        if (span.some((word, offset) => ((CLAUSE_VERBS.has(word) && !startsPhrase(index + entry.words.length + offset)) || (/^[a-z]{2,}[^e]ed$/.test(word) && !REQUESTED.has(word))) && !neededAfter(offset))) return false;
        // "Drop" or "remove" that cleans up a list leaves no kind of source out ("drop the inactive vessels from the tracking list";
        // "remove any duplicate directors from the dataset"; "drop the pin on every port call"; "drop spots the cartel uses").
        if ((entry.phrase === 'drop' || entry.phrase === 'remove') && span.slice(0, 3).some(word => CLEANUP.has(word))) return false;
        // "Remove ... from" a place that is no deliverable acts on that place ("remove the posts from X").
        const from = span.indexOf('from');
        if (entry.phrase === 'remove' && from >= 0 && !span.slice(from + 1, from + 4).some(word => DELIVERABLES.has(stem(word)))) return false;
        // "Drop ... into", "here", "below" or "in" a shared place puts something there ("drop the seizures into the shared timeline";
        // "drop the latest headlines here as they come in"; "drop any breaking news in the Slack channel").
        if (entry.phrase === 'drop' && (span.some(word => word === 'into' || word === 'onto')
          || words.slice(index + 1, Math.min(pieceEnds[index], index + 1 + LOOKAROUND)).some((word, offset, after) => word === 'here' || word === 'below'
            || ((word === 'in' || word === 'on') && after.slice(offset + 1, offset + 4).some(next => CONTAINERS.has(next)))))) return false;
        // ("We want nothing about the airline's leadership": what the team or the client wants is nothing on it.)
        const wantedNothing = entry.words[0] === 'nothing' && ['want', 'wants', 'need', 'needs', 'require', 'requires'].includes(clause.words[index - 1] ?? '')
          && ((['we', 'i'].includes(clause.words[index - 2] ?? '') && opens(index - 2)) || isTasker(clause.words[index - 2] ?? '', words[index - 2] ?? '', clause.words[index - 3] ?? ''));
        return opensInstruction(index) || wantedNothing;
      }
      if (entry.opening) return opens(index);
      return !entry.narrowing || !before(index, 6).some(word => ONLY.has(word));
    };
    // A carried exclusion covers a list, not an explanation that has a subject and a verb ("exclude the following: the client
    // already has the register"), nor a list that says nothing is excluded ("Exclusions: none, social media is fine").
    // (Only a list of nouns goes on with it: "Exclude: social media; the client wants the register though" has a verb of its own.)
    // ("the vessel registry, which Ole's team owns": a relative piece that ends the item and says who has it only describes it, and is no
    // part of what is left out.)
    const relativeAt = clause.words.findIndex((word, at) => at > 1 && clause.opens[at] && ['which', 'who', 'whom', 'whose'].includes(word));
    const describes = relativeAt > 0 && (pieceEnds[relativeAt] ?? words.length) >= words.length
      && !clause.words.slice(relativeAt).some(word => ['we', 'i', 'you', 'us', 'our', 'need', 'needs', 'want', 'wants', 'keep', 'stays', 'remain', 'remains'].includes(word)
        || WANTED_MARKS.has(word) || WELCOME.has(word) || WANTED_PREDICATES.has(word) || INSTRUCTIONS.has(stem(word)));
    const itemEnd = describes ? relativeAt : words.length;
    const listItems = (!clause.bullet || clause.afterColon) && itemEnd <= 30
      && !clause.words.slice(0, itemEnd).some((word, at) => SUBJECTS.has(word) || (CLAUSE_VERBS.has(word) && !thinkTank(clause.words, at)) || RELATIVES.has(word) || HEDGES.has(word) || (clause.opens[at] && instruction(at))
        || (/^[a-z]{3,}ed$/.test(word) && !REQUESTED.has(word)) || EXCEPTIONS.has(word));
    // (Nor one that says what is wanted or kept: "Leave out the bank records; shareholder register only"; "No social media; court filings
    // please"; "...; vessel tracking stays".)
    // (Nor one that opens an order of its own, after an adverb or not: "Do not include market data; always cite sources"; "...; always map the
    // directors".)
    let orderAt = 0;
    while (orderAt < 2 && ORDER_ADVERBS.has(clause.words[orderAt] ?? '')) orderAt += 1;
    const orderWord = clause.words[orderAt] ?? '';
    const ownOrder = orderAt + 1 < words.length && clause.words[orderAt + 1] !== 'of' && ((instruction(orderAt) && (!AMBIGUOUS_INSTRUCTIONS.has(words[orderAt]) || OBJECT_MARKERS.has(words[orderAt + 1] ?? '')))
      || ((NEVER_VERBS.has(orderWord) || MORE_INSTRUCTIONS.has(orderWord)) && VERB_OBJECTS.has(words[orderAt + 1] ?? '')) || verbShaped(orderAt)
      || ['cite', 'quote', 'verify', 'corroborate', 'confirm'].includes(orderWord));
    const listContinued = Boolean(clause.afterSemicolon) && listCarry && listItems && !newClause(0) && !ownOrder && (listCarryShort ? words.length <= 4 : true)
      && !clause.words.some(word => WANTED_MARKS.has(word) || WELCOME.has(word) || ['keep', 'keeps', 'kept', 'stays', 'stay', 'remain', 'remains', 'though', 'however'].includes(word))
      // (Nor a label answered with a result: "Skip the social media; the registry pulls: no hits".)
      && !keptIn(0) && !(colonNext(clauseIndex) && resultAnswer(clauseIndex + 1)) && !reportPiece(0);
    listCarry = false;
    const carriedHere = (clause.afterColon && carried) || listContinued || (clause.bullet && bulletCarried && (clauseIndex === 0 || all[clauseIndex - 1].sentence !== clause.sentence));
    // A line that opens with an instruction under a label with a verb of its own starts a request of its own ("Avoid:" ... "-
    // Prioritize port call records"); only a bare "Do not:", "Don't:" or "Never:" passes its verb on.
    // ("- focus-group transcripts" and "- use of social media" are items: a verb that is as often a noun needs its object or
    // preposition after it.)
    const bulletVerb = instruction(0) && words.length > 1 && words[1] !== 'of' && (AMBIGUOUS_INSTRUCTIONS.has(words[0]) ? OBJECT_MARKERS.has(words[1])
      : words[0] !== 'focus' || ['on', 'in'].includes(words[1]));
    const ownRequest = carriedHere && clause.bullet && !carriedVerb && bulletVerb;
    if (ownRequest) bulletCarried = false;
    let narrowingLine = false;
    // ("Exclusions: the client already has the register" explains; "Not needed: crew lists, the vessel's AIS history" lists: a verb of
    // having or showing describes only before what it has, in its piece.)
    // (Nor a guess or an item still to be confirmed: "Out of scope: [TBC, maybe social media? maybe the crypto angle?]"; "Out of scope: social media (TBC)".)
    const hedgedItem = clause.question || clause.words.some((word, at) => ['tbc', 'tbd', 'undecided', 'unconfirmed'].includes(word) || (['to', 'be'].includes(word) && clause.words[at + 1] === 'be'
      && ['confirmed', 'decided', 'agreed', 'discussed', 'determined'].includes(clause.words[at + 2] ?? ''))
      || ((at === 0 || (clause.opens[at] && !clause.asides[at])) && ['maybe', 'perhaps', 'possibly', 'probably'].includes(word)));
    if (carriedHere && !ownRequest && !hedgedItem && !newClause(0) && !NOTHING.has(words[0] ?? '') && !clause.words.some(word => WELCOME.has(word))
      // (Not in an aside, which gives a reason: "Not needed: company registry checks (we already have the SSM extracts) and any bank or financial checks".)
      && !clause.words.slice(0, 6).some((word, at) => !(at > 0 && clause.asides[pieceStarts[at]]) && (word === 'already' || (DESCRIBING.has(word) && !clause.opens[at + 1]
        && (DETERMINERS.has(clause.words[at + 1] ?? '') || QUANTIFIERS.has(clause.words[at + 1] ?? '') || ['no', 'it', 'them', 'nothing', 'none'].includes(clause.words[at + 1] ?? '')))))) {
      // A list of nouns after a label's colon is covered whole, however long its items ("Out of scope: individual board member
      // profiles, the political/country risk section, share price and investor sentiment").
      const nounList = (clause.afterColon || listContinued) && listItems;
      negatedUntil = nounList ? itemEnd - 1 : clauseEnd;
      listCarry = nounList && clauseIndex + 1 < all.length && Boolean(all[clauseIndex + 1].afterSemicolon);
      listCarryShort = listContinued && listCarryShort;
      // Under "Do not:" or "Never:", a line that opens with "forget", "miss", "skip" or "overlook" asks ("Do not:" over "- forget the port
      // calls"); "feel free to ..." permits; and a line of a qualifier, a task done on the material or a place only sets its words aside
      // ("- news older than 72 hours"; "- duplicate entries in the vessel list"; "- a second opinion on the vessel ID"; "Avoid:" over "- the
      // port district on Fridays").
      const doubled = carriedVerb && UNDOING.has(clause.words[0] ?? '');
      const permitted = ['feel', 'free', 'fine', 'ok', 'okay', 'welcome'].includes(clause.words[0] ?? '') || (clause.words[0] === 'you' && ['can', 'may', 'could'].includes(clause.words[1] ?? ''));
      if (doubled || permitted) negatedUntil = -1;
      const lineHead = clause.words.findIndex((word, at) => at > 0 && OBJECT_PREPOSITIONS.has(word));
      const taskStart = clause.words[0] === 're' ? 1 : 0;
      const taskLine = (/^[a-z]{3,}ing$/.test(clause.words[taskStart] ?? '') && !instruction(taskStart) && !COLLECTION_VERBS.has(clause.words[taskStart] ?? '')
        && (DETERMINERS.has(words[taskStart + 1] ?? '') || QUANTIFIERS.has(words[taskStart + 1] ?? '')) && !(BY_FIRST.get(words[taskStart]) ?? []).some(entry => entry.kind === 'cue'))
        || (lineHead > 0 && lineHead <= 4 && clause.words.slice(0, lineHead).some(word => LOGISTICS_HEADS.has(word) || ['second', 'recap', 'rerun', 'redo', 'copy', 'copies'].includes(word)));
      itemNarrowing = qualified(0, Math.min(itemEndFrom(0), negatedUntil + 3), 'item') || fieldItem(0, Math.min(itemEndFrom(0), negatedUntil + 3));
      itemShape(0, Math.min(itemEndFrom(0), negatedUntil + 3));
      // (A place under a label that only leaves things out of the scope is material: "Out of scope: smuggling routes"; under "Avoid:" it is a place to keep
      // away from: "Avoid: the port district on Fridays".)
      if (qualified(0, words.length - 1, 'clause') || taskLine || (words.length > 1 && conditionAhead(0)) || clause.words.slice(0, 4).some(word => QUALITY_WORDS.has(word) || (PLACE_NOUNS.has(word) && carriedAway))
        // ("Not required:" over "- Company car": a short line of logistics.)
        || (clause.words.length <= 4 && !clause.opens.slice(1).some(Boolean) && logistics(clause.words, 0, clause.words.length))) narrowingLine = true;
      // A rule of conduct carried over a list sets its words aside without excluding ("Do not: contact the subject or her
      // relatives"; "Avoid:" over "- contacting the family"), and so does a limit ("Do not:" over "- rely solely on Telegram"). A verb
      // that opens the list item is the one the negation held back ("Do not:" over "- use social media" and "- pull stock prices").
      // (And so does a placement within the product under "Don't:": "DON'T: put the mine's share price in the summary, it's in the annex already".)
      narrowing = conductAt(0, false, false, carriedAway) || limiting(0) || narrowingLine || (carriedVerb && relocates(0));
      awaiting = !narrowing && carriedVerb && (instruction(0) || COLLECTION_VERBS.has(clause.words[0] ?? ''));
      if (clause.bullet) bulletLines += 1;
    }
    // A short label answered after its colon is excluded ("Market impact: not needed"), or the last piece of a longer one ("Nadia, Lomé
    // fertilizer job — bank statements: skip").
    const labelFrom = words.length <= 5 ? 0 : pieceStarts[words.length - 1];
    const labelWords = clause.words.slice(labelFrom);
    if (refusal && refusal.to < words.length) post.fill(true, refusal.from, refusal.to);
    // ("you not include the information of social media and also not the news": after a break, "not" and what it names go on with the
    // exclusion of the clause before, in its sentence.)
    if (afterExclusion && clauseIndex > 0 && all[clauseIndex - 1].sentence === clause.sentence && ['also', 'plus', 'nor'].includes(all[clauseIndex - 1].brokenBy ?? '')
      && clause.words[0] === 'not' && !clause.afterColon
      && (DETERMINERS.has(words[1] ?? '') || (BY_FIRST.get(words[1] ?? '') ?? []).some(entry => entry.kind === 'cue'))) post.fill(true, 1, Math.min(pieceEnds[0] ?? words.length, 1 + LIST_ITEM_REACH + 1));
    // ("kindly exclude the state elections context and also the stock market information": a noun phrase after "and also" goes on with it.)
    if (alsoCarried) post.fill(true, 0, Math.min(pieceEnds[0] ?? words.length, LIST_ITEM_REACH + 2));
    markPost(refusal ? (refusal.to < words.length ? -1 : refusal.from) : colonNext(clauseIndex) && answers[clauseIndex + 1] && words.length - labelFrom <= 5 && !instruction(labelFrom)
      && !labelWords.some((word, at) => (CLAUSE_VERBS.has(word) && !thinkTank(labelWords, at)) || SUBJECTS.has(word)) && !logistics(labelWords, 0, labelWords.length)
      && !labelWords.some((word, at) => word === 'check' && labelWords[at - 1] === 'double') ? labelFrom : -1);
    // A wish of the team's or the client's that something be taken out, with the object between the verb of wanting and the participle ("They want the
    // political exposure section gone entirely"; "the client wants the bank chapter removed"; "we'd like the forum material taken out"), not what is
    // only kept from view ("the client wants the directors' names removed from the report") or cleaned out of a list.
    // (Someone's words that come after it give a reason, not the report it stands in: "... wants the Telegram and forum stuff out of the workplan — says
    // it's just noise".)
    for (let at = 1; at < words.length && !(reportsOthers && saying(clause.words.slice(0, at), words.slice(0, at), clause.opens.slice(0, at))) && !quotedClause; at += 1) {
      const verb = clause.words[at];
      const liking = verb === 'like' && ['d', 'would'].includes(clause.words[at - 1] ?? '');
      // (A polite question asks it too: "can we get the think tank and white paper stuff taken out?")
      const getting = verb === 'get' && ['can', 'could'].includes(clause.words[at - 2] ?? '') && ['we', 'you', 'u'].includes(clause.words[at - 1] ?? '');
      if ((!['want', 'wants', 'wanted', 'need', 'needs'].includes(verb) && !liking && !getting) || (clause.question && !getting)) continue;
      let subject = liking ? at - 2 : at - 1;
      while (subject > 0 && ['really', 'just', 'also', 'now', 'all', 'explicitly', 'specifically', 'definitely', 'still', 'both'].includes(clause.words[subject])) subject -= 1;
      const who = clause.words[subject] ?? '';
      // (Or someone on the client's side: "Inés on the client side would like the GDP and inflation analysis taken out".)
      const asker = getting || ['we', 'i'].includes(who) || (['they', 'he', 'she'].includes(who) && (thisTask(subject + 1) || antecedentTasker(subject)))
        || (!['we', 'i', 'you', 'they', 'he', 'she'].includes(who) && (isTasker(who, words[subject] ?? '', clause.words[subject - 1] ?? '')
          || (SPEAKER_HEADS.has(who) && isTasker(clause.words[subject - 1] ?? '', words[subject - 1] ?? '', clause.words[subject - 2] ?? ''))));
      if (!asker || !DETERMINERS.has(words[at + 1] ?? '')) continue;
      let state = at + 2;
      while (state < Math.min(pieceEnds[at] ?? words.length, at + 10) && !WANTED_GONE.has(clause.words[state]) && !(CLAUSE_VERBS.has(clause.words[state]) && !startsPhrase(state))
        && !SUBJECTS.has(clause.words[state])) state += 1;
      const gone = clause.words[state] ?? '';
      const particle = ['taken', 'left', 'kept', 'stripped'].includes(gone);
      if (!WANTED_GONE.has(gone) || (particle && clause.words[state + 1] !== 'out')) continue;
      let end = state + 1 + (particle ? 1 : 0);
      while (end < words.length && !clause.opens[end] && ['entirely', 'completely', 'altogether', 'too', 'please', 'pls', 'now', 'for', 'good'].includes(clause.words[end])) end += 1;
      // (A place it goes out of must be the product or the scope: "removed from the report"; "out of the workplan"; not "removed from the tracking list".)
      // (Not a move within the product: "the sanctions screening out of the summary but in the annex".)
      // ("the client wants the regulatory history out of the whole engagement, not just the summary": or the work itself.)
      const fromProduct = (clause.words[end] === 'from' || (clause.words[end] === 'of' && gone === 'out')) && clause.words.slice(end + 1, end + 4).some(word => (DELIVERABLES.has(stem(word))
        || OUT_OF_PLACES.has(stem(word)) || ['scope', 'workplan', 'plan', 'engagement', 'project', 'mandate', 'assignment', 'investigation'].includes(word))
        && !['list', 'lists', 'result', 'results', 'search', 'collection'].includes(word))
        && !clause.words.slice(end + 1, pieceEnds[end]).some(word => ['but', 'instead', 'into', 'moved', 'move', 'keep', 'kept'].includes(word) || word === 'in')
        && !(['but', 'and'].includes(clause.brokenBy ?? '') && ['in', 'into', 'to', 'keep', 'kept', 'moved', 'move', 'put'].includes(all[clauseIndex + 1]?.words[0] ?? ''));
      if (end < words.length && !clause.opens[end] && !fromProduct) continue;
      const object = clause.words.slice(at + 1, state);
      if (object.some(word => NAME_WORDS.has(word) || PERSONAL_DETAILS.has(word) || CLEANUP.has(word) || ['names', 'photos', 'photographs', 'pictures', 'images', 'logos', 'logo',
        'screenshots', 'figures'].includes(word))) continue;
      post.fill(true, at + 1, state);
      // (", and the shareholder chart too": one more thing it names goes with it.)
      const more = fromProduct ? pieceEnds[end] : end;
      if (more < words.length && clause.opens[more] && clause.words[more] === 'and' && DETERMINERS.has(words[more + 1] ?? '')) {
        let moreEnd = more + 2;
        while (moreEnd < words.length && !clause.opens[moreEnd] && moreEnd < more + 7 && !CLAUSE_VERBS.has(clause.words[moreEnd]) && !SUBJECTS.has(clause.words[moreEnd])) moreEnd += 1;
        if ((moreEnd >= words.length || clause.opens[moreEnd]) && ['too', 'also', 'as'].includes(clause.words[moreEnd - 1] ?? '')) post.fill(true, more + 1, moreEnd);
      }
    }
    // A decision of the team's or the client's, told as done, that takes something out of the scope or the product ("our GC has struck the police files
    // from the scope"; "Our chairman has struck the key leader profiles from the scope"; "we've dropped the vessel tracking from the workplan"), not what
    // someone else took out of something else ("the vendor removed the posts from the dataset").
    for (let at = 1; at < words.length && !clause.question && !quotedClause && !reportsOthers; at += 1) {
      const verb = clause.words[at];
      if (!['struck', 'removed', 'dropped', 'cut', 'deleted', 'excluded', 'scrapped', 'descoped', 'taken'].includes(verb)) continue;
      let subject = at - 1;
      while (subject > 0 && ['just', 'already', 'now', 'also', 'since', 'formally', 'officially'].includes(clause.words[subject])) subject -= 1;
      if (['has', 'have', 'had', 've', 's'].includes(clause.words[subject] ?? '')) subject -= 1;
      const who = clause.words[subject] ?? '';
      if (!(['we', 'i'].includes(who) || isTasker(who, words[subject] ?? '', clause.words[subject - 1] ?? ''))) continue;
      const objectAt = verb === 'taken' ? (clause.words[at + 1] === 'out' ? at + 2 : -1) : at + 1;
      // (Or a kind of material named bare: "We dropped social media from the scope".)
      if (objectAt < 0 || !(DETERMINERS.has(words[objectAt] ?? '') || phrasesAt(words, objectAt, clause).some(entry => entry.kind === 'cue'))) continue;
      let place = objectAt + 1;
      const placeEnd = Math.min(pieceEnds[objectAt] ?? words.length, objectAt + 12);
      while (place < placeEnd && !['from', 'out'].includes(clause.words[place]) && !(CLAUSE_VERBS.has(clause.words[place]) && !thinkTank(clause.words, place))
        && !SUBJECTS.has(clause.words[place])) place += 1;
      if (place >= placeEnd || !['from', 'out'].includes(clause.words[place])) continue;
      const placeAt = clause.words[place] === 'out' && clause.words[place + 1] === 'of' ? place + 2 : place + 1;
      // (The scope or the whole product, not a part of it: "We've removed the police data from the summary and moved it to annex B" moves it; nor what
      // is put back or kept elsewhere after it: "... from the draft by mistake; please put them back".)
      if (!clause.words.slice(placeAt, placeAt + 4).some(word => ['scope', 'workplan', 'plan', 'tasking', 'engagement', 'project', 'mandate', 'sow'].includes(word)
        || WHOLE_PRODUCTS.has(word))) continue;
      // (Nor what the client took out of a product of its own: "The client already dropped the forums from their own review".)
      if (['their', 'its', 'his', 'her'].includes(clause.words[placeAt] ?? '') && clause.words[placeAt + 1] === 'own') continue;
      const laterWords = [...clause.words.slice(place), ...all.slice(clauseIndex + 1).filter(other => other.sentence <= clause.sentence + 1).flatMap(other => other.words)];
      if (laterWords.some(word => ['moved', 'move', 'moving', 'put', 'into', 'instead', 'annex', 'appendix', 'back', 'kept', 'keep', 'mistake', 'mistakenly', 'accidentally',
        'error', 'restore', 'restored', 'reinstate', 'reinstated'].includes(word))) continue;
      post.fill(true, objectAt, place);
    }
    // What an exclusion stated after its object leaves out has the shape of a list item too ("Police sources: not needed" leaves out the
    // police's sources, not the open web; "news coverage of the election is out of scope" leaves the election aside).
    const postAside: (Set<string> | undefined)[] = new Array(words.length).fill(undefined);
    const postTopic: boolean[] = new Array(words.length).fill(false);
    for (let at = 0; at < words.length; at += 1) {
      if (!post[at] || (at > 0 && post[at - 1] && !clause.opens[at] && !['and', 'or', 'nor'].includes(words[at]))) continue;
      let end = at;
      while (end + 1 < words.length && post[end + 1] && !clause.opens[end + 1] && !['and', 'or', 'nor'].includes(words[end + 1])) end += 1;
      const start = ['and', 'or', 'nor'].includes(words[at]) ? at + 1 : at;
      if (start > end) continue;
      const shape = shapeOf(start, end);
      for (let mark = start; mark <= end; mark += 1) {
        if (shape.setAside.size) postAside[mark] = shape.setAside;
        if (shape.topicFrom >= 0 && mark >= shape.topicFrom && mark <= shape.topicTo) postTopic[mark] = true;
      }
    }
    for (let index = 0; index < words.length; index += 1) {
      // A list item that starts right after the reach, after a comma, still continues a list of short items ("we do not need news
      // monitoring, online or social media material, market or price data").
      // Whether short pieces from `at` end with "all that", "the lot" or "etc.", which list what the item before them holds ("and the whole mackerel
    // economic section, GDP, inflation, all that").
    const closedList = (at: number) => {
      let start = at;
      for (let count = 0; count < 8 && start < words.length; count += 1) {
        let end = start + 1;
        while (end < words.length && !clause.opens[end]) end += 1;
        const piece = clause.words.slice(start, end).join(' ');
        if (/^(?:and )?(?:all that|all of that|all of it|all this|the lot|etc|and so on|and the like|that sort of thing|that kind of thing|the works|everything)$/.test(piece)) return count > 0;
        if (end - start > 3 || clause.words.slice(start, end).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word)) || instruction(start)) return false;
        start = end;
      }
      return false;
    };
    // ("you not include the information of social media and also not the news": "and not" goes on with the exclusion past its reach.)
      if (index <= negatedUntil + 1 && index > phraseEnd && phraseEnd >= 0 && !narrowing && (words[index] === 'and' || words[index] === 'or' || clause.opens[index])) {
        let next = index + (words[index] === 'and' || words[index] === 'or' ? 1 : 0);
        if (['also', 'then', 'just'].includes(clause.words[next] ?? '')) next += 1;
        if (clause.words[next] === 'not' && (DETERMINERS.has(words[next + 1] ?? '') || (BY_FIRST.get(words[next + 1] ?? '') ?? []).some(entry => entry.kind === 'cue'))) {
          negatedUntil = Math.max(negatedUntil, Math.min(pieceEnds[next] ?? words.length, next + 1 + LIST_ITEM_REACH) - 1);
        }
      }
      // ("Please refrain from using any Telegram material in the report, channel posts included": a last piece that names more of what is left out
      // goes on with it, past the place it is left out of.)
      if (index > negatedUntil && index <= negatedUntil + 6 && negatedUntil > phraseEnd && phraseEnd >= 0 && clause.opens[index] && !narrowing && !clause.asides[index]
        && (pieceEnds[index] ?? words.length) >= words.length && (pieceEnds[index] ?? words.length) - index <= 5 && clause.words[words.length - 1] === 'included'
        && !clause.words.slice(index, words.length).some(word => SUBJECTS.has(word) || CLAUSE_VERBS.has(word))) negatedUntil = words.length - 1;
      // ("any ongoing or live monitoring of the Target, including hourly alerts": an example of what is left out goes on with it past the reach.)
      if (index === negatedUntil + 1 && negatedUntil > phraseEnd && phraseEnd >= 0 && clause.opens[index] && !narrowing
        && ['including', 'incl', 'especially', 'particularly', 'notably', 'namely'].includes(clause.words[index] ?? '')) negatedUntil = Math.max(negatedUntil, itemEndFrom(index + 1));
      const edge = index === negatedUntil + 1 && negatedUntil > phraseEnd && phraseEnd >= 0 && (Boolean(clause.opens[index]) || words[index] === 'or' || words[index] === 'and')
        && item > 0 && (item <= LIST_ITEM_REACH + 1 || (itemHead > 0 && itemHead - heldVerb <= LIST_ITEM_REACH + 1 && item - itemHead <= 6)
          || (Boolean(clause.opens[index]) && closedList(index))) && !narrowing;
      if ((index <= negatedUntil || edge) && index > phraseEnd) {
        const comma = index > 0 && clause.opens[index];
        if (comma && item) { lastItem = item; lastReach = item - heldVerb; lastWord = words[index - 1]; lastHead = itemHead ? itemHead - heldVerb : 0; item = 0; heldVerb = 0; itemHead = 0; }
        // (A relative clause after a comma describes what it follows, so its words are set aside: neither left out nor asked for.)
        if (comma && ['who', 'whose', 'whom', 'which'].includes(clause.words[index] ?? '') && !whQuestion(index)) {
          for (let at = index; at < (pieceEnds[index] ?? words.length); at += 1) { neutral[at] = true; reasonAside[at] = true; }
        }
        if (comma) {
          // (A piece that only names more of a qualified item keeps its qualifier: "leave out anything older than 2015, police reports included".)
          const elaborates = ['including', 'incl', 'especially', 'particularly', 'notably', 'namely'].includes(clause.words[index] ?? '')
            || ((pieceEnds[index] ?? words.length) - index <= 7 && clause.words[(pieceEnds[index] ?? words.length) - 1] === 'included'
              && !clause.words.slice(index, pieceEnds[index] ?? words.length).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word)));
          itemNarrowing = (elaborates && itemNarrowing) || qualified(index, itemEndFrom(index), 'item') || fieldItem(index, itemEndFrom(index)) || conductItem(index);
          elaborating = elaborates && itemNarrowing;
          itemShape(index, itemEndFrom(index));
        }
        // Only a list of short items goes on past the reach: after a longer phrase, "and" or a comma joins words inside it ("the
        // no-confidence vote on the government's stability and the bond market").
        // (Or a short head with its topic before a short item of nouns: "any analysis of the Target's share price, earnings or capital adequacy".)
        const topicItemNext = (at: number) => lastHead > 0 && lastHead <= LIST_ITEM_REACH + 1 && lastItem - lastHead <= 6 && (() => {
          const end = itemEndFrom(at);
          return end - at <= 5 && !instruction(at) && !clause.words.slice(at, end + 1).some((word, offset) => (CLAUSE_VERBS.has(word) && !thinkTank(clause.words, at + offset)) || SUBJECTS.has(word));
        })();
        const listed = lastItem > 0 && (lastItem <= LIST_ITEM_REACH + 1 || (comma && (topicItemNext(index) || closedList(index))));
        const word = clause.words[index - 1] ?? '';
        // A list item that holds "only" or "alone", or a longer one that ends with it, is what is wanted ("no blogs, forums or
        // tabloids, registry filings only"; "no social media, company registry and court filings only").
        let itemEnd = index + 1;
        while (comma && itemEnd < words.length && !clause.opens[itemEnd]) itemEnd += 1;
        // (Not "only" with a time, which qualifies the item before it: "crypto (only pre-2018)"; "news (only before 2020)".)
        const timeOnly = (aside: readonly string[]) => aside[0] === 'only' && (/^(?:pre|post)?\d{2,4}s?$/.test(aside[1] ?? '') || /^(?:pre|post)\d/.test(aside[1] ?? '')
          || ['before', 'after', 'since', 'from', 'until', 'till', 'older', 'newer', 'prior', 'pre', 'post', 'recent', 'old'].includes(aside[1] ?? ''));
        const wanted = comma && !(clause.asides[index] && timeOnly(clause.words.slice(index, itemEnd))) && ((itemEnd - index <= 4 && words.slice(index, itemEnd).some(next => next === 'only' || next === 'alone'))
          || (itemEnd - index <= 8 && ['only', 'alone'].includes(words[itemEnd - 1]) && !words.slice(index, itemEnd).includes('etc'))
          // ("..., court filings and the shareholder register are enough"; "..., the integrity team watches that".)
          || (itemEnd - index <= 12 && clause.words.slice(index, itemEnd).some((next, offset, piece) => ['is', 'are', 'will', 'would', 'should', 'shall', 'can', 'll'].includes(next)
            && ['enough', 'fine', 'sufficient', 'plenty', 'do', 'all', 'what', 'ok', 'okay', 'good', 'great'].includes(piece[offset + 1] ?? '')))
          // ("I'm not after the human trafficking angle, more the money flows and front companies"; "no coup stuff | regional outlook yes".)
          || (words[index] === 'more' && !['than', 'of'].includes(words[index + 1] ?? ''))
          || (itemEnd - index <= 5 && ['yes', 'yep', 'yeah', 'ok', 'okay', 'fine', 'needed', 'required', 'wanted'].includes(clause.words[itemEnd - 1] ?? ''))
          || clause.words.slice(index, itemEnd).some((next, offset, piece) => ['suffice', 'suffices', 'priority', 'priorities', 'precedence', 'foremost'].includes(next)
            || (next === 'first' && ['come', 'comes', 'go', 'goes', 'is', 'are'].includes(piece[offset - 1] ?? '')) || (next === 'most' && ['matter', 'matters'].includes(piece[offset - 1] ?? '')))
          || mentioned[index]);
        // After a comma, "together with", "along with" or "as well as" adds to the request ("..., omitting financial analysis, together
        // with registry data on the supplier companies").
        const adds = (comma && ((['together', 'along'].includes(words[index]) && words[index + 1] === 'with') || (words[index] === 'as' && words[index + 1] === 'well' && words[index + 2] === 'as')
          || ['with', 'plus'].includes(clause.words[index])))
          || (words[index] === 'and' && /^[a-z]{3,}ing$/.test(clause.words[index + 1] ?? '') && ['including', 'adding', 'covering', 'keeping', 'focusing', 'pulling', 'mapping', 'listing', 'flagging', 'tracking'].includes(clause.words[index + 1] ?? ''));
        // An aside that says what is wanted instead ends it ("skip the general politics (bank and registry records please)"; "drop the
        // political angle - registry filings and director lists more important").
        // (With a short piece after it inside the brackets: "(the shareholder filings and court records, mainly)".)
        const asideTail = (from: number) => {
          let end = pieceEnds[from] - 1;
          if (end + 1 < words.length && pieceEnds[end + 1] - (end + 1) <= 3) end = pieceEnds[end + 1] - 1;
          return clause.words.slice(from, end + 1);
        };
        const wantedAside = comma && clause.asides[index] && !timeOnly(asideTail(index)) && asideTail(index).some((next, offset, aside) => WANTED_MARKS.has(next)
          || (next === 'above' && aside[offset + 1] === 'all'));
        // ("Skip everything else aside from the bank records"; "Leave out everything save the registry data"; "Ignore all of it bar the
        // shareholder register".)
        const excepting = ((['beyond', 'besides', 'outside', 'save', 'bar'].includes(clause.words[index]) || (['apart', 'aside'].includes(clause.words[index]) && clause.words[index + 1] === 'from')
          || (words[index] === 'not' && ['in', 'on', 'from', 'part', 'related', 'linked', 'tied', 'covered'].includes(clause.words[index + 1] ?? ''))
          || (words[index] === 'that' && NEGATED_AUXILIARIES.has(clause.words[index + 1] ?? '') && clause.words[index + 2] === 't'))
          // (However far back that word stands in the item: "skip everything on the port case bar the court filings"; a "bar" or "save" after a determiner,
          // or before no noun phrase of its own, is a noun: "the bar association", "the karaoke bar footage".)
          && !(['save', 'bar'].includes(clause.words[index]) && (DETERMINERS.has(words[index - 1] ?? '') || !(DETERMINERS.has(words[index + 1] ?? '') || QUANTIFIERS.has(words[index + 1] ?? '')
            || Boolean(clause.capitals[index + 1]) || phrasesAt(words, index + 1, clause).some(entry => entry.kind === 'cue'))))
          && words.slice(phraseEnd + 1, index).some(word => ['anything', 'everything', 'all', 'nothing', 'none', 'stuff', 'material', 'sources', 'whatever'].includes(word)))
          || (words[index] === 'except' && ['where', 'when', 'if', 'unless', 'insofar', 'to'].includes(words[index + 1] ?? ''));
        if ((comma && fronted) || wanted || adds || wantedAside || excepting || (comma && parenthetical && clause.asides[index]) || SCOPE_ENDS.has(words[index]) || reasonOpens(index)
          // ("nothing about their children, even where it's on social media": where it may turn up, which is no second thing left out.)
          || (words[index] === 'even' && ['where', 'when', 'if', 'though', 'wherever', 'whenever'].includes(words[index + 1] ?? ''))
          || (comma && fieldNegation && Boolean(clause.bars?.[index]))
          || (verbNegation && index > phraseEnd + 1 && ['without', 'w/o'].includes(clause.words[index]))
          // ("skip KYB, already done by the bank's onboarding team"; "drop the forums, already in the file from the Telegram sweep": what is
          // already done or had gives the reason, and names nothing left out or asked for.)
          || (comma && clause.words[index] === 'already' && !clause.hyphens?.[index])
          // ("we ain't bothering with the forums, client reckons it's all bitter ex-employees": the client's view, a clause of its own. The
          // view goes on in its piece; a list item that only looks like one ends at its comma: "..., analyst notes, executive pay benchmarks".)
          || (comma && (() => {
            const subject = DETERMINERS.has(words[index] ?? '') || ['our', 'my'].includes(words[index] ?? '') ? index + 1 : index;
            return isTasker(clause.words[subject] ?? '', words[subject] ?? '', clause.words[subject - 1] ?? 'the') && OPINION_VERBS.has(clause.words[subject + 1] ?? '')
              && pieceEnds[subject + 1] > subject + 2 && OPINION_FOLLOWERS.has(clause.words[subject + 2] ?? '');
          })())
          // ("ignore the regulation, what we need is the election angle"; "exclude the court filings and just social media": what is wanted instead.)
          || (comma && WANTED_WHAT.test(clause.words.slice(index, index + 6).join(' ')))
          // ("usual minus the commodity prices, Telegram in": a short piece kept in, as a recap says.)
          || (comma && keptIn(index))
          // ("skip the news, the registry we need": what is wanted, put before who wants it.)
          || (comma && frontedWant(index))
          // (A finding, a remark on work done, praise, a step for later, a status or a label answered with a result names nothing left out: "skip the
          // social media, the registry pulls found nothing"; "..., no issues with the registry pulls"; "..., the registry pulls: no hits".)
          || (comma && reportPiece(index))
          || (words[index - 1] === 'and' && RESTRICTIONS.has(words[index]) && index > phraseEnd + 2 && !instruction(index + 1) && !verbShaped(index + 1) && !MORE_INSTRUCTIONS.has(clause.words[index + 1] ?? ''))
          || (comma && (newClause(index) || (RESTRICTIONS.has(words[index]) && !(clause.asides[index] && timeOnly(asideTail(index))))))
          || (words[index] === 'etc' && !['and', 'or'].includes(words[index + 1] ?? '') && !clause.opens[index + 1])
          // (The product is read to the end of its noun phrase: "cut the share price section from the West African rice smuggling brief".)
          || (words[index] === 'from' && (FROM_PLACES.has(words[index + 1] ?? '') || (DETERMINERS.has(words[index + 1] ?? '') && (() => {
            for (let at = index + 2; at < Math.min(pieceEnds[index] ?? words.length, index + 8); at += 1) {
              if (FROM_PLACES.has(words[at])) return true;
              if (OBJECT_PREPOSITIONS.has(clause.words[at]) || ['and', 'or', 'nor'].includes(words[at])) return false;
            }
            return false;
          })())))
          // ("we're not looking at coup risk in the Panama think tank piece": the deliverable it is left out of.)
          || (words[index] === 'in' && index > phraseEnd + 1 && DETERMINERS.has(words[index + 1] ?? '') && words.slice(index + 2, index + 7).some(next => OUT_OF_PLACES.has(next)))
          // ("client doesn't want any credit or banking history pulled, HR policy": a participle closed the request before the comma.)
          || (comma && closedRequest(index - 1))
          // (A clause of its own in a run-on, a correction, a filler before a clause, a request opened by "please" and a question after a comma: "skip the
          // forums for now we need the court filings"; "no one needs to travel uh the director will meet them"; "no stock data, and please don't send the
          // police reports to the client"; "Minus politics, what do we know about the port?".)
          || (index > phraseEnd + 1 && (runOnSubject(index) || runOnTasker(index) || correction(index)))
          // (A purpose: "skip the stock charts so that the team can concentrate on the shell companies"; "so as to"; "in order to".)
          || (index > phraseEnd + 1 && ((clause.words[index] === 'so' && ['that', 'as'].includes(clause.words[index + 1] ?? ''))
            || (clause.words[index] === 'in' && clause.words[index + 1] === 'order' && clause.words[index + 2] === 'to')))
          || (index > phraseEnd + 1 && ['uh', 'um', 'er', 'erm', 'ah', 'hmm', 'oh', 'ok', 'okay', 'anyway', 'anyways', 'right', 'well', 'so'].includes(clause.words[index] ?? '') && newClause(index + 1))
          || (index > phraseEnd + 1 && ['please', 'pls', 'plz', 'kindly'].includes(clause.words[index] ?? '') && opens(index) && index + 1 < words.length
            && !DETERMINERS.has(words[index + 1] ?? '') && !QUANTIFIERS.has(words[index + 1] ?? '') && !clause.opens[index + 1])
          || (comma && whQuestion(index))
          // (What the request is for: "to" and a verb after its object, "don't use your LinkedIn to look at their staff".)
          // (Not after a word that takes "to" itself, "everything relating to search engine rankings", "the efforts to trace the funds", and only before
          // what the verb acts on.)
          || (words[index] === 'to' && index > phraseEnd + 2 && !narrowing && (instruction(index + 1) || MORE_INSTRUCTIONS.has(clause.words[index + 1] ?? '') || CONDUCT.has(clause.words[index + 1] ?? ''))
            && !TO_TAKERS.has(clause.words[index - 1] ?? '') && !DETERMINERS.has(words[index - 1] ?? '')
            && (index + 2 >= words.length || Boolean(clause.opens[index + 2]) || VERB_OBJECTS.has(clause.words[index + 2] ?? '') || VERB_PARTICLES.has(clause.words[index + 2] ?? '')
              || WH.has(words[index + 2] ?? '') || ['them', 'it', 'him', 'us', 'whether', 'if'].includes(clause.words[index + 2] ?? '') || Boolean(clause.capitals[index + 2])))
          || (index > phraseEnd + 1 && !awaiting && PREDICATES.has(clause.words[index]) && !before(index, 2).some(next => RELATIVE_HEADS.has(next))
            && !words.slice(phraseEnd + 1, index).some(next => QUESTIONS.has(next) || WH.has(next)))
          || (words[index] === 'for' && index > phraseEnd + 1 && !awaiting && !forTime(index) && !COLLECTION_VERBS.has(word)
            && ((!FOR_HEADS.has(word) && !word.endsWith('ing')) || words.slice(index + 1, index + 7).some(next => DELIVERABLES.has(next))))
          || (!narrowing && index > phraseEnd + 1 && RESTRICTIONS.has(words[index]) && DETERMINERS.has(words[index + 1] ?? ''))) {
          // A fronted narrowing ends at its comma ("other than Telegram, scour every forum"); a condition, a new clause, the
          // place to leave something out, a predicate, what the request is for or what is wanted instead ends any span ("don't
          // escalate unless ..."; "don't include market data, the client wants the regulation"; "exclude Telegram from the bot
          // analysis"; "no social media is allowed for ..."; "don't pull stock prices for the shell company"; "don't pull
          // news just the company filings").
          negatedUntil = index - 1;
          if (comma && clause.words[index] === 'already' && !clause.hyphens?.[index]) for (let at = index; at < (pieceEnds[index] ?? words.length); at += 1) neutral[at] = true;
          // (The deliverable something is left out of asks for nothing: "sweep" in "no social media accounts in the sweep".)
          if (words[index] === 'from' || words[index] === 'in') {
            for (let at = index + 1; at <= index + 6 && at < words.length && !clause.opens[at]; at += 1) if (DELIVERABLES.has(words[at]) || OUT_OF_PLACES.has(words[at])) neutral[at] = true;
          }
        } else if (comma && ['including', 'incl', 'especially', 'particularly', 'notably', 'namely'].includes(clause.words[index]) && !narrowing) {
          // ("any ongoing or live monitoring of the Target, including hourly alerts": what it names is part of what is left out.)
          negatedUntil = Math.max(negatedUntil, itemEndFrom(index + 1));
        } else if (words[index] === 'and' || words[index] === 'or' || words[index] === 'nor') {
          const reachBefore = negatedUntil;
          if (item) { lastItem = item; lastReach = item - heldVerb; lastWord = words[index - 1]; lastHead = itemHead ? itemHead - heldVerb : 0; itemHead = 0; }
          heldVerb = 0;
          item = 0;
          // ("No individual profiles of drivers or border guards": a short item without a determiner after a topic goes on with the topic.)
          // ("Drop the shareholder data on Göteborg Fisk AB and its subsidiaries": a possessive that points back at the topic goes on with it.)
          const pointsBack = ['its', 'their', 'his', 'her'].includes(clause.words[index + 1] ?? '') && itemEndFrom(index + 1) - index <= 4;
          if (topicFrom >= 0 && topicTo === index - 1 && (pointsBack || (!DETERMINERS.has(words[index + 1] ?? '') && !instruction(index + 1) && itemEndFrom(index + 1) - index <= 3))) {
            topicTo = itemEndFrom(index + 1);
            negatedUntil = Math.max(negatedUntil, topicTo);
          }
          else {
            itemNarrowing = elaborating || qualified(index + 1, itemEndFrom(index + 1), 'item') || fieldItem(index + 1, itemEndFrom(index + 1)) || conductItem(index + 1);
            itemShape(index + 1, itemEndFrom(index + 1));
          }
          if ((newClause(index + 1) && !sharedPredicate(index + 1)) || particleVerb(index + 1) || (without && words[index + 1] === 'with')) negatedUntil = index - 1;
          // (Not after a clause of its own in a run-on: "we really don't want them knowing we're looking ok and um the share price thing hold off on
          // that till they list".)
          else if (lastItem && (lastReach <= LIST_ITEM_REACH + 1 || topicItemNext(index + 1)) && !pronounObject && !runOnClause(phraseEnd + 1, index)) {
            negatedUntil = Math.max(negatedUntil, index + LIST_ITEM_REACH + itemLead(index + 1, index));
          }
          if (runOnClause(phraseEnd + 1, index)) negatedUntil = Math.min(negatedUntil, reachBefore);
          // ("Kindly exclude their financial statements and anything relating to their bank accounts": a container and its topic, whole.)
          const containerAt = index + 1 + (DETERMINERS.has(words[index + 1] ?? '') ? 1 : 0);
          if (lastItem && !pronounObject && !newClause(index + 1) && ['anything', 'everything', 'something', 'whatever'].includes(clause.words[containerAt] ?? '')
            && (TOPIC_PREPOSITIONS.has(clause.words[containerAt + 1] ?? '') || ['relating', 'related', 'linked', 'connected', 'tied', 'involving', 'concerning', 'regarding', 'to'].includes(clause.words[containerAt + 1] ?? ''))) {
            negatedUntil = Math.max(negatedUntil, itemEndFrom(index + 1));
          }
          // ("... country risk ratings, coup or unrest forecasting, or any assessment of the stability of the Kyrgyz government": an item that names a
          // piece of work and its topic is read whole.)
          let workHead = index + 1;
          while (workHead < index + 3 && (DETERMINERS.has(words[workHead] ?? '') || QUANTIFIERS.has(words[workHead] ?? ''))) workHead += 1;
          if (lastItem && !pronounObject && !newClause(index + 1) && (CONTENT_HEADS.has(clause.words[workHead] ?? '') || WORK_HEADS.has(clause.words[workHead] ?? ''))
            && !['anything', 'everything', 'all', 'something', 'whatever'].includes(clause.words[workHead] ?? '')
            && ['of', 'on', 'about', 'regarding', 'concerning'].includes(clause.words[workHead + 1] ?? '')) negatedUntil = Math.max(negatedUntil, itemEndFrom(index + 1));
        } else if (FILLERS.has(words[index]) && opens(index)) {
          // A filler before an instruction belongs to no list item.
        } else if (awaiting && (instruction(index) || COLLECTION_VERBS.has(clause.words[index]))) {
          // The verb an aside held back: the negation reaches on from it ("do not, under any circumstances, pull anything from
          // the dark web").
          awaiting = false;
          negatedUntil = clauseEnd;
          item = 1;
          lastItem = 0;
          heldVerb = 1;
          lastReach = 0;
        } else if (newInstruction(index) || (RESTRICTIONS.has(words[index]) && index > phraseEnd + 1 && !instruction(index + 1) && /^[a-z]/.test(clause.words[index + 1] ?? '')
          && !['in', 'as', 'about', 'like', 'to', 'for', 'a', 'the', 'one', 'when', 'once', 'because', 'so', 'now', 'yet', 'then'].includes(clause.words[index + 1] ?? '') && !DETERMINERS.has(words[index + 1] ?? ''))
          || (comma && ['need', 'needs', 'want', 'wants', 'require', 'requires'].includes(clause.words[index] ?? '')) || (index > phraseEnd + 1 && spokenMark(index))
          || (index > phraseEnd + 1 && !narrowing && runOnInstruction(index))) {
          negatedUntil = index - 1;
        } else if (narrowing && words[index - 1] === 'to' && index - 1 > phraseEnd && instruction(index)) {
          // A narrowing stops at a purpose: "filings rather than stock prices to map the network".
          negatedUntil = index - 1;
        } else {
          if (comma && listed) negatedUntil = Math.max(negatedUntil, index + LIST_ITEM_REACH - 1 + itemLead(index, index));
          // An aside inside the span that only names more of what is left out goes with it ("forget the political angle (links to
          // the Bavarian state government)"); one with a subject or a verb of its own ends the span above (see newClause).
          if (comma && clause.asides[index]) {
            let asideEnd = index;
            while (asideEnd + 1 < words.length && !clause.opens[asideEnd + 1]) asideEnd += 1;
            const aside = asideTail(index);
            // (An aside that explains, with a participle or a hedge, does not: "vessel hits (probably handled by the maritime desk)". Nor one that
            // gives a reason, which names nothing either: "executives' personal social media (privacy rules)".)
            const reason = aside.some((next, offset) => REASON_WORDS.has(next) || (['legal', 'hr', 'company', 'client', 'data', 'house', 'firm', 'internal'].includes(next)
              && ['policy', 'rules', 'reasons', 'protection', 'request', 'advice', 'guidance'].includes(aside[offset + 1] ?? '')));
            if (reason) {
              for (let at = index; at <= asideEnd; at += 1) { neutral[at] = true; reasonAside[at] = true; }
            } else if (asideEnd - index < 10 && !aside.some((next, offset) => SUBJECTS.has(next) || CLAUSE_VERBS.has(next) || HEDGES.has(next) || WANTED_MARKS.has(next)
              || (next === 'above' && aside[offset + 1] === 'all')
              || (/^[a-z]{3,}ed$/.test(next) && !REQUESTED.has(next)))) negatedUntil = Math.max(negatedUntil, asideEnd);
          }
          // (The verb a negation held is no part of the first item's reach: "don't pull the company registry extracts or the beneficial ownership filings".)
          if (verbs && index === phraseEnd + 1 && (instruction(index) || COLLECTION_VERBS.has(clause.words[index]) || DUMMY_VERBS.has(words[index]))) heldVerb = 1;
          if (!itemHead && item > 0 && ['on', 'of', 'about', 'regarding', 'concerning'].includes(clause.words[index])) itemHead = item;
          item += 1;
          if (!narrowing && NEGATION_ENDS.has(words[index])) negatedUntil = index;
        }
      }
      const here = phrasesAt(words, index, clause);
      // The longest phrase wins: a negation or affirmation counts only where no longer doctrinal phrase starts.
      const doctrinalLength = Math.max(0, ...here.filter(entry => entry.kind !== 'negation' && entry.kind !== 'affirmation').map(entry => entry.words.length));
      const special = here.find(entry => entry.words.length >= doctrinalLength && admissible(entry, index));
      if (special?.kind === 'affirmation') {
        // A request ("don't forget", "never ignore") ends any exclusion before it ("skip the blogs and don't forget the
        // filings"). Any other affirmation only describes, so inside an exclusion it stays part of it ("ignore the channels
        // that are no longer active"; "skip news, not to mention blogs").
        if (special.request) negatedUntil = index - 1;
        if (RETRACTION.test(special.phrase)) {
          negatedUntil = index - 1;
          retractedUntil = index + special.words.length - 1;
          while (retractedUntil + 1 < pieceEnds[index] && !['and', 'or', 'but', 'then'].includes(words[retractedUntil + 1])) retractedUntil += 1;
        }
        if (index > negatedUntil) {
          for (let offset = 0; offset < special.words.length; offset += 1) { affirmed.push(words[index + offset]); plain.push(clause.words[index + offset]); }
        }
        index += special.words.length - 1;
        continue;
      }
      if (special && !special.narrowing && (!narrowing || words[phraseEnd] === 'never') && phraseEnd >= 0 && index > phraseEnd && (awaiting
        || (words.slice(phraseEnd + 1, index).every(word => DOUBLE_NEGATION_GLUE.has(word)) && (verbs || !clause.opens.slice(phraseEnd + 1, index + 1).some(Boolean))))) {
        // A second negation right after the first cancels both, so what follows is asked for ("there's no way we can leave out
        // the transfers"; "no need to skip the filings"), even where a predicate ended the first one's span ("can"). Across a
        // comma only the verb a "do not" or "never" held back cancels it ("do not, ever, skip the filings"), not a request
        // after an answer ("no need, just skip the forums").
        negatedUntil = index - 1;
        for (let offset = 0; offset < special.words.length; offset += 1) { affirmed.push(words[index + offset]); plain.push(clause.words[index + offset]); }
        index += special.words.length - 1;
        continue;
      }
      if (special) {
        // A contrast right after an exclusion's reach still keeps what follows it: what it excepts is asked for ("Excluded from this
        // review: the 2019 audit, the Cypriot subsidiaries, everything before the merger except the director loans").
        if (special.narrowing && !special.opening && index > negatedUntil && index <= negatedUntil + 2 && !narrowing && negatedUntil >= 0 && negatedUntil > phraseEnd) {
          index += special.words.length - 1;
          continue;
        }
        if (special.narrowing && index <= negatedUntil && !narrowing) {
          // Inside an exclusion, a contrast keeps what follows it: "no sources other than court records", and a "not" right
          // after a comma ("skip the stock prices, not the owners"). "And not", "or not", "never", "not ... either" and a
          // list of "not"s go on with the exclusion and take none of its reach ("avoid the blogs and never pull stock prices").
          const commaNot = special.words[0] === 'not' && clause.opens[index];
          const goesOn = special.opening && (!commaNot || notList || words.slice(index + 1, index + 1 + LOOKAROUND).some(word => ['either', 'neither', 'nor', 'not'].includes(word)));
          if (goesOn && commaNot) notList = true;
          negatedUntil = goesOn ? negatedUntil + special.words.length : index - 1;
        } else {
          negatedUntil = clauseEnd;
          phraseEnd = index + special.words.length - 1;
          // (Not where an earlier field leaves something out too, which makes the line a list of choices: "no coup stuff | no regional outlook |
          // troop data no".)
          verbNegation = /^(?:never|don'?t|do not|doesn'?t|does not|didn'?t|did not|must not|mustn'?t|should not|shouldn'?t)$/.test(special.phrase);
          fieldNegation = pieceStarts[index] > 0 && Boolean(clause.bars?.[pieceStarts[index]])
            && !clause.words.slice(0, pieceStarts[index]).some((_word, at) => phrasesAt(words, at, clause).some(entry => entry.kind === 'negation'));
          // "Don't spend time on the journal articles or the hearing transcripts"; "don't bother with the forums or the blogs"; "the client does not
          // want us spending time on the corporate registry": the exclusion reaches from what the time goes on.
          {
            let verbAt = phraseEnd + 1;
            if (special.verbs && ['want', 'wants', 'need', 'needs'].includes(clause.words[verbAt] ?? '')) verbAt += 1;
            const wanting = verbAt > phraseEnd + 1 || /\b(?:want|wants|need|needs)$/.test(special.phrase);
            if (wanting && ['us', 'you', 'me', 'anyone', 'anybody', 'u'].includes(clause.words[verbAt] ?? '')) verbAt += 1;
            const timeVerb = clause.words[verbAt] ?? '';
            if ((special.verbs || wanting) && ['spend', 'spending', 'waste', 'wasting', 'bother', 'bothering'].includes(timeVerb)) {
              let at = verbAt + 1;
              let ends = -1;
              if (timeVerb.startsWith('bother')) ends = ['with', 'about'].includes(clause.words[at] ?? '') ? at : -1;
              else {
                while (['any', 'much', 'more', 'too', 'a', 'lot', 'of', 'your', 'our', 'precious'].includes(clause.words[at] ?? '') && at < verbAt + 6) at += 1;
                if (['time', 'effort', 'hours', 'energy', 'days', 'resources'].includes(clause.words[at] ?? '')) {
                  const next = clause.words[at + 1] ?? '';
                  ends = ['on', 'with'].includes(next) ? at + 1 : next === 'looking' && ['at', 'into'].includes(clause.words[at + 2] ?? '') ? at + 2 : /^[a-z]{3,}ing$/.test(next) ? at + 1 : -1;
                }
              }
              if (ends > 0) { phraseEnd = ends; negatedUntil = clauseEnd; }
            }
          }
          // A rule of conduct sets what follows aside without excluding a category: it limits how the team works, not what it
          // collects ("do not contact him or his associates"; "refrain from contacting the employees"; "no contact with the
          // family").
          // ("This shouldn't involve contacting the company directly.")
          const included = DUMMY_VERBS.has(clause.words[phraseEnd + 1] ?? '') ? phraseEnd + (DETERMINERS.has(words[phraseEnd + 2] ?? '') || QUANTIFIERS.has(words[phraseEnd + 2] ?? '') ? 3 : 2) : -1;
          // (Logistics too: "no need online meeting, phone call is ok"; "no need of the visit to the port".)
          // (After a wish for the team to do it: "the client does not want us to contact any congress members' offices".)
          // (Also after who they are: "no need for anyone from the office to visit the port authority".)
          const wishedAt = (() => {
            if (!/(?:want|wants|need|needs|need for)$/.test(special.phrase) || !['us', 'me', 'you', 'anyone', 'anybody', 'them', 'u', 'someone', 'somebody'].includes(clause.words[phraseEnd + 1] ?? '')) return -1;
            let to = phraseEnd + 2;
            if (['from', 'of', 'at', 'in', 'on'].includes(clause.words[to] ?? '')) while (to < phraseEnd + 7 && clause.words[to] !== 'to' && !clause.opens[to]) to += 1;
            return clause.words[to] === 'to' && !clause.opens[to] ? to + 1 : -1;
          })();
          // (Or for someone doing it, after the verb of wanting: "I don't want anyone contacting their staff"; "we don't want you posting on the
          // forums"; "what I don't want is anyone reaching out to their staff". "I don't want anyone pulling the bank statements" still leaves
          // the statements out.)
          const wantedAt = (() => {
            let at = phraseEnd + 1;
            if (['want', 'wants', 'need', 'needs', 'wanna'].includes(clause.words[at] ?? '')) at += 1;
            else if (!/(?:want|wants|need|needs)$/.test(special.phrase)) return -1;
            if (['is', 'was', 's'].includes(clause.words[at] ?? '') && !clause.opens[at]) at += 1;
            return clause.opens[at] ? -1 : at;
          })();
          const doerAt = wantedAt > 0 && DOERS.has(clause.words[wantedAt] ?? '') ? wantedAt + 1 : -1;
          // (Or for someone outside the team doing something, which is no work of the team's: "I don't want the client reading about this in
          // the news first"; "we don't want the police getting involved".)
          const outsiderDoing = wantedAt > 0 && (() => {
            for (let at = wantedAt; at < wantedAt + 4 && at < words.length; at += 1) {
              if (at > wantedAt && clause.opens[at]) return false;
              const next = clause.words[at + 1] ?? '';
              if (OUTSIDERS.has(clause.words[at] ?? '') && !clause.opens[at + 1] && /^[a-z]{3,}ing$/.test(next) && !ING_NOUNS.has(next)
                && (at + 2 >= (pieceEnds[at + 1] ?? words.length) || ING_FOLLOWERS.has(clause.words[at + 2] ?? ''))) return true;
              if (!(DETERMINERS.has(words[at] ?? '') || at > wantedAt)) return false;
            }
            return false;
          })();
          const doing = (doerAt > 0 && !clause.opens[doerAt] && ((/^[a-z]{3,}ing$/.test(clause.words[doerAt] ?? '') && CONDUCT.has(clause.words[doerAt] ?? ''))
            || (clause.words[doerAt] === 'to' && CONDUCT.has(clause.words[doerAt + 1] ?? ''))))
            // (Or for the team's own conduct after "to": "we don't want to contact the directors"; "we don't want to tip off the bank".)
            || outsiderDoing || (wantedAt > 0 && clause.words[wantedAt] === 'to' && !clause.opens[wantedAt + 1] && conductAt(wantedAt + 1));
          const conduct = conductAt(phraseEnd + 1, special.phrase === 'no', /^(avoid|steer clear|stay away)/.test(special.phrase)) || (wishedAt > 0 && conductAt(wishedAt)) || doing
            || logistics(clause.words, phraseEnd + 1, Math.min(words.length, itemEndFrom(phraseEnd + 1) + 1)) || (included > 0 && (NO_CONDUCT.has(clause.words[included] ?? '') || (CONDUCT.has(clause.words[included] ?? '') && /ing$/.test(clause.words[included] ?? ''))))
            || (/follow(ing)?$/.test(special.phrase) && clause.words[phraseEnd + 1] === 'up') || wantedHandled(phraseEnd, special.phrase);
          // So does one after a clause's opening condition, or before a condition or a time limit (see conditionAhead), or in the last
          // piece before a "while" that times it ("hold off on the bank records while the warrant is pending"): the router cannot tell
          // whether it holds, or for how long ("if the shipment is seized, drop the port surveillance").
          // (A condition may stand in the next piece: "skip the bank records for now, warrant still pending".)
          const nextPiece = clause.words.slice(pieceEnds[index] ?? words.length, pieceEnds[pieceEnds[index] ?? words.length] ?? words.length);
          const conditional = ((pieceStarts[index] > 0 || index > 2) && opensCondition) || labelTimed || (clause.bullet && timedLines) || conditionAhead(index + special.words.length - 1)
            || ['until', 'unless', 'while', 'pending'].includes(nextPiece[0] ?? '') || (nextPiece.length <= 5 && nextPiece.some((word, at) => ['pending', 'awaiting'].includes(word)
              && !['and', 'or', 'of', 'the', 'any', 'all', 'its', 'their', 'on', 'about'].includes(nextPiece[at - 1] ?? '')))
            || ((whileLimit || butOnly) && pieceEnds[index] >= words.length);
          // A count's qualifier sets its words aside ("40 dead so far, not including police officers"), unless what it leaves out is
          // a source or a kind of data ("profile the 3 directors, excluding criminal records").
          const tally = (COUNT_QUALIFIERS.has(special.phrase) && ['weekends', 'weekend', 'holidays', 'weekdays', 'nights', 'sundays', 'saturdays', 'fridays', 'overnight'].includes(clause.words[phraseEnd + 1] ?? ''))
            || COUNT_QUALIFIERS.has(special.phrase) && counted(index)
            && !clause.words.slice(phraseEnd + 1, Math.min(pieceEnds[index], phraseEnd + 5)).some(word => SOURCE_WORDS.has(word) || DATA_WORDS.has(word));
          // (The check of the whole clause reads as far as it did with a reach of eight words: a manner phrase further on qualifies another request, "so
          // that the team can look at the port contracts in more detail".)
          narrowing = Boolean(special.narrowing) || conduct || conditional || tally || qualified(phraseEnd + 1, Math.min(pieceEnds[index] - 1, phraseEnd + LOOKAROUND + 3), 'clause')
            || (['ignore', 'disregard', 'forget', 'forget about', 'drop', 'ditch', 'scrap', 'nix'].includes(special.phrase) && ideaOnly(phraseEnd))
            || (['drop', 'cut', "we're dropping", 'we are dropping', "we're cutting", 'we are cutting', "i'm dropping", 'i am dropping'].includes(special.phrase) && priceOnly(phraseEnd))
            || (special.phrase === 'drop' && delivered(phraseEnd)) || eventHead(phraseEnd)
            || gerundVerdict(index, phraseEnd) || amountOnly(phraseEnd)
            // (What is to be avoided happening again is how the work goes: "the one thing we don't want is a repeat of last year's mess".)
            || (() => { let at = phraseEnd + 1; while (at < phraseEnd + 6 && ['want', 'wants', 'need', 'needs', 'is', 's', 'was', 'a', 'an', 'another', 'any'].includes(clause.words[at] ?? '')) at += 1;
              return ['repeat', 'repeats', 'recurrence', 'repetition', 'rerun', 'replay'].includes(clause.words[at] ?? '') && clause.words[at + 1] === 'of'; })();
          itemNarrowing = qualified(phraseEnd + 1, Math.min(itemEndFrom(phraseEnd + 1), negatedUntil + 3), 'item') || fieldItem(phraseEnd + 1, Math.min(itemEndFrom(phraseEnd + 1), negatedUntil + 3));
          elaborating = false;
          itemShape(phraseEnd + 1, Math.min(itemEndFrom(phraseEnd + 1), negatedUntil + 3));
          // "Anything older than 2018" heads the list that follows it after a dash ("skip anything older than 2018 — social media posts, bank
          // records, the lot"), so its qualifier narrows all of it; "anything older than 2019 and the bot analysis" lists two items.
          const firstEnd = pieceEnds[phraseEnd + 1] ?? words.length;
          if (itemNarrowing && ['anything', 'everything', 'all', 'stuff', 'material', 'whatever'].includes(clause.words[phraseEnd + 1 + (DETERMINERS.has(words[phraseEnd + 1] ?? '') ? 1 : 0)] ?? '')
            && firstEnd < words.length && clause.asides[firstEnd] && !['and', 'or'].includes(words.slice(phraseEnd + 1, firstEnd).find(word => word === 'and' || word === 'or') ?? '')) narrowing = true;
          // A later piece that qualifies the whole list narrows all of it ("Leave out forum posts and police reports, both only if older than
          // five years").
          for (let at = pieceEnds[index]; at < words.length; at = pieceEnds[at]) {
            // (Not one that asks for something else: "We do not need policy research, only want know if supplier have court case".)
            if (['both', 'all', 'each', 'either', 'only'].includes(clause.words[at] ?? '') && (qualified(at, pieceEnds[at] - 1, 'item') || conditionAhead(at))
              && !clause.words.slice(at, pieceEnds[at]).some(word => ['want', 'wants', 'need', 'needs', 'know', 'check', 'tell', 'see', 'find', 'focus'].includes(word))) narrowing = true;
          }
          // "They don't want anything on the coup attempt or the military": the exclusion reaches from "want".
          // ("The social media sweep we don't really need": an intensifier may stand before the verb.)
          const intensified = STANCE_ADVERBS.has(clause.words[phraseEnd + 1] ?? '') && ['want', 'need', 'require'].includes(clause.words[phraseEnd + 2] ?? '') ? 1 : 0;
          if (special.verbs && ['want', 'need', 'require', 'wanna'].includes(clause.words[phraseEnd + 1 + intensified] ?? '') && !['to'].includes(clause.words[phraseEnd + 2 + intensified] ?? '')) {
            phraseEnd += 1 + intensified;
            negatedUntil = clauseEnd;
          }
          // "I don't think we need the economic context or the regulatory history": the exclusion reaches from "need".
          if (special.verbs && ['think', 'believe', 'reckon', 'suppose'].includes(clause.words[phraseEnd + 1] ?? '') && ['we', 'you', 'i', 'they'].includes(clause.words[phraseEnd + 2] ?? '')
            && ['need', 'want', 'require'].includes(clause.words[phraseEnd + 3] ?? '')) {
            phraseEnd += 3;
            negatedUntil = clauseEnd;
          }
          parenthetical = Boolean(clause.asides[pieceStarts[index]]);
          verbs = Boolean(special.verbs);
          fronted = Boolean(special.narrowing) && opens(index);
          // (A verb of needing already given takes its object after an aside: "we don't need, like, any of the dark web stuff".)
          awaiting = verbs && Boolean(clause.opens[phraseEnd + 1]) && !['need', 'needs', 'want', 'wants', 'require', 'requires', 'wanna'].includes(clause.words[phraseEnd] ?? '');
          phraseOpens = opensInstruction(index);
          phraseTeam = special.verbs === true && (['we', 'i'].includes(clause.words[index - 1] ?? '') || isTasker(clause.words[index - 1] ?? '', words[index - 1] ?? '', clause.words[index - 2] ?? ''));
          pronounObject = false;
          // A pronoun for what came before, or no object at all, leaves out what it stands for ("they already have the shareholder list, so
          // skip it"; "Legal doesn't want us anywhere near the election data. Leave it out."; "the crypto is not interesting, please remove").
          // (The team's own "we don't want it" too: "the hourly news feed, we don't want it, it's just noise".)
          // ("The social media sweep, on the other hand, we genuinely don't need": a stance between the team and its negation.)
          const teamBefore = ['we', 'i'].includes(clause.words[index - 1] ?? '') || (STANCE_ADVERBS.has(clause.words[index - 1] ?? '') && ['we', 'i'].includes(clause.words[index - 2] ?? ''));
          // ("the staff and board member profiles skip those too": an object put first, then the order with a pronoun for it.)
          let frontLead = pieceStarts[index];
          while (frontLead < index && ['so', 'and', 'um', 'uh', 'er', 'erm', 'yeah', 'ok', 'okay', 'oh', 'also', 'plus', 'then', 'right'].includes(clause.words[frontLead])) frontLead += 1;
          // (Material put first, not someone who does it: "The police skip those" states.)
          const frontedObject = frontLead < index && index - frontLead <= 6 && DETERMINERS.has(words[frontLead] ?? '')
            && [CONTENT_HEADS, SECTION_NOUNS, WORK_HEADS, DATA_WORDS].some(heads => heads.has(clause.words[index - 1] ?? ''))
            && !clause.words.slice(frontLead, index).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || RELATIVES.has(word))
            && ['those', 'them', 'it', 'that', 'these'].includes(clause.words[phraseEnd + 1] ?? '');
          if ((phraseOpens || (teamBefore && special.verbs) || frontedObject) && !narrowing && !itemNarrowing && special.kind === 'negation' && !special.narrowing) {
            const referent = anaphor(index, phraseEnd + 1);
            if (referent) parsed.anaphora.push(referent);
          }
          // So does one after a verb of doing it again ("client already did their own verification of the video, so pls don't redo that";
          // "the client's counsel has already pulled every SEC filing, so we don't need to repeat that work"; "we not need do it again").
          {
            // (A phrase that ends with its verb of wanting or needing has its object right after it: "The client doesn't want it at all".)
            const phraseVerb = /(?:want|need|needing|wanting)$/.test(special.phrase) && (ANAPHOR_PRONOUNS.has(clause.words[phraseEnd + 1] ?? '')
              || (['any', 'all', 'none', 'some', 'most', 'either', 'both'].includes(clause.words[phraseEnd + 1] ?? '') && clause.words[phraseEnd + 2] === 'of'));
            let verbAt = phraseVerb ? phraseEnd : phraseEnd + 1;
            // ("We no longer need it now that the elections are over": "longer" after "no".)
            while (!phraseVerb && (['need', 'to', 'us', 'you', 'u', 'for', 'want', 'go', 'and', 'bother', 'with', 'about', 'worry'].includes(clause.words[verbAt] ?? '')
              || (clause.words[verbAt] === 'longer' && verbAt === phraseEnd + 1 && special.phrase === 'no')) && verbAt < phraseEnd + 5) verbAt += 1;
            // ("don't bother with any of that": the pronoun right after the frame.)
            // ("we don't need either of them": "either" and "both" too.)
            const directAt = phraseVerb ? verbAt + 1 : verbAt;
            const direct = (['any', 'all', 'none', 'some', 'most', 'either', 'both'].includes(clause.words[directAt] ?? '') && clause.words[directAt + 1] === 'of') || ANAPHOR_PRONOUNS.has(clause.words[directAt] ?? '');
            if (direct && !phraseVerb && verbAt > phraseEnd + 1) verbAt -= 1;
            let pronounAt = verbAt + 1;
            if (['any', 'all', 'none', 'some', 'most', 'either', 'both'].includes(clause.words[pronounAt] ?? '') && clause.words[pronounAt + 1] === 'of') pronounAt += 2;
            const thenWork = ['work', 'again', 'part', 'bit', 'exercise', 'piece'].includes(clause.words[pronounAt + 1] ?? '');
            // ("the client doesn't want that angle at all": a noun after "that" that stands for what came before.)
            const nounAfter = !thenWork && ['that', 'this'].includes(clause.words[pronounAt] ?? '') && ANAPHOR_NOUNS.has(clause.words[pronounAt + 1] ?? '') ? 1 : 0;
            const tailAt = pronounAt + nounAfter;
            // ("Please don't include it in the review": a verb of using or citing it too, with nothing after it but the product it is left out of.)
            const productTail = (at: number) => at >= words.length || Boolean(clause.opens[at])
              || (['in', 'from', 'into'].includes(clause.words[at] ?? '') && clause.words.slice(at + 1, at + 4).some(word => OUT_OF_PLACES.has(word) || OUT_OF_PLACES.has(stem(word))));
            const using = special.verbs && verbAt === phraseEnd + 1 && ['include', 'use', 'pull', 'cover', 'add', 'pursue', 'chase'].includes(clause.words[verbAt] ?? '');
            if (special.kind === 'negation' && !special.narrowing && !narrowing && (REDO_VERBS.has(clause.words[verbAt] ?? '') || direct || (using && productTail(verbAt + 2)))
              && ANAPHOR_PRONOUNS.has(clause.words[pronounAt] ?? '')
              && (tailAt + 1 >= words.length || clause.opens[tailAt + 1] || thenWork || (!using && (ANAPHOR_TAILS.has(clause.words[tailAt + 1] ?? '')
                || (clause.words[tailAt + 1] === 'at' && clause.words[tailAt + 2] === 'all'))) || (using && productTail(tailAt + 1)))
              // (Or the client's: "The client doesn't want any of those in scope".)
              && (phraseOpens || ['we', 'i', 'you'].includes(clause.words[index - 1] ?? '') || ['so', 'pls', 'please', 'just'].includes(clause.words[index - 1] ?? '')
                || (!['they', 'he', 'she'].includes(clause.words[index - 1] ?? '') && isTasker(clause.words[index - 1] ?? '', words[index - 1] ?? '', clause.words[index - 2] ?? '')))) {
              // ("We don't need both": not both, so one of them is still wanted.)
              const notBoth = clause.words[pronounAt] === 'both' && clause.words.slice(index, pronounAt).some(word => NEEDING.has(word));
              const referent = notBoth ? undefined : referentBefore(index, singularAt(pronounAt) && clause.words[pronounAt - 1] !== 'of');
              if (referent) parsed.anaphora.push(referent);
              negatedUntil = Math.min(negatedUntil, tailAt + (thenWork ? 1 : 0));
              pronounObject = true;
            }
          }
          // (A pronoun is the whole object, so the exclusion ends with it: "skip that um and on the news only use stuff from this year".)
          // ("skip those social media accounts": a demonstrative before a noun is a determiner.)
          const afterPronoun = clause.words[phraseEnd + 2] ?? '';
          // (Nor does where it is not needed: "There's no need for it in a KYB on a property developer".)
          if (ANAPHOR_PRONOUNS.has(clause.words[phraseEnd + 1] ?? '') && (phraseEnd + 2 >= words.length || clause.opens[phraseEnd + 2] || ['and', 'or', 'but', 'then', 'so'].includes(afterPronoun)
            || (ANAPHOR_TAILS.has(afterPronoun) && !['of', 'from', 'the', 'this', 'that', 'our', 'your', 'my', 'all', 'one', 'ones', 'part', 'bit'].includes(afterPronoun))
            || (['in', 'on', 'at', 'within', 'inside'].includes(afterPronoun) && ['a', 'an', 'the', 'this', 'that', 'our', 'your', 'their', 'any', 'each', 'every'].includes(clause.words[phraseEnd + 3] ?? '')))) {
            let pronounEnd = phraseEnd + 1;
            while (pronounEnd + 1 < words.length && !clause.opens[pronounEnd + 1] && ANAPHOR_TAILS.has(clause.words[pronounEnd + 1]) && !['and', 'or', 'but'].includes(clause.words[pronounEnd + 1])) pronounEnd += 1;
            negatedUntil = Math.min(negatedUntil, pronounEnd);
            pronounObject = true;
          }
          without = special.phrase === 'without' || special.phrase === 'w/o';
          notList = false;
          item = 0;
          lastItem = 0;
          heldVerb = 0;
          lastReach = 0;
          lastWord = '';
        }
        index += special.words.length - 1;
        continue;
      }
      const negated = !reasonAside[index] && (index <= negatedUntil || post[index]);
      // An exclusion, as opposed to a narrowing, which only sets words aside. A word after "post-" or "pre-" is a time (see
      // PREFIX_MARKS).
      const topical = topicFrom >= 0 && index >= topicFrom && index <= topicTo;
      // (A time that opens the clause or labels it times what is stated left out after its object too: "For the next two months, leave the maritime
      // security reporting out of the file".)
      const timedPost = post[index] && (timeLimited || labelTimed || (clause.bullet && timedLines));
      const excluding = ((post[index] && !postTopic[index] && !timedPost) || (!post[index] && negated && !narrowing && !itemNarrowing && !topical)) && !PREFIX_WORDS[words[index - 1] ?? '']
        && !retracted.has(clause.sentence) && !scoped.has(clauseIndex);
      // What a topic after a head with a cue names is what the work is about: it counts for routing, and its cues are only mentioned, so they
      // keep no category from an exclusion ("Do not pull stock prices on the Panama shell company"); a topic word that names a kind of source
      // is only mentioned ("ignore the crawl of the news sites").
      const topicHere = negated && ((post[index] && postTopic[index]) || (!post[index] && topical));
      const routedTopic = topicHere && !here.some(entry => entry.kind === 'cue' && (SOURCE_CUES.has(entry.phrase) || CHANNEL_CUES.has(entry.phrase)));
      if (!negated || routedTopic) { affirmed.push(PREFIX_WORDS[words[index]] ?? words[index]); plain.push(PREFIX_WORDS[clause.words[index]] ?? clause.words[index]); }
      if (!negated && INFLECTED_CUES[clause.words[index]] && !mentioned[index]) parsed.inflectedLog.push({ clause: clauseIndex, index, category: INFLECTED_CUES[clause.words[index]] });
      if (routedTopic) {
        recordWord(parsed, here, index, false, false, neutral[index], cueClaimed, claimed, true);
        continue;
      }
      // ("Can we drop the media monitoring on the Kenya file?"; "Drop the monitoring.": monitoring an exclusion covers, of the media or the last word of its
      // piece, is the monitoring of the news; not "avoid monitoring their accounts", a rule of conduct, or "the monitoring of the staff", a topic.)
      // (Not of a medium with a cue of its own: "the social media monitoring".)
      const monitoring = excluding && !here.length && clause.words[index] === 'monitoring' && !mentioned[index]
        && ((['media', 'press'].includes(clause.words[index - 1] ?? '') && !phrasesAt(words, index - 2, clause).some(entry => entry.kind === 'cue' && entry.words.length > 1))
          || (DETERMINERS.has(words[index - 1] ?? '') && (index + 1 >= words.length || clause.opens[index + 1])));
      const cues = monitoring ? MONITORING_CUES : here;
      // (A cue that only qualifies a kind of source is set aside: neither asked for nor excluded, only mentioned.)
      const aside = post[index] ? postAside[index] : negated ? itemSetAside : undefined;
      // (Directors counted as particular people are people, not a register's entries: "Exclude the two independent directors".)
      const countedDirectors = ['director', 'directors'].includes(clause.words[index] ?? '') && clause.words.slice(Math.max(0, index - 3), index).some((word, offset, lead) =>
        ((NUMBER_WORDS.has(word) && !['one', 'zero'].includes(word)) || /^\d{1,2}$/.test(word)) && ['the', 'those', 'these', 'its', 'their', 'his', 'her'].includes(lead[offset - 1] ?? clause.words[index - 4] ?? ''));
      // (Directors whose profiles an exclusion names are people too: "Director profiles: not required" leaves the registry in. Asked for, they keep both.)
      const profiledDirectors = negated && ['director', 'directors'].includes(clause.words[index] ?? '') && PERSON_HEADS.has(clause.words[index + 1] ?? '');
      // (A subject named before the kind of study it is the topic of stays in: "leave out the economic impact studies" leaves the economics in, as "the
      // studies on economic impact" would.)
      const studied = negated && !here.some(entry => entry.kind === 'cue' && entry.category === 'POLICY_RESEARCH') && /^[a-z]{3,}$/.test(clause.words[index + 1] ?? '')
        && !clause.opens[index + 1] && !clause.opens[index + 2] && !phrasesAt(words, index + 1, clause).some(entry => entry.kind === 'cue')
        && ['study', 'studies', 'research'].includes(clause.words[index + 2] ?? '') && phrasesAt(words, index + 2, clause).some(entry => entry.kind === 'cue' && entry.category === 'POLICY_RESEARCH');
      const sensed = studied ? cues.filter(entry => entry.kind !== 'cue')
        : countedDirectors || profiledDirectors ? cues.filter(entry => !(entry.kind === 'cue' && entry.category === 'CORPORATE_REGISTRY')) : cues;
      const read = aside?.size ? sensed.filter(entry => !(entry.kind === 'cue' && aside.has(entry.category!))) : sensed;
      const setAside = (topicHere ? cues : cues.filter(entry => !read.includes(entry))).filter(entry => entry.kind === 'cue');
      if (setAside.length) recordWord(parsed, setAside, index, false, false, neutral[index], new Map(cueClaimed), [...claimed], true);
      recordWord(parsed, topicHere ? read.filter(entry => entry.kind !== 'cue') : read, index, negated, excluding, neutral[index], cueClaimed, claimed, mentioned[index]);
    }
    // (The product the list is left out of may follow: "Leave out of the screening:"; "Not needed from the sweep:"; "Drop from this phase:".)
    // (Or a part of the work with no cue of its own, before a colon and the list of what it holds: "Spare us the macro section please: inflation, GDP, the
    // cedi".)
    const partHead = (clause.colonEnd || colonNext(clauseIndex)) && phraseEnd >= 0 ? (() => {
      let at = phraseEnd + 1;
      if (DETERMINERS.has(words[at] ?? '')) at += 1;
      let head = at;
      while (head < Math.min(words.length, at + 3) && !SECTION_NOUNS.has(clause.words[head] ?? '') && !PART_HEADS.has(clause.words[head] ?? '')) head += 1;
      if (head >= words.length || !(SECTION_NOUNS.has(clause.words[head] ?? '') || PART_HEADS.has(clause.words[head] ?? ''))) return -1;
      for (let modifier = at; modifier <= head; modifier += 1) if ((clause.opens[modifier] && modifier > at) || phrasesAt(words, modifier, clause).some(entry => entry.kind === 'cue')) return -1;
      return clause.words.slice(head + 1).every(word => ['please', 'pls', 'entirely', 'altogether', 'completely', 'too', 'also'].includes(word)) ? head : -1;
    })() : -1;
    const introduces = !narrowing && (phraseOpens || phraseTeam) && words.length > 0 && ((negatedUntil >= words.length - 1 && words.slice(phraseEnd + 1).every(word => LIST_INTRODUCERS.has(word)
      || OUT_OF_PLACES.has(word) || OUT_OF_PLACES.has(stem(word)) || INTRODUCED_PLACES.has(word))) || (partHead > 0 && negatedUntil >= partHead));
    // ("Did the tanker go dark? No: AIS shows it loitering": a bare "no" after a question answers it.)
    const answered = words.length === 1 && words[0] === 'no' && clauseIndex > 0 && all[clauseIndex - 1].question && all[clauseIndex - 1].sentence !== clause.sentence;
    // (An aside may follow it: "Exclusions (per client's legal team):".)
    // (A name may stand in the product it names: "Excluded from the Almaty brief:"; "Not needed for the Kazakh brief:". A heading of "Out" alone
    // heads what is left out: "## Out".)
    const named = (at: number) => clause.capitals[at] && at < words.length - 1 && (DELIVERABLES.has(words[words.length - 1]) || OUT_OF_PLACES.has(words[words.length - 1]));
    // (So may a name of several words, some in small letters, after "for the": "Out of scope for the Kericho tea estates review:".)
    const namedTail = (from: number) => ['for', 'from', 'on', 'in'].includes(words[from] ?? '') && words[from + 1] === 'the' && words.length - from <= 9
      && (DELIVERABLES.has(words[words.length - 1]) || OUT_OF_PLACES.has(words[words.length - 1]) || TASK_NOUNS.has(words[words.length - 1]))
      && clause.capitals.slice(from + 2).some(Boolean) && !clause.words.slice(from + 2).some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || RELATIVES.has(word));
    // ("Out: misinformation or narrative analysis; any economic modelling": "Out" before a short list of nouns on its line.)
    const nounsNext = colonNext(clauseIndex) && all[clauseIndex + 1].words.length <= 14
      && !all[clauseIndex + 1].words.some((word, offset, list) => (CLAUSE_VERBS.has(word) && !thinkTank(list, offset)) || SUBJECTS.has(word) || /^\d/.test(word));
    // (After the subject of an engagement letter: "The Services shall not include:"; "The following shall not form part of the assignment:".)
    const labelLead = words.length > 2 && words[0] === 'the' && (MODAL_SUBJECTS.has(words[1]) || ['following', 'follow'].includes(words[1])) ? 2
      // ("Our exclusions (agreed with the client):": the team's own list; not "Their exclusions (insurer's policy wording)".)
      : words.length > 1 && words[0] === 'our' && ['exclusions', 'exclusion'].includes(words[1]) ? 1 : 0;
    const label = !answered && ((words.length === 1 && words[0] === 'out' && (clause.colonEnd || nounsNext))
      || (words[0] === 'out' && words.length <= 5 && words[1] === 'for' && (clause.colonEnd || nounsNext) && words.slice(1).every(word => LABEL_TAILS.has(word))) || (labelLead === 2 ? LEGAL_LABELS : LABEL_NEGATIONS).some(phrase => phrase.every((word, offset) => words[labelLead + offset] === word)
      && (namedTail(labelLead + phrase.length) || words.slice(labelLead + phrase.length).every((word, offset) => LABEL_TAILS.has(word) || LIST_INTRODUCERS.has(word) || DELIVERABLES.has(word) || named(labelLead + phrase.length + offset)
        || (pieceStarts[labelLead + phrase.length + offset] > 0 && clause.asides[pieceStarts[labelLead + phrase.length + offset]]
          && !CONDITIONS.has(clause.words[pieceStarts[labelLead + phrase.length + offset]] ?? '') && !['until', 'pending', 'once', 'when', 'if'].includes(clause.words[pieceStarts[labelLead + phrase.length + offset]] ?? ''))))));
    carried = introduces || (colonNext(clauseIndex) && (label || preambleHere));
    // An exclusion that opens its clause and covers a list of nouns to its end goes on after a semicolon ("Exclude — telegram; forums").
    if (!listCarry && !narrowing && phraseOpens && phraseEnd >= 0 && negatedUntil >= words.length - 1 && words.length - phraseEnd <= 8 && clauseIndex + 1 < all.length
      && all[clauseIndex + 1].afterSemicolon && !clause.words.slice(phraseEnd + 1).some(word => SUBJECTS.has(word) || CLAUSE_VERBS.has(word) || RELATIVES.has(word))) {
      listCarry = true;
      listCarryShort = true;
    }
    if (clause.colonEnd && (introduces || label || preambleHere)) { bulletCarried = true; bulletLines = 0; }
    // Whether the label held back its verb ("Do not:"), which the next lines then open ("- use social media").
    if (carried || (clause.colonEnd && (introduces || label))) {
      carriedVerb = introduces && verbs && phraseEnd === words.length - 1;
      // (Whether the label keeps the team away from what it lists, "Avoid:" or "Do not:", which makes a place on it a rule of conduct.)
      carriedAway = carriedVerb || (introduces && ['avoid', 'steer', 'stay', 'keep', 'refrain'].includes(clause.words[0] ?? ''));
    }
    if (plain.length) parsed.affirmedText.push(plain.join(' '));
  }
  // What a pronoun object of an exclusion stood for is excluded, and no longer asked for (see anaphor).
  // (A cue only mentioned in it is excluded too: "client already did their own verification of the video, so pls don't redo that". What its
  // topic names after it is only mentioned: "a separate white paper on the regulatory picture; leave that out".)
  if (parsed.anaphora.length) {
    const referred = (entry: { clause: number; index: number }) => parsed.anaphora.some(ref => ref.clause === entry.clause && entry.index >= ref.from && entry.index <= ref.to);
    const topical = (entry: { clause: number; index: number }) => parsed.anaphora.some(ref => ref.clause === entry.clause && entry.index > ref.to && entry.index <= (ref.topicTo ?? -1));
    parsed.inflectedLog = parsed.inflectedLog.filter(entry => !referred(entry) && !topical(entry));
    const moved = [...parsed.hitLog.filter(referred), ...parsed.mentionLog.filter(referred)];
    const aside = parsed.hitLog.filter(topical);
    if (moved.length || aside.length) {
      parsed.hitLog = parsed.hitLog.filter(entry => !referred(entry) && !topical(entry));
      parsed.cueHits = new Map();
      for (const entry of parsed.hitLog) remember(parsed.cueHits, entry.category, entry.phrase);
      for (const entry of aside) remember(parsed.cueMentions, entry.category, entry.phrase);
      for (const entry of moved) { parsed.negatedCues.set(entry.category, entry.phrase); parsed.excludedPhrases.add(entry.phrase); parsed.negLog.push(entry); }
    }
  }
  // What a later pronoun keeps in is not left out after all: an exclusion that "keep it", "include them" or "it stays in scope" then takes back,
  // for other subjects or altogether ("for the Patras mayoral candidate no need for the election finance stuff, but keep it for both council
  // slates"; "Sinar Kapuas: drop the NGO-forum research ⏎ Bumi Lestari + PT Rimba Hijau: keep it"; "Before I write you to not include the
  // academic studies, but my boss now say please include them"; "'please don't look at my old company'; not our call, it stays in scope").
  // The pronoun stands for what the nearest exclusion before it left out, in its sentence or the one before, unless something asked for comes
  // between ("Skip the dark web. The registry: keep it"). Its categories are kept from exclusion and route nothing.
  {
    const negations = new Set(['not', 'no', 'never', 'nor', 'without', 'don', 'dont', 'doesn', 'doesnt', 'didn', 'won', 'wont', 'cannot', 'cant', 'shouldn', 'mustn', 'neither']);
    const tails = new Set(['please', 'pls', 'too', 'as', 'though', 'thanks', 'thx', 'then', 'and', 'but', 'because', 'since', 'cause', 'that', 'there', 'both', 'all',
      'everywhere', 'on', 'back', 'again', 'now', 'after', 'in']);
    const keptAt = (clause: Clause, at: number): number => {
      const list = clause.words;
      const word = list[at];
      const pronoun = list[at + 1] ?? '';
      const tail = (index: number, forOk: boolean) => index >= list.length || Boolean(clause.opens[index]) || (tails.has(list[index]) && !(list[index] === 'in' && list[index + 1] === 'mind'))
        || (forOk && list[index] === 'for');
      // ("keep it for both council slates"; "please include them, are important"; "we need them")
      // (Not one that says who else has it: "another desk covers that"; "the client's file includes it".)
      if (['keep', 'include', 'retain'].includes(word) && ['it', 'them', 'those', 'these', 'both', 'that'].includes(pronoun) && tail(at + 2, true)
        && !['file', 'report', 'team', 'desk', 'it', 'which', 'that'].includes(list[at - 1] ?? '')) return at + 1;
      if (['need', 'needs', 'want', 'wants'].includes(word) && ['them', 'those', 'these', 'both'].includes(pronoun) && tail(at + 2, false)) return at + 1;
      if (word === 'leave' && ['it', 'them', 'those', 'these', 'that'].includes(pronoun) && list[at + 2] === 'in' && tail(at + 3, true)) return at + 1;
      // ("but the client has asked for it, so please set it up"; "they've now asked for it back in".)
      if (['asked', 'requested', 'asking', 'requesting'].includes(word) && pronoun === 'for' && ['it', 'them', 'those', 'these', 'that', 'both'].includes(list[at + 2] ?? '') && tail(at + 3, false)) return at + 2;
      // (Not someone's past act: "just who set them up and when".)
      if (word === 'set' && ['it', 'them', 'that'].includes(pronoun) && list[at + 2] === 'up' && !['who', 'whom', 'whoever', 'which', 'that', 'they', 'he', 'she', 'i', 'we',
        'someone', 'somebody', 'nobody', 'had', 'has', 'have', 'was', 'were', 'originally', 'first', 'once'].includes(list[at - 1] ?? '')
        && !(at > 1 && clause.capitals[at - 1] && !clause.opens[at - 1])) return at + 1;
      // ("leave out just the Kenyan subsidiary's bank statements; the Ugandan and Tanzanian ones are in".)
      // ("No need for registry pulls in the offshore jurisdictions. The onshore ones are essential.")
      if (word === 'ones' && ['are', 're', 'stay', 'remain'].includes(pronoun) && (['in', 'included', 'wanted', 'needed', 'fine', 'ok', 'okay', 'essential', 'required', 'important',
        'crucial', 'vital', 'necessary', 'critical'].includes(list[at + 2] ?? '') || (list[at + 2] === 'still' && ['in', 'included', 'wanted', 'needed', 'required'].includes(list[at + 3] ?? '')))) return at;
      // ("it stays in scope"; "they remain in"; "that's still needed")
      if (['it', 'they', 'that', 'those', 'these'].includes(word) && at + 1 < list.length && !clause.opens[at + 1]) {
        if (['stays', 'stay', 'remains', 'remain'].includes(pronoun) && (tail(at + 2, false) || ['included', 'wanted', 'needed', 'put'].includes(list[at + 2] ?? ''))) return at;
        let next = at + 2;
        if (['is', 'are', 's', 're'].includes(pronoun)) {
          if (list[next] === 'still') next += 1;
          if ((list[next] === 'in' && list[next + 1] === 'scope') || (['wanted', 'needed', 'required', 'included'].includes(list[next] ?? '') && tail(next + 1, false))
            || (list[next] === 'back' && list[next + 1] === 'in')) return at;
        }
      }
      return -1;
    };
    // ("leave out the port authority *invoices*, we need the data itself": the thing itself, named before with a cue, is kept.)
    const itself = (clause: Clause, at: number) => ['need', 'needs', 'want', 'wants', 'keep', 'include', 'use'].includes(clause.words[at]) && clause.words[at + 1] === 'the'
      && ['itself', 'themselves'].includes(clause.words[at + 3] ?? '') && !clause.words.slice(Math.max(0, at - 3), at).some(word => negations.has(word));
    for (let at = 0; at < all.length; at += 1) {
      const clause = all[at];
      if (clause.question) continue;
      for (let index = 0; index < clause.words.length; index += 1) {
        if (itself(clause, index)) {
          const noun = clause.words[index + 2];
          for (const entry of [...parsed.negLog, ...parsed.mentionLog, ...parsed.hitLog]) {
            if (entry.clause >= at && !(entry.clause === at && entry.index < index)) continue;
            const named = all[entry.clause].words;
            const head = named.slice(entry.index + 1, entry.index + 4).indexOf(noun);
            if (head < 0 || named.slice(entry.index + 1, entry.index + 1 + head).some(word => ['and', 'or', 'of', 'on', 'about', 'for'].includes(word))) continue;
            if (!parsed.keptLog.some(kept => kept.category === entry.category)) parsed.keptLog.push({ clause: at, index: index + 2, category: entry.category });
          }
        }
        const pronounAt = keptAt(clause, index);
        if (pronounAt < 0) continue;
        // (A "no" that only answers or corrects is no negation of the verb: "Actually no - keep it, the client changed their mind".)
        if (pronounAt > index && clause.words.slice(Math.max(0, index - 3), index).some((word, offset, lead) => negations.has(word)
          && !(word === 'no' && (['actually', 'wait', 'oh', 'um', 'uh', 'sorry', 'hmm', 'ah'].includes(lead[offset - 1] ?? '') || Boolean(clause.opens[Math.max(0, index - 3) + offset + 1]))))) continue;
        if (parsed.negLog.some(entry => entry.clause === at && entry.index >= index && entry.index <= pronounAt + 1)) continue;
        const before = parsed.negLog.filter(entry => (entry.clause < at || (entry.clause === at && entry.index < index))
          && all[entry.clause].sentence >= clause.sentence - 1);
        if (!before.length) continue;
        const nearest = before.reduce((last, entry) => (entry.clause > last.clause || (entry.clause === last.clause && entry.index > last.index) ? entry : last));
        // (Something asked for between them may be what it stands for.)
        // ("Social media ... is useless, cut it. Not sure the court docket checks will turn anything up ..., but keep them in.")
        if ([...parsed.hitLog, ...parsed.mentionLog].some(hit => (hit.clause > nearest.clause || (hit.clause === nearest.clause && hit.index > nearest.index)) && (hit.clause < at || (hit.clause === at && hit.index < index)))) continue;
        // (Nor may another thing named before it in its sentence, or between them in one: "Not sure the court docket checks will turn anything up
        // ..., but keep them in"; not someone who asks, a name or an idiom: "but my boss now say please include them"; "not our call, it stays in scope".)
        const region: { clause: number; index: number }[] = [];
        const sameSentence = all[nearest.clause].sentence === clause.sentence;
        // ("the onshore ones": the words of the phrase that "ones" heads are no other thing.)
        let phraseStart = index;
        if (clause.words[index] === 'ones') {
          let back = index - 1;
          while (back >= 0 && index - back <= 5 && !clause.opens[back + 1] && !DETERMINERS.has(clause.words[back]) && /^[a-z]+$/.test(clause.words[back] ?? '')) back -= 1;
          if (back >= 0 && DETERMINERS.has(clause.words[back])) phraseStart = back;
        }
        for (let other = sameSentence ? nearest.clause : 0; other <= at; other += 1) {
          if (all[other].sentence !== clause.sentence) continue;
          const from = other === nearest.clause && sameSentence ? nearest.index + 1 : 0;
          const to = other === at ? phraseStart : all[other].words.length;
          for (let word = from; word < to; word += 1) region.push({ clause: other, index: word });
        }
        const otherThing = region.some(({ clause: other, index: word }, offset) => {
          const next = region[offset + 1];
          if (!next || next.clause !== other || !DETERMINERS.has(all[other].words[word]) || ['all', 'any', 'a', 'an'].includes(all[other].words[word])) return false;
          const head = all[other].words[next.index];
          return !all[other].capitals[next.index] && !isTasker(head, wordsOf[other][next.index] ?? head, all[other].words[word])
            && !['call', 'decision', 'business', 'place', 'problem', 'concern', 'side', 'end', 'job', 'way', 'own'].includes(head) && !negations.has(head);
        });
        if (otherThing) continue;
        for (const entry of before.filter(other => other.clause === nearest.clause)) {
          if (!parsed.keptLog.some(kept => kept.category === entry.category)) parsed.keptLog.push({ clause: at, index: pronounAt, category: entry.category });
        }
      }
    }
  }
  // In a reply, what the reply leaves out stays out, though the earlier message it quotes asked for it ("No social media and no forum sweeps though,
  // legal won't budge on that." over "> Plan ...: start Monday with the press, the trade registry gazette and a social media sweep. OK?").
  {
    const replied = new Set(parsed.negLog.filter(entry => !all[entry.clause]?.replyQuote).map(entry => entry.category));
    const quotedOnly = [...replied].filter(category => parsed.hitLog.some(hit => hit.category === category) && parsed.hitLog.filter(hit => hit.category === category).every(hit => all[hit.clause]?.replyQuote));
    if (quotedOnly.length) {
      const moved = parsed.hitLog.filter(hit => quotedOnly.includes(hit.category));
      parsed.hitLog = parsed.hitLog.filter(hit => !quotedOnly.includes(hit.category));
      parsed.cueHits = new Map();
      for (const entry of parsed.hitLog) remember(parsed.cueHits, entry.category, entry.phrase);
      for (const entry of moved) { remember(parsed.cueMentions, entry.category, entry.phrase); parsed.mentionLog.push(entry); }
    }
  }
  // In a thread, the client's side turning down what someone else proposed earlier stands: what the proposal named is only mentioned ("Yaw Ofori-Atta:
  // draft scope ...: corporate registry pull, ownership chain, local press, social media sweep" ⏎ "Hilde Brekke (Varanger, external): ... Social media
  // sweep ❌ we don't want that on this one"). The client's side is a speaker whose label says so; a hit of the client's own, or one at or after the
  // refusal, still stands.
  {
    const labelOf = (at: number) => opensLine(at) && all[at].segment === 0 && colonNext(at) && all[at].words.length <= 8
      && !all[at].words.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || INSTRUCTIONS.has(word));
    const speakerLines = new Set(all.filter((_clause, at) => labelOf(at)).map(clause => clause.line));
    const clientLines = new Set(all.filter((clause, at) => labelOf(at) && clause.words.some(word => ['client', 'customer', 'external'].includes(word))).map(clause => clause.line));
    if (clientLines.size && speakerLines.size > clientLines.size) {
      const refusedAt = new Map<string, number>();
      for (const entry of parsed.negLog) {
        const line = all[entry.clause]?.line ?? -1;
        if (clientLines.has(line) && !(refusedAt.get(entry.category)! <= line)) refusedAt.set(entry.category, line);
      }
      const proposed = parsed.hitLog.filter(hit => refusedAt.has(hit.category) && speakerLines.has(all[hit.clause].line) && !clientLines.has(all[hit.clause].line)
        && all[hit.clause].line < refusedAt.get(hit.category)!);
      const dropped = proposed.filter(hit => !parsed.hitLog.some(other => other.category === hit.category && !proposed.includes(other)));
      if (dropped.length) {
        parsed.hitLog = parsed.hitLog.filter(entry => !dropped.includes(entry));
        parsed.cueHits = new Map();
        for (const entry of parsed.hitLog) remember(parsed.cueHits, entry.category, entry.phrase);
        for (const entry of dropped) { remember(parsed.cueMentions, entry.category, entry.phrase); parsed.mentionLog.push(entry); }
      }
    }
  }
  // A spoken correction takes back what was named before it in its sentence, and an exclusion after it stands ("then um the social media stuff
  // actually no leave the social media out entirely"; "and um the bank stuff no I mean we don't need the bank stuff").
  {
    const between = (from: { clause: number; index: number }, to: { clause: number; index: number }) => {
      const parts: string[] = [];
      for (let at = from.clause; at <= to.clause; at += 1) parts.push(...all[at].words.slice(at === from.clause ? from.index + 1 : 0, at === to.clause ? to.index : undefined));
      return ` ${parts.join(' ')} `;
    };
    const corrected = parsed.hitLog.filter(hit => parsed.negLog.some(neg => neg.category === hit.category && all[neg.clause].sentence === all[hit.clause].sentence
      && (neg.clause > hit.clause || (neg.clause === hit.clause && neg.index > hit.index))
      && / (?:actually no|no wait|wait no|no i mean|i mean|no sorry|sorry no|scratch that|on second thoughts?) /.test(between(hit, neg))
      && !parsed.hitLog.some(other => other.category === hit.category && (other.clause > neg.clause || (other.clause === neg.clause && other.index > neg.index)))));
    if (corrected.length) {
      parsed.hitLog = parsed.hitLog.filter(entry => !corrected.includes(entry));
      parsed.cueHits = new Map();
      for (const entry of parsed.hitLog) remember(parsed.cueHits, entry.category, entry.phrase);
      for (const entry of corrected) { remember(parsed.cueMentions, entry.category, entry.phrase); parsed.mentionLog.push(entry); }
    }
  }
  // A bare name that opens a sentence, then a sentence that leaves out the same thing, names what that exclusion is about, as a correction of a typo
  // does ("pls skip the forms ⏎ *forums. skip the forums. the forms are fine"; "*staff profiles, sorry, not photos. No staff profiles.").
  {
    const named = parsed.hitLog.filter(hit => {
      const clause = all[hit.clause];
      // (After a speaker's name and a colon all the same: "Thandiwe Zulu: *forums. skip the forums.")
      if (!clause.afterColon && all.some((other, at) => at < hit.clause && other.sentence === clause.sentence)) return false;
      const pieceEnd = clause.words.findIndex((_word, at) => at > hit.index && clause.opens[at]);
      const piece = clause.words.slice(0, pieceEnd < 0 ? clause.words.length : pieceEnd);
      if (piece.length > 4 || piece.some(word => CLAUSE_VERBS.has(word) || SUBJECTS.has(word) || NEGATION_FIRSTS.has(stem(word))) || INSTRUCTIONS.has(stem(piece[0] ?? ''))) return false;
      // (Not a label or a name answered yes, which asks: "Social media: yes. Skip the social media of the minors"; "forums please".)
      if (clause.colonEnd || all.some((other, at) => at > hit.clause && other.sentence === clause.sentence)
        || clause.words.some(word => ['yes', 'yep', 'yeah', 'ya', 'ok', 'okay', 'sure', 'fine', 'needed', 'wanted', 'required', 'include', 'included', 'keep', 'kept', 'please',
          'pls', 'essential', 'important', 'in', 'priority', 'must', 'need', 'want'].includes(word))) return false;
      return parsed.negLog.some(neg => neg.category === hit.category && neg.phrase === hit.phrase && all[neg.clause].sentence === clause.sentence + 1)
        && !parsed.hitLog.some(other => other !== hit && other.category === hit.category && all[other.clause].sentence > clause.sentence);
    });
    if (named.length) {
      parsed.hitLog = parsed.hitLog.filter(entry => !named.includes(entry));
      parsed.cueHits = new Map();
      for (const entry of parsed.hitLog) remember(parsed.cueHits, entry.category, entry.phrase);
      for (const entry of named) { remember(parsed.cueMentions, entry.category, entry.phrase); parsed.mentionLog.push(entry); }
    }
  }
  // A later exclusion of the very thing an earlier sentence asked for supersedes that ask, where either says the scope changed ("Add vessel
  // tracking ... Update Thu: client says remove the vessel tracking after all"; "Earlier I asked for leadership profiles ... please leave the
  // leadership profiles out"; "Tue: include Telegram ... Thu: client wants Telegram out").
  {
    const sentenceOf = (entry: { clause: number }) => all[entry.clause]?.sentence ?? -1;
    const textOf = (sentence: number) => ` ${inSentence(sentence).map(other => other.words.join(' ')).join(' ')} `;
    const dayLabel = (sentence: number) => { const at = sentenceIndexes.get(sentence)?.[0] ?? -1; return at >= 0 && all[at].words.length === 1 && DAYS.has(all[at].words[0]) && colonNext(at); };
    const dropped = parsed.hitLog.filter(hit => parsed.negLog.some(neg => neg.category === hit.category && neg.phrase === hit.phrase && sentenceOf(neg) > sentenceOf(hit)
      && (SUPERSEDING.test(textOf(sentenceOf(neg))) || EARLIER_ASK.test(textOf(sentenceOf(hit))) || (dayLabel(sentenceOf(neg)) && dayLabel(sentenceOf(hit))))
      && !parsed.hitLog.some(other => other.category === hit.category && sentenceOf(other) >= sentenceOf(neg))));
    // (With the rest of its phrase: "include the regional stability outlook" ... "take the stability outlook out".)
    const near = (hit: { clause: number; index: number }, other: { clause: number; index: number }) => hit.clause === other.clause && Math.abs(hit.index - other.index) <= 3
      && !all[hit.clause].words.slice(Math.min(hit.index, other.index) + 1, Math.max(hit.index, other.index) + 1).some((word, offset) => ['and', 'or'].includes(word)
        || all[hit.clause].opens[Math.min(hit.index, other.index) + 1 + offset]);
    for (const hit of [...dropped]) for (const other of parsed.hitLog) if (other.category === hit.category && !dropped.includes(other) && near(hit, other)) dropped.push(other);
    if (dropped.length) {
      parsed.hitLog = parsed.hitLog.filter(entry => !dropped.includes(entry));
      parsed.cueHits = new Map();
      for (const entry of parsed.hitLog) remember(parsed.cueHits, entry.category, entry.phrase);
      for (const entry of dropped) remember(parsed.cueMentions, entry.category, entry.phrase);
    }
  }
  return parsed;
}

/** The texts the semantic model compares for an intake: each clause's words outside negated spans. */
export function semanticUnits(text: string): string[] {
  return [...new Set(parseDoctrine(text).affirmedText)];
}

// ── Resolution ───────────────────────────────────────────────────

function grounding(capability: CapabilitySpec, matches: DoctrinalMatch[]): DoctrinalIntent['grounding'] {
  const anchor = INDEX.terms[capability.anchor];
  const definition = anchor?.definition ?? matches.map(match => INDEX.terms[match.term]?.definition).find(Boolean);
  return { term: capability.anchor, citations: preferJp20(anchor?.citations ?? []).slice(0, 3).map(({ publication, page }) => ({ publication, page })), definition };
}

// ── Layer 2: hybrid score ────────────────────────────────────────

// Each capability's cited terms and aliases describe all of its categories; its cues describe the category they select.
const DOCTRINE_DOCS: VectorDoc[] = SPEC.capabilities.flatMap(capability => capability.categories.filter(isAbstractMcpCategory).map(category => ({
  category, text: [INDEX.terms[capability.anchor]?.definition?.text, ...capability.terms.map(item => item.term), ...capability.aliases.map(item => item.alias), ...(capability.cues[category] ?? [])].filter(Boolean).join('. '),
})));
const withProfiles = new WeakMap<readonly ProfileRow[], VectorDoc[]>();
function vectorsFor(profiles?: readonly ProfileRow[]): VectorIndex {
  if (!profiles?.length) return vectorIndex(DOCTRINE_DOCS);
  let docs = withProfiles.get(profiles);
  if (!docs) { docs = [...DOCTRINE_DOCS, ...profiles]; withProfiles.set(profiles, docs); }
  return vectorIndex(docs);
}
const round = (value: number) => Math.round(value * 1000) / 1000;

/** How far the prompt sits from a category's closest text, rescaled so the floor is 0 and the ceiling 1. */
function vectorScore(similarity: number, scale: { vectorFloor: number; vectorCeiling: number }): number {
  return Math.min(1, Math.max(0, (similarity - scale.vectorFloor) / (scale.vectorCeiling - scale.vectorFloor)));
}

const OWNER_ANCHORS: ProfileRow[] = Object.entries((semanticAnchorData as unknown as { anchors: Record<string, string[]> }).anchors)
  .flatMap(([category, phrases]) => isAbstractMcpCategory(category) ? phrases.map(text => ({ category, text })) : []);

const CLUSTERS = (toolTaxonomy as unknown as { clusters: Record<string, string> }).clusters;
// The routing capability vocabulary (data/routing/capabilities.json): each capability's label, description, seed phrases
// and paraphrases, under the category of its registry cluster. heldout-paraphrases.json is never an anchor.
const CAPABILITY_ANCHORS: ProfileRow[] = (routingCapabilities as unknown as { capabilities: { domain: string; label: string; description: string; seeds: string[]; paraphrases?: string[] }[] }).capabilities
  .flatMap(capability => {
    const category = CLUSTERS[capability.domain];
    return isAbstractMcpCategory(category) ? [capability.label, capability.description, ...capability.seeds, ...(capability.paraphrases ?? [])].map(text => ({ category, text })) : [];
  });

/**
 * The semantic anchor space: the owner's everyday phrasings and the routing capability vocabulary. Doctrine already
 * scores through the lexicon weight, and doctrinal phrases or tool names that stand for several categories blur the
 * space: on the tuning benchmark, adding them lowered the model's first-choice accuracy by two to five points.
 */
export function semanticAnchors(): ProfileRow[] {
  const seen = new Set<string>();
  return [...OWNER_ANCHORS, ...CAPABILITY_ANCHORS].filter(anchor => {
    const key = `${anchor.category}\u0000${anchor.text.trim().toLowerCase()}`;
    return anchor.text.trim().length > 1 && !seen.has(key) && Boolean(seen.add(key));
  });
}

/**
 * Intake → doctrinal capabilities → Abstract MCP Categories. Deterministic; never reads a tool or server.
 *
 * Every category is scored as Final = 0.5·V + 0.3·L + 0.2·U: V is the semantic similarity (all-MiniLM-L6-v2, passed in
 * as `options.semantic`) between the prompt's clauses and the category's anchors, or, without the model, the lexical
 * similarity to its doctrine and Mission Tool Map texts; L is its doctrinal lexicon weight (a capability at the heavy
 * threshold scores 1) and U the operator's toggles. The text part (0.5·V + 0.3·L) reaching 0.15, the weight of one cited
 * doctrinal term, infers the category from the text. A doctrinal match always infers its categories; a category found
 * only by similarity must also come within the relative margin of the strongest text category. UI toggles alone keep
 * their earlier role.
 */
export function resolveIntake(intake: IntakeState, options: GatewayOptions = {}): GatewayResult {
  const text = intake.raw_text_prompt ?? '';
  const parsed = parseDoctrine(text);
  const scopes = new Set((intake.ui_feature_scopes ?? []).map(featureScopeId));
  const focus = (intake.ui_collection_focus ?? []).filter(value => value in SPEC.collectionFocus);
  const { weights, infer } = SPEC.hybrid;
  const intents: DoctrinalIntent[] = [];
  const notes: string[] = [];
  const lexicon = new Map<AbstractMcpCategory, { reasons: string[]; capabilities: string[]; weight: number; inferred: boolean }>();
  const uiCategories = new Map<AbstractMcpCategory, { reasons: string[]; capabilities: string[] }>();

  for (const capability of SPEC.capabilities) {
    const matches = parsed.matches.get(capability.id) ?? [];
    const score = Math.round(matches.reduce((sum, match) => sum + match.weight, 0) * 100) / 100;
    const fromText = score >= SPEC.thresholds.infer;
    const scoped = capability.scopes.filter(scope => scopes.has(scope));
    const fromScope = scoped.length > 0 && !parsed.negatedCapabilities.has(capability.id);
    const categories = capability.categories.filter(isAbstractMcpCategory);
    if (score > 0) {
      const seenCues = (category: string) => [...(parsed.cueHits.get(category) ?? []), ...(parsed.cueMentions.get(category) ?? [])];
      const cued = categories.filter(category => seenCues(category).length && (capability.cues[category] ?? []).length);
      for (const category of cued.length ? cued : categories) {
        const record = lexicon.get(category) ?? { reasons: [], capabilities: [], weight: 0, inferred: false };
        const cues = [...new Set(seenCues(category))].filter(cue => (capability.cues[category] ?? []).includes(cue));
        record.reasons.push(`${capability.id} from text (${matches.map(match => match.phrase).join(', ')})${cues.length ? `; cue: ${cues.join(', ')}` : ''}`);
        record.capabilities.push(capability.id);
        record.weight = Math.max(record.weight, Math.min(1, score / SPEC.thresholds.heavy));
        record.inferred ||= fromText;
        lexicon.set(category, record);
      }
    }
    if (fromScope) {
      for (const category of categories) {
        const record = uiCategories.get(category) ?? { reasons: [], capabilities: [] };
        record.reasons.push(`UI feature scope ${scoped.join(', ')} → ${capability.id}`);
        record.capabilities.push(capability.id);
        uiCategories.set(category, record);
      }
    }
    if (!fromText && !fromScope) continue;
    intents.push({
      capability: capability.id, label: capability.label, mandated: capability.mandated, score, heavy: score >= SPEC.thresholds.heavy,
      sources: [...(fromText ? ['text' as const] : []), ...(fromScope ? ['ui_scope' as const] : [])], matches, grounding: grounding(capability, matches),
    });
  }
  for (const value of focus) {
    for (const category of SPEC.collectionFocus[value].filter(isAbstractMcpCategory)) {
      const record = uiCategories.get(category) ?? { reasons: [], capabilities: [] };
      record.reasons.push(`UI collection focus ${value}`);
      uiCategories.set(category, record);
    }
  }

  // The local model's similarities when they were computed; the lexical vector space stands in when the model is absent.
  const semantic = options.semantic?.(text);
  const similar = semantic ?? vectorsFor(options.profiles).similarities(parsed.affirmed.flat().join(' '));
  const scale = semantic ? SPEC.semantic : SPEC.hybrid;
  const { relative } = scale;
  const scores: CategoryScore[] = abstractMcpCategories.map(category => {
    const vector = vectorScore(similar.get(category)?.score ?? 0, scale);
    const lexical = lexicon.get(category)?.weight ?? 0;
    const ui = uiCategories.has(category) ? 1 : 0;
    return { category, vector: round(vector), lexicon: round(lexical), ui, final: round(weights.vector * vector + weights.lexicon * lexical + weights.ui * ui) };
  });
  const textPart = (score: CategoryScore) => round(score.final - weights.ui * score.ui);
  const excluded: GatewayResult['excluded'] = [];
  // A negated cue excludes its category unless another cue for it was affirmed ("watch the latest headlines, but skip the live
  // feed"; "keep reading crypto prices, no need for the central bank"). A cue only mentioned in a statement of what the team
  // already has or of what does not exist keeps nothing ("skip the company registry work, we already have the ownership charts").
  // (A verb cue in another form asks for its category too, though only its base form is a cue: it keeps the category from an exclusion and
  // routes nothing: "Ignore the deepfake angle, but we do need the dashcam photo verified".)
  const inflected = new Set([...parsed.inflectedLog, ...parsed.keptLog].map(entry => entry.category));
  for (const [category, cue] of parsed.negatedCues) {
    if (isAbstractMcpCategory(category) && !parsed.cueHits.has(category) && !inflected.has(category)) {
      excluded.push({ category, reason: `text excludes it ("${cue}")` });
    }
  }
  const excludedSet = new Set(excluded.map(item => item.category));
  const eligible = scores.filter(score => !excludedSet.has(score.category));
  const strongest = Math.max(0, ...eligible.filter(score => lexicon.get(score.category)?.inferred || textPart(score) >= infer).map(textPart));
  const fromText = eligible.filter(score => lexicon.get(score.category)?.inferred || (textPart(score) >= infer && textPart(score) >= relative * strongest))
    .sort((left, right) => right.final - left.final || abstractMcpCategories.indexOf(left.category) - abstractMcpCategories.indexOf(right.category));
  const textSet = new Set(fromText.map(score => score.category));
  const heavyText = intents.some(intent => intent.sources.includes('text') && intent.heavy);
  const uiEmpty = scopes.size === 0 && focus.length === 0;
  // Doctrine leads the toggles. Without a doctrinal match, a toggle (0.2) outweighs any similarity weaker than it.
  const doctrine = fromText.some(score => lexicon.get(score.category)?.inferred);
  const toggled = [...uiCategories.keys()].some(category => !excludedSet.has(category));
  const leads = new Set(fromText.filter(score => doctrine || !toggled || textPart(score) > weights.ui).map(score => score.category));
  const categories: CategoryResolution[] = [];
  for (const score of fromText) {
    const record = lexicon.get(score.category);
    const match = similar.get(score.category);
    const semantic = !record?.inferred && match ? [`semantic match ${round(match.score)} to "${match.text.slice(0, 80)}"`] : [];
    const ui = uiCategories.get(score.category);
    categories.push({ category: score.category, priority: leads.has(score.category) || ui ? 'primary' : 'secondary', reasons: [...(record?.inferred ? record.reasons : []), ...semantic, ...(ui?.reasons ?? [])],
      capabilities: [...new Set([...(record?.inferred ? record.capabilities : []), ...(ui?.capabilities ?? [])])] });
  }
  for (const [category, record] of uiCategories) {
    if (textSet.has(category) || excludedSet.has(category)) continue;
    categories.push({ category, priority: doctrine ? 'secondary' : 'primary', reasons: record.reasons, capabilities: record.capabilities });
  }
  categories.sort((left, right) => Number(right.priority === 'primary') - Number(left.priority === 'primary'));
  if (textSet.size && uiEmpty) notes.push(`Text inferred ${fromText.map(score => score.category).join(', ')} with no UI selection.`);
  const conflicting = [...uiCategories.keys()].filter(category => !textSet.has(category) && !excludedSet.has(category));
  if (textSet.size && conflicting.length && heavyText) {
    notes.push(`Doctrinal text takes priority over the UI toggles: ${fromText.map(score => score.category).join(', ')} lead; ${conflicting.join(', ')} kept as secondary.`);
  }
  for (const item of excluded) notes.push(`${item.category} excluded: ${item.reason}${uiCategories.has(item.category) ? ', overriding the UI selection' : ''}.`);
  if (parsed.spelled.length) notes.push(`Spelling: read ${parsed.spelled.map(item => `"${item.from}" as "${item.to}" (${item.rule})`).join(', ')}.`);
  if (!categories.length) notes.push('No doctrinal capability or UI selection resolved; ask the operator what to collect.');
  intents.sort((left, right) => Number(right.sources.includes('text')) - Number(left.sources.includes('text')) || right.score - left.score);
  return { intents, categories, excluded, heavyText, notes, scores: scores.filter(score => score.final > 0).sort((left, right) => right.final - left.final) };
}

/** The next categories by text evidence after those resolved, for the planner to bind as candidates. */
export function candidateCategories(result: GatewayResult): AbstractMcpCategory[] {
  const taken = new Set([...result.categories.map(entry => entry.category), ...result.excluded.map(entry => entry.category)]);
  return (result.scores ?? []).filter(score => !taken.has(score.category) && score.final - SPEC.hybrid.weights.ui * score.ui >= SPEC.candidates.minimumText)
    .slice(0, SPEC.candidates.count).map(score => score.category);
}

/** The categories of the doctrine's covering discipline, bound when a resolved category has no connected server. */
export function coverageCategories(): AbstractMcpCategory[] {
  return (SPEC.capabilities.find(capability => capability.id === SPEC.coverage.capability)?.categories ?? []).filter(isAbstractMcpCategory);
}

export function publicationTitle(id: string): string {
  return INDEX.publications.find(publication => publication.id === id)?.title ?? id;
}

// ── Layer 1: workspace history ───────────────────────────────────

/** A mission from the same workspace. Its categories are resolved again from its intake when they were not kept. */
export type WorkspaceMission = IntakeState & { categories?: readonly Pick<CategoryResolution, 'category' | 'priority'>[] };

const HISTORY_DEPTH = 3;
const RECENCY = [0.5, 0.3, 0.2];
const INHERIT_PRIMARY = 0.5;
const INHERIT_SECONDARY = 0.2;
const SHORTHAND_WORDS = 8;
const ANAPHORA = /\b(it|that|this|these|them|those|same|again|usual|previous|last one|rerun|re-run|redo|repeat|continue|resume)\b/i;
const FILLER = new Set(['a', 'an', 'the', 'and', 'or', 'of', 'to', 'for', 'on', 'in', 'at', 'by', 'with', 'please', 'pl', 'plz', 'can', 'you', 'we', 'i', 'me', 'our', 'my', 'just', 'now', 'run', 'do', 'check', 'go', 'get', 'it', 'that', 'this']);

/** A prompt too short or too referential to route on its own: "Run it", "Check the tags", "same again for Niger". */
export function shorthandPrompt(text: string): boolean {
  const words = tokens(text).filter(word => !FILLER.has(word));
  return words.length <= SHORTHAND_WORDS || ANAPHORA.test(text);
}

/**
 * Layer 1. A shorthand or zero-context prompt that names no strong doctrinal capability inherits the category context of
 * the last three workspace missions, newest weighted most (0.5, 0.3, 0.2; a secondary category counts half). A category
 * reaching 0.5 becomes a primary routing vector and one reaching 0.2 a secondary one. The current prompt's exclusions
 * still apply, and a detailed prompt is never overridden by history.
 */
export function resolveIntakeWithHistory(intake: IntakeState, recentWorkspaceHistory?: readonly WorkspaceMission[] | null, options: GatewayOptions = {}): GatewayResult {
  const current = resolveIntake(intake, options);
  const history = (recentWorkspaceHistory ?? []).slice(0, HISTORY_DEPTH);
  if (!history.length || !shorthandPrompt(intake.raw_text_prompt ?? '') || current.heavyText) return current;
  const weights = new Map<AbstractMcpCategory, number>();
  const capabilities = new Map<string, DoctrinalIntent>();
  history.forEach((mission, index) => {
    const resolved = mission.categories ? undefined : resolveIntake(mission, options);
    for (const entry of mission.categories ?? resolved!.categories) {
      weights.set(entry.category, (weights.get(entry.category) ?? 0) + RECENCY[index] * (entry.priority === 'primary' ? 1 : 0.5));
    }
    for (const intent of resolved?.intents ?? []) if (!capabilities.has(intent.capability)) capabilities.set(intent.capability, intent);
  });
  const excluded = new Set(current.excluded.map(entry => entry.category));
  const inherited = [...weights.entries()].map(([category, weight]) => [category, Math.round(weight * 100) / 100] as const)
    .filter(([category, weight]) => weight >= INHERIT_SECONDARY && !excluded.has(category))
    .sort((left, right) => right[1] - left[1] || abstractOrder(left[0]) - abstractOrder(right[0]));
  if (!inherited.length) return current;
  const textCategories = new Set(current.categories.filter(entry => entry.reasons.some(reason => reason.includes('from text'))).map(entry => entry.category));
  const merged = new Map<AbstractMcpCategory, CategoryResolution>();
  for (const [category, weight] of inherited) {
    const own = current.categories.find(entry => entry.category === category);
    merged.set(category, {
      category, priority: weight >= INHERIT_PRIMARY || textCategories.has(category) ? 'primary' : 'secondary',
      reasons: [`inherited from the last ${history.length} workspace mission${history.length > 1 ? 's' : ''} (weight ${weight})`, ...(own?.reasons ?? [])],
      capabilities: [...new Set([...(own?.capabilities ?? []), ...[...capabilities.values()].filter(intent => DOCTRINAL_CAPABILITIES.find(item => item.id === intent.capability)?.categories.includes(category)).map(intent => intent.capability)])],
    });
  }
  const leads = [...merged.values()].some(entry => entry.priority === 'primary');
  for (const entry of current.categories) {
    if (merged.has(entry.category)) continue;
    merged.set(entry.category, { ...entry, priority: textCategories.has(entry.category) || !leads ? entry.priority : 'secondary' });
  }
  const categories = [...merged.values()].sort((left, right) => Number(right.priority === 'primary') - Number(left.priority === 'primary'));
  const intents = [...current.intents];
  for (const intent of capabilities.values()) {
    if (!intents.some(item => item.capability === intent.capability)) intents.push({ ...intent, sources: ['history'], matches: [] });
  }
  const lead = inherited.filter(([, weight]) => weight >= INHERIT_PRIMARY).map(([category]) => category);
  return {
    ...current, intents, categories,
    inherited: { missions: history.length, categories: inherited.map(([category, weight]) => ({ category, weight })) },
    notes: [`Shorthand prompt: inherited ${lead.length ? lead.join(', ') : 'secondary context'} from the last ${history.length} workspace mission${history.length > 1 ? 's' : ''}.`,
      ...current.notes.filter(note => !note.startsWith('No doctrinal capability'))],
  };
}

function abstractOrder(category: AbstractMcpCategory): number {
  return abstractMcpCategories.indexOf(category);
}
