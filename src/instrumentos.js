/* ================= Registro de instrumentos =================
   Fonte de verdade de tudo que varia por instrumento: afinação
   (strings), número de casas (maxFret) e calibração fotográfica do
   braço (calibracao — ver braco.js). modelo.js lê STRINGS/MAX_FRET
   daqui pro instrumento ATIVO (via setInstrumento); braco.js lê
   calibracao daqui em vez de manter sua própria constante.

   violao/guitarra já têm calibracao completa. CORDAS_Y_NUT/
   CORDAS_Y_BRIDGE de violão/guitarra vieram de DETECÇÃO AUTOMÁTICA de
   pixel (não mais da leitura manual da dev-calibracao.html, que
   produziu valores imprecisos — bug das bolinhas "em pares"): perfil
   de desvio-da-mediana em ~40 colunas por foto (a 30%/70% de cada
   casa, longe de trastes e dots), melhor sexteto por uniformidade de
   espaçamento em cada coluna, e ajuste robusto Theil-Sen de centro(t)
   e espaçamento(t) — o espaçamento entre cordas é uniforme em
   qualquer coluna (uniforme na pestana e no rastilho → uniforme em
   toda interpolação), então 2 retas robustas determinam as 6 cordas,
   imunes a colunas com detecção deslocada (resíduo mediano das 4
   fotos: 0.04-0.06px). IMPORTANTE (convenção de ordem): braco.js
   indexa esses arrays por LINHA VISUAL (fracY(cal, rowIdx, ...), topo
   → base) — quem decide qual corda cai em cada linha é stringOrder(),
   nunca estes arrays. Por isso eles são SEMPRE crescentes, nas duas
   visões (igual ao Baixo) — nunca inverter manualmente "pra bater com
   stringOrder" (já foi tentado: quebra bandaY() com altura negativa).
   A tela de seleção de instrumento (telaInstrumento.js) trava a
   escolha de qualquer instrumento com `calibracao` null — nunca deixa
   o app tentar desenhar um braço com calibração incompleta; hoje só
   afeta instrumentos futuros que ainda não tiverem foto/calibração. */

import bgInstrumentista from './assets/braço_baixo_instrume.jpg';
import bgAluno from './assets/braço_baixo_professorfrente.jpg';
import bgGuitarraPlayer from './assets/braço_preta_instrumentista_cinza.jpg';
import bgGuitarraTeacher from './assets/braço_preta_frente_cinza.jpg';
import bgViolaoPlayer from './assets/braço_violão_instrumentista_cinza.jpg';
import bgViolaoTeacher from './assets/braço_violão_professordefrente_cinza.jpg';
/* Cards ilustrados de seleção de instrumento (Home, linha "Qual vou
   tocar hoje?" — ver telaInstrumento.js/chipInstrumento): cada arte já
   traz o nome do instrumento embutido. Import de módulo (nunca string
   de caminho — regra do CLAUDE.md pra assets de src/assets/). */
import imgCardBaixo from './assets/baixocard_00.png';
import imgCardViolao from './assets/violão_card00.png';
import imgCardGuitarra from './assets/guitarracard_00.png';

