# Hub de Casa Inteligente

Painel + ponte local para comandar a casa de verdade — **sem simulado, sem
mock, sem dado inventado**. Se um aparelho não está configurado ou não
responde, o hub mostra isso; nunca finge sucesso.

## O que ele controla (integrações reais)

- **Home Assistant** (REST, token do usuário) — e, por ele, Matter, Zigbee, Z-Wave e o resto do seu HA
- **MQTT e Zigbee2MQTT** (cliente MQTT 3.1.1 próprio, zero dependências)
- **Shelly** (RPC local Gen2+ e Gen1, com medição de energia real)
- **Philips Hue** (bridge local, pareamento pelo botão físico)
- **ESPHome** (web server REST) e **TP-Link Kasa** (protocolo local, com emeter)
- **Tuya Cloud** (Positivo Casa Inteligente, Izy Smart), **Roku** (ECP),
  **eWeLink DIY** (LAN), **IFTTT** Webhooks e webhook genérico
- **Spotify** (OAuth PKCE + player), **Google Home** (cloud-to-cloud),
  **Gemini** opcional para linguagem natural, com fallback local honesto

## Brilho e cor das luzes

Em **Dispositivos**, **Iluminação** ou **Só controles**, use **Brilho** para escolher de 1% a 100% ou **Cor** para selecionar uma amostra ou cor personalizada. **Aplicar** acende a lâmpada com o ajuste. A prévia reutiliza a última escolha desta sessão. Para apagar, use **Desligar**.

O dispositivo precisa estar cadastrado na ponte. Os ajustes funcionam com entidades `light.` do Home Assistant, Philips Hue, ESPHome com `"tipoEntidade": "light"` e lâmpadas Zigbee2MQTT. Para identificar uma lâmpada Zigbee2MQTT sem indicação no nome, use também `"tipoEntidade": "light"`. O modelo precisa aceitar o comando escolhido.

Em `ponte.config.json`, use `"ajustesLuz": ["brilho"]` no dispositivo que permite apenas regular intensidade. Use `"ajustesLuz": []` para exibir apenas ligar e desligar. Sem esse campo, a ponte oferece brilho e cor nas integrações de iluminação acima.

## Como rodar

Requer Node.js 18+. Nenhuma dependência para instalar.

```bash
node server.js        # ou: npm start  |  Windows: iniciar.bat  |  Docker: docker compose up -d
```

Na primeira execução a ponte cria `ponte.config.json` com um token e a casa
**vazia** — cadastre seus dispositivos de verdade (guia completo em
[docs/GUIA-INSTALACAO.md](docs/GUIA-INSTALACAO.md)) e abra
`http://127.0.0.1:8099`, colando o token em Configurações.

Para acessar de fora de casa, **não abra porta no roteador**: use Tailscale ou
Cloudflare Tunnel (passo a passo no [LEIA-ME.md](LEIA-ME.md)).

## Segurança em uma frase

Nenhum segredo vai para a página; token por papel (admin/morador/visitante),
ticket de uso único para tempo real, rate limit, backup só para admin.
Detalhes em [SECURITY.md](SECURITY.md).

## Testes

```bash
npm test   # suíte node:test — dublês só dentro dos testes, nunca no produto
npm run lint
```

## Estrutura

- `ponte.js` — servidor/API/automações (entry: `server.js`)
- `index.html` / `hub_inteligente.html` — painel (arquivos idênticos)
- `src/integracoes/` — um módulo por integração, zero dependências
- `google-home.js` — cloud-to-cloud do Google Home
- `tests/` — suíte executável
