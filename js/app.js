import { CIRCUMFERENCE, KM_PER_MILE, R, angleDiff, destination, mod } from './geo.js';
import { buildGazetteer, buildPlaces, compassWord, countryName, landmarkLabel, nearestCity, placesOnLine, withArticle } from './places.js';
import { Compass } from './sensors.js';
import { Dial } from './dial.js';
import { createGame } from './game.js';
import { createTutorial } from './tutorial.js';
import { declination } from '../vendor/wmm.js';

const $ = (id) => document.getElementById(id);
const UNKNOWN_ACCURACY = 15; // ± degrees to assume when a phone will not say

// ---- Saved settings (this device only) -------------------------------------------------
// The storage names keep the app's first name, so nobody loses a passport.
const saved = (() => { try { return JSON.parse(localStorage.getItem('globe-archer')) ?? {}; } catch { return {}; } })();
const settings = { unit: 'mi', cone: 7, offset: 0, ...saved };
const save = () => { try { localStorage.setItem('globe-archer', JSON.stringify(settings)); } catch { /* private mode */ } };

const state = {
  start: null, startName: '', declination: 0,
  mode: 'hand', // 'hand' = dial set by the user, 'live' = compass, 'held' = compass frozen
  heading: 0, magnetic: null, accuracy: null, needsFlat: false,
  km: 2000 * KM_PER_MILE,
};
let places, gazetteer, shapes, mapView, compass, recent = [];
let view = 'game'; // or 'explore', or 'intro' (choosing where you stand)
let notice = '';

// ---- Units and wording -------------------------------------------------------------------
const perUnit = () => (settings.unit === 'mi' ? KM_PER_MILE : 1);
const whole = (n) => Math.round(n).toLocaleString('en-US');
const fmt = (km) => {
  const v = km / perUnit();
  return `${v < 10 ? Math.round(v * 10) / 10 : whole(v)} ${settings.unit}`;
};
const cityLabel = (c) => [c.name, c.state && c.state !== c.name ? c.state : '', countryName(c.cc)].filter(Boolean).join(', ');
const people = (n) => (n >= 1e6 ? `${(n / 1e6).toFixed(1).replace('.0', '')} million people` : `${whole(Math.round(n / 1000) * 1000)} people`);

// ---- Loading -----------------------------------------------------------------------------
async function loadData() {
  const get = async (f) => {
    const res = await fetch(`data/${f}`);
    if (!res.ok) throw new Error(`${f}: HTTP ${res.status}`);
    return res.json();
  };
  const [cities, landmarks, land, seas, lakes] = await Promise.all(
    ['cities.json', 'landmarks.json', 'land.topo.json', 'seas.topo.json', 'lakes.topo.json'].map(get));
  places = buildPlaces(cities, landmarks);
  gazetteer = buildGazetteer(land, seas, lakes);
  shapes = { land, seas, lakes, cities: places.cities };
}
const introStatus = (msg) => { $('intro-status').textContent = msg; };

const ready = loadData();
ready.then(() => {
  $('use-location').disabled = $('city-search').disabled = false;
  introStatus('');
}).catch((err) => {
  console.error(err);
  introStatus('The map did not load. Check your connection and reload the page.');
});

// ---- Choosing where you stand --------------------------------------------------------------
$('use-location').addEventListener('click', () => {
  if (!navigator.geolocation) return introStatus('This browser cannot share a location. Type a town or city instead.');
  introStatus('Finding you…');
  navigator.geolocation.getCurrentPosition(({ coords }) => {
    const here = { lat: coords.latitude, lon: coords.longitude };
    const near = nearestCity(places.cities, here);
    begin(here, near.km < 100 ? `near ${near.city.name}` : withArticle(gazetteer.locate(here).title));
  }, (err) => introStatus(err.code === 1
    ? 'Location is turned off for this site. Allow it in your browser settings, or type a town or city.'
    : 'Your phone could not find its location. Try again, or type a town or city.'),
  { timeout: 15000, maximumAge: 600000 });
});

