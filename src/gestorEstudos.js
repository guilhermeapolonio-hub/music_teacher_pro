/* ================= Gestor de Estudos =================
   Painel de desempenho: timer de prática 100% sincronizado ao playback
   (Play inicia, Pause/Stop congela, Play de novo retoma do ponto exato)
   e três barras de progresso — Progresso Diário, Meta Semanal e
   Progresso no Nível. NÃO é gamificação de jogo — é gestão de rotina de
   treino (ver CLAUDE.md); "nível" usa a mesma nomenclatura profissional
   já usada nos exercícios (Iniciante/Intermediário/Avançado), não XP de
   jogo. Toda a persistência passa pelo storage.js.

   Persistência: documento único btp_registro_pratica (ver storage.js —
   dias com granularidade diária + acumulados por exercício + real/extra
   + agrupamento por curso, a fonte que o futuro painel do professor vai
   consumir), mais btp_meta_diaria / btp_meta_semana (metas — ver
   estado.js). As chaves legadas bass_teacher_* são migradas pro
   documento uma única vez no boot (ver migrarRegistroPratica). */

import { $ } from './dom.js';
import { estado } from './estado.js';
import {
  lerValor, gravarValor, removerValor, lerEntradasComPrefixo,
  carregarAulas, carregarModulos,
  carregarRegistroPratica, salvarRegistroPratica
} from './storage.js';

const CHAVE_META_DIARIA = 'btp_meta_diaria';
const CHAVE_META_SEMANA = 'btp_meta_semana';
const INTERVALO_ACUMULO_MS = 5000; /* persiste a cada 5s de prática (a UI atualiza a cada frame — ver player.js) */

let inicioSessao = null;   /* timestamp do trecho de prática em andamento, ou null */
let timerAcumulo = null;
let timerVisor = null;     /* tick de 1s do cronômetro/barras enquanto a prática está ativa */

/* Cache do documento de prática: este módulo é o ÚNICO leitor/escritor
   (ver storage.js), então uma cópia em memória evita reparsear o JSON a
   cada frame do painel. */
let registroCache = null;
const reg = () => (registroCache = registroCache || carregarRegistroPratica());
const salvarReg = () => salvarRegistroPratica(reg());

const pad = n => String(n).padStart(2, '0');
const chaveDia = d => `${d.getFullYear()}_${pad(d.getMonth() + 1)}_${pad(d.getDate())}`;
const hoje = () => chaveDia(new Date());
const ontem = () => { const d = new Date(); d.setDate(d.getDate() - 1); return chaveDia(d); };

const tempoHojeSeg = () => (reg().dias[hoje()] || {}).total || 0;
const tempoExercicioHojeSeg = exId => {
  if (exId == null) return 0;
  const ex = reg().exercicios[exId];
  return ex && ex.diaHoje === hoje() ? ex.hoje : 0;   /* diaHoje ≠ hoje = contador diário já "resetado" (só na leitura; a gravação zera de verdade) */
};

/* Segundos decorridos na sessão de prática em andamento, ainda não
   persistidos (persiste a cada 5s — ver acumular()). Isso é o que
   permite o timer "retomar do exato ponto" e a UI andar em tempo real
   a cada frame sem esperar o próximo ciclo de persistência. */
const elapsedSessaoSeg = () => inicioSessao === null ? 0 : (Date.now() - inicioSessao) / 1000;

const tempoHojeSegAoVivo = () => tempoHojeSeg() + elapsedSessaoSeg();

/* Início (segunda-feira, 00:00) da semana corrente. */
function inicioSemanaAtual() {
  const d = new Date();
  const diaSemana = (d.getDay() + 6) % 7;   /* 0=segunda ... 6=domingo */
  d.setDate(d.getDate() - diaSemana);
  d.setHours(0, 0, 0, 0);
  return d;
}

