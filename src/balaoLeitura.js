/* ================= Balão de leitura da tela de Texto (Modo Aluno) =================
   Envolve o #videoOrientacoesTexto num wrapper .balao-leitura — o painel
   "glass" (fundo escuro translúcido + blur + glow roxo) com rabicho
   apontando pro avatar_caneta no canto inferior esquerdo. O wrapper é
   necessário porque o texto rola internamente (overflow-y:auto), e um
   rabicho por pseudo-elemento ficaria clipado se vivesse no próprio
   elemento rolável — no wrapper (sem overflow) ele fica livre.
   Todo o visual/gating é CSS (ver .balao-leitura em estilo.css): fora
   da tela de Texto o wrapper é display:contents (invisível ao layout —
   na tela de Vídeo o mesmo elemento interno segue como legenda comum).
   Sempre visível enquanto a tela de Texto está ativa — sem botão de
   fechar nem temporizador, de propósito. */

import { $ } from './dom.js';

/* Cria o wrapper uma única vez, no boot (ver main.js). Idempotente:
   se o balão já existe, não faz nada. */
export function montarBalaoLeitura() {
  const texto = $('videoOrientacoesTexto');
  if (!texto || texto.parentElement.classList.contains('balao-leitura')) return;
  const balao = document.createElement('div');
  balao.className = 'balao-leitura';
  texto.parentElement.insertBefore(balao, texto);
  balao.appendChild(texto);
  /* "🎸 Vamos praticar!" mora DENTRO do balão, logo abaixo do texto —
     só aparece na tela de Preparação (gate por data-bloco-tipo-aluno
     em estilo.css), então nas telas de Texto/Parabéns o balão segue
     idêntico. */
  const btnPreparo = $('avancarPreparoBtn');
  if (btnPreparo) balao.appendChild(btnPreparo);
  observarBotaoConcluir(balao);
}

/* O "🟢 Lido — Próximo" da tela de TEXTO também vive dentro do balão —
   mas o botão (#concluirExercicioBtn) é COMPARTILHADO com a tela de
   Vídeo ("Visto") e o fluxo guiado, então não pode mudar de casa
   estaticamente: o MESMO nó é relocado conforme a tela (padrão já
   usado pelo #videoQuadrante no modal e pela Digitação entre rotas —
   listeners sobrevivem ao appendChild). Tela de texto → dentro do
   balão; qualquer outra → de volta à posição original na mediabar
   (antes de .parabens-acoes). */
function observarBotaoConcluir(balao) {
  const btn = $('concluirExercicioBtn');
  const container = document.querySelector('.aluno-mediabar-container');
  if (!btn || !container) return;
  const reposicionar = () => {
    const ehTexto = document.body.dataset.blocoTipoAluno === 'texto'
      && document.body.classList.contains('mode-student');
    if (ehTexto) {
      if (btn.parentElement !== balao) balao.appendChild(btn);
    } else if (btn.parentElement !== container) {
      container.insertBefore(btn, $('parabensAcoes'));
    }
  };
  new MutationObserver(reposicionar)
    .observe(document.body, { attributes: true, attributeFilter: ['data-bloco-tipo-aluno', 'class'] });
  reposicionar();
}
