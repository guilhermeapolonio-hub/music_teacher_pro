/* ================= Gestor de Estudos =================
   Painel de desempenho do cabeçalho: tempo de prática ativa, consistência
   diária (dias consecutivos + dias praticados na semana) e anel de
   progresso da meta do dia. NÃO é gamificação de jogo — é gestão de
   rotina de treino (ver CLAUDE.md). Toda a persistência passa pelo
   storage.js. As metas (estado.metaDiariaMin / estado.metaDiasSemana)
   são definidas pelo professor e vividas pelo aluno no Modo Aluno.

   Chaves: bass_teacher_tempo_YYYY_MM_DD (segundos do dia),
   bass_teacher_dias_consecutivos, bass_teacher_ultimo_dia,
   bass_teacher_dias_praticados (histórico de dias com prática, p/
   contar quantos caem na semana corrente), btp_meta_diaria e
   btp_meta_semana (metas — ver estado.js). */

import { $ } from './dom.js';
import { estado, emModoAluno } from './estado.js';
import { lerValor, gravarValor, carregarBiblioteca } from './storage.js';

const CHAVE_META_DIARIA = 'btp_meta_diaria';
const CHAVE_META_SEMANA = 'btp_meta_semana';
const CHAVE_DIAS_PRATICADOS = 'bass_teacher_dias_praticados';
const BONUS_CONCLUIDO_PCT = 10;    /* cada exercício concluído soma 10% à meta do dia */
const INTERVALO_ACUMULO_MS = 5000; /* persiste/atualiza a cada 5s de prática */
const RAIO_ANEL = 18;              /* r do círculo no SVG do card */

let inicioSessao = null;   /* timestamp do trecho de prática em andamento, ou null */
let timerAcumulo = null;

const pad = n => String(n).padStart(2, '0');
const chaveDia = d => `${d.getFullYear()}_${pad(d.getMonth() + 1)}_${pad(d.getDate())}`;
const hoje = () => chaveDia(new Date());
const ontem = () => { const d = new Date(); d.setDate(d.getDate() - 1); return chaveDia(d); };
const chaveTempo = () => 'bass_teacher_tempo_' + hoje();

const tempoHojeSeg = () => lerValor(chaveTempo(), 0);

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

/* % da meta do dia: tempo ativo / meta diária + bônus por exercício concluído. */
function progressoPct() {
  const base = (tempoHojeSeg() / (estado.metaDiariaMin * 60)) * 100;
  const bonus = carregarBiblioteca().filter(x => x.concluido).length * BONUS_CONCLUIDO_PCT;
  return Math.min(100, Math.round(base + bonus));
}

/* Exercício ativo (carregado da biblioteca), se houver. Lê direto do
   storage.js (não de biblioteca.js) para não criar import circular —
   biblioteca.js já importa este módulo. */
function exercicioAtivo() {
  if (estado.exercicioAtivoId == null) return null;
  return carregarBiblioteca().find(x => x.id === estado.exercicioAtivoId) || null;
}

/* Mensagem dinâmica proporcional ao progresso. */
function mensagemProgresso(pct) {
  if (pct >= 100) return 'Meta do dia concluída! 🎉';
  if (pct >= 71) return 'Muito bom! Continue praticando';
  if (pct >= 31) return 'Bom ritmo!';
  return 'Hora de aquecer!';
}

/* Redesenha os três cards do painel (consistência, tempo e anel). */
export function atualizarPainelEstudos() {
  const dias = lerValor('bass_teacher_dias_consecutivos', 0);
  const elDias = $('consistenciaVal');
  if (elDias) elDias.textContent = dias > 0 ? `${dias} ${dias === 1 ? 'dia' : 'dias'}` : '—';
  const elDiasLabel = $('consistenciaLabel');
  if (elDiasLabel) {
    /* no Modo Aluno, a legenda troca p/ a meta semanal definida pelo professor */
    const semana = Math.min(diasEstaSemana(), estado.metaDiasSemana);
    elDiasLabel.textContent = emModoAluno()
      ? `${semana}/${estado.metaDiasSemana} dias esta semana`
      : 'Consistência';
  }
  const elTempo = $('tempoTreinoVal');
  if (elTempo) elTempo.textContent = `${Math.floor(tempoHojeSeg() / 60)} / ${estado.metaDiariaMin} min`;
  const pct = progressoPct();
  const anel = $('anelProg');
  if (anel) {
    const C = 2 * Math.PI * RAIO_ANEL;
    anel.style.strokeDasharray = C.toFixed(1);
    anel.style.strokeDashoffset = (C * (1 - pct / 100)).toFixed(1);
  }
  const elPct = $('anelPct'); if (elPct) elPct.textContent = pct + '%';
  const elMsg = $('progressoMsg'); if (elMsg) elMsg.textContent = mensagemProgresso(pct);
  /* meta do dia atingida: destaque de celebração (dourado) no card */
  const cardProgresso = document.querySelector('.sc-progresso');
  if (cardProgresso) cardProgresso.classList.toggle('meta-ok', pct >= 100);
  /* Modo Aluno: nome/detalhes do exercício ativo (selecionado na Biblioteca) */
  const elGeNome = $('geNome'), elGeDetalhes = $('geDetalhes');
  if (elGeNome) {
    const ex = exercicioAtivo();
    elGeNome.textContent = ex ? ex.name : 'Nenhum exercício selecionado';
    if (elGeDetalhes) elGeDetalhes.textContent = ex ? `${ex.nivel || '—'} · ${ex.bpm || 80} BPM · ${ex.sig || 4}/4` : '';
  }
}

/* Soma o trecho decorrido ao tempo do dia, registra a prática e atualiza. */
function acumular() {
  if (inicioSessao === null) return;
  const agora = Date.now();
  const deltaSeg = (agora - inicioSessao) / 1000;
  inicioSessao = agora;
  if (deltaSeg <= 0) return;
  gravarValor(chaveTempo(), tempoHojeSeg() + deltaSeg);
  registrarPraticaDeHoje();
  atualizarPainelEstudos();
}

/* O player começou a tocar (exercício ou metrônomo): inicia a contagem
   de prática ativa. */
export function iniciarSessaoPratica() {
  if (inicioSessao !== null) return;
  inicioSessao = Date.now();
  timerAcumulo = setInterval(acumular, INTERVALO_ACUMULO_MS);
}

/* O player parou: acumula o restante e encerra a contagem. */
export function pausarSessaoPratica() {
  if (inicioSessao === null) return;
  acumular();
  inicioSessao = null;
  clearInterval(timerAcumulo);
  timerAcumulo = null;
}

/* Exercício marcado como concluído na biblioteca: conta como prática do
   dia e reflete o bônus no anel. */
export function aoConcluirExercicio() {
  registrarPraticaDeHoje();
  atualizarPainelEstudos();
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
