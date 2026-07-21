/* ================= Braço do instrumento =================
   Renderiza o braço em código (grid). Duas visões: 'player'
   (instrumentista: pestana à esquerda, corda G em cima) e 'teacher'
   (espelhada: pestana à direita, E em cima) — por re-renderização com
   parâmetros invertidos, NUNCA por scaleX(-1) (espelharia os textos). */

import { $ } from './dom.js';
import { STRINGS, noteName, MARK_SINGLE, MARK_DOUBLE } from './modelo.js';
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
      c.innerHTML = `${inlay}<div class="dot">${noteName(si, f)}</div><span class="rhb"></span><span class="wm">${noteName(si, f)}</span>`;
      c.addEventListener('click', ev => placeNote(si, f, c, ev.shiftKey));
      return c;
    });
    if (estado.view === 'teacher') { cells.forEach(c => fb.appendChild(c)); fb.appendChild(lbl); }
    else { fb.appendChild(lbl); cells.forEach(c => fb.appendChild(c)); }
  });
}

/* Célula do braço para uma corda/casa. */
export const cellOf = (s, f) => document.querySelector(`.cell[data-s="${s}"][data-f="${f}"]`);

/* Reseta o visual das células (remove destaque de tocando/antecipação). */
export function resetCellVisuals() {
  document.querySelectorAll('.cell.playing,.cell.upcoming').forEach(c => {
    c.classList.remove('playing', 'upcoming');
    c.querySelector('.dot').textContent = noteName(+c.dataset.s, +c.dataset.f);
    c.querySelector('.rhb').textContent = '';
  });
}
