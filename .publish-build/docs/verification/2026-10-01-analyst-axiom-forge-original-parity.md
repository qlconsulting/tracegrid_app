# Analyst Axiom Forge original parity — 2026-10-01

## Finding

The owner compared the Analyst Workspace studio with the original application (`Axiom-Forge-MVP-clone--NGIC--740`). The outputs and the auto-generated downfill were shallower and differently structured.

The studio had been imported from a Teable port of the original, not the original itself. The original's generator modules (`autoGenerate.js`, `engine.js`, `analyzer.js`, `reverseEngine.js`, the state stores) were present and unchanged, but the port had rewired them:

| Original | Port |
| --- | --- |
| Auto-Generate fills every field from `autoGenerateSection` (for example, ambiguity response `Flag explicitly, request clarification, document assumptions with source grounding per U.S. Federal Policy Standards`) | An AI request that kept the pre-filled defaults (`Flag and request clarification`, `Low`, `Notify and recommend`, `State explicitly`); the original ran only if the request failed |
| Forge renders the `engine.js` templates (`[AGENT SYSTEM ARCHITECTURE]`, `[AGENT BEHAVIORAL DOCTRINE]`, `[AGENT SPECIFICATION SUMMARY]`, `[SYSTEM MANDATE]`) | An AI request returning free prose; the templates ran only as a fallback |
| Analysis and Reverse Eng. run locally | AI requests with local fallback |
| Country required | Country optional, with geographic-scope lines added to every output |
| Progress follows filled sections | Step-completion tracking and an extra review node |

## Change

`scripts/restore-analyst-axiom.mjs` rebuilt `vendor/axiom-forge/app/axiom/` from the original's `src/`. It applied only the presentation substitutions (purple logo, responsive header and mode cards, report logos) and one repair. The original's Reverse Eng. → Send to Generator threw `Cannot read properties of undefined (reading 'tone')` in the browser. The handoff now accepts the reverse engine's plain-text profile. The studio's `/api/ai` adapter and the port's AI client were removed. Teable's purple logo, glow and theme changes were kept.

## Verification

- `npm run test:analyst-axiom`: 6 passed. Every one of the 42 original files matches its original SHA-256 after reversing only the recorded presentation substitutions and the repair. The agent downfill reproduces the owner's original doctrine values exactly. The three agent templates and the prompt templates are generated locally. The retained port scaffold (108 files) is unchanged.
- `tests/tracegrid-analyst-axiom.browser.cjs` against the authenticated studio: prompt flow with local Auto-Generate on every eligible phase and the original master, task and rubric outputs; agent flow (Policy Advisor, Entry Level, Strategic Planning & Operations) with Auto-Generate on all five phases, the original doctrine values in Review, and the three structured outputs; local Analysis, Reverse Eng. with the Send to Generator handoff, Framework, copy and purge; mobile layout. Zero AI requests, zero mission requests, zero browser errors.
