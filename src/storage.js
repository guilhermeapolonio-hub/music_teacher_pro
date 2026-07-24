/* ================= Storage =================
   Único ponto de acesso à persistência. Hoje usa localStorage; amanhã
   pode virar backend sem tocar no resto do app. Nenhum outro módulo
   deve chamar localStorage diretamente.

   Modelo salvo por aula:
   { id, nome, nivel, metaDiariaMin, metaDiasSemana,
     exercicios: [{ id, name, bpm, sig, tpb, events, anotacao }] } */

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
