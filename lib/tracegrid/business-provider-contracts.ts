import fuse from './provider-contracts/fuse.json';
import connectsafely from './provider-contracts/connectsafely.json';
import type { ApiTool } from './provider-catalog';

/** Reviewed, bounded snapshots of the vendors' public OpenAPI request contracts. */
export function businessApiTools(providerId: string): ApiTool[] {
  if (providerId === 'fuse-api') return structuredClone(fuse) as ApiTool[];
  if (providerId === 'connectsafely-api') return structuredClone(connectsafely) as ApiTool[];
  return [];
}

export const BRIGHT_DATA_GROUPS = 'advanced_scraping,social,finance,business,research';
export const BRIGHT_DATA_TOOLS = [
  'search_engine', 'search_engine_batch', 'scrape_as_markdown', 'scrape_batch', 'scrape_as_html', 'extract', 'session_stats',
  ...['linkedin_person_profile', 'linkedin_company_profile', 'linkedin_job_listings', 'linkedin_posts', 'linkedin_people_search',
    'instagram_profiles', 'instagram_posts', 'instagram_reels', 'instagram_comments', 'facebook_posts', 'facebook_marketplace_listings',
    'facebook_company_reviews', 'facebook_events', 'tiktok_profiles', 'tiktok_posts', 'tiktok_shop', 'tiktok_comments',
    'x_posts', 'x_profile_posts', 'youtube_videos', 'youtube_profiles', 'youtube_comments', 'reddit_posts',
    'yahoo_finance_business', 'crunchbase_company', 'zoominfo_company_profile', 'google_maps_reviews', 'zillow_properties_listing',
    'github_repository_file'].map(name => `web_data_${name}`),
];
export const VALUE_ADD_VC_TOOLS = ['search_entities', 'get_company', 'get_investor', 'recent_funding', 'wire_rounds', 'search_filings', 'recent_filings', 'fund_filings', 'raise_radar', 'pulse_latest', 'pulse_search'];
export const TAVILY_TOOLS = ['tavily_search', 'tavily_extract', 'tavily_crawl', 'tavily_map', 'tavily_research'];

/** Connect Safely catalogs differ by account. Admit only plainly named LinkedIn search/detail reads. */
export function connectSafelySearchTool(name: string): boolean {
  const normalized = name.replace(/([a-z0-9])([A-Z])/g, '$1_$2').replace(/[-.:/]+/g, '_').toLowerCase();
  return /^(?:linkedin_)?(?:search_(?:people|companies|groups|geo|posts|schools|service_categories)(?:_v2)?|(?:people|companies|groups|geo|posts)_search(?:_v2)?|get_(?:company|group|person|profile|post)_details)$/.test(normalized);
}
