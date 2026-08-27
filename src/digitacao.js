/* ================= Digitação (mãos) =================
   Destaque dos dedos nos diagramas SVG e edição da nota selecionada:
   lh (dedo mão esquerda '0'-'4'), rh (dedo/palhetada da mão direita),
   tec (técnica de ataque S/Pop/PM — independente de rh, ver
   setTecnicaAtaque), art (articulação da mão esquerda) e ghost (nota
   abafada). */

import { $ } from './dom.js';
import { STRINGS, noteName } from './modelo.js';
import { estado, emModoAluno } from './estado.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';
import { previewSound } from './audio.js';

/* Mapa dedo -> id do marcador flutuante na foto da mão. */
const FINGER_MAP = {
  lh: { '1': 'lh1', '2': 'lh2', '3': 'lh3', '4': 'lh4' },
  rh: { 'P': 'rhP', 'I': 'rhI', 'M': 'rhM', 'A': 'rhA' }
};

/* Acende o marcador do dedo correspondente (borda/brilho neon) sobre a
   foto da mão. A foto em si permanece inalterada. */
export function highlightFingers(lh, rh) {
  document.querySelectorAll('.marcador.on').forEach(x => x.classList.remove('on'));
  const mark = id => { const el = $(id); if (el) el.classList.add('on'); };
  if (lh && FINGER_MAP.lh[lh]) mark(FINGER_MAP.lh[lh]);
  if (rh && FINGER_MAP.rh[rh]) mark(FINGER_MAP.rh[rh]);
}

/* Define (ou remove, clicando de novo) uma propriedade da nota
   selecionada (lh, rh, tec ou art — todos campos de valor único). */
export function setFinger(kind, val) {
  if (emModoAluno() || estado.selectedEv === null) return;
  const e = estado.events[estado.selectedEv];
  if (!e || e.rest) return;
  snapshot();
  e[kind] = (e[kind] === val) ? '' : val;   /* clicar de novo remove */
  renderTimeline();
}

/* Técnica de ataque da mão direita (Slap/Pop/Palm Mute) — campo tec,
   independente de rh. Ao ATIVAR (nunca ao desativar), se a nota ainda
   não tem dedo da mão direita atribuído, sugere um padrão sensato
   (Slap = polegar, Pop = indicador), que o professor pode trocar
   depois na própria botoeira "Mão direita" sem afetar a técnica. */
export function setTecnicaAtaque(val) {
  if (emModoAluno() || estado.selectedEv === null) return;
  const e = estado.events[estado.selectedEv];
  if (!e || e.rest) return;
  snapshot();
  const ligando = e.tec !== val;
  e.tec = ligando ? val : '';
  if (ligando && !e.rh) {
    if (val === 'S') e.rh = 'P';
    else if (val === 'Pop') e.rh = 'I';
  }
  renderTimeline();
  /* feedback imediato: professor ouve o timbre da técnica ao aplicá-la */
  if (!estado.playing) previewSound(e.string, e.fret, { ghost: e.ghost, tec: e.tec });
}

/* Articulação da mão esquerda (slide/ligado/vibrato/bend). */
export function setArticulacao(val) {
  setFinger('art', val);
}

/* Marca/desmarca a nota selecionada como ghost note (abafada). */
export function toggleGhost() {
  if (emModoAluno() || estado.selectedEv === null) return;
  const e = estado.events[estado.selectedEv];
  if (!e || e.rest) return;
  snapshot();
  e.ghost = !e.ghost;
  renderTimeline();
  if (!estado.playing) previewSound(e.string, e.fret, { ghost: e.ghost, tec: e.tec });
}

/* Sincroniza o painel de digitação com a nota selecionada. No Modo
   Aluno o painel nunca fica "desabilitado" (opacidade reduzida): vira
   glossário sempre legível, aceso por highlightGlossario() a cada
   clique na TAB ou nota tocando (ver linhaDoTempo.js/player.js).
   MODO "APLICAR À SELEÇÃO" (2+ notas em estado.selectedRange — ticket
   da edição em massa pela Digitação): o painel fica DESTRAVADO (sem
   .dis, que tem pointer-events:none e bloquearia os cliques), o hint
   avisa que os controles valem pra todas, e cada botão acende .on só
   quando TODAS as notas selecionadas compartilham aquele valor (senão
   apagado — o clique então aplica a todas, ver aplicarDigitacaoEmMassa
   e irmãs em edicao.js, delegadas pelo wiring em controles.js; este
   arquivo continua só single-note nas funções de edição acima). */
