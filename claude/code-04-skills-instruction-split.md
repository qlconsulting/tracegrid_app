# Code 04 — Skills: instructions move server-side (Wave 1.1, data part 1 of 2)

Client components (`SkillPicker`, `MissionSkills`, `SourceScope`, `GeneratedPlan`) only render skill
**name/description**, and `intelligence-types.ts` (client-reachable) only needs the **schemas/ids** — but
they import `BUILT_IN_SKILLS`, whose entries carry the full `instructions` (the IP), so the instructions
ship in the browser bundle. Fix: a client-safe catalog (metadata + schemas, no instructions) and a
server-only module that composes the full skills (metadata + instructions) for runtime use.

Integrity: no behavior change. The client still shows the same skill names/descriptions and uses the same
ids/schemas; only the instruction text stops shipping. Server-side resolution is unchanged.

## 1) New client-safe module — `lib/tracegrid/skills-catalog.ts` (NO `server-only`)
Move these out of `skills.ts` (they contain no instruction text): `builtInSkillIds`, `BuiltInSkillId`,
`requiredBuiltInSkillIds`, `withRequiredSkills`, `skillIdSchema`, `agentSkillsSchema`,
`missionSkillAssignmentsSchema`, `MissionSkillAssignment`, `SkillScope`, `intakeSkillIds`,
`selectedSkillIds` (these two are pure id/config logic — confirm they reference only ids/schemas, not
`instructions`; they do). Add a metadata-only catalog:
```ts
export type SkillCatalogEntry = { id: BuiltInSkillId; name: string; description: string; bestFor: string; source: string; version: string };
// id/name/description/bestFor/source/version for every built-in AND social-research skill — NO instructions.
export const SKILL_CATALOG: SkillCatalogEntry[] = [ /* one entry per skill, metadata only */ ];
```
To avoid drift, generate `SKILL_CATALOG` from the server data at build (a tiny `scripts/generate-skill-catalog.mjs`
that reads the server `BUILT_IN_SKILLS` and strips `instructions`), or maintain it by hand — the
bundle-sentinel check (below) is the backstop that fails CI if any instruction text ever reaches a client chunk.

## 2) `lib/tracegrid/skills.ts` — becomes server-only, composes full skills
- Add `import 'server-only';` at the top.
- Re-export the catalog so existing server importers keep working: `export * from './skills-catalog';`
- Keep the instruction text here only, as `const SKILL_INSTRUCTIONS: Record<BuiltInSkillId, string>` (the
  current built-in instruction strings) plus the social instructions from `social-research-skills.json`.
- Compose: `export const BUILT_IN_SKILLS: BuiltInSkill[] = SKILL_CATALOG.map(meta => ({ ...meta, instructions: SKILL_INSTRUCTIONS[meta.id] }));`
- Keep `resolveAgentConfiguration`, `skillRoster`, `hasKnownSkillAgents` and any other instruction-using logic here.
- `social-research-skills.json` stays imported here only (server); its metadata feeds `SKILL_CATALOG` (via the
  generator or by hand), its `instructions` feed `SKILL_INSTRUCTIONS`.

## 3) Repoint client importers to the catalog
In each, change the import source from `@/lib/tracegrid/skills` to `@/lib/tracegrid/skills-catalog`, and
replace `BUILT_IN_SKILLS` with `SKILL_CATALOG` (same `.name`/`.description` fields):
- `components/tracegrid/SkillPicker.tsx` (`BUILT_IN_SKILLS`, `requiredBuiltInSkillIds`, `withRequiredSkills`, `BuiltInSkillId`)
- `components/tracegrid/MissionSkills.tsx` (`BUILT_IN_SKILLS`, `selectedSkillIds`, `withRequiredSkills`, `BuiltInSkillId`, `MissionSkillAssignment`)
- `components/tracegrid/intake/SourceScope.tsx` (`BUILT_IN_SKILLS`, `intakeSkillIds`)
- `components/tracegrid/GeneratedPlan.tsx` (`BUILT_IN_SKILLS`)
- `components/tracegrid/components/admin/AgentSkillsManager.jsx` (`withRequiredSkills`)
- `lib/tracegrid/intelligence-types.ts` — import `missionSkillAssignmentsSchema` / `skillIdSchema` from `skills-catalog` (it is client-reachable, so it must not pull server `skills.ts`).
Confirm none of these read `.instructions` (they render name/description only). Server modules that import
from `skills.ts` keep working via the `export *` re-export.

## 4) Lock + bundle check
- New `skills-catalog.ts` is governed by the prompt-hardening lock (SHA-pin).
- Extend the bundle-sentinel check to fail if any skill-instruction phrase appears under `.open-next/assets/_next/static` / `.next/static`, e.g.: `Use Notte only after rtrvr fails`, `Apply Noah Kagan`, `The x-api-key stays in the worker secret`, `Consider at least eight valid candidates`.
- `skills.ts` is referenced by the command-tool-authority lock via `commandAgentSkillIds` — keep that symbol resolvable (re-export covers it); if its definition moved, update that lock's wiring assertion.

## Verify before push
- `pnpm build:next`; bundle-sentinel finds none of the instruction phrases in client chunks.
- `pnpm test:tracegrid` green (watch tracegrid-skills, tracegrid-command-tool-authority-lock, intake suites).
- Manual: SkillPicker / MissionSkills / SourceScope / GeneratedPlan render the same skill names and descriptions; skill assignment and resolution behave identically.
