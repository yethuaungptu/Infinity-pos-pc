// Staff Service - staff accounts. Password hashes never leave this process.

import bcrypt from 'bcryptjs';
import { databaseService } from '../database';
import { audit } from './appSettingsService';
import { sanitizeStaff } from './authService';

const hash = (plain: string) => bcrypt.hashSync(plain, bcrypt.genSaltSync(10));

export class StaffServiceClass {
  async createStaff(data: any, actorId?: string): Promise<any> {
    try {
      const plain = typeof data.password === 'string' ? data.password : '';
      if (plain.length < 6) {
        throw new Error('Password must be at least 6 characters.');
      }
      const staff = await databaseService.create('staff', {
        ...data,
        password: hash(plain),
      });
      await audit('staff', staff.id, 'CREATE', actorId, {
        username: staff.username,
        position: staff.position,
      });
      return sanitizeStaff(staff);
    } catch (error: any) {
      console.error('Failed to create staff', error);
      throw new Error(error?.message || 'Failed to create staff');
    }
  }

  async getStaffs(): Promise<any[]> {
    try {
      const staffs = await databaseService.findMany('staff');
      return (staffs as any[]).map(sanitizeStaff);
    } catch (error) {
      console.error('Failed to fetch staffs', error);
      throw new Error('Failed to fetch staffs');
    }
  }

  async updateStaff(data: any, actorId?: string): Promise<any> {
    try {
      // Only change the password when a new non-empty one is given.
      const { password, createdAt, updatedAt, ...rest } = data;
      const updateData: any = { ...rest };
      if (typeof password === 'string' && password.trim() !== '') {
        if (password.length < 6) {
          throw new Error('Password must be at least 6 characters.');
        }
        updateData.password = hash(password);
      }
      const staff = await databaseService.update('staff', data.id, updateData);
      await audit('staff', staff.id, 'UPDATE', actorId, {
        position: staff.position,
        active: staff.active,
        passwordChanged: !!updateData.password,
      });
      return sanitizeStaff(staff);
    } catch (error: any) {
      console.error('Failed to update staff', error);
      throw new Error(error?.message || 'Failed to update staff');
    }
  }
}

// Export singleton instance
export const StaffService = new StaffServiceClass();
