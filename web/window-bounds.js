// Remember the viewer's app-window size/position per host (localStorage is per origin = per host).
const STORAGE_KEY = 'tailremote.windowBounds';
const MIN_W = 480;
const MIN_H = 320;

// Size is clamped into the available screen; position is kept only when the whole window fits.
export function restoreBounds(saved, avail) {
  if (!saved || ![saved.x, saved.y, saved.w, saved.h].every(Number.isFinite)) return null;
  if (![avail?.left, avail?.top, avail?.width, avail?.height].every(Number.isFinite)) return null;
  const w = Math.round(Math.min(Math.max(saved.w, MIN_W), avail.width));
  const h = Math.round(Math.min(Math.max(saved.h, MIN_H), avail.height));
  const fits =
    saved.x >= avail.left &&
    saved.y >= avail.top &&
    saved.x + w <= avail.left + avail.width &&
    saved.y + h <= avail.top + avail.height;
  return fits ? { x: Math.round(saved.x), y: Math.round(saved.y), w, h } : { x: null, y: null, w, h };
}

function isAppWindow() {
  return matchMedia('(display-mode: standalone), (display-mode: minimal-ui), (display-mode: window-controls-overlay)').matches;
}

export function installWindowBounds({ touchViewer }) {
  if (touchViewer || !isAppWindow()) return;
  const avail = {
    left: screen.availLeft ?? 0,
    top: screen.availTop ?? 0,
    width: screen.availWidth,
    height: screen.availHeight,
  };
  let saved = null;
  try {
    saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
  } catch {}
  const target = restoreBounds(saved, avail);
  if (target) {
    try {
      if (target.x !== null) window.moveTo(target.x, target.y);
      window.resizeTo(target.w, target.h);
    } catch {}
  }
  let timer = 0;
  const save = () => {
    clearTimeout(timer);
    timer = 0;
    if (document.fullscreenElement || !isAppWindow()) return;
    const bounds = { x: window.screenX, y: window.screenY, w: window.outerWidth, h: window.outerHeight };
    if (bounds.w < MIN_W || bounds.h < MIN_H) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bounds));
    } catch {}
  };
  window.addEventListener('resize', () => {
    clearTimeout(timer);
    timer = setTimeout(save, 500);
  });
  // Moving the window fires no event; capture the final position when the window goes away.
  window.addEventListener('pagehide', save);
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) save();
  });
}
