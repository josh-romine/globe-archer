// What lies along a line, and what is at a point. Pure logic: no DOM, no network.
import { feature } from '../vendor/topojson.js';
import { angleDiff, bearing, distance, isOnLine, relativeToLine } from './geo.js';

const COMPASS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
export const compassWord = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 45) % 8];

export function buildPlaces(cityData, landmarkData) {
  const cities = cityData.rows.map(([name, lat, lon, pop, region, capital, prominence]) => {
    const [cc, state] = cityData.regions[region];
    return { kind: 'city', name, lat, lon, pop, cc, state, capital: !!capital,
      // Population gives about 4 (15,000 people) to 7.4 (Shanghai). Being a capital, or
      // prominent on world maps (0 to 5), adds to that.
      fame: Math.log10(Math.max(pop, 1000)) + (capital ? 0.5 : 0) + 0.3 * prominence };
  });
  const landmarks = landmarkData.rows.map(([name, lat, lon, cc, tier, state]) => (
    { kind: 'landmark', state, name, lat, lon, cc: cc === '-' ? '' : cc, fame: 4.6 + tier * 0.7 }));
  return { cities, landmarks };
}

/**
 * The places worth naming along the line, nearest first.
 * "Nearest" and "most notable" pull in different directions, so: rank by fame (less a
 * little for being off to one side), drop anything overshadowed by a more notable place
 * at about the same distance, keep the best `limit`, then sort those by distance.
 */
export function placesOnLine({ cities, landmarks }, start, heading, coneDeg, limit = 14) {
  const pick = (list, max) => {
    const found = [];
    for (const p of list) {
      const rel = relativeToLine(start, heading, p);
      if (!isOnLine(rel, coneDeg)) continue;
      const offAxis = Math.min(1, rel.off / coneDeg);
      found.push({ place: p, ...rel, score: p.fame - 0.6 * offAxis });
    }
    found.sort((a, b) => b.score - a.score);
    const chosen = [];
    for (const f of found) {
      const gap = Math.max(40, Math.min(500, f.along * 0.07));
      if (chosen.every((c) => Math.abs(c.along - f.along) > gap)) chosen.push(f);
      if (chosen.length === max) break;
    }
    return { total: found.length, chosen };
  };
  const c = pick(cities, Math.ceil(limit * 0.65));
  const l = pick(landmarks, limit - Math.ceil(limit * 0.65));
  return {
    places: [...c.chosen, ...l.chosen].sort((a, b) => a.along - b.along),
    total: c.total + l.total,
  };
}

export function nearestCity(cities, point) {
  let best = null, bestKm = Infinity;
  for (const c of cities) {
    // One degree of latitude is 111 km, so skip the trigonometry when it cannot win.
    if (Math.abs(c.lat - point.lat) * 111 > bestKm) continue;
    const km = distance(point, c);
    if (km < bestKm) { best = c; bestKm = km; }
  }
  return best && { city: best, km: bestKm, direction: compassWord(bearing(best, point)) };
}

// ---- Which state, country, lake or sea contains a point --------------------------------
function ringContains(ring, x, y) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

function indexLayer(topology, name) {
  const parts = [];
  for (const f of feature(topology, topology.objects[name]).features) {
    if (!f.geometry) continue;
    const polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
    for (const rings of polys) {
      let w = 180, e = -180, s = 90, n = -90;
      for (const [x, y] of rings[0]) { w = Math.min(w, x); e = Math.max(e, x); s = Math.min(s, y); n = Math.max(n, y); }
      parts.push({ props: f.properties, rings, w, e, s, n, size: (e - w) * (n - s) });
    }
  }
  return parts.sort((a, b) => a.size - b.size); // smallest first, so a bay beats its ocean
}

const findIn = (parts, { lat, lon }) => parts.find((p) =>
  lon >= p.w && lon <= p.e && lat >= p.s && lat <= p.n &&
  ringContains(p.rings[0], lon, lat) && !p.rings.slice(1).some((r) => ringContains(r, lon, lat)))?.props;

function nearestPart(parts, point) {
  let best = null, bestSq = Infinity;
  const squash = Math.cos((point.lat * Math.PI) / 180);
  for (const p of parts) for (const [x, y] of p.rings[0]) {
    const dx = angleDiff(x, point.lon) * squash, dy = y - point.lat, sq = dx * dx + dy * dy;
    if (sq < bestSq) { bestSq = sq; best = p; }
  }
  return best?.props;
}

const titleCase = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : s);
const NEEDS_THE = /ocean|\bsea\b|gulf|\bbay\b|strait|channel|passage|sound|bight|united|netherlands|bahamas|philippines|republic|islands/i;

export function buildGazetteer(land, seas, lakes) {
  const states = indexLayer(land, 'states');
  const water = indexLayer(seas, 'seas');
  const lake = indexLayer(lakes, 'lakes');
  return {
    /** { kind: 'land'|'lake'|'sea', title, country, cc } */
    locate(point) {
      const l = findIn(lake, point);
      const s = findIn(states, point);
      if (l) return { kind: 'lake', title: l.name, country: s?.country ?? '', cc: s?.cc ?? '' };
      if (s) {
        const state = s.state && s.state !== s.country ? s.state : '';
        return { kind: 'land', title: state ? `${state}, ${s.country}` : s.country, state, country: s.country, cc: s.cc };
      }
      // Simplified coastlines leave slivers that belong to neither layer: use the closest sea.
      const w = findIn(water, point) ?? nearestPart(water, point);
      return { kind: 'sea', title: titleCase(w.name), country: '', cc: '' };
    },
  };
}
/** "the Pacific Ocean" but "Colorado". */
export const withArticle = (t) => (NEEDS_THE.test(t.split(', ')[0]) && !/^the /i.test(t) ? `the ${t}` : t);

export const regionNames = new Intl.DisplayNames(['en'], { type: 'region' });
export const countryName = (cc) => { try { return cc ? regionNames.of(cc) : ''; } catch { return ''; } };

/** "Landmark in Arizona, United States", or "Landmark in the Coral Sea" for one in the water. */
export function landmarkLabel(gazetteer, landmark) {
  const spot = gazetteer.locate(landmark);
  if (!landmark.cc) return `Landmark in ${withArticle(landmark.state ?? spot.title)}`;
  const country = countryName(landmark.cc);
  // Trust the map's state only when it agrees about the country (tiny islands can be missed).
  const mapped = spot.cc === landmark.cc && spot.state !== country ? spot.state : '';
  const state = landmark.state === '-' ? '' : landmark.state ?? mapped;
  return `Landmark in ${state ? `${state}, ${country}` : withArticle(country)}`;
}
