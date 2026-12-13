---
name: Hub de Casa Inteligente
description: Painel residencial vivo em grade Bento de 12 colunas com múltiplos cards coloridos lado a lado para controle em 1 clique e contraste WCAG 2.2 AA.
colors:
  canvas-dark: "#0b1120"
  topbar-dark: "#10192e"
  surface-dark: "#141f38"
  surface-dark-2: "#1c2b4a"
  canvas-light: "#eaf0f8"
  surface-light: "#ffffff"
  ink-light: "#eef4ff"
  ink-light-muted: "#a8bbd9"
  ink-dark: "#0f1b33"
  ink-dark-muted: "#3d5275"
  ocean-sky-dark: "#38bdf8"
  ocean-sky-light: "#0369a1"
  solar-amber-dark: "#fbbf24"
  solar-amber-light: "#b45309"
  living-emerald-dark: "#34d399"
  living-emerald-light: "#047857"
  electric-coral-dark: "#fb923c"
  electric-coral-light: "#c2410c"
  royal-violet-dark: "#a78bfa"
  royal-violet-light: "#6d28d9"
  berry-rose-dark: "#f472b6"
  berry-rose-light: "#be185d"
  signal-danger-dark: "#fb7185"
  signal-danger-light: "#be123c"
typography:
  headline:
    fontFamily: "Hanken Grotesk, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "1.5rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  card-title:
    fontFamily: "Hanken Grotesk, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: "-0.02em"
  body:
    fontFamily: "Hanken Grotesk, -apple-system, BlinkMacSystemFont, Segoe UI, Roboto, sans-serif"
    fontSize: "0.96875rem"
    fontWeight: 400
    lineHeight: 1.45
  telemetry-mono:
    fontFamily: "JetBrains Mono, ui-monospace, SFMono-Regular, Menlo, Consolas, monospace"
    fontSize: "1rem"
    fontWeight: 600
    fontFeature: "tnum"
rounded:
  xs: "6px"
  sm: "10px"
  md: "16px"
  lg: "20px"
  pill: "999px"
spacing:
  space-1: "4px"
  space-2: "8px"
  space-3: "12px"
  space-4: "16px"
  space-5: "20px"
  space-6: "24px"
---

# Design System: Hub de Casa Inteligente

## Overview

**Creative North Star: "Painel Vivo Multi-Cards (1-Clique)"**

Interface de painel residencial de parede em grade Bento de 12 colunas: todos os 8 domínios operacionais aparecem lado a lado na mesma tela para execução em 1 clique, com identidade cromática própria por área (sem aparência monocromática preto-e-branco) e honestidade operacional radical (zero dados simulados).

**Key Characteristics:**
- Todos os cards principais visíveis lado a lado por padrão (`Painel completo`), com pílulas de filtro rápido no topo e navegação inferior no celular.
- Identidade de cor por domínio em ambos os temas (Escuro Meia-Noite e Claro Azul-Gelo) e modo Alto Contraste (≥ 7:1): Oceano (`Dispositivos` e `Compras/Sistema`), Âmbar Solar (`Iluminação`), Esmeralda (`Sensores/Presença` e `Spotify/Rádio`), Coral (`Energia`), Violeta (`Automações/Voz` e barra `Ctrl+K`) e Rosa Framboesa (`TV Roku`).
- Iconografia SVG autoral (`1.75px`) em medalhões coloridos + marcadores geométricos de confirmação real (sólido / vazado / tracejado).

## Colors

- **Azul Oceano** (`#38bdf8` escuro / `#0369a1` claro): ações primárias, Dispositivos, filtros ativos e Compras/Sistema.
- **Âmbar Solar** (`#fbbf24` escuro / `#b45309` claro): Iluminação ativa, dispositivos ligados e cena Bom dia.
- **Esmeralda Viva** (`#34d399` escuro / `#047857` claro): Sensores reais, Presença, Spotify, Rádio FM e status online confirmado.
- **Coral Elétrico** (`#fb923c` escuro / `#c2410c` claro): Consumo energético, barras kWh e meta mensal.
- **Violeta Índigo** (`#a78bfa` escuro / `#6d28d9` claro): Automações, temporizadores, barra de comando `Ctrl+K` e microfone.
- **Rosa Framboesa** (`#f472b6` escuro / `#be185d` claro): Controle remoto Roku TV, OK e streaming.

## Layout

- **Topo único (`panel-topbar`):** identidade da casa, filtros de visão rápida, relógio tabular, clima/bateria e controles rápidos (voz, mudo, tema, tela cheia, ajuda, configurações).
- **Faixa 1-Clique (`quick-command-row`):** barra `Ctrl+K` violeta + 5 cenas coloridas lado a lado.
- **Grade Bento (`bento-grid`):** 12 colunas (`span-8` + `span-4` na 1ª linha; `3 × span-4` nas linhas seguintes com altura alinhada `align-items: stretch`), colapsando para 2 colunas no tablet (`≤ 1240px`) e 1 coluna + barra inferior fixa no mobile (`≤ 768px`).
