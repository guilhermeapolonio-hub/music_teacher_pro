/* ================= Áudio =================
   Web Audio API. Reprodução por samples reais (ver samples.js) com
   fallback de síntese (dente-de-serra + senoide sob passa-baixa) e
   clique do metrônomo. O agendamento com lookahead fica no player.js;
   aqui só disparamos sons pontuais. Palm Mute e ghost têm tratamento
   sonoro próprio (filtro/decay curto e ruído percussivo); Slap e Pop
   do Baixo TÊM timbre distinto — biblioteca real de samples percussivos
   (bass-slap, ver samples.js/dispararTecnica), despachada em playTone
   antes de cair no sample normal. As vozes de síntese playSlap/playPop
   abaixo seguem no arquivo SEM CHAMADOR (nem como fallback — se
   dispararTecnica falhar, o despacho cai direto no sample normal/synth
   genérico, nunca nelas), mantidas só pra reversão fácil se a
   biblioteca real precisar sair de novo. Slide e Ligado não mudam o
   timbre, só suavizam o ataque da nota de DESTINO via a flag `legato`
   (ver ehDestinoDeLigacao em edicao.js e o agendamento em player.js). */

import { freqOf, midiOf, STRINGS } from './modelo.js';
import { estado } from './estado.js';
import {
  samplesProntos, dispararSample, carregarSamples, pararTudo,
  carregarSamplesTecnica, dispararTecnica, dispararHammer, dispararSlideSfx
} from './samples.js';

let ctx = null;
let masterGain = null;   /* barramento único de saída — ver ajustarVolumeGeral() */

/* Contexto de áudio compartilhado (criado sob demanda, após interação).
   masterGain nasce junto do contexto: todo som (nota, clique) passa por
   ele antes de destination, então "Volume Geral" (barra MediaPlayer do
   Modo Aluno) é um controle real de ganho mestre, não cosmético. */
let instrumentoBus = null;   /* saída do SAMPLER (samples.js) — entre ele e o masterGain mora o Drive; fallback/ghost/metrônomo vão direto no master, fora do efeito */
let driveShaper = null;
let driveComp = null;

/* Curva clássica de soft-clipping pro WaveShaper — k baixo = saturação
   sutil ("textura/aquecimento"), não overdrive escancarado. */
function curvaSoftClip(k) {
  const n = 1024, curva = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i * 2) / n - 1;
    curva[i] = ((1 + k) * x) / (1 + k * Math.abs(x));
  }
  return curva;
}

export const audio = () => {
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    masterGain = ctx.createGain();
    masterGain.gain.value = estado.volumeGeral;
    masterGain.connect(ctx.destination);
    /* Bus do sampler + nós do Drive (criados uma vez; ligar/desligar é
       só religar o bus — em tempo real, sem recarregar nada). */
    instrumentoBus = ctx.createGain();
    instrumentoBus.connect(masterGain);
    driveShaper = ctx.createWaveShaper();
    driveShaper.curve = curvaSoftClip(15);   /* BEM leve de propósito — mais fácil pedir "mais drive" do que "menos" */
    driveShaper.oversample = '2x';
    driveComp = ctx.createGain();
    driveComp.gain.value = 0.85;   /* compensa o ganho que o soft-clip adiciona — ligar o Drive não pode soar só "mais alto" */
    driveShaper.connect(driveComp);
    driveComp.connect(masterGain);
  }
  return ctx;
};

/* Liga/desliga o Drive (toggle do rodapé, Guitarra só — ver controles.js/
   estado.driveAtivo): religa o bus do sampler pra dentro/fora do
   soft-clip. Não persiste entre sessões (reset em reload/troca). */
export function setDrive(ligado) {
  if (!ctx) audio();
  instrumentoBus.disconnect();
  instrumentoBus.connect(ligado ? driveShaper : masterGain);
}

/* "Volume Geral" (Modo Aluno): ganho mestre de tudo que passa por
   masterGain — instrumento e clique do metrônomo juntos, já que o
   próprio clique some por trás dele. setTargetAtTime evita o "clique"
   de uma mudança abrupta de gain em pleno playback. */
export function ajustarVolumeGeral(v) {
  estado.volumeGeral = v;
  if (masterGain) masterGain.gain.setTargetAtTime(v, audio().currentTime, 0.01);
}

