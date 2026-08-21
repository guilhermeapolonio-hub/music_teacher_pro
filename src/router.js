/* ================= Router (hash routing) =================
   6 vistas navegáveis: #instrumento (seleção de instrumento — a PORTA
   DE ENTRADA do app: todo boot pela raiz, sem hash, cai nela, mesmo
   com instrumento já salvo; ver regra de boot abaixo) ·
   #home (landing) · #gestor (biblioteca/cursos) · #estudio (editor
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

function aplicarRota() {
  let rota = (location.hash || '').replace(/^#/, '');
  if (!rota) {
    /* Hash vazio (abrir o app pela RAIZ) → SEMPRE #instrumento, mesmo
       com instrumento já salvo: a tela de seleção é a porta de entrada
       do app — a pessoa escolhe/confirma o instrumento toda vez, e só
       então segue pro #home (ver escolherInstrumento em
       telaInstrumento.js). Deep-link (hash presente na URL) NÃO passa
       por aqui — com instrumento salvo vai direto pra rota pedida; sem
       instrumento salvo, o guard logo abaixo segura em #instrumento.
       replaceState não dispara hashchange nem fabrica entrada no
       histórico — aplica em linha. */
    rota = 'instrumento';
    history.replaceState(null, '', '#instrumento');
  } else if (!ROTAS.includes(rota)) {
    /* hash desconhecido → #home, como sempre. */
    rota = 'home';
    history.replaceState(null, '', '#home');
  }
  /* Guard INCONDICIONAL de instrumento: sem instrumento escolhido
     ainda (btp_instrumento_ativo vazio), NENHUMA rota real abre —
     qualquer destino (hash vazio, deep-link direto pra #estudio/#aluno
     etc., link da nav) redireciona pra #instrumento até o professor
     escolher. Antes esse guard vivia só no branch de hash vazio acima:
     abrir o app direto numa URL com #hash pulava a checagem inteira e
     a tela pedida carregava com os dados de fábrica do Baixo
     (modelo.js) sem nunca passar pela escolha — bug de deep-link
     corrigido movendo o guard pra cá, depois da resolução do hash e
     antes de qualquer efeito de rota. Com instrumento já salvo o guard
     é neutro (main.js já sincronizou setInstrumento() no boot, antes
     do router). */
  if (!estado.instrumentoAtivo && rota !== 'instrumento') {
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
