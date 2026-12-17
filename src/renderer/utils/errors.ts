import { trMessage } from '../i18n';

// Electron wraps errors thrown in the main process as
// "Error invoking remote method 'x': Error: <message>". Show only <message>,
// in the interface language.
export function errorMessage(error: unknown, fallback = 'Something went wrong.') {
  const raw =
    error instanceof Error ? error.message : typeof error === 'string' ? error : '';
  if (!raw) return trMessage(fallback);
  return (
    trMessage(raw.replace(/^Error invoking remote method '[^']+':\s*(Error:\s*)?/, '')) ||
    trMessage(fallback)
  );
}
