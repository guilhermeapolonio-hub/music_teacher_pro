/* ================= Gestor: árvore (sidebar) + painel direito (mural) =================
   Layout de dois painéis: árvore compacta de navegação (Curso no topo +
   Módulos expansíveis/recolhíveis por chevron + Aulas clicáveis, SEM
   botões de editar/excluir — isso fica todo no painel direito) e o
   painel direito mostra o CONTEÚDO do item selecionado: breadcrumb no
   topo, ações de criar bloco, lista de itens da aula (editar/excluir/
   arrastar pra reordenar) e rodapé com contagem + Publicar. Substitui o
   antigo "mural" (curso+módulos+aulas todos expandidos simultaneamente
   na área central) — a lógica de CRUD por baixo (biblioteca.js) não
   muda nada, só a apresentação.

   Curso/Módulo/Aula reaproveitam as MESMAS gavetas de sempre
   (#gavetaCurso/#gavetaModulo/#gavetaAula, biblioteca.js) — em vez de
   duplicar formulário, o nó da gaveta é fisicamente relocado
   (appendChild) pro painel direito a cada render, exatamente como já
   era relocado pro card expandido do mural antigo. As 3 gavetas moram
   permanentemente em #gestorGavetas (sidebar) quando não estão
   expandidas em lugar nenhum — nunca são destruídas.

   Blocos de introdução (Curso/Módulo, só Texto/Vídeo) e blocos de Aula
   Texto/Vídeo usam o MESMO mini-form inline (formInlineIntro) — nunca
   navegam pro Estúdio. Bloco Exercício de Aula é o único que continua
   abrindo o Estúdio (Criar no estúdio/Usar existente/Abrir no Estúdio).

   Slot de exercício "Pendente" é estado DERIVADO (bloco exercicio com
   events vazio — nunca um flag).

   Sync: biblioteca.js dispara renderAulasCriadas() após toda mutação →
   callback registrado chama renderSeletoresGestor() → que chama
   renderEsqueletoAula() no fim. O "de brinde" de auto-avançar pro
   próximo nível (salvar Curso abre a gaveta Módulo em branco, salvar
   Módulo abre a gaveta Aula em branco — ver biblioteca.js) acontece
   DEPOIS desse render, então controles.js chama
   sincronizarExpansaoMural() logo após cada clique de Salvar pra
   detectar a gaveta recém-aberta e relocá-la pro lugar certo.

   Estado de navegação (módulo-local, não em estado.js — mesmo padrão já
   usado pra cursoExpandidoAlunoId em biblioteca.js):
   - expandidoChave: qual GAVETA/mini-form está aberto no painel direito
     ('curso' | 'modulo:<id>' | 'novo-modulo' | 'aula:<id>' |
     'novo-aula:<moduloId>' | 'bloco:<id>' | null). 'bloco:<id>' é
     diferente dos outros: não troca a VISÃO inteira do painel, só abre
     o mini-form inline daquele item específico dentro da lista.
   - aulaBrowseId: qual aula está sendo NAVEGADA (visão padrão do painel
     direito — breadcrumb+ações+lista+rodapé) quando nenhuma gaveta está
     aberta.
   - modulosColapsados: quais módulos estão RECOLHIDOS na árvore (default
     é expandido — só guarda os recolhidos, sem precisar popular nada ao
     criar um módulo novo). */

import { $ } from './dom.js';
import { estado } from './estado.js';
import {
  carregarAulas, carregarCursos, carregarModulos,
  salvarAulas, salvarCursos, salvarModulos
} from './storage.js';
import {
  selecionarBlocoProfessor, criarBloco, renomearBloco, excluirBloco, moverBlocoParaPosicao,
  blocosExercicioDaAula, abrirGaveta, fecharTodasGavetas,
  carregarCursoNaGaveta, carregarModuloNaGaveta, editarAula, iniciarNovaAulaNoModuloAtivo,
  excluirModulo, excluirAula, definirPctExercicio, publicarCursoAtivo
} from './biblioteca.js';
import { armarSelecaoExercicio } from './seletoresGestor.js';

export const BTP_SLOT_ORIGEM = 'btp_slot_origem';

