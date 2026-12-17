# Infinity POS

Offline-first desktop point of sale for livestock farms and their supply shops (feed, medicine, equipment, egg collection), built with Electron, React, Prisma and SQLite. It syncs to a MongoDB Atlas cloud database when one is reachable.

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

### First-time setup

A computer with no staff accounts shows a setup screen instead of the login page.

The quickest way is **Open the shop setup file**: the `.ipos` file made in the IPOS License Generator (Shop setup). After the PIN, it fills in the shop details, the shop's Atlas connection and its shop license. It also checks the cloud database: an empty one means a new shop, and one with accounts means this computer joins it. Setting up from the file needs the internet once.

Or set up by hand:

- **Set up a new shop** (first computer): shop name, address and phone (used on receipts), the owner's admin account, and the shop's own MongoDB Atlas connection.
- **Join an existing shop** (each extra computer): enter the shop's Atlas connection. The shop's data and staff accounts are downloaded, so everyone logs in with the same username and password on every computer.

Then enter the license key for that computer, or skip it to use the 14-day trial. Each computer needs its own key, because keys are tied to its Device ID. More staff accounts are added from the **Staff** screen. Staff are deactivated, not deleted, so their sales history is kept.

The setup screen only works while a computer has no accounts, so it can't be used later to take over a shop.

### Forgotten admin password

On the login page, **Forgot admin password?** shows the Device ID. The vendor makes a one-time code for that computer:

```bash
npm run license:reset -- --machine ABCD-1234-EF56-7890        # valid 24 hours
```

The shop enters the code, an admin or manager username, and a new password. Each code works once, on that computer only, and works offline.

## Licensing

- **Shop license** (`IPOSS1…`): one key for a whole shop, for a set number of computers. It needs the shop's Atlas database. Each computer takes a place in its `devices` collection: on activation, at startup and after every sync. A computer that's offline when activated has 7 days to connect once. The shop sees and frees places in **Settings > License & Computers**. A key entered on one computer reaches the others at their next sync.
- **Single-computer key** (`IPOS1…`): tied to one Device ID, checked fully offline. Use it for shops without a cloud database.

Make both, plus setup files and reset codes, with the IPOS License Generator app. The command line below does the same for single-computer keys and reset codes.

## Licensing tools (vendor only)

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
