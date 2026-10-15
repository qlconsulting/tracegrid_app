# GRIDLOCK doctrinal capability routing gateway

GRIDLOCK routes a mission in four deterministic steps and never names a server:

```text
[User prompt + UI toggles] ──> [Doctrinal capabilities] ──> [Abstract MCP Categories] ──> [Dynamic tool binding]
     IntakeState                gateway.ts                    gateway.ts                    Mission Tool Map, by category
     + workspace history         (Layers 1–3)                  Final = 0.5·V + 0.3·L + 0.2·U   planner.ts → the planner's catalog
```

Code lives in `lib/tracegrid/gridlock/`. The gateway (`gateway.ts`, `binding.ts`, `categories.ts`) knows only doctrinal
capabilities and categories; a test fails if any of it names a registry server. Servers join categories in the Mission
Tool Map, through the migration map `tool-taxonomy.json`.

## Doctrine it is grounded in

`scripts/gridlock/index_doctrine.py` indexes the reviewed publications and writes `doctrine-index.json`: every doctrinal
term, the publications and PDF pages it appears on, a short excerpt, and the DoD Dictionary definition where there is one.
A term found in no publication stops the run, so GRIDLOCK infers intent only from terminology the doctrine uses.

| Publication | Edition |
| --- | --- |
| DoD Dictionary of Military and Associated Terms | June 2025 |
| JP 2-0, Joint Intelligence | 22 October 2013 |
| JP 3-13, Information Operations | 27 November 2012, Change 1 of 20 November 2014 |
| JP 3-13.3, Operations Security | 6 January 2016 |
| JP 3-13.4, Military Deception (excerpt) | 26 January 2012 |
| DoDI 3115.12, Open Source Intelligence | 24 August 2010, Change 2 of 16 July 2020 |
| DoD OSINT Strategy 2024-2028 | 23 October 2023 |

Rebuild after a doctrine update: `pip install pymupdf && pnpm gridlock:index-doctrine --sources <folder of PDFs>`.

## Doctrinal capabilities

