# Report protection and email delivery: setup

Every TraceGrid document leaves TraceGrid as a protected PDF (TraceGrid Report Standard, `docs/governance/report-standard-lock.md`): printed, encrypted with its permissions, certified when a signing certificate is configured, time-stamped when a time-stamping authority is configured, and fingerprinted before it is released. Since 2026-10-15 a document can also be emailed, and an Information Domain Analysis can run on TraceGrid's servers and email its report when it is complete. This page lists what each part needs. Secrets go in the Worker's secrets (Cloudflare dashboard, or `npx wrangler secret put NAME --config wrangler.worker.toml`), never in a file, a chat or the repository.

## 1. Printing

| Printer | Used when | Paper | Setup |
| --- | --- | --- | --- |
| Cloudflare Browser Run | It is configured | US Letter | The `BROWSER` binding in `wrangler.worker.toml` (already there), or, outside the Worker, `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_BROWSER_RUN_TOKEN` |
| CustomJS HTML-to-PDF | Browser Run is not configured | A4 | `CUSTOM_JS_API_KEY` (or `CUSTOMJS_API_KEY`), sent only as `x-api-key` |

Each document is laid out for the sheet it is printed on; a slide deck keeps its own slide page on either printer. Every page carries `TraceGrid document TG-XXXX-XXXX-XXXX · Verify at tracegrid.ai/verify`. Browser Run renders that line in the page margin. Check it once on a CustomJS print as well: if CustomJS's browser does not draw page-margin text, the line still appears on the cover, and the document ID is still in the PDF's properties.

## 2. The fingerprint record

The NoCodeBackend table `report_fingerprints` (columns in `docs/architecture/nocodebackend-api-coordination.md`). Without it nothing is issued. A refused NoCodeBackend credential (HTTP 401 or 403) is reported as such: check the NoCodeBackend secret in the Worker.

## 3. Certification (optional, recommended)

Without a signer, documents are issued locked and fingerprinted but not certified. With one, every PDF carries a certification signature that permits no changes. Settings that are present but cannot be used stop issuing until they are corrected.

**A key in the Worker's secrets.** `node scripts/create-report-signing-certificate.mjs --out <folder outside the repository>` creates a key and a self-signed certificate; add them as `TRACEGRID_REPORT_SIGNING_CERTIFICATE` and `TRACEGRID_REPORT_SIGNING_KEY`. A self-signed certificate proves the file is unchanged but is not trusted by Acrobat until a reader adds it.

**A trusted signer (remote signing service).** A certificate Acrobat trusts comes from a CA on the Adobe Approved Trust List, whose key stays in the CA's hardware. TraceGrid signs through the CA's Cloud Signature Consortium API v1 service (for example SSL.com eSigner). It takes precedence over a key in the secrets.

| Setting | Required | Value |
| --- | --- | --- |
| `TRACEGRID_REPORT_SIGNING_SERVICE_URL` | yes | The CSC API base, https (the address before `/credentials/info`) |
| `TRACEGRID_REPORT_SIGNING_TOKEN_URL` | yes | The OAuth 2.0 token endpoint, https |
| `TRACEGRID_REPORT_SIGNING_CLIENT_ID`, `TRACEGRID_REPORT_SIGNING_CLIENT_SECRET` | yes | The OAuth client the CA issued |
| `TRACEGRID_REPORT_SIGNING_CREDENTIAL_ID` | yes | The signing credential (an eSeal needs no one-time password) |
| `TRACEGRID_REPORT_SIGNING_USERNAME`, `TRACEGRID_REPORT_SIGNING_PASSWORD` | together, if the service signs in an account | The account's sign-in (password grant); without them the client signs in alone |
| `TRACEGRID_REPORT_SIGNING_PIN` | if the credential has one | Its PIN |
| `TRACEGRID_REPORT_SIGNING_OTP_SECRET` | if the credential asks for a one-time password | The base32 secret of its one-time passwords |
| `TRACEGRID_REPORT_SIGNING_SCOPE` | no | OAuth scope, `service` by default |

