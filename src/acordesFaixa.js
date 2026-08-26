/* ================= Faixa de acordes (Prática) =================
   Tira horizontal abaixo da Linha do Tempo, visível SÓ no Modo Aluno,
   exibindo as marcações de acorde do exercício (estado.acordesFaixa,
   gravadas ao Inserir Acorde no Harmonia do Estúdio — ver controles.js)
   como cifra/lead sheet: nome + diagrama em miniatura (o MESMO gerador
   svgDiagramaAcorde do painel Harmonia, ver acordes.js), cada marcação
   na posição X do seu tick, pela MESMA régua tick→pixel da timeline
   (TL_LABEL_W + tick × pxPerTick). Faixa some por completo quando não
   há marcação (não ocupa espaço).

   Sincronização com o playback SEM tocar player.js (protegido): o
   #playhead já exibe o tick de CONTEÚDO com loop, count-in e mudança
   de BPM em tempo real resolvidos (ver animate em player.js) — aqui um
   polling leve (~120ms, acorde muda no ritmo de compassos, não de
   frames) converte a posição do playhead de volta pra tick e acende a
   marcação corrente (a de maior tick ≤ tick atual). O mesmo polling
   faz o re-render por assinatura (lista de acordes + zoom da timeline
   + modo): a faixa se atualiza sozinha em inserção, undo, troca de
   exercício, Ctrl+=/Ctrl+- — sem precisar de chamada explícita em
   cada call site.

   Scroll horizontal: espelha o scrollLeft do #tlScroll via transform
   no miolo (listener de scroll — cobre tanto o arrasto manual quanto a
   rolagem contínua do playback, que já escreve scrollLeft por frame). */

import { $ } from './dom.js';
import { TL_LABEL_W } from './modelo.js';
import { estado, pxPerTick, emModoAluno } from './estado.js';
import { svgDiagramaAcorde } from './acordes.js';

const ESCALA_DIAGRAMA = 0.5;   /* miniatura: 50×55px (metade do painel Harmonia) */

let assinaturaRender = null;   /* último conteúdo desenhado — re-render só quando muda */
let idxDestacado = -1;         /* marcação acesa no momento (índice em estado.acordesFaixa) */

function renderFaixa() {
  const faixa = $('acordesFaixa');
  const inner = $('acordesFaixaInner');
  if (!faixa || !inner) return;
  const lista = estado.acordesFaixa;
  if (!emModoAluno() || !lista.length) {
    if (faixa.style.display !== 'none') { faixa.style.display = 'none'; inner.innerHTML = ''; assinaturaRender = null; }
    return;
  }
  const assinatura = estado.tlZoom + '|' + estado.capotraste + '|' + JSON.stringify(lista);
  if (assinatura === assinaturaRender && faixa.style.display !== 'none') return;
  assinaturaRender = assinatura;
  idxDestacado = -1;
  const ppt = pxPerTick();
  inner.innerHTML = lista.map((a, i) => {
    /* casaBarra (shape de pestana) e capo do exercício vão pro gerador
       compartilhado — barra de pestana + rótulo "Capo N", mesmo visual
       do painel Harmonia (ver svgDiagramaAcorde em acordes.js). */
    const d = svgDiagramaAcorde(a.shape, ESCALA_DIAGRAMA, { casaBarra: a.casaBarra, capo: estado.capotraste });
    const x = TL_LABEL_W + a.tick * ppt;
    return `<div class="acorde-marcacao" data-i="${i}" style="left:${x}px">
      <div class="acorde-marcacao-nome">${a.nome}</div>
      ${d ? `<svg class="acorde-marcacao-diagrama" viewBox="0 0 ${d.w} ${d.h}" width="${d.w}" height="${d.h}">${d.markup}</svg>` : ''}
    </div>`;
  }).join('');
  faixa.style.display = 'block';
  sincronizarScroll();
}

/* Acende a marcação corrente durante o playback: a de maior tick ≤
   posição do playhead (o acorde "vigente" — aparece uma vez e fica
   aceso por toda a duração, sem repetir a cada compasso). Fora de
   playback (playhead oculto), nenhuma acesa. */
function atualizarDestaque() {
  const inner = $('acordesFaixaInner');
  if (!inner || !inner.childElementCount) return;
  let idx = -1;
  const ph = $('playhead');
  if (estado.playing && !estado.metroOnly && ph && ph.style.display !== 'none') {
    const px = parseFloat(ph.style.left);
    if (!isNaN(px)) {
      const tickAtual = (px - TL_LABEL_W) / pxPerTick();
      estado.acordesFaixa.forEach((a, i) => { if (a.tick <= tickAtual) idx = i; });
    }
  }
  if (idx === idxDestacado) return;
  idxDestacado = idx;
  [...inner.children].forEach(el => el.classList.toggle('atual', el.dataset.i === String(idx)));
}

function sincronizarScroll() {
  const sc = $('tlScroll');
  const inner = $('acordesFaixaInner');
  if (sc && inner) inner.style.transform = `translateX(${-sc.scrollLeft}px)`;
}

export function inicializarAcordesFaixa() {
  const sc = $('tlScroll');
  if (sc) sc.addEventListener('scroll', sincronizarScroll);
  setInterval(() => { renderFaixa(); atualizarDestaque(); }, 120);
  renderFaixa();
}