const ICONE_TIPO = { texto: '📖', video: '🎬', exercicio: '🎸' };
const GAVETA_IDS = { curso: 'gavetaCurso', modulo: 'gavetaModulo', aula: 'gavetaAula' };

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

/* ---- Estado de navegação (ver comentário do topo do arquivo) ---- */
let expandidoChave = null;
const ehExpandido = chave => expandidoChave === chave;
let aulaBrowseId = null;
const modulosColapsados = new Set();

function slotGaveta(nivel) { return $(GAVETA_IDS[nivel]); }

/* Antes de qualquer reconstrução do painel: as 3 gavetas voltam pro
   holder fixo da sidebar — nunca ficam órfãs no meio de um
   innerHTML='' do painel que está sendo reconstruído. */
function recolherGavetasProHolder() {
  const holder = $('gestorGavetas');
  if (!holder) return;
  Object.values(GAVETA_IDS).forEach(id => {
    const el = $(id);
    if (el && el.parentElement !== holder) holder.appendChild(el);
  });
}

/* Popula + abre a gaveta correspondente à chave recém-expandida — só
   chamada uma vez, no momento do clique (nunca durante o render, pra
   nunca sobrescrever o que o professor já digitou num render
   subsequente motivado por outra coisa, tipo um drag-and-drop). */
function popularGavetaParaChave(chave) {
  if (chave === 'curso') { carregarCursoNaGaveta(); abrirGaveta('curso'); return; }
  if (chave === 'novo-modulo') {
    carregarModuloNaGaveta('');
    const sel = $('moduloCursoSelect'); if (sel) sel.value = estado.cursoAtivoId ? String(estado.cursoAtivoId) : '';
    abrirGaveta('modulo');
    return;
  }
  if (chave.startsWith('modulo:')) {
    const id = parseInt(chave.slice(7), 10);
    const modulo = carregarModulos().find(m => m.id === id);
    carregarModuloNaGaveta(String(id));
    abrirGaveta('modulo');
    estado.moduloAtivoId = id;
    if (modulo) estado.cursoAtivoId = modulo.cursoId || estado.cursoAtivoId;
    return;
  }
  if (chave.startsWith('novo-aula:')) {
    const moduloId = chave.slice(10);
    iniciarNovaAulaNoModuloAtivo();
    const sel = $('aulaModuloSelect'); if (sel) sel.value = moduloId;
    abrirGaveta('aula');
    return;
  }
  if (chave.startsWith('aula:')) {
    editarAula(parseInt(chave.slice(5), 10));
    return;
  }
  /* 'bloco:<id>' — sem gaveta envolvida, é um mini-form inline. */
}

export function expandir(chave) {
  if (expandidoChave === chave) { fecharCardExpandido(); return; }
  expandidoChave = chave;
  /* Selecionar uma aula pra edição (gaveta) também a torna a aula em
     NAVEGAÇÃO — fechar a gaveta depois cai direto na visão de conteúdo
     dela, em vez de voltar pro estado vazio. */
  if (chave.startsWith('aula:')) aulaBrowseId = parseInt(chave.slice(5), 10);
  fecharTodasGavetas();
  popularGavetaParaChave(chave);
  renderEsqueletoAula();
}

/* Fecha qualquer gaveta/mini-form aberto — usado pelo "×" nativo das
   gavetas (controles.js) e por clique fora/Escape (ver
   inicializarEsqueletoAula). */
export function fecharCardExpandido() {
  if (!expandidoChave) return;
  expandidoChave = null;
  fecharTodasGavetas();
  renderEsqueletoAula();
}

/* Detecta o "de brinde" de auto-avanço de biblioteca.js (salvar Curso
   abre a gaveta Módulo em branco; salvar Módulo abre a gaveta Aula em
   branco) DEPOIS que a gaveta já foi populada/aberta por ela mesma —
   só reloca a chave de expansão pro lugar certo, nunca repopula. Chamada
   por controles.js logo após cada clique de Salvar/Publicar. */
export function sincronizarExpansaoMural() {
  const aberta = Object.entries(GAVETA_IDS).find(([, id]) => {
    const g = $(id);
    return g && g.style.display !== 'none';
  });
  if (!aberta) { if (expandidoChave) fecharCardExpandido(); return; }
  const [nivel] = aberta;
  if (nivel === 'curso') expandidoChave = 'curso';
  else if (nivel === 'modulo') expandidoChave = 'novo-modulo';
  else if (nivel === 'aula') {
    const sel = $('aulaModuloSelect');
    expandidoChave = 'novo-aula:' + (sel && sel.value ? sel.value : '');
  }
  renderEsqueletoAula();
}

