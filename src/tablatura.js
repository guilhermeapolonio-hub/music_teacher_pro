/* ================= Gerador de tablatura =================
   Monta a tab em texto (uma linha por corda) para copiar e colar em
   WhatsApp, e-mail etc. */

import { $ } from './dom.js';
import { STRINGS, TPB } from './modelo.js';
import { estado } from './estado.js';
import { totalTicks } from './linhaDoTempo.js';

/* Gera a tablatura do exercício e abre o modal. */
export function generateTab() {
  if (!estado.events.some(e => !e.rest)) return;
  const T = totalTicks(), CW = 2, bar = estado.beatsPerBar * TPB;
  const lanes = STRINGS.map(() => Array(T * CW).fill('-'));
  const lhLine = Array(T * CW).fill(' '), rhLine = Array(T * CW).fill(' ');
  let hasLH = false, hasRH = false;
  estado.events.forEach(e => {
    if (e.rest) return;
    const col = e.start * CW, s = String(e.fret);
    for (let k = 0; k < s.length && col + k < T * CW; k++) lanes[e.string][col + k] = s[k];
    if (e.lh) { lhLine[col] = e.lh; hasLH = true; }
    if (e.rh) { rhLine[col] = e.rh; hasRH = true; }
  });
  const seg = (arr, sep) => {
    let out = '';
    for (let m = 0; m < T / bar; m++) out += arr.slice(m * bar * CW, (m + 1) * bar * CW).join('') + sep;
    return out;
  };
  const name = $('exName').value.trim() || 'Exercício — Bass Teacher Pro';
  let txt = name + '\n' + $('bpm').value + ' BPM · compasso ' + estado.beatsPerBar + '/4\n\n';
  STRINGS.forEach((st, i) => { txt += st.name + '|' + seg(lanes[i], '|') + '\n'; });
  if (hasLH) txt += 'E ' + seg(lhLine, ' ') + '  <- dedos mao esquerda (1-4, 0=solta)\n';
  if (hasRH) txt += 'D ' + seg(rhLine, ' ') + '  <- mao direita (P/I/M/A)\n';
  $('tabText').value = txt;
  $('tabModal').style.display = 'flex';
}
