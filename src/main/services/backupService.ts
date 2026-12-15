// Backup Service (main process)
// Local database backup/restore to a file, plus automatic daily backups.

import fs from 'fs';
import path from 'path';
import Database from 'better-sqlite3';
import { app, dialog, BrowserWindow } from 'electron';
import { databaseService } from '../database';
import { AppSettingsService, audit } from './appSettingsService';

const REQUIRED_TABLES = ['system_settings', 'staff', 'products', 'transactions'];

const stamp = () => {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}${p(
    d.getMinutes(),
  )}${p(d.getSeconds())}`;
};

export class BackupServiceClass {
  private timer: NodeJS.Timeout | null = null;

  backupDir() {
    return path.join(app.getPath('userData'), 'backups');
  }

  // Consistent copy of the live database (safe while the app is running).
  async backupTo(destination: string) {
    fs.mkdirSync(path.dirname(destination), { recursive: true });
    const db = new Database(databaseService.getDbPath(), { readonly: true });
    try {
      await db.backup(destination);
    } finally {
      db.close();
    }
    return destination;
  }

  async backupWithDialog(staffId?: string) {
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    const result = await dialog.showSaveDialog(win, {
      title: 'Save database backup',
      defaultPath: path.join(app.getPath('documents'), `infinity-pos-backup_${stamp()}.db`),
      filters: [{ name: 'Database backup', extensions: ['db'] }],
    });
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };
    await this.backupTo(result.filePath);
    await audit('database', 'backup', 'CREATE', staffId, { path: result.filePath });
    return { ok: true, path: result.filePath };
  }

  private validateBackupFile(file: string) {
    let db: Database.Database | null = null;
    try {
      db = new Database(file, { readonly: true, fileMustExist: true });
      const rows = db
        .prepare("SELECT name FROM sqlite_master WHERE type='table'")
        .all() as { name: string }[];
      const names = new Set(rows.map((r) => r.name));
      const missing = REQUIRED_TABLES.filter((t) => !names.has(t));
      if (missing.length) {
        throw new Error(`Not an Infinity POS backup (missing: ${missing.join(', ')}).`);
      }
    } catch (e: any) {
      throw new Error(e?.message?.startsWith('Not an') ? e.message : 'The selected file is not a valid backup.');
    } finally {
      db?.close();
    }
  }

  // Replaces the current database with a backup, then restarts the app.
  async restoreWithDialog(staffId?: string) {
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    const pick = await dialog.showOpenDialog(win, {
      title: 'Restore database from backup',
      properties: ['openFile'],
      filters: [{ name: 'Database backup', extensions: ['db'] }],
    });
    if (pick.canceled || !pick.filePaths[0]) return { ok: false, canceled: true };
    const source = pick.filePaths[0];
    this.validateBackupFile(source);

    const confirm = await dialog.showMessageBox(win, {
      type: 'warning',
      buttons: ['Cancel', 'Restore and restart'],
      defaultId: 0,
      cancelId: 0,
      title: 'Restore backup',
      message: 'Replace ALL current data with this backup?',
      detail:
        'The current database is saved first in the backups folder, so this can be undone. The app restarts after the restore.',
    });
    if (confirm.response !== 1) return { ok: false, canceled: true };

    const dbPath = databaseService.getDbPath();
    // Safety copy of what we are about to overwrite.
    const safety = path.join(this.backupDir(), `before-restore_${stamp()}.db`);
    await this.backupTo(safety);
    await audit('database', 'restore', 'UPDATE', staffId, { from: source, safetyCopy: safety });

    await databaseService.disconnect();
    for (const suffix of ['-wal', '-shm', '-journal']) {
      try {
        fs.rmSync(dbPath + suffix, { force: true });
      } catch {
        /* ignore */
      }
    }
    fs.copyFileSync(source, dbPath);

    app.relaunch();
    app.exit(0);
    return { ok: true };
  }

  listBackups() {
    const dir = this.backupDir();
    if (!fs.existsSync(dir)) return [];
    return fs
      .readdirSync(dir)
      .filter((f) => f.endsWith('.db'))
      .map((f) => {
        const st = fs.statSync(path.join(dir, f));
        return { name: f, size: st.size, createdAt: st.mtime };
      })
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }

  // Daily automatic backup into userData/backups, pruned by retention days.
  async runAutoBackup() {
    const sync = await AppSettingsService.getGroup('sync', {
      localAutoBackup: true,
      backupRetentionDays: 14,
    } as any);
    if (sync.localAutoBackup === false) return;

    const dir = this.backupDir();
    const today = stamp().slice(0, 10);
    const exists =
      fs.existsSync(dir) &&
      fs.readdirSync(dir).some((f) => f.startsWith(`auto_${today}`));
    if (!exists) {
      await this.backupTo(path.join(dir, `auto_${stamp()}.db`));
      console.log('[backup] Automatic daily backup created.');
    }

    const keepDays = Math.max(Number(sync.backupRetentionDays) || 14, 1);
    const cutoff = Date.now() - keepDays * 86400000;
    for (const f of fs.readdirSync(dir)) {
      if (!f.startsWith('auto_')) continue;
      const full = path.join(dir, f);
      if (fs.statSync(full).mtime.getTime() < cutoff) fs.rmSync(full, { force: true });
    }
  }

  start() {
    if (this.timer) return;
    const run = () => this.runAutoBackup().catch((e) => console.warn('[backup] auto backup failed:', e));
    setTimeout(run, 60 * 1000); // shortly after startup
    this.timer = setInterval(run, 6 * 60 * 60 * 1000);
  }
}

export const BackupService = new BackupServiceClass();
