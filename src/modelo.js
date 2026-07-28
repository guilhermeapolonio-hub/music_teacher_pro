/* ================= Modelo =================
   Coração do app. Resolução: 16 ticks por tempo (semifusa = 1 tick),
   para representar todas as figuras até 1/64 com valores inteiros.
   Evento = { string, fret, start, dur, rest, lh, rh, tec, art, ghost }
   (tempos em ticks). lh = dedo mão esquerda ('0'-'4'); rh = dedo/
   palhetada da mão direita ('P'|'I'|'M'|'A'|'↓'|'↑'); tec = técnica de
   ataque da mão direita ('S'=Slap|'Pop'|'PM'=Palm Mute) — campo
   INDEPENDENTE de rh, pra permitir Slap/Pop com um dedo específico
   atribuído ao mesmo tempo (ex: Slap com o polegar); art = articulação
   ('slide'|'ligado'|'vibrato'|'bend'); ghost = nota abafada (X).

   Número de cordas e afinação NÃO são hardcoded na lógica: tudo deriva
   de STRINGS, para preparar 5 cordas e outros instrumentos no futuro. */

/* Ticks por tempo (semifusa = 1 tick; semínima = TPB). */
export const TPB = 16;

/* Afinação padrão do baixo (MIDI). Ordem: da mais aguda para a mais grave. */
export const STRINGS = [
  { name: 'G', open: 43 },   /* MIDI 43 = G2 */
  { name: 'D', open: 38 },
  { name: 'A', open: 33 },
  { name: 'E', open: 28 }
];

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/* Pixels por tick na linha do tempo (semicolcheia ≈ 24px, como antes). */
export const PX_PER_TICK = 6;

/* Recuo fixo à esquerda da Linha do Tempo, reservado pros rótulos das
   cordas (G/D/A/E) — nenhum bloco de nota pode começar antes disso,
   pra nunca colar/sobrepor as letras. */
export const TL_LABEL_W = 26;

/* Braço com 21 casas. */
export const MAX_FRET = 21;

/* Marcações do braço (padrão Fender): pontos simples e duplo na 12ª. */
export const MARK_SINGLE = [3, 5, 7, 9, 15, 17, 19];
export const MARK_DOUBLE = 12;   /* oitava */

/* Escalas: intervalos em semitons a partir da tônica. */
export const SCALES = {
  'Maior':             [0, 2, 4, 5, 7, 9, 11],
  'Menor natural':     [0, 2, 3, 5, 7, 8, 10],
  'Pentatônica maior': [0, 2, 4, 7, 9],
  'Pentatônica menor': [0, 3, 5, 7, 10],
  'Blues':             [0, 3, 5, 6, 7, 10],
  'Dórico':            [0, 2, 3, 5, 7, 9, 10],
  'Mixolídio':         [0, 2, 4, 5, 7, 9, 10]
};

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

/* Frequência (Hz) de uma corda/casa. */
export const freqOf = (s, f) => 440 * Math.pow(2, (STRINGS[s].open + f - 69) / 12);

/* ---- Figuras rítmicas (duração em ticks, com TPB=16) ---- */
export const FIGURAS = [
  { dur: 64, nome: 'Semibreve',     frac: '1',    sym: '𝅝' },
  { dur: 32, nome: 'Mínima',        frac: '1/2',  sym: '𝅗𝅥' },
  { dur: 16, nome: 'Semínima',      frac: '1/4',  sym: '♩' },
  { dur: 8,  nome: 'Colcheia',      frac: '1/8',  sym: '♪' },
  { dur: 4,  nome: 'Semicolcheia',  frac: '1/16', sym: '𝅘𝅥𝅯' },
  { dur: 2,  nome: 'Fusa',          frac: '1/32', sym: '𝅘𝅥𝅰' },
  { dur: 1,  nome: 'Semifusa',      frac: '1/64', sym: '𝅘𝅥𝅱' }
];

/* ---- Mão direita: dedos e palhetadas (campo rh) ----
   valor guardado no evento -> [rótulo no botão, título] */
export const RH_GRUPOS = [
  { grupo: 'Dedos',   ops: [['P', 'P', 'Polegar'], ['I', 'I', 'Indicador'], ['M', 'M', 'Médio'], ['A', 'A', 'Anelar']] },
  { grupo: 'Palheta', ops: [['↓', '↓', 'Palhetada p/ baixo'], ['↑', '↑', 'Palhetada p/ cima']] }
];

/* Símbolo exibido de um valor de mão direita (dedo/palhetada). */
export const rhSimbolo = v => v || '';

/* ---- Técnicas de ataque da mão direita (campo tec, independente de
   rh — permite Slap/Pop com um dedo específico atribuído junto) ---- */
export const TEC_OPCOES = [
  ['S', 'S', 'Slap'], ['Pop', 'P', 'Pop/Pluck'], ['PM', 'PM', 'Palm muting']
];

/* Símbolo exibido de uma técnica de ataque (Pop mostra 'P'). */
export const tecSimbolo = v => (v === 'Pop' ? 'P' : (v || ''));

/* ---- Articulações da mão esquerda ---- */
export const ART_OPCOES = [
  ['slide',   'Slide',   '/'],
  ['ligado',  'Ligado',  'L'],   /* hammer-on / pull-off */
  ['vibrato', 'Vibrato', '~'],
  ['bend',    'Bend',    'b']
];
const ART_SIMB = { slide: '/', ligado: 'L', vibrato: '~', bend: 'b' };

/* Símbolo de tab/braço de uma articulação. */
export const artSimbolo = v => ART_SIMB[v] || '';
