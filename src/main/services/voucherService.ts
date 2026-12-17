// A5 sale voucher, in the style of the shop's own pre-printed voucher pad
// (the same layout as Argo Shop Master): blessings line, owners' names,
// shop name, what the shop sells, address and phone in a rounded box, the
// "name / address / date" line, five ruled columns with rounded heading
// pills, and total / paid / balance boxes at the bottom.
//
// The pad's wording is Myanmar, so the voucher prints in Myanmar whatever
// language the screens use. The heading (owners, shop name, tagline,
// address, phone, blessings, notes) comes from Settings > Store Info >
// Voucher, so every shop prints its own.
//
// One voucher holds ten item rows (one A5 page). A longer sale continues on
// a second voucher, a third...; the money paid fills them in order.

import fs from 'fs';
import os from 'os';
import path from 'path';
import { app, BrowserWindow, dialog } from 'electron';

export interface VoucherHeader {
  name?: string; // shop name
  ownerNames?: string;
  shopTagline?: string;
  address?: string;
  phone?: string;
  voucherBlessings?: string; // words separated by spaces; empty = no line
  voucherNote?: string; // e.g. "(၁)လကျော်လျှင် အတိုး (၄%) ယူပါမည်။"
  voucherThanks?: string;
}

export interface VoucherLine {
  name: string;
  unit?: string;
  qty: number;
  rate: number;
  amount: number;
}

export interface VoucherSale {
  number?: string;
  date: Date;
  customerName?: string;
  customerAddress?: string;
  lines: VoucherLine[];
  discount?: number;
  tax?: number;
  total: number;
  paid: number;
  refund?: boolean;
  copyLabel?: string; // "ပြန်ထုတ်", "ဆိုင်မိတ္တူ"
}

export const VOUCHER_DEFAULTS: Required<VoucherHeader> = {
  name: '',
  ownerNames: '',
  shopTagline: '',
  address: '',
  phone: '',
  voucherBlessings: 'ဗုဒ္ဓံ ဓမ္မံ သံဃံ',
  voucherNote: '',
  voucherThanks: 'အထူးကျေးဇူးတင်ရှိပါသည်။',
};

const LABELS = {
  name: 'အမည်',
  address: 'နေရပ်',
  date: 'နေ့စွဲ',
  colNo: 'စဉ်',
  colItem: 'အမျိုးအမည်',
  colQty: 'ဦးရေ',
  colRate: 'နှုန်း',
  colAmount: 'သင့်ငွေ',
  discount: 'လျှော့ငွေ',
  tax: 'အခွန်',
  total: 'စုစုပေါင်း',
  deposit: 'စရံငွေ',
  balance: 'ကျန်ငွေ',
  refundTitle: 'ငွေပြန်အမ်း ဘောက်ချာ',
  refunded: 'ပြန်အမ်းငွေ',
  voucherNo: 'ဘောက်ချာ',
};

const ROWS_PER_VOUCHER = 10;

const esc = (v: unknown) =>
  String(v ?? '')
    .slice(0, 500)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
const mmk = (n: number) => Math.round(n || 0).toLocaleString('en-US');
const ddmmyyyy = (d: Date) =>
  `${String(d.getDate()).padStart(2, '0')}-${String(d.getMonth() + 1).padStart(2, '0')}-${d.getFullYear()}`;

interface Page {
  firstNo: number;
  lines: VoucherLine[];
  itemsTotal: number;
  discount: number;
  tax: number;
  total: number;
  deposit: number;
  balance: number;
  last: boolean;
}

function splitIntoPages(sale: VoucherSale): Page[] {
  const chunks: VoucherLine[][] = [];
  for (let i = 0; i < sale.lines.length; i += ROWS_PER_VOUCHER) {
    chunks.push(sale.lines.slice(i, i + ROWS_PER_VOUCHER));
  }
  if (!chunks.length) chunks.push([]);
  const itemTotals = chunks.map((ls) => ls.reduce((s, l) => s + Math.round(l.amount), 0));
  const discount = Math.round(sale.discount || 0);
  const tax = Math.round(sale.tax || 0);
  // Whatever the item lines don't explain (rounding) goes on the last page.
  const rest = Math.round(sale.total) - (itemTotals.reduce((a, b) => a + b, 0) - discount + tax);

  let paidLeft = Math.max(0, Math.min(sale.paid, sale.total));
  return chunks.map((lines, i) => {
    const last = i === chunks.length - 1;
    const pageDiscount = last ? discount : 0;
    const pageTax = last ? tax : 0;
    const total = itemTotals[i] - pageDiscount + pageTax + (last ? rest : 0);
    const deposit = Math.max(0, Math.min(paidLeft, total));
    paidLeft -= deposit;
    return {
      firstNo: i * ROWS_PER_VOUCHER + 1,
      lines,
      itemsTotal: itemTotals[i],
      discount: pageDiscount,
      tax: pageTax,
      total,
      deposit,
      balance: Math.max(0, total - deposit),
      last,
    };
  });
}

