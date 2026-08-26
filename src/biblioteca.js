/* ================= Biblioteca de Aulas =================
   Uma Aula agrupa uma SEQUÊNCIA DE BLOCOS — Vídeo, Texto (leitura) ou
   Exercício Prático — que o aluno percorre em ordem, um "➕" na árvore
   por vez. O professor clica num bloco da árvore e a área central troca
   pro editor daquele tipo (Braço/Timeline pro Exercício, formulário
   simples pros outros dois); cada alteração é persistida na hora, sem
   lote/rascunho — diferente do antigo fluxo de "Gerar Aula". A
   persistência passa pelo storage.js (nunca localStorage direto aqui). */

import { $ } from './dom.js';
import { TPB, NOTE_NAMES } from './modelo.js';
import { INSTRUMENTS } from './instrumentos.js';
import { estado, emModoAluno } from './estado.js';
import { carregarAulas, salvarAulas, carregarModulos, salvarModulos, carregarCursos, salvarCursos, carregarExerciciosAvulsos, salvarExerciciosAvulsos, gravarValor } from './storage.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';
import { stopPlayback } from './player.js';
import { atualizarPainelEstudos, atualizarStatusAulas, statusAula } from './gestorEstudos.js';

/* Mesmos 3 rótulos de atualizarStatusAulas (gestorEstudos.js — não
   exportado de lá, cópia local pequena e estável em vez de mexer num
   arquivo a mais). */
const ROTULO_STATUS_ALUNO = { concluido: 'Concluído', progresso: 'Em Progresso', 'nao-iniciado': 'Não Iniciado' };
import { atualizarVideoPlayer, atualizarTextoOrientacoes } from './video.js';
import { sessaoAtivaDemo, liberacoesDe } from './cadastroDemo.js';

/* Migração automática de dados salvos antes da hierarquia de Cursos
   existir: se já há módulos ou aulas mas nenhum curso, cria um "Curso
   Padrão" PUBLICADO e vincula a ele todo módulo órfão (sem cursoId) —
   evita tanto erros de undefined ao navegar a árvore quanto o conteúdo
   antigo sumir da lista do Aluno por causa da Regra de Visibilidade
   (só cursos publicados aparecem lá). Roda uma vez, silenciosa, chamada
   no boot (ver main.js). Idempotente: só age se cursos.length === 0. */
export function migrateLegacyData() {
  const cursos = carregarCursos();
  if (!cursos.length) {
    const modulos = carregarModulos();
    const aulas = carregarAulas();
    if (modulos.length || aulas.length) {
      const cursoPadrao = { id: Date.now(), nome: 'Curso Padrão', status: 'publicado' };
      salvarCursos([cursoPadrao]);
      let mudou = false;
      modulos.forEach(m => { if (!m.cursoId) { m.cursoId = cursoPadrao.id; mudou = true; } });
      if (mudou) salvarModulos(modulos);
    }
  }
  migrarBlocosDasAulas();
  migrarBlocosCursosModulos();
  migrarMetadadosDosExercicios();
  migrarPctExercicios();
}

/* ---- Percentual de tempo por exercício (bloco.pct) ----
   Cada bloco-exercício de uma Aula tem um percentual INTEIRO (1-100) do
   tempo de prática da aula; a soma dos exercícios de uma aula fecha
   SEMPRE em 100. Inteiros de propósito: soma exata sem drift de float.
   Divisão igual = padrão (criação/remoção/migração); ajuste manual via
   definirPctExercicio (Gestor), que compensa os demais pra soma nunca
   sair de 100. */
export function redistribuirPctIgual(aula) {
  const exs = (aula.blocos || []).filter(b => b.tipo === 'exercicio');
  if (!exs.length) return;
  const base = Math.floor(100 / exs.length);
  let resto = 100 - base * exs.length;
  exs.forEach(b => { b.pct = base + (resto-- > 0 ? 1 : 0); });
}

/* Migração idempotente: aula cujos exercícios não têm pct (ou cuja soma
   não fecha 100 — dado corrompido) volta pra divisão igual; soma
   exata = já migrada/ajustada, não toca. */
function migrarPctExercicios() {
  const aulas = carregarAulas();
  let mudou = false;
  aulas.forEach(aula => {
    const exs = (aula.blocos || []).filter(b => b.tipo === 'exercicio');
    if (!exs.length) return;
    const soma = exs.reduce((s, b) => s + (typeof b.pct === 'number' ? b.pct : NaN), 0);
    if (soma !== 100) { redistribuirPctIgual(aula); mudou = true; }
  });
  if (mudou) salvarAulas(aulas);
}

/* Ajuste manual de um percentual (chip no mural do Gestor — ver
   montarLinhaBloco em esqueletoAula.js): o delta é compensado
   PROPORCIONALMENTE nos demais exercícios da aula, com piso de 1% cada
   — a soma nunca sai de 100 (validação por construção, sem estado
   inválido possível). Com 1 exercício só, o pct é 100 fixo (o chip nem
   habilita edição). */
export function definirPctExercicio(aulaId, blocoId, pctNovo) {
  if (emModoAluno()) return;
  const aulas = carregarAulas();
  const aula = aulas.find(a => a.id === aulaId);
  if (!aula) return;
  const exs = (aula.blocos || []).filter(b => b.tipo === 'exercicio');
  const alvo = exs.find(b => b.id === blocoId);
  if (!alvo || exs.length < 2) return;
  const outros = exs.filter(b => b.id !== blocoId);
  const v = Math.min(100 - outros.length, Math.max(1, Math.round(pctNovo) || 1));
  const somaOutrosAntes = outros.reduce((s, b) => s + (b.pct || 0), 0) || outros.length;
  const restante = 100 - v;
  let acum = 0;
  outros.forEach((b, i) => {
    let novo;
    if (i === outros.length - 1) {
      novo = restante - acum;   /* último absorve o resto do arredondamento — soma exata */
    } else {
      novo = Math.round((b.pct || somaOutrosAntes / outros.length) * restante / somaOutrosAntes);
      const faltam = outros.length - 1 - i;   /* reserva piso de 1% pra cada um que ainda falta */
      novo = Math.max(1, Math.min(novo, restante - acum - faltam));
    }
    b.pct = novo;
    acum += novo;
  });
  alvo.pct = v;
  salvarAulas(aulas);
  renderAulasCriadas();
  renderAlunoAulas();
}

/* Migração da separação Exercício × Blocos de apresentação: exercício
   deixou de carregar vídeo demonstrativo e dicas próprios (viraram
   responsabilidade da Aula). Todo bloco-exercício de aula com
   videoUrl/anotacao preenchidos ganha, logo após ele na sequência da
   aula, um bloco 'video' e/ou um bloco 'texto' independentes com esse
   conteúdo — nada se perde — e os campos são removidos do exercício.
   Idempotente pelo próprio dado (campo ausente = já migrado; roda
   depois de migrarBlocosDasAulas, que garante aula.blocos existir).
   AVULSOS não passam por aqui: não têm aula pra receber os blocos —
   os campos legados ficam dormentes no storage, preservados também no
   re-save (ver salvarExercicioAvulso). */
function migrarMetadadosDosExercicios() {
  const aulas = carregarAulas();
  let mudou = false;
  let seq = 0;   /* garante ids únicos dentro do mesmo milissegundo */
  aulas.forEach(aula => {
    const blocos = aula.blocos || [];
    for (let i = 0; i < blocos.length; i++) {
      const b = blocos[i];
      if (b.tipo !== 'exercicio') continue;
      const nomeEx = b.name || b.nome || 'Exercício';
      const novos = [];
      if (b.videoUrl) novos.push({ id: Date.now() + (seq++), tipo: 'video', nome: 'Vídeo — ' + nomeEx, videoUrl: b.videoUrl });
      if (b.anotacao) novos.push({ id: Date.now() + (seq++), tipo: 'texto', nome: 'Dicas — ' + nomeEx, conteudo: b.anotacao });
      if ('videoUrl' in b || 'anotacao' in b) { delete b.videoUrl; delete b.anotacao; mudou = true; }
      if (novos.length) { blocos.splice(i + 1, 0, ...novos); i += novos.length; }
    }
  });
  if (mudou) salvarAulas(aulas);
}

/* Cursos e Módulos também têm blocos (de INTRODUÇÃO — só vídeo/texto,
   exibidos no topo da área central do Gestor; exercício continua
   exclusivo de aula). Mesmo padrão idempotente de migrarBlocosDasAulas:
   registro sem `.blocos` ganha um array vazio, uma vez só. */
function migrarBlocosCursosModulos() {
  const cursos = carregarCursos();
  let mudouCursos = false;
  cursos.forEach(c => { if (!c.blocos) { c.blocos = []; mudouCursos = true; } });
  if (mudouCursos) salvarCursos(cursos);
  const modulos = carregarModulos();
  let mudouModulos = false;
  modulos.forEach(m => { if (!m.blocos) { m.blocos = []; mudouModulos = true; } });
  if (mudouModulos) salvarModulos(modulos);
}

/* Migração pro modelo de Blocos: aulas salvas antes dele existir tinham
   aula.videoUrl (1 vídeo), aula.dicasGerais (1 texto) e aula.exercicios
   (lista) direto na aula — viram, nesta ordem, um bloco 'video', um
   bloco 'texto' e um bloco 'exercicio' por exercício antigo. Idempotente
   (só mexe em aulas sem `.blocos` ainda) e roda sempre no boot, junto de
   migrateLegacyData — diferente da migração de Cursos, esta não depende
   de a lista de cursos estar vazia, porque pode haver aulas novas (já
   com curso) salvas antes desta migração específica existir. */
function migrarBlocosDasAulas() {
  const aulas = carregarAulas();
  let mudou = false;
  aulas.forEach(aula => {
    if (aula.blocos) return;
    mudou = true;
    const blocos = [];
    if (aula.videoUrl) blocos.push({ id: Date.now() + Math.floor(Math.random() * 1000), tipo: 'video', nome: 'Vídeo', videoUrl: aula.videoUrl });
    if (aula.dicasGerais) blocos.push({ id: Date.now() + Math.floor(Math.random() * 1000) + 1, tipo: 'texto', nome: 'Texto', conteudo: aula.dicasGerais });
    (aula.exercicios || []).forEach(ex => blocos.push({ ...ex, tipo: 'exercicio' }));
    aula.blocos = blocos;
    delete aula.videoUrl; delete aula.dicasGerais; delete aula.exercicios;
  });
  if (mudou) salvarAulas(aulas);
}

/* Blocos do tipo Exercício de uma aula — usado tanto pela navegação
   (Professor/Aluno) quanto pela exportação em PDF/PNG (ver exportar.js,
   que não deve ler aula.blocos cru pra não duplicar o filtro por tipo
   em vários lugares). */
export function blocosExercicioDaAula(aula) {
  return (aula && aula.blocos || []).filter(b => b.tipo === 'exercicio');
}
/* Bloco Vídeo/Texto de uma aula, se houver (só o primeiro — uma aula
   pode ter vários, mas exportação/cascata sempre usam o primeiro como
   "o vídeo/texto de destaque da aula", mesmo papel que aula.videoUrl/
   dicasGerais tinham antes de virarem blocos). */
export function blocoVideoDaAula(aula) {
  return (aula && aula.blocos || []).find(b => b.tipo === 'video');
}
export function blocoTextoDaAula(aula) {
  return (aula && aula.blocos || []).find(b => b.tipo === 'texto');
}

/* Aplica um bloco do tipo Exercício (eventos/bpm/compasso/dica) no
   editor principal (Braço/Timeline), migrando resolução (tpb) se
   necessário. Núcleo comum entre o Professor editando um bloco e o
   Aluno praticando um. */
