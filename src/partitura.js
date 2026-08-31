/* ================= Partitura / Tablatura (visual) =================
   Visões "Partitura" e "Tablatura" da Linha do Tempo (estado.tlView):
   desenham o MESMO conteúdo de estado.events como pauta (clave de Fá)
   OU tablatura de N linhas (uma por corda do instrumento ativo),
   alternando com a visão em blocos — pura visualização alternativa
   (ver CLAUDE.md: nunca mexe no motor de áudio nem em estado.events
   além do que renderTimeline() já faz). A exportação PDF/PNG continua
   imprimindo as duas juntas ('ambas'). Compartilha a régua tick->px (TL_LABEL_W/pxPerTick(), já com o
   zoom da timeline aplicado — ver estado.js) com a visão em blocos,
   então o playhead/cursor (filhos diretos de #tlScroll — ver index.html)
   caem no lugar certo nas duas visões sem duplicar lógica.

   construirSvgPartitura() é o núcleo puro do desenho (sem tocar em
   estado.js) — reaproveitado tanto por renderPartitura() (a visão AO
   VIVO no editor) quanto pela exportação em PDF/PNG (ver exportar.js,
   "exatamente como na visualização Tradicional" por construção, já que
   é literalmente a mesma função).

   Simplificações assumidas de propósito (documentadas aqui, não
   escondidas): sem feixes ligando colcheias/semicolcheias em grupo (cada
   nota usa seu próprio glifo unicode cabeça+haste+bandeirola); sem
   claves/acidentes por armadura (toda nota fora da escala natural leva
   sustenido, nunca bemol); sem hastes com direção variável por posição
   (o glifo unicode já vem com a haste fixa); pausas usam sempre o glifo
   da figura mais próxima. Fiel na altura/tempo, simplificada no
   engraving fino. */

import { $ } from './dom.js';
import { STRINGS, PX_PER_TICK, TL_LABEL_W, FIGURAS, rhSimbolo, tecSimbolo } from './modelo.js';
import { estado, tabStringOrder, pxPerTick } from './estado.js';
import { totalTicks, getMedidas, LANE_H, TL_TOP } from './linhaDoTempo.js';

/* ---- Geometria da pauta (clave de Fá) + tab ---- */
const LINE_GAP = 10;                                   /* distância entre linhas da pauta, em escala natural (1x) */
const STAFF_TOP_Y = 50;                                /* linha mais aguda (A3), escala natural */
const STAFF_BOTTOM_Y = STAFF_TOP_Y + 4 * LINE_GAP;      /* linha mais grave (G2) — 5 linhas fixas, pauta não muda com o instrumento */
const TAB_LINE_GAP = 16;                                /* escala natural */

/* Geometria calculada POR CHAMADA, nunca const de módulo: o nº de
   linhas da TAB segue STRINGS.length do instrumento ATIVO na hora do
   desenho (era `3 * TAB_LINE_GAP`, chumbado em 4 cordas e congelado no
   import — em Violão/Guitarra os números das cordas 5/6 flutuavam
   abaixo da última linha, e setInstrumento() não atualizava nada).
   `partes` escolhe o que desenhar: 'pauta' | 'tab' | 'ambas' — visões
   Partitura/Tablatura separadas da Linha do Tempo (ver estado.tlView);
   exportação PDF/PNG continua 'ambas' (partitura impressa completa).
   TAB sozinha sobe pro topo (mesmo Y da pauta) em vez de herdar o vão
   de 115px que existia pra pauta acima dela.

   `escala` (novo — uniformizar altura das 3 visões da Linha do Tempo
   com a Moderna, ticket): multiplica só as distâncias VERTICAIS (altura
   de linha, tamanho de fonte, offsets em Y) — nunca X, que continua
   vindo de TL_LABEL_W/ppt/tick, a MESMA régua horizontal do playhead/
   cursor compartilhado com a visão em blocos (#tl). Escalar X também
   desalinharia o cursor das notas nas visões impressas. Default 1
   (tamanho natural) — usado sempre pela exportação PDF/PNG
   (construirSvgPartituraPaginada, mais abaixo), que nunca escala. */
function geometria(partes, escala = 1) {
  const comPauta = partes !== 'tab';
  const comTab = partes !== 'pauta';
  const lineGap = LINE_GAP * escala;
  const staffTopY = STAFF_TOP_Y * escala;
  const staffBottomY = staffTopY + 4 * lineGap;
  const tabLineGap = TAB_LINE_GAP * escala;
  const tabTop = comPauta ? 165 * escala : staffTopY;
  const tabBottom = tabTop + (STRINGS.length - 1) * tabLineGap;
  return {
    comPauta, comTab, tabTop, tabBottom, escala,
    lineGap, staffTopY, staffBottomY, tabLineGap,
    svgH: (comTab ? tabBottom : staffBottomY) + 34 * escala
  };
}

