# DISARM and ATT&CK reference catalogs

The catalogs are imported and verified, but all three versions remain **Staged**. No owner approval or activation was entered. Mission and analyst execution can read approved baselines; it cannot import, edit, activate or override these standards.

## Imported baselines

| Framework | Version | Registry key | Catalog rows |
|---|---|---|---:|
| DISARM Red | 1.6.1 | DISARM-RED-1.6.1 | 411 |
| DISARM Blue | 1.6.1 | DISARM-BLUE-1.6.1 | 160 |
| ATT&CK Enterprise | v20.0 | ATTACK-ENT-v20.0 | 765 |

The totals include taxonomy rows: DISARM's four phases and sixteen tactics are stored separately for each Red/Blue version. There are 1,336 catalog rows plus three registry rows. The private mapping table is empty; no cross-framework equivalences were invented.

| Table | ID | Rows |
|---|---|---:|
| Reference Framework Versions | tbljc94WfxKQW1NHjsp | 3 |
| DISARM Phases | tblSWYvCE9xRsGCawME | 8 |
| DISARM Tactics | tbl8AwoT3Khob4oEhiJ | 32 |
| DISARM Techniques (Red) | tblWtYhhfm0IH8ctH7I | 391 |
| DISARM Countermeasures (Blue) | tblYSi2WIqAasC8nPTz | 140 |
| ATT&CK Tactics | tblWOL2ANagY18ok33J | 15 |
| ATT&CK Techniques | tblxnMkmTceH94aBVYb | 706 |
| ATT&CK Mitigations | tblNfsQgboig5wNAgDW | 44 |
| TraceGrid Technique Mapping | tblmSAwuJRigFwl8xws | 0 |

Every imported row links to its registry version. Official external IDs remain the source identity; Import Key adds the version to distinguish the same ID across releases. Import verification rejects duplicate keys. This is not a claim that Teable has installed a database uniqueness constraint.

## Provenance and licensing

- DISARM official release: https://github.com/DISARMFoundation/DISARMframeworks/releases/tag/v1.6.1
- DISARM commit: `49df5f649e16dfbf11e3859913c256c875c02692`.
- Official `DISARM_FRAMEWORKS_MASTER.xlsx` SHA-256: `b0ef3a8ae329f674261975436d26f4e366b7bfddabd242cadba7535509e37ce2`.
- ATT&CK official release: https://github.com/mitre-attack/attack-stix-data/releases/tag/v20.0
- ATT&CK commit: `20664a889568dce884a1dac0ec7b12ae3a199f51`.
- Enterprise bundle SHA-256: `81113ba98afa2928f3dcff62022539f7ce30c315c32e14422f11ff95ce534352`.

Both release tags were mutable, so import receipts use commit-specific URLs and file hashes. The original downloaded files, request specification, receipts, parsed records and verification results are preserved in `outputs/framework-catalogs-20261015` outside the application repository.

The DISARM README names CC BY 4.0, while its linked license contains CC BY-SA 4.0. The import retains the stricter linked license and records the discrepancy. Short summaries are normalized source excerpts, capped at 280 characters, **not curator-reviewed glosses**. Descriptions remain verbatim. Investigator observables and defensive reading notes are left for curation.

MITRE's complete license and copyright notice are retained. Public reference snapshots include licensing notices; analyst runs append the applicable attribution when supplied reference excerpts are used as context. Local license copies are in `docs/licenses/disarm-v1.6.1-LICENSE.md` and `docs/licenses/attack-v20.0-LICENSE.txt`. OASIS STIX 2.1 terms were reviewed separately; the format specification's license does not replace the MITRE dataset license.

## Source relationships and caveats

Verified relationships include 392 explicit DISARM Blue→Red links, 1,477 ATT&CK mitigation→technique links and 479 ATT&CK parent links. Reciprocal link fields were read back. All 8,157 planned relationship references matched the import plan.

105 Blue countermeasure records refer to one or more Red IDs absent from this Red release. Their exact original references and unresolved IDs remain stored. Literal upstream “All” scope is preserved without creating invented individual links. Historical Blue workshop content remains reference material, not endorsement or a finding about a subject.

