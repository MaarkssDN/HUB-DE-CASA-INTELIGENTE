# Guia de instalação — Hub de Casa Inteligente

O hub tem duas peças: o **painel** (a página que você abre no celular ou no
computador) e a **ponte** (um programa Node.js pequeno, sem nenhuma
dependência, que roda num aparelho sempre ligado dentro de casa e executa
os comandos nos dispositivos). A ponte serve o painel, então basta subir a
ponte e abrir o endereço dela no navegador.

**Requisito único:** Node.js 18 ou mais novo (ou Docker, que já traz o Node).
Não há `npm install`: o projeto é Node puro, zero dependências.

**Regra de ouro:** nada aqui é simulado. Sem integração configurada, o hub
não mostra dispositivo inventado — ele mostra o que falta configurar.
Comando só é dado como executado quando a integração responde.

---

## 1. Primeira execução (vale para todos os métodos)

1. Suba a ponte por um dos métodos abaixo.
2. Na primeira vez ela cria o arquivo `ponte.config.json` ao lado do código
   e **imprime um token no terminal**. Esse token é a senha do seu hub:
   guarde-o e não compartilhe.
3. Abra `http://localhost:8099` (ou `http://IP-DO-APARELHO:8099` de outro
   aparelho da mesma rede).
4. No painel, em **Configurações**, cole o token. Pronto: painel e ponte
   estão ligados.
5. No celular, use "Adicionar à tela de início" no navegador para instalar
   o painel como aplicativo (PWA), em tela cheia.

Confira se está tudo de pé com `http://localhost:8099/api/saude`: a resposta
mostra a presença de configuração das integrações (sim/não), sem expor chaves.

---

## 2. Windows

1. Instale o Node.js LTS de <https://nodejs.org> (marque "Add to PATH").
2. Baixe/extraia o projeto numa pasta, por exemplo `C:\hub`.
3. Dê dois cliques em **`iniciar.bat`** — ele sobe a ponte na porta 8099 e
   abre o painel no navegador. Mantenha a janela aberta enquanto usar.
   - Alternativa manual: abra o Prompt de Comando na pasta e rode
     `node server.js`.
4. Se o Firewall do Windows perguntar, permita o Node.js **somente em redes
   privadas**, para o celular alcançar o hub pelo Wi-Fi de casa.
5. Para subir sozinho ao ligar o PC: crie um atalho do `iniciar.bat` em
   `shell:startup` (Win+R) ou uma tarefa no Agendador de Tarefas.

> Não abra o `index.html` direto pelo Explorer (`file://`): integrações com
> login (como Spotify) e a comunicação com a ponte exigem o painel servido
> pela ponte em `http://localhost:8099`.

## 3. Linux (PC, Raspberry Pi, mini PC, NAS)

```bash
# Node 18+ pelo gerenciador da sua distribuição ou de https://nodejs.org
node --version

cd /caminho/do/hub
node server.js        # ou: npm start
```

Para deixar ligado sempre, crie um serviço do systemd (troque usuário e
caminhos pelos seus):

```bash
sudo tee /etc/systemd/system/hub-ponte.service > /dev/null <<'EOF'
[Unit]
Description=Ponte do Hub de Casa Inteligente
After=network-online.target

[Service]
ExecStart=/usr/bin/node /home/SEU-USUARIO/hub/server.js
WorkingDirectory=/home/SEU-USUARIO/hub
Restart=always
User=SEU-USUARIO

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable --now hub-ponte
journalctl -u hub-ponte -f   # acompanhe o log (o token aparece na 1ª vez)
```

## 4. Android (Termux) — celular velho como servidor da casa

1. Instale o **Termux pelo F-Droid** (a versão da Play Store está
   abandonada). Se quiser que o hub suba sozinho ao ligar o celular,
   instale também o **Termux:Boot** (F-Droid).
2. Copie a pasta do projeto para o celular (ou baixe o ZIP do repositório
   e extraia), abra o Termux na pasta e rode:

   ```bash
   bash instalar-android.sh
   ```

   O script instala o Node, copia os arquivos para `~/hub`, gera a
   configuração na primeira execução e prepara a subida automática.
