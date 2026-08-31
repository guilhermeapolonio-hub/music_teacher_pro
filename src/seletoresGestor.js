/* ================= Seletores do Gestor (sidebar) =================
   Sidebar enxuta: só o seletor de Curso (troca o curso ATIVO, que o
   mural da área central mostra inteiro — ver esqueletoAula.js) + a
   Biblioteca de exercícios (todos os blocos exercicio PREENCHIDOS de
   todas as aulas). A navegação Módulo/Aula em cascata saiu daqui — o
   mural mostra módulos e aulas simultaneamente, com expand/colapso por
   card (ver expandir() em esqueletoAula.js). Caixa custom (não <select>
   nativo) de propósito: option nativo não aceita ícone/separador/
   destaque na opção "➕ Novo…".
   A caixa Curso delega criação/edição pro mecanismo de expansão único
   do mural (expandir('curso')) — nunca abre a gaveta direto, senão dois
   cards poderiam ficar "abertos" ao mesmo tempo (um na sidebar, um no
   mural).
   A Biblioteca de exercícios tem 2 modos: normal (clique abre o
   exercício no Estúdio) e SELEÇÃO (armado pelo botão "Usar existente"
   de um slot pendente — ver esqueletoAula.js): o clique copia o
   payload do exercício pro slot (CÓPIA independente, decisão de
   design — editar depois não afeta o original). A lista mistura
   exercícios de aula (`aulaId` preenchido) com exercícios AVULSOS
   (`aulaId: null` — criados no Estúdio autônomo, sem curso/módulo/aula,
   ver salvarExercicioAvulso em biblioteca.js), prefixados "🎯 Avulso —"
   pra diferenciar na lista. */

import { $ } from './dom.js';
import { estado } from './estado.js';
import { carregarCursos, carregarModulos, carregarAulas, salvarAulas, carregarExerciciosAvulsos } from './storage.js';
import {
  registrarRenderNavegacao, renderAlunoAulas,
  excluirCurso,
  selecionarBlocoProfessor, abrirExercicioAvulso, excluirExercicioAvulso, blocosExercicioDaAula, atualizarCartoesFluxo,
  redistribuirPctIgual
} from './biblioteca.js';
import { renderEsqueletoAula, expandir } from './esqueletoAula.js';
import { carregarAlunosDemo, salvarAtribuicaoDemo, alunoAtribuidoId, liberacoesDe, salvarLiberacoesDemo } from './cadastroDemo.js';

/* ---- Modo seleção da Biblioteca de exercícios (slot "Usar existente") ---- */
let slotAlvo = null;   /* { aulaId, blocoId } do slot pendente aguardando cópia, ou null */

export function armarSelecaoExercicio(aulaId, blocoId) {
  slotAlvo = { aulaId, blocoId };
  renderSeletoresGestor();
  /* Escopado à .gestor-seletores de propósito: o mesmo slot "exercicios"
     também existe na .estudio-biblioteca (ver montarCaixa abaixo), mas
     essa cópia só aparece na rota Estúdio — scrollIntoView nela não
     faria sentido (nem estaria visível) enquanto o professor está
     armando o "Usar existente" a partir de um slot pendente no Gestor. */
  const slot = document.querySelector('.gestor-seletores .seletor-caixa-slot[data-seletor="exercicios"]');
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
  /* Sufixo "(cópia)" quando o nome vem do ORIGINAL (ticket "3x na
     Biblioteca", fix B): a cópia é independente por design, então
     nascer homônima do original fazia a Biblioteca parecer duplicada.
     Slot já batizado pelo professor mantém o nome dele, como sempre. */
  copia.name = (nomeSlot && nomeSlot !== 'Novo Exercício') ? nomeSlot : `${origem.bloco.name} (cópia)`;
  /* pct pertence à AULA (slot), nunca vem da origem — o mesmo exercício
     pode viver em várias aulas com percentuais diferentes. Slot sem pct
     (legado): redistribui a aula inteira pra soma fechar 100. */
  copia.pct = aula.blocos[idx].pct;
  aula.blocos[idx] = copia;
  if (typeof copia.pct !== 'number') redistribuirPctIgual(aula);
  salvarAulas(aulas);
  slotAlvo = null;
  renderAlunoAulas();
  renderSeletoresGestor();
}

