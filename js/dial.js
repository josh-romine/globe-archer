// The compass rose. The card turns under a fixed pointer, like a real compass.
import { mod } from './geo.js';

const POINTS = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
const xy = (deg, r) => [r * Math.sin((deg * Math.PI) / 180), -r * Math.cos((deg * Math.PI) / 180)].map((v) => v.toFixed(2)).join(' ');

function wedge(half, r) {
  const h = Math.min(half, 90);
  return `M0 0L${xy(-h, r)}A${r} ${r} 0 0 1 ${xy(h, r)}Z`;
}

function roseMarkup() {
  let s = '';
  for (let i = 0; i < 32; i++) s += `<path class="rhumb${i % 8 === 0 ? ' main' : ''}" d="M0 0L${xy(i * 11.25, 700)}"/>`;
  s += '<circle r="100" fill="#f5ead0"/><circle r="100" fill="none" stroke="#33241a" stroke-width="1.2"/><circle r="91" fill="none" stroke="#33241a" stroke-width=".5"/>';
  for (let d = 0; d < 360; d += 5) s += `<path d="M${xy(d, 91)}L${xy(d, d % 10 ? 95 : 100)}" stroke="#33241a" stroke-width=".6"/>`;
  s += '<g class="points">';
  // Long points last so they lie over the short ones; each is half inked, half open.
  for (const [offset, step, len, waist] of [[22.5, 45, 44, 13], [45, 90, 58, 13], [0, 90, 70, 14]]) {
    for (let d = offset; d < 360; d += step) {
      const north = len === 70 && d === 0;
      s += `<path d="M0 0L${xy(d, len)}L${xy(d + 22.5 * (len > 50 ? 2 : 1), waist)}Z" fill="${north ? '#97291a' : '#33241a'}" stroke="#33241a" stroke-width=".5"/>`
        + `<path d="M0 0L${xy(d, len)}L${xy(d - 22.5 * (len > 50 ? 2 : 1), waist)}Z" fill="#ecdcb4" stroke="#33241a" stroke-width=".5"/>`;
    }
  }
  s += '</g><g class="letters">';
  POINTS.forEach((p, i) => {
    const big = p.length === 1;
    s += `<text class="${big ? 'major' : 'minor'}" transform="rotate(${i * 45})" y="${big ? -75 : -74}" font-size="${big ? 15 : 9}"${p === 'N' ? ' style="fill:#97291a"' : ''}>${p}</text>`;
  });
  return s + '</g>';
}

export class Dial {
  constructor(el, onTurn) {
    this.el = el;
    this.draggable = false;
    el.innerHTML = `<svg viewBox="-104 -104 208 208" aria-hidden="true"><g class="card">${roseMarkup()}</g>
      <path class="doubt"/><path class="cone"/>
      <g class="arrow" stroke="#33241a" fill="none" stroke-width="2.5"><path d="M0 62V-56M0 62L-8 72M0 62L8 72M0 52L-8 62M0 52L8 62"/><path d="M0 -74L-8 -52L0 -57L8 -52Z" fill="#97291a" stroke-width="1"/></g><path d="M0 -89L-5 -103L5 -103Z" fill="#97291a" stroke="#33241a" stroke-width=".6"/></svg>`;
    this.card = el.querySelector('.card');
    this.cone = el.querySelector('.cone');
    this.doubt = el.querySelector('.doubt');

    const angleAt = (ev) => {
      const b = el.getBoundingClientRect();
      return (Math.atan2(ev.clientX - b.x - b.width / 2, -(ev.clientY - b.y - b.height / 2)) * 180) / Math.PI;
    };
    let grab = null;
    el.addEventListener('pointerdown', (ev) => {
      if (!this.draggable) return;
      el.setPointerCapture(ev.pointerId);
      grab = { angle: angleAt(ev), heading: this.heading };
    });
    el.addEventListener('pointermove', (ev) => {
      if (grab) onTurn(mod(grab.heading - (angleAt(ev) - grab.angle), 360));
    });
    for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, () => { grab = null; });
    el.addEventListener('keydown', (ev) => {
      const step = { ArrowRight: 1, ArrowUp: 1, ArrowLeft: -1, ArrowDown: -1, PageUp: 10, PageDown: -10 }[ev.key];
      if (!step || !this.draggable) return;
      ev.preventDefault();
      onTurn(mod(Math.round(this.heading) + step, 360));
    });
  }

  /** `blind` hides the rose until there is a real heading to show. */
  draw({ heading, coneDeg, doubtDeg, draggable, blind = false }) {
    this.heading = heading;
    this.draggable = draggable;
    this.el.classList.toggle('draggable', draggable);
    this.el.setAttribute('aria-disabled', String(!draggable));
    this.el.classList.toggle('blind', blind);
    this.el.setAttribute('aria-valuenow', blind ? '0' : String(Math.round(heading) % 360));
    this.el.setAttribute('aria-valuetext', blind ? 'compass is off' : `${Math.round(heading) % 360} degrees`);
    this.card.setAttribute('transform', `rotate(${(-heading).toFixed(2)})`);
    if (coneDeg !== this.lastCone) this.cone.setAttribute('d', wedge((this.lastCone = coneDeg), 90));
    const doubt = Math.max(doubtDeg ?? 0, 0) + coneDeg;
    if (doubt !== this.lastDoubt) this.doubt.setAttribute('d', wedge((this.lastDoubt = doubt), 90));
  }
}
