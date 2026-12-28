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
- If `migrate dev` refuses because the terminal is non-interactive (it does when a change shows a warning),
  generate the SQL with `npx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script`
  (in `services/api`), review it, save it as `prisma/migrations/<UTC timestamp>_<name>/migration.sql` (Prisma uses UTC, e.g. `date -u +%Y%m%d%H%M%S`; a local
  time can sort it before older migrations), then run
  `npm run db:deploy -w services/api`.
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
npm run db:seed -w services/api   # starting menu + Port Harcourt zones; safe to re-run
```

The seed only **creates missing** items (matched by name) and never changes existing ones, so prices, fees and
settings edited in the admin dashboard are kept. Change live prices and zone fees in the admin dashboard, not in
`services/api/prisma/seed.ts`.

## Admin dashboard (`apps/admin`)

Next.js (App Router) + Tailwind. Staff sign in with their Firebase email/password; the
dashboard calls the API with the user's ID token. `MANAGER` sees every screen; `KITCHEN` and `DISPATCHER` see
only **Orders**. Other accounts get a "Staff only" screen (and the API refuses their `/admin` requests anyway).

```bash
cp apps/admin/.env.example apps/admin/.env.local   # Firebase web config + API URL
npm run dev:api                                    # the dashboard needs the API running
npm run dev:admin                                  # http://localhost:3001
```

Screens: **Orders** (newest first, filter by status, payment column, detail page with the payment section; times are shown in Nigerian time. Managers see payment references and the full payment log and confirm bank transfers from the POS receipt; kitchen and dispatch see only whether an order is paid), **Needs review** (late payments, wrong amounts, failed refunds: refund late card payments or note what was done), **Settings** (the POS bank account customers transfer to), **Delivery zones** (Port Harcourt areas: fee, order, active switch; warns about active zones with a ₦0 fee), **Products** (filter by category, availability toggle, delete; create/edit with
sizes/variants and add-ons, prices typed in naira) and **Categories** (create, edit inline,
show/hide, delete when empty).

## Customer app (`apps/mobile`)

Flutter + Riverpod + dio. Email sign-up / sign-in / sign-out (Firebase), a profile screen
(name, phone) backed by `GET/PATCH /me`, and the menu from `GET /menu` (pull down to refresh).

Shopping flow: product sheet (size, extras, quantity) → cart (saved on the phone with
`shared_preferences`, badge on the menu) → saved addresses with a delivery-zone dropdown →
checkout (server quote, rider phone confirmation) → "How do you want to pay?" → My Orders.
Prices in the cart are display-only; the checkout quote from the API is the only price that counts.
"Place order" sends `expectedTotalKobo` and an `Idempotency-Key` created once per checkout screen
and reused on retry. `PRICE_CHANGED` shows the new total and asks again; `CART_INVALID` highlights
the problem items in the cart; `ZONE_UNAVAILABLE` asks for another address. The cart is cleared on
sign-out.
Paying: after placing an order (or from the order's "Pay now" button) the customer picks
**card** or **bank transfer**.

- Card opens the Monnify checkout inside the app. When the page reaches
  `/payments/monnify/return` (or the customer closes it) the app asks
  `GET /orders/:id/payment-status` again and again, waiting longer each time (about a minute
  altogether), and shows "Payment confirmed", "Payment pending, we'll update you" or
  "Payment failed, try again". Only the server's answer counts. Coming back from the card
  page, or a network error, never shows success.
- Bank transfer shows the restaurant's account, the exact amount and the narration
  (`Order N`), each with a copy button. The order is confirmed when a manager enters the POS
  receipt in the admin dashboard.
- My Orders and the order detail show the payment state. Pull down to refresh.

Android application id / iOS bundle id: `com.usekwugrill.customer`.

```
lib/
  main.dart            customer entry point (a rider entry point will sit beside it)
  app.dart             theme + AuthGate
  core/                config, dio client (adds the ID token), Firebase providers, shared utils/widgets
  features/
    auth/              sign-in / sign-up screen, AuthGate
    profile/           GET/PATCH /me
    menu/              GET /menu, product sheet (size, extras, quantity)
    cart/              cart provider (persisted), CART_INVALID problems, cart screen
    addresses/         /me/addresses + /delivery-zones, list and form
    checkout/          quote, place order, error outcomes
    payments/          choose card or transfer, Monnify webview, status polling, transfer details
    orders/            My Orders list and detail
    home/              bottom navigation (Menu, Orders, Profile)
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

