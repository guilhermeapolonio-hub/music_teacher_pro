/* ================= Biblioteca de Aulas =================
   Uma Aula agrupa vários exercícios (nome, nível, metas de estudo e a
   lista de exercícios com seus eventos/BPM/dica). O professor monta um
   exercício por vez no editor principal e vai "Adicionando à Aula"; ao
   clicar em "Gerar Aula" o conjunto inteiro é persistido de uma vez e
   fica disponível no Modo Aluno. A persistência passa pelo storage.js
   (nunca localStorage direto aqui). */

import { $ } from './dom.js';
import { TPB } from './modelo.js';
import { estado, emModoAluno } from './estado.js';
import { carregarAulas, salvarAulas } from './storage.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';
import { stopPlayback } from './player.js';
import { atualizarPainelEstudos } from './gestorEstudos.js';

/* Escapa texto antes de injetar via innerHTML (nomes vêm de input livre). */
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

/* Aplica um exercício (eventos/bpm/compasso/dica) no editor principal,
   migrando resolução (tpb) se necessário. Núcleo comum entre carregar
   um item do buffer da aula em construção e carregar o exercício
   escolhido pelo aluno. */
function aplicarExercicioNoEditor(ex) {
  if (estado.playing) stopPlayback();
  estado.events = JSON.parse(JSON.stringify(ex.events));
  const fator = TPB / (ex.tpb || TPB);
  if (fator !== 1) estado.events.forEach(e => { e.start *= fator; e.dur *= fator; });
  estado.beatsPerBar = ex.sig || 4;
  $('timeSig').value = estado.beatsPerBar;
  const tsAluno = $('timeSigAluno'); if (tsAluno) tsAluno.value = estado.beatsPerBar;
  $('bpm').value = ex.bpm || 80;
  $('bpm').dispatchEvent(new Event('input'));   /* sincroniza bpmVal + espelho do aluno */
  estado.cursor = estado.events.length ? Math.max(...estado.events.map(e => e.start + e.dur)) : 0;
  estado.selectedEv = null;
  estado.exercicioAtivoId = ex.id;
  estado.anotacao = ex.anotacao || '';
  const ta = $('anotacaoInput'); if (ta) ta.value = estado.anotacao;
  renderTimeline();
  atualizarPainelEstudos();
}

/* Monta um objeto de exercício a partir do que está aberto no editor
   agora. idExistente reaproveita o id (edição in-place no buffer). */
