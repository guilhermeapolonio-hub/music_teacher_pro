/* ================= Braço do instrumento =================
   Braço FOTORREALISTA: a foto real de cada visão (src/assets/) é o
   elemento visível de verdade (.fb-foto), com as bolinhas de notas
   posicionadas por cálculo por cima dela — nunca em grade fixa (ver
   CLAUDE.md, seção Braço do instrumento — um ticket anterior tinha
   trocado essa direção pra um braço 100% CSS/SVG, revertido a pedido;
   ver Changelog no fim deste comentário). A calibração em fração de
   pixel (ver INSTRUMENTS em instrumentos.js, campo calibracao — por
   instrumento, não mais uma constante local aqui) é a fonte de
   verdade de POSIÇÃO das bolinhas/hitboxes/arcos sobre a foto. Duas
   visões: 'player' (instrumentista) e 'teacher' (professor de frente /
   aluno) — cada uma com sua própria calibração e sua própria foto; a
   troca de visão recalcula tudo (inclusive a ordem das cordas, via
   stringOrder()). */

import { $ } from './dom.js';
import { STRINGS, TPB, MAX_FRET, noteName, intervaloDe, rhSimbolo, tecSimbolo, artSimbolo } from './modelo.js';
import { estado, stringOrder, emModoAluno } from './estado.js';
import { placeNote } from './edicao.js';
import { INSTRUMENTS } from './instrumentos.js';

const SVGNS = 'http://www.w3.org/2000/svg';

/* Dados do instrumento ATIVO (afinação/textura/calibração — ver
   instrumentos.js). Fallback pro baixo se o instrumento ativo não
   tiver calibração ainda (violão/guitarra hoje) — mesma rede de
   segurança de setInstrumento() em modelo.js, nunca deixa o braço
   tentar desenhar sem foto. */
const dadosInstrumento = () => (INSTRUMENTS[estado.instrumentoAtivo] || {}).calibracao ? INSTRUMENTS[estado.instrumentoAtivo] : INSTRUMENTS.baixo;

/* Calibração (fração de pixel) da foto da visão ATIVA ('player'/
   'teacher') do instrumento ativo — ver comentário completo da
   estrutura em instrumentos.js (INSTRUMENTS.*.calibracao). */
const calibracaoAtual = () => dadosInstrumento().calibracao[estado.view] || dadosInstrumento().calibracao.player;

/* ---- Física da escala (Scale Length): distância acumulada da pestana
   até a casa n, em fração do comprimento de escala total — fórmula
   padrão de luthieria: d(n) = 1 - 2^(-n/12). ---- */
const distEscala = n => 1 - Math.pow(2, -n / 12);
const D21 = distEscala(MAX_FRET);

/* ---- Capotraste (estado.capotraste, config por exercício) ----
   Convenção do app (a mesma de cifra/tab impressa com capo, ver
   modelo.js): todo `f` que circula em eventos/células/régua é RELATIVO
   ao capo — casa física = f + capo. O offset entra UMA vez, aqui nas
   primitivas de geometria (tDaCasa/wireFracX e os ramos f<=0 de
   limitesCasaX/fracX), e todas as camadas (células, bolinhas, régua,
   mapa, zoom, arcos) herdam a posição física certa sem mudar nenhum
   call site. Sem capo (0), tudo se reduz às fórmulas de sempre. */
const capoAtivo = () => estado.capotraste || 0;

/* Última casa RELATIVA utilizável — o braço físico não cresce com o
   capo, então as casas relativas disponíveis encolhem (MAX_FRET-capo). */
const maxCasaRelativa = () => MAX_FRET - capoAtivo();

/* Posição ao longo do braço (0 = pestana, 1 = casa 21), calculada a
   partir da física real da escala — não é um valor por casa chumbado.
   Casa 0 fica na própria pestana (ou na barra do capo, com capotraste);
   as demais, centralizadas entre a casa anterior e a casa f (onde o
   dedo realmente pisa a corda). `f` relativo ao capo — ver acima. */
function tDaCasa(f) {
  const ff = f + capoAtivo();
  if (ff <= 0) return 0;
  if (f <= 0) return distEscala(ff) / D21;   /* casa 0 relativa: exatamente na barra do capo */
  return (distEscala(ff - 1) + distEscala(ff)) / (2 * D21);
}

/* Posição X (fração da imagem) de um ponto t — interpola entre os dois
   pontos calibrados (pestana e casa 21) pela física da escala. */
function fracXDoT(cal, t) {
  return cal.OFFSET_NUT_X + (cal.OFFSET_FRET21_X - cal.OFFSET_NUT_X) * t;
}

/* Posição X (fração da imagem) da barra de metal do traste f (f=0 é a
   própria pestana). Usa cal.customFrets[f] quando existe — correção
   pontual sobre a foto real, só onde a fórmula pura (que assume câmera
   perfeitamente ortogonal) não bate por causa da perspectiva da foto —
   e cai para a fórmula de escala em todos os outros trastes. */
function wireFracX(cal, f) {
  const ff = f + capoAtivo();   /* f relativo → traste FÍSICO (customFrets é indexado por traste físico) */
  if (ff <= 0) return cal.OFFSET_NUT_X;
  if (cal.customFrets && cal.customFrets[ff] != null) return cal.customFrets[ff];
  return fracXDoT(cal, distEscala(ff) / D21);
}

/* Limites [xEsq, xDir] (fração da imagem) da casa f — a barra de metal
   ANTERIOR e a SEGUINTE, usadas para a hitbox (área clicável) cobrir a
   casa inteira, não só o ponto da nota. Casa 0 (corda solta) não tem
   barra anterior real: espelha a largura de fato da casa 1 (já com
   eventual correção pontual) para trás da pestana, só para dar uma
   área clicável. */
function limitesCasaX(cal, f) {
  if (f <= 0) {
    /* wireFracX(cal, 0) = pestana OU barra do capo (capo-aware) — sem
       capo, idêntico ao cal.OFFSET_NUT_X de sempre. */
    const w0 = wireFracX(cal, 0);
    const largura1 = wireFracX(cal, 1) - w0;
    return [w0 - largura1, w0];
  }
  return [wireFracX(cal, f - 1), wireFracX(cal, f)];
}

/* Posição X (fração da imagem) do CENTRO de uma casa/nota — ponto médio
   entre as barras de metal anterior e seguinte (já com eventual
   correção pontual de cada uma). */
function fracX(cal, f) {
  if (f <= 0) return wireFracX(cal, 0);   /* pestana ou barra do capo — capo-aware, idêntico sem capo */
  return (wireFracX(cal, f - 1) + wireFracX(cal, f)) / 2;
}

