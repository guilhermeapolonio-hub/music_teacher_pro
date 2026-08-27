/* ================= Player =================
   Reprodução com scheduler de lookahead (setInterval agenda os sons no
   AudioContext; requestAnimationFrame anima o visual). Toca o exercício
   ou apenas o metrônomo. */

import { $ } from './dom.js';
import { TPB, TL_LABEL_W, midiOf } from './modelo.js';
import { estado, emModoAluno, pxPerTick } from './estado.js';
import { audio, playTone, playClick, cortarNotas } from './audio.js';
import { totalTicks, getMedidas, ticksPorPulso, renderTimeline } from './linhaDoTempo.js';
import { ehDestinoDeLigacao, alvoDeSlide, alvoDeLigado } from './edicao.js';
import { resetCellVisuals, atualizarBracoPlayback, limparEscalaNoBraco } from './braco.js';
import { highlightFingers, updateFingerUI, highlightGlossario } from './digitacao.js';
import { iniciarSessaoPratica, pausarSessaoPratica, atualizarPainelEstudos } from './gestorEstudos.js';

/* Segundos por tick, lidos ao vivo do BPM — no Modo Aluno, a Velocidade
   de Reprodução (50%/75%/100%) reduz o andamento real da reprodução
   sem alterar o BPM autoral do exercício (ver estado.velocidadePratica). */
export const secPerTick = () => 60 / (parseInt($('bpm').value) * estado.velocidadePratica) / TPB;

/* Velocidade em TEMPO REAL: secPerTick já lê o BPM ao vivo, mas a
   posição corrente deriva de uma âncora fixa (t = (agora - startTime) /
   spt) — trocar o BPM no meio reinterpretaria TODO o tempo já decorrido
   no andamento novo e a posição saltaria. Aqui, sempre que o spt
   corrente difere do que ancorou startTime (estado.sptVigente), o
   startTime é re-ancorado preservando a posição exata daquele instante
   (rebase) — daí em diante tudo corre no andamento novo. Chamado no
   topo de schedule() e animate() (idempotente — o primeiro que rodar
   faz o rebase), o que cobre TODA fonte de mudança (stepper ±1,
   presets, ±5 da Prática, espelhos do Aluno) sem tocar em cada call
   site. As notas já agendadas dentro do lookahead de 150ms mantêm o
   timing antigo — transição ≤150ms, sem corte nem pausa audível. */
function sptSincronizado(ac) {
  const spt = secPerTick();
  if (estado.playing && !estado.pausado && estado.sptVigente && spt !== estado.sptVigente) {
    const tAtual = (ac.currentTime - estado.startTime) / estado.sptVigente;
    estado.startTime = ac.currentTime - tAtual * spt;
    estado.sptVigente = spt;
  }
  return spt;
}

/* Trecho de loop corrente, em ticks [ini, fim) — lido AO VIVO a cada
   consulta: com o 🔁 Loop ligado e uma seleção na Linha do Tempo
   (estado.selectedRange, os mesmos índices do Shift+clique/marquee), o
   trecho vai do menor start ao maior start+dur dos eventos
   selecionados; sem seleção (ou no Modo Aluno, onde a seleção é
   travada), o exercício inteiro. Índices podem ficar obsoletos após uma
   edição em pleno playback — eventos inexistentes são só ignorados. */
function trechoDeLoop() {
  const T = Math.max(1, totalTicks());
  if (estado.loopAtivo && estado.selectedRange && estado.selectedRange.length) {
    let ini = Infinity, fim = 0;
    estado.selectedRange.forEach(i => {
      const e = estado.events[i];
      if (!e) return;
      ini = Math.min(ini, e.start);
      fim = Math.max(fim, e.start + e.dur);
    });
    if (isFinite(ini) && fim > ini) return { ini: Math.max(0, ini), fim: Math.min(fim, T) };
  }
  return { ini: 0, fim: T };
}

