/* ================= Router (hash routing) =================
   6 vistas navegáveis: #instrumento (seleção de instrumento — SEMPRE
   aparece vindo dos 3 botões da Home, mesmo com instrumento já salvo,
   permitindo trocar a cada sessão; também aparece por deep-link direto
   sem instrumento salvo ainda. Nunca aparece em cross-navegação pela
   sidebar — ver guard abaixo) · #home (landing — PORTA DE ENTRADA do app: todo boot pela raiz,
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

/* Rota que o professor tentou abrir sem instrumento escolhido ainda, OU
   vindo da Home (capturadas pelo guard abaixo) — consumida uma vez por
   escolherInstrumento() (telaInstrumento.js) pra continuar pro destino
   original em vez de cair sempre em #home. null quando a ida a
   #instrumento não veio de um redirecionamento (ex.: deep-link direto
   pra #instrumento). */
let destinoPendente = null;
export function consumirDestinoPendente() {
  const d = destinoPendente;
  destinoPendente = null;
  return d;
}

/* Rota resolvida na chamada ANTERIOR de aplicarRota() — só existe pra
   alimentar o guard "veio da Home" abaixo (distingue clique num dos 3
   botões da Home de um deep-link direto/link da sidebar, que têm o
   MESMO formato de hashchange — a única diferença observável é de onde
   se estava um instante atrás). null no boot (1ª chamada, ainda não há
   "anterior" — deep-link de boot direto continua tratado como sempre). */
let rotaAnterior = null;
const DESTINOS_REAIS = ['gestor', 'estudio', 'aluno'];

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
  /* Guard de instrumento — #instrumento abre em 2 casos, cada um
     guardando a rota pretendida em destinoPendente pra continuar pra lá
     depois da escolha:
     1) sem instrumento escolhido ainda (btp_instrumento_ativo vazio) —
        qualquer destino real (deep-link direto, link da sidebar) força
        a escolha primeiro;
     2) COM instrumento já salvo, mas vindo da Home (rotaAnterior nesta
        MESMA sessão de JS era 'home' — só assim dá pra distinguir um
        clique nos 3 botões da Home de um deep-link/link da sidebar, que
        têm o mesmo formato de hashchange): a Home sempre pede
        confirmação/troca de instrumento, mesmo já tendo um salvo — é o
        ÚNICO gatilho que reabre #instrumento com instrumento já ativo
        (cross-navegação Gestor↔Estúdio pela sidebar continua direta,
        sem passar por aqui, porque rotaAnterior não é 'home' nesse
        caso). */
  const veioDaHomeParaDestino = rotaAnterior === 'home' && DESTINOS_REAIS.includes(rota);
  if ((!estado.instrumentoAtivo || veioDaHomeParaDestino) && rota !== 'instrumento' && rota !== 'home') {
    destinoPendente = rota;
    rota = 'instrumento';
    history.replaceState(null, '', '#instrumento');
  }
  rotaAnterior = rota;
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