function criarExercicioDoEditor(idExistente) {
  const name = $('exName').value.trim() || ('Exercício ' + new Date().toLocaleDateString('pt-BR') + ' ' +
    new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
  return {
    id: idExistente || Date.now(),
    name,
    bpm: parseInt($('bpm').value) || 80,
    sig: estado.beatsPerBar,
    tpb: TPB,
    events: JSON.parse(JSON.stringify(estado.events)),
    anotacao: estado.anotacao || ''
  };
}

/* ---------------- Construção da aula (Modo Professor) ---------------- */

/* "➕ NOVA AULA": começa uma aula do zero — limpa nome/nível/metas, o
   buffer de exercícios já adicionados e o editor principal. */
export function iniciarNovaAula() {
  if (emModoAluno()) return;
  estado.aulaEmEdicaoId = null;
  estado.aulaExercicios = [];
  $('exAula').value = '';
  $('exName').value = '';
  $('exNivel').value = 'Iniciante';
  $('metaDiariaInput').value = 20; estado.metaDiariaMin = 20;
  $('metaSemanaInput').value = 5; estado.metaDiasSemana = 5;
  estado.events = []; estado.cursor = 0; estado.selectedEv = null;
  estado.exercicioAtivoId = null; estado.anotacao = '';
  const ta = $('anotacaoInput'); if (ta) ta.value = '';
  renderTimeline();
  renderBufferAula();
  atualizarPainelEstudos();
}

/* "➕ Adicionar Exercício à Aula": inclui o exercício atualmente aberto
   no editor na lista da aula em construção. Se o exercício já veio do
   buffer (via "Carregar"), substitui em vez de duplicar. */
export function adicionarExercicioNaAula() {
  if (emModoAluno()) return;
  if (!estado.events.length) { alert('Monte o exercício no editor antes de adicioná-lo à aula.'); return; }
  const idx = estado.exercicioAtivoId != null
    ? estado.aulaExercicios.findIndex(x => x.id === estado.exercicioAtivoId) : -1;
  const exObj = criarExercicioDoEditor(idx !== -1 ? estado.exercicioAtivoId : null);
  if (idx !== -1) estado.aulaExercicios[idx] = exObj;
  else estado.aulaExercicios.push(exObj);
  estado.exercicioAtivoId = exObj.id;
  renderBufferAula();
}

/* Recarrega um exercício do buffer de volta no editor, para ajustes. */
function carregarExercicioDoBuffer(idx) {
  const ex = estado.aulaExercicios[idx];
  if (!ex) return;
  snapshot();
  $('exName').value = ex.name;
  aplicarExercicioNoEditor(ex);
}

/* Remove um exercício do buffer da aula em construção. */
function removerExercicioDoBuffer(idx) {
  estado.aulaExercicios.splice(idx, 1);
  renderBufferAula();
}

/* Lista compacta dos exercícios já adicionados à aula em construção. */
export function renderBufferAula() {
  const list = $('aulaBufferLista');
  if (!list) return;
  const buf = estado.aulaExercicios;
  list.innerHTML = '';
  if (!buf.length) {
    list.innerHTML = '<div class="ex-empty">Nenhum exercício adicionado ainda — monte um no editor e clique em "Adicionar Exercício à Aula".</div>';
    return;
  }
  buf.forEach((ex, i) => {
    const d = document.createElement('div');
    d.className = 'buffer-row';
    const b = document.createElement('b'); b.textContent = ex.name; b.title = ex.name;
    const bpm = document.createElement('span'); bpm.className = 'buffer-bpm'; bpm.textContent = (ex.bpm || 80) + ' BPM';
    const acoes = document.createElement('span'); acoes.className = 'buffer-acoes';
    const carregar = document.createElement('button'); carregar.className = 'btn fc-mini ghost'; carregar.textContent = '✎ Carregar';
    carregar.title = 'Carregar este exercício de volta no editor para ajustar';
    carregar.addEventListener('click', () => carregarExercicioDoBuffer(i));
    const del = document.createElement('button'); del.className = 'btn fc-mini ghost'; del.textContent = '✕'; del.title = 'Remover da aula';
    del.addEventListener('click', () => removerExercicioDoBuffer(i));
    acoes.append(carregar, del);
    d.append(b, bpm, acoes);
    list.appendChild(d);
  });
}

/* "⚡ GERAR AULA": persiste a aula em construção (nova ou edição de uma
   existente) com todos os exercícios do buffer. Bloqueia com um alerta
   se a aula ainda não tem nenhum exercício. */
export function gerarAula() {
  if (emModoAluno()) return;
  if (!estado.aulaExercicios.length) {
    alert('Adicione ao menos um exercício à aula antes de gerar.');
    return;
  }
  const nome = $('exAula').value.trim() || ('Aula ' + new Date().toLocaleDateString('pt-BR'));
  const aula = {
    id: estado.aulaEmEdicaoId || Date.now(),
    nome,
    nivel: $('exNivel').value,
    metaDiariaMin: parseInt($('metaDiariaInput').value) || 20,
    metaDiasSemana: parseInt($('metaSemanaInput').value) || 5,
    exercicios: JSON.parse(JSON.stringify(estado.aulaExercicios))
  };
  const aulas = carregarAulas();
  const idx = aulas.findIndex(a => a.id === aula.id);
  if (idx !== -1) aulas[idx] = aula; else aulas.unshift(aula);
  salvarAulas(aulas);
  estado.aulaEmEdicaoId = null;
  estado.aulaExercicios = [];
  $('exAula').value = '';
  $('exName').value = '';
  renderBufferAula();
  renderAulasCriadas();
  renderAlunoAulaSelect();
  return aula.id;
}

/* ---------------- Painel "Aulas criadas" (Modo Professor) ---------------- */

/* "✏️ Editar Aula": carrega nome/nível/metas e todo o buffer de
   exercícios de uma aula já salva, para o professor ajustar e gerar
   novamente (sobrescrevendo o mesmo id). */
export function editarAula(id) {
  const aula = carregarAulas().find(a => a.id === id);
  if (!aula) return;
  estado.aulaEmEdicaoId = aula.id;
  estado.aulaExercicios = JSON.parse(JSON.stringify(aula.exercicios || []));
  $('exAula').value = aula.nome;
  $('exNivel').value = aula.nivel || 'Iniciante';
  $('metaDiariaInput').value = aula.metaDiariaMin || 20; estado.metaDiariaMin = aula.metaDiariaMin || 20;
  $('metaSemanaInput').value = aula.metaDiasSemana || 5; estado.metaDiasSemana = aula.metaDiasSemana || 5;
  $('exName').value = '';
  estado.events = []; estado.cursor = 0; estado.selectedEv = null;
  estado.exercicioAtivoId = null; estado.anotacao = '';
  const ta = $('anotacaoInput'); if (ta) ta.value = '';
  renderTimeline();
  renderBufferAula();
  atualizarPainelEstudos();
}

/* "👁️ Ver Exercícios": lista somente-leitura dos exercícios de uma
   aula já salva (sem entrar no fluxo de edição). */
export function verExercicios(id) {
  const aula = carregarAulas().find(a => a.id === id);
  if (!aula) return;
  const titulo = $('verExerciciosTitulo'); if (titulo) titulo.textContent = aula.nome;
  const list = $('verExerciciosLista');
  if (list) {
    const exs = aula.exercicios || [];
    list.innerHTML = exs.length
      ? exs.map(ex => `<div class="buffer-row"><b>${escapeHtml(ex.name)}</b><span class="buffer-bpm">${ex.bpm || 80} BPM</span><span></span></div>`).join('')
      : '<div class="ex-empty">Esta aula ainda não tem exercícios.</div>';
  }
  $('verExerciciosModal').style.display = 'flex';
}

/* "🗑️ Excluir": remove a aula salva. */
export function excluirAula(id) {
  salvarAulas(carregarAulas().filter(a => a.id !== id));
  if (estado.aulaEmEdicaoId === id) { estado.aulaEmEdicaoId = null; estado.aulaExercicios = []; renderBufferAula(); }
  if (estado.aulaAtivaId === id) {
    estado.aulaAtivaId = null; estado.exercicioAtivoId = null; estado.exercicioSelecionadoAlunoId = null;
    atualizarPainelEstudos();
  }
  renderAulasCriadas();
  renderAlunoAulaSelect();
}

/* Renderiza a lista de aulas salvas (rodapé, Modo Professor). */
export function renderAulasCriadas() {
  const list = $('aulasCriadasLista');
  if (!list) return;
  const aulas = carregarAulas();
  list.innerHTML = '';
  if (!aulas.length) {
    list.innerHTML = '<div class="ex-empty">Nenhuma aula criada ainda — monte exercícios e clique em Gerar Aula.</div>';
    return;
  }
  const head = document.createElement('div');
  head.className = 'bib-row bib-head';
  head.innerHTML = '<span>Nome da aula</span><span class="bib-nivel">Nível</span><span class="bib-bpm">Metas</span><span class="bib-sig">Exercícios</span><span></span>';
  list.appendChild(head);
  aulas.forEach(aula => {
    const d = document.createElement('div');
    d.className = 'bib-row';
    const b = document.createElement('b'); b.textContent = aula.nome; b.title = aula.nome;
    const nv = document.createElement('span'); nv.className = 'bib-nivel'; nv.textContent = aula.nivel || '—';
    const metas = document.createElement('span'); metas.className = 'bib-bpm';
    metas.textContent = `${aula.metaDiariaMin || 20}min · ${aula.metaDiasSemana || 5}d`;
    const qtd = document.createElement('span'); qtd.className = 'bib-sig'; qtd.textContent = (aula.exercicios || []).length;
    const acoes = document.createElement('span'); acoes.className = 'bib-acoes';
    const editar = document.createElement('button'); editar.className = 'btn fc-mini ghost'; editar.textContent = '✏️ Editar Aula';
    editar.addEventListener('click', () => editarAula(aula.id));
    const ver = document.createElement('button'); ver.className = 'btn fc-mini ghost'; ver.textContent = '👁️ Ver Exercícios';
    ver.addEventListener('click', () => verExercicios(aula.id));
    const del = document.createElement('button'); del.className = 'btn fc-mini ghost'; del.textContent = '🗑️';
    del.title = 'Excluir aula'; del.addEventListener('click', () => excluirAula(aula.id));
    acoes.append(editar, ver, del);
    d.append(b, nv, metas, qtd, acoes);
    list.appendChild(d);
  });
}

/* ---------------- Modo Aluno: seleção de Aula + Exercício ---------------- */

/* Identificação visual do nível ao lado do dropdown de Aula (cor por
   nível — mesma nomenclatura profissional Iniciante/Intermediário/
   Avançado, sem virar XP de jogo — ver CLAUDE.md). */
function atualizarBadgeNivel(nivel) {
  const badge = $('aulaNivelBadge');
  if (!badge) return;
  badge.textContent = nivel || '';
  const chave = nivel ? nivel.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '') : '';
  badge.className = 'aula-nivel-badge' + (chave ? ' nivel-' + chave : '');
}