/* ---- CRUD de blocos de INTRODUÇÃO/TEXTO-VÍDEO — genérico sobre os 3
   containers (curso/módulo/aula compartilham a MESMA forma de bloco
   texto/vídeo: {id,tipo,nome,conteudo|videoUrl}). Blocos exercicio de
   aula continuam exclusivos do CRUD de biblioteca.js (import acima). ---- */
const STORES_INTRO = {
  curso: { carregar: carregarCursos, salvar: salvarCursos },
  modulo: { carregar: carregarModulos, salvar: salvarModulos },
  aula: { carregar: carregarAulas, salvar: salvarAulas }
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

function salvarConteudoIntro(tipoContainer, id, blocoId, valor) {
  mutarIntro(tipoContainer, id, item => {
    const b = item.blocos.find(x => x.id === blocoId);
    if (!b) return;
    if (b.tipo === 'video') b.videoUrl = valor.trim();
    else b.conteudo = valor;
  });
}

/* Mini-form inline de conteúdo: textarea pro texto, input de URL pro
   vídeo — salva no botão, sem abrir o Estúdio. Usado por blocos de
   introdução (curso/módulo) E por blocos texto/vídeo de aula. */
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
    campo.placeholder = 'Conteúdo do texto…';
    campo.value = bloco.conteudo || '';
  }
  campo.className = 'esq-intro-campo';
  wrap.appendChild(campo);
  wrap.appendChild(botao('esq-cta', '💾 Salvar', 'Salvar o conteúdo deste bloco',
    () => salvarConteudoIntro(tipoContainer, containerId, bloco.id, campo.value)));
  return wrap;
}

/* ---- Drag-and-drop nativo (Módulos/Aulas na árvore, Blocos na lista do
   painel direito) — reordena dentro do mesmo pai. ---- */
let arrastando = null;   /* { tipo:'modulo'|'aula'|'bloco', id, moduloId?, aulaId? } */

function reordenarNaLista(carregar, salvar, idOrigem, idDestino) {
  const lista = carregar();
  const origemIdx = lista.findIndex(x => x.id === idOrigem);
  if (origemIdx === -1) return;
  const [item] = lista.splice(origemIdx, 1);
  let destinoIdx = lista.findIndex(x => x.id === idDestino);
  if (destinoIdx === -1) destinoIdx = lista.length;
  lista.splice(destinoIdx, 0, item);
  salvar(lista);
}

/* Item ARRASTÁVEL (draggable=true) que também aceita drop de outros
   itens iguais — usado pelas linhas de módulo/aula/bloco. */
function aplicarDrag(el, info, aceita, aoSoltar) {
  el.draggable = true;
  el.addEventListener('dragstart', ev => {
    arrastando = info;
    el.classList.add('arrastando');
    ev.dataTransfer.effectAllowed = 'move';
  });
  el.addEventListener('dragend', () => { el.classList.remove('arrastando'); arrastando = null; });
  aplicarDropZone(el, aceita, aoSoltar);
}

/* Zona que só RECEBE drop (não é ela mesma arrastável) — usada pela
   área da lista abaixo do último item, pra soltar "no fim". */
function aplicarDropZone(el, aceita, aoSoltar) {
  el.addEventListener('dragover', ev => {
    if (arrastando && aceita(arrastando)) { ev.preventDefault(); el.classList.add('drag-over'); }
  });
  el.addEventListener('dragleave', () => el.classList.remove('drag-over'));
  el.addEventListener('drop', ev => {
    ev.preventDefault();
    el.classList.remove('drag-over');
    if (!arrastando || !aceita(arrastando)) return;
    aoSoltar(arrastando);
    arrastando = null;
  });
}

/* ---- Painel direito: visão de conteúdo da AULA (breadcrumb, ações,
   lista de itens com editar/excluir/arrastar, rodapé) ---- */

