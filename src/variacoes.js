/* ================= Variações de exercício =================
   Transformações puras sobre um exercício (mesmo formato salvo pela
   Biblioteca — ver storage.js): nunca mexem em estado.events
   diretamente, sempre operam sobre uma cópia e devolvem o resultado.
   Usadas pelo "Duplicar e Variar" (biblioteca.js). */

import { STRINGS, MAX_FRET } from './modelo.js';

/* +N BPM — nunca abaixo de 20 (piso do metrônomo humano), pra "-N BPM"
   nunca degenerar num exercício impraticável. */
export function variarBpm(ex, delta) {
  const novo = JSON.parse(JSON.stringify(ex));
  novo.bpm = Math.max(20, (ex.bpm || 80) + delta);
  return novo;
}

/* Transpõe UMA nota por N semitons, tentando manter a mesma corda; se o
   resultado sair do braço (0..MAX_FRET), procura a corda mais próxima
   (por índice) que comporte a mesma nota dentro dos limites — nunca
   descarta a nota nem deixa passar do braço. No raríssimo caso de
   nenhuma corda comportar (ex.: já na casa 21 subindo mais um tom),
   deixa a nota como estava. */
function transporEvento(e, semitons) {
  if (e.rest) return;
  const alvoMidi = STRINGS[e.string].open + e.fret + semitons;
  const fretMesmaCorda = alvoMidi - STRINGS[e.string].open;
  if (fretMesmaCorda >= 0 && fretMesmaCorda <= MAX_FRET) { e.fret = fretMesmaCorda; return; }
  let melhor = null;
  STRINGS.forEach((st, si) => {
    const fr = alvoMidi - st.open;
    if (fr < 0 || fr > MAX_FRET) return;
    const dist = Math.abs(si - e.string);
    if (!melhor || dist < melhor.dist) melhor = { si, fr, dist };
  });
  if (melhor) { e.string = melhor.si; e.fret = melhor.fr; }
}

/* Transpõe o exercício inteiro por N semitons (1 tom = 2 semitons). */
export function transporExercicio(ex, semitons) {
  const novo = JSON.parse(JSON.stringify(ex));
  novo.events.forEach(e => transporEvento(e, semitons));
  return novo;
}

/* Inverte a ORDEM das figuras rítmicas (as durações), preservando a
   sequência de alturas/técnicas: a duração que era da última nota vira
   da primeira e por aí vai, com os tempos de início recalculados em
   cascata pra nunca sobrepor. Marcações de tupleto são descartadas — o
   agrupamento original não é mais válido depois que as durações mudam
   de nota. */
export function inverterRitmo(ex) {
  const novo = JSON.parse(JSON.stringify(ex));
  const ordenados = novo.events.slice().sort((a, b) => a.start - b.start);
  const duracoesInvertidas = ordenados.map(e => e.dur).reverse();
  let cursor = 0;
  ordenados.forEach((e, i) => {
    e.start = cursor;
    e.dur = duracoesInvertidas[i];
    delete e.tuplet;
    cursor += e.dur;
  });
  return novo;
}