## Card payments (Monnify)

Card payments go through Monnify's hosted checkout. The API only treats a payment as paid after
asking Monnify's status API: never because of the app, a browser redirect or a webhook body alone.

- Put the **sandbox** keys in `services/api/.env` (see `.env.example`). Never paste keys into chat
  or commit them.
- `npm run monnify:check -w services/api` starts a ₦100 sandbox payment and prints the checkout
  link; `npm run monnify:check -w services/api -- CHECK-...` shows its status after paying.
  Sandbox test card: `4111 1111 1111 1111`, expiry 10/27, CVV 123, PIN 1234.

### Missed webhooks and unpaid orders

Every minute (`PAYMENT_CHECK_INTERVAL_SECONDS`) the API itself:

- asks Monnify about card payments from the last 24 hours that are still pending, waiting longer
  between checks each time (1, 2, 4 … 60 minutes). An error never counts as paid or unpaid;
- cancels unpaid orders past their deadline (30 minutes, or while a card link still works), after
  asking Monnify whether they were paid. If Monnify is down it waits, for up to 24 hours.

### Testing the webhook locally

Monnify must reach your PC over the internet, so use a temporary tunnel:

1. Install once: `winget install --id Cloudflare.cloudflared`, then open a new terminal.
2. With the API running, start a tunnel: `cloudflared tunnel --url http://localhost:3000`. It
   prints an address like `https://random-words.trycloudflare.com` (new each time).
3. In the Monnify dashboard (sandbox) → **Developers → Webhook URLs**, set **Transaction
   completion** (and **Refund completion**) to `https://<that-address>/webhooks/monnify`.
4. Pay a new order by card. The API log shows `Monnify webhook handled` with `outcome: confirmed`,
   and the order moves to **Confirmed** in admin.
5. Stop the tunnel (Ctrl+C) when done. Anyone with the address can reach your local API while it
   runs, so don't leave it open.

## Test builds

Three parts: the API, database and admin dashboard online (Railway), a signed Android build, and iOS through
TestFlight. Use one API address in all of them, written below as `https://YOUR-API.up.railway.app` (and the
dashboard as `https://YOUR-ADMIN.up.railway.app`).

### API, database and admin on Railway

Uploads the code from this folder with the Railway CLI; no GitHub connection is needed. Run every `railway` command
from the **repo root**, because both Dockerfiles build from there.

```powershell
npm i -g @railway/cli
railway login
railway init                       # create the project
railway add --database postgres
railway add                        # choose "Empty Service" and name it: api
railway add                        # choose "Empty Service" again and name it: admin
```

Type the secret values into the Railway dashboard yourself. Never paste them into chat or commit them.

**1. The api service.** Open it in the dashboard and add these variables:

