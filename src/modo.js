/* ================= Modo do aplicativo (Professor / Aluno) =================
   Alterna entre 'teacher' (editor — o professor monta o exercício) e
   'student' (prática — o aluno assiste/executa). Além da classe do
   <body> e da persistência da escolha, garante o desacoplamento entre
   as duas telas: o Modo Aluno é sempre alimentado pela aula/exercício
   selecionado no dropdown (nunca pelo que o professor estava editando),
   e o Modo Professor recupera exatamente o estado de edição de onde
   parou ao voltar. */

import { $ } from './dom.js';
import { estado } from './estado.js';
import { lerValor, gravarValor, carregarAulas } from './storage.js';
import { renderTimeline } from './linhaDoTempo.js';
import { atualizarPainelEstudos } from './gestorEstudos.js';
import { stopPlayback } from './player.js';
import { carregarExercicioAluno } from './biblioteca.js';

const CHAVE_MODO = 'btp_modo';

/* Snapshot do que o professor estava editando ao entrar no Modo Aluno
   (só em memória — não precisa persistir entre sessões). Permite voltar
   exatamente pro mesmo lugar depois de usar o Modo Aluno pra conferir
   uma aula. */
let snapshotProfessor = null;

function salvarSnapshotProfessor() {
  snapshotProfessor = {
    events: JSON.parse(JSON.stringify(estado.events)),
    cursor: estado.cursor,
    selectedEv: estado.selectedEv,
    beatsPerBar: estado.beatsPerBar,
    exercicioAtivoId: estado.exercicioAtivoId,
    anotacao: estado.anotacao,
    bpm: $('bpm').value,
    sig: $('timeSig').value
  };
}

function restaurarSnapshotProfessor() {
  if (!snapshotProfessor) return;
  estado.events = snapshotProfessor.events;
  estado.cursor = snapshotProfessor.cursor;
  estado.selectedEv = snapshotProfessor.selectedEv;
  estado.beatsPerBar = snapshotProfessor.beatsPerBar;
  estado.exercicioAtivoId = snapshotProfessor.exercicioAtivoId;
  estado.anotacao = snapshotProfessor.anotacao;
  $('bpm').value = snapshotProfessor.bpm;
  $('bpm').dispatchEvent(new Event('input'));
  $('timeSig').value = snapshotProfessor.sig;
  const ta = $('anotacaoInput'); if (ta) ta.value = estado.anotacao;
  snapshotProfessor = null;
}

/* Entra no Modo Aluno: recarrega o exercício que já estava selecionado
   nos dropdowns "Aula"/"Exercício" (se houver), ou deixa o braço e a
   linha do tempo limpos — nunca herda o que o professor estava editando. */
function entrarModoAluno() {
  estado.selectedEv = null;
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  const ex = aula && aula.exercicios.find(x => x.id === estado.exercicioSelecionadoAlunoId);
  if (ex) {
    carregarExercicioAluno(ex.id);   /* já chama renderTimeline + atualizarPainelEstudos */
    return;
  }
  estado.events = []; estado.cursor = 0; estado.exercicioAtivoId = null; estado.anotacao = '';
  const ta = $('anotacaoInput'); if (ta) ta.value = '';
  renderTimeline();
  atualizarPainelEstudos();
}

/* Move o bloco "Visualização do Instrumento" (mesmo nó, mesmos IDs —
   nunca duplicado, pra não desincronizar Visão/Região/Rótulo entre
   modos) entre a sanfona do Professor e o rodapé da sidebar do Aluno,
   logo abaixo do Acompanhamento. */
function posicionarBlocoVisualizacao() {
  const bloco = $('accVisualizacao');
  if (!bloco) return;
  if (estado.currentMode === 'student') {
    $('sidebarAluno').appendChild(bloco);
  } else {
    const exportarItem = document.querySelector('#sidebarAccordion .acc-item[data-acc="exportar"]');
    $('sidebarAccordion').insertBefore(bloco, exportarItem);
  }
}

/* Reflete o modo corrente na UI: classe do body + estado dos botões. */
function aplicarModo() {
  document.body.classList.toggle('mode-student', estado.currentMode === 'student');
  document.body.classList.toggle('mode-teacher', estado.currentMode === 'teacher');
  document.querySelectorAll('#modeSwitch [data-modo]').forEach(b => {
    b.classList.toggle('on', b.dataset.modo === estado.currentMode);
  });
  posicionarBlocoVisualizacao();
  atualizarPainelEstudos();   /* a legenda de consistência muda de conteúdo conforme o modo */
}

/* Troca o modo corrente, persiste a escolha e sincroniza braço/timeline. */
function setModo(modo) {
  if (modo !== 'teacher' && modo !== 'student') return;
  if (modo === estado.currentMode) return;
  if (estado.playing) stopPlayback();   /* nunca deixa áudio tocando pro exercício errado */
  /* Velocidade de Reprodução é sempre resetada na troca de modo: o
     motor de playback é compartilhado (ver player.js/secPerTick), então
     um andamento reduzido deixado pelo Modo Aluno nunca deve vazar pro
     Modo Professor (e vice-versa). */
  estado.velocidadePratica = 1;
  const velSel = $('velocidadePraticaSelect'); if (velSel) velSel.value = '1';
  if (modo === 'student') {
    salvarSnapshotProfessor();
    estado.currentMode = modo;
    entrarModoAluno();
  } else {
    estado.currentMode = modo;
    restaurarSnapshotProfessor();
    renderTimeline();
    atualizarPainelEstudos();
  }
  gravarValor(CHAVE_MODO, modo);
  aplicarModo();
}

/* Restaura o modo salvo (ou 'teacher' por padrão) e liga o clique do seletor. */
export function inicializarModo() {
  estado.currentMode = lerValor(CHAVE_MODO, 'teacher');
  aplicarModo();
  document.querySelectorAll('#modeSwitch [data-modo]').forEach(b => {
    b.addEventListener('click', () => setModo(b.dataset.modo));
  });
}
