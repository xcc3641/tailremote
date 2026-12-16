// Remember the viewer's app-window size/position per host (localStorage is per origin = per host).
const STORAGE_KEY = 'tailremote.windowBounds';
const MIN_W = 480;
const MIN_H = 320;

// Size is clamped into the available screen. With one screen the position is pulled back inside it;
// with several screens (the saved spot may be on another one) the saved position is used as is.
export function restoreBounds(saved, avail, { multiScreen = false } = {}) {
  if (!saved || ![saved.x, saved.y, saved.w, saved.h].every(Number.isFinite)) return null;
  if (![avail?.left, avail?.top, avail?.width, avail?.height].every(Number.isFinite)) return null;
  const w = Math.round(Math.min(Math.max(saved.w, MIN_W), avail.width));
  const h = Math.round(Math.min(Math.max(saved.h, MIN_H), avail.height));
  if (multiScreen) return { x: Math.round(saved.x), y: Math.round(saved.y), w, h };
  const x = Math.round(Math.min(Math.max(saved.x, avail.left), avail.left + avail.width - w));
  const y = Math.round(Math.min(Math.max(saved.y, avail.top), avail.top + avail.height - h));
  return { x, y, w, h };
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
  const target = restoreBounds(saved, avail, { multiScreen: screen.isExtended === true });
  if (target) {
    try {
      window.resizeTo(target.w, target.h);
      window.moveTo(target.x, target.y);
    } catch {}
  }
  let timer = 0;
  let last = '';
  const save = () => {
    clearTimeout(timer);
    timer = 0;
    if (document.fullscreenElement || !isAppWindow()) return;
    const bounds = { x: window.screenX, y: window.screenY, w: window.outerWidth, h: window.outerHeight };
    if (bounds.w < MIN_W || bounds.h < MIN_H) return;
    const json = JSON.stringify(bounds);
    if (json === last) return;
    last = json;
    try {
      localStorage.setItem(STORAGE_KEY, json);
    } catch {}
  };
  // Moving a window fires no event, so poll the position cheaply.
  setInterval(save, 2000);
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
