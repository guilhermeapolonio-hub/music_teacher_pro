/* ================= Cadastro (MOCKUP de demonstração) =================
   ⚠️ ISTO NÃO É AUTENTICAÇÃO REAL. É um protótipo visual/funcional local
   pra validar o FLUXO de cadastro + atribuição de curso com interessados
   — sem backend, sem hash de senha, sem sessão de verdade, sem validação
   de segurança. Senha fica em texto puro no localStorage só pra permitir
   "Entrar" de novo com o cadastro salvo durante a apresentação. Quando o
   sistema de contas real chegar (backend + auth), este módulo inteiro é
   substituído — não é a base de nada que sobrevive à troca.
   Também NÃO separa dados de progresso por aluno: a atribuição de curso
   abaixo é só um rótulo visual (cursoId → alunoId); o registro de
   prática continua sendo o único perfil local do dispositivo (ver
   btp_registro_pratica em storage.js/gestorEstudos.js) — decisão
   explícita do escopo desta demo, não uma limitação escondida.
   NUNCA bloqueia nem exige login pra nenhuma rota — Gestor/Estúdio/
   Prática/Dashboard continuam 100% acessíveis sem passar por aqui (ver
   CLAUDE.md, "Modelo de acesso"). */

import { $ } from './dom.js';
import { lerValor, gravarValor } from './storage.js';

const CHAVE = 'btp_cadastros_demo';

function registroPadrao() {
  return { professores: [], alunos: [], atribuicoes: {}, liberacoes: {}, sessaoAtiva: null };
}

function carregar() {
  return lerValor(CHAVE, registroPadrao());
}

function salvar(reg) {
  gravarValor(CHAVE, reg);
}

const novoId = () => Date.now() + Math.floor(Math.random() * 1000);

export function carregarProfessoresDemo() { return carregar().professores; }
export function carregarAlunosDemo() { return carregar().alunos; }

/* Cria um cadastro novo (nunca sobrescreve os existentes — a demo
   suporta vários professores/alunos de teste, ver spec). */
export function cadastrarProfessorDemo({ nome, email, senha }) {
  const reg = carregar();
  const pessoa = { id: novoId(), nome: nome.trim(), email: email.trim(), senha };
  reg.professores.push(pessoa);
  salvar(reg);
  return pessoa;
}

export function cadastrarAlunoDemo({ nome, email, senha, codigoTurma }) {
  const reg = carregar();
  /* codigoTurma é PURAMENTE decorativo nesta demo — nunca filtra nada,
     nunca agrupa aluno por turma de verdade. */
  const pessoa = { id: novoId(), nome: nome.trim(), email: email.trim(), senha, codigoTurma: (codigoTurma || '').trim() };
  reg.alunos.push(pessoa);
  salvar(reg);
  return pessoa;
}

/* Atribuição de curso → aluno: rótulo visual só (ver aviso no
   cabeçalho do arquivo). 1 aluno por curso nesta demo (a última
   atribuição vence) — suficiente pra ilustrar o conceito na
   apresentação sem modelar multi-aluno de verdade. */
export function salvarAtribuicaoDemo(cursoId, alunoId) {
  if (cursoId == null) return;
  const reg = carregar();
  reg.atribuicoes[cursoId] = alunoId;
  salvar(reg);
}

export function alunoAtribuidoId(cursoId) {
  if (cursoId == null) return null;
  return carregar().atribuicoes[cursoId] ?? null;
}

/* ---------------- Liberação de conteúdo por aluno (MOCKUP — ver aviso
   no topo do arquivo) ----------------
   Extensão da atribuição: cada combinação curso+aluno pode ter uma
   lista de aulas LIBERADAS (`liberacoes["cursoId:alunoId"]`). Lista
   ausente ou vazia = acesso COMPLETO (comportamento padrão do app
   preservado — quem nunca mexeu em liberação não vê mudança nenhuma).
   Cada combinação é independente: o mesmo curso atribuído a dois
   alunos guarda estados de liberação totalmente distintos. */
const chaveLiberacao = (cursoId, alunoId) => `${cursoId}:${alunoId}`;

/* Array de aulaIds liberadas, ou null se a combinação tem acesso
   completo (entrada ausente/vazia). `|| {}` defensivo: registros
   salvos antes desta feature não têm o campo liberacoes. */
export function liberacoesDe(cursoId, alunoId) {
  if (cursoId == null || alunoId == null) return null;
  const lista = (carregar().liberacoes || {})[chaveLiberacao(cursoId, alunoId)];
  return Array.isArray(lista) && lista.length ? lista : null;
}

/* Lista vazia/null REMOVE a entrada (= volta ao acesso completo). */
export function salvarLiberacoesDemo(cursoId, alunoId, aulaIds) {
  if (cursoId == null || alunoId == null) return;
  const reg = carregar();
  if (!reg.liberacoes) reg.liberacoes = {};
  const chave = chaveLiberacao(cursoId, alunoId);
  if (Array.isArray(aulaIds) && aulaIds.length) reg.liberacoes[chave] = aulaIds;
  else delete reg.liberacoes[chave];
  salvar(reg);
}

