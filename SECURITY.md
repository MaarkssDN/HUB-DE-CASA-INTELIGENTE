# Política de segurança

Este hub comanda dispositivos reais da sua casa. Trate o acesso a ele com o
mesmo cuidado que trataria a chave da porta.

## Como reportar uma vulnerabilidade

- **Não** abra uma issue pública com detalhes exploráveis, e nunca cole
  tokens, chaves ou o seu `ponte.config.json` em issue, PR ou log.
- Use o canal privado do GitHub: aba **Security** do repositório →
  **Report a vulnerability** (Private Vulnerability Reporting), se estiver
  habilitado. Se não estiver, abra uma issue pedindo um canal privado,
  **sem** descrever a falha em si.
- Inclua, pelo canal privado: versão/commit afetado, passos para reproduzir
  com dados fictícios, impacto observado e, se tiver, sugestão de correção.
- Dê um prazo razoável para a correção antes de qualquer divulgação pública.

## Modelo de autenticação (token da ponte)

- Na primeira execução, a ponte gera um **token aleatório** e o grava em
  `ponte.config.json` (permissão `600` no Linux/macOS). É esse token que o
  painel pede em Configurações.
- As rotas `/api/*` exigem o token no cabeçalho
  `Authorization: Bearer <token>`; a comparação é feita em tempo constante
  (`crypto.timingSafeEqual`). Há limite de requisições por IP.
- Exceções sem autenticação, por desenho: o painel estático, o manifesto, o
  service worker, o ícone e `GET /api/saude` — que informa apenas a **presença de
  configuração** das integrações (sim/não), nunca os valores das chaves.
- O token também é aceito via query string (`?token=`) por compatibilidade
  com webhooks e SSE. **Evite** esse formato onde puder: URLs vazam para
  histórico de navegador, logs de proxy e capturas de tela. Prefira o
  cabeçalho `Authorization`.
- Você pode fixar o próprio token com a variável de ambiente `PONTE_TOKEN`
  (útil em Docker), em vez de usar o gerado.
- **Suspeita de vazamento?** Troque o token: pare a ponte, edite o campo
  `token` do `ponte.config.json` (ou o `PONTE_TOKEN`), suba de novo e cole o
  token novo nos painéis. Tokens do Google Home ficam em
  `ponte.google-tokens.json` — apague o arquivo para revogar os vínculos.

## Onde ficam os segredos

- Chaves de integração (IFTTT, Tuya, Gemini) ficam **no servidor**:
  `ponte.config.json` ou variáveis de ambiente / `.env`. Nunca no navegador
  e nunca versionadas — o `.gitignore` já cobre `ponte.config.json`,
  arquivos de estado e `.env*`.
- Antes de compartilhar qualquer arquivo do projeto, confira se ele não é um
  dos `ponte.*.json` gerados em tempo de execução.

## Recomendações de operação

1. **Nunca abra a porta 8099 no roteador.** Para acessar de fora de casa,
   use Tailscale ou Cloudflare Tunnel (com Cloudflare Access), como
   descrito em `docs/GUIA-INSTALACAO.md`.
2. Rode a ponte num aparelho sempre ligado e atualizado, de preferência
   numa rede/VLAN separada dos dispositivos IoT quando o roteador permite.
3. Mantenha o Node.js numa versão suportada (18 ou mais novo) e atualize o
   hub quando houver correção de segurança.
4. Em Docker, o contêiner roda como usuário sem privilégios e sem
   capabilities; os dados ficam no volume nomeado. Não monte o
   `ponte.config.json` em pastas sincronizadas/compartilhadas sem cifrar.
5. Faça backup cifrado da configuração (ver o guia) — o backup contém o
   token e as chaves das integrações.
6. Dispositivos eWeLink em modo DIY e Roku respondem na rede local sem
   autenticação forte: quem está no seu Wi-Fi pode comandá-los direto.
   Senha de Wi-Fi forte e rede de visitas separada fazem parte da defesa.
