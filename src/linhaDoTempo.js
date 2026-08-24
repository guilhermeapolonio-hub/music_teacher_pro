/* ================= Linha do tempo =================
   Régua de compassos/tempos e uma faixa por corda (formato tab), na
   ordem de cordas da visão ativa. Desenha eventos como blocos e cuida
   da seleção. */

import { $ } from './dom.js';
import { STRINGS, noteName, TPB, TL_LABEL_W, rhSimbolo, tecSimbolo, artSimbolo, FIGURAS } from './modelo.js';
import { estado, tabStringOrder, emModoAluno, pxPerTick } from './estado.js';
import { normalize, syncFromSelection, selecionarIntervalo, iniciarResizeSelecionado, atualizarResizeSelecionado, finalizarResizeSelecionado } from './edicao.js';
import { updateFingerUI, highlightGlossario, highlightFingers } from './digitacao.js';
import { atualizarBracoEdicao } from './braco.js';
import { previewSound } from './audio.js';
import { renderPartitura } from './partitura.js';

/* faixas compactas p/ a coluna do grid. TL_TOP reserva, de cima pra
   baixo: régua de compasso/tempo, os colchetes de tupleto (y=34, ambos
   os modos), a micro-linha de técnicas do Modo Aluno (y=46) e o
   separador pontilhado "isto não é uma corda" (y=60) — só então
   começa a corda G, bem afastada de tudo isso. */
export const LANE_H = 28, TL_TOP = 74, TL_TUPLET_Y = 34, TL_TECNICA_Y = 46, TL_SEPARADOR_Y = 60;

/* Ticks de UM pulso (tempo) pra um denominador de compasso qualquer —
   generaliza "1 tempo = TPB ticks" (que só valia pra denominador 4)
   pra 2/4,3/8,6/8 etc. den=4 → TPB ticks · den=8 → TPB/2 ticks. */
export const ticksPorPulso = den => TPB * 4 / den;

/* Lista de medidas (compassos) que cobre um conteúdo — versão pura,
   parametrizada (events/compassos/anacrusia/cursor), reaproveitada por
   getMedidas() (o exercício AO VIVO no editor, ver abaixo) e por
   getMedidasDoExercicio() (um exercício qualquer — salvo na Biblioteca
   ou ainda no buffer da aula em construção — usado só pela exportação
   em PDF/PNG, ver exportar.js, sem tocar em estado.events). Cresce sob
   demanda — nunca grava uma medida por compasso, só quando a fórmula
   muda. Cada medida: { index, startTick, ticks, num, den }. */
function construirMedidas(events, compassos, anacrusia, cursor) {
  const contentEnd = Math.max(cursor, ...events.map(e => e.start + e.dur), 0);
  const lista = compassos.slice().sort((a, b) => a.atCompasso - b.atCompasso);
  const sigEm = idx => {
    let atual = lista[0];
    for (const c of lista) { if (c.atCompasso <= idx) atual = c; else break; }
    return atual;
  };
  const medidas = [];
  let start = 0, idx = 0;
  while (medidas.length === 0 || start < contentEnd - 0.0001) {
    const sig = sigEm(idx);
    const ticksCheios = sig.num * ticksPorPulso(sig.den);
    const ticks = (idx === 0 && anacrusia > 0) ? Math.min(anacrusia, ticksCheios) : ticksCheios;
    medidas.push({ index: idx, startTick: start, ticks, num: sig.num, den: sig.den });
    start += ticks;
    idx++;
  }
  return medidas;
}

/* Medidas do exercício AO VIVO no editor (estado.events/compassos) —
   mesma assinatura de sempre, sem argumentos. */
export function getMedidas() {
  return construirMedidas(estado.events, estado.compassos, estado.anacrusia, estado.cursor);
}

/* Medidas de um exercício QUALQUER (salvo ou no buffer da aula em
   construção), sem tocar em estado.events — usada só pela exportação. */
