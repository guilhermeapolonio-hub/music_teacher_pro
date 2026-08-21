/* ================= Tela de seleção de instrumento =================
   #instrumento: escolha entre Baixo/Violão/Guitarra, mostrada ANTES do
   #home só na 1ª visita sem instrumento salvo (ver regra de boot em
   router.js). Depois de escolhido, o badge da nav (montado aqui
   também, mesmo padrão do "logado como" em cadastroDemo.js) permite
   trocar a qualquer momento.

   Violão/Guitarra aparecem desabilitados — INSTRUMENTS[key].calibracao
   é null pra eles ainda (ver instrumentos.js, sem foto/calibração de
   pixel do braço) — nunca deixa o professor escolher um instrumento
   que tentaria desenhar um braço sem foto. */

import { $ } from './dom.js';
import { estado } from './estado.js';
import { gravarValor } from './storage.js';
import { setInstrumento } from './modelo.js';
import { INSTRUMENTS } from './instrumentos.js';
import { buildFretboard } from './braco.js';
import { renderTimeline } from './linhaDoTempo.js';

function escolherInstrumento(key) {
  const inst = INSTRUMENTS[key];
  if (!inst || !inst.calibracao) return;
  /* Confirmar o instrumento que JÁ está ativo (caso comum agora que a
     tela #instrumento é a porta de entrada de todo boot pela raiz —
     ver router.js): nada mudou, nada a re-renderizar nem persistir —
     só segue pro #home. Sem isto, confirmar cairia no reload do else
     abaixo, um refresh inteiro à toa em todo boot. */
  if (key === estado.instrumentoAtivo) { location.hash = '#home'; return; }
  const primeiraEscolha = !estado.instrumentoAtivo;
  setInstrumento(key);
  estado.instrumentoAtivo = key;
  document.body.dataset.instrumento = key;   /* CSS de UI por-instrumento (ver main.js/estilo.css) — precisa já valer no caminho SEM reload (1ª escolha) abaixo */
  /* Janela de casas visíveis do braço também precisa acompanhar —
     senão um instrumento com menos casas (violão, 19) herdaria o
     fretHi de quem estava ativo antes (ver mesmo ajuste no boot, em
     main.js). Só relevante aqui pro caminho SEM reload (1ª escolha,
     abaixo) — troca depois da 1ª vez recarrega a página inteira, e
     main.js refaz este mesmo ajuste no boot. */
  estado.fretLo = 0;
  estado.fretHi = inst.maxFret;
  gravarValor('btp_instrumento_ativo', key);
  renderInstrumentoBadge();
  if (primeiraEscolha) {
    /* Braço/timeline já foram montados no boot (main.js) com os dados
       do Baixo (só ele estava ativo até agora, antes desta 1ª
       escolha) — reconstrói os dois pro instrumento recém-escolhido,
       mesmo par de chamadas que definirVisaoBraco() usa pra uma troca
       de visão (controles.js), aqui pra uma troca de instrumento. */
    buildFretboard();
    renderTimeline();
    location.hash = '#home';
  } else {
    /* Troca de instrumento depois da 1ª vez: telas já renderizadas com
       o instrumento antigo (braço, timeline, filtros de Curso/aula...)
       não se re-renderizam sozinhas. Reload é a forma simples e segura
       de garantir que tudo reflita o novo instrumento, sem orquestrar
       N re-renders manuais pra uma ação rara. O hash vai pra #home
       ANTES do reload — recarregar com #instrumento no hash voltaria
       pra tela de escolha de novo (agora que ela é a raiz de todo
       boot sem hash, o reload precisa "sair" dela explicitamente). */
    location.hash = '#home';
    location.reload();
  }
}

function cardInstrumento(key) {
  const inst = INSTRUMENTS[key];
  const disponivel = !!inst.calibracao;
  /* Wrapper à parte do botão: o brilho ambiente por instrumento
     (estilo.css, .instrumento-card-wrap::before) precisa vazar PRA FORA
     da moldura do card (halo maior que o card em si) — o <button> tem
     overflow:hidden (recorte da arte via object-fit:cover), então o
     pseudo-elemento não pode viver dentro dele, senão seria cortado
     junto. data-instrumento é só o hook de cor pro CSS. */
  const cardWrap = document.createElement('div');
  cardWrap.className = 'instrumento-card-wrap';
  cardWrap.dataset.instrumento = key;

  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'instrumento-card' + (disponivel ? '' : ' indisponivel');
  card.disabled = !disponivel;
  card.title = disponivel ? `Escolher ${inst.label}` : `${inst.label} — em breve`;
  /* Arte (cardArt) já é o card inteiro — fundo temático + nome + ícone
     embutidos (ver instrumentos.js) — nada de texto duplicado por cima. */
  const arte = document.createElement('img');
  arte.className = 'instrumento-card-arte';
  arte.src = inst.cardArt;
  arte.alt = inst.label;
  card.appendChild(arte);
  if (!disponivel) {
    const selo = document.createElement('span');
    selo.className = 'instrumento-card-selo';
    selo.textContent = 'Em breve';
    card.appendChild(selo);
  }
  if (disponivel) card.addEventListener('click', () => escolherInstrumento(key));
  cardWrap.appendChild(card);
  return cardWrap;
}

/* Monta os cards de escolha — 1 vez no boot basta (o registro
   INSTRUMENTS é estático em runtime). */
export function renderTelaInstrumento() {
  const wrap = $('instrumentoAcoes');
  if (!wrap) return;
  wrap.innerHTML = '';
  Object.keys(INSTRUMENTS).forEach(key => wrap.appendChild(cardInstrumento(key)));
}

/* Badge da nav (equivalente ao "logado como" — ver renderSessaoUI em
   cadastroDemo.js): mostra o instrumento ativo, clique abre popover
   com as opções pra trocar. Escondido enquanto não há instrumento
   escolhido, ou na própria #instrumento (mostrar "instrumento ativo"
   na tela que ainda está perguntando isso seria confuso) — chamada
   pelo router a cada troca de rota (ver aplicarRota em router.js),
   já que decide via style.display inline (não dá pra deixar só o CSS
   decidir por rota: inline sempre vence a regra de atributo). */
export function renderInstrumentoBadge() {
  const badge = $('instrumentoBadge');
  if (!badge) return;
  const ativo = estado.instrumentoAtivo;
  if (!ativo || document.body.dataset.rota === 'instrumento') { badge.style.display = 'none'; return; }
  const nomeEl = $('instrumentoBadgeNome');
  if (nomeEl) nomeEl.textContent = (INSTRUMENTS[ativo] || {}).label || ativo;
  const menu = $('instrumentoBadgeMenu');
  if (menu) {
    menu.innerHTML = '';
    Object.keys(INSTRUMENTS).forEach(key => {
      const inst = INSTRUMENTS[key];
      const disponivel = !!inst.calibracao;
      const op = document.createElement('button');
      op.type = 'button';
      op.className = 'instrumento-badge-opcao' + (key === ativo ? ' on' : '');
      op.textContent = inst.label + (disponivel ? '' : ' (em breve)');
      op.disabled = !disponivel;
      if (disponivel) op.addEventListener('click', () => { badge.classList.remove('aberto'); escolherInstrumento(key); });
      menu.appendChild(op);
    });
  }
  badge.style.display = 'flex';
}
