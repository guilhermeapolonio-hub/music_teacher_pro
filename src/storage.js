/* ================= Storage =================
   Único ponto de acesso à persistência. Hoje usa localStorage; amanhã
   pode virar backend sem tocar no resto do app. Nenhum outro módulo
   deve chamar localStorage diretamente.

   Hierarquia: Curso > Módulo > Aula > Bloco. Modelo salvo por aula:
   { id, nome, nivel, metaDiariaMin, metaDiasSemana, moduloId,
     blocos: [ { id, tipo:'video', nome, videoUrl } |
               { id, tipo:'texto', nome, conteudo } |
               { id, tipo:'exercicio', name, bpm, sig, tpb, events,
                 tonalidade, pct } ] }
   pct (só bloco exercicio): percentual INTEIRO do tempo de prática da
   aula reservado ao exercício — a soma dos exercícios de uma aula fecha
   sempre em 100 (ver redistribuirPctIgual/definirPctExercicio em
   biblioteca.js).
   Exercício não carrega mais videoUrl/anotacao próprios (vídeo e dicas
   são blocos independentes da aula — migração em biblioteca.js, ver
   migrarMetadadosDosExercicios; avulsos legados podem ainda tê-los,
   dormentes). tonalidade é auto-derivada do painel Harmonia no
   salvamento, não editada à mão.
   Cada bloco é um dos 3 tipos (vídeo/texto/exercício), na ordem em que
   aparecem no array — sem campo "ordem" próprio, é só a ordem do
   array (mesma régua de reordenação por índice de sempre). moduloId
   referencia um Módulo (ver carregarModulos abaixo) — null/ausente =
   aula fora de qualquer módulo ("Sem módulo" na sidebar). Módulo
   referencia um Curso por cursoId (ver carregarCursos abaixo), mesma
   regra. Dados salvos antes desta hierarquia existir (sem cursoId/
   moduloId), ou antes do modelo de blocos existir (aula.videoUrl/
   dicasGerais/exercicios direto na aula, sem blocos), são migrados
   automaticamente ao abrir o app — ver migrateLegacyData() em
   biblioteca.js.

   Exercícios AVULSOS (ver CHAVE_EXERCICIOS_AVULSOS abaixo): mesmo shape
   de bloco `{id,tipo:'exercicio',...}` de dentro de aula.blocos, mas num
   array flat próprio — sem wrapper de aula, já que não pertencem a
   nenhuma. Salvos pelo Estúdio quando aberto sem vínculo (ver
   salvarExercicioAvulso/abrirExercicioAvulso em biblioteca.js). */

const CHAVE_AULAS = 'btp_aulas';

/* Fallback em memória quando o localStorage não está disponível. */
let memAulas = [];

/* Carrega todas as aulas salvas. */
export function carregarAulas() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_AULAS) || '[]');
  } catch (e) {
    return memAulas;
  }
}

/* Persiste todas as aulas. */
export function salvarAulas(aulas) {
  memAulas = aulas;
  try {
    localStorage.setItem(CHAVE_AULAS, JSON.stringify(aulas));
  } catch (e) { /* silencioso: mantém apenas em memória */ }
}

/* ---- Exercícios avulsos (Estúdio autônomo, sem curso/módulo/aula) ---- */
const CHAVE_EXERCICIOS_AVULSOS = 'btp_exercicios_avulsos';
let memExerciciosAvulsos = [];

export function carregarExerciciosAvulsos() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_EXERCICIOS_AVULSOS) || '[]');
  } catch (e) {
    return memExerciciosAvulsos;
  }
}

export function salvarExerciciosAvulsos(exercicios) {
  memExerciciosAvulsos = exercicios;
  try {
    localStorage.setItem(CHAVE_EXERCICIOS_AVULSOS, JSON.stringify(exercicios));
  } catch (e) { /* silencioso: mantém apenas em memória */ }
}

/* ---- Módulos ----
   Agrupamento de Aulas na sidebar. { id, nome, cursoId, textoExplicativo,
   videoUrl } — a ligação com aulas é sempre por aula.moduloId; a ligação
   com o Curso pai é por modulo.cursoId (null/ausente = "Sem curso"). */
const CHAVE_MODULOS = 'btp_modulos';
let memModulos = [];

export function carregarModulos() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_MODULOS) || '[]');
  } catch (e) {
    return memModulos;
  }
}

export function salvarModulos(modulos) {
  memModulos = modulos;
  try {
    localStorage.setItem(CHAVE_MODULOS, JSON.stringify(modulos));
  } catch (e) { /* silencioso: mantém apenas em memória */ }
}

/* ---- Cursos ----
   Nível 0 da hierarquia (Curso > Módulo > Aula > Exercício/Vídeo).
   { id, nome, status: 'rascunho' | 'publicado', textoExplicativo,
   videoUrl } — status controla a Regra de Visibilidade: o Modo Aluno só
   lista cursos publicados (ver renderAlunoAulas em biblioteca.js).
   textoExplicativo/videoUrl são o último fallback da cascata de
   vídeo/texto do Modo Aluno (ver nivelAtivoEfetivo em biblioteca.js) —
   só aparecem se Módulo/Aula/Exercício não tiverem os próprios. Módulo
   se liga a um curso por modulo.cursoId (mesmo padrão de aula.moduloId);
   módulo sem cursoId cai no grupo "Sem curso", sempre visível (não é
   gate de publicação — só cursos DE VERDADE ficam escondidos em
   rascunho). */
