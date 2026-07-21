/* ================= Exportação do diagrama =================
   Gera o diagrama do braço (exercício atual, na visão e região
   correntes, tema escuro premium) e exporta como imagem (PNG) ou
   documento PDF legível, para o professor enviar ao aluno (WhatsApp)
   ou imprimir. Sem dependências: o PNG vem do canvas e o PDF embute
   um JPEG do mesmo canvas num arquivo PDF montado à mão. */

import { $ } from './dom.js';
import { STRINGS, MARK_SINGLE, MARK_DOUBLE, noteName } from './modelo.js';
import { estado, stringOrder } from './estado.js';

/* --- Medidas do desenho (px lógicos) --- */
const PAD = 28, HEADER_H = 104, FRETNUM_H = 28, ROW_H = 48, LABEL_W = 36, FOOT_H = 34;
const ESCALA = 2;   /* fator hi-DPI para nitidez */

/* --- Cores (espelham o guia de estilo) --- */
const COR = {
  neon: '#39FF14', amber: '#f0a832', texto: '#f2f2f2', muted: '#9a9aa0',
  painel: '#161618', painel2: '#1d1d20', borda: '#2a2a2e', traste: '#3a3a40',
  dark: '#03210a'
};

/* Retângulo arredondado (fallback próprio para compatibilidade). */
function retanguloArredondado(ctx, x, y, w, h, r) {
  const raio = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + raio, y);
  ctx.arcTo(x + w, y, x + w, y + h, raio);
  ctx.arcTo(x + w, y + h, x, y + h, raio);
  ctx.arcTo(x, y + h, x, y, raio);
  ctx.arcTo(x, y, x + w, y, raio);
  ctx.closePath();
}

/* Rótulo curto da visão. */
const rotuloVisao = () => estado.view === 'teacher' ? 'Professor de frente' : 'Instrumentista';

