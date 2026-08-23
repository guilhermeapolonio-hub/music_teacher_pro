/* ================= Mini-sampler (Web Audio puro) =================
   Reprodução por AMOSTRAS REAIS (tonejs-instruments, CC-BY 3.0 — ver
   crédito no rodapé do index.html) no lugar dos osciladores, com as
   articulações simuladas por DSP sobre a própria nota sustentada:
   bend/reverse-bend/slide via automação de `detune` (cents) da fonte,
   vibrato via LFO→detune, palm mute via passa-baixa + decay curto.

   DECISÃO DE MOTOR (registrada na tarefa): Tone.Sampler foi testado e
   descartado — triggerAttack() devolve `this`, sem handle da voz, e a
   API não expõe detune/playbackRate por nota, então bends/slides são
   inviáveis nele. Web Audio puro faz tudo com uma fonte por nota
   (playbackRate transpõe a partir do sample mais próximo; detune é o
   canal de automação) e se integra ao motor existente (mesmo
   AudioContext/masterGain/agendamento absoluto de audio.js/player.js)
   sem dependência nova. Este módulo NÃO importa audio.js (recebe
   ctx/destino por parâmetro — audio.js importa daqui, sem ciclo).

   Slap/Pop/Ghost ficam FORA (decisão da fase: timbre percussivo não sai
   bem de DSP sobre sustain) — seguem na síntese antiga de audio.js.

   Samples em public/samples/ (SÓ os .mp3 mapeados — mp3 basta e pesa
   1/3 do trio mp3+ogg+wav do repositório original). public/ (não
   src/assets) porque o carregamento é por URL em runtime (fetch), não
   import de módulo — a regra do CLAUDE.md sobre src/assets é sobre
   NÃO referenciar assets de módulo por string de caminho. */

/* Mapa midi→arquivo por instrumento (nomes do tonejs-instruments:
   sustenido = "s"; midi = (oitava+1)*12 + classe). Cobrem o range de
   cada braço com transposição máxima de poucos semitons pro sample
   mais próximo. */
const MAPAS = {
  baixo: { pasta: 'bass-electric', notas: {
    25: 'Cs1', 28: 'E1', 31: 'G1', 34: 'As1',
    37: 'Cs2', 40: 'E2', 43: 'G2', 46: 'As2',
    49: 'Cs3', 52: 'E3', 55: 'G3', 58: 'As3',
    61: 'Cs4', 64: 'E4', 67: 'G4', 70: 'As4'
  } },
  violao: { pasta: 'guitar-acoustic', notas: {
    38: 'D2', 39: 'Ds2', 40: 'E2', 41: 'F2', 42: 'Fs2', 43: 'G2', 44: 'Gs2', 45: 'A2', 46: 'As2', 47: 'B2',
    48: 'C3', 49: 'Cs3', 50: 'D3', 51: 'Ds3', 52: 'E3', 53: 'F3', 54: 'Fs3', 55: 'G3', 56: 'Gs3', 57: 'A3', 58: 'As3', 59: 'B3',
    60: 'C4', 61: 'Cs4', 62: 'D4', 64: 'E4', 65: 'F4', 66: 'Fs4', 67: 'G4', 68: 'Gs4', 69: 'A4', 70: 'As4', 71: 'B4',
    72: 'C5', 73: 'Cs5', 74: 'D5'
  } },
  guitarra: { pasta: 'guitar-electric', notas: {
    37: 'Cs2', 40: 'E2', 42: 'Fs2', 45: 'A2',
    48: 'C3', 51: 'Ds3', 54: 'Fs3', 57: 'A3',
    60: 'C4', 63: 'Ds4', 66: 'Fs4', 69: 'A4',
    72: 'C5', 75: 'Ds5', 78: 'Fs5', 81: 'A5', 84: 'C6'
  } }
};

/* buffers[instrumento] = Map<midi, AudioBuffer> (só quando 100% pronto). */
const buffers = {};
const carregando = {};
let fontesAtivas = [];   /* {src, gain, extras[]} vivas — pra pararTudo() cortar caudas no Pause/Stop */

export const samplesProntos = instrumento => !!buffers[instrumento];

/* Carrega (uma vez) todos os samples do instrumento — idempotente,
   devolve a mesma promise em chamadas repetidas. Falha de rede deixa o
   app no fallback de osciladores (audio.js), sem quebrar nada. */
export function carregarSamples(instrumento, ctx) {
  if (buffers[instrumento]) return Promise.resolve();
  if (carregando[instrumento]) return carregando[instrumento];
  const mapa = MAPAS[instrumento];
  if (!mapa) return Promise.resolve();
  carregando[instrumento] = Promise.all(
    Object.entries(mapa.notas).map(async ([midi, nome]) => {
      const resp = await fetch(`/samples/${mapa.pasta}/${nome}.mp3`);
      const buf = await ctx.decodeAudioData(await resp.arrayBuffer());
      return [parseInt(midi), buf];
    })
  ).then(pares => { buffers[instrumento] = new Map(pares); })
    .catch(() => { delete carregando[instrumento]; });   /* rede falhou: permite tentar de novo; fallback segue valendo */
  return carregando[instrumento];
}

