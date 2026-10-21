# Mission Intake suggestions — 2026-09-25

Request: Populate as much of Mission Intake as can be accurately assessed from ingested material, manual input and intake information, including suggested names/descriptions. Keep suggestions sourced and editable; make no unrelated changes.

## Changes

- Current human intake now grounds suggestions from manual name/description, Who/What/When/Where/Why, keywords, focus, explicit date/timezone/source choices, search hints, deliverable specifics and Direct Entry/chat direction. Generated fields and assistant messages do not supply human authorization. Existing conversation remains available for descriptor qualification; new suggestions require current support.
- A manual mission name can trigger automatic cue preparation without requiring chat. Automatic preparation still cannot qualify or launch a mission.
- Source review and request review complete missing names, descriptions and keywords from literal, quoted subject details. The fallback requires a supported What, optionally adds Who, and retains a bounded contiguous supporting excerpt. It does not infer categories, dates, locations, priorities or tool access.
- Model instructions request every supported suggestion and explicitly withhold ambiguous or contradictory fields. Source descriptions remain proposals requiring adoption. A title/topic alone does not establish an objective.
- Suggested fields display expandable supporting input/source excerpts. Request-derived descriptions also expose explicit objective adoption. Human-owned values and deliberate blanks remain protected, including late responses.
- Source review contract v5 and intake review contract v4 distinguish the revised procedures from cached older results. Exact historical IDs/outcomes remain recoverable; current-version duplicate requests return their saved result. No historical operation or provider invocation was replayed during this work.

## Verification

- 55 focused tests passed across intake suggestions, source prefill, chat intake, intake contracts, ingestion analysis, mission parity and AI contracts.
- New regression cases cover source/file/extracted-URL suggestions, absent/invented subjects, manual descriptors, manual title cue preparation, description/Direct Entry, provenance, human edits/clears, source replacement, prior chat grounding, deliverable specifics, and versioned preparation deduplication.
- Chromium exercised the real Mission Intake UI with intercepted workspace/intake API responses: manual title triggered automatic suggestions, supporting excerpts rendered, manual edits and blanks survived subsequent preparation, and source-only names/descriptions remained proposals. Checked desktop and a 390px mobile viewport; no page runtime errors.
- Browser fixtures were isolated from saved user workspace and live model/provider operations. Authentication used the existing development preview flow. The fixtures establish UI/merge behavior, not live model accuracy or completed intelligence collection.
- Scoped ESLint and patch whitespace checks passed.
- Full TypeScript checking remains blocked by the same seven existing diagnostics: Google/Teable auth callback unions, auth BufferSource, credentials error shape, two Conductor interactive types, and Conductor service assignment types. No intake diagnostics remain.

## Recovery and scope

The sandbox restarted before the changes were committed. Restored only this request's recorded intake edits against unchanged baseline `5b16e70`, then repeated focused checks. Changes are confined to intake suggestion processing, its UI/provenance, model instructions, tests and this report. No deployment, monitor maintenance, provider configuration or operational mission was performed.
