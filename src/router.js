/* ================= Router (hash routing) =================
   4 vistas navegáveis: #home (landing) · #gestor (biblioteca/cursos) ·
   #estudio (editor do bloco selecionado) · #aluno (Modo Prática).
   location.hash é a ÚNICA fonte de verdade de navegação — a nav bar,
   os botões da Home, o #modeSwitch da sidebar (ver modo.js) e a
   seleção de bloco na árvore apenas ESCREVEM o hash; só este módulo
   reage a hashchange e aplica os efeitos (modo + body[data-rota]).
   Só a Home tem uma <section> física própria (#view-home): as outras
   3 vistas são lógicas — os painéis do editor e do Modo Prática são os
   MESMOS nós DOM (braço/timeline/digitação compartilhados entre
   Professor e Aluno), então mover cada um pra um wrapper próprio
   duplicaria painéis vivos; em vez disso o CSS liga/desliga por
   body[data-rota], o mesmo mecanismo já usado por mode-teacher/
   mode-student/data-bloco-tipo (ver "Roteamento por hash" em
   estilo.css). */

import { setModo } from './modo.js';
import { estado } from './estado.js';
import { carregarCursos, carregarModulos, carregarAulas } from './storage.js';

const ROTAS = ['home', 'gestor', 'estudio', 'aluno'];

/* Breadcrumb somente-leitura do Estúdio ("Curso › Módulo › Aula" —
   ver #estudioBreadcrumb no index.html): nomes resolvidos na ENTRADA
   da rota a partir dos ids ativos que selecionarBlocoProfessor já
   grava em estado (cursoAtivoId/moduloAtivoId/aulaEmEdicaoId) — o
   router só LÊ estado e storage, nunca escreve neles. Recalcular a
   cada entrada basta: com a sidebar escondida no #estudio, não há como
   trocar de bloco sem passar pelo #gestor antes. */
function renderizarBreadcrumbEstudio() {
  const el = id => document.getElementById(id);
  const nome = (lista, id) => (lista.find(x => x.id === id) || {}).nome || '—';
  if (!el('bcCursoNome')) return;
  el('bcCursoNome').textContent = nome(carregarCursos(), estado.cursoAtivoId);
  el('bcModuloNome').textContent = nome(carregarModulos(), estado.moduloAtivoId);
  el('bcAulaNome').textContent = nome(carregarAulas(), estado.aulaEmEdicaoId);
}

function aplicarRota() {
  let rota = (location.hash || '').replace(/^#/, '');
  /* hash vazio ou desconhecido → #home (replaceState não dispara
     hashchange nem fabrica entrada no histórico — aplica em linha) */
  if (!ROTAS.includes(rota)) {
    rota = 'home';
    history.replaceState(null, '', '#home');
  }
  /* Estúdio sem bloco em edição (F5/link direto — data-bloco-tipo não
     é persistido) → cai no Gestor pra escolher o que editar */
  if (rota === 'estudio' && !document.body.dataset.blocoTipo) {
    rota = 'gestor';
    history.replaceState(null, '', '#gestor');
  }
  /* Rota manda no modo; setModo já é idempotente (retorna cedo se o
     modo não mudou), então back/forward nunca re-executa snapshot/
     restore à toa. #home não força modo — só cobre tudo visualmente. */
  if (rota === 'aluno') setModo('student');
  else if (rota === 'gestor' || rota === 'estudio') setModo('teacher');
  if (rota === 'estudio') renderizarBreadcrumbEstudio();
  document.body.dataset.rota = rota;
}

export function inicializarRouter() {
  window.addEventListener('hashchange', aplicarRota);
  /* Gestor→Estúdio sem tocar em biblioteca.js: selecionarBlocoProfessor
     grava body[data-bloco-tipo] como sinal canônico de "bloco aberto no
     editor" (e limparEditorContextual o remove ao excluir o bloco).
     Observar o EFEITO (atributo) em vez do clique evita falso-positivo
     dos botões de hover da árvore (renomear/excluir/mover) e cobre
     navegação programática — e a simetria devolve pro Gestor se o
     bloco aberto for excluído estando no Estúdio. */
  new MutationObserver(() => {
    const temBloco = !!document.body.dataset.blocoTipo;
    if (document.body.dataset.rota === 'gestor' && temBloco) location.hash = '#estudio';
    if (document.body.dataset.rota === 'estudio' && !temBloco) location.hash = '#gestor';
  }).observe(document.body, { attributes: true, attributeFilter: ['data-bloco-tipo'] });
  aplicarRota();
}
