// Great-circle geometry on a sphere. Angles are degrees and distances kilometres
// at the edges of this module; radians are used only inside it.
export const R = 6371;
export const CIRCUMFERENCE = 2 * Math.PI * R;
export const KM_PER_MILE = 1.609344;

const RAD = Math.PI / 180;
export const mod = (x, n) => ((x % n) + n) % n;
/** Signed smallest difference a - b, in (-180, 180]. */
export const angleDiff = (a, b) => 180 - mod(180 - (a - b), 360);
export const wrapLon = (lon) => angleDiff(lon, 0);

/** Where you end up after travelling `km` from `start` on `heading`. */
export function destination(start, heading, km) {
  const p1 = start.lat * RAD, t = heading * RAD, d = km / R;
  const sinP2 = Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(t);
  const p2 = Math.asin(Math.max(-1, Math.min(1, sinP2)));
  const dl = Math.atan2(Math.sin(t) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * sinP2);
  return { lat: p2 / RAD, lon: wrapLon(start.lon + dl / RAD) };
}

/** Shortest distance in km. Haversine, which stays accurate for close points. */
export function distance(a, b) {
  const s1 = Math.sin((b.lat - a.lat) * RAD / 2), s2 = Math.sin((b.lon - a.lon) * RAD / 2);
  const h = s1 * s1 + Math.cos(a.lat * RAD) * Math.cos(b.lat * RAD) * s2 * s2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Heading at which you set off from a to reach b by the shortest way. */
export function bearing(a, b) {
  const p1 = a.lat * RAD, p2 = b.lat * RAD, dl = (b.lon - a.lon) * RAD;
  return mod(Math.atan2(Math.sin(dl) * Math.cos(p2),
    Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) / RAD, 360);
}

/**
 * Position of `point` relative to the full circle leaving `start` on `heading`.
 *   along: km travelled when you pass it, 0 to one circumference
 *   cross: km off the line (positive = right of it while facing forward)
 *   off:   degrees off the line as seen from the start (or, for places past halfway,
 *          as seen looking the opposite way), 0 to 90
 */
export function relativeToLine(start, heading, point) {
  const d = distance(start, point) / R;
  const turn = (bearing(start, point) - heading) * RAD;
  const along = mod(Math.atan2(Math.sin(d) * Math.cos(turn), Math.cos(d)), 2 * Math.PI) * R;
  const cross = Math.asin(Math.max(-1, Math.min(1, Math.sin(d) * Math.sin(turn)))) * R;
  const off = Math.asin(Math.min(1, Math.abs(Math.sin(turn)))) / RAD;
  return { along, cross, off };
}

export const MIN_HALF_WIDTH_KM = 25;
/** Inside the cone, or within 25 km of the line where the cone pinches to nothing. */
export const isOnLine = (rel, coneDeg) => rel.off <= coneDeg || Math.abs(rel.cross) <= MIN_HALF_WIDTH_KM;

/** Half-width of the cone, in km, after travelling `km`. */
export const coneHalfWidth = (km, coneDeg) =>
  Math.max(MIN_HALF_WIDTH_KM, R * Math.asin(Math.abs(Math.sin(km / R)) * Math.sin(coneDeg * RAD)));
