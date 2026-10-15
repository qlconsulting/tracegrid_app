import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { test } from 'node:test';
import specData from '../lib/tracegrid/gridlock/doctrinal-capabilities.json';
import realWordsData from '../lib/tracegrid/gridlock/real-words.json';
import { bindTools, housekeeping, memoryToolMap, type CategoryToolRow } from '../lib/tracegrid/gridlock/binding';
import { abstractMcpCategories, featureScopeId, featureScopeIds, type AbstractMcpCategory } from '../lib/tracegrid/gridlock/categories';
import { candidateCategories, normalizedWords, parseDoctrine, resolveIntake, semanticUnits, spellingCorrection, type GatewayResult } from '../lib/tracegrid/gridlock/gateway';
import { routeMission, routingGaps } from '../lib/tracegrid/gridlock/planner';
import { snapshotToolMap } from '../lib/tracegrid/gridlock/simulation';
import { enforceToolCoverage, type CallableTool, type CoverageCatalog } from '../lib/tracegrid/conductor/tool-coverage';

// GRIDLOCK's parsing, binding and planner rules, pinned against the working specification. These rules do not depend on
// the semantic model, so Layer 2 uses the deterministic lexical similarity here: the model directory is pointed at a path
// with no model before anything loads it. tracegrid-gridlock-semantic.test.ts covers the model.
process.env.GRIDLOCK_MODEL_DIR = 'data/models/no-model-for-rule-tests';

const spec = specData as unknown as {
  negations: string[]; openingNegations: { phrases: string[] }; narrowings: { phrases: string[]; openingPhrases: string[] }; collectionFocus: Record<string, string[]>; candidates: { count: number; minimumText: number };
};
const intake = (raw_text_prompt: string, ui_feature_scopes: string[] = [], ui_collection_focus: string[] = []) => ({ raw_text_prompt, ui_feature_scopes, ui_collection_focus });
const routed = (result: GatewayResult) => result.categories.map(entry => entry.category);
const excluded = (result: GatewayResult) => result.excluded.map(entry => entry.category).sort();
const resolve = (text: string, scopes: string[] = [], focus: string[] = []) => resolveIntake(intake(text, scopes, focus));

// ── Clauses and negation ─────────────────────────────────────────

test('"whereas" and "while" end a clause, so an exclusion before them stops there', () => {
  for (const contrast of ['whereas', 'while', 'but']) {
    const result = resolve(`Avoid social media chatter ${contrast} shareholder filings matter most.`);
    assert.ok(routed(result).includes('CORPORATE_REGISTRY'), `${contrast}: ${routed(result)}`);
    assert.deepEqual(excluded(result), ['OPEN_WEB_INTEL'], contrast);
  }
});

test('a negation covers its own words up to the end of its clause, however long its object, and no count of words limits it', () => {
  // "propaganda" is the 8th token after "do not" in the first sentence, the 9th in the second and the 12th after "skip" in the third: all are
  // excluded. ("With" joins it to the transcripts; after "on" it would be a topic, which is set aside rather than excluded.)
  for (const text of ['Do not pull the archived regional radio transcripts with propaganda', 'Do not pull the archived regional radio station transcripts with propaganda',
    'Skip one two three four five six seven eight nine ten eleven propaganda']) {
    const parsed = parseDoctrine(text);
    assert.equal(parsed.negatedCapabilities.has('INFORMATION_ENVIRONMENT'), true, text);
    assert.equal(parsed.matches.has('INFORMATION_ENVIRONMENT'), false, text);
  }
  // The clause ends it: after "but" the propaganda archive is asked for.
  const contrast = parseDoctrine('Do not pull the archived regional radio station transcripts, but pull the propaganda archive');
  assert.equal(contrast.negatedCapabilities.has('INFORMATION_ENVIRONMENT'), false);
  assert.equal(contrast.matches.has('INFORMATION_ENVIRONMENT'), true);
  // A list item past the eighth word is still left out.
  excludes([
    ["Don't include the old pre-2019 quarterly shareholder meeting minutes or the stock price history", ['FINANCIAL_MARKETS']],
    ['We do not want the stock price chatter or anything else from the retail investor forums', ['FINANCIAL_MARKETS', 'OPEN_WEB_INTEL']],
  ]);
});

test('inside its clause an exclusion ends where its object does, near the negation or far from it', () => {
  excludes([
    // A reason: "too" and what the thing is, or "now that".
    ['Skip the forums, too unreliable to cite.', ['OPEN_WEB_INTEL']],
    ['Skip the forums, too unreliable to cite, and the blogs', ['OPEN_WEB_INTEL']],
    ['Drop the election forecasting, now that the senate has passed the new budget bill', ['GEOPOLITICAL_RISK']],
    // A purpose: "so that", whose manner phrase ("in more detail") qualifies the other request, not the exclusion.
    ["Don't spend any time on the stock charts so that the team can concentrate on the shell company network.", ['FINANCIAL_MARKETS']],
    ['Skip the crypto tracing so that the team can look at the port contracts in more detail.', ['FINANCIAL_MARKETS']],
    // A question after a comma; a relative clause after a comma is set aside, and the list goes on after it.
    ['Minus politics, what do we know about the port?', []],
    ['Minus the election angle, who owns the port operator?', ['GEOPOLITICAL_RISK']],
    ["Forget the shipping angle for now, which of the cooperative's directors also sit on the audit committee?", []],
    ['Ignore any article quoting the ministry spokesman, who has misreported the troop numbers every week since March.', []],
    ['Skip the stock prices, which are noisy, and the forums', ['FINANCIAL_MARKETS', 'OPEN_WEB_INTEL']],
    // A clause of its own in a run-on, a request opened by "please", and a verb of the work in British spelling.
    ['drop the media angle for now we need the wire transfers and bank payments between the two shell firms', []],
    ["No share prices, and please don't forward the police files to the client before legal signs off", ['FINANCIAL_MARKETS']],
    ['Skip the think-tank blogs and summarise what the draft law says about crypto exchanges', []],
    // A verb of the work with its particle after "and", a predicate that welcomes what follows "and", and a run-on clause after "too".
    ["Skip the state-run newspapers and comb through the opposition party's Telegram channels for the leaked memo.", ['GEOPOLITICAL_RISK']],
    ['Leave aside the bond markets and zero in on who financed the port expansion.', ['FINANCIAL_MARKETS']],
    ["Skip the Telegram channels run by the governor's office and the news sites are fine.", []],
    ["Drop the junta's press releases too they never say anything new about the troop movements.", []],
    // A speaker's correction that asks again; one that only puts the object right keeps the exclusion.
    ['drop the board member profiles actually no hang on I mean leave in the board member profiles', []],
    ['cut the officer profiles sorry no wait we do need the officer profiles', []],
    ['skip the stock prices sorry I mean the exchange rate and currency risk stuff', ['FINANCIAL_MARKETS']],
    // What the request is for, and a rule of conduct: one's own account, attending, making requests.
    ["Don't use your personal Facebook to check out their employees.", []],
    ['No need for anyone from the office to visit the port authority', []],
    ["Don't make any FOI requests about the police files", []],
    ["don't file any requests under the national access-to-records law for us", []],
    // The product something is left out of, read to the end of its noun phrase, and an exception after a word that covers everything.
    ['Cut the share price section from the West African rice smuggling brief', ['FINANCIAL_MARKETS']],
    ['Skip everything on the Lomé counterfeit-medicine case save the online pharmacy scrape', []],
    ["Out of scope: social media, local radio and anything from the tabloids, apart from the shipping firm's own statements.", ['OPEN_WEB_INTEL']],
    // A qualified item keeps its qualifier in the piece that names more of it.
    ['Leave out anything older than 2015, including the police reports', []],
    ['Drop anything written before 2019 about the timber case, police reports and academic studies included', []],
    // A report of work done, and what is to be avoided happening again.
    ['Skip the forums, police records checked already', ['OPEN_WEB_INTEL']],
    ['No hidden owners anywhere in the structure, both the Malta and the Cyprus registries checked twice, send the summary', []],
    ["what I really don't want is a repeat of the Lagos mess where the police data got mixed up", []],
    // Decoys: a part of the message taken back, a note to send, a name that starts with "No", "sorry" before a noun; not a "bit" the text does not
    // point to in the message, a "NO" before a cue, or "to" after a word that takes it.
    ['Ignore that last bit of the email about the port authority', []],
    ['Ignore the bit about the vessel seizures, the client has dropped that line of work.', ['CRIME_PUBLIC_SAFETY']],
    ['Pull the court filings for the bankruptcy case and NO Telegram material at all.', ['OPEN_WEB_INTEL']],
    ['Leave out absolutely everything relating to search engine rankings.', ['OPEN_WEB_INTEL']],
    ['Leave out the sorry state of the regional economy.', ['GEOPOLITICAL_RISK']],
    ['Drop the company secretary a short note about the overdue accounts', []],
    ['Drop the registrar filings', ['CORPORATE_REGISTRY']],
    ['Track the No Kings protests in Chicago', []],
  ]);
});

test('periods in abbreviations, numbers, domains and addresses keep the sentence, so an exclusion is not cut short', () => {
  for (const text of [
    'Do not pull U.S. stock prices or market data on the Panama shell company.',
    'Do not pull anything from bloomberg.com or stock prices on the Panama shell company.',
    'No need for approx. stock prices; just map who owns the Panama shell company.',
    'Do not use www.marketwatch.com/investing or stock prices; map who owns the Panama shell company.',
  ]) {
    const result = resolve(text);
    assert.equal(routed(result).includes('FINANCIAL_MARKETS'), false, `${text}: ${routed(result)}`);
    assert.ok(excluded(result).includes('FINANCIAL_MARKETS'), text);
    assert.ok(routed(result).includes('CORPORATE_REGISTRY'), text);
  }
  assert.deepEqual(excluded(resolve('Skip the reports on Battalion No. 4 propaganda.')), ['INFORMATION_INTEGRITY'], '"No. 4" does not end the sentence');
  const unit = resolve('Track No. 3 Brigade propaganda channels.');
  assert.ok(routed(unit).includes('INFORMATION_INTEGRITY'), '"No. 3" reads as "number 3", not as the negation "no"');
  assert.deepEqual(excluded(unit), []);
  assert.deepEqual(excluded(resolve('Estimate the No. of militia fighters near Bakhmut and their propaganda output.')), []);
  assert.deepEqual(excluded(resolve('Monitor the feed from 09:00 to 17:00, but skip weekend news.')), [], 'the colon of a time ends no clause');
});

test('a period still ends a sentence before a capital, after a missing space, and before an instruction', () => {
  assert.ok(routed(resolve('Map the propaganda outlets. Do not stop there.')).includes('INFORMATION_INTEGRITY'));
  for (const text of ['Skip the blogs.Map the front company directors.', 'skip blogs.map the front company directors', 'skip anything from the u.s. map the directors in cyprus']) {
    const result = resolve(text);
    assert.deepEqual(excluded(result), [], text);
    assert.match(semanticUnits(text).join(' '), /map the (front company )?directors/, text);
  }
  const initialism = resolve('Avoid sanctions imposed by the U.S. Map the propaganda outlets.');
  assert.ok(routed(initialism).includes('INFORMATION_INTEGRITY'), 'an initialism before a capital may end its sentence');
  assert.deepEqual(excluded(initialism), ['GEOPOLITICAL_RISK']);
});

test('"not", "never", "rather than", "instead of", "other than" and "except" set what follows aside without excluding a category', () => {
  for (const text of [
    'Trace the beneficial owners of the Dubai trading firm, not the stock prices.',
    'Trace the beneficial owners of the Dubai trading firm but not the stock prices.',
    'Trace the beneficial owners of the Dubai trading firm, never the stock prices.',
    'Trace the beneficial owners of the Dubai trading firm rather than its stock prices.',
    'Trace the beneficial owners of the Dubai trading firm instead of its stock prices.',
    'Trace the beneficial owners of the Dubai trading firm, everything except its stock prices.',
  ]) {
    const result = resolve(text);
    assert.ok(routed(result).includes('CORPORATE_REGISTRY'), text);
    assert.equal(routed(result).includes('FINANCIAL_MARKETS'), false, `${text}: ${routed(result)}`);
    assert.deepEqual(excluded(result), [], `${text}: a narrowing excludes nothing`);
    assert.equal(/stock|price/.test(semanticUnits(text).join(' ')), false, `${text}: the semantic model does not read what was set aside`);
  }
  // An order that opens with "never" excludes as one with "do not" would, and a "never" that narrates or reports excludes nothing.
  assert.deepEqual(excluded(resolve('Trace the beneficial owners of the Dubai trading firm and never pull stock prices.')), ['FINANCIAL_MARKETS']);
  assert.deepEqual(excluded(resolve('The analysts traced the beneficial owners and never pulled stock prices.')), []);
  // What the request is for is kept: "for" after the object names it.
  assert.deepEqual(semanticUnits('Pull registry records other than stock prices for the Cyprus holding network.'), ['pull registry records for the cyprus holding network']);
  assert.match(semanticUnits('Use corporate filings rather than stock prices to map the Cyprus holding network.').join(' '), /filings map the cyprus holding network/, 'a purpose after the contrast is kept');
  // Setting the contact details aside does not exclude people sourcing, which the same request asks for.
  assert.deepEqual(excluded(resolve('Find people search sites for the subject, but not his contact details.')), []);
});

test('"not" that does not narrow: "not only", "not many", "not limited to", "not to mention" and a "not" that describes', () => {
  assert.ok(routed(resolve('Track not only the propaganda outlets but also the bot networks amplifying them in the Baltics.')).includes('INFORMATION_INTEGRITY'));
  assert.ok(routed(resolve('Not only the propaganda outlets matter; map the bot networks too.')).includes('INFORMATION_INTEGRITY'));
  for (const [text, kept] of [
    ['Assess whether the ceasefire claims coming out of Khartoum are not supported by credible sources.', /not supported by credible sources/],
    ['Collect information from sources including but not limited to social media, court records and news.', /social media court records and news/],
    ['Not clear who owns the Panama shell company; map its directors.', /who owns the panama shell company/],
    ['Not many outlets covered the census results in Ward 7, so pull the census data.', /census results/],
    ['Map the shell company directors, not to mention their offshore accounts.', /offshore accounts/],
    ['Monitor the channel daily except when the cell goes offline.', /when the cell goes offline/],
  ] as const) assert.match(semanticUnits(text).join(' '), kept, text);
});

test('"omit" and "disregard" exclude like "skip" and "ignore"; a verb negation that describes someone else excludes nothing', () => {
  for (const text of [
    'Omit the stock prices; map who owns the Cyprus holding network.',
    'Disregard the stock prices and map the beneficial owners of the Cyprus holding network.',
    'Please avoid stock prices and map the beneficial owners of the Cyprus holding network.',
    'map the beneficial owners of the cyprus holding network dont include stock prices or market data',
  ]) {
    const result = resolve(text);
    assert.deepEqual(excluded(result), ['FINANCIAL_MARKETS'], text);
    assert.equal(routed(result).includes('FINANCIAL_MARKETS'), false, text);
  }
  for (const [text, kept] of [
    ['Track tankers that disregard EU sanctions on Russian oil.', 'GEOPOLITICAL_RISK'],
    ['Check which filings omit the beneficial owner of the Panama shell company.', 'CORPORATE_REGISTRY'],
    ['Find vessels that skip AIS reporting near the strait.', 'CRIME_PUBLIC_SAFETY'],
    ['Find companies that don\'t disclose their beneficial owners in Cyprus.', 'CORPORATE_REGISTRY'],
    ['Flag every exporter that ignores the EU sanctions regime.', 'GEOPOLITICAL_RISK'],
    ['The regime avoids sanctions through front companies in Dubai.', 'GEOPOLITICAL_RISK'],
    ['Find posts claiming there is no evidence of sanctions evasion.', 'FINANCIAL_MARKETS'],
    ['Track narratives saying people should not trust the sanctions regime.', 'GEOPOLITICAL_RISK'],
  ] as const) assert.equal(excluded(resolve(text)).includes(kept), false, `${text}: ${excluded(resolve(text))}`);
});