/* Pré-carrega os samples do instrumento ativo (fire-and-forget no boot/
   troca de instrumento — ver main.js/telaInstrumento.js). Criar o
   AudioContext aqui é seguro: nasce 'suspended' sem gesto do usuário,
   mas decodeAudioData funciona mesmo assim; o resume continua onde
   sempre foi (startPlayback, dentro do clique real). */
export function prepararSamplesDoInstrumento() {
  const inst = estado.instrumentoAtivo || 'baixo';
  return Promise.all([carregarSamples(inst, audio()), carregarSamplesTecnica(inst, audio())]);
}

/* Corta toda nota de sample soando/agendada (Pause/Stop em player.js) —
   osciladores curtos vazavam <150ms e passava; sample com sustain de
   10s+ precisa de corte explícito. */
export function cortarNotas() {
  if (ctx) pararTudo(ctx);
}

/* Ruído branco puro, usado como base dos transientes percussivos
   (ghost/Slap/Pop) — cada chamador aplica seu próprio filtro/envelope. */
function ruidoBranco(ac, dur) {
  const buf = ac.createBuffer(1, Math.max(1, Math.ceil(ac.sampleRate * dur)), ac.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const src = ac.createBufferSource(); src.buffer = buf;
  return src;
}

/* Toca uma nota do baixo em 'when' (tempo do AudioContext) por 'durSec'.
   opts:
   - ghost: nota abafada (dead note), timbre percussivo sem afinação.
   - tec: técnica de ataque da mão direita — 'S' (Slap) | 'Pop' | 'PM'
     (Palm Mute) — cada uma com timbre/envelope próprio; '' = normal.
   - legato: esta nota é o DESTINO de uma ligadura/slide (a anterior
     termina exatamente onde ela começa, art 'ligado'/'slide') — ataque
     suave, sem o transiente de uma pinçada nova, simulando hammer-on/
     pull-off/slide (nunca re-ataca o envelope como uma nota comum).
   - art: 'bend'|'reverse-bend'|'vibrato'|'slide' — articulações
     simuladas por DSP no mini-sampler (detune/LFO — ver samples.js).
   - alvoMidi: altura de destino do slide (portamento), ver alvoDeSlide
     em edicao.js/agendamento em player.js.
   - ligadoAlvoMidi: destino do Hammer-on/Pull-off (art 'ligado'), ver
     alvoDeLigado em edicao.js — usado só pra achar o sample real de
     hammer-on (biblioteca de técnica do Baixo, ver samples.js).

   SAMPLES REAIS (fase 1): com os buffers do instrumento ativo prontos
   (samples.js), a nota normal/PM/articulada dispara pela AMOSTRA;
   enquanto carregam (ou se a rede falhar), cai no fallback de
   osciladores de sempre — o playback nunca fica mudo. Ghost segue
   SEMPRE na síntese de ruído (percussivo, não deriva do sustain).

   BIBLIOTECA DE TÉCNICA DO BAIXO (Slap/Pop/Hammer-on/Slide — ver
   samples.js): Slap ('S')/Pop ('Pop') disparam do banco próprio, com
   variação aleatória por nota (evita "máquina de costura"). Hammer-on
   ascendente (art 'ligado' com ligadoAlvoMidi mais agudo) tenta o par
   EXATO origem→destino do banco de hammer antes de qualquer outra
   coisa — pull-off (descendente) e pares sem sample exato caem no
   despacho normal de baixo (Slap/Pop se for o caso, senão nota comum),
   como sempre. Slide (art 'slide') SOMA o SFX de deslizar o dedo da
   corda certa por cima da nota (que já desliza por detune, ver
   samples.js) — G não tem SFX próprio, fica só o portamento de sempre.
   Nenhuma dessas técnicas existe fora do Baixo (dispararTecnica/
   dispararHammer/dispararSlideSfx sempre devolvem false pros outros
   instrumentos, sem banco carregado). */
export function playTone(s, f, when, durSec, opts = {}) {
  const { ghost = false, tec = '', legato = false, art = '', alvoMidi = null, ligadoAlvoMidi = null } = opts;
  const ac = audio();
  if (ghost) { playGhost(ac, when); return; }
  const fr = freqOf(s, f);
  const inst = estado.instrumentoAtivo || 'baixo';
  const midi = midiOf(s, f);

  if (art === 'slide') {
    const nomeCorda = STRINGS[s] && STRINGS[s].name;
    if (nomeCorda) dispararSlideSfx(ac, instrumentoBus, inst, nomeCorda, when);
  }
  if (art === 'ligado' && typeof ligadoAlvoMidi === 'number' && ligadoAlvoMidi > midi) {
    if (dispararHammer(ac, instrumentoBus, inst, midi, ligadoAlvoMidi, when, durSec)) return;
  }
  if (tec === 'S' || tec === 'Pop') {
    /* valor real do campo é 'Pop' (não 'P') — ver setTecnicaAtaque em
       digitacao.js. */
    if (dispararTecnica(ac, instrumentoBus, inst, tec === 'S' ? 'slap' : 'pop', midi, when, durSec)) return;
  }
  if (samplesProntos(inst)) {
    /* destino = instrumentoBus (não o masterGain direto): é entre o bus
       e o master que o Drive entra/sai (ver setDrive acima). */
    const ok = dispararSample(ac, instrumentoBus, inst, midi, when, durSec,
      { legato, art, alvoMidi, palmMute: tec === 'PM' });
    if (ok) return;
  }
  if (tec === 'PM') { playPalmMute(ac, fr, when, durSec, legato); return; }
  playNormal(ac, fr, when, durSec, legato);
}

/* Timbre padrão (sem técnica de ataque): dente-de-serra + senoide sob
   passa-baixa. legato=true (destino de ligadura/slide) só troca o
   ataque por uma rampa mais lenta — sem o "beliscão" de uma nota nova. */
function playNormal(ac, fr, when, durSec, legato) {
  const osc = ac.createOscillator(), osc2 = ac.createOscillator(), g = ac.createGain();
  osc.type = 'sawtooth'; osc.frequency.value = fr;
  osc2.type = 'sine'; osc2.frequency.value = fr;
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = Math.min(fr * 6, 1400); lp.Q.value = 1;
  const ataque = legato ? 0.045 : 0.012;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(legato ? 0.4 : 0.5, when + ataque);
  g.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.08, durSec * 0.95));
  osc.connect(lp); osc2.connect(lp); lp.connect(g); g.connect(masterGain);
  osc.start(when); osc2.start(when);
  osc.stop(when + durSec + 0.1); osc2.stop(when + durSec + 0.1);
}

