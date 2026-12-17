import bcrypt from 'bcryptjs';
import { databaseService } from '../database';
import { LicenseService, verifyResetCode } from './licenseService';
import { AppSettingsService, audit } from './appSettingsService';
import { permissionsFor } from '../../shared/permissions';

let currentStaff: any = null;

const DEFAULT_ADMIN_PASSWORD = 'admin123';
const mustChangeKey = (staffId: string) => `MUST_CHANGE_PASSWORD:${staffId}`;

// Never send password hashes to the renderer.
export const sanitizeStaff = (staff: any) => {
  if (!staff) return staff;
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { password, ...rest } = staff;
  return rest;
};

export class AuthServiceClass {
  getCurrentStaff() {
    return currentStaff;
  }

  private async mustChangePassword(staff: any, plainPassword: string) {
    const flagged =
      (await AppSettingsService.get(mustChangeKey(staff.id))) === 'true';
    // Older installs: the default admin may still use the default password.
    return flagged || plainPassword === DEFAULT_ADMIN_PASSWORD;
  }

  private publicSession(staff: any, mustChangePassword: boolean) {
    return {
      ...sanitizeStaff(staff),
      permissions: permissionsFor(staff.position),
      mustChangePassword,
    };
  }

  async login(data: any): Promise<any> {
    const status = await LicenseService.getLicenseStatus();
    if (!status.canLogin) {
      throw new Error(
        status.message || 'License expired. Please enter a valid license key.',
      );
    }

    const username = String(data?.username || '').trim();
    const password = String(data?.password || '');
    const staff = await databaseService.login(username);
    // Same message for unknown user and wrong password.
    if (!staff || !staff.password) throw new Error('Invalid username or password');
    const valid = await bcrypt.compare(password, staff.password);
    if (!valid) throw new Error('Invalid username or password');
    if (staff.active === false) {
      throw new Error(
        'This account has been deactivated. Please contact a manager.',
      );
    }

    const client = databaseService.getLocalClient();
    await client.staff.update({
      where: { id: staff.id },
      data: { lastLogin: new Date() },
    });

    const mustChange = await this.mustChangePassword(staff, password);
    currentStaff = this.publicSession(staff, mustChange);
    await audit('staff', staff.id, 'LOGIN', staff.id);
    return currentStaff;
  }

  async changePassword(data: { currentPassword: string; newPassword: string }) {
    if (!currentStaff) throw new Error('Not logged in.');
    const newPassword = String(data?.newPassword || '');
    if (newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters.');
    }
    if (newPassword === DEFAULT_ADMIN_PASSWORD) {
      throw new Error('Please choose a different password.');
    }
    const client = databaseService.getLocalClient();
    const staff = await client.staff.findUnique({
      where: { id: currentStaff.id },
    });
    if (!staff?.password) throw new Error('Account not found.');
    const ok = await bcrypt.compare(
      String(data?.currentPassword || ''),
      staff.password,
    );
    if (!ok) throw new Error('Current password is incorrect.');

    await client.staff.update({
      where: { id: staff.id },
      data: { password: await bcrypt.hash(newPassword, 10) },
    });
    await AppSettingsService.remove(mustChangeKey(staff.id));
    currentStaff = { ...currentStaff, mustChangePassword: false };
    await audit('staff', staff.id, 'UPDATE', staff.id, {
      action: 'PASSWORD_CHANGE',
    });
    return currentStaff;
  }

  // Forgotten admin password: the vendor gives a one-time code tied to this
  // computer's Device ID. Works offline. Each code can be used only once.
  async resetWithCode(data: {
    code: string;
    username: string;
    newPassword: string;
  }) {
    const payload = verifyResetCode(data?.code);
    const usedKey = `RESET_CODE_USED:${payload.nonce}`;
    if (await AppSettingsService.get(usedKey)) {
      throw new Error('This reset code has already been used.');
    }
    const newPassword = String(data?.newPassword || '');
    if (newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters.');
    }
    const client = databaseService.getLocalClient();
    const staff = await client.staff.findUnique({
      where: { username: String(data?.username || '').trim() },
    });
    if (!staff || !['ADMIN', 'MANAGER'].includes(String(staff.position))) {
      throw new Error('No admin or manager account with that username.');
    }
    await client.staff.update({
      where: { id: staff.id },
      data: { password: await bcrypt.hash(newPassword, 10), active: true },
    });
    await AppSettingsService.set(usedKey, new Date().toISOString(), 'security');
    await AppSettingsService.remove(mustChangeKey(staff.id));
    await audit('staff', staff.id, 'UPDATE', staff.id, {
      action: 'PASSWORD_RESET_WITH_CODE',
      nonce: payload.nonce,
    });
    return { ok: true, username: staff.username };
  }

  async markMustChangePassword(staffId: string) {
    await AppSettingsService.set(mustChangeKey(staffId), 'true', 'security');
  }

  // Keep the session in step when a manager edits the logged-in account.
  refreshIfCurrent(staff: any) {
    if (currentStaff && staff && staff.id === currentStaff.id) {
      currentStaff = this.publicSession(staff, currentStaff.mustChangePassword);
    }
  }

  async logout(): Promise<any> {
    if (currentStaff) {
      await audit('staff', currentStaff.id, 'LOGOUT', currentStaff.id);
    }
    currentStaff = null;
  }

  async checkAuth(): Promise<any> {
    return currentStaff;
  }
}

export const AuthService = new AuthServiceClass();