/* Altura "alvo" pra escalar Partitura/Tablatura até bater com a Moderna
   (mesma fórmula de #tl.style.height em linhaDoTempo.js:109 — LANE_H/
   TL_TOP importados de lá, nunca duplicados aqui como número mágico
   solto, então continua correto se aquela fórmula mudar). */
const alturaAlvoModerna = () => TL_TOP + STRINGS.length * LANE_H + 8;

/* Letra diatônica natural (índice 0=C..6=B) de cada classe de altura
   (0-11) e se ela exige sustenido — sem armadura de clave nesta visão
   simplificada, então toda alteração vira sustenido (nunca bemol),
   convenção comum quando não há campo de tonalidade no exercício. */
const LETRA_POR_PC = [0, 0, 1, 1, 2, 3, 3, 4, 4, 5, 5, 6];
const SUSTENIDO_POR_PC = [false, true, false, true, false, false, true, false, true, false, true, false];
const LETRA_G = 4;   /* índice de 'G' entre C=0..B=6 */

/* Passo diatônico da nota em relação à linha mais grave da pauta
   (G2 = passo 0): cada passo = meia distância entre linhas — é a mesma
   conta de qualquer editor de partitura (7 letras por oitava, a pauta
   de 5 linhas cobre 8 passos entre a linha de baixo e a de cima). */
function passoDiatonico(midi) {
  const pc = ((midi % 12) + 12) % 12;
  const oitava = Math.floor(midi / 12) - 1;
  const absoluto = oitava * 7 + LETRA_POR_PC[pc];
  const absolutoG2 = 2 * 7 + LETRA_G;
  return { passo: absoluto - absolutoG2, sustenido: SUSTENIDO_POR_PC[pc] };
}

const yDoPasso = (geo, passo) => geo.staffBottomY - passo * (geo.lineGap / 2);

/* Linhas suplementares (ledger lines) fora da pauta — uma a cada 2
   passos, começando em ±2 (passo ±1 fica "flutuando" na primeira
   entrelinha fora da pauta, sem linha própria — igual notação real). */
function linhasSuplementares(passo) {
  const out = [];
  if (passo < 0) { const n = Math.floor(-passo / 2); for (let i = 1; i <= n; i++) out.push(-2 * i); }
  else if (passo > 8) { const n = Math.floor((passo - 8) / 2); for (let i = 1; i <= n; i++) out.push(8 + 2 * i); }
  return out;
}

/* Figura rítmica mais próxima (maior duração que caiba em e.dur) — só
   escolhe o glifo de cabeça+haste; o tempo real de reprodução continua
   vindo de e.dur em ticks, o motor de áudio nem sabe que esta visão
   existe. */
const figuraDe = dur => FIGURAS.find(f => f.dur <= dur) || FIGURAS[FIGURAS.length - 1];
const REST_SYMS = { 3840: '𝄻', 1920: '𝄼', 960: '𝄽', 480: '𝄾', 240: '𝄿', 120: '𝅀', 60: '𝅀' };

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

/* Lê os campos de uma nota com tolerância a nomes alternativos (algum
   dado externo/legado usando "casa"/"corda"/"tempo" em vez de
   fret/string/start) e valida os limites — devolve null se a nota não
   der pra desenhar de jeito nenhum (string fora do instrumento, tempo
   não numérico etc.), pra never interromper o desenho das outras notas
   por causa de UM evento malformado. O modelo canônico continua sendo
   { string, fret, start, dur } (ver CLAUDE.md) — isto é só uma rede de
   segurança, não uma segunda fonte de verdade. */
function lerNota(e) {
  if (!e || typeof e !== 'object') return null;
  const string = Number.isInteger(e.string) ? e.string : e.corda;
  const fret = Number.isFinite(e.fret) ? e.fret : e.casa;
  const start = Number.isFinite(e.start) ? e.start : e.tempo;
  const dur = Number.isFinite(e.dur) ? e.dur : e.duracao;
  if (!Number.isInteger(string) || string < 0 || string >= STRINGS.length) return null;
  if (!Number.isFinite(fret) || !Number.isFinite(start) || !Number.isFinite(dur) || dur <= 0) return null;
  return { string, fret, start, dur, rest: !!e.rest, ghost: !!e.ghost, rh: e.rh, tec: e.tec || '', art: e.art || '' };
}

/* Posição X de desenho de uma nota já validada por lerNota. Até a
   semínima (960 ticks) é o centro do bloco de tempo — mesma convenção
   "centro a centro" da Linha do Tempo. Nota LONGA (mínima/semibreve,
   ticket "2 ajustes na Tablatura") NÃO centraliza no compasso: o
   centramento é limitado a meia semínima, então ela ancora exatamente
   onde uma nota curta do MESMO tempo ficaria (convenção impressa — a
   sustentação vira linha tracejada na TAB, ver LONGA_MIN abaixo).
   Vale pra pauta E TAB (a exportação 'ambas' ficaria desalinhada se só
   uma mudasse). */
