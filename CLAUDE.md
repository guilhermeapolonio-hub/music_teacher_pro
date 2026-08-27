# MusicPract

Ferramenta de ensino para professores de baixo criarem exercícios visuais
que o aluno assiste "como numa aula ao vivo".

## Regras de trabalho
1. Commit antes de qualquer mudança (o trabalho pendente da sessão
   anterior nunca se mistura com a tarefa nova).
2. NUNCA alterar braco.js, audio.js, player.js, linhaDoTempo.js,
   biblioteca.js, digitacao.js e storage.js sem autorização explícita
   no prompt da tarefa.
3. Em tarefas que tocam 3+ arquivos, apresentar o plano completo antes
   de escrever qualquer código.
4. Após implementar, listar os arquivos alterados em uma linha.

## Navegação do Gestor (pós-reformulação da sidebar)
- A sidebar do Gestor NÃO tem mais árvore acordeão: são 3 seletores em
  cascata (Curso → Módulo → Aula) + a "Biblioteca de exercícios", em
  caixas custom (seletoresGestor.js) — a 1ª opção de cada nível é
  "➕ Novo…", que abre as gavetas de criação (movidas pra sidebar,
  mesmos ids/formulários de sempre). Criação/edição/exclusão de
  curso/módulo/aula acontece SÓ por aí.
- renderAulasCriadas() em biblioteca.js é hoje um sinal de "navegação
  precisa re-renderizar" (callback registrado por seletoresGestor.js) —
  os call sites históricos continuam válidos.
- Curso e Módulo também têm `blocos` (só texto/vídeo de INTRODUÇÃO,
  editados inline no painel Esqueleto; exercício é exclusivo de aula).
- Slot de exercício pendente (exercicio com events vazio — estado
  derivado, nunca um flag) tem 2 fluxos: "Criar no estúdio" (volta ao
  salvar) e "Usar existente" (CÓPIA independente de um exercício da
  Biblioteca — nunca referência compartilhada).
- Exportar vive num painel da área central do Gestor (ids/wiring de
  controles.js inalterados).

## Filosofia do produto (inegociável)
- Fidelidade à aula presencial, NÃO estética de videogame. Nada de notas
  caindo estilo Guitar Hero, pontos, combos.
- Filtro para qualquer feature nova: "um professor faria isso numa aula
  ao vivo?" Se sim, entra. Se é coisa de jogo, não entra.
- O professor é o usuário que cria; o aluno é o usuário que assiste.
  O modo aluno (player) deve ser sempre simples e sem fricção.
- Gestor de Estudos / Painel de Desempenho: os cards de status do
  cabeçalho — Tempo de Prática/Treino, Consistência Diária (dias
  consecutivos) e Progresso % (Meta de Estudos) — SÃO permitidos.
  NÃO são gamificação tradicional de jogos (sem pontuações infantis,
  XP ou combos): são um gestor de estudos, focado na constância e na
  organização da rotina de treino do baixista — o acompanhamento que
  um professor faria com o aluno numa rotina real de prática. Usar
  sempre nomenclatura profissional de gestão de treino nesses cards.

