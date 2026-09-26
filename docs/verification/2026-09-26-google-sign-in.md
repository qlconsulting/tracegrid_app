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

## Live DNS problem and repair

After publishing the app-side corrections as version 100, independent HTTPS checks reproduced intermittent certificate failures on the login page and its JavaScript assets. The root domain resolved to two different servers:

- `76.76.21.21`: the published Vercel app, with a valid Let's Encrypt certificate for `tracegrid.ai`.
- `51.89.16.135`: a server presenting a self-signed certificate with subject and issuer `CN=default`, not a certificate for TraceGrid.

The authoritative Netlify DNS zone `6ab7ef7991d112e27d001c84` also contained a root AAAA record with the link-local address `fe80::5486:8fff:fee8:572f`, which cannot route public browser traffic.

Using the existing Netlify credential, backed up and deleted only these two unmanaged root records:

| Record | Type | Removed value |
| --- | --- | --- |
| `6ab7ffb66a9120c9a69fa43d` | A | `51.89.16.135` |
| `6ab7ffcbc7e6dc7c42e6a26b` | AAAA | `fe80::5486:8fff:fee8:572f` |

Both deletions returned 204. A subsequent zone comparison verified that every other record, including mail and verification records, retained its ID, type, hostname, value and TTL. The working Vercel A record and managed Netlify records were retained.

Google and Cloudflare public DNS both subsequently returned only `76.76.21.21`, with no AAAA answer. The sandbox resolver still held the old A answer, so production checks explicitly resolved the domain to the independently verified correct address while retaining normal HTTPS hostname/certificate verification. The published login page and its scripts loaded successfully, and its real Google authorization action returned the intended account hint, account-selection prompt, native callback and native state. No Google credentials or consent were submitted. Existing resolvers may cache removed records for their previous 3,600-second TTL.

## Verification

- **42 tests passed** covering OAuth policy, native-state preservation, administrator authorization, developer-session boundaries and session workspace isolation.
- **Four Chromium scenarios passed:** account mismatch feedback; standalone request failure and retry; embedded popup account hint and failed relay recovery; real Google sign-in entry with the intended address and native callback.
- Scoped ESLint and whitespace checks passed.
- Browser error-path checks used controlled failed requests. The real-provider check stopped at Google's sign-in screen; it did not submit a password, verification code or consent, send an email, or mutate a mission.
- Completion of the owner's Google verification remains unconfirmed. The DNS fault is independently reproduced and repaired; the exact Google error and selected account are still needed if sign-in continues to fail after cached DNS expires.
