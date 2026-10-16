import { createSafeTransport, type SafeTransport } from '../runtime/network';
import { RuntimeFailure } from '../runtime/contracts';

/**
 * Commander-selectable Scrape Creators REST operations.
 * One shape, one call. Not imported by runSignalMonitorBase or runPublicPageInitial.
 * scrapecreators-mcp stays the third signal base provider. The five social-search paths live in scrape-creators-search.ts.
 */
export const SCRAPE_CREATORS_ORIGIN = 'https://api.scrapecreators.com';

export const SCRAPE_CREATORS_ACCOUNT_PATHS = [
  '/v1/account/credit-balance',
  '/v1/account/get-api-usage',
  '/v1/account/get-daily-usage-count',
  '/v1/account/get-most-used-routes',
] as const;

export const SCRAPE_CREATORS_AUDIENCE_PATH = '/v1/tiktok/user/audience';

/** Already implemented by lib/tracegrid/agents/scrape-creators-search.ts. Not registered again here. */
export const SCRAPE_CREATORS_SEARCH_PATHS = [
  '/v1/reddit/search',
  '/v1/youtube/search',
  '/v1/tiktok/search/keyword',
  '/v2/instagram/reels/search',
  '/v1/linkedin/search/posts',
] as const;

const CACHE_AGE = ['1d', '3d', '7d', '14d', '30d'] as const;
const TIKTOK_POSTED = ['yesterday', 'this-week', 'this-month', 'last-3-months', 'last-6-months', 'all-time'] as const;
const APPLE_TYPES = ['all', 'song', 'album', 'artist', 'playlist', 'station', 'music_video', 'radio_episode'] as const;

type Query = Record<string, string>;
type Flags = {
  downloadMedia?: boolean;
  includeReplies?: boolean;
  useAiAsFallback?: boolean;
  getAdDetails?: boolean;
  allowEstimated?: boolean;
  includeExtras?: boolean;
  trim?: boolean;
  getTranscript?: boolean;
  getBusinessHours?: boolean;
  includeGatedProfile?: boolean;
  includePlayCount?: boolean;
  originalAudio?: boolean;
};

type Spec = {
  shape: string;
  path: string;
  keys?: readonly string[];
  required?: readonly string[];
  oneOf?: readonly (readonly string[])[];
  enums?: Record<string, readonly string[]>;
  hashtag?: string;
  timeoutMs?: number;
  postIfCursorLarge?: boolean;
  terminal?: string;
  account?: boolean;
};

const spec = (shape: string, path: string, extra: Omit<Spec, 'shape' | 'path'> = {}): Spec => ({ shape, path, keys: [], ...extra });

