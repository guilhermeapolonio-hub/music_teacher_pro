/* ================= Escalas e arpejos =================
   Monta automaticamente uma escala ou arpejo a partir da tônica, com
   sugestão de digitação de mão esquerda. As notas entram no cursor com
   a figura rítmica selecionada (seletores na barra superior de ações). */

import { $ } from './dom.js';
import { NOTE_NAMES, STRINGS, SCALES, SCALE_CATEGORIES, ARPEGGIOS, MAX_FRET, TPB } from './modelo.js';
import { estado, curDur, emModoAluno } from './estado.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';
import { audio, playTone } from './audio.js';

/* Intervalos de um tipo, seja escala ou arpejo. */
export const getIntervalos = tipo => SCALES[tipo] || ARPEGGIOS[tipo] || null;

/* Preenche o select de tônica (visível na toolbar slim do Cabeçote) e o
   select de tipo (escalas agrupadas por categoria pedagógica + arpejos,
   como já era). */
export function populateLibSelects() {
  const r = $('scaleRoot');
  NOTE_NAMES.forEach((n, i) => { const o = document.createElement('option'); o.value = i; o.textContent = n; r.appendChild(o); });
  r.value = 0; /* C — tônica padrão do Harmonia (boot e exercício em branco, ver novoExercicioBtn em controles.js) */

  const t = $('scaleType');
  SCALE_CATEGORIES.forEach(cat => {
    const g = document.createElement('optgroup'); g.label = cat.label;
    cat.nomes.forEach(nome => { const o = document.createElement('option'); o.value = nome; o.textContent = nome; g.appendChild(o); });
    t.appendChild(g);
  });
  const gArp = document.createElement('optgroup'); gArp.label = 'Arpejos';
  Object.keys(ARPEGGIOS).forEach(k => { const o = document.createElement('option'); o.value = k; o.textContent = k; gArp.appendChild(o); });
  t.appendChild(gArp);
}

/* Corda/casa preferidas pra "ancorar" a tônica: corda E; se cair muito
   agudo, começa na corda A. Compartilhado por scalePositions() (posição
   única de inserção) e pelos filtros de padrão do preview no braço. */
function raizPreferida(rootPc) {
  let rootString = 3;
  let rootFret = (rootPc - STRINGS[3].open % 12 + 12) % 12;
  if (rootFret > 8) { rootString = 2; rootFret = (rootPc - STRINGS[2].open % 12 + 12) % 12; }
  return { rootString, rootFret };
}

/* Calcula posições numa região confortável do braço (escala ou arpejo). */
export function scalePositions(rootPc, ivs) {
  const { rootString, rootFret } = raizPreferida(rootPc);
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
   dado, sem tocar no estado. */
function construirEventos(tipo, cursorInicial) {
  const ivs = getIntervalos(tipo);
  if (!ivs) return null;
  const { pos, lo } = scalePositions(parseInt($('scaleRoot').value), ivs);
  if (!pos.length) return null;
  let cursor = cursorInicial;
  const dur = curDur();
  const events = pos.map(p => {
    const lh = p.f === 0 ? '0' : String(Math.min(4, Math.max(1, p.f - lo + 1)));
    const ev = { string: p.s, fret: p.f, start: cursor, dur, rest: false, lh, rh: '', tec: '' };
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

/* "▶️ Tocar Escala": demonstração de áudio da escala/arpejo montado —
   toca a mesma sequência ascendente de scalePositions() (posição
   confortável + oitava) na duração de nota selecionada e no BPM atual,
   via playTone/audio.js direto. Independente do motor de playback
   principal (player.js): não escreve em estado.events, não usa
   estado.playing/schedule() — é só uma prévia sonora pontual, como
   previewSound() já faz para uma nota só. Ignorada durante um Play de
   verdade pra não sobrepor os dois áudios. */
let tocandoEscalaAte = 0;
export function tocarEscala() {
  if (estado.playing) return;
  const ac = audio();
  if (ac.currentTime < tocandoEscalaAte) return;   /* evita sobrepor cliques repetidos */
  const rootPc = parseInt($('scaleRoot').value) || 0;
  const ivs = getIntervalos($('scaleType').value);
  if (!ivs) return;
  const { pos } = scalePositions(rootPc, ivs);
  if (!pos.length) return;
  const secPerTick = 60 / (parseInt($('bpm').value) || 80) / TPB;
  const durSec = curDur() * secPerTick;
  let when = ac.currentTime + 0.05;
  pos.forEach(p => { playTone(p.s, p.f, when, durSec * 0.92); when += durSec; });
  tocandoEscalaAte = when;
}

/* ---- Preview de referência no braço (Cabeçote › "Ver no braço") ----
   Independente do fluxo de inserção acima: não escreve nada na timeline,
   só devolve as posições pra braco.js destacar. */

/* Toda ocorrência da escala no braço inteiro (todas as cordas, casa 0–MAX_FRET). */
export function todasOcorrencias(rootPc, ivs) {
  const out = [];
  for (let s = 0; s < STRINGS.length; s++) {
    for (let f = 0; f <= MAX_FRET; f++) {
      const pc = (STRINGS[s].open + f) % 12;
      if (ivs.includes((pc - rootPc + 12) % 12)) out.push({ s, f });
    }
  }
  return out;
}

/* Filtra a lista de ocorrências por um padrão de digitação:
   '' (nenhum) = escala completa; 'vertical' = a mesma posição confortável
   já usada por scalePositions(); 'horizontal' = uma corda só, casa a casa;
   '3nps'/'2nps' = uma forma ascendente contínua com N notas por corda,
   caminhando da corda da tônica até a mais aguda. */
export function aplicarPadrao(ocorrencias, padrao, rootPc, ivs) {
  if (padrao === 'vertical') return scalePositions(rootPc, ivs).pos;
  const { rootString, rootFret } = raizPreferida(rootPc);
  if (padrao === 'horizontal') return ocorrencias.filter(o => o.s === rootString);
  if (padrao === '3nps' || padrao === '2nps') {
    const n = padrao === '3nps' ? 3 : 2;
    const out = [];
    let pisoFret = rootFret;
    for (let s = rootString; s >= 0; s--) {
      const doCorda = ocorrencias.filter(o => o.s === s && o.f >= pisoFret).sort((a, b) => a.f - b.f).slice(0, n);
      out.push(...doCorda);
      if (doCorda.length) pisoFret = doCorda[doCorda.length - 1].f - 1;
    }
    return out;
  }
  return ocorrencias;
}
