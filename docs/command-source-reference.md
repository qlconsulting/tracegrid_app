# Command Source Reference

This directory is separate from Combatant Media and from Rival Ads. It does not create monitors, read advertising, or stay inside the 77-slot list.

The table Command Source Reference (`tblxJ17aow4CuFJ7xCT`) in base `bsefETWqluitbiLBUXL` holds known public outlets and official pages for the countries TraceGrid carries on each geographic combatant command, plus the U.S. equivalents. Categories match the intake buttons: U.S. and foreign national media, U.S. and foreign local media, think tanks, academic journals, web, intelligence reports, U.S. and foreign government releases, media and industry journals, and official defense sites.

The seed list is every known public outlet carried for those countries, including national and local newsrooms, not a sample and not the 77-slot advertising list. It is not closed. When collection uncovers a public outlet that is not already listed for that country and category, validation appends it with origin `discovered`. Those rows are kept when the seed is synced. Reads page through the whole table, so outlets added after the first thousand stay in the scrub. The weekly scrub checks URLs and records whether they still answer. It does not delete an outlet because a homepage failed, and it does not call Rival Ads.

How mission work uses it
On planning, collection, validation, and analysis, a mission that names a covered country or command receives a short lead list from this table, including the U.S. equivalents. Agents use those leads to search. Validation records one coverage gap when a category in scope has no collected page from any known outlet in that category. The gap is a lead. It does not by itself reject evidence that was collected from somewhere else.

Conductor tailoring
A scheduled run does not leave the search to a blind fetch. Each day the job names up to five countries whose rows are oldest. For each of those countries the Mission Conductor tasks the planning, collection, research, analytic, validation, and QA agents. Axiom Forge tailors every one of them as that country's expert and as a strategic intelligence agent, inside the agent's standing contract. The same roster is used for every covered country. The conductor itself keeps its locked foundation.

The scrub
`automation/command-source-reference-weekly.mjs` is the Teable automation. Schedule it daily. Each run checks up to 80 rows that have not been confirmed in seven days, so the whole directory is scrubbed every week. Grant `AUTOMATION_TOKEN` and `PUBLIC_ORIGIN` only. Do not grant the Rival Ads key to this automation.

An administrator can align the table with the seed through `POST /api/command-source-reference` with `{"operation":"sync"}`. `{"operation":"scrub"}` checks 40 of the oldest rows from the app. Neither operation talks to Rival Ads.
