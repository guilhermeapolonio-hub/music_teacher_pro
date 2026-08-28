/* ================= Edição =================
   Escrita, remoção e edição rítmica dos eventos. Cuida da fidelidade
   física (monofonia por corda) e do desfazer. */

import { $ } from './dom.js';
import { estado, curDur, emModoAluno, pxPerTick } from './estado.js';
import { STRINGS, FIGURAS, duracoesTuplet, TL_LABEL_W } from './modelo.js';
import { previewSound } from './audio.js';
import { renderTimeline, getMedidas, ticksPorPulso } from './linhaDoTempo.js';
import { flashNota, vibrarCorda } from './braco.js';
import { atualizarPainelEstudos } from './gestorEstudos.js';

/* Guarda um ponto de desfazer e invalida a âncora de acorde.
   acordesFaixa entra no MESMO snapshot de events: a marcação de acorde
   da faixa (gravada logo após o placeChord, que snapshotou antes das
   notas) é desfeita junto das notas num único Ctrl+Z — operação
   atômica, sem passo extra. */
export function snapshot() {
  estado.undoStack.push(JSON.stringify({ events: estado.events, cursor: estado.cursor, acordesFaixa: estado.acordesFaixa, repeticoes: estado.repeticoes }));
  if (estado.undoStack.length > 60) estado.undoStack.shift();
  estado.lastNoteStart = null;   /* qualquer edição invalida a âncora de acorde; placeNote redefine */
}

/* A Linha do Tempo acompanha a construção (ticket "6 ajustes", item 1):
   depois de cada inserção (nota/acorde/pausa), rola o #tlScroll pra
   manter o PONTO DE INSERÇÃO (estado.cursor, onde a próxima nota vai
   cair) visível — mesma fórmula tick→px e mesma zona de leitura (~30%
   da largura) da rolagem do playback (player.js) e do destaque de
   compasso (controles.js). Só rola quando o cursor saiu da janela
   visível — construção dentro da tela não mexe no scroll do professor. */
function manterCursorVisivelNaTimeline() {
  const sc = $('tlScroll');
  if (!sc || !sc.clientWidth) return;
  const px = TL_LABEL_W + estado.cursor * pxPerTick();
  if (px < sc.scrollLeft + 20 || px > sc.scrollLeft + sc.clientWidth - 40) {
    sc.scrollLeft = Math.max(0, px - sc.clientWidth * 0.3);
  }
}

/* Nota é o DESTINO de uma ligadura (hammer-on/pull-off) ou slide: a
   nota anterior na MESMA corda termina exatamente onde esta começa e
   está marcada com art 'ligado' ou 'slide'. Usada só pela síntese de
   áudio (ver playTone em audio.js/schedule em player.js) pra suavizar o
   ataque da nota de destino — nunca re-ataca o envelope, como acontece
   de verdade num hammer-on/pull-off/slide (a corda não é pinçada de
   novo). */
export function ehDestinoDeLigacao(e) {
  if (e.rest) return false;
  return estado.events.some(x => !x.rest && x.string === e.string && x.start + x.dur === e.start
    && (x.art === 'ligado' || x.art === 'slide'));
}

/* ---- Adicionar/excluir COMPASSO inteiro (botões da Linha do Tempo,
   modo Moderna — ver controles.js/index.html). Mexem em estado.events
   (deslocando starts) e em estado.compassos (lista esparsa de fórmulas,
   índices por compasso — ver construirMedidas em linhaDoTempo.js);
   ambos com snapshot() único = 1 passo de Desfazer. ---- */

/* Fórmula vigente num índice de compasso, pela mesma regra de herança
   esparsa de construirMedidas (última entrada <= idx). */
function formulaEm(compassos, idx) {
  let atual = null;
  compassos.slice().sort((a, b) => a.atCompasso - b.atCompasso)
    .forEach(c => { if (c.atCompasso <= idx) atual = c; });
  return atual;
}

/* Compasso que contém o cursor (fallback: o último). */
function compassoDoCursor() {
  const medidas = getMedidas();
  return medidas.find(m => estado.cursor >= m.startTick && estado.cursor < m.startTick + m.ticks)
    || medidas[medidas.length - 1];
}

/* Insere um compasso VAZIO na posição do cursor: o compasso atual e
   tudo dali pra frente (notas inclusas) andam um compasso inteiro. A
   fórmula do novo é a VIGENTE naquele ponto (mesma herança do compasso
   alternado); se havia uma MUDANÇA de fórmula exatamente ali, ela
   continua valendo do novo compasso em diante (a entrada re-ancora no
   mesmo índice — o novo compasso nominal usa a fórmula que o compasso
   empurrado tinha). Devolve o índice do compasso novo (pro feedback
   visual do chamador). */
