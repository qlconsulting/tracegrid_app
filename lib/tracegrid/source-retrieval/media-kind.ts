/**
 * Which public links are media the system reads through TubeOnAI (owner direction, 2026-10-16: TubeOnAI and AltGen are
 * the system-embedded readers for the intake sources and the Grid). A page is still read by native scraping; this only
 * names the links native scraping cannot read as text: video and podcast platforms and direct audio/video files.
 * PURE and import-free so it runs under `node --experimental-strip-types`.
 */
export type MediaSourceKind = 'youtube' | 'rumble' | 'podcast' | 'audio' | 'video';

const AUDIO = /\.(?:mp3|m4a|aac|wav|flac|ogg|oga|opus|wma)$/i;
const VIDEO = /\.(?:mp4|m4v|mov|webm|mkv|avi|mpg|mpeg)$/i;
const PODCAST_HOSTS = ['podcasts.apple.com', 'open.spotify.com', 'anchor.fm', 'soundcloud.com', 'podbean.com', 'buzzsprout.com', 'spreaker.com', 'castbox.fm', 'overcast.fm', 'pocketcasts.com', 'podcasts.google.com', 'audioboom.com', 'libsyn.com', 'simplecast.com', 'transistor.fm', 'megaphone.fm', 'acast.com'];

const host = (url: URL) => url.hostname.replace(/^www\./, '').toLowerCase();
const under = (h: string, domain: string) => h === domain || h.endsWith(`.${domain}`);

/** The media kind of a link, or null when it is an ordinary page the scraper reads. */
export function mediaSourceKind(value: string | URL): MediaSourceKind | null {
  let url: URL;
  try { url = typeof value === 'string' ? new URL(value) : value; } catch { return null; }
  if (!/^https?:$/.test(url.protocol)) return null;
  const h = host(url), path = url.pathname;
  if (under(h, 'youtube.com') || h === 'youtu.be' || under(h, 'youtube-nocookie.com')) {
    // A watch, short, live or embed link is a video; the home, channel and search pages are not.
    if (h === 'youtu.be' && path.length > 1) return 'youtube';
    if (/^\/(?:watch|shorts\/|live\/|embed\/)/.test(path) && (path !== '/watch' || url.searchParams.has('v'))) return 'youtube';
    return null;
  }
  if (under(h, 'rumble.com') && /^\/v[a-z0-9]+/i.test(path) && path !== '/') return 'rumble';
  if (PODCAST_HOSTS.some(domain => under(h, domain)) && path.length > 1) return 'podcast';
  if (AUDIO.test(path)) return 'audio';
  if (VIDEO.test(path)) return 'video';
  return null;
}

/** TubeOnAI's documented `type` for a media kind: podcasts and direct files summarize as articles of their transcript. */
export function tubeonSummaryType(kind: MediaSourceKind): 'youtube' | 'rumble' | 'article' {
  return kind === 'youtube' ? 'youtube' : kind === 'rumble' ? 'rumble' : 'article';
}

/** Image uploads the system describes through AltGen; every other file keeps local document extraction. */
export function imageMimeType(name: string): 'image/jpeg' | 'image/png' | 'image/webp' | 'image/gif' | null {
  const extension = name.split('.').at(-1)?.toLowerCase();
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  if (extension === 'webp') return 'image/webp';
  if (extension === 'gif') return 'image/gif';
  return null;
}
