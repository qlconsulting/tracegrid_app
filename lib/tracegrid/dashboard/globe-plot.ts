export type GlobePoint = { id?: string; lat: number; lng: number; volume?: number; type?: string; sourceGroup?: string };
export type GlobeZone = { lat: number; lng: number; volume: number; count: number; type: string; intensity: number; memberIds?: string[] };
export type HeldGlobePlot<TPoint, TZone, TArc> = {
  revision: number | null;
  filterKey: string;
  points: TPoint[];
  zones: TZone[];
  arcs: TArc[];
};

/** Nearby recorded coordinates become one heat zone. The dashboard projection does this before the browser paints. */
export function clusterGlobePoints(items: GlobePoint[]): GlobeZone[] {
  if (!items.length) return [];
  const zones: Omit<GlobeZone, 'intensity'>[] = [];
  for (const signal of items) {
    const volume = Math.max(1, Number(signal.volume) || 1);
    const zone = zones.find(candidate => Math.abs(candidate.lat - signal.lat) <= 8 && Math.abs(candidate.lng - signal.lng) <= 8);
    if (zone) {
      const nextVolume = zone.volume + volume;
      zone.lat = (zone.lat * zone.volume + signal.lat * volume) / nextVolume;
      zone.lng = (zone.lng * zone.volume + signal.lng * volume) / nextVolume;
      zone.volume = nextVolume;
      zone.count += 1;
      if (signal.id) (zone.memberIds ??= []).push(signal.id);
    } else zones.push({ lat: signal.lat, lng: signal.lng, volume, count: 1, type: signal.type || 'web', ...(signal.id ? { memberIds: [signal.id] } : {}) });
  }
  const maximum = Math.max(...zones.map(zone => zone.volume), 1);
  return zones.map(zone => ({ ...zone, intensity: zone.volume / maximum }));
}

/**
 * The globe receives one coordinate array per confirmed revision.
 * The same revision keeps that array object, even if a later check builds a new list.
 */
export function holdGlobePlot<TPoint extends GlobePoint, TZone, TArc>(
  revision: number | null,
  filterKey: string,
  signals: TPoint[],
  zones: TZone[],
  arcs: TArc[],
  previous: HeldGlobePlot<TPoint, TZone, TArc> | null,
): HeldGlobePlot<TPoint, TZone, TArc> {
  if (previous && previous.revision === revision && previous.filterKey === filterKey && (revision !== null || (previous.points === signals && previous.zones === zones && previous.arcs === arcs))) return previous;
  if (!filterKey) return { revision, filterKey, points: signals, zones, arcs };
  const allowed = new Set(filterKey.split('\0'));
  const points = signals.filter(signal => allowed.has(signal.sourceGroup || 'other'));
  return { revision, filterKey, points, zones: clusterGlobePoints(points) as TZone[], arcs: arcs.filter(arc => allowed.has((arc as { sourceGroup?: string }).sourceGroup || 'other')) };
}
