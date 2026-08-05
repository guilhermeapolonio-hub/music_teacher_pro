/* ================= Gestor de Estudos =================
   Painel de desempenho: timer de prática 100% sincronizado ao playback
   (Play inicia, Pause/Stop congela, Play de novo retoma do ponto exato)
   e três barras de progresso — Progresso Diário, Meta Semanal e
   Progresso no Nível. NÃO é gamificação de jogo — é gestão de rotina de
   treino (ver CLAUDE.md); "nível" usa a mesma nomenclatura profissional
   já usada nos exercícios (Iniciante/Intermediário/Avançado), não XP de
   jogo. Toda a persistência passa pelo storage.js.

   Chaves: bass_teacher_tempo_YYYY_MM_DD (segundos do dia inteiro),
   bass_teacher_ex_tempo_<id>_YYYY_MM_DD (segundos do dia no exercício
   ativo), bass_teacher_dias_consecutivos, bass_teacher_ultimo_dia,
   bass_teacher_dias_praticados (histórico p/ a meta semanal), e
   btp_meta_diaria / btp_meta_semana (metas — ver estado.js). */

import { $ } from './dom.js';
import { estado } from './estado.js';
import { lerValor, gravarValor, lerValoresComPrefixo, carregarAulas } from './storage.js';

const CHAVE_META_DIARIA = 'btp_meta_diaria';
const CHAVE_META_SEMANA = 'btp_meta_semana';
const CHAVE_DIAS_PRATICADOS = 'bass_teacher_dias_praticados';
const PREFIXO_TEMPO_DIA = 'bass_teacher_tempo_';   /* + YYYY_MM_DD = segundos do dia inteiro */
const INTERVALO_ACUMULO_MS = 5000; /* persiste a cada 5s de prática (a UI atualiza a cada frame — ver player.js) */

/* Progresso no Nível: faixas de tempo TOTAL acumulado (minutos, todos os
   dias), na mesma nomenclatura de nível já usada nos exercícios da
   biblioteca — não são faixas de XP de jogo, e sim uma progressão de
   currículo (quanto o aluno já treinou no total). Limites são um
   padrão razoável, ajustável aqui se o professor achar melhor. */
const NIVEIS = [
  { nome: 'Iniciante', min: 0 },
  { nome: 'Intermediário', min: 300 },
  { nome: 'Avançado', min: 900 },
];

let inicioSessao = null;   /* timestamp do trecho de prática em andamento, ou null */
let timerAcumulo = null;

const pad = n => String(n).padStart(2, '0');
const chaveDia = d => `${d.getFullYear()}_${pad(d.getMonth() + 1)}_${pad(d.getDate())}`;
const hoje = () => chaveDia(new Date());
const ontem = () => { const d = new Date(); d.setDate(d.getDate() - 1); return chaveDia(d); };
const chaveTempo = () => PREFIXO_TEMPO_DIA + hoje();
const chaveTempoExercicio = exId => `bass_teacher_ex_tempo_${exId}_${hoje()}`;

const tempoHojeSeg = () => lerValor(chaveTempo(), 0);
const tempoExercicioHojeSeg = exId => exId == null ? 0 : lerValor(chaveTempoExercicio(exId), 0);

/* Segundos decorridos na sessão de prática em andamento, ainda não
   persistidos (persiste a cada 5s — ver acumular()). Isso é o que
   permite o timer "retomar do exato ponto" e a UI andar em tempo real
   a cada frame sem esperar o próximo ciclo de persistência. */
const elapsedSessaoSeg = () => inicioSessao === null ? 0 : (Date.now() - inicioSessao) / 1000;

const tempoHojeSegAoVivo = () => tempoHojeSeg() + elapsedSessaoSeg();
const tempoExercicioHojeSegAoVivo = () => tempoExercicioHojeSeg(estado.exercicioAtivoId) + elapsedSessaoSeg();

/* Soma todo o histórico de segundos praticados (todos os dias já
   registrados) — usado só pela barra de Progresso no Nível. */