/* Posição Y (fração da imagem) de uma corda num ponto t — interpola o
   leque (taper) entre a pestana e a casa 21 com o mesmo parâmetro t, já
   que a corda é reta (a posição Y varia linearmente com a distância
   real percorrida ao longo do braço). */
function fracYDoT(cal, rowIdx, t) {
  const y0 = cal.CORDAS_Y_NUT[rowIdx], y1 = cal.CORDAS_Y_BRIDGE[rowIdx];
  return y0 + (y1 - y0) * t;
}

/* Posição Y (fração da imagem) do CENTRO de uma corda numa casa/nota. */
function fracY(cal, rowIdx, f) {
  return fracYDoT(cal, rowIdx, tDaCasa(f));
}

/* Faixa vertical [yTop, yBot] de uma corda (rowIdx) na hitbox de uma
   casa: a altura do braço naquele ponto é dividida entre as cordas
   pelos pontos médios até a corda vizinha (genérico para N cordas —
   não chumbado em 4, para preparar 5 cordas no futuro). A corda do
   topo/base extrapola meia distância para fora, para não deixar uma
   faixa "órfã" nas bordas do braço. */
function bandaY(centros, rowIdx) {
  const n = centros.length;
  const atual = centros[rowIdx];
  const cima = rowIdx === 0 ? atual - (centros[1] - centros[0]) / 2 : (centros[rowIdx - 1] + atual) / 2;
  const baixo = rowIdx === n - 1 ? atual + (centros[n - 1] - centros[n - 2]) / 2 : (atual + centros[rowIdx + 1]) / 2;
  return [cima, baixo];
}

/* Célula (hitbox clicável) de uma corda/casa: cobre a casa INTEIRA —
   da barra de metal anterior até a seguinte no eixo X, e a faixa
   daquela corda (até o meio das cordas vizinhas) no eixo Y — para que
   clicar em qualquer ponto da casa/corda selecione a nota. A bolinha
   (.nota-marca) fica centralizada dentro dessa hitbox no ponto exato
   calculado por fracX/fracY, ancorada por transform:translate(-50%,-50%)
   (nunca por margem), independente do tamanho da hitbox. */
function criarCelula(cal, si, rowIdx, f, centrosY) {
  const c = document.createElement('div');
  c.className = 'cell';
  c.dataset.s = si; c.dataset.f = f;

  const [xA, xB] = limitesCasaX(cal, f);
  const xLo = Math.min(xA, xB), xHi = Math.max(xA, xB);
  c.style.left = (xLo * 100) + '%';
  c.style.width = ((xHi - xLo) * 100) + '%';

  const [yTop, yBot] = bandaY(centrosY, rowIdx);
  c.style.top = (yTop * 100) + '%';
  c.style.height = ((yBot - yTop) * 100) + '%';

  const marca = document.createElement('div');
  marca.className = 'nota-marca';
  const xNota = fracX(cal, f);
  const xPct = xHi !== xLo ? ((xNota - xLo) / (xHi - xLo)) * 100 : 50;
  const yPct = yBot !== yTop ? ((centrosY[rowIdx] - yTop) / (yBot - yTop)) * 100 : 50;
  marca.style.left = xPct + '%';
  marca.style.top = yPct + '%';
  marca.innerHTML = `<div class="dot">${noteName(si, f)}</div><span class="rhb"></span><span class="artb"></span>`;
  c.appendChild(marca);

  c.addEventListener('click', ev => placeNote(si, f, c, ev.shiftKey));
  return c;
}

/* ---- Régua "N° das Casas" (opção de visualização do cabeçalho) ----
   Uma numeração 1..MAX_FRET (o app tem 21 casas reais — modelo.js — não
   as 24 de um braço genérico) centralizada sobre cada casa, usando a
   MESMA fracX() das bolinhas — nunca posição fixa por casa. Vive num
   elemento próprio (#fbRegua), fora de #fretboard, para ficar "acima da
   borda superior do braço" (a foto ocupa #fretboard de ponta a ponta). */
function buildRegua(cal) {
  const regua = $('fbRegua');
  if (!regua) return;
  regua.innerHTML = '';
  /* Com capotraste, a numeração é RELATIVA ao capo (fracX já posiciona
     na casa física certa) e para em maxCasaRelativa — as casas físicas
     abaixo do capo ficam sem número (região sombreada, ver
     buildFretboard). Sem capo: 1..MAX_FRET de sempre. */
  for (let f = 1; f <= maxCasaRelativa(); f++) {
    const lbl = document.createElement('span');
    lbl.style.left = (fracX(cal, f) * 100) + '%';
    lbl.textContent = f;
    regua.appendChild(lbl);
  }
}

/* ---- "Mapa Completo" (opção de visualização do cabeçalho) ----
   Marcadores translúcidos em toda posição de nota do braço (todas as
   cordas, casas 0..MAX_FRET) — camada de referência independente das
   bolinhas de edição/playback, construída com os mesmos fracX/fracY.
   Diâmetro NUNCA fixo: cada casa fica mais estreita que a anterior pela
   física real da escala (distEscala), então uma bolinha de tamanho único
   se encostaria/sobreporia nas casas altas (12–21). Em vez disso, o
   diâmetro de cada COLUNA de casa é uma fração da largura real (em px)
   daquela casa — sempre com respiro entre vizinhas — com piso (nunca
   fica ilegível) e teto (nunca maior que a bolinha verde ativa) definidos
   em CALC_MAPA abaixo. */
const CALC_MAPA = { fracLargura: 0.62, min: 9, max: 16, fracFonte: 0.5625, fonteMin: 7, fonteMax: 9 };

function buildMapaCompleto(cal, order) {
  const camada = document.createElement('div');
  camada.className = 'fb-mapa';
  const fb = $('fretboard');
  const larguraPx = fb.getBoundingClientRect().width || cal.imgW;
  for (let f = 0; f <= maxCasaRelativa(); f++) {
    const [xA, xB] = limitesCasaX(cal, f);
    const larguraCasaPx = Math.abs(xB - xA) * larguraPx;
    const diametro = Math.min(CALC_MAPA.max, Math.max(CALC_MAPA.min, larguraCasaPx * CALC_MAPA.fracLargura));
    const fonte = Math.min(CALC_MAPA.fonteMax, Math.max(CALC_MAPA.fonteMin, diametro * CALC_MAPA.fracFonte));
    const centrosY = order.map((si, rowIdx) => fracY(cal, rowIdx, f));
    order.forEach((si, rowIdx) => {
      const dot = document.createElement('div');
      dot.className = 'fb-mapa-dot';
      dot.dataset.s = si; dot.dataset.f = f;
      dot.style.left = (fracX(cal, f) * 100) + '%';
      dot.style.top = (centrosY[rowIdx] * 100) + '%';
      dot.style.width = diametro.toFixed(1) + 'px';
      dot.style.height = diametro.toFixed(1) + 'px';
      dot.style.fontSize = fonte.toFixed(1) + 'px';
      dot.textContent = estado.labelMode === 'vazio' ? '' : noteName(si, f);
      camada.appendChild(dot);
    });
  }
  return camada;
}

