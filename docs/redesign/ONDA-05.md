# Onda 05 — polish, document

Base: `b422d59` (Onda 04). Arquivos: `index.html`, `hub_inteligente.html` (cópia idêntica),
`DESIGN.md` (novo), `.impeccable/design.json` (novo).

## Polish

Achados P1 da crítica da Onda 01 que ainda estavam abertos e entraram aqui:

- **F11, comando duplo.** Um toque a mais enquanto o comando ia para o aparelho mandava outro
  comando. Agora cada aparelho com comando a caminho fica em `emAndamento`: a linha fica `.busy`
  com `aria-busy="true"` e novos toques são ignorados até a resposta. A linha é redesenhada no
  fim, com ou sem erro.
- **F13, estado desconhecido.** Tocar num aparelho de estado desconhecido gerava toast de erro.
  Agora é um aviso neutro ("Escolha Ligar ou Desligar") e o foco vai para o botão Ligar da linha.
- **F8, configuração em JSON.** "JSON dos dispositivos inválido" não dizia onde. Agora o campo
  fica marcado (`aria-invalid`, borda vermelha de 2px) e recebe o foco. A mensagem diz a linha
  quando o navegador informa a posição, ou o símbolo fora do lugar, ou que o texto acaba antes
  de fechar a lista. Item sem `nome` é apontado pelo número. A marca some ao editar.
- **Alvos de toque.** `.btn.small`, os botões Ligar/Desligar das linhas, os dias da semana das
  automações e o título de bloco (`h2.section-title`) subiram de 36px para 44px (`--alvo`).
  As caixas de seleção das listas foram de 22px para 24px (mínimo do WCAG 2.5.8).
- **Menu de timer.** Título e "Cancelar timer" usavam estilo inline; viraram `.titulo` e
  `.perigo`. "TIMER: TV" virou "Timer de TV".
- **Deriva do sistema.** Com o DESIGN.md escrito, o detector apontou 11 valores fora da escala.
  Sete foram trocados por tokens (tamanhos de ícone para `--t-md`/`--t-lg`, raios de 2px e 3px
  para `--radius-sm` ou 999px, o fundo do `code` no aviso vermelho virou borda, e a linha de
  automação passou a usar `.t-info`/`.t-name`/`.t-time`, as mesmas classes dos timers). Os
  outros quatro eram papéis reais que faltavam no documento (numeral largo, ícone, código e o
  véu do diálogo) e foram documentados.

Não mudou: o achado "hierarquia plana" do detector fica como exceção escrita no DESIGN.md
(The Label Rule). A escala grande da tela está no numeral (96px/120px) e nos cômodos (28px);
o rótulo de seção é um rótulo.

## Document

- `DESIGN.md` na raiz, no formato do Impeccable: frontmatter com 24 cores, 10 papéis de
  tipografia, raios, espaçamento e 7 componentes; seções Overview (North Star "A folhinha de
  padaria"), Colors, Typography, Layout, Elevation & Depth, Shapes, Components e Do's and
  Don'ts.
- `.impeccable/design.json` com metadados das cores (rampas tonais de 8 passos, menos o véu,
  que é translúcido), papéis de tipografia, movimento, breakpoints, 7 componentes em HTML/CSS
  isolados (`ds-*`) e a narrativa copiada do DESIGN.md.
- A linguagem qualitativa (nome da direção, regras) não foi perguntada de novo: veio da direção
  escolhida na Onda 02, com a liberdade que o Marcelo deu ("pode mudar tudo, me surpreenda").

## Verificação

| Verificação | Resultado |
|---|---|
| `node --check` no script extraído | OK |
| `npm run lint` | exit 0 |
| `npm test` | 48/48 passam |
| Fumaça jsdom (escuro e claro) | sem erros; estado desconhecido dá aviso neutro e foco em Ligar; comando a caminho: 1 chamada para 3 toques, linha ocupada com `aria-busy`; JSON ruim aponta o símbolo e marca o campo; item sem nome é apontado; menu de timer com título e classe novos; checagens das ondas anteriores seguem passando |
| `impeccable detect` | 6 achados, os mesmos da Onda 04, já avaliados; os 11 de deriva do DESIGN.md foram resolvidos (`evidencias/onda05-detect-depois.json`) |
| `cmp index.html hub_inteligente.html` | idênticos |
| Captura visual antes/depois | NÃO EXECUTADO: não há navegador neste ambiente |
| Teste em aparelho real (Galaxy A01 Core) | NÃO EXECUTADO |
| Leitor de tela real | NÃO EXECUTADO |
