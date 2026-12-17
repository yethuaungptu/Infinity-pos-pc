// First-run setup (main process)
//
// A computer with no staff accounts shows the setup screen instead of the
// login page. From there the vendor either:
//   - opens the shop's setup file (.ipos, made with the IPOS License
//     Generator): shop details, the shop's Atlas connection (locked with a
//     PIN) and the shop license, all filled in at once, or
//   - types the details in by hand.
// Then the computer either starts a new shop (creates the owner's admin
// account) or joins an existing one (downloads the shop's data and accounts).
//
// Every action here refuses to run once any staff account exists, so the
// setup screen can't be used later to take over or overwrite a shop.

import fs from 'fs';
import path from 'path';
import bcrypt from 'bcryptjs';
import { BrowserWindow, dialog } from 'electron';
import { MongoClient } from 'mongodb';
import { databaseService } from '../database';
import { AppSettingsService, audit } from './appSettingsService';
import { SyncService } from './syncService';
import { getMachineCode, LicenseService } from './licenseService';
import { readSetupFile, SetupFileContents } from './provisioning';

export interface CreateShopInput {
  store: {
    name: string;
    address?: string;
    phone?: string;
    email?: string;
  };
  owner: {
    firstName: string;
    lastName?: string;
    username: string;
    password: string;
  };
  cloud?: { uri: string; dbName?: string } | null;
  fromFile?: boolean;
}

const MAX_SETUP_FILE_BYTES = 64 * 1024;

export class SetupServiceClass {
  private pendingFile: { name: string; text: string } | null = null;
  private pendingSetup: SetupFileContents | null = null;

  async needsSetup(): Promise<boolean> {
    const client = databaseService.getLocalClient();
    return (await client.staff.count()) === 0;
  }

  private async assertSetupOpen() {
    if (!(await this.needsSetup())) {
      throw new Error('This computer is already set up. Please log in.');
    }
  }

  async getStatus() {
    return { needsSetup: await this.needsSetup(), machineCode: getMachineCode() };
  }

  async testCloud(input: { uri: string; dbName?: string }) {
    await this.assertSetupOpen();
    return SyncService.testCloudConnection(input);
  }

  // How many staff accounts the shop's cloud database already has.
  // null = could not connect.
  private async cloudStaffCount(cloud: { uri: string; dbName?: string }) {
    const client = new MongoClient(cloud.uri, {
      appName: 'InfinityPOS',
      serverSelectionTimeoutMS: 10000,
      connectTimeoutMS: 10000,
    });
    try {
      await client.connect();
      return await client
        .db(cloud.dbName || 'infinity_pos')
        .collection('staff')
        .countDocuments({ active: { $ne: false } });
    } catch (error) {
      console.warn('[setup] could not reach the cloud database:', error);
      return null;
    } finally {
      await client.close().catch(() => {});
    }
  }

  // ---------- setup file ----------
  async chooseSetupFile() {
    await this.assertSetupOpen();
    const win = BrowserWindow.getFocusedWindow() || BrowserWindow.getAllWindows()[0];
    const res = await dialog.showOpenDialog(win, {
      title: 'Open the shop setup file',
      properties: ['openFile'],
      filters: [{ name: 'Infinity POS setup file', extensions: ['ipos'] }],
    });
    if (res.canceled || !res.filePaths[0]) return null;
    const file = res.filePaths[0];
    if (fs.statSync(file).size > MAX_SETUP_FILE_BYTES) {
      throw new Error('This is not an Infinity POS setup file.');
    }
    const text = fs.readFileSync(file, 'utf8');
    // Checks the signature now, so a wrong file is reported before the PIN.
    readSetupFile(text, '', { verifyOnly: true });
    this.pendingFile = { name: path.basename(file), text };
    this.pendingSetup = null;
    return { fileName: this.pendingFile.name };
  }

  async unlockSetupFile(pin: string) {
    await this.assertSetupOpen();
    if (!this.pendingFile) throw new Error('Open the setup file first.');
    const contents = readSetupFile(this.pendingFile.text, pin);
    this.pendingSetup = contents;

    let cloud = null;
    if (contents.cloud) {
      const staffCount = await this.cloudStaffCount(contents.cloud);
      const host = /@([^/?]+)/.exec(contents.cloud.uri)?.[1] || 'cloud';
      cloud = {
        host,
        dbName: contents.cloud.dbName,
        reachable: staffCount !== null,
        staffCount: staffCount ?? 0,
      };
    }
    return {
      fileName: this.pendingFile.name,
      shop: contents.shop,
      license: contents.licenseInfo
        ? {
            name: contents.licenseInfo.name,
            seats: contents.licenseInfo.seats,
            exp: contents.licenseInfo.exp,
          }
        : null,
      cloud,
      // An existing shop already has accounts in its cloud database.
      suggestion: cloud && cloud.reachable && cloud.staffCount > 0 ? 'join' : 'new',
    };
  }

