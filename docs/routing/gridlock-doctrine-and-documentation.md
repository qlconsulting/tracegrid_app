# GRIDLOCK: doctrine, documentation and the path to 90%

This note records the September 2026 review that tightened GRIDLOCK for its U.S. government audience: the defense and
intelligence doctrine it now follows, the MCP documentation it was expanded from, the relationships the review surfaced,
and what was measured about raising exact accuracy from the low 70s to 90%. Every accuracy figure comes from development
samples (seed 555, 3,000 missions). The frozen simulated gold set was not scored or read.

## Where accuracy stands

The router scores 70.8% exact on development missions (71.35% on the frozen gold set at the last gate). Split by the
evidence the generator wrote for each mission:

| Missions whose capabilities are named by | Share | Exact |
| --- | --- | --- |
| Seed or curated words | about 62% | 87.6% |
| Only held-out paraphrases (wording the lexicon never saw) | about 33% | 48.5% |
| No words at all (a collection focus or source checkbox only) | about 5% | 13% |

Paraphrase-only missions cause about 80% of the errors. About 5% of missions ask for a capability they never mention,
so no router can reach 100% on this answer key; the ceiling is about 95%.

## Levers measured

| Lever | Development exact | What it costs |
| --- | --- | --- |
| Router as configured | 70.8% | |
| Heavier keyword, cue and deliverable weights | 69.6% to 70.2% | Stray keywords start routing (false additions 6.3% to 11.1%) |
| Stronger domain corroboration | 70.9% | Breaks the unrelated-attachment property |
| Local embedding layer (bge-small) with abstention | 73.1% | Paraphrase-only 48.5% to about 56%; false additions 8% |
| LLM (GPT 5.6 Terra through the Teable AI proxy) alone | 35.7%, 57.7% with a strict prompt | Finds 85% of asks but adds support capabilities (precision 62% to 76%) |
| Lexicon, and the LLM only when the lexicon routes nothing | 82.7% on a 300-mission sample (lexicon 73.7% on the same sample) | A model call on roughly one mission in five; not deterministic |
| Doctrine and documentation (this review) | 70.8%, unchanged on the same missions | Fixes government-style misroutes; route-nothing sentences routed fall from 2 of 40 to 1 of 40 |
| Documentation terms promoted without review | 70.0% | Sentence fragments and misfiled terms route; not shipped |

The current weights are already the best trade-off for this answer key, and vocabulary alone does not close the
paraphrase gap: held-out paraphrases are everyday English, not doctrine or provider jargon.

## Path to 90%

No single lever reaches 90%. The measured combination that can:

1. **Consult a model only when the lexicon routes nothing** (+9 points measured). Keep the lexicon's decision whenever
   it routes; drop the model's generic support capabilities (web search, profiles, company data) unless they are the
   only ones it names.
2. **Complete multi-capability missions.** When the lexicon routes one capability but a sentence carries no lexicon
   evidence, ask the model about that sentence only. Estimated +2 to 3 points.
3. **Stop scoring capabilities a mission never mentions.** About 5% of missions carry an answer the text cannot
   support. Scoring them on what they do say is an evaluation fix, worth roughly +3 points. It changes the gate, so it is
   the owner's decision.
4. **Grow the calibration corpus offline**, measured the same way as the first corpus, to lift lexicon-only recall and
   lean less on the model.

Together these project to about 86% to 90%. Reaching 90% needs all four; items 1 and 2 add a model dependency to
routing, which GRIDLOCK has avoided so far.

## Doctrine reviewed

Full text was read from the DoD Dictionary of Military and Associated Terms (June 2025 and November 2021), ADP 1-02
Terms and Military Symbols, FM 3-90 Tactics (security and reconnaissance chapters), FM 2-0 Intelligence (October 2023),
ATP 2-01.3 Intelligence Preparation of the Battlefield (with change 3, 2025), JP 2-0 Joint Intelligence, JP 2-01 Joint
and National Intelligence Support, JP 3-25 Countering Threat Networks, ATP 5-0.6 Network Engagement, JP 3-60 Joint
Targeting, ATP 2-33.4 Intelligence Analysis, ATP 2-22.9 Open-Source Intelligence (2012) and the CIA Tradecraft Primer.
ICD 203 and ICD 206 were available only as summaries, and ATP 2-22.9-1 (2023) has no public download.

