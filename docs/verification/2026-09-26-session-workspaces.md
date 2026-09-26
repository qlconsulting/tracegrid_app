# Fresh sign-in workspaces — 26 September 2026

## Requested behavior

Each fresh sign-in starts a blank mission workspace. Previous missions are available only through explicit selection, and a prior mission URL must not reopen automatically after authentication. A reload within the same login retains that session's saved draft.

## Implementation

- Rotate a Secure, HTTP-only workspace nonce on successful email OTP, OAuth exchange, popup relay and developer preview authentication. Bind the server-derived workspace key to the authenticated token. Clear the matching cookie attributes at logout, including the separate embedded/partitioned variants.
- Direct successful sign-ins to the dashboard. Key the workspace provider and local draft recovery by sign-in session.
- Project the current session's durable workspace into the existing journal operations. Store each workspace with the same atomic compare-and-swap commit as its mission changes. Preserve the legacy workspace and every other session's draft and mission.
- Record the workspace session on new missions. After verifying stored ownership, explicit commands for older missions use their original workspace. Viewing an old mission does not adopt it into the new session.
- Include older saved session drafts in workspace history. Keep missions in the existing mission selector, Admin history and report selector. A lone saved mission no longer becomes active when the current session has no selected mission.

Signing in does not cancel, close, replay or delete a previous mission. No external work starts automatically because a new session opened.

## Validation

- **107 tests passed** across session isolation, preview authentication, durable storage, lifecycle, cancellation, conductor and intake governance suites. New cases cover token/nonce separation, blank reads without writes, reloads, concurrent session saves, preserved execution reservations, historical workspace isolation, ownership checks and persistence failure.
- Chromium with real developer sign-in/logout and controlled mission API fixtures passed: old return URLs are ignored, same-session saved draft survives reload, logout clears cookies, relogin starts blank, earlier local recovery is hidden, explicit saved-mission selection leaves the new intake blank, expired authentication starts blank, mobile has no horizontal overflow, and embedded sign-in/logout rotates partitioned sessions.
- All **seven existing cancellation browser scenarios** passed after updating their expected post-login landing page to the dashboard.
- Scoped ESLint passed. Full-workspace TypeScript checking reports **28 diagnostics outside the session implementation**, in platform credential helpers, GRIDICON, intake gates and unrelated test files. No clean full build is claimed. The session implementation has no type diagnostics.
- Incoming intake changes were preserved while restoring the session edits that an overlapping workspace update replaced. All listed tests and browser checks were rerun against the combined version.

Browser mission endpoints were controlled fixtures; the tests did not save or cancel a live mission, send an OTP email, or execute a provider/model operation. Native OTP and OAuth nonce rotation are wired into their existing successful token issuance paths; live email/OAuth delivery was not exercised.

## Delivery

Saved to Preview and committed. This request does not publish the app or change the administrator email/sender setup.
