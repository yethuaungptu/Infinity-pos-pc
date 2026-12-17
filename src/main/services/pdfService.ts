// PDF export for reports and lists. The screen sends a plain description of
// the report (title, summary figures, tables); this service turns it into an
// A4 page with the shop's details, renders it with Chromium (so Myanmar
// Unicode text comes out right with the computer's own fonts) and asks where
// to save it.
//
// All text is HTML-escaped here: the report object never carries raw HTML.

import fs from 'fs';
import os from 'os';
import path from 'path';
import { app, BrowserWindow, dialog, shell } from 'electron';
import { AppSettingsService } from './appSettingsService';

type Cell = string | number | null | undefined;

export interface PdfColumn {
  label: string;
  align?: 'left' | 'right' | 'center';
}

export interface PdfSection {
  title?: string;
  /** label / value lines, shown in two columns */
  pairs?: { label: string; value: Cell }[];
  columns?: PdfColumn[];
  rows?: Cell[][];
  /** a bold total row under the table */
  footer?: Cell[];
  note?: string;
}

export interface PdfReport {
  title: string;
  subtitle?: string;
  filename: string;
  landscape?: boolean;
  lang?: 'en' | 'my';
  summary?: { label: string; value: Cell }[];
  sections: PdfSection[];
  /** translated words for the page frame */
  labels?: { generated?: string; by?: string; page?: string; of?: string };
}

const MAX_ROWS = 20000;
const MAX_TEXT = 2000;

const esc = (v: Cell) =>
  String(v ?? '')
    .slice(0, MAX_TEXT)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

const align = (a?: string) => (a === 'right' || a === 'center' ? a : 'left');
const cellStyle = (a?: string) =>
  `text-align:${align(a)}${align(a) === 'right' ? ';white-space:nowrap' : ''}`;

function safeFilename(name: string) {
  const base = String(name || 'report')
    .replace(/\.pdf$/i, '')
    .replace(/[^\p{L}\p{N} ._-]+/gu, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 100);
  return `${base || 'report'}.pdf`;
}

function validate(report: PdfReport) {
  if (!report || typeof report !== 'object') throw new Error('Nothing to export.');
  if (!Array.isArray(report.sections)) throw new Error('Nothing to export.');
  const rows = report.sections.reduce((n, s) => n + (Array.isArray(s.rows) ? s.rows.length : 0), 0);
  if (rows > MAX_ROWS) {
    throw new Error(`Too many rows for one PDF (${rows}). Narrow the date range or filters.`);
  }
}

function sectionHtml(s: PdfSection) {
  const parts: string[] = [];
  if (s.title) parts.push(`<h2>${esc(s.title)}</h2>`);
  if (Array.isArray(s.pairs) && s.pairs.length) {
    parts.push(
      `<table class="pairs">${s.pairs
        .map((p) => `<tr><td>${esc(p.label)}</td><td class="r">${esc(p.value)}</td></tr>`)
        .join('')}</table>`,
    );
  }
  if (Array.isArray(s.columns) && s.columns.length) {
    const cols = s.columns;
    const head = cols.map((c) => `<th style="text-align:${align(c.align)}">${esc(c.label)}</th>`).join('');
    const body = (s.rows || [])
      .map(
        (row) =>
          `<tr>${cols
            .map((c, i) => `<td style="${cellStyle(c.align)}">${esc(row?.[i])}</td>`)
            .join('')}</tr>`,
      )
      .join('');
    const foot = Array.isArray(s.footer)
      ? `<tr class="total">${cols
          .map((c, i) => `<td style="${cellStyle(c.align)}">${esc(s.footer?.[i])}</td>`)
          .join('')}</tr>`
      : '';
    const empty = !(s.rows || []).length
      ? `<tr><td colspan="${cols.length}" class="empty">—</td></tr>`
      : '';
    parts.push(`<table class="grid"><thead><tr>${head}</tr></thead><tbody>${body}${empty}${foot}</tbody></table>`);
  }
  if (s.note) parts.push(`<p class="note">${esc(s.note)}</p>`);
  return `<section>${parts.join('')}</section>`;
}

