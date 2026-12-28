"""Locale packs must come from the host itself, checked in a real browser."""

from __future__ import annotations

import json
import time
from pathlib import Path
from typing import Any

from .web_harness import close_cdp_target, open_cdp_target

LOCALES = ("zh-Hans", "zh-Hant", "ja", "ko", "de", "fr", "es", "pt")

READ_LABELS = """(() => {
  const labels = {};
  for (const el of document.querySelectorAll('[data-i18n]')) labels[el.dataset.i18n] = el.textContent;
  return { lang: document.documentElement.lang, labels };
})()"""


def run_local_i18n_check(cdp: Any, base_url: str, web_dir: Path) -> None:
    """Load every locale, then one whose pack is unreachable, and inspect each request."""
    requests: list[str] = []

    def record(method: str, params: dict[str, Any]) -> None:
        if method == "Network.requestWillBeSent":
            requests.append(str((params.get("request") or {}).get("url") or ""))

    cdp.on_event(record)

    def load(lang: str, *, blocked: bool) -> tuple[dict[str, Any], list[str]]:
        target_id, sid = open_cdp_target(cdp)
        try:
            cdp.call("Network.setCacheDisabled", {"cacheDisabled": True}, session_id=sid)
            if blocked:
                cdp.call("Network.setBlockedURLs", {"urls": ["*/i18n/*"]}, session_id=sid)
            user_agent = cdp.evaluate("navigator.userAgent", sid)
            cdp.call("Network.setUserAgentOverride", {"userAgent": user_agent, "acceptLanguage": lang}, session_id=sid)
            requests.clear()
            cdp.call("Page.navigate", {"url": f"{base_url}/"}, session_id=sid)
            expected = "en" if blocked else lang
            settled = "document.readyState === 'complete' && document.documentElement.lang"
            deadline = time.monotonic() + 10.0
            while not (any("/i18n/" in url for url in requests) and cdp.evaluate(settled, sid) == expected):
                if time.monotonic() > deadline:
                    raise RuntimeError(f"{lang}: page did not settle on {expected!r}, requests: {requests!r}")
                time.sleep(0.05)
            state = cdp.evaluate(READ_LABELS, sid)
            cdp.evaluate("localStorage.clear()", sid)
            return state, list(requests)
        finally:
            close_cdp_target(cdp, target_id, sid)

    for lang in LOCALES:
        state, urls = load(lang, blocked=False)
        foreign = [url for url in urls if not url.startswith((f"{base_url}/", "data:", "blob:"))]
        packs = [url for url in urls if "/i18n/" in url]
        if foreign:
            raise RuntimeError(f"{lang}: page contacted another server: {foreign!r}")
        if len(packs) != 1 or not packs[0].startswith(f"{base_url}/i18n/{lang}.json?"):
            raise RuntimeError(f"{lang}: unexpected locale pack requests: {packs!r}")
        pack = json.loads((web_dir / "i18n" / f"{lang}.json").read_text(encoding="utf-8"))
        # The connection title is rewritten by app state, so it is not a static label.
        shown = {key: text for key, text in state["labels"].items() if key in pack and key != "conn.connecting"}
        wrong = {key: text for key, text in shown.items() if text != pack[key]}
        if not shown or wrong:
            raise RuntimeError(f"{lang}: labels do not match the pack: {wrong!r}")
        fork_label = state["labels"].get("toolbar.viewOnly")
        if not fork_label or fork_label == "View only":
            raise RuntimeError(f"{lang}: fork-only label is not translated: {fork_label!r}")
        print(f"  i18n {lang}: {len(shown)} labels ok, {packs[0].removeprefix(base_url)}, 0 external requests")

    state, urls = load("ja", blocked=True)
    if state["labels"].get("conn.reconnect") != "Reconnect":
        raise RuntimeError(f"Missing pack did not fall back to English: {state!r}")
    if any(not url.startswith((f"{base_url}/", "data:", "blob:")) for url in urls):
        raise RuntimeError(f"Fallback contacted another server: {urls!r}")
    print("  i18n fallback: pack unreachable, English shown, 0 external requests")
