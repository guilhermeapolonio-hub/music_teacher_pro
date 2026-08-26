/* ================= Exportação: Exercício / Aula em PDF e PNG =================
   Documento profissional (fundo branco, texto preto — nunca a paleta
   neon do resto do app) com a MESMA pauta+tab da visualização
   Tradicional, mas os dois formatos NÃO usam mais a mesma função de
   montagem da pauta — ver "PDF" e "PNG" abaixo. Ambas nascem do mesmo
   núcleo de desenho (desenharSistemaInterno, privada em partitura.js),
   nunca uma segunda implementação a manter sincronizada.

   PDF: abre uma aba de impressão com este documento e dispara
   window.print() — o professor escolhe "Salvar como PDF" no próprio
   diálogo do navegador. Página A4 PAISAGEM (ver @page em CSS_EXPORT) —
   usa construirSvgPartituraPaginada (partitura.js): PAGINA a pauta em
   vários sistemas (linhas) de largura fixa, cada um cabendo em
   LARGURA_PAUTA_EXPORT (largura útil real da A4 paisagem) no mesmo
   tamanho de fonte/nota de sempre, em vez de desenhar tudo numa linha
   só e deixar o container da página comprimir a fonte pra caber (bug
   corrigido por essa função — exercícios longos ficavam ilegíveis,
   comprimidos numa linha só). Só o PDF precisa disso: é a ÚNICA forma
   de ter paginação de verdade respeitando page-break-inside (uma
   imagem única embutida, como o PNG faz, nunca teria mais de uma
   página de qualquer forma). Cada exercício (dica + pauta, ver
   documentoExercicio/blocoExercicioHtml) fica dentro de um único
   .ex-export com page-break-inside:avoid: nasce sempre com a pauta
   logo abaixo da dica, e se não couber inteiro no que resta da página
   atual, pula pra próxima página inteiro — nunca partido ao meio. Sem
   guia de digitação (removido do PDF — só o PNG ainda mostra, ver
   blocoGuiaDigitacaoSvg mais abaixo).

   PNG: desenhado como SVG puro (ver svgDocExercicio/svgDocAula mais
   abaixo) e rasterizado num canvas — sem dependências externas (a
   única exceção é o QR Code do rodapé, gerado 100% local pela lib
   "qrcode", sem chamada de rede) e sem <foreignObject> (que mancha o
   canvas em praticamente todo navegador assim que tem HTML dentro,
   mesmo sem nenhuma referência externa — ver comentário mais abaixo).
   Usa construirSvgPartitura (NÃO a versão paginada) de propósito — o
   PNG é sempre 1 imagem única (não tem conceito de "página" pra
   paginar de verdade como o PDF), e esse formato já funcionava bem
   antes da correção de legibilidade acima — mudar seu comportamento
   não fazia parte do escopo daquela correção. */

import QRCode from 'qrcode';
import avatarUrl from './assets/avatar.png';
import { estado, tabStringOrder } from './estado.js';
import { STRINGS } from './modelo.js';
import { INSTRUMENTS } from './instrumentos.js';
import { getMedidasDoExercicio, totalTicksDoExercicio } from './linhaDoTempo.js';
import { rotuloCompasso } from './tablatura.js';
import { construirSvgPartitura, construirSvgPartituraPaginada } from './partitura.js';
import { blocosExercicioDaAula, blocoVideoDaAula, blocoTextoDaAula } from './biblioteca.js';
import { carregarCursos, carregarModulos, carregarAulas, carregarExerciciosAvulsos } from './storage.js';

const esc = s => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
/* Largura lógica (px) do documento IMPRESSO (PDF) — área útil real de
   uma A4 PAISAGEM com margem de 14mm (ver @page em CSS_EXPORT):
   297mm - 2×14mm = 269mm de largura útil, convertido a 96dpi
   (269/25.4×96 ≈ 1016px), com uma pequena folga de segurança contra
   arredondamento. Paisagem de propósito (era retrato/780px): dá ~40%
   mais largura útil por sistema de pauta+tab, o que reduz bastante
   quantos sistemas um exercício precisa — menos quebras de linha,
   texto sempre no mesmo tamanho legível de sempre (nunca comprime
   fonte pra caber). SÓ do PDF — o PNG não tem "página"/orientação,
   usa LARGURA_DOC_PNG (valor antigo, INTOCADO) mais abaixo, mesmo
   motivo de sempre: mudança de PDF não deve vazar pro PNG (ver
   comentário do topo do arquivo). */
const LARGURA_DOC = 1010;
/* Largura MÁXIMA de um sistema (1 linha) de pauta+tab na exportação em
   PDF (só ela pagina — ver comentário do topo do arquivo; o PNG usa
   construirSvgPartitura direto, sem esse limite). LARGURA_DOC menos o
   padding do documento dos dois lados (.doc-raiz tem padding:28px, ver
   CSS_EXPORT abaixo). Exercícios que não cabem numa linha só nessa
   largura, no ppt padrão (mesmo da visão ao vivo), quebram em vários
   sistemas empilhados — ver construirSvgPartituraPaginada
   em partitura.js — em vez de comprimir a fonte pra caber tudo numa
   linha só (bug corrigido por esta mudança). */