/* Reflete estado.labelMode no texto dos pontos do Mapa Completo (camada
   .fb-mapa, à parte do sistema de células marcadas/textoDisco — ver
   buildMapaCompleto acima) — chamado a cada atualizarBracoEdicao() pra
   não deixar o nome da nota vazar quando o modo Vazio está ativo, sem
   precisar reconstruir a camada inteira (geometria já calculada, só o
   texto muda). */
function atualizarTextoMapaCompleto() {
  document.querySelectorAll('.fb-mapa-dot').forEach(dot => {
    dot.textContent = estado.labelMode === 'vazio' ? '' : noteName(+dot.dataset.s, +dot.dataset.f);
  });
}

/* Aplica a visibilidade atual dos dois toggles (chamado a cada
   buildFretboard, para sobreviver à troca de Visão/Região). */
function atualizarVisibilidadeOpcoes() {
  const wrap = document.querySelector('.fret-wrap');
  if (wrap) wrap.classList.toggle('sem-regua', !estado.mostrarNumCasas);
  const fb = $('fretboard');
  if (fb) fb.classList.toggle('mapa-completo', !!estado.mostrarMapaCompleto);
}

/* Alterna "N° das Casas"/"Mapa Completo" sem reconstruir o braço
   inteiro — chamado pelos toggles do cabeçalho (controles.js). */
export function atualizarNumCasas() { atualizarVisibilidadeOpcoes(); }
export function atualizarMapaCompleto() { atualizarVisibilidadeOpcoes(); }

/* ================= Zoom / Foco de Casas =================
   Zoom: NÃO mexe em quais células existem (estado.fretLo/fretHi
   continuam travados em 0..MAX_FRET — o Professor sempre pode clicar em
   qualquer casa pra escrever, mesmo com um zoom "Região Básica" ativo)
   nem reconstrói o braço — é só um transform CSS aplicado a UM wrapper
   (.fb-zoom-stage, ver buildFretboard) que contém TODAS as camadas
   juntas (foto/notas/mapa/overlay), na mesma calibração fracX das
   notas, então tudo escala/desliza em perfeita sincronia — a foto
   (background-image) escala tão nítido quanto qualquer imagem CSS
   ampliada pelo navegador (mesmo mecanismo de sempre, não perde
   qualidade além do que a resolução original da foto já permite). */
/* 'agudos' NÃO entra aqui como array estático: MAX_FRET é um `let`
   (varia por instrumento — ver modelo.js/instrumentos.js), mas este
   objeto é construído uma vez só, na avaliação do módulo — que sempre
   roda ANTES de main.js chamar setInstrumento() (ordem de avaliação de
   import do ES modules: braco.js importa MAX_FRET de modelo.js, então
   é avaliado durante a fase de import, antes do corpo de main.js
   rodar). Um `agudos: [12, MAX_FRET]` aqui ficaria PRA SEMPRE preso no
   valor do Baixo (21), mesmo depois de trocar de instrumento — por
   isso 'agudos' é resolvido à parte, na hora do uso (aplicarZoomBraco
   abaixo), lendo o MAX_FRET ao vivo. */
const ZOOM_PRESETS = {
  completa: null,             /* sem recorte — mesmo intervalo pleno de sempre */
  basica: [0, 5],
  central: [5, 12]
};

/* Limites [xEsq, xDir] (fração da imagem, sempre xEsq<xDir) da REGIÃO
   entre as casas fretoStart..fretoEnd — mesma calibração wireFracX das
   hitboxes; funciona em qualquer visão (X pode estar invertido entre
   player/teacher, daí o min/max no final). */
function limitesRegiao(cal, fretoStart, fretoEnd) {
  const x0 = fretoStart <= 0 ? wireFracX(cal, 0) : wireFracX(cal, fretoStart - 1);   /* capo-aware, idêntico sem capo */
  const x1 = wireFracX(cal, fretoEnd);
  return [Math.min(x0, x1), Math.max(x0, x1)];
}

/* "Auto-Focus": intervalo de casas realmente usado no exercício ativo
   (estado.events) — sem notas, cai pra "completa" (nada pra enquadrar). */
function limitesAutoFoco(cal) {
  const usadas = estado.events.filter(e => !e.rest).map(e => e.fret);
  if (!usadas.length) return null;
  const min = Math.min(...usadas), max = Math.max(...usadas);
  return limitesRegiao(cal, min, max);
}

/* Calcula e aplica o transform de zoom no wrapper .fb-zoom-stage —
   fórmula: scale(S) translate(-x0*100%, Ty%), origin (0,0), onde
   S = 1/(x1-x0) enquadra a região inteira na largura da caixa, e Ty
   recentraliza verticalmente o conteúdo (que também cresce S× na
   vertical, já que é um scale uniforme — nunca escala X/Y diferente,
   senão a madeira/inlays circulares distorceriam pra oval). */
export function aplicarZoomBraco() {
  const stage = document.querySelector('#fretboard .fb-zoom-stage');
  const regua = $('fbRegua');
  if (!stage) return;
  const cal = calibracaoAtual();
  const range = estado.zoomFoco === 'auto' ? null
    : estado.zoomFoco === 'agudos' ? [12, maxCasaRelativa()]   /* lido ao vivo — ver comentário em ZOOM_PRESETS acima; teto encolhe com capotraste */
    : ZOOM_PRESETS[estado.zoomFoco];
  const preset = estado.zoomFoco === 'auto' ? limitesAutoFoco(cal)
    : (range ? limitesRegiao(cal, range[0], range[1]) : null);
  const fb = $('fretboard');
  const limpar = () => {
    stage.style.transform = ''; stage.style.transformOrigin = '';
    if (regua) { regua.style.transform = ''; regua.style.transformOrigin = ''; }
    aplicarJanelaVertical(fb, stage, cal, corteEfetivo(cal, 1));
  };
  if (!preset) { limpar(); atualizarLigados(); return; }
  const [x0, x1] = preset;
  const largura = x1 - x0;
  if (largura <= 0.001) { limpar(); atualizarLigados(); return; }
  const S = 1 / largura;
  aplicarJanelaVertical(fb, stage, cal, corteEfetivo(cal, S));
  const Ty = (1 - S) / (2 * S) * 100;   /* recentraliza verticalmente após o scale uniforme */
  stage.style.transformOrigin = '0 0';
  stage.style.transform = `scale(${S.toFixed(4)}) translate(${(-x0 * 100).toFixed(3)}%, ${Ty.toFixed(3)}%)`;
  /* #fbRegua (numeração das casas) mora FORA de #fretboard (irmão em
     .fret-wrap) — mesmo eixo X só, sem recentralização vertical (é uma
     tira fina de uma linha só), pra os números continuarem alinhados
     com as casas ampliadas. */
  if (regua) {
    regua.style.transformOrigin = '0 0';
    regua.style.transform = `scaleX(${S.toFixed(4)}) translateX(${(-x0 * 100).toFixed(3)}%)`;
  }
  atualizarLigados();   /* remede a posição real dos discos (já pós-zoom) e redesenha os arcos/feixes */
}

