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
import { carregarAulas, salvarAulas, carregarModulos, salvarModulos, carregarCursos, salvarCursos, gravarValor } from './storage.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';
import { stopPlayback } from './player.js';
import { atualizarPainelEstudos, atualizarStatusAulas } from './gestorEstudos.js';
import { mostrarTutor } from './tutor.js';
import { variarBpm, transporExercicio, inverterRitmo } from './variacoes.js';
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
  if (cursos.length) return;
  const modulos = carregarModulos();
  const aulas = carregarAulas();
  if (!modulos.length && !aulas.length) return;
  const cursoPadrao = { id: Date.now(), nome: 'Curso Padrão', status: 'publicado' };
  salvarCursos([cursoPadrao]);
  let mudou = false;
  modulos.forEach(m => { if (!m.cursoId) { m.cursoId = cursoPadrao.id; mudou = true; } });
  if (mudou) salvarModulos(modulos);
}

/* Vídeo/texto efetivos do nível ativo (Curso/Módulo/Aula/Exercício, ver
   Modo Aluno abaixo): cada nível mostra o PRÓPRIO conteúdo quando
   definido; quando não tem, cai pro nível mais genérico acima dele
   (nunca some por causa de um exercício específico sem vídeo próprio,
   por exemplo) — Curso é o último fallback da cadeia. textoExplicativo
   do Módulo/Curso, dicasGerais da Aula e anotacao do Exercício são o
   "textoExplicativo" de cada nível — nomes diferentes porque cada campo
   já existia com esse papel antes desta cascata. Curso é derivado do
   próprio módulo (modulo.cursoId) — quem chama não precisa passá-lo. */
function nivelAtivoEfetivo({ modulo, aula, ex }) {
  const curso = modulo && modulo.cursoId ? carregarCursos().find(c => c.id === modulo.cursoId) : null;
  const video = (ex && ex.videoUrl) || (aula && aula.videoUrl) || (modulo && modulo.videoUrl) || (curso && curso.videoUrl) || '';
  const texto = (ex && ex.anotacao) || (aula && aula.dicasGerais) || (modulo && modulo.textoExplicativo) || (curso && curso.textoExplicativo) || '';
  return { video, texto };
}

/* Aplica um exercício (eventos/bpm/compasso/dica) no editor principal,
   migrando resolução (tpb) se necessário. Núcleo comum entre carregar
   um item do buffer da aula em construção e carregar o exercício
   escolhido pelo aluno. */
function aplicarExercicioNoEditor(ex) {
  if (estado.playing) stopPlayback();
  estado.labelMode = 'vazio';   /* exercício carregado: braço sempre começa em Vazio, ver CLAUDE.md/estado.js */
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
  const tonEl = $('exTonalidade'); if (tonEl) tonEl.value = ex.tonalidade || '';
  const exVideoEl = $('exVideoUrlInput'); if (exVideoEl) exVideoEl.value = ex.videoUrl || '';
  renderTimeline();
  atualizarPainelEstudos();
}

/* Monta um objeto de exercício a partir do que está aberto no editor
   agora. idExistente reaproveita o id (edição in-place no buffer). */
export function criarExercicioDoEditor(idExistente) {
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
    anotacao: estado.anotacao || '',
    tonalidade: ($('exTonalidade').value || '').trim(),   /* só exibida no cabeçalho da exportação — ver exportar.js */
    videoUrl: ($('exVideoUrlInput').value || '').trim()   /* vídeo demonstrativo do exercício — ver video.js */
  };
}

/* ---------------- Templates de Aula (estrutura inicial pronta) ----------------
   Preenchem o buffer da aula em construção com uma estrutura de partida
   — o professor personaliza a partir daí (carregando cada exercício
   pelo "✎ Carregar" de sempre). Nunca tocam em storage.js diretamente:
   só populam estado.aulaExercicios, exatamente como "➕ Adicionar
   Exercício à Aula" já faz um de cada vez. */

const notaTpl = (string, fret, start, dur, extra) =>
  ({ string, fret, start, dur, rest: false, lh: '', rh: '', tec: '', art: '', ghost: false, ...extra });

function exercicioTemplate(name, bpm, events) {
  return {
    id: Date.now() + Math.floor(Math.random() * 1000),
    name, bpm,
    compassos: [{ atCompasso: 0, num: 4, den: 4 }],
    anacrusia: 0, sig: 4, tpb: TPB,
    events, anotacao: '', videoUrl: ''
  };
}

/* Uma nota por corda, grave→aguda — ponto de partida neutro (não uma
   composição pronta) pro professor moldar a "Técnica Progressiva". */
const padraoQuatroNotas = () => [
  notaTpl(3, 0, 0, TPB), notaTpl(2, 0, TPB, TPB), notaTpl(1, 0, TPB * 2, TPB), notaTpl(0, 0, TPB * 3, TPB)
];

/* Alterna raiz (E aberta)/quinta (A aberta) preenchendo 1 compasso de
   4/4 na subdivisão pedida — o alvo é treinar a divisão rítmica, não a
   melodia. */
function padraoSubdivisao(nNotas) {
  const dur = (TPB * 4) / nNotas;
  return Array.from({ length: nNotas }, (_, i) => notaTpl(i % 2 === 0 ? 3 : 2, 0, i * dur, dur));
}

/* Slap no tempo forte, Pop no contratempo — padrão clássico de estudo,
   1 compasso de 4/4. */
const padraoSlap = () => [
  notaTpl(3, 0, 0, TPB, { tec: 'S', rh: 'P' }),
  notaTpl(2, 0, TPB, TPB, { tec: 'Pop', rh: 'I' }),
  notaTpl(3, 2, TPB * 2, TPB, { tec: 'S', rh: 'P' }),
  notaTpl(2, 2, TPB * 3, TPB, { tec: 'Pop', rh: 'I' })
];

const TEMPLATES_AULA = {
  progressiva: {
    nomeAula: 'Técnica Progressiva',
    montar: () => [60, 90, 120].map(bpm => exercicioTemplate(`Técnica Progressiva — ${bpm} BPM`, bpm, padraoQuatroNotas()))
  },
  divisao: {
    nomeAula: 'Divisão Rítmica',
    montar: () => [
      exercicioTemplate('Semínimas', 80, padraoSubdivisao(4)),
      exercicioTemplate('Colcheias', 80, padraoSubdivisao(8)),
      exercicioTemplate('Semicolcheias', 80, padraoSubdivisao(16))
    ]
  },
  slap: {
    nomeAula: 'Desafio de Slap',
    montar: () => [
      exercicioTemplate('Slap/Pop — Básico', 80, padraoSlap()),
      exercicioTemplate('Slap/Pop — Avançado', 100, padraoSlap())
    ]
  }
};

/* Aplica um template: substitui o buffer da aula em construção (pede
   confirmação se já houver algo lá, pra nunca apagar trabalho sem
   avisar) e preenche o nome da aula — mesmo texto/campo de sempre, só
   que já travável com "✓" como qualquer outra aula. */
export function aplicarTemplateAula(chave) {
  if (emModoAluno()) return;
  const tpl = TEMPLATES_AULA[chave];
  if (!tpl) return;
  if (estado.aulaExercicios.length &&
      !confirm('Isso substitui os exercícios já adicionados a esta aula pelos do template. Continuar?')) return;
  snapshot();
  if (estado.playing) stopPlayback();
  estado.aulaExercicios = tpl.montar();
  estado.exercicioAtivoId = null;
  $('exAula').value = tpl.nomeAula;
  resetTravaNomeAula();
  const dicasEl = $('aulaDicasInput'); if (dicasEl) dicasEl.value = '';
  const videoElTpl = $('aulaVideoUrlInput'); if (videoElTpl) videoElTpl.value = '';
  /* aulaModuloSelect NÃO é resetado aqui — o módulo já foi vinculado na
     Etapa 1/2 do wizard antes de chegar na Etapa 3 (Templates), então
     zerar aqui desfaria esse vínculo à toa (ver mostrarEtapaWizard). */
  estado.labelMode = 'vazio';
  estado.events = []; estado.cursor = 0; estado.selectedEv = null;
  estado.anotacao = '';
  const ta = $('anotacaoInput'); if (ta) ta.value = '';
  const tonEl = $('exTonalidade'); if (tonEl) tonEl.value = '';
  const exVideoElTpl = $('exVideoUrlInput'); if (exVideoElTpl) exVideoElTpl.value = '';
  renderTimeline();
  renderBufferAula();
  atualizarBotaoAdicionar();
  abrirAcordeaoNovaAula();
  mostrarEtapaWizard(3);
}

/* ---------------- "Duplicar e Variar" ----------------
   Popover compartilhado (#varPopover, ver index.html) entre os 3
   pontos de disparo: painel do exercício ativo (controles.js), linha do
   buffer da aula em construção e linha de um exercício já salvo na
   Biblioteca (ambos abaixo). Guarda só o callback da variação escolhida
   — quem abriu decide o que fazer com a chave (bpm10/bpm20/tomMais/
   tomMenos/inverter). */
let varCallbackAtual = null;

function posicionarPopover(pop, anchor) {
  const r = anchor.getBoundingClientRect();
  pop.style.top = Math.min(window.innerHeight - 190, r.bottom + 4) + 'px';
  pop.style.left = Math.min(window.innerWidth - 200, Math.max(4, r.left)) + 'px';
}