const COMMAND: Spec[] = [
  spec('tiktok-profile', '/v1/tiktok/profile', { keys: ['handle', 'user_id'], oneOf: [['handle', 'user_id']] }),
  spec('tiktok-profile-region', '/v1/tiktok/profile/region', { keys: ['handle'], required: ['handle'] }),
  spec('tiktok-audience', SCRAPE_CREATORS_AUDIENCE_PATH, { keys: ['handle'], required: ['handle'] }),
  spec('tiktok-videos', '/v3/tiktok/profile/videos', { keys: ['handle', 'user_id', 'sort_by', 'max_cursor', 'region', 'include_pinned'], required: ['handle'], enums: { sort_by: ['latest', 'popular'] } }),
  spec('tiktok-video', '/v2/tiktok/video', { keys: ['url', 'region', 'cache_max_age'], required: ['url'], enums: { cache_max_age: CACHE_AGE } }),
  spec('tiktok-transcript', '/v1/tiktok/video/transcript', { keys: ['url', 'language'], required: ['url'] }),
  spec('tiktok-comments', '/v1/tiktok/video/comments', { keys: ['url', 'cursor'], required: ['url'] }),
  spec('tiktok-comment-replies', '/v1/tiktok/video/comment/replies', { keys: ['comment_id', 'url'], required: ['comment_id', 'url'] }),
  spec('tiktok-collection', '/v1/tiktok/collection/videos', { keys: ['url', 'cursor'], required: ['url'] }),
  spec('tiktok-user-live', '/v1/tiktok/user/live', { keys: ['handle'], required: ['handle'] }),
  spec('tiktok-live', '/v1/tiktok/live', { keys: ['room_id', 'user_id'], required: ['room_id', 'user_id'] }),
  spec('tiktok-following', '/v1/tiktok/user/following', { keys: ['handle', 'min_time'], required: ['handle'] }),
  spec('tiktok-followers', '/v1/tiktok/user/followers', { keys: ['handle', 'user_id', 'min_time'], oneOf: [['handle', 'user_id']] }),
  spec('tiktok-search-users', '/v1/tiktok/search/users', { keys: ['query', 'cursor'], required: ['query'] }),
  spec('tiktok-search-suggestions', '/v1/tiktok/search/suggestions', { keys: ['query', 'region'], required: ['query'] }),
  spec('tiktok-search-hashtag', '/v1/tiktok/search/hashtag', { keys: ['hashtag'], required: ['hashtag'], hashtag: 'hashtag' }),
  spec('tiktok-search-top', '/v1/tiktok/search/top', { keys: ['query', 'publish_time'], required: ['query'], enums: { publish_time: TIKTOK_POSTED } }),
  spec('tiktok-creators-popular', '/v1/tiktok/creators/popular', { keys: ['page', 'sortBy', 'followerCount', 'creatorCountry', 'audienceCountry'], enums: { sortBy: ['engagement', 'follower', 'avg_views'] } }),
  spec('tiktok-song', '/v1/tiktok/song', { keys: ['clipId'], required: ['clipId'] }),
  spec('tiktok-song-videos', '/v1/tiktok/song/videos', { keys: ['clipId', 'cursor'], required: ['clipId'] }),
  spec('tiktok-trending', '/v1/tiktok/get-trending-feed', { keys: ['region'], required: ['region'] }),
  spec('tiktok-shop-search', '/v1/tiktok/shop/search', { keys: ['query', 'page', 'region'], required: ['query'] }),
  spec('tiktok-shop-products', '/v1/tiktok/shop/products', { keys: ['url', 'cursor', 'sort_by'], required: ['url'], enums: { sort_by: ['top', 'new_releases'] } }),
  spec('tiktok-product', '/v1/tiktok/product', { keys: ['url'], required: ['url'] }),
  spec('tiktok-product-reviews', '/v1/tiktok/shop/product/reviews', { keys: ['url', 'product_id', 'page'], oneOf: [['url', 'product_id']] }),
  spec('tiktok-showcase', '/v1/tiktok/user/showcase', { keys: ['handle', 'cursor'], required: ['handle'] }),
  spec('tiktok-ad-search', '/v1/tiktok/ad-library/search', { keys: ['query', 'advertiser_name', 'adv_biz_ids'], oneOf: [['query', 'advertiser_name']] }),
  spec('tiktok-ad', '/v1/tiktok/ad-library/ad', { keys: ['ad_id', 'url'], oneOf: [['ad_id', 'url']] }),
  spec('instagram-profile', '/v1/instagram/profile', { keys: ['handle'], required: ['handle'] }),
  spec('instagram-post-count', '/v1/instagram/profile/post-count', { keys: ['handle'], required: ['handle'] }),
  spec('instagram-basic-profile', '/v1/instagram/basic-profile', { keys: ['userId'], required: ['userId'] }),
  spec('instagram-posts', '/v2/instagram/user/posts', { keys: ['handle', 'next_max_id'], required: ['handle'] }),
  spec('instagram-reels', '/v1/instagram/user/reels', { keys: ['user_id', 'handle', 'max_id'], oneOf: [['user_id', 'handle']] }),
  spec('instagram-tagged', '/v1/instagram/user/tagged-posts', { keys: ['user_id', 'cursor'], required: ['user_id'] }),
  spec('instagram-post', '/v1/instagram/post', { keys: ['url', 'region'], required: ['url'] }),
  spec('instagram-transcript', '/v2/instagram/media/transcript', { keys: ['url'], required: ['url'] }),
  spec('instagram-comments', '/v2/instagram/post/comments', { keys: ['url', 'cursor'], required: ['url'] }),
  spec('instagram-comment-replies', '/v1/instagram/post/comment/replies', { keys: ['url', 'comment_id'], required: ['url', 'comment_id'] }),
  spec('instagram-highlights', '/v1/instagram/user/highlights', { keys: ['user_id', 'handle'], oneOf: [['user_id', 'handle']] }),
  spec('instagram-highlight', '/v1/instagram/user/highlight/detail', { keys: ['id'], required: ['id'] }),
  spec('instagram-embed', '/v1/instagram/user/embed', { keys: ['handle'], required: ['handle'] }),
  spec('instagram-search', '/v1/instagram/search', { keys: ['query'], required: ['query'] }),
  spec('instagram-search-profiles', '/v1/instagram/search/profiles', { keys: ['query'], required: ['query'] }),
  spec('instagram-search-popular', '/v1/instagram/search/popular', { keys: ['query', 'cursor'], required: ['query'] }),
  spec('instagram-hashtag', '/v1/instagram/search/hashtag', { keys: ['hashtag', 'cursor', 'media_type'], required: ['hashtag'], hashtag: 'hashtag', enums: { media_type: ['all', 'reels'] } }),
  spec('instagram-audio-reels', '/v1/instagram/audio/reels', { keys: ['audio_id', 'cursor'], required: ['audio_id'] }),
  spec('instagram-reels-trending', '/v1/instagram/reels/trending'),
  spec('youtube-channel', '/v1/youtube/channel', { keys: ['channelId', 'handle', 'url'], oneOf: [['channelId', 'handle', 'url']] }),
  spec('youtube-channel-videos', '/v1/youtube/channel-videos', { keys: ['channelId', 'handle', 'sort', 'continuationToken'], oneOf: [['channelId', 'handle']], enums: { sort: ['latest', 'popular'] } }),
  spec('youtube-shorts', '/v1/youtube/channel/shorts', { keys: ['handle', 'channelId', 'sort'], oneOf: [['handle', 'channelId']], enums: { sort: ['newest', 'popular'] } }),
  spec('youtube-playlists', '/v1/youtube/channel/playlists', { keys: ['channelId', 'handle', 'continuationToken'], oneOf: [['channelId', 'handle']] }),
  spec('youtube-lives', '/v1/youtube/channel/lives', { keys: ['channelId', 'handle', 'continuationToken'], oneOf: [['channelId', 'handle']] }),
  spec('youtube-community-posts', '/v1/youtube/channel/community-posts', { keys: ['channelId', 'handle', 'continuationToken'], oneOf: [['channelId', 'handle']] }),
  spec('youtube-video', '/v1/youtube/video', { keys: ['url'], required: ['url'] }),
  spec('youtube-transcript', '/v1/youtube/video/transcript', { keys: ['url', 'language'], required: ['url'] }),
  spec('youtube-sponsors', '/v1/youtube/video/sponsors', { keys: ['url'], required: ['url'] }),
  spec('youtube-comments', '/v1/youtube/video/comments', { keys: ['url', 'order'], required: ['url'], enums: { order: ['top', 'newest'] } }),
  spec('youtube-comment-replies', '/v1/youtube/video/comment/replies', { keys: ['continuationToken'], required: ['continuationToken'] }),
  spec('youtube-typeahead', '/v1/youtube/search/typeahead', { keys: ['query'], required: ['query'] }),
  spec('youtube-hashtag', '/v1/youtube/search/hashtag', { keys: ['hashtag', 'type'], required: ['hashtag'], hashtag: 'hashtag', enums: { type: ['all', 'shorts'] } }),
  spec('youtube-shorts-trending', '/v1/youtube/shorts/trending'),
  spec('youtube-playlist', '/v1/youtube/playlist', { keys: ['playlist_id', 'continuationToken'], required: ['playlist_id'], terminal: 'continuationToken' }),
  spec('youtube-community-post', '/v1/youtube/community-post', { keys: ['url'], required: ['url'] }),
  spec('facebook-profile', '/v1/facebook/profile', { keys: ['url'], required: ['url'] }),
  spec('facebook-posts', '/v1/facebook/profile/posts', { keys: ['url', 'pageId'], oneOf: [['url', 'pageId']] }),
  spec('facebook-reels', '/v1/facebook/profile/reels', { keys: ['url', 'next_page_id', 'cursor'], required: ['url'] }),
  spec('facebook-photos', '/v1/facebook/profile/photos', { keys: ['url', 'next_page_id', 'cursor'], required: ['url'] }),
  spec('facebook-profile-events', '/v1/facebook/profile/events', { keys: ['url', 'cursor'], required: ['url'] }),
  spec('facebook-post', '/v1/facebook/post', { keys: ['url'], required: ['url'] }),
  spec('facebook-transcript', '/v1/facebook/post/transcript', { keys: ['url'], required: ['url'] }),
  spec('facebook-comments', '/v1/facebook/post/comments', { keys: ['url', 'feedback_id'], oneOf: [['url', 'feedback_id']] }),
  spec('facebook-comment-replies', '/v1/facebook/post/comment/replies', { keys: ['feedback_id', 'expansion_token'], required: ['feedback_id', 'expansion_token'] }),
  spec('facebook-search-videos', '/v1/facebook/search/videos', { keys: ['query', 'cursor'], required: ['query'], timeoutMs: 30000 }),
  spec('facebook-group', '/v1/facebook/group', { keys: ['url', 'group_id'], oneOf: [['url', 'group_id']] }),
  spec('facebook-group-posts', '/v1/facebook/group/posts', { keys: ['url', 'group_id', 'sort_by'], oneOf: [['url', 'group_id']], enums: { sort_by: ['TOP_POSTS', 'RECENT_ACTIVITY', 'CHRONOLOGICAL', 'CHRONOLOGICAL_LISTINGS'] } }),
  spec('facebook-marketplace-location', '/v1/facebook/marketplace/location/search', { keys: ['query'], required: ['query'] }),
  spec('facebook-marketplace-search', '/v1/facebook/marketplace/search', { keys: ['query', 'lat', 'lng', 'category_id', 'radius_km', 'sort_by', 'delivery_method', 'condition', 'date_listed', 'availability', 'cursor'], required: ['query', 'lat', 'lng'] }),
  spec('facebook-marketplace-item', '/v1/facebook/marketplace/item', { keys: ['id', 'url'], oneOf: [['id', 'url']] }),
  spec('facebook-events-search', '/v1/facebook/events/search', { keys: ['query', 'cursor'], required: ['query'] }),
  spec('facebook-events', '/v1/facebook/events', { keys: ['url', 'time'], required: ['url'], enums: { time: ['today', 'this_week', 'next_week'] } }),
  spec('facebook-event', '/v1/facebook/event/details', { keys: ['id', 'url'], oneOf: [['id', 'url']] }),
  spec('facebook-ad-companies', '/v1/facebook/adLibrary/search/companies', { keys: ['query'], required: ['query'] }),
  spec('facebook-ad-company', '/v1/facebook/adLibrary/company/ads', { keys: ['pageId', 'companyName', 'cursor'], oneOf: [['pageId', 'companyName']], postIfCursorLarge: true }),
  spec('facebook-ad-search', '/v1/facebook/adLibrary/search/ads', { keys: ['query', 'country', 'language', 'cursor'], required: ['query'], postIfCursorLarge: true }),
  spec('facebook-ad', '/v1/facebook/adLibrary/ad', { keys: ['id', 'url'], oneOf: [['id', 'url']] }),
  spec('facebook-ad-transcript', '/v1/facebook/adLibrary/ad/transcript', { keys: ['id', 'url'], oneOf: [['id', 'url']] }),
  spec('google-ad-advertisers', '/v1/google/adLibrary/advertisers/search', { keys: ['query', 'region'], required: ['query'] }),
  spec('google-company-ads', '/v1/google/company/ads', { keys: ['domain', 'advertiser_id', 'topic', 'region'], oneOf: [['domain', 'advertiser_id']] }),
  spec('google-ad', '/v1/google/ad', { keys: ['url'], required: ['url'] }),
  spec('linkedin-ads-search', '/v1/linkedin/ads/search', { keys: ['company', 'keyword', 'companyId', 'startDate', 'endDate', 'paginationToken'], oneOf: [['company', 'keyword', 'companyId']] }),
  spec('linkedin-ad', '/v1/linkedin/ad', { keys: ['url'], required: ['url'] }),
  spec('twitter-profile', '/v1/twitter/profile', { keys: ['handle'], required: ['handle'] }),
  spec('twitter-tweets', '/v1/twitter/user-tweets', { keys: ['handle'], required: ['handle'] }),
  spec('twitter-tweet', '/v1/twitter/tweet', { keys: ['url'], required: ['url'] }),
  spec('twitter-transcript', '/v1/twitter/tweet/transcript', { keys: ['url'], required: ['url'] }),
  spec('twitter-search', '/v1/twitter/search/posts', { keys: ['query', 'cursor'], required: ['query'], timeoutMs: 30000, terminal: 'cursor' }),
  spec('twitter-community', '/v1/twitter/community', { keys: ['url'], required: ['url'] }),
  spec('twitter-community-tweets', '/v1/twitter/community/tweets', { keys: ['url'], required: ['url'] }),
  spec('reddit-subreddit-details', '/v1/reddit/subreddit/details', { keys: ['subreddit', 'url'], oneOf: [['subreddit', 'url']] }),
  spec('reddit-subreddit', '/v1/reddit/subreddit', { keys: ['subreddit', 'sort', 'timeframe', 'after'], required: ['subreddit'], enums: { sort: ['best', 'hot', 'new', 'top', 'rising'] } }),
  spec('reddit-subreddit-search', '/v1/reddit/subreddit/search', { keys: ['subreddit', 'query', 'sort', 'timeframe', 'cursor'], required: ['subreddit', 'query'] }),
  spec('reddit-post', '/v1/reddit/post', { keys: ['url'], required: ['url'] }),
  spec('reddit-comments', '/v1/reddit/post/comments', { keys: ['url', 'cursor'], required: ['url'], postIfCursorLarge: true }),
  spec('reddit-transcript', '/v1/reddit/post/transcript', { keys: ['url', 'language'], required: ['url'] }),
  spec('truthsocial-profile', '/v1/truthsocial/profile', { keys: ['handle'], required: ['handle'] }),
  spec('truthsocial-posts', '/v1/truthsocial/user/posts', { keys: ['handle', 'user_id', 'next_max_id'], oneOf: [['handle', 'user_id']] }),
  spec('truthsocial-post', '/v1/truthsocial/post', { keys: ['url'], required: ['url'] }),
  spec('threads-profile', '/v1/threads/profile', { keys: ['handle'], required: ['handle'] }),
  spec('threads-posts', '/v1/threads/user/posts', { keys: ['handle'], required: ['handle'] }),
  spec('threads-post', '/v1/threads/post', { keys: ['url'], required: ['url'] }),
  spec('threads-search', '/v1/threads/search', { keys: ['query', 'start_date', 'end_date'], required: ['query'] }),
  spec('threads-search-users', '/v1/threads/search/users', { keys: ['query'], required: ['query'] }),
  spec('bluesky-profile', '/v1/bluesky/profile', { keys: ['handle'], required: ['handle'] }),
  spec('bluesky-posts', '/v1/bluesky/user/posts', { keys: ['handle', 'user_id', 'cursor'], oneOf: [['handle', 'user_id']] }),
  spec('bluesky-post', '/v1/bluesky/post', { keys: ['url'], required: ['url'] }),
  spec('pinterest-search', '/v1/pinterest/search', { keys: ['query', 'cursor'], required: ['query'] }),
  spec('pinterest-pin', '/v1/pinterest/pin', { keys: ['url'], required: ['url'] }),
  spec('pinterest-boards', '/v1/pinterest/user/boards', { keys: ['handle'], required: ['handle'] }),
  spec('pinterest-board', '/v1/pinterest/board', { keys: ['url', 'cursor'], required: ['url'] }),
  spec('rumble-search', '/v1/rumble/search', { keys: ['query', 'cursor'], required: ['query'] }),
  spec('rumble-videos', '/v1/rumble/channel/videos', { keys: ['handle', 'url'], oneOf: [['handle', 'url']] }),
  spec('rumble-video', '/v1/rumble/video', { keys: ['url'], required: ['url'] }),
  spec('rumble-transcript', '/v1/rumble/video/transcript', { keys: ['url'], required: ['url'] }),
  spec('rumble-comments', '/v1/rumble/video/comments', { keys: ['url'], required: ['url'] }),
  spec('github-user', '/v1/github/user', { keys: ['handle', 'url'], oneOf: [['handle', 'url']] }),
  spec('github-repos', '/v1/github/user/repositories', { keys: ['handle', 'url', 'type', 'sort', 'direction', 'cursor'], oneOf: [['handle', 'url']], enums: { type: ['owner', 'all', 'member'] } }),
  spec('github-pulls', '/v1/github/user/pull-requests', { keys: ['handle', 'since', 'until', 'cursor'], required: ['handle'] }),
  spec('github-activity', '/v1/github/user/activity', { keys: ['handle', 'url', 'year', 'cursor'], oneOf: [['handle', 'url']] }),
  spec('github-followers', '/v1/github/user/followers', { keys: ['handle', 'url', 'cursor'], oneOf: [['handle', 'url']] }),
  spec('github-following', '/v1/github/user/following', { keys: ['handle', 'url', 'cursor'], oneOf: [['handle', 'url']] }),
  spec('github-contributions', '/v1/github/user/contributions', { keys: ['handle', 'url', 'year'], oneOf: [['handle', 'url']] }),
  spec('github-repository', '/v1/github/repository', { keys: ['url'], required: ['url'] }),
  spec('github-trending-repos', '/v1/github/trending/repositories', { keys: ['language', 'since', 'spoken_language_code'], enums: { since: ['daily', 'weekly', 'monthly'] } }),
  spec('github-trending-developers', '/v1/github/trending/developers', { keys: ['language', 'since'], enums: { since: ['daily', 'weekly', 'monthly'] } }),
  spec('google-search', '/v1/google/search', { keys: ['query', 'region', 'date_posted', 'page'], required: ['query'] }),
  spec('twitch-profile', '/v1/twitch/profile', { keys: ['handle'], required: ['handle'] }),
  spec('twitch-videos', '/v1/twitch/user/videos', { keys: ['handle', 'filter_by', 'sort_by'], required: ['handle'], enums: { filter_by: ['HIGHLIGHT', 'ARCHIVE', 'UPLOAD'], sort_by: ['TIME', 'VIEWS'] } }),
  spec('twitch-schedule', '/v1/twitch/user/schedule', { keys: ['handle'], required: ['handle'] }),
  spec('twitch-clip', '/v1/twitch/clip', { keys: ['url'], required: ['url'] }),
  spec('twitch-clip-transcript', '/v1/twitch/clip/transcript', { keys: ['url'], required: ['url'] }),
  spec('kick-clip', '/v1/kick/clip', { keys: ['url'], required: ['url'] }),
  spec('kick-clip-transcript', '/v1/kick/clip/transcript', { keys: ['url'], required: ['url'] }),
  spec('snapchat-profile', '/v1/snapchat/profile', { keys: ['handle'], required: ['handle'] }),
  spec('snapchat-spotlight', '/v1/snapchat/spotlight', { keys: ['url'], required: ['url'] }),
  spec('snapchat-spotlight-comments', '/v1/snapchat/spotlight/comments', { keys: ['url', 'cursor'], required: ['url'] }),
  spec('telegram-channel', '/v1/telegram/channel', { keys: ['handle'], required: ['handle'] }),
  spec('telegram-posts', '/v1/telegram/channel/posts', { keys: ['handle', 'cursor'], required: ['handle'] }),
  spec('telegram-post', '/v1/telegram/post', { keys: ['url'], required: ['url'] }),
  spec('kwai-profile', '/v1/kwai/profile', { keys: ['handle', 'url'], oneOf: [['handle', 'url']] }),
  spec('kwai-posts', '/v1/kwai/user/posts', { keys: ['handle', 'url', 'cursor', 'count'], oneOf: [['handle', 'url']] }),
  spec('kwai-post', '/v1/kwai/post', { keys: ['url'], required: ['url'] }),
  spec('apple-music-artist', '/v1/apple-music/artist', { keys: ['id', 'url'], oneOf: [['id', 'url']] }),
  spec('apple-music-album', '/v1/apple-music/album', { keys: ['id', 'url'], oneOf: [['id', 'url']] }),
  spec('apple-music-track', '/v1/apple-music/track', { keys: ['id', 'url'], oneOf: [['id', 'url']] }),
  spec('apple-music-search', '/v1/apple-music/search', { keys: ['query', 'type'], required: ['query'], enums: { type: APPLE_TYPES } }),
  spec('spotify-artist', '/v1/spotify/artist', { keys: ['id', 'url'], oneOf: [['id', 'url']] }),
  spec('spotify-track', '/v1/spotify/track', { keys: ['id', 'url'], oneOf: [['id', 'url']] }),
  spec('spotify-album', '/v1/spotify/album', { keys: ['id', 'url'], oneOf: [['id', 'url']] }),
  spec('spotify-playlist', '/v1/spotify/playlist', { keys: ['id', 'url', 'cursor'], oneOf: [['id', 'url']], terminal: 'cursor' }),
  spec('spotify-search', '/v1/spotify/search', { keys: ['query', 'type'], required: ['query'] }),
  spec('spotify-podcast', '/v1/spotify/podcast', { keys: ['id', 'url'], oneOf: [['id', 'url']] }),
  spec('spotify-podcast-episodes', '/v1/spotify/podcast/episodes', { keys: ['id', 'url', 'cursor'], oneOf: [['id', 'url']], terminal: 'cursor' }),
  spec('soundcloud-artist', '/v1/soundcloud/artist', { keys: ['handle', 'url'], oneOf: [['handle', 'url']] }),
  spec('soundcloud-tracks', '/v1/soundcloud/artist/tracks', { keys: ['handle', 'url', 'cursor'], oneOf: [['handle', 'url']] }),
  spec('soundcloud-track', '/v1/soundcloud/track', { keys: ['url'], required: ['url'] }),
  spec('cosmos-profile', '/v1/cosmos/profile', { keys: ['handle'], required: ['handle'] }),
  spec('cosmos-posts', '/v1/cosmos/user/posts', { keys: ['handle', 'cursor'], required: ['handle'], terminal: 'cursor' }),
  spec('cosmos-clusters', '/v1/cosmos/user/clusters', { keys: ['handle', 'cursor'], required: ['handle'], terminal: 'cursor' }),
  spec('cosmos-post', '/v1/cosmos/post', { keys: ['url'], required: ['url'] }),
  spec('cosmos-cluster', '/v1/cosmos/cluster', { keys: ['url'], required: ['url'] }),
  spec('cosmos-cluster-posts', '/v1/cosmos/cluster/posts', { keys: ['url', 'cursor'], required: ['url'], terminal: 'cursor' }),
  spec('cosmos-search', '/v1/cosmos/search', { keys: ['query', 'cursor'], required: ['query'], terminal: 'cursor' }),
  spec('find-social-profiles', '/v1/find-social-profiles', { keys: ['platform', 'handle'], required: ['platform', 'handle'], enums: { platform: ['instagram', 'tiktok', 'youtube', 'x', 'twitter', 'facebook'] } }),
  spec('detect-age-gender', '/v1/detect-age-gender', { keys: ['url'], required: ['url'] }),
  spec('linktree', '/v1/linktree', { keys: ['url'], required: ['url'] }),
  spec('komi', '/v1/komi', { keys: ['url'], required: ['url'] }),
  spec('pillar', '/v1/pillar', { keys: ['url'], required: ['url'] }),
  spec('linkbio', '/v1/linkbio', { keys: ['url'], required: ['url'] }),
  spec('linkme', '/v1/linkme', { keys: ['url'], required: ['url'] }),
  spec('amazon-shop', '/v1/amazon/shop', { keys: ['url', 'pageToken'], required: ['url'] }),
];