const centroX = (e, ppt) => TL_LABEL_W + e.start * ppt + (Math.min(e.dur, 960) * ppt) / 2;
/* Duração a partir da qual a nota é "longa" (mínima = 1920 ticks):
   ganha a linha de sustentação na TAB. */
const LONGA_MIN = 1920;

/* ---- Desenho de UM SISTEMA (uma linha de pauta+tab) — conteúdo
   INTERNO puro, sem a tag <svg> de fora (quem chama decide como
   embrulhar: construirSvgPartitura embrulha em 1 <svg> só, esticável,
   pro editor ao vivo; construirSvgPartituraPaginada empilha vários
   embrulhados juntos num <svg> só pra exportação — ver mais abaixo).
   Reaproveitada pelas duas, nunca duplicada. Devolve { conteudo, width }. */
function desenharSistemaInterno(eventos, medidas, T, order, ppt, numeroCompassoBase = 0, partes = 'ambas', escala = 1, repeticoes = null, acordesFaixa = null) {
  const geo = geometria(partes, escala);
  const s = escala;   /* atalho — só pra tamanhos/offsets verticais, nunca X (ver comentário de geometria()) */
  const W = TL_LABEL_W + T * ppt;
  let svg = '';

  if (geo.comPauta) {
    for (let i = 0; i < 5; i++) {
      const y = geo.staffTopY + i * geo.lineGap;
      svg += `<line x1="${TL_LABEL_W}" y1="${y}" x2="${W}" y2="${y}" stroke="#1a1a1a" stroke-width="1"/>`;
    }
    svg += `<text x="4" y="${geo.staffBottomY - 3 * s}" font-size="${34 * s}" fill="#000000">𝄢</text>`;
  }
  if (geo.comTab) {
    for (let i = 0; i < STRINGS.length; i++) {
      const y = geo.tabTop + i * geo.tabLineGap;
      svg += `<line x1="${TL_LABEL_W}" y1="${y}" x2="${W}" y2="${y}" stroke="#1a1a1a" stroke-width="1"/>`;
    }
    const tabMeioY = geo.tabTop + ((STRINGS.length - 1) * geo.tabLineGap) / 2 + 4 * s;
    svg += `<text x="16" y="${tabMeioY}" font-size="${10 * s}" font-weight="700" fill="#000000" text-anchor="middle" transform="rotate(-90 16 ${tabMeioY})">TAB</text>`;
  }

  /* Rótulo "Compasso N" ancora no topo do que estiver visível (pauta ou
     TAB — na visão só-TAB a TAB assume o Y da pauta, ver geometria()). */
  const topoVisivel = geo.comPauta ? geo.staffTopY : geo.tabTop;
  /* Barras de repetição no estilo de notação impressa (traço grosso +
     fino + 2 pontos), desenhadas em cada pauta visível (pentagrama e/ou
     TAB) na borda do compasso marcado — ver estado.repeticoes/edicao.js;
     `repeticoes` chega por parâmetro porque a exportação desenha
     exercícios SALVOS (ex.repeticoes), não o estado vivo. */
  const barraRepeticao = (x, y0, y1, tipo) => {
    const dir = tipo === 'start' ? 1 : -1;   /* pontos pra DENTRO do trecho repetido */
    const meio = (y0 + y1) / 2, dr = 2.2 * s;
    let out = `<line x1="${x + dir * 1.5}" y1="${y0}" x2="${x + dir * 1.5}" y2="${y1}" stroke="#1a1a1a" stroke-width="3"/>`;
    out += `<line x1="${x + dir * 6}" y1="${y0}" x2="${x + dir * 6}" y2="${y1}" stroke="#1a1a1a" stroke-width="1"/>`;
    out += `<circle cx="${x + dir * 11}" cy="${meio - (y1 - y0) * 0.18}" r="${dr}" fill="#1a1a1a"/>`;
    out += `<circle cx="${x + dir * 11}" cy="${meio + (y1 - y0) * 0.18}" r="${dr}" fill="#1a1a1a"/>`;
    return out;
  };
  medidas.forEach((m, mi) => {
    const x = TL_LABEL_W + m.startTick * ppt;
    if (geo.comPauta) svg += `<line x1="${x}" y1="${geo.staffTopY}" x2="${x}" y2="${geo.staffBottomY}" stroke="#1a1a1a" stroke-width="1"/>`;
    if (geo.comTab) svg += `<line x1="${x}" y1="${geo.tabTop}" x2="${x}" y2="${geo.tabBottom}" stroke="#1a1a1a" stroke-width="1"/>`;
    svg += `<text x="${x + 3}" y="${topoVisivel - 8 * s}" font-size="${10 * s}" fill="#1a1a1a">Compasso ${numeroCompassoBase + mi + 1} · ${m.num}/${m.den}</text>`;
    const mk = repeticoes ? repeticoes[m.index] : null;
    if (mk) {
      const xF = TL_LABEL_W + (m.startTick + m.ticks) * ppt;
      if (mk.start) {
        /* Zona morta da CLAVE (ticket "colisões da Partitura", item 1):
           no compasso 1, os pontos da repetição caíam sobre o glifo da
           clave de Fá (que começa em x=4 e ocupa ~36px) — o bloco
           inteiro de repeat-start desloca 40·s pra direita SÓ no
           primeiro compasso (na pauta E na TAB, pra seguirem
           alinhados; na TAB também limpa o rótulo "TAB" rotacionado). */
        const xIni = mi === 0 ? x + 40 * s : x;
        if (geo.comPauta) svg += barraRepeticao(xIni, geo.staffTopY, geo.staffBottomY, 'start');
        if (geo.comTab) svg += barraRepeticao(xIni, geo.tabTop, geo.tabBottom, 'start');
      }
      if (mk.end) {
        if (geo.comPauta) svg += barraRepeticao(xF, geo.staffTopY, geo.staffBottomY, 'end');
        if (geo.comTab) svg += barraRepeticao(xF, geo.tabTop, geo.tabBottom, 'end');
      }
      if (mk.volta) {
        /* colchete de volta (1./2.): linha horizontal acima do compasso
           com perninha à esquerda, número dentro — convenção impressa.
           Acima do rótulo "Compasso N" (baseline topoVisivel-8s), sem
           colidir com ele. */
        const yV = topoVisivel - 34 * s;
        svg += `<line x1="${x + 2}" y1="${yV}" x2="${xF - 2}" y2="${yV}" stroke="#1a1a1a" stroke-width="1.2"/>`;
        svg += `<line x1="${x + 2}" y1="${yV}" x2="${x + 2}" y2="${yV + 8 * s}" stroke="#1a1a1a" stroke-width="1.2"/>`;
        svg += `<text x="${x + 7}" y="${yV + 9 * s}" font-size="${9 * s}" font-weight="700" fill="#1a1a1a">${mk.volta}.</text>`;
      }
    }
  });
  const fimX = TL_LABEL_W + T * ppt - 1;
  if (geo.comPauta) svg += `<line x1="${fimX}" y1="${geo.staffTopY}" x2="${fimX}" y2="${geo.staffBottomY}" stroke="#1a1a1a" stroke-width="2"/>`;
  if (geo.comTab) svg += `<line x1="${fimX}" y1="${geo.tabTop}" x2="${fimX}" y2="${geo.tabBottom}" stroke="#1a1a1a" stroke-width="2"/>`;

  /* Faixa de acordes — visões Partitura/TAB: nome do acorde em texto
     preto simples (sem diagrama colorido, ver acordesFaixa.js — aquele
     painel é só da visão Moderna) na posição X do seu tick, acima de
     tudo (inclusive do colchete de volta, quando os dois coincidem no
     mesmo compasso — ordem de leitura de cima pra baixo: acorde,
     repetição, "Compasso N", pauta/tab). `acordesFaixa` chega por
     parâmetro pelo mesmo motivo de `repeticoes` acima. */
  if (acordesFaixa && acordesFaixa.length) {
    const yAcorde = topoVisivel - 44 * s;
    acordesFaixa.forEach(a => {
      const x = TL_LABEL_W + a.tick * ppt;
      svg += `<text x="${x + 2}" y="${yAcorde}" font-size="${11 * s}" font-weight="700" fill="#1a1a1a">${a.nome}</text>`;
    });
  }

  const notasValidas = (eventos || []).map(lerNota).filter(Boolean);

  /* Grupo de notas (não-pausa) por tick — detecta ACORDE (2+
     simultâneas) pro posicionamento por corda das letras de dedo na
     TAB (ticket "2 ajustes na Tablatura") e pro engraving de haste
     única/deslocamento de 2ª na pauta (ticket "colisões da
     Partitura", item 2). */
  const grupoNoTick = new Map();
  notasValidas.forEach(e => {
    if (e.rest) return;
    const arr = grupoNoTick.get(e.start) || [];
    arr.push(e);
    grupoNoTick.set(e.start, arr);
  });
  const notasNoTick = { get: t => (grupoNoTick.get(t) || []).length };

  notasValidas.forEach(e => {
    const x = centroX(e, ppt);
    const f = figuraDe(e.dur);
    if (e.rest) {
      /* Pausa: glifo no pentagrama quando ele existe; na visão só-TAB,
         centralizado entre as linhas da TAB (a TAB é a única pauta). */
      const yPausa = geo.comPauta ? yDoPasso(geo, 4) + 5 * s : geo.tabTop + ((STRINGS.length - 1) * geo.tabLineGap) / 2 + 5 * s;
      svg += `<text x="${x}" y="${yPausa}" font-size="${20 * s}" text-anchor="middle" fill="#000000">${REST_SYMS[f.dur] || '𝄽'}</text>`;
      return;
    }
    if (geo.comPauta) {
      /* ---- pauta: cabeça+haste (o glifo unicode já traz os dois
         juntos). Em ACORDE (ticket "colisões da Partitura", item 2):
         haste COMPLETA só na nota mais aguda; as demais desenham só a
         cabeça (elipse SVG — mais robusto que glifo de cabeça unicode,
         que falha em várias fontes), oca pra mínima+, cheia pro resto.
         Intervalo de 2ª (passos vizinhos): a cabeça sem haste desloca
         ~9·s pra direita, convenção de engraving. ---- */
      const midi = STRINGS[e.string].open + e.fret;
      const { passo, sustenido } = passoDiatonico(midi);
      const y = yDoPasso(geo, passo);
      linhasSuplementares(passo).forEach(p => {
        const ly = yDoPasso(geo, p);
        svg += `<line x1="${x - 9 * s}" y1="${ly}" x2="${x + 9 * s}" y2="${ly}" stroke="#1a1a1a" stroke-width="1"/>`;
      });
      const grupo = grupoNoTick.get(e.start) || [e];
      let soCabeca = false, xCabeca = x;
      if (grupo.length > 1) {
        const midiDe = n => STRINGS[n.string].open + n.fret;
        const maisAguda = grupo.reduce((a, b) => midiDe(b) > midiDe(a) ? b : a);
        soCabeca = e !== maisAguda;
        if (soCabeca) {
          const meuPasso = passo;
          const temSegunda = grupo.some(o => o !== e && Math.abs(passoDiatonico(midiDe(o)).passo - meuPasso) === 1);
          if (temSegunda) xCabeca = x + 9 * s;
        }
      }
      if (sustenido) svg += `<text x="${xCabeca - 13 * s}" y="${y + 5 * s}" font-size="${13 * s}" fill="#000000">♯</text>`;
      if (soCabeca) {
        const oca = f.dur >= 1920;   /* mínima/semibreve: cabeça vazada */
        svg += `<ellipse cx="${xCabeca}" cy="${y}" rx="${5.4 * s}" ry="${3.8 * s}" transform="rotate(-14 ${xCabeca} ${y})" ` +
          (oca ? `fill="none" stroke="#000000" stroke-width="${1.4 * s}"` : `fill="#000000"`) + `/>`;
      } else {
        svg += `<text x="${x}" y="${y + 5 * s}" font-size="${20 * s}" text-anchor="middle" fill="#000000">${f.sym}</text>`;
      }
    }

    if (geo.comTab) {
      /* ---- tab: número da casa centrado na linha da corda + dedilhado ---- */
      const li = order.indexOf(e.string);
      const ty = geo.tabTop + li * geo.tabLineGap;
      const casa = e.ghost ? 'X' : String(e.fret);
      /* Nota LONGA (mínima/semibreve — ticket): número ancorado no
         INÍCIO (ver centroX) + linha tracejada de sustentação na
         própria linha da corda até o fim da duração — mesma família
         visual do pontilhado do Palm Mute logo abaixo. Desenhada ANTES
         do rect branco do número, que a recorta na largura da cabeça. */
      if (e.dur >= LONGA_MIN) {
        const xFimNota = TL_LABEL_W + (e.start + e.dur) * ppt - 3;
        svg += `<line x1="${x + 8 * s}" y1="${ty}" x2="${xFimNota}" y2="${ty}" stroke="#1a1a1a" stroke-width="1.2" stroke-dasharray="4,3"/>`;
      }
      svg += `<rect x="${x - 8 * s}" y="${ty - 6 * s}" width="${16 * s}" height="${12 * s}" fill="#ffffff"/>`;
      svg += `<text x="${x}" y="${ty + 4 * s}" font-size="${11 * s}" font-weight="700" text-anchor="middle" fill="#000000">${esc(casa)}</text>`;
      const dedo = rhSimbolo(e.rh);
      if (dedo) {
        /* Letra de dedo da mão direita (P/I/M/A): nota SOLTA (ou o
           polegar, que por convenção fica embaixo) mantém a posição de
           sempre abaixo da TAB. Em ACORDE (2+ notas no mesmo tick),
           I/M/A não podem empilhar no mesmo ponto — cada letra vai
           JUNTO À LINHA DA PRÓPRIA CORDA (mesmo Y `ty` do número de
           casa), à direita do número pra não cobri-lo (ticket, item 1;
           não existe convenção de agrupar — distribui espacialmente). */
        const acorde = (notasNoTick.get(e.start) || 0) > 1;
        if (acorde && e.rh !== 'P') {
          svg += `<text x="${x + 12 * s}" y="${ty + 3.5 * s}" font-size="${8.5 * s}" font-weight="600" text-anchor="start" fill="#1a1a1a">${esc(dedo)}</text>`;
        } else {
          svg += `<text x="${x}" y="${geo.tabBottom + 14 * s}" font-size="${9 * s}" text-anchor="middle" fill="#1a1a1a">${esc(dedo)}</text>`;
        }
      }

      /* ---- técnica de ataque: sigla acima do número da TAB (S/P/PM) —
         Ghost já virou 'X' na própria cabeça, sem badge redundante. Palm
         Mute ganha também o pontilhado estendido sob o número, convenção
         de tab pra abafamento sustentado. */
      if (e.tec) {
        svg += `<text x="${x}" y="${ty - 10 * s}" font-size="${8 * s}" font-weight="700" text-anchor="middle" fill="#1a1a1a">${esc(tecSimbolo(e.tec))}</text>`;
        if (e.tec === 'PM') {
          svg += `<line x1="${x - 9 * s}" y1="${ty + 9 * s}" x2="${x + 9 * s}" y2="${ty + 9 * s}" stroke="#1a1a1a" stroke-width="1.2" stroke-dasharray="2,2"/>`;
        }
      }
    }
  });

  /* ---- ligaduras (ligado/slide): arco no pentagrama entre as cabeças
     + conector na TAB entre os números — mesma convenção da Linha do
     Tempo (sólido=ligado, tracejado=slide), notas realmente contíguas
     na MESMA corda (a anterior termina onde a seguinte começa). Cada
     metade só quando a respectiva pauta está visível. ---- */
  for (let str = 0; str < STRINGS.length; str++) {
    const notas = notasValidas.filter(e => !e.rest && e.string === str).sort((a, b) => a.start - b.start);
    for (let k = 0; k < notas.length - 1; k++) {
      const a = notas[k], b = notas[k + 1];
      if (a.start + a.dur !== b.start) continue;
      if (a.art !== 'ligado' && a.art !== 'slide') continue;
      const tracejado = a.art === 'slide' ? ' stroke-dasharray="3,2"' : '';
      const xa = centroX(a, ppt), xb = centroX(b, ppt);
      if (geo.comPauta) {
        /* Âncora no TOPO REAL do glifo (ticket "colisões da
           Partitura", item 3): o glifo cabeça+haste sobe ~15·s acima
           da linha da cabeça — o antigo y−3·s fazia o arco atravessar
           as hastes. ~20·s cobre o glifo com folga; o controle da
           curva sobe mais 8·s. */
        const midiA = STRINGS[a.string].open + a.fret, midiB = STRINGS[b.string].open + b.fret;
        const ya = yDoPasso(geo, passoDiatonico(midiA).passo), yb = yDoPasso(geo, passoDiatonico(midiB).passo);
        const topoPauta = Math.min(ya, yb) - 28 * s;
        svg += `<path d="M ${xa} ${ya - 20 * s} Q ${(xa + xb) / 2} ${topoPauta} ${xb} ${yb - 20 * s}" fill="none" stroke="#1a1a1a" stroke-width="1.2"${tracejado}/>`;
      }
      if (geo.comTab) {
        const liA = order.indexOf(a.string);
        const tyA = geo.tabTop + liA * geo.tabLineGap;
        svg += `<path d="M ${xa} ${tyA - 7 * s} Q ${(xa + xb) / 2} ${tyA - 13 * s} ${xb} ${tyA - 7 * s}" fill="none" stroke="#1a1a1a" stroke-width="1.2"${tracejado}/>`;
      }
    }
  }

  return { conteudo: svg, width: Math.max(1, W) };
}

