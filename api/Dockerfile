FROM node:24-bookworm-slim AS base
# Prisma CLI needs OpenSSL; CA certificates also support outbound HTTPS/TLS.
RUN apt-get update \
    && apt-get install -y --no-install-recommends ca-certificates openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /api

FROM base AS dependencies
COPY package.json package-lock.json ./
RUN npm ci

FROM dependencies AS build
COPY prisma ./prisma
COPY prisma7.config.ts nest-cli.json tsconfig.json tsconfig.build.json ./
COPY src ./src
# Config loading requires a URL; generate does not connect to this placeholder.
RUN DATABASE_URL=postgresql://build:build@127.0.0.1:5432/build \
    ./node_modules/.bin/prisma generate --config prisma7.config.ts
RUN npm run build

FROM build AS production-dependencies
RUN npm prune --omit=dev --omit=optional && npm cache clean --force

FROM dependencies AS migration
COPY prisma ./prisma
COPY prisma7.config.ts ./
ENV NODE_ENV=production
USER node
CMD ["./node_modules/.bin/prisma", "migrate", "deploy", "--config", "prisma7.config.ts"]

FROM base AS runtime
ENV NODE_ENV=production API_HOST=0.0.0.0
COPY --from=production-dependencies --chown=node:node /api/node_modules ./node_modules
COPY --from=build --chown=node:node /api/dist/src ./dist/src
USER node
EXPOSE 3001
CMD ["node", "dist/src/main.js"]
