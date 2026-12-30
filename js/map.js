// The globe: Natural Earth shapes bundled with the site, drawn by MapLibre.
// There is no tile server on purpose, so nobody else learns where you are looking.
import * as maplibregl from '../vendor/maplibre/maplibre-gl.mjs';
import { feature, mesh } from '../vendor/topojson.js';
import { CIRCUMFERENCE, R, coneHalfWidth, destination, mod, wrapLon } from './geo.js';

const INK = '#33241a', RED = '#97291a', FONT = ['Fell'];
const fc = (features) => ({ type: 'FeatureCollection', features });
const pointFeature = (p, properties) => ({ type: 'Feature', properties, geometry: { type: 'Point', coordinates: [p.lon, p.lat] } });

function graticule() {
  const lines = [];
  for (let lon = -180; lon < 180; lon += 30) lines.push(Array.from({ length: 35 }, (_, i) => [lon, -85 + i * 5]));
  for (let lat = -60; lat <= 60; lat += 30) lines.push(Array.from({ length: 73 }, (_, i) => [-180 + i * 5, lat]));
  return { type: 'MultiLineString', coordinates: lines };
}

/** The path as a line whose longitudes never jump, so it crosses the date line cleanly. */
function path(start, heading, from, to) {
  const n = Math.max(2, Math.ceil((to - from) / 100)), out = [];
  let prev = destination(start, heading, from).lon;
  for (let i = 0; i <= n; i++) {
    const p = destination(start, heading, from + ((to - from) * i) / n);
    prev += wrapLon(p.lon - prev);
    out.push([prev, p.lat]);
  }
  return out;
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
    if (Math.max(...lons) - Math.min(...lons) < 120) polys.push([ring]);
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
      ],
    },
  });
  map.touchZoomRotate.disableRotation();
  map.on('error', (e) => console.error('map:', e.error ?? e));
  await map.once('load');

  let touched = 0;
  for (const t of ['dragstart', 'zoomstart']) map.on(t, (e) => { if (e.originalEvent) touched = Date.now(); });

  return {
    map,
    show({ start, heading, km, coneDeg, landingName, startName, stops }, { force = false } = {}) {
      const landing = destination(start, heading, km);
      map.getSource('path').setData({ type: 'LineString', coordinates: path(start, heading, 0, Math.max(km, 0.1)) });
      map.getSource('rest').setData(km < CIRCUMFERENCE - 1 ? { type: 'LineString', coordinates: path(start, heading, km, CIRCUMFERENCE) } : fc([]));
      map.getSource('stops').setData(fc(stops.map((p) => pointFeature(p, { name: p.name, order: -p.fame }))));
      map.getSource('cone').setData(cone(start, heading, Math.max(km, 1), coneDeg));
      map.getSource('ends').setData(fc([
        pointFeature(start, { end: 'start', name: km > 300 && km < CIRCUMFERENCE - 300 ? startName : '' }), pointFeature(landing, { end: 'landing', name: landingName })]));
      if (!force && Date.now() - touched < 8000) return; // leave the view alone while it is being explored
      // Short trips: frame the whole path. Longer ones: look straight at the landing spot.
      const whole = km < CIRCUMFERENCE * 0.3;
      const centre = whole ? destination(start, heading, km / 2) : landing;
      const span = whole ? Math.sin(Math.min(km, CIRCUMFERENCE / 2) / (2 * R)) : 1;
      const box = Math.min(container.clientWidth, container.clientHeight);
      const globePx = Math.max(box * 0.92, (box * 0.62) / Math.max(span, 0.004));
      const zoom = Math.log2(((globePx * Math.PI) / 512) * Math.max(0.1, Math.cos((centre.lat * Math.PI) / 180)));
      map.jumpTo({ center: [mod(centre.lon + 180, 360) - 180, Math.max(-85, Math.min(85, centre.lat))], zoom });
    },
  };
}
