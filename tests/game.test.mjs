import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { bearing, distance } from '../js/geo.js';
import { buildGazetteer, buildPlaces } from '../js/places.js';
import { LEVELS, PERFECT, buildPools, dailyTargets, dateKey, drawToKm, firstPracticeTarget, kmToDraw, levelTargets, scoreShot, seededRandom, shareText } from '../js/game-core.js';

const load = (f) => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));
const { cities } = buildPlaces(load('cities.json'), load('landmarks.json'));
const gazetteer = buildGazetteer(load('land.topo.json'), load('seas.topo.json'), load('lakes.topo.json'));
const pools = buildPools(cities);
const all = (level) => [...pools[level].values()].flat();
const DENVER = { lat: 39.7392, lon: -104.9903 };
const shoot = (target, dh = 0, dkm = 0) => scoreShot({ gazetteer, start: DENVER, target,
  heading: bearing(DENVER, target) + dh, km: distance(DENVER, target) + dkm });

test('a perfect shot scores 6,000 at every famous, major and sampled obscure city', () => {
  assert.equal(PERFECT, 6000);
  const targets = [...all('capitals'), ...all('major'), ...all('obscure').filter((_, i) => i % 40 === 0)];
  for (const t of targets) assert.equal(shoot(t).score, 6000, t.name);
});
test('score follows 5,000 × e^(−miss / 2,000 km), plus 1,000 in the right country', () => {
  const cairo = cities.find((c) => c.name === 'Cairo');
  const near = shoot(cairo, 0, 200); // still in Egypt
  assert.ok(Math.abs(near.missKm - 200) < 0.01);
  assert.equal(near.base, Math.round(5000 * Math.exp(-0.1)));
  assert.equal(near.score, near.base + 1000); assert.equal(near.stamp, 'EG');
  const far = shoot(cairo, 0, 2000); // well past Egypt
  assert.equal(far.inCountry, false); assert.equal(far.score, Math.round(5000 * Math.exp(-1)));
});
test('landing in the sea stamps nothing', () => {
  const s = scoreShot({ gazetteer, start: DENVER, heading: 267, km: 3200, target: cities[0] });
  assert.equal(s.spot.kind, 'sea'); assert.ok(!s.stamp); assert.equal(s.score, s.base);
});
test('two phones get the same daily cities, and they change by date', () => {
  const other = buildPools(buildPlaces(load('cities.json'), load('landmarks.json')).cities);
  const names = (p, d) => dailyTargets(p, d).map((c) => c.name);
  const seen = new Set();
  for (let i = 1; i <= 28; i++) {
    const d = `2027-02-${String(i).padStart(2, '0')}`;
    assert.deepEqual(names(pools, d), names(other, d));
    assert.equal(names(pools, d).length, 4);
    seen.add(names(pools, d).join());
  }
  assert.equal(seen.size, 28);
});
test('a game has four targets in four countries, not on your doorstep', () => {
  for (const level of Object.keys(LEVELS)) for (let i = 0; i < 40; i++) {
    const t = levelTargets(pools, level, seededRandom(level + i), DENVER);
    assert.equal(t.length, 4); assert.equal(new Set(t.map((c) => c.cc)).size, 4);
    assert.ok(t.every((c) => distance(DENVER, c) >= 300));
  }
});
test('the first practice city is Mexico City, unless the player lives there', () => {
  assert.equal(firstPracticeTarget(pools, DENVER).name, 'Mexico City');
  assert.notEqual(firstPracticeTarget(pools, { lat: 19.4, lon: -99.1 }).name, 'Mexico City');
});
test('the date is the player’s own calendar day', () => {
  assert.equal(dateKey(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});
test('drawing the bow and reading it back agree', () => {
  for (const km of [0, 50, 3000, 20000]) assert.ok(Math.abs(drawToKm(kmToDraw(km, 20015), 20015) - km) < 1e-6);
  assert.equal(drawToKm(2, 20015), 20015); assert.equal(drawToKm(-1, 20015), 0);
});
test('the share text has the total and no city names', () => {
  assert.equal(shareText({ title: 'daily', scores: [6000, 3600, 2500, 900, 10], url: 'x' }), 'Longshot, daily\n🎯🟢🟡🟠🔴 13,010 / 30,000\nx');
});