  private async activateFileLicense(): Promise<string | null> {
    if (this.pendingSetup?.license) {
      const res = await LicenseService.activate(this.pendingSetup.license);
      return res.message;
    }
    // A joined computer may have received the shop key through sync.
    const state = await LicenseService.checkSeat(true);
    if (!state) return null;
    if (state.status === 'active') return 'This computer was added to the shop license.';
    if (state.status === 'pending') {
      return 'The shop license is saved. Connect to the internet within 7 days so this computer is added to it.';
    }
    return 'All places in the shop license are in use. Remove a computer in Settings > License & Computers, or ask your vendor for more.';
  }

  // ---------- new shop ----------
  async createShop(input: CreateShopInput) {
    await this.assertSetupOpen();

    const fromFile = !!input?.fromFile;
    if (fromFile && !this.pendingSetup) throw new Error('Open the setup file first.');

    const shopName = String(input?.store?.name || '').trim();
    const firstName = String(input?.owner?.firstName || '').trim();
    const username = String(input?.owner?.username || '').trim();
    const password = String(input?.owner?.password || '');
    if (!shopName) throw new Error('Enter the shop name.');
    if (!firstName) throw new Error("Enter the owner's name.");
    if (!/^[A-Za-z0-9._-]{3,}$/.test(username)) {
      throw new Error(
        'Username must be at least 3 characters (letters, numbers, . _ -).',
      );
    }
    if (password.length < 6) {
      throw new Error('Password must be at least 6 characters.');
    }

    const cloudInput = fromFile ? this.pendingSetup!.cloud : input.cloud;
    const uri = cloudInput?.uri?.trim();
    if (uri) {
      // Check the connection first, so a typo doesn't leave a half-done setup,
      // and never start a second "new shop" on top of an existing one.
      const staffCount = await this.cloudStaffCount({ uri, dbName: cloudInput?.dbName });
      if (staffCount === null) {
        const test = await SyncService.testCloudConnection({ uri, dbName: cloudInput?.dbName });
        throw new Error(`Cloud connection failed: ${test.message}`);
      }
      if (staffCount > 0) {
        throw new Error(
          'This shop already has accounts in its cloud database. Choose "Join an existing shop" instead.',
        );
      }
    }

    const client = databaseService.getLocalClient();
    const owner = await client.staff.create({
      data: {
        employeeId: 'EMP001',
        firstName,
        lastName: String(input.owner.lastName || '').trim(),
        username,
        password: await bcrypt.hash(password, 10),
        position: 'ADMIN',
        department: 'ADMIN',
        hireDate: new Date(),
        salary: 0,
        active: true,
      },
    });

    const currentStore = await AppSettingsService.getGroup('store', {} as any);
    await AppSettingsService.saveAppSettings(
      {
        store: {
          ...currentStore,
          name: shopName,
          address: String(input.store.address || '').trim(),
          phone: String(input.store.phone || '').trim(),
          email: String(input.store.email || '').trim(),
        },
      },
      owner.id,
    );

    let licenseMessage: string | null = null;
    if (uri) {
      await SyncService.saveCloudSettings({ uri, dbName: cloudInput?.dbName });
      licenseMessage = await this.activateFileLicense();
      // First upload in the background; the owner can log in meanwhile.
      SyncService.syncNow().catch(() => {});
    }

    await audit('staff', owner.id, 'CREATE', owner.id, {
      action: 'SHOP_SETUP',
      shop: shopName,
      cloud: !!uri,
      fromFile,
    });
    this.pendingSetup = null;
    this.pendingFile = null;
    return { ok: true, username, licenseMessage };
  }

  // ---------- join an existing shop ----------
  async joinShop(input: { uri?: string; dbName?: string; fromFile?: boolean }) {
    await this.assertSetupOpen();
    const fromFile = !!input?.fromFile;
    if (fromFile && !this.pendingSetup?.cloud) {
      throw new Error('This setup file has no cloud database to join.');
    }
    const cloud = fromFile
      ? this.pendingSetup!.cloud!
      : { uri: String(input?.uri || '').trim(), dbName: input?.dbName || 'infinity_pos' };
    if (!cloud.uri) throw new Error("Enter the shop's MongoDB Atlas connection string.");

    const test = await SyncService.testCloudConnection(cloud);
    if (!test.ok) throw new Error(`Cloud connection failed: ${test.message}`);

    await SyncService.saveCloudSettings(cloud);
    await SyncService.restoreAllFromCloud();

    const client = databaseService.getLocalClient();
    const staffCount = await client.staff.count({ where: { active: true } });
    if (staffCount === 0) {
      // Nothing usable came down: forget the connection so setup can be redone.
      await SyncService.saveCloudSettings({ uri: '' });
      throw new Error(
        'No staff accounts were found in that cloud database. Check the database name, or set this computer up as a new shop.',
      );
    }

    const licenseMessage = await this.activateFileLicense();
    await audit('database', 'join-shop', 'SYNC', null, { staffCount, fromFile });
    this.pendingSetup = null;
    this.pendingFile = null;
    return { ok: true, staffCount, licenseMessage };
  }
}

export const SetupService = new SetupServiceClass();
