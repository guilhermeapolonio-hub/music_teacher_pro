/* ================= Modelo =================
   Coração do app. Resolução: 4 ticks por tempo (semicolcheia).
   Evento = { string, fret, start, dur, rest, lh, rh } — tempos em ticks.
   lh = dedo mão esquerda ('0'-'4'), rh = mão direita ('P','I','M','A').

   Número de cordas e afinação NÃO são hardcoded na lógica: tudo deriva
   de STRINGS, para preparar 5 cordas e outros instrumentos no futuro. */

/* Ticks por tempo (semicolcheia = 1 tick). */
export const TPB = 4;

/* Afinação padrão do baixo (MIDI). Ordem: da mais aguda para a mais grave. */
export const STRINGS = [
  { name: 'G', open: 43 },   /* MIDI 43 = G2 */
  { name: 'D', open: 38 },
  { name: 'A', open: 33 },
  { name: 'E', open: 28 }
];

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

/* Pixels por tick na linha do tempo. */
export const PX_PER_TICK = 22;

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

/* Frequência (Hz) de uma corda/casa. */
export const freqOf = (s, f) => 440 * Math.pow(2, (STRINGS[s].open + f - 69) / 12);
