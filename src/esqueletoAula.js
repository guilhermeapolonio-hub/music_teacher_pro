/* ================= Mural do Curso (vista Gestor) =================
   Área central do #gestor: o curso ATIVO (estado.cursoAtivoId, trocado
   pelo seletor "Curso" da sidebar) inteiro de uma vez — card do Curso
   no topo + blocos de introdução, cada Módulo em sequência com suas
   Aulas aninhadas embaixo e os blocos de cada Aula. Tudo visível
   simultaneamente; só os CAMPOS DE EDIÇÃO de um card ficam escondidos
   até o clique (estado de expansão único — ver expandidoChave abaixo).

   Módulos e Aulas são reordenáveis por drag-and-drop nativo (dentro do
   mesmo pai: módulo entre módulos do mesmo curso, aula entre aulas do
   mesmo módulo) — ver aplicarDragModulo/aplicarDragAula. Curso não
   arrasta.

   Curso/Módulo/Aula reaproveitam as MESMAS gavetas de sempre
   (#gavetaCurso/#gavetaModulo/#gavetaAula, biblioteca.js) — em vez de
   duplicar formulário, o nó da gaveta é fisicamente relocado
   (appendChild) pro slot do card expandido a cada render. As 3 gavetas
   moram permanentemente em #gestorGavetas (sidebar) quando não estão
   expandidas em nenhum card — nunca são destruídas.

   Blocos de introdução (Curso/Módulo, só Texto/Vídeo) e blocos de Aula
   Texto/Vídeo usam o MESMO mini-form inline (formInlineIntro) — nunca
   navegam pro Estúdio, então nunca disparam o MutationObserver de
   data-bloco-tipo do router. Bloco Exercício de Aula é o único que
   continua abrindo o Estúdio (Criar no estúdio/Usar existente/Abrir no
   Estúdio) — é o único tipo que realmente precisa do braço/timeline.

   Slot de exercício "Pendente" é estado DERIVADO (bloco exercicio com
   events vazio — nunca um flag: o replace integral de
   salvarAlteracoesBloco destruiria qualquer campo extra).

   Sync: biblioteca.js dispara renderAulasCriadas() após toda mutação →
   callback registrado chama renderSeletoresGestor() → que chama
   renderEsqueletoAula() no fim. O "de brinde" de auto-avançar pro
   próximo nível (salvar Curso abre a gaveta Módulo em branco, salvar
   Módulo abre a gaveta Aula em branco — ver biblioteca.js) acontece
   DEPOIS desse render, então controles.js chama
   sincronizarExpansaoMural() logo após cada clique de Salvar pra
   detectar a gaveta recém-aberta e relocá-la pro card certo. */

import { $ } from './dom.js';
import { estado } from './estado.js';
import {
  carregarAulas, carregarCursos, carregarModulos,
  salvarAulas, salvarCursos, salvarModulos
} from './storage.js';
import {
  selecionarBlocoProfessor, criarBloco, renomearBloco, excluirBloco, moverBloco,
  blocosExercicioDaAula, abrirGaveta, fecharTodasGavetas,
  carregarCursoNaGaveta, carregarModuloNaGaveta, editarAula, iniciarNovaAulaNoModuloAtivo,
  excluirModulo, excluirAula, definirPctExercicio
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

/* ---- Estado de expansão único: só um card EDITANDO por vez em toda a
   tela (mostra a gaveta/região de edição) — 'curso' | 'modulo:<id>' |
   'aula:<id>' | 'bloco:<id>' | 'novo-modulo' | 'novo-aula:<moduloId>' |
   null. Continua global de propósito: só existem 3 gavetas físicas
   (#gavetaCurso/Modulo/Aula), relocadas por appendChild — não dá pra
   ter duas abertas ao mesmo tempo sem duplicar formulário. ---- */
let expandidoChave = null;
const ehExpandido = chave => expandidoChave === chave;

/* ---- Estado de recolhido/expandido POR CARD (Curso/Módulo/Aula) —
   independente do estado de edição acima: controla só a VISIBILIDADE
   do conteúdo aninhado (blocos de intro, sub-módulos/aulas/blocos),
   várias seções podem ficar abertas ao mesmo tempo (chave por card,
   não um "abrir tudo" global). Guarda só as RECOLHIDAS — default é
   expandido, sem precisar popular nada ao criar um item novo. Clique
   no cabeçalho alterna isso; editar (✏️) continua abrindo a gaveta
   acima, sem depender de estar expandido. */
const cardsRecolhidos = new Set();
const ehRecolhido = chave => cardsRecolhidos.has(chave);
function alternarRecolhido(chave) {
  if (cardsRecolhidos.has(chave)) cardsRecolhidos.delete(chave); else cardsRecolhidos.add(chave);
  renderEsqueletoAula();
}

function slotGaveta(nivel) { return $(GAVETA_IDS[nivel]); }

/* Antes de qualquer reconstrução do mural: as 3 gavetas voltam pro
   holder fixo da sidebar — nunca ficam órfãs no meio de um
   innerHTML='' de um card que está sendo reconstruído. */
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
  fecharTodasGavetas();
  popularGavetaParaChave(chave);
  renderEsqueletoAula();
}

