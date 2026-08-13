/* ================= Seletores em cascata do Gestor =================
   Substitui a antiga árvore acordeão da sidebar: 3 caixas seletoras
   estilo "seletor de fonte" (Curso → Módulo → Aula, cada uma filtrada
   pelo nível anterior) + a Biblioteca de exercícios (todos os blocos
   exercicio PREENCHIDOS de todas as aulas). A 1ª opção de cada nível é
   "➕ Novo…" (visualmente distinta, com separador), que abre a gaveta
   de criação correspondente — as MESMAS gavetas/formulários de sempre
   (biblioteca.js), agora na sidebar. Caixas custom (não <select>
   nativo) de propósito: option nativo não aceita ícone/separador/
   destaque na opção "➕ Novo…".
   Seleção escreve os mesmos campos de estado que a árvore escrevia
   (cursoAtivoId/moduloAtivoId/aulaSelecionadaBibId); a cascata reseta
   os níveis abaixo ao trocar um nível acima.
   A Biblioteca de exercícios tem 2 modos: normal (clique abre o
   exercício no Estúdio) e SELEÇÃO (armado pelo botão "Usar existente"
   de um slot pendente — ver esqueletoAula.js): o clique copia o
   payload do exercício pro slot (CÓPIA independente, decisão de
   design — editar depois não afeta o original). */

import { $ } from './dom.js';
import { estado } from './estado.js';
import { carregarCursos, carregarModulos, carregarAulas, salvarAulas } from './storage.js';
import {
  registrarRenderNavegacao, renderAlunoAulas,
  abrirGaveta, carregarCursoNaGaveta, carregarModuloNaGaveta,
  iniciarNovaAulaNoModuloAtivo, editarAula,
  excluirCurso, excluirModulo, excluirAula,
  selecionarBlocoProfessor, blocosExercicioDaAula, atualizarCartoesFluxo
} from './biblioteca.js';
import { renderEsqueletoAula } from './esqueletoAula.js';

/* ---- Modo seleção da Biblioteca de exercícios (slot "Usar existente") ---- */
let slotAlvo = null;   /* { aulaId, blocoId } do slot pendente aguardando cópia, ou null */

export function armarSelecaoExercicio(aulaId, blocoId) {
  slotAlvo = { aulaId, blocoId };
  renderSeletoresGestor();
  const slot = document.querySelector('.seletor-caixa-slot[data-seletor="exercicios"]');
  if (slot) slot.scrollIntoView({ block: 'nearest' });
}

export function desarmarSelecaoExercicio() {
  slotAlvo = null;
  renderSeletoresGestor();
}

/* Cópia independente do exercício escolhido pro slot: clone profundo do
   payload, MANTENDO o id do slot (as referências do esqueleto/aluno/
   concluídos apontam pra ele) e o nome dado pelo professor ao slot —
   exceto se ainda for o nome-padrão de slot recém-criado, caso em que o
   nome do exercício original é mais informativo. */
function copiarExercicioProSlot(origem) {
  if (!slotAlvo) return;
  const aulas = carregarAulas();
  const aula = aulas.find(a => a.id === slotAlvo.aulaId);
  const idx = aula ? aula.blocos.findIndex(b => b.id === slotAlvo.blocoId) : -1;
  if (idx === -1) { slotAlvo = null; renderSeletoresGestor(); return; }
  const nomeSlot = aula.blocos[idx].name;
  const copia = JSON.parse(JSON.stringify(origem.bloco));
  copia.id = slotAlvo.blocoId;
  copia.name = (nomeSlot && nomeSlot !== 'Novo Exercício') ? nomeSlot : origem.bloco.name;
  aula.blocos[idx] = copia;
  salvarAulas(aulas);
  slotAlvo = null;
  renderAlunoAulas();
  renderSeletoresGestor();
}

/* ---- Dados de cada caixa ---- */

const nomeDe = x => x ? x.nome : null;

function listaExerciciosPreenchidos() {
  const out = [];
  carregarAulas().forEach(aula => blocosExercicioDaAula(aula).forEach(ex => {
    if ((ex.events || []).length) out.push({ aulaId: aula.id, bloco: ex, rotulo: `${aula.nome} — ${ex.name}` });
  }));
  return out;
}

/* ---- Componente caixa seletora ---- */

function fecharPopovers() {
  document.querySelectorAll('.seletor-caixa.aberta').forEach(c => c.classList.remove('aberta'));
}