const LARGURA_PAUTA_EXPORT = LARGURA_DOC - 56;
/* Largura mínima (px) do documento PNG — valor antigo (era LARGURA_DOC
   antes da mudança pra paisagem no PDF), preservado à parte pra essa
   mudança de orientação/largura do PDF não afetar o PNG (que não pagina
   nem tem conceito de orientação — ver svgDocExercicio/svgDocAula). */
const LARGURA_DOC_PNG = 780;

/* Rótulo textual do instrumento ATIVO pro cabeçalho da apostila (era a
   constante fixa "Baixo Elétrico · 4 cordas" de quando só havia baixo —
   derivado agora do registro central + STRINGS ao vivo, mesmo contexto
   de instrumento em que Gestor/Prática já filtram cursos/exercícios). */
const rotuloInstrumento = () =>
  `${(INSTRUMENTS[estado.instrumentoAtivo] || INSTRUMENTS.baixo).label} · ${STRINGS.length} cordas`;

/* CSS do documento — sempre embutido inline (nunca um <link> externo),
   pra funcionar tanto na aba de impressão quanto na captura via
   SVG<foreignObject> (que não carrega folhas de estilo externas).
   .doc-raiz é o nó de topo nos dois casos (o <body> na impressão, uma
   <div> XHTML dentro do foreignObject no PNG) — mesmas regras, mesmo
   resultado visual. */
const CSS_EXPORT = `
  *{box-sizing:border-box;}
  .doc-raiz{margin:0; padding:28px; background:#ffffff; color:#111111;
    font-family:Georgia,'Times New Roman',serif;}
  .doc-cabecalho{display:flex; align-items:flex-start; justify-content:space-between; gap:18px;
    border-bottom:2px solid #111111; padding-bottom:12px; margin-bottom:16px;}
  .doc-cabecalho-esq{flex:1; min-width:0;}
  .doc-marca{font-size:12px; letter-spacing:1.5px; text-transform:uppercase; margin-bottom:6px;}
  .doc-marca .marca-pro{color:#7c3aed; font-weight:800;}
  .doc-marca .marca-music{color:#555555; font-weight:700;}
  .doc-titulo{font-size:22px; font-weight:700; margin:0 0 6px;}
  .doc-meta{display:flex; flex-wrap:wrap; gap:4px 18px; font-size:12px; color:#333333;}
  .doc-meta b{color:#111111;}
  .doc-avatar-wrap{width:54px; height:54px; border-radius:50%; flex-shrink:0; padding:3px;
    background:linear-gradient(135deg,#7c3aed,#39ff14);}
  .doc-avatar-img{width:100%; height:100%; border-radius:50%; object-fit:cover; display:block; background:#ffffff;}
  .doc-linha-assinatura{display:flex; gap:32px; margin-top:12px; font-size:12px; color:#333333;}
  .doc-linha-assinatura span{border-bottom:1px solid #999999; padding-bottom:3px; min-width:220px; display:inline-block;}
  .doc-dicas-gerais{background:#f4f4f0; border-left:4px solid #111111; padding:10px 14px; margin-bottom:18px; font-size:12.5px; line-height:1.5;}
  .doc-dicas-gerais b{display:block; font-size:10px; text-transform:uppercase; letter-spacing:.6px; margin-bottom:4px; color:#444444;}
  .ex-export{page-break-inside:avoid; break-inside:avoid; margin-bottom:26px; padding-bottom:10px; border-bottom:1px solid #dddddd;}
  .ex-export:last-child{border-bottom:none;}
  .ex-cabecalho{margin-bottom:4px;}
  .ex-titulo{font-size:15px; font-weight:700; margin:0 0 2px;}
  .ex-meta{font-size:11px; color:#444444;}
  .ex-dica{font-size:11.5px; color:#333333; font-style:italic; margin:4px 0 8px;}
  .ex-pauta{overflow:hidden;}
  .doc-rodape{margin-top:20px; padding-top:10px; border-top:1px solid #dddddd;
    display:flex; align-items:center; justify-content:space-between; gap:12px; font-size:10px; color:#888888;}
  .doc-qr{width:54px; height:54px; flex-shrink:0;}
  .doc-secao-modulo{page-break-before:always; break-before:page; margin-bottom:18px;}
  .doc-secao-modulo:first-of-type{page-break-before:avoid; break-before:avoid;}
  .doc-titulo-modulo{font-size:18px; font-weight:700; margin:0 0 8px; padding-bottom:6px; border-bottom:1px solid #999999;}
  .doc-subsecao{margin-bottom:20px;}
  .doc-subtitulo{font-size:14px; font-weight:700; margin:0 0 6px; color:#222222;}
  .doc-dicas-mini{margin-bottom:10px; font-size:11.5px;}
  .doc-vazio{font-size:11.5px; color:#888888; font-style:italic; margin-bottom:12px;}
  @page{size:A4 landscape; margin:14mm;}
`;

/* QR Code 100% local (lib "qrcode", sem chamada de rede) apontando pro
   vídeo do item — null se o item não tiver vídeo cadastrado (nunca
   gera um QR pra lugar nenhum). Nunca deixa uma falha de geração
   derrubar a exportação inteira: sem QR em caso de erro, documento
   segue sem essa parte do rodapé. */
