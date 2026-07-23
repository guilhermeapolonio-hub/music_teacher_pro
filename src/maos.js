/* ================= Fotos das mãos =================
   As fotos das mãos vêm com fundo branco. Aqui fazemos o chroma-key do
   branco → transparente (via canvas, na carga), para a mão ficar com seu
   tom de pele fundido ao fundo dark do app — sem precisar de blend, que
   sobre fundo escuro transformaria a mão numa silhueta. Técnica
   equivalente ao mix-blend-mode citado na especificação, com resultado
   fiel ao mockup. */

/* Remove o fundo claro de uma <img> já carregada e devolve um PNG com
   transparência (feather nas bordas para não deixar halo branco). */
function keyearBranco(img) {
  const w = img.naturalWidth, h = img.naturalHeight;
  if (!w || !h) return;
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  const cx = cv.getContext('2d');
  cx.drawImage(img, 0, 0);
  let dados;
  try { dados = cx.getImageData(0, 0, w, h); }
  catch (e) { return; }   /* canvas "sujo" (cross-origin): mantém a foto original */
  const d = dados.data;
  for (let i = 0; i < d.length; i += 4) {
    /* quanto mais claro o pixel (min dos canais), mais transparente:
       fundo branco (min alto) some; pele (min baixo, pelo azul) fica. */
    const min = Math.min(d[i], d[i + 1], d[i + 2]);
    if (min >= 244) d[i + 3] = 0;
    else if (min >= 224) d[i + 3] = Math.round((244 - min) / 20 * 255);
  }
  cx.putImageData(dados, 0, 0);
  img.src = cv.toDataURL('image/png');
}

/* Processa todas as fotos das mãos (chamado na inicialização). */
export function prepararFotosMaos() {
  document.querySelectorAll('.hand-img').forEach(img => {
    if (img.dataset.keyed) return;
    const fazer = () => { img.dataset.keyed = '1'; keyearBranco(img); };
    if (img.complete && img.naturalWidth) fazer();
    else img.addEventListener('load', fazer, { once: true });
  });
}
