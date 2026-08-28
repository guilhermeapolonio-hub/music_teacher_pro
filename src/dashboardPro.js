/* ================= Dashboard Pro (MOCKUP de demonstração) =================
   ⚠️ Visão geral dos alunos cadastrados (btp_cadastros_demo — ver aviso
   completo em cadastroDemo.js), acessível por um item da sidebar do
   Gestor que substitui o mural na área central enquanto ativo (ver
   body.gestor-dashboard-ativo em estilo.css / wiring em controles.js).
   Clicar num aluno da lista abre a tela de DETALHE dele (mesma técnica
   de troca — aqui dentro do próprio painel, ver alunoDetalheId), com
   "← Voltar" retornando à lista.

   TODOS OS NÚMEROS DESTA TELA SÃO SIMULADOS — atividade/ritmo da lista,
   e no detalhe: tempo da semana/mês, gráfico diário, % de conclusão do
   curso e o avanço por Aula. Nada vem de nenhum registro de prática
   real. Decisão deliberada (não só limitação técnica): mesmo pra
   conclusão de curso/aula — onde HÁ um cálculo real disponível
   (statusAula, o mesmo do checklist da Prática) — optamos por SIMULAR
   também, porque esse cálculo lê o único registro de prática do
   dispositivo (btp_registro_pratica, compartilhado entre qualquer
   sessão, ver storage.js/gestorEstudos.js): se dois alunos tivessem o
   mesmo curso atribuído, o real mostraria o MESMO avanço pros dois,
   incoerente com o "tempo praticado" (já simulado, diferente por
   aluno) — confuso numa apresentação. Uniformizando tudo como
   simulado, a tela inteira conta uma história consistente por aluno.
   Os valores são derivados de forma DETERMINÍSTICA do id do aluno (e,
   no detalhe, também do id da aula) só pra a demonstração parecer
   "viva" (o mesmo aluno sempre mostra os mesmos números, em vez de
   sortear a cada render) — nunca lidos de prática de verdade. Uma
   separação real de dados por aluno depende do backend futuro (contas
   reais) — mesma ressalva já documentada em cadastroDemo.js.

   O filtro por Curso (na lista) segue o mesmo modelo já estabelecido em
   cadastroDemo.js: 1 aluno por curso nesta demo (alunoAtribuidoId) —
   escolher um curso mostra o único aluno atribuído a ele (ou nenhum). */

import { $ } from './dom.js';
import { estado } from './estado.js';
import { carregarCursos, carregarModulos, carregarAulas } from './storage.js';
import { carregarAlunosDemo, alunoAtribuidoId } from './cadastroDemo.js';
import { cartao, svgGrafico, esc, formatarMin, anelIndicador, cardAulaHtml } from './progresso.js';

let filtroCursoId = '';       /* '' = todos os cursos — lista, independente de estado.cursoAtivoId */
let alunoDetalheId = null;    /* null = mostrando a lista; senão, id do aluno em detalhe */
let janelaGraficoDetalhe = 7; /* 7 | 30 — memória só da tela de detalhe */

const DIAS_ABREV = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];

/* Hash simples e estável do id do aluno (Date.now()+aleatório na
   criação, ver novoId em cadastroDemo.js) — só pra espalhar os valores
   simulados de forma determinística, nunca pra nada que precise ser
   criptograficamente distribuído. */
function seedDe(alunoId) {
  return Math.abs(Number(alunoId)) % 1000;
}

/* Mesma ideia de seedDe, combinando 2 ids (aluno+aula, ou aluno+dia) —
   pra cada par gerar um valor estável PRÓPRIO, diferente de seedDe(a)
   sozinho (senão toda aula/dia do mesmo aluno mostraria o mesmo número). */
