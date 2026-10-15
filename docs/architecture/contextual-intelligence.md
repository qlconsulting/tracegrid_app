# The Grid and TraceGrid's contextual intelligence

Owner requirements recorded on 15 October 2026. This document distinguishes the intended product behavior from the implementation and verification available on that date.

## Product purpose

**The Grid is TraceGrid's native feed reader.** It should show the latest reporting for countries and areas under each geographic combatant command's purview, with country-level access to the originating articles. It also supplies a changing picture of news, promoted narratives and the information environment for analysts.

The geographic groupings are AFRICOM, CENTCOM, EUCOM, INDOPACOM, NORTHCOM and SOUTHCOM. Use the maintained country/area inventory and supported coverage associations. Functional commands are not additional geographic buckets. Publisher origin and article subject geography are distinct: an outlet based in one country may report on another.

The collected material must contribute to country PMESII, relevant mission agents, intelligence analysis and reports. Collection volume alone does not demonstrate this integration. Each consumer needs traceable source material, dates, provenance and the limits of the available evidence. Recurring maintenance runs independently of mission launches; missions consult relevant context within their existing authority and review process.

The Grid's reference news and country context are separate from the dashboard's current-session mission activity. A historical article, source check or advertisement must not be displayed as a new mission execution.

## Complementary inputs

| Input | Intended analytical use | Evidence required |
| --- | --- | --- |
| News and follower feeds | Read current country reporting; discover relevant sources; corroborate and review claims. | Actual article/feed URLs, source identity, supported country association, collection time and publication time when supplied by the publisher. |
| Rival Ads observations | Identify changes in advertising and promoted messages; examine possible narrative campaigns. | Attributable ad text or creative references, advertiser/publisher identities, timestamps, serving geography and evidence links. Activity counts alone establish only activity. |
| Doctrinal reference documents | Supply relevant official context and analytical frameworks to agents and products. | Document identity, issuing body, source URL, date/version, review status and applicable country or subject. |
| Country PMESII | Maintain sourced assessments and history that analysts and relevant missions can consult. | Dated, cited assessments; explicit uncertainty and review state; preservation of human edits and prior evidence. |

Advertising, publisher location or country association alone does not establish state sponsorship, falsehood or deceptive intent. Keep advertiser identity, publisher origin, serving geography, coverage association, article subject geography and evidenced affiliation separate. A feed subscription does not validate every article claim. Existing claim review, human approval and QA remain applicable.

## Collection boundaries

- **Rival Ads Media** (`tblXRKE2RtsTUgqyALK`) holds the dedicated advertising assignments. The original 77 records and all original cells were copied and compared before separation. The requested target is 150; actual account entitlement and future allocation remain operator decisions.
- **Combatant Media** (`tblcrgK1sk5tjJEqxLN`) is the follower catalogue. Its original fields and records remain, with fields for source type, provenance, publisher location, feeds, verification and confirmed following. The RSS ceiling is 8,000 or a lower verified account allowance; social/API allowances are separate.
- **Collected Source Material** (`tbl9BPfWO89y1HxMvIj`) holds captured article references. `Observed At` is a collection timestamp, not a publisher's publication date.
- **Command Source Reference** (`tblxJ17aow4CuFJ7xCT`), **Country PMESII** (`tblXUbv1nuRZxla9LFy`) and the **Doctrinal Reference Directory** (`tblcZ5JjMcMn2H2aXBS`) retain their distinct roles and review rules.

Discovery, website access, publisher identity, editorial credibility, feed validity, article-claim validation and confirmed following are separate states. Record only the state actually established. Public university monitoring concerns institutional news, research and aggregate campus reporting. Directory inclusion and citation volume are discovery aids, not quality or affiliation certifications.

## Current implementation and remaining work

The Grid already combines its configured news sources with collected country article references. The reference reader checks safe article URLs, titles, country/command associations and collection times; deduplicates article URLs; and preserves collection time separately from publication time. It currently reads at most 200 recent rows across a seven-day window and shares a 15-minute cache. This bounded reader does not establish complete coverage for every country or every registered feed. See [reference-news.ts](../../lib/tracegrid/grid/reference-news.ts) and [news.ts](../../lib/tracegrid/grid/news.ts).

The [upgraded Rival Ads template](../../automation/templates/rival-ads-upgraded-account/README.md) is saved as an inactive, unbound draft. Its checked-in script is disabled by default. The owner will configure and run it later. Its review mode records advertising movement summaries; it does not yet collect the attributable messages and creative references needed for narrative analysis.

The table separation is not yet a completed application cutover. The legacy fixed-list maintenance and application references still require retargeting to the dedicated Rival table before expanded follower records are inserted. That maintenance can remove off-list records. Preserve the original 77 assignments, history, human notes, exclusions and account ownership during the remaining work. Use a separate workflow and assignment table for each Rival workspace; never silently rebind historical monitor IDs.

The worldwide source catalogue remains a candidate/review workload. Accessibility and preliminary feed checks do not establish credibility, confirmed subscriptions or completed worldwide coverage. Actual Follow.it account usage and allowance must be established before following at scale. The owner accepted the existing TaskMagic collection workflow as working; additional setup, migration and cutover work was canceled.

The existing Information Domain tool already consumes dated news and Country PMESII references. Broader use of advertising content, doctrine and the combined contextual layer by mission agents and products still requires consumer-by-consumer verification. A populated table is not proof that those consumers receive or correctly use it. See [Analyst Workspace](../integrations/analyst-workspace.md).

## Completion evidence

The remaining integration should demonstrate:

1. Latest country reporting can be reached from the appropriate geographic command, with visible source links, accurate dates and explicit coverage gaps.
2. The original follower records and Rival assignments survive expanded collection, with human edits and identity-based exclusions preserved.
3. Advertising narrative findings cite actual attributable content and retain uncertainty; activity counts remain labeled as activity.
4. Relevant PMESII assessments, agents and products can retrieve the intended context, cite its provenance and retain their existing review boundaries.
5. Feed allowance, successful following, source checks and collection outcomes are recorded from observed results.
6. Every covered outbound request has a confirmed NoCodeBackend receipt before dispatch and records its outcome; failed receipt storage prevents dispatch. See [API coordination](./nocodebackend-api-coordination.md).

These requirements do not activate an automation, allocate monitors, add subscriptions, broaden the PMESII country inventory, change locked governance or publish the app.