export function fecharVarPopover() {
  const pop = $('varPopover');
  if (pop) pop.style.display = 'none';
  varCallbackAtual = null;
}

export function abrirVarPopover(anchorEl, callback) {
  const pop = $('varPopover');
  if (!pop) return;
  varCallbackAtual = callback;
  posicionarPopover(pop, anchorEl);
  pop.style.display = 'flex';
}

/* Chamado pelo clique nos botões DENTRO do popover (ver controles.js). */
export function executarVarPopover(chave) {
  const cb = varCallbackAtual;
  fecharVarPopover();
  if (cb) cb(chave);
}

const VARIACOES = {
  bpm10: { aplicar: ex => variarBpm(ex, 10), sufixo: '+10 BPM' },
  bpm20: { aplicar: ex => variarBpm(ex, 20), sufixo: '+20 BPM' },
  tomMais: { aplicar: ex => transporExercicio(ex, 2), sufixo: '+1 tom' },
  tomMenos: { aplicar: ex => transporExercicio(ex, -2), sufixo: '-1 tom' },
  inverter: { aplicar: ex => inverterRitmo(ex), sufixo: 'ritmo invertido' }
};

/* Clona exOrigem com UMA variação rápida, encaixa na aula em construção
   (carregando-a primeiro, se a origem for uma aula JÁ SALVA — nunca
   sobrescreve o storage diretamente, mesma régua de "✏️ Editar") e abre
   o resultado no editor pra personalizar. */
function duplicarEVariar(exOrigem, aulaOrigemId, chaveVariacao) {
  if (emModoAluno() || !exOrigem) return;
  const variacao = VARIACOES[chaveVariacao];
  if (!variacao) return;
  if (aulaOrigemId != null && estado.aulaEmEdicaoId !== aulaOrigemId) editarAula(aulaOrigemId);
  const variante = variacao.aplicar(exOrigem);
  variante.id = Date.now() + Math.floor(Math.random() * 1000);
  variante.name = `${exOrigem.name} (${variacao.sufixo})`;
  estado.aulaExercicios.push(variante);
  estado.exercicioAtivoId = variante.id;
  $('exName').value = variante.name;
  aplicarExercicioNoEditor(variante);
  renderBufferAula();
  atualizarBotaoAdicionar();
  abrirAcordeaoNovaAula();
}

/* Gatilho do "painel do exercício ativo": varia o que está aberto no
   editor agora (independente de já estar no buffer ou não). */
export function duplicarEVariarAtivo(chaveVariacao) {
  if (emModoAluno()) return;
  if (!estado.events.length) { alert('Monte o exercício no editor antes de duplicar e variar.'); return; }
  duplicarEVariar(criarExercicioDoEditor(null), null, chaveVariacao);
}