function seedParDe(a, b) {
  return Math.abs(Number(a) * 31 + Number(b)) % 1000;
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

/* ---- Detalhe do aluno — funções SIMULADAS (ver aviso no topo) ---- */

/* Minutos do MÊS, SIMULADO — independente do "Ritmo" semanal da lista
   (esse já é pctRitmoSemanalSimulado, reaproveitado aqui pro cartão
   "Esta semana" ficar CONSISTENTE com a barra que a lista já mostra). */
function segMesSimulado(alunoId) {
  const min = 90 + (seedDe(alunoId) * 3) % 350;   /* 90-440min, determinístico */
  return min * 60;
}

/* Série diária SIMULADA (mesmo shape {chave,label,seg} que svgGrafico,
   de progresso.js, já espera) — cada dia com um seed PRÓPRIO
   (seedParDe(aluno,dia)), senão todo dia do mesmo aluno mostraria a
   mesma barra. */
function serieDiariaSimulada(alunoId, janela) {
  const dias = janela === 30 ? 30 : 7;
  const out = [];
  for (let i = dias - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const chave = `${d.getFullYear()}_${String(d.getMonth() + 1).padStart(2, '0')}_${String(d.getDate()).padStart(2, '0')}`;
    const min = seedParDe(alunoId, i + 1) % 46;   /* 0-45min por dia */
    out.push({ chave, label: i === 0 ? 'HOJE' : DIAS_ABREV[d.getDay()], seg: min * 60 });
  }
  return out;
}

/* Avanço SIMULADO de uma aula específica — total fixo de 3 (representa
   "unidades" de progresso da aula, não blocos reais) pra caber no MESMO
   template visual "concluidos/total · pct%" do checklist real da
   Prática, sem precisar contar blocos de exercício de verdade. */
function statusAulaSimulada(alunoId, aulaId) {
  const seed = seedParDe(alunoId, aulaId);
  const total = 3;
  const concluidos = Math.round((seed % 101) / 100 * total);
  const pct = Math.round((concluidos / total) * 100);
  return { concluidos, total, pct };
}

/* Curso atribuído a um aluno — busca REVERSA sobre atribuicoes
   (cursoId→alunoId, só existe no sentido direto em cadastroDemo.js),
   já que 1 aluno por curso nesta demo. */
function cursoDoAluno(alunoId) {
  return carregarCursos().find(c => alunoAtribuidoId(c.id) === alunoId) || null;
}

function aulasDoCurso(curso) {
  const modulos = carregarModulos().filter(m => m.cursoId === curso.id);
  const aulas = carregarAulas();
  const out = [];
  modulos.forEach(m => aulas.filter(a => a.moduloId === m.id).forEach(a => out.push(a)));
  return out;
}

function montarLinhaAluno(lista, aluno) {
  const linha = document.createElement('div');
  linha.className = 'dashboard-aluno-linha dashboard-aluno-linha-clicavel dash-card';
  linha.tabIndex = 0;
  linha.setAttribute('role', 'button');
  linha.title = `Ver detalhe de ${aluno.nome || 'aluno'}`;
  const abrir = () => { alunoDetalheId = aluno.id; renderDashboardPro(); };
  linha.addEventListener('click', abrir);
  linha.addEventListener('keydown', ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); abrir(); } });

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

  /* Ícones de ação (redesign): só "perfil" tem função real — abre o
     detalhe (a mesma ação do clique na linha). Mensagem/config NÃO
     existem como feature: ficam inertes com tooltip de demonstração,
     coerente com o contrato de mockup do painel inteiro (aviso no
     topo do arquivo). stopPropagation nos 3 pra não disparar o clique
     da linha por baixo. */
  const acoes = document.createElement('div');
  acoes.className = 'dashboard-aluno-acoes';
  const mkAcao = (icone, titulo, inerte, fn) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'dashboard-acao-btn' + (inerte ? ' inerte' : '');
    b.textContent = icone;
    b.title = titulo;
    b.addEventListener('click', ev => { ev.stopPropagation(); if (fn) fn(); });
    return b;
  };
  acoes.append(
    mkAcao('💬', 'Mensagem (em breve — demonstração)', true, null),
    mkAcao('👤', `Ver perfil/detalhe de ${aluno.nome || 'aluno'}`, false, abrir),
    mkAcao('⚙️', 'Configurações do aluno (em breve — demonstração)', true, null)
  );
  linha.appendChild(acoes);

  lista.appendChild(linha);
}

/* Ponto de entrada único (chamado pelo wiring de controles.js e por
   toda navegação interna — cliques na lista/detalhe): delega pra
   lista ou detalhe conforme alunoDetalheId. */
export function renderDashboardPro() {
  const painel = $('dashboardProPanel');
  if (!painel) return;
  painel.innerHTML = '';
  if (alunoDetalheId != null) montarDetalheAluno(painel, alunoDetalheId);
  else montarListaAlunos(painel);
}

/* Chamada só pela ATIVAÇÃO do botão da sidebar (ver controles.js) —
   garante que abrir o Dashboard Pro nunca cai direto num detalhe de
   visita anterior (a navegação lista→detalhe→lista usa renderDashboardPro
   direto, preservando o estado corrente). */
export function abrirDashboardPro() {
  alunoDetalheId = null;
  renderDashboardPro();
}

