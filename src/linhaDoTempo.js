/* ================= Linha do tempo =================
   Régua de compassos/tempos e uma faixa por corda (formato tab), na
   ordem de cordas da visão ativa. Desenha eventos como blocos e cuida
   da seleção. */

import { $ } from './dom.js';
import { STRINGS, noteName, TPB, PX_PER_TICK, TL_LABEL_W, rhSimbolo, tecSimbolo, artSimbolo } from './modelo.js';
import { estado, tabStringOrder, emModoAluno } from './estado.js';
import { normalize, syncFromSelection, selecionarIntervalo } from './edicao.js';
import { updateFingerUI, highlightGlossario, highlightFingers } from './digitacao.js';
import { atualizarBracoEdicao } from './braco.js';
import { previewSound } from './audio.js';

/* faixas compactas p/ a coluna do grid. TL_TOP reserva, de cima pra
   baixo: régua de compasso/tempo, os colchetes de tupleto (y=34, ambos
   os modos), a micro-linha de técnicas do Modo Aluno (y=46) e o
   separador pontilhado "isto não é uma corda" (y=60) — só então
   começa a corda G, bem afastada de tudo isso. */
const LANE_H = 28, TL_TOP = 74, TL_TUPLET_Y = 34, TL_TECNICA_Y = 46, TL_SEPARADOR_Y = 60;

/* Ticks de UM pulso (tempo) pra um denominador de compasso qualquer —
   generaliza "1 tempo = TPB ticks" (que só valia pra denominador 4)
   pra 2/4,3/8,6/8 etc. den=4 → TPB ticks · den=8 → TPB/2 ticks. */
export const ticksPorPulso = den => TPB * 4 / den;

/* Lista de medidas (compassos) que cobre o conteúdo atual, derivada da
   lista ESPARSA de trocas de fórmula em estado.compassos + a anacruse.
   Cresce sob demanda (mesmo espírito do totalTicks() de antes) — nunca
   grava uma medida por compasso, só quando a fórmula muda. Cada medida:
   { index, startTick, ticks, num, den }. */
export function getMedidas() {
  const contentEnd = Math.max(estado.cursor, ...estado.events.map(e => e.start + e.dur), 0);
  const lista = estado.compassos.slice().sort((a, b) => a.atCompasso - b.atCompasso);
  const sigEm = idx => {
    let atual = lista[0];
    for (const c of lista) { if (c.atCompasso <= idx) atual = c; else break; }
    return atual;
  };
  const medidas = [];
  let start = 0, idx = 0;
  while (medidas.length === 0 || start < contentEnd - 0.0001) {
    const sig = sigEm(idx);
    const ticksCheios = sig.num * ticksPorPulso(sig.den);
    const ticks = (idx === 0 && estado.anacrusia > 0) ? Math.min(estado.anacrusia, ticksCheios) : ticksCheios;
    medidas.push({ index: idx, startTick: start, ticks, num: sig.num, den: sig.den });
    start += ticks;
    idx++;
  }
  return medidas;
}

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

/* Total de ticks arredondado para compassos inteiros (soma das medidas
   necessárias pra cobrir o conteúdo — ver getMedidas()). */
export function totalTicks() {
  const medidas = getMedidas();
  const ultima = medidas[medidas.length - 1];
  return ultima.startTick + ultima.ticks;
}

