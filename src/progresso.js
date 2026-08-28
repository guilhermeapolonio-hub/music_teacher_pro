/* ================= Rota #progresso: painel de acompanhamento =================
   Vista SOMENTE LEITURA do registro de prática (btp_registro_pratica —
   ver storage.js): cartões de resumo (semana vs meta semanal, mês,
   % do curso ativo, última prática), gráfico de barras por dia (SVG
   inline, sem dependência nova) com janelas 7/30/desde o início, e o
   avanço por Aula do curso ativo — a MESMA régua do checklist da
   Prática (statusAula). Nada aqui escreve no registro.

   Escopo do dado deixado explícito na tela: hoje existe um único perfil
   local por navegador — o chip "Dados deste dispositivo" avisa isso.

   Curso ativo do painel: a aula ativa da Prática, se houver; senão o
   curso com prática registrada mais recente; senão o primeiro curso
   publicado. Sem seletor de curso nesta fatia (decisão do plano).

   Re-renderiza a cada ENTRADA na rota (MutationObserver de
   body[data-rota], padrão já usado pelo router e pela Digitação) —
   leitura sempre fresca, sem estado próprio além da janela do gráfico. */

import { $ } from './dom.js';
import { estado } from './estado.js';
import { carregarAulas, carregarModulos, carregarCursos } from './storage.js';
import {
  statusAula, ultimaPraticaMsRegistro, tempoSemanaCorrenteSeg,
  tempoMesCorrenteSeg, serieDiaria, cursoMaisRecentePraticado
} from './gestorEstudos.js';

let janelaGrafico = 7;   /* 7 | 30 | 'inicio' — única memória da vista (dentro da sessão) */

/* esc/formatarMin/cartao/svgGrafico exportadas: reaproveitadas por
   dashboardPro.js (detalhe do aluno no Gestor) pra gerar o MESMO
   visual de cartão/gráfico com dados simulados — sem duplicar a lógica
   de SVG/formatação aqui. Nenhum comportamento desta tela muda. */
export const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* "2h 15min" / "38min" / "0min" — formato de leitura de painel (não o
   MM:SS de cronômetro ao vivo). */
export function formatarMin(seg) {
  const min = Math.round(seg / 60);
  if (min < 60) return `${min}min`;
  return `${Math.floor(min / 60)}h ${String(min % 60).padStart(2, '0')}min`;
}

function dataLegivel(chave) {
  const [y, m, d] = chave.split('_');
  return `${d}/${m}/${y}`;
}

/* Curso ativo do painel — ver cabeçalho. */
function cursoDoPainel() {
  const cursos = carregarCursos();
  if (estado.aulaAtivaId != null) {
    const aula = carregarAulas().find(a => a.id === estado.aulaAtivaId);
    const modulo = aula && aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;
    const curso = modulo ? cursos.find(c => c.id === modulo.cursoId) : null;
    if (curso) return curso;
  }
  const recenteId = cursoMaisRecentePraticado();
  const recente = recenteId != null ? cursos.find(c => c.id === recenteId) : null;
  if (recente) return recente;
  return cursos.find(c => c.status === 'publicado') || null;
}

function aulasDoCurso(curso) {
  if (!curso) return [];
  const modulos = carregarModulos().filter(m => m.cursoId === curso.id);
  const aulas = carregarAulas();
  const out = [];
  modulos.forEach(m => aulas.filter(a => a.moduloId === m.id).forEach(a => out.push(a)));
  return out;
}

/* ---- Gráfico de barras por dia: SVG inline por string — mesma
   abordagem "sem framework" do resto do app; barras em --accent-2,
   HOJE destacado, <title> nativo por barra como tooltip. ---- */
