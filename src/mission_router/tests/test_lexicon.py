import json
import random
import tempfile
import unittest
from dataclasses import replace
from datetime import date
from pathlib import Path
from unittest import mock

from mission_router.lexicon import build, evaluate
from mission_router.lexicon.formula import Intake, Router, plan
from mission_router.lexicon.identifiers import identifier_hits, isbn_valid
from mission_router.lexicon.text import analyze, singular, split_identifier, stem_matches, strip_punctuation_if_word, tokenize, verb_forms

TODAY = date(2026, 9, 27)


def token(text: str, word: str):
    return next(item for item in analyze(text) if item.text == word)


class TextRulesTest(unittest.TestCase):
    def test_tokens_follow_vader_and_split_inside_slashes_and_brackets(self) -> None:
        self.assertEqual(strip_punctuation_if_word(":)"), ":)")
        self.assertEqual(tokenize("EOD/intraday prices, (UCDP)"), ["eod", "intraday", "prices", "ucdp"])

    def test_negation_stays_in_its_sentence_and_stops_at_a_contrast_word(self) -> None:
        self.assertTrue(token("Not sanctions but coups.", "sanctions").negated)
        self.assertFalse(token("Not sanctions but coups.", "coups").negated)
        self.assertFalse(token("Skip the census. Pull filings.", "filings").negated)
        self.assertTrue(token("not the census", "census").negated)
        self.assertTrue(token("not a b c census", "census").negated, "a negation reaches six tokens, not VADER's three")
        self.assertFalse(token("not a b c d e f census", "census").negated, "and no further")
        self.assertFalse(token("without a doubt census", "census").negated)

    def test_but_keeps_what_comes_before_and_stresses_what_follows(self) -> None:
        self.assertEqual(token("sanctions but census", "sanctions").factor, 1.0)
        self.assertEqual(token("sanctions but census", "census").factor, 1.5)

    def test_boosters_and_dampeners_decay_with_distance(self) -> None:
        self.assertAlmostEqual(token("very census", "census").factor, 1.293)
        self.assertAlmostEqual(token("very big census", "census").factor, 1 + 0.293 * 0.95)
        self.assertAlmostEqual(token("slightly census", "census").factor, 1 - 0.293)

    def test_identifiers_plurals_stems_and_verb_forms(self) -> None:
        self.assertEqual(split_identifier("get_conflictEvents"), ["get", "conflict", "events"])
        self.assertEqual(split_identifier("TIME_SERIES_DAILY"), ["time", "series", "daily"])
        self.assertEqual([singular(word) for word in ("news", "series", "companies", "sanctions", "business")], ["news", "series", "company", "sanction", "business"])
        self.assertTrue(stem_matches("court", "courts"))
        self.assertFalse(stem_matches("court", "courteous"))
        self.assertFalse(stem_matches("sec", "second"))
        self.assertTrue(stem_matches("company", "companies"))
        self.assertTrue({"searched", "searching", "searches"} <= verb_forms("search"))
        self.assertTrue({"mapped", "mapping"} <= verb_forms("map"))
        self.assertTrue({"verified", "verifies"} <= verb_forms("verify"))
        self.assertIn("found", verb_forms("find"))
        self.assertIn("fact-checked", verb_forms("fact-check"))


class IdentifierTest(unittest.TestCase):
    def test_isbn_checksums_are_validated(self) -> None:
        self.assertTrue(isbn_valid("978-0-306-40615-7"))
        self.assertFalse(isbn_valid("978-0-306-40615-8"))
        self.assertTrue(isbn_valid("0-306-40615-2"))
        self.assertTrue(isbn_valid("0-8044-2957-X"))

    def test_each_identifier_names_its_capability_and_look_alikes_do_not(self) -> None:
        found = dict(identifier_hits("CIK 0000320193, arXiv:2101.00001, doi 10.1000/xyz123, PMID: 12345678, $AAPL, H.R. 1234, ISBN 978-0-306-40615-7"))
        self.assertEqual(found, {"cik": "corp.filings", "arxiv_id": "research.preprints", "doi": "research.citations", "pmid": "research.biomedical",
                                 "ticker": "fin.quotes", "bill_number": "policy.legislation", "isbn": "books.catalog"})
        self.assertEqual(identifier_hits("U.S. 500 firms and the number 1234567890 and ISBN 978-0-306-40615-8"), [])


class BuildTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.capabilities = build.load_capabilities()
        cls.registry = build.load_registry()
        cls.doctrine = build.load_doctrine()
        cls.kept, _, _ = build.stable_entries(cls.capabilities, cls.registry, cls.doctrine, {})
        cls.phrases = build.strong_phrases(cls.kept)

    def test_candidates_skip_plumbing_common_words_provider_names_and_inflected_stop_words(self) -> None:
        terms = {candidate.term for candidate in build.ngrams(["get", "crime", "data"], 4, "x")}
        self.assertIn("crime data", terms)
        self.assertNotIn("get crime", terms)
        self.assertEqual(build.ngrams(["company", "name"], 4, "x"), [])
        self.assertEqual(build.ngrams(["wants"], 2, "x"), [])
        self.assertEqual(build.ngrams(["ANDs".lower()], 2, "x"), [])
        self.assertEqual(build.ngrams(["exa", "agent"], 4, "x", brands=frozenset({"exa"})), [])

    def test_account_tools_are_left_unrouted_and_namespaces_are_stripped(self) -> None:
        self.assertTrue(build.admin_tool(["api", "keys", "rotate"]))
        self.assertTrue(build.admin_tool(["account", "billing", "portal", "link"]))
        self.assertFalse(build.admin_tool(["get", "crime", "data"]))
        tools = [{"name": f"intel_{name}"} for name in ("a", "b", "c", "d")]
        self.assertEqual(build.namespace(tools), "intel")
        self.assertEqual(build.tool_words("intel_crypto_quotes", "intel"), ["crypto", "quotes"])

    def test_a_tool_the_taxonomy_has_never_seen_is_profiled_from_its_own_words(self) -> None:
        catalog = {"acme-edgar-mcp": {"status": "catalog", "tools": [{"name": "search_sec_filings", "description": "Search SEC filings."},
                                                                     {"name": "list_items", "description": "List stored items."}]}}
        app = {"acme-edgar-mcp": {"id": "acme-edgar-mcp", "name": "Acme EDGAR", "kind": "mcp", "description": "SEC EDGAR filings and XBRL financial statements.", "tools": [], "toolList": False}}
        profiles = build.profile_tools(catalog, self.capabilities, self.phrases, self.registry, app)
        self.assertEqual(profiles["acme-edgar-mcp"]["primary"], ["corp.filings"])
        self.assertEqual(list(profiles["acme-edgar-mcp"]["tools"]["search_sec_filings"]), ["corp.filings"])
        self.assertEqual(list(profiles["acme-edgar-mcp"]["tools"]["list_items"]), ["corp.filings"], "its provider's description decides")

    def test_pins_only_correct_the_profiler(self) -> None:
        catalog = {"bookstack-mcp": {"status": "planned", "tools": [{"name": "get_books", "description": "List books on the shelf."}]}}
        pinned = build.profile_tools(catalog, self.capabilities, self.phrases, self.registry, {}, {"bookstack-mcp": {"only": ["wiki.internal"]}})
        self.assertEqual(list(pinned["bookstack-mcp"]["tools"]["get_books"]), ["wiki.internal"])

    def test_the_app_exposure_rules_narrow_connected_tools_and_add_reviewed_apis(self) -> None:
        catalog = {"localtry-mcp": {"status": "catalog", "tools": [{"name": "run_social_research"}, {"name": "search_crm"}]}}
        app = {"localtry-mcp": {"kind": "mcp", "toolList": True, "withheld": ["search_crm"], "tools": [{"name": "run_social_research", "title": "Run social research", "available": True}]},
               "sitebeacon-api": {"kind": "api", "toolList": True, "tools": [{"name": "search-leads", "title": "Search leads", "effect": "read", "available": True, "parameters": []},
                                                                            {"name": "website-audit", "title": "Website audit", "effect": "unknown", "available": False, "parameters": []}]}}
        effective, withheld = build.effective_catalog(catalog, app)
        self.assertEqual([tool["name"] for tool in effective["localtry-mcp"]["tools"]], ["run_social_research"])
        self.assertEqual([tool["name"] for tool in effective["sitebeacon-api"]["tools"]], ["search-leads"])
        self.assertEqual(withheld, {"localtry-mcp": ["search_crm"], "sitebeacon-api": ["website-audit"]})

    def test_the_lexicon_does_not_change_when_tools_are_added_removed_or_renamed(self) -> None:
        catalog = {"x-mcp": {"status": "catalog", "tools": [{"name": "hate_crime_statistics", "description": "Offense counts and hate crime statistics by agency."}]}}
        with_tools = build.build(catalog, self.capabilities, {}, self.registry, {}, {}, self.doctrine, {})
        without = build.build({}, self.capabilities, {}, self.registry, {}, {}, self.doctrine, {})
        self.assertEqual(build.lexicon_rows(with_tools), build.lexicon_rows(without))
        self.assertTrue(with_tools.candidates, "tool terms become review candidates instead")
        self.assertTrue(all(entry.status in ("curated", "doctrine", "reviewed", "calibrated", "documented") for entry in with_tools.kept))

    def test_documentation_vocabulary_comes_only_from_the_reviewed_file_and_only_adds_words(self) -> None:
        saved = {(entry.term, entry.capability): entry for entry in build.build({}, self.capabilities, {}, self.registry, {}, {}, self.doctrine, {}).kept}
        documented = saved[("aircraft registration", "safety.telemetry")]
        self.assertEqual((documented.status, set(documented.ratings)), ("documented", {"documentation", "specificity"}))
        without = build.build({}, self.capabilities, {}, self.registry, {}, {}, self.doctrine, {}, documentation=[])
        self.assertNotIn(("aircraft registration", "safety.telemetry"), {(entry.term, entry.capability) for entry in without.kept})
        proposed = [{"term": "assault", "capability": "fin.news"}, {"term": "osint", "capability": "fin.news"}, {"term": "tail number", "capability": "safety.telemetry"}]
        self.assertEqual(build.documentation_terms(proposed, self.capabilities, self.doctrine, {}), {"tail number": {"safety.telemetry": build.DOCUMENTATION_RATING}},
                         "a curated seed or a doctrinal term is never placed again")

    def test_doctrine_joins_as_a_rater_and_rejects_unknown_capabilities(self) -> None:
        by_pair = {(entry.term, entry.capability): entry for entry in self.kept}
        self.assertEqual(by_pair[("osint", "web.search")].ratings, {"doctrine": 3.0})
        self.assertEqual(by_pair[("i&w", "threat.monitoring")].weight, 3.5)
        self.assertNotIn(("pir", "web.search"), by_pair)
        with self.assertRaises(ValueError):
            build.doctrine_weights([{"term": "x", "capabilities": {"nowhere.none": 3.0}}], {capability.id for capability in self.capabilities})

    def test_reviewers_decide_once_two_have_rated_and_their_ratings_survive_rebuilds(self) -> None:
        entry = build.Entry("committee", "policy.legislation", {"specificity": 4.0, "reviewer_1": 1.0, "reviewer_2": 2.0})
        self.assertEqual(entry.weight, 1.5)
        with tempfile.TemporaryDirectory() as folder:
            sheet = Path(folder) / "review.tsv"
            result = build.build({}, self.capabilities, {}, self.registry, {}, {}, self.doctrine, {})
            reviews = {("corp.filings", "obscure filing phrase"): [3.0, 4.0]}
            build.write_review_sheet(result, reviews, sheet)
            self.assertEqual(build.read_reviews(sheet), reviews)
            rebuilt = build.build({}, self.capabilities, reviews, self.registry, {}, {}, self.doctrine, {})
            self.assertIn(("obscure filing phrase", "corp.filings", "reviewed"), {(entry.term, entry.capability, entry.status) for entry in rebuilt.kept})

    def test_the_tsv_round_trips_with_a_stable_version(self) -> None:
        result = build.build({}, self.capabilities, {}, self.registry, {}, {}, self.doctrine, {})
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "lexicon.tsv"
            version = build.write_lexicon(result, path)
            entries, read_version = build.read_lexicon(path)
        self.assertEqual(version, read_version)
        self.assertEqual(len(entries), len(result.kept) + len(result.anti))

    def test_the_committed_artifacts_match_a_fresh_build(self) -> None:
        summary = build.run(write=False)
        self.assertEqual(summary["version"], build.read_lexicon()[1], "Run python3 -m mission_router.lexicon build after editing the routing data.")
        self.assertTrue(next(gate for gate in summary["gates"] if gate["name"].startswith("The lexicon is independent"))["passed"])
        profiles = json.loads(build.PROFILES_PATH.read_text())
        self.assertEqual(set(profiles["capabilityAgents"]), {capability.id for capability in self.capabilities})

    def test_held_out_paraphrases_are_never_lexicon_terms(self) -> None:
        terms = {entry.term for entry in self.kept}
        heldout = evaluate.load_heldout()
        self.assertEqual(set(heldout), {capability.id for capability in self.capabilities})
        self.assertFalse({build.term_key(phrase) for phrases in heldout.values() for phrase in phrases} & terms)


class FormulaTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.router = Router.load(today=TODAY)

    def decide(self, **fields) -> frozenset[str]:
        return self.router.decide(Intake(**fields)).capabilities

    def test_a_seed_in_the_wording_decides_but_a_lone_keyword_needs_corroboration(self) -> None:
        self.assertIn("corp.filings", self.decide(description="Pull their SEC filings and the latest 10-K."))
        self.assertNotIn("corp.filings", self.decide(description="Look into Harbor Ledger.", keywords=("sec filing",)))
        self.assertEqual(self.decide(description="PULL THEIR SEC FILINGS AND THE LATEST 10-K."), self.decide(description="Pull their SEC filings and the latest 10-K."))

    def test_wording_negations_exclude_and_x_but_not_y_keeps_x(self) -> None:
        decision = self.router.decide(Intake(description="Pull the census data but skip the sanctions."))
        self.assertIn("gov.census", decision.capabilities)
        self.assertIn("geo.country_risk", decision.excluded)
        self.assertNotIn("geo.country_risk", self.decide(description="Check crime statistics. Do not use sanctions.", keywords=("sanctions",)))

    def test_known_names_are_masked_and_unrelated_attachments_ignored(self) -> None:
        self.assertIn("books.catalog", self.decide(description="Assess Lumen Books."))
        self.assertNotIn("books.catalog", self.decide(description="Assess Lumen Books.", targets=(("organization", "Lumen Books"),)))
        self.assertEqual(self.decide(description="Look into Harbor Ledger.", supporting="Zephyrine Quarry census bulletin."), frozenset())

    def test_hosts_identifiers_recordings_and_toggles(self) -> None:
        self.assertIn("corp.filings", self.decide(description="Review this filing.", content_url="https://www.sec.gov/cgi-bin/browse-edgar?CIK=0000320193"))
        self.assertIn("media.transcription", self.decide(description="What did the minister say?", content_file="speech.mp3"))
        self.assertNotIn("media.transcription", self.decide(description="Do not transcribe anything.", content_file="speech.mp3"))
        self.assertNotIn("news.regional", self.decide(description="Look into Harbor Ledger.", features=("regional",)))
        self.assertIn("news.regional", self.decide(description="Look into Harbor Ledger.", features=("regional",), focus=("News",)))

    def test_actions_name_boost_and_exclude_capabilities_and_maneuver_tasks_route_nothing(self) -> None:
        self.assertIn("media.transcription", self.decide(description="Transcribe the interview."))
        self.assertIn("media.transcription", self.router.decide(Intake(description="Do not translate the posts.")).excluded)
        plain = self.router.text_evidence("the SEC filings").capabilities["corp.filings"]
        asked = self.router.text_evidence("Pull the SEC filings").capabilities["corp.filings"]
        self.assertAlmostEqual(asked / plain, 1.293, places=3)
        self.assertIn("news.events", self.router.text_evidence("Please monitor Harbor Ledger.").capabilities)
        self.assertEqual(self.decide(description="Seize and secure the objective, then clear the town."), frozenset())
        self.assertEqual(self.router.decide(Intake(description="Determine and contextualize the SEC filings.")).actions, ("analyze",))

    def test_doctrinal_terms_route_and_order_structure_routes_nothing(self) -> None:
        self.assertIn("threat.monitoring", self.decide(description="Provide indications and warning for the port."))
        self.assertIn("safety.telemetry", self.decide(description="Build maritime domain awareness of the strait."))
        structure = "Situation: see the brief. Mission: support the planning cell. Commander's intent: an informed decision. PIR 1 and EEI are in annex B."
        self.assertEqual(self.decide(description=structure), frozenset())

    def test_a_commanded_tactical_task_keeps_its_object_from_routing_but_the_noun_still_routes(self) -> None:
        self.assertEqual(self.decide(description="Assault the compound at dawn."), frozenset())
        self.assertEqual(self.decide(description="Interdict smuggling along the northern border."), frozenset())
        self.assertIn("crime.incidents", self.decide(description="Assaults on shop owners rose sharply in the district last month."))
        self.assertIn("threat.monitoring", self.decide(description="Seize the bridge and monitor protests in the city."), "the object ends at the clause")
        self.assertIn("crime.incidents", self.decide(description="Identify smuggling routes through the port."))

    def test_doctrinal_structure_claims_its_words_and_military_context_counts_against_civilian_senses(self) -> None:
        for text in ("Brief the rules of engagement and the phase lines.", "Conduct a cordon and search of the village.",
                     "Support by fire from the ridge while the assault element moves."):
            self.assertEqual(self.decide(description=text), frozenset(), text)
        self.assertNotIn("fin.technicals", self.decide(description="Provide technical analysis of the munition debris imagery."))
        self.assertIn("fin.technicals", self.decide(description="Run technical analysis on the stock chart with moving averages."))
        self.assertNotIn("crime.incidents", self.decide(description="Report the assault on the enemy battalion's position."))

    def test_added_doctrinal_terms_route_to_the_capabilities_their_definitions_name(self) -> None:
        expected = {"Assess terrorism risk in the Sahel over the past month.": "threat.monitoring",
                    "Track unmanned aircraft incursions near the base.": "threat.monitoring",
                    "Identify human trafficking routes through the port.": "crime.incidents",
                    "Collect biographic intelligence on the new defense minister.": "people.profiles",
                    "Look for signs of denial and deception in the ministry's statements.": "integrity.fact_check",
                    "Report any cyberspace attack on the regional utilities.": "threat.monitoring"}
        for text, capability in expected.items():
            self.assertIn(capability, self.decide(description=text), text)

    def test_a_stored_mission_maps_to_the_intake(self) -> None:
        intake = Intake.from_mission({"name": "Op", "description": "Watch the port.", "keywords": ["ais"], "focus": ["News"],
                                      "sourceScope": {"mode": "all", "sources": ["web"]}, "features": {"regional": True, "validation": False},
                                      "contentSource": {"name": "brief.mp3", "kind": "file", "text": "x" * 30, "mimeType": "audio/mpeg"},
                                      "outputLanguage": {"mode": "translated", "language": "ar"},
                                      "intake": {"messages": [{"role": "user", "content": "Track ships."}, {"role": "assistant", "content": "Understood."}],
                                                 "details": {"where": "Red Sea"}}})
        self.assertEqual((intake.sources, intake.features, intake.content_file, intake.translated), ((), ("regional",), "brief.mp3", True))
        self.assertEqual(intake.wording(), "Watch the port. . Track ships.")
        self.assertEqual(intake.cues, (("where", "Red Sea"),))

    def test_the_decision_never_reads_tools_and_the_plan_correlates_agents_and_current_tools(self) -> None:
        decision = self.router.decide(Intake(description="Please transcribe the interview and pull their SEC filings."))
        profiles = json.loads(build.PROFILES_PATH.read_text())
        mapped = plan(decision, profiles)
        self.assertEqual(mapped["capabilities"]["corp.filings"]["agents"], {"primary": ["a7"], "eligible": ["a5", "a7", "a10"]})
        self.assertIn("a8", mapped["actions"]["lanes"])
        for capability in profiles["capabilityTools"]:
            profiles["capabilityTools"][capability] = []
        self.assertEqual(self.router.decide(Intake(description="Please transcribe the interview and pull their SEC filings.")), decision)
        self.assertEqual(plan(decision, profiles)["capabilities"]["corp.filings"]["tools"], [])


