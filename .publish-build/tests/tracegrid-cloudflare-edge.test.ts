import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import test from 'node:test';
import { dashboardPollDelay, pollIntervals } from '../lib/tracegrid/dashboard/poll';

test('dashboard poll uses 2s while collecting, 5s when steady, and 15s when hidden or limited', () => {
  for (const status of ['collecting', 'validating', 'specifying', 'consolidating']) assert.equal(dashboardPollDelay(status, false), 2000);
  assert.equal(dashboardPollDelay('planning', false), 5000);
  assert.equal(dashboardPollDelay('collecting', false, 0, 8000), 5000);
  assert.equal(dashboardPollDelay('collecting', true), 15000);
  assert.equal(dashboardPollDelay('collecting', false, 429), 15000);
  assert.equal(dashboardPollDelay('collecting', false, 503), 15000);
  assert.equal(dashboardPollDelay('collecting', false, 500), 2000);
});

test('worker poll variables override the cadence without accepting unsafe values', () => {
  assert.deepEqual(pollIntervals({ TRACEGRID_POLL_ACTIVE_MS: '2500', TRACEGRID_POLL_IDLE_MS: '7000', TRACEGRID_POLL_BACKOFF_MS: '20000' }), { activeMs: 2500, idleMs: 7000, backoffMs: 20000 });
  assert.equal(pollIntervals({ TRACEGRID_POLL_ACTIVE_MS: '50' }).activeMs, 2000);
  assert.equal(pollIntervals({ TRACEGRID_POLL_IDLE_MS: 'nope' }).idleMs, 5000);
});

test('wrangler.toml publishes only non-secret worker variables', () => {
  const pages = readFileSync('wrangler.toml', 'utf8');
  const worker = readFileSync('wrangler.worker.toml', 'utf8');
  assert.match(pages, /name = "tracegrid"/);
  assert.match(pages, /nodejs_compat/);
  assert.match(pages, /pages_build_output_dir = "dist"/);
  assert.match(pages, /no_bundle = true/);
  assert.equal(pages.includes('main = '), false);
  assert.match(worker, /main = "\.open-next\/worker\.js"/);
  assert.match(worker, /minify = true/);
  assert.equal(worker.includes('pages_build_output_dir'), false);
  for (const file of [pages, worker]) {
    assert.match(file, /URL = "https:\/\/tracegrid\.ai"/);
    assert.match(file, /TRACEGRID_POLL_ACTIVE_MS = "2000"/);
    assert.match(file, /TRACEGRID_POLL_IDLE_MS = "5000"/);
    assert.match(file, /TRACEGRID_POLL_BACKOFF_MS = "15000"/);
    for (const secret of ['TEABLE_APP_TOKEN', 'TEABLE_API_KEY', 'NOCODEBACKEND_API_KEY', 'NCB_SECRET_KEY', 'TRACEGRID_NOCODEBACKEND_API_KEY', 'PUSHER', 'Bearer ', 'sk-', 'appbZgHbvZ5bQ0pmIeb']) {
      assert.equal(file.includes(secret), false, secret);
    }
  }
  assert.equal(existsSync('netlify.toml'), false);
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.match(pkg.scripts.build, /publish-cloudflare-pages\.mjs$/);
  const publish = readFileSync('scripts/publish-cloudflare-pages.mjs', 'utf8');
  assert.match(publish, /--config', 'wrangler\.worker\.toml'/);
  assert.equal(publish.includes('_worker.js'), false);
  assert.equal(existsSync('scripts/publish-cloudflare-pages.mjs'), true);
});
