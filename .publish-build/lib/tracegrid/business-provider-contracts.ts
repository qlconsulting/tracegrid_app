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
