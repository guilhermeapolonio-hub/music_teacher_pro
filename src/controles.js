/* ================= Controles =================
   Liga todos os elementos da interface aos módulos: transporte, figuras
   rítmicas, visão/região do braço, bibliotecas, digitação, tab e os
   atalhos de teclado. Chamado uma vez na inicialização. */

import { $ } from './dom.js';
import { estado, emModoAluno } from './estado.js';
import {
  undo, clearAll, placeRest, deleteSelected, moveSelection,
  applyDurToSelected, insertRestAfterSelected
} from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';
import { buildFretboard, setLabelMode } from './braco.js';
import { startPlayback, stopPlayback } from './player.js';
import { setFinger, setArticulacao, setTecnicaAtaque, toggleGhost, alternateIM, clearFingering } from './digitacao.js';
import { insertScale } from './escalas.js';
import {
  iniciarNovaAula, adicionarExercicioNaAula, gerarAula,
  renderAulasCriadas, renderAlunoAulaSelect, selecionarAulaAluno, limparExercicioAluno,
  cancelarEdicaoExercicio
} from './biblioteca.js';
import { generateTab } from './tablatura.js';
import { exportarPNG, exportarPDF } from './exportar.js';
import { PX_PER_TICK, TL_LABEL_W } from './modelo.js';
import { atualizarPainelEstudos } from './gestorEstudos.js';

