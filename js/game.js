// Screens for the arrow game. The rules live in game-core.js.
import { CIRCUMFERENCE, bearing, distance, mod } from './geo.js';
import { countryName, withArticle } from './places.js';
import { Dial } from './dial.js';
import { LEVELS, PERFECT, ROUNDS, buildPools, dailyTargets, dateKey, firstPracticeTarget, drawToKm, kmToDraw, levelTargets, scoreShot, shareText } from './game-core.js';

const $ = (id) => document.getElementById(id);
const MAX_KM = CIRCUMFERENCE / 2;
const STORE = 'globe-archer-game';
const num = (n) => Math.round(n).toLocaleString('en-US');

function loadSaved() {
  try {
    const s = JSON.parse(localStorage.getItem(STORE)) ?? {};
    return { passport: s.passport ?? {}, daily: s.daily ?? null };
  } catch { return { passport: {}, daily: null }; }
}

const icon = (body) => `<svg viewBox="0 0 40 40" aria-hidden="true" fill="none" stroke="#33241a" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round">${body}</svg>`;
const ICONS = {
  // A domed capitol, a skyline, and a hut among hills.
  capitals: icon('<path d="M20 8V3l5 1.5-5 1.5" fill="#97291a" stroke="#97291a"/><path d="M12 17a8 9 0 0 1 16 0Z" fill="#97291a"/><path d="M8 17h24v4H8zM5 33h30v4H5zM10 21v12M16.7 21v12M23.3 21v12M30 21v12"/>'),
  major: icon('<path d="M3 37V21h8v16M29 37V17h8v20M11 37V12h9v25"/><path d="M20 37V8l4.5-5L29 8v29Z" fill="#97291a"/><path d="M2 37h36M14 17h3M14 22h3M14 27h3M32 22h2M32 27h2M6 26h2M6 31h2"/>'),
  obscure: icon('<path d="M2 31 12 11l7 12 5-7 14 15"/><path d="M14 27l6-6 6 6v10H14Z" fill="#f5ead0"/><path d="M12 28l8-8 8 8" stroke="#97291a" stroke-width="2.6"/><path d="M18 37v-6h4v6M2 37h36"/>'),
};

