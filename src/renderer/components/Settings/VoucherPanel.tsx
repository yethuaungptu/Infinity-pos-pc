import React, { useEffect, useState } from 'react';
import { DocumentTextIcon, PrinterIcon } from '@heroicons/react/24/outline';
import { tr } from '../../i18n';
import { errorMessage } from '../../utils/errors';

export interface VoucherFields {
  name: string;
  address: string;
  phone: string;
  ownerNames?: string;
  shopTagline?: string;
  voucherBlessings?: string;
  voucherNote?: string;
  voucherThanks?: string;
}

interface Props {
  store: VoucherFields;
  onStoreChange: (patch: Partial<VoucherFields>) => void;
  receiptFormat: 'voucher' | 'thermal';
  onReceiptFormatChange: (format: 'voucher' | 'thermal') => void;
  /** saves the settings on screen (so a test print uses them) */
  onSaveFirst: () => Promise<void>;
}

// Settings > Voucher: the heading printed on the A5 sale voucher (owners,
// shop name, what the shop sells, address, phone, blessings, notes) with a
// live preview, and the choice between the voucher and the thermal slip.
// Shop name, address and phone are the same values as in Store Info.
const VoucherPanel: React.FC<Props> = ({ store, onStoreChange, receiptFormat, onReceiptFormatChange, onSaveFirst }) => {
  const [preview, setPreview] = useState('');
  const [testing, setTesting] = useState(false);
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  // Rebuild the preview a moment after typing stops.
  useEffect(() => {
    const t = setTimeout(() => {
      window.api
        .getVoucherPreview({
          name: store.name,
          address: store.address,
          phone: store.phone,
          ownerNames: store.ownerNames ?? '',
          shopTagline: store.shopTagline ?? '',
          voucherBlessings: store.voucherBlessings ?? 'ဗုဒ္ဓံ ဓမ္မံ သံဃံ',
          voucherNote: store.voucherNote ?? '',
          voucherThanks: store.voucherThanks ?? 'အထူးကျေးဇူးတင်ရှိပါသည်။',
        })
        .then(setPreview)
        .catch(() => setPreview(''));
    }, 250);
    return () => clearTimeout(t);
  }, [store]);

  const testPrint = async () => {
    setTesting(true);
    setMessage(null);
    try {
      await onSaveFirst();
      await window.api.testVoucher();
      setMessage({ ok: true, text: tr("Test voucher sent to the printer.") });
    } catch (e) {
      setMessage({ ok: false, text: errorMessage(e, tr("Printer test failed. Please check your settings.")) });
    } finally {
      setTesting(false);
    }
  };

  const field = (
    label: string,
    key: keyof VoucherFields,
    opts: { placeholder?: string; hint?: string; fallback?: string } = {},
  ) => (
    <div>
      <label className="block text-sm font-medium text-gray-700 mb-1">{label}</label>
      <input
        value={(store[key] as string | undefined) ?? opts.fallback ?? ''}
        onChange={(e) => onStoreChange({ [key]: e.target.value })}
        placeholder={opts.placeholder}
        className="w-full px-3 py-2 border border-gray-300 rounded-lg"
      />
      {opts.hint && <p className="text-xs text-gray-500 mt-1">{opts.hint}</p>}
    </div>
  );

  return (
    <div>
      <h2 className="text-xl font-semibold mb-2 flex items-center">
        <DocumentTextIcon className="w-6 h-6 mr-2" />
        {tr("Sale Voucher")}
      </h2>
      <p className="text-sm text-gray-500 mb-6">
        {tr("The A5 voucher printed for each sale, laid out like a voucher pad. Its wording prints in Myanmar. Press Save Settings to keep changes; they reach the shop's other computers with cloud sync.")}
      </p>

      <div className="flex flex-col xl:flex-row gap-6">
        <div className="space-y-4 flex-1 min-w-0">
          <div>
            <h3 className="text-sm font-semibold text-gray-900 mb-2">{tr("Receipt format on this computer")}</h3>
            <div className="grid grid-cols-2 gap-3">
              {[
                { id: 'voucher' as const, title: tr("A5 voucher"), text: tr("Printed on an office printer (half A4), like a voucher pad.") },
                { id: 'thermal' as const, title: tr("Thermal slip"), text: tr("Narrow receipt for a 58/80 mm receipt printer.") },
              ].map((o) => (
                <button
                  key={o.id}
                  type="button"
                  onClick={() => onReceiptFormatChange(o.id)}
                  className={`text-left p-3 rounded-lg border ${
                    receiptFormat === o.id ? 'border-blue-600 bg-blue-50' : 'border-gray-200 hover:bg-gray-50'
                  }`}
                >
                  <div className={`font-medium ${receiptFormat === o.id ? 'text-blue-700' : 'text-gray-900'}`}>{o.title}</div>
                  <div className="text-xs text-gray-500">{o.text}</div>
                </button>
              ))}
            </div>
          </div>

          {field(tr("Owner's name(s)"), 'ownerNames', { placeholder: 'ဦးအောင်မျိုးမင်း + ဒေါ်နန့်သဇင်မွန်' })}
          {field(tr("Shop name *"), 'name', { placeholder: 'အားသစ်' })}
          {field(tr("What the shop sells"), 'shopTagline', { placeholder: 'ကြက်၊ ဝက်၊ နွား အစာနှင့် တိရစ္ဆာန်ဆေးမျိုးစုံ အရောင်းဆိုင်' })}
          {field(tr("Address"), 'address', { placeholder: 'အမှတ် (၁၂)၊ ဈေးလမ်း၊ ကျောင်းကုန်းမြို့။' })}
          {field(tr("Phone"), 'phone', { placeholder: 'Ph - 09 xxx xxx xxx' })}
          {field(tr("Blessings line"), 'voucherBlessings', {
            fallback: 'ဗုဒ္ဓံ ဓမ္မံ သံဃံ',
            hint: tr("Words separated by spaces, spread across the top. Leave empty for none."),
          })}
          {field(tr("Note above the signature"), 'voucherNote', {
            placeholder: '(၁)လကျော်လျှင် အတိုး (၄%) ယူပါမည်။',
            hint: tr("Optional, for example your credit terms."),
          })}
          {field(tr("Thank-you line"), 'voucherThanks', { fallback: 'အထူးကျေးဇူးတင်ရှိပါသည်။' })}

          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={testPrint}
              disabled={testing}
              className="flex items-center px-4 py-2 border border-gray-300 rounded-lg text-gray-700 hover:bg-gray-50 disabled:opacity-50"
            >
              <PrinterIcon className="w-5 h-5 mr-2" />
              {testing ? tr("Printing...") : tr("Print test voucher")}
            </button>
            {message && <span className={`text-sm ${message.ok ? 'text-green-700' : 'text-red-600'}`}>{message.text}</span>}
          </div>
          <p className="text-xs text-gray-500">
            {tr("The voucher uses the system printer chosen in Settings > Printer. Choose A5 paper in that printer's settings if it asks.")}
          </p>
        </div>

        <div className="flex-none xl:sticky xl:top-4 self-start">
          <h3 className="text-sm font-semibold text-gray-900 mb-2">{tr("Preview")}</h3>
          <div className="bg-gray-100 rounded-lg p-4 flex justify-center">
            {preview ? (
              <iframe
                title={tr("Preview")}
                srcDoc={preview}
                sandbox=""
                className="bg-white"
                style={{ width: 440, height: 640, border: 0 }}
              />
            ) : (
              <div className="text-sm text-gray-500 p-10">{tr("Loading...")}</div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};

export default VoucherPanel;
