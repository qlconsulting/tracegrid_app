# Command Source Reference

This directory is separate from Combatant Media and from Rival Ads. It does not create monitors, read advertising, or stay inside the 77-slot list.

The table Command Source Reference (`tblxJ17aow4CuFJ7xCT`) in base `bsefETWqluitbiLBUXL` holds known public outlets and official pages for the countries TraceGrid carries on each geographic combatant command, plus the U.S. equivalents. Categories match the intake buttons: U.S. and foreign national media, U.S. and foreign local media, think tanks, academic journals, web, intelligence reports, U.S. and foreign government releases, media and industry journals, and official defense sites.

The seed contains the public outlets currently maintained in the catalog for those countries, including national and local newsrooms. It is not an exhaustive inventory or the 77-slot advertising list. It is not closed. When collection uncovers a public outlet that is not already listed for that country and category, validation appends it with origin `discovered`. Those rows are kept when the seed is synced. Reads page through the whole table, so outlets added after the first thousand stay in the scrub. The weekly scrub checks URLs and records whether they still answer. It does not delete an outlet because a homepage failed, and it does not call Rival Ads.

How mission work uses it
On planning, collection, validation, and analysis, a mission that names a covered country or command receives a short lead list from this table, including the U.S. equivalents. Agents use those leads to search. Validation records one coverage gap when a category in scope has no collected page from any known outlet in that category. The gap is a lead. It does not by itself reject evidence that was collected from somewhere else.

Conductor tailoring
The job emits up to five country-update proposals in its `conductor` output. It does not submit missions or generate agent definitions. Those proposals describe planning, collection, research, analytic, validation, and QA roles with country expertise and strategic intelligence guidance. A later mission must pass the existing owner plan-review gate before tasking its eligible agents. AxiomForge then tailors assigned specialists within their standing contracts. The Conductor keeps its locked foundation.

The scrub
`automation/command-source-reference-weekly.mjs` supplies the Teable automation script. When scheduled daily, it checks the oldest due rows, including unchecked rows first. Its daily batch is at least 80 and grows to one seventh of the directory, capped at 120. The current 687-row catalog fits in seven daily batches; directories larger than 840 rows need a revised schedule or batch budget. The `waiting` output exposes the backlog. Redirects are not followed by this sandbox script. Grant `AUTOMATION_TOKEN` and `PUBLIC_ORIGIN` only. Do not grant the Rival Ads key to this automation. Merging this source does not activate or update a deployed workflow.

## Active maintenance schedule

Activated on September 26, 2026 under workflow `wflK1Rfm6oEhuCXjmAt`, **TraceGrid Command Source Reference daily scrub**, daily at **09:10 America/Los_Angeles**. The trigger and script passed validation; the initial validation batch saved 99 review timestamps across the 687-row directory. The workflow is active with no unpublished draft. Its first scheduled firing is September 26 at 09:10 Pacific. [Activation receipt](verification/2026-09-26-automation-activation.md).

An administrator can align the table with the seed through `POST /api/command-source-reference` with `{"operation":"sync"}`. `{"operation":"scrub"}` checks up to 40 of the oldest rows using the app's public DNS, socket-pinning and redirect checks, stopping new checks before its 30-second read budget expires. Mission context reads cache the saved directory for 60 seconds. Neither operation talks to Rival Ads.