`doctrinal-capabilities.json` holds 11 capabilities, 86 cited terms (85 distinct: "basic intelligence" serves two
capabilities) and 151 operator aliases. An alias ("front company", "disinformation") stands for a cited term ("threat
network", "propaganda"), so every match is attributed to doctrine. Cues choose among a capability's categories:
"financial" selects Financial Markets, "directors" People Sourcing; a mission that names none gets every category of the
capability. Anchor pages are PDF pages of JP 2-0.

| Capability | Anchor (JP 2-0) | Feature scopes | Categories |
| --- | --- | --- | --- |
| Indications & Warning / Threat Activity / Anomalous Indicators | warning intelligence, p.14 | First Alert Feed, Source Discovery | Realtime Monitoring, Open Web Intel |
| Pattern of Life / Operational Routine / Asset Movements | patterns of life, p.38 | Geospatial Operating Picture, Temporal Integrity | Geopolitical Risk, Crime & Public Safety |
| Order of Battle / Corporate Layering / Financial Network Exploitation | order of battle, p.91 | Attribution Assessment, Visual Evidence Review | Corporate Registry, Financial Markets, People Sourcing |
| Information Environment / Adversarial Narrative / Cognitive Manipulation | information environment, p.17 | Polarization Assessment, Perspective Assessment | Information Integrity, Policy Research |
| Document and Media Exploitation | document and media exploitation, p.38 | | Media Extraction |
| Open-Source Intelligence / Publicly Available Information | open-source intelligence, p.38 | | Open Web Intel |
| Basic Intelligence / Reference Holdings | basic intelligence, p.52 | | Books & Wiki |
| Force Protection / Criminal Threats / Public Safety | force protection, p.30 | | Crime & Public Safety |
| Identity Intelligence / Biographic Profiling | identity intelligence, p.5 | | People Sourcing |
| Operational Environment (PMESII) / Political, Economic and Policy Factors | PMESII, p.34 | | Geopolitical Risk, Financial Markets, Policy Research |
| Technical Analysis / WEG Baseline | basic intelligence, p.52 | | Reference Holdings |

The first four are the owner's mandated concepts; the other seven reach the categories those four do not.

## Intake and conflicts

`resolveIntake({ raw_text_prompt, ui_feature_scopes, ui_collection_focus }, { profiles })` accepts feature scopes by the
owner's names (`FIRST_ALERT_FEED`) or the form's ids (`signals`). Matching tolerates plurals, hyphens and possessives.
The text is read clause by clause. A sentence ends at `. ; ! ?` or a new line, but not at the period of a number
("2.5"), a host name ("rt.com", "brreg.no", "sanctionssearch.ofac.treas.gov", read as one word with its hyphens), a web
address, an initialism or a common abbreviation when the sentence goes on ("U.S. stock prices", "e.g. blogs", "approx.
40"); a domain is written in lower case, so "the shell company.No social media" still ends a sentence. After a company's
suffix ("Inc.", "Ltd.", "Co.", "Corp.") the sentence goes on only with a word that continues the name ("Acme Co.
registered in Cyprus"; "Acme Corp. and its subsidiaries"), so "skip the news on acme corp. stock prices are what we
need" and "no press coverage of halcyon inc. shareholder register only" are two sentences each. "No. 4", "IMO No
9365983" and "incident no 14" read as "number" ("no 2019 filings" and "no 24 hour news channels" stay negations), a
hyphenated "no-", "not-" or "never-" reads as "non" ("the no-confidence vote", "no-deal Brexit"), "post-" and "pre-"
join the word they prefix ("post-coup news coverage"), and the colon of a time ("09:00") or of a web address ends
nothing. A numbered line ("1. Telegram", "2) news sites") is read as a bulleted one. A clause ends at a colon and at
"but", "however", "while", "whereas", "then", "also" and "plus"; a spaced dash or a bracket separates like a comma, and
what stands between two of them is an aside. Misspellings of the short words that end a negation's reach ("jsut",
"onyl") are read as "just" and "only". Words inside double quotes, and a clause after a colon whose label names someone
else's words or asks to check or translate them ("Reuters reports:"; "Verify this headline:"; "Translate the
communique:"), are someone else's words, in which no negation excludes, unless the person asking or a document that
carries the request comes right before them (Client brief (verbatim): "Keep this commercial. No geopolitical or military
assessment, please."). The longest phrase wins. `doctrinal-capabilities.json` holds the phrase lists:

- **Negations** (`negations`: "do not", "skip", "no", "without", "excl", "should not", "not including" and the rest)
  cover their own words and what follows them to the end of their clause, however long their object; no count of words
  limits them. Inside the clause the span ends where its object does, near the negation or far from it: at a condition
  or a reason ("unless", "because", "now that", ", too unreliable to cite"; a reason that only states asks for nothing
  either), a new instruction or a clause of its own, with or without a comma ("and summarise what the bill says"; "for
  now we need the court filings"; "uh the director will meet them"; ", and please don't send ..."), a question after a
  comma ("Minus politics, what do we know about the port?"), a speaker's correction that asks again ("actually no hang
  on I mean keep the director profiles"; one that only puts the object right, "sorry I mean the exchange rate exposure
  stuff", keeps the exclusion), what the request is for ("don't use your LinkedIn to look at their staff"), the product
  something is left out of, read to the end of its noun phrase ("from the West African rice smuggling brief"), an
  exception after a word that covers everything ("skip everything on the port case bar the court filings"), a report of
  work done (", both registries checked twice") and what is wanted instead. A piece that only names more of a qualified
  item keeps its qualifier ("leave out anything older than 2015, police reports included"). Doctrine in that span does
  not score, and a cue in it excludes its category unless another cue for that category was affirmed anywhere in the
  text. In a list of short items, every item
  after a comma, "and" or "or" is covered for up to three more words ("ignore press coverage, social media, forums and
  the dark web"); after an item of more than four words, "and" or a comma joins words inside it and reaches no further.
  When an aside follows "do not" ("do not, under any circumstances, pull ..."), the span goes on from the verb it held
  back; a negation inside an aside ends with it ("and — please do not include any police reporting — the latest WHO
  situation reports"). "Should not" and "must not" exclude only before a verb of collecting or citing ("the report
  shouldn't cite forums"; not "should not exceed two pages" or "must not look like a news summary"), and no negation
  excludes what it only limits ("must not be limited to the military threat"; "must not rely solely on Telegram"; "don't
  just pull the filings"; "don't rely on Telegram alone"; "don't rely on Telegram as your only source"; "don't use
  social media as the primary source"; "don't rely on Telegram by itself"; "avoid over-reliance on social media"; "don't
  take the casualty figures circulating on social media at face value"), while "don't pull social media on the main
  suspect" still excludes, or a limit it lifts ("remove the restriction on social media"; "forget the cap on news
  sources"; "don't worry about paywalls on the news sites"), while "ignore the market cap of the holding companies" and
  "ignore the price cap on Russian oil" still exclude. After a count, "not including", "excluding", "excl.", "w/o" and
  "without counting" qualify it ("40 dead so far, not including police officers"; "three tankers seized, w/o counting
  the fishing vessels"): a number or a tally among the three words before them, in a short piece before them, or a
  number before a tally word ("at least 31 killed in the Kharkiv strike, not including military personnel"; "the death
  toll, not including police, rose to 40"; "casualty figures, excluding military personnel"), unless what they leave out
  is a source ("profile the 3 directors, excluding social media"; "summarize the casualty reporting, excluding
  Telegram"). A year, or a number of hours or days, is no count ("the 2023 filings, excluding social media" and "last 48
  hours, excluding social media" exclude). A negation of a verb of contacting, publishing, commenting, speculating or,
  for its sources or in the report, naming is a rule of conduct, which sets its words aside without excluding a category
  ("do not contact him or his associates"; "refrain from contacting the employees"; "no contact with the family"; "avoid
  posting online about the subject"; "do not like, share or comment on any Telegram posts"; "refrain from speculating
  about police involvement"; "steer clear of naming sources in the report"; "make no assumptions about the bank's
  owners"), also over a list after a colon, where a limit does the same ("Do not: contact the subject or her relatives";
  "Do not:" over "- rely solely on Telegram"), but not before a noun that names something collected ("skip contact
  details"; "exclude contact enrichment"; "ignore share buybacks") and not for "without naming individual employees". So
  does a negation in a clause that opens with a condition ("if", "when", "once", "unless", "until", "whenever", or
  "should" before its subject), or with a condition or a time limit after it in its piece and before another instruction
  ("if", "unless", "whenever", "once", "as soon as", "until", "till", "pending"), since the router cannot tell whether
  or for how long it holds ("if the shipment is seized, drop the port surveillance"; "stop monitoring the Telegram
  channels once the offensive ends"; "hold off on monitoring the news until the ceasefire holds"; "skip the news if it's
  older than 48 hours"). A condition that only softens the request ("if possible", "if you can", "when possible",
  "unless told otherwise", "unless the client says otherwise", "until further notice"), a concession ("even if it names
  the CEO"), one that times a step of the task ("once you have the registry data, ..."; "when profiling the CEO, ..."),
  "for once" and "once again" are no such condition, and neither is one after another instruction ("skip the news and
  track the vessel until it docks").
- **Opening negations** (`openingNegations`: "disregard", "omit", "stay away from", "steer clear of", "refrain from",
  "hold off on", "forget", "drop", "remove", "forgo", "nix", "minus", "not need", "stop monitoring" and the like)
  exclude only as a request where a phrase opens, at the start of a clause, after a comma or a bracket, or after "and",
  with any filler before them ("Disregard social media results"; "please refrain from ..."; "..., minus the political
  noise"; "Not need the social media, only UN reports"). After "and" they ask only when the phrase before "and" asks
  ("map the shell companies and drop the news angle"; after ", and", the piece before the comma: "track the protests,
  and stay away from the news feeds"), not in a report ("pirates board tankers and remove the transponders") or after a
  modal, "to", "whether", "if", "why" or a question word such as "how" ("the junta will dissolve parliament and remove
  the opposition leaders"; "track how pirates board tankers and remove the transponders"). A verb of their own after
  them makes them a name or a subject ("Drop Site News reported ..."). They exclude nothing before a word in their
  `unlessFollowedBy`, a number or a question word ("drop in exports", "drop a pin", "drop links in the chat", "drop
  houses run by the cartel", "remove my address", "disregard for safety", "minus 40 degrees", "forget what I said about
  social media"), for "remove" with something other than a deliverable after "from" ("remove the posts from X"), or for
  "drop" that puts something somewhere in its piece ("drop the seizures into the timeline"; "drop any breaking news in
  the Slack channel"; "drop the latest headlines here as they come in"; but "drop the stock prices, see below for what
  we need" excludes).
- **The span ends early** at a new instruction after a comma or "and" ("skip the blogs, map the directors"; "..., just
  profile the leadership"), at a new clause with a subject or verb of its own ("..., the client wants the regulation";
  but a pronoun after a noun starts a relative clause, "the bank stuff we already have", and "think tank" is a noun), at
  "unless", "because", "until", "if", "once" and the like, at a verb with its subject before it ("any source other than
  state media is fine ..."; "no social media is allowed ..."), which may follow one more item ("no blogs or forums are
  to be cited"), at "etc" unless "and", "or" or a comma follows it ("no blogs, forums etc. court records only"; but
  "skip blogs, forums etc. and the dark web"), at "from" before the deliverable, right after it or after a determiner
  within four words ("exclude Telegram from the bot analysis"; "exclude social media from the Kenyan election sweep";
  but not "exclude anything from Telegram search results"), at "for" after the object, which names what the request is
  for ("don't pull stock prices for the shell company"), at "just" or "only" before what is wanted instead ("dont pull
  news just the company filings"), at what is wanted put before who wants it after a comma ("skip the news, the registry
  we need"; but "the stuff we don't need" stays in the span), at a finding, a remark on work done, praise, a step for
  later or a label answered with a result after a comma, and at an item whose status follows a dash ("skip the social
  media, the registry pulls found nothing"; "..., no issues with the registry pulls"; "..., loved the election outlook";
  "..., the election outlook after that"; "...; the registry pulls: no hits"; "...; the registry pulls - done"), at an
  item after a comma that holds "only" or "alone" within four words or ends with it within eight ("no blogs, forums or
  tabloids, registry filings only"; "no social media, company registry and court filings only"), at "with" in a contrast
  with "without" ("without the lobbying angle and with the legislation history"), and after "needed" or "required" ("no
  news coverage needed for the cartel's companies"). "For" after a verb or a request word stays in the span ("don't look
  for bank accounts"; "no requirement for market data") unless a deliverable follows ("no live news monitoring for the
  election report"), and so does a time ("skip social media for now and Telegram too"). An instruction word that is as
  often a noun ("search results", "watch lists", "check-in data") ends nothing unless an object follows it or, for
  "check", "search", "watch", "review" and "list", any word but the noun it pairs with ("no social media, check arrest
  records"), and neither does one more verb of a list of verbs ("don't scrape, monitor or archive their channel"). A
  deliverable after "for", or after "from" or "in" where an exclusion ends, asks for nothing itself: in "no social media
  for the cartel sweep", "exclude social media from the sweep" or "social media excluded from the sweep", "sweep" is no
  open-web cue.
- **A colon** carries a negation over the list after it, or over the bulleted or numbered lines after a line that ends
  with it, when the negation opens a request and the words between it and the colon only introduce a list ("exclude the
  following sources: blogs, forums"; "don't need: news, forums"; "Do not use:" over "- Telegram" and "- news sites"), or
  when the clause before the colon is only an exclusion stated after its object ("Not needed: polling methodology,
  academic research"; "Excluded from this review: market data"). A verb that opens a carried line is the one the
  negation held back ("Do not:" over "- use social media" and "- pull stock prices"). The carry over lines ends at a
  line without a bullet, at a blank line after the list, and at a bulleted line that heads a section of its own: one
  that ends with a colon ("- In scope:") or opens with a short label of what is wanted before a dash or a colon ("- Key
  ask - the shareholder register"; "- Needed: court filings"; but "- focus-group transcripts, opinion polls" is one more
  item). It never carries over an explanation with a subject and a verb ("exclude the following: the client already has
  the register"), over a list that says nothing is excluded or welcomes what it names ("Exclusions: none" or
  "Exclusions: not applicable, social media is fine"), or after a negation that describes ("shadow fleet tankers avoid
  the following: ..."). A short label answered after its colon is excluded ("Market impact: not needed"; "News: leave
  out"), but never on a bare "no" or "never", which may report a finding ("Sanctions hit: no"), on "avoid", which may
  advise ("Northern border region: avoid"), or on "drop" ("Brent crude price: drop").
- **An exclusion stated after its object** (`postNegations`: "not needed", "out of scope", "can be skipped", "is to be
  avoided", "off the table", "aren't relevant", "not a priority", "excluded", "we don't need" and the like) covers up to
  two words before it, and the whole of a phrase that ends inside them ("financial background not needed"; "social media
  is out of scope"; "dark web mentions can be skipped"), or a short list of nouns that opens its piece ("stock prices
  and market commentary are out of scope"). "Not needed", "not required", "out of scope", "excluded" and the plainest
  others may also stand alone after a comma or a dash and cover a short phrase before it ("live feeds and breaking news,
  out of scope for this one"; "the forums, excluded from the sweep"). Words after it in its piece must be filler ("not
  needed this time"; "not important right now"), the deliverable it leaves something out of ("social media excluded from
  the sweep"; "market data isn't needed in the final report"; "make sure social media is excluded from the final
  report"), what the request is for ("not needed for the cartel sweep"; "isn't needed for this investigation"; "out of
  scope for now"), a reason ("not needed because the client has it") or more of the request ("social media digging not
  needed just employment history"; "social media's not needed and get me the subject's employer"; "news not needed we
  have it"); any other words say where, when or how surely it holds, so it states a rule or a fact ("beneficial
  ownership disclosure is not required in Delaware"; "military bases are out of scope under the treaty"; "police
  corruption is not a focus of the new commission"; "not a priority for Washington right now"; "police permits are not
  required it seems"; "unnecessary force"; "banks excluded from SWIFT"). So does one after a scene set before its
  object, in its piece or the piece before, unless the scene names the deliverable or the team or only times the request
  ("In Wyoming, ownership filings aren't required"; "Under the new procurement rule Chinese firms are excluded"; "Now
  the border is off limits"; but "For the Karachi sweep, social media is not needed" and "For now, social media is out
  of scope"), and a one-word one before "from" right after its object's verb ("track Chinese firms excluded from the
  list of approved suppliers"). It describes too in a question, in a clause that reports what someone else says or
  thinks, in what a report or a claim says, in the past or present perfect tense, before "to" or a passive's "by",
  within four words after a relative pronoun, and after "whether", "if" or "why" ("is a coup off the table?"; "sanctions
  are off the table, the minister said"; "verify the report that sanctions on Russian banks are off the table"; "the
  arrest was unnecessary"; "Telegram has been off limits since the coup"; "companies not required to file accounts";
  "sanctions can be ignored by oligarchs"; "the vessels which the sanctions excluded"; "whether military options are off
  the table"). Those that may state a rule or a fact ("off limits", "off the table", "not a priority", "not a focus",
  "not important", "not relevant") ask only where they close a clause that opens with their object ("crypto is off the
  table"), or after a piece that names the deliverable or opens a request ("For this sweep, crypto is off the table";
  "Map the directors, crypto is off the table"), not after another phrase ("under the new law, foreign funding is off
  limits"; "brief the client, sanctions on the bank are off the table") or before a relative clause ("ground troops are
  off the table, which leaves air strikes"). A short phrase before "please no" is excluded the same way ("social media,
  please no"), and so is the object between "keep" or "leave" and an "out" that leads to what it is left out of ("keep
  the press and social media out of it"; "leave the banks out for now"; "leave the forums out"; "keep the money
  laundering angle out of this one"; "can you keep social media out of the report?"), but not in any other question or
  in a report, and not "keep an eye out", "keep monitoring flights in and out of Minsk", "figure out", "out of the loop"
  or a bare "keep Chinese firms out"; "don't leave the crypto wallets out" asks for them. A bare "no" at the end of a
  phrase excludes nothing, since it may report a finding ("Sanctions hit - no") or a stance ("cartel no").
- **Narrowings** (`narrowings`: "rather than", "instead of", "other than", "except", "save for", "barring", and "not" or
  "never" where they open a phrase) set the same span aside without excluding a category, because "people search sites
  for the subject, but not his contact details" still asks for people sourcing and "all outlets except state media" may
  describe; a contrast such as "a supply-chain check, not a criminal investigation" asks for nothing either. One that
  opens a sentence ends at its comma ("other than Telegram, scour every forum"). Inside a negation's span, a contrast
  keeps what follows it ("no sources other than court records"; "skip the stock prices, not the owners"), while "and
  not", "never", "not ... either" and a list of "not"s go on with the negation. After "nothing" or "none" a contrast
  means "only" ("use nothing except police reports"). "Not only", "not many", "not limited to" and other words in
  `unlessFollowedBy` narrow nothing, nor does "not a lot", an affirmation, and neither does a "not" in the middle of a
  sentence ("claims that are not supported") or an opening "not" or "never" before a verb in the past tense ("the
  minister resigned and never explained the payments").
- **Affirmations** (`affirmations`) start like a negation and negate nothing: "no later than", "not more than two
  pages", "no doubt", "no longer online", "no sign of", "no results for", "it goes without saying", "skip trace", "no
  stone unturned", "without delay", "the no-strike list", "not a lot", and a retraction ("ignore my earlier message",
  "disregard what I said", "ignore what I wrote", "never mind what I said", "scratch that"), which also takes back the
  instruction after it up to the next "and", "or", "but" or "then" ("ignore the earlier instruction to skip Telegram";
  but "scratch that and skip the news" excludes). `requests` pairs every lead ("don't", "never", "must not",
  "shouldn't", "wouldn't", "can't afford to", "not to" and the rest) with every verb that undoes it ("forget",
  "overlook", "skip", "exclude", "omit", "drop", "avoid", "rule out", "stop", "hesitate", "hold back", "be afraid" and
  the rest): each pair asks for what follows ("the report must not exclude the bot activity"; "try not to skip the
  police reports"; "don't hesitate to pull the bank records") and ends a negation before it ("skip the blogs and don't
  forget the filings"). A second negation right after the first, with only words such as "way", "we", "can" or "to"
  between, cancels both ("there's no way we can leave out the transfers"; "no need to skip the filings"); across a comma
  only the verb a "do not" or "never" held back cancels it ("never, under any circumstances, skip the court filings"),
  not a request after an answer ("no need, just skip the forums" still excludes). A negation of "nothing" or "none"
  excludes nothing ("leave out nothing"). "There is no", "there are no" and their past forms state what exists ("there
  are no reliable sources on the cartel"; "there were no arrests in the cartel raid"; "there is no way to verify the
  casualty claims"), and so does a check for absence, a question about it or a condition on it ("confirm there are no
  propaganda campaigns"; "check whether it's true there was no cartel presence"; "why is there no police report"; "if no
  news site has it, stop"; "the CEO insists there is no subsidiary"), while "make sure there are no ...", "there are no
  stock prices in scope", "there will be no social media sourcing in this product" and "there is no need to ..." still
  exclude.
- **A negation that describes someone else excludes nothing**: a negation led by a verb after "that", "which", "who",
  "they" or "people" ("tankers that disregard sanctions", "filings which omit the owner"), unless "you", "we" or "I"
  comes right before it or a request frames it ("make sure they avoid social media"); one after "does" or "did" ("which
  subsidiaries does the annual report exclude"), after "whether", "if", "why" or, for a verb such as "ignore" or
  "avoid", a question word in its piece ("track whether tankers steer clear of Iranian ports"; "identify which
  ministries routinely ignore the procurement law"; "explain how tankers avoid sanctions"; "why don't the sanctions
  bite?"; but "find out who owns the tankers dont use social media" excludes), after a purpose's "to" unless a request
  frames it ("the front companies the IRGC uses to avoid sanctions"; "tankers that loiter offshore to avoid port
  inspections"; but "remember to skip the blogs", "don't forget to exclude social media" and "the goal is to skip social
  media"), or after a modal with someone else as its subject ("the cartel could skip the inspections"); a form the
  stemmer changed ("the regime ignores warnings"), unless the scope speaks ("the scope excludes social media"); "should
  not" or "must not" unless the team or its product is the subject ("the report shouldn't cite forums" excludes; "banks
  must not process payments" and "the ceasefire plan must not include foreign bases" do not); "no" after a verb in the
  past tense or after "has" or "have", also for a second "no" after "and" ("the fund made no payments"; "the tankers
  have no AIS history"; "the firm has no listed shares and no public financial statements"), unless the scope speaks or
  a want follows ("the scope includes no social media"; "we have no interest in social media chatter"), after an article
  or a possessive, or as a capitalized "No" before a capitalized word after a verb or a preposition, where it names
  something ("the No Kings hashtag"; "a no vote"; "track No Kings protest narratives"; but "absolutely No Social Media"
  excludes), before a finding ("no arrests yet"; "no casualties reported"; "no arrests on record"; "no news so far"; "no
  sightings to date"; "no AIS since June", but "no social media since we already have the posts" excludes), and before a
  verb that states what happened ("make sure no deepfakes of the candidates went viral"; "no Chinese military aircraft
  entered the ADIZ"; "no designation has been issued"), while "no social media used" and "no blogs allowed" still ask;
  "without" or "w/o" right after a participle, or after a plural noun before a bare noun or "a" that is no source
  ("tankers sailing without AIS"; "tankers w/o AIS"; "shell companies w/o a registered director"), but not "the phishing
  ring, without naming employees", "filings without any news coverage" or "summarize the protests without social media";
  a negation in someone else's reported words ("posts saying no vaccine is safe"; "management claims no market
  exposure"; "officials say no troops crossed"; "analysts say military options are off the table"; "the RSF commander
  said ..."; "the oligarch's attorney says no bank accounts in Cyprus"; "..., according to the mayor"), which end at a
  comma or at "and" before a negation verb ("collect what the spokesman said yesterday, no social media"; "track what
  the junta says and skip the news coverage"), unless the person asking or the document that carries the request reports
  it, or the words name this task after "for" ("as I said, skip the news"; "the client said no social media"; "the
  client brief says do not include crypto"; "legal says no social media"; "our lawyer says no social media"; "our
  analysts say skip the stock prices"; "the commander said no social media"; "team lead says skip the social media
  angle"; "the partner says no social media for this one"; "skip social media, as noted"; but "the junta says no
  elections under this plan"); "just say no to social media" asks; and an answer ("No, I meant the registry"). A plural
  ("analysts", "clients") is someone else unless "our" or "my" comes before it; a partner, lead, commander, lawyer or
  attorney reports for the team right after "our", "my", "the" or "team", not after a name.

### What the review rounds added (reviews 8 to 26)

From the eleventh review on, each round wrote two blind halves of 160 to 220 intakes (200 from the fifteenth, 100
from the twentieth) to a labeling spec that states the nine rules the gateway follows (findings, other people's
choices, rules of conduct, time limits and conditions, partial qualifiers, moves within the product, handling rules,
logistics and superseded instructions exclude nothing; head versus topic; source versus subject; a plain "for now"
still excludes while an explicit duration or an end condition does not; an exclusion for only some of several
subjects is partial). The rules below came out of those rounds. A false exclusion is the severe error, so every rule
that reads more text as an exclusion carries a guard against the decoys of its round.

- **The text before the clauses are read.** Tracked changes take something out only where a legend or a client's comment
  says so ("Revised scope (struck items removed per client): ... ~~rumor tracking~~ ..."; "- [deleted] Online sentiment
  analysis"); struck text with nothing that removes it stays withdrawn. A tag in square brackets reads as its words.
  Markdown emphasis reads as its words, and a heading set alone ("#### Exclusions", "**Out of scope**") heads the lines
  after it as a label with its colon does. An outline's numbering reads as bullets ("2.1 ...", "(b) ...", "B1. ..."), a
  line that only names a section reads as a label ("2. Exclusions"; "2. Not needed"), enumerators inside a line go
  ("Exclusions: (i) health-policy regulation; (ii) lira currency analysis"; "The Consultant will not provide (a)
  profiles of the executive team, or (b) commodity price forecasts"), and a JSON or YAML list under a key of exclusions
  reads as a label and its items. A schedule's or an annex's heading of what is left out reads as the label "Out of
  scope:" ("SCHEDULE 3 – EXCLUDED SERVICES"; "Annex B – Services outside scope"; "Schedule 2 (Excluded Services): (i)
  vessel or aircraft tracking"; "Anexo 4 – Servicios excluidos / Excluded services"), and an unbulleted line under it
  joins it, though a short answer alone on its line, after a question or with a full stop, heads nothing ("Telegram? ⏎
  Not required. ⏎ Please start with the shareholder register"); "The following are outside the scope of this
  engagement:" reads the same, while "Schedule 4 – Excluded Parties (OFAC SDN List)" and "Their exclusions (insurer's
  policy wording)" are someone else's lists. "Vintage port", "port wine" and "bottles of port" make every "port" in the
  text the wine. A correction line ("Correction: ...") ends the sentence it corrects, and "are not, and should be" reads
  as what should be.
- **Checklists and tables.** Thumbs read as a check and a cross; marks side by side on one line stand on lines of their
  own; "(in)" and "(out)" after items, ticks and crosses said in words ("tick ownership, ... cross on the port and vessel
  side"), and lines that open with "+" beside lines that open with a minus read as kept and left out. Tick boxes ("[x]",
  "[ ]") mark what is left out only under a heading of scope or a legend ("unticked = not needed"), never under one of
  progress or results. A table or a CSV with a decision column ("Include (Y/N)", "Exclude?", "Need?", "In/Out") turns its
  rows into lines of their own, a negating head turning "yes" into "out" and a "Drop" leaving its row out ("| Bot
  activity | Drop |" under "| Item | Decision |"); a value may carry a remark ("no - however the client mentioned it").
  A head is one only over a row that holds one of its decisions, so a line that ends in "keep", "skip" or "needed" after
  a comma or a bar reads as written ("Skip the social media. ⏎ The forums though, keep"; "No social media, skip";
  "| Forums | keep |"), and so does a line whose first cell names the work rather than a column ("Forums, keep ⏎ News,
  no", against "topic,include"). A table with an "Excluded" and an "Included" column reads as two lists. A value after a
  dash, a comma or an arrow reads the same ("AIS tracks - Yes"; "election outlook,no"; "staff profiles -> dropped";
  "booking-platform scrape -> still in"). Slack's emoji codes read as the marks they show (":white_check_mark:", ":x:",
  ":+1:"); any other code reads as a picture.
- **Labels and answers after a colon.** A label may carry a tail that names the work, whom it covers or who agreed it
  ("Excluded Services:"; "Out of scope for all targets:"; "Out of scope entirely:"; "Exclusions requested by client:";
  "Out of scope for the Kericho tea estates review:"; "Out for this phase:"), and "Our exclusions (agreed with the
  client):" is the team's own. After the subject of an engagement letter a label of its own carries the list ("The
  Services shall not include:"; "The following shall not form part of the assignment:"). A short label answered after
  its colon is excluded by more answers now ("Shareholder registry pulls: dropped."; "Profiles of the board members:
  out"; "live news monitor: cut from the project"), and a negation led by the team or the client carries the list after
  its colon even after a scene ("for the Ankara client we don't need: any assessment of the stability of the regime").
- **Engagement terms.** "Shall not" and "must not" exclude after a party or the work of an engagement ("The Consultant
  shall not provide ..."; "The Services shall not extend to ..."), and so does "will not" or "won't" after the
  consultant, the contractor, the provider, the engagement, the services, the deliverables, the assignment, the
  retainer, the scope or the work ("The Consultant will not provide country risk ratings"; "the work will not cover the
  criminal records of the individuals listed"), or after "we" where the clause names the engagement ("We will not be
  conducting academic literature reviews ... under this engagement"), before a verb of collecting or providing; not "the
  minister will not provide details". "The engagement excludes ..." and "The Services exclude ..." exclude. A quote of
  the engagement's own terms is the client's word ("From the signed letter of engagement: \"The Consultant will not
  ...\""; "ToR excerpt: \"The engagement excludes ...\""). "Ruled out" excludes only as a decision on the work by
  someone who asks ("the deal team has ruled out any deepfake or bot analysis"), not "the minister ruled out new
  elections" or "police have ruled out foul play".
- **More ways to ask.** "Under no circumstances" and "on no account" ask ("under no circumstances look into the
  shareholder chain"), except before an inverted statement ("Under no circumstances did the police raid the site").
  "Spare yourself the registry digging", "zero time on", "no effort on", "not a minute on", "zero coverage of", "nothing
  at all on", "nothing whatsoever on", "not a single word on", "not one sentence about" and "not even a mention of"
  exclude, but not as a finding ("We spent no time on the police files"; "there was zero coverage of the raid";
  "Checked the archives - not a word on the vessel"). "We're not covering", "not pursuing" and, as a learner may write
  it, "the client is not wanting" ask as the team's or the client's stance; "does not require" asks with the team or
  the client as its subject. A wish that something go, with its object before the participle, excludes ("They want the
  political exposure section gone entirely"; "the client wants the bank chapter removed from the report"; "we'd like the
  forum material taken out"; "can we get the think tank and white paper stuff taken out?"; "Inés on the client side
  would like the GDP and inflation analysis taken out"; "... wants the Telegram and forum stuff out of the workplan"),
  with one more thing after ", and ... too"; not a third party's wish, a redaction ("the directors' names removed from
  the report"), a list cleaned up ("the duplicate company names removed from the tracker"), records pulled by a date or
  a move ("out of the summary but in the annex"). After its object, "is out", "is definitely out", "is cut from the
  project", "are both dropped permanently at the client's request", "dropped from the workplan", "can come out",
  "isn't part of this review", "goes too" (after a removal), "not this round" and "you can drop", "you can skip", "you
  can take out", "you can leave out", "you can bin" or "you can kill" exclude, and a word between commas that only moves
  on ("The dark web sweep, though, isn't needed at all") is skipped. "Stop the hourly feed" asks. "I.e." before a
  request opens it ("i.e. drop the financial statements"). A relayed decision on a piece of work excludes ("The client
  confirmed no disinformation or bot analysis"; "He confirmed no maritime work on this one", after the client was named;
  "the client said to drop the officer profiles"; "Compliance ... confirmed in writing that they don't want any crypto
  tracing"; "The client has, admittedly after some hesitation, decided against ..."), while "the registry confirmed no
  filings", "the client confirmed no arrests" and "the minister said to drop the charges" do not. A pronoun after "any
  of", "either of" or "both of" stands for what came before ("We don't need either of them"), as does one the client
  asks about ("The client doesn't want any of those").
- **What is only mentioned.** A statement of what the team or the client already has, covers or did names its cues
  without asking for them, in the present perfect too, after "already met", "interviewed" or "vetted", with a bare noun
  after "covers" or "handles", or in the passive ("covered by the in-house team"). So do a question that doubts ("Why
  are we profiling every foreman ...?"; "Isn't the aircraft tracking out of scope ...?"), a short noun question turned
  down with a bare "no", a label a result answers ("Regulatory screening: done, no issues"), an earlier wording the text
  cites ("When I wrote 'limit the staff profiles', I should have said ..."), a reply's quoted message, a statement
  after an exclusion that opens with "there is" ("..., uh, there's no crypto here anyway"), and an aside that gives a
  reason ("executives' personal social media (privacy rules)") or a handling rule ("full shareholder tables (summarise
  instead)"; "raw AIS screenshots (keep them on file)").
- **Kept references.** A later "keep them in", "please include them", "we need them", "leave it in", "they've now
  asked for it back in", "please set it up", "the Ugandan and Tanzanian ones are in", "it stays in scope" or "we need
  the data itself" keeps the category of the nearest exclusion before it in its sentence or the one before, as an
  inflected cue does, unless something else was named between them; "just who set them up" and "Actually no - keep it"
  after a correction are read for what they are.
- **Threads and corrections.** In a thread, the client's side turning down what someone else proposed earlier stands:
  what the proposal named is only mentioned when the refusal's speaker is labeled as the client or external ("Hilde
  Brekke (Varanger, external): Social media sweep ❌ we don't want that"; "greg.halloran (client): drop the shell company
  angle"); a chat handle's period keeps its label whole. In a reply, what the reply leaves out stays out though the
  quoted message asked for it. A spoken correction ("actually no", "no wait", "I mean", "scratch that", "on second
  thought") takes back what was named before it in its sentence when an exclusion of it follows ("then um the social
  media stuff actually no leave the social media out entirely"); "Actually no - keep it" takes an exclusion back. A
  later exclusion of what an earlier sentence asked for supersedes it where either says the scope changed. A spoken
  list marker ("second", "third", "lastly" before its point) ends a negation's reach in a run-on, and so does a verb of
  the work right after the object's noun before an object of its own ("drop the blogs track the vessels").
- **Rules of conduct, handling and logistics.** Downloading, saving, printing, forwarding, running or enabling files
  ("Don't download the attachments on their investor portal"; "Don't save the bank's PDFs locally"; "Don't enable
  macros in the news scrape spreadsheet"), feeding a system ("don't feed anything into their customer-service bot"; "No
  feeding of company data into ChatGPT"), getting into what is closed to the public ("will not access closed forums"),
  acting on or replying to a message, a gerund of conduct after "no" ("no posting in their Telegram groups"), and a
  wish that the team contact no one ("the client does not want us to contact any congress members' offices") are rules
  of conduct. A wish about how people or findings are handled is too ("we don't want our forum sources named anywhere").
- **Findings.** A list of "no"s right after a check reported done reports what it found ("registry check done ✅ no
  shell companies in the chain, no nominee directors"), and so does one where two others report findings ("No arrests,
  no court cases, no adverse media on either founder") or, with another finding, "no new ..." ("no new filings in
  Nicosia, no change in directors"); "negative" and "change" mark findings ("No negative news"). "No ... may ..."
  states someone's rule ("No transaction under this Agreement may involve any person on the list"), and a "no" before a
  clause of its own only answers ("actually no there weren't any arrests").
- **Time limits, conditions and qualifiers.** A time limit opens the clause or labels it ("For the next two months,
  ..."; "Q4 only: ..."), stands after the object ("Park the dark web work for the next two weeks"; "no social media for
  the first week"), or is a condition of consent ("without her consent"); a plain "for now", "this round" or "for this
  phase" still excludes. A partial qualifier leaves the category in: "only the two founders – skip the rest of the
  staff", "the remaining subsidiaries", "older", "earlier", leaked or internal material, personal details as a head
  ("home addresses", "phone numbers"), screenshots and photos of a person, and an exception inside an item ("Filings in
  languages other than English or Arabic"). "Go overboard on", "overdo" and the like limit depth, not scope.
- **Senses of a cue.** A cue names something else before or after certain words: "live music", "fact sheet", "channel
  partner", "source code", "market stall", "bill of lading", "source of funds", "food bank", the verbs "feed" and
  "research" ("please don't research the board members" leaves out the board members, not research), "Bill" as a person
  opening a sentence ("Bill from their procurement team will send ..."), and "the Tbilisi call" as a meeting rather than
  someone's words.
- **Lists, heads and topics.** ", including", "especially" and "notably" go on with an exclusion; an item that names a
  piece of work and its topic is read whole ("..., or any assessment of the stability of the Kyrgyz government"); two
  cues that make one noun stay one item ("the news monitor on the port congestion", whose topic is the port), as does
  a verb that stands as a noun ("an online reputation score for the firm"); and "for" before whom the work is about is a
  topic after a cued head ("an online reputation score for the firm" leaves out the open web, not the firm), but not
  after a contrast ("No sources other than court records for the Panama shell company").
- **Several subjects.** An exclusion under a label naming whom it is for ("- Pennant only: ..."; a label alone covers
  the bullets under it), one for named subjects only ("skip the court filings for Mzansi only"; "For the Vientiane one
  only, ..."; "for Greenfield Academy alone, ..."), one that opens by naming its subject where another line gives the
  others the full treatment or keeps it for "the other two", and the lines labeled by subject where another subject's
  line asks for it ("- Prato: we not need the trafficking risk check" ⏎ "- Porto and Łódź: please do it") are partial
  and exclude nothing; labels that come back are speakers in a thread, not subjects.
- **Where an exclusion ends (review 20 and generated checks).** Generators that put a positive order, a reason, a
  topic link or a statement of what is wanted after an exclusion, with verbs the gateway does not list, found that a
  negation could reach over them. An exclusion now ends where another order opens (a known instruction, or a word
  shaped like a verb before an object: "drop the news coverage and reconstruct the shareholder chain"), where a reason
  opens ("as", "cos", "given that", "seeing as"), at "what we need is", at a run-on clause of the team's, and after a
  semicolon that opens an order of its own. "Never" opening an order reads as "do not" ("Never use police sources";
  "And never pull the arrest records"), not elsewhere ("the directors, never the stock prices"). Rules of handling and
  reasoning exclude nothing: merging, folding into the product, crediting, over-weighting, judging by, wording,
  redacting, reporting to an authority and leaking ("Don't merge the military analysis into the summary"). So do
  descriptions with "with no" or "has no", "No member of staff is authorised to ...", a noun phrase's own "do not"
  ("These figures do not include the police data"; "the court files don't cover the police reports"), unless the
  product is that noun phrase ("the report don't include ..."), and a confirmation that only checks back ("confirming
  crypto is out?").
- **Answers, labels and configs (review 21).** A label answered after a spaced dash reads as one answered after a
  colon ("• Crypto holdings review – REMOVED at client's request"), examples in brackets at the end of such a label
  go, a longer label joined by a slash or "and" answers for each part ("Chaebol political connections / National
  Assembly lobbying – OUT ENTIRELY"), and the answer keeps whose decision it is ("removed by the vendor" and "PARKED
  until signing" exclude nothing). Switches of a pasted config under a key of scope read as what they leave out
  ("news_monitoring: false" under "modules:"; "policy_papers = off" under "[workstreams]"; "crypto=no" under "Scope
  for ..."; a CSV column headed "in_scope"), never under a key of results ("prior_screening:" over "sanctioned:
  false"); a bare "no" switches only under modules, workstreams or a scope, since "Background checks:" over
  "sanctions: no" reports a finding.
- **Wishes, stances and decisions (review 21).** "Can we drop ...?" asks as "can we skip" does; "we'll live without",
  "can go too" or "as well" after a removal, "anything relating to the election can go", "nothing concerning",
  "nothing relating to", "nothing involving", "won't be touching" and "lose" ("Lose altogether: the executive
  profiles") exclude. "Not interested in", "isn't interested in" and a learner's "not needing" exclude only as the
  team's or the client's stance ("The minister is not interested in the sanctions regime" excludes nothing). A
  decision told as done by the team or the client takes its object out of the scope or the whole product ("our GC has
  struck the police files from the scope"), not out of a part of it or by mistake ("We've removed the police data from
  the summary and moved it to annex B"), and an investment committee and a chairman are the client's people. An order
  to leave something out followed by "and" and something bad that would happen warns against it ("Ignore the forums
  and you'll miss the leak"; "Leave out the police records and the client will sue us"), while a good outcome
  recommends it. "Media monitoring" and "the monitoring" an exclusion covers are the monitoring of the news, not
  "monitoring their accounts" or "the social media monitoring". What is said after "we agreed with the client that",
  "please be advised that" or "note that" opens there, and "under this week's change order" or "out of the whole
  engagement" keeps an exclusion.
- **Pronouns, recaps, signatures and voice notes (review 21).** "That angle" and "that piece" stand for what came before
  as "that" does; a single pronoun does not stand for two things of different kinds ("We discussed the military analysis
  and the bank data; skip that one" excludes nothing); a speaker's name before a colon takes no place in the look back;
  what a phrase is about after its preposition is no referent of its own; and a bulleted line's pronoun may point to its
  own label. A recap that sets what is out beside what is in ("so yeah registry out sanctions and news in") leaves out
  what stands before "out". A sign-off and the signature under it, a disclaimer included, are no part of the request
  ("Follow us on social media" in a footer asks for nothing); the signature opens with a name written as one, so a
  request after a sign-off is still read ("Thanks, ⏎ Keep the forums though."), and a line that asks or keeps ends it
  ("Thanks, ⏎ Ana ⏎ Forums stay in"). A transcribed voice note that runs on without stops is read as sentences opened by
  its spoken markers ("and um", "ok so"), so what one sentence reports ("Ole says ...") does not reach the requests
  after it; an object put first is taken up by the order after it ("the staff and board member profiles skip those
  too"), and a word wanted "for" a use takes back only the sentence before ("the client needs them for the freezing
  application").
- **Records, pasted text and clefts (review 22).** A field of a record set off by bars leaves out only what it names
  ("TASKING 0412 | Szabo Pharma Kft | std IDD | excl. news | T+10 | contact: Reka"), unless an earlier field of the
  line leaves something out too, which makes the line a list of choices. A reason after "already" ("skip KYB, already
  done by the bank's onboarding team") and the client's view after a comma ("client reckons it's all bitter
  ex-employees", only where the view goes on in its piece) end what an exclusion covers; a closing "channel posts
  included" extends it. Pasted text reads as written: HTML entities and line breaks, a word a PDF broke at the end of a
  line, "ain't", a form's examples before a label's colon ("Exclusions (e.g. social media, news): police records"),
  and an aside between dashes right after an exclusion ("please do not - and I know Mattias will grumble - run the dark
  web sweep"), unless the aside sets a condition. "What we don't need from you is X", "It's not X we're after" and "X is
  the last thing we need" exclude X, but not where what is wanted instead follows ("It's not the forums we're after,
  it's the people behind them") and not where the last thing is something that may befall the client ("A police
  investigation is the last thing we need"). "Here's the part we can drop:", "One item we're not doing this time
  round:" and "Leave this out:" carry the exclusion past the colon ("Leave this out of the summary:" only moves it).
- **Helpers, settings and proposals (review 22).** An order passed on to a helper ("please tell them to drop ...";
  "ask the subcontractor in Tallinn to drop ...") is the requester's own, unlike what someone outside asks of the team
  ("The target's lawyers asked us to skip the Telegram channels"). "Untick", "uncheck", "deselect", "toggle off",
  "switch off" and "turn off" leave out a module named by its words or capitals ("Switch off the Open Web module");
  "dispense with" and "do without" exclude, and negated they keep ("don't switch off the live monitoring"; "we can't do
  without the registry"). A proposal answered yes on the next line (a thumbs-up, a tick, "yep") is a decision; one
  answered no, with a doubt or a condition, with a question, or taken back later in the thread is not, and of a
  numbered list of proposed cuts only those answered yes by number are ("1, not sure ... 2, yes, drop it").
- **Decoys (review 22).** Conduct by someone the requester names ("what I don't want is anyone reaching out to their
  staff"; "we don't want to contact the directors"), approximators ("almost no", "next to no"), quoted titles on a
  subject line, an overruled wish ("The CFO wants the crypto out. The CEO overruled him.") and someone else's stance
  ("They're not bothering with the sanctions regime, as far as we can tell") exclude nothing; "Ltd" and "LLC" after a
  name, and "the two independent directors" of a board, name no company records.
- **Events, verdicts and double negatives (review 23).** A head that names what may happen rather than material
  ("another delay on the registry filings", "a repeat of the Telegram leak", "the drama on the forums", "the typo in
  the company name") leaves out nothing it is about. Nor do a verdict on leaving something out ("Not bothering with the
  forums was a mistake last time"; "Skipping the registry cost us the Halden case"), a wish about what someone outside
  the team does ("We don't want the press getting hold of the bank records"), price talk ("Tell them to drop the price,
  not the scope"; "Take 8% off the price", which keeps nothing in either), "no reason not to", "never" or "don't" before
  "without" ("Never publish without the bank data"), and letting someone leave something out ("Don't let anyone turn
  off the live AIS feed").
- **Findings, coverage and clauses (review 23).** A bulleted line that says "no" or "nothing on" in a list whose other
  lines report findings reports one too ("- No arrests of either founder ⏎ - No hits in the sanctions screen"), and so
  do "no arrests" alone and "no flights logged". A finding before ", so" and an order ("Sanctions lists clean for all
  three directors, so skip ... the individual profiles"), what the team or the client already did ("the client
  completed a full KYB in June"), and a statement that someone who does such work already covers it ("their PR agency
  already watches the regional press"; "the client's own threat intel team crawls them every night"; "the provincial
  police have it in hand") only mention their cues, so they keep nothing in. After a comma, a present tense of holding
  or covering opens a clause of its own ("skip the forums, the scope covers registry and litigation"). A table row that
  records a request to leave something out as rejected leaves nothing out; "for the first fortnight" is a time limit;
  the client's "asked that the review exclude ..." is a request; and a reversal ("She reversed that this morning"),
  "ignore that part" and "ignore it" said of someone else's request take back what they point at.
- **Amounts, counts and reasons (review 23).** An amount after a negation leaves out only part ("We don't need a lot of
  news, just the headlines"), while "another set of", "a batch of" and the like read as "more" ("Another set of executive
  profiles is the last thing we need"). A reason after an exclusion that names the same thing in other words, in the
  present tense or about what the client already knows, keeps nothing in ("It's not the share price we're after.
  Nobody on the deal side cares how the stock has done"; "The committee knows the Ghanaian economy better than we ever
  will"), and "in-country" names no country. A scene that names the job may stand before "we can" without a comma
  ("For the Fergana textile mill job we can dispense with the political risk outlook").
- **Senses, handling and owners (review 24).** A cue counts only in the sense that names its category's material. A
  bill, an event, a scenario in a model or a part of the report's layout is no cue: "bill us hourly", "an hourly rate",
  "the payment milestones", "a fixed price", "no currency conversion required", "the base case tab", "the trade fair",
  "no borders on the tables", "no live links", "the source URLs", "no narrative paragraphs", "avoid breaking them across
  pages", "capital letters". Nor is an everyday thing: "chicken stock", "rolling stock", "port with the cheese",
  "watches or fitness trackers", "the outlet behind the projector", "pressure-vessel certificates", "slope stability
  calcs". Research or a study named for another category's subject is that kind of work ("No market research"; "a
  geopolitical study"), so it leaves out that category and no policy research, and "research" beside another verb is a
  verb ("don't research or include any live news feeds"). Copying, forwarding, printing, storing, redistributing,
  editing, reformatting or rewording what is collected is how it is handled ("don't copy, forward or print the
  shareholder registry extracts outside the deal team"; "no copying or forwarding of the director questionnaires"), and
  running or using a tool, or collecting with one, is a rule of method ("don't run a scraper on their site"; "please
  don't use the Telegram bot to pull the channel posts; do it by hand"; "don't crawl the company's site with the tool";
  "No AI-written summaries of the forum posts"). Whoever owns or runs what the head names says whose it is, as a
  possessor does ("the forums run by the cartel"; "the outlets owned by the state"; "the media outlets that the cable
  companies own"; "not even the company's LinkedIn page"), and the staff the reader would put on the work are the
  reader's own team ("we don't need the CVs of the staff you'd put on it"). "No flights needed" is a trip, and "without
  a PO number" or "without a court order" a condition. What "nothing" or a denial names asks for none of it ("No live
  feeds. Nothing real-time, full stop"; "this is not a maritime security exercise, so please leave out the AIS work"),
  and neither do material said to be out of reach ("The port log isn't online") or a step of leaving out that is
  reported ("ok, dropping port incidents"); a bare name that opens a sentence before an exclusion of the same thing
  names what that exclusion is about ("*forums. skip the forums."). A second "to" after "and" shares the first one's
  request ("the client has asked us to leave out the shareholder work, since ..., and to skip any arrest records"), the
  second half of a polite question after "but" asks as the first does ("Can we do the update like last time but without
  the election section?"), and a run-on verb's object stays in its piece ("no ongoing media watch, it's a one-off
  report").
- **Proposals, slices of time and lists (review 25).** A proposal or a change request whose status says it was rejected,
  withdrawn or is still open leaves nothing out ("Proposed: drop the AIS feed. Status: REJECTED"). A slice of time
  between two times or over a holiday or a shutdown is a time limit ("no crypto alerts between Friday 6pm and Monday
  8am"; "skip the hourly feed over the Christmas shutdown"), and so is work someone on the team will pick up later
  ("don't stress about the mining unrest timeline, Camilo can pick it up after his leave"). "Faces no" states a case
  ("satisfy yourself that the firm faces no ongoing police investigations"); "even where" names where something may turn
  up, not more to leave out ("nothing about their children, even where it's on social media"); a format with the
  material kept another way is presentation ("we don't want the shareholder list as a spreadsheet attachment, a table
  inside the PDF does the job"); "drop the port at my place" delivers it; "actually no, we need it" and "scratch that we
  need it" take back the exclusion before them; and a short tag of who said it after a bare "no" makes it their words
  ("No new elections this year, the junta said"), while a passive "what is said" is no such tag. Short items closed by
  "all that", "the lot" or "etc." go on with the exclusion before them, however long its item ("and the whole
  macroeconomic section, GDP, inflation, all that").
- **Feedback, versions, tickets and carried requests (review 26).** Praise or a verdict on work already done leaves
  nothing out ("No complaints about the ownership chart"; "No notes on the sanctions screening"; "no need to touch the
  social media section"). An exclusion for one version of the product, where a sentence near it gives another version
  all of it, is presentation ("for the one-pager to the CEO, leave out the AIS charts ... The analysts' version keeps
  everything"; "Works council copy: no employee names ... HR gets the unredacted version"), and so is placing something
  elsewhere in the product ("DON'T: put the mine's share price in the summary, it's in the annex already"). A list of
  "no"s after a sentence that says what kind of entity the subject is lists what it has none of ("Ngozi Adeyemi Trading
  is an unregistered business ... No shareholders, no board, no subsidiaries"), and what a description says something
  has none of is only mentioned ("a one-man sole trader with no employees"; "Liechtenstein has no military"), as is
  "nothing to watch". "We don't need both" leaves one in. A web address, an email address, a file's path or name and a
  chat channel's name are names ("/Clients/Marlowe/no_social_media_FINAL.docx"; "#no-feed-alerts"), and so is a setting
  a tool shows ("has 'exclude news' ticked by default"). Under a label of what is left out, a guess or an item still to
  be confirmed leaves nothing out ("Out of scope: [TBC, maybe social media?]"). Profiles of directors are people's, so
  "Director profiles: not required" leaves the registry in; a subject named before the kind of study it is the topic of
  stays in ("leave out the economic impact studies"); economists who "live and breathe" something, an event that "is
  today" and a skipped call, webinar or meeting are no cues of material (not a port call or an earnings call). Decisions
  written as nouns read as the orders they settle when approved, agreed or confirmed ("Removal of the crypto exchange
  tracing: agreed by all three sponsors"), not when pending, rejected, conditional or someone else's ("Exclusion of the
  protest leaders from the amnesty: confirmed, per the AG"); so do tickets and cards closed as won't do, descoped or out
  of scope ("GRID-210 Coup risk scenarios | Won't do"; "moved 'Telegram and VK channel sweep' from Doing to Descoped"),
  not those blocked, deferred, done or closed as duplicates. The team's own decision told as it is made excludes ("we're
  descoping the crypto and banking angles"), though not one on a price or on something replaced by a new one ("we're
  dropping the price to win the bid"; "scrap the old vessel tracker and build a new one"), and so do "cancel", "cease",
  "wind down", "unsubscribe from" and "negative on" before a piece of the work, "neither ... nor ... are needed" and
  "none of the ... are needed". A sentence that opens "the same goes for", "same for" or "ditto" carries the exclusion
  before it over, unless it holds a time limit; "X in" after an exclusion keeps X in ("usual minus the commodity prices,
  Telegram in"); "for the next round" is the work at hand; and a sentence that opens "actually scrap that", "wait, no"
  or "scratch that and ..." takes back the order just before it, as "it stays in" does, an order whose "out" follows its
  object included ("Leave the forums out. Actually scrap that."), while "It's not the bank records we're after. It's the
  vessel data" is a contrast across two sentences. A spoken correction of what an order left out takes the order back
  and leaves out what it names instead ("Skip the forums. Sorry, no, I mean the news."; "can you leave out the political
  stuff... sorry, no, I mean the policy stuff"), only after the team's own order and only where it names a thing ("I
  mean, they're useless anyway" is a remark), and a "no" to a proposal to leave something out keeps it ("Drop the crypto
  stuff? No.").
- **Formatting and pasted text (generated checks).** What a request excludes no longer depends on how it was typed or
  pasted. Windows line breaks read as plain ones; non-breaking and other wide spaces, curly quotes, soft hyphens,
  zero-width spaces and a byte-order mark read as what they stand for; spaces at the end of a line go, a run of spaces
  between words reads as one, and a margin every line shares is no indent. A blank line between a label and its list or
  before a nested exception is closed up (one between two lines of the same level still ends a list). A dash that opens
  a line is a bullet, and an em dash or two hyphens set between words without spaces stand apart ("Drop the political
  angle—registry filings and director lists more important"). A greeting that opens a line stands on a line of its own
  ("Hi Ana, never use the forums"), and the team or the client greeted at the top ("Hi team,") does not make a later
  quote the team's own words; a "thanks" or a pictograph typed after the last words of a line stands apart ("photos of
  officers: no Thanks."; "Yusleidy: no 🙏"). The names, addresses and times on the header lines of a forwarded email or a
  memo are only mentioned ("To: Research <research@example.com>" asks for no research). A text typed all in capitals
  reads as typed in lower case, and in a text typed without capitals (the capitals of a greeting, a signature or a
  forwarded email's header lines aside) a word that is no cue and no word of reference, time or the work may name the
  subject or the place an exclusion is limited to ("for velora pharma only, skip the director profiles"; "skip the court
  filings outside ishara province"), and a name that is also a cue is told by how it is used: after "loop in" ("don't
  loop in bill from legal"), as a possessive with no article ("leave out shell's nigerian joint ventures"), with a
  person's pronoun after it ("skip bill - he's on leave") or by the word after it ("the state street custody data";
  "check your outlook invite"). Punctuation that a writer may leave out or change keeps its reading too: an exclusion
  for one subject or one stretch of time without its comma ("For Acme only skip the crypto stuff"; "This week only skip
  the hourly feed"; "For the next two months skip the forums"), the short findings after a full stop on a line of
  results ("Screening results: no sanctions hits. No shell company indicators."), a move to another part of the product
  in the next sentence ("Do not include the full shareholder register in the body. Put it in the annex."), a label of
  results or logistics set off by a dash ("Findings - no news coverage of the coup") and an order of the work after a
  one-word object in a run-on ("Skip blogs map the directors"). Two checks wrap every labeled intake in 42 changes that
  leave its meaning alone, among them a greeting, a sign-off, a closing "Thanks.", Windows line breaks, double spacing,
  non-breaking spaces, curly quotes, trailing spaces, dashes without spaces, dash bullets, margins, a byte-order mark, a
  closing emoji, a forwarded header, lower case and capitals. None adds a false exclusion, except lower case or capitals
  on a name that reads as a negation without its capitals ("Track No Kings protest narratives"), and none adds a missed
  exclusion, except blank lines inside a list and lower case or capitals where the capitals mark a speaker, a section or
  a name (see the known limits below).

Words in a negated or narrowed span are also left out of the text the semantic model compares (`semanticUnits`).

- Categories the doctrine supports are primary. With no UI selection, they are the whole answer.
- Categories only the toggles support are kept as secondary. When the text is heavy doctrinal language (a score of 2 or
  more), the result notes that the text takes priority.
- A category the text excludes is removed even when a toggle selected it.
- With no doctrinal match, the toggles lead, and a category found only by similarity joins them as primary only when its
  text score beats a toggle's 0.2. With nothing at all, nothing is routed and the operator is asked.

### Layer 1: workspace history

`resolveIntakeWithHistory(intake, recentWorkspaceHistory)` handles shorthand and zero-context prompts ("Run it", "Check the
tags", "same again for Niger"): eight or fewer content words, or a reference back such as "it", "same" or "again". When such
a prompt names no heavy doctrine, it inherits the categories of the last three workspace missions, weighted 0.5, 0.3 and
0.2 by recency (a secondary category counts half). A category reaching 0.5 becomes a primary routing vector and one
reaching 0.2 a secondary one; the prompt's own exclusions still apply, and a detailed prompt is never overridden. Missions
pass no workspace history (owner instruction, 2026-10-03: only the mission at hand is contemplated during an execution), so a
mission routes on its own intake; the layer remains for the routing benchmarks and simulation.

### Layer 2: hybrid score

Every category is scored `Final = 0.5·V + 0.3·L + 0.2·U`:

- `V`, semantic anchor score: the best cosine between any clause of the prompt (with negated words removed) and the
  category's anchors, embedded by a local all-MiniLM-L6-v2 model and rescaled between a floor and a ceiling.
- `L`, doctrinal lexicon weight: the capability's matched term weight over the heavy threshold, capped at 1.
- `U`, UI toggle bias: 1 when a feature scope or collection focus selects the category.

A text part (`0.5·V + 0.3·L`) of 0.15, the weight of one cited term, infers the category. A doctrinal match always infers
its categories; a category found only by similarity must also be the strongest text category. The floor (0.15), ceiling
(0.8) and margin (1) in `doctrinal-capabilities.json` were chosen by `pnpm gridlock:calibrate` on the tuning benchmark.

**The model.** `semantic.ts` runs the int8 ONNX export of sentence-transformers/all-MiniLM-L6-v2 (Xenova revision
`751bff3`, SHA-256 pinned) on the WebAssembly build of ONNX Runtime with one thread, inside the server process: no mission
text leaves TraceGrid and no network call is made. Each text is embedded on its own, because the int8 model quantizes
activations over a whole batch, so a text's vector never depends on what else was embedded; the same text gives the same
vector on every machine. Loading takes about 0.35 s and a clause about 8 ms. The model ships in the repository as six
offline archives in `data/models/all-MiniLM-L6-v2/` (about 21 MB of text), restored by `pnpm data:restore` at install
and build like the research data, and copied into the standalone server by `next.config.mjs`. `pnpm gridlock:model`
fetches and verifies the pinned files when the model is updated; `pnpm data:pack` then rebuilds the archives. If the
model cannot load, Layer 2 falls back to the lexical vector space (TF-IDF over the doctrine and the Mission Tool Map's
texts) and the routing notes say so.

**The anchors** (`semanticAnchors`) are the owner's everyday phrasings in `semantic-anchors.json` (Financial Markets,
Geopolitical Risk, Crime & Public Safety, Information Integrity) and the routing capability vocabulary in
`data/routing/capabilities.json`: each capability's label, description, seed phrases and paraphrases, under the category
of its registry cluster. Doctrine already scores through `L`, and doctrinal phrases and tool names that stand for several
categories blurred the space: adding them cost two to five points of first-choice accuracy on the tuning benchmark. The
held-out benchmark paraphrases are never anchors.

### Layer 3: spelling

Words of the 85 distinct doctrinal terms are also matched by sound: a Metaphone match allows one edit per three letters
("survelence", "indicashuns"), and a Soundex match with the same first letter allows two edits on words of eight or more
letters ("propagamda"). A one-edit typo of any word GRIDLOCK reads is still corrected, the words of the exclusions
stated after their object included ("not requried"), but no word becomes an affirmation's word or a short opening
negation ("minus", "drop", "forgo"), so "untuned" is not read as "unturned" nor "Mingus" as "minus". `real-words.json`,
built offline from the hunspell dictionary by `pnpm gridlock:real-words`, lists 646 English words a correction would
otherwise turn into doctrine or a negation, from the dictionary's words and their suffixed and prefixed forms
("warming", "influenza", "interest"), and those are never corrected. Every correction is shown in the result's notes.

## The Mission Tool Map field

`Abstract_MCP_Category` is a single select limited to the 11 categories (`fldAbstrMcpCategory`, database column
`Abstract_MCP_Category`). It is mandatory once filled:

1. `pnpm gridlock:migrate-tool-map` creates the field, fills every row that has no category, and makes the field
   not-null. It takes the token as `TEABLE_APP_TOKEN` or `TEABLE_TOKEN`. `--defer-required` leaves the not-null step to
   the first sync after this code is deployed; `--recategorize` also replaces categories already set in the table.
2. The tool map sync writes a category on every new row and makes the field not-null once every row has one. Postgres
   refuses the constraint while any row is empty, and the app writes the table without the field until it exists, so an
   older deployment never breaks.
3. A category set in the table is kept by the sync, so an administrator can move a tool to another category without a code
   change.
4. Teable exposes no API for filter indexes: in the admin panel, open Table search and indexes, then Mission Tool Map,
   then Filter / sort indexes, and create the index on `Abstract_MCP_Category` (or accept the plan-backed recommendation).

The migration ran on the live table on 28 September 2026 with `--defer-required`: the field was created and all 228 rows
were filled (Open Web Intel 128, Media Extraction 97, People Sourcing 3). It stays optional until this branch's first sync,
because the deployed app still creates rows without it. The index in step 4 is still to be created.

A row's category comes from the first rule that applies in `tool-taxonomy.json`: its tool key pattern
(`provider_rtrvr-mcp:*`), its server in the owner's list, its registry cluster, the category its own words match most, then
Open Web Intel. New registry servers need no edit; the social-signals cluster maps to Open Web Intel.

Connected API and Teable-managed tools whose results render in TraceGrid get rows too (`renderableApiTools`). They use the
same category rules and list the agents that may use the connection, so GRIDLOCK assesses them like MCP tools. A tool
whose result stays in the provider's own dashboard gets no row. With the app's eight API providers in the snapshot, the
21-case matrix and the gold-set scores are unchanged. After deployment, the first sync adds the connected API tools' rows
to the live table.

## Binding and the planner

`bindTools(result, teableToolMapReader)` selects rows by category from the live table. PASS means every category bound
a connected tool; PARTIAL means some categories have only planned servers, or none, beside at least one usable tool; FAIL
means nothing usable was found. Account, credit, health and work-queue tools ("get current credits", "check health", "abort
actor run") stay bound but sort after the tools that collect; a tool that reports a status it collects ("get aviation
status", "health signals") or carries a price note ("· 15 credits") is a collection tool.

Every catalog the interactive Mission Conductor builds (planner draft, Conductor plan, plan discussion, agent assignment
and a collector's fallback tool) comes from `routeMission` in `planner.ts`, one routing per step:

1. The mission's wording, analytical features and collection focus (including the focus its selected sources imply) and
   its workspace history are resolved by the gateway, using the Mission Tool Map's texts for Layer 2.
2. The Mission Tool Map is read by the resolved categories. Only rows found that way reach the planner, in category order,
   each labeled with its category. The next two categories by text evidence are bound as candidates, which on the
   benchmarks raises the share of intakes whose expected category is bound from about 50% to 71%.
3. A resolved category with no connected server becomes a plan gap, and open-source collection (the doctrine's covering
   discipline) is bound so collection can still proceed; the routing is then PARTIAL, not FAIL, because a usable tool is
   bound. When nothing resolves, or nothing usable is bound at all (a housekeeping tool such as "check crawl status"
   collects nothing), GRIDLOCK routes no tool: a missing category authorizes no connected tool, since a routed tool runs
   without exact-task approval. The routing stays FAIL, the text's exclusions stay on its record, and `routingGaps` tells
   the owner that the mission has no usable collection tool. Only the tools that collect the Source Scope inputs the owner
   selected are still routed, even in an excluded category; a housekeeping tool never is.
4. The web collector's reader and fallback come from the rows' capability text ("Primary web collector", "the reader for a
   proxy or a page that is hard to navigate") and category, not from server names in code.

So a tool added, moved or deleted in the table reaches the planner, and the screens that show its plan, without a code or
frontend change. The split ops and command tool authority rule calls in `interactive.ts` are unchanged; the owner
authorized this change to `interactive.ts` on 28 September 2026.

## Tool coverage and TraceGrid split ops

GRIDLOCK decides which tools a mission may use; GRIDLOCK tool coverage (`lib/tracegrid/conductor/tool-coverage.ts`)
decides how many of them each agent runs. The planner proposes at most eight tasks, one tool each, so without it an agent
ran only the tools its own tasks named and could never reach the 16 required tools that start TraceGrid split ops.

Coverage runs on every proposal and on every revision from the plan discussion, before the owner reviews the plan:

1. Every agent the proposal tasks gets one task on each other relevant MCP server GRIDLOCK routed for it: a server with a
   collection tool listed for that agent that mission tool containment allows, whatever its effect. Account, credit and
   health tools never count. The server's most necessary tool runs: required categories first, then GRIDLOCK's category
   order, the mission's own words, free reads, page readers and catalog order.
2. A server is required when GRIDLOCK bound it in a resolved category (primary, secondary, or the covering discipline for
   a category with no connected server). Servers found only in candidate categories are relevant but not required.
3. When the proposal's tools plus the required servers are 15 or fewer, the agent also runs its next most necessary tools
   until it holds 15, taking every other relevant server first. Relevant servers left out are listed for the owner.
4. When more than 15 are required, the reviewed plan holds up to 30 of them, one per server. At assignment the unchanged
   governed allocation puts the agent into split ops: replicas 1 to 16 hold 15 tools and replicas 17 to 32 the rest.
   Required servers beyond 30 are listed for the owner.
5. A tool GRIDLOCK routed runs without the owner's exact-task approval, whatever its effect: at assignment each mission
   grant records the routing, and the runtime honors it (see `docs/governance/agent-execution/README.md`). Mission tool
   containment still refuses automations, outbound actions and changes to external records; coverage lists those tools
   instead of adding them. In a routed run the planner sees only tools GRIDLOCK routed, so nothing waits for approval.
   With no GRIDLOCK routing at all, coverage adds only read-only tools and any other tool waits for exact-task approval.
   A proposal task on a tool TraceGrid cannot call, such as a reference lookup, is removed with a note.

Each tasked agent gets one line under the plan's coverage gaps and Conductor decisions. The accepted plan is what runs; a
server that becomes relevant after acceptance is reported at assignment and runs after a replan. Reviewed plans use
`reviewedPlanSchema`, which allows the coverage tasks; the planner's own proposal stays at eight tasks.

`pnpm test:tool-coverage-10k` routes 10,000 simulated missions: the 21 cases and the frozen gold set, on the production
snapshot, the snapshot with catalog servers connected, and moderate, dense and saturated synthetic registries. Each also
holds the app's eight API providers as Mission Tool Map rows. It runs the production planning catalog, wide net, coverage,
plan validation and split ops allocation, and recomputes every rule independently. On 28 September 2026, with GRIDLOCK
routing every tool and replacing the owner's approval, it passed with no violations in under four minutes:

| Measure | Result |
| --- | --- |
| Missions with a plan | 9,881 of 10,000 (119 had no collector for the selected sources) |
| Tasked agents | 45,382, averaging 11.87 tools |
| Agents under 16 required servers that ran every one | 44,126 of 44,126 |
| Agents in split ops | 1,256 in 697 missions, 77 at 30 tools with 360 more required servers reported |
| Relevant servers run | 93.7%; every one left out was reported |
| Tool uses that are not read-only, run without approval because GRIDLOCK routed them | 116,231 |
| Tasks that wait for approval | None: in a routed run the planner sees only tools GRIDLOCK routed |
| Owner revisions coverage was applied to again | 948 |

The production snapshot never needs split ops today: its largest requirement is 11 servers, for Entity and Record
Research. The 21-case matrix and the gold-set scores below are identical on `main` and with coverage in place.

## Verification

`pnpm gridlock:simulate` runs 21 messy intakes (empty UI, conflicting toggles, formal terminology, typos, negations) and
prints the diagnostic matrix; `pnpm test:gridlock-gateway` asserts the same checks. All 21 route to the expected doctrinal
capability and category.

| Tool Map | PASS | PARTIAL | FAIL |
| --- | --- | --- | --- |
| Snapshot of the app's providers, the native tool rows and the registry's planned servers | 15 | 5 | 1 |
| The same once the FBI Crime Data Explorer and the native Google Fact Check call are connected (`--connect-catalog`) | 21 | 0 | 0 |

The simulation holds no mock rows. `--connect-catalog` adds only what connecting changes: the tools the provider catalog
registers for a catalog server the app has not connected yet, by the names it allows (for the FBI server, its six reviewed
tools), and the native tool rows, which become active. Missions 6 and 8 then bind `native:google_fact_check` in
Information Integrity. In the snapshot, where neither is connected, missions 3, 5, 6, 8 and 21 stay PARTIAL and 19 FAILs.
`--live` reads the live table, which holds the 10 connected servers' 228 tools (Open Web Intel, Media Extraction, People
Sourcing) and the planned native row, until the first sync after deployment adds the registry's planned rows.

Without the model, reading an intake takes about 3.6 ms on the labeled sets (median intake 150 characters; 99% under 14
ms), against 1.4 ms for the original gateway measured back to back on the same machine. The cost grows with the text: a
16,000-character request, the longest request text the mission form accepts, takes about 150 to 400 ms as a table, a
checklist, a bulleted list, a pasted config, an email or a voice note (10 to 170 ms for the original), and about 1.6
seconds in the worst case found, one unpunctuated run of thousands of negations. Fuzzed input (12,000 intakes cut,
spliced and repeated from the labeled sets) never throws.

## Servers for Crime & Public Safety and Information Integrity

A Mission Tool Map row becomes active only when an administrator connects its server and TraceGrid discovers its tools, so
the sync never writes an active row for a server that is not connected.

**FBI Crime Data Explorer (`fbi-cde-mcp`)** is a catalog provider: the open-source Pipeworx pack
(github.com/pipeworx-io/mcp-fbi-crime) at its hosted endpoint `https://gateway.pipeworx.io/fbi-crime/mcp`, public and
keyless, serving FBI CDE data from api.usa.gov. The gateway lists 42 tools; TraceGrid registers only the six crime-data
tools (`list_agencies`, `get_agency`, `national_estimate`, `state_summary`, `agency_summary`, `list_offense_slugs`), all
read-only and categorized Crime & Public Safety, with the owner's capability text. Connect it under Integrations; the next
sync writes its rows, and missions 3, 5 and 19 bind a connected tool. Queries go through a third-party gateway.

On 28 September 2026 its `national_estimate` returned `from` and `to` as text where its own output schema declares numbers.
The MCP client checks results against the declared schema, so TraceGrid records that call as a provider error ("does not
match its own declared output schema"), not as an uncertain call: the mission notes the gap, the collector tries another
reviewed tool, and the run continues. `list_agencies` returned data the same day.

**Google Fact Check API (Native)** replaces the AG2 server, which was self-hosted only and took the Google key as a tool
argument. TraceGrid calls `claims:search` itself (`lib/tracegrid/native-fact-check.ts`). It is one read-only GET whose only
inputs are `query`, `reviewPublisher`, `maxAgeDays` and `languageCode`. The Teable secret `GOOGLE_FACT_CHECK_TOOLS_KEY` is
sent only as the `X-Goog-Api-Key` header; `docs/supplied-provider-integrations.md` has the details. The call is this
Mission Tool Map row:

| Field | Value |
| --- | --- |
| Tool Key | `native:google_fact_check` |
| Tool Name | Google Fact Check API (Native) |
| Provider | `native_platform` |
| Remote Name | `fact_check:search_claims` |
| Effect | `read` |
| Agent IDs | `a3,a8` |
| Capability | Programmatically queries global cross-referenced verification items and truth verdicts using the Google Fact Check Explorer ecosystem. |
| Parameters | `query, reviewPublisher, maxAgeDays, languageCode` |
| Tool ID | `tool_native_gfactcheck_09282026_info_integrity` |
| Connection ID | `provider_google-fact-check-api` once connected |
| Renderable | `true` once connected and checked |
| Abstract_MCP_Category | `INFORMATION_INTEGRITY`, by the taxonomy's tool key rule |

The sync writes the row every time, and the migration inserts it when it is missing. GRIDLOCK reads it by category like
any other row. The planner filters, labels and ranks it exactly as it does MCP tools.

Like an MCP row, it is renderable only while its connection is enabled and has passed its check. Until an administrator adds
Google Fact Check API (Native) under Integrations and Test connection succeeds, the row is planned. GRIDLOCK then reports
Information Integrity as a gap instead of binding a call that cannot run.

`read` is TraceGrid's read-only effect: the runtime skips per-task approval only for `read`. The Mission Commander cannot
assign itself a tool that is not MCP, so the row lists only `a3` and `a8`. Validation inherits the tool from the collector,
as it does for MCP rows.

## Deployment

1. Installs and builds restore the model archives offline (`pnpm data:restore` runs at postinstall and before
   `next build`), and `next.config.mjs` copies the model and the ONNX Runtime WebAssembly files into the standalone
   server. A fresh clone restores and verifies all 16 archives, including the six model parts.
2. `pnpm gridlock:verify-tool-map` checks the live table without changing it. The field must exist as a single select of
   exactly the 11 categories that refuses new options, every row must have a category, and every native tool row must be
   present. Then the table is ready for NOT NULL.
3. Once this code is deployed, `pnpm gridlock:migrate-tool-map` inserts any missing native tool row, fills any row created
   since, makes `Abstract_MCP_Category` NOT NULL, and re-reads the table to confirm; it exits with an error otherwise. The
   first Mission Tool Map sync after deployment does the same on its own and adds the planned registry rows. Running the
   enforcing step before deployment would make the older deployment's new rows fail, so the live runs used
   `--defer-required`. On 28 September 2026 that run inserted `native:google_fact_check`, and verify-tool-map then
   reported 229 rows, all categorized. Until this code is deployed, the older deployment's sync deletes rows it does not
   write, so the row can disappear again; the first sync after deployment writes it back.
4. The filter index on `Abstract_MCP_Category` is still to be created in the Teable admin panel.
5. Add Google Fact Check API (Native) under Integrations and choose Test connection. With `GOOGLE_FACT_CHECK_TOOLS_KEY`
   granted to the app, and the app republished so the published runtime has the value, the check passes. The next sync
   then makes `native:google_fact_check` renderable, and fact-checking missions such as 6 and 8 bind it.

Three conductor tests fail on this branch and on its base alike (`tracegrid-diverse-mission-gauge`,
`tracegrid-engine-million`'s controlled missions, `tracegrid-simple-scope-100k`). Their fixtures use a generic MCP
connection with no registered domain; under the locked command tool authority rule such a connection stays closed to
specialists until an administrator selects agents for it, so the Conductor's readiness check finds no assignable tool.
The gap is in those fixtures, not in GRIDLOCK or production data.

## Accuracy on exclusions

The exclusion rules are measured on labeled intakes kept with the review notes, outside the repository and its routing
benchmarks: hand-labeled corpora written before the reviews, and the review halves, each written blind to the labeling
spec (from the twelfth review on, frozen with a SHA-256 record before the gateway first read it). A false exclusion
removes a category the operator wanted, so it is the error that counts; a missed exclusion leaves a category in.

| Labeled set | Intakes | False exclusions, original gateway | Missed, original | False exclusions now | Missed now |
| --- | --- | --- | --- | --- | --- |
| Hand-labeled corpus | 135 | 45 | 9 | 0 | 5 |
| Independent corpus | 319 | 84 | 118 | 0 | 55 |
| Probes | 16 | 6 | 0 | 0 | 0 |
| Blind sets 2 to 5 | 1,463 | 265 | 369 | 0 | 126 |
| Review 7 sets | 157 | 15 | 67 | 0 | 8 |
| Review halves 11 to 26 (32 halves) | 4,930 | 1,487 | 1,859 | 1 | 411 |

The review halves were tuned on after their first run, so their current figures are not a held-out measure. The first
run of each half, before any change was made for it, is:

| Review | Half | False exclusions (cases) | Missed exclusions |
| --- | --- | --- | --- |
| 11 | A / B | 5 (5) / 142 (124) | 19 / 1 |
| 12 | C / D | 11 (11) / 16 (14) | 25 / 25 |
| 13 | E / F | 22 (19) / 12 (11) | 56 / 35 |
| 14 | G / H | 25 (23) / 6 (6) | 71 / 60 |
| 15 | I / J | 4 (4) / 14 (14) | 47 / 31 |
| 16 | K / L | 2 (2) / 5 (5) | 35 / 54 |
| 17 | M / N | 9 (9) / 40 (37) | 65 / 34 |
| 18 | O / P | 10 (9) / 17 (17) | 38 / 47 |
| 19 | Q / R | 12 (9) / 9 (9) | 43 / 30 |
| 20 | S / T | 12 (10) / 3 (3) | 17 / 24 |
| 21 | U / V | 2 (2) / 3 (3) | 13 / 57 |
| 22 | W / X | 2 (2) / 4 (4) | 49 / 35 |
| 23 | Y / Z | 12 (8) / 7 (6) | 21 / 40 |
| 24 | AA / AB | 16 (12) / 14 (12) | 32 / 27 |
| 25 | AC / AD | 4 (3) / 11 (9) | 17 / 25 |
| 26 | AE / AF | 11 (10) / 5 (5) | 33 / 45 |

The halves of the twentieth to twenty-sixth reviews hold 100 intakes each.

Each round's themes were chosen to probe what the previous rounds had not seen, so the first-run figures do not fall
steadily: in 31 of the 32 halves the gateway made a false exclusion in 1% to 18.5% of a half's intakes on first reading
(median 5%; 12%, 12%, 3%, 9%, 10% and 5% in the last six), against 6% to 40% (median 22%) for the original gateway on
the same halves. The exception is the eleventh review's half B, written as decoys: the gateway of the time read 124 of
its 160 intakes as exclusions, against 87 for the original, and it now reads none. The one false exclusion left on the
tuned halves is a compound whose first noun names the subject ("leave out cartel payment ledgers" also leaves out crime
and public safety). Commas carry where an exclusion ends: with every comma taken out of the 9,054 labeled and test
intakes, 64 exclude something they should not, as the exclusion runs on into a contrast, a reason or the next request
("Skip the stock prices not the beneficial owners of the Cyprus holding network"; "Exclude Telegram we monitor it
separately"; "No crypto Telegram in"); and a dash in place of the colon after a speaker, a subject or a claim to check
is not read as that colon, which costs 16 ("Khaled - only if the client signs off"; "Mzansi only - skip the court
filings"). Known limits that make missed exclusions: "the former", "the latter" and ordinal references ("the second
one", "the last two"); an exclusion inside a quote attributed to someone named only by role; requests restated from
another language or mixed with one ("Pas de disinformation work"); numbered options answered by number outside a list of
proposed cuts ("let's skip 1 and 2"); proposals answered across a long thread, or put as "OK to leave out ...?" or
"proposing we cut it"; typed-out settings screens, config diffs and tables whose decision column says "out" beside a
reason; a condition reported as met later in the text ("drop the vessel tracking once the sale completes ... the sale is
done"); a softened order ("I'd be inclined to drop the executive profiles"); an emphatic "Do stop ..."; a reason that
names another cue of the same category in a shape the gateway does not read as a reason, which keeps the category in, as
does feedback on earlier work, a concession or talk of the tool's defaults that names one ("although the forum scraping
did turn up two good leads ... leave the forums out"); "none of" before a list with no verb of need ("None of the
leadership or staff profiles this time"); rare slang ("86 the think-tank stuff"; "let's can the leadership profiles";
"knock ... on the head"; "take ... off the board"); DO and DON'T lists, decisions in an AI notetaker's summary, a radio
"NEGATIVE on ..." and an order to delete a paragraph ("Delete para 4(c)"); rhetorical questions that carry the object
("Why would we pay someone to read the papers for us? Drop the monitoring."); an exclusion of an investment committee
named only as "the IC", which may as well be the intelligence community; voice notes whose markers do not break their
run-on; and, in a text typed without capitals or all in capitals, exclusions whose speaker in a chat, lettered section
or named brief only the capitals mark ("tomasz: do we bother with the executive bios? leilani: no"; "excluded from the
almaty brief").

## Accuracy on general intakes

`pnpm gridlock:evaluate` scores category routing on the routing benchmarks, taking each label's category from its registry
domain. These are general intakes, most without doctrinal wording, so they measure how far GRIDLOCK reaches beyond doctrine.
Validation set (`gold-simulated.jsonl`, 2,000 intakes, never used for calibration):

| Gateway | Exact primary categories | First primary correct | Expected category bound | Planner binding (with two candidates) |
| --- | --- | --- | --- | --- |
| Doctrine only, before Layers 1–3 | 22.4% | 40.2% | 36.3% | |
| Lexical vectors over doctrine and Mission Tool Map texts | 25.6% | 46.9% | 48.9% | 70.3% |
| all-MiniLM-L6-v2 semantic anchors | 38.6% | 79.8% | 71.7% | 90.7% (3.6 categories per intake) |

The planner reaches the tools for the expected category on 90.7% of held-out intakes. Most benchmark conditions are built
from the same capability vocabulary the anchors use; the held-out paraphrase condition avoids it, and there the semantic
layer puts the expected category first on 86.5% of intakes and binds it on 87.0%. The gateway's own primary set is exact on
38.6%: it often adds a toggled or second category beside the right one, which the planner tolerates but the strict measure
does not. Typos and shorthand remain the weakest condition (48% bound by the gateway alone). Before the review rounds the
semantic row read 37.1%, 76.9%, 71.0% and 90.5% (3.7 categories per intake), with the held-out paraphrases at 80.5% first
and 86.0% bound; the rounds changed no weight or threshold, and the validation set was not used to choose any rule.
