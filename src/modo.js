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
import { lerValor, gravarValor } from './storage.js';
import { renderTimeline } from './linhaDoTempo.js';
import { atualizarPainelEstudos } from './gestorEstudos.js';
import { stopPlayback } from './player.js';
import { selecionarBlocoAluno, ativarBoasVindas, restaurarProgressoAluno } from './biblioteca.js';
import { fecharTutor } from './tutor.js';
import { definirVisaoBraco } from './controles.js';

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
    compassos: JSON.parse(JSON.stringify(estado.compassos)),
    anacrusia: estado.anacrusia,
    exercicioAtivoId: estado.exercicioAtivoId,
    anotacao: estado.anotacao,
    bpm: $('bpm').value,
    sig: $('timeSig').value,
    view: estado.view,
    modoTablatura: estado.modoTablatura,
    labelMode: estado.labelMode
  };
}

/* Reflete estado.modoTablatura na chave Moderna/Tradicional da Linha do
   Tempo (classe .on dos botões + .modo-tablatura do painel) — usada
   tanto ao FORÇAR Tradicional no Modo Aluno (ver entrarModoAluno)
   quanto ao devolver a preferência do professor (restaurarSnapshotProfessor). */
function aplicarModoTablaturaUI() {
  document.querySelectorAll('#tlViewSeg [data-tl-view]').forEach(b =>
    b.classList.toggle('on', (b.dataset.tlView === 'tradicional') === estado.modoTablatura));
  const painel = $('tlPanel'); if (painel) painel.classList.toggle('modo-tablatura', estado.modoTablatura);
}

function restaurarSnapshotProfessor() {
  if (!snapshotProfessor) return;
  estado.events = snapshotProfessor.events;
  estado.cursor = snapshotProfessor.cursor;
  estado.selectedEv = snapshotProfessor.selectedEv;
  estado.compassos = snapshotProfessor.compassos;
  estado.anacrusia = snapshotProfessor.anacrusia;
  estado.exercicioAtivoId = snapshotProfessor.exercicioAtivoId;
  estado.anotacao = snapshotProfessor.anotacao;
  $('bpm').value = snapshotProfessor.bpm;
  $('bpm').dispatchEvent(new Event('input'));
  $('timeSig').value = snapshotProfessor.sig;
  const anEl = $('anacruseSelect'); if (anEl) anEl.value = String(estado.anacrusia);
  const ta = $('anotacaoInput'); if (ta) ta.value = estado.anotacao;
  definirVisaoBraco(snapshotProfessor.view);
  estado.modoTablatura = snapshotProfessor.modoTablatura;
  aplicarModoTablaturaUI();
  estado.labelMode = snapshotProfessor.labelMode;   /* devolve o rótulo do braço que o professor tinha antes de ir pro Modo Aluno — a UI sincroniza sozinha no renderTimeline() logo abaixo (ver sincronizarLabelSegUI em braco.js) */
  snapshotProfessor = null;
}

/* Entra no Modo Aluno: recarrega o exercício que já estava selecionado
   nos dropdowns "Aula"/"Exercício" (se houver), ou deixa o braço e a
   linha do tempo limpos — nunca herda o que o professor estava editando.
   Visão do braço sempre entra em 'player' (instrumentista — pestana à
   esquerda, a mesma foto real, sem espelhamento por CSS): é a leitura
   mais direta pro aluno acompanhar de frente pro próprio instrumento; o
   professor pode continuar usando 'teacher' na própria edição sem que
   isso vaze pro Aluno (view volta pro que o professor tinha ao sair —
   ver restaurarSnapshotProfessor). O chaveador de visão continua
   disponível pro aluno trocar manualmente se quiser. */
function entrarModoAluno() {
  definirVisaoBraco('player');
  estado.selectedEv = null;
  estado.modoTablatura = true;   /* Modo Aluno é sempre leitura tradicional (pauta+tab impressa) — nunca a visão em blocos de edição */
  aplicarModoTablaturaUI();
  /* estado.aulaAtivaId/blocoAtivoAlunoId sobrevivem à troca de modo (e a
     um recarregamento — ver inicializarModo/restaurarProgressoAluno em
     biblioteca.js), então reaplicar o bloco ativo aqui é só reencaixar a
     UI (o dado em si já está certo). Sem bloco ativo: Boas-Vindas. */
  if (estado.aulaAtivaId != null && estado.blocoAtivoAlunoId != null) {
    selecionarBlocoAluno(estado.aulaAtivaId, estado.blocoAtivoAlunoId);
    return;
  }
  estado.labelMode = 'vazio';
  estado.events = []; estado.cursor = 0; estado.exercicioAtivoId = null; estado.anotacao = '';
  const ta = $('anotacaoInput'); if (ta) ta.value = '';
  renderTimeline();
  ativarBoasVindas();
}

