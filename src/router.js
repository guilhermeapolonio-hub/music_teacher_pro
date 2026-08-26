/* ================= Router (hash routing) =================
   5 vistas navegáveis: #home (landing — PORTA DE ENTRADA do app: todo
   boot pela raiz, sem hash, cai nela; inclui a seleção de instrumento
   como 2ª seção, ver telaInstrumento.js — a antiga rota #instrumento
   foi fundida na Home no redesign) · #gestor (biblioteca/cursos) ·
   #estudio (editor autônomo — abre em branco direto ou com o bloco
   selecionado numa aula) · #aluno (Modo Prática) · #progresso (painel
   de acompanhamento, somente leitura — ver progresso.js; como a Home,
   não força modo).
   location.hash é a ÚNICA fonte de verdade de navegação — os botões
   da Home e a seleção de bloco no mural apenas ESCREVEM o hash; só
   este módulo reage a hashchange e aplica os efeitos
   (modo + body[data-rota]).
   Só a Home tem uma <section> física própria (#view-home): as outras
   vistas são lógicas — os painéis do editor e do Modo Prática são os
   MESMOS nós DOM (braço/timeline/digitação compartilhados entre
   Professor e Aluno), então mover cada um pra um wrapper próprio
   duplicaria painéis vivos; em vez disso o CSS liga/desliga por
   body[data-rota], o mesmo mecanismo já usado por mode-teacher/
   mode-student/data-bloco-tipo (ver "Roteamento por hash" em
   estilo.css). */

import { setModo } from './modo.js';

const ROTAS = ['home', 'gestor', 'estudio', 'aluno', 'progresso'];

function aplicarRota() {
  let rota = (location.hash || '').replace(/^#/, '');
  if (!rota || !ROTAS.includes(rota)) {
    /* Hash vazio (abrir pela raiz) ou desconhecido → #home SEMPRE — a
       Home é a porta de entrada e já mostra/permite trocar o
       instrumento ativo na própria tela (sem guard de "escolher
       primeiro": o boot garante um instrumento default, ver main.js).
       replaceState não dispara hashchange nem fabrica entrada no
       histórico — aplica em linha. */
    rota = 'home';
    history.replaceState(null, '', '#home');
  }
  /* Rota manda no modo; setModo já é idempotente (retorna cedo se o
     modo não mudou), então back/forward nunca re-executa snapshot/
     restore à toa. #home/#progresso não forçam modo — só cobrem tudo
     visualmente. */
  if (rota === 'aluno') setModo('student');
  else if (rota === 'gestor' || rota === 'estudio') setModo('teacher');
  document.body.dataset.rota = rota;
}

export function inicializarRouter() {
  window.addEventListener('hashchange', aplicarRota);
  /* Gestor→Estúdio sem tocar em biblioteca.js: selecionarBlocoProfessor
     grava body[data-bloco-tipo] como sinal canônico de "bloco aberto no
     editor". Observar o EFEITO (atributo) em vez do clique evita
     falso-positivo dos botões de hover da árvore (renomear/excluir/
     mover) e cobre navegação programática. O Estúdio é autônomo — não
     existe mais o braço simétrico que devolvia pro Gestor quando o
     bloco aberto era excluído (limparEditorContextual só limpa o
     editor agora; o professor continua no Estúdio, em branco). */
  new MutationObserver(() => {
    const temBloco = !!document.body.dataset.blocoTipo;
    if (document.body.dataset.rota === 'gestor' && temBloco) location.hash = '#estudio';
  }).observe(document.body, { attributes: true, attributeFilter: ['data-bloco-tipo'] });
  aplicarRota();
}