/* ---- Dados de cada caixa ---- */

const nomeDe = x => x ? x.nome : null;

/* Só exercícios do INSTRUMENTO ATIVO — mesmo critério (campo || 'baixo'
   pra dado legado) dos outros 2 filtros por instrumento do app (seletor
   de Curso do Gestor e árvore do Aluno, ver biblioteca.js). Sem isto,
   abrir um exercício de Guitarra com Baixo ativo desconfigurava de
   verdade (STRINGS/MAX_FRET são globais do instrumento ativo — notas em
   cordas/casas inexistentes). Avulso carrega o próprio campo
   `instrumento`; exercício de Aula não tem o campo — o instrumento dele
   é o do CURSO, resolvido pela cadeia aula.moduloId → modulo.cursoId →
   curso.instrumento (aula órfã sem curso cai no default 'baixo', igual
   ao legado). A trava de segurança no CARREGAMENTO (defesa em
   profundidade contra caminhos que contornem esta lista) fica em
   biblioteca.js (abrirExercicioAvulso/aplicarExercicioNoEditor). */
function listaExerciciosPreenchidos() {
  const out = [];
  const ativo = estado.instrumentoAtivo || 'baixo';
  const modulos = carregarModulos();
  const cursos = carregarCursos();
  const instrumentoDaAula = aula => {
    const modulo = aula.moduloId ? modulos.find(m => m.id === aula.moduloId) : null;
    const curso = modulo && modulo.cursoId ? cursos.find(c => c.id === modulo.cursoId) : null;
    return (curso && curso.instrumento) || 'baixo';
  };
  carregarAulas().forEach(aula => {
    if (instrumentoDaAula(aula) !== ativo) return;
    /* Homônimos NA MESMA AULA ganham numerador no rótulo (ticket "3x
       na Biblioteca", fix A): são objetos distintos por design (cópia
       independente via "Usar existente" / avulso anexado), mas com
       rótulo idêntico ficavam indistinguíveis na lista. Conta só os
       LISTADOS (com events) — a régua do numerador é a própria lista. */
    const homonimos = new Map();
    blocosExercicioDaAula(aula).forEach(ex => {
      if (!(ex.events || []).length) return;
      const n = (homonimos.get(ex.name) || 0) + 1;
      homonimos.set(ex.name, n);
      out.push({ aulaId: aula.id, bloco: ex, rotulo: `${aula.nome} — ${ex.name}${n > 1 ? ` (${n})` : ''}` });
    });
  });
  carregarExerciciosAvulsos().forEach(ex => {
    if ((ex.instrumento || 'baixo') !== ativo) return;
    if ((ex.events || []).length) out.push({ aulaId: null, bloco: ex, rotulo: `🎯 Avulso — ${ex.name}` });
  });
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

/* Monta uma caixa em CADA slot casado (pode haver mais de um — ex.:
   "exercicios" existe tanto na .gestor-seletores, escondida fora do modo
   seleção, quanto na .estudio-biblioteca, visível na rota Estúdio —
   mesmo cfg, uma instância própria de DOM em cada lugar, sempre
   reconstruída junto).
   cfg: { rotulo, valorAtual, placeholder, novoRotulo?, aoNovo?,
     opcoes:[{id,rotulo}], aoEscolher(id), aoEditar?, aoExcluir?,
     minis?:[{icone,titulo,aoClicar}], extraClasse? } */
function montarCaixa(slotSel, cfg) {
  const slots = document.querySelectorAll(`.seletor-caixa-slot[data-seletor="${slotSel}"]`);
  slots.forEach(slot => montarCaixaEm(slot, cfg));
}

function montarCaixaEm(slot, cfg) {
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
  /* Minis extras da caixa (ex.: 🔓 liberação de conteúdo na "Atribuir a
     Aluno") — mesmo padrão/gating dos ✏️/🗑️: só com valor selecionado. */
  if (cfg.valorAtual && cfg.minis) {
    cfg.minis.forEach(m => {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'seletor-mini'; b.textContent = m.icone; b.title = m.titulo;
      b.addEventListener('click', ev => { ev.stopPropagation(); fecharPopovers(); m.aoClicar(); });
      topo.appendChild(b);
    });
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
    /* Ação secundária POR ITEM (ex.: lixeira de exercício avulso na
       caixa "Exercícios") — .seletor-opcao é um <button>, então o 🗑️
       não pode ser aninhado nele (HTML inválido + clique do pai
       dispararia junto): vira uma LINHA flex com os dois lado a lado
       (ver .seletor-opcao-linha em estilo.css), mesmo .seletor-mini
       dos ✏️/🗑️ do topo da caixa. */
    if (op.aoExcluir) {
      const linha = document.createElement('div');
      linha.className = 'seletor-opcao-linha';
      linha.appendChild(el);
      const ex = document.createElement('button');
      ex.type = 'button'; ex.className = 'seletor-mini'; ex.textContent = '🗑️'; ex.title = op.tituloExcluir || 'Excluir';
      ex.addEventListener('click', ev => { ev.stopPropagation(); fecharPopovers(); op.aoExcluir(); });
      linha.appendChild(ex);
      pop.appendChild(linha);
    } else {
      pop.appendChild(el);
    }
  });
  caixa.appendChild(pop);
  slot.appendChild(caixa);
}