/* Trava de instrumento: um exercício criado noutro instrumento NUNCA
   pode ser carregado no editor (STRINGS/MAX_FRET são globais do
   instrumento ativo — carregar desconfiguraria notas em cordas/casas
   inexistentes). Dois regimes pro campo ausente, de propósito:
   - assumirBaixoSeAusente=true (avulsos, abrirExercicioAvulso): campo
     ausente = AVULSO LEGADO da era só-baixo → conta como 'baixo',
     mesmo critério (|| 'baixo') dos filtros por instrumento do app.
   - false (ponto compartilhado aplicarExercicioNoEditor): checa só se
     o campo EXISTIR — exercício DE AULA nunca tem o campo por design
     (o instrumento dele é o do Curso, já filtrado nas listas/telas);
     default-baixo aqui bloquearia incorretamente aula de Guitarra.
   Devolve true se bloqueou (chamador retorna). */
function bloquearInstrumentoErrado(bloco, assumirBaixoSeAusente) {
  const doExercicio = bloco.instrumento || (assumirBaixoSeAusente ? 'baixo' : null);
  if (!doExercicio || doExercicio === (estado.instrumentoAtivo || 'baixo')) return false;
  const rotulo = (INSTRUMENTS[doExercicio] || {}).label || doExercicio;
  alert(`Este exercício foi criado para ${rotulo}. Troque de instrumento pra abri-lo.`);
  return true;
}

function aplicarExercicioNoEditor(bloco) {
  /* Defesa em profundidade: além do filtro da lista (seletoresGestor.js)
     e do guard de abrirExercicioAvulso, TODO caminho que chegue aqui
     (hoje ou futuro) bate nesta checagem antes de tocar em estado. */
  if (bloquearInstrumentoErrado(bloco, false)) return;
  if (estado.playing) stopPlayback();
  estado.labelMode = 'vazio';   /* bloco carregado: braço sempre começa em Vazio, ver CLAUDE.md/estado.js */
  estado.events = JSON.parse(JSON.stringify(bloco.events || []));
  /* faixa de acordes: default [] pra exercício salvo antes do campo
     existir (mesmo padrão preguiçoso dos outros campos) — e os ticks
     migram pelo MESMO fator de tpb dos events logo abaixo. */
  estado.acordesFaixa = JSON.parse(JSON.stringify(bloco.acordesFaixa || []));
  /* sinais de repetição (índices de compasso — imunes à migração de tpb
     logo abaixo, que só escala ticks): default {} pra bloco antigo. */
  estado.repeticoes = JSON.parse(JSON.stringify(bloco.repeticoes || {}));
  const fator = TPB / (bloco.tpb || TPB);
  if (fator !== 1) {
    estado.events.forEach(e => { e.start *= fator; e.dur *= fator; });
    estado.acordesFaixa.forEach(a => { a.tick *= fator; });
  }
  /* migração: blocos salvos antes da separação técnica/dedo guardavam o
     ataque (S/Pop/PM) dentro de rh — move pra tec, deixando rh livre
     pro dedo da mão direita (ver CLAUDE.md, modelo de dados). */
  estado.events.forEach(e => {
    if (!e.tec && (e.rh === 'S' || e.rh === 'Pop' || e.rh === 'PM')) { e.tec = e.rh; e.rh = ''; }
  });
  /* migração: blocos salvos antes dos compassos por trecho guardavam só
     um numerador (sig, denominador /4 fixo) — sintetiza a lista esparsa
     nova a partir dele; bloco já no formato novo carrega direto. */
  estado.compassos = (bloco.compassos && bloco.compassos.length)
    ? JSON.parse(JSON.stringify(bloco.compassos))
    : [{ atCompasso: 0, num: bloco.sig || 4, den: 4 }];
  estado.anacrusia = bloco.anacrusia || 0;
  const sigTexto = estado.compassos[0].num + '/' + estado.compassos[0].den;
  $('timeSig').value = sigTexto;
  const anEl = $('anacruseSelect'); if (anEl) anEl.value = String(estado.anacrusia);
  $('bpm').value = bloco.bpm || 80;
  $('bpm').dispatchEvent(new Event('input'));   /* sincroniza bpmVal + espelho do aluno */
  /* capotraste do exercício (default 0 pra bloco antigo) — mesmo padrão
     de dispatch do #bpm acima: o handler de 'change' (controles.js)
     sincroniza estado + modelo (som) e reconstrói o braço se mudou.
     Baixo não tem capo (select nem aparece, ver estilo.css) — um
     exercício de Baixo salvo com capotraste (de teste anterior à
     restrição) carrega sempre como 0, nunca herda o valor salvo. */
  const capoEl = $('capoSelect');
  if (capoEl) {
    const capoValor = estado.instrumentoAtivo === 'baixo' ? 0 : (bloco.capotraste || 0);
    capoEl.value = String(capoValor);
    capoEl.dispatchEvent(new Event('change'));
  }
  estado.cursor = estado.events.length ? Math.max(...estado.events.map(e => e.start + e.dur)) : 0;
  estado.selectedEv = null;
  estado.exercicioAtivoId = bloco.id;
  /* Alternada e Sweep (PLT, Violão/Guitarra) são configs POR EXERCÍCIO —
     restaura junto; os datasets dirigem o visual dos botões via CSS
     puro (ver .plt-alternada/.plt-sweep em estilo.css), sem re-render. */
  estado.palhetadaAlternada = !!bloco.palhetadaAlternada;
  document.body.dataset.palhetadaAlternada = estado.palhetadaAlternada ? '1' : '';
  estado.sweepAtivo = !!bloco.sweepAtivo;
  document.body.dataset.sweepAtivo = estado.sweepAtivo ? '1' : '';
  const nomeEl = $('exName'); if (nomeEl) nomeEl.value = bloco.name || bloco.nome || '';
  renderTimeline();
  atualizarPainelEstudos();
}

/* Monta um objeto de bloco-exercício a partir do que está aberto no
   editor agora. idExistente reaproveita o id (edição in-place). Nome
   sempre não-vazio aqui — os 2 chamadores (salvarAlteracoesBloco/
   salvarExercicioAvulso) já barram a persistência sem nome antes de
   chegar aqui, então não há fallback a gerar. */
export function criarExercicioDoEditor(idExistente) {
  const name = $('exName').value.trim();
  return {
    id: idExistente || Date.now(),
    tipo: 'exercicio',
    name,
    bpm: parseInt($('bpm').value) || 80,
    compassos: JSON.parse(JSON.stringify(estado.compassos)),
    anacrusia: estado.anacrusia,
    sig: estado.compassos[0].num,   /* espelho do formato antigo, pra quem ainda ler só esse campo */
    tpb: TPB,
    palhetadaAlternada: !!estado.palhetadaAlternada,   /* configs PLT por exercício (Violão/Guitarra) — ver estado.js */
    sweepAtivo: !!estado.sweepAtivo,
    capotraste: estado.capotraste || 0,   /* config por exercício, mesma natureza da PLT — ver estado.js/modelo.js */
    events: JSON.parse(JSON.stringify(estado.events)),
    acordesFaixa: JSON.parse(JSON.stringify(estado.acordesFaixa)),   /* marcações da faixa de cifra — paralelo a events, ver estado.js */
    repeticoes: JSON.parse(JSON.stringify(estado.repeticoes)),   /* sinais de repetição por índice de compasso — ver estado.js */
    /* Tonalidade AUTO-DERIVADA do painel Harmonia (Tom+Escala ativos no
       momento do salvamento) — sem campo manual; só exibida no cabeçalho
       da exportação (ver exportar.js), que continua lendo `tonalidade`. */
    tonalidade: (NOTE_NAMES[parseInt($('scaleRoot').value) || 0] || '') + ' — ' + ($('scaleType').value || '')
  };
}

function posicionarPopover(pop, anchor) {
  const r = anchor.getBoundingClientRect();
  pop.style.top = Math.min(window.innerHeight - 190, r.bottom + 4) + 'px';
  pop.style.left = Math.min(window.innerWidth - 200, Math.max(4, r.left)) + 'px';
}

/* ---------------- "➕" da árvore: popover de escolha de tipo de bloco ----------------
   Aberto pelo botão "➕" que aparece no hover de cada nó de Aula (ver
   renderAulaItemBib) — 3 opções (Vídeo/Texto/Exercício), a escolha cria
   o bloco na hora e já abre o editor dele. */
let aulaAlvoNovoBloco = null;

export function fecharPopoverTipoBloco() {
  const pop = $('tipoBlocoPopover');
  if (pop) pop.style.display = 'none';
  aulaAlvoNovoBloco = null;
}

export function abrirPopoverTipoBloco(anchorEl, aulaId) {
  const pop = $('tipoBlocoPopover');
  if (!pop) return;
  aulaAlvoNovoBloco = aulaId;
  posicionarPopover(pop, anchorEl);
  pop.style.display = 'flex';
}

/* Chamado pelo clique num dos 3 botões do popover (ver controles.js). */
export function criarBlocoEscolhido(tipo) {
  const aulaId = aulaAlvoNovoBloco;
  fecharPopoverTipoBloco();
  if (aulaId == null) return;
  criarBloco(aulaId, tipo);
}

/* ---------------- CRUD de blocos (Modo Professor) ----------------
   Cada bloco é persistido na hora — sem buffer/lote. */

const NOME_PADRAO_BLOCO = { video: 'Novo Vídeo', texto: 'Novo Texto', exercicio: 'Novo Exercício' };

/* abrirEditor=false (painel Esqueleto da Aula): cria o bloco como SLOT
   pendente e fica no Gestor — quem abre o editor depois é o CTA "Criar
   exercício"/"Editar" do painel. O caminho da árvore (➕ do popover)
   continua abrindo o editor na hora, como sempre. */
export function criarBloco(aulaId, tipo, abrirEditor = true) {
  if (emModoAluno()) return;
  const aulas = carregarAulas();
  const aula = aulas.find(a => a.id === aulaId);
  if (!aula) return;
  if (!aula.blocos) aula.blocos = [];
  const id = Date.now() + Math.floor(Math.random() * 1000);
  const nome = NOME_PADRAO_BLOCO[tipo] || 'Novo Bloco';
  let bloco;
  if (tipo === 'video') bloco = { id, tipo, nome, videoUrl: '' };
  else if (tipo === 'texto') bloco = { id, tipo, nome, conteudo: '' };
  else bloco = { id, tipo: 'exercicio', name: nome, bpm: 80, compassos: [{ atCompasso: 0, num: 4, den: 4 }], anacrusia: 0, sig: 4, tpb: TPB, events: [], tonalidade: '' };
  aula.blocos.push(bloco);
  if (bloco.tipo === 'exercicio') redistribuirPctIgual(aula);   /* exercício novo entra na divisão igual do tempo da aula */
  salvarAulas(aulas);
  estado.aulaEmEdicaoId = aulaId;
  renderAulasCriadas();
  renderAlunoAulas();
  if (abrirEditor) selecionarBlocoProfessor(aulaId, id);
  return id;
}

/* "✏️ Renomear": troca rápida do nome/título do bloco, sem abrir o
   editor completo — prompt() nativo, mesma classe de diálogo simples já
   usada pelas confirmações de exclusão (confirm()) neste arquivo.
   Exportada (junto de excluirBloco/moverBloco/criarBloco) pro painel
   Esqueleto da Aula (esqueletoAula.js) reutilizar o MESMO CRUD da
   árvore — nunca duplicar essa lógica lá. */
export function renomearBloco(aulaId, blocoId) {
  if (emModoAluno()) return;
  const aulas = carregarAulas();
  const aula = aulas.find(a => a.id === aulaId);
  const bloco = aula && aula.blocos.find(b => b.id === blocoId);
  if (!bloco) return;
  const atual = bloco.tipo === 'exercicio' ? bloco.name : bloco.nome;
  const novo = prompt('Novo nome:', atual || '');
  if (novo == null) return;   /* cancelou */
  const limpo = novo.trim();
  if (!limpo) return;
  if (bloco.tipo === 'exercicio') bloco.name = limpo; else bloco.nome = limpo;
  salvarAulas(aulas);
  renderAulasCriadas();
  renderAlunoAulas();
  if (estado.blocoEmEdicaoId === blocoId) {
    const nomeEl = $(bloco.tipo === 'exercicio' ? 'exName' : bloco.tipo === 'texto' ? 'blocoTextoNome' : 'blocoVideoNome');
    if (nomeEl) nomeEl.value = limpo;
  }
}

