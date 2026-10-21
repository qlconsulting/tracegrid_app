import Link from 'next/link';
import ProgressFill from '../common/ProgressFill';
import React, { memo, useCallback, useEffect, useRef, useState } from 'react';
import GlobeViewport from './GlobeViewport';
import StaticGlobe from './StaticGlobe';
import GlobeSignalLegend from './GlobeSignalLegend';
import GlobeSignalFeed from './GlobeSignalFeed';
import { signalTheme } from '../signal-presentation';
import { holdGlobePlot } from '@/lib/tracegrid/dashboard/globe-plot';
import { globeClusterDetails } from '@/lib/tracegrid/dashboard/cluster-details';
import { dashboardSourceGroups as sourceGroups } from '@/lib/tracegrid/dashboard/source-category';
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
const emptyZones = [];
const emptyDevices = [];
function IntelligenceMap({
  signals: liveSignals = [],
  arcs: liveArcs = [],
  chatLogs,
  onChatLogsChange,
  connection = 'disconnected',
  region = '—', unmappedEvidence=0,
  revision = null,
  zones: liveZones = emptyZones,
  devicePositions = emptyDevices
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
  const [selectedPoint, setSelectedPoint] = useState(null);
  const closeExpanded = useCallback(() => {
    setIsExpanded(false);
    setSelectedPoint(null);
  }, []);
  const isLoading = connection === 'connecting';
  const activeSignals = connection === 'connected' ? liveSignals : emptyPoints;
  const devicePoints = connection === 'connected' ? devicePositions : emptyDevices;
  const activeArcs = connection === 'connected' ? liveArcs : emptyArcs;
  const displayedRegion = connection === 'connected' ? region || '—' : '—';
  const filterKey = selectedGroups.join('\0');
  const [plot, setPlot] = useState({ revision: null, filterKey: '', points: emptyPoints, zones: emptyZones, arcs: emptyArcs });
  const nextPlot = holdGlobePlot(revision, filterKey, activeSignals, liveZones, activeArcs, plot);
  if (nextPlot !== plot) setPlot(nextPlot);
  const filteredSignals = plot.points;
  const filteredArcs = plot.arcs;
  const hotZones = plot.zones;
  const toggleSourceGroup = group => {
    setSelectedGroups(current => current.includes(group) ? current.filter(item => item !== group) : [...current, group]);
    setSelectedPoint(null);
  };
  const selectedZone = selectedPoint && hotZones.find(zone => zone.memberIds
    ? zone.memberIds.includes(selectedPoint.id)
    : Math.abs(zone.lat - selectedPoint.lat) <= 8 && Math.abs(zone.lng - selectedPoint.lng) <= 8);
  const selectZone = useCallback((lat, lng, id) => {
    const exact = id && filteredSignals.find(signal => signal.id === id);
    if (exact) { setSelectedPoint({ id: exact.id, lat: exact.lat, lng: exact.lng }); return; }
    const match = filteredSignals.map(signal => ({
      signal,
      distance: Math.hypot(signal.lat - lat, signal.lng - lng)
    })).sort((a, b) => a.distance - b.distance)[0];
    if (match && match.distance <= 12) setSelectedPoint({ id: match.signal.id, lat: match.signal.lat, lng: match.signal.lng });
  }, [filteredSignals]);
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
  const plotRef = useRef(plot);
  const connectedRef = useRef(connection === 'connected');
  const selectRef = useRef(selectZone);
  useEffect(() => {
    plotRef.current = plot;
    connectedRef.current = connection === 'connected';
    selectRef.current = selectZone;
  }, [plot, connection, selectZone]);
  const paintHeat = useCallback(() => {
    const canvas = heatmapRef.current;
    const globe = globeRef.current;
    if (!canvas) return;
    const context = canvas.getContext('2d');
    const zones = plotRef.current?.zones ?? [];
    if (!globe?.getScreenCoords || !connectedRef.current || !zones.length) {
      context.clearRect(0, 0, canvas.width, canvas.height);
      return;
    }
    const width = containerRef.current?.clientWidth || 0;
    const height = containerRef.current?.clientHeight || 0;
    if (!width || !height) return;
    const pixelRatio = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(width * pixelRatio) || canvas.height !== Math.round(height * pixelRatio)) {
      canvas.width = Math.round(width * pixelRatio);
      canvas.height = Math.round(height * pixelRatio);
    }
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0);
    context.clearRect(0, 0, width, height);
    for (const zone of zones) {
      const position = globe.getScreenCoords(zone.lat, zone.lng, 0.025);
      if (!position || position.x < 0 || position.x > width || position.y < 0 || position.y > height) continue;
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
    }
  }, []);
  const pointClick = useCallback(point => selectRef.current(point.lat, point.lng, point.id), []);
  const globeClick = useCallback(coords => selectRef.current(coords.lat, coords.lng), []);
  const details = connection === 'connected' && selectedZone && globeClusterDetails(selectedZone, filteredSignals);
  return <Panel title="Global Intelligence Globe" eyebrow="RECORDED EVIDENCE LOCATIONS" className={`map-panel ${isExpanded ? 'map-panel-expanded' : ''}`} action={<div className="map-header-actions"><span className={`live-indicator ${isLoading ? 'connection-loading' : ''}`}><i /> {isLoading ? 'CONNECTING' : connection === 'connected' ? 'LIVE' : 'STREAM IDLE'}</span><button type="button" className="globe-expand-button" onClick={() => setIsExpanded(true)} aria-label="Expand map"><SafeIcon icon={FiMaximize2} /></button></div>}> <div className="px-4 pb-2.5 text-[8px] font-normal tracking-[.08em] text-[#686878] font-mono">Requested region: {displayedRegion} · Points use a place named by the source</div> <GlobeViewport expanded={isExpanded} onClose={closeExpanded}><div className={`map-signal-shell @container/globe ${isExpanded ? 'fixed inset-0 z-[100] overflow-y-auto bg-[#08080d]' : ''}`}><div className={`map-signal-layout grid grid-cols-1 @min-[850px]/globe:grid-cols-[minmax(0,1fr)_280px] ${isExpanded ? 'min-h-dvh @min-[850px]/globe:h-dvh' : ''}`}><div className="globe-stage" ref={containerRef}> {isExpanded && <div className="globe-expanded-toolbar"><span>GLOBAL INTELLIGENCE GLOBE / DETAIL INSPECTION</span><button type="button" className="globe-minimize-button" onClick={closeExpanded}><SafeIcon icon={FiX} /> Close</button></div>} <canvas ref={heatmapRef} aria-hidden="true" className="pointer-events-none absolute inset-0 z-[2] h-full w-full" /> {size.width > 0 && size.height > 0 && <StaticGlobe revision={plot.revision} filterKey={plot.filterKey} points={filteredSignals} zones={hotZones} arcs={filteredArcs} devices={devicePoints} width={size.width} height={size.height} globeRef={globeRef} onPointClick={pointClick} onGlobeClick={globeClick} onSettled={paintHeat} />} {!filteredSignals.length && !devicePoints.length && <div className="map-empty-state">{isLoading ? 'Reading mission locations...' : activeSignals.length?'No locations match these filters':'No geolocated mission evidence yet'}</div>} <GlobeSignalLegend /> <div className="source-filter-controls pointer-events-auto absolute left-3.5 top-3.5 z-[6] flex max-w-[calc(100%-28px)] flex-wrap gap-1.5"> <button type="button" onClick={() => setSelectedGroups([])} aria-pressed={!selectedGroups.length} className={`source-filter-chip ${!selectedGroups.length ? "active" : ""}`}>All Sources</button> {sourceGroups.map(([group, label]) => <button key={group} type="button" onClick={() => toggleSourceGroup(group)} aria-pressed={selectedGroups.includes(group)} className={`source-filter-chip ${selectedGroups.includes(group) ? "active" : ""}`}><span aria-hidden="true" className={`mr-1.5 inline-block h-1.5 w-1.5 rounded-full ${signalTheme(group).dot}`} />{label}</button>)}</div> <div className="globe-status"> <span className="status-orbit"><i /> {isLoading ? 'READING LOCATIONS' : activeSignals.length?'RECORDED LOCATIONS':'AWAITING LOCATIONS'}</span> <span>{filteredSignals.length} EVIDENCE POINTS{devicePoints.length ? ` · ${devicePoints.length} DEVICES` : ''}</span> </div> {details && <aside aria-label="Selected source cluster" className="globe-cluster-details max-h-[calc(100%-140px)] overflow-y-auto overscroll-contain"><div className="globe-cluster-details-header"><div><span className="globe-cluster-kicker">SELECTED TELEMETRY CLUSTER</span><strong>{selectedZone.lat.toFixed(2)}°, {selectedZone.lng.toFixed(2)}°</strong></div><button type="button" className="globe-close-button" onClick={() => setSelectedPoint(null)} aria-label="Close cluster details"><SafeIcon icon={FiX} /></button></div><div className="cluster-volume"><span>Total Signal Volume</span><strong>{details.volume.toLocaleString()}</strong><small>RECORDED COUNT</small></div><div className="cluster-breakdown"><span className="globe-cluster-kicker">CATEGORY BREAKDOWN</span>{details.groups.map(group => <div className="cluster-bar-row" key={group.key}><div><span>{group.label}</span><b>{group.percentage}%</b></div><i><ProgressFill value={group.percentage} /></i></div>)}</div><div className="cluster-detail-line"><span>Highest Frequency Source</span><strong>{details.highestFrequencySource}</strong></div><div className="cluster-detail-line"><span className="globe-cluster-kicker">REVIEW SOURCES</span>{details.links.length ? <ul className="space-y-3">{details.links.map(link => <li key={link.url}><a href={link.url} target="_blank" rel="noopener noreferrer" className="block break-words text-violet-300 underline underline-offset-4 hover:text-violet-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-violet-300"><b className="font-medium">{link.label}</b><small className="mt-1 block break-all">{link.url} ↗</small></a></li>)}</ul> : <p>No direct source link was recorded for these points.</p>}</div><div className="cluster-timestamps"><span className="globe-cluster-kicker">LAST RECORDED COLLECTION TIMES</span>{details.timestamps.map((timestamp, index) => <div key={`${timestamp}-${index}`}><i /><span>{timestamp}</span></div>)}</div></aside>} <div className="signal-alert"> <span className="alert-icon"><SafeIcon icon={FiAlertTriangle} /></span> <div> <small>Location coverage</small> <b>{unmappedEvidence ? `${unmappedEvidence} evidence records have no plottable coordinates` : 'Only recorded source coordinates appear here'}</b> </div> <Link href="/evidence" className="inline-flex items-center gap-1 text-xs"><SafeIcon icon={FiRadio} /> Evidence</Link> </div></div><GlobeSignalFeed expanded={isExpanded} signals={filteredSignals} connection={connection} filtered={Boolean(selectedGroups.length)} onSelect={pointClick}/></div></div></GlobeViewport> <MissionConductorChat messages={chatLogs} onMessagesChange={onChatLogsChange} connection={connection} /> </Panel>;
}
export default memo(IntelligenceMap);
