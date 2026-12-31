// The welcome scroll: how to play, in four short pages.
const INK = '#33241a', RED = '#97291a', PAPER = '#f5ead0', SEA = '#a9c0ae';
const art = (body) => `<svg viewBox="0 0 240 130" aria-hidden="true" fill="none" stroke="${INK}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;

const PAGES = [
  { title: 'Welcome to Longshot',
    art: art(`<clipPath id="globe"><circle cx="120" cy="150" r="103"/></clipPath><circle cx="120" cy="150" r="104" fill="${SEA}"/>
      <g clip-path="url(#globe)" fill="#ecdcb4" stroke-width="1.6"><path d="M10 96c20-22 46-34 66-30 12 3 6 14 16 18s8 14-4 18-8 18-20 22-14 20-24 22-30-20-34-50Z"/><path d="M150 72c8-12 30-14 50-2s34 40 30 74c-16 4-24-10-38-10s-10-14-24-18-26-30-18-44Z"/><path d="M112 56c4-5 14-4 16 1s-8 9-13 7-5-5-3-8Z"/></g>
      <circle cx="120" cy="150" r="104"/><path d="M66 86C82 14 150 8 176 74" stroke="${RED}" stroke-width="3" stroke-dasharray="1 7"/><path d="M181 90l-13-12 8-3 7-7Z" fill="${RED}" stroke="${RED}"/><circle cx="66" cy="90" r="5" fill="${INK}"/>`),
    text: ['You are given the name of a faraway city. Turn to face it, estimate the distance, and shoot an arrow over the horizon.',
      'The closer your arrow lands, the more points you score. You earn a bonus for hitting the right country.'] },
  { title: 'Hold your phone flat',
    art: art(`<path d="M84 112 104 58h40l20 54Z" fill="${PAPER}" stroke-width="3"/><path d="M96 103l14-38h28l14 38Z" fill="${SEA}" stroke-width="1.5"/><path d="M124 96V74" stroke="${RED}" stroke-width="3"/><path d="M124 66l-6 11h12Z" fill="${RED}" stroke="${RED}"/>
      <path d="M124 50V26" stroke="${RED}" stroke-width="3" stroke-dasharray="1 7"/><path d="M106 18v-8h8v8M114 18V4h9v14M123 18V8h8v10M131 18v-6h9v6M100 18h46"/>
      <path d="M62 96c-10-22 0-46 18-56M80 40l-11 1M80 40l-3 11M186 96c10-22 0-46-18-56M168 40l11 1M168 40l3 11" stroke-width="2.4"/>`),
    text: ['Rest your phone flat on your palm and turn your whole body until its top edge points toward the city. Use the compass directions to guide you, then tap “Lock my aim”.',
      'Choose Allow when your phone asks to use its motion sensors. Metal and magnetic cases can throw the compass off. You can also drag the dial instead.'] },
  { title: 'Draw your bow',
    art: art(`<path d="M62 52C70 22 100 18 120 18s50 4 58 34" stroke-width="7"/><path d="M62 52 120 100l58-48" stroke-width="1.5"/><path d="M120 100V14" stroke-width="2.6"/><path d="M120 2l-6 14h12Z" fill="${RED}"/><path d="M120 98l-7 7V93l7-7 7 7v12Z" fill="${RED}" stroke-width="1"/>
      <path d="M204 40v62M204 102l-7-9M204 102l7-9" stroke="${RED}" stroke-width="3"/>`),
    text: ['Pull the bow down to set the distance. The farther you pull, the farther your arrow flies, right up to the other side of the world.',
      'Fine-tune the distance with the buttons, then tap “Shoot”. You get one arrow for each city.'] },
  { title: 'Try a practice shot',
    art: art(`<circle cx="120" cy="66" r="54" fill="${PAPER}"/><circle cx="120" cy="66" r="37" fill="${SEA}"/><circle cx="120" cy="66" r="19" fill="${RED}"/><path d="M196 14 128 60" stroke-width="3"/><path d="M196 14l2-10M196 14l10 2M188 19l2-10M188 19l10 2" stroke="${RED}" stroke-width="2.4"/>`),
    text: ['Shoot a practice arrow to get the feel of it. Practice never counts toward your scores or your passport.',
      'You can open this scroll again from the main screen by tapping “How to play”.'] },
];

export function createTutorial({ onPractice }) {
  const box = document.getElementById('tutorial');
  box.innerHTML = `<div class="scroll">
    <div class="roller" aria-hidden="true"></div>
    <div class="sheet"><button class="close" aria-label="Close"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 3l14 14M17 3 3 17" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg></button>
      <div class="page" aria-live="polite"><div class="art"></div><h2 id="tutorial-title"></h2><div class="words"></div></div>
      <p class="steps" aria-hidden="true">${PAGES.map(() => '<i></i>').join('')}</p>
      <button class="primary wide next"></button><button class="wide plain other"></button></div>
    <div class="roller" aria-hidden="true"></div></div>`;
  const $ = (s) => box.querySelector(s);
  let page = 0;

  function draw() {
    const p = PAGES[page], last = page === PAGES.length - 1;
    $('.art').innerHTML = p.art;
    $('h2').textContent = p.title;
    $('.words').replaceChildren(...p.text.map((t) => Object.assign(document.createElement('p'), { textContent: t })));
    box.querySelectorAll('.steps i').forEach((d, i) => d.classList.toggle('on', i === page));
    $('.next').textContent = last ? 'Take a practice shot' : 'Next';
    $('.other').textContent = last ? 'Skip practice' : 'Back';
    $('.other').style.visibility = page ? 'visible' : 'hidden';
    $('.page').scrollTop = 0;
  }
  $('.close').addEventListener('click', () => box.close());
  $('.next').addEventListener('click', () => {
    if (page < PAGES.length - 1) { page++; return draw(); }
    box.close(); onPractice();
  });
  $('.other').addEventListener('click', () => {
    if (page === PAGES.length - 1) return box.close();
    page--; draw();
  });
  return { open() { page = 0; draw(); if (!box.open) box.showModal(); $('.next').focus({ preventScroll: true }); } };
}