function opcaoEl(classe, rotulo, onClick) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = classe;
  el.textContent = rotulo;
  el.addEventListener('click', ev => { ev.stopPropagation(); fecharPopovers(); onClick(); });
  return el;
}

/* Monta uma caixa no slot indicado. cfg:
   { rotulo, valorAtual, placeholder, novoRotulo?, aoNovo?, opcoes:[{id,rotulo}],
     aoEscolher(id), aoEditar?, aoExcluir?, extraClasse? } */
function montarCaixa(slotSel, cfg) {
  const slot = document.querySelector(`.seletor-caixa-slot[data-seletor="${slotSel}"]`);
  if (!slot) return;
  slot.innerHTML = '';
  const caixa = document.createElement('div');
  caixa.className = 'seletor-caixa' + (cfg.extraClasse ? ' ' + cfg.extraClasse : '');

  const topo = document.createElement('div');
  topo.className = 'seletor-topo';
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'seletor-valor' + (cfg.valorAtual ? '' : ' vazio');
  btn.innerHTML = `<span class="seletor-rotulo">${cfg.rotulo}</span><span class="seletor-nome"></span><span class="seletor-seta">▾</span>`;
  btn.querySelector('.seletor-nome').textContent = cfg.valorAtual || cfg.placeholder;
  btn.addEventListener('click', ev => {
    ev.stopPropagation();
    const estavaAberta = caixa.classList.contains('aberta');
    fecharPopovers();
    if (!estavaAberta) caixa.classList.add('aberta');
  });
  topo.appendChild(btn);
  if (cfg.valorAtual && cfg.aoEditar) {
    const ed = document.createElement('button');
    ed.type = 'button'; ed.className = 'seletor-mini'; ed.textContent = '✏️'; ed.title = 'Editar o selecionado';
    ed.addEventListener('click', ev => { ev.stopPropagation(); fecharPopovers(); cfg.aoEditar(); });
    topo.appendChild(ed);
  }
  if (cfg.valorAtual && cfg.aoExcluir) {
    const ex = document.createElement('button');
    ex.type = 'button'; ex.className = 'seletor-mini'; ex.textContent = '🗑️'; ex.title = 'Excluir o selecionado';
    ex.addEventListener('click', ev => { ev.stopPropagation(); fecharPopovers(); cfg.aoExcluir(); });
    topo.appendChild(ex);
  }
  caixa.appendChild(topo);

  const pop = document.createElement('div');
  pop.className = 'seletor-popover';
  if (cfg.aoNovo) {
    pop.appendChild(opcaoEl('seletor-opcao seletor-opcao-nova', cfg.novoRotulo, cfg.aoNovo));
  }
  if (!cfg.opcoes.length) {
    const vazio = document.createElement('div');
    vazio.className = 'seletor-opcao-vazia';
    vazio.textContent = cfg.textoVazio || 'Nada aqui ainda.';
    pop.appendChild(vazio);
  }
  cfg.opcoes.forEach(op => {
    const el = opcaoEl('seletor-opcao' + (op.selecionada ? ' on' : ''), op.rotulo, () => cfg.aoEscolher(op.id));
    el.title = op.rotulo;
    pop.appendChild(el);
  });
  caixa.appendChild(pop);
  slot.appendChild(caixa);
}

/* ---- Render das 4 caixas (chamado pelo callback de navegação do
   biblioteca.js a cada mutação, e diretamente após cada seleção) ---- */

