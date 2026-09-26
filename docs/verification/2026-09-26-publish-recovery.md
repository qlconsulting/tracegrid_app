# Publish recovery — 26 September 2026

## Failure and packaging change

The managed deployment provider rejected source uploads with `Request body too large. Limit: 10mb`. The tracked app contained 14,294,632 bytes; the estimated inline deployment JSON was 15,155,591 bytes. A previous `.vercelignore` experiment did not affect the platform uploader.

Eight offline research inputs totalling 7,059,132 bytes are now stored as 1,179,649 bytes of lossless Brotli archives, encoded as 1,572,888 bytes of base64 text for reliable platform transport. `data/research-archives.json` records the original paths, lengths and SHA-256 hashes, as well as each encoded archive hash. The estimated inline upload falls to approximately 9.44 MB, including the restoration code and manifest.

Deployment 97 cleared the upload limit but its build correctly stopped at an archive-integrity mismatch: the platform source exporter altered the unknown binary `.br` files. The final `.br.base64` representation keeps the archives as ordinary text through that exporter; restoration decodes them before verifying the original data.

`postinstall` and the build command restore the original files using Node's standard library, with no network access. Existing matching files are retained; modified local data triggers a clear failure instead of being overwritten. The source consumers, application code, scoring artifacts and governance packages retain their original paths and contents. Restored raw inputs remain available in the workspace but are gitignored; archives and the integrity manifest are committed. See `data/README.md` for standalone research setup and deliberate dataset updates.

## Verification before publication

- Compared all eight original files with the pre-change Git version: every byte and SHA-256 hash matched.
- Five archive tests passed: clean-checkout restoration and idempotence, preservation of regenerated scaffold ignore rules, refusal to overwrite local edits, corruption rejection and path bounds.
- 124 application tests passed across administrator authorization, new-session workspaces, preview sessions, runtime execution, persistence, lifecycle, cancellation, conductor behavior and locked intake gates.
- Scoped ESLint and whitespace checks passed.
- Native OTP delivery and support-mailbox authentication are not part of these automated checks.

## Coordinated administrator switch

The owner previously approved **Publish and switch** to `quintin@tracegrid.ai`. The prepared access-policy patch has been reapplied without replacing the user or changing its record ID. The deployment must advertise the new address before the existing enabled Administrator record `recHmQcAs6Na4a5lqP9` is updated in place. This preserves mission ownership and avoids changing the shared user record while the old policy is still deployed.

## Publication verification

Version **98** deployed successfully. The platform reported `publishedVersion: 98`, saved version `98`, and no unpublished changes. Both `https://tracegrid.ai/login` and the platform domain returned the new administrator address, with the developer bypass absent. All eight encoded archive hashes matched after a saved-app export; every exported tracked source file matched the workspace (the platform omits `.gitignore` from that export).

The restoration script also preserves the raw-input exclusions when a sandbox regenerates `.gitignore`, preventing restored datasets from entering later uploads. Existing ignore rules are retained; tracked text archives are never excluded.

The Users table had gained separate records for the new email and support address since the migration was prepared. A read-only check of runtime revision 533 found all **10 missions / 9 conductor runs** belonged to the original record; the additional records owned none. The unique-email constraint required a temporary reserved-domain holding value while exchanging the two administrator email values. The holding value was removed, all three records were retained, and the original record `recHmQcAs6Na4a5lqP9` now has `quintin@tracegrid.ai`, role Administrator, and Enabled true. The additional administrator record retains the old address. No mission ownership or runtime history was rewritten.

`support@tracegrid.ai` remains the selected sender for the prepared branded email package. Sender authentication and connecting the template to native OTP remain separate pending requirements.