/* Desenha o diagrama num canvas novo e o devolve com as medidas lógicas. */
function desenharDiagrama() {
  /* colunas (casas) na ordem da visão */
  const frets = [];
  for (let f = estado.fretLo; f <= estado.fretHi; f++) frets.push(f);
  if (estado.view === 'teacher') frets.reverse();
  const order = stringOrder();
  const rows = order.length;

  const OPEN_W = 46, FRET_W = frets.length > 15 ? 44 : (frets.length > 8 ? 58 : 76);
  const cols = frets.map(f => ({ f, w: f === 0 ? OPEN_W : FRET_W }));
  const boardX0 = estado.view === 'teacher' ? PAD : PAD + LABEL_W;
  let cx = boardX0;
  cols.forEach(c => { c.x = cx; cx += c.w; });
  const boardW = cx - boardX0;
  const labelX = estado.view === 'teacher' ? boardX0 + boardW : PAD;

  const wLog = PAD + LABEL_W + boardW + PAD;
  const boardY0 = PAD + HEADER_H + FRETNUM_H;
  const boardBottom = boardY0 + rows * ROW_H;
  const hLog = boardBottom + 18 + FOOT_H + PAD;

  const canvas = document.createElement('canvas');
  canvas.width = Math.round(wLog * ESCALA);
  canvas.height = Math.round(hLog * ESCALA);
  const ctx = canvas.getContext('2d');
  ctx.scale(ESCALA, ESCALA);
  ctx.textBaseline = 'middle';

  /* fundo: gradiente radial como o corpo do app */
  const bg = ctx.createRadialGradient(wLog / 2, -hLog * 0.1, 0, wLog / 2, -hLog * 0.1, hLog * 1.2);
  bg.addColorStop(0, '#141417');
  bg.addColorStop(1, '#0a0a0b');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, wLog, hLog);

  /* notas usadas: mapa "corda:casa" -> { lh } */
  const usados = new Map();
  estado.events.forEach(e => { if (!e.rest) usados.set(e.string + ':' + e.fret, { lh: e.lh }); });

  /* ---- Cabeçalho ---- */
  ctx.fillStyle = COR.painel;
  retanguloArredondado(ctx, PAD, PAD, 30, 30, 8); ctx.fill();
  ctx.strokeStyle = COR.borda; ctx.lineWidth = 1; ctx.stroke();
  ctx.fillStyle = COR.neon;
  ctx.font = '800 17px Inter, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText('B', PAD + 15, PAD + 16);
  ctx.textAlign = 'left';
  ctx.fillStyle = COR.texto;
  ctx.font = '800 14px Inter, sans-serif';
  ctx.fillText('BASS ', PAD + 42, PAD + 10);
  const larg = ctx.measureText('BASS ').width;
  ctx.fillStyle = COR.neon;
  ctx.fillText('TEACHER', PAD + 42 + larg, PAD + 10);

  const nome = ($('exName').value || '').trim() || 'Exercício sem nome';
  ctx.fillStyle = COR.texto;
  ctx.font = '700 26px Inter, sans-serif';
  ctx.fillText(nome, PAD, PAD + 44);

  const numNotas = estado.events.filter(e => !e.rest).length;
  const sub = `${$('bpm').value} BPM · Compasso ${estado.beatsPerBar}/4 · ${rotuloVisao()} · `
    + `Casas ${estado.fretLo}–${estado.fretHi} · ${numNotas} ${numNotas === 1 ? 'nota' : 'notas'}`;
  ctx.fillStyle = COR.muted;
  ctx.font = '500 13px Inter, sans-serif';
  ctx.fillText(sub, PAD, PAD + 74);

  /* ---- Números das casas ---- */
  ctx.textAlign = 'center';
  cols.forEach(c => {
    const marcada = MARK_SINGLE.includes(c.f) || c.f === MARK_DOUBLE;
    ctx.fillStyle = marcada ? COR.texto : COR.muted;
    ctx.font = (marcada ? '700 ' : '500 ') + '12px Inter, sans-serif';
    ctx.fillText(String(c.f), c.x + c.w / 2, boardY0 - FRETNUM_H / 2);
  });

  /* ---- Células (madeira) e trastes ---- */
  cols.forEach(c => {
    for (let i = 0; i < rows; i++) {
      const y = boardY0 + i * ROW_H;
      if (c.f === 0) {
        ctx.fillStyle = COR.painel2;
      } else {
        const grad = ctx.createLinearGradient(0, y, 0, y + ROW_H);
        grad.addColorStop(0, '#231a12'); grad.addColorStop(1, '#1b140d');
        ctx.fillStyle = grad;
      }
      ctx.fillRect(c.x, y, c.w, ROW_H);
    }
  });
  /* linhas verticais dos trastes */
  ctx.strokeStyle = COR.traste;
  cols.forEach(c => {
    const xLinha = estado.view === 'teacher' ? c.x : c.x + c.w;   /* traste no lado agudo */
    ctx.lineWidth = c.f === 0 ? 4 : 2;
    ctx.beginPath(); ctx.moveTo(xLinha, boardY0); ctx.lineTo(xLinha, boardBottom); ctx.stroke();
  });
  ctx.lineWidth = 2;

  /* inlays: simples no centro vertical; duplo (12ª) em ~1/4 e ~3/4 */
  const desenhaInlay = (x, y) => {
    ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(211,205,190,.4)'; ctx.fill();
  };
  cols.forEach(c => {
    if (c.f === 0) return;
    const cxCell = c.x + c.w / 2;
    if (MARK_SINGLE.includes(c.f)) desenhaInlay(cxCell, (boardY0 + boardBottom) / 2);
    if (c.f === MARK_DOUBLE) {
      desenhaInlay(cxCell, boardY0 + rows * ROW_H * 0.28);
      desenhaInlay(cxCell, boardY0 + rows * ROW_H * 0.72);
    }
  });

  /* ---- Cordas (linhas horizontais) ---- */
  order.forEach((si, i) => {
    const y = boardY0 + i * ROW_H + ROW_H / 2;
    const grad = ctx.createLinearGradient(boardX0, 0, boardX0 + boardW, 0);
    grad.addColorStop(0, '#8a8a92'); grad.addColorStop(0.5, '#b9b9c2'); grad.addColorStop(1, '#8a8a92');
    ctx.strokeStyle = grad;
    ctx.globalAlpha = 0.55;
    ctx.lineWidth = 1.2 + si * 0.7;   /* cordas graves mais grossas */
    ctx.beginPath(); ctx.moveTo(boardX0, y); ctx.lineTo(boardX0 + boardW, y); ctx.stroke();
    ctx.globalAlpha = 1;
  });

  /* ---- Rótulos das cordas ---- */
  ctx.fillStyle = COR.muted;
  ctx.font = '700 14px Inter, sans-serif';
  ctx.textAlign = 'center';
  order.forEach((si, i) => {
    const y = boardY0 + i * ROW_H + ROW_H / 2;
    ctx.fillText(STRINGS[si].name, labelX + LABEL_W / 2, y);
  });

  /* ---- Notas do exercício (bolinhas neon) ---- */
  order.forEach((si, i) => {
    const y = boardY0 + i * ROW_H + ROW_H / 2;
    cols.forEach(c => {
      const info = usados.get(si + ':' + c.f);
      if (!info) return;
      const x = c.x + c.w / 2;
      const r = Math.min(c.w, ROW_H) / 2 - 7;
      ctx.save();
      ctx.shadowColor = 'rgba(57,255,20,.9)'; ctx.shadowBlur = 16;
      ctx.fillStyle = COR.neon;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.restore();
      ctx.fillStyle = COR.dark;
      ctx.font = '800 12px Inter, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(noteName(si, c.f), x, y + 0.5);
      if (info.lh) {   /* dedo sugerido, no canto da célula */
        ctx.fillStyle = COR.amber;
        ctx.font = '800 10px Inter, sans-serif';
        ctx.fillText(info.lh, x + r + 6, boardY0 + i * ROW_H + 9);
      }
    });
  });

  /* ---- Rodapé ---- */
  ctx.fillStyle = COR.muted;
  ctx.font = '500 11px Inter, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('Bass Teacher Pro · gerado em ' + new Date().toLocaleDateString('pt-BR'), PAD, hLog - PAD - 4);
  ctx.textAlign = 'right';
  ctx.fillStyle = COR.neon;
  ctx.fillText('● nota do exercício', wLog - PAD, hLog - PAD - 4);

  return { canvas, wLog, hLog };
}

