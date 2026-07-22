/* ================= Gestor de Estudos =================
   Painel de desempenho do cabeçalho: tempo de prática ativa, consistência
   diária (dias consecutivos) e anel de progresso da meta do dia.
   NÃO é gamificação de jogo — é gestão de rotina de treino (ver CLAUDE.md).
   Toda a persistência passa pelo storage.js.

   Chaves: bass_teacher_tempo_YYYY_MM_DD (segundos do dia),
   bass_teacher_dias_consecutivos, bass_teacher_ultimo_dia,
   bass_teacher_meta_min (meta diária; padrão 15). */

import { $ } from './dom.js';
import { lerValor, gravarValor, carregarBiblioteca } from './storage.js';

const META_PADRAO_MIN = 15;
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

const metaMin = () => lerValor('bass_teacher_meta_min', META_PADRAO_MIN);
const tempoHojeSeg = () => lerValor(chaveTempo(), 0);

/* Registra que houve prática hoje e ajusta os dias consecutivos:
   último dia = ontem → +1 · = hoje → mantém · anterior/nunca → reseta p/ 1. */
function registrarPraticaDeHoje() {
  const ultimo = lerValor('bass_teacher_ultimo_dia', '');
  if (ultimo === hoje()) return;
  const dias = ultimo === ontem() ? lerValor('bass_teacher_dias_consecutivos', 0) + 1 : 1;
  gravarValor('bass_teacher_dias_consecutivos', dias);
  gravarValor('bass_teacher_ultimo_dia', hoje());
}

/* % da meta do dia: tempo ativo / meta + bônus por exercício concluído. */
function progressoPct() {
  const base = (tempoHojeSeg() / (metaMin() * 60)) * 100;
  const bonus = carregarBiblioteca().filter(x => x.concluido).length * BONUS_CONCLUIDO_PCT;
  return Math.min(100, Math.round(base + bonus));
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
  const elTempo = $('tempoTreinoVal');
  if (elTempo) elTempo.textContent = `${Math.floor(tempoHojeSeg() / 60)}m / ${metaMin()}m`;
  const pct = progressoPct();
  const anel = $('anelProg');
  if (anel) {
    const C = 2 * Math.PI * RAIO_ANEL;
    anel.style.strokeDasharray = C.toFixed(1);
    anel.style.strokeDashoffset = (C * (1 - pct / 100)).toFixed(1);
  }
  const elPct = $('anelPct'); if (elPct) elPct.textContent = pct + '%';
  const elMsg = $('progressoMsg'); if (elMsg) elMsg.textContent = mensagemProgresso(pct);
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

/* Restaura o painel ao abrir o app; ao fechar a aba, salva o trecho em
   andamento (perda máxima de ~5s pelo intervalo de acúmulo). */
export function inicializarGestorEstudos() {
  window.addEventListener('beforeunload', pausarSessaoPratica);
  atualizarPainelEstudos();
}