/* Chamado pelo seletor de zoom do cabeçalho (controles.js) — não
   precisa reconstruir o braço, só reaplicar o transform. */
export function atualizarZoomBraco() { aplicarZoomBraco(); }

/* Breve reforço do glow neon do disco no instante do dedilhado/clique —
   reaproveita o MESMO burst que o clique de escrita já usa (.cell.pulse
   + @keyframes placedDot em estilo.css, ver preencherCelula/edicao.js),
   em vez de inventar uma classe/keyframe paralela. Um único remove+
   reflow+add reinicia a animação mesmo se a mesma célula já estivesse
   pulsando (retrigger). Chamada tanto pelo clique de escrita
   (edicao.js/placeNote) quanto pelo instante em que uma nota passa a
   "tocando" no playback (ver atualizarBracoPlayback abaixo). */
export function vibrarCorda(s, f) {
  const cell = cellOf(s, f);
  if (!cell) return;
  cell.classList.remove('pulse'); void cell.offsetWidth; cell.classList.add('pulse');
}

/* Fração da ALTURA da foto cortada em cada borda (topo e base) da
   janela do braço — esconde o corpo do instrumento e aproxima as
   cordas. Vale pros 3 instrumentos (cordas sempre em Y≈0.37–0.63 das
   fotos calibradas); se uma foto futura tiver cordas fora dessa banda,
   reduzir aqui ou tratar por instrumento. */
const CORTE_VERTICAL = 0.18;

/* Corte efetivo pra um fator de zoom S: o zoom amplia o conteúdo
   também na vertical (scale uniforme), então a janela cheia de hoje já
   era JUSTA nos presets mais fechados (ex.: Região Central, S≈3.4) —
   com o corte fixo as cordas externas sairiam da janela. Afrouxa o
   corte conforme S cresce, garantindo que a banda das cordas (lida da
   calibração, + folga pro disco) sempre caiba: (1-2c) ≥ S·banda. */
function corteEfetivo(cal, S) {
  const desvios = [...cal.CORDAS_Y_NUT, ...cal.CORDAS_Y_BRIDGE].map(y => Math.abs(y - 0.5));
  const banda = 2 * (Math.max(...desvios) + 0.03);
  return Math.max(0, Math.min(CORTE_VERTICAL, (1 - S * banda) / 2));
}

/* Aplica a geometria da "janela": #fretboard fica mais baixo
   (aspect-ratio reduzido; overflow:hidden já no CSS) e o stage inteiro
   (foto + bolinhas + mapa, mesma calibração) mantém a proporção NATIVA
   da foto — maior que a janela e deslocado pra cima. Recorte simétrico
   que esconde o corpo do instrumento sem nunca usar
   background-size:cover (desalinharia a calibração em pixel; ver
   CLAUDE.md). top+height inline vencem o bottom do inset:0 do CSS
   (over-constraint do posicionamento absoluto); com o recorte
   simétrico o centro do stage coincide com o centro da janela, então a
   recentralização vertical do zoom (Ty em aplicarZoomBraco) continua
   exata sem mudança na fórmula. */
function aplicarJanelaVertical(fb, stage, cal, corte) {
  const visivel = 1 - 2 * corte;
  fb.style.aspectRatio = `${cal.imgW} / ${cal.imgH * visivel}`;
  stage.style.height = `${(100 / visivel).toFixed(4)}%`;
  stage.style.top = `${(-corte / visivel * 100).toFixed(4)}%`;
}

/* Monta o braço: a foto real (.fb-foto) é o elemento VISÍVEL de verdade
   + bolinhas de notas por cima, todas usando a MESMA calibração
   fracX/fracY, então nunca desalinham entre si.
   UMA camada de background na .fb-foto: a foto da visão ativa (100%
   100% — precisa preencher a caixa de ponta a ponta, é o que a
   calibração em pixel pressupõe). A textura fundo_baixo.png que
   vivia numa 2ª camada atrás dela saiu (redesign — cor sólida da
   ilha, ver .braco-panel em estilo.css): onde a foto tiver
   transparência (visão Instrumentista), agora aparece a cor sólida
   da ilha por trás (nenhum elemento entre .fb-foto e .braco-panel
   pinta fundo próprio — ver #fretboard/.fb-zoom-stage em estilo.css). */
