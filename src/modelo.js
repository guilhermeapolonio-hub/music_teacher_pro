/* ================= Modelo =================
   Coração do app. Resolução: 960 ticks por tempo (padrão MIDI — divide
   exato por 2,3,4,5,6,7,8,9... permitindo tercinas/quintinas/septinas
   etc. e compassos compostos sem erro de arredondamento perceptível).
   Evento = { string, fret, start, dur, rest, lh, rh, tec, art, ghost,
   tuplet } (tempos em ticks). lh = dedo mão esquerda ('0'-'4'); rh =
   dedo/palhetada da mão direita ('P'|'I'|'M'|'A'|'↓'|'↑'); tec = técnica
   de ataque da mão direita ('S'=Slap|'Pop'|'PM'=Palm Mute) — campo
   INDEPENDENTE de rh, pra permitir Slap/Pop com um dedo específico
   atribuído ao mesmo tempo (ex: Slap com o polegar); art = articulação
   ('slide'|'ligado'|'vibrato'|'bend'); ghost = nota abafada (X); tuplet
   = { grupo, n, m, unidade } quando a nota faz parte de uma quiáltera
   (ver duracoesTuplet e estado.tupletArmado), ausente/undefined senão.

   Número de cordas e afinação NÃO são hardcoded na lógica: tudo deriva
   de STRINGS, para preparar 5 cordas e outros instrumentos no futuro. */

import { INSTRUMENTS } from './instrumentos.js';

/* Ticks por tempo (semínima = TPB). Valor MIDI-padrão — ver comentário
   acima; NUNCA assumir TPB=16 em código novo (exercícios salvos no
   formato antigo migram via biblioteca.js/aplicarExercicioNoEditor). */
export const TPB = 960;

/* Afinação/nº de casas do instrumento ATIVO — `let`, não `const`:
   reatribuídos por setInstrumento() (ver abaixo) quando o professor
   troca de instrumento (tela #instrumento ou badge de troca, ver
   telaInstrumento.js). Como bindings de ES module são vivos, todo
   `import { STRINGS, MAX_FRET } from './modelo.js'` (braco.js,
   linhaDoTempo.js) enxerga o valor atualizado automaticamente, sem
   precisar re-importar nada. Inicializados com o baixo — o instrumento
   padrão até o professor escolher outro (ver estado.instrumentoAtivo). */
export let STRINGS = INSTRUMENTS.baixo.strings;

/* Braço com N casas — hoje 21 (baixo). Ver STRINGS acima: mesmo
   mecanismo de reatribuição por setInstrumento(). */
export let MAX_FRET = INSTRUMENTS.baixo.maxFret;

/* Troca o instrumento ativo: reatribui STRINGS/MAX_FRET a partir do
   registro central (instrumentos.js). Guard contra instrumento sem
   calibração de braço ainda (violão/guitarra hoje) — nunca deixa o
   app cair num estado sem braço válido; a tela de seleção já trava
   esses instrumentos na origem, isto aqui é só uma rede de segurança. */
export function setInstrumento(key) {
  const inst = INSTRUMENTS[key];
  if (!inst || !inst.calibracao) return;
  STRINGS = inst.strings;
  MAX_FRET = inst.maxFret;
}

/* ---- Capotraste (config por exercício — estado.capotraste é a fonte
   persistida; este módulo NÃO pode importar estado.js, ciclo documentado
   em main.js, então o valor chega por setCapotraste, mesmo padrão do
   setInstrumento acima). Convenção adotada (a de cifra/tab impressa com
   capo): os frets dos EVENTOS são RELATIVOS ao capo — "casa 0" = corda
   barrada no capo — e o SOM soma capotraste semitons em freqOf/midiOf
   abaixo (transpõe samples, fallback, preview e alvos de slide/hammer
   de uma vez — todos os call sites são de som, verificado). noteName/
   intervaloDe ficam SEM o offset de propósito: rótulos seguem o shape
   (como o músico lê com capo), só o som real sobe. */
