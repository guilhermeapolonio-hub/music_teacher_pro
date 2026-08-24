/* ================= Interações de arrasto da Linha do Tempo =================
   Pacote "Edição fluida" — item 2: seleção múltipla por retângulo de
   arrasto (marquee) no fundo da timeline. O resultado alimenta o MESMO
   estado.selectedRange do Shift+clique, então tudo que já consome a
   seleção múltipla (barra de ações em massa, Ctrl+C, excluir) funciona
   sem mudança.

   Vive FORA de linhaDoTempo.js (protegido) de propósito: #tl e #tlGrid
   são nós persistentes (renderTimeline só limpa os FILHOS do grid),
   então listeners aqui sobrevivem a todo re-render — mesma técnica do
   clique-de-cursor em controles.js. */

import { $ } from './dom.js';
import { STRINGS, TL_LABEL_W } from './modelo.js';
import { estado, emModoAluno, pxPerTick, curDur } from './estado.js';
import { renderTimeline, LANE_H, TL_TOP } from './linhaDoTempo.js';
import { snapshot } from './edicao.js';

const LIMIAR_ARRASTO = 5;   /* px de movimento até virar arrasto de verdade — abaixo disso continua sendo o clique normal (cursor) */

/* Suprime o PRÓXIMO click depois de um arrasto real — sem isso, o click
   que o navegador dispara no mouseup cairia no handler de cursor do #tl
   (controles.js) e apagaria a seleção recém-feita. Captura na janela
   (roda antes de qualquer handler de bubble) + janela de tempo curta:
   se nenhum click chegar logo (ex.: mouseup fora do navegador), nenhum
   clique legítimo futuro é engolido. */
function suprimirProximoClick() {
  const fim = performance.now();
  const engolir = ev => {
    window.removeEventListener('click', engolir, true);
    if (performance.now() - fim < 300) { ev.stopPropagation(); ev.preventDefault(); }
  };
  window.addEventListener('click', engolir, true);
}

/* y (coordenada dentro do #tl) → índice de faixa/corda, preso aos
   limites — a timeline usa tabStringOrder() (identidade), então índice
   de faixa === índice da corda no evento. */
function laneDoY(yTl) {
  return Math.max(0, Math.min(STRINGS.length - 1, Math.floor((yTl - TL_TOP) / LANE_H)));
}

export function ligarInteracoesTimeline() {
  $('tl').addEventListener('mousedown', ev => {
    if (ev.button !== 0 || emModoAluno()) return;
    const bloco = ev.target.closest('.ev');
    /* A alça de duração (.ev-resize-handle) nunca chega aqui: o
       mousedown dela já para a propagação em linhaDoTempo.js. */
    if (bloco) { if (!estado.playing) iniciarArrastoMover(ev, +bloco.dataset.i); return; }
    iniciarMarquee(ev);
  });
}

function iniciarMarquee(ev0) {
  ev0.preventDefault();   /* sem seleção de texto da régua durante o arrasto */
  const tl = $('tl');
  const x0 = ev0.clientX, y0 = ev0.clientY;
  let caixa = null;

  const onMove = mv => {
    if (!caixa) {
      if (Math.abs(mv.clientX - x0) < LIMIAR_ARRASTO && Math.abs(mv.clientY - y0) < LIMIAR_ARRASTO) return;
      caixa = document.createElement('div');
      caixa.className = 'tl-marquee';
      tl.appendChild(caixa);   /* irmão de #tlGrid: o renderTimeline de cada frame não o destrói */
    }
    const rect = tl.getBoundingClientRect();
    const l = Math.min(x0, mv.clientX) - rect.left, t = Math.min(y0, mv.clientY) - rect.top;
    const w = Math.abs(mv.clientX - x0), h = Math.abs(mv.clientY - y0);
    caixa.style.left = l + 'px'; caixa.style.top = t + 'px';
    caixa.style.width = w + 'px'; caixa.style.height = h + 'px';
    aplicarSelecaoMarquee(l, t, w, h);
  };
  const onUp = () => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    if (!caixa) return;   /* nem virou arrasto: o click de cursor segue o fluxo de sempre */
    caixa.remove();
    suprimirProximoClick();
  };
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}

/* ================= Item 3: arrastar nota(s) pra mover =================
   Horizontal = tempo, com snap na grade da DURAÇÃO ATIVA (curDur() — a
   figura selecionada no painel Ritmo), então a nota nunca cai numa
   posição não-representável. Vertical = troca de corda (lanes), presa
   aos limites de STRINGS. Se o bloco arrastado faz parte da seleção
   múltipla, o grupo inteiro move junto preservando posições relativas.

   Durante o arrasto o preview é só transform CSS nos blocos (dados
   intocados, nenhum renderTimeline) — isso evita que o normalize() de
   um frame intermediário remova a própria nota arrastada ao cruzar
   outra. Os dados só mudam no mouseup: 1 snapshot() = 1 passo de undo. */
