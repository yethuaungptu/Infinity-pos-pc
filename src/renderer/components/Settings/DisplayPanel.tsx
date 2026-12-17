import React, { useEffect, useState } from 'react';
import { AdjustmentsHorizontalIcon } from '@heroicons/react/24/outline';
import { tr, getLanguage, setLanguage, Language } from '../../i18n';
import {
  FONT_SIZES,
  FontSizeId,
  getFontSize,
  setFontSize,
  stepFontSize,
  onFontSizeChange,
} from '../../display';

// Settings > Display: interface language and text size. Both are saved on
// this computer only, so each counter can have its own.
const DisplayPanel: React.FC = () => {
  const [size, setSize] = useState<FontSizeId>(getFontSize());
  const language = getLanguage();

  // keep in step with the Ctrl +/- shortcuts
  useEffect(() => onFontSizeChange(setSize), []);

  const index = FONT_SIZES.findIndex((s) => s.id === size);
  const current = FONT_SIZES[index];
  const isMac = navigator.platform.toUpperCase().includes('MAC');
  const mod = isMac ? 'Cmd' : 'Ctrl';

  const languages: { id: Language; label: string }[] = [
    { id: 'en', label: 'English' },
    { id: 'my', label: 'မြန်မာ' },
  ];

  return (
    <div>
      <h2 className="text-xl font-semibold mb-2 flex items-center">
        <AdjustmentsHorizontalIcon className="w-6 h-6 mr-2" />
        {tr("Display")}
      </h2>
      <p className="text-sm text-gray-500 mb-6">
        {tr("These settings are saved on this computer only and apply right away.")}
      </p>

      <div className="space-y-8">
        {/* Text size */}
        <section>
          <div className="flex items-center justify-between mb-3">
            <h3 className="text-lg font-medium text-gray-900">{tr("Text size")}</h3>
            <span className="text-sm text-gray-600">
              {tr(current.label)} ({current.percent}%)
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => stepFontSize(-1)}
              disabled={index === 0}
              title={tr("Smaller")}
              className="w-10 h-10 rounded-lg border border-gray-300 text-sm font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-40"
            >
              A-
            </button>
            <input
              type="range"
              min={0}
              max={FONT_SIZES.length - 1}
              step={1}
              value={index}
              onChange={(e) => setFontSize(FONT_SIZES[Number(e.target.value)].id)}
              aria-label={tr("Text size")}
              className="flex-1 accent-blue-600"
            />
            <button
              type="button"
              onClick={() => stepFontSize(1)}
              disabled={index === FONT_SIZES.length - 1}
              title={tr("Bigger")}
              className="w-10 h-10 rounded-lg border border-gray-300 text-lg font-semibold text-gray-700 hover:bg-gray-100 disabled:opacity-40"
            >
              A+
            </button>
          </div>

          <div className="grid grid-cols-6 gap-2 mt-3">
            {FONT_SIZES.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => setFontSize(s.id)}
                className={`px-2 py-2 rounded-lg border text-xs ${
                  s.id === size
                    ? 'border-blue-600 bg-blue-50 text-blue-700 font-semibold'
                    : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
              >
                {tr(s.label)}
              </button>
            ))}
          </div>

          <div className="mt-4 p-4 border border-gray-200 rounded-lg bg-gray-50">
            <p className="text-xs uppercase tracking-wide text-gray-500 mb-1">{tr("Preview")}</p>
            <p className="text-base text-gray-900">
              {tr("This is how text will look on every screen.")}
            </p>
            <p className="text-sm text-gray-600">{tr("Price: {0} MMK", { 0: '85,000' })}</p>
          </div>

          <div className="flex items-center justify-between mt-3">
            <p className="text-xs text-gray-500">
              {tr("Shortcuts: {0} + to enlarge, {0} - to reduce, {0} 0 for normal size.", { 0: mod })}
            </p>
            {size !== 'md' && (
              <button
                type="button"
                onClick={() => setFontSize('md')}
                className="text-sm text-blue-600 hover:underline"
              >
                {tr("Reset to normal")}
              </button>
            )}
          </div>
        </section>

        {/* Language */}
        <section>
          <h3 className="text-lg font-medium text-gray-900 mb-3">{tr("Language")}</h3>
          <div className="flex gap-3">
            {languages.map((l) => (
              <button
                key={l.id}
                type="button"
                onClick={() => l.id !== language && setLanguage(l.id)}
                className={`px-5 py-3 rounded-lg border ${
                  l.id === language
                    ? 'border-blue-600 bg-blue-50 text-blue-700 font-semibold'
                    : 'border-gray-200 text-gray-700 hover:bg-gray-50'
                }`}
              >
                {l.label}
              </button>
            ))}
          </div>
          <p className="text-xs text-gray-500 mt-2">
            {tr("Changing the language reloads the window. You stay logged in.")}
          </p>
        </section>
      </div>
    </div>
  );
};

export default DisplayPanel;
