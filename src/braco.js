/* ================= Braço do instrumento =================
   Renderiza o braço sobre a foto real do Fender Jazz Bass (uma foto por
   visão, recorte fechado no braço), com as bolinhas de notas
   posicionadas por cálculo — nunca em grade fixa. As cordas de aço da
   própria foto são o único elemento visual de corda (nenhuma linha CSS
   sobreposta). Duas visões: 'player' (instrumentista) e 'teacher'
   (professor de frente / aluno) — cada uma com sua própria calibração e
   sua própria imagem; a troca de visão troca a foto e recalcula tudo
   (inclusive a ordem das cordas, via stringOrder()). */

import { $ } from './dom.js';
import { STRINGS, TPB, MAX_FRET, noteName, intervaloDe, rhSimbolo, artSimbolo } from './modelo.js';
import { estado, stringOrder, emModoAluno } from './estado.js';
import { placeNote } from './edicao.js';

const SVGNS = 'http://www.w3.org/2000/svg';

/* ================= Calibração da foto (inspeção de pixel) =================
   Coordenadas em FRAÇÃO (0–1) da largura/altura NATURAL de cada foto.
   Obtidas inspecionando os pixels reais das imagens em public/assets/:
   detectada a faixa de madeira do braço (topo/base do fretboard) e o
   ponto em que ela termina de um lado (pestana) e do outro (última casa
   visível, tratada como casa 21 para fins do grid do app). Se o
   enquadramento de uma foto nova mudar, ajuste só os números abaixo —
   o resto (posição de cada casa 1–21 e o leque das cordas) é sempre
   recalculado pela física real da escala, nunca chumbado por casa. */
const CALIBRACAO = {
  player: {
    img: '/assets/baixo_braço_intrumentista.jpg',
    imgW: 1339, imgH: 260,
    OFFSET_NUT_X: 0.0329,        /* pestana (casa 0) — braço à esquerda, corpo à direita */
    OFFSET_FRET21_X: 0.9843,     /* casa 21 (junção braço/corpo), validada por detecção real dos trastes */
    CORDAS_Y_NUT:    [0.3516, 0.4342, 0.5200, 0.6012],  /* G, D, A, E na pestana (topo → base) */
    CORDAS_Y_BRIDGE: [0.2478, 0.3907, 0.5223, 0.6576]   /* G, D, A, E na casa 21 */
  },
  teacher: {
    img: '/assets/baixo_braço_aluno_2.jpg',
    imgW: 1634, imgH: 440,
    OFFSET_NUT_X: 0.8654,        /* pestana (casa 0) — braço à direita, corpo à esquerda */
    OFFSET_FRET21_X: 0.3367,     /* casa 21 (junção braço/corpo) */
    CORDAS_Y_NUT:    [0.4283, 0.4706, 0.5200, 0.5652],
    CORDAS_Y_BRIDGE: [0.3989, 0.4662, 0.5356, 0.6073]
  }
};

const calibracaoAtual = () => CALIBRACAO[estado.view] || CALIBRACAO.player;

/* ---- Física da escala (Scale Length): distância acumulada da pestana
   até a casa n, em fração do comprimento de escala total — fórmula
   padrão de luthieria: d(n) = 1 - 2^(-n/12). ---- */
const distEscala = n => 1 - Math.pow(2, -n / 12);
const D21 = distEscala(MAX_FRET);

/* Posição ao longo do braço (0 = pestana, 1 = casa 21), calculada a
   partir da física real da escala — não é um valor por casa chumbado.
   Casa 0 fica na própria pestana; as demais, centralizadas entre a
   casa anterior e a casa f (onde o dedo realmente pisa a corda). */
function tDaCasa(f) {
  if (f <= 0) return 0;
  return (distEscala(f - 1) + distEscala(f)) / (2 * D21);
}

/* Posição X (fração da imagem) de uma casa/nota — interpola entre os
   dois pontos calibrados (pestana e casa 21) pela física da escala. */