let CAPO = 0;
export function setCapotraste(n) { CAPO = Math.max(0, parseInt(n, 10) || 0); }
export const capotraste = () => CAPO;

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/* Pixels por tick na linha do tempo (semicolcheia ≈ 24px, como antes —
   recalculado pra TPB=960: era 6px/tick a TPB=16, 6/60 mantém o mesmo
   tamanho final de bloco na tela). */
export const PX_PER_TICK = 0.1;

/* Recuo fixo à esquerda da Linha do Tempo, reservado pros rótulos das
   cordas (G/D/A/E) — nenhum bloco de nota pode começar antes disso,
   pra nunca colar/sobrepor as letras. */
export const TL_LABEL_W = 26;

/* Escalas: intervalos em semitons a partir da tônica. Onde uma escala tem mais
   de um nome consagrado na literatura (ex.: Lídio Dominante/Mixolídio #11/Lídio
   b7 são a mesma coleção de notas, vista de 3 contextos diferentes), cada nome
   fica com sua própria entrada — são a mesma fórmula de propósito, documentado
   no comentário, não um erro de duplicação. */
export const SCALES = {
  /* --- Básicas --- */
  'Maior':               [0, 2, 4, 5, 7, 9, 11],
  'Menor natural':       [0, 2, 3, 5, 7, 8, 10],
  'Pentatônica maior':   [0, 2, 4, 7, 9],
  'Pentatônica menor':   [0, 3, 5, 7, 10],
  'Blues':               [0, 3, 5, 6, 7, 10],
  'Menor harmônica':     [0, 2, 3, 5, 7, 8, 11],
  'Menor melódica':      [0, 2, 3, 5, 7, 9, 11],
  'Cromática':           [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],

  /* --- Modos gregos (rotações da escala Maior) --- */
  'Jônio':               [0, 2, 4, 5, 7, 9, 11],   /* = Maior */
  'Dórico':              [0, 2, 3, 5, 7, 9, 10],
  'Frígio':              [0, 1, 3, 5, 7, 8, 10],
  'Lídio':               [0, 2, 4, 6, 7, 9, 11],
  'Mixolídio':           [0, 2, 4, 5, 7, 9, 10],
  'Eólio':               [0, 2, 3, 5, 7, 8, 10],   /* = Menor natural */
  'Lócrio':              [0, 1, 3, 5, 6, 8, 10],

  /* --- Jazz (modos da menor melódica / simétricas) --- */
  'Alterada':            [0, 1, 3, 4, 6, 8, 10],   /* modo VII da menor melódica */
  'Lídio dominante':     [0, 2, 4, 6, 7, 9, 10],   /* modo IV da menor melódica */
  'Whole Tone':          [0, 2, 4, 6, 8, 10],
  'Diminuta':            [0, 2, 3, 5, 6, 8, 9, 11],   /* tom-semitom */

  /* --- Exóticas --- */
  'Japonesa':            [0, 1, 5, 7, 10],   /* In Sen */
  'Árabe':               [0, 1, 4, 5, 7, 8, 11],   /* Bizantina / Dupla Harmônica Maior */
  'Húngara':             [0, 2, 3, 6, 7, 8, 11],   /* Menor húngara */
  'Persa':               [0, 1, 4, 5, 6, 8, 11],

  /* --- Escalas modernas (rotações da menor harmônica/melódica) --- */
  'Menor dupla harmônica': [0, 2, 3, 6, 7, 8, 11],   /* mesma coleção da Húngara, nome alternativo comum */
  'Maior harmônica':       [0, 2, 4, 5, 7, 8, 11],
  'Lócria natural 6':      [0, 1, 3, 5, 6, 9, 10],   /* modo II da menor harmônica */
  'Lócria ♮2':             [0, 2, 3, 5, 6, 8, 10],   /* modo VI da menor melódica */
  'Dórica #11':            [0, 2, 3, 6, 7, 9, 10],   /* modo IV da menor harmônica */
  'Mixolídio #11':         [0, 2, 4, 6, 7, 9, 10],   /* mesma coleção do Lídio dominante */
  'Lídio #2':              [0, 3, 4, 6, 7, 9, 11],   /* modo VI da menor harmônica */
  'Lídio b7':              [0, 2, 4, 6, 7, 9, 10],   /* mesma coleção do Lídio dominante */

  /* --- Para improvisação --- */
  'Dominante diminuta':  [0, 1, 3, 4, 6, 7, 9, 10],   /* semitom-tom */
  'Dominante bebop':     [0, 2, 4, 5, 7, 9, 10, 11],
  'Menor bebop':         [0, 2, 3, 4, 5, 7, 9, 10],
  'Pentatônica suspensa': [0, 2, 5, 7, 10],
  'Hexatônica':          [0, 2, 4, 5, 7, 9],   /* hexatônica maior */
  'Escala aumentada':    [0, 3, 4, 7, 8, 11]
};

