# Comandar o hub de fora de casa

## Por que precisa de uma ponte

Roku e eWeLink só atendem quem está no mesmo Wi-Fi. Positivo e Izy Smart passam
pela nuvem Tuya, que exige uma requisição assinada com um segredo — e segredo em
navegador é segredo vazado. IFTTT e Spotify já funcionam de qualquer lugar, mas
sozinhos não cobrem a casa toda.

A ponte é um programa pequeno que fica rodando num aparelho sempre ligado dentro
de casa. Você manda o comando de onde estiver, ela executa lá dentro e devolve a
confirmação. Como bônus: a chave do IFTTT e o segredo da Tuya ficam no servidor,
nunca no celular, e todos os aparelhos que abrem o hub passam a ver o mesmo estado.

Serve qualquer coisa que fique ligada: Raspberry Pi, mini PC, notebook velho, NAS.

---

## 1. Subir a ponte

Instale o Node.js 18 ou mais novo, ponha `ponte.js` e `hub_inteligente.html` na
mesma pasta e rode:

```bash
node ponte.js
```

Na primeira vez ela cria `ponte.config.json` e imprime um token no terminal.
Abra o arquivo e preencha:

```jsonc
{
  "porta": 8099,
  "token": "já vem preenchido — é a senha do seu hub",
  "ifttt": { "chave": "sua chave do Webhooks" },
  "roku":  { "ip": "IP_DA_SUA_ROKU" },
  "tuya":  {
    "clientId": "do painel iot.tuya.com",
    "secret":   "do painel iot.tuya.com",
    "regiao":   "https://openapi.tuyaus.com"
  },
  "dispositivos": [ /* mesma lista do hub, com o campo via */ ]
}
```

Rode de novo e abra `http://IP-DA-MAQUINA:8099` de outro aparelho da casa. O hub
reconhece sozinho que está sendo servido pela ponte — só falta colar o token em
⚙️ Configurações.

### Deixar ligado sempre (Linux)

```bash
sudo tee /etc/systemd/system/hub-ponte.service > /dev/null <<'EOF'
[Unit]
Description=Ponte do Hub Residencial
After=network-online.target

[Service]
ExecStart=/usr/bin/node /home/SEU-USUARIO/hub/ponte.js
WorkingDirectory=/home/SEU-USUARIO/hub
Restart=always
User=SEU-USUARIO

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl enable --now hub-ponte
```

---

## 2. Alcançar de fora

**Não abra porta no roteador.** Isso põe sua casa na mira de qualquer varredura
automática da internet. Use um dos dois caminhos abaixo.

### Cloudflare Tunnel — recomendado

Dá um endereço HTTPS público sem expor seu IP, e funciona em qualquer rede,
inclusive no 4G do celular.

```bash
# instale o cloudflared, faça login e crie o túnel
cloudflared tunnel login
cloudflared tunnel create casa
cloudflared tunnel route dns casa casa.seudominio.com
cloudflared tunnel run --url http://localhost:8099 casa
```

Depois é só abrir `https://casa.seudominio.com`. Ative **Cloudflare Access** no
painel para exigir login por e-mail antes de chegar no hub — vira uma segunda
tranca além do token.

Para testar rápido, sem domínio: `cloudflared tunnel --url http://localhost:8099`
gera uma URL temporária. Boa para experimentar, ruim para deixar fixa.

### Tailscale — mais simples, só para os seus aparelhos

Instala em casa e no celular, os dois entram na mesma rede privada e você usa o
IP do Tailscale no lugar do IP local. Nada fica público. A desvantagem é que só
funciona em aparelhos onde você instalou o app.

---

## 3. Ligar o hub à ponte

Em ⚙️ Configurações → **Acesso remoto**:

| Campo | Valor |
|---|---|
| Endereço da ponte | `https://casa.seudominio.com` (ou o IP do Tailscale) |
| Token | o que apareceu no terminal |
| Por onde enviar | Automático |

No modo automático o hub usa a ponte sempre que ela responde e volta a falar
direto com a rede local se ela cair. A bolinha no topo mostra qual dos dois está
valendo.