/* ---- Sinais de repetição (‖: / :‖ / 1ª e 2ª casa — estado.repeticoes,
   ver estado.js/edicao.js) expandidos num PLANO de segmentos de
   conteúdo [ini, fim), na ordem em que devem TOCAR. Pareamento: cada
   :‖ fecha com o ‖: mais recente depois do bloco anterior (sem ‖:,
   volta pro início do trecho livre); repetição simples = 2 passagens;
   compasso de volta toca só na passagem do seu número (1ª/2ª casa).
   Sem nenhum :‖, degenera em 1 segmento [0, T) — o plano vira
   exatamente o comportamento linear de sempre. ---- */
function expandirRepeticoes(medidas) {
  const rep = estado.repeticoes || {};
  const marca = i => rep[i] || {};
  const blocos = [];
  let prevEnd = -1;
  for (let e = 0; e < medidas.length; e++) {
    if (!marca(e).end) continue;
    let s = prevEnd + 1;
    for (let i = e; i > prevEnd; i--) if (marca(i).start) { s = i; break; }
    blocos.push({ s, e });
    prevEnd = e;
  }
  /* playlist de índices de compasso, já com passagens/voltas resolvidas */
  const playlist = [];
  let cursorIdx = 0;
  blocos.forEach(b => {
    for (let i = cursorIdx; i < b.s; i++) playlist.push(i);
    for (const passagem of [1, 2]) {
      for (let i = b.s; i <= b.e; i++) {
        const v = marca(i).volta || 0;
        if (v === 0 || v === passagem) playlist.push(i);
      }
    }
    cursorIdx = b.e + 1;
  });
  for (let i = cursorIdx; i < medidas.length; i++) playlist.push(i);
  /* índices contíguos fundem num segmento só (menos re-bases no scheduler) */
  const segs = [];
  playlist.forEach(i => {
    const m = medidas[i];
    const ult = segs[segs.length - 1];
    if (ult && ult.fim === m.startTick) ult.fim = m.startTick + m.ticks;
    else segs.push({ ini: m.startTick, fim: m.startTick + m.ticks });
  });
  return segs.length ? segs : [{ ini: 0, fim: Math.max(1, totalTicks()) }];
}

/* Plano de reprodução da sessão: repetições expandidas e, com o 🔁
   Loop de seção ativo, cada segmento RECORTADO pelo trecho selecionado
   (a estrutura de repetição continua valendo DENTRO do loop — segmentos
   fora da seleção somem). Re-lido a cada volta completa do plano (loop
   ativo), então trocar seleção/sinais tocando vale na próxima volta. */
function planoDeReproducao() {
  const segs = expandirRepeticoes(getMedidas());
  const trecho = trechoDeLoop();   /* [0,T) sem loop/seleção — recorte vira no-op */
  const recortado = segs
    .map(s => ({ ini: Math.max(s.ini, trecho.ini), fim: Math.min(s.fim, trecho.fim) }))
    .filter(s => s.fim > s.ini);
  return recortado.length ? recortado : [trecho];
}

/* Tick LINEAR (eixo sempre crescente do scheduler/relógio) → tick de
   CONTEÚDO (posição real no exercício). Fora de uma sessão de loop
   mapeada é identidade. A passada corrente (estado.loopPassada) é
   re-baseada pelo scheduler ao cruzar fimLinear (ver schedule()) —
   'anterior' cobre o visual/pause, que consultam ticks até ~150ms
   atrás da fronteira de agendamento. Aceita t fracionário (animate). */
function conteudoDoTick(t) {
  const p = estado.loopPassada;
  if (!p) return t;
  if (p.anterior && t < p.baseLinear) return p.anterior.baseConteudo + (t - p.anterior.baseLinear);
  return p.baseConteudo + (t - p.baseLinear);
}

/* Observador de prática (treinoExercicio.js, registrado no boot):
   recebe cada frame do playback de exercício (aoFrame(t, T) — tick
   corrente e tamanho do ciclo, pra detectar o FIM de uma passada) e
   cada parada (aoParar, pause/stop). Registro por callback de propósito
   — o player nunca importa o treino (sem ciclo de módulos), e este
   arquivo ganha só estas 2 chamadas. */
let observadorPratica = null;
export function registrarObservadorPratica(obs) { observadorPratica = obs; }

/* Ícone/texto do botão de tocar (estrutura em spans — ver .cab-btn-tocar),
   espelhado no atalho do Gestor de Estudos (Modo Aluno) — os dois disparam
   a mesma ação (ver controles.js). ativo=true só quando o exercício está
   tocando de verdade (não no metrônomo solto) — liga o brilho/onda do botão. */