export function buildFretboard() {
  const fb = $('fretboard');
  fb.innerHTML = '';
  const cal = calibracaoAtual();

  const order = stringOrder();

  /* .fb-zoom-stage: wrapper único pra TODAS as camadas — o zoom (ver
     aplicarZoomBraco) aplica um único transform aqui, mantendo
     foto/notas/mapa/overlay perfeitamente sincronizados (todos nasceram
     da mesma calibração fracX/fracY, então escalam/deslizam juntos sem
     qualquer cálculo extra por camada). */
  const stage = document.createElement('div');
  stage.className = 'fb-zoom-stage';
  /* Geometria da janela vertical (recorte do corpo do instrumento):
     aplicada aqui pro primeiro layout e reaplicada por aplicarZoomBraco
     (chamado no fim desta função) com o corte efetivo do zoom ativo. */
  aplicarJanelaVertical(fb, stage, cal, corteEfetivo(cal, 1));

  const foto = document.createElement('div');
  foto.className = 'fb-foto';
  foto.style.backgroundImage = `url("${cal.bg}")`;
  stage.appendChild(foto);

  /* Capotraste ativo: região física entre a pestana real e a barra do
     capo fica sombreada (casas bloqueadas, não-tocáveis) + uma barra
     visual do capo — camadas logo acima da foto, abaixo das notas.
     wireFracX(cal, -capo) = pestana física; wireFracX(cal, 0) = capo. */
  const capo = capoAtivo();
  if (capo > 0) {
    const xNut = wireFracX(cal, -capo), xCapo = wireFracX(cal, 0);
    const lo = Math.min(xNut, xCapo), hi = Math.max(xNut, xCapo);
    const bloq = document.createElement('div');
    bloq.className = 'fb-capo-bloqueio';
    bloq.style.left = (lo * 100) + '%';
    bloq.style.width = ((hi - lo) * 100) + '%';
    stage.appendChild(bloq);
    const barra = document.createElement('div');
    barra.className = 'fb-capo-barra';
    barra.style.left = (xCapo * 100) + '%';
    /* Altura/posição vertical: da corda mais AGUDA à mais GRAVE (nunca a
       foto inteira) — CORDAS_Y_NUT é sempre crescente topo→base, em
       QUALQUER visão (convenção documentada acima), então [0] e [last]
       já são exatamente topo/base da faixa de cordas. */
    const yTop = cal.CORDAS_Y_NUT[0], yBot = cal.CORDAS_Y_NUT[cal.CORDAS_Y_NUT.length - 1];
    barra.style.top = (yTop * 100) + '%';
    barra.style.height = ((yBot - yTop) * 100) + '%';
    /* Largura proporcional à casa física onde o capo está (fina, como
       uma presilha real — nunca um bloco dominante): a mesma distância
       wireFracX usada pra desenhar a hitbox dessa casa, encolhida. */
    const larguraCasaFisica = Math.abs(xCapo - wireFracX(cal, -1));
    barra.style.width = (larguraCasaFisica * 0.22 * 100) + '%';
    barra.title = 'Capotraste — casa física ' + capo;
    stage.appendChild(barra);
  }

  const notas = document.createElement('div');
  notas.className = 'fb-notas';
  for (let f = estado.fretLo; f <= Math.min(estado.fretHi, maxCasaRelativa()); f++) {
    const centrosY = order.map((si, rowIdx) => fracY(cal, rowIdx, f));
    order.forEach((si, rowIdx) => notas.appendChild(criarCelula(cal, si, rowIdx, f, centrosY)));
  }
  stage.appendChild(notas);
  stage.appendChild(buildMapaCompleto(cal, order));
  buildRegua(cal);

  fb.appendChild(stage);

  /* overlay SVG (arcos de ligado): FORA da .fb-zoom-stage, de propósito
     — ele se desenha em coordenadas de PIXEL REAL já pós-zoom (ver
     posicaoDot(), que lê getBoundingClientRect() do disco já
     renderizado); se estivesse dentro do stage, o transform de zoom
     escalaria essas coordenadas de novo (zoom em dobro nos arcos). Por
     isso aplicarZoomBraco() sempre chama atualizarLigados() de novo
     depois de mudar o zoom — os arcos são remedidos na posição nova. */
  const ov = document.createElementNS(SVGNS, 'svg');
  ov.setAttribute('class', 'lig-overlay'); ov.id = 'ligOverlay';
  fb.appendChild(ov);

  atualizarVisibilidadeOpcoes();
  aplicarZoomBraco();
  atualizarBracoEdicao();   /* braço limpo; só a nota selecionada aparece, se houver */
}

/* Célula do braço para uma corda/casa. */
export const cellOf = (s, f) => document.querySelector(`.cell[data-s="${s}"][data-f="${f}"]`);

/* Posição real (em pixels, relativa ao #fretboard) do CENTRO da
   bolinha dentro de uma célula — usa o retângulo renderizado de
   verdade (não o tamanho/posição da hitbox, que agora cobre a casa
   inteira), para as animações (slide, arcos de ligado) partirem do
   ponto visual exato da nota. */
function posicaoDot(cell) {
  const dot = cell.querySelector('.dot');
  const rf = $('fretboard').getBoundingClientRect();
  const rd = dot.getBoundingClientRect();
  return { x: rd.left - rf.left + rd.width / 2, y: rd.top - rf.top + rd.height / 2 };
}

/* Classes de articulação usadas nas micro-animações do disco.
   art-reverse-bend/art-tapping: exclusivos de Violão/Guitarra (ver
   estilo.css) — autorizado por ticket explícito (Técnicas unificadas +
   Bend/Reverse Bend/Tapping), única mudança deste arquivo na tarefa. */
const ART_CLASSES = ['art-slide', 'art-ligado', 'art-vibrato', 'art-bend', 'art-reverse-bend', 'art-tapping'];

/* Classes do visual neon "Pulse Effect" (ver referencia/pulse-effect-tecnicas.png) —
   uma por nota, aplicada no .cell junto das demais. */
const TECNICA_CLASSES = ['tecnica-normal', 'tecnica-vibrato', 'tecnica-ligado', 'tecnica-slide', 'tecnica-slap', 'tecnica-pop', 'tecnica-palmmute', 'tecnica-ghost'];

/* Técnica visual predominante da nota: ghost é sua própria categoria
   (prioridade máxima), depois o ataque da mão direita (slap/pop/palm
   mute — roxo exclusivo), depois a articulação da mão esquerda
   (vibrato/ligado/slide); sem nenhuma delas, o disco usa o pulso neon
   verde padrão ("normal"). */
function tecnicaDe(e) {
  if (e.ghost) return 'tecnica-ghost';
  if (e.tec === 'S') return 'tecnica-slap';
  if (e.tec === 'Pop') return 'tecnica-pop';
  if (e.tec === 'PM') return 'tecnica-palmmute';
  if (e.art === 'ligado') return 'tecnica-ligado';
  if (e.art === 'slide') return 'tecnica-slide';
  if (e.art === 'vibrato') return 'tecnica-vibrato';
  return 'tecnica-normal';
}

/* Badge da mão direita no canto da célula: mostra a técnica de ataque
   quando houver (S/P/PM — mais distintiva) e, senão, o dedo/palhetada. */
const rhBadgeTexto = e => e.tec ? tecSimbolo(e.tec) : rhSimbolo(e.rh);

/* Texto exibido dentro do disco de uma nota, conforme o modo de rótulo.
   'vazio': nenhum texto, nem mesmo o X do ghost — só a bolinha/estilo
   (cor, contorno, pulso) sobra como informação visual. */
function textoDisco(e) {
  if (estado.labelMode === 'vazio') return '';
  if (e.ghost) return 'X';
  if (estado.labelMode === 'notas') return noteName(e.string, e.fret);
  if (estado.labelMode === 'intervalos') return intervaloDe(e.string, e.fret, parseInt($('scaleRoot').value) || 0);
  return e.lh ? e.lh : noteName(e.string, e.fret);   /* dedos (padrão): dedo ME, ou o nome da nota */
}

/* Troca o modo de rótulo dos discos e re-renderiza (sem resetar a música). */
export function setLabelMode(modo) {
  estado.labelMode = modo;
  atualizarBracoEdicao();
}