/* ---- Núcleo puro (1 sistema só): monta o SVG da pauta+tab pra uma
   lista de eventos já resolvida (medidas/totalTicks já calculados por
   quem chama — ver getMedidas()/getMedidasDoExercicio() em
   linhaDoTempo.js) — nunca lê estado.js diretamente. Usada pela visão
   AO VIVO (editor, container já dimensionado sob medida — o
   style="width:100%" aqui é inofensivo, só acompanha o próprio
   tamanho) — para EXPORTAÇÃO (PDF/PNG), ver construirSvgPartituraPaginada
   logo abaixo, que NUNCA aplica esse width:100% (é exatamente essa
   regra, herdada por um container mais estreito na página impressa,
   que comprimia a fonte de exercícios longos até ilegível — corrigido
   separando as duas responsabilidades).

   alturaAlvo (novo — uniformizar com a Moderna, ticket): se informada,
   a pauta/tab escala verticalmente (só Y, ver geometria()) até bater
   PELO MENOS essa altura — nunca menos que o tamanho natural
   (Math.max(1, ...) — uma pauta minúscula nunca fica ainda menor,
   mesmo se alturaAlvo vier menor que o natural por algum motivo, ex.
   um instrumento hipotético de 1 corda só). Default null (sem
   escalar) — é o que a exportação usa (construirSvgPartituraPaginada
   abaixo nunca passa esse argumento pra construirSvgPartitura). Devolve
   { svg, width, height }. */