export function getMedidasDoExercicio(ex) {
  return construirMedidas(ex.events, ex.compassos && ex.compassos.length ? ex.compassos : [{ atCompasso: 0, num: ex.sig || 4, den: 4 }], ex.anacrusia || 0, 0);
}

/* Modo Aluno: símbolos da micro-linha de técnicas acima da corda G —
   EXCLUSIVAMENTE as siglas já usadas nos botões de técnica do app
   (nunca abreviações externas como "h"/"p"/"sl."). Cor por família,
   igual ao Quadro de Digitação: M.E. verde, M.D. roxo, ghost neutro.
   Sigla sempre limpa (S/P/PM) mesmo com dedo da M.D. atribuído — o
   dedo acende junto na foto da mão e no Glossário (ver highlightGlossario/
   highlightFingers), sem poluir a micro-linha. */
function simbolosTecnica(e) {
  const s = [];
  if (e.art === 'slide') s.push({ txt: '/', cls: 'tec-me' });
  if (e.art === 'ligado') s.push({ txt: 'L', cls: 'tec-me' });
  if (e.art === 'vibrato') s.push({ txt: '~', cls: 'tec-me' });
  if (e.tec) s.push({ txt: tecSimbolo(e.tec), cls: 'tec-md' });
  if (e.ghost) s.push({ txt: 'X', cls: 'tec-ghost' });
  return s;
}

/* Total de ticks arredondado para compassos inteiros (soma das medidas
   necessárias pra cobrir o conteúdo — ver getMedidas()). */
export function totalTicks() {
  const medidas = getMedidas();
  const ultima = medidas[medidas.length - 1];
  return ultima.startTick + ultima.ticks;
}

/* Idem, para um exercício qualquer (ver getMedidasDoExercicio). */
export function totalTicksDoExercicio(ex) {
  const medidas = getMedidasDoExercicio(ex);
  const ultima = medidas[medidas.length - 1];
  return ultima.startTick + ultima.ticks;
}