/* Gatilho de uma linha do buffer da aula em construção. */
export function duplicarEVariarDoBuffer(idx, chaveVariacao) {
  duplicarEVariar(estado.aulaExercicios[idx], null, chaveVariacao);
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

/* "🎸 Ir para o Editor de Partitura / Braço": a gaveta Exercício guarda
   só metadados (nome/tonalidade/vídeo/dicas) — a notação em si é
   montada fora dela, no Braço/Timeline. Recolhe a gaveta e leva o foco
   pra lá, sem precisar reabri-la de novo até salvar. */
export function irParaEditor() {
  if (emModoAluno()) return;
  estado.anotacao = $('anotacaoInput').value;
  fecharGaveta('exercicio');
  atualizarCartoesFluxo();
  const braco = document.querySelector('.braco-panel');
  if (braco) braco.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

/* "💾 Salvar Exercício" (rodapé fixo do editor): grava o exercício atual
   no buffer da aula em construção sem resetar o editor nem fechar nada
   — o professor continua montando o mesmo exercício. Reusa
   adicionarExercicioNaAula, que já resolve criar/atualizar por id. */
export function salvarExercicioAtual() {
  if (emModoAluno()) return;
  adicionarExercicioNaAula();
  atualizarCartoesFluxo();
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

/* "💾 Salvar Exercício" (rodapé fixo) tem rótulo estático — grava
   in-place por id sempre que já existe (adicionarExercicioNaAula já
   resolve isso). Só o "❌ Cancelar Edição" precisa aparecer/sumir,
   conforme o exercício carregado no editor já existe ou não no buffer
   da aula em construção. */
export function atualizarBotaoAdicionar() {
  const editandoExistente = estado.exercicioAtivoId != null &&
    estado.aulaExercicios.some(x => x.id === estado.exercicioAtivoId);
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
  estado.labelMode = 'vazio';
  estado.events = []; estado.cursor = 0; estado.selectedEv = null;
  estado.anotacao = '';
  $('exName').value = '';
  const ta = $('anotacaoInput'); if (ta) ta.value = '';
  const tonEl = $('exTonalidade'); if (tonEl) tonEl.value = '';
  const exVideoEl = $('exVideoUrlInput'); if (exVideoEl) exVideoEl.value = '';
  renderTimeline();
  atualizarPainelEstudos();
  atualizarBotaoAdicionar();
}

/* Expande a sanfona "Biblioteca de Estudos" da sidebar (reaproveita o
   clique real no cabeçalho — mesma lógica de abrir-um-fechar-os-outros
   já ligada em controles.js, sem duplicar comportamento). Criação/edição
   em si acontece na Barra de Fluxograma (topo); isto só garante que a
   árvore fique visível junto, pra o professor ver o resultado. */
function abrirAcordeaoNovaAula() {
  const item = document.querySelector('.acc-item[data-acc="biblioteca"]');
  if (item && !item.classList.contains('aberto')) item.querySelector('.acc-cabecalho').click();
}

/* Campo "Nome da aula" sempre começa destravado — chamada por gerarAula()
   (formulário limpo pra próxima aula) e editarAula() (aula existente
   carregada, mas o professor ainda pode ajustar o nome antes de travar
   de novo). */
function resetTravaNomeAula() {
  const input = $('exAula'), btn = $('salvarNomeAulaBtn');
  if (!input || !btn) return;
  input.disabled = false;
  btn.textContent = '✓';
  btn.title = 'Confirmar e travar o nome da aula';
}

/* "✓ Salvar Nome da Aula": trava o campo (disabled) depois de confirmado
   — ou Enter no próprio campo (ver controles.js) — pra evitar que o nome
   mude sem querer enquanto o professor monta os exercícios da aula.
   Clicar de novo (agora "✎") destrava pra corrigir, se precisar. */
export function travarNomeAula() {
  const input = $('exAula'), btn = $('salvarNomeAulaBtn');
  if (!input || !btn) return;
  if (input.disabled) { resetTravaNomeAula(); input.focus(); return; }
  if (!input.value.trim()) { alert('Digite um nome para a aula antes de confirmar.'); return; }
  input.disabled = true;
  btn.textContent = '✎';
  btn.title = 'Nome travado — clique para editar de novo';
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
    atualizarCartoesFluxo();
    return;
  }
  buf.forEach((ex, i) => {
    const d = document.createElement('div');
    d.className = 'buffer-row';
    d.draggable = true;
    const alca = document.createElement('span'); alca.className = 'drag-handle'; alca.textContent = '⠿';
    alca.title = 'Arraste para reordenar';
    const b = document.createElement('b'); b.textContent = ex.name; b.title = ex.name;
    const bpm = document.createElement('span'); bpm.className = 'buffer-bpm'; bpm.textContent = (ex.bpm || 80) + ' BPM';
    const acoes = document.createElement('span'); acoes.className = 'buffer-acoes';
    const carregar = document.createElement('button'); carregar.className = 'btn fc-mini ghost'; carregar.textContent = '✎ Carregar';
    carregar.title = 'Carregar este exercício de volta no editor para ajustar';
    carregar.addEventListener('click', () => carregarExercicioDoBuffer(i));
    const variar = document.createElement('button'); variar.className = 'btn fc-mini ghost'; variar.textContent = '📋';
    variar.title = 'Duplicar e Variar (BPM, transposição ou ritmo invertido)';
    variar.addEventListener('click', ev => { ev.stopPropagation(); abrirVarPopover(variar, chave => duplicarEVariarDoBuffer(i, chave)); });
    const del = document.createElement('button'); del.className = 'btn fc-mini ghost'; del.textContent = '✕'; del.title = 'Remover da aula';
    del.addEventListener('click', () => removerExercicioDoBuffer(i));
    acoes.append(carregar, variar, del);
    d.append(alca, b, bpm, acoes);

    /* Reordenação por arrasto — só reflete em estado.aulaExercicios (em
       memória, como o resto do buffer), persistida só ao "Gerar Aula". */
    d.addEventListener('dragstart', () => { arrastandoBufferIdx = i; d.classList.add('arrastando'); });
    d.addEventListener('dragend', () => { d.classList.remove('arrastando'); arrastandoBufferIdx = null; });
    d.addEventListener('dragover', ev => { ev.preventDefault(); d.classList.add('drag-over'); });
    d.addEventListener('dragleave', () => d.classList.remove('drag-over'));
    d.addEventListener('drop', ev => {
      ev.preventDefault();
      d.classList.remove('drag-over');
      if (arrastandoBufferIdx === null || arrastandoBufferIdx === i) return;
      const [item] = estado.aulaExercicios.splice(arrastandoBufferIdx, 1);
      estado.aulaExercicios.splice(i, 0, item);
      renderBufferAula();
    });

    list.appendChild(d);
  });
  atualizarCartoesFluxo();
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
    dicasGerais: ($('aulaDicasInput').value || '').trim(),   /* só exibida no cabeçalho da exportação da Aula Completa */
    videoUrl: ($('aulaVideoUrlInput').value || '').trim(),   /* vídeo em destaque do Modo Prática — ver video.js */
    moduloId: $('aulaModuloSelect').value ? parseInt($('aulaModuloSelect').value) : null,   /* agrupamento na sidebar — ver storage.js */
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
  const dicasElGerar = $('aulaDicasInput'); if (dicasElGerar) dicasElGerar.value = '';
  const videoElGerar = $('aulaVideoUrlInput'); if (videoElGerar) videoElGerar.value = '';
  /* aulaModuloSelect fica como estava — permite encadear outra aula no
     MESMO módulo sem re-selecionar (ver concluirWizard). Trocar de
     módulo é sempre "◀ Voltar" pra Etapa 1. */
  resetTravaNomeAula();
  renderBufferAula();
  renderAulasCriadas();
  renderAlunoAulas();
  return aula.id;
}

/* ---------------- Edição de aulas/exercícios salvos (Modo Professor) ---------------- */

/* Carrega os campos da Gaveta Aula (nome/nível/metas/dicas/vídeo/módulo)
   e o buffer de exercícios de uma aula já salva — compartilhado entre
   "✏️ Editar" da árvore (editarAula, que segue direto pra gaveta
   Exercício) e a seleção passiva de um nó Aula (que só abre a própria
   Gaveta Aula, ver alternarGaveta). */
function carregarAulaNoBuffer(aula) {
  estado.aulaEmEdicaoId = aula.id;
  estado.aulaExercicios = JSON.parse(JSON.stringify(aula.exercicios || []));
  $('exAula').value = aula.nome;
  resetTravaNomeAula();
  $('exNivel').value = aula.nivel || 'Iniciante';
  $('metaDiariaInput').value = aula.metaDiariaMin || 20; estado.metaDiariaMin = aula.metaDiariaMin || 20;
  $('metaSemanaInput').value = aula.metaDiasSemana || 5; estado.metaDiasSemana = aula.metaDiasSemana || 5;
  const dicasEl = $('aulaDicasInput'); if (dicasEl) dicasEl.value = aula.dicasGerais || '';
  const videoEl = $('aulaVideoUrlInput'); if (videoEl) videoEl.value = aula.videoUrl || '';
  const moduloEl = $('aulaModuloSelect'); if (moduloEl) moduloEl.value = aula.moduloId || '';
  estado.moduloAtivoId = aula.moduloId || null;
  const moduloDaAula = estado.moduloAtivoId ? carregarModulos().find(m => m.id === estado.moduloAtivoId) : null;
  estado.cursoAtivoId = moduloDaAula ? (moduloDaAula.cursoId || null) : null;
  renderBufferAula();
}

/* "✏️ Editar Aula": carrega nome/nível/metas e todo o buffer de
   exercícios de uma aula já salva, para o professor ajustar e gerar
   novamente (sobrescrevendo o mesmo id). */
export function editarAula(id) {
  const aula = carregarAulas().find(a => a.id === id);
  if (!aula) return;
  carregarAulaNoBuffer(aula);
  $('exName').value = '';
  estado.labelMode = 'vazio';
  estado.events = []; estado.cursor = 0; estado.selectedEv = null;
  estado.exercicioAtivoId = null; estado.anotacao = '';
  const ta = $('anotacaoInput'); if (ta) ta.value = '';
  const tonEl = $('exTonalidade'); if (tonEl) tonEl.value = '';
  const exVideoElEditar = $('exVideoUrlInput'); if (exVideoElEditar) exVideoElEditar.value = '';
  renderTimeline();
  atualizarPainelEstudos();
  atualizarBotaoAdicionar();
  atualizarCartoesFluxo();
  abrirGaveta('exercicio');   /* módulo e aula já existem — vai direto pra montagem de exercícios */
}

/* ---------------- Painel "Aulas" do Professor (sidebar, sanfona
   "Biblioteca de Estudos") ----------------
   Dois níveis, no mesmo estilo checklist do Modo Aluno (reaproveita as
   classes .checklist-… /.aluno-ex-item — ver estilo.css): clicar numa
   aula expande a lista de exercícios dela logo abaixo; clicar num
   exercício mostra as ações daquele exercício. Só uma aula e um
   exercício expandidos por vez — estado só em memória (não é dado de
   estudo, não passa por storage.js, não sobrevive a um recarregamento). */
let aulaExpandidaBibId = null;
let exercicioSelecionadoBibId = null;

/* Nível 0 (Módulos) e Nível -1 (Cursos) da árvore, um par por sidebar —
   só em memória, mesmo padrão dos ids acima. "sem-modulo"/"sem-curso"
   (string) identificam os grupos de itens sem cursoId/moduloId, que não
   são entidades salvas de verdade. */
let moduloExpandidoBibId = null;
let moduloExpandidoAlunoId = null;
let cursoExpandidoBibId = null;
let cursoExpandidoAlunoId = null;

/* Índice/id em arrasto (drag-and-drop de reordenação) — um module-scope
   por lista, já que só um item é arrastado por vez e as listas (buffer
   da aula em construção / exercícios de uma aula salva / módulos de um
   curso / aulas de um módulo) nunca estão em arrasto simultaneamente. */
let arrastandoBufferIdx = null;
let arrastandoAulaExIdx = null;
let arrastandoModuloId = null;
let arrastandoAulaId = null;

/* Reordena SÓ dentro de um grupo de irmãos (mesmo pai) de um array
   plano salvo no storage (módulos de um curso, aulas de um módulo —
   diferente do buffer de exercícios, que é um array aninhado de
   verdade). idsDoGrupo = ids na ordem de EXIBIÇÃO atual daquele grupo;
   move idArrastado pra posição de idAlvo, preservando a posição
   relativa de tudo que está FORA do grupo (outros módulos/outras
   aulas). Usado tanto pra módulos (Drag & Drop restrito ao mesmo
   curso) quanto pra aulas (restrito ao mesmo módulo). */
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

/* "✏️ Editar": fluxo completo de edição de um único exercício — entra
   no modo de edição da aula (mesmo mecanismo de "➕ Add Exercício"),
   carrega as notas/bpm/compasso/dica desse exercício específico no
   editor e abre a sanfona "Nova Aula" pra revelar o formulário.
   estado.exercicioAtivoId (já setado por carregarExercicioDoBuffer) é a
   chave que faz "Adicionar Exercício à Aula" atualizar em vez de
   duplicar. */
export function editarExercicioDaAula(aulaId, exId) {
  if (emModoAluno()) return;
  editarAula(aulaId);
  const idx = estado.aulaExercicios.findIndex(x => x.id === exId);
  if (idx === -1) return;
  carregarExercicioDoBuffer(idx);
  abrirAcordeaoNovaAula();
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
  if (exercicioSelecionadoBibId === exId) exercicioSelecionadoBibId = null;
  renderAulasCriadas();
  renderAlunoExerciciosLista();
}

/* "🗑️ Excluir Aula": remove a aula salva e todos os seus exercícios,
   após confirmação — ação destrutiva, mesma régua do exercício avulso. */
export function excluirAula(id) {
  const aula = carregarAulas().find(a => a.id === id);
  if (!confirm(`Excluir a aula "${aula ? aula.nome : ''}" e todos os seus exercícios? Essa ação não pode ser desfeita.`)) return;
  salvarAulas(carregarAulas().filter(a => a.id !== id));
  if (estado.aulaEmEdicaoId === id) { estado.aulaEmEdicaoId = null; estado.aulaExercicios = []; renderBufferAula(); }
  if (estado.aulaSelecionadaBibId === id) estado.aulaSelecionadaBibId = null;
  if (estado.aulaAtivaId === id) {
    estado.aulaAtivaId = null; estado.exercicioAtivoId = null; estado.exercicioSelecionadoAlunoId = null;
    atualizarPainelEstudos();
  }
  if (aulaExpandidaBibId === id) { aulaExpandidaBibId = null; exercicioSelecionadoBibId = null; }
  renderAulasCriadas();
  renderAlunoAulas();
}

/* ---------------- Barra de Fluxograma: 4 gavetas retráteis ----------------
   Curso ➔ Módulo ➔ Aula ➔ Exercício, cada nível com seu próprio cartão +
   gaveta overlay (ver index.html/.fluxo-bar) — não é mais um wizard
   sequencial: qualquer cartão pode ser reaberto a qualquer momento pra
   editar aquele nível, mas salvar um nível avança automaticamente pro
   próximo (encadeamento "de brinde", não obrigatório). Persistência real
   acontece em Curso e Módulo (entidades leves, salvas na hora) e em
   Aula/Exercício só no "✅ Concluir" (gerarAula) — a Aula em si é uma
   transição de UI até lá, como já era antes desta barra existir. */
const GAVETA_IDS = { curso: 'gavetaCurso', modulo: 'gavetaModulo', aula: 'gavetaAula', exercicio: 'gavetaExercicio' };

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
  } else if (nivel === 'aula' && !estado.aulaEmEdicaoId) {
    /* Sem aula em edição: se uma aula foi selecionada na árvore (clique
       no nome, ver renderAulaItemBib), carrega ela pra edição; senão
       abre em branco já vinculada ao módulo ATIVO (selecionado na
       árvore) — mesma régua que "➕ Nova Aula" usava antes de virar o
       clique do próprio nó do módulo. */
    const aulaSelecionada = estado.aulaSelecionadaBibId ? carregarAulas().find(a => a.id === estado.aulaSelecionadaBibId) : null;
    if (aulaSelecionada) carregarAulaNoBuffer(aulaSelecionada);
    else iniciarNovaAulaNoModuloAtivo();
  }
  abrirGaveta(nivel);
}

