import type { GlobeZone } from '@/lib/tracegrid/dashboard/globe-plot';

export const signalThemes = {
  social: { label: 'Social Platforms', color: '#22d3ee', dot: 'bg-[#22d3ee]', text: 'text-[#67e8f9]', border: 'border-[#22d3ee]/50', ring: 'border-[#22d3ee]', glow: 'shadow-[0_0_12px_#22d3ee80]' },
  media: { label: 'Media Sources', color: '#60a5fa', dot: 'bg-blue-400', text: 'text-blue-300', border: 'border-blue-400/50', ring: 'border-blue-400', glow: 'shadow-[0_0_12px_#60a5fa80]' },
  official: { label: 'Official Releases', color: '#fbbf24', dot: 'bg-amber-400', text: 'text-amber-300', border: 'border-amber-400/50', ring: 'border-amber-400', glow: 'shadow-[0_0_12px_#fbbf2480]' },
  research: { label: 'Research & Analytics', color: '#a78bfa', dot: 'bg-violet-400', text: 'text-violet-300', border: 'border-violet-400/50', ring: 'border-violet-400', glow: 'shadow-[0_0_12px_#a78bfa80]' },
  other: { label: 'Other / Unclassified', color: '#94a3b8', dot: 'bg-slate-400', text: 'text-slate-300', border: 'border-slate-400/50', ring: 'border-slate-400', glow: 'shadow-[0_0_12px_#94a3b880]' },
} as const;
export const signalTheme = (group?: string) => signalThemes[group as keyof typeof signalThemes] ?? signalThemes.other;
export type DisplaySignal = { id: string; lat: number; lng: number; sourceGroup?: string; label?: string; source?: string; sourceUrl?: string; timestamp?: string; volume?: number };
export type SignalMarker = { kind: 'signal'; lat: number; lng: number; point: DisplaySignal } | { kind: 'hotspot'; lat: number; lng: number; zone: GlobeZone; point: DisplaySignal; groups: string[] };

/** Presentation annotations over existing coordinates and clusters; never re-clusters or reclassifies a source. */
export function signalMarkers(points: DisplaySignal[], zones: GlobeZone[]): SignalMarker[] {
  const byId = new Map(points.map(point => [point.id, point]));
  const markers: SignalMarker[] = points.map(point => ({ kind: 'signal', lat: point.lat, lng: point.lng, point }));
  for (const zone of zones) {
    if (zone.count < 2) continue;
    const members = zone.memberIds ? zone.memberIds.flatMap(id => byId.get(id) ? [byId.get(id)!] : []) : points.filter(point => Math.abs(point.lat - zone.lat) <= 8 && Math.abs(point.lng - zone.lng) <= 8);
    if (!members.length) continue;
    markers.push({ kind: 'hotspot', lat: zone.lat, lng: zone.lng, zone, point: members[0], groups: [...new Set(members.map(point => point.sourceGroup || 'other'))] });
  }
  return markers;
}

export function createSignalMarker(marker: SignalMarker, select: (point: DisplaySignal) => void) {
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'pointer-events-auto relative flex items-center justify-center rounded-full focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white';
  button.dataset.signalMarker = marker.kind;
  button.dataset.signalId = marker.point.id;
  const theme = signalTheme(marker.point.sourceGroup);
  if (marker.kind === 'signal') {
    button.className += ' h-5 w-5 !z-[1]';
    button.title = `${theme.label} · ${marker.point.label || marker.point.source || 'Source signal'}`;
    button.setAttribute('aria-label', `Inspect ${button.title}`);
    const pulse = document.createElement('span');
    pulse.className = `h-2.5 w-2.5 rounded-full ${theme.dot} ${theme.glow} motion-safe:animate-pulse motion-reduce:animate-none [animation-duration:2.4s]`;
    pulse.dataset.signalPulse = 'true';
    button.appendChild(pulse);
  } else {
    const mixed = marker.groups.length > 1;
    const ring = mixed ? 'border-white/80 text-white' : `${theme.ring} ${theme.text}`;
    const size = marker.zone.count >= 10 ? 'h-12 w-12' : marker.zone.count >= 5 ? 'h-10 w-10' : 'h-8 w-8';
    button.className += ` !z-[2] ${size} border-2 bg-slate-950/90 ${ring} shadow-[0_0_16px_#ffffff20]`;
    button.title = `${marker.zone.count} source signals · ${marker.groups.map(group => signalTheme(group).label).join(', ')}`;
    button.setAttribute('aria-label', `Inspect hotspot: ${button.title}`);
    const ringPulse = document.createElement('span');
    ringPulse.className = `pointer-events-none absolute -inset-1 rounded-full border ${mixed ? 'border-white/40' : theme.border} motion-safe:animate-pulse motion-reduce:animate-none [animation-duration:3s]`;
    const count = document.createElement('span');
    count.className = 'font-mono text-[11px] font-semibold';
    count.textContent = String(marker.zone.count);
    button.append(ringPulse, count);
  }
  button.addEventListener('click', event => { event.stopPropagation(); select(marker.point); });
  button.addEventListener('pointerdown', event => event.stopPropagation());
  return button;
}

/** Latest recorded signals first. Array copies keep the immutable globe snapshot intact. */
export function recentSignals(signals: DisplaySignal[]) {
  const time = (value?: string) => value && Number.isFinite(Date.parse(value)) ? Date.parse(value) : 0;
  return [...signals].sort((a, b) => time(b.timestamp) - time(a.timestamp) || a.id.localeCompare(b.id));
}
export function signalTime(value?: string) {
  return value && Number.isFinite(Date.parse(value)) ? new Date(value).toISOString().slice(0, 19).replace('T', ' ') + ' UTC' : 'Collection time unavailable';
}
