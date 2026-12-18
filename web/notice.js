// Short status messages (game mode, view only, wake, display setup) shown just below the toolbar.
// Transfer and clipboard toasts keep their bottom-right spot next to the transfer queue.
let hideTimer = 0;
let removeTimer = 0;

export function showNotice(text, ms = 2500) {
  const el = document.getElementById('notice');
  if (!el || !text) return;
  const toolbar = document.getElementById('toolbar');
  if (toolbar) el.style.top = `${toolbar.offsetTop + toolbar.offsetHeight + 8}px`;
  el.textContent = text;
  clearTimeout(hideTimer);
  clearTimeout(removeTimer);
  el.hidden = false;
  void el.offsetWidth; // restart the fade-in when a notice replaces another
  el.classList.add('visible');
  hideTimer = setTimeout(() => {
    el.classList.remove('visible');
    removeTimer = setTimeout(() => { el.hidden = true; }, 250);
  }, ms);
}
