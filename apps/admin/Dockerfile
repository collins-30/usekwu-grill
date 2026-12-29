# Admin dashboard image. Build context is the repo root:
#   docker build -f apps/admin/Dockerfile .
# NEXT_PUBLIC_* values are baked into the browser code at build time, so they are build
# arguments (Railway passes service variables that are declared with ARG).

# ---- build ----
FROM node:22-alpine AS build
WORKDIR /app
COPY package.json package-lock.json ./
COPY apps/admin/package.json apps/admin/
RUN npm ci -w apps/admin --include-workspace-root=false
COPY apps/admin apps/admin
ARG NEXT_PUBLIC_API_URL
ARG NEXT_PUBLIC_FIREBASE_API_KEY
ARG NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN
ARG NEXT_PUBLIC_FIREBASE_PROJECT_ID
ARG NEXT_PUBLIC_FIREBASE_APP_ID
ENV NEXT_OUTPUT=standalone NEXT_TELEMETRY_DISABLED=1
RUN test -n "$NEXT_PUBLIC_API_URL" || (echo "NEXT_PUBLIC_API_URL is not set" && exit 1) \
  && npm run build -w apps/admin

# ---- runtime: the standalone server only ----
# HOSTNAME=:: listens on IPv6 and IPv4 (Railway uses IPv6 inside its network).
FROM node:22-alpine
WORKDIR /app
ENV NODE_ENV=production NEXT_TELEMETRY_DISABLED=1 HOSTNAME=:: PORT=3001
COPY --from=build --chown=node:node /app/apps/admin/.next/standalone ./
COPY --from=build --chown=node:node /app/apps/admin/.next/static apps/admin/.next/static
COPY --from=build --chown=node:node /app/apps/admin/public apps/admin/public
USER node
EXPOSE 3001
CMD ["node", "apps/admin/server.js"]