export function inserirCompassoNoCursor() {
  if (emModoAluno()) return null;
  const m = compassoDoCursor();
  const ticksNovo = m.num * ticksPorPulso(m.den);   /* tamanho NOMINAL da fórmula (nunca o truncado da anacruse) */
  snapshot();
  estado.events.forEach(e => { if (e.start >= m.startTick) e.start += ticksNovo; });
  const haviaMudancaAqui = estado.compassos.some(c => c.atCompasso === m.index);
  estado.compassos = estado.compassos.map(c => c.atCompasso >= m.index ? { ...c, atCompasso: c.atCompasso + 1 } : c);
  if (haviaMudancaAqui) estado.compassos.push({ atCompasso: m.index, num: m.num, den: m.den });
  estado.compassos.sort((a, b) => a.atCompasso - b.atCompasso);
  estado.repeticoes = deslocarRepeticoes(estado.repeticoes, idx => idx >= m.index ? idx + 1 : idx);   /* sinais de repetição acompanham os compassos empurrados */
  estado.selectedEv = null;
  estado.selectedRange = null;
  renderTimeline();
  return m.index;
}

/* Alterna um sinal de repetição no compasso do CURSOR (botões ‖:/:‖/
   1ª/2ª da Linha do Tempo, ver controles.js). campo: 'start' | 'end' |
   1 | 2 (voltas são mutuamente exclusivas — marcar a outra troca,
   marcar a mesma desmarca). Entrada some do mapa quando fica vazia.
   snapshot() = 1 passo de Desfazer, igual aos irmãos de compasso.
   Devolve o índice do compasso marcado (feedback do chamador). */
export function alternarRepeticao(campo) {
  if (emModoAluno()) return null;
  const m = compassoDoCursor();
  snapshot();
  const rep = { ...(estado.repeticoes[m.index] || {}) };
  if (campo === 'start') rep.start = !rep.start;
  else if (campo === 'end') rep.end = !rep.end;
  else rep.volta = rep.volta === campo ? 0 : campo;
  const novo = { ...estado.repeticoes };
  if (rep.start || rep.end || rep.volta) novo[m.index] = rep;
  else delete novo[m.index];
  estado.repeticoes = novo;
  renderTimeline();
  return m.index;
}

/* Re-indexa o mapa esparso de sinais de repetição (estado.repeticoes)
   quando compassos são inseridos/excluídos — mesma disciplina de
   deslocamento que compassos/events recebem acima. mapear devolve o
   índice novo, ou null pra descartar a marca (compasso excluído). */
function deslocarRepeticoes(rep, mapear) {
  const novo = {};
  Object.keys(rep || {}).forEach(k => {
    const idx = mapear(parseInt(k, 10));
    if (idx != null) novo[idx] = rep[k];
  });
  return novo;
}

/* Exclui o compasso do cursor com todas as notas dele; o resto recua e
   fecha o espaço. Confirmação SÓ quando há notas no compasso (perda
   real); vazio sai direto. O compasso seguinte preserva a própria
   fórmula ao assumir o índice (re-ancorada se a herança esparsa mudaria
   ela). Excluir o compasso 0 com anacruse zera a anacruse junto — o
   compasso truncado era exatamente o excluído. */
export function excluirCompassoNoCursor() {
  if (emModoAluno()) return;
  const medidas = getMedidas();
  const m = compassoDoCursor();
  const ini = m.startTick, fim = m.startTick + m.ticks;
  const notas = estado.events.filter(e => !e.rest && e.start >= ini && e.start < fim).length;
  if (notas > 0 && !confirm(`Excluir o compasso ${m.index + 1} com ${notas} nota(s)? Essa ação pode ser desfeita com Desfazer.`)) return;
  const seguinte = medidas[m.index + 1] || null;
  snapshot();
  estado.events = estado.events.filter(e => !(e.start >= ini && e.start < fim));
  estado.events.forEach(e => { if (e.start >= fim) e.start -= m.ticks; });
  estado.compassos = estado.compassos.filter(c => c.atCompasso !== m.index)
    .map(c => c.atCompasso > m.index ? { ...c, atCompasso: c.atCompasso - 1 } : c);
  if (seguinte) {
    const vigente = formulaEm(estado.compassos, m.index);
    if (!vigente || vigente.num !== seguinte.num || vigente.den !== seguinte.den) {
      estado.compassos.push({ atCompasso: m.index, num: seguinte.num, den: seguinte.den });
    }
  }
  if (!estado.compassos.some(c => c.atCompasso === 0)) {
    estado.compassos.push({ atCompasso: 0, num: m.num, den: m.den });   /* nunca ficar sem fórmula base */
  }
  estado.compassos.sort((a, b) => a.atCompasso - b.atCompasso);
  estado.repeticoes = deslocarRepeticoes(estado.repeticoes,
    idx => idx === m.index ? null : (idx > m.index ? idx - 1 : idx));   /* marca do compasso excluído vai junto; o resto recua */
  if (m.index === 0 && estado.anacrusia > 0) {
    estado.anacrusia = 0;
    const anEl = $('anacruseSelect'); if (anEl) anEl.value = '0';
  }
  if (estado.cursor >= fim) estado.cursor -= m.ticks;
  else if (estado.cursor >= ini) estado.cursor = ini;
  estado.selectedEv = null;
  estado.selectedRange = null;
  renderTimeline();
}

