// The globe: Natural Earth shapes bundled with the site, drawn by MapLibre.
// There is no tile server on purpose, so nobody else learns where you are looking.
import * as maplibregl from '../vendor/maplibre/maplibre-gl.mjs';
import { feature, mesh } from '../vendor/topojson.js';
import { CIRCUMFERENCE, R, bearing, coneHalfWidth, destination, distance, mod, wrapLon } from './geo.js';

const INK = '#33241a', RED = '#97291a', FONT = ['Fell'];
const fc = (features) => ({ type: 'FeatureCollection', features });
const pointFeature = (p, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } });

function graticule() {
  const lines = [];
  for (let lon = -180; lon < 180; lon += 30) lines.push(Array.from({ length: 35 }, (_, i) => [lon, -85 + i * 5]));
  for (let lat = -60; lat <= 60; lat += 30) lines.push(Array.from({ length: 73 }, (_, i) => [-180 + i * 5, lat]));
  return { type: 'MultiLineString', coordinates: lines };
}

// MapLibre cannot draw beyond about 85° latitude: it slides the line round the edge instead.
// So lines break there, leaving a small gap at the pole rather than a detour that is not real.
const POLAR = 85;

/** The path, with longitudes that never jump, so it crosses the date line cleanly. */
function path(start, heading, from, to) {
  const n = Math.max(2, Math.ceil((to - from) / 50)), lines = [[]];
  let prev = null;
  for (let i = 0; i <= n; i++) {
    const p = destination(start, heading, from + ((to - from) * i) / n);
    if (Math.abs(p.lat) > POLAR) {
      if (lines.at(-1).length) lines.push([]);
      prev = null;
      continue;
    }
    prev = prev === null ? p.lon : prev + wrapLon(p.lon - prev);
    lines.at(-1).push([prev, p.lat]);
  }
  return { type: 'MultiLineString', coordinates: lines.filter((l) => l.length > 1) };
}

/** The cone as a run of small tiles; one big outline would tangle at the poles and past halfway. */
function cone(start, heading, km, coneDeg) {
  const n = Math.max(4, Math.min(160, Math.ceil(km / 200)));
  const edge = (i) => {
    const d = (km * i) / n, mid = destination(start, heading, d);
    const ahead = destination(start, heading, d + 1);
    const east = wrapLon(ahead.lon - mid.lon) * Math.cos((mid.lat * Math.PI) / 180), north = ahead.lat - mid.lat;
    const onward = (Math.atan2(east, north) * 180) / Math.PI, half = coneHalfWidth(d, coneDeg);
    return [destination(mid, onward - 90, half), destination(mid, onward + 90, half)];
  };
  const polys = [];
  let [l0, r0] = edge(0);
  for (let i = 1; i <= n; i++) {
    const [l1, r1] = edge(i);
    const base = l0.lon, ring = [l0, l1, r1, r0, l0].map((p) => [base + wrapLon(p.lon - base), p.lat]);
    const lons = ring.map((c) => c[0]);
    if (Math.max(...lons) - Math.min(...lons) < 120 && ring.every((c) => Math.abs(c[1]) <= POLAR)) polys.push([ring]);
    [l0, r0] = [l1, r1];
  }
  return { type: 'MultiPolygon', coordinates: polys };
}

