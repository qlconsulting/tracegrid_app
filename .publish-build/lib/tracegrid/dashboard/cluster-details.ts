import type { GlobeZone } from './globe-plot';
import { dashboardSourceGroups, dashboardSourceUrl } from './source-category';

type Signal = { id: string; lat: number; lng: number; volume?: number; sourceGroup?: string; source?: string; label?: string; timestamp?: string; sourceUrl?: string };

/** Use the recorded cluster membership so its links, category counts and volume describe the same points. */
export function globeClusterDetails(zone: GlobeZone, items: Signal[]) {
  const ids = zone.memberIds ? new Set(zone.memberIds) : null;
  const members = items.filter(signal => ids ? ids.has(signal.id) : Math.abs(signal.lat - zone.lat) <= 8 && Math.abs(signal.lng - zone.lng) <= 8);
  const weight = (signal: Signal) => Math.max(1, Number(signal.volume) || 1);
  const total = members.reduce((sum, signal) => sum + weight(signal), 0);
  const groups = dashboardSourceGroups.map(([key, label]) => ({
    key, label,
    percentage: total ? Math.round(members.filter(signal => (signal.sourceGroup || 'other') === key).reduce((sum, signal) => sum + weight(signal), 0) / total * 100) : 0,
  }));
  const counts = new Map<string, number>();
  const links = new Map<string, { url: string; label: string; host: string }>();
  for (const signal of members) {
    const source = signal.source || signal.label || '—';
    counts.set(source, (counts.get(source) ?? 0) + weight(signal));
    const url = dashboardSourceUrl(signal.sourceUrl);
    if (url && !links.has(url)) links.set(url, { url, label: signal.label || source, host: new URL(url).hostname });
  }
  return {
    volume: total,
    groups,
    highestFrequencySource: [...counts].sort(([, a], [, b]) => b - a)[0]?.[0] || '—',
    timestamps: [...new Set(members.map(signal => signal.timestamp).filter((value): value is string => Boolean(value && Number.isFinite(Date.parse(value)))))].sort((a, b) => Date.parse(b) - Date.parse(a)).slice(0, 3),
    links: [...links.values()],
  };
}