## Modelo de acesso (temporário — grátis por enquanto)
- A Home (#home) tem 3 caminhos: "Estúdio de Criação" (#estudio, atalho
  rápido — monta e testa 1 exercício sem estruturar curso/módulo/aula),
  "Criar Meu Curso" (#gestor, ferramenta completa) e "Modo Prática"
  (#aluno). Nenhum dos 3 tem limite ou trava hoje — todos livres.
- A diferenciação grátis vs. pago (ex.: limitar quantidade de exercícios
  avulsos no Estúdio, travar Criar Meu Curso atrás de conta paga) é uma
  decisão PENDENTE, não esquecida — fica pra quando existir sistema de
  contas/autenticação. Qualquer ticket que mexer nisso antes disso deve
  perguntar antes de assumir qual caminho vira pago.

## Referência de comportamento
- O arquivo referencia/prototipo.html é a ESPECIFICAÇÃO VIVA de todo o
  comportamento: modelo de dados, edição rítmica, digitação, visões,
  regra do corte, bibliotecas, tab. Em caso de dúvida sobre como algo
  funciona, abra e leia o protótipo. Não mude comportamento sem me
  perguntar.
- Os mockups em referencia/ são a direção visual final.

## Guia de estilo visual
- Direção visual: **Vintage Amp / Rack Analógico** — estética de
  amplificador de contrabaixo (couro Tolex + placas de rack metálico),
  não mais o "vidro escuro" das primeiras versões. Reformulação iniciada
  progressivamente, painel por painel — nem todo componente reflete o
  novo estilo ainda.
- Fundo do app: textura de couro (src/assets/fundo_couro.jpg, ladrilhada
  a 300px via `background-repeat:repeat`, importada por `url()` relativo
  no CSS — mesma regra de nunca referenciar assets de src/assets/ por
  caminho de string para public/). Painéis (`.panel`) e a sidebar são
  placas de rack metálico escuro sobre esse couro: gradiente
  `#181b22 → #101216`, borda `rgba(255,255,255,.08)`, raio 8px, sombra em
  camadas (brilho interno no topo, sombra interna embaixo, elevação
  externa) — ver `.panel`/`.sidebar` em estilo.css.
- Logo: src/assets/logo_musicpract.png (wordmark "musicpract" já
  estilizado na própria imagem, arte escura/roxa pra fundo claro — não
  duplicar como texto ao lado, e sem filtro CSS: as superfícies sob as
  logos são claras em todas as rotas desde o redesign light).
- Destaque padrão do app: roxo-azulado da logo, Indigo/Violeta
  `#7c3aed`/`#6366f1` (`--accent`/`--accent-2`/`--accent-dim` em
  estilo.css) — bordas ativas, seleção (nota da matriz cromática, figura
  rítmica, seg buttons, `.ev` da timeline, toggles do Cabeçote etc.) e
  elementos de ação primária usam essa cor em todo o app.
- Laranja #ea580c (`--neon` — o NOME da variável é histórico, do
  verde-neon #39FF14 que ocupava esse papel até o ticket "verde →
  laranja"; renomeá-la tocaria braco.js, protegido) fica RESERVADO para
  nota/posição do braço ativa no áudio: disco da nota tocando/em foco
  (`.cell.playing`/`.cell.foco`), arco de ligado, rastro de slide,
  bloco da timeline tocando (`.ev.playing-ev`) e o playhead. As
  bolinhas de nota inseridas (idle, `.cell.marcada`) usam o degrau
  escuro da mesma família (#c2410c). Nunca usar `--neon` fora desse
  contexto; nunca banalizar essa cor.
- Texto: #f2f2f2 · Secundário: #9a9aa0 · Alerta/cursor de edição: #f0a832
- Bordas arredondadas: 8px em painéis (rack metálico), 8-12px em
  controles
- Fonte: Inter (Google Fonts)
- Tema escuro sempre. Visual de rack de áudio profissional (Ableton/
  Guitar Pro), não mais "estúdio de gravação/vidro".
- Painel "Braço do instrumento" (`.braco-panel`, o card inteiro): é um
  `.panel` comum, sem fundo próprio — a textura fundo_baixo.png fica
  restrita à caixa do braço (`#fretboard`, ver abaixo), não ao card
  inteiro.
- Braço do instrumento: FOTORREALISTA — a foto real de alta qualidade de
  cada visão (`src/assets/baixo_braço_intrumentista01.png` /
  `baixo_braço_aluno_2.0.png`) é o elemento VISÍVEL de verdade
  (`.fb-foto`, background-image dentro de `#fretboard`, sem
  &lt;img&gt; no DOM), preenchendo a caixa de ponta a ponta
  (`background-size:100% 100%` — nunca "cover" aqui, senão a foto
  desalinha da calibração em pixel). NUNCA desenhar corda/traste/nut/
  cabeçote/corpo em CSS/SVG por cima da foto — ver Changelog abaixo
  (regra "inegociável" deste arquivo; um ticket que peça o oposto exige
  confirmação antes de agir, mesmo protocolo já usado nas duas trocas
  de direção anteriores). Bolinhas de notas posicionadas por CÁLCULO —
  nunca em grade fixa e nunca com posição de casa chumbada por número —
  sobre a foto, usando a MESMA calibração que mediu a foto, então nunca
  desalinham dela.
  A calibração (ponto X da pestana, ponto X da casa 21, Y de cada corda
  na pestana e na casa 21) é obtida por inspeção de pixel de cada foto
  e vive em constantes no topo de braco.js (CALIBRACAO) — é a fonte de
  verdade de POSIÇÃO tanto da foto (via `fb.style.aspectRatio` = a
  proporção nativa da imagem) quanto das bolinhas/hitboxes/arcos de
  ligado. A posição de cada casa 1–21 e o leque das cordas nunca são
  hardcoded por casa: são sempre recalculados a partir dessas 2 âncoras
  pela fórmula real de escala de luthieria (ver "Regras de fidelidade
  física"). As bolinhas são ancoradas pelo centro
  (transform: translate(-50%,-50%)), nunca por margem, para que
  left/top correspondam exatamente ao centro da nota e da hitbox de
  clique.
- Zoom/Foco de Casas (Visão Completa/Mão Esquerda/Região Central/
  Agudos/Automático — ver aplicarZoomBraco em braco.js): um único
  `transform:scale()+translate()` CSS no wrapper `.fb-zoom-stage`
  (que envolve foto + bolinhas + mapa completo juntos), independente do
  braço ser foto ou vetor — continua funcionando sobre a foto sem
  mudança nenhuma na fórmula. `estado.fretLo`/`fretHi` nunca mudam com
  o zoom (o Professor sempre pode clicar em qualquer casa).

### Changelog do braço (fotorrealista → vetorial → fotorrealista)
- Até um certo ponto, o braço era uma foto real calibrada por pixel,
  com regra explícita de "NUNCA desenhar corda/traste em CSS". Um
  ticket pediu explicitamente o oposto (braço 100% CSS/SVG, foto só
  como gabarito translúcido de conferência) — confirmado com o usuário
  antes de implementar, por ser mudança direta de uma regra até então
  "inegociável" deste arquivo. Ao longo de algumas tickets o braço
  vetorial ganhou afunilamento anatômico, cabeçote, corpo do
  instrumento, cor de madeira por visão e animação de vibração das
  cordas — a maior parte disso foi então revertida/ajustada porque
  destoava da referência fotográfica real (afunilamento removido,
  depois o braço vetorial inteiro removido). Uma ticket posterior
  pediu a reversão completa de volta pro braço 100% fotográfico
  (mantendo o sistema de Zoom, que é agnóstico a foto-vs-vetor) —
  confirmado com o usuário antes de implementar, pelo mesmo motivo (a
  nota acima já pedia essa checagem explicitamente). A partir daqui,
  fotorrealista voltou a ser a direção válida — se aparecer de novo um
  pedido de braço 100% CSS/SVG, checar se é reversão intencional antes
  de agir (mesmo protocolo).

## Modelo de dados (coração do app — não alterar sem discussão)
- Resolução: 960 ticks por tempo (semínima = TPB). Constante TPB = 960
  (padrão MIDI — divide exato por 2,3,4,5,6,7,8,9... permitindo
  tercinas/quintinas/septinas etc. e compassos compostos sem erro de
  arredondamento perceptível; exercícios salvos gravam o tpb e são
  migrados ao abrir).
- Evento de nota: { string, fret, start, dur, lh, rh, art, ghost } —
  tempos em ticks. lh = dedo mão esquerda ('0'-'4'); rh = mão direita
  (dedo P/I/M/A, palhetada ↓/↑, ou ataque S/Pop/PM); art = articulação
  ME ('slide'|'ligado'|'vibrato'|'bend'); ghost = nota abafada (X).
- Pausa: evento com rest: true (silêncio explícito). Espaço vazio na
  grade = silêncio implícito (ambos válidos).
- Afinação padrão: E1(28) A1(33) D2(38) G2(43) em MIDI. Braço com 21
  casas. Número de cordas e afinação NÃO devem ser hardcoded — preparar
  para 5 cordas e outros instrumentos no futuro.

## Regras de fidelidade física (implementadas e testadas no protótipo)
- Cada corda é monofônica: nota nova na mesma corda CORTA a anterior no
  ponto onde começa (função normalize). Sem mensagens de erro.
- Notas simultâneas em cordas DIFERENTES são permitidas (double stops).
- Delete deixa espaço em branco (grade de tempo preservada);
  Shift+Delete compacta.
- Duas visões do braço, cada uma com sua própria foto e calibração:
  'player' (instrumentista — src/assets/baixo_braço_intrumentista01.png)
  e 'teacher'/aluno (professor de frente —
  src/assets/baixo_braço_aluno_2.0.png). Trocar de visão reconstrói o
  braço inteiro (buildFretboard) e recalcula posições — NUNCA usar
  transform scaleX(-1) para simular a visão espelhada (espelharia
  qualquer marca/texto que a foto tenha, tipo o logo da Fender). A ordem
  das cordas (G em cima no player, E em cima no teacher) é sempre
  resolvida por stringOrder(), igual antes.
- A linha do tempo tem uma faixa por corda (formato tab) e segue a ordem
  de cordas da visão ativa.
- Marcações do braço (inlays de madrepérola nas casas 3,5,7,9,12,15,17,
  19,21): já existem na própria foto — não são desenhadas pelo app.
  Espaçamento real dos trastes: fórmula de escala de luthieria
  d(n) = 1 - 2^(-n/12), usada só para interpolar a POSIÇÃO das
  bolinhas/hitboxes de cada casa 1–21 entre a pestana e a casa 21
  calibradas (ver braco.js) — nunca pra desenhar nada por cima da foto.

## Convenções técnicas
- Vanilla JS com módulos ES + Vite. Sem framework por enquanto.
- Sem localStorage direto espalhado: todo acesso a storage passa pelo
  módulo storage.js (facilita trocar por backend depois).
- Áudio: Web Audio API com scheduler de lookahead (como no protótipo).
- Comentários e nomes de variáveis em português.
- Depois de cada mudança: rodar e testar antes de seguir.