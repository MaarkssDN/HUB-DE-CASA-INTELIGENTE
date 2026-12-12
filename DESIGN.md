---
name: Hub de Casa Inteligente
description: Painel da casa que diz com honestidade o que está ligado, ouve comandos de voz e toca música.
colors:
  papel: "#f3f4f2"
  papel-folha: "#ffffff"
  papel-sombra: "#e8eae6"
  tinta: "#16181d"
  tinta-suave: "#4f5560"
  fio: "#d3d6d1"
  fio-forte: "#7d828b"
  chao-noite: "#121419"
  folha-noite: "#1b1e25"
  folha-noite-2: "#242832"
  fio-noite: "#2f343e"
  fio-noite-forte: "#5b616d"
  letra-noite: "#eef0f3"
  letra-noite-suave: "#a6acb7"
  faixa-cobalto: "#1d3fbf"
  cobalto-claro: "#9fb2ff"
  lampada: "#f5c518"
  lampada-lavada: "#fdf3c8"
  vermelho-domingo: "#c8242f"
  vermelho-texto-dia: "#b21f2a"
  vermelho-texto-noite: "#ff6b73"
  verde-ok-dia: "#0f7a4f"
  verde-ok-noite: "#5ad39a"
  veu: "rgba(10,11,14,.72)"
typography:
  numeral:
    fontFamily: "Sofia Sans Extra Condensed, Sofia Sans, system-ui, sans-serif"
    fontSize: "6rem"
    fontWeight: 800
    lineHeight: 0.85
    letterSpacing: "-0.01em"
  numeral-largo:
    fontFamily: "Sofia Sans Extra Condensed, Sofia Sans, system-ui, sans-serif"
    fontSize: "7.5rem"
    fontWeight: 800
    lineHeight: 0.85
    letterSpacing: "-0.01em"
  comodo:
    fontFamily: "Sofia Sans Extra Condensed, Sofia Sans, system-ui, sans-serif"
    fontSize: "1.75rem"
    fontWeight: 800
    lineHeight: 1
    letterSpacing: "0.01em"
  nome:
    fontFamily: "Sofia Sans, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "1rem"
    fontWeight: 700
    lineHeight: 1.2
  icone:
    fontFamily: "Sofia Sans, system-ui, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 400
  icone-grande:
    fontFamily: "Sofia Sans, system-ui, sans-serif"
    fontSize: "1.375rem"
    fontWeight: 400
  corpo:
    fontFamily: "Sofia Sans, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.45
  rotulo-secao:
    fontFamily: "Sofia Sans, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    letterSpacing: "0.04em"
  miudo:
    fontFamily: "Sofia Sans, system-ui, sans-serif"
    fontSize: "0.8125rem"
    fontWeight: 600
    lineHeight: 1.5
  codigo:
    fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace"
    fontSize: "0.8125rem"
    fontWeight: 400
    lineHeight: 1.5
rounded:
  sm: "4px"
  md: "6px"
  full: "999px"
spacing:
  s1: "4px"
  s2: "8px"
  s3: "12px"
  s4: "16px"
  s5: "24px"
  s6: "32px"
  alvo: "44px"
components:
  botao:
    textColor: "{colors.tinta}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  botao-primario:
    backgroundColor: "{colors.faixa-cobalto}"
    textColor: "{colors.papel-folha}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  botao-perigo:
    backgroundColor: "{colors.vermelho-domingo}"
    textColor: "{colors.papel-folha}"
    rounded: "{rounded.sm}"
    padding: "0 16px"
    height: "44px"
  selo-ligado:
    backgroundColor: "{colors.lampada}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.sm}"
    padding: "2px 6px"
  cena:
    backgroundColor: "{colors.papel-folha}"
    textColor: "{colors.tinta}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  cena-armada:
    backgroundColor: "{colors.vermelho-domingo}"
    textColor: "{colors.papel-folha}"
    rounded: "{rounded.md}"
    padding: "0 12px"
    height: "44px"
  faixa:
    backgroundColor: "{colors.faixa-cobalto}"
    textColor: "{colors.papel-folha}"
    padding: "8px 16px"
