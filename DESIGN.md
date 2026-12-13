---
name: Hub de Casa Inteligente
description: Painel residencial com desenho arquitetônico em grafite ou creme, com destaques neon.
colors:
  bg-canvas-dark: "#101114"
  bg-canvas-light: "#fff3d8"
  bg-surface-dark: "#1a1c21"
  bg-surface-light: "#fffcf2"
  text-primary-dark: "#cfb5ff"
  text-primary-light: "#4722ad"
  text-secondary-dark: "#91d3ff"
  text-secondary-light: "#55418d"
  btn-primary-bg-dark: "#4220ba"
  btn-primary-bg-light: "#5020d6"
  btn-primary-fg-dark: "#a0fff2"
  btn-primary-fg-light: "#a0fff2"
  c-sky-dark: "#63dcff"
  c-sky-light: "#4320a6"
  c-amber-dark: "#ffdf44"
  c-amber-light: "#823806"
  c-emerald-dark: "#4dffac"
  c-emerald-light: "#005c41"
  c-danger-dark: "#ff7ba6"
  c-danger-light: "#a31151"
typography:
  headline:
    fontFamily: "'Hanken Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "clamp(1.8rem, 3vw, 2.75rem)"
    fontWeight: 700
    lineHeight: 1.2
  card-title:
    fontFamily: "'Hanken Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.2
  body:
    fontFamily: "'Hanken Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "0.96875rem"
    fontWeight: 400
    lineHeight: 1.45
  clock:
    fontFamily: "'Hanken Grotesk', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif"
    fontSize: "1.3rem"
    fontWeight: 600
    lineHeight: 1.45
rounded:
  xs: "12px"
  sm: "18px"
  md: "26px"
  lg: "32px"
  pill: "999px"
spacing:
  space-1: "4px"
  space-2: "8px"
  space-3: "12px"
  space-4: "16px"
  space-5: "20px"
  space-6: "24px"
components:
  button-primary-dark:
    backgroundColor: "{colors.btn-primary-bg-dark}"
    textColor: "{colors.btn-primary-fg-dark}"
    rounded: "{rounded.pill}"
    padding: "0 14px"
  button-primary-light:
    backgroundColor: "{colors.btn-primary-bg-light}"
    textColor: "{colors.btn-primary-fg-light}"
    rounded: "{rounded.pill}"
    padding: "0 14px"
  nav-active:
    backgroundColor: "{colors.bg-surface-dark}"
    textColor: "{colors.c-sky-dark}"
    rounded: "{rounded.pill}"
    padding: "13px 15px"
  command:
    backgroundColor: "{colors.bg-surface-dark}"
    textColor: "{colors.text-primary-dark}"
    rounded: "{rounded.pill}"
    padding: "6px 4px"
  room:
    backgroundColor: "{colors.c-sky-dark}"
    textColor: "{colors.bg-canvas-dark}"
    rounded: "{rounded.pill}"
    padding: "6px 12px"
  panel:
    backgroundColor: "{colors.bg-surface-dark}"
    textColor: "{colors.text-primary-dark}"
    rounded: "{rounded.md}"
    padding: "20px"
---

# Design System: Hub de Casa Inteligente

## Overview

**Arquitetura residencial em dois temas**

O desenho vetorial da casa identifica a visão geral. No tema escuro, o traçado azul se destaca sobre o grafite. No claro, a mesma estrutura aparece em linhas violetas sobre creme. Os comandos mantêm a posição nos dois temas.

A busca global fica ao lado dos controles de voz, tema e configurações. As cenas frequentes precedem os controles por dispositivo.

## Colors

Use o azul para seleção e foco, o âmbar para iluminação, o verde para confirmação e o vermelho para falhas. Acompanhe cada estado de texto legível.

## Typography

Hanken Grotesk organiza títulos e controles. Use algarismos tabulares no relógio e JetBrains Mono em código e valores técnicos.

## Layout

A navegação lateral ocupa 222 px. A área principal usa 12 colunas e largura máxima de 1600 px. Até 1300 px, os dispositivos ocupam a linha inteira. Até 1050 px, a navegação passa para a base da tela. Até 780 px, os painéis formam uma coluna.

## Elevation & Depth

Delimite os painéis com borda fina. Reserve sombras para elementos sobrepostos, como a lista de resultados e as janelas de configuração.

## Shapes

Use curvas menores nos controles e maiores nos painéis. Os filtros de cômodo têm extremos arredondados. A ilustração isométrica aparece com uma breve revelação quando o usuário permite movimento.

## Components

- **Botão principal escuro** — Destaca a ação principal em azul elétrico.
- **Botão principal claro** — Usa violeta sobre o fundo creme.
- **Navegação** — Mantém a área atual identificada por aria-current.
- **Comando** — Combina busca e execução pelo atalho Ctrl+K.
- **Filtro de cômodo** — Indica o filtro pressionado por aria-pressed.
- **Painel** — Reúne estado, ação e ajuda no mesmo local.

Os botões desativados usam fundo e texto secundários. O foco de teclado tem contorno de 2 px com afastamento de 2 px.

## Do's and Don'ts

### Do:

- Mantenha visível a diferença entre uma leitura medida e uma estimativa.
- Ofereça uma ação de cadastro quando a lista de dispositivos estiver vazia.

### Don't:

- Não apresente a ilustração da casa como telemetria.
- Não interprete um comando enviado como confirmação do aparelho.

## Só controles

O botão junto à busca alterna entre o painel e os mesmos controles de aparelhos, Spotify, rádio e TV. Até 780 px, os três grupos ficam na barra inferior ou no topo em paisagem a partir de 620 px. Os cartões aceitam zoom de 90%, 100%, 110% e 125%. O tamanho da barra de navegação permanece fixo.

A paleta neon destaca seleção, ações e regiões. Os emojis acompanham nomes legíveis. As animações curtas de entrada e acionamento respeitam a preferência de movimento reduzido. O ponto verde do botão Tela aparece somente enquanto o navegador mantém a tela ligada.

Os títulos usam violeta, azul, verde ou rosa. Os fundos saturados recebem texto menta, índigo ou amarelo. Os cartões têm cantos de 26 px e os comandos usam botões arredondados. Cada toque produz um pulso curto. A preferência de movimento reduzido desativa esse efeito.
