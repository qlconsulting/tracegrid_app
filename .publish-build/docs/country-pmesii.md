# Country PMESII

Each country carried for a geographic combatant command has a PMESII matrix in the Country PMESII table (`tblXUbv1nuRZxla9LFy`) in base `bsefETWqluitbiLBUXL`. The United States has the same matrix. This directory is separate from Combatant Media and from Rival Ads.

The six variables are Political, Military, Economic, Social, Infrastructure, and Information. Each variable has six factors: Areas, Structures, Capabilities, Organization, People, and Event. The guideline on a cell is the input rule for that section. Agents record a sourced statement only when it fits that guideline. The guideline itself is not rewritten by a mission.

A new cell starts unassessed. The source link on that row is a public page already carried for the country, so agents know where to look. It is not an assessment.

How mission work uses it
On planning, collection, validation, and analysis, a mission that names a covered country receives that country's matrix. Agents use it as a supplemental reference. An assessment is not evidence. When validation accepts a newer public finding that fits one cell and disagrees with the statement already there, the conductor stores the old statement in Previous and writes the newer statement, with its source and date. An older finding does not replace a newer statement. A mission that names more than one country does not write. Corrections also reject private or credential-bearing URLs, future publication dates, and quotes explicitly naming only a different covered country. Saved context reads are cached for 60 seconds; assessments still depend on the preceding claim-specific validation.

Conductor tailoring
The maintenance job emits up to five country-update proposals in its `conductor` output. It does not submit missions or generate agent definitions. A later mission uses these country-expertise and strategic-intelligence proposals within the selected scope and authorized catalog, and stops for explicit owner acceptance before tasking. AxiomForge tailors assigned specialists within their standing contracts. The Conductor keeps its locked foundation. Validated findings update a cell only when they fit its guideline.

The weekly review
`automation/country-pmesii-weekly.mjs` supplies the Teable automation script. It reviews up to 180 cells due after seven days. The current 1,080-cell framework fits in seven daily batches; future growth needs a capacity review. Merging this source does not activate or update a deployed workflow. A sourced cell whose date is older than seven days is marked stale. The review leaves the guideline and the assessment text in place. Grant `AUTOMATION_TOKEN` and `PUBLIC_ORIGIN` only.

## Active maintenance schedule

Activated on September 26, 2026 under workflow `wfltF3oE6NTLguczU4Z`, **TraceGrid Country PMESII daily review**, daily at **09:20 America/Los_Angeles**. The trigger and script passed validation; the initial validation batch saved freshness reviews for 180 of the 1,080 cells. The workflow is active with no unpublished draft. Its first scheduled firing is September 26 at 09:20 Pacific. [Activation receipt](verification/2026-09-26-automation-activation.md).

An administrator can align missing cells through `POST /api/country-pmesii` with `{"operation":"sync"}`. Sync adds missing cells and refreshes a guideline that changed in the catalog. It does not clear assessments. `{"operation":"review"}` runs the same staleness pass from the app.
