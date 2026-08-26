/* ================= Biblioteca de shapes de acorde =================
   Camada de DADOS/LÓGICA só — sem UI ainda (o chip/painel visual fica
   pra quando o fork de Estúdio/Prática por instrumento for desenhado).
   Compartilhada entre Violão e Guitarra (mesma afinação padrão — ver
   instrumentos.js). Ordem de corda em todo array de 6 posições aqui
   é [E-aguda, B, G, D, A, E-grave] — mesma convenção de STRINGS
   (mais aguda → mais grave). 'x' = corda abafada/não tocada (nunca
   vira evento).

   Duas fontes de shape, nessa ordem de prioridade:
   1. ACORDES_ABERTOS — posição fixa (não desliza), só existe pros
      tons/qualidades realmente tocados em posição aberta na prática.
   2. SHAPES_PESTANA — molde com pestana que desliza pela casa (shape
      de E ou de A), cobre os 12 tons de cada qualidade suportada com
      só 2 templates. offsets são relativos ao traste da pestana
      (fret 0 do template); fretReal = fretBarra + offset ('mute' não
      soma nada, nunca vira evento).

   resolverAcorde() escolhe automaticamente: usa o aberto se existir
   pra aquele tom+qualidade exatos; senão cai pro shape de pestana MAIS
   PRÓXIMO (menor casa de pestana entre E e A) — nem toda qualidade tem
   shape de pestana (sus2/sus4 só existem em posição aberta, pros 12
   tons que não têm nem aberto nem pestana pra essa qualidade,
   resolverAcorde devolve null). */

import { NOTE_NAMES, STRINGS, MAX_FRET } from './modelo.js';
import { placeChord } from './edicao.js';

const ACORDES_ABERTOS = {
  'C':      [0, 1, 0, 2, 3, 'x'],
  'G':      [3, 0, 0, 0, 2, 3],
  'D':      [2, 3, 2, 0, 'x', 'x'],
  'A':      [0, 2, 2, 2, 0, 'x'],
  'E':      [0, 0, 1, 2, 2, 0],
  'Am':     [0, 1, 2, 2, 0, 'x'],
  'Em':     [0, 0, 0, 2, 2, 0],
  'Dm':     [1, 3, 2, 0, 'x', 'x'],
  'C7':     [0, 1, 3, 2, 3, 'x'],
  'G7':     [1, 0, 0, 0, 2, 3],
  'D7':     [2, 1, 2, 0, 'x', 'x'],
  'A7':     [0, 2, 0, 2, 0, 'x'],
  'E7':     [0, 0, 1, 0, 2, 0],
  'Am7':    [0, 1, 0, 2, 0, 'x'],
  'Em7':    [0, 0, 0, 0, 2, 0],
  'Dm7':    [1, 1, 2, 0, 'x', 'x'],
  'Cmaj7':  [0, 0, 0, 2, 3, 'x'],
  'Gmaj7':  [2, 0, 0, 0, 2, 3],
  'Fmaj7':  [0, 1, 2, 3, 'x', 'x'],   /* variante aberta, sem pestana */
  'Dsus2':  [0, 3, 2, 0, 'x', 'x'],
  'Dsus4':  [3, 3, 2, 0, 'x', 'x'],
  'Asus2':  [0, 0, 2, 2, 0, 'x'],
  'Asus4':  [0, 3, 2, 2, 0, 'x'],
  'Esus4':  [0, 0, 2, 2, 2, 0]
};

