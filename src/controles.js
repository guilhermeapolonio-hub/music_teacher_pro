/* ================= Controles =================
   Liga todos os elementos da interface aos módulos: transporte, figuras
   rítmicas, visão/região do braço, bibliotecas, digitação, tab e os
   atalhos de teclado. Chamado uma vez na inicialização. */

import { $ } from './dom.js';
import { estado, emModoAluno, curDur, pxPerTick } from './estado.js';
import {
  undo, clearAll, placeRest, deleteSelected, moveSelection,
  applyDurToSelected, insertRestAfterSelected, preencherPausas, aplicarTupletNaSelecao,
  aplicarTecnicaEmMassa, marcarGhostEmMassa, aplicarDigitacaoEmMassa, excluirSelecaoEmMassa, copiarSelecao, colarNoCursor,
  snapshot, recalcularPalhetada, contarPalhetadasSobrescritas,
  inserirCompassoNoCursor, excluirCompassoNoCursor, alternarRepeticao
} from './edicao.js';
import { renderTimeline, getMedidas } from './linhaDoTempo.js';
import { buildFretboard, setLabelMode, mostrarEscalaNoBraco, limparEscalaNoBraco, atualizarMapaCompleto, atualizarZoomBraco, cellOf } from './braco.js';
import { startPlayback, stopPlayback, pausePlayback } from './player.js';
import { setFinger, setArticulacao, setTecnicaAtaque, toggleGhost, alternateIM, clearFingering } from './digitacao.js';
import { insertScale, getIntervalos, todasOcorrencias, aplicarPadrao, populateScaleTypeEscalas, populateScaleTypeArpejos, ocorrenciasDaTonica, inserirComAncora } from './escalas.js';
import {
  inserirAcorde, qualidadesDisponiveis, resolverAcorde,
  QUALIDADES_BAIXO, resolverDoubleStopBaixo, inserirDoubleStopBaixo,
  svgDiagramaAcorde
} from './acordes.js';
import {
  renderAulasCriadas, renderAlunoAulas,
  travarNomeAula,
  fecharGaveta,
  salvarRascunhoCurso, publicarCurso, aoEscolherCapaCurso, removerCapaGavetaCurso,
  carregarModuloNaGaveta, salvarModulo,
  salvarAula, concluirExercicioEAvancar,
  criarBlocoEscolhido, fecharPopoverTipoBloco, salvarAlteracoesBloco,
  blocosExercicioDaAula, selecionarBlocoAluno, registrarPadroesVisuaisPratica,
  continuarPraticando, avancarDoParabens, recolherArvoreAluno
} from './biblioteca.js';
import { BTP_SLOT_ORIGEM, fecharCardExpandido, sincronizarExpansaoMural } from './esqueletoAula.js';
import {
  exportarExercicioSalvoPDF, exportarExercicioSalvoPNG, exportarExercicioSalvoJSON,
  exportarAulaSalvaPDF, exportarAulaSalvaPNG, exportarAulaSalvaJSON,
  exportarModuloPDF, exportarModuloJSON,
  exportarCursoPDF, exportarCursoJSON,
  exportarExercicioPraticaPDF
} from './exportar.js';
import { carregarCursos, carregarModulos, carregarAulas, carregarExerciciosAvulsos } from './storage.js';
import { TL_LABEL_W, duracoesTuplet, FIGURAS, setCapotraste } from './modelo.js';
import { atualizarPainelEstudos } from './gestorEstudos.js';
import { ajustarVolumeGeral, setDrive } from './audio.js';
import { abrirGp, listarFaixas, converterFaixa, criarExercicioImportado, validarFaixa } from './importarGp.js';
import {
  cadastrarProfessorDemo, cadastrarAlunoDemo, renderCadastroModal,
  definirSessaoAtiva, encerrarSessaoDemo, renderSessaoUI
} from './cadastroDemo.js';
import { abrirDashboardPro } from './dashboardPro.js';
import { ligarInteracoesTimeline } from './tlInteracao.js';

/* ---------------- Exportar por Nível (Curso/Módulo/Aula/Exercício JÁ
   SALVOS — ver .export-menu-niveis em index.html) ----------------
   Diferente do .export-menu tradicional (que exporta o que está aberto
   no editor AGORA), este menu identifica o item ATIVO no contexto —
   curso/módulo do cartão superior, aula em edição/selecionada na
   árvore, exercício carregado no editor a partir de uma aula salva —
   e, sem item ativo naquele nível, abre um seletor rápido antes de
   perguntar o formato (PDF ou JSON). */
let exportarNivelPendente = null;   /* { nivel, id } aguardando escolha de formato no popover (Curso/Módulo) */
const NIVEL_ROTULO = { curso: 'Curso', modulo: 'Módulo' };

function itemAtivoDoNivelExportacao(nivel) {
  if (nivel === 'curso') {
    if (!estado.cursoAtivoId) return null;
    return carregarCursos().some(c => c.id === estado.cursoAtivoId) ? { id: estado.cursoAtivoId } : null;
  }
  if (nivel === 'modulo') {
    if (!estado.moduloAtivoId) return null;
    return carregarModulos().some(m => m.id === estado.moduloAtivoId) ? { id: estado.moduloAtivoId } : null;
  }
  return null;
}

function listaParaSeletorExportacao(nivel) {
  if (nivel === 'curso') return carregarCursos().map(c => ({ id: c.id, rotulo: c.nome }));
  if (nivel === 'modulo') return carregarModulos().map(m => ({ id: m.id, rotulo: m.nome }));
  return [];
}

/* ---------------- Exportar Aula / Exportar Exercício: seletor
   autocontido (ver .export-picker-btn em index.html) ----------------
   Diferente do menu "por Nível" acima (Curso/Módulo — usa o item ATIVO
   no contexto), estes 2 botões abrem seu PRÓPRIO mini-mural agrupado
   por Curso, nunca dependendo de nada selecionado em outro lugar da
   tela (Curso caixa da sidebar, mural, Biblioteca de Exercícios). */
let exportarPickerPendente = null;   /* { tipo:'aula'|'exercicio', id, aulaId? } aguardando escolha de formato */

function cursoDaAula(aula, modulos, cursos) {
  const modulo = modulos.find(m => m.id === aula.moduloId);
  return modulo ? cursos.find(c => c.id === modulo.cursoId) || null : null;
}

function pickerGrupoTitulo(texto) {
  const el = document.createElement('div');
  el.className = 'exportar-picker-grupo-titulo';
  el.textContent = texto;
  return el;
}
function pickerSubgrupoTitulo(texto) {
  const el = document.createElement('div');
  el.className = 'exportar-picker-subgrupo-titulo';
  el.textContent = texto;
  return el;
}
function pickerVazio(texto) {
  const el = document.createElement('div');
  el.className = 'exportar-picker-vazio';
  el.textContent = texto;
  return el;
}
function pickerItem(texto, onClick, indentado) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'exportar-picker-item' + (indentado ? ' indent' : '');
  btn.textContent = texto;
  btn.addEventListener('click', onClick);
  return btn;
}

function escolherPicker(tipo, id, aulaId) {
  exportarPickerPendente = { tipo, id, aulaId };
  $('exportarPickerModal').style.display = 'none';
  $('formatoPngBtn').style.display = '';
  posicionarExportarFormatoPopover($(tipo === 'aula' ? 'exportarAulaBtn' : 'exportarExercicioBtn'));
}

/* Curso → Aulas achatado (sem sub-nível de Módulo — mini-mural
   simplificado, só pra escolher rápido o que exportar). */
function renderExportarPickerAula(lista) {
  const cursos = carregarCursos(), modulos = carregarModulos(), aulas = carregarAulas();
  const grupos = new Map();   /* chave: cursoId ou 'sem-curso' */
  aulas.forEach(aula => {
    const curso = cursoDaAula(aula, modulos, cursos);
    const chave = curso ? curso.id : 'sem-curso';
    if (!grupos.has(chave)) grupos.set(chave, { nome: curso ? curso.nome : 'Sem curso', aulas: [] });
    grupos.get(chave).aulas.push(aula);
  });
  if (!grupos.size) { lista.appendChild(pickerVazio('Nenhuma aula salva ainda.')); return; }
  grupos.forEach(g => {
    lista.appendChild(pickerGrupoTitulo('🎓 ' + g.nome));
    g.aulas.forEach(aula => lista.appendChild(pickerItem('📄 ' + aula.nome, () => escolherPicker('aula', aula.id))));
  });
}

/* Curso → Aula → Exercícios (só aulas com exercício) + seção "Avulsos"
   separada (exercícios sem curso/aula — ver salvarExercicioAvulso em
   biblioteca.js). */
function renderExportarPickerExercicio(lista) {
  const cursos = carregarCursos(), modulos = carregarModulos(), aulas = carregarAulas();
  const grupos = new Map();
  let algumItem = false;
  aulas.forEach(aula => {
    const exs = blocosExercicioDaAula(aula);
    if (!exs.length) return;
    const curso = cursoDaAula(aula, modulos, cursos);
    const chave = curso ? curso.id : 'sem-curso';
    if (!grupos.has(chave)) grupos.set(chave, { nome: curso ? curso.nome : 'Sem curso', aulasComExs: [] });
    grupos.get(chave).aulasComExs.push({ aula, exs });
  });
  grupos.forEach(g => {
    algumItem = true;
    lista.appendChild(pickerGrupoTitulo('🎓 ' + g.nome));
    g.aulasComExs.forEach(({ aula, exs }) => {
      lista.appendChild(pickerSubgrupoTitulo('📄 ' + aula.nome));
      exs.forEach(ex => lista.appendChild(pickerItem('🎯 ' + ex.name, () => escolherPicker('exercicio', ex.id, aula.id), true)));
    });
  });
  const avulsos = carregarExerciciosAvulsos();
  if (avulsos.length) {
    algumItem = true;
    lista.appendChild(pickerGrupoTitulo('🎯 Avulsos'));
    avulsos.forEach(ex => lista.appendChild(pickerItem('🎯 ' + ex.name, () => escolherPicker('exercicio', ex.id, undefined), true)));
  }
  if (!algumItem) lista.appendChild(pickerVazio('Nenhum exercício salvo ainda.'));
}

function renderExportarPicker(tipo) {
  const lista = $('exportarPickerLista');
  lista.innerHTML = '';
  if (tipo === 'aula') renderExportarPickerAula(lista);
  else renderExportarPickerExercicio(lista);
}