function fracX(cal, f) {
  return cal.OFFSET_NUT_X + (cal.OFFSET_FRET21_X - cal.OFFSET_NUT_X) * tDaCasa(f);
}

/* Posição Y (fração da imagem) de uma corda numa casa/nota — interpola
   o leque (taper) entre a pestana e a casa 21 com o mesmo parâmetro t,
   já que a corda é reta (a posição Y varia linearmente com a distância
   real percorrida ao longo do braço). */
function fracY(cal, rowIdx, f) {
  const y0 = cal.CORDAS_Y_NUT[rowIdx], y1 = cal.CORDAS_Y_BRIDGE[rowIdx];
  return y0 + (y1 - y0) * tDaCasa(f);
}

/* Célula (posição clicável de uma nota) de uma corda/casa, centralizada
   pela calibração da visão ativa. left/top marcam o CENTRO exato da
   bolinha e da hitbox (ver .cell{transform:translate(-50%,-50%)} no
   CSS) — nunca um canto, para não haver deslocamento por tamanho do
   elemento. */
function criarCelula(cal, si, rowIdx, f) {
  const c = document.createElement('div');
  c.className = 'cell';
  c.dataset.s = si; c.dataset.f = f;
  c.style.left = (fracX(cal, f) * 100) + '%';
  c.style.top = (fracY(cal, rowIdx, f) * 100) + '%';
  c.innerHTML = `<div class="dot">${noteName(si, f)}</div><span class="rhb"></span><span class="artb"></span>`;
  c.addEventListener('click', ev => placeNote(si, f, c, ev.shiftKey));
  return c;
}

/* Monta o braço: foto da visão ativa (via CSS background-image no
   próprio #fretboard, sem <img> no DOM) + bolinhas de notas. Nenhuma
   corda é desenhada em CSS — as cordas de aço da própria foto são o
   único elemento visual de corda. */
export function buildFretboard() {
  const fb = $('fretboard');
  fb.innerHTML = '';
  const cal = calibracaoAtual();
  fb.style.aspectRatio = `${cal.imgW} / ${cal.imgH}`;
  fb.style.backgroundImage = `url("${cal.img}")`;

  const order = stringOrder();

  const notas = document.createElement('div');
  notas.className = 'fb-notas';
  for (let f = estado.fretLo; f <= estado.fretHi; f++) {
    order.forEach((si, rowIdx) => notas.appendChild(criarCelula(cal, si, rowIdx, f)));
  }
  fb.appendChild(notas);

  /* overlay SVG (arcos de ligado) — rola junto com o braço */
  const ov = document.createElementNS(SVGNS, 'svg');
  ov.setAttribute('class', 'lig-overlay'); ov.id = 'ligOverlay';
  fb.appendChild(ov);

  atualizarBracoEdicao();   /* braço limpo; só a nota selecionada aparece, se houver */
}

/* Célula do braço para uma corda/casa. */
export const cellOf = (s, f) => document.querySelector(`.cell[data-s="${s}"][data-f="${f}"]`);

/* Classes de articulação usadas nas micro-animações do disco. */
const ART_CLASSES = ['art-slide', 'art-ligado', 'art-vibrato', 'art-bend'];

/* Texto exibido dentro do disco de uma nota, conforme o modo de rótulo. */
function textoDisco(e) {
  if (e.ghost) return 'X';
  if (estado.labelMode === 'notas') return noteName(e.string, e.fret);
  if (estado.labelMode === 'intervalos') return intervaloDe(e.string, e.fret, parseInt($('scaleRoot').value) || 0);
  return e.lh ? e.lh : noteName(e.string, e.fret);   /* dedos (padrão): dedo ME, ou o nome da nota */
}

/* Troca o modo de rótulo dos discos e re-renderiza (sem resetar a música). */
export function setLabelMode(modo) {
  estado.labelMode = modo;
  atualizarBracoEdicao();
}

/* ---- Braço limpo (edição): foco transitório de uma nota ---- */
let focoKey = null;     /* 's:f' do disco em foco na edição, ou null */
let focoTimers = [];    /* timers de fade pendentes */