export function excluirBloco(aulaId, blocoId) {
  if (emModoAluno()) return;
  const aulas = carregarAulas();
  const aula = aulas.find(a => a.id === aulaId);
  if (!aula) return;
  const bloco = aula.blocos.find(b => b.id === blocoId);
  const nome = bloco ? (bloco.tipo === 'exercicio' ? bloco.name : bloco.nome) : '';
  if (!confirm(`Excluir o bloco "${nome}"? Essa ação não pode ser desfeita.`)) return;
  const eraExercicio = bloco && bloco.tipo === 'exercicio';
  aula.blocos = aula.blocos.filter(b => b.id !== blocoId);
  if (eraExercicio) redistribuirPctIgual(aula);   /* remanescentes voltam pra divisão igual (padrão do modelo) */
  salvarAulas(aulas);
  if (estado.blocoEmEdicaoId === blocoId) limparEditorContextual();
  renderAulasCriadas();
  renderAlunoAulas();
}

export function moverBloco(aulaId, blocoId, direcao) {
  if (emModoAluno()) return;
  const aulas = carregarAulas();
  const aula = aulas.find(a => a.id === aulaId);
  if (!aula || !aula.blocos) return;
  const idx = aula.blocos.findIndex(b => b.id === blocoId);
  const alvo = idx + direcao;
  if (idx === -1 || alvo < 0 || alvo >= aula.blocos.length) return;
  const [item] = aula.blocos.splice(idx, 1);
  aula.blocos.splice(alvo, 0, item);
  salvarAulas(aulas);
  renderAulasCriadas();
  renderAlunoAulas();
}

/* Reordenação por ARRASTO da lista de blocos da aula (painel direito do
   Gestor, layout de dois painéis — ver arvoreGestor.js): blocoId larga
   IMEDIATAMENTE ANTES de blocoAlvoId na mesma aula; blocoAlvoId=null
   larga no fim da lista. Mesmo princípio de reordenarNaLista já usado
   pra Módulo/Aula (esqueletoAula.js), só que sobre aula.blocos. */
export function moverBlocoParaPosicao(aulaId, blocoId, blocoAlvoId) {
  if (emModoAluno()) return;
  const aulas = carregarAulas();
  const aula = aulas.find(a => a.id === aulaId);
  if (!aula || !aula.blocos) return;
  const idx = aula.blocos.findIndex(b => b.id === blocoId);
  if (idx === -1) return;
  const [item] = aula.blocos.splice(idx, 1);
  let destIdx = blocoAlvoId == null ? -1 : aula.blocos.findIndex(b => b.id === blocoAlvoId);
  if (destIdx === -1) destIdx = aula.blocos.length;
  aula.blocos.splice(destIdx, 0, item);
  salvarAulas(aulas);
  renderAulasCriadas();
  renderAlunoAulas();
}

/* ---------------- Editor contextual (Modo Professor) ----------------
   A área central troca de conteúdo conforme o TIPO do bloco selecionado
   — Braço/Duração/Timeline pro Exercício (painéis que já existiam,
   controlados por body[data-bloco-tipo]), formulário simples pros
   outros dois (ver .bloco-texto-panel/.bloco-video-panel-prof em
   index.html/estilo.css). Nada é buffer: o próprio "💾 Salvar
   Alterações" (ou trocar de bloco na árvore, que chama a mesma função
   antes de navegar) grava direto no storage. */
export function selecionarBlocoProfessor(aulaId, blocoId) {
  if (emModoAluno()) return;
  salvarAlteracoesBloco();   /* auto-save do que estava aberto antes de trocar */
  const aula = carregarAulas().find(a => a.id === aulaId);
  const bloco = aula && aula.blocos.find(b => b.id === blocoId);
  if (!bloco) return;
  estado.aulaEmEdicaoId = aulaId;
  estado.blocoEmEdicaoId = blocoId;
  estado.moduloAtivoId = aula.moduloId || null;
  const moduloDaAula = aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;
  estado.cursoAtivoId = moduloDaAula ? (moduloDaAula.cursoId || null) : null;
  atualizarCartoesFluxo();
  document.body.dataset.blocoTipo = bloco.tipo;
  if (bloco.tipo === 'exercicio') {
    snapshot();
    aplicarExercicioNoEditor(bloco);
  } else if (bloco.tipo === 'texto') {
    const nomeEl = $('blocoTextoNome'); if (nomeEl) nomeEl.value = bloco.nome || '';
    const conteudoEl = $('blocoTextoConteudo'); if (conteudoEl) conteudoEl.value = bloco.conteudo || '';
  } else if (bloco.tipo === 'video') {
    const nomeEl = $('blocoVideoNome'); if (nomeEl) nomeEl.value = bloco.nome || '';
    const urlEl = $('blocoVideoUrl'); if (urlEl) urlEl.value = bloco.videoUrl || '';
  }
  renderAulasCriadas();
}

/* Reabre um exercício AVULSO (sem curso/módulo/aula — ver
   salvarExercicioAvulso abaixo) no Estúdio. Espelha
   selecionarBlocoProfessor, mas busca em carregarExerciciosAvulsos() em
   vez de aula.blocos. NÃO mexe em cursoAtivoId/moduloAtivoId: um avulso
   não pertence a nenhum curso/módulo, e preservá-los evita que só dar
   uma olhada num avulso apague a seleção do professor no Gestor. */
export function abrirExercicioAvulso(id) {
  if (emModoAluno()) return;
  salvarAlteracoesBloco();   /* auto-save do que estava aberto antes de trocar — ANTES do find: reabrir o próprio exercício precisa ler a versão recém-salva, não a stale do storage */
  const bloco = carregarExerciciosAvulsos().find(b => b.id === id);
  if (!bloco) return;
  /* Guard ANTES das mutações de estado (ids/dataset/snapshot): bloquear
     depois deixaria o editor meio-configurado pro exercício que não vai
     abrir. (O auto-save acima não é efeito do exercício NOVO — é o
     fechamento do anterior, desejado com ou sem bloqueio.)
     aplicarExercicioNoEditor repete a checagem, defesa em profundidade
     pra outros chamadores. */
  if (bloquearInstrumentoErrado(bloco, true)) return;
  estado.aulaEmEdicaoId = null;
  estado.blocoEmEdicaoId = id;
  document.body.dataset.blocoTipo = 'exercicio';
  snapshot();
  aplicarExercicioNoEditor(bloco);
  renderAulasCriadas();
}

/* Exclui um exercício avulso da Biblioteca (lixeira do item na caixa
   "Exercícios" — ver seletoresGestor.js). confirm() nativo, mesma
   classe de diálogo das outras exclusões deste arquivo. Exclusão
   direta e segura por design: slots de aula guardam CÓPIA independente
   (ver copiarExercicioProSlot em seletoresGestor.js/CLAUDE.md), então
   nenhum Curso/Aula referencia um avulso — sem cascata nem checagem de
   vínculo. Se o excluído está ABERTO no editor (blocoEmEdicaoId dobra
   como id do avulso, ver salvarExercicioAvulso), o editor é limpo
   ANTES de qualquer coisa: sem isso, o auto-save de salvarAlteracoes-
   Bloco re-criaria o exercício apagado no próximo evento de save. */
export function excluirExercicioAvulso(id) {
  const avulsos = carregarExerciciosAvulsos();
  const bloco = avulsos.find(b => b.id === id);
  if (!bloco) return;
  if (!confirm(`Excluir o exercício "${bloco.name || 'Sem nome'}"? Essa ação não pode ser desfeita.`)) return;
  salvarExerciciosAvulsos(avulsos.filter(b => b.id !== id));
  if (estado.aulaEmEdicaoId == null && estado.blocoEmEdicaoId === id) {
    limparEditorContextual();
    estado.exercicioAtivoId = null;
    const nomeEl = $('exName'); if (nomeEl) nomeEl.value = '';
  }
  renderAulasCriadas();
}

/* Limpa a área central (nenhum bloco selecionado) — depois de excluir o
   bloco que estava aberto, por exemplo. */
function limparEditorContextual() {
  estado.blocoEmEdicaoId = null;
  delete document.body.dataset.blocoTipo;
  estado.labelMode = 'vazio';
  estado.events = []; estado.cursor = 0; estado.selectedEv = null;
  estado.acordesFaixa = [];
  estado.repeticoes = {};
  renderTimeline();
  atualizarPainelEstudos();
}

/* "💾 Salvar Alterações": grava o bloco atualmente aberto no editor de
   volta na aula, no storage — chamada pelo botão fixo E automaticamente
   sempre que o professor troca de bloco na árvore (ver
   selecionarBlocoProfessor), pra nunca perder edição em andamento. Sem
   aula associada (Estúdio aberto direto/em branco), delega pro caminho
   de exercício AVULSO — ver salvarExercicioAvulso. */
export function salvarAlteracoesBloco() {
  if (emModoAluno()) return;
  if (estado.aulaEmEdicaoId == null) { salvarExercicioAvulso(); return; }
  const aulaId = estado.aulaEmEdicaoId, blocoId = estado.blocoEmEdicaoId;
  if (blocoId == null) return;
  const tipo = document.body.dataset.blocoTipo;
  const aulas = carregarAulas();
  const aula = aulas.find(a => a.id === aulaId);
  if (!aula) return;
  const idx = aula.blocos.findIndex(b => b.id === blocoId);
  if (idx === -1) return;
  if (tipo === 'exercicio') {
    /* Só persiste com nome definido (#exName não-vazio) — sem nome, o
       estado do editor simplesmente não grava (silencioso, sem alert);
       o bloco na aula fica como estava no último save válido. */
    if (!($('exName').value || '').trim()) return;
    /* criarExercicioDoEditor regrava o bloco INTEIRO — preserva o pct
       da aula (pertence à aula, não ao conteúdo musical; sem isso o
       re-save apagaria o campo silenciosamente — mesmo padrão de
       preservação do nome do slot e dos campos legados do avulso). */
    const pctAtual = aula.blocos[idx].pct;
    aula.blocos[idx] = criarExercicioDoEditor(blocoId);
    if (typeof pctAtual === 'number') aula.blocos[idx].pct = pctAtual;
  } else if (tipo === 'texto') {
    aula.blocos[idx] = { id: blocoId, tipo: 'texto', nome: ($('blocoTextoNome').value || '').trim() || 'Texto', conteudo: $('blocoTextoConteudo').value || '' };
  } else if (tipo === 'video') {
    aula.blocos[idx] = { id: blocoId, tipo: 'video', nome: ($('blocoVideoNome').value || '').trim() || 'Vídeo', videoUrl: ($('blocoVideoUrl').value || '').trim() };
  } else {
    return;
  }
  salvarAulas(aulas);
  renderAulasCriadas();
  renderAlunoAulas();
}

/* "💾 Salvar Alterações" sem aula associada: o Estúdio é um editor
   autônomo — o exercício vira AVULSO (sem curso/módulo/aula), salvo num
   array flat próprio (CHAVE_EXERCICIOS_AVULSOS, storage.js), e aparece
   na Biblioteca de exercícios da sidebar do Gestor pra ser anexado a
   uma aula depois via "Usar existente" (copiarExercicioProSlot em
   seletoresGestor.js — já funciona sem mudança, opera só sobre o objeto
   bloco puro). blocoEmEdicaoId dobra como id do próprio avulso —
   salvar de novo faz update-in-place em vez de duplicar. */
