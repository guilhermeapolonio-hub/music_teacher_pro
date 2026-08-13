/* ================= Esqueleto da Aula (vista Gestor) =================
   Painel da área central do #gestor: a aula selecionada como sequência
   ordenada de blocos (Texto/Vídeo/Exercício), com CRUD completo —
   adicionar, renomear, excluir, subir/descer — REUTILIZANDO as mesmas
   funções da árvore da sidebar (biblioteca.js, exportadas pra cá;
   nunca duplicar aquele CRUD aqui).
   Slot de exercício "Pendente" é um estado DERIVADO, não um campo:
   bloco tipo exercicio com events vazio (exatamente o que criarBloco
   produz) — sobrevive ao replace integral que salvarAlteracoesBloco
   faz no bloco, coisa que um flag próprio não sobreviveria. "Criar
   exercício" abre o slot no Estúdio marcando a origem em sessionStorage
   (BTP_SLOT_ORIGEM) pra o 💾 Salvar de controles.js devolver o
   professor pro Gestor automaticamente; "Abrir no Estúdio" (slot já
   preenchido) navega sem essa marca — salvar continua no Estúdio. */

import { $ } from './dom.js';
import { estado } from './estado.js';
import { carregarAulas } from './storage.js';
import {
  selecionarBlocoProfessor, criarBloco, renomearBloco, excluirBloco,
  moverBloco, blocosExercicioDaAula
} from './biblioteca.js';

export const BTP_SLOT_ORIGEM = 'btp_slot_origem';

const ICONE_TIPO = { texto: '📖', video: '🎬', exercicio: '🎸' };

const ehSlotPendente = b => b.tipo === 'exercicio' && !(b.events || []).length;

/* Aula exibida: a selecionada por clique no nome (cartão de fluxo) ou,
   na falta dela, a dona do bloco aberto no editor. */
function aulaAtualDoGestor() {
  const id = estado.aulaSelecionadaBibId != null ? estado.aulaSelecionadaBibId : estado.aulaEmEdicaoId;
  if (id == null) return null;
  return carregarAulas().find(a => a.id === id) || null;
}

function nomeDoBloco(b) { return (b.tipo === 'exercicio' ? b.name : b.nome) || '—'; }

function botao(classe, rotulo, titulo, onClick) {
  const el = document.createElement('button');
  el.type = 'button';
  el.className = classe;
  el.textContent = rotulo;
  if (titulo) el.title = titulo;
  el.addEventListener('click', onClick);
  return el;
}