/* Espelho pra FRENTE de ehDestinoDeLigacao, só pro slide: a nota
   CONTÍGUA seguinte na mesma corda (mesma regra estrita de
   contiguidade das ligaduras visuais, ver desenharLigaduras em
   linhaDoTempo.js) — o áudio usa pra automatizar o portamento do
   slide até a altura de destino (ver dispararSample em samples.js;
   player.js passa o midi alvo em opts.alvoMidi). null = slide sem
   destino real (nota final/isolada): toca sem portamento. */
export function alvoDeSlide(e) {
  if (e.rest || e.art !== 'slide') return null;
  return estado.events.find(x => !x.rest && x.string === e.string && x.start === e.start + e.dur) || null;
}

/* Mesma busca de alvoDeSlide, pro Hammer-on/Pull-off (art 'ligado') —
   destino usado pra escolher o sample real de hammer-on (par exato
   origem→destino, ver dispararHammer em samples.js/playTone em
   audio.js) quando o intervalo é ascendente. null = ligado sem destino
   real (nota final/isolada) ou descendente (pull-off, banco não tem
   sample dedicado — cai na nota normal em legato, como já era). */
export function alvoDeLigado(e) {
  if (e.rest || e.art !== 'ligado') return null;
  return estado.events.find(x => !x.rest && x.string === e.string && x.start === e.start + e.dur) || null;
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
    estado.selectedRange = null;
  }
}

/* Duração da PRÓXIMA nota/pausa a escrever — a do tupleto armado, se
   houver um em andamento (ver estado.tupletArmado/duracoesTuplet em
   modelo.js), senão curDur(). */
function proximaDuracao() {
  return estado.tupletArmado ? estado.tupletArmado.durs[estado.tupletArmado.idx] : curDur();
}

/* Marca o evento com o tuplet armado, se houver — mas só CONSOME um
   slot do grupo (avança/desarma) quando chamado por avancarTuplet();
   uma nota empilhada (acorde) na mesma batida leva a mesma marcação
   sem tomar um novo slot, já que ocupa o mesmo instante. */
function tagTuplet(evento) {
  if (estado.tupletArmado) evento.tuplet = { grupo: estado.tupletArmado.grupo, n: estado.tupletArmado.n };
}
function avancarTuplet() {
  if (!estado.tupletArmado) return;
  estado.tupletArmado.idx++;
  if (estado.tupletArmado.idx >= estado.tupletArmado.n) {
    estado.tupletArmado = null;   /* grupo completo: desarma sozinho */
    const b = $('figures').querySelector('.fig.tuplet.armado');   /* sincroniza o botão, que só sabe alternar .armado no click */
    if (b) b.classList.remove('armado');
  }
}

/* ---- Palhetada automática (coluna PLT, Violão/Guitarra): Alternada
   (estado.palhetadaAlternada) e/ou Sweep (estado.sweepAtivo), ambas
   configs do EXERCÍCIO inteiro, combináveis. Iteração POR BATIDA
   (grupo de notas no mesmo start): acorde/double-stop é UMA palhetada.

   calcularPalhetada() é o núcleo puro — devolve um Map evento→seta com
   o que os toggles ativos ditariam, sem tocar em nada (usado também
   pelo aviso de sobrescrita em controles.js, via
   contarPalhetadasSobrescritas, pra contar ANTES de aplicar):

   - TRECHO DE SWEEP (só com Sweep ativo): 3+ batidas consecutivas de
     nota SIMPLES, cada corda adjacente à anterior (delta ±1 no índice
     de STRINGS), direção constante. Grave→aguda (índice caindo — o
     "descendo as cordas" do jargão) = ↓ pra todas; aguda→grave = ↑.
     Na ponta onde a direção inverte, a nota do pico pertence ao trecho
     NOVO (recebe a seta da direção que se inicia ali) — os trechos são
     varridos em ordem e o posterior sobrescreve a nota de fronteira.
     O trecho NÃO avança o alternador da Alternada.
   - FORA de trecho de sweep: com Alternada ativa, ↓↑ sequencial com o
     contador CONTÍNUO (segue de onde estava antes do trecho de sweep,
     nunca reinicia); só Sweep ativa, a batida fica INTOCADA (mantém o
     rh manual que tiver).

   recalcularPalhetada() aplica o Map — chamada na ativação dos toggles
   (controles.js) e após cada inserção enquanto qualquer um está ativo
   (placeNote/placeChord abaixo); sem snapshot próprio (roda dentro da
   ação que já snapshotou). Desativar não recalcula nada (as notas
   mantêm o último rh). ---- */
