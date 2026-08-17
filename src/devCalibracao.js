/* ================= [DEV] Ferramenta de calibração de braço =================
   TEMPORÁRIA — ver aviso completo em dev-calibracao.html. Só existe pra
   fechar CORDAS_Y_NUT/CORDAS_Y_BRIDGE (posição das 6 cordas na pestana e
   na última casa visível) de instrumentos com calibracaoParcial em
   instrumentos.js (violão/guitarra hoje) — as cordas não têm marcador
   físico como as casas, então inspeção de pixel manual não é confiável;
   isto aqui é uma régua visual arrastável sobre a foto real.

   Fluxo: escolhe a combinação (instrumento×visão) no dropdown → a foto
   carrega com 2 linhas-guia FIXAS (não arrastáveis — já vêm de
   OFFSET_NUT_X/OFFSET_FRET21_X, medidos por regressão com alta
   confiança, ver instrumentos.js) → 6 marcadores arrastáveis em cada
   linha (12 no total) → arrasta cada um até o centro da corda
   correspondente na foto → o painel ao lado mostra a fração Y de cada
   marcador em tempo real → "Copiar" grava no clipboard o bloco pronto
   pra colar em CORDAS_Y_NUT/CORDAS_Y_BRIDGE de instrumentos.js.

   Posições ficam em localStorage (chave própria, não conflita com
   nada do app) só pra sobreviver a um F5 acidental no meio do
   trabalho — não é persistência "de verdade", é rascunho de sessão. */

import { INSTRUMENTS } from './instrumentos.js';

const CHAVE_LOCAL = 'dev_calibracao_marcadores';

/* Combinações disponíveis: só as que têm calibracaoParcial (senão não
   tem OFFSET_NUT_X/OFFSET_FRET21_X pra desenhar as linhas-guia, nem
   foto pra mostrar). */
/* Mesma lógica de stringOrder() (estado.js) — braco.js lê
   CORDAS_Y_NUT[rowIdx]/CORDAS_Y_BRIDGE[rowIdx] pela ORDEM VISUAL da
   linha (topo→base), não pela ordem de arquivo de `strings`; na visão
   'teacher' essa ordem vem invertida (mesmo motivo do "E fica em cima"
   no Baixo). ordemView(n,view)[rowIdx] = índice (em `strings`) da
   corda que cai naquela linha. Aplicada JÁ na criação dos marcadores
   (ver criarMarcadores abaixo) — o marcador da linha 0 sempre é a
   corda que REALMENTE aparece na linha 0 daquela visão, então o
   array gerado (estadoAtual.nut/.bridge, na ordem em que os
   marcadores foram criados) já sai pronto pro formato que braco.js
   espera, sem precisar inverter nada depois — uma tentativa anterior
   de inverter só na hora de gerar o código (sem tocar a ordem dos
   marcadores) causou altura NEGATIVA no cálculo de bandaY() em
   braco.js (hitbox/bolinha quebrada nas cordas extremas), porque a
   direção da inversão certa depende do sentido real medido em CADA
   foto — mais seguro deixar o próprio ato de arrastar já gravar na
   ordem certa do que inverter um array depois às cegas. */
function ordemView(n, view) {
  const idx = Array.from({ length: n }, (_, i) => i);
  return view === 'teacher' ? idx.reverse() : idx;
}

const COMBOS = [];
Object.keys(INSTRUMENTS).forEach(key => {
  const inst = INSTRUMENTS[key];
  if (!inst.calibracaoParcial) return;
  ['player', 'teacher'].forEach(view => {
    if (!inst.calibracaoParcial[view]) return;
    const ordem = ordemView(inst.strings.length, view);
    COMBOS.push({
      id: `${key}:${view}`,
      key, view,
      label: `${inst.label} — ${view === 'player' ? 'Instrumentista' : 'Professor de frente'}`,
      strings: inst.strings,
      ordem,                                          /* ordem[rowIdx] = índice em strings da corda daquela linha */
      nomesPorLinha: ordem.map(si => inst.strings[si].name),
      maxFret: inst.maxFret,
      dados: inst.calibracaoParcial[view]
    });
  });
});

function lerMarcadoresSalvos() {
  try { return JSON.parse(localStorage.getItem(CHAVE_LOCAL) || '{}'); } catch (e) { return {}; }
}
function salvarMarcadores(todos) {
  try { localStorage.setItem(CHAVE_LOCAL, JSON.stringify(todos)); } catch (e) { /* sessão só, sem problema se falhar */ }
}

/* Posições default: espalhadas em ordem crescente numa faixa central
   plausível (30%–70% da altura) — rowIdx 0 (linha do topo, qualquer
   que seja a corda dela nessa visão — ver ordemView) fica mais perto
   do topo da foto. O professor ajusta arrastando; isto é só ponto de
   partida. */
function marcadoresDefault(n) {
  const arr = [];
  for (let i = 0; i < n; i++) arr.push(0.30 + (0.40 * i) / (n - 1));
  return arr;
}