function setPlayLabel(icone, texto, ativo) {
  [$('playBtn'), $('gestorPlayBtn')].forEach(btn => {
    if (!btn) return;
    const i = btn.querySelector('.cab-play-icone'); if (i) i.textContent = icone;
    const t = btn.querySelector('.cab-play-texto'); if (t) t.textContent = texto;
    btn.classList.toggle('ativo', !!ativo);
  });
}

/* Texto/estado do botão de metrônomo solto, espelhado no transporte do
   Modo Aluno (ver controles.js). */
function setMetroLabel(texto, tocandoSolto) {
  $('metroBtn').textContent = texto;
  $('metroBtn').classList.toggle('play', tocandoSolto);
  const mb = $('metroBtnAluno');
  if (mb) { mb.textContent = texto; mb.classList.toggle('play', tocandoSolto); }
}

/* Fórmula de compasso vigente no início do exercício (atCompasso:0 —
   sempre existe, ver a estrutura de estado.compassos) — usada só pelo
   count-in, que sempre conta 1 compasso COMPLETO nessa fórmula (nunca a
   duração truncada da anacruse, que é só o 1º compasso "de verdade"). */
function assinaturaInicial() {
  return estado.compassos.slice().sort((a, b) => a.atCompasso - b.atCompasso)[0];
}

/* Inicia a reprodução — do CURSOR de edição (clicável na timeline; a
   matemática de início arbitrário sempre existiu aqui, só era usada
   pela retomada de pausa) — ou RETOMA de onde foi pausada
   (estado.pausadoEmTick). Count-in continua normal no play-do-cursor.
   Cursor no FIM exato do exercício vira início (% T) — é o caso comum
   logo após carregar/salvar (o cursor fica no fim), que continua
   tocando do zero como sempre. onlyMetro=true toca só o metrônomo
   (solto; nunca retoma, sempre do zero). */
export function startPlayback(onlyMetro) {
  estado.metroOnly = !!onlyMetro;
  if (!estado.metroOnly && !estado.events.length) { return; }
  const ac = audio();
  if (ac.state === 'suspended') ac.resume();   /* warm-up do AudioContext: sempre dentro do clique real do usuário, nunca adiado */
  const retomando = !estado.metroOnly && estado.pausado && estado.pausadoEmTick != null;
  const spt = secPerTick();
  let tickInicial = retomando ? estado.pausadoEmTick
    : (estado.metroOnly ? 0 : Math.max(0, estado.cursor) % Math.max(1, totalTicks()));
  /* Plano de reprodução da sessão (sinais de repetição expandidos +
     recorte do 🔁 Loop, ver planoDeReproducao): o Play começa no 1º
     segmento do plano que CONTÉM o tick inicial (cursor/retomada) — a
     1ª ocorrência musical daquele ponto; tick fora do plano (compasso
     de volta pulado, fora da seleção do loop) cai no início do plano.
     O mapeamento nasce identidade (no 1º segmento conteúdo == linear);
     as fronteiras seguintes re-baseiam no schedule() (conteudoDoTick). */
  if (estado.metroOnly) {
    estado.loopPassada = null;
  } else {
    const plano = planoDeReproducao();
    let idx = plano.findIndex(s => tickInicial >= s.ini && tickInicial < s.fim);
    if (idx < 0) { idx = 0; tickInicial = plano[0].ini; }
    estado.loopPassada = { baseLinear: 0, baseConteudo: 0, fimLinear: plano[idx].fim, plano, idx, anterior: null };
  }
  estado.sptVigente = spt;
  estado.playing = true;
  estado.pausado = false;
  estado.pausadoEmTick = null;
  if (!estado.metroOnly) limparEscalaNoBraco(false);   /* preview de escala some durante o playback de verdade; volta ao parar (ver resetCellVisuals/atualizarBracoEdicao) */
  setPlayLabel(estado.metroOnly ? '▶' : '⏸', estado.metroOnly ? 'Tocar' : 'Pausar', !estado.metroOnly);
  setMetroLabel(estado.metroOnly ? '■ Parar metrônomo' : '⏱ Só metrônomo', estado.metroOnly);
  $('playhead').style.display = estado.metroOnly ? 'none' : 'block';

  /* Count-in (pré-roll de 1 compasso completo): só no disparo inicial do
     Play do exercício de verdade — nunca ao retomar de uma pausa nem no
     metrônomo solto; as próximas voltas de loop também nunca o repetem,
     já que loopT só existe pra t>=0 (ver schedule()). Empurra
     estado.startTime pra frente pela duração do pré-roll, então o tick 0
     do exercício (onde a 1ª nota é agendada) só chega depois da
     contagem — dá à engine de áudio recém-retomada uma janela real de
     estabilização, eliminando o corte da 1ª nota sem precisar de
     nenhum setTimeout/setInterval no agendamento do som em si. */
  if (!estado.metroOnly && !retomando) {
    const sig0 = assinaturaInicial();
    estado.preRollPulso = ticksPorPulso(sig0.den);
    estado.preRollTicks = sig0.num * estado.preRollPulso;
  } else {
    estado.preRollPulso = 0;
    estado.preRollTicks = 0;
  }

  /* Fronteira do count-in: tudo abaixo de playDesdeTick é contagem
     (só cliques), nunca conteúdo — com início no meio do exercício,
     "tickInicial - preRollTicks" cai em cima de compasso REAL anterior,
     então a comparação nunca pode ser contra 0 e sim contra o tick de
     início desta sessão de Play (ver schedule/animate). */
  estado.playDesdeTick = Math.floor(tickInicial);
  estado.startTime = ac.currentTime + 0.15 + estado.preRollTicks * spt - tickInicial * spt;
  estado.scheduledUpTo = Math.floor(tickInicial) - estado.preRollTicks;
  estado.schedTimer = setInterval(schedule, 25);
  estado.rafId = requestAnimationFrame(animate);
  iniciarSessaoPratica();   /* gestor de estudos: áudio ativo conta como prática (idempotente — retomar de uma pausa só continua a mesma sessão) */
}

