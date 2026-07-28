/* ================= Edição =================
   Escrita, remoção e edição rítmica dos eventos. Cuida da fidelidade
   física (monofonia por corda) e do desfazer. */

import { $ } from './dom.js';
import { estado, curDur, emModoAluno } from './estado.js';
import { STRINGS, FIGURAS } from './modelo.js';
import { previewSound } from './audio.js';
import { renderTimeline } from './linhaDoTempo.js';
import { flashNota } from './braco.js';
import { atualizarPainelEstudos } from './gestorEstudos.js';

/* Guarda um ponto de desfazer e invalida a âncora de acorde. */
export function snapshot() {
  estado.undoStack.push(JSON.stringify({ events: estado.events, cursor: estado.cursor }));
  if (estado.undoStack.length > 60) estado.undoStack.shift();
  estado.lastNoteStart = null;   /* qualquer edição invalida a âncora de acorde; placeNote redefine */
}

/* Fidelidade física: cada corda é monofônica. Se uma nota invade a
   seguinte na MESMA corda, ela é cortada no ponto onde a nova começa
   (como no instrumento). Duas notas no mesmo instante e mesma corda:
   a mais recente substitui a antiga. Sem mensagens de erro. */
export function normalize() {
  const toRemove = new Set();
  for (let s = 0; s < STRINGS.length; s++) {
    const ns = estado.events.map((e, i) => ({ e, i }))
      .filter(x => !x.e.rest && x.e.string === s)
      .sort((a, b) => a.e.start - b.e.start || a.i - b.i);
    for (let k = 0; k < ns.length - 1; k++) {
      const cur = ns[k], nxt = ns[k + 1];
      if (toRemove.has(cur.i)) continue;
      if (cur.e.start === nxt.e.start) { toRemove.add(cur.i); continue; }
      if (cur.e.start + cur.e.dur > nxt.e.start) cur.e.dur = nxt.e.start - cur.e.start;
    }
  }
  if (toRemove.size) {
    estado.events = estado.events.filter((_, i) => !toRemove.has(i));
    estado.selectedEv = null;
  }
}

/* Escreve uma nota no cursor. Shift (chord) empilha na mesma batida. */
export function placeNote(s, f, cellEl, chord) {
  if (emModoAluno()) return;   /* modo aluno: braço é só leitura */
  snapshot();
  const stack = chord && estado.lastNoteStart !== null;   /* Shift: empilha na mesma batida */
  const start = stack ? estado.lastNoteStart : estado.cursor;
  const novo = { string: s, fret: f, start, dur: curDur(), rest: false, lh: '', rh: '', tec: '', art: '', ghost: false };
  estado.events.push(novo);
  if (!stack) { estado.lastNoteStart = estado.cursor; estado.cursor += curDur(); }
  else estado.lastNoteStart = start;
  cellEl.classList.remove('pulse'); void cellEl.offsetWidth; cellEl.classList.add('pulse');
  previewSound(s, f);
  renderTimeline();
  flashNota(novo);   /* disco acende agora e faz fade após ~1,5s de inatividade */
}

/* Insere uma pausa (silêncio explícito) no cursor. */
export function placeRest() {
  if (emModoAluno()) return;
  snapshot();
  estado.events.push({ string: -1, fret: -1, start: estado.cursor, dur: curDur(), rest: true });
  estado.cursor += curDur();
  renderTimeline();
}

/* Desfaz a última edição. */
export function undo() {
  if (emModoAluno() || !estado.undoStack.length) return;
  const st = JSON.parse(estado.undoStack.pop());
  estado.events = st.events; estado.cursor = st.cursor; estado.selectedEv = null;
  renderTimeline();
}

/* Limpa tudo — inclusive a identidade do exercício (id ativo e dica),
   pra não misturar a anotação de um exercício com a de outro que o
   professor comece a montar do zero em seguida. */
export function clearAll() {
  if (emModoAluno() || (!estado.events.length && estado.cursor === 0)) return;
  snapshot();
  estado.events = []; estado.cursor = 0; estado.selectedEv = null;
  estado.exercicioAtivoId = null;
  estado.anotacao = '';
  const ta = $('anotacaoInput'); if (ta) ta.value = '';
  renderTimeline();
  atualizarPainelEstudos();
}