| Variable                         | Value                                                                                |
| -------------------------------- | ------------------------------------------------------------------------------------ |
| `RAILWAY_DOCKERFILE_PATH`        | `services/api/Dockerfile`                                                            |
| `DATABASE_URL`                   | `${{Postgres.DATABASE_URL}}` (must match the database service's name)                |
| `NODE_ENV`                       | `production`                                                                         |
| `TRUST_PROXY_HOPS`               | `1` (Railway's proxy sits in front of the API)                                       |
| `PUBLIC_API_URL`                 | `https://YOUR-API.up.railway.app` (from step 2)                                      |
| `CORS_ORIGINS`                   | `https://YOUR-ADMIN.up.railway.app` (add `,http://localhost:3001` to use it locally) |
| `FIREBASE_PROJECT_ID`            | `usekwugrill-5cb9d`                                                                  |
| `FIREBASE_CLIENT_EMAIL`          | `client_email` from a Firebase service-account key                                   |
| `FIREBASE_PRIVATE_KEY`           | `private_key` from the same key, including the BEGIN and END lines                   |
| `MONNIFY_BASE_URL`               | `https://sandbox.monnify.com` (live: `https://api.monnify.com`)                      |
| `MONNIFY_API_KEY`                | Monnify dashboard > Developers                                                       |
| `MONNIFY_SECRET_KEY`             | Monnify dashboard > Developers                                                       |
| `MONNIFY_CONTRACT_CODE`          | Monnify dashboard > Developers                                                       |
| `MONNIFY_WEBHOOK_IPS`            | leave empty at first (see step 5)                                                    |
| `PAYMENT_WINDOW_MINUTES`         | optional, default `30`                                                               |
| `TRANSFER_WINDOW_MINUTES`        | optional, default `120`                                                              |
| `PAYMENT_CHECK_INTERVAL_SECONDS` | optional, default `60`                                                               |

`PORT` is set by Railway. In the service **Settings**:

- **Health check path**: `/health`
- **Custom start command**: leave **empty** (the Dockerfile starts the server). Don't put `npm run db:deploy` here:
  the container would run the migrations, exit, and fail the health check.
- **Pre-deploy command**: `npm run db:deploy`. This runs `prisma migrate deploy` inside the new image before
  each release, over Railway's private network. If a migration fails, the release stops and the old version keeps
  running.

**2. Give the API an address, then deploy it:**

```powershell
railway domain --service api
```

Put that address into `PUBLIC_API_URL` first: without it the API refuses to start in production, because Monnify
needs it to send customers back after paying. Then:

```powershell
railway up --service api
```

Check that `https://YOUR-API.up.railway.app/health` shows `"status":"ok"`.

**3. Menu and first manager (once).** The migrations already ran, but the seed and `set-role` run from your
computer. Railway databases are private, so switch on public access for this part: Postgres service > Settings >
Networking. Then copy `DATABASE_PUBLIC_URL` from its Variables tab and open a **new** terminal:

```powershell
$env:DATABASE_URL = "<DATABASE_PUBLIC_URL>"
npm run db:seed -w services/api
npm run set-role -s -w services/api owner@example.com MANAGER   # must have signed up in the app first
```

Close that terminal afterwards, because every command in it works on the online database. Switch public access off
again. Roles are stored in each database: a manager on your computer is only a customer online until you run
`set-role` there.

**4. The admin service.** Add these variables. They are build settings baked into the dashboard's browser code, so
change them only together with a redeploy:

| Variable                           | Value                                                                  |
| ---------------------------------- | ---------------------------------------------------------------------- |
| `RAILWAY_DOCKERFILE_PATH`          | `apps/admin/Dockerfile`                                                |
| `NEXT_PUBLIC_API_URL`              | `https://YOUR-API.up.railway.app`                                      |
| `NEXT_PUBLIC_FIREBASE_API_KEY`     | same values as `apps/admin/.env.local` (Firebase web config is public) |
| `NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN` | `usekwugrill-5cb9d.firebaseapp.com`                                    |
| `NEXT_PUBLIC_FIREBASE_PROJECT_ID`  | `usekwugrill-5cb9d`                                                    |
| `NEXT_PUBLIC_FIREBASE_APP_ID`      | from `apps/admin/.env.local`                                           |

```powershell
railway domain --service admin
railway up --service admin
```

Then:

- Put the admin address into the api's `CORS_ORIGINS`.
- Firebase console > Authentication > Settings > **Authorized domains**: add `YOUR-ADMIN.up.railway.app`, or
  sign-in on the dashboard fails.
- Sign in as the manager. Set the delivery fees (all zones start inactive with a ₦0 fee) and the POS bank details
  under **Settings**, or nobody can order or pay by transfer.

**5. Monnify webhook.** In the Monnify dashboard > **Developers > Webhook URLs**, set **Transaction completion** and
**Refund completion** to `https://YOUR-API.up.railway.app/webhooks/monnify`. Pay one order by card and look for
`Monnify webhook handled` in the api's logs (Railway > api > Logs). That line shows the `ip` the webhook came
from. If it matches Monnify's published webhook IP (`35.242.133.146` at the time of writing), you can set
`MONNIFY_WEBHOOK_IPS` to it. The signature is checked either way.

**Updating.** Run `railway up --service api` or `railway up --service admin` again. New migrations run by
themselves before the new API starts.

### Android

**Signing key (once).** Keep it outside the repo and back up the whole folder with its password. Android only installs
an update signed with the same key.

```powershell
New-Item -ItemType Directory -Force "$env:USERPROFILE\usekwu-keys"
& "C:\Program Files\Android\Android Studio\jbr\bin\keytool.exe" -genkeypair -v -keystore "$env:USERPROFILE\usekwu-keys\usekwu-upload.jks" -storetype PKCS12 -alias upload -keyalg RSA -keysize 2048 -validity 10000
notepad "$env:USERPROFILE\usekwu-keys\key.properties"
```

`keytool` asks for a password (letters and digits only, to avoid escaping). Put this in `key.properties`, using the
same password twice:

```properties
storeFile=usekwu-upload.jks
storePassword=YOUR_PASSWORD
keyAlias=upload
keyPassword=YOUR_PASSWORD
```

To keep the folder somewhere else, set `USEKWU_KEY_PROPERTIES` to the full path of `key.properties`.

**Build** (raise the number after `+` in `version:` in `pubspec.yaml` for every build you share):

```powershell
cd apps/mobile
flutter build apk --release --dart-define=API_BASE_URL=https://YOUR-API.up.railway.app
```

The build stops if the signing key is missing or the API address is not `https://`.

**Share the APK** (`build/app/outputs/flutter-apk/app-release.apk`): upload it to Google Drive and send the link. On
the phone, open the file, allow installs from that app when Android asks, and tap Install. If a debug build is already
on the phone, uninstall it first, because it has a different signature.

**Or use Play Store internal testing** (needs a Google Play developer account): run the same command with `appbundle`
instead of `apk`, upload `build/app/outputs/bundle/release/app-release.aab` under Testing > Internal testing, add the
testers' emails and send them the invite link.

### iOS (TestFlight)

iPhone apps cannot be built on Windows. You need:

- An Apple Developer Program membership (paid yearly), ideally in the business's name.
- A Mac with Xcode, or a cloud build service such as Codemagic connected to the Git repository.

Steps:

1. In the Apple Developer portal, register the bundle id `com.usekwugrill.customer`.
2. In App Store Connect, create a new iOS app with that bundle id.
3. Set up signing. On a Mac: open `ios/Runner.xcworkspace` in Xcode, then Runner > Signing & Capabilities, choose the
   team and keep "Automatically manage signing" on. On Codemagic: add an App Store Connect API key and use its
   automatic code signing.
4. Build, with a higher build number each time:

   ```bash
   cd apps/mobile
   flutter build ipa --release --dart-define=API_BASE_URL=https://YOUR-API.up.railway.app
   ```

5. Upload `build/ios/ipa/*.ipa` with Apple's Transporter app (Codemagic can publish to TestFlight itself).
6. In App Store Connect > TestFlight, answer the export compliance question once the build is processed.
7. Add testers. Internal testers (members of your App Store Connect team) get it straight away; external testers,
   such as the client, first need Apple's beta review.
8. Testers install the **TestFlight** app and open the invite.

The Android checks for the API address do not run on iOS, so check the `--dart-define` value yourself.

### Before real customers

- Remove the test accounts (`test@usekwu.dev`, `kitchen@usekwu.dev`) from Firebase and use strong passwords.
- Give the owner their own manager account.
- Switch Monnify to live keys (`MONNIFY_BASE_URL=https://api.monnify.com`) from a clean computer, typed straight into
  Railway, and set the live webhook URL in the Monnify dashboard.

## API endpoints

All errors share one shape: `{ "error": "Bad Request", "message": "...", "code"?: "...", "details"?: [...] }`.
`code` is a stable reason for the apps to act on, e.g. `ZONE_UNAVAILABLE` (`422`: the delivery zone is missing or
switched off).

| `code`             | Status | Meaning                                                                                                                                                       |
| ------------------ | ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `ZONE_UNAVAILABLE` | 422    | The address's delivery zone is missing or switched off.                                                                                                       |
| `CART_INVALID`     | 422    | Some cart lines can't be ordered. `details` lists each one: `{ index, productId, variantId, productName, message, problems: [{ code, message, addOnId? }] }`. |
| `PRICE_CHANGED`    | 409    | The recalculated total differs from `expectedTotalKobo`. `details.quote` is the new quote; no order was created.                                              |
| `PHONE_REQUIRED`   | 400    | No contact phone at checkout and none on the profile.                                                                                                         |

| Method & path                                 | Access                                                          | Notes                                                                                                                                                                                                                                                                                                                        |
| --------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /health`                                 | public                                                          | `503` if the database is down                                                                                                                                                                                                                                                                                                |
| `GET /menu`                                   | public                                                          | categories > products > variants / add-ons; available items only                                                                                                                                                                                                                                                             |
| `GET /delivery-zones`                         | public                                                          | active Port Harcourt zones `{ id, name, feeKobo }`, by `sortOrder` then name                                                                                                                                                                                                                                                 |
| `GET /me`                                     | signed in                                                       | profile `{ id, email, name, phone, role, createdAt }` (created on first request)                                                                                                                                                                                                                                             |
| `PATCH /me`                                   | signed in                                                       | `{ name?, phone? }`; phone normalised to `+234…`; `null` clears                                                                                                                                                                                                                                                              |
| `GET/POST /me/addresses`                      | signed in                                                       | own saved addresses `{ label, addressLine, landmark?, deliveryZoneId }`; first one becomes default                                                                                                                                                                                                                           |
| `GET/PATCH/DELETE /me/addresses/:id`          | signed in                                                       | someone else's address answers `404`; deleting the default promotes the newest remaining                                                                                                                                                                                                                                     |
| `POST /me/addresses/:id/default`              | signed in                                                       | make this the default address (exactly one per customer)                                                                                                                                                                                                                                                                     |
| `POST /checkout/quote`                        | signed in                                                       | `{ items: [{ productId, variantId, addOnIds, quantity }], addressId }` → priced lines, subtotal, delivery fee, total (server prices only)                                                                                                                                                                                    |
| `POST /orders`                                | signed in                                                       | same body + `contactPhone?` (defaults to profile), `notes?`, `expectedTotalKobo`; header `Idempotency-Key`. Creates a `PENDING_PAYMENT` order (`201`); a repeated key returns the original (`200`)                                                                                                                           |
| `GET /orders`, `GET /orders/:id`              | signed in                                                       | own orders only (latest 50, newest first); anyone else's answers `404`                                                                                                                                                                                                                                                       |
| `POST /orders/:id/payments/card`              | signed in (own order)                                           | starts a Monnify card checkout for the order total from the database → `{ checkoutUrl, paymentReference, expiresAt }` (`201`); an unexpired pending checkout is reused (`200`). `409` `ORDER_NOT_PAYABLE` / `PAYMENT_WINDOW_CLOSED` / `PAYMENT_IN_PROGRESS`, `502` `PAYMENT_PROVIDER_UNAVAILABLE`. Never marks anything paid |
| `GET /payment-settings/transfer`              | signed in                                                       | `{ account: { bankName, accountName, accountNumber } }`, or `account: null` until a manager sets it                                                                                                                                                                                                                          |
| `POST /orders/:id/payments/transfer`          | signed in (own order)                                           | customer chose bank transfer: records a pending payment, extends the deadline to 2 hours after ordering (`TRANSFER_WINDOW_MINUTES`) and returns the account, amount and narration. `503` `TRANSFER_UNAVAILABLE` if no account is set                                                                                         |
| `GET /orders/:id/payment-status`              | signed in (own order)                                           | asks Monnify, settles the payment, and returns `{ state, verified, order, payment }`; `state` is `UNPAID`, `PENDING`, `FAILED`, `PAID`, `CANCELLED`, `REVIEW` or `REFUNDED`. `verified: false` means Monnify couldn't be reached. Safe to poll                                                                               |
| `GET /payments/monnify/return`                | public                                                          | where Monnify sends the customer after the card page (`?paymentReference=`). Shows "Return to the app" only, never a payment result                                                                                                                                                                                          |
| `POST /webhooks/monnify`                      | Monnify only (HMAC `monnify-signature`, optional IP allow-list) | raw body checked before parsing; bad signature `401` + `WEBHOOK_REJECTED` logged. Confirms only after re-checking Monnify's status API; duplicates ignored; wrong amount → `AMOUNT_MISMATCH` + needs review; paid after cancel → `LATE_PAYMENT` + needs review; refund events mark `REFUNDED`                                |
| `GET/POST /admin/categories`                  | MANAGER                                                         | list includes `productCount`                                                                                                                                                                                                                                                                                                 |
| `PATCH/DELETE /admin/categories/:id`          | MANAGER                                                         | delete refused (`409`) while the category has products                                                                                                                                                                                                                                                                       |
| `GET/POST /admin/products`                    | MANAGER                                                         | `?categoryId=` filter; create needs `variants` (at least 1)                                                                                                                                                                                                                                                                  |
| `GET/PATCH/DELETE /admin/products/:id`        | MANAGER                                                         | PATCH `variants`/`addOns` replace the list: items with `id` update, without create, missing ones are deleted                                                                                                                                                                                                                 |
| `GET/POST /admin/delivery-zones`              | MANAGER                                                         | list includes inactive zones and `orderCount`                                                                                                                                                                                                                                                                                |
| `PATCH/DELETE /admin/delivery-zones/:id`      | MANAGER                                                         | edit name, fee, `sortOrder`, `isActive`; delete refused (`409`) once orders use the zone: deactivate instead                                                                                                                                                                                                                 |
| `GET /admin/orders`                           | MANAGER, KITCHEN, DISPATCHER                                    | read-only, newest first, 50 per page; `?status=` filter; for the next page pass `nextBefore` as `?before=`                                                                                                                                                                                                                   |
| `GET /admin/orders/:id`                       | MANAGER, KITCHEN, DISPATCHER                                    | read-only: items, delivery details, customer and status history                                                                                                                                                                                                                                                              |
| `GET`, `PUT /admin/payment-settings/transfer` | MANAGER                                                         | the POS bank details customers transfer to                                                                                                                                                                                                                                                                                   |
| `POST /admin/orders/:id/confirm-transfer`     | MANAGER                                                         | `{ posReceiptRef, amountKobo }`. Confirms the order. Receipt already used or order not awaiting payment `409`, wrong amount `422`; every attempt is logged                                                                                                                                                                   |
| `GET /admin/payments/review`                  | MANAGER                                                         | payments that need a manager (late payment, wrong amount, failed refund) with their order and log                                                                                                                                                                                                                            |
| `POST /admin/payments/:id/review`             | MANAGER                                                         | `{ note }`: clears "needs review" and keeps the note                                                                                                                                                                                                                                                                         |
| `POST /admin/payments/:id/refund`             | MANAGER                                                         | refunds a late or extra card payment through Monnify (never the payment that paid a live order); `409` if not allowed or already in progress, `502` if Monnify refuses                                                                                                                                                       |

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