/* "⏸ Pausar": para os agendadores mas CONGELA a posição — playing continua
   true (a sessão de playback ainda está "aberta"), então o braço/timeline
   mantêm exatamente o destaque de onde parou (ver emPlaybackVisual() em
   braco.js). O próximo "Tocar" retoma exatamente daqui. */
export function pausePlayback() {
  if (!estado.playing || estado.metroOnly || estado.pausado) return;
  const ac = audio();
  const spt = sptSincronizado(ac);   /* BPM pode ter mudado nos ≤25ms desde o último schedule() — re-ancora antes de medir a posição */
  const T = totalTicks();
  let t = (ac.currentTime - estado.startTime) / spt;
  if (t < 0) t = 0;
  /* posição de retomada em tick de CONTEÚDO (dentro do trecho de loop,
     se houver) — ver PARAR/Esc pra reset de verdade */
  estado.pausadoEmTick = Math.max(0, Math.min(conteudoDoTick(t), T));
  estado.pausado = true;
  clearInterval(estado.schedTimer);
  cancelAnimationFrame(estado.rafId);
  cortarNotas();   /* samples têm sustain longo — sem isto a cauda continua soando após a pausa (osciladores curtos disfarçavam) */
  setPlayLabel('▶', 'Tocar', false);
  const ind = $('countInIndicador'); if (ind) ind.style.display = 'none';   /* pausou em plena contagem: indicador some na hora */
  pausarSessaoPratica();   /* gestor de estudos: acumula o trecho tocado até aqui */
  if (observadorPratica) observadorPratica.aoParar();   /* tempo já esgotado + aluno interrompeu = conclui sem esperar o fim da passada */
}

/* "⏹ Parar": reset completo — próxima reprodução sempre começa do zero
   (ao contrário de Pausar, que guarda a posição pra retomar). estado.cursor
   PRECISA ser zerado aqui — sem isso, um seek manual na timeline (clique
   na régua, ver #tl no controles.js) deixava o cursor "preso" naquela
   posição mesmo depois de Parar, e o próximo Tocar retomava dali em vez
   do início (bug real, confirmado ao vivo — ver ticket "regras de Parar/
   Tocar/Pausar"). estado.cursor é compartilhado com a posição de INSERÇÃO
   de nota no editor (Estúdio) — Parar reseta os dois juntos de propósito,
   mesma leitura de "reset completo" que este comentário já descrevia. */