function calcularPalhetada() {
  const setas = new Map();
  if (!estado.palhetadaAlternada && !estado.sweepAtivo) return setas;
  const notas = estado.events.filter(e => !e.rest).sort((a, b) => a.start - b.start);
  /* batidas: [{start, notas[]}] em ordem */
  const batidas = [];
  notas.forEach(e => {
    const b = batidas[batidas.length - 1];
    if (b && b.start === e.start) b.notas.push(e);
    else batidas.push({ start: e.start, notas: [e] });
  });

  /* 1) marca as batidas que pertencem a um trecho de sweep */
  const setaSweep = new Array(batidas.length).fill(null);
  if (estado.sweepAtivo) {
    let i = 0;
    while (i < batidas.length - 1) {
      const passo = k => {   /* delta de corda entre batidas simples adjacentes (null = quebra o trecho) */
        if (batidas[k].notas.length !== 1 || batidas[k + 1].notas.length !== 1) return null;
        const d = batidas[k + 1].notas[0].string - batidas[k].notas[0].string;
        return (d === 1 || d === -1) ? d : null;
      };
      const d0 = passo(i);
      if (d0 === null) { i++; continue; }
      let fim = i + 1;
      while (fim < batidas.length - 1 && passo(fim) === d0) fim++;
      /* trecho = batidas i..fim (fim-i passos); 3+ notas = 2+ passos */
      if (fim - i >= 2) {
        /* STRINGS é aguda→grave: índice CAINDO = grave→aguda = ↓ */
        const seta = d0 < 0 ? '↓' : '↑';
        for (let k = i; k <= fim; k++) setaSweep[k] = seta;
        /* a fronteira (batida `fim`) pode abrir o trecho seguinte na
           direção oposta — recomeça NELA (trecho posterior sobrescreve
           a seta do pico, regra da ponta). */
        i = fim;
      } else i = fim;
    }
  }

  /* 2) percorre as batidas: sweep ganha a seta da varredura (sem mexer
     no alternador); fora disso, Alternada alterna com contador
     contínuo, ou (só Sweep) deixa intocada. */
  let dir = '↑';   /* pré-estado: a 1ª batida alternada vira ↓ */
  batidas.forEach((b, k) => {
    if (setaSweep[k] !== null) {
      b.notas.forEach(e => setas.set(e, setaSweep[k]));
      return;
    }
    if (!estado.palhetadaAlternada) return;   /* só Sweep: fora de trecho, mantém o que está */
    dir = (dir === '↓') ? '↑' : '↓';
    b.notas.forEach(e => setas.set(e, dir));
  });
  return setas;
}

/* Quantas notas com rh definido manualmente seriam SOBRESCRITAS (valor
   diferente) pelos toggles ativos — pro aviso de confirmação em
   controles.js, calculado ANTES de aplicar. */
export function contarPalhetadasSobrescritas() {
  let n = 0;
  calcularPalhetada().forEach((seta, e) => { if (e.rh && e.rh !== seta) n++; });
  return n;
}

export function recalcularPalhetada() {
  calcularPalhetada().forEach((seta, e) => { e.rh = seta; });
}

