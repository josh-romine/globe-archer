import test from 'node:test';
import assert from 'node:assert/strict';
import { angleDiff } from '../js/geo.js';
import { IosNorth, SmoothAngle, pointing } from '../js/sensors.js';
import { declination } from '../vendor/wmm.js';

const near = (a, b, tol, msg) => assert.ok(Math.abs(angleDiff(a, b)) <= tol, `${msg ?? ''} expected ${b}, got ${a}`);

test('portrait: same heading flat, tilted, upright and tilted back', () => {
  // alpha counts anticlockwise, so facing west (270°) is alpha 90.
  for (const beta of [0, 30, 60, 89, 91, 120, 140]) {
    near(pointing(90, beta, 0).heading, 270, 0.01, `beta ${beta}`);
    near(pointing(0, beta, 0).heading, 0, 0.01, `beta ${beta}`);
  }
});
test('upright phone rolled sideways still points where the camera points', () => {
  // Upright in landscape: beta 0, gamma ±90. Device top points sideways, camera at alpha ∓ 90.
  near(pointing(0, 0, -90, 90).heading, 90, 0.01);
  near(pointing(0, 0, 90, -90).heading, 270, 0.01);
});
test('flat in landscape follows the top of the screen', () => {
  near(pointing(0, 0, 0, 90).heading, 90, 0.01);
});
test('pitch: flat looks down, upright looks level, tilted back looks up', () => {
  assert.equal(Math.round(pointing(0, 0, 0).pitch), -90);
  assert.equal(Math.abs(Math.round(pointing(0, 90, 0).pitch)), 0);
  assert.equal(Math.round(pointing(0, 120, 0).pitch), 30);
});
test('smoothing crosses north the short way', () => {
  const s = new SmoothAngle(); s.update(359, 0);
  for (let i = 0; i < 100; i++) { const v = s.update(3, 0.02); assert.ok(v > 358 || v < 4, `went the long way: ${v}`); }
  near(s.value, 3, 0.1);
});
test('iPhone: north learned while flat holds once the phone is upright', () => {
  const n = new IosNorth(); // alpha is 50° out from true
  const alphaFor = (h) => -h + 50;
  for (let i = 0; i < 50; i++) n.update(pointing(alphaFor(267), 20, 0), 267, 10, 0.02);
  assert.ok(n.settled);
  const up = pointing(alphaFor(300), 90, 0);
  const offset = n.update(up, 120, 10, 0.02); // the compass value is nonsense when upright
  near(up.heading + offset, 300, 0.1);
});
test('iPhone: an uncalibrated compass (negative accuracy) is ignored', () => {
  assert.equal(new IosNorth().update(pointing(0, 0, 0), 100, -1, 0.02), null);
});
test('magnetic declination matches the published 2025 model', () => {
  const d = new Date('2026-12-30');
  const close = (a, b) => assert.ok(Math.abs(a - b) < 0.8, `${a} vs ${b}`);
  close(declination(39.74, -104.99, d), 7.4); // Denver, east
  close(declination(51.5, -0.13, d), 1.2);    // London
  close(declination(-33.87, 151.2, d), 12.8); // Sydney
  assert.ok(Number.isFinite(declination(39.74, -104.99, new Date('2040-01-01'))), 'does not crash after the model expires');
});