3. Para subir manualmente: `cd ~/hub && ./subir.sh` (o script pede
   *wake-lock* para o Android não matar o processo com a tela apagada).
4. Deixe o celular na tomada e desative a otimização de bateria do Termux
   nas configurações do Android.
5. Acesse de outro aparelho por `http://IP-DO-CELULAR:8099`.

## 5. Docker

Com Docker e o plugin Compose instalados, na pasta do projeto:

```bash
docker compose up -d --build
docker compose logs -f     # na 1ª execução, copie o token do log
```

- Painel em `http://localhost:8099`.
- A configuração (`ponte.config.json`, com o token) e os arquivos de estado
  ficam no **volume nomeado** `hub-casa-inteligente-dados`, montado em
  `/dados` — sobrevivem a `docker compose down` e a rebuilds da imagem.
  Só somem com `docker compose down -v` (não use sem backup!).
- O contêiner roda como usuário sem privilégios, sem capabilities, e tem
  healthcheck em `/api/saude` (`docker compose ps` mostra `healthy`).
- Para editar a configuração: ela está dentro do volume. Use
  `docker compose exec hub cat /dados/ponte.config.json` para ver e copie
  para fora/para dentro com `docker compose cp` se precisar alterar à mão.
- Integrações também podem vir por variáveis de ambiente: descomente os
  exemplos no `docker-compose.yml` ou crie um arquivo `.env` ao lado dele
  (nunca versione segredos reais).

---

## 6. Configurar as integrações

Tudo fica no `ponte.config.json` (gerado na primeira execução) ou em
variáveis de ambiente, que têm prioridade. **Chaves ficam no servidor,
nunca no navegador.** Depois de editar o arquivo, reinicie a ponte.

| Integração | Onde configurar | O que você precisa |
|---|---|---|
| Roku (TV) | `roku.ip` ou `ROKU_IP` | IP da TV na rede local (a TV precisa estar com "controle por rede" ligado). Dispositivos `via: "roku"` usam teclas como `PowerOn`/`PowerOff`. |
| eWeLink / Sonoff DIY | por dispositivo: `via: "ewelink"`, `ip`, `deviceid` | Aparelho em modo DIY na mesma rede; o comando vai direto ao IP dele. |
| Tuya / Positivo / Izy Smart | `tuya.clientId`, `tuya.secret`, `tuya.regiao` ou `TUYA_CLIENT_ID`/`TUYA_SECRET`/`TUYA_REGION` | Projeto em <https://iot.tuya.com> vinculado à sua conta; por dispositivo: `via: "tuya"`, `id` do aparelho e `codigo` (ex.: `switch_1`). |
| IFTTT | `ifttt.chave` ou `IFTTT_KEY` | Chave do Maker Webhooks; por dispositivo: `via: "ifttt"`, `on`/`off` com os nomes dos eventos. |
| Webhook genérico | por dispositivo: `via: "url"`, `on`, `off` | URLs que o seu aparelho/serviço local aceita chamar. |
| Gemini (comando em linguagem natural) | `gemini.chave` ou `GEMINI_API_KEY` | Chave do Google AI Studio. Sem ela, o assistente usa só os comandos locais reconhecidos. |
| Google Home | `google.clientId`/`google.clientSecret` (gerados) | Projeto cloud-to-cloud em <https://console.home.google.com> apontando para o seu endereço HTTPS (túnel); passo a passo no `LEIA-ME.md`. |

Os dispositivos ficam na lista `dispositivos` do `ponte.config.json`, cada
um com `nome`, `local` (cômodo), `icone`, `cor` e o `via` da integração
real que o comanda. Cenas ficam em `cenas`, como sequências de passos
(dispositivo + ação, tecla Roku, evento IFTTT, espera).

> Se uma integração não estiver configurada, o comando para ela **falha com
> erro claro** (ex.: "Tuya não configurada") — o hub não finge que executou.

