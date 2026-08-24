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
import { estado, emModoAluno, pxPerTick } from './estado.js';
import { renderTimeline, LANE_H, TL_TOP } from './linhaDoTempo.js';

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
    if (ev.target.closest('.ev')) return;   /* bloco de nota tem interações próprias (seleção por clique / alça de duração) */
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