Every signature the service returns is checked against its certificate before it is used. Each call is recorded in `api_jobs` as `report-signing-service`.

**Timestamps.** `TRACEGRID_REPORT_TIMESTAMP_URL`: an RFC 3161 time-stamping authority (the CA's, or another). Each signature then carries a timestamp, checked against the request before it is embedded, so a signature stays verifiable after its certificate expires. Recorded as `report-timestamp-authority`.

## 4. Email delivery

TraceGrid sends report emails from **TraceGrid <support@tracegrid.ai>** with Cloudflare Email Service. Replies go to support@tracegrid.ai, so that address should reach a monitored inbox (Cloudflare Email Routing can forward it).

1. **Onboard the domain.** Cloudflare dashboard, Compute, Email Service, Email Sending, Onboard Domain, choose tracegrid.ai. Cloudflare adds the SPF, DKIM, DMARC and bounce records on `cf-bounce.tracegrid.ai`. Email Sending needs the Workers paid plan; new accounts start with a modest daily quota that grows with use.
2. **Let the Worker send**, either way:
   - **API token (no deploy change).** Create an account API token with the permission **Email Sending: Edit** and add it as the secret `CLOUDFLARE_EMAIL_SENDING_TOKEN`. Set `CLOUDFLARE_ACCOUNT_ID` to the account ID (`c7db2d5973bc1d91a709efef461c862b`, as in `wrangler.worker.toml`) if it is not set already. Anyone holding this token can send from tracegrid.ai: keep it in the Worker's secrets only.
   - **Send binding (no token).** Add to `wrangler.worker.toml` and deploy, once the domain is onboarded:
     ```toml
     [[send_email]]
     name = "EMAIL"
     allowed_sender_addresses = ["support@tracegrid.ai"]
     ```
     TraceGrid uses the binding whenever it is present, and the token otherwise.
3. **Check it.** Open any report, choose Email a copy and send it to your own address. Without either setting, the form says email delivery is not set up, and nothing is sent.

What is sent:
- Only a protected PDF TraceGrid issued, exactly as issued, and only for the account it was issued to (checked against its fingerprint record).
- At most three addresses per report, each in a message of its own, so no recipient sees another's address.
- The message uses the TraceGrid email design of the sign-in email (`emails/tracegrid-auth`: near-black and violet, the logo on black, the TraceGrid footer). It carries the TraceGrid header image (inside the message, so it shows without loading anything), the report's type, document ID, issue time and certification, and how to verify it. It names no one and carries no text anyone typed, not even the report's title or file name; the attachment is named from the type and document ID.
- A PDF too large for one message (Cloudflare's limit is 5 MiB, about 3.6 MB of PDF) is not attached; the recipients are told it was issued.
- Every message is recorded in `api_jobs` as `cloudflare-email-sending` before it is sent; a message that cannot be recorded is not sent.
- Limits: 30 report emails per account per hour (kept in NoCodeBackend, shared by every server instance), three emailed runs open per account, 30 across TraceGrid. An emailed Information Domain Analysis also counts against the owner-only daily cap of 5 analyses per account, as a run in the page does, and only when its report reached a recipient (`docs/governance/usage-limits-lock.md`).

## 5. Runs that finish on TraceGrid's servers

An Information Domain Analysis with email delivery is queued and run by the Worker's existing minute trigger (`[triggers] crons = ["* * * * *"]`): the same scheduled hand-off that keeps missions running sends a signed request to `/api/report-deliveries/worker.json` (signed with `TEABLE_APP_TOKEN`, sent to the `URL` origin), which drives each delivery in a connected request of its own. No new trigger or binding is needed. A Cron Trigger invocation lasts at most 15 minutes, so an emailed run has a 12-minute ceiling; a run in the page has 18. The hand-off in `lib/tracegrid/conductor/scheduled-handoffs.ts` and the `next dev` sweep in `instrumentation.ts` are covered by the mission-specification lock, amended for this with Quintin's approval on 2026-10-15. Delivery records are described in `docs/architecture/nocodebackend-api-coordination.md`. In `next dev`, the server drives only the deliveries it queued (`instrumentation.ts`).
