# Upgraded Rival Ads account template

The template is saved in Teable Automations as **TraceGrid Rival Ads — upgraded account template**.

- Workflow: `wflZ6U4OsP8Gk7vFdHx`
- Script action: `cmv91px1i15nat40bzdzy4h50`
- State: **inactive draft**, script `enabled: false`, default mode `validate`.
- Credentials: **none granted**. No live run or account validation has been performed.
- Prepared schedule: daily at **09:00 America/Los_Angeles**, effective only if you later activate the workflow.
- Requested allocation: **150 monitors**. The connected account's actual allowance still needs confirmation.
- Default destination: **Rival Ads Media** (`tblXRKE2RtsTUgqyALK`). The follower table is explicitly refused.

## Configure it when you are ready

1. Open the inactive workflow. For a different Rival Ads workspace, make a separate workflow copy and a dedicated account table. Update the copied table's ID and actual field IDs in `SETTINGS`; duplicating a table creates new field IDs. Keep each workspace's assignments in its own table.
2. Grant the workflow `RIVAL_ADDS_API_KEY` for the intended Rival Ads account and the existing `NOCODEBACKEND_API_KEY` for TraceGrid's audit database. Use the secure credential controls. Do not place values in the script, table cells, ordinary inputs or this package. `RIVAL_ADDS_API_KEY` is intentionally spelled with two Ds, matching the existing integration. `AUTOMATION_TOKEN` and `PUBLIC_ORIGIN` are supplied by Teable.
3. Leave `mode: 'validate'`, change `enabled` to `true`, and run the script manually while the workflow remains inactive. Validation reads the workspace identity, dedicated table and provider monitor inventory. It records audit receipts but does not change monitors or source rows.
4. Review the validation report. Set `expectedWorkspaceId` to the verified workspace ID and `accountTableConfirmed: true` only for the table belonging to that workspace. A saved monitor ID that belongs elsewhere, duplicate assignment, inactive monitor, wrong serving region or excluded source stops write modes. Existing IDs are never silently replaced.
5. Confirm the actual monitor allowance in that account's plan dashboard. Enter it as `verifiedMonitorCapacity` and record the confirmation time in `capacityConfirmedAt` as an ISO timestamp. The public workspace API does not expose plan allowance; a 150 target is not proof of entitlement. Provider quota rejection stops the run without an upgrade or retry.
6. For approved additions, use `mode: 'allocate'` and set `allocationAuthorizationExpiresAt` to an ISO timestamp within the next hour. Keep the workflow inactive and run allocation manually. Each run creates or links at most eight approved rows and reads back every saved ID before proceeding. Review each result before another run. There are no monitor deletes, automatic reactivations or changes to unrelated monitors.
7. After allocation is reconciled, choose `mode: 'review'`. Validate the review manually before optionally activating the prepared schedule. Resolve the existing daily Rival Ads schedule during cutover so the same account is not maintained by duplicate jobs.

The table currently contains the **77 preserved baseline rows**. This template accepts up to 150 approved rows; it does not invent the other 73 outlets or assume that all 150 monitors are active. The report separates approved rows, saved assignments, missing monitors and remaining source rows. Add only reviewed, approved Rival Ads sources to the dedicated table. A blank Monitor ID is eligible for linking or creation only in explicitly authorized allocation mode.

For a new workspace, archive the original table and its historical IDs. In the separate account copy, reconcile historical assignments before allocation. Do not clear the original table's assignments to make another account's validation pass.

## Modes

| Mode | Behavior |
| --- | --- |
| `validate` | Reads workspace identity, pages through the dedicated table and monitor inventory, and reports mismatches and allocation gaps. No provider or source-table writes. |
| `allocate` | Requires confirmed account/table, plan allowance and a current manual authorization window. Creates or links at most eight approved sources per run. Saves and reads back each confirmed ID. |
| `review` | Reads daily advertising movement for at most eight assigned monitors per local day. Updates only recognized automation notes in Ad Activity. Preserves manual notes, Homepage, Page Check, source details and Monitor ID. |

Homepage collection is separate from this account template. Review does not visit publisher websites or treat advertising activity as verified claims, attribution or evidence.

## Audit and recovery behavior

Every Rival Ads and Teable HTTP request requires its own confirmed `api_jobs` receipt in NoCodeBackend instance `777726_tracegrid_1` before dispatch. The script records actual HTTP outcomes in `api_attempts` and finalizes the job. Failed receipt or outcome storage stops further provider and table calls. Audit-store bookkeeping does not recursively audit itself.

Table reads use field IDs, explicit pagination, `returnAll=false` and pages of at most 100. Dispatches are sequential and paced at least 300 ms apart. Writes use `fieldKeyType: 'id'` and `typecast: false`; no rejected or ambiguous write is retried automatically. Enabled shared provider slot limits are respected.

Write modes acquire an account-level lock in `dispatch_leases`. Successful runs release it. Failed write-mode runs retain it for reconciliation, including after expiry. Before explicitly releasing such a lock, confirm the real provider monitor inventory and exact saved table IDs, check the job and attempt receipts, and resolve any partial change. A provider create may have succeeded even when its response or subsequent table save was not confirmed. The next allocation must match that existing monitor rather than create a duplicate.

Source rows are reread before changes. A detected edit stops the run. This is an additional check, not an atomic compare-and-swap API: coordinate editing during allocation and avoid competing writers. Existing human Ad Activity text is skipped by review. Historical serving-region exclusions are supplied in `excludedRegions`; maintain any additional exclusions by stable identities in `excludedSourceKeys`, never by row position.

## Repository contents and verification

This directory preserves the completed template for review and future operator setup. Editing or testing these files does not activate the saved workflow. The state in `verification.json` was checked at its recorded timestamp.

- `rival-ads-template.mjs`: complete script with the editable settings block.
- `flowchart.json`: the visual guide saved with the workflow.
- `template.test.mjs`: offline checks with simulated accounts and HTTP responses.
- `verification.json`: dated draft state, credential-grant count, original 15 passing checks and script checksum.

Run the checks from the repository root:

```sh
node --test automation/templates/rival-ads-upgraded-account/template.test.mjs
```

Checks cover disabled behavior, missing grants, failed audit storage, 150-row pagination, account mismatch, capacity gates, eight-change checkpoints, uncertain writes, quota rejection, concurrent human edits, manual-note preservation, same-day review suppression, historical exclusions and provider slot handling. No native workflow test, Rival Ads operation, table write, credential grant, schedule activation or app deployment was performed for this template.