/* Reflete estado.labelMode nos botões [ Dedos | Notas | Intervalos | Vazio ]
   do Cabeçote — chamado a cada atualizarBracoEdicao() pra cobrir tanto o
   clique manual (já tratado no próprio listener em controles.js) quanto
   os resets programáticos pra 'vazio' (carregar/limpar exercício, ver
   biblioteca.js/edicao.js/modo.js): nenhum desses precisa importar esta
   função, só mudar estado.labelMode — a UI se sincroniza sozinha aqui. */
function sincronizarLabelSegUI() {
  document.querySelectorAll('#labelSeg button').forEach(b =>
    b.classList.toggle('on', b.dataset.label === estado.labelMode));
}

/* ---- Preview de referência de escala (Cabeçote › "Ver no braço") ----
   Camada independente das classes de edição (marcada/foco/etc.) —
   preencherCelula/limparCelula/limparCelulas nunca tocam nela. Guarda a
   última chamada em `previewAtual` pra poder se redesenhar sozinha depois
   de buildFretboard() (troca de Visão/Região recria todas as células do
   zero) — ver o gancho em atualizarBracoEdicao() acima. */
let previewAtual = null;   /* { ocorrencias:[{s,f}], rootPc } | null */

export function mostrarEscalaNoBraco(ocorrencias, rootPc) {
  previewAtual = { ocorrencias, rootPc };
  limparEscalaNoBraco(false);
  ocorrencias.forEach(({ s, f }) => {
    const cell = cellOf(s, f);
    if (!cell) return;
    const pc = (STRINGS[s].open + f) % 12;
    cell.classList.add(pc === rootPc ? 'escala-raiz' : 'escala-tom');
  });
}

export function limparEscalaNoBraco(esquecerPreview = true) {
  document.querySelectorAll('.cell.escala-raiz,.cell.escala-tom').forEach(c => c.classList.remove('escala-raiz', 'escala-tom'));
  if (esquecerPreview) previewAtual = null;
}

/* ---- Braço limpo (edição): foco transitório de uma nota ---- */
let focoKey = null;     /* 's:f' do disco em foco na edição, ou null */
let focoTimers = [];    /* timers de fade pendentes */

function cancelarTimersFoco() { focoTimers.forEach(clearTimeout); focoTimers = []; }

const cellPorChave = k => { const [s, f] = k.split(':'); return cellOf(+s, +f); };

/* Devolve UMA célula ao estado neutro. */
function limparCelula(c) {
  c.classList.remove('marcada', 'ghost', 'playing', 'foco', 'saindo', 'pulse', 'proxima-imediata', 'pestana-b', ...ART_CLASSES, ...TECNICA_CLASSES);
  const d = c.querySelector('.dot');
  d.style.opacity = ''; d.style.transform = '';
  d.textContent = noteName(+c.dataset.s, +c.dataset.f);
  c.querySelector('.rhb').textContent = '';
  const ab = c.querySelector('.artb'); if (ab) ab.textContent = '';
}

/* Braço completamente limpo (nenhum disco visível). */
function limparCelulas() {
  document.querySelectorAll('.cell.marcada,.cell.playing,.cell.foco').forEach(limparCelula);
  focoKey = null;
}

/* Preenche a célula de uma nota (rótulo, técnica, articulação, ghost). */
function preencherCelula(cell, e) {
  cell.classList.add('marcada');
  cell.classList.toggle('ghost', !!e.ghost);
  cell.classList.toggle('pestana-b', e.lh === 'B');   /* dedo "B" (pestana): barra sob o disco, ver .pestana-b em estilo.css */
  ART_CLASSES.forEach(cl => cell.classList.toggle(cl, cl === 'art-' + e.art));
  const tecnica = tecnicaDe(e);
  TECNICA_CLASSES.forEach(cl => cell.classList.toggle(cl, cl === tecnica));
  cell.querySelector('.dot').textContent = textoDisco(e);
  cell.querySelector('.rhb').textContent = rhBadgeTexto(e);
  const ab = cell.querySelector('.artb'); if (ab) ab.textContent = artSimbolo(e.art);
}

/* Em playback "de verdade" (com exercício) a edição não mexe no braço;
   no metrônomo solto o braço continua em modo edição. */
const emPlaybackVisual = () => estado.playing && !estado.metroOnly;

/* Edição (player parado): o braço fica COMPLETAMENTE limpo — a linha do
   tempo é o mapa completo. Só a nota selecionada acende (neon) e, ao
   desmarcar, faz fade-out suave. Chamado a cada renderTimeline.
   Modo Aluno: não há seleção manual de nota nem playback rodando aqui
   (isso é atualizarBracoPlayback, chamado à parte durante o Tocar) —
   o braço fica limpo também, nunca com o exercício inteiro aceso de
   uma vez (só a nota tocando, uma de cada vez, durante o playback). */
export function atualizarBracoEdicao() {
  sincronizarLabelSegUI();
  atualizarTextoMapaCompleto();
  /* Auto-Focus: o intervalo de casas usadas muda a cada nota escrita/
     apagada — reaplica o zoom aqui (que já rechama atualizarLigados()
     por dentro) em vez de só atualizarLigados() sozinho, senão o
     enquadramento ficaria sempre um passo atrasado em relação à
     última edição. Nos outros modos de zoom (fixos) é um no-op barato. */
  if (estado.zoomFoco === 'auto') aplicarZoomBraco();
  else atualizarLigados();
  if (emPlaybackVisual()) return;   /* o frame do playback cuida do braço */
  if (previewAtual && !emModoAluno()) mostrarEscalaNoBraco(previewAtual.ocorrencias, previewAtual.rootPc);
  cancelarTimersFoco();
  if (emModoAluno()) {
    limparCelulas();   /* parado: braço limpo — só a posição tocando acende (ver atualizarBracoPlayback), nunca o exercício inteiro de uma vez */
    return;
  }
  const sel = estado.selectedEv !== null ? estado.events[estado.selectedEv] : null;
  const alvo = sel && !sel.rest ? sel : null;
  if (!alvo && focoKey) {           /* desmarcou: fade-out suave, depois limpa */
    const c = document.querySelector('.cell.foco');
    if (c) {
      c.classList.add('saindo');
      focoKey = null;
      focoTimers.push(setTimeout(limparCelulas, 500));
      return;
    }
  }
  limparCelulas();
  if (alvo) {
    const cell = cellOf(alvo.string, alvo.fret);
    if (cell) {
      preencherCelula(cell, alvo);
      cell.classList.add('foco');
      focoKey = alvo.string + ':' + alvo.fret;
    }
  }
}

