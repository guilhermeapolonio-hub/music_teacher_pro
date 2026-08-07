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
import { atualizarPainelEstudos, atualizarStatusAulas } from './gestorEstudos.js';
import { mostrarTutor } from './tutor.js';

/* Aplica um exercício (eventos/bpm/compasso/dica) no editor principal,
   migrando resolução (tpb) se necessário. Núcleo comum entre carregar
   um item do buffer da aula em construção e carregar o exercício
   escolhido pelo aluno. */
function aplicarExercicioNoEditor(ex) {
  if (estado.playing) stopPlayback();
  estado.events = JSON.parse(JSON.stringify(ex.events));
  const fator = TPB / (ex.tpb || TPB);
  if (fator !== 1) estado.events.forEach(e => { e.start *= fator; e.dur *= fator; });
  /* migração: aulas salvas antes da separação técnica/dedo guardavam o
     ataque (S/Pop/PM) dentro de rh — move pra tec, deixando rh livre
     pro dedo da mão direita (ver CLAUDE.md, modelo de dados). */
  estado.events.forEach(e => {
    if (!e.tec && (e.rh === 'S' || e.rh === 'Pop' || e.rh === 'PM')) { e.tec = e.rh; e.rh = ''; }
  });
  /* migração: aulas salvas antes dos compassos por trecho guardavam só
     um numerador (sig, denominador /4 fixo) — sintetiza a lista esparsa
     nova a partir dele; aula já no formato novo carrega direto. */
  estado.compassos = (ex.compassos && ex.compassos.length)
    ? JSON.parse(JSON.stringify(ex.compassos))
    : [{ atCompasso: 0, num: ex.sig || 4, den: 4 }];
  estado.anacrusia = ex.anacrusia || 0;
  const sigTexto = estado.compassos[0].num + '/' + estado.compassos[0].den;
  $('timeSig').value = sigTexto;
  const anEl = $('anacruseSelect'); if (anEl) anEl.value = String(estado.anacrusia);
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
    compassos: JSON.parse(JSON.stringify(estado.compassos)),
    anacrusia: estado.anacrusia,
    sig: estado.compassos[0].num,   /* espelho do formato antigo, pra quem ainda ler só esse campo */
    tpb: TPB,
    events: JSON.parse(JSON.stringify(estado.events)),
    anotacao: estado.anotacao || ''
  };
}

/* ---------------- Construção da aula (Modo Professor) ---------------- */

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
  atualizarBotaoAdicionar();
}

/* Recarrega um exercício do buffer de volta no editor, para ajustes. */
function carregarExercicioDoBuffer(idx) {
  const ex = estado.aulaExercicios[idx];
  if (!ex) return;
  snapshot();
  $('exName').value = ex.name;
  aplicarExercicioNoEditor(ex);
  atualizarBotaoAdicionar();
}

/* Reflete no botão principal se o exercício carregado agora já existe
   no buffer da aula em construção: nesse caso "Adicionar" viraria
   duplicata, então o botão troca para "Salvar Alterações" (mesmo botão,
   mesma ação — adicionarExercicioNaAula já atualiza in-place por id) e
   aparece "Cancelar Edição" para descartar a escolha sem sair da aula. */
export function atualizarBotaoAdicionar() {
  const btn = $('adicionarExercicioAulaBtn');
  if (!btn) return;
  const editandoExistente = estado.exercicioAtivoId != null &&
    estado.aulaExercicios.some(x => x.id === estado.exercicioAtivoId);
  btn.textContent = editandoExistente ? '💾 Salvar Alterações do Exercício' : '➕ Adicionar Exercício à Aula';
  const cancelarBtn = $('cancelarEdicaoExercicioBtn');
  if (cancelarBtn) cancelarBtn.style.display = editandoExistente ? 'inline-flex' : 'none';
}

/* "❌ Cancelar Edição": descarta a escolha do exercício atual (volta o
   editor pra um exercício em branco), sem afetar o restante da aula em
   construção (nome/nível/metas/demais exercícios do buffer). */
