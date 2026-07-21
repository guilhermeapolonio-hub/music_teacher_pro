/* ================= Digitação (mãos) =================
   Destaque dos dedos nos diagramas SVG e edição dos dedos (lh/rh) da
   nota selecionada. lh = mão esquerda ('0'-'4'), rh = mão direita
   ('P','I','M','A'). */

import { $ } from './dom.js';
import { STRINGS, noteName } from './modelo.js';
import { estado } from './estado.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';

/* Mapa dedo -> id do elemento SVG. */
const FINGER_MAP = {
  lh: { '1': 'lh1', '2': 'lh2', '3': 'lh3', '4': 'lh4' },
  rh: { 'P': 'rhP', 'I': 'rhI', 'M': 'rhM', 'A': 'rhA' }
};

/* Acende os dedos correspondentes nos diagramas das mãos. */
export function highlightFingers(lh, rh) {
  document.querySelectorAll('.finger.on,.flabel.on').forEach(x => x.classList.remove('on'));
  const mark = id => {
    const el = $(id), lb = $('lb-' + id);
    el && el.classList.add('on');
    lb && lb.classList.add('on');
  };
  if (lh && FINGER_MAP.lh[lh]) mark(FINGER_MAP.lh[lh]);
  if (rh && FINGER_MAP.rh[rh]) mark(FINGER_MAP.rh[rh]);
}

/* Define (ou remove, clicando de novo) um dedo da nota selecionada. */
export function setFinger(kind, val) {
  if (estado.selectedEv === null) return;
  const e = estado.events[estado.selectedEv];
  if (!e || e.rest) return;
  snapshot();
  e[kind] = (e[kind] === val) ? '' : val;   /* clicar de novo remove */
  renderTimeline();
}

/* Sincroniza o painel de digitação com a nota selecionada. */
export function updateFingerUI() {
  const e = estado.selectedEv !== null ? estado.events[estado.selectedEv] : null;
  const active = !!(e && !e.rest);
  $('perNote').classList.toggle('dis', !active);
  document.querySelectorAll('.fbtn[data-lh]').forEach(b => b.classList.toggle('on', active && e.lh === b.dataset.lh));
  document.querySelectorAll('.fbtn[data-rh]').forEach(b => b.classList.toggle('on', active && e.rh === b.dataset.rh));
  $('fingerHint').textContent = active
    ? `definindo dedos da nota ${noteName(e.string, e.fret)} (${STRINGS[e.string].name} · casa ${e.fret}) — use ← → para percorrer a sequência`
    : 'selecione um bloco na linha do tempo para definir os dedos daquela nota';
  if (!estado.playing) highlightFingers(active ? e.lh : '', active ? e.rh : '');
}

/* Alterna I–M na sequência inteira (mão direita). */
export function alternateIM() {
  const notes = estado.events.filter(e => !e.rest).sort((a, b) => a.start - b.start);
  if (!notes.length) return;
  snapshot();
  notes.forEach((e, i) => e.rh = i % 2 === 0 ? 'I' : 'M');
  renderTimeline();
}

/* Limpa toda a digitação (lh/rh) das notas. */
export function clearFingering() {
  if (!estado.events.some(e => e.lh || e.rh)) return;
  snapshot();
  estado.events.forEach(e => { if (!e.rest) { e.lh = ''; e.rh = ''; } });
  renderTimeline();
}