/* Preenche o dropdown ("Aula"), o badge de nível e, em cascata, a lista
   de exercícios da aula ativa. */
export function renderAlunoAulaSelect() {
  const sel = $('aulaAlunoSelect');
  if (!sel) return;
  const aulas = carregarAulas();
  sel.innerHTML = '';
  const optVazio = document.createElement('option');
  optVazio.value = ''; optVazio.textContent = '— selecione a aula —';
  sel.appendChild(optVazio);
  aulas.forEach(aula => {
    const o = document.createElement('option');
    o.value = aula.id; o.textContent = aula.nome + (aula.nivel ? ' · ' + aula.nivel : '');
    sel.appendChild(o);
  });
  sel.value = estado.aulaAtivaId ? String(estado.aulaAtivaId) : '';
  const aulaAtiva = aulas.find(a => a.id === estado.aulaAtivaId);
  atualizarBadgeNivel(aulaAtiva ? aulaAtiva.nivel : '');
  renderAlunoExerciciosLista();
}

/* Lista interativa de exercícios da aula ativa — cada item troca o
   exercício ativo com 1 clique, sem precisar abrir um dropdown. */
export function renderAlunoExerciciosLista() {
  const list = $('alunoExerciciosLista');
  if (!list) return;
  list.innerHTML = '';
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  const exs = aula ? (aula.exercicios || []) : [];
  if (!exs.length) {
    list.innerHTML = '<div class="ex-empty">Selecione uma aula para ver os exercícios.</div>';
    return;
  }
  exs.forEach(ex => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'aluno-ex-item' + (ex.id === estado.exercicioSelecionadoAlunoId ? ' on' : '');
    const b = document.createElement('b'); b.textContent = ex.name; b.title = ex.name;
    const bpm = document.createElement('span'); bpm.textContent = (ex.bpm || 80) + ' BPM';
    item.append(b, bpm);
    item.addEventListener('click', () => carregarExercicioAluno(ex.id));
    list.appendChild(item);
  });
}

