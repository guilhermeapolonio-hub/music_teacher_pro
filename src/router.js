/* ================= Router (hash routing) =================
   6 vistas navegáveis: #instrumento (seleção de instrumento — aparece
   só quando falta escolher, disparada pelos 3 botões da Home ou por
   um deep-link direto sem instrumento salvo ainda; ver guard abaixo)
   · #home (landing — PORTA DE ENTRADA do app: todo boot pela raiz,
   sem hash, cai nela) · #gestor (biblioteca/cursos) · #estudio (editor
   autônomo — abre em branco direto ou com o bloco selecionado numa
   aula) · #aluno (Modo Prática) · #progresso (painel de
   acompanhamento, somente leitura — ver progresso.js; como a Home,
   não força modo).
   location.hash é a ÚNICA fonte de verdade de navegação — a nav bar,
   os botões da Home e a seleção de bloco no mural apenas ESCREVEM o
   hash; só este módulo reage a hashchange e aplica os efeitos
   (modo + body[data-rota]).
   Só a Home tem uma <section> física própria (#view-home): as outras
   4 vistas são lógicas — os painéis do editor e do Modo Prática são os
   MESMOS nós DOM (braço/timeline/digitação compartilhados entre
   Professor e Aluno), então mover cada um pra um wrapper próprio
   duplicaria painéis vivos; em vez disso o CSS liga/desliga por
   body[data-rota], o mesmo mecanismo já usado por mode-teacher/
   mode-student/data-bloco-tipo (ver "Roteamento por hash" em
   estilo.css). #instrumento É física, como a Home (ver #view-instrumento
   em index.html/telaInstrumento.js). */

import { setModo } from './modo.js';
import { estado } from './estado.js';
import { renderInstrumentoBadge } from './telaInstrumento.js';

const ROTAS = ['instrumento', 'home', 'gestor', 'estudio', 'aluno', 'progresso'];

/* Rota que o professor tentou abrir sem instrumento escolhido ainda
   (capturada pelo guard abaixo) — consumida uma vez por
   escolherInstrumento() (telaInstrumento.js) pra continuar pro destino
   original em vez de cair sempre em #home. null quando a ida a
   #instrumento não veio de um redirecionamento (ex.: deep-link direto
   pra #instrumento, ou troca voluntária pelo badge). */
let destinoPendente = null;
export function consumirDestinoPendente() {
  const d = destinoPendente;
  destinoPendente = null;
  return d;
}

function aplicarRota() {
  let rota = (location.hash || '').replace(/^#/, '');
  if (!rota) {
    /* Hash vazio (abrir o app pela RAIZ) → #home — a Home é a porta de
       entrada do app; #instrumento só aparece quando falta escolher
       (guard abaixo), disparado pelos 3 botões da Home, não pelo boot
       em si. replaceState não dispara hashchange nem fabrica entrada
       no histórico — aplica em linha. */
    rota = 'home';
    history.replaceState(null, '', '#home');
  } else if (!ROTAS.includes(rota)) {
    /* hash desconhecido → #home, como sempre. */
    rota = 'home';
    history.replaceState(null, '', '#home');
  }
  /* Guard de instrumento: sem instrumento escolhido ainda
     (btp_instrumento_ativo vazio), nenhuma rota REAL abre (#home e a
     própria #instrumento ficam de fora) — qualquer destino real
     (deep-link direto pra #estudio/#aluno etc., link da nav, um dos 3
     botões da Home) redireciona pra #instrumento até o professor
     escolher, guardando a rota pretendida em destinoPendente pra
     continuar pra lá depois da escolha. Com instrumento já salvo o
     guard é neutro (main.js já sincronizou setInstrumento() no boot,
     antes do router) — qualquer rota, inclusive vinda de um dos
     botões da Home, abre direto, sem passar por #instrumento. */
  if (!estado.instrumentoAtivo && rota !== 'instrumento' && rota !== 'home') {
    destinoPendente = rota;
    rota = 'instrumento';
    history.replaceState(null, '', '#instrumento');
  }
  /* Rota manda no modo; setModo já é idempotente (retorna cedo se o
     modo não mudou), então back/forward nunca re-executa snapshot/
     restore à toa. #home/#instrumento não forçam modo — só cobrem
     tudo visualmente. */
  if (rota === 'aluno') setModo('student');
  else if (rota === 'gestor' || rota === 'estudio') setModo('teacher');
  document.body.dataset.rota = rota;
  /* Recalcula a visibilidade do badge de instrumento a cada troca de
     rota — ele usa style.display inline (mesmo padrão do badge de
     sessão), que tem especificidade maior que a regra CSS
     body[data-rota="instrumento"] .instrumento-badge{display:none;} —
     sem isto o badge ficaria "preso" visível/escondido do jeito que
     estava da última vez que renderInstrumentoBadge() rodou. */
  renderInstrumentoBadge();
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
