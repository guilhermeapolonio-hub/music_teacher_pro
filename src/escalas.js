/* ================= Escalas e arpejos =================
   Monta automaticamente uma escala ou arpejo a partir da tônica, com
   sugestão de digitação de mão esquerda. As notas entram no cursor com
   a figura rítmica selecionada. Também alimenta o menu de presets
   rápidos, que preenche o braço com um clique. */

import { $ } from './dom.js';
import { NOTE_NAMES, STRINGS, SCALES, ARPEGGIOS, MAX_FRET } from './modelo.js';
import { estado, curDur } from './estado.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';

/* Presets rápidos exibidos como botões (um clique preenche o braço). */
export const PRESETS = [
  { grupo: 'Escalas', itens: ['Maior', 'Menor natural', 'Pentatônica maior', 'Pentatônica menor', 'Blues'] },
  { grupo: 'Arpejos', itens: ['Arpejo Maior', 'Arpejo Menor', 'Arpejo Maior 7', 'Arpejo Menor 7', 'Arpejo Dominante 7'] }
];

/* Intervalos de um tipo, seja escala ou arpejo. */
export const getIntervalos = tipo => SCALES[tipo] || ARPEGGIOS[tipo] || null;

/* Preenche os selects de tônica e tipo (escalas + arpejos em grupos). */
export function populateLibSelects() {
  const r = $('scaleRoot');
  NOTE_NAMES.forEach((n, i) => { const o = document.createElement('option'); o.value = i; o.textContent = n; r.appendChild(o); });
  r.value = 7; /* G */
  const t = $('scaleType');
  const grupo = (label, obj) => {
    const g = document.createElement('optgroup'); g.label = label;
    Object.keys(obj).forEach(k => { const o = document.createElement('option'); o.value = k; o.textContent = k; g.appendChild(o); });
    t.appendChild(g);
  };
  grupo('Escalas', SCALES);
  grupo('Arpejos', ARPEGGIOS);
}

/* Rótulo curto para os botões de preset (arpejos usam cifra padrão,
   para não colidir com os nomes de escala). */
const ROTULOS = {
  'Menor natural': 'Menor',
  'Pentatônica maior': 'Pent. maior',
  'Pentatônica menor': 'Pent. menor',
  'Arpejo Maior': 'Maj',
  'Arpejo Menor': 'min',
  'Arpejo Maior 7': 'Maj7',
  'Arpejo Menor 7': 'm7',
  'Arpejo Dominante 7': '7',
  'Arpejo Diminuto': 'dim'
};
const rotuloPreset = tipo => ROTULOS[tipo] || tipo;

/* Renderiza o menu de presets rápidos (botões autoconectados). */
export function renderPresets() {
  const cont = $('presetsRapidos');
  if (!cont) return;
  cont.innerHTML = '';
  PRESETS.forEach(g => {
    const row = document.createElement('div');
    row.className = 'preset-row';
    const lbl = document.createElement('span');
    lbl.className = 'preset-grupo';
    lbl.textContent = g.grupo;
    row.appendChild(lbl);
    g.itens.forEach(tipo => {
      const b = document.createElement('button');
      b.className = 'preset-btn';
      b.textContent = rotuloPreset(tipo);
      b.title = `Inserir ${tipo} no cursor`;
      b.addEventListener('click', () => insertPreset(tipo));
      row.appendChild(b);
    });
    cont.appendChild(row);
  });
}

/* Calcula posições numa região confortável do braço (escala ou arpejo). */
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

/* Núcleo da inserção: escreve as notas do tipo no cursor. */
function inserirTipo(tipo) {
  const ivs = getIntervalos(tipo);
  if (!ivs) return;
  const { pos, lo } = scalePositions(parseInt($('scaleRoot').value), ivs);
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

/* Insere o tipo escolhido no select (botão "Inserir no cursor"). */
export function insertScale() {
  inserirTipo($('scaleType').value);
}

/* Insere um preset rápido (botões do menu), usando a tônica atual. */
export function insertPreset(tipo) {
  inserirTipo(tipo);
}