/* Fecha qualquer card aberto — usado pelo "×" nativo das gavetas
   (controles.js) e por clique fora/Escape (ver inicializarEsqueletoAula). */
export function fecharCardExpandido() {
  if (!expandidoChave) return;
  expandidoChave = null;
  fecharTodasGavetas();
  renderEsqueletoAula();
}

/* Detecta o "de brinde" de auto-avanço de biblioteca.js (salvar Curso
   abre a gaveta Módulo em branco; salvar Módulo abre a gaveta Aula em
   branco) DEPOIS que a gaveta já foi populada/aberta por ela mesma —
   só reloca a chave de expansão pro card certo, nunca repopula. Chamada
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

/* ---- Linha de um bloco: cabeçalho recolhido (ícone+nome+badge,
   clique expande) + mover ⬆️⬇️ sempre visíveis + região expandida
   (renomear/excluir + CTAs específicas do tipo). ---- */
function montarLinhaBloco(tipoContainer, containerId, bloco, index, total) {
  const chave = 'bloco:' + bloco.id;
  const linha = document.createElement('div');
  linha.className = `esq-bloco esq-bloco-${bloco.tipo}`;

  const cab = document.createElement('div');
  cab.className = 'mural-bloco-cab';
  const icone = document.createElement('span');
  icone.className = 'esq-bloco-icone icone-mono';
  icone.textContent = ICONE_TIPO[bloco.tipo] || '▪';
  cab.appendChild(icone);
  const nome = document.createElement('span');
  nome.className = 'esq-bloco-nome';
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
  /* Chip de percentual do tempo (só bloco-exercício de AULA — a soma da
     aula fecha sempre em 100, ver definirPctExercicio em biblioteca.js;
     slots pendentes também entram: já reservam a fatia deles). Com 1
     exercício só, 100% fixo (sem edição). */
  if (tipoContainer === 'aula' && bloco.tipo === 'exercicio') {
    const totalExs = blocosExercicioDaAula(carregarAulas().find(a => a.id === containerId)).length;
    const wrap = document.createElement('label');
    wrap.className = 'esq-pct';
    wrap.title = 'Percentual do tempo de prática da Aula reservado a este exercício — a soma dos exercícios da aula fecha sempre em 100%';
    const input = document.createElement('input');
    input.type = 'number';
    input.min = '1';
    input.max = totalExs === 1 ? '100' : String(100 - (totalExs - 1));
    input.value = typeof bloco.pct === 'number' ? bloco.pct : '';
    if (totalExs === 1) { input.value = '100'; input.disabled = true; }
    input.addEventListener('change', () => definirPctExercicio(containerId, bloco.id, parseInt(input.value)));
    wrap.addEventListener('click', ev => ev.stopPropagation());   /* não expande/recolhe a linha ao editar */
    wrap.appendChild(input);
    wrap.appendChild(document.createTextNode('%'));
    cab.appendChild(wrap);
  }
  cab.addEventListener('click', () => expandir(chave));
  linha.appendChild(cab);

  const acoes = document.createElement('span');
  acoes.className = 'esq-bloco-acoes';
  const mover = tipoContainer === 'aula'
    ? dir => () => moverBloco(containerId, bloco.id, dir)
    : dir => () => moverBlocoIntro(tipoContainer, containerId, bloco.id, dir);
  if (index > 0) acoes.appendChild(botao('esq-mini', '⬆️', 'Mover para cima', mover(-1)));
  if (index < total - 1) acoes.appendChild(botao('esq-mini', '⬇️', 'Mover para baixo', mover(1)));
  linha.appendChild(acoes);

  if (ehExpandido(chave)) {
    const exp = document.createElement('div');
    exp.className = 'mural-expandido';
    if (tipoContainer === 'aula') {
      exp.appendChild(botao('esq-mini', '✏️', 'Renomear', () => renomearBloco(containerId, bloco.id)));
      exp.appendChild(botao('esq-mini', '🗑️', 'Excluir bloco', () => excluirBloco(containerId, bloco.id)));
      if (ehSlotPendente(bloco)) {
        exp.appendChild(botao('esq-cta esq-cta-criar', '➔ Criar no estúdio',
          'Abre o Estúdio em branco pra criar o exercício deste slot — ao salvar, volta pro Gestor', () => {
            sessionStorage.setItem(BTP_SLOT_ORIGEM, String(bloco.id));
            selecionarBlocoProfessor(containerId, bloco.id);
          }));
        exp.appendChild(botao('esq-cta', '📚 Usar existente',
          'Escolhe um exercício já salvo na Biblioteca da sidebar — uma CÓPIA é anexada a este slot',
          () => armarSelecaoExercicio(containerId, bloco.id)));
      } else if (bloco.tipo === 'exercicio') {
        exp.appendChild(botao('esq-cta', '➔ Abrir no Estúdio', 'Edita o exercício no Estúdio',
          () => selecionarBlocoProfessor(containerId, bloco.id)));
      } else {
        exp.appendChild(formInlineIntro('aula', containerId, bloco));
      }
    } else {
      exp.appendChild(botao('esq-mini', '✏️', 'Renomear', () => renomearBlocoIntro(tipoContainer, containerId, bloco.id)));
      exp.appendChild(botao('esq-mini', '🗑️', 'Excluir bloco', () => excluirBlocoIntro(tipoContainer, containerId, bloco.id)));
      exp.appendChild(formInlineIntro(tipoContainer, containerId, bloco));
    }
    linha.appendChild(exp);
  }
  return linha;
}

