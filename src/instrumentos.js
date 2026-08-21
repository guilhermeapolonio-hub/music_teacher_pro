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

import bgInstrumentista from './assets/baixo_braço_intrumentista01.png';
import bgAluno from './assets/baixo_braço_aluno_2.0.png';
import fundoBraco from './assets/fundo_baixo.png';
import bgGuitarraPlayer from './assets/braço_guitarra_instrumentista.png';
import bgGuitarraTeacher from './assets/braço_guitarra_professrodefrente.png';
import bgViolaoPlayer from './assets/braço_violão_instrumentista.png';
import bgViolaoTeacher from './assets/braço_violão_professordefrente.png';

export const INSTRUMENTS = {
  baixo: {
    label: 'Baixo',
    /* Afinação padrão do baixo (MIDI). Ordem: da mais aguda para a mais grave. */
    strings: [
      { name: 'G', open: 43 },   /* MIDI 43 = G2 */
      { name: 'D', open: 38 },
      { name: 'A', open: 33 },
      { name: 'E', open: 28 }
    ],
    maxFret: 21,
    /* Textura de fundo atrás da foto (transparente nas bordas) — não é
       por-view, mesma imagem nas duas visões. */
    fundoTextura: fundoBraco,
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
    calibracao: {
      player: {
        bg: bgInstrumentista,
        imgW: 1339, imgH: 260,
        OFFSET_NUT_X: 0.0373,        /* pestana (casa 0) — braço à esquerda, corpo à direita — medido por inspeção de pixel direta na borda real da pestana (x≈50 de 1339) */
        OFFSET_FRET21_X: 0.9843,     /* último traste visível (junção braço/corpo) — recalibrado por regressão sobre os marcadores reais (casas 3,5,7,9,12,15,17,19) */
        CORDAS_Y_NUT:    [0.3519, 0.4350, 0.5204, 0.6019],  /* G, D, A, E na pestana (topo → base) */
        CORDAS_Y_BRIDGE: [0.2503, 0.3863, 0.5194, 0.6512],  /* G, D, A, E na casa 21 */
        /* Correção pontual por traste (fração X ABSOLUTA da barra de metal
           de cada traste), sobrepõe a fórmula pura nas casas 1-12: a foto
           tem distorção de perspectiva que a fórmula pura (pensada pra
           escala real, não pra imagem fotografada em ângulo) não reproduz
           igual em todo o braço. Cada chave é independente — mexer numa
           só afeta a largura da casa que termina nela e da seguinte que
           começa nela (as duas compartilham essa barra de metal na vida
           real, por isso a fronteira é sempre a mesma dos dois lados); as
           demais casas não-adjacentes ficam intocadas. Trastes 13-21
           continuam sem entrada aqui — o fallback (fórmula de escala)
           cuida deles, pois já batem com a foto. */
        customFrets: {
          1: 0.1090,
          2: 0.1800,
          3: 0.2480,
          4: 0.3092,
          5: 0.3734,
          6: 0.4242,
          7: 0.4787,
          8: 0.5295,
          9: 0.5750,
          10: 0.6191,
          11: 0.6669,
          12: 0.7065
        }
      },
      teacher: {
        bg: bgAluno,
        imgW: 1634, imgH: 440,
        OFFSET_NUT_X: 0.8660,        /* pestana (casa 0) — braço à direita, corpo à esquerda */
        OFFSET_FRET21_X: 0.0840,     /* extremo esquerdo do braço (junção com o corpo/captadores) — recalibrado por regressão sobre os marcadores das casas 15,17,19 */
        CORDAS_Y_NUT:    [0.4289, 0.4742, 0.5193, 0.5659],
        CORDAS_Y_BRIDGE: [0.3859, 0.4582, 0.5448, 0.6281]
      }
    }
  },
  violao: {
    label: 'Violão',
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
    /* Placeholder razoável (violão clássico/nylon), NÃO definitivo —
       ao contrário da afinação (universal), depende do instrumento
       físico real que for fotografado pra calibração (mesma lógica do
       21 do Baixo). Conferir contra o instrumento real assim que a
       foto de calibração for escolhida. */
    maxFret: 19,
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
       (pestana/trastes/6 cordas — tudo cravado nas duas visões). */
    calibracao: {
      player: {
        bg: bgViolaoPlayer,
        imgW: 1884, imgH: 567,
        OFFSET_NUT_X: 0.1497,
        OFFSET_FRET21_X: 0.7925,   /* casa 19 = maxFret do violão */
        CORDAS_Y_NUT:    [0.4127, 0.4471, 0.4815, 0.5158, 0.5502, 0.5845],  /* linha 0 (topo) → linha 5 (base) na pestana */
        CORDAS_Y_BRIDGE: [0.3744, 0.4231, 0.4719, 0.5206, 0.5693, 0.6180]   /* idem, na casa 19 */
      },
      teacher: {
        bg: bgViolaoTeacher,
        imgW: 1884, imgH: 567,
        OFFSET_NUT_X: 0.8498,
        OFFSET_FRET21_X: 0.2069,   /* idem, casa 19 */
        CORDAS_Y_NUT:    [0.4134, 0.4478, 0.4823, 0.5167, 0.5512, 0.5856],
        CORDAS_Y_BRIDGE: [0.3803, 0.4290, 0.4777, 0.5264, 0.5751, 0.6238]
      }
    }
  },
  guitarra: {
    label: 'Guitarra',
    /* Mesma afinação padrão do Violão acima — ver comentário lá. */
    strings: [
      { name: 'E', open: 64 },
      { name: 'B', open: 59 },
      { name: 'G', open: 55 },
      { name: 'D', open: 50 },
      { name: 'A', open: 45 },
      { name: 'E', open: 40 }
    ],
    /* 21, não 22: medindo a foto real, a casa 22 cai debaixo do
       captador — fora da área visível. A foto só mostra nitidamente
       até a casa 21 (mesma lógica do 21 do Baixo: reflete a foto real,
       não um valor teórico do instrumento). */
    maxFret: 21,
    /* Calibração 100% por detecção automática de pixel — mesmo método
       e mesma validação do Violão acima (21 trastes casados, resíduo
       <6px, espelhamento player/teacher <0.0006, overlay visual
       confirmado — inclusive que a casa 22 morre mesmo debaixo do
       captador, validando o maxFret 21). Os OFFSET_X re-medidos
       divergiam 19-57px dos anteriores. */
    calibracao: {
      player: {
        bg: bgGuitarraPlayer,
        imgW: 2025, imgH: 652,
        OFFSET_NUT_X: 0.1943,
        OFFSET_FRET21_X: 0.8770,   /* casa 21 (não 22 — ver comentário do maxFret acima) */
        CORDAS_Y_NUT:    [0.4065, 0.4396, 0.4727, 0.5058, 0.5389, 0.5720],  /* linha 0 (topo) → linha 5 (base) na pestana */
        CORDAS_Y_BRIDGE: [0.3779, 0.4219, 0.4658, 0.5097, 0.5536, 0.5976]   /* idem, na casa 21 */
      },
      teacher: {
        bg: bgGuitarraTeacher,
        imgW: 2025, imgH: 652,
        OFFSET_NUT_X: 0.8052,
        OFFSET_FRET21_X: 0.1225,   /* casa 21, idem */
        CORDAS_Y_NUT:    [0.4264, 0.4595, 0.4925, 0.5256, 0.5587, 0.5918],
        CORDAS_Y_BRIDGE: [0.4010, 0.4449, 0.4888, 0.5326, 0.5765, 0.6204]
      }
    }
  }
};
