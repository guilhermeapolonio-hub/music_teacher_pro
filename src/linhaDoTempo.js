/* ================= Linha do tempo =================
   Régua de compassos/tempos e uma faixa por corda (formato tab), na
   ordem de cordas da visão ativa. Desenha eventos como blocos e cuida
   da seleção. */

import { $ } from './dom.js';
import { STRINGS, noteName, TPB, PX_PER_TICK, TL_LABEL_W, rhSimbolo, tecSimbolo, artSimbolo } from './modelo.js';
import { estado, tabStringOrder, emModoAluno } from './estado.js';
import { normalize, updateFigHint, syncFromSelection } from './edicao.js';
import { updateFingerUI, highlightGlossario, highlightFingers } from './digitacao.js';
import { atualizarBracoEdicao } from './braco.js';
import { previewSound } from './audio.js';

/* faixas compactas p/ a coluna do grid. TL_TOP reserva, de cima pra
   baixo: régua de compasso/tempo, a micro-linha de técnicas do Modo
   Aluno (y=36) e o separador pontilhado "isto não é uma corda" (y=54)
   — só então começa a corda G, bem afastada dessas duas faixas. */
const LANE_H = 28, TL_TOP = 68, TL_TECNICA_Y = 36, TL_SEPARADOR_Y = 54;

/* Modo Aluno: símbolos da micro-linha de técnicas acima da corda G —
   EXCLUSIVAMENTE as siglas já usadas nos botões de técnica do app
   (nunca abreviações externas como "h"/"p"/"sl."). Cor por família,
   igual ao Quadro de Digitação: M.E. verde, M.D. roxo, ghost neutro.
   Sigla sempre limpa (S/P/PM) mesmo com dedo da M.D. atribuído — o
   dedo acende junto na foto da mão e no Glossário (ver highlightGlossario/
   highlightFingers), sem poluir a micro-linha. */
function simbolosTecnica(e) {
  const s = [];
  if (e.art === 'slide') s.push({ txt: '/', cls: 'tec-me' });
  if (e.art === 'ligado') s.push({ txt: 'L', cls: 'tec-me' });
  if (e.art === 'vibrato') s.push({ txt: '~', cls: 'tec-me' });
  if (e.tec) s.push({ txt: tecSimbolo(e.tec), cls: 'tec-md' });
  if (e.ghost) s.push({ txt: 'X', cls: 'tec-ghost' });
  return s;
}

/* Total de ticks arredondado para compassos inteiros. */
export function totalTicks() {
  const barTicks = estado.beatsPerBar * TPB;
  const last = Math.max(estado.cursor, ...estado.events.map(e => e.start + e.dur), 0);
  return Math.max(1, Math.ceil((last + 0.0001) / barTicks)) * barTicks;
}

