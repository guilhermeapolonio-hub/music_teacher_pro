/* ================= Estado central =================
   Todo o estado mutável da aplicação vive aqui, num único objeto,
   para que os módulos leiam e escrevam a mesma fonte de verdade.
   (Bindings 'let' exportados são somente-leitura para quem importa;
   por isso usamos um objeto compartilhado.) */

import { STRINGS, TPB, PX_PER_TICK } from './modelo.js';
import { lerValor } from './storage.js';

export const estado = {
  /* Instrumento ativo ('baixo'|'violao'|'guitarra' — ver instrumentos.js)
     — trocado pelos chips da seção "Seu instrumento:" da Home (ver
     telaInstrumento.js; a antiga rota #instrumento foi fundida na Home
     no redesign). Default 'baixo' quando nunca houve escolha — a Home
     já nasce com o 1º chip selecionado, sem tela intermediária; a
     persistência acontece na 1ª troca de verdade. Persistido igual às
     metas do gestor de estudos abaixo (lerValor/gravarValor). */
  instrumentoAtivo: lerValor('btp_instrumento_ativo', 'baixo'),

  events: [],           /* lista de eventos (notas e pausas) */
  acordesFaixa: [],     /* marcações de acorde da faixa de cifra — [{ tick, nome, shape }], PARALELO a events (nunca misturado): gravado ao Inserir Acorde no Harmonia (controles.js), exibido na faixa da Prática (acordesFaixa.js), persistido no exercício (biblioteca.js) e revertido pelo undo junto das notas (snapshot em edicao.js). shape = array de casas por corda já resolvido (mesma convenção `cordas` de resolverAcorde/resolverDoubleStopBaixo em acordes.js) */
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
  /* Sinais de repetição (Nível 2: ‖: / :‖ / 1ª e 2ª casa): mapa
     ESPARSO índiceDoCompasso → { start, end, volta } — paralelo a
     `compassos` de propósito (aquela lista é SÓ de trocas de fórmula,
     ver CLAUDE.md/modelo de dados; misturar flags lá mudaria sua
     semântica). Índices no mesmo espaço de getMedidas()/atCompasso —
     deslocados por inserir/excluirCompassoNoCursor (edicao.js), no
     undo (snapshot) e persistidos no exercício (biblioteca.js). O
     playback compila isto num plano de segmentos (ver
     planoDeReproducao em player.js); volta: 0 = sem, 1 = 1ª casa
     (toca só na 1ª passagem), 2 = 2ª casa (só na 2ª). */
  repeticoes: {},
  tupletArmado: null,    /* { n, m, unidade, restantes, grupo } — grupo de quiáltera em andamento (ver edicao.js) */
  view: 'teacher',      /* 'player' = instrumentista · 'teacher' = professor de frente (padrão inicial) */
  fretLo: 0,            /* janela de casas visíveis: início */
  fretHi: 21,           /* janela de casas visíveis: fim */
  labelMode: 'vazio',   /* rótulo dos discos: 'dedos' | 'notas' | 'intervalos' | 'vazio' (sem texto) — 'vazio' é o padrão sempre que o app/exercício carrega ou é limpo (ver resets em biblioteca.js/edicao.js/modo.js) */
  tlView: 'moderno',     /* Linha do Tempo: 'moderno' (blocos, edição) · 'partitura' (só pentagrama) · 'tablatura' (só TAB) — as 2 últimas são a antiga visão "tradicional" (pauta+tab juntas) dividida em visões independentes; só visual, ver partitura.js */
  scalePattern: '',      /* filtro de padrão do destaque de escala no braço: '' (completo) | '3nps' | '2nps' | 'horizontal' | 'vertical' */
  harmoniaModo: 'escalas',   /* aba ativa do painel Harmonia: 'escalas' | 'acordes' | 'arpejos', nos 3 instrumentos (Acordes do Baixo = double-stops, ver acordes.js) — efêmero, mesmo padrão de scalePattern acima */
  capotraste: 0,             /* Capotraste (config do EXERCÍCIO, 0 = sem capo, 1-7 = casa física do capo): frets dos eventos ficam RELATIVOS ao capo e o som soma capotraste semitons (ver bloco Capotraste em modelo.js — setCapotraste sincroniza o módulo, wiring do #capoSelect em controles.js); braço renumera/sombra via braco.js; persiste no exercício (biblioteca.js), mesma natureza da palhetadaAlternada abaixo */
  palhetadaAlternada: false, /* Palhetada Alternada (coluna PLT, Violão/Guitarra): config do EXERCÍCIO inteiro — ligada, o rh de toda nota é recalculado em ↓↑ sequencial (ver recalcularPalhetada em edicao.js); persiste no objeto do exercício (criar/aplicarExercicioNoEditor em biblioteca.js) */
  sweepAtivo: false,         /* Sweep (coluna PLT): config do EXERCÍCIO, combinável com a Alternada — trechos de 3+ notas simples em cordas adjacentes na mesma direção recebem a seta da varredura (ver calcularPalhetada em edicao.js); mesma persistência/reset da Alternada */
  driveAtivo: false,         /* Drive leve da Guitarra (toggle do rodapé, ver setDrive em audio.js) — efêmero de propósito: reseta em reload/troca de instrumento, sem persistência por enquanto */
  mostrarNumCasas: true,      /* régua com a numeração das casas acima do braço (ligada por padrão) */
  mostrarMapaCompleto: false, /* marcadores translúcidos em todas as posições de nota do braço (desligado por padrão) */
  zoomFoco: 'completa',       /* zoom do braço: 'completa'|'basica'(0-5)|'central'(5-12)|'agudos'(12-21)|'auto' (enquadra o intervalo de casas usado no exercício ativo) — ver aplicarZoomBraco em braco.js */
  tlZoom: 1,             /* escala horizontal da Linha do Tempo (multiplicador de PX_PER_TICK) — 1 = padrão; ver pxPerTick() abaixo */
  lastNoteStart: null,  /* âncora para Shift+clique (acorde) */
  currentMode: 'teacher', /* 'teacher' = editor (professor monta) · 'student' = prática (aluno executa) */
  exercicioAtivoId: null, /* id do exercício carregado (dentro de uma aula) — exibido no Gestor de Estudos */

  /* --- Aula/Bloco em edição (Modo Professor: Barra de Fluxograma) ---
     Modelo: Curso > Módulo > Aula > Bloco (tipo 'video'|'texto'|
     'exercicio', ver biblioteca.js). Cada bloco é criado e persistido na
     hora (sem buffer/lote — diferente do antigo "Gerar Aula"); o
     professor clica um bloco na árvore e o editor contextual certo
     carrega (Braço/Timeline pro tipo exercício, formulário simples pros
     outros dois). */
  aulaEmEdicaoId: null,   /* id da aula com a árvore de blocos aberta (null = nenhuma) */
  blocoEmEdicaoId: null,  /* id do bloco carregado no editor contextual agora (qualquer tipo) */
  cursoAtivoId: null,     /* curso do cartão ativo na Barra de Fluxograma — ver biblioteca.js */
  moduloAtivoId: null,    /* módulo do cartão ativo na Barra de Fluxograma */
  alunoFoco: null,     /* null | 'video' | 'exercicio' — layout ativo do Modo Aluno; null = tela de Boas-Vindas, ver ativarBoasVindas/ativarFocoVideo/ativarFocoExercicio */

  /* --- Bloco ativo no Modo Aluno --- */
  aulaAtivaId: null,      /* id da aula escolhida na árvore */
  blocoAtivoAlunoId: null, /* id do bloco (vídeo/texto/exercício) em exibição pro aluno — independente
                               do blocoEmEdicaoId da tela do professor, pra um "Limpar"/troca de aula no
                               Modo Professor nunca apagar a seleção do aluno. Persistido via storage.js
                               (ver CHAVE_PROGRESSO_ALUNO em biblioteca.js) pra retomar de onde parou. */
  exerciciosConcluidos: lerValor('btp_concluidos', []), /* ids de blocos já marcados ✔ pelo aluno
                                         ("Concluir e Próximo") — ver marcarExercicioConcluido
                                         em biblioteca.js; persistido via storage.js (lerValor/gravarValor,
                                         mesmo contrato genérico usado pelas metas do gestor de estudos) */

  /* --- Seleção na árvore da Biblioteca (Modo Professor) --- */
  aulaSelecionadaBibId: null, /* aula selecionada por clique no nome (não necessariamente em edição
                                  na gaveta) — reflete no cartão superior de Aula, ver
                                  atualizarCartoesFluxo/renderAulaItemBib em biblioteca.js */

  /* --- Gestor de estudos: metas definidas pelo professor --- */
  metaDiariaMin: lerValor('btp_meta_diaria', 20),   /* tempo alvo de prática por dia (minutos) */
  metaDiasSemana: lerValor('btp_meta_semana', 5),   /* quantidade alvo de dias de prática por semana */

  /* --- Player / áudio --- */
  playing: false,       /* true do "Tocar" até o "Parar" — inclui o período pausado (ver pausado abaixo) */
  loopAtivo: false,     /* toggle 🔁 Loop do transporte (Estúdio/Prática): ligado repete o trecho selecionado na Linha do Tempo (ou o exercício inteiro, sem seleção) até Parar; desligado toca UMA vez e para no fim — ver trechoDeLoop/conteudoDoTick em player.js. É um modo (persiste entre Plays), não um estado da sessão */
  loopPassada: null,    /* sessão de loop corrente (player.js): { baseLinear, baseConteudo, fimLinear, anterior } — mapeia o tick LINEAR (sempre crescente, eixo do scheduler) pro tick de CONTEÚDO (posição real no exercício), re-lendo a seleção a cada volta; 'anterior' guarda 1 passada de histórico pro visual, que roda ~150ms atrás do scheduler. null fora de playback */
  sptVigente: 0,        /* secPerTick com que estado.startTime foi ancorado — mudou o BPM no meio do playback, o scheduler/animate re-ancora startTime preservando a posição corrente (rebase, ver sptSincronizado em player.js) */
  metroOnly: false,     /* metrônomo solto, sem tocar o exercício */
  pausado: false,       /* Pausar: agendadores parados, mas a sessão (playing) continua ativa */
  pausadoEmTick: null,  /* tick exato onde pausou — próximo "Tocar" retoma daqui em vez de do zero */
  preRollTicks: 0,      /* ticks de contagem de preparação (count-in) agendados nesta sessão de Play; 0 = sem pré-roll (retomada de pausa, loop ou Só Metrônomo — ver startPlayback) */
  preRollPulso: 0,      /* ticks de UM clique do pré-roll (ticksPorPulso da fórmula do 1º compasso) */
  playDesdeTick: 0,     /* tick de INÍCIO da sessão de Play (0, o cursor de edição ou a retomada de pausa) — fronteira do count-in: abaixo dele o scheduler só toca cliques, nunca conteúdo (ver schedule em player.js) */
  clickVol: 0.6,        /* volume do clique (0 = mudo) */
  volumeGeral: 1,        /* ganho mestre de saída (0-1) — Modo Aluno, ver audio.js/ajustarVolumeGeral */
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
