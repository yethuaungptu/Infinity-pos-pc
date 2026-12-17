// Offline-first Sync Service (Main process)
// Pushes local SQLite changes to MongoDB Atlas and pulls changes made by
// other shops/computers.
//
// Each Prisma model is one MongoDB collection. A record's `id` becomes the
// document `_id`. Sale and purchase-order items are stored inside their
// parent document as an `items` array.
//
// Conflicts: the copy with the newest `updatedAt` wins (a push never
// overwrites a newer cloud copy, and a pull never overwrites a newer local
// copy). Every write stamps `_syncedAt` with the Atlas server clock, so
// pulls don't depend on each shop's PC clock being right.

import 'dotenv/config';
import { safeStorage } from 'electron';
import { MongoClient, Db, MongoBulkWriteError } from 'mongodb';
import { databaseService } from '../database.js';

const SYNC_LAST_PUSH_KEY = 'SYNC_LAST_PUSH';
const SYNC_LAST_PULL_KEY = 'SYNC_LAST_PULL_MONGO'; // server-time mark (new key)
// Atlas connection saved from the Settings screen (URI encrypted with the
// operating system keychain via Electron safeStorage).
const CLOUD_URI_KEY = 'CLOUD_MONGODB_URI_ENC';
const CLOUD_DB_KEY = 'CLOUD_MONGODB_DB';
const DEFAULT_DB_NAME = 'infinity_pos';
const BATCH_SIZE = 500;
// Re-check this much of the recent past on every pull, so writes that other
// shops were committing while we read are never skipped (re-reading is cheap:
// unchanged records are ignored).
const PULL_OVERLAP_MS = 2 * 60 * 1000;

interface SyncModel {
  model: string; // Prisma model name (local)
  collection: string; // MongoDB collection name
  itemsFk?: 'transactionId' | 'purchaseOrderId'; // embedded child items
}

// Order matters for pulls/restores: parents before children (foreign keys).
const SYNC_MODELS: SyncModel[] = [
  { model: 'staff', collection: 'staff' },
  { model: 'customer', collection: 'customers' },
  { model: 'vendor', collection: 'vendors' },
  { model: 'product', collection: 'products' },
  { model: 'collectionRoute', collection: 'collection_routes' },
  { model: 'eggCollection', collection: 'egg_collections' },
  { model: 'eggDelivery', collection: 'egg_deliveries' },
  { model: 'eggInventory', collection: 'egg_inventory' },
  { model: 'transaction', collection: 'transactions', itemsFk: 'transactionId' },
  { model: 'purchaseOrder', collection: 'purchase_orders', itemsFk: 'purchaseOrderId' },
  { model: 'paymentRecord', collection: 'payment_records' },
  { model: 'expense', collection: 'expenses' },
];

// Only used by "Restore from cloud" (not pushed by the regular sync).
const RESTORE_ONLY_MODELS: SyncModel[] = [
  { model: 'store', collection: 'stores' },
  { model: 'systemSetting', collection: 'system_settings' },
];

// Settings that are the same for every computer of a shop (receipt header,
// shop name, address, phone, tax). Printer and backup settings stay local.
// SHOP_LICENSE_KEY: a shop license activated on one computer reaches the
// others; each still has to get a free place (see licenseService).
const SHARED_SETTING_KEYS = ['APP_SETTINGS_STORE', 'SHOP_LICENSE_KEY'];
const SHARED_SETTINGS_COLLECTION = 'shared_settings';

const toDate = (value?: string | null) =>
  value ? new Date(value) : new Date(0);

// Local record -> MongoDB document
const toDoc = (record: any, itemsFk?: string) => {
  const { id, items, ...rest } = record;
  const doc: any = { _id: id, ...rest };
  if (itemsFk && Array.isArray(items)) {
    doc.items = items.map((item: any) => {
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { [itemsFk]: _parent, ...itemRest } = item;
      return itemRest;
    });
  }
  return doc;
};

// MongoDB document -> local record data (items returned separately)
const fromDoc = (doc: any) => {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { _id, _syncedAt, items, ...rest } = doc;
  return { data: { id: _id, ...rest }, items: (items || []) as any[] };
};