/* Quantos dias distintos do histórico caem na semana corrente. */
function diasEstaSemana() {
  const inicio = inicioSemanaAtual();
  return reg().diasMetaCumprida.filter(k => {
    const [y, m, d] = k.split('_').map(Number);
    return new Date(y, m - 1, d) >= inicio;
  }).length;
}

/* Registra que a META DIÁRIA de hoje foi CUMPRIDA (100%): ajusta os dias
   consecutivos (último dia = ontem → +1 · = hoje → mantém ·
   anterior/nunca → reseta p/ 1) e soma hoje ao histórico de dias
   praticados (p/ meta semanal).
   Prática PARCIAL não conta o dia: a barra e a % do dia sobem
   normalmente, mas a Meta Semanal e o streak só avançam quando o tempo
   acumulado hoje atinge/ultrapassa a meta diária configurada. */
function registrarMetaDiariaCumprida() {
  const r = reg();
  if (r.ultimoDiaMeta === hoje()) return;                          /* dia já contabilizado */
  if (tempoHojeSegAoVivo() < estado.metaDiariaMin * 60) return;    /* meta do dia ainda não batida */
  r.diasConsecutivos = r.ultimoDiaMeta === ontem() ? (r.diasConsecutivos || 0) + 1 : 1;
  r.ultimoDiaMeta = hoje();
  if (!r.diasMetaCumprida.includes(hoje())) r.diasMetaCumprida.push(hoje());
  salvarReg();
}

/* % da meta do dia: tempo ativo (ao vivo) / meta diária. */
function progressoPct() {
  return Math.min(100, Math.round((tempoHojeSegAoVivo() / (estado.metaDiariaMin * 60)) * 100));
}

/* Cronômetro do painel Evolução (Modo Aluno): mostra o MESMO tempo de
   prática de hoje que alimenta a Meta Diária — não é uma contagem
   paralela. MM:SS até 1h; a partir daí H:MM:SS. */
function formatarCronometro(totalSeg) {
  const s = Math.max(0, Math.floor(totalSeg));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), seg = s % 60;
  return h > 0 ? `${h}:${pad(m)}:${pad(seg)}` : `${pad(m)}:${pad(seg)}`;
}

const DIAS_ABREV = ['DOM', 'SEG', 'TER', 'QUA', 'QUI', 'SEX', 'SAB'];

/* ---- Leitores do registro pra rota #progresso (ver progresso.js) ----
   Somente leitura — este módulo continua o único escritor do documento. */

export function ultimaPraticaMsRegistro() {
  return reg().ultimaPraticaMs;
}

/* Soma os segundos de reg().dias a partir de uma data (inclusive) —
   hoje entra com o trecho ao vivo, mesma fonte do cronômetro. */
function somaDesde(inicio) {
  let total = 0;
  const chaveHoje = hoje();
  Object.entries(reg().dias).forEach(([k, v]) => {
    if (k === chaveHoje) return;   /* hoje entra à parte, ao vivo */
    const [y, m, d] = k.split('_').map(Number);
    if (new Date(y, m - 1, d) >= inicio) total += v.total || 0;
  });
  return total + tempoHojeSegAoVivo();
}

export function tempoSemanaCorrenteSeg() {
  return somaDesde(inicioSemanaAtual());
}

export function tempoMesCorrenteSeg() {
  const d = new Date();
  return somaDesde(new Date(d.getFullYear(), d.getMonth(), 1));
}

/* Curso com prática registrada mais recente (maior tempo no dia mais
   recente que tem porCurso) — fallback do "curso ativo" do Progresso
   quando não há aula ativa na Prática. null sem registro por curso. */
export function cursoMaisRecentePraticado() {
  const dias = reg().dias;
  const chaves = Object.keys(dias).sort().reverse();
  for (const k of chaves) {
    const entradas = Object.entries(dias[k].porCurso || {});
    if (entradas.length) {
      entradas.sort((a, b) => b[1] - a[1]);
      return Number(entradas[0][0]);
    }
  }
  return null;
}

