/* ================= Registro de instrumentos =================
   Fonte de verdade de tudo que varia por instrumento: afinação
   (strings), número de casas (maxFret) e calibração fotográfica do
   braço (calibracao — ver braco.js). modelo.js lê STRINGS/MAX_FRET
   daqui pro instrumento ATIVO (via setInstrumento); braco.js lê
   calibracao daqui em vez de manter sua própria constante.

   violao/guitarra ficam com `calibracao: null` de propósito — mesmo já
   tendo foto e OFFSET_NUT_X/OFFSET_FRET21_X medidos (guardados à parte
   em `calibracaoParcial`, ver comentário completo lá), falta
   CORDAS_Y_NUT/CORDAS_Y_BRIDGE (posição das 6 cordas). A tela de
   seleção de instrumento (telaInstrumento.js) trava a escolha de
   qualquer instrumento com `calibracao` null — nunca deixa o app
   tentar desenhar um braço com calibração incompleta. */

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
    calibracao: null,   /* PENDENTE — falta CORDAS_Y_NUT/CORDAS_Y_BRIDGE, ver calibracaoParcial abaixo */
    /* ================= Calibração PARCIAL (WIP) =================
       OFFSET_NUT_X/OFFSET_FRET21_X já medidos por regressão sobre os
       marcadores reais de casa (erro sub-2px) — alta confiança. Faltam
       CORDAS_Y_NUT/CORDAS_Y_BRIDGE (posição das 6 cordas), fechados
       visualmente com dev-calibracao.html (ver src/devCalibracao.js —
       ferramenta temporária de dev, remover depois de usar ou manter
       como utilitário). Campo SEPARADO de `calibracao` de propósito:
       enquanto CORDAS_Y_* não existirem aqui, `calibracao` continua
       null e o instrumento continua indisponível pra seleção (ver
       telaInstrumento.js) — nunca deixa o app tentar desenhar um
       braço com metade dos dados. Depois de fechar as cordas, migrar
       este bloco inteiro pra dentro de `calibracao` (mesmo formato do
       Baixo acima) e apagar este campo. */
    calibracaoParcial: {
      player: {
        bg: bgViolaoPlayer,
        imgW: 1884, imgH: 567,
        OFFSET_NUT_X: 0.0990,
        OFFSET_FRET21_X: 0.6537   /* já referente à casa 19 = maxFret do violão */
      },
      teacher: {
        bg: bgViolaoTeacher,
        imgW: 1884, imgH: 567,
        OFFSET_NUT_X: 0.7303,
        OFFSET_FRET21_X: 0.1795   /* idem, casa 19 */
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
    calibracao: null,   /* PENDENTE — falta CORDAS_Y_NUT/CORDAS_Y_BRIDGE, ver calibracaoParcial abaixo */
    /* Calibração PARCIAL (WIP) — ver comentário completo no Violão
       acima, mesmo mecanismo. OFFSET_FRET21_X medido DIRETO na casa 21
       (não veio da regressão original, que mirava casa 22 — descartada
       por causa do captador): guitarra instrumentista x≈1757px de
       2025px, professor de frente x≈267px de 2025px. */
    calibracaoParcial: {
      player: {
        bg: bgGuitarraPlayer,
        imgW: 2025, imgH: 652,
        OFFSET_NUT_X: 0.1660,
        OFFSET_FRET21_X: 0.8677   /* casa 21 (não 22 — ver comentário do maxFret acima) */
      },
      teacher: {
        bg: bgGuitarraTeacher,
        imgW: 2025, imgH: 652,
        OFFSET_NUT_X: 0.8335,
        OFFSET_FRET21_X: 0.1318   /* casa 21, idem */
      }
    }
  }
};