/* ---- Render das 4 caixas (chamado pelo callback de navegação do
   biblioteca.js a cada mutação, e diretamente após cada seleção) ---- */

export function renderSeletoresGestor() {
  if (!document.querySelector('.gestor-seletores')) return;
  /* Só cursos do instrumento ativo — evita listar/trocar pra um curso
     de outro instrumento enquanto o app está no modo atual (ver mesmo
     filtro em renderAlunoAulas/popularSelectModuloCurso, biblioteca.js). */
  const cursos = carregarCursos().filter(c => (c.instrumento || 'baixo') === estado.instrumentoAtivo);
  const curso = cursos.find(c => c.id === estado.cursoAtivoId) || null;

  montarCaixa('curso', {
    rotulo: 'Curso', valorAtual: nomeDe(curso), placeholder: '+ Novo Curso',
    novoRotulo: '➕ Novo curso', textoVazio: 'Nenhum curso ainda.',
    extraClasse: 'seletor-caixa-curso',
    aoNovo: () => { estado.cursoAtivoId = null; atualizarCartoesFluxo(); expandir('curso'); },
    opcoes: cursos.map(c => ({ id: c.id, rotulo: c.nome + (c.status === 'publicado' ? '' : ' (rascunho)'), selecionada: c.id === estado.cursoAtivoId })),
    aoEscolher: id => {
      estado.cursoAtivoId = id;
      estado.moduloAtivoId = null;
      estado.aulaSelecionadaBibId = null;
      atualizarCartoesFluxo();
      renderSeletoresGestor();
    },
    aoEditar: () => expandir('curso'),
    aoExcluir: () => excluirCurso(curso.id)
  });

  /* "Atribuir a Aluno" — MOCKUP de demonstração (ver aviso completo em
     cadastroDemo.js): associação cursoId→alunoId puramente visual, não
     separa dados de progresso entre alunos (o registro de prática
     continua sendo um único perfil local). Sem curso ativo, a caixa
     nem aparece (o slot fica vazio — ver :empty em estilo.css): não
     tem o que atribuir antes de haver curso, então some em vez de
     mostrar um estado desabilitado. */
  if (curso) {
    const alunosDemo = carregarAlunosDemo();
    const alunoAtualId = alunoAtribuidoId(curso.id);
    const alunoAtual = alunosDemo.find(a => a.id === alunoAtualId) || null;
    montarCaixa('atribuir-aluno', {
      rotulo: '🎓 Atribuir a Aluno', valorAtual: nomeDe(alunoAtual),
      placeholder: 'Nenhum aluno atribuído',
      textoVazio: 'Nenhum aluno de teste cadastrado ainda — use "Entrar / Criar conta" na Home.',
      opcoes: alunosDemo.map(a => ({ id: a.id, rotulo: `${a.nome} — ${a.email}`, selecionada: a.id === alunoAtualId })),
      aoEscolher: id => {
        salvarAtribuicaoDemo(curso.id, id);
        renderSeletoresGestor();
        /* Na hora da atribuição já pergunta "completo ou parcial?" —
           revisitável depois pelo 🔓 da caixa (ver abrirLiberacaoModal). */
        const aluno = alunosDemo.find(a => a.id === id);
        if (aluno) abrirLiberacaoModal(curso, aluno);
      },
      minis: [{
        icone: '🔓', titulo: 'Liberação de conteúdo (completo/parcial)',
        aoClicar: () => abrirLiberacaoModal(curso, alunoAtual)
      }]
    });
  } else {
    document.querySelectorAll('.seletor-caixa-slot[data-seletor="atribuir-aluno"]').forEach(slot => { slot.innerHTML = ''; });
  }

  const exercicios = listaExerciciosPreenchidos();
  montarCaixa('exercicios', {
    rotulo: slotAlvo ? '🎯 Escolha o exercício' : 'Exercícios',
    valorAtual: null,
    placeholder: slotAlvo ? 'Clique num exercício pra copiar no slot' : (exercicios.length ? `${exercicios.length} salvo(s) — abrir no Estúdio` : 'Nenhum exercício salvo'),
    textoVazio: 'Nenhum exercício salvo ainda.',
    extraClasse: slotAlvo ? 'em-selecao' : '',
    /* Lixeira só nos AVULSOS (aulaId null) e fora do modo seleção de
       slot: exercício de Aula se exclui pelo mural do Gestor
       (excluirBloco — exclusão de curso/módulo/aula é só por lá, ver
       CLAUDE.md), e no modo seleção a lista é só de escolha de origem
       pra cópia. A exclusão em si (confirm + storage + reset do editor
       se aberto) vive em excluirExercicioAvulso (biblioteca.js). */
    opcoes: exercicios.map((e, i) => ({
      id: i,
      rotulo: e.rotulo,
      aoExcluir: (!slotAlvo && e.aulaId == null)
        ? () => excluirExercicioAvulso(e.bloco.id)
        : null,
      tituloExcluir: 'Excluir exercício da Biblioteca'
    })),
    aoEscolher: i => {
      const escolhido = exercicios[i];
      if (!escolhido) return;
      if (slotAlvo) copiarExercicioProSlot(escolhido);
      else if (escolhido.aulaId != null) selecionarBlocoProfessor(escolhido.aulaId, escolhido.bloco.id);
      else abrirExercicioAvulso(escolhido.bloco.id);
    }
  });

  renderEsqueletoAula();
}

