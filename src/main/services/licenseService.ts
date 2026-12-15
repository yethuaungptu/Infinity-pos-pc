// License Service (main process)
//
// Keys are signed with an Ed25519 private key that only the vendor holds
// (see scripts/license-keygen.mjs). The app ships only the public key, so a
// key cannot be forged, and each key is tied to one machine code.
//
// Key format:  IPOS1.<base64url(JSON payload)>.<base64url(signature)>
// Payload:     { v: 1, id, name, machine, exp, iat }   (exp = ISO date or null)

import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execSync } from 'child_process';
import bcrypt from 'bcryptjs';
import { app } from 'electron';
import { databaseService } from '../database';
import { SyncService } from './syncService';
import { LICENSE_PUBLIC_KEY_PEM } from '../licensePublicKey';

const TRIAL_DAYS = 14;
const DAY = 86400000;
// Allow small clock corrections (time zone / NTP) before calling it tampering.
const CLOCK_TOLERANCE_MS = 36 * 60 * 60 * 1000;

const SETTING_KEY = 'LICENSE_KEY';
const SETTING_LEGACY_ACTIVATED = 'LICENSE_ACTIVATED'; // old POS-ACTIVATE-2024 installs
const SETTING_LEGACY_MACHINE = 'LICENSE_LEGACY_MACHINE';
const SETTING_TRIAL_START = 'LICENSE_TRIAL_START';
const SETTING_LAST_SEEN = 'LICENSE_LAST_SEEN';

export interface LicensePayload {
  v: number;
  id: string;
  name: string;
  machine: string; // machine code, or '*' for any machine
  exp: string | null;
  iat: string;
}

export interface LicenseStatus {
  activated: boolean;
  legacy: boolean;
  licensedTo: string | null;
  expiresAt: string | null;
  trialDaysRemaining: number;
  trialExpired: boolean;
  clockTampered: boolean;
  canLogin: boolean;
  machineCode: string;
  message: string | null;
}

const b64url = (buf: Buffer) => buf.toString('base64url');

let cachedMachineCode: string | null = null;

// Stable per-computer code derived from the OS machine id.
export function getMachineCode(): string {
  if (cachedMachineCode) return cachedMachineCode;
  let raw = '';
  try {
    if (process.platform === 'darwin') {
      const out = execSync('ioreg -rd1 -c IOPlatformExpertDevice', { encoding: 'utf8' });
      raw = /"IOPlatformUUID"\s*=\s*"([^"]+)"/.exec(out)?.[1] || '';
    } else if (process.platform === 'win32') {
      const out = execSync(
        'reg query "HKLM\\SOFTWARE\\Microsoft\\Cryptography" /v MachineGuid',
        { encoding: 'utf8' },
      );
      raw = /MachineGuid\s+REG_SZ\s+(\S+)/i.exec(out)?.[1] || '';
    } else {
      for (const f of ['/etc/machine-id', '/var/lib/dbus/machine-id']) {
        if (fs.existsSync(f)) {
          raw = fs.readFileSync(f, 'utf8').trim();
          break;
        }
      }
    }
  } catch (error) {
    console.warn('[license] could not read machine id:', error);
  }
  if (!raw) raw = `${os.hostname()}|${os.platform()}|${os.cpus()[0]?.model || ''}`;
  const digest = crypto
    .createHash('sha256')
    .update(`infinity-pos|${raw}`)
    .digest('hex')
    .slice(0, 16)
    .toUpperCase();
  cachedMachineCode = digest.match(/.{4}/g)!.join('-');
  return cachedMachineCode;
}

export function verifyLicenseKey(key: string): LicensePayload {
  const parts = String(key || '').trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'IPOS1') {
    throw new Error('Invalid license key format.');
  }
  const payloadBuf = Buffer.from(parts[1], 'base64url');
  const signature = Buffer.from(parts[2], 'base64url');
  const publicKey = crypto.createPublicKey(LICENSE_PUBLIC_KEY_PEM);
  const ok = crypto.verify(null, Buffer.from(`IPOS1.${parts[1]}`), publicKey, signature);
  if (!ok) throw new Error('Invalid license key.');
  const payload = JSON.parse(payloadBuf.toString('utf8')) as LicensePayload;
  if (payload.v !== 1) throw new Error('Unsupported license version.');
  return payload;
}

export class LicenseServiceClass {
  async getSetting(key: string): Promise<string | null> {
    const client = databaseService.getLocalClient();
    const row = await client.systemSetting.findUnique({ where: { key } });
    return row ? row.value : null;
  }

  async setSetting(key: string, value: string) {
    const client = databaseService.getLocalClient();
    await client.systemSetting.upsert({
      where: { key },
      create: { key, value, type: 'STRING', category: 'license', description: 'License setting' },
      update: { value, type: 'STRING', category: 'license' },
    });
  }

  // Trial start is kept in two places (database + a file in the app data
  // folder); the earliest wins, so deleting one does not restart the trial.
  private trialFile() {
    return path.join(app.getPath('userData'), '.ipos-trial');
  }

  private async getTrialStart(): Promise<Date> {
    const candidates: number[] = [];
    const dbValue = await this.getSetting(SETTING_TRIAL_START);
    if (dbValue && !Number.isNaN(Date.parse(dbValue))) candidates.push(Date.parse(dbValue));
    try {
      const fileValue = fs.readFileSync(this.trialFile(), 'utf8').trim();
      if (!Number.isNaN(Date.parse(fileValue))) candidates.push(Date.parse(fileValue));
    } catch {
      /* no file yet */
    }
    const start = new Date(candidates.length ? Math.min(...candidates) : Date.now());
    const iso = start.toISOString();
    if (dbValue !== iso) await this.setSetting(SETTING_TRIAL_START, iso);
    try {
      fs.mkdirSync(path.dirname(this.trialFile()), { recursive: true });
      fs.writeFileSync(this.trialFile(), iso);
    } catch {
      /* ignore */
    }
    return start;
  }

