/* ================= Treino por exercício (Modo Aluno) =================
   Conclusão AUTOMÁTICA por tempo: quando o tempo de prática do
   exercício ativo esgota (meta diária da aula × pct do bloco — ver
   gestorEstudos.js), espera a passada corrente da timeline TERMINAR
   (nunca corta no meio do ciclo) e então para o playback e mostra a
   tela de Parabéns (ver concluirExercicioAutomatico em biblioteca.js).
   Se o próprio aluno pausar/parar depois de esgotado, conclui na hora —
   não há passada em andamento a preservar.

   Observa o player por callbacks registrados (registrarObservadorPratica
   — o player nunca importa este módulo, sem ciclo): aoFrame(t, T) a
   cada frame do playback de exercício, aoParar() em pause/stop.

   Regras de visita (sem estado novo em estado.js — deriva tudo de
   estado.blocoAtivoAlunoId):
   - a conclusão dispara UMA vez por visita ao bloco, e só na TRANSIÇÃO
     restante>0 → ≤0 durante o playback;
   - entrar num exercício JÁ esgotado (praticou de manhã, voltou depois)
     nunca dispara — o aluno pratica livre, o visor mostra esgotado;
   - "Continuar praticando" mantém a mesma visita (flag preservada),
     então nunca re-dispara — o tempo a mais vira `extra` no registro
     de prática (ver acumular em gestorEstudos.js). */

import { estado } from './estado.js';
import { registrarObservadorPratica, stopPlayback } from './player.js';
import { concluirExercicioAutomatico } from './biblioteca.js';
import { tempoRestanteExercicioAtivoSeg } from './gestorEstudos.js';

let blocoDaVisita = null;        /* bloco da visita corrente (sincronizado no 1º frame de playback) */
let concluidoNestaVisita = false;
let esgotado = false;            /* tempo acabou, aguardando o fim da passada corrente */
let cicloDoEsgotamento = 0;

/* Detecta troca de bloco (nova visita) — reseta as flags. Visita que já
   COMEÇA esgotada é marcada como concluída sem tela: nunca haverá a
   transição >0 → ≤0, então nada dispara (prática livre). */
function sincronizarVisita() {
  if (estado.blocoAtivoAlunoId === blocoDaVisita) return;
  blocoDaVisita = estado.blocoAtivoAlunoId;
  esgotado = false;
  const restante = tempoRestanteExercicioAtivoSeg();
  concluidoNestaVisita = restante != null && restante <= 0;
}

function concluir() {
  /* flags ANTES do stopPlayback: ele re-dispara aoParar (re-entrância),
     que sai limpo pelos guards com os valores já atualizados. */
  concluidoNestaVisita = true;
  esgotado = false;
  if (estado.playing) stopPlayback();
  concluirExercicioAutomatico();
}

function aoFrame(t, T) {
  if (estado.blocoAtivoAlunoId == null) return;
  sincronizarVisita();
  if (concluidoNestaVisita) return;
  const restante = tempoRestanteExercicioAtivoSeg();
  if (restante == null) return;
  if (restante > 0) { esgotado = false; return; }
  const ciclo = Math.floor(t / T);
  if (!esgotado) { esgotado = true; cicloDoEsgotamento = ciclo; return; }
  if (ciclo > cicloDoEsgotamento) concluir();   /* a passada em que o tempo esgotou terminou */
}

function aoParar() {
  if (esgotado && !concluidoNestaVisita) concluir();
}

export function inicializarTreinoExercicio() {
  registrarObservadorPratica({ aoFrame, aoParar });
}