export function updateFingerUI() {
  const massa = !emModoAluno() && !!(estado.selectedRange && estado.selectedRange.length >= 2);
  const notasMassa = massa
    ? estado.selectedRange.map(i => estado.events[i]).filter(ev => ev && !ev.rest)
    : [];
  const todasTem = pred => notasMassa.length > 0 && notasMassa.every(pred);
  const e = estado.selectedEv !== null ? estado.events[estado.selectedEv] : null;
  const active = !!(e && !e.rest);
  $('perNote').classList.toggle('dis', !active && !massa && !emModoAluno());
  document.querySelectorAll('.fbtn[data-lh]').forEach(b => b.classList.toggle('on',
    massa ? todasTem(ev => ev.lh === b.dataset.lh) : (active && e.lh === b.dataset.lh)));
  document.querySelectorAll('.fbtn[data-rh]').forEach(b => b.classList.toggle('on',
    massa ? todasTem(ev => ev.rh === b.dataset.rh) : (active && e.rh === b.dataset.rh)));
  document.querySelectorAll('.fbtn[data-tec]').forEach(b => b.classList.toggle('on',
    massa ? todasTem(ev => ev.tec === b.dataset.tec) : (active && e.tec === b.dataset.tec)));
  document.querySelectorAll('.fbtn[data-art]').forEach(b => b.classList.toggle('on',
    massa ? todasTem(ev => ev.art === b.dataset.art) : (active && e.art === b.dataset.art)));
  const gb = $('ghostBtn'); if (gb) gb.classList.toggle('on',
    massa ? todasTem(ev => !!ev.ghost) : (active && !!e.ghost));
  $('fingerHint').textContent = massa
    ? `editando ${notasMassa.length} nota${notasMassa.length === 1 ? '' : 's'} selecionada${notasMassa.length === 1 ? '' : 's'} — dedos, técnica, articulação e ghost aplicam a TODAS de uma vez`
    : active
      ? `editando a nota ${noteName(e.string, e.fret)} (${STRINGS[e.string].name} · casa ${e.fret}) — dedos, articulação, mão direita e ghost · ← → percorre a sequência`
      : (emModoAluno()
          ? 'clique num bloco da linha do tempo (TAB) para ver a digitação daquela nota'
          : 'selecione um bloco na linha do tempo para definir os dedos daquela nota');
  if (!estado.playing) highlightFingers(active ? e.lh : '', active ? e.rh : '');
}

/* Modo Aluno: o quadro de digitação vira glossário técnico — ao clicar
   num bloco da TAB ou durante o playback, acende os botões de
   dedos/técnica da nota exata (sem entrar no fluxo de edição, que
   continua exclusivo do Modo Professor via updateFingerUI/estado.
   selectedEv). e=null limpa tudo (nota-descanso ou nada tocando). */
export function highlightGlossario(e) {
  const ativo = !!(e && !e.rest);
  document.querySelectorAll('.fbtn[data-lh]').forEach(b => b.classList.toggle('on', ativo && e.lh === b.dataset.lh));
  document.querySelectorAll('.fbtn[data-rh]').forEach(b => b.classList.toggle('on', ativo && e.rh === b.dataset.rh));
  document.querySelectorAll('.fbtn[data-tec]').forEach(b => b.classList.toggle('on', ativo && e.tec === b.dataset.tec));
  document.querySelectorAll('.fbtn[data-art]').forEach(b => b.classList.toggle('on', ativo && e.art === b.dataset.art));
  const gb = $('ghostBtn'); if (gb) gb.classList.toggle('on', ativo && !!e.ghost);
}

/* Alterna I–M na sequência inteira (mão direita), com sweep picking nas
   trocas de corda AGUDA → GRAVE (índice crescente em STRINGS — ver
   modelo.js, ordenado da mais aguda pra mais grave: G,D,A,E): a nota que
   abre a corda mais grave repete o dedo da última nota da corda
   anterior, em vez de alternar — é o "arraste" natural do sweep. A
   alternância retoma normal a partir do dedo repetido. Trocas na direção
   inversa (grave → aguda) e notas na mesma corda seguem I-M rígido. */
export function alternateIM() {
  if (emModoAluno()) return;
  const notes = estado.events.filter(e => !e.rest).sort((a, b) => a.start - b.start);
  if (!notes.length) return;
  snapshot();
  let dedo = 'I';
  notes[0].rh = dedo;
  for (let i = 1; i < notes.length; i++) {
    const trocaParaCordaMaisGrave = notes[i].string > notes[i - 1].string;
    if (!trocaParaCordaMaisGrave) dedo = (dedo === 'I') ? 'M' : 'I';
    notes[i].rh = dedo;
  }
  renderTimeline();
}

/* Limpa toda a digitação, articulações e ghosts das notas. */
export function clearFingering() {
  if (emModoAluno() || !estado.events.some(e => e.lh || e.rh || e.tec || e.art || e.ghost)) return;
  snapshot();
  estado.events.forEach(e => { if (!e.rest) { e.lh = ''; e.rh = ''; e.tec = ''; e.art = ''; e.ghost = false; } });
  renderTimeline();
}
