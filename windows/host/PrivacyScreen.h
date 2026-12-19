#pragma once

namespace tv {
// Privacy screen: a black window over every monitor that screen capture skips, so the local
// screen goes dark while the viewer still sees the desktop. Counted per holder; it lifts when
// the last one lets go. Returns false when Windows cannot hide the window from capture.
bool acquirePrivacyScreen();
void releasePrivacyScreen();
}
