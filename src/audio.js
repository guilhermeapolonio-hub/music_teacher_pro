/* ================= Áudio =================
   Web Audio API. Síntese simples do baixo (dente-de-serra + senoide com
   filtro passa-baixa) e clique do metrônomo. O agendamento com lookahead
   fica no player.js; aqui só disparamos sons pontuais. */

import { freqOf } from './modelo.js';
import { estado } from './estado.js';

let ctx = null;

/* Contexto de áudio compartilhado (criado sob demanda, após interação). */
export const audio = () => ctx || (ctx = new (window.AudioContext || window.webkitAudioContext)());

/* Toca uma nota do baixo em 'when' (tempo do AudioContext) por 'durSec'.
   ghost=true: nota abafada, timbre percussivo (dead note). */
export function playTone(s, f, when, durSec, ghost) {
  const ac = audio();
  if (ghost) { playGhost(ac, when); return; }
  const fr = freqOf(s, f);
  const osc = ac.createOscillator(), osc2 = ac.createOscillator(), g = ac.createGain();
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

/* Ghost note: clique/thump seco e percussivo, SEM afinação ressonante
   (sem oscilador na altura da nota) — só ruído filtrado com decaimento
   rápido: um corpo abafado (passa-baixa grave) + um clique de ataque
   curtíssimo (passa-alta). */
function playGhost(ac, when) {
  const ruido = dur => {
    const buf = ac.createBuffer(1, Math.max(1, Math.ceil(ac.sampleRate * dur)), ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource(); src.buffer = buf;
    return src;
  };
  /* corpo: thump grave e seco */
  const durCorpo = 0.055;
  const corpo = ruido(durCorpo);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; lp.Q.value = 0.6;
  const gc = ac.createGain();
  gc.gain.setValueAtTime(0.34, when);
  gc.gain.exponentialRampToValueAtTime(0.0001, when + durCorpo);
  corpo.connect(lp); lp.connect(gc); gc.connect(ac.destination);
  corpo.start(when); corpo.stop(when + durCorpo);
  /* clique: transiente curtíssimo de ataque */
  const durClique = 0.02;
  const clique = ruido(durClique);
  const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200;
  const gk = ac.createGain();
  gk.gain.setValueAtTime(0.12, when);
  gk.gain.exponentialRampToValueAtTime(0.0001, when + durClique);
  clique.connect(hp); hp.connect(gk); gk.connect(ac.destination);
  clique.start(when); clique.stop(when + durClique);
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

/* Prévia curta ao escrever/selecionar uma nota (ghost soa percussivo). */
export function previewSound(s, f, ghost) {
  const ac = audio();
  playTone(s, f, ac.currentTime, 0.35, ghost);
}
