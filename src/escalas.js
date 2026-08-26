/* ================= Escalas e arpejos =================
   Monta automaticamente uma escala ou arpejo a partir da tônica, com
   sugestão de digitação de mão esquerda. As notas entram no cursor com
   a figura rítmica selecionada (seletores na barra superior de ações). */

import { $ } from './dom.js';
import { NOTE_NAMES, STRINGS, SCALES, SCALE_CATEGORIES, ARPEGGIOS, MAX_FRET, TPB } from './modelo.js';
import { estado, curDur, emModoAluno } from './estado.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';

/* Intervalos de um tipo, seja escala ou arpejo. */
export const getIntervalos = tipo => SCALES[tipo] || ARPEGGIOS[tipo] || null;

/* Preenche o select de tônica (visível na toolbar slim do Cabeçote). */
export function populateScaleRoot() {
  const r = $('scaleRoot');
  NOTE_NAMES.forEach((n, i) => { const o = document.createElement('option'); o.value = i; o.textContent = n; r.appendChild(o); });
  r.value = 0; /* C — tônica padrão do Harmonia (boot e exercício em branco, ver novoExercicioBtn em controles.js) */
}

/* Preenche o select de tipo com escalas (agrupadas por categoria
   pedagógica) + arpejos. Extraída à parte pra poder ser rechamada
   depois do boot: o modo Acordes do painel Harmonia (controles.js)
   reaproveita o MESMO <select id="scaleType"> pras qualidades de
   acorde (Maior/Menor/...) e precisa devolver essas opções de escala
   ao voltar pra aba Escalas, sem duplicar #scaleRoot de novo. */
export function populateScaleTypeEscalas() {
  const t = $('scaleType');
  t.innerHTML = '';
  SCALE_CATEGORIES.forEach(cat => {
    const g = document.createElement('optgroup'); g.label = cat.label;
    cat.nomes.forEach(nome => { const o = document.createElement('option'); o.value = nome; o.textContent = nome; g.appendChild(o); });
    t.appendChild(g);
  });
  /* Arpejos SAÍRAM deste dropdown: ganharam aba própria no toggle do
     Harmonia (ver populateScaleTypeArpejos abaixo) — listá-los nos 2
     lugares duplicaria a mesma opção. */
}

/* Aba "Arpejos" do Harmonia: mesmo <select>/mecanismo de Escalas, só a
   fonte muda pra ARPEGGIOS — getIntervalos() já resolve os dois
   (SCALES[tipo] || ARPEGGIOS[tipo]), então preview no braço e inserção
   funcionam sem nenhuma outra mudança. */
export function populateScaleTypeArpejos() {
  const t = $('scaleType');
  t.innerHTML = '';
  Object.keys(ARPEGGIOS).forEach(k => { const o = document.createElement('option'); o.value = k; o.textContent = k; t.appendChild(o); });
}

