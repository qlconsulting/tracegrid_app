# Standalone Axiom Forge in Analyst Workspace

Owner request, 2026-10-01: add Axiom Forge under Analyst Workspace with the entire original application's functionality, logo, sequence, UX and content; change only its colors and styling to match TraceGrid. This authorizes the standalone analyst surface, independently of mission execution.

## Source of truth

The original application is `Axiom-Forge-MVP-clone--NGIC--740` (received as `axiom-forge-mvp-clone--ngic--740-clone-335.zip`, 2026-10-01). Its `src/` folder is mirrored into `vendor/axiom-forge/app/axiom/` by `scripts/restore-analyst-axiom.mjs`. `vendor/axiom-forge-original.json` records the SHA-256 of every original file, the presentation substitutions, and the repairs.

Every generator runs on the original's local engines, exactly as the original does:

- Auto-Generate uses `utils/autoGenerate.js` to fill each section from the foundational inputs, including the governing framework (for example, `per U.S. Federal Policy Standards`).
- Synthesis renders `utils/engine.js` templates: `[SYSTEM MANDATE]` master, task and QC rubric prompts; `[AGENT SYSTEM ARCHITECTURE]`, `[AGENT BEHAVIORAL DOCTRINE]` and `[AGENT SPECIFICATION SUMMARY]`.
- Analysis and Reverse Eng. use `utils/analyzer.js` and `utils/reverseEngine.js`.
- Country is required on the agent identity page, as in the original.

No generator sends an AI request, and the studio has no API route.

## Allowed differences

Presentation only, listed in the manifest and reversed by `tests/tracegrid-analyst-axiom.test.ts` before every original hash is checked:

- The header logo is `public/axiomforge-logo-purple.png` (transparent, TraceGrid purple); the report panels show the same logo through `components/ui/ReportLogo.jsx`.
- Responsive header, navigation scrolling and generator-card spacing.

One repair: the original's Reverse Eng. → Send to Generator threw `Cannot read properties of undefined (reading 'tone')` because its reverse engine returns plain text where the handoff read nested objects. The handoff now accepts both shapes. Generated content is unchanged.

The Teable port that was imported first had replaced the local generators with AI calls (keeping the original only as a fallback), made country optional, added geographic-scope lines to the outputs, added step-completion tracking and reworded several buttons. Those changes are removed.

## Presentation and access

- `/axiom-forge` supplies the existing TraceGrid sidebar and an authenticated, same-origin studio frame. It does not mount mission workspace state, poll missions or dispatch work.
- `/axiom-forge/studio` renders `vendor/axiom-forge/app/axiom/App.jsx` client-side. Its transient state resets on reload, as in the original.
- `scripts/prepare-analyst-axiom-theme.mjs` derives `tracegrid-theme.css` from the port's stylesheet (`vendor/axiom-forge/app/globals.css`) and `tracegrid-adjustments.css`. Only palette, typography, borders, responsive spacing and scrolling change. The remaining port scaffold is retained; `vendor/axiom-forge-source.json` records its hashes and its one local deviation (`docs/agent-api.md` line 3, owner instruction 2026-09-27, matching the mission copy).
- TraceGrid's lint rules do not apply to `vendor/`; the original is kept byte-for-byte.

## Refreshing from a new original

Unpack the original application and run `node scripts/restore-analyst-axiom.mjs <unpacked-folder>`. The script fails if a presentation anchor or repair no longer matches, so a changed original cannot be merged silently. Then run `npm run test:analyst-axiom`.