---

# Design System: Hub de Casa Inteligente

<!-- Gerado na Onda 05 pelo modo scan de `impeccable document`, a partir dos tokens reais de index.html.
     A direção foi escolhida na Onda 02 com a liberdade dada por Marcelo ("pode mudar tudo, me surpreenda")
     e está no contrato de .impeccable/surfaces/index-html.md. Os nomes das cores são deste projeto. -->

## Overview
**Creative North Star: "A folhinha de padaria"**

O painel é a folhinha de parede da padaria: a folha de cima responde a uma pergunta só, "o que está
ligado na casa agora", com um numeral enorme e condensado, do jeito que a folhinha responde "que dia é
hoje". Em cima dela vai a faixa do patrocinador, em cobalto. Embaixo, a casa em linhas impressas, por
cômodo, como os dias do mês.

Recusa o padrão da categoria: painel escuro de vidro, relógio gigante, ladrilhos com brilho neon.
Aqui não há blur, glow nem gradiente decorativo. A tinta sobre papel faz o trabalho, e cada cor tem
um significado que não muda de tela para tela.

O produto não inventa estado. O desenho existe para mostrar a diferença entre o que o aparelho
confirmou, o que foi só enviado e o que o hub não sabe.

**Key Characteristics:**
- Um numeral dominante por tela (quantos aparelhos estão ligados).
- Fios finos de impressão no lugar de cartões e sombras.
- Três estados de aparelho com três formas: sólido, tracejado e hachurado.
- Cor com significado fixo: cobalto é a casa, amarelo é ligado, vermelho é alerta.
- Ícones SVG de traço, nunca emoji nem glifo.

## Colors
Papel e tinta, com três cores impressas que significam sempre a mesma coisa.

