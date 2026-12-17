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
import { app } from 'electron';
import { databaseService } from '../database';
import { LICENSE_PUBLIC_KEY_PEM } from '../licensePublicKey';
import { SyncService } from './syncService';
import {
  isShopLicenseKey,
  verifyShopLicense,
  ShopLicensePayload,
} from './provisioning';

const TRIAL_DAYS = 14;
const DAY = 86400000;
// Allow small clock corrections (time zone / NTP) before calling it tampering.
const CLOCK_TOLERANCE_MS = 36 * 60 * 60 * 1000;

const SETTING_KEY = 'LICENSE_KEY';
const SETTING_LEGACY_ACTIVATED = 'LICENSE_ACTIVATED'; // old POS-ACTIVATE-2024 installs
const SETTING_LEGACY_MACHINE = 'LICENSE_LEGACY_MACHINE';
const SETTING_TRIAL_START = 'LICENSE_TRIAL_START';
const SETTING_LAST_SEEN = 'LICENSE_LAST_SEEN';
// Shop license: one key for the whole shop (shared between its computers via
// sync) plus this computer's place in it, recorded in the shop's Atlas
// `devices` collection.
const SETTING_SHOP_KEY = 'SHOP_LICENSE_KEY';
const SETTING_SHOP_DEVICE = 'SHOP_DEVICE_STATE';
const SHOP_GRACE_DAYS = 7;
const DEVICES_COLLECTION = 'devices';

type SeatState = 'active' | 'pending' | 'removed' | 'full';
interface DeviceState {
  status: SeatState;
  since: string; // when this status started (pending: start of the grace period)
  lastCheck: string | null;
  used?: number;
}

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
  shop: {
    name: string;
    shopId: string;
    seats: number;
    state: SeatState;
    graceDaysLeft: number | null;
  } | null;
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

// Admin password reset codes, issued by the vendor with the same private key:
//   IPOSR1.<base64url(JSON {v:1, t:'reset', machine, exp, nonce, iat})>.<sig>
export interface ResetPayload {
  v: number;
  t: 'reset';
  machine: string;
  exp: string;
  nonce: string;
  iat: string;
}