export function stopPlayback() {
  estado.playing = false;
  estado.metroOnly = false;
  estado.pausado = false;
  estado.pausadoEmTick = null;
  estado.cursor = 0;
  estado.preRollTicks = 0;
  estado.preRollPulso = 0;
  estado.playDesdeTick = 0;
  estado.loopPassada = null;
  estado.sptVigente = 0;
  clearInterval(estado.schedTimer);
  cancelAnimationFrame(estado.rafId);
  cortarNotas();   /* idem pausePlayback — corta caudas de sample */
  setPlayLabel('▶', 'Tocar', false);
  setMetroLabel('⏱ Só metrônomo', false);
  $('playhead').style.display = 'none';
  const ind = $('countInIndicador'); if (ind) ind.style.display = 'none';
  resetCellVisuals();
  document.querySelectorAll('.ev.playing-ev').forEach(e => e.classList.remove('playing-ev'));
  updateFingerUI();
  renderTimeline();   /* redesenha a agulha de edição (#cursorLine) na posição 0 — sem isto, estado.cursor zerava por dentro mas a linha visual ficava "presa" onde o seek tinha deixado até o próximo redesenho por outro motivo */
  pausarSessaoPratica();   /* gestor de estudos: acumula o trecho tocado */
  if (observadorPratica) observadorPratica.aoParar();   /* idem pausePlayback — ver treinoExercicio.js */
}

/* Acha a medida (compasso) que contém um tick de loop — usada só pra
   decidir onde cai o clique do metrônomo (ver schedule()). */
function medidaEm(medidas, loopT) {
  for (const m of medidas) { if (loopT >= m.startTick && loopT < m.startTick + m.ticks) return m; }
  return medidas[medidas.length - 1];
}

/* Agenda cliques e notas dentro do horizonte de lookahead. Cada
   compasso pode ter sua própria fórmula (ver getMedidas()) — o clique
   cai em cada PULSO da medida corrente (ticksPorPulso), com acento no
   tempo 1 de cada compasso. */
