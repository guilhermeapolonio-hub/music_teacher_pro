/* ================= Dashboard Pro (MOCKUP de demonstração) =================
   ⚠️ Visão geral dos alunos cadastrados (btp_cadastros_demo — ver aviso
   completo em cadastroDemo.js), acessível por um item da sidebar do
   Gestor que substitui o mural na área central enquanto ativo (ver
   body.gestor-dashboard-ativo em estilo.css / wiring em controles.js).

   OS NÚMEROS DE ATIVIDADE/RITMO SÃO SIMULADOS — não vêm de nenhum
   registro de prática real. O app ainda tem um ÚNICO registro de
   prática por dispositivo (btp_registro_pratica, ver storage.js/
   gestorEstudos.js), compartilhado entre qualquer sessão — não separa
   dado nenhum por aluno (mesma limitação já documentada em
   cadastroDemo.js). Uma separação de verdade depende do backend futuro
   (contas reais). Os valores aqui são derivados de forma DETERMINÍSTICA
   do id do aluno só pra a demonstração parecer "viva" (o mesmo aluno
   sempre mostra os mesmos números, em vez de sortear a cada render) —
   nunca lidos de prática de verdade.

   O filtro por Curso segue o mesmo modelo já estabelecido em
   cadastroDemo.js: 1 aluno por curso nesta demo (alunoAtribuidoId) —
   escolher um curso mostra o único aluno atribuído a ele (ou nenhum). */

import { $ } from './dom.js';
import { estado } from './estado.js';
import { carregarCursos } from './storage.js';
import { carregarAlunosDemo, alunoAtribuidoId } from './cadastroDemo.js';

let filtroCursoId = '';   /* '' = todos os cursos — estado só desta view, independente de estado.cursoAtivoId */

/* Hash simples e estável do id do aluno (Date.now()+aleatório na
   criação, ver novoId em cadastroDemo.js) — só pra espalhar os valores
   simulados de forma determinística, nunca pra nada que precise ser
   criptograficamente distribuído. */
function seedDe(alunoId) {
  return Math.abs(Number(alunoId)) % 1000;
}

/* "Dias desde a última prática" — 0 a 7, SIMULADO (ver aviso no topo). */
function diasDesdeUltimaPraticaSimulado(alunoId) {
  return seedDe(alunoId) % 8;
}

/* % da meta SEMANAL (estado.metaDiariaMin × estado.metaDiasSemana — a
   META em si é real/global; só o "tempo praticado" no numerador é
   SIMULADO, ver aviso no topo). */
function pctRitmoSemanalSimulado(alunoId) {
  return 30 + (seedDe(alunoId) % 14) * 5;   /* 30-95%, determinístico por aluno */
}

function statusAtividade(dias) {
  if (dias <= 2) return { classe: 'ativo', rotulo: dias === 0 ? 'Praticou hoje' : `Há ${dias} dia${dias === 1 ? '' : 's'}` };
  if (dias <= 6) return { classe: 'morno', rotulo: `Há ${dias} dias` };
  return { classe: 'inativo', rotulo: `Há ${dias} dias` };
}

