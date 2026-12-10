# Usekwu Grill

Food ordering platform: customer app (Flutter), admin dashboard (Next.js) and API (Fastify + Prisma + PostgreSQL).

```
usekwu/
  apps/mobile/       Flutter customer app (rider app will be a second entry point)   [Step 5]
  apps/admin/        Next.js admin dashboard                                         [Step 4]
  services/api/      Fastify + TypeScript API, Prisma + PostgreSQL
  docker-compose.yml Postgres 16 for local development
```

## Prerequisites

- Node.js 22+ and npm
- Docker Desktop
- Flutter (stable)
- Firebase CLI (`npm i -g firebase-tools`) and FlutterFire CLI (`dart pub global activate flutterfire_cli`)
- A Firebase project with **Email/Password** sign-in enabled

## First-time setup

```bash
npm install                                     # installs all JS workspaces
cp services/api/.env.example services/api/.env  # then fill it in (see below)
```

### API environment (`services/api/.env`)

| Variable                                         | What it is                                                                               |
| ------------------------------------------------ | ---------------------------------------------------------------------------------------- |
| `FIREBASE_PROJECT_ID`                            | Firebase project id                                                                      |
| `GOOGLE_APPLICATION_CREDENTIALS`                 | Absolute path to the service-account JSON. **Keep this file outside the repo.**          |
| `FIREBASE_CLIENT_EMAIL` / `FIREBASE_PRIVATE_KEY` | Alternative to the file (for hosting platforms)                                          |
| `FIREBASE_WEB_API_KEY`                           | Web API key, only used by the `npm run token` dev helper                                 |
| `CORS_ORIGINS`                                   | Comma-separated browser origins allowed to call the API (admin: `http://localhost:3001`) |

The config is validated at startup (`src/config.ts`, zod). A missing or invalid value stops the server with a clear message.

## Running locally

```bash
npm run db:up      # Postgres 16 in Docker on localhost:5433
npm run dev:api    # API on http://localhost:3000 (auto-reload)
```

> Docker's Postgres is published on **5433** because a local Postgres may already own 5432.
> Override with `POSTGRES_HOST_PORT` if needed.

### Calling authenticated endpoints from the terminal

```bash
# create a test user (first time) or sign in; prints a Firebase ID token
npm run token -s -w services/api signup test@example.com Passw0rd!
npm run token -s -w services/api signin test@example.com Passw0rd!

curl -H "Authorization: Bearer <token>" http://localhost:3000/me
```

## Quality checks

```bash
npm test            # vitest (API)
npm run lint        # ESLint
npm run typecheck   # tsc
npm run format      # Prettier (write) | npm run format:check
```

## Auth & roles

- Clients sign in with Firebase Auth and send `Authorization: Bearer <Firebase ID token>`.
- The API verifies the token with `firebase-admin` and loads the user's **role** from our database.
- Roles: `CUSTOMER` (default for every sign-up), `MANAGER`, `KITCHEN`, `DISPATCHER`, `RIDER`.
- Protect a route: `{ onRequest: [app.authenticate, requireRole('MANAGER')] }`.
  No/invalid token returns 401, wrong role returns 403.