function montarListaAlunos(painel) {
  let alunos = carregarAlunosDemo();
  if (filtroCursoId) {
    const cursoId = Number(filtroCursoId);
    const id = alunoAtribuidoId(cursoId);
    alunos = alunos.filter(a => a.id === id);
  }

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

/* Tela de detalhe — cabeçalho (Voltar + nome), cartões de resumo,
   gráfico diário e Avanço por Aula. Reaproveita cartao()/svgGrafico()/
   esc()/formatarMin() de progresso.js pra ter o MESMO visual da tela
   "Meu Desempenho" (#progresso) — só os dados são simulados aqui (ver
   aviso no topo do arquivo). */
function montarDetalheAluno(painel, alunoId) {
  const aluno = carregarAlunosDemo().find(a => a.id === alunoId);
  if (!aluno) { alunoDetalheId = null; montarListaAlunos(painel); return; }

  const cab = document.createElement('div');
  cab.className = 'dashboard-detalhe-cab';
  const voltarBtn = document.createElement('button');
  voltarBtn.type = 'button';
  voltarBtn.className = 'btn ghost fc-mini';
  voltarBtn.textContent = '← Voltar';
  voltarBtn.addEventListener('click', () => { alunoDetalheId = null; renderDashboardPro(); });
  const nomeH2 = document.createElement('h2');
  nomeH2.className = 'dashboard-detalhe-nome';
  nomeH2.textContent = aluno.nome || '(sem nome)';
  cab.append(voltarBtn, nomeH2);
  painel.appendChild(cab);

  const aviso = document.createElement('p');
  aviso.className = 'dashboard-pro-aviso dashboard-pro-aviso-detalhe';
  aviso.textContent = 'Demonstração — todos os números desta tela (tempo, gráfico e conclusão de curso) são simulados, consistentes pra este aluno.';
  painel.appendChild(aviso);

  const curso = cursoDoAluno(aluno.id);
  const aulas = curso ? aulasDoCurso(curso) : [];
  const statusPorAula = aulas.map(a => ({ aula: a, st: statusAulaSimulada(aluno.id, a.id) }));
  const concluidas = statusPorAula.filter(s => s.st.concluidos === s.st.total).length;
  const pctCurso = aulas.length ? Math.round((concluidas / aulas.length) * 100) : null;

  const pctSemana = pctRitmoSemanalSimulado(aluno.id);   /* mesmo % já mostrado na lista — consistente */
  const metaSemanaMin = estado.metaDiariaMin * estado.metaDiasSemana;
  const segSemana = Math.round((pctSemana / 100) * metaSemanaMin * 60);
  const segMes = segMesSimulado(aluno.id);

  /* Agregados dos mini-anéis (redesign) — SIMULADOS como todo o resto
     do detalhe (soma dos statusAulaSimulada, ver aviso no topo). */
  const exTotal = statusPorAula.reduce((s, x) => s + x.st.total, 0);
  const exConcluidos = statusPorAula.reduce((s, x) => s + x.st.concluidos, 0);
  const cartoes = document.createElement('div');
  cartoes.className = 'progresso-cartoes';
  cartoes.innerHTML =
    cartao('Esta semana', formatarMin(segSemana), `meta semanal: ${metaSemanaMin}min`, pctSemana) +
    cartao('Este mês', formatarMin(segMes), null, null) +
    (curso
      ? cartao(`Curso: ${curso.nome}`, pctCurso != null ? pctCurso + '%' : '—', null, null,
          `<div class="dash-aneis">${anelIndicador('Aulas', concluidas, aulas.length, 'dash-anel-aulas')}${anelIndicador('Exercícios', exConcluidos, exTotal, 'dash-anel-ex')}</div>`)
      : cartao('Curso', '—', 'Nenhum curso atribuído ainda', null));
  painel.appendChild(cartoes);

  const graficoPanel = document.createElement('section');
  graficoPanel.className = 'panel progresso-grafico-panel dash-card';
  const serie = serieDiariaSimulada(aluno.id, janelaGraficoDetalhe);
  graficoPanel.innerHTML = `
    <div class="progresso-grafico-cab">
      <b>Tempo praticado por dia</b>
      <div class="seg progresso-janelas" role="group" aria-label="Janela do gráfico">
        <button type="button" data-janela="7" class="${janelaGraficoDetalhe === 7 ? 'on' : ''}">7 dias</button>
        <button type="button" data-janela="30" class="${janelaGraficoDetalhe === 30 ? 'on' : ''}">30 dias</button>
      </div>
    </div>
    <div class="progresso-grafico">${svgGrafico(serie)}</div>
  `;
  painel.appendChild(graficoPanel);
  graficoPanel.querySelectorAll('.progresso-janelas button').forEach(b => b.addEventListener('click', () => {
    janelaGraficoDetalhe = parseInt(b.dataset.janela);
    renderDashboardPro();
  }));

  if (curso && aulas.length) {
    const aulasPanel = document.createElement('section');
    aulasPanel.className = 'panel progresso-aulas-panel dash-card';
    aulasPanel.innerHTML = `
      <b class="progresso-aulas-titulo">Avanço por Aula — ${esc(curso.nome)} <small>(simulado, mesmo visual do checklist da Prática)</small></b>
      <div class="progresso-aulas-grid">
      ${statusPorAula.map(({ aula, st }) => cardAulaHtml(aula.nome, st.concluidos, st.total, st.pct, st.concluidos === 0)).join('')}
      </div>
    `;
    painel.appendChild(aulasPanel);
  } else {
    const vazio = document.createElement('p');
    vazio.className = 'dashboard-pro-vazio';
    vazio.textContent = 'Nenhum curso atribuído a este aluno ainda.';
    painel.appendChild(vazio);
  }
}