const ACCOUNT: Spec[] = [
  spec('account-credit-balance', '/v1/account/credit-balance', { account: true }),
  spec('account-api-usage', '/v1/account/get-api-usage', { account: true }),
  spec('account-daily-usage', '/v1/account/get-daily-usage-count', { account: true }),
  spec('account-most-used', '/v1/account/get-most-used-routes', { account: true }),
];

export const SCRAPE_CREATORS_COMMAND_OPERATIONS = COMMAND.map(item => ({ shape: item.shape, method: 'GET' as const, path: item.path }));
export const SCRAPE_CREATORS_ACCOUNT_OPERATIONS = ACCOUNT.map(item => ({ shape: item.shape, method: 'GET' as const, path: item.path }));

const FLAG_SHAPES = {
  downloadMedia: ['tiktok-video', 'instagram-post', 'truthsocial-post'],
  includeReplies: ['instagram-comments'],
  useAiAsFallback: ['tiktok-transcript', 'twitch-clip-transcript', 'kick-clip-transcript'],
  getAdDetails: ['google-company-ads'],
  allowEstimated: ['instagram-post-count'],
  includeExtras: ['youtube-channel-videos'],
  trim: ['tiktok-videos', 'tiktok-video'],
  getTranscript: ['tiktok-video'],
  getBusinessHours: ['facebook-profile'],
  includeGatedProfile: ['facebook-profile'],
  includePlayCount: ['instagram-post'],
  originalAudio: ['youtube-transcript'],
} as const;