export function svgGrafico(serie) {
  const W = 720, H = 180, PAD_B = 22, PAD_T = 12;
  const maxSeg = Math.max(1, ...serie.map(d => d.seg));
  const passo = W / serie.length;
  const larguraBarra = Math.max(2, Math.min(34, passo * 0.66));
  const muitasBarras = serie.length > 45;   /* "desde o início" longo: sem rótulos por barra (ilegíveis) */
  let barras = '';
  serie.forEach((d, i) => {
    const h = Math.round((d.seg / maxSeg) * (H - PAD_B - PAD_T));
    const x = (i * passo + (passo - larguraBarra) / 2).toFixed(1);
    const y = H - PAD_B - h;
    const hoje = i === serie.length - 1;
    barras += `<g><title>${esc(dataLegivel(d.chave))} — ${esc(formatarMin(d.seg))}</title>` +
      `<rect x="${x}" y="${y}" width="${larguraBarra.toFixed(1)}" height="${Math.max(h, d.seg > 0 ? 2 : 0)}" rx="2" ` +
      `class="progresso-barra${hoje ? ' hoje' : ''}"></rect>` +
      (!muitasBarras ? `<text x="${(i * passo + passo / 2).toFixed(1)}" y="${H - 7}" class="progresso-barra-rotulo${hoje ? ' hoje' : ''}">${esc(d.label)}</text>` : '') +
      `</g>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" role="img" aria-label="Minutos praticados por dia">` +
    `<line x1="0" y1="${H - PAD_B}" x2="${W}" y2="${H - PAD_B}" class="progresso-eixo"></line>${barras}</svg>`;
}

/* extraHtml (redesign dos dashboards): conteúdo adicional já-escapado
   pelo chamador (ex.: os mini-anéis do card Curso) — os chamadores
   antigos de 3/4 argumentos seguem funcionando sem mudança. */
export function cartao(titulo, valor, detalhe, barraPct, extraHtml = '') {
  return `<section class="panel progresso-cartao dash-card">
    <span class="progresso-cartao-titulo">${esc(titulo)}</span>
    <b class="progresso-cartao-valor">${esc(valor)}</b>
    ${detalhe ? `<span class="progresso-cartao-detalhe">${esc(detalhe)}</span>` : ''}
    ${barraPct != null ? `<div class="checklist-barra progresso-cartao-barra"><div class="checklist-barra-fill" style="width:${Math.min(100, Math.round(barraPct))}%"></div></div>` : ''}
    ${extraHtml}
  </section>`;
}

/* Mini-anel de progresso (redesign): SVG inline, trilho + arco
   proporcional — `classe` escolhe a cor (dash-anel-aulas roxo /
   dash-anel-ex laranja, ver estilo.css). */
export function anelIndicador(rotulo, feitos, total, classe) {
  const pct = total ? Math.min(100, (feitos / total) * 100) : 0;
  const r = 11, c = 2 * Math.PI * r;
  return `<span class="dash-anel-item ${classe}">
    <svg class="dash-anel" viewBox="0 0 30 30" aria-hidden="true">
      <circle class="dash-anel-fundo" cx="15" cy="15" r="${r}"></circle>
      <circle class="dash-anel-fill" cx="15" cy="15" r="${r}"
        stroke-dasharray="${(pct / 100 * c).toFixed(1)} ${c.toFixed(1)}" transform="rotate(-90 15 15)"></circle>
    </svg>
    <span>${esc(rotulo)}: ${feitos}/${total}</span>
  </span>`;
}

/* Card de aula da grade "Avanço por Aula" (redesign — era lista
   vertical): compartilhado com o detalhe de aluno do Dashboard Pro.
   `naoIniciada` esmaece (não há bloqueio de aula no app — representa
   "ainda não começou"). */
export function cardAulaHtml(nome, concluidos, total, pct, naoIniciada) {
  return `<div class="progresso-aula-card${naoIniciada ? ' nao-iniciada' : ''}">
    <span class="progresso-aula-nome" title="${esc(nome)}">${esc(nome)}</span>
    <div class="checklist-barra progresso-aula-barra"><div class="checklist-barra-fill" style="width:${pct}%"></div></div>
    <span class="progresso-aula-pct">${concluidos}/${total} · ${pct}%</span>
  </div>`;
}

export function renderProgresso() {
  const alvo = $('progressoConteudo');
  if (!alvo) return;

  const ultimaMs = ultimaPraticaMsRegistro();
  const semanaSeg = tempoSemanaCorrenteSeg();
  const mesSeg = tempoMesCorrenteSeg();
  const metaSemanaMin = estado.metaDiariaMin * estado.metaDiasSemana;
  const curso = cursoDoPainel();
  const aulas = aulasDoCurso(curso);
  const status = aulas.map(a => ({ aula: a, st: statusAula(a) }));
  const concluidas = status.filter(s => s.st.estado === 'concluido').length;
  const pctCurso = aulas.length ? Math.round((concluidas / aulas.length) * 100) : null;
  /* Agregados REAIS pros mini-anéis do card Curso (redesign): soma dos
     blocos-exercício concluídos/totais de todas as aulas — a mesma
     régua statusAula do checklist, só agregada. */
  const exTotal = status.reduce((s, x) => s + x.st.total, 0);
  const exConcluidos = status.reduce((s, x) => s + x.st.concluidos, 0);

  let ultimaTexto = '—', ultimaDetalhe = 'nenhuma prática registrada';
  if (ultimaMs != null) {
    const dias = Math.floor((new Date().setHours(23, 59, 59, 999) - ultimaMs) / 86400000);
    ultimaTexto = dias <= 0 ? 'hoje' : (dias === 1 ? 'ontem' : `há ${dias} dias`);
    ultimaDetalhe = new Date(ultimaMs).toLocaleDateString('pt-BR');
  }

  const serie = serieDiaria(janelaGrafico);
  const semRegistro = ultimaMs == null;

  alvo.innerHTML = `
    <a class="progresso-voltar-btn" href="#home" title="Voltar pra Início">← Voltar</a>
    <header class="progresso-cab">
      <h1>📈 Meu Desempenho</h1>
      <span class="progresso-chip-dispositivo" title="O registro de prática vive neste navegador — ainda não há contas de aluno, então esta tela mostra apenas o perfil local deste dispositivo.">📍 Dados deste dispositivo (perfil local)</span>
    </header>

    <div class="progresso-cartoes">
      ${cartao('Esta semana', formatarMin(semanaSeg), `meta semanal: ${metaSemanaMin}min`, (semanaSeg / 60 / Math.max(1, metaSemanaMin)) * 100)}
      ${cartao('Este mês', formatarMin(mesSeg), null, null)}
      ${curso ? cartao(`Curso: ${curso.nome}`, pctCurso != null ? pctCurso + '%' : '—', null, null,
        `<div class="dash-aneis">${anelIndicador('Aulas', concluidas, aulas.length, 'dash-anel-aulas')}${anelIndicador('Exercícios', exConcluidos, exTotal, 'dash-anel-ex')}</div>`) : ''}
      ${cartao('Última prática', ultimaTexto, ultimaDetalhe, null)}
    </div>

    <section class="panel progresso-grafico-panel dash-card">
      <div class="progresso-grafico-cab">
        <b>Tempo praticado por dia</b>
        <div class="seg progresso-janelas" role="group" aria-label="Janela do gráfico">
          <button type="button" data-janela="7" class="${janelaGrafico === 7 ? 'on' : ''}">7 dias</button>
          <button type="button" data-janela="30" class="${janelaGrafico === 30 ? 'on' : ''}">30 dias</button>
          <button type="button" data-janela="inicio" class="${janelaGrafico === 'inicio' ? 'on' : ''}">Desde o início</button>
        </div>
      </div>
      ${semRegistro
        ? '<p class="progresso-vazio">Nenhuma prática registrada neste dispositivo ainda — os minutos aparecem aqui assim que o primeiro exercício tocar no Modo Prática.</p>'
        : `<div class="progresso-grafico">${svgGrafico(serie)}</div>`}
    </section>

    ${curso && aulas.length ? `<section class="panel progresso-aulas-panel dash-card">
      <b class="progresso-aulas-titulo">Avanço por Aula — ${esc(curso.nome)} <small>(régua diária, a mesma do checklist da Prática)</small></b>
      <div class="progresso-aulas-grid">
      ${status.map(({ aula, st }) => {
        const pct = st.total ? Math.round((st.concluidos / st.total) * 100) : 0;
        return cardAulaHtml(aula.nome, st.concluidos, st.total, pct, st.estado === 'nao-iniciado');
      }).join('')}
      </div>
    </section>` : ''}
  `;

  alvo.querySelectorAll('.progresso-janelas button').forEach(b => b.addEventListener('click', () => {
    const j = b.dataset.janela;
    janelaGrafico = j === 'inicio' ? 'inicio' : parseInt(j);
    renderProgresso();
  }));
}

export function inicializarProgresso() {
  new MutationObserver(() => {
    if (document.body.dataset.rota === 'progresso') renderProgresso();
  }).observe(document.body, { attributes: true, attributeFilter: ['data-rota'] });
  if (document.body.dataset.rota === 'progresso') renderProgresso();
}
