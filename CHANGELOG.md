# Changelog

Todas as mudanças relevantes deste projeto são registradas aqui, no formato
de [Keep a Changelog](https://keepachangelog.com/pt-BR/1.1.0/).

## [Não lançado]

Evolução em curso do hub, ainda sem versão publicada. O princípio desta
rodada: **nada simulado, fake ou mock no produto** — dispositivo, leitura ou
estado só aparece se vier de uma integração real configurada pelo usuário;
sem integração, o hub mostra o estado vazio honesto e o passo de
configuração.

### Adicionado

- `Dockerfile` (Node 20 Alpine, usuário sem privilégios, volume de dados,
  healthcheck em `/api/saude`, sem segredos na imagem) e
  `docker-compose.yml` (serviço único na porta 8099, volume nomeado,
  `restart: unless-stopped`).
- CI no GitHub Actions (`.github/workflows/ci.yml`): push e pull request,
  matriz Node 18/20/22, verificação de sintaxe de todos os JS e testes com
  `node --test tests/` quando a pasta existir — sem mascarar falha.
- `SECURITY.md` com canal de reporte, modelo do token da ponte e
  recomendações de operação.
- `docs/GUIA-INSTALACAO.md`: instalação em Windows, Linux, Android (Termux)
  e Docker, configuração das integrações, acesso remoto seguro e backup.

### Em andamento nesta evolução

- Revisão item a item de tudo que já existe no painel e na ponte,
  removendo qualquer comportamento simulado apresentado como real.
- Expansão do hub com novos itens reais (integrações, dispositivos,
  automações e plataforma), cada um via protocolo/API de verdade e com
  confirmação de estado — comando só conta como executado quando a
  integração confirma.
