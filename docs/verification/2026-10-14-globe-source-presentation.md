# Globe source presentation verification — 2026-10-14

The dashboard now presents the five existing source categories with matching marker, legend, filter-chip and feed colors: social cyan, media blue, official amber, research violet, and other gray. Marker and hotspot-ring pulsing uses CSS and stops under reduced-motion preferences; it adds no animation timer or globe rendering loop.

Hotspot annotations use existing zone coordinates, counts and member IDs. They do not recompute clusters. Ring sizes increase at 5 and 10 signals. A single-category ring uses that category's color; a mixed-category ring is white and its tooltip lists the participating categories. Clicking an annotation invokes the existing source-selection callback.

The adjacent feed reads the existing filtered map signals, orders a copy by recorded collection time, and shows the latest 50 with an explicit total. It includes safe direct source links and the existing inspect-cluster action. Narrow layouts stack the feed below the globe. Empty/disconnected sessions show no source rows. There are no additional requests, pollers, simulated arrivals or writes.

The globe's textures, atmosphere, coordinates, camera/control configuration, render-pause behavior, arcs, source classification, cluster calculation, selection resolution, dashboard projection, polling and mission execution code are unchanged. The responsive layout allocates space to the new panel.

## Verification

- 35/35 targeted tests passed: existing dashboard projection/source/cluster/run-range regressions plus presentation color, annotation membership, immutable ordering and honest timestamp fallbacks.
- Actual WebGL renderer in isolated Chromium fixtures passed at 1440px and 390px: source colors, legend, numbered hotspots, CSS pulsing/reduced motion, new arrival ordering, new cluster count, unchanged camera after arrivals, inspect-cluster links, filters, responsive rail placement, and empty-session cleanup. No runtime errors or outbound requests.
- Existing source-link browser suite passed at both widths: exact URLs, new-tab behavior, source categories, popup scroll bounds, keyboard focus trapping, stale selection cleanup, blank sessions, and recorded run ranges. That suite substitutes WebGL painting only.
- Changed application files and new TypeScript test passed ESLint. `git diff --check` passed.
- No publishing build, production mission, deployment, table/schema operation or manual GitHub synchronization was performed. Changes remain in the app workspace under the existing synchronization freeze.

Commands:

```sh
NODE_OPTIONS=--max-old-space-size=768 node --conditions=react-server --import tsx --test tests/tracegrid-globe-presentation.test.ts tests/tracegrid-dashboard.test.ts tests/tracegrid-dashboard-globe-details.test.ts
NODE_OPTIONS=--max-old-space-size=768 node tests/tracegrid-globe-presentation.browser.cjs
NODE_OPTIONS=--max-old-space-size=768 node tests/tracegrid-dashboard-globe-details.browser.cjs
```
