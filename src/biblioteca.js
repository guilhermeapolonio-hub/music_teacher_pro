/* ================= Biblioteca de Aulas =================
   Uma Aula agrupa uma SEQUÊNCIA DE BLOCOS — Vídeo, Texto (leitura) ou
   Exercício Prático — que o aluno percorre em ordem, um "➕" na árvore
   por vez. O professor clica num bloco da árvore e a área central troca
   pro editor daquele tipo (Braço/Timeline pro Exercício, formulário
   simples pros outros dois); cada alteração é persistida na hora, sem
   lote/rascunho — diferente do antigo fluxo de "Gerar Aula". A
   persistência passa pelo storage.js (nunca localStorage direto aqui). */

import { $ } from './dom.js';
import { TPB } from './modelo.js';
import { estado, emModoAluno } from './estado.js';
import { carregarAulas, salvarAulas, carregarModulos, salvarModulos, carregarCursos, salvarCursos, gravarValor, lerValor } from './storage.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';
import { stopPlayback } from './player.js';
import { atualizarPainelEstudos, atualizarStatusAulas } from './gestorEstudos.js';
import { mostrarTutor } from './tutor.js';
import { atualizarVideoPlayer, atualizarTextoOrientacoes } from './video.js';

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
function aplicarExercicioNoEditor(bloco) {
  if (estado.playing) stopPlayback();
  estado.labelMode = 'vazio';   /* bloco carregado: braço sempre começa em Vazio, ver CLAUDE.md/estado.js */
  estado.events = JSON.parse(JSON.stringify(bloco.events || []));
  const fator = TPB / (bloco.tpb || TPB);
  if (fator !== 1) estado.events.forEach(e => { e.start *= fator; e.dur *= fator; });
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
  estado.cursor = estado.events.length ? Math.max(...estado.events.map(e => e.start + e.dur)) : 0;
  estado.selectedEv = null;
  estado.exercicioAtivoId = bloco.id;
  estado.anotacao = bloco.anotacao || '';
  const ta = $('anotacaoInput'); if (ta) ta.value = estado.anotacao;
  const tonEl = $('exTonalidade'); if (tonEl) tonEl.value = bloco.tonalidade || '';
  const exVideoEl = $('exVideoUrlInput'); if (exVideoEl) exVideoEl.value = bloco.videoUrl || '';
  const nomeEl = $('exName'); if (nomeEl) nomeEl.value = bloco.name || bloco.nome || '';
  renderTimeline();
  atualizarPainelEstudos();
}

/* Monta um objeto de bloco-exercício a partir do que está aberto no
   editor agora. idExistente reaproveita o id (edição in-place). */
