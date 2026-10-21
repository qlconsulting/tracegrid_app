# Yorby retirement and mission search controls

## Completed changes

- Removed the saved `provider_anything-yorby-mcp` connection through the authenticated runtime API, together with its declared tracking tool and associated grants. The connection had no running invocations. Other connection IDs/revisions were verified unchanged. A final authenticated registry read after the restarts returned no Yorby matches.
- Removed Yorby from the provider catalog, Netlify key classification, installation path, special MCP inspection/dispatch code and obsolete setup guide. Retained a regression rejecting its old provider ID. Notte and its shared credential remain intact. Historical audit/execution/learning records were not erased.
- Replaced the comma-driven keyword input with removable chips. Enter or Add commits one keyword/phrase, clears the entry box and allows the next entry. Five is the maximum; case-insensitive duplicates and blank entries are rejected. Enter does not submit the mission.
- Added optional typed search targets: person, place, organization, thing/topic, social-profile URL, website URL and other identifier. Up to 20 targets are supported. They can be individually removed or cleared. Ordinary hostname/profile entries receive an HTTPS prefix; URLs containing credentials, token parameters, fragments or custom ports are rejected.
- Saved targets travel into native search scope, intake review, AxiomForge preparation and agent context. They are query hints, not identity verification, evidence, permission, automatic retrieval or tracking. They do not change analytical outputs, source categories, confidence targets or grants.
- New draft/plan writes, preparation and native launch enforce five keywords. Historical schemas retain the old read limit so existing saved lists remain readable; the UI displays excess entries and asks the user to remove them, rather than silently truncating them. New automatic keyword proposals are limited to five and preserve explicit human edits/clears.
- Search changes invalidate preparation fingerprints and prompt artifacts. Existing stale-response protection remains effective.

## Recovery and validation

Repeated sandbox restarts restored newer checkouts and erased temporary verification logs. Exact recorded edits were recovered from the session journal and applied only where their original text matched. CustomJS, LocalTry and the later Fuse integration were preserved. The final source was committed before further verification to protect the completed work.

On the final checkout:

- Main regression suite: **230 passed**, including seven new search-hint regressions and current provider tests.
- Chat/intake parity suites: **12 passed**. Total: **242 passing tests**.
- Scoped ESLint passed. The standard regression command now runs with one test worker to reduce sandbox resource usage.
- The final authenticated registry read confirmed Yorby remained absent.
- Authenticated desktop/mobile browser checks passed on the restored implementation before the latest restarts: sequential keyword entry; five-item cap; phrases; duplicate rejection; remove/replace; all target types; URL normalization/rejection; no target retrieval; save/reload/clear; legacy keyword preservation; no accidental mission submission, page errors or horizontal overflow. All browser-test writes used intercepted fixtures.
- A final browser repeat and type check timed out. The last completed type check before the later checkout refresh showed only the four existing platform auth/credential errors. Production build attempts were interrupted by sandbox restarts; no completed production-build result is claimed for this request.

The only real operational mutation was the explicitly requested Yorby removal. No paid model generation, provider collection, tracking, credential rotation or publication was performed.
