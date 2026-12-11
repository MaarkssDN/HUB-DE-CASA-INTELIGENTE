# Plataforma (PR9, itens 41–50)

- **Atualizar em 1 toque**: botão no painel → `POST /api/atualizar` (admin)
  roda `git pull --ff-only` na pasta da ponte; reinicie a ponte para aplicar.
- **Saúde do hub**: `GET /api/sistema` (uptime, memória, disco, versão).
  No celular, bateria/temperatura vêm do Termux:API (`termux-battery-status`)
  quando instalado — a ponte não inventa esses números.
- **Heartbeat**: defina `notificacoes.heartbeatUrl` na config; a ponte posta
  a cada 5 min. Serviço externo gratuito (ex.: healthchecks.io) alerta se parar.
- **Usuários por pessoa**: `acesso.moradorToken`/`visitanteToken` + token admin;
  o histórico registra o papel autor de cada comando.
- **HTTPS local**: gere certificado próprio com
  `openssl req -x509 -newkey rsa:2048 -keyout chave.pem -out cert.pem -days 365 -nodes`
  e sirva atrás de um proxy (Caddy/nginx) ou use Tailscale, que já criptografa.
- **Exportar tudo**: botão baixa o backup completo; restaurar em Sistema.
- **Offline**: o PWA guarda o painel; comandos exigem a ponte (dito na tela).
- **Acessibilidade**: fonte grande e alto contraste no painel, ARIA nos controles.
- **Smoke test**: `GET /api/smoke` roda checagens internas pós-atualização.
