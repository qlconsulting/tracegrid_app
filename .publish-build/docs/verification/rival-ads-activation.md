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

## Daily automation — active

- Workflow: `wflybxTsaURIh58b0cY` — **TraceGrid Combatant Media daily review**.
- Trigger: `cmug7d64w07mqtv0baps4b0qo`.
- Script action: `cmug7d6vq007tsx0bg3n59pmc`.
- Schedule: daily **09:00 America/Los_Angeles**, starting `2026-09-25T16:00:00.000Z`.
- Source: `automation/combatant-media-daily.mjs`.
- Each run selects at most eight oldest Page Check rows, accounting for checks already completed that local day. It requires 77 unique saved assignments, reads existing monitors only, and updates only Page Check and Ad Activity. It cannot create/delete monitors, sync the priority table, or run missions.
- The automation sandbox supports fetch but not Node sockets. Its homepage requests use the exact approved static HTTPS allowlist and do not follow redirects. A redirected page therefore remains unconfirmed with its actual HTTP status; the app's separate homepage checker retains public DNS validation and safe redirect handling.

**Activated and verified:** on 2026-09-25 UTC the user supplied a credential specifically for the automation. It was saved securely as `TRACEGRID_MISSION_AUTOMATION_RIVAL_KEY`, granted only to this workflow under alias `RIVAL_ADDS_API_KEY`, and never written into source or table data. The live script authenticated to the approved Rival Ads workspace, verified all 77 table assignments, and returned `already-reviewed` for the eight checks already completed on September 24 in Los Angeles. No duplicate outlet review was dispatched.

The activation API returned success. Independent workflow listing confirmed `isActive: true`, `hasDraft: false`, with one script action and the configured daily schedule. The first scheduled run is September 25, 2026 at 09:00 America/Los_Angeles; at activation, the scheduler reported `never_run`, which is expected before that time. The script also rejects a credential belonging to a different workspace before reading outlet rows.

## Mission-use clarification — 2026-09-25

Daily maintenance runs independently of missions. It keeps the saved homepage/ad notes current; it does not launch a mission or automatically make those notes relevant to one. The original daily eight-oldest-row rotation, 77-monitor allocation, and active 09:00 Pacific schedule continue.

Mission execution now reads the saved Page Check and Ad Activity fields rather than supplying only static outlet names. A media/news/advertising, information-environment, political/country-assessment purpose or explicitly named outlet must match the mission. Collection context is additionally limited to the exact current task and its named country, command, or outlet; another task assigned to the same agent cannot widen it. A generic collection task without an explicit matching scope receives no media reference. Planning, validation and consolidation use the matching mission scope. Intake and independent QA do not receive newly fetched maintenance context.

Only approved outlet identities and bounded, typed check timestamps, statuses and ad counts are supplied. Missing checks remain unknown, failed reads are explicitly unavailable, and arbitrary text in the table is not copied into model context. Rows are potential context, not verified evidence; the agent must use them only when their actual information bears on its task and must retain freshness, partial-data, source and claim-validation limits. This reference read is cached for 60 seconds and never calls Rival Ads, runs maintenance or writes table rows.

Verification: 57 focused context, automation and Conductor tests passed; scoped lint passed. A read-only check against the real table returned Kyiv Post's homepage check (`2026-09-25T00:23:48.440Z`, HTTP 200) and provider-reported ad check (`2026-09-25T00:23:44.356Z`) for a matching Ukraine task. No AI generation, provider collection, operational mission, scheduler replay or app publish was performed. TypeScript still reports the same seven pre-existing diagnostics outside this change. A readback confirmed the automation remains active with no draft.

## Scheduled execution verified — 2026-09-26

The first timer-driven execution is now confirmed: run `cmuh5csk106a9ya0bdiagcmof`, September 25, 2026 at 09:00 America/Los_Angeles (`2026-09-25T16:00:00.145Z`), succeeded. It reviewed eight rows, read advertising movement for all eight, and recorded zero monitor changes. Seven homepage responses were redirects or HTTP 403 and remain unconfirmed/unreachable; one returned HTTP 200. The workflow remains active with no draft and its existing credential binding unchanged. [Full activation inventory](2026-09-26-automation-activation.md).

## Implementation and verification

- Corrected the app alias from the nonexistent `RIVAL_ADS_API_KEY` to the existing `RIVAL_ADDS_API_KEY`, without modifying the credential.
- Followed the official `/api/openapi.json`: actual `data` envelopes, `source.domain`, pagination, explicit `regions` and `defaultRegion`, and bounded daily ad summaries.
- Monitor reconciliation uses eight-change batches, saves each confirmed create immediately, reconciles retained IDs, stops on ambiguous responses, and enforces the exact current 77-outlet list. Browser mutations require same-origin administrator access.
- The official API returned empty monitored regions when only `googleRegion` was supplied. Existing created IDs were preserved and configured with explicit `regions`/`defaultRegion`; final inventory confirms all 77 regions and active states.
- A concurrent workspace update temporarily restored the old Combatant Media files. Only this activation's files were restored from the durable session, followed by a fresh account/table reconciliation. Unrelated work was preserved.
- Eight focused tests passed, covering bounded activation, retention/de-duplication, partial-create checkpoints, no ambiguous replay, exact credential alias/envelopes, eight-row review limits, same-day duplicate suppression, and rejection of missing or wrong-account credentials.
- Scoped ESLint passed. The initial activation's TypeScript check reported no errors in these changes; four platform diagnostics and three diagnostics in concurrent Conductor edits were outside that scope.
- No app production build or app publish was attempted. The automation's tested draft was activated through its supported lifecycle. No operational mission was run.

The standing instructions remain saved in `docs/combatant-media-standing-instructions.md`; this activation and the user's subsequent substitution instruction supersede their earlier pending-approval status and unavailable-country allocation.
