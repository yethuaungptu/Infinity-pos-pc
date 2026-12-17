// Interface language: English or Myanmar (Burmese, Unicode).
//
// Screen text is written in English and wrapped in tr('...'). The English text
// is the key: my.ts maps it to Burmese. A text without a translation is shown
// in English, never blank. Placeholders: tr('Only {0} left', { 0: count }).
//
// The language is saved per computer. Changing it reloads the window; the
// login session lives in the main process, so nobody is logged out.

import my from './my';

export type Language = 'en' | 'my';

const STORAGE_KEY = 'ipos.language';

function readSaved(): Language {
  try {
    return window.localStorage.getItem(STORAGE_KEY) === 'my' ? 'my' : 'en';
  } catch {
    return 'en';
  }
}

let current: Language = readSaved();
if (typeof document !== 'undefined') {
  document.documentElement.lang = current;
}

export function getLanguage(): Language {
  return current;
}

export function setLanguage(language: Language) {
  if (language === current) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, language);
  } catch {
    /* storage unavailable: only this window changes */
  }
  current = language;
  window.location.reload();
}

const fill = (text: string, vars?: Record<string, unknown>) =>
  vars
    ? text.replace(/\{(\w+)\}/g, (whole, name) =>
        Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : whole,
      )
    : text;

export function tr(text: string, vars?: Record<string, unknown>): string {
  const translated = current === 'my' ? (my as Record<string, string>)[text] ?? text : text;
  return fill(translated, vars);
}

// Messages from the main process arrive as finished English sentences, some
// with names or numbers in them ("Not enough stock for "Feed" (only 2 bag
// left)."). Dictionary entries with {placeholders} are matched as patterns.
interface Pattern {
  re: RegExp;
  names: string[];
  key: string;
}
let patterns: Pattern[] | null = null;
const escapeRe = (s: string) => s.replace(/[.*+?^$()|[\]\\]/g, '\\$&');

function buildPatterns(): Pattern[] {
  return Object.keys(my)
    .filter((key) => /\{\w+\}/.test(key))
    .map((key) => {
      const names: string[] = [];
      const source = key
        .split(/(\{\w+\})/)
        .map((part) => {
          const m = /^\{(\w+)\}$/.exec(part);
          if (m) {
            names.push(m[1]);
            return '(.+?)';
          }
          return escapeRe(part);
        })
        .join('');
      return { re: new RegExp(`^${source}$`, 's'), names, key };
    })
    // Longer patterns first: they are more specific.
    .sort((a, b) => b.key.length - a.key.length);
}

export function trMessage(message: string | null | undefined): string {
  const text = String(message ?? '');
  if (current === 'en' || !text) return text;
  const dict = my as Record<string, string>;
  if (dict[text]) return dict[text];
  patterns ||= buildPatterns();
  for (const p of patterns) {
    const m = p.re.exec(text);
    if (m) {
      const vars: Record<string, string> = {};
      p.names.forEach((name, i) => {
        vars[name] = m[i + 1];
      });
      return fill(dict[p.key], vars);
    }
  }
  return text;
}

// Locale for dates and times shown on screen (Burmese month and day names).
export function dateLocale(): string {
  return current === 'my' ? 'my-MM' : 'en-US';
}
