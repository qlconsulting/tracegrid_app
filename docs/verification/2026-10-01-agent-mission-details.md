# Agent mission details verification — 2026-10-01

## Requested behavior

Each agent in Agents opens a read-only panel with Agent specification, Behavioral doctrine, System prompt, RAG and Current mission tasks. All five headings remain when the current view has no mission. Live values refresh from saved state; ending the current mission blanks the panel. Explicit historical selection shows that mission's records without changing the current workspace.

The detail endpoint authenticates the account, checks mission ownership, reads the mission's original workspace and returns only that agent's saved specification, recorded RAG snapshot and task summaries. Reads do not advance the Conductor or dispatch tools. Current global RAG is never substituted for historical records. Legacy missions without a snapshot say so. The standard Conductor's protected foundation remains represented by its pinned public reference.

## Verification

- 100 tests passed across agent details, standard/manual configuration, mission continuity, account isolation, session workspaces, native intake/recovery and all governance lock suites.
- Agent-detail browser checks passed at 1440px and 390px: empty headings, live refresh, failure clearing, mission completion/reset, explicit history, late-response isolation, unassigned agents, panel bounds, zero writes and zero provider calls.
- Existing manual Conductor browser checks passed for standard/manual configuration at both widths, including immutable outputs, inherited selections and no premature collection.
- Authenticated live Preview checked at desktop and mobile sizes: Agents opens the five-section panel, fits the viewport and reports no browser errors. No mission was launched for this verification.
- Targeted ESLint and `git diff --check` passed. The signed mission worker built successfully.
- Full TypeScript checking remains blocked by 23 existing diagnostics in unchanged authentication, GRIDICON, credential, intake and test files. The diagnostic output is identical before and after the final UI changes; no diagnostic names a new agent-detail file.

## Source preservation

The sandbox restart discarded the unfinished implementation and regenerated four tracked files. Saved application source was compared independently with GitHub main `e261d6692f6c4ad76ac7c213542fdeaa0586c7b0`. The implementation was restored, and authoritative `lib/request.ts`, `next.config.mjs`, the table schema and `teable.md` were recovered from identical saved/GitHub copies. No authentication implementation, credential binding or publication was changed.