function salvarExercicioAvulso() {
  /* Idem salvarAlteracoesBloco acima: sem nome definido, não persiste
     nada — silencioso. Cobre o auto-save de troca de bloco/exercício
     (abrirExercicioAvulso/selecionarBlocoProfessor chamam esta função
     ANTES de trocar) e o botão explícito de salvar. */
  if (!($('exName').value || '').trim()) return;
  const avulsos = carregarExerciciosAvulsos();
  const idExistente = estado.blocoEmEdicaoId;
  const exercicio = criarExercicioDoEditor(idExistente);
  const idx = idExistente != null ? avulsos.findIndex(b => b.id === idExistente) : -1;
  /* Avulso legado pode ter videoUrl/anotacao de antes da separação
     Exercício × Blocos (sem aula pra migrar, ficam dormentes — ver
     migrarMetadadosDosExercicios): preserva no re-save em vez de
     apagar silenciosamente (ainda saem na exportação do avulso). */
  if (idx !== -1) {
    if (avulsos[idx].videoUrl) exercicio.videoUrl = avulsos[idx].videoUrl;
    if (avulsos[idx].anotacao) exercicio.anotacao = avulsos[idx].anotacao;
    /* instrumento não muda num re-save — herda o que o avulso já tinha
       (mesmo espírito da preservação de videoUrl/anotacao acima); só
       ganha o instrumento ATIVO na hora em que nasce, logo abaixo. */
    exercicio.instrumento = avulsos[idx].instrumento || estado.instrumentoAtivo;
  } else {
    exercicio.instrumento = estado.instrumentoAtivo;
  }
  if (idx === -1) avulsos.push(exercicio); else avulsos[idx] = exercicio;
  salvarExerciciosAvulsos(avulsos);
  estado.blocoEmEdicaoId = exercicio.id;
  estado.exercicioAtivoId = exercicio.id;
  document.body.dataset.blocoTipo = 'exercicio';
  renderAulasCriadas();
}

/* ---------------- Aula (Modo Professor): upsert imediato ----------------
   Sem "Gerar Aula"/lote — a Aula em si (nome/nível/módulo/metas) é
   salva na hora, igual Curso/Módulo já eram. Blocos são geridos à parte
   (ver CRUD acima), direto na árvore. */
export function iniciarNovaAulaNoModuloAtivo() {
  estado.aulaEmEdicaoId = null;
  estado.aulaSelecionadaBibId = null;
  $('exAula').value = ''; resetTravaNomeAula();
  $('exNivel').value = 'Iniciante';
  $('metaDiariaInput').value = 20; estado.metaDiariaMin = 20;
  $('metaSemanaInput').value = 5; estado.metaDiasSemana = 5;
  const moduloEl = $('aulaModuloSelect'); if (moduloEl) moduloEl.value = estado.moduloAtivoId ? String(estado.moduloAtivoId) : '';
}

/* "➔ Salvar Aula": upsert imediato (nova ou edição de uma existente).
   Fecha a gaveta e expande a aula na árvore, pronta pra receber blocos
   pelo "➕". */
export function salvarAula() {
  if (emModoAluno()) return;
  const nome = ($('exAula').value || '').trim();
  if (!nome) { alert('Digite um nome para a aula antes de continuar.'); return; }
  const aulas = carregarAulas();
  let id = estado.aulaEmEdicaoId;
  const existente = id != null ? aulas.find(a => a.id === id) : null;
  const nivel = $('exNivel').value;
  const metaDiariaMin = parseInt($('metaDiariaInput').value) || 20;
  const metaDiasSemana = parseInt($('metaSemanaInput').value) || 5;
  const moduloId = $('aulaModuloSelect').value ? parseInt($('aulaModuloSelect').value) : null;
  if (existente) {
    existente.nome = nome; existente.nivel = nivel;
    existente.metaDiariaMin = metaDiariaMin; existente.metaDiasSemana = metaDiasSemana;
    existente.moduloId = moduloId;
    if (!existente.blocos) existente.blocos = [];
  } else {
    id = Date.now();
    /* push (não unshift): nova aula entra no FIM da lista do módulo —
       preserva a ordem de criação, que é a mesma ordem que o aluno
       percorre no Modo Prática (sem campo ordem/posicao no modelo, a
       ordem do array É a fonte de verdade — ver storage.js). */
    aulas.push({ id, nome, nivel, metaDiariaMin, metaDiasSemana, moduloId, blocos: [] });
  }
  salvarAulas(aulas);
  estado.aulaEmEdicaoId = id;
  estado.metaDiariaMin = metaDiariaMin; estado.metaDiasSemana = metaDiasSemana;
  /* A aula recém-salva vira a SELECIONADA da navegação (os seletores em
     cascata e o painel Esqueleto leem aulaSelecionadaBibId — a antiga
     árvore não precisava disso porque expandia por conta própria). */
  estado.aulaSelecionadaBibId = id;
  atualizarCartoesFluxo();
  fecharGaveta('aula');
  renderAulasCriadas();
  renderAlunoAulas();
  return id;
}

/* ---------------- Edição de aulas salvas (Modo Professor) ---------------- */

function carregarAulaNaGaveta(aula) {
  estado.aulaEmEdicaoId = aula.id;
  $('exAula').value = aula.nome;
  resetTravaNomeAula();
  $('exNivel').value = aula.nivel || 'Iniciante';
  $('metaDiariaInput').value = aula.metaDiariaMin || 20; estado.metaDiariaMin = aula.metaDiariaMin || 20;
  $('metaSemanaInput').value = aula.metaDiasSemana || 5; estado.metaDiasSemana = aula.metaDiasSemana || 5;
  const moduloEl = $('aulaModuloSelect'); if (moduloEl) moduloEl.value = aula.moduloId || '';
  estado.moduloAtivoId = aula.moduloId || null;
  const moduloDaAula = estado.moduloAtivoId ? carregarModulos().find(m => m.id === estado.moduloAtivoId) : null;
  estado.cursoAtivoId = moduloDaAula ? (moduloDaAula.cursoId || null) : null;
}

/* "✏️ Editar Aula": carrega nome/nível/metas de uma aula já salva na
   gaveta, pra ajustar. */
export function editarAula(id) {
  const aula = carregarAulas().find(a => a.id === id);
  if (!aula) return;
  carregarAulaNaGaveta(aula);
  atualizarCartoesFluxo();
  abrirGaveta('aula');
}

export function excluirAula(id) {
  const aula = carregarAulas().find(a => a.id === id);
  if (!confirm(`Excluir a aula "${aula ? aula.nome : ''}" e todos os seus blocos? Essa ação não pode ser desfeita.`)) return;
  salvarAulas(carregarAulas().filter(a => a.id !== id));
  if (estado.aulaEmEdicaoId === id) { estado.aulaEmEdicaoId = null; limparEditorContextual(); }
  if (estado.aulaSelecionadaBibId === id) estado.aulaSelecionadaBibId = null;
  if (estado.aulaAtivaId === id) {
    estado.aulaAtivaId = null; estado.blocoAtivoAlunoId = null;
    atualizarPainelEstudos();
  }
  renderAulasCriadas();
  renderAlunoAulas();
}

/* ---------------- Barra de Fluxograma: 3 gavetas retráteis ----------------
   Curso ➔ Módulo ➔ Aula, cada nível com seu próprio cartão + gaveta
   overlay (ver index.html/.fluxo-bar) — qualquer cartão pode ser
   reaberto a qualquer momento pra editar aquele nível; salvar avança
   automaticamente pro próximo (encadeamento "de brinde", não
   obrigatório). Os Blocos (Vídeo/Texto/Exercício) não têm cartão/gaveta
   própria — vivem só na árvore (➕ por aula) e no editor contextual da
   área central (ver selecionarBlocoProfessor acima). */
const GAVETA_IDS = { curso: 'gavetaCurso', modulo: 'gavetaModulo', aula: 'gavetaAula' };

export function fecharTodasGavetas() {
  Object.values(GAVETA_IDS).forEach(id => { const g = $(id); if (g) g.style.display = 'none'; });
}

export function abrirGaveta(nivel) {
  fecharTodasGavetas();
  const g = $(GAVETA_IDS[nivel]);
  if (!g) return;
  g.style.display = 'flex';
}

export function fecharGaveta(nivel) {
  const g = $(GAVETA_IDS[nivel]);
  if (g) g.style.display = 'none';
}

/* Sincroniza o texto/badge de cada cartão com o estado ativo — chamada
   sempre que curso/módulo/aula mudam. */
export function atualizarCartoesFluxo() {
  const curso = estado.cursoAtivoId ? carregarCursos().find(c => c.id === estado.cursoAtivoId) : null;
  const modulo = estado.moduloAtivoId ? carregarModulos().find(m => m.id === estado.moduloAtivoId) : null;
  const gavetaAula = $('gavetaAula');
  const gavetaAulaAberta = gavetaAula && gavetaAula.style.display !== 'none';
  const exAulaEl = $('exAula');
  const aulaSelecionada = estado.aulaSelecionadaBibId ? carregarAulas().find(a => a.id === estado.aulaSelecionadaBibId) : null;
  const nomeAulaAtual = gavetaAulaAberta ? (exAulaEl ? exAulaEl.value : '').trim() : (aulaSelecionada ? aulaSelecionada.nome : '');

  const setarTexto = (id, texto) => { const el = $(id); if (el) el.textContent = texto; };
  setarTexto('fluxoCursoNome', curso ? curso.nome : 'Nenhum curso selecionado');
  setarTexto('fluxoModuloNome', modulo ? modulo.nome : 'Nenhum módulo selecionado');
  setarTexto('fluxoAulaNome', nomeAulaAtual || 'Nenhuma aula selecionada');

  const badge = $('fluxoCursoStatusBadge');
  if (badge) {
    if (curso) { badge.style.display = ''; badge.textContent = curso.status === 'publicado' ? '🟢 Publicado' : '🟡 Rascunho'; }
    else badge.style.display = 'none';
  }

  const marcarBtn = (id, ativo) => { const b = $(id); if (b) b.textContent = ativo ? '✏️' : '➕'; };
  marcarBtn('fluxoCursoBtn', !!curso);
  marcarBtn('fluxoModuloBtn', !!modulo);
  marcarBtn('fluxoAulaBtn', !!nomeAulaAtual);
}

/* ---------------- Cursos (Nível 0) ---------------- */

export function popularSelectModuloCurso() {
  const sel = $('moduloCursoSelect');
  if (!sel) return;
  const atual = sel.value;
  sel.innerHTML = '<option value="">Sem curso</option>';
  /* Só cursos do instrumento ativo — sem isso um Módulo poderia ficar
     vinculado a um curso de outro instrumento por este dropdown (ver
     mesmo filtro em renderAlunoAulas/renderSeletoresGestor). */
  carregarCursos().filter(c => (c.instrumento || 'baixo') === estado.instrumentoAtivo).forEach(c => {
    const o = document.createElement('option');
    o.value = String(c.id); o.textContent = c.nome;
    sel.appendChild(o);
  });
  if (Array.from(sel.options).some(o => o.value === atual)) sel.value = atual;
}

/* ---- Capa do curso (MOCKUP de demonstração — só o app local, sem
   backend): imagem convertida via FileReader.readAsDataURL e guardada
   dentro do próprio JSON do curso (curso.capa), mesmo padrão de
   persistência local de sempre — sem storage.js dedicado, o campo
   viaja junto no salvarCursos() de sempre. Limite de tamanho no
   ARQUIVO ORIGINAL (antes de virar base64, que já infla ~33% sozinho)
   pra não sobrecarregar o localStorage.
   Estado transitório da gaveta: undefined = professor não mexeu no
   campo (editar preserva a capa atual); null = removida explicitamente;
   string (data URL) = capa nova escolhida. Resolvido só no upsertCurso,
   nunca grava sozinho — cancelar a gaveta sem salvar não perde nada. */
const LIMITE_CAPA_BYTES = 500 * 1024;
let capaGavetaCurso;