const SHAPES_PESTANA = {
  /* baseado no shape aberto de E — pestana na mão, resto dos dedos no formato de E */
  'E-maior': { offsets: [0, 0, 1, 2, 2, 0] },
  'E-menor': { offsets: [0, 0, 0, 2, 2, 0] },
  'E-dom7':  { offsets: [0, 0, 1, 0, 2, 0] },
  'E-maj7':  { offsets: [0, 0, 1, 1, 2, 0] },
  'E-m7':    { offsets: [0, 0, 0, 0, 2, 0] },

  /* baseado no shape aberto de A — pestana na mão, corda E-grave abafada */
  'A-maior': { offsets: [0, 2, 2, 2, 0, 'mute'] },
  'A-menor': { offsets: [0, 1, 2, 2, 0, 'mute'] },
  'A-dom7':  { offsets: [0, 2, 0, 2, 0, 'mute'] },
  'A-maj7':  { offsets: [0, 2, 1, 2, 0, 'mute'] },
  'A-m7':    { offsets: [0, 1, 0, 2, 0, 'mute'] }
};

/* Sufixo do nome do acorde por qualidade — usado tanto pra montar a
   chave de ACORDES_ABERTOS quanto pro nome de exibição. Só essas 7
   qualidades são suportadas (as mesmas que SHAPES_PESTANA cobre, mais
   sus2/sus4 que ficam só em posição aberta — ver comentário do topo). */
const SUFIXO_QUALIDADE = {
  maior: '', menor: 'm', dom7: '7', maj7: 'maj7', m7: 'm7', sus2: 'sus2', sus4: 'sus4'
};

/* Casa da pestana pro shape de E, dada a tônica (classe de altura
   0-11, mesmo índice de NOTE_NAMES) — referência: E maior = casa 0.
   Reaproveita a aritmética cromática que já existe em modelo.js
   (NOTE_NAMES), sem precisar de tabela nova. */
export function casaDaPestanaShapeE(tonicaPc) {
  const E_PC = 4; // classe de altura de Mi
  return (tonicaPc - E_PC + 12) % 12;
}

/* Mesma lógica pro shape de A (referência: A maior = casa 0). */
export function casaDaPestanaShapeA(tonicaPc) {
  const A_PC = 9; // classe de altura de Lá
  return (tonicaPc - A_PC + 12) % 12;
}

/* Resolve tônica (classe de altura 0-11) + qualidade em um shape real
   de 6 cordas — { nome, cordas: [fret|'x', ...6], origem, casaBarra? }.
   `cordas` já vem em fret ABSOLUTO (offset de pestana já somado, se
   for shape de pestana) — pronto pra virar evento sem mais cálculo.
   null se a qualidade não é suportada, ou se não existe shape (aberto
   nem de pestana) pra aquele tom+qualidade específicos (só acontece
   com sus2/sus4 fora dos 4 tons que têm posição aberta — ver
   comentário do topo). */
export function resolverAcorde(tonicaPc, qualidade) {
  const pc = ((tonicaPc % 12) + 12) % 12;
  const sufixo = SUFIXO_QUALIDADE[qualidade];
  if (sufixo === undefined) return null;
  const nome = NOTE_NAMES[pc] + sufixo;

  const aberto = ACORDES_ABERTOS[nome];
  if (aberto) return { nome, cordas: aberto.slice(), origem: 'aberto' };

  const shapeE = SHAPES_PESTANA['E-' + qualidade];
  const shapeA = SHAPES_PESTANA['A-' + qualidade];
  if (!shapeE && !shapeA) return null;

  const casaE = shapeE ? casaDaPestanaShapeE(pc) : Infinity;
  const casaA = shapeA ? casaDaPestanaShapeA(pc) : Infinity;
  const usarA = casaA < casaE;   /* shape mais próximo do traste 0 = mais confortável de tocar */
  const shape = usarA ? shapeA : shapeE;
  const casaBarra = usarA ? casaA : casaE;
  const cordas = shape.offsets.map(o => o === 'mute' ? 'x' : casaBarra + o);

  return { nome, cordas, origem: usarA ? 'pestana-A' : 'pestana-E', casaBarra };
}

/* Qualidades suportadas (chave usada por resolverAcorde + rótulo pro
   seletor de UI) — mesma lista/ordem de SUFIXO_QUALIDADE acima. */
