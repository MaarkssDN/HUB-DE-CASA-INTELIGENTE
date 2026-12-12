# Onda 02 — shape, layout, typeset, colorize, bolder

Direção: **Folhinha de padaria** (calendário de parede de arrancar folha), posição 5 da lista
ranqueada, referência `seed:edbec2d6419f957c`. O sorteio rodou **degradado** (impeccable.style
bloqueado pelo proxy deste ambiente: sem desafiantes nem pranchas de referência).
O contrato de direção fica em `.impeccable/surfaces/index-html.md` (só desenvolvimento).

## O que mudou
- **Tipografia:** Outfit (Google Fonts) saiu. Sofia Sans + Sofia Sans Extra Condensed (OFL,
  `assets/fonts/`), servidas pela própria ponte em `/assets/fonts/*.woff2` com lista fechada de
  nomes. Escala fixa em rem (13/14/16/18/22/28 px e numeral 96 px), então "Fonte grande"
  (que muda o `font-size` do `<html>`) passa a funcionar de verdade.
- **CSP:** `font-src 'self'` e `style-src` sem googleapis; o painel não depende mais de CDN de fonte.
  Service worker `hub-v4` guarda as duas fontes principais para uso offline.
- **Cor:** papel de jornal frio (claro) e chão de tinta (escuro); faixa cobalto `#1d3fbf` no topo;
  amarelo de lâmpada `#f5c518` com texto escuro = ligado; vermelho de domingo só para alerta e
  ação destrutiva. Sem blur, sem gradiente decorativo, sem brilho.
- **Alto contraste** reescrito (antes trocava variáveis que o CSS nem usava).
- **Topo:** faixa (saudação, selo da ponte, tema, tela cheia, configurações, microfone) e a
  **folha do dia**: numeral grande = aparelhos ligados agora, com notas de "sem confirmação" e
  "desconhecido"; data, hora, clima, bateria e próximo lembrete em letra miúda. O relógio
  deixou de dominar a tela do celular.
- **Honestidade do número:** sem leitura de nenhum aparelho, a folha mostra "–" e "estado
  ainda desconhecido"; desconhecido nunca conta como desligado.
- **Dispositivos:** linhas compactas agrupadas por cômodo (com "x de y ligados"), interruptor
  visual, três tratamentos de estado: confirmado (sólido), enviado sem confirmação (tracejado +
  relógio) e desconhecido (hachura + interrogação). Alvos de toque de 44 px.
- **Ícones:** um conjunto único de traço em SVG (sprite inline) no topo, cenas, abas, linhas,
  clima e bateria. O `icone` do JSON só aparece quando o tipo não é reconhecido.
- **Correções que vieram junto:** seletor do modo visita (`data-pane="system"`), `[hidden]` agora
  sempre esconde, promessa rejeitada sem tratamento ao tocar num aparelho, tema do manifesto.

## Mudança de comportamento a conferir
- A cor por aparelho (`"cor"` no JSON) não muda mais a cor do cartão: "ligado" é sempre amarelo
  de lâmpada, para o significado não mudar de aparelho para aparelho. O campo continua aceito.
- Os segundos saíram do relógio (a hora fica na letra miúda da folha).

## Verificação
- `npm run lint` → passou.
- `npm test` → 48/48 (47 antigos + 1 novo: fontes locais e CSP sem CDN).
- Fumaça de DOM com jsdom (fora do repositório, dados de teste só no teste): sem erros de
  script; folha mostra "–" sem leitura e "2 ligados agora / 1 sem confirmação / 1 desconhecido"
  com estados de teste; agrupamento por cômodo e os três selos corretos.
- `impeccable detect` → `docs/redesign/evidencias/onda02-detect-depois.json`. Antes: 4 avisos
  + 1 nota. Depois: o contraste do OK da TV e o brilho da barra de IA sumiram. Ficaram:
  2 imagens "quebradas" (falso positivo: câmera e QR recebem `src` só quando usados, e estão
  `hidden`), 1 "padding apertado" no rodapé da folha (12 px de respiro no celular; a regra
  não considera o padding — revisar na captura), nota de listras (é a hachura de "desconhecido",
  marca de estado, não enfeite) e nota de travessões (vai na Onda 03, texto).
- **NÃO EXECUTADO:** capturas antes/depois e verificação visual. Não há navegador neste
  ambiente (download do Chromium bloqueado). Comando para rodar no PC:
  `npx playwright screenshot --viewport-size=360,740 http://127.0.0.1:8099 depois-360.png`