/* Redesenha a linha do tempo inteira. */
export function renderTimeline() {
  normalize();
  const tl = $('tl'), grid = $('tlGrid');
  const medidas = getMedidas();
  const T = totalTicks();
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
  /* régua de compassos/tempos: uma passada pelas medidas (não mais um
     laço tick-a-tick com um único barTicks fixo — cada medida tem sua
     própria fórmula, ver getMedidas()). */
  medidas.forEach((m, mi) => {
    const l = document.createElement('div');
    l.className = 'tl-bar-line'; l.style.left = (TL_LABEL_W + m.startTick * PX_PER_TICK) + 'px';
    grid.appendChild(l);
    const n = document.createElement('div');
    n.className = 'tl-bar-num'; n.style.left = (TL_LABEL_W + m.startTick * PX_PER_TICK) + 'px';
    n.textContent = 'Compasso ' + (mi + 1) + ' · ' + m.num + '/' + m.den;
    grid.appendChild(n);
    const pulso = ticksPorPulso(m.den);
    const nPulsos = Math.ceil((m.ticks - 0.0001) / pulso);   /* medida de anacruse truncada: só os pulsos que cabem */
    for (let p = 0; p < nPulsos; p++) {
      const t = m.startTick + p * pulso;
      if (p > 0) {
        const bl = document.createElement('div');
        bl.className = 'tl-beat-line'; bl.style.left = (TL_LABEL_W + t * PX_PER_TICK) + 'px';
        grid.appendChild(bl);
      }
      const bn = document.createElement('div');
      bn.className = 'tl-beat-num'; bn.style.left = (TL_LABEL_W + t * PX_PER_TICK) + 'px';
      bn.textContent = String(p + 1);
      grid.appendChild(bn);
    }
  });
  const ultimaMedida = medidas[medidas.length - 1];
  const endLine = document.createElement('div');
  endLine.className = 'tl-bar-line';
  endLine.style.left = (TL_LABEL_W + (ultimaMedida.startTick + ultimaMedida.ticks) * PX_PER_TICK) + 'px';
  grid.appendChild(endLine);
  estado.events.forEach((e, i) => {
    const d = document.createElement('div');
    d.dataset.i = i;
    d.style.left = (TL_LABEL_W + e.start * PX_PER_TICK + 1) + 'px';
    d.style.width = (e.dur * PX_PER_TICK - 3) + 'px';
    const marcado = i === estado.selectedEv || (estado.selectedRange && estado.selectedRange.includes(i));
    if (e.rest) {
      d.className = 'ev rest' + (marcado ? ' sel' : '');
      d.style.top = (TL_TOP + 2) + 'px';
      d.style.height = (STRINGS.length * LANE_H - 4) + 'px';   /* silêncio atravessa as cordas */
      d.innerHTML = `𝄽`;
    } else {
      const li = order.indexOf(e.string);
      d.className = 'ev' + (e.ghost ? ' ghost' : '') + (marcado ? ' sel' : '');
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
      /* Shift+clique com uma âncora já selecionada: intervalo contíguo
         pra aplicar/desfazer tupleto retroativo (ver controles.js) — não
         mexe em selectedEv nem dispara preview, é seleção "de grupo". */
      if (ev.shiftKey && estado.selectedEv !== null) {
        selecionarIntervalo(estado.selectedEv, i);
        renderTimeline();
        return;
      }
      estado.selectedRange = null;
      estado.selectedEv = (estado.selectedEv === i) ? null : i;
      syncFromSelection();
      renderTimeline();
      /* selecionar uma nota acende o disco no braço e toca a referência */
      if (estado.selectedEv === i && !e.rest && !estado.playing) previewSound(e.string, e.fret, e.ghost);
    });
    grid.appendChild(d);
  });
  /* Colchetes de tupleto: uma corrida contígua de notas com o mesmo
     tuplet.grupo vira um colchete + número, na faixa reservada acima
     da corda G — aparece em AMBOS os modos (notação estrutural, não
     exclusiva do Modo Aluno como a micro-linha de técnicas). */
  const gruposTuplet = new Map();
  estado.events.forEach(e => {
    if (!e.tuplet) return;   /* pausas dentro do grupo também contam pro colchete */
    const g = e.tuplet.grupo;
    const atual = gruposTuplet.get(g) || { ini: e.start, fim: e.start + e.dur, n: e.tuplet.n };
    atual.ini = Math.min(atual.ini, e.start);
    atual.fim = Math.max(atual.fim, e.start + e.dur);
    gruposTuplet.set(g, atual);
  });
  gruposTuplet.forEach(grp => {
    const x0 = TL_LABEL_W + grp.ini * PX_PER_TICK;
    const x1 = TL_LABEL_W + grp.fim * PX_PER_TICK;
    const colchete = document.createElement('div');
    colchete.className = 'tl-tuplet-colchete';
    colchete.style.left = x0 + 'px';
    colchete.style.width = Math.max(1, x1 - x0) + 'px';
    colchete.style.top = TL_TUPLET_Y + 'px';
    const num = document.createElement('span');
    num.textContent = grp.n;
    colchete.appendChild(num);
    grid.appendChild(colchete);
  });
  $('cursorLine').style.left = (TL_LABEL_W + estado.cursor * PX_PER_TICK) + 'px';
  atualizarIndicadorCompasso(medidas);
  atualizarBracoEdicao();   /* braço limpo; só a nota selecionada acende (a timeline é o mapa) */
  updateFingerUI();
}

/* Indicador de pontos do Cabeçote (decorativo): um ponto por tempo do
   compasso onde o cursor está agora — espelhado no Modo Aluno. Chamado a
   cada renderTimeline(), então cobre troca de #timeSig, restauração de
   snapshot do professor e o carregamento inicial de um exercício. */
function atualizarIndicadorCompasso(medidas) {
  const atual = medidas.find(m => estado.cursor >= m.startTick && estado.cursor < m.startTick + m.ticks) || medidas[medidas.length - 1];
  const html = Array.from({ length: atual.num }, () => '<span></span>').join('');
  ['compassoIndicador', 'compassoIndicadorAluno'].forEach(id => { const el = $(id); if (el) el.innerHTML = html; });
}