function estadoInicialCombo(combo) {
  const todos = lerMarcadoresSalvos();
  const salvo = todos[combo.id];
  const n = combo.strings.length || 6;
  return {
    nut: (salvo && salvo.nut && salvo.nut.length === n) ? salvo.nut.slice() : marcadoresDefault(n),
    bridge: (salvo && salvo.bridge && salvo.bridge.length === n) ? salvo.bridge.slice() : marcadoresDefault(n)
  };
}

function persistirCombo(comboId, estado) {
  const todos = lerMarcadoresSalvos();
  todos[comboId] = estado;
  salvarMarcadores(todos);
}

function fmt(n) { return n.toFixed(4); }

/* estadoAtual.nut/.bridge já nascem na ordem de LINHA (topo→base),
   não na ordem de arquivo de `strings` — ver ordemView()/criarMarcadores
   acima/abaixo. Nenhuma inversão aqui: é exatamente o array que
   CORDAS_Y_NUT/CORDAS_Y_BRIDGE espera. */
function blocoCodigo(combo, estado) {
  const nomes = combo.nomesPorLinha.join(', ');
  const nut = estado.nut.map(fmt).join(', ');
  const bridge = estado.bridge.map(fmt).join(', ');
  return `CORDAS_Y_NUT:    [${nut}],  /* ${nomes} na pestana (topo → base) */\n` +
    `CORDAS_Y_BRIDGE: [${bridge}],  /* ${nomes} na casa ${combo.maxFret} */`;
}

/* ---- UI ---- */

const app = document.getElementById('app');
app.innerHTML = `
  <style>
    :root{color-scheme:dark;}
    body{margin:0; background:#0b0b0f; color:#f2f2f2; font-family:system-ui,Segoe UI,Arial,sans-serif;}
    .cab{display:flex; align-items:center; gap:14px; padding:14px 20px; background:#141416; border-bottom:1px solid #2a2a30;}
    .cab h1{font-size:15px; margin:0; font-weight:700;}
    .cab select{background:#1c1c20; color:#f2f2f2; border:1px solid #333; border-radius:6px; padding:6px 10px; font-size:13px;}
    .aviso{padding:8px 20px; background:#3a2a10; color:#f0c060; font-size:12px; border-bottom:1px solid #2a2a30;}
    .corpo{display:flex; gap:20px; padding:20px; align-items:flex-start;}
    .foto-wrap{position:relative; max-width:920px; flex:1 1 auto; border:1px solid #333; background:#000;}
    .foto-wrap img{width:100%; height:auto; display:block; user-select:none; -webkit-user-drag:none;}
    .linha-guia{position:absolute; top:0; bottom:0; width:0; border-left:2px dashed; pointer-events:none;}
    .linha-nut{border-color:#39ff14;}
    .linha-bridge{border-color:#6366f1;}
    .marcador{position:absolute; width:18px; height:18px; margin-left:-9px; margin-top:-9px;
      border-radius:50%; border:2px solid #0b0b0f; cursor:grab; touch-action:none;
      display:flex; align-items:center; justify-content:center; font-size:9px; font-weight:700; color:#0b0b0f;}
    .marcador.nut{background:#39ff14;}
    .marcador.bridge{background:#6366f1; color:#fff;}
    .marcador:active{cursor:grabbing;}
    .painel{width:340px; flex:0 0 auto; background:#141416; border:1px solid #2a2a30; border-radius:8px; padding:14px;}
    .painel h2{font-size:12px; text-transform:uppercase; letter-spacing:.5px; color:#9a9aa0; margin:0 0 8px;}
    .painel pre{background:#0b0b0f; border:1px solid #2a2a30; border-radius:6px; padding:10px; font-size:11.5px;
      line-height:1.6; white-space:pre-wrap; word-break:break-word; margin:0 0 10px;}
    .painel button{width:100%; padding:9px; border-radius:6px; border:1px solid #39ff14; background:rgba(57,255,20,.1);
      color:#39ff14; font-weight:700; font-size:13px; cursor:pointer; margin-bottom:6px;}
    .painel button:hover{background:rgba(57,255,20,.2);}
    .legenda{font-size:11px; color:#9a9aa0; line-height:1.6;}
    .legenda span.dot{display:inline-block; width:9px; height:9px; border-radius:50%; margin-right:5px; vertical-align:middle;}
  </style>
  <div class="cab">
    <h1>🔧 Calibração de braço (DEV)</h1>
    <select id="comboSelect"></select>
  </div>
  <div class="aviso">Ferramenta temporária — não faz parte do app. Arraste os 12 marcadores (6 na linha verde = pestana, 6 na linha roxa = última casa) até o centro de cada corda, copie o bloco e cole em instrumentos.js.</div>
  <div class="corpo">
    <div class="foto-wrap" id="fotoWrap">
      <img id="foto" alt="">
      <div class="linha-guia linha-nut" id="linhaNut"></div>
      <div class="linha-guia linha-bridge" id="linhaBridge"></div>
    </div>
    <div class="painel">
      <h2>Leitura em tempo real</h2>
      <pre id="leitura"></pre>
      <button id="copiarBtn">📋 Copiar bloco de código</button>
      <div class="legenda">
        <div><span class="dot" style="background:#39ff14"></span> Pestana (CORDAS_Y_NUT)</div>
        <div><span class="dot" style="background:#6366f1"></span> Última casa (CORDAS_Y_BRIDGE)</div>
      </div>
    </div>
  </div>
`;

