# Acesso remoto gratuito — o que funciona de verdade

O hub tem duas peças: o **painel** (HTML estático) e a **ponte** (Node, roda
em casa, guarda as chaves e comanda os aparelhos na sua rede). Plataforma
gratuita nenhuma muda isso: aparelho na sua LAN só é alcançado por algo
dentro da sua casa.

## GitHub Pages: sim para o painel, não para a ponte

O Pages hospeda só arquivos estáticos — não executa Node. Então:

- **Painel no Pages** (`https://SEU-USUARIO.github.io/HUB-DE-CASA-INTELIGENTE/`):
  funciona. Em ⚙️ Configurações, aponte "Endereço da ponte" para o endereço
  público/privado da sua ponte e cole o token.
- **Ponte no Pages**: impossível. Ela continua em casa (notebook, mini-PC,
  Raspberry Pi, TV box com Node).

Para o painel hospedado fora conversar com a ponte, declare a origem no
`ponte.config.json` (CORS por lista, nunca `*`):

```jsonc
"acesso": {
  "origensPermitidas": ["https://seu-usuario.github.io"]
}
```

## Como expor a ponte de casa, de graça (escolha uma)

### 1. Tailscale — recomendado, privado
VPN mesh gratuita para uso pessoal. Instale no aparelho da ponte e no
celular; acesse `http://nome-do-aparelho:8099`. Nada fica público, sem
abrir porta no roteador. É a opção mais segura.

### 2. Cloudflare Tunnel — endereço público com HTTPS
`cloudflared tunnel --url http://localhost:8099` gera um endereço
`*.trycloudflare.com` (temporário) ou, com domínio próprio na Cloudflare,
um endereço fixo. A ponte fica alcançável pela internet: token forte é
obrigatório e o painel no Pages funciona apontando para esse endereço.

### 3. Oracle Cloud Always Free — ponte na nuvem
VM gratuita permanente para rodar a ponte 24/7. Serve bem para integrações
de nuvem (Tuya, IFTTT, Spotify, Gemini, Google Home), mas **não alcança**
aparelhos só-LAN (Roku, eWeLink DIY, Shelly, Hue, Kasa, ESPHome) — esses
continuam precisando da ponte em casa.

## O que NÃO recomendamos
- Abrir porta no roteador (port forward) para a ponte em HTTP.
- Render/Railway/Fly gratuitos para a ponte: dormem, têm limites e também
  não alcançam sua LAN.
- Colocar chaves de integração no painel/Pages: elas vivem só na ponte.

## Receita recomendada para o Marcelo
1. Ponte no notebook/mini-PC em casa (`npm start` ou Docker).
2. Tailscale no aparelho e no celular → acesso privado de qualquer lugar.
3. Painel servido pela própria ponte — sem Pages, sem exposição pública.
   (Decisão do Marcelo em 2026-12-11: só Tailscale.)