async function gerarQrDataUrl(url) {
  const limpa = (url || '').trim();
  if (!limpa) return null;
  try {
    return await QRCode.toDataURL(limpa, { margin: 1, width: 160, color: { dark: '#111111', light: '#ffffffff' } });
  } catch (e) {
    console.error('Falha ao gerar QR Code da exportação', e);
    return null;
  }
}

/* Cabeçalho compartilhado por qualquer nível exportado (Exercício/Aula/
   Módulo/Curso) — logo "MUSIC TEACHER PRO" (PRO em roxo), avatar em
   corte circular com borda em gradiente neon (roxo/verde), título e
   meta-informações livres (BPM/Nível/Instrumento variam por nível, ver
   cada chamador). */
function blocoCabecalhoHtml(titulo, metaItens) {
  return `<div class="doc-cabecalho">
    <div class="doc-cabecalho-esq">
      <div class="doc-marca"><span class="marca-music">MUSIC TEACHER</span> <span class="marca-pro">PRO</span></div>
      <h1 class="doc-titulo">${esc(titulo)}</h1>
      <div class="doc-meta">${metaItens.map(([rotulo, valor]) => `<span><b>${esc(rotulo)}:</b> ${esc(valor)}</span>`).join('')}</div>
    </div>
    <div class="doc-avatar-wrap"><img class="doc-avatar-img" src="${avatarUrl}" alt=""></div>
  </div>`;
}

/* Rodapé compartilhado — "Gerado por Music Teacher Pro App" + QR Code
   dinâmico pro vídeo do item (se houver, ver gerarQrDataUrl). */
function blocoRodapeHtml(qrDataUrl) {
  return `<div class="doc-rodape">
    <span>Gerado por Music Teacher Pro App · ${new Date().toLocaleDateString('pt-BR')}</span>
    ${qrDataUrl ? `<img class="doc-qr" src="${qrDataUrl}" alt="QR Code do vídeo">` : ''}
  </div>`;
}

/* "BPM · Compasso X/Y · Tom: Z" — Z só aparece se preenchido. */
function metaExercicio(ex, medidas) {
  const partes = [`${ex.bpm || 80} BPM`, `Compasso ${rotuloCompasso(medidas)}`];
  if (ex.tonalidade) partes.push(`Tom: ${esc(ex.tonalidade)}`);
  return partes.join(' · ');
}

/* Bloco de UM exercício dentro do documento (usado direto na Aula
   Completa; o Exercício Individual monta seu próprio cabeçalho maior,
   ver documentoExercicio abaixo, e só reaproveita a pauta+tab). */
function blocoExercicioHtml(ex, numero, total) {
  const medidas = getMedidasDoExercicio(ex);
  const T = totalTicksDoExercicio(ex);
  const order = tabStringOrder();
  const { svg } = construirSvgPartituraPaginada(ex.events, medidas, T, order, LARGURA_PAUTA_EXPORT, undefined, 'ambas', ex.repeticoes || null);
  const titulo = total > 1 ? `${numero}. ${esc(ex.name)}` : esc(ex.name);
  return `<section class="ex-export">
    <div class="ex-cabecalho">
      <div class="ex-titulo">${titulo}</div>
      <div class="ex-meta">${metaExercicio(ex, medidas)}</div>
      ${ex.anotacao ? `<div class="ex-dica">💡 ${esc(ex.anotacao)}</div>` : ''}
    </div>
    <div class="ex-pauta">${svg}</div>
  </section>`;
}

/* ---- Exportação cirúrgica de UM exercício ----
   partes ('ambas'|'pauta'|'tab', tokens de geometria() em partitura.js):
   o Gestor exporta pauta+tab completas (default, comportamento de
   sempre); a Prática passa a visão ativa do aluno (ver
   exportarExercicioPraticaPDF abaixo). */
async function documentoExercicio(ex, aulaNome, partes = 'ambas') {
  const medidas = getMedidasDoExercicio(ex);
  const T = totalTicksDoExercicio(ex);
  const order = tabStringOrder();
  const { svg } = construirSvgPartituraPaginada(ex.events, medidas, T, order, LARGURA_PAUTA_EXPORT, undefined, partes, ex.repeticoes || null);
  const qr = await gerarQrDataUrl(ex.videoUrl);
  const meta = [
    ['Aula', aulaNome || 'Exercício avulso'],
    ['BPM', ex.bpm || 80],
    ['Compasso', rotuloCompasso(medidas)],
    ['Instrumento', rotuloInstrumento()]
  ];
  if (ex.tonalidade) meta.push(['Tonalidade', ex.tonalidade]);
  /* Dica + pauta no MESMO .ex-export (page-break-inside:avoid) — igual
     ao padrão que blocoExercicioHtml já usa na exportação de Aula (que
     já ficava certa): garante que a pauta nasce imediatamente abaixo
     da dica (nunca com uma quebra de página entre as duas) e que, se o
     bloco inteiro não couber no que resta da página atual, ele inteiro
     — nunca só um pedaço — pula pra próxima. */
  return `
    ${blocoCabecalhoHtml(ex.name, meta)}
    <section class="ex-export">
      ${ex.anotacao ? `<div class="doc-dicas-gerais"><b>Dica do professor</b>${esc(ex.anotacao)}</div>` : ''}
      <div class="ex-pauta">${svg}</div>
    </section>
    ${blocoRodapeHtml(qr)}`;
}

