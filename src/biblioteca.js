/* ================= Biblioteca de exercícios =================
   Salvar, abrir, renomear e excluir exercícios (lista no localStorage).
   A persistência passa pelo storage.js (nunca localStorage direto aqui). */

import { $ } from './dom.js';
import { TPB } from './modelo.js';
import { estado } from './estado.js';
import { carregarBiblioteca, salvarBiblioteca } from './storage.js';
import { snapshot } from './edicao.js';
import { renderTimeline } from './linhaDoTempo.js';
import { stopPlayback } from './player.js';
import { aoConcluirExercicio, atualizarPainelEstudos } from './gestorEstudos.js';

/* Núcleo comum de gravação: cria e persiste uma nova entrada na
   biblioteca a partir de um array de eventos qualquer (usado tanto por
   "Salvar atual" quanto pelo gerador de escalas/arpejos). Devolve o id
   criado, para quem quiser marcá-lo como exercício ativo. */
export function criarEntradaBiblioteca(name, nivel, events, bpm, sig, anotacao, nomeAula) {
  const lib = carregarBiblioteca();
  const id = Date.now();
  lib.unshift({
    id, name, nivel, bpm, sig, tpb: TPB, events: JSON.parse(JSON.stringify(events)),
    anotacao: anotacao || '', nomeAula: nomeAula || ''
  });
  salvarBiblioteca(lib);
  return id;
}

/* Salva o exercício atual (nome opcional; gera um por data/hora). */
export function saveExercise() {
  if (!estado.events.length) return;
  const name = $('exName').value.trim() || ('Exercício ' + new Date().toLocaleDateString('pt-BR') + ' ' +
    new Date().toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }));
  const id = criarEntradaBiblioteca(name, $('exNivel') ? $('exNivel').value : '',
    estado.events, parseInt($('bpm').value), estado.beatsPerBar, estado.anotacao, estado.nomeAula);
  $('exName').value = '';
  estado.exercicioAtivoId = id;   /* o recém-salvo passa a ser o exercício ativo */
  renderLib();
  atualizarPainelEstudos();
  return id;
}

/* Abre um exercício salvo pelo id. */
export function loadExercise(id) {
  const ex = carregarBiblioteca().find(x => x.id === id);
  if (!ex) return;
  if (estado.playing) stopPlayback();
  snapshot();
  estado.events = JSON.parse(JSON.stringify(ex.events));
  /* migra durações se o exercício foi salvo com outra resolução (TPB antigo=4) */
  const fator = TPB / (ex.tpb || 4);
  if (fator !== 1) estado.events.forEach(e => { e.start *= fator; e.dur *= fator; });
  estado.beatsPerBar = ex.sig || 4; $('timeSig').value = estado.beatsPerBar;
  $('bpm').value = ex.bpm || 80; $('bpmVal').textContent = $('bpm').value;
  estado.cursor = estado.events.length ? Math.max(...estado.events.map(e => e.start + e.dur)) : 0;
  estado.selectedEv = null;
  estado.exercicioAtivoId = id;   /* Gestor de Estudos passa a exibir este exercício */
  estado.anotacao = ex.anotacao || '';
  const taAnotacao = $('anotacaoInput'); if (taAnotacao) taAnotacao.value = estado.anotacao;
  estado.nomeAula = ex.nomeAula || '';
  const inAula = $('exAula'); if (inAula) inAula.value = estado.nomeAula;
  renderTimeline();
  atualizarPainelEstudos();
}

/* Renomeia um exercício salvo (nome vazio mantém o atual). */
export function renameExercise(id, novoNome) {
  const nome = (novoNome || '').trim();
  const lib = carregarBiblioteca();
  const ex = lib.find(x => x.id === id);
  if (!ex) return;
  if (nome) ex.name = nome;
  salvarBiblioteca(lib);
  renderLib();
}

/* Exclui um exercício salvo. */
export function deleteExercise(id) {
  salvarBiblioteca(carregarBiblioteca().filter(x => x.id !== id));
  renderLib();
}

/* Troca o nome (b) por um campo de edição inline; Enter salva, Esc cancela. */
function iniciarRename(item, ex, bEl) {
  const inp = document.createElement('input');
  inp.className = 'ex-rename';
  inp.type = 'text';
  inp.value = ex.name;
  inp.maxLength = 60;
  let feito = false;
  const concluir = salvar => {
    if (feito) return;
    feito = true;
    if (salvar) renameExercise(ex.id, inp.value);
    else renderLib();
  };
  inp.addEventListener('keydown', e => {
    e.stopPropagation();   /* não vaza para os atalhos globais */
    if (e.key === 'Enter') { e.preventDefault(); concluir(true); }
    else if (e.key === 'Escape') { e.preventDefault(); concluir(false); }
  });
  inp.addEventListener('blur', () => concluir(true));
  item.replaceChild(inp, bEl);
  inp.focus();
  inp.select();
}

/* Opção <option> de um exercício, para o dropdown do Modo Aluno. */
function criarOpcaoExercicio(ex) {
  const o = document.createElement('option');
  o.value = ex.id;
  o.textContent = ex.name + (ex.nivel ? ' · ' + ex.nivel : '');
  return o;
}