function breadcrumb(partes, acoes) {
  const cab = document.createElement('div');
  cab.className = 'gp-breadcrumb';
  const trilha = document.createElement('div');
  trilha.className = 'gp-breadcrumb-trilha';
  partes.forEach((p, i) => {
    if (i > 0) { const sep = document.createElement('span'); sep.className = 'gp-breadcrumb-sep'; sep.textContent = '·'; trilha.appendChild(sep); }
    const span = document.createElement('span'); span.textContent = p; trilha.appendChild(span);
  });
  cab.appendChild(trilha);
  if (acoes && acoes.length) {
    const wrap = document.createElement('span');
    wrap.className = 'gp-breadcrumb-acoes';
    acoes.forEach(a => wrap.appendChild(botao('esq-mini', a.icone, a.titulo, a.onClick)));
    cab.appendChild(wrap);
  }
  return cab;
}

function linhaItemAula(aula, bloco, index, total) {
  const chave = 'bloco:' + bloco.id;
  const linha = document.createElement('div');
  linha.className = `gp-item gp-item-${bloco.tipo}`;

  const handle = document.createElement('span');
  handle.className = 'gp-item-handle icone-mono';
  handle.textContent = '⠿';
  handle.title = 'Arraste para reordenar';
  linha.appendChild(handle);

  const cab = document.createElement('div');
  cab.className = 'gp-item-cab';
  const icone = document.createElement('span');
  icone.className = 'gp-item-icone icone-mono';
  icone.textContent = ICONE_TIPO[bloco.tipo] || '▪';
  cab.appendChild(icone);
  const nome = document.createElement('span');
  nome.className = 'gp-item-nome';
  nome.textContent = nomeDoBloco(bloco);
  nome.title = nomeDoBloco(bloco);
  cab.appendChild(nome);
  if (ehSlotPendente(bloco)) {
    const badge = document.createElement('span');
    badge.className = 'esq-badge-pendente';
    badge.textContent = 'Pendente';
    badge.title = 'Slot reservado — o exercício ainda não foi criado/anexado';
    cab.appendChild(badge);
  }
  /* Chip de percentual do tempo (só bloco-exercício — a soma da aula
     fecha sempre em 100, ver definirPctExercicio em biblioteca.js). Com
     1 exercício só, 100% fixo (sem edição). */
  if (bloco.tipo === 'exercicio') {
    const totalExs = blocosExercicioDaAula(aula).length;
    const wrap = document.createElement('label');
    wrap.className = 'esq-pct';
    wrap.title = 'Percentual do tempo de prática da Aula reservado a este exercício — a soma dos exercícios da aula fecha sempre em 100%';
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '1';
    input.max = totalExs === 1 ? '100' : String(100 - (totalExs - 1));
    input.value = typeof bloco.pct === 'number' ? bloco.pct : '';
    if (totalExs === 1) { input.value = '100'; input.disabled = true; }
    input.addEventListener('change', () => definirPctExercicio(aula.id, bloco.id, parseInt(input.value)));
    wrap.addEventListener('click', ev => ev.stopPropagation());
    wrap.appendChild(input);
    wrap.appendChild(document.createTextNode('%'));
    cab.appendChild(wrap);
  }
  cab.addEventListener('click', () => expandir(chave));
  linha.appendChild(cab);

  const acoes = document.createElement('span');
  acoes.className = 'gp-item-acoes';
  acoes.appendChild(botao('esq-mini', '✏️', 'Renomear', () => renomearBloco(aula.id, bloco.id)));
  acoes.appendChild(botao('esq-mini', '🗑️', 'Excluir', () => excluirBloco(aula.id, bloco.id)));
  linha.appendChild(acoes);

  aplicarDrag(linha, { tipo: 'bloco', id: bloco.id, aulaId: aula.id },
    a => a.tipo === 'bloco' && a.aulaId === aula.id && a.id !== bloco.id,
    a => { moverBlocoParaPosicao(aula.id, a.id, bloco.id); });

  if (ehExpandido(chave)) {
    const exp = document.createElement('div');
    exp.className = 'gp-item-expandido';
    if (ehSlotPendente(bloco)) {
      exp.appendChild(botao('esq-cta esq-cta-criar', '➔ Criar no estúdio',
        'Abre o Estúdio em branco pra criar o exercício deste slot — ao salvar, volta pro Gestor', () => {
          sessionStorage.setItem(BTP_SLOT_ORIGEM, String(bloco.id));
          selecionarBlocoProfessor(aula.id, bloco.id);
        }));
      exp.appendChild(botao('esq-cta', '📚 Usar existente',
        'Escolhe um exercício já salvo na Biblioteca da sidebar — uma CÓPIA é anexada a este slot',
        () => armarSelecaoExercicio(aula.id, bloco.id)));
    } else if (bloco.tipo === 'exercicio') {
      exp.appendChild(botao('esq-cta', '➔ Abrir no Estúdio', 'Edita o exercício no Estúdio',
        () => selecionarBlocoProfessor(aula.id, bloco.id)));
    } else {
      exp.appendChild(formInlineIntro('aula', aula.id, bloco));
    }
    linha.appendChild(exp);
  }
  return linha;
}

