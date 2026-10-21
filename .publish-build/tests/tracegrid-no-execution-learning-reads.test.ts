import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';

// Quintin, 2026-10-03: "Again, no mission should be reading any tables during execution so remove that with my approval".
const LEARNING_READ = /\breadLearningScope\(|\breviewMethod\(|\breadLearningPage\(|\breadAllLearningPages\(|learningStorage\(\)\.read\b|\.conductorLearning\(|learning-tables\.json/;
const ALLOWED: Record<string, string> = {
  'lib/tracegrid/runtime/learning.ts': 'the learning library defines the read helpers',
  'lib/tracegrid/runtime/learning-io.ts': 'the Teable learning storage boundary',
  'lib/tracegrid/runtime/teable-learning.ts': 'the Teable learning repository adapter',
  'lib/tracegrid/conductor/learning-review.ts': 'the post-mission learning review, after the mission ends',
  'lib/tracegrid/runtime/durable-store.ts': 'only the administrator learning-table view, checked below',
};

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name).replace(/\\/g, '/');
    if (statSync(path).isDirectory()) return name === 'node_modules' ? [] : sources(path);
    return /\.(ts|tsx|js|jsx|mjs)$/.test(name) ? [path] : [];
  });
}

test('no execution-path module reads the learning tables; only the post-mission review and administrator views may', () => {
  const offenders = ['lib', 'app', 'workers'].flatMap(sources).filter(path => !ALLOWED[path] && LEARNING_READ.test(readFileSync(path, 'utf8')));
  assert.deepEqual(offenders, [], 'A run must not read Success or Failure tables while it is under way.');
  const store = readFileSync('lib/tracegrid/runtime/durable-store.ts', 'utf8');
  const reads = store.split('\n').filter(line => LEARNING_READ.test(line));
  assert.equal(reads.length, 1);
  assert.match(reads[0], /async learningTables\(agentId:string,actor:Identity\) \{ requireAdministrator\(actor\);/);
  assert.doesNotMatch(store, /conductorLearning\(/);
});

test('only the administrator route opens the learning-table view', () => {
  const callers = ['lib', 'app', 'workers'].flatMap(sources).filter(path => path !== 'lib/tracegrid/runtime/durable-store.ts' && /\.learningTables\(/.test(readFileSync(path, 'utf8')));
  assert.deepEqual(callers, ['app/api/agent-learning/route.ts']);
});
