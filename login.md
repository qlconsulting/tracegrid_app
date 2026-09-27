# Auth Integration

Auth is already implemented by the scaffold. Do not create login, logout, OAuth, cookie, token, middleware/proxy, or session logic.

## Approved developer preview extension

The owner explicitly requested a developer bypass on 2026-09-23 and changed the administrator email to `quintin@tracegrid.ai` on 2026-09-26. Preserve the existing Users record ID and this extension alongside native OTP:

- `lib/tracegrid/preview-session.ts` permits issuance and verification only in `NODE_ENV === "development"`. Production builds hide the entry button and reject these sessions.
- `app/login/actions.ts` enters the enabled administrator account through `startDeveloperPreviewSession`; callers do not choose an identity or role.
- Keep the preview-only entry above the normal sign-in controls on both the email and verification-code steps. The authorization screen must scroll within short preview panels so every control stays reachable.
- `lib/auth.ts` and `proxy.ts` recognize the signed, one-hour preview cookies. The existing `UserMenu` logout clears standalone and embedded cookie variants.
- Actual API authorization still checks the current Users record. The bypass supplies no provider credential, grant, or task approval.
- Google, Teable, and email sign-in store a session only for an enabled TraceGrid Users row, and the session record ID must match that row. `User` identifies a customer. `Administrator` is accepted only for an email the owner has chosen. An unlisted Google account is refused and does not keep a session cookie.

This owner-requested extension is the exception to the scaffold-only guidance above. Normal deployed sign-in uses the platform's email verification and configured OAuth providers.

## Google sign-in repair

On 2026-09-26 the owner reported that Google verification was not working properly. Preserve native Google authorization, code exchange and popup relay; the app adds account selection and completion checks:

- Google receives the entered login address as its account hint, defaulting to `quintin@tracegrid.ai`. The hint never grants access. Preserve the platform-issued state, callback and any PKCE parameters.
- After native Google code exchange, or a popup relay token, run the same current-record check used by protected requests. An enabled listed `User` may enter as a customer; an administrator must have an owner-chosen email. Unlisted or disabled accounts are rejected and the pending session is cleared.
- Email aliases are not automatically linked. A Google Workspace alias may receive email codes while Google authenticates its primary address; in that case use email verification for the authorized address.
- Network failures restore the sign-in controls and show an error. Successful sign-in retains the fresh-workspace boundary below.
- A live automated-browser check encountered CloudFilt's block page. This does not establish whether the owner's own browser is blocked; the exact reported Google error still needs confirmation.

## Mission API session errors

The owner's 2026-09-26 mission execution report exposed API fetches following expired-session redirects into the HTML login page. Preserve native authentication while returning an HTTP 401 JSON `authentication_required` error for protected `/api/` requests. Normal page navigation still redirects to sign-in, and the public OAuth callbacks and exact machine-authenticated Conductor endpoint keep their existing handling.

The mission client must validate response format before parsing and preserve its current inputs when an API request fails. A sign-in error offers a dismissible draft download and explicit sign-in link; it never navigates away, resumes work, or replays submission automatically. The fresh-sign-in workspace rules below remain in force.

## Approved fresh-session workspace behavior

On 2026-09-26 the owner requested a blank slate after every logout/relogin or required sign-in, with saved missions selected explicitly for reference. This is an additional owner-requested exception to the scaffold-only guidance: preserve native authentication and extend successful sign-in/logout boundaries with a workspace nonce.

- Successful OTP, OAuth exchange, popup relay and developer sign-in rotate a Secure, HTTP-only workspace nonce, with a separately named partitioned variant for embedded Preview. Failed sign-ins do not rotate it.
- `AuthUser.workspaceSessionId` is an opaque, server-derived workspace key bound to the authenticated token and nonce; it is not an authentication credential. Existing logins without a nonce receive a stable, initially blank workspace.
- Every fresh sign-in lands at `/`, ignoring prior mission URLs in `from`. The workspace provider remounts for the new key and scopes local recovery copies to it.
- Each sign-in has an independent durable workspace. Reloading the same session preserves its saved draft. Signing in does not cancel, replay, archive or delete any mission.
- Saved missions remain in the mission selector and Admin history. Explicit mission commands use that mission's original workspace so ending an older mission cannot clear a newer draft.
- Logout clears the matching standalone or partitioned cookies. Preserve the distinct cookie names and attributes when changing auth.

