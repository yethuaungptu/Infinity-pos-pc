// Tables and columns added after the first release. They are applied on every
// start-up to the local SQLite database (new installs, existing shops and the
// development database alike). Each statement must be safe to run again:
// use CREATE ... IF NOT EXISTS.
//
// When a model is added to prisma/schema.prisma, add its SQL here too.

export const SCHEMA_UPGRADES: { name: string; sql: string }[] = [
  {
    name: 'add_expenses',
    sql: `
CREATE TABLE IF NOT EXISTS "expenses" (
    "id" TEXT NOT NULL PRIMARY KEY,
    "expenseDate" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "category" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "amount" REAL NOT NULL,
    "paymentMethod" TEXT NOT NULL DEFAULT 'CASH',
    "paidTo" TEXT,
    "referenceNumber" TEXT,
    "notes" TEXT,
    "staffId" TEXT NOT NULL,
    "voided" BOOLEAN NOT NULL DEFAULT false,
    "voidedAt" DATETIME,
    "voidedBy" TEXT,
    "voidReason" TEXT,
    "synced" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" DATETIME NOT NULL,
    CONSTRAINT "expenses_staffId_fkey" FOREIGN KEY ("staffId") REFERENCES "staff" ("id") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX IF NOT EXISTS "expenses_expenseDate_idx" ON "expenses"("expenseDate");
`,
  },
];
