/* ================= Controles =================
   Liga todos os elementos da interface aos módulos: transporte, figuras
   rítmicas, visão/região do braço, bibliotecas, digitação, tab e os
   atalhos de teclado. Chamado uma vez na inicialização. */

import { $ } from './dom.js';
import { estado, emModoAluno, curDur, pxPerTick } from './estado.js';
import {
  undo, clearAll, placeRest, deleteSelected, moveSelection,
  applyDurToSelected, insertRestAfterSelected, preencherPausas, aplicarTupletNaSelecao,
  aplicarTecnicaEmMassa, marcarGhostEmMassa, excluirSelecaoEmMassa, copiarSelecao, colarNoCursor
} from './edicao.js';
import { renderTimeline, getMedidas } from './linhaDoTempo.js';
import { buildFretboard, setLabelMode, mostrarEscalaNoBraco, limparEscalaNoBraco, atualizarNumCasas, atualizarMapaCompleto } from './braco.js';
import { startPlayback, stopPlayback, pausePlayback } from './player.js';
import { setFinger, setArticulacao, setTecnicaAtaque, toggleGhost, alternateIM, clearFingering } from './digitacao.js';
import { insertScale, tocarEscala, getIntervalos, todasOcorrencias, aplicarPadrao } from './escalas.js';
import {
  renderAulasCriadas, renderAlunoAulas, limparExercicioAluno,
  cancelarEdicaoExercicio, travarNomeAula,
  aplicarTemplateAula, duplicarEVariarAtivo, abrirVarPopover, fecharVarPopover, executarVarPopover,
  alternarGaveta, fecharGaveta,
  salvarRascunhoCurso, publicarCurso,
  carregarModuloNaGaveta, salvarModulo,
  salvarAula, wizardAdicionarOutroExercicio, concluirExercicios,
  irParaEditor, salvarExercicioAtual, acionarBotaoGateVideo, concluirExercicioEAvancar
} from './biblioteca.js';
import {
  exportarExercicioPNG, exportarExercicioPDF, exportarAulaPNG, exportarAulaPDF,
  exportarExercicioSalvoPDF, exportarExercicioSalvoJSON,
  exportarAulaSalvaPDF, exportarAulaSalvaJSON,
  exportarModuloPDF, exportarModuloJSON,
  exportarCursoPDF, exportarCursoJSON
} from './exportar.js';
import { carregarCursos, carregarModulos, carregarAulas } from './storage.js';
import { TL_LABEL_W, duracoesTuplet, FIGURAS } from './modelo.js';
import { atualizarPainelEstudos } from './gestorEstudos.js';
import { criarKnob } from './knob.js';
import { reposicionarTutorAberto } from './tutor.js';
import { abrirModalVideo, fecharModalVideo } from './video.js';

/* ---------------- Exportar por Nível (Curso/Módulo/Aula/Exercício JÁ
   SALVOS — ver .export-menu-niveis em index.html) ----------------
   Diferente do .export-menu tradicional (que exporta o que está aberto
   no editor AGORA), este menu identifica o item ATIVO no contexto —
   curso/módulo do cartão superior, aula em edição/selecionada na
   árvore, exercício carregado no editor a partir de uma aula salva —
   e, sem item ativo naquele nível, abre um seletor rápido antes de
   perguntar o formato (PDF ou JSON). */
let exportarNivelPendente = null;   /* { nivel, id, aulaId? } aguardando escolha de formato no popover */
const NIVEL_ROTULO = { curso: 'Curso', modulo: 'Módulo', aula: 'Aula', exercicio: 'Exercício' };

function itemAtivoDoNivelExportacao(nivel) {
  if (nivel === 'curso') {
    if (!estado.cursoAtivoId) return null;
    return carregarCursos().some(c => c.id === estado.cursoAtivoId) ? { id: estado.cursoAtivoId } : null;
  }
  if (nivel === 'modulo') {
    if (!estado.moduloAtivoId) return null;
    return carregarModulos().some(m => m.id === estado.moduloAtivoId) ? { id: estado.moduloAtivoId } : null;
  }
  if (nivel === 'aula') {
    const id = estado.aulaEmEdicaoId || estado.aulaSelecionadaBibId;
    if (id == null) return null;
    return carregarAulas().some(a => a.id === id) ? { id } : null;
  }
  if (nivel === 'exercicio') {
    if (estado.exercicioAtivoId == null) return null;
    const aula = carregarAulas().find(a => a.exercicios.some(ex => ex.id === estado.exercicioAtivoId));
    return aula ? { id: estado.exercicioAtivoId, aulaId: aula.id } : null;
  }
  return null;
}

