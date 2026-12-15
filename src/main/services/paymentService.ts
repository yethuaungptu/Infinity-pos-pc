// POS Service - Handles all point-of-sale operations
// Includes sales transactions, credit management, and inventory updates

import { PaymentRecord } from '../../../src/renderer/types/core';
import { databaseService } from '../database';
import { audit } from './appSettingsService';

export class PaymentRecordServiceClass {
  // Retrieve held transaction
  async createPaymentRecord(data: any): Promise<PaymentRecord> {
    try {
      console.log('Creating vendor with data:', data);
      const paymentRecord = await databaseService.create('paymentRecord', data);
      return paymentRecord; // Replace with actual vendor object
    } catch (error) {
      console.error('Failed to create paymentRecord', error);
      throw new Error('Failed to create paymentRecord');
    }
  }
  async getPaymentRecords(): Promise<PaymentRecord[]> {
    try {
      const paymentRecords = await databaseService.findMany('paymentRecord');
      return paymentRecords as PaymentRecord[];
    } catch (error) {
      console.error('Failed to fetch paymentRecords', error);
      throw new Error('Failed to fetch vendors');
    }
  }
  async getPaymentRecordsWithCustomerId(id: string): Promise<any> {
    try {
      const paymentRecord = await databaseService.findMany('paymentRecord', {
        where: { customerId: id },
        include: {
          staff: true,
        },
      });
      return paymentRecord as PaymentRecord;
    } catch (error) {
      console.error('Failed to fetch paymentRecords', error);
      throw new Error('Failed to fetch vendors');
    }
  }
  async getPaymentRecordsWithVendorId(id: string): Promise<any> {
    try {
      const paymentRecord = await databaseService.findMany('paymentRecord', {
        where: { vendorId: id },
        include: {
          staff: true,
        },
      });
      return paymentRecord as PaymentRecord;
    } catch (error) {
      console.error('Failed to fetch paymentRecords', error);
      throw new Error('Failed to fetch vendors');
    }
  }
  async updatePaymentRecord(data: any): Promise<any> {
    try {
      const paymentRecord = await databaseService.update(
        'paymentRecord',
        data.id,
        data,
      );
      return paymentRecord as PaymentRecord;
    } catch (error) {
      console.error('Failed to fetch paymentRecords', error);
      throw new Error('Failed to fetch paymentRecords');
    }
  }

  // Records a customer payment/charge and changes the customer's balance in
  // one database transaction (no lost updates from stale screen data).
  //  CUSTOMER_PAYMENT: customer pays off debt     -> balance goes down
  //  EGG_PAYMENT / DEBIT: amount added to balance -> balance goes up
  async recordCustomerPayment(data: any, staff: any): Promise<any> {
    const amount = Math.round(Number(data?.amount));
    if (!data?.customerId) throw new Error('Customer is required.');
    if (!Number.isFinite(amount) || amount <= 0) {
      throw new Error('Amount must be greater than 0.');
    }
    const type = String(data.type || 'CUSTOMER_PAYMENT');
    if (!['CUSTOMER_PAYMENT', 'EGG_PAYMENT', 'DEBIT'].includes(type)) {
      throw new Error('Unsupported payment type.');
    }
    const delta = type === 'CUSTOMER_PAYMENT' ? -amount : amount;
    const client = databaseService.getLocalClient();

    const record = await client.$transaction(async (tx: any) => {
      const customer = await tx.customer.findUnique({
        where: { id: data.customerId },
      });
      if (!customer) throw new Error('Customer not found.');
      if (type === 'CUSTOMER_PAYMENT' && amount > customer.creditBalance) {
        throw new Error(
          `Payment cannot exceed the outstanding balance (${customer.creditBalance.toLocaleString()} MMK).`,
        );
      }
      const created = await tx.paymentRecord.create({
        data: {
          type,
          amount,
          customerId: customer.id,
          paymentMethod: data.paymentMethod || 'CASH',
          paymentDate: new Date(),
          referenceNumber: data.referenceNumber || null,
          notes: data.notes || null,
          processedBy: staff.id,
        },
      });
      await tx.customer.update({
        where: { id: customer.id },
        data: { creditBalance: { increment: delta } },
      });
      return created;
    });

    await audit('payment_records', record.id, 'CREATE', staff.id, {
      type,
      amount,
      customerId: data.customerId,
    });
    return record;
  }
}

// Export singleton instance
export const PaymentRecordService = new PaymentRecordServiceClass();