function rodapeAula(aula) {
  const rodape = document.createElement('div');
  rodape.className = 'gp-rodape';
  const blocos = aula.blocos || [];
  const contagem = document.createElement('span');
  contagem.className = 'gp-rodape-contagem';
  contagem.textContent = `${blocos.length} ite${blocos.length === 1 ? 'm' : 'ns'}`;
  rodape.appendChild(contagem);
  const curso = estado.cursoAtivoId != null ? carregarCursos().find(c => c.id === estado.cursoAtivoId) : null;
  const publicarBtn = botao('btn play', curso && curso.status === 'publicado' ? '✓ Publicado' : '🚀 Publicar Curso',
    'Publica o curso inteiro pro Modo Prática', publicarCursoAtivo);
  rodape.appendChild(publicarBtn);
  return rodape;
}

function renderPainelAula(aula) {
  const modulo = aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;
  const painel = document.createElement('div');
  painel.className = 'gp-painel-aula';
  painel.appendChild(breadcrumb([modulo ? modulo.nome : 'Sem módulo', aula.nome || 'Sem nome'], [
    { icone: '✏️', titulo: 'Editar dados da aula', onClick: () => expandir('aula:' + aula.id) },
    { icone: '🗑️', titulo: 'Excluir aula', onClick: () => excluirAula(aula.id) }
  ]));

  const acoes = document.createElement('div');
  acoes.className = 'gp-acoes';
  [['exercicio', '➕ Exercício'], ['texto', '➕ Texto'], ['video', '➕ Vídeo']].forEach(([t, rotulo]) => {
    acoes.appendChild(botao('btn ghost', rotulo, `Adicionar bloco de ${t} ao fim da aula`,
      () => criarBloco(aula.id, t, false)));
  });
  painel.appendChild(acoes);

  const lista = document.createElement('div');
  lista.className = 'gp-lista';
  const blocos = aula.blocos || [];
  blocos.forEach((bloco, i) => lista.appendChild(linhaItemAula(aula, bloco, i, blocos.length)));
  if (!blocos.length) {
    const vazio = document.createElement('p');
    vazio.className = 'esq-vazio';
    vazio.textContent = 'Aula ainda sem itens — monte o esqueleto adicionando Exercício, Texto e Vídeo acima.';
    lista.appendChild(vazio);
  }
  /* solta no FIM da lista (depois do último item) — a área livre abaixo
     das linhas aceita o drop sem "id vizinho" (moverBlocoParaPosicao
     com alvo null joga pro fim do array). */
  aplicarDropZone(lista, a => a && a.tipo === 'bloco' && a.aulaId === aula.id,
    a => { moverBlocoParaPosicao(aula.id, a.id, null); });
  painel.appendChild(lista);

  painel.appendChild(rodapeAula(aula));
  return painel;
}

/* Blocos de INTRODUÇÃO (Texto/Vídeo, Curso OU Módulo) — mesmo mini-form
   inline dos blocos de aula (formInlineIntro), reaproveitado aqui pros
   dois níveis que têm "abertura" antes do conteúdo principal. */