/* Escreve uma nota no cursor. Shift (chord) empilha na mesma batida. */
export function placeNote(s, f, cellEl, chord) {
  if (emModoAluno()) return;   /* modo aluno: braço é só leitura */
  /* A âncora de acorde é lida ANTES do snapshot — snapshot() a zera
     (semântica "qualquer edição invalida a âncora"), e ler depois
     matava o empilhamento por Shift+clique pra sempre (bug corrigido
     no ticket "double stop"): stack nunca era true. A ordem do
     snapshot em si não muda — continua antes de qualquer mutação. */
  const ancora = estado.lastNoteStart;
  snapshot();
  const stack = chord && ancora !== null;   /* Shift: empilha na mesma batida */
  const start = stack ? ancora : estado.cursor;
  const dur = proximaDuracao();
  const novo = { string: s, fret: f, start, dur, rest: false, lh: '', rh: '', tec: '', art: '', ghost: false };
  tagTuplet(novo);
  estado.events.push(novo);
  if (estado.palhetadaAlternada || estado.sweepAtivo) recalcularPalhetada();   /* toggle(s) de palhetada ativo(s): nota nova entra no cálculo (mesma ação/undo desta inserção) */
  if (!stack) { estado.lastNoteStart = estado.cursor; estado.cursor += dur; avancarTuplet(); }
  else estado.lastNoteStart = start;
  cellEl.classList.remove('pulse'); void cellEl.offsetWidth; cellEl.classList.add('pulse');
  previewSound(s, f);
  renderTimeline();
  manterCursorVisivelNaTimeline();
  flashNota(novo);   /* disco acende agora e faz fade após ~1,5s de inatividade */
  vibrarCorda(s, f);   /* corda "treme" no braço vetorial — ver braco.js */
}

/* Escreve um ACORDE (várias notas simultâneas, uma por corda) no
   cursor — mesmo mecanismo de placeNote acima, só que todas as notas
   compartilham o mesmo `start` e o cursor avança UMA vez só (a
   duração do acorde inteiro, não por corda — do contrário cada corda
   viraria uma nota sequencial, não um acorde). `chord` (Shift, mesmo
   nome/convenção de placeNote) empilha o acorde inteiro na mesma
   batida da última nota/acorde escrito, em vez de avançar o cursor —
   double-stop de acorde inteiro, mesma ideia do double-stop nota-a-
   nota. Usada pela inserção de "chip" de acorde pré-programado (ver
   acordes.js) — recebe já resolvido em pares {string,fret} (sem 'x'/
   'mute', esses nunca viram evento). */
export function placeChord(notas, chord) {
  if (emModoAluno()) return;
  if (!notas.length) return;
  const ancora = estado.lastNoteStart;   /* antes do snapshot, mesmo motivo de placeNote */
  snapshot();
  const stack = chord && ancora !== null;
  const start = stack ? ancora : estado.cursor;
  const dur = proximaDuracao();
  const novos = notas.map(({ string: s, fret: f }) => {
    const novo = { string: s, fret: f, start, dur, rest: false, lh: '', rh: '', tec: '', art: '', ghost: false };
    tagTuplet(novo);
    return novo;
  });
  estado.selectedEv = null;
  estado.events.push(...novos);
  if (estado.palhetadaAlternada || estado.sweepAtivo) recalcularPalhetada();   /* idem placeNote — o acorde inteiro vira UMA palhetada da sequência (e quebra trecho de sweep) */
  if (!stack) { estado.lastNoteStart = estado.cursor; estado.cursor += dur; avancarTuplet(); }
  else estado.lastNoteStart = start;
  notas.forEach(({ string: s, fret: f }) => {
    const cellEl = document.querySelector(`#fretboard .cell[data-s="${s}"][data-f="${f}"]`);
    if (cellEl) { cellEl.classList.remove('pulse'); void cellEl.offsetWidth; cellEl.classList.add('pulse'); }
    previewSound(s, f);
  });
  renderTimeline();
  manterCursorVisivelNaTimeline();
  novos.forEach(novo => flashNota(novo));
  notas.forEach(({ string: s, fret: f }) => vibrarCorda(s, f));
}

/* Insere uma pausa (silêncio explícito) no cursor. */
export function placeRest() {
  if (emModoAluno()) return;
  snapshot();
  const dur = proximaDuracao();
  const novo = { string: -1, fret: -1, start: estado.cursor, dur, rest: true };
  tagTuplet(novo);
  estado.events.push(novo);
  estado.cursor += dur;
  avancarTuplet();
  renderTimeline();
  manterCursorVisivelNaTimeline();
}

/* Shift+clique na Linha do Tempo: seleciona o intervalo CONTÍGUO (por
   tempo de início) entre a nota-âncora já selecionada e a nota alvo —
   inclui pausas no meio do caminho (podem fazer parte do grupo de
   tupleto, como já acontece na escrita direta) e notas empilhadas no
   mesmo instante (acorde). Usado só pra aplicar/desfazer tupleto
   retroativamente (ver aplicarTupletNaSelecao) — não mexe em
   estado.selectedEv nem no restante da edição de nota única. */
export function selecionarIntervalo(anchorI, targetI) {
  const a = estado.events[anchorI], b = estado.events[targetI];
  if (!a || !b) return;
  const lo = Math.min(a.start, b.start), hi = Math.max(a.start, b.start);
  estado.selectedRange = estado.events
    .map((e, i) => ({ i, s: e.start }))
    .filter(o => o.s >= lo && o.s <= hi)
    .sort((x, y) => x.s - y.s)
    .map(o => o.i);
}

