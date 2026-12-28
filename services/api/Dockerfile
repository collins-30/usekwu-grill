# Build context is the repo root (see docker-compose.yml):
#   docker build -f services/api/Dockerfile .

# ---- build: install all deps, generate Prisma client, compile TypeScript ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY services/api/package.json services/api/prisma.config.ts services/api/
COPY services/api/prisma services/api/prisma
RUN npm ci -w services/api --include-workspace-root=false
COPY services/api services/api
RUN npm run build -w services/api

# ---- runtime: production deps + compiled output only ----
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production
# Listen on IPv6 and IPv4: Railway reaches the container (health check, private network) over IPv6.
ENV HOST=::
COPY package.json package-lock.json ./
COPY services/api/package.json services/api/prisma.config.ts services/api/
# Migrations ship in the image so Railway's pre-deploy command can run `npm run db:deploy`.
COPY services/api/prisma/schema.prisma services/api/prisma/
COPY services/api/prisma/migrations services/api/prisma/migrations
RUN npm ci -w services/api --include-workspace-root=false --omit=dev --ignore-scripts \
  && npm cache clean --force
COPY --from=build /app/services/api/dist services/api/dist
# The migration engine is downloaded by an install script, which the line above skips.
COPY --from=build /app/node_modules/@prisma/engines node_modules/@prisma/engines

WORKDIR /app/services/api
USER node
EXPOSE 3000
CMD ["node", "dist/server.js"]