/* Sincroniza o texto/badge de cada cartão com o estado ativo — chamada
   sempre que curso/módulo/aula/buffer de exercícios mudam. */
export function atualizarCartoesFluxo() {
  const curso = estado.cursoAtivoId ? carregarCursos().find(c => c.id === estado.cursoAtivoId) : null;
  const modulo = estado.moduloAtivoId ? carregarModulos().find(m => m.id === estado.moduloAtivoId) : null;
  /* Nome da Aula no cartão: enquanto a gaveta Aula está de fato aberta,
     reflete o campo ao vivo (professor digitando); fechada, reflete a
     aula selecionada na árvore (clique no nome, ver renderAulaItemBib)
     — sem isso, selecionar uma aula na árvore não atualizaria o cartão
     até o professor abrir a gaveta. */
  const gavetaAula = $('gavetaAula');
  const gavetaAulaAberta = gavetaAula && gavetaAula.style.display !== 'none';
  const exAulaEl = $('exAula');
  const aulaSelecionada = estado.aulaSelecionadaBibId ? carregarAulas().find(a => a.id === estado.aulaSelecionadaBibId) : null;
  const nomeAulaAtual = gavetaAulaAberta ? (exAulaEl ? exAulaEl.value : '').trim() : (aulaSelecionada ? aulaSelecionada.nome : '');
  const qtdExercicios = estado.aulaExercicios.length;

  const setarTexto = (id, texto) => { const el = $(id); if (el) el.textContent = texto; };
  setarTexto('fluxoCursoNome', curso ? curso.nome : 'Nenhum curso selecionado');
  setarTexto('fluxoModuloNome', modulo ? modulo.nome : 'Nenhum módulo selecionado');
  setarTexto('fluxoAulaNome', nomeAulaAtual || 'Nenhuma aula selecionada');
  setarTexto('fluxoExercicioNome', qtdExercicios ? `${qtdExercicios} exercício${qtdExercicios === 1 ? '' : 's'} nesta aula` : 'Nenhum item ainda');

  const badge = $('fluxoCursoStatusBadge');
  if (badge) {
    if (curso) { badge.style.display = ''; badge.textContent = curso.status === 'publicado' ? '🟢 Publicado' : '🟡 Rascunho'; }
    else badge.style.display = 'none';
  }

  const marcarBtn = (id, ativo) => { const b = $(id); if (b) b.textContent = ativo ? '✏️' : '➕'; };
  marcarBtn('fluxoCursoBtn', !!curso);
  marcarBtn('fluxoModuloBtn', !!modulo);
  marcarBtn('fluxoAulaBtn', !!nomeAulaAtual);
  marcarBtn('fluxoExercicioBtn', qtdExercicios > 0);
}

/* ---------------- Cursos (Nível 0) ----------------
   { id, nome, status, textoExplicativo, videoUrl } — a ligação com
   módulos é sempre por modulo.cursoId (ver storage.js). Regra de
   Visibilidade do Modo Aluno (só cursos 'publicado') é aplicada em
   renderAlunoAulas. Seleção/troca de curso é exclusiva da árvore da
   Biblioteca (clicar no curso desejado, ou "➕ Novo Curso" no topo dela
   — ver renderAulasCriadas): a gaveta não tem dropdown próprio, só edita
   o curso ATIVO (estado.cursoAtivoId). */

/* <select> "Curso" da gaveta Módulo — vincula o módulo a um curso. */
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

/* Carrega o curso ATIVO (estado.cursoAtivoId) na gaveta — null = criar
   um novo curso (campos em branco). */
export function carregarCursoNaGaveta() {
  const curso = estado.cursoAtivoId != null ? carregarCursos().find(c => c.id === estado.cursoAtivoId) : null;
  $('cursoNomeInput').value = curso ? curso.nome : '';
  const textoEl = $('cursoTextoInput'); if (textoEl) textoEl.value = curso ? (curso.textoExplicativo || '') : '';
  const videoEl = $('cursoVideoUrlInput'); if (videoEl) videoEl.value = curso ? (curso.videoUrl || '') : '';
}

