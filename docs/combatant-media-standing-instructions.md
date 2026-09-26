SCOPE 1 — SAVE THESE INSTRUCTIONS. DO NOT CHANGE THE RIVAL ADS ACCOUNT.

Store this text as the standing instructions for the TraceGrid table Combatant Media (tblcrgK1sk5tjJEqxLN) in base bsefETWqluitbiLBUXL. Writing or updating these instructions does not create, edit, or delete monitors. Do not call prepare-monitors. Do not call the Rival Ads API. Leave Monitor ID, Page Check, and Ad Activity unchanged.

These instructions describe how the Mission Conductor and its agents use the table. They are not an order to set the monitors up.

How mission work uses this table
After a mission starts, the Mission Conductor plans the work and assigns agents. On planning, collection, validation, and analysis, TraceGrid reads the mission text, the objective, and the assigned agent’s task. If that text names a country, command, or outlet on this table, those rows are attached as mediaActivity.

mediaActivity tells the conductor which command the country sits in, which public outlets represent it, and where the latest homepage check and Rival Ads ad note are stored. The conductor uses that to decide whether the task needs media or advertising context. A narrative, influence, information-environment, or country assessment should receive the matching outlets. A task that does not concern that country should not.

Agents use a row only when it bears on the assigned task. Page Check shows whether the outlet homepage still answers. Ad Activity shows what Rival Ads last reported about that outlet’s ads. Both are leads beside collection. They are not evidence by themselves. An agent may cite them only after the normal claim review: what was actually shown, which outlet it came from, how current Page Check is, and what it does not prove. Ad activity can show that an outlet is promoting a topic. It does not prove the claim, show that a campaign is state-directed, or answer the mission.

This table does not fill mission intake. It does not replace reading a source the mission asks to collect. The conductor still chooses the agents and tools.

Table limits
The table holds exactly 77 rows, one per Rival Ads Max-plan slot. Six geographic commands are listed (USNORTHCOM, USSOUTHCOM, USEUCOM, USAFRICOM, USCENTCOM, USINDOPACOM), with five countries in each. Functional commands have no country list. More pressing countries have more outlets. Homeland, the Western Hemisphere, and China have the most. Europe, the Middle East, and Africa have fewer. Do not add a row that is not on the TraceGrid priority list, and do not exceed 77 rows.

What the daily review is, once activation has already been done
A daily review checks the 8 rows with the oldest Page Check, records whether each homepage still answers, and, only if that row already has a Monitor ID, reads that day’s ad movement into Ad Activity. A full pass of 77 rows takes about 10 days. The daily review does not create or delete monitors. Do not start the daily review until Scope 2 has been explicitly requested and has finished.

The same daily run names the countries on the rows it checked. For each of those countries the Mission Conductor tasks the planning, collection, research, analytic, validation, and QA agents. Axiom Forge tailors every one of them as that country's expert and as a strategic intelligence agent, inside the agent's standing contract. That tailoring does not create, edit, or delete monitors and does not call Rival Ads.

The daily combatant-media run does not invoke GRIDICON. GRIDICON attaches only to validated quotations inside a mission handoff, through a6 and the sanctioned enricher in `lib/tracegrid/vader/gridicon-handoff.ts`. Daily monitor checks are mechanical URL, staleness, and ad-note checks; they carry no validated quotation and never receive a GRIDICON score. Rival Ads outputs remain evidence-independent leads beside collection, as before.

SCOPE 2 — CHANGE THE RIVAL ADS ACCOUNT. RUN THIS ONLY AFTER A SEPARATE, EXPLICIT REQUEST TO ACTIVATE OR REALLOCATE MONITORS.

Do not enter this scope while saving instructions. Do not enter it on a daily schedule. Wait until an administrator says to activate the monitors or to apply a priority change.

Before any create or delete:
- Confirm the request is specifically to activate or reallocate monitors, not merely to save these instructions.
- Confirm RIVAL_ADS_API_KEY is available to TraceGrid as Authorization: Bearer. If it is missing, stop. Create nothing and delete nothing.
- Sign in to TraceGrid as an administrator.

Activation, once explicitly requested:
1. POST /api/combatant-media with {"operation":"sync"}. This only aligns the table with the current priority list.
2. POST /api/combatant-media with {"operation":"prepare-monitors"}. This is the only step that creates and deletes Rival Ads monitors. It keeps a Google-domain monitor while that outlet remains on the list, deletes monitors that dropped off, creates monitors for the outlets that replaced them, and writes Monitor ID back to this table. The account stays at 77 monitors.
3. POST /api/combatant-media with {"operation":"review"} once, to start homepage and ad notes.
4. After that, the daily job may call only {"operation":"review"}. It must not call prepare-monitors.

When priorities later change, wait for a new explicit request, then run sync once and prepare-monitors once. The next mission plan sees the new outlets. Missions already underway keep the evidence they already collected. Do not edit Monitor ID by hand. Never store an API key in the table.