export function cancelarEdicaoExercicio() {
  if (emModoAluno()) return;
  if (estado.playing) stopPlayback();
  estado.exercicioAtivoId = null;
  estado.events = []; estado.cursor = 0; estado.selectedEv = null;
  estado.anotacao = '';
  $('exName').value = '';
  const ta = $('anotacaoInput'); if (ta) ta.value = '';
  renderTimeline();
  atualizarPainelEstudos();
  atualizarBotaoAdicionar();
}

/* Expande a sanfona "Nova Aula" da sidebar (reaproveita o clique real
   no cabeçalho — mesma lógica de abrir-um-fechar-os-outros já ligada
   em controles.js, sem duplicar comportamento). */
function abrirAcordeaoNovaAula() {
  const item = document.querySelector('.acc-item[data-acc="novaAula"]');
  if (item && !item.classList.contains('aberto')) item.querySelector('.acc-cabecalho').click();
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
  renderAlunoAulas();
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
  atualizarBotaoAdicionar();
}

/* "👁️ Ver Exercícios": lista os exercícios de uma aula já salva, com
   ações rápidas por item — Carregar/Tocar (audição direta), Editar
   (fluxo completo de edição), Duplicar e Excluir. */
export function verExercicios(id) {
  const aula = carregarAulas().find(a => a.id === id);
  if (!aula) return;
  const titulo = $('verExerciciosTitulo'); if (titulo) titulo.textContent = aula.nome;
  const list = $('verExerciciosLista');
  if (list) {
    list.innerHTML = '';
    const exs = aula.exercicios || [];
    if (!exs.length) {
      list.innerHTML = '<div class="ex-empty">Esta aula ainda não tem exercícios.</div>';
    } else {
      exs.forEach(ex => {
        const d = document.createElement('div');
        d.className = 'buffer-row';
        const b = document.createElement('b'); b.textContent = ex.name; b.title = ex.name;
        const bpm = document.createElement('span'); bpm.className = 'buffer-bpm'; bpm.textContent = (ex.bpm || 80) + ' BPM';
        const acoes = document.createElement('span'); acoes.className = 'buffer-acoes';
        const tocar = document.createElement('button'); tocar.className = 'btn fc-mini ghost'; tocar.textContent = '▶️ Carregar';
        tocar.title = 'Carrega este exercício na Timeline e no Braço para ouvir';
        tocar.addEventListener('click', () => carregarExercicioParaTeste(id, ex.id));
        const editar = document.createElement('button'); editar.className = 'btn fc-mini ghost'; editar.textContent = '✏️ Editar';
        editar.title = 'Edita nome, notas, BPM, compasso e dica deste exercício';
        editar.addEventListener('click', () => editarExercicioDaAula(id, ex.id));
        const duplicar = document.createElement('button'); duplicar.className = 'btn fc-mini ghost'; duplicar.textContent = '📋 Duplicar';
        duplicar.title = 'Clona este exercício dentro da mesma aula';
        duplicar.addEventListener('click', () => duplicarExercicioDaAula(id, ex.id));
        const excluir = document.createElement('button'); excluir.className = 'btn fc-mini ghost'; excluir.textContent = '🗑️';
        excluir.title = 'Excluir este exercício da aula';
        excluir.addEventListener('click', () => excluirExercicioDaAula(id, ex.id));
        acoes.append(tocar, editar, duplicar, excluir);
        d.append(b, bpm, acoes);
        list.appendChild(d);
      });
    }
  }
  $('verExerciciosModal').style.display = 'flex';
}

/* "▶️ Carregar": carrega notas/bpm/compasso/dica no editor para
   audição direta (Timeline + Braço), sem entrar no fluxo de edição da
   aula inteira nem tocar no buffer de exercícios em construção. */
export function carregarExercicioParaTeste(aulaId, exId) {
  if (emModoAluno()) return;
  const aula = carregarAulas().find(a => a.id === aulaId);
  const ex = aula && aula.exercicios.find(x => x.id === exId);
  if (!ex) return;
  snapshot();
  $('verExerciciosModal').style.display = 'none';
  aplicarExercicioNoEditor(ex);
  atualizarBotaoAdicionar();
}

