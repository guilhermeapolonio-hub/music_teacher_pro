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