function montarLinhaAluno(lista, aluno) {
  const linha = document.createElement('div');
  linha.className = 'dashboard-aluno-linha';

  const info = document.createElement('div');
  info.className = 'dashboard-aluno-info';
  const nome = document.createElement('b');
  nome.className = 'dashboard-aluno-nome';
  nome.textContent = aluno.nome || '(sem nome)';
  const email = document.createElement('span');
  email.className = 'dashboard-aluno-email';
  email.textContent = aluno.email || '';
  info.append(nome, email);
  linha.appendChild(info);

  const dias = diasDesdeUltimaPraticaSimulado(aluno.id);
  const st = statusAtividade(dias);
  const atividade = document.createElement('div');
  atividade.className = 'dashboard-aluno-indicador';
  const atividadeRotulo = document.createElement('span');
  atividadeRotulo.className = 'dashboard-indicador-rotulo';
  atividadeRotulo.textContent = 'Atividade';
  const atividadeBadge = document.createElement('span');
  atividadeBadge.className = 'dashboard-atividade-badge ' + st.classe;
  atividadeBadge.textContent = st.rotulo;
  atividade.append(atividadeRotulo, atividadeBadge);
  linha.appendChild(atividade);

  const pct = pctRitmoSemanalSimulado(aluno.id);
  const metaSemanalMin = estado.metaDiariaMin * estado.metaDiasSemana;
  const ritmo = document.createElement('div');
  ritmo.className = 'dashboard-aluno-indicador dashboard-aluno-ritmo';
  const ritmoRotulo = document.createElement('span');
  ritmoRotulo.className = 'dashboard-indicador-rotulo';
  ritmoRotulo.textContent = 'Ritmo';
  const barra = document.createElement('div');
  barra.className = 'checklist-barra dashboard-ritmo-barra';
  const fill = document.createElement('div');
  fill.className = 'checklist-barra-fill';
  fill.style.width = Math.min(100, pct) + '%';
  barra.appendChild(fill);
  const ritmoTxt = document.createElement('span');
  ritmoTxt.className = 'dashboard-ritmo-pct';
  ritmoTxt.textContent = `${pct}% da meta (${metaSemanalMin}min/sem)`;
  ritmo.append(ritmoRotulo, barra, ritmoTxt);
  linha.appendChild(ritmo);

  lista.appendChild(linha);
}

export function renderDashboardPro() {
  const painel = $('dashboardProPanel');
  if (!painel) return;

  let alunos = carregarAlunosDemo();
  if (filtroCursoId) {
    const cursoId = Number(filtroCursoId);
    const id = alunoAtribuidoId(cursoId);
    alunos = alunos.filter(a => a.id === id);
  }

  painel.innerHTML = '';
  const titulo = document.createElement('div');
  titulo.className = 'panel-title';
  titulo.innerHTML = '<b>📊 Dashboard Pro</b>';
  const aviso = document.createElement('span');
  aviso.className = 'dashboard-pro-aviso';
  aviso.textContent = 'Demonstração — atividade e ritmo são simulados, não vêm do registro de prática real.';
  titulo.appendChild(aviso);
  painel.appendChild(titulo);

  const filtroWrap = document.createElement('div');
  filtroWrap.className = 'dashboard-pro-filtro';
  const filtroLabel = document.createElement('label');
  const filtroSpan = document.createElement('span');
  filtroSpan.textContent = 'Curso';
  const select = document.createElement('select');
  select.id = 'dashboardProCursoFiltro';
  const opcaoTodos = document.createElement('option');
  opcaoTodos.value = ''; opcaoTodos.textContent = 'Todos os cursos';
  select.appendChild(opcaoTodos);
  carregarCursos().forEach(c => {
    const o = document.createElement('option');
    o.value = String(c.id); o.textContent = c.nome;
    select.appendChild(o);
  });
  select.value = filtroCursoId;
  select.addEventListener('change', () => {
    filtroCursoId = select.value;
    renderDashboardPro();
  });
  filtroLabel.append(filtroSpan, select);
  filtroWrap.appendChild(filtroLabel);
  painel.appendChild(filtroWrap);

  const lista = document.createElement('div');
  lista.className = 'dashboard-pro-lista';
  if (!alunos.length) {
    const vazio = document.createElement('p');
    vazio.className = 'dashboard-pro-vazio';
    vazio.textContent = filtroCursoId
      ? 'Nenhum aluno atribuído a este curso ainda.'
      : 'Nenhum aluno de teste cadastrado ainda — use "Entrar / Criar conta" na Home.';
    lista.appendChild(vazio);
  } else {
    alunos.forEach(a => montarLinhaAluno(lista, a));
  }
  painel.appendChild(lista);
}
