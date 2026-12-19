// Privacy screen (Windows hosts): the host blacks out its own monitors while the viewer still
// sees the desktop. The wish is remembered per host (localStorage is per origin) and re-sent on
// every connection; the host reports back whether the cover is actually up.
const STORAGE_KEY = 'tailremote.privacyScreen';
const listeners = new Set();

function readStored() {
  try {
    return globalThis.localStorage?.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

let wanted = readStored();

export function privacyWanted() {
  return wanted;
}

export function setPrivacyWanted(next) {
  wanted = Boolean(next);
  try {
    if (wanted) globalThis.localStorage?.setItem(STORAGE_KEY, '1');
    else globalThis.localStorage?.removeItem(STORAGE_KEY);
  } catch {}
}

export const privacyMessage = (on) => JSON.stringify({ type: 'privacy', on: Boolean(on) });

export function reportPrivacy(on) {
  for (const fn of listeners) fn(Boolean(on));
}

export function onPrivacyReport(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