export function schedule() {
  const ac = audio();
  const spt = sptSincronizado(ac);   /* Velocidade em tempo real: rebase de startTime se o BPM mudou (ver sptSincronizado) */
  const medidas = getMedidas();
  const T = estado.metroOnly ? medidas[0].ticks : totalTicks();   /* solto: gira no 1º compasso */
  /* Observador de prática AQUI (setInterval de 25ms), nunca no animate
     (requestAnimationFrame): rAF congela em aba/janela sem compositing
     — a conclusão automática por tempo (treinoExercicio.js) precisa
     disparar mesmo com o aluno em outra aba, mesma razão do timerVisor
     de 1s do gestorEstudos. Nunca no metrônomo solto (sem exercício
     tocando não há passada a concluir). */
  if (!estado.metroOnly && observadorPratica) {
    observadorPratica.aoFrame(Math.max(0, (ac.currentTime - estado.startTime) / spt), T);
  }
  /* Fim sem loop AQUI também (não só no animate, pela MESMA razão do
     observador acima — rAF congela em aba oculta e o playback nunca
     pararia, inflando o timer de prática): quando o tempo AUDÍVEL
     cruza o fim do conteúdo, para de verdade. */
  if (!estado.metroOnly && !estado.loopAtivo &&
      conteudoDoTick((ac.currentTime - estado.startTime) / spt) >= T) {
    stopPlayback();
    return;
  }
  const horizon = ac.currentTime + 0.15;
  while (estado.startTime + estado.scheduledUpTo * spt < horizon) {
    const t = estado.scheduledUpTo;
    const when = estado.startTime + t * spt;
    if (t < estado.playDesdeTick) {
      /* Pré-roll (count-in): território exclusivo da contagem de
         preparação, uma única vez por sessão de Play — só cliques,
         nunca notas, e nunca passa por loopT/medidaEm (o conteúdo só
         existe de playDesdeTick em diante; tocando do meio, os ticks
         daqui coincidem numericamente com o compasso ANTERIOR, mas são
         contagem, jamais as notas dele). */
      const tPreRoll = t - (estado.playDesdeTick - estado.preRollTicks);   /* 0..preRollTicks-1, sempre não-negativo */
      if (tPreRoll % estado.preRollPulso === 0) playClick(when, tPreRoll === 0);
      estado.scheduledUpTo++;
      continue;
    }
    /* Fronteira de segmento do plano (fim de trecho de repetição, de
       passada do 🔁 Loop ou do conteúdo): avança pro próximo segmento
       re-baseando o mapeamento linear→conteúdo, guardando o segmento
       que acabou em 'anterior' (o visual/pause rodam ~150ms atrás desta
       fronteira — ver conteudoDoTick). O agendamento nunca para nem
       pula tick: todo salto (volta de ‖:…:‖, pulo de 1ª casa, volta do
       loop) é matematicamente contínuo, sem silêncio. Plano esgotado:
       com loop, recomeça re-lendo seleção/sinais (mudanças em pleno
       playback valem daqui); sem loop, entra um segmento TERMINAL além
       do conteúdo (fimLinear infinito) — os detectores de fim (audível,
       aqui em cima e no animate) param o playback. */
    while (!estado.metroOnly && estado.loopPassada && t >= estado.loopPassada.fimLinear) {
      const p = estado.loopPassada;
      let plano = p.plano, idx = p.idx + 1;
      const anterior = { baseLinear: p.baseLinear, baseConteudo: p.baseConteudo, fimLinear: p.fimLinear };
      if (idx >= plano.length) {
        if (!estado.loopAtivo) {
          estado.loopPassada = { baseLinear: p.fimLinear, baseConteudo: T, fimLinear: Infinity, plano, idx, anterior };
          break;
        }
        plano = planoDeReproducao();
        idx = 0;
      }
      const seg = plano[idx];
      estado.loopPassada = {
        baseLinear: p.fimLinear, baseConteudo: seg.ini,
        fimLinear: p.fimLinear + (seg.fim - seg.ini), plano, idx, anterior
      };
    }
    const loopT = estado.metroOnly ? (t % T) : conteudoDoTick(t);   /* metrônomo solto segue girando no 1º compasso, como sempre */
    if (!estado.metroOnly && !estado.loopAtivo && loopT >= T) { estado.scheduledUpTo++; continue; }   /* sem loop: conteúdo acabou — nada mais a agendar (nem clique); animate() para o playback quando o playhead cruzar o fim */
    const m = estado.metroOnly ? medidas[0] : medidaEm(medidas, loopT);
    const pulso = ticksPorPulso(m.den);
    if ((loopT - m.startTick) % pulso === 0) playClick(when, loopT === m.startTick);
    if (!estado.metroOnly) {
      estado.events.forEach(e => {
        if (!e.rest && e.start === loopT) {
          /* alvoMidi: destino do portamento do slide (nota contígua
             seguinte na mesma corda — ver alvoDeSlide em edicao.js);
             ligadoAlvoMidi: idem pro Hammer-on/Pull-off (alvoDeLigado),
             usado só pra escolher o sample real de hammer-on quando
             ascendente (ver playTone em audio.js/dispararHammer em
             samples.js) — nunca automação de pitch, o sample já tem o
             glide embutido. art vai junto pro DSP do mini-sampler. */
          const alvo = e.art === 'slide' ? alvoDeSlide(e) : null;
          const alvoLigado = e.art === 'ligado' ? alvoDeLigado(e) : null;
          playTone(e.string, e.fret, when, e.dur * spt, {
            ghost: e.ghost, tec: e.tec, legato: ehDestinoDeLigacao(e),
            art: e.art, alvoMidi: alvo ? midiOf(alvo.string, alvo.fret) : null,
            ligadoAlvoMidi: alvoLigado ? midiOf(alvoLigado.string, alvoLigado.fret) : null
          });
        }
      });
    }
    estado.scheduledUpTo++;
  }
}

/* Indicador "4... 3... 2... 1..." do pré-roll: acompanha o mesmo relógio
   do AudioContext usado pra agendar os cliques (nunca um timer próprio),
   e some assim que o tick 0 do exercício é alcançado (since>=0). Nunca
   aparece fora de uma sessão com count-in — preRollTicks é 0 em
   retomada de pausa, loop ou Só Metrônomo (ver startPlayback). */
