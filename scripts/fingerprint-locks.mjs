import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
for (const policy of ['docs/governance/mission-specification-lock.md', 'docs/governance/intake-ingestion-lock.md']) {
  const source = readFileSync(policy, 'utf8');
  const paths = [...source.matchAll(/^- `([^`]+)`/gm)].map(match => match[1]);
  const hash = createHash('sha256');
  for (const path of [...paths, policy]) hash.update(path + '\0').update(readFileSync(path)).update('\0');
  console.log(policy, paths.length, hash.digest('hex'));
}