/* Apaga o evento selecionado. compact=true (Shift+Delete) puxa as
   notas seguintes; padrão deixa o espaço em branco. */
export function deleteSelected(compact) {
  if (emModoAluno() || estado.selectedEv === null) return;
  snapshot();
  const e = estado.events[estado.selectedEv];
  const at = e.start + e.dur, d = e.dur;
  estado.events.splice(estado.selectedEv, 1);
  if (compact) {   /* Shift+Delete: fecha o buraco, tudo desliza pra trás */
    estado.events.forEach(x => { if (x.start >= at) x.start -= d; });
    if (estado.cursor >= at) estado.cursor = Math.max(0, estado.cursor - d);
  }
  /* padrão: o espaço fica em branco — silêncio implícito, a grade de tempo é preservada */
  estado.selectedEv = null;
  renderTimeline();
}

/* ---- Edição rítmica de notas já escritas (ripple edit) ---- */

/* Aplica a figura corrente à nota selecionada, empurrando o restante. */
export function applyDurToSelected() {
  if (emModoAluno()) return;
  const e = estado.events[estado.selectedEv]; if (!e) return;
  const nd = curDur();
  if (nd === e.dur) { renderTimeline(); return; }
  snapshot();
  const oldEnd = e.start + e.dur;
  const delta = nd - e.dur;
  estado.events.forEach(x => { if (x !== e && x.start >= oldEnd) x.start += delta; });  /* cascata */
  if (estado.cursor >= oldEnd) estado.cursor = Math.max(0, estado.cursor + delta);
  e.dur = nd;
  renderTimeline();
}

/* Insere uma pausa logo após a nota selecionada, empurrando o resto. */
export function insertRestAfterSelected() {
  if (emModoAluno()) return;
  const e = estado.events[estado.selectedEv]; if (!e) return;
  snapshot();
  const at = e.start + e.dur, d = curDur();
  estado.events.forEach(x => { if (x.start >= at) x.start += d; });   /* empurra o que vem depois */
  if (estado.cursor >= at) estado.cursor += d;
  estado.events.push({ string: -1, fret: -1, start: at, dur: d, rest: true });
  renderTimeline();
}

/* Ao selecionar um bloco, reflete sua duração nos controles de figura.
   Detecta figura pura ou pontuada (×1,5) a partir das durações válidas. */
export function syncFromSelection() {
  if (estado.selectedEv === null) return;
  const e = estado.events[estado.selectedEv]; if (!e) return;
  const bases = FIGURAS.map(f => f.dur);
  if (bases.includes(e.dur)) { estado.dotted = false; estado.selDur = e.dur; }
  else {
    const base = bases.find(b => Math.round(b * 1.5) === e.dur);   /* pontuada */
    if (base) { estado.dotted = true; estado.selDur = base; }
  }
  $('dotBtn').classList.toggle('sel', estado.dotted);
  document.querySelectorAll('.fig[data-dur]').forEach(x =>
    x.classList.toggle('sel', parseInt(x.dataset.dur) === estado.selDur));
}

/* Move a seleção para o bloco anterior/seguinte (por ordem temporal). */
export function moveSelection(dir) {
  if (emModoAluno() || !estado.events.length) return;
  const order = estado.events.map((e, i) => ({ i, s: e.start })).sort((a, b) => a.s - b.s);
  let pos = order.findIndex(o => o.i === estado.selectedEv);
  if (pos === -1) pos = dir > 0 ? -1 : order.length;
  pos = Math.min(order.length - 1, Math.max(0, pos + dir));
  estado.selectedEv = order[pos].i;
  syncFromSelection();
  renderTimeline();
}

/* Atualiza a dica da seção de figura conforme haja bloco selecionado. */
export function updateFigHint() {
  const h = $('figHint'); if (!h) return;
  if (estado.selectedEv !== null) {
    const e = estado.events[estado.selectedEv];
    h.textContent = e && e.rest
      ? 'editando a pausa selecionada — clique numa figura para mudar sua duração'
      : 'editando a nota selecionada — figuras mudam a duração dela · pausa insere silêncio depois dela';
    h.style.color = 'var(--amber)';
  } else {
    h.textContent = 'a próxima nota escrita terá esta duração';
    h.style.color = '';
  }
}