export function criarExercicioDoEditor(idExistente) {
  const name = $('exName').value.trim() || ('Exercício ' + new Date().toLocaleDateString('pt-BR') + ' ' +
    new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
  return {
    id: idExistente || Date.now(),
    tipo: 'exercicio',
    name,
    bpm: parseInt($('bpm').value) || 80,
    compassos: JSON.parse(JSON.stringify(estado.compassos)),
    anacrusia: estado.anacrusia,
    sig: estado.compassos[0].num,   /* espelho do formato antigo, pra quem ainda ler só esse campo */
    tpb: TPB,
    events: JSON.parse(JSON.stringify(estado.events)),
    anotacao: estado.anotacao || '',
    tonalidade: ($('exTonalidade').value || '').trim(),   /* só exibida no cabeçalho da exportação — ver exportar.js */
    videoUrl: ($('exVideoUrlInput').value || '').trim()   /* vídeo demonstrativo do exercício — ver video.js */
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
  else bloco = { id, tipo: 'exercicio', name: nome, bpm: 80, compassos: [{ atCompasso: 0, num: 4, den: 4 }], anacrusia: 0, sig: 4, tpb: TPB, events: [], anotacao: '', tonalidade: '', videoUrl: '' };
  aula.blocos.push(bloco);
  salvarAulas(aulas);
  estado.aulaEmEdicaoId = aulaId;
  aulaExpandidaBibId = aulaId;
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
  aula.blocos = aula.blocos.filter(b => b.id !== blocoId);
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

/* Limpa a área central (nenhum bloco selecionado) — depois de excluir o
   bloco que estava aberto, por exemplo. */
function limparEditorContextual() {
  estado.blocoEmEdicaoId = null;
  delete document.body.dataset.blocoTipo;
  estado.labelMode = 'vazio';
  estado.events = []; estado.cursor = 0; estado.selectedEv = null; estado.anotacao = '';
  renderTimeline();
  atualizarPainelEstudos();
}

/* "💾 Salvar Alterações": grava o bloco atualmente aberto no editor de
   volta na aula, no storage — chamada pelo botão fixo E automaticamente
   sempre que o professor troca de bloco na árvore (ver
   selecionarBlocoProfessor), pra nunca perder edição em andamento. */
export function salvarAlteracoesBloco() {
  if (emModoAluno()) return;
  const aulaId = estado.aulaEmEdicaoId, blocoId = estado.blocoEmEdicaoId;
  if (aulaId == null || blocoId == null) return;
  const tipo = document.body.dataset.blocoTipo;
  const aulas = carregarAulas();
  const aula = aulas.find(a => a.id === aulaId);
  if (!aula) return;
  const idx = aula.blocos.findIndex(b => b.id === blocoId);
  if (idx === -1) return;
  if (tipo === 'exercicio') {
    aula.blocos[idx] = criarExercicioDoEditor(blocoId);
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

/* ---------------- Aula (Modo Professor): upsert imediato ----------------
   Sem "Gerar Aula"/lote — a Aula em si (nome/nível/módulo/metas) é
   salva na hora, igual Curso/Módulo já eram. Blocos são geridos à parte
   (ver CRUD acima), direto na árvore. */
function iniciarNovaAulaNoModuloAtivo() {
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
    aulas.unshift({ id, nome, nivel, metaDiariaMin, metaDiasSemana, moduloId, blocos: [] });
  }
  salvarAulas(aulas);
  estado.aulaEmEdicaoId = id;
  estado.metaDiariaMin = metaDiariaMin; estado.metaDiasSemana = metaDiasSemana;
  aulaExpandidaBibId = id;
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

function excluirAula(id) {
  const aula = carregarAulas().find(a => a.id === id);
  if (!confirm(`Excluir a aula "${aula ? aula.nome : ''}" e todos os seus blocos? Essa ação não pode ser desfeita.`)) return;
  salvarAulas(carregarAulas().filter(a => a.id !== id));
  if (estado.aulaEmEdicaoId === id) { estado.aulaEmEdicaoId = null; limparEditorContextual(); }
  if (estado.aulaSelecionadaBibId === id) estado.aulaSelecionadaBibId = null;
  if (estado.aulaAtivaId === id) {
    estado.aulaAtivaId = null; estado.blocoAtivoAlunoId = null;
    atualizarPainelEstudos();
  }
  if (aulaExpandidaBibId === id) aulaExpandidaBibId = null;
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
  document.querySelectorAll('.fluxo-cartao').forEach(c => c.classList.remove('aberto'));
}

export function abrirGaveta(nivel) {
  fecharTodasGavetas();
  const g = $(GAVETA_IDS[nivel]);
  if (!g) return;
  g.style.display = 'flex';
  const cartao = document.querySelector(`.fluxo-cartao[data-fluxo-nivel="${nivel}"]`);
  if (cartao) cartao.classList.add('aberto');
}

export function fecharGaveta(nivel) {
  const g = $(GAVETA_IDS[nivel]);
  if (g) g.style.display = 'none';
  const cartao = document.querySelector(`.fluxo-cartao[data-fluxo-nivel="${nivel}"]`);
  if (cartao) cartao.classList.remove('aberto');
}

/* Clique no ➕/✏️ de um cartão: fecha se já estava aberto; senão,
   pré-carrega a gaveta com o item ATIVO daquele nível (edição) ou em
   branco (criação) e abre. */
export function alternarGaveta(nivel) {
  const g = $(GAVETA_IDS[nivel]);
  if (g && g.style.display !== 'none') { fecharGaveta(nivel); return; }
  if (nivel === 'curso') {
    carregarCursoNaGaveta();
  } else if (nivel === 'modulo') {
    const sel = $('wizModuloExistente');
    if (sel) sel.value = estado.moduloAtivoId ? String(estado.moduloAtivoId) : '';
    carregarModuloNaGaveta(sel ? sel.value : '');
  } else if (nivel === 'aula') {
    const aulaSelecionada = estado.aulaSelecionadaBibId ? carregarAulas().find(a => a.id === estado.aulaSelecionadaBibId) : null;
    if (aulaSelecionada) carregarAulaNaGaveta(aulaSelecionada);
    else iniciarNovaAulaNoModuloAtivo();
  }
  abrirGaveta(nivel);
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
  carregarCursos().forEach(c => {
    const o = document.createElement('option');
    o.value = String(c.id); o.textContent = c.nome;
    sel.appendChild(o);
  });
  if (Array.from(sel.options).some(o => o.value === atual)) sel.value = atual;
}

export function carregarCursoNaGaveta() {
  const curso = estado.cursoAtivoId != null ? carregarCursos().find(c => c.id === estado.cursoAtivoId) : null;
  $('cursoNomeInput').value = curso ? curso.nome : '';
}

/* Formulário enxuto: Curso guarda só nome + status — o conteúdo
   (texto/vídeo) agora vive nos Blocos Texto/Vídeo dentro das Aulas, sem
   duplicar essa função aqui em cima. */
function upsertCurso(status) {
  if (emModoAluno()) return;
  const nome = ($('cursoNomeInput').value || '').trim();
  if (!nome) { alert('Digite um nome para o curso.'); return; }
  const cursos = carregarCursos();
  let id = estado.cursoAtivoId;
  const existente = id != null ? cursos.find(c => c.id === id) : null;
  if (existente) {
    existente.nome = nome; existente.status = status;
  } else {
    id = Date.now();
    cursos.push({ id, nome, status });
  }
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

export function excluirCurso(id) {
  const curso = carregarCursos().find(c => c.id === id);
  if (!confirm(`Excluir o curso "${curso ? curso.nome : ''}"? Os módulos dele voltam para "Sem curso" — nada é apagado.`)) return;
  salvarCursos(carregarCursos().filter(c => c.id !== id));
  const modulos = carregarModulos();
  modulos.forEach(m => { if (m.cursoId === id) m.cursoId = null; });
  salvarModulos(modulos);
  if (estado.cursoAtivoId === id) estado.cursoAtivoId = null;
  if (cursoExpandidoBibId === id) cursoExpandidoBibId = null;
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
  if (moduloExpandidoBibId === id) moduloExpandidoBibId = null;
  if (moduloExpandidoAlunoId === id) moduloExpandidoAlunoId = null;
  renderAulasCriadas();
  renderAlunoAulas();
  popularSelectModulos();
  popularSelectModuloExistente();
  atualizarCartoesFluxo();
}

/* ---------------- Painel "Aulas" do Professor (sidebar) ---------------- */

let aulaExpandidaBibId = null;
let moduloExpandidoBibId = null;
let moduloExpandidoAlunoId = null;
let cursoExpandidoBibId = null;
let cursoExpandidoAlunoId = null;
let aulaExpandidaAlunoId = null;

let arrastandoModuloId = null;
let arrastandoAulaId = null;

/* Reordena SÓ dentro de um grupo de irmãos (mesmo pai) de um array
   plano salvo no storage (módulos de um curso, aulas de um módulo).
   idsDoGrupo = ids na ordem de EXIBIÇÃO atual daquele grupo; move
   idArrastado pra posição de idAlvo, preservando a posição relativa de
   tudo que está FORA do grupo (outros módulos/outras aulas). */
function reordenarDentroDoGrupo(arrayCompleto, idsDoGrupo, idArrastado, idAlvo) {
  const novaOrdemGrupo = idsDoGrupo.slice();
  const idxArrastado = novaOrdemGrupo.indexOf(idArrastado);
  const idxAlvo = novaOrdemGrupo.indexOf(idAlvo);
  if (idxArrastado === -1 || idxAlvo === -1 || idxArrastado === idxAlvo) return arrayCompleto;
  const [item] = novaOrdemGrupo.splice(idxArrastado, 1);
  novaOrdemGrupo.splice(idxAlvo, 0, item);
  const porId = new Map(arrayCompleto.map(x => [x.id, x]));
  let ptr = 0;
  return arrayCompleto.map(x => (idsDoGrupo.includes(x.id) ? porId.get(novaOrdemGrupo[ptr++]) : x));
}

/* Ícones de atalho ✏️ Editar / 🗑️ Excluir, visíveis só no hover do
   próprio nó — stopPropagation pra clicar no ícone não expandir/
   selecionar o nó por baixo. onEditar/onExcluir omitidos = ícone
   correspondente não aparece nesse nó. extras = botões adicionais (ex.:
   ➕/⬆️/⬇️ dos blocos), inseridos ANTES de editar/excluir. */
function iconesHoverBib(item, { onEditar, onExcluir, extras } = {}) {
  const wrap = document.createElement('span');
  wrap.className = 'checklist-hover-acoes';
  (extras || []).forEach(({ icone, titulo, onClick }) => {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'checklist-hover-btn'; btn.textContent = icone; btn.title = titulo;
    btn.addEventListener('click', ev => { ev.stopPropagation(); onClick(); });
    wrap.appendChild(btn);
  });
  if (onEditar) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'checklist-hover-btn'; btn.textContent = '✏️'; btn.title = 'Editar';
    btn.addEventListener('click', ev => { ev.stopPropagation(); onEditar(); });
    wrap.appendChild(btn);
  }
  if (onExcluir) {
    const btn = document.createElement('button');
    btn.type = 'button'; btn.className = 'checklist-hover-btn'; btn.textContent = '🗑️'; btn.title = 'Excluir';
    btn.addEventListener('click', ev => { ev.stopPropagation(); onExcluir(); });
    wrap.appendChild(btn);
  }
  item.appendChild(wrap);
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

/* Rótulo por tipo de bloco pro title="" de acessibilidade (ver
   CLAUDE.md: verde de bloco Exercício é #22c55e, o verde de "sucesso"
   já usado no resto do app, NUNCA o --neon reservado à nota/posição
   ativa do braço). */
const BLOCO_ROTULO_TIPO = { video: 'Vídeo', texto: 'Texto', exercicio: 'Exercício' };

export function renderAulasCriadas() {
  const list = $('profAulasLista');
  const contagem = $('profAulasContagem');
  if (!list) return;
  const aulas = carregarAulas();
  const modulos = carregarModulos();
  const cursos = carregarCursos();
  if (contagem) contagem.textContent = String(aulas.length);
  list.innerHTML = '';
  list.appendChild(botaoNovoCursoBib());
  if (!aulas.length && !modulos.length && !cursos.length) {
    const vazio = document.createElement('div');
    vazio.className = 'ex-empty';
    vazio.textContent = 'Nada criado ainda — clique em "➕ Novo Curso" acima pra começar.';
    list.appendChild(vazio);
    return;
  }
  cursos.forEach(curso => renderGrupoCursoBib(list, curso, modulos.filter(m => m.cursoId === curso.id), aulas));
  const modulosSemCurso = modulos.filter(m => !m.cursoId || !cursos.some(c => c.id === m.cursoId));
  const aulasSemModulo = aulas.filter(a => !a.moduloId || !modulos.some(m => m.id === a.moduloId));
  if (modulosSemCurso.length || aulasSemModulo.length || !cursos.length) {
    renderGrupoCursoBib(list, null, modulosSemCurso, aulas);
  }
}

function botaoNovoCursoBib() {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'checklist-item checklist-novo-curso';
  btn.textContent = '➕ Novo Curso';
  btn.addEventListener('click', () => {
    estado.cursoAtivoId = null;
    atualizarCartoesFluxo();
    carregarCursoNaGaveta();
    abrirGaveta('curso');
  });
  return btn;
}

function renderGrupoCursoBib(list, curso, modulosDoCurso, todasAulas) {
  const id = curso ? curso.id : 'sem-curso';
  const expandido = cursoExpandidoBibId === id;
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'checklist-item checklist-curso' + (expandido ? ' on' : '');
  const nome = document.createElement('span'); nome.className = 'checklist-nome';
  nome.textContent = curso ? curso.nome : 'Sem curso';
  nome.title = curso ? curso.nome : 'Sem curso';
  item.appendChild(nome);
  item.addEventListener('click', () => {
    cursoExpandidoBibId = expandido ? null : id;
    moduloExpandidoBibId = null; aulaExpandidaBibId = null;
    if (curso) { estado.cursoAtivoId = curso.id; atualizarCartoesFluxo(); }
    renderAulasCriadas();
  });
  if (curso) {
    iconesHoverBib(item, {
      onEditar: () => {
        estado.cursoAtivoId = curso.id;
        atualizarCartoesFluxo();
        carregarCursoNaGaveta();
        abrirGaveta('curso');
      },
      onExcluir: () => excluirCurso(curso.id)
    });
  }
  list.appendChild(item);
  if (!expandido) return;

  if (!modulosDoCurso.length && curso) {
    const vazio = document.createElement('div');
    vazio.className = 'ex-empty ex-empty-sub'; vazio.textContent = 'Nenhum módulo neste curso ainda.';
    list.appendChild(vazio);
    return;
  }
  const idsModulosDoCurso = modulosDoCurso.map(m => m.id);
  modulosDoCurso.forEach((modulo, i) => renderGrupoModuloBib(list, modulo, todasAulas.filter(a => a.moduloId === modulo.id), i === modulosDoCurso.length - 1, idsModulosDoCurso));

  if (!curso) {
    const aulasSemModulo = todasAulas.filter(a => !a.moduloId || !carregarModulos().some(m => m.id === a.moduloId));
    if (aulasSemModulo.length) renderGrupoModuloBib(list, null, aulasSemModulo, true);
  }
}

function renderGrupoModuloBib(list, modulo, aulasDoGrupo, ehUltimo, idsModulosDoCurso) {
  const id = modulo ? modulo.id : 'sem-modulo';
  const expandido = moduloExpandidoBibId === id;
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'checklist-item checklist-modulo checklist-sub-item' + (expandido ? ' on' : '');
  if (modulo) {
    item.draggable = true;
    const alca = document.createElement('span'); alca.className = 'drag-handle'; alca.textContent = '⠿';
    alca.title = 'Arraste para reordenar entre módulos do mesmo curso';
    item.appendChild(alca);
  }
  item.appendChild(criarNomeSpan(modulo ? modulo.nome : 'Sem módulo'));
  item.addEventListener('click', () => {
    moduloExpandidoBibId = expandido ? null : id;
    aulaExpandidaBibId = null;
    if (modulo) {
      estado.moduloAtivoId = modulo.id;
      estado.cursoAtivoId = modulo.cursoId || null;
      atualizarCartoesFluxo();
    }
    renderAulasCriadas();
  });
  if (modulo) {
    iconesHoverBib(item, {
      onEditar: () => {
        estado.moduloAtivoId = modulo.id;
        estado.cursoAtivoId = modulo.cursoId || null;
        atualizarCartoesFluxo();
        const sel = $('wizModuloExistente'); if (sel) sel.value = String(modulo.id);
        carregarModuloNaGaveta(String(modulo.id));
        abrirGaveta('modulo');
      },
      onExcluir: () => excluirModulo(modulo.id)
    });
    item.addEventListener('dragstart', ev => { ev.stopPropagation(); arrastandoModuloId = modulo.id; item.classList.add('arrastando'); });
    item.addEventListener('dragend', () => { item.classList.remove('arrastando'); arrastandoModuloId = null; });
    item.addEventListener('dragover', ev => { ev.preventDefault(); ev.stopPropagation(); item.classList.add('drag-over'); });
    item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
    item.addEventListener('drop', ev => {
      ev.preventDefault(); ev.stopPropagation();
      item.classList.remove('drag-over');
      if (arrastandoModuloId === null || arrastandoModuloId === modulo.id) return;
      const reordenados = reordenarDentroDoGrupo(carregarModulos(), idsModulosDoCurso, arrastandoModuloId, modulo.id);
      salvarModulos(reordenados);
      renderAulasCriadas();
    });
  }
  list.appendChild(item);
  if (!expandido) return;

  if (!aulasDoGrupo.length) {
    const vazio = document.createElement('div');
    vazio.className = 'ex-empty ex-empty-sub'; vazio.textContent = 'Nenhuma aula neste módulo ainda.';
    list.appendChild(vazio);
    return;
  }
  aulasDoGrupo.forEach((aula, i) => renderAulaItemBib(list, aula, i === aulasDoGrupo.length - 1));
}

/* Nível 2 (aula) + Nível 3 (blocos Vídeo/Texto/Exercício, na ordem em
   que estão em aula.blocos). Clicar no nome da aula expande + seleciona
   como ATIVA (atualiza o cartão superior). "➕" no hover da própria aula
   abre o popover de escolha de tipo (ver abrirPopoverTipoBloco); cada
   bloco tem ✏️ Renomear/🗑️ Excluir/⬆️/⬇️ no próprio hover, e clicar nele
   abre o editor contextual (ver selecionarBlocoProfessor). */
function renderAulaItemBib(list, aula, ehUltimo) {
  const expandida = aula.id === aulaExpandidaBibId;
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'checklist-item checklist-aula checklist-sub-item checklist-sub-sub-item' + (expandida ? ' on' : '');
  item.appendChild(criarNomeSpan(aula.nome));
  item.addEventListener('click', () => {
    aulaExpandidaBibId = expandida ? null : aula.id;
    estado.aulaSelecionadaBibId = aula.id;
    estado.moduloAtivoId = aula.moduloId || null;
    const moduloDaAula = aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;
    estado.cursoAtivoId = moduloDaAula ? (moduloDaAula.cursoId || null) : null;
    atualizarCartoesFluxo();
    renderAulasCriadas();
  });
  iconesHoverBib(item, {
    extras: [{ icone: '➕', titulo: 'Adicionar bloco (Vídeo/Texto/Exercício)', onClick: () => abrirPopoverTipoBloco(item, aula.id) }],
    onEditar: () => editarAula(aula.id),
    onExcluir: () => excluirAula(aula.id)
  });
  list.appendChild(item);
  if (!expandida) return;

  const blocos = aula.blocos || [];
  if (!blocos.length) {
    const vazio = document.createElement('div');
    vazio.className = 'ex-empty ex-empty-sub'; vazio.textContent = 'Nenhum bloco nesta aula ainda — clique em "➕" acima pra começar.';
    list.appendChild(vazio);
    return;
  }
  blocos.forEach((bloco, i) => {
    const selecionado = bloco.id === estado.blocoEmEdicaoId;
    const nomeBloco = bloco.tipo === 'exercicio' ? bloco.name : bloco.nome;
    const blocoItem = document.createElement('button');
    blocoItem.type = 'button';
    blocoItem.className = `checklist-item checklist-bloco checklist-bloco-${bloco.tipo} checklist-sub-sub-item` + (selecionado ? ' on' : '');
    blocoItem.appendChild(criarNomeSpan(nomeBloco));
    blocoItem.firstChild.title = `${BLOCO_ROTULO_TIPO[bloco.tipo]}: ${nomeBloco}`;
    blocoItem.addEventListener('click', () => selecionarBlocoProfessor(aula.id, bloco.id));
    iconesHoverBib(blocoItem, {
      extras: [
        { icone: '⬆️', titulo: 'Mover para cima', onClick: () => moverBloco(aula.id, bloco.id, -1) },
        { icone: '⬇️', titulo: 'Mover para baixo', onClick: () => moverBloco(aula.id, bloco.id, 1) }
      ],
      onEditar: () => renomearBloco(aula.id, bloco.id),
      onExcluir: () => excluirBloco(aula.id, bloco.id)
    });
    list.appendChild(blocoItem);
  });
}

/* ---------------- Modo Aluno: alternância de layout (Foco de exibição) ----------------
   'video' = conteúdo em destaque (bloco Vídeo ou Texto), Braço/Notação
   recolhidos; 'exercicio' = Braço/Tablatura ocupando quase toda a tela.
   Só classes no <body> — o CSS (ver body.aluno-foco-* em estilo.css)
   faz todo o resto do trabalho. */
export function ativarFocoVideo() {
  estado.alunoFoco = 'video';
  document.body.classList.remove('aluno-foco-exercicio', 'aluno-sem-selecao');
  document.body.classList.add('aluno-foco-video', 'foco-video-ativo');
}

export function ativarFocoExercicio() {
  estado.alunoFoco = 'exercicio';
  document.body.classList.remove('aluno-foco-video', 'foco-video-ativo', 'aluno-sem-selecao');
  document.body.classList.add('aluno-foco-exercicio');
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
  document.body.classList.remove('aluno-foco-video', 'aluno-foco-exercicio', 'foco-video-ativo');
  document.body.classList.add('aluno-sem-selecao');
}

/* ---------------- Modo Aluno: seleção de Curso/Módulo/Aula/Bloco ---------------- */

export function renderAlunoAulas() {
  const lista = $('aulasLista');
  if (!lista) return;
  const aulas = carregarAulas().slice().sort((a, b) => a.id - b.id);
  const modulos = carregarModulos();
  const cursos = carregarCursos().filter(c => c.status === 'publicado');
  lista.innerHTML = '';
  if (!aulas.length) {
    lista.innerHTML = '<div class="ex-empty">Nenhuma aula disponível ainda.</div>';
  } else {
    cursos.forEach(curso => renderGrupoCursoAluno(lista, curso, modulos.filter(m => m.cursoId === curso.id), aulas));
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

function renderGrupoCursoAluno(lista, curso, modulosDoCurso, todasAulas) {
  const id = curso ? curso.id : 'sem-curso';
  const expandido = cursoExpandidoAlunoId === id;
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'checklist-item checklist-curso' + (expandido ? ' on' : '');
  const nome = document.createElement('span'); nome.className = 'checklist-nome';
  nome.textContent = curso ? curso.nome : 'Sem curso';
  nome.title = curso ? curso.nome : 'Sem curso';
  item.appendChild(nome);
  item.addEventListener('click', () => {
    cursoExpandidoAlunoId = expandido ? null : id;
    renderAlunoAulas();
  });
  lista.appendChild(item);
  if (!expandido) return;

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

function renderGrupoModuloAluno(lista, modulo, aulasDoGrupo, ehUltimo) {
  const id = modulo ? modulo.id : 'sem-modulo';
  const expandido = moduloExpandidoAlunoId === id;
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'checklist-item checklist-modulo checklist-sub-item' + (expandido ? ' on' : '');
  item.appendChild(criarNomeSpan(modulo ? modulo.nome : 'Sem módulo'));
  item.addEventListener('click', () => {
    moduloExpandidoAlunoId = expandido ? null : id;
    renderAlunoAulas();
  });
  lista.appendChild(item);
  if (!expandido) return;

  if (!aulasDoGrupo.length) {
    const vazio = document.createElement('div');
    vazio.className = 'ex-empty ex-empty-sub'; vazio.textContent = 'Nenhuma aula neste módulo ainda.';
    lista.appendChild(vazio);
    return;
  }
  aulasDoGrupo.forEach((aula, i) => {
    const expandidaAula = aula.id === aulaExpandidaAlunoId;
    const item2 = document.createElement('button');
    item2.type = 'button';
    item2.className = 'checklist-item checklist-aula checklist-sub-item checklist-sub-sub-item' +
      (aula.id === estado.aulaAtivaId ? ' on' : '');
    item2.dataset.aulaId = aula.id;
    const box = document.createElement('span'); box.className = 'checklist-box'; box.textContent = '☐';
    const numero = String(i + 1).padStart(2, '0');
    item2.appendChild(criarNomeSpan(`${numero}. ${aula.nome}`));
    item2.insertBefore(box, item2.firstChild);
    const badge = document.createElement('span'); badge.className = 'checklist-badge';
    item2.appendChild(badge);
    item2.addEventListener('click', () => {
      aulaExpandidaAlunoId = expandidaAula ? null : aula.id;
      const primeiro = (aula.blocos || [])[0];
      if (primeiro) selecionarBlocoAluno(aula.id, primeiro.id);
      else { estado.aulaAtivaId = aula.id; ativarBoasVindas(); renderAlunoAulas(); }
    });
    lista.appendChild(item2);
    if (!expandidaAula) return;

    const blocos = aula.blocos || [];
    if (!blocos.length) {
      const vazio = document.createElement('div');
      vazio.className = 'ex-empty ex-empty-sub'; vazio.textContent = 'Nenhum bloco nesta aula ainda.';
      lista.appendChild(vazio);
      return;
    }
    blocos.forEach((bloco, j) => {
      const concluido = exercicioConcluido(bloco.id);
      const nomeBloco = bloco.tipo === 'exercicio' ? bloco.name : bloco.nome;
      const blocoItem = document.createElement('button');
      blocoItem.type = 'button';
      blocoItem.className = `aluno-ex-item checklist-bloco checklist-bloco-${bloco.tipo} checklist-sub-sub-item checklist-sub-sub-sub-item` +
        (bloco.id === estado.blocoAtivoAlunoId ? ' on' : '') +
        (concluido ? ' concluido' : '');
      blocoItem.appendChild(criarNomeSpan(nomeBloco));
      blocoItem.firstChild.title = nomeBloco;
      if (concluido) { const check = document.createElement('span'); check.className = 'aluno-ex-check'; check.textContent = '✔'; check.title = 'Concluído'; blocoItem.appendChild(check); }
      blocoItem.addEventListener('click', ev => { ev.stopPropagation(); selecionarBlocoAluno(aula.id, bloco.id); });
      lista.appendChild(blocoItem);
    });
  });
}

/* Chave de persistência da posição do Aluno na sequência (aula+bloco
   ativos) — pra retomar de onde parou num recarregamento (ver
   restaurarProgressoAluno, chamada em modo.js/entrarModoAluno). */
const CHAVE_PROGRESSO_ALUNO = 'btp_progresso_aluno';

export function restaurarProgressoAluno() {
  return lerValor(CHAVE_PROGRESSO_ALUNO, null);
}

/* Aluno escolheu um bloco (Vídeo, Texto ou Exercício) — único ponto de
   entrada da navegação do Aluno, substitui os antigos selecionarAulaAluno
   + carregarExercicioAluno + o gate de vídeo (removido: cada bloco é
   sempre acessível direto pela árvore, sem trava — ver CLAUDE.md,
   simplicidade da experiência do aluno). Persiste a posição pra retomar
   depois de um recarregamento. */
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
    moduloExpandidoAlunoId = aula.moduloId;
  }
  aulaExpandidaAlunoId = aula.id;
  renderAlunoAulas();
  if (bloco.tipo === 'exercicio') {
    aplicarExercicioNoEditor(bloco);
    mostrarTutor(bloco);   /* Beiss Teacher: balão com a dica do bloco, zoom só na primeira vez na sessão */
    ativarFocoExercicio();
  } else if (bloco.tipo === 'video') {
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
  atualizarBotaoConcluirExercicio();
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

/* Sequência FLAT de todos os blocos de um curso, na ordem Módulo > Aula
   > Bloco (só módulos DE VERDADE vinculados ao curso — "Sem módulo"
   nunca teve "próximo módulo" pra buscar, mesma limitação de sempre). */
function todosBlocosDoCurso(cursoId) {
  const modulos = carregarModulos().filter(m => m.cursoId === cursoId);
  const aulas = carregarAulas();
  const seq = [];
  modulos.forEach(m => {
    aulas.filter(a => a.moduloId === m.id).forEach(a => {
      (a.blocos || []).forEach(b => seq.push({ aulaId: a.id, blocoId: b.id }));
    });
  });
  return seq;
}

/* Próximo bloco da sequência do curso a partir do bloco informado, ou
   null (fim do curso, ou aula "Sem módulo" — sem curso pra sequenciar). */
function proximoBlocoDoCurso(aulaId, blocoId) {
  const aula = carregarAulas().find(a => a.id === aulaId);
  const modulo = aula && aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;
  if (!modulo) return null;
  const seq = todosBlocosDoCurso(modulo.cursoId);
  const idx = seq.findIndex(x => x.aulaId === aulaId && x.blocoId === blocoId);
  if (idx === -1 || idx === seq.length - 1) return null;
  return seq[idx + 1];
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
  selecionarBlocoAluno(proximo.aulaId, proximo.blocoId);
}

/* Reflete no botão do rodapé se o bloco ativo é o ÚLTIMO da sequência do
   curso (troca o rótulo pra "🏆 Concluir Curso!") — some por completo
   sem bloco selecionado. */
function atualizarBotaoConcluirExercicio() {
  const btn = $('concluirExercicioBtn');
  if (!btn) return;
  const blocoId = estado.blocoAtivoAlunoId;
  if (blocoId == null) { btn.style.display = 'none'; return; }
  btn.style.display = '';
  const ehUltimo = !proximoBlocoDoCurso(estado.aulaAtivaId, blocoId);
  /* Rótulo pelo TIPO do bloco ativo — a marca de conclusão é a mesma
     (btp_concluidos, tipo-agnóstica), só o verbo muda: vídeo se marca
     como Visto, texto como Lido, exercício como Praticado. */
  const aulaAtiva = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  const blocoAtivo = aulaAtiva && (aulaAtiva.blocos || []).find(b => b.id === blocoId);
  const VERBO_POR_TIPO = { video: 'Visto', texto: 'Lido', exercicio: 'Praticado' };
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
