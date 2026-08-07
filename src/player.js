/* ================= Player =================
   Reprodução com scheduler de lookahead (setInterval agenda os sons no
   AudioContext; requestAnimationFrame anima o visual). Toca o exercício
   ou apenas o metrônomo. */

import { $ } from './dom.js';
import { TPB, PX_PER_TICK, TL_LABEL_W } from './modelo.js';
import { estado, emModoAluno } from './estado.js';
import { audio, playTone, playClick } from './audio.js';
import { totalTicks, getMedidas, ticksPorPulso } from './linhaDoTempo.js';
import { resetCellVisuals, atualizarBracoPlayback, limparEscalaNoBraco } from './braco.js';
import { highlightFingers, updateFingerUI, highlightGlossario } from './digitacao.js';
import { iniciarSessaoPratica, pausarSessaoPratica, atualizarPainelEstudos } from './gestorEstudos.js';
import { fecharTutor } from './tutor.js';

/* Segundos por tick, lidos ao vivo do BPM — no Modo Aluno, a Velocidade
   de Reprodução (50%/75%/100%) reduz o andamento real da reprodução
   sem alterar o BPM autoral do exercício (ver estado.velocidadePratica). */
export const secPerTick = () => 60 / (parseInt($('bpm').value) * estado.velocidadePratica) / TPB;

/* Ícone/texto do botão de tocar (estrutura em spans — ver .cab-btn-tocar),
   espelhado no atalho do Gestor de Estudos (Modo Aluno) — os dois disparam
   a mesma ação (ver controles.js). ativo=true só quando o exercício está
   tocando de verdade (não no metrônomo solto) — liga o brilho/onda do botão. */
function setPlayLabel(icone, texto, ativo) {
  [$('playBtn'), $('gestorPlayBtn')].forEach(btn => {
    if (!btn) return;
    const i = btn.querySelector('.cab-play-icone'); if (i) i.textContent = icone;
    const t = btn.querySelector('.cab-play-texto'); if (t) t.textContent = texto;
    btn.classList.toggle('ativo', !!ativo);
  });
}

/* Texto/estado do botão de metrônomo solto, espelhado no transporte do
   Modo Aluno (ver controles.js). */
function setMetroLabel(texto, tocandoSolto) {
  $('metroBtn').textContent = texto;
  $('metroBtn').classList.toggle('play', tocandoSolto);
  const mb = $('metroBtnAluno');
  if (mb) { mb.textContent = texto; mb.classList.toggle('play', tocandoSolto); }
}

/* Inicia a reprodução — ou RETOMA de onde foi pausada (estado.pausadoEmTick).
   onlyMetro=true toca só o metrônomo (solto; nunca retoma, sempre do zero). */
export function startPlayback(onlyMetro) {
  fecharTutor();   /* Beiss Teacher: aluno mandou tocar, o balão de dica sai da frente */
  estado.metroOnly = !!onlyMetro;
  if (!estado.metroOnly && !estado.events.length) { return; }
  const ac = audio();
  if (ac.state === 'suspended') ac.resume();
  const retomando = !estado.metroOnly && estado.pausado && estado.pausadoEmTick != null;
  const tickInicial = retomando ? estado.pausadoEmTick : 0;
  estado.playing = true;
  estado.pausado = false;
  estado.pausadoEmTick = null;
  if (!estado.metroOnly) limparEscalaNoBraco(false);   /* preview de escala some durante o playback de verdade; volta ao parar (ver resetCellVisuals/atualizarBracoEdicao) */
  setPlayLabel(estado.metroOnly ? '▶' : '⏸', estado.metroOnly ? 'Tocar' : 'Pausar', !estado.metroOnly);
  setMetroLabel(estado.metroOnly ? '■ Parar metrônomo' : '⏱ Só metrônomo', estado.metroOnly);
  $('playhead').style.display = estado.metroOnly ? 'none' : 'block';
  estado.startTime = ac.currentTime + 0.15 - tickInicial * secPerTick();
  estado.scheduledUpTo = Math.floor(tickInicial);
  estado.schedTimer = setInterval(schedule, 25);
  estado.rafId = requestAnimationFrame(animate);
  iniciarSessaoPratica();   /* gestor de estudos: áudio ativo conta como prática (idempotente — retomar de uma pausa só continua a mesma sessão) */
}

/* "⏸ Pausar": para os agendadores mas CONGELA a posição — playing continua
   true (a sessão de playback ainda está "aberta"), então o braço/timeline
   mantêm exatamente o destaque de onde parou (ver emPlaybackVisual() em
   braco.js). O próximo "Tocar" retoma exatamente daqui. */
export function pausePlayback() {
  if (!estado.playing || estado.metroOnly || estado.pausado) return;
  const ac = audio();
  const spt = secPerTick();
  const T = totalTicks();
  let t = (ac.currentTime - estado.startTime) / spt;
  if (t < 0) t = 0;
  estado.pausadoEmTick = $('loop').checked ? (t % T) : Math.min(t, T);
  estado.pausado = true;
  clearInterval(estado.schedTimer);
  cancelAnimationFrame(estado.rafId);
  setPlayLabel('▶', 'Tocar', false);
  pausarSessaoPratica();   /* gestor de estudos: acumula o trecho tocado até aqui */
}

/* "⏹ Parar": reset completo — próxima reprodução sempre começa do zero
   (ao contrário de Pausar, que guarda a posição pra retomar). */
export function stopPlayback() {
  estado.playing = false;
  estado.metroOnly = false;
  estado.pausado = false;
  estado.pausadoEmTick = null;
  clearInterval(estado.schedTimer);
  cancelAnimationFrame(estado.rafId);
  setPlayLabel('▶', 'Tocar', false);
  setMetroLabel('⏱ Só metrônomo', false);
  $('playhead').style.display = 'none';
  resetCellVisuals();
  document.querySelectorAll('.ev.playing-ev').forEach(e => e.classList.remove('playing-ev'));
  updateFingerUI();
  pausarSessaoPratica();   /* gestor de estudos: acumula o trecho tocado */
}

/* Acha a medida (compasso) que contém um tick de loop — usada só pra
   decidir onde cai o clique do metrônomo (ver schedule()). */
function medidaEm(medidas, loopT) {
  for (const m of medidas) { if (loopT >= m.startTick && loopT < m.startTick + m.ticks) return m; }
  return medidas[medidas.length - 1];
}

/* Agenda cliques e notas dentro do horizonte de lookahead. Cada
   compasso pode ter sua própria fórmula (ver getMedidas()) — o clique
   cai em cada PULSO da medida corrente (ticksPorPulso), com acento no
   tempo 1 de cada compasso. */
export function schedule() {
  const ac = audio();
  const spt = secPerTick();
  const medidas = getMedidas();
  const T = estado.metroOnly ? medidas[0].ticks : totalTicks();   /* solto: gira no 1º compasso */
  const horizon = ac.currentTime + 0.15;
  while (estado.startTime + estado.scheduledUpTo * spt < horizon) {
    const t = estado.scheduledUpTo;
    const loopT = t % T;
    const when = estado.startTime + t * spt;
    const m = estado.metroOnly ? medidas[0] : medidaEm(medidas, loopT);
    const pulso = ticksPorPulso(m.den);
    if ((loopT - m.startTick) % pulso === 0) playClick(when, loopT === m.startTick);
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
  const activeEvent = atualizarBracoPlayback(lt);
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
