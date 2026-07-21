/* ================= Áudio =================
   Web Audio API. Síntese simples do baixo (dente-de-serra + senoide com
   filtro passa-baixa) e clique do metrônomo. O agendamento com lookahead
   fica no player.js; aqui só disparamos sons pontuais. */

import { freqOf } from './modelo.js';
import { estado } from './estado.js';

let ctx = null;

/* Contexto de áudio compartilhado (criado sob demanda, após interação). */
export const audio = () => ctx || (ctx = new (window.AudioContext || window.webkitAudioContext)());

/* Toca uma nota do baixo em 'when' (tempo do AudioContext) por 'durSec'. */
export function playTone(s, f, when, durSec) {
  const ac = audio();
  const osc = ac.createOscillator(), osc2 = ac.createOscillator(), g = ac.createGain();
  const fr = freqOf(s, f);
  osc.type = 'sawtooth'; osc.frequency.value = fr;
  osc2.type = 'sine'; osc2.frequency.value = fr;
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = Math.min(fr * 6, 1400); lp.Q.value = 1;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(0.5, when + 0.012);
  g.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.08, durSec * 0.95));
  osc.connect(lp); osc2.connect(lp); lp.connect(g); g.connect(ac.destination);
  osc.start(when); osc2.start(when);
  osc.stop(when + durSec + 0.1); osc2.stop(when + durSec + 0.1);
}

/* Clique do metrônomo. 'accent' marca o primeiro tempo do compasso. */
export function playClick(when, accent) {
  if (estado.clickVol <= 0) return;   /* metrônomo mudo: só o som do baixo */
  const ac = audio();
  const o = ac.createOscillator(), g = ac.createGain();
  o.type = 'square'; o.frequency.value = accent ? 1568 : 1046;
  g.gain.setValueAtTime((accent ? 0.16 : 0.09) * estado.clickVol, when);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.05);
  o.connect(g); g.connect(ac.destination);
  o.start(when); o.stop(when + 0.06);
}

/* Prévia curta ao escrever uma nota no braço. */
export function previewSound(s, f) {
  const ac = audio();
  playTone(s, f, ac.currentTime, 0.35);
}
