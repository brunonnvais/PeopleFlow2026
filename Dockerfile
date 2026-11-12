# 1.1-A11 — Imagem do PeopleFlow para a homologação (pacote do TI). Node 24 fixo (imagem de 25/08/2026), só dependências de
# produção, usuário sem root. O openssl (fixo) é a biblioteca que o Prisma usa e gera o certificado autoassinado do proxy.
# Montada por scripts/montar-pacote-ti.js a partir da tag aprovada; o TI recebe a imagem pronta (não constrói nada).
FROM node:24.19.0-bookworm-slim@sha256:a9f5f7c91a432850b2a8a7797adf5eadb6c733ceed61167806cee7ea7fbc29df

# Versões fixas: se o espelho do Debian trocar o pacote numa atualização de segurança, a montagem falha e o pino é atualizado
# por nós (o TI recebe a imagem pronta, não constrói).
RUN apt-get update \
  && apt-get install -y --no-install-recommends openssl=3.0.22-1~deb12u1 ca-certificates=20250419~deb12u2 \
  && rm -rf /var/lib/apt/lists/*

WORKDIR /app
# CHECKPOINT_DISABLE: o Prisma não tenta falar com a internet ao migrar (o servidor do TI pode não ter saída)
ENV NODE_ENV=production CHECKPOINT_DISABLE=1

COPY package.json package-lock.json ./
COPY prisma ./prisma
RUN npm ci --omit=dev --no-audit --no-fund \
  && npx prisma generate --no-hints \
  && npm cache clean --force

COPY src ./src
# 1.2-esocial-custo: XSD oficiais do eSocial (validação dos eventos do custo de pessoal)
COPY deploy/esocial-xsd ./deploy/esocial-xsd
COPY scripts/db-migrate.js ./scripts/db-migrate.js
# comando inicial das duas pessoas (nosso, não do TI)
COPY scripts/criar-primeiro-admin.js ./scripts/criar-primeiro-admin.js
COPY scripts/lib/bootstrap-users.js ./scripts/lib/bootstrap-users.js
COPY deploy/pacote-ti/imagem ./pacote

# Pastas que os volumes montam, já com o dono certo (o Docker copia o dono para um volume novo).
RUN mkdir -p /segredos /certificado-gerado && chown node:node /segredos /certificado-gerado
USER node
EXPOSE 5090 8443
CMD ["node", "pacote/iniciar-app.mjs"]