export const QUALIDADES = [
  { key: 'maior', label: 'Maior' },
  { key: 'menor', label: 'Menor' },
  { key: 'dom7',  label: 'Dominante 7' },
  { key: 'maj7',  label: 'Maj7' },
  { key: 'm7',    label: 'm7' },
  { key: 'sus2',  label: 'sus2' },
  { key: 'sus4',  label: 'sus4' }
];

/* Quais qualidades têm shape de verdade (aberto ou pestana) pra essa
   tônica — maior/menor/dom7/maj7/m7 sempre resolvem (pestana de E ou A
   cobre os 12 tons); sus2/sus4 só nos tons com posição aberta (ver
   comentário do topo). Reaproveita resolverAcorde como única fonte de
   verdade de "existe shape" — sem duplicar a regra aqui. */
export function qualidadesDisponiveis(tonicaPc) {
  return QUALIDADES.filter(q => resolverAcorde(tonicaPc, q.key) !== null);
}

/* ---- "Acordes" do BAIXO: double-stops (2 notas simultâneas) ----
   Baixo não tem acorde aberto tradicional — shapes MÓVEIS calculados
   por fórmula (afinação em quartas justas: 5 semitons entre cordas
   vizinhas). cordaOffset = quantas posições em direção à corda mais
   AGUDA (índice MENOR em STRINGS) a 2ª nota fica; fretOffset soma na
   casa da tônica. Válido só se sobrar corda acima da tônica
   (cordaTônica − cordaOffset >= 0): no baixo de 4 cordas, 5ª/3ª cabem
   com tônica em D/A/E (nunca na G) e oitava só em A/E — a resolução
   abaixo escolhe a corda mais GRAVE possível, então isso vira
   automático. Preparado pra 5+ cordas (nunca chumbado em 4). */
const DOUBLE_STOPS_BAIXO = {
  '5':      { cordaOffset: 1, fretOffset: 2 },   /* 5ª justa, corda vizinha mais aguda */
  'oitava': { cordaOffset: 2, fretOffset: 2 },   /* oitava, pulando uma corda */
  '3M':     { cordaOffset: 1, fretOffset: -1 },  /* 3ª maior, corda vizinha */
  '3m':     { cordaOffset: 1, fretOffset: -2 }   /* 3ª menor, corda vizinha */
};

export const QUALIDADES_BAIXO = [
  { key: '5',      label: '5ª' },
  { key: 'oitava', label: 'Oitava' },
  { key: '3M',     label: '3ª Maior' },
  { key: '3m',     label: '3ª menor' }
];

/* Resolve tônica (classe de altura) + tipo num double-stop real —
   { nome, notas:[{string,fret}x2], cordas } (cordas = array de
   STRINGS.length pro diagrama, null nas cordas não tocadas — double-
   stop não é rasgueado, corda de fora fica em branco, sem 'x').
   Percorre da corda mais GRAVE pra mais aguda buscando a 1ª posição
   válida (corda de sobra + casas dentro de 0..MAX_FRET; fretOffset
   negativo com tônica na casa 0 sobe uma oitava, +12). null = tipo
   desconhecido ou nenhuma posição tocável (o seletor de qualidade já
   filtra por isto — ver popularQualidadesAcorde em controles.js). */
export function resolverDoubleStopBaixo(tonicaPc, tipo) {
  const ds = DOUBLE_STOPS_BAIXO[tipo];
  if (!ds) return null;
  const pc = ((tonicaPc % 12) + 12) % 12;
  for (let s = STRINGS.length - 1; s - ds.cordaOffset >= 0; s--) {
    let fret = (pc - (STRINGS[s].open % 12) + 12) % 12;
    if (fret + ds.fretOffset < 0) fret += 12;
    const fret2 = fret + ds.fretOffset;
    if (fret > MAX_FRET || fret2 > MAX_FRET) continue;
    const cordas = new Array(STRINGS.length).fill(null);
    cordas[s] = fret;
    cordas[s - ds.cordaOffset] = fret2;
    const rotulo = (QUALIDADES_BAIXO.find(q => q.key === tipo) || {}).label || tipo;
    return { nome: `${NOTE_NAMES[pc]} ${rotulo}`, notas: [{ string: s, fret }, { string: s - ds.cordaOffset, fret: fret2 }], cordas };
  }
  return null;
}

