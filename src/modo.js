/* ================= Modo do aplicativo (Professor / Aluno) =================
   Alterna entre 'teacher' (editor — o professor monta o exercício) e
   'student' (prática — o aluno assiste/executa). Nesta etapa apenas liga
   o estado, a classe no <body> e a persistência; o layout específico do
   modo aluno (o que se esconde/simplifica) vem em uma etapa seguinte. */

import { estado } from './estado.js';
import { lerValor, gravarValor } from './storage.js';
import { renderTimeline } from './linhaDoTempo.js';
import { atualizarPainelEstudos } from './gestorEstudos.js';

const CHAVE_MODO = 'btp_modo';

/* Reflete o modo corrente na UI: classe do body + estado dos botões. */
function aplicarModo() {
  document.body.classList.toggle('mode-student', estado.currentMode === 'student');
  document.body.classList.toggle('mode-teacher', estado.currentMode === 'teacher');
  document.querySelectorAll('#modeSwitch [data-modo]').forEach(b => {
    b.classList.toggle('on', b.dataset.modo === estado.currentMode);
  });
  atualizarPainelEstudos();   /* a legenda de consistência muda de conteúdo conforme o modo */
}

/* Troca o modo corrente, persiste a escolha e atualiza o DOM. */
function setModo(modo) {
  if (modo !== 'teacher' && modo !== 'student') return;
  if (modo === estado.currentMode) return;
  estado.currentMode = modo;
  gravarValor(CHAVE_MODO, modo);
  if (modo === 'student' && estado.selectedEv !== null) {
    /* entra em prática sem seleção manual pendente: os dedos só devem
       acender em sincronia com o playback, nunca por uma nota que ficou
       selecionada da última sessão de edição */
    estado.selectedEv = null;
    renderTimeline();
  }
  aplicarModo();
}

/* Restaura o modo salvo (ou 'teacher' por padrão) e liga o clique do seletor. */
export function inicializarModo() {
  estado.currentMode = lerValor(CHAVE_MODO, 'teacher');
  aplicarModo();
  document.querySelectorAll('#modeSwitch [data-modo]').forEach(b => {
    b.addEventListener('click', () => setModo(b.dataset.modo));
  });
}