/* "✏️ Editar": fluxo completo de edição de um único exercício —
   fecha o modal, entra no modo de edição da aula (mesmo mecanismo de
   "Editar Aula"), carrega as notas/bpm/compasso/dica desse exercício
   específico no editor e abre a sanfona "Nova Aula" pra revelar o
   formulário. estado.exercicioAtivoId (já setado por
   carregarExercicioDoBuffer) é a chave que faz "Adicionar Exercício à
   Aula" atualizar em vez de duplicar. */
export function editarExercicioDaAula(aulaId, exId) {
  if (emModoAluno()) return;
  $('verExerciciosModal').style.display = 'none';
  editarAula(aulaId);
  const idx = estado.aulaExercicios.findIndex(x => x.id === exId);
  if (idx === -1) return;
  carregarExercicioDoBuffer(idx);
  abrirAcordeaoNovaAula();
}

/* "📋 Duplicar": clona o exercício dentro da mesma aula (novo id, nome
   com sufixo "(cópia)"), persistindo direto na aula salva; se essa
   mesma aula já estiver aberta no buffer de edição, replica a cópia lá
   também, pra "Gerar Aula" não sobrescrever e perder a duplicata. */
export function duplicarExercicioDaAula(aulaId, exId) {
  if (emModoAluno()) return;
  const aulas = carregarAulas();
  const aula = aulas.find(a => a.id === aulaId);
  const ex = aula && aula.exercicios.find(x => x.id === exId);
  if (!ex) return;
  const copia = JSON.parse(JSON.stringify(ex));
  copia.id = Date.now();
  copia.name = ex.name + ' (cópia)';
  aula.exercicios.push(copia);
  salvarAulas(aulas);
  if (estado.aulaEmEdicaoId === aulaId) {
    estado.aulaExercicios.push(JSON.parse(JSON.stringify(copia)));
    renderBufferAula();
  }
  verExercicios(aulaId);
  renderAulasCriadas();
  renderAlunoExerciciosLista();
}

/* "🗑️ Excluir" (por exercício): remove o exercício da aula salva após
   confirmação, refletindo também no buffer de edição (se aberto) e no
   exercício ativo no editor (se era este). */
export function excluirExercicioDaAula(aulaId, exId) {
  if (emModoAluno()) return;
  const aulaAtual = carregarAulas().find(a => a.id === aulaId);
  const exAtual = aulaAtual && aulaAtual.exercicios.find(x => x.id === exId);
  if (!confirm(`Excluir o exercício "${exAtual ? exAtual.name : ''}" desta aula?`)) return;
  const aulas = carregarAulas();
  const aula = aulas.find(a => a.id === aulaId);
  if (!aula) return;
  aula.exercicios = aula.exercicios.filter(x => x.id !== exId);
  salvarAulas(aulas);
  if (estado.aulaEmEdicaoId === aulaId) {
    estado.aulaExercicios = estado.aulaExercicios.filter(x => x.id !== exId);
    renderBufferAula();
  }
  if (estado.exercicioAtivoId === exId) {
    estado.exercicioAtivoId = null;
    atualizarBotaoAdicionar();
  }
  verExercicios(aulaId);
  renderAulasCriadas();
  renderAlunoExerciciosLista();
}

