/* ================= Esqueleto (vista Gestor) =================
   Painel da área central do #gestor mostrando o CONTAINER selecionado
   nos seletores da sidebar como sequência ordenada de blocos:
   - AULA selecionada → todos os blocos (Texto/Vídeo/Exercício) com CRUD
     completo, slots de exercício pendentes e progresso "X de Y";
   - CURSO ou MÓDULO selecionado SEM aula → blocos de INTRODUÇÃO
     (só Texto/Vídeo — exercício é exclusivo de aula), com CRUD próprio
     sobre carregarCursos/salvarCursos e carregarModulos/salvarModulos e
     edição de conteúdo/URL por mini-form inline no próprio card (o
     editor contextual do Estúdio é acoplado a aula.blocos via
     salvarAlteracoesBloco — não se aplica a curso/módulo).
   Slot de exercício "Pendente" é estado DERIVADO (bloco exercicio com
   events vazio — nunca um flag: o replace integral de
   salvarAlteracoesBloco destruiria qualquer campo extra). O slot tem 2
   caminhos: "Criar no estúdio" (abre em branco marcando a origem em
   sessionStorage — o 💾 Salvar de controles.js devolve pro Gestor) e
   "Usar existente" (arma o modo seleção da Biblioteca de exercícios da
   sidebar — ver seletoresGestor.js — que copia o payload pro slot).
   Sync: biblioteca.js dispara renderAulasCriadas() após toda mutação →
   callback registrado chama renderSeletoresGestor() → que chama
   renderEsqueletoAula() no fim. Ações locais re-renderizam direto. */

import { $ } from './dom.js';
import { estado } from './estado.js';
import { carregarAulas, carregarCursos, carregarModulos, salvarCursos, salvarModulos } from './storage.js';
import {
  selecionarBlocoProfessor, criarBloco, renomearBloco, excluirBloco,
  moverBloco, blocosExercicioDaAula
} from './biblioteca.js';
import { armarSelecaoExercicio } from './seletoresGestor.js';

export const BTP_SLOT_ORIGEM = 'btp_slot_origem';

const ICONE_TIPO = { texto: '📖', video: '🎬', exercicio: '🎸' };

const ehSlotPendente = b => b.tipo === 'exercicio' && !(b.events || []).length;

function nomeDoBloco(b) { return (b.tipo === 'exercicio' ? b.name : b.nome) || '—'; }

function botao(classe, rotulo, titulo, onClick) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = classe;
  el.textContent = rotulo;
  if (titulo) el.title = titulo;
  el.addEventListener('click', onClick);
  return el;
}

/* ---- Container ativo: aula selecionada > módulo > curso ---- */
function containerAtual() {
  if (estado.aulaSelecionadaBibId != null) {
    const aula = carregarAulas().find(a => a.id === estado.aulaSelecionadaBibId);
    if (aula) return { tipo: 'aula', item: aula };
  }
  if (estado.moduloAtivoId != null) {
    const m = carregarModulos().find(x => x.id === estado.moduloAtivoId);
    if (m) return { tipo: 'modulo', item: m };
  }
  if (estado.cursoAtivoId != null) {
    const c = carregarCursos().find(x => x.id === estado.cursoAtivoId);
    if (c) return { tipo: 'curso', item: c };
  }
  return null;
}

/* ---- CRUD de blocos de INTRODUÇÃO (curso/módulo) — containers
   diferentes do CRUD de aula do biblioteca.js, não uma duplicação:
   operam sobre os stores de cursos/módulos via storage.js. ---- */
const STORES_INTRO = {
  curso: { carregar: carregarCursos, salvar: salvarCursos },
  modulo: { carregar: carregarModulos, salvar: salvarModulos }
};

function mutarIntro(tipoContainer, id, fn) {
  const { carregar, salvar } = STORES_INTRO[tipoContainer];
  const lista = carregar();
  const item = lista.find(x => x.id === id);
  if (!item) return;
  if (!item.blocos) item.blocos = [];
  fn(item);
  salvar(lista);
  renderEsqueletoAula();
}

function criarBlocoIntro(tipoContainer, id, tipoBloco) {
  mutarIntro(tipoContainer, id, item => {
    const blocoId = Date.now() + Math.floor(Math.random() * 1000);
    item.blocos.push(tipoBloco === 'video'
      ? { id: blocoId, tipo: 'video', nome: 'Novo Vídeo', videoUrl: '' }
      : { id: blocoId, tipo: 'texto', nome: 'Novo Texto', conteudo: '' });
  });
}