Instale como app: no celular, "Adicionar à tela de início" pelo navegador. Abre
em tela cheia, sem barra de endereço.

---

## 4. Spotify e Inicialização Rápida no Windows

### Erro "redirect_uri: Not matching configuration"
Se você abrir o arquivo dando dois cliques direto no `.html` pelo Windows Explorer, o navegador usará o protocolo `file:///C:/...`. O Spotify OAuth **rejeita categoricamente o protocolo `file://` por segurança**.

Para usar o Spotify, a IA e o controle em tempo real:
1. Dê dois cliques no arquivo **`iniciar.bat`** (ou rode `npm start` / `node server.js` no terminal).
2. O Hub abrirá automaticamente no navegador em **`http://127.0.0.1:8099`**.
3. No painel [developer.spotify.com](https://developer.spotify.com), cadastre como Redirect URIs:
   - `http://127.0.0.1:8099/`
   - `http://127.0.0.1:8099/`
   - `https://casa.seudominio.com/` (se usar túnel Cloudflare)

---

## 5. Google Home

### Antes de programar qualquer coisa

Boa parte do que você quer provavelmente já funciona sem a ponte. Positivo Casa
Inteligente, Izy Smart, eWeLink e Roku têm integração oficial com o Google Home:
no app, **Adicionar → Funciona com o Google Home**, procure a marca e faça login.
A partir daí "Ok Google, ligar a luz da sala" funciona direto, sem hub no meio.

Um aviso sobre um caminho que **não existe mais**: o gatilho "Ok Google, [frase]"
do IFTTT morreu junto com as Conversational Actions do Google, e o Assistant está
sendo substituído pelo Gemini for Home. Não monte nada de voz em cima do IFTTT.

O que a ponte acrescenta é o que o Google não enxerga sozinho: **cenas que
atravessam marcas diferentes**, aparelhos eWeLink em modo DIY (que ficam fora da
nuvem da eWeLink) e qualquer automação sua.

### Ligando a ponte ao Google Home

Precisa do túnel HTTPS já funcionando — o Google não aceita IP local.

1. Crie um projeto em [console.home.google.com](https://console.home.google.com)
   → **Add integration → Cloud-to-cloud**.

2. Em **Account linking**, preencha:

   | Campo | Valor |
   |---|---|
   | Linking type | OAuth / Authorization code |
   | Client ID | `hub-residencial` (o `google.clientId` do config) |
   | Client secret | o `google.clientSecret` gerado no `ponte.config.json` |
   | Authorization URL | `https://casa.seudominio.com/google/auth` |
   | Token URL | `https://casa.seudominio.com/google/token` |

3. Em **Cloud fulfillment URL**: `https://casa.seudominio.com/google/fulfillment`

4. Salve e clique em **Test** — isso libera a integração na sua conta sem
   publicar nada.

5. No app Google Home: **Adicionar → Funciona com o Google Home**, procure pelo
   nome que você deu ao projeto (aparece com `[test]` na frente). Vai abrir uma
   tela pedindo o token da ponte. Cole e pronto.

Os aparelhos e as cenas do `ponte.config.json` aparecem no app e respondem a voz:

> "Ok Google, ligar a cafeteira"
> "Ok Google, ativar modo cinema"

### Cenas

Cenas ficam no `ponte.config.json` e viram cenas do Google automaticamente:

```jsonc
"cenas": {
  "Modo cinema": [
    { "dispositivo": "Luz da sala", "acao": "off" },
    { "roku": "PowerOn" },
    { "esperar": 2000 },
    { "roku": "12" }
  ],
  "Boa noite": [ { "tudo": "off" } ]
}
```

Passos aceitos: `dispositivo` + `acao`, `roku` (tecla ou ID de app), `ifttt`
(nome do evento), `tudo` (`on`/`off`) e `esperar` (milissegundos). Depois de
mexer nas cenas, rode `POST /api/recarregar` e diga "Ok Google, sincronizar
meus dispositivos" para o Google reler a lista.

### Limites que vale conhecer

- Os aparelhos entram como liga/desliga. Brilho, cor e temperatura pedem traits
  a mais no `google-home.js` — dá para acrescentar, mas cada um exige mapear o
  comando correspondente no aparelho.
- Sem **Report State**, o Google pergunta o estado quando precisa em vez de
  receber aviso. Na prática você só nota isso em rotinas que dependem do estado.
- A integração em modo de teste vale para a sua conta. Publicar exige o processo
  de certificação do Google, que não faz sentido para uso doméstico.
- O Google está migrando o vínculo de contas para dentro do app Google Home, com
  prazo anunciado para 30 de setembro de 2026. Se o vínculo parar de funcionar
  depois dessa data, confira o guia de migração na documentação Cloud-to-cloud —
  a mudança é na tela de vínculo, não no fulfillment.

---

## 6. Rodar num celular Android

Um celular velho vira um hub muito bom: tela sensível ao toque, Wi-Fi, bateria
embutida que funciona como no-break e Android o bastante para rodar o Node.

### Duas montagens possíveis

**Celular fixo em casa (o mais completo).** O celular roda a ponte e a tela. Ele
fica na parede ou na bancada, na mesma rede dos aparelhos, e alcança Roku e
eWeLink direto. Com o túnel ligado, você comanda a mesma casa do trabalho pelo
seu celular principal.

**Celular que anda com você.** Aqui a ponte precisa ficar em casa — noutro
aparelho ligado na tomada, um Raspberry Pi ou um segundo celular velho. O
portátil só abre a interface e fala com a ponte pelo túnel. Sem isso, quando você
sai de casa Roku e eWeLink somem: eles só atendem quem está no Wi-Fi local. IFTTT,
Tuya e Spotify continuam funcionando porque passam por nuvem.

### Instalação no Android

Instale o **Termux pelo F-Droid** — a versão da Play Store foi abandonada e não
recebe mais pacotes. Instale também o **Termux:Boot** se quiser que o hub suba
sozinho quando o aparelho ligar.

Ponha `ponte.js`, `google-home.js`, `hub_inteligente.html` e `instalar-android.sh`
na mesma pasta e rode no Termux:

```bash
bash instalar-android.sh
bash ~/hub/subir.sh
```

O script instala o Node, cria `~/hub`, gera o `ponte.config.json`, deixa um
atalho `subir.sh` com `termux-wake-lock` e configura o autostart no boot.

Abra no Chrome do próprio celular: **http://127.0.0.1:8099**

Use `127.0.0.1` em vez de `localhost` — o Spotify só aceita esse formato como
endereço de retorno do login. Registre `http://127.0.0.1:8099/` como Redirect URI
no painel do Spotify.

### Instalar como aplicativo

Servido em `127.0.0.1` ou pelo túnel HTTPS, o hub é um PWA completo: aparece o
botão ⤓ no topo, ou use o menu do Chrome → **Adicionar à tela inicial**. Ele abre
em tela cheia, sem barra de endereço, com ícone próprio, e o service worker
guarda a interface — se o Wi-Fi cair, a tela ainda abre (os comandos, claro,
precisam de rede).

### Ajustes do Android que fazem diferença

| Onde | O quê | Por quê |
|---|---|---|
| Apps → Termux → Bateria | Sem restrições | senão o Android mata a ponte em minutos |
| Opções do desenvolvedor | Tela ativa ao carregar | mantém o painel aceso na parede |
| Wi-Fi → avançado | Manter Wi-Fi ligado ao dormir | evita o hub sumir da rede |
| Tela de bloqueio | Sem senha, se o aparelho é só painel | tira um toque de todo comando |
| Roteador | Reserva de IP fixo para o celular | o endereço não muda depois de reiniciar |

Deixar o celular carregando 24 horas por dia envelhece a bateria rápido e ela
incha com o tempo. Em painel fixo, o melhor arranjo é um carregador com desligamento
por tempo ou uma tomada inteligente — que, convenientemente, você já controla pelo
próprio hub — ligando a carga só algumas horas por dia.

### O túnel no próprio celular

Se a ponte mora no celular e você quer alcançá-la de fora, o `cloudflared` tem
build para arm64 e roda no Termux. Instale com `pkg install cloudflared` (ou baixe
o binário arm64) e rode `cloudflared tunnel --url http://localhost:8099`. Para uso
fixo vale mais criar o túnel com domínio, como na seção 2. A alternativa mais
simples é o app do **Tailscale**: instala pela Play Store, e o celular de casa
ganha um IP privado que o seu celular principal alcança de qualquer lugar.

---

## Segurança, em três linhas

- O token é a única coisa entre a internet e os seus aparelhos: gere um novo se
  desconfiar que vazou (apague o campo `token` do config e reinicie).
- `ponte.config.json` guarda chave do IFTTT e segredo da Tuya em texto puro.
  Mantenha a permissão em `600` e fora de qualquer pasta sincronizada com nuvem.
- Regenere a chave do IFTTT que estava escrita no HTML antigo.

---

## Endpoints da ponte

| Rota | O que faz |
|---|---|
| `GET /` | serve o próprio hub |
| `GET /api/saude` | diz que a ponte existe e status dos recursos (Gemini, Tuya, etc.) — único aberto |
| `GET /api/stream` | Server-Sent Events (SSE) para sincronização em tempo real entre celulares e tablets |
| `GET /api/estado` | estado de todos os dispositivos, timers e automações |
| `POST /api/comando` | `{"dispositivo":"Luz da sala","acao":"on\|off\|toggle"}` |
| `POST /api/assistente` | `{"comando":"desligue o ar em 20 min"}` — IA Gemini com fallback NLP local |
| `GET /api/timers` | lista sleep timers em andamento com contagem regressiva |
| `POST /api/timer` | `{"dispositivo":"TV","acao":"off","minutos":30}` — agenda desligamento |
| `DELETE /api/timer` | `{"id":"uuid"}` — cancela um timer ativo |
| `GET /api/automacoes` | lista rotinas automáticas por horário |
| `POST /api/automacoes` | `{"automacoes":[...]}` — salva regras de automação |
| `GET /api/historico` | lista os últimos 150 eventos com timestamp e autor |
| `DELETE /api/historico` | limpa histórico de atividades |
| `POST /api/roku` | `{"tecla":"Home"}` ou o ID de um app |
| `POST /api/ifttt` | `{"evento":"nome_do_applet"}` |
| `POST /api/cena` | `{"nome":"Modo cinema"}` |
| `POST /api/sincronizar` | lê o estado real dos aparelhos Tuya |
| `POST /api/recarregar` | relê o config sem derrubar a ponte |
| `/google/auth`, `/google/token`, `/google/fulfillment` | uso exclusivo do Google Home |

---

## 7. Cérebro de Inteligência Artificial (Google Gemini)

O Hub agora conta com raciocínio inteligente em linguagem natural:

1. **Google Gemini 2.5/1.5 Flash:** Entende contexto, intenções indiretas ("está muito quente", "prepare o quarto para dormir", "desligue tudo menos o abajur") e controla a casa com respostas faladas humanizadas.
2. **Fallback NLP Local Robusto:** Caso você não configure uma chave ou fique temporariamente sem internet, o hub processa comandos compostos, filtros por cômodo e sleep timers localmente.
3. **Como ativar:** defina `GEMINI_API_KEY` no arquivo `.env` (veja `.env.example`) ou `gemini.chave` no `ponte.config.json`. A chave fica só no servidor, nunca no navegador.

---

## 8. Sincronização em Tempo Real (SSE) e Sleep Timers

- **Multi-telas sem atraso:** Se você ligar uma luz pelo celular ou pelo Google Home, a tela do tablet na parede ou do notebook atualiza no mesmo instante via Server-Sent Events (`/api/stream`).
- **Sleep Timers:** Cada card possui um botão `⏱️` para desligamento automático programado (15 min, 30 min, 1 hora), exibindo um badge de contagem regressiva em tempo real.

Todas as rotas `/api/*`, menos `/api/saude`, exigem `Authorization: Bearer SEU-TOKEN`. Isso
significa que dá para acionar a casa de um script, de um atalho do iPhone ou de
uma automação qualquer:

```bash
curl -X POST https://casa.seudominio.com/api/comando \
  -H "Authorization: Bearer SEU-TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"dispositivo":"Luz da sala","acao":"toggle"}'
```