/* Dropdown compacto do Modo Aluno ("Exercício ativo"): lista todos os
   exercícios salvos, agrupados por nome da aula (nomeAula) quando
   houver — é exatamente para isso que esse campo existe — e mantém
   selecionado o que estiver ativo. */
function renderBibAlunoSelect(lib) {
  const sel = $('bibAlunoSelect');
  if (!sel) return;
  sel.innerHTML = '';
  const optVazio = document.createElement('option');
  optVazio.value = ''; optVazio.textContent = '— nenhum exercício —';
  sel.appendChild(optVazio);
  const grupos = new Map();   /* nomeAula -> exercícios daquela aula */
  const semAula = [];
  lib.forEach(ex => {
    const aula = (ex.nomeAula || '').trim();
    if (!aula) { semAula.push(ex); return; }
    if (!grupos.has(aula)) grupos.set(aula, []);
    grupos.get(aula).push(ex);
  });
  semAula.forEach(ex => sel.appendChild(criarOpcaoExercicio(ex)));
  grupos.forEach((exs, aula) => {
    const g = document.createElement('optgroup');
    g.label = aula;
    exs.forEach(ex => g.appendChild(criarOpcaoExercicio(ex)));
    sel.appendChild(g);
  });
  sel.value = estado.exercicioAtivoId ? String(estado.exercicioAtivoId) : '';
}

/* Renderiza a lista de exercícios salvos (tabela do rodapé), aplicando
   a busca por texto e o filtro de nível da barra da biblioteca. */
export function renderLib() {
  const list = $('exList');
  const busca = ($('bibBusca') ? $('bibBusca').value : '').trim().toLowerCase();
  const nivelFiltro = $('bibNivel') ? $('bibNivel').value : '';
  const lib = carregarBiblioteca();
  renderBibAlunoSelect(lib);   /* dropdown do Modo Aluno segue a lista completa, sem busca/filtro */
  const visiveis = lib.filter(ex =>
    (!busca || ex.name.toLowerCase().includes(busca)) &&
    (!nivelFiltro || (ex.nivel || '') === nivelFiltro));
  list.innerHTML = '';
  if (!lib.length) {
    list.innerHTML = '<div class="ex-empty">Nenhum exercício salvo ainda — monte um e clique em Salvar.</div>';
    return;
  }
  if (!visiveis.length) {
    list.innerHTML = '<div class="ex-empty">Nenhum exercício corresponde à busca/filtro.</div>';
    return;
  }
  const head = document.createElement('div');
  head.className = 'bib-row bib-head';
  head.innerHTML = '<span>Nome</span><span class="bib-nivel">Nível</span><span class="bib-bpm">BPM</span><span class="bib-sig">Compasso</span><span></span>';
  list.appendChild(head);
  visiveis.forEach(ex => {
    const d = document.createElement('div');
    d.className = 'bib-row' + (ex.concluido ? ' concluido' : '');
    const b = document.createElement('b'); b.textContent = ex.name; b.title = ex.name;
    const nv = document.createElement('span'); nv.className = 'bib-nivel'; nv.textContent = ex.nivel || '—';
    const bpm = document.createElement('span'); bpm.className = 'bib-bpm'; bpm.textContent = ex.bpm;
    const sig = document.createElement('span'); sig.className = 'bib-sig'; sig.textContent = (ex.sig || 4) + '/4';
    const acoes = document.createElement('span'); acoes.className = 'bib-acoes';
    /* concluído: lição finalizada — conta bônus no anel de progresso */
    const conc = document.createElement('input');
    conc.type = 'checkbox'; conc.className = 'bib-conc'; conc.checked = !!ex.concluido;
    conc.title = 'Marcar como concluído';
    conc.addEventListener('change', () => {
      const lib2 = carregarBiblioteca();
      const alvo = lib2.find(x => x.id === ex.id);
      if (alvo) { alvo.concluido = conc.checked; salvarBiblioteca(lib2); }
      d.classList.toggle('concluido', conc.checked);
      if (conc.checked) aoConcluirExercicio();      /* registra prática + bônus */
      else atualizarPainelEstudos();                /* só reflete a remoção do bônus */
    });
    const open = document.createElement('button'); open.className = 'btn fc-mini'; open.textContent = '▶ Carregar';
    open.title = 'Carregar o exercício no editor';
    open.addEventListener('click', () => loadExercise(ex.id));
    const renom = document.createElement('button'); renom.className = 'btn fc-mini ghost'; renom.textContent = 'Renomear'; renom.title = 'Renomear';
    renom.addEventListener('click', () => iniciarRename(d, ex, b));
    const del = document.createElement('button'); del.className = 'btn fc-mini ghost'; del.textContent = '✕'; del.title = 'Excluir';
    del.addEventListener('click', () => deleteExercise(ex.id));
    acoes.append(conc, open, renom, del);
    d.append(b, nv, bpm, sig, acoes);
    list.appendChild(d);
  });
}