const GATED_PARAMS = ['download_media', 'include_replies', 'use_ai_as_fallback', 'get_ad_details', 'allow_estimated', 'includeExtras', 'trim', 'get_transcript', 'get_business_hours', 'include_gated_profile', 'include_play_count', 'original_audio'];

export type ScrapeCreatorsRequest = { shape: string; params?: Record<string, string | undefined>; flags?: Flags; accountTrail?: boolean };
export type ScrapeCreatorsTransport = (endpoint: string, allowedOrigins: readonly string[], headers: Record<string, string>, timeoutMs: number) => SafeTransport;
export type ScrapeCreatorsCall = { method: 'GET' | 'POST'; path: string; status: number; data: unknown; retry: false };
export type ScrapeCreatorsResult = { calls: ScrapeCreatorsCall[]; followCatalog: false };

function fail(message: string): never {
  throw new RuntimeFailure('invalid_arguments', message, 400);
}

function pick(params: Record<string, string | undefined>, keys: readonly string[]): Query {
  const query: Query = {};
  for (const [key, value] of Object.entries(params)) {
    const trimmed = value?.trim();
    if (!trimmed) continue;
    if (GATED_PARAMS.includes(key)) fail(`${key} is set only when the mission asks for it.`);
    if (!keys.includes(key)) fail(`Unexpected parameter ${key}.`);
    query[key] = trimmed;
  }
  return query;
}

