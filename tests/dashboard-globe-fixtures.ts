import { dashboardFixture, dashboardNow } from './dashboard-fixtures';
import { dashboardSnapshot } from '../lib/tracegrid/dashboard/projection';

export function globeSourceFixture() {
  const fixture = dashboardFixture();
  // Base collection commonly has no governance category, as in the reported clusters.
  delete fixture.evidence.governance;
  fixture.evidence.data = { results: [
    { url: 'https://x.com/transit/status/12345', title: 'Service report in Vancouver', location: { lat: 49.28, lng: -123.12 } },
    { url: 'https://www.bbc.com/news/articles/ferry-update', title: 'Vancouver ferry update', location: { lat: 49.28, lng: -123.12 } },
    { url: 'https://www.bbc.com/news/articles/second-update', title: 'Another Vancouver ferry update', location: { lat: 49.28, lng: -123.12 } },
    { url: 'https://news.google.com/articles/saved-reference', title: 'Vancouver news roundup', location: { lat: 49.28, lng: -123.12 } },
    { url: 'https://www.state.gov/briefing', title: 'Official briefing', location: { lat: 38.9, lng: -77.04 } },
    { url: 'https://arxiv.org/abs/2601.12345', title: 'Published research', location: { lat: 52.2, lng: 0.12 } },
    { url: 'https://unknown-outlet.org/report', title: 'Source note', location: { lat: -33.8, lng: 151.2 } },
  ] };
  return fixture;
}

export function globeSourceSnapshot() {
  const fixture = globeSourceFixture();
  return { ...dashboardSnapshot(fixture.state, fixture.actor, [fixture.completion], dashboardNow), revision: 1 };
}