function atualizarIndicadorCountIn(since, spt) {
  const ind = $('countInIndicador');
  if (!ind) return;
  const tickAgora = since / spt;
  if (estado.preRollTicks > 0 && tickAgora < estado.playDesdeTick) {
    const decorridos = tickAgora - (estado.playDesdeTick - estado.preRollTicks);   /* 0..preRollTicks */
    const numCliques = estado.preRollTicks / estado.preRollPulso;
    const batida = Math.min(numCliques - 1, Math.max(0, Math.floor(decorridos / estado.preRollPulso)));
    ind.textContent = String(numCliques - batida);
    ind.style.left = (TL_LABEL_W + estado.playDesdeTick * pxPerTick()) + 'px';   /* contagem aparece ONDE o play vai começar (0 ou o cursor) */
    ind.style.display = 'flex';
  } else if (ind.style.display !== 'none') {
    ind.style.display = 'none';
  }
}

/* Anima o cabeçote, o braço e os blocos conforme o tempo corrente. */
export function animate() {
  if (!estado.playing) return;
  atualizarPainelEstudos();   /* barras do Gestor de Estudos em tempo real, a cada frame */
  if (estado.metroOnly) { estado.rafId = requestAnimationFrame(animate); return; }  /* solto: sem visual do braço/timeline */
  const ac = audio();
  const spt = sptSincronizado(ac);   /* Velocidade em tempo real: mesmo rebase do schedule() — o primeiro dos dois que rodar após a mudança de BPM re-ancora */
  const T = totalTicks();
  const since = ac.currentTime - estado.startTime;
  atualizarIndicadorCountIn(since, spt);
  let t = since / spt;
  if (t < estado.playDesdeTick) t = estado.playDesdeTick;   /* cursor da timeline: parado no tick de INÍCIO da sessão durante todo o pré-roll (0 ou o cursor de edição), só desliza depois do último clique da contagem */
  let lt = conteudoDoTick(t);   /* tick de CONTEÚDO — com 🔁 Loop, volta ao início do trecho a cada repetição (ver conteudoDoTick/schedule) */
  /* Sem loop: o conteúdo acabou quando o playhead (tempo AUDÍVEL, não a
     fronteira de agendamento) cruza o fim — para de verdade, reset
     completo (o schedule já tinha parado de agendar clique/nota). */
  if (!estado.loopAtivo && lt >= T) { stopPlayback(); return; }
  lt = Math.max(0, Math.min(lt, T));
  const ppt = pxPerTick();
  $('playhead').style.left = (TL_LABEL_W + lt * ppt) + 'px';
  const sc = $('tlScroll');
  const px = TL_LABEL_W + lt * ppt;
  /* Rolagem contínua (não em saltos): recalcula a cada frame, então
     acompanha a agulha 1:1 sem "teleportar" de tela em tela. Mantém o
     tempo atual a ~30% da largura visível (zona de leitura), com folga
     à direita pra visão preditiva dos próximos compassos. scroll-behavior
     do CSS fica desligado pra esse container (ver .tl-scroll) — com ele
     ligado, cada frame reiniciaria uma animação suave própria e a
     rolagem nunca alcançaria a agulha. */
  sc.scrollLeft = Math.max(0, px - sc.clientWidth * 0.3);

  document.querySelectorAll('.ev.playing-ev').forEach(e => e.classList.remove('playing-ev'));
  /* braço: nota atual em neon + hierarquia de opacidade, slide e ligados */
  const activeEvent = atualizarBracoPlayback(lt);
  /* linha do tempo: acende os blocos das notas em execução */
  estado.events.forEach((e, i) => {
    if (e.rest || lt < e.start || lt >= e.start + e.dur) return;
    const evEl = document.querySelector(`.ev[data-i="${i}"]`);
    evEl && evEl.classList.add('playing-ev');
  });
  highlightFingers(activeEvent ? activeEvent.lh : '', activeEvent ? activeEvent.rh : '');
  if (emModoAluno()) highlightGlossario(activeEvent);   /* glossário: botões acesos seguem a nota tocando */
  estado.rafId = requestAnimationFrame(animate);
}
