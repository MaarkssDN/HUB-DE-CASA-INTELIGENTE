# PRODUCT.md — Hub de Casa Inteligente

## Missão do Produto
Central de gerenciamento residencial inteligente e ponte local zero-dependências para comandar dispositivos reais da casa, sem simulado, sem mock e sem dados inventados. O que não foi lido de um aparelho real permanece explicitamente sinalizado como desconhecido ou sem medição.

## Público-Alvo e Contextos de Uso
- **Morador / Administrador**: controla iluminação, tomadas, climatização, TV Roku, mídia (Spotify, Rádio FM, Podcasts, Amazon Music), automações por horário, timers, energia medida, presença, sensores, backup e configurações da ponte.
- **Visitante / Modo Visita**: acesso restrito a controles cotidianos (dispositivos e mídia), ocultando configurações administrativas e diagnóstico do sistema.
- **Dispositivos-alvo**: desktops e tablets de parede (1440px–1024px) e smartphones em uso diário (360px–430px), em ambientes claros (dia) e escuros (noite), com suporte a alto contraste e fonte ampliada.

## Escopo Real Validado no Código
- **Backend / Ponte (`ponte.js`, `server.js`, `google-home.js`, `src/integracoes/*`)**:
  - Integrações reais: Home Assistant, MQTT/Zigbee2MQTT, Shelly (Gen1/Gen2+), Philips Hue, ESPHome, TP-Link Kasa, Tuya Cloud, Roku ECP, eWeLink DIY, IFTTT, Webhook genérico, Spotify PKCE, Google Home Cloud-to-Cloud, Gemini opcional (servidor).
  - Segurança: token por papel (`admin`, `morador`, `visitante`), comparação em tempo constante, ticket SSE de uso único, rate limit, backup restrito a admin, sem exposição de segredos no HTML.
- **Painel Web (`index.html` e espelho idêntico `hub_inteligente.html`)**:
  - Controle de dispositivos por cômodo e favoritos, estados honestos (`confirmado` / `não confirmado` / `desconhecido`), botões explícitos `Ligar`/`Desligar` e sleep timers.
  - Cenas rápidas (`Bom dia`, `Modo cinema`, `Boa noite`, `Sair`, `Tudo ligado`).
  - Barra de comando natural (Gemini na ponte ou NLP local honesto) e controle por voz / escuta contínua.
  - Painéis contextuais: Mídia (Spotify, Amazon Music, Rádio FM, Podcasts, Notícias, Sons para dormir, Equalizador, Voz/Rotinas, Gráfico de energia medida, Câmera), TV (controle Roku + apps), Automações (timers, CRUD de automações, energia medida vs estimativa declarada, Modo Férias, histórico), Sistema (saúde das integrações, presença, sensores, backup/restauração, logs), Notas (lista sincronizada na ponte, lembretes com aviso falado, agenda/remédios/treino/receita/cofre/QR/modo visita/acessibilidade).

## Princípios Inegociáveis
1. **Honestidade operacional**: nunca fabricar métricas, temperaturas, consumo ou estados de dispositivos.
2. **Zero dependências externas no runtime Node.js**: manter `node server.js` executável sem `npm install`.
3. **Paridade entre `index.html` e `hub_inteligente.html`**: ambos permanecem idênticos para uso via ponte local ou hospedagem estática.
4. **Acessibilidade WCAG 2.2 AA e privacidade**: sem vazamento de credenciais no cliente, navegação integral por teclado e suporte real a `prefers-reduced-motion`, alto contraste e fonte grande.
