import assert from 'node:assert/strict';
import { test } from 'node:test';
import { agentContracts } from '../lib/tracegrid/agent-contracts';
import { candidateAgentIds, MCP_REGISTRY, registryBlocked } from '../lib/tracegrid/mcp-registry';
import { PROVIDERS, directProviderAuth, keylessProvider } from '../lib/tracegrid/provider-catalog';

const requested: Record<string, string[]> = {
  'Global Affairs & Geopolitical Risk': ['World Intelligence Server', 'GovInfo Federal Repository Server', 'U.S. Census Bureau Server'],
  'Semantic Search & Open Web Intelligence': ['Exa Semantic Discovery MCP', 'Parallel Search Engine MCP', 'Perplexity Research API Bridge'],
  'Real-Time Operations & Situational Awareness': ['NewsMCP Event Cluster Engine', 'World Monitor Threat Dashboard', 'World Bank Data360 API', 'NewsAI Regional Layer', 'Crawlbase Bypass Scraper'],
  'Corporate Due Diligence & Business Registry': ['SEC EDGAR / XBRL Kit', 'Apify Business Entity Gateway', 'OpenCorporates Direct Bridge', 'Legal & Court Registry Bridge'],
  'Professional Profiling & OSINT People Search': ['Pearch.ai Sourcing Server', 'Google People Directory API', 'HeroHunt Cross-Platform Finder', 'LinkedIn Session Automation Wrapper', 'Apollo.io B2B Intelligence Database', 'Data-Broker Opt-Out Indexer'],
  'Policy Analysis & Research': ['LegisMCP Legislative Track', 'arXiv Global Paper Indexer', 'PubMed / NIH Biosecurity Index', 'Google Scholar Citation Middleware'],
  'Literary & Book Repository': ['MCP Open Library Engine', 'LibGen Academic Paper Scraper', 'OpenLibrary Metadata Streamer', 'LobeHub Bibliographic Mirror', 'BookStack Local Wiki Connector'],
  'Financial Analytics & Market Metrics': ['Mcprice Keyless Asset Pricing', 'Yahoo Finance Unofficial Wrapper', 'Alpha Vantage Technical Data API', 'Tiingo Equities & News Streams', 'Marketstack Global Indices Server', 'Equibles Unified Macro Gateway'],
  'Crime Registry & Public Safety': ['FBI Crime Data Explorer', 'cyanheads FBI NIBRS Streamer', 'ShadowBroker Open Telemetry Engine', 'Crime Life Tracker Wrapper'],
  'Information Integrity & Fact-Checking': ['CRED-1 Domain Credibility Database', 'News Fact-Checker Semantic Dissector', 'CrewAI Fact Verification Engine', 'Research Automation Zero-Key Validator', 'Simple Fact Checker Local Server', 'MCP Spec Validator Engine'],
};
const identifiers: Record<string, string> = { 'world-intel-mcp': 'world-intel-mcp', worldmonitor: 'worldmonitor', newzai: 'newzai', 'sec-edgar-xbrlkit': 'ai.robosystems/xbrlkit', 'getregdata-mcp': 'getregdata-mcp', 'pearch-mcp': 'Pearch-ai/mcp_pearch' };
const domainName = (id: string) => MCP_REGISTRY.domains.find(domain => domain.id === id)?.name;

test('every requested server is registered once under its domain, and only LibGen is blocked', () => {
  const ids = MCP_REGISTRY.servers.map(server => server.id);
  assert.equal(new Set(ids).size, ids.length);
  const requestedNames = Object.values(requested).flat();
  const added = MCP_REGISTRY.servers.filter(server => requestedNames.includes(server.name));
  assert.equal(added.length, 46);
  for (const [domain, names] of Object.entries(requested)) assert.deepEqual(added.filter(server => domainName(server.domain) === domain).map(server => server.name), names, domain);
  for (const [id, identifier] of Object.entries(identifiers)) assert.equal(MCP_REGISTRY.servers.find(server => server.id === id)?.identifier, identifier);
  assert.deepEqual(added.filter(server => server.status === 'blocked').map(server => server.id), ['libgen-mcp']);
  assert.ok(MCP_REGISTRY.servers.find(server => server.id === 'libgen-mcp')?.blockedReason);
  assert.equal(registryBlocked('libgen-mcp'), true);
  assert.deepEqual(candidateAgentIds('libgen-mcp'), []);
});