function cancelarTimersFoco() { focoTimers.forEach(clearTimeout); focoTimers = []; }

const cellPorChave = k => { const [s, f] = k.split(':'); return cellOf(+s, +f); };

/* Devolve UMA célula ao estado neutro. */
function limparCelula(c) {
  c.classList.remove('marcada', 'ghost', 'playing', 'foco', 'saindo', 'pulse', ...ART_CLASSES);
  const d = c.querySelector('.dot');
  d.style.opacity = ''; d.style.transform = '';
  d.textContent = noteName(+c.dataset.s, +c.dataset.f);
  c.querySelector('.rhb').textContent = '';
  const ab = c.querySelector('.artb'); if (ab) ab.textContent = '';
}

/* Braço completamente limpo (nenhum disco visível). */
function limparCelulas() {
  document.querySelectorAll('.cell.marcada,.cell.playing,.cell.foco').forEach(limparCelula);
  focoKey = null;
}

/* Preenche a célula de uma nota (rótulo, técnica, articulação, ghost). */
function preencherCelula(cell, e) {
  cell.classList.add('marcada');
  cell.classList.toggle('ghost', !!e.ghost);
  ART_CLASSES.forEach(cl => cell.classList.toggle(cl, cl === 'art-' + e.art));
  cell.querySelector('.dot').textContent = textoDisco(e);
  cell.querySelector('.rhb').textContent = rhSimbolo(e.rh);
  const ab = cell.querySelector('.artb'); if (ab) ab.textContent = artSimbolo(e.art);
}

/* Em playback "de verdade" (com exercício) a edição não mexe no braço;
   no metrônomo solto o braço continua em modo edição. */
const emPlaybackVisual = () => estado.playing && !estado.metroOnly;

/* Edição (player parado): o braço fica COMPLETAMENTE limpo — a linha do
   tempo é o mapa completo. Só a nota selecionada acende (neon) e, ao
   desmarcar, faz fade-out suave. Chamado a cada renderTimeline.
   Modo Aluno: não há seleção manual de nota, então o braço mostra o
   mapa completo do exercício ativo — referência visual imediata, como
   o professor mostraria apontando no braço numa aula ao vivo. */
export function atualizarBracoEdicao() {
  atualizarLigados();
  if (emPlaybackVisual()) return;   /* o frame do playback cuida do braço */
  cancelarTimersFoco();
  if (emModoAluno()) {
    limparCelulas();
    estado.events.forEach(e => {
      if (e.rest) return;
      const cell = cellOf(e.string, e.fret);
      if (cell) preencherCelula(cell, e);
    });
    return;
  }
  const sel = estado.selectedEv !== null ? estado.events[estado.selectedEv] : null;
  const alvo = sel && !sel.rest ? sel : null;
  if (!alvo && focoKey) {           /* desmarcou: fade-out suave, depois limpa */
    const c = document.querySelector('.cell.foco');
    if (c) {
      c.classList.add('saindo');
      focoKey = null;
      focoTimers.push(setTimeout(limparCelulas, 500));
      return;
    }
  }
  limparCelulas();
  if (alvo) {
    const cell = cellOf(alvo.string, alvo.fret);
    if (cell) {
      preencherCelula(cell, alvo);
      cell.classList.add('foco');
      focoKey = alvo.string + ':' + alvo.fret;
    }
  }
}

/* Nota recém-escrita no braço: acende agora e, após ~1,5s de inatividade,
   faz fade-out e o braço volta a ficar limpo. */
export function flashNota(e) {
  if (emPlaybackVisual()) return;
  cancelarTimersFoco();
  limparCelulas();
  const cell = cellOf(e.string, e.fret);
  if (!cell) return;
  preencherCelula(cell, e);
  cell.classList.add('foco');
  focoKey = e.string + ':' + e.fret;
  focoTimers.push(setTimeout(() => {
    cell.classList.add('saindo');
    focoTimers.push(setTimeout(() => { limparCelulas(); atualizarBracoEdicao(); }, 500));
  }, 1500));
}