class EvaluateTest(unittest.TestCase):
    def test_the_gold_set_scores_capabilities_and_approved_tools_and_skips_unlabelled_missions(self) -> None:
        lines = [{"id": "m1", "intake": {"description": "Transcribe the interview."}, "expected": ["media.transcription"]},
                 {"id": "m2", "intake": {"description": "Pull their SEC filings and the latest 10-K."}, "tools": ["sec-edgar-xbrlkit"]},
                 {"id": "m3", "intake": {"description": "Anything."}, "expected": None, "tools": None}]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "gold.jsonl"
            path.write_text("\n".join(json.dumps(line) for line in lines))
            result = evaluate.evaluate_gold(path, Router.load(today=TODAY))
            self.assertEqual((result["missions"], result["unlabelled"], result["exact"]), (2, 1, 1.0))
            missions = Path(folder) / "missions.json"
            missions.write_text(json.dumps([{"id": "a", "description": "x"}]))
            self.assertEqual(evaluate.write_template(missions, Path(folder) / "template.jsonl"), 1)
            with self.assertRaises(FileExistsError):
                evaluate.write_template(missions, path)

    def test_synthetic_intakes_repeat_and_the_formula_keeps_its_properties(self) -> None:
        generator = evaluate.Generator.load()
        first = [generator.intake(random.Random(3), evaluate.Condition("x")) for _ in range(3)]
        again = [generator.intake(random.Random(3), evaluate.Condition("x")) for _ in range(3)]
        self.assertEqual(first, again)
        found = evaluate.properties(Router.load(today=TODAY), generator, 150)
        found.pop("all_caps_disagreements")
        self.assertEqual(set(found.values()), {0})


