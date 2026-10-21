# Developer bypass visibility — 2026-09-25

The user reported that Developer bypass was no longer visible on the preview authentication page.

The managed preview still served the bypass and permitted preview sessions. Two UI conditions hid it: the authorization screen inherited a non-scrolling body and could grow taller than the panel, and the bypass existed only in the initial email step. At a 900 × 480 viewport, the button began at y=464 with a 36-pixel height while the 616-pixel page could not scroll. This reproduces a clipped preview control; it does not prove which viewport or sign-in step the user had open.

Changes:

- The authorization screen now occupies the viewport with vertical scrolling.
- Developer bypass appears above the normal sign-in controls, on both email and code-entry steps.
- Other sign-in controls remain disabled while preview sign-in is pending.
- The development-only gate, signed one-hour cookies, fixed enabled administrator identity, and production rejection remain unchanged.

Verification:

- Playwright verified exactly one visible bypass within the viewport at 1280 × 800, 900 × 480, and 390 × 360. Short panels scroll through the full form. No browser runtime errors were observed on those login screens.
- A controlled successful email-action response moved the UI into code entry without sending an email. The bypass stayed visible and successfully entered `/admin`; an authenticated workspace read returned JSON with HTTP 200.
- The real bypass also succeeded in an embedded iframe and set the expected embedded preview cookie. Cookie values were not logged or saved.
- All six existing preview-session tests passed, including production/non-development rejection, tamper/expiry rejection, app/account binding, and enabled-administrator lookup.
- Scoped ESLint and whitespace checks passed. No production build or publish was performed, and no operational mission or provider collection was run.