/* Nota recém-escrita no braço: acende agora e, após ~1,5s de inatividade,
   faz fade-out e o braço volta a ficar limpo. */
export function flashNota(e) {
  if (emPlaybackVisual()) return;
  cancelarTimersFoco();
  limparCelulas();
  const cell = cellOf(e.string, e.fret);
  if (!cell) return;
  preencherCelula(cell, e);
  cell.classList.add('foco');
  focoKey = e.string + ':' + e.fret;
  focoTimers.push(setTimeout(() => {
    cell.classList.add('saindo');
    focoTimers.push(setTimeout(() => { limparCelulas(); atualizarBracoEdicao(); }, 500));
  }, 1500));
}

/* Stop/reset do playback: limpa TODOS os discos imediatamente e
   restaura o modo de edição (a nota selecionada, se houver, volta a
   aparecer). */
export function resetCellVisuals() {
  cancelarTimersFoco();
  limparCelulas();
  document.querySelectorAll('.lig-arc.on').forEach(a => a.classList.remove('on'));
  ligados.forEach(l => { if (l.len) l.el.style.strokeDashoffset = l.len; });   /* arcos esvaziados */
  document.querySelectorAll('.slide-beam.on, .slide-arrows.on').forEach(a => a.classList.remove('on'));
  slides.forEach(sl => { if (sl.len) sl.el.style.strokeDashoffset = sl.len; });   /* feixes esvaziados */
  const ov = $('ligOverlay'); if (ov) ov.classList.remove('ativo');
  atualizarBracoEdicao();
}

/* ================= Arcos de ligado + feixes de slide (overlay SVG) ================= */
let ligados = [];   /* [{ el, ini, fim, len }] para acender no playback */
let slides = [];    /* [{ el, arrows, ini, fim, len }] idem, para o feixe de slide */

/* Marcador de seta (chevron) repetido ao longo do feixe de slide, sempre
   apontando no sentido +x LOCAL — como o feixe inteiro é desenhado num
   <g> rotacionado pelo ângulo real entre origem e destino (ver abaixo),
   as setas apontam pro destino automaticamente, suba ou desça a casa,
   em qualquer visão (nunca precisa saber se é "ascendente/descendente"). */
function garantirPatternSetas(ov) {
  let defs = ov.querySelector('defs');
  if (!defs) { defs = document.createElementNS(SVGNS, 'defs'); ov.insertBefore(defs, ov.firstChild); }
  const pattern = document.createElementNS(SVGNS, 'pattern');
  pattern.setAttribute('id', 'slideArrowPattern');
  pattern.setAttribute('patternUnits', 'userSpaceOnUse');
  pattern.setAttribute('width', '18'); pattern.setAttribute('height', '14');
  /* triângulo preenchido (tipo "▶"), sem ambiguidade de leitura como um
     chevron de traço aberto — a ponta fica no x LOCAL maior (2→12),
     que é sempre o lado do destino dentro do <g> rotacionado. */
  const chevron = document.createElementNS(SVGNS, 'path');
  chevron.setAttribute('d', 'M2,2 L2,12 L12,7 Z');
  chevron.setAttribute('fill', 'var(--neon)');
  pattern.appendChild(chevron);
  defs.appendChild(pattern);
}

/* (Re)desenha, no mesmo overlay: (a) os arcos ligando notas sucessivas
   com art='ligado' na mesma corda (ligadura de tablatura), e (b) os
   feixes conectores de art='slide' (rastro neon com setas de direção).
   Chamado ao editar/reconstruir o braço. */
export function atualizarLigados() {
  const ov = $('ligOverlay');
  if (!ov) return;
  ov.innerHTML = '';
  ligados = [];
  slides = [];
  const fb = $('fretboard');
  const w = fb.scrollWidth, h = fb.scrollHeight;
  ov.setAttribute('width', w); ov.setAttribute('height', h);
  ov.setAttribute('viewBox', `0 0 ${w} ${h}`);
  garantirPatternSetas(ov);
  for (let s = 0; s < STRINGS.length; s++) {
    const ns = estado.events.filter(e => !e.rest && e.string === s).sort((a, b) => a.start - b.start);
    for (let i = 0; i < ns.length - 1; i++) {
      const c1 = cellOf(s, ns[i].fret), c2 = cellOf(s, ns[i + 1].fret);
      if (!c1 || !c2) continue;
      const p1 = posicaoDot(c1), p2 = posicaoDot(c2);
      if (ns[i].art === 'ligado') {
        const x1 = p1.x, y1 = p1.y, x2 = p2.x, y2 = p2.y;
        const topo = Math.min(y1, y2) - 16;
        const path = document.createElementNS(SVGNS, 'path');
        path.setAttribute('class', 'lig-arc');
        path.setAttribute('d', `M ${x1} ${y1} Q ${((x1 + x2) / 2).toFixed(1)} ${topo.toFixed(1)} ${x2} ${y2}`);
        ov.appendChild(path);
        /* preparado para o desenho progressivo: começa "vazio" (offset = comprimento) */
        const len = path.getTotalLength();
        if (len) { path.style.strokeDasharray = len; path.style.strokeDashoffset = len; }
        ligados.push({ el: path, ini: ns[i].start, fim: ns[i + 1].start, len });
      } else if (ns[i].art === 'slide') {
        const dx = p2.x - p1.x, dy = p2.y - p1.y;
        const comp = Math.hypot(dx, dy);
        const angGraus = Math.atan2(dy, dx) * 180 / Math.PI;
        const g = document.createElementNS(SVGNS, 'g');
        g.setAttribute('transform', `translate(${p1.x.toFixed(1)},${p1.y.toFixed(1)}) rotate(${angGraus.toFixed(2)})`);
        const arrows = document.createElementNS(SVGNS, 'rect');
        arrows.setAttribute('class', 'slide-arrows');
        arrows.setAttribute('x', '0'); arrows.setAttribute('y', '-7');
        arrows.setAttribute('width', comp.toFixed(1)); arrows.setAttribute('height', '14');
        arrows.setAttribute('fill', 'url(#slideArrowPattern)');
        const beam = document.createElementNS(SVGNS, 'line');
        beam.setAttribute('class', 'slide-beam');
        beam.setAttribute('x1', '0'); beam.setAttribute('y1', '0');
        beam.setAttribute('x2', comp.toFixed(1)); beam.setAttribute('y2', '0');
        g.appendChild(arrows);
        g.appendChild(beam);
        ov.appendChild(g);
        /* mesma lógica do arco: começa "vazio", cresce da origem ao destino
           conforme o progresso do tempo da nota (strokeDashoffset). */
        const len = comp;
        if (len) { beam.style.strokeDasharray = len; beam.style.strokeDashoffset = len; }
        slides.push({ el: beam, arrows, ini: ns[i].start, fim: ns[i + 1].start, len });
      }
    }
  }
}

