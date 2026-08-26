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
import { selecionarBlocoAluno, ativarBoasVindas } from './biblioteca.js';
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
    acordesFaixa: JSON.parse(JSON.stringify(estado.acordesFaixa)),
    repeticoes: JSON.parse(JSON.stringify(estado.repeticoes)),
    capotraste: estado.capotraste,
    cursor: estado.cursor,
    selectedEv: estado.selectedEv,
    compassos: JSON.parse(JSON.stringify(estado.compassos)),
    anacrusia: estado.anacrusia,
    exercicioAtivoId: estado.exercicioAtivoId,
    bpm: $('bpm').value,
    sig: $('timeSig').value,
    view: estado.view,
    tlView: estado.tlView,
    labelMode: estado.labelMode
  };
}

/* Reflete estado.tlView na chave Partitura/Tablatura/Moderna da Linha
   do Tempo (classe .on dos botões + .modo-tablatura do painel — esta
   significa "visão impressa visível", Partitura OU Tablatura) — usada
   tanto ao FORÇAR a Tablatura no Modo Aluno (ver entrarModoAluno)
   quanto ao devolver a preferência do professor (restaurarSnapshotProfessor). */
function aplicarModoTablaturaUI() {
  document.querySelectorAll('#tlViewSeg [data-tl-view]').forEach(b =>
    b.classList.toggle('on', b.dataset.tlView === estado.tlView));
  const painel = $('tlPanel'); if (painel) painel.classList.toggle('modo-tablatura', estado.tlView !== 'moderno');
}

function restaurarSnapshotProfessor() {
  if (!snapshotProfessor) return;
  estado.events = snapshotProfessor.events;
  estado.acordesFaixa = snapshotProfessor.acordesFaixa || [];
  estado.repeticoes = snapshotProfessor.repeticoes || {};
  estado.cursor = snapshotProfessor.cursor;
  estado.selectedEv = snapshotProfessor.selectedEv;
  estado.compassos = snapshotProfessor.compassos;
  estado.anacrusia = snapshotProfessor.anacrusia;
  estado.exercicioAtivoId = snapshotProfessor.exercicioAtivoId;
  $('bpm').value = snapshotProfessor.bpm;
  $('bpm').dispatchEvent(new Event('input'));
  /* capotraste do que o professor editava — mesmo dispatch de sempre
     (o handler em controles.js sincroniza som + braço se mudou) */
  const capoEl = $('capoSelect');
  if (capoEl) { capoEl.value = String(snapshotProfessor.capotraste || 0); capoEl.dispatchEvent(new Event('change')); }
  $('timeSig').value = snapshotProfessor.sig;
  const anEl = $('anacruseSelect'); if (anEl) anEl.value = String(estado.anacrusia);
  definirVisaoBraco(snapshotProfessor.view);
  estado.tlView = snapshotProfessor.tlView;
  aplicarModoTablaturaUI();
  estado.labelMode = snapshotProfessor.labelMode;   /* devolve o rótulo do braço que o professor tinha antes de ir pro Modo Aluno — a UI sincroniza sozinha no renderTimeline() logo abaixo (ver sincronizarLabelSegUI em braco.js) */
  snapshotProfessor = null;
}

/* Entra no Modo Aluno: recarrega o exercício que já estava selecionado
   nos dropdowns "Aula"/"Exercício" (se houver), ou deixa o braço e a
   linha do tempo limpos — nunca herda o que o professor estava editando.
   Padrões da Prática: braço em 'teacher' (Professor de frente) e Linha
   do Tempo 'moderno' — independente do que o professor estava usando
   (view/tlView voltam pro que ele tinha ao sair, ver
   restaurarSnapshotProfessor). Os MESMOS padrões são reaplicados a
   cada abertura de exercício (ver registrarPadroesVisuaisPratica em
   biblioteca.js/controles.js); os chaveadores continuam disponíveis
   pro aluno trocar manualmente depois. */
function entrarModoAluno() {
  definirVisaoBraco('teacher');
  estado.selectedEv = null;
  estado.tlView = 'moderno';
  aplicarModoTablaturaUI();
  /* estado.aulaAtivaId/blocoAtivoAlunoId sobrevivem à troca de modo
     DENTRO da sessão (só memória — um recarregamento sempre volta pra
     Boas-Vindas, ver inicializarModo), então reaplicar o bloco ativo
     aqui é só reencaixar a UI. Sem bloco ativo: Boas-Vindas. */
  if (estado.aulaAtivaId != null && estado.blocoAtivoAlunoId != null) {
    selecionarBlocoAluno(estado.aulaAtivaId, estado.blocoAtivoAlunoId);
    return;
  }
  estado.labelMode = 'vazio';
  estado.events = []; estado.cursor = 0; estado.exercicioAtivoId = null;
  estado.acordesFaixa = [];
  estado.repeticoes = {};
  /* sem bloco ativo, o Aluno nunca herda o capo do editor do professor */
  const capoAlunoEl = $('capoSelect');
  if (capoAlunoEl) { capoAlunoEl.value = '0'; capoAlunoEl.dispatchEvent(new Event('change')); }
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
  /* A Prática SEMPRE abre na tela de Boas-Vindas num carregamento novo:
     o progresso persistido (btp_progresso_aluno) NÃO é restaurado aqui
     — nenhuma outra tela aparece antes de o aluno selecionar
     explicitamente um curso nesta sessão. A troca Professor↔Aluno
     DENTRO da sessão continua preservando a seleção (estado em memória
     — ver entrarModoAluno), porque aí a seleção explícita já aconteceu. */
  aplicarModo();
  if (estado.currentMode === 'student') ativarBoasVindas();
}