/* ---- Diagrama de acorde (SVG) — gerador PURO compartilhado ----
   Extraído do renderDiagramaAcorde de controles.js (que agora só
   escreve o retorno daqui no #acordeDiagrama) pra faixa de acordes da
   Prática (acordesFaixa.js) usar o MESMO desenho em miniatura, sem
   duplicar código. cordas[] na convenção de resolverAcorde/
   resolverDoubleStopBaixo: [mais aguda → mais grave], número = casa
   (0 = corda solta, bolinha vazada), 'x' = abafada, null = corda de
   fora (double-stop — fica em branco). Grave à esquerda/aguda à
   direita (leitura de cifra); ancora na pestana quando há corda solta
   ou o acorde cabe até a casa 4, senão desliza a janela e mostra o
   número da casa inicial (convenção de diagrama impresso). `escala`
   multiplica TODAS as medidas (1 = os 100×110 de sempre do painel
   Harmonia; a faixa usa ~0.5). Devolve { markup, w, h } — markup é o
   innerHTML do <svg>; null se cordas for null.
   opts:
   - casaBarra: shape de pestana (resolverAcorde) — desenha a barra
     horizontal cobrindo as cordas soantes naquela casa (convenção de
     cifra impressa) e omite as bolinhas individuais dessa casa (a
     barra já as representa).
   - capo: capotraste do exercício (>0) — rótulo "Capo N" no canto
     superior esquerdo; as posições já são relativas ao capo por
     construção (frets do app são capo-relativos, ver modelo.js). */