function listaParaSeletorExportacao(nivel) {
  if (nivel === 'curso') return carregarCursos().map(c => ({ id: c.id, rotulo: c.nome }));
  if (nivel === 'modulo') return carregarModulos().map(m => ({ id: m.id, rotulo: m.nome }));
  if (nivel === 'aula') return carregarAulas().map(a => ({ id: a.id, rotulo: a.nome }));
  if (nivel === 'exercicio') {
    const out = [];
    carregarAulas().forEach(aula => (aula.exercicios || []).forEach(ex => out.push({ id: ex.id, aulaId: aula.id, rotulo: `${aula.nome} — ${ex.name}` })));
    return out;
  }
  return [];
}

function posicionarExportarFormatoPopover(anchorEl) {
  const pop = $('exportarFormatoPopover');
  const r = anchorEl.getBoundingClientRect();
  pop.style.top = Math.min(window.innerHeight - 130, r.bottom + 4) + 'px';
  pop.style.left = Math.min(window.innerWidth - 220, Math.max(4, r.left)) + 'px';
  pop.style.display = 'flex';
}

async function executarExportacaoPorNivel(nivel, formato, id, aulaId) {
  try {
    if (nivel === 'curso') { if (formato === 'pdf') await exportarCursoPDF(id); else exportarCursoJSON(id); return; }
    if (nivel === 'modulo') { if (formato === 'pdf') await exportarModuloPDF(id); else exportarModuloJSON(id); return; }
    if (nivel === 'aula') { if (formato === 'pdf') await exportarAulaSalvaPDF(id); else exportarAulaSalvaJSON(id); return; }
    if (nivel === 'exercicio') { if (formato === 'pdf') await exportarExercicioSalvoPDF(aulaId, id); else exportarExercicioSalvoJSON(aulaId, id); return; }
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
     central (Cabeçote/Pedaleira/Braço/Linha do Tempo). Se o balão do
     Tutor estiver aberto, reposiciona ele (e o avatar) depois que a
     transição CSS termina (.3s, ver estilo.css), pra acompanhar a nova
     borda esquerda da área central em vez de ficar "grudado" no lugar
     antigo. --- */
  $('sidebarToggleBtn').addEventListener('click', () => {
    document.body.classList.toggle('sidebar-colapsada');
    setTimeout(reposicionarTutorAberto, 320);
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

  /* O cronômetro do painel Evolução não tem controles próprios: é só um
     visor do timer de prática, que já está 100% sincronizado ao playback
     (ver iniciarSessaoPratica/pausarSessaoPratica em gestorEstudos.js,
     chamados pelo player). Tocar/Parar no transporte comandam os dois. */
  $('metroBtn').addEventListener('click', () => {
    if (estado.playing && estado.metroOnly) stopPlayback();
    else { if (estado.playing) stopPlayback(); startPlayback(true); }
  });
  $('clickVolCtl').addEventListener('input', () => {
    estado.clickVol = $('clickVolCtl').value / 100;
    $('clickIcon').textContent = estado.clickVol <= 0 ? '🔕' : '🔔';
    const pill = $('metroPillBtn'); if (pill) pill.classList.toggle('on', estado.clickVol > 0);
  });
  $('clickVolCtl').dispatchEvent(new Event('input'));   /* sincroniza a pílula/ícone com o volume inicial (60) */
  $('undoBtn').addEventListener('click', undo);
  $('clearBtn').addEventListener('click', clearAll);

  /* --- Linha do Tempo: chave Tradicional/Moderno (mesmo padrão visual e
     de wiring do seg de Visão do Braço acima — ver [data-view]) alterna
     partitura+tab impressa <-> blocos neon (só visual, ver partitura.js —
     não toca no áudio nem em estado.events). Travada em Tradicional no
     Modo Aluno (ver entrarModoAluno em modo.js) — o aluno só acompanha,
     nunca edita, então o clique aqui é ignorado nesse modo (mesma régua
     do clique na régua da timeline, controles.js mais abaixo). --- */
  document.querySelectorAll('#tlViewSeg [data-tl-view]').forEach(b => b.addEventListener('click', () => {
    if (emModoAluno()) return;
    document.querySelectorAll('#tlViewSeg [data-tl-view]').forEach(x => x.classList.toggle('on', x === b));
    estado.modoTablatura = b.dataset.tlView === 'tradicional';
    $('tlPanel').classList.toggle('modo-tablatura', estado.modoTablatura);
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

  /* --- Opções de visualização do braço: N° das Casas / Mapa Completo --- */
  $('numCasasBtn').addEventListener('change', e => {
    estado.mostrarNumCasas = e.target.checked;
    atualizarNumCasas();
  });
  $('mapaCompletoBtn').addEventListener('change', e => {
    estado.mostrarMapaCompleto = e.target.checked;
    atualizarMapaCompleto();
  });

  /* --- Exportação: Exercício Atual / Aula Completa, em PNG ou PDF (via
     impressão — ver exportar.js). innerHTML (não textContent) pra não
     perder o <span class="icone-mono"> do botão ao restaurar. */
  const exportarCom = (btn, fn, rotulo) => {
    if (btn.disabled) return;
    const original = btn.innerHTML;
    btn.disabled = true; btn.textContent = 'Gerando…';
    Promise.resolve(fn()).catch(e => console.error('Falha ao exportar', rotulo, e))
      .finally(() => { btn.disabled = false; btn.innerHTML = original; });
  };
  $('exportExercicioPngBtn').addEventListener('click', () => exportarCom($('exportExercicioPngBtn'), exportarExercicioPNG, 'Exercício PNG'));
  $('exportExercicioPdfBtn').addEventListener('click', () => exportarCom($('exportExercicioPdfBtn'), exportarExercicioPDF, 'Exercício PDF'));
  $('exportAulaPngBtn').addEventListener('click', () => exportarCom($('exportAulaPngBtn'), exportarAulaPNG, 'Aula PNG'));
  $('exportAulaPdfBtn').addEventListener('click', () => exportarCom($('exportAulaPdfBtn'), exportarAulaPDF, 'Aula PDF'));

  /* --- Exportar por Nível: 4 botões (Curso/Módulo/Aula/Exercício) →
     popover de formato (ou seletor rápido antes, sem item ativo). --- */
  document.querySelectorAll('.export-nivel-btn').forEach(btn => {
    btn.addEventListener('click', ev => {
      ev.stopPropagation();
      const nivel = btn.dataset.nivel;
      const ativo = itemAtivoDoNivelExportacao(nivel);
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
    exportarNivelPendente = { nivel, id: parseInt(opt.value, 10), aulaId: opt.dataset.aulaId ? parseInt(opt.dataset.aulaId, 10) : undefined };
    const anchorBtn = $(modal.dataset.anchorBtn);
    if (anchorBtn) posicionarExportarFormatoPopover(anchorBtn);
  });
  $('exportarFormatoPopover').addEventListener('click', ev => {
    const btn = ev.target.closest('[data-formato]');
    if (!btn || !exportarNivelPendente) return;
    const { nivel, id, aulaId } = exportarNivelPendente;
    const formato = btn.dataset.formato;
    $('exportarFormatoPopover').style.display = 'none';
    exportarNivelPendente = null;
    executarExportacaoPorNivel(nivel, formato, id, aulaId);
  });

  /* --- Knob analógico (só o espelho do Modo Aluno agora — ver
     src/knob.js). O BPM mestre do Professor virou stepper +/- na toolbar
     slim (ver #bpmMenosBtn/#bpmMaisBtn abaixo); o knob só espelha o
     <input type=range> escondido correspondente, toda a leitura de áudio
     (secPerTick) continua vindo desse input, sem mudança. --- */
  const bpmAlunoKnob = $('bpmAlunoKnob') ? criarKnob({
    container: $('bpmAlunoKnob'), min: 40, max: 220, value: parseInt($('bpmAluno').value), step: 1,
    cor: '#7c3aed', gradiente: ['#7c3aed', '#22c55e'], tamanho: 132, raio: 52,
    onChange: v => { $('bpmAluno').value = v; $('bpmAluno').dispatchEvent(new Event('input')); }
  }) : null;

  /* --- BPM / compasso (mestre no Modo Professor, espelhado no Modo
     Aluno — ver .transporte-aluno em index.html) --- */
  $('bpm').addEventListener('input', () => {
    $('bpmVal').textContent = $('bpm').value;
    const bpmAluno = $('bpmAluno'); if (bpmAluno) bpmAluno.value = $('bpm').value;
    if (bpmAlunoKnob) bpmAlunoKnob.setValue(parseInt($('bpm').value));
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
  /* Pílula 🔔 (Professor, toolbar slim) = mesmo atalho de mudo/desmudo do
     clique que a chave do Modo Aluno já usa (ver metroAtivo/
     volumeAntesDoMudo abaixo): zera o volume guardando o anterior,
     restaura ao religar. Ícone (🔔/🔕) e a pílula acesa/apagada refletem
     estado.clickVol direto (ver listener de #clickVolCtl acima) — sem um
     segundo campo de estado pra dessincronizar. */
  let volumeAntesDoMudoProf = parseInt($('clickVolCtl').value) || 60;
  $('metroPillBtn').addEventListener('click', () => {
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
  }
  $('timeSig').addEventListener('change', () => {
    const [num, den] = $('timeSig').value.split('/').map(Number);
    definirCompassoNoCursor(num, den);
  });
  const anacruseSelect = $('anacruseSelect');
  if (anacruseSelect) anacruseSelect.addEventListener('change', () => {
    estado.anacrusia = parseInt(anacruseSelect.value) || 0;
    renderTimeline();
  });
  /* "Só Metrônomo" existe apenas no Cabeçote do Professor (o rack do
     Aluno virou só Velocidade). Loop é sempre ativo, sem chave própria
     (ver player.js: pausePlayback/animate/schedule usam t % T direto) —
     só PARAR ou Esc interrompem de verdade. */

  /* --- Gerador de Estudos (Modo Professor): construção da aula --- */
  $('insertScale').addEventListener('click', insertScale);
  $('tocarEscalaBtn').addEventListener('click', tocarEscala);

  /* --- Cabeçote: referência da escala/tônica selecionadas sempre visível
     no braço (sem toggle — reage direto às trocas de tônica/escala/
     padrão) — só destaque visual, nunca escreve na timeline (isso
     continua exclusivo de "＋ Gerar no Instrumento" acima). */
  function atualizarPreviewEscala() {
    const rootPc = parseInt($('scaleRoot').value) || 0;
    const ivs = getIntervalos($('scaleType').value);
    if (!ivs) { limparEscalaNoBraco(); return; }
    const ocorrencias = aplicarPadrao(todasOcorrencias(rootPc, ivs), estado.scalePattern, rootPc, ivs);
    mostrarEscalaNoBraco(ocorrencias, rootPc);
  }
  $('scaleRoot').addEventListener('change', atualizarPreviewEscala);
  $('scaleType').addEventListener('change', atualizarPreviewEscala);
  $('scalePattern').addEventListener('change', () => {
    estado.scalePattern = $('scalePattern').value;
    atualizarPreviewEscala();
  });
  $('cancelarEdicaoExercicioBtn').addEventListener('click', cancelarEdicaoExercicio);

  /* --- Barra de Fluxograma (Curso ➔ Módulo ➔ Aula ➔ Exercício): cada
     cartão abre/fecha a própria gaveta; ✖ fecha sem salvar. Ver
     alternarGaveta/fecharGaveta/etc em biblioteca.js. --- */
  $('fluxoCursoBtn').addEventListener('click', () => alternarGaveta('curso'));
  $('fluxoModuloBtn').addEventListener('click', () => alternarGaveta('modulo'));
  $('fluxoAulaBtn').addEventListener('click', () => alternarGaveta('aula'));
  $('fluxoExercicioBtn').addEventListener('click', () => alternarGaveta('exercicio'));
  $('fecharGavetaCursoBtn').addEventListener('click', () => fecharGaveta('curso'));
  $('fecharGavetaModuloBtn').addEventListener('click', () => fecharGaveta('modulo'));
  $('fecharGavetaAulaBtn').addEventListener('click', () => fecharGaveta('aula'));
  $('fecharGavetaExercicioBtn').addEventListener('click', () => fecharGaveta('exercicio'));

  $('salvarRascunhoCursoBtn').addEventListener('click', salvarRascunhoCurso);
  $('publicarCursoBtn').addEventListener('click', publicarCurso);

  $('wizModuloExistente').addEventListener('change', () => carregarModuloNaGaveta($('wizModuloExistente').value));
  $('wizSalvarModuloBtn').addEventListener('click', salvarModulo);

  $('wizSalvarAulaBtn').addEventListener('click', salvarAula);

  $('wizAdicionarOutroBtn').addEventListener('click', wizardAdicionarOutroExercicio);
  $('wizConcluirBtn').addEventListener('click', concluirExercicios);

  /* --- ⚡ Templates de Aula: dropdown simples ancorado no próprio botão
     (mesmo popover compartilhado usado pelo "Duplicar e Variar" — ver
     abaixo —, só que com opções fixas em vez de um callback por linha). */
  $('templatesBtn').addEventListener('click', ev => {
    ev.stopPropagation();
    const pop = $('templatesPopover');
    const abrindo = pop.style.display === 'none';
    fecharVarPopover(); $('varPopover').style.display = 'none';
    if (!abrindo) { pop.style.display = 'none'; return; }
    const r = $('templatesBtn').getBoundingClientRect();
    pop.style.top = Math.min(window.innerHeight - 190, r.bottom + 4) + 'px';
    pop.style.left = Math.min(window.innerWidth - 220, Math.max(4, r.left)) + 'px';
    pop.style.display = 'flex';
  });
  $('templatesPopover').addEventListener('click', ev => {
    const btn = ev.target.closest('[data-template]');
    if (!btn) return;
    $('templatesPopover').style.display = 'none';
    aplicarTemplateAula(btn.dataset.template);
  });

  /* --- 📋 Duplicar e Variar: gatilho do painel do exercício ativo (os
     outros dois — buffer da aula e Biblioteca — já abrem o mesmo
     #varPopover diretamente em biblioteca.js, perto de onde o ex/aula
     de origem é conhecido). Um único listener de clique no popover
     resolve os 3 gatilhos, via o callback guardado por abrirVarPopover. */
  $('duplicarVariarBtn').addEventListener('click', ev => { ev.stopPropagation(); abrirVarPopover(ev.currentTarget, chave => duplicarEVariarAtivo(chave)); });
  $('varPopover').addEventListener('click', ev => {
    const btn = ev.target.closest('[data-var]');
    if (btn) executarVarPopover(btn.dataset.var);
  });
  /* Fecha os dois popovers ao clicar fora deles/dos próprios gatilhos —
     o gatilho dinâmico do buffer já faz stopPropagation no próprio
     clique (ver renderBufferAula), então só precisa ficar de fora do
     fechamento aqui. */
  document.addEventListener('click', ev => {
    const tPop = $('templatesPopover'), vPop = $('varPopover'), ePop = $('exportarFormatoPopover');
    if (tPop.style.display !== 'none' && !tPop.contains(ev.target) && ev.target.id !== 'templatesBtn') tPop.style.display = 'none';
    if (vPop.style.display !== 'none' && !vPop.contains(ev.target)) fecharVarPopover();
    if (ePop.style.display !== 'none' && !ePop.contains(ev.target) && !ev.target.closest('.export-nivel-btn') && ev.target.id !== 'exportarSeletorConfirmarBtn') ePop.style.display = 'none';
  });

  /* --- Barra de ações flutuante da Linha do Tempo (seleção múltipla,
     Shift+clique — ver atualizarBarraSelecaoMultipla em linhaDoTempo.js) --- */
  $('bulkSlapBtn').addEventListener('click', () => aplicarTecnicaEmMassa('S'));
  $('bulkPopBtn').addEventListener('click', () => aplicarTecnicaEmMassa('Pop'));
  $('bulkGhostBtn').addEventListener('click', () => marcarGhostEmMassa());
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
  const limparExercicioAlunoBtn = $('limparExercicioAlunoBtn');
  if (limparExercicioAlunoBtn) limparExercicioAlunoBtn.addEventListener('click', limparExercicioAluno);
  /* Modo Aluno: botões de play/parar embutidos no Gestor de Estudos — mesma ação do header */
  const gestorPlayBtn = $('gestorPlayBtn');
  if (gestorPlayBtn) gestorPlayBtn.addEventListener('click', () => $('playBtn').click());
  const gestorStopBtn = $('gestorStopBtn');
  if (gestorStopBtn) gestorStopBtn.addEventListener('click', () => $('stopBtn').click());
  /* Dicas/Orientações: campo agora inline na gaveta Exercício (não mais
     modal) — mantém estado.anotacao sincronizado a cada tecla. */
  $('anotacaoInput').addEventListener('input', () => {
    estado.anotacao = $('anotacaoInput').value;
    atualizarPainelEstudos();   /* card central de Digitação reflete a dica na hora, sem esperar trocar de exercício */
  });

  /* --- Fluxo Gaveta ➔ Braço: "Ir para o Editor" salva os metadados,
     recolhe a gaveta e foca o braço/timeline (ver irParaEditor em
     biblioteca.js). Rodapé fixo do editor (#editorRodape). --- */
  $('irParaEditorBtn').addEventListener('click', irParaEditor);
  $('salvarExercicioBtn').addEventListener('click', salvarExercicioAtual);

  /* --- Digitação --- */
  $('altIM').addEventListener('click', alternateIM);
  $('clearFing').addEventListener('click', clearFingering);
  document.querySelectorAll('.fbtn[data-lh]').forEach(b => b.addEventListener('click', () => setFinger('lh', b.dataset.lh)));
  document.querySelectorAll('.fbtn[data-rh]').forEach(b => b.addEventListener('click', () => setFinger('rh', b.dataset.rh)));
  document.querySelectorAll('.fbtn[data-tec]').forEach(b => b.addEventListener('click', () => setTecnicaAtaque(b.dataset.tec)));
  document.querySelectorAll('.fbtn[data-art]').forEach(b => b.addEventListener('click', () => setArticulacao(b.dataset.art)));
  $('ghostBtn').addEventListener('click', toggleGhost);

  /* --- Assistente Virtual: manual do usuário em abas --- */
  $('btnAvatarAssistente').addEventListener('click', () => $('manualModal').style.display = 'flex');
  $('btnAjuda').addEventListener('click', () => $('manualModal').style.display = 'flex');
  $('fecharManual').addEventListener('click', () => $('manualModal').style.display = 'none');
  document.querySelectorAll('#manualTabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#manualTabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.manual-aba').forEach(a => a.classList.toggle('on', a.dataset.manualAba === b.dataset.manualTab));
  }));

  /* --- Guia de Técnicas (Modo Aluno): glossário estático em modal,
     substitui o antigo destaque ao vivo nos botões de técnica (removidos
     do quadrante de Digitação do Aluno — ver estilo.css/aux-tabs). --- */
  const tecnicasBtn = $('tecnicasBtn');
  if (tecnicasBtn) tecnicasBtn.addEventListener('click', () => $('tecnicasModal').style.display = 'flex');
  const fecharTecnicas = $('fecharTecnicas');
  if (fecharTecnicas) fecharTecnicas.addEventListener('click', () => $('tecnicasModal').style.display = 'none');

  /* --- Foco Exercício (Modo Aluno): botão flutuante 🎬 abre o vídeo em
     modal sem achatar o braço/tablatura — ver ativarFocoExercicio em
     biblioteca.js e abrirModalVideo/fecharModalVideo em video.js. --- */
  $('focoVideoFlutuanteBtn').addEventListener('click', abrirModalVideo);
  $('fecharFocoVideoModalBtn').addEventListener('click', fecharModalVideo);

  /* --- Modo Vídeo 100% Exclusivo (Modo Aluno): rótulo/ação dinâmicos
     ("Avançar para a Prática" ou "Concluir & Ir para o Próximo") — ver
     acionarBotaoGateVideo em biblioteca.js, que já decide qual dos dois
     está acontecendo. --- */
  $('avancarExercicioBtn').addEventListener('click', acionarBotaoGateVideo);

  /* --- Fluxo guiado (Modo Aluno): "Concluir Exercício & Próximo" /
     "Finalizar Curso!" — ver concluirExercicioEAvancar em
     biblioteca.js, que já decide qual dos dois está acontecendo. --- */
  $('concluirExercicioBtn').addEventListener('click', concluirExercicioEAvancar);
  $('fecharFinalizarCursoBtn').addEventListener('click', () => { $('finalizarCursoModal').style.display = 'none'; });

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
     livre (não passos fixos), com teto/piso pra nunca desaparecer nem
     virar uma faixa gigante ilegível. */
  const ZOOM_MIN = 0.4, ZOOM_MAX = 3, ZOOM_PASSO = 1.25;
  const aplicarZoomTimeline = mult => {
    estado.tlZoom = Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, estado.tlZoom * mult));
    const lbl = $('tlZoomLabel'); if (lbl) lbl.textContent = Math.round(estado.tlZoom * 100) + '%';
    renderTimeline();
  };
  $('tlZoomInBtn').addEventListener('click', () => aplicarZoomTimeline(ZOOM_PASSO));
  $('tlZoomOutBtn').addEventListener('click', () => aplicarZoomTimeline(1 / ZOOM_PASSO));

  /* --- Atalhos de teclado --- */
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'TEXTAREA') return;
    if (e.target.tagName === 'INPUT' && e.target.type === 'text') return;  /* digitando nome: atalhos desligados */
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') e.target.blur();
    const figs = { '1': 960, '2': 480, '3': 240, '4': 1920, '5': 3840, '6': 120, '7': 60 };  /* semínima, colcheia, semicolcheia, mínima, semibreve, fusa, semifusa */
    if (e.code === 'Space') {
      e.preventDefault();
      $('playBtn').click();   /* mesmo toggle Tocar/Pausar do botão (ver acima) */
    }
    else if (e.key.toLowerCase() === 'z') { undo(); }
    else if (e.key === '.') { $('dotBtn').click(); }
    else if (e.key.toLowerCase() === 'p') { placeRest(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { deleteSelected(e.shiftKey); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); moveSelection(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); moveSelection(-1); }
    else if (e.key === 'Escape') {
      if ($('manualModal').style.display === 'flex') $('manualModal').style.display = 'none';
      else if ($('tecnicasModal').style.display === 'flex') $('tecnicasModal').style.display = 'none';
      else if ($('focoVideoModal').style.display === 'flex') fecharModalVideo();
      else if ($('finalizarCursoModal').style.display === 'flex') $('finalizarCursoModal').style.display = 'none';
      else if ($('exportarSeletorModal').style.display === 'flex') $('exportarSeletorModal').style.display = 'none';
      else if ($('templatesPopover').style.display !== 'none') $('templatesPopover').style.display = 'none';
      else if ($('varPopover').style.display !== 'none') fecharVarPopover();
      else if ($('exportarFormatoPopover').style.display !== 'none') $('exportarFormatoPopover').style.display = 'none';
      else if (estado.playing) stopPlayback();   /* Esc força Parar + reseta a agulha ao início — só quando não há modal/popover pra fechar antes */
      else { estado.selectedEv = null; estado.selectedRange = null; renderTimeline(); }
    }
    /* Ctrl/Cmd+C e Ctrl/Cmd+V: copiar/colar trecho da Linha do Tempo (ver
       Barra de Ações Flutuante) — checado ANTES do atalho solto "v" (troca
       de visão do braço) abaixo, senão Ctrl+V também trocaria a visão. */
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'c') { e.preventDefault(); copiarSelecao(); }
    else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'v') { e.preventDefault(); colarNoCursor(); }
    else if (e.key.toLowerCase() === 'v') {
      const t = document.querySelector(`[data-view="${estado.view === 'player' ? 'teacher' : 'player'}"]`);
      t && t.click();   /* funciona inclusive durante o playback */
    }
    else if (figs[e.key] !== undefined) {
      const el = document.querySelector(`.fig[data-dur="${figs[e.key]}"]`);
      el && el.click();
    }
  });
}
