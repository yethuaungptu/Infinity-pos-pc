// Key/value app settings stored in the system_settings table,
// plus a small audit-log helper used by the sales, refund and auth code.

import { databaseService } from '../database';

type SettingType = 'STRING' | 'NUMBER' | 'BOOLEAN' | 'JSON';
type AuditAction = 'CREATE' | 'UPDATE' | 'DELETE' | 'LOGIN' | 'LOGOUT' | 'SYNC';

// Settings groups the Settings screen saves. Stored as JSON under these keys.
export const SETTINGS_GROUPS = [
  'store',
  'payment',
  'printer',
  'sync',
  'notifications',
] as const;
export type SettingsGroup = (typeof SETTINGS_GROUPS)[number];
const groupKey = (group: string) => `APP_SETTINGS_${group.toUpperCase()}`;

export class AppSettingsServiceClass {
  async get(key: string): Promise<string | null> {
    const client = databaseService.getLocalClient();
    const row = await client.systemSetting.findUnique({ where: { key } });
    return row ? row.value : null;
  }

  async set(
    key: string,
    value: string,
    category = 'general',
    type: SettingType = 'STRING',
    updatedBy?: string,
  ) {
    const client = databaseService.getLocalClient();
    await client.systemSetting.upsert({
      where: { key },
      create: { key, value, category, type, updatedBy },
      update: { value, category, type, updatedBy },
    });
  }

  async remove(key: string) {
    const client = databaseService.getLocalClient();
    await client.systemSetting.deleteMany({ where: { key } });
  }

  async getJSON<T = any>(key: string, fallback: T): Promise<T> {
    const raw = await this.get(key);
    if (!raw) return fallback;
    try {
      return JSON.parse(raw) as T;
    } catch {
      return fallback;
    }
  }

  async setJSON(key: string, value: unknown, category = 'app', updatedBy?: string) {
    await this.set(key, JSON.stringify(value), category, 'JSON', updatedBy);
  }

  // All settings groups as one object: { store: {...}, payment: {...}, ... }
  async getAppSettings(): Promise<Record<string, any>> {
    const result: Record<string, any> = {};
    for (const group of SETTINGS_GROUPS) {
      result[group] = await this.getJSON(groupKey(group), null);
    }
    return result;
  }

  async saveAppSettings(settings: Record<string, any>, updatedBy?: string) {
    for (const group of SETTINGS_GROUPS) {
      if (settings && settings[group] !== undefined) {
        await this.setJSON(groupKey(group), settings[group], 'app', updatedBy);
      }
    }
    return this.getAppSettings();
  }

  async getGroup<T = any>(group: SettingsGroup, fallback: T): Promise<T> {
    const value = await this.getJSON<T | null>(groupKey(group), null);
    return value ? { ...fallback, ...value } : fallback;
  }
}

export const AppSettingsService = new AppSettingsServiceClass();

export async function audit(
  tableName: string,
  recordId: string,
  action: AuditAction,
  userId?: string | null,
  newValues?: unknown,
  oldValues?: unknown,
) {
  try {
    const client = databaseService.getLocalClient();
    await client.auditLog.create({
      data: {
        tableName,
        recordId,
        action,
        userId: userId || null,
        newValues: newValues === undefined ? undefined : (newValues as any),
        oldValues: oldValues === undefined ? undefined : (oldValues as any),
        userAgent: 'desktop',
      },
    });
  } catch (error) {
    // Never block the business action because the audit write failed.
    console.warn('[audit] failed to write audit log:', error);
  }
}