export function svgDiagramaAcorde(cordas, escala = 1, opts = {}) {
  if (!cordas) return null;
  const k = escala;
  const nCordas = cordas.length;
  /* com capo, uma banda extra no topo abriga o rótulo "Capo N" sem
     colidir com os x/bolinhas abertas que vivem acima da grade */
  const extraCapo = opts.capo > 0 ? 12 : 0;
  const W = 100 * k, H = (110 + extraCapo) * k;
  const marginSide = 14 * k, marginTop = (16 + extraCapo) * k, marginBottom = 2 * k;
  const gridW = W - marginSide * 2;
  const stringGap = gridW / (nCordas - 1);

  const frets = cordas.filter(c => typeof c === 'number');
  const maxFret = frets.length ? Math.max(...frets) : 0;
  const fretados = frets.filter(f => f > 0);
  const minFretado = fretados.length ? Math.min(...fretados) : 0;
  const temAberta = cordas.some(c => c === 0);
  const anchorNut = temAberta || maxFret <= 4;
  const fretStart = anchorNut ? 0 : minFretado;
  const rows = anchorNut ? Math.max(4, maxFret) : Math.max(4, maxFret - fretStart + 1);

  const gridH = H - marginTop - marginBottom;
  const rowH = gridH / rows;
  const stringX = col => marginSide + col * stringGap;
  const fretY = row => marginTop + row * rowH;

  const svgParts = [];
  for (let col = 0; col < nCordas; col++) {
    const x = stringX(col);
    svgParts.push(`<line x1="${x}" y1="${marginTop}" x2="${x}" y2="${marginTop + rows * rowH}" stroke="var(--muted)" stroke-width="1"/>`);
  }
  for (let r = 0; r <= rows; r++) {
    const y = fretY(r);
    const pestana = anchorNut && r === 0;
    svgParts.push(`<line x1="${marginSide}" y1="${y}" x2="${marginSide + gridW}" y2="${y}" stroke="var(--text)" stroke-width="${pestana ? 3 * k : 1}"/>`);
  }
  if (!anchorNut) {
    svgParts.push(`<text x="${marginSide - 6 * k}" y="${fretY(0) + rowH * 0.65}" font-size="${9 * k}" fill="var(--muted)" text-anchor="end">${fretStart}</text>`);
  }
  /* Barra de pestana (shape de pestana, opts.casaBarra): retângulo
     horizontal cobrindo da corda soante mais grave à mais aguda na casa
     da barra — as bolinhas individuais dessa casa são omitidas abaixo. */
  const casaBarra = opts.casaBarra || 0;
  if (casaBarra > 0) {
    const colunas = cordas
      .map((casa, i) => (casa !== 'x' && casa != null) ? (nCordas - 1) - i : null)
      .filter(c => c !== null);
    if (colunas.length >= 2) {
      const rowB = anchorNut ? casaBarra : (casaBarra - fretStart + 1);
      const yB = fretY(rowB - 1) + rowH / 2;
      const xMin = stringX(Math.min(...colunas)), xMax = stringX(Math.max(...colunas));
      const alt = 8 * k;
      svgParts.push(`<rect x="${xMin - 4 * k}" y="${yB - alt / 2}" width="${xMax - xMin + 8 * k}" height="${alt}" rx="${alt / 2}" fill="var(--accent-2)"/>`);
    }
  }
  cordas.forEach((casa, stringIdx) => {
    if (casa == null) return;   /* corda de fora do double-stop: em branco */
    const col = (nCordas - 1) - stringIdx;   /* grave (índice alto) na esquerda, aguda (índice 0) na direita */
    const x = stringX(col);
    if (casa === 'x') {
      svgParts.push(`<text x="${x}" y="${marginTop - 4 * k}" font-size="${11 * k}" fill="var(--muted)" text-anchor="middle" font-weight="700">x</text>`);
    } else if (casa === 0) {
      svgParts.push(`<circle cx="${x}" cy="${marginTop - 8 * k}" r="${4 * k}" fill="none" stroke="var(--text)" stroke-width="1.4"/>`);
    } else if (casa !== casaBarra) {   /* casa da pestana: a barra acima já representa esses dedos */
      const row = anchorNut ? casa : (casa - fretStart + 1);
      const y = fretY(row - 1) + rowH / 2;
      svgParts.push(`<circle cx="${x}" cy="${y}" r="${5.5 * k}" fill="var(--accent-2)"/>`);
    }
  });
  /* Rótulo "Capo N" na banda extra do topo (ver extraCapo acima) —
     convenção de cifra impressa; fonte com piso fixo pra seguir
     legível na miniatura da faixa. */
  if (opts.capo > 0) {
    svgParts.push(`<text x="1" y="${Math.max(8, 9 * k)}" font-size="${Math.max(7.5, 9 * k)}" fill="#f0a832" font-weight="700">Capo ${opts.capo}</text>`);
  }
  return { markup: svgParts.join(''), w: W, h: H };
}

/* Resolve e escreve no cursor — mesmo placeChord/undo dos acordes de
   Violão/Guitarra (2 notas na mesma batida). */
export function inserirDoubleStopBaixo(tonicaPc, tipo, chord) {
  const resolvido = resolverDoubleStopBaixo(tonicaPc, tipo);
  if (!resolvido) return null;
  placeChord(resolvido.notas, chord);
  return resolvido;
}

/* Resolve o acorde e escreve no cursor (ver placeChord em edicao.js —
   mesmo mecanismo/duração/desfazer da inserção nota-a-nota, só que
   várias cordas na mesma batida). `chord` (Shift) empilha o acorde
   inteiro na mesma batida do último escrito, em vez de avançar o
   cursor — mesma convenção de placeNote. Devolve o acorde resolvido
   (útil pro chamador mostrar feedback: nome, se veio de posição
   aberta ou de pestana e em que casa) ou null se não resolveu. */
export function inserirAcorde(tonicaPc, qualidade, chord) {
  const resolvido = resolverAcorde(tonicaPc, qualidade);
  if (!resolvido) return null;
  const notas = [];
  resolvido.cordas.forEach((casa, string) => {
    if (casa === 'x') return;
    notas.push({ string, fret: casa });
  });
  if (!notas.length) return null;
  placeChord(notas, chord);
  return resolvido;
}
