# Information Domain Analysis learning in STIX 2.1

Every completed Information Domain Analysis (IDA) run records what it established as STIX 2.1 objects. They are staged for Teable's review, and once reviewed they improve later runs. The owner's development hold keeps the path closed for now: nothing is built, queued or written until Quintin lifts the hold in `docs/governance/run-publication-hold.md`.

## Owner decisions

- 3 October 2026 (Quintin): learning is for the Teable layer "to continuously improve agents to make the system more efficient but is not something that should be reflected in the app until teable makes those necessary adjustment based on success/failure review". It starts only after a run completes.
- 3 October 2026, the development hold: no run data reaches Teable and no table is created for runs unless Quintin specifies otherwise.
- 15 October 2026 (Quintin): "Agreed on the learning aspect. We can have it on for all Information Domain Analysis run. Encode STIX and ensure its in the local codebase and then provide me a prompt for teable discussing these points so it know what it needs to do". STIX stays internal: no user toggle and no STIX file for users. A STIX file would be an amendment to the PDF-only Report Standard lock.

## How it works

1. The run issues its report as usual. Learning never changes the result: `analyzeInformationDomain` hands the finished result to `queueInformationDomainLearning` and returns at once.
2. `lib/tracegrid/analyst/information-domain/stix.ts` builds the STIX 2.1 bundle and one observation per object. It is pure: it reads nothing, writes nothing, and imports only the tool's own code.
3. `lib/tracegrid/intelligence/stix-learning.ts` queues the observations in the deferred queue, in batches of twenty.
4. The minute drain (`lib/tracegrid/intelligence/deferred-teable.ts`, kind `stix`) appends each batch to `IDA STIX Observations` under the shared Teable budget.
5. Teable's review consolidates the observations into `IDA STIX Knowledge` and promotes only what is established (`docs/integrations/ida-stix-learning-teable-prompt.md`).
6. Later, and only with Quintin's approval of that read path, a run may be offered promoted items for its environment as leads. It re-reads and cites the original sources, never TraceGrid's earlier output. That read path is not built.

The hold closes the path twice. `queueInformationDomainLearning` returns before it builds or queues anything, and `writeStixObservations` drops a queued batch before it touches Teable. TraceGrid never creates the tables: Teable builds them from the owner's prompt. If the table or one of its required columns is missing, a batch is dropped rather than block the queue.

## What a run contributes

| IDA finding | STIX 2.1 | Observation kind | Review |
| --- | --- | --- | --- |
| State actor | `identity` (organization, sector government) | State actor | Pending |
| Media actor or outlet (one identity when both) | `identity` (organization, sector communications) | Outlet | Pending |
| Non-state or other organization | `identity` (organization) | Organization | Pending |
| Individual | `identity` (individual) | Public figure | Owner: TraceGrid cannot tell from one run that a person is public |
| Narrative | `x-tracegrid-narrative` (TraceGrid extension) | Narrative | Pending |
| A narrative's sponsor | `relationship` attributed-to, narrative to sponsor | Attribution | Owner |
| Claim | `x-tracegrid-claim` (extension) with status, plus its `sighting` (count, first and last seen, platform counts), `observed-data` and `domain-name` objects | Claim: Speculative, Confirmed or Refuted | Pending; Owner when the claim is attributed to someone |
| Domain that carried a narrative or claim | `domain-name` | Domain | Pending |
| Technique a run tagged from DISARM or ATT&CK (once runs tag them) | `attack-pattern`, or the catalog's own object, with `uses` | Technique | Pending; Owner when an actor uses it |

Every object is created by the TraceGrid identity and marked with the statement "TraceGrid analytic draft · Not an official DoW or IC product". Confidence follows the STIX 2.1 High/Medium/Low scale: high 85, moderate 50, low 15.

Identifiers are deterministic, so observations merge rather than duplicate. A domain uses the STIX namespace for cyber-observables, so it gets the same identifier anywhere. TraceGrid's own objects use TraceGrid's namespace (UUIDv5 of `stix.tracegrid.ai`), keyed by kind, normalized name and the run's GENC country code: the same outlet, actor, narrative or claim seen in two runs about one country is one object. Each run's sighting has its own identifier.

## What is never kept

- Who ran an analysis or why: the user, the document ID, the subject, the purpose, the decision type, the recipient, and the actors, audiences and sources the analyst named at intake. A run's rows share a random run key that identifies no one.
- The accounts behind social posts. They are counted (named accounts and unidentified accounts), never listed. Links to posts are never kept either, because a post's link names its account. Only web sources that are not posts become references and domains.
- Expert context nobody checked. Expert context is kept only when the run's check corroborated or contradicted it, on the sources of that check.
- Audience segments, audience lines, recommendations, the bottom line, sentiment and figures. These are the analysis itself, and learning from them would be circular.
- Anything from a run that issued no report, whose later round failed (stop reason `incomplete`), or that is marked CUI. The IDA intake carries no marking today; if it gains one, a CUI run still contributes nothing.

## Safeguards

- A run only stages. The boundary accepts a row only with Review `Pending Review` or `Owner Review`, a well-formed key and STIX ID, a known kind and bounded sizes, so no row can arrive promoted.
- Learned tables are their own. The boundary appends to `IDA STIX Observations` only. It creates no table and updates or deletes no row, and it writes no catalog, baseline or contradiction table.
- People and attributions wait for Quintin, so planted content cannot quietly turn into a learned attribution.
- The Information Domain tool stays siloed. Its only new import is the learning boundary in `service.ts`, recorded with the owner's approval in `tests/tracegrid-analyst-workspace.test.ts`. It still writes no mission or runtime record.

## Not built yet

- The read path that offers promoted items to a later run as leads. It changes what the analyst model reads, so it needs Quintin's approval.
- DISARM and ATT&CK technique tagging in IDA. The encoder accepts tags, and uses a catalog's own STIX identifier when one is given, but runs do not tag techniques yet.
- A STIX file for users. That would be an amendment to the Report Standard lock.

## Files

- `lib/tracegrid/analyst/information-domain/stix.ts`: the encoder.
- `lib/tracegrid/intelligence/stix-learning.ts`: the learning boundary and the drain's writer.
- `lib/tracegrid/intelligence/deferred-teable.ts`: the `stix` job kind.
- `lib/tracegrid/analyst/information-domain/service.ts`: the hand-off after the report is issued.
- `docs/integrations/ida-stix-learning-teable-prompt.md`: the Teable build prompt. The tests check that it names every column the boundary writes.
- `tests/tracegrid-ida-stix.test.ts`, `tests/tracegrid-run-publication-hold.test.ts` and `tests/tracegrid-analyst-workspace.test.ts`: the proofs.