/* Série diária pro gráfico do Progresso: janela = nº de dias (7/30…)
   ou 'inicio' (do primeiro dia registrado até hoje; sem registro, cai
   nos últimos 7). Cada item: { chave, label, seg } — hoje ao vivo,
   demais persistidos, dias sem prática = 0 (a régua diária nunca pula
   dia, senão o gráfico mentiria a constância). */
export function serieDiaria(janela) {
  let n = janela;
  if (janela === 'inicio') {
    const chaves = Object.keys(reg().dias).sort();
    if (!chaves.length) n = 7;
    else {
      const [y, m, d] = chaves[0].split('_').map(Number);
      n = Math.max(1, Math.round((new Date().setHours(0, 0, 0, 0) - new Date(y, m - 1, d).getTime()) / 86400000) + 1);
    }
  }
  const out = [];
  for (let i = n - 1; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const chave = chaveDia(d);
    const seg = i === 0 ? tempoHojeSegAoVivo() : ((reg().dias[chave] || {}).total || 0);
    out.push({ chave, label: i === 0 ? 'HOJE' : DIAS_ABREV[d.getDay()], seg });
  }
  return out;
}

/* Últimos `n` dias (hoje incluso), do mais antigo pro mais recente —
   cada um com o rótulo (HOJE / abreviação do dia da semana) e os
   segundos acumulados naquele dia. Hoje soma o trecho em andamento (ao
   vivo, mesma fonte do cronômetro); os anteriores são só o valor já
   persistido em registro.dias (ver storage.js) — não há como haver
   sessão "ao vivo" num dia passado. */
function historicoUltimosDias(n) {
  return serieDiaria(n);   /* mesma régua do gráfico do Progresso — nunca duas contagens */
}

/* Tempo de hoje num exercício específico, somando o trecho em andamento
   quando ele é o exercício ativo (o único que está acumulando agora). */
function tempoExercicioAoVivo(exId) {
  return tempoExercicioHojeSeg(exId) + (exId === estado.exercicioAtivoId ? elapsedSessaoSeg() : 0);
}

/* Blocos do tipo Exercício de uma aula — mesmo filtro de
   blocosExercicioDaAula em biblioteca.js, duplicado aqui (não
   importado) pra não criar import circular (biblioteca.js já importa
   atualizarPainelEstudos/atualizarStatusAulas DESTE arquivo). Blocos
   Vídeo/Texto não entram na régua de tempo de prática — só o que tem
   notas pra tocar conta pra meta diária. */
function blocosExercicioDaAula(aula) {
  return (aula && aula.blocos || []).filter(b => b.tipo === 'exercicio');
}

/* Meta de cada bloco-exercício = meta diária da aula × pct do bloco
   (percentual editável no Gestor — soma da aula fecha sempre em 100,
   ver biblioteca.js). A soma das metas continua sendo exatamente a
   meta do dia. Fallback pra divisão igual só se o pct ainda não existir
   (dado em memória anterior à migração). Usa a meta da PRÓPRIA aula
   (não estado.metaDiariaMin) pra também valer nas aulas não
   selecionadas, que aparecem no checklist da sidebar. */
function metaExercicioSeg(aula, bloco) {
  const metaAulaSeg = (aula.metaDiariaMin || estado.metaDiariaMin) * 60;
  if (bloco && typeof bloco.pct === 'number') return metaAulaSeg * bloco.pct / 100;
  const n = Math.max(1, blocosExercicioDaAula(aula).length);
  return metaAulaSeg / n;
}

/* Status de conclusão de uma aula, pela mesma régua das barras de
   energia: um bloco-exercício está concluído quando bateu a meta
   individual (blocos de Vídeo/Texto não entram nesta contagem). */