function tempoTotalAcumuladoSeg() {
  return lerValoresComPrefixo(PREFIXO_TEMPO_DIA).reduce((soma, seg) => soma + (Number(seg) || 0), 0);
}
const tempoTotalAcumuladoSegAoVivo = () => tempoTotalAcumuladoSeg() + elapsedSessaoSeg();

/* Início (segunda-feira, 00:00) da semana corrente. */
function inicioSemanaAtual() {
  const d = new Date();
  const diaSemana = (d.getDay() + 6) % 7;   /* 0=segunda ... 6=domingo */
  d.setDate(d.getDate() - diaSemana);
  d.setHours(0, 0, 0, 0);
  return d;
}

/* Quantos dias distintos do histórico caem na semana corrente. */
function diasEstaSemana() {
  const inicio = inicioSemanaAtual();
  const historico = lerValor(CHAVE_DIAS_PRATICADOS, []);
  return historico.filter(k => {
    const [y, m, d] = k.split('_').map(Number);
    return new Date(y, m - 1, d) >= inicio;
  }).length;
}

/* Registra que houve prática hoje: ajusta os dias consecutivos
   (último dia = ontem → +1 · = hoje → mantém · anterior/nunca → reseta
   p/ 1) e soma hoje ao histórico de dias praticados (p/ meta semanal). */
function registrarPraticaDeHoje() {
  const ultimo = lerValor('bass_teacher_ultimo_dia', '');
  if (ultimo === hoje()) return;
  const dias = ultimo === ontem() ? lerValor('bass_teacher_dias_consecutivos', 0) + 1 : 1;
  gravarValor('bass_teacher_dias_consecutivos', dias);
  gravarValor('bass_teacher_ultimo_dia', hoje());
  const historico = lerValor(CHAVE_DIAS_PRATICADOS, []);
  if (!historico.includes(hoje())) {
    historico.push(hoje());
    gravarValor(CHAVE_DIAS_PRATICADOS, historico);
  }
}

/* % da meta do dia: tempo ativo (ao vivo) / meta diária. */
function progressoPct() {
  return Math.min(100, Math.round((tempoHojeSegAoVivo() / (estado.metaDiariaMin * 60)) * 100));
}

/* Nível atual (pela nomenclatura Iniciante/Intermediário/Avançado) e
   progresso dentro da faixa, a partir do tempo total acumulado. */
function nivelInfo() {
  const totalMin = tempoTotalAcumuladoSegAoVivo() / 60;
  let atual = NIVEIS[0], prox = NIVEIS[1];
  for (let i = NIVEIS.length - 1; i >= 0; i--) {
    if (totalMin >= NIVEIS[i].min) { atual = NIVEIS[i]; prox = NIVEIS[i + 1] || null; break; }
  }
  if (!prox) return { nome: atual.nome, pct: 100, max: true };
  const dentro = totalMin - atual.min;
  const largura = prox.min - atual.min;
  return { nome: atual.nome, pct: Math.min(100, (dentro / largura) * 100), max: false, dentro: Math.floor(dentro), largura };
}

/* Exercício ativo (dentro de uma aula salva), se houver. Lê direto do
   storage.js (não de biblioteca.js) para não criar import circular —
   biblioteca.js já importa este módulo. */
function exercicioAtivo() {
  if (estado.exercicioAtivoId == null) return null;
  for (const aula of carregarAulas()) {
    const ex = (aula.exercicios || []).find(x => x.id === estado.exercicioAtivoId);
    if (ex) return ex;
  }
  return null;
}

/* Nível da aula ativa (Modo Aluno), se houver. */
function nivelAulaAtiva() {
  if (estado.aulaAtivaId == null) return '';
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  return aula ? (aula.nivel || '') : '';
}

/* Rótulo de compasso de um exercício SALVO — lista esparsa de trocas
   (formato novo, ver biblioteca.js) com 1 entrada = fórmula única,
   mais de 1 = compasso alternado ("variado"); exercícios salvos antes
   dessa mudança só têm o campo antigo `sig` (numerador, sempre /4). */