const CSS = `
@page { size: A5 portrait; margin: 0; }
* { box-sizing: border-box; }
html, body { margin: 0; background: #fff; }
.sheet { position: relative; width: 400px; margin: 0 auto 16px; padding: 16px; background: #fff; color: #000;
  font-family: 'Noto Sans Myanmar', 'Myanmar Text', 'Myanmar Sangam MN', 'Padauk', 'Pyidaungsu', Arial, sans-serif;
  font-size: 11px; line-height: 1.5; display: flex; flex-direction: column; }
.screen .sheet { box-shadow: 0 1px 6px rgba(0,0,0,.18); }
.marks { display: flex; justify-content: space-between; margin: -8px -6px 3px; min-height: 10px;
  font: 600 8px Arial, sans-serif; color: #444; }
.head { display: flex; flex-direction: column; align-items: center; text-align: center; margin-bottom: 8px; }
.blessings { width: 100%; display: flex; justify-content: space-between; font-size: 8px; margin-bottom: 2px; }
.owners { font-size: 10px; font-weight: 700; line-height: 1.4; }
.shop { font-size: 30px; font-weight: 800; line-height: 1.35; }
.tagline { font-size: 12px; font-weight: 700; margin-bottom: 5px; }
.addr { display: flex; flex-wrap: wrap; justify-content: center; align-items: baseline; gap: 2px 8px; width: 100%;
  border: 1.2px solid #000; border-radius: 10px; padding: 2px 8px; font-size: 10.5px; }
.addr b { font-family: 'Times New Roman', Times, serif; font-size: 12.5px; white-space: nowrap; }
.title { text-align: center; font-weight: 700; font-size: 13px; margin: -2px 0 6px; }
.party { display: flex; align-items: baseline; gap: 3px; margin-bottom: 6px; white-space: nowrap; }
.blank { flex: 1 1 0; min-width: 0; border-bottom: 1px dashed #000; padding: 0 3px; text-align: center;
  font-weight: 600; overflow: hidden; text-overflow: ellipsis; }
.blank.name { flex-grow: 1.6; }
.blank.date { flex: none; font-family: Arial, sans-serif; }
table { table-layout: fixed; border-collapse: separate; border-spacing: 2px 0; margin: 0 -2px 8px; width: calc(100% + 4px); }
col.no { width: 8%; } col.qty { width: 13%; } col.rate { width: 19%; } col.amount { width: 23%; }
th { border: 1.2px solid #000; border-radius: 9px; padding: 2px 1px; text-align: center; font-size: 11px; font-weight: 700; }
tr.gap td { height: 2px; padding: 0; border: none; font-size: 0; line-height: 0; }
tbody td { height: 21px; padding: 2px 4px; border-left: 1.2px solid #000; border-right: 1.2px solid #000;
  border-bottom: 0.8px solid #000; font-size: 10.5px; line-height: 1.35; vertical-align: middle; overflow-wrap: anywhere; }
tbody tr:first-child td { border-top: 1.2px solid #000; border-top-left-radius: 9px; border-top-right-radius: 9px; }
tbody tr:last-child td { border-bottom-width: 1.2px; border-bottom-left-radius: 9px; border-bottom-right-radius: 9px; }
tbody td:nth-child(1), tbody td:nth-child(3) { text-align: center; }
tbody td:nth-child(4), tbody td:nth-child(5) { text-align: right; }
tbody td:nth-child(1), tbody td:nth-child(3), tbody td:nth-child(4), tbody td:nth-child(5) { font-family: Arial, sans-serif; white-space: nowrap; }
.bottom { display: flex; align-items: flex-start; gap: 8px; }
.notes { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.note { font-size: 10.5px; font-weight: 700; }
.sign { width: 70%; margin-top: 26px; border-bottom: 1.5px dotted #000; }
.thanks { margin-top: 6px; font-size: 10px; }
.sums { flex: none; width: 44%; display: grid; grid-template-columns: 1fr 52%; align-items: center; gap: 3px 5px; font-size: 11px; font-weight: 700; }
.sums > span:nth-child(odd) { text-align: right; white-space: nowrap; }
.box { min-height: 22px; border: 1.2px solid #000; border-radius: 8px; padding: 2px 5px; text-align: right;
  font-family: Arial, sans-serif; font-size: 11.5px; }
.box.small { min-height: 18px; font-size: 10.5px; border-width: 0.8px; }
@media print {
  .sheet { zoom: 1.22; width: 121mm; height: 170mm; margin: 0; padding: 6mm 7mm; overflow: hidden;
    break-after: page; box-shadow: none !important; }
  .sheet:last-child { break-after: auto; }
  tbody td { height: 26px; }
  .bottom { margin-top: auto; }
}`;