## 7. Acesso de fora de casa — sem abrir porta no roteador

**Nunca** crie redirecionamento de porta para a 8099: isso expõe sua casa a
varreduras automáticas da internet. Use um destes caminhos:

### Tailscale (mais simples, só os seus aparelhos)

1. Instale o Tailscale no aparelho da ponte e no celular, na mesma conta.
2. Acesse o hub pelo IP do Tailscale do aparelho da ponte:
   `http://100.x.x.x:8099`. Nada fica público.

### Cloudflare Tunnel (endereço HTTPS, qualquer rede)

```bash
cloudflared tunnel login
cloudflared tunnel create casa
cloudflared tunnel route dns casa casa.seudominio.com
cloudflared tunnel run --url http://localhost:8099 casa
```

Ative o **Cloudflare Access** no painel para exigir login por e-mail antes
de chegar ao hub — uma segunda tranca além do token. É esse endereço HTTPS
que o Google Home exige para a integração cloud-to-cloud.

## 8. Backup e restauração

O que importa guardar (contém token e chaves — **cifre o backup**):

- `ponte.config.json` — configuração, dispositivos, cenas, token.
- `ponte.estado.json`, `ponte.timers.json`, `ponte.automacoes.json`,
  `ponte.historico.json`, `ponte.energia.json` — estado e histórico.
- `ponte.google-tokens.json` — vínculos do Google Home.

**Instalação comum:** copie esses arquivos da pasta do hub para um local
seguro. Para restaurar, pare a ponte, copie de volta e suba de novo.

**Docker:**

```bash
# backup do volume para um arquivo tar
docker run --rm -v hub-casa-inteligente-dados:/dados -v "$PWD":/backup \
  alpine tar czf /backup/hub-backup.tar.gz -C /dados .

# restauração (com o serviço parado)
docker compose down
docker run --rm -v hub-casa-inteligente-dados:/dados -v "$PWD":/backup \
  alpine sh -c "cd /dados && tar xzf /backup/hub-backup.tar.gz"
docker compose up -d
```

## 9. Problemas comuns

- **Painel abre mas não comanda:** confira se o token foi colado em
  Configurações e se a ponte está rodando (`/api/saude` responde).
- **Porta 8099 ocupada:** outra cópia da ponte já está rodando, ou troque a
  porta com `PORT=outra node server.js` (e ajuste o compose, se for Docker).
- **Celular não alcança o hub:** mesmo Wi-Fi? Firewall liberou o Node em
  rede privada? Use o IP do aparelho, não `localhost`, no celular.
- **Roku não responde:** TV ligada/na rede, IP correto e controle por rede
  habilitado nas configurações da TV.
- **Esqueci o token:** ele está no campo `token` do `ponte.config.json`
  (no Docker, dentro do volume — veja a seção 5).


## Sensores (leitura real + alerta)

No `ponte.config.json`, a lista `sensores` aceita duas fontes reais:

```jsonc
"sensores": [
  // Home Assistant: valor lido a cada sincronização
  { "nome": "Vazamento da cozinha", "entityId": "binary_sensor.vazamento_cozinha", "alertaQuando": "on" },
  { "nome": "CO2 do quarto", "entityId": "sensor.co2_quarto" },
  // MQTT / Zigbee2MQTT: a ponte assina o tópico e lê o campo do JSON
  { "nome": "Temperatura da sala", "topico": "zigbee2mqtt/Sensor sala", "campoJson": "temperature" },
  { "nome": "Fumaça", "topico": "zigbee2mqtt/Sensor fumaca", "campoJson": "smoke", "alertaQuando": "on" }
]
```

Quando o valor casa com `alertaQuando`, o hub registra no histórico, avisa os
painéis em tempo real e dispara o webhook de `notificacoes.webhookUrl`, se
configurado. As leituras aparecem na aba **Sistema → Sensores**. Sem sensor
configurado ou sem resposta do aparelho, nada é exibido como leitura.
