/* ================= Importador de Guitar Pro (.gp / GP7) =================
   Versão BÁSICA (1ª rodada): nota certa (corda+casa) e ritmo certo
   (start/dur em ticks) — técnicas (bend/slide/PM/ligado/tapping/ghost)
   e a MARCAÇÃO de tuplet ficam de fora por enquanto (a DURAÇÃO do
   tuplet é aplicada, den/num, senão o ritmo desandaria da primeira
   tercina em diante — prioridade declarada é o ritmo). Só GP7 (.gp =
   zip com Content/score.gpif, XML "GPIF"); .gp3/4/5/.gpx são binários,
   fora de escopo. Uma voz por compasso (a primeira válida).

   Estrutura real confirmada no fixture scripts/gp-import/fixtures/
   One.gp (GPIF 7.0): tudo flat por IDs — MasterBars (um por compasso,
   <Time> + <Bars> com um bar-id POR FAIXA) → Bar (<Voices>, -1 =
   vazia) → Voice (<Beats> em ordem) → Beat (<Rhythm ref> + <Notes>;
   SEM <Notes> = pausa) → Note (String 0-based DA MAIS GRAVE — validado
   contra o campo Midi; app usa o inverso, aguda→grave) + tabela
   <Rhythms> (NoteValue + AugmentationDot + PrimaryTuplet). Afinação da
   faixa: Staff > Property[name=Tuning] > Pitches, MIDI grave→aguda.
   BPM: MasterTrack > Automations > Tempo, "104 2" = 104 BPM. */

import { unzipSync, strFromU8 } from 'fflate';
import { TPB, STRINGS } from './modelo.js';
import { estado } from './estado.js';
import { carregarExerciciosAvulsos, salvarExerciciosAvulsos } from './storage.js';

const TICKS_POR_VALOR = {
  Whole: TPB * 4, Half: TPB * 2, Quarter: TPB, Eighth: TPB / 2,
  '16th': TPB / 4, '32nd': TPB / 8, '64th': TPB / 16
};

/* Tipo de faixa do GPIF → instrumento do app (null = sem opinião). */
const TIPO_PRA_INSTRUMENTO = {
  electricBass: 'baixo', bassGuitar: 'baixo',
  electricGuitar: 'guitarra',
  steelGuitar: 'violao', nylonGuitar: 'violao', acousticGuitar: 'violao'
};

/* Extrai e parseia o score.gpif de um ArrayBuffer .gp. Lança erro
   legível se não for um GP7 válido. */
export function abrirGp(arrayBuffer) {
  let arquivos;
  try {
    arquivos = unzipSync(new Uint8Array(arrayBuffer));
  } catch (e) {
    throw new Error('Arquivo não é um .gp do Guitar Pro 7 (não é um zip válido). Formatos .gp3/.gp4/.gp5/.gpx não são suportados.');
  }
  const gpif = arquivos['Content/score.gpif'];
  if (!gpif) throw new Error('Zip sem Content/score.gpif — não é um arquivo Guitar Pro 7 (.gp).');
  const doc = new DOMParser().parseFromString(strFromU8(gpif), 'text/xml');
  if (doc.querySelector('parsererror')) throw new Error('score.gpif com XML inválido.');
  return doc;
}

/* Lista as faixas: [{ id, nome, tipo, pitches[] (grave→aguda) }]. */
export function listarFaixas(doc) {
  return Array.from(doc.querySelectorAll('Tracks > Track')).map(tr => {
    const pitchesEl = tr.querySelector('Staff Property[name="Tuning"] Pitches');
    return {
      id: parseInt(tr.getAttribute('id')),
      nome: (tr.querySelector('Name') || {}).textContent || `Faixa ${tr.getAttribute('id')}`,
      tipo: (tr.querySelector('InstrumentSet > Type') || {}).textContent || '',
      pitches: pitchesEl ? pitchesEl.textContent.trim().split(/\s+/).map(Number) : []
    };
  });
}