/* Reflete o modo corrente na UI: classe do body + estado dos botões.
   Visão/Rótulo do braço (cabeçalho do .braco-panel) não precisam de
   reposicionamento entre modos: o painel do braço é o mesmo nó, sempre
   visível, em Professor e Aluno. */
function aplicarModo() {
  document.body.classList.toggle('mode-student', estado.currentMode === 'student');
  document.body.classList.toggle('mode-teacher', estado.currentMode === 'teacher');
  document.querySelectorAll('#modeSwitch [data-modo]').forEach(b => {
    b.classList.toggle('on', b.dataset.modo === estado.currentMode);
  });
  const seletor = $('modeSwitch');   /* pino da chave desliza pro lado do modo ativo — ver .mode-switch-pino::after */
  if (seletor) seletor.classList.toggle('modo-aluno', estado.currentMode === 'student');
  atualizarPainelEstudos();   /* a legenda de consistência muda de conteúdo conforme o modo */
}

/* Troca o modo corrente, persiste a escolha e sincroniza braço/timeline.
   Exportada pro router (router.js): a rota manda no modo (#aluno →
   student, #gestor/#estudio → teacher); idempotente (retorna cedo se o
   modo já é o atual), então pode ser chamada a cada hashchange. */
export function setModo(modo) {
  if (modo !== 'teacher' && modo !== 'student') return;
  if (modo === estado.currentMode) return;
  if (estado.playing) stopPlayback();   /* nunca deixa áudio tocando pro exercício errado */
  /* Velocidade de Reprodução é sempre resetada na troca de modo: o
     motor de playback é compartilhado (ver player.js/secPerTick), então
     um andamento reduzido deixado pelo Modo Aluno nunca deve vazar pro
     Modo Professor (e vice-versa). */
  estado.velocidadePratica = 1;
  if (modo === 'student') {
    salvarSnapshotProfessor();
    estado.currentMode = modo;
    entrarModoAluno();
  } else {
    fecharTutor();   /* balão do Beiss Teacher é exclusivo do Modo Aluno — não deixa vazar pro Professor */
    document.body.classList.remove('foco-video-ativo');   /* Modo Vídeo 100% Exclusivo é sempre exclusivo do Aluno — nunca vaza pro Editor */
    estado.currentMode = modo;
    restaurarSnapshotProfessor();
    renderTimeline();
    atualizarPainelEstudos();
  }
  gravarValor(CHAVE_MODO, modo);
  aplicarModo();
}

/* Restaura o modo salvo (ou 'teacher' por padrão) e liga o clique do seletor.
   Delegado no container (não em cada botão): sobrevive a qualquer
   re-render futuro do conteúdo de #modeSwitch, sem depender de re-ligar
   listener por listener. */
export function inicializarModo() {
  estado.currentMode = lerValor(CHAVE_MODO, 'teacher');
  /* Retoma de onde o aluno parou (persistido via storage.js, ver
     CHAVE_PROGRESSO_ALUNO em biblioteca.js) — sobrevive a um
     recarregamento da página, diferente do resto do estado em memória. */
  const progresso = restaurarProgressoAluno();
  if (progresso) { estado.aulaAtivaId = progresso.aulaAtivaId; estado.blocoAtivoAlunoId = progresso.blocoAtivoAlunoId; }
  aplicarModo();
  if (estado.currentMode === 'student') {
    if (estado.aulaAtivaId != null && estado.blocoAtivoAlunoId != null) selecionarBlocoAluno(estado.aulaAtivaId, estado.blocoAtivoAlunoId);
    else ativarBoasVindas();
  }
  const seletor = $('modeSwitch');
  if (seletor) {
    seletor.addEventListener('click', ev => {
      const btn = ev.target.closest('[data-modo]');
      /* Escreve só o hash — o router (router.js) é quem chama setModo,
         mantendo location.hash como única fonte de verdade de
         navegação (o botão 🎓 leva ao Gestor, porta de entrada do lado
         Professor; de lá um clique num bloco cai no Estúdio). */
      if (btn) location.hash = btn.dataset.modo === 'student' ? '#aluno' : '#gestor';
    });
  }
}
