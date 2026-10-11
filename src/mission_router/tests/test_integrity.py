"""Integrity fixes to the lexicon router: negation scope and narrowing, learned-term bounds, what the learner may record,
identifiers in context, and route-nothing doctrine. Every test here failed before its fix; nothing here writes a file."""
import unittest
from datetime import date

from mission_router.lexicon import build, learning
from mission_router.lexicon.formula import Intake, Router
from mission_router.lexicon.text import analyze, singular, tokenize

TODAY = date(2026, 9, 27)


def negated(text: str, word: str) -> bool:
    return next(token.negated for token in analyze(text) if token.text == word)


class RouterCase(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.router = Router.load(today=TODAY)

    def decide(self, text: str, **fields):
        return self.router.decide(Intake(description=text, **fields))

    def assertRoutes(self, text: str, capability: str, **fields) -> None:
        self.assertIn(capability, self.decide(text, **fields).capabilities, text)

    def assertRoutesNot(self, text: str, capability: str, **fields) -> None:
        self.assertNotIn(capability, self.decide(text, **fields).capabilities, text)


class NarrowingTest(RouterCase):
    """Fix 1: a negated term no longer excludes a capability the wording asks for in the same sentence or a later one."""

    def test_a_negation_inside_a_request_narrows_it(self) -> None:
        self.assertRoutes("Pull Apple's 10-K but not the 10-Q.", "corp.filings")
        self.assertRoutes("Use Reddit, not Twitter.", "social.research")
        self.assertRoutes("Pull all SEC filings except the 8-Ks.", "corp.filings")
        self.assertRoutes("Search TikTok, not Instagram, for the recruitment clips.", "social.research")

    def test_a_standalone_exclusion_still_beats_the_rest_of_the_mission(self) -> None:
        decision = self.decide("Review Lumen Books for the client. Do not use book catalogs.", keywords=("book catalog",), focus=("Documents",))
        self.assertIn("books.catalog", decision.excluded)
        self.assertNotIn("books.catalog", decision.capabilities)
        self.assertRoutes("Do not use SEC filings. Actually, pull the 10-K after all.", "corp.filings")

    def test_reminders_are_requests_not_exclusions(self) -> None:
        for text, capability in (("Don't forget the sanctions screening.", "geo.country_risk"),
                                 ("Do not miss the court records on the new CFO.", "corp.litigation"),
                                 ("Never overlook their SEC filings.", "corp.filings"),
                                 ("Make sure not to skip the census tables.", "gov.census")):
            self.assertRoutes(text, capability)
            self.assertNotIn(capability, self.decide(text).excluded, text)

    def test_a_check_for_absence_asks_for_the_check(self) -> None:
        self.assertRoutes("Confirm there are no sanctions designations against the CEO.", "geo.country_risk")
        self.assertRoutes("Check that the deputy minister has never been sanctioned.", "geo.country_risk")
        self.assertNotIn("corp.filings", self.decide("Verify whether the shell company has no SEC filings at all.").excluded)
        self.assertIn("corp.litigation", self.decide("Check the news, no need for court records.").excluded, "not a check: a separate clause")

    def test_the_no_strike_list_is_a_term_not_a_negation(self) -> None:
        decision = self.decide("Monitor strikes on the power grid; deconflict with the no strike list.")
        self.assertIn("threat.monitoring", decision.capabilities)
        self.assertEqual(self.decide("Keep the no strike list current.").excluded, frozenset())
        self.assertEqual(self.decide("Update the no-strike list before tonight.").capabilities, frozenset())


class NegationScopeTest(RouterCase):
    """Fix 2: where a negation starts and stops."""

    def test_abbreviations_and_decimals_do_not_end_a_sentence(self) -> None:
        for text, word in (("Don't pull U.S. census tables.", "census"), ("Don't use e.g. SEC filings for this one.", "sec"),
                           ("Skip the primary sources, i.e. court records.", "court"), ("Never cite Smith et al. clinical trials.", "clinical"),
                           ("Do not include St. Louis crime statistics.", "crime"), ("Ignore PIR No. 3 on sanctions exposure.", "sanctions"),
                           ("Do not use approx. census figures.", "census"), ("Ignore the 2.5 million court records.", "court")):
            self.assertTrue(negated(text, word), text)
        self.assertIn("gov.census", self.decide("Don't pull U.S. census tables.").excluded)
        self.assertEqual({token.sentence for token in analyze("Revenue grew 2.5 percent in the U.S. last year")}, {0})
        self.assertFalse(negated("Skip the census. Pull filings.", "filings"), "a real full stop still ends it")
        self.assertFalse(negated("Sanctions were set by the U.S. Then skip the court records? No: pull the filings.", "filings"))

    def test_contrasts_and_new_clauses_end_a_negation(self) -> None:
        self.assertRoutes("Not EDGAR whereas court dockets matter.", "corp.litigation")
        self.assertRoutes("Not EDGAR while the court dockets matter.", "corp.litigation")
        decision = self.decide("Skip EDGAR, pull court dockets.")
        self.assertIn("corp.litigation", decision.capabilities)
        self.assertIn("corp.filings", decision.excluded)
        self.assertRoutes("Avoid Twitter, then check the court records.", "corp.litigation")
        self.assertNotIn("corp.litigation", self.decide("Don't use Twitter, the court records are enough.").excluded)
        self.assertNotIn("corp.litigation", self.decide("Do not publish anything yet because the court records are still sealed.").excluded)

    def test_a_list_after_an_exclusion_stays_excluded(self) -> None:
        decision = self.decide("Exclude the following sources: sanctions lists, court records.")
        self.assertEqual(decision.capabilities, frozenset())
        self.assertTrue({"geo.country_risk", "corp.litigation"} <= decision.excluded)
        self.assertRoutes("No changes: pull the court records.", "corp.litigation")

    def test_the_negation_reaches_six_tokens(self) -> None:
        # Measured on 30 varied exclusions and 10 same-clause continuations: a reach of 3 covers 9/30, 5 covers 25/30,
        # 6 covers 30/30 with 0/10 continuations wrongly negated; 8 negates 2/10.
        for text, capability in (("Do not pull any of the SEC filings.", "corp.filings"),
                                 ("Please don't bother pulling the company's court records.", "corp.litigation"),
                                 ("We are not interested in the Instagram reels.", "social.research")):
            self.assertIn(capability, self.decide(text).excluded, text)
        self.assertFalse(negated("not a b c d e f census", "census"))

    def test_rather_than_and_instead_of_exclude_their_object(self) -> None:
        decision = self.decide("Pull court dockets instead of the sanctions lists.")
        self.assertIn("corp.litigation", decision.capabilities)
        self.assertIn("geo.country_risk", decision.excluded)
        decision = self.decide("Get the census tables rather than the crime statistics.")
        self.assertIn("gov.census", decision.capabilities)
        self.assertIn("crime.statistics", decision.excluded)


class DescriptionTest(RouterCase):
    """Fix 2b: a negation that describes rather than rules out, a colon that explains, and "nothing except". VADER's
    three-token window already got these right; they pin that the wider reach of fix 2 keeps them right."""

    def test_a_negation_that_describes_excludes_nothing(self) -> None:
        for text, capability in (("Track tankers that disregard EU sanctions on Russian oil.", "geo.country_risk"),
                                 ("Check whether the director isn't also listed on the OFAC sanctions list.", "geo.country_risk"),
                                 ("Map who funds the outlets that never disclose their Twitter ad spending.", "social.research"),
                                 ("Not many outlets covered the census results in Moldova.", "gov.census"),
                                 ("Not clear who owns the shell company registered in Cyprus; pull the SEC filings.", "corp.registry")):
            self.assertNotIn(capability, self.decide(text).excluded, text)
        self.assertTrue(negated("Doesn't the filing list sanctions?", "filing"), "an auxiliary keeps VADER's three-token scope")
        self.assertFalse(negated("The director isn't also listed on the sanctions list.", "sanctions"))

    def test_a_colon_carries_an_exclusion_only_over_a_list(self) -> None:
        for text in ("Don't bother with social media: the client wants court records and corporate filings.",
                     "Collect information from sources including but not limited to Twitter, court records and census tables."):
            self.assertNotIn("corp.litigation", self.decide(text).excluded, text)

    def test_nothing_except_asks_for_what_follows(self) -> None:
        decision = self.decide("Use nothing except police reports and court records for the Phoenix burglary series.")
        self.assertFalse({"crime.incidents", "corp.litigation"} & decision.excluded)


class LearnedTermTest(unittest.TestCase):
    """Fix 3: learned terms support capability evidence; a toggle's domain corroboration is not such evidence."""

    def test_toggle_corroboration_never_lets_a_learned_term_decide(self) -> None:
        entries, version = build.read_lexicon()
        standard = {"at": "in-memory", "terms": [{"capability": "news.regional", "term": "kherson", "rating": 3.2}]}
        router = Router([*entries, build.LexiconEntry("kherson", "news.regional", 3.2, "observed")], build.load_capabilities(), build.load_registry(),
                        version, today=TODAY, actions=build.load_actions(), standard=standard)
        for focus in ((), ("News",), ("News", "Government")):
            decision = router.decide(Intake(description="What is happening in Kherson?", focus=focus))
            self.assertNotIn("news.regional", decision.capabilities, focus)
        self.assertGreaterEqual(router.decide(Intake(description="What is happening in Kherson?", focus=("News",))).totals["news.regional"], 2.5,
                                "the corroborated total crosses the trigger, but nothing but the learned term names the capability")
        self.assertIn("news.regional", router.decide(Intake(description="What is happening in Kherson and Odesa?")).capabilities,
                      "a foreign place is evidence for regional news, and the learned term may support it")


class LearnerPrivacyTest(unittest.TestCase):
    """Fix 4: the learner records English words only, never handles, hashtags, links, names or unlisted places."""

    def test_the_learner_records_no_handles_hashtags_links_names_or_unlisted_places(self) -> None:
        router = Router.load(today=TODAY)
        known = router.vocabulary | router.known
        cases = {"Follow @dmorales and @hartleyfarmsco for anything on the Decatur plant layoffs": ("layoff",),
                 "Check whether priya raghunathan, the incoming CFO, has been named in any lawsuits.": (),
                 "Pls pull recent posts from x.com/amaserwaa about the Tema port congestion": ("congestion",),
                 "Track #JusticeForAmihan and barangay chatter around Marawi this week": (),
                 "Scrape linkedin.com/in/sofiarahmanops for her employment history": ()}
        forbidden = {"dmorales", "dmorale", "hartleyfarmsco", "decatur", "priya", "raghunathan", "amaserwaa", "tema", "justiceforamihan",
                     "barangay", "marawi", "sofiarahmanops", "sofiarahmanop", "linkedin.com"}
        for text, expected in cases.items():
            inferred = router.decide(Intake(description=text)).inferred
            excluded = frozenset(form for target in inferred["searchTargets"] for word in tokenize(target["value"]) for form in (word, singular(word)))
            recorded = learning.unknown_terms(text, known, excluded)
            self.assertFalse({word for term in recorded for word in term.split()} & forbidden, (text, recorded))
            self.assertTrue(set(expected) <= set(recorded), (text, recorded))
        self.assertIn("grift farm", learning.unknown_terms("Track the grift farms near the border", frozenset({"track", "border"})))


class IdentifierContextTest(RouterCase):
    """Fix 5: a negated identifier or host adds nothing, and the deliverable's address is not a research target."""

    def test_negated_emails_and_hosts_do_not_route(self) -> None:
        self.assertRoutesNot("Do not email t.okafor@keelfreight.example; just summarize the local press coverage.", "people.contacts")
        self.assertRoutesNot("Ignore anything from reuters.com - regional outlets only.", "news.events")
        self.assertRoutesNot("Skip https://www.sec.gov/edgar this time and read the company website.", "corp.filings")

    def test_a_delivery_address_is_not_a_research_target(self) -> None:
        self.assertRoutesNot("Send the finished brief to ops-desk@harborledger.example when done.", "people.contacts")
        self.assertRoutesNot("Please email the summary to me at r.ibarra@harborledger.example by Friday.", "people.contacts")
        self.assertRoutesNot("Map the board's ties to the port authority. cc: legal@harborledger.example", "people.contacts")
        self.assertRoutes("Find everything linked to t.okafor@keelfreight.example.", "people.contacts")
        self.assertRoutes("Who sent the invoices to t.okafor@keelfreight.example last spring?", "people.contacts")


class RouteNothingDoctrineTest(RouterCase):
    """Fix 6: route-nothing doctrine routes nothing."""

    def test_inflected_tactical_tasks_keep_their_objects_from_routing(self) -> None:
        for text in ("Interdicting human trafficking along the northern border is the priority.",
                     "Raided the safe house used by the human trafficking cell at 0300.",
                     "Seizing the port that the smuggling network uses is the main effort.",
                     "Ambushed the convoy carrying weapons for the arms trafficking ring."):
            self.assertEqual(self.decide(text).capabilities, frozenset(), text)
        self.assertRoutes("Assaults on shop owners rose sharply in the district last month.", "crime.incidents")

    def test_the_blocked_object_runs_to_the_end_of_its_clause(self) -> None:
        self.assertEqual(self.decide("Raid the safe house used by the human trafficking cell.").capabilities, frozenset())
        self.assertEqual(self.decide("Interdict the fast boats leaving the northern cove at night for the cartel's drug trafficking network.").capabilities, frozenset())
        self.assertRoutes("Seize the bridge, monitor protests in the city.", "threat.monitoring")

    def test_search_and_rescue_and_targeting_steps_route_nothing(self) -> None:
        for text in ("Search and rescue teams must locate the downed pilot before dark.",
                     "Confirm target validation and verify the collateral damage estimate.",
                     "Validate the targets on the restricted target list, then verify the no-strike list."):
            decision = self.decide(text)
            self.assertEqual(decision.capabilities, frozenset(), text)
        self.assertNotIn("web.search", self.decide("Conduct a cordon and search of the village.").totals)

    def test_order_headers_rehearsals_and_tactical_verbs_route_nothing(self) -> None:
        self.assertRoutesNot("WARNING ORDER: 2nd Battalion moves to the assembly area at 0600.", "threat.monitoring", focus=("News",))
        self.assertRoutesNot("Issue the OPORD at 1400 and rehearse at 1700.", "media.voice_practice")
        self.assertRoutesNot("Block enemy movement through the pass.", "web.proxy_read")
        self.assertRoutes("Rehearse my pitch for Thursday's investor call.", "media.voice_practice")


class RetractionTest(unittest.TestCase):
    """Fix 7: a later retraction removes what it drops; ordinary uses of the same verbs exclude nothing."""

    @classmethod
    def setUpClass(cls) -> None:
        cls.router = Router.load(today=TODAY)

    def mission(self, *messages: str):
        return self.router.decide(Intake.from_mission({"name": "Keel Freight", "intake": {"messages": [{"role": "user", "content": text} for text in messages]}}))

    def test_a_later_retraction_removes_the_earlier_request(self) -> None:
        decision = self.mission("Pull the court dockets on Keel Freight.", "Change of plan: drop the dockets and just watch port news out of Lagos.")
        self.assertNotIn("corp.litigation", decision.capabilities)
        self.assertIn("corp.litigation", self.mission("Pull the court dockets on Keel Freight.", "Change of plan: drop the dockets.",
                                                      "Actually, keep the court dockets after all.").capabilities, "the latest instruction wins")
        self.assertIn("geo.country_risk", self.router.decide(Intake(description="Please scrap the sanctions angle and focus on court records.")).excluded)

    def test_drop_cancel_and_forget_exclude_nothing_outside_a_command(self) -> None:
        for text in ("Track how oil prices drop after the OPEC meeting.", "Monitor airdrop deliveries to the besieged towns.",
                     "Drop shipping scams are spreading on TikTok; map the sellers.", "Shares could drop the moment the SEC filings come out."):
            self.assertEqual(self.router.decide(Intake(description=text)).excluded, frozenset(), text)


class SpellingTest(RouterCase):
    """Fix 8: spelling correction never breaks a doctrinal phrase."""

    def test_assembly_area_is_not_respelled(self) -> None:
        self.assertEqual(self.router._spell("assembly"), "assembly")
        self.assertNotIn("create", self.decide("Assembly area Bravo: the reserve stages there at 0500.").actions)


if __name__ == "__main__":
    unittest.main()
