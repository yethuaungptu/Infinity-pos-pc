// Expenses: money spent that is not stock for resale (wages, rent,
// electricity, fuel, repairs, vet services...). A wrong entry is voided with
// a reason instead of deleted, so the change also reaches the other computers
// through cloud sync and the history stays complete.

import { databaseService } from '../database';
import { audit } from './appSettingsService';
import {
  EXPENSE_PAYMENT_METHODS,
  isExpenseCategory,
} from '../../shared/expenses';

const MANAGER_POSITIONS = ['ADMIN', 'MANAGER'];
const MAX_AMOUNT = 1_000_000_000_000;

export interface ExpenseFilter {
  from?: string; // YYYY-MM-DD, inclusive
  to?: string; // YYYY-MM-DD, inclusive
  category?: string;
  paymentMethod?: string;
  search?: string;
  includeVoided?: boolean;
}

export interface ExpenseInput {
  id?: string;
  expenseDate?: string; // YYYY-MM-DD
  category: string;
  description: string;
  amount: number | string;
  paymentMethod?: string;
  paidTo?: string;
  referenceNumber?: string;
  notes?: string;
}

const startOfDay = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00`);
  if (Number.isNaN(d.getTime())) throw new Error('Enter a valid date.');
  return d;
};
const endOfDay = (ymd: string) => {
  const d = startOfDay(ymd);
  d.setHours(23, 59, 59, 999);
  return d;
};
const toYmd = (d: Date) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(
    d.getDate(),
  ).padStart(2, '0')}`;
const clean = (v: unknown, max: number) => {
  const s = String(v ?? '').trim();
  return s ? s.slice(0, max) : null;
};

/** Date picked on screen -> stored time (now for today, midday otherwise). */
function expenseDateFrom(ymd?: string): Date {
  const today = toYmd(new Date());
  if (!ymd || ymd === today) return new Date();
  const d = startOfDay(ymd);
  const tomorrow = new Date();
  tomorrow.setHours(23, 59, 59, 999);
  if (d > tomorrow) throw new Error('The expense date cannot be in the future.');
  d.setHours(12, 0, 0, 0);
  return d;
}