const isDuplicateKeyOnly = (error: unknown) => {
  if (!(error instanceof MongoBulkWriteError)) return false;
  const writeErrors = Array.isArray(error.writeErrors)
    ? error.writeErrors
    : [error.writeErrors];
  return writeErrors.length > 0 && writeErrors.every((e: any) => e?.code === 11000);
};

export interface SyncStatus {
  state: 'idle' | 'syncing' | 'offline' | 'error' | 'disabled';
  lastSuccessAt: string | null;
  lastAttemptAt: string | null;
  lastError: string | null;
}

export class SyncServiceClass {
  private syncInterval: NodeJS.Timeout | null = null;
  private mongo: MongoClient | null = null;
  private db: Db | null = null;
  private indexesReady = false;
  private running: Promise<void> | null = null;
  private listeners: ((status: SyncStatus) => void)[] = [];
  private syncedHooks: (() => Promise<unknown> | unknown)[] = [];
  private status: SyncStatus = {
    state: 'idle',
    lastSuccessAt: null,
    lastAttemptAt: null,
    lastError: null,
  };

  getStatus(): SyncStatus {
    return { ...this.status };
  }

  onStatusChange(listener: (status: SyncStatus) => void) {
    this.listeners.push(listener);
  }

  // Runs after every successful sync (used to re-check the shop license).
  onSynced(hook: () => Promise<unknown> | unknown) {
    this.syncedHooks.push(hook);
  }

  // The shop's cloud database, or null when not set up / unreachable.
  async getCloudDb(): Promise<Db | null> {
    return this.getDb();
  }

  private setStatus(patch: Partial<SyncStatus>) {
    this.status = { ...this.status, ...patch };
    for (const l of this.listeners) {
      try {
        l(this.getStatus());
      } catch {
        /* ignore */
      }
    }
  }

  // Apply settings from the Settings screen.
  configure(options: { enabled: boolean; intervalMinutes?: number }) {
    this.stop();
    if (!options.enabled) {
      this.setStatus({ state: 'disabled' });
      return;
    }
    if (this.status.state === 'disabled') this.setStatus({ state: 'idle' });
    this.start(options.intervalMinutes || 5);
  }

  private async logSync(
    success: boolean,
    error?: string,
    operation: 'BULK_SYNC' | 'CREATE' | 'UPDATE' | 'DELETE' = 'BULK_SYNC',
    tableName = 'all',
    recordId = 'sync',
  ) {
    try {
      await databaseService.create('syncLog', {
        tableName,
        recordId,
        operation,
        success,
        error: error || null,
      });
    } catch (logError) {
      console.warn('[sync] Failed to write sync log:', logError);
    }
  }

  private async getSetting(key: string): Promise<string | null> {
    const client = databaseService.getLocalClient();
    const row = await client.systemSetting.findUnique({ where: { key } });
    return row ? row.value : null;
  }

  private async setSetting(key: string, value: string) {
    const client = databaseService.getLocalClient();
    await client.systemSetting.upsert({
      where: { key },
      create: {
        key,
        value,
        type: 'STRING',
        category: 'sync',
        description: 'Sync metadata',
      },
      update: { value, type: 'STRING', category: 'sync' },
    });
  }

  // ---------- cloud connection settings ----------
  // Settings screen first; .env (MONGODB_URI / MONGODB_DB) as a fallback for
  // development.
  private async getCloudConfig(): Promise<{ uri: string | null; dbName: string }> {
    let uri: string | null = null;
    const stored = await this.getSetting(CLOUD_URI_KEY);
    if (stored) {
      try {
        const { result, shouldReEncrypt } = await safeStorage.decryptStringAsync(
          Buffer.from(stored, 'base64'),
        );
        uri = result;
        // The OS rotated its key: store the value again with the new key.
        if (shouldReEncrypt) {
          const again = await safeStorage.encryptStringAsync(result);
          await this.setSetting(CLOUD_URI_KEY, again.toString('base64'));
        }
      } catch (error) {
        console.warn('[sync] Saved Atlas connection could not be decrypted on this computer.');
      }
    }
    if (!uri) uri = process.env.MONGODB_URI || null;
    const dbName =
      (await this.getSetting(CLOUD_DB_KEY)) || process.env.MONGODB_DB || DEFAULT_DB_NAME;
    return { uri, dbName };
  }

