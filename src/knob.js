/* ================= Knob analógico =================
   Widget circular de arraste vertical / rodinha do mouse, no estilo rack
   de áudio (BPM/Clique do Cabeçote). Não guarda estado próprio de áudio:
   só espelha o valor num <input type="range"> já existente via
   dispatchEvent('input') — o resto do app (player.js, mirror Aluno,
   modo.js) continua lendo/escrevendo esse input exatamente como antes. */

const SVGNS = 'http://www.w3.org/2000/svg';
const ANGULO_INI = -135, ANGULO_FIM = 135;   /* varredura de 270°, vão embaixo (6h) */

function pontoAngulo(cx, cy, r, anguloGraus) {
  const rad = (anguloGraus * Math.PI) / 180;
  return { x: cx + r * Math.sin(rad), y: cy - r * Math.cos(rad) };
}

function arcoPath(cx, cy, r) {
  const p1 = pontoAngulo(cx, cy, r, ANGULO_INI);
  const p2 = pontoAngulo(cx, cy, r, ANGULO_FIM);
  return `M ${p1.x} ${p1.y} A ${r} ${r} 0 1 1 ${p2.x} ${p2.y}`;
}

/* Escala graduada em volta do knob (dial impresso no chassi do rack):
   n traços igualmente espaçados na mesma varredura -135°..135° do arco
   de valor — o primeiro, o do meio e o último saem maiores ("major").
   Zona de nível tipo VU-meter de hardware (verde até ~70%, laranja nos
   ~15% finais) — indicação física de faixa alta, não o acento de
   seleção roxo do resto do app. */
function criarTicks(cx, cy, rInterno, rExterno, n) {
  const g = document.createElementNS(SVGNS, 'g');
  g.setAttribute('class', 'knob-ticks');
  for (let i = 0; i < n; i++) {
    const frac = i / (n - 1);
    const ang = ANGULO_INI + frac * (ANGULO_FIM - ANGULO_INI);
    const maior = i === 0 || i === n - 1 || i === Math.round((n - 1) / 2);
    const p1 = pontoAngulo(cx, cy, maior ? rInterno - 2 : rInterno, ang);
    const p2 = pontoAngulo(cx, cy, rExterno, ang);
    const linha = document.createElementNS(SVGNS, 'line');
    linha.setAttribute('x1', p1.x); linha.setAttribute('y1', p1.y);
    linha.setAttribute('x2', p2.x); linha.setAttribute('y2', p2.y);
    const zona = frac > 0.85 ? ' knob-tick-laranja' : frac > 0.55 ? ' knob-tick-verde' : '';
    linha.setAttribute('class', 'knob-tick' + (maior ? ' knob-tick-maior' : '') + zona);
    g.appendChild(linha);
  }
  return g;
}

/* Gradiente linear para o arco de valor (canto inferior-esquerdo ->
   superior-direito, acompanhando o sentido de crescimento do arco).
   Cada knob ganha um id próprio: dois gradientes com o mesmo id no
   documento fariam um sobrescrever o outro. Devolve o id pra usar em
   stroke:url(#id). */
let seqGradiente = 0;
function defGradiente(svg, cores) {
  const id = 'knobGrad' + (++seqGradiente);
  const defs = document.createElementNS(SVGNS, 'defs');
  const lg = document.createElementNS(SVGNS, 'linearGradient');
  lg.setAttribute('id', id);
  lg.setAttribute('x1', '0'); lg.setAttribute('y1', '1');
  lg.setAttribute('x2', '1'); lg.setAttribute('y2', '0');
  cores.forEach((c, i) => {
    const stop = document.createElementNS(SVGNS, 'stop');
    stop.setAttribute('offset', (cores.length === 1 ? 0 : (i / (cores.length - 1)) * 100) + '%');
    stop.setAttribute('stop-color', c);
    lg.appendChild(stop);
  });
  defs.appendChild(lg);
  svg.appendChild(defs);
  return id;
}

/* Constrói um knob dentro de `container` (fica vazio antes de chamar).
   onChange(valor) é chamado a cada mudança por arraste/rodinha — quem
   chama decide o que fazer com o valor (setar o range escondido e
   disparar 'input', por exemplo). Devolve { setValue } para sincronizar
   o knob quando o valor mudar por outro caminho (mirror Aluno, restore
   de snapshot etc.), sem re-disparar onChange. */
export function criarKnob({ container, min, max, value, step = 1, cor = '#39FF14', gradiente = null, tamanho = 60, raio = 20, sensibilidadePx = 150, onChange }) {
  container.innerHTML = '';
  container.classList.add('knob');
  container.style.setProperty('--knob-cor', cor);   /* halo conic-gradient (ver .knob::before no CSS) */

  const svg = document.createElementNS(SVGNS, 'svg');
  svg.setAttribute('viewBox', `0 0 ${tamanho} ${tamanho}`);
  svg.classList.add('knob-svg');
  const cx = tamanho / 2, cy = tamanho / 2;
  const d = arcoPath(cx, cy, raio);

  svg.appendChild(criarTicks(cx, cy, raio + 3, raio + 8, 11));

  const trilha = document.createElementNS(SVGNS, 'path');
  trilha.setAttribute('d', d);
  trilha.setAttribute('class', 'knob-trilha');
  svg.appendChild(trilha);

  const progresso = document.createElementNS(SVGNS, 'path');
  progresso.setAttribute('d', d);
  progresso.setAttribute('class', 'knob-progresso');
  progresso.style.stroke = gradiente ? `url(#${defGradiente(svg, gradiente)})` : cor;
  progresso.style.color = cor;   /* currentColor -> mesmo tom no drop-shadow do CSS */
  svg.appendChild(progresso);

  const corpo = document.createElement('div');
  corpo.className = 'knob-corpo';
  const ponteiro = document.createElement('div');
  ponteiro.className = 'knob-ponteiro';
  corpo.appendChild(ponteiro);

  container.appendChild(svg);
  container.appendChild(corpo);

  const comprimento = progresso.getTotalLength();
  progresso.style.strokeDasharray = String(comprimento);

  let atual = value;
  function aplicar(v, disparar) {
    atual = Math.min(max, Math.max(min, v));
    const t = (atual - min) / (max - min);
    progresso.style.strokeDashoffset = String(comprimento * (1 - t));
    ponteiro.style.transform = `rotate(${ANGULO_INI + t * (ANGULO_FIM - ANGULO_INI)}deg)`;
    container.style.setProperty('--pct', String(t * 100));   /* mesma fração do arco SVG, pro halo em CSS */
    if (disparar) onChange(atual);
  }
  aplicar(value, false);

  const sensibilidade = (max - min) / sensibilidadePx;
  let arrastando = false, yInicial = 0, valorInicial = 0;
  container.addEventListener('mousedown', ev => {
    arrastando = true; yInicial = ev.clientY; valorInicial = atual;
    document.body.style.cursor = 'ns-resize';
    ev.preventDefault();
  });
  window.addEventListener('mousemove', ev => {
    if (!arrastando) return;
    const delta = (yInicial - ev.clientY) * sensibilidade;
    aplicar(Math.round((valorInicial + delta) / step) * step, true);
  });
  window.addEventListener('mouseup', () => { if (arrastando) { arrastando = false; document.body.style.cursor = ''; } });
  container.addEventListener('wheel', ev => {
    ev.preventDefault();
    aplicar(atual + (ev.deltaY < 0 ? step : -step), true);
  }, { passive: false });

  return { setValue: v => aplicar(v, false) };
}
