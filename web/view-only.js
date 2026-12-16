// View-only mode: one switch every outbound write path (input-sender, uploads, clipboard) checks.
const STORAGE_KEY = 'tailremote.viewOnly';
const listeners = new Set();

function readStored() {
  try {
    return globalThis.sessionStorage?.getItem(STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

let enabled = readStored();

export function isViewOnly() {
  return enabled;
}

export function setViewOnly(next) {
  next = Boolean(next);
  if (next === enabled) return;
  enabled = next;
  try {
    if (next) globalThis.sessionStorage?.setItem(STORAGE_KEY, '1');
    else globalThis.sessionStorage?.removeItem(STORAGE_KEY);
  } catch {}
  for (const fn of listeners) fn(enabled);
}

export function onViewOnlyChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
