/* ================= Registro de instrumentos =================
   Fonte de verdade de tudo que varia por instrumento: afinação
   (strings), número de casas (maxFret) e calibração fotográfica do
   braço (calibracao — ver braco.js). modelo.js lê STRINGS/MAX_FRET
   daqui pro instrumento ATIVO (via setInstrumento); braco.js lê
   calibracao daqui em vez de manter sua própria constante.

   violao/guitarra já têm calibracao completa (fotos + offsets X +
   CORDAS_Y_NUT/CORDAS_Y_BRIDGE, essa última lida por inspeção visual
   de pixel com dev-calibracao.html — ver src/devCalibracao.js). A tela
   de seleção de instrumento (telaInstrumento.js) trava a escolha de
   qualquer instrumento com `calibracao` null — nunca deixa o app
   tentar desenhar um braço com calibração incompleta; hoje só afeta
   instrumentos futuros que ainda não tiverem foto/calibração.

   PENDÊNCIA DE VERIFICAÇÃO VISUAL (violao.calibracao.teacher e
   guitarra.calibracao.teacher especificamente — os dois arrays
   'player' e os dois 'maxFret'/OFFSET_X já foram confirmados
   estruturalmente): braço.js indexa CORDAS_Y_NUT/CORDAS_Y_BRIDGE pela
   ORDEM VISUAL da linha (topo→base — ver stringOrder() em estado.js,
   que INVERTE essa ordem na visão 'teacher', mesmo mecanismo do "E em
   cima" do Baixo). Os valores 'teacher' de violão/guitarra abaixo
   estão exatamente como medidos na ferramenta (ordem de arquivo do
   `strings`, igual ao 'player') — uma tentativa de inverter esse array
   pra bater com a convenção de stringOrder() quebrou bandaY() (altura
   NEGATIVA, hitbox/bolinha some nas cordas extremas — braco.js
   assume CORDAS_Y_NUT crescente por linha), então foi revertida. Não
   consegui confirmar visualmente (captura de tela indisponível nesta
   sessão) se a ordem certa é a que está aqui (arquivo, sem inversão)
   ou a invertida com os valores certos remapeados — ambas as fotos
   podem ter sido enquadradas em qualquer sentido, não necessariamente
   espelhadas uma da outra como as do Baixo. Ação necessária: abrir
   #estudio com cada um selecionado, alternar Instrumentista/Professor
   de frente, e conferir se as bolinhas caem sobre as cordas reais na
   visão 'teacher' — se estiverem trocadas (bolinha da corda aguda
   sobre a corda grave ou vice-versa), usar dev-calibracao.html de novo
   pra essa combinação específica (a ferramenta já foi corrigida pra
   gerar a ordem certa por construção — ver comentário em
   devCalibracao.js). */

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
    /* CORDAS_Y_NUT/CORDAS_Y_BRIDGE lidas por inspeção visual de pixel
       com dev-calibracao.html (ver src/devCalibracao.js) — as cordas
       não têm marcador físico como as casas, então essa ferramenta
       (arrastar sobre a foto real, ler a fração Y) foi o jeito
       confiável de fechar isso. OFFSET_NUT_X/OFFSET_FRET21_X vêm da
       regressão original (erro sub-2px, alta confiança). */
    calibracao: {
      player: {
        bg: bgViolaoPlayer,
        imgW: 1884, imgH: 567,
        OFFSET_NUT_X: 0.0990,
        OFFSET_FRET21_X: 0.6537,   /* já referente à casa 19 = maxFret do violão */
        CORDAS_Y_NUT:    [0.4444, 0.4674, 0.4903, 0.5150, 0.5397, 0.5644],  /* E, B, G, D, A, E na pestana (topo → base) */
        CORDAS_Y_BRIDGE: [0.4339, 0.4603, 0.4868, 0.5132, 0.5397, 0.5661]   /* E, B, G, D, A, E na casa 19 */
      },
      teacher: {
        bg: bgViolaoTeacher,
        imgW: 1884, imgH: 567,
        OFFSET_NUT_X: 0.7303,
        OFFSET_FRET21_X: 0.1795,   /* idem, casa 19 */
        /* ATENÇÃO — pendência de verificação visual (ver comentário
           completo no topo do arquivo, "PENDÊNCIA DE VERIFICAÇÃO
           VISUAL"). Valores exatamente como medidos na ferramenta
           (ordem de arquivo E,B,G,D,A,E — mesma ordem do player acima).
           Uma tentativa de inverter esta ordem pra bater com a reversão de
           stringOrder() (teacher) causou altura NEGATIVA no cálculo de
           bandaY() — hitbox/bolinha quebrada nas cordas extremas — então
           foi revertida. Direção correta ainda não confirmada
           visualmente (sem captura de tela disponível nesta sessão). */
        CORDAS_Y_NUT:    [0.4392, 0.4656, 0.4903, 0.5150, 0.5414, 0.5661],  /* E, B, G, D, A, E — ordem de arquivo, NÃO confirmada visualmente pra esta visão */
        CORDAS_Y_BRIDGE: [0.4339, 0.4621, 0.4885, 0.5150, 0.5397, 0.5661]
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
    /* CORDAS_Y_NUT/CORDAS_Y_BRIDGE lidas por inspeção visual de pixel
       com dev-calibracao.html (ver comentário completo no Violão
       acima, mesmo mecanismo). OFFSET_FRET21_X medido DIRETO na casa
       21 (não veio da regressão original, que mirava casa 22 —
       descartada por causa do captador): guitarra instrumentista
       x≈1757px de 2025px, professor de frente x≈267px de 2025px. */
    calibracao: {
      player: {
        bg: bgGuitarraPlayer,
        imgW: 2025, imgH: 652,
        OFFSET_NUT_X: 0.1660,
        OFFSET_FRET21_X: 0.8677,   /* casa 21 (não 22 — ver comentário do maxFret acima) */
        CORDAS_Y_NUT:    [0.3896, 0.4233, 0.4571, 0.4908, 0.5245, 0.5583],  /* E, B, G, D, A, E na pestana (topo → base) */
        CORDAS_Y_BRIDGE: [0.3742, 0.4095, 0.4433, 0.4770, 0.5107, 0.5460]   /* E, B, G, D, A, E na casa 21 */
      },
      teacher: {
        bg: bgGuitarraTeacher,
        imgW: 2025, imgH: 652,
        OFFSET_NUT_X: 0.8335,
        OFFSET_FRET21_X: 0.1318,   /* casa 21, idem */
        /* ATENÇÃO — pendência de verificação visual, ver comentário
           completo no Violão acima (mesma situação: uma tentativa de
           inverter esta ordem quebrou bandaY() com altura negativa;
           revertida pros valores originais medidos, ordem de arquivo). */
        CORDAS_Y_NUT:    [0.4310, 0.4632, 0.4939, 0.5261, 0.5567, 0.5890],  /* E, B, G, D, A, E — ordem de arquivo, NÃO confirmada visualmente pra esta visão */
        CORDAS_Y_BRIDGE: [0.3957, 0.4294, 0.4632, 0.4969, 0.5307, 0.5644]
      }
    }
  }
};
