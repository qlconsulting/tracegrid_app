# TraceGrid authentication email

**Status: designed and verified as a template; not connected to live sign-in emails.**

The owner requested a replacement for the platform-branded signup verification email on 26 September 2026. The replacement uses only the existing TraceGrid logo, the app's black/violet palette, TraceGrid wording, and a TraceGrid footer.

## Package

- `verification.html`: responsive HTML email, table layout and inline styles for email clients, with an Outlook fixed-width fallback.
- `verification.txt`: matching plain-text alternative.
- `logo.png`: actual PNG derived from the existing approved `public/tracegrid-logo.png` artwork, sized for high-density email display. The source file's bytes are JPEG despite its extension; this asset is encoded correctly as PNG.
- `manifest.json`: subject, sender display name and address, variable contract, and inline-image attachment details. The owner selected `support@tracegrid.ai`; delivery-provider verification and live connection remain pending.
- `preview.mjs`: produces a standalone design preview using a clearly labeled example code. It does not send emails, generate authentication challenges, verify codes, or issue sessions.

## Sender and appearance

Subject: **Your TraceGrid sign-in code**

Sender display name: **TraceGrid**

Sender address: **support@tracegrid.ai**, selected by the owner on 26 September 2026.

Intended From header: **TraceGrid <support@tracegrid.ai>**.

The package and previews use this sender. Ownership and permission to send from it have not been verified with a delivery provider. Configure SPF/DKIM and the appropriate DMARC policy through the chosen mail provider when a supported delivery configuration is available. The address selection does not change the current live authentication sender; the native delivery integration below is still required.

Colors come from the existing authorization screen and palette: near-black `#050507`, panel `#0b0c11`, violet `#8b5cf6`, pale violet `#c4b5fd`, white headings and slate body text. There is no replacement vendor logo, hosted font, tracking pixel, remote stylesheet or provider-branded link. The single brand image is attached inline using `Content-ID: <tracegrid-auth-logo>` and referenced as `cid:tracegrid-auth-logo`.

## Authentication integration contract

The platform's authentication service must render this email with **its own issued code and expiry**, then deliver it through the verified sender. The original verification/session flow must remain authoritative. Never generate a separate code for this template or send both the default and branded messages.

Replace `{{code}}`, `{{expiresInMinutes}}` and `{{year}}` at send time. Keep the code a six-character numeric string (including any leading zero). Use the actual positive integer lifetime, rather than assuming the preview's ten-minute value. Send the HTML and plain text as `multipart/alternative`, with the logo as an inline related attachment. The sample `123456` is preview-only.

## Current platform limitation

The installed native app login configuration schema accepts only `enabled`, `userTableId`, `emailFieldId`, `providers`, and optional `access`. Its `email-otp` provider accepts only its type. It provides no app-specific email subject, HTML, plain text, logo, SMTP or From-address hook. This was verified against the shipped CLI schema and available app APIs, rather than by passing unsupported fields that could be silently discarded.

The platform schema also contains **instance-administrator** SMTP configuration for App Builder authentication. That is not an app-scoped setting and does not expose a per-app email template. Changing it would affect other apps and is outside this project's configuration tools. The generic `send-email` action can send a custom message, but it cannot replace the native authentication service's issued OTP email. This package is therefore not wired to that unrelated action.

Required platform work: support a TraceGrid-scoped verification-email template, inline logo, subject, sender name and verified sender address in native OTP delivery. Apply the package to every sign-in/signup/resend path that uses the same verification challenge. Ensure no platform fallback branding is emitted for this app; if delivery cannot use the configured sender/template, return a delivery error without issuing a session.

The app's login providers, access restrictions, verification logic, session handling, development-only entry and deployed authentication behavior remain unchanged. No test message was sent. No mail secret was requested because the missing delivery hook must be resolved first.

## Preview and acceptance

Generate a local preview:

```sh
node emails/tracegrid-auth/preview.mjs /tmp/tracegrid-auth-preview
```

Verified locally at 760px and 390px viewport widths in Chromium: no horizontal overflow, the single TraceGrid logo loaded, the example code remained selectable text, and the email contained no provider mention. The preview script's variable/asset checks and scoped ESLint passed. Actual Gmail/Outlook delivery has not been tested.

Before enabling live delivery, verify the actual received From address and display name, subject, logo rendering, plain-text version, OTP expiry and single use, resend behavior, and provider-free email headers/body. Template previews do not prove live delivery or inbox-client rendering.
