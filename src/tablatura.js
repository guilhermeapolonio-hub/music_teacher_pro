/* ================= Gerador de tablatura =================
   rotuloCompasso é usado pelo export em PNG/PDF (ver exportar.js) pra
   rotular a fórmula de compasso da peça — a visão em texto/modal da tab
   em si foi substituída pela chave Tradicional/Moderno da Linha do
   Tempo (ver partitura.js). */

/* Rótulo de compasso da peça inteira: fórmula única (todas as medidas
   iguais) ou "variado" quando há troca no meio (compasso alternado). */
export function rotuloCompasso(medidas) {
  const primeira = medidas[0];
  const unica = medidas.every(m => m.num === primeira.num && m.den === primeira.den);
  return unica ? `${primeira.num}/${primeira.den}` : 'variado';
}

