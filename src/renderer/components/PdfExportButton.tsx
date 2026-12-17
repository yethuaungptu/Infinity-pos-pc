import React, { useState } from 'react';
import { DocumentArrowDownIcon } from '@heroicons/react/24/outline';
import { tr } from '../i18n';
import { errorMessage } from '../utils/errors';
import { exportPdf, PdfReport } from '../utils/pdf';

interface Props {
  /** Builds the report when the button is pressed. */
  build: () => PdfReport | Promise<PdfReport>;
  label?: string;
  disabled?: boolean;
  className?: string;
}

const DEFAULT_CLASS =
  'bg-red-600 text-white px-4 py-2 rounded-lg font-medium hover:bg-red-700 flex items-center disabled:opacity-50';

// "Export PDF" button with its own busy state and a small result note
// (saved file name with an Open link, or the error).
const PdfExportButton: React.FC<Props> = ({ build, label, disabled, className }) => {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);

  const run = async () => {
    setBusy(true);
    setNote(null);
    try {
      const result = await exportPdf(await build());
      if (result?.ok) setNote({ ok: true, text: tr("Saved {0}", { 0: result.name || '' }) });
    } catch (e) {
      setNote({ ok: false, text: errorMessage(e, tr("Could not create the PDF.")) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="relative">
      <button type="button" onClick={run} disabled={busy || disabled} className={className || DEFAULT_CLASS}>
        <DocumentArrowDownIcon className="w-5 h-5 mr-2" />
        {busy ? tr("Creating PDF...") : label || tr("Export PDF")}
      </button>
      {note && (
        <div
          className={`absolute right-0 top-full mt-2 z-40 w-72 rounded-lg border shadow-lg px-3 py-2 text-sm bg-white ${
            note.ok ? 'border-green-200 text-green-800' : 'border-red-200 text-red-700'
          }`}
        >
          <div className="break-words">{note.text}</div>
          <div className="flex justify-end gap-3 mt-1">
            {note.ok && (
              <button
                type="button"
                className="text-blue-600 hover:underline"
                onClick={() =>
                  window.api.openLastPdf().catch((e: unknown) =>
                    setNote({ ok: false, text: errorMessage(e, tr("Could not open the PDF.")) }),
                  )
                }
              >
                {tr("Open")}
              </button>
            )}
            <button type="button" className="text-gray-500 hover:underline" onClick={() => setNote(null)}>
              {tr("Close")}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

export default PdfExportButton;
