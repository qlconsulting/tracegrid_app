import assert from 'node:assert/strict';
import { test } from 'node:test';
import { systemEmbeddedCategory, systemEmbeddedProviderId, toolMapProviderId, systemEmbeddedRow } from '../lib/tracegrid/system-embedded-tools';

test('people sourcing is system-embedded; business registries and other categories are not', () => {
  assert.equal(systemEmbeddedCategory('PEOPLE_SOURCING'), true);
  assert.equal(systemEmbeddedCategory('CORPORATE_REGISTRY'), false, 'official registries stay available for verification/enrichment');
  assert.equal(systemEmbeddedCategory('FINANCIAL_MARKETS'), false);
  assert.equal(systemEmbeddedCategory('OPEN_WEB_INTEL'), false);
  assert.equal(systemEmbeddedCategory(undefined), false);
});

test('social providers are system-embedded by explicit id; other providers are not', () => {
  assert.equal(systemEmbeddedProviderId('scrapecreators-mcp'), true);
  assert.equal(systemEmbeddedProviderId('rtrvr-mcp'), false);
  assert.equal(systemEmbeddedProviderId('miromiro-mcp'), false);
  assert.equal(systemEmbeddedProviderId(undefined), false);
});

test('provider id is read from a row connection id, a provider key, or a registry key', () => {
  assert.equal(toolMapProviderId({ connectionId: 'provider_scrapecreators-mcp' }), 'scrapecreators-mcp');
  assert.equal(toolMapProviderId({ key: 'provider_rtrvr-mcp:cloud_scrape' }), 'rtrvr-mcp');
  assert.equal(toolMapProviderId({ key: 'registry:fbi-nibrs-mcp' }), 'fbi-nibrs-mcp');
  assert.equal(toolMapProviderId({ key: 'native:fact-check' }), undefined);
  assert.equal(toolMapProviderId({}), undefined);
});

test('a row is embedded by people category or by social provider; the gateway fixture rows are not', () => {
  assert.equal(systemEmbeddedRow({ abstractCategory: 'PEOPLE_SOURCING' }), true);
  assert.equal(systemEmbeddedRow({ connectionId: 'provider_scrapecreators-mcp', abstractCategory: 'MEDIA_EXTRACTION' }), true);
  assert.equal(systemEmbeddedRow({ abstractCategory: 'CORPORATE_REGISTRY' }), false);
  // The rows the gridlock-gateway deepEqual asserts must survive the filter.
  for (const row of [
    { key: 'provider_rtrvr-mcp:cloud_scrape', connectionId: 'provider_rtrvr-mcp', abstractCategory: 'OPEN_WEB_INTEL' },
    { key: 'provider_miromiro-mcp:extract_brand', connectionId: 'provider_miromiro-mcp', abstractCategory: 'MEDIA_EXTRACTION' },
    { key: 'provider_newsmcp:search_news', connectionId: 'provider_newsmcp', abstractCategory: 'REALTIME_MONITORING' },
    { key: 'provider_equibles-mcp:GetLatestClosingPrices', connectionId: 'provider_equibles-mcp', abstractCategory: 'FINANCIAL_MARKETS' },
  ]) assert.equal(systemEmbeddedRow(row), false, row.key);
});