  // What the Settings screen shows (never the password).
  async getCloudSettings() {
    const { uri, dbName } = await this.getCloudConfig();
    let host: string | null = null;
    if (uri) {
      const m = /^mongodb(?:\+srv)?:\/\/(?:[^@/]*@)?([^/?]+)/.exec(uri);
      host = m ? m[1] : 'configured';
    }
    const fromSettings = !!(await this.getSetting(CLOUD_URI_KEY));
    return { configured: !!uri, host, dbName, source: fromSettings ? 'settings' : uri ? 'env' : null };
  }

  private static validateUri(uri: string) {
    if (!/^mongodb(\+srv)?:\/\//.test(uri)) {
      throw new Error('The connection string must start with mongodb+srv:// or mongodb://');
    }
  }

  // Tries a connection string without saving it.
  async testCloudConnection(input?: { uri?: string; dbName?: string }) {
    const current = await this.getCloudConfig();
    const uri = input?.uri?.trim() || current.uri;
    const dbName = input?.dbName?.trim() || current.dbName;
    if (!uri) throw new Error('Enter the MongoDB Atlas connection string first.');
    SyncServiceClass.validateUri(uri);
    const client = new MongoClient(uri, {
      appName: 'InfinityPOS',
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });
    try {
      await client.connect();
      await client.db(dbName).command({ ping: 1 });
      return { ok: true, message: `Connected to database "${dbName}".` };
    } catch (error: any) {
      return { ok: false, message: error?.message || 'Connection failed.' };
    } finally {
      await client.close().catch(() => {});
    }
  }

  // Saves (or clears, with an empty uri) the Atlas connection.
  async saveCloudSettings(input: { uri?: string; dbName?: string }) {
    const uri = (input?.uri || '').trim();
    const dbName = (input?.dbName || '').trim() || DEFAULT_DB_NAME;
    const client = databaseService.getLocalClient();
    if (uri) {
      SyncServiceClass.validateUri(uri);
      if (!(await safeStorage.isAsyncEncryptionAvailable())) {
        throw new Error('Secure storage is not available on this computer.');
      }
      const encrypted = (await safeStorage.encryptStringAsync(uri)).toString('base64');
      await this.setSetting(CLOUD_URI_KEY, encrypted);
    } else if (input?.uri === '') {
      await client.systemSetting.deleteMany({ where: { key: CLOUD_URI_KEY } });
    }
    await this.setSetting(CLOUD_DB_KEY, dbName);
    // Reconnect with the new settings on the next sync.
    await this.mongo?.close().catch(() => {});
    this.mongo = null;
    this.db = null;
    this.indexesReady = false;
    return this.getCloudSettings();
  }

  // ---------- MongoDB connection ----------
  private async getDb(): Promise<Db | null> {
    if (this.db) return this.db;

    const { uri, dbName } = await this.getCloudConfig();
    if (!uri) {
      console.warn('[sync] No MongoDB Atlas connection set - cloud sync is off.');
      return null;
    }

    try {
      this.mongo = new MongoClient(uri, {
        appName: 'InfinityPOS',
        serverSelectionTimeoutMS: 10000,
        connectTimeoutMS: 10000,
      });
      await this.mongo.connect();
      this.db = this.mongo.db(dbName);
      console.log('[sync] Connected to MongoDB Atlas');
      return this.db;
    } catch (error) {
      console.error('[sync] Failed to connect to MongoDB:', error);
      await this.mongo?.close().catch(() => {});
      this.mongo = null;
      this.db = null;
      return null;
    }
  }