function atualizarPreviewCapaCurso(dataUrl) {
  const img = $('cursoCapaPreview'), placeholder = $('cursoCapaPlaceholder'), removerBtn = $('removerCapaCursoBtn');
  if (!img) return;
  if (dataUrl) { img.src = dataUrl; img.style.display = ''; if (placeholder) placeholder.style.display = 'none'; if (removerBtn) removerBtn.style.display = ''; }
  else { img.style.display = 'none'; img.removeAttribute('src'); if (placeholder) placeholder.style.display = ''; if (removerBtn) removerBtn.style.display = 'none'; }
}

/* Chamada pelo listener de 'change' do <input type=file> (ver
   controles.js) — file pode ser undefined (usuário cancelou o picker). */
export function aoEscolherCapaCurso(file) {
  if (!file) return;
  if (!file.type.startsWith('image/')) { alert('Escolha um arquivo de imagem (PNG, JPG etc.).'); return; }
  if (file.size > LIMITE_CAPA_BYTES) { alert(`Imagem muito grande — máximo de ${Math.round(LIMITE_CAPA_BYTES / 1024)}KB.`); return; }
  const reader = new FileReader();
  reader.onload = () => { capaGavetaCurso = reader.result; atualizarPreviewCapaCurso(reader.result); };
  reader.readAsDataURL(file);
}

export function removerCapaGavetaCurso() {
  capaGavetaCurso = null;
  atualizarPreviewCapaCurso(null);
}

export function carregarCursoNaGaveta() {
  const curso = estado.cursoAtivoId != null ? carregarCursos().find(c => c.id === estado.cursoAtivoId) : null;
  $('cursoNomeInput').value = curso ? curso.nome : '';
  capaGavetaCurso = undefined;
  atualizarPreviewCapaCurso(curso ? curso.capa : null);
}

/* Formulário enxuto: Curso guarda nome + status + capa opcional — o
   conteúdo (texto/vídeo) vive nos Blocos Texto/Vídeo dentro das Aulas,
   sem duplicar essa função aqui em cima. */
function upsertCurso(status) {
  if (emModoAluno()) return;
  const nome = ($('cursoNomeInput').value || '').trim();
  if (!nome) { alert('Digite um nome para o curso.'); return; }
  const cursos = carregarCursos();
  let id = estado.cursoAtivoId;
  const existente = id != null ? cursos.find(c => c.id === id) : null;
  if (existente) {
    existente.nome = nome; existente.status = status;
    if (capaGavetaCurso !== undefined) existente.capa = capaGavetaCurso || undefined;
  } else {
    id = Date.now();
    /* instrumento herdado do ativo na hora da criação — o professor já
       escolheu o instrumento na tela #instrumento, sem seletor manual
       aqui (ver telaInstrumento.js). Só no curso NOVO — editar um
       curso existente nunca troca o instrumento dele. */
    const novo = { id, nome, status, instrumento: estado.instrumentoAtivo };
    if (capaGavetaCurso) novo.capa = capaGavetaCurso;
    cursos.push(novo);
  }
  capaGavetaCurso = undefined;
  salvarCursos(cursos);
  estado.cursoAtivoId = id;
  popularSelectModuloCurso();
  renderAulasCriadas();
  renderAlunoAulas();
  const selModulo = $('moduloCursoSelect'); if (selModulo) selModulo.value = String(id);
  atualizarCartoesFluxo();
  carregarModuloNaGaveta('');   /* próxima gaveta abre em "criar novo módulo" dentro deste curso */
  abrirGaveta('modulo');
}

export function salvarRascunhoCurso() { upsertCurso('rascunho'); }
export function publicarCurso() { upsertCurso('publicado'); }

/* "🚀 Publicar Curso" do RODAPÉ do painel direito (layout de dois
   painéis do Gestor) — ação standalone sobre o curso ATIVO, sem
   depender da gaveta #gavetaCurso estar aberta/preenchida (ao
   contrário de publicarCurso() acima, que lê os campos da gaveta —
   correto pra quem está DENTRO da edição do curso, mas o botão do
   rodapé precisa funcionar não importa o que esteja selecionado na
   árvore no momento). */
export function publicarCursoAtivo() {
  if (emModoAluno() || estado.cursoAtivoId == null) return;
  const cursos = carregarCursos();
  const curso = cursos.find(c => c.id === estado.cursoAtivoId);
  if (!curso) return;
  curso.status = 'publicado';
  salvarCursos(cursos);
  renderAulasCriadas();
}

export function excluirCurso(id) {
  const curso = carregarCursos().find(c => c.id === id);
  if (!confirm(`Excluir o curso "${curso ? curso.nome : ''}"? Os módulos dele voltam para "Sem curso" — nada é apagado.`)) return;
  salvarCursos(carregarCursos().filter(c => c.id !== id));
  const modulos = carregarModulos();
  modulos.forEach(m => { if (m.cursoId === id) m.cursoId = null; });
  salvarModulos(modulos);
  if (estado.cursoAtivoId === id) estado.cursoAtivoId = null;
  if (cursoExpandidoAlunoId === id) cursoExpandidoAlunoId = null;
  renderAulasCriadas();
  renderAlunoAulas();
  popularSelectModuloCurso();
  atualizarCartoesFluxo();
}

/* ---------------- Módulos (Nível 1) ---------------- */
let wizarModuloEmEdicaoId = null;

export function popularSelectModulos() {
  const sel = $('aulaModuloSelect');
  if (!sel) return;
  const atual = sel.value;
  sel.innerHTML = '<option value="">Sem módulo</option>';
  carregarModulos().forEach(m => {
    const o = document.createElement('option');
    o.value = String(m.id); o.textContent = m.nome;
    sel.appendChild(o);
  });
  if (Array.from(sel.options).some(o => o.value === atual)) sel.value = atual;
}

export function popularSelectModuloExistente() {
  const sel = $('wizModuloExistente');
  if (!sel) return;
  const atual = sel.value;
  sel.innerHTML = '<option value="">✚ Novo módulo</option>';
  carregarModulos().forEach(m => {
    const o = document.createElement('option');
    o.value = String(m.id); o.textContent = m.nome;
    sel.appendChild(o);
  });
  if (Array.from(sel.options).some(o => o.value === atual)) sel.value = atual;
}

export function carregarModuloNaGaveta(valorSelect) {
  wizarModuloEmEdicaoId = valorSelect ? parseInt(valorSelect, 10) : null;
  const modulo = wizarModuloEmEdicaoId != null ? carregarModulos().find(m => m.id === wizarModuloEmEdicaoId) : null;
  $('wizModuloNome').value = modulo ? modulo.nome : '';
  const selCurso = $('moduloCursoSelect');
  if (selCurso) {
    const cursoId = modulo ? modulo.cursoId : estado.cursoAtivoId;
    selCurso.value = cursoId ? String(cursoId) : '';
  }
}

/* Formulário enxuto: Módulo guarda só nome + vínculo de curso — mesma
   razão do Curso acima (ver upsertCurso). */
export function salvarModulo() {
  if (emModoAluno()) return;
  const nome = ($('wizModuloNome').value || '').trim();
  if (!nome) { alert('Digite um nome para o módulo.'); return; }
  const cursoSel = $('moduloCursoSelect');
  const cursoId = cursoSel && cursoSel.value ? parseInt(cursoSel.value, 10) : null;
  const modulos = carregarModulos();
  let id = wizarModuloEmEdicaoId;
  const existente = id != null ? modulos.find(m => m.id === id) : null;
  if (existente) {
    existente.nome = nome; existente.cursoId = cursoId;
  } else {
    id = Date.now();
    modulos.push({ id, nome, cursoId });
  }
  salvarModulos(modulos);
  estado.moduloAtivoId = id;
  popularSelectModulos();
  popularSelectModuloExistente();
  renderAulasCriadas();
  renderAlunoAulas();
  const selAula = $('aulaModuloSelect'); if (selAula) selAula.value = String(id);
  atualizarCartoesFluxo();
  iniciarNovaAulaNoModuloAtivo();
  abrirGaveta('aula');
}

export function excluirModulo(id) {
  const modulo = carregarModulos().find(m => m.id === id);
  if (!confirm(`Excluir o módulo "${modulo ? modulo.nome : ''}"? As aulas dele voltam para "Sem módulo" — nenhuma aula é apagada.`)) return;
  salvarModulos(carregarModulos().filter(m => m.id !== id));
  const aulas = carregarAulas();
  aulas.forEach(a => { if (a.moduloId === id) a.moduloId = null; });
  salvarAulas(aulas);
  if (estado.moduloAtivoId === id) estado.moduloAtivoId = null;
  modulosColapsadosAluno.delete(id);
  renderAulasCriadas();
  renderAlunoAulas();
  popularSelectModulos();
  popularSelectModuloExistente();
  atualizarCartoesFluxo();
}

/* ---------------- Navegação do Professor (sidebar) ----------------
   A antiga árvore acordeão (#profAulasLista) foi substituída pelos
   seletores em cascata Curso→Módulo→Aula (ver seletoresGestor.js).
   renderAulasCriadas() sobrevive como o MESMO sinal de "navegação do
   Professor precisa re-renderizar" que os ~18 call sites deste arquivo
   sempre dispararam — só que agora delega pro callback registrado pelo
   módulo dos seletores (registro tardio evita import circular:
   seletoresGestor.js importa daqui, nunca o contrário). */

let cursoExpandidoAlunoId = null;
/* Módulos RECOLHIDOS na árvore (default é expandido — mesmo padrão de
   modulosColapsados em esqueletoAula.js/Gestor, independente por
   módulo, ao contrário do antigo exclusivo-por-nível). */
const modulosColapsadosAluno = new Set();
/* Aula cujo CONTEÚDO aparece no painel de navegação (breadcrumb+Texto
   inline+lista de Vídeo/Exercício, ver renderPainelBrowseAluno) — e
   também a aula destacada na árvore, mesma variável serve os dois
   papéis (entrar direto num bloco via selecionarBlocoAluno também
   marca a aula dona dele aqui, pra árvore e "voltar pra navegação"
   ficarem consistentes). */
let aulaBrowseId = null;
/* Blocos de Texto com o conteúdo EXPANDIDO inline no painel de
   navegação (Set — vários podem estar abertos ao mesmo tempo). */
const textosExpandidosAluno = new Set();

/* Recolhe a árvore de navegação do Aluno por inteiro (Curso/Módulo/Aula
   fechados) e re-renderiza — usada pelo "✕ Limpar seleção" (ver
   controles.js) pra voltar a exibir TODOS os cursos: com um curso
   expandido, a sidebar esconde os demais (ver o :has() da árvore em
   estilo.css), então limpar precisa zerar a expansão também. */
export function recolherArvoreAluno() {
  cursoExpandidoAlunoId = null;
  aulaBrowseId = null;
  renderAlunoAulas();
}

let renderNavegacaoProfessor = null;

export function registrarRenderNavegacao(fn) { renderNavegacaoProfessor = fn; }

export function renderAulasCriadas() {
  if (renderNavegacaoProfessor) renderNavegacaoProfessor();
}

/* Sidebar minimalista: estritamente nome, sem ícone/emoji, sem símbolo
   de ramificação (├──/└──) — a hierarquia já é legível pela indentação
   (margin-left) e pela cor por tipo (ver --curso-cor/--modulo-cor/
   --bloco-*-cor em estilo.css). */
function criarNomeSpan(rotulo) {
  const nome = document.createElement('span'); nome.className = 'checklist-nome';
  nome.textContent = rotulo;
  return nome;
}

/* ---------------- Modo Aluno: alternância de layout (Foco de exibição) ----------------
   'video' = conteúdo em destaque (bloco Vídeo ou Texto), Braço/Notação
   recolhidos; 'exercicio' = Braço/Tablatura ocupando quase toda a tela.
   Só classes no <body> — o CSS (ver body.aluno-foco-* em estilo.css)
   faz todo o resto do trabalho. */