/* Slap: ataque percussivo e brilhante — filtro bem mais aberto que o
   timbre normal (mais harmônicos agudos) + onda quadrada somada à
   dente-de-serra (mais "estalada") + um transiente curto de ruído em
   passa-alta simulando o golpe do polegar. O transiente some no destino
   de uma ligadura (legato) — aí é a corda soando sozinha, sem o golpe. */
/* [SEM CHAMADOR por enquanto — ver playTone: Slap/Pop tocam como nota
   normal por decisão de produto; voz mantida intacta pra reversão.] */
function playSlap(ac, fr, when, durSec, legato) {
  const osc = ac.createOscillator(), osc2 = ac.createOscillator(), g = ac.createGain();
  osc.type = 'sawtooth'; osc.frequency.value = fr;
  osc2.type = 'square'; osc2.frequency.value = fr;
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = Math.min(fr * 10, 3200); lp.Q.value = 1.4;
  const ataque = legato ? 0.05 : 0.006;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(legato ? 0.42 : 0.55, when + ataque);
  g.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.09, durSec * 0.85));
  osc.connect(lp); osc2.connect(lp); lp.connect(g); g.connect(masterGain);
  osc.start(when); osc2.start(when);
  osc.stop(when + durSec + 0.1); osc2.stop(when + durSec + 0.1);
  if (!legato) {
    const dur = 0.02;
    const src = ruidoBranco(ac, dur);
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 2200;
    const gk = ac.createGain();
    gk.gain.setValueAtTime(0.22, when);
    gk.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(hp); hp.connect(gk); gk.connect(masterGain);
    src.start(when); src.stop(when + dur);
  }
}

