// Print Service (main process)
// Prints sale receipts and end-of-day reports, either
//  - straight to a network thermal printer (ESC/POS over TCP, usually port 9100), or
//  - through the operating system printer via a hidden window.

import net from 'net';
import { BrowserWindow } from 'electron';
import { databaseService } from '../database';
import { AppSettingsService } from './appSettingsService';
import {
  buildVoucherHtml,
  printVoucherHtml,
  saveVoucherPdf,
  voucherFromTransaction,
  SAMPLE_VOUCHER,
  VOUCHER_DEFAULTS,
  VoucherHeader,
} from './voucherService';
import { rememberSavedPdf } from './pdfService';

const STORE_DEFAULTS = {
  name: 'Infinity POS',
  address: '',
  phone: '',
  email: '',
  currency: 'MMK',
  receiptHeader: 'Thank you for your purchase!',
  receiptFooter: 'Please come again.',
  taxRate: 0,
};

const PRINTER_DEFAULTS = {
  thermalPrinterEnabled: false,
  printerIpAddress: '',
  printerPort: '9100',
  paperWidth: 80,
  printLogo: false,
  autoOpenDrawer: false,
  printDuplicates: false,
  systemPrinterName: '', // empty = OS default printer
  silentPrint: true, // print without showing the OS print dialog
  // 'voucher' = A5 voucher pad (system printer), 'thermal' = narrow slip.
  // Not set yet: thermal if a network thermal printer is set up, else voucher.
  receiptFormat: '',
};

const receiptFormat = (printer: any): 'voucher' | 'thermal' =>
  printer.receiptFormat === 'thermal' || printer.receiptFormat === 'voucher'
    ? printer.receiptFormat
    : printer.thermalPrinterEnabled && printer.printerIpAddress
      ? 'thermal'
      : 'voucher';

const money = (n: number) => `${Math.round(n || 0).toLocaleString('en-US')}`;
const esc = (s: any) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');

// ---------- plain text layout (thermal) ----------
const padLine = (left: string, right: string, width: number) => {
  const space = width - left.length - right.length;
  if (space >= 1) return left + ' '.repeat(space) + right;
  return `${left.slice(0, Math.max(width - right.length - 1, 0))} ${right}`;
};
const center = (text: string, width: number) => {
  const t = text.slice(0, width);
  const pad = Math.floor((width - t.length) / 2);
  return ' '.repeat(Math.max(pad, 0)) + t;
};

export class PrintServiceClass {
  private async settings() {
    const store = await AppSettingsService.getGroup('store', STORE_DEFAULTS as any);
    const printer = await AppSettingsService.getGroup('printer', PRINTER_DEFAULTS as any);
    return { store, printer };
  }

  async getPrinters() {
    const win = BrowserWindow.getAllWindows()[0];
    if (!win) return [];
    const printers = await win.webContents.getPrintersAsync();
    return printers.map((p) => ({ name: p.name, displayName: p.displayName }));
  }

  private async loadTransaction(idOrReceipt: string) {
    const client = databaseService.getLocalClient();
    const include = { items: true, customer: true, staff: true } as const;
    const byId = await client.transaction.findUnique({ where: { id: idOrReceipt }, include });
    if (byId) return byId as any;
    const byReceipt = await client.transaction.findUnique({
      where: { receiptNumber: idOrReceipt },
      include,
    });
    if (!byReceipt) throw new Error('Receipt not found.');
    return byReceipt as any;
  }

