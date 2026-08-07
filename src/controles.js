/* ================= Controles =================
   Liga todos os elementos da interface aos módulos: transporte, figuras
   rítmicas, visão/região do braço, bibliotecas, digitação, tab e os
   atalhos de teclado. Chamado uma vez na inicialização. */

import { $ } from './dom.js';
import { estado, emModoAluno, curDur } from './estado.js';
import {
  undo, clearAll, placeRest, deleteSelected, moveSelection,
  applyDurToSelected, insertRestAfterSelected, preencherPausas, aplicarTupletNaSelecao
} from './edicao.js';
import { renderTimeline, getMedidas } from './linhaDoTempo.js';
import { buildFretboard, setLabelMode, mostrarEscalaNoBraco, limparEscalaNoBraco } from './braco.js';
import { startPlayback, stopPlayback, pausePlayback } from './player.js';
import { setFinger, setArticulacao, setTecnicaAtaque, toggleGhost, alternateIM, clearFingering } from './digitacao.js';
import { insertScale, getIntervalos, todasOcorrencias, aplicarPadrao } from './escalas.js';
import {
  adicionarExercicioNaAula, gerarAula,
  renderAulasCriadas, renderAlunoAulas, limparExercicioAluno,
  cancelarEdicaoExercicio
} from './biblioteca.js';
import { generateTab } from './tablatura.js';
import { exportarPNG, exportarPDF } from './exportar.js';
import { PX_PER_TICK, TL_LABEL_W, duracoesTuplet, FIGURAS } from './modelo.js';
import { atualizarPainelEstudos } from './gestorEstudos.js';
import { criarKnob } from './knob.js';

