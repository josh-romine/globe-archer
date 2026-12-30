import test from 'node:test';
import assert from 'node:assert/strict';
import { CIRCUMFERENCE, KM_PER_MILE, R, angleDiff, bearing, coneHalfWidth, destination, distance, isOnLine, relativeToLine } from '../js/geo.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg ?? ''} expected ${b} ± ${tol}, got ${a}`);
const DENVER = { lat: 39.7392, lon: -104.9903 };
const SF = { lat: 37.7749, lon: -122.4194 };

test('spec: 2,000 miles from Denver at 267° is near 33° N, 140° W', () => {
  const p = destination(DENVER, 267, 2000 * KM_PER_MILE);
  near(p.lat, 33, 0.5); near(p.lon, -140, 0.5);
});
test('spec: San Francisco is about 950 miles along 267°', () => {
  const rel = relativeToLine(DENVER, 267, SF);
  near(rel.along / KM_PER_MILE, 950, 5);
  assert.ok(isOnLine(rel, 7));
});
test('halfway round is the antipode, and all the way round is home, on any heading', () => {
  for (const h of [0, 45, 90, 180, 267, 359]) {
    const half = destination(DENVER, h, CIRCUMFERENCE / 2);
    near(half.lat, -39.7392, 1e-6); near(half.lon, 75.0097, 1e-6);
    near(distance(destination(DENVER, h, CIRCUMFERENCE), DENVER), 0, 1e-3);
  }
});
test('destination, distance and bearing agree', () => {
  for (const s of [DENVER, { lat: -33.9, lon: 151.2 }, { lat: 0, lon: 179.9 }, { lat: 78, lon: 15 }])
    for (const h of [1, 100, 200, 300]) for (const km of [5, 800, 9000, 19000]) {
      const p = destination(s, h, km);
      near(distance(s, p), km, 1e-3); near(angleDiff(bearing(s, p), h), 0, 1e-4);
    }
});
test('along and cross track work the whole way round, including past halfway', () => {
  for (const s of [DENVER, { lat: -41, lon: 174 }]) for (const h of [10, 95, 267])
    for (const km of [100, 5000, 15000, 20500, 30000, 39000]) {
      const on = destination(s, h, km);
      const rel = relativeToLine(s, h, on);
      near(rel.along, km, 0.01, 'along'); near(rel.cross, 0, 0.01, 'cross');
      // Step 300 km to the right of the line. The onward heading is found by looking 1 km ahead.
      const onward = bearing(on, destination(s, h, km + 1));
      const side = relativeToLine(s, h, destination(on, onward + 90, 300));
      near(side.along, km, 0.5, 'side along'); near(side.cross, 300, 0.5, 'side cross');
    }
});
test('the cone: 7° wide, pinched at the far side, with a 25 km floor', () => {
  const at = (h, km) => isOnLine(relativeToLine(DENVER, 267, destination(DENVER, h, km)), 7);
  assert.ok(at(273, 5000)); assert.ok(!at(275, 5000));
  assert.ok(at(273, 25000), 'past halfway, inside'); assert.ok(!at(275, 25000), 'past halfway, outside');
  assert.ok(at(357, 20), '20 km to the side at the start'); assert.ok(!at(357, 60));
  assert.ok(at(357, CIRCUMFERENCE / 2 - 20), 'close to the antipode');
  near(coneHalfWidth(0, 7), 25, 1e-9);
  near(coneHalfWidth(CIRCUMFERENCE / 4, 7), (R * 7 * Math.PI) / 180, 1e-6);
});
test('starting at a pole or on the date line gives finite answers', () => {
  for (const s of [{ lat: 90, lon: 0 }, { lat: -90, lon: 0 }, { lat: 0, lon: 180 }]) {
    const p = destination(s, 30, 3000), r = relativeToLine(s, 30, p);
    assert.ok([p.lat, p.lon, r.along, r.cross].every(Number.isFinite));
    near(distance(s, p), 3000, 0.01);
  }
});