class LearningTest(unittest.TestCase):
    def test_words_learned_from_missions_support_but_never_decide_and_drift_away(self) -> None:
        from mission_router.lexicon import learning
        capabilities = build.load_capabilities()
        with tempfile.TemporaryDirectory() as folder, mock.patch.object(learning, "VALIDATED_PATH", Path(folder) / "validated.json"):
            ledger = Path(folder) / "observations.jsonl"
            for index in range(12):
                learning.observe(f"m{index}", f"user{index % 3}", "Track the grift farms near the border", ["threat.monitoring"], frozenset({"track", "border"}), path=ledger,
                                 context="production")
            observations = learning.read_ledger(ledger)
            result = build.build({}, capabilities, {}, build.load_registry(), {}, {}, build.load_doctrine(), {}, observations)
            learned = {(entry.term, entry.capability): entry for entry in result.kept if entry.status == "observed"}
            self.assertIn(("grift farm", "threat.monitoring"), learned)
            self.assertLessEqual(learned[("grift farm", "threat.monitoring")].weight * 0.75, 2.4)
            for index in range(12, 30):
                learning.observe(f"m{index}", f"user{index % 3}", "grift farms selling fake reviews", ["social.research"], frozenset(), path=ledger,
                                 context="production")
            drifted = build.build({}, capabilities, {}, build.load_registry(), {}, {}, build.load_doctrine(), {}, learning.read_ledger(ledger))
            self.assertNotIn(("grift farm", "threat.monitoring"), {(entry.term, entry.capability) for entry in drifted.kept})
            self.assertIn(("grift farm", "social.research"), {(entry.term, entry.capability) for entry in drifted.candidates})
            validated = {"terms": [{"term": "grift farm", "capability": "threat.monitoring", "rating": 3.2}]}
            router = Router([build.LexiconEntry("grift farm", "threat.monitoring", 3.2, "observed")], capabilities, build.load_registry(), today=TODAY,
                            standard=validated)
            self.assertIn("grift", router.terms, "validated, so it routes")
            self.assertNotIn("threat.monitoring", router.decide(Intake(description="grift farms")).capabilities)


