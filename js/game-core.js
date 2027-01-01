// Rules of the arrow game. Pure logic: no DOM, no storage, no clock.
import { destination, distance } from './geo.js';

export const ROUNDS = 4;
export const COUNTRY_BONUS = 1000;
export const PERFECT = 5000 + COUNTRY_BONUS;
const CLOSE_ENOUGH_KM = 25;

export const LEVELS = {
  capitals: { name: 'Famous capitals', hint: 'London, Tokyo, Cairo' },
  major: { name: 'Major cities', hint: 'Big names that are not capitals' },
  obscure: { name: 'Obscure places', hint: 'Towns you may never have heard of' },
};
const DAILY_MIX = ['capitals', 'major', 'capitals', 'obscure']; // one for each round

/** Small seeded random generator (mulberry32), so a date always gives the same game. */
export function seededRandom(text) {
  let a = 2166136261;
  for (const ch of text) a = Math.imul(a ^ ch.codePointAt(0), 16777619);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Countries whose capitals most people have heard of.
const FAMOUS = new Set(('GB FR DE ES IT PT IE NL BE AT CH GR SE NO DK FI IS PL CZ HU RO UA RU TR EG MA TN DZ KE ET GH NG SN ZA CD '
  + 'SA AE QA IR IQ IN CN JP KR KP TW TH VN PH ID MY SG NP AF PK BD LK MN KH AU NZ US CA MX CU JM CR PA CO VE EC PE BO CL AR UY PY BR').split(' '));

/** Each pool maps a country to its cities. Drawing a country first keeps big ones from dominating. */
export function buildPools(cities) {
  const byFame = (test, count) => cities.filter(test).sort((a, b) => b.fame - a.fame || a.lat - b.lat).slice(0, count);
  const group = (list, perCountry = Infinity) => {
    const m = new Map();
    for (const c of list) {
      if (!m.has(c.cc)) m.set(c.cc, []);
      if (m.get(c.cc).length < perCountry) m.get(c.cc).push(c);
    }
    return m;
  };
  return {
    capitals: group(cities.filter((c) => c.capital && FAMOUS.has(c.cc) && !/^(Bloemfontein|Sucre)$/.test(c.name))),
    major: group(byFame((c) => !c.capital && c.pop >= 300000, 220), 8),
    obscure: group(cities.filter((c) => !c.capital && c.pop >= 30000 && c.pop <= 400000 && c.fame < 5.7)),
  };
}

const pickFrom = (list, random) => list[Math.floor(random() * list.length)];

/** Targets for one game, each in a different country. `start` keeps targets off your doorstep. */
export function pickTargets(pools, levels, random, start = null) {
  const chosen = [], used = new Set();
  while (chosen.length < levels.length) {
    const pool = pools[levels[chosen.length]];
    const cc = pickFrom([...pool.keys()], random);
    const city = pickFrom(pool.get(cc), random);
    if (used.has(cc) || (start && distance(start, city) < 300)) continue;
    used.add(cc); chosen.push(city);
  }
  return chosen;
}
export const levelTargets = (pools, level, random, start) => pickTargets(pools, Array(ROUNDS).fill(level), random, start);
/** The first practice shot is an easy one for most players: Mexico City, unless they live there. */
export const firstPracticeTarget = (pools, start) =>
  pools.capitals.get('MX').find((c) => distance(start, c) >= 300) ?? pools.capitals.get('CA')[0];
/** The daily cities never depend on where the player is. */
export const dailyTargets = (pools, date) => pickTargets(pools, DAILY_MIX, seededRandom(`globe-archer ${date}`));

/** 2026-12-30 on the player's own calendar, so "today" is the same puzzle for everyone. */
export const dateKey = (d) => [d.getFullYear(), d.getMonth() + 1, d.getDate()].map((n) => String(n).padStart(2, '0')).join('-');

export function scoreShot({ gazetteer, start, heading, km, target }) {
  const point = destination(start, heading, km);
  const missKm = distance(point, target);
  const spot = gazetteer.locate(point);
  // The map can disagree with the city list about who a place belongs to (disputed areas,
  // coasts, tiny islands), so accept either answer, and never deny the bonus to a direct hit.
  const direct = missKm <= CLOSE_ENOUGH_KM;
  const inCountry = direct || (!!spot.cc && (spot.cc === target.cc || spot.cc === gazetteer.locate(target).cc));
  const base = Math.round(5000 * Math.exp(-missKm / 2000));
  return {
    point, missKm, spot, inCountry, base, score: base + (inCountry ? COUNTRY_BONUS : 0),
    stamp: direct ? target.cc : spot.cc, // the country this arrow adds to the passport, if any
  };
}

/** Shareable result. It names no cities, so it spoils nothing. */
export function shareText({ title, scores, url }) {
  const mark = (s) => (s >= 5000 ? '🎯' : s >= 3500 ? '🟢' : s >= 2000 ? '🟡' : s >= 800 ? '🟠' : '🔴');
  const total = scores.reduce((a, b) => a + b, 0);
  return `Longshot, ${title}\n${scores.map(mark).join('')} ${total.toLocaleString('en-US')} / ${(PERFECT * scores.length).toLocaleString('en-US')}\n${url}`;
}

// The bow: a full draw reaches the far side of the world. The curve gives short shots finer control.
const CURVE = 1.6;
export const drawToKm = (pull, maxKm) => maxKm * Math.max(0, Math.min(1, pull)) ** CURVE;
export const kmToDraw = (km, maxKm) => Math.min(1, km / maxKm) ** (1 / CURVE);