export function buildVoucherHtml(sale: VoucherSale, header: VoucherHeader, mode: 'print' | 'screen' = 'print') {
  const h = { ...VOUCHER_DEFAULTS, ...Object.fromEntries(Object.entries(header || {}).filter(([, v]) => v != null)) } as Required<VoucherHeader>;
  const pages = splitIntoPages(sale);
  const blessings = String(h.voucherBlessings || '').trim().split(/\s+/).filter(Boolean);

  const sheets = pages
    .map((p, index) => {
      const rows = p.lines
        .map(
          (l, i) =>
            `<tr><td>${p.firstNo + i}</td><td>${esc(l.name)}${l.unit ? ` (${esc(l.unit)})` : ''}</td><td>${esc(l.qty)}</td><td>${mmk(l.rate)}</td><td>${mmk(l.amount)}</td></tr>`,
        )
        .join('');
      const blanks = Array.from({ length: ROWS_PER_VOUCHER - p.lines.length }, () => '<tr><td></td><td></td><td></td><td></td><td></td></tr>').join('');
      const extra = [
        p.discount ? `<span>${LABELS.discount}</span><span class="box small">-${mmk(p.discount)}</span>` : '',
        p.tax ? `<span>${LABELS.tax}</span><span class="box small">${mmk(p.tax)}</span>` : '',
      ].join('');
      const marks = [
        sale.copyLabel ? esc(sale.copyLabel) : sale.number ? `${LABELS.voucherNo} ${esc(sale.number)}` : '',
        pages.length > 1 ? `${index + 1}/${pages.length}` : '',
      ];
      return `<div class="sheet">
  <div class="marks"><span>${marks[0]}</span><span>${marks[1]}</span></div>
  <div class="head">
    ${blessings.length ? `<div class="blessings">${blessings.map((w) => `<span>${esc(w)}</span>`).join('')}</div>` : ''}
    ${h.ownerNames ? `<div class="owners">${esc(h.ownerNames)}</div>` : ''}
    <div class="shop">${esc(h.name || 'Infinity POS')}</div>
    ${h.shopTagline ? `<div class="tagline">${esc(h.shopTagline)}</div>` : ''}
    ${h.address || h.phone ? `<div class="addr">${h.address ? `<span>${esc(h.address)}</span>` : ''}${h.phone ? `<b>${esc(h.phone)}</b>` : ''}</div>` : ''}
  </div>
  ${sale.refund ? `<div class="title">${LABELS.refundTitle}</div>` : ''}
  <div class="party">
    <span>${LABELS.name}</span><span class="blank name">${esc(sale.customerName)}</span>
    <span>၊ ${LABELS.address}</span><span class="blank">${esc(sale.customerAddress)}</span>
    <span>၊ ${LABELS.date}</span><span class="blank date">${ddmmyyyy(sale.date)}</span>
  </div>
  <table>
    <colgroup><col class="no"><col><col class="qty"><col class="rate"><col class="amount"></colgroup>
    <thead><tr><th>${LABELS.colNo}</th><th>${LABELS.colItem}</th><th>${LABELS.colQty}</th><th>${LABELS.colRate}</th><th>${LABELS.colAmount}</th></tr>
    <tr class="gap"><td colspan="5"></td></tr></thead>
    <tbody>${rows}${blanks}</tbody>
  </table>
  <div class="bottom">
    <div class="notes">
      ${h.voucherNote ? `<div class="note">${esc(h.voucherNote)}</div>` : ''}
      <div class="sign"></div>
      ${h.voucherThanks ? `<div class="thanks">${esc(h.voucherThanks)}</div>` : ''}
    </div>
    <div class="sums">
      ${extra}
      <span>${LABELS.total}</span><span class="box">${mmk(p.total)}</span>
      <span>${sale.refund ? LABELS.refunded : LABELS.deposit}</span><span class="box">${mmk(p.deposit)}</span>
      <span>${LABELS.balance}</span><span class="box">${mmk(p.balance)}</span>
    </div>
  </div>
</div>`;
    })
    .join('\n');

  return `<!DOCTYPE html><html lang="my"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<style>${CSS}</style></head><body class="${mode === 'screen' ? 'screen' : ''}">${sheets}</body></html>`;
}

