# Rival Ads activation

The user explicitly authorized establishment and activation, then directed that rejected countries advance to the next country in the existing priority order while retaining 77 monitors.

## Verified live result

- Workspace: **The Leverage Lab** (`3921e7b8-dd56-4886-a01e-79ab7ffc770f`).
- Provider inventory: **77 active Google monitors**, all with the intended serving region.
- Combatant Media: **77 rows and 77 distinct saved Monitor IDs**.
- Final reconciliation: 77 matches, zero creates, zero retirements, zero activation/region changes pending.
- The old off-list `News` monitor was removed only when the last replacement slots required room. The account never exceeded 77 monitors during activation.
- Initial review: eight rows checked, eight HTTP 200 homepage results, and eight successful provider ad-movement reads saved as bounded notes. These are contextual leads, not independently verified evidence or mission completion.

## Provider-driven priority substitutions

Rival Ads explicitly rejected these Google serving locations with HTTP 400. The user's follow-up authorized the substitutions:

| Rejected country | Slots | Next supported priority country | Replacement outlets |
|---|---:|---|---|
| Cuba (CU) | 1 | Ukraine | Kyiv Post |
| Russia (RU) | 3 | Poland | TVN24, Onet, Gazeta Wyborcza |
| Iran (IR) | 4 | Israel | Jerusalem Post, i24NEWS, Israel Hayom, Israel National News |
| North Korea (KP) | 3 | Philippines | Rappler, ABS-CBN News, GMA News |

People's Daily was reconciled to the provider's actual canonical domain `people.cn` after creation normalized `en.people.cn`. The existing returned monitor was kept; it was not blindly recreated. The next-priority substitutions reduce the original five-country count in affected commands; 77 outlet slots and all six commands remain represented.

## Daily automation — prepared, not activated

- Workflow: `wflybxTsaURIh58b0cY` — **TraceGrid Combatant Media daily review**.
- Trigger: `cmug7d64w07mqtv0baps4b0qo`.
- Script action: `cmug7d6vq007tsx0bg3n59pmc`.
- Schedule: daily **09:00 America/Los_Angeles**, starting `2026-09-25T16:00:00.000Z`.
- Source: `automation/combatant-media-daily.mjs`.
- Each run selects at most eight oldest Page Check rows, accounting for checks already completed that local day. It requires 77 unique saved assignments, reads existing monitors only, and updates only Page Check and Ad Activity. It cannot create/delete monitors, sync the priority table, or run missions.
- The automation sandbox supports fetch but not Node sockets. Its homepage requests use the exact approved static HTTPS allowlist and do not follow redirects. A redirected page therefore remains unconfirmed with its actual HTTP status; the app's separate homepage checker retains public DNS validation and safe redirect handling.

**Remaining blocker:** the existing `RIVAL_ADDS_API_KEY` credential is granted to TraceGrid but has no grant to this automation. The live action test correctly stopped with “Grant the existing RIVAL_ADDS_API_KEY credential to this automation before activation. No rows or providers were changed.” The workflow is left in draft to avoid scheduling known failures. This session does not expose the secure `request_credential` card, and copying/rebinding the secret value is not permitted. Grant the existing credential to the workflow, then test its action and activate the schedule. No new API key or secret rotation is needed.

## Implementation and verification

- Corrected the app alias from the nonexistent `RIVAL_ADS_API_KEY` to the existing `RIVAL_ADDS_API_KEY`, without modifying the credential.
- Followed the official `/api/openapi.json`: actual `data` envelopes, `source.domain`, pagination, explicit `regions` and `defaultRegion`, and bounded daily ad summaries.
- Monitor reconciliation uses eight-change batches, saves each confirmed create immediately, reconciles retained IDs, stops on ambiguous responses, and enforces the exact current 77-outlet list. Browser mutations require same-origin administrator access.
- The official API returned empty monitored regions when only `googleRegion` was supplied. Existing created IDs were preserved and configured with explicit `regions`/`defaultRegion`; final inventory confirms all 77 regions and active states.
- A concurrent workspace update temporarily restored the old Combatant Media files. Only this activation's files were restored from the durable session, followed by a fresh account/table reconciliation. Unrelated work was preserved.
- Seven focused tests passed, covering bounded activation, retention/de-duplication, partial-create checkpoints, no ambiguous replay, exact credential alias/envelopes, eight-row review limits, same-day duplicate suppression, and fail-closed missing-grant behavior.
- Scoped ESLint passed. TypeScript reports no errors in these changes; four existing platform diagnostics and three diagnostics in concurrent Conductor edits remain outside this scope.
- No production build or publish was attempted. No operational mission was run.

The standing instructions remain saved in `docs/combatant-media-standing-instructions.md`; this activation and the user's subsequent substitution instruction supersede their earlier pending-approval status and unavailable-country allocation.