function renomearBlocoIntro(tipoContainer, id, blocoId) {
  mutarIntro(tipoContainer, id, item => {
    const b = item.blocos.find(x => x.id === blocoId);
    if (!b) return;
    const novo = prompt('Novo nome:', b.nome || '');
    if (novo == null || !novo.trim()) return;
    b.nome = novo.trim();
  });
}

function excluirBlocoIntro(tipoContainer, id, blocoId) {
  mutarIntro(tipoContainer, id, item => {
    const b = item.blocos.find(x => x.id === blocoId);
    if (!confirm(`Excluir o bloco "${b ? b.nome : ''}"?`)) return;
    item.blocos = item.blocos.filter(x => x.id !== blocoId);
  });
}

function moverBlocoIntro(tipoContainer, id, blocoId, dir) {
  mutarIntro(tipoContainer, id, item => {
    const idx = item.blocos.findIndex(x => x.id === blocoId);
    const alvo = idx + dir;
    if (idx === -1 || alvo < 0 || alvo >= item.blocos.length) return;
    const [b] = item.blocos.splice(idx, 1);
    item.blocos.splice(alvo, 0, b);
  });
}

function salvarConteudoIntro(tipoContainer, id, blocoId, valor) {
  mutarIntro(tipoContainer, id, item => {
    const b = item.blocos.find(x => x.id === blocoId);
    if (!b) return;
    if (b.tipo === 'video') b.videoUrl = valor.trim();
    else b.conteudo = valor;
  });
}

/* Mini-form inline de conteúdo (curso/módulo): textarea pro texto, input
   de URL pro vídeo — salva no blur/botão, sem abrir o Estúdio. */
function formInlineIntro(tipoContainer, containerId, bloco) {
  const wrap = document.createElement('div');
  wrap.className = 'esq-intro-form';
  let campo;
  if (bloco.tipo === 'video') {
    campo = document.createElement('input');
    campo.type = 'url';
    campo.placeholder = 'URL do vídeo (YouTube etc.)';
    campo.value = bloco.videoUrl || '';
  } else {
    campo = document.createElement('textarea');
    campo.rows = 3;
    campo.placeholder = 'Conteúdo do texto de introdução…';
    campo.value = bloco.conteudo || '';
  }
  campo.className = 'esq-intro-campo';
  wrap.appendChild(campo);
  wrap.appendChild(botao('esq-cta', '💾 Salvar', 'Salvar o conteúdo deste bloco',
    () => salvarConteudoIntro(tipoContainer, containerId, bloco.id, campo.value)));
  return wrap;
}

/* ---- Linha de bloco (comum aos dois mundos; o que muda são as ações) ---- */
function linhaBloco(bloco, acoesEls) {
  const linha = document.createElement('div');
  linha.className = `esq-bloco esq-bloco-${bloco.tipo}`;

  const icone = document.createElement('span');
  icone.className = 'esq-bloco-icone icone-mono';
  icone.textContent = ICONE_TIPO[bloco.tipo] || '▪';
  linha.appendChild(icone);

  const nome = document.createElement('span');
  nome.className = 'esq-bloco-nome';
  nome.textContent = nomeDoBloco(bloco);
  nome.title = nomeDoBloco(bloco);
  linha.appendChild(nome);

  if (ehSlotPendente(bloco)) {
    const badge = document.createElement('span');
    badge.className = 'esq-badge-pendente';
    badge.textContent = 'Pendente';
    badge.title = 'Slot reservado — o exercício ainda não foi criado/anexado';
    linha.appendChild(badge);
  }

  const acoes = document.createElement('span');
  acoes.className = 'esq-bloco-acoes';
  acoesEls.forEach(el => acoes.appendChild(el));
  linha.appendChild(acoes);
  return linha;
}

