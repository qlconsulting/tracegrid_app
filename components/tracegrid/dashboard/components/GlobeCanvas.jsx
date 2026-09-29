import Globe from 'react-globe.gl';

// Loaded only in the browser: the globe library needs a WebGL canvas.
export default function GlobeCanvas({ globeRef, ...props }) {
  return <div className="globe-canvas"><Globe ref={globeRef} {...props} /></div>;
}