## Quick start

1. Import `UserMenu` from `@/components/auth/user-menu`.
2. Place `<UserMenu />` in the app's natural navigation area (header, sidebar, settings menu, or game pause/menu screen).
3. Keep the placement visually consistent with the app. Do not add a floating global bar unless the app design calls for one.

```tsx
import { UserMenu } from "@/components/auth/user-menu";

export default function Header() {
  return (
    <header className="flex items-center justify-between">
      <div>App name</div>
      <UserMenu />
    </header>
  );
}
```

## Rules

- `UserMenu` already shows the current user and includes logout.
- MUST import exactly `@/components/auth/user-menu`; do not create a second user menu component.
- MUST place `UserMenu` from a Server Component such as a page, layout, or server-rendered header.
- Routes are protected by `proxy.ts`; pages usually do not need extra auth code.
- If server code needs the current user, import `requireAuth` from `@/lib/auth`.
- If the user asks for nickname, avatar, role, profile page, last login time, or other profile data, extend the existing user table and app UI. Do not create a separate users table or rebuild auth.
- If editing the login page, MUST keep copy in the user's language and align its visual style with the app.
- Do not edit `lib/auth.ts`, `proxy.ts`, login routes, or OAuth callback routes unless explicitly asked.

## File map (auth contract)

Do not read these files just to confirm they exist; import/use them directly unless you need to edit one.

| File | Purpose | AI action |
|------|---------|-----------|
| `components/auth/user-menu.tsx` | User entry UI with logout | Import and place only |
| `lib/auth.ts` | `requireAuth()`, `getSession()` | Do not edit unless asked |
| `lib/public-url.ts` | Public origin for redirects (proxy-aware) | Do not edit |
| `proxy.ts` | Route protection | Do not edit unless asked |
| `app/login/page.tsx` | Built-in login page | Style only if asked |
| `app/login/actions.ts` | Login server actions | Do not edit unless asked |
| `app/auth/*/callback/route.ts` | OAuth callback plumbing | Do not edit |

## User table

| Key | Value |
|-----|-------|
| User table id | `tblPmw8lH6I0avPJ8uX` |
| Email field id | `fldMVo2O311zsU9SvSt` |
| Schema file | `schema/table-tblPmw8lH6I0avPJ8uX.json` |

- Email is the only built-in unique identifier for login. All other user data (name, avatar, role, last login, etc.) lives as additional fields on this same table — do not create a separate users table.
- The email field is managed by auth — do not overwrite it during ordinary profile updates. The owner's explicit 2026-09-26 administrator-email change is a coordinated exception: change the existing record in place with the matching app authorization policy, preserving its record ID, role and enabled state.

## Current user

`requireAuth()` from `@/lib/auth` returns `AuthUser`:

| Property | Type | Description |
|----------|------|-------------|
| `id` | `string` | Record ID in the user table. Use with `sqlQuery` / `updateRecord` to read or write user fields (see `teable.md`). |
| `email` | `string` | The user's email address (login identity). |
| `profile` | `{ name?, avatar?, provider }` \| `undefined` | Data from the OAuth provider (Google or Teable). Not available for email-OTP logins. |

### Using `profile` to populate user fields

When a user signs in via Google or Teable, `profile` contains their display name and/or avatar URL from the provider. Use this data to fill the corresponding fields in the user table so the app can display richer user info:

1. Read the user table schema (`schema/table-tblPmw8lH6I0avPJ8uX.json`) to find the target field IDs.
2. Use `updateRecord` to write `profile.name` / `profile.avatar` to the matching fields.
3. Only write when the field exists in the schema and the value is not already set, to avoid overwriting user edits.