function construirBlocosIntro(tipoContainer, item) {
  const wrap = document.createElement('div');
  wrap.className = 'esq-lista mural-intro';
  const blocos = item.blocos || [];
  blocos.forEach((bloco, i) => wrap.appendChild(montarLinhaBloco(tipoContainer, item.id, bloco, i, blocos.length)));
  if (!blocos.length) {
    const vazio = document.createElement('p');
    vazio.className = 'esq-vazio';
    vazio.textContent = 'Sem blocos de introdução ainda — um Texto ou Vídeo de abertura aparece pro aluno antes das aulas.';
    wrap.appendChild(vazio);
  }
  const rodape = document.createElement('div');
  rodape.className = 'esq-rodape';
  [['texto', '➕ Texto'], ['video', '➕ Vídeo']].forEach(([t, rotulo]) => {
    rodape.appendChild(botao('btn ghost esq-add', rotulo, `Adicionar ${t} de introdução`,
      () => criarBlocoIntro(tipoContainer, item.id, t)));
  });
  wrap.appendChild(rodape);
  return wrap;
}

function rodapeBlocosAula(aulaId) {
  const rodape = document.createElement('div');
  rodape.className = 'esq-rodape';
  [['texto', '➕ Texto'], ['video', '➕ Vídeo'], ['exercicio', '➕ Exercício']].forEach(([t, rotulo]) => {
    rodape.appendChild(botao('btn ghost esq-add', rotulo, `Adicionar bloco de ${t} ao fim da aula`,
      () => criarBloco(aulaId, t, false)));
  });
  return rodape;
}

/* ---- Drag-and-drop nativo de Módulos/Aulas (reordena dentro do mesmo
   pai — módulo dentro do mesmo curso, aula dentro do mesmo módulo). ---- */
