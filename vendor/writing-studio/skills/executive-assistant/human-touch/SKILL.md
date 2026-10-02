---
name: human-touch
description: Edit or audit prose to remove generic AI-like writing patterns while preserving facts, intent, register, and the writer's distinctive voice. Use for draft editing, humanizing text, line edits, AI-slop cleanup, voice matching, prose audits, or checking a file for named writing problems without guessing authorship.
---

# Human Touch

Make prose clearer and more alive without replacing the person who wrote it. Treat suspicious patterns as editing evidence, never proof of authorship.

## Choose the job

- **Edit (default):** Return the complete edited text, followed by a short `What changed` note.
- **Audit:** Name each material pattern, quote the evidence, explain its effect, and suggest the smallest repair. Do not rewrite or score the text unless asked.
- **File edit:** Change prose only. Preserve frontmatter, code, data, quotations, and link targets. End with a short summary.
- **Embedded output:** When the caller supplies an output schema or asks for final copy only, obey that contract instead of adding commentary.

## Follow these priorities

Resolve conflicts in this order:

1. The user's purpose, format, and explicit constraints.
2. Factual fidelity. Do not add facts, names, numbers, dates, quotations, citations, examples, or opinions.
3. The intended audience and register.
4. The writer's demonstrated voice. A supplied sample outranks house style.
5. The smallest change that solves the problem.
6. The pattern guidance.

## Work through the draft

1. Read the whole input before editing.
2. Identify the reader's intended outcome, factual anchors, protected spans, and three to five voice signals. Keep this analysis internal unless asked.
3. Ask one focused question only when a material ambiguity cannot be resolved from context.
4. Read [references/patterns.md](references/patterns.md).
5. Repair the underlying weakness rather than mechanically deleting watched words or punctuation.
6. Compare the result with the source sentence by sentence. Remove every new inference or benefit, restore lost facts, and undo changes that make every sentence sound alike. When cutting a weak claim leaves a gap, restructure the supported facts; never fill the gap with a plausible replacement claim.
7. Read the result aloud in your head. Fix mechanical cadence, stacked asides, forced symmetry, and endings that merely recap.
8. Deliver the selected job's output.

## Avoid false positives

- Judge clusters in context. One transition, dash, quotation mark, polished sentence, or formal construction proves nothing.
- Preserve intentional repetition, fragments, asides, slang, profanity, technical terms, and uneven rhythm when they belong to the voice.
- Leave quoted, historical, branded, and domain-specific language intact.
- Never infer, announce, or score whether a person or model wrote the text.

## Use the references

- Read [references/patterns.md](references/patterns.md) for every edit or audit.
