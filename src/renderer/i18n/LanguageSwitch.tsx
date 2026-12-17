import React from 'react';
import { getLanguage, setLanguage, Language } from '.';

const OPTIONS: { value: Language; label: string }[] = [
  { value: 'en', label: 'EN' },
  { value: 'my', label: 'မြန်မာ' },
];

// Two-button language switch. `dark` is for the dark top bar.
const LanguageSwitch: React.FC<{ dark?: boolean; className?: string }> = ({
  dark = false,
  className = '',
}) => {
  const current = getLanguage();
  return (
    <div
      role="group"
      aria-label="Language / ဘာသာစကား"
      className={`inline-flex rounded-md border text-xs overflow-hidden ${
        dark ? 'border-gray-500' : 'border-gray-300'
      } ${className}`}
    >
      {OPTIONS.map((opt) => {
        const active = opt.value === current;
        let style = dark
          ? 'text-gray-300 hover:bg-gray-700'
          : 'text-gray-600 bg-white hover:bg-gray-50';
        if (active) style = dark ? 'bg-gray-200 text-gray-900' : 'bg-blue-600 text-white';
        return (
          <button
            key={opt.value}
            type="button"
            aria-pressed={active}
            onClick={() => setLanguage(opt.value)}
            className={`px-2.5 py-1 ${style}`}
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};

export default LanguageSwitch;