function renderIntroBlocos(tipoContainer, item, rotuloContexto) {
  const wrap = document.createElement('div');
  const introWrap = document.createElement('div');
  introWrap.className = 'esq-lista';
  const blocos = item.blocos || [];
  blocos.forEach(bloco => {
    const linha = document.createElement('div');
    linha.className = `esq-bloco esq-bloco-${bloco.tipo}`;
    const cab = document.createElement('div');
    cab.className = 'mural-bloco-cab';
    const icone = document.createElement('span'); icone.className = 'esq-bloco-icone icone-mono'; icone.textContent = ICONE_TIPO[bloco.tipo] || '▪';
    const nome = document.createElement('span'); nome.className = 'esq-bloco-nome'; nome.textContent = nomeDoBloco(bloco); nome.title = nomeDoBloco(bloco);
    cab.append(icone, nome);
    cab.addEventListener('click', () => expandir('bloco:' + bloco.id));
    linha.appendChild(cab);
    const acoes = document.createElement('span'); acoes.className = 'esq-bloco-acoes';
    acoes.appendChild(botao('esq-mini', '✏️', 'Renomear', () => renomearBlocoIntro(tipoContainer, item.id, bloco.id)));
    acoes.appendChild(botao('esq-mini', '🗑️', 'Excluir bloco', () => excluirBlocoIntro(tipoContainer, item.id, bloco.id)));
    linha.appendChild(acoes);
    if (ehExpandido('bloco:' + bloco.id)) {
      const exp = document.createElement('div'); exp.className = 'mural-expandido';
      exp.appendChild(formInlineIntro(tipoContainer, item.id, bloco));
      linha.appendChild(exp);
    }
    introWrap.appendChild(linha);
  });
  if (!blocos.length) {
    const vazio = document.createElement('p'); vazio.className = 'esq-vazio';
    vazio.textContent = `Sem blocos de introdução ainda — um Texto ou Vídeo de abertura aparece pro aluno antes ${rotuloContexto}.`;
    introWrap.appendChild(vazio);
  }
  wrap.appendChild(introWrap);
  const rodape = document.createElement('div');
  rodape.className = 'esq-rodape';
  [['texto', '➕ Texto'], ['video', '➕ Vídeo']].forEach(([t, rotulo]) => {
    rodape.appendChild(botao('btn ghost esq-add', rotulo, `Adicionar ${t} de introdução`,
      () => criarBlocoIntro(tipoContainer, item.id, t)));
  });
  wrap.appendChild(rodape);
  return wrap;
}

function renderPainelModulo(modulo) {
  const painel = document.createElement('div');
  painel.className = 'gp-painel-modulo';
  painel.appendChild(breadcrumb([modulo.nome || 'Sem nome'], [
    { icone: '🗑️', titulo: 'Excluir módulo', onClick: () => excluirModulo(modulo.id) }
  ]));
  const g = slotGaveta('modulo');
  if (g) painel.appendChild(g);
  painel.appendChild(renderIntroBlocos('modulo', modulo, 'das aulas deste módulo'));
  return painel;
}

function renderPainelCurso(curso) {
  const painel = document.createElement('div');
  painel.className = 'gp-painel-curso';
  painel.appendChild(breadcrumb([curso ? curso.nome : '➕ Novo Curso'], []));
  const g = slotGaveta('curso');
  if (g) painel.appendChild(g);
  if (curso) painel.appendChild(renderIntroBlocos('curso', curso, 'dos módulos deste curso'));
  return painel;
}

/* ---- Render principal do painel direito ---- */