const fold = (s) => s.normalize('NFD').replace(/[\p{M}'’‘]/gu, '').toLowerCase().trim();
let foldedNames;
$('city-search').addEventListener('input', () => {
  foldedNames ??= places.cities.map((c) => fold(c.name));
  const [q, ...rest] = $('city-search').value.split(',').map(fold);
  const list = $('city-results');
  list.replaceChildren();
  introStatus('');
  if (q.length < 2) return;
  const hits = [];
  // Cities are stored largest first, so the first matches are the likeliest.
  for (let i = 0; i < foldedNames.length && hits.length < 6; i++) {
    if (foldedNames[i].startsWith(q) && rest.every((r) => fold(cityLabel(places.cities[i])).includes(r))) hits.push(places.cities[i]);
  }
  if (!hits.length) introStatus('No town of that name with 15,000 people or more. Try a larger one nearby.');
  for (const c of hits) {
    const b = document.createElement('button'), small = document.createElement('small'), li = document.createElement('li');
    small.textContent = cityLabel(c).slice(c.name.length + 2);
    b.append(c.name, ' ', small);
    b.addEventListener('click', () => begin(c, c.name));
    li.append(b); list.append(li);
  }
});

function begin(point, name) {
  setStart({ lat: point.lat, lon: point.lon }, name);
  // Kept for this visit only, so a reload mid-game does not ask again.
  try { sessionStorage.setItem('globe-archer-start', JSON.stringify({ ...state.start, name })); } catch { /* private mode */ }
  answerIntro?.(true);
}
function setStart(point, name) {
  state.start = point;
  state.startName = name;
  // This is the right correction as long as the start is roughly where the phone really is.
  state.declination = declination(point.lat, point.lon);
  $('start-name').textContent = name;
}

let answerIntro = null;
/** Asks where the player is. Resolves true once they have answered, false if they went back. */
function askStart() {
  const from = view;
  show('intro');
  $('city-search').value = ''; $('city-results').replaceChildren();
  if (places) introStatus('');
  return new Promise((resolve) => {
    answerIntro = (ok) => { answerIntro = null; show(from); resolve(ok); };
  });
}
$('intro-back').addEventListener('click', () => answerIntro?.(false));
/** True once we know where the player stands, asking only if we have to. */
const ensureStart = async () => !!state.start || askStart();
$('change-start').addEventListener('click', async () => { if (await askStart()) refresh(true); });

// ---- Heading ---------------------------------------------------------------------------------
const dial = new Dial($('dial'), (h) => setHeading(h));
function setHeading(h) { state.heading = mod(h, 360); scheduleDraw(); }

function onReading({ magnetic, accuracy, needsFlat }) {
  Object.assign(state, { magnetic, accuracy, needsFlat });
  if (magnetic === null) return;
  const heading = mod(magnetic + state.declination + settings.offset, 360);
  if (view === 'game') return game.onHeading(heading);
  if (view !== 'explore') return;
  if (state.mode !== 'live') return;
  const now = performance.now();
  setHeading(heading);
  recent.push({ t: now, h: state.heading });
  while (recent.length > 1 && now - recent[0].t > 400) recent.shift();
}

/** Call straight from a tap. Resolves to a message for the player, or '' when the compass is running. */
async function startCompass() {
  compass?.stop();
  compass = new Compass(onReading);
  $('compass-on').disabled = true;
  notice = 'Waking the compass…';
  const starting = compass.start(); // first thing after the tap, or iPhones refuse
  scheduleDraw();
  const result = await starting;
  $('compass-on').disabled = false;
  notice = { ok: '',
    denied: 'The compass was not allowed. To be asked again, close this tab and reopen the page. Until then, you can drag the dial.',
    none: 'No compass was found on this device. You can drag the dial instead.' }[result];
  if (result === 'ok') { state.mode = 'live'; recent = []; }
  refresh(true);
  return notice;
}
$('compass-on').addEventListener('click', startCompass);

$('hold').addEventListener('click', () => {
  if (state.mode === 'live') {
    // Tapping nudges the phone, so use the aim from just before the tap.
    if (recent.length) state.heading = recent[0].h;
    state.mode = 'held';
  } else state.mode = 'live';
  recent = [];
  refresh(true);
});

$('heading-input').addEventListener('input', () => {
  const v = $('heading-input').valueAsNumber;
  if (Number.isFinite(v)) setHeading(v);
});

// ---- Distance ------------------------------------------------------------------------------------
// The slider is logarithmic: near distances matter as much as far ones.
const MIN_KM = 16;
const toSlider = (km) => 1000 * Math.log(Math.max(km, MIN_KM) / MIN_KM) / Math.log(CIRCUMFERENCE / MIN_KM);
const fromSlider = (v) => MIN_KM * (CIRCUMFERENCE / MIN_KM) ** (v / 1000);
const showDistance = () => { $('distance').value = whole(state.km / perUnit()); };

$('distance').addEventListener('input', () => {
  const v = parseFloat($('distance').value.replace(/[,\s]/g, ''));
  if (!Number.isFinite(v) || v < 0) return;
  state.km = Math.min(v * perUnit(), CIRCUMFERENCE);
  $('distance-slider').value = toSlider(state.km);
  refresh(true);
});
$('distance').addEventListener('change', showDistance); // tidies up, and shows the limit if it was passed
$('distance').addEventListener('keydown', (ev) => { if (ev.key === 'Enter') ev.target.blur(); });
$('distance-slider').addEventListener('input', () => {
  const v = fromSlider(+$('distance-slider').value) / perUnit();
  const step = v < 100 ? 5 : v < 1000 ? 10 : 50;
  const atEnd = +$('distance-slider').value === 1000;
  state.km = atEnd ? CIRCUMFERENCE : Math.min(Math.round(v / step) * step * perUnit(), CIRCUMFERENCE);
  showDistance();
  scheduleDraw(true);
});
for (const b of document.querySelectorAll('[data-unit]')) b.addEventListener('click', () => {
  settings.unit = b.dataset.unit; save(); showUnits(); showDistance(); refresh(true);
});
const showUnits = () => { for (const b of document.querySelectorAll('[data-unit]')) b.setAttribute('aria-pressed', String(b.dataset.unit === settings.unit)); };

// ---- Compass correction and cone ---------------------------------------------------------------------
function changeOffset(by) {
  const before = settings.offset;
  settings.offset = by === null ? 0 : angleDiff(before + by, 0);
  save(); showOffset();
  if (state.mode !== 'hand') setHeading(state.heading + settings.offset - before);
}
const showOffset = () => { $('offset').textContent = `${settings.offset > 0 ? '+' : settings.offset < 0 ? '−' : ''}${Math.abs(settings.offset)}°`; };
for (const b of document.querySelectorAll('[data-nudge]')) b.addEventListener('click', () => changeOffset(+b.dataset.nudge));
$('offset-reset').addEventListener('click', () => changeOffset(null));
$('cone').addEventListener('input', () => { settings.cone = +$('cone').value; save(); showCone(); scheduleDraw(true); });
const showCone = () => { $('cone').value = settings.cone; $('cone-value').textContent = `±${settings.cone}°`; };

// ---- Drawing: the dial every frame, everything else a few times a second -----------------------------------
let frame = 0, timer = 0, lastSlow = 0, drawn = {};
function scheduleDraw(force = false) {
  if (force) drawn = {};
  frame ||= requestAnimationFrame(() => { frame = 0; drawDial(); });
  timer ||= setTimeout(() => { timer = 0; refresh(); }, Math.max(0, 280 - (performance.now() - lastSlow)));
}

const doubt = () => (state.mode === 'hand' ? 0 : state.accuracy ?? UNKNOWN_ACCURACY);

function drawDial() {
  $('heading-deg').textContent = `${Math.round(state.heading) % 360}°`;
  $('heading-word').textContent = compassWord(state.heading);
  dial.draw({ heading: state.heading, coneDeg: settings.cone, doubtDeg: doubt(), draggable: state.mode !== 'live' });
}

function confidence() {
  if (notice) return [notice, true];
  if (state.mode === 'hand') return ['Drag the dial to aim.', false];
  if (state.needsFlat) return ['Hold the phone flat for a moment so it can find north.', true];
  const d = doubt(), off = R * Math.abs(Math.sin(state.km / R)) * Math.min(d, 57) * (Math.PI / 180);
  const size = `±${Math.round(d)}°, or ${fmt(off)} either side at this distance`;
  if (state.accuracy === null) return [`Assume the compass is good to ${size}.`, false];
  if (d > 20) return [`The compass is weak: ${size}. Move away from metal and wave the phone in a figure of eight.`, true];
  return [`The compass is good to ${size}.`, false];
}

function refresh(force = false) {
  if (!state.start || view !== 'explore') return;
  lastSlow = performance.now();
  drawDial();
  const [text, warn] = confidence();
  if ($('confidence').textContent !== text) $('confidence').textContent = text;
  $('confidence').classList.toggle('warn', warn);
  $('manual-row').hidden = state.mode !== 'hand';
  $('hold-bar').hidden = state.mode === 'hand';
  $('hold').textContent = state.mode === 'held' ? 'Unlock compass' : 'Lock compass';
  $('hold').setAttribute('aria-pressed', String(state.mode === 'held'));
  if (document.activeElement !== $('heading-input')) $('heading-input').value = Math.round(state.heading) % 360;

  // Ignore wobble too small to matter, so the list and map stay still while you read.
  if (!force && drawn.heading !== undefined && Math.abs(angleDiff(state.heading, drawn.heading)) < 0.7) return;
  drawn = { heading: state.heading };
  drawLanding();
  drawPlaces();
  drawMap(force);
}

let landing, stops = [];
function drawLanding() {
  const point = destination(state.start, state.heading, state.km);
  const spot = gazetteer.locate(point), near = nearestCity(places.cities, point);
  const home = state.km > CIRCUMFERENCE - 1;
  landing = { point, name: home ? 'Back to yourself' : withArticle(spot.title).replace(/^the /, 'The ') };
  $('landing-name').textContent = landing.name;
  $('landing-detail').textContent = home ? `You have gone all the way around the world: ${fmt(CIRCUMFERENCE)}.`
    : near.km < 8 ? `At ${cityLabel(near.city)}.`
      : `Nearest city: ${cityLabel(near.city)}. You are ${fmt(near.km)} ${near.direction} of it.`;
  const c = (v, pos, neg) => `${Math.abs(v).toFixed(1)}° ${v >= 0 ? pos : neg}`;
  $('landing-coords').textContent = `${c(point.lat, 'N', 'S')}, ${c(point.lon, 'E', 'W')}`;
  $('google').href = `https://www.google.com/maps/search/?api=1&query=${point.lat.toFixed(4)}%2C${point.lon.toFixed(4)}`;
}

function drawPlaces() {
  const { places: list, total } = placesOnLine(places, state.start, state.heading, settings.cone);
  stops = list.map((f) => f.place);
  const rows = [];
  let passedHalf = false;
  for (const { place: p, along } of list) {
    if (!passedHalf && along > CIRCUMFERENCE / 2) {
      passedHalf = true;
      const li = document.createElement('li');
      li.className = 'halfway';
      li.textContent = `Past the far side of the world (${fmt(CIRCUMFERENCE / 2)})`;
      rows.push(li);
    }
    const li = document.createElement('li'), name = document.createElement('span'), far = document.createElement('span'), small = document.createElement('small');
    li.className = p.kind;
    name.className = 'name'; name.textContent = p.name;
    far.className = 'far'; far.textContent = fmt(along);
    small.textContent = p.kind === 'city' ? `${[p.state !== p.name && p.state, countryName(p.cc)].filter(Boolean).join(', ')}. ${people(p.pop)}`
      : (p.label ??= landmarkLabel(gazetteer, p));
    li.append(name, far, small);
    rows.push(li);
  }
  $('places').replaceChildren(...rows);
  const more = total - list.length;
  $('places-more').textContent = more > 0 ? `And ${whole(more)} smaller places within ±${settings.cone}°.` : '';
}

// ---- Map ------------------------------------------------------------------------------------------------
function show(next) {
  view = next;
  for (const v of ['intro', 'explore', 'game']) $(v).hidden = v !== next;
  window.scrollTo(0, 0);
}
/** Puts the globe in the given mode's page, starting it the first time. */
function placeMap(mode) {
  const slot = $(`${mode}-map-slot`);
  mapView ? mapView.use(mode, slot) : slot.append($('map'));
  startMap();
}
$('open-explore').addEventListener('click', async () => {
  if (!(await ensureStart())) return;
  show('explore');
  recent = [];
  placeMap('explore');
  if (state.mode === 'live') onReading({ magnetic: state.magnetic, accuracy: state.accuracy, needsFlat: state.needsFlat });
  refresh(true);
});
$('explore-back').addEventListener('click', () => { show('game'); game.home(); });

let mapStarted = false, mapSettled;
/** Resolves to the globe once it is drawn, or to null if this device cannot draw it. */
const mapReady = new Promise((resolve) => { mapSettled = resolve; });
async function startMap() {
  if (mapStarted) return;
  mapStarted = true;
  $('map').textContent = 'Drawing the globe…';
  try {
    const css = document.createElement('link');
    css.rel = 'stylesheet'; css.href = 'vendor/maplibre/maplibre-gl.css';
    document.head.append(css);
    const { createMap } = await import('./map.js');
    mapView = await createMap($('map'), shapes);
    if (view === 'explore') drawMap(true);
    else mapView.use('game', $('game-map-slot'));
    mapSettled(mapView);
  } catch (err) {
    console.error(err);
    $('map').textContent = 'The map could not be drawn on this device. Everything else still works.';
    mapSettled(null);
  }
}
function drawMap(force) {
  mapView?.show({ start: state.start, startName: state.startName, heading: state.heading, km: state.km, coneDeg: settings.cone, landingName: landing.name, stops }, { force });
}

showUnits(); showDistance(); showOffset(); showCone();
$('distance-slider').value = toSlider(state.km);

// ---- Start ----------------------------------------------------------------------------------------------
const game = createGame({ state, ready, data: () => ({ places, gazetteer }), fmt, perUnit, startCompass, ensureStart, askStart, placeMap, mapReady });
const tutorial = createTutorial({ onPractice: () => game.practice({ first: true }) });
$('g-how').addEventListener('click', () => tutorial.open());
try {
  const { name, lat, lon } = JSON.parse(sessionStorage.getItem('globe-archer-start')) ?? {};
  if (Number.isFinite(lat) && Number.isFinite(lon)) setStart({ lat, lon }, name);
} catch { /* nothing usable saved */ }
game.home();
if (!settings.welcomed) {
  settings.welcomed = true; save();
  tutorial.open();
}
