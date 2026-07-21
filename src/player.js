/* ================= Player =================
   Reprodução com scheduler de lookahead (setInterval agenda os sons no
   AudioContext; requestAnimationFrame anima o visual). Toca o exercício
   ou apenas o metrônomo. */

import { $ } from './dom.js';
import { TPB, PX_PER_TICK, noteName } from './modelo.js';
import { estado } from './estado.js';
import { audio, playTone, playClick } from './audio.js';
import { totalTicks } from './linhaDoTempo.js';
import { resetCellVisuals, cellOf } from './braco.js';
import { highlightFingers, updateFingerUI } from './digitacao.js';

/* Segundos por tick, lidos ao vivo do BPM. */
export const secPerTick = () => 60 / parseInt($('bpm').value) / TPB;

/* Inicia a reprodução. onlyMetro=true toca só o metrônomo (solto). */
export function startPlayback(onlyMetro) {
  estado.metroOnly = !!onlyMetro;
  if (!estado.metroOnly && !estado.events.length) { return; }
  const ac = audio();
  if (ac.state === 'suspended') ac.resume();
  estado.playing = true;
  $('playBtn').textContent = estado.metroOnly ? '▶ Tocar' : '■ Parar';
  $('metroBtn').textContent = estado.metroOnly ? '■ Parar metrônomo' : '⏱ Só metrônomo';
  $('metroBtn').classList.toggle('play', estado.metroOnly);
  $('playhead').style.display = estado.metroOnly ? 'none' : 'block';
  estado.startTime = ac.currentTime + 0.15;
  estado.scheduledUpTo = 0;
  estado.schedTimer = setInterval(schedule, 25);
  estado.rafId = requestAnimationFrame(animate);
}

/* Para a reprodução e limpa os destaques. */
export function stopPlayback() {
  estado.playing = false;
  estado.metroOnly = false;
  clearInterval(estado.schedTimer);
  cancelAnimationFrame(estado.rafId);
  $('playBtn').textContent = '▶ Tocar';
  $('metroBtn').textContent = '⏱ Só metrônomo';
  $('metroBtn').classList.remove('play');
  $('playhead').style.display = 'none';
  resetCellVisuals();
  document.querySelectorAll('.ev.playing-ev').forEach(e => e.classList.remove('playing-ev'));
  updateFingerUI();
}

/* Agenda cliques e notas dentro do horizonte de lookahead. */
export function schedule() {
  const ac = audio();
  const spt = secPerTick();
  const T = estado.metroOnly ? estado.beatsPerBar * TPB : totalTicks();   /* solto: gira num compasso */
  const horizon = ac.currentTime + 0.15;
  while (estado.startTime + estado.scheduledUpTo * spt < horizon) {
    const t = estado.scheduledUpTo;
    const loopT = t % T;
    const when = estado.startTime + t * spt;
    if (loopT % TPB === 0) playClick(when, loopT % (estado.beatsPerBar * TPB) === 0);
    if (!estado.metroOnly) {
      estado.events.forEach(e => {
        if (!e.rest && e.start === loopT) playTone(e.string, e.fret, when, e.dur * spt);
      });
      if (!$('loop').checked && t >= T) { setTimeout(stopPlayback, (when - ac.currentTime) * 1000); return; }
    }
    estado.scheduledUpTo++;
  }
}

/* Anima o cabeçote, o braço e os blocos conforme o tempo corrente. */
export function animate() {
  if (!estado.playing) return;
  if (estado.metroOnly) { estado.rafId = requestAnimationFrame(animate); return; }  /* solto: sem visual */
  const ac = audio();
  const spt = secPerTick();
  const T = totalTicks();
  let t = (ac.currentTime - estado.startTime) / spt;
  if (t < 0) t = 0;
  const lt = $('loop').checked ? (t % T) : Math.min(t, T);
  $('playhead').style.left = (lt * PX_PER_TICK) + 'px';
  const sc = $('tlScroll');
  const px = lt * PX_PER_TICK;
  if (px < sc.scrollLeft + 40 || px > sc.scrollLeft + sc.clientWidth - 60)
    sc.scrollLeft = Math.max(0, px - 80);

  resetCellVisuals();
  document.querySelectorAll('.ev.playing-ev').forEach(e => e.classList.remove('playing-ev'));
  let activeEvent = null;
  estado.events.forEach((e, i) => {
    if (e.rest) return;
    const active = lt >= e.start && lt < e.start + e.dur;
    const upcoming = lt >= e.start - 2 && lt < e.start;  /* antecipação: brilho fraco 2 ticks antes */
    const cell = cellOf(e.string, e.fret);
    if (active) {
      activeEvent = e;
      if (cell) {
        cell.classList.add('playing');
        cell.querySelector('.dot').textContent = e.lh ? e.lh : noteName(e.string, e.fret);
        cell.querySelector('.rhb').textContent = e.rh || '';
      }
      const evEl = document.querySelector(`.ev[data-i="${i}"]`);
      evEl && evEl.classList.add('playing-ev');
    } else if (upcoming) {
      cell && cell.classList.add('upcoming');
    }
  });
  highlightFingers(activeEvent ? activeEvent.lh : '', activeEvent ? activeEvent.rh : '');
  estado.rafId = requestAnimationFrame(animate);
}
