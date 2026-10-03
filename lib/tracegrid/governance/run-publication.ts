/**
 * Development hold on run publication, set by the owner on 2026-10-03:
 * "while dev is underway, do not create new tables in teable for runs unless I specify otherwise as we will likely
 * continue to have interrupted runs until the app is functioning as intended and I do not want that information
 * tainting the integrity of data in the teale contextual intelligence layer."
 *
 * While held, nothing a run produces is written to Teable and no Teable table or field is created for it.
 * Held items are dropped, not kept for later. Only the owner lifts the hold, in writing, through the ledger in
 * docs/governance/run-publication-hold.md.
 */
export const RUN_PUBLICATION_HELD = true;