function apply(item: Spec, params: Record<string, string | undefined>, flags: Flags): Query | 'skip' {
  const query = pick(params, item.keys ?? []);
  if (item.hashtag && query[item.hashtag]) query[item.hashtag] = query[item.hashtag].replace(/^#/, '');
  for (const key of item.required ?? []) if (!query[key]) fail(`${item.shape} needs ${key}.`);
  for (const group of item.oneOf ?? []) {
    const present = group.filter(key => query[key]);
    if (present.length !== 1) fail(`${item.shape} needs exactly one of ${group.join(', ')}.`);
  }
  for (const [key, allowed] of Object.entries(item.enums ?? {})) if (query[key] && !allowed.includes(query[key])) fail(`${key} is not an accepted value.`);
  if (item.terminal && (query[item.terminal] === 'null')) return 'skip';
  for (const [flag, shapes] of Object.entries(FLAG_SHAPES) as [keyof Flags, readonly string[]][]) {
    if (flags[flag] === undefined) continue;
    if (!shapes.includes(item.shape)) fail(`${flag} is not used on ${item.shape}.`);
  }
  if (flags.downloadMedia) query.download_media = 'true';
  if (flags.includeReplies) query.include_replies = 'true';
  if (flags.useAiAsFallback) query.use_ai_as_fallback = 'true';
  if (flags.getAdDetails) query.get_ad_details = 'true';
  if (flags.allowEstimated) query.allow_estimated = 'true';
  if (flags.includeExtras) query.includeExtras = 'true';
  if (flags.trim) query.trim = 'true';
  if (flags.getTranscript) query.get_transcript = 'true';
  if (flags.getBusinessHours) query.get_business_hours = 'true';
  if (flags.includeGatedProfile) query.include_gated_profile = 'true';
  if (flags.includePlayCount !== undefined) query.include_play_count = flags.includePlayCount ? 'true' : 'false';
  if (flags.originalAudio) query.original_audio = 'true';
  refine(item.shape, query);
  return query;
}

function integer(value: string | undefined, min: number, max: number, label: string): void {
  if (value === undefined) return;
  if (!/^\d+$/.test(value) || Number(value) < min || Number(value) > max) fail(label);
}

function day(value: string | undefined): number | undefined {
  if (!value) return undefined;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) fail('Dates are YYYY-MM-DD.');
  const [year, month, date] = value.split('-').map(Number);
  const time = Date.UTC(year, month - 1, date);
  const check = new Date(time);
  if (check.getUTCFullYear() !== year || check.getUTCMonth() !== month - 1 || check.getUTCDate() !== date) fail('Dates are YYYY-MM-DD.');
  return time;
}