### Primary
- **Faixa cobalto** (#1d3fbf): faixa do topo, botão primário e cor da marca no `theme-color`. Texto em cima dela é sempre branco (#ffffff).
- **Cobalto claro** (#9fb2ff): a mesma família como tinta no tema escuro: foco, aba ativa, barra de atalho ativa, controles de faixa (`range`, `checkbox`).

### Secondary
- **Lâmpada** (#f5c518): só quer dizer "ligado". Preenche o selo de estado confirmado e a estrela de favorito. Texto em cima é tinta (#16181d), nunca branco.
- **Lâmpada lavada** (#fdf3c8 no dia, `rgba(245,197,24,.12)` à noite): fundo da linha de um aparelho ligado e do selo ligado sem confirmação.

### Tertiary
- **Vermelho de domingo** (#c8242f): preenchimento de alerta, toast de erro, botão perigoso e cena armada esperando o segundo toque. Como texto, usa #b21f2a no dia e #ff6b73 à noite.
- **Verde de conferido** (#0f7a4f no dia, #5ad39a à noite): só o selo "conectado".

### Neutral
- **Papel** (#f3f4f2) e **folha** (#ffffff): chão e superfícies do dia. **Papel sombra** (#e8eae6) para a segunda camada.
- **Tinta** (#16181d) e **tinta suave** (#4f5560): texto principal e secundário do dia.
- **Fio** (#d3d6d1) e **fio forte** (#7d828b): linhas divisórias e bordas de controle.
- **Chão da noite** (#121419), **folha da noite** (#1b1e25, #242832), **fios da noite** (#2f343e, #5b616d), **letra da noite** (#eef0f3, #a6acb7): o mesmo papel em negativo.
- **Véu** (`rgba(10,11,14,.72)`): só atrás do diálogo de configurações.
- **Alto contraste**: preto e branco puros, foco amarelo (#ffd400) à noite e preto no dia.

### Named Rules
**The Lamp Rule.** Amarelo só aparece onde algo está ligado ou marcado como favorito. Nada decorativo é amarelo.

**The Sunday Rule.** Vermelho só aparece para erro, ação destrutiva ou cena armada. Se não precisa de atenção agora, não é vermelho.

**The Ink-on-Lamp Rule.** Sobre amarelo e lâmpada lavada o texto é sempre tinta escura, em qualquer tema.

## Typography
**Display Font:** Sofia Sans Extra Condensed (com Sofia Sans e system-ui de reserva). Numerais e nomes de cômodo, como a tipografia de folhinha.
**Body Font:** Sofia Sans (com system-ui, -apple-system, Segoe UI, Roboto). Tudo o mais.

As duas são servidas pelo próprio hub (`assets/fonts/*.woff2`, ~40 KB no total, com preload e `font-display:swap`). Nenhuma requisição a CDN.

### Hierarchy
- **Numeral** (800, 6rem; `numeral-largo` 7.5rem a partir de 1000px; linha .85; tabular): o número de aparelhos ligados, um por tela.
- **Cômodo** (800, 1.75rem condensada, maiúsculas): título de cada grupo de aparelhos.
- **Nome** (700, 1rem, linha 1.2): nome do aparelho na linha.
- **Corpo** (400, 1rem, linha 1.45): texto corrido, campos.
- **Rótulo de seção** (700, .875rem, maiúsculas, espaçamento .04em): títulos dos blocos do painel lateral. É um rótulo, não manchete.
- **Miúdo** (600, .8125rem): selos de estado, dicas, metadados, legenda da fala.
- **Ícone** (1.125rem) e **ícone grande** (1.375rem): o tamanho do SVG segue o `font-size` do botão (ícones em `em`). Ícone grande só no quadrado de 40px da linha de aparelho.
- **Código** (monoespaçada do sistema, .8125rem): o JSON de dispositivos nas configurações e trechos de `code`.

### Named Rules
**The One Numeral Rule.** Só um número grande por tela. Relógio, temperatura e contagens ficam no corpo ou no miúdo.

**The Label Rule.** O detector aponta "hierarquia plana" porque o rótulo de seção (.875rem) fica perto do corpo. Isso é intencional: no painel lateral a hierarquia vem do peso, das maiúsculas e do fio acima de cada bloco. A escala grande está na folha (numeral) e nos cômodos.

## Layout
- **Celular primeiro (~360px):** faixa, folha, barra de comando e cenas no topo; aparelhos por cômodo; painel lateral abaixo; barra de atalhos fixa embaixo (Casa, Música, Voz, Rotinas, TV) com 60px de altura.
- **600px:** a folha vira três colunas (numeral, notas, rodapé à direita); configurações abrem como diálogo central.
- **1000px:** duas colunas (`1.5fr` aparelhos e `minmax(340px,1fr)` painel lateral fixo), largura máxima 1400px; a barra de atalhos some e o numeral cresce.
- **Ritmo de espaço:** 4, 8, 12, 16, 24, 32px (`--s1` a `--s6`). Blocos do painel separados por um fio e 12px.
- **Alvo de toque:** 44px (`--alvo`) para todo controle, inclusive botões pequenos.

## Elevation & Depth
Sem sombras. A profundidade vem de camadas tonais (papel, folha, papel sombra) e de fios de 1px. O único véu é o fundo do diálogo de configurações (`rgba(10,11,14,.72)`), que existe para tirar o foco do painel.

### Named Rules
**The Printed Rule.** Separação é fio, nunca sombra, blur ou brilho.

## Shapes
Cantos quase retos: 4px (`--radius-sm`) em botões, selos e campos; 6px (`--radius`) em cenas, ícones de aparelho e toasts. Círculo só no botão de microfone (48px), nos controles do player de música, no interruptor e na barra fina de progresso (`full`, 999px). A hachura diagonal (2px de traço a cada 6px) é forma, não enfeite: quer dizer "estado desconhecido".

## Components

### Faixa (`.band`)
O anúncio do patrocinador no topo da folhinha. Cobalto, texto branco, saudação e selo de conexão à esquerda; tema, configurações, tela cheia, cadeado do modo visita e microfone à direita. O microfone é o único botão branco cheio (48px). Foco em branco sobre a faixa.

### Folha (`.folha`)
O numeral de aparelhos ligados, o rótulo "ligados agora", as notas (desligados, sem confirmação, desconhecidos, alertas) e o rodapé com hora, data, tempo e próximo lembrete. Uma virada curta (260ms) quando o número muda; nada com `prefers-reduced-motion`.

### Linha de aparelho (`.device`)
Uma linha impressa por aparelho, não um cartão. Ícone 40px, nome, cômodo e o selo de estado; a linha inteira (56px) liga e desliga. Ferramentas de 44px (favorito, timer) e botões explícitos Ligar/Desligar. Ligado pinta a linha de lâmpada lavada. Com um comando a caminho a linha fica `.busy` com `aria-busy` e ignora novos toques. Estado desconhecido não aciona nada no toque: avisa e leva o foco ao "Ligar".

### Selo de estado (`.state`)
- **Confirmado:** borda sólida; ligado é amarelo cheio com tinta.
- **Enviado, sem confirmação:** borda tracejada (`.st-pend`).
- **Desconhecido:** hachura (`.st-unk`) e texto suave.

### Cena (`.scene`)
Botão de 44px na faixa de cenas, borda fio forte. As cenas que mexem na casa toda (Boa noite, Sair, Tudo ligado) ficam **armadas** no primeiro toque: vermelho cheio com "Toque de novo: desliga N aparelhos" por 4s. Rodando, ficam desabilitadas com `aria-busy`. O resultado é sempre relatado: falhas, sem confirmação ou "nenhum aparelho para comandar".

### Botões (`.btn`)
Borda fio forte, 44px, peso 600. Variantes: **primário** (cobalto), **perigo** (vermelho de domingo), **fantasma** (sem borda até o hover), **pequeno** (texto menor, mesmo alvo de 44px). `aria-pressed="true"` inverte para tinta sobre papel. Desabilitado com 50% de opacidade.

### Abas e barra de atalhos (`.tab`, `.navbar`)
Abas de 48px com sublinhado cobalto na ativa; setas do teclado percorrem só as visíveis. No celular a barra de atalhos marca a aba visível com um fio cobalto em cima (`aria-current`).

### Bloco do painel (`.bloco`)
Uma seção com `h2.section-title` (rótulo de seção) e conteúdo em pilha com 8px de espaço; um fio em cima separa um bloco do outro. Dicas (`.hint`) dentro do bloco não têm margem própria. Auxiliares: `.linha` (fileira que quebra), `.pilha`, `.cresce`, `.rotulo`, `.tag`, `.ponto`, `.empty` e `.empty.curta`.

### Legenda da fala (`.legenda`)
Tudo o que o hub fala aparece escrito por 20s abaixo da barra de comando, com o horário, em `role="status"`.

### Toast (`.toast`)
Tinta sobre papel invertido; erro em vermelho de domingo. Sobe acima da barra de atalhos no celular.

## Do's and Don'ts

### Do:
- **Do** mostrar o estado com forma e não só com cor: sólido, tracejado (`.st-pend`) e hachurado (`.st-unk`).
- **Do** usar lâmpada (#f5c518) com texto tinta (#16181d) para "ligado".
- **Do** manter todo controle com 44px de alvo (`--alvo`), inclusive `.btn.small`.
- **Do** relatar o resultado real de cada comando: confirmado, enviado sem confirmação ou falhou.
- **Do** pedir dois toques antes de uma ação que mexe na casa toda.
- **Do** usar fios de 1px (`--line`, `--line-strong`) para separar, e os tokens de `:root` para toda cor.
- **Do** usar ícones SVG de traço do `<symbol>` da página (`icone('i-...')`).

### Don't:
- **Don't** usar emoji ou glifo como ícone na interface.
- **Don't** usar blur, glow, sombra decorativa, vidro ou gradiente em texto.
- **Don't** usar amarelo ou vermelho como enfeite.
- **Don't** pôr texto branco sobre amarelo ou sobre cobalto claro.
- **Don't** escrever cor crua em estilo inline no JS; use classe ou token.
- **Don't** mostrar um dado que a ponte não deu, nem dizer "pronto" sem retorno.
- **Don't** criar mais de um número grande por tela.
