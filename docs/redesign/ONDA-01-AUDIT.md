# Audit — index.html (Onda 01, antes do redesign)

Data: 2026-12-12. Alvo: `index.html` (idêntico a `hub_inteligente.html`). Avaliação pelo código-fonte; sem navegador no ambiente (Chrome/Chromium indisponível), então nada de pixel ou DOM em execução.

## Notas (0–4)

| Dimensão | Nota | Motivo principal |
|---|---|---|
| Acessibilidade | 2 | Base boa (abas com roving tabindex, modal com trap de foco, aria-pressed, aria-live, reduced-motion). Mas a grade recriada tira o foco do teclado, alto contraste usa tokens inexistentes, fonte grande não age no corpo, contraste falha em pontos e alvos de toque têm 28–31 px. |
| Desempenho | 2 | `backdrop-filter: blur(12px)` em todo cartão e a grade inteira recriada a cada evento SSE, num celular de entrada que também roda a ponte. Fonte externa do Google bloqueia o PWA offline. |
| Temas | 2 | Tokens e tema claro existem, mas as cores de "ligado" são hex fixos, `legend` e `--pulse` do tema claro falham AA, o canvas de energia usa `14px sans-serif` fixo. |
| Responsivo | 2 | Uma única quebra (900 px). No celular o cabeçalho com relógio gigante empurra a grade para baixo; hover "gruda" no toque. |
| Integridade da implementação | 2 | Falsos sucessos ("Desligar tudo", cena "Bom dia"), modo visita com seletor errado e handler duplicado, nome "Marcelo" fixo no código. |

**Total: 10/20.**

## Achados

### P1
- **A1 · Foco perdido ao comandar.** `desenharDispositivos` (l.953) limpa e recria a grade a cada comando e a cada evento SSE; o foco cai no `<body>` e nada anuncia o novo estado.
- **A2 · Alto contraste quebrado.** l.233 redefine `--card`/`--border`, que não existem; no tema claro o resultado chega perto de 2:1.
- **A3 · Fonte grande inerte no texto principal.** `body{font-size:16px}` fixo; o botão só muda o `html`.
- **A4 · Falso sucesso em "Desligar tudo".** l.2592–2605 passa cada aparelho por `executarComandoIA`, que engole erros: conta 0 falhas sempre.
- **A5 · Falso sucesso em "Bom dia".** Sem aparelhos em "Sala"/"Cozinha", o toast sai verde e a voz diz "aplicada".
- **A6 · Modo visita.** Seletor `.tab[data-tab="sistema"]` não casa (abas usam `data-pane="system"`); sair reexecuta o handler de entrar; visita ainda alcança backup, câmera e "Desligar tudo".
- **A7 · Blur em todas as camadas** num aparelho com GPU fraca (l.45, 51, 78, 104).

### P2
- **A8 · Contraste.** Tema claro: `legend` em `--brand #a87b12` dá 3,37:1; `--pulse #d81f3e` em texto pequeno 4,43:1. Escuro: branco sobre `#fb475e` 3,41:1 (`.dpad .ok`, `.device.on.c-pulse`, que ainda leva opacity .8).
- **A9 · Alvos de toque.** `.tool-btn` 30×30, `.room-chip` ~31 px, `.dias label` ~28 px, `.btn.small` ~30 px.
- **A10 · Cores de "ligado" fixas.** `.device.on.c-*` com hex; vermelho e verde colidem com erro e sucesso.
- **A11 · Canvas de energia** sem `role="img"` nem alternativa textual; fonte fixa.
- **A12 · Feedback só por voz** em modos, presença, "Desligar tudo" e "Atualizar hub".
- **A13 · Fonte externa** (Google Fonts) num PWA local/offline.
- **A14 · 105 estilos inline** e 87 emojis como ícones: difícil manter tema e consistência.

### P3
- **A15 · Hover com translate/scale** sem `@media (hover:hover)`.
- **A16 · Glow decorativo** em `.ai-bar:focus-within` (a borda já marca o foco).
- **A17 · QR de visita** gerado em serviço externo, sem `onerror`, enviando o endereço do hub a terceiros.
- **A18 · Popover de timer** com `role="menu"` sem itens de menu; Esc não devolve o foco.