let arrastando = null;   /* { tipo:'modulo'|'aula', id, moduloId? } */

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

function aplicarDragModulo(cab, modulo) {
  cab.draggable = true;
  cab.addEventListener('dragstart', ev => {
    arrastando = { tipo: 'modulo', id: modulo.id };
    cab.classList.add('arrastando');
    ev.dataTransfer.effectAllowed = 'move';
  });
  cab.addEventListener('dragend', () => { cab.classList.remove('arrastando'); arrastando = null; });
  cab.addEventListener('dragover', ev => {
    if (arrastando && arrastando.tipo === 'modulo' && arrastando.id !== modulo.id) {
      ev.preventDefault();
      cab.classList.add('drag-over');
    }
  });
  cab.addEventListener('dragleave', () => cab.classList.remove('drag-over'));
  cab.addEventListener('drop', ev => {
    ev.preventDefault();
    cab.classList.remove('drag-over');
    if (!arrastando || arrastando.tipo !== 'modulo' || arrastando.id === modulo.id) return;
    reordenarNaLista(carregarModulos, salvarModulos, arrastando.id, modulo.id);
    arrastando = null;
    renderEsqueletoAula();
  });
}

function aplicarDragAula(cab, aula) {
  cab.draggable = true;
  cab.addEventListener('dragstart', ev => {
    arrastando = { tipo: 'aula', id: aula.id, moduloId: aula.moduloId || null };
    cab.classList.add('arrastando');
    ev.dataTransfer.effectAllowed = 'move';
  });
  cab.addEventListener('dragend', () => { cab.classList.remove('arrastando'); arrastando = null; });
  cab.addEventListener('dragover', ev => {
    if (arrastando && arrastando.tipo === 'aula' && arrastando.id !== aula.id
      && arrastando.moduloId === (aula.moduloId || null)) {
      ev.preventDefault();
      cab.classList.add('drag-over');
    }
  });
  cab.addEventListener('dragleave', () => cab.classList.remove('drag-over'));
  cab.addEventListener('drop', ev => {
    ev.preventDefault();
    cab.classList.remove('drag-over');
    if (!arrastando || arrastando.tipo !== 'aula' || arrastando.id === aula.id
      || arrastando.moduloId !== (aula.moduloId || null)) return;
    reordenarNaLista(carregarAulas, salvarAulas, arrastando.id, aula.id);
    arrastando = null;
    renderEsqueletoAula();
  });
}

/* ---- Cards ---- */

function construirCardCurso(curso, modulos) {
  const card = document.createElement('div');
  card.className = 'mural-curso-card';
  const chave = 'curso';
  if (ehRecolhido(chave)) card.classList.add('mural-recolhido');

  /* Capa do curso (mesmo campo/dado da Prática — curso.capa, upload no
     Gestor via gaveta, ver aoEscolherCapaCurso em biblioteca.js): mesmo
     FORMATO já usado na árvore do Aluno (retângulo 16:9 acima do card
     de texto, nunca fundo/overlay) — aqui com classe própria
     (mural-curso-capa) pra herdar o padding âmbar do card em vez do
     padding-0 da lista da Prática, mas os valores visuais (proporção/
     cantos) são os mesmos. Sem capa, nada muda (comportamento atual). */
  if (curso.capa) {
    const capa = document.createElement('img');
    capa.className = 'mural-curso-capa';
    capa.src = curso.capa;
    capa.alt = '';
    card.appendChild(capa);
  }

  const cab = document.createElement('div');
  cab.className = 'mural-card-cab mural-card-cab-curso';
  const seta = document.createElement('span');
  seta.className = 'mural-card-seta icone-mono';
  seta.textContent = '▸';
  cab.appendChild(seta);
  const nome = document.createElement('span');
  nome.className = 'mural-card-nome';
  nome.textContent = curso.nome || 'Sem nome';
  cab.appendChild(nome);
  const badge = document.createElement('span');
  badge.className = 'mural-card-badge';
  badge.textContent = `${modulos.length} módulo${modulos.length === 1 ? '' : 's'}`;
  cab.appendChild(badge);
  const editarBtn = botao('mural-card-editar esq-mini', '✏️', 'Editar curso', () => expandir('curso'));
  cab.appendChild(editarBtn);
  cab.addEventListener('click', ev => {
    if (ev.target.closest('.mural-card-editar')) return;
    alternarRecolhido(chave);
  });
  card.appendChild(cab);

  if (ehExpandido('curso')) {
    const exp = document.createElement('div');
    exp.className = 'mural-expandido';
    const g = slotGaveta('curso'); if (g) exp.appendChild(g);
    card.appendChild(exp);
  }

  if (!ehRecolhido(chave)) card.appendChild(construirBlocosIntro('curso', curso));
  return card;
}