export function ativarFocoVideo() {
  estado.alunoFoco = 'video';
  document.body.classList.remove('aluno-foco-exercicio', 'aluno-sem-selecao', 'aluno-foco-browse');
  document.body.classList.add('aluno-foco-video', 'foco-video-ativo');
}

export function ativarFocoExercicio() {
  estado.alunoFoco = 'exercicio';
  document.body.classList.remove('aluno-foco-video', 'foco-video-ativo', 'aluno-sem-selecao', 'aluno-foco-browse');
  document.body.classList.add('aluno-foco-exercicio');
}

/* 'browse' = layout de dois painéis da Prática: uma aula foi selecionada
   na árvore, mas nada foi clicado pra tocar ainda — painel de navegação
   (breadcrumb+Texto inline+lista de Vídeo/Exercício, ver
   renderPainelBrowseAluno) no lugar do vídeo/braço. Vídeo e Exercício
   continuam entrando no ambiente de sempre (ativarFocoVideo/
   ativarFocoExercicio, disparados por selecionarBlocoAluno) — o browse
   é só a tela ANTES desse clique. */
export function ativarFocoBrowse() {
  estado.alunoFoco = 'browse';
  document.body.classList.remove('aluno-foco-video', 'foco-video-ativo', 'aluno-foco-exercicio', 'aluno-sem-selecao');
  document.body.classList.add('aluno-foco-browse');
}

/* Tela de Boas-Vindas: nada selecionado ainda na árvore do curso — nem
   Curso, nem Módulo, nem Aula. Container central com avatar + mensagem
   (ver .aluno-boas-vindas em index.html/estilo.css), tudo o mais
   (Braço/Timeline/Desempenho/Mediabar/Vídeo) escondido.
   IMPORTANTE: a classe do <body> é "aluno-sem-selecao", DIFERENTE do
   nome da div "aluno-boas-vindas" (ver index.html) de propósito — se
   fossem o mesmo nome, a regra CSS ".aluno-boas-vindas{display:none}"
   (ocultação padrão da div) bateria também no <body>, apagando a
   página inteira (bug já corrigido uma vez — não reintroduzir). */
export function ativarBoasVindas() {
  estado.alunoFoco = null;
  document.body.classList.remove('aluno-foco-video', 'aluno-foco-exercicio', 'foco-video-ativo', 'aluno-foco-browse');
  document.body.classList.add('aluno-sem-selecao');
}

/* ---------------- Modo Aluno: seleção de Curso/Módulo/Aula/Bloco ---------------- */

/* Liberação de conteúdo por aluno — MOCKUP de demonstração (ver
   cadastroDemo.js): a régua única de "quais aulas deste curso o
   visitante atual enxerga", compartilhada pela árvore
   (renderAlunoAulas) e pela sequência guiada (todosBlocosDoCurso) —
   as duas NUNCA podem divergir, senão o "Próximo" entra em aula que a
   árvore esconde. null = acesso completo (sem sessão de aluno, ou
   combinação curso+aluno sem lista de liberação). */
function alunoLogadoDemoId() {
  const sessao = sessaoAtivaDemo();
  return sessao && sessao.papel === 'aluno' ? sessao.pessoa.id : null;
}

function liberadasDoCursoPraSessao(cursoId) {
  const alunoId = alunoLogadoDemoId();
  return alunoId != null ? liberacoesDe(cursoId, alunoId) : null;
}

export function renderAlunoAulas() {
  const lista = $('aulasLista');
  if (!lista) return;
  const aulas = carregarAulas().slice().sort((a, b) => a.id - b.id);
  const modulos = carregarModulos();
  const cursos = carregarCursos().filter(c => c.status === 'publicado' && (c.instrumento || 'baixo') === estado.instrumentoAtivo);
  lista.innerHTML = '';
  if (!aulas.length) {
    lista.innerHTML = '<div class="ex-empty">Nenhuma aula disponível ainda.</div>';
  } else {
    /* Filtro de liberação por aluno (ver liberadasDoCursoPraSessao):
       aula não liberada simplesmente NÃO aparece (nunca um estado
       "bloqueada"); módulo que ficar sem nenhuma aula liberada é
       ocultado junto, e a numeração 01, 02… segue as aulas visíveis.
       Sem sessão de aluno (uso livre ou professor logado), nada muda. */
    cursos.forEach(curso => {
      let modulosDoCurso = modulos.filter(m => m.cursoId === curso.id);
      let aulasVisiveis = aulas;
      const liberadas = liberadasDoCursoPraSessao(curso.id);
      if (liberadas) {
        aulasVisiveis = aulas.filter(a => liberadas.includes(a.id));
        modulosDoCurso = modulosDoCurso.filter(m => aulasVisiveis.some(a => a.moduloId === m.id));
      }
      renderGrupoCursoAluno(lista, curso, modulosDoCurso, aulasVisiveis);
    });
    const modulosSemCurso = modulos.filter(m => !m.cursoId || !cursos.some(c => c.id === m.cursoId));
    const aulasSemModulo = aulas.filter(a => !a.moduloId || !modulos.some(m => m.id === a.moduloId));
    if (modulosSemCurso.length || aulasSemModulo.length || !cursos.length) {
      renderGrupoCursoAluno(lista, null, modulosSemCurso, aulas);
    }
  }
  atualizarStatusAulas();
}

/* Alterna o painel de conteúdo do Aluno entre "Vídeo" e "Texto" — mesmo
   container (.aluno-video-panel), só o que aparece dentro muda (ver
   body[data-bloco-tipo-aluno] em estilo.css): Vídeo mostra o player,
   Texto esconde o player e mostra o avatar + a leitura em destaque.
   Preview de Curso/Módulo (fora de um bloco específico) sempre usa o
   estilo "vídeo" — mesmo comportamento de sempre pra esses dois níveis. */
function aplicarModoConteudoAluno(tipo) {
  document.body.dataset.blocoTipoAluno = tipo;
  const titulo = $('alunoVideoPanelTitulo');
  if (titulo) titulo.textContent = tipo === 'texto' ? '📖 Texto' : '🎬 Vídeo & Orientações';
}

/* Item de bloco de INTRODUÇÃO (Curso/Módulo) na árvore do Aluno —
   mesmo visual/✔ dos blocos de aula, clique via selecionarIntroAluno.
   EXCEÇÃO consciente à regra "bloco Texto some da listagem" (que segue
   valendo pros blocos de AULA, ver renderGrupoModuloAluno): a
   introdução é a porta de entrada do fluxo, e o avanço guiado só anda
   pra FRENTE — uma abertura em Texto sem item na árvore deixaria o
   curso sem por onde começar. Por isso intro lista os dois tipos. */
function renderItemIntroAluno(lista, bloco, nivelClasse) {
  const concluido = exercicioConcluido(bloco.id);
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'aluno-ex-item checklist-bloco checklist-intro ' + nivelClasse +
    (bloco.id === estado.blocoAtivoAlunoId ? ' on' : '') +
    (concluido ? ' concluido' : '');
  item.appendChild(criarNomeSpan(bloco.nome));
  item.firstChild.title = bloco.nome;
  if (concluido) { const check = document.createElement('span'); check.className = 'aluno-ex-check'; check.textContent = '✔'; check.title = 'Concluído'; item.appendChild(check); }
  item.addEventListener('click', ev => { ev.stopPropagation(); selecionarIntroAluno(bloco.id); });
  lista.appendChild(item);
}

function renderGrupoCursoAluno(lista, curso, modulosDoCurso, todasAulas) {
  const id = curso ? curso.id : 'sem-curso';
  const expandido = cursoExpandidoAlunoId === id;
  /* Grupo (capa + card de nome) num wrapper próprio: o respiro entre
     cursos diferentes (margin-top) e a ocultação "curso expandido some
     os demais" (regras .checklist-curso-grupo em estilo.css) precisam
     mover junto o par inteiro — sem o wrapper, o respiro/ocultação
     bateria só no botão, deixando a capa órfã colada no curso errado
     quando havia capa (ver Capa do curso, ticket dedicado). */
  const grupo = document.createElement('div');
  grupo.className = 'checklist-curso-grupo';
  const aoAlternar = () => { cursoExpandidoAlunoId = expandido ? null : id; renderAlunoAulas(); };
  if (curso && curso.capa) {
    const capaEl = document.createElement('img');
    capaEl.className = 'checklist-curso-capa';
    capaEl.src = curso.capa;
    capaEl.alt = '';
    capaEl.addEventListener('click', aoAlternar);
    grupo.appendChild(capaEl);
  }
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'checklist-item checklist-curso' + (expandido ? ' on' : '');
  const nome = document.createElement('span'); nome.className = 'checklist-nome';
  nome.textContent = curso ? curso.nome : 'Sem curso';
  nome.title = curso ? curso.nome : 'Sem curso';
  item.appendChild(nome);
  item.addEventListener('click', aoAlternar);
  grupo.appendChild(item);
  lista.appendChild(grupo);
  if (!expandido) return;

  /* Introduções do CURSO — antes dos módulos, mesma posição do fluxo
     guiado (todosBlocosDoCurso); aparecem sempre que o curso está
     visível, independente da liberação parcial (que controla só
     Aulas). */
  if (curso) (curso.blocos || []).forEach(b => renderItemIntroAluno(lista, b, 'checklist-sub-item'));

  if (!modulosDoCurso.length && curso) {
    const vazio = document.createElement('div');
    vazio.className = 'ex-empty ex-empty-sub'; vazio.textContent = 'Nenhum módulo neste curso ainda.';
    lista.appendChild(vazio);
    return;
  }
  modulosDoCurso.forEach((modulo, i) => renderGrupoModuloAluno(lista, modulo, todasAulas.filter(a => a.moduloId === modulo.id), i === modulosDoCurso.length - 1));
  if (!curso) {
    const aulasSemModulo = todasAulas.filter(a => !a.moduloId || !carregarModulos().some(m => m.id === a.moduloId));
    if (aulasSemModulo.length) renderGrupoModuloAluno(lista, null, aulasSemModulo, true);
  }
}

/* Módulo (árvore da Prática): MESMA estrutura visual da árvore do
   Gestor (.arv-*, ver renderArvoreGestor em esqueletoAula.js — chevron
   independente por módulo, sem exclusão entre módulos) — só leitura,
   sem editar/excluir. Aula: clique SELECIONA pro painel de navegação
   (ativarFocoBrowse + renderPainelBrowseAluno), não entra mais direto
   no primeiro bloco — ver "O que NÃO muda" da ticket: quem entra direto
   num bloco específico é sempre selecionarBlocoAluno (avanço guiado,
   retomada de progresso), preservado à parte. */
