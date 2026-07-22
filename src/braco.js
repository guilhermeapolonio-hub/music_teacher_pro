/* ================= Braço do instrumento =================
   Renderiza o braço em código (grid). Duas visões: 'player'
   (instrumentista: pestana à esquerda, corda G em cima) e 'teacher'
   (espelhada: pestana à direita, E em cima) — por re-renderização com
   parâmetros invertidos, NUNCA por scaleX(-1) (espelharia os textos). */

import { $ } from './dom.js';
import { STRINGS, noteName, intervaloDe, MARK_SINGLE, MARK_DOUBLE, rhSimbolo, artSimbolo } from './modelo.js';
import { estado, stringOrder } from './estado.js';
import { placeNote } from './edicao.js';

const SVGNS = 'http://www.w3.org/2000/svg';

/* Monta o braço conforme visão e janela de casas ativas. */
export function buildFretboard() {
  const fb = $('fretboard');
  fb.innerHTML = '';
  fb.classList.toggle('teacher', estado.view === 'teacher');
  const frets = [];
  for (let f = estado.fretLo; f <= estado.fretHi; f++) frets.push(f);
  if (estado.view === 'teacher') frets.reverse();          /* casas crescem para a esquerda */
  const order = stringOrder();                             /* professor: E em cima */
  const n = frets.length;
  const panoramic = estado.fretHi - estado.fretLo >= 15;   /* visão geral: espaçamento real dos trastes */
  let colDef;
  if (panoramic) {
    /* largura física de cada casa: w(f) = 2^(-(f-1)/12) - 2^(-f/12) (escala do instrumento) */
    colDef = frets.map(f => f === 0 ? '48px'
      : `minmax(26px, ${((Math.pow(2, -(f - 1) / 12) - Math.pow(2, -f / 12)) * 100).toFixed(2)}fr)`).join(' ');
    fb.style.minWidth = '1080px';
  } else {
    const cellMin = n <= 6 ? 96 : 62;
    colDef = frets.map(f => f === 0 ? '48px' : `minmax(${cellMin}px,1fr)`).join(' ');
    fb.style.minWidth = '0';
  }
  fb.style.gridTemplateColumns = estado.view === 'teacher' ? colDef + ' 44px' : '44px ' + colDef;
  fb.style.setProperty('--cellh', !panoramic && n <= 6 ? '86px' : !panoramic && n <= 8 ? '68px' : '52px');
  const mkHead = f => {
    const h = document.createElement('div');
    h.className = 'fb-head' + (MARK_SINGLE.includes(f) || f === MARK_DOUBLE ? ' marker' : '');
    h.textContent = f;
    return h;
  };
  if (estado.view === 'teacher') { frets.forEach(f => fb.appendChild(mkHead(f))); fb.appendChild(document.createElement('div')); }
  else { fb.appendChild(document.createElement('div')); frets.forEach(f => fb.appendChild(mkHead(f))); }
  order.forEach((si, rowIdx) => {
    const lbl = document.createElement('div');
    lbl.className = 'string-label';
    lbl.textContent = STRINGS[si].name;
    const cells = frets.map(f => {
      const c = document.createElement('div');
      c.className = 'cell' + (f === 0 ? ' open' : '');
      c.dataset.s = si; c.dataset.f = f;
      let inlay = '';
      /* marcação simples: entre as duas cordas do meio · dupla (12ª): entre G/D e A/E */
      if (MARK_SINGLE.includes(f) && rowIdx === 1) inlay = '<span class="inlay"></span>';
      if (f === MARK_DOUBLE && (rowIdx === 0 || rowIdx === 2)) inlay = '<span class="inlay"></span>';
      c.innerHTML = `${inlay}<div class="dot">${noteName(si, f)}</div><span class="rhb"></span><span class="artb"></span><span class="wm">${noteName(si, f)}</span>`;
      c.addEventListener('click', ev => placeNote(si, f, c, ev.shiftKey));
      return c;
    });
    if (estado.view === 'teacher') { cells.forEach(c => fb.appendChild(c)); fb.appendChild(lbl); }
    else { fb.appendChild(lbl); cells.forEach(c => fb.appendChild(c)); }
  });
  /* overlay SVG (arcos de ligado) — rola junto com o braço */
  const ov = document.createElementNS(SVGNS, 'svg');
  ov.setAttribute('class', 'lig-overlay'); ov.id = 'ligOverlay';
  fb.appendChild(ov);
  marcarNotasEstaticas();   /* mostra as notas do exercício após reconstruir o braço */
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
  marcarNotasEstaticas();
}