export function construirSvgPartitura(eventos, medidas, T, order, larguraMinima, ppt = PX_PER_TICK, partes = 'ambas', alturaAlvo = null, repeticoes = null, acordesFaixa = null) {
  const alturaNatural = geometria(partes).svgH;
  const escala = alturaAlvo ? Math.max(1, alturaAlvo / alturaNatural) : 1;
  const { conteudo, width: larguraNatural } = desenharSistemaInterno(eventos, medidas, T, order, ppt, 0, partes, escala, repeticoes, acordesFaixa);
  const alturaSvg = alturaAlvo ? Math.max(alturaNatural, alturaAlvo) : alturaNatural;
  const W = Math.max(1, larguraMinima || 0, larguraNatural);
  const svg = `<svg width="${W}" height="${alturaSvg}" viewBox="0 0 ${W} ${alturaSvg}" preserveAspectRatio="xMinYMin meet" xmlns="http://www.w3.org/2000/svg" font-family="Georgia, 'Times New Roman', serif" style="display:block; width:100%; height:100%;">${conteudo}</svg>`;
  return { svg, width: W, height: alturaSvg };
}

/* ---- Múltiplos sistemas empilhados, cada um cabendo em larguraMaxima
   — usada SÓ pela exportação (PDF/PNG, ver exportar.js). Fonte/espaça-
   mento das notas NUNCA mudam (mesmo ppt fixo de sempre, por padrão o
   mesmo da visão ao vivo): quando o exercício não cabe numa linha só
   nesse tamanho, quebra em mais sistemas — cada um com "quantos
   compassos couberem" — em vez de comprimir tudo pra caber numa linha
   só (o bug que esta função corrige). Um exercício curto que já cabe
   numa linha produz exatamente 1 sistema, visualmente idêntico ao que
   construirSvgPartitura já desenhava. Devolve { svg, width, height }. */