/* "🗑️ Excluir" (aula inteira): remove a aula salva. */
export function excluirAula(id) {
  salvarAulas(carregarAulas().filter(a => a.id !== id));
  if (estado.aulaEmEdicaoId === id) { estado.aulaEmEdicaoId = null; estado.aulaExercicios = []; renderBufferAula(); }
  if (estado.aulaAtivaId === id) {
    estado.aulaAtivaId = null; estado.exercicioAtivoId = null; estado.exercicioSelecionadoAlunoId = null;
    atualizarPainelEstudos();
  }
  renderAulasCriadas();
  renderAlunoAulas();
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

/* Checklist "Aulas do Curso": uma linha por aula, com caixa de seleção
   (marcada quando todos os exercícios dela estão concluídos), nome
   numerado e badge de status. Clicar na linha seleciona a aula e
   carrega os exercícios no card de baixo. Badge/checkbox/contagem/barra
   são atualizados depois em place por atualizarStatusAulas()
   (gestorEstudos.js), que roda a cada segundo durante a prática — aqui
   só montamos a estrutura.
   Ordem: carregarAulas() devolve mais nova primeiro (gerarAula usa
   unshift, pro painel do Professor mostrar a mais recente no topo) —
   aqui invertemos pra cronológica (mais antiga primeiro), já que id é
   Date.now() na criação e não muda em edições futuras. */
export function renderAlunoAulas() {
  const lista = $('aulasLista');
  if (!lista) return;
  const aulas = carregarAulas().slice().sort((a, b) => a.id - b.id);
  lista.innerHTML = '';
  if (!aulas.length) {
    lista.innerHTML = '<div class="ex-empty">Nenhuma aula disponível ainda.</div>';
  } else {
    aulas.forEach((aula, i) => {
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'checklist-item' + (aula.id === estado.aulaAtivaId ? ' on' : '');
      item.dataset.aulaId = aula.id;
      const box = document.createElement('span'); box.className = 'checklist-box'; box.textContent = '☐';
      const numero = String(i + 1).padStart(2, '0');
      const nome = document.createElement('span'); nome.className = 'checklist-nome';
      nome.textContent = `${numero}. ${aula.nome}`; nome.title = aula.nome;
      const badge = document.createElement('span'); badge.className = 'checklist-badge';
      item.append(box, nome, badge);
      item.addEventListener('click', () => selecionarAulaAluno(aula.id));
      lista.appendChild(item);
    });
  }
  renderAlunoExerciciosLista();
  atualizarStatusAulas();   /* preenche badges/contagem/barra logo na montagem */
}

/* Lista interativa de exercícios da aula ativa — cada item troca o
   exercício ativo com 1 clique, sem precisar abrir um dropdown. Título
   "Selecione o seu Exercício" só aparece depois que uma aula está
   escolhida; nomes ganham "Exercício N:" quando há mais de um, pra
   ficarem claramente numerados. */
export function renderAlunoExerciciosLista() {
  const list = $('alunoExerciciosLista');
  if (!list) return;
  const titulo = $('alunoExerciciosTitulo');
  list.innerHTML = '';
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  const exs = aula ? (aula.exercicios || []) : [];
  if (titulo) titulo.style.display = aula ? '' : 'none';
  if (!exs.length) {
    list.innerHTML = '<div class="ex-empty">Selecione uma aula para ver os exercícios.</div>';
    return;
  }
  exs.forEach((ex, i) => {
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'aluno-ex-item' + (ex.id === estado.exercicioSelecionadoAlunoId ? ' on' : '');
    const nome = exs.length > 1 ? `Exercício ${i + 1}: ${ex.name}` : ex.name;
    const b = document.createElement('b'); b.textContent = nome; b.title = nome;
    const bpm = document.createElement('span'); bpm.textContent = (ex.bpm || 80) + ' BPM';
    item.append(b, bpm);
    item.addEventListener('click', () => carregarExercicioAluno(ex.id));
    list.appendChild(item);
  });
}

/* Aluno escolheu uma aula: aplica as metas dela às barras de progresso
   e recarrega a lista de exercícios (sem exercício ativo ainda). */
export function selecionarAulaAluno(aulaId) {
  estado.aulaAtivaId = aulaId || null;
  estado.exercicioAtivoId = null;
  estado.exercicioSelecionadoAlunoId = null;
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  if (aula) {
    estado.metaDiariaMin = aula.metaDiariaMin || 20;
    estado.metaDiasSemana = aula.metaDiasSemana || 5;
  }
  /* destaca a linha escolhida no checklist (sem remontar a lista) */
  document.querySelectorAll('#aulasLista .checklist-item').forEach(el =>
    el.classList.toggle('on', parseInt(el.dataset.aulaId) === estado.aulaAtivaId));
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
  atualizarPainelEstudos();   /* barra de energia do novo exercício ativo acende na hora, sem esperar o tick */
  mostrarTutor(ex);   /* Beiss Teacher: balão com a dica do exercício, zoom só na primeira vez na sessão */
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
