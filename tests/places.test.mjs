import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { CIRCUMFERENCE, KM_PER_MILE, destination } from '../js/geo.js';
import { buildGazetteer, buildPlaces, landmarkLabel, nearestCity, placesOnLine } from '../js/places.js';

const load = (f) => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));
const places = buildPlaces(load('cities.json'), load('landmarks.json'));
const gaz = buildGazetteer(load('land.topo.json'), load('seas.topo.json'), load('lakes.topo.json'));
const DENVER = { lat: 39.7392, lon: -104.9903 };

test('done when: Denver at 267° lists San Francisco at about 950 miles', () => {
  const { places: list } = placesOnLine(places, DENVER, 267, 7);
  const sf = list.find((f) => f.place.name === 'San Francisco');
  assert.ok(sf, 'listed: ' + list.map((f) => f.place.name));
  assert.ok(Math.abs(sf.along / KM_PER_MILE - 950) < 5);
});
test('San Francisco stays listed when the compass wobbles by 3°', () => {
  for (let h = 264; h <= 270; h++) {
    assert.ok(placesOnLine(places, DENVER, h, 7).places.some((f) => f.place.name === 'San Francisco'), `heading ${h}`);
  }
});
test('done when: 2,000 miles out is the Pacific', () => {
  const p = destination(DENVER, 267, 2000 * KM_PER_MILE);
  assert.match(gaz.locate(p).title, /Pacific Ocean/);
  assert.ok(nearestCity(places.cities, p).km > 1000);
});
test('the list is sorted by distance, and reaches past halfway', () => {
  const { places: list, total } = placesOnLine(places, DENVER, 80, 7);
  assert.deepEqual(list, [...list].sort((a, b) => a.along - b.along));
  assert.ok(total >= list.length);
  assert.ok(list.some((f) => f.along > CIRCUMFERENCE / 2));
});
test('every heading from several starts gives a list', () => {
  for (const s of [DENVER, { lat: -36.85, lon: 174.76 }, { lat: 64.1, lon: -21.9 }])
    for (let h = 0; h < 360; h += 15) assert.ok(placesOnLine(places, s, h, 7).places.length >= 3, `${s.lat} ${h}`);
});
test('spots are named by state, country, lake or sea', () => {
  const at = (lat, lon) => gaz.locate({ lat, lon });
  assert.equal(at(39.74, -104.99).title, 'Colorado, United States of America');
  assert.equal(at(48.86, 2.35).country, 'France');
  assert.equal(at(-25.34, 131.04).title, 'Northern Territory, Australia');
  assert.equal(at(43.5, -87.0).title, 'Lake Michigan');
  assert.match(at(20, 65).title, /Arabian Sea/);
  assert.match(at(-60, 100).title, /Southern Ocean|Indian Ocean/);
  assert.equal(at(-85, 10).country, 'Antarctica');
  assert.match(at(89.9, 0).title, /Arctic Ocean/);
  assert.match(at(0, -180).title, /Pacific/); assert.match(at(0, 180).title, /Pacific/);
});
test('landmarks say which state or sea they are in', () => {
  const label = (n) => landmarkLabel(gaz, places.landmarks.find((l) => l.name === n));
  assert.equal(label('Grand Canyon'), 'Landmark in Arizona, United States');
  assert.equal(label('Gateway Arch'), 'Landmark in Missouri, United States');
  for (const l of places.landmarks.filter((x) => x.cc === 'US')) assert.match(landmarkLabel(gaz, l), /, United States$/, l.name);
  assert.equal(label('Niagara Falls'), 'Landmark in Ontario, Canada');
  assert.match(label('Titanic wreck'), /^Landmark in the .*Atlantic Ocean$/);
  assert.equal(label('South Pole'), 'Landmark in Antarctica');
});
test('small islands are not lost at sea', () => {
  assert.equal(gaz.locate({ lat: -15.96, lon: -5.71 }).country, 'Saint Helena');
  assert.equal(gaz.locate({ lat: 14.65, lon: -61.0 }).title, 'Martinique, France');
  assert.equal(gaz.locate({ lat: 35.9, lon: 14.45 }).country, 'Malta');
});
test('every point on the globe gets a name', () => {
  for (let lat = -89; lat < 90; lat += 6) for (let lon = -180; lon <= 180; lon += 7) assert.ok(gaz.locate({ lat, lon }).title);
});
test('landmark coordinates fall in the country they claim', () => {
  const bad = [];
  for (const l of places.landmarks) {
    // Smaller than the map's finest detail, or (McMurdo) on ice the map draws as sea.
    if (/Basilica|Gibraltar|Krakatoa|McMurdo/.test(l.name)) continue;
    // Allow up to ~15 km for simplified coasts and borders.
    const spots = [[0, 0]];
    for (const r of [0.03, 0.06, 0.13]) for (let i = 0; i < 16; i++) spots.push([r * Math.cos(i * 0.3927), r * Math.sin(i * 0.3927)]);
    const hits = spots.map(([a, b]) => gaz.locate({ lat: Math.max(-90, l.lat + a), lon: l.lon + b }));
    if (l.cc ? !hits.some((h) => h.cc === l.cc) : hits[0].kind === 'land') bad.push(`${l.name}: ${l.cc || 'water'} vs ${hits[0].title} ${hits[0].cc}`);
  }
  assert.deepEqual(bad, []);
});
test('city data: capitals are present and suburbs are not flooding it', () => {
  const capitals = new Set(places.cities.filter((c) => c.capital).map((c) => c.name));
  for (const n of ['Washington', 'London', 'Tokyo', 'Vatican City', 'Canberra', 'Pristina', 'Nairobi']) assert.ok(capitals.has(n), n);
  assert.ok(places.cities.length > 25000 && places.cities.length < 35000);
});