export function construirSvgPartituraPaginada(eventos, medidas, T, order, larguraMaxima, ppt = PX_PER_TICK, partesVisiveis = 'ambas', repeticoes = null, acordesFaixa = null) {
  /* partesVisiveis ('ambas'|'pauta'|'tab' — mesmos tokens de
     geometria()/construirSvgPartitura acima): o Gestor exporta
     pauta+tab completas ('ambas', default — comportamento de sempre);
     a exportação da Prática passa a visão ativa do aluno (exportar.js). */
  const geo = geometria(partesVisiveis);
  /* Distância vertical entre o TOPO de dois sistemas consecutivos.
     geo.svgH é a altura pensada pra 1 sistema ISOLADO — já embute folga
     acima (rótulo "Compasso") e abaixo (respiro após a TAB) suficiente
     pra ele sozinho. Empilhando vários sistemas com a altura cheia + um
     gap por cima, a folga de baixo de um somava com a de cima do
     próximo e o vão entre linhas ficava exagerado (cada sistema real
     ocupa só até tabBottom+14, a linha de dedilhado — bem menos que
     svgH). Aqui cada sistema avança só até esse ponto + um respiro
     fixo; só o ÚLTIMO sistema reserva a altura cheia, pra fechar a
     página com uma folga natural no final. */
  const CONTEUDO_SISTEMA = geo.tabBottom + 14;
  const RESPIRO_ENTRE_SISTEMAS = 10;
  const ALTURA_AVANCO_SISTEMA = CONTEUDO_SISTEMA + RESPIRO_ENTRE_SISTEMAS;

  /* 1) Agrupa as medidas em sistemas: acumula compassos enquanto a
     largura do sistema (do início dele até o próximo compasso) couber
     em larguraMaxima; estoura pro próximo sistema quando não couber
     mais — sempre mantendo ao menos 1 compasso por sistema, mesmo que
     ele sozinho já ultrapasse larguraMaxima (um compasso não se divide
     ao meio). */
  const sistemas = [];
  let atual = [];
  (medidas.length ? medidas : [{ startTick: 0, num: 4, den: 4 }]).forEach((m, i) => {
    const inicioSistemaTick = atual.length ? atual[0].startTick : m.startTick;
    const fimTick = i + 1 < medidas.length ? medidas[i + 1].startTick : T;
    const largura = TL_LABEL_W + (fimTick - inicioSistemaTick) * ppt;
    if (atual.length && largura > larguraMaxima) { sistemas.push(atual); atual = [m]; }
    else atual.push(m);
  });
  if (atual.length) sistemas.push(atual);

  /* 2) Cada sistema desenha seu próprio trecho, com eventos/compassos
     DESLOCADOS pra começar em tick 0 (senão a 2ª linha em diante
     desenharia longe à direita, na posição absoluta do exercício
     inteiro, em vez de recomeçar do zero visualmente). */
  let compassosAcumulados = 0;
  const partes = sistemas.map((medidasSistema, i) => {
    const inicioTick = medidasSistema[0].startTick;
    const fimTick = i + 1 < sistemas.length ? sistemas[i + 1][0].startTick : T;
    const medidasDeslocadas = medidasSistema.map(m => ({ ...m, startTick: m.startTick - inicioTick }));
    const eventosDoSistema = (eventos || [])
      .map(lerNota).filter(Boolean)
      .filter(e => e.start >= inicioTick && e.start < fimTick)
      .map(e => ({ ...e, start: e.start - inicioTick }));
    /* medidasDeslocadas preservam m.index original ({...m}), então o
       lookup de sinais de repetição continua certo em qualquer sistema.
       Acordes (ticks ABSOLUTOS) precisam do MESMO recorte+deslocamento
       que os eventos recebem 2 linhas acima. */
    const acordesDoSistema = (acordesFaixa || [])
      .filter(a => a.tick >= inicioTick && a.tick < fimTick)
      .map(a => ({ ...a, tick: a.tick - inicioTick }));
    const parte = desenharSistemaInterno(eventosDoSistema, medidasDeslocadas, fimTick - inicioTick, order, ppt, compassosAcumulados, partesVisiveis, 1, repeticoes, acordesDoSistema);
    compassosAcumulados += medidasSistema.length;
    return parte;
  });

  const larguraReal = Math.max(1, ...partes.map(p => p.width));
  const alturaTotal = Math.max(0, partes.length - 1) * ALTURA_AVANCO_SISTEMA + geo.svgH;
  const corpo = partes.map((p, i) => `<g transform="translate(0,${i * ALTURA_AVANCO_SISTEMA})">${p.conteudo}</g>`).join('');
  const svg = `<svg width="${larguraReal}" height="${alturaTotal}" viewBox="0 0 ${larguraReal} ${alturaTotal}" xmlns="http://www.w3.org/2000/svg" font-family="Georgia, 'Times New Roman', serif">${corpo}</svg>`;
  return { svg, width: larguraReal, height: alturaTotal };
}

