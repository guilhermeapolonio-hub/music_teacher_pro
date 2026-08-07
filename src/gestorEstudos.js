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
import { lerValor, gravarValor, carregarAulas } from './storage.js';

const CHAVE_META_DIARIA = 'btp_meta_diaria';
const CHAVE_META_SEMANA = 'btp_meta_semana';
const CHAVE_DIAS_PRATICADOS = 'bass_teacher_dias_praticados';
const PREFIXO_TEMPO_DIA = 'bass_teacher_tempo_';   /* + YYYY_MM_DD = segundos do dia inteiro */
const INTERVALO_ACUMULO_MS = 5000; /* persiste a cada 5s de prática (a UI atualiza a cada frame — ver player.js) */

let inicioSessao = null;   /* timestamp do trecho de prática em andamento, ou null */
let timerAcumulo = null;
let timerVisor = null;     /* tick de 1s do cronômetro/barras enquanto a prática está ativa */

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

/* Registra que a META DIÁRIA de hoje foi CUMPRIDA (100%): ajusta os dias
   consecutivos (último dia = ontem → +1 · = hoje → mantém ·
   anterior/nunca → reseta p/ 1) e soma hoje ao histórico de dias
   praticados (p/ meta semanal).
   Prática PARCIAL não conta o dia: a barra e a % do dia sobem
   normalmente, mas a Meta Semanal e o streak só avançam quando o tempo
   acumulado hoje atinge/ultrapassa a meta diária configurada. */