/* Redesenha a linha do tempo inteira. */
export function renderTimeline() {
  normalize();
  const tl = $('tl'), grid = $('tlGrid');
  const medidas = getMedidas();
  const T = totalTicks();
  const order = tabStringOrder();   /* Timeline: sempre G-D-A-E, nunca espelhada pela visão do braço */
  const ppt = pxPerTick();   /* escala tick->px efetiva, já com o zoom da timeline (estado.tlZoom) — ver estado.js */
  tl.style.width = (TL_LABEL_W + T * ppt) + 'px';
  tl.style.height = (TL_TOP + STRINGS.length * LANE_H + 8) + 'px';
  grid.innerHTML = '';
  /* faixas: uma linha por corda, na mesma ordem do braço */
  order.forEach((si, li) => {
    const y = TL_TOP + li * LANE_H;
    const sep = document.createElement('div');
    sep.className = 'lane-sep'; sep.style.top = y + 'px';
    grid.appendChild(sep);
    const lb = document.createElement('div');
    lb.className = 'lane-lbl'; lb.style.top = (y + LANE_H / 2) + 'px';
    lb.textContent = STRINGS[si].name;
    grid.appendChild(lb);
  });
  const bot = document.createElement('div');
  bot.className = 'lane-sep'; bot.style.top = (TL_TOP + STRINGS.length * LANE_H) + 'px';
  grid.appendChild(bot);
  if (emModoAluno()) {
    /* separador pontilhado: deixa claro que a faixa de técnicas acima
       é um "cabeçalho de articulações/acentos", não uma corda do baixo */
    const separador = document.createElement('div');
    separador.className = 'tl-tecnica-separador'; separador.style.top = TL_SEPARADOR_Y + 'px';
    grid.appendChild(separador);
  }
  /* régua de compassos/tempos: uma passada pelas medidas (não mais um
     laço tick-a-tick com um único barTicks fixo — cada medida tem sua
     própria fórmula, ver getMedidas()). */
  medidas.forEach((m, mi) => {
    const l = document.createElement('div');
    l.className = 'tl-bar-line'; l.style.left = (TL_LABEL_W + m.startTick * ppt) + 'px';
    grid.appendChild(l);
    const n = document.createElement('div');
    n.className = 'tl-bar-num'; n.style.left = (TL_LABEL_W + m.startTick * ppt) + 'px';
    n.textContent = 'Compasso ' + (mi + 1) + ' · ' + m.num + '/' + m.den;
    grid.appendChild(n);
    const pulso = ticksPorPulso(m.den);
    const nPulsos = Math.ceil((m.ticks - 0.0001) / pulso);   /* medida de anacruse truncada: só os pulsos que cabem */
    for (let p = 0; p < nPulsos; p++) {
      const t = m.startTick + p * pulso;
      if (p > 0) {
        const bl = document.createElement('div');
        bl.className = 'tl-beat-line'; bl.style.left = (TL_LABEL_W + t * ppt) + 'px';
        grid.appendChild(bl);
      }
      const bn = document.createElement('div');
      bn.className = 'tl-beat-num'; bn.style.left = (TL_LABEL_W + t * ppt) + 'px';
      bn.textContent = String(p + 1);
      grid.appendChild(bn);
    }
  });
  const ultimaMedida = medidas[medidas.length - 1];
  const endLine = document.createElement('div');
  endLine.className = 'tl-bar-line';
  endLine.style.left = (TL_LABEL_W + (ultimaMedida.startTick + ultimaMedida.ticks) * ppt) + 'px';
  grid.appendChild(endLine);
  estado.events.forEach((e, i) => {
    const d = document.createElement('div');
    d.dataset.i = i;
    d.style.left = (TL_LABEL_W + e.start * ppt + 1) + 'px';
    d.style.width = (e.dur * ppt - 3) + 'px';
    const marcado = i === estado.selectedEv || (estado.selectedRange && estado.selectedRange.includes(i));
    if (e.rest) {
      d.className = 'ev rest' + (marcado ? ' sel' : '');
      d.style.top = (TL_TOP + 2) + 'px';
      d.style.height = (STRINGS.length * LANE_H - 4) + 'px';   /* silêncio atravessa as cordas */
      d.innerHTML = `𝄽`;
    } else {
      const li = order.indexOf(e.string);
      d.className = 'ev' + (e.ghost ? ' ghost' : '') + (marcado ? ' sel' : '') + (e.tec === 'PM' ? ' tec-pm' : '');
      d.style.top = (TL_TOP + li * LANE_H + 2) + 'px';
      d.style.height = (LANE_H - 4) + 'px';
      if (emModoAluno()) {
        /* Modo Aluno: TAB limpa — só o número da casa (ou X de ghost) */
        d.innerHTML = e.ghost ? 'X' : String(e.fret);
        /* micro-linha de técnicas, logo acima da corda G — símbolos
           exclusivos já usados no Quadro de Digitação (ver simbolosTecnica) */
        const simbolos = simbolosTecnica(e);
        if (simbolos.length) {
          const marca = document.createElement('div');
          marca.className = 'tl-tecnica-simbolo';
          marca.style.top = TL_TECNICA_Y + 'px';
          marca.style.left = (TL_LABEL_W + e.start * ppt + (e.dur * ppt) / 2) + 'px';
          simbolos.forEach(s => {
            const span = document.createElement('span');
            span.className = s.cls; span.textContent = s.txt;
            marca.appendChild(span);
          });
          grid.appendChild(marca);
        }
      } else {
        const fing = [e.lh, rhSimbolo(e.rh), tecSimbolo(e.tec), artSimbolo(e.art)].filter(Boolean).join('/');
        const cabeca = e.ghost ? 'X' : noteName(e.string, e.fret);
        d.innerHTML = `${cabeca}<small>${e.ghost ? 'X' : e.fret}${fing ? '·' + fing : ''}</small>`;
        /* Badge de técnica de ataque (S/Pop/PM), acima do bloco — não
           confundir com o <small> interno acima (que já traz o mesmo
           símbolo embutido no dedilhado): este é o indicador visual
           destacado pedido pra Slap/Pop/Palm Mute, sempre visível mesmo
           sem abrir o Quadro de Digitação. Ghost já vira 'X' na própria
           cabeça da nota, então não ganha badge (seria redundante). */
        if (e.tec) {
          const badge = document.createElement('span');
          badge.className = 'ev-tec-badge';
          badge.textContent = tecSimbolo(e.tec);
          d.appendChild(badge);
        }
      }
      /* Alça de duração: arrasta a borda direita do bloco pra estender/
         encurtar a nota, com snap nas subdivisões do compasso ativo (ver
         iniciarArrastoDuracao) — só no Modo Professor, nunca durante o
         playback (o áudio já está tocando o que está escrito). */
      if (!emModoAluno()) {
        const alca = document.createElement('div');
        alca.className = 'ev-resize-handle';
        alca.addEventListener('mousedown', ev => iniciarArrastoDuracao(ev, i));
        d.appendChild(alca);
      }
    }
    d.addEventListener('click', ev => {
      ev.stopPropagation();
      if (emModoAluno()) {
        /* modo aluno: timeline é só leitura (sem seleção/edição), mas o
           quadro de digitação vira glossário — acende dedos/técnica da
           nota clicada nos botões e no marcador da foto da mão */
        if (!e.rest) { highlightGlossario(e); highlightFingers(e.lh, e.rh); }
        return;
      }
      /* Shift+clique com uma âncora já selecionada: intervalo contíguo
         pra aplicar/desfazer tupleto retroativo (ver controles.js) — não
         mexe em selectedEv nem dispara preview, é seleção "de grupo". */
      if (ev.shiftKey && estado.selectedEv !== null) {
        selecionarIntervalo(estado.selectedEv, i);
        renderTimeline();
        return;
      }
      estado.selectedRange = null;
      estado.selectedEv = (estado.selectedEv === i) ? null : i;
      syncFromSelection();
      renderTimeline();
      /* selecionar uma nota acende o disco no braço e toca a referência */
      if (estado.selectedEv === i && !e.rest && !estado.playing) previewSound(e.string, e.fret, { ghost: e.ghost, tec: e.tec });
    });
    grid.appendChild(d);
  });
  desenharLigaduras(grid, order, ppt);
  /* Colchetes de tupleto: uma corrida contígua de notas com o mesmo
     tuplet.grupo vira um colchete + número, na faixa reservada acima
     da corda G — aparece em AMBOS os modos (notação estrutural, não
     exclusiva do Modo Aluno como a micro-linha de técnicas). */
  const gruposTuplet = new Map();
  estado.events.forEach(e => {
    if (!e.tuplet) return;   /* pausas dentro do grupo também contam pro colchete */
    const g = e.tuplet.grupo;
    const atual = gruposTuplet.get(g) || { ini: e.start, fim: e.start + e.dur, n: e.tuplet.n };
    atual.ini = Math.min(atual.ini, e.start);
    atual.fim = Math.max(atual.fim, e.start + e.dur);
    gruposTuplet.set(g, atual);
  });
  gruposTuplet.forEach(grp => {
    const x0 = TL_LABEL_W + grp.ini * ppt;
    const x1 = TL_LABEL_W + grp.fim * ppt;
    const colchete = document.createElement('div');
    colchete.className = 'tl-tuplet-colchete';
    colchete.style.left = x0 + 'px';
    colchete.style.width = Math.max(1, x1 - x0) + 'px';
    colchete.style.top = TL_TUPLET_Y + 'px';
    const num = document.createElement('span');
    num.textContent = grp.n;
    colchete.appendChild(num);
    grid.appendChild(colchete);
  });
  $('cursorLine').style.left = (TL_LABEL_W + estado.cursor * ppt) + 'px';
  atualizarIndicadorCompasso(medidas);
  atualizarBarraSelecaoMultipla();
  atualizarBracoEdicao();   /* braço limpo; só a nota selecionada acende (a timeline é o mapa) */
  updateFingerUI();
  renderPartitura();   /* Modo Tradicional (pauta+tab) — no-op se não estiver ativo, ver partitura.js */
}