export function createGame({ state, ready, data, fmt, perUnit, startCompass, ensureStart, askStart, placeMap, mapReady }) {
  const saved = loadSaved();
  const save = () => { try { localStorage.setItem(STORE, JSON.stringify(saved)); } catch { /* private mode: lasts until reload */ } };
  let pools = null;
  let play = null; // { kind, title, targets, rounds: [{ name, score, missKm }] }
  // choice: null until the player picks the compass or the dial, then remembered.
  const aim = { heading: 0, choice: null, note: '', recent: [] };
  let km = 0, shooting = false, frame = 0, last = null;

  const panel = (name) => { for (const p of ['home', 'play', 'end']) $(`g-${p}`).hidden = p !== name; window.scrollTo(0, 0); };
  const step = (name) => { for (const p of ['aim', 'draw', 'land']) $(`g-${p}`).hidden = p !== name; };
  const total = () => play.rounds.reduce((a, r) => a + r.score, 0);
  const longDate = (key) => new Date(`${key}T12:00`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });

  // ---- Home ---------------------------------------------------------------------------
  function home() {
    play = null;
    $('g-from').hidden = !state.start;
    $('g-from-name').textContent = state.startName;
    const today = dateKey(new Date());
    const daily = saved.daily?.date === today ? saved.daily : null, done = daily?.rounds.length ?? 0;
    $('g-daily').textContent = done === ROUNDS ? 'See today’s result' : done ? 'Finish today’s challenge' : 'Play today’s challenge';
    $('g-daily-note').textContent = `${longDate(today)}`;
    const stamps = Object.entries(saved.passport).sort((a, b) => countryName(a[0]).localeCompare(countryName(b[0])));
    $('g-passport-count').textContent = stamps.length ? `${stamps.length} ${stamps.length === 1 ? 'country' : 'countries'} hit so far.`
      : 'Every country your arrows land in gets a stamp here.';
    $('g-passport').replaceChildren(...stamps.map(([cc]) => Object.assign(document.createElement('li'), { textContent: countryName(cc) })));
    panel('home');
  }
  for (const [id, level] of Object.entries(LEVELS)) {
    const b = document.createElement('button');
    b.innerHTML = ICONS[id];
    b.append(level.name, Object.assign(document.createElement('small'), { textContent: level.hint }));
    b.addEventListener('click', () => begin(() => ({ kind: id, title: level.name.toLowerCase(), targets: levelTargets(pools, id, Math.random, state.start), rounds: [] })));
    $('g-levels').append(b);
  }
  $('g-daily').addEventListener('click', () => {
    const date = dateKey(new Date());
    if (saved.daily?.date === date && saved.daily.rounds.length >= ROUNDS) {
      play = { kind: 'daily', title: dailyTitle(date), rounds: saved.daily.rounds };
      return end();
    }
    begin(() => {
      if (saved.daily?.date !== date) saved.daily = { date, rounds: [] };
      // Shares its rounds with the saved copy, so a reload cannot hand out a second try.
      return { kind: 'daily', title: dailyTitle(date), targets: dailyTargets(pools, date), rounds: saved.daily.rounds };
    });
  });
  const dailyTitle = (date) => `daily challenge, ${longDate(date)}`;
  const practice = ({ first = false } = {}) => begin(() => ({ kind: 'practice', rounds: [],
    targets: first ? [firstPracticeTarget(pools, state.start)] : levelTargets(pools, 'capitals', Math.random, state.start) }));
  $('g-practice').addEventListener('click', () => practice());
  $('g-from-change').addEventListener('click', async () => { await askStart(); home(); });

  /** Finds out where the player is if need be, waits for the map data, then starts the game. */
  let starting = false;
  async function begin(make) {
    if (starting) return;
    starting = true;
    try {
      if (!(await ensureStart())) return home();
      await ready;
      pools ??= buildPools(data().places.cities);
      play = make();
      aim.note = '';
      placeMap('game');
      round();
    } catch (err) {
      console.error(err);
      $('g-daily-note').textContent = 'The map did not load. Check your connection and reload the page.';
    } finally { starting = false; }
  }

  // ---- Aim ------------------------------------------------------------------------------
  const dial = new Dial($('g-dial'), (h) => { aim.heading = h; drawAim(); });
  function round() {
    const t = play.targets[play.rounds.length];
    panel('play');
    const practising = play.kind === 'practice';
    $('g-round').textContent = practising ? 'Practice' : `Arrow ${play.rounds.length + 1} of ${ROUNDS}`;
    $('g-total').textContent = practising ? '' : `${num(total())} points`;
    $('g-target').textContent = t.name;
    const country = countryName(t.cc);
    $('g-target-where').textContent = [t.state !== t.name && t.state, country !== t.name && country].filter(Boolean).join(', ');
    km = 0; shooting = false; aim.heading = 0;
    toAim();
    $('g-target').focus({ preventScroll: true });
  }
  const turning = () => aim.choice === 'turn' && state.mode !== 'hand';
  /** Nobody has chosen yet: offer the compass first, because turning is the point of the game. */
  const inviting = () => aim.choice === null;
  function toAim() {
    aim.recent = [];
    if (inviting() && state.mode !== 'hand') aim.choice = 'turn'; // already switched on in explore mode
    step('aim'); drawAim();
  }
  function drawAim() {
    frame ||= requestAnimationFrame(() => {
      frame = 0;
      const turn = turning(), invite = inviting(), doubt = turn ? state.accuracy ?? 15 : 0;
      dial.draw({ heading: aim.heading, coneDeg: 2, doubtDeg: doubt, draggable: !turn && !invite, blind: invite });
      const note = aim.note || (invite ? 'Hold your phone flat and turn to face the city. The compass will follow you.'
        : !turn ? 'Drag the dial to aim.'
          : state.needsFlat ? 'Hold the phone flat so it can find north.'
            : doubt > 20 ? `The compass is weak (±${Math.round(doubt)}°). Move away from metal, or drag to aim.`
              : `Hold the phone flat and point its top edge at the city. The compass is good to about ±${Math.round(doubt)}°.`);
      if ($('g-aim-note').textContent !== note) $('g-aim-note').textContent = note;
      $('g-lock').textContent = invite ? 'Turn on the compass' : 'Lock my aim';
      $('g-aim-switch').textContent = turn || invite ? 'Drag to aim instead' : 'Aim with the compass';
    });
  }
  const dragInstead = () => { aim.choice = 'drag'; aim.note = ''; drawAim(); };
  let waking = false;
  async function useCompass() {
    if (waking) return;
    aim.note = '';
    if (state.mode === 'hand') {
      waking = true;
      const starting = startCompass(); // must follow the tap directly on iPhones
      aim.note = 'Waking the compass…'; drawAim();
      const problem = await starting;
      waking = false;
      if (problem) { dragInstead(); aim.note = problem; return; }
      aim.note = '';
    }
    aim.choice = 'turn'; drawAim();
  }
  $('g-aim-switch').addEventListener('click', () => (turning() || inviting() ? dragInstead() : useCompass()));
  $('g-lock').addEventListener('click', () => {
    if (inviting()) return useCompass();
    if (waking) return;
    // Tapping nudges the phone, so use the aim from just before the tap.
    if (turning() && aim.recent.length) aim.heading = aim.recent[0].h;
    aim.note = '';
    step('draw'); drawBow();
  });
  $('g-reaim').addEventListener('click', toAim);

  // ---- Bow --------------------------------------------------------------------------------
  // Letting go keeps the draw, so it can be fine-tuned; the Shoot button looses the arrow.
  const bow = $('g-bow');
  bow.innerHTML = `<svg viewBox="-110 0 220 230" aria-hidden="true">
    <path class="string" fill="none" stroke="#33241a" stroke-width="1.4"/><path class="limbs" fill="none" stroke="#33241a" stroke-width="7" stroke-linecap="round"/>
    <path class="limbs inner" fill="none" stroke="#b69c6c" stroke-width="2.5" stroke-linecap="round"/><path d="M0 26V46" stroke="#97291a" stroke-width="10"/>
    <g class="shaft"><path d="M0 0V-104" stroke="#33241a" stroke-width="2.6"/><path d="M0 -122L-6 -101L0 -105L6 -101Z" fill="#97291a" stroke="#33241a" stroke-width=".8"/>
    <path d="M0 -4L-7 4V-10L0 -18L7 -10V4Z" fill="#97291a" stroke="#33241a" stroke-width=".8"/></g><text y="190" font-size="15">Pull down to draw the bow</text></svg>`;
  function drawBow() {
    const pull = kmToDraw(km, MAX_KM), tipX = 96 - 20 * pull, tipY = 78 + 22 * pull, nock = 80 + 125 * pull;
    bow.querySelector('.string').setAttribute('d', `M${-tipX} ${tipY}L0 ${nock}L${tipX} ${tipY}`);
    for (const l of bow.querySelectorAll('.limbs')) l.setAttribute('d', `M${-tipX} ${tipY}C${-tipX + 8} 40 -34 36 0 36C34 36 ${tipX - 8} 40 ${tipX} ${tipY}`);
    bow.querySelector('.shaft').setAttribute('transform', `translate(0 ${nock})`);
    bow.querySelector('text').style.display = pull ? 'none' : '';
    $('g-distance').textContent = fmt(km);
    $('g-shoot').disabled = km <= 0;
    for (const [k, v] of Object.entries({ valuemin: 0, valuemax: Math.round(MAX_KM / perUnit()), valuenow: Math.round(km / perUnit()), valuetext: fmt(km) })) bow.setAttribute(`aria-${k}`, v);
  }
  const setKm = (v) => { km = Math.max(0, Math.min(MAX_KM, v)); drawBow(); };
  const roundTo = (value, unit) => Math.round(value / perUnit() / unit) * unit * perUnit();
  let grab = null;
  bow.addEventListener('pointerdown', (ev) => { bow.setPointerCapture(ev.pointerId); grab = { y: ev.clientY, pull: kmToDraw(km, MAX_KM) }; });
  bow.addEventListener('pointermove', (ev) => {
    if (!grab) return;
    const v = drawToKm(grab.pull + (ev.clientY - grab.y) / (bow.clientHeight * 0.62), MAX_KM);
    setKm(roundTo(v, v / perUnit() < 1000 ? 10 : 50));
  });
  for (const t of ['pointerup', 'pointercancel']) bow.addEventListener(t, () => { grab = null; });
  bow.addEventListener('keydown', (ev) => {
    const by = { ArrowDown: 50, ArrowRight: 50, ArrowUp: -50, ArrowLeft: -50, PageDown: 500, PageUp: -500 }[ev.key];
    if (by) { ev.preventDefault(); setKm(km + by * perUnit()); }
  });
  for (const by of [-100, -10, 10, 100]) {
    const b = Object.assign(document.createElement('button'), { textContent: `${by < 0 ? '−' : '+'}${Math.abs(by)}` });
    b.addEventListener('click', () => setKm(km + by * perUnit()));
    $('g-tune').append(b);
  }

  // ---- Shoot -------------------------------------------------------------------------------
  $('g-shoot').addEventListener('click', async () => {
    if (shooting || !play) return;
    shooting = true;
    const thisGame = play, target = play.targets[play.rounds.length], start = state.start, shot = { start, heading: aim.heading, km };
    const practising = play.kind === 'practice';
    const r = scoreShot({ gazetteer: data().gazetteer, target, ...shot });
    const isNew = !practising && !!r.stamp && !saved.passport[r.stamp];
    if (isNew) saved.passport[r.stamp] = { date: dateKey(new Date()), near: target.name };
    // Record it before the animation, so leaving mid-flight does not give the arrow back.
    play.rounds.push({ name: target.name, score: r.score, missKm: r.missKm });
    save();

    $('g-result').replaceChildren(); $('g-next').hidden = $('g-repeat').hidden = true;
    step('land'); window.scrollTo(0, 0);
    last = null;
    // The globe may still be loading on a slow phone. Wait for it, but not forever.
    const globe = await Promise.race([mapReady, new Promise((resolve) => setTimeout(resolve, 12000))]);
    if (play !== thisGame) return;
    try { await globe?.fly(shot); } catch (err) { console.error(err); }
    if (play !== thisGame) return;
    last = { ...shot, target, landing: r.point };
    showLast();

    const p = (text, cls = '') => Object.assign(document.createElement('p'), { textContent: text, className: cls });
    const score = p(`${num(r.score)} points`, 'score');
    score.append(Object.assign(document.createElement('small'), {
      textContent: r.inCountry ? `${num(r.base)} for distance, 1,000 for hitting ${withArticle(countryName(target.cc))}` : `No country bonus: you missed ${withArticle(countryName(target.cc))}` }));
    const compare = (rows) => {
      const dl = Object.assign(document.createElement('dl'), { className: 'compare' });
      for (const [label, far, deg] of rows) {
        dl.append(Object.assign(document.createElement('dt'), { textContent: `${label}:` }),
          Object.assign(document.createElement('dd'), { textContent: `${fmt(far)} at ${Math.round(deg) % 360}°` }));
      }
      return dl;
    };
    const right = bearing(start, target);
    $('g-result').replaceChildren(score,
      p(`You landed in ${withArticle(r.spot.title)}, ${fmt(r.missKm)} from ${target.name}.`),
      compare([['Your shot', km, aim.heading], [target.name, distance(start, target), right]]),
      ...(isNew ? [p(`New passport stamp: ${countryName(r.stamp)}`, 'new-stamp')] : []));
    if (!practising) $('g-total').textContent = `${num(total())} points`;
    $('g-repeat').hidden = !practising;
    $('g-next').textContent = practising ? 'Go to the challenges' : play.rounds.length < ROUNDS ? 'Next city' : 'See my score';
    $('g-next').hidden = false;
  });
  /** Draws the result, even if the globe only turns up after the score is on screen. */
  function showLast() {
    const shown = last;
    mapReady.then((globe) => { if (last === shown && play && !$('g-land').hidden) globe?.reveal(shown); }).catch(console.error);
  }
  $('g-next').addEventListener('click', () => (play.kind === 'practice' ? home() : play.rounds.length < ROUNDS ? round() : end()));
  $('g-repeat').addEventListener('click', () => practice());

  // ---- End ----------------------------------------------------------------------------------
  function end() {
    $('g-end-title').textContent = play.kind === 'daily' ? 'Today’s challenge' : LEVELS[play.kind].name;
    $('g-end-score').replaceChildren(num(total()), ' ', Object.assign(document.createElement('small'), { textContent: `of ${num(PERFECT * play.rounds.length)}` }));
    $('g-end-rounds').replaceChildren(...play.rounds.map((r) => {
      const li = document.createElement('li');
      li.append(Object.assign(document.createElement('span'), { className: 'name', textContent: r.name }),
        Object.assign(document.createElement('span'), { className: 'far', textContent: num(r.score) }),
        Object.assign(document.createElement('small'), { textContent: `Missed by ${fmt(r.missKm)}` }));
      return li;
    }));
    $('g-share-note').textContent = '';
    panel('end');
    $('g-end-title').focus({ preventScroll: true });
  }
  $('g-share').addEventListener('click', async () => {
    const text = shareText({ title: play.title, scores: play.rounds.map((r) => r.score), url: location.origin + location.pathname });
    try {
      if (navigator.share) await navigator.share({ text });
      else { await navigator.clipboard.writeText(text); $('g-share-note').textContent = 'Your score is copied. Paste it to a friend.'; }
    } catch (err) {
      if (err.name !== 'AbortError') $('g-share-note').textContent = text; // at least show it
    }
  });
  $('g-again').addEventListener('click', home);
  $('g-back').addEventListener('click', () => {
    // The daily game is saved after every arrow and can be finished later. The others are not.
    const wouldLose = !['daily', 'practice'].includes(play.kind) && play.rounds.length > 0 && play.rounds.length < ROUNDS;
    if (!wouldLose || confirm('Leave this challenge? Your score so far will be lost.')) home();
  });

  return {
    home, practice,
    onHeading(h) {
      if (!turning() || !play || $('g-play').hidden || $('g-aim').hidden) return;
      const t = performance.now();
      aim.heading = mod(h, 360);
      aim.recent.push({ t, h: aim.heading });
      while (aim.recent.length > 1 && t - aim.recent[0].t > 400) aim.recent.shift();
      drawAim();
    },
  };
}
