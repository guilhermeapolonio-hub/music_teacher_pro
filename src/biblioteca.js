/* ================= Biblioteca de exercícios =================
   Salvar, abrir e excluir exercícios. A persistência passa pelo
   storage.js (nunca localStorage direto aqui). */

import { $ } from './dom.js';
import { estado } from './estado.js';
import { carregarBiblioteca, salvarBiblioteca } from './storage.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';
import { stopPlayback } from './player.js';

/* Salva o exercício atual (nome opcional; gera um por data/hora). */
export function saveExercise() {
  if (!estado.events.length) return;
  const name = $('exName').value.trim() || ('Exercício ' + new Date().toLocaleDateString('pt-BR') + ' ' +
    new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
  const lib = carregarBiblioteca();
  lib.unshift({
    id: Date.now(), name, bpm: parseInt($('bpm').value), sig: estado.beatsPerBar,
    events: JSON.parse(JSON.stringify(estado.events))
  });
  salvarBiblioteca(lib);
  $('exName').value = '';
  renderLib();
}

/* Abre um exercício salvo pelo id. */
export function loadExercise(id) {
  const ex = carregarBiblioteca().find(x => x.id === id);
  if (!ex) return;
  if (estado.playing) stopPlayback();
  snapshot();
  estado.events = JSON.parse(JSON.stringify(ex.events));
  estado.beatsPerBar = ex.sig || 4; $('timeSig').value = estado.beatsPerBar;
  $('bpm').value = ex.bpm || 80; $('bpmVal').textContent = $('bpm').value;
  estado.cursor = estado.events.length ? Math.max(...estado.events.map(e => e.start + e.dur)) : 0;
  estado.selectedEv = null;
  renderTimeline();
}

/* Exclui um exercício salvo. */
export function deleteExercise(id) {
  salvarBiblioteca(carregarBiblioteca().filter(x => x.id !== id));
  renderLib();
}

/* Renderiza a lista de exercícios salvos. */
export function renderLib() {
  const list = $('exList');
  const lib = carregarBiblioteca();
  list.innerHTML = '';
  if (!lib.length) {
    list.innerHTML = '<div class="ex-empty">Nenhum exercício salvo ainda — monte um e clique em Salvar.</div>';
    return;
  }
  lib.forEach(ex => {
    const d = document.createElement('div');
    d.className = 'ex-item';
    const b = document.createElement('b'); b.textContent = ex.name;
    const s = document.createElement('small');
    s.textContent = `${ex.events.filter(e => !e.rest).length} notas · ${ex.bpm} BPM · ${ex.sig}/4`;
    const sp = document.createElement('span'); sp.className = 'sp';
    const open = document.createElement('button'); open.className = 'btn fc-mini'; open.textContent = 'Abrir';
    open.addEventListener('click', () => loadExercise(ex.id));
    const del = document.createElement('button'); del.className = 'btn fc-mini ghost'; del.textContent = '✕'; del.title = 'Excluir';
    del.addEventListener('click', () => deleteExercise(ex.id));
    d.append(b, s, sp, open, del);
    list.appendChild(d);
  });
}