export function statusAula(aula) {
  const exs = blocosExercicioDaAula(aula);
  if (!exs.length) return { concluidos: 0, total: 0, estado: 'nao-iniciado' };
  let concluidos = 0, algumIniciado = false;
  exs.forEach(ex => {
    const seg = tempoExercicioAoVivo(ex.id);
    if (seg > 0) algumIniciado = true;
    if (seg >= metaExercicioSeg(aula, ex)) concluidos++;
  });
  return {
    concluidos, total: exs.length,
    estado: concluidos === exs.length ? 'concluido' : (algumIniciado ? 'progresso' : 'nao-iniciado')
  };
}

const ROTULO_STATUS = { concluido: 'Concluído', progresso: 'Em Progresso', 'nao-iniciado': 'Não Iniciado' };

/* Atualiza EM PLACE o checklist de aulas da sidebar (badge, checkbox,
   contagem e barra do rodapé). Em place, e não redesenhando a lista, de
   propósito: isso roda a cada segundo durante a prática — reconstruir o
   HTML toda hora derrubaria foco/hover e piscaria a lista. Quem monta a
   lista é renderAlunoAulas() em biblioteca.js. */
export function atualizarStatusAulas() {
  const lista = $('aulasLista');
  if (!lista) return;
  const aulas = carregarAulas();
  let concluidas = 0;
  aulas.forEach(aula => {
    const st = statusAula(aula);
    if (st.estado === 'concluido') concluidas++;
    const linha = lista.querySelector(`[data-aula-id="${aula.id}"]`);
    if (!linha) return;
    linha.classList.remove('st-concluido', 'st-progresso', 'st-nao-iniciado');
    linha.classList.add('st-' + st.estado);
    const badge = linha.querySelector('.checklist-badge');
    if (badge) badge.textContent = ROTULO_STATUS[st.estado];
    const box = linha.querySelector('.checklist-box');
    if (box) box.textContent = st.estado === 'concluido' ? '☑' : '☐';
  });
  const pctCurso = aulas.length ? Math.round((concluidas / aulas.length) * 100) : 0;
  const cont = $('aulasContagem');
  if (cont) cont.textContent = `${concluidas}/${aulas.length} (${pctCurso}%)`;
  const barra = $('aulasBarraFill');
  if (barra) barra.style.width = pctCurso + '%';
}

/* Redesenha as três barras do painel (chamada a cada frame durante o
   playback — ver player.js — e em qualquer mudança de estado relevante;
   só lê, nunca grava, então é seguro chamar com frequência). */
