// Interface text size, saved per computer (like the language).
//
// Tailwind sizes text, padding and icons in rem, so changing the root font
// size scales the whole interface evenly. Shortcuts: Ctrl/Cmd + "+" bigger,
// Ctrl/Cmd + "-" smaller, Ctrl/Cmd + 0 back to normal.

export const FONT_SIZES = [
  { id: 'xs', label: 'Extra small', percent: 87.5 },
  { id: 'sm', label: 'Small', percent: 93.75 },
  { id: 'md', label: 'Normal', percent: 100 },
  { id: 'lg', label: 'Large', percent: 112.5 },
  { id: 'xl', label: 'Extra large', percent: 125 },
  { id: 'xxl', label: 'Huge', percent: 137.5 },
] as const;

export type FontSizeId = (typeof FONT_SIZES)[number]['id'];

const STORAGE_KEY = 'ipos.fontSize';
const DEFAULT: FontSizeId = 'md';
const listeners = new Set<(id: FontSizeId) => void>();

function isFontSizeId(value: unknown): value is FontSizeId {
  return FONT_SIZES.some((s) => s.id === value);
}

function readSaved(): FontSizeId {
  try {
    const saved = window.localStorage.getItem(STORAGE_KEY);
    return isFontSizeId(saved) ? saved : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

let current: FontSizeId = readSaved();

function apply(id: FontSizeId) {
  const size = FONT_SIZES.find((s) => s.id === id) ?? FONT_SIZES[2];
  document.documentElement.style.fontSize = `${size.percent}%`;
}

export function getFontSize(): FontSizeId {
  return current;
}

export function setFontSize(id: FontSizeId) {
  if (!isFontSizeId(id)) return;
  current = id;
  apply(id);
  try {
    window.localStorage.setItem(STORAGE_KEY, id);
  } catch {
    // storage unavailable: the size still applies until the window closes
  }
  listeners.forEach((fn) => fn(id));
}

/** Move one step bigger (+1) or smaller (-1). */
export function stepFontSize(direction: 1 | -1) {
  const index = FONT_SIZES.findIndex((s) => s.id === current);
  const next = FONT_SIZES[Math.min(FONT_SIZES.length - 1, Math.max(0, index + direction))];
  setFontSize(next.id);
}

/** Get told when the size changes (for the Settings control). */
export function onFontSizeChange(fn: (id: FontSizeId) => void) {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

if (typeof document !== 'undefined') {
  apply(current);
  window.addEventListener('keydown', (event) => {
    if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
    if (event.key === '=' || event.key === '+') {
      event.preventDefault();
      stepFontSize(1);
    } else if (event.key === '-' || event.key === '_') {
      event.preventDefault();
      stepFontSize(-1);
    } else if (event.key === '0') {
      event.preventDefault();
      setFontSize(DEFAULT);
    }
  });
}
