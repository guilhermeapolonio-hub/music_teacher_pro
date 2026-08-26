/* ================= Entrada =================
   Ponto de partida do app: importa o estilo, monta a interface inicial
   e liga os controles. */

/* Fonte Inter (auto-hospedada via @fontsource — sem requisição externa). */
import '@fontsource/inter/400.css';
import '@fontsource/inter/500.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import '@fontsource/inter/800.css';
import './estilo.css';
import { setInstrumento, MAX_FRET } from './modelo.js';
import { estado } from './estado.js';
import { prepararSamplesDoInstrumento } from './audio.js';
import { buildFretboard } from './braco.js';
import { populateLibSelects } from './escalas.js';
import {
  renderAulasCriadas, renderAlunoAulas, popularSelectModulos, popularSelectModuloExistente,
  popularSelectModuloCurso, atualizarCartoesFluxo, migrateLegacyData
} from './biblioteca.js';
import { renderTimeline } from './linhaDoTempo.js';
import { inicializarControles } from './controles.js';
import { inicializarGestorEstudos } from './gestorEstudos.js';
import { prepararFotosMaos } from './maos.js';
import { inicializarModo } from './modo.js';
import { montarBalaoLeitura } from './balaoLeitura.js';
import { inicializarTreinoExercicio } from './treinoExercicio.js';
import { inicializarMic } from './mic.js';
import { inicializarRouter } from './router.js';
import { inicializarProgresso } from './progresso.js';
import { inicializarEsqueletoAula } from './esqueletoAula.js';
import { inicializarSeletoresGestor } from './seletoresGestor.js';
import { renderSessaoUI } from './cadastroDemo.js';
import { renderTelaInstrumento } from './telaInstrumento.js';
import { inicializarAcordesFaixa } from './acordesFaixa.js';
import { inicializarRepeticoesOverlay } from './repeticoesOverlay.js';

/* Sincroniza STRINGS/MAX_FRET (modelo.js) com o instrumento já salvo
   ANTES de qualquer coisa que leia isso (buildFretboard logo abaixo,
   principalmente) — sem isto, todo F5/boot normal reiniciava sempre
   com os dados do Baixo (valor inicial de STRINGS/MAX_FRET em
   modelo.js), ignorando o instrumento persistido; só uma troca via
   telaInstrumento.js (que chama setInstrumento diretamente) corrigia
   isso, e só até o próximo reload. Sem instrumento salvo ainda
   (1ª visita), fica no default (Baixo) mesmo — a rota #instrumento
   assume antes de qualquer tela real aparecer (ver router.js).
   estado.fretLo/fretHi (janela de casas visíveis do braço) também
   precisam se ajustar: o valor inicial de fretHi em estado.js é fixo
   em 21 (não deriva de MAX_FRET — evita import circular estado.js↔
   modelo.js), então um instrumento com menos casas (violão, 19) sem
   este ajuste desenharia posições fantasma além da última casa real
   da foto. `MAX_FRET` é `let` (binding vivo — ver modelo.js): já
   reflete o instrumento recém-sincronizado nesta mesma linha. */
if (estado.instrumentoAtivo) {
  setInstrumento(estado.instrumentoAtivo);
  estado.fretLo = 0;
  estado.fretHi = MAX_FRET;
}
document.body.dataset.instrumento = estado.instrumentoAtivo || 'baixo';   /* CSS de UI por-instrumento (ex.: toggle Acordes do Harmonia, estilo.css) reage a isto — sem instrumento salvo ainda, fica no default (Baixo), coerente com STRINGS/MAX_FRET acima */

/* Pré-carrega os SAMPLES do instrumento ativo (mini-sampler, ver
   samples.js/audio.js) em paralelo ao boot — fire-and-forget: enquanto
   carregam (ou se a rede falhar), o playback usa o fallback de
   osciladores, nunca fica mudo. Indicador simples: botões Play
   esmaecidos (.conectando, mesmo padrão do botão de mic) até resolver. */
{
  const botoesPlay = ['playBtn', 'gestorPlayBtn'].map(id => document.getElementById(id)).filter(Boolean);
  botoesPlay.forEach(b => b.classList.add('conectando'));
  prepararSamplesDoInstrumento().finally(() => botoesPlay.forEach(b => b.classList.remove('conectando')));
}

migrateLegacyData();          /* cria "Curso Padrão" se houver dados de antes da hierarquia de Cursos */
buildFretboard();
populateLibSelects();
popularSelectModulos();
popularSelectModuloExistente();
popularSelectModuloCurso();
atualizarCartoesFluxo();
renderAulasCriadas();
renderAlunoAulas();
renderTimeline();
inicializarControles();
renderSessaoUI();              /* badge "logado como" (MOCKUP) reflete sessão já salva, se houver — sobrevive a reload */
renderTelaInstrumento();       /* monta os cards de escolha de instrumento (#instrumento) — o badge (renderInstrumentoBadge) é recalculado pelo próprio router a cada rota, inclusive a inicial */
inicializarGestorEstudos();   /* restaura consistência/tempo/anel ao abrir */
prepararFotosMaos();          /* remove o fundo branco das fotos das mãos */
inicializarModo();            /* restaura o modo (professor/aluno) e liga o seletor */
montarBalaoLeitura();          /* envolve o texto da tela de leitura no balão glass (ver balaoLeitura.js) */
inicializarTreinoExercicio();  /* registra o observador de conclusão automática por tempo no player */
inicializarMic();              /* botão Plugged/Mic do Painel do Aluno */
inicializarRouter();           /* por último: as rotas pressupõem modo/estado/UI já inicializados */
inicializarProgresso();        /* depois do router: cobre o boot já em #progresso (o observer pega as trocas) */
inicializarEsqueletoAula();    /* depois do router: o 1º render já lê body[data-rota] correto */
inicializarSeletoresGestor();  /* registra o callback de navegação e faz o 1º render das caixas */
inicializarAcordesFaixa();     /* faixa de cifra da Prática: polling leve auto-atualiza render + destaque do playback */
inicializarRepeticoesOverlay(); /* sinais ‖:/:‖/1ª/2ª na régua da Moderna: mesmo padrão de polling por assinatura */
