/* ================= Beiss Teacher: tutor dinâmico do Modo Aluno =================
   "HQ Viva": ao abrir um exercício, o avatar pequeno da sidebar some e dá
   lugar ao avatar grande falando (avatar_falando.png), com um balão em
   estilo quadrinho sobre o painel do Braço mostrando a dica cadastrada
   (estado/ex.anotacao) ou uma mensagem motivacional padrão. Dispara em
   TODO clique de exercício (sem memória de sessão) — é sempre o retrato
   fiel de "o que o professor recomenda para este exercício agora".
   Fecha (e devolve o avatar pequeno) pelo botão ✕, ao iniciar a
   reprodução (ver player.js), ao trocar pro Modo Professor (ver modo.js),
   ao trocar de aba do navegador, ou pelo timeout automático de leitura. */

import { $ } from './dom.js';

const MENSAGEM_PADRAO = 'Hora de praticar! Mantenha a postura e siga no tempo correto.';
const DURACAO_AUTO_FECHAR_MS = 9000;
const MARGEM_MIN_BALAO_AVATAR = 10;   /* px — folga mínima pra nunca encostar no avatar, mesmo por acidente */

let timerAutoFechar = null;

/* Ancora o balão sobre o painel do Braço (área central-inferior, ver
   CLAUDE.md/.braco-panel): mede a posição REAL do painel a cada
   abertura (em vez de percentuais fixos no CSS) pra acompanhar qualquer
   mudança de largura da sidebar/janela. O avatar grande agora ocupa a
   largura INTEIRA da sidebar (ver .avatar-falando-wrap), então o painel
   já começa exatamente onde a sidebar termina — o Math.max abaixo é só
   uma trava de segurança pra NUNCA deixar o balão encostar/cobrir o
   avatar, mesmo que a sidebar mude de largura no futuro. */
function posicionarBalaoSobreBraco(balao) {
  const braco = document.querySelector('.braco-panel');
  if (!braco) return;
  const r = braco.getBoundingClientRect();
  let left = Math.round(r.left);
  const avatarGrande = document.querySelector('.avatar-falando-wrap');
  if (avatarGrande) {
    const ra = avatarGrande.getBoundingClientRect();
    left = Math.max(left, Math.round(ra.right) + MARGEM_MIN_BALAO_AVATAR);
  }
  balao.style.left = left + 'px';
  balao.style.right = 'auto';
  balao.style.bottom = Math.max(16, Math.round(window.innerHeight - r.bottom) + 24) + 'px';
}

/* Mostra o balão com a dica do exercício (ou a mensagem padrão) e troca
   o avatar pequeno pelo grande falando. Roda em todo clique — clicar de
   novo num exercício já visto só reabre/atualiza o texto normalmente. */
export function mostrarTutor(ex) {
  const avatarPequeno = $('btnAvatarAssistente'), avatarGrande = $('avatarFalandoWrap');
  const balao = $('tutorBalao'), texto = $('tutorBalaoTexto');
  if (!avatarPequeno || !avatarGrande || !balao || !texto || !ex) return;

  texto.textContent = (ex.anotacao && ex.anotacao.trim()) || MENSAGEM_PADRAO;
  posicionarBalaoSobreBraco(balao);

  avatarPequeno.classList.add('tutor-oculto');
  avatarGrande.classList.add('on');
  balao.classList.add('on');

  /* limpa qualquer timeout pendente antes de armar um novo — cliques
     rápidos em exercícios diferentes em sequência nunca acumulam
     timers, só o último clique decide quando fecha. */
  clearTimeout(timerAutoFechar);
  timerAutoFechar = setTimeout(fecharTutor, DURACAO_AUTO_FECHAR_MS);
}

/* Fecha o balão/avatar grande e devolve o avatar pequeno padrão — botão
   ✕, início da reprodução (ver player.js), troca pro Modo Professor
   (ver modo.js) ou troca de aba do navegador chamam isto, além do
   timeout automático. */
export function fecharTutor() {
  clearTimeout(timerAutoFechar);
  timerAutoFechar = null;
  const avatarPequeno = $('btnAvatarAssistente'), avatarGrande = $('avatarFalandoWrap');
  const balao = $('tutorBalao');
  if (balao) balao.classList.remove('on');
  if (avatarGrande) avatarGrande.classList.remove('on');
  if (avatarPequeno) avatarPequeno.classList.remove('tutor-oculto');
}

export function inicializarTutor() {
  const fecharBtn = $('tutorFecharBtn');
  if (fecharBtn) fecharBtn.addEventListener('click', fecharTutor);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) fecharTutor();
  });
}
