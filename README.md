# Infinity POS

Offline-first desktop point of sale for farm supply shops, built with Electron, React, Prisma and SQLite. It syncs to a MongoDB Atlas cloud database when one is reachable.

## Features

- **POS:** barcode/SKU scan, customer pricing (retail / farmer / wholesale), discounts, tax, cash with change, partial payment, credit sales, hold and recall, receipt printing
- **Refunds:** full or per item. Stock is returned, and the customer's balance is reduced first when the sale was on credit.
- **End-of-day (Z) report:** sales, refunds, discounts, tax, credit given, debt payments, expected cash in the drawer, and figures by payment method, staff member and product
- **Inventory:** products, purchase orders, receiving shipments, vendors
- **Customers:** credit limits, payments, farmer egg payments and debits
- **Egg collection:** routes, collections, egg inventory and deliveries
- **Financial dashboard** and transaction history with CSV export
- **Staff:** role-based access (see below)
- **Backups:** automatic daily local backup, manual backup and restore, and cloud sync

## Development

```bash
npm install
npm start            # run in development
npm run package      # build an installer for this platform
```

Environment (`.env`, see `.env.example`):

```
DATABASE_URL="file:./agripos.db"
MONGODB_URI="mongodb+srv://USER:PASSWORD@CLUSTER.mongodb.net/"   # optional, development only
MONGODB_DB="infinity_pos"
SYNC_INTERVAL_MINUTES="5"
```

Local database: `npm run migrate:local` (SQLite via Prisma 7).

## Cloud sync (MongoDB Atlas)

The installed app doesn't read `.env`. Set the connection in **Settings → Sync & Backup → Cloud database**. The connection string is stored encrypted with the computer's keychain, and `MONGODB_URI` in `.env` is only a fallback for development.

Atlas setup:
1. Create a cluster and a database user that can read and write only the `infinity_pos` database.
2. Under **Network Access**, allow the shops' IP addresses. If they change, allow `0.0.0.0/0` and rely on a strong password.
3. Copy the `mongodb+srv://…` connection string into Settings, then press **Test connection** and **Save connection**.

No schema or migrations are needed. Each table becomes a collection (`customers`, `products`, `transactions`, …), sale and purchase-order items are stored inside their parent document, and indexes are created automatically. The newest change of a record wins, judged by `updatedAt`. Each write also gets a server-time `_syncedAt`, so a shop with a wrong PC clock still receives every change. On a new computer, log in, set the connection, then press **Restore everything from cloud**.

Prisma 7 doesn't support MongoDB yet, so sync uses the official `mongodb` Node.js driver. The local database stays on Prisma + SQLite.

## Architecture

- `src/main/`: Electron main process. All database writes happen here.
  - `main.ts` registers every IPC channel through `handle()`, which checks the login session and the role permission. It also strips password hashes from every response.
  - `services/salesService.ts` handles checkout, refunds, the daily report and dashboard stats. Each sale or refund runs in a single database transaction.
  - `services/printService.ts` prints receipts and reports to a network ESC/POS printer (TCP 9100) or an OS printer.
  - `services/backupService.ts` handles backup and restore and daily auto-backups (kept in the app data `backups/` folder).
  - `services/syncService.ts` pushes and pulls changes to MongoDB Atlas with the `mongodb` driver. It reports its status to the UI.
  - `services/licenseService.ts` handles signed license keys tied to one machine, the 14-day trial, and the clock-rollback check.
- `src/renderer/`: React UI. It talks to the main process only through `window.api` (`src/main/preload.ts`).
- `src/shared/permissions.ts`: the role to permission map, used by both sides.

## Roles

| Role | Access |
|---|---|
| ADMIN, MANAGER | Everything |
| SUPERVISOR | POS, refunds, inventory/vendors, customers, eggs, financial, reports |
| CASHIER | POS, customers, reports |
| COLLECTOR | Egg collection, customers |

A new install creates `admin` / `admin123`, and the app asks for a new password at first login. Staff are deactivated, not deleted, so their sales history is kept.

## Licensing (vendor only)

Keys are signed with an Ed25519 private key kept in `license-keys/private.pem`. This file is in `.gitignore` and is never shipped with the app. **Back it up somewhere safe.** If it's lost, you can't issue new keys for builds already sold.

```bash
# one time: create key pair (already done for this repo)
npm run license:init

# issue a key: the customer reads the machine code from the app's license screen
npm run license:issue -- --machine ABCD-1234-EF56-7890 --name "Shop name" --days 365
# omit --days for a key that never expires

npm run license:verify -- IPOS1.xxxxx.yyyyy
```

Installs that were activated with the old shared key keep working, but only on the computer where they were activated.