/* Barra de ações flutuante da Linha do Tempo: aparece só com 2+ notas
   no intervalo Shift+clique (estado.selectedRange — ver
   selecionarIntervalo em edicao.js), com as ações em massa (transformar
   técnica, excluir, copiar/colar — ver aplicarTecnicaEmMassa etc. em
   edicao.js, disparadas por controles.js). */
function atualizarBarraSelecaoMultipla() {
  const bar = $('tlBulkBar');
  if (!bar) return;
  const n = estado.selectedRange ? estado.selectedRange.length : 0;
  bar.style.display = n >= 2 ? 'flex' : 'none';
  const lbl = $('tlBulkCount');
  if (lbl) lbl.textContent = n + (n === 1 ? ' nota selecionada' : ' notas selecionadas');
}

/* Arcos de ligadura (hammer-on/pull-off, art='ligado') e slide
   (art='slide') conectando notas ADJACENTES na mesma corda (a anterior
   termina exatamente onde a seguinte começa) — mesma convenção visual
   do braço (ver atualizarLigados em braco.js), só que aqui em
   coordenadas de tick/lane (centro a centro de cada bloco) em vez de
   pixel calibrado sobre a foto. Sólido = ligado · tracejado = slide (a
   timeline não tem eixo de altura pra desenhar a diagonal real do
   braço). Camada própria, sempre redesenhada do zero — nunca acumula
   por cima do render anterior. */