function renderGrupoModuloAluno(lista, modulo, aulasDoGrupo, ehUltimo) {
  const id = modulo ? modulo.id : 'sem-modulo';
  const colapsado = modulosColapsadosAluno.has(id);
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'arv-item arv-modulo checklist-sub-item';
  const chevron = document.createElement('span');
  chevron.className = 'arv-chevron icone-mono' + (colapsado ? '' : ' arv-chevron-aberto');
  chevron.textContent = '▸';
  item.appendChild(chevron);
  const nome = document.createElement('span'); nome.className = 'arv-nome';
  nome.textContent = modulo ? modulo.nome : 'Sem módulo';
  item.appendChild(nome);
  item.addEventListener('click', () => {
    if (modulosColapsadosAluno.has(id)) modulosColapsadosAluno.delete(id); else modulosColapsadosAluno.add(id);
    renderAlunoAulas();
  });
  lista.appendChild(item);
  if (colapsado) return;

  if (!aulasDoGrupo.length) {
    const vazio = document.createElement('div');
    vazio.className = 'ex-empty ex-empty-sub'; vazio.textContent = 'Nenhuma aula neste módulo ainda.';
    lista.appendChild(vazio);
    return;
  }
  /* Introduções do MÓDULO — antes das aulas, e só quando o módulo tem
     >=1 aula acessível (aulasDoGrupo já chega filtrada pela liberação):
     introdução de módulo sem nenhuma aula liberada não faz sentido de
     aparecer. */
  if (modulo) (modulo.blocos || []).forEach(b => renderItemIntroAluno(lista, b, 'checklist-sub-item checklist-sub-sub-item'));
  aulasDoGrupo.forEach((aula, i) => {
    const st = statusAula(aula);
    const item2 = document.createElement('button');
    item2.type = 'button';
    /* checklist-item entra JUNTO com arv-item só pra herdar de graça as
       cores por status já existentes (.checklist-item.st-concluido
       .checklist-badge etc., gestorEstudos.js/estilo.css) — o visual de
       seleção em si (borda esquerda + fundo) é todo do arv-item/
       arv-ativo, não do checklist-item (ver estilo.css). */
    item2.className = 'arv-item arv-aula checklist-item checklist-sub-item checklist-sub-sub-item' +
      (aula.id === aulaBrowseId ? ' arv-ativo' : '') + ' st-' + st.estado;
    item2.dataset.aulaId = aula.id;
    const numero = String(i + 1).padStart(2, '0');
    const nomeAula = document.createElement('span'); nomeAula.className = 'arv-nome';
    nomeAula.textContent = `${numero}. ${aula.nome}`;
    item2.appendChild(nomeAula);
    const badge = document.createElement('span'); badge.className = 'checklist-badge arv-badge';
    badge.textContent = ROTULO_STATUS_ALUNO[st.estado];
    item2.appendChild(badge);
    item2.addEventListener('click', () => {
      aulaBrowseId = aula.id;
      estado.aulaAtivaId = aula.id;
      ativarFocoBrowse();
      renderAlunoAulas();
      renderPainelBrowseAluno();
    });
    lista.appendChild(item2);
  });
}

/* ---- Painel de navegação (layout de dois painéis, Prática): conteúdo
   da AULA destacada na árvore — breadcrumb, Textos do professor
   renderizados inline (clique expande/recolhe), Vídeo(s)/Exercício(s)
   como itens que entram no ambiente EXISTENTE ao clicar
   (selecionarBlocoAluno, intocado — braço/timeline/moldura de vídeo
   continuam exatamente como sempre). Sem nenhum botão de edição. ---- */
function renderPainelBrowseAluno() {
  const painel = $('alunoBrowsePanel');
  if (!painel) return;
  painel.innerHTML = '';
  const aula = aulaBrowseId != null ? carregarAulas().find(a => a.id === aulaBrowseId) : null;
  if (!aula) return;
  const modulo = aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;

  const cab = document.createElement('div');
  cab.className = 'gp-breadcrumb';
  const trilha = document.createElement('div');
  trilha.className = 'gp-breadcrumb-trilha';
  [modulo ? modulo.nome : 'Sem módulo', aula.nome || 'Sem nome'].forEach((p, i) => {
    if (i > 0) { const sep = document.createElement('span'); sep.className = 'gp-breadcrumb-sep'; sep.textContent = '·'; trilha.appendChild(sep); }
    const span = document.createElement('span'); span.textContent = p; trilha.appendChild(span);
  });
  cab.appendChild(trilha);
  painel.appendChild(cab);

  const blocos = aula.blocos || [];
  const lista = document.createElement('div');
  lista.className = 'gp-lista';
  blocos.forEach(bloco => {
    if (bloco.tipo === 'texto') { lista.appendChild(itemTextoBrowse(bloco)); return; }
    lista.appendChild(itemVideoExercicioBrowse(aula, bloco));
  });
  if (!blocos.length) {
    const vazio = document.createElement('p');
    vazio.className = 'esq-vazio';
    vazio.textContent = 'Esta aula ainda não tem conteúdo.';
    lista.appendChild(vazio);
  }
  painel.appendChild(lista);
}

function itemTextoBrowse(bloco) {
  const aberto = textosExpandidosAluno.has(bloco.id);
  const item = document.createElement('div');
  item.className = 'gp-item gp-item-texto';
  const cab = document.createElement('div');
  cab.className = 'gp-item-cab';
  const icone = document.createElement('span'); icone.className = 'gp-item-icone icone-mono'; icone.textContent = '📖';
  const nome = document.createElement('span'); nome.className = 'gp-item-nome'; nome.textContent = bloco.nome || 'Texto';
  cab.append(icone, nome);
  cab.addEventListener('click', () => {
    if (aberto) textosExpandidosAluno.delete(bloco.id); else textosExpandidosAluno.add(bloco.id);
    renderPainelBrowseAluno();
  });
  item.appendChild(cab);
  if (aberto) {
    const corpo = document.createElement('p');
    corpo.className = 'gp-item-expandido aluno-browse-texto-corpo';
    corpo.textContent = bloco.conteudo || '';
    item.appendChild(corpo);
  }
  return item;
}

function itemVideoExercicioBrowse(aula, bloco) {
  const concluido = exercicioConcluido(bloco.id);
  const nomeBloco = bloco.tipo === 'exercicio' ? bloco.name : bloco.nome;
  const item = document.createElement('button');
  item.type = 'button';
  item.className = `gp-item gp-item-${bloco.tipo} aluno-browse-clicavel` + (concluido ? ' concluido' : '');
  const icone = document.createElement('span'); icone.className = 'gp-item-icone icone-mono';
  icone.textContent = bloco.tipo === 'exercicio' ? '🎸' : '🎬';
  const nome = document.createElement('span'); nome.className = 'gp-item-nome'; nome.textContent = nomeBloco || '—';
  nome.title = nomeBloco || '';
  item.append(icone, nome);
  if (concluido) { const check = document.createElement('span'); check.className = 'aluno-ex-check'; check.textContent = '✔'; check.title = 'Concluído'; item.appendChild(check); }
  item.addEventListener('click', () => selecionarBlocoAluno(aula.id, bloco.id));
  return item;
}

/* Chave de persistência da posição do Aluno na sequência (aula+bloco
   ativos) — gravada a cada seleção, mas NUNCA relida no boot (a Prática
   sempre abre nas Boas-Vindas, ver inicializarModo em modo.js): o valor
   fica só como rastro/depuração de sessão, não alimenta retomada
   automática de propósito. */
const CHAVE_PROGRESSO_ALUNO = 'btp_progresso_aluno';

/* Padrões de visualização da Prática (Professor de frente + Linha do
   Tempo Moderna), aplicados a CADA abertura de exercício no Modo Aluno.
   O COMO é do controles.js (registrado no boot — precisa de
   definirVisaoBraco e do sync do seg de visões); este arquivo só
   dispara. Callback registrável em vez de import pra não criar ciclo
   biblioteca↔controles — mesmo padrão player↔treinoExercicio. */
let aplicarPadroesVisuaisPratica = null;
export function registrarPadroesVisuaisPratica(fn) { aplicarPadroesVisuaisPratica = fn; }

/* Aluno escolheu um bloco (Vídeo, Texto ou Exercício) — único ponto de
   entrada da navegação do Aluno, substitui os antigos selecionarAulaAluno
   + carregarExercicioAluno + o gate de vídeo (removido: cada bloco é
   sempre acessível direto pela árvore, sem trava — ver CLAUDE.md,
   simplicidade da experiência do aluno). Persiste a posição pra retomar
   depois de um recarregamento. Exercício abre DIRETO, pronto pra tocar
   — a antiga Tela de Preparação ("Vamos praticar!", mensagem fixa
   decorativa, sem dado funcional) foi removida. */
export function selecionarBlocoAluno(aulaId, blocoId) {
  estado.aulaAtivaId = aulaId || null;
  estado.blocoAtivoAlunoId = blocoId || null;
  gravarValor(CHAVE_PROGRESSO_ALUNO, { aulaAtivaId: estado.aulaAtivaId, blocoAtivoAlunoId: estado.blocoAtivoAlunoId });
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  const bloco = aula && (aula.blocos || []).find(b => b.id === blocoId);
  if (aula) {
    estado.metaDiariaMin = aula.metaDiariaMin || 20;
    estado.metaDiasSemana = aula.metaDiasSemana || 5;
  }
  atualizarPainelEstudos();
  if (!bloco) { ativarBoasVindas(); atualizarBotaoConcluirExercicio(); return; }
  /* Acordeões da árvore acompanham a seleção: quando o avanço guiado
     cruza fronteira de aula (Concluir & Próximo), a aula nova abre
     sozinha — antes a árvore ficava presa na aula anterior. */
  if (aula.moduloId) {
    const moduloDaAula = carregarModulos().find(m => m.id === aula.moduloId);
    if (moduloDaAula) cursoExpandidoAlunoId = moduloDaAula.cursoId || cursoExpandidoAlunoId;
    modulosColapsadosAluno.delete(aula.moduloId);
  }
  aulaBrowseId = aula.id;
  renderAlunoAulas();
  if (bloco.tipo === 'exercicio') {
    /* limpa o data-bloco-tipo-aluno da tela anterior (parabens/texto/
       video): a tela de exercício é regida pelas classes de foco, e um
       atributo ÓRFÃO deixaria os gates CSS das outras telas (botão
       "Continuar praticando" etc.) abertos sobre a mediabar do
       exercício. */
    delete document.body.dataset.blocoTipoAluno;
    if (aplicarPadroesVisuaisPratica) aplicarPadroesVisuaisPratica();
    aplicarExercicioNoEditor(bloco);
    ativarFocoExercicio();
  } else {
    exibirConteudoVideoTexto(bloco);
  }
  atualizarBotaoConcluirExercicio();
}

/* Exibição comum de bloco Vídeo/Texto — vale tanto pra bloco de AULA
   quanto pra bloco de INTRODUÇÃO de Curso/Módulo: moldura glass pro
   vídeo, balão de leitura pro texto (mesmos painéis de sempre).
   Espelha no <body> o marcador de introdução já estabelecido
   (aulaAtivaId null — ver selecionarIntroAluno) pro CSS trocar o
   avatar da tela de Texto (ver .av-texto-intro em estilo.css). */
function exibirConteudoVideoTexto(bloco) {
  document.body.classList.toggle('leitura-intro-ativa', estado.aulaAtivaId == null);
  if (bloco.tipo === 'video') {
    aplicarModoConteudoAluno('video');
    estado.exercicioAtivoId = null;
    atualizarVideoPlayer(bloco.videoUrl);
    atualizarTextoOrientacoes('');
    ativarFocoVideo();
  } else if (bloco.tipo === 'texto') {
    aplicarModoConteudoAluno('texto');
    estado.exercicioAtivoId = null;
    atualizarVideoPlayer('');
    atualizarTextoOrientacoes(bloco.conteudo);
    ativarFocoVideo();
  }
}

/* Container (Curso ou Módulo) dono de um bloco de INTRODUÇÃO — null se
   o id não pertence a nenhuma introdução. blocoId é único no app
   inteiro (Date.now()+aleatório na criação), então a busca por id não
   precisa de mais contexto. */
function containerDaIntro(blocoId) {
  const curso = carregarCursos().find(c => (c.blocos || []).some(b => b.id === blocoId));
  if (curso) return { container: 'curso', item: curso, cursoId: curso.id };
  const modulo = carregarModulos().find(m => (m.blocos || []).some(b => b.id === blocoId));
  if (modulo) return { container: 'modulo', item: modulo, cursoId: modulo.cursoId };
  return null;
}

/* Aluno escolheu um bloco de INTRODUÇÃO (Curso/Módulo — sem aulaId):
   irmã de selecionarBlocoAluno pro nível container. aulaAtivaId=null é
   a marca de "estou numa introdução" — todo o avanço guiado localiza a
   posição por blocoId (ver proximoBlocoDoCurso), então nada mais
   precisa saber de aula. Intro é sempre Texto/Vídeo: nunca passa pela
   Tela de Preparação nem mexe em meta de prática. */