function construirCardModulo(modulo, aulasDoModulo) {
  const card = document.createElement('div');
  card.className = 'mural-modulo-card';
  const chave = 'modulo:' + modulo.id;
  if (ehRecolhido(chave)) card.classList.add('mural-recolhido');

  const cab = document.createElement('div');
  cab.className = 'mural-card-cab';
  const seta = document.createElement('span');
  seta.className = 'mural-card-seta icone-mono';
  seta.textContent = '▸';
  cab.appendChild(seta);
  const handle = document.createElement('span');
  handle.className = 'mural-drag-handle icone-mono';
  handle.textContent = '⠿';
  handle.title = 'Arraste para reordenar entre os módulos deste curso';
  cab.appendChild(handle);
  const nome = document.createElement('span');
  nome.className = 'mural-card-nome';
  nome.textContent = modulo.nome || 'Sem nome';
  cab.appendChild(nome);
  const badge = document.createElement('span');
  badge.className = 'mural-card-badge';
  badge.textContent = `${aulasDoModulo.length} aula${aulasDoModulo.length === 1 ? '' : 's'}`;
  cab.appendChild(badge);
  const editarBtn = botao('mural-card-editar esq-mini', '✏️', 'Editar módulo', () => expandir(chave));
  cab.appendChild(editarBtn);
  const excluirBtn = botao('mural-card-excluir esq-mini', '🗑️', 'Excluir módulo', () => excluirModulo(modulo.id));
  cab.appendChild(excluirBtn);
  cab.addEventListener('click', ev => {
    if (ev.target.closest('.mural-drag-handle') || ev.target.closest('.mural-card-excluir')
      || ev.target.closest('.mural-card-editar')) return;
    alternarRecolhido(chave);
  });
  aplicarDragModulo(cab, modulo);
  card.appendChild(cab);

  if (ehExpandido(chave)) {
    const exp = document.createElement('div');
    exp.className = 'mural-expandido';
    const g = slotGaveta('modulo'); if (g) exp.appendChild(g);
    card.appendChild(exp);
  }

  if (!ehRecolhido(chave)) {
    card.appendChild(construirBlocosIntro('modulo', modulo));

    const aulasWrap = document.createElement('div');
    aulasWrap.className = 'mural-aulas';
    aulasDoModulo.forEach(aula => aulasWrap.appendChild(construirCardAula(aula)));

    const chaveNovaAula = 'novo-aula:' + modulo.id;
    if (ehExpandido(chaveNovaAula)) {
      const exp = document.createElement('div');
      exp.className = 'mural-expandido';
      const g = slotGaveta('aula'); if (g) exp.appendChild(g);
      aulasWrap.appendChild(exp);
    } else {
      aulasWrap.appendChild(botao('btn ghost esq-add mural-add-aula', '➕ Nova Aula', 'Adicionar uma aula a este módulo',
        () => expandir(chaveNovaAula)));
    }
    card.appendChild(aulasWrap);
  }

  return card;
}