/* Agrupamento de SCALES por categoria pedagógica, só pra montar o <optgroup>
   de #scaleType — SCALES continua um mapa achatado (getIntervalos não muda).
   'Alterada' aparece em duas categorias de propósito (mesmo nome, mesma
   fórmula, útil nos dois contextos de busca). */
export const SCALE_CATEGORIES = [
  { label: 'Escalas Básicas', nomes: ['Maior', 'Menor natural', 'Pentatônica maior', 'Pentatônica menor', 'Blues', 'Menor harmônica', 'Menor melódica', 'Cromática'] },
  { label: 'Modos Gregos', nomes: ['Jônio', 'Dórico', 'Frígio', 'Lídio', 'Mixolídio', 'Eólio', 'Lócrio'] },
  { label: 'Jazz', nomes: ['Alterada', 'Lídio dominante', 'Whole Tone', 'Diminuta'] },
  { label: 'Exóticas', nomes: ['Japonesa', 'Árabe', 'Húngara', 'Persa'] },
  { label: 'Escalas Modernas', nomes: ['Menor dupla harmônica', 'Maior harmônica', 'Lócria natural 6', 'Lócria ♮2', 'Dórica #11', 'Mixolídio #11', 'Lídio #2', 'Lídio b7'] },
  { label: 'Escalas para Improvisação', nomes: ['Alterada', 'Dominante diminuta', 'Dominante bebop', 'Menor bebop', 'Pentatônica suspensa', 'Hexatônica', 'Escala aumentada'] }
];

/* Arpejos: intervalos em semitons a partir da tônica (só as notas do acorde). */
export const ARPEGGIOS = {
  'Arpejo Maior':       [0, 4, 7],
  'Arpejo Menor':       [0, 3, 7],
  'Arpejo Maior 7':     [0, 4, 7, 11],
  'Arpejo Menor 7':     [0, 3, 7, 10],
  'Arpejo Dominante 7': [0, 4, 7, 10],
  'Arpejo Diminuto':    [0, 3, 6]
};

/* Nome da nota de uma corda/casa. */
export const noteName = (s, f) => NOTE_NAMES[(STRINGS[s].open + f) % 12];

/* Intervalos em relação à tônica (índice = semitons mod 12; TR = trítono). */
export const INTERVALOS = ['T', '2m', '2M', '3m', '3M', '4J', 'TR', '5J', '6m', '6M', '7m', '7M'];

/* Nome do intervalo de uma corda/casa em relação a uma tônica (classe 0-11). */
export const intervaloDe = (s, f, tonicaPc) =>
  INTERVALOS[(((STRINGS[s].open + f) % 12) - tonicaPc + 12) % 12];

/* Frequência (Hz) de uma corda/casa — já com o capotraste somado (fret
   relativo ao capo + capo = altura real; ver bloco Capotraste acima). */
export const freqOf = (s, f) => 440 * Math.pow(2, (STRINGS[s].open + f + CAPO - 69) / 12);