export function atualizarPainelEstudos() {
  /* Cronômetro (Evolução): sem controles próprios — só espelha o timer
     de prática, que o player já liga/desliga. A classe .rodando acende
     os dígitos em verde enquanto a prática está ativa. */
  const elCron = $('cronometroVisor');
  if (elCron) {
    elCron.textContent = formatarCronometro(tempoHojeSegAoVivo());
    elCron.classList.toggle('rodando', inicioSessao !== null);
  }

  /* Cronômetro DO EXERCÍCIO (regressivo): tempo restante da meta diária
     do exercício ativo — visor próprio na mediabar da Prática (visível
     só na tela de exercício, gate em estilo.css), DISTINTO do cronômetro
     geral acima: mesma contagem única de tempo, só outra janela (o tempo
     do exercício já flui pro total do dia — nada é somado duas vezes). */
  const elCronEx = $('cronometroExercicioVisor');
  if (elCronEx) {
    const restante = tempoRestanteExercicioAtivoSeg();
    if (restante != null) {
      elCronEx.textContent = formatarCronometro(Math.max(0, restante));
      elCronEx.classList.toggle('rodando', inicioSessao !== null && restante > 0);
      elCronEx.classList.toggle('esgotado', restante <= 0);
    }
  }

  /* Anel "Aula" (ex-"Prática", mesmo dado — só o rótulo mudou): % da
     meta diária. dashoffset animado via transition CSS (ver .anel-fill
     em estilo.css). */
  const raio = 52, circ = 2 * Math.PI * raio;
  const pctDiario = progressoPct();
  const elAnelFill = $('anelProgressoFill');
  if (elAnelFill) {
    elAnelFill.style.strokeDasharray = String(circ);
    elAnelFill.style.strokeDashoffset = String(circ * (1 - pctDiario / 100));
  }
  const elAnelPct = $('anelProgressoPct');
  if (elAnelPct) elAnelPct.textContent = pctDiario + '%';

  /* Anel "Exercício" (âmbar): % da meta de hoje já praticada no
     exercício ATIVO — mesmo raio/dasharray do anel acima, mesmo padrão
     de escrita. Sem exercício ativo, pctExercicioAtivoHoje() retorna
     null: o anel fica no estado zerado (mas some visualmente pelo
     mesmo gate CSS do cronômetro do exercício, body.mode-student.
     aluno-foco-exercicio). */
  const pctExercicio = pctExercicioAtivoHoje();
  const elAnelExFill = $('anelExercicioFill');
  if (elAnelExFill) {
    elAnelExFill.style.strokeDasharray = String(circ);
    elAnelExFill.style.strokeDashoffset = String(circ * (1 - (pctExercicio || 0) / 100));
  }
  const elAnelExPct = $('anelExercicioPct');
  if (elAnelExPct) elAnelExPct.textContent = (pctExercicio || 0) + '%';

  /* "Semana": dias em que a meta diária foi 100% cumprida (ver
     registrarMetaDiariaCumprida) sobre a meta de dias/semana — bateria
     de segmentos em vez de anel (ver referencia/ideia_layout_aluno.png),
     mesmo dado de sempre, só outro desenho. */
  const semana = Math.min(diasEstaSemana(), estado.metaDiasSemana);
  const bateria = $('bateriaSemana');
  if (bateria) {
    if (bateria.childElementCount !== estado.metaDiasSemana) {
      bateria.innerHTML = '';
      for (let i = 0; i < estado.metaDiasSemana; i++) {
        bateria.appendChild(document.createElement('span')).className = 'bateria-seg';
      }
    }
    Array.from(bateria.children).forEach((seg, i) => seg.classList.toggle('cheio', i < semana));
  }
  const elSemanaTxt = $('anelSemanaTxt');
  if (elSemanaTxt) elSemanaTxt.textContent = `${semana}/${estado.metaDiasSemana}`;

  /* Mini-gráfico de colunas: minutos praticados por dia, HOJE + os 4
     anteriores — mesma leitura de tempoHojeSegAoVivo()/histórico do
     cronômetro acima, nunca um dado paralelo. Altura relativa ao maior
     valor do grupo (ou à meta diária, o que for maior, pra uma barra
     zerada não ficar do tamanho de uma cheia por falta de escala). */
  const elDias = $('graficoDias');
  if (elDias) {
    const dias = historicoUltimosDias(5);
    const metaSeg = estado.metaDiariaMin * 60;
    const maxSeg = Math.max(metaSeg, ...dias.map(d => d.seg), 1);
    if (elDias.childElementCount !== dias.length) {
      elDias.innerHTML = '';
      dias.forEach(() => {
        const barra = document.createElement('div'); barra.className = 'dia-barra';
        barra.innerHTML = '<span class="dia-barra-valor"></span><span class="dia-barra-col"><i></i></span><span class="dia-barra-rotulo"></span>';
        elDias.appendChild(barra);
      });
    }
    Array.from(elDias.children).forEach((barra, i) => {
      const d = dias[i];
      const pct = Math.min(100, Math.round((d.seg / maxSeg) * 100));
      barra.querySelector('.dia-barra-col i').style.height = pct + '%';
      barra.querySelector('.dia-barra-valor').textContent = formatarCronometro(d.seg);
      barra.querySelector('.dia-barra-rotulo').textContent = d.label;
      barra.classList.toggle('hoje', d.label === 'HOJE');
    });
  }

  atualizarStatusAulas();
}

