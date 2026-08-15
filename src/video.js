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
   seleção). textContent, nunca innerHTML — o texto vem de campo livre
   digitado pelo professor e persistido em localStorage. */
export function atualizarTextoOrientacoes(texto) {
  const el = $('videoOrientacoesTexto');
  if (!el) return;
  const limpo = (texto || '').trim();
  el.textContent = limpo;
  el.style.display = limpo ? 'block' : 'none';
}