/* Aluno escolheu uma aula: aplica as metas dela às barras de progresso
   e recarrega o badge de nível + a lista de exercícios (sem exercício
   ativo ainda). */
export function selecionarAulaAluno(aulaId) {
  estado.aulaAtivaId = aulaId || null;
  estado.exercicioAtivoId = null;
  estado.exercicioSelecionadoAlunoId = null;
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  if (aula) {
    estado.metaDiariaMin = aula.metaDiariaMin || 20;
    estado.metaDiasSemana = aula.metaDiasSemana || 5;
  }
  atualizarBadgeNivel(aula ? aula.nivel : '');
  renderAlunoExerciciosLista();
  atualizarPainelEstudos();
}

/* Aluno escolheu um exercício dentro da aula ativa: carrega no editor
   (somente leitura no Modo Aluno) para tocar/praticar. exercicioSelecionadoAlunoId
   guarda essa escolha separado de exercicioAtivoId (que o professor pode
   zerar a qualquer momento com "Limpar"/"Nova Aula" sem afetar o aluno). */
export function carregarExercicioAluno(exId) {
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  const ex = aula && aula.exercicios.find(x => x.id === exId);
  if (!ex) return;
  aplicarExercicioNoEditor(ex);
  estado.exercicioSelecionadoAlunoId = exId;
  renderAlunoExerciciosLista();
}

/* "🗑️ Limpar Exercício": zera a timeline e o braço ativos, sem sair da
   aula selecionada (metas/lista continuam), liberando a tela para o
   aluno usar o metrônomo/tocar livremente entre exercícios. */
export function limparExercicioAluno() {
  if (estado.playing) stopPlayback();
  estado.events = []; estado.cursor = 0; estado.selectedEv = null;
  estado.exercicioAtivoId = null; estado.exercicioSelecionadoAlunoId = null;
  estado.anotacao = '';
  const ta = $('anotacaoInput'); if (ta) ta.value = '';
  renderTimeline();
  renderAlunoExerciciosLista();
  atualizarPainelEstudos();
}