/* Sample de midi mais próximo da nota pedida. */
function sampleMaisProximo(instrumento, midi) {
  let melhor = null;
  buffers[instrumento].forEach((buf, m) => {
    if (!melhor || Math.abs(m - midi) < Math.abs(melhor.m - midi)) melhor = { m, buf };
  });
  return melhor;
}

const CENTS_BEND = 200;   /* 1 tom — o bend mais comum musicalmente (ajustável) */

/* Dispara UMA nota por sample com as articulações por DSP.
   opts: { legato, art ('bend'|'reverse-bend'|'vibrato'|'slide'|...),
   alvoMidi (destino do slide, ver alvoDeSlide em edicao.js),
   palmMute (tec 'PM') }. `when` é tempo ABSOLUTO do AudioContext,
   mesmo contrato de playTone/schedule. */
export function dispararSample(ctx, destino, instrumento, midi, when, durSec, opts = {}) {
  const escolhido = sampleMaisProximo(instrumento, midi);
  if (!escolhido) return false;
  const src = ctx.createBufferSource();
  src.buffer = escolhido.buf;
  src.playbackRate.value = Math.pow(2, (midi - escolhido.m) / 12);

  const g = ctx.createGain();
  const extras = [];
  let saidaSrc = src;

  /* Palm mute: passa-baixa + sustain curto (mesma receita da voz
     sintética antiga, agora sobre o sample). */
  const sustain = opts.palmMute ? Math.max(0.05, Math.min(durSec, 0.18)) : Math.max(0.08, durSec * 0.95);
  if (opts.palmMute) {
    const filtro = ctx.createBiquadFilter();
    filtro.type = 'lowpass'; filtro.frequency.value = 480; filtro.Q.value = 0.8;
    src.connect(filtro); saidaSrc = filtro;
  }
  saidaSrc.connect(g); g.connect(destino);

  /* Envelope: ataque curto (legato = destino de ligado/slide, sem
     re-ataque — rampa longa e pico menor, mesma convenção da síntese) +
     release antes do fim pra nunca clicar nem vazar o sustain de 10s+
   dos samples pra fora da figura rítmica. */
  const pico = opts.palmMute ? (opts.legato ? 0.5 : 0.62) : (opts.legato ? 0.62 : 0.85);
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(pico, when + (opts.legato ? 0.045 : 0.008));
  g.gain.setTargetAtTime(0.0001, when + sustain, 0.05);

  /* ---- Articulações por automação de detune (cents) ---- */
  const meio = Math.min(0.3, durSec * 0.35);   /* janela de bend: rápida, no começo/meio do sustain */
  if (opts.art === 'bend') {
    src.detune.setValueAtTime(0, when + durSec * 0.12);
    src.detune.linearRampToValueAtTime(CENTS_BEND, when + durSec * 0.12 + meio);
  } else if (opts.art === 'reverse-bend') {
    src.detune.setValueAtTime(CENTS_BEND, when);
    src.detune.linearRampToValueAtTime(0, when + meio);
  } else if (opts.art === 'slide' && typeof opts.alvoMidi === 'number') {
    /* portamento até a próxima nota: desliza na 2ª metade da duração
       (a transição entre as duas — a chegada re-soa por conta da nota
       destino, que entra em legato) */
    src.detune.setValueAtTime(0, when + durSec * 0.4);
    src.detune.linearRampToValueAtTime((opts.alvoMidi - midi) * 100, when + durSec);
  } else if (opts.art === 'vibrato') {
    const lfo = ctx.createOscillator();
    const prof = ctx.createGain();
    lfo.frequency.value = 5.5; prof.gain.value = 14;   /* sutil: ±14 cents a 5.5 Hz */
    lfo.connect(prof); prof.connect(src.detune);
    const inicioVib = when + Math.min(0.25, durSec * 0.3);   /* vibrato entra depois do ataque, como na mão real */
    lfo.start(inicioVib); lfo.stop(when + durSec + 0.2);
    extras.push(lfo);
  }

  src.start(when);
  src.stop(when + Math.max(durSec, sustain) + 0.3);
  const registro = { src, gain: g, extras };
  fontesAtivas.push(registro);
  src.onended = () => { fontesAtivas = fontesAtivas.filter(r => r !== registro); };
  return true;
}

/* Corta TODAS as notas soando/agendadas — chamada por Pause/Stop
   (player.js): com osciladores curtos o vazamento pós-pause passava
   despercebido; com samples de sustain longo ficaria audível. Rampa de
   30ms antes do stop pra não estalar. */
export function pararTudo(ctx) {
  const agora = ctx.currentTime;
  fontesAtivas.forEach(({ src, gain, extras }) => {
    try {
      gain.gain.cancelScheduledValues(agora);
      gain.gain.setTargetAtTime(0.0001, agora, 0.03);
      src.stop(agora + 0.12);
      extras.forEach(x => { try { x.stop(agora); } catch (e) { /* já parado */ } });
    } catch (e) { /* fonte já encerrada */ }
  });
  fontesAtivas = [];
}
