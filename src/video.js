/* ================= Player de Vídeo (Modo Prática) =================
   Vídeo em destaque da AULA ativa (campo "URL do Vídeo da Aula" no
   formulário de Nova Aula — nível de aula, não por exercício: um
   professor normalmente grava UM vídeo de introdução por aula, não um
   por exercício). YouTube/Vimeo são normalizados pra URL de embed;
   qualquer outra URL (Bunny Stream, mp4 direto, ou um link de embed já
   pronto) passa direto. Sem vídeo cadastrado: aviso central, nunca um
   player quebrado (ver CLAUDE.md — Modo Aluno sempre sem fricção). */

import { $ } from './dom.js';

/* Reconhece YouTube (watch?v=/youtu.be/shorts) e Vimeo, convertendo pra
   URL de embed. */
function urlDeEmbed(url) {
  const yt = url.match(/(?:youtube\.com\/watch\?v=|youtu\.be\/|youtube\.com\/shorts\/)([\w-]{6,})/);
  if (yt) return `https://www.youtube.com/embed/${yt[1]}`;
  const vimeo = url.match(/vimeo\.com\/(\d+)/);
  if (vimeo) return `https://player.vimeo.com/video/${vimeo[1]}`;
  return url;
}

/* Atualiza o quadrante de vídeo do Modo Prática. Monta o <iframe> via
   API do DOM (nunca innerHTML com a URL interpolada) — o campo vem de
   texto livre digitado pelo professor e persistido em localStorage,
   então nunca deve ser tratado como HTML confiável. */
export function atualizarVideoPlayer(videoUrl) {
  const wrap = $('videoQuadrante');
  if (!wrap) return;
  wrap.innerHTML = '';
  const url = (videoUrl || '').trim();
  if (!url) {
    const aviso = document.createElement('div');
    aviso.className = 'video-fallback';
    const icone = document.createElement('span');
    icone.className = 'video-fallback-icone';
    icone.textContent = '🎬';
    aviso.appendChild(icone);
    aviso.appendChild(document.createTextNode('Esta aula/exercício não possui vídeo em destaque'));
    wrap.appendChild(aviso);
    return;
  }
  const iframe = document.createElement('iframe');
  iframe.src = urlDeEmbed(url);
  iframe.title = 'Vídeo da aula';
  iframe.setAttribute('allow', 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture');
  iframe.allowFullscreen = true;
  iframe.setAttribute('frameborder', '0');
  wrap.appendChild(iframe);
}

/* Texto explicativo/dicas do nível ativo (Módulo, Aula ou Exercício —
   ver biblioteca.js, que decide a cascata de qual nível vale em cada
   seleção). Sempre por nó de texto (textContent), nunca innerHTML com
   o conteúdo interpolado — o texto vem de campo livre digitado pelo
   professor (ou das mensagens fixas de Preparação/Parabéns) e
   persistido em localStorage, nunca deve ser tratado como HTML
   confiável.

   Separa a 1ª linha em .video-orientacoes-titulo (destaque tipográfico
   no balão de leitura — ver estilo.css, escopado só a
   [data-bloco-tipo-aluno="texto"|"preparo"|"parabens"]) do resto em
   .video-orientacoes-corpo, só quando há uma quebra de linha logo
   depois da 1ª linha (título "Chegou a hora de praticar!\n\nNesta
   próxima tela..." vira título+corpo). Sem quebra identificável
   (conteúdo corrido numa linha só, ou já começando com uma linha em
   branco) não tem título nenhum pra separar — tudo cai em
   .video-orientacoes-corpo, mesmo tamanho/peso de sempre: fallback
   seguro que nunca corta nem duplica texto do professor. */
export function atualizarTextoOrientacoes(texto) {
  const el = $('videoOrientacoesTexto');
  if (!el) return;
  const limpo = (texto || '').trim();
  el.innerHTML = '';
  el.style.display = limpo ? 'block' : 'none';
  if (!limpo) return;

  const quebra = limpo.indexOf('\n');
  const titulo = quebra === -1 ? '' : limpo.slice(0, quebra).trim();
  if (!titulo) {
    const corpo = document.createElement('span');
    corpo.className = 'video-orientacoes-corpo';
    corpo.textContent = limpo;
    el.appendChild(corpo);
    return;
  }
  const tituloEl = document.createElement('span');
  tituloEl.className = 'video-orientacoes-titulo';
  tituloEl.textContent = titulo;
  el.appendChild(tituloEl);

  const resto = limpo.slice(quebra).replace(/^\n+/, '');
  if (resto) {
    const corpoEl = document.createElement('span');
    corpoEl.className = 'video-orientacoes-corpo';
    corpoEl.textContent = resto;
    el.appendChild(corpoEl);
  }
}