### Words whose doctrinal sense differs from their routing

Of GRIDLOCK's terms and action verbs, 54 are also DoD-defined terms. The ones that misrouted government wording:

| Word | Routed to | Doctrinal sense | Now |
| --- | --- | --- | --- |
| assault | crime incidents | An attack on a local objective (JP 3-18) | "Assault the compound" routes nothing; "assaults rose" still routes crime incidents; military context counts against crime incidents |
| technical analysis | stock technicals | Imagery interpretation (JP 2-03) | Munition, debris and imagery context counts against stock technicals |
| validate | fact-checking | Target validation: the commander's criteria, law of war and rules of engagement (JP 3-60) | "Target validation" and target lists route nothing |
| search | web search | A physical search of an area (JP 3-50; cordon and search) | Cordon and search, search and rescue and personnel recovery route nothing |
| interdict, seize, raid, ambush | recognized, but capability words in their objects still routed | Tactical mission tasks (ADP 1-02) | Their objects no longer route, up to the next clause |
| warning order | threat monitoring | A planning directive (JP 5-0) | Claims its words and routes nothing |
| air assault, assault force, assault element | crime incidents | Tactical terms (JP 3-18, ADP 1-02, FM 3-90) | Route nothing |

Still ambiguous and left as they are: strike (a reported attack or a friendly strike), demonstration (a protest or a
deception), cover (news coverage or a security task), screen (vetting or a security task) and engage (outreach or
attack). They need context beyond single words.

### What changed

- **73 doctrinal entries**, each found in at least one of the publications above. Capability terms include terrorism,
  counterterrorism, IEDs, unmanned aircraft, WMD and counterproliferation, trafficking and transnational criminal
  organizations, cyberspace attack, identity, warning, biographic, medical and general military intelligence, threat
  networks and social network analysis, target vetting, and denial and deception. Route-nothing terms cover targeting
  steps, control measures, order structure, tactical tasks, ISR and collection management, and structured analytic
  techniques.
- **Route-nothing doctrine is enforced.** Those terms now claim their words at routing, as report formats do.
- **Tactical tasks block their objects.** Assault, ambush, raid, counterattack, the multi-word tasks (support by fire,
  cordon and search) and the verb-only tasks (seize, interdict) keep the capability terms in their object from routing.
  Tasks that are also nouns block only before an article or preposition.
- **Anti terms** for military context: enemy, friendly forces, battalion, brigade and platoon against crime incidents;
  imagery, munition, weapon system and debris against stock technicals.

## MCP documentation re-evaluated

- **Refresh.** Equibles publishes 117 tools anonymously; the research had catalogued 13. TraceGrid exposes 109 and
  withholds its 8 portfolio and feedback tools. The other hosted servers' live lists matched the research. Tools
  profiled: 1,127 to 1,225. Candidate terms mined from documentation for review: 16,803 to 22,714.
- **Curated vocabulary.** 57 terms across 22 capabilities, reviewed from old and new servers' documentation and frozen
  in `data/routing/documentation/vocabulary.json` with the providers that use each term. Examples: ICAO, tail number
  and aircraft registration (flight tracking); CFTC, commitments of traders and fed funds rate (macroeconomics); insider
  trading, short interest, 13F and earnings call transcripts (fundamentals); bill text and member of congress
  (legislation); Europe PMC (biomedical literature); KYB and business registry (company registries); translation
  (transcription and translation). Routing terms: 1,708 to 1,765.

### Relationships surfaced

- **Equibles was misprofiled.** Its registry name ("Unified Macro Gateway") made 88 of its tools profile to
  macroeconomics. A tool pin now spreads them across quotes (50), fundamentals (50), filings (45) and macroeconomics (7).
- **Capabilities that share tools but not fallbacks.** Documents and screenshots with social content generation
  (25 shared tools), web search with browser sessions (10), and speech generation with transcription (5; they run in
  opposite directions, so they are not substitutes). The first two are candidates for each other's fallbacks.
- **Thinnest coverage.** Academic search has one tool, MCP compliance and the operations workspace two each, and U.S.
  federal documents three.
- **Words the documentation spreads across three or more capabilities**, which should route only inside phrases:
  stock, yield, crypto, filing, equity, directory, citation, timeline, technical, military and indicator.
