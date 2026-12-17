// Sales Service (main process)
// Checkout, refunds, end-of-day (Z) report and dashboard stats.
// Every money/stock change for one sale or refund happens inside a single
// database transaction, so a failure part-way leaves nothing half-saved.

import { databaseService } from '../database';
import { AppSettingsService, audit } from './appSettingsService';

export interface CheckoutItemInput {
  productId: string;
  quantity: number;
}

export interface CheckoutInput {
  customerId?: string | null;
  items: CheckoutItemInput[];
  discount?: number; // flat amount in MMK
  paymentMethod: 'CASH' | 'CREDIT' | 'BANK_TRANSFER' | 'CHECK' | 'DIGITAL';
  // Amount the customer pays now. Anything left becomes customer credit.
  paidAmount?: number;
  notes?: string;
}

export interface RefundInput {
  transactionId: string;
  // Omit to refund everything still refundable.
  items?: { itemId: string; quantity: number }[];
  reason?: string;
}

const REFUND_NOTE_PREFIX = 'REFUND_OF:';
const SALE_STATUSES = ['COMPLETED', 'PARTIAL_REFUND', 'REFUNDED'];

const round = (n: number) => Math.round(n);

const dayRange = (date?: string | Date) => {
  const d = date ? new Date(date) : new Date();
  const start = new Date(d);
  start.setHours(0, 0, 0, 0);
  const end = new Date(d);
  end.setHours(23, 59, 59, 999);
  return { start, end };
};

const ymd = (d: Date) =>
  `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(
    d.getDate(),
  ).padStart(2, '0')}`;

export const priceFor = (product: any, customerType?: string | null) => {
  if (customerType === 'FARMER' || customerType === 'WHOLESALE') {
    return product.wholesalePrice || product.sellingPrice;
  }
  return product.sellingPrice;
};

export class SalesServiceClass {
  private async taxRate(): Promise<number> {
    const store = await AppSettingsService.getGroup('store', { taxRate: 0 } as any);
    const rate = Number(store.taxRate);
    return Number.isFinite(rate) && rate > 0 ? rate : 0;
  }