export async function createMap(container, { land, seas, lakes, cities }) {
  await Promise.all([document.fonts?.load('16px Fell').catch(() => {})]);
  maplibregl.setWorkerUrl(new URL('../vendor/maplibre/maplibre-gl-worker.mjs', import.meta.url).href);
  const geo = (data, extra) => ({ type: 'geojson', data, ...extra });
  const known = cities.filter((c) => c.fame >= 5.4).sort((a, b) => b.fame - a.fame);
  const label = (color, size) => ({
    layout: { 'text-font': FONT, 'text-size': size, 'text-offset': [0, 0.7], 'text-anchor': 'top', 'text-field': ['get', 'name'] },
    paint: { 'text-color': color, 'text-halo-color': '#f5ead0', 'text-halo-width': 1.5 },
  });
  container.textContent = '';
  const map = new maplibregl.Map({
    container, attributionControl: false, minZoom: -2, maxZoom: 9, zoom: 0, center: [0, 20], fadeDuration: 0,
    dragRotate: false, pitchWithRotate: false, touchPitch: false,
    style: {
      version: 8, projection: { type: 'globe' },
      sources: {
        land: geo(feature(land, land.objects.countries)),
        borders: geo(mesh(land, land.objects.countries)),
        states: geo(mesh(land, land.objects.states, (a, b) => a !== b && a.properties.country === b.properties.country)),
        lakes: geo(feature(lakes, lakes.objects.lakes)),
        grid: geo(graticule()),
        cities: geo(fc(known.map((c, i) => pointFeature(c, { name: c.name, order: i, fame: c.fame })))),
        cone: geo(fc([])), path: geo(fc([])), rest: geo(fc([])), stops: geo(fc([])), ends: geo(fc([])),
        flight: geo(fc([])), correct: geo(fc([])), marks: geo(fc([])),
      },
      layers: [
        { id: 'sea', type: 'background', paint: { 'background-color': '#a9c0ae' } },
        { id: 'grid', type: 'line', source: 'grid', paint: { 'line-color': INK, 'line-opacity': 0.18, 'line-width': 0.7 } },
        { id: 'land', type: 'fill', source: 'land', paint: { 'fill-color': '#ecdcb4' } },
        { id: 'lakes', type: 'fill', source: 'lakes', paint: { 'fill-color': '#a9c0ae' } },
        { id: 'states', type: 'line', source: 'states', minzoom: 2, paint: { 'line-color': INK, 'line-opacity': 0.35, 'line-width': 0.6, 'line-dasharray': [3, 3] } },
        { id: 'borders', type: 'line', source: 'borders', paint: { 'line-color': INK, 'line-opacity': 0.75, 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.5, 5, 1.2] } },
        { id: 'cone', type: 'fill', source: 'cone', paint: { 'fill-color': RED, 'fill-opacity': 0.2, 'fill-antialias': false } },
        // Beyond the chosen distance: the rest of the way round, dotted.
        { id: 'rest', type: 'line', source: 'rest', layout: { 'line-cap': 'round' }, paint: { 'line-color': RED, 'line-opacity': 0.65, 'line-width': 2.2, 'line-dasharray': [0, 2.5] } },
        { id: 'path', type: 'line', source: 'path', layout: { 'line-cap': 'round' }, paint: { 'line-color': RED, 'line-width': 2.2 } },
        { id: 'city-dots', type: 'circle', source: 'cities', minzoom: 1.5,
          filter: ['>=', ['get', 'fame'], ['step', ['zoom'], 8, 2.5, 7.3, 4, 6.5, 5, 0]],
          paint: { 'circle-radius': 2, 'circle-color': INK } },
        { id: 'city-names', type: 'symbol', source: 'cities', minzoom: 1.5,
          filter: ['>=', ['get', 'fame'], ['step', ['zoom'], 8, 2.5, 7.3, 4, 6.5, 5, 0]],
          layout: { ...label().layout, 'text-size': 14, 'text-offset': [0, 0.3], 'symbol-sort-key': ['get', 'order'] }, paint: label(INK).paint },
        // The places in the list. Drawn after the other cities, so their names win the space.
        { id: 'stops', type: 'circle', source: 'stops', paint: { 'circle-radius': 3.5, 'circle-color': '#f5ead0', 'circle-stroke-color': RED, 'circle-stroke-width': 1.5 } },
        { id: 'stop-names', type: 'symbol', source: 'stops', layout: { ...label().layout, 'text-size': 15, 'text-offset': [0, 0.4], 'symbol-sort-key': ['get', 'order'] }, paint: label(INK).paint },
        { id: 'ends', type: 'circle', source: 'ends', paint: {
          'circle-radius': ['match', ['get', 'end'], 'landing', 7, 5], 'circle-color': ['match', ['get', 'end'], 'landing', RED, INK],
          'circle-stroke-color': '#f5ead0', 'circle-stroke-width': 2 } },
        { id: 'end-names', type: 'symbol', source: 'ends', layout: { ...label(RED, 17).layout, 'text-allow-overlap': true, 'text-max-width': 9 }, paint: label(RED).paint },
        // The arrow game
        { id: 'correct', type: 'line', source: 'correct', paint: { 'line-color': INK, 'line-width': 2, 'line-dasharray': [3, 2] } },
        { id: 'flight', type: 'line', source: 'flight', layout: { 'line-cap': 'round' }, paint: { 'line-color': RED, 'line-width': 2.6 } },
        { id: 'marks', type: 'circle', source: 'marks', paint: {
          'circle-radius': ['match', ['get', 'mark'], 'start', 4, 7], 'circle-color': ['match', ['get', 'mark'], 'landing', RED, INK],
          'circle-stroke-color': '#f5ead0', 'circle-stroke-width': 2 } },
        { id: 'mark-names', type: 'symbol', source: 'marks', layout: { ...label(INK, 17).layout, 'text-variable-anchor': ['top', 'bottom', 'left', 'right'], 'text-radial-offset': 0.7, 'text-allow-overlap': true },
          paint: { ...label(INK).paint, 'text-color': ['match', ['get', 'mark'], 'landing', RED, INK] } },
      ],
    },
  });
  map.touchZoomRotate.disableRotation();
  map.on('error', (e) => console.error('map:', e.error ?? e));
  await map.once('load');

  let touched = 0;
  for (const t of ['dragstart', 'zoomstart']) map.on(t, (e) => { if (e.originalEvent) touched = Date.now(); });

  const empty = fc([]);
  const EXPLORE = ['cone', 'path', 'rest', 'stops', 'ends'], GAME = ['flight', 'correct', 'marks'];
  const clear = (ids) => ids.forEach((id) => map.getSource(id).setData(empty));
  const showCities = (on) => ['city-dots', 'city-names'].forEach((id) => map.setLayoutProperty(id, 'visibility', on ? 'visible' : 'none'));
  /** Look at `centre`, zoomed so that `km` of ground fills about 60% of the box. */
  const frame = (centre, km) => {
    const box = Math.min(container.clientWidth, container.clientHeight) || 300;
    const span = Math.sin(Math.min(km, CIRCUMFERENCE / 2) / (2 * R));
    const globePx = Math.max(box * 0.92, (box * 0.62) / Math.max(span, 0.004));
    const zoom = Math.log2(((globePx * Math.PI) / 512) * Math.max(0.1, Math.cos((centre.lat * Math.PI) / 180)));
    map.jumpTo({ center: [mod(centre.lon + 180, 360) - 180, Math.max(-85, Math.min(85, centre.lat))], zoom });
  };
  let flightId = 0;

  return {
    map,
    /** Move the globe between the two modes and wipe what the other one drew. */
    use(mode, slot) {
      flightId++;
      slot.append(container);
      map.resize();
      clear(mode === 'game' ? EXPLORE : GAME);
      showCities(mode !== 'game');
    },

    /** Arrow in flight, with no place names. Resolves true on landing, false if interrupted. */
    async fly({ start, heading, km }) {
      const id = ++flightId;
      clear(GAME); showCities(false); map.resize();
      const el = document.createElement('div');
      el.className = 'flying-arrow';
      el.innerHTML = `<svg viewBox="-17 -17 34 34"><path d="M0 -14L-6 2L0 -1L6 2Z" fill="${RED}" stroke="#f5ead0"/><path d="M0 -1V14M0 14L-4 17M0 14L4 17" stroke="${INK}" stroke-width="2"/></svg>`;
      const arrow = new maplibregl.Marker({ element: el, rotationAlignment: 'map', pitchAlignment: 'map' }).setLngLat([start.lon, start.lat]).addTo(map);
      const ms = 1400 + 2200 * (km / (CIRCUMFERENCE / 2));
      // Following the arrow spins the whole globe, which can make people who ask for less motion
      // feel sick. For them the globe holds still and only the arrow moves.
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (still) frame(destination(start, heading, km / 2), km);
      const landed = await new Promise((resolve) => {
        let before = null, elapsed = 0, trailAt = 0, done = false;
        const finish = (ok) => { done = true; resolve(ok); };
        const step = (now) => {
          if (done) return;
          if (id !== flightId) return finish(false);
          // Count at most a tenth of a second per frame, so a stutter cannot swallow the flight.
          elapsed += Math.min(100, now - (before ?? now));
          before = now;
          const t = Math.min(1, elapsed / ms), eased = t < 0.5 ? 2 * t * t : 1 - (2 - 2 * t) ** 2 / 2;
          const d = km * eased, at = destination(start, heading, d);
          arrow.setLngLat([at.lon, at.lat]).setRotation(bearing(at, destination(start, heading, d + 5)));
          if (!still) frame(at, CIRCUMFERENCE / 2);
          if (now - trailAt > 90 && d > 1) { trailAt = now; map.getSource('flight').setData(path(start, heading, 0, d)); }
          t < 1 ? requestAnimationFrame(step) : finish(true);
        };
        requestAnimationFrame(step);
        // Timers still run when the page cannot paint, so a round can never get stuck here.
        setTimeout(() => done || finish(id === flightId), ms * 1.5 + 1500);
      });
      arrow.remove();
      return landed;
    },

    /** After landing: the shot, the path that would have hit, and both ends of the miss. */
    reveal({ start, heading, km, target, landing: point }) {
      const right = distance(start, target), miss = distance(point, target);
      map.getSource('flight').setData(path(start, heading, 0, Math.max(km, 0.1)));
      map.getSource('correct').setData(path(start, bearing(start, target), 0, right));
      map.getSource('marks').setData(fc([pointFeature(start, { mark: 'start', name: '' }),
        pointFeature(target, { mark: 'target', name: target.name }), pointFeature(point, { mark: 'landing', name: miss > 40 ? 'Your arrow' : '' })]));
      showCities(true);
      frame(destination(point, bearing(point, target), miss / 2), Math.max(miss * 1.3, 600));
    },

    show({ start, heading, km, coneDeg, landingName, startName, stops }, { force = false } = {}) {
      const landing = destination(start, heading, km);
      map.getSource('path').setData(path(start, heading, 0, Math.max(km, 0.1)));
      map.getSource('rest').setData(km < CIRCUMFERENCE - 1 ? path(start, heading, km, CIRCUMFERENCE) : fc([]));
      map.getSource('stops').setData(fc(stops.map((p) => pointFeature(p, { name: p.name, order: -p.fame }))));
      map.getSource('cone').setData(cone(start, heading, Math.max(km, 1), coneDeg));
      map.getSource('ends').setData(fc([
        pointFeature(start, { end: 'start', name: km > 300 && km < CIRCUMFERENCE - 300 ? startName : '' }), pointFeature(landing, { end: 'landing', name: landingName })]));
      if (!force && Date.now() - touched < 8000) return; // leave the view alone while it is being explored
      // Short trips: frame the whole path. Longer ones: look straight at the landing spot.
      const whole = km < CIRCUMFERENCE * 0.3;
      const centre = whole ? destination(start, heading, km / 2) : landing;
      frame(centre, whole ? km : CIRCUMFERENCE / 2);
    },
  };
}