function refine(shape: string, query: Query): void {
  if (shape === 'tiktok-videos' && query.max_cursor && (!query.region || !query.sort_by)) fail('Keep region and sort_by stable in a TikTok video cursor chain.');
  if (shape === 'tiktok-ad-search' && query.adv_biz_ids && !query.advertiser_name) fail('adv_biz_ids is sent only with advertiser_name. ID-only is 400.');
  if ((shape === 'facebook-reels' || shape === 'facebook-photos') && Boolean(query.cursor) !== Boolean(query.next_page_id)) fail('The next page needs both next_page_id and cursor.');
  if (shape === 'facebook-ad-search') {
    if (query.country && query.country !== 'ALL' && !/^[A-Za-z]{2}$/.test(query.country)) fail('country is one 2-letter code or ALL.');
    if (query.language && !/^[A-Za-z]{2}$/.test(query.language)) fail('language is a 2-letter code.');
  }
  if (shape === 'google-company-ads' && query.topic === 'political' && !query.region) fail('topic=political also needs region.');
  if (shape === 'google-ad') {
    let url: URL;
    try { url = new URL(query.url); } catch { fail('A Google ad url is on adstransparency.google.com.'); }
    if (url.hostname !== 'adstransparency.google.com') fail('A Google ad url is on adstransparency.google.com.');
  }
  if (shape === 'linkedin-ads-search' && (query.startDate || query.endDate)) {
    const start = day(query.startDate);
    const end = day(query.endDate);
    if (start === undefined || end === undefined) fail('Custom dates need both startDate and endDate.');
    const now = new Date();
    const yesterday = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1);
    const yearAgo = Date.UTC(now.getUTCFullYear() - 1, now.getUTCMonth(), now.getUTCDate());
    if (start < yearAgo || end > yesterday || start > end) fail('LinkedIn ad dates run from one year ago through yesterday.');
  }
  if (shape === 'twitter-search') integer(query.cursor, 1, 11, 'Twitter search cursor is 1 to 11. A null cursor stops.');
  if (shape === 'instagram-hashtag') integer(query.cursor, 1, 11, 'Instagram hashtag cursor max is 11.');
  if (shape === 'google-search') integer(query.page, 1, 11, 'Google search page 12 is 400. Pages are 1 to 11.');
  if (shape === 'reddit-comments' && query.cursor?.includes(',')) fail('Do not batch or comma-join Reddit cursors.');
  if (shape === 'reddit-transcript' && !query.language) query.language = 'en';
  if (shape === 'pinterest-boards' && (query.handle.includes('/') || query.handle.includes('://'))) fail('A Pinterest handle is the path segment only.');
  if (shape === 'find-social-profiles' && /:\/\//.test(query.handle)) fail('find-social-profiles takes a handle, not a URL.');
  if (shape === 'kwai-posts') integer(query.count, 1, 50, 'Kwai count max is 50.');
  if (shape === 'telegram-posts' && query.cursor && !/^\d+$/.test(query.cursor)) fail('A Telegram cursor is the previous numeric cursor.');
  if (shape === 'github-pulls') { day(query.since); day(query.until); }
  if (shape.startsWith('truthsocial-')) return;
}

