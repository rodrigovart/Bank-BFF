# A mesma imagem serve o BFF (`src/server.ts`) e o guarda de gasto (`src/spending-guard.ts`).
FROM node:26.15.1-slim@sha256:a74d637856659a6f5bb7e8e815a0c9c0be1901711ae0d0279c1e8a53e8d0c27e
WORKDIR /app
ENV NODE_ENV=production HOST=0.0.0.0
COPY package.json package-lock.json .npmrc ./
RUN npm ci --omit=dev --no-audit --no-fund && npm cache clean --force
COPY src ./src
USER node
# Sem o npm no meio, que não repassaria o SIGTERM.
CMD ["node", "src/server.ts"]
