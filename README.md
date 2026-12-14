# Usekwu Grill

Food ordering platform: customer app (Flutter), admin dashboard (Next.js) and API (Fastify + Prisma + PostgreSQL).

```
usekwu/
  apps/mobile/       Flutter customer app (rider app will be a second entry point)
  apps/admin/        Next.js admin dashboard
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
cp .env.example .env   # root: Postgres credentials + service-account path for docker compose
npm run db:up          # Postgres 16 in Docker on localhost:55432
npm run db:migrate     # apply Prisma migrations (and create new ones after schema edits)
npm run dev:api        # API on http://localhost:3000 (auto-reload)
```

> Docker's Postgres is published on **55432** because local Postgres installs often own 5432/5433.
> Override with `POSTGRES_HOST_PORT` if needed.

Run the API in Docker instead (after migrating): `npm run api:docker`.

### Database (Prisma 7)

- Schema: `services/api/prisma/schema.prisma`; migrations in `services/api/prisma/migrations`.
- Money is stored as integer **kobo** in fields ending in `Kobo` (₦1,500 = `150000`).
- After editing the schema: `npm run db:migrate -w services/api -- --name describe_change`.
  (In Windows PowerShell write `'--'` with quotes.)
- Browse data: `npm run db:studio`.
- The Prisma client is generated into `services/api/src/generated/` (git-ignored) on `npm install`.

### Roles

Every new sign-up is a `CUSTOMER`. Grant a staff role (the user must have signed up first):

```bash
npm run set-role -s -w services/api manager@example.com MANAGER
```

### Calling authenticated endpoints from the terminal

```bash
# create a test user (first time) or sign in; prints a Firebase ID token
npm run token -s -w services/api signup test@example.com Passw0rd!
npm run token -s -w services/api signin test@example.com Passw0rd!

curl -H "Authorization: Bearer <token>" http://localhost:3000/me
```

### Seed data

```bash
npm run db:seed -w services/api   # placeholder menu + delivery zones; safe to re-run
```

Edit the `MENU` and `DELIVERY_ZONES` lists at the top of `services/api/prisma/seed.ts` (prices in naira).

## Admin dashboard (`apps/admin`)

Next.js (App Router) + Tailwind. Managers sign in with their Firebase email/password; the
dashboard calls the API with the user's ID token. Accounts without the `MANAGER` role see a
"Managers only" screen (and the API refuses their `/admin` requests anyway).

```bash
cp apps/admin/.env.example apps/admin/.env.local   # Firebase web config + API URL
npm run dev:api                                    # the dashboard needs the API running
npm run dev:admin                                  # http://localhost:3001
```

Screens: **Products** (filter by category, availability toggle, delete; create/edit with
sizes/variants and add-ons, prices typed in naira) and **Categories** (create, edit inline,
show/hide, delete when empty).

## Customer app (`apps/mobile`)

Flutter + Riverpod + dio. Email sign-up / sign-in / sign-out (Firebase), a profile screen
(name, phone) backed by `GET/PATCH /me`, and the menu from `GET /menu` (pull down to refresh).
Android application id / iOS bundle id: `com.usekwugrill.customer`.

```
lib/
  main.dart            customer entry point (a rider entry point will sit beside it)
  app.dart             theme + AuthGate
  core/                config, dio client (adds the ID token), Firebase providers, shared utils/widgets
  features/
    auth/              sign-in / sign-up screen, AuthGate
    profile/           GET/PATCH /me
    menu/              GET /menu, product details sheet
    home/              bottom navigation (Menu, Profile)
```

One-time Firebase setup (registers the app and writes `lib/firebase_options.dart`):

```bash
cd apps/mobile
firebase login
flutterfire configure --project=usekwugrill-5cb9d --platforms=android,ios --android-package-name=com.usekwugrill.customer --ios-bundle-id=com.usekwugrill.customer
```

Run (API running on your computer, Android emulator started):

```bash
cd apps/mobile
flutter run                                            # API at http://10.0.2.2:3000 (emulator -> host)
flutter run --dart-define=API_BASE_URL=http://192.168.1.20:3000   # physical phone on the same Wi-Fi
```

For a physical phone, start the API with `HOST=0.0.0.0` so it accepts connections from the network.
Debug builds allow plain `http://`; release builds need an `https://` API.

Checks: `flutter analyze` and `flutter test` in `apps/mobile`.

## API endpoints

All errors share one shape: `{ "error": "Bad Request", "message": "...", "details"?: [...] }`.

| Method & path                          | Access    | Notes                                                                                                        |
| -------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------ |
| `GET /health`                          | public    | `503` if the database is down                                                                                |
| `GET /menu`                            | public    | categories > products > variants / add-ons; available items only                                             |
| `GET /me`                              | signed in | profile `{ id, email, name, phone, role, createdAt }` (created on first request)                             |
| `PATCH /me`                            | signed in | `{ name?, phone? }`; phone normalised to `+234…`; `null` clears                                              |
| `GET/POST /admin/categories`           | MANAGER   | list includes `productCount`                                                                                 |
| `PATCH/DELETE /admin/categories/:id`   | MANAGER   | delete refused (`409`) while the category has products                                                       |
| `GET/POST /admin/products`             | MANAGER   | `?categoryId=` filter; create needs `variants` (at least 1)                                                  |
| `GET/PATCH/DELETE /admin/products/:id` | MANAGER   | PATCH `variants`/`addOns` replace the list: items with `id` update, without create, missing ones are deleted |

Prices are integers in kobo. Toggle availability with `PATCH { "isAvailable": false }`.

## Quality checks

```bash
npm test            # vitest (API); needs `npm run db:up`, uses a separate usekwu_test database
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
