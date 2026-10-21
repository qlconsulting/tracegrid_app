# Research inputs

Eight large CSV/JSON research inputs are stored as lossless Brotli archives, encoded as base64 text so the platform preserves their bytes during source export and the deployment upload stays below the provider's 10 MB request limit. The data, rows, encoding and line endings are unchanged.

`research-archives.json` records every original path, byte length and SHA-256 digest, plus the archive digest. The original files are restored to those exact paths by `pnpm install` and before `pnpm build`. Restored copies are gitignored; the `.br.base64` files and manifest are the versioned source.

For a fresh checkout used only for Python research, restore first:

```sh
pnpm data:restore
```

This uses only Node's standard library and works without downloading data. It verifies all archives and originals, is idempotent, and refuses to overwrite a local file that differs from its recorded digest.

To deliberately update a dataset:

1. Restore the inputs, then edit the original CSV/JSON file.
2. Run `pnpm data:pack` to regenerate the eight archives and their manifest.
3. Run `pnpm test:research-archives` and review the changed hashes.
4. Commit the archives and manifest together.

Application code, production scoring artifacts, governance packages and the dataset consumers keep their existing paths and contents. No remote data service is required for installation or deployment.