export function renderEsqueletoAula() {
  const painel = $('esqueletoAulaPanel');
  if (!painel) return;
  const container = containerAtual();
  painel.classList.toggle('tem-aula', !!container);
  painel.innerHTML = '';
  if (!container) return;
  const { tipo, item } = container;

  const ROTULO_CONTAINER = { aula: 'Esqueleto da Aula', modulo: 'Introdução do Módulo', curso: 'Introdução do Curso' };
  const cab = document.createElement('div');
  cab.className = 'panel-title';
  const tit = document.createElement('b');
  tit.textContent = `${ROTULO_CONTAINER[tipo]} — ${item.nome || 'Sem nome'}`;
  cab.appendChild(tit);
  if (tipo === 'aula') {
    const exs = blocosExercicioDaAula(item);
    if (exs.length) {
      const prog = document.createElement('span');
      prog.className = 'esq-progresso';
      prog.textContent = `${exs.filter(b => !ehSlotPendente(b)).length} de ${exs.length} exercícios criados`;
      cab.appendChild(prog);
    }
  }
  painel.appendChild(cab);

  const lista = document.createElement('div');
  lista.className = 'esq-lista';
  const blocos = item.blocos || [];
  const rerender = fn => () => { fn(); renderEsqueletoAula(); };

  blocos.forEach((bloco, i) => {
    const acoes = [];
    const mover = tipo === 'aula'
      ? dir => rerender(() => moverBloco(item.id, bloco.id, dir))
      : dir => () => moverBlocoIntro(tipo, item.id, bloco.id, dir);
    if (i > 0) acoes.push(botao('esq-mini', '⬆️', 'Mover para cima', mover(-1)));
    if (i < blocos.length - 1) acoes.push(botao('esq-mini', '⬇️', 'Mover para baixo', mover(1)));
    if (tipo === 'aula') {
      acoes.push(botao('esq-mini', '✏️', 'Renomear', rerender(() => renomearBloco(item.id, bloco.id))));
      acoes.push(botao('esq-mini', '🗑️', 'Excluir bloco', rerender(() => excluirBloco(item.id, bloco.id))));
      if (ehSlotPendente(bloco)) {
        acoes.push(botao('esq-cta esq-cta-criar', '➔ Criar no estúdio',
          'Abre o Estúdio em branco pra criar o exercício deste slot — ao salvar, volta pro Gestor', () => {
            sessionStorage.setItem(BTP_SLOT_ORIGEM, String(bloco.id));
            selecionarBlocoProfessor(item.id, bloco.id);
          }));
        acoes.push(botao('esq-cta', '📚 Usar existente',
          'Escolhe um exercício já salvo na Biblioteca da sidebar — uma CÓPIA é anexada a este slot',
          () => armarSelecaoExercicio(item.id, bloco.id)));
      } else if (bloco.tipo === 'exercicio') {
        acoes.push(botao('esq-cta', '➔ Abrir no Estúdio', 'Edita o exercício no Estúdio',
          () => selecionarBlocoProfessor(item.id, bloco.id)));
      } else {
        acoes.push(botao('esq-cta', '➔ Editar', 'Edita o conteúdo deste bloco',
          () => selecionarBlocoProfessor(item.id, bloco.id)));
      }
    } else {
      acoes.push(botao('esq-mini', '✏️', 'Renomear', () => renomearBlocoIntro(tipo, item.id, bloco.id)));
      acoes.push(botao('esq-mini', '🗑️', 'Excluir bloco', () => excluirBlocoIntro(tipo, item.id, bloco.id)));
    }
    const linha = linhaBloco(bloco, acoes);
    if (tipo !== 'aula') linha.appendChild(formInlineIntro(tipo, item.id, bloco));
    lista.appendChild(linha);
  });

  if (!blocos.length) {
    const vazio = document.createElement('p');
    vazio.className = 'esq-vazio';
    vazio.textContent = tipo === 'aula'
      ? 'Aula ainda sem blocos — monte o esqueleto adicionando Texto, Vídeo e Exercícios abaixo.'
      : 'Sem blocos de introdução ainda — um Texto ou Vídeo de abertura aparece pro aluno antes das aulas.';
    lista.appendChild(vazio);
  }
  painel.appendChild(lista);

  const rodape = document.createElement('div');
  rodape.className = 'esq-rodape';
  if (tipo === 'aula') {
    [['texto', '➕ Texto'], ['video', '➕ Vídeo'], ['exercicio', '➕ Exercício']].forEach(([t, rotulo]) => {
      rodape.appendChild(botao('btn ghost esq-add', rotulo, `Adicionar bloco de ${t} ao fim da aula`,
        rerender(() => criarBloco(item.id, t, false))));
    });
  } else {
    [['texto', '➕ Texto'], ['video', '➕ Vídeo']].forEach(([t, rotulo]) => {
      rodape.appendChild(botao('btn ghost esq-add', rotulo, `Adicionar ${t} de introdução`,
        () => criarBlocoIntro(tipo, item.id, t)));
    });
  }
  painel.appendChild(rodape);
}

/* Sync residual: a entrada na rota #gestor (inclusive o retorno
   automático do slot vindo do Estúdio) re-renderiza. As mutações de
   dados já chegam aqui pelo callback de navegação (biblioteca.js →
   seletoresGestor.js → renderEsqueletoAula). */
export function inicializarEsqueletoAula() {
  window.addEventListener('hashchange', () => {
    if ((location.hash || '') === '#gestor') setTimeout(renderEsqueletoAula, 0);
  });
  renderEsqueletoAula();
}
