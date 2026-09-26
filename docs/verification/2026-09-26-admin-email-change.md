# Administrator email change — 26 September 2026

The owner requested replacing the TraceGrid administrator email `quintin@leveragelab.ai` with `quintin@tracegrid.ai`, and explicitly approved **Publish and switch** after reviewing the coordinated release plan.

## Change scope

- Change the single administrator policy constant, which supplies the login email, native OTP send/verify actions, request authorization, developer preview identity and new exact-task approvals.
- Update the existing TraceGrid Users record `recHmQcAs6Na4a5lqP9` in table `tblPmw8lH6I0avPJ8uX`; preserve its record ID, name, enabled state and Administrator role. Stable record identity preserves mission ownership.
- Keep native OTP and existing-only login. Do not create a new administrator or authorize `support@tracegrid.ai` as an administrator.
- Keep immutable historical governance receipts, approvals and author identities intact. Earlier exact-task approvals tied to the old email are not silently relabeled; operations needing a new approval must receive it from the current administrator.
- Preserve all unrelated code, including incoming Cursor edits. The isolated four-file change was applied with `git apply --check` before application.

## Verification before release

An isolated copy passed **77 runtime, preview-session and conductor tests**, including acceptance of the new administrator email and rejection of the former address and support mailbox. Scoped ESLint and whitespace checks passed. No provider execution or live email was performed by those tests.

Publication and the shared user-record update are coordinated because the previously deployed version has the old administrator address compiled into its access policy. The record should change only after the deployed login page advertises the new address.

## Google Workspace sender

The owner identified Google Workspace as the sending service for `support@tracegrid.ai`. The branded email package already selects `TraceGrid <support@tracegrid.ai>` as its intended sender.

Public DNS checks found `tracegrid.ai` MX pointing to `smtp.google.com` and a Google site-verification TXT record. The queried apex TXT records contained no SPF record; `_dmarc.tracegrid.ai` had no TXT result. These observations confirm mail routing only; they do not prove that the support mailbox exists, that the owner can authenticate it, or that sending as that address is authorized. DNS changes require the relevant domain/provider setup.

No usable Google Workspace/Gmail connection or SMTP credential is currently granted to this app. Native app OTP still exposes no per-app custom-template or sender hook. Google Workspace sender authentication and connecting the branded template to native OTP are separate requirements; neither is claimed as complete by this administrator change.

## Release result

Release verification is recorded here after the deployment and in-place record update complete.
