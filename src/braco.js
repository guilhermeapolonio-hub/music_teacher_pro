/* ================= Braço do instrumento =================
   Renderiza o braço em código (grid). Duas visões: 'player'
   (instrumentista: pestana à esquerda, corda G em cima) e 'teacher'
   (espelhada: pestana à direita, E em cima) — por re-renderização com
   parâmetros invertidos, NUNCA por scaleX(-1) (espelharia os textos). */

import { $ } from './dom.js';
import { STRINGS, noteName, MARK_SINGLE, MARK_DOUBLE, rhSimbolo, artSimbolo } from './modelo.js';
import { estado, stringOrder } from './estado.js';
import { placeNote } from './edicao.js';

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
  marcarNotasEstaticas();   /* mostra as notas do exercício após reconstruir o braço */
}

/* Célula do braço para uma corda/casa. */
export const cellOf = (s, f) => document.querySelector(`.cell[data-s="${s}"][data-f="${f}"]`);

/* Classes de articulação usadas nas micro-animações do disco. */
const ART_CLASSES = ['art-slide', 'art-ligado', 'art-vibrato', 'art-bend'];

/* Conjuntos de células destacadas no frame anterior (diff do playback:
   preserva as animações das notas que continuam ativas). */
let cellsPlay = new Set(), cellsUp = new Set();
const cellPorChave = k => { const [s, f] = k.split(':'); return cellOf(+s, +f); };

/* Remove apenas os destaques de playback (tocando/antecipação); as
   marcações estáticas do exercício (.marcada) permanecem. */
export function resetCellVisuals() {
  document.querySelectorAll('.cell.playing,.cell.upcoming').forEach(c => {
    c.classList.remove('playing', 'upcoming');
    c.style.removeProperty('--antec');
  });
  cellsPlay.clear(); cellsUp.clear();
}

/* Leitura estática: mostra permanentemente no braço todas as notas do
   exercício (dedo/nota, técnica de mão direita, articulação e ghost),
   para o aluno estudar com o player parado. É a camada de base sobre a
   qual o playback aplica o destaque neon. */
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
    cell.querySelector('.dot').textContent = e.ghost ? 'X' : (e.lh ? e.lh : noteName(e.string, e.fret));
    cell.querySelector('.rhb').textContent = rhSimbolo(e.rh);
    const ab = cell.querySelector('.artb'); if (ab) ab.textContent = artSimbolo(e.art);
  });
}

/* Antecipação rítmica durante o playback, sobre as marcações estáticas:
   - nota(s) em execução no instante lt: destaque neon intenso (.playing);
   - próximas notas do compasso atual: anel translúcido e brilho suave
     (.upcoming), decaindo conforme ficam mais distantes.
   Aplicado por diferença (só adiciona/remove o que mudou), para que a
   animação de slide toque uma vez ao entrar, sem reiniciar a cada frame.
   Devolve a última nota ativa para o player sincronizar timeline e dedos. */
export function destacarPlaybackBraco(lt, barTicks) {
  const fimCompasso = Math.floor(lt / barTicks) * barTicks + barTicks;
  const novoPlay = new Set(), novoUp = new Map();
  let ativa = null;
  estado.events.forEach(e => {
    if (e.rest || lt < e.start || lt >= e.start + e.dur) return;
    ativa = e;
    if (cellOf(e.string, e.fret)) novoPlay.add(e.string + ':' + e.fret);
  });
  estado.events
    .filter(e => !e.rest && e.start > lt && e.start < fimCompasso)
    .sort((a, b) => a.start - b.start)
    .forEach((e, idx) => {
      const k = e.string + ':' + e.fret;
      if (novoPlay.has(k) || novoUp.has(k) || !cellOf(e.string, e.fret)) return;
      novoUp.set(k, Math.max(0.3, 1 - idx * 0.22).toFixed(3));
    });
  /* remove os que saíram (mantém a classe dos que continuam) */
  cellsPlay.forEach(k => { if (!novoPlay.has(k)) { const c = cellPorChave(k); if (c) c.classList.remove('playing'); } });
  cellsUp.forEach(k => { if (!novoUp.has(k)) { const c = cellPorChave(k); if (c) { c.classList.remove('upcoming'); c.style.removeProperty('--antec'); } } });
  /* adiciona/atualiza */
  novoPlay.forEach(k => { const c = cellPorChave(k); if (c) c.classList.add('playing'); });
  novoUp.forEach((antec, k) => { const c = cellPorChave(k); if (c) { c.classList.add('upcoming'); c.style.setProperty('--antec', antec); } });
  cellsPlay = novoPlay;
  cellsUp = new Set(novoUp.keys());
  return ativa;
}
