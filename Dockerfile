# Hub de Casa Inteligente — imagem de produção
# Node puro, zero dependências: não há etapa de build nem npm install.
# Nenhum segredo entra na imagem: só os arquivos de código listados abaixo
# são copiados (.env, ponte.config.json e estados ficam de fora).
FROM node:20-alpine

ENV NODE_ENV=production \
    PORT=8099 \
    HOST=0.0.0.0

WORKDIR /app

# Somente o código necessário para rodar. Nada de configuração local,
# tokens ou arquivos de estado — eles vivem no volume /dados.
COPY package.json server.js ponte.js google-home.js ./
COPY src ./src
COPY index.html hub_inteligente.html icone.png ./
COPY assets ./assets

# A ponte grava configuração e estado em arquivos JSON ao lado do código.
# Para persistir sem congelar o código dentro do volume, cada arquivo de
# dados é um link simbólico para /dados, que é o volume montado.
# Na primeira execução os arquivos ainda não existem no volume: a ponte
# os cria (inclusive o ponte.config.json com o token gerado) já no volume.
RUN mkdir -p /dados \
 && chown node:node /dados \
 && for arquivo in ponte.config.json ponte.estado.json ponte.timers.json \
      ponte.automacoes.json ponte.historico.json ponte.energia.json \
      ponte.google-tokens.json; do \
      ln -s "/dados/$arquivo" "/app/$arquivo"; \
    done \
 && chown -h node:node /app/ponte.*.json

VOLUME ["/dados"]

# Usuário sem privilégios (o usuário "node" já existe na imagem oficial).
USER node

EXPOSE 8099

# /api/saude responde sem autenticação e só expõe a presença de configuração
# das integrações (sim/não), nunca os valores das chaves.
HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -q -O /dev/null "http://127.0.0.1:${PORT:-8099}/api/saude" || exit 1

CMD ["node", "server.js"]