  // Indexes are created once per app run (no-op if they already exist).
  private async ensureIndexes(db: Db) {
    if (this.indexesReady) return;
    for (const name of [
      ...[...SYNC_MODELS, ...RESTORE_ONLY_MODELS].map((m) => m.collection),
      SHARED_SETTINGS_COLLECTION,
    ]) {
      const col = db.collection(name);
      await col.createIndex({ _syncedAt: 1 });
      await col.createIndex({ updatedAt: 1 });
    }
    await db.collection('devices').createIndex({ shopId: 1 });
    this.indexesReady = true;
  }

  private async serverTime(db: Db): Promise<Date> {
    const hello = await db.command({ hello: 1 });
    return hello.localTime instanceof Date ? hello.localTime : new Date();
  }

  private async isOnline(): Promise<boolean> {
    try {
      const db = await this.getDb();
      if (!db) return false;
      await db.command({ ping: 1 });
      return true;
    } catch (error) {
      console.error('[sync] Cloud connection check failed:', error);
      return false;
    }
  }

  async close() {
    this.stop();
    await this.mongo?.close().catch(() => {});
    this.mongo = null;
    this.db = null;
  }

  // ---------- scheduling ----------
  start(intervalMinutes = 5) {
    if (this.syncInterval) return;
    this.syncInterval = setInterval(
      () => this.syncNow(),
      intervalMinutes * 60 * 1000,
    );
    this.syncNow();
  }

  stop() {
    if (this.syncInterval) {
      clearInterval(this.syncInterval);
      this.syncInterval = null;
    }
  }