function renderPainelDireito() {
  const painel = $('esqueletoAulaPanel');
  if (!painel) return;
  painel.innerHTML = '';

  /* Blindagem contra estado obsoleto (item selecionado excluído em
     outro fluxo) — normaliza antes de decidir o que mostrar. */
  if (aulaBrowseId != null && !carregarAulas().some(a => a.id === aulaBrowseId)) aulaBrowseId = null;

  if (expandidoChave === 'curso') { painel.appendChild(renderPainelCurso(estado.cursoAtivoId != null ? carregarCursos().find(c => c.id === estado.cursoAtivoId) : null)); return; }
  if (expandidoChave === 'novo-modulo' || (expandidoChave && expandidoChave.startsWith('modulo:'))) {
    const id = expandidoChave.startsWith('modulo:') ? parseInt(expandidoChave.slice(7), 10) : null;
    const modulo = id != null ? carregarModulos().find(m => m.id === id) : { nome: '➕ Novo Módulo', blocos: [] };
    if (modulo) { painel.appendChild(renderPainelModulo(modulo)); return; }
  }
  if (expandidoChave && (expandidoChave.startsWith('novo-aula:') || expandidoChave.startsWith('aula:'))) {
    const painelGaveta = document.createElement('div');
    painelGaveta.className = 'gp-painel-aula-edit';
    const moduloId = expandidoChave.startsWith('aula:')
      ? (carregarAulas().find(a => a.id === parseInt(expandidoChave.slice(5), 10)) || {}).moduloId
      : parseInt(expandidoChave.slice(10), 10) || null;
    const modulo = moduloId ? carregarModulos().find(m => m.id === moduloId) : null;
    painelGaveta.appendChild(breadcrumb([modulo ? modulo.nome : 'Sem módulo', expandidoChave.startsWith('aula:') ? 'Editar aula' : '➕ Nova Aula'], []));
    const g = slotGaveta('aula');
    if (g) painelGaveta.appendChild(g);
    painel.appendChild(painelGaveta);
    return;
  }

  if (aulaBrowseId != null) {
    const aula = carregarAulas().find(a => a.id === aulaBrowseId);
    if (aula) { painel.appendChild(renderPainelAula(aula)); return; }
  }

  const vazio = document.createElement('div');
  vazio.className = 'gp-vazio';
  const msg = document.createElement('p');
  msg.className = 'esq-vazio';
  msg.textContent = 'Selecione uma aula na árvore ao lado.';
  vazio.appendChild(msg);
  painel.appendChild(vazio);
}

/* ---- Árvore (sidebar): Módulos expansíveis + Aulas ---- */

function linhaModulo(modulo, aulasDoModulo) {
  const wrap = document.createElement('div');
  wrap.className = 'arv-modulo-wrap';
  const colapsado = modulosColapsados.has(modulo.id);

  const linha = document.createElement('div');
  linha.className = 'arv-item arv-modulo';
  const chevron = document.createElement('span');
  chevron.className = 'arv-chevron icone-mono' + (colapsado ? '' : ' arv-chevron-aberto');
  chevron.textContent = '▸';
  chevron.title = colapsado ? 'Expandir módulo' : 'Recolher módulo';
  chevron.addEventListener('click', ev => {
    ev.stopPropagation();
    if (modulosColapsados.has(modulo.id)) modulosColapsados.delete(modulo.id); else modulosColapsados.add(modulo.id);
    renderEsqueletoAula();
  });
  linha.appendChild(chevron);
  const nome = document.createElement('span');
  nome.className = 'arv-nome';
  nome.textContent = modulo.nome || 'Sem nome';
  linha.appendChild(nome);
  const badge = document.createElement('span');
  badge.className = 'arv-badge';
  badge.textContent = String(aulasDoModulo.length);
  linha.appendChild(badge);
  linha.addEventListener('click', () => expandir('modulo:' + modulo.id));
  aplicarDrag(linha, { tipo: 'modulo', id: modulo.id },
    a => a.tipo === 'modulo' && a.id !== modulo.id,
    a => { reordenarNaLista(carregarModulos, salvarModulos, a.id, modulo.id); renderEsqueletoAula(); });
  wrap.appendChild(linha);

  if (!colapsado) {
    const aulasWrap = document.createElement('div');
    aulasWrap.className = 'arv-filhos';
    aulasDoModulo.forEach(aula => {
      const linhaAula = document.createElement('div');
      linhaAula.className = 'arv-item arv-aula' + (aulaBrowseId === aula.id ? ' arv-ativo' : '');
      const nomeAula = document.createElement('span');
      nomeAula.className = 'arv-nome';
      nomeAula.textContent = aula.nome || 'Sem nome';
      linhaAula.appendChild(nomeAula);
      linhaAula.addEventListener('click', () => { aulaBrowseId = aula.id; if (expandidoChave) fecharTodasGavetas(); expandidoChave = null; renderEsqueletoAula(); });
      aplicarDrag(linhaAula, { tipo: 'aula', id: aula.id, moduloId: aula.moduloId || null },
        a => a.tipo === 'aula' && a.id !== aula.id && a.moduloId === (aula.moduloId || null),
        a => { reordenarNaLista(carregarAulas, salvarAulas, a.id, aula.id); renderEsqueletoAula(); });
      aulasWrap.appendChild(linhaAula);
    });
    aulasWrap.appendChild(botao('btn ghost fc-mini arv-add', '➕ Nova aula', 'Adicionar uma aula a este módulo',
      () => expandir('novo-aula:' + modulo.id)));
    wrap.appendChild(aulasWrap);
  }
  return wrap;
}