const comboSelect = document.getElementById('comboSelect');
const foto = document.getElementById('foto');
const fotoWrap = document.getElementById('fotoWrap');
const linhaNut = document.getElementById('linhaNut');
const linhaBridge = document.getElementById('linhaBridge');
const leitura = document.getElementById('leitura');
const copiarBtn = document.getElementById('copiarBtn');

if (!COMBOS.length) {
  app.innerHTML = '<p style="padding:20px; color:#f2f2f2; font-family:sans-serif;">Nenhum instrumento com calibracaoParcial em instrumentos.js — nada pra calibrar ainda.</p>';
} else {
  COMBOS.forEach(c => {
    const op = document.createElement('option');
    op.value = c.id; op.textContent = c.label;
    comboSelect.appendChild(op);
  });

  let comboAtual = COMBOS[0];
  let estadoAtual = estadoInicialCombo(comboAtual);
  let marcadoresNut = [];
  let marcadoresBridge = [];

  function atualizarLeitura() {
    leitura.textContent = blocoCodigo(comboAtual, estadoAtual);
  }

  function posicionarMarcador(el, fracY) {
    el.style.top = (fracY * 100) + '%';
  }

  function criarMarcadores() {
    marcadoresNut.forEach(m => m.remove());
    marcadoresBridge.forEach(m => m.remove());
    marcadoresNut = [];
    marcadoresBridge = [];
    /* Itera por LINHA (rowIdx, topo→base), não por índice de arquivo —
       rótulo mostra o NOME real da corda daquela linha (nomesPorLinha,
       já resolvido via ordemView), pra identificar visualmente sem
       precisar saber de cor a ordem de stringOrder(). */
    comboAtual.nomesPorLinha.forEach((nome, rowIdx) => {
      const nut = document.createElement('div');
      nut.className = 'marcador nut';
      nut.textContent = nome;
      nut.title = `Corda ${nome} — linha ${rowIdx + 1} (pestana)`;
      nut.style.left = (comboAtual.dados.OFFSET_NUT_X * 100) + '%';
      posicionarMarcador(nut, estadoAtual.nut[rowIdx]);
      tornarArrastavel(nut, fracY => { estadoAtual.nut[rowIdx] = fracY; atualizarLeitura(); persistirCombo(comboAtual.id, estadoAtual); });
      fotoWrap.appendChild(nut);
      marcadoresNut.push(nut);

      const bridge = document.createElement('div');
      bridge.className = 'marcador bridge';
      bridge.textContent = nome;
      bridge.title = `Corda ${nome} — linha ${rowIdx + 1} (casa ${comboAtual.maxFret})`;
      bridge.style.left = (comboAtual.dados.OFFSET_FRET21_X * 100) + '%';
      posicionarMarcador(bridge, estadoAtual.bridge[rowIdx]);
      tornarArrastavel(bridge, fracY => { estadoAtual.bridge[rowIdx] = fracY; atualizarLeitura(); persistirCombo(comboAtual.id, estadoAtual); });
      fotoWrap.appendChild(bridge);
      marcadoresBridge.push(bridge);
    });
  }

  function tornarArrastavel(el, onMove) {
    let arrastando = false;
    el.addEventListener('pointerdown', ev => {
      arrastando = true;
      el.setPointerCapture(ev.pointerId);
      ev.preventDefault();
    });
    el.addEventListener('pointermove', ev => {
      if (!arrastando) return;
      const rect = fotoWrap.getBoundingClientRect();
      let fracY = (ev.clientY - rect.top) / rect.height;
      fracY = Math.max(0, Math.min(1, fracY));
      el.style.top = (fracY * 100) + '%';
      onMove(fracY);
    });
    el.addEventListener('pointerup', () => { arrastando = false; });
    el.addEventListener('pointercancel', () => { arrastando = false; });
  }

  function carregarCombo(combo) {
    comboAtual = combo;
    estadoAtual = estadoInicialCombo(combo);
    foto.src = combo.dados.bg;
    foto.alt = combo.label;
    linhaNut.style.left = (combo.dados.OFFSET_NUT_X * 100) + '%';
    linhaBridge.style.left = (combo.dados.OFFSET_FRET21_X * 100) + '%';
    criarMarcadores();
    atualizarLeitura();
  }

  comboSelect.addEventListener('change', () => {
    const combo = COMBOS.find(c => c.id === comboSelect.value);
    if (combo) carregarCombo(combo);
  });

  copiarBtn.addEventListener('click', async () => {
    const texto = blocoCodigo(comboAtual, estadoAtual);
    try {
      await navigator.clipboard.writeText(texto);
      copiarBtn.textContent = '✅ Copiado!';
    } catch (e) {
      copiarBtn.textContent = '⚠️ Falhou — copie manualmente';
    }
    setTimeout(() => { copiarBtn.textContent = '📋 Copiar bloco de código'; }, 1500);
  });

  carregarCombo(comboAtual);
}