function upsertCurso(status) {
  if (emModoAluno()) return;
  const nome = ($('cursoNomeInput').value || '').trim();
  if (!nome) { alert('Digite um nome para o curso.'); return; }
  const cursos = carregarCursos();
  let id = estado.cursoAtivoId;
  const existente = id != null ? cursos.find(c => c.id === id) : null;
  const textoExplicativo = ($('cursoTextoInput').value || '').trim();
  const videoUrl = ($('cursoVideoUrlInput').value || '').trim();
  if (existente) {
    existente.nome = nome; existente.status = status;
    existente.textoExplicativo = textoExplicativo; existente.videoUrl = videoUrl;
  } else {
    id = Date.now();
    cursos.push({ id, nome, status, textoExplicativo, videoUrl });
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

/* "💾 Salvar Rascunho": grava o curso com status 'rascunho' — invisível
   pro Aluno até ser publicado (ver Regra de Visibilidade). */
export function salvarRascunhoCurso() { upsertCurso('rascunho'); }

/* "🚀 Concluir & Publicar Curso": mesma gravação, status 'publicado'. */
export function publicarCurso() { upsertCurso('publicado'); }

/* "🗑️ Excluir Curso": os módulos dele voltam pra "Sem curso" — nunca
   apaga módulos/aulas em cascata (mesma régua de excluirModulo). */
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

/* ---------------- Módulos (Nível 1) ----------------
   { id, nome, cursoId, textoExplicativo, videoUrl } — a ligação com
   aulas é sempre por aula.moduloId (ver storage.js). */
let wizarModuloEmEdicaoId = null;

/* Repopula o <select> "Módulo" da gaveta Aula. */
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

/* <select> "Editar módulo existente" da própria gaveta Módulo. */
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

/* Troca do <select> "Editar módulo existente": carrega nome/texto/vídeo/
   curso do módulo escolhido (ou limpa pra criar um novo). Sem módulo
   escolhido, o curso sugerido é o curso ATIVO (encadeamento). */
export function carregarModuloNaGaveta(valorSelect) {
  wizarModuloEmEdicaoId = valorSelect ? parseInt(valorSelect, 10) : null;
  const modulo = wizarModuloEmEdicaoId != null ? carregarModulos().find(m => m.id === wizarModuloEmEdicaoId) : null;
  $('wizModuloNome').value = modulo ? modulo.nome : '';
  $('wizModuloTexto').value = modulo ? (modulo.textoExplicativo || '') : '';
  $('wizModuloVideoUrl').value = modulo ? (modulo.videoUrl || '') : '';
  const selCurso = $('moduloCursoSelect');
  if (selCurso) {
    const cursoId = modulo ? modulo.cursoId : estado.cursoAtivoId;
    selCurso.value = cursoId ? String(cursoId) : '';
  }
}

/* "➔ Salvar Módulo": upsert por wizarModuloEmEdicaoId, vincula ao curso
   escolhido e já pré-carrega a gaveta Aula com este módulo antes de
   abri-la. */
export function salvarModulo() {
  if (emModoAluno()) return;
  const nome = ($('wizModuloNome').value || '').trim();
  if (!nome) { alert('Digite um nome para o módulo.'); return; }
  const textoExplicativo = ($('wizModuloTexto').value || '').trim();
  const videoUrl = ($('wizModuloVideoUrl').value || '').trim();
  const cursoSel = $('moduloCursoSelect');
  const cursoId = cursoSel && cursoSel.value ? parseInt(cursoSel.value, 10) : null;
  const modulos = carregarModulos();
  let id = wizarModuloEmEdicaoId;
  const existente = id != null ? modulos.find(m => m.id === id) : null;
  if (existente) {
    existente.nome = nome; existente.textoExplicativo = textoExplicativo; existente.videoUrl = videoUrl; existente.cursoId = cursoId;
  } else {
    id = Date.now();
    modulos.push({ id, nome, textoExplicativo, videoUrl, cursoId });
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

/* "🗑️ Excluir Módulo": remove só o agrupamento — as aulas dele NUNCA são
   apagadas, voltam pro grupo "Sem módulo" (excluir aula é uma ação
   separada e destrutiva, ver excluirAula acima). */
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

/* ---------------- Aula (Nível 2) + Exercício/Vídeo (Nível 3) ----------------
   Zera o buffer de uma aula nova, já vinculada ao módulo/curso ATIVOS —
   usada tanto ao abrir a gaveta Aula sem nenhuma aula em edição (ver
   alternarGaveta) quanto ao salvar um módulo novo (encadeamento
   automático). */
function iniciarNovaAulaNoModuloAtivo() {
  estado.aulaEmEdicaoId = null;
  estado.aulaSelecionadaBibId = null;
  estado.aulaExercicios = [];
  $('exAula').value = ''; resetTravaNomeAula();
  $('exNivel').value = 'Iniciante';
  $('metaDiariaInput').value = 20; estado.metaDiariaMin = 20;
  $('metaSemanaInput').value = 5; estado.metaDiasSemana = 5;
  const dicasEl = $('aulaDicasInput'); if (dicasEl) dicasEl.value = '';
  const videoEl = $('aulaVideoUrlInput'); if (videoEl) videoEl.value = '';
  const moduloEl = $('aulaModuloSelect'); if (moduloEl) moduloEl.value = estado.moduloAtivoId ? String(estado.moduloAtivoId) : '';
  renderBufferAula();
}

/* "➔ Salvar Aula": só valida + fecha a gaveta Aula e abre a Exercício —
   a aula em si só é persistida de fato em "Concluir" (gerarAula), como
   já era antes desta barra existir. */
export function salvarAula() {
  if (emModoAluno()) return;
  if (!($('exAula').value || '').trim()) { alert('Digite um nome para a aula antes de continuar.'); return; }
  atualizarCartoesFluxo();
  abrirGaveta('exercicio');
}

/* "➕ Adicionar Outro Exercício a esta Aula": inclui o exercício atual
   no buffer e libera o editor pra um exercício NOVO (cancelarEdicaoExercicio
   já zera exercicioAtivoId, essencial pra não sobrescrever o que acabou
   de ser adicionado) — a gaveta continua aberta. */
export function wizardAdicionarOutroExercicio() {
  if (emModoAluno()) return;
  if (!estado.events.length) { alert('Monte o exercício no editor antes de adicioná-lo à aula.'); return; }
  adicionarExercicioNaAula();
  cancelarEdicaoExercicio();
}

/* "✅ Concluir": inclui o exercício atual (se houver algo montado no
   editor) e grava a aula inteira via gerarAula(). Fecha a gaveta —
   módulo/curso continuam ativos (cartões), prontos pra encadear outra
   aula no mesmo módulo com "➕" no cartão Aula. */
export function concluirExercicios() {
  if (emModoAluno()) return;
  if (estado.events.length) adicionarExercicioNaAula();
  if (!estado.aulaExercicios.length) { alert('Adicione ao menos um exercício antes de concluir.'); return; }
  gerarAula();
  fecharGaveta('exercicio');
  atualizarCartoesFluxo();
}

/* Ícones de atalho ✏️ Editar / 🗑️ Excluir, visíveis só no hover do
   próprio nó (ver .checklist-hover-acoes em estilo.css) — substituem a
   antiga pilha de botões sempre visível abaixo de cada nó expandido,
   pra manter a árvore limpa. stopPropagation pra clicar no ícone não
   expandir/colapsar (nem selecionar) o nó por baixo. onEditar/onExcluir
   omitidos = ícone correspondente não aparece nesse nó (ex.: grupos
   sintéticos "Sem curso"/"Sem módulo", que não são entidades salvas). */
function iconesHoverBib(item, { onEditar, onExcluir } = {}) {
  const wrap = document.createElement('span');
  wrap.className = 'checklist-hover-acoes';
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

/* Prefixo de árvore tradicional (├── / └──, tronco │ pros ancestrais) —
   aproximação simples (não fecha o tronco quando um ancestral é o
   último do próprio nível), mas já transmite a hierarquia com clareza.
   nivel 1 = Módulo, 2 = Aula, 3 = Vídeo/Exercício. */
function prefixoArvore(nivel, ehUltimo) {
  return '│   '.repeat(Math.max(0, nivel - 1)) + (ehUltimo ? '└── ' : '├── ');
}

function nomeComPrefixo(nivel, ehUltimo, rotulo) {
  const nome = document.createElement('span'); nome.className = 'checklist-nome';
  const prefixo = document.createElement('span'); prefixo.className = 'arvore-prefixo'; prefixo.textContent = prefixoArvore(nivel, ehUltimo);
  nome.appendChild(prefixo);
  nome.appendChild(document.createTextNode(rotulo));
  return nome;
}

/* Renderiza a árvore de conteúdo salvo (sidebar, Modo Professor) — 4
   níveis: Curso > Módulo > Aula > Vídeo/Teoria + Exercício Prático. Só
   o nível expandido revela o próximo; guias tradicionais (├── │ └──)
   marcam a profundidade (ver prefixoArvore). Cursos/módulos/aulas
   "órfãos" (sem cursoId/moduloId) caem em "Sem curso"/"Sem módulo",
   sempre por último — nunca somem da lista. */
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

/* "➕ Novo Curso": único ponto de criação de um curso novo a partir da
   árvore — a seleção/troca do curso ATIVO é sempre por clique num nó
   já existente (ver seção Cursos acima). Sempre fixo no topo da árvore
   do Professor, fora de qualquer grupo. */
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

/* Nível 0 (Curso, ou o grupo "Sem curso", curso=null): topo da árvore,
   sem prefixo de guia (são os "troncos" independentes da floresta).
   Clicar seleciona o curso como ATIVO (atualiza o cartão superior, ver
   atualizarCartoesFluxo) além de expandir/colapsar — editar de verdade
   (abrir a gaveta) é sempre o ✏️ do hover, nunca o clique do nó em si. */
function renderGrupoCursoBib(list, curso, modulosDoCurso, todasAulas) {
  const id = curso ? curso.id : 'sem-curso';
  const expandido = cursoExpandidoBibId === id;
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'checklist-item checklist-curso' + (expandido ? ' on' : '');
  const nome = document.createElement('span'); nome.className = 'checklist-nome';
  nome.textContent = (curso ? '🎓 ' : '📂 ') + (curso ? curso.nome : 'Sem curso');
  nome.title = curso ? curso.nome : 'Sem curso';
  item.appendChild(nome);
  if (curso) {
    const badge = document.createElement('span'); badge.className = 'checklist-badge';
    badge.textContent = curso.status === 'publicado' ? '🟢 Publicado' : '🟡 Rascunho';
    item.appendChild(badge);
  }
  item.addEventListener('click', () => {
    cursoExpandidoBibId = expandido ? null : id;
    moduloExpandidoBibId = null; aulaExpandidaBibId = null; exercicioSelecionadoBibId = null;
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

  /* "Sem módulo" só existe dentro do grupo "Sem curso" — uma aula sem
     moduloId não tem como herdar um curso de lugar nenhum. */
  if (!curso) {
    const aulasSemModulo = todasAulas.filter(a => !a.moduloId || !carregarModulos().some(m => m.id === a.moduloId));
    if (aulasSemModulo.length) renderGrupoModuloBib(list, null, aulasSemModulo, true);
  }
}

/* Nível 1: cabeçalho do módulo (ou do grupo "Sem módulo", modulo=null —
   sem ícones de editar/excluir, já que não é uma entidade salva). Mesma
   régua do Curso: clique seleciona como ATIVO + expande; ✏️ do hover
   abre a gaveta pra editar de verdade. */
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
  item.appendChild(nomeComPrefixo(1, !!ehUltimo, (modulo ? '📁 ' : '📂 ') + (modulo ? modulo.nome : 'Sem módulo')));
  if (modulo && modulo.videoUrl) {
    const vid = document.createElement('span'); vid.className = 'checklist-video-badge'; vid.textContent = '🎬'; vid.title = 'Este módulo tem vídeo';
    item.appendChild(vid);
  }
  const qtd = document.createElement('span'); qtd.className = 'checklist-badge';
  qtd.textContent = `${aulasDoGrupo.length} aula${aulasDoGrupo.length === 1 ? '' : 's'}`;
  item.appendChild(qtd);
  item.addEventListener('click', () => {
    moduloExpandidoBibId = expandido ? null : id;
    aulaExpandidaBibId = null; exercicioSelecionadoBibId = null;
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
    /* Drag & Drop restrito ao mesmo curso (idsModulosDoCurso) — exclusivo
       do Modo Professor, mesmo padrão do arrasto de exercícios abaixo. */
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
  const idsAulasDoGrupo = aulasDoGrupo.map(a => a.id);
  aulasDoGrupo.forEach((aula, i) => renderAulaItemBib(list, aula, i === aulasDoGrupo.length - 1, idsAulasDoGrupo));
}

/* Nível 2 (aula) + Nível 3 (🎯 Exercício Prático, um por item de
   aula.exercicios). Vídeo deixou de ser um nó separado — é atributo da
   própria Aula/Exercício (ver badge 🎬), mostrado automaticamente pelo
   Modo Vídeo Exclusivo no Modo Aluno. Criar uma aula nova num módulo é
   sempre pelo cartão superior de Aula (➕/✏️) com o módulo selecionado
   na árvore — ver alternarGaveta('aula'). Clicar no nome seleciona a
   aula como ATIVA (atualiza o cartão superior, ver atualizarCartoesFluxo)
   além de expandir. */
function renderAulaItemBib(list, aula, ehUltimo, idsAulasDoGrupo) {
  const expandida = aula.id === aulaExpandidaBibId;
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'checklist-item checklist-sub-item checklist-sub-sub-item' + (expandida ? ' on' : '');
  item.draggable = true;
  const alcaAula = document.createElement('span'); alcaAula.className = 'drag-handle'; alcaAula.textContent = '⠿';
  alcaAula.title = 'Arraste para reordenar entre aulas do mesmo módulo';
  item.appendChild(alcaAula);
  item.appendChild(nomeComPrefixo(2, !!ehUltimo, '📄 ' + aula.nome));
  if (aula.videoUrl) {
    const vid = document.createElement('span'); vid.className = 'checklist-video-badge'; vid.textContent = '🎬'; vid.title = 'Esta aula tem vídeo';
    item.appendChild(vid);
  }
  const qtd = document.createElement('span'); qtd.className = 'checklist-badge';
  qtd.textContent = `${(aula.exercicios || []).length} ex.`;
  item.appendChild(qtd);
  item.addEventListener('click', () => {
    aulaExpandidaBibId = expandida ? null : aula.id;
    exercicioSelecionadoBibId = null;
    estado.aulaSelecionadaBibId = aula.id;
    estado.moduloAtivoId = aula.moduloId || null;
    const moduloDaAula = aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;
    estado.cursoAtivoId = moduloDaAula ? (moduloDaAula.cursoId || null) : null;
    atualizarCartoesFluxo();
    renderAulasCriadas();
  });
  iconesHoverBib(item, {
    onEditar: () => { editarAula(aula.id); abrirAcordeaoNovaAula(); },
    onExcluir: () => excluirAula(aula.id)
  });
  /* Drag & Drop restrito ao mesmo módulo (idsAulasDoGrupo). */
  item.addEventListener('dragstart', ev => { ev.stopPropagation(); arrastandoAulaId = aula.id; item.classList.add('arrastando'); });
  item.addEventListener('dragend', () => { item.classList.remove('arrastando'); arrastandoAulaId = null; });
  item.addEventListener('dragover', ev => { ev.preventDefault(); ev.stopPropagation(); item.classList.add('drag-over'); });
  item.addEventListener('dragleave', () => item.classList.remove('drag-over'));
  item.addEventListener('drop', ev => {
    ev.preventDefault(); ev.stopPropagation();
    item.classList.remove('drag-over');
    if (arrastandoAulaId === null || arrastandoAulaId === aula.id) return;
    const reordenadas = reordenarDentroDoGrupo(carregarAulas(), idsAulasDoGrupo, arrastandoAulaId, aula.id);
    salvarAulas(reordenadas);
    renderAulasCriadas();
    renderAlunoExerciciosLista();
  });
  list.appendChild(item);
  if (!expandida) return;

  const exs = aula.exercicios || [];
  if (!exs.length) return;
  exs.forEach((ex, i) => {
    const exSelecionado = ex.id === exercicioSelecionadoBibId;
    const exItem = document.createElement('button');
    exItem.type = 'button';
    exItem.className = 'aluno-ex-item checklist-sub-sub-item checklist-sub-sub-sub-item' + (exSelecionado ? ' on' : '');
    exItem.draggable = true;
    const alca = document.createElement('span'); alca.className = 'drag-handle'; alca.textContent = '⠿';
    alca.title = 'Arraste para reordenar';
    const exNome = exs.length > 1 ? `${i + 1}. ${ex.name}` : ex.name;
    exItem.appendChild(nomeComPrefixo(3, i === exs.length - 1, '🎯 ' + exNome));
    exItem.firstChild.title = ex.name;
    if (ex.videoUrl) {
      const vid = document.createElement('span'); vid.className = 'checklist-video-badge'; vid.textContent = '🎬'; vid.title = 'Este exercício tem vídeo';
      exItem.appendChild(vid);
    }
    const bpm = document.createElement('span'); bpm.textContent = (ex.bpm || 80) + ' BPM';
    exItem.insertBefore(alca, exItem.firstChild);
    exItem.appendChild(bpm);
    exItem.addEventListener('click', () => {
      exercicioSelecionadoBibId = exSelecionado ? null : ex.id;
      renderAulasCriadas();
    });
    iconesHoverBib(exItem, {
      onEditar: () => editarExercicioDaAula(aula.id, ex.id),
      onExcluir: () => excluirExercicioDaAula(aula.id, ex.id)
    });

    /* Reordenação por arrasto — aula JÁ SALVA, então persiste na hora
       (localStorage via storage.js), diferente do buffer em memória. */
    exItem.addEventListener('dragstart', ev => { ev.stopPropagation(); arrastandoAulaExIdx = i; exItem.classList.add('arrastando'); });
    exItem.addEventListener('dragend', () => { exItem.classList.remove('arrastando'); arrastandoAulaExIdx = null; });
    exItem.addEventListener('dragover', ev => { ev.preventDefault(); ev.stopPropagation(); exItem.classList.add('drag-over'); });
    exItem.addEventListener('dragleave', () => exItem.classList.remove('drag-over'));
    exItem.addEventListener('drop', ev => {
      ev.preventDefault(); ev.stopPropagation();
      exItem.classList.remove('drag-over');
      if (arrastandoAulaExIdx === null || arrastandoAulaExIdx === i) return;
      const aulas2 = carregarAulas();
      const aulaAtual = aulas2.find(a => a.id === aula.id);
      if (!aulaAtual) return;
      const [item2] = aulaAtual.exercicios.splice(arrastandoAulaExIdx, 1);
      aulaAtual.exercicios.splice(i, 0, item2);
      salvarAulas(aulas2);
      renderAulasCriadas();
      renderAlunoExerciciosLista();
    });

    list.appendChild(exItem);
  });
}

/* ---------------- Modo Aluno: alternância de layout (Foco de exibição) ----------------
   'video' = Player de Vídeo em destaque + texto embaixo, Braço/Notação
   recolhidos ("👁️ Vídeo/Teoria"); 'exercicio' = Braço/Tablatura ocupando
   quase toda a tela, vídeo vira um botão flutuante que abre um modal
   ("🎯 Exercício Prático"). Só classes no <body> — o CSS (ver
   body.aluno-foco-* em estilo.css) faz todo o resto do trabalho. */
export function ativarFocoVideo() {
  estado.alunoFoco = 'video';
  document.body.classList.remove('aluno-foco-exercicio');
  document.body.classList.add('aluno-foco-video', 'foco-video-ativo');
}

export function ativarFocoExercicio() {
  estado.alunoFoco = 'exercicio';
  document.body.classList.remove('aluno-foco-video', 'foco-video-ativo');
  document.body.classList.add('aluno-foco-exercicio');
}

/* Primeiro exercício "praticável" de uma aula, ou de qualquer aula de
   um módulo (a primeira que tiver ao menos um exercício) — usado pra
   decidir o alvo do gate de vídeo (ver ativarGateVideo abaixo). */
function primeiroExercicioDaAula(aula) {
  return aula && aula.exercicios && aula.exercicios.length ? aula.exercicios[0] : null;
}
function primeiroItemPraticavelDoModulo(moduloId) {
  const aulas = carregarAulas().filter(a => a.moduloId === moduloId);
  for (const a of aulas) {
    const ex = primeiroExercicioDaAula(a);
    if (ex) return { aulaId: a.id, exId: ex.id };
  }
  return null;
}

/* Liga o Modo Vídeo 100% Exclusivo com um "alvo" de prática — o que
   "🎸 Avançar para a Prática" deve carregar quando o aluno sair do
   vídeo. alvo null = item 100% teórico, sem nada pra praticar (o botão
   vira "✅ Concluir & Ir para o Próximo", ver atualizarBotaoAvancarPratica). */
function ativarGateVideo(alvoAulaId, alvoExId) {
  estado.gateAlvoAulaId = alvoAulaId;
  estado.gateAlvoExId = alvoExId;
  ativarFocoVideo();
  atualizarBotaoAvancarPratica();
}

/* Reflete no botão do painel de vídeo se há alvo de prática — "🎸
   Avançar para a Prática" (carrega o exercício-alvo) ou, num item 100%
   teórico, "✅ Concluir & Ir para o Próximo" (marca concluído se for um
   exercício sem notas, senão só avança — ver acionarBotaoGateVideo). */
function atualizarBotaoAvancarPratica() {
  const btn = $('avancarExercicioBtn');
  if (!btn) return;
  if (estado.gateAlvoExId != null) {
    btn.textContent = '🎸 Avançar para a Prática ➔';
    btn.dataset.acao = 'pratica';
  } else {
    btn.textContent = '✅ Concluir & Ir para o Próximo ➔';
    btn.dataset.acao = 'proximo';
  }
}

/* "🎸 Avançar para a Prática": sai do Modo Vídeo Exclusivo e carrega o
   exercício-alvo do gate — marcando-o em unlockedPractice ANTES de
   carregar, pra carregarExercicioAluno não reabrir o mesmo gate (ver
   lá embaixo). */
export function avancarParaPratica() {
  const exId = estado.gateAlvoExId;
  if (exId == null) return;
  if (!estado.unlockedPractice.includes(exId)) estado.unlockedPractice = [...estado.unlockedPractice, exId];
  if (estado.gateAlvoAulaId != null) estado.aulaAtivaId = estado.gateAlvoAulaId;
  carregarExercicioAluno(exId);
}

/* % de exercícios concluídos no curso a que uma aula pertence — "Sem
   módulo"/"Sem curso" conta só a própria aula (não tem curso pra somar
   com o resto). Usado no modal de fim de curso (progresso 100%). */
function progressoCurso(aulaId) {
  const aula = carregarAulas().find(a => a.id === aulaId);
  const modulo = aula && aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;
  const todasAulas = carregarAulas();
  const aulasDoCurso = modulo
    ? todasAulas.filter(a => { const m = a.moduloId ? carregarModulos().find(x => x.id === a.moduloId) : null; return m && m.cursoId === modulo.cursoId; })
    : (aula ? [aula] : []);
  let total = 0, concluidos = 0;
  aulasDoCurso.forEach(a => (a.exercicios || []).forEach(ex => {
    total++;
    if (exercicioConcluido(ex.id)) concluidos++;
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

/* "✅ Concluir & Ir para o Próximo": item 100% teórico (aula/módulo
   sem nenhum exercício, ou um exercício sem notas) — não há o que
   praticar, então só avança pro próximo item da árvore (mesma lógica
   de "Concluir Exercício & Próximo", ver proximoAulaComExercicios). */
function concluirGateEAvancar() {
  const aulaId = estado.aulaAtivaId;
  const proximo = aulaId ? proximoAulaComExercicios(aulaId) : null;
  if (!proximo) { abrirModalFimDeCurso(aulaId); return; }
  estado.aulaAtivaId = proximo.aulaId;
  carregarExercicioAluno(proximo.exId);
}

/* Único listener do botão do painel de vídeo (#avancarExercicioBtn) —
   despacha conforme o rótulo/estado atual definido por
   atualizarBotaoAvancarPratica. */
export function acionarBotaoGateVideo() {
  const btn = $('avancarExercicioBtn');
  if (btn && btn.dataset.acao === 'proximo') concluirGateEAvancar();
  else avancarParaPratica();
}

/* ---------------- Modo Aluno: seleção de Curso/Módulo/Aula/Exercício ---------------- */

/* Árvore "Aulas do Curso", 3 níveis próprios (Curso > Módulo > Aula,
   numerada dentro do módulo) — Nível 3 (🎯 Exercício Prático) fica no
   painel separado de baixo, ver renderAlunoExerciciosLista.
   Regra de Visibilidade: só cursos com status 'publicado' aparecem aqui
   (rascunhos ficam exclusivos do Modo Professor) — "Sem curso" continua
   sempre visível, já que não é uma publicação pendente, é conteúdo sem
   nenhum curso vinculado.
   Badge/checkbox/contagem/barra de cada aula são atualizados depois em
   place por atualizarStatusAulas() (gestorEstudos.js); aulas dentro de
   um módulo/curso recolhido simplesmente não têm linha no DOM até serem
   expandidas (atualizarStatusAulas já tolera isso, ver `if (!linha)
   return`).
   Ordem: carregarAulas() devolve mais nova primeiro (gerarAula usa
   unshift) — aqui invertemos pra cronológica (mais antiga primeiro). */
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
  renderAlunoExerciciosLista();
  atualizarStatusAulas();   /* preenche badges/contagem/barra logo na montagem */
}

/* Nível 0 (Curso, ou "Sem curso"): mesmo padrão do Módulo abaixo, mas
   sem badge de status (o Aluno só vê cursos publicados — não faz
   sentido mostrar o rótulo aqui). */
function renderGrupoCursoAluno(lista, curso, modulosDoCurso, todasAulas) {
  const id = curso ? curso.id : 'sem-curso';
  const expandido = cursoExpandidoAlunoId === id;
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'checklist-item checklist-curso' + (expandido ? ' on' : '');
  const nome = document.createElement('span'); nome.className = 'checklist-nome';
  nome.textContent = (curso ? '🎓 ' : '📂 ') + (curso ? curso.nome : 'Sem curso');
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

/* Nível 1 (Aluno): cabeçalho do módulo — só navegação, sem ações de
   editar/excluir (isso é tarefa do Professor, ver renderGrupoModuloBib).
   Um só módulo aberto por vez, independente da sanfona de aulas do
   Professor (moduloExpandidoAlunoId é a própria variável do Aluno). */
function renderGrupoModuloAluno(lista, modulo, aulasDoGrupo, ehUltimo) {
  const id = modulo ? modulo.id : 'sem-modulo';
  const expandido = moduloExpandidoAlunoId === id;
  const item = document.createElement('button');
  item.type = 'button';
  item.className = 'checklist-item checklist-modulo checklist-sub-item' + (expandido ? ' on' : '');
  item.appendChild(nomeComPrefixo(1, !!ehUltimo, (modulo ? '📁 ' : '📂 ') + (modulo ? modulo.nome : 'Sem módulo')));
  if (modulo && modulo.videoUrl) {
    const vid = document.createElement('span'); vid.className = 'checklist-video-badge'; vid.textContent = '🎬'; vid.title = 'Este módulo tem vídeo';
    item.appendChild(vid);
  }
  const qtd = document.createElement('span'); qtd.className = 'checklist-badge';
  qtd.textContent = `${aulasDoGrupo.length} aula${aulasDoGrupo.length === 1 ? '' : 's'}`;
  item.appendChild(qtd);
  item.addEventListener('click', () => {
    moduloExpandidoAlunoId = expandido ? null : id;
    renderAlunoAulas();
    if (!modulo) return;   /* grupo "Sem módulo": só navegação, sem vídeo/gate próprio */
    const { video, texto } = nivelAtivoEfetivo({ modulo, aula: null, ex: null });
    if (video.trim()) {
      const alvo = primeiroItemPraticavelDoModulo(modulo.id);
      atualizarVideoPlayer(video);
      atualizarTextoOrientacoes(texto);
      ativarGateVideo(alvo ? alvo.aulaId : null, alvo ? alvo.exId : null);
    } else {
      document.body.classList.remove('aluno-foco-video', 'aluno-foco-exercicio', 'foco-video-ativo');
    }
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
    const item2 = document.createElement('button');
    item2.type = 'button';
    item2.className = 'checklist-item checklist-sub-item checklist-sub-sub-item' + (aula.id === estado.aulaAtivaId ? ' on' : '');
    item2.dataset.aulaId = aula.id;
    const box = document.createElement('span'); box.className = 'checklist-box'; box.textContent = '☐';
    const numero = String(i + 1).padStart(2, '0');
    item2.appendChild(nomeComPrefixo(2, i === aulasDoGrupo.length - 1, `📄 ${numero}. ${aula.nome}`));
    item2.insertBefore(box, item2.firstChild);
    if (aula.videoUrl) {
      const vid = document.createElement('span'); vid.className = 'checklist-video-badge'; vid.textContent = '🎬'; vid.title = 'Esta aula tem vídeo';
      item2.appendChild(vid);
    }
    const badge = document.createElement('span'); badge.className = 'checklist-badge';
    item2.appendChild(badge);
    item2.addEventListener('click', () => selecionarAulaAluno(aula.id));
    lista.appendChild(item2);
  });
}

/* Nível 2: 🎯 Exercício Prático, um por item de aula.exercicios. Vídeo
   deixou de ser um nó separado — é atributo do próprio Módulo/Aula/
   Exercício (badge 🎬 quando tiver), e o Modo Vídeo Exclusivo abre
   sozinho ao selecionar qualquer um desses níveis que tenha vídeo (ver
   ativarGateVideo). Clicar num exercício troca o Foco de exibição do
   Modo Aluno — ver ativarFocoVideo/ativarFocoExercicio. Título
   "Selecione seu Exercício" só aparece depois que uma aula está
   escolhida. */
export function renderAlunoExerciciosLista() {
  const list = $('alunoExerciciosLista');
  if (!list) return;
  const titulo = $('alunoExerciciosTitulo');
  list.innerHTML = '';
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  if (titulo) titulo.style.display = aula ? '' : 'none';
  if (!aula) {
    list.innerHTML = '<div class="ex-empty">Selecione uma aula para ver os exercícios.</div>';
    return;
  }

  const exs = aula.exercicios || [];
  exs.forEach((ex, i) => {
    const concluido = exercicioConcluido(ex.id);
    const item = document.createElement('button');
    item.type = 'button';
    item.className = 'aluno-ex-item' + (ex.id === estado.exercicioSelecionadoAlunoId && estado.alunoFoco === 'exercicio' ? ' on' : '') +
      (concluido ? ' concluido' : '');
    const nome = exs.length > 1 ? `🎯 Exercício ${i + 1}: ${ex.name}` : `🎯 ${ex.name}`;
    const b = document.createElement('b'); b.textContent = nome; b.title = ex.name;
    const bpm = document.createElement('span'); bpm.textContent = (ex.bpm || 80) + ' BPM';
    item.append(b);
    if (ex.videoUrl) { const vid = document.createElement('span'); vid.className = 'checklist-video-badge'; vid.textContent = '🎬'; vid.title = 'Este exercício tem vídeo'; item.appendChild(vid); }
    if (concluido) { const check = document.createElement('span'); check.className = 'aluno-ex-check'; check.textContent = '✔'; check.title = 'Concluído'; item.appendChild(check); }
    item.append(bpm);
    item.addEventListener('click', () => carregarExercicioAluno(ex.id));
    list.appendChild(item);
  });
}

/* Aluno escolheu uma aula: aplica as metas dela às barras de progresso
   e recarrega a lista de exercícios. Se a aula (ou o módulo dela, por
   cascata) tiver vídeo, abre obrigatoriamente o Modo Vídeo Exclusivo
   antes de liberar a prática (gate); sem vídeo, vai direto pro layout
   normal de navegação, sem forçar o cinema à toa. */
export function selecionarAulaAluno(aulaId) {
  estado.aulaAtivaId = aulaId || null;
  estado.exercicioAtivoId = null;
  estado.exercicioSelecionadoAlunoId = null;
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  if (aula) {
    estado.metaDiariaMin = aula.metaDiariaMin || 20;
    estado.metaDiasSemana = aula.metaDiasSemana || 5;
  }
  /* destaca a linha escolhida no checklist (sem remontar a lista) —
     [data-aula-id] exclui os cabeçalhos de módulo (sem esse atributo),
     que não devem perder o "on" de expandido nesta troca. */
  document.querySelectorAll('#aulasLista .checklist-item[data-aula-id]').forEach(el =>
    el.classList.toggle('on', parseInt(el.dataset.aulaId) === estado.aulaAtivaId));
  renderAlunoExerciciosLista();
  atualizarPainelEstudos();
  atualizarBotaoConcluirExercicio();
  if (!aula) { document.body.classList.remove('aluno-foco-video', 'aluno-foco-exercicio', 'foco-video-ativo'); return; }
  const moduloDaAula = aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;
  const { video, texto } = nivelAtivoEfetivo({ modulo: moduloDaAula, aula, ex: null });
  atualizarVideoPlayer(video);
  atualizarTextoOrientacoes(texto);
  if (video.trim()) {
    const alvo = primeiroExercicioDaAula(aula);
    ativarGateVideo(alvo ? aula.id : null, alvo ? alvo.id : null);
  } else {
    document.body.classList.remove('aluno-foco-video', 'aluno-foco-exercicio', 'foco-video-ativo');
  }
}

/* Aluno escolheu um exercício dentro da aula ativa: carrega no editor
   (somente leitura no Modo Aluno) para tocar/praticar. Se o exercício
   tiver vídeo próprio (ou herdado por cascata) e ainda não tiver sido
   "destravado" nesta sessão (estado.unlockedPractice), abre o Modo
   Vídeo Exclusivo com o próprio exercício como alvo — "🎸 Avançar para
   a Prática" (ver avancarParaPratica) libera e mostra o braço/tablatura
   de verdade. exercicioSelecionadoAlunoId guarda essa escolha separado
   de exercicioAtivoId (que o professor pode zerar a qualquer momento
   com "Limpar"/"Nova Aula" sem afetar o aluno). */
export function carregarExercicioAluno(exId) {
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  const ex = aula && aula.exercicios.find(x => x.id === exId);
  if (!ex) return;
  aplicarExercicioNoEditor(ex);
  estado.exercicioSelecionadoAlunoId = exId;
  renderAlunoExerciciosLista();
  atualizarPainelEstudos();   /* barra de energia do novo exercício ativo acende na hora, sem esperar o tick */
  const moduloDoExercicio = aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;
  const { video, texto } = nivelAtivoEfetivo({ modulo: moduloDoExercicio, aula, ex });
  atualizarVideoPlayer(video);
  atualizarTextoOrientacoes(texto);
  if (video.trim() && !estado.unlockedPractice.includes(exId)) {
    ativarGateVideo(null, exId);   /* alvo = o próprio exercício — avançar só destrava e mostra ele mesmo */
    atualizarBotaoConcluirExercicio();
    return;
  }
  mostrarTutor(ex);   /* Beiss Teacher: balão com a dica do exercício, zoom só na primeira vez na sessão */
  ativarFocoExercicio();   /* 🎯 Exercício Prático: braço/tablatura em destaque, ver ativarFocoExercicio */
  atualizarBotaoConcluirExercicio();
}

/* "🗑️ Limpar Exercício": zera a timeline e o braço ativos, sem sair da
   aula selecionada (metas/lista continuam), liberando a tela para o
   aluno usar o metrônomo/tocar livremente entre exercícios. */
export function limparExercicioAluno() {
  if (estado.playing) stopPlayback();
  estado.labelMode = 'vazio';
  estado.events = []; estado.cursor = 0; estado.selectedEv = null;
  estado.exercicioAtivoId = null; estado.exercicioSelecionadoAlunoId = null;
  estado.anotacao = '';
  const ta = $('anotacaoInput'); if (ta) ta.value = '';
  renderTimeline();
  renderAlunoExerciciosLista();
  atualizarPainelEstudos();
  atualizarBotaoConcluirExercicio();
}

/* ---------------- Modo Aluno: conclusão de exercício + avanço guiado ----------------
   "✅ Concluir Exercício & Próximo": marca o exercício ativo como
   concluído (✔ na lista) e carrega automaticamente o próximo item da
   árvore do curso — mesma aula, depois próxima aula do módulo, depois
   próximo módulo do curso. Sem próximo (último item do curso), o botão
   já virou "🎉 Finalizar Curso!" (ver atualizarBotaoConcluirExercicio)
   e o clique abre o modal de parabéns em vez de tentar avançar. */

export function exercicioConcluido(id) {
  return estado.exerciciosConcluidos.includes(id);
}

function marcarExercicioConcluido(id) {
  if (estado.exerciciosConcluidos.includes(id)) return;
  estado.exerciciosConcluidos = [...estado.exerciciosConcluidos, id];
  gravarValor('btp_concluidos', estado.exerciciosConcluidos);
}

/* Próximo item da árvore a partir do exercício informado (sempre
   dentro do MESMO curso — nunca pula pra outro): próximo exercício da
   mesma aula → 1º exercício da próxima aula do mesmo módulo → 1º
   exercício da próxima aula com exercícios do próximo módulo do curso
   → null (fim do curso, ou aula "Sem módulo" — que não pertence a
   curso nenhum, então não tem "próximo módulo" pra buscar). */
/* Próxima aula COM exercícios a partir de uma aula qualquer (sempre
   dentro do MESMO curso — nunca pula pra outro): próxima aula do mesmo
   módulo → próxima aula com exercícios do próximo módulo do curso →
   null (fim do curso, ou aula "Sem módulo", que não pertence a curso
   nenhum e por isso não tem "próximo módulo" pra buscar). Compartilhada
   entre proximoItemDaArvore (âncora num exercício) e concluirGateEAvancar
   (âncora só na aula, sem exercício — item 100% teórico). */
function proximoAulaComExercicios(aulaAtualId) {
  const aulaAtual = carregarAulas().find(a => a.id === aulaAtualId);
  if (!aulaAtual) return null;
  const todasAulas = carregarAulas();
  const modulo = aulaAtual.moduloId ? carregarModulos().find(m => m.id === aulaAtual.moduloId) : null;
  const aulasDoModulo = modulo ? todasAulas.filter(a => a.moduloId === modulo.id) : todasAulas.filter(a => !a.moduloId);
  const idxAula = aulasDoModulo.findIndex(a => a.id === aulaAtualId);
  for (let i = idxAula + 1; i < aulasDoModulo.length; i++) {
    if (aulasDoModulo[i].exercicios && aulasDoModulo[i].exercicios.length) {
      return { aulaId: aulasDoModulo[i].id, exId: aulasDoModulo[i].exercicios[0].id };
    }
  }
  if (!modulo) return null;
  const modulosDoCurso = carregarModulos().filter(m => m.cursoId === modulo.cursoId);
  const idxModulo = modulosDoCurso.findIndex(m => m.id === modulo.id);
  for (let i = idxModulo + 1; i < modulosDoCurso.length; i++) {
    const aulasDoProxModulo = todasAulas.filter(a => a.moduloId === modulosDoCurso[i].id);
    for (const a of aulasDoProxModulo) {
      if (a.exercicios && a.exercicios.length) return { aulaId: a.id, exId: a.exercicios[0].id };
    }
  }
  return null;
}

/* Próximo item da árvore a partir do exercício informado (dentro da
   aula ativa): próximo exercício da mesma aula, senão delega pra
   proximoAulaComExercicios. */
function proximoItemDaArvore(exId) {
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  if (!aula) return null;
  const exs = aula.exercicios || [];
  const idxEx = exs.findIndex(e => e.id === exId);
  if (idxEx !== -1 && idxEx < exs.length - 1) {
    return { aulaId: aula.id, exId: exs[idxEx + 1].id };
  }
  return proximoAulaComExercicios(aula.id);
}

export function concluirExercicioEAvancar() {
  const exId = estado.exercicioSelecionadoAlunoId;
  if (exId == null) return;
  const aulaId = estado.aulaAtivaId;
  marcarExercicioConcluido(exId);
  const proximo = proximoItemDaArvore(exId);
  if (!proximo) {
    renderAlunoExerciciosLista();
    abrirModalFimDeCurso(aulaId);
    return;
  }
  estado.aulaAtivaId = proximo.aulaId;
  carregarExercicioAluno(proximo.exId);   /* já chama atualizarBotaoConcluirExercicio */
}

/* Reflete no botão do rodapé se o exercício ativo é o ÚLTIMO item do
   curso (troca o rótulo pra "🎉 Finalizar Curso!") — some por completo
   sem exercício selecionado (Foco Vídeo, ou nenhuma aula escolhida). */
function atualizarBotaoConcluirExercicio() {
  const btn = $('concluirExercicioBtn');
  if (!btn) return;
  const exId = estado.exercicioSelecionadoAlunoId;
  if (exId == null) { btn.style.display = 'none'; return; }
  btn.style.display = '';
  const ehUltimo = !proximoItemDaArvore(exId);
  btn.textContent = ehUltimo ? '🎉 Finalizar Curso!' : '✅ Concluir Exercício & Próximo ➔';
  btn.classList.toggle('btn-finalizar-curso', ehUltimo);
}