export function selecionarIntroAluno(blocoId) {
  const dona = containerDaIntro(blocoId);
  const bloco = dona && (dona.item.blocos || []).find(b => b.id === blocoId);
  if (!bloco) return;
  estado.aulaAtivaId = null;
  estado.blocoAtivoAlunoId = blocoId;
  gravarValor(CHAVE_PROGRESSO_ALUNO, { aulaAtivaId: null, blocoAtivoAlunoId: blocoId });
  atualizarPainelEstudos();
  /* acordeões acompanham, como em selecionarBlocoAluno: curso aberto,
     módulo aberto se a introdução é dele, nenhuma aula expandida. */
  if (dona.cursoId != null) cursoExpandidoAlunoId = dona.cursoId;
  if (dona.container === 'modulo') modulosColapsadosAluno.delete(dona.item.id);
  aulaBrowseId = null;
  renderAlunoAulas();
  exibirConteudoVideoTexto(bloco);
  atualizarBotaoConcluirExercicio();
}

/* Tela de PARABÉNS (conclusão automática por tempo — ver
   treinoExercicio.js): passo fixo do sistema, como a Preparação —
   mensagem/avatar fixos, nunca um bloco de dados. Marca o ✔ do bloco
   (btp_concluidos, a mesma marca do antigo botão manual) e oferece
   continuar praticando (tempo a mais vira `extra` no registro) ou
   avançar pro próximo bloco (ou concluir o curso, se for o último). */
const MENSAGEM_PARABENS = 'Parabéns — você completou o tempo de prática deste exercício! 🎉\n\nSua meta de hoje neste exercício está cumprida e registrada. Quer avançar pro próximo passo da aula, ou continuar praticando este groove um pouco mais? Todo tempo a mais também conta no seu registro de treino.';

export function concluirExercicioAutomatico() {
  const blocoId = estado.blocoAtivoAlunoId;
  if (blocoId == null) return;
  marcarExercicioConcluido(blocoId);
  renderAlunoAulas();
  aplicarModoConteudoAluno('parabens');
  estado.exercicioAtivoId = null;
  atualizarVideoPlayer('');
  atualizarTextoOrientacoes(MENSAGEM_PARABENS);
  /* rótulo do botão de avanço conforme a posição no curso — mesmo
     critério do antigo botão manual (ehUltimo). */
  const btnProximo = $('parabensProximoBtn');
  if (btnProximo) {
    const ehUltimo = !proximoBlocoDoCurso(estado.aulaAtivaId, blocoId);
    btnProximo.textContent = ehUltimo ? '🏆 Concluir Curso!' : '➔ Próximo';
    btnProximo.classList.toggle('btn-finalizar-curso', ehUltimo);
  }
  ativarFocoVideo();
  atualizarBotaoConcluirExercicio();
}

/* "🔁 Continuar praticando": volta direto pro exercício — a visita
   continua a mesma, então a conclusão automática não re-dispara (ver
   treinoExercicio.js). */
export function continuarPraticando() {
  if (estado.aulaAtivaId == null || estado.blocoAtivoAlunoId == null) return;
  selecionarBlocoAluno(estado.aulaAtivaId, estado.blocoAtivoAlunoId);
}

/* "➔ Próximo" / "🏆 Concluir Curso!" da tela de Parabéns — mesmo avanço
   guiado de sempre (o ✔ já foi marcado na conclusão automática). */
export function avancarDoParabens() {
  const blocoId = estado.blocoAtivoAlunoId, aulaId = estado.aulaAtivaId;
  if (blocoId == null) return;
  const proximo = proximoBlocoDoCurso(aulaId, blocoId);
  if (!proximo) { renderAlunoAulas(); abrirModalFimDeCurso(aulaId); return; }
  selecionarPasso(proximo);
}

/* ---------------- Modo Aluno: conclusão de bloco + avanço guiado ---------------- */

export function exercicioConcluido(id) {
  return estado.exerciciosConcluidos.includes(id);
}

function marcarExercicioConcluido(id) {
  if (estado.exerciciosConcluidos.includes(id)) return;
  estado.exerciciosConcluidos = [...estado.exerciciosConcluidos, id];
  gravarValor('btp_concluidos', estado.exerciciosConcluidos);
}

/* Sequência FLAT de todos os PASSOS de um curso, na ordem Introdução do
   Curso > [Introdução do Módulo > Aula > Bloco]… (só módulos DE VERDADE
   vinculados ao curso — "Sem módulo" nunca teve "próximo módulo" pra
   buscar, mesma limitação de sempre). Passo de aula: { aulaId, blocoId }
   como sempre; passo de introdução (Texto/Vídeo de Curso/Módulo):
   { intro: {container, containerId}, blocoId }.
   Respeita a liberação parcial pela MESMA régua da árvore
   (liberadasDoCursoPraSessao): aula não liberada fica fora — o
   "Próximo" nunca entra em aula que a árvore esconde — e a introdução
   de um módulo só é elegível com >=1 aula acessível nele. Introduções
   do CURSO entram sempre (a liberação controla só Aulas). */
function todosBlocosDoCurso(cursoId) {
  const modulos = carregarModulos().filter(m => m.cursoId === cursoId);
  const aulas = carregarAulas();
  const liberadas = liberadasDoCursoPraSessao(cursoId);
  const seq = [];
  const curso = carregarCursos().find(c => c.id === cursoId);
  (curso && curso.blocos || []).forEach(b => seq.push({ intro: { container: 'curso', containerId: cursoId }, blocoId: b.id }));
  modulos.forEach(m => {
    const aulasDoModulo = aulas.filter(a => a.moduloId === m.id && (!liberadas || liberadas.includes(a.id)));
    if (!aulasDoModulo.length) return;
    (m.blocos || []).forEach(b => seq.push({ intro: { container: 'modulo', containerId: m.id }, blocoId: b.id }));
    aulasDoModulo.forEach(a => {
      (a.blocos || []).forEach(b => seq.push({ aulaId: a.id, blocoId: b.id }));
    });
  });
  return seq;
}

/* Próximo passo da sequência do curso a partir do bloco informado, ou
   null (fim do curso, ou aula "Sem módulo" — sem curso pra sequenciar).
   aulaId null = o bloco atual é uma INTRODUÇÃO (o curso vem do
   container dela); a posição na sequência é sempre achada por blocoId,
   que é único no app. */
function proximoBlocoDoCurso(aulaId, blocoId) {
  let cursoId = null;
  if (aulaId != null) {
    const aula = carregarAulas().find(a => a.id === aulaId);
    const modulo = aula && aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;
    cursoId = modulo ? modulo.cursoId : null;
  } else {
    const dona = containerDaIntro(blocoId);
    cursoId = dona ? dona.cursoId : null;
  }
  if (cursoId == null) return null;
  const seq = todosBlocosDoCurso(cursoId);
  const idx = seq.findIndex(x => x.blocoId === blocoId);
  if (idx === -1 || idx === seq.length - 1) return null;
  return seq[idx + 1];
}

/* Um passo da sequência pode ser bloco de aula ou de introdução —
   roteia pra seleção certa (único ponto que precisa distinguir). */
function selecionarPasso(passo) {
  if (passo.intro) selecionarIntroAluno(passo.blocoId);
  else selecionarBlocoAluno(passo.aulaId, passo.blocoId);
}

/* % de blocos-exercício concluídos no curso a que uma aula pertence —
   "Sem módulo"/"Sem curso" conta só a própria aula. Usado no modal de
   fim de curso. */
function progressoCurso(aulaId) {
  const aula = carregarAulas().find(a => a.id === aulaId);
  const modulo = aula && aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;
  const todasAulas = carregarAulas();
  const aulasDoCurso = modulo
    ? todasAulas.filter(a => { const m = a.moduloId ? carregarModulos().find(x => x.id === a.moduloId) : null; return m && m.cursoId === modulo.cursoId; })
    : (aula ? [aula] : []);
  let total = 0, concluidos = 0;
  aulasDoCurso.forEach(a => blocosExercicioDaAula(a).forEach(b => {
    total++;
    if (exercicioConcluido(b.id)) concluidos++;
  }));
  return total ? Math.round((concluidos / total) * 100) : 100;
}

function abrirModalFimDeCurso(aulaId) {
  const pct = progressoCurso(aulaId);
  const fill = $('finalizarCursoBarraFill'); if (fill) fill.style.width = pct + '%';
  const rotulo = $('finalizarCursoPct'); if (rotulo) rotulo.textContent = pct + '%';
  const modal = $('finalizarCursoModal');
  if (modal) modal.style.display = 'flex';
}

export function concluirExercicioEAvancar() {
  const blocoId = estado.blocoAtivoAlunoId;
  if (blocoId == null) return;
  const aulaId = estado.aulaAtivaId;
  marcarExercicioConcluido(blocoId);
  const proximo = proximoBlocoDoCurso(aulaId, blocoId);
  if (!proximo) {
    renderAlunoAulas();
    abrirModalFimDeCurso(aulaId);
    return;
  }
  selecionarPasso(proximo);
}

/* Reflete no botão do rodapé se o bloco ativo é o ÚLTIMO da sequência do
   curso (troca o rótulo pra "🏆 Concluir Curso!") — some por completo
   sem bloco selecionado. */
function atualizarBotaoConcluirExercicio() {
  const btn = $('concluirExercicioBtn');
  if (!btn) return;
  const blocoId = estado.blocoAtivoAlunoId;
  if (blocoId == null) { btn.style.display = 'none'; return; }
  const aulaAtiva = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  /* Sem aula ativa o bloco pode ser uma INTRODUÇÃO de Curso/Módulo
     (ver selecionarIntroAluno) — mesmos verbos Visto/Lido. */
  const donaIntro = aulaAtiva ? null : containerDaIntro(blocoId);
  const blocoAtivo = aulaAtiva
    ? (aulaAtiva.blocos || []).find(b => b.id === blocoId)
    : (donaIntro && (donaIntro.item.blocos || []).find(b => b.id === blocoId));
  /* EXERCÍCIO não tem mais botão manual: a conclusão é automática por
     tempo (ver treinoExercicio.js) — o avanço vive na tela de Parabéns.
     Vídeo/Texto seguem com o botão de sempre (Visto/Lido). */
  if (blocoAtivo && blocoAtivo.tipo === 'exercicio') { btn.style.display = 'none'; return; }
  btn.style.display = '';
  const ehUltimo = !proximoBlocoDoCurso(estado.aulaAtivaId, blocoId);
  const VERBO_POR_TIPO = { video: 'Visto', texto: 'Lido' };
  const verbo = VERBO_POR_TIPO[blocoAtivo && blocoAtivo.tipo] || 'Concluído';
  btn.textContent = ehUltimo ? '🏆 Concluir Curso!' : `🟢 ${verbo} — Próximo ➔`;
  btn.classList.toggle('btn-finalizar-curso', ehUltimo);
}

/* Campo "Nome da aula" sempre começa destravado. */
function resetTravaNomeAula() {
  const input = $('exAula'), btn = $('salvarNomeAulaBtn');
  if (!input || !btn) return;
  input.disabled = false;
  btn.textContent = '✓';
  btn.title = 'Confirmar e travar o nome da aula';
}

/* "✓ Salvar Nome da Aula": trava o campo (disabled) depois de confirmado
   — ou Enter no próprio campo (ver controles.js). Clicar de novo (agora
   "✎") destrava pra corrigir. */
export function travarNomeAula() {
  const input = $('exAula'), btn = $('salvarNomeAulaBtn');
  if (!input || !btn) return;
  if (input.disabled) { resetTravaNomeAula(); input.focus(); return; }
  if (!input.value.trim()) { alert('Digite um nome para a aula antes de confirmar.'); return; }
  input.disabled = true;
  btn.textContent = '✎';
  btn.title = 'Nome travado — clique para editar de novo';
}