  async checkout(input: CheckoutInput, staff: any) {
    if (!staff?.id) throw new Error('Not logged in.');
    if (!input?.items?.length) throw new Error('Cart is empty.');

    // Merge duplicate lines and validate quantities.
    const lines = new Map<string, number>();
    for (const item of input.items) {
      const qty = Math.floor(Number(item.quantity));
      if (!item.productId || !Number.isFinite(qty) || qty <= 0) {
        throw new Error('Invalid item quantity.');
      }
      lines.set(item.productId, (lines.get(item.productId) || 0) + qty);
    }

    const taxRate = await this.taxRate();
    const client = databaseService.getLocalClient();

    const transaction = await client.$transaction(async (tx: any) => {
      const customer = input.customerId
        ? await tx.customer.findUnique({ where: { id: input.customerId } })
        : null;
      if (input.customerId && !customer) throw new Error('Customer not found.');
      if (customer && customer.active === false) {
        throw new Error('This customer is inactive.');
      }

      const itemRows: any[] = [];
      let subtotal = 0;

      for (const [productId, quantity] of lines) {
        const product = await tx.product.findUnique({ where: { id: productId } });
        if (!product || !product.active) {
          throw new Error('A product in the cart is no longer available.');
        }
        // Decrement only if enough stock is left (checked by the database).
        const updated = await tx.product.updateMany({
          where: { id: productId, stock: { gte: quantity } },
          data: { stock: { decrement: quantity } },
        });
        if (updated.count === 0) {
          throw new Error(
            `Not enough stock for "${product.name}" (only ${product.stock} ${product.unit} left).`,
          );
        }
        const unitPrice = round(priceFor(product, customer?.type));
        const lineTotal = unitPrice * quantity;
        subtotal += lineTotal;
        itemRows.push({
          productId,
          quantity,
          unitPrice,
          total: lineTotal,
          productName: product.name,
          productSku: product.sku,
          unit: product.unit,
          batchNumber: product.batchNumber || null,
          expiryDate: product.expiryDate || null,
        });
      }

      const discount = Math.min(Math.max(round(Number(input.discount) || 0), 0), subtotal);
      const tax = round(((subtotal - discount) * taxRate) / 100);
      const total = subtotal - discount + tax;

      const method = input.paymentMethod || 'CASH';
      let paid =
        method === 'CREDIT'
          ? round(Number(input.paidAmount) || 0)
          : input.paidAmount === undefined || input.paidAmount === null
            ? total
            : round(Number(input.paidAmount));
      paid = Math.min(Math.max(paid, 0), total);
      const balance = total - paid;

      if (balance > 0) {
        if (!customer) {
          throw new Error('Select a customer to sell on credit or take a partial payment.');
        }
        const available = customer.creditLimit - customer.creditBalance;
        if (balance > available) {
          throw new Error(
            `Credit limit exceeded: ${balance.toLocaleString()} MMK needed, ${Math.max(
              available,
              0,
            ).toLocaleString()} MMK available.`,
          );
        }
      }

      const now = new Date();
      const receiptNumber = `RCP-${ymd(now)}-${now.getTime().toString(36).toUpperCase()}${Math.floor(
        Math.random() * 36,
      )
        .toString(36)
        .toUpperCase()}`;

      const created = await tx.transaction.create({
        data: {
          receiptNumber,
          type: 'SALE',
          customerId: customer?.id || null,
          subtotal,
          tax,
          discount,
          total,
          paymentMethod: balance > 0 && paid === 0 ? 'CREDIT' : method,
          paidAmount: paid,
          balanceAmount: balance,
          status: 'COMPLETED',
          timestamp: now,
          dueDate:
            balance > 0 && customer
              ? new Date(now.getTime() + (customer.paymentTerms || 30) * 86400000)
              : null,
          staffId: staff.id,
          notes: input.notes || null,
          synced: false,
          items: { create: itemRows },
        },
        include: { items: true, customer: true, staff: true },
      });

      if (customer) {
        await tx.customer.update({
          where: { id: customer.id },
          data: {
            creditBalance: { increment: balance },
            totalPurchases: { increment: total },
            lastPurchase: now,
          },
        });
      }

      return created;
    });

    await audit('transactions', transaction.id, 'CREATE', staff.id, {
      receiptNumber: transaction.receiptNumber,
      total: transaction.total,
      paid: transaction.paidAmount,
      balance: transaction.balanceAmount,
    });

    return transaction;
  }

  private async refundedQuantities(tx: any, transactionId: string) {
    const refunds = await tx.transaction.findMany({
      where: { type: 'REFUND', notes: { startsWith: `${REFUND_NOTE_PREFIX}${transactionId}` } },
      include: { items: true },
    });
    const byProduct = new Map<string, number>();
    for (const r of refunds) {
      for (const item of r.items) {
        byProduct.set(item.productId, (byProduct.get(item.productId) || 0) + item.quantity);
      }
    }
    return byProduct;
  }

