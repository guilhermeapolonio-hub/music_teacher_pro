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

function escolherInstrumento(key) {
  const inst = INSTRUMENTS[key];
  if (!inst || !inst.calibracao) return;
  const primeiraEscolha = !estado.instrumentoAtivo;
  setInstrumento(key);
  estado.instrumentoAtivo = key;
  gravarValor('btp_instrumento_ativo', key);
  renderInstrumentoBadge();
  if (primeiraEscolha) {
    location.hash = '#home';
  } else {
    /* Troca depois da 1ª vez: telas já renderizadas com o instrumento
       antigo (braço, timeline, filtros de Curso/aula...) não se
       re-renderizam sozinhas. Reload é a forma simples e segura de
       garantir que tudo reflita o novo instrumento, sem orquestrar N
       re-renders manuais pra uma ação rara. */
    location.reload();
  }
}

function cardInstrumento(key) {
  const inst = INSTRUMENTS[key];
  const disponivel = !!inst.calibracao;
  const card = document.createElement('button');
  card.type = 'button';
  card.className = 'instrumento-card' + (disponivel ? '' : ' indisponivel');
  card.disabled = !disponivel;
  card.title = disponivel ? `Escolher ${inst.label}` : `${inst.label} — em breve`;
  const nome = document.createElement('span');
  nome.className = 'instrumento-card-nome';
  nome.textContent = inst.label;
  card.appendChild(nome);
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
