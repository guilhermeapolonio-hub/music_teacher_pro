/* ================= Overlay dos sinais de repetição (Moderna) =================
   Exibe ‖: / :‖ / 1ª/2ª casa acima dos números de compasso da visão
   Moderna, no nó estático #repeticoesOverlay dentro de #tlScroll —
   SEM tocar linhaDoTempo.js (protegido): renderTimeline() só mexe em
   #tl/#tlGrid, então o overlay sobrevive a todo re-render; as posições
   usam a MESMA régua tick→pixel do playhead (TL_LABEL_W + tick ×
   pxPerTick), então acompanham zoom e scroll de graça (nó absoluto
   dentro do container rolável, igual ao playhead). Auto-atualização
   por assinatura num polling leve — mesmo padrão do acordesFaixa.js:
   marcar/desmarcar, desfazer, trocar exercício e Ctrl+=/Ctrl+- refletem
   sem nenhuma chamada explícita nos call sites. Nas visões Partitura/
   Tablatura o overlay é ocultado por CSS (.tl-panel.modo-tablatura) —
   lá os sinais são desenhados no próprio SVG (ver partitura.js). */

import { $ } from './dom.js';
import { TL_LABEL_W } from './modelo.js';
import { estado, pxPerTick } from './estado.js';
import { getMedidas } from './linhaDoTempo.js';

let assinatura = null;

function render() {
  const ov = $('repeticoesOverlay');
  if (!ov) return;
  const rep = estado.repeticoes || {};
  const chaves = Object.keys(rep);
  if (!chaves.length) {
    if (ov.innerHTML) { ov.innerHTML = ''; assinatura = null; }
    return;
  }
  const medidas = getMedidas();
  const sig = estado.tlZoom + '|' + medidas.length + '|' + JSON.stringify(rep);
  if (sig === assinatura) return;
  assinatura = sig;
  const ppt = pxPerTick();
  ov.innerHTML = chaves.map(k => {
    const m = medidas[parseInt(k, 10)];
    if (!m) return '';   /* marca além do fim atual do exercício: só não desenha */
    const mk = rep[k];
    const x = TL_LABEL_W + m.startTick * ppt;
    const xF = TL_LABEL_W + (m.startTick + m.ticks) * ppt;
    let html = '';
    if (mk.start) html += `<span class="rep-sinal" style="left:${x + 2}px">‖:</span>`;
    if (mk.end) html += `<span class="rep-sinal rep-sinal-fim" style="left:${xF - 2}px">:‖</span>`;
    if (mk.volta) html += `<span class="rep-volta" style="left:${x + 2}px; width:${Math.max(20, xF - x - 6)}px">${mk.volta}.</span>`;
    return html;
  }).join('');
}

export function inicializarRepeticoesOverlay() {
  setInterval(render, 150);
  render();
}
