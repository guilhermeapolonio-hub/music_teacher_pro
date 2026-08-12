/* ================= Estado central =================
   Todo o estado mutável da aplicação vive aqui, num único objeto,
   para que os módulos leiam e escrevam a mesma fonte de verdade.
   (Bindings 'let' exportados são somente-leitura para quem importa;
   por isso usamos um objeto compartilhado.) */

import { STRINGS, TPB, PX_PER_TICK } from './modelo.js';
import { lerValor } from './storage.js';

export const estado = {
  events: [],           /* lista de eventos (notas e pausas) */
  cursor: 0,            /* posição de escrita, em ticks */
  selDur: TPB,           /* duração selecionada (ticks) da próxima nota (semínima) */
  dotted: false,        /* figura pontuada (×1,5) */
  selectedEv: null,     /* índice do evento selecionado, ou null */
  selectedRange: null,  /* array de índices (Shift+clique, intervalo contíguo) pra aplicar/desfazer tupleto retroativo, ou null */
  undoStack: [],        /* pilha de desfazer (JSON de {events, cursor}) */
  /* Fórmulas de compasso: lista ESPARSA de trocas (não uma entrada por
     compasso) — { atCompasso, num, den }. atCompasso=0 do início vale
     do compasso 0 em diante até a próxima entrada da lista. Trocar de
     fórmula no meio do exercício = adicionar uma nova entrada aqui
     (ver src/linhaDoTempo.js/getMedidas). */
  compassos: [{ atCompasso: 0, num: 4, den: 4 }],
  anacrusia: 0,          /* ticks do compasso de anacruse (pickup); 0 = sem anacruse */
  tupletArmado: null,    /* { n, m, unidade, restantes, grupo } — grupo de quiáltera em andamento (ver edicao.js) */
  view: 'teacher',      /* 'player' = instrumentista · 'teacher' = professor de frente (padrão inicial) */
  fretLo: 0,            /* janela de casas visíveis: início */
  fretHi: 21,           /* janela de casas visíveis: fim */
  labelMode: 'vazio',   /* rótulo dos discos: 'dedos' | 'notas' | 'intervalos' | 'vazio' (sem texto) — 'vazio' é o padrão sempre que o app/exercício carrega ou é limpo (ver resets em biblioteca.js/edicao.js/modo.js) */
  modoTablatura: false,  /* Linha do Tempo: false = blocos · true = partitura+tab tradicional (só visual, ver partitura.js) */
  scalePattern: '',      /* filtro de padrão do destaque de escala no braço: '' (completo) | '3nps' | '2nps' | 'horizontal' | 'vertical' */
  mostrarNumCasas: true,      /* régua com a numeração das casas acima do braço (ligada por padrão) */
  mostrarMapaCompleto: false, /* marcadores translúcidos em todas as posições de nota do braço (desligado por padrão) */
  tlZoom: 1,             /* escala horizontal da Linha do Tempo (multiplicador de PX_PER_TICK) — 1 = padrão; ver pxPerTick() abaixo */
  lastNoteStart: null,  /* âncora para Shift+clique (acorde) */
  currentMode: 'teacher', /* 'teacher' = editor (professor monta) · 'student' = prática (aluno executa) */
  exercicioAtivoId: null, /* id do exercício carregado (dentro de uma aula) — exibido no Gestor de Estudos */
  anotacao: '',           /* dica/orientação técnica do professor para o exercício ativo */

  /* --- Aula em construção (Modo Professor: Barra de Fluxograma) --- */
  aulaEmEdicaoId: null,   /* id da aula sendo editada (null = aula nova, ainda não gerada) */
  aulaExercicios: [],     /* buffer dos exercícios já adicionados à aula em construção */
  cursoAtivoId: null,     /* curso do cartão ativo na Barra de Fluxograma — ver biblioteca.js */
  moduloAtivoId: null,    /* módulo do cartão ativo na Barra de Fluxograma */
  alunoFoco: 'video',     /* 'video' | 'exercicio' — layout ativo do Modo Aluno, ver ativarFocoVideo/ativarFocoExercicio */

  /* --- Aula selecionada no Modo Aluno --- */
  aulaAtivaId: null,      /* id da aula escolhida no dropdown "Aula" */
  exercicioSelecionadoAlunoId: null, /* id do exercício escolhido no dropdown "Exercício" — independente
                                         do exercicioAtivoId da tela do professor, para que um "Limpar" ou
                                         "Nova Aula" no Modo Professor nunca apague a seleção do aluno */
  exerciciosConcluidos: lerValor('btp_concluidos', []), /* ids de exercícios já marcados ✔ pelo aluno
                                         ("✅ Concluir Exercício & Próximo") — ver marcarExercicioConcluido
                                         em biblioteca.js; persistido via storage.js (lerValor/gravarValor,
                                         mesmo contrato genérico usado pelas metas do gestor de estudos) */
  unlockedPractice: [],   /* ids de exercícios que já passaram pela trava de vídeo (Modo Vídeo
                              Exclusivo) NESTA sessão — só em memória, de propósito: reordenar/
                              navegar não deve reexibir a trava, mas um recarregamento de página
                              pode (diferente de exerciciosConcluidos, que É persistido) */
  gateAlvoAulaId: null,   /* aula-alvo do gate de vídeo ativo — o que "Avançar para a Prática" carrega */
  gateAlvoExId: null,     /* exercício-alvo do gate de vídeo ativo, ou null = item 100% teórico
                              (sem nada pra praticar — botão vira "Concluir & Ir para o Próximo") */

  /* --- Seleção na árvore da Biblioteca (Modo Professor) --- */
  aulaSelecionadaBibId: null, /* aula selecionada por clique no nome (não necessariamente em edição
                                  na gaveta) — reflete no cartão superior de Aula, ver
                                  atualizarCartoesFluxo/renderAulaItemBib em biblioteca.js */

  /* --- Gestor de estudos: metas definidas pelo professor --- */
  metaDiariaMin: lerValor('btp_meta_diaria', 20),   /* tempo alvo de prática por dia (minutos) */
  metaDiasSemana: lerValor('btp_meta_semana', 5),   /* quantidade alvo de dias de prática por semana */

  /* --- Player / áudio --- */
  playing: false,       /* true do "Tocar" até o "Parar" — inclui o período pausado (ver pausado abaixo) */
  metroOnly: false,     /* metrônomo solto, sem tocar o exercício */
  pausado: false,       /* Pausar: agendadores parados, mas a sessão (playing) continua ativa */
  pausadoEmTick: null,  /* tick exato onde pausou — próximo "Tocar" retoma daqui em vez de do zero */
  preRollTicks: 0,      /* ticks de contagem de preparação (count-in) agendados nesta sessão de Play; 0 = sem pré-roll (retomada de pausa, loop ou Só Metrônomo — ver startPlayback) */
  preRollPulso: 0,      /* ticks de UM clique do pré-roll (ticksPorPulso da fórmula do 1º compasso) */
  clickVol: 0.6,        /* volume do clique (0 = mudo) */
  velocidadePratica: 1, /* Modo Aluno: fator de andamento (1/.75/.5) — resetado ao trocar de modo, ver modo.js */
  startTime: 0,
  schedTimer: null,
  scheduledUpTo: 0,
  rafId: null
};