  // Detects the PC clock being turned back (used to stretch trials/expiry).
  private async checkClock(): Promise<boolean> {
    const now = Date.now();
    const lastSeen = Date.parse((await this.getSetting(SETTING_LAST_SEEN)) || '');
    if (!Number.isNaN(lastSeen) && now < lastSeen - CLOCK_TOLERANCE_MS) return true;
    if (Number.isNaN(lastSeen) || now > lastSeen) {
      await this.setSetting(SETTING_LAST_SEEN, new Date(now).toISOString());
    }
    return false;
  }

  private async storedLicense(): Promise<{ payload: LicensePayload | null; error: string | null }> {
    const key = await this.getSetting(SETTING_KEY);
    if (!key) return { payload: null, error: null };
    try {
      const payload = verifyLicenseKey(key);
      if (payload.machine !== '*' && payload.machine !== getMachineCode()) {
        return { payload: null, error: 'This license key belongs to a different computer.' };
      }
      return { payload, error: null };
    } catch (e: any) {
      return { payload: null, error: e.message };
    }
  }

  // Installs activated with the old shared key keep working, but only on the
  // computer they were activated on.
  private async legacyActivated(): Promise<boolean> {
    if ((await this.getSetting(SETTING_LEGACY_ACTIVATED)) !== 'true') return false;
    const machine = await this.getSetting(SETTING_LEGACY_MACHINE);
    if (!machine) {
      await this.setSetting(SETTING_LEGACY_MACHINE, getMachineCode());
      return true;
    }
    return machine === getMachineCode();
  }

  async getLicenseStatus(): Promise<LicenseStatus> {
    const machineCode = getMachineCode();
    const clockTampered = await this.checkClock();
    const { payload, error } = await this.storedLicense();
    const now = Date.now();

    let activated = false;
    let legacy = false;
    let message: string | null = error;

    if (payload) {
      if (payload.exp && Date.parse(payload.exp) < now) {
        message = `License expired on ${new Date(payload.exp).toLocaleDateString()}. Please renew.`;
      } else {
        activated = true;
      }
    } else if (await this.legacyActivated()) {
      activated = true;
      legacy = true;
    }

    const start = await this.getTrialStart();
    // max(0, ...): on the very first run the start is a few ms after `now`.
    const elapsed = Math.max(0, Math.floor((now - start.getTime()) / DAY));
    const trialDaysRemaining = Math.max(TRIAL_DAYS - elapsed, 0);
    const trialExpired = !activated && trialDaysRemaining <= 0;

    let canLogin = activated || trialDaysRemaining > 0;
    if (clockTampered) {
      canLogin = false;
      message =
        'The computer date/time appears to have been set back. Please correct the system clock.';
    } else if (!canLogin && !message) {
      message = 'Trial expired. Please enter a license key.';
    }

    return {
      activated,
      legacy,
      licensedTo: payload?.name || null,
      expiresAt: payload?.exp || null,
      trialDaysRemaining,
      trialExpired,
      clockTampered,
      canLogin,
      machineCode,
      message,
    };
  }

  async activate(key: string): Promise<{ ok: boolean; message: string }> {
    try {
      const payload = verifyLicenseKey(key);
      if (payload.machine !== '*' && payload.machine !== getMachineCode()) {
        return {
          ok: false,
          message: `This key is for another computer. Your machine code is ${getMachineCode()}.`,
        };
      }
      if (payload.exp && Date.parse(payload.exp) < Date.now()) {
        return { ok: false, message: 'This license key has expired.' };
      }
      await this.setSetting(SETTING_KEY, key.trim());
      return {
        ok: true,
        message: `License activated for ${payload.name}${
          payload.exp ? ` (valid until ${new Date(payload.exp).toLocaleDateString()})` : ''
        }.`,
      };
    } catch (e: any) {
      return { ok: false, message: e.message || 'Invalid license key.' };
    }
  }

  async restoreFromCloud(): Promise<{ ok: boolean; message: string }> {
    try {
      await SyncService.restoreAllFromCloud();
      return { ok: true, message: 'Restore completed successfully.' };
    } catch (error: any) {
      return { ok: false, message: error.message || 'Restore failed.' };
    }
  }

  async ensureDefaultAdmin(): Promise<void> {
    try {
      const local = databaseService.getLocalClient();
      const count = await local.staff.count();
      if (count > 0) return;
      const hash = await bcrypt.hash('admin123', 10);
      const admin = await local.staff.create({
        data: {
          employeeId: 'EMP001',
          firstName: 'Admin',
          lastName: 'User',
          username: 'admin',
          password: hash,
          position: 'ADMIN',
          department: 'ADMIN',
          hireDate: new Date(),
          salary: 0,
          active: true,
        },
      });
      // Force a password change on first login.
      await local.systemSetting.upsert({
        where: { key: `MUST_CHANGE_PASSWORD:${admin.id}` },
        create: { key: `MUST_CHANGE_PASSWORD:${admin.id}`, value: 'true', category: 'security' },
        update: { value: 'true' },
      });
      console.log('[license] Default admin user created (username: admin). Password must be changed at first login.');
    } catch (error) {
      console.warn('[license] Failed to create default admin:', error);
    }
  }
}

export const LicenseService = new LicenseServiceClass();
