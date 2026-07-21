/* ================= Gerador de tablatura =================
   Monta a tab do exercício (uma linha por corda, ritmo preservado pela
   posição das notas). gerarTabDados devolve os dados segmentados por
   compasso — reaproveitados pelo texto (modal) e pelo diagrama exportado. */

import { $ } from './dom.js';
import { STRINGS, TPB } from './modelo.js';
import { estado } from './estado.js';
import { totalTicks } from './linhaDoTempo.js';

/* Dados da tab segmentados por compasso, ou null se não houver notas.
   { cordas:[{nome,bars[]}], lhBars|null, rhBars|null, nBars, barLen, bpm, sig, name } */
export function gerarTabDados() {
  if (!estado.events.some(e => !e.rest)) return null;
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
  const barLen = bar * CW, nBars = T / bar;
  const segBars = arr => {
    const out = [];
    for (let m = 0; m < nBars; m++) out.push(arr.slice(m * barLen, (m + 1) * barLen).join(''));
    return out;
  };
  return {
    cordas: STRINGS.map((st, i) => ({ nome: st.name, bars: segBars(lanes[i]) })),
    lhBars: hasLH ? segBars(lhLine) : null,
    rhBars: hasRH ? segBars(rhLine) : null,
    nBars, barLen,
    bpm: $('bpm').value, sig: estado.beatsPerBar,
    name: ($('exName').value.trim() || 'Exercício — Bass Teacher Pro')
  };
}

/* Texto da tab para copiar/colar (formato idêntico ao anterior). */
export function gerarTabTexto() {
  const d = gerarTabDados();
  if (!d) return null;
  const seg = (bars, sep) => bars.map(b => b + sep).join('');
  let txt = d.name + '\n' + d.bpm + ' BPM · compasso ' + d.sig + '/4\n\n';
  d.cordas.forEach(c => { txt += c.nome + '|' + seg(c.bars, '|') + '\n'; });
  if (d.lhBars) txt += 'E ' + seg(d.lhBars, ' ') + '  <- dedos mao esquerda (1-4, 0=solta)\n';
  if (d.rhBars) txt += 'D ' + seg(d.rhBars, ' ') + '  <- mao direita (P/I/M/A)\n';
  return txt;
}

/* Gera a tablatura do exercício e abre o modal. */
export function generateTab() {
  const txt = gerarTabTexto();
  if (!txt) return;
  $('tabText').value = txt;
  $('tabModal').style.display = 'flex';
}