/* Ordem das cordas conforme a visão ativa (braço/foto). Deriva de
   STRINGS (não hardcoded): 'player' = da aguda p/ grave · 'teacher' =
   espelhada (grave em cima). */
export const stringOrder = () => {
  const idx = STRINGS.map((_, i) => i);
  return estado.view === 'teacher' ? idx.slice().reverse() : idx;
};

/* Ordem de tablatura da Linha do Tempo: sempre a mesma em qualquer
   modo/visão (G no topo … E na base, B também na base se um baixo de
   5/6 cordas for adicionado no futuro) — STRINGS já nasce nessa ordem
   (da mais aguda pra mais grave), então é só o índice identidade, nunca
   espelhado pela visão do braço. */
export const tabStringOrder = () => STRINGS.map((_, i) => i);

/* Duração corrente em ticks, considerando o pontuado. */
export const curDur = () => estado.dotted ? Math.round(estado.selDur * 1.5) : estado.selDur;

/* Escala tick->px EFETIVA da Linha do Tempo (blocos, régua, playhead,
   cursor e Modo Tradicional — todos compartilham esta função em vez do
   PX_PER_TICK fixo de modelo.js), já com o zoom da timeline aplicado.
   Exportação (PNG/PDF) e o diagrama do braço NUNCA usam isto — só a
   área interativa da Linha do Tempo, que é o que o zoom afeta. */
export const pxPerTick = () => PX_PER_TICK * estado.tlZoom;

/* Modo aluno: trava a edição manual (notas, digitação, seleção) — o
   aluno só acompanha; os dedos acendem em sincronia com o playback. */
export const emModoAluno = () => estado.currentMode === 'student';
