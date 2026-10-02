import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import test from 'node:test';
import { dashboardPollDelay, pollIntervals } from '../lib/tracegrid/dashboard/poll';

test('dashboard poll uses 2s while collecting, 5s when steady, and 15s when hidden or limited', () => {
  assert.equal(dashboardPollDelay({ ok: true, missionStatus: 'collecting', elapsedMs: 100 }), 2000);
  assert.equal(dashboardPollDelay({ ok: true, missionStatus: 'validating' }), 2000);
  assert.equal(dashboardPollDelay({ ok: true, missionStatus: 'specifying' }), 2000);
  assert.equal(dashboardPollDelay({ ok: true, missionStatus: 'consolidating' }), 2000);
  assert.equal(dashboardPollDelay({ ok: true, missionStatus: 'planning' }), 5000);
  assert.equal(dashboardPollDelay({ ok: true, missionStatus: 'collecting', elapsedMs: 8000 }), 5000);
  assert.equal(dashboardPollDelay({ hidden: true, ok: true, missionStatus: 'collecting' }), 15000);
  assert.equal(dashboardPollDelay({ httpStatus: 429 }), 15000);
  assert.equal(dashboardPollDelay({ httpStatus: 503 }), 15000);
  assert.equal(dashboardPollDelay({ httpStatus: 500, ok: false, missionStatus: 'collecting' }), 5000);
});

test('worker poll variables override the cadence without accepting unsafe values', () => {
  assert.deepEqual(pollIntervals({ TRACEGRID_POLL_ACTIVE_MS: '2500', TRACEGRID_POLL_IDLE_MS: '7000', TRACEGRID_POLL_BACKOFF_MS: '20000' }), { activeMs: 2500, idleMs: 7000, backoffMs: 20000 });
  assert.equal(pollIntervals({ TRACEGRID_POLL_ACTIVE_MS: '50' }).activeMs, 2000);
  assert.equal(pollIntervals({ TRACEGRID_POLL_IDLE_MS: 'nope' }).idleMs, 5000);
});

test('wrangler.toml publishes only non-secret worker variables', () => {
  const file = readFileSync('wrangler.toml', 'utf8');
  assert.match(file, /name = "tracegrid"/);
  assert.match(file, /main = "\.open-next\/worker\.js"/);
  assert.match(file, /nodejs_compat/);
  assert.match(file, /URL = "https:\/\/tracegrid\.ai"/);
  assert.match(file, /TRACEGRID_POLL_ACTIVE_MS = "2000"/);
  assert.match(file, /TRACEGRID_POLL_IDLE_MS = "5000"/);
  assert.match(file, /TRACEGRID_POLL_BACKOFF_MS = "15000"/);
  for (const secret of ['TEABLE_APP_TOKEN', 'TEABLE_API_KEY', 'NOCODEBACKEND_API_KEY', 'NCB_SECRET_KEY', 'TRACEGRID_NOCODEBACKEND_API_KEY', 'PUSHER', 'Bearer ', 'sk-', 'appbZgHbvZ5bQ0pmIeb']) {
    assert.equal(file.includes(secret), false, secret);
  }
  assert.equal(existsSync('netlify.toml'), false);
  assert.equal(file.includes('pages_build_output_dir'), false);
  const pkg = JSON.parse(readFileSync('package.json', 'utf8'));
  assert.match(pkg.scripts.build, /publish-cloudflare-pages\.mjs$/);
  assert.equal(existsSync('scripts/publish-cloudflare-pages.mjs'), true);
});
