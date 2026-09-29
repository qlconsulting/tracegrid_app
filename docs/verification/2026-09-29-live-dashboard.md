# Live dashboard layout and signal mapping — 2026-09-29

The dashboard fills the available space beside the existing navigation. The dashboard route alone bypasses the shared 1,280px maximum; its own 1,900px maximum is removed. Other pages retain their existing frame. Desktop uses three columns, intermediate widths two, and small widths one. The header now uses the same TraceGrid mark and wordmark treatment as the navigation.

## Scope and input mapping

`GET /api/dashboard` authenticates through the existing identity scope and reads the session-selected workspace. A run is eligible only when its ID equals the workspace active mission ID, its saved session equals the current signed-in session, its owner/app/base match, and its lifecycle has not ended. There is no history fallback. A filled draft, source intake, saved reference, enabled agent or configured connection cannot populate this dashboard.

| Panel or measurement | Actual input and behavior |
| --- | --- |
| Mission profile | Eligible run's saved mission, run status and workflow checkpoint. Requested places and output language are labeled as request scope. |
| Active missions | One only for an eligible run in an active status; otherwise zero. |
| Evidence count | Deduplicated current collection evidence whose successful invocation, task, mission and agent match. Reviewed count uses actual saved validation governance. |
| Recorded executions | Current run collection invocations, joined with durable completion records by ID. Source intake and harmless tests are excluded. |
| Performance chart | Collection timestamps grouped into 24 UTC hour buckets, ending in the current hour. No forecasts or invented trend percentages. |
| Source diversity | Distinct recorded HTTPS source URLs and recorded source categories. No fabricated diversity percentage or target. |
| Agent assignment grid | Agents assigned by this run; saved task/status, running collection tasks and cognitive jobs, finished task count and first recorded execution time. Detail dialogs show these same records. |
| Task and evidence feed | Current collection tasks, collected evidence and current agent preparation records. Date filtering uses UTC; kind filters affect only this feed. Shows up to 50 matching records with the full matching count. |
| Globe | Evidence with explicit finite numeric `location`/`geo` latitude and longitude, valid bounds and a source URL. Markers are labeled source-reported locations. No geocoding of requested places and no fabricated arcs. Unlocated evidence remains counted in the feed. |
| Telemetry alerts | Saved plan/result gap count, failed/blocked/indeterminate collection attempts, evidence awaiting validation and evidence lacking plot-ready coordinates. Read-only; no fake configurable monitoring rules. |
| Timeline | Saved Conductor stages. Completed is 100%, pending is 0%; running/blocked/failed have no invented percentage. Stage timestamps remain unfilled because the stage contract does not record them. |
| Conductor communications | Saved current plan-discussion messages. Links open the existing mission and plan discussion; dashboard viewing never queues an RFI or dispatches an agent. |

Average numeric confidence, assessed entity types and confidence thresholds remain unfilled: the inspected evidence contract does not supply these measured values. Requested confidence is not a measurement. Raw provider confidence fields are not silently promoted to validated mission scores. Future producers must record authoritative measurements before these displays can be populated.

## Read-only and empty-state behavior

- Visible dashboard polls saved data every five seconds after the previous request completes. Hidden tabs pause requests; focus and manual refresh recheck state. Existing completion reads retain the journal's revision-aware cache.
- No active client workspace mission means no dashboard API polling and zero/empty values.
- Server responses are private and not browser/shared-cacheable. No raw arguments, tokens, provider configuration or evidence payload is serialized into the dashboard projection.
- Session/mission changes abort obsolete requests; response IDs must match the active workspace mission. Errors clear displayed records instead of leaving stale values appearing live.
- Viewing, filtering, expanding or refreshing the dashboard does not start, advance, approve, retry or replay work. The historical archive is not selected automatically.
- Removed the imported demo data file, synthetic curve, canned conversation, demo task details, hardcoded dates, fake online count, operator initials and local-only agent enable switches.

## Verification

- 19/19 tests passed after restoration: dashboard projection/handler tests plus existing account-isolation and session-workspace tests.
- Changed dashboard components, route, projection, fixture and tests passed ESLint; whitespace check passed.
- Actual dashboard, layout and polling hook passed controlled Chromium scenarios at 2136, 1440, 1024 and 390px before the second restart. These used isolated HTTP fixtures produced by the actual server projection, a stub globe renderer and Next component adapters. Verified width, no horizontal page overflow, zero/empty states, mapped populated values, agent dialog, feed kind/date filters, timeline details, expanded-map dialog, periodic read updates, failure clearing, late-response/session fencing, shared logo reference, no browser errors and zero mutation requests.
- Browser checks caught duplicate sibling keys during mission transitions; unique component-prefixed keys fixed the issue before all four viewport runs passed.
- The restored application files exactly match the successful controlled-browser version. The isolated fixture deadline is pinned in the distant future so the tests do not expire with the calendar. Tests and browser runner are committed for repeatability.
- Preview `/api/dashboard` returned HTTP 401 without authentication after final restoration; the shared `/tracegrid-mark.png` asset returned HTTP 200. No live mission, model generation, provider request or production evidence write was used for verification.
- The separate full authenticated Preview/WebGL check was interrupted by a sandbox restart and is not claimed as passed. The sandbox was using approximately 3.5 GB of its 4 GB memory limit afterward; another full browser launch was avoided. No full-project typecheck/build is claimed.

Two sandbox restarts discarded uncommitted changes. The final restoration replayed the exact dashboard file operations from the session into an allowlisted patch and saved a recovery checkpoint before further checks. This request has not been published.