  async refund(input: RefundInput, staff: any) {
    if (!staff?.id) throw new Error('Not logged in.');
    const client = databaseService.getLocalClient();

    const result = await client.$transaction(async (tx: any) => {
      const sale = await tx.transaction.findUnique({
        where: { id: input.transactionId },
        include: { items: true },
      });
      if (!sale) throw new Error('Transaction not found.');
      if (sale.type !== 'SALE') throw new Error('Only sales can be refunded.');
      if (sale.status === 'REFUNDED') throw new Error('This sale is already fully refunded.');

      const already = await this.refundedQuantities(tx, sale.id);
      const remainingFor = (productId: string, soldQty: number) =>
        soldQty - (already.get(productId) || 0);

      const requested =
        input.items && input.items.length
          ? input.items
          : sale.items.map((i: any) => ({
              itemId: i.id,
              quantity: remainingFor(i.productId, i.quantity),
            }));

      const refundRows: any[] = [];
      let grossRefund = 0;
      for (const req of requested) {
        const item = sale.items.find((i: any) => i.id === req.itemId);
        if (!item) throw new Error('Refund item not found on this sale.');
        const qty = Math.floor(Number(req.quantity));
        if (!qty || qty <= 0) continue;
        const remaining = remainingFor(item.productId, item.quantity);
        if (qty > remaining) {
          throw new Error(`Only ${remaining} of "${item.productName}" can still be refunded.`);
        }
        already.set(item.productId, (already.get(item.productId) || 0) + qty);
        grossRefund += qty * item.unitPrice;
        refundRows.push({
          productId: item.productId,
          quantity: qty,
          unitPrice: item.unitPrice,
          total: qty * item.unitPrice,
          productName: item.productName,
          productSku: item.productSku,
          unit: item.unit,
        });
        await tx.product.update({
          where: { id: item.productId },
          data: { stock: { increment: qty } },
        });
      }
      if (!refundRows.length) throw new Error('Nothing to refund.');

      // Share discount and tax proportionally.
      const ratio = sale.subtotal > 0 ? sale.total / sale.subtotal : 1;
      const refundAmount = round(grossRefund * ratio);

      // Reduce what the customer still owes on this sale first, pay out the rest.
      const creditReduction = Math.min(refundAmount, sale.balanceAmount || 0);
      const cashOut = refundAmount - creditReduction;

      const fullyRefunded = sale.items.every(
        (i: any) => (already.get(i.productId) || 0) >= i.quantity,
      );

      await tx.transaction.update({
        where: { id: sale.id },
        data: {
          status: fullyRefunded ? 'REFUNDED' : 'PARTIAL_REFUND',
          balanceAmount: { decrement: creditReduction },
          synced: false,
        },
      });

      if (sale.customerId) {
        await tx.customer.update({
          where: { id: sale.customerId },
          data: {
            creditBalance: { decrement: creditReduction },
            totalPurchases: { decrement: refundAmount },
          },
        });
      }

      const now = new Date();
      const refundTxn = await tx.transaction.create({
        data: {
          receiptNumber: `RFD-${ymd(now)}-${now.getTime().toString(36).toUpperCase()}`,
          type: 'REFUND',
          customerId: sale.customerId,
          subtotal: grossRefund,
          tax: 0,
          discount: grossRefund - refundAmount,
          total: refundAmount,
          paymentMethod: sale.paymentMethod,
          paidAmount: cashOut,
          balanceAmount: 0,
          status: 'COMPLETED',
          timestamp: now,
          staffId: staff.id,
          notes: `${REFUND_NOTE_PREFIX}${sale.id}${input.reason ? ` | ${input.reason}` : ''}`,
          synced: false,
          items: { create: refundRows },
        },
        include: { items: true },
      });

      return { refund: refundTxn, refundAmount, cashOut, creditReduction, fullyRefunded };
    });

    await audit('transactions', input.transactionId, 'UPDATE', staff.id, {
      action: 'REFUND',
      refundReceipt: result.refund.receiptNumber,
      amount: result.refundAmount,
      reason: input.reason || null,
    });

    return result;
  }

