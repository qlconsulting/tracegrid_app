# Sourced by `pnpm run build` so provider secrets are not visible to the build.
# Unsetting them here does not remove them from the deployed app.
names=$(node scripts/netlify-build-env.mjs)
count=0
for name in $names; do
  unset "$name"
  count=$((count + 1))
done
echo "Build environment: set aside $count provider secrets."
