# Country PMESII

Each country carried for a geographic combatant command has a PMESII matrix in the Country PMESII table (`tblXUbv1nuRZxla9LFy`) in base `bsefETWqluitbiLBUXL`. The United States has the same matrix. This directory is separate from Combatant Media and from Rival Ads.

The six variables are Political, Military, Economic, Social, Infrastructure, and Information. Each variable has six factors: Areas, Structures, Capabilities, Organization, People, and Event. The guideline on a cell is the input rule for that section. Agents record a sourced statement only when it fits that guideline. The guideline itself is not rewritten by a mission.

A new cell starts unassessed. The source link on that row is a public page already carried for the country, so agents know where to look. It is not an assessment.

How mission work uses it
On planning, collection, validation, and analysis, a mission that names a covered country receives that country's matrix. Agents use it as a supplemental reference. An assessment is not evidence. When validation accepts a newer public finding that fits one cell and disagrees with the statement already there, the conductor stores the old statement in Previous and writes the newer statement, with its source and date. An older finding does not replace a newer statement. A mission that names more than one country does not write, so a statement is not filed against the wrong country.

The weekly review
`automation/country-pmesii-weekly.mjs` is the Teable automation. Schedule it daily. Each run reviews up to 180 cells that have not been checked in seven days, so the full set is reviewed every week. A sourced cell whose date is older than seven days is marked stale. The review leaves the guideline and the assessment text in place. Grant `AUTOMATION_TOKEN` and `PUBLIC_ORIGIN` only.

An administrator can align missing cells through `POST /api/country-pmesii` with `{"operation":"sync"}`. Sync adds missing cells and refreshes a guideline that changed in the catalog. It does not clear assessments. `{"operation":"review"}` runs the same staleness pass from the app.