class FacetTest(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.router = Router.load(today=TODAY)

    def inferred(self, text: str) -> dict:
        return self.router.decide(Intake(description=text)).inferred

    def test_a_platform_word_narrows_collection_to_that_platform(self) -> None:
        found = self.inferred("Find tweets about the port strike in Mombasa last week")
        self.assertEqual((found["platforms"], found["sources"], found["recency"]), (["x"], ["x"], "recent"))

    def test_media_without_a_platform_narrows_to_platforms_that_carry_it(self) -> None:
        social = set(json.loads((build.DATA / "facets.json").read_text())["platformMedia"])
        narrowed = [source for source in self.inferred("Need photos of the flooding in Manila")["sources"] if source in social]
        self.assertTrue(narrowed)
        self.assertNotIn("tiktok", narrowed)
        self.assertNotIn("youtube", narrowed)
        self.assertEqual(self.inferred("Get me Instagram reels and podcasts about the brand")["conflicts"], [{"platform": "instagram", "media": "audio"}])

    def test_categories_dialects_names_places_times_and_report_asks_are_inferred(self) -> None:
        rides = self.inferred("What are ride-share drivers complaining about in Lagos?")
        self.assertIn("organization", rides["entityKinds"])
        self.assertTrue({"Uber", "Lyft"} <= set(rides["candidateEntities"]))
        dialect = self.inferred("Monitor Levantine Telegram channels")
        self.assertEqual((dialect["sourceLanguages"], dialect["foreign"]), (["Arabic"], True))
        people = self.inferred("Who is Dr. Amina Yusuf and her ties to Horizon Logistics Ltd in Nairobi?")["searchTargets"]
        self.assertIn({"kind": "person", "value": "Amina Yusuf"}, people)
        self.assertIn({"kind": "organization", "value": "Horizon Logistics Ltd"}, people)
        self.assertIn({"kind": "place", "value": "Nairobi"}, people)
        self.assertEqual(self.inferred("tell us about it")["searchTargets"], [])
        self.assertEqual(self.inferred("coverage in 2019")["recency"], "historical")
        brief = self.router.decide(Intake(description="Summarize the port strike as an exec brief"))
        self.assertEqual(brief.inferred["deliverable"], "Executive Brief")
        self.assertNotIn("people.profiles", brief.capabilities)

    def test_sparse_misspelled_missions_still_route(self) -> None:
        cases = {"transcibe the podcast where the minister spoke": "media.transcription", "pull any sancton info on Rosneft": "geo.country_risk",
                 "What are ride-share drivers complaining about in Lagos?": "social.research",
                 "Monitor Levantine Telegram channels for threats against the embassy": "threat.monitoring",
                 "Background on Kestrel Mining and its chief executive": "people.profiles"}
        for text, capability in cases.items():
            self.assertIn(capability, self.router.decide(Intake(description=text)).capabilities, text)


class LearningSafeguardTest(unittest.TestCase):
    def observations(self, term: str, subjects: list[str], source: str = "mission-run", validated: bool = True) -> list:
        from mission_router.lexicon.learning import Observation
        return [Observation(f"m{index}", subject, "2026-09-27T00:00:00+00:00", (term,), ("social.research",), source, validated)
                for index, subject in enumerate(subjects)]

    def test_personal_data_identifiers_and_the_missions_own_names_are_never_learned(self) -> None:
        from mission_router.lexicon.learning import admissible, unknown_terms
        self.assertFalse(admissible("jdoe@example.com"))
        self.assertFalse(admissible("route 66"))
        self.assertFalse(admissible("acme.com"))
        self.assertNotIn("yusuf", unknown_terms("Ask about Yusuf and the skeetstorm", frozenset(), frozenset({"yusuf"})))

    def test_one_account_cannot_teach_a_word_and_agent_words_need_validation(self) -> None:
        from mission_router.lexicon.learning import learned_terms
        capabilities = {"social.research"}
        self.assertEqual(learned_terms(self.observations("skeetstorm", ["a"] * 9 + ["b"]), capabilities)[0], [])
        self.assertEqual([item.term for item in learned_terms(self.observations("skeetstorm", ["a", "b"] * 5), capabilities)[0]], ["skeetstorm"])
        self.assertEqual(learned_terms(self.observations("skeetstorm", ["a", "b"] * 10, "agent-execution", False), capabilities), ([], []))
        agent = learned_terms(self.observations("skeetstorm", ["a", "b"] * 10, "agent-execution"), capabilities)[0]
        self.assertEqual([item.missions for item in agent], [10])

    def test_learned_words_never_override_doctrine_curated_terms_or_held_out_phrases(self) -> None:
        capabilities = build.load_capabilities()
        observations = self.observations("osint", ["a", "b"] * 6) + self.observations("sanction", ["a", "b"] * 6)
        observations = [replace(item, mission=f"{item.terms[0]}-{item.mission}") for item in observations]
        observed, waiting = build.learned_entries(observations, capabilities, [], {})
        self.assertEqual((observed, waiting), ([], []))


class CapabilityFirstExecutionTest(unittest.TestCase):
    def setUp(self) -> None:
        from mission_router.lexicon.execution import Executor
        profiles = {"capabilityTools": {"web.page_read": ["reader-mcp/read", "other-mcp/read"], "web.proxy_read": ["proxy-mcp/fetch"], "web.browser_session": ["browser-mcp/open"]}}
        capabilities = [{"id": "web.page_read", "label": "Page reading", "fallbacks": ["web.proxy_read", "web.browser_session"]},
                        {"id": "web.proxy_read", "label": "Proxy page retrieval"}, {"id": "web.browser_session", "label": "Browser sessions"}]
        registry = {"servers": [{"id": "reader-mcp", "agents": ["a3"]}, {"id": "other-mcp", "agents": ["a7"]}, {"id": "proxy-mcp", "agents": ["a3"]},
                                {"id": "browser-mcp", "agents": ["a3"]}]}
        self.executor = Executor(profiles, capabilities, registry, [])

    def test_an_agent_tries_every_tool_its_lane_allows_then_substitutes_and_never_another_lanes_tools(self) -> None:
        self.assertEqual(self.executor.chain("web.page_read", "a3"), [("web.page_read", "reader-mcp/read"), ("web.proxy_read", "proxy-mcp/fetch"),
                                                                      ("web.browser_session", "browser-mcp/open")])
        self.assertNotIn("other-mcp/read", [tool for _, tool in self.executor.chain("web.page_read", "a3")])

    def test_a_gap_is_declared_only_after_every_configuration_fails_and_is_logged_and_explained(self) -> None:
        from mission_router.lexicon.execution import Attempt
        attempts: list = []
        while (step := self.executor.next_step("web.page_read", "a3", attempts, "mission-1", "run-1", "read the ministry's statement"))["status"] == "try":
            attempts.append(Attempt(step["tool"], step["capability"], "failed", "blocked"))
        self.assertEqual(len(attempts), 3)
        self.assertEqual(step["status"], "gap")
        self.assertEqual((step["failureLog"]["agentId"], step["failureLog"]["outcome"], len(step["failureLog"]["method"]["steps"])), ("a3", "failure", 3))
        self.assertIn("3 configurations", step["notice"])
        served = self.executor.next_step("web.page_read", "a3", [Attempt("reader-mcp/read", "web.page_read", "ok")])
        self.assertEqual(served, {"status": "served"})
        self.assertEqual(self.executor.next_step("web.page_read", "a12", [])["status"], "gap")


class SafeguardReviewTest(unittest.TestCase):
    def test_every_run_reviews_the_safeguards_against_the_word_and_methodology_policy(self) -> None:
        from mission_router.lexicon.learning import POLICY_PATH, policy_standard
        self.assertEqual(policy_standard(), ("current", []))
        policy = json.loads(POLICY_PATH.read_text())
        self.assertTrue(policy["verification"] and policy["selfAdjustment"] and policy["never"])
        policy["thresholds"]["minMissions"] = 3
        with tempfile.TemporaryDirectory() as folder:
            loosened = Path(folder) / "policy.json"
            loosened.write_text(json.dumps(policy))
            nothing = Path(folder) / "none.json"
            self.assertEqual(policy_standard(loosened, nothing), ("frozen", ["minMissions is 10 in code but 3 in the policy."]))
            self.assertEqual(policy_standard(Path(folder) / "missing.json", nothing), ("frozen", ["The word and methodology policy is missing (missing.json)."]))

    def test_learned_terms_support_a_decision_but_never_make_one_alone(self) -> None:
        entries, version = build.read_lexicon()
        validated = {"terms": [{"term": "everything", "capability": "fin.news", "rating": 3.2}]}
        router = Router([*entries, build.LexiconEntry("everything", "fin.news", 3.2, "observed")], build.load_capabilities(), build.load_registry(), version,
                        today=TODAY, actions=build.load_actions(), standard=validated)
        boosted = router.decide(Intake(description="Review everything. Look at everything again.", keywords=("everything",)))
        self.assertEqual((boosted.totals["fin.news"], "fin.news" in boosted.capabilities), (2.4, False), "an action verb, repetition or a second field adds nothing")
        self.assertIn("fin.news", router.decide(Intake(description="Review everything.", keywords=("market news",))).capabilities)
        self.assertNotIn("fin.news", Router.load(today=TODAY).decide(Intake(description="Review everything.", keywords=("market news",))).capabilities)


class LastValidatedStandardTest(unittest.TestCase):
    """A newly surfaced word or safeguard that fails its check changes nothing: GRIDLOCK keeps the last validated standard."""

    def setUp(self) -> None:
        from mission_router.lexicon import learning
        self.learning = learning
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.folder = Path(folder.name)
        self.validated = self.folder / "validated.json"
        patcher = mock.patch.object(learning, "VALIDATED_PATH", self.validated)
        patcher.start()
        self.addCleanup(patcher.stop)

    def record(self, *terms: tuple[str, str, float]) -> dict:
        return self.learning.promote(self.learning.standard(list(terms), "v1"))

    def policy(self, **thresholds: float) -> Path:
        policy = json.loads(self.learning.POLICY_PATH.read_text())
        policy["thresholds"].update(thresholds)
        path = self.folder / "policy.json"
        path.write_text(json.dumps(policy))
        return path

    def test_a_policy_change_that_fails_review_is_not_adopted_and_the_last_validated_thresholds_stay(self) -> None:
        loosened = self.policy(minMissions=3)
        self.assertEqual(self.learning.policy_standard(loosened)[0], "frozen", "with nothing validated yet, nothing learned is admitted")
        self.record()
        self.assertEqual(self.learning.policy_standard(loosened), ("last validated", ["minMissions is 10 in code but 3 in the policy."]))

    def test_a_safeguard_that_breaks_a_never_rule_is_not_adopted_even_when_policy_and_code_agree(self) -> None:
        self.record()
        raised = self.policy(observedCap=4.0)
        with mock.patch.object(self.learning, "OBSERVED_CAP", 4.0):
            self.assertEqual(self.learning.policy_standard(raised), ("frozen", ["observedCap 4.0 would let a learned term decide a capability alone."]))
        with mock.patch.object(self.learning, "MIN_SUBJECTS", 1):
            self.assertIn("minSubjects 1 would let one account teach a word.", self.learning.policy_standard(self.policy(minSubjects=1))[1])

    def test_a_validated_word_keeps_its_rating_and_is_held_for_review_when_its_support_dips(self) -> None:
        from mission_router.lexicon.learning import Observation
        self.record(("doomposting", "social.research", 3.0), ("osint", "social.research", 3.0))
        capabilities = build.load_capabilities()
        observed, waiting = build.learned_entries([], capabilities, [], {})
        self.assertEqual([(entry.term, entry.weight, entry.sources) for entry in observed], [("doomposting", 3.0, ["held at the last validated standard"])],
                         "osint is doctrinal now, so it is not held")
        self.assertIn("doomposting", [entry.term for entry in waiting], "it stays on the review sheet for people to decide")
        support = [Observation(f"m{index}", subject, "2026-09-27T00:00:00+00:00", ("doomposting",), ("social.research",)) for index, subject in enumerate("ab" * 6)]
        self.assertEqual([(entry.term, entry.weight) for entry in build.learned_entries(support, capabilities, [], {})[0]], [("doomposting", 3.0)],
                         "12 missions would rate it 2.4; it keeps the 3.0 it was validated at")

    def test_frozen_safeguards_learn_nothing_new_and_keep_serving_the_validated_terms(self) -> None:
        from mission_router.lexicon.learning import Observation
        self.record(("doomposting", "social.research", 3.0))
        observations = [Observation(f"m{index}", subject, "2026-09-27T00:00:00+00:00", ("skeetstorm",), ("social.research",)) for index, subject in enumerate("ab" * 6)]
        capabilities, registry, doctrine = build.load_capabilities(), build.load_registry(), build.load_doctrine()

        def learned(result: build.Build) -> set[tuple[str, float]]:
            return {(entry.term, entry.weight) for entry in result.kept if entry.status == "observed"}

        self.assertEqual(learned(build.build({}, capabilities, {}, registry, {}, {}, doctrine, {}, observations)), {("skeetstorm", 2.4), ("doomposting", 3.0)})
        with mock.patch.object(self.learning, "MIN_MISSIONS", 3):
            frozen = build.build({}, capabilities, {}, registry, {}, {}, doctrine, {}, observations)
            gate = build.gates(frozen, registry, {}, 0, None)[0]
        self.assertEqual((frozen.standard, learned(frozen)), ("frozen", {("doomposting", 3.0)}))
        self.assertFalse(gate.passed)
        self.assertIn("keeps serving the last validated standard", gate.detail)

    def test_learned_terms_route_only_from_the_last_validated_standard_and_never_above_it(self) -> None:
        entries = [build.LexiconEntry("skeetstorm", "social.research", 3.8, "observed"), build.LexiconEntry("doomposting", "social.research", 3.0, "observed"),
                   build.LexiconEntry("grift farm", "threat.monitoring", 2.0, "observed")]
        capabilities, registry = build.load_capabilities(), build.load_registry()
        self.assertEqual(Router(entries, capabilities, registry, today=TODAY).held, ["doomposting", "grift farm", "skeetstorm"], "nothing is validated yet")
        recorded = self.record(("doomposting", "social.research", 2.0), ("skeetstorm", "social.research", 3.8))
        router = Router(entries, capabilities, registry, today=TODAY)
        self.assertEqual(router.held, ["grift farm", "skeetstorm"], "grift farm awaits the shadow check; skeetstorm is above the cap")
        self.assertEqual([weight for _, _, weight, *_ in router.terms["doomposting"]], [2.0 * 0.75], "never above the rating it was validated at")
        self.assertEqual(router.decide(Intake(description="doomposting")).standard, recorded["at"])

    def test_only_a_candidate_that_passes_the_shadow_check_while_the_safeguards_hold_becomes_the_standard(self) -> None:
        recorded = self.record()
        recorded["at"] = "2026-01-01T00:00:00+00:00"
        self.validated.write_text(json.dumps(recorded))
        unchanged = evaluate.learning_gate(runs=60, write=True)
        self.assertEqual((unchanged["passed"], unchanged["last_validated"]), (True, "2026-01-01T00:00:00+00:00"), "an unchanged standard keeps its record")
        entries, version = build.read_lexicon()
        # Learned terms only support evidence a capability already has, so a harmful one rides on it: "picture" pushes
        # people profiles over in every "We need a picture of <person>" mission.
        harmful = [*entries, build.LexiconEntry("picture", "people.profiles", 3.2, "observed")]
        with mock.patch.object(evaluate, "read_lexicon", return_value=(harmful, version)):
            failed = evaluate.learning_gate(runs=60, write=True)
        self.assertEqual((failed["passed"], failed["kept"]), (False, "the last validated standard"))
        self.assertEqual(json.loads(self.validated.read_text()), recorded)
        with mock.patch.object(self.learning, "MIN_MISSIONS", 3):
            frozen = evaluate.learning_gate(runs=60, write=True)
        self.assertEqual((frozen["passed"], frozen["safeguards"]), (False, "frozen"))
        self.assertEqual(json.loads(self.validated.read_text()), recorded)
        grown = [*entries, build.LexiconEntry("doomposting", "social.research", 3.0, "observed")]
        with mock.patch.object(evaluate, "read_lexicon", return_value=(grown, version)):
            passed = evaluate.learning_gate(runs=60, write=True)
        self.assertTrue(passed["passed"])
        self.assertEqual(json.loads(self.validated.read_text())["terms"], [{"term": "doomposting", "capability": "social.research", "rating": 3.0}])


class MatchingPrecisionTest(unittest.TestCase):
    def test_a_phrase_claims_its_words_and_verb_forms_stand_for_lexicon_words(self) -> None:
        router = Router.load(today=TODAY)
        self.assertEqual(router.decide(Intake(description="Pull the executive order on drones")).capabilities, frozenset({"gov.federal_documents"}))
        self.assertTrue({"gov.federal_documents", "people.profiles"} <= router.decide(
            Intake(description="Get the executive order and background on the executives")).capabilities)
        self.assertEqual(router.inflections.get("sanctioned"), "sanction")
        self.assertIn("geo.country_risk", router.decide(Intake(description="Which officials were sanctioned last year?")).capabilities)

    def test_a_mission_naming_a_social_platform_needs_social_research_in_the_answer_key(self) -> None:
        generator, rng = evaluate.Generator.load(), random.Random(8)
        for _ in range(400):
            intake, truth, facets = evaluate.minimal_intake(generator, rng)
            if "platform" in facets and any(generator.domain[capability] != "social-signals" for capability in truth):
                self.assertIn("social.research", truth)
                break
        else:
            self.fail("no platform mission was generated")


class CalibrationTest(unittest.TestCase):
    def test_calibration_learns_only_recurring_or_listed_words_that_are_unambiguous(self) -> None:
        capabilities, doctrine = build.load_capabilities(), build.load_doctrine()
        heldout = json.loads((build.DATA / "eval" / "heldout-paraphrases.json").read_text())["paraphrases"]["safety.telemetry"][0]
        corpus = {"asks": {"safety.telemetry": ["Gravimeter feed near the ridge", "Check the gravimeter output", "Gravimeter drift overnight",
                                                "Hydrophone array off the coast", "Is the hydrophone online?", "Tanker lights at sea", "Tanker position please"],
                           "media.speech": ["Narrate the tanker story"]},
                  "vocabulary": {"safety.telemetry": ["buoy network", "sanctions", heldout, "tide gauge"], "media.speech": ["tide gauge"]}}
        self.assertEqual(build.calibration_terms(corpus, capabilities, doctrine),
                         {"gravimeter": {"safety.telemetry": 4.0}, "hydrophone": {"safety.telemetry": 3.0}, "buoy network": {"safety.telemetry": 3.0}})
        result = build.build({}, capabilities, {}, build.load_registry(), {}, {}, doctrine, {}, [], corpus)
        learned = {entry.term: entry for entry in result.kept if entry.status == "calibrated"}
        self.assertEqual(set(learned), {"gravimeter", "hydrophone", "buoy network"})
        self.assertEqual(learned["gravimeter"].sources, ["calibration corpus"])


class SimulatedGoldTest(unittest.TestCase):
    def test_the_simulated_gold_set_round_trips_and_scores(self) -> None:
        from mission_router.lexicon import calibrate
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "gold.jsonl"
            written = calibrate.write_gold(40, path, seed=3)
            rows = calibrate.read_gold(path)
            self.assertEqual([row[1] for row in rows], [row[1] for row in calibrate.missions(40, 3)])
            result = calibrate.evaluate(path)
            self.assertEqual((result["missions"], result["met"]), (written, False), "fewer than 100 missions never meets the gold bar")


class LiveLearningTest(unittest.TestCase):
    def test_only_live_production_missions_teach_gridlock(self) -> None:
        from mission_router.lexicon import learning
        with tempfile.TemporaryDirectory() as folder:
            ledger = Path(folder) / "observations.jsonl"
            for context in ("deploy-preview", "branch-deploy", "dev", ""):
                with self.assertRaises(ValueError):
                    learning.observe("m1", "owner", "Track the grift farms", ["threat.monitoring"], frozenset(), path=ledger, context=context)
            self.assertFalse(ledger.exists(), "nothing from a preview is written")
        preview = [learning.Observation(f"m{index}", subject, "2026-09-27T00:00:00+00:00", ("skeetstorm",), ("social.research",), context="deploy-preview")
                   for index, subject in enumerate("ab" * 6)]
        self.assertEqual(learning.learned_terms(preview, {"social.research"}), ([], []))
        live = [replace(item, context="production") for item in preview]
        self.assertEqual([item.term for item in learning.learned_terms(live, {"social.research"})[0]], ["skeetstorm"])


if __name__ == "__main__":
    unittest.main()