function validate(input: ExpenseInput) {
  const amount = Math.round(Number(input.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0) throw new Error('Amount must be greater than 0.');
  if (amount > MAX_AMOUNT) throw new Error('The amount is too large.');
  if (!isExpenseCategory(input.category)) throw new Error('Choose an expense category.');
  const description = clean(input.description, 200);
  if (!description) throw new Error('Enter what the money was spent on.');
  const paymentMethod = input.paymentMethod || 'CASH';
  if (!(EXPENSE_PAYMENT_METHODS as readonly string[]).includes(paymentMethod)) {
    throw new Error('Unsupported payment method.');
  }
  return {
    expenseDate: expenseDateFrom(input.expenseDate),
    category: input.category,
    description,
    amount,
    paymentMethod: paymentMethod as any,
    paidTo: clean(input.paidTo, 120),
    referenceNumber: clean(input.referenceNumber, 60),
    notes: clean(input.notes, 500),
  };
}

/** Managers may change any expense; others only their own, on the day it was recorded. */
function canChange(expense: any, staff: any) {
  if (MANAGER_POSITIONS.includes(String(staff.position).toUpperCase())) return true;
  return expense.staffId === staff.id && toYmd(new Date(expense.createdAt)) === toYmd(new Date());
}

export class ExpenseServiceClass {
  private client() {
    return databaseService.getLocalClient();
  }

  async list(filter: ExpenseFilter = {}) {
    const where: any = {};
    if (filter.from || filter.to) {
      where.expenseDate = {};
      if (filter.from) where.expenseDate.gte = startOfDay(filter.from);
      if (filter.to) where.expenseDate.lte = endOfDay(filter.to);
    }
    if (filter.category) where.category = filter.category;
    if (filter.paymentMethod) where.paymentMethod = filter.paymentMethod;
    if (!filter.includeVoided) where.voided = false;
    const search = clean(filter.search, 100);
    if (search) {
      where.OR = [
        { description: { contains: search } },
        { paidTo: { contains: search } },
        { referenceNumber: { contains: search } },
        { notes: { contains: search } },
      ];
    }
    return this.client().expense.findMany({
      where,
      include: { staff: { select: { id: true, firstName: true, lastName: true } } },
      orderBy: [{ expenseDate: 'desc' }, { createdAt: 'desc' }],
      take: 2000,
    });
  }

  /** Totals for a date range (voided entries left out). */
  async summary(filter: { from?: string; to?: string } = {}) {
    const rows = await this.list({ ...filter, includeVoided: false });
    const byCategory: Record<string, number> = {};
    const byPaymentMethod: Record<string, number> = {};
    let total = 0;
    for (const e of rows) {
      total += e.amount;
      byCategory[e.category] = (byCategory[e.category] || 0) + e.amount;
      byPaymentMethod[e.paymentMethod] = (byPaymentMethod[e.paymentMethod] || 0) + e.amount;
    }

    const now = new Date();
    const today = toYmd(now);
    const monthStart = toYmd(new Date(now.getFullYear(), now.getMonth(), 1));
    const sum = async (from: string, to: string) => {
      const r = await this.client().expense.aggregate({
        where: { voided: false, expenseDate: { gte: startOfDay(from), lte: endOfDay(to) } },
        _sum: { amount: true },
      });
      return Math.round(r._sum.amount || 0);
    };

    return {
      total: Math.round(total),
      count: rows.length,
      byCategory,
      byPaymentMethod,
      today: await sum(today, today),
      thisMonth: await sum(monthStart, today),
    };
  }

  async create(input: ExpenseInput, staff: any) {
    const data = validate(input);
    const expense = await this.client().expense.create({
      data: { ...data, staffId: staff.id },
    });
    await audit('expenses', expense.id, 'CREATE', staff.id, data);
    return expense;
  }

  async update(input: ExpenseInput, staff: any) {
    if (!input.id) throw new Error('Expense not found.');
    const existing = await this.client().expense.findUnique({ where: { id: input.id } });
    if (!existing) throw new Error('Expense not found.');
    if (existing.voided) throw new Error('This expense was voided and cannot be changed.');
    if (!canChange(existing, staff)) {
      throw new Error('Only a manager can change an expense recorded by someone else or on an earlier day.');
    }
    const data = validate(input);
    // Keep the original time when the day did not change.
    if (toYmd(existing.expenseDate) === toYmd(data.expenseDate)) data.expenseDate = existing.expenseDate;
    const expense = await this.client().expense.update({ where: { id: input.id }, data });
    await audit('expenses', expense.id, 'UPDATE', staff.id, data, existing);
    return expense;
  }

  async void(input: { id: string; reason: string }, staff: any) {
    const existing = await this.client().expense.findUnique({ where: { id: input?.id } });
    if (!existing) throw new Error('Expense not found.');
    if (existing.voided) return existing;
    if (!canChange(existing, staff)) {
      throw new Error('Only a manager can void an expense recorded by someone else or on an earlier day.');
    }
    const reason = clean(input.reason, 300);
    if (!reason) throw new Error('Enter a reason for voiding this expense.');
    const expense = await this.client().expense.update({
      where: { id: existing.id },
      data: { voided: true, voidedAt: new Date(), voidedBy: staff.id, voidReason: reason },
    });
    await audit('expenses', expense.id, 'DELETE', staff.id, { voided: true, reason }, existing);
    return expense;
  }

  /** Non-voided expenses in a time range (for the financial dashboard and daily report). */
  async inRange(start: Date, end: Date) {
    return this.client().expense.findMany({
      where: { voided: false, expenseDate: { gte: start, lte: end } },
    });
  }
}

export const ExpenseService = new ExpenseServiceClass();
