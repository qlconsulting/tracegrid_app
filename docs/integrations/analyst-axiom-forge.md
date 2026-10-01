# Standalone Axiom Forge in Analyst Workspace

Owner request, 2026-10-01: add Axiom Forge under Analyst Workspace with the entire original application's functionality, logo, sequence, UX and content; change only its colors and styling to match TraceGrid. This authorizes the standalone analyst surface, independently of mission execution.

`vendor/axiom-forge/` is the complete, unchanged 153-file export of AxiomForge (`appShWQa1KB8GTxHpE1`). Its recorded upstream revision description is `59b37e9 Allow regional and global agent expertise without requiring a country`. `vendor/axiom-forge-source.json` records the source and SHA-256 of every file. Do not edit the vendored files. The existing `axiom-forge/` mission copy and its execution permissions remain unchanged.

- `/axiom-forge` supplies the existing TraceGrid sidebar and an authenticated, same-origin studio frame. It does not mount mission workspace state, poll missions, or dispatch work.
- `/axiom-forge/studio` renders the original `app/axiom/App.jsx` directly. The frame confines its stylesheet, overlays, viewport sizing, and transient state to Axiom Forge.
- `/api/ai` authenticates the existing TraceGrid account and delegates to the original Axiom Forge handler. Its `section`, `final`, `analysis` and `reverse` actions use the existing app-credit AI configuration and original request/response contracts. Generators prepare artifacts, not mission runs.
- `public/axiomforge-report-logo.jpg` is identical to the upstream logo.
- `scripts/prepare-analyst-axiom-theme.mjs` derives `tracegrid-theme.css` from the original stylesheet and `tracegrid-adjustments.css`. Only palette, typography, borders, responsive spacing and scrolling change. Run this script after changing the styling adjustments.
- TypeScript excludes the unused vendored app scaffold from root discovery; imported generation modules and the adapter are still checked. The original package manifest, configs, API routes, assets, and scripts remain in the snapshot for parity. TraceGrid continues to supply its own root app shell and authentication. The original separate machine-to-machine agent endpoint and beacon are not newly exposed.

State, validation, AI prompts, fallbacks, generation phases, completion tracking, optional country scope, tabs, clipboard behavior, framework content, reverse-to-generator handoff and purge are all provided by the unchanged original application. Its transient state resets on reload, as upstream does. Upstream behavior should be repaired upstream and imported by an explicitly authorized refresh, not silently rewritten in the adapter.