/* ---- Exportação da aula inteira: cabeçalho + dicas gerais + todos os
   exercícios empilhados, cada um com page-break-inside:avoid. ---- */
async function documentoAula(aula) {
  const exs = blocosExercicioDaAula(aula);
  const corpo = exs.map((ex, i) => blocoExercicioHtml(ex, i + 1, exs.length)).join('');
  const videoUrl = (blocoVideoDaAula(aula) || {}).videoUrl || '';
  const dicasGerais = (blocoTextoDaAula(aula) || {}).conteudo || '';
  const qr = await gerarQrDataUrl(videoUrl);
  const meta = [
    ['Data', new Date().toLocaleDateString('pt-BR')],
    ['Exercícios', exs.length],
    ['Instrumento', rotuloInstrumento()]
  ];
  if (aula.nivel) meta.push(['Nível', aula.nivel]);
  return `
    ${blocoCabecalhoHtml(aula.nome, meta)}
    <div class="doc-linha-assinatura"><span>Professor</span><span>Aluno</span></div>
    ${dicasGerais ? `<div class="doc-dicas-gerais"><b>Orientações gerais da aula</b>${esc(dicasGerais)}</div>` : ''}
    ${corpo}
    ${blocoRodapeHtml(qr)}`;
}

/* Bloco de UMA aula dentro de um documento de Módulo ou Curso — mesmos
   exercícios empilhados de blocoExercicioHtml, com um subtítulo próprio
   e as dicas gerais da aula (se houver). */
function blocoAulaAgregada(aula) {
  const exs = blocosExercicioDaAula(aula);
  const corpo = exs.map((ex, i) => blocoExercicioHtml(ex, i + 1, exs.length)).join('');
  const dicasGerais = (blocoTextoDaAula(aula) || {}).conteudo || '';
  return `<div class="doc-subsecao">
    <h2 class="doc-subtitulo">📄 ${esc(aula.nome)}</h2>
    ${dicasGerais ? `<div class="doc-dicas-gerais doc-dicas-mini"><b>Orientações da aula</b>${esc(dicasGerais)}</div>` : ''}
    ${corpo || '<div class="doc-vazio">Nenhum exercício cadastrado nesta aula.</div>'}
  </div>`;
}

/* ---- Exportação de um Módulo inteiro: cabeçalho + todas as aulas do
   módulo, cada uma com seus exercícios empilhados. textoExplicativo/
   videoUrl só existem em módulos salvos antes do formulário virar
   "nome apenas" — segue funcionando pra dados antigos, undefined em
   módulos novos (gerarQrDataUrl/o ternário abaixo já degradam bem). ---- */
async function documentoModulo(modulo, aulas) {
  const qr = await gerarQrDataUrl(modulo.videoUrl);
  const totalExs = aulas.reduce((n, a) => n + blocosExercicioDaAula(a).length, 0);
  const meta = [['Aulas', aulas.length], ['Exercícios', totalExs], ['Instrumento', rotuloInstrumento()]];
  return `
    ${blocoCabecalhoHtml(modulo.nome, meta)}
    ${modulo.textoExplicativo ? `<div class="doc-dicas-gerais"><b>Texto explicativo do módulo</b>${esc(modulo.textoExplicativo)}</div>` : ''}
    ${aulas.length ? aulas.map(blocoAulaAgregada).join('') : '<div class="doc-vazio">Nenhuma aula neste módulo ainda.</div>'}
    ${blocoRodapeHtml(qr)}`;
}

/* Bloco de UM módulo dentro de um documento de Curso — começa em página
   nova (ver .doc-secao-modulo/page-break-before), contém as aulas dele
   (blocoAulaAgregada) por dentro. */
function blocoModuloAgregado(modulo, aulas) {
  return `<div class="doc-secao-modulo">
    <h2 class="doc-titulo-modulo">📁 ${esc(modulo.nome)}</h2>
    ${modulo.textoExplicativo ? `<div class="doc-dicas-gerais doc-dicas-mini"><b>Texto do módulo</b>${esc(modulo.textoExplicativo)}</div>` : ''}
    ${aulas.length ? aulas.map(blocoAulaAgregada).join('') : '<div class="doc-vazio">Nenhuma aula neste módulo ainda.</div>'}
  </div>`;
}

/* ---- Exportação de um Curso inteiro: cabeçalho + texto explicativo +
   todos os módulos do curso (cada um em página nova), cada um com suas
   aulas e exercícios. modulosComAulas: [{ modulo, aulas }]. ---- */
async function documentoCurso(curso, modulosComAulas) {
  const qr = await gerarQrDataUrl(curso.videoUrl);
  const totalAulas = modulosComAulas.reduce((n, m) => n + m.aulas.length, 0);
  const totalExs = modulosComAulas.reduce((n, m) => n + m.aulas.reduce((n2, a) => n2 + blocosExercicioDaAula(a).length, 0), 0);
  const meta = [
    ['Módulos', modulosComAulas.length], ['Aulas', totalAulas],
    ['Exercícios', totalExs], ['Instrumento', rotuloInstrumento()]
  ];
  return `
    ${blocoCabecalhoHtml(curso.nome, meta)}
    ${curso.textoExplicativo ? `<div class="doc-dicas-gerais"><b>Sobre o curso</b>${esc(curso.textoExplicativo)}</div>` : ''}
    ${modulosComAulas.length ? modulosComAulas.map(m => blocoModuloAgregado(m.modulo, m.aulas)).join('') : '<div class="doc-vazio">Nenhum módulo neste curso ainda.</div>'}
    ${blocoRodapeHtml(qr)}`;
}