/* Nota MIDI de uma corda/casa (STRINGS[s].open JÁ é MIDI) — usada pelo
   mini-sampler (samples.js) pra escolher/transpor a amostra; freqOf
   acima segue sendo a mesma conta (2^((midi-69)/12)·440), fonte de
   verdade única de altura. Capotraste somado aqui também — a escolha
   de amostra transpõe junto do fallback. */
export const midiOf = (s, f) => STRINGS[s].open + f + CAPO;

/* ---- Figuras rítmicas (duração em ticks, com TPB=960) ---- */
export const FIGURAS = [
  { dur: 3840, nome: 'Semibreve',     frac: '1',    sym: '𝅝' },
  { dur: 1920, nome: 'Mínima',        frac: '1/2',  sym: '𝅗𝅥' },
  { dur: 960,  nome: 'Semínima',      frac: '1/4',  sym: '♩' },
  { dur: 480,  nome: 'Colcheia',      frac: '1/8',  sym: '♪' },
  { dur: 240,  nome: 'Semicolcheia',  frac: '1/16', sym: '𝅘𝅥𝅯' },
  { dur: 120,  nome: 'Fusa',          frac: '1/32', sym: '𝅘𝅥𝅰' },
  { dur: 60,   nome: 'Semifusa',      frac: '1/64', sym: '𝅘𝅥𝅱' }
];

/* ---- Tupletos/quiálteras ----
   "n em m" = n notas ocupando o tempo que m notas de `unidade` ticks
   ocupariam normalmente (ex.: Tercina de Colcheia = 3 notas no tempo
   de m=2 colcheias — o "tercina preenche uma batida" clássico). O `m`
   de cada razão é fixo (convenção padrão de notação), mas a `unidade`
   NÃO é mais fixa por botão — é sempre a duração-base selecionada no
   momento (estado.selDur/curDur(), ver controles.js) — por isso um só
   botão "Tercina" combina com Semínima, Colcheia etc., em vez de um
   botão por unidade como antes.
   Total do grupo = m * unidade; ver duracoesTuplet() pra dividir esse
   total em n durações inteiras (com o resto do arredondamento
   distribuído nas últimas notas, pra nunca perder/ganhar tempo). Os
   botões de tuplet (n/m/nome de cada razão) são HTML hardcoded em
   index.html (data-tuplet-n/data-tuplet-m), não gerados a partir de
   uma lista em JS. */

/* Divide o tempo total de um tuplet (m*unidade ticks) em n durações
   inteiras que somam exatamente o total — resto do arredondamento vai
   pras últimas notas do grupo (nunca acumula erro/desvio de tempo). */
export function duracoesTuplet(n, m, unidade) {
  const total = m * unidade;
  const base = Math.floor(total / n);
  const resto = total - base * n;
  return Array.from({ length: n }, (_, i) => base + (i >= n - resto ? 1 : 0));
}

/* Símbolo exibido de um valor de mão direita (dedo/palhetada) — os
   próprios botões (P/I/M/A, ↓/↑) são HTML hardcoded em index.html,
   não gerados a partir de uma lista em JS. */
export const rhSimbolo = v => v || '';

/* Símbolo exibido de uma técnica de ataque (Pop mostra 'P') — botões
   (Slap/Pop/Palm Mute) também hardcoded em index.html. */
export const tecSimbolo = v => (v === 'Pop' ? 'P' : (v || ''));

/* ---- Articulações da mão esquerda — botões (Slide/Ligado/Vibrato/
   Bend) também hardcoded em index.html. reverse-bend/tapping são
   exclusivos de Violão/Guitarra (ver #harmoniaModoSeg pro mesmo padrão
   de toggle por instrumento — aqui é braco.js/estilo.css que reagem a
   body[data-instrumento], não este arquivo). Símbolos provisórios
   ('r'/'T'), ajustar se vier referência visual. ---- */
const ART_SIMB = { slide: '/', ligado: 'L', vibrato: '~', bend: 'b', 'reverse-bend': 'r', tapping: 'T' };

/* Símbolo de tab/braço de uma articulação. */
export const artSimbolo = v => ART_SIMB[v] || '';