async function buildHtml(report: PdfReport, staffName: string) {
  const store: any = await AppSettingsService.getGroup('store', {} as any);
  const labels = report.labels || {};
  const generated = new Date().toLocaleString(report.lang === 'my' ? 'my-MM' : 'en-US');
  const shopLines = [store?.address, [store?.phone, store?.email].filter(Boolean).join(' · ')]
    .filter(Boolean)
    .map((l: string) => `<div>${esc(l)}</div>`)
    .join('');
  const summary = Array.isArray(report.summary) && report.summary.length
    ? `<div class="cards">${report.summary
        .map((c) => `<div class="card"><div class="cl">${esc(c.label)}</div><div class="cv">${esc(c.value)}</div></div>`)
        .join('')}</div>`
    : '';

  return `<!DOCTYPE html>
<html lang="${report.lang === 'my' ? 'my' : 'en'}"><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; font-src 'self' data:">
<title>${esc(report.title)}</title>
<style>
  @page { margin: 14mm 12mm 16mm 12mm; }
  * { box-sizing: border-box; }
  body { font-family: 'Noto Sans Myanmar', 'Myanmar Text', 'Myanmar Sangam MN', 'Padauk', 'Pyidaungsu', 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
         font-size: 10.5pt; color: #111827; margin: 0; line-height: ${report.lang === 'my' ? 1.7 : 1.4}; }
  header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #1f2937; padding-bottom: 8px; margin-bottom: 12px; }
  .shop { font-size: 14pt; font-weight: 700; }
  .shopinfo { font-size: 9pt; color: #4b5563; }
  .title { text-align: right; }
  h1 { font-size: 15pt; margin: 0; }
  .subtitle { font-size: 9.5pt; color: #374151; }
  .meta { font-size: 8.5pt; color: #6b7280; margin-top: 2px; }
  .cards { display: flex; flex-wrap: wrap; gap: 8px; margin: 4px 0 14px; }
  .card { flex: 1 1 22%; border: 1px solid #d1d5db; border-radius: 6px; padding: 6px 10px; background: #f9fafb; }
  .cl { font-size: 8.5pt; color: #6b7280; }
  .cv { font-size: 12pt; font-weight: 700; }
  section { margin-bottom: 14px; }
  h2 { font-size: 11.5pt; margin: 0 0 6px; color: #1f2937; }
  table { width: 100%; border-collapse: collapse; }
  table.grid th { background: #f3f4f6; font-size: 9pt; color: #374151; font-weight: 600; border-bottom: 1px solid #9ca3af; padding: 5px 6px; }
  table.grid td { border-bottom: 1px solid #e5e7eb; padding: 4px 6px; font-size: 9.5pt; vertical-align: top; }
  table.grid tr { page-break-inside: avoid; }
  thead { display: table-header-group; }
  tr.total td { font-weight: 700; border-top: 1.5px solid #374151; border-bottom: none; }
  table.pairs { width: auto; min-width: 55%; }
  table.pairs td { padding: 3px 12px 3px 0; border-bottom: 1px dotted #d1d5db; }
  .r { text-align: right; font-weight: 600; white-space: nowrap; }
  .empty { text-align: center; color: #9ca3af; padding: 12px; }
  .note { font-size: 8.5pt; color: #6b7280; margin: 4px 0 0; }
</style></head><body>
<header>
  <div><div class="shop">${esc(store?.name || 'Infinity POS')}</div><div class="shopinfo">${shopLines}</div></div>
  <div class="title"><h1>${esc(report.title)}</h1>
    ${report.subtitle ? `<div class="subtitle">${esc(report.subtitle)}</div>` : ''}
    <div class="meta">${esc(labels.generated || 'Generated')}: ${esc(generated)}${staffName ? ` · ${esc(labels.by || 'by')} ${esc(staffName)}` : ''}</div>
  </div>
</header>
${summary}
${report.sections.map(sectionHtml).join('\n')}
</body></html>`;
}

let lastSavedPath: string | null = null;

/** Lets "Open" also open a PDF saved elsewhere (the voucher PDF). */
export function rememberSavedPdf(filePath: string) {
  lastSavedPath = filePath;
}

export class PdfServiceClass {
  /** Render the report and ask where to save it. */
  async save(report: PdfReport, staff: any, parent?: BrowserWindow | null) {
    validate(report);
    const staffName = staff ? `${staff.firstName || ''} ${staff.lastName || ''}`.trim() : '';
    const html = await buildHtml(report, staffName);

    const tmp = path.join(os.tmpdir(), `ipos-report-${process.pid}-${Date.now()}.html`);
    fs.writeFileSync(tmp, html, 'utf8');
    const win = new BrowserWindow({
      show: false,
      webPreferences: { javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false },
    });
    let pdf: Buffer;
    try {
      await win.loadFile(tmp);
      const pageLabel = esc(report.labels?.page || 'Page');
      const ofLabel = esc(report.labels?.of || 'of');
      pdf = await win.webContents.printToPDF({
        pageSize: 'A4',
        landscape: !!report.landscape,
        printBackground: true,
        displayHeaderFooter: true,
        headerTemplate: '<span></span>',
        footerTemplate: `<div style="font-size:8px;color:#6b7280;width:100%;text-align:center;font-family:sans-serif">${pageLabel} <span class="pageNumber"></span> ${ofLabel} <span class="totalPages"></span></div>`,
        margins: { top: 0.5, bottom: 0.6, left: 0.45, right: 0.45 },
      });
    } finally {
      win.destroy();
      fs.rmSync(tmp, { force: true });
    }

    const defaultDir = app.getPath('documents');
    const options = {
      title: 'Save PDF',
      defaultPath: path.join(defaultDir, safeFilename(report.filename)),
      filters: [{ name: 'PDF', extensions: ['pdf'] }],
    };
    const result = parent
      ? await dialog.showSaveDialog(parent, options)
      : await dialog.showSaveDialog(options);
    if (result.canceled || !result.filePath) return { ok: false, canceled: true };

    const filePath = /\.pdf$/i.test(result.filePath) ? result.filePath : `${result.filePath}.pdf`;
    fs.writeFileSync(filePath, pdf);
    lastSavedPath = filePath;
    return { ok: true, path: filePath, name: path.basename(filePath) };
  }

  /** Open the PDF saved last, in the computer's PDF viewer. */
  async openLast() {
    if (!lastSavedPath || !fs.existsSync(lastSavedPath)) throw new Error('The PDF file was not found.');
    const err = await shell.openPath(lastSavedPath);
    if (err) throw new Error(err);
    return true;
  }
}

export const PdfService = new PdfServiceClass();