function registrarMetaDiariaCumprida() {
  const ultimo = lerValor('bass_teacher_ultimo_dia', '');
  if (ultimo === hoje()) return;                                   /* dia já contabilizado */
  if (tempoHojeSegAoVivo() < estado.metaDiariaMin * 60) return;    /* meta do dia ainda não batida */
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

/* Cronômetro do painel Evolução (Modo Aluno): mostra o MESMO tempo de
   prática de hoje que alimenta a Meta Diária — não é uma contagem
   paralela. MM:SS até 1h; a partir daí H:MM:SS. */
function formatarCronometro(totalSeg) {
  const s = Math.max(0, Math.floor(totalSeg));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(seg)}` : `${pad(m)}:${pad(seg)}`;
}

/* Tempo de hoje num exercício específico, somando o trecho em andamento
   quando ele é o exercício ativo (o único que está acumulando agora). */
function tempoExercicioAoVivo(exId) {
  return tempoExercicioHojeSeg(exId) + (exId === estado.exercicioAtivoId ? elapsedSessaoSeg() : 0);
}

/* Meta de cada exercício = meta diária da aula dividida pela quantidade
   de exercícios dela. Assim a soma dos exercícios é exatamente a meta do
   dia — o "progresso total da aula" e o anel "Hoje" contam a mesma
   história, sem inventar um segundo alvo por exercício no modelo de
   dados (que hoje não tem esse campo). Usa a meta da PRÓPRIA aula (não
   estado.metaDiariaMin) pra também valer nas aulas não selecionadas,
   que aparecem no checklist da sidebar. */
function metaExercicioSeg(aula) {
  const n = Math.max(1, (aula.exercicios || []).length);
  return ((aula.metaDiariaMin || estado.metaDiariaMin) * 60) / n;
}

/* Status de conclusão de uma aula, pela mesma régua das barras de
   energia: um exercício está concluído quando bateu a meta individual. */
export function statusAula(aula) {
  const exs = (aula && aula.exercicios) || [];
  if (!exs.length) return { concluidos: 0, total: 0, estado: 'nao-iniciado' };
  const meta = metaExercicioSeg(aula);
  let concluidos = 0, algumIniciado = false;
  exs.forEach(ex => {
    const seg = tempoExercicioAoVivo(ex.id);
    if (seg > 0) algumIniciado = true;
    if (seg >= meta) concluidos++;
  });
  return {
    concluidos, total: exs.length,
    estado: concluidos === exs.length ? 'concluido' : (algumIniciado ? 'progresso' : 'nao-iniciado')
  };
}

const ROTULO_STATUS = { concluido: 'Concluído', progresso: 'Em Progresso', 'nao-iniciado': 'Não Iniciado' };

/* Atualiza EM PLACE o checklist de aulas da sidebar (badge, checkbox,
   contagem e barra do rodapé). Em place, e não redesenhando a lista, de
   propósito: isso roda a cada segundo durante a prática — reconstruir o
   HTML toda hora derrubaria foco/hover e piscaria a lista. Quem monta a
   lista é renderAlunoAulas() em biblioteca.js. */
export function atualizarStatusAulas() {
  const lista = $('aulasLista');
  if (!lista) return;
  const aulas = carregarAulas();
  let concluidas = 0;
  aulas.forEach(aula => {
    const st = statusAula(aula);
    if (st.estado === 'concluido') concluidas++;
    const linha = lista.querySelector(`[data-aula-id="${aula.id}"]`);
    if (!linha) return;
    linha.classList.remove('st-concluido', 'st-progresso', 'st-nao-iniciado');
    linha.classList.add('st-' + st.estado);
    const badge = linha.querySelector('.checklist-badge');
    if (badge) badge.textContent = ROTULO_STATUS[st.estado];
    const box = linha.querySelector('.checklist-box');
    if (box) box.textContent = st.estado === 'concluido' ? '☑' : '☐';
  });
  const pctCurso = aulas.length ? Math.round((concluidas / aulas.length) * 100) : 0;
  const cont = $('aulasContagem');
  if (cont) cont.textContent = `${concluidas}/${aulas.length} (${pctCurso}%)`;
  const barra = $('aulasBarraFill');
  if (barra) barra.style.width = pctCurso + '%';
}

/* Faixa do rodapé da pedaleira: aula ativa + exercício selecionado, só
   texto (com ellipsis via CSS) — o vidro da pedaleira é pequeno demais
   pra caber uma lista de barras por exercício, então aqui é só o
   essencial de "onde o aluno está agora". title="" espelha o texto
   completo, pra funcionar como tooltip quando o ellipsis cortar o nome. */
function renderFaixaExercicioAtivo() {
  const nomeAulaEl = $('pedaleiraAulaNome'), nomeExEl = $('pedaleiraExercicioNome');
  if (!nomeAulaEl || !nomeExEl) return;
  const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
  const nomeAula = aula ? aula.nome : 'Nenhuma aula selecionada';
  nomeAulaEl.textContent = nomeAula;
  nomeAulaEl.title = nomeAula;
  const ex = exercicioAtivo();
  const nomeEx = ex ? ex.name : 'Nenhum exercício selecionado';
  nomeExEl.textContent = nomeEx;
  nomeExEl.title = nomeEx;
}

/* Redesenha as três barras do painel (chamada a cada frame durante o
   playback — ver player.js — e em qualquer mudança de estado relevante;
   só lê, nunca grava, então é seguro chamar com frequência). */
export function atualizarPainelEstudos() {
  /* Cronômetro (Evolução): sem controles próprios — só espelha o timer
     de prática, que o player já liga/desliga. A classe .rodando acende
     os dígitos em verde enquanto a prática está ativa. */
  const elCron = $('cronometroVisor');
  if (elCron) {
    elCron.textContent = formatarCronometro(tempoHojeSegAoVivo());
    elCron.classList.toggle('rodando', inicioSessao !== null);
  }

  /* Anel 1 — "Hoje": % da meta diária. dashoffset animado via
     transition CSS (ver .anel-fill em estilo.css). */
  const raio = 52, circ = 2 * Math.PI * raio;
  const pctDiario = progressoPct();
  const elAnelFill = $('anelProgressoFill');
  if (elAnelFill) {
    elAnelFill.style.strokeDasharray = String(circ);
    elAnelFill.style.strokeDashoffset = String(circ * (1 - pctDiario / 100));
  }
  const elAnelPct = $('anelProgressoPct');
  if (elAnelPct) elAnelPct.textContent = pctDiario + '%';

  /* Anel 2 — "Semana": dias em que a meta diária foi 100% cumprida
     (ver registrarMetaDiariaCumprida) sobre a meta de dias/semana. */
  const semana = Math.min(diasEstaSemana(), estado.metaDiasSemana);
  const pctSemana = Math.min(100, (semana / estado.metaDiasSemana) * 100);
  const elSemanaFill = $('anelSemanaFill');
  if (elSemanaFill) {
    elSemanaFill.style.strokeDasharray = String(circ);
    elSemanaFill.style.strokeDashoffset = String(circ * (1 - pctSemana / 100));
  }
  const elSemanaTxt = $('anelSemanaTxt');
  if (elSemanaTxt) elSemanaTxt.textContent = `${semana}/${estado.metaDiasSemana}`;

  renderFaixaExercicioAtivo();
  atualizarStatusAulas();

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
}

/* Soma o trecho decorrido ao tempo do dia (total e do exercício ativo,
   se houver), contabiliza o dia se a meta foi batida e atualiza o painel. */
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
  registrarMetaDiariaCumprida();
  atualizarPainelEstudos();
}

/* Tick de 1s enquanto a prática está ativa: confere se a meta do dia
   acabou de ser batida — assim a Meta Semanal e o streak engatam na
   tela no segundo em que os 100% caem, sem esperar o ciclo de 5s da
   persistência (registrarMetaDiariaCumprida é idempotente: sai cedo se
   o dia já foi contabilizado). Depois redesenha o painel. */
function tickPratica() {
  registrarMetaDiariaCumprida();
  atualizarPainelEstudos();
}

/* O player começou a tocar (exercício ou metrônomo): inicia a contagem
   de prática ativa. Chamado pelo player.js — timer 100% sincronizado
   ao estado do playback. */
export function iniciarSessaoPratica() {
  if (inicioSessao !== null) return;
  inicioSessao = Date.now();
  timerAcumulo = setInterval(acumular, INTERVALO_ACUMULO_MS);
  /* Tick de 1s do cronômetro e das barras: independente do
     requestAnimationFrame do player (que só roda com exercício tocando
     e pode ser suspenso pelo navegador em aba de fundo) — garante que
     o visor e a Meta Diária andem de segundo em segundo mesmo no
     metrônomo solto. Só redesenha; a persistência continua a cada 5s. */
  timerVisor = setInterval(tickPratica, 1000);
  atualizarPainelEstudos();   /* acende o visor na hora, sem esperar 1s */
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
  clearInterval(timerVisor);
  timerVisor = null;
  atualizarPainelEstudos();   /* congela o visor no valor final e apaga o .rodando */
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