function iniciarArrastoMover(ev0, i0) {
  ev0.preventDefault();   /* sem seleção de texto/arrasto nativo no caminho */
  if (!estado.events[i0]) return;
  const grupo = (estado.selectedRange && estado.selectedRange.includes(i0))
    ? estado.selectedRange.slice()
    : [i0];
  /* refs aos OBJETOS (índices são frágeis): originais de start/corda */
  const itens = grupo.map(i => ({ ref: estado.events[i], start0: estado.events[i].start, string0: estado.events[i].string }))
    .filter(x => x.ref);
  if (!itens.length) return;
  const soNotas = itens.filter(x => !x.ref.rest);
  const menorStart = Math.min(...itens.map(x => x.start0));
  const x0 = ev0.clientX, y0 = ev0.clientY;
  let arrastou = false, dTicks = 0, dLanes = 0;

  const onMove = mv => {
    const dx = mv.clientX - x0, dy = mv.clientY - y0;
    if (!arrastou) {
      if (Math.abs(dx) < LIMIAR_ARRASTO && Math.abs(dy) < LIMIAR_ARRASTO) return;
      arrastou = true;
      document.body.classList.add('arrastando-ev');
    }
    const ppt = pxPerTick();
    const passo = Math.max(1, curDur());
    dTicks = Math.round((dx / ppt) / passo) * passo;
    if (menorStart + dTicks < 0) dTicks = Math.ceil(-menorStart / passo) * passo;   /* nunca antes do tick 0, mantendo o snap */
    dLanes = Math.round(dy / LANE_H);
    /* preso aos limites: TODAS as notas do grupo precisam continuar em cordas existentes */
    if (soNotas.length) {
      const minS = Math.min(...soNotas.map(x => x.string0)), maxS = Math.max(...soNotas.map(x => x.string0));
      dLanes = Math.max(-minS, Math.min(STRINGS.length - 1 - maxS, dLanes));
    } else {
      dLanes = 0;   /* só pausas: pausa atravessa as cordas, não tem vertical */
    }
    itens.forEach(x => {
      const el = document.querySelector(`.ev[data-i="${estado.events.indexOf(x.ref)}"]`);
      if (el) el.style.transform = `translate(${dTicks * ppt}px, ${x.ref.rest ? 0 : dLanes * LANE_H}px)`;
    });
  };

  const onUp = () => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    document.body.classList.remove('arrastando-ev');
    if (!arrastou) return;   /* clique normal no bloco: seleção de sempre (linhaDoTempo.js) */
    suprimirProximoClick();
    if (dTicks === 0 && dLanes === 0) { renderTimeline(); return; }   /* voltou pro lugar: só limpa o transform */
    snapshot();
    const movidos = new Set(itens.map(x => x.ref));
    itens.forEach(x => {
      x.ref.start = x.start0 + dTicks;
      if (!x.ref.rest) x.ref.string = x.string0 + dLanes;
    });
    /* Nota movida VENCE a que já estava no destino (mesma corda, mesmo
       instante) — o normalize() decide esse empate por ordem de índice,
       que aqui é arbitrária, então o perdedor é removido explicitamente. */
    estado.events = estado.events.filter(e =>
      movidos.has(e) || e.rest ||
      !itens.some(x => !x.ref.rest && x.ref.string === e.string && x.ref.start === e.start));
    renderTimeline();
    /* re-seleciona os movidos (índices novos pós-normalize) pra permitir
       ajustar de novo em seguida sem re-selecionar na mão */
    const idxs = itens.map(x => estado.events.indexOf(x.ref)).filter(i => i >= 0).sort((a, b) => estado.events[a].start - estado.events[b].start);
    if (idxs.length > 1) { estado.selectedRange = idxs; estado.selectedEv = null; }
    else { estado.selectedRange = null; estado.selectedEv = idxs.length ? idxs[0] : null; }
    renderTimeline();
  };
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
}

/* Retângulo (coordenadas do #tl) → seleção: intervalo de TEMPO
   (qualquer sobreposição horizontal com o bloco conta) × faixa de
   CORDAS (as lanes que o retângulo cobre). Diferente do Shift+clique
   (que é só temporal, todas as cordas), o marquee respeita as cordas —
   dá pra selecionar só a linha do E, por exemplo. Pausa atravessa todas
   as faixas na timeline, então entra só pelo critério de tempo, igual
   ao bloco visual que ela ocupa. */
function aplicarSelecaoMarquee(l, t, w, h) {
  const ppt = pxPerTick();
  const tMin = Math.max(0, (l - TL_LABEL_W) / ppt);
  const tMax = Math.max(0, (l + w - TL_LABEL_W) / ppt);
  const laneMin = laneDoY(t), laneMax = laneDoY(t + h);
  const idxs = estado.events
    .map((e, i) => ({ e, i }))
    .filter(({ e }) => e.start < tMax && e.start + e.dur > tMin)
    .filter(({ e }) => e.rest || (e.string >= laneMin && e.string <= laneMax))
    .sort((a, b) => a.e.start - b.e.start)
    .map(({ i }) => i);
  estado.selectedEv = null;
  estado.selectedRange = idxs.length ? idxs : null;
  renderTimeline();
}