export const INSTRUMENTS = {
  baixo: {
    label: 'Baixo',
    /* Card de seleção (#instrumento) limpo — redesign "sem fotos":
       ícone + cor de identidade (herdada das artes card_*.png antigas,
       movidas pra referencia/). corCard do Baixo = var(--neon) por
       instrução explícita do ticket de redesign — exceção pontual e
       consciente à regra "--neon só na nota ativa do braço" do
       CLAUDE.md (a identidade do Baixo vinha da arte original; desde o
       ticket "verde → laranja", --neon resolve pro laranja #ea580c —
       este campo acompanhou junto, sem mudança aqui). */
    corCard: 'var(--neon)',
    iconeCard: '🎸',
    imgCard: imgCardBaixo,
    /* Afinação padrão do baixo (MIDI). Ordem: da mais aguda para a mais grave. */
    strings: [
      { name: 'G', open: 43 },   /* MIDI 43 = G2 */
      { name: 'D', open: 38 },
      { name: 'A', open: 33 },
      { name: 'E', open: 28 }
    ],
    maxFret: 21,
    /* ================= Calibração da foto (inspeção de pixel) =================
       Coordenadas em FRAÇÃO (0–1) da largura/altura NATURAL de cada foto.
       As fotos são importadas como módulo ES (src/assets/) — não como string
       de caminho para public/ — para que o bundler resolva e empacote a URL
       final de forma permanente, em qualquer ambiente/base path.
       Coordenadas obtidas inspecionando os pixels reais de cada foto:
       detectada a faixa de madeira do braço (topo/base do fretboard) e o
       ponto em que ela termina de um lado (pestana) e do outro (última casa
       visível, tratada como casa 21 para fins do grid do app). Se o
       enquadramento de uma foto nova mudar, ajuste só os números abaixo —
       o resto (posição de cada casa 1–21 e o leque das cordas) é sempre
       recalculado pela física real da escala, nunca chumbado por casa. */
    /* Fotos (braço_baixo_instrume.jpg / braço_baixo_professorfrente.jpg,
       2021×745, fundo cinza claro): confirmado por medição de pixel que
       são ESPELHO horizontal uma da outra (as bolinhas de madrepérola de
       uma estão em 2021−x na outra, batendo a 0-3px nas casas 7/9/12/17).
       ANCORAGEM ATUAL (ticket de recalibração): ajuste de mínimos
       quadrados da fórmula de escala X(n)=X0+L·d(n) sobre as BOLINHAS
       reais (inlays das casas 3/5/7/9/12/15/17/19 — cada bolinha fica no
       PONTO MÉDIO entre os trastes n−1 e n, mesmo modelo do fracX de
       braco.js), medidas diretamente na foto — não mais sobre picos de
       luminância de traste, cuja detecção no teacher havia pego features
       erradas (nut estimada ~130px além da real; era a causa do
       desalinhamento visível reportado). Teacher: nut x=1718.05,
       casa21 x=171.23 (RMS 0.64px, resíduo máx 1.21px nos 8 inlays).
       Player: calibração anterior CONFERIDA contra as bolinhas reais da
       própria foto (diferenças 0-3px nas casas de contraste forte) —
       mantida sem mudança; nut espelhada do teacher (2021−300.7≈1720 vs
       1718) fecha a 2-3px, coerente com fotos espelhadas. CORDAS_Y (Y de
       cada corda na pestana/casa21): medidas em 2 pontos X afastados
       (onde o leque das cordas já abriu) e extrapoladas linearmente até
       os X de âncora (Y é linear em X — mesmo parâmetro t da fórmula de
       escala, ver fracYDoT/fracXDoT em braco.js). No teacher os arrays
       foram avaliados nos X de âncora ANTIGOS (erro residual estimado
       ~2-3px de foto, sub-pixel na tela) — reavaliar só se aparecer
       desvio vertical visível. */
    calibracao: {
      player: {
        bg: bgInstrumentista,
        imgW: 2021, imgH: 745,
        OFFSET_NUT_X: 0.1488,
        OFFSET_FRET21_X: 0.9140,
        CORDAS_Y_NUT:    [0.4228, 0.4631, 0.5007, 0.5369],
        CORDAS_Y_BRIDGE: [0.3917, 0.4423, 0.5007, 0.5681]
      },
      teacher: {
        bg: bgAluno,
        imgW: 2021, imgH: 745,
        OFFSET_NUT_X: 0.8501,      /* 1718.05/2021 — fit dos inlays reais */
        OFFSET_FRET21_X: 0.0847,   /* 171.23/2021 — idem */
        /* Índice 0 (= corda E, a row do TOPO nesta view — stringOrder
           inverte, ver estado.js): recalibrado por mínimos quadrados da
           linha reta y=f(x) sobre 8 pontos reais da corda medidos na
           foto (casas 3-19, RMS 1.49px), avaliada nos X de âncora acima
           — a linha antiga inclinava na direção ERRADA (desvio de −22
           a +14px ao longo do braço). Índices 1-3 (A/D/G) conferidos
           como corretos na mesma tarefa — não recalibrados. */
        CORDAS_Y_NUT:    [0.4602, 0.4954, 0.5413, 0.5702],
        CORDAS_Y_BRIDGE: [0.4330, 0.4991, 0.5523, 0.6069]
      }
    }
  },
  violao: {
    label: 'Violão',
    /* Card de seleção limpo — ver comentário no Baixo acima. */
    corCard: 'var(--accent-2)',
    iconeCard: '🪕',
    imgCard: imgCardViolao,
    /* Afinação padrão (Mi-Lá-Ré-Sol-Si-Mi/EADGBE) — mesma da Guitarra
       abaixo de propósito, não é erro de copiar/colar (violão e
       guitarra padrão usam a mesma afinação; uma afinação alternativa
       — rebaixada, 7 cordas etc. — é decisão de produto separada,
       ainda não tomada). Ordem: da mais aguda para a mais grave, mesma
       convenção do STRINGS do Baixo. */
    strings: [
      { name: 'E', open: 64 },   /* Mi4 — 1ª corda, mais aguda */
      { name: 'B', open: 59 },   /* Si3 */
      { name: 'G', open: 55 },   /* Sol3 */
      { name: 'D', open: 50 },   /* Ré3 */
      { name: 'A', open: 45 },   /* Lá2 */
      { name: 'E', open: 40 }    /* Mi2 — 6ª corda, mais grave */
    ],
    /* 21 = última casa real da foto (uma medição anterior parou na 20:
       o 21º espaço — entre o traste 20 e o fim da escala, já sobre o
       tampo — tem o traste final escondido na sombra da boca, sem pico
       de brilho no scan largo; um scan estreito só na madeira da
       escala mostra o espaço inteiro da casa 21 terminando na borda
       real, e os inlays caem exatamente em 3/5/7/9/12/15/17/19 sob
       este mapeamento, validando os índices). Mesma lógica do Baixo:
       reflete a foto real, não um valor teórico do instrumento. */
    maxFret: 21,
    /* Calibração 100% por detecção automática de pixel (ver método no
       comentário do topo do arquivo). Os OFFSET_X também foram
       re-medidos (detecção dos trastes reais + ajuste RANSAC ao modelo
       de escala de luthieria, 20 trastes casados, resíduo <3px): os
       valores anteriores — "regressão sub-2px" — estavam na verdade
       ERRADOS em até 262px (pestana marcada ~3 casas antes da real),
       provável mapeamento errado de marcador→casa na medição original.
       Validação cruzada: as fotos player/teacher são espelhos exatos
       uma da outra, e as medições espelham com erro <0.0006 de fração.
       Confirmado visualmente com overlay desenhado sobre as fotos
       (pestana/trastes/6 cordas — tudo cravado nas duas visões).
       RECALIBRAÇÃO (bolinhas sobre os trastes nas casas 13+): braco.js
       normaliza a fórmula de escala por D21 = distEscala(MAX_FRET)
       avaliado UMA vez no load do módulo (sempre 21, do Baixo) — com o
       maxFret 20 de antes, a âncora OFFSET_FRET21_X marcava a casa 20
       mas era tratada como t=1 de d(21), comprimindo tudo ~2.5% em
       direção à pestana (erro crescente: ~0 na casa 1, bolinha EM CIMA
       do traste da casa 14 em diante). Com maxFret=21 real (âncora na
       casa 21 de verdade) a normalização volta a bater. ATENÇÃO: um
       instrumento futuro com maxFret ≠ 21 reintroduz esse bug latente
       de braco.js (D21 nunca é recalculado) — precisa de autorização
       pra corrigir lá. Além disso, customFrets 1-20 com a posição real
       medida de cada traste (mesma abordagem aprovada na Guitarra —
       a foto tem bow de perspectiva de até ~7px que a fórmula de 2
       pontos não absorve). CORDAS_Y_BRIDGE reescalado da âncora antiga
       (casa 20) pra nova (casa 21) por extrapolação linear do leque
       (cordas retas na foto ⇒ Y linear em X). */
    calibracao: {
      player: {
        bg: bgViolaoPlayer,
        imgW: 1884, imgH: 567,
        OFFSET_NUT_X: 0.1497,
        OFFSET_FRET21_X: 0.8307,   /* casa 21 = maxFret (traste na borda da escala, junto à boca) */
        customFrets: {
          1: 0.2049, 2: 0.2558, 3: 0.3036, 4: 0.3487, 5: 0.3917,
          6: 0.4321, 7: 0.4703, 8: 0.5058, 9: 0.5398, 10: 0.5722,
          11: 0.6030, 12: 0.6316, 13: 0.6587, 14: 0.6847, 15: 0.7097,
          16: 0.7320, 17: 0.7537, 18: 0.7744, 19: 0.7941, 20: 0.8121
        },
        CORDAS_Y_NUT:    [0.4127, 0.4471, 0.4815, 0.5158, 0.5502, 0.5845],  /* linha 0 (topo) → linha 5 (base) na pestana */
        CORDAS_Y_BRIDGE: [0.3721, 0.4216, 0.4713, 0.5208, 0.5704, 0.6199]   /* idem, na casa 21 */
      },
      teacher: {
        bg: bgViolaoTeacher,
        imgW: 1884, imgH: 567,
        OFFSET_NUT_X: 0.8498,
        OFFSET_FRET21_X: 0.1693,   /* idem, casa 21 */
        customFrets: {
          1: 0.7946, 2: 0.7436, 3: 0.6959, 4: 0.6507, 5: 0.6077,
          6: 0.5674, 7: 0.5292, 8: 0.4936, 9: 0.4597, 10: 0.4273,
          11: 0.3965, 12: 0.3678, 13: 0.3408, 14: 0.3148, 15: 0.2898,
          16: 0.2675, 17: 0.2458, 18: 0.2251, 19: 0.2054, 20: 0.1874
        },
        CORDAS_Y_NUT:    [0.4134, 0.4478, 0.4823, 0.5167, 0.5512, 0.5856],
        CORDAS_Y_BRIDGE: [0.3784, 0.4279, 0.4775, 0.5270, 0.5765, 0.6261]
      }
    }
  },
  guitarra: {
    label: 'Guitarra',
    /* Card de seleção limpo — ver comentário no Baixo acima. */
    corCard: 'var(--accent)',
    iconeCard: '🎸',
    imgCard: imgCardGuitarra,
    /* Mesma afinação padrão do Violão acima — ver comentário lá. */
    strings: [
      { name: 'E', open: 64 },
      { name: 'B', open: 59 },
      { name: 'G', open: 55 },
      { name: 'D', open: 50 },
      { name: 'A', open: 45 },
      { name: 'E', open: 40 }
    ],
    /* 21 = última casa NITIDAMENTE visível nas fotos NOVAS (guitarra
       preta): detecção automática achou exatamente 21 trastes reais em
       cada foto (pestana em ~x340/1623) e NENHUM pico além do 21º — a
       casa 22 prevista pela fórmula cai já na borda/vazio do tampo.
       (As fotos antigas, laranja, tinham 22 visíveis — o limite segue a
       foto real de cada troca, não um valor teórico do instrumento.) */
    maxFret: 21,
    /* Calibração das fotos PRETAS (recalibração completa na troca):
       21 trastes detectados por perfil de brilho por coluna em 2
       faixas independentes (concordância pixel a pixel), ajuste por
       mínimos quadrados sobre a fórmula de escala — resíduo RMS 2.2px
       por foto, espelhamento player/teacher consistente em ~1px
       (0.0005 de fração). Cordas por fit de progressão aritmética
       (espaçamento uniforme por coluna) nos picos de linha, leque
       abrindo ~23→28.5px da pestana pra casa 21. Overlay visual
       confirmado nas duas fotos antes de aplicar. Os valores pré-
       medidos fornecidos no ticket divergiam até 57px da pestana real
       e usavam leque constante — substituídos por estas medições
       (reportado).
       OFFSET_NUT_X recalibrado (ticket "casa 0 em cima da casa 1"):
       a pestana tem um platô claro de ~10px (perfil de luminância); o
       ponto fisicamente correto pra escala é a borda do platô do lado
       do braço (onde a corda quebra sobre a pestana), não seu centro —
       ~8px adiante do valor anterior (que era, na prática, o ponto
       ótimo de mínimos quadrados pros trastes 1-21, não a pestana
       real). Mover só a pestana pro ponto real, mantendo a fórmula de
       2 pontos, joga um viés sistemático (não-ruído — "sorriso"
       crescendo até ~8px nos trastes 5-10, aos quais inlays 3/5/7/9/12
       ficariam visivelmente desalinhados) causado por perspectiva da
       foto que a fórmula pura não absorve. Corrigido com customFrets
       (mecanismo já existente em braco.js pra exatamente esse caso,
       ver comentário de wireFracX) nos trastes 1-20 com a posição real
       medida por traste (RMS 0px nesses trastes, por construção); casa
       21 dispensa customFrets pois OFFSET_FRET21_X já é a posição real
       medida (era a âncora antiga também, virtualmente inalterada). */
    calibracao: {
      player: {
        bg: bgGuitarraPlayer,
        imgW: 1964, imgH: 673,
        OFFSET_NUT_X: 0.1688,
        OFFSET_FRET21_X: 0.8782,   /* casa 21 = maxFret */
        customFrets: {
          1: 0.2266, 2: 0.2811, 3: 0.3325, 4: 0.3809, 5: 0.4262,
          6: 0.4689, 7: 0.5087, 8: 0.5463, 9: 0.5820, 10: 0.6156,
          11: 0.6466, 12: 0.6767, 13: 0.7047, 14: 0.7312, 15: 0.7561,
          16: 0.7795, 17: 0.8019, 18: 0.8223, 19: 0.8422, 20: 0.8610
        },
        CORDAS_Y_NUT:    [0.4086, 0.4427, 0.4767, 0.5107, 0.5448, 0.5788],  /* linha 0 (topo) → linha 5 (base) na pestana */
        CORDAS_Y_BRIDGE: [0.3878, 0.4302, 0.4725, 0.5149, 0.5572, 0.5996]   /* idem, na casa 21 */
      },
      teacher: {
        bg: bgGuitarraTeacher,
        imgW: 1964, imgH: 673,
        OFFSET_NUT_X: 0.8304,
        OFFSET_FRET21_X: 0.1212,   /* casa 21, idem */
        customFrets: {
          1: 0.7729, 2: 0.7184, 3: 0.6670, 4: 0.6186, 5: 0.5733,
          6: 0.5305, 7: 0.4908, 8: 0.4532, 9: 0.4175, 10: 0.3839,
          11: 0.3529, 12: 0.3228, 13: 0.2948, 14: 0.2683, 15: 0.2434,
          16: 0.2200, 17: 0.1976, 18: 0.1772, 19: 0.1573, 20: 0.1385
        },
        CORDAS_Y_NUT:    [0.4129, 0.4489, 0.4847, 0.5207, 0.5565, 0.5925],
        CORDAS_Y_BRIDGE: [0.3956, 0.4384, 0.4810, 0.5238, 0.5664, 0.6092]
      }
    }
  }
};
