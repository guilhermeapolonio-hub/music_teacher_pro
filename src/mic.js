/* ================= Microfone (Painel do Aluno) =================
   Conexão real de microfone via getUserMedia + medidor de nível ao vivo
   (RMS de um AnalyserNode). Não faz detecção de afinação/ritmo — essa
   métrica ("Precisão Rítmica") fica honestamente como "Em breve" no
   dashboard até existir DSP de verdade (ver CLAUDE.md, nunca fabricar
   dado que o app não calcula). */

import { $ } from './dom.js';
import { audio } from './audio.js';

let stream = null;
let source = null;
let analyser = null;
let rafId = null;

function pararMedidor() {
  if (rafId) cancelAnimationFrame(rafId);
  rafId = null;
  const medidor = $('micMedidor');
  if (medidor) medidor.style.setProperty('--nivel', '0');
}

function loopMedidor() {
  const buf = new Float32Array(analyser.fftSize);
  analyser.getFloatTimeDomainData(buf);
  let soma = 0;
  for (let i = 0; i < buf.length; i++) soma += buf[i] * buf[i];
  const rms = Math.sqrt(soma / buf.length);
  const medidor = $('micMedidor');
  if (medidor) medidor.style.setProperty('--nivel', String(Math.min(1, rms * 6)));
  rafId = requestAnimationFrame(loopMedidor);
}

async function conectarMic() {
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch {
    alert('Não foi possível acessar o microfone. Verifique a permissão do navegador.');
    return false;
  }
  const ac = audio();
  source = ac.createMediaStreamSource(stream);
  analyser = ac.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  loopMedidor();
  return true;
}

function desconectarMic() {
  pararMedidor();
  if (source) { source.disconnect(); source = null; }
  analyser = null;
  if (stream) { stream.getTracks().forEach(t => t.stop()); stream = null; }
}

export function inicializarMic() {
  const btn = $('micToggleBtn');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    if (stream) {
      desconectarMic();
      btn.classList.remove('on');
      return;
    }
    btn.classList.add('conectando');
    const ok = await conectarMic();
    btn.classList.remove('conectando');
    if (ok) btn.classList.add('on');
  });
}