/* Aula/bloco/curso ativos da PRÁTICA (estado.aulaAtivaId — nunca a
   seleção do professor) — desnormalizados no registro pra o painel do
   professor filtrar por curso sem join na leitura. Sem aula ativa
   (professor tocando no Estúdio, por exemplo): tudo null, o tempo conta
   só no total do dia. */
function contextoPraticaAtiva() {
  const aula = estado.aulaAtivaId != null ? carregarAulas().find(a => a.id === estado.aulaAtivaId) : null;
  const bloco = aula && estado.exercicioAtivoId != null
    ? (aula.blocos || []).find(b => b.id === estado.exercicioAtivoId) : null;
  const modulo = aula && aula.moduloId ? carregarModulos().find(m => m.id === aula.moduloId) : null;
  return { aula, bloco, cursoId: modulo ? modulo.cursoId : null };
}

/* Tempo restante (seg) da meta diária do exercício ativo na Prática —
   pode ser negativo (tempo extra em andamento). null sem exercício/aula
   ativos (ex.: professor tocando no Estúdio). Fonte do visor regressivo
   da mediabar e do disparo de conclusão automática (treinoExercicio.js). */
export function tempoRestanteExercicioAtivoSeg() {
  const ctx = contextoPraticaAtiva();
  if (!ctx.bloco || !ctx.aula) return null;
  return metaExercicioSeg(ctx.aula, ctx.bloco) - tempoExercicioAoVivo(ctx.bloco.id);
}

/* % da meta de hoje já praticada no exercício ATIVO — mesma fonte que
   já alimenta o cronômetro regressivo acima (contextoPraticaAtiva +
   metaExercicioSeg + tempoExercicioAoVivo), só expressa como razão em
   vez de segundos restantes; nenhum cálculo novo. null sem exercício
   ativo (anel "Exercício" do Desempenho some, mesmo gate CSS do
   cronômetro do exercício). */
function pctExercicioAtivoHoje() {
  const ctx = contextoPraticaAtiva();
  if (!ctx.bloco || !ctx.aula) return null;
  const meta = metaExercicioSeg(ctx.aula, ctx.bloco);
  if (!meta) return null;
  return Math.min(100, Math.round((tempoExercicioAoVivo(ctx.bloco.id) / meta) * 100));
}

/* Soma o trecho decorrido ao registro de prática — tempo do dia (total
   e por curso), timestamp da última prática e acumulados do exercício
   ativo. A divisão real/extra compara SEMPRE com o contador diário
   `hoje` (que reseta a cada dia), nunca com o total: a fração do delta
   além da meta diária do exercício vai pra `extra` — cobre exatamente o
   "continuar praticando" pós-parabéns, e no dia seguinte a contagem de
   extra recomeça do zero junto com `hoje`. Depois contabiliza o dia se
   a meta foi batida e atualiza o painel. */
function acumular() {
  if (inicioSessao === null) return;
  const agora = Date.now();
  const deltaSeg = (agora - inicioSessao) / 1000;
  inicioSessao = agora;
  if (deltaSeg <= 0) return;
  const r = reg();
  r.ultimaPraticaMs = agora;
  const dia = (r.dias[hoje()] = r.dias[hoje()] || { total: 0, porCurso: {} });
  dia.total += deltaSeg;
  const ctx = contextoPraticaAtiva();
  if (ctx.cursoId != null) {
    dia.porCurso = dia.porCurso || {};
    dia.porCurso[ctx.cursoId] = (dia.porCurso[ctx.cursoId] || 0) + deltaSeg;
  }
  if (estado.exercicioAtivoId != null) {
    const ex = (r.exercicios[estado.exercicioAtivoId] =
      r.exercicios[estado.exercicioAtivoId] || { total: 0, extra: 0, hoje: 0, diaHoje: '' });
    if (ex.diaHoje !== hoje()) { ex.diaHoje = hoje(); ex.hoje = 0; }   /* virada de dia: contador diário zera de verdade */
    const meta = ctx.bloco ? metaExercicioSeg(ctx.aula, ctx.bloco) : Infinity;
    const excedenteAntes = Math.max(0, ex.hoje - meta);
    ex.hoje += deltaSeg;
    ex.total += deltaSeg;
    ex.extra += Math.max(0, ex.hoje - meta) - excedenteAntes;
    if (ctx.aula) ex.aulaId = ctx.aula.id;
    if (ctx.cursoId != null) ex.cursoId = ctx.cursoId;
  }
  salvarReg();
  registrarMetaDiariaCumprida();
  atualizarPainelEstudos();
}

