import 'server-only';
import { RuntimeFailure } from '@/lib/tracegrid/runtime/contracts';
import { socialSearchSchema, type SocialSearch, type SocialSearchResult } from './contract';
import { searchPlatform, SEARCHABLE_PLATFORMS } from './provider';

export async function searchSocialPosts(input: SocialSearch, key = process.env.SCRAPE_CREATORS_API_KEY): Promise<SocialSearchResult> {
  const request = socialSearchSchema.parse(input);
  if (!key?.trim()) throw new RuntimeFailure('not_configured', 'An administrator must add SCRAPE_CREATORS_API_KEY.', 503);
  const selected = [...new Set(request.platforms)];
  const supported = selected.filter((platform): platform is typeof SEARCHABLE_PLATFORMS[number] => SEARCHABLE_PLATFORMS.some(item => item === platform));
  const unavailable = selected.filter(platform => !supported.some(item => item === platform));
  const now = Date.now(), cutoff = now - request.timeframeDays * 86_400_000;
  const signal = AbortSignal.timeout(30_000);
  const responses = await Promise.allSettled(supported.map(platform => searchPlatform(platform, request, key, signal)));
  const collected = [], reasons: string[] = []; let omitted = 0, completed = 0;
  for (const [index, response] of responses.entries()) {
    if (response.status === 'rejected') {
      unavailable.push(supported[index]);
      const failure = response.reason;
      reasons.push(`${supported[index]}: ${failure instanceof RuntimeFailure ? failure.message : 'Search unavailable.'}`);
    } else {
      completed++;
      omitted += response.value.omitted;
      for (const post of response.value.posts) {
        const time = Date.parse(post.publishedAt!);
        if (time >= cutoff && time <= now) collected.push(post); else omitted++;
      }
    }
  }
  if (supported.length && !completed) {
    const failure = responses.find(response => response.status === 'rejected');
    if (failure?.status === 'rejected' && failure.reason instanceof RuntimeFailure) throw failure.reason;
    throw new RuntimeFailure('provider_error', 'No selected platform could be searched. Try again shortly.', 502);
  }
  const unique = [...new Map(collected.map(post => [post.url.split('?')[0] + (post.platform === 'youtube' ? `?v=${new URL(post.url).searchParams.get('v') ?? ''}` : ''), post])).values()];
  const posts = unique.sort((a, b) => Date.parse(b.publishedAt!) - Date.parse(a.publishedAt!)).slice(0, request.limit);
  const notices = [
    posts.length ? `${posts.length} public posts found in the requested time window.` : 'No dated public posts matched the requested time window.',
    `Searched ${completed} of ${selected.length} selected platforms. One result page per supported platform; coverage is not exhaustive.`,
    'Only posts with a public source URL, author, text and publication time are shown. Engagement counts describe reach, not accuracy.',
  ];
  if (omitted) notices.push(`${omitted} entries omitted because their source details were incomplete or their dates fell outside the window.`);
  if (selected.some(platform => ['x', 'telegram', 'facebook'].includes(platform))) notices.push('Keyword post search is not available here for X, Telegram or Facebook.');
  if (supported.includes('instagram') || supported.includes('linkedin')) notices.push('Instagram coverage is limited to indexed reels; LinkedIn coverage is limited to indexed public posts.');
  if (supported.includes('youtube')) notices.push('YouTube publication times are supplied by the search service and may be approximate.');
  return { posts, unavailablePlatforms: [...new Set(unavailable)], notice: [...notices, ...reasons].join(' ') };
}
