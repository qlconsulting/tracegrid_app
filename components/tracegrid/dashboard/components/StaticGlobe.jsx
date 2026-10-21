import { memo, useCallback, useEffect, useMemo } from 'react';
import GlobeCanvas from './GlobeCanvas';
import { createSignalMarker, signalMarkers, signalTheme } from '../signal-presentation';
const colors = {
  intercept: '#47f28f',
  web: '#a573ff',
  asset: '#ff466d'
};
const pointColor = point => signalTheme(point.sourceGroup).color;
const pointLabel = point => {
  const node = document.createElement('div');
  node.className = 'globe-tooltip';
  node.textContent = `${point.label} · ${point.lat.toFixed(2)}°, ${point.lng.toFixed(2)}°`;
  return node;
};
const arcColor = arc => colors[arc.type] || colors.web;

/** One WebGL scene. It draws again only when the confirmed revision, the source filter, or the stage size changes. */
const ringColor = () => '#47f28f';
function StaticGlobe({ revision, filterKey, points, zones, arcs, devices = [], width, height, globeRef, onPointClick, onGlobeClick, onSettled }) {
  const markers = useMemo(() => signalMarkers(points, zones), [points, zones]);
  const markerElement = useCallback(marker => createSignalMarker(marker, onPointClick), [onPointClick]);
  useEffect(() => {
    const globe = globeRef.current;
    if (!globe?.pauseAnimation) return undefined;
    globe.resumeAnimation();
    const controls = globe.controls?.();
    if (controls) {
      controls.autoRotate = false;
      controls.enablePan = false;
      controls.enableZoom = false;
      if (controls.getDistance) controls.minDistance = controls.maxDistance = controls.getDistance();
    }
    const frame = requestAnimationFrame(() => onSettled());
    const timer = setTimeout(() => {
      onSettled();
      globe.pauseAnimation();
    }, 1200);
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(timer);
    };
  }, [revision, filterKey, width, height, globeRef, onSettled]);
  const poke = useCallback(() => {
    const globe = globeRef.current;
    if (!globe?.resumeAnimation) return;
    globe.resumeAnimation();
    requestAnimationFrame(() => globe.pauseAnimation());
  }, [globeRef]);
  return <div className="contents" onPointerDown={poke} onPointerMove={poke}><GlobeCanvas onGlobeReady={onSettled} globeRef={globeRef} width={width} height={height} backgroundColor="#08080d" globeImageUrl="/tracegrid-dashboard/earth-night.jpg" bumpImageUrl="/tracegrid-dashboard/earth-topology.png" showAtmosphere atmosphereColor="#6843b8" atmosphereAltitude={0.12} pointsData={points} ringsData={devices} ringLat="lat" ringLng="lng" ringColor={ringColor} ringAltitude={0.02} ringMaxRadius={1.6} ringPropagationSpeed={0} ringRepeatPeriod={0} htmlElementsData={markers} htmlLat="lat" htmlLng="lng" htmlAltitude={0.025} htmlElement={markerElement} htmlTransitionDuration={0} pointLat="lat" pointLng="lng" pointColor={pointColor} pointAltitude={0.018} pointRadius={0.48} pointResolution={12} pointsMerge pointsTransitionDuration={0} pointLabel={pointLabel} onPointClick={onPointClick} onGlobeClick={onGlobeClick} arcsData={arcs} arcColor={arcColor} arcAltitudeAutoScale={0.35} arcStroke={0.45} arcDashLength={0} arcDashGap={0} arcDashAnimateTime={0} enablePointerInteraction /></div>;
}
export default memo(StaticGlobe, (previous, next) => previous.revision === next.revision && previous.filterKey === next.filterKey && previous.width === next.width && previous.height === next.height && previous.points === next.points && previous.zones === next.zones && previous.arcs === next.arcs && previous.devices === next.devices);
