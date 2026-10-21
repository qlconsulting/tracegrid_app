export const GRID_COMMANDS = [
  { id: 'USAFRICOM', name: 'Africa', query: 'Africa security diplomacy', terms: ['Africa', 'Somalia', 'Nigeria', 'Sudan', 'Kenya', 'Libya'] },
  { id: 'USCENTCOM', name: 'Central', query: 'Middle East security diplomacy', terms: ['Middle East', 'Iran', 'Iraq', 'Syria', 'Israel', 'Yemen', 'Afghanistan', 'Pakistan'] },
  { id: 'USEUCOM', name: 'Europe', query: 'Europe security diplomacy', terms: ['Europe', 'Ukraine', 'Russia', 'NATO', 'Poland', 'Germany'] },
  { id: 'USINDOPACOM', name: 'Indo-Pacific', query: 'Indo Pacific security diplomacy', terms: ['Indo-Pacific', 'China', 'Taiwan', 'Japan', 'Korea', 'Philippines', 'Australia', 'India'] },
  { id: 'USNORTHCOM', name: 'North America', query: 'North America homeland security', terms: ['United States', 'Canada', 'Mexico', 'Greenland', 'Bahamas'] },
  { id: 'USSOUTHCOM', name: 'South America & Caribbean', query: 'Latin America Caribbean security', terms: ['South America', 'Latin America', 'Caribbean', 'Venezuela', 'Colombia', 'Brazil', 'Haiti', 'Panama', 'Cuba'] },
  { id: 'USCYBERCOM', name: 'Cyber', query: 'cybersecurity cyber command', terms: ['cybersecurity', 'cyber command', 'cyberattack', 'ransomware'] },
  { id: 'USSPACECOM', name: 'Space', query: 'space command satellite security', terms: ['space command', 'space security', 'satellite'] },
  { id: 'USSOCOM', name: 'Special Operations', query: 'special operations command', terms: ['special operations', 'special forces'] },
  { id: 'USSTRATCOM', name: 'Strategic', query: 'strategic command nuclear deterrence', terms: ['strategic command', 'nuclear', 'deterrence'] },
  { id: 'USTRANSCOM', name: 'Transportation', query: 'transportation command military logistics', terms: ['transportation command', 'military logistics', 'strategic airlift'] },
] as const;
export type GridKind = 'image' | 'audio' | 'video';
export type GridArticle = { id: string; title: string; url: string; outlet: string; summary: string; publishedAt: string | null; collectedAt: string; commands: string[]; origin: 'live' | 'mission' | 'reference'; countries?: string[]; missionId?: string; missionName?: string };
export type GridAnalysis = { text: string; generatedAt: string; basis: string };
export type GridAsset = { id: string; kind: GridKind; title: string; url?: string; sourceUrl?: string; mime?: string; collectedAt: string; origin: 'mission' | 'upload' | 'link'; missionId?: string; missionName?: string; transcript?: string; notes?: string; analysis?: GridAnalysis; file?: Blob; fileName?: string };
export type GridLibrary = { assets: GridAsset[]; articles: GridArticle[]; missions: { id: string; name: string }[] };

export function gridUrl(value: unknown): string | null {
  if (typeof value !== 'string' || value.length > 2048) return null;
  try {
    const url = new URL(value), host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || url.username || url.password || url.port && url.port !== '443' || !host.includes('.') || /(^|\.)(localhost|local|internal|test|invalid|example)$/.test(host) || /^[\d.]+$/.test(host) || host.includes(':')) return null;
    if ([...url.searchParams.keys()].some(key => /token|secret|password|credential|signature|api.?key|authorization|^(key|sig|session|jwt|code)$/i.test(key))) return null;
    return url.href;
  } catch { return null; }
}
export function gridCommands(text: string): string[] {
  return GRID_COMMANDS.filter(command => [command.id, ...command.terms].some(term => new RegExp(`\\b${term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(text))).map(command => command.id);
}
export function gridMediaKind(url: string, mime = ''): GridKind | null {
  if (/^image\/(jpeg|png|webp|gif)$/.test(mime) || /\.(jpe?g|png|webp|gif)(?:[?#]|$)/i.test(url)) return 'image';
  if (/^audio\//.test(mime) || /\.(mp3|wav|m4a|ogg|flac|aac)(?:[?#]|$)/i.test(url)) return 'audio';
  if (/^video\//.test(mime) || /\.(mp4|webm|mov|m4v)(?:[?#]|$)/i.test(url)) return 'video';
  return null;
}
export const GRID_FILE_LIMIT = 100 * 1024 * 1024;