  async syncNow() {
    // Never run two syncs at once (timer + manual button).
    if (this.running) return this.running;
    this.running = this.runSync().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  private async runSync() {
    this.setStatus({ state: 'syncing', lastAttemptAt: new Date().toISOString() });
    const online = await this.isOnline();
    console.log(`[sync] Sync triggered. Online status: ${online}`);
    if (!online) {
      const { uri } = await this.getCloudConfig();
      const reason = uri
        ? 'Offline or MongoDB Atlas unreachable'
        : 'Cloud sync not set up (Settings > Sync & Backup)';
      await this.logSync(false, reason);
      this.setStatus({ state: 'offline', lastError: reason });
      return;
    }

    try {
      const db = (await this.getDb())!;
      await this.ensureIndexes(db);
      await this.pushLocalChanges(db);
      await this.pullCloudChanges(db);
      console.log('[sync] Sync completed.');
      await this.logSync(true);
      for (const hook of this.syncedHooks) {
        try {
          await hook();
        } catch (error) {
          console.warn('[sync] after-sync task failed:', error);
        }
      }
      this.setStatus({
        state: 'idle',
        lastSuccessAt: new Date().toISOString(),
        lastError: null,
      });
    } catch (error) {
      console.error('[sync] Sync failed:', error);
      const message = error instanceof Error ? error.message : String(error);
      await this.logSync(false, message);
      this.setStatus({ state: 'error', lastError: message });
    }
  }

  // ---------- push ----------
  private async pushModel(db: Db, m: SyncModel, since: Date) {
    const local = databaseService.getLocalClient() as any;
    const records = await local[m.model].findMany({
      where: { updatedAt: { gt: since } },
      ...(m.itemsFk ? { include: { items: true } } : {}),
    });
    if (!records.length) return 0;

    const col = db.collection(m.collection);
    for (let i = 0; i < records.length; i += BATCH_SIZE) {
      const ops = records.slice(i, i + BATCH_SIZE).map((record: any) => {
        const doc = toDoc(record, m.itemsFk);
        return {
          updateOne: {
            // Only replace when the cloud copy is not newer.
            filter: { _id: doc._id, updatedAt: { $lte: doc.updatedAt } },
            update: [
              {
                $replaceWith: {
                  $mergeObjects: [{ $literal: doc }, { _syncedAt: '$$NOW' }],
                },
              },
            ],
            upsert: true,
          },
        };
      });
      try {
        await col.bulkWrite(ops as any, { ordered: false });
      } catch (error) {
        // Duplicate _id means the cloud already has a newer copy: keep it.
        if (!isDuplicateKeyOnly(error)) throw error;
      }
    }
    return records.length;
  }

  private async pushLocalChanges(db: Db) {
    // Changes made while the push runs are picked up next time.
    const pushStartedAt = new Date();
    const lastPush = toDate(await this.getSetting(SYNC_LAST_PUSH_KEY));
    console.log(`[sync] Push: changes since ${lastPush.toISOString()}`);

    for (const m of SYNC_MODELS) {
      const count = await this.pushModel(db, m, lastPush);
      if (count) console.log(`[sync] Push ${m.model}: ${count}`);
    }
    await this.pushSharedSettings(db, lastPush);

    await this.setSetting(SYNC_LAST_PUSH_KEY, pushStartedAt.toISOString());
  }

  // ---------- shared settings (keyed by setting name, not by row id) ----------
  private async pushSharedSettings(db: Db, since: Date) {
    const local = databaseService.getLocalClient();
    const rows = await local.systemSetting.findMany({
      where: { key: { in: SHARED_SETTING_KEYS }, updatedAt: { gt: since } },
    });
    if (!rows.length) return;
    const ops = rows.map((row: any) => {
      const doc = {
        _id: row.key,
        value: row.value,
        type: row.type,
        category: row.category,
        updatedAt: row.updatedAt,
      };
      return {
        updateOne: {
          filter: { _id: doc._id, updatedAt: { $lte: doc.updatedAt } },
          update: [
            {
              $replaceWith: {
                $mergeObjects: [{ $literal: doc }, { _syncedAt: '$$NOW' }],
              },
            },
          ],
          upsert: true,
        },
      };
    });
    try {
      await db
        .collection(SHARED_SETTINGS_COLLECTION)
        .bulkWrite(ops as any, { ordered: false });
    } catch (error) {
      if (!isDuplicateKeyOnly(error)) throw error;
    }
  }

  // Applies shared settings from the cloud; returns the newest _syncedAt seen.
  private async pullSharedSettings(db: Db, since: Date | null): Promise<Date | null> {
    const local = databaseService.getLocalClient();
    const filter = since ? { _syncedAt: { $gt: since } } : {};
    let newest: Date | null = null;
    const docs = await db
      .collection(SHARED_SETTINGS_COLLECTION)
      .find(filter as any)
      .toArray();
    for (const doc of docs as any[]) {
      if (!SHARED_SETTING_KEYS.includes(String(doc._id))) continue;
      const existing = await local.systemSetting.findUnique({
        where: { key: String(doc._id) },
      });
      if (
        !existing ||
        !doc.updatedAt ||
        new Date(existing.updatedAt) < new Date(doc.updatedAt)
      ) {
        await local.systemSetting.upsert({
          where: { key: String(doc._id) },
          create: {
            key: String(doc._id),
            value: doc.value,
            type: doc.type || 'JSON',
            category: doc.category || 'app',
            updatedAt: doc.updatedAt,
          },
          update: { value: doc.value, updatedAt: doc.updatedAt },
        });
      }
      if (doc._syncedAt && (!newest || doc._syncedAt > newest)) newest = doc._syncedAt;
    }
    return newest;
  }

  // ---------- pull ----------
  private async upsertLocal(m: SyncModel, doc: any, onlyIfNewer: boolean) {
    const local = databaseService.getLocalClient() as any;
    const { data, items } = fromDoc(doc);
    const existing = await local[m.model].findUnique({ where: { id: data.id } });

    if (
      onlyIfNewer &&
      existing &&
      existing.updatedAt &&
      data.updatedAt &&
      new Date(existing.updatedAt) >= new Date(data.updatedAt)
    ) {
      return false;
    }

    const { id, ...withoutId } = data;
    if (m.itemsFk) {
      const itemRows = items.map((item: any) => {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { [m.itemsFk as string]: _p, ...rest } = item;
        return rest;
      });
      if (existing) {
        await local[m.model].update({
          where: { id },
          data: { ...withoutId, items: { deleteMany: {}, create: itemRows } },
        });
      } else {
        await local[m.model].create({
          data: { ...data, items: { create: itemRows } },
        });
      }
    } else if (existing) {
      await local[m.model].update({ where: { id }, data: withoutId });
    } else {
      await local[m.model].create({ data });
    }
    return true;
  }

  private async pullCloudChanges(db: Db) {
    const lastPull = toDate(await this.getSetting(SYNC_LAST_PULL_KEY));
    const pullStartedAt = await this.serverTime(db);
    let newestSeen = lastPull;
    let firstFailed: Date | null = null;
    console.log(`[sync] Pull: cloud changes since ${lastPull.toISOString()}`);

    for (const m of SYNC_MODELS) {
      const cursor = db
        .collection(m.collection)
        .find({ _syncedAt: { $gt: lastPull } })
        .sort({ _syncedAt: 1 });
      let applied = 0;
      for await (const doc of cursor) {
        try {
          if (await this.upsertLocal(m, doc, true)) applied += 1;
        } catch (error) {
          // e.g. a record pointing at a row this computer doesn't have yet;
          // it is retried by "Restore from cloud" or a later sync.
          console.warn(`[sync] Pull ${m.model} ${doc._id} skipped:`, error);
          if (doc._syncedAt && (!firstFailed || doc._syncedAt < firstFailed)) {
            firstFailed = doc._syncedAt;
          }
          await this.logSync(
            false,
            error instanceof Error ? error.message : String(error),
            'UPDATE',
            m.model,
            String(doc._id),
          );
        }
        if (doc._syncedAt && doc._syncedAt > newestSeen) newestSeen = doc._syncedAt;
      }
      if (applied) console.log(`[sync] Pull ${m.model}: ${applied}`);
    }

    const newestSetting = await this.pullSharedSettings(db, lastPull);
    if (newestSetting && newestSetting > newestSeen) newestSeen = newestSetting;

    // Server-time mark, so a shop with a wrong PC clock still gets everything.
    // Never move past a record that failed, or past the overlap window.
    let mark = newestSeen.getTime();
    mark = Math.min(mark, pullStartedAt.getTime() - PULL_OVERLAP_MS);
    if (firstFailed) mark = Math.min(mark, (firstFailed as Date).getTime() - 1);
    mark = Math.max(mark, lastPull.getTime());
    await this.setSetting(SYNC_LAST_PULL_KEY, new Date(mark).toISOString());
  }

  // ---------- logs ----------
  async getSyncLogs(limit = 50) {
    return databaseService.findMany('syncLog', {
      orderBy: { syncedAt: 'desc' },
      take: limit,
    });
  }

  async clearSyncLogs() {
    await databaseService.deleteMany('syncLog');
    console.log('[sync] Sync logs cleared');
  }

  // Downloads everything from MongoDB Atlas into the local database
  // (used on a new or reinstalled computer).
  async restoreAllFromCloud() {
    const db = await this.getDb();
    if (!db) {
      const { uri } = await this.getCloudConfig();
      throw new Error(
        uri
          ? 'Could not connect to MongoDB Atlas.'
          : 'Cloud sync is not set up. Add MONGODB_URI to .env or set the connection in Settings.',
      );
    }
    const local = databaseService.getLocalClient() as any;
    const ordered = [RESTORE_ONLY_MODELS[0], ...SYNC_MODELS, RESTORE_ONLY_MODELS[1]];

    for (const m of ordered) {
      if (!local[m.model]) continue;
      try {
        let count = 0;
        for await (const doc of db.collection(m.collection).find({})) {
          // Never replace a newer local copy with an older cloud one.
          await this.upsertLocal(m, doc, true);
          count += 1;
        }
        console.log(`[restore] ${m.model}: ${count} records`);
      } catch (err) {
        console.warn(`[restore] Failed to restore ${m.model}:`, err);
      }
    }

    try {
      await this.pullSharedSettings(db, null);
    } catch (err) {
      console.warn('[restore] Failed to restore shop settings:', err);
    }

    // Everything is local now: start incremental sync from here.
    const serverNow = await this.serverTime(db);
    await this.setSetting(
      SYNC_LAST_PULL_KEY,
      new Date(serverNow.getTime() - PULL_OVERLAP_MS).toISOString(),
    );
    console.log('[restore] Restore from cloud complete.');
  }
}

export const SyncService = new SyncServiceClass();