  // End-of-day (Z) report for one day.
  async getDailyReport(date?: string) {
    const client = databaseService.getLocalClient();
    const { start, end } = dayRange(date);

    const sales = await client.transaction.findMany({
      where: { type: 'SALE', status: { in: SALE_STATUSES as any }, timestamp: { gte: start, lte: end } },
      include: { items: true, staff: true },
    });
    const refunds = await client.transaction.findMany({
      where: { type: 'REFUND', timestamp: { gte: start, lte: end } },
    });
    const payments = await client.paymentRecord.findMany({
      where: { type: 'CUSTOMER_PAYMENT', paymentDate: { gte: start, lte: end } },
    });
    const expenses = await client.expense.findMany({
      where: { voided: false, expenseDate: { gte: start, lte: end } },
    });

    const byMethod: Record<string, { count: number; total: number; paid: number }> = {};
    const byStaff: Record<string, { name: string; count: number; total: number }> = {};
    const products: Record<string, { name: string; quantity: number; total: number }> = {};
    let gross = 0;
    let discounts = 0;
    let tax = 0;
    let total = 0;
    let paidNow = 0;
    let creditGiven = 0;
    let itemsSold = 0;

    for (const s of sales as any[]) {
      gross += s.subtotal;
      discounts += s.discount;
      tax += s.tax;
      total += s.total;
      paidNow += s.paidAmount;
      creditGiven += s.total - s.paidAmount;
      const m = (byMethod[s.paymentMethod] ||= { count: 0, total: 0, paid: 0 });
      m.count += 1;
      m.total += s.total;
      m.paid += s.paidAmount;
      const staffName = s.staff ? `${s.staff.firstName} ${s.staff.lastName}`.trim() : s.staffId;
      const st = (byStaff[s.staffId] ||= { name: staffName, count: 0, total: 0 });
      st.count += 1;
      st.total += s.total;
      for (const i of s.items) {
        itemsSold += i.quantity;
        const p = (products[i.productId] ||= { name: i.productName, quantity: 0, total: 0 });
        p.quantity += i.quantity;
        p.total += i.total;
      }
    }

    const refundTotal = (refunds as any[]).reduce((sum, r) => sum + r.total, 0);
    const refundCash = (refunds as any[]).reduce((sum, r) => sum + r.paidAmount, 0);
    const customerPayments = (payments as any[]).reduce((sum, p) => sum + p.amount, 0);
    const cashPayments = (payments as any[])
      .filter((p) => p.paymentMethod === 'CASH')
      .reduce((sum, p) => sum + p.amount, 0);

    const expenseTotal = (expenses as any[]).reduce((sum, e) => sum + e.amount, 0);
    const cashExpenses = (expenses as any[])
      .filter((e) => e.paymentMethod === 'CASH')
      .reduce((sum, e) => sum + e.amount, 0);

    return {
      date: start.toISOString(),
      salesCount: sales.length,
      itemsSold,
      grossSales: round(gross),
      discounts: round(discounts),
      tax: round(tax),
      totalSales: round(total),
      refundsCount: refunds.length,
      refunds: round(refundTotal),
      netSales: round(total - refundTotal),
      collectedAtSale: round(paidNow),
      creditGiven: round(creditGiven),
      customerPayments: round(customerPayments),
      expensesCount: expenses.length,
      expenses: round(expenseTotal),
      cashExpenses: round(cashExpenses),
      // Cash expected in drawer: cash sales paid + cash debt payments
      // - cash refunds - expenses paid in cash
      expectedCash: round(
        (byMethod.CASH?.paid || 0) + cashPayments - refundCash - cashExpenses,
      ),
      byPaymentMethod: byMethod,
      byStaff: Object.values(byStaff),
      topProducts: Object.values(products)
        .sort((a, b) => b.total - a.total)
        .slice(0, 10),
    };
  }

  // Numbers for the sidebar.
  async getDashboardStats() {
    const client = databaseService.getLocalClient();
    const report = await this.getDailyReport();
    const { start, end } = dayRange();

    const eggs = await client.eggCollection.aggregate({
      _sum: { totalHenEggs: true, totalDuckEggs: true },
      where: { collectionDate: { gte: start, lte: end } },
    });
    const customerDebt = await client.customer.aggregate({
      _sum: { creditBalance: true },
      where: { active: true },
    });
    const vendorDue = await (client as any).vendor.aggregate({
      _sum: { creditBalance: true },
    });

    return {
      totalSales: report.netSales,
      totalTransactions: report.salesCount,
      totalItemsSold: report.itemsSold,
      creditOutToday: report.creditGiven,
      eggsCollected: (eggs._sum.totalHenEggs || 0) + (eggs._sum.totalDuckEggs || 0),
      creditOutstanding: customerDebt._sum.creditBalance || 0,
      vendorPaymentsDue: vendorDue?._sum?.creditBalance || 0,
    };
  }
}

export const SalesService = new SalesServiceClass();
