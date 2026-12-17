// PDF export from any screen. Describe the report (title, summary figures,
// tables); the main process lays it out on A4 with the shop's details and
// asks where to save it. See src/main/services/pdfService.ts.

import { tr, getLanguage } from '../i18n';

type Cell = string | number | null | undefined;

export interface PdfReport {
  title: string;
  subtitle?: string;
  filename: string;
  landscape?: boolean;
  summary?: { label: string; value: Cell }[];
  sections: {
    title?: string;
    pairs?: { label: string; value: Cell }[];
    columns?: { label: string; align?: 'left' | 'right' | 'center' }[];
    rows?: Cell[][];
    footer?: Cell[];
    note?: string;
  }[];
}

export type PdfResult = { ok: boolean; canceled?: boolean; path?: string; name?: string };

export async function exportPdf(report: PdfReport): Promise<PdfResult> {
  return window.api.savePdf({
    ...report,
    lang: getLanguage(),
    labels: { generated: tr("Generated"), by: tr("by"), page: tr("Page"), of: tr("of") },
  });
}

export const money = (n: number | null | undefined) => `${Math.round(n || 0).toLocaleString()} MMK`;
/** An amount taken away: "-1,000 MMK", but "0 MMK" for nothing. */
export const minus = (n: number | null | undefined) => (Math.round(n || 0) ? `-${money(n)}` : money(0));
export const dateText = (d: string | Date) => new Date(d).toLocaleDateString();