export function renderSeletoresGestor() {
  if (!document.querySelector('.gestor-seletores')) return;
  const cursos = carregarCursos();
  const modulos = carregarModulos();
  const aulas = carregarAulas();
  const curso = cursos.find(c => c.id === estado.cursoAtivoId) || null;
  const modulo = modulos.find(m => m.id === estado.moduloAtivoId) || null;
  const aula = aulas.find(a => a.id === estado.aulaSelecionadaBibId) || null;

  montarCaixa('curso', {
    rotulo: 'Curso', valorAtual: nomeDe(curso), placeholder: 'Selecionar curso…',
    novoRotulo: '➕ Novo curso', textoVazio: 'Nenhum curso ainda.',
    aoNovo: () => { estado.cursoAtivoId = null; atualizarCartoesFluxo(); carregarCursoNaGaveta(); abrirGaveta('curso'); },
    opcoes: cursos.map(c => ({ id: c.id, rotulo: c.nome + (c.status === 'publicado' ? '' : ' (rascunho)'), selecionada: c.id === estado.cursoAtivoId })),
    aoEscolher: id => {
      estado.cursoAtivoId = id;
      estado.moduloAtivoId = null;
      estado.aulaSelecionadaBibId = null;
      atualizarCartoesFluxo();
      renderSeletoresGestor();
    },
    aoEditar: () => { carregarCursoNaGaveta(); abrirGaveta('curso'); },
    aoExcluir: () => excluirCurso(curso.id)
  });

  const modulosDoCurso = curso ? modulos.filter(m => m.cursoId === curso.id) : modulos;
  montarCaixa('modulo', {
    rotulo: 'Módulo', valorAtual: nomeDe(modulo),
    placeholder: curso ? 'Selecionar módulo…' : 'Selecione um curso antes',
    novoRotulo: '➕ Novo módulo', textoVazio: 'Nenhum módulo neste curso.',
    aoNovo: () => {
      const sel = $('wizModuloExistente'); if (sel) sel.value = '';
      carregarModuloNaGaveta('');
      const cursoSel = $('moduloCursoSelect'); if (cursoSel) cursoSel.value = estado.cursoAtivoId ? String(estado.cursoAtivoId) : '';
      abrirGaveta('modulo');
    },
    opcoes: modulosDoCurso.map(m => ({ id: m.id, rotulo: m.nome, selecionada: m.id === estado.moduloAtivoId })),
    aoEscolher: id => {
      const m = modulos.find(x => x.id === id);
      estado.moduloAtivoId = id;
      estado.cursoAtivoId = m ? (m.cursoId || null) : estado.cursoAtivoId;
      estado.aulaSelecionadaBibId = null;
      atualizarCartoesFluxo();
      renderSeletoresGestor();
    },
    aoEditar: () => {
      const sel = $('wizModuloExistente'); if (sel) sel.value = String(modulo.id);
      carregarModuloNaGaveta(String(modulo.id));
      abrirGaveta('modulo');
    },
    aoExcluir: () => excluirModulo(modulo.id)
  });

  const aulasDoModulo = modulo ? aulas.filter(a => a.moduloId === modulo.id) : (curso ? [] : aulas);
  montarCaixa('aula', {
    rotulo: 'Aula', valorAtual: nomeDe(aula),
    placeholder: modulo ? 'Selecionar aula…' : 'Selecione um módulo antes',
    novoRotulo: '➕ Nova aula', textoVazio: 'Nenhuma aula neste módulo.',
    aoNovo: () => {
      iniciarNovaAulaNoModuloAtivo();
      const sel = $('aulaModuloSelect'); if (sel) sel.value = estado.moduloAtivoId ? String(estado.moduloAtivoId) : '';
      abrirGaveta('aula');
    },
    opcoes: aulasDoModulo.map(a => ({ id: a.id, rotulo: a.nome, selecionada: a.id === estado.aulaSelecionadaBibId })),
    aoEscolher: id => {
      const a = aulas.find(x => x.id === id);
      estado.aulaSelecionadaBibId = id;
      estado.moduloAtivoId = a ? (a.moduloId || null) : estado.moduloAtivoId;
      const m = a && a.moduloId ? modulos.find(x => x.id === a.moduloId) : null;
      if (m) estado.cursoAtivoId = m.cursoId || null;
      atualizarCartoesFluxo();
      renderSeletoresGestor();
    },
    aoEditar: () => editarAula(aula.id),
    aoExcluir: () => excluirAula(aula.id)
  });

  const exercicios = listaExerciciosPreenchidos();
  montarCaixa('exercicios', {
    rotulo: slotAlvo ? '🎯 Escolha o exercício' : 'Exercícios',
    valorAtual: null,
    placeholder: slotAlvo ? 'Clique num exercício pra copiar no slot' : (exercicios.length ? `${exercicios.length} salvo(s) — abrir no Estúdio` : 'Nenhum exercício salvo'),
    textoVazio: 'Nenhum exercício salvo ainda.',
    extraClasse: slotAlvo ? 'em-selecao' : '',
    opcoes: exercicios.map((e, i) => ({ id: i, rotulo: e.rotulo })),
    aoEscolher: i => {
      const escolhido = exercicios[i];
      if (!escolhido) return;
      if (slotAlvo) copiarExercicioProSlot(escolhido);
      else selecionarBlocoProfessor(escolhido.aulaId, escolhido.bloco.id);
    }
  });

  renderEsqueletoAula();
}

export function inicializarSeletoresGestor() {
  registrarRenderNavegacao(renderSeletoresGestor);
  document.addEventListener('click', fecharPopovers);
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { fecharPopovers(); if (slotAlvo) desarmarSelecaoExercicio(); } });
  renderSeletoresGestor();
}