function construirCardAula(aula) {
  const card = document.createElement('div');
  card.className = 'mural-aula-card';
  const chave = 'aula:' + aula.id;
  if (ehRecolhido(chave)) card.classList.add('mural-recolhido');

  const cab = document.createElement('div');
  cab.className = 'mural-card-cab';
  const seta = document.createElement('span');
  seta.className = 'mural-card-seta icone-mono';
  seta.textContent = '▸';
  cab.appendChild(seta);
  const handle = document.createElement('span');
  handle.className = 'mural-drag-handle icone-mono';
  handle.textContent = '⠿';
  handle.title = 'Arraste para reordenar entre as aulas deste módulo';
  cab.appendChild(handle);
  const nome = document.createElement('span');
  nome.className = 'mural-card-nome';
  nome.textContent = aula.nome || 'Sem nome';
  cab.appendChild(nome);
  const exs = blocosExercicioDaAula(aula);
  const totalBlocos = (aula.blocos || []).length;
  const badge = document.createElement('span');
  badge.className = 'mural-card-badge';
  badge.textContent = exs.length
    ? `${exs.filter(b => !ehSlotPendente(b)).length}/${exs.length} exercícios`
    : (totalBlocos ? `${totalBlocos} bloco${totalBlocos === 1 ? '' : 's'}` : 'vazia');
  cab.appendChild(badge);
  const editarBtn = botao('mural-card-editar esq-mini', '✏️', 'Editar aula', () => expandir(chave));
  cab.appendChild(editarBtn);
  const excluirBtn = botao('mural-card-excluir esq-mini', '🗑️', 'Excluir aula', () => excluirAula(aula.id));
  cab.appendChild(excluirBtn);
  cab.addEventListener('click', ev => {
    if (ev.target.closest('.mural-drag-handle') || ev.target.closest('.mural-card-excluir')
      || ev.target.closest('.mural-card-editar')) return;
    alternarRecolhido(chave);
  });
  aplicarDragAula(cab, aula);
  card.appendChild(cab);

  if (ehExpandido(chave)) {
    const exp = document.createElement('div');
    exp.className = 'mural-expandido';
    const g = slotGaveta('aula'); if (g) exp.appendChild(g);
    card.appendChild(exp);
  }

  if (!ehRecolhido(chave)) {
    const blocosWrap = document.createElement('div');
    blocosWrap.className = 'esq-lista mural-blocos';
    const blocos = aula.blocos || [];
    blocos.forEach((bloco, i) => blocosWrap.appendChild(montarLinhaBloco('aula', aula.id, bloco, i, blocos.length)));
    if (!blocos.length) {
      const vazio = document.createElement('p');
      vazio.className = 'esq-vazio';
      vazio.textContent = 'Aula ainda sem blocos — monte o esqueleto adicionando Texto, Vídeo e Exercícios abaixo.';
      blocosWrap.appendChild(vazio);
    }
    card.appendChild(blocosWrap);
    card.appendChild(rodapeBlocosAula(aula.id));
  }

  return card;
}

/* ---- Render principal ---- */