/* BPM da primeira automação de Tempo ("104 2" → 104). */
function bpmDoArquivo(doc) {
  for (const a of doc.querySelectorAll('MasterTrack Automation')) {
    if ((a.querySelector('Type') || {}).textContent === 'Tempo') {
      const v = parseFloat(((a.querySelector('Value') || {}).textContent || '').split(/\s+/)[0]);
      if (v > 0) return Math.round(v);
    }
  }
  return 80;
}

/* Duração em ticks de um <Rhythm>: NoteValue × pontos × tuplet
   (den/num — só a DURAÇÃO; a marcação de tuplet fica fora nesta fase). */
function ticksDoRhythm(rhythmEl) {
  const valor = (rhythmEl.querySelector('NoteValue') || {}).textContent;
  let ticks = TICKS_POR_VALOR[valor] || TPB;
  const dot = rhythmEl.querySelector('AugmentationDot');
  const nDots = dot ? parseInt(dot.getAttribute('count') || '1') : 0;
  if (nDots === 1) ticks *= 1.5;
  else if (nDots >= 2) ticks *= 1.75;
  const tuplet = rhythmEl.querySelector('PrimaryTuplet');
  if (tuplet) ticks = ticks * parseInt(tuplet.getAttribute('den')) / parseInt(tuplet.getAttribute('num'));
  return Math.round(ticks);
}

/* Converte UMA faixa em { events, compassos, bpm } no formato do app.
   Ordem de corda: GPIF conta 0 = MAIS GRAVE; o app (STRINGS) conta 0 =
   mais aguda → appString = nCordas-1-gpString. Validação por nota via
   o campo Midi do arquivo (pitches[gpString]+fret === midi) — nota
   inconsistente é pulada, nunca importada errada. Tie destination
   ESTENDE a nota anterior igual (corda+casa) em vez de re-atacar.
   Pausa (Beat sem Notes) só avança o cursor (silêncio implícito). */
export function converterFaixa(doc, trackId) {
  const porId = seletor => {
    const m = new Map();
    doc.querySelectorAll(seletor).forEach(el => m.set(el.getAttribute('id'), el));
    return m;
  };
  const bars = porId('Bars > Bar');
  const voices = porId('Voices > Voice');
  const beats = porId('Beats > Beat');
  const notes = porId('Notes > Note');
  const rhythms = porId('Rhythms > Rhythm');
  const faixa = listarFaixas(doc).find(f => f.id === trackId);
  const nCordas = faixa.pitches.length;

  const events = [];
  const compassos = [];
  let inicioCompasso = 0;
  let ultimaFormula = null;

  Array.from(doc.querySelectorAll('MasterBars > MasterBar')).forEach((mb, idxCompasso) => {
    const [num, den] = ((mb.querySelector('Time') || {}).textContent || '4/4').split('/').map(Number);
    if (!ultimaFormula || ultimaFormula.num !== num || ultimaFormula.den !== den) {
      compassos.push({ atCompasso: idxCompasso, num, den });
      ultimaFormula = { num, den };
    }
    const ticksCompasso = Math.round(num * (TPB * 4 / den));

    const barIds = (mb.querySelector('Bars') || {}).textContent.trim().split(/\s+/);
    const bar = bars.get(barIds[trackId]);
    if (bar) {
      /* primeira voz válida (≥0) — múltiplas vozes: só a principal */
      const voiceId = ((bar.querySelector('Voices') || {}).textContent || '').trim().split(/\s+/).find(v => v !== '-1');
      const voice = voiceId != null ? voices.get(voiceId) : null;
      const beatIds = voice ? ((voice.querySelector('Beats') || {}).textContent || '').trim().split(/\s+/).filter(Boolean) : [];
      let cursor = inicioCompasso;
      beatIds.forEach(bid => {
        const beat = beats.get(bid);
        if (!beat) return;
        const rhythm = rhythms.get(beat.querySelector('Rhythm').getAttribute('ref'));
        const dur = ticksDoRhythm(rhythm);
        const notesEl = beat.querySelector('Notes');
        if (notesEl) {
          notesEl.textContent.trim().split(/\s+/).forEach(nid => {
            const note = notes.get(nid);
            if (!note) return;
            const gpString = parseInt((note.querySelector('Property[name="String"] String') || {}).textContent);
            const fret = parseInt((note.querySelector('Property[name="Fret"] Fret') || {}).textContent);
            if (!Number.isInteger(gpString) || !Number.isInteger(fret)) return;
            /* validação de convenção: pitches é grave→aguda e String é
               0-based da grave — o Midi do arquivo confere isso por nota */
            const midiDeclarado = parseInt((note.querySelector('Property[name="Midi"] Number') || {}).textContent);
            if (Number.isInteger(midiDeclarado) && faixa.pitches[gpString] + fret !== midiDeclarado) return;
            const appString = nCordas - 1 - gpString;
            const tie = note.querySelector('Tie');
            if (tie && tie.getAttribute('destination') === 'true') {
              /* continuação de nota ligada (tie): estende a anterior igual */
              const anterior = events.filter(e => e.string === appString && e.fret === fret && e.start + e.dur === cursor).pop();
              if (anterior) { anterior.dur += dur; return; }
            }
            events.push({ string: appString, fret, start: cursor, dur, rest: false, lh: '', rh: '', tec: '', art: '', ghost: false });
          });
        }
        cursor += dur;   /* pausa (sem Notes) só avança — silêncio implícito */
      });
    }
    inicioCompasso += ticksCompasso;   /* posição nominal do próximo compasso (nunca a soma das durs, que pode divergir por arredondamento) */
  });

  return { events, compassos, bpm: bpmDoArquivo(doc) };
}

