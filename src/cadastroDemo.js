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
  return { professores: [], alunos: [], atribuicoes: {} };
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