  private receiptLines(t: any, store: any, width: number, copyLabel?: string) {
    const line = '-'.repeat(width);
    const cur = store.currency || 'MMK';
    const out: string[] = [];
    out.push(center(store.name || 'Infinity POS', width));
    if (store.address) out.push(center(store.address, width));
    if (store.phone) out.push(center(`Tel: ${store.phone}`, width));
    if (store.receiptHeader) out.push(center(store.receiptHeader, width));
    if (copyLabel) out.push(center(copyLabel, width));
    out.push(line);
    out.push(t.type === 'REFUND' ? 'REFUND RECEIPT' : 'SALES RECEIPT');
    out.push(`No: ${t.receiptNumber}`);
    out.push(`Date: ${new Date(t.timestamp).toLocaleString()}`);
    if (t.staff) out.push(`Staff: ${t.staff.firstName} ${t.staff.lastName}`.trim());
    if (t.customer) out.push(`Customer: ${t.customer.businessName || t.customer.contactPerson}`);
    out.push(line);
    for (const i of t.items) {
      out.push(i.productName.slice(0, width));
      out.push(padLine(`  ${i.quantity} x ${money(i.unitPrice)}`, money(i.total), width));
    }
    out.push(line);
    out.push(padLine('Subtotal', money(t.subtotal), width));
    if (t.discount) out.push(padLine('Discount', `-${money(t.discount)}`, width));
    if (t.tax) out.push(padLine('Tax', money(t.tax), width));
    out.push(padLine(`TOTAL (${cur})`, money(t.total), width));
    if (t.type === 'SALE') {
      out.push(padLine(`Paid (${t.paymentMethod})`, money(t.paidAmount), width));
      if (t.balanceAmount > 0) {
        out.push(padLine('On credit', money(t.balanceAmount), width));
        if (t.dueDate) out.push(`Due: ${new Date(t.dueDate).toLocaleDateString()}`);
      }
    } else {
      out.push(padLine('Paid out', money(t.paidAmount), width));
    }
    out.push(line);
    if (store.receiptFooter) out.push(center(store.receiptFooter, width));
    return out;
  }

  private reportLines(r: any, store: any, width: number) {
    const line = '-'.repeat(width);
    const out: string[] = [];
    out.push(center(store.name || 'Infinity POS', width));
    out.push(center('END OF DAY REPORT', width));
    out.push(center(new Date(r.date).toLocaleDateString(), width));
    out.push(`Printed: ${new Date().toLocaleString()}`);
    out.push(line);
    out.push(padLine('Sales', String(r.salesCount), width));
    out.push(padLine('Items sold', String(r.itemsSold), width));
    out.push(padLine('Gross sales', money(r.grossSales), width));
    out.push(padLine('Discounts', `-${money(r.discounts)}`, width));
    out.push(padLine('Tax', money(r.tax), width));
    out.push(padLine('Total sales', money(r.totalSales), width));
    out.push(padLine(`Refunds (${r.refundsCount})`, `-${money(r.refunds)}`, width));
    out.push(padLine('NET SALES', money(r.netSales), width));
    out.push(line);
    out.push(padLine('Collected at sale', money(r.collectedAtSale), width));
    out.push(padLine('Credit given', money(r.creditGiven), width));
    out.push(padLine('Debt payments in', money(r.customerPayments), width));
    out.push(padLine(`Expenses (${r.expensesCount || 0})`, `-${money(r.expenses || 0)}`, width));
    out.push(padLine('  paid in cash', `-${money(r.cashExpenses || 0)}`, width));
    out.push(padLine('Expected cash', money(r.expectedCash), width));
    out.push(line);
    out.push('By payment method');
    for (const [method, m] of Object.entries<any>(r.byPaymentMethod || {})) {
      out.push(padLine(`  ${method} (${m.count})`, money(m.total), width));
    }
    out.push('By staff');
    for (const s of r.byStaff || []) {
      out.push(padLine(`  ${s.name} (${s.count})`, money(s.total), width));
    }
    out.push('Top products');
    for (const p of r.topProducts || []) {
      out.push(padLine(`  ${p.name.slice(0, width - 14)} x${p.quantity}`, money(p.total), width));
    }
    out.push(line);
    return out;
  }

  // ---------- transports ----------
  private sendToNetworkPrinter(
    host: string,
    port: number,
    lines: string[],
    openDrawer: boolean,
  ): Promise<void> {
    const ESC = '\x1b';
    const GS = '\x1d';
    const body =
      `${ESC}@` + // init
      lines.join('\n') +
      '\n\n\n\n' +
      `${GS}V\x41\x03` + // partial cut
      (openDrawer ? `${ESC}p\x00\x19\xfa` : '');
    return new Promise((resolve, reject) => {
      const socket = net.createConnection({ host, port }, () => {
        socket.write(Buffer.from(body, 'latin1'), () => socket.end());
      });
      socket.setTimeout(5000, () => {
        socket.destroy();
        reject(new Error(`Printer at ${host}:${port} did not respond.`));
      });
      socket.on('error', (err) => reject(new Error(`Printer error: ${err.message}`)));
      socket.on('close', (hadError) => {
        if (!hadError) resolve();
      });
    });
  }