function desenharLigaduras(grid, order, ppt) {
  const SVGNS = 'http://www.w3.org/2000/svg';
  const ov = document.createElementNS(SVGNS, 'svg');
  ov.setAttribute('class', 'tl-lig-overlay');
  for (let s = 0; s < STRINGS.length; s++) {
    const li = order.indexOf(s);
    const notas = estado.events.filter(e => !e.rest && e.string === s).sort((a, b) => a.start - b.start);
    for (let k = 0; k < notas.length - 1; k++) {
      const a = notas[k], b = notas[k + 1];
      if (a.start + a.dur !== b.start) continue;   /* só liga notas realmente contíguas, sem vão */
      if (a.art !== 'ligado' && a.art !== 'slide') continue;
      const x1 = TL_LABEL_W + (a.start + a.dur / 2) * ppt;
      const x2 = TL_LABEL_W + (b.start + b.dur / 2) * ppt;
      const yBase = TL_TOP + li * LANE_H + 4;
      const topo = yBase - 7;
      const path = document.createElementNS(SVGNS, 'path');
      path.setAttribute('class', 'tl-lig-path' + (a.art === 'slide' ? ' slide' : ''));
      path.setAttribute('d', `M ${x1} ${yBase} Q ${(x1 + x2) / 2} ${topo} ${x2} ${yBase}`);
      ov.appendChild(path);
    }
  }
  grid.appendChild(ov);
}

/* Indicador de pontos do Cabeçote do Professor (decorativo): um ponto por
   tempo do compasso onde o cursor está agora. Chamado a cada
   renderTimeline(), então cobre troca de #timeSig, restauração de
   snapshot do professor e o carregamento inicial de um exercício.
   (O rack do Aluno não tem mais Compasso — virou só Velocidade.) */
function atualizarIndicadorCompasso(medidas) {
  const atual = medidas.find(m => estado.cursor >= m.startTick && estado.cursor < m.startTick + m.ticks) || medidas[medidas.length - 1];
  const el = $('compassoIndicador');
  if (el) el.innerHTML = Array.from({ length: atual.num }, () => '<span></span>').join('');
}

