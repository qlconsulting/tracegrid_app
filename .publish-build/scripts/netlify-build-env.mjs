#!/usr/bin/env node
// Names of provider secrets to remove from the build process. They stay configured
// for the running app. A full set of them in the build environment makes the build exit 2.
import { pathToFileURL } from 'node:url';
const keep = /^(TEABLE_|NEXT_|NODE_|NETLIFY|PATH$|HOME$|PWD$|USER$|SHELL$|LANG$|LC_|CI$|npm_|PNPM|COREPACK|FORCE_COLOR$|NO_COLOR$|TMPDIR$|TEMP$|TMP$|SHLVL$|HOSTNAME$|TERM$|DEBIAN|PYTHON|NVM|FNM|_$)/;
export function secretsHiddenFromBuild(env) {
  return Object.keys(env).filter(key => !keep.test(key) && /(_KEY|_TOKEN|_SECRET|_URL|_PASSWORD)$/.test(key)).sort();
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  for (const name of secretsHiddenFromBuild(process.env)) console.log(name);
}
