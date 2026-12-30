// Rebuilds data/ and vendor/ from the original sources. You only need this to
// refresh the data; the generated files are committed, so the site has no build step.
//
//   npm install        (dev tools only)
//   npm run build-data
//
// Sources
//   Cities:  GeoNames (CC BY 4.0), via github.com/lmfmaier/cities-json, which already
//            leaves out suburbs (PPLX) and abandoned places. We keep the cities15000 rule:
//            population of 15,000 or more, plus every national capital.
//   Shapes:  Natural Earth 1:10m (public domain).
import { execFileSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { buildSync } from 'esbuild';

const root = new URL('..', import.meta.url).pathname;
const cache = root + '.cache/';
for (const d of ['.cache', 'data', 'vendor/maplibre', 'vendor/fonts']) mkdirSync(root + d, { recursive: true });

async function download(url, name) {
  const file = cache + name;
  if (!existsSync(file)) {
    console.log('downloading', name);
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${url}: HTTP ${res.status}`);
    writeFileSync(file, Buffer.from(await res.arrayBuffer()));
  }
  return file;
}
const NE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/';
const admin1 = await download(NE + 'ne_10m_admin_1_states_provinces.geojson', 'admin1.json');
const marine = await download(NE + 'ne_10m_geography_marine_polys.geojson', 'marine.json');
const lakes = await download(NE + 'ne_10m_lakes.geojson', 'lakes.json');
const citiesRaw = await download(
  'https://raw.githubusercontent.com/lmfmaier/cities-json/master/cities500.json', 'cities500.json');

// ---- Cities -------------------------------------------------------------------------
const read = (f) => JSON.parse(readFileSync(f, 'utf8'));
// Natural Earth's populated places tell us the capitals, and how prominent a city is on a
// world map (rank 0 = London). Population alone would put San Jose above San Francisco.
const places = await download(NE + 'ne_10m_populated_places.geojson', 'places.json');
const known = read(places).features
  .map((f) => ({ isCapital: f.properties.ADM0CAP === 1, rank: f.properties.SCALERANK, cc: { Pristina: 'XK' }[f.properties.NAME] ?? f.properties.ISO_A2, id: +f.properties.GEONAMEID || +f.properties.GEONAMESID,
    name: { Melekeok: 'Ngerulmud' }[f.properties.NAME] ?? f.properties.NAME, lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
const all = read(citiesRaw).map((c) => ({ ...c, id: +c.id, pop: +c.pop, lat: +c.lat, lon: +c.lon }));
const fold = (s) => s.normalize('NFD').replace(/[\p{M}'’‘`-]/gu, '').toLowerCase();
const capitalIds = new Set(), prominence = new Map();
const byCountry = Map.groupBy(all, (c) => c.country);
for (const k of known) {
  const near = (byCountry.get(k.cc) ?? []).filter((c) => Math.abs(c.lat - k.lat) < 0.4 && Math.abs(c.lon - k.lon) < 0.4);
  const hit = near.filter((c) => fold(c.name) === fold(k.name)).sort((a, b) => b.pop - a.pop)[0]
    ?? near.find((c) => c.id === k.id)
    ?? near.filter((c) => fold(c.name).includes(fold(k.name).split(/[ ,]/)[0])).sort((a, b) => b.pop - a.pop)[0];
  if (hit && k.isCapital) capitalIds.add(hit.id);
  if (hit) prominence.set(hit.id, Math.max(prominence.get(hit.id) ?? 0, 5 - k.rank));
  else if (k.isCapital) console.warn('capital not matched:', k.cc, k.name);
}
const kept = all.filter((c) => c.pop >= 15000 || capitalIds.has(c.id)).sort((a, b) => b.pop - a.pop);
const regions = [];
const regionIndex = new Map();
const rows = kept.map((c) => {
  const key = c.country + '|' + (c.admin1 ?? '');
  if (!regionIndex.has(key)) { regionIndex.set(key, regions.length); regions.push([c.country, c.admin1 ?? '']); }
  return [c.name, +c.lat.toFixed(3), +c.lon.toFixed(3), c.pop, regionIndex.get(key), capitalIds.has(c.id) ? 1 : 0, Math.max(0, prominence.get(c.id) ?? 0)];
});
writeFileSync(root + 'data/cities.json', JSON.stringify({
  source: 'GeoNames (https://www.geonames.org/), CC BY 4.0. Modified: filtered, trimmed and rounded.',
  columns: ['name', 'lat', 'lon', 'population', 'region', 'capital', 'prominence'], regions, rows }));
console.log(rows.length, 'cities,', capitalIds.size, 'capitals');

// ---- Landmarks (hand-picked list in scripts/landmarks.txt) ------------------------------
const landmarks = readFileSync(root + 'scripts/landmarks.txt', 'utf8').split('\n')
  .filter((l) => l && !l.startsWith('#')).map((l) => {
    const [name, lat, lon, cc, fame, state] = l.split('|');
    return [name, +lat, +lon, cc, +fame, ...(state ? [state] : [])];
  });
writeFileSync(root + 'data/landmarks.json', JSON.stringify({ columns: ['name', 'lat', 'lon', 'country', 'fame', 'state'], rows: landmarks }));
console.log(landmarks.length, 'landmarks');

// ---- Shapes -------------------------------------------------------------------------
const shape = (...args) => execFileSync(root + 'node_modules/.bin/mapshaper', args, { stdio: 'inherit' });
// Split into single islands first, so that simplifying keeps small ones such as St Helena.
shape(admin1, '-rename-layers', 'states', '-each', 'uid = this.id', '-explode', '-filter', 'this.area > 4e5',
  '-simplify', '7%', 'keep-shapes', '-dissolve', 'uid', 'copy-fields=name,admin,iso_a2',
  '-each', 'state = name || "", country = admin, cc = iso_a2',
  '-each', 'if (/^Bay?konur/.test(country)) { state = "Baikonur"; country = "Kazakhstan"; cc = "KZ"; }',
  '-each', 'if (country == "Kosovo") cc = "XK"; if (!/^[A-Z]{2}$/.test(cc)) cc = "";',
  '-filter-fields', 'state,country,cc',
  '-dissolve', 'country', 'copy-fields=cc', '+', 'name=countries',
  '-o', root + 'data/land.topo.json', 'format=topojson', 'quantization=50000', 'target=*');
shape(marine, '-rename-layers', 'seas', '-simplify', '12%', 'keep-shapes', '-filter-fields', 'name',
  '-o', root + 'data/seas.topo.json', 'format=topojson', 'quantization=50000');
shape(lakes, '-rename-layers', 'lakes', '-filter', 'scalerank <= 4 && !!name && name != "Caspian Sea"',
  '-simplify', '15%', 'keep-shapes', '-filter-fields', 'name',
  '-o', root + 'data/lakes.topo.json', 'format=topojson', 'quantization=50000');

// ---- Vendored libraries ---------------------------------------------------------------
const nm = root + 'node_modules/';
for (const f of ['maplibre-gl.mjs', 'maplibre-gl-worker.mjs', 'maplibre-gl.css']) copyFileSync(nm + 'maplibre-gl/dist/' + f, root + 'vendor/maplibre/' + f);
copyFileSync(nm + 'maplibre-gl/LICENSE.txt', root + 'vendor/maplibre/LICENSE.txt');
for (const [pkg, f] of [['im-fell-english', 'latin-400-normal'], ['im-fell-english', 'latin-400-italic'], ['im-fell-english-sc', 'latin-400-normal']]) {
  copyFileSync(`${nm}@fontsource/${pkg}/files/${pkg}-${f}.woff2`, `${root}vendor/fonts/${pkg}-${f}.woff2`);
}
copyFileSync(nm + '@fontsource/im-fell-english/LICENSE', root + 'vendor/fonts/LICENSE');
buildSync({ bundle: true, format: 'esm', minify: true, legalComments: 'inline', outfile: root + 'vendor/wmm.js',
  banner: { js: '// World Magnetic Model 2025, bundled from the "geomagnetism" package (Apache-2.0). Valid to late 2029.' },
  stdin: { resolveDir: root, contents: `
    import Model from 'geomagnetism/lib/model.js';
    import data from 'geomagnetism/data/wmm-2025.json';
    const base = new Model(data);
    export const declination = (lat, lon, date = new Date()) => {
      // Past the model's end date, use its last valid day rather than failing.
      const t = Math.min(Math.max(+date, +base.start_date), +base.end_date);
      return base.getTimedModel(new Date(t)).point([lat, lon]).decl;
    };` } });
buildSync({ bundle: true, format: 'esm', minify: true, legalComments: 'inline', outfile: root + 'vendor/topojson.js',
  banner: { js: '// topojson-client (ISC), https://github.com/topojson/topojson-client' },
  stdin: { resolveDir: root, contents: `export { feature, mesh } from 'topojson-client';` } });
for (const f of ['data/cities.json', 'data/land.topo.json', 'data/seas.topo.json', 'data/lakes.topo.json', 'vendor/wmm.js', 'vendor/topojson.js']) console.log(f, Math.round(statSync(root + f).size / 1024) + ' KB');