/* Stop/reset do playback: limpa TODOS os discos imediatamente e
   restaura o modo de edição (a nota selecionada, se houver, volta a
   aparecer). */
export function resetCellVisuals() {
  cancelarTimersFoco();
  limparCelulas();
  document.querySelectorAll('.lig-arc.on').forEach(a => a.classList.remove('on'));
  ligados.forEach(l => { if (l.len) l.el.style.strokeDashoffset = l.len; });   /* arcos esvaziados */
  const ov = $('ligOverlay'); if (ov) ov.classList.remove('ativo');
  atualizarBracoEdicao();
}

/* ================= Arcos de ligado (overlay SVG) ================= */
let ligados = [];   /* [{ el, ini, fim }] para acender no playback */

/* (Re)desenha os arcos ligando notas sucessivas com art='ligado' na mesma
   corda (ligadura de tablatura). Chamado ao editar/reconstruir o braço. */
export function atualizarLigados() {
  const ov = $('ligOverlay');
  if (!ov) return;
  ov.innerHTML = '';
  ligados = [];
  const fb = $('fretboard');
  const w = fb.scrollWidth, h = fb.scrollHeight;
  ov.setAttribute('width', w); ov.setAttribute('height', h);
  ov.setAttribute('viewBox', `0 0 ${w} ${h}`);
  for (let s = 0; s < STRINGS.length; s++) {
    const ns = estado.events.filter(e => !e.rest && e.string === s).sort((a, b) => a.start - b.start);
    for (let i = 0; i < ns.length - 1; i++) {
      if (ns[i].art !== 'ligado') continue;
      const c1 = cellOf(s, ns[i].fret), c2 = cellOf(s, ns[i + 1].fret);
      if (!c1 || !c2) continue;
      const x1 = c1.offsetLeft + c1.offsetWidth / 2, y1 = c1.offsetTop + 10;
      const x2 = c2.offsetLeft + c2.offsetWidth / 2, y2 = c2.offsetTop + 10;
      const topo = Math.min(y1, y2) - 16;
      const path = document.createElementNS(SVGNS, 'path');
      path.setAttribute('class', 'lig-arc');
      path.setAttribute('d', `M ${x1} ${y1} Q ${((x1 + x2) / 2).toFixed(1)} ${topo.toFixed(1)} ${x2} ${y2}`);
      ov.appendChild(path);
      /* preparado para o desenho progressivo: começa "vazio" (offset = comprimento) */
      const len = path.getTotalLength();
      if (len) { path.style.strokeDasharray = len; path.style.strokeDashoffset = len; }
      ligados.push({ el: path, ini: ns[i].start, fim: ns[i + 1].start, len });
    }
  }
}

/* ================= Playback: janela rítmica dinâmica ================= */

/* Desliza o disco da nota em execução da casa de origem à casa de destino
   (próxima nota na mesma corda), na duração exata da nota. */
function aplicarSlide(e, lt, cell, dot) {
  const alvo = estado.events
    .filter(x => !x.rest && x.string === e.string && x.start > e.start)
    .sort((a, b) => a.start - b.start)[0];
  const cellAlvo = alvo && cellOf(alvo.string, alvo.fret);
  if (!cellAlvo) { dot.style.transform = ''; return; }
  const prog = Math.min(1, Math.max(0, (lt - e.start) / e.dur));
  const dx = (cellAlvo.offsetLeft + cellAlvo.offsetWidth / 2) - (cell.offsetLeft + cell.offsetWidth / 2);
  dot.style.transform = `translateX(${(prog * dx).toFixed(1)}px)`;
}

/* Janela adaptativa: quantas notas futuras mostrar, conforme a densidade
   rítmica vindoura (mediana das durações das próximas notas).
   Figuras longas (colcheia p/ cima) → 4 · rápidas (≤ semicolcheia) → 6. */
