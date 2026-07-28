/* ================= Player =================
   Reprodução com scheduler de lookahead (setInterval agenda os sons no
   AudioContext; requestAnimationFrame anima o visual). Toca o exercício
   ou apenas o metrônomo. */

import { $ } from './dom.js';
import { TPB, PX_PER_TICK, TL_LABEL_W } from './modelo.js';
import { estado, emModoAluno } from './estado.js';
import { audio, playTone, playClick } from './audio.js';
import { totalTicks } from './linhaDoTempo.js';
import { resetCellVisuals, atualizarBracoPlayback } from './braco.js';
import { highlightFingers, updateFingerUI, highlightGlossario } from './digitacao.js';
import { iniciarSessaoPratica, pausarSessaoPratica, atualizarPainelEstudos } from './gestorEstudos.js';

/* Segundos por tick, lidos ao vivo do BPM — no Modo Aluno, a Velocidade
   de Reprodução (50%/75%/100%) reduz o andamento real da reprodução
   sem alterar o BPM autoral do exercício (ver estado.velocidadePratica). */
export const secPerTick = () => 60 / (parseInt($('bpm').value) * estado.velocidadePratica) / TPB;

/* Texto do botão de tocar, espelhado no atalho do Gestor de Estudos
   (Modo Aluno) — os dois disparam a mesma ação (ver controles.js). */
function setPlayLabel(texto) {
  $('playBtn').textContent = texto;
  const gb = $('gestorPlayBtn'); if (gb) gb.textContent = texto;
}

/* Texto/estado do botão de metrônomo solto, espelhado no transporte do
   Modo Aluno (ver controles.js). */
function setMetroLabel(texto, tocandoSolto) {
  $('metroBtn').textContent = texto;
  $('metroBtn').classList.toggle('play', tocandoSolto);
  const mb = $('metroBtnAluno');
  if (mb) { mb.textContent = texto; mb.classList.toggle('play', tocandoSolto); }
}

/* Inicia a reprodução. onlyMetro=true toca só o metrônomo (solto). */
export function startPlayback(onlyMetro) {
  estado.metroOnly = !!onlyMetro;
  if (!estado.metroOnly && !estado.events.length) { return; }
  const ac = audio();
  if (ac.state === 'suspended') ac.resume();
  estado.playing = true;
  setPlayLabel(estado.metroOnly ? '▶ Tocar' : '■ Parar');
  setMetroLabel(estado.metroOnly ? '■ Parar metrônomo' : '⏱ Só metrônomo', estado.metroOnly);
  $('playhead').style.display = estado.metroOnly ? 'none' : 'block';
  estado.startTime = ac.currentTime + 0.15;
  estado.scheduledUpTo = 0;
  estado.schedTimer = setInterval(schedule, 25);
  estado.rafId = requestAnimationFrame(animate);
  iniciarSessaoPratica();   /* gestor de estudos: áudio ativo conta como prática */
}

/* Para a reprodução e limpa os destaques. */
export function stopPlayback() {
  estado.playing = false;
  estado.metroOnly = false;
  clearInterval(estado.schedTimer);
  cancelAnimationFrame(estado.rafId);
  setPlayLabel('▶ Tocar');
  setMetroLabel('⏱ Só metrônomo', false);
  $('playhead').style.display = 'none';
  resetCellVisuals();
  document.querySelectorAll('.ev.playing-ev').forEach(e => e.classList.remove('playing-ev'));
  updateFingerUI();
  pausarSessaoPratica();   /* gestor de estudos: acumula o trecho tocado */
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
        if (!e.rest && e.start === loopT) playTone(e.string, e.fret, when, e.dur * spt, e.ghost);
      });
      if (!$('loop').checked && t >= T) { setTimeout(stopPlayback, (when - ac.currentTime) * 1000); return; }
    }
    estado.scheduledUpTo++;
  }
}

/* Anima o cabeçote, o braço e os blocos conforme o tempo corrente. */
export function animate() {
  if (!estado.playing) return;
  atualizarPainelEstudos();   /* barras do Gestor de Estudos em tempo real, a cada frame */
  if (estado.metroOnly) { estado.rafId = requestAnimationFrame(animate); return; }  /* solto: sem visual do braço/timeline */
  const ac = audio();
  const spt = secPerTick();
  const T = totalTicks();
  let t = (ac.currentTime - estado.startTime) / spt;
  if (t < 0) t = 0;
  const lt = $('loop').checked ? (t % T) : Math.min(t, T);
  $('playhead').style.left = (TL_LABEL_W + lt * PX_PER_TICK) + 'px';
  const sc = $('tlScroll');
  const px = TL_LABEL_W + lt * PX_PER_TICK;
  if (px < sc.scrollLeft + 40 || px > sc.scrollLeft + sc.clientWidth - 60)
    sc.scrollLeft = Math.max(0, px - 80);

  document.querySelectorAll('.ev.playing-ev').forEach(e => e.classList.remove('playing-ev'));
  /* braço: nota atual em neon + hierarquia de opacidade, slide e ligados */
  const activeEvent = atualizarBracoPlayback(lt, estado.beatsPerBar * TPB);
  /* linha do tempo: acende os blocos das notas em execução */
  estado.events.forEach((e, i) => {
    if (e.rest || lt < e.start || lt >= e.start + e.dur) return;
    const evEl = document.querySelector(`.ev[data-i="${i}"]`);
    evEl && evEl.classList.add('playing-ev');
  });
  highlightFingers(activeEvent ? activeEvent.lh : '', activeEvent ? activeEvent.rh : '');
  if (emModoAluno()) highlightGlossario(activeEvent);   /* glossário: botões acesos seguem a nota tocando */
  estado.rafId = requestAnimationFrame(animate);
}
