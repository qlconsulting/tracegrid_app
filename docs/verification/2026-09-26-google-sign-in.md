# Google sign-in checks — 2026-09-26

## Findings

- Published version 99 enabled `email-otp` and `google` with existing-only access against the current Users table.
- Native Google authorization reached Google's account screen from Preview. It already requested `select_account`, but supplied no hint for the new authorized administrator address.
- The Google callback and popup relay accepted a native token before checking TraceGrid's current-record administrator policy. A different existing account could therefore reach the workspace redirect and then silently return to login.
- A rejected standalone server-action request, or a rejected popup polling request, could leave the UI waiting without a recoverable error.
- The automated production browser was redirected by CloudFilt to its block page. This observation is specific to that browser/IP; it does not establish the owner's failure. The requested error details and selected Google account were not supplied during this check.

## Changes

- Add the authorized administrator email as Google's `login_hint`, preserving native state, scopes, callback and PKCE parameters. Retain account selection.
- Check the same verified identity and current Users-record policy as protected app requests after native Google exchange and popup relay. Reject mismatched, disabled, unavailable and non-administrator identities; clear rejected sessions and return a specific, non-sensitive error.
- Explain the authorized account and email-alias fallback. Native Google authentication of a primary mailbox is not treated as proof that another address belongs to it; no aliases or other accounts are automatically authorized.
- Recover the sign-in controls after failed requests. Detect the embedded context at the time of the click.
- Keep successful sign-ins on the existing blank-workspace boundary. No user records, mission ownership, CloudFilt configuration or native provider credentials were modified.

## Verification

- **42 tests passed** covering OAuth policy, native-state preservation, administrator authorization, developer-session boundaries and session workspace isolation.
- **Four Chromium scenarios passed:** account mismatch feedback; standalone request failure and retry; embedded popup account hint and failed relay recovery; real Google sign-in entry with the intended address and native callback.
- Scoped ESLint and whitespace checks passed.
- Browser error-path checks used controlled failed requests. The real-provider check stopped at Google's sign-in screen; it did not submit a password, verification code or consent, send an email, or mutate a mission.
- Completion of the owner's Google verification remains unconfirmed. The exact error and account shown by Google are needed if these app-side corrections do not resolve their attempt.