/* Redesenha a linha do tempo inteira. */
export function renderTimeline() {
  normalize();
  const tl = $('tl'), grid = $('tlGrid');
  const T = totalTicks();
  const barTicks = estado.beatsPerBar * TPB;
  const order = tabStringOrder();   /* Timeline: sempre G-D-A-E, nunca espelhada pela visão do braço */
  tl.style.width = (TL_LABEL_W + T * PX_PER_TICK) + 'px';
  tl.style.height = (TL_TOP + STRINGS.length * LANE_H + 8) + 'px';
  grid.innerHTML = '';
  /* faixas: uma linha por corda, na mesma ordem do braço */
  order.forEach((si, li) => {
    const y = TL_TOP + li * LANE_H;
    const sep = document.createElement('div');
    sep.className = 'lane-sep'; sep.style.top = y + 'px';
    grid.appendChild(sep);
    const lb = document.createElement('div');
    lb.className = 'lane-lbl'; lb.style.top = (y + LANE_H / 2) + 'px';
    lb.textContent = STRINGS[si].name;
    grid.appendChild(lb);
  });
  const bot = document.createElement('div');
  bot.className = 'lane-sep'; bot.style.top = (TL_TOP + STRINGS.length * LANE_H) + 'px';
  grid.appendChild(bot);
  if (emModoAluno()) {
    /* separador pontilhado: deixa claro que a faixa de técnicas acima
       é um "cabeçalho de articulações/acentos", não uma corda do baixo */
    const separador = document.createElement('div');
    separador.className = 'tl-tecnica-separador'; separador.style.top = TL_SEPARADOR_Y + 'px';
    grid.appendChild(separador);
  }
  for (let t = 0; t <= T; t++) {
    if (t % barTicks === 0) {
      const l = document.createElement('div');
      l.className = 'tl-bar-line'; l.style.left = (TL_LABEL_W + t * PX_PER_TICK) + 'px';
      grid.appendChild(l);
      if (t < T) {
        const n = document.createElement('div');
        n.className = 'tl-bar-num'; n.style.left = (TL_LABEL_W + t * PX_PER_TICK) + 'px';
        n.textContent = 'Compasso ' + (t / barTicks + 1);
        grid.appendChild(n);
      }
    } else if (t % TPB === 0) {
      const l = document.createElement('div');
      l.className = 'tl-beat-line'; l.style.left = (TL_LABEL_W + t * PX_PER_TICK) + 'px';
      grid.appendChild(l);
    }
    if (t < T && t % TPB === 0) {
      const b = document.createElement('div');
      b.className = 'tl-beat-num'; b.style.left = (TL_LABEL_W + t * PX_PER_TICK) + 'px';
      b.textContent = (t % barTicks) / TPB + 1;
      grid.appendChild(b);
    }
  }
  estado.events.forEach((e, i) => {
    const d = document.createElement('div');
    d.dataset.i = i;
    d.style.left = (TL_LABEL_W + e.start * PX_PER_TICK + 1) + 'px';
    d.style.width = (e.dur * PX_PER_TICK - 3) + 'px';
    if (e.rest) {
      d.className = 'ev rest' + (i === estado.selectedEv ? ' sel' : '');
      d.style.top = (TL_TOP + 2) + 'px';
      d.style.height = (STRINGS.length * LANE_H - 4) + 'px';   /* silêncio atravessa as cordas */
      d.innerHTML = `𝄽`;
    } else {
      const li = order.indexOf(e.string);
      d.className = 'ev' + (e.ghost ? ' ghost' : '') + (i === estado.selectedEv ? ' sel' : '');
      d.style.top = (TL_TOP + li * LANE_H + 2) + 'px';
      d.style.height = (LANE_H - 4) + 'px';
      if (emModoAluno()) {
        /* Modo Aluno: TAB limpa — só o número da casa (ou X de ghost) */
        d.innerHTML = e.ghost ? 'X' : String(e.fret);
        /* micro-linha de técnicas, logo acima da corda G — símbolos
           exclusivos já usados no Quadro de Digitação (ver simbolosTecnica) */
        const simbolos = simbolosTecnica(e);
        if (simbolos.length) {
          const marca = document.createElement('div');
          marca.className = 'tl-tecnica-simbolo';
          marca.style.top = TL_TECNICA_Y + 'px';
          marca.style.left = (TL_LABEL_W + e.start * PX_PER_TICK + (e.dur * PX_PER_TICK) / 2) + 'px';
          simbolos.forEach(s => {
            const span = document.createElement('span');
            span.className = s.cls; span.textContent = s.txt;
            marca.appendChild(span);
          });
          grid.appendChild(marca);
        }
      } else {
        const fing = [e.lh, rhSimbolo(e.rh), tecSimbolo(e.tec), artSimbolo(e.art)].filter(Boolean).join('/');
        const cabeca = e.ghost ? 'X' : noteName(e.string, e.fret);
        d.innerHTML = `${cabeca}<small>${e.ghost ? 'X' : e.fret}${fing ? '·' + fing : ''}</small>`;
      }
    }
    d.addEventListener('click', ev => {
      ev.stopPropagation();
      if (emModoAluno()) {
        /* modo aluno: timeline é só leitura (sem seleção/edição), mas o
           quadro de digitação vira glossário — acende dedos/técnica da
           nota clicada nos botões e no marcador da foto da mão */
        if (!e.rest) { highlightGlossario(e); highlightFingers(e.lh, e.rh); }
        return;
      }
      estado.selectedEv = (estado.selectedEv === i) ? null : i;
      syncFromSelection();
      renderTimeline();
      /* selecionar uma nota acende o disco no braço e toca a referência */
      if (estado.selectedEv === i && !e.rest && !estado.playing) previewSound(e.string, e.fret, e.ghost);
    });
    grid.appendChild(d);
  });
  $('cursorLine').style.left = (TL_LABEL_W + estado.cursor * PX_PER_TICK) + 'px';
  $('tlInfo').textContent = (T / barTicks) + (T / barTicks === 1 ? ' compasso' : ' compassos') + ' · ' + estado.events.filter(e => !e.rest).length + ' notas';
  atualizarBracoEdicao();   /* braço limpo; só a nota selecionada acende (a timeline é o mapa) */
  updateFigHint();
  updateFingerUI();
}