export function inicializarControles() {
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

  /* --- Figuras rítmicas --- */
  document.querySelectorAll('.fig[data-dur]').forEach(f => {
    f.addEventListener('click', () => {
      document.querySelectorAll('.fig[data-dur]').forEach(x => x.classList.remove('sel'));
      f.classList.add('sel');
      estado.selDur = parseInt(f.dataset.dur);
      if (estado.selectedEv !== null) applyDurToSelected();   /* com bloco selecionado, a figura edita ele */
    });
  });
  $('dotBtn').addEventListener('click', () => {
    estado.dotted = !estado.dotted;
    $('dotBtn').classList.toggle('sel', estado.dotted);
    if (estado.selectedEv !== null) applyDurToSelected();
  });
  $('restBtn').addEventListener('click', () => {
    if (estado.selectedEv !== null) insertRestAfterSelected();  /* insere silêncio após o bloco, empurrando o resto */
    else placeRest();
  });

  /* --- Transporte --- */
  $('playBtn').addEventListener('click', () => {
    if (estado.playing && !estado.metroOnly) stopPlayback();
    else { if (estado.playing) stopPlayback(); startPlayback(false); }
  });
  $('metroBtn').addEventListener('click', () => {
    if (estado.playing && estado.metroOnly) stopPlayback();
    else { if (estado.playing) stopPlayback(); startPlayback(true); }
  });
  $('clickVolCtl').addEventListener('input', () => {
    estado.clickVol = $('clickVolCtl').value / 100;
    $('clickIcon').textContent = estado.clickVol <= 0 ? '🔕' : '🔔';
  });
  $('undoBtn').addEventListener('click', undo);
  $('clearBtn').addEventListener('click', clearAll);

  /* --- Visão e região do braço --- */
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
    estado.view = b.dataset.view;
    document.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('on', x === b));
    buildFretboard();
    renderTimeline();   /* faixas da timeline seguem a ordem de cordas da visão */
  }));
  document.querySelectorAll('#regionSeg button').forEach(b => b.addEventListener('click', () => {
    estado.fretLo = +b.dataset.lo; estado.fretHi = +b.dataset.hi;
    document.querySelectorAll('#regionSeg button').forEach(x => x.classList.toggle('on', x === b));
    buildFretboard();
  }));

  /* --- Rótulo dos discos (dedos / notas / intervalos) --- */
  document.querySelectorAll('#labelSeg button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#labelSeg button').forEach(x => x.classList.toggle('on', x === b));
    setLabelMode(b.dataset.label);   /* reativo, sem resetar o estado da música */
  }));

  /* --- Exportação do diagrama (PNG / PDF) --- */
  const exportarCom = (btn, fn, rotulo) => {
    if (btn.disabled) return;
    const original = btn.textContent;
    btn.disabled = true; btn.textContent = 'Gerando…';
    Promise.resolve(fn()).catch(e => console.error('Falha ao exportar', rotulo, e))
      .finally(() => { btn.disabled = false; btn.textContent = original; });
  };
  $('exportPngBtn').addEventListener('click', () => exportarCom($('exportPngBtn'), exportarPNG, 'PNG'));
  $('exportPdfBtn').addEventListener('click', () => exportarCom($('exportPdfBtn'), exportarPDF, 'PDF'));

  /* --- BPM / compasso (mestre no Modo Professor, espelhado no Modo
     Aluno — ver .transporte-aluno em index.html) --- */
  $('bpm').addEventListener('input', () => {
    $('bpmVal').textContent = $('bpm').value;
    const bpmAluno = $('bpmAluno'); if (bpmAluno) bpmAluno.value = $('bpm').value;
    const bpmValAluno = $('bpmValAluno'); if (bpmValAluno) bpmValAluno.textContent = $('bpm').value;
  });
  const bpmAluno = $('bpmAluno');
  if (bpmAluno) bpmAluno.addEventListener('input', () => {
    $('bpm').value = bpmAluno.value;
    $('bpm').dispatchEvent(new Event('input'));
  });
  $('timeSig').addEventListener('change', () => {
    estado.beatsPerBar = parseInt($('timeSig').value); renderTimeline();
    const timeSigAluno = $('timeSigAluno'); if (timeSigAluno) timeSigAluno.value = $('timeSig').value;
  });
  const timeSigAluno = $('timeSigAluno');
  if (timeSigAluno) timeSigAluno.addEventListener('change', () => {
    $('timeSig').value = timeSigAluno.value;
    $('timeSig').dispatchEvent(new Event('change'));
  });
  /* Loop: sem lógica própria (schedule/animate leem #loop.checked direto) — só mantém os dois checkboxes em sincronia */
  const loop = $('loop'), loopAluno = $('loopAluno');
  if (loopAluno) {
    loop.addEventListener('change', () => { loopAluno.checked = loop.checked; });
    loopAluno.addEventListener('change', () => { loop.checked = loopAluno.checked; });
  }
  /* Metrônomo solto: botão espelhado dispara a mesma ação do mestre */
  const metroBtnAluno = $('metroBtnAluno');
  if (metroBtnAluno) metroBtnAluno.addEventListener('click', () => $('metroBtn').click());

  /* --- Gerador de Estudos (Modo Professor): construção da aula --- */
  $('insertScale').addEventListener('click', insertScale);
  $('novaAulaBtn').addEventListener('click', iniciarNovaAula);
  $('adicionarExercicioAulaBtn').addEventListener('click', adicionarExercicioNaAula);
  $('cancelarEdicaoExercicioBtn').addEventListener('click', cancelarEdicaoExercicio);
  $('gerarAulaBtn').addEventListener('click', gerarAula);
  /* Modo Aluno: dropdowns hierárquicos "Aula" -> "Exercício" */
  $('aulaAlunoSelect').addEventListener('change', () => {
    selecionarAulaAluno(parseInt($('aulaAlunoSelect').value) || null);
  });
  const limparExercicioAlunoBtn = $('limparExercicioAlunoBtn');
  if (limparExercicioAlunoBtn) limparExercicioAlunoBtn.addEventListener('click', limparExercicioAluno);
  const velocidadePraticaSelect = $('velocidadePraticaSelect');
  if (velocidadePraticaSelect) velocidadePraticaSelect.addEventListener('change', () => {
    estado.velocidadePratica = parseFloat(velocidadePraticaSelect.value) || 1;
  });
  /* Modo Aluno: botão de play embutido no Gestor de Estudos — mesma ação do header */
  const gestorPlayBtn = $('gestorPlayBtn');
  if (gestorPlayBtn) gestorPlayBtn.addEventListener('click', () => $('playBtn').click());
  /* Ver Exercícios: fecha o modal somente-leitura */
  $('fecharVerExercicios').addEventListener('click', () => $('verExerciciosModal').style.display = 'none');
  /* Modal de dicas: abre sempre com o texto do exercício ATIVO no momento
     (estado.anotacao) — nunca com o que ficou digitado numa visita
     anterior ao modal. "Salvar Dica" confirma a troca; "Cancelar"
     descarta o que foi digitado, sem tocar em estado.anotacao. */
  $('anotacaoBtn').addEventListener('click', () => {
    $('anotacaoInput').value = estado.anotacao;
    $('anotacaoModal').style.display = 'flex';
  });
  $('salvarAnotacaoBtn').addEventListener('click', () => {
    estado.anotacao = $('anotacaoInput').value;
    $('anotacaoModal').style.display = 'none';
    atualizarPainelEstudos();   /* card central de Digitação reflete a dica na hora, sem esperar trocar de exercício */
  });
  $('cancelarAnotacaoBtn').addEventListener('click', () => { $('anotacaoModal').style.display = 'none'; });

  /* --- Digitação --- */
  $('altIM').addEventListener('click', alternateIM);
  $('clearFing').addEventListener('click', clearFingering);
  document.querySelectorAll('.fbtn[data-lh]').forEach(b => b.addEventListener('click', () => setFinger('lh', b.dataset.lh)));
  document.querySelectorAll('.fbtn[data-rh]').forEach(b => b.addEventListener('click', () => setFinger('rh', b.dataset.rh)));
  document.querySelectorAll('.fbtn[data-tec]').forEach(b => b.addEventListener('click', () => setTecnicaAtaque(b.dataset.tec)));
  document.querySelectorAll('.fbtn[data-art]').forEach(b => b.addEventListener('click', () => setArticulacao(b.dataset.art)));
  $('ghostBtn').addEventListener('click', toggleGhost);

  /* --- Tablatura --- */
  $('tabBtn').addEventListener('click', generateTab);
  $('closeTab').addEventListener('click', () => $('tabModal').style.display = 'none');
  $('copyTab').addEventListener('click', () => {
    $('tabText').select();
    try { navigator.clipboard.writeText($('tabText').value); } catch (e) { document.execCommand('copy'); }
    $('copyTab').textContent = 'Copiado!';
    setTimeout(() => $('copyTab').textContent = 'Copiar', 1500);
  });

  /* --- Clique na régua move o cursor --- */
  $('tl').addEventListener('click', ev => {
    if (emModoAluno()) return;   /* modo aluno: só visualiza o cursor deslizando no play */
    const rect = $('tl').getBoundingClientRect();
    const t = Math.round((ev.clientX - rect.left - TL_LABEL_W) / PX_PER_TICK);
    estado.cursor = Math.max(0, t);
    estado.selectedEv = null;
    renderTimeline();
  });

  /* --- Atalhos de teclado --- */
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'TEXTAREA') return;
    if (e.target.tagName === 'INPUT' && e.target.type === 'text') return;  /* digitando nome: atalhos desligados */
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') e.target.blur();
    const figs = { '1': 16, '2': 8, '3': 4, '4': 32, '5': 64, '6': 2, '7': 1 };  /* semínima, colcheia, semicolcheia, mínima, semibreve, fusa, semifusa */
    if (e.code === 'Space') {
      e.preventDefault();
      if (estado.playing && !estado.metroOnly) stopPlayback();
      else { if (estado.playing) stopPlayback(); startPlayback(false); }
    }
    else if (e.key.toLowerCase() === 'z') { undo(); }
    else if (e.key === '.') { $('dotBtn').click(); }
    else if (e.key.toLowerCase() === 'p') { placeRest(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { deleteSelected(e.shiftKey); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); moveSelection(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); moveSelection(-1); }
    else if (e.key === 'Escape') {
      if ($('tabModal').style.display === 'flex') $('tabModal').style.display = 'none';
      else if ($('anotacaoModal').style.display === 'flex') $('anotacaoModal').style.display = 'none';
      else if ($('verExerciciosModal').style.display === 'flex') $('verExerciciosModal').style.display = 'none';
      else { estado.selectedEv = null; renderTimeline(); }
    }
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