export function verifyResetCode(code: string): ResetPayload {
  const parts = String(code || '').trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'IPOSR1') {
    throw new Error('This is not a valid reset code.');
  }
  const publicKey = crypto.createPublicKey(LICENSE_PUBLIC_KEY_PEM);
  const ok = crypto.verify(
    null,
    Buffer.from(`IPOSR1.${parts[1]}`),
    publicKey,
    Buffer.from(parts[2], 'base64url'),
  );
  if (!ok) throw new Error('This is not a valid reset code.');
  const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
  if (payload.v !== 1 || payload.t !== 'reset') {
    throw new Error('This is not a valid reset code.');
  }
  if (payload.machine !== getMachineCode()) {
    throw new Error('This reset code was made for a different computer.');
  }
  if (!payload.exp || Date.parse(payload.exp) < Date.now()) {
    throw new Error('This reset code has expired. Ask for a new one.');
  }
  return payload as ResetPayload;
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

  // ---------- shop license ----------
  private async getDeviceState(): Promise<DeviceState | null> {
    const raw = await this.getSetting(SETTING_SHOP_DEVICE);
    if (!raw) return null;
    try {
      return JSON.parse(raw);
    } catch {
      return null;
    }
  }

  private async setDeviceState(state: DeviceState) {
    await this.setSetting(SETTING_SHOP_DEVICE, JSON.stringify(state));
  }

  private async storedShopLicense(): Promise<ShopLicensePayload | null> {
    const key = await this.getSetting(SETTING_SHOP_KEY);
    if (!key) return null;
    try {
      return verifyShopLicense(key);
    } catch {
      return null;
    }
  }

  // Takes (or refreshes) this computer's place in the shop license.
  // explicit: the user is activating now, so a removed computer may come back
  // if there is a free place.
  private async registerSeat(
    shop: ShopLicensePayload,
    explicit: boolean,
  ): Promise<{ state: SeatState | 'offline'; used: number }> {
    let db;
    try {
      db = await SyncService.getCloudDb();
    } catch {
      db = null;
    }
    if (!db) return { state: 'offline', used: 0 };
    const machine = getMachineCode();
    const devices = db.collection<any>(DEVICES_COLLECTION);
    const now = new Date();
    try {
      const existing = await devices.findOne({ _id: machine });
      const countOthers = () =>
        devices.countDocuments({ shopId: shop.shopId, removed: { $ne: true }, _id: { $ne: machine } });

      if (existing && existing.shopId === shop.shopId && !existing.removed) {
        await devices.updateOne(
          { _id: machine },
          { $set: { lastSeen: now, name: os.hostname(), licenseId: shop.id } },
        );
        return { state: 'active', used: (await countOthers()) + 1 };
      }
      if (existing && existing.shopId === shop.shopId && existing.removed && !explicit) {
        return { state: 'removed', used: await countOthers() };
      }
      const others = await countOthers();
      if (others >= shop.seats) return { state: 'full', used: others };
      await devices.updateOne(
        { _id: machine },
        {
          $set: {
            shopId: shop.shopId,
            name: os.hostname(),
            licenseId: shop.id,
            lastSeen: now,
            removed: false,
          },
          $setOnInsert: { registeredAt: now },
          $unset: { removedAt: '' },
        },
        { upsert: true },
      );
      return { state: 'active', used: others + 1 };
    } catch (error) {
      console.warn('[license] could not check the shop license online:', error);
      return { state: 'offline', used: 0 };
    }
  }

  // Runs after each successful sync and when a shop key is activated.
  async checkSeat(explicit = false): Promise<DeviceState | null> {
    const { payload } = await this.storedLicense();
    if (payload) return null; // this computer has its own key
    const shop = await this.storedShopLicense();
    if (!shop) return null;
    const previous = await this.getDeviceState();
    const result = await this.registerSeat(shop, explicit);
    const nowIso = new Date().toISOString();
    let next: DeviceState;
    if (result.state === 'offline') {
      if (previous && previous.status === 'active') return previous;
      next = {
        status: 'pending',
        since: previous?.status === 'pending' ? previous.since : nowIso,
        lastCheck: previous?.lastCheck || null,
      };
    } else {
      next = {
        status: result.state,
        since: previous?.status === result.state ? previous.since : nowIso,
        lastCheck: nowIso,
        used: result.used,
      };
    }
    await this.setDeviceState(next);
    return next;
  }

  async listDevices() {
    const shop = await this.storedShopLicense();
    if (!shop) return { shop: null, devices: [] };
    const db = await SyncService.getCloudDb();
    if (!db) throw new Error('Cannot reach the cloud database right now.');
    const machine = getMachineCode();
    const rows = await db
      .collection<any>(DEVICES_COLLECTION)
      .find({ shopId: shop.shopId })
      .sort({ registeredAt: 1 })
      .toArray();
    return {
      shop: { name: shop.name, seats: shop.seats, exp: shop.exp },
      devices: rows.map((d: any) => ({
        id: d._id,
        name: d.name || '',
        registeredAt: d.registeredAt || null,
        lastSeen: d.lastSeen || null,
        removed: !!d.removed,
        thisComputer: d._id === machine,
      })),
    };
  }

  async setDeviceRemoved(id: string, removed: boolean) {
    const shop = await this.storedShopLicense();
    if (!shop) throw new Error('This computer does not use a shop license.');
    if (id === getMachineCode()) {
      throw new Error('Remove this computer from another computer of the shop.');
    }
    const db = await SyncService.getCloudDb();
    if (!db) throw new Error('Cannot reach the cloud database right now.');
    const devices = db.collection<any>(DEVICES_COLLECTION);
    if (!removed) {
      const others = await devices.countDocuments({
        shopId: shop.shopId,
        removed: { $ne: true },
        _id: { $ne: id },
      });
      if (others >= shop.seats) {
        throw new Error(
          `All ${shop.seats} places of the license are in use. Remove a computer first.`,
        );
      }
    }
    await devices.updateOne(
      { _id: id, shopId: shop.shopId },
      removed
        ? { $set: { removed: true, removedAt: new Date() } }
        : { $set: { removed: false }, $unset: { removedAt: '' } },
    );
    return this.listDevices();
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

    // Shop license (only when this computer has no key of its own).
    let shopInfo: LicenseStatus['shop'] = null;
    let shopLicense: ShopLicensePayload | null = null;
    if (!payload && !legacy) {
      shopLicense = await this.storedShopLicense();
      if (shopLicense) {
        let device = await this.getDeviceState();
        if (!device) {
          // Key just arrived (e.g. by sync): the grace period starts now.
          device = { status: 'pending', since: new Date(now).toISOString(), lastCheck: null };
          await this.setDeviceState(device);
        }
        let graceDaysLeft: number | null = null;
        if (shopLicense.exp && Date.parse(shopLicense.exp) < now) {
          message = `The shop license expired on ${new Date(shopLicense.exp).toLocaleDateString()}. Please renew.`;
        } else if (device.status === 'active') {
          activated = true;
        } else if (device.status === 'pending') {
          const left = SHOP_GRACE_DAYS - Math.floor((now - Date.parse(device.since)) / DAY);
          graceDaysLeft = Math.max(left, 0);
          if (left > 0) {
            activated = true;
            message = `Connect this computer to the internet within ${left} day${left === 1 ? '' : 's'} so it can be added to the shop license.`;
          } else {
            message =
              'This computer could not be added to the shop license. Connect it to the internet and open the app again.';
          }
        } else if (device.status === 'removed') {
          message =
            'This computer was removed from the shop license. On another computer of the shop, add it back in Settings > License & Computers.';
        } else if (device.status === 'full') {
          message = `The shop license allows ${shopLicense.seats} computer${
            shopLicense.seats === 1 ? '' : 's'
          } and all are in use. Remove one in Settings > License & Computers, or ask your vendor for more.`;
        }
        shopInfo = {
          name: shopLicense.name,
          shopId: shopLicense.shopId,
          seats: shopLicense.seats,
          state: device.status,
          graceDaysLeft,
        };
      }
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
      licensedTo: payload?.name || shopLicense?.name || null,
      expiresAt: payload?.exp || shopLicense?.exp || null,
      trialDaysRemaining,
      trialExpired,
      clockTampered,
      canLogin,
      machineCode,
      message,
      shop: shopInfo,
    };
  }

  async activateShopLicense(key: string): Promise<{ ok: boolean; message: string }> {
    const shop = verifyShopLicense(key);
    if (shop.exp && Date.parse(shop.exp) < Date.now()) {
      return { ok: false, message: 'This shop license has expired.' };
    }
    const cloud = await SyncService.getCloudSettings();
    if (!cloud.configured) {
      return {
        ok: false,
        message:
          "A shop license needs the shop's cloud database. Connect it in Settings > Sync & Backup first, or ask for a single-computer key.",
      };
    }
    await this.setSetting(SETTING_SHOP_KEY, key.trim());
    const state = await this.checkSeat(true);
    const until = shop.exp ? ` until ${new Date(shop.exp).toLocaleDateString()}` : '';
    if (state?.status === 'active') {
      return {
        ok: true,
        message: `Shop license activated for ${shop.name}${until}. This computer is ${state.used} of ${shop.seats}.`,
      };
    }
    if (state?.status === 'pending') {
      return {
        ok: true,
        message: `Shop license saved for ${shop.name}. Connect to the internet within ${SHOP_GRACE_DAYS} days so this computer is added to it.`,
      };
    }
    return {
      ok: false,
      message: `All ${shop.seats} places of ${shop.name}'s license are in use. Remove a computer in Settings > License & Computers on another computer, or ask your vendor for more.`,
    };
  }

  async activate(key: string): Promise<{ ok: boolean; message: string }> {
    try {
      if (isShopLicenseKey(key)) return await this.activateShopLicense(key);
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

}

export const LicenseService = new LicenseServiceClass();