test('planned servers stay unconnectable until an administrator supplies an endpoint', () => {
  const prefixes = MCP_REGISTRY.servers.map(server => server.envPrefix);
  assert.equal(new Set(prefixes).size, prefixes.length);
  for (const server of MCP_REGISTRY.servers) {
    assert.match(server.envPrefix, /^MCP_[A-Z0-9_]+$/, server.id);
    if (server.status === 'catalog') continue;
    assert.equal(server.endpoint, undefined, server.id);
    assert.equal(server.providerId, undefined, server.id);
    assert.equal(PROVIDERS.some(provider => provider.id === server.id), false, server.id);
  }
});

test('catalog servers mirror the provider catalog exactly, so their agents do not change', () => {
  const mcp = PROVIDERS.filter(provider => provider.kind === 'mcp');
  const catalog = MCP_REGISTRY.servers.filter(server => server.status === 'catalog');
  assert.deepEqual(catalog.map(server => server.id).sort(), mcp.map(provider => provider.id).sort());
  for (const provider of mcp) {
    const server = catalog.find(item => item.id === provider.id)!;
    assert.equal(server.providerId, provider.id);
    assert.equal(server.endpoint, provider.endpoint, provider.id);
    assert.deepEqual(server.agents, provider.agentIds, provider.id);
    if (provider.allowedRemoteNames) assert.deepEqual(server.allowedTools, [...provider.allowedRemoteNames], provider.id);
    if (provider.credentialKey) assert.equal(server.auth?.env[0], provider.credentialKey, provider.id);
    const direct = directProviderAuth(provider.id);
    if (direct) assert.deepEqual([server.auth?.header, server.auth?.prefix, server.auth?.optional === true], [direct.header, direct.header === 'Authorization' ? 'Bearer ' : '', direct.optional === true], provider.id);
    assert.equal(server.public === true, keylessProvider(provider.id), provider.id);
    assert.equal(Boolean(server.auth) && server.public === true, false, provider.id);
  }
});

test('hosted requested servers connect through Teable-granted secrets or public access; the rest stay planned', () => {
  const supplied = MCP_REGISTRY.servers.filter(server => server.status === 'catalog' && Object.values(requested).flat().includes(server.name)).map(server => server.id);
  assert.deepEqual(supplied.sort(), ['apify-business-mcp', 'apollo-mcp', 'crawlbase-mcp', 'equibles-mcp', 'exa-mcp', 'fbi-cde-mcp', 'govinfo-mcp', 'legismcp', 'newsmcp', 'newzai', 'openlibrary-metadata-mcp', 'parallel-search-mcp', 'pearch-mcp', 'perplexity-mcp', 'pubmed-mcp', 'worldbank-data360-mcp', 'worldmonitor']);
  for (const id of ['herohunt-mcp', 'mcprice-mcp', 'google-people-mcp', 'alpha-vantage-mcp']) assert.equal(MCP_REGISTRY.servers.find(server => server.id === id)?.status, 'planned', id);
  assert.deepEqual(['govinfo-mcp', 'legismcp'].map(id => MCP_REGISTRY.servers.find(server => server.id === id)?.auth?.env), [['DATA_GOV_API_KEY'], ['DATA_GOV_API_KEY']]);
});

test('the registry agents are the TraceGrid agents, unchanged, and each server stays inside its domain', () => {
  assert.deepEqual(MCP_REGISTRY.agents.map(agent => [agent.id, agent.lane]), agentContracts.map(contract => [contract.id, contract.lane]));
  const agentIds = new Set(agentContracts.map(contract => contract.id));
  assert.equal(MCP_REGISTRY.domains.length, 12);
  for (const domain of MCP_REGISTRY.domains) {
    assert.ok(MCP_REGISTRY.servers.some(server => server.domain === domain.id), domain.id);
    assert.ok(domain.primaryAgents.every(id => domain.eligibleAgents.includes(id)), domain.id);
    assert.ok(domain.eligibleAgents.every(id => agentIds.has(id) && id !== MCP_REGISTRY.conductor), domain.id);
  }
  for (const server of MCP_REGISTRY.servers) {
    const domain = MCP_REGISTRY.domains.find(item => item.id === server.domain);
    assert.ok(domain, server.id);
    assert.ok(server.agents.length > 0, server.id);
    const effective = new Set(server.agents);
    for (const [heir, source] of Object.entries(MCP_REGISTRY.inheritance)) if (effective.has(source)) effective.add(heir);
    for (const id of effective) assert.ok(domain.eligibleAgents.includes(id), `${server.id} lists ${id} outside ${domain.id}`);
  }
  for (const id of agentIds) assert.ok(MCP_REGISTRY.budgets.run[id] > 0, id);
  assert.deepEqual(Object.keys(MCP_REGISTRY.budgets.intake), [MCP_REGISTRY.conductor]);
});