export function inicializarControles() {
  /* --- Sidebar em sanfona: clique no cabeçalho abre/fecha aquele
     tópico e recolhe os outros (só um aberto por vez). --- */
  document.querySelectorAll('.acc-item .acc-cabecalho').forEach(cab => {
    cab.addEventListener('click', () => {
      const item = cab.closest('.acc-item');
      const jaAberto = item.classList.contains('aberto');
      document.querySelectorAll('.acc-item').forEach(i => i.classList.remove('aberto'));
      if (!jaAberto) item.classList.add('aberto');
    });
  });

  /* --- Figuras rítmicas + Tupletos: a duração-base (Semínima, Colcheia
     etc.) e a quiáltera armada (Tercina, Quintina etc.) ficam SELECIONADAS
     JUNTAS — um só botão de razão (ex. "3") combina com qualquer duração
     ativa, em vez de um botão por combinação como antes. Trocar a duração
     com uma quiáltera armada re-arma na hora com a nova duração; o
     tooltip do botão de quiáltera também acompanha (ver atualizarTituloTuplet). */
  function nomeFigura(dur) { const f = FIGURAS.find(x => x.dur === dur); return f ? f.nome : ''; }
  function atualizarTituloTuplet() {
    const nome = nomeFigura(estado.selDur);
    document.querySelectorAll('.fig.tuplet[data-tuplet-n]').forEach(b => {
      const ratioNome = b.querySelector('.sym').textContent === '2' ? 'Duína'
        : { 3: 'Tercina', 5: 'Quintina', 6: 'Sextina', 7: 'Septina', 9: 'Nonina' }[b.dataset.tupletN] || '';
      b.title = `${ratioNome} de ${nome}`;
    });
  }
  function armarTuplet(n, m) {
    estado.tupletArmado = { grupo: 'tup-' + Date.now(), n, durs: duracoesTuplet(n, m, curDur()), idx: 0 };
  }
  function rearmarTupletSeAtivo() {
    const armado = document.querySelector('.fig.tuplet.armado');
    if (armado) armarTuplet(parseInt(armado.dataset.tupletN), parseInt(armado.dataset.tupletM));
  }
  document.querySelectorAll('.fig[data-dur]').forEach(f => {
    f.addEventListener('click', () => {
      document.querySelectorAll('.fig[data-dur]').forEach(x => x.classList.remove('sel'));
      f.classList.add('sel');
      estado.selDur = parseInt(f.dataset.dur);
      atualizarTituloTuplet();
      if (estado.selectedEv !== null) applyDurToSelected();   /* com bloco selecionado, a figura edita ele */
      rearmarTupletSeAtivo();
    });
  });
  $('dotBtn').addEventListener('click', () => {
    estado.dotted = !estado.dotted;
    $('dotBtn').classList.toggle('sel', estado.dotted);
    if (estado.selectedEv !== null) applyDurToSelected();
    rearmarTupletSeAtivo();
  });
  $('restBtn').addEventListener('click', () => {
    if (estado.selectedEv !== null) insertRestAfterSelected();  /* insere silêncio após o bloco, empurrando o resto */
    else placeRest();
  });
  $('preencherPausasBtn').addEventListener('click', preencherPausas);

  /* --- Tupletos: com um INTERVALO já selecionado na Linha do Tempo
     (Shift+clique — ver linhaDoTempo.js), o clique aplica/desfaz o
     tupleto retroativamente nessas notas (aplicarTupletNaSelecao) e
     para por aí — não mexe no armamento de notas futuras. Sem intervalo
     selecionado, funciona como antes: arma estado.tupletArmado combinado
     com a duração-base ativa; clicar de novo no mesmo botão desarma. --- */
  atualizarTituloTuplet();
  document.querySelectorAll('.fig.tuplet[data-tuplet-n]').forEach(b => {
    b.addEventListener('click', () => {
      if (estado.selectedRange && estado.selectedRange.length) {
        aplicarTupletNaSelecao(parseInt(b.dataset.tupletN), parseInt(b.dataset.tupletM));
        return;
      }
      const jaArmado = b.classList.contains('armado');
      document.querySelectorAll('.fig.tuplet').forEach(x => x.classList.remove('armado'));
      if (jaArmado) { estado.tupletArmado = null; return; }
      armarTuplet(parseInt(b.dataset.tupletN), parseInt(b.dataset.tupletM));
      b.classList.add('armado');
    });
  });

  /* --- Transporte: Tocar/Pausar (verde, alterna) e Parar (vermelho,
     dedicado — sempre reseta pro início, ao contrário de Pausar). --- */
  $('playBtn').addEventListener('click', () => {
    if (estado.playing && !estado.metroOnly && !estado.pausado) pausePlayback();
    else { if (estado.playing && estado.metroOnly) stopPlayback(); startPlayback(false); }
  });
  $('stopBtn').addEventListener('click', () => { if (estado.playing) stopPlayback(); });

  /* O cronômetro do painel Evolução não tem controles próprios: é só um
     visor do timer de prática, que já está 100% sincronizado ao playback
     (ver iniciarSessaoPratica/pausarSessaoPratica em gestorEstudos.js,
     chamados pelo player). Tocar/Parar no transporte comandam os dois. */
  $('metroBtn').addEventListener('click', () => {
    if (estado.playing && estado.metroOnly) stopPlayback();
    else { if (estado.playing) stopPlayback(); startPlayback(true); }
  });
  $('clickVolCtl').addEventListener('input', () => {
    estado.clickVol = $('clickVolCtl').value / 100;
    $('clickIcon').textContent = estado.clickVol <= 0 ? '🔕' : '🔔';
  });
  $('undoBtn').addEventListener('click', undo);
  $('clearBtn').addEventListener('click', clearAll);

  /* --- Visão do braço (região fica sempre travada em "Tudo" — 0..MAX_FRET,
     ver estado.fretLo/fretHi) --- */
  document.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => {
    estado.view = b.dataset.view;
    document.querySelectorAll('[data-view]').forEach(x => x.classList.toggle('on', x === b));
    buildFretboard();
    renderTimeline();   /* faixas da timeline seguem a ordem de cordas da visão */
  }));

  /* --- Rótulo dos discos (dedos / notas / intervalos) --- */
  document.querySelectorAll('#labelSeg button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#labelSeg button').forEach(x => x.classList.toggle('on', x === b));
    setLabelMode(b.dataset.label);   /* reativo, sem resetar o estado da música */
  }));

  /* --- Exportação do diagrama (PNG / PDF) --- */
  const exportarCom = (btn, fn, rotulo) => {
    if (btn.disabled) return;
    const original = btn.textContent;
    btn.disabled = true; btn.textContent = 'Gerando…';
    Promise.resolve(fn()).catch(e => console.error('Falha ao exportar', rotulo, e))
      .finally(() => { btn.disabled = false; btn.textContent = original; });
  };
  $('exportPngBtn').addEventListener('click', () => exportarCom($('exportPngBtn'), exportarPNG, 'PNG'));
  $('exportPdfBtn').addEventListener('click', () => exportarCom($('exportPdfBtn'), exportarPDF, 'PDF'));

  /* --- Knobs analógicos (BPM mestre + espelho Aluno, Clique) — ver
     src/knob.js. Cada knob só espelha o <input type=range> escondido
     correspondente; toda a leitura de áudio (secPerTick, clickVol)
     continua vindo desses inputs, sem mudança. --- */
  const bpmKnob = criarKnob({
    container: $('bpmKnob'), min: 40, max: 220, value: parseInt($('bpm').value), step: 1, cor: 'var(--accent)',
    onChange: v => { $('bpm').value = v; $('bpm').dispatchEvent(new Event('input')); }
  });
  /* Mostrador em arco do Modo Aluno: mesmo widget, mas maior e com o arco
     em gradiente roxo->verde (ver .vel-arco em estilo.css, que esconde o
     corpo/ponteiro e deixa só o arco + o BPM grande no centro). */
  const bpmAlunoKnob = $('bpmAlunoKnob') ? criarKnob({
    container: $('bpmAlunoKnob'), min: 40, max: 220, value: parseInt($('bpmAluno').value), step: 1,
    cor: '#7c3aed', gradiente: ['#7c3aed', '#22c55e'], tamanho: 132, raio: 52,
    onChange: v => { $('bpmAluno').value = v; $('bpmAluno').dispatchEvent(new Event('input')); }
  }) : null;
  const clickKnob = criarKnob({
    container: $('clickKnob'), min: 0, max: 100, value: parseInt($('clickVolCtl').value), step: 5, cor: 'var(--amber)',
    onChange: v => { $('clickVolCtl').value = v; $('clickVolCtl').dispatchEvent(new Event('input')); }
  });

  /* --- BPM / compasso (mestre no Modo Professor, espelhado no Modo
     Aluno — ver .transporte-aluno em index.html) --- */
  $('bpm').addEventListener('input', () => {
    $('bpmVal').textContent = $('bpm').value;
    bpmKnob.setValue(parseInt($('bpm').value));
    const bpmAluno = $('bpmAluno'); if (bpmAluno) bpmAluno.value = $('bpm').value;
    if (bpmAlunoKnob) bpmAlunoKnob.setValue(parseInt($('bpm').value));
    const bpmValAluno = $('bpmValAluno'); if (bpmValAluno) bpmValAluno.textContent = $('bpm').value;
    /* preset rápido correspondente acende (Modo Aluno) — a marcação segue
       o BPM venha ele de onde vier: preset, ±5, knob ou mestre */
    document.querySelectorAll('#bpmPresets .vel-preset').forEach(b =>
      b.classList.toggle('on', parseInt(b.dataset.bpm) === parseInt($('bpm').value)));
  });
  const bpmAluno = $('bpmAluno');
  if (bpmAluno) bpmAluno.addEventListener('input', () => {
    $('bpm').value = bpmAluno.value;
    $('bpm').dispatchEvent(new Event('input'));
  });
  $('clickVolCtl').addEventListener('input', () => clickKnob.setValue(parseInt($('clickVolCtl').value)));

  /* --- Rack "Velocidade" (Modo Aluno): ajuste fino ±5, presets rápidos,
     chave do metrônomo e volume. Tudo escreve no #bpm / #clickVolCtl
     mestres e deixa os handlers acima propagarem — nenhum controle daqui
     guarda estado próprio. --- */
  function definirBpm(v) {
    const bpmEl = $('bpm');
    const alvo = Math.min(parseInt(bpmEl.max), Math.max(parseInt(bpmEl.min), v));
    bpmEl.value = alvo;
    bpmEl.dispatchEvent(new Event('input'));
  }
  const btnMenos5 = $('bpmMenos5Aluno');
  if (btnMenos5) btnMenos5.addEventListener('click', () => definirBpm(parseInt($('bpm').value) - 5));
  const btnMais5 = $('bpmMais5Aluno');
  if (btnMais5) btnMais5.addEventListener('click', () => definirBpm(parseInt($('bpm').value) + 5));
  document.querySelectorAll('#bpmPresets .vel-preset').forEach(b => {
    b.addEventListener('click', () => definirBpm(parseInt(b.dataset.bpm)));
  });

  /* Chave do metrônomo = atalho de mudo/desmudo do clique: zera o volume
     guardando o anterior, e restaura ao religar. Assim continua existindo
     UMA fonte de verdade (estado.clickVol, lido por playClick em
     audio.js) — sem um segundo campo de estado pra dessincronizar. */
  const metroAtivo = $('metroAtivoAluno'), volumeAluno = $('volumeAluno');
  let volumeAntesDoMudo = parseInt($('clickVolCtl').value) || 60;
  function sincronizarVolumeAluno() {
    const v = parseInt($('clickVolCtl').value);
    if (volumeAluno) volumeAluno.value = v;
    const pct = $('volumeValAluno'); if (pct) pct.textContent = v + '%';
    if (metroAtivo) metroAtivo.checked = v > 0;
  }
  if (volumeAluno) volumeAluno.addEventListener('input', () => {
    const v = parseInt(volumeAluno.value);
    if (v > 0) volumeAntesDoMudo = v;
    $('clickVolCtl').value = v;
    $('clickVolCtl').dispatchEvent(new Event('input'));
  });
  if (metroAtivo) metroAtivo.addEventListener('change', () => {
    const atual = parseInt($('clickVolCtl').value);
    if (atual > 0) volumeAntesDoMudo = atual;
    $('clickVolCtl').value = metroAtivo.checked ? (volumeAntesDoMudo || 60) : 0;
    $('clickVolCtl').dispatchEvent(new Event('input'));
  });
  $('clickVolCtl').addEventListener('input', sincronizarVolumeAluno);
  sincronizarVolumeAluno();
  /* Troca a fórmula de compasso "daqui pra frente": grava/substitui uma
     entrada em estado.compassos no compasso em que o cursor está agora,
     preservando as fórmulas de trechos anteriores (compasso alternado). */
  function definirCompassoNoCursor(num, den) {
    const medidas = getMedidas();
    const atual = medidas.find(m => estado.cursor >= m.startTick && estado.cursor < m.startTick + m.ticks) || medidas[medidas.length - 1];
    estado.compassos = estado.compassos.filter(c => c.atCompasso !== atual.index);
    estado.compassos.push({ atCompasso: atual.index, num, den });
    estado.compassos.sort((a, b) => a.atCompasso - b.atCompasso);
    renderTimeline();
  }
  $('timeSig').addEventListener('change', () => {
    const [num, den] = $('timeSig').value.split('/').map(Number);
    definirCompassoNoCursor(num, den);
  });
  const anacruseSelect = $('anacruseSelect');
  if (anacruseSelect) anacruseSelect.addEventListener('change', () => {
    estado.anacrusia = parseInt(anacruseSelect.value) || 0;
    renderTimeline();
  });
  /* Loop e "Só Metrônomo" existem apenas no Cabeçote do Professor (o
     rack do Aluno virou só Velocidade) — schedule/animate leem
     #loop.checked direto, sem espelho pra sincronizar. */

  /* --- Gerador de Estudos (Modo Professor): construção da aula --- */
  $('insertScale').addEventListener('click', insertScale);

  /* --- Cabeçote: referência da escala/tônica selecionadas sempre visível
     no braço (sem toggle — reage direto às trocas de tônica/escala/
     padrão) — só destaque visual, nunca escreve na timeline (isso
     continua exclusivo de "＋ Gerar no Instrumento" acima). */
  function atualizarPreviewEscala() {
    const rootPc = parseInt($('scaleRoot').value) || 0;
    const ivs = getIntervalos($('scaleType').value);
    if (!ivs) { limparEscalaNoBraco(); return; }
    const ocorrencias = aplicarPadrao(todasOcorrencias(rootPc, ivs), estado.scalePattern, rootPc, ivs);
    mostrarEscalaNoBraco(ocorrencias, rootPc);
  }
  $('scaleRoot').addEventListener('change', atualizarPreviewEscala);
  $('scaleType').addEventListener('change', atualizarPreviewEscala);
  $('scalePattern').addEventListener('change', () => {
    estado.scalePattern = $('scalePattern').value;
    atualizarPreviewEscala();
  });
  $('adicionarExercicioAulaBtn').addEventListener('click', adicionarExercicioNaAula);
  $('cancelarEdicaoExercicioBtn').addEventListener('click', cancelarEdicaoExercicio);
  $('gerarAulaBtn').addEventListener('click', gerarAula);
  /* Modo Aluno: a seleção de aula virou checklist clicável — cada linha
     já liga selecionarAulaAluno no próprio render (ver renderAlunoAulas
     em biblioteca.js), sem listener central aqui. */
  const limparExercicioAlunoBtn = $('limparExercicioAlunoBtn');
  if (limparExercicioAlunoBtn) limparExercicioAlunoBtn.addEventListener('click', limparExercicioAluno);
  /* Modo Aluno: botões de play/parar embutidos no Gestor de Estudos — mesma ação do header */
  const gestorPlayBtn = $('gestorPlayBtn');
  if (gestorPlayBtn) gestorPlayBtn.addEventListener('click', () => $('playBtn').click());
  const gestorStopBtn = $('gestorStopBtn');
  if (gestorStopBtn) gestorStopBtn.addEventListener('click', () => $('stopBtn').click());
  /* Ver Exercícios: fecha o modal somente-leitura */
  $('fecharVerExercicios').addEventListener('click', () => $('verExerciciosModal').style.display = 'none');
  /* Modal de dicas: abre sempre com o texto do exercício ATIVO no momento
     (estado.anotacao) — nunca com o que ficou digitado numa visita
     anterior ao modal. "Salvar Dica" confirma a troca; "Cancelar"
     descarta o que foi digitado, sem tocar em estado.anotacao. */
  $('anotacaoBtn').addEventListener('click', () => {
    $('anotacaoInput').value = estado.anotacao;
    $('anotacaoModal').style.display = 'flex';
  });
  $('salvarAnotacaoBtn').addEventListener('click', () => {
    estado.anotacao = $('anotacaoInput').value;
    $('anotacaoModal').style.display = 'none';
    atualizarPainelEstudos();   /* card central de Digitação reflete a dica na hora, sem esperar trocar de exercício */
  });
  $('cancelarAnotacaoBtn').addEventListener('click', () => { $('anotacaoModal').style.display = 'none'; });

  /* --- Digitação --- */
  $('altIM').addEventListener('click', alternateIM);
  $('clearFing').addEventListener('click', clearFingering);
  document.querySelectorAll('.fbtn[data-lh]').forEach(b => b.addEventListener('click', () => setFinger('lh', b.dataset.lh)));
  document.querySelectorAll('.fbtn[data-rh]').forEach(b => b.addEventListener('click', () => setFinger('rh', b.dataset.rh)));
  document.querySelectorAll('.fbtn[data-tec]').forEach(b => b.addEventListener('click', () => setTecnicaAtaque(b.dataset.tec)));
  document.querySelectorAll('.fbtn[data-art]').forEach(b => b.addEventListener('click', () => setArticulacao(b.dataset.art)));
  $('ghostBtn').addEventListener('click', toggleGhost);

  /* --- Assistente Virtual: manual do usuário em abas --- */
  $('btnAvatarAssistente').addEventListener('click', () => $('manualModal').style.display = 'flex');
  $('btnAjuda').addEventListener('click', () => $('manualModal').style.display = 'flex');
  $('fecharManual').addEventListener('click', () => $('manualModal').style.display = 'none');
  document.querySelectorAll('#manualTabs button').forEach(b => b.addEventListener('click', () => {
    document.querySelectorAll('#manualTabs button').forEach(x => x.classList.toggle('on', x === b));
    document.querySelectorAll('.manual-aba').forEach(a => a.classList.toggle('on', a.dataset.manualAba === b.dataset.manualTab));
  }));

  /* --- Tablatura --- */
  $('tabBtn').addEventListener('click', generateTab);
  $('closeTab').addEventListener('click', () => $('tabModal').style.display = 'none');
  $('copyTab').addEventListener('click', () => {
    $('tabText').select();
    try { navigator.clipboard.writeText($('tabText').value); } catch (e) { document.execCommand('copy'); }
    $('copyTab').textContent = 'Copiado!';
    setTimeout(() => $('copyTab').textContent = 'Copiar', 1500);
  });

  /* --- Clique na régua move o cursor --- */
  $('tl').addEventListener('click', ev => {
    if (emModoAluno()) return;   /* modo aluno: só visualiza o cursor deslizando no play */
    const rect = $('tl').getBoundingClientRect();
    const t = Math.round((ev.clientX - rect.left - TL_LABEL_W) / PX_PER_TICK);
    estado.cursor = Math.max(0, t);
    estado.selectedEv = null;
    estado.selectedRange = null;
    renderTimeline();
  });

  /* --- Atalhos de teclado --- */
  document.addEventListener('keydown', e => {
    if (e.target.tagName === 'TEXTAREA') return;
    if (e.target.tagName === 'INPUT' && e.target.type === 'text') return;  /* digitando nome: atalhos desligados */
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') e.target.blur();
    const figs = { '1': 960, '2': 480, '3': 240, '4': 1920, '5': 3840, '6': 120, '7': 60 };  /* semínima, colcheia, semicolcheia, mínima, semibreve, fusa, semifusa */
    if (e.code === 'Space') {
      e.preventDefault();
      $('playBtn').click();   /* mesmo toggle Tocar/Pausar do botão (ver acima) */
    }
    else if (e.key.toLowerCase() === 'z') { undo(); }
    else if (e.key === '.') { $('dotBtn').click(); }
    else if (e.key.toLowerCase() === 'p') { placeRest(); }
    else if (e.key === 'Delete' || e.key === 'Backspace') { deleteSelected(e.shiftKey); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); moveSelection(1); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); moveSelection(-1); }
    else if (e.key === 'Escape') {
      if ($('tabModal').style.display === 'flex') $('tabModal').style.display = 'none';
      else if ($('anotacaoModal').style.display === 'flex') $('anotacaoModal').style.display = 'none';
      else if ($('verExerciciosModal').style.display === 'flex') $('verExerciciosModal').style.display = 'none';
      else if ($('manualModal').style.display === 'flex') $('manualModal').style.display = 'none';
      else { estado.selectedEv = null; estado.selectedRange = null; renderTimeline(); }
    }
    else if (e.key.toLowerCase() === 'v') {
      const t = document.querySelector(`[data-view="${estado.view === 'player' ? 'teacher' : 'player'}"]`);
      t && t.click();   /* funciona inclusive durante o playback */
    }
    else if (figs[e.key] !== undefined) {
      const el = document.querySelector(`.fig[data-dur="${figs[e.key]}"]`);
      el && el.click();
    }
  });
}
