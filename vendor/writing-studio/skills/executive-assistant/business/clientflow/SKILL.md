---
name: clientflow
description: Use when a founder, marketer, salesperson, or small startup needs real public prospects for an offer, a fresh no-repeat lead queue, buyer discovery by location/category/source, or evidence-backed outreach targets instead of generic ideas. Produce prioritized prospect records with proof, trigger, contact route, opening message, and an expanding search frontier without claiming private data or guaranteed customers.
---

# ClientFlow

Forge a usable first pipeline from a concrete offer. Discover public prospects through an expanding location → buyer category → source feed frontier, capture why each company is worth contacting now, prevent repeats across runs, and emit a ranked queue with proof and a ready-to-edit opening line.

## Quick-start input

Accept short natural-language requests. The user does not need to provide a search matrix, query list, scoring rules, or candidate schema.

The shortest useful prompt is:

```text
Find customers for my [offer] in [location].
```

Also accept:

```text
Find prospects for my $49/month AI receptionist for small plumbing companies in Austin.
```

Infer the buyer category, adjacent categories, search vocabulary, source feeds, likely trigger phrases, and a sensible first batch size. Do not ask for details that can be safely inferred. Use progressive clarification only when a missing detail would materially change the audience:

- If the offer is missing, ask what product or service the user sells.
- If the buyer is ambiguous, ask who they want to sell to.
- If geography is essential and missing, ask where they want customers; otherwise state a reasonable assumption and continue.
- If quantity, scoring preference, or contact channel is missing, use defaults instead of asking.

Ask at most two short questions in one turn, then begin the search as soon as the answer is sufficient.

## Non-negotiable output

Every recommended prospect needs:

- company name and location
- buyer category and source feed
- evidence URL
- short observed signal
- trigger or reason to contact now
- fit, intent, evidence, and reachability scores
- contact route
- a conservative first-line draft grounded in the evidence
- verification state: `verified`, `review`, or `needs_verification`

Use public information only. Never invent a company, contact detail, review, pain point, URL, or quote. Never imply that a score predicts a purchase.

## Workflow

### 1. Define the offer

Extract or infer the offer, outcome, buyer type, company size, geography, language, category vocabulary, disqualifiers, price band, and preferred contact route. Ask only the minimum clarification needed when the offer, buyer, or geography is too vague to search. Otherwise state assumptions and proceed. Never require the user to complete a long intake form.

### 2. Build the search frontier

Create a matrix before searching:

| Layer | Expand |
|---|---|
| Locations | country → region/state → city → neighborhood or service radius |
| Buyer categories | exact category, adjacent category, association wording, local-language wording |
| Source feeds | company sites, local directories, review pages, trade associations, job boards, communities, public listings |

Start with at least 3 location branches, 3 category variants, and 4 feed families. Add new vocabulary found in page titles, reviews, listings, and job posts. Stop a branch after two consecutive variants produce no new company or source family. Report the next frontier so the pool can keep expanding.

### 3. Find actual companies

Use the host assistant's web search or browser tools when available. Search by frontier cell, not with one broad query:

- `"[category]" "[city]" emergency OR after-hours`
- `site:[directory-domain] [category] [city]`
- `"[pain phrase]" "[category]" [location]`
- `[location] [association wording] member directory [category]`
- `[category] [location] hiring dispatcher OR receptionist`
- `[company name] reviews missed call OR no answer`

For each candidate record `name`, `location`, `category`, `source_type`, `source_backend`, `search_query`, `source_url`, `business_url`, `contact_url`, `evidence`, `evidence_excerpt`, `observed_at`, `notes`, and `tags`. Keep the exact page, post, or profile URL that supports the claim. If only a search snippet is available, mark the record `needs_verification`.

### Research routing

Use the host assistant's available web, browser, search, and page-reading tools. Route each source family to the most reliable available method:

1. Check which search and page-reading tools are available before platform-specific work.
2. Search broad web demand, then open promising pages instead of relying on snippets.
3. Use source-native read-only methods for communities, public social posts, job boards, company pages, public APIs, and RSS when those methods are available.
4. Run independent source families in parallel, then merge results through the same candidate schema.
5. Preserve `source_backend`, `search_query`, the exact returned URL/ID, and a short evidence excerpt so every lead has a research trace.
6. If a source method is unavailable or fails, retry once, use another available method, and label the coverage gap. Never guess a command, access private sessions, auto-login, bypass rate limits, or present an unavailable source as checked.

Prefer this sequence: `check tools → search → open exact result → capture evidence → normalize → deduplicate → score`. A search result alone is discovery, not proof.

### 4. Normalize, score, and prevent repeats

Write raw candidates to JSON or CSV and run:

```powershell
python scripts/normalize_leads.py `
  --input raw_candidates.json `
  --output clientflow-report.json `
  --html clientflow-dashboard.html `
  --csv clientflow-queue.csv `
  --registry clientflow-registry.json `
  --limit 25 `
  --offer "<offer>"
```

The script:

1. normalizes URLs and company identity
2. merges duplicate records from different sources
3. uses a persistent registry to exclude already-seen companies on later runs
4. scores fit, intent, evidence quality, and reachability separately
5. assigns a priority tier and verification state
6. creates a trigger, contact route, and conservative opening-line draft
7. writes a ranked queue, coverage summary, and next search frontier
8. emits a single-canvas dark dashboard for reviewing the map

The script uses only Python's standard library. If a registry is supplied, report both `new_leads` and `seen_leads`; never silently discard the fact that a result was previously seen.

### 5. Present the queue

Lead with the top 10 new prospects, not the entire raw search log. For each one show:

1. why it matches the offer
2. the public trigger and evidence URL
3. contact route and reachability state
4. opening-line draft, labeled as a draft
5. the next verification action

Then show coverage, unseen frontier cells, seen-company count, and caveats. Link the JSON, CSV, HTML, and registry artifacts.

## Scoring rules

Keep the dimensions visible:

- `fit_score` — buyer/category/location match
- `intent_score` — explicit urgency, hiring, complaint, or response signal
- `evidence_score` — source URL plus clear, recent, inspectable evidence
- `reachability_score` — business/contact URL or public contact route
- `total_score` — transparent combined score, not a conversion prediction

Use `priority: A` for strong fit plus an observable trigger, `B` for a credible fit needing verification, and `C` for weak or incomplete evidence. A high score never overrides a missing source URL.

## Quality gates

Reject or flag:

- directories with no named company
- generic category matches with no buyer-specific signal
- private or inaccessible pages
- duplicate businesses under multiple source URLs
- ungrounded contact details
- claims stronger than the evidence supports

## Output schema

```json
{
  "name": "Example Plumbing",
  "location": "Austin, TX",
  "category": "Emergency plumbers",
  "source_type": "public review page",
  "source_backend": "host web search",
  "search_query": "emergency plumbers Austin after-hours",
  "source_url": "https://example.com/evidence",
  "business_url": "https://example.com",
  "contact_route": "business website",
  "evidence": "Public review language indicates unanswered after-hours calls.",
  "evidence_excerpt": "Recent review: difficulty reaching the team after hours.",
  "trigger": "Recent public evidence of after-hours response friction.",
  "opening_line": "Draft: I noticed the after-hours response issue mentioned on your public review page — how are you handling those calls today?",
  "fit_score": 30,
  "intent_score": 28,
  "evidence_score": 20,
  "reachability_score": 10,
  "total_score": 88,
  "priority": "A",
  "verification": "verified"
}
```

If a field is unknown, use an empty string and explain the gap in `notes`; do not fill it with an assumption.

## Common mistakes

- Returning a market map instead of companies someone can contact.
- Treating a generic category match as buying intent.
- Reusing the same query across every location.
- Losing the evidence URL while summarizing.
- Sending the same lead again because no registry was maintained.
- Writing personalized copy that adds facts not present in the evidence.
- Hiding uncertainty behind a precise-looking score.