/* Tick de 1s enquanto a prática está ativa: confere se a meta do dia
   acabou de ser batida — assim a Meta Semanal e o streak engatam na
   tela no segundo em que os 100% caem, sem esperar o ciclo de 5s da
   persistência (registrarMetaDiariaCumprida é idempotente: sai cedo se
   o dia já foi contabilizado). Depois redesenha o painel. */
function tickPratica() {
  registrarMetaDiariaCumprida();
  atualizarPainelEstudos();
}

/* O player começou a tocar (exercício ou metrônomo): inicia a contagem
   de prática ativa. Chamado pelo player.js — timer 100% sincronizado
   ao estado do playback. */
export function iniciarSessaoPratica() {
  if (inicioSessao !== null) return;
  inicioSessao = Date.now();
  timerAcumulo = setInterval(acumular, INTERVALO_ACUMULO_MS);
  /* Tick de 1s do cronômetro e das barras: independente do
     requestAnimationFrame do player (que só roda com exercício tocando
     e pode ser suspenso pelo navegador em aba de fundo) — garante que
     o visor e a Meta Diária andem de segundo em segundo mesmo no
     metrônomo solto. Só redesenha; a persistência continua a cada 5s. */
  timerVisor = setInterval(tickPratica, 1000);
  atualizarPainelEstudos();   /* acende o visor na hora, sem esperar 1s */
}

/* O player parou (pause/stop): acumula o restante e congela a
   contagem — o próximo iniciarSessaoPratica() retoma do zero de novo
   (o tempo já decorrido fica persistido, nunca se perde). */
export function pausarSessaoPratica() {
  if (inicioSessao === null) return;
  acumular();
  inicioSessao = null;
  clearInterval(timerAcumulo);
  timerAcumulo = null;
  clearInterval(timerVisor);
  timerVisor = null;
  atualizarPainelEstudos();   /* congela o visor no valor final e apaga o .rodando */
}

/* Controles de meta (Modo Professor): campos numéricos que atualizam o
   estado central e persistem a escolha, refletindo na hora no painel. */
function inicializarControlesMeta() {
  const metaDiariaInput = $('metaDiariaInput');
  if (metaDiariaInput) {
    metaDiariaInput.value = estado.metaDiariaMin;
    metaDiariaInput.addEventListener('input', () => {
      const v = Math.max(1, parseInt(metaDiariaInput.value) || 1);
      estado.metaDiariaMin = v;
      gravarValor(CHAVE_META_DIARIA, v);
      atualizarPainelEstudos();
    });
  }
  const metaSemanaInput = $('metaSemanaInput');
  if (metaSemanaInput) {
    metaSemanaInput.value = estado.metaDiasSemana;
    metaSemanaInput.addEventListener('input', () => {
      const v = Math.min(7, Math.max(1, parseInt(metaSemanaInput.value) || 1));
      estado.metaDiasSemana = v;
      gravarValor(CHAVE_META_SEMANA, v);
      atualizarPainelEstudos();
    });
  }
}

