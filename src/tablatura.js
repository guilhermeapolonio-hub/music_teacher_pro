/* ================= Gerador de tablatura =================
   Monta a tab do exercício (uma linha por corda, ritmo preservado pela
   posição das notas). Resolução adaptativa: a coluna vale o maior divisor
   comum das durações/posições/limites de compasso, então a tab fica
   compacta mesmo com TPB fino ou compassos de fórmulas diferentes.
   Reflete ghost (X), articulações (/, L, ~, b) e a técnica de mão
   direita. gerarTabDados é reaproveitado pelo texto e pelo export. */

import { $ } from './dom.js';
import { STRINGS, rhSimbolo, tecSimbolo, artSimbolo } from './modelo.js';
import { estado } from './estado.js';
import { totalTicks, getMedidas } from './linhaDoTempo.js';

const gcd = (a, b) => { a = Math.abs(a) | 0; b = Math.abs(b) | 0; while (b) { [a, b] = [b, a % b]; } return a || 1; };

/* Rótulo de compasso da peça inteira: fórmula única (todas as medidas
   iguais) ou "variado" quando há troca no meio (compasso alternado). */
export function rotuloCompasso(medidas) {
  const primeira = medidas[0];
  const unica = medidas.every(m => m.num === primeira.num && m.den === primeira.den);
  return unica ? `${primeira.num}/${primeira.den}` : 'variado';
}

/* Dados da tab segmentados por compasso (cada um com sua própria
   fórmula — ver getMedidas()), ou null se não houver notas.
   { cordas:[{nome,bars[]}], lhBars|null, rhBars|null, tecBars|null,
     nBars, barLen, temArt, temGhost, bpm, sigTexto, name } */
export function gerarTabDados() {
  const notas = estado.events.filter(e => !e.rest);
  if (!notas.length) return null;
  const medidas = getMedidas();
  const T = totalTicks(), CW = 2;
  /* unidade = mdc dos starts/durs das notas E dos limites de cada
     medida — garante que toda fronteira de compasso caia numa borda
     de coluna, mesmo com fórmulas diferentes entre medidas. */
  let unit = medidas[0].ticks;
  medidas.forEach(m => { unit = gcd(unit, m.startTick); unit = gcd(unit, m.ticks); });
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
  /* cada medida corta sua própria fatia das colunas — não existe mais
     um único "barLen" fixo pra peça inteira, já que compassos podem
     ter fórmulas diferentes entre si. */
  const segBars = arr => medidas.map(m => {
    const c0 = (m.startTick / unit) * CW, c1 = ((m.startTick + m.ticks) / unit) * CW;
    return arr.slice(c0, c1).join('');
  });
  const barLen = Math.max(...medidas.map(m => (m.ticks / unit) * CW));   /* maior compasso, só p/ estimar largura do layout no export */
  return {
    cordas: STRINGS.map((st, i) => ({ nome: st.name, bars: segBars(lanes[i]) })),
    lhBars: hasLH ? segBars(lhLine) : null,
    rhBars: hasRH ? segBars(rhLine) : null,
    tecBars: hasTec ? segBars(tecLine) : null,
    nBars: medidas.length, barLen, temArt, temGhost,
    bpm: $('bpm').value, sigTexto: rotuloCompasso(medidas),
    name: ($('exName').value.trim() || 'Exercício — Bass Teacher Pro')
  };
}

/* Texto da tab para copiar/colar. */
export function gerarTabTexto() {
  const d = gerarTabDados();
  if (!d) return null;
  const seg = (bars, sep) => bars.map(b => b + sep).join('');
  let txt = d.name + '\n' + d.bpm + ' BPM · compasso ' + d.sigTexto + '\n\n';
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
