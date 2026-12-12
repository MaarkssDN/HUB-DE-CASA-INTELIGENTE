# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users
- Morador principal (Marcelo), dono da casa e do hub. Usa o painel no próprio aparelho que roda a ponte: um celular Android de entrada, ligado 24/7 na tomada, que ele descreveu como "JA01 Core" (interpretado como Samsung Galaxy A01 Core: tela de 5,3" HD+, cerca de 360 px de largura CSS, 1 GB de RAM, Android Go). Essa interpretação ainda não foi confirmada por ele.
- Também abre o painel pelo navegador de outros aparelhos (PC, outro celular) e de fora de casa pelo Tailscale.
- Papéis previstos pela ponte: admin, morador e visitante (modo visita com PIN).

## Product Purpose
Comandar a casa de verdade num lugar só. As tarefas principais, nas palavras dele:
1. ligar e desligar os dispositivos inteligentes;
2. usar o hub como assistente pessoal por comando de voz;
3. automações;
4. ouvir música.
Sucesso: o morador sabe na hora o que está ligado, comanda por toque ou voz, e nunca é enganado sobre o resultado.

## Positioning
"Sem simulado, sem mock, sem dado inventado." O hub distingue confirmado, enviado sem confirmação e desconhecido, e nunca finge sucesso. Ponte local em Node puro, zero dependências, que roda no próprio celular.

## Operating Context
- O painel é uma página única (`index.html`, cópia idêntica em `hub_inteligente.html`) servida pela ponte (`ponte.js`) em `http://127.0.0.1:8099`, instalável como PWA, com tempo real por SSE.
- Integrações reais: Home Assistant, MQTT/Zigbee2MQTT, Shelly, Hue, ESPHome, Kasa, Tuya Cloud, Roku, eWeLink DIY, IFTTT, webhook, Spotify, Google Home e Gemini opcional com fallback local.
- O aparelho principal é fraco: GPU e memória limitadas, e ele também roda a ponte. Desempenho é requisito de primeira classe.

## Capabilities and Constraints
- Capacidades existentes a preservar: grade de dispositivos com ligar/desligar, favoritos e timers; cenas; filtro por cômodo; busca global; barra de assistente (texto e voz, Ctrl+K); música (Spotify), TV (Roku); automações; energia; rotinas, alarmes, modos e presença; notas, compras e lembretes; modo visita; acessibilidade (fonte grande, alto contraste); configurações e backup.
- Sem dependências novas no front: HTML, CSS e JS inline, sem build.
- Os testes existentes (`npm test`, `npm run lint`) cobrem a ponte; o painel não tem testes de UI.
- Nenhum dado fictício na interface: estado desconhecido aparece como desconhecido, casa vazia aparece vazia com o passo de configuração.

## Brand Commitments
- Nome: Hub de Casa Inteligente.
- O Marcelo liberou mudar a identidade visual inteira ("pode mudar tudo, me surpreenda"). Não há cores, fonte ou logo obrigatórios.

## Evidence on Hand
- Nenhum dado de exemplo para a interface: tudo vem da ponte. Não inventar dispositivos, consumo ou leituras.
- Estado inicial registrado em `docs/redesign/ONDA-01-ESTADO-INICIAL.md`.

## Product Principles
1. Verdade antes de aparência: o visual mostra confirmado, não confirmado e desconhecido de forma distinta.
2. O que está ligado agora vem antes de tudo; relógio e enfeites ficam em segundo plano.
3. Toque e voz são caminhos iguais; toda resposta falada tem um equivalente visual.
4. Leve o bastante para rodar bem num celular de entrada que também é o servidor.
5. Ações que afetam a casa inteira pedem cuidado: nada destrutivo a um toque acidental.

## Accessibility & Inclusion
WCAG 2.2 AA, navegação por teclado, alvos de toque de 44 px, `prefers-reduced-motion`, temas claro e escuro, fonte grande e alto contraste funcionando de verdade.