/* Cria o Exercício AVULSO importado na Biblioteca (mesmo shape/lugar de
   um exercício salvo no Estúdio sem vínculo de aula — ver
   salvarExercicioAvulso em biblioteca.js/comentário de shape em
   storage.js) e devolve o objeto. Campo `instrumento` herda do ativo,
   convenção de toda a sessão. */
export function criarExercicioImportado(nome, convertido) {
  const exercicio = {
    id: Date.now(),
    tipo: 'exercicio',
    name: nome,
    bpm: convertido.bpm,
    compassos: convertido.compassos.length ? convertido.compassos : [{ atCompasso: 0, num: 4, den: 4 }],
    anacrusia: 0,
    sig: (convertido.compassos[0] || { num: 4 }).num,
    tpb: TPB,
    events: convertido.events,
    instrumento: estado.instrumentoAtivo || 'baixo',
    tonalidade: ''
  };
  salvarExerciciosAvulsos(carregarExerciciosAvulsos().concat(exercicio));
  return exercicio;
}

/* Validações da faixa escolhida contra o instrumento ativo:
   - nº de cordas diferente = BLOQUEIA (string/fret virariam posições
     inexistentes no braço — dado inválido, nunca importar);
   - tipo de instrumento divergente (ex.: faixa electricGuitar com
     Baixo ativo) = aviso com confirmação (o professor pode saber o que
     está fazendo — ex.: faixa de violão importada na guitarra). */
export function validarFaixa(faixa) {
  if (faixa.pitches.length !== STRINGS.length) {
    return { bloqueia: true, msg: `A faixa "${faixa.nome}" tem ${faixa.pitches.length} cordas — o instrumento ativo tem ${STRINGS.length}. Troque de instrumento pra importar essa faixa.` };
  }
  const sugerido = TIPO_PRA_INSTRUMENTO[faixa.tipo] || null;
  const ativo = estado.instrumentoAtivo || 'baixo';
  if (sugerido && sugerido !== ativo) {
    return { bloqueia: false, msg: `A faixa "${faixa.nome}" parece ser de ${sugerido} (${faixa.tipo}), mas o instrumento ativo é ${ativo}. Importar mesmo assim?` };
  }
  return null;
}