/* ---- Modal "Liberação de conteúdo" — MOCKUP de demonstração (ver
   aviso completo em cadastroDemo.js) ----
   Aberto ao atribuir um curso a um aluno e revisitável pelo 🔓 da caixa
   "Atribuir a Aluno": "Conteúdo completo" remove a lista de liberações
   (= padrão do app, tudo visível); "parcial" grava os aulaIds marcados —
   o que já estava liberado vem pré-marcado, então voltar aqui pra
   liberar mais aulas nunca perde as anteriores. Conteúdo montado por
   DOM/textContent (nomes de curso/módulo/aula/aluno são texto livre do
   usuário — nunca innerHTML). Handlers por atribuição direta (onclick):
   o modal é reaberto muitas vezes com contexto curso+aluno diferente,
   e addEventListener empilharia um handler por abertura. */
function abrirLiberacaoModal(curso, aluno) {
  const modal = $('liberacaoModal');
  if (!modal || !curso || !aluno) return;

  const resumo = $('liberacaoResumo');
  resumo.textContent = '';
  const bCurso = document.createElement('b'); bCurso.textContent = curso.nome;
  const bAluno = document.createElement('b'); bAluno.textContent = aluno.nome;
  resumo.append('Quais aulas de ', bCurso, ' ficam liberadas pra ', bAluno,
    '? Dá pra voltar aqui e liberar mais aulas conforme o aluno avança.');

  const liberadas = liberacoesDe(curso.id, aluno.id);   /* null = acesso completo */
  const lista = $('liberacaoLista');
  lista.innerHTML = '';
  const checks = [];
  const aulas = carregarAulas().slice().sort((a, b) => a.id - b.id);   /* mesma ordem da árvore do Aluno */
  carregarModulos().filter(m => m.cursoId === curso.id).forEach(modulo => {
    const aulasDoModulo = aulas.filter(a => a.moduloId === modulo.id);
    if (!aulasDoModulo.length) return;
    const titulo = document.createElement('div');
    titulo.className = 'liberacao-modulo';
    titulo.textContent = modulo.nome;
    lista.appendChild(titulo);
    aulasDoModulo.forEach(aula => {
      const linha = document.createElement('label');
      linha.className = 'liberacao-aula';
      const chk = document.createElement('input');
      chk.type = 'checkbox';
      chk.checked = !liberadas || liberadas.includes(aula.id);   /* acesso completo = tudo marcado */
      const nome = document.createElement('span');
      nome.className = 'liberacao-aula-nome';
      nome.textContent = aula.nome;
      nome.title = aula.nome;
      linha.append(chk, nome);
      lista.appendChild(linha);
      checks.push({ aulaId: aula.id, chk });
    });
  });
  if (!checks.length) {
    const vazio = document.createElement('div');
    vazio.className = 'liberacao-vazia';
    vazio.textContent = 'Este curso ainda não tem aulas — crie módulos e aulas no mural primeiro.';
    lista.appendChild(vazio);
  }

  /* renderAlunoAulas após salvar: as rotas nunca são travadas por
     sessão, então pode existir uma sessão de ALUNO ativa agora mesmo —
     a árvore da Prática reflete a liberação na hora, sem F5. */
  const fechar = () => { modal.style.display = 'none'; };
  $('liberacaoCompletoBtn').onclick = () => {
    salvarLiberacoesDemo(curso.id, aluno.id, null);
    renderAlunoAulas();
    fechar();
  };
  $('liberacaoSalvarParcialBtn').onclick = () => {
    salvarLiberacoesDemo(curso.id, aluno.id, checks.filter(c => c.chk.checked).map(c => c.aulaId));
    renderAlunoAulas();
    fechar();
  };
  $('fecharLiberacaoModalBtn').onclick = fechar;
  modal.style.display = 'flex';
}

export function inicializarSeletoresGestor() {
  registrarRenderNavegacao(renderSeletoresGestor);
  document.addEventListener('click', fecharPopovers);
  document.addEventListener('keydown', ev => { if (ev.key === 'Escape') { fecharPopovers(); if (slotAlvo) desarmarSelecaoExercicio(); } });
  /* Re-renderiza sempre que a rota #gestor fica ativa (mesmo padrão de
     progresso.js): a sidebar só era redesenhada no boot + após ações do
     próprio Gestor — quem mudava dado em OUTRO lugar (ex.: cadastrar um
     Aluno na demo, ver cadastroDemo.js) e só depois navegava pra cá via
     hash encontrava a caixa "Atribuir a Aluno" com o snapshot antigo
     (vazio), porque nada disparava um render nessa entrada de rota. */
  new MutationObserver(() => {
    if (document.body.dataset.rota === 'gestor') renderSeletoresGestor();
  }).observe(document.body, { attributes: true, attributeFilter: ['data-rota'] });
  renderSeletoresGestor();
}