test('inside an exclusion, a contrast keeps what follows it, while "and not", "never" and "not even" go on with it', () => {
  const kept = resolve('Skip the stock prices, not the beneficial owners of the Cyprus holding network.');
  assert.deepEqual(excluded(kept), ['FINANCIAL_MARKETS']);
  assert.ok(routed(kept).includes('CORPORATE_REGISTRY'));
  assert.deepEqual(excluded(resolve('Do not pull any market data other than the share price moves of the Cyprus holding network.')), [],
    'the share price moves are asked for, so market data is not excluded');
  assert.match(semanticUnits('No sources other than court records for the Panama shell company.').join(' '), /court records for the panama shell company/);
  assert.match(semanticUnits('Use nothing except police reports and court filings for the Phoenix burglary series.').join(' '), /police reports and court filings/);
  assert.deepEqual(excluded(resolve('Avoid the blogs and never pull stock prices for the Dubai trading firm.')), ['FINANCIAL_MARKETS']);
  assert.deepEqual(excluded(resolve('Don\'t monitor social media, and not the dark web either.')), ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']);
  assert.deepEqual(excluded(resolve('Exclude social media and forums, and never search the dark web.')), ['OPEN_WEB_INTEL']);
  assert.deepEqual(semanticUnits('Skip the stock prices, not even share prices.'), []);
});

test('phrases that only start like a negation do not exclude', () => {
  const reminder = resolve("Map the shell company directors in Riga and don't forget the share price moves.");
  assert.ok(routed(reminder).includes('FINANCIAL_MARKETS'), `${routed(reminder)}`);
  assert.deepEqual(excluded(reminder), []);
  assert.deepEqual(excluded(resolve('Never overlook the court filings on the cartel\'s front companies.')), []);
  const absence = resolve('Confirm there are no propaganda campaigns targeting the Moldovan election.');
  assert.ok(routed(absence).includes('INFORMATION_INTEGRITY'), 'checking for absence asks for the check');
  assert.deepEqual(excluded(absence), []);
  assert.ok(routed(resolve('Check the no-strike list against the propaganda outlets near the border.')).includes('INFORMATION_INTEGRITY'), 'the no-strike list is a term');
  assert.deepEqual(excluded(resolve('Pull no more than five shell company filings for the cartel.')), []);
  const lapsed = resolve('The website is no longer active, so check archived social media posts about the militia.');
  assert.ok(routed(lapsed).includes('OPEN_WEB_INTEL'), `${routed(lapsed)}`);
  assert.deepEqual(excluded(lapsed), []);
  // The idiom gives way when it starts an exclusion after all, and a check for absence needs the check.
  assert.deepEqual(excluded(resolve('There is no need to pull stock prices; map the beneficial owners of the shell company.')), ['FINANCIAL_MARKETS']);
  assert.deepEqual(excluded(resolve('We no longer need the social media sweep; focus on the corporate registry.')), ['OPEN_WEB_INTEL']);
  assert.deepEqual(excluded(resolve('There are no stock prices in scope; map the beneficial owners of the shell company.')), ['FINANCIAL_MARKETS']);
  // Inside an exclusion, an idiom that only describes stays part of it.
  assert.deepEqual(semanticUnits('Skip news, not to mention blogs.'), []);
});

test('a new instruction after a comma or "and" ends an exclusion, but another item of a list does not', () => {
  const comma = resolve('Skip the social media chatter, map the Montenegro front company directors.');
  assert.ok(routed(comma).includes('CORPORATE_REGISTRY'), `${routed(comma)}`);
  assert.deepEqual(excluded(comma), ['OPEN_WEB_INTEL']);
  assert.ok(routed(resolve('Skip the social media chatter and map the Montenegro front company directors.')).includes('CORPORATE_REGISTRY'));
  assert.deepEqual(excluded(resolve('Skip blogs, map the directors of the shell company.')), []);
  assert.deepEqual(excluded(resolve('No need for news coverage, just profile the cartel leadership.')), ['REALTIME_MONITORING']);
  assert.deepEqual(excluded(resolve('Avoid blogs, forums and stock prices; map the Montenegro front company directors.')), ['FINANCIAL_MARKETS', 'OPEN_WEB_INTEL'],
    'a comma between nouns keeps the list excluded');
  assert.deepEqual(excluded(resolve('Ignore blogs, watch lists and sanctions lists for this one.')), ['GEOPOLITICAL_RISK', 'REALTIME_MONITORING'], '"watch lists" is an item');
  assert.deepEqual(semanticUnits('Don\'t scrape, monitor, or archive their Telegram channel; just profile the leadership.'), ['just profile the leadership'], 'a list of verbs');
  assert.deepEqual(excluded(resolve('Note that no news coverage is needed for the cartel\'s front companies.')), ['REALTIME_MONITORING'], '"needed" closes the exclusion');
});

test('a colon carries an exclusion over the list it introduces, not over an explanation', () => {
  const list = resolve('Exclude the following sources: social media chatter, stock prices and market data. Map the Montenegro front company directors.');
  assert.deepEqual(excluded(list), ['FINANCIAL_MARKETS', 'OPEN_WEB_INTEL']);
  assert.ok(routed(list).includes('CORPORATE_REGISTRY'));
  assert.deepEqual(excluded(resolve('Exclude: social media, forums, blogs. Map the shell company directors.')), ['OPEN_WEB_INTEL']);
  assert.deepEqual(excluded(resolve('Do not include the following: stock prices, news, social media.')), ['FINANCIAL_MARKETS', 'OPEN_WEB_INTEL', 'REALTIME_MONITORING']);
  for (const text of [
    'Ignore the news: we need the shell company\'s directors.',
    'Don\'t bother with social media: the client wants court records and corporate filings.',
    'Skip the press coverage: what matters is the beneficial ownership chain.',
  ]) assert.equal(excluded(resolve(text)).includes('CORPORATE_REGISTRY'), false, text);
  assert.ok(routed(resolve('Note: the Montenegro front company directors are the priority.')).includes('CORPORATE_REGISTRY'), 'a colon with no exclusion before it is an ordinary break');
});

test('an exclusion stated after its object covers that object', () => {
  const after = resolve('Map the directors of the shell company. Financial background not needed.');
  assert.deepEqual(excluded(after), ['FINANCIAL_MARKETS']);
  assert.ok(routed(after).includes('CORPORATE_REGISTRY'));
  assert.deepEqual(excluded(resolve('Social media is out of scope; map the beneficial owners of the shell company.')), ['OPEN_WEB_INTEL']);
  assert.deepEqual(excluded(resolve('map the shell company directors stock prices not needed')), ['FINANCIAL_MARKETS'], 'only the two words before it');
});

test('"should not" and "must not" exclude only what the team or its product is asked not to do', () => {
  assert.deepEqual(excluded(resolve("The report shouldn't cite forums or Telegram; map the propaganda network.")), ['OPEN_WEB_INTEL']);
  assert.deepEqual(excluded(resolve('We must not scrape the executives\' profiles; map their corporate holdings.')), ['PEOPLE_SOURCING']);
  // A rule of conduct limits how the team works, not what it collects.
  assert.deepEqual(excluded(resolve('We must not contact the subjects; map their corporate holdings.')), []);
  assert.deepEqual(excluded(resolve("Find the subject's current address and employer. Do not contact him or his associates.")), []);
  for (const [text, kept] of [
    ['Under the new law, banks must not process crypto payments; summarize the legislation.', 'FINANCIAL_MARKETS'],
    ['Summarize the new rule that platforms should not host political ads.', 'GEOPOLITICAL_RISK'],
    ['Map accounts saying people must not vote, especially on Telegram and Facebook.', 'OPEN_WEB_INTEL'],
  ] as const) assert.equal(excluded(resolve(text)).includes(kept), false, text);
});

test('reported words are not requests, unless the person asking reports them', () => {
  assert.deepEqual(excluded(resolve('The ministry says citizens must not travel to the border region; map the protests.')), []);
  assert.deepEqual(excluded(resolve('Check whether Sandgate Logistics has an offshore arm (the CEO insists there is no subsidiary or shell company in Cyprus).')), []);
  assert.deepEqual(excluded(resolve('As I said, skip the news and pull the registry filings for Orsk Ltd.')), ['REALTIME_MONITORING']);
  const client = resolve('The client said no social media for this one, just the shareholder register.');
  assert.deepEqual(excluded(client), ['OPEN_WEB_INTEL']);
  assert.deepEqual(excluded(resolve('My boss insists we avoid Telegram, so map the propaganda narrative from mainstream outlets.')), ['OPEN_WEB_INTEL']);
});

test('answers, checks for absence, a "without" that describes and idioms exclude nothing', () => {
  for (const [text, kept] of [
    ['No, I meant the corporate registry, not the news.', 'CORPORATE_REGISTRY'],
    ['Confirm no new troop deployments near the border this week.', 'GEOPOLITICAL_RISK'],
    ['Verify that there were no arrests linked to the cartel in Sinaloa.', 'CRIME_PUBLIC_SAFETY'],
    ['Find tankers sailing without AIS near the strait.', 'CRIME_PUBLIC_SAFETY'],
    ['Map the districts left without emergency power after the strike.', 'CRIME_PUBLIC_SAFETY'],
    ['Without delay please pull the incorporation certificate and shareholder list.', 'CORPORATE_REGISTRY'],
    ['Leave no stone unturned on his associates and contacts.', 'PEOPLE_SOURCING'],
    ["I don't know who runs the shell companies; map their directors.", 'CORPORATE_REGISTRY'],
    ["Don't stop the hourly watch on the strait.", 'REALTIME_MONITORING'],
  ] as const) assert.equal(excluded(resolve(text)).includes(kept), false, `${text}: ${excluded(resolve(text))}`);
  assert.deepEqual(excluded(resolve('Make sure there are no social media accounts in the sweep of the cartel.')), ['OPEN_WEB_INTEL'], '"make sure" asks, it does not check');
});

test('a span ends at a new clause, a restriction, a condition and where to leave things out', () => {
  for (const [text, out, kept] of [
    ["Please don't include market data, the client wants the regulatory picture only.", 'FINANCIAL_MARKETS', 'POLICY_RESEARCH'],
    ['dont forget to exclude telegram from the bot analysis', 'OPEN_WEB_INTEL', 'INFORMATION_INTEGRITY'],
    ['no social media, forums etc. the client wants the registry filings only', 'OPEN_WEB_INTEL', 'CORPORATE_REGISTRY'],
    ['Ignore social media for now, can you watch for districts left without emergency power.', 'OPEN_WEB_INTEL', 'CRIME_PUBLIC_SAFETY'],
    ["Don't escalate unless the live feed shows troops at the border.", undefined, 'REALTIME_MONITORING'],
    ["Don't panic and watch the live feed for the strike.", undefined, 'REALTIME_MONITORING'],
    ['no long intro just give me the coup risk in Niamey', undefined, 'GEOPOLITICAL_RISK'],
  ] as const) {
    const result = excluded(resolve(text));
    if (out) assert.ok(result.includes(out), `${text}: ${result}`);
    assert.equal(result.includes(kept), false, `${text}: ${result}`);
  }
});

test('a list after a negation is covered item by item, and a list of "not"s goes on with it', () => {
  for (const text of [
    'Ignore press coverage, social media, forums, Telegram channels and the dark web for this one.',
    "Don't use social media, not forums, not Telegram; verify the claim through the outlet.",
    'No social media, not Telegram either.',
  ]) assert.ok(excluded(resolve(text)).includes('OPEN_WEB_INTEL'), text);
  const engines = resolve('Avoid social media and search engine results; map the shell company directors.');
  assert.deepEqual(excluded(engines), ['OPEN_WEB_INTEL'], '"search engine results" is an item, not an instruction');
  assert.ok(routed(engines).includes('CORPORATE_REGISTRY'));
});

test('a contrast that opens a sentence ends at its comma, and abbreviations and domains read as one sentence', () => {
  assert.match(semanticUnits('Other than Telegram, scour every forum for the leaked file.').join(' '), /scour every forum for the leaked file/);
  assert.match(semanticUnits('Rather than news reports, rely on primary documents.').join(' '), /rely on primary documents/);
  assert.match(semanticUnits('Not the news, the registry filings for Delmar Ltd.').join(' '), /the registry filings for delmar ltd/);
  assert.deepEqual(excluded(resolve("Don't pull news on Acme Ltd. the shareholder register is enough.")), ['REALTIME_MONITORING'], 'a determiner after "Ltd." starts a sentence');
  assert.match(semanticUnits('Pull the filings on brreg.no and the beneficial owner declarations.').join(' '), /beneficial owner declarations/, '"brreg.no" is one word, not the negation "no"');
});

test('a negated cue excludes its category unless another cue for it was affirmed', () => {
  assert.deepEqual(excluded(resolve('Watch the latest headlines out of Port Sudan, but skip the live feed.')), [], '"watch" and "latest" keep real-time monitoring');
  assert.deepEqual(excluded(resolve('Keep reading crypto prices. No need for central bank statements.')), [], 'crypto prices keep the financial markets');
  assert.deepEqual(excluded(resolve('Do not pull any market data other than the share price moves of the Cyprus holding network.')), []);
  assert.deepEqual(excluded(resolve('Pattern of life on the smuggling cell in Agadez; no news coverage needed.', [], ['News'])), ['REALTIME_MONITORING'],
    'an exclusion overrides the collection focus');
});

// ── Exclusions in other forms, and what only looks like one ──────

/** Asserts the categories each text excludes. */
const excludes = (rows: [string, string[]][]) => { for (const [text, expected] of rows) assert.deepEqual(excluded(resolve(text)), [...expected].sort(), text); };

test('an aside after "do not" holds back the verb it negates, and a request the brief carries is a request', () => {
  excludes([
    ['Do not, under any circumstances, pull anything from the dark web for this client.', ['OPEN_WEB_INTEL']],
    ["Don't, please, use social media for this one.", ['OPEN_WEB_INTEL']],
    ['Do not panic, pull the court records on the cartel.', []],
    ['client brief says "do not include crypto or the bank side". so: tankers only.', ['FINANCIAL_MARKETS']],
    ['The tasking says do not use social media for the cartel sweep.', ['OPEN_WEB_INTEL']],
    ['The extremist channel says do not trust the mainstream news.', []],
  ]);
});

test('hyphenated compounds, host names and "No" before a number negate nothing, and a long phrase before "and" is no list', () => {
  excludes([
    ["Impact of the no-confidence vote on the government's stability and the bond market.", []],
    ['No-deal Brexit impact on trade flows and border checks at the port of Dover', []],
    ['Pull the never-before-seen footage of the strike.', []],
    ['A portal called no-nominees.io says it lists the real beneficial owners of offshore companies.', []],
    ['IMO No 9365983: port calls and AIS gaps since designation', []],
    ['UNSCR no 2231 snapback: regional military reaction so far?', []],
    ['Skip social media; no 2019 filings.', ['CORPORATE_REGISTRY', 'OPEN_WEB_INTEL']],
  ]);
  assert.match(semanticUnits('Check sanctionssearch.ofac.treas.gov for the vessel owner.').join(' '), /sanctionssearchofactreasgov for the vessel owner/);
});

test('"forget", "drop", "remove", "nix", "minus" and "stop monitoring" exclude where a phrase opens; "not including" anywhere', () => {
  excludes([
    ['Forget the news and the stock price: I need the beneficial owners of Orlov Logistics.', ['FINANCIAL_MARKETS', 'REALTIME_MONITORING']],
    ['Per mgmt, drop the crypto exchanges from scope and focus on the UAE front companies.', ['FINANCIAL_MARKETS']],
    ['Remove the social media section and expand the part on regional troop deployments.', ['OPEN_WEB_INTEL']],
    ['Give me the quake response in Hualien (nix the live feed stuff).', ['REALTIME_MONITORING']],
    ["Give me the whole picture on Grupo Azteca's bank lenders, minus the political noise.", ['GEOPOLITICAL_RISK']],
    ['Stop monitoring the Telegram feed and pull the archived company filings instead.', ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
    ['Map the San Francisco shell companies and their bank accounts.', []],
    ['Drop a pin on every port the tanker called at since March.', []],
    ['Assess whether the junta will dissolve parliament and remove the opposition leaders.', []],
    ['Remove my address from people-finder sites.', []],
    ["Map Wagner's network in the CAR, not including news coverage.", ['REALTIME_MONITORING']],
    ['Drop in Russian oil exports since May: explain the causes.', []],
    ['Track the price drop for Brent crude this week.', []],
    ['The board voted to forgo the dividend; assess the market reaction.', []],
    ['Minus 40 degrees in Yakutsk: assess the impact on the military convoy.', []],
    ['Who ordered the platforms to remove the posts about the strike?', []],
    ['Remove-and-replace orders for Huawei gear: which carriers are affected?', []],
  ]);
});

test('a label answered after its colon is excluded, never on a bare "no", and "Not needed:" covers the list after it', () => {
  excludes([
    ['Scope: Sahel regional stability\nMarket impact: not needed, desk already has it', ['FINANCIAL_MARKETS']],
    ['Need: flight paths May to Aug\nNews: leave out\nShell company angle: leave out', ['CORPORATE_REGISTRY', 'REALTIME_MONITORING']],
    ['Border tensions, next 90 days:\n- troop movements: yes\n- economic impact: not needed\n- social media: skip', ['FINANCIAL_MARKETS', 'OPEN_WEB_INTEL']],
    ['Background check on Viktor Hale. Sanctions hit: no. PEP: yes. Adverse media: yes.', []],
    ['Exclusions: none, social media and police reports both fine.', []],
    ['need a quick read on the moldova election.\nnot needed: polling methodology, academic research on it.', ['POLICY_RESEARCH']],
    ['Excluded from this review: market data, analyst notes. Included: registry filings.', ['FINANCIAL_MARKETS']],
    ["Don't need: news, forums. Need: the registry extract for Halvorsen AS.", ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
    ['Subject: Dana Whitcomb\nPrior arrests: no\nTask: current employer and known associates', []],
    ['Social media: no posts after 3 May. Check the Telegram channel it moved to.', []],
    ['Exclude the following: the client already has the shareholder register.', []],
  ]);
});

test('a phrase before "please no", and what stands between "keep" or "leave" and "out", are excluded; a bare "no" is not', () => {
  excludes([
    ['Summarize what the AI Act requires of GPAI providers, news commentary no thanks.', ['REALTIME_MONITORING']],
    ['KYC refresh for Arvid Lindqvist\n- PEP - yes\n- Sanctions hit - no, rescreen against OFAC and EU lists', []],
    ['Track reactions to the slogan Policia si, cartel no.', []],
    ['Ownership tree for Halcyon Ferries Ltd. Social media, please no.', ['OPEN_WEB_INTEL']],
    ['Leave the employees out of it; we only need the entity-level filings for Brindle Freight.', ['PEOPLE_SOURCING']],
    ['keep the press and social media out of it: pull ais history and port calls for the selin k.', ['OPEN_WEB_INTEL']],
    ['Is the answer yes or no? Check the sanctions list for Volga Shipping.', []],
    ['Keep an eye out for troop movements near the border.', []],
    ['Leave the analysts out of the loop and map the shell companies quietly.', []],
  ]);
});

test('exclusions stated after their object in other forms, and the descriptions that only look like them', () => {
  excludes([
    ['IOC lookup on 185.220.101.4 for the ransomware gang, dark web mentions can be skipped.', ['OPEN_WEB_INTEL']],
    ['press releases and investor decks are to be avoided, pull the incorporation docs instead', ['FINANCIAL_MARKETS']],
    ['Anything from the news is off the table; build the timeline from primary documents.', ['REALTIME_MONITORING']],
    ["need a director history for orbis grain ltd. crypto links aren't relevant here.", ['FINANCIAL_MARKETS']],
    ['SDN screen on Kaluga Trans LLC, social media excluded, need it by EOD', ['OPEN_WEB_INTEL']],
    ["Map the Iranian tankers in Malaysian waters, news reports we don't need, just vessel names", ['REALTIME_MONITORING']],
    ['Financial angle is not a priority; focus on the military chain of command.', ['FINANCIAL_MARKETS']],
    ['Live feeds and breaking news — out of scope for this one — we need a retrospective on the Derna flood.', ['REALTIME_MONITORING']],
    ['Verify the leaked memo. Social media traceback unneccessary.', ['OPEN_WEB_INTEL']],
    ['Show me which vessels the sanctions excluded.', []],
    ['List the Cyprus companies not required to file accounts.', []],
  ]);
});

test('a second negation cancels the first, a negation of nothing excludes nothing, and a request undoing a negation asks', () => {
  excludes([
    ["There's no way we can leave out the 2024 ship-to-ship transfers.", []],
    ['There is NO way we skip the ADS-B data on this one.', []],
    ['No need to skip the crypto wallets this time, trace them.', []],
    ['Leave out nothing on the shareholder side.', []],
    ['Ignore none of the filings; map every subsidiary.', []],
    ["pls don't omit the ship-to-ship data next time", []],
    ['Our report must not exclude the bot activity.', []],
    ['- No skipping the beneficial owner layer this time\n- No excuses on the Cyprus filings either', []],
  ]);
});

test('a predicate, what the request is for and what is wanted instead end an exclusion; a deliverable after "for" asks for nothing', () => {
  excludes([
    ['No social media is allowed for the cartel sweep.', ['OPEN_WEB_INTEL']],
    ['Any source other than state media is fine for the Belarus border incident.', []],
    ['Do not pull stock prices for the shell company.', ['FINANCIAL_MARKETS']],
    ["Don't look for bank accounts, map the shell company.", ['FINANCIAL_MARKETS']],
    ['There is no requirement for market data; map the beneficial owners.', ['FINANCIAL_MARKETS']],
    ["Don't forget to exclude social media from the sweep.", ['OPEN_WEB_INTEL']],
    ['dont pull news dont pull stock data just the company filings and director list for vantor ag', ['FINANCIAL_MARKETS', 'REALTIME_MONITORING']],
    ['Without the lobbying angle and with the full legislation history, summarize Ohio HB 6.', []],
    ['No social media and check arrest records for the suspect from 2015 on', ['OPEN_WEB_INTEL']],
    ['Avoid forums, check-in data, and travel patterns for the suspect.', ['OPEN_WEB_INTEL']],
    // The deliverable an exclusion stated after its object leaves something out of is no cue either.
    ['Map the cartel front companies; social media excluded from the sweep.', ['OPEN_WEB_INTEL']],
    ['Telegram can be skipped in this sweep, map the smuggling routes.', ['OPEN_WEB_INTEL']],
  ]);
  assert.deepEqual(semanticUnits('Do not pull stock prices for the shell company.'), ['for the shell company']);
});

test('descriptions with "no", questions and a negation verb after a third party\'s modal exclude nothing', () => {
  excludes([
    ['Verify the fund made no payments to Vostok Capital after 1 March.', []],
    ['Mgmt claims no market exposure to Evergrande paper; verify against their 10-Q.', []],
    ['Pull the insurance claims, no social media.', ['OPEN_WEB_INTEL']],
    ['Which subsidiaries does the 2025 annual report exclude from consolidation, and who are their directors?', []],
    ["There's no way the cartel could skip the port inspections; check the customs records.", []],
    ['why is there still no leak site post from lockbit about the hospital breach', []],
    ['how come theres no police report on the 2am shooting on 5th st, check what exists for that night', []],
    ["Check whether it's true there was no cartel presence in Tierra Blanca before 2023.", []],
    ['No results for the vessel name on Equasis — search by IMO 9417464 instead.', []],
    ['no sign of troop buildup on the border per the ministry. sanity-check that with imagery.', []],
    ['it goes without saying that election unrest is the priority, map every incident', []],
    ['Not more than two pages on the Sahel coup belt.', []],
    ['Skip-trace the registered agent for Pinecrest Holdings LLC.', []],
  ]);
});

test('a relative clause, a noun such as "think tank" and a purpose after an "-ing" noun do not cut an exclusion short', () => {
  excludes([
    ["don't bother with the payment trail or the bank stuff we already have, map the officials who signed off", ['FINANCIAL_MARKETS']],
    ['Leave out the academic and think tank studies on Chinese influence operations.', ['POLICY_RESEARCH']],
    ['No live news monitoring for the Kenyan election bot-network report, just account-level evidence.', ['REALTIME_MONITORING']],
    ['Follow the ransom payments out of the extortion ring, without naming individual employees.', ['PEOPLE_SOURCING']],
    ["We can't afford to leave out the police arrest records this time.", []],
    ["I wouldn't skip the online ad libraries for the election scan.", []],
  ]);
});

test('reports, questions, rules about the world, conditions and tallies only look like exclusions', () => {
  excludes([
    ['Is a coup off the table in Niamey?', []],
    ['Sanctions are off the table, the minister said; assess the oil market.', []],
    ['The minister said: sanctions are off the table. Assess the oil market.', []],
    ['The arrest was unnecessary. Find the officers involved.', []],
    ['Crypto payments are off limits under the new rule; summarize the enforcement record.', []],
    ['Under the new law, foreign funding is off limits; map which NGOs still receive it.', []],
    ['Telegram has been off limits since the coup; track how the junta opponents organize.', []],
    ['The report should not exceed two pages on the sanctions regime.', []],
    ['The assessment must not be limited to the military threat; include the economic picture.', []],
    ["Don't rely on Telegram alone; verify the claim against court records.", []],
    ["Don't take the casualty figures circulating on social media at face value; check the hospital records.", []],
    ['If the shipment is seized, drop the port surveillance and pivot to the cartel finances.', []],
    ['Map the front line near Pokrovsk, and stop monitoring the Telegram channels once the offensive ends.', []],
    ['Death toll from the Karachi attack: 40 so far, not including police officers. Assess the security response.', []],
    ['At least 31 killed in the Kharkiv strike, not including military personnel; map the damage.', []],
    ['Track how pirates board tankers off Somalia and remove the AIS transponders.', []],
    ['Drop Site News reported Israeli strikes near Rafah; verify the footage.', []],
    ['Track the protests in Tbilisi and drop any breaking news in the Slack channel.', []],
    ['Gulf banks hold off on Syrian deals despite the sanctions relief; assess the financial risk.', []],
    ["Analyze the platform's disregard for disinformation policy during the Romanian election.", []],
    ['Find tankers sailing w/o AIS near Fujairah in the last 30 days.', []],
    ['Map the front companies the IRGC uses to avoid sanctions.', []],
    ['Track the accounts pushing the No Kings hashtag on social media.', []],
    ['Gang shootings in Tijuana. No arrests on record, so lean on court records.', []],
    ['Forget what I said about social media, we need it after all.', []],
    ["Don't leave the crypto wallets out this time; trace every transfer.", []],
    ['skip the news on acme corp. stock prices are what we need for the valuation', ['REALTIME_MONITORING']],
    ['Mingus Capital, its tankers and their port calls since 2022.', []],
  ]);
});

test('briefs: bullets under a header, a header that ends the list, and tags or counts that do not cancel a request', () => {
  excludes([
    ['Map the shell company directors.\nNot needed:\n- stock prices\n- news', ['FINANCIAL_MARKETS', 'REALTIME_MONITORING']],
    ['- Out of scope:\n  - crypto wallets\n  - social media\n- In scope:\n  - stock prices\n  - court filings', ['OPEN_WEB_INTEL']],
    ['Exclusions: not applicable, social media and police reports both fine.', []],
    ['Shadow fleet tankers avoid the following: EU ports, AIS broadcasts and Western insurers. Map the alternatives they use.', []],
    ['No blogs, forums etc. court records and police reports only.', ['OPEN_WEB_INTEL']],
    ['No blogs, forums, podcasts, newsletters, substacks, op-eds or tabloids, registry filings only.', ['OPEN_WEB_INTEL']],
    ['Skip social media, as noted.', ['OPEN_WEB_INTEL']],
    ['Collect what the MoD spokesman said yesterday, no social media.', ['OPEN_WEB_INTEL']],
    ['Track the 12 tankers in the shadow fleet, excluding the news coverage.', ['REALTIME_MONITORING']],
    ['The scope includes no social media; map the shell company directors.', ['OPEN_WEB_INTEL']],
    ['Track the protests in Tbilisi, and stay away from the news feeds.', ['REALTIME_MONITORING']],
    ['Stock prices and market commentary are out of scope; map the directors.', ['FINANCIAL_MARKETS']],
  ]);
});

test('an exclusion stated after its object that states a rule, a scene or a fact excludes nothing; one that frames a request still asks', () => {
  excludes([
    ["Beneficial ownership disclosure is not required in Delaware. Find out who is behind Northwind Holdings.", []],
    ["In Wyoming, ownership filings aren't required; who is behind Juniper Peak Holdings?", []],
    ["Under the new procurement rule Chinese firms are excluded; map how they still win contracts.", []],
    ["Military escalation is not a priority for Washington right now. How will Caracas respond?", []],
    ["Track Chinese firms excluded from the list of approved suppliers.", []],
    ["Ground troops are off the table, which leaves air strikes as the main option; assess Iranian air defenses.", []],
    ["For this sweep, crypto is off the table.", ['FINANCIAL_MARKETS']],
    ["Market data isn't needed in the final report.", ['FINANCIAL_MARKETS']],
    ["Market data is not important right now.", ['FINANCIAL_MARKETS']],
    ["Build a profile of the 4 board members at Halvorsen Shipping social media digging not needed just employment history and known associates", ['OPEN_WEB_INTEL']],
  ]);
});

test('rules of conduct, also over a colon or a list, and reports by third parties exclude nothing; a relayed instruction still asks', () => {
  excludes([
    ["Do not: contact the subject or her relatives. Find her current employer.", []],
    ["Avoid:\n- contacting the family\n- posting online\nFind the subject's current address.", []],
    ["Refrain from speculating about police involvement.", []],
    ["Steer clear of naming sources in the report.", []],
    ["Do not like, share or comment on any Telegram posts.", []],
    ["Make no assumptions about the bank's owners; trace the transfers.", []],
    ["Skip contact details; trace the shell company filings.", ['PEOPLE_SOURCING']],
    ["Do not:\n- use social media\n- pull stock prices", ['FINANCIAL_MARKETS', 'OPEN_WEB_INTEL']],
    ["Analysts say military options are off the table. What does that mean for Taiwan?", []],
    ["The RSF commander said military operations are off the table.", []],
    ["Philippine officials say no Chinese military aircraft entered the ADIZ this week; check flight tracking.", []],
    ["Our lawyer says no social media.", ['OPEN_WEB_INTEL']],
    ["The partner says no social media for this one.", ['OPEN_WEB_INTEL']],
  ]);
});

test('conditions, time limits, tallies, time windows and things a plural noun lacks only look like exclusions', () => {
  excludes([
    ["Hold off on monitoring the news until the ceasefire holds.", []],
    ["Skip the news if it's older than 48 hours.", []],
    ["If possible, skip social media.", ['OPEN_WEB_INTEL']],
    ["Unless the client says otherwise, exclude social media from the Kenyan election sweep.", ['OPEN_WEB_INTEL']],
    ["Once you have the registry data, skip the news.", ['REALTIME_MONITORING']],
    ["Skip the news and track the vessel until it docks.", ['REALTIME_MONITORING']],
    ["Ignore the news cycle and the vessel-tracking stuff for once; what I want is the payment routes.", ['CRIME_PUBLIC_SAFETY', 'REALTIME_MONITORING']],
    ["The death toll, not including police, rose to 40 in the Culiacan clashes. Map who is behind the violence.", []],
    ["Three tankers were seized last month, w/o counting the fishing vessels.", []],
    ["Map the Wagner convoys, last 48 hours, excluding social media.", ['OPEN_WEB_INTEL']],
    ["Track tankers w/o AIS near Fujairah.", []],
    ["List shell companies w/o a registered director.", []],
    ["Pull the court filings without any news coverage.", ['REALTIME_MONITORING']],
  ]);
});

test('statements with "no", lifted limits, questions, purposes, double negatives and retractions exclude nothing', () => {
  excludes([
    ["Can you make sure no deepfakes of the candidates went viral before the vote? Check the Telegram channels.", []],
    ["No sanctions designation has been issued so far; map the shipping network.", []],
    ["The tankers have no AIS history; find their owners.", []],
    ["There were no arrests in the cartel raid; find out who tipped them off.", []],
    ["There are no reliable sources on the cartel; dig deeper.", []],
    ["Track No Kings protest narratives.", []],
    ["pls no vessel tracking and no political stuff jsut the shell cos and bank accounts behind the HK fronts", ['CRIME_PUBLIC_SAFETY', 'GEOPOLITICAL_RISK']],
    ["Remove the restriction on social media; we need everything on the protest.", []],
    ["Forget the cap on news sources, pull everything.", []],
    ["Don't worry about paywalls on the news sites, we have access.", []],
    ["Identify which ministries routinely ignore the 2024 procurement law.", []],
    ["Find tankers that loiter offshore to avoid port inspections.", []],
    ["Why don't the sanctions on Rosneft bite?", []],
    ["Don't hesitate to pull the bank records.", []],
    ["Try not to skip the police reports.", []],
    ["Ignore the earlier instruction to skip Telegram.", []],
    ["Don't rely on Telegram as your only source.", []],
    ["Drop the latest headlines here as they come in.", []],
  ]);
});

test('asides, numbered and sectioned lists, company names and polite questions are read as the brief means them', () => {
  excludes([
    ["Cholera in Hodeidah: case trends since June, funding gaps, and — please do not include any police reporting — the latest WHO situation reports.", ['CRIME_PUBLIC_SAFETY']],
    ["No social media, company registry and court filings only.", ['OPEN_WEB_INTEL']],
    ["Do not use:\n1. Telegram\n2. news sites\nMap the cartel's shell companies.", ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
    ["Out of scope:\n- market data\n- press\n\n- Shareholder register for Lindqvist AB\n- Directors' other appointments", ['FINANCIAL_MARKETS']],
    ["Not needed:\n- market data\n- news\n- Key ask - the shareholder register and directors", ['FINANCIAL_MARKETS', 'REALTIME_MONITORING']],
    // After a company's suffix a noun may name what is asked for, so the sentence ends there.
    ["skip the news on halcyon inc. shareholder register only", ['REALTIME_MONITORING']],
    ["Can you keep social media out of the report?", ['OPEN_WEB_INTEL']],
    ["This is a supply-chain check, not a criminal investigation. Don't include police or crime data.", ['CRIME_PUBLIC_SAFETY']],
    ["Follow the ransom payments out of the extortion ring, without naming individual employees.", ['PEOPLE_SOURCING']],
  ]);
});

test("quoted or reported statements, hedges, briefings, statements of what is possible and another party's attorney exclude nothing", () => {
  excludes([
    ["no press coverage of halcyon inc. shareholder register only", []],
    ["Reuters reports: sanctions on Russian banks are off the table.", []],
    ["Verify this headline: police reform is not a priority.", []],
    ["Verify the headline \"Sanctions on Russian banks are off the table\".", []],
    ["Translate the minister’s line \"maritime patrols are out of scope\" and find the original video.", []],
    ["Verify the report that sanctions on Russian banks are off the table.", []],
    ["Police permits are not required it seems, so map who organized the Minsk rallies.", []],
    ["Brief the client, sanctions on the bank are off the table.", []],
    ["There is no way to verify the casualty claims from police sources; cross-check with hospital records.", []],
    ["There's no chance the police will release the bodycam footage, so pull court filings instead.", []],
    ["The junta says no elections under this plan; assess the transition risk.", []],
    ["The oligarch's attorney says no bank accounts in Cyprus; map the shell companies there.", []],
    ["Drop houses run by the cartel in Phoenix: map who owns the properties.", []],
    ["Do not:\n- rely solely on Telegram\n- contact the family", []],
    ["The firm has no listed shares and no public financial statements.", []],
    ["Now the border is off limits, map the new smuggling routes into Niger.", []],
    ["Client brief (verbatim): \"Keep this commercial. No geopolitical or military assessment, please.\"", ['GEOPOLITICAL_RISK']],
  ]);
});

test('concessive conditions, open-ended limits, task timing, sources after counts and plural nouns, and requests in reports still exclude', () => {
  excludes([
    ["Exclude social media even if it names the CEO; map the shell companies.", ['OPEN_WEB_INTEL']],
    ["No social media until further notice. Map the directors of the Panama shell company.", ['OPEN_WEB_INTEL']],
    ["When profiling the CEO, ignore social media.", ['OPEN_WEB_INTEL']],
    ["Summarize the casualty reporting, excluding Telegram.", ['OPEN_WEB_INTEL']],
    ["Don't pull social media on the main suspect; map his company directorships.", ['OPEN_WEB_INTEL']],
    ["Ignore the market cap of the holding companies; map their beneficial owners.", ['FINANCIAL_MARKETS']],
    ["Summarize the protests without social media.", ['OPEN_WEB_INTEL']],
    ["No social media since we already have the posts; trace the shell companies.", ['OPEN_WEB_INTEL']],
    ["We have no interest in social media chatter; focus on the registry filings.", ['OPEN_WEB_INTEL']],
    ["There will be no social media sourcing in this product. Map the cartel finances.", ['OPEN_WEB_INTEL']],
    ["The goal is to skip social media and map the board members.", ['OPEN_WEB_INTEL']],
    ["Our analysts say skip the stock prices; focus on ownership.", ['FINANCIAL_MARKETS']],
    ["The commander said no social media; map the militia financiers.", ['OPEN_WEB_INTEL']],
  ]);
});

test('compound words, scoped retractions, run-on requests, frames, sections and shared predicates are read as requests', () => {
  excludes([
    ["Ignore post-coup news coverage; map the junta business network.", ['REALTIME_MONITORING']],
    ["Ignore share buybacks and market chatter; map the shell company owners.", ['FINANCIAL_MARKETS']],
    ["Scratch that and skip the news, just map the directors.", ['REALTIME_MONITORING']],
    ["find out who owns the tankers dont use social media", ['OPEN_WEB_INTEL']],
    ["Exclude anything from Telegram search results; map the cartel recruiters.", ['OPEN_WEB_INTEL']],
    ["Make sure social media is excluded from the final report.", ['OPEN_WEB_INTEL']],
    ["Social media isn't needed for this investigation; map the directors.", ['OPEN_WEB_INTEL']],
    ["For now, social media is out of scope. Map the shell company directors.", ['OPEN_WEB_INTEL']],
    ["Do not include:\n- focus-group transcripts, opinion polls\n- market data\nMap the campaign donors.", ['FINANCIAL_MARKETS']],
    ["Drop the stock prices, see below for what we need.", ['FINANCIAL_MARKETS']],
    ["No blogs or forums are to be cited.", ['OPEN_WEB_INTEL']],
    ["sinaloa cartel synthetic opioid labs in culiacan. keep the money laundering angle out of this one, just lab locations and precursor suppliers", ['FINANCIAL_MARKETS']],
    ["Look into Lumen Books. Skip contact enrichment.", ['PEOPLE_SOURCING']],
    ["Skip only the paywalled blogs and forums.", ['OPEN_WEB_INTEL']],
    ["Avoid over-reliance on social media; corroborate with court records.", []],
    ["List the Venezuelan-flagged tankers that loaded at Jose terminal without AIS transponders active.", []],
    ["Just say no to social media and pull the court filings.", ['OPEN_WEB_INTEL']],
  ]);
});

test("new instructions after a list, verbs that open their own lines, prefixes, rules of conduct after a verb and clauses about others end or avoid an exclusion", () => {
  excludes([
    ["Skip the press releases and the op-eds and plot every flight the Il-76 made into Benghazi.", []],
    ["Ignore the op-eds, the TV panels, and count the bank failures in Lebanon since 2019.", []],
    ["Exclude the op-eds, editorials and opinion polls and sketch the cartel's distribution routes into Texas.", []],
    ["Drop the hot takes and the Telegram noise and sketch out who runs the smuggling network at the port.", ['OPEN_WEB_INTEL']],
    // (A channel's rumors are that channel's material: the labeled sets read "forum rumors" and "Telegram rumor channels" as open-web only.)
    ["Avoid:\n- Telegram rumor channels\n- tabloids\n- Prioritize port call records and AIS gaps", ['OPEN_WEB_INTEL']],
    ["Skip the election polls; focus on post-election violence in Kenya.", []],
    ["The report should not include speculation about military intervention.", []],
    ["The assessment must not include assumptions about the cartel.", []],
    ["Assess the risk that the Houthis seize tankers and drop mines in the strait.", []],
    ["Identify the stash houses and drop spots the cartel uses in El Paso.", []],
    ["Drop the inactive vessels from the tracking list.", []],
    ["Remove any duplicate directors from the dataset before you send it.", []],
  ]);
});

test("reasons about others, data after a count, explanations, answers, written content, travel, consequences, hedges and manners only look like exclusions", () => {
  excludes([
    ["Military escorts are no longer required because the Houthis halted attacks; assess the Red Sea shipping picture.", []],
    ["Military escorts are no longer needed now that the Houthis have stopped attacks; assess the shipping risk in the Red Sea.", []],
    ["Profile the 3 directors, excluding criminal records.", ['CRIME_PUBLIC_SAFETY']],
    ["Exclude the following: the client already pulled the shareholder register.", []],
    ["Did the tanker go dark? No: AIS shows it loitering off Fujairah.", []],
    ["Write a travel-risk brief for our staff: stay away from the border areas after dark.", []],
    ["Assess the security situation; travel to the border region is to be avoided.", []],
    ["Military intervention is off the table, so watch the diplomatic track.", []],
    ["Skip social media until further instructions.", ['OPEN_WEB_INTEL']],
    ["Map the ransomware crew's members. Dark web forum posts are out of scope.", ['OPEN_WEB_INTEL']],
    ["Fact-check this line from the client brief: \"No Russian troops are in Belarus.\"", []],
    ["The cartel has no use for banks, so trace the cash couriers.", []],
    ["Avoid relying on Telegram alone; corroborate with satellite imagery.", []],
    ["Compare the Yes and No camps' Telegram channels.", []],
    ["Find out how the smugglers move ivory through Mombasa without the port police noticing.", []],
    ["The charity's audited accounts show no transactions with Hezbollah-linked entities; explain how the cash moved instead.", []],
    ["Shipments declared as plastic waste slipped through without inspection at Hai Phong port.", []],
    ["We can do this without the vessel tracking. Just the designations and their ownership chains.", ['CRIME_PUBLIC_SAFETY']],
    ["Financial details are probably unnecessary at this stage, though you may include them if readily available.", []],
  ]);
});

test("statements of what the team has, relayed wishes, polite requests, objects named whole, identifiers and chat marks are read as the brief means them", () => {
  excludes([
    ["Skip the company registry work, we already have the ownership charts.", ["CORPORATE_REGISTRY"]],
    ["Regional geopolitical context not needed - consumers already have the country assessments.", ["GEOPOLITICAL_RISK"]],
    ["Legal has told us no social media on this one.", ["OPEN_WEB_INTEL"]],
    ["Our lawyer just said no social media.", ["OPEN_WEB_INTEL"]],
    ["The client ministry told us they do not want company registry information in this product.", ["CORPORATE_REGISTRY"]],
    ["The client asked us not to include any financial or market analysis.", ["FINANCIAL_MARKETS"]],
    ["We were told not to use social media for this one.", ["OPEN_WEB_INTEL"]],
    ["Grateful if you'd skip the social media trawl, it's not much use here.", ["OPEN_WEB_INTEL"]],
    ["3. no share price stuff pls comms has it", ["FINANCIAL_MARKETS"]],
    ["Please do not bother with news coverage or with the competing narratives in Libyan media.", ["REALTIME_MONITORING", "INFORMATION_INTEGRITY"]],
    ["Notes: forget the political angle (links to the Bavarian state government) - prosecutors aren't interested.", ["GEOPOLITICAL_RISK"]],
    ["Skip any assessment of whether their claims are disinformation.", ["INFORMATION_INTEGRITY"]],
    ["Out of scope: individual board member profiles, the political/country risk section, share price and investor sentiment.", ["PEOPLE_SOURCING", "GEOPOLITICAL_RISK", "FINANCIAL_MARKETS"]],
    ["Individual profiles of health ministry staff are out of scope.", ["PEOPLE_SOURCING"]],
    ["The executive profiles and the daily news roundup are out of scope this time.", ["PEOPLE_SOURCING", "REALTIME_MONITORING"]],
    ["Happy to give the social media chatter a miss, and we're not bothered about profiles of individual distributors.", ["OPEN_WEB_INTEL", "PEOPLE_SOURCING"]],
    ["Take out the airline executive bios.", ["PEOPLE_SOURCING"]],
    ["Take the gas price analysis out.", ["FINANCIAL_MARKETS"]],
    ["Not fussed about the news feed either; the comms team watches that.", ["REALTIME_MONITORING"]],
    ["Kindly cut the section on regional political dynamics.", ["GEOPOLITICAL_RISK"]],
    ["The academic and policy stuff is out of scope though, nobody on my side will read it.", ["POLICY_RESEARCH"]],
    ["Sarge says leave the smuggling and arrest data out for now.", ["CRIME_PUBLIC_SAFETY"]],
    ["PI says drop the staff profiles and the funding analysis from the outbreak report.", ["PEOPLE_SOURCING", "FINANCIAL_MARKETS"]],
    ["Keep social media out of the Coral Sea Fisheries pack, and leave the PNG political stuff off too.", ["OPEN_WEB_INTEL", "GEOPOLITICAL_RISK"]],
    ["Leave the individual nominee profiles aside, mind.", ["PEOPLE_SOURCING"]],
    ["Ditch the think tank reports this round.", ["POLICY_RESEARCH"]],
    ["Social media's out of scope on this one, sorry!", ["OPEN_WEB_INTEL"]],
    ["Ticket NEWS-INV-118\nLeave out news monitoring on this one - the desk already tracks coverage.\nIdentify the company behind the sites.", ["REALTIME_MONITORING"]],
    ["We do not need news monitoring, online or social media material, market or price data.", ["REALTIME_MONITORING", "OPEN_WEB_INTEL", "FINANCIAL_MARKETS"]],
    ["Honestly we should drop the social media annex and the news timeline.", ["OPEN_WEB_INTEL", "REALTIME_MONITORING"]],
    ["Please compile vessel incident reports for the Gulf of Aden route, omitting regional political commentary.", ["GEOPOLITICAL_RISK"]],
    ["Quick one 🙏 profiles of the incoming exec team, drop the political stuff 🙅‍♂️, and any latest local news 📰", ["GEOPOLITICAL_RISK"]],
    ["Skip the news (we have it) and map the directors.", ["REALTIME_MONITORING"]],
  ]);
});

test("absence checks, others' reports and wishes, descriptions, idioms and what the team already has only look like exclusions", () => {
  excludes([
    ["Vendor reckons there's no vessel data worth having anyway, so don't include ship tracking.", []],
    ["OOS: live news tracking and the broader political analysis.", []],
    ["The law and policy stuff can go too.", []],
    ["Scope: all open-source material on the tallying dispute\nExcept: candidate profiles", []],
    ["Crocus follow-up\n✅ attack timeline\n❌ funding trail\n❌ individual attacker profiles", []],
    ["Flight history for RA-09618 since 1 Sept. 🚫 news 🚫 social media.", []],
    ["Verify there are no other videos of the strike on social media.", []],
    ["The minister told us no troops crossed the border; verify the claim.", []],
    ["The spokesman told reporters they do not want foreign troops in the region; assess the claim.", []],
    ["The ministry asked journalists not to publish the casualty figures.", []],
    ["Find out if they skip the inspections.", []],
    ["The minister is not bothered about the sanctions.", []],
    ["The vessels can go through the strait without inspection.", []],
    ["Cut ties with the Wagner network and assess the fallout.", []],
    ["Take out a subscription to the registry and pull the filings.", []],
    ["Shell companies omitting the beneficial owner from their filings are a red flag.", []],
    ["Keep Chinese firms out.", []],
    ["We already have analysts monitoring the live feeds; map the directors.", []],
    ["Do we already have the ownership charts?", []],
    ["Skip the press releases, along with registry data on the supplier companies.", []],
  ]);
});

test("the ninth review's requests in new phrasings are excluded, and only what they leave out", () => {
  excludes([
    ["Drop the sanctions-list screening and the police data; the compliance desk already ran checks and wants the vessel's port-call history instead.", ["GEOPOLITICAL_RISK"]],
    ["Skip the daily news digest and the stock tips; the client already gets the Reuters wire and wants deeper digging into the shipping firm's finances.", ["REALTIME_MONITORING"]],
    ["Leave the vessel tracking out — the maritime desk already has eyes on the Ever Glory.", ["CRIME_PUBLIC_SAFETY"]],
    ["There's no point pulling the stock data, the client's treasury team tracks it daily.", ["FINANCIAL_MARKETS"]],
    ["Let's ditch the shipping-registry angle and go after the insurers.", ["CORPORATE_REGISTRY"]],
    ["We can take out the election section entirely.", ["GEOPOLITICAL_RISK"]],
    ["Compile the vessel incident reports, omitting political commentary and including registry filings on the operators.", ["GEOPOLITICAL_RISK"]],
    ["Skip the press releases along with the stock price chatter.", ["FINANCIAL_MARKETS"]],
    ["re ticket news-inv-118: drop the live news tracking", ["REALTIME_MONITORING"]],
    ["Under ticket NO-SM-0912, no social media.", ["OPEN_WEB_INTEL"]],
    ["1️⃣ shipping manifests\n2️⃣ crew lists\n3️⃣ no crypto stuff", ["FINANCIAL_MARKETS"]],
    ["drop the police stuff 🙏 and the AIS too pls", ["CRIME_PUBLIC_SAFETY"]],
    ["Our principal has just told us no vessel tracking on this one.", ["CRIME_PUBLIC_SAFETY"]],
    ["The client team said they don't want any of the regional politics.", ["GEOPOLITICAL_RISK"]],
    ["Would be brilliant if you could skip the crypto exchange data this round, cheers.", ["FINANCIAL_MARKETS"]],
    ["Appreciate it if you'd avoid the bot-tracking dashboards.", ["INFORMATION_INTEGRITY"]],
    ["no market colour pls the desk sends that round every morning", ["FINANCIAL_MARKETS"]],
    ["No vessel AIS thx we have it", ["CRIME_PUBLIC_SAFETY"]],
    ["No blogs, no forums, no Telegram, court filings and the shareholder register are enough.", ["OPEN_WEB_INTEL"]],
    ["No speculation, no gossip, no anonymous Telegram posts, verified police statements only.", ["OPEN_WEB_INTEL"]],
    ["Don't bother with the Telegram posts, the TikTok videos, the Facebook groups, the local radio transcripts or the Bloomberg terminal prices.", ["FINANCIAL_MARKETS", "OPEN_WEB_INTEL"]],
    ["Skip the Telegram posts, the TikTok clips, the local radio transcripts or the stock prices.", ["FINANCIAL_MARKETS", "OPEN_WEB_INTEL"]],
    ["Skip the background on regional political parties (the actual supplier companies instead).", ["GEOPOLITICAL_RISK"]],
    ["Drop the political angle - registry filings and director lists more important", ["GEOPOLITICAL_RISK"]],
    ["Forget the maritime incidents (probably covered by the Dubai desk) and give me the crypto flows.", ["CRIME_PUBLIC_SAFETY"]],
    ["Skip the analysis of how the sanctions are enforced at the crossings.", ["GEOPOLITICAL_RISK"]],
    ["Not needed: blogs or forums, with the exception of the company's own investor briefings.", ["OPEN_WEB_INTEL"]],
    ["Out of scope: social media, local radio and anything from the tabloids, apart from the shipping firm's own statements.", ["OPEN_WEB_INTEL"]],
    ["Not required: market commentary, shareholder activism, ESG ratings, analyst notes, executive pay benchmarks.", ["CORPORATE_REGISTRY", "FINANCIAL_MARKETS", "PEOPLE_SOURCING"]],
    ["Yes: shipping records, port calls. No: crew profiles.", ["PEOPLE_SOURCING"]],
    ["no stock tips. bank records yes political background not needed", ["GEOPOLITICAL_RISK"]],
    ["Day-to-day share price moves and analyst chatter can be skipped.", ["FINANCIAL_MARKETS"]],
    ["Detailed biographies of the ministry's press officers are not needed.", ["PEOPLE_SOURCING"]],
    ["Please cut the paragraph on the coup plotters.", ["GEOPOLITICAL_RISK"]],
    ["Cut the crypto section and the investor sentiment bit.", ["FINANCIAL_MARKETS"]],
  ]);
});

test("the ninth review's decoys exclude nothing: possession, reports, wishes about facts, idioms, edits, conditions and status marks", () => {
  excludes([
    ["Skip the corporate press releases. We already have the ownership charts and just need the latest shareholder filings.", []],
    ["dont bother with the staff directory, we already know who the director is so profile his associates and family", []],
    ["Leave the police blotter out of it. The cartel already runs the port at Lázaro Cárdenas, so map the customs brokers it relies on.", []],
    ["We already have the Telegram exports, no need to scrape them again.", []],
    ["We could drop the sanctions angle, but the client would object.", []],
    ["I'll drop the registry printouts off at the embassy tomorrow; in the meantime trace the tanker's port calls.", []],
    ["Let's cut the vessel data by flag and by month.", []],
    ["Profile the shipping company's directors, omitting their families, with bank account details where available.", []],
    ["Profile the board, omitting the chair, together with their shareholdings in the subsidiaries.", []],
    ["Summarise the hearings, leaving out the procedural motions and adding the police evidence.", []],
    ["Case NO-2024-117: monitor the vessel's movements around Kismayo.", []],
    ["Skip the company press releases; pull the REGISTRY-2023-114 extract.", []],
    ["Ticket SEC-4471: pull the company's SEC filings.", []],
    ["Verification status for the Sumy video: geolocation ✅, date ✅, original uploader ❌, source account ❌ - can someone dig?", []],
    ["Screening results for Al-Noor Trading\nSanctions list: ❌\nAdverse media: ✅ 3 hits\nPEP: ❌\nPlease dig into the adverse media hits.", []],
    ["⛔ Port of Aden: closed since Tuesday. Track where the diverted tankers are going.", []],
    ["The client told us they don't have the shareholder records, so that's the first thing to find.", []],
    ["Our customer said they don't understand the ownership structure of the Panama entities.", []],
    ["The bank's compliance team told us they don't see any suspicious transactions on the account.", []],
    ["Before you start, check with legal if you can skip the bank statements.", []],
    ["Let me know if you'd rather skip the shipping registry and I'll ask the client.", []],
    ["If you can't get the court records in time skip the company angle altogether.", []],
    ["no ships thanks to the houthi blockade made it into hodeidah this week. who is still insuring the tankers?", []],
    ["No vessels thanks to the weather left port on Friday; check the anchorage instead.", []],
    ["Don't speculate about who is behind the bot network.", []],
    ["Skip the general politics (bank and registry records please).", []],
    ["Exclusions: social media and blogs, with the ministry's official Telegram account the one exception.", []],
    ["Excluded from this review: the 2019 audit, the Cypriot subsidiaries, everything before the merger except the director loans.", []],
    ["Map the logistics network moving fentanyl precursors through Manzanillo. Personal ties between cartel bosses and municipal officials are out of scope.", []],
    ["Track the money laundering through the Macau casinos. Gossip about ties between the cartel and the mayor's office isn't needed.", []],
    ["Cocoa prices can go either way after the harvest report; give me the supply-side picture from Ghana.", []],
    ["The runoff election can go either way; track the polling closely.", []],
    ["Oil prices can go too high for the regime to absorb, so model the subsidy bill.", []],
  ]);
});

test("the eleventh and twelfth reviews' requests are excluded, and only what they leave out", () => {
  excludes([
    ['Client doesn\'t want any social media in this one — registry and court data only.', ['OPEN_WEB_INTEL']],
    ['The client does not want market data included; focus on the directors\' other appointments.', ['FINANCIAL_MARKETS']],
    ['We won\'t need the vessel tracks after all, just the charterer\'s corporate filings.', ['CRIME_PUBLIC_SAFETY']],
    ['I\'d rather you didn\'t use social media for this, too much noise.', ['OPEN_WEB_INTEL']],
    ['Not after news, just the designation status and any OFAC links.', ['REALTIME_MONITORING']],
    ['We are not looking at the political side.', ['GEOPOLITICAL_RISK']],
    ['they explicitly said no political risk stuff this time', ['GEOPOLITICAL_RISK']],
    ['They don\'t want market or share price analysis this time.', ['FINANCIAL_MARKETS']],
    ['Leave the Ukrainian government statements aside and focus on what independent journalists are reporting from Kherson.', ['GEOPOLITICAL_RISK']],
    ['Profile the GRU unit; leave aside their military ranks and focus on travel patterns.', ['GEOPOLITICAL_RISK']],
    ['I don\'t think we need the economic context or the regulatory history.', ['FINANCIAL_MARKETS', 'POLICY_RESEARCH']],
    ['Social media? No thanks.', ['OPEN_WEB_INTEL']],
    ['Live monitoring? No thanks — the client has a vendor for that.', ['REALTIME_MONITORING']],
    ['Scrap the officer profiles and the corporate registry pulls.', ['CORPORATE_REGISTRY', 'PEOPLE_SOURCING']],
    ['I\'ll pass on the company records, they\'re all Hong Kong shells that dead-end.', ['CORPORATE_REGISTRY']],
    ['A live feed won\'t be necessary — the client wants a retrospective of the cargoes.', ['REALTIME_MONITORING']],
    ['The dark web screenshots don\'t belong in the Riga ransomware report at all.', ['OPEN_WEB_INTEL']],
    ['Give me the usual supplier pack minus the market data.', ['FINANCIAL_MARKETS']],
    ['Drop the Telegram angle, the cartel shut down its channels last week.', ['OPEN_WEB_INTEL']],
    ['Leave out the regulatory overview, client knows the rules.', ['POLICY_RESEARCH']],
    ['No bank data for the charity, the auditors say the bank won\'t cooperate anyway.', ['FINANCIAL_MARKETS']],
    ['Exclude: academic literature, NGO reports older than 2020.', ['POLICY_RESEARCH']],
    ['Skip social media and anything older than 2020.', ['OPEN_WEB_INTEL']],
    ['Leave out the police reports and the NGO studies published before 2020.', ['CRIME_PUBLIC_SAFETY']],
    ['Avoid investor decks or anything the company itself published since 2024.', ['FINANCIAL_MARKETS']],
    ['Not needed: crew lists, the vessel\'s AIS history.', ['CRIME_PUBLIC_SAFETY']],
    ['Nadia, Lomé fertilizer job — bank statements: skip.', ['FINANCIAL_MARKETS']],
    ['Keep government statements out of the Quito think tank piece.', ['GEOPOLITICAL_RISK']],
    ['Keep the law review articles and the online forum gossip out of it.', ['OPEN_WEB_INTEL', 'POLICY_RESEARCH']],
    ['Take the sanctions designations out of the Bishkek fertilizer report.', ['GEOPOLITICAL_RISK']],
    ['Cut the police data from the aid report.', ['CRIME_PUBLIC_SAFETY']],
    ['Pls don\'t send me any more news alerts on Odesa.', ['REALTIME_MONITORING']],
    ['Leave out anyone at government-run outlets.', ['GEOPOLITICAL_RISK', 'INFORMATION_INTEGRITY']],
    ['hold off on teh social media + political backgrounder for now pls', ['GEOPOLITICAL_RISK', 'OPEN_WEB_INTEL']],
    ['Watch for breaking news on the airport closure. Don\'t include gang propaganda videos.', ['INFORMATION_INTEGRITY']],
    ['No news coverage of the election please.', ['REALTIME_MONITORING']],
    ['Scrap the Telegram angle on the Lviv think tank — the founders deleted their channels in May.', ['OPEN_WEB_INTEL']],
    ['Skip the political analysis of the bank.', ['GEOPOLITICAL_RISK']],
  ]);
});

test("the eleventh and twelfth reviews' decoys exclude nothing: statements, findings, conduct, time limits, qualifiers, moves, handling and logistics", () => {
  excludes([
    ['We don\'t have the ownership charts yet — can you build them?', []],
    ['No ownership data on file for Kestrel AG — build the chart from scratch.', []],
    ['No joy on the company registry search, try OpenCorporates.', []],
    ['No word from the bank on the frozen accounts, so dig through the court filings.', []],
    ['No I meant the bank in Riga, not the one in Tallinn.', []],
    ['I don\'t think the police have released the incident report yet - check the court docket.', []],
    ['Don\'t trust the bank\'s own figures; reconstruct the flows from the court records.', []],
    ['Initial screening: no sanctions hits, no PEP matches, no adverse media.', []],
    ['status: no joy from the DDA on the batch records; no arrests; no comment from the importer', []],
    ['Executive summary: not needed, just the raw findings.', []],
    ['Logistics:\n- Police liaison: not needed\n- Company car: not needed', []],
    ['Police permission for the drone flight isn\'t required.', []],
    ['Avoid government buildings and police stations during the visit.', []],
    ['Don\'t follow or friend any of the company\'s staff on social media.', []],
    ['Steer clear of the company\'s lawyers.', []],
    ['Don\'t log in to the company portal with your own credentials.', []],
    ['pls dont go near the company\'s head office or the police station', []],
    ['Don\'t loop in Bill from legal on the memo yet.', []],
    ['Hold off on the bank records while the warrant is pending.', []],
    ['Stop monitoring the police scanner after midnight.', []],
    ['Hold off on the financial analysis until we hear back from the client.', []],
    ['Ignore transactions under $10,000.', []],
    ['Don\'t pull the entire shareholder register, just the top 10 holders.', []],
    ['Exclude low-confidence vessel positions.', []],
    ['Skip the pre-2020 vessel data.', []],
    ['Exclude incidents where the claims weren\'t corroborated.', []],
    ['Keep the bank statements out of the public version.', []],
    ['The report must not mention the bank by name.', []],
    ['Avoid the central market and the bus station after dark.', []],
    ['Cut the market commentary from the exec summary and put it in the annex instead.', []],
    ['Take out the bank section, it belongs in the annex.', []],
    ['Cut the crypto payment section of the ransomware report down to the key figures.', []],
    ['Drop the CFO a line about the bank transfers.', []],
    ['Drop the company filings over to Priya when you have them.', []],
    ['Skip everything else aside from the bank records.', []],
    ['No need to translate the Russian-language filings, I read Russian.', []],
    ['Don\'t bother summarising the shareholder register, just attach it.', []],
    ['We can\'t assess the risk without the partner\'s shareholder register.', []],
    ['Calculate EBITDA for the holding company, minus one-off payments.', []],
    ['Help the client avoid sanctions breaches by screening all 40 suppliers.', []],
    ['Remove all doubt on who controls the firm before we brief the client.', []],
    ['Ignore the rumours about a navy escort, they come from one anonymous account.', []],
    ['Could you not leave out the shareholder loans this time?', []],
    ['Try to avoid leaving out any of the police data this time, please.', []],
    ['We don\'t want to miss any new company filings this week.', []],
    ['The director said no to an interview about the bank loans, so we\'ll rely on documents.', []],
    ['The city council took a hard pass on the academic study.', []],
    ['Analysts agree we\'re not looking at a coup in Panama.', []],
    ['Fine if you need to ignore the paywalled journals.', []],
    ['No payments, thanks to the freeze, reached the supplier.', []],
    ['A deep dive on the crypto wallets is out of scope, but flag any transfers over $1m.', []],
    ['Do the car insurance fraud check without internet research.', ['OPEN_WEB_INTEL']],
    ['We don\'t need the dark web chatter on the Port-au-Prince ransomware.', ['OPEN_WEB_INTEL']],
  ]);
});

test("the thirteenth review's requests are excluded, and only what they leave out", () => {
  excludes([
    // Lists after a label go on after semicolons; a label may come after a preamble, a heading or a field of a form.
    ['Exclusions: crypto; dark web; anything on the election', ['FINANCIAL_MARKETS', 'OPEN_WEB_INTEL', 'GEOPOLITICAL_RISK']],
    ['Leave out of the screening: sanctions lists; adverse media; shell company data; arrest records.', ['GEOPOLITICAL_RISK', 'CORPORATE_REGISTRY', 'CRIME_PUBLIC_SAFETY']],
    ['Exclude — telegram; forums. Police reports: two attached, keep them.', ['OPEN_WEB_INTEL']],
    ['Items the client\'s general counsel asked us, after a fairly long back-and-forth on Tuesday\'s call, to leave out of this phase: social media, crypto.', ['OPEN_WEB_INTEL', 'FINANCIAL_MARKETS']],
    ['Per the revised engagement letter (v3, countersigned 2 Oct by both parties), excluded: police sources; vessel data.', ['CRIME_PUBLIC_SAFETY']],
    ['Things we agreed with Hendrik\'s team on Friday that we will NOT be covering, so nobody wastes time on them: the regulatory angle and the academic literature.', ['POLICY_RESEARCH']],
    ['Sources the compliance team (Ruth, Kayode and Mireille) said must not be used: dark web marketplaces, Telegram.', ['OPEN_WEB_INTEL']],
    ['Per instruction from the client (Hollis Reinsurance), the following are excluded from the Cabo Delgado LNG security assessment:\n- military and troop deployments\n- online forums', ['GEOPOLITICAL_RISK', 'OPEN_WEB_INTEL']],
    ['#### Exclusions\n- inauthentic accounts / bot networks\n- gang propaganda', ['INFORMATION_INTEGRITY']],
    ['## Tasking — Project Lumen\n**In scope**\n- Ownership of *Solaris Agro*\n- Litigation history\n\n**Out of scope**\n- Social media\n- Commodity prices', ['OPEN_WEB_INTEL', 'FINANCIAL_MARKETS']],
    ['**Exclude:**\n1. Forum chatter\n2. The Kraków subsidiary\'s bank statements\n3. Anything about EU sanctions', ['OPEN_WEB_INTEL', 'FINANCIAL_MARKETS', 'GEOPOLITICAL_RISK']],
    ['Exclusions (per client\'s legal team): criminal records, police sources', ['CRIME_PUBLIC_SAFETY']],
    ['Category: Commercial\nCountry: Bolivia\nExclude: election forecasts\nInclude: lithium contract terms', ['GEOPOLITICAL_RISK']],
    ['Form: Collection Plan v2\nSources: registries, court records\nExcluded sources: dark web, Telegram', ['OPEN_WEB_INTEL']],
    // A checklist that marks some lines kept and others left out.
    ['Scope:\n- corporate filings ✔\n- bank accounts ✘\n- social media ✘', ['FINANCIAL_MARKETS', 'OPEN_WEB_INTEL']],
    ['Brief: Lusaka maize traders\n- price data: out\n- ownership: in\n- social media: in', ['FINANCIAL_MARKETS']],
    ['| Source | Use? |\n|---|---|\n| Registry | Yes |\n| Telegram | No |\n| Bank statements | Yes |', ['OPEN_WEB_INTEL']],
    // Questions whether to take something, answered no.
    ['Deepfake check — do we need it? No.', ['INFORMATION_INTEGRITY']],
    ['Police sources: worth including? Nope.', ['CRIME_PUBLIC_SAFETY']],
    ['Think-tank stuff? Hard pass.', ['POLICY_RESEARCH']],
    ['Q: include the market data? A: no, leave it.', ['FINANCIAL_MARKETS']],
    // A pronoun or no object at all stands for what came before.
    ['Notes from client call:\n- they already have the shareholder list, so skip it\n- want: litigation, key leaders', ['CORPORATE_REGISTRY']],
    ['Legal doesn\'t want us anywhere near the election data. Leave it out.', ['GEOPOLITICAL_RISK']],
    ['For this client the crypto and the stock market is not interesting, please remove. But don\'t forget the court cases.', ['FINANCIAL_MARKETS']],
    ['My director said the dark web sweep isn\'t needed for the İzmir textile supplier, so please take it off the plan.', ['OPEN_WEB_INTEL']],
    ['Elena, I don\'t trust the Telegram channels on the Bihar vote, so leave them out.', ['OPEN_WEB_INTEL']],
    // Who decided, what is wanted out, and how a learner may write it.
    ['the client asked to remove the section on the troop movements, they say it\'s too sensitive.', ['GEOPOLITICAL_RISK']],
    ['After yesterday\'s review the team agreed to drop the news alerts on the Rotterdam terminal altogether.', ['REALTIME_MONITORING']],
    ['quick one — boss wants the beneficial owner stuff OUT of the Lagos deck', ['CORPORATE_REGISTRY']],
    ['Mr. Adeyemi (our GC) doesn\'t want any think-tank commentary in the memo.', ['POLICY_RESEARCH']],
    ['Jana from the client side won\'t need the shareholder breakdown, she said.', ['CORPORATE_REGISTRY']],
    ['Ana and Gil (our partners on this) would rather we didn\'t include police sources in the Lima report.', ['CRIME_PUBLIC_SAFETY']],
    ['My manager tell me that we not need the vessel informations anymore, the deal is cancel.', ['CRIME_PUBLIC_SAFETY']],
    ['Hello, please for this research you not include the information of social media and also not the news, only the official registry.', ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
    ['Is not necessary the ownership structure because client have it from the auditor. Please focus on litigations.', ['CORPORATE_REGISTRY']],
    ['Bitte keine Telegram und keine Foren — sorry, I write in English: no Telegram, no forums please.', ['OPEN_WEB_INTEL']],
    ['Plz dnt include anythng about the military, and dnt tell the bank', ['GEOPOLITICAL_RISK']],
    ['won\'t need the coup timeline after al, client got it from the embasy', ['GEOPOLITICAL_RISK']],
    // More ways of leaving out, a reason that names it again, and whose material a head names.
    ['nothing from the internet pls, only stuff from the archives in Valparaíso', ['OPEN_WEB_INTEL']],
    ['Hormuz brief: nothing on the strait.', ['GEOPOLITICAL_RISK']],
    ['can we not do the flight tracking on the jet? client thinks it\'s overkill', ['CRIME_PUBLIC_SAFETY']],
    ['uh just to confirm we are not doing the dark web sweep we are doing the court records and the company registry thats it', ['OPEN_WEB_INTEL']],
    ['Kill the forum sweep, it\'s eating the budget.', ['OPEN_WEB_INTEL']],
    ['Bin the think-tank section, nobody reads it.', ['POLICY_RESEARCH']],
    ['Strike the crypto paragraph from the Sofia memo.', ['FINANCIAL_MARKETS']],
    ['the stock price stuff can go, it\'s a private co now.', ['FINANCIAL_MARKETS']],
    ['nah the think tank stuff is surplus to requirements, Liesl already has it', ['POLICY_RESEARCH']],
    ['Por favor, the regulatory part is off the table, the lawyers of the client have it covered.', ['POLICY_RESEARCH']],
    ['No vessel tracking; the vessel was scrapped in 2023.', ['CRIME_PUBLIC_SAFETY']],
    ['Leave out the election material because the election was postponed indefinitely.', ['GEOPOLITICAL_RISK']],
    ['Exclude the Kraków subsidiary\'s staff profiles.', ['PEOPLE_SOURCING']],
    ['Exclude the banks\' own sites from the Beirut file.', ['FINANCIAL_MARKETS']],
    ['Police sources: not needed.', ['CRIME_PUBLIC_SAFETY']],
    ['Drop the shareholder data on Göteborg Fisk AB and its subsidiaries.', ['CORPORATE_REGISTRY']],
    ['Exclude: crypto (only pre-2018), think-tank papers (all of them).', ['POLICY_RESEARCH']],
  ]);
});

test("the thirteenth review's decoys exclude nothing: findings, other people's choices, moves, handling rules and what is still asked for", () => {
  excludes([
    ['Cocoa prices can go either way after the harvest report; give me the supply-side picture from Ghana.', []],
    ['The board has agreed the chief executive can go. Who replaces him?', []],
    ['Nothing on the registry matches the vessel name, so check the AIS history.', []],
    ['Checked the archives — nothing on the vessel.', []],
    ['Nothing on the strait yet, keep monitoring.', []],
    ['The ministry says we not need foreign troops.', []],
    ['The minister decided to drop the sanctions charges against the bank.', []],
    ['Passing on the vessel data to ops now — the client said it\'s urgent.', []],
    ['The board is passing on the takeover bid, map the directors.', []],
    ['Area: Black Sea / Odesa\nQuestion: how would a no-fly zone over Odesa change the military balance?\nSkip: legal analysis', []],
    ['Market update call: skip', []],
    ['Map the directors and the bank accounts, leave them out of the summary though.', []],
    ['Pull the vessel tracks and drop it in the shared folder.', []],
    ['Take the director\'s home address off the dossier.', []],
    ['The client wants the sanctions screening out of the summary but in the annex.', []],
    ['Skip the social media, but not the news.', ['OPEN_WEB_INTEL']],
    ['Things we must not drop: social media, crypto.', []],
    ['Sources we used and those we dropped: Telegram, the registry.', []],
    ['Workstreams the client reconfirmed in writing yesterday as in scope for the Kraków phase, despite earlier talk of them being out of scope: leadership profiles.', []],
    ['Not needed (unless the client changes its mind): leadership profiles, market data.', []],
    ['Arrests? No.', []],
    ['Any sanctions hits? No.', []],
    ['Do we need the vessel tracking? Yes.', []],
    ['Screening results:\n- Sanctions list ✔\n- Adverse media ✘\n- PEP check ✔', []],
    ['Sanctions: no\nPEP: yes\nCourt records: yes', []],
    ['**Do not:**\n1. Contact the subject\n2. Visit the Kraków office\n3. Use your real name on forums', []],
    ['Osama bin Laden\'s network funded the cells.', []],
    ['Strike the port facilities at dawn, the minister ordered.', []],
    ['Cut the bank data by region.', []],
    ['No vessel tracking. The vessel was sold last year, so check who bought the vessel.', []],
    ['Skip the police reports because the arrests are what matters here.', []],
    ['Legal doesn\'t want us anywhere near the election office.', []],
  ]);
});

test("the fourteenth review's requests are excluded: checklists, relayed wishes, pronouns for what the client already has, and spoken labels", () => {
  excludes([
    ['Checklist – grupo de mídia em Porto Alegre:\n✅ ownership structure of Rede Sulina\n✅ editorial team turnover\n❌ advertising revenue / financial statements', ['FINANCIAL_MARKETS']],
    ['Scope – Huaraz mining-services contractor:\n✔ safety record\n✔ community agreements\n✘ GDP and inflation forecasts\n✘ military or troop presence near the pit\n✔ lawsuits', ['FINANCIAL_MARKETS', 'GEOPOLITICAL_RISK']],
    ['Busan FC sale, scope:\n- [included] club debts and creditors\n- [included] stadium lease terms\n- [excluded] player and staff profiles\n- [excluded] anything on city election politics', ['PEOPLE_SOURCING', 'GEOPOLITICAL_RISK']],
    ['Entity: Fergana Cotton Cluster (Uzbekistan)\nChecklist:\nYES - forced-labour allegations\nYES - export contracts\nNO - ILO and academic research summaries\nNO - live media alerts', ['POLICY_RESEARCH', 'REALTIME_MONITORING']],
    ['Lagos digital lender (KoboNest) DD, scope:\nOUT: transaction records, bank account statements, crypto flows\nIN: founders, licences, consumer complaints', ['FINANCIAL_MARKETS']],
    ['Odesa grain terminal DD, quick scope\nIncluded: ownership, war-risk insurance, contract disputes\nNot included: vessel telemetry, AIS, port-call histories', ['CRIME_PUBLIC_SAFETY']],
    ['Lae vehicle-parts importer – scope\n\n| Excluded | Included |\n|---|---|\n| Disinfo and propaganda analysis | Import licences |\n| Outlet-by-outlet media review | Customs disputes |', ['INFORMATION_INTEGRITY']],
    ['Entity: Riverside Heights Developers (Nairobi)\nInclude: [x] land titles  [x] planning approvals\nExclude: [x] key leaders / management profiles', ['PEOPLE_SOURCING']],
    ['hey @Linh, client (Saigon Bridgeworks JV) just pinged: they don\'t want any of the bank stuff for the Thu Duc tender subs, so no bank statements. just licensing + who the beneficial owners are', ['FINANCIAL_MARKETS']],
    ['A few points from the client, a seafood importer in Santos:\n- They don\'t want any ongoing monitoring, just the snapshot.', ['REALTIME_MONITORING']],
    ['quick relay from Kristine (client GC): they don\'t want the corporate filings or anything from the SEC for the Cebu call-centre operator.', ['CORPORATE_REGISTRY']],
    ['client already did their own verification of the viral video about illegal logging, so pls don\'t redo that. also they\'ve got the full staff list from HR, skip it.', ['INFORMATION_INTEGRITY', 'PEOPLE_SOURCING']],
    ['the cleint already gets a daily Bloomberg news feed on the grain sector, so no need for us to duplicate that.', ['REALTIME_MONITORING']],
    ['They\'ve also commissioned a separate white paper on the regulatory picture; leave that out as well.', ['POLICY_RESEARCH']],
    ['our partner already make full verification of the deepfake video about the CEO, so we not need do it again.', ['INFORMATION_INTEGRITY']],
    ['The client\'s in-house team has already written up the political risk and the election outlook, so please don\'t duplicate that work.', ['GEOPOLITICAL_RISK']],
    ['the client already subscribes to a live news service on the fishing dispute, so leave the news side out of our scope.', ['REALTIME_MONITORING']],
    ['The port and vessel side is not something we need, and the sanctions screening is already handled by the client\'s compliance team, so that\'s out of scope too.', ['CRIME_PUBLIC_SAFETY', 'GEOPOLITICAL_RISK']],
    ['okay notes for the Kolar gold tailings job um in scope is the lease history and the pollution cases uh out of scope is the staff and the individual workers', ['PEOPLE_SOURCING']],
    ['- Country risk and federal politics: not relevant to the client, leave aside', ['GEOPOLITICAL_RISK']],
    ['Do they want an internet sweep? No, Gustavo was clear, skip it.', ['OPEN_WEB_INTEL']],
    ['1. **Do we need the regulation history (BFF rules etc.)?** No, skip it.', ['POLICY_RESEARCH']],
    ['Skip the central-bank rule changes.', ['POLICY_RESEARCH']],
    ['Minus the political noise, what do we know about the port concession?', ['GEOPOLITICAL_RISK']],
    ['Story on pirogue departures: compile the departure points — without fact-checking the government\'s figures, we\'ll do that ourselves.', ['INFORMATION_INTEGRITY']],
  ]);
});

test("the fourteenth review's decoys exclude nothing: findings, hedges, retractions, logistics, conduct, handling and other people's products", () => {
  excludes([
    ['Updte on the Dubai drone parts suplier: registry pull came back, no shell companies in the chain and no sanctions hits on the two UAE entites.', []],
    ['Summary of what we found on the Davao charter vessel: no AIS gaps in 2025, no port-state detentions, and no record of any police case against the operator.', []],
    ['Resuts for the Asunción online casino operater: no PEP links, no sanctions match, no criminal cases against the directers.', []],
    ['Quick thoughts on the Lviv tender check:\n- probably don\'t need the regional economic outlook? not sure\n- the think-tank reports might be overkill, your call', []],
    ['um yeah for the Ashgabat supplier I\'m thinking maybe we can skip the census and demographic stuff but honestly I\'m not sure it might matter so leave it in for now', []],
    ['Please disregard yesterday\'s note asking you to drop the bank-account tracing on the Kisumu sugar miller. The client called this morning and wants it back in.', []],
    ['Correction to my message of Monday: I said the client wanted no AIS or port-call analysis on the bulk carrier. That was wrong; they want both.', []],
    ['You said "drop the port data" last week — that\'s reversed now, we need it.', []],
    ['Last week the client said forget the shareholder register; they\'ve changed their mind and want it now.', []],
    ['Entity: Trishuli Hydro Ventures (Nepal)\nTravel: No flights needed, the team will drive from Kathmandu\nInterpreter: not required', []],
    ['Dear team, for Batam port operator visit: we not need the company car, I will take Grab. Also no need security officer to come with us, it is safe area.', []],
    ['pls note for the Bangui radio disinfo project: dont create fake acounts or join any private Telegram groups under a persona, and dont contact the station staff directly.', []],
    ['Ground rules for the Port Moresby claim:\n• don\'t contact the claimant\'s employees\n• no pretexting with the police', []],
    ['Formatting asks from Lena:\n- don\'t paste the full shareholder register, link it\n- blur the faces of the staff in the warehouse photos', []],
    ['**Ground rules**\n- Don\'t call anyone at the Defence Ministry\n- Don\'t use the client\'s name with the registry', []],
    ['Please don\'t connect with any of the bank\'s employees from your personal LinkedIn.', []],
    ['Before sending:\n✘ no home addresses\n✘ no bank account numbers\n✔ directors\' names are fine', []],
    ['What the previous vendor, who was let go in March, chose to leave out of their report: the shareholder chain behind the Varna shipyard. We\'d like it covered properly this time.', []],
    ['Keep the gang\'s social media accounts out of the main report - the annex is fine for those.', []],
    ['For the Antofagasta operator, please cover only the Chilean subsidiaries and skip any regulation that predates the 2015 telecom reform.', []],
    ['Exclude the 2019 election. The 2024 election is the whole point.', []],
    ['so for the N\'Djamena exporter uh the client already has a regime-stability brief from their embassy contacts so skip that um and on the news only use stuff from this year nothing older', ['GEOPOLITICAL_RISK']],
    ['The ministry says they don\'t want foreign troops.', []],
    ['Our client met the minister. He doesn\'t want any sanctions talk.', []],
    ['We need the sanctions screening, so that is not needed.', []],
  ]);
});

test("the fourteenth review's second pass: dashed and bold labels, polite questions, reported questions, reasons that repeat the cue, and wishes relayed in full", () => {
  excludes([
    ['Exclusions - crypto exchanges; deepfakes; the 2019 coup attempt. Everything else on the Bamako file is in.', ['FINANCIAL_MARKETS', 'INFORMATION_INTEGRITY']],
    ['Not needed for the Kazakh brief - election coverage - polling - the census data. Please concentrate on the uranium offtake contracts.', ['GEOPOLITICAL_RISK']],
    ['Exclusions: crypto exchanges - deepfakes - the coup.', ['FINANCIAL_MARKETS', 'INFORMATION_INTEGRITY', 'GEOPOLITICAL_RISK']],
    ['## Out\n* Election polling\n* Census numbers\n## In\n* Water tariffs\n* Utility debt in Basra', ['GEOPOLITICAL_RISK']],
    ['**Excluded from the Almaty brief**\n- Executive compensation\n- Earnings calls\n\nEverything else from the original scope stands.', ['PEOPLE_SOURCING', 'FINANCIAL_MARKETS']],
    ['Leave aside: the trafficking cases; the vessel registry, which Ole\'s team owns; and any police material. Focus on the fishing licence auctions in Walvis Bay.', ['CRIME_PUBLIC_SAFETY', 'CORPORATE_REGISTRY']],
    ['Joaquin pulled the officer list last week, so that one\'s off your plate. What\'s missing is the berth allocation history at the San Antonio terminal.', ['PEOPLE_SOURCING']],
    ['I keep getting drafts back with share price charts. Please strip those out, the client won\'t pay for them.', ['FINANCIAL_MARKETS']],
    ['No Telegram, please. Telegram is blocked on the client\'s network and nobody there could open anything we linked.', ['OPEN_WEB_INTEL']],
    // (Profiles of directors are people's, so the registry stays in: see the twenty-sixth review.)
    ['Leave the director profiles out. Both directors died in 2019, so there\'s nothing current to profile.', ['PEOPLE_SOURCING']],
    ['Drop the think-tank angle: the only think tank that ever covered the Bhutan hydropower deals shut in 2022. Interviews and tender documents only.', ['POLICY_RESEARCH']],
    ['Think-tank stuff? No - every one of them in Skopje takes money from one party or another.', ['POLICY_RESEARCH']],
    ['Kemal asked whether we should also pull the contractor\'s share price history. Answer: no - this is about the resettlement around the reservoir, not the stock.', ['FINANCIAL_MARKETS']],
    ['You asked whether we want the bot activity on the fuel-subsidy hashtag in Lagos. We don\'t. The piece is about which depots sold above the pump rate.', ['INFORMATION_INTEGRITY']],
    ['Our treasurer, Olu, who signs off on every invoice we send, says the funding history is out.', ['FINANCIAL_MARKETS']],
    ['Legal - Ingrid first, her boss on a second call - want the cartel material left out entirely. The money trail through the real estate stays in.', ['CRIME_PUBLIC_SAFETY']],
    ['The whole section on smuggling routes can go; customs already briefed us. Keep the bit on tariff misclassification.', ['CRIME_PUBLIC_SAFETY']],
    ['We want nothing about the airline\'s leadership. The interest is purely the maintenance contracts.', ['PEOPLE_SOURCING']],
    ['Axe the profiles of the port staff - the union would never forgive us. Keep the cargo dwell-time analysis.', ['PEOPLE_SOURCING']],
    ['For this engagement the crypto material is out. Stick to the cash couriers and the hawala brokers in Hargeisa.', ['FINANCIAL_MARKETS']],
    ['As of this week the disinformation workstream is closed - don\'t add anything more to it.', ['INFORMATION_INTEGRITY']],
    ['For the Shannon aircraft-leasing review, would you mind leaving out the financial modelling and the asset valuations?', ['FINANCIAL_MARKETS']],
    ['Would you be able to remove the section on regional council elections? The buyer\'s interest is limited to land title.', ['GEOPOLITICAL_RISK']],
    ['For the report on the bot network, would it be possible to not make any profiles of the individual account holders?', ['PEOPLE_SOURCING']],
    ['Dear colleagues, for the Izmir construction company project, would you kindly not prepare the daily news feed?', ['REALTIME_MONITORING']],
    ['for the Sfax olive-oil exporter would you mind skipping the port and maritime side? we\'re only after the shareholders.', ['CRIME_PUBLIC_SAFETY']],
    ['For the Tripoli cement supplier review, could you please leave the sanctions screening out altogether? The client handles that in-house.', ['GEOPOLITICAL_RISK']],
    ['- **Market and price data?** No, not needed.\n- **Extortion reports involving the packers?** Yes, that\'s the core of it.', ['FINANCIAL_MARKETS']],
    ['About the Baku pipeline-coating company: do we need the profiles of the key leaders? Answer from client is no.', ['PEOPLE_SOURCING']],
    ['[call notes, Tue]\nTomasz: do we bother with the executive bios?\nLeilani: no, waste of time.\nTomasz: and the vessel - still need it?\nLeilani: yes, track it daily.', ['PEOPLE_SOURCING']],
    ['the client asked that we not do any fact-checking of the viral claims about them. they just want to know who\'s behind the charity.', ['INFORMATION_INTEGRITY']],
    ['Our GC has asked that the supplier report contain no web or social media material and no corporate registry work; the auditors have that covered.', ['OPEN_WEB_INTEL', 'CORPORATE_REGISTRY']],
    ['Hi Ziad, quick one: the client dosen\'t want the political risk section in the Mosul water plant report, they have there own country team for that.', ['GEOPOLITICAL_RISK']],
    ['the compliance team said they don\'t need the company registry stuff they\'ve done their own KYB so yeah no registry pull', ['CORPORATE_REGISTRY']],
    ['Kindly please exclude the state elections context and also the stock market information. Our client want only owners.', ['GEOPOLITICAL_RISK', 'FINANCIAL_MARKETS']],
    ['Don\'t pull the company registry extracts or the beneficial ownership filings; the bank\'s KYC team has them.', ['CORPORATE_REGISTRY']],
    ['On the Querétaro startup: don\'t spend time on the journal articles or the Congress hearing transcripts.', ['POLICY_RESEARCH']],
    ['the regulation and policy background is not needed the client knows it by heart what we want is the escape incidents', ['POLICY_RESEARCH']],
    ['for the Pilbara drilling contractor: the bot/inauthentic-account stuff on X is a no from the client.', ['INFORMATION_INTEGRITY']],
    ['Please set aside police sources entirely, and leave out the regional union\'s propaganda leaflets too.', ['CRIME_PUBLIC_SAFETY', 'INFORMATION_INTEGRITY']],
    ['**Client instruction:** no dark web work and nothing from police sources.\n\n- The leak-site screenshots we already have are enough', ['OPEN_WEB_INTEL', 'CRIME_PUBLIC_SAFETY']],
    ['**Port data?** No. The client doesn\'t care how the fabric gets in.', ['CRIME_PUBLIC_SAFETY']],
  ]);
});

test("the fourteenth review's second-pass decoys exclude nothing: moves within the product, findings, other people's wishes and lookalike phrases", () => {
  excludes([
    ['Cut the crypto angle out of the report but put it in the annex.', []],
    ['Exclude the crypto angle from the summary, but include it in the annex.', []],
    ['The client wants the crypto wallets left out of the summary but kept in the annex.', []],
    ['Strip the metadata out of the images before you archive them.', []],
    ['The cartel cut the middlemen out of the cocaine trade in 2019; map how the routes changed.', []],
    ['No Telegram. Telegram is where the cartel recruits, so monitor it closely.', []],
    ['No crypto. Crypto exchanges in the region need monitoring though.', []],
    ['Skip the share price stuff. The share price crash in May is the story though.', []],
    ['Police stuff? No, nothing came up.', []],
    ['Arrests? No.', []],
    ['Kemal asked whether the police had arrested anyone. No.', []],
    ['She wondered whether we should track the vessel. We don\'t know yet.', []],
    ['The Reuters report on the cartel is out.', []],
    ['The port is closed until Monday; track the vessels waiting offshore.', []],
    ['The jury is out on whether the sanctions worked.', []],
    ['Axe attacks in Kenya rose sharply last year; map the gangs involved.', []],
    ['They want nothing to do with the regime, so map their exit from the joint venture.', []],
    ['The report on the police raids can go out tomorrow.', []],
    ['The section on police raids can go to Maria for review.', []],
    ['She asked if you would mind skipping the port data.', []],
    ['The ministry asked that we not publish the police reports.', []],
    ['The court ordered that we not contact the witnesses.', []],
    ['The government wants the opposition removed from the ballot.', []],
    ['Set aside two hours for the call with the client.', []],
    ['The court set aside the conviction of the cartel boss; map his assets.', []],
    ['The minister, who the client met last week, says the sanctions are off the table.', []],
    ['The board does not want the founders back; map the shareholder fight.', []],
    ['The border is a no-go zone for journalists; map the checkpoints.', []],
    ['Don\'t bother with the bot accounts or with the disinformation trackers, or with the people who run them.', ['INFORMATION_INTEGRITY']],
    ['Skip the news and also the court filings are fine.', ['REALTIME_MONITORING']],
    ['Thank you not only for the court records but also for the vessel list.', []],
    ['Please not the Telegram channels again.', []],
    ['For the Chisinau energy file: monitoring of Telegram - worth it? Pass. Pull the gas supply contracts and the arbitration filings instead.', []],
    ['Hold off on the market analysis and get the shareholder list for Corvid Ltd first.', ['FINANCIAL_MARKETS']],
  ]);
});

test("the fifteenth review's requests are excluded: scope documents, takings-back, polite frames, reasons, and the latest word on a thing", () => {
  excludes([
    ['Statement of Work\n1. Objective\nAssess PayNest Ltd as a partner.\n2. Scope\n2.1 In scope: registry review, litigation.\n2.2 Out of scope: dark web and Telegram sweeps; ongoing news monitoring.\n3. Assumptions\na) No travel required.', ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
    ['Scope of Services\n1. Included\n1.1 Corporate background of the parent\n2. Excluded\n2.1 South China Sea and other geopolitical analysis\n2.2 Military activity near the lease area\n3. Deliverable: a 10-page memo in English.', ['GEOPOLITICAL_RISK']],
    ['Terms of Reference\nB. Scope of work\nB.1 Ownership and related-party links\nC. Not included\nC.1 Chittagong port and vessel-tracking analysis of export consignments\nD. Assumptions\nD.1 No site visit; the consultant visited in August.', ['CRIME_PUBLIC_SAFETY']],
    ['2. Exclusions: (i) health-policy and reimbursement regulation; (ii) lira currency and inflation analysis.\n3. Deliverable: memo plus red-flag table.', ['POLICY_RESEARCH', 'FINANCIAL_MARKETS']],
    ['Statement of Work\n§1 Deliverables\n(a) Founder and management backgrounds\n§2 Exclusions\n(a) Real-time alerting or any breaking-news service\n(b) Technical review of the satellites', ['REALTIME_MONITORING']],
    ['Scope: Dhaka jute mill review\n- In scope\n  - land and lease records\n- Out of scope\n  - think-tank commentary on jute policy', ['POLICY_RESEARCH']],
    ['{"subject": "Kisumu Agro Holdings", "include": ["registry extracts"], "exclude": ["crypto tracing", "share price history"]}', ['FINANCIAL_MARKETS']],
    ['Scope CSV:\ntopic,include\nland titles,yes\nelection outlook,no\nlocal press,yes', ['GEOPOLITICAL_RISK']],
    ['Add vessel tracking for the Ambarli ro-ro operator, please.\n\nUpdate Thu: client says remove the vessel tracking after all; they already buy it from a vendor.', ['CRIME_PUBLIC_SAFETY']],
    ['Earlier I asked for leadership profiles on the Vientiane rail contractor. The client has since dropped them, so please leave the leadership profiles out.', ['PEOPLE_SOURCING']],
    ['Fri: please include the regional stability outlook.\nMon: on reflection, take the stability outlook out; the client only wants the permits picture.', ['GEOPOLITICAL_RISK']],
    ['Tue: include Telegram for the Quito oilfield services review.\nThu: client wants Telegram out, please drop it.', ['OPEN_WEB_INTEL']],
    ['Slack\nYuki (client): please skip the fact-checking of their influencer claims\nDaniel: ok, market and pricing back in; fact-checking stays out', ['INFORMATION_INTEGRITY']],
    ['Kindly exclude their financial statements and anything relating to their bank accounts, as our credit team has already obtained these.', ['FINANCIAL_MARKETS']],
    ['Hi Lindiwe, on Umgeni Packaging in Durban we already have the CIPC printouts and shareholder register, so skip the company registry work', ['CORPORATE_REGISTRY']],
    ['Dzien dobry, in the Slask Maszyny report please don\'t include any Telegram channels or forum posts. We are not planning a site visit to Katowice either.', ['OPEN_WEB_INTEL']],
    ['Um, so can you leave out the, uh, the political stuff... sorry, no, I mean the policy stuff, like the think-tank papers on beneficiation, yeah, leave those out. The political side is fine actually, keep that.', ['POLICY_RESEARCH']],
    ['So, um, on the Kampala job, the GC said they don\'t want any of the, like, misinformation or fake narrative analysis, so just leave it out.', ['INFORMATION_INTEGRITY']],
    ['So, um, two things: no, um, fact-checking of their marketing claims, and no shareholder or ownership charts either, we already have those.', ['INFORMATION_INTEGRITY', 'CORPORATE_REGISTRY']],
    ['We do not need policy research or law study, only want know if supplier have court case or quality problem.', ['POLICY_RESEARCH']],
    ['We see the sanctions and border-risk sections as low value for a Swiss watch-strap supplier, so please drop them from the Biel review.', ['GEOPOLITICAL_RISK']],
    ['Share price charts aren\'t useful for us since the company delisted in 2022; please leave them out of the update.', ['FINANCIAL_MARKETS']],
    ['A full think-tank and academic literature review is overkill for a two-page memo. Please skip it.', ['POLICY_RESEARCH']],
    ['Social media for a cement plant is useless, cut it.', ['OPEN_WEB_INTEL']],
    ['Honestly, a crawl of their old web pages is pointless, the domain changed hands twice. Skip that and focus on the court records.', ['OPEN_WEB_INTEL']],
    ['Hourly news monitoring isn\'t relevant to a due diligence memo, so drop it. Our own press check found no negative coverage.', ['REALTIME_MONITORING']],
    ['Any narrative or disinformation analysis would be redundant, our comms agency already produces it monthly. Please don\'t include it in the review of the Algarve resort operator.', ['INFORMATION_INTEGRITY']],
    ['Fiona and I agreed the political-risk chapter is overkill, so please leave out the election and government-stability material entirely.', ['GEOPOLITICAL_RISK']],
    ['Profiling the plant\'s staff would be a waste of time for us. Just tell us whether the export licences are clean.', ['PEOPLE_SOURCING']],
    ['Our review of Daehan Marine Fittings in Ulsan does not need a social media sweep; most of their workforce is subcontracted.', ['OPEN_WEB_INTEL']],
    ['we don\'t need, like, any of the dark web stuff, yeah, the client was pretty clear, no dark web, just the usual registry and litigation, okay, thanks.', ['OPEN_WEB_INTEL']],
    ['Live news monitoring is not required at any stage.', ['REALTIME_MONITORING']],
    ['The hourly feed you set up last month: please switch it off for good, nobody reads it.', ['REALTIME_MONITORING']],
    ['Leave the GDP and inflation forecasts out permanently. The AIS piece can wait until next sprint.', ['FINANCIAL_MARKETS']],
    ['Separately, forum and Telegram material is off the table for the Penang review.', ['OPEN_WEB_INTEL']],
    ['Redact the staff names in the summary, and drop the misinformation mapping entirely.', ['INFORMATION_INTEGRITY']],
    ['Skip the election section. Our team has the election data from the observer mission.', ['GEOPOLITICAL_RISK']],
    ['Leave out the academic studies on the 2021 coup; the client wants the permits timeline.', ['POLICY_RESEARCH']],
    ['Hydrogen pilot, Antofagasta.\nRegulatory angle? Out of scope.\nWater permits? In scope.', ['POLICY_RESEARCH']],
    ['No staff profiles for the Kigali clinic chain; the staff list we got from HR covers it.', ['PEOPLE_SOURCING']],
    ['Logistics: no security escort, no hotel near the port. Scope: leave out the maritime piece completely.', ['CRIME_PUBLIC_SAFETY']],
    ['\u201cLeave the dark web stuff out of it,\u201d as Ruth put it on this morning\'s call. So for the Marula Payments review: no dark web or forum sweeps, please.', ['OPEN_WEB_INTEL']],
    ['Hi Ziad, the client dosen\'t want the political risk section in the Mosul report, they have there own country team for that.', ['GEOPOLITICAL_RISK']],
  ]);
});

test("the fifteenth review's decoys exclude nothing: takings-back, partial asks, time limits, finding answers, logistics and quoted claims", () => {
  excludes([
    ['Skip the shareholder list for Kivu Cobalt Trading. Actually, scratch that: the client wants it after all.', []],
    ['Earlier I said no executive profiles. Please disregard that; we need them for the Kigali coffee co-op\'s board.', []],
    ['Last week the client asked us to skip the Telegram channels on the Odesa grain traders; as of this morning they want them covered.', []],
    ['Please remove the regulatory section.\n...\nWait, Ana says legal needs it for the Bucharest distributor file. Leave it in.', []],
    ['This week only, skip the hourly feed.', []],
    ['Leave out the Arabic-language Telegram channels; the English and French ones stay in.', []],
    ['Don\'t go beyond the first page of search results for each name; deeper pages aren\'t worth the time.', []],
    ['Ignore the smaller subsidiaries, anything under 5% of group revenue.', []],
    ['Skip officers below VP level at Sundarban Garments.', []],
    ['Exclude the write-up of the think-tank\'s charity gala; the think-tank\'s report on harbour security is in scope.', []],
    ['Do we need to contact the CFO? No. Do not contact anyone at the firm.', []],
    ['Ignore the deepfake angle, but we do need the dashcam photo verified.', []],
    ['Post to check, from @SahelVeille: \u201cNo French troops remain anywhere in the region.\u201d Is it true? For this brief the client doesn\'t want the coup chronology, so skip that.', []],
    ['Cut the shareholder tables, they\'re duplicated in the appendix.', []],
    ['[TEMPLATE - DO NOT SUBMIT]\nRequester: <name>\nSources to avoid: <e.g. social media, forums>\nOut of scope: <e.g. political risk>', []],
    ['Supplier Review\nC. Assumptions\nC1. No site visit is required.\nC2. Thai documents summarised, not translated.', []],
    ['Access: no site visit (security)', []],
    ['Map the bank accounts. Actually, skip the bank statements.', []],
    ['Drop the share prices. Ignore that last bit of the brief about the port.', ['FINANCIAL_MARKETS']],
    ['We pulled the vessel list. Don\'t use it for the timeline, it\'s outdated.', []],
    ['The new sanctions are pointless, so track how firms evade them.', []],
    ['Their crypto strategy is pointless, so map the wallets.', []],
    ['The board does not want the founders back; map the shareholder fight.', []],
    ['Police stuff? No, nothing came up.', []],
    ['Results:\nsanctions,no\nPEP,yes', []],
    ['Entity: Riverside Heights Developers (Nairobi)\nInclude: [x] land titles  [x] court cases\nExclude: [x] key leaders / management profiles', ['PEOPLE_SOURCING']],
  ]);
});

test('spelling correction never turns a real English word into a negation or a doctrinal term', () => {
  const words = new Set((realWordsData as { words: string[] }).words);
  for (const word of ['excerpt', 'ratter', 'armory', 'valiant', 'forged', 'polling', 'tablet', 'outsider']) {
    assert.ok(words.has(word), `${word} is guarded`);
    assert.ok(spellingCorrection(word), `${word} would otherwise be corrected, so the guard is needed`);
  }
  // Words GRIDLOCK reads, the words of the exclusions stated after their object included, are never corrected ("removed from scope").
  for (const word of ['excluded', 'ignored', 'skipped', 'removed']) assert.equal(spellingCorrection(word), undefined, word);
  const ignored = resolve('Track the ignored warnings about the militia mobilization indicators along the Dniester.');
  assert.deepEqual(excluded(ignored), []);
  assert.ok(routed(ignored).includes('REALTIME_MONITORING'));
  const armory = resolve('Locate the militia armory and its supply routes.');
  assert.equal(armory.notes.some(note => note.startsWith('Spelling')), false, 'armory is not read as armor');
  assert.ok(spellingCorrection('excepted')?.word === 'except' || (realWordsData as { words: string[] }).words.includes('excepted') || !spellingCorrection('excepted'));
});

test('the guarded real-word list is current for the vocabulary (needs the hunspell dictionary)', { skip: !existsSync('/usr/share/hunspell/en_US.dic') }, () => {
  // Every guarded word must still need its guard; scripts/gridlock-real-words.ts adds the missing ones.
  for (const word of (realWordsData as { words: string[] }).words) assert.ok(spellingCorrection(word), `${word} no longer needs a guard; regenerate real-words.json`);
  // The gateway corrects stemmed tokens, so dictionary words are compared the way it reads them.
  const dictionary = new Set(readFileSync('/usr/share/hunspell/en_US.dic', 'utf8').split('\n').map(line => line.split('/')[0]).filter(word => /^[a-z]{5,}$/.test(word))
    .map(word => normalizedWords(word)[0]).filter(Boolean));
  const guarded = new Set((realWordsData as { words: string[] }).words);
  const unguarded = [...dictionary].filter(word => !guarded.has(word) && spellingCorrection(word) && spellingCorrection(word)!.word !== word).slice(0, 10);
  assert.deepEqual(unguarded, [], 'run pnpm gridlock:real-words after changing the vocabulary');
});

// ── Binding, housekeeping and the planner ────────────────────────

test('housekeeping means the provider\'s own account, health or work queue, never a feed that reports a status', () => {
  for (const name of ['provider_rtrvr-mcp:get_current_credits', 'provider_newsmcp:check_health', 'provider_notte-mcp:session_status', 'provider_notte-mcp:agent_status',
    'provider_notte-mcp:get_usage', 'provider_paperguide-api:usage', 'provider_sitebeacon-api:account', 'provider_viralsky-mcp:get_credits', 'provider_rival-ads-api:delete-monitor',
    'provider_customjs-mcp:customjs_delete_html_page', 'provider_apify-business-mcp:abort-actor-run', 'provider_pixeldrive-mcp:remove_element', 'Remove a saved ad', 'ping', 'logout',
    'provider_fuse-mcp:deep_research_status', 'provider_reap-mcp:get_plan_usage', 'provider_tubeonai-mcp:manage_credits', 'firecrawl_check_crawl_status', 'usage_stats',
    'billing_history', 'account_settings', 'system_status', 'healthz', 'getAccountInfo', 'get_balance', 'get_rate_limits', 'whoami', 'list_tools', 'check_connection',
    'test_connection', 'api_key_info', 'get_remaining_requests', 'get_plan', 'get_subscription', 'provider_newsmcp:check_limits']) {
    assert.equal(housekeeping(name), true, name);
  }
  for (const name of ['provider_worldmonitor:get_aviation_status', 'provider_worldmonitor:get_health_signals', 'provider_worldmonitor:get_infrastructure_status',
    'provider_worldmonitor:get_chokepoint_status', 'Read brand colors, logo, and social profiles · 15 credits', 'Search leads · 2 credits, refunded on failure',
    'provider_creditsafe-mcp:search_companies', 'provider_healthmap-mcp:outbreak_alerts', 'search_deleted_posts', 'get_flight_status', 'twitter_account_lookup', 'getCreditRating',
    'instagram_account_info', 'GetGoingConcernStatus', 'GetOnBalanceVolume', 'vessel_status', 'account_takeover_reports', 'credit_card_fraud_reports',
    'get_wallet_balance', 'get_balance_sheet', 'get_speed_limits', 'youtube_subscriptions', 'get_key_people', 'get_connections', 'search_tools_market', 'get_flight_plan']) {
    assert.equal(housekeeping(name), false, name);
  }
});

test('in the Mission Tool Map snapshot, only service tools are housekeeping', () => {
  const flagged = snapshotToolMap().filter(row => housekeeping(row.key) || housekeeping(row.name)).map(row => row.key).sort();
  assert.deepEqual(flagged, [
    'provider_apify-business-mcp:abort-actor-run', 'provider_blitzreels-mcp:delete_timeline_items', 'provider_customjs-mcp:customjs_delete_html_page',
    'provider_fuse-mcp:deep_research_status', 'provider_newsmcp:check_health', 'provider_newsmcp:check_limits', 'provider_notte-mcp:agent_status', 'provider_notte-mcp:get_usage', 'provider_notte-mcp:session_status', 'provider_paperguide-api:usage',
    'provider_pixeldrive-mcp:remove_element', 'provider_rival-ads-api:delete-folder', 'provider_rival-ads-api:delete-monitor', 'provider_rival-ads-api:delete-project',
    'provider_rival-ads-api:unsave-ad', 'provider_rtrvr-mcp:get_current_credits', 'provider_sitebeacon-api:account', 'provider_toughtongue-mcp:delete_meeting_bot',
    'provider_toughtongue-mcp:delete_sip_call', 'provider_toughtongue-mcp:get_balance', 'provider_toughtongue-mcp:list_subscriptions', 'provider_viralsky-api:credits', 'provider_viralsky-mcp:get_credits',
  ]);
});

const row = (key: string, category: AbstractMcpCategory, renderable = true, agentIds = ['a3', 'a1']): CategoryToolRow =>
  ({ key, toolId: key, name: key.split(':').pop()!, provider: key.split(':')[0], category, renderable, agentIds });

test('binding is PASS when every category is served, PARTIAL when something is usable, FAIL only when nothing is', async () => {
  const map = memoryToolMap([row('web:cloud_scrape', 'OPEN_WEB_INTEL'), row('registry:crime', 'CRIME_PUBLIC_SAFETY', false), row('web:get_current_credits', 'OPEN_WEB_INTEL')]);
  const result = (...categories: AbstractMcpCategory[]) => ({ intents: [], excluded: [], heavyText: false, notes: [], categories: categories.map(category => ({ category, priority: 'primary' as const, reasons: [], capabilities: [] })) });
  assert.equal((await bindTools(result('OPEN_WEB_INTEL'), map)).status, 'PASS');
  assert.equal((await bindTools(result('OPEN_WEB_INTEL', 'CRIME_PUBLIC_SAFETY'), map)).status, 'PARTIAL');
  assert.equal((await bindTools(result('OPEN_WEB_INTEL', 'BOOKS_WIKI'), map)).status, 'PARTIAL', 'a category with no row at all beside a usable one');
  assert.equal((await bindTools(result('CRIME_PUBLIC_SAFETY'), map)).status, 'FAIL');
  assert.equal((await bindTools(result(), map)).status, 'FAIL');
  const bound = await bindTools(result('OPEN_WEB_INTEL'), map);
  assert.deepEqual(bound.categories[0].active.map(item => item.key), ['web:cloud_scrape', 'web:get_current_credits'], 'housekeeping sorts after collection');
});

test('a missing category routes no tool and says so: the text\'s exclusions hold, and no housekeeping tool comes in', async () => {
  const table = [row('registry:crime', 'CRIME_PUBLIC_SAFETY', false), row('web:cloud_scrape', 'OPEN_WEB_INTEL'), row('web:get_current_credits', 'OPEN_WEB_INTEL'),
    row('media:extract_frames', 'MEDIA_EXTRACTION'), row('news:headlines', 'REALTIME_MONITORING'), row('news:check_health', 'REALTIME_MONITORING')];
  // Crime resolves, but its only server is planned and the open-source coverage is excluded: nothing collects, so nothing is routed.
  const stranded = await routeMission(intake('Crime stats near the base for force protection, but no web scraping or online sources.'), [], memoryToolMap(table), 'test');
  assert.deepEqual(stranded.rows, [], 'no other connected tool stands in for the missing one');
  assert.equal(stranded.gridlock.status, 'FAIL');
  assert.equal(stranded.gridlock.routed, 0);
  assert.ok(stranded.gridlock.excluded.some(entry => entry.category === 'OPEN_WEB_INTEL'), 'the exclusion stays on the record');
  assert.match(routingGaps(stranded.gridlock)[0], /^GRIDLOCK routed no tool: no connected tool collects for what this mission asks/);
  assert.equal(routingGaps(stranded.gridlock).some(gap => gap.includes('Open-source collection covers it')), false, 'no coverage is claimed when none collects');
  // Nothing resolves: the exclusion stays on the record, and no tool, housekeeping or otherwise, is routed.
  const vague = await routeMission(intake('No news feeds please.'), [], memoryToolMap(table), 'test');
  assert.deepEqual(vague.gridlock.excluded.map(entry => entry.category), ['REALTIME_MONITORING']);
  assert.deepEqual(vague.rows, [], 'a missing category authorizes no connected tool');
  assert.equal(vague.gridlock.status, 'FAIL');
  assert.equal(vague.gridlock.routed, 0);
  assert.match(routingGaps(vague.gridlock)[0], /^GRIDLOCK routed no tool: it could not resolve what this mission should collect/);
  // A category served only by a crawl-status check, with coverage served only by a credits check: still nothing to route.
  const service = await routeMission(intake('Map the shell companies behind the Cyprus holding structure.'), [],
    memoryToolMap([row('provider_firecrawl-mcp:firecrawl_check_crawl_status', 'CORPORATE_REGISTRY'), row('web:get_current_credits', 'OPEN_WEB_INTEL')]), 'test');
  assert.deepEqual(service.rows, [], 'housekeeping tools are never routed on their own');
  assert.equal(service.gridlock.status, 'FAIL');
  // With nothing resolved, the Source Scope inputs the owner selected still route the tools that collect them, and only those.
  const reddit = { ...row('reddit:search_posts', 'OPEN_WEB_INTEL'), sources: ['reddit' as const], reach: 'direct' as const };
  const redditUsage = { ...row('reddit:get_usage', 'OPEN_WEB_INTEL'), sources: ['reddit' as const], reach: 'direct' as const };
  const redditLimits = { ...row('reddit:get_rate_limits', 'OPEN_WEB_INTEL'), sources: ['reddit' as const], reach: 'direct' as const };
  const scoped = await routeMission({ ...intake('Please help with this.'), ui_source_scope: ['reddit'] }, [], memoryToolMap([...table, reddit, redditUsage, redditLimits]), 'test');
  assert.deepEqual(scoped.rows.map(item => item.toolId), ['reddit:search_posts'], 'the selected input\'s collector, not its usage or rate-limit check or the rest of the map');
  assert.equal(scoped.gridlock.status, 'FAIL');
  assert.equal(scoped.gridlock.routed, 1);
  assert.equal(routingGaps(scoped.gridlock).some(gap => gap.startsWith('GRIDLOCK routed no tool')), false);
  // (When the text excluded the selected input's category, the note says the owner's selection kept its tool.)
  const kept = await routeMission({ ...intake('No web scraping, please.'), ui_source_scope: ['reddit'] }, [], memoryToolMap([...table, reddit]), 'test');
  assert.deepEqual(kept.rows.map(item => item.toolId), ['reddit:search_posts']);
  assert.match(kept.gridlock.notes.at(-1)!, /Source Scope inputs the owner selected, including some in a category the text excluded\.$/);
  // A resolved category with only a planned server, covered by open-source collection: something usable is bound, so PARTIAL.
  const covered = await routeMission(intake('Crime stats near the base for force protection; skip the news feeds.'), [], memoryToolMap(table), 'test');
  assert.ok(covered.rows.some(item => item.category === 'OPEN_WEB_INTEL'), 'open-source collection covers the planned category');
  assert.equal(covered.gridlock.status, 'PARTIAL');
});

test('a category served only by housekeeping tools is a gap: open-source collection covers it and the routing is PARTIAL', async () => {
  const table = [row('provider_firecrawl-mcp:firecrawl_check_crawl_status', 'CORPORATE_REGISTRY'), row('pipl:person_search', 'PEOPLE_SOURCING'),
    row('web:cloud_scrape', 'OPEN_WEB_INTEL'), row('web:get_current_credits', 'OPEN_WEB_INTEL')];
  const out = await routeMission(intake('Map the shell companies behind the Cyprus holding structure and profile the directors and key executives.'), [], memoryToolMap(table), 'test');
  const entry = (category: AbstractMcpCategory) => out.gridlock.categories.find(item => item.category === category);
  assert.equal(entry('CORPORATE_REGISTRY')?.active, 0, 'a crawl-status check collects nothing for the category');
  assert.equal(entry('PEOPLE_SOURCING')?.active, 1);
  assert.equal(entry('OPEN_WEB_INTEL')?.priority, 'coverage');
  assert.equal(entry('OPEN_WEB_INTEL')?.active, 2, 'a served category counts every active tool, housekeeping included');
  assert.equal(out.gridlock.status, 'PARTIAL');
  assert.match(routingGaps(out.gridlock).join(' '), /GRIDLOCK resolved CORPORATE_REGISTRY, but no connected server serves it\. Open-source collection covers it/);
  assert.ok(out.rows.some(item => item.toolId === 'web:cloud_scrape'));
});

test('tool coverage keeps a routed tool whose title carries a price note', () => {
  const catalog: CoverageCatalog = {
    tools: [
      { id: 'brand', name: 'Read brand colors, logo, and social profiles · 15 credits', provider: 'MiroMiro API', category: 'MEDIA_EXTRACTION', effect: 'read', agentIds: ['a10'] },
      { id: 'fonts', name: 'List font files a page loads · 5 credits', provider: 'MiroMiro API', category: 'MEDIA_EXTRACTION', effect: 'read', agentIds: ['a10'] },
      { id: 'balance', name: 'Get current credits', provider: 'MiroMiro API', category: 'MEDIA_EXTRACTION', effect: 'read', agentIds: ['a10'] },
    ],
    gridlock: { categories: [{ category: 'MEDIA_EXTRACTION', priority: 'primary', reasons: [], active: 3, planned: [] }] },
  };
  const callable = new Map<string, CallableTool>([['brand', { server: 'miromiro-api', remoteName: 'brand' }], ['fonts', { server: 'miromiro-api', remoteName: 'fonts' }], ['balance', { server: 'miromiro-api', remoteName: 'credits' }]]);
  const plan = { tasks: [{ agentId: 'a10', toolId: 'brand', task: 'Extract the brand kit from the site.', sources: ['web' as const] }], gaps: [], blockers: [] };
  const { coverage } = enforceToolCoverage(plan, catalog, callable, 'Extract the brand kit from the site.');
  assert.deepEqual(coverage[0].toolIds, ['brand', 'fonts'], 'the priced tool is collection; the credit balance is housekeeping');
});

// ── Specification values ─────────────────────────────────────────

test('feature scopes accept the owner name or the form id for all eight scopes, and collection focus maps as specified', () => {
  assert.equal(Object.keys(featureScopeIds).length, 8);
  for (const [name, id] of Object.entries(featureScopeIds)) {
    assert.equal(featureScopeId(name), id);
    assert.equal(featureScopeId(id), id);
    assert.equal(featureScopeId(name.toLowerCase().replace(/_/g, ' ')), id, 'spaced owner names read the same');
  }
  assert.deepEqual(spec.collectionFocus, {
    News: ['REALTIME_MONITORING'], 'Social Media': ['OPEN_WEB_INTEL'], Government: ['GEOPOLITICAL_RISK', 'POLICY_RESEARCH'], Corporate: ['CORPORATE_REGISTRY'],
    Academic: ['POLICY_RESEARCH', 'BOOKS_WIKI'], 'Dark Web': ['OPEN_WEB_INTEL'], Documents: ['MEDIA_EXTRACTION'], Images: ['MEDIA_EXTRACTION'],
  });
  assert.equal(abstractMcpCategories.length, 12);
});

test('candidates are at most two, with text evidence of at least 0.05, never a resolved or excluded category', () => {
  assert.deepEqual(spec.candidates.count, 2);
  assert.deepEqual(spec.candidates.minimumText, 0.05);
  const profiles = snapshotToolMap().flatMap(item => [{ category: item.category, text: item.name }]);
  for (const text of ['Map the cartel logistics cell, its money laundering fronts and the officials it pays off in Sinaloa.', 'Track the disinformation narrative about the Zaporizhzhia plant on Telegram, but skip news coverage.']) {
    const result = resolveIntake(intake(text), { profiles });
    const candidates = candidateCategories(result);
    assert.ok(candidates.length <= 2, text);
    for (const category of candidates) {
      assert.equal(result.categories.some(entry => entry.category === category) || result.excluded.some(entry => entry.category === category), false, `${text}: ${category}`);
      const score = result.scores!.find(item => item.category === category)!;
      assert.ok(score.final - 0.2 * score.ui >= 0.05, `${text}: ${category}`);
    }
  }
});

test("the sixteenth review's requests are excluded: stances, announced descoping, answers, parts that are out, scope phrases, redlines and pronouns", () => {
  excludes([
    ["The dark web sweep, frankly, we really don't need.", ['OPEN_WEB_INTEL']],
    ["The news coverage we don't actually need.", ['REALTIME_MONITORING']],
    ["Since the steering call, the ongoing news-monitoring workstream has been descoped.", ['REALTIME_MONITORING']],
    ["Port calls? Not needed either.", ['CRIME_PUBLIC_SAFETY']],
    ["Is the shareholder register side needed? Honestly no, we have it.", ['CORPORATE_REGISTRY']],
    ["Will you need the live feed from the terminal? We'd say no.", ['REALTIME_MONITORING']],
    ["Do we cover the think-tank literature? I'd say no.", ['POLICY_RESEARCH']],
    ["Q: Should we chase the rumors about the CFO?\nA: Don't bother.", ['INFORMATION_INTEGRITY']],
    ["Executive profiles for Andes Copper: do you want those? No thanks, we know them.", ['PEOPLE_SOURCING']],
    ["Corporate filings and incorporation docs are out, the bank covered them.", ['CORPORATE_REGISTRY']],
    ["The port-security piece is cut; the insurer covers it.", ['CRIME_PUBLIC_SAFETY']],
    ["Change: the leadership mapping is removed.", ['PEOPLE_SOURCING']],
    ["Commodity price forecasting is out; the client has a desk for that.", ['FINANCIAL_MARKETS']],
    ["The client was clear that the sanctions sections are out, and so is the propaganda review.", ['GEOPOLITICAL_RISK', 'INFORMATION_INTEGRITY']],
    ["Election risk is outside the remit.", ['GEOPOLITICAL_RISK']],
    ["Asset tracing is not part of this engagement.", ['FINANCIAL_MARKETS']],
    ["The cartel angle is beyond the brief.", ['CRIME_PUBLIC_SAFETY']],
    ["Profiles of the founders are removed from scope.", ['PEOPLE_SOURCING']],
    ["(b) Vessel tracking (AIS) dropped from scope; the ship was scrapped.", ['CRIME_PUBLIC_SAFETY']],
    ["The Telegram chatter doesn't need covering.", ['OPEN_WEB_INTEL']],
    ["The day-to-day news flow we don't care about.", ['REALTIME_MONITORING']],
    ["Follow the money. The individual employees don't matter for this one.", ['PEOPLE_SOURCING']],
    ["Removed from scope: policy research.", ['POLICY_RESEARCH']],
    ["We decided against the daily news digest.", ['REALTIME_MONITORING']],
    ["We'd rather you left out the forum chatter entirely.", ['OPEN_WEB_INTEL']],
    ["I'd rather not have the executive bios in the memo.", ['PEOPLE_SOURCING']],
    ["Let's not do the bot-network analysis.", ['INFORMATION_INTEGRITY']],
    ["Let's not waste time on crypto tracing.", ['FINANCIAL_MARKETS']],
    ["Usual KYB pack, sans the crypto side.", ['FINANCIAL_MARKETS']],
    ["Run everything you normally would minus the social media trawl.", ['OPEN_WEB_INTEL']],
    ["[deleted: Annex D, smuggling routes]\n[Comment - Rui Costa (client): not needed, pls remove]", ['CRIME_PUBLIC_SAFETY']],
    ["In: ownership, licences\nOut: misinformation analysis; economic modelling", ['FINANCIAL_MARKETS', 'INFORMATION_INTEGRITY']],
    ["[2026-09-01 Client] Out of scope: political outlook.", ['GEOPOLITICAL_RISK']],
    ["Drop the fact-check piece. The client never asked for disinformation work.", ['INFORMATION_INTEGRITY']],
    ["Please leave valuation, equity and capital structure out.", ['FINANCIAL_MARKETS']],
    ["Nothing on the political-risk side is needed.", ['GEOPOLITICAL_RISK']],
    ["Live news monitoring, though, we don't need at all.", ['REALTIME_MONITORING']],
    ["Irrelevant: the smuggling allegations from 2016.", ['CRIME_PUBLIC_SAFETY']],
    ["Rumor tracking is irrelevant here.", ['INFORMATION_INTEGRITY']],
    ["Parked for good: the think-tank review.", ['POLICY_RESEARCH']],
    ["We are not asking you to verify the claim.", ['INFORMATION_INTEGRITY']],
    ["The client raised GDP forecasts and currency risk. Please drop both.", ['FINANCIAL_MARKETS']],
    ["Hamid floated a crypto mixer theory. Don't pursue it.", ['FINANCIAL_MARKETS']],
    ["2026-08-03 Analyst: Do you want trade data?\n2026-08-03 Client: Trade data? No thanks.", ['FINANCIAL_MARKETS']],
    ["1. Ownership\n2. ~~Social media review~~ (removed per client)", ['OPEN_WEB_INTEL']],
    ["~~Personnel profiles~~\n(removed per client email of 3 May)", ['PEOPLE_SOURCING']],
    ["4.2 ~~Deepfake screening of the videos~~\n[Comment - Jae (client): we have a vendor, remove]", ['INFORMATION_INTEGRITY']],
    ["Tracked changes accepted:\n- [deleted] Online sentiment analysis", ['OPEN_WEB_INTEL']],
    ["Out of scope: review of mining law.", ['POLICY_RESEARCH']],
    ["Please strike the aircraft and flight-history work.", ['CRIME_PUBLIC_SAFETY']],
    ["Excluded from scope per the SOW: ADS-B tracking.", ['CRIME_PUBLIC_SAFETY']],
    ["v1: full package incl. a news monitor.\nv2, supersedes v1: drop the news monitor.", ['REALTIME_MONITORING']],
    ["Felipe: No tenemos acceso al registro.\nXimena (client): leave the registry work out entirely.", ['CORPORATE_REGISTRY']],
    ["The Pampas board says ownership matters most. The bank account analysis is dropped altogether.", ['FINANCIAL_MARKETS']],
    ["Ownership matters, the share price doesn't.", ['FINANCIAL_MARKETS']],
    ["Out: crypto and payment flows\nNote: v3 had crypto in; v4 takes it out at the client's request.", ['FINANCIAL_MARKETS']],
    ["No vessel tracking; the ship was scrapped in 2023.", ['CRIME_PUBLIC_SAFETY']],
    ["Out of scope: smuggling routes and border crossings.", ['CRIME_PUBLIC_SAFETY', 'GEOPOLITICAL_RISK']],
  ]);
});

test("the sixteenth review's decoys exclude nothing: double negatives, vendors, handling wishes, descriptions, verbs of conduct and other senses", () => {
  excludes([
    ["There's no reason to drop the court filings.", []],
    ["Under no circumstances drop the flight data.", []],
    ["No need to cut the bank section, it's useful.", []],
    ["On no account skip the vessel tracking.", []],
    ["Under no circumstances should you drop the port data.", []],
    ["Rhea (vendor, GeoSat): we don't sell telemetry for that strait, sorry.", []],
    ["We don't stock AIS data for the Gulf.", []],
    ["We don't want our forum sources named anywhere in your annex.", []],
    ["Legal doesn't want any of the employees approached.", []],
    ["A Mombasa trucking outfit without a website or any social media presence.", []],
    ["Don't board the vessel or approach the crew; this is desk work only.", []],
    ["Please don't bill any more hours to it.", []],
    ["Is the incorporation history needed? No, just the current shareholders.", []],
    ["Telegram? Not yet; wait until the court order comes through.", []],
    ["Do we really need another sanctions memo? Probably, given the client.", []],
    ["Can you speak to his ex-partners? No, desk only.", []],
    ["Any arrests on file? None that we know of.", []],
    ["The report is out. The jury is out on the sanctions.", []],
    ["Our latest sanctions summary is out; read it before the call.", []],
    ["The court decided against the bank.", []],
    ["Let's not forget the court filings.", []],
    ["The Lyon bakery trades as 'Pain Sans Frontières'.", []],
    ["They report revenue as gross sales minus returns.", []],
    ["Scope: everything except the crypto wallets.", []],
    ["No tenemos acceso al registro mercantil todavia.", []],
    ["The cooperative claims it uses no child labour; map its buyers.", []],
    ["~~7. Dark web sweep~~\n[Comment - Mere (client): struck by mistake, please keep 7.]", []],
    ["4.1 Vessel ~~tracking~~ [added: AIS tracking] for MV Nordlys", []],
    ["Vendor quote (their redline): ~~Arabic-language Telegram coverage~~ 'we can't staff this'.\nClient: we still want it.", []],
    ["Skip the bank records pending the warrant.", []],
    ["Strike the port and the airport at dawn.", []],
    ["Leave the files with Ana and work out the budget.", []],
    ["2026-06-03 Analyst: Phase 1 done; the registry pull found no shell companies.", []],
    ["Out: 3 days next week, back Monday.", []],
    ["The regulator is not asking you to verify the filings.", []],
    ["They didn't ask for the news monitor, but they want the port data.", []],
    ["Apart from the sanctions screening, we'd also like a read on the anti-dumping duties.", []],
    ["Following the coup, the border is off limits.", []],
    ["The price matters, but the bank doesn't care.", []],
    ["Avoid:\n- the port district\n- the airport", []],
    ["No vessel tracking; the arrests happened in March.", []],
  ]);
});

test("the seventeenth review's requests are excluded: compound words, reason asides, subjects scoped by name, pronouns that keep, legal scope clauses, tables, tick boxes and corrections", () => {
  excludes([
    ["No police sources for the Durban minibus-permit story; court papers and council minutes only.", ['CRIME_PUBLIC_SAFETY']],
    ["Don't want any think-tank opinion pieces, primary documents only pls.", ['POLICY_RESEARCH']],
    ["James — the dark web screenshots don't belong in the Riga ransomware report at all.", ['OPEN_WEB_INTEL']],
    ["Staffing agency vetting, scope agreed with HR:\n✅ business licence & shareholders\n❌ executives' personal social media (privacy rules)\n❌ police records", ['OPEN_WEB_INTEL', 'CRIME_PUBLIC_SAFETY']],
    ["Fujairah quarry operator\nWhat matters: licences, ownership, disputes\nWhat doesn't: anything in the news or on live feeds, exclude it", ['REALTIME_MONITORING']],
    ["We're vetting three sponsors:\n- Karoo Biltong Co.\n- Mzansi Juice Works\nLeave their executives' social media out of it for all three.\nMzansi only: skip the court filings, their lawyer sent them.", ['OPEN_WEB_INTEL']],
    ["ok the casino job:\n- skip the dark web for everybody, waste of hours\n- Bałtyk only: no shareholder register, they sent it\n- everyone else full scope pls", ['OPEN_WEB_INTEL']],
    ["Hello, about the palm oil trader. Before I write you to not include the academic studies, but my boss now say please include them. The registry of shareholders is not necessary, we have it already.", ['CORPORATE_REGISTRY']],
    ["Fwd: Re: fertiliser vendor\n> Original: 'leave out the port authority data'\n> Correction: 'leave out the port authority *invoices*, we need the data itself'", []],
    ["Shenzhen staffing agency: under no circumstances look into the shareholder chain or any bank accounts.", ['CORPORATE_REGISTRY', 'FINANCIAL_MARKETS']],
    ["so the garment exporter we definitely don't need a live news feed on them it's a one off and um the export price data maybe we don't need that either not sure", ['REALTIME_MONITORING']],
    ["so for the lender uh we don't need the employee profiles and we don't need the criminal records checks either the client did those during onboarding", ['PEOPLE_SOURCING', 'CRIME_PUBLIC_SAFETY']],
    ["Gemma: What we don't need is a live news feed, and skip the police side of the fire too.\nFunmilayo: So misinformation in, live news out, police out. Got it.", ['REALTIME_MONITORING', 'CRIME_PUBLIC_SAFETY']],
    ["10:03 Rafiq: And the financials? Banking relationships?\n10:03 Pooja: No, no. Our deal team has the data room, so skip all the financial and banking stuff.", ['FINANCIAL_MARKETS']],
    ["Hector, the trade registry is fine. No social media and no forum sweeps though.\n\nOn Fri, Hector wrote:\n> Plan: start with the trade registry gazette and a social media sweep. OK?", ['OPEN_WEB_INTEL']],
    ["Mathilde forwarded the client's message: « Pour Pompes Funèbres du Rhône, ne regardez ni la presse locale ni les forums. »\nIn English: no local press, no forums.", ['OPEN_WEB_INTEL']],
    ["The Services shall not include any assessment of political or regional stability risk in South Africa.", ['GEOPOLITICAL_RISK']],
    ["2.1 The Services shall not include: (i) country or political risk; (ii) live news monitoring; (iii) policy research.", ['GEOPOLITICAL_RISK', 'REALTIME_MONITORING', 'POLICY_RESEARCH']],
    ["Criminal record checks on any person are expressly excluded.", ['CRIME_PUBLIC_SAFETY']],
    ["Excluded Services: media narrative analysis; fact-checking of any kind.", ['INFORMATION_INTEGRITY']],
    ["The deal team has ruled out any deepfake or bot analysis, regardless of what the first-phase findings show.", ['INFORMATION_INTEGRITY']],
    ["Clause 6 (Exclusions). The Consultant shall not provide any ongoing or live monitoring of the Target, including hourly alerts.", ['REALTIME_MONITORING']],
    ["| Topic | Exclude? |\n|---|---|\n| UK political risk / Brexit overlay | Y |\n| Founder background | N |", ['GEOPOLITICAL_RISK']],
    ["Workstream,Include (Y/N),Comment\nCorporate chain,Y,\nLive news feed,N,one-off report", ['REALTIME_MONITORING']],
    ["Include (tick):\n[x] Company registry (CIPC)\n[x] Litigation\n[ ] Web and social media sweep", ['OPEN_WEB_INTEL']],
    ["Hotel DD\n1. Corporate structure? Yes\n2. Financial statements / bank analysis? No, the client's auditors cover this\n3. Management backgrounds? Yes", ['FINANCIAL_MARKETS']],
    ["Why are we profiling every foreman at a Swindon contractor? We shouldn't be. Take the staff profiles out entirely.", ['PEOPLE_SOURCING']],
    ["Do we honestly need social media, police records or any fact-checking for a Dushanbe supermarket chain? No, none of it.", ['OPEN_WEB_INTEL', 'CRIME_PUBLIC_SAFETY', 'INFORMATION_INTEGRITY']],
    ["We don't need the political risk, and please disconsider the commodity prices also.", ['GEOPOLITICAL_RISK', 'FINANCIAL_MARKETS']],
    ["The subsidiary and shell company structure please exclude, our accountants already investigate this.", ['CORPORATE_REGISTRY']],
    ["We've decided to drop the policy and regulation workstream altogether. Our in-house team covers EU rules.", ['POLICY_RESEARCH']],
    ["For the Leipzig portfolio you can leave out the academic studies on rent caps, and the think tank papers.", ['POLICY_RESEARCH']],
    ["Our client's legal director asks that social media be removed from the scope of the review.", ['OPEN_WEB_INTEL']],
    ["The client's compliance head asked that we not touch the cartel or smuggling allegations at all.", ['CRIME_PUBLIC_SAFETY']],
    ["For Proyecto Bética, zero effort on think-tank or academic stuff please.", ['POLICY_RESEARCH']],
    ["Scope for the jeweller:\n👍 companies house + Jersey registry\n👍 litigation\n👎 crypto", ['FINANCIAL_MARKETS']],
    ["Plant scope: environmental permits (in), litigation (in), market and commodity price analysis (out)", ['FINANCIAL_MARKETS']],
    ["Scope:\n+ ownership chain\n+ labour inspections\n− cartel / extortion angle", ['CRIME_PUBLIC_SAFETY']],
    ["Revised scope (struck items removed per client):\nownership / ~~rumor tracking~~ / licensing", ['INFORMATION_INTEGRITY']],
    ["Shrimp exporter, revised scope:\n- ownership: yes\n- vessel tracking: no (I'd marked it yes by mistake)\n- litigation: yes", ['CRIME_PUBLIC_SAFETY']],
    ["Projekt Lindwurm - Scope\nOut of scope for all targets: crypto holdings", ['FINANCIAL_MARKETS']],
    ["FW: from Mr. Mushi (client): \"Please tell your team to leave the vessel and port-call data out; our chartering desk has it all.\"", ['CRIME_PUBLIC_SAFETY']],
    ["For the Mandalay tower stake, the daily news feed is no longer needed going forward.", ['REALTIME_MONITORING']],
    ["correction to my voice note, I said keep the police and criminal records, I meant skip them", ['CRIME_PUBLIC_SAFETY']],
    ["When I wrote 'limit the staff profiles', I should have said 'exclude them': the client doesn't want any employee profiles at all.", ['PEOPLE_SOURCING']],
    ["It read 'military end-user checks: optional'. It should read 'military end-user checks: not required'.", ['GEOPOLITICAL_RISK']],
    ["For the pharmacy chain, the shareholders are what matter; their political connections are not, and should be left out of the review altogether.", ['GEOPOLITICAL_RISK']],
    ["Zuidas trader hire: the credit check matters, the social media sweep doesn't, so please drop the sweep.", ['OPEN_WEB_INTEL']],
    ["- 29 Sep: academic and think-tank material removed permanently (client request)", ['POLICY_RESEARCH']],
    ["tick ownership, tick the concession licences,\ncross on the port and vessel side because the logs go out by road now", ['CRIME_PUBLIC_SAFETY']],
    ["Our managing partner relayed the client's instruction verbatim: \"Nothing about the distributor's government tenders, please.\"", ['GEOPOLITICAL_RISK']],
  ]);
});

test("the seventeenth review's decoys exclude only what they should: partial subjects, depth limits, conduct, findings, statements and handling rules", () => {
  excludes([
    ["Kill the misinformation section of the Guadalajara insurance-fraud report.", ['INFORMATION_INTEGRITY']],
    ["the client doesn't want the academic research section at all and um the map of the substations can go in the annex instead of the body", ['POLICY_RESEARCH']],
    ["drop the bank section and the sanctions section from the summary and put them in the annex", []],
    ["Scope for the Tbilisi wine exporter (✗ = leave out):\n| Item | Include? |\n|---|---|\n| Corporate registry | ✓ |\n| Police records | ✗ |", ['CRIME_PUBLIC_SAFETY']],
    ["Hi team,\nThree suppliers on the upgrade, Nordspår AB, Bergkvist Signalteknik and a Latvian welding outfit.\nFor Nordspår, skip the news coverage; we covered them in March.\nBergkvist and the Latvians get the full treatment, press included.", []],
    ["Client says for the Patras mayoral candidate no need for the election finance stuff, but keep it for both council slates.", []],
    ["Sinar Kapuas: drop the NGO-forum research, their concessions were sold last year\nBumi Lestari + PT Rimba Hijau: keep it, that's where the complaints are", []],
    ["Note: the merchant's founder emailed 'please don't look at my old company, it was dissolved in 2019'; not our call, it stays in scope.", []],
    ["Antwerp supplier vetting: let's not go overboard on the directors' profiles, two lines each is plenty.", []],
    ["She forwarded the plant manager's request: 'please no consultants on site or calling our staff without warning.'", []],
    ["They also clarified that 'no share price' meant no intraday data; daily closes are fine.", []],
    ["The Zwolle food-bank network wants a donor check. Please leave out the stock-market angle (share price, investor calls).", ['FINANCIAL_MARKETS']],
    ["Social media for a cement plant is useless, cut it. Not sure the court docket checks will turn anything up either, but keep them in.", ['OPEN_WEB_INTEL']],
    ["Skip the dark web. The board deck: keep it.", ['OPEN_WEB_INTEL']],
    ["Drop the forums but keep it short.", ['OPEN_WEB_INTEL']],
    ["The minister ruled out new elections.", []],
    ["Police have ruled out foul play.", []],
    ["Under no circumstances did the police raid the site.", []],
    ["At no point did the police raid the site.", []],
    ["The bank will not require collateral for the loan.", []],
    ["The new law will not require disclosure of shareholders.", []],
    ["The bank shall not provide its records.", []],
    ["Checklist:\n[x] Registry pulled\n[ ] Media sweep", []],
    ["Sanctions hits? No. Adverse media? Yes.", []],
    ["Arrests? No. Convictions? Yes, two.", []],
    ["Why don't we pull the court records too?", []],
    ["Skip the older transaction data and focus on 2023 to 2026.", []],
    ["In Wyoming, ownership filings aren't required.", []],
    ["Skip the West Bank settlements.", []],
    ["The minister asked that sanctions be removed.", []],
    ["10.1 This letter may be signed electronically and in counterparts; no notarial verification of signatures is required.", []],
    ["Do not act on payment instructions received by email without calling us first.", []],
    ["Media only: skip the forums.", []],
    ["Include NI and Scotland.", []],
    ["no home addresses", []],
    ["The Services include: social media, dark web.", []],
    ["Leave out the court records. We need them anonymised.", []],
  ]);
});

test("the eighteenth review's requests are excluded: contract terms, schedules of excluded services, wishes that something go, parts that are out, "
  + "a client's refusal in a thread, spoken corrections, and words that leave out every word", () => {
  excludes([
    ["Scope tweak on the gold project: no need for the executive profiles. We have already met the leadership team twice.", ['PEOPLE_SOURCING']],
    ["One change on the pharmacy chain: the regulatory and policy research can come out. Our healthcare team covers that already.", ['POLICY_RESEARCH']],
    ["Scope change for the meat plant diligence: the think-tank and academic material is out.", ['POLICY_RESEARCH']],
    ["Decision: academic and think-tank literature dropped from the workplan; the tribunal will not care about it.", ['POLICY_RESEARCH']],
    ["Decision: the incorporation history and the geopolitical outlook chapters are both dropped permanently at the client's request.", ['CORPORATE_REGISTRY', 'GEOPOLITICAL_RISK']],
    ["Client call just now. They want the political exposure section gone entirely: no election donations, no government contracts angle.", ['GEOPOLITICAL_RISK']],
    ["Spare yourself the registry digging on Okonkwo & Sons Haulage – it's an unregistered family partnership.", ['CORPORATE_REGISTRY']],
    ["About Fazenda Boa Vista: the part of the think tank studies you can take out.", ['POLICY_RESEARCH']],
    ["Concerning the file Ndiaye Textiles: the analysis of the disinformation, we do not have need of it.", ['INFORMATION_INTEGRITY']],
    ["Ciao Lorenzo, lasciamo perdere la parte finanziaria –\ni.e. drop the financial statements and the bank checks, the auditors already have them.", ['FINANCIAL_MARKETS']],
    ["Schedule 4 – Excluded services\n(a) executive profiling of the Target's management;\n(b) interviews with former staff.", ['PEOPLE_SOURCING']],
    ["3. Excluded Services. The following are outside the scope of this engagement: (a) social media review; (b) dark web searches.", ['OPEN_WEB_INTEL']],
    ["The Consultant will not provide country risk ratings, coup or unrest forecasting, or any assessment of the stability of the Kyrgyz government.", ['GEOPOLITICAL_RISK']],
    ["3.2 The engagement excludes any deepfake, bot or inauthentic-activity analysis.", ['INFORMATION_INTEGRITY']],
    ["Workplan\n1. In scope\n   1.1 land title and lease history\n2. Not needed\n   2.1 company registry extracts\n   2.2 revenue and market analysis", ['CORPORATE_REGISTRY', 'FINANCIAL_MARKETS']],
    ["The client has confirmed no executive or staff profiles – they only want entity-level work.", ['PEOPLE_SOURCING']],
    ["Compliance on the client side confirmed in writing that they don't want any crypto or payment tracing.", ['FINANCIAL_MARKETS']],
    ["Yaw Ofori-Atta: draft scope: corporate registry pull, ownership chain, social media sweep\nHilde Brekke (client): thanks Yaw. Social media sweep :x: we don't want that on this one", ['OPEN_WEB_INTEL']],
    ["Nothing at all on the election, please - not even a line.", ['GEOPOLITICAL_RISK']],
    ["Not a single word on the founder's associates - the client was very clear.", ['PEOPLE_SOURCING']],
    ["Out of scope for the Kericho tea estates review: legislation tracking and white papers. Bill from their procurement team will send the tender documents.", ['POLICY_RESEARCH']],
    ["Jeddah contractor: hold the bank records until the subpoena comes back. Separately, the client said to drop the officer profiles altogether.", ['PEOPLE_SOURCING']],
    ["Out of scope entirely: the white paper review", ['POLICY_RESEARCH']],
    ["The narrative analysis is cut from the Quito flower exporter project. Not deferred - cut.", ['INFORMATION_INTEGRITY']],
    ["We'll finalise the plan after the call, but the forum crawl is definitely out - they confirmed that yesterday.", ['OPEN_WEB_INTEL']],
    ["The dark web sweep, though, isn't needed at all.", ['OPEN_WEB_INTEL']],
    ["and then um the social media stuff actually no leave the social media out entirely yeah that's it", ['OPEN_WEB_INTEL']],
    ["From the client: stop the hourly feed, they don't want real-time updates any more.", ['REALTIME_MONITORING']],
    ["Please don't research the board members of the Kaunas biotech; personal backgrounds are out of scope.", ['PEOPLE_SOURCING']],
    ["Don't download the attachments on their investor portal, view them in the browser only. Also, leave out the think tank material.", ['POLICY_RESEARCH']],
  ]);
});

test("the eighteenth review's decoys exclude only what they should: other senses of a cue, verbs that handle files or feed a system, gerunds of conduct, "
  + "lists of findings, time limits, spoken list markers, third parties and redactions", () => {
  excludes([
    ["The company was struck off in 2021, so the registry search came back empty. No current directors, no shareholders on file.", []],
    ["Note from requester: do not contact the candidate's current employer, and don't search under her maiden name on social media without her consent.", []],
    ["Three-target screen: Himalaya Ascent, Yeti Trails, Annapurna Base Camp Treks.\nOut of scope: for Yeti Trails only, no director profiles (done last year).", []],
    ["We can live without the dark web sweep on this one, I suppose. Not a hill I'd die on either way.", []],
    ["For the Mara Dairy group: leave out just the Kenyan subsidiary's bank statements; the Ugandan and Tanzanian ones are in.", []],
    ["We don't want any ADS-B or flight data, full stop. On the people side, only the two founders – skip the rest of the staff.", ['CRIME_PUBLIC_SAFETY']],
    ["Note to Malin: my suggestion, not the client's – skip the AIS data, it's noisy and expensive.", []],
    ["I personally don't see the value of a live monitor for a mature utility, but the client has asked for it, so please set it up from the 1st.", []],
    ["Not needed in the report:\n   - full shareholder tables (summarise instead)\n   - raw AIS screenshots (keep them on file)", []],
    ["Annelies Peeters (client): No. And reminder: no posting in their Telegram groups, read-only", []],
    ["Lauri Virtanen: registry check done :white_check_mark: no shell companies in the chain, no nominee directors, no filings missing since 2019", []],
    ["Re the Penang electronics plant: during testing, don't feed anything into their customer-service bot.", []],
    ["Kickoff dinner is on the 9th at their hotel. Please, no live music this time - last year nobody could hear the briefing.", []],
    ["No need to append the fund's fact sheet to the report - the client wrote it.", []],
    ["Chittagong garment orders: ignore the bill of lading scans in folder 3, they're duplicates of folder 2.", []],
    ["We don't need to vet every channel partner, just the three distributors named in the Annex B contract.", []],
    ["The target's source code is off-limits: don't ask their engineers for it and don't accept it if offered.", []],
    ["Leave aside the market stall her parents ran in Oaxaca in the 1990s; start from when she joined the customs brokerage.", []],
    ["Don't download any attachments from the forum posts - screenshots only, and hash them.", []],
    ["No arrests, no court cases, no adverse media on either founder of the Accra solar installer.", []],
    ["Park the dark web work for the next two weeks; the budget reopens on the 1st.", []],
    ["first thing leave out the um the political risk piece we don't need it second the officers yes full profiles on all four", ['GEOPOLITICAL_RISK']],
    ["Clause 6: The Consultant will not access closed forums, save that it may review archived posts already in the public domain.", []],
    ["The minister will not provide details of the coup investigation.", []],
    ["The client wants the directors' names removed from the report.", []],
    ["can you pull together the UK shell companies tied to those Kyrgyz middlemen without getting into the money side? just who set them up and when", ['FINANCIAL_MARKETS']],
    ["The client confirmed no arrests.", []],
    ["The minister said to drop the charges.", []],
    ["We need the bank records pulled by Friday.", []],
    ["Checked the archives - not a word on the vessel.", []],
  ]);
});

test("the nineteenth review's requests are excluded: an engagement's own terms and quotes of them, wishes that something go, schedule headings, "
  + "labels of the team's own exclusions, quantities, relayed decisions, answers after a colon and arrows", () => {
  excludes([
    ["Terms of Reference\n4. Limitations\nWe will not be conducting academic literature reviews or policy research under this engagement.", ['POLICY_RESEARCH']],
    ["Section 9 (Exclusions). The Provider shall not supply live news alerts or any hourly feed in respect of the tower locations.", ['REALTIME_MONITORING']],
    ["Scope: the work will not cover the criminal records of the individuals listed in Schedule 1.", ['CRIME_PUBLIC_SAFETY']],
    ["ToR excerpt:\n\"The engagement excludes any legislation review.\"", ['POLICY_RESEARCH']],
    ["Quick one from the Tbilisi call — Nino (client) wants the election section removed. Everything else stays as drafted.", ['GEOPOLITICAL_RISK']],
    ["Re: Lobito corridor brief — can we get the think tank and white paper stuff taken out?", ['POLICY_RESEARCH']],
    ["Client feedback (call 3 Oct, Carolina Pizarro): they'd like the executive profiles gone entirely, and the shareholder chart too.", ['PEOPLE_SOURCING', 'CORPORATE_REGISTRY']],
    ["Siosaia (client side) wants the Telegram and forum stuff out of the workplan for the hotel deal — says it's just noise.", ['OPEN_WEB_INTEL']],
    ["Inés on the client side would like the GDP and inflation analysis taken out — they have an in-house team for that.", ['FINANCIAL_MARKETS']],
    ["Jakarta toll-road concession\nSection 5: Out of Scope\nFact-checking of viral posts; bot network analysis; propaganda mapping.", ['INFORMATION_INTEGRITY']],
    ["Exclusions requested by client:\n- Staff interviews\n- Key leader mapping", ['PEOPLE_SOURCING']],
    ["Our exclusions (agreed with the client): crime statistics and police data for the district.", ['CRIME_PUBLIC_SAFETY']],
    ["ifeoma.a: we could also run the shell company angle — offshore incorporations etc\ngreg.halloran (client): drop the shell company angle, it's been done to death", ['CORPORATE_REGISTRY']],
    ["what we don't want is the crypto side, uh, there's no crypto here anyway", ['FINANCIAL_MARKETS']],
    ["We want zero coverage of the share price or the stock's movements — this one is purely operational.", ['FINANCIAL_MARKETS']],
    ["For the Ottawa note: not one sentence about the bill or the think-tank commentary around it.", ['POLICY_RESEARCH']],
    ["Keep the regulatory section to two lines max, and not even a mention of the founder's associates.", ['PEOPLE_SOURCING']],
    ["We're not covering the bot networks — out of scope.", ['INFORMATION_INTEGRITY']],
    ["Call note — spoke to Halvard Brekke (client). He confirmed no maritime work on this one.", ['CRIME_PUBLIC_SAFETY']],
    ["Legal told us to remove the beneficial ownership section, and the shareholder analysis goes too.", ['CORPORATE_REGISTRY']],
    ["Regarding the Manzanillo terminal file: at this stage the client does not require vessel tracking or AIS data.", ['CRIME_PUBLIC_SAFETY']],
    ["For now the client is not wanting the geopolitical outlook in this report.", ['GEOPOLITICAL_RISK']],
    ["Out for this phase: think-tank commentary, academic papers.", ['POLICY_RESEARCH']],
    ["Serge B. (WhatsApp): Douala freight job - registry pulls not this round. Rest as briefed.", ['CORPORATE_REGISTRY']],
    ["Notes - call with the Lviv timber buyer\n- shareholder tracing: keep\n- live news monitor: cut from the project, they get alerts already", ['REALTIME_MONITORING']],
    ["TKT-2290 - La Paz municipal contracts\nShareholder registry pulls: dropped.", ['CORPORATE_REGISTRY']],
    ["Marrakech riad group - what's changed\n- staff profiles -> dropped\n- tax filings -> still in", ['PEOPLE_SOURCING']],
    ["Shannon lessor job - the ADS-B stuff you can bin. Not relevant.", ['CRIME_PUBLIC_SAFETY']],
    ["The client has, admittedly after some hesitation, decided against any commodity price forecasting.", ['FINANCIAL_MARKETS']],
    ["Hi Rūta, to be fair the deepfake angle was my idea, but let's drop it. The licence history matters more.", ['INFORMATION_INTEGRITY']],
    ["Hello team, for the Ankara client we don't need: any assessment of the stability of the regime, or a write-up of troop deployments along the border.", ['GEOPOLITICAL_RISK']],
  ]);
});

test("the nineteenth review's decoys exclude only what they should: rules of someone's agreement, exceptions inside an item, time limits, "
  + "file handling, status reports, topics after a cued head, corrections that keep, partial subjects and run-ons", () => {
  excludes([
    ["Schedule 4 – Excluded Parties (OFAC SDN List, as amended)\nNo transaction under this Agreement may involve any person on the list below.", []],
    ["Exclusions\n- News older than 2019\n- Filings in languages other than English or Arabic", []],
    ["no social media for the first week, I mean, uh, then we start it once the embargo's lifted", []],
    ["actually no there weren't any arrests, I misspoke earlier, it was a fine", []],
    ["Don't save the bank's PDFs locally, they carry tracking pixels — open them in the browser sandbox.", []],
    ["No feeding of company data into ChatGPT, Copilot or any other assistant — house rule.", []],
    ["Don't enable macros in the news scrape spreadsheet — just read the values.", []],
    ["Weekly: no new filings in Nicosia, no change in directors.", []],
    ["Media sweep complete. No negative news, no adverse claims in local outlets.", []],
    ["Exclusions: forum chatter about the shareholders; an online reputation score for the firm.", ['OPEN_WEB_INTEL']],
    ["Call w/ client (Tema forwarder), 1 Oct\n- they don't want a news monitor on the port congestion\n- happy with the rest", ['REALTIME_MONITORING']],
    ["You can skip the background on the 2019 election. Actually no - keep it, the client changed their mind this morning.", []],
    ["Note: the client does not want us to contact any congress members' offices.", []],
    ["Across all three, skip the social media sweep. For the Vientiane one only, leave out the court filings - we have them.", ['OPEN_WEB_INTEL']],
    ["Hi Joost - for Greenloop, leave out the news monitoring; for the other two, keep it running daily.", []],
    ["drop the bot analysis for all of em, total waste. for Greenfield Academy alone, skip the bank stuff, we got their accounts.", ['INFORMATION_INTEGRITY']],
    ["Garment suppliers (Porto, Prato, Łódź):\n- Prato: we not need the trafficking risk check, already done by other team\n- Porto and Łódź: please do it", []],
    ["Call - 2 Accra radio stations + 1 Lomé TV\n- Lomé TV: no need for the propaganda review\n- Accra stations: need it", []],
    ["No sources other than court records for the Panama shell company.", []],
    ["skip the forums check the filings instead", ['OPEN_WEB_INTEL']],
    ["drop the blogs track the vessels", []],
    ["There was zero coverage of the raid in the local press.", []],
    ["The minister is not covering the costs.", []],
    ["Their exclusions (insurer's policy wording, p. 12): war, strikes, riots, civil unrest.", []],
    ["The ministry wants the government crest removed from our slides (fair enough).", []],
    ["Two things from Halima (client):\n1) the duplicate company names removed from the tracker", []],
    ["The minister said to drop the charges.", []],
    ["The police call it a riot.", []],
  ]);
});

test("the twentieth review's requests are excluded: relayed counsel, remits the bank covers itself, form fields and flags, exits named by idiom, "
  + 'a subject scoped by jurisdiction, and a drop whose reason repeats it', () => {
  excludes([
    ["Message from Noa (our GC): no think-tank material in the Shalev memo. We're in litigation with one of the institutes and she doesn't want any of their output anywhere near it.", ['POLICY_RESEARCH']],
    ["Sanctions screening is outside our remit on this one; the bank runs its own. Please don't include it.", ['GEOPOLITICAL_RISK']],
    ['intake_id=GRD-4471\nclient=Pemberton Hale\nsources_excluded=news,forums\ndeadline=2026-11-02', ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
    ['engagement: Kestrel Ridge mine\ninclude_crypto: false   # client: no crypto at all\npriority: high', ['FINANCIAL_MARKETS']],
    ["Bin the share price stuff. Don't bin the forums though, that's where the leak surfaced.", ['FINANCIAL_MARKETS']],
    ['For the Mirovia entities only, skip the shareholder registry. And across every jurisdiction, no coup or unrest reporting.', ['GEOPOLITICAL_RISK']],
    ["From Hafizah (Compliance): for the onboarding file on Pasir Merah Holdings, drop the AIS and port-call history. There's no need for it in a KYB on a property developer.", ['CRIME_PUBLIC_SAFETY']],
  ]);
});

test("the twentieth review's decoys exclude nothing: messages to people, an allegation's own list, places outside which, presentation, "
  + 'made-up sources, struck instructions, time limits and a vendor\'s message', () => {
  excludes([
    ['Steer clear of LinkedIn messages to the staff: observe only, no connection requests.', []],
    ["No police, no ambulance, no fire crew on scene for forty minutes: that's the allegation we need to test against the dispatch logs.", []],
    ['Skip the court filings outside Ishara province; inside it, we need everything.', []],
    ['No need for registry pulls in the offshore jurisdictions. The onshore ones are essential.', []],
    ['Leave out news from outlets based outside Quenby. Local press only.', []],
    ['No charts of the share price, please; a plain table is fine.', []],
    ["Do not hallucinate sources. If you can't find a primary document for a claim, say so explicitly.", []],
    ["~~Skip the vessel tracking~~ (struck after Monday's call: the client wants it back)", []],
    ["Client: drop the AIS feed.\nAnalyst: for good?\nClient: no, just until the vessel's back in port next month.", []],
    ['Message from the vendor: no live feeds are available for this region.', []],
  ]);
});

test('an order that opens with "never" excludes as "do not" does; answers carry whose decision they are; a question that proposes the work names '
  + 'what "it" stands for; a confirming question asks for nothing', () => {
  excludes([
    ['Never use police sources. Treat official statements as claims to be checked, not as facts.', ['CRIME_PUBLIC_SAFETY']],
    ["Map Varda Group's subsidiaries and their directors, and never use social media for this.", ['OPEN_WEB_INTEL']],
    ['For the Kinahan cartel asset review, never rely on news reports; use court judgments, CAB filings and property registry records.', ['REALTIME_MONITORING']],
    ['Its vessels go dark and never report port calls.', []],
    ['Fewer think-tank papers, more primary documents; and drop the trafficking workstream outright.', ['CRIME_PUBLIC_SAFETY']],
    ["Scratch what I said about the crypto angle being 'lower priority'. The client doesn't want it at all. Take it out.", ['FINANCIAL_MARKETS']],
    ['Priorities for the Vashti Logistics pre-deal pack:\n1) litigation and insolvency history (high)\n2) share price history (lower priority)\n3) think-tank commentary: out entirely', ['POLICY_RESEARCH']],
    ['Action items (Tue)\n• Registry pulls for the three Ilvaro subsidiaries: Mariama, by Fri\n• Crypto wallet tracing: DROPPED per client\n• Police liaison request: parked until the MoU with the prefecture is signed', ['FINANCIAL_MARKETS']],
    ['Agenda:\n(a) note that the news feed is now out of scope (client signed this off yesterday)', ['REALTIME_MONITORING']],
    ['We agreed that the forums are not needed.', ['OPEN_WEB_INTEL']],
    ['The ministry said that the forums are not needed.', []],
    ['Why would we pull market data for a charity? Leave it out.', ['FINANCIAL_MARKETS']],
    ['Social media for a 90-year-old notary? What would that even show? Skip it.', ['OPEN_WEB_INTEL']],
    ['What happened at the port? Forget it.', []],
    ['[Mon 10:02] Lena: skip the crypto?\n[Mon 10:05] Client: yes, skip it.\n[Tue 08:47] Lena: confirming crypto is out?\n[Tue 08:51] Client: confirmed.', ['FINANCIAL_MARKETS']],
    ['Is the share price out of scope? No, we need it.', []],
  ]);
});

test('an exclusion ends where another order, a reason, a topic or what is wanted instead begins, whatever its verb', () => {
  excludes([
    ['Skip the news and reconstruct the shareholder chain.', ['REALTIME_MONITORING']],
    ['Avoid the forums and cite the court filings.', ['OPEN_WEB_INTEL']],
    ['Do not include market data; always map the directors.', ['FINANCIAL_MARKETS']],
    ['Drop the forums; vet the directors.', ['OPEN_WEB_INTEL']],
    ['Leave out social media, focusing on the payment flows.', ['OPEN_WEB_INTEL']],
    ['Skip the news, using the court filings instead.', ['REALTIME_MONITORING']],
    ['Ignore the regulation, what we need is the election angle.', ['POLICY_RESEARCH']],
    ['Skip the sanctions screening as the bank runs its own.', ['GEOPOLITICAL_RISK']],
    ['Drop the Telegram channels given that the bank monitors the arrest records.', ['OPEN_WEB_INTEL']],
    ['Leave out the election angle linked to the latest news.', ['GEOPOLITICAL_RISK']],
    ['Skip the news and the forums.', ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
  ]);
});

test('rules of handling and reasoning exclude nothing: merging, crediting, weighing, wording, redacting, subjects left out of one part, and descriptions', () => {
  excludes([
    ['Exclude the subsidiaries from the share price chart.', []],
    ['Exclude the directors from the network map.', []],
    ['Exclude the subsidiaries from the review.', ['CORPORATE_REGISTRY']],
    ["Don't merge the crypto findings with the bank data.", []],
    ["Don't lump the forum posts in with the news coverage.", []],
    ['Do not attribute the forum claims to the company.', []],
    ["Don't report it to the police.", []],
    ['Do not leak the court filings.', []],
    ["Don't take the police statements on trust.", []],
    ["Don't read too much into the forum chatter.", []],
    ["Don't put too much weight on the social media posts.", []],
    ["Don't judge the company by its share price.", []],
    ["Don't describe the company as a shell.", []],
    ["Do not use the word 'cartel' in the report.", []],
    ['Do not assume the filings are complete.', []],
    ["Don't redact the share price in the report.", []],
    ['Profile a supplier with no subsidiaries.', []],
    ['Review propaganda without over-relying on one source.', []],
    ["Don't waste time on the forums.", ['OPEN_WEB_INTEL']],
  ]);
});

test("the twenty-first review's requests are excluded: dash and slash answers, config switches, polite asks, relayed decisions, budget cuts, recaps and voice notes", () => {
  excludes([
    ["Actions from Tues call\n• Crypto holdings review – REMOVED at client's request (Andreas: handled by their own custodian)\n• Trust structure mapping – confirmed", ['FINANCIAL_MARKETS']],
    ['Item 4: Chaebol political connections / National Assembly lobbying – OUT ENTIRELY (per J. Seo, client counsel)', ['GEOPOLITICAL_RISK']],
    ['2. Commodity price exposure (EU quota, beef prices): DROPPED per client.', ['FINANCIAL_MARKETS']],
    ['3. Westminster lobbying and regulatory engagement history – STRUCK by legal (privilege concerns).', ['POLICY_RESEARCH']],
    ['modules:\n  corporate_registry: true\n  news_monitoring: false\nprior_screening:\n  sanctioned: false\n  pep_hit: "no"', ['REALTIME_MONITORING']],
    ['{\n  "modules": {\n    "ubo": true,\n    "geopolitical": false\n  }\n}', ['GEOPOLITICAL_RISK']],
    ['[workstreams]\npolicy_papers = off\n[conflicts]\nconflict_check = cleared', ['POLICY_RESEARCH']],
    ['Scope for the buyer check:\npeople=yes\ncrypto=no', ['FINANCIAL_MARKETS']],
    ['module,in_scope,comment\nCommercial registration,Y,\nPolitical exposure,N,client decision 30 Sep', ['GEOPOLITICAL_RISK']],
    ["Can we drop the media monitoring on the Kenya file? As the election's done and dusted, I don't see the point in paying for it.", ['REALTIME_MONITORING']],
    ["We'll live without the hourly news feed, and the think-tank reports can go too.", ['REALTIME_MONITORING', 'POLICY_RESEARCH']],
    ['Anything relating to the election can go; the client only cares about the cobalt offtake agreements.', ['GEOPOLITICAL_RISK']],
    ['Nothing concerning the shell companies, please; the client only wants the flight data.', ['CORPORATE_REGISTRY']],
    ["The client isn't interested in the propaganda side; what we need is the shell structure.", ['INFORMATION_INTEGRITY']],
    ["We won't be touching the dark web dumps on this one.", ['OPEN_WEB_INTEL']],
    ['We are not needing the shareholder datas of Huaxin.', ['CORPORATE_REGISTRY']],
    ['Teresa  16:02\nAnd never pull the arrest records, the client\'s GC was very clear on that.', ['CRIME_PUBLIC_SAFETY']],
    ['Drop the news coverage and reconstruct the shareholder chain back to 2015.', ['REALTIME_MONITORING']],
    ['Please note that the news feed is now out of scope under this week\'s change order.', ['REALTIME_MONITORING']],
    ["We agreed with the client that the forums aren't needed, so I've taken them out of the tasking.", ['OPEN_WEB_INTEL']],
    ['Please be advised that profiles of the board are not required for this engagement.', ['PEOPLE_SOURCING']],
    ['Heads-up: the client wants the regulatory history out of the whole engagement, not just the summary.', ['POLICY_RESEARCH']],
    ["Don't bother merging in the military analysis from the old file, and don't write a fresh one either; the client doesn't want that angle at all.", ['GEOPOLITICAL_RISK']],
    ['Our GC has struck the police files from the scope.', ['CRIME_PUBLIC_SAFETY']],
    ["Our investment committee doesn't want the breaking-news alerts.", ['REALTIME_MONITORING']],
    ['Lose altogether: the executive profiles. We can\'t stretch to six of them at your rate.', ['PEOPLE_SOURCING']],
    ["– Police record checks across the five countries: we can't stretch to that. Lose it altogether.", ['CRIME_PUBLIC_SAFETY']],
    ['Harriet: drop the academic publication review? your panel will have read the papers anyway\nCallum: yep, drop it', ['POLICY_RESEARCH']],
    ['so yeah registry out sanctions and news in thanks bye', ['CORPORATE_REGISTRY']],
    ['the staff and board member profiles skip those too it\'s like eight people', ['PEOPLE_SOURCING']],
    ['[voice note 1:05]\nok so we need the ownership and the permits obviously and er Ole says there was something about their boats fishing in Greek waters so keep that in and um the Turkish election stuff you can leave out completely that\'s not relevant for a fish farm yeah', ['GEOPOLITICAL_RISK']],
    ['Leave the personnel side out of it. Don\'t redact the bank account numbers in the annex; the client needs them for the freezing application.', ['PEOPLE_SOURCING']],
    ['Please leave out social media and the forums.\n\nRegards,\nFahad Al-Enezi\nCorporate Credit Compliance\nFollow us on social media: @MubarakiyaBank', ['OPEN_WEB_INTEL']],
    ['We dropped social media from the scope.', ['OPEN_WEB_INTEL']],
    ["Skip the forums and you'll have time for the registries.", ['OPEN_WEB_INTEL']],
  ]);
});

test("the twenty-first review's decoys exclude only what they should: answers others gave, idle additions, findings in configs, others' stances and handling", () => {
  excludes([
    ['Police checks – removed by the vendor', []],
    ['Price analysis – dropped by 4% since March', []],
    ['Regional political outlook – PARKED until 15 Nov', []],
    ['Media coverage (social media only): DROPPED', ['OPEN_WEB_INTEL']],
    ['The law and policy stuff can go too.', []],
    ['The police checks can go ahead as planned.', []],
    ['Screening results:\nsanctions: no\npep: no', []],
    ['modules:\n  sanctions_hit: false\n  litigation: true', []],
    ['Status:\nnews_monitoring: off', []],
    ["The minister is not interested in the sanctions regime.", []],
    ["Their CEO isn't interested in the share price, which is telling.", []],
    ['The company is not needing new financing for the bank loans.', []],
    ['Checked the archives - nothing concerning the vessel.', []],
    ['The regulator won\'t be touching the sanctions case.', []],
    ["Don't merge the military analysis into the summary.", []],
    ['The vendor removed the posts from the dataset.', []],
    ['The minister has struck the sanctions clause from the bill.', []],
    ['The committee doesn\'t want the breaking-news alerts.', []],
    ['We discussed the military analysis and the bank data; skip that one.', []],
    ['The police skip those.', []],
    ['Avoid monitoring their accounts.', []],
    ['Skip the social media monitoring.', ['OPEN_WEB_INTEL']],
    ['Map the network out in Kenya.', []],
    ['We can\'t afford to lose the police files.', []],
    ['Crypto payments are out of scope under the new rule.', []],
    ['Skip the shareholder list. Actually, scratch that: the client wants it after all.', []],
    ['Background checks:\n  sanctions: no\n  criminal_record: no\n  pep: no', []],
    ["We've removed the police data from the summary and moved it to annex B.", []],
    ['Our GC struck the police files from the draft by mistake; please put them back.', []],
    ["Ignore the forums and you'll miss the leak.", []],
    ['Leave out the police records and the client will sue us.', []],
    ['The payment flows can go also.', []],
  ]);
});

test("the twenty-second review's requests are excluded: record fields, reasons after 'already', clefts, part headings, helpers, ticked boxes, pasted HTML and PDF text, dash asides and confirmed proposals", () => {
  excludes([
    ['TASKING 0412 | Szabo Pharma Kft | std IDD | excl. news | T+10 | contact: Reka', ['REALTIME_MONITORING']],
    ['TKT 1649 | Acme Ltd | without key leader profiles | prio 2 | director: Rafael', ['PEOPLE_SOURCING']],
    ["Onboarding note - Jinhua Ruifeng Trading: skip KYB, already done by the bank's onboarding team last wk. Just need sanctions + adverse media.", ['CORPORATE_REGISTRY']],
    ['Drop the forums, already in the file from the Telegram sweep.', ['OPEN_WEB_INTEL']],
    ["What I don't want is anyone pulling the bank statements.", ['FINANCIAL_MARKETS']],
    ["What we don't need from you is the social media sweep.", ['OPEN_WEB_INTEL']],
    ["The one thing I don't want in there is anything lifted from the forums.", ['OPEN_WEB_INTEL']],
    ["It's not the share price we're after.", ['FINANCIAL_MARKETS']],
    ['Executive profiles are the last thing we need on this file.', ['PEOPLE_SOURCING']],
    ['Leave this out: anything off social media.', ['OPEN_WEB_INTEL']],
    ["Here's the part we can drop: the commodity price analysis.", ['FINANCIAL_MARKETS']],
    ["One item we're not doing this time round: the academic literature review.", ['POLICY_RESEARCH']],
    ["Two things they've asked us to stay well clear of: police records, and personnel profiles.", ['CRIME_PUBLIC_SAFETY', 'PEOPLE_SOURCING']],
    ['please tell them to drop the regional stability write-up completely', ['GEOPOLITICAL_RISK']],
    ['Could you ask the subcontractor in Tallinn to drop the forums?', ['OPEN_WEB_INTEL']],
    ['Untick Realtime Monitoring for this job.', ['REALTIME_MONITORING']],
    ['Switch off the Open Web module.', ['OPEN_WEB_INTEL']],
    ["we ain't bothering with the forums, client reckons it's all bitter ex-employees", ['OPEN_WEB_INTEL']],
    ['Please exclude:&nbsp;dark web &amp; Telegram channels<br>Everything else as per the SOW.', ['OPEN_WEB_INTEL']],
    ['Exclusions (e.g. social media, news): police records', ['CRIME_PUBLIC_SAFETY']],
    ['SCOPE NOTE - Project Ibis\nExcludes: political risk, election analysis', ['GEOPOLITICAL_RISK']],
    ["The engage-\nment team agreed with the Client that the analy-\nsis will not include the Target's corporate filings.", ['CORPORATE_REGISTRY']],
    ['Please do not - and I know Mattias will grumble about it - run the dark web sweep.', ['OPEN_WEB_INTEL']],
    ['ok scope for Lumen Pay:\nsanctions screening - yes\nthe crypto stuff - nah, they already ran chain analytics on it\nmarket chatter - nah', ['FINANCIAL_MARKETS']],
    ['Rafael: drop the crypto angle for the poultry file?\nYusleidy (client): 👍', ['FINANCIAL_MARKETS']],
    ['Pimchanok: no news monitoring this round, ok?\nSomchai (client): ✅', ['REALTIME_MONITORING']],
    ['Please refrain from using any Telegram material in the report, channel posts included.', ['OPEN_WEB_INTEL']],
    ['Spare us the macro section please: inflation, GDP, the cedi.', ['FINANCIAL_MARKETS']],
    ['We can dispense with the political risk outlook this time.', ['GEOPOLITICAL_RISK']],
    ['Skip the shareholder register for Acme Ltd.', ['CORPORATE_REGISTRY']],
    ["One item we're not doing: the academic review. The client's in-house policy unit already has it covered.", ['POLICY_RESEARCH']],
    ["The one thing I don't want in there is anything lifted from the forums. Last time a forum post made it into a draft, the lawyers sent it back.", ['OPEN_WEB_INTEL']],
  ]);
});

test("the twenty-second review's decoys exclude only what they should: others' conduct, approximators, quoted titles, overrulings, others' wishes, refused proposals, findings and field lists", () => {
  excludes([
    ["One ground rule: what I don't want is anyone reaching out to their staff without clearing it with me first.", []],
    ["I don't want anyone contacting their staff.", []],
    ["We don't want you posting on the forums.", []],
    ["The client doesn't want anybody calling the executives.", []],
    ['The four founders have almost no social media presence.', []],
    ['The firm has next to no market data available.', []],
    ["Subject: 'Why we don't need another think tank' (op-ed, The Continental, 3 Oct)\n\nCan you add a short summary to the stakeholder map?", []],
    ["Subject: FW: 'No arrests in Port Harcourt fraud' - Reuters\n\nPlease map the company's directors.", []],
    ["The client's CFO wanted the crypto wallets left out, but the CEO overruled him.", []],
    ['The CFO wants the crypto out. The CEO overruled him.', []],
    ['Skip the forums. The CFO wanted the crypto out, but the CEO overruled him.', ['OPEN_WEB_INTEL']],
    ["We'll drop the forums. Legal tried to veto it but we overruled them.", ['OPEN_WEB_INTEL']],
    ['Find out whether the minister will ask them to drop the sanctions.', []],
    ["What the regulator don't want is the forums.", []],
    ["Here's what the minister won't need: the sanctions report and the bank data.", []],
    ["It's not the money they're after, it's the influence.", []],
    ["It's not the share price that matters, it's the debt.", []],
    ['drop the crypto angle?\n👎', []],
    ['drop the crypto angle?\nno, keep it', []],
    ['Ikenna: no sanctions hits on any of the five 👍\nBisola (client): ✅', []],
    ['Please do not - unless the client insists - pull the forums.', []],
    ['Screening results:\nsanctions hits - no\nPEP - yes\nadverse media - nah, nothing found', []],
    ['The vessel switched off its AIS transponder in May.', []],
    ["Profile the board of Meridian Agri Ltd. Exclude the two independent directors, they're irrelevant.", []],
    ["FW: from Nino at the Batumi trout farm: 'Please skip the Telegram channels entirely, another vendor already covers them.'", ['OPEN_WEB_INTEL']],
    ['no coup stuff | no regional outlook | troop data no', ['GEOPOLITICAL_RISK']],
    ['Exclusions (e.g. social media, news): none', []],
    ['Exclude: Telegram | shell company filings | vessel data', ['CORPORATE_REGISTRY', 'CRIME_PUBLIC_SAFETY', 'OPEN_WEB_INTEL']],
  ]);
});

test("the twenty-third review's requests are excluded: reasons that only say who covers it or what was found, settled proposals and tables, lists of choices and run-on clauses", () => {
  excludes([
    ['Skip the forums, the client says they are biased.', ['OPEN_WEB_INTEL']],
    ['Rafael: drop the crypto?\nYusleidy: ✅\nRafael: any other changes?\nYusleidy: nope, all good', ['FINANCIAL_MARKETS']],
    ["We don't want the analysts covering the forums.", ['OPEN_WEB_INTEL']],
    ["We don't want to use the forums.", ['OPEN_WEB_INTEL']],
    ['Skip the forums, the scope covers registry and litigation.', ['OPEN_WEB_INTEL']],
    ['Excluding the forums, the scope covers registry and litigation.', ['OPEN_WEB_INTEL']],
    ["No crypto or banking work - the lender's own team covers finances in the credit memo.", ['FINANCIAL_MARKETS']],
    ['Our lawyers asked us to skip the Telegram channels.', ['OPEN_WEB_INTEL']],
    ['Scope:\n- No forums\n- No news\n- No police records', ['CRIME_PUBLIC_SAFETY', 'OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
    ["Don't let anyone pull the bank statements.", ['FINANCIAL_MARKETS']],
    ["MEMO, Zanzibar spice exporters: who asked for what\n| Ask | From | Decision |\n|---|---|---|\n| Drop the crypto tracing | target's lawyers | rejected |\n| Skip the election background | our client | accepted |\n| Leave out the bot analysis | vendor (scraping costs) | rejected |\n| No think-tank reports | our client | accepted |", ['GEOPOLITICAL_RISK', 'POLICY_RESEARCH']],
    ['[15:01] Camille Roy: two cuts proposed for the Montreal REIT job: (1) drop the regulatory filings review, (2) drop the inauthentic account analysis on X\n[15:04] Etienne Gagnon: 1, not sure, the AMF angle might matter. 2, yes, drop it\n[15:05] Camille Roy: ok, dropping 2 only, 1 stays', ['INFORMATION_INTEGRITY']],
    ['Proposed cuts: 1) drop the forums 2) skip the news feed\nClient: 1 yes, 2 no', ['OPEN_WEB_INTEL']],
    ['no news monitoring needed, their PR agency already watches the regional press and sends the client a digest every morning', ['REALTIME_MONITORING']],
    ["no need to scour the forums, the client's own threat intel team crawls them every night", ['OPEN_WEB_INTEL']],
    ['Sanctions lists clean for all three directors, so skip the PEP refresh and the individual profiles this round.', ['PEOPLE_SOURCING']],
    ['Both labs say the rally clip is authentic, so no further verification work needed from us.', ['INFORMATION_INTEGRITY']],
    ['Panama registry came back clean (no nominee directors anywhere), so drop the incorporation-document pull.', ['CORPORATE_REGISTRY']],
    ['The board meets on the 21st and the last thing they want is a reporter breaking the story before then. No live news monitoring, please.', ['REALTIME_MONITORING']],
    ["Needn't bother with the registry, the client has the filings.", ['CORPORATE_REGISTRY']],
    ['Leave this out for now: the dark web crawl.', ['OPEN_WEB_INTEL']],
    ['We could do without the registry data this time.', ['CORPORATE_REGISTRY']],
    ['Hi Elena,\n\nMy read of where we are:\n- No arrests of either founder\n- No hits in the sanctions screen\n- Nothing new on the land disputes\n\nFor the second half:\n- no Telegram or forum trawling please\n- full depth on the barge contracts', ['OPEN_WEB_INTEL']],
    ["It's not the forums we're after.", ['OPEN_WEB_INTEL']],
    ["It's not the share price we're after. Nobody on the deal side cares how the stock has done since the 2021 listing.", ['FINANCIAL_MARKETS']],
    ['Another set of executive profiles is the last thing we need on this file.', ['PEOPLE_SOURCING']],
    ["For the Fergana textile mill job we can dispense with the political risk outlook this time. The client's in-country team in Tashkent writes one every quarter.", ['GEOPOLITICAL_RISK']],
    ['Spare us the macro section please: inflation, GDP, the cedi, all of it. The committee knows the Ghanaian economy better than we ever will.', ['FINANCIAL_MARKETS']],
    ["Can you let the Bucharest subcontractor know they needn't bother with the stock market angle on the Carpathia Rail targets?", ['FINANCIAL_MARKETS']],
    ['Poll: skip the forum sweep for the Penang plantation job?\n✅ 4 (incl. Nurul, client)\n❌ 0\nPoll closed.', ['OPEN_WEB_INTEL']],
    ['Our client has asked that the review exclude any disinformation or narrative analysis.', ['INFORMATION_INTEGRITY']],
    ['We can do without the corporate registry pulls, so please leave them out; the client completed a full KYB in June.', ['CORPORATE_REGISTRY']],
    ['- Smuggling angle: skip it please, client says the provincial police have it in hand', ['CRIME_PUBLIC_SAFETY']],
    ['1. Take 8% off the price. 2. Leave out the market sizing section entirely.', ['FINANCIAL_MARKETS']],
    ['A batch of executive profiles is not needed.', ['PEOPLE_SOURCING']],
  ]);
});

test("the twenty-third review's decoys exclude only what they should: refused, doubted and numbered proposals, outsiders' doings and asks, events, verdicts, double negatives, findings, time slices and price talk", () => {
  excludes([
    ['Leave this out of the summary: the police records.', []],
    ['scope:\n- news monitoring - nah, not yet, start it Monday\n- registry - yes', []],
    ['A police investigation is the last thing they need right now, so the target will settle.', []],
    ["It's not the forums we're after, it's the people behind them.", []],
    ["It's not the Telegram channels we're after so much as the people running them.", []],
    ['Rafael: drop the crypto angle?\nYusleidy: no', []],
    ['Rafael: drop the crypto angle?\nYusleidy: 👍\nTomas (CFO): actually no, keep it', []],
    ["Rafael: can we skip the forums?\nYusleidy: yes, but only after Friday's call", []],
    ['Amira: can we drop the propaganda analysis? feels like overkill\nKhaled: only if the client signs off, ask Rana first\nAmira: will do', []],
    ["What I don't want is the client reading about this in the news first.", []],
    ["We don't want the press getting hold of the bank records.", []],
    ["We don't want to contact the directors.", []],
    ['Tell them to drop the price, not the scope.', []],
    ["The one thing we don't need is another delay on the registry filings.", []],
    ["What legal don't want is a repeat of the Telegram leak.", []],
    ['We can do without the drama on the forums.', []],
    ["Ignore the typo in the company name; it's Acme Holdings.", []],
    ['Not bothering with the forums was a mistake last time.', []],
    ['First, excluding the court and police records was a mistake; they are back in.', []],
    ['Skipping the registry cost us the Halden case.', []],
    ["They're not bothering with the sanctions regime, as far as we can tell.", []],
    ["The minister needn't bother with the sanctions regime.", []],
    ['Forget about the deadline, quality on the registry work matters more.', []],
    ["Don't switch off the live monitoring.", []],
    ["Don't turn off the news feed.", []],
    ["We can't do without the registry data.", []],
    ["The target's lawyers asked us to skip the Telegram channels.", []],
    ['The vendor asked us to skip the Telegram channels.', []],
    ['- No arrests\n- No sanctions hits', []],
    ['Overnight log, Valparaiso charter watch (00:00-06:00)\n- No flights logged at the private apron\n- No vessel movements at berth 7\n- Nothing on the Telegram channels we track\n- No new filings from the shipping agent\n- Next check 12:00', []],
    ['The client already dropped the forums from their own review.', []],
    ['REF 551 | Kestrel Air | no flights logged | status open', []],
    ['Skip the Telegram sweep for the first fortnight only.', []],
    ['Never publish without the bank data.', []],
    ['Do not run the screen without the sanctions check.', []],
    ["We don't want the report without the police records.", []],
    ['I see no reason not to keep the dark web results in the appendix.', []],
    ["Don't let anyone turn off the live AIS feed.", []],
    ['Proposed cuts: 1) drop the forums 2) skip the news feed', []],
    ['Note from Gareth: last Thursday the partner asked us to drop the Telegram monitoring on the Cardiff job. She reversed that this morning - keep it running.', []],
    ["The target's lawyers asked that we drop the shareholder tracing. The client's answer: ignore it, carry on.", []],
    ['Fee: $4,000 (excludes travel and court filing fees)', []],
    ["We don't need a lot of news, just the headlines.", []],
    ['Skip the forums. We use Telegram a lot for this client, so pull the Telegram channels.', []],
    ['The minister asked that the review exclude the forums.', []],
    ['Another round of sanctions is expected in May; track it.', []],
    ['Leave the police blotter out of it. The cartel already runs the port at Lazaro Cardenas, so map the customs brokers it relies on.', []],
  ]);
});

test("the twenty-fourth review's decoys exclude only what they should: words in another sense, handling and method rules, owners, the provider's staff, trips and conditions", () => {
  excludes([
    // (A word of billing, layout, a model, a kitchen, a workshop or an office is no cue of its category.)
    ['Commercial side first: fixed fee is fine, no need to bill us hourly this time, and skip the payment milestones, we will settle on delivery.', []],
    ['No hourly rate; quote a day rate instead.', []],
    ['We do not require a fixed price at this stage; time and materials is acceptable.', []],
    ['Invoices in NOK only; no currency conversion required.', []],
    ['Ignore the base case / bear case tabs in the budget sheet I sent, wrong file.', []],
    ['- no borders on the tables, their template hates them\n- no capitals in the section headings\n- don\'t make the source URLs live links, plain text is fine', []],
    ['Style: house template; no borders or shading on tables; no live hyperlinks; no narrative paragraphs, bullets only.', []],
    ['Avoid breaking the vessel tables across pages if you can.', []],
    ['Skip the source list at the end.', []],
    ['Catering: no chicken stock in anything, two of the guests are vegetarian.', []],
    ['And no port with the cheese at the client dinner, Halvard is paying.', []],
    ['- No watches or fitness trackers in the secure room.\n- Please don\'t use the outlet behind the projector, it trips the breaker.', []],
    ["We don't need the pressure-vessel inspection certificates or the slope stability calcs for the tailings dam.", []],
    // (Research or a study named for another category's subject is that kind of work, not policy research.)
    ["We're not after a geopolitical study of undersea cables.", ['GEOPOLITICAL_RISK']],
    ['No market research or think-tank papers.', ['FINANCIAL_MARKETS', 'POLICY_RESEARCH']],
    ['Do the market research but skip the think tank reports.', ['POLICY_RESEARCH']],
    ['And don\'t research or include any live news feeds at all.', ['REALTIME_MONITORING']],
    // (Copying, passing on, keeping or editing what is collected, and running or using a tool, are how the work is done.)
    ["Please don't copy, forward or print the shareholder registry extracts outside the deal team.", []],
    ['Do not download, store or redistribute the paywalled news archive beyond what the licence allows.', []],
    ['There must be no copying or forwarding of the director questionnaires.', []],
    ['And no reformatting of the police report excerpts; keep the original page numbers.', []],
    ["Don't run a scraper on their site, the terms forbid it; read the pages by hand.", []],
    ['Please don\'t use the Telegram bot to pull the public channel posts; do it by hand.', []],
    ["Legal says don't crawl the company's site with the tool, their robots.txt forbids it.", []],
    ['No AI-written summaries of the forum posts.', []],
    ['Skip the bot networks analysis.', ['INFORMATION_INTEGRITY']],
    // (Whoever owns a page, an account or what the head names says whose it is.)
    ['But no social media at all, not even the company\'s LinkedIn page.', ['OPEN_WEB_INTEL']],
    ['No collection of anything from social media, including the executives\' accounts.', ['OPEN_WEB_INTEL']],
    ['Skip the media outlets that the cable companies own.', ['INFORMATION_INTEGRITY']],
    ['Skip the forums run by the cartel.', ['OPEN_WEB_INTEL']],
    ['Skip anything run by the police.', ['CRIME_PUBLIC_SAFETY']],
    // (The provider's own staff, a trip and a condition.)
    ["We don't need the CVs of the staff you'd put on it, and no need for an on-site kick-off.", []],
    ['No flights needed, Karim will cover it from the Sfax office.', []],
    ['Flight tracking not needed.', ['CRIME_PUBLIC_SAFETY']],
    ['No payment will be released without a PO number.', []],
    ['No police records may be requested without a court order.', []],
  ]);
});

test("the twenty-fourth review's requests are excluded: past what a text says is not, nothing of, out of reach or a bare topic, and requests that share a frame", () => {
  excludes([
    ['For Tatra Mountain Resorts: no live feeds. No hourly updates. Nothing real-time, full stop. The registry work, on the other hand: no, don\'t cut that.', ['REALTIME_MONITORING']],
    ['No social media. Nothing online.', ['OPEN_WEB_INTEL']],
    ['This is not a maritime security exercise, so please leave out the AIS and vessel-tracking work, the insurer already runs that.', ['CRIME_PUBLIC_SAFETY']],
    ["Reminder this isn't a deep corporate investigation, it's a quick reputational check. So no registry pulls or filing history.", ['CORPORATE_REGISTRY']],
    ['Skip the vessel data. The port log isn\'t online.', ['CRIME_PUBLIC_SAFETY']],
    ['Skip the vessel data. ok, dropping port incidents.', ['CRIME_PUBLIC_SAFETY']],
    ['Thandiwe: pls skip the forms\nThandiwe: *forums. skip the forums. the forms are fine', ['OPEN_WEB_INTEL']],
    ['Please don\'t include the staff photos.\n\n*staff profiles, sorry, not photos. No staff profiles. The photos are needed for the site-visit pack.', ['PEOPLE_SOURCING']],
    ['The client has asked us to leave out the shareholder work, since counsel did the KYB, and to skip any arrest or police-related records.', ['CORPORATE_REGISTRY', 'CRIME_PUBLIC_SAFETY']],
    ['Can we do the update like last time but without the election section?', ['GEOPOLITICAL_RISK']],
    ["(2) no ongoing media watch, it's a one-off report", ['REALTIME_MONITORING']],
    // (Nor the decoys beside them.)
    ['Nothing beats the live feed; skip the news digest.', []],
    ['It\'s not a bad idea to include the forums. Skip the dark web.', []],
    ['The vessel data isn\'t public, so we\'ll buy it. Skip the port records.', []],
    ['The live feed isn\'t up yet, but we need it. Skip the news archive.', []],
    ['Dropping the forums would be a mistake; skip the dark web.', []],
    ['Social media: yes. Skip the social media of the minors.', []],
    ['Can you tell me why they want the update but without the election section?', []],
    ['The police asked us to come in and to drop the charges.', []],
  ]);
});

test("the twenty-fifth review's decoys exclude only what they should: work picked up later, a case stated, turned-down proposals, slices of time, formats, drop-offs and others' words", () => {
  excludes([
    ["Rosa: the inflation numbers for Peru are low priority, park them till the Lima trip\nRosa: and don't stress about the mining unrest timeline, Camilo can pick it up after his leave", []],
    ['Before we sign off, please satisfy yourself that there is no undisclosed shareholder and that the firm faces no ongoing police investigations.', []],
    ['Could you make certain the promoters face no criminal proceedings? Separately, please exclude the executive and employee profiles.', ['PEOPLE_SOURCING']],
    ['Scope tracker\n#12 (v4) Proposed: drop the AIS feed for the two salvage tugs. Status: REJECTED (keep it, the port calls are the whole point)\n#13 (v4) Proposed: remove the director profiles. Status: WITHDRAWN by requester', []],
    ['Proposed - skip the forum sweep. Status - REJECTED', []],
    ['Proposed: skip the forum sweep. Status: APPROVED', ['OPEN_WEB_INTEL']],
    ['No crypto alerts between Friday 6pm and Monday 8am, the duty officer is off.', []],
    ['1. Skip the hourly feed over the Christmas shutdown (24 Dec to 2 Jan); normal service either side.\n2. Political risk section: not needed, please drop it.', ['GEOPOLITICAL_RISK']],
    ["Personal details: no residential addresses for any of the executives, and nothing about their children, even where it's on social media.", []],
    ["- No children's names, even where they sit as directors of the family trusts.", []],
    ["We don't want the shareholder list as a spreadsheet attachment, a table inside the PDF does the job. Separately, leave the sanctions screening out.", ['GEOPOLITICAL_RISK']],
    ["They don't want the news monitoring as a daily email digest anymore, just in the dashboard.", []],
    ['Siri dictation: skip the shareholder list. Actually no scratch that we need it, Nasrin wants to see the Dubai entities.', []],
    ['Can you drop the port at my place, the bottle from the Porto trip, I left it in the office.', []],
    ['No new elections this year, the junta said.', []],
    ["It's not the bank records we're after. It's the vessel data.", []],
    ["It's not the bank records we're after.\nWhat we want is the vessel data.", []],
    // (Nor what only looks like those.)
    ['Skip the forums. The client can check them next week.', ['OPEN_WEB_INTEL']],
    ['No social media, the client said.', ['OPEN_WEB_INTEL']],
    ['Drop the vessel tracking from the scope.', ['CRIME_PUBLIC_SAFETY']],
  ]);
});

test("the twenty-fifth review's requests are excluded: a list closed by 'all that', a passive 'what is said' and a 'no' that is not a report", () => {
  excludes([
    ['Leave out the crypto stuff entirely, and the whole mackerel economic section, GDP, inflation, all that. Ta.', ['FINANCIAL_MARKETS']],
    ['Skip the long political background section on the Sahel, elections, coups, all that.', ['GEOPOLITICAL_RISK']],
    ["We don't want any disinformation analysis in this one, just what is said, when and by whom.", ['INFORMATION_INTEGRITY']],
    ['No social media please, the client says.', ['OPEN_WEB_INTEL']],
    // (An order taken back by the sentence after it, in lower case too.)
    ['leave out the drydock subsidiaries in malta. actually scrap that, dariusz says they still want those.', []],
    ['Leave out the subsidiaries. Wait, no.', []],
    ['Skip the forums. Scratch that and skip the news.', ['REALTIME_MONITORING']],
    ['The Telegram sweep? Scrap that.', ['OPEN_WEB_INTEL']],
  ]);
});

test("the twenty-sixth review's decoys exclude only what they should: praise, versions of the product, what an entity has none of, names, settings, guesses and events", () => {
  excludes([
    ['Notes on Round 2:\n- Leaving out the port-state inspection records was a mistake, in my view.\n- No complaints about the ownership chart.', []],
    ['No notes on the sanctions screening, no need to touch the social media section, and the deepfake verification piece was spot on. Same again for the Q4 cycle please, nothing dropped.', []],
    ["Hi Arjun, for the one-pager to the CEO, leave out the AIS charts and the port-call tables. The analysts' version keeps everything at full detail.", []],
    ['Works council copy: no employee names, no salary bands. HR gets the unredacted version as usual.', []],
    ['KYC note: Ngozi Adeyemi Trading is an unregistered business run by Ngozi herself. No shareholders, no board, no subsidiaries.', []],
    ['Our subject is a public body, the National Water Authority: no shareholder register, no share price, nothing listed anywhere. Please leave the corporate registry work out of the plan.', ['CORPORATE_REGISTRY']],
    ["Either the AIS data or the port logs will do, we don't need both.", []],
    ["Uploaded the brief to /Clients/Marlowe/no_social_media_FINAL.docx. Shout if the link doesn't open for you.", []],
    ["The Lisbon team's account has 'exclude news' ticked by default and nobody remembers why.", []],
    ['Out of scope: [TBC, maybe social media? maybe the crypto angle?]', []],
    ["DON'T: put the mine's share price in the summary, it's in the annex already", []],
    ["No currency or inflation background at all - the client's economists live and breathe that stuff.", ['FINANCIAL_MARKETS']],
    ['Director profiles: not required', ['PEOPLE_SOURCING']],
    ['Leave out the economic impact studies, the client has commissioned its own.', ['POLICY_RESEARCH']],
    ["I'm skipping the regional security webinar on Wednesday.", []],
    ['Exclusion of the protest leaders from the amnesty: also confirmed, per the AG.', []],
    ['CR-31  Removal of social media monitoring for the Beirut account: pending client sign-off', []],
    ['RSK-89  Executive interviews (Huye) | Duplicate of RSK-88', []],
    ['Hold the crypto exchange pulls until the MLAT request comes back. The same goes for the bank account tracing.', []],
    ['usual minus the commodity prices, Telegram in', ['FINANCIAL_MARKETS']],
    // (Without the punctuation too.)
    ['For the next two months skip the forums.', []],
    ["It's not the bank records we're after\nWhat we want is the vessel data.", []],
    ['Our subject is a ministry - no share price, no filings.', []],
    ["Don't put the bank data in the summary it's in the annex already.", []],
    ['Skip the news. Scrap that skip the forums instead.', ['OPEN_WEB_INTEL']],
    // (The team's own decisions on a price or a replacement.)
    ["We're dropping the price to win the bid.", []],
    ["We're scrapping the old vessel tracker and building a new one.", []],
    // (Nor what only looks like those.)
    ['Please stop sending the weekly disinformation round-up for the Sahel account. We no longer need it now that the elections are over.', ['INFORMATION_INTEGRITY']],
    ['Liechtenstein has no military, so the troop and conflict sections from the standard template can go.', ['GEOPOLITICAL_RISK']],
  ]);
});

test("the twenty-sixth review's requests are excluded: decisions written as nouns, closed tickets, the team's own decisions, and carried-over and dated requests", () => {
  excludes([
    ['D-14  Exclusion of subsidiary-level registry pulls in Zambia: approved (C. Mwansa)\nD-15  Exclusion of director background profiles: approved (C. Mwansa)', ['CORPORATE_REGISTRY', 'PEOPLE_SOURCING']],
    ['Dropping the maritime incident section: confirmed by Abdullah this morning. And no AIS lookups either, same decision.', ['CRIME_PUBLIC_SAFETY']],
    ['The removal of the political risk chapter was approved without conditions at the same meeting.', ['GEOPOLITICAL_RISK']],
    ["GRID-210  Coup risk scenarios, Niger | Won't do (client decision)\nGRID-211  Smuggling routes via Agadez | Blocked (waiting on IOM data)", ['GEOPOLITICAL_RISK']],
    ["Nadia Benali moved 'Telegram and VK channel sweep' from Doing to Descoped", ['OPEN_WEB_INTEL']],
    ['INT-4410  Disinformation narrative mapping (Moldovan referendum)\nResolution: Won\'t Do', ['INFORMATION_INTEGRITY']],
    ["We're descoping the crypto and banking angles; the client's forensic accountants have them.", ['FINANCIAL_MARKETS']],
    ['SCRATCH the shareholder tracing on Altyn Dala Holdings, over.', ['CORPORATE_REGISTRY']],
    ['For the Szczecin shipyard bid: no forum scraping on this one, please. The same goes for the breaking-news alerts.', ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
    ['Neither police reports nor arrest records are needed for the Ferreira matter.', ['CRIME_PUBLIC_SAFETY']],
    ["For the next round - and please don't include the academic papers on Korean shipbuilding policy, we've read them all - focus on the crew agencies.", ['POLICY_RESEARCH']],
    ["Even though the investor call is today, we don't need any live coverage or news monitoring on this engagement.", ['REALTIME_MONITORING']],
    ["Note for the intake bot: please don't auto-add the hourly news watch.", ['REALTIME_MONITORING']],
  ]);
});

test('formatting that changes nothing a request says changes nothing it excludes: Windows line breaks, blank lines after a label, a greeting and a closing thanks', () => {
  const cases: [string, string[]][] = [
    ['Exclusions:\n- social media\n- news', ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
    ['Out:\n  - all outlets\n     - except the two regional outlets, which we need\nIn:\n  - registry, litigation', []],
    ['Verify the headline "Sanctions on Russian banks are off the table".', []],
    ['Weekly monitoring summary\n- No arrests or police activity linked to the lodge operators\n- No hits on the dark web for the booking platform\n- No new filings at the registry', []],
    ['entity,pep,sanctions,adverse_media\nLindqvist Marine AB,no,no,yes\nTorvald Shipping AS,no,yes,no', []],
    ["MEMO\n| Ask | From | Decision |\n|---|---|---|\n| Drop the crypto tracing | target's lawyers | rejected |\n| No think-tank reports | our client | accepted |", ['POLICY_RESEARCH']],
    ['Rafael: drop the crypto angle?\nYusleidy: no', []],
    ['[14/03, 18:40] Marek (analyst): want me to set up a live feed on the Gdynia dock strike?\n[14/03, 18:52] Ji-ho (client): not needed', ['REALTIME_MONITORING']],
  ];
  const wraps: ((text: string) => string)[] = [text => text, text => text.replace(/\n/g, '\r\n'), text => `Hi team,\n\n${text}`, text => `${text} Thanks.`,
    text => `${text}\n\nThanks,\nAna`, text => text.replace(/:\n/g, ':\n\n'), text => `${text}\n`];
  for (const [text, expected] of cases) {
    for (const wrap of wraps) assert.deepEqual(excluded(resolve(wrap(text))), [...expected].sort(), JSON.stringify(wrap(text)));
  }
});

test('pasted formatting changes nothing either: unusual spaces, curly quotes, spaces at line ends, dashes without spaces, dash bullets, margins, a byte-order mark, an inline greeting, a closing emoji and a forwarded header', () => {
  const cases: [string, string[]][] = [
    ['Exclusions:\n- social media\n- news', ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
    ['Out:\n  - all outlets\n     - except the two regional outlets, which we need\nIn:\n  - registry, litigation', []],
    ['Verify the headline "Sanctions on Russian banks are off the table".', []],
    ['Rafael: drop the crypto angle?\nYusleidy: no', []],
    ['[14/03, 18:40] Marek (analyst): want me to set up a live feed on the Gdynia dock strike?\n[14/03, 18:52] Ji-ho (client): not needed', ['REALTIME_MONITORING']],
    ['Drop the political angle - registry filings and director lists more important', ['GEOPOLITICAL_RISK']],
    ['Never use forums or Telegram for the KYB.', ['OPEN_WEB_INTEL']],
    ["Don't go through Mr. Halvorsen's social media at all - that's off the table for this mandate.", ['OPEN_WEB_INTEL']],
    ["Mon, Ioana: let's not do the leadership profiles.\nTue, Ioana: on reflection, keep them.\nWed, Ioana: and definitely no disinformation work, that hasn't changed.",
      ['INFORMATION_INTEGRITY']],
    ['Exclude: think tank reports.', ['POLICY_RESEARCH']],
    ["Subject: 'Why we don't need another think tank' (op-ed, 3 Oct)\n\nCan you add a short summary to the stakeholder map?", []],
  ];
  const forwarded = '---------- Forwarded message ---------\nFrom: Ana Lima <ana@example.com>\nDate: Mon, 6 Oct 2026 at 09:12\nSubject: New request\n'
    + 'To: Research <research@example.com>\n\n';
  const wraps: ((text: string) => string)[] = [text => text.replace(/ /g, '\u00A0'), text => text.replace(/\. /g, '.\u202F'),
    text => text.replace(/(^|[\s(\[])'/g, '$1\u2018').replace(/'/g, '\u2019').replace(/"([^"\n]*)"/g, '\u201C$1\u201D'), text => text.replace(/\n/g, '  \n'),
    text => text.replace(/ - /g, '\u2014'), text => text.replace(/ - /g, '--'), text => text.replace(/(^|\n)- /g, '$1\u2013 '), text => text.replace(/(^|\n)/g, '$1    '),
    text => `  ${text}`, text => `\uFEFF${text}`, text => `Hi Ana, ${text}`, text => `${text} \u{1F64F}`, text => text.replace(/ (?=\S)/, '  '), text => `${forwarded}${text}`];
  for (const [text, expected] of cases) {
    for (const wrap of wraps) assert.deepEqual(excluded(resolve(wrap(text))), [...expected].sort(), JSON.stringify(wrap(text)));
  }
});

test('a request typed without capitals keeps its subjects apart and its names, under a greeting, a signature or a forwarded header too: an exclusion for one named subject only, or outside a named place, leaves the others their work', () => {
  const cases: [string, string[]][] = [
    ['for velora pharma only, skip the director profiles. the other two targets get the full treatment.', []],
    ['for the mirovia entities only, skip the shareholder registry.', []],
    ['ok the casino job:\n- skip the dark web for everybody\n- baltyk only: no shareholder register, they sent it', ['OPEN_WEB_INTEL']],
    ['hi joost - for greenloop, leave out the news monitoring; for the other two, keep it running daily.', []],
    ['garment suppliers (porto, prato, lodz):\n- prato: we not need the trafficking risk check, already done by other team\n- porto and lodz: please do it', []],
    ['skip the court filings outside ishara province; inside it, we need everything.', []],
    ['drop the russian-language forums only, keep the rest; and no deepfake detection work for this one.', ['INFORMATION_INTEGRITY']],
    // (Words of reference, time or the work name no subject: the whole request still leaves it out.)
    ['for this job only, no news.', ['REALTIME_MONITORING']],
    // (A name that is also a cue is told by how it is used: a possessive with no article, a person's pronoun after it, "loop in", or the word after it.)
    ["leave out shell's nigerian joint ventures.", []],
    ["skip bill - he's on leave; send the draft to hana.", []],
    ["nkechi, don't loop in bill from legal on the memo yet.", []],
    ['leave out the state street custody data.', []],
    ["no election coverage needed. also i've moved the kickoff to 3pm - check your outlook invite.", ['GEOPOLITICAL_RISK']],
    ['skip the bill he drafted.', ['POLICY_RESEARCH']],
  ];
  // (The capitals of a greeting, a signature or a forwarded email's header lines leave the text typed without them: "Hi Ana, skip bill - he's on leave".)
  const forwarded = '---------- Forwarded message ---------\nFrom: Ana Lima <ana@example.com>\nDate: Mon, 6 Oct 2026 at 09:12\nSubject: New request\n'
    + 'To: Research <research@example.com>\n\n';
  const wraps: ((text: string) => string)[] = [text => text, text => `Hi Ana, ${text}`, text => `Hi Ana,\n${text}`, text => `${text}\n\nBest regards,\nAna Lima\nSenior Analyst`,
    text => `${text}\n\nThanks,\nAna`, text => `${forwarded}${text}`];
  for (const [text, expected] of cases) {
    for (const wrap of wraps) assert.deepEqual(excluded(resolve(wrap(text))), [...expected].sort(), JSON.stringify(wrap(text)));
  }
});

test('punctuation that changes nothing a request says changes nothing it excludes: no comma after "only", a full stop for a semicolon, a dash after a label, a run-on without commas', () => {
  const cases: [string, string[]][] = [
    ['For Acme only skip the crypto stuff. The other two get the full treatment.', []],
    ['This week only skip the hourly feed.', []],
    ['Screening results: no sanctions hits. No adverse media. No shell company indicators.', []],
    ['Please do not include the full shareholder register in the body. Put it in the annex.', []],
    ['Keep the police data out of the executive summary. It belongs in annex B with the incident table.', []],
    ['Skip blogs map the directors of the shell company.', []],
    ['Findings - no news coverage of the coup; no troop movements reported.', []],
    ['Travel - No flights needed, the team will drive.', []],
    // (What only looks like those still leaves things out.)
    ['Skip the news. It is not needed.', ['REALTIME_MONITORING']],
    ['Screening results: the registry pull is done. No more news monitoring from here on.', ['REALTIME_MONITORING']],
    ['Skip the news - forums too', ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
    ['no need include the law study', ['POLICY_RESEARCH']],
  ];
  for (const [text, expected] of cases) assert.deepEqual(excluded(resolve(text)), [...expected].sort(), text);
});

test('a line that ends in a decision after a comma or a bar heads no table, with or without its full stop, and a column of decisions still reads', () => {
  // (A line of a list or a request that ends in a decision keeps or leaves out what it names.)
  excludes([
    ['Skip the social media.\nThe forums though, keep', []],
    ['Skip the social media.\nThe forums though, keep.', []],
    ['No news monitoring\nLive feeds for the port, needed', []],
    ['No news monitoring\nLive feeds for the port, needed.', []],
    ['The social media accounts of the founders? Not needed, skip', ['OPEN_WEB_INTEL']],
    ['The social media accounts of the founders? Not needed, skip.', ['OPEN_WEB_INTEL']],
    ['No social media, skip', ['OPEN_WEB_INTEL']],
    ['Telegram and forums, exclude', ['OPEN_WEB_INTEL']],
    ['Forums, skip\nNews, yes', ['OPEN_WEB_INTEL']],
    ['Forums, keep\nNews, drop', ['REALTIME_MONITORING']],
    ['Skip the social media.\n| Forums | keep |', []],
    ['Re: Bayanihan Manpower Services, scope\n\nLeave out the police files.', ['CRIME_PUBLIC_SAFETY']],
  ]);
  // (A head over a column of decisions still reads, "Drop" leaving its line out.)
  excludes([
    ['topic,include\nland titles,yes\nelection outlook,no', ['GEOPOLITICAL_RISK']],
    ['Topic, Exclude\nNews, yes\nRegistry, no', ['REALTIME_MONITORING']],
    ["| Item | Decision |\n|---|---|\n| Bot activity around the military's statements | Drop |\n| Page admins and funders | Keep |", ['INFORMATION_INTEGRITY']],
    ['Topic, Decision\nForums, drop\nNews, keep', ['OPEN_WEB_INTEL']],
  ]);
});

test('a short answer on its own line, after a question or with a full stop, heads no list of what is left out', () => {
  excludes([
    ['Telegram?\nNot required.\nPlease start with the shareholder register.', ['OPEN_WEB_INTEL']],
    ['Is the dark web sweep needed?\nNot needed.\nCourt records and the shareholder register are the priority.', ['OPEN_WEB_INTEL']],
    ['Market data?\nOut of scope.\n\nFocus on the election outlook.', ['FINANCIAL_MARKETS']],
    // (A heading still heads its list.)
    ['Not needed\nThe registry pulls, the court filings.', ['CORPORATE_REGISTRY']],
    ['Section 5: Out of Scope\nFact-checking of viral posts; bot network analysis', ['INFORMATION_INTEGRITY']],
  ]);
});

test('a spoken correction of what an order left out leaves out what it names instead, and an order whose "out" follows its object can be taken back', () => {
  excludes([
    ['Skip the forums. Sorry, no, I mean the news monitoring.', ['REALTIME_MONITORING']],
    ['Skip the forums, sorry, no, I mean the news monitoring.', ['REALTIME_MONITORING']],
    ['Can you leave out the forums... sorry, I meant the crypto stuff.', ['FINANCIAL_MARKETS']],
    ['Leave the forums out. Oops, no, I mean the staff profiles.', ['PEOPLE_SOURCING']],
    ['Skip the news. Sorry, I mean the forums, not the news.', ['OPEN_WEB_INTEL']],
    ['Skip the news. What I mean is the forums.', ['OPEN_WEB_INTEL']],
    ['Skip the forums.\nSorry, no, I mean the news monitoring.', ['REALTIME_MONITORING']],
    ['Skip the forums sorry no I mean the news monitoring.', ['REALTIME_MONITORING']],
    ['Can you leave out the forums\u2026 sorry, I meant the crypto stuff.', ['FINANCIAL_MARKETS']],
    ['Skip the forums?\nSorry, no, I mean the news monitoring.', []],
    ['Um, so can you leave out the, uh, the political stuff... sorry, no, I mean the policy stuff, like the think-tank papers on beneficiation, yeah, leave those out.',
      ['POLICY_RESEARCH']],
    ['Leave the forums out. Actually scrap that.', []],
    ['Keep the forums out of it. Wait, no.', []],
    // (Not after a question, an order not to leave out, or someone else's plan, and not a remark.)
    ['Pull the forums. Sorry, no, I mean the news monitoring.', []],
    ["Don't skip the forums. Sorry, no, I mean the news monitoring.", []],
    ['The vendor will skip the forums. Sorry, no, I mean the news monitoring.', []],
    ['Skip the forums? Sorry, no, I mean the news monitoring.', []],
    ["Skip the forums. I mean, they're useless anyway.", ['OPEN_WEB_INTEL']],
    // (A "no" turns down a proposal to leave something out; a "no" to a part of the work named alone still leaves it out.)
    ['Drop the crypto stuff? No.', []],
    // (What is wanted, put before who wants it, ends what the order leaves out.)
    ['Skip the news, the registry we need.', ['REALTIME_MONITORING']],
    ['No social media, the forums we do need though.', []],
    ["Skip the news, the stuff we don't need.", ['REALTIME_MONITORING']],
    // (Nor does a finding, a remark on work done or a label answered with a result after it.)
    ['Skip the social media, the registry pulls found nothing.', ['OPEN_WEB_INTEL']],
    ['Skip the social media, no issues with the registry pulls.', ['OPEN_WEB_INTEL']],
    ['Skip the social media; the registry pulls: no hits.', ['OPEN_WEB_INTEL']],
    ['Skip the social media, forums and Telegram: all out.', ['OPEN_WEB_INTEL']],
    ['Skip the social media, loved the election outlook.', ['OPEN_WEB_INTEL']],
    ['Skip the social media, nothing new on the bank statements.', ['OPEN_WEB_INTEL']],
    ['No police records; the registry pulls - done.', ['CRIME_PUBLIC_SAFETY']],
    ['Skip the forums, the news, done.', ['OPEN_WEB_INTEL', 'REALTIME_MONITORING']],
    ['Skip the political stuff? No, I mean the forums.', []],
    ['Crypto stuff? No.', ['FINANCIAL_MARKETS']],
  ]);
});

test('a request after a sign-off is no signature, a line that asks or keeps ends one, and a signature changes nothing', () => {
  excludes([
    ['Skip the social media.\nThanks,\nKeep the forums though.', []],
    ['Skip the social media.\nCheers,\nForums stay in', []],
    ['Skip the social media.\nThanks,\nAna\nForums stay in', []],
    ['No news monitoring.\n\nKind regards,\nInclude the breaking news alerts.', []],
    ['No news monitoring.\n\nBest regards,\nAna de la Cruz\nHead of Research, Acme plc', ['REALTIME_MONITORING']],
    ['No registry pulls.\n\nThanks,\n\u0141ukasz Nowak\nMarket Analyst', ['CORPORATE_REGISTRY']],
    ['Please leave out social media and the forums.\n\nRegards,\nFahad Al-Enezi\nCorporate Credit Compliance\nFollow us on social media: @MubarakiyaBank', ['OPEN_WEB_INTEL']],
  ]);
});

test('odd and very long input never throws, and an excluded category is never also bound', () => {
  const odd = ['', ' ', '\n\n\n', '.', '...', ':::', '- - -', 'No:', '• no', '| a | b |\n|---|---|\n| news | No |', '```', '((((', '))))', '"', '“', '​', '🙂 🚫 ✅',
    'Mr. Dr. St. e.g. i.e.', 'no '.repeat(400), 'not '.repeat(300), ':'.repeat(500), '- no\n'.repeat(200), 'Mr. '.repeat(200), 'Q: news? A: no\n'.repeat(120),
    'For Acme, skip the news. For the others, full scope.\n'.repeat(30), 'Tomasz: no social media\nLeilani: need it\n'.repeat(30), 'a'.repeat(5000)];
  for (const text of odd) {
    const result = resolve(text);
    assert.ok(Array.isArray(result.categories) && Array.isArray(result.excluded), JSON.stringify(text.slice(0, 40)));
    assert.ok(result.excluded.every(entry => !routed(result).includes(entry.category)), JSON.stringify(text.slice(0, 40)));
    assert.ok(Array.isArray(semanticUnits(text)));
  }
});

test('the negation phrases are the original fourteen plus the reviewed additions, and the narrowings are kept apart', () => {
  assert.deepEqual(spec.negations.slice(0, 14), ['do not', "don't", 'dont', 'no need for', 'no need to', 'without', 'exclude', 'excluding', 'skip', 'ignore',
    'not interested in', 'avoid', 'leave out', 'no']);
  assert.deepEqual(spec.negations.slice(14), ['excl', 'w/o', 'should not', "shouldn't", 'shouldnt', 'must not', "mustn't", 'mustnt', 'not including', 'not to',
    'not fussed about', 'not bothered about', 'not bothered with', 'not after', 'not looking at', 'not looking for', "doesn't want", 'does not want', 'doesnt want',
    "doesn't need", 'does not need', 'doesnt need', "won't need", 'will not need', 'wont need', "won't require", 'will not require', 'wont require', "rather you didn't",
    'rather you did not', 'rather you didnt', "prefer you didn't", 'prefer you did not', 'prefer you didnt', "rather we didn't", 'rather we did not', 'hard pass on',
    'not bother with', 'not bother about', 'pass on', "won't be needing", 'will not be needing', 'wont be needing', "won't be using", 'will not be using',
    'wont be using', "won't use", 'will not use', 'wont use', 'passing on', 'not doing', 'not include', 'can we not', 'could we not', 'keine', 'kein', 'keinen', 'ni',
    'please not', 'kindly not', 'you not', 'possible to not', 'possible not to', 'mind skipping', 'mind dropping', 'mind removing', 'mind cutting', 'mind excluding',
    'mind ignoring', 'mind omitting', 'mind leaving out', 'mind not', 'that we not', 'that you not', 'decided against', 'decide against', 'opted against', "let's not",
    'lets not', 'let us not', 'rather you left out', 'rather we left out', 'prefer you left out', 'prefer we left out', 'rather you omitted', 'rather you skipped',
    'rather you dropped', 'rather you excluded', 'rather not have', 'rather not include', 'rather not cover', 'rather not see', 'rather not get', 'no real need for',
    'no real need to', 'not asking you to', 'not asking us to', 'no need of', 'under no circumstances', 'under no circumstances should you',
    'under no circumstances should we', 'on no account', 'on no account should you', 'on no account should we', 'shall not', "shan't", 'shant', 'ruled out', 'rules out',
    'zero effort on', 'zero effort into', 'zero time on', 'zero time into', 'zero hours on', 'zero hours into', 'no effort on', 'no time on', 'no hours on',
    'not a minute on', 'do not have need of', "don't have need of", 'dont have need of', 'zero coverage of', 'zero coverage on', 'zero coverage about', 'not covering',
    'not pursuing', "doesn't require", 'does not require', 'doesnt require', "don't require", 'do not require', 'dont require', 'not wanting',
    "isn't interested in", 'isnt interested in', "aren't interested in", 'arent interested in', "won't be touching", 'will not be touching', 'wont be touching',
    'not needing', 'not bothering with', 'not bothering about', "needn't bother with", 'neednt bother with', 'need not bother with', "needn't bother about",
    'need not bother about',
    // (Review 26: the team's own decision, told as it is made: "We're dropping the forum sweep".)
    "we're dropping", 'we are dropping', "we're skipping", 'we are skipping', "we're excluding", 'we are excluding', "we're removing", 'we are removing',
    "we're cutting", 'we are cutting', "we're omitting", 'we are omitting', "we're ditching", 'we are ditching', "we're scrapping", 'we are scrapping',
    "we're descoping", 'we are descoping', "we're leaving out", 'we are leaving out', "i'm dropping", 'i am dropping', "i'm skipping", 'i am skipping',
    "i'm leaving out", 'i am leaving out']);
  assert.deepEqual(spec.openingNegations.phrases.slice(0, 15), ['disregard', 'omit', 'stay away from', 'steer clear of', 'refrain from', 'hold off on', 'forget',
    'forget about', 'drop', 'remove', 'forgo', 'forego', 'nix', 'minus', 'not need']);
  assert.ok(spec.openingNegations.phrases.slice(15, 28).every(phrase => phrase.startsWith('stop ')), 'then those that stop a collection ("stop monitoring")');
  assert.deepEqual(spec.openingNegations.phrases.slice(28), ['ditch', 'cut', 'cut out', 'take out', 'strip out', 'omitting', 'leaving out', 'spare me', 'spare us',
    'spare yourself', 'spare yourselves', 'kill', 'leave aside', 'scrap', 'nothing on', 'nothing about', 'nothing from', 'nothing regarding', 'nothing related to',
    'nothing to do with', 'bin', 'strike', 'axe', 'set aside', 'put aside', 'scratch', 'shelve', 'park', 'descope', 'switch off', 'turn off', 'sans', 'disconsider',
    'desconsider', 'nothing at all on', 'nothing at all about', 'nothing whatsoever on', 'nothing whatsoever about', 'not a single word on', 'not a single word about',
    'not a word on', 'not a word about', 'not one word on', 'not a line on', 'not even a line on', 'stop', 'not one sentence about', 'not one sentence on',
    'not a sentence about', 'not a sentence on', 'not a single sentence about', 'not a single sentence on', 'not one line on', 'not even a mention of', 'not a mention of',
    'nothing concerning', 'nothing relating to', 'nothing involving', 'lose', 'untick', 'uncheck', 'deselect', 'toggle off', 'dispense with', 'do without',
    // (Review 26: stopping a piece of work that runs, and a terse refusal: "Cancel the standing forum sweep"; "NEGATIVE on police blotter".)
    'cancel', 'cease', 'wind down', 'unsubscribe from', 'unsubscribe us from', 'unsubscribe me from', 'negative on']);
  assert.deepEqual(spec.narrowings.phrases, ['rather than', 'instead of', 'other than', 'except', 'save for', 'barring']);
  assert.deepEqual(spec.narrowings.openingPhrases, ['not', 'never']);
});