function tamanhoJanela(futuras) {
  const durs = futuras.slice(0, 4).map(e => e.dur).sort((a, b) => a - b);
  if (!durs.length) return 4;
  const mediana = durs[Math.floor((durs.length - 1) / 2)];
  return mediana <= TPB / 4 ? 6 : 4;   /* TPB/4 = semicolcheia */
}

/* Atualiza o braço a cada frame do playback (janela rítmica dinâmica):
   - notas já executadas somem do braço IMEDIATAMENTE (sem rastro);
   - apenas as próximas N notas aparecem (N adaptativo), num gradiente de
     opacidade que cresce conforme a execução se aproxima;
   - a nota do momento acende em neon a 100% (com slide, se marcado);
   - todo o resto do exercício fica oculto (braço despoluído).
   Devolve a nota ativa para o player sincronizar timeline e dedos. */
export function atualizarBracoPlayback(lt, barTicks) {
  const ov = $('ligOverlay');
  if (ov && !ov.classList.contains('ativo')) ov.classList.add('ativo');
  if (focoKey || focoTimers.length) { cancelarTimersFoco(); limparCelulas(); }   /* sai do modo edição */

  const notas = estado.events.filter(e => !e.rest);
  const futuras = notas.filter(e => e.start > lt).sort((a, b) => a.start - b.start);
  const N = tamanhoJanela(futuras);

  /* melhor candidato por célula: tocando (2) > janela (1) > oculto (0) */
  const porCelula = new Map();
  const put = (k, cand) => {
    const cur = porCelula.get(k);
    if (!cur || cand.rank > cur.rank) porCelula.set(k, cand);
  };
  let ativa = null;
  notas.forEach(e => {
    const k = e.string + ':' + e.fret;
    if (lt >= e.start && lt < e.start + e.dur) { ativa = e; put(k, { rank: 2, e, op: '' }); }
    else put(k, { rank: 0, e, op: '' });
  });
  futuras.slice(0, N).forEach((e, idx) => {
    const op = (0.68 - idx * (0.5 / Math.max(1, N - 1))).toFixed(3);   /* 0.68 (próxima) → 0.18 */
    put(e.string + ':' + e.fret, { rank: 1, e, op });
  });

  porCelula.forEach((cand, k) => {
    const cell = cellPorChave(k);
    if (!cell) return;
    const dot = cell.querySelector('.dot');
    if (cand.rank === 0) {          /* executada ou fora da janela: some */
      if (cell.classList.contains('marcada') || cell.classList.contains('playing')) limparCelula(cell);
      return;
    }
    preencherCelula(cell, cand.e);
    if (cand.rank === 2) {          /* tocando: neon a 100% */
      cell.classList.add('playing');
      dot.style.opacity = '';
      if (cand.e.art === 'slide') aplicarSlide(cand.e, lt, cell, dot);
      else dot.style.transform = '';
    } else {                        /* janela: gradiente progressivo */
      cell.classList.remove('playing');
      dot.style.opacity = cand.op;
      dot.style.transform = '';
    }
  });

  /* arcos de ligado: 100% ocultos fora do tempo de execução; durante a
     nota de origem surgem em neon e se desenham progressivamente da
     origem ao destino ("barra de energia"), via strokeDashoffset
     sincronizado com o progresso do tempo (len → 0). */
  ligados.forEach(l => {
    const dentro = lt >= l.ini && lt < l.fim;
    l.el.classList.toggle('on', dentro);
    if (dentro) {
      if (!l.len) {   /* fallback: comprimento medido com o overlay visível */
        l.len = l.el.getTotalLength();
        l.el.style.strokeDasharray = l.len;
      }
      const prog = (lt - l.ini) / (l.fim - l.ini);
      l.el.style.strokeDashoffset = (l.len * (1 - prog)).toFixed(1);
    } else if (l.len) {
      l.el.style.strokeDashoffset = l.len;   /* esvazia (pronto p/ a próxima volta do loop) */
    }
  });
  return ativa;
}