/* ================= Playback: janela rítmica dinâmica ================= */

/* Desliza o disco da nota em execução da casa de origem à casa de destino
   (próxima nota na mesma corda), na duração exata da nota. */
function aplicarSlide(e, lt, cell, dot) {
  const alvo = estado.events
    .filter(x => !x.rest && x.string === e.string && x.start > e.start)
    .sort((a, b) => a.start - b.start)[0];
  const cellAlvo = alvo && cellOf(alvo.string, alvo.fret);
  if (!cellAlvo) { dot.style.transform = ''; return; }
  const prog = Math.min(1, Math.max(0, (lt - e.start) / e.dur));
  const dx = posicaoDot(cellAlvo).x - posicaoDot(cell).x;
  dot.style.transform = `translateX(${(prog * dx).toFixed(1)}px)`;
}

/* Janela adaptativa: quantas notas futuras mostrar, conforme a densidade
   rítmica vindoura (mediana das durações das próximas notas).
   Figuras longas (colcheia p/ cima) → 4 · rápidas (≤ semicolcheia) → 6. */
function tamanhoJanela(futuras) {
  const durs = futuras.slice(0, 4).map(e => e.dur).sort((a, b) => a - b);
  if (!durs.length) return 4;
  const mediana = durs[Math.floor((durs.length - 1) / 2)];
  return mediana <= TPB / 4 ? 6 : 4;   /* TPB/4 = semicolcheia */
}

/* Atualiza o braço a cada frame do playback (janela rítmica dinâmica):
   - notas já executadas somem do braço IMEDIATAMENTE (sem rastro);
   - apenas as próximas N notas aparecem (N adaptativo), num gradiente de
     opacidade que cresce conforme a execução se aproxima;
   - a nota do momento acende em neon a 100% (com slide, se marcado);
   - todo o resto do exercício fica oculto (braço despoluído).
   Devolve a nota ativa para o player sincronizar timeline e dedos. */
export function atualizarBracoPlayback(lt) {
  const ov = $('ligOverlay');
  if (ov && !ov.classList.contains('ativo')) ov.classList.add('ativo');
  if (focoKey || focoTimers.length) { cancelarTimersFoco(); limparCelulas(); }   /* sai do modo edição */

  const notas = estado.events.filter(e => !e.rest);
  const futuras = notas.filter(e => e.start > lt).sort((a, b) => a.start - b.start);
  const N = tamanhoJanela(futuras);

  /* melhor candidato por célula: tocando (2) > janela (1) > oculto (0) */
  const porCelula = new Map();
  const put = (k, cand) => {
    const cur = porCelula.get(k);
    if (!cur || cand.rank > cur.rank) porCelula.set(k, cand);
  };
  let ativa = null;
  notas.forEach(e => {
    const k = e.string + ':' + e.fret;
    if (lt >= e.start && lt < e.start + e.dur) { ativa = e; put(k, { rank: 2, e, op: '' }); }
    else put(k, { rank: 0, e, op: '' });
  });
  futuras.slice(0, N).forEach((e, idx) => {
    const op = (0.68 - idx * (0.5 / Math.max(1, N - 1))).toFixed(3);   /* 0.68 (próxima) → 0.18 */
    put(e.string + ':' + e.fret, { rank: 1, e, op });
  });

  porCelula.forEach((cand, k) => {
    const cell = cellPorChave(k);
    if (!cell) return;
    const dot = cell.querySelector('.dot');
    if (cand.rank === 0) {          /* executada ou fora da janela: some */
      if (cell.classList.contains('marcada') || cell.classList.contains('playing')) limparCelula(cell);
      return;
    }
    preencherCelula(cell, cand.e);
    if (cand.rank === 2) {          /* tocando: neon a 100% */
      if (!cell.classList.contains('playing')) vibrarCorda(cand.e.string, cand.e.fret);   /* só no INSTANTE em que a nota começa a tocar, nunca a cada frame */
      cell.classList.add('playing');
      cell.classList.remove('proxima-imediata');
      dot.style.opacity = '';
      if (cand.e.art === 'slide') aplicarSlide(cand.e, lt, cell, dot);
      else dot.style.transform = '';
    } else {                        /* janela: gradiente progressivo */
      cell.classList.remove('playing');
      /* só a PRIMEIRA nota futura (a próxima de verdade a tocar) ganha o
         pulso sutil de guia do olho — o toggle migra a marcação sozinho
         conforme o playback avança (ver .proxima-imediata em estilo.css) */
      cell.classList.toggle('proxima-imediata', cand.e === futuras[0]);
      dot.style.opacity = cand.op;
      dot.style.transform = '';
    }
  });

  /* arcos de ligado: 100% ocultos fora do tempo de execução; durante a
     nota de origem surgem em neon e se desenham progressivamente da
     origem ao destino ("barra de energia"), via strokeDashoffset
     sincronizado com o progresso do tempo (len → 0). */
  ligados.forEach(l => {
    const dentro = lt >= l.ini && lt < l.fim;
    l.el.classList.toggle('on', dentro);
    if (dentro) {
      if (!l.len) {   /* fallback: comprimento medido com o overlay visível */
        l.len = l.el.getTotalLength();
        l.el.style.strokeDasharray = l.len;
      }
      const prog = (lt - l.ini) / (l.fim - l.ini);
      l.el.style.strokeDashoffset = (l.len * (1 - prog)).toFixed(1);
    } else if (l.len) {
      l.el.style.strokeDashoffset = l.len;   /* esvazia (pronto p/ a próxima volta do loop) */
    }
  });

  /* feixe de slide: mesmo princípio do arco de ligado — surge junto com
     a nota de origem e cresce em direção ao destino conforme o tempo;
     ao alcançar a casa de destino ("dentro" vira falso), some de vez —
     é exatamente o instante em que a nota de destino passa a "tocando"
     e ganha o pulso base (halo + partículas), completando a fusão. */
  slides.forEach(sl => {
    const dentro = lt >= sl.ini && lt < sl.fim;
    sl.el.classList.toggle('on', dentro);
    sl.arrows.classList.toggle('on', dentro);
    if (dentro) {
      if (!sl.len) {
        sl.len = sl.el.getTotalLength();
        sl.el.style.strokeDasharray = sl.len;
      }
      const prog = (lt - sl.ini) / (sl.fim - sl.ini);
      sl.el.style.strokeDashoffset = (sl.len * (1 - prog)).toFixed(1);
    } else if (sl.len) {
      sl.el.style.strokeDashoffset = sl.len;
    }
  });
  return ativa;
}
