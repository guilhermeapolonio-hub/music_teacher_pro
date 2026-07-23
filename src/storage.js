/* ================= Storage =================
   Único ponto de acesso à persistência. Hoje usa localStorage; amanhã
   pode virar backend sem tocar no resto do app. Nenhum outro módulo
   deve chamar localStorage diretamente.

   Modelo salvo por exercício:
   { id, name, bpm, sig, events: [...] } */

const CHAVE_BIBLIOTECA = 'btp_lib';

/* Fallback em memória quando o localStorage não está disponível. */
let memLib = [];

/* Carrega a biblioteca de exercícios salvos. */
export function carregarBiblioteca() {
  try {
    return JSON.parse(localStorage.getItem(CHAVE_BIBLIOTECA) || '[]');
  } catch (e) {
    return memLib;
  }
}

/* Persiste a biblioteca de exercícios. */
export function salvarBiblioteca(lib) {
  memLib = lib;
  try {
    localStorage.setItem(CHAVE_BIBLIOTECA, JSON.stringify(lib));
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
