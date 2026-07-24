# Bass Teacher Pro

Ferramenta de ensino para professores de baixo criarem exercícios visuais
que o aluno assiste "como numa aula ao vivo".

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

## Referência de comportamento
- O arquivo referencia/prototipo.html é a ESPECIFICAÇÃO VIVA de todo o
  comportamento: modelo de dados, edição rítmica, digitação, visões,
  regra do corte, bibliotecas, tab. Em caso de dúvida sobre como algo
  funciona, abra e leia o protótipo. Não mude comportamento sem me
  perguntar.
- Os mockups em referencia/ são a direção visual final.

## Guia de estilo visual
- Fundo: #0a0a0b · Painéis: #161618 e #1d1d20 · Bordas: #2a2a2e
- Destaque: verde neon #39FF14 — USADO SOMENTE para nota ativa, seleção
  e elementos de ação primária. Nunca banalizar o neon.
- Texto: #f2f2f2 · Secundário: #9a9aa0 · Alerta/cursor de edição: #f0a832
- Bordas arredondadas: 16px em painéis, 8-12px em controles
- Fonte: Inter (Google Fonts)
- Tema escuro sempre. Visual premium de estúdio de gravação.
- Braço do instrumento: fotorrealista. Renderizado como background-image
  CSS do próprio #fretboard (uma foto por visão, importada como módulo
  ES em src/assets/ — nunca referenciada por caminho de string para
  public/ — para o bundler resolver e empacotar a URL final de forma
  permanente), background-size:100% 100% — nunca um elemento &lt;img&gt;
  no DOM, para não haver alt text nem elemento solto na tela), com
  bolinhas de notas
  posicionadas por CÁLCULO sobre a foto — nunca em grade fixa e nunca
  com posição de casa chumbada por número. As cordas de aço da própria
  foto são o único elemento visual de corda: NENHUMA linha de corda é
  desenhada em CSS sobre o instrumento.
  A calibração (ponto X da pestana, ponto X da casa 21, Y de cada corda
  na pestana e na casa 21) é obtida por inspeção de pixel de cada foto
  e vive em constantes no topo de braco.js (CALIBRACAO), para ajuste
  fino rápido caso o enquadramento de uma foto mude. A posição de cada
  casa 1–21 e o leque das cordas nunca são hardcoded por casa: são
  sempre recalculados a partir dessas 2 âncoras pela fórmula real de
  escala de luthieria (ver "Regras de fidelidade física"). As bolinhas
  são ancoradas pelo centro (transform: translate(-50%,-50%)), nunca
  por margem, para que left/top correspondam exatamente ao centro da
  nota e da hitbox de clique.

## Modelo de dados (coração do app — não alterar sem discussão)
- Resolução: 16 ticks por tempo (semifusa = 1 tick). Constante TPB = 16
  (figuras de semibreve a semifusa em ticks inteiros; exercícios salvos
  gravam o tpb e são migrados ao abrir).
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
- Duas visões do braço, cada uma com foto e calibração próprias:
  'player' (instrumentista — src/assets/baixo_braço_intrumentista.jpg)
  e 'teacher'/aluno (professor de frente —
  src/assets/baixo_braço_aluno_2.jpg). Trocar de visão troca a foto
  inteira e recalcula posições — NUNCA usar transform scaleX(-1) para
  simular a visão espelhada (espelharia a marca/logo da foto e
  qualquer texto). A ordem das cordas (G em cima no player, E em cima
  no teacher) é sempre resolvida por stringOrder(), igual antes.
- A linha do tempo tem uma faixa por corda (formato tab) e segue a ordem
  de cordas da visão ativa.
- Marcações do braço (pontos nas casas 3,5,7,9,12,15,17,19): já existem
  na própria foto (inlays reais), não são desenhadas em código.
  Espaçamento real dos trastes: fórmula de escala de luthieria
  d(n) = 1 - 2^(-n/12), usada para interpolar a posição de cada casa
  1–21 entre a pestana e a casa 21 calibradas (ver braco.js).

## Convenções técnicas
- Vanilla JS com módulos ES + Vite. Sem framework por enquanto.
- Sem localStorage direto espalhado: todo acesso a storage passa pelo
  módulo storage.js (facilita trocar por backend depois).
- Áudio: Web Audio API com scheduler de lookahead (como no protótipo).
- Comentários e nomes de variáveis em português.
- Depois de cada mudança: rodar e testar antes de seguir.