/* Redesenha a visão tradicional (pauta + tab) em #tlPartitura. Chamada
   ao final de renderTimeline() (ver linhaDoTempo.js) em toda edição —
   no-op imediato se o Modo Tradicional não estiver ativo, pra não gastar
   à toa montando SVG a cada tecla no Modo Professor. Tom escuro
   (#000/#1a1a1a) sobre fundo claro forçado (ver .tl-panel.modo-tablatura
   .tl-scroll em estilo.css) — papel impresso, não a paleta neon do resto
   do app. Fininho wrapper em torno de construirSvgPartitura(), que faz
   o desenho de verdade (ver acima). */
export function renderPartitura() {
  const cont = $('tlPartitura');
  if (!cont || estado.tlView === 'moderno') return;
  cont.innerHTML = '';   /* limpa antes de redesenhar — nunca acumula SVG velho por cima do novo */

  /* Exercício vazio: em vez de uma pauta em branco (que lida sem contexto
     parece uma tela quebrada), mostra um aviso central e claro — a régua
     de compasso/clave só faz sentido quando há pelo menos uma nota.
     Altura igual à da Moderna mesmo vazia (ticket) — trocar de visão
     sem nota nenhuma não deve pular de tamanho também. */
  if (!estado.events || !estado.events.length) {
    cont.style.width = '';
    cont.style.height = alturaAlvoModerna() + 'px';
    const aviso = document.createElement('div');
    aviso.className = 'tl-partitura-vazia';
    aviso.textContent = 'Nenhuma nota no exercício atual';
    cont.appendChild(aviso);
    return;
  }

  const medidas = getMedidas();
  const T = totalTicks();
  const order = tabStringOrder();
  const larguraMinima = cont.clientWidth || cont.parentElement?.clientWidth || 0;
  /* tlView 'partitura' → só pentagrama; 'tablatura' → só TAB (N linhas
     do instrumento ativo). A antiga visão "ambas" não existe mais na UI
     ao vivo — segue disponível só na exportação (default 'ambas'). */
  const partes = estado.tlView === 'partitura' ? 'pauta' : 'tab';
  /* alturaAlvoModerna(): uniformiza a altura do painel com a visão
     Moderna (ticket) — o conteúdo (linhas/fonte) escala pra preencher
     esse espaço em vez de sobrar vazio embaixo (ver escala em
     construirSvgPartitura/desenharSistemaInterno acima). */
  const { svg, width, height } = construirSvgPartitura(estado.events, medidas, T, order, larguraMinima, pxPerTick(), partes, alturaAlvoModerna(), estado.repeticoes, estado.acordesFaixa);
  cont.style.width = width + 'px';
  cont.style.height = height + 'px';
  cont.innerHTML = svg;
}