export function renderEsqueletoAula() {
  const painel = $('esqueletoAulaPanel');
  if (!painel) return;
  recolherGavetasProHolder();
  painel.innerHTML = '';

  const curso = estado.cursoAtivoId != null ? carregarCursos().find(c => c.id === estado.cursoAtivoId) : null;

  if (!curso) {
    /* Sem curso, o card "Novo Curso" nasce (e permanece) expandido —
       convite direto a criar, sem exigir 1 clique extra pra revelar o
       formulário. Só nesse estado: força expandidoChave pra 'curso'
       sempre que nada mais estiver em edição, mesmo que o professor
       tenha acabado de fechar a gaveta (decisão explícita — aqui não
       existe "fechar de vez", só editar/criar). Com curso ativo, nada
       disso roda — o comportamento de abrir/fechar por clique
       continua exatamente como hoje (ver expandir()/aoEditar em
       seletoresGestor.js). */
    if (expandidoChave === null) {
      expandidoChave = 'curso';
      fecharTodasGavetas();
      popularGavetaParaChave('curso');
    }
    const vazio = document.createElement('div');
    vazio.className = 'mural-vazio';
    const msg = document.createElement('p');
    msg.className = 'esq-vazio';
    msg.textContent = 'Nenhum curso selecionado — escolha um na barra lateral ou crie um novo.';
    vazio.appendChild(msg);
    if (ehExpandido('curso')) {
      /* Mesma estrutura de construirCardCurso em modo edição: cabeçalho
         âmbar no topo + gaveta logo abaixo, os dois dentro do MESMO
         .mural-curso-card (moldura âmbar única) — em vez da gaveta
         flutuando solta sobre o fundo. */
      const card = document.createElement('div');
      card.className = 'mural-curso-card';
      const cab = document.createElement('div');
      cab.className = 'mural-card-cab mural-card-cab-curso';
      const nome = document.createElement('span');
      nome.className = 'mural-card-nome';
      nome.textContent = '➕ Novo Curso';
      cab.appendChild(nome);
      card.appendChild(cab);
      const exp = document.createElement('div');
      exp.className = 'mural-expandido';
      const g = slotGaveta('curso'); if (g) exp.appendChild(g);
      card.appendChild(exp);
      vazio.appendChild(card);
    } else {
      vazio.appendChild(botao('btn mural-novo-curso', '➕ Novo Curso', 'Criar um novo curso',
        () => { estado.cursoAtivoId = null; expandir('curso'); }));
    }
    painel.appendChild(vazio);
    return;
  }

  const modulos = carregarModulos().filter(m => m.cursoId === curso.id);
  const todasAulas = carregarAulas();

  painel.appendChild(construirCardCurso(curso, modulos));

  /* Módulos (e o "➕ Novo Módulo") são conteúdo ANINHADO do Curso —
     mesmo cascata dos outros níveis: some junto quando o Curso recolhe
     (construirCardCurso cuida só dos blocos de introdução dele mesmo;
     isso aqui é renderizado à parte, então precisa do mesmo guard). */
  if (!ehRecolhido('curso')) {
    const modulosWrap = document.createElement('div');
    modulosWrap.className = 'mural-modulos';
    modulos.forEach(modulo => {
      const aulasDoModulo = todasAulas.filter(a => a.moduloId === modulo.id);
      modulosWrap.appendChild(construirCardModulo(modulo, aulasDoModulo));
    });
    painel.appendChild(modulosWrap);

    if (ehExpandido('novo-modulo')) {
      const exp = document.createElement('div');
      exp.className = 'mural-expandido';
      const g = slotGaveta('modulo'); if (g) exp.appendChild(g);
      painel.appendChild(exp);
    } else {
      painel.appendChild(botao('btn ghost esq-add mural-add-modulo', '➕ Novo Módulo', 'Adicionar um módulo a este curso',
        () => expandir('novo-modulo')));
    }
  }
}

/* Sync residual: a entrada na rota #gestor (inclusive o retorno
   automático do slot vindo do Estúdio) re-renderiza. Clique fora de
   qualquer card expandido/Escape fecham (ver expandir/fecharCardExpandido). */
export function inicializarEsqueletoAula() {
  window.addEventListener('hashchange', () => {
    if ((location.hash || '') === '#gestor') setTimeout(renderEsqueletoAula, 0);
  });
  document.addEventListener('click', ev => {
    if (!expandidoChave) return;
    /* .fluxo-gaveta cobre também o clique no próprio "Salvar" da gaveta:
       o auto-avanço de biblioteca.js já pode ter relocado a gaveta de
       volta pro holder da sidebar ANTES desse clique terminar de
       borbulhar até o document — sem essa checagem, o clique em
       "Salvar Módulo"/"Salvar Aula" fecharia o próprio card que acabou
       de abrir (ver sincronizarExpansaoMural). .mural-vazio cobre o
       "➕ Novo Curso" do estado vazio (sem curso ativo) pelo mesmo
       motivo: sem isso, o clique que chama expandir('curso') borbulhava
       até aqui e fechava a gaveta no mesmo clique que acabou de abrir —
       o botão parecia simplesmente não responder. */
    if (ev.target.closest('.mural-expandido') || ev.target.closest('.mural-card-cab')
      || ev.target.closest('.mural-bloco-cab') || ev.target.closest('.mural-add-modulo')
      || ev.target.closest('.mural-add-aula') || ev.target.closest('.fluxo-gaveta')
      || ev.target.closest('.mural-vazio')) return;
    fecharCardExpandido();
  });
  document.addEventListener('keydown', ev => {
    if (ev.key === 'Escape' && expandidoChave) fecharCardExpandido();
  });
  renderEsqueletoAula();
}
