/* ================= Faixa de leitura da tela de Texto (Modo Aluno) =================
   Envolve o #videoOrientacoesTexto num wrapper .balao-leitura — a FAIXA
   vertical full-height "glass" (fundo escuro translúcido + blur + glow
   roxo, cantos retos) das telas de Texto/Preparação/Parabéns; o antigo
   balão de fala com rabicho foi substituído por ela (o nome da classe
   ficou pelo histórico). O wrapper segue necessário: o texto rola
   internamente (overflow-y:auto) e a faixa precisa de um contêiner de
   altura cheia pro texto sempre começar no MESMO ponto do topo,
   independente do tamanho do conteúdo.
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

/* O "🟢 Lido/Visto — Próximo" das telas de TEXTO e VÍDEO também vive
   dentro da moldura da própria tela — mas o botão (#concluirExercicioBtn)
   é COMPARTILHADO entre as telas e o fluxo guiado, então não pode mudar
   de casa estaticamente: o MESMO nó é relocado conforme a tela (padrão
   já usado pela Digitação entre rotas — listeners sobrevivem ao
   appendChild). Texto → dentro do balão de leitura; Vídeo → dentro da
   moldura glass (#molduraVideo — NUNCA dentro do #videoQuadrante, que
   tem o innerHTML limpo a cada troca de vídeo); qualquer outra tela →
   de volta à posição original na mediabar (antes de .parabens-acoes). */
function observarBotaoConcluir(balao) {
  const btn = $('concluirExercicioBtn');
  const acoes = $('parabensAcoes');
  const container = document.querySelector('.aluno-mediabar-container');
  const moldura = $('molduraVideo');
  if (!btn || !container) return;
  const mediabar = container.querySelector('.aluno-mediabar');
  const reposicionar = () => {
    const aluno = document.body.classList.contains('mode-student');
    const tipo = document.body.dataset.blocoTipoAluno;
    /* Ações da tela de Parabéns ("Continuar praticando" / "Próximo"):
       DENTRO do quadro (balão) na própria tela — layout exclusivo dela,
       avatar grande + quadro com texto e botões (ver [data-bloco-tipo-
       aluno="parabens"] em estilo.css) — e de volta à mediabar fora
       dela. Devolvidas ANTES do reposicionamento do btn abaixo, que usa
       #parabensAcoes como referência de insertBefore quando ele está no
       container. */
    if (acoes) {
      if (aluno && tipo === 'parabens') {
        if (acoes.parentElement !== balao) balao.appendChild(acoes);
      } else if (acoes.parentElement !== container) {
        container.insertBefore(acoes, mediabar);
      }
    }
    if (aluno && tipo === 'texto') {
      if (btn.parentElement !== balao) balao.appendChild(btn);
    } else if (aluno && tipo === 'video' && moldura) {
      if (btn.parentElement !== moldura) moldura.appendChild(btn);
    } else if (btn.parentElement !== container) {
      /* #parabensAcoes pode estar no balão neste momento — cai na
         mediabar como referência pra manter a posição de sempre. */
      container.insertBefore(btn, (acoes && acoes.parentElement === container) ? acoes : mediabar);
    }
  };
  new MutationObserver(reposicionar)
    .observe(document.body, { attributes: true, attributeFilter: ['data-bloco-tipo-aluno', 'class'] });
  reposicionar();
}