Twenty-seven additional views were created alongside Curation views. All eight registry/catalog Active Baseline views were read back and empty while the versions are Staged. URL fields use Teable's automatically linked single-line text type; the deprecated URL `showAs` option is deliberately omitted.

## Runtime boundary

`lib/tracegrid/intelligence/framework-catalog.ts` reads catalog records only through their saved Active Baseline views, with `take:100` and explicit offsets. It independently scans the small governance registry to detect active-but-unapproved or duplicate active rows hidden by the registry's approval-filtered view. It requires one approved, verified active version per framework that is present, checks counts and version links, and checks the registry again after loading to reject an activation that occurred mid-read.

The transport takes the shared Teable budget slot, confirms `api_jobs` before each page request, records the actual HTTP status/outcome in `api_attempts`, and requires confirmed job finalization. It does not retry failed requests. The internal mapping table is absent from the reader's schema and public projection.

An immutable, compressed snapshot is stored in the existing NoCodeBackend `runtime_journal`, keyed by app, tenant, owner and sign-in session. A unique claim prevents competing workers from loading Teable twice. A new server process reads the same snapshot. Incomplete or failed claims stay blocked; they do not silently repeat catalog work. The snapshot uses parts of at most 240 characters and does not touch mission journal heads or `durable-store.ts`.

The authenticated session dictionary, Information Domain Analysis and Entity Search consume the public projection. Analyst prompts receive at most 36 relevant public entries, not internal routing. A term match is explicitly not evidence of intent, attribution, coordination or a framework equivalence. The reader stays off the two-second dashboard polling path.

Framework table IDs, names and standard aliases are refused by the generic mission-learning writer and excluded from both contradiction staging and contradiction draining. There is no application activation/import endpoint.

## Native Teable access

The owner explicitly authorized native permission configuration on 2026-10-15. Authority matrix `autZu4R4mb2N5EbscB3` is enabled. Its saved roles, raw disabled actions, row filters, view restrictions, memberships and activation state were read back and verified.

- **Framework Reference Readers** (`aurLp98pP3jNHXtejOB`) is the default for unassigned native collaborators. It grants viewer access to the eight public registry/catalog tables, restricted to Active Baseline rows and their permitted active/grouped views. It grants no access to unrelated tables or app/workflow nodes; additional access requires an explicitly assigned role.
- **Existing Routine Data Access** (`auryvNzWTjYZsyHgFCc`) is assigned only to the two existing routine bots. It preserves their record access on all 629 unrelated tables and their access to the six existing app/workflow nodes. The eight framework tables remain read-only and limited to active rows.
- **TraceGrid Technique Mapping has no grant in either role.** Both owner accounts remain owners and retain administrative access. Teable also automatically registered the current owner as a matrix administrator when enforcement was enabled. No bot was made an administrator.

Catalog grants explicitly disable create, update, delete, archive, import and view mutation. Row filters enforce the active boundary independently of view selection; the registry additionally requires approval fields and Import Verified. Native authority roles cannot create tables or fields, so the bots' previous Creator-level schema-management capability is no longer available. Their existing approved routines do not require schema changes.

No collaborator was added or removed; base collaborator roles and routine definitions were preserved. Future native collaborators receive catalog-only access by default, and new unrelated tables need deliberate grants for routine access. This configuration does not alter the app's separate sign-in roles.

Verification checked the enabled native configuration and a fresh app-token catalog read after enforcement. It did not impersonate a non-admin account or perform test writes to the catalogs. Owners and matrix administrators intentionally bypass native restrictions; application mission-write guards remain necessary. The mapping table is still empty and ready for separately curated administrator entries.

## Owner activation

1. Review counts, source caveats, licenses and the native access configuration.
2. For each framework being activated, ensure there is no other Active Baseline row. Supersede the prior version as part of the owner-controlled release swap.
3. Enter the owner's Approved By and Approval Date, then change Status to Active Baseline. Import Verified is already true for these three imports; it attests to the import readback, not access configuration or owner approval.
4. Start a new sign-in session to load the new baseline. Existing sessions retain their pinned snapshot.

Standards are replaced by importing a complete new upstream release as Staged. They never use Operational Contradictions or Approved Override promotion. Mapping curation is separate and must not invent links merely because two techniques sound similar.