async function executarExportacaoPicker(tipo, formato, id, aulaId) {
  try {
    if (tipo === 'aula') {
      if (formato === 'pdf') await exportarAulaSalvaPDF(id);
      else if (formato === 'png') await exportarAulaSalvaPNG(id);
      else exportarAulaSalvaJSON(id);
      return;
    }
    if (tipo === 'exercicio') {
      if (formato === 'pdf') await exportarExercicioSalvoPDF(aulaId, id);
      else if (formato === 'png') await exportarExercicioSalvoPNG(aulaId, id);
      else exportarExercicioSalvoJSON(aulaId, id);
    }
  } catch (e) {
    console.error('Falha ao exportar', tipo, formato, e);
  }
}

function posicionarExportarFormatoPopover(anchorEl) {
  const pop = $('exportarFormatoPopover');
  const r = anchorEl.getBoundingClientRect();
  pop.style.top = Math.min(window.innerHeight - 130, r.bottom + 4) + 'px';
  pop.style.left = Math.min(window.innerWidth - 220, Math.max(4, r.left)) + 'px';
  pop.style.display = 'flex';
}

async function executarExportacaoPorNivel(nivel, formato, id) {
  try {
    if (nivel === 'curso') { if (formato === 'pdf') await exportarCursoPDF(id); else exportarCursoJSON(id); return; }
    if (nivel === 'modulo') { if (formato === 'pdf') await exportarModuloPDF(id); else exportarModuloJSON(id); return; }
  } catch (e) {
    console.error('Falha ao exportar por nível', nivel, formato, e);
  }
}

/* Troca a visão do braço (Instrumentista/Professor de frente) e
   propaga pros dois lugares que dependem dela: a foto/calibração do
   braço (buildFretboard) e a ordem das faixas da Linha do Tempo
   (renderTimeline, via stringOrder()). Exportada porque modo.js também
   precisa chamá-la (o Modo Aluno entra sempre na visão Instrumentista —
   ver entrarModoAluno()), sem duplicar esta lógica. */
export function definirVisaoBraco(view) {
  estado.view = view;
  document.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('on', x.dataset.view === view));
  buildFretboard();
  renderTimeline();
}

