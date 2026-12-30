// Which way does the back of the phone face? The maths is pure and tested;
// the browser wiring is in `Compass` at the bottom.
import { angleDiff, mod } from './geo.js';

const RAD = Math.PI / 180;

/**
 * Pointing direction from a full device orientation (W3C Z-X'-Y'' angles, degrees).
 * Earth frame: x east, y north, z up.
 *
 * Upright, the back camera gives the direction. Flat on your palm, the camera looks at the
 * floor, so the top edge of the screen gives it. In between, the two agree when the phone is
 * not rolled, and they are blended by how flat the phone is, so nothing jumps.
 */
export function pointing(alpha, beta, gamma, screenAngle = 0) {
  const [a, b, g, s] = [alpha, beta, gamma, screenAngle].map((v) => v * RAD);
  const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cg = Math.cos(g), sg = Math.sin(g);
  // Columns of the rotation matrix: the device's right, top and screen-facing axes.
  const right = [ca * cg - sa * sb * sg, sa * cg + ca * sb * sg, -cb * sg];
  const top = [-sa * cb, ca * cb, sb];
  const face = [ca * sg + sa * sb * cg, sa * sg - ca * sb * cg, cb * cg];
  const up = [0, 1].map((i) => Math.cos(s) * top[i] + Math.sin(s) * right[i]); // top of the *screen*
  const flat = Math.max(0, face[2]);
  const e = -face[0] + flat * up[0], n = -face[1] + flat * up[1];
  return {
    heading: mod(Math.atan2(e, n) / RAD, 360),
    pitch: Math.asin(Math.max(-1, Math.min(1, -face[2]))) / RAD, // camera above (+) or below (-) level
    flatness: face[2], // 1 = lying face up, 0 = upright, below 0 = camera tilted at the sky
    topHeading: mod(Math.atan2(top[0], top[1]) / RAD, 360), // direction of the phone's top edge
  };
}

/** Low-pass filter for angles: heavy smoothing when still, light when turning. */
export class SmoothAngle {
  constructor() { this.value = null; }
  update(deg, dt) {
    if (this.value === null) return (this.value = mod(deg, 360));
    const diff = angleDiff(deg, this.value);
    const tau = Math.abs(diff) > 12 ? 0.07 : 0.3;
    this.value = mod(this.value + diff * (1 - Math.exp(-dt / tau)), 360);
    return this.value;
  }
  reset() { this.value = null; }
}

/**
 * iPhone: `alpha` is smooth but starts from an arbitrary direction, while
 * `webkitCompassHeading` is anchored to north but describes the phone's top edge, which
 * means little once the phone is upright. So learn the difference between the two while the
 * phone is flat enough, and apply it to the motion-sensor direction in every pose.
 */
export class IosNorth {
  constructor() { this.filter = new SmoothAngle(); this.settled = false; }
  update(p, compassHeading, accuracy, dt) {
    const usable = Number.isFinite(compassHeading) && !(accuracy < 0);
    if (usable && p.flatness > 0.5) {
      const offset = compassHeading - p.topHeading;
      if (!this.settled) this.filter.reset();
      this.filter.value === null ? this.filter.update(offset, 0)
        : (this.filter.value = mod(this.filter.value + angleDiff(offset, this.filter.value) * (1 - Math.exp(-dt / 0.8)), 360));
      this.settled = true;
    } else if (usable && !this.settled) {
      this.filter.value = mod(compassHeading - p.heading, 360); // a rough first guess
    }
    return this.filter.value;
  }
}

/**
 * Live compass. Calls onReading({ magnetic, accuracy, needsFlat }):
 *   magnetic  heading from magnetic north, smoothed
 *   accuracy  ± degrees, or null when the phone does not say (Android)
 *   needsFlat true when an iPhone has not yet been held flat enough to find north
 */
export class Compass {
  constructor(onReading) {
    this.onReading = onReading;
    this.smooth = new SmoothAngle();
    this.north = new IosNorth();
    this.last = 0;
    this.gotAbsolute = false;
    this.handle = this.handle.bind(this);
  }

  /** Must be called straight from a tap, or iPhones refuse. Resolves 'ok' | 'denied' | 'none'. */
  async start() {
    const DOE = window.DeviceOrientationEvent;
    if (!DOE) return 'none';
    if (typeof DOE.requestPermission === 'function') {
      try { if ((await DOE.requestPermission()) !== 'granted') return 'denied'; } catch { return 'denied'; }
    }
    window.addEventListener('deviceorientationabsolute', this.handle);
    window.addEventListener('deviceorientation', this.handle);
    // Laptops have the API but never send a real reading.
    return new Promise((resolve) => {
      this.ready = () => resolve('ok');
      setTimeout(() => { if (!this.last) { this.stop(); resolve('none'); } }, 3000);
    });
  }

  stop() {
    window.removeEventListener('deviceorientationabsolute', this.handle);
    window.removeEventListener('deviceorientation', this.handle);
  }

  handle(ev) {
    if (ev.alpha === null || ev.beta === null || ev.gamma === null) return;
    const ios = ev.webkitCompassHeading !== undefined && ev.webkitCompassHeading !== null;
    const absolute = ev.type === 'deviceorientationabsolute' || ev.absolute === true;
    if (!ios && !absolute) return; // relative to nothing in particular: useless as a compass
    if (ev.type === 'deviceorientationabsolute') this.gotAbsolute = true;
    else if (this.gotAbsolute) return; // some browsers send both

    const now = performance.now();
    const dt = this.last ? Math.min(0.5, (now - this.last) / 1000) : 0;
    const screenAngle = window.screen?.orientation?.angle ?? window.orientation ?? 0;
    const p = pointing(ev.alpha, ev.beta, ev.gamma, screenAngle);
    let raw = p.heading, accuracy = null, needsFlat = false;
    if (ios) {
      const offset = this.north.update(p, ev.webkitCompassHeading, ev.webkitCompassAccuracy, dt);
      if (offset === null) return;
      raw = mod(p.heading + offset, 360);
      accuracy = ev.webkitCompassAccuracy >= 0 ? ev.webkitCompassAccuracy : null;
      needsFlat = !this.north.settled;
    }
    this.last = now;
    this.ready?.();
    this.onReading({ magnetic: this.smooth.update(raw, dt), accuracy, needsFlat });
  }
}