/* Tupleto retroativo sobre estado.selectedRange (Linha do Tempo): se as
   notas selecionadas AINDA NÃO são um tupleto, agrupa — mesmo cálculo
   do armamento pra frente (duracoesTuplet(n, m, unidade)), só que a
   `unidade` vem da duração ATUAL da 1ª nota selecionada (assume que a
   seleção é uniforme, ex. 3 colcheias) em vez de curDur(), pra
   funcionar direto sobre o que já está escrito sem depender do que
   estiver marcado no seletor de duração. Isso COMPRIME as notas pro
   tempo do tupleto (3 colcheias = 3×480 vira Tercina de Colcheia =
   960 no total, não continua em 1440) — só funciona se a quantidade
   selecionada bater com o `n` da razão clicada (ex.: 3 notas pro botão
   Tercina), senão não faz nada. Se JÁ são um tupleto, desfaz: cada
   nota volta a uma duração-base "padrão" (curDur()) e perde a
   marcação — a inversa pedida no spec ("desmarcar restaura a métrica
   padrão"). */
export function aplicarTupletNaSelecao(n, m) {
  const idxs = estado.selectedRange;
  if (!idxs || !idxs.length) return;
  const evs = idxs.map(i => estado.events[i]);
  snapshot();
  if (evs.every(e => e.tuplet)) {
    evs.forEach(e => { e.dur = curDur(); delete e.tuplet; });
  } else {
    if (idxs.length !== n) { estado.undoStack.pop(); return; }   /* contagem não bate com a razão — não aplica, nem gasta o snapshot */
    const unidade = evs[0].dur;
    const durs = duracoesTuplet(n, m, unidade);
    const grupo = 'tup-' + Date.now();
    evs.forEach((e, k) => { e.dur = durs[k]; e.tuplet = { grupo, n }; });
  }
  normalize();
  estado.selectedRange = null;
  estado.selectedEv = null;
  renderTimeline();
}

/* "Preencher pausas": materializa pausas explícitas (rest:true) nos
   vãos em branco entre eventos já escritos, do início até o cursor.
   Não mexe no espaço IMPLÍCITO depois do cursor (não é um vão deixado
   pelo professor, é só o que ainda não foi escrito) — espaço em branco
   continua válido sem isso (ver CLAUDE.md); é uma conveniência pra
   quem quer pausas explícitas na tab/exportação. */
export function preencherPausas() {
  if (emModoAluno()) return;
  const fim = estado.cursor;
  if (fim <= 0) return;
  const todos = estado.events.slice().sort((a, b) => a.start - b.start);
  const vaos = [];
  let cursor = 0;
  todos.forEach(e => {
    if (e.start > cursor) vaos.push({ start: cursor, dur: e.start - cursor });
    cursor = Math.max(cursor, e.start + e.dur);
  });
  if (cursor < fim) vaos.push({ start: cursor, dur: fim - cursor });
  if (!vaos.length) return;
  snapshot();
  vaos.forEach(v => estado.events.push({ string: -1, fret: -1, start: v.start, dur: v.dur, rest: true }));
  renderTimeline();
}

/* Desfaz a última edição. */
export function undo() {
  if (emModoAluno() || !estado.undoStack.length) return;
  const st = JSON.parse(estado.undoStack.pop());
  estado.events = st.events; estado.cursor = st.cursor; estado.selectedEv = null;
  estado.selectedRange = null;
  estado.acordesFaixa = st.acordesFaixa || [];
  estado.repeticoes = st.repeticoes || {};
  renderTimeline();
}

/* Limpa tudo — inclusive a identidade do exercício (id ativo e dica),
   pra não misturar a anotação de um exercício com a de outro que o
   professor comece a montar do zero em seguida. */