/* Slug ASCII a partir do nome do exercício (remove acentos combinantes). */
function nomeArquivo(ext) {
  const bruto = (($('exName').value || '').trim() || 'diagrama').toLowerCase().normalize('NFD');
  let base = '';
  for (const ch of bruto) {
    const c = ch.codePointAt(0);
    if (c >= 0x300 && c <= 0x36f) continue;                 /* pula acentos combinantes */
    base += /[a-z0-9]/.test(ch) ? ch : '-';
  }
  base = base.replace(/-+/g, '-').replace(/^-|-$/g, '') || 'diagrama';
  return `bass-teacher-${base}.${ext}`;
}

/* Dispara o download de um blob. */
function baixarBlob(blob, nome) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/* Exporta o diagrama como PNG. */
export async function exportarPNG() {
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const { canvas } = desenharDiagrama();
  await new Promise(resolve => canvas.toBlob(blob => {
    if (blob) baixarBlob(blob, nomeArquivo('png'));
    resolve();
  }, 'image/png'));
}

/* Bytes do JPEG a partir do canvas. */
function jpegDoCanvas(canvas, qualidade) {
  const dataUrl = canvas.toDataURL('image/jpeg', qualidade);
  const bin = atob(dataUrl.split(',')[1]);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

/* Monta um PDF (A4 paisagem) com o JPEG do diagrama embutido (DCTDecode). */
function construirPDF(jpeg, imgW, imgH) {
  const PW = 842, PH = 595, margem = 24;                 /* A4 paisagem, em pontos */
  const aw = PW - 2 * margem, ah = PH - 2 * margem;
  const escala = Math.min(aw / imgW, ah / imgH);
  const dw = imgW * escala, dh = imgH * escala;
  const ox = (PW - dw) / 2, oy = (PH - dh) / 2;

  const enc = new TextEncoder();
  const partes = [];
  let offset = 0;
  const xref = [];
  const push = data => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    partes.push(bytes); offset += bytes.length;
  };
  const iniciarObj = n => { xref[n] = offset; };

  push('%PDF-1.3\n');
  push(new Uint8Array([0x25, 0xE2, 0xE3, 0xCF, 0xD3, 0x0A]));   /* marca binária */

  iniciarObj(1);
  push('1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n');
  iniciarObj(2);
  push('2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n');
  iniciarObj(3);
  push(`3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PW} ${PH}] `
    + `/Resources << /XObject << /Im0 4 0 R >> >> /Contents 5 0 R >>\nendobj\n`);
  iniciarObj(4);
  push(`4 0 obj\n<< /Type /XObject /Subtype /Image /Width ${imgW} /Height ${imgH} `
    + `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`);
  push(jpeg);
  push('\nendstream\nendobj\n');
  const conteudo = `q\n${dw.toFixed(2)} 0 0 ${dh.toFixed(2)} ${ox.toFixed(2)} ${oy.toFixed(2)} cm\n/Im0 Do\nQ\n`;
  const conteudoBytes = enc.encode(conteudo);
  iniciarObj(5);
  push(`5 0 obj\n<< /Length ${conteudoBytes.length} >>\nstream\n`);
  push(conteudoBytes);
  push('endstream\nendobj\n');

  const inicioXref = offset;
  const N = 6;
  let tabela = `xref\n0 ${N}\n0000000000 65535 f \n`;
  for (let i = 1; i < N; i++) tabela += String(xref[i]).padStart(10, '0') + ' 00000 n \n';
  push(tabela);
  push(`trailer\n<< /Size ${N} /Root 1 0 R >>\nstartxref\n${inicioXref}\n%%EOF\n`);

  const total = partes.reduce((a, c) => a + c.length, 0);
  const out = new Uint8Array(total);
  let p = 0;
  for (const c of partes) { out.set(c, p); p += c.length; }
  return out;
}

/* Exporta o diagrama como PDF (A4 paisagem, legível/imprimível). */
export async function exportarPDF() {
  if (document.fonts && document.fonts.ready) await document.fonts.ready;
  const { canvas } = desenharDiagrama();
  const jpeg = jpegDoCanvas(canvas, 0.92);
  const pdf = construirPDF(jpeg, canvas.width, canvas.height);
  baixarBlob(new Blob([pdf], { type: 'application/pdf' }), nomeArquivo('pdf'));
}