/* Preenche os dois selects de uma vez — chamada só no boot (main.js). */
export function populateLibSelects() {
  populateScaleRoot();
  populateScaleTypeEscalas();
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

/* Insere o tipo escolhido no select (botão "Inserir no cursor") —
   preset "Escala completa" (padrão ''), único que insere direto sem
   pedir clique de âncora (ver inserirComAncora abaixo pros outros 3).
   Comportamento intocado (ticket: "manter como está"). */
export function insertScale() {
  inserirTipo($('scaleType').value);
}

/* ================= Presets ancorados (Padrão/Horizontal/Indo e
   Voltando) =================
   Ao contrário de scalePositions() acima (1 posição "confortável" fixa,
   usada por "Escala completa"), estes presets percorrem o braço
   corda-a-corda a partir de uma âncora REAL — uma ocorrência da tônica
   que o usuário escolheu clicando no braço (ver escolherAncoraEscala em
   controles.js) ou, só pro preview passivo (aplicarPadrao, mais
   abaixo), a ocorrência padrão (corda mais grave com a tônica).
   Convenção de STRINGS em todo o app: índice 0 = corda mais AGUDA,
   último índice = mais GRAVE (confirmado em instrumentos.js pros 3
   instrumentos) — "percorrer do grave pro agudo" = índice decrescente. */

/* Corda mais grave que tem a tônica disponível — âncora padrão do
   preview passivo (nunca da inserção de verdade, que sempre exige
   clique explícito). */
function cordaMaisGraveComTonica(rootPc) {
  for (let s = STRINGS.length - 1; s >= 0; s--) {
    for (let f = 0; f <= MAX_FRET; f++) {
      if ((STRINGS[s].open + f) % 12 === rootPc) return { s, f };
    }
  }
  return { s: STRINGS.length - 1, f: 0 };
}

/* Baixo — "Padrão": shape FÍSICO fixo de 2 cordas (material pedagógico
   real — Cifra Club), movível por qualquer tônica. NUNCA calculado por
   intervalos da escala (ivs/rootPc ficam sem uso de propósito, só
   mantidos na assinatura pra bater com sequenciaPadraoViolao/
   sequenciaDoPreset) — a afinação do baixo em quartas garante que o
   MESMO desenho de casas funciona pra qualquer tonalidade:
   - corda s0 (âncora, mais grave): tônica, +2, +4 (3 notas)
   - corda s0-1 (vizinha mais aguda): +0, +2, +4, +5, +7 (5 notas)
   Total 8 notas = 1 oitava. Verificado nota-a-nota com C maior partindo
   da corda Lá casa 3: Lá 3(C) 5(D) 7(E), Ré 3(F) 5(G) 7(A) 8(B) 10(C)
   → C-D-E-F-G-A-B-C. */
function sequenciaPadraoBaixo(s0, f0, rootPc, ivs) {
  const OFFSETS_CORDA_ANCORA = [0, 2, 4];
  const OFFSETS_CORDA_VIZINHA = [0, 2, 4, 5, 7];
  const out = [];
  OFFSETS_CORDA_ANCORA.forEach(o => out.push({ s: s0, f: f0 + o }));
  if (s0 - 1 >= 0) OFFSETS_CORDA_VIZINHA.forEach(o => out.push({ s: s0 - 1, f: f0 + o }));
  return out.filter(p => p.f >= 0 && p.f <= MAX_FRET);
}

/* Violão/Guitarra — "Padrão": NÃO força um número fixo de notas por
   corda (era o bug — sempre 3, mesmo pra pentatônica). O número certo
   varia por escala (diatônicas: 3/corda; pentatônicas: 2/corda; blues:
   2-3 variável) e sai sozinho de uma regra física, sem hardcodar
   contagem: em cada corda, a partir do piso (âncora ajustada, mesma
   técnica de continuidade do antigo '3nps'), pega as notas da escala
   que caem numa janela de 4 casas (piso..piso+4 — a extensão
   confortável de uma posição de mão). Escala diatônica tem passos de
   1-2 semitons — 3 graus cabem numa janela de 4 casas antes do 4º
   estourar; pentatônica tem passos maiores (2-3 semitons) — só 2 graus
   cabem. Verificado: C maior → 3/corda nas 6 cordas; Lá pentatônica
   menor → 2/corda nas 6 cordas. */
function sequenciaPadraoViolao(s0, f0, rootPc, ivs) {
  const JANELA = 4;
  const out = [];
  let pisoFret = f0;
  for (let s = s0; s >= 0; s--) {
    const doCorda = [];
    const teto = Math.min(MAX_FRET, pisoFret + JANELA);
    for (let f = pisoFret; f <= teto; f++) {
      const pc = ((STRINGS[s].open + f) % 12 + 12) % 12;
      if (ivs.includes((pc - rootPc + 12) % 12)) doCorda.push({ s, f });
    }
    if (!doCorda.length) continue;
    out.push(...doCorda);
    pisoFret = Math.max(0, doCorda[doCorda.length - 1].f - 1);
  }
  return out;
}

/* Escolhe o algoritmo certo pelo instrumento ativo — Baixo (escala
   completa por corda) vs Violão/Guitarra (3 notas por corda). */
function sequenciaPadrao(s0, f0, rootPc, ivs) {
  const baixo = (estado.instrumentoAtivo || 'baixo') === 'baixo';
  return baixo ? sequenciaPadraoBaixo(s0, f0, rootPc, ivs) : sequenciaPadraoViolao(s0, f0, rootPc, ivs);
}

/* "Horizontal": 1 corda só — a da âncora clicada — da casa mais baixa
   até a mais alta que tenha nota da escala. */
function sequenciaHorizontal(s0, rootPc, ivs) {
  const out = [];
  for (let f = 0; f <= MAX_FRET; f++) {
    const pc = ((STRINGS[s0].open + f) % 12 + 12) % 12;
    if (ivs.includes((pc - rootPc + 12) % 12)) out.push({ s: s0, f });
  }
  return out;
}

/* "Indo e Voltando": Padrão subindo + a MESMA sequência revertida
   (desce de volta), contínua na timeline — 1 inserção só cobre ida e
   volta. */
function sequenciaIdaEVolta(s0, f0, rootPc, ivs) {
  const subindo = sequenciaPadrao(s0, f0, rootPc, ivs);
  return subindo.concat(subindo.slice().reverse());
}

function sequenciaDoPreset(preset, s0, f0, rootPc, ivs) {
  if (preset === 'horizontal') return sequenciaHorizontal(s0, rootPc, ivs);
  if (preset === 'idaEVolta') return sequenciaIdaEVolta(s0, f0, rootPc, ivs);
  return sequenciaPadrao(s0, f0, rootPc, ivs);   /* 'padrao' */
}

/* Ocorrências da tônica no braço inteiro — usadas por controles.js pra
   destacar os pontos clicáveis de "escolher de onde parte" (só quando
   o preset não é "Escala completa", ver escolherAncoraEscala lá). */
export function ocorrenciasDaTonica(rootPc, ivs) {
  return todasOcorrencias(rootPc, ivs).filter(o => (STRINGS[o.s].open + o.f) % 12 === rootPc);
}

/* Constrói e insere a sequência de um preset ancorado numa posição
   REAL escolhida pelo usuário (s0,f0 — sempre uma ocorrência da
   tônica). Mesmo padrão de cursor/duração/snapshot de inserirTipo()
   acima — só a lista de posições muda (vem do preset, não de
   scalePositions()). lh (dedo) calculado por corda, relativo à casa
   mais baixa QUE ESTA SEQUÊNCIA usa naquela corda (mesmo espírito da
   fórmula de construirEventos, sem uma única "região confortável"
   global — aqui cada corda tem sua própria). */
export function inserirComAncora(preset, s0, f0) {
  if (emModoAluno()) return false;
  const rootPc = parseInt($('scaleRoot').value) || 0;
  const ivs = getIntervalos($('scaleType').value);
  if (!ivs) return false;
  const pos = sequenciaDoPreset(preset, s0, f0, rootPc, ivs);
  if (!pos.length) return false;
  const loPorCorda = {};
  pos.forEach(p => { loPorCorda[p.s] = p.s in loPorCorda ? Math.min(loPorCorda[p.s], p.f) : p.f; });
  let cursor = estado.cursor;
  const dur = curDur();
  const events = pos.map(p => {
    const lh = p.f === 0 ? '0' : String(Math.min(4, Math.max(1, p.f - loPorCorda[p.s] + 1)));
    const ev = { string: p.s, fret: p.f, start: cursor, dur, rest: false, lh, rh: '', tec: '' };
    cursor += dur;
    return ev;
  });
  snapshot();
  estado.selectedEv = null;
  estado.events.push(...events);
  estado.cursor = cursor;
  renderTimeline();
  return true;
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

/* Filtra a lista de ocorrências por um preset (preview passivo — a
   inserção de verdade usa inserirComAncora acima, com a âncora
   escolhida pelo clique do usuário, nunca a padrão daqui): '' (nenhum)
   = escala completa; 'padrao'/'horizontal'/'idaEVolta' = mesmos
   algoritmos de sequenciaDoPreset, âncora padrão = corda mais grave
   com a tônica (cordaMaisGraveComTonica) — só pra dar uma referência
   visual antes do clique real. */
export function aplicarPadrao(ocorrencias, padrao, rootPc, ivs) {
  if (!padrao) return ocorrencias;
  const { s: s0, f: f0 } = cordaMaisGraveComTonica(rootPc);
  return sequenciaDoPreset(padrao, s0, f0, rootPc, ivs);
}
