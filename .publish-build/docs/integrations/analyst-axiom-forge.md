# Standalone Axiom Forge in Analyst Workspace

Owner request, 2026-10-01: add Axiom Forge under Analyst Workspace with the entire original application's functionality, logo, sequence, UX and content; change only its colors and styling to match TraceGrid. This authorizes the standalone analyst surface, independently of mission execution.

## Source of truth

The original application is `Axiom-Forge-MVP-clone--NGIC--740` (received as `axiom-forge-mvp-clone--ngic--740-clone-335.zip`, 2026-10-01). Its `src/` folder is mirrored into `vendor/axiom-forge/app/axiom/` by `scripts/restore-analyst-axiom.mjs`. `vendor/axiom-forge-original.json` records the SHA-256 of every original file, the presentation substitutions, and the repairs.

Every generator runs on the original's local engines, exactly as the original does:

- Auto-Generate uses `utils/autoGenerate.js` to fill each section from the foundational inputs, including the governing framework (for example, `per U.S. Federal Policy Standards`).
- Synthesis renders `utils/engine.js` templates: `[SYSTEM MANDATE]` master, task and QC rubric prompts; `[AGENT SYSTEM ARCHITECTURE]`, `[AGENT BEHAVIORAL DOCTRINE]` and `[AGENT SPECIFICATION SUMMARY]`.
- Analysis and Reverse Eng. use `utils/analyzer.js` and `utils/reverseEngine.js`.
- Region is required. Country is optional: global and regional scopes work without one, while a selected country narrows geographic expertise (owner-requested repair, 2026-10-02).

No generator sends an AI request, and the studio has no API route.

## Allowed differences

Presentation only, listed in the manifest and reversed by `tests/tracegrid-analyst-axiom.test.ts` before every original hash is checked:

- The header logo is `public/axiomforge-logo-purple.png` (transparent, TraceGrid purple); the report panels show the same logo through `components/ui/ReportLogo.jsx`.
- Responsive header, navigation scrolling and generator-card spacing.

Recorded repairs:

- Reverse Eng. → Send to Generator accepts both text and nested-object shapes from the original reverse engine.
- **Agent assembly progress (owner request, 2026-10-02):** sections light only after their phase passes the existing validation and the user selects Next Phase. Prefilled defaults and Auto-Generate alone do not mark completion. Back navigation preserves completed phases; editing a phase clears completion for it and subsequent phases until they are confirmed again. Purge/new generator selection resets progress. The assembly header and current-phase label identify the user's position separately from completed lights. Prompt generation, agent synthesis, validation and the optimize formula are unchanged. `scripts/analyst-axiom-assembly-repair.mjs` records the reversible UI substitutions and the restore script reapplies them.

- **Country and phase position (owner request, 2026-10-02):** Country is optional in the identity form, phase validation and auto-generation prerequisites. Global's no-country option uses an empty value. The identity hint and a geographic-expertise line in each agent output distinguish global, regional and named-country scope; missing, unmatched or unspecified countries do not imply country expertise. All other template content and the optimize formula are preserved. Each new phase, including Back navigation, starts at the top of its form. `scripts/analyst-axiom-country-scroll-repair.mjs` records these targeted substitutions.

The Teable port that was imported first had replaced the local generators with AI calls (keeping the original only as a fallback), made country optional, added geographic-scope lines to the outputs and reworded several buttons. The AI delegation and other port behavior remain removed. Optional country, geographic scope and completion tracking are now the separately authorized local repairs described above.

## Presentation and access

- `/axiom-forge` supplies the existing TraceGrid sidebar and an authenticated, same-origin studio frame. It does not mount mission workspace state, poll missions or dispatch work.
- `/axiom-forge/studio` renders `vendor/axiom-forge/app/axiom/App.jsx` client-side. Its transient state resets on reload, as in the original.
- `scripts/prepare-analyst-axiom-theme.mjs` derives `tracegrid-theme.css` from the port's stylesheet (`vendor/axiom-forge/app/globals.css`) and `tracegrid-adjustments.css`. Only palette, typography, borders, responsive spacing and scrolling change. The remaining port scaffold is retained; `vendor/axiom-forge-source.json` records its hashes and its one local deviation (`docs/agent-api.md` line 3, owner instruction 2026-09-27, matching the mission copy).
- TraceGrid's lint rules do not apply to `vendor/`; original-source checks reverse the recorded substitutions and repairs before comparing every original file.

## Refreshing from a new original

Unpack the original application and run `node scripts/restore-analyst-axiom.mjs <unpacked-folder>`. The script fails if a presentation anchor or repair no longer matches, so a changed original cannot be merged silently. Then run `pnpm test:analyst-axiom`.