/* ---------------- Sessão ativa (MOCKUP — ver aviso no topo do arquivo) ----------------
   "Logado como" é só um rótulo visual: não gate nenhuma rota, não troca
   dado nenhum (o registro de prática continua único). Guardada no MESMO
   documento (sem chave nova) pra sobreviver a reload igual aos
   cadastros. */
export function definirSessaoAtiva(papel, id) {
  const reg = carregar();
  reg.sessaoAtiva = { papel, id };
  salvar(reg);
}

/* "Sair": limpa só a sessão — cadastros/atribuições preservados. */
export function encerrarSessaoDemo() {
  const reg = carregar();
  reg.sessaoAtiva = null;
  salvar(reg);
}

/* Resolve a sessão salva pra { papel, pessoa } — null se não há sessão
   OU se ela aponta pra um cadastro que não existe mais (defensivo:
   nunca mostra um nome vazio/quebrado). */
export function sessaoAtivaDemo() {
  const reg = carregar();
  if (!reg.sessaoAtiva) return null;
  const { papel, id } = reg.sessaoAtiva;
  const lista = papel === 'professor' ? reg.professores : reg.alunos;
  const pessoa = lista.find(p => p.id === id);
  return pessoa ? { papel, pessoa } : null;
}

/* ---------------- Modal "Entrar / Criar conta" (UI) ----------------
   Lista dos cadastros já salvos (nome/e-mail, nunca via innerHTML — são
   campos de texto livre do usuário) + botão "Entrar" por linha. Chamada
   ao abrir o modal e depois de cada novo cadastro (ver controles.js). */
function montarLinhaCadastro(lista, pessoa, aoEntrar) {
  const linha = document.createElement('button');
  linha.type = 'button';
  linha.className = 'cadastro-linha';
  const nome = document.createElement('span');
  nome.className = 'cadastro-linha-nome';
  nome.textContent = pessoa.nome || '(sem nome)';
  const email = document.createElement('span');
  email.className = 'cadastro-linha-email';
  email.textContent = pessoa.email || '';
  const entrar = document.createElement('span');
  entrar.className = 'cadastro-linha-entrar';
  entrar.textContent = 'Entrar →';
  linha.append(nome, email, entrar);
  linha.addEventListener('click', () => aoEntrar(pessoa));
  lista.appendChild(linha);
}

/* ---------------- Badge "logado como" (canto superior, todas as rotas) ----------------
   Chamada após login, após "Sair" e no boot (ver main.js) — sessão
   sobrevive a reload, então o badge precisa refletir isso na hora, sem
   esperar nenhuma ação do usuário. */
export function renderSessaoUI() {
  const badge = $('sessaoBadge');
  const entrarBtn = $('cadastroAbrirBtn');
  if (!badge) return;
  const sessao = sessaoAtivaDemo();
  /* Classe no body (não só o display do próprio badge): a sidebar
     direita do Estúdio/Prática (.estudio-config/.aluno-col-direita, ver
     estilo.css) precisa saber se o badge está flutuando por cima do seu
     canto superior direito pra abrir respiro só quando precisa — sem
     isto, ou o painel Harmonia ficava com um vão vazio permanente
     acima (padding fixo grande demais, mesmo sem sessão nenhuma), ou
     encolhia o padding e arriscava o badge sobrepor o título quando a
     sessão está ativa. */
  document.body.classList.toggle('sessao-badge-ativa', !!sessao);
  if (!sessao) {
    badge.style.display = 'none';
    if (entrarBtn) entrarBtn.style.display = '';
    return;
  }
  const nomeEl = $('sessaoBadgeNome');
  const papelEl = $('sessaoBadgePapel');
  if (nomeEl) nomeEl.textContent = sessao.pessoa.nome;
  if (papelEl) papelEl.textContent = sessao.papel === 'professor' ? 'Professor' : 'Aluno';
  badge.style.display = 'flex';
  if (entrarBtn) entrarBtn.style.display = 'none';   /* Home nunca mostra os dois juntos */
}

export function renderCadastroModal(aoEntrarComo) {
  const listaProf = $('cadastroListaProfessor');
  const listaAluno = $('cadastroListaAluno');
  if (!listaProf || !listaAluno) return;
  listaProf.innerHTML = '';
  listaAluno.innerHTML = '';
  const professores = carregarProfessoresDemo();
  const alunos = carregarAlunosDemo();
  if (!professores.length) {
    const vazio = document.createElement('p');
    vazio.className = 'cadastro-lista-vazia';
    vazio.textContent = 'Nenhum professor de teste cadastrado ainda neste dispositivo.';
    listaProf.appendChild(vazio);
  } else {
    professores.forEach(p => montarLinhaCadastro(listaProf, p, () => aoEntrarComo('professor', p)));
  }
  if (!alunos.length) {
    const vazio = document.createElement('p');
    vazio.className = 'cadastro-lista-vazia';
    vazio.textContent = 'Nenhum aluno de teste cadastrado ainda neste dispositivo.';
    listaAluno.appendChild(vazio);
  } else {
    alunos.forEach(a => montarLinhaCadastro(listaAluno, a, () => aoEntrarComo('aluno', a)));
  }
}