export function inicializarControles() {
  /* --- Sidebar ocultar/expandir: recolhe pra dar 100% da largura à área
     central (Cabeçote/Pedaleira/Braço/Linha do Tempo). --- */
  $('sidebarToggleBtn').addEventListener('click', () => {
    document.body.classList.toggle('sidebar-colapsada');
  });

  /* --- Sidebar direita do Estúdio (Harmonia/Digitação): mesmo
     recolher/expandir da sidebar esquerda, classe própria e
     independente (não interfere em sidebar-colapsada) — não há avatar/
     balão do Tutor aqui, então não precisa reposicionar nada depois. --- */
  /* Sidebar direita da Prática (Desempenho + Digitação): mesmo
     mecanismo, classe própria — ver .aluno-config-* em estilo.css. */
  $('alunoConfigToggleBtn').addEventListener('click', () => {
    document.body.classList.toggle('aluno-config-colapsada');
  });

  $('estudioConfigToggleBtn').addEventListener('click', () => {
    document.body.classList.toggle('estudio-config-colapsada');
  });

  /* --- Rodapé de transporte (Estúdio) e mediabar (Prática): mesmo
     padrão de toggle, classes próprias e independentes uma da outra —
     libera espaço vertical pro Braço (ver estilo.css). --- */
  $('estudioRodapeToggleBtn').addEventListener('click', () => {
    document.body.classList.toggle('estudio-rodape-oculto');
  });
  $('alunoMediabarToggleBtn').addEventListener('click', () => {
    document.body.classList.toggle('aluno-mediabar-oculto');
  });

  /* --- Sidebar em sanfona: clique no cabeçalho abre/fecha aquele
     tópico e recolhe os outros (só um aberto por vez). --- */
  document.querySelectorAll('.acc-item .acc-cabecalho').forEach(cab => {
    cab.addEventListener('click', () => {
      const item = cab.closest('.acc-item');
      const jaAberto = item.classList.contains('aberto');
      document.querySelectorAll('.acc-item').forEach(i => i.classList.remove('aberto'));
      if (!jaAberto) item.classList.add('aberto');
    });
  });

  /* --- Figuras rítmicas + Tupletos: a duração-base (Semínima, Colcheia
     etc.) e a quiáltera armada (Tercina, Quintina etc.) ficam SELECIONADAS
     JUNTAS — um só botão de razão (ex. "3") combina com qualquer duração
     ativa, em vez de um botão por combinação como antes. Trocar a duração
     com uma quiáltera armada re-arma na hora com a nova duração; o
     tooltip do botão de quiáltera também acompanha (ver atualizarTituloTuplet). */
  function nomeFigura(dur) { const f = FIGURAS.find(x => x.dur === dur); return f ? f.nome : ''; }
  function atualizarTituloTuplet() {
    const nome = nomeFigura(estado.selDur);
    document.querySelectorAll('.fig.tuplet[data-tuplet-n]').forEach(b => {
      const ratioNome = b.querySelector('.sym').textContent === '2' ? 'Duína'
        : { 3: 'Tercina', 5: 'Quintina', 6: 'Sextina', 7: 'Septina', 9: 'Nonina' }[b.dataset.tupletN] || '';
      b.title = `${ratioNome} de ${nome}`;
    });
  }
  function armarTuplet(n, m) {
    estado.tupletArmado = { grupo: 'tup-' + Date.now(), n, durs: duracoesTuplet(n, m, curDur()), idx: 0 };
  }
  function rearmarTupletSeAtivo() {
    const armado = document.querySelector('.fig.tuplet.armado');
    if (armado) armarTuplet(parseInt(armado.dataset.tupletN), parseInt(armado.dataset.tupletM));
  }
  document.querySelectorAll('.fig[data-dur]').forEach(f => {
    f.addEventListener('click', () => {
      document.querySelectorAll('.fig[data-dur]').forEach(x => x.classList.remove('sel'));
      f.classList.add('sel');
      estado.selDur = parseInt(f.dataset.dur);
      atualizarTituloTuplet();
      if (estado.selectedEv !== null) applyDurToSelected();   /* com bloco selecionado, a figura edita ele */
      rearmarTupletSeAtivo();
    });
  });
  $('dotBtn').addEventListener('click', () => {
    estado.dotted = !estado.dotted;
    $('dotBtn').classList.toggle('sel', estado.dotted);
    if (estado.selectedEv !== null) applyDurToSelected();
    rearmarTupletSeAtivo();
  });
  $('restBtn').addEventListener('click', () => {
    if (estado.selectedEv !== null) insertRestAfterSelected();  /* insere silêncio após o bloco, empurrando o resto */
    else placeRest();
  });
  $('preencherPausasBtn').addEventListener('click', preencherPausas);

  /* --- Tupletos: com um INTERVALO já selecionado na Linha do Tempo
     (Shift+clique — ver linhaDoTempo.js), o clique aplica/desfaz o
     tupleto retroativamente nessas notas (aplicarTupletNaSelecao) e
     para por aí — não mexe no armamento de notas futuras. Sem intervalo
     selecionado, funciona como antes: arma estado.tupletArmado combinado
     com a duração-base ativa; clicar de novo no mesmo botão desarma. --- */
  atualizarTituloTuplet();
  document.querySelectorAll('.fig.tuplet[data-tuplet-n]').forEach(b => {
    b.addEventListener('click', () => {
      if (estado.selectedRange && estado.selectedRange.length) {
        aplicarTupletNaSelecao(parseInt(b.dataset.tupletN), parseInt(b.dataset.tupletM));
        return;
      }
      const jaArmado = b.classList.contains('armado');
      document.querySelectorAll('.fig.tuplet').forEach(x => x.classList.remove('armado'));
      if (jaArmado) { estado.tupletArmado = null; return; }
      armarTuplet(parseInt(b.dataset.tupletN), parseInt(b.dataset.tupletM));
      b.classList.add('armado');
    });
  });

  /* --- Transporte: Tocar/Pausar (verde, alterna) e Parar (vermelho,
     dedicado — sempre reseta pro início, ao contrário de Pausar). --- */
  $('playBtn').addEventListener('click', () => {
    if (estado.playing && !estado.metroOnly && !estado.pausado) pausePlayback();
    else { if (estado.playing && estado.metroOnly) stopPlayback(); startPlayback(false); }
  });
  $('stopBtn').addEventListener('click', () => { if (estado.playing) stopPlayback(); });

  /* --- 🔁 Loop (Estúdio + Prática, espelhados): toggle de MODO — repete
     o trecho selecionado na Linha do Tempo (ou o exercício inteiro, sem
     seleção) até Parar; desligado, o playback toca uma vez e para no
     fim. Pode ser ligado/desligado em pleno playback (o scheduler lê
     estado.loopAtivo ao vivo — ver schedule/trechoDeLoop em player.js);
     Parar NÃO desliga o toggle (é um modo, não um estado da sessão). */
  function setLoopAtivo(v) {
    estado.loopAtivo = !!v;
    [$('loopBtn'), $('loopBtnAluno')].forEach(b => b && b.classList.toggle('ativo', estado.loopAtivo));
  }
  [$('loopBtn'), $('loopBtnAluno')].forEach(b =>
    b && b.addEventListener('click', () => setLoopAtivo(!estado.loopAtivo)));

  /* O cronômetro do painel Evolução não tem controles próprios: é só um
     visor do timer de prática, que já está 100% sincronizado ao playback
     (ver iniciarSessaoPratica/pausarSessaoPratica em gestorEstudos.js,
     chamados pelo player). Tocar/Parar no transporte comandam os dois. */
  $('metroBtn').addEventListener('click', () => {
    if (estado.playing && estado.metroOnly) stopPlayback();
    else { if (estado.playing) stopPlayback(); startPlayback(true); }
  });
  /* Mesmo "Só Metrônomo" acima, espelhado no rodapé do Modo Aluno —
     setMetroLabel (player.js) já sincroniza os dois textos/estados. */
  const metroBtnAluno = $('metroBtnAluno');
  if (metroBtnAluno) metroBtnAluno.addEventListener('click', () => {
    if (estado.playing && estado.metroOnly) stopPlayback();
    else { if (estado.playing) stopPlayback(); startPlayback(true); }
  });
  /* #clickVolCtl é o PRÓPRIO slider visível do painel "⏱️ Velocidade"
     (mesmo padrão do #volumeAluno na Prática) — sincroniza a chave
     .vel-metro (#metroAtivoProf) e o "%" ao lado a cada mudança. */
  $('clickVolCtl').addEventListener('input', () => {
    estado.clickVol = $('clickVolCtl').value / 100;
    const pct = $('clickVolPct'); if (pct) pct.textContent = $('clickVolCtl').value + '%';
    const metroProf = $('metroAtivoProf'); if (metroProf) metroProf.checked = estado.clickVol > 0;
  });
  $('clickVolCtl').dispatchEvent(new Event('input'));   /* sincroniza a chave/percentual com o volume inicial (60) */
  $('undoBtn').addEventListener('click', undo);
  $('clearBtn').addEventListener('click', clearAll);
  /* Compasso inteiro (modo Moderna — ver edicao.js): adicionar reusa o
     flash de feedback da troca de fórmula (destacarCompasso, definida
     mais abaixo) pra mostrar ONDE o compasso vazio entrou. */
  $('tlAddCompassoBtn').addEventListener('click', () => {
    const idx = inserirCompassoNoCursor();
    if (idx != null) destacarCompasso(idx);
  });
  $('tlDelCompassoBtn').addEventListener('click', excluirCompassoNoCursor);
  /* Sinais de repetição no compasso do cursor (‖:/:‖/1ª/2ª — ver
     alternarRepeticao em edicao.js): mesmo feedback de flash dos irmãos
     de compasso acima; símbolos aparecem na régua via overlay
     (repeticoesOverlay.js) e nas visões Partitura/TAB (partitura.js). */
  [['tlRepStartBtn', 'start'], ['tlRepEndBtn', 'end'], ['tlVolta1Btn', 1], ['tlVolta2Btn', 2]].forEach(([id, campo]) => {
    const b = $(id);
    if (b) b.addEventListener('click', () => {
      const idx = alternarRepeticao(campo);
      if (idx != null) destacarCompasso(idx);
    });
  });

  /* --- Linha do Tempo: chave Partitura/Tablatura/Moderna (mesmo padrão
     visual e de wiring do seg de Visão do Braço acima — ver [data-view])
     alterna pentagrama impresso <-> TAB impressa <-> blocos neon (só
     visual, ver partitura.js — não toca no áudio nem em estado.events).
     data-tl-view carrega direto o valor de estado.tlView; a classe
     .modo-tablatura do painel significa "visão impressa visível"
     (Partitura OU Tablatura — mesmas regras CSS de fundo branco/troca
     de camada de sempre). Funciona também na Prática (rótulos curtos,
     ver #tlViewSeg em estilo.css): continua só visualização — a edição
     é gated dentro de linhaDoTempo.js por emModoAluno, e entrar no Modo
     Aluno segue defaultando uma visão impressa (Tablatura — ver
     entrarModoAluno em modo.js). --- */
  document.querySelectorAll('#tlViewSeg [data-tl-view]').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#tlViewSeg [data-tl-view]').forEach(x => x.classList.toggle('on', x === b));
    estado.tlView = b.dataset.tlView;
    $('tlPanel').classList.toggle('modo-tablatura', estado.tlView !== 'moderno');
    renderTimeline();
  }));

  /* --- Visão do braço (região fica sempre travada em "Tudo" — 0..MAX_FRET,
     ver estado.fretLo/fretHi) --- */
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => definirVisaoBraco(b.dataset.view)));

  /* --- Rótulo dos discos (dedos / notas / intervalos) --- */
  document.querySelectorAll('#labelSeg button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#labelSeg button').forEach(x => x.classList.toggle('on', x === b));
    setLabelMode(b.dataset.label);   /* reativo, sem resetar o estado da música */
  }));

  /* --- Opções de visualização do braço: Mapa Completo. N° das Casas
     saiu da UI (fica sempre ativo — estado.mostrarNumCasas nasce true
     em estado.js e nada mais o altera, ver braco.js:atualizarNumCasas). --- */
  $('mapaCompletoBtn').addEventListener('change', e => {
    estado.mostrarMapaCompleto = e.target.checked;
    atualizarMapaCompleto();
  });
  /* Zoom/Foco de Casas (Professor e Aluno) — ver aplicarZoomBraco em
     braco.js; não reconstrói o braço, só reaplica o transform. */
  const zoomFocoSelect = $('zoomFocoSelect');
  if (zoomFocoSelect) zoomFocoSelect.addEventListener('change', e => {
    estado.zoomFoco = e.target.value;
    atualizarZoomBraco();
  });

  /* --- Exportar Aula / Exportar Exercício: seletor autocontido (mini-
     mural agrupado por Curso — ver renderExportarPicker acima). --- */
  document.querySelectorAll('.export-picker-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      const tipo = btn.dataset.tipo;
      renderExportarPicker(tipo);
      $('exportarPickerTitulo').textContent = tipo === 'aula' ? 'Selecione a Aula' : 'Selecione o Exercício';
      $('exportarPickerModal').style.display = 'flex';
    });
  });
  $('exportarPickerCancelarBtn').addEventListener('click', () => { $('exportarPickerModal').style.display = 'none'; });

  /* --- Exportar: seção recolhível da sidebar (fechada por padrão),
     mesmo padrão de clique-abre-fecha do card Exercício do Estúdio. --- */
  $('exportarToggleBtn').addEventListener('click', () => {
    $('exportarPanel').classList.toggle('aberto');
  });

  /* --- Dashboard Pro (MOCKUP — ver aviso completo em dashboardPro.js):
     item de sidebar sem acordeão de verdade — o clique alterna
     body.gestor-dashboard-ativo (troca mural ↔ Dashboard Pro na área
     central, ver estilo.css) e a classe .aberto do próprio item, só
     como indicador visual (mesma seta/rotação de sempre). Renderiza sob
     demanda: só monta a lista ao ATIVAR, nunca enquanto escondido. --- */
  $('dashboardProToggleBtn').addEventListener('click', () => {
    const ativo = document.body.classList.toggle('gestor-dashboard-ativo');
    $('dashboardProItem').classList.toggle('aberto', ativo);
    if (ativo) abrirDashboardPro();
  });

  /* --- Exportar por Nível: Curso/Módulo → popover de formato (ou
     seletor rápido antes, sem item ativo). PNG não se aplica aqui
     (só Aula/Exercício têm PNG — ver #formatoPngBtn abaixo). --- */
  document.querySelectorAll('.export-nivel-btn').forEach(btn => {
    btn.addEventListener('click', ev => {
      ev.stopPropagation();
      const nivel = btn.dataset.nivel;
      const ativo = itemAtivoDoNivelExportacao(nivel);
      $('formatoPngBtn').style.display = 'none';
      if (ativo) {
        exportarNivelPendente = { nivel, ...ativo };
        posicionarExportarFormatoPopover(btn);
      } else {
        const lista = listaParaSeletorExportacao(nivel);
        const sel = $('exportarSeletorSelect');
        sel.innerHTML = '';
        if (!lista.length) {
          const o = document.createElement('option'); o.value = '';
          o.textContent = `Nada salvo neste nível ainda (${NIVEL_ROTULO[nivel]})`;
          sel.appendChild(o);
        } else {
          lista.forEach(item => {
            const o = document.createElement('option');
            o.value = String(item.id);
            if (item.aulaId != null) o.dataset.aulaId = String(item.aulaId);
            o.textContent = item.rotulo;
            sel.appendChild(o);
          });
        }
        $('exportarSeletorTitulo').textContent = `Selecione: ${NIVEL_ROTULO[nivel]}`;
        $('exportarSeletorModal').dataset.nivel = nivel;
        $('exportarSeletorModal').dataset.anchorBtn = btn.id;
        $('exportarSeletorModal').style.display = 'flex';
      }
    });
  });
  $('exportarSeletorCancelarBtn').addEventListener('click', () => { $('exportarSeletorModal').style.display = 'none'; });
  $('exportarSeletorConfirmarBtn').addEventListener('click', () => {
    const modal = $('exportarSeletorModal');
    const nivel = modal.dataset.nivel;
    const opt = $('exportarSeletorSelect').selectedOptions[0];
    modal.style.display = 'none';
    if (!opt || !opt.value) return;
    exportarNivelPendente = { nivel, id: parseInt(opt.value, 10) };
    const anchorBtn = $(modal.dataset.anchorBtn);
    $('formatoPngBtn').style.display = 'none';
    if (anchorBtn) posicionarExportarFormatoPopover(anchorBtn);
  });
  $('exportarFormatoPopover').addEventListener('click', ev => {
    const btn = ev.target.closest('[data-formato]');
    if (!btn) return;
    const formato = btn.dataset.formato;
    $('exportarFormatoPopover').style.display = 'none';
    if (exportarPickerPendente) {
      const { tipo, id, aulaId } = exportarPickerPendente;
      exportarPickerPendente = null;
      executarExportacaoPicker(tipo, formato, id, aulaId);
      return;
    }
    if (exportarNivelPendente) {
      const { nivel, id } = exportarNivelPendente;
      exportarNivelPendente = null;
      executarExportacaoPorNivel(nivel, formato, id);
    }
  });

  /* --- BPM / compasso (mestre no Modo Professor, espelhado na barra
     MediaPlayer de rodapé do Modo Aluno — ver .aluno-mediabar em
     index.html). O Aluno usa o mesmo estilo de stepper +/- do Cabeçote
     (#bpmMenos5Aluno/#bpmMais5Aluno, ±5 em vez de ±1 — ajuste mais
     grosso pra prática), sem knob. --- */
  $('bpm').addEventListener('input', () => {
    $('bpmVal').textContent = $('bpm').value;
    const bpmAluno = $('bpmAluno'); if (bpmAluno) bpmAluno.value = $('bpm').value;
    const bpmValAluno = $('bpmValAluno'); if (bpmValAluno) bpmValAluno.textContent = $('bpm').value;
    /* preset rápido correspondente acende (Modo Aluno) — a marcação segue
       o BPM venha ele de onde vier: preset, ±5, stepper ou mestre */
    document.querySelectorAll('#bpmPresets .vel-preset').forEach(b =>
      b.classList.toggle('on', parseInt(b.dataset.bpm) === parseInt($('bpm').value)));
  });
  const bpmAluno = $('bpmAluno');
  if (bpmAluno) bpmAluno.addEventListener('input', () => {
    $('bpm').value = bpmAluno.value;
    $('bpm').dispatchEvent(new Event('input'));
  });
  /* Chave .vel-metro do painel "⏱️ Velocidade" (Professor) — MESMO
     padrão de mudo/desmudo já usado pela chave do Modo Aluno
     (metroAtivoAluno/volumeAntesDoMudo abaixo): zera o volume guardando
     o anterior, restaura ao religar. estado.clickVol continua a única
     fonte de verdade (ver listener de #clickVolCtl acima) — sem um
     segundo campo pra dessincronizar. */
  let volumeAntesDoMudoProf = parseInt($('clickVolCtl').value) || 60;
  const metroAtivoProf = $('metroAtivoProf');
  if (metroAtivoProf) metroAtivoProf.addEventListener('change', () => {
    const atual = parseInt($('clickVolCtl').value);
    if (atual > 0) { volumeAntesDoMudoProf = atual; $('clickVolCtl').value = 0; }
    else { $('clickVolCtl').value = volumeAntesDoMudoProf || 60; }
    $('clickVolCtl').dispatchEvent(new Event('input'));
  });

  /* --- Rack "Velocidade" (Modo Aluno) + stepper +/- do Professor
     (toolbar slim): tudo escreve no #bpm mestre e deixa o handler acima
     propagar — nenhum controle daqui guarda estado próprio. --- */
  function definirBpm(v) {
    const bpmEl = $('bpm');
    const alvo = Math.min(parseInt(bpmEl.max), Math.max(parseInt(bpmEl.min), v));
    bpmEl.value = alvo;
    bpmEl.dispatchEvent(new Event('input'));
  }
  $('bpmMenosBtn').addEventListener('click', () => definirBpm(parseInt($('bpm').value) - 1));
  $('bpmMaisBtn').addEventListener('click', () => definirBpm(parseInt($('bpm').value) + 1));
  const btnMenos5 = $('bpmMenos5Aluno');
  if (btnMenos5) btnMenos5.addEventListener('click', () => definirBpm(parseInt($('bpm').value) - 5));
  const btnMais5 = $('bpmMais5Aluno');
  if (btnMais5) btnMais5.addEventListener('click', () => definirBpm(parseInt($('bpm').value) + 5));
  document.querySelectorAll('#bpmPresets .vel-preset').forEach(b => {
    b.addEventListener('click', () => definirBpm(parseInt(b.dataset.bpm)));
  });

  /* Chave do metrônomo = atalho de mudo/desmudo do clique: zera o volume
     guardando o anterior, e restaura ao religar. Assim continua existindo
     UMA fonte de verdade (estado.clickVol, lido por playClick em
     audio.js) — sem um segundo campo de estado pra dessincronizar. */
  const metroAtivo = $('metroAtivoAluno'), volumeAluno = $('volumeAluno');
  let volumeAntesDoMudo = parseInt($('clickVolCtl').value) || 60;
  function sincronizarVolumeAluno() {
    const v = parseInt($('clickVolCtl').value);
    if (volumeAluno) volumeAluno.value = v;
    const pct = $('volumeValAluno'); if (pct) pct.textContent = v + '%';
    if (metroAtivo) metroAtivo.checked = v > 0;
  }
  if (volumeAluno) volumeAluno.addEventListener('input', () => {
    const v = parseInt(volumeAluno.value);
    if (v > 0) volumeAntesDoMudo = v;
    $('clickVolCtl').value = v;
    $('clickVolCtl').dispatchEvent(new Event('input'));
  });
  if (metroAtivo) metroAtivo.addEventListener('change', () => {
    const atual = parseInt($('clickVolCtl').value);
    if (atual > 0) volumeAntesDoMudo = atual;
    $('clickVolCtl').value = metroAtivo.checked ? (volumeAntesDoMudo || 60) : 0;
    $('clickVolCtl').dispatchEvent(new Event('input'));
  });
  $('clickVolCtl').addEventListener('input', sincronizarVolumeAluno);
  sincronizarVolumeAluno();
  /* Feedback visual de "a fórmula nova valeu AQUI": pisca a barra e o
     rótulo do compasso onde a troca foi aplicada e, se ele estiver fora
     da área visível, rola a timeline até lá. Sem isto, trocar o
     compasso com o cursor no meio do exercício parecia não reagir — a
     aplicação é "do cursor em diante" (compasso alternado, por design),
     então o Compasso 1 visível continuava intacto e a mudança de
     verdade acontecia fora da tela. Elementos são recém-criados por
     renderTimeline() (chamar sempre DEPOIS dele), então a classe de
     animação nunca precisa ser removida — o próximo render já nasce
     limpo. Nas visões impressas (Partitura/Tablatura) a grade .tl está
     escondida e o flash é inócuo — o rótulo impresso já mostra a
     fórmula nova por si. */
  function destacarCompasso(index) {
    const linha = document.querySelectorAll('.tl-bar-line')[index];
    const rotulo = document.querySelectorAll('.tl-bar-num')[index];
    if (rotulo) rotulo.classList.add('tl-bar-flash');
    if (!linha) return;
    linha.classList.add('tl-bar-flash');
    const sc = $('tlScroll');
    const x = parseFloat(linha.style.left) || 0;
    if (x < sc.scrollLeft || x > sc.scrollLeft + sc.clientWidth - 40) {
      sc.scrollLeft = Math.max(0, x - sc.clientWidth * 0.3);
    }
  }
  /* Troca a fórmula de compasso "daqui pra frente": grava/substitui uma
     entrada em estado.compassos no compasso em que o cursor está agora,
     preservando as fórmulas de trechos anteriores (compasso alternado). */
  function definirCompassoNoCursor(num, den) {
    const medidas = getMedidas();
    const atual = medidas.find(m => estado.cursor >= m.startTick && estado.cursor < m.startTick + m.ticks) || medidas[medidas.length - 1];
    estado.compassos = estado.compassos.filter(c => c.atCompasso !== atual.index);
    estado.compassos.push({ atCompasso: atual.index, num, den });
    estado.compassos.sort((a, b) => a.atCompasso - b.atCompasso);
    renderTimeline();
    destacarCompasso(atual.index);
  }
  $('timeSig').addEventListener('change', () => {
    const [num, den] = $('timeSig').value.split('/').map(Number);
    definirCompassoNoCursor(num, den);
  });
  const anacruseSelect = $('anacruseSelect');
  if (anacruseSelect) anacruseSelect.addEventListener('change', () => {
    estado.anacrusia = parseInt(anacruseSelect.value) || 0;
    renderTimeline();
    destacarCompasso(0);   /* anacruse sempre afeta o 1º compasso — mesmo feedback */
  });

  /* --- Capotraste (config do exercício, ver estado.js/modelo.js):
     sincroniza estado + módulo de som (setCapotraste) e reconstrói o
     braço (renumeração/sombra/posições — braco.js é todo capo-aware
     pelas primitivas de geometria). biblioteca.js restaura via o mesmo
     dispatch de 'change' (padrão do #bpm); o guard de valor igual evita
     rebuilds à toa nesse caminho. */
  const capoSelect = $('capoSelect');
  if (capoSelect) capoSelect.addEventListener('change', () => {
    const novo = parseInt(capoSelect.value, 10) || 0;
    if (novo === estado.capotraste) return;
    estado.capotraste = novo;
    setCapotraste(novo);
    buildFretboard();
  });
  /* "Só Metrônomo" existe apenas no Cabeçote do Professor (o rack do
     Aluno virou só Velocidade). Loop é sempre ativo, sem chave própria
     (ver player.js: pausePlayback/animate/schedule usam t % T direto) —
     só PARAR ou Esc interrompem de verdade. */

  /* --- Gerador de Estudos (Modo Professor): construção da aula ---
     Harmonia tem 3 abas nos 3 instrumentos (Escalas · Acordes ·
     Arpejos): todas reaproveitam os MESMOS <select> de tônica/
     qualidade e o mesmo botão — só o conteúdo do #scaleType e o
     handler do botão mudam por estado.harmoniaModo. Arpejos é
     literalmente o mecanismo de Escalas com fonte ARPEGGIOS
     (getIntervalos resolve os dois). Acordes muda por instrumento:
     Baixo = double-stops por fórmula, Violão/Guitarra = shapes de 6
     cordas (ver acordes.js). */
  const harmoniaEhBaixo = () => (estado.instrumentoAtivo || 'baixo') === 'baixo';

  /* Repopula #scaleType com as qualidades de acorde válidas pra tônica
     atual — Baixo lista os tipos de double-stop (filtrados por
     resolverDoubleStopBaixo, rede de segurança); Violão/Guitarra as
     qualidades de shape (nem toda tônica tem sus2/sus4 — ver
     acordes.js). Preserva a seleção anterior se continuar válida. */
  function popularQualidadesAcorde() {
    const rootPc = parseInt($('scaleRoot').value) || 0;
    const t = $('scaleType');
    const anterior = t.value;
    t.innerHTML = '';
    const lista = harmoniaEhBaixo()
      ? QUALIDADES_BAIXO.filter(q => resolverDoubleStopBaixo(rootPc, q.key))
      : qualidadesDisponiveis(rootPc);
    lista.forEach(q => {
      const o = document.createElement('option'); o.value = q.key; o.textContent = q.label; t.appendChild(o);
    });
    if ([...t.options].some(o => o.value === anterior)) t.value = anterior;
  }

  /* Diagrama do acorde do painel Harmonia: o DESENHO em si virou o
     gerador puro svgDiagramaAcorde em acordes.js (compartilhado com a
     faixa de acordes da Prática — acordesFaixa.js); aqui só escreve o
     markup no <svg> do painel, no tamanho padrão (escala 1 = 100×110). */
  function renderDiagramaAcorde(resolvido) {
    const svg = $('acordeDiagrama');
    if (!svg) return;
    const d = resolvido
      ? svgDiagramaAcorde(resolvido.cordas, 1, { casaBarra: resolvido.casaBarra, capo: estado.capotraste })
      : null;
    svg.innerHTML = d ? d.markup : '';
  }

  /* Recalcula tônica+qualidade atuais e redesenha o diagrama — chamada
     a cada troca de tônica/qualidade no modo Acordes (preview em tempo
     real, antes de "Inserir Acorde"). */
  function atualizarDiagramaAcorde() {
    const rootPc = parseInt($('scaleRoot').value) || 0;
    const qualidade = $('scaleType').value;
    const resolvido = harmoniaEhBaixo()
      ? resolverDoubleStopBaixo(rootPc, qualidade)
      : resolverAcorde(rootPc, qualidade);
    renderDiagramaAcorde(resolvido);
  }

  function atualizarModoHarmonia() {
    const modo = estado.harmoniaModo;
    const acordes = modo === 'acordes';
    $('harmoniaModoSeg').querySelectorAll('button').forEach(b => b.classList.toggle('on', b.dataset.harmoniaModo === modo));
    $('scalePattern').style.display = acordes ? 'none' : '';
    $('acordeDiagramaWrap').style.display = acordes ? 'flex' : 'none';
    $('insertScale').textContent = acordes ? 'Inserir Acorde' : 'Inserir no Braço';
    if (acordes) { popularQualidadesAcorde(); limparEscalaNoBraco(); atualizarDiagramaAcorde(); limparAncoraPendente(); }
    else if (modo === 'arpejos') { populateScaleTypeArpejos(); atualizarPreviewEscala(); }
    else { populateScaleTypeEscalas(); atualizarPreviewEscala(); }
  }
  $('harmoniaModoSeg').addEventListener('click', e => {
    const btn = e.target.closest('[data-harmonia-modo]');
    if (!btn || btn.classList.contains('on')) return;
    estado.harmoniaModo = btn.dataset.harmoniaModo;
    atualizarModoHarmonia();
  });

  /* --- "Escolher de onde parte" (âncora, ver escalas.js): presets
     Padrão/Horizontal/Indo e Voltando pedem um clique numa ocorrência
     REAL da tônica no braço antes de inserir — "Escala completa" (preset
     vazio) insere direto, sem isso, como sempre. Captura o clique em
     fase de CAPTURA no #fretboard (roda ANTES do listener de placeNote
     de cada .cell, ver braco.js — arquivo protegido, nunca tocado)
     pra poder interceptar o clique sem editar nada lá. */
  let ancoraPendente = null;   /* { preset } | null */
  function limparAncoraPendente() {
    ancoraPendente = null;
    document.querySelectorAll('.cell.escala-ancora-clicavel').forEach(c => c.classList.remove('escala-ancora-clicavel'));
  }
  function escolherAncoraEscala(preset) {
    const rootPc = parseInt($('scaleRoot').value) || 0;
    const ivs = getIntervalos($('scaleType').value);
    limparAncoraPendente();
    if (!ivs) return;
    ocorrenciasDaTonica(rootPc, ivs).forEach(({ s, f }) => {
      const cell = cellOf(s, f);
      if (cell) cell.classList.add('escala-ancora-clicavel');
    });
    ancoraPendente = { preset };
  }
  $('fretboard').addEventListener('click', ev => {
    if (!ancoraPendente) return;
    const cell = ev.target.closest('.cell.escala-ancora-clicavel');
    const preset = ancoraPendente.preset;
    limparAncoraPendente();   /* sai do modo âncora de qualquer forma, clique válido ou não */
    if (!cell) return;        /* clique fora de uma âncora: cai pro comportamento normal da célula (placeNote) */
    ev.stopImmediatePropagation();
    ev.preventDefault();
    inserirComAncora(preset, parseInt(cell.dataset.s, 10), parseInt(cell.dataset.f, 10));
  }, true);

  /* Marcação de acorde na faixa de cifra (estado.acordesFaixa — ver
     estado.js/acordesFaixa.js): gravada logo APÓS o placeChord (que já
     snapshotou antes das notas), então 1 Ctrl+Z desfaz notas+marcação
     juntas. tick = estado.lastNoteStart — os dois ramos do placeChord
     (normal e Shift/empilhado) terminam com ele apontando pro start
     exato do acorde recém-escrito. Regras: acorde DIFERENTE no mesmo
     tick substitui a marcação dali (não coexistem); mesmo nome do
     último acorde por tick ≤ atual não grava (o anterior já cobre o
     trecho — dedupe do ticket). */
  function registrarAcordeNaFaixa(resolvido) {
    const tick = estado.lastNoteStart;
    if (tick == null || !resolvido) return;
    const nome = resolvido.nome + (resolvido.casaBarra ? ` (pestana ${resolvido.casaBarra})` : '');
    const lista = estado.acordesFaixa.filter(a => a.tick !== tick);
    const anteriores = lista.filter(a => a.tick <= tick);
    const ultimo = anteriores.length ? anteriores.reduce((a, b) => (a.tick > b.tick ? a : b)) : null;
    if (!(ultimo && ultimo.nome === nome)) {
      const entrada = { tick, nome, shape: resolvido.cordas.slice() };
      if (resolvido.casaBarra) entrada.casaBarra = resolvido.casaBarra;   /* shape de pestana: a faixa desenha a barra no diagrama (ver svgDiagramaAcorde) */
      lista.push(entrada);
      lista.sort((a, b) => a.tick - b.tick);
    }
    estado.acordesFaixa = lista;
  }

  $('insertScale').addEventListener('click', ev => {
    if (estado.harmoniaModo === 'acordes') {
      const rootPc = parseInt($('scaleRoot').value) || 0;
      const inserido = harmoniaEhBaixo()
        ? inserirDoubleStopBaixo(rootPc, $('scaleType').value, ev.shiftKey)
        : inserirAcorde(rootPc, $('scaleType').value, ev.shiftKey);
      /* seletor de qualidade já filtra o intocável — isto é só rede de
         segurança pra nunca inserir dado incorreto em silêncio */
      if (!inserido) alert('Essa combinação de tônica e tipo não tem posição tocável neste instrumento.');
      else registrarAcordeNaFaixa(inserido);
    } else if ($('scalePattern').value) {
      escolherAncoraEscala($('scalePattern').value);   /* Padrão/Horizontal/Indo e Voltando: pede o clique antes de inserir */
    } else {
      insertScale();   /* Escala completa: Escalas E Arpejos, mesmo mecanismo de sempre (inserirTipo/getIntervalos resolve os dois) */
    }
  });

  /* --- Cabeçote: referência da escala/tônica selecionadas sempre visível
     no braço (sem toggle — reage direto às trocas de tônica/escala/
     padrão) — só destaque visual, nunca escreve na timeline (isso
     continua exclusivo de "＋ Gerar no Instrumento" acima). Só faz
     sentido no modo Escalas — no modo Acordes não há preview no braço
     (fora de escopo), #scaleType guarda uma qualidade, não uma escala. */
  function atualizarPreviewEscala() {
    limparAncoraPendente();
    if (estado.harmoniaModo === 'acordes') return;
    const rootPc = parseInt($('scaleRoot').value) || 0;
    const ivs = getIntervalos($('scaleType').value);
    if (!ivs) { limparEscalaNoBraco(); return; }
    const ocorrencias = aplicarPadrao(todasOcorrencias(rootPc, ivs), estado.scalePattern, rootPc, ivs);
    mostrarEscalaNoBraco(ocorrencias, rootPc);
  }
  $('scaleRoot').addEventListener('change', () => {
    if (estado.harmoniaModo === 'acordes') { popularQualidadesAcorde(); atualizarDiagramaAcorde(); limparAncoraPendente(); }
    else atualizarPreviewEscala();
  });
  $('scaleType').addEventListener('change', () => {
    if (estado.harmoniaModo === 'acordes') { atualizarDiagramaAcorde(); limparAncoraPendente(); }
    else atualizarPreviewEscala();
  });
  $('scalePattern').addEventListener('change', () => {
    estado.scalePattern = $('scalePattern').value;
    atualizarPreviewEscala();   /* já limpa a âncora pendente (ver acima) */
  });
  /* --- Gavetas de criação (Curso/Módulo/Aula): quem as ABRE é o
     mecanismo de expansão única do mural (expandir(), ver
     esqueletoAula.js) — clicar no card do Curso/Módulo/Aula ou nos
     botões "➕ Novo…"; ✖ fecha sem salvar (fecharCardExpandido
     sincroniza o mural). Salvar/Publicar chama sincronizarExpansaoMural
     logo depois pra detectar o "de brinde" de auto-avanço de
     biblioteca.js (curso salvo abre a gaveta de módulo em branco;
     módulo salvo abre a de aula) e relocar pro card certo. --- */
  $('fecharGavetaCursoBtn').addEventListener('click', () => { fecharGaveta('curso'); fecharCardExpandido(); });
  $('fecharGavetaModuloBtn').addEventListener('click', () => { fecharGaveta('modulo'); fecharCardExpandido(); });
  $('fecharGavetaAulaBtn').addEventListener('click', () => { fecharGaveta('aula'); fecharCardExpandido(); });

  $('salvarRascunhoCursoBtn').addEventListener('click', () => { salvarRascunhoCurso(); sincronizarExpansaoMural(); });
  $('publicarCursoBtn').addEventListener('click', () => { publicarCurso(); sincronizarExpansaoMural(); });
  /* Capa do curso: lógica (validação/FileReader/preview) toda em
     biblioteca.js — aqui só o wiring de sempre. Reseta o <input> depois
     de ler, senão escolher o MESMO arquivo de novo não dispara 'change'. */
  $('cursoCapaInput').addEventListener('change', e => {
    aoEscolherCapaCurso(e.target.files[0]);
    e.target.value = '';
  });
  $('removerCapaCursoBtn').addEventListener('click', removerCapaGavetaCurso);

  $('wizModuloExistente').addEventListener('change', () => carregarModuloNaGaveta($('wizModuloExistente').value));
  $('wizSalvarModuloBtn').addEventListener('click', () => { salvarModulo(); sincronizarExpansaoMural(); });

  $('wizSalvarAulaBtn').addEventListener('click', () => { salvarAula(); sincronizarExpansaoMural(); });

  /* --- "➕" da árvore: popover de escolha do tipo de bloco a criar
     dentro da aula (ver abrirPopoverTipoBloco em biblioteca.js, chamado
     de dentro de renderAulaItemBib). --- */
  $('tipoBlocoPopover').addEventListener('click', ev => {
    const btn = ev.target.closest('[data-tipo-bloco]');
    if (btn) criarBlocoEscolhido(btn.dataset.tipoBloco);
  });
  document.addEventListener('click', ev => {
    const pop = $('tipoBlocoPopover'), ePop = $('exportarFormatoPopover');
    if (pop.style.display !== 'none' && !pop.contains(ev.target) && !ev.target.closest('.checklist-hover-btn')) fecharPopoverTipoBloco();
    if (ePop.style.display !== 'none' && !ePop.contains(ev.target) && !ev.target.closest('.export-nivel-btn')
      && !ev.target.closest('.exportar-picker-item') && ev.target.id !== 'exportarSeletorConfirmarBtn') ePop.style.display = 'none';
  });

  /* --- Barra de ações flutuante da Linha do Tempo (seleção múltipla,
     Shift+clique — ver atualizarBarraSelecaoMultipla em linhaDoTempo.js).
     Só Copiar/Colar/Excluir: os botões de TÉCNICA soltos (S/Pop/Ghost)
     saíram (ticket da edição em massa) — técnica/dedo/articulação em
     massa agora se aplicam pela barra lateral de Digitação, que opera
     em modo "aplicar à seleção" com 2+ notas selecionadas (ver o
     wiring dos .fbtn mais abaixo). --- */
  $('bulkDeleteBtn').addEventListener('click', () => excluirSelecaoEmMassa());
  $('bulkCopyBtn').addEventListener('click', () => copiarSelecao());
  $('bulkPasteBtn').addEventListener('click', () => colarNoCursor());
  /* "✓ Salvar Nome da Aula": trava o campo pra evitar mudar o nome sem
     querer enquanto os exercícios são montados — clique no botão ou
     Enter no próprio campo fazem a mesma coisa (ver travarNomeAula em
     biblioteca.js). */
  $('salvarNomeAulaBtn').addEventListener('click', travarNomeAula);
  $('exAula').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); travarNomeAula(); } });
  /* Modo Aluno: a seleção de aula virou checklist clicável — cada linha
     já liga selecionarAulaAluno no próprio render (ver renderAlunoAulas
     em biblioteca.js), sem listener central aqui. */
  /* Modo Aluno: botões de play/parar embutidos no Gestor de Estudos — mesma ação do header */
  const gestorPlayBtn = $('gestorPlayBtn');
  if (gestorPlayBtn) gestorPlayBtn.addEventListener('click', () => $('playBtn').click());
  const gestorStopBtn = $('gestorStopBtn');
  if (gestorStopBtn) gestorStopBtn.addEventListener('click', () => $('stopBtn').click());
  /* Exportar Exercício (rodapé da sidebar da Prática): PDF do exercício
     ABERTO, na visão ativa — Partitura exporta partitura; Tablatura e
     Moderna exportam TAB (fallback mais legível pra compartilhar). O
     habilitado/desabilitado visual é 100% CSS (body.aluno-foco-exercicio,
     ver .exportar-pratica-item em estilo.css) — aqui só o re-guard. */
  const exportarPraticaBtn = $('exportarPraticaBtn');
  if (exportarPraticaBtn) exportarPraticaBtn.addEventListener('click', () => {
    if (!document.body.classList.contains('aluno-foco-exercicio')) return;
    if (estado.aulaAtivaId == null || estado.blocoAtivoAlunoId == null) return;
    const partes = estado.tlView === 'partitura' ? 'pauta' : 'tab';   /* tokens de geometria() em partitura.js */
    exportarExercicioPraticaPDF(estado.aulaAtivaId, estado.blocoAtivoAlunoId, partes);
  });
  /* "✕ Limpar seleção" (sidebar esquerda da Prática): desmarca o bloco
     ativo e volta pra tela de Boas-Vindas — selecionarBlocoAluno(null,
     null) limpa estado + progresso persistido e cai no caminho sem
     bloco (ativarBoasVindas); o re-render tira o destaque da árvore.
     stopPlayback antes: o caminho sem bloco não para o áudio sozinho. */
  $('alunoLimparSelecaoBtn').addEventListener('click', () => {
    if (estado.playing) stopPlayback();
    selecionarBlocoAluno(null, null);
    recolherArvoreAluno();   /* fecha o curso expandido — a lista volta a exibir TODOS os cursos (inclui o renderAlunoAulas) */
  });

  /* --- Coluna direita do Estúdio (.estudio-config): só o card Exercício
     é recolhível (Harmonia/Ritmo/Digitação ficam sempre visíveis, sem
     clique — ver index.html/estilo.css). --- */
  $('estudioItemExercicio').addEventListener('click', () => {
    $('estudioCardExercicio').classList.toggle('aberto');
  });

  /* --- Digitação muda de casa conforme a rota: na rota estudio o
     painel (.digitacao-panel, nó ÚNICO — listeners sobrevivem ao
     insertBefore/appendChild) entra ANTES de Velocidade — ordem final
     da sidebar direita: Harmonia → Digitação → Velocidade (Velocidade
     sempre o ÚLTIMO painel, nunca intercalada); fora da rota estudio
     volta pro fim de .aluno-col-direita (posição original, preservando
     o glossário do Modo Prática — ali a ordem visual é feita por CSS
     order:-1, não por posição no DOM). Mesmo padrão de MutationObserver
     que o router já usa pra data-bloco-tipo. --- */
  const digitacaoPanel = document.querySelector('.digitacao-panel');
  const reposicionarDigitacao = () => {
    const rota = document.body.dataset.rota;
    const alvo = rota === 'estudio' ? $('estudioConfig') : document.querySelector('.aluno-col-direita');
    if (!alvo || digitacaoPanel.parentElement === alvo) return;
    /* insertBefore(node, null) equivale a appendChild — cobre o caso da
       Prática (antesDe null) sem precisar de um branch separado. */
    const antesDe = rota === 'estudio' ? alvo.querySelector('.aluno-velocidade-panel') : null;
    alvo.insertBefore(digitacaoPanel, antesDe);
  };
  new MutationObserver(reposicionarDigitacao)
    .observe(document.body, { attributes: true, attributeFilter: ['data-rota'] });
  reposicionarDigitacao();

  /* --- "➕ Novo Exercício" (sidebar do Estúdio): preserva o trabalho
     aberto (salvarAlteracoesBloco — só se houver algo a salvar, senão
     criaria um avulso vazio) e zera o editor pro estado autônomo em
     branco: sem ids de bloco/aula, sem data-bloco-tipo, 4/4, BPM 80,
     campos limpos. clearAll (edicao.js) cuida de events/cursor/seleção/
     anotação; o resto é reset manual dos mesmos campos que
     aplicarExercicioNoEditor preenche. --- */
  $('novoExercicioBtn').addEventListener('click', () => {
    if (estado.blocoEmEdicaoId != null || estado.events.length) salvarAlteracoesBloco();
    clearAll();
    estado.blocoEmEdicaoId = null;
    estado.aulaEmEdicaoId = null;
    estado.exercicioAtivoId = null;
    delete document.body.dataset.blocoTipo;
    estado.compassos = [{ atCompasso: 0, num: 4, den: 4 }];
    estado.anacrusia = 0;
    estado.palhetadaAlternada = false;   /* configs por exercício — novo em branco nasce com as duas desligadas */
    estado.sweepAtivo = false;
    document.body.dataset.palhetadaAlternada = '';
    document.body.dataset.sweepAtivo = '';
    $('timeSig').value = '4/4';
    const anEl = $('anacruseSelect'); if (anEl) anEl.value = '0';
    const capoEl = $('capoSelect'); if (capoEl) { capoEl.value = '0'; capoEl.dispatchEvent(new Event('change')); }   /* exercício em branco nunca herda capotraste */
    $('bpm').value = 80;
    $('bpm').dispatchEvent(new Event('input'));
    $('exName').value = '';
    /* Harmonia volta pra tônica padrão C (exercício em branco não herda
       a tonalidade do anterior — 'change' re-renderiza o preview no
       braço; o tipo de escala fica como está). */
    $('scaleRoot').value = '0';
    $('scaleRoot').dispatchEvent(new Event('change'));
    renderTimeline();
    atualizarPainelEstudos();
    /* Feedback visível SEMPRE (mesmo com o editor já em branco): abre o
       card Exercício na coluna direita com o cursor no nome. */
    $('estudioCardExercicio').classList.add('aberto');
    $('exName').focus();
  });

  /* --- "💾 Salvar Alterações" (seção Exercício da coluna direita):
     grava o bloco selecionado na hora (ver salvarAlteracoesBloco em
     biblioteca.js — mesma função chamada automaticamente ao trocar de
     bloco na árvore). Se o bloco aberto veio do CTA "Criar exercício"
     de um slot pendente do Esqueleto da Aula (marca em sessionStorage —
     ver esqueletoAula.js), salvar vincula o exercício ao slot e DEVOLVE
     o professor pro Gestor. --- */
  $('salvarAlteracoesBlocoBtn').addEventListener('click', () => {
    const blocoSalvo = estado.blocoEmEdicaoId;
    salvarAlteracoesBloco();
    if (blocoSalvo != null && sessionStorage.getItem(BTP_SLOT_ORIGEM) === String(blocoSalvo)) {
      sessionStorage.removeItem(BTP_SLOT_ORIGEM);
      location.hash = '#gestor';
    }
  });
  /* Blocos Texto/Vídeo: a seção Exercício (dona do botão acima) fica
     escondida nesses tipos — cada painel tem um proxy que dispara o
     MESMO fluxo, sem duplicar id. */
  $('salvarBlocoTextoBtn').addEventListener('click', () => $('salvarAlteracoesBlocoBtn').click());
  $('salvarBlocoVideoBtn').addEventListener('click', () => $('salvarAlteracoesBlocoBtn').click());

  /* --- Digitação ---
     Modo "aplicar à seleção" (ticket da edição em massa): com 2+ notas
     selecionadas na Linha do Tempo (estado.selectedRange), cada
     controle do painel delega pras funções de massa de edicao.js
     (aplicarDigitacaoEmMassa e irmãs — mesma base já usada pela antiga
     barra de seleção); sem seleção múltipla, o fluxo single-note de
     digitacao.js de sempre. A delegação vive AQUI de propósito:
     digitacao.js continua single-note puro (só updateFingerUI conhece
     o modo massa, pra destravar o painel/hint/estados .on). Os atalhos
     de teclado (dígitos 0-8, mais abaixo) disparam .click() nos botões
     reais — herdam a delegação de graça. */
  const emSelecaoMultipla = () => estado.selectedRange && estado.selectedRange.length >= 2;
  $('altIM').addEventListener('click', alternateIM);
  $('clearFing').addEventListener('click', clearFingering);
  document.querySelectorAll('.fbtn[data-lh]').forEach(b => b.addEventListener('click', () =>
    emSelecaoMultipla() ? aplicarDigitacaoEmMassa('lh', b.dataset.lh) : setFinger('lh', b.dataset.lh)));
  document.querySelectorAll('.fbtn[data-rh]').forEach(b => b.addEventListener('click', () =>
    emSelecaoMultipla() ? aplicarDigitacaoEmMassa('rh', b.dataset.rh) : setFinger('rh', b.dataset.rh)));
  document.querySelectorAll('.fbtn[data-tec]').forEach(b => b.addEventListener('click', () =>
    emSelecaoMultipla() ? aplicarTecnicaEmMassa(b.dataset.tec) : setTecnicaAtaque(b.dataset.tec)));
  document.querySelectorAll('.fbtn[data-art]').forEach(b => b.addEventListener('click', () =>
    emSelecaoMultipla() ? aplicarDigitacaoEmMassa('art', b.dataset.art) : setArticulacao(b.dataset.art)));
  $('ghostBtn').addEventListener('click', () =>
    emSelecaoMultipla() ? marcarGhostEmMassa() : toggleGhost());

  /* --- "A" (Alternada) e "S" (Sweep) da coluna PLT (Violão/Guitarra):
     configs do EXERCÍCIO inteiro, não da nota selecionada — toggles
     independentes na UI, combináveis no cálculo (ver calcularPalhetada
     em edicao.js: trecho de sweep varre, o resto alterna com contador
     contínuo). Ativar qualquer um recalcula (com confirmação se for
     sobrescrever rh manual — a contagem vem de um dry-run do MESMO
     cálculo, então o aviso do Sweep só conta as notas de trechos de
     sweep de verdade); desativar só para de recalcular — as notas
     mantêm o último rh. Estado visual dos botões dirigido por
     body[data-*] (CSS puro — biblioteca.js grava os mesmos datasets ao
     carregar um exercício salvo). --- */
  function ligarTogglePalhetada(btnId, campo, datasetKey) {
    const btn = $(btnId);
    if (!btn) return;
    btn.addEventListener('click', () => {
      if (emModoAluno()) return;
      if (!estado[campo]) {
        estado[campo] = true;   /* liga antes do dry-run: a contagem precisa refletir o cálculo COM este toggle */
        const sobrescritas = contarPalhetadasSobrescritas();
        if (sobrescritas > 0 && !confirm(`Isso vai recalcular a direção de palhetada de ${sobrescritas} nota(s). Continuar?`)) {
          estado[campo] = false;
          return;
        }
        snapshot();
        recalcularPalhetada();
        renderTimeline();
      } else {
        estado[campo] = false;   /* notas mantêm o último rh — só para de recalcular */
      }
      document.body.dataset[datasetKey] = estado[campo] ? '1' : '';
    });
  }
  ligarTogglePalhetada('pltAlternadaBtn', 'palhetadaAlternada', 'palhetadaAlternada');
  ligarTogglePalhetada('pltSweepBtn', 'sweepAtivo', 'sweepAtivo');

  /* --- Manual do usuário em abas (o modal continua no DOM; os antigos
     pontos de entrada — avatar do assistente + "Precisa de ajuda?" no
     rodapé da sidebar — foram removidos por decisão de produto, então
     hoje o modal fica sem gatilho de abertura na UI; fechar/Esc seguem
     ligados pra quando um novo ponto de entrada existir). --- */
  $('fecharManual').addEventListener('click', () => $('manualModal').style.display = 'none');
  document.querySelectorAll('#manualTabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#manualTabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.manual-aba').forEach(a => a.classList.toggle('on', a.dataset.manualAba === b.dataset.manualTab));
  }));

  /* --- Cadastro/Entrar — MOCKUP de demonstração (ver aviso completo em
     cadastroDemo.js): abre/fecha o modal, alterna Professor↔Aluno,
     cadastra + já entra (mesma ação do botão "Entrar" de um cadastro
     existente) navegando pra #gestor/#aluno. NUNCA valida senha de
     verdade — é só o suficiente pra demonstrar o fluxo. --- */
  const entrarComo = (papel, pessoa) => {
    definirSessaoAtiva(papel, pessoa.id);
    renderSessaoUI();
    renderAlunoAulas();   /* filtro de liberação por aluno entra/sai com a sessão (ver renderAlunoAulas em biblioteca.js) */
    $('cadastroModal').style.display = 'none';
    location.hash = papel === 'professor' ? '#gestor' : '#aluno';
  };
  const abrirCadastroModal = () => {
    renderCadastroModal(entrarComo);
    $('cadastroModal').style.display = 'flex';
  };
  $('cadastroAbrirBtn').addEventListener('click', abrirCadastroModal);
  $('fecharCadastroModalBtn').addEventListener('click', () => { $('cadastroModal').style.display = 'none'; });
  document.querySelectorAll('.cadastro-papel-toggle button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('.cadastro-papel-toggle button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.cadastro-painel').forEach(p => p.style.display = p.dataset.papelPainel === b.dataset.papel ? '' : 'none');
  }));
  $('cadastroProfessorSalvarBtn').addEventListener('click', () => {
    const nome = $('cadastroProfessorNome').value.trim();
    if (!nome) { $('cadastroProfessorNome').focus(); return; }
    const pessoa = cadastrarProfessorDemo({
      nome, email: $('cadastroProfessorEmail').value, senha: $('cadastroProfessorSenha').value
    });
    entrarComo('professor', pessoa);
  });
  $('cadastroAlunoSalvarBtn').addEventListener('click', () => {
    const nome = $('cadastroAlunoNome').value.trim();
    if (!nome) { $('cadastroAlunoNome').focus(); return; }
    const pessoa = cadastrarAlunoDemo({
      nome, email: $('cadastroAlunoEmail').value, senha: $('cadastroAlunoSenha').value,
      codigoTurma: $('cadastroAlunoTurma').value
    });
    entrarComo('aluno', pessoa);
  });

  /* --- "Logado como" (badge canto superior, todas as rotas) — MOCKUP,
     ver aviso completo em cadastroDemo.js. "Sair" NUNCA navega — só
     limpa a sessão, o usuário continua exatamente onde estava. --- */
  $('sessaoBadgeBtn').addEventListener('click', ev => {
    ev.stopPropagation();
    $('sessaoBadge').classList.toggle('aberto');
  });
  document.addEventListener('click', () => $('sessaoBadge').classList.remove('aberto'));

  $('sessaoSairBtn').addEventListener('click', () => {
    encerrarSessaoDemo();
    renderSessaoUI();
    renderAlunoAulas();   /* sem sessão de aluno a árvore volta a mostrar tudo, sem F5 */
    $('sessaoBadge').classList.remove('aberto');
  });

  /* --- Barra de rodapé (Modo Aluno): "🔊 Volume Geral" — ganho mestre
     real de saída (instrumento + clique), ver ajustarVolumeGeral em
     audio.js. --- */
  const volumeGeralAluno = $('volumeGeralAluno');
  const volumeGeralProf = $('volumeGeralProf');
  if (volumeGeralAluno) volumeGeralAluno.addEventListener('input', () => {
    ajustarVolumeGeral(parseInt(volumeGeralAluno.value) / 100);
    if (volumeGeralProf) volumeGeralProf.value = volumeGeralAluno.value;   /* espelho do rodapé do Estúdio */
  });
  /* Mesmo ganho mestre no rodapé do Estúdio (Professor) — espelhado com
     o slider do Aluno, igual ao padrão do BPM. */
  if (volumeGeralProf) volumeGeralProf.addEventListener('input', () => {
    ajustarVolumeGeral(parseInt(volumeGeralProf.value) / 100);
    if (volumeGeralAluno) volumeGeralAluno.value = volumeGeralProf.value;
  });

  /* --- Drive leve (rodapé do Estúdio e da Prática, Guitarra só — os
     botões nem existem visualmente fora dela, ver #driveBtn/
     #driveBtnAluno em estilo.css): religa o bus do sampler pra dentro/
     fora do soft-clip em tempo real (setDrive em audio.js). Efêmero —
     sem persistência, reseta em reload/troca. Os 2 botões (Estúdio e
     Prática) espelham o MESMO estado.driveAtivo — clicar em qualquer
     um liga/desliga os dois juntos, já que é o mesmo efeito no mesmo
     bus de áudio. --- */
  const driveBtns = [$('driveBtn'), $('driveBtnAluno')].filter(Boolean);
  driveBtns.forEach(btn => btn.addEventListener('click', () => {
    estado.driveAtivo = !estado.driveAtivo;
    setDrive(estado.driveAtivo);
    driveBtns.forEach(b => b.classList.toggle('on', estado.driveAtivo));
  }));

  /* --- Importar Guitar Pro (.gp/GP7, sidebar do Gestor): abre o
     seletor de arquivo, parseia (importarGp.js) e lista as faixas no
     modal pra escolha MANUAL; no clique da faixa, valida contra o
     instrumento ativo (nº de cordas bloqueia; tipo divergente pede
     confirmação) e cria o exercício AVULSO na Biblioteca. --- */
  const gpInput = $('importarGpInput');
  let gpDocAberto = null;
  if ($('importarGpBtn')) $('importarGpBtn').addEventListener('click', () => gpInput.click());
  if ($('gpImportFecharBtn')) $('gpImportFecharBtn').addEventListener('click', () => { $('gpImportModal').style.display = 'none'; gpDocAberto = null; });
  if (gpInput) gpInput.addEventListener('change', async () => {
    const arquivo = gpInput.files[0];
    gpInput.value = '';   /* permite reimportar o mesmo arquivo depois */
    if (!arquivo) return;
    try {
      gpDocAberto = abrirGp(await arquivo.arrayBuffer());
    } catch (e) {
      alert(e.message);
      return;
    }
    $('gpImportArquivoNome').textContent = arquivo.name;
    const lista = $('gpImportFaixas');
    lista.innerHTML = '';
    listarFaixas(gpDocAberto).forEach(faixa => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'gp-import-faixa';
      const nome = document.createElement('span'); nome.textContent = faixa.nome;
      const info = document.createElement('small'); info.textContent = `${faixa.tipo || 'instrumento ?'} · ${faixa.pitches.length} cordas`;
      b.appendChild(nome); b.appendChild(info);
      b.addEventListener('click', () => {
        const problema = validarFaixa(faixa);
        if (problema) {
          if (problema.bloqueia) { alert(problema.msg); return; }
          if (!confirm(problema.msg)) return;
        }
        const convertido = converterFaixa(gpDocAberto, faixa.id);
        if (!convertido.events.length) { alert(`A faixa "${faixa.nome}" não tem notas importáveis.`); return; }
        const ex = criarExercicioImportado(`${arquivo.name.replace(/\.gp$/i, '')} — ${faixa.nome}`, convertido);
        $('gpImportModal').style.display = 'none';
        gpDocAberto = null;
        renderAulasCriadas();   /* Biblioteca re-renderiza e o avulso novo aparece na hora */
        alert(`Exercício "${ex.name}" importado pra Biblioteca (${convertido.events.length} notas).`);
      });
      lista.appendChild(b);
    });
    $('gpImportModal').style.display = 'flex';
  });

  /* --- Fluxo guiado (Modo Aluno): "Concluir Exercício & Próximo" /
     "Finalizar Curso!" — ver concluirExercicioEAvancar em
     biblioteca.js, que já decide qual dos dois está acontecendo. --- */
  const concluirExercicioBtn = $('concluirExercicioBtn');
  if (concluirExercicioBtn) concluirExercicioBtn.addEventListener('click', concluirExercicioEAvancar);
  /* Padrões de visualização da Prática (item confirmado do produto):
     todo exercício aberto no Modo Aluno entra em "Professor de frente"
     + Linha do Tempo "Moderna", independente do que estava selecionado
     — o aluno pode trocar depois (chaveadores continuam ativos). O
     disparo é de selecionarBlocoAluno (biblioteca.js), via registro
     (sem ciclo de import); as 3 linhas do tlView são as mesmas do
     clique no #tlViewSeg acima. */
  registrarPadroesVisuaisPratica(() => {
    if (estado.view !== 'teacher') definirVisaoBraco('teacher');
    if (estado.tlView !== 'moderno') {
      estado.tlView = 'moderno';
      document.querySelectorAll('#tlViewSeg [data-tl-view]').forEach(x => x.classList.toggle('on', x.dataset.tlView === 'moderno'));
      $('tlPanel').classList.remove('modo-tablatura');
    }
  });
  /* Tela de Parabéns (conclusão automática por tempo — ver
     treinoExercicio.js): continuar no mesmo exercício ou avançar. */
  const parabensContinuarBtn = $('parabensContinuarBtn');
  if (parabensContinuarBtn) parabensContinuarBtn.addEventListener('click', continuarPraticando);
  const parabensProximoBtn = $('parabensProximoBtn');
  if (parabensProximoBtn) parabensProximoBtn.addEventListener('click', avancarDoParabens);
  const fecharFinalizarCursoBtn = $('fecharFinalizarCursoBtn');
  if (fecharFinalizarCursoBtn) fecharFinalizarCursoBtn.addEventListener('click', () => { $('finalizarCursoModal').style.display = 'none'; });

  /* --- Arrasto no fundo da timeline: seleção múltipla (marquee) —
     ver tlInteracao.js. Registrado ANTES do click de cursor abaixo;
     depois de um arrasto real, o click do mesmo gesto é suprimido lá
     pra não apagar a seleção recém-feita. --- */
  ligarInteracoesTimeline();

  /* --- Clique na régua move o cursor --- */
  $('tl').addEventListener('click', ev => {
    if (emModoAluno()) return;   /* modo aluno: só visualiza o cursor deslizando no play */
    const rect = $('tl').getBoundingClientRect();
    const t = Math.round((ev.clientX - rect.left - TL_LABEL_W) / pxPerTick());
    estado.cursor = Math.max(0, t);
    estado.selectedEv = null;
    estado.selectedRange = null;
    renderTimeline();
  });

  /* --- Zoom da Linha do Tempo: escala horizontal só da timeline
     (blocos/régua/playhead/Modo Tradicional — ver pxPerTick() em
     estado.js), nunca do braço ou da exportação PNG/PDF. Multiplicador
     livre por atalho de teclado (não passos fixos), com teto/piso pra
     nunca desaparecer nem virar uma faixa gigante ilegível — mas a
     interface visual (select ao lado do título, ticket) usa valores
     fixos, mais compacto que o antigo par de botões -100%+. */
  const ZOOM_MIN = 0.4, ZOOM_MAX = 3, ZOOM_PASSO = 1.25;
  const TL_ZOOM_OPCOES = [50, 75, 100, 125, 150, 200];
  /* Sincroniza o <select> pro valor mais próximo do zoom atual — só
     DISPLAY, nunca arredonda estado.tlZoom em si. Precisa disto porque
     o atalho de teclado anda em passos multiplicativos (×1,25) que
     quase nunca batem exato numa das 6 opções fixas; sem isto o select
     ficaria "em branco" (nenhuma option bate) depois de um Ctrl+=. */
  const sincronizarTlZoomSelect = () => {
    const sel = $('tlZoomSelect');
    if (!sel) return;
    const pctAtual = estado.tlZoom * 100;
    const maisProximo = TL_ZOOM_OPCOES.reduce((a, b) => Math.abs(b - pctAtual) < Math.abs(a - pctAtual) ? b : a);
    sel.value = String(maisProximo);
  };
  const aplicarZoomTimeline = mult => {
    estado.tlZoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, estado.tlZoom * mult));
    renderTimeline();
    sincronizarTlZoomSelect();
  };
  const tlZoomSelect = $('tlZoomSelect');
  if (tlZoomSelect) {
    tlZoomSelect.addEventListener('change', () => {
      estado.tlZoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, parseInt(tlZoomSelect.value, 10) / 100));
      renderTimeline();
    });
  }

  /* --- Atalhos de teclado --- */
  const TIPOS_INPUT_TEXTO = ['text', 'email', 'password', 'number', 'search', 'tel', 'url'];
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'TEXTAREA') return;
    if (e.target.tagName === 'INPUT' && TIPOS_INPUT_TEXTO.includes(e.target.type)) return;  /* digitando em QUALQUER campo de texto: atalhos desligados (era só type=text — password/email/number ficavam de fora e o blur() abaixo cortava a digitação a cada tecla) */
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') e.target.blur();
    /* Figuras rítmicas nas LETRAS (a→semibreve … j→semifusa, k=ponto,
       l=pausa) — os dígitos 1-7 e o 'p' antigos SAÍRAM daqui de
       propósito (decisão confirmada): os dígitos agora são da
       Digitação (0-4 dedos ME · 5-9 mão direita/PLT, abaixo). Números
       de quiáltera (botões tuplet) seguem SEM atalho, como pedido. */
    const figsLetras = { a: 3840, s: 1920, d: 960, f: 480, g: 240, h: 120, j: 60 };
    const kLower = e.key.toLowerCase();
    const ehCordas = (estado.instrumentoAtivo || 'baixo') !== 'baixo';
    if (e.code === 'Space') {
      e.preventDefault();
      $('playBtn').click();   /* mesmo toggle Tocar/Pausar do botão (ver acima) */
    }
    else if (kLower === 'z') { undo(); }
    else if (e.key === '.' || kLower === 'k') { $('dotBtn').click(); }
    else if (kLower === 'l') { placeRest(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { deleteSelected(e.shiftKey); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); moveSelection(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); moveSelection(-1); }
    else if (e.key === 'Escape') {
      if ($('manualModal').style.display === 'flex') $('manualModal').style.display = 'none';
      else if ($('cadastroModal').style.display === 'flex') $('cadastroModal').style.display = 'none';
      else if ($('finalizarCursoModal').style.display === 'flex') $('finalizarCursoModal').style.display = 'none';
      else if ($('exportarSeletorModal').style.display === 'flex') $('exportarSeletorModal').style.display = 'none';
      else if ($('exportarPickerModal').style.display === 'flex') $('exportarPickerModal').style.display = 'none';
      else if ($('tipoBlocoPopover').style.display !== 'none') fecharPopoverTipoBloco();
      else if ($('exportarFormatoPopover').style.display !== 'none') $('exportarFormatoPopover').style.display = 'none';
      else if (estado.playing) stopPlayback();   /* Esc força Parar + reseta a agulha ao início — só quando não há modal/popover pra fechar antes */
      else { estado.selectedEv = null; estado.selectedRange = null; renderTimeline(); }
    }
    /* Ctrl/Cmd+C e Ctrl/Cmd+V: copiar/colar trecho da Linha do Tempo (ver
       Barra de Ações Flutuante) — checado ANTES do atalho solto "v" (troca
       de visão do braço) abaixo, senão Ctrl+V também trocaria a visão. */
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); copiarSelecao(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { e.preventDefault(); colarNoCursor(); }
    /* Ctrl/Cmd+=/Ctrl/Cmd+-: zoom horizontal da Linha do Tempo — mesmo
       aplicarZoomTimeline dos antigos botões -100%+ (removidos da barra,
       ver acima); '=' cobre tanto a tecla sem Shift quanto com (a maioria
       dos teclados manda '+' só com Shift, mas alguns layouts/o numpad
       mandam '+' direto). */
    else if ((e.ctrlKey || e.metaKey) && (e.key === '=' || e.key === '+')) { e.preventDefault(); aplicarZoomTimeline(ZOOM_PASSO); }
    else if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); aplicarZoomTimeline(1 / ZOOM_PASSO); }
    else if (kLower === 'v') {
      const t = document.querySelector(`[data-view="${estado.view === 'player' ? 'teacher' : 'player'}"]`);
      t && t.click();   /* funciona inclusive durante o playback */
    }
    else if (figsLetras[kLower] !== undefined) {
      const el = document.querySelector(`.fig[data-dur="${figsLetras[kLower]}"]`);
      el && el.click();
    }
    /* ---- Digitação por dígitos (disparam o CLIQUE dos botões reais —
       mesmos pré-requisitos deles: setFinger exige nota selecionada e
       ignora sozinho quando não há). 0-4 = dedos ME. 5-8 = P/I/M/A.
       9 muda por instrumento: I-M no Baixo · toggle Alternada em
       Violão/Guitarra (onde I-M não existe mais). ç = toggle Sweep e
       setas ↑/↓ = palhetada, só em Violão/Guitarra (no Baixo os botões
       PLT existem no DOM mas escondidos — o gate por instrumento evita
       clique fantasma neles). ---- */
    else if (/^[0-4]$/.test(e.key)) {
      const b = document.querySelector(`.fbtn[data-lh="${e.key}"]`);
      b && b.click();
    }
    else if (/^[5-8]$/.test(e.key)) {
      const rh = { 5: 'P', 6: 'I', 7: 'M', 8: 'A' }[e.key];
      const b = document.querySelector(`.fbtn[data-rh="${rh}"]`);
      b && b.click();
    }
    else if (e.key === '9') {
      const b = ehCordas ? $('pltAlternadaBtn') : $('altIM');
      b && b.click();
    }
    else if (kLower === 'ç' && ehCordas) {
      const b = $('pltSweepBtn');
      b && b.click();
    }
    else if (e.key === 'ArrowDown' && ehCordas) {
      e.preventDefault();
      const b = document.querySelector('.fc-row-plt .fbtn[data-rh="↓"]');
      b && b.click();
    }
    else if (e.key === 'ArrowUp' && ehCordas) {
      e.preventDefault();
      const b = document.querySelector('.fc-row-plt .fbtn[data-rh="↑"]');
      b && b.click();
    }
  });
}