/* ================= Alça de duração (arrastar a borda do bloco) =================
   Estende/encurta a nota clicando e arrastando a extremidade direita do
   bloco, sem abrir nenhum menu — no modo padrão o resto do exercício
   desliza junto (mesma cascata de applyDurToSelected em edicao.js); com
   Alt segurado, só a própria nota muda (modo isolado). O arrasto todo
   vira UM único passo de desfazer nos dois modos. */

/* Durações que a alça pode assumir: EXATAMENTE as que a inserção manual
   pelo painel Ritmo produz — cada figura pura, pontuada e nas quiálteras
   oferecidas pelos botões do painel (3:2/6:4, 2:3, 5:4, 7:4, 9:8 — a
   duína 2:3 coincide com a pontuada). Nada de múltiplos livres de
   subdivisão (ex.: 1200 = 5 semicolcheias, sem figura única). */
const RAZOES_QUIALTERA = [[3, 2], [2, 3], [5, 4], [6, 4], [7, 4], [9, 8]];
const DURACOES_VALIDAS = [...new Set(FIGURAS.flatMap(f => [
  f.dur,
  Math.round(f.dur * 1.5),
  ...RAZOES_QUIALTERA.map(([n, m]) => Math.round(f.dur * m / n))
]))].sort((a, b) => a - b);

function durValidaMaisProxima(alvo) {
  let melhor = DURACOES_VALIDAS[0];
  for (const d of DURACOES_VALIDAS) if (Math.abs(d - alvo) < Math.abs(melhor - alvo)) melhor = d;
  return melhor;
}

function iniciarArrastoDuracao(ev, i) {
  if (ev.button !== 0 || estado.playing) return;   /* só botão esquerdo; nunca durante o playback */
  ev.preventDefault();
  ev.stopPropagation();   /* não deixa o mousedown "vazar" pro clique de seleção do bloco */
  const e0 = estado.events[i];
  if (!e0 || e0.rest) return;
  if (!iniciarResizeSelecionado(i)) return;
  const dur0 = e0.dur, startX = ev.clientX, ppt = pxPerTick();
  /* Alt segurado = modo ISOLADO (só esta nota muda; as seguintes ficam
     paradas — ver atualizarResizeSelecionado). Alternável em pleno
     arrasto: cada frame reaplica a partir dos originais. O indicador
     visual é a classe no body (anel roxo tracejado no bloco — ver
     body.resize-isolado em estilo.css). */
  let ultimaDur = dur0;
  const aplicar = (novaDur, isolado) => {
    ultimaDur = novaDur;
    document.body.classList.toggle('resize-isolado', isolado);
    atualizarResizeSelecionado(novaDur, isolado);
    renderTimeline();
  };
  const onMove = mv => {
    const deltaTicks = (mv.clientX - startX) / ppt;
    aplicar(durValidaMaisProxima(dur0 + deltaTicks), mv.altKey);
  };
  /* Alt pressionado/solto SEM mover o mouse também troca o modo na hora
     (preventDefault segura o foco do menu do navegador no keyup do Alt). */
  const onKey = kv => {
    if (kv.key !== 'Alt') return;
    kv.preventDefault();
    aplicar(ultimaDur, kv.type === 'keydown');
  };
  const onUp = () => {
    document.removeEventListener('mousemove', onMove);
    document.removeEventListener('mouseup', onUp);
    document.removeEventListener('keydown', onKey);
    document.removeEventListener('keyup', onKey);
    document.body.classList.remove('resize-isolado');
    finalizarResizeSelecionado();
    renderTimeline();
  };
  document.addEventListener('mousemove', onMove);
  document.addEventListener('mouseup', onUp);
  document.addEventListener('keydown', onKey);
  document.addEventListener('keyup', onKey);
}