type Step = { method: 'GET' | 'POST'; path: string; query: Query; timeoutMs: number };

function prepare(request: ScrapeCreatorsRequest): Step | 'skip' {
  const item = [...COMMAND, ...ACCOUNT].find(entry => entry.shape === request.shape);
  if (!item) fail('That Scrape Creators shape is not registered.');
  if (item.account && !request.accountTrail) fail('Account routes are not called during a mission.');
  if ((SCRAPE_CREATORS_ACCOUNT_PATHS as readonly string[]).includes(item.path) && !request.accountTrail) fail('Account routes are not called during a mission.');
  const built = apply(item, request.params ?? {}, request.flags ?? {});
  if (built === 'skip') return 'skip';
  const large = (built.cursor?.length ?? 0) > 1200;
  const method = item.postIfCursorLarge && large ? 'POST' : 'GET';
  return { method, path: item.path, query: built, timeoutMs: item.shape === 'instagram-comments' && request.flags?.includeReplies ? 35000 : item.timeoutMs ?? 20000 };
}

/** One commander-selected call. Account routes and audience stay off unless that shape is the ask. */
export async function runScrapeCreatorsOperation(request: ScrapeCreatorsRequest, apiKey: string, transport?: ScrapeCreatorsTransport): Promise<ScrapeCreatorsResult> {
  const key = apiKey.trim();
  if (!key || /[\r\n]/.test(key)) throw new RuntimeFailure('authentication_required', 'The Scrape Creators credential is not available in this app runtime.', 401);
  const step = prepare(request);
  if (step === 'skip') return { calls: [], followCatalog: false };
  if ((SCRAPE_CREATORS_ACCOUNT_PATHS as readonly string[]).includes(step.path) && !request.accountTrail) fail('Account routes are not called during a mission.');
  const params = new URLSearchParams(step.method === 'GET' ? step.query : {});
  const address = `${SCRAPE_CREATORS_ORIGIN}${step.path}${[...params.keys()].length ? `?${params}` : ''}`;
  if (address.includes(key) || Object.values(step.query).some(value => value.includes(key))) fail('The Scrape Creators key cannot appear in the request URL.');
  const network = (transport ?? ((endpoint, origins, headers, timeoutMs) => createSafeTransport(endpoint, origins, headers, timeoutMs)))(SCRAPE_CREATORS_ORIGIN, [SCRAPE_CREATORS_ORIGIN], { 'x-api-key': key }, step.timeoutMs);
  try {
    const headers: Record<string, string> = { Accept: 'application/json' };
    if (step.method === 'POST') headers['Content-Type'] = 'application/json';
    const response = await network.fetch(address, { method: step.method, headers, ...(step.method === 'POST' ? { body: JSON.stringify(step.query) } : {}) });
    const data = await response.json().catch(() => null);
    return { calls: [{ method: step.method, path: step.path, status: response.status, data, retry: false }], followCatalog: false };
  } finally {
    await network.close();
  }
}
