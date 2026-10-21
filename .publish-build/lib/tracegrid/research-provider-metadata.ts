import equibles from './provider-contracts/equibles-mcp.json';
import worldmonitor from './provider-contracts/worldmonitor-mcp.json';

/** Shared metadata only. Browser intake must never import runtime validators or Node modules. */
export const EQUIBLES_ENDPOINT = 'https://mcp.equibles.com/mcp';
export const EQUIBLES_PROBE = 'GetMarketStatus';
export const EQUIBLES_ACCOUNT_TOOLS = new Set(['GetMyPortfolio', 'ListWebDataFeeds', 'GetWebDataFeed']);
export const EQUIBLES_METADATA_TOOLS = new Set(['GetInvestorRelationsNews', 'GetInvestorEventSlideMetadata', 'ListInvestorEvents', 'GetUpcomingInvestorEvents', 'GetEarningsCallEvent', 'ListFilings']);
export const EQUIBLES_DERIVED_TOOLS = new Set(['GetEarningsBrief', 'GetEarningsCallToneAndThemes', 'GetIndexForecast', 'GetInstitutionCloneBacktest']);
export const EQUIBLES_BLOCKED_TOOLS = ['AddPortfolioLot', 'UpdatePortfolioLot', 'ClosePortfolioLot', 'RemovePortfolioLot', 'CreateMyPortfolio', 'DeleteMyPortfolio', 'WatchInstrument', 'UnwatchInstrument', 'ReportProblem', 'SuggestToolImprovement'];
export const EQUIBLES_TOOLS = Object.keys(equibles);
export const WORLD_MONITOR_ENDPOINT = 'https://worldmonitor.app/mcp';
export const WORLD_MONITOR_ACCOUNT_RESOURCE = 'worldmonitor://account/mcp-allowance';
export const WORLD_MONITOR_TOOLS = Object.keys(worldmonitor);
export const WORLD_MONITOR_ON_DEMAND = WORLD_MONITOR_TOOLS.filter(name => (worldmonitor as Record<string, { onDemand: boolean }>)[name].onDemand);
export const WORLD_MONITOR_DERIVED = new Set([
  'get_world_brief', 'get_country_brief', 'analyze_situation', 'generate_forecasts',
  'get_forecast_predictions', 'get_forecast_scorecard', 'classify_event', 'analyze_news_headlines',
  'extract_entities', 'simulate_infrastructure_cascade',
]);
export const WORLD_MONITOR_METADATA = new Set(['get_sources', 'describe_tool']);