/* Pop: estalo agudo e ressonante (o "puxão" da corda contra o braço) —
   passa-banda com Q alto centrado bem acima da fundamental (o caráter
   do Pop é o transiente agudo, não o corpo grave da nota) + um
   transiente de ruído mais agudo e mais curto que o do Slap. */
/* [SEM CHAMADOR por enquanto — idem playSlap acima.] */
function playPop(ac, fr, when, durSec, legato) {
  const osc = ac.createOscillator(), g = ac.createGain();
  osc.type = 'sawtooth'; osc.frequency.value = fr;
  const bp = ac.createBiquadFilter();
  bp.type = 'bandpass'; bp.frequency.value = Math.min(fr * 4, 2400); bp.Q.value = 6;
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = Math.min(fr * 8, 2600); lp.Q.value = 1;
  const ataque = legato ? 0.05 : 0.004;
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(legato ? 0.4 : 0.6, when + ataque);
  g.gain.exponentialRampToValueAtTime(0.0001, when + Math.max(0.08, durSec * 0.8));
  osc.connect(bp); bp.connect(lp); lp.connect(g); g.connect(masterGain);
  osc.start(when); osc.stop(when + durSec + 0.1);
  if (!legato) {
    const dur = 0.015;
    const src = ruidoBranco(ac, dur);
    const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 3200;
    const gk = ac.createGain();
    gk.gain.setValueAtTime(0.26, when);
    gk.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    src.connect(hp); hp.connect(gk); gk.connect(masterGain);
    src.start(when); src.stop(when + dur);
  }
}

/* Palm Mute: sustain bem mais curto que a duração escrita (a mão
   encosta na corda perto do cavalete, sempre a mesma janela curta,
   mesmo numa nota longa) + passa-baixa bem mais fechado que o timbre
   normal — o abafamento característico. */
function playPalmMute(ac, fr, when, durSec, legato) {
  const osc = ac.createOscillator(), g = ac.createGain();
  osc.type = 'sawtooth'; osc.frequency.value = fr;
  const lp = ac.createBiquadFilter();
  lp.type = 'lowpass'; lp.frequency.value = Math.min(fr * 2.2, 480); lp.Q.value = 0.8;
  const ataque = legato ? 0.05 : 0.01;
  const sustain = Math.max(0.05, Math.min(durSec, 0.16));
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(legato ? 0.32 : 0.4, when + ataque);
  g.gain.exponentialRampToValueAtTime(0.0001, when + sustain);
  osc.connect(lp); lp.connect(g); g.connect(masterGain);
  osc.start(when);
  osc.stop(when + Math.max(durSec, sustain) + 0.1);
}

/* Ghost note: clique/thump seco e percussivo, SEM afinação ressonante
   (sem oscilador na altura da nota) — só ruído filtrado com decaimento
   rápido: um corpo abafado (passa-baixa grave) + um clique de ataque
   curtíssimo (passa-alta). */
function playGhost(ac, when) {
  /* corpo: thump grave e seco */
  const durCorpo = 0.055;
  const corpo = ruidoBranco(ac, durCorpo);
  const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 220; lp.Q.value = 0.6;
  const gc = ac.createGain();
  gc.gain.setValueAtTime(0.34, when);
  gc.gain.exponentialRampToValueAtTime(0.0001, when + durCorpo);
  corpo.connect(lp); lp.connect(gc); gc.connect(masterGain);
  corpo.start(when); corpo.stop(when + durCorpo);
  /* clique: transiente curtíssimo de ataque */
  const durClique = 0.02;
  const clique = ruidoBranco(ac, durClique);
  const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 1200;
  const gk = ac.createGain();
  gk.gain.setValueAtTime(0.12, when);
  gk.gain.exponentialRampToValueAtTime(0.0001, when + durClique);
  clique.connect(hp); hp.connect(gk); gk.connect(masterGain);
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
  o.connect(g); g.connect(masterGain);
  o.start(when); o.stop(when + 0.06);
}

/* Prévia curta ao escrever/selecionar uma nota (ou ao aplicar uma
   técnica pelo Quadro de Digitação — ver digitacao.js), já com o
   mesmo timbre por técnica de playTone. */
export function previewSound(s, f, opts) {
  const ac = audio();
  playTone(s, f, ac.currentTime, 0.35, opts);
}
