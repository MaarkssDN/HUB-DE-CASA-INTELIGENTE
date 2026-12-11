# Os 50 itens novos — onde cada um vive e seu estado real

Estado em 2026-12-11. "Implementado" = código no repositório + teste executado
quando aplicável. Hardware físico do Marcelo ainda não foi exercitado — isso
depende dos aparelhos e credenciais dele, e está dito em cada linha.

## Integrações (1–10)
1. Home Assistant REST — `src/integracoes/home-assistant.js`, via `home-assistant`. Implementado + testado.
2. MQTT 3.1.1 próprio — `src/integracoes/mqtt.js`, via `mqtt`. Implementado + testado (broker de teste na suíte).
3. Matter — via Home Assistant (entidade Matter aparece como entidade HA). Depende do HA do usuário.
4. Zigbee2MQTT — `src/integracoes/zigbee2mqtt.js`, via `zigbee2mqtt`. Implementado + testado.
5. Z-Wave — via Home Assistant (entidade Z-Wave JS no HA). Depende do HA do usuário.
6. ESPHome REST — `src/integracoes/esphome.js`, via `esphome`. Implementado + testado.
7. Shelly local Gen1/Gen2 — `src/integracoes/shelly.js`, via `shelly`. Implementado + testado.
8. TP-Link Kasa local — `src/integracoes/kasa.js`, via `kasa`. Implementado + testado. (Tapo: via Home Assistant.)
9. Tuya Cloud — já existia, endurecida (timeout, encoding, expiração). Via `tuya`.
10. Philips Hue local — `src/integracoes/hue.js`, via `hue`, pareamento pelo botão físico. Implementado + testado.

## Dispositivos (11–20) — via integrações acima, estado honesto
11. Iluminação on/off + brilho (Hue/HA/Google Brightness). Implementado.
12. Tomadas com energia medida (Shelly/Kasa/Tuya/HA) — `/api/energia` separa medida de estimativa declarada.
13. Clima/termostato — entidade HA (`climate`) liga/desliga por serviço; setpoint/modo fino fica no HA (parcial).
14. Persianas — entidade HA (`cover`) abre/fecha (`open_cover`/`close_cover`); posição percentual fica no HA (parcial).
15. Fechaduras — entidade HA (`lock`) com `lock`/`unlock` corretos; papel morador+ e auditoria.
16. Câmeras — entidade HA (`camera`) liga/desliga; snapshot/stream no HA do usuário (parcial).
17. Presença/movimento — sensores via HA/MQTT/Zigbee2MQTT + presença de pessoas (`/api/presenca`).
18. Vazamento — sensor HA configurado em `sensores[]`: leitura no painel + alerta (histórico, SSE e webhook) quando o estado casa com `alertaQuando`.
19. Fumaça/CO — idem ao item 18 (sensor binário HA + alerta).
20. Qualidade do ar — sensores HA/ESPHome com leitura exibida no painel (aba Sistema) ou erro honesto.

## Automação (21–30)
21. Regras gatilho→condição→ação — automações com horário, dias, condição de estado e alvo cena/dispositivo.
22. Cenas com resultado por passo (falha parcial é reportada, HTTP 207).
23. Nascer/pôr do sol — `src/solar.js` (NOAA) + automação tipo `solar` com deslocamento.
24. Presença chegar/sair — `POST /api/presenca` (geofence do celular via Atalhos/Tasker) dispara cenas configuradas.
25. Energia com tarifa configurável e custo sobre medição real.
26. Modo férias — presença simulada declarada, só luzes reais configuradas, intervalo sorteado uma vez.
27. Rotinas acordar/dormir — cenas + automação solar/horário (transição gradual depende do aparelho/HA).
28. Zonas de segurança — cenas de armar/desarmar + papéis de acesso; PIN é do alarme/HA do usuário.
29. Notificações — webhook configurável (`notificacoes.webhookUrl`) em falhas; lembretes com Notification API.
30. Voz — Web Speech no painel, Google Home cloud-to-cloud, webhook de entrada para assistentes.

## Plataforma (31–40)
31. Papéis admin/morador/visitante com tokens separados.
32. Auditoria — histórico persistido (500 itens) com autor e papel.
33. Backup/restauração reais — `/api/backup` e `/api/backup/restaurar` (admin, com aviso de segredos).
34. Exportação/importação — o backup é JSON aberto, restaurável.
35. Saúde das integrações — `/api/integracoes` com checagem real e latência.
36. Descoberta LAN — SSDP (Roku + genérico com LOCATION/USN); eWeLink não anuncia, dito na resposta.
37. Logs estruturados recentes — `/api/logs` (300 linhas em memória) + histórico persistido.
38. Métricas Prometheus — `/api/metricas`; saúde mínima pública em `/api/saude`.
39. API documentada — `/api/openapi.json` + guia; chaves = tokens por papel revogáveis trocando no config.
40. Tempo real — SSE com ticket de uso único, reconexão com backoff e selo de conexão.

## Experiência e qualidade (41–50)
41. PWA instalável (manifest + service worker sem segredos em cache).
42. Acessibilidade — teclado, aria-pressed/selected, foco no modal, labels.
43. pt-BR completo.
44. Tema claro/escuro persistido.
45. Busca global (dispositivos, cenas, automações).
46. Favoritos por painel com filtro.
47. Energia do dia medida/estimada declarada separadas; histórico de estados via HA quando configurado.
48. Alertas de manutenção — saúde das integrações + notificação de falha; bateria via sensor HA/Zigbee.
49. Info/firmware — `/api/dispositivo/info` (Shelly/Kasa/HA/Tuya) ou 501 honesto.
50. Entrega — Docker/Compose, CI (Node 18/20/22), suíte `npm test`, guia de instalação.

## O que NÃO foi fingido
- Nenhum aparelho de exemplo, nenhum estado presumido como leitura, nenhuma
  energia estimada por nome, nenhum sucesso sem comando real.
- Itens que dependem de hardware/conta do Marcelo (Matter, Z-Wave, câmera,
  fechadura, sensores) entram pela integração real correspondente e só
  mostram dado quando o aparelho responde.
