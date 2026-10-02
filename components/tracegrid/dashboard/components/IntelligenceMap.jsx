import Link from 'next/link';
import ProgressFill from '../common/ProgressFill';
import React, { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import GlobeViewport from './GlobeViewport';
import dynamic from 'next/dynamic';
const Globe = dynamic(() => import('./GlobeCanvas'), {
  ssr: false
});
import * as FiIcons from '../common/icons';
import SafeIcon from '../common/SafeIcon';
import Panel from './Panel';
import MissionConductorChat from './MissionConductorChat';
const {
  FiRadio,
  FiAlertTriangle,
  FiMaximize2,
  FiX
} = FiIcons;
const emptyPoints = [];
const emptyArcs = [];
const colors = {
  intercept: '#47f28f',
  web: '#a573ff',
  asset: '#ff466d'
};
const sourceGroups = [['social', 'Social Platforms'], ['media', 'Media Sources'], ['official', 'Official Releases'], ['research', 'Research & Analytics'], ['other','Other / Unclassified']];
const getSourceGroup = signal => signal.sourceGroup || 'other';
const buildHotZones = items => {
  const zones = [];
  items.forEach(signal => {
    const volume = Math.max(1, Number(signal.volume) || 1);
    const zone = zones.find(candidate => Math.abs(candidate.lat - signal.lat) <= 8 && Math.abs(candidate.lng - signal.lng) <= 8);
    if (zone) {
      const nextVolume = zone.volume + volume;
      zone.lat = (zone.lat * zone.volume + signal.lat * volume) / nextVolume;
      zone.lng = (zone.lng * zone.volume + signal.lng * volume) / nextVolume;
      zone.volume = nextVolume;
      zone.count += 1;
    } else zones.push({
      lat: signal.lat,
      lng: signal.lng,
      volume,
      count: 1,
      type: signal.type
    });
  });
  const maximum = Math.max(...zones.map(zone => zone.volume), 1);
  return zones.map(zone => ({
    ...zone,
    intensity: zone.volume / maximum
  }));
};
const getClusterDetails = (zone, items) => {
  const members = items.filter(signal => Math.abs(signal.lat - zone.lat) <= 8 && Math.abs(signal.lng - zone.lng) <= 8);
  const total = members.reduce((sum, signal) => sum + Math.max(1, Number(signal.volume) || 1), 0) || 1;
  const groups = sourceGroups.map(([key, label]) => ({
    key,
    label,
    percentage: Math.round(members.filter(signal => getSourceGroup(signal) === key).reduce((sum, signal) => sum + Math.max(1, Number(signal.volume) || 1), 0) / total * 100)
  }));
  const sourceCounts = members.reduce((counts, signal) => {
    const source = signal.source || signal.label || signal.type || '--';
    counts[source] = (counts[source] || 0) + Math.max(1, Number(signal.volume) || 1);
    return counts;
  }, {});
  const highestFrequencySource = Object.entries(sourceCounts).sort(([, a], [, b]) => b - a)[0]?.[0] || '--';
  const timestamps = members.map((signal, index) => signal.timestamp || signal.time || signal.ingestedAt || `Packet ${String(index + 1).padStart(2, '0')}`).slice(-3).reverse();
  return {
    volume: zone.volume,
    groups,
    highestFrequencySource,
    timestamps
  };
};
function IntelligenceMap({
  signals: liveSignals = [],
  arcs: liveArcs = [],
  chatLogs,
  onChatLogsChange,
  connection = 'disconnected',
  region = '—', unmappedEvidence=0
}) {
  const globeRef = useRef();
  const containerRef = useRef();
  const heatmapRef = useRef();
  const [size, setSize] = useState({
    width: 0,
    height: 0
  });
  const [selectedGroups, setSelectedGroups] = useState([]);
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedZone, setSelectedZone] = useState(null);
  const closeExpanded = useCallback(() => {
    setIsExpanded(false);
    setSelectedZone(null);
  }, []);
  const configureGlobe = useCallback(() => {
    const controls = globeRef.current?.controls();
    if (!controls) return;
    controls.enablePan = false;
    controls.enableZoom = false;
    controls.minDistance = controls.maxDistance = controls.getDistance();
    controls.autoRotate = true;
    controls.autoRotateSpeed = 0.32;
    return controls;
  }, []);
  const isLoading = connection === 'connecting';
  const activeSignals = connection === 'connected' ? liveSignals : emptyPoints;
  const activeArcs = connection === 'connected' ? liveArcs : emptyArcs;
  const displayedRegion = connection === 'connected' ? region || '—' : '—';
  const filteredSignals = useMemo(() => selectedGroups.length ? activeSignals.filter(signal => selectedGroups.includes(getSourceGroup(signal))) : activeSignals, [activeSignals, selectedGroups]);
  const filteredArcs = useMemo(() => selectedGroups.length ? activeArcs.filter(arc => selectedGroups.includes(arc.sourceGroup || 'other')) : activeArcs, [activeArcs, selectedGroups]);
  const hotZones = useMemo(() => buildHotZones(filteredSignals), [filteredSignals]);
  const toggleSourceGroup = group => {
    setSelectedGroups(current => current.includes(group) ? current.filter(item => item !== group) : [...current, group]);
    setSelectedZone(null);
  };
  const selectZone = (lat, lng) => {
    const match = hotZones.map(zone => ({
      zone,
      distance: Math.hypot(zone.lat - lat, zone.lng - lng)
    })).sort((a, b) => a.distance - b.distance)[0];
    if (match && match.distance <= 12) setSelectedZone(match.zone);
  };
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return undefined;
    const apply = (width, height) => {
      const nextWidth = Math.round(width);
      const nextHeight = Math.round(height);
      setSize(current => current.width === nextWidth && current.height === nextHeight ? current : {
        width: nextWidth,
        height: nextHeight
      });
    };
    apply(container.clientWidth, container.clientHeight);
    const observer = new ResizeObserver(([entry]) => {
      const {
        width,
        height
      } = entry.contentRect;
      apply(width, height);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, [isExpanded]);
  useEffect(() => {
    const controls = configureGlobe();
    return () => {
      if (controls) controls.autoRotate = false;
    };
  }, [configureGlobe, size.width, size.height]);
  useEffect(() => {
    const canvas = heatmapRef.current;
    const globe = globeRef.current;
    if (!canvas || !globe || connection !== 'connected' || !hotZones.length) {
      if (canvas) canvas.getContext('2d').clearRect(0, 0, canvas.width, canvas.height);
      return undefined;
    }
    let frame;
    let lastPaint = 0;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    const paint = timestamp => {
      frame = window.requestAnimationFrame(paint);
      if (timestamp - lastPaint < 33) return;
      lastPaint = timestamp;
      const width = containerRef.current?.clientWidth || 0;
      const height = containerRef.current?.clientHeight || 0;
      if (!width || !height) return;
      if (canvas.width !== width * pixelRatio || canvas.height !== height * pixelRatio) {
        canvas.width = width * pixelRatio;
        canvas.height = height * pixelRatio;
      }
      const context = canvas.getContext('2d');
      context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
      context.clearRect(0, 0, width, height);
      hotZones.forEach(zone => {
        const position = globe.getScreenCoords(zone.lat, zone.lng, 0.025);
        if (!position || position.x < 0 || position.x > width || position.y < 0 || position.y > height) return;
        const intensity = zone.intensity;
        const radius = 22 + intensity * 34;
        const color = intensity >= 0.72 ? '255,70,184' : '139,92,246';
        const alpha = 0.08 + intensity * 0.17;
        const gradient = context.createRadialGradient(position.x, position.y, 0, position.x, position.y, radius);
        gradient.addColorStop(0, `rgba(${color},${alpha})`);
        gradient.addColorStop(.42, `rgba(${color},${alpha * .42})`);
        gradient.addColorStop(1, `rgba(${color},0)`);
        context.fillStyle = gradient;
        context.beginPath();
        context.arc(position.x, position.y, radius, 0, Math.PI * 2);
        context.fill();
        context.strokeStyle = `rgba(${color},${0.18 + intensity * .24})`;
        context.lineWidth = 1;
        context.beginPath();
        context.arc(position.x, position.y, 7 + intensity * 13, 0, Math.PI * 2);
        context.stroke();
      });
    };
    frame = window.requestAnimationFrame(paint);
    return () => window.cancelAnimationFrame(frame);
  }, [connection, hotZones, size.width, size.height]);
  const details = selectedZone && getClusterDetails(selectedZone, filteredSignals);
  return <Panel title="Global Intelligence Globe" eyebrow="RECORDED EVIDENCE LOCATIONS" className={`map-panel ${isExpanded ? 'map-panel-expanded' : ''}`} action={<div className="map-header-actions"><span className={`live-indicator ${isLoading ? 'connection-loading' : ''}`}><i /> {isLoading ? 'CONNECTING' : connection === 'connected' ? 'LIVE' : 'STREAM IDLE'}</span><button type="button" className="globe-expand-button" onClick={() => setIsExpanded(true)} aria-label="Expand map"><SafeIcon icon={FiMaximize2} /></button></div>}> <div className="px-4 pb-2.5 text-[8px] font-normal tracking-[.08em] text-[#686878] font-mono">Requested region: {displayedRegion} · Points require source-reported coordinates</div> <GlobeViewport expanded={isExpanded} onClose={closeExpanded}><div className="globe-stage" ref={containerRef}> {isExpanded && <div className="globe-expanded-toolbar"><span>GLOBAL INTELLIGENCE GLOBE / DETAIL INSPECTION</span><button type="button" className="globe-minimize-button" onClick={closeExpanded}><SafeIcon icon={FiX} /> Close</button></div>} <canvas ref={heatmapRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2] h-full w-full" /> {size.width > 0 && size.height > 0 && <Globe onGlobeReady={configureGlobe} globeRef={globeRef} width={size.width} height={size.height} backgroundColor="#08080d" globeImageUrl="/tracegrid-dashboard/earth-night.jpg" bumpImageUrl="/tracegrid-dashboard/earth-topology.png" showAtmosphere atmosphereColor="#6843b8" atmosphereAltitude={0.12} pointsData={filteredSignals} pointLat="lat" pointLng="lng" pointColor={point => colors[point.type]} pointAltitude={0.018} pointRadius={0.48} pointResolution={24} pointsMerge={false} pointLabel={point => {const node=document.createElement('div');node.className='globe-tooltip';node.textContent=`${point.label} · ${point.lat.toFixed(2)}°, ${point.lng.toFixed(2)}°`;return node;}} onPointClick={point => selectZone(point.lat, point.lng)} onGlobeClick={({
        lat,
        lng
      }) => selectZone(lat, lng)} arcsData={filteredArcs} arcColor={arc => colors[arc.type]} arcAltitudeAutoScale={0.35} arcStroke={0.45} arcDashLength={0.32} arcDashGap={1.4} arcDashAnimateTime={2200} ringsData={filteredSignals} ringLat="lat" ringLng="lng" ringColor={point => colors[point.type]} ringMaxRadius={2.2} ringPropagationSpeed={0.7} ringRepeatPeriod={1650} enablePointerInteraction />} {!filteredSignals.length && <div className="map-empty-state">{isLoading ? 'Reading mission locations...' : activeSignals.length?'No locations match these filters':'No geolocated mission evidence yet'}</div>} <div className="globe-legend"> <span><i className="web" /> Source-reported evidence locations</span> </div> <div className="source-filter-controls pointer-events-auto absolute left-3.5 top-3.5 z-[6] flex max-w-[calc(100%-28px)] flex-wrap gap-1.5"> <button type="button" onClick={() => setSelectedGroups([])} aria-pressed={!selectedGroups.length} className={`source-filter-chip ${!selectedGroups.length ? "active" : ""}`}>All Sources</button> {sourceGroups.map(([group, label]) => <button key={group} type="button" onClick={() => toggleSourceGroup(group)} aria-pressed={selectedGroups.includes(group)} className={`source-filter-chip ${selectedGroups.includes(group) ? "active" : ""}`}>{label}</button>)}</div> <div className="globe-status"> <span className="status-orbit"><i /> {isLoading ? 'READING LOCATIONS' : activeSignals.length?'RECORDED LOCATIONS':'AWAITING LOCATIONS'}</span> <span>{filteredSignals.length} EVIDENCE POINTS</span> </div> {details && <aside className="globe-cluster-details"><div className="globe-cluster-details-header"><div><span className="globe-cluster-kicker">SELECTED TELEMETRY CLUSTER</span><strong>{selectedZone.lat.toFixed(2)}°, {selectedZone.lng.toFixed(2)}°</strong></div><button type="button" className="globe-close-button" onClick={() => setSelectedZone(null)} aria-label="Close cluster details"><SafeIcon icon={FiX} /></button></div><div className="cluster-volume"><span>Total Signal Volume</span><strong>{details.volume.toLocaleString()}</strong><small>RECORDED COUNT</small></div><div className="cluster-breakdown"><span className="globe-cluster-kicker">CATEGORY BREAKDOWN</span>{details.groups.map(group => <div className="cluster-bar-row" key={group.key}><div><span>{group.label}</span><b>{group.percentage}%</b></div><i><ProgressFill value={group.percentage} /></i></div>)}</div><div className="cluster-detail-line"><span>Highest Frequency Source</span><strong>{details.highestFrequencySource}</strong></div><div className="cluster-timestamps"><span className="globe-cluster-kicker">LAST RECORDED COLLECTION TIMES</span>{details.timestamps.map((timestamp, index) => <div key={`${timestamp}-${index}`}><i /><span>{timestamp}</span></div>)}</div></aside>} <div className="signal-alert"> <span className="alert-icon"><SafeIcon icon={FiAlertTriangle} /></span> <div> <small>Location coverage</small> <b>{unmappedEvidence ? `${unmappedEvidence} evidence records have no plottable coordinates` : 'Only recorded source coordinates appear here'}</b> </div> <Link href="/evidence" className="inline-flex items-center gap-1 text-xs"><SafeIcon icon={FiRadio} /> Evidence</Link> </div> </div></GlobeViewport> <MissionConductorChat messages={chatLogs} onMessagesChange={onChatLogsChange} connection={connection} /> </Panel>;
}
export default memo(IntelligenceMap);
