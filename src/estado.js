/* ================= Estado central =================
   Todo o estado mutável da aplicação vive aqui, num único objeto,
   para que os módulos leiam e escrevam a mesma fonte de verdade.
   (Bindings 'let' exportados são somente-leitura para quem importa;
   por isso usamos um objeto compartilhado.) */

import { STRINGS } from './modelo.js';
import { lerValor } from './storage.js';

export const estado = {
  events: [],           /* lista de eventos (notas e pausas) */
  cursor: 0,            /* posição de escrita, em ticks */
  selDur: 16,           /* duração selecionada (ticks) da próxima nota (semínima) */
  dotted: false,        /* figura pontuada (×1,5) */
  selectedEv: null,     /* índice do evento selecionado, ou null */
  undoStack: [],        /* pilha de desfazer (JSON de {events, cursor}) */
  beatsPerBar: 4,       /* fórmula de compasso (tempos por compasso) */
  view: 'player',       /* 'player' = instrumentista · 'teacher' = professor de frente */
  fretLo: 0,            /* janela de casas visíveis: início */
  fretHi: 21,           /* janela de casas visíveis: fim */
  labelMode: 'dedos',   /* rótulo dos discos: 'dedos' | 'notas' | 'intervalos' */
  lastNoteStart: null,  /* âncora para Shift+clique (acorde) */
  currentMode: 'teacher', /* 'teacher' = editor (professor monta) · 'student' = prática (aluno executa) */
  exercicioAtivoId: null, /* id do exercício carregado (dentro de uma aula) — exibido no Gestor de Estudos */
  anotacao: '',           /* dica/orientação técnica do professor para o exercício ativo */

  /* --- Aula em construção (Modo Professor: Gerador de Estudos) --- */
  aulaEmEdicaoId: null,   /* id da aula sendo editada (null = aula nova, ainda não gerada) */
  aulaExercicios: [],     /* buffer dos exercícios já adicionados à aula em construção */

  /* --- Aula selecionada no Modo Aluno --- */
  aulaAtivaId: null,      /* id da aula escolhida no dropdown "Aula" */
  exercicioSelecionadoAlunoId: null, /* id do exercício escolhido no dropdown "Exercício" — independente
                                         do exercicioAtivoId da tela do professor, para que um "Limpar" ou
                                         "Nova Aula" no Modo Professor nunca apague a seleção do aluno */

  /* --- Gestor de estudos: metas definidas pelo professor --- */
  metaDiariaMin: lerValor('btp_meta_diaria', 20),   /* tempo alvo de prática por dia (minutos) */
  metaDiasSemana: lerValor('btp_meta_semana', 5),   /* quantidade alvo de dias de prática por semana */

  /* --- Player / áudio --- */
  playing: false,
  metroOnly: false,     /* metrônomo solto, sem tocar o exercício */
  clickVol: 0.6,        /* volume do clique (0 = mudo) */
  startTime: 0,
  schedTimer: null,
  scheduledUpTo: 0,
  rafId: null
};

/* Ordem das cordas conforme a visão ativa. Deriva de STRINGS (não hardcoded):
   'player' = da aguda p/ grave · 'teacher' = espelhada (grave em cima). */
export const stringOrder = () => {
  const idx = STRINGS.map((_, i) => i);
  return estado.view === 'teacher' ? idx.slice().reverse() : idx;
};

/* Duração corrente em ticks, considerando o pontuado. */
export const curDur = () => estado.dotted ? Math.round(estado.selDur * 1.5) : estado.selDur;

/* Modo aluno: trava a edição manual (notas, digitação, seleção) — o
   aluno só acompanha; os dedos acendem em sincronia com o playback. */
export const emModoAluno = () => estado.currentMode === 'student';