/* Migração única das chaves legadas bass_teacher_* pro documento
   btp_registro_pratica (idempotente por consumo: as chaves são
   REMOVIDAS após migrar, então a próxima carga não encontra nada).
   - tempo_<dia> → dias[dia].total (sem porCurso — o dado não existia;
     leituras tratam ausência normalmente)
   - ex_tempo_<id>_<dia> → exercicios[id].total (+ hoje/diaHoje se o
     dia for hoje); aulaId/cursoId desnormalizados quando o bloco ainda
     existe em alguma aula
   - dias_praticados/ultimo_dia/dias_consecutivos → campos do documento */
function migrarRegistroPratica() {
  const diasLegados = lerEntradasComPrefixo('bass_teacher_tempo_');
  const exLegados = lerEntradasComPrefixo('bass_teacher_ex_tempo_');
  const diasPraticados = lerValor('bass_teacher_dias_praticados', null);
  if (!diasLegados.length && !exLegados.length && diasPraticados === null) return;
  const r = reg();
  diasLegados.forEach(({ chave, valor }) => {
    const dia = chave.slice('bass_teacher_tempo_'.length);
    if (typeof valor === 'number' && !r.dias[dia]) r.dias[dia] = { total: valor, porCurso: {} };
    removerValor(chave);
  });
  const aulas = carregarAulas();
  const modulos = carregarModulos();
  exLegados.forEach(({ chave, valor }) => {
    /* chave = bass_teacher_ex_tempo_<id>_<Y>_<M>_<D> — id numérico, as
       3 últimas partes são a data */
    const partes = chave.slice('bass_teacher_ex_tempo_'.length).split('_');
    const dia = partes.slice(-3).join('_');
    const exId = Number(partes.slice(0, -3).join('_'));
    if (typeof valor === 'number' && !Number.isNaN(exId)) {
      const ex = (r.exercicios[exId] = r.exercicios[exId] || { total: 0, extra: 0, hoje: 0, diaHoje: '' });
      ex.total += valor;
      if (dia === hoje()) { ex.diaHoje = dia; ex.hoje += valor; }
      const aula = aulas.find(a => (a.blocos || []).some(b => b.id === exId));
      if (aula) {
        ex.aulaId = aula.id;
        const m = aula.moduloId ? modulos.find(x => x.id === aula.moduloId) : null;
        if (m && m.cursoId != null) ex.cursoId = m.cursoId;
      }
    }
    removerValor(chave);
  });
  if (Array.isArray(diasPraticados)) {
    diasPraticados.forEach(d => { if (!r.diasMetaCumprida.includes(d)) r.diasMetaCumprida.push(d); });
  }
  const ultimoDia = lerValor('bass_teacher_ultimo_dia', '');
  if (ultimoDia && !r.ultimoDiaMeta) r.ultimoDiaMeta = ultimoDia;
  const consecutivos = lerValor('bass_teacher_dias_consecutivos', 0);
  if (consecutivos && !r.diasConsecutivos) r.diasConsecutivos = consecutivos;
  /* última prática aproximada a partir do dia legado mais recente (o
     timestamp exato não existia — daqui pra frente acumular() grava o real) */
  if (r.ultimaPraticaMs === null && Object.keys(r.dias).length) {
    const maisRecente = Object.keys(r.dias).sort().pop();
    const [y, m, d] = maisRecente.split('_').map(Number);
    r.ultimaPraticaMs = new Date(y, m - 1, d, 12).getTime();
  }
  ['bass_teacher_dias_praticados', 'bass_teacher_ultimo_dia', 'bass_teacher_dias_consecutivos']
    .forEach(removerValor);
  salvarReg();
}

/* Restaura o painel ao abrir o app; ao fechar a aba, salva o trecho em
   andamento (perda máxima de ~5s pelo intervalo de acúmulo). */
export function inicializarGestorEstudos() {
  migrarRegistroPratica();
  window.addEventListener('beforeunload', pausarSessaoPratica);
  inicializarControlesMeta();
  atualizarPainelEstudos();
}