/* Reseta o visual de playback: destaque, opacidade e transform dos discos
   e o neon dos arcos de ligado. As marcações estáticas (.marcada) ficam. */
export function resetCellVisuals() {
  document.querySelectorAll('.cell.playing').forEach(c => c.classList.remove('playing'));
  document.querySelectorAll('.cell .dot').forEach(d => { d.style.opacity = ''; d.style.transform = ''; });
  document.querySelectorAll('.lig-arc.on').forEach(a => a.classList.remove('on'));
}

/* Leitura estática: mostra permanentemente no braço todas as notas do
   exercício (rótulo escolhido, técnica de mão direita, articulação e
   ghost), para estudo com o player parado. É a camada de base sobre a
   qual o playback aplica o destaque neon e a opacidade. */
export function marcarNotasEstaticas() {
  /* limpa marcações antigas, devolvendo as células ao estado neutro */
  document.querySelectorAll('.cell.marcada').forEach(c => {
    c.classList.remove('marcada', 'ghost', ...ART_CLASSES);
    c.querySelector('.dot').textContent = noteName(+c.dataset.s, +c.dataset.f);
    c.querySelector('.rhb').textContent = '';
    const ab = c.querySelector('.artb'); if (ab) ab.textContent = '';
  });
  /* uma marcação por posição (última nota que a usa) */
  const mapa = new Map();
  estado.events.forEach(e => { if (!e.rest) mapa.set(e.string + ':' + e.fret, e); });
  mapa.forEach(e => {
    const cell = cellOf(e.string, e.fret);
    if (!cell) return;   /* fora da região visível do braço */
    cell.classList.add('marcada');
    if (e.ghost) cell.classList.add('ghost');
    if (e.art) cell.classList.add('art-' + e.art);   /* dispara a micro-animação (vibrato/bend/slide) */
    cell.querySelector('.dot').textContent = textoDisco(e);
    cell.querySelector('.rhb').textContent = rhSimbolo(e.rh);
    const ab = cell.querySelector('.artb'); if (ab) ab.textContent = artSimbolo(e.art);
  });
  atualizarLigados();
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
      ligados.push({ el: path, ini: ns[i].start, fim: ns[i + 1].start });
    }
  }
}

/* ================= Playback: opacidade, neon, slide, ligados ================= */

/* Opacidade de antecipação de uma nota que ainda não está tocando:
   janela = compasso atual + próximo (progressiva ~0.25→0.6);
   já executada ou distante = discreta (~0.13). */
function opacidadeAntecipacao(start, lt, barTicks, janelaFim) {
  const dist = start - lt;
  if (dist <= 0 || start >= janelaFim) return '0.13';
  const t = Math.min(1, dist / (2 * barTicks));   /* 0 (perto) .. 1 (longe) */
  return (0.6 - t * 0.35).toFixed(3);             /* 0.6 .. 0.25 */
}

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

/* Atualiza o braço a cada frame do playback: nota atual em neon a 100%;
   próximas com opacidade progressiva (compasso atual + próximo); distantes
   ou já executadas discretas; aplica slide e acende arcos de ligado.
   Devolve a última nota ativa para o player sincronizar timeline e dedos. */
export function atualizarBracoPlayback(lt, barTicks) {
  const janelaFim = Math.floor(lt / barTicks) * barTicks + 2 * barTicks;
  const info = estado.events.filter(e => !e.rest)
    .map(e => ({ e, playing: lt >= e.start && lt < e.start + e.dur, dist: e.start - lt }));
  /* aplica dos mais distantes p/ os mais próximos; a nota tocando por último (prevalece na célula) */
  info.sort((a, b) => (a.playing - b.playing) || (Math.abs(b.dist) - Math.abs(a.dist)));
  document.querySelectorAll('.cell.playing').forEach(c => c.classList.remove('playing'));
  let ativa = null;
  info.forEach(({ e, playing }) => {
    const cell = cellOf(e.string, e.fret);
    if (!cell) return;
    const dot = cell.querySelector('.dot');
    if (playing) {
      ativa = e;
      cell.classList.add('playing');
      dot.style.opacity = '';
      if (e.art === 'slide') aplicarSlide(e, lt, cell, dot);
      else dot.style.transform = '';
    } else {
      dot.style.opacity = opacidadeAntecipacao(e.start, lt, barTicks, janelaFim);
      dot.style.transform = '';
    }
  });
  ligados.forEach(l => l.el.classList.toggle('on', lt >= l.ini && lt < l.fim));
  return ativa;
}