/* Exercício salvo por id — aula normal (aulaId != null) ou avulso
   (aulaId null/undefined, ver salvarExercicioAvulso em biblioteca.js).
   Compartilhado pelas exportações "por nível" (ver controles.js). */
function resolverExercicioSalvo(aulaId, exId) {
  if (aulaId != null) {
    const aula = carregarAulas().find(a => a.id === aulaId);
    const ex = aula && blocosExercicioDaAula(aula).find(x => x.id === exId);
    return ex ? { ex, aulaNome: aula.nome } : null;
  }
  const avulso = carregarExerciciosAvulsos().find(x => x.id === exId);
  return avulso ? { ex: avulso, aulaNome: null } : null;
}

/* ---- Nome de arquivo / download ---- */
function nomeArquivo(base, ext) {
  const bruto = (base || 'documento').toLowerCase().normalize('NFD');
  let out = '';
  for (const ch of bruto) {
    const c = ch.codePointAt(0);
    if (c >= 0x300 && c <= 0x36f) continue;   /* pula acentos combinantes */
    out += /[a-z0-9]/.test(ch) ? ch : '-';
  }
  out = out.replace(/-+/g, '-').replace(/^-|-$/g, '') || 'documento';
  return `music-teacher-${out}.${ext}`;
}

function baixarBlob(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const documentoCompleto = (corpoHtml, titulo) =>
  `<!doctype html><html lang="pt-BR"><head><meta charset="UTF-8"><title>${esc(titulo)}</title>
  <style>${CSS_EXPORT}</style></head><body class="doc-raiz">${corpoHtml}</body></html>`;

/* ---- PDF: aba de impressão ---- */
async function imprimir(corpoHtml, titulo) {
  const janela = window.open('', '_blank');
  if (!janela) { alert('Não foi possível abrir a janela de impressão — verifique o bloqueador de pop-ups do navegador.'); return; }
  janela.document.open();
  janela.document.write(documentoCompleto(corpoHtml, titulo));
  janela.document.close();
  if (janela.document.fonts && janela.document.fonts.ready) await janela.document.fonts.ready;
  janela.focus();
  janela.print();
}

/* ---- PNG: SVG puro (NUNCA <foreignObject> com HTML dentro) ----
   <foreignObject> com HTML embutido "mancha" (taint) o canvas em
   praticamente todo navegador — mesmo sem nenhuma referência externa,
   o simples fato de conter HTML faz o canvas.toBlob()/toDataURL()
   recusar a exportar por segurança. Uma <svg> pura (só <text>/<rect>/
   <path>/<image href="data:...">, sem HTML embutido) nunca mancha o
   canvas — o avatar e o QR entram como <image> com uma URL/data-URI,
   nunca via foreignObject. O texto (dica/orientações) é quebrado em
   linhas manualmente via medição de canvas 2D, já que <text> de SVG
   não quebra linha sozinho. */

const FONTE_SVG = "Georgia, 'Times New Roman', serif";

/* Quebra um texto em linhas que caibam em larguraMax, medindo com a
   MESMA fonte que será usada no <text> real (canvas 2D mede igual ao
   que o navegador vai desenhar, é a técnica padrão pra isso). */
function quebrarLinhas(texto, larguraMax, fonteCss) {
  const ctx = document.createElement('canvas').getContext('2d');
  ctx.font = fonteCss;
  const palavras = String(texto).split(/\s+/).filter(Boolean);
  const linhas = [];
  let atual = '';
  palavras.forEach(p => {
    const teste = atual ? atual + ' ' + p : p;
    if (atual && ctx.measureText(teste).width > larguraMax) { linhas.push(atual); atual = p; }
    else atual = teste;
  });
  if (atual) linhas.push(atual);
  return linhas;
}

/* Bloco de dica/observação com fundo destacado (mesmo visual de
   .doc-dicas-gerais/.ex-dica da versão impressa) — devolve o markup SVG
   e a altura ocupada, pra quem chama continuar empilhando depois dele. */
function blocoDicaSvg(x, y, largura, rotulo, texto, corpoSvg) {
  corpoSvg = corpoSvg || [];
  const linhas = quebrarLinhas(texto, largura - 28, '12px ' + FONTE_SVG);
  const topoTexto = rotulo ? 32 : 20;
  const altura = topoTexto + linhas.length * 16 + 10;
  corpoSvg.push(`<rect x="${x}" y="${y}" width="${largura}" height="${altura}" fill="#f4f4f0"/>`);
  corpoSvg.push(`<rect x="${x}" y="${y}" width="4" height="${altura}" fill="#111111"/>`);
  if (rotulo) corpoSvg.push(`<text x="${x + 14}" y="${y + 16}" font-size="9" letter-spacing=".5" fill="#444444" font-family="${FONTE_SVG}">${esc(rotulo)}</text>`);
  linhas.forEach((l, i) => corpoSvg.push(`<text x="${x + 14}" y="${y + topoTexto + i * 16}" font-size="12" fill="#333333" font-family="${FONTE_SVG}">${esc(l)}</text>`));
  return altura;
}

/* Cabeçalho SVG compartilhado (equivalente de blocoCabecalhoHtml) —
   avatar em círculo com borda em gradiente via <defs>/<linearGradient>,
   nome/PRO em roxo, meta-informações numa linha. Devolve a altura
   ocupada; empurra os itens de metaItens para dentro de corpoSvg. */
function blocoCabecalhoSvg(x, y, W, titulo, metaItens, corpoSvg) {
  const raio = 27, cx = W - 20 - raio, cy = y + raio;
  corpoSvg.push(`<defs><linearGradient id="gradAvatar" x1="0" y1="0" x2="1" y2="1">
    <stop offset="0%" stop-color="#7c3aed"/><stop offset="100%" stop-color="#39ff14"/></linearGradient>
    <clipPath id="clipAvatar"><circle cx="${cx}" cy="${cy}" r="${raio - 3}"/></clipPath></defs>`);
  corpoSvg.push(`<circle cx="${cx}" cy="${cy}" r="${raio}" fill="url(#gradAvatar)"/>`);
  corpoSvg.push(`<image href="${avatarUrl}" x="${cx - (raio - 3)}" y="${cy - (raio - 3)}" width="${(raio - 3) * 2}" height="${(raio - 3) * 2}" clip-path="url(#clipAvatar)" preserveAspectRatio="xMidYMid slice"/>`);

  let ty = y + 12;
  corpoSvg.push(`<text x="${x}" y="${ty}" font-size="10" letter-spacing="1.5" fill="#555555" font-family="${FONTE_SVG}">MUSIC TEACHER <tspan fill="#7c3aed" font-weight="700">PRO</tspan></text>`);
  ty += 24;
  corpoSvg.push(`<text x="${x}" y="${ty}" font-size="20" font-weight="700" fill="#111111" font-family="${FONTE_SVG}">${esc(titulo)}</text>`);
  ty += 20;
  const metaTexto = metaItens.map(([r, v]) => `${r}: ${v}`).join('   ·   ');
  corpoSvg.push(`<text x="${x}" y="${ty}" font-size="11.5" fill="#333333" font-family="${FONTE_SVG}">${esc(metaTexto)}</text>`);
  ty += 12;
  const alturaHeader = Math.max(ty - y, raio * 2 + 4);
  const linhaY = y + alturaHeader + 4;
  corpoSvg.push(`<line x1="${x}" y1="${linhaY}" x2="${W - 20}" y2="${linhaY}" stroke="#111111" stroke-width="2"/>`);
  return linhaY - y + 20;
}

/* Painel de apoio técnico SVG — diagrama numérico da Mão Esquerda (1-4)
   e siglas da Mão Direita (S/P/I/M), mesma convenção usada na Digitação
   ao vivo do app. Só do caminho PNG: o PDF removeu esse guia (ver
   comentário do topo do arquivo). */
function blocoGuiaDigitacaoSvg(x, y, W, corpoSvg) {
  const altura = 56;
  corpoSvg.push(`<rect x="${x}" y="${y}" width="${W - x - 20}" height="${altura}" fill="#f7f7f4" stroke="#dddddd"/>`);
  corpoSvg.push(`<text x="${x + 14}" y="${y + 16}" font-size="9" letter-spacing=".5" fill="#444444" font-family="${FONTE_SVG}">GUIA DE DIGITAÇÃO E MÃOS</text>`);
  corpoSvg.push(`<text x="${x + 14}" y="${y + 33}" font-size="11" fill="#333333" font-family="${FONTE_SVG}"><tspan font-weight="700">Mão Esquerda</tspan>   ① Indicador   ② Médio   ③ Anelar   ④ Mínimo</text>`);
  corpoSvg.push(`<text x="${x + 14}" y="${y + 48}" font-size="11" fill="#333333" font-family="${FONTE_SVG}"><tspan font-weight="700">Mão Direita</tspan>   S Slap   P Pop   I Indicador   M Médio</text>`);
  return altura + 16;
}

/* Rodapé SVG compartilhado — texto + QR (data URI, direto como <image>,
   sem tocar em foreignObject/rede). */
function blocoRodapeSvg(x, y, W, qrDataUrl, corpoSvg) {
  corpoSvg.push(`<line x1="${x}" y1="${y}" x2="${W - 20}" y2="${y}" stroke="#dddddd" stroke-width="1"/>`);
  corpoSvg.push(`<text x="${x}" y="${y + 22}" font-size="10" fill="#888888" font-family="${FONTE_SVG}">Gerado por Music Teacher Pro App · ${new Date().toLocaleDateString('pt-BR')}</text>`);
  if (qrDataUrl) corpoSvg.push(`<image href="${qrDataUrl}" x="${W - 20 - 54}" y="${y - 6}" width="54" height="54"/>`);
  return (qrDataUrl ? 54 : 22) + 14;
}

/* Monta o SVG puro de UM exercício (cabeçalho + guia de digitação +
   dica + pauta já pronta por construirSvgPartitura (1 imagem única —
   ver comentário do topo do arquivo) + rodapé com QR). Devolve
   { svg, width, height }. */
async function svgDocExercicio(ex, aulaNome) {
  const medidas = getMedidasDoExercicio(ex);
  const T = totalTicksDoExercicio(ex);
  const order = tabStringOrder();
  const pauta = construirSvgPartitura(ex.events, medidas, T, order, 0, undefined, 'ambas', null, ex.repeticoes || null);
  const qr = await gerarQrDataUrl(ex.videoUrl);
  const W = Math.max(LARGURA_DOC_PNG, pauta.width + 56);
  const corpo = [];
  let y = 20;
  const meta = [
    ['Aula', aulaNome || 'Exercício avulso'],
    ['BPM', ex.bpm || 80],
    ['Compasso', rotuloCompasso(medidas)],
    ['Instrumento', rotuloInstrumento()]
  ];
  if (ex.tonalidade) meta.push(['Tonalidade', ex.tonalidade]);
  y += blocoCabecalhoSvg(28, y, W, ex.name, meta, corpo);
  y += blocoGuiaDigitacaoSvg(20, y, W, corpo);
  if (ex.anotacao) y += blocoDicaSvg(20, y, W - 40, 'DICA DO PROFESSOR', ex.anotacao, corpo) + 16;
  corpo.push(`<g transform="translate(0,${y})">${pauta.svg}</g>`);
  y += pauta.height + 20;
  y += blocoRodapeSvg(28, y, W, qr, corpo);
  return { svg: montarSvgFinal(W, y, corpo), width: W, height: y };
}

/* Idem, pra aula inteira (cabeçalho + guia + dicas gerais + todos os
   blocos de exercício empilhados + rodapé com QR). */
async function svgDocAula(aula) {
  const exs = blocosExercicioDaAula(aula);
  const blocos = exs.map(ex => {
    const medidas = getMedidasDoExercicio(ex);
    const T = totalTicksDoExercicio(ex);
    const pauta = construirSvgPartitura(ex.events, medidas, T, tabStringOrder(), 0, undefined, 'ambas', null, ex.repeticoes || null);
    return { ex, medidas, pauta };
  });
  const videoUrl = (blocoVideoDaAula(aula) || {}).videoUrl || '';
  const dicasGerais = (blocoTextoDaAula(aula) || {}).conteudo || '';
  const qr = await gerarQrDataUrl(videoUrl);
  const W = Math.max(LARGURA_DOC_PNG, ...blocos.map(b => b.pauta.width + 56), LARGURA_DOC_PNG);
  const corpo = [];
  let y = 20;
  const meta = [['Data', new Date().toLocaleDateString('pt-BR')], ['Exercícios', exs.length], ['Instrumento', rotuloInstrumento()]];
  if (aula.nivel) meta.push(['Nível', aula.nivel]);
  y += blocoCabecalhoSvg(28, y, W, aula.nome, meta, corpo);
  corpo.push(`<text x="28" y="${y}" font-size="11" fill="#333333" font-family="${FONTE_SVG}">Professor: ______________________      Aluno: ______________________</text>`);
  y += 16;
  y += blocoGuiaDigitacaoSvg(20, y, W, corpo);
  if (dicasGerais) y += blocoDicaSvg(20, y, W - 40, 'ORIENTAÇÕES GERAIS DA AULA', dicasGerais, corpo) + 16;
  blocos.forEach((b, i) => {
    const titulo = exs.length > 1 ? `${i + 1}. ${b.ex.name}` : b.ex.name;
    corpo.push(`<text x="28" y="${y + 14}" font-size="14" font-weight="700" fill="#111111" font-family="${FONTE_SVG}">${esc(titulo)}</text>`);
    y += 20;
    corpo.push(`<text x="28" y="${y + 10}" font-size="10.5" fill="#444444" font-family="${FONTE_SVG}">${esc(metaExercicio(b.ex, b.medidas))}</text>`);
    y += 16;
    if (b.ex.anotacao) {
      const linhasDica = quebrarLinhas('💡 ' + b.ex.anotacao, W - 56, '11px ' + FONTE_SVG);
      linhasDica.forEach(l => { corpo.push(`<text x="28" y="${y + 10}" font-size="11" font-style="italic" fill="#333333" font-family="${FONTE_SVG}">${esc(l)}</text>`); y += 15; });
      y += 3;
    }
    corpo.push(`<g transform="translate(0,${y})">${b.pauta.svg}</g>`);
    y += b.pauta.height + 24;
  });
  y += blocoRodapeSvg(28, y, W, qr, corpo);
  return { svg: montarSvgFinal(W, y, corpo), width: W, height: y };
}

const montarSvgFinal = (W, H, partes) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">`
  + `<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>${partes.join('')}</svg>`;

/* SVG (string) -> canvas rasterizado, hi-DPI (ESCALA=2). Sem
   foreignObject, então nunca mancha o canvas (ver comentário acima). */
async function svgParaCanvas(svg, W, H) {
  const url = URL.createObjectURL(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }));
  try {
    const img = new Image();
    await new Promise((resolve, reject) => { img.onload = resolve; img.onerror = reject; img.src = url; });
    const ESCALA = 2;
    const canvas = document.createElement('canvas');
    canvas.width = W * ESCALA; canvas.height = H * ESCALA;
    const ctx = canvas.getContext('2d');
    ctx.scale(ESCALA, ESCALA);
    ctx.drawImage(img, 0, 0, W, H);
    return canvas;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function baixarCanvasPng(canvas, nome) {
  await new Promise(resolve => canvas.toBlob(blob => { if (blob) baixarBlob(blob, nome); resolve(); }, 'image/png'));
}

/* ---- Arquivo de dados (.json) — sem cabeçalho/QR/pauta, é o objeto de
   dados cru do item (mesmo formato salvo no storage.js), pra backup ou
   importação futura. ---- */
function baixarJson(dados, nomeBase) {
  const blob = new Blob([JSON.stringify(dados, null, 2)], { type: 'application/json' });
  baixarBlob(blob, nomeArquivo(nomeBase, 'json'));
}

/* ================= API pública (ver controles.js) =================
   Todas as funções abaixo leem Aula/Exercício/Módulo/Curso já SALVOS,
   pelo id — nunca dependem de nada aberto no Estúdio ou selecionado em
   outro lugar da tela (ver controles.js: cada botão de exportação abre
   seu próprio seletor autocontido, mini-mural agrupado por Curso). ---- */

export async function exportarExercicioSalvoPDF(aulaId, exId) {
  const r = resolverExercicioSalvo(aulaId, exId);
  if (!r) { alert('Exercício não encontrado.'); return; }
  await imprimir(await documentoExercicio(r.ex, r.aulaNome), r.ex.name);
}

/* Exportação da PRÁTICA (botão da sidebar do Aluno, ver controles.js):
   mesmo exercício salvo/aba de impressão de sempre, mas só a parte da
   VISÃO ativa do aluno ('pauta' ou 'tab' — a Moderna exporta TAB,
   fallback mais legível pra compartilhar). O nome do arquivo no
   "Salvar como PDF" vem do título da aba = nome do exercício
   (fallback "exercicio"). */
export async function exportarExercicioPraticaPDF(aulaId, exId, partes) {
  const r = resolverExercicioSalvo(aulaId, exId);
  if (!r) { alert('Nenhum exercício aberto pra exportar.'); return; }
  await imprimir(await documentoExercicio(r.ex, r.aulaNome, partes), r.ex.name || 'exercicio');
}

export async function exportarExercicioSalvoPNG(aulaId, exId) {
  const r = resolverExercicioSalvo(aulaId, exId);
  if (!r) { alert('Exercício não encontrado.'); return; }
  const { svg, width, height } = await svgDocExercicio(r.ex, r.aulaNome);
  const canvas = await svgParaCanvas(svg, width, height);
  await baixarCanvasPng(canvas, nomeArquivo(r.ex.name, 'png'));
}

export function exportarExercicioSalvoJSON(aulaId, exId) {
  const r = resolverExercicioSalvo(aulaId, exId);
  if (!r) { alert('Exercício não encontrado.'); return; }
  baixarJson(r.ex, r.ex.name);
}

export async function exportarAulaSalvaPDF(aulaId) {
  const aula = carregarAulas().find(a => a.id === aulaId);
  if (!aula) { alert('Aula não encontrada.'); return; }
  await imprimir(await documentoAula(aula), aula.nome);
}

export async function exportarAulaSalvaPNG(aulaId) {
  const aula = carregarAulas().find(a => a.id === aulaId);
  if (!aula) { alert('Aula não encontrada.'); return; }
  const { svg, width, height } = await svgDocAula(aula);
  const canvas = await svgParaCanvas(svg, width, height);
  await baixarCanvasPng(canvas, nomeArquivo(aula.nome, 'png'));
}

export function exportarAulaSalvaJSON(aulaId) {
  const aula = carregarAulas().find(a => a.id === aulaId);
  if (!aula) { alert('Aula não encontrada.'); return; }
  baixarJson(aula, aula.nome);
}

export async function exportarModuloPDF(moduloId) {
  const modulo = carregarModulos().find(m => m.id === moduloId);
  if (!modulo) { alert('Módulo não encontrado.'); return; }
  const aulas = carregarAulas().filter(a => a.moduloId === moduloId);
  await imprimir(await documentoModulo(modulo, aulas), modulo.nome);
}

export function exportarModuloJSON(moduloId) {
  const modulo = carregarModulos().find(m => m.id === moduloId);
  if (!modulo) { alert('Módulo não encontrado.'); return; }
  const aulas = carregarAulas().filter(a => a.moduloId === moduloId);
  baixarJson({ ...modulo, aulas }, modulo.nome);
}

export async function exportarCursoPDF(cursoId) {
  const curso = carregarCursos().find(c => c.id === cursoId);
  if (!curso) { alert('Curso não encontrado.'); return; }
  const todasAulas = carregarAulas();
  const modulosComAulas = carregarModulos().filter(m => m.cursoId === cursoId)
    .map(modulo => ({ modulo, aulas: todasAulas.filter(a => a.moduloId === modulo.id) }));
  await imprimir(await documentoCurso(curso, modulosComAulas), curso.nome);
}

export function exportarCursoJSON(cursoId) {
  const curso = carregarCursos().find(c => c.id === cursoId);
  if (!curso) { alert('Curso não encontrado.'); return; }
  const todasAulas = carregarAulas();
  const modulos = carregarModulos().filter(m => m.cursoId === cursoId)
    .map(modulo => ({ ...modulo, aulas: todasAulas.filter(a => a.moduloId === modulo.id) }));
  baixarJson({ ...curso, modulos }, curso.nome);
}

