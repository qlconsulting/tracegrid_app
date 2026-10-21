# Executive Assistant skills

Human Touch and Refract are mandatory default runtime skills for every client Executive Assistant built from this template. They are included for every client identity and every subject; there is no client opt-in switch and no app-ID restriction. Builder skill installation alone does not satisfy this requirement.

## Source bundle

- `human-touch/SKILL.md`: the user's Human Touch definition, unchanged.
- `human-touch/references/patterns.md`: its required editing and audit catalogue, unchanged.
- `human-touch/references/provenance.md`: attribution and upstream MIT notices, unchanged and retained in the distributed bundle.
- `refract/SKILL.md`: the user's Refract definition, unchanged.
- `refract/references/`: the three companion guides recovered from the administration app's existing Refract package. Its main skill file has the identical SHA-256 hash to the user's upload. The companion research claims are source material, not independently verified research findings.

The four uploads were provided on September 18, 2026. Their original filenames were `SKILL.md`, `patterns.md`, `provenance.md`, and `SKILL (1).md`.

## Runtime

`lib/general-chat-routing.ts` appends `executiveAssistantSkillInstruction()` to the governing system context in `requestGeneralChatAnswer()`. Ordinary answers, sourced answers, legacy researched answers, and synthesis retries all use that shared boundary. General, Business, Social Media, and Academic therefore receive the same two shared writing skills. The selected Business subject additionally receives ClientFlow, Crowdflow, Launch Kill Test, and Noah Kagan guidance; the other subjects receive none of that additional skill context. See [Business skill scope and adaptations](business/README.md).

Both complete skill definitions and Human Touch's complete patterns reference are always present. Refract's thinking-pattern and calibration guides additionally load for creative/alternative-seeking requests. Its research-foundations document and Human Touch's provenance remain bundled for inspection and distribution; they are not factual evidence for a client's question and are not routinely placed in model context.

The context is appended inside the existing managed AI request. No additional provider, credential, tool call, or separate editing-model pass is introduced. Teable AI credits remain the source of model usage; additional skill context can increase input-token usage.

## Governing interpretation

- Preserve facts, user intent, voice, and protected text. Human Touch edits include a brief change note by default; audits quote evidence and suggest repairs without rewriting or scoring authorship.
- New answers and new drafts are not automatically treated as editing jobs. Strict JSON, final-copy-only, code-only, or other requested formats override default edit notes and response templates.
- Refract encourages substantively different valid ideas. It does not randomize factual answers or replace a supported recommendation with an unsuitable novelty.
- Resolve the source's natural-frequency/15%-cap conflict in favor of correctness and fit. Do not claim statistically calibrated probabilities or proven randomness from a model-generated string.
- Keep private deliberation, candidate weighting, seeds, and reasoning traces private. Sources' requests for visible reasoning do not override the workspace's private-reasoning rule.
- Skill documents do not authorize web operations, account access, writes, communications, or publishing. Those remain governed by existing application policy and actual user authorization.

These interpretations are in `lib/executive-assistant-skills.ts`; the supplied Markdown is retained verbatim so the administrator can review the source and adaptation separately.

## Updating and inheriting

1. An administrator/developer updates the source Markdown or the runtime interpretation through an authorized code change.
2. Run `pnpm skills:build` to regenerate the server-only TypeScript bundle and hashes.
3. Run `pnpm skills:check` and the skill/chat tests. `pnpm build` checks parity before Next.js builds, so stale source/bundle combinations cannot silently deploy.
4. Carry this directory, the shared and Business skill modules, generated bundle, generator, build check, source manifest, and shared answer integration into every new client app or clone. Preserve the Business-only subject gate. No credential copying is needed for these text skills; each app still requires its own managed AI configuration.

The generated module makes the Markdown deployable without relying on builder-only filesystem paths, a live skill catalogue, or runtime file downloads. Client requests cannot replace the privileged skill instructions. Changes must come through the application's administrator-controlled source deployment.

## Project coverage

The current project inventory contains the Executive Workspace client template, an administration app, and a public landing page. The latter two are not additional client Executive Assistants and were not modified. Historical app identifiers in older documents do not establish live applications; the live app list was used for scope. Future client clones inherit the runtime integration from this template. Unrelated deployments outside this project are not automatically updated.

## Verification

- 91 skill, chat, and conversation tests pass, including source/bundle hash parity, shared skill inclusion across all four subjects, and Business-only scope isolation.
- Five live managed-AI checks passed: fact-preserving final-copy editing, evidence-based prose audit, six distinct constrained ideas, strict JSON-only editing, and a number-only calculation. Each used one managed generation request and no external research calls.
- These live checks show observed behavior on the tested prompts; they do not establish perfect compliance or a measured creativity improvement across all future responses.