const CHAVE_CURSOS = 'btp_cursos';
let memCursos = [];

export function carregarCursos() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_CURSOS) || '[]');
  } catch (e) {
    return memCursos;
  }
}

export function salvarCursos(cursos) {
  memCursos = cursos;
  try {
    localStorage.setItem(CHAVE_CURSOS, JSON.stringify(cursos));
  } catch (e) { /* silencioso: mantém apenas em memória */ }
}

/* ---- Registro de prática (documento único por aluno) ----
   Fonte única do tempo praticado — alimenta o painel de Desempenho do
   Aluno hoje e o futuro painel do professor (atividade recente, ritmo
   semanal, avanço por aula, histórico diário multi-período, tempo
   real × extra, filtro por curso). Um documento JSON por aluno (hoje
   só o perfil local implícito; com contas/backend vira um doc por
   aluno — o swap acontece inteiro aqui). Forma:
   { versao, ultimaPraticaMs, ultimoDiaMeta, diasConsecutivos,
     diasMetaCumprida: ['YYYY_MM_DD'],
     dias: { 'YYYY_MM_DD': { total: seg, porCurso: { cursoId: seg } } },
     exercicios: { blocoId: { total, extra, hoje, diaHoje, aulaId, cursoId } } }
   Granularidade diária preservada (dias) sem explosão: por-exercício só
   guarda acumulados + o contador do dia corrente (hoje/diaHoje,
   auto-resetável) — nunca exercício×dia. `extra` = tempo além da meta
   diária do exercício NO MOMENTO da gravação (compara com `hoje`, que
   reseta por dia — nunca com total). Único escritor: acumular() em
   gestorEstudos.js, só com playback ativo (honestidade do dado). */
const CHAVE_REGISTRO_PRATICA = 'btp_registro_pratica';
let memRegistroPratica = null;

function registroPadrao() {
  return { versao: 1, ultimaPraticaMs: null, ultimoDiaMeta: '', diasConsecutivos: 0,
    diasMetaCumprida: [], dias: {}, exercicios: {} };
}

export function carregarRegistroPratica() {
  try {
    const v = localStorage.getItem(CHAVE_REGISTRO_PRATICA);
    if (v !== null) return JSON.parse(v);
  } catch (e) { if (memRegistroPratica) return memRegistroPratica; }
  return memRegistroPratica || registroPadrao();
}

export function salvarRegistroPratica(registro) {
  memRegistroPratica = registro;
  try { localStorage.setItem(CHAVE_REGISTRO_PRATICA, JSON.stringify(registro)); } catch (e) {}
}

/* Remove um valor persistido — usado pela migração das chaves legadas
   de prática (ver migrarRegistroPratica em gestorEstudos.js). */
export function removerValor(chave) {
  delete memValores[chave];
  try { localStorage.removeItem(chave); } catch (e) {}
}

/* Como lerValoresComPrefixo, mas devolvendo TAMBÉM as chaves — a
   migração do registro de prática precisa da data/id embutidos nelas. */
export function lerEntradasComPrefixo(prefixo) {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const chave = localStorage.key(i);
      if (chave && chave.indexOf(prefixo) === 0) {
        try { out.push({ chave, valor: JSON.parse(localStorage.getItem(chave)) }); } catch (e) { /* ignora entrada corrompida */ }
      }
    }
  } catch (e) { /* localStorage indisponível */ }
  return out;
}

/* ---- Valores avulsos (gestor de estudos etc.) ----
   Mesmo contrato: localStorage com fallback em memória. */
let memValores = {};

/* Lê um valor persistido (JSON), com padrão. */
export function lerValor(chave, padrao) {
  try {
    const v = localStorage.getItem(chave);
    if (v !== null) return JSON.parse(v);
  } catch (e) { /* cai no fallback */ }
  return chave in memValores ? memValores[chave] : padrao;
}

/* Grava um valor persistido (JSON). */
export function gravarValor(chave, valor) {
  memValores[chave] = valor;
  try { localStorage.setItem(chave, JSON.stringify(valor)); } catch (e) {}
}

/* Lê todos os valores cujas chaves começam com um prefixo (ex.: somar o
   histórico inteiro de tempo praticado por dia, sem manter um total à
   parte que poderia dessincronizar dos dias individuais). */
export function lerValoresComPrefixo(prefixo) {
  const out = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const chave = localStorage.key(i);
      if (chave && chave.indexOf(prefixo) === 0) {
        try { out.push(JSON.parse(localStorage.getItem(chave))); } catch (e) { /* ignora entrada corrompida */ }
      }
    }
  } catch (e) { /* localStorage indisponível: sem fallback em memória p/ este caso raro de varredura */ }
  return out;
}