export function renderEsqueletoAula() {
  const painel = $('esqueletoAulaPanel');
  if (!painel) return;
  const aula = aulaAtualDoGestor();
  painel.classList.toggle('tem-aula', !!aula);
  painel.innerHTML = '';
  if (!aula) return;

  const blocos = aula.blocos || [];
  const exs = blocosExercicioDaAula(aula);
  const criados = exs.filter(b => !ehSlotPendente(b)).length;

  /* cabeçalho: nome da aula + progresso de criação (régua do PROFESSOR
     — "X de Y exercícios criados" —, nada a ver com a conclusão do
     aluno em btp_concluidos) */
  const cab = document.createElement('div');
  cab.className = 'panel-title';
  const tit = document.createElement('b');
  tit.textContent = `Esqueleto da Aula — ${aula.nome || 'Sem nome'}`;
  cab.appendChild(tit);
  if (exs.length) {
    const prog = document.createElement('span');
    prog.className = 'esq-progresso';
    prog.textContent = `${criados} de ${exs.length} exercícios criados`;
    cab.appendChild(prog);
  }
  painel.appendChild(cab);

  /* lista ordenada (ordem = índice do array, mesma régua de sempre) */
  const lista = document.createElement('div');
  lista.className = 'esq-lista';
  blocos.forEach((bloco, i) => {
    const linha = document.createElement('div');
    linha.className = `esq-bloco esq-bloco-${bloco.tipo}`;

    const icone = document.createElement('span');
    icone.className = 'esq-bloco-icone icone-mono';
    icone.textContent = ICONE_TIPO[bloco.tipo] || '▪';
    linha.appendChild(icone);

    const nome = document.createElement('span');
    nome.className = 'esq-bloco-nome';
    nome.textContent = nomeDoBloco(bloco);
    nome.title = nomeDoBloco(bloco);
    linha.appendChild(nome);

    if (ehSlotPendente(bloco)) {
      const badge = document.createElement('span');
      badge.className = 'esq-badge-pendente';
      badge.textContent = 'Pendente';
      badge.title = 'Slot reservado — o exercício ainda não foi criado no Estúdio';
      linha.appendChild(badge);
    }

    const acoes = document.createElement('span');
    acoes.className = 'esq-bloco-acoes';
    const rerender = fn => () => { fn(); renderEsqueletoAula(); };
    if (i > 0) acoes.appendChild(botao('esq-mini', '⬆️', 'Mover para cima', rerender(() => moverBloco(aula.id, bloco.id, -1))));
    if (i < blocos.length - 1) acoes.appendChild(botao('esq-mini', '⬇️', 'Mover para baixo', rerender(() => moverBloco(aula.id, bloco.id, 1))));
    acoes.appendChild(botao('esq-mini', '✏️', 'Renomear', rerender(() => renomearBloco(aula.id, bloco.id))));
    acoes.appendChild(botao('esq-mini', '🗑️', 'Excluir bloco', rerender(() => excluirBloco(aula.id, bloco.id))));

    /* CTA principal por estado do bloco — todos desembocam em
       selecionarBlocoProfessor, que grava data-bloco-tipo e o observer
       do router leva pro #estudio. */
    if (ehSlotPendente(bloco)) {
      acoes.appendChild(botao('esq-cta esq-cta-criar', '➔ Criar exercício',
        'Abre o Estúdio pra criar o exercício deste slot — ao salvar, volta pro Gestor', () => {
          sessionStorage.setItem(BTP_SLOT_ORIGEM, String(bloco.id));
          selecionarBlocoProfessor(aula.id, bloco.id);
        }));
    } else if (bloco.tipo === 'exercicio') {
      acoes.appendChild(botao('esq-cta', '➔ Abrir no Estúdio', 'Edita o exercício no Estúdio',
        () => selecionarBlocoProfessor(aula.id, bloco.id)));
    } else {
      acoes.appendChild(botao('esq-cta', '➔ Editar', 'Edita o conteúdo deste bloco',
        () => selecionarBlocoProfessor(aula.id, bloco.id)));
    }
    linha.appendChild(acoes);
    lista.appendChild(linha);
  });
  if (!blocos.length) {
    const vazio = document.createElement('p');
    vazio.className = 'esq-vazio';
    vazio.textContent = 'Aula ainda sem blocos — monte o esqueleto adicionando Texto, Vídeo e Exercícios abaixo.';
    lista.appendChild(vazio);
  }
  painel.appendChild(lista);

  /* rodapé: adicionar bloco (criarBloco com abrirEditor=false — o slot
     nasce aqui no Gestor; abrir no Estúdio é ação explícita do CTA) */
  const rodape = document.createElement('div');
  rodape.className = 'esq-rodape';
  [['texto', '➕ Texto'], ['video', '➕ Vídeo'], ['exercicio', '➕ Exercício']].forEach(([tipo, rotulo]) => {
    rodape.appendChild(botao('btn ghost esq-add', rotulo, `Adicionar bloco de ${tipo} ao fim da aula`,
      () => { criarBloco(aula.id, tipo, false); renderEsqueletoAula(); }));
  });
  painel.appendChild(rodape);
}

/* Mantém o painel em dia sem biblioteca.js saber que ele existe:
   qualquer clique na árvore/gavetas/popover de tipo pode ter mudado a
   seleção ou os blocos — re-render adiado (setTimeout 0) pra rodar
   DEPOIS dos handlers do próprio biblioteca.js. Entrada na rota
   #gestor (inclusive o retorno automático do slot) re-renderiza via
   hashchange. */
export function inicializarEsqueletoAula() {
  document.addEventListener('click', ev => {
    if (document.body.dataset.rota !== 'gestor') return;
    if (ev.target.closest('#profAulasLista, .fluxo-bar, #tipoBlocoPopover')) {
      setTimeout(renderEsqueletoAula, 0);
    }
  }, true);
  window.addEventListener('hashchange', () => {
    if ((location.hash || '') === '#gestor') setTimeout(renderEsqueletoAula, 0);
  });
  renderEsqueletoAula();
}
