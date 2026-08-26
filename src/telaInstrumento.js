/* ================= Tela de seleção de instrumento =================
   #instrumento: escolha entre Baixo/Violão/Guitarra. O boot pela raiz
   cai direto em #home; #instrumento aparece SEMPRE que se navega pra
   Gestor/Estúdio/Prática vindo da Home (mesmo com instrumento já
   salvo — permite trocar a cada sessão) e também por deep-link direto
   sem instrumento salvo ainda — disparada pelo guard do router
   (router.js). O card do instrumento ativo já vem destacado
   (.instrumento-card.ativo, ver cardInstrumento abaixo) — confirmar
   sem trocar é só clicar nele de novo. Depois de escolher (ou
   confirmar), segue pro destino que o guard guardou (destinoPendente)
   — ou #home, se a ida pra cá não veio de um redirecionamento
   (deep-link direto pra #instrumento).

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
import { prepararSamplesDoInstrumento } from './audio.js';
import { consumirDestinoPendente } from './router.js';

function escolherInstrumento(key) {
  const inst = INSTRUMENTS[key];
  if (!inst || !inst.calibracao) return;
  /* Confirmar o instrumento que JÁ está ativo (clicar de novo no card
     destacado, vindo da Home com instrumento já salvo — o caso comum
     agora): nada mudou, nada a re-renderizar nem persistir — mas ainda
     precisa seguir pro destino guardado (mesma lógica do fim da função,
     só sem trocar nada no meio). */
  if (key === estado.instrumentoAtivo) {
    const destino = consumirDestinoPendente();
    location.hash = destino ? '#' + destino : '#home';
    return;
  }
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
    prepararSamplesDoInstrumento();   /* caminho SEM reload: troca o banco de samples também (fire-and-forget; com reload, o boot em main.js cobre) */
    /* Se a ida pra #instrumento veio de um redirecionamento do guard
       (clique num dos 3 botões da Home, ou deep-link direto, sem
       instrumento salvo ainda), segue pro destino original em vez de
       #home — ver consumirDestinoPendente em router.js. */
    const destino = consumirDestinoPendente();
    location.hash = destino ? '#' + destino : '#home';
  } else {
    /* Troca de instrumento depois da 1ª vez: telas já renderizadas com
       o instrumento antigo (braço, timeline, filtros de Curso/aula...)
       não se re-renderizam sozinhas. Reload é a forma simples e segura
       de garantir que tudo reflita o novo instrumento, sem orquestrar
       N re-renders manuais pra uma ação rara. O hash vai pro destino
       ANTES do reload — recarregar com #instrumento no hash voltaria
       pra tela de escolha de novo (agora que ela é a raiz de todo boot
       sem hash, o reload precisa "sair" dela explicitamente). Mesma
       lógica de destinoPendente do caminho de 1ª escolha acima — troca
       vinda de um dos 3 botões da Home (agora possível: a Home manda
       pra #instrumento mesmo com instrumento já salvo, ver router.js)
       tem que continuar pro destino, não só cair em #home sempre. No
       boot fresco pós-reload, rotaAnterior (router.js) começa null, e
       instrumentoAtivo já está setado — o guard de "veio da Home" não
       re-dispara, o destino abre direto. */
    const destino = consumirDestinoPendente();
    location.hash = destino ? '#' + destino : '#home';
    location.reload();
  }
}

function cardInstrumento(key) {
  const inst = INSTRUMENTS[key];
  const disponivel = !!inst.calibracao;
  const ativo = key === estado.instrumentoAtivo;
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'instrumento-card' + (disponivel ? '' : ' indisponivel') + (ativo ? ' ativo' : '');
  card.disabled = !disponivel;
  card.title = disponivel ? `Escolher ${inst.label}` : `${inst.label} — em breve`;
  /* Card limpo (redesign "sem fotos" — as artes card_*.png saíram):
     ícone + nome em texto, com a cor de identidade do instrumento
     (corCard, ver instrumentos.js) entregue por variável CSS inline —
     borda de hover/ativo e brilho do ícone leem --cor-card no CSS. */
  card.style.setProperty('--cor-card', inst.corCard || 'var(--accent)');
  const icone = document.createElement('span');
  icone.className = 'instrumento-card-icone';
  icone.textContent = inst.iconeCard || '🎵';
  card.appendChild(icone);
  const nome = document.createElement('span');
  nome.className = 'instrumento-card-nome';
  nome.textContent = inst.label;
  card.appendChild(nome);
  /* Instrumento já ativo (chegando aqui vindo da Home — ver router.js):
     selo + borda na cor de identidade (.instrumento-card.ativo).
     Clicar de novo no mesmo card confirma sem trocar nada (ver
     escolherInstrumento acima). */
  if (ativo) {
    const selo = document.createElement('span');
    selo.className = 'instrumento-card-selo instrumento-card-selo-ativo';
    selo.textContent = '✓ Ativo';
    card.appendChild(selo);
  }
  if (!disponivel) {
    const selo = document.createElement('span');
    selo.className = 'instrumento-card-selo';
    selo.textContent = 'Em breve';
    card.appendChild(selo);
  }
  if (disponivel) card.addEventListener('click', () => escolherInstrumento(key));
  return card;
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