  private printViaSystem(lines: string[], printer: any): Promise<void> {
    const widthMm = Number(printer.paperWidth) || 80;
    const html = `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
      @page { margin: 2mm; }
      body { margin: 0; width: ${widthMm - 6}mm; font: 11px/1.35 'Courier New', monospace; white-space: pre; }
    </style></head><body>${lines.map(esc).join('\n')}</body></html>`;

    return new Promise((resolve, reject) => {
      const win = new BrowserWindow({ show: false, webPreferences: { javascript: false } });
      win.webContents.once('did-finish-load', () => {
        win.webContents.print(
          {
            silent: printer.silentPrint !== false,
            deviceName: printer.systemPrinterName || undefined,
            printBackground: false,
            margins: { marginType: 'none' },
          },
          (success, reason) => {
            win.destroy();
            if (success) resolve();
            else reject(new Error(`Print failed: ${reason}`));
          },
        );
      });
      win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    });
  }

  private async output(lines: string[], printer: any, openDrawer: boolean) {
    if (printer.thermalPrinterEnabled && printer.printerIpAddress) {
      await this.sendToNetworkPrinter(
        printer.printerIpAddress,
        Number(printer.printerPort) || 9100,
        lines,
        openDrawer,
      );
    } else {
      await this.printViaSystem(lines, printer);
    }
  }

  private widthFor(printer: any) {
    return Number(printer.paperWidth) <= 58 ? 32 : 48;
  }

  async printReceipt(idOrReceipt: string, options: { reprint?: boolean } = {}) {
    const { store, printer } = await this.settings();
    const t = await this.loadTransaction(idOrReceipt);
    if (receiptFormat(printer) === 'voucher') {
      await printVoucherHtml(
        buildVoucherHtml(voucherFromTransaction(t, options.reprint ? 'ပြန်ထုတ်' : undefined), store),
        printer,
      );
      if (printer.printDuplicates && !options.reprint) {
        await printVoucherHtml(buildVoucherHtml(voucherFromTransaction(t, 'ဆိုင်မိတ္တူ'), store), printer);
      }
      return { ok: true };
    }
    const width = this.widthFor(printer);
    const drawer = !options.reprint && !!printer.autoOpenDrawer && t.paymentMethod === 'CASH';
    await this.output(
      this.receiptLines(t, store, width, options.reprint ? '*** REPRINT ***' : undefined),
      printer,
      drawer,
    );
    if (printer.printDuplicates && !options.reprint) {
      await this.output(this.receiptLines(t, store, width, '*** STORE COPY ***'), printer, false);
    }
    return { ok: true };
  }

  /** Voucher of a sale as a PDF file (asks where to save). */
  async saveVoucherPdf(idOrReceipt: string, parent?: BrowserWindow | null) {
    const { store } = await this.settings();
    const t = await this.loadTransaction(idOrReceipt);
    const result = await saveVoucherPdf(
      buildVoucherHtml(voucherFromTransaction(t), store),
      `voucher_${t.receiptNumber}`,
      parent,
    );
    if (result.ok && result.path) rememberSavedPdf(result.path);
    return result;
  }

  /** Preview of the voucher with a sample sale, for unsaved Settings values. */
  async voucherPreview(header?: VoucherHeader) {
    const { store } = await this.settings();
    return buildVoucherHtml(SAMPLE_VOUCHER, { ...VOUCHER_DEFAULTS, ...store, ...(header || {}) }, 'screen');
  }

  /** Print the sample voucher (Settings > Printer > test). */
  async testVoucher() {
    const { store, printer } = await this.settings();
    await printVoucherHtml(buildVoucherHtml({ ...SAMPLE_VOUCHER, copyLabel: 'TEST' }, store), printer);
    return { ok: true };
  }

  async printDailyReport(report: any) {
    const { store, printer } = await this.settings();
    await this.output(this.reportLines(report, store, this.widthFor(printer)), printer, false);
    return { ok: true };
  }

  async testPrint() {
    const { store, printer } = await this.settings();
    const width = this.widthFor(printer);
    await this.output(
      [center(store.name || 'Infinity POS', width), center('Printer test OK', width), new Date().toLocaleString()],
      printer,
      false,
    );
    return { ok: true };
  }
}

export const PrintService = new PrintServiceClass();