function rotuloCompassosSalvos(ex) {
  if (ex.compassos && ex.compassos.length) {
    return ex.compassos.length === 1 ? `${ex.compassos[0].num}/${ex.compassos[0].den}` : 'variado';
  }
  return `${ex.sig || 4}/4`;
}

/* Mensagem dinâmica proporcional ao progresso diário. */
function mensagemProgresso(pct) {
  if (pct >= 100) return 'Meta do dia concluída! 🎉';
  if (pct >= 71) return 'Muito bom! Continue praticando';
  if (pct >= 31) return 'Bom ritmo!';
  return 'Hora de aquecer!';
}

/* Redesenha as três barras do painel (chamada a cada frame durante o
   playback — ver player.js — e em qualquer mudança de estado relevante;
   só lê, nunca grava, então é seguro chamar com frequência). */
export function atualizarPainelEstudos() {
  const dias = lerValor('bass_teacher_dias_consecutivos', 0);

  /* Barra 1 — Progresso Diário (tempo total praticado hoje / meta diária) */
  const minutosHoje = Math.floor(tempoHojeSegAoVivo() / 60);
  const elDiariaTxt = $('barraDiariaTxt');
  if (elDiariaTxt) elDiariaTxt.textContent = `${minutosHoje} de ${estado.metaDiariaMin} min`;
  const pctDiario = progressoPct();
  const elDiariaFill = $('barraDiariaFill');
  if (elDiariaFill) elDiariaFill.style.width = pctDiario + '%';
  const elDiariaMsg = $('barraDiariaMsg');
  if (elDiariaMsg) elDiariaMsg.textContent = mensagemProgresso(pctDiario);
  const itemDiaria = $('barraDiaria');
  if (itemDiaria) itemDiaria.classList.toggle('meta-ok', pctDiario >= 100);

  /* Gráfico circular de desempenho (Modo Aluno, rodapé da sidebar): usa
     o mesmo % do Progresso Diário como valor de destaque — dashoffset
     animado via transition CSS (ver .anel-fill em estilo.css). */
  const elAnelFill = $('anelProgressoFill');
  if (elAnelFill) {
    const raio = 52, circ = 2 * Math.PI * raio;
    elAnelFill.style.strokeDasharray = String(circ);
    elAnelFill.style.strokeDashoffset = String(circ * (1 - pctDiario / 100));
  }
  const elAnelPct = $('anelProgressoPct');
  if (elAnelPct) elAnelPct.textContent = pctDiario + '%';

  /* Barra 2 — Meta Semanal (dias praticados nesta semana / meta de dias/semana) */
  const semana = Math.min(diasEstaSemana(), estado.metaDiasSemana);
  const elSemanalTxt = $('barraSemanalTxt');
  if (elSemanalTxt) elSemanalTxt.textContent = `${semana}/${estado.metaDiasSemana} dias`;
  const elSemanalFill = $('barraSemanalFill');
  if (elSemanalFill) elSemanalFill.style.width = Math.min(100, (semana / estado.metaDiasSemana) * 100) + '%';
  const elStreak = $('barraSemanalStreak');
  if (elStreak) elStreak.textContent = dias > 0 ? `🔥 ${dias} ${dias === 1 ? 'dia seguido' : 'dias seguidos'}` : '';
  const itemSemanal = $('barraSemanal');
  if (itemSemanal) itemSemanal.classList.toggle('meta-ok', semana >= estado.metaDiasSemana);

  /* Barra 3 — Progresso no Nível (tempo total acumulado dentro do nível atual) */
  const nivel = nivelInfo();
  const elNivelLbl = $('barraNivelLbl');
  if (elNivelLbl) elNivelLbl.textContent = `Progresso no Nível — ${nivel.nome}`;
  const elNivelTxt = $('barraNivelTxt');
  if (elNivelTxt) elNivelTxt.textContent = nivel.max ? 'Nível máximo atingido' : `${nivel.dentro} de ${nivel.largura} min`;
  const elNivelFill = $('barraNivelFill');
  if (elNivelFill) elNivelFill.style.width = nivel.pct + '%';

  /* Modo Aluno: nome/detalhes do exercício ativo (selecionado na Biblioteca) */
  const ex = exercicioAtivo();
  const elGeNome = $('geNome'), elGeDetalhes = $('geDetalhes');
  if (elGeNome) {
    elGeNome.textContent = ex ? ex.name : 'Nenhum exercício selecionado';
    if (elGeDetalhes) {
      const minutosNesteExercicio = Math.floor(tempoExercicioHojeSegAoVivo() / 60);
      elGeDetalhes.textContent = ex
        ? `${nivelAulaAtiva() || '—'} · ${ex.bpm || 80} BPM · ${rotuloCompassosSalvos(ex)} · ${minutosNesteExercicio} min hoje`
        : '';
    }
  }
  /* Modo Aluno: dica/orientação técnica do professor — surge assim que o
     exercício é carregado; sem anotação cadastrada, mensagem padrão. */
  const elDicaAluno = $('dicaAlunoTexto');
  if (elDicaAluno) {
    const texto = ex && ex.anotacao && ex.anotacao.trim();
    elDicaAluno.textContent = texto || 'Siga a digitação recomendada nas mãos abaixo.';
  }
}

