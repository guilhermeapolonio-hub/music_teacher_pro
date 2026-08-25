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

/* ================= Bancos de técnica do Baixo (Slap/Pop/Hammer-on/Slide) =================
   Biblioteca real gratuita (Luke Brinkley, Gumroad, CC-BY) — 94 samples
   .wav 24-bit convertidos pra mp3 128kbps (script de conversão único,
   não versionado — mesmo raciocínio de "download só o necessário" das
   fases anteriores, aqui é "converte só o necessário"). Mapeamento
   MIDI derivado do .sfz original que veio junto no pacote (SlapBass.sfz
   — pitch_keycenter de cada region bate exatamente com o nome do
   arquivo), não adivinhado. Exclusivo do Baixo — os outros instrumentos
   não têm técnica de slap/pop no app. */
const PASTA_TECNICA_BAIXO = 'bass-slap';

const CLASSE_PC = { C: 0, 'C#': 1, D: 2, 'D#': 3, E: 4, F: 5, 'F#': 6, G: 7, 'G#': 8, A: 9, 'A#': 10, B: 11 };
function notaParaMidi(nome) {
  const m = nome.match(/^([A-G]#?)(\d)$/);
  return m ? (parseInt(m[2], 10) + 1) * 12 + CLASSE_PC[m[1]] : null;
}

/* Slap (B_Thumb_*) e Pop (B_Pops_*): várias VARIAÇÕES por nota (_1/_2/_3)
   — B_Thumb_Click_* fica de fora (estalo percussivo sem nota definida,
   fora de escopo desta ticket). Nomes sem extensão (mesma pasta mp3 de
   sempre). */
const ARQ_SLAP = ['B_Thumb_E1_1', 'B_Thumb_E1_2', 'B_Thumb_E1_3', 'B_Thumb_F#1_1', 'B_Thumb_F#1_2', 'B_Thumb_F#1_3',
  'B_Thumb_G#1_1', 'B_Thumb_G#1_2', 'B_Thumb_G#1_3', 'B_Thumb_A1_1', 'B_Thumb_A1_2', 'B_Thumb_A1_3',
  'B_Thumb_B1_1', 'B_Thumb_B1_2', 'B_Thumb_B1_3', 'B_Thumb_C#2_1', 'B_Thumb_C#2_2', 'B_Thumb_C#2_3',
  'B_Thumb_D2_1', 'B_Thumb_D2_2', 'B_Thumb_D2_3', 'B_Thumb_E2_1', 'B_Thumb_E2_2', 'B_Thumb_E2_3',
  'B_Thumb_F#2_1', 'B_Thumb_F#2_2', 'B_Thumb_F#2_3', 'B_Thumb_G2_1', 'B_Thumb_G2_2',
  'B_Thumb_A#2_1', 'B_Thumb_A#2_2', 'B_Thumb_C#3_1', 'B_Thumb_C#3_2', 'B_Thumb_E3_1', 'B_Thumb_E3_2',
  'B_Thumb_G3_1', 'B_Thumb_G3_2', 'B_Thumb_A#3_1', 'B_Thumb_A#3_2', 'B_Thumb_D4_1', 'B_Thumb_D4_2'];
const ARQ_POP = ['B_Pops_D2_1', 'B_Pops_D2_2', 'B_Pops_E2_1', 'B_Pops_E2_2', 'B_Pops_F#2_1', 'B_Pops_F#2_2',
  'B_Pops_G2_1', 'B_Pops_G2_2', 'B_Pops_A2_1', 'B_Pops_A2_2', 'B_Pops_B2_1', 'B_Pops_B2_2'];

function agruparPorMidi(arquivos, regexPrefixo) {
  const porMidi = {};
  arquivos.forEach(nome => {
    const m = nome.match(regexPrefixo);
    const midi = m && notaParaMidi(m[1]);
    if (midi == null) return;
    (porMidi[midi] = porMidi[midi] || []).push(nome);
  });
  return porMidi;
}
const MAPA_SLAP = agruparPorMidi(ARQ_SLAP, /^B_Thumb_([A-G]#?\d)_\d+$/);
const MAPA_POP = agruparPorMidi(ARQ_POP, /^B_Pops_([A-G]#?\d)_\d+$/);

/* Hammer-on (prefixo B_Hammer_ ou B_Hammers_): par EXATO origem→destino → UM
   arquivo (sem variação — o glide já vem embutido no áudio, nunca
   automação de pitch por cima, ver dispararHammer). Chave
   "origemMidi_destinoMidi". offset (em FRAMES, 44100Hz — direto do
   SlapBass.sfz, campo `offset=`) pula o início sustentado da nota de
   ORIGEM gravado no arquivo antes da transição de verdade acontecer —
   sem isso o hammer soaria quase meio segundo atrasado. Default 21000
   (valor da maioria das regions no .sfz), 2 exceções abaixo batem
   exatamente com o arquivo. */
const OFFSET_HAMMER_PADRAO = 21000;
const OFFSET_HAMMER_EXCECAO = { 'B_Hammer_E1_F1': 21500, 'B_Hammer_A1_A#1': 19000 };
const ARQ_HAMMER = ['B_Hammer_E1_F1', 'B_Hammer_F1_F#1', 'B_Hammer_F#1_G1', 'B_Hammer_G1_G#1', 'B_Hammer_G#1_A1',
  'B_Hammer_A1_A#1', 'B_Hammer_A#1_B1', 'B_Hammer_B1_C2', 'B_Hammer_C2_C#2', 'B_Hammer_C#2_D2',
  'B_Hammer_D2_D#2', 'B_Hammer_D#2_E2', 'B_Hammer_E2_F2', 'B_Hammer_F2_F#2', 'B_Hammer_F#2_G2',
  'B_Hammers_G2_G#2', 'B_Hammers_G#2_A2', 'B_Hammers_A2_A#2', 'B_Hammers_A#2_B2', 'B_Hammers_B2_C3',
  'B_Hammers_C3_C#3', 'B_Hammers_C#3_D3', 'B_Hammers_D3_D#3', 'B_Hammers_D#3_E3', 'B_Hammers_F#3_G3', 'B_Hammers_B3_C4'];
const MAPA_HAMMER = {};
ARQ_HAMMER.forEach(nome => {
  const m = nome.match(/^B_Hammers?_([A-G]#?\d)_([A-G]#?\d)$/);
  if (!m) return;
  const origem = notaParaMidi(m[1]), destino = notaParaMidi(m[2]);
  if (origem != null && destino != null) {
    MAPA_HAMMER[origem + '_' + destino] = { nome, offsetFrames: OFFSET_HAMMER_EXCECAO[nome] || OFFSET_HAMMER_PADRAO };
  }
});

/* Slide (SFX de deslizar o dedo na corda) — por CORDA, nunca por nota;
   G não tem arquivo correspondente na biblioteca (decisão registrada
   na ticket: sem SFX nessa corda, só o portamento de detune de sempre
   — ver dispararSlideSfx). */
const ARQ_SLIDE_SFX = { E: 'B_Bass_Sfx_Slide_E', A: 'B_Bass_Sfx_Slide_A', D: 'B_Bass_Sfx_Slide_D' };

/* buffersTecnica.baixo = { slap: Map<midi, AudioBuffer[]>, pop: Map<midi, AudioBuffer[]>,
   hammer: Map<'origem_destino', AudioBuffer>, slideSfx: Map<'E'|'A'|'D', AudioBuffer> } */
const buffersTecnica = {};

export const tecnicasProntas = instrumento => !!buffersTecnica[instrumento];

/* Carrega os bancos de técnica — só Baixo tem (Slap/Pop/Hammer/Slide são
   exclusivos dele). Mesmo contrato de carregarSamples: idempotente,
   nunca quebra o app se a rede falhar (fallback = sem técnica especial,
   cai no banco normal). Chamada junto de carregarSamples, mas em
   promise PRÓPRIA — um banco atrasar/falhar não trava o outro. */
export function carregarSamplesTecnica(instrumento, ctx) {
  if (instrumento !== 'baixo') return Promise.resolve();
  if (buffersTecnica[instrumento]) return Promise.resolve();
  const decodificar = async nome => {
    /* Os NOMES internos (ARQ_SLAP/ARQ_POP/ARQ_HAMMER acima) usam '#'
       natural (mesma grafia do .sfz/arquivo original — bom pra regex/
       MIDI); os ARQUIVOS EM DISCO foram renomeados pra 's' (mesma
       convenção já usada por MAPAS.baixo — "Cs1", nunca "C#1"): '#'
       vira delimitador de FRAGMENTO da URL, e mesmo com
       encodeURIComponent (%23) o servidor estático do Vite não decodifica
       de volta pra achar o arquivo — cai no fallback SPA silenciosamente
       (200 OK com o HTML da página, decodeAudioData falha depois sem
       dizer por quê). Transformação só aqui, no fetch — todo o resto do
       módulo continua lendo/comparando pela grafia natural. */
    const nomeArquivo = nome.replace(/#/g, 's');
    const resp = await fetch(`/samples/${PASTA_TECNICA_BAIXO}/${nomeArquivo}.mp3`);
    return ctx.decodeAudioData(await resp.arrayBuffer());
  };
  /* Slap/Pop: midi -> AudioBuffer[] (variações). */
  const decodificarVariacoes = async mapaMidiNomes => {
    const saida = new Map();
    await Promise.all(Object.entries(mapaMidiNomes).map(async ([midi, nomes]) => {
      saida.set(parseInt(midi, 10), await Promise.all(nomes.map(decodificar)));
    }));
    return saida;
  };
  /* Hammer: "origem_destino" -> { buf, offsetFrames } (offset do .sfz —
     ver dispararHammer). */
  const decodificarHammer = async mapaPares => {
    const saida = new Map();
    await Promise.all(Object.entries(mapaPares).map(async ([chave, info]) => {
      saida.set(chave, { buf: await decodificar(info.nome), offsetFrames: info.offsetFrames });
    }));
    return saida;
  };
  /* SFX de slide: 'E'|'A'|'D' -> AudioBuffer. */
  const decodificarSlideSfx = async mapaCordas => {
    const saida = new Map();
    await Promise.all(Object.entries(mapaCordas).map(async ([corda, nome]) => {
      saida.set(corda, await decodificar(nome));
    }));
    return saida;
  };
  return Promise.all([
    decodificarVariacoes(MAPA_SLAP),
    decodificarVariacoes(MAPA_POP),
    decodificarHammer(MAPA_HAMMER),
    decodificarSlideSfx(ARQ_SLIDE_SFX)
  ]).then(([slap, pop, hammer, slideSfx]) => {
    buffersTecnica[instrumento] = { slap, pop, hammer, slideSfx };
  }).catch(() => { /* fallback silencioso: banco normal cobre Slap/Pop (mesmo timbre da nota comum), Hammer/Slide sem SFX extra */ });
}

/* Buffer de midi mais próximo dentro de um Map<midi, AudioBuffer[]>. */
function variacaoMaisProxima(mapaMidi, midi) {
  let melhorMidi = null;
  mapaMidi.forEach((_, m) => { if (melhorMidi === null || Math.abs(m - midi) < Math.abs(melhorMidi - midi)) melhorMidi = m; });
  if (melhorMidi === null) return null;
  const variacoes = mapaMidi.get(melhorMidi);
  return { midiReal: melhorMidi, buf: variacoes[Math.floor(Math.random() * variacoes.length)] };
}

/* Dispara Slap/Pop: escolhe uma VARIAÇÃO aleatória entre as disponíveis
   pra nota mais próxima a cada chamada — evita o efeito "máquina de
   costura" de tocar sempre o mesmo arquivo. Envelope simples (ataque
   curto + release), sem as automações de bend/vibrato do sustain
   normal (percussivo, não sustentado). instrumento sempre 'baixo' aqui
   (só banco que existe), mas recebido por parâmetro pro mesmo padrão de
   dispararSample. */
export function dispararTecnica(ctx, destino, instrumento, tipo, midi, when, durSec) {
  const bancos = buffersTecnica[instrumento];
  const mapaMidi = bancos && bancos[tipo];
  if (!mapaMidi || !mapaMidi.size) return false;
  const escolhido = variacaoMaisProxima(mapaMidi, midi);
  if (!escolhido) return false;
  const src = ctx.createBufferSource();
  src.buffer = escolhido.buf;
  src.playbackRate.value = Math.pow(2, (midi - escolhido.midiReal) / 12);
  const g = ctx.createGain();
  src.connect(g); g.connect(destino);
  const sustain = Math.max(0.08, durSec * 0.95);
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(0.85, when + 0.006);
  g.gain.setTargetAtTime(0.0001, when + sustain, 0.05);
  src.start(when);
  src.stop(when + sustain + 0.3);
  const registro = { src, gain: g, extras: [] };
  fontesAtivas.push(registro);
  src.onended = () => { fontesAtivas = fontesAtivas.filter(r => r !== registro); };
  return true;
}

/* Dispara Hammer-on: só quando existe o par EXATO origem→destino no
   banco (o glide já está gravado no áudio) — sem par exato, devolve
   false (chamador cai no banco normal, ver playTone em audio.js).
   playbackRate=1, sem detune: o sample já É o hammer-on inteiro. */
export function dispararHammer(ctx, destino, instrumento, origemMidi, destinoMidi, when, durSec) {
  const bancos = buffersTecnica[instrumento];
  const entrada = bancos && bancos.hammer.get(origemMidi + '_' + destinoMidi);
  if (!entrada) return false;
  const src = ctx.createBufferSource();
  src.buffer = entrada.buf;
  const g = ctx.createGain();
  src.connect(g); g.connect(destino);
  const sustain = Math.max(0.08, durSec * 0.95);
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(0.8, when + 0.015);   /* ataque um pouco mais lento: é uma transição, não uma pinçada nova */
  g.gain.setTargetAtTime(0.0001, when + sustain, 0.05);
  /* offset em SEGUNDOS (frames do .sfz / sampleRate real do buffer
     decodificado — nunca 44100 chumbado, o AudioContext pode reamostrar
     na decodificação): pula o sustain da nota de ORIGEM gravado antes da
     transição de verdade, senão o hammer soaria quase meio segundo
     atrasado. */
  const offsetSec = entrada.offsetFrames / src.buffer.sampleRate;
  src.start(when, Math.min(offsetSec, Math.max(0, src.buffer.duration - 0.05)));
  src.stop(when + sustain + 0.3);
  const registro = { src, gain: g, extras: [] };
  fontesAtivas.push(registro);
  src.onended = () => { fontesAtivas = fontesAtivas.filter(r => r !== registro); };
  return true;
}

/* Dispara o SFX de slide da corda (E/A/D — G não tem arquivo, devolve
   false e o chamador não faz nada extra: o portamento de detune de
   sempre, ver dispararSample art==='slide', já cobre esse caso sozinho).
   Sem pitch-shift (playbackRate=1 sempre — é ruído de atrito, não nota
   afinada), tocado por cima/junto da nota que já está soando. */
export function dispararSlideSfx(ctx, destino, instrumento, cordaNome, when) {
  const bancos = buffersTecnica[instrumento];
  const buf = bancos && bancos.slideSfx.get(cordaNome);
  if (!buf) return false;
  const src = ctx.createBufferSource();
  const g = ctx.createGain();
  g.gain.value = 0.55;   /* SFX é um tempero por cima da nota, não deve dominar a mixagem */
  src.connect(g); g.connect(destino);
  src.start(when);
  const registro = { src, gain: g, extras: [] };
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