/** Sale record from the database -> voucher data. */
export function voucherFromTransaction(t: any, copyLabel?: string): VoucherSale {
  const refund = t.type === 'REFUND';
  return {
    number: t.receiptNumber,
    date: new Date(t.timestamp),
    customerName: t.customer ? t.customer.businessName || t.customer.contactPerson : '',
    customerAddress: t.customer?.address || '',
    lines: (t.items || []).map((i: any) => ({
      name: i.productName,
      unit: i.unit,
      qty: i.quantity,
      rate: i.unitPrice,
      amount: i.total,
    })),
    discount: refund ? 0 : t.discount,
    tax: refund ? 0 : t.tax,
    total: t.total,
    paid: t.paidAmount,
    refund,
    copyLabel,
  };
}

/** A sample sale for the preview in Settings. */
export const SAMPLE_VOUCHER: VoucherSale = {
  number: 'RCP-SAMPLE',
  date: new Date(),
  customerName: 'ဦးအောင်မြင့်',
  customerAddress: 'ကျောင်းကုန်း',
  lines: [
    { name: 'ဥစားကြက် အစာ 50kg', unit: 'အိတ်', qty: 2, rate: 85000, amount: 170000 },
    { name: 'Newcastle ကာကွယ်ဆေး', unit: 'ပုလင်း', qty: 1, rate: 18000, amount: 18000 },
  ],
  total: 188000,
  paid: 150000,
};

async function renderInWindow<T>(html: string, fn: (win: BrowserWindow) => Promise<T>): Promise<T> {
  const tmp = path.join(os.tmpdir(), `ipos-voucher-${process.pid}-${Date.now()}.html`);
  fs.writeFileSync(tmp, html, 'utf8');
  const win = new BrowserWindow({
    show: false,
    webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false },
  });
  try {
    await win.loadFile(tmp);
    return await fn(win);
  } finally {
    win.destroy();
    fs.rmSync(tmp, { force: true });
  }
}

export async function printVoucherHtml(html: string, printer: { silentPrint?: boolean; systemPrinterName?: string }) {
  await renderInWindow(
    html,
    (win) =>
      new Promise<void>((resolve, reject) => {
        win.webContents.print(
          {
            silent: printer.silentPrint !== false,
            deviceName: printer.systemPrinterName || undefined,
            printBackground: true,
            pageSize: 'A5',
            margins: { marginType: 'none' },
          },
          (success, reason) => {
            if (success || reason === 'cancelled') resolve();
            else reject(new Error(`Print failed: ${reason}`));
          },
        );
      }),
  );
}

export async function saveVoucherPdf(html: string, filename: string, parent?: BrowserWindow | null) {
  const pdf = await renderInWindow(html, (win) =>
    win.webContents.printToPDF({ pageSize: 'A5', printBackground: true, margins: { top: 0, bottom: 0, left: 0, right: 0 } }),
  );
  const options = {
    title: 'Save PDF',
    defaultPath: path.join(app.getPath('documents'), `${filename.replace(/[^\p{L}\p{N} ._-]+/gu, '_')}.pdf`),
    filters: [{ name: 'PDF', extensions: ['pdf'] }],
  };
  const result = parent ? await dialog.showSaveDialog(parent, options) : await dialog.showSaveDialog(options);
  if (result.canceled || !result.filePath) return { ok: false, canceled: true };
  const filePath = /\.pdf$/i.test(result.filePath) ? result.filePath : `${result.filePath}.pdf`;
  fs.writeFileSync(filePath, pdf);
  return { ok: true, path: filePath, name: path.basename(filePath) };
}
