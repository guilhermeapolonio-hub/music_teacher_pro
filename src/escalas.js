/* ================= Escalas e arpejos =================
   Monta automaticamente uma escala ou arpejo a partir da tônica, com
   sugestão de digitação de mão esquerda. As notas entram no cursor com
   a figura rítmica selecionada (seletores na barra superior de ações). */

import { $ } from './dom.js';
import { NOTE_NAMES, STRINGS, SCALES, ARPEGGIOS, MAX_FRET } from './modelo.js';
import { estado, curDur, emModoAluno } from './estado.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';
import { criarEntradaBiblioteca, renderLib } from './biblioteca.js';
import { atualizarPainelEstudos } from './gestorEstudos.js';

/* Nomes das notas em português (só para o nome sugerido do exercício
   gerado — NOTE_NAMES continua em letras p/ os cálculos/selects). */
const NOME_PT = ['Dó', 'Dó#', 'Ré', 'Ré#', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Lá#', 'Si'];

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

/* Constrói os eventos de um tipo (escala/arpejo) a partir de um cursor
   dado, sem tocar no estado — usado tanto para inserir no cursor atual
   quanto para gerar um exercício novo e isolado para a biblioteca. */
function construirEventos(tipo, cursorInicial) {
  const ivs = getIntervalos(tipo);
  if (!ivs) return null;
  const { pos, lo } = scalePositions(parseInt($('scaleRoot').value), ivs);
  if (!pos.length) return null;
  let cursor = cursorInicial;
  const dur = curDur();
  const events = pos.map(p => {
    const lh = p.f === 0 ? '0' : String(Math.min(4, Math.max(1, p.f - lo + 1)));
    const ev = { string: p.s, fret: p.f, start: cursor, dur, rest: false, lh, rh: '' };
    cursor += dur;
    return ev;
  });
  return { events, cursorFinal: cursor };
}

/* Núcleo da inserção: escreve as notas do tipo no cursor. */
function inserirTipo(tipo) {
  if (emModoAluno()) return;
  const built = construirEventos(tipo, estado.cursor);
  if (!built) return;
  snapshot();
  estado.selectedEv = null;
  estado.events.push(...built.events);
  estado.cursor = built.cursorFinal;
  renderTimeline();
}

/* Insere o tipo escolhido no select (botão "Inserir no cursor"). */
export function insertScale() {
  inserirTipo($('scaleType').value);
}

/* Nome sugerido para o exercício gerado (ex.: "Escala Maior em Sol"). */
function nomeGerado(tipo) {
  const root = NOME_PT[parseInt($('scaleRoot').value)] || '';
  const prefixo = SCALES[tipo] ? 'Escala ' : '';
  return `${prefixo}${tipo} em ${root}`;
}

/* "Gerar exercício para a biblioteca": monta a escala/arpejo escolhido
   num exercício NOVO e isolado (sem mexer no que estiver aberto no
   editor) e já salva como um item pronto na biblioteca. */
export function gerarExercicioBiblioteca() {
  if (emModoAluno()) return;
  const tipo = $('scaleType').value;
  const built = construirEventos(tipo, 0);
  if (!built) return;
  const nome = $('exName').value.trim() || nomeGerado(tipo);
  const nivel = $('exNivel') ? $('exNivel').value : '';
  const nomeAula = $('exAula') ? $('exAula').value.trim() : '';
  const id = criarEntradaBiblioteca(nome, nivel, built.events, parseInt($('bpm').value) || 80,
    estado.beatsPerBar, '', nomeAula);
  $('exName').value = '';
  estado.exercicioAtivoId = id;
  /* exercício novo e isolado: sem dica ainda — não herda o que estava
     no editor/modal antes de gerar (evita misturar anotações) */
  estado.anotacao = '';
  const ta = $('anotacaoInput'); if (ta) ta.value = '';
  renderLib();
  atualizarPainelEstudos();
  return id;
}
