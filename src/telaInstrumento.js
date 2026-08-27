/* ================= Chips de instrumento (seção 2 da Home) =================
   A antiga tela/rota #instrumento foi FUNDIDA na Home (redesign):
   este módulo agora só monta os chips Baixo/Violão/Guitarra dentro do
   #view-home e faz a TROCA IMEDIATA de instrumento — sem reload nem
   navegação (o professor continua na Home, com o chip ativo destacado
   na cor de identidade; os cards de ambiente logo acima levam direto
   pro destino). O guard de rota, o destinoPendente e o badge da nav
   morreram junto com a tela (ver router.js).

   A troca sem reload re-prepara tudo que o boot preparava (main.js):
   modelo (setInstrumento), janela de casas, braço, timeline, samples e
   os filtros por instrumento de Curso/Biblioteca — e LIMPA o exercício
   aberto no editor (um exercício de violão não pode sobreviver à troca
   pra guitarra; o reload antigo garantia isso implicitamente, aqui é
   explícito — mesmo reset do "➕ Novo Exercício" em controles.js).

   Violão/Guitarra apareceriam desabilitados se INSTRUMENTS[key]
   .calibracao fosse null (sem foto/braço calibrado) — hoje os 3 têm
   calibração; o gate segue pra instrumentos futuros. */

import { $ } from './dom.js';
import { estado } from './estado.js';
import { gravarValor } from './storage.js';
import { setInstrumento } from './modelo.js';
import { INSTRUMENTS } from './instrumentos.js';
import { buildFretboard } from './braco.js';
import { renderTimeline } from './linhaDoTempo.js';
import { prepararSamplesDoInstrumento } from './audio.js';
import {
  renderAulasCriadas, renderAlunoAulas, popularSelectModulos,
  popularSelectModuloExistente, popularSelectModuloCurso, atualizarCartoesFluxo
} from './biblioteca.js';

function escolherInstrumento(key) {
  const inst = INSTRUMENTS[key];
  if (!inst || !inst.calibracao) return;
  if (key === estado.instrumentoAtivo) return;   /* clicar no ativo: nada a fazer */

  /* Exercício aberto no editor não sobrevive à troca (é de OUTRO
     instrumento): reset DIRETO e incondicional — não via clearAll(),
     que tem guard de Modo Aluno e empilharia um passo de undo; a pilha
     de desfazer também é ZERADA (um Ctrl+Z depois da troca restauraria
     eventos do instrumento antigo). Sem nome definido nada foi
     persistido (regra do save) — nada se perde além do rascunho,
     igual ao reload antigo. */
  estado.events = []; estado.cursor = 0;
  estado.selectedEv = null; estado.selectedRange = null;
  estado.acordesFaixa = []; estado.repeticoes = {};
  estado.undoStack = [];
  estado.labelMode = 'vazio';
  estado.blocoEmEdicaoId = null;
  estado.aulaEmEdicaoId = null;
  estado.exercicioAtivoId = null;
  delete document.body.dataset.blocoTipo;
  const capoEl = $('capoSelect');
  if (capoEl) { capoEl.value = '0'; capoEl.dispatchEvent(new Event('change')); }

  setInstrumento(key);
  estado.instrumentoAtivo = key;
  document.body.dataset.instrumento = key;   /* CSS de UI por-instrumento (ver main.js/estilo.css) */
  /* Janela de casas visíveis acompanha o instrumento novo — sem isto,
     um instrumento com menos casas herdaria o fretHi do anterior
     (mesmo ajuste do boot em main.js). */
  estado.fretLo = 0;
  estado.fretHi = inst.maxFret;
  gravarValor('btp_instrumento_ativo', key);

  /* Re-prepara o que o boot preparava (main.js) — braço/timeline
     reconstruídos, banco de samples trocado (fire-and-forget) e os
     filtros por instrumento de Curso/Biblioteca re-renderizados. */
  buildFretboard();
  renderTimeline();
  prepararSamplesDoInstrumento();
  popularSelectModulos();
  popularSelectModuloExistente();
  popularSelectModuloCurso();
  atualizarCartoesFluxo();
  renderAulasCriadas();
  renderAlunoAulas();

  renderTelaInstrumento();   /* re-render dos chips: destaque migra pro novo ativo */
}

function chipInstrumento(key) {
  const inst = INSTRUMENTS[key];
  const disponivel = !!inst.calibracao;
  const ativo = key === estado.instrumentoAtivo;
  const chip = document.createElement('button');
  chip.type = 'button';
  chip.className = 'instrumento-chip' + (disponivel ? '' : ' indisponivel') + (ativo ? ' ativo' : '');
  chip.dataset.inst = key;   /* identificação por-instrumento pro CSS/testes (o crop por-instrumento que lia isto saiu junto com as artes antigas — série *_000 é exibida inteira) */
  chip.disabled = !disponivel;
  chip.title = disponivel
    ? (ativo ? `${inst.label} — instrumento ativo` : `Trocar para ${inst.label}`)
    : `${inst.label} — em breve`;
  /* Cor de identidade (corCard, ver instrumentos.js) por variável CSS
     inline — mantida disponível pro CSS mesmo com o visual novo. */
  chip.style.setProperty('--cor-card', inst.corCard || 'var(--accent)');
  /* Visual: card ILUSTRADO (inst.imgCard — o nome do instrumento já
     vem embutido na arte) no lugar do ícone+texto. A arte é exibida
     INTEIRA (série *_000, molduras já uniformes entre si — o crop de
     normalização das artes anteriores saiu, ver .instrumento-chip em
     estilo.css). alt preserva a acessibilidade do nome que saiu do
     texto. Fallback: instrumento sem imgCard (futuro) volta pro chip
     de texto antigo. */
  if (inst.imgCard) {
    const img = document.createElement('img');
    img.className = 'instrumento-card-img';
    img.src = inst.imgCard;
    img.alt = inst.label + (disponivel ? '' : ' (em breve)');
    img.draggable = false;
    chip.appendChild(img);
  } else {
    const icone = document.createElement('span');
    icone.className = 'instrumento-chip-icone';
    icone.textContent = inst.iconeCard || '🎵';
    chip.appendChild(icone);
    const nome = document.createElement('span');
    nome.className = 'instrumento-chip-nome';
    nome.textContent = inst.label + (disponivel ? '' : ' (em breve)');
    chip.appendChild(nome);
    chip.classList.add('instrumento-chip--texto');
  }
  if (disponivel) chip.addEventListener('click', () => escolherInstrumento(key));
  return chip;
}

/* Monta os chips da seção "Seu instrumento:" da Home — no boot
   (main.js) e a cada troca (o destaque de ativo é re-renderizado). */
export function renderTelaInstrumento() {
  const wrap = $('instrumentoAcoes');
  if (!wrap) return;
  wrap.innerHTML = '';
  Object.keys(INSTRUMENTS).forEach(key => wrap.appendChild(chipInstrumento(key)));
}
