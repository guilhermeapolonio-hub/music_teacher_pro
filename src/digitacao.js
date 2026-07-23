/* ================= Digitação (mãos) =================
   Destaque dos dedos nos diagramas SVG e edição da nota selecionada:
   lh (dedo mão esquerda '0'-'4'), rh (mão direita: dedo/palhetada/ataque),
   art (articulação da mão esquerda) e ghost (nota abafada). */

import { $ } from './dom.js';
import { STRINGS, noteName } from './modelo.js';
import { estado, emModoAluno } from './estado.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';

/* Mapa dedo -> id do marcador flutuante na foto da mão. */
const FINGER_MAP = {
  lh: { '1': 'lh1', '2': 'lh2', '3': 'lh3', '4': 'lh4' },
  rh: { 'P': 'rhP', 'I': 'rhI', 'M': 'rhM', 'A': 'rhA' }
};

/* Acende o marcador do dedo correspondente (borda/brilho neon) sobre a
   foto da mão. A foto em si permanece inalterada. */
export function highlightFingers(lh, rh) {
  document.querySelectorAll('.marcador.on').forEach(x => x.classList.remove('on'));
  const mark = id => { const el = $(id); if (el) el.classList.add('on'); };
  if (lh && FINGER_MAP.lh[lh]) mark(FINGER_MAP.lh[lh]);
  if (rh && FINGER_MAP.rh[rh]) mark(FINGER_MAP.rh[rh]);
}

/* Define (ou remove, clicando de novo) uma propriedade da nota
   selecionada (lh, rh ou art — todos campos de valor único). */
export function setFinger(kind, val) {
  if (emModoAluno() || estado.selectedEv === null) return;
  const e = estado.events[estado.selectedEv];
  if (!e || e.rest) return;
  snapshot();
  e[kind] = (e[kind] === val) ? '' : val;   /* clicar de novo remove */
  renderTimeline();
}

/* Articulação da mão esquerda (slide/ligado/vibrato/bend). */
export function setArticulacao(val) {
  setFinger('art', val);
}

/* Marca/desmarca a nota selecionada como ghost note (abafada). */
export function toggleGhost() {
  if (emModoAluno() || estado.selectedEv === null) return;
  const e = estado.events[estado.selectedEv];
  if (!e || e.rest) return;
  snapshot();
  e.ghost = !e.ghost;
  renderTimeline();
}

/* Sincroniza o painel de digitação com a nota selecionada. */
export function updateFingerUI() {
  const e = estado.selectedEv !== null ? estado.events[estado.selectedEv] : null;
  const active = !!(e && !e.rest);
  $('perNote').classList.toggle('dis', !active);
  document.querySelectorAll('.fbtn[data-lh]').forEach(b => b.classList.toggle('on', active && e.lh === b.dataset.lh));
  document.querySelectorAll('.fbtn[data-rh]').forEach(b => b.classList.toggle('on', active && e.rh === b.dataset.rh));
  document.querySelectorAll('.fbtn[data-art]').forEach(b => b.classList.toggle('on', active && e.art === b.dataset.art));
  const gb = $('ghostBtn'); if (gb) gb.classList.toggle('on', active && !!e.ghost);
  $('fingerHint').textContent = active
    ? `editando a nota ${noteName(e.string, e.fret)} (${STRINGS[e.string].name} · casa ${e.fret}) — dedos, articulação, mão direita e ghost · ← → percorre a sequência`
    : 'selecione um bloco na linha do tempo para definir os dedos daquela nota';
  if (!estado.playing) highlightFingers(active ? e.lh : '', active ? e.rh : '');
}

/* Alterna I–M na sequência inteira (mão direita). */
export function alternateIM() {
  if (emModoAluno()) return;
  const notes = estado.events.filter(e => !e.rest).sort((a, b) => a.start - b.start);
  if (!notes.length) return;
  snapshot();
  notes.forEach((e, i) => e.rh = i % 2 === 0 ? 'I' : 'M');
  renderTimeline();
}

/* Limpa toda a digitação, articulações e ghosts das notas. */
export function clearFingering() {
  if (emModoAluno() || !estado.events.some(e => e.lh || e.rh || e.art || e.ghost)) return;
  snapshot();
  estado.events.forEach(e => { if (!e.rest) { e.lh = ''; e.rh = ''; e.art = ''; e.ghost = false; } });
  renderTimeline();
}
