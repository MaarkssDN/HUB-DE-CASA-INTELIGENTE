# Onda 03 — distill, clarify, adapt, animate, delight

Base: `38341b8` (Onda 02). Arquivos: `index.html` e `hub_inteligente.html` (cópia idêntica).

## O que mudou

### Distill (arquitetura do painel lateral)
Antes, a aba Música tinha um card "Voz e rotinas" com 40 controles misturados (alarmes,
modos da casa, gráfico de energia, câmera, irrigação). As abas Notas e Sistema também
misturavam assuntos (atualizar o hub ficava em "Vida"). Agora cada aba tem um assunto só:

| Aba | Blocos |
|---|---|
| Música | Spotify (com "Letra da música"), Rádio FM (anterior/próxima/gravar e volume), Amazon Music, Podcasts e outros serviços, Sons para dormir |
| **Voz** (nova) | Como o hub ouve (escuta contínua, palavra de ativação, voz, velocidade e o selo do interpretador), O hub fala (briefing, previsão, ditar nota, ler texto), Alarmes e timer de dormir |
| TV | Roku, igual, com ícones SVG |
| Rotinas | Casa toda (modos, Cheguei/Saí, Desligar tudo), Timers, Automações, Energia (com gráfico e conta de luz), Modo férias, Histórico |
| Sistema | Integrações, Presença, Sensores, Câmera/jardim/ar, Este aparelho (fonte grande, contraste, modo visita, QR, saúde, atualizar), Backup, Registro da ponte |
| Notas | Lembretes (o título agora fica junto da lista), Compras e notas, Agenda/remédios/treino, Atividade |

Nenhum `id` foi removido: o diff do conjunto de ids antes/depois só mostra ids novos
(`tab-voz`, `pane-voz`, `painel`, `sistema-info` e os títulos `h-*`). Os atributos
`data-som`, `data-modo` e `data-key` ficaram iguais.

Mudança de comportamento declarada: "Atualizar hub" e "Saúde do hub" agora escrevem a
resposta em `#sistema-info` (aba Sistema), não mais em `#vida-info` (aba Notas).

### Clarify (texto e ícones)
- Todos os emojis e glifos unicode usados como ícone saíram da interface (botões, toasts,
  player do Spotify, controle da Roku, listas, busca global). Entraram 20 símbolos SVG no
  mesmo traço do sprite da Onda 02 (play, pausa, anterior, próxima, volume, mudo, gravar,
  lápis, setas do controle etc.).
- "⚙️ Configurações" nas mensagens de erro virou a palavra "Configurações".
- A integração online/offline usa um ponto (`.ponto`, cheio = online) em vez de 🟢/⚪.
- Itens de compra ganham a etiqueta "compra" em vez de 🛒/📝.
- O chip "★ Favoritos" mostra estrela SVG + "Favoritos" (a chave interna do filtro não mudou).
- Títulos dos blocos viraram `<h2>` reais; entrou um `<h1>` só para leitor de tela.
- Dois travessões de prosa trocados por ponto/vírgula. Os "—" que sobraram são marcadores
  de "sem valor" (temperatura, bateria, energia), e ficam de propósito.

### Adapt (celular)
- Barra fixa de atalhos abaixo de 1000px: Casa, Música, Voz, Rotinas, TV, com alvos de 60px
  e respeito à área segura. Casa volta para a folha do dia; as outras abrem a aba e rolam até
  o painel. O atalho marcado segue o que está na tela (IntersectionObserver).
- Os toasts sobem para não ficarem atrás da barra.
- Linhas de controles (`.linha`) quebram com campos que crescem (`.cresce`) em vez de
  larguras fixas.
- Botões de editar/cancelar nas listas de automação e timer passaram a 44×44
  (antes 36px e um com padding de 4px).

### Animate
- Troca de aba com entrada curta (180ms, opacidade + 4px). Já coberto pelo
  `prefers-reduced-motion` global.
- A rolagem dos atalhos usa `smooth` só quando o usuário não pediu movimento reduzido.

### Delight
- O selo do interpretador ("Gemini, na ponte" ou o local) mora agora em "Como o hub ouve",
  onde a pessoa pensa em quem entende o comando.

## Verificação

| Verificação | Resultado |
|---|---|
| `node --check` no script extraído | OK |
| `npm run lint` | OK (exit 0) |
| `npm test` | 48/48 |
| `cmp index.html hub_inteligente.html` | idênticos |
| Diff de ids antes/depois | nenhum id perdido |
| Smoke jsdom (claro e escuro) | sem erros; abas Música, Voz, TV, Rotinas, Sistema, Notas; atalho Voz abre `pane-voz`; Casa marca "casa"; chip Favoritos com SVG; play do Spotify com SVG |
| `impeccable detect` | `evidencias/onda03-detect-depois.json` |

Detector depois da onda:
- `broken-image` ×2 (`#camera-img`, `#qr-visita`): falso positivo, o `src` entra por JS.
  O `onerror` do QR fica para a Onda 04.
- `cramped-padding` em `.folha-rodape`: o padding-top existe (12px); seguimos tratando como
  falso positivo até a captura visual.
- `flat-type-hierarchy` (advisory): os títulos dos blocos são rótulos em caixa alta de 14px
  de propósito; a hierarquia grande fica nos cômodos (h2 de 28px, renderizados por JS e
  invisíveis ao detector estático). Revisar na Onda 05.
- `repeating-stripes-gradient` (advisory): é a hachura semântica de "estado desconhecido".
- `em-dash-overuse` (advisory, 10): são os marcadores de "sem valor".
- Saiu: `skipped-heading` (o h1 agora é seguido por h2).

## NÃO EXECUTADO
- Captura visual antes/depois: este ambiente não tem navegador (download do Chromium
  bloqueado). No PC, com o hub rodando:
  `npx playwright screenshot --viewport-size=360,740 http://127.0.0.1:8099 onda03-360.png`
  e `--viewport-size=1280,800` para o desktop.
- Teste de teclado real e leitor de tela: só a lógica foi exercitada no jsdom.

## Fica para a Onda 04 (harden)
- Confirmar ou desfazer cenas e ações da casa toda (F1); resultado honesto em "Desligar
  tudo" e "Bom dia" (F2/F3); manter o foco depois de redesenhar a lista (F4).
- Modo visita: esconder a aba Sistema não esconde o painel se ele já estiver aberto.
- `onerror` no QR de visita; respostas só faladas precisam de texto visível (F9).