/* Soma o trecho decorrido ao tempo do dia (total e do exercício ativo,
   se houver), registra a prática e atualiza o painel. */
function acumular() {
  if (inicioSessao === null) return;
  const agora = Date.now();
  const deltaSeg = (agora - inicioSessao) / 1000;
  inicioSessao = agora;
  if (deltaSeg <= 0) return;
  gravarValor(chaveTempo(), tempoHojeSeg() + deltaSeg);
  if (estado.exercicioAtivoId != null) {
    gravarValor(chaveTempoExercicio(estado.exercicioAtivoId), tempoExercicioHojeSeg(estado.exercicioAtivoId) + deltaSeg);
  }
  registrarPraticaDeHoje();
  atualizarPainelEstudos();
}

/* O player começou a tocar (exercício ou metrônomo): inicia a contagem
   de prática ativa. Chamado pelo player.js — timer 100% sincronizado
   ao estado do playback. */
export function iniciarSessaoPratica() {
  if (inicioSessao !== null) return;
  inicioSessao = Date.now();
  timerAcumulo = setInterval(acumular, INTERVALO_ACUMULO_MS);
}

/* O player parou (pause/stop): acumula o restante e congela a
   contagem — o próximo iniciarSessaoPratica() retoma do zero de novo
   (o tempo já decorrido fica persistido, nunca se perde). */
export function pausarSessaoPratica() {
  if (inicioSessao === null) return;
  acumular();
  inicioSessao = null;
  clearInterval(timerAcumulo);
  timerAcumulo = null;
}

/* Controles de meta (Modo Professor): campos numéricos que atualizam o
   estado central e persistem a escolha, refletindo na hora no painel. */
function inicializarControlesMeta() {
  const metaDiariaInput = $('metaDiariaInput');
  if (metaDiariaInput) {
    metaDiariaInput.value = estado.metaDiariaMin;
    metaDiariaInput.addEventListener('input', () => {
      const v = Math.max(1, parseInt(metaDiariaInput.value) || 1);
      estado.metaDiariaMin = v;
      gravarValor(CHAVE_META_DIARIA, v);
      atualizarPainelEstudos();
    });
  }
  const metaSemanaInput = $('metaSemanaInput');
  if (metaSemanaInput) {
    metaSemanaInput.value = estado.metaDiasSemana;
    metaSemanaInput.addEventListener('input', () => {
      const v = Math.min(7, Math.max(1, parseInt(metaSemanaInput.value) || 1));
      estado.metaDiasSemana = v;
      gravarValor(CHAVE_META_SEMANA, v);
      atualizarPainelEstudos();
    });
  }
}

/* Restaura o painel ao abrir o app; ao fechar a aba, salva o trecho em
   andamento (perda máxima de ~5s pelo intervalo de acúmulo). */
export function inicializarGestorEstudos() {
  window.addEventListener('beforeunload', pausarSessaoPratica);
  inicializarControlesMeta();
  atualizarPainelEstudos();
}