export function clearAll() {
  if (emModoAluno()) return;
  const nadaParaLimpar = !estado.events.length && estado.cursor === 0 && !estado.acordesFaixa.length;
  estado.labelMode = 'vazio';   /* Limpar sempre reseta o braço pro modo Vazio, mesmo sem nada pra apagar — ver CLAUDE.md/estado.js */
  if (nadaParaLimpar) { renderTimeline(); return; }
  snapshot();
  estado.events = []; estado.cursor = 0; estado.selectedEv = null;
  estado.selectedRange = null;
  estado.acordesFaixa = [];
  estado.repeticoes = {};
  estado.exercicioAtivoId = null;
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
  estado.selectedRange = null;
  if (!estado.events.length) estado.labelMode = 'vazio';   /* apagou a última nota — braço volta pro modo Vazio */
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

/* ---- Alça de duração (arrastar a borda direita do bloco na Linha do
   Tempo — ver linhaDoTempo.js) ----
   Mesma filosofia de "cascata" do applyDurToSelected: o resto do
   exercício desliza junto, nunca sobrepõe. resizeCtx guarda os valores
   ORIGINAIS (dur/start de cada evento posterior) no início do arrasto,
   pra cada passo do mousemove recalcular a partir do zero (delta sobre
   o original) em vez de acumular erro sobre o frame anterior. */
let resizeCtx = null;

/* Chamado uma vez no mousedown da alça: tira o snapshot de desfazer
   (o arrasto inteiro vira UM único undo) e guarda o estado original.
   Devolve false se não há o que arrastar (pausa, ou índice inválido). */
export function iniciarResizeSelecionado(i) {
  const e = estado.events[i];
  if (!e || e.rest) return false;
  snapshot();
  estado.selectedEv = i;
  estado.selectedRange = null;
  const oldEnd = e.start + e.dur;
  resizeCtx = {
    i, dur0: e.dur, start0: e.start, cursor0: estado.cursor,
    posteriores: estado.events
      .map((x, xi) => ({ xi, start: x.start }))
      .filter(o => o.xi !== i && o.start >= oldEnd)
  };
  return true;
}

/* Chamado a cada passo do arrasto com a duração candidata (o snap nas
   durações válidas é do chamador) — nunca abaixo de 1 tick.
   isolado=true (Alt segurado na alça): SÓ a duração desta nota muda —
   posteriores e cursor voltam pros starts originais (o contexto guarda
   os valores do início do arrasto justamente pra permitir alternar de
   modo em pleno arrasto sem acumular erro). Sobreposição resultante em
   CORDA DIFERENTE passa a soar junto; na MESMA corda a regra física do
   corte (normalize) continua valendo, como em toda edição. */
export function atualizarResizeSelecionado(novaDur, isolado) {
  if (!resizeCtx) return;
  const e = estado.events[resizeCtx.i];
  if (!e) return;
  const dur = Math.max(1, novaDur);
  const delta = isolado ? 0 : dur - resizeCtx.dur0;
  e.dur = dur;
  resizeCtx.posteriores.forEach(p => { estado.events[p.xi].start = p.start + delta; });
  const oldEnd0 = resizeCtx.start0 + resizeCtx.dur0;
  estado.cursor = resizeCtx.cursor0 >= oldEnd0 ? Math.max(0, resizeCtx.cursor0 + delta) : resizeCtx.cursor0;
}

/* Mouseup: encerra o arrasto e sincroniza os controles de figura com a
   duração final (mesmo comportamento de clicar na nota — syncFromSelection). */
export function finalizarResizeSelecionado() {
  if (!resizeCtx) return;
  resizeCtx = null;
  syncFromSelection();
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

/* ================= Seleção múltipla e ações em massa =================
   Shift+clique na Linha do Tempo já monta estado.selectedRange (ver
   selecionarIntervalo acima) — as funções daqui só CONSOMEM esse
   intervalo pra aplicar uma ação a todas as notas de uma vez, quando a
   Barra de Ações Flutuante aparece (ver atualizarBarraSelecaoMultipla
   em linhaDoTempo.js). */

/* Índices "selecionados agora": o intervalo múltiplo, se houver, senão
   a nota única selecionada — usado pelo copiar/colar, que faz sentido
   mesmo com 1 nota só (as ações em massa propriamente ditas exigem 2+,
   checado em cada função abaixo). */
function indicesSelecionados() {
  if (estado.selectedRange && estado.selectedRange.length) return estado.selectedRange;
  if (estado.selectedEv !== null) return [estado.selectedEv];
  return [];
}

/* Notas (sem pausas) da seleção múltipla atual — miolo comum das ações
   de digitação em massa abaixo. Vazio se a seleção tiver só pausas. */
function notasDaSelecao() {
  return indicesSelecionados().map(i => estado.events[i]).filter(e => e && !e.rest);
}

/* Aplica um campo de digitação (lh/rh/art) a TODAS as notas
   selecionadas de uma vez — mesma semântica de TOGGLE do setFinger
   single (digitacao.js): se todas já têm exatamente esse valor, limpa;
   senão aplica em todas (inclusive nas que tinham outro valor). Usada
   pela barra lateral de Digitação em modo "aplicar à seleção" (ver
   wiring em controles.js + updateFingerUI em digitacao.js). */
export function aplicarDigitacaoEmMassa(kind, val) {
  if (emModoAluno()) return;
  if (indicesSelecionados().length < 2) return;
  const notas = notasDaSelecao();
  if (!notas.length) return;
  snapshot();
  const todasJa = notas.every(e => e[kind] === val);
  notas.forEach(e => { e[kind] = todasJa ? '' : val; });
  renderTimeline();
}

/* Aplica uma técnica de ataque (S/Pop/PM) a TODAS as notas selecionadas
   de uma vez — pausas são ignoradas, sem erro. Mesmo toggle e mesmos
   efeitos colaterais do setTecnicaAtaque single (digitacao.js): ao
   LIGAR, zera ghost e sugere o dedo MD padrão (Slap = polegar,
   Pop = indicador) nas notas ainda sem dedo; todas já com a técnica →
   limpa. */
export function aplicarTecnicaEmMassa(tec) {
  if (emModoAluno()) return;
  if (indicesSelecionados().length < 2) return;
  const notas = notasDaSelecao();
  if (!notas.length) return;
  snapshot();
  const todasJa = notas.every(e => e.tec === tec);
  notas.forEach(e => {
    e.tec = todasJa ? '' : tec;
    if (!todasJa) {
      e.ghost = false;
      if (!e.rh) {
        if (tec === 'S') e.rh = 'P';
        else if (tec === 'Pop') e.rh = 'I';
      }
    }
  });
  renderTimeline();
}

/* Alterna ghost note em todas as notas selecionadas — toggle igual ao
   toggleGhost single (digitacao.js): todas já ghost → desmarca; senão
   marca todas (zerando a técnica de ataque de cada uma — o ghost
   domina visualmente sobre ela, ver tecnicaDe em braco.js; manter os
   dois juntos só confundiria). */
export function marcarGhostEmMassa() {
  if (emModoAluno()) return;
  if (indicesSelecionados().length < 2) return;
  const notas = notasDaSelecao();
  if (!notas.length) return;
  snapshot();
  const todasJa = notas.every(e => e.ghost);
  notas.forEach(e => {
    e.ghost = !todasJa;
    if (!todasJa) e.tec = '';
  });
  renderTimeline();
}

/* Remove todas as notas selecionadas de uma vez — o espaço fica em
   branco (mesma filosofia do Delete de uma nota só, ver deleteSelected). */
export function excluirSelecaoEmMassa() {
  if (emModoAluno()) return;
  const idxs = indicesSelecionados();
  if (idxs.length < 2) return;
  snapshot();
  const remover = new Set(idxs);
  estado.events = estado.events.filter((_, i) => !remover.has(i));
  estado.selectedEv = null;
  estado.selectedRange = null;
  if (!estado.events.length) estado.labelMode = 'vazio';   /* apagou a seleção inteira — braço volta pro modo Vazio */
  renderTimeline();
}

/* ---- Copiar/Colar (Ctrl+C/Ctrl+V) ----
   Clipboard só em memória (não é dado de estudo — nunca passa por
   storage.js), com os tempos normalizados a partir do início da
   seleção, pra colar em qualquer ponto do cursor sem carregar a
   posição original. */
let clipboard = null;

/* Copia a seleção atual (intervalo múltiplo ou a nota única) — inclui
   pausas, que fazem parte do "trecho" tanto quanto as notas. */
export function copiarSelecao() {
  const idxs = indicesSelecionados();
  if (!idxs.length) return;
  const evs = idxs.map(i => estado.events[i]).filter(Boolean).sort((a, b) => a.start - b.start);
  if (!evs.length) return;
  const inicio = evs[0].start;
  clipboard = evs.map(e => ({ ...JSON.parse(JSON.stringify(e)), start: e.start - inicio }));
}

/* Cola o trecho copiado a partir do cursor, empilhando ao final dos
   eventos (normalize(), chamado no início do próximo renderTimeline(),
   resolve qualquer sobreposição na mesma corda — mesma regra de corte
   de sempre). O cursor avança pro fim do trecho colado, como ao
   escrever notas normalmente. */
export function colarNoCursor() {
  if (emModoAluno() || !clipboard || !clipboard.length) return;
  snapshot();
  const base = estado.cursor;
  let fim = base;
  clipboard.forEach(e => {
    const novo = JSON.parse(JSON.stringify(e));
    novo.start = base + e.start;
    delete novo.tuplet;   /* fora do contexto original, o agrupamento de tupleto não se preserva sozinho */
    estado.events.push(novo);
    fim = Math.max(fim, novo.start + novo.dur);
  });
  estado.cursor = fim;
  estado.selectedEv = null;
  estado.selectedRange = null;
  renderTimeline();
}