export function renderArvoreGestor() {
  const raiz = $('arvoreGestor');
  if (!raiz) return;
  raiz.innerHTML = '';
  const curso = estado.cursoAtivoId != null ? carregarCursos().find(c => c.id === estado.cursoAtivoId) : null;
  if (!curso) {
    const msg = document.createElement('p');
    msg.className = 'esq-vazio';
    msg.textContent = 'Escolha ou crie um curso acima pra montar a árvore.';
    raiz.appendChild(msg);
    return;
  }
  const modulos = carregarModulos().filter(m => m.cursoId === curso.id);
  const todasAulas = carregarAulas();
  const lista = document.createElement('div');
  lista.className = 'arv-lista';
  modulos.forEach(modulo => {
    const aulasDoModulo = todasAulas.filter(a => a.moduloId === modulo.id);
    lista.appendChild(linhaModulo(modulo, aulasDoModulo));
  });
  raiz.appendChild(lista);
  raiz.appendChild(botao('btn ghost fc-mini arv-add arv-add-modulo', '➕ Novo módulo', 'Adicionar um módulo a este curso',
    () => expandir('novo-modulo')));
}

/* ---- Render combinado (mantém o nome exportado de sempre — chamado
   por biblioteca.js/seletoresGestor.js/controles.js a cada mutação) ---- */
export function renderEsqueletoAula() {
  recolherGavetasProHolder();
  const curso = estado.cursoAtivoId != null ? carregarCursos().find(c => c.id === estado.cursoAtivoId) : null;
  /* Sem curso ativo: força a gaveta de Curso aberta pra um primeiro
     convite direto (mesmo comportamento de sempre), só quando nada mais
     estiver em edição. */
  if (!curso && expandidoChave === null) {
    expandidoChave = 'curso';
    fecharTodasGavetas();
    popularGavetaParaChave('curso');
  }
  renderArvoreGestor();
  renderPainelDireito();
}

/* Sync residual: a entrada na rota #gestor (inclusive o retorno
   automático do slot vindo do Estúdio) re-renderiza. Clique fora de
   qualquer gaveta/mini-form aberto ou Escape fecham (ver expandir/
   fecharCardExpandido). */
export function inicializarEsqueletoAula() {
  window.addEventListener('hashchange', () => {
    if ((location.hash || '') === '#gestor') setTimeout(renderEsqueletoAula, 0);
  });
  /* "Clique fora fecha" só deve considerar fora dos DOIS painéis (árvore
     + painel direito) — qualquer clique DENTRO deles (inclusive nos
     blocos de introdução do módulo/curso, no "Salvar" da própria
     gaveta — cujo nó pode já ter sido relocado de volta pro holder da
     sidebar ANTES desse clique terminar de borbulhar até o document,
     ver sincronizarExpansaoMural) nunca fecha a visão que acabou de
     abrir. CAPTURE (não bubble): a maioria dos cliques daqui dentro
     (módulo/aula/bloco na árvore, "+ Texto"/"+ Vídeo" de introdução)
     reconstrói a própria árvore/painel (innerHTML='') como reação ao
     clique — na fase de bubble o alvo original já estaria ÓRFÃO
     (destacado da árvore reconstruída) quando o evento alcançasse o
     document, e ev.target.closest(...) falharia mesmo pra um clique
     genuinamente "de dentro". Em capture a checagem roda ANTES dessa
     mutação, contra a árvore ainda intacta. Só o botão "✖" nativo de
     cada gaveta e o Escape fecham de propósito. */
  document.addEventListener('click', ev => {
    if (!expandidoChave) return;
    if (ev.target.closest('#esqueletoAulaPanel') || ev.target.closest('#arvoreGestor')
      || ev.target.closest('.fluxo-gaveta')) return;
    fecharCardExpandido();
  }, true);
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && expandidoChave) fecharCardExpandido();
  });
  renderEsqueletoAula();
}
