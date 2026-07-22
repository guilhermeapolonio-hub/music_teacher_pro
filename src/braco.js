/* ================= Braço do instrumento =================
   Renderiza o braço em código (grid). Duas visões: 'player'
   (instrumentista: pestana à esquerda, corda G em cima) e 'teacher'
   (espelhada: pestana à direita, E em cima) — por re-renderização com
   parâmetros invertidos, NUNCA por scaleX(-1) (espelharia os textos). */

import { $ } from './dom.js';
import { STRINGS, TPB, noteName, intervaloDe, MARK_SINGLE, MARK_DOUBLE, rhSimbolo, artSimbolo } from './modelo.js';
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
  c.classList.remove('marcada', 'ghost', 'playing', 'foco', 'saindo', ...ART_CLASSES);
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
   desmarcar, faz fade-out suave. Chamado a cada renderTimeline. */
export function atualizarBracoEdicao() {
  atualizarLigados();
  if (emPlaybackVisual()) return;   /* o frame do playback cuida do braço */
  cancelarTimersFoco();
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

/* Stop/reset do playback: limpa TODOS os discos imediatamente e restaura
   o modo de edição (a nota selecionada, se houver, volta a aparecer). */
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
