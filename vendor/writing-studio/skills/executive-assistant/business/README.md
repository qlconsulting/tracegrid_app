# Business-only Executive Assistant skills

These four capabilities are mandatory defaults **only for the selected Business subject** in this client template and future client apps built from it. General, Social Media, and Academic retain Human Touch and Refract without these Business instructions. Business-related keywords, automatic research specialization, prior Business turns, and slash commands cannot select this bundle for another subject.

## Uploaded sources

Quintin provided the packages on September 18, 2026:

| Upload | Preserved location | Runtime guidance |
| --- | --- | --- |
| `SKILL.md` and `normalize_leads.py` | `clientflow/` | Evidence-backed public prospect discovery, prioritization, and grounded outreach drafts. |
| `crowdflow-cli (1).zip` | `crowdflow/upstream/` | Qualitative synthetic-buyer pitch tests and objection analysis. |
| `launch-kill-test.zip` | `launch-kill-test/` | Evidence-first LAUNCH/RERUN/STOP diagnostics and controlled revisions. |
| `noah-kagan-skill.zip` | `noah-kagan/` | Action-first entrepreneurship, customer validation, focus, and growth frameworks. |

All 61 original files, including helpers, fixtures, documentation, and license notices, are preserved byte-for-byte. `sources.json` records hashes checked by `pnpm skills:build`, `pnpm skills:check`, and the production build. None of the uploaded Python code was executed or installed during integration.

The Crowdflow archive contains a CLI, not a `SKILL.md`. `crowdflow/SKILL.md` is an explicitly identified application adaptation of its README and prompt builders. It preserves the useful diagnostic approach without invoking a separate external model, CLI server, or unsupported scoring pipeline. Its upstream MIT attribution remains intact.

The Noah Kagan package's standard EULA restricts repository storage and distribution. After being shown those restrictions, Quintin explicitly confirmed separate permission covering repository storage and use across client apps on September 18, 2026. Its original license is retained. That is the user's confirmation, not an independent verification of the separate agreement.

## Runtime scope

`requestGeneralChatAnswer()` passes the selected `persona` to `executiveAssistantSkillInstruction()`. `businessAssistantSkillInstruction()` returns an empty string unless the value is exactly `business`. There is no app-ID restriction, mutable per-user global state, subject inference, or client-supplied custom skill text. Ordinary answers, researched answers, legacy researched answers, and synthesis retries share this boundary.

Every Business answer request includes the four definitions plus all seven Launch Kill Test references and all seven Noah Kagan references, including source attribution. The model applies relevant guidance without forcing every Business message into a launch test or prospect queue. Crowdflow's upstream README is bundled for provenance, but its direct CLI configuration instructions are not injected into the answer context. Scripts and fixtures are retained source assets, not runtime prompts.

Shared Human Touch and Refract behavior is unchanged. The same Teable-managed generation call performs the work, with no additional service credential or separate skill-model pass. Business adds approximately 69,000 characters of input context (about 103,000 characters total on the simple live checks, or 121,000 when Refract creative references also load). Actual token usage varies by model. Skills therefore increase Business input-token usage even though they do not add a separate generation request.

## Application adaptations

- Selection is authoritative. The new instructions are excluded from non-Business system contexts even when the question is about a company or explicitly names one of these skills. Existing factual knowledge can still answer ordinary business questions outside Business; subject gating controls this package's privileged instructions, not the model's underlying knowledge.
- Current public prospect discovery uses the existing governed research path and its bounds. The source's ideal search frontier is a plan, not a claim of completed coverage. No automatic outreach, publishing, paid specialist runs, private sessions, or account writes are added.
- ClientFlow never upgrades a snippet to verified evidence merely because URLs exist, infers urgency from the user's offer, or treats qualitative scores as conversion probabilities. The provided normalizer's keyword heuristics, verification shortcut, and automatic observation date are not used by chat. Its generated HTML is not exposed as an application route.
- Deduplication is limited to the current authorized context/results. No cross-session lead registry, filesystem runner, downloadable artifact pipeline, or saved simulation/calibration record is added. The model must not claim any of them exists.
- Crowdflow panels and reactions are explicitly synthetic and non-predictive. CLI defaults do not establish market rates. Real buyer quotes, proof, metrics, and sending outcomes must not be invented.
- Launch Kill Test skips its one-sentence intake when the launch material already exists. Thin evidence or unresolved realism/saturation gaps require RERUN; a chat diagnosis must not claim script validation or a measured panel. Its optional AppSumo review solicitation is disabled.
- Noah Kagan frameworks are attributed without impersonation. Advice is contextual, respects client constraints, and does not authorize financial or external actions. The supplied source list is attribution, not proof of fresh source verification.
- Exact output formats, factual fidelity, source safety, client isolation, and private-reasoning rules remain authoritative.

These interpretations live separately from the original documents in `lib/executive-assistant-business-skills.ts`.

## Inheritance and updating

Retain the entire Executive Assistant skill package, generated module, Business adapter, shared answer integration, source manifest, and build check in future client templates and clones. Updates require an administrator-authorized source change, regeneration, subject-isolation tests, and deployment through the usual app process. This change does not remotely update unrelated applications. No publication was performed as part of installation.

## Verification

- 91 automated skill, routing, research, and conversation checks pass, including all-subject isolation, subject switching with Business history, source hashes, shared-skill continuity, and managed-credit routing.
- Targeted assistant TypeScript and changed-file ESLint checks pass.
- Six live managed-AI checks pass: thin-evidence launch verdict, synthetic buyer panel, snippet-only prospect JSON, entrepreneurship guidance, number-only Business arithmetic, and Academic final-copy editing. Each uses one managed generation request and no external retrieval. The request interceptor confirms that the four Business definitions exist only in Business system prompts.
- Observed outputs respect the requested formats and relevant evidence limits. These checks do not prove compliance on every future prompt or constitute browser-based authenticated end-to-end testing.
