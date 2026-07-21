/* ================= Biblioteca de escalas =================
   Monta automaticamente uma escala a partir da tônica, com sugestão de
   digitação de mão esquerda. As notas entram no cursor com a figura
   rítmica selecionada. */

import { $ } from './dom.js';
import { NOTE_NAMES, STRINGS, SCALES, MAX_FRET } from './modelo.js';
import { estado, curDur } from './estado.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';

/* Preenche os selects de tônica e tipo de escala. */
export function populateLibSelects() {
  const r = $('scaleRoot');
  NOTE_NAMES.forEach((n, i) => { const o = document.createElement('option'); o.value = i; o.textContent = n; r.appendChild(o); });
  r.value = 7; /* G */
  const t = $('scaleType');
  Object.keys(SCALES).forEach(k => { const o = document.createElement('option'); o.value = k; o.textContent = k; t.appendChild(o); });
}

/* Calcula posições da escala numa região confortável do braço. */
export function scalePositions(rootPc, ivs) {
  /* raiz na corda E; se cair muito agudo, começa na corda A */
  let rootString = 3;
  let rootFret = (rootPc - STRINGS[3].open % 12 + 12) % 12;
  if (rootFret > 8) { rootString = 2; rootFret = (rootPc - STRINGS[2].open % 12 + 12) % 12; }
  const lo = Math.max(0, rootFret - 1), hi = rootFret + 4;
  const rootMidi = STRINGS[rootString].open + rootFret;
  const out = [];
  ivs.concat([12]).forEach(iv => {
    const m = rootMidi + iv;
    let best = null;
    for (let s = rootString; s >= 0; s--) {
      const f = m - STRINGS[s].open;
      if (f < 0 || f > MAX_FRET) continue;
      const dist = f < lo ? lo - f : (f > hi ? f - hi : 0);
      if (dist === 0) { best = { s, f }; break; }
      if (!best || dist < best.dist) best = { s, f, dist };
    }
    if (best) out.push(best);
  });
  return { pos: out, lo };
}

/* Insere a escala selecionada no cursor. */
export function insertScale() {
  const { pos, lo } = scalePositions(parseInt($('scaleRoot').value), SCALES[$('scaleType').value]);
  if (!pos.length) return;
  snapshot();
  estado.selectedEv = null;
  pos.forEach(p => {
    const lh = p.f === 0 ? '0' : String(Math.min(4, Math.max(1, p.f - lo + 1)));
    estado.events.push({ string: p.s, fret: p.f, start: estado.cursor, dur: curDur(), rest: false, lh, rh: '' });
    estado.cursor += curDur();
  });
  renderTimeline();
}
