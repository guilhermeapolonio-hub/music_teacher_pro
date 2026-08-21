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

import bgInstrumentista from './assets/baixo_instrumentista_espelhado.png';
import bgAluno from './assets/baixo_braço_aluno_2.0.png';
import fundoBraco from './assets/fundo_baixo.png';
import bgGuitarraPlayer from './assets/braço_guitarra_instrumentista.png';
import bgGuitarraTeacher from './assets/braço_guitarra_professrodefrente.png';
import bgViolaoPlayer from './assets/braço_violão_instrumentista.png';
import bgViolaoTeacher from './assets/braço_violão_professordefrente.png';
import cardBaixo from './assets/card_baixo.png';
import cardViolao from './assets/card_violao.png';
import cardGuitarra from './assets/card_guitarra.png';

export const INSTRUMENTS = {
  baixo: {
    label: 'Baixo',
    /* Arte completa do card de seleção (#instrumento) — já vem com
       fundo temático, nome e ícone embutidos (ver telaInstrumento.js:
       cardInstrumento renderiza isso como conteúdo inteiro do botão,
       não só um ícone). */
    cardArt: cardBaixo,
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
        imgW: 1634, imgH: 440,
        /* Foto real distinta anterior substituída por baixo_braço_aluno_2.0.png
           (teacher) espelhada horizontalmente — mesmo padrão já usado em
           Violão/Guitarra, consistência visual entre os 4 instrumentos (ver
           scripts/gerar-baixo-instrumentista-espelhado.mjs). Calibração
           DERIVADA da de teacher (não remedida): espelhar no eixo X só
           inverte X (OFFSET_NUT_X/OFFSET_FRET21_X → 1-valor); Y não muda
           (CORDAS_Y_NUT/BRIDGE idênticos a teacher). Confirmado por overlay
           visual (pestana + última casa + as 4 cordas caem exatamente nas
           linhas reais da foto espelhada) antes de aplicar. Sem customFrets
           — a foto de teacher já funciona bem só com a fórmula pura de
           escala, sem correção pontual de perspectiva. */
        OFFSET_NUT_X: 0.1340,
        OFFSET_FRET21_X: 0.9160,
        CORDAS_Y_NUT:    [0.4289, 0.4742, 0.5193, 0.5659],
        CORDAS_Y_BRIDGE: [0.3859, 0.4582, 0.5448, 0.6281]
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
    /* Arte completa do card de seleção — ver comentário no Baixo acima. */
    cardArt: cardViolao,
    /* Afinação padrão (Mi-Lá-Ré-Sol-Si-Mi/EADGBE) — mesma da Guitarra
       abaixo de propósito, não é erro de copiar/colar (violão e
       guitarra padrão usam a mesma afinação; uma afinação alternativa
       — rebaixada, 7 cordas etc. — é decisão de produto separada,
       ainda não tomada). Ordem: da mais aguda para a mais grave, mesma
       convenção do STRINGS do Baixo. */
    /* Mesma textura de fundo do Baixo — braco.js já lê
       dadosInstrumento().fundoTextura genericamente (nenhum código
       novo lá), só faltava o dado aqui. Não é por-view, igual ao
       Baixo. */
    fundoTextura: fundoBraco,
    strings: [
      { name: 'E', open: 64 },   /* Mi4 — 1ª corda, mais aguda */
      { name: 'B', open: 59 },   /* Si3 */
      { name: 'G', open: 55 },   /* Sol3 */
      { name: 'D', open: 50 },   /* Ré3 */
      { name: 'A', open: 45 },   /* Lá2 */
      { name: 'E', open: 40 }    /* Mi2 — 6ª corda, mais grave */
    ],
    /* 20 = última casa NITIDAMENTE visível na foto antes do braço
       sumir sob o tampo (confirmado por inspeção visual + overlay: a
       casa 20 extrapolada pela reta de calibração cai exatamente no
       último traste real — era 19, uma casa curta do que a foto
       mostra). Mesma lógica do Baixo: reflete a foto real, não um
       valor teórico do instrumento. */
    maxFret: 20,
    /* Calibração 100% por detecção automática de pixel (ver método no
       comentário do topo do arquivo). Os OFFSET_X também foram
       re-medidos (detecção dos trastes reais + ajuste RANSAC ao modelo
       de escala de luthieria, 20 trastes casados, resíduo <3px): os
       valores anteriores — "regressão sub-2px" — estavam na verdade
       ERRADOS em até 262px (pestana marcada ~3 casas antes da real),
       provável mapeamento errado de marcador→casa na medição original.
       OFFSET_FRET21_X/CORDAS_Y_BRIDGE referem-se à casa 20 = maxFret:
       a MESMA reta ajustada, avaliada em n=20 (extrapolação de 1 casa
       — que caiu exatamente no traste real, validando o ajuste).
       Validação cruzada: as fotos player/teacher são espelhos exatos
       uma da outra, e as medições espelham com erro <0.0006 de fração.
       Confirmado visualmente com overlay desenhado sobre as fotos
       (pestana/trastes/6 cordas — tudo cravado nas duas visões). */
    calibracao: {
      player: {
        bg: bgViolaoPlayer,
        imgW: 1884, imgH: 567,
        OFFSET_NUT_X: 0.1497,
        OFFSET_FRET21_X: 0.8106,   /* casa 20 = maxFret do violão */
        CORDAS_Y_NUT:    [0.4127, 0.4471, 0.4815, 0.5158, 0.5502, 0.5845],  /* linha 0 (topo) → linha 5 (base) na pestana */
        CORDAS_Y_BRIDGE: [0.3733, 0.4224, 0.4716, 0.5207, 0.5698, 0.6189]   /* idem, na casa 20 */
      },
      teacher: {
        bg: bgViolaoTeacher,
        imgW: 1884, imgH: 567,
        OFFSET_NUT_X: 0.8498,
        OFFSET_FRET21_X: 0.1888,   /* idem, casa 20 */
        CORDAS_Y_NUT:    [0.4134, 0.4478, 0.4823, 0.5167, 0.5512, 0.5856],
        CORDAS_Y_BRIDGE: [0.3794, 0.4285, 0.4776, 0.5267, 0.5758, 0.6249]
      }
    }
  },
  guitarra: {
    label: 'Guitarra',
    /* Arte completa do card de seleção — ver comentário no Baixo acima. */
    cardArt: cardGuitarra,
    /* Mesma afinação padrão do Violão acima — ver comentário lá. */
    /* Mesma textura de fundo do Baixo/Violão — ver comentário no Violão acima. */
    fundoTextura: fundoBraco,
    strings: [
      { name: 'E', open: 64 },
      { name: 'B', open: 59 },
      { name: 'G', open: 55 },
      { name: 'D', open: 50 },
      { name: 'A', open: 45 },
      { name: 'E', open: 40 }
    ],
    /* 22 = última casa NITIDAMENTE visível na foto, na borda do braço
       junto ao captador (confirmado por inspeção visual + overlay: a
       casa 22 extrapolada pela reta de calibração cai exatamente no
       último traste real — avaliações anteriores pararam uma casa
       curta, em 21). Mesma lógica do Baixo: reflete a foto real, não
       um valor teórico do instrumento. */
    maxFret: 22,
    /* Calibração 100% por detecção automática de pixel — mesmo método
       e mesma validação do Violão acima (21 trastes casados no ajuste,
       resíduo <6px, espelhamento player/teacher <0.0006, overlay
       visual confirmado). OFFSET_FRET21_X/CORDAS_Y_BRIDGE referem-se
       à casa 22 = maxFret: mesma reta ajustada, avaliada em n=22
       (extrapolação de 1 casa — caiu exatamente no traste real). Os
       OFFSET_X re-medidos divergiam 19-57px dos anteriores. */
    calibracao: {
      player: {
        bg: bgGuitarraPlayer,
        imgW: 2025, imgH: 652,
        OFFSET_NUT_X: 0.1901,      /* recalibrado: valor anterior (0.1943) caía ~8px DENTRO da madeira, além da borda real da pestana — bolinha da casa 0 invadia visualmente a pestana no zoom. Medido por perfil de brilho por coluna (borda pestana→madeira, threshold no ponto médio) e confirmado por overlay visual na borda física real (x≈385 de 2025) */
        OFFSET_FRET21_X: 0.8932,   /* casa 22 = maxFret da guitarra */
        CORDAS_Y_NUT:    [0.4065, 0.4396, 0.4727, 0.5058, 0.5389, 0.5720],  /* linha 0 (topo) → linha 5 (base) na pestana */
        CORDAS_Y_BRIDGE: [0.3772, 0.4215, 0.4656, 0.5098, 0.5539, 0.5982]   /* idem, na casa 22 */
      },
      teacher: {
        bg: bgGuitarraTeacher,
        imgW: 2025, imgH: 652,
        OFFSET_NUT_X: 0.8096,      /* recalibrado — mesmo motivo do player acima (espelhado): valor anterior (0.8052) caía ~8px além da borda real da pestana, na madeira. Borda física real em x≈1639 de 2025 */
        OFFSET_FRET21_X: 0.1063,   /* casa 22, idem */
        CORDAS_Y_NUT:    [0.4264, 0.4595, 0.4925, 0.5256, 0.5587, 0.5918],
        CORDAS_Y_BRIDGE: [0.4004, 0.4446, 0.4887, 0.5328, 0.5769, 0.6211]
      }
    }
  }
};
