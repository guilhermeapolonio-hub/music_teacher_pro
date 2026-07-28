/* ================= Gerador de tablatura =================
   Monta a tab do exercício (uma linha por corda, ritmo preservado pela
   posição das notas). Resolução adaptativa: a coluna vale o maior divisor
   comum das durações/posições, então a tab fica compacta mesmo com o
   TPB fino (16). Reflete ghost (X), articulações (/, L, ~, b) e a técnica
   de mão direita. gerarTabDados é reaproveitado pelo texto e pelo export. */

import { $ } from './dom.js';
import { STRINGS, TPB, rhSimbolo, tecSimbolo, artSimbolo } from './modelo.js';
import { estado } from './estado.js';
import { totalTicks } from './linhaDoTempo.js';

const gcd = (a, b) => { a = Math.abs(a) | 0; b = Math.abs(b) | 0; while (b) { [a, b] = [b, a % b]; } return a || 1; };

/* Dados da tab segmentados por compasso, ou null se não houver notas.
   { cordas:[{nome,bars[]}], lhBars|null, rhBars|null, nBars, barLen,
     temArt, temGhost, bpm, sig, name } */
export function gerarTabDados() {
  const notas = estado.events.filter(e => !e.rest);
  if (!notas.length) return null;
  const T = totalTicks(), barTicks = estado.beatsPerBar * TPB, CW = 2;
  /* unidade = mdc do compasso com todos os starts e durs (tab compacta) */
  let unit = barTicks;
  notas.forEach(e => { unit = gcd(unit, e.start); unit = gcd(unit, e.dur); });
  const cols = T / unit, largura = cols * CW;
  const lanes = STRINGS.map(() => Array(largura).fill('-'));
  const lhLine = Array(largura).fill(' '), rhLine = Array(largura).fill(' '), tecLine = Array(largura).fill(' ');
  let hasLH = false, hasRH = false, hasTec = false, temArt = false, temGhost = false;
  estado.events.forEach(e => {
    if (e.rest) return;
    const col = (e.start / unit) * CW;
    const casa = (e.ghost ? 'X' : String(e.fret)) + artSimbolo(e.art);
    for (let k = 0; k < casa.length && col + k < largura; k++) lanes[e.string][col + k] = casa[k];
    if (e.ghost) temGhost = true;
    if (e.art) temArt = true;
    if (e.lh) { lhLine[col] = e.lh; hasLH = true; }
    const rs = rhSimbolo(e.rh);
    if (rs) { for (let k = 0; k < rs.length && col + k < largura; k++) rhLine[col + k] = rs[k]; hasRH = true; }
    const ts = tecSimbolo(e.tec);
    if (ts) { for (let k = 0; k < ts.length && col + k < largura; k++) tecLine[col + k] = ts[k]; hasTec = true; }
  });
  const colsPerBar = barTicks / unit, barLen = colsPerBar * CW, nBars = T / barTicks;
  const segBars = arr => {
    const out = [];
    for (let m = 0; m < nBars; m++) out.push(arr.slice(m * barLen, (m + 1) * barLen).join(''));
    return out;
  };
  return {
    cordas: STRINGS.map((st, i) => ({ nome: st.name, bars: segBars(lanes[i]) })),
    lhBars: hasLH ? segBars(lhLine) : null,
    rhBars: hasRH ? segBars(rhLine) : null,
    tecBars: hasTec ? segBars(tecLine) : null,
    nBars, barLen, temArt, temGhost,
    bpm: $('bpm').value, sig: estado.beatsPerBar,
    name: ($('exName').value.trim() || 'Exercício — Bass Teacher Pro')
  };
}

/* Texto da tab para copiar/colar. */
export function gerarTabTexto() {
  const d = gerarTabDados();
  if (!d) return null;
  const seg = (bars, sep) => bars.map(b => b + sep).join('');
  let txt = d.name + '\n' + d.bpm + ' BPM · compasso ' + d.sig + '/4\n\n';
  d.cordas.forEach(c => { txt += c.nome + '|' + seg(c.bars, '|') + '\n'; });
  if (d.lhBars) txt += 'E ' + seg(d.lhBars, ' ') + '  <- dedos mao esquerda (1-4, 0=solta)\n';
  if (d.rhBars) txt += 'D ' + seg(d.rhBars, ' ') + '  <- mao direita (dedo P/I/M/A ou palheta v/^)\n';
  if (d.tecBars) txt += 'T ' + seg(d.tecBars, ' ') + '  <- tecnica de ataque (S=slap, P=pop, PM=palm mute)\n';
  if (d.temArt || d.temGhost) {
    const leg = [];
    if (d.temArt) leg.push('/ slide', 'L ligado', '~ vibrato', 'b bend');
    if (d.temGhost) leg.push('X ghost note');
    txt += '\nlegenda: ' + leg.join(' · ') + '\n';
  }
  return txt;
}

/* Gera a tablatura do exercício e abre o modal. */
export function generateTab() {
  const txt = gerarTabTexto();
  if (!txt) return;
  $('tabText').value = txt;
  $('tabModal').style.display = 'flex';
}